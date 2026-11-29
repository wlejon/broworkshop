// Live Bronze Heap Snapshot Engine backed by C++ brass -> bronze -> bro.table.
// Keeps full 18K+ object & edge graphs in native bro.table handles; JS only materializes
// compact aggregates, constructor/label diffs, and the focused ~128-node 3D subgraph.

const q = bro.table;

export function wallNowMs() {
  if (typeof __host !== 'undefined' && typeof __host.wallMs === 'function') return __host.wallMs();
  return Date.now();
}

export const LIVE_ROOT_ID = 0;
export const MAX_LIVE_SNAPS = 8;

export const LIVE_KIND_DEFS = [
  { id: 0, name: 'GC Root',     hex: '#ffd447', rgb: [1.00, 0.83, 0.28] },
  { id: 1, name: 'Object/Host', hex: '#34d4ff', rgb: [0.20, 0.83, 1.00] },
  { id: 2, name: 'Fn/Closure',  hex: '#ff4fd8', rgb: [1.00, 0.31, 0.85] },
  { id: 3, name: 'Array/Map',   hex: '#39e58c', rgb: [0.22, 0.90, 0.55] },
  { id: 4, name: 'Buffer/TA',   hex: '#ff9243', rgb: [1.00, 0.57, 0.26] },
  { id: 5, name: 'String',      hex: '#8b9eff', rgb: [0.55, 0.62, 1.00] },
  { id: 6, name: 'VM Slots',    hex: '#92a4c2', rgb: [0.57, 0.64, 0.76] },
];

export const BACKING_KINDS = new Set([
  'SlotBlock',
  'ValueBlock',
  'NumberBlock',
  'ClosureEnv',
  'Elements',
]);

const SYNTHETIC_ROOT_IDS = new Set([0, 1, 2, 3]);

const LIVE_TELEMETRY_SCHEMA = {
  tick: 'i32',
  live_nodes: 'i32',
  live_bytes: 'f32',
  external_bytes: 'f32',
  gc_bytes: 'f32',
  cycle_nodes: 'i32',
  scc_count: 'i32',
  dom_ms: 'f32',
};

export function formatHexAddr(addr) {
  if (typeof addr === 'bigint') return `0x${addr.toString(16)}`;
  const n = Number(addr || 0);
  return `0x${n.toString(16)}`;
}

function readNode(rec, id) {
  const n = rec.nodes;
  if (id < 0 || id >= n.rowCount) return null;
  if ((n.get(id, 'id') | 0) !== id) return null;
  return {
    id,
    addr: n.get(id, 'addr'),
    kind: n.get(id, 'kind') | 0,
    kindName: String(n.get(id, 'kind_name') || 'Object'),
    label: String(n.get(id, 'label') || `Obj#${id}`),
    gen: n.get(id, 'gen') | 0,
    selfBytes: Number(n.get(id, 'self_bytes') || 0),
    externalBytes: Number(n.get(id, 'external_bytes') || 0),
    totalBytes: Number(n.get(id, 'total_bytes') || 0),
  };
}

function readDomRow(rec, id) {
  const d = rec.domTbl;
  if (id >= 0 && id < d.rowCount && (d.get(id, 'node_id') | 0) === id) {
    return {
      nodeId: id,
      idom: d.get(id, 'idom') | 0,
      depth: d.get(id, 'dom_depth') | 0,
      selfWeight: Number(d.get(id, 'self_weight') || 0),
      retainedWeight: Number(d.get(id, 'retained_weight') || 0),
    };
  }
  const rows = d.query().where(q.eq('node_id', id)).limit(1).toArray();
  if (!rows.length) return null;
  const r = rows[0];
  return {
    nodeId: r.node_id | 0,
    idom: r.idom | 0,
    depth: r.dom_depth | 0,
    selfWeight: Number(r.self_weight || 0),
    retainedWeight: Number(r.retained_weight || 0),
  };
}

function buildTempAddrSet(rec) {
  const set = new Set();
  if (!rec || !rec.nodes) return set;
  for (let ci = 0; ; ci++) {
    const view = rec.nodes.chunkColumnView(ci, 'addr');
    if (!view) break;
    for (let i = 0; i < view.length; i++) set.add(view[i]);
  }
  return set;
}

class LivePacketLeak {
  constructor(idx, peer) {
    this.id = idx;
    this.payload = new Float32Array(2048); // 8 KB native ArrayBuffer
    this.payload[0] = (idx + 1) * 0.25;
    const captured = new Uint8Array(1024); // 1 KB closure-captured ArrayBuffer
    captured[0] = idx & 0xff;
    this.handler = () => captured[0] + this.id;
    this.peer = peer || null;
  }
}

export function createLiveHeapSession() {
  let nextTick = 0;
  let baselineRec = null;
  const snapshots = [];
  let telemetryTable = bro.table.create(LIVE_TELEMETRY_SCHEMA);
  let leakBatches = 0;

  function capture(collect = true, tag = '') {
    const tick = nextTick++;
    const snap = bro.table.captureHeapSnapshot({ collect: Boolean(collect) });
    const t0 = wallNowMs();
    const graph = bro.table.createGraph(snap.edges, {
      srcCol: 'src',
      dstCol: 'dst',
      weightCol: 'weight',
      directed: true,
      buildReverse: true,
    });
    const domTbl = graph.dominators(LIVE_ROOT_ID, {
      nodeTable: snap.nodes,
      nodeIdCol: 'id',
      selfWeightCol: 'total_bytes',
    });
    const sccTbl = graph.connectedComponents({ weaklyConnected: false });

    const kindSummary = snap.nodes.query()
      .groupBy(['kind_name'])
      .agg({
        count: q.count(),
        totalBytes: q.sum('total_bytes'),
        selfBytes: q.sum('self_bytes'),
        extBytes: q.sum('external_bytes'),
      })
      .orderBy('totalBytes', true)
      .toArray()
      .map((r) => ({
        kindName: String(r.kind_name || 'Unknown'),
        count: r.count | 0,
        totalBytes: Number(r.totalBytes || 0),
        selfBytes: Number(r.selfBytes || 0),
        extBytes: Number(r.extBytes || 0),
      }));

    const labelSummary = snap.nodes.query()
      .groupBy(['kind_name', 'label'])
      .agg({
        count: q.count(),
        totalBytes: q.sum('total_bytes'),
      })
      .orderBy('totalBytes', true)
      .limit(120)
      .toArray()
      .map((r) => ({
        kindName: String(r.kind_name || 'Unknown'),
        label: String(r.label || ''),
        count: r.count | 0,
        totalBytes: Number(r.totalBytes || 0),
      }));

    const cycleRows = sccTbl.query()
      .where(q.gt('component_size', 1))
      .orderBy('component_size', true)
      .toArray();

    const groupMap = new Map();
    const cycleGroups = [];
    const cycleNodeSet = new Set();
    const totalCycleNodes = cycleRows.length;
    for (let i = 0; i < cycleRows.length; i++) {
      const r = cycleRows[i];
      const cid = r.component_id | 0;
      const csz = r.component_size | 0;
      const nid = r.node_id | 0;
      let grp = groupMap.get(cid);
      if (!grp) {
        grp = { componentId: cid, size: csz, memberIds: [], inTop: cycleGroups.length < 12 };
        groupMap.set(cid, grp);
        if (grp.inTop) cycleGroups.push({ componentId: cid, size: csz, memberIds: grp.memberIds });
      }
      if (grp.inTop && grp.memberIds.length < 12) {
        grp.memberIds.push(nid);
        cycleNodeSet.add(nid);
      }
    }

    const domMs = Math.max(0, wallNowMs() - t0);
    let gpuFreeBytes = null;
    let gpuTotalBytes = null;
    try {
      if (typeof bro !== 'undefined' && bro.gpu && typeof bro.gpu.memoryInfo === 'function') {
        const gi = bro.gpu.memoryInfo();
        if (gi && Number(gi.totalBytes) > 0) {
          gpuFreeBytes = Number(gi.freeBytes || 0);
          gpuTotalBytes = Number(gi.totalBytes || 0);
        }
      }
    } catch (_) {}
    const rootDom = readDomRow(
      { domTbl, nodes: snap.nodes },
      LIVE_ROOT_ID
    );
    const totalHeapBytes = rootDom && rootDom.retainedWeight > 0
      ? rootDom.retainedWeight
      : (Number(snap.stats.totalSelfBytes || 0) + Number(snap.stats.externalBytes || 0));

    const rec = {
      tick,
      tag: tag || (collect ? 'GC' : 'Raw'),
      collect: Boolean(collect),
      nodes: snap.nodes,
      edges: snap.edges,
      stats: {
        ...snap.stats,
        totalHeapBytes,
        gpuFreeBytes,
        gpuTotalBytes,
      },
      graph,
      domTbl,
      sccTbl,
      kindSummary,
      labelSummary,
      cycleGroups,
      cycleNodeSet,
      sccCount: groupMap.size,
      cycleNodes: totalCycleNodes,
      domMs,
    };

    snapshots.push(rec);
    while (snapshots.length > MAX_LIVE_SNAPS) snapshots.shift();
    if (!baselineRec) baselineRec = rec;

    telemetryTable.insert({
      tick,
      live_nodes: snap.stats.nodeCount | 0,
      live_bytes: totalHeapBytes,
      external_bytes: Number(snap.stats.externalBytes || 0),
      gc_bytes: Number(snap.stats.totalSelfBytes || 0),
      cycle_nodes: totalCycleNodes,
      scc_count: groupMap.size,
      dom_ms: domMs,
    });

    return rec;
  }

  function getSnapshot(tick) {
    for (const s of snapshots) {
      if (s.tick === tick) return s;
    }
    return snapshots[snapshots.length - 1] || null;
  }

  function setBaseline(tick) {
    const s = getSnapshot(tick);
    if (s) baselineRec = s;
    return baselineRec;
  }

  function diffSnapshots(base, cur) {
    if (!base || !cur) return null;
    const hasDiff = base.tick !== cur.tick;
    const bytesDelta = cur.stats.totalHeapBytes - base.stats.totalHeapBytes;
    const extDelta = cur.stats.externalBytes - base.stats.externalBytes;
    const nodeDelta = cur.stats.nodeCount - base.stats.nodeCount;

    const baseKindMap = new Map();
    for (const k of base.kindSummary) baseKindMap.set(k.kindName, k);
    const allKinds = new Set([
      ...base.kindSummary.map((k) => k.kindName),
      ...cur.kindSummary.map((k) => k.kindName),
    ]);
    const kindDeltas = [];
    for (const kn of allKinds) {
      const a = baseKindMap.get(kn) || { count: 0, totalBytes: 0, extBytes: 0 };
      const b = cur.kindSummary.find((x) => x.kindName === kn) || { count: 0, totalBytes: 0, extBytes: 0 };
      const dBytes = b.totalBytes - a.totalBytes;
      const dCnt = b.count - a.count;
      if (Math.abs(dBytes) > 0 || dCnt !== 0) {
        kindDeltas.push({
          kindName: kn,
          countDelta: dCnt,
          bytesDelta: dBytes,
          extDelta: b.extBytes - a.extBytes,
          curCount: b.count,
          curBytes: b.totalBytes,
        });
      }
    }
    kindDeltas.sort((a, b) => Math.abs(b.bytesDelta) - Math.abs(a.bytesDelta));

    const baseLblMap = new Map();
    for (const l of base.labelSummary) baseLblMap.set(`${l.kindName}\0${l.label}`, l);
    const allLblKeys = new Set([
      ...base.labelSummary.map((l) => `${l.kindName}\0${l.label}`),
      ...cur.labelSummary.map((l) => `${l.kindName}\0${l.label}`),
    ]);
    const labelDeltas = [];
    for (const key of allLblKeys) {
      const a = baseLblMap.get(key);
      const b = cur.labelSummary.find((x) => `${x.kindName}\0${x.label}` === key);
      const ref = b || a;
      const dBytes = (b?.totalBytes || 0) - (a?.totalBytes || 0);
      const dCnt = (b?.count || 0) - (a?.count || 0);
      if (Math.abs(dBytes) >= 128 || Math.abs(dCnt) >= 1) {
        labelDeltas.push({
          kindName: ref.kindName,
          label: ref.label,
          countDelta: dCnt,
          bytesDelta: dBytes,
          curCount: b?.count || 0,
          curBytes: b?.totalBytes || 0,
          sampleId: null,
        });
      }
    }
    labelDeltas.sort((a, b) => Math.abs(b.bytesDelta) - Math.abs(a.bytesDelta));

    return {
      hasDiff,
      fromTick: base.tick,
      toTick: cur.tick,
      bytesDelta,
      extDelta,
      nodeDelta,
      kindDeltas: kindDeltas.slice(0, 14),
      labelDeltas: labelDeltas.slice(0, 18),
      topGrowingKind: kindDeltas.find((d) => d.bytesDelta > 0) || null,
      topGrowingLabel: labelDeltas.find((d) => d.bytesDelta > 0) || null,
    };
  }

  function extractFocusedSubgraph(rec, base, opts = {}) {
    const collapseSlots = opts.collapseSlots !== false;
    const onlyNew = Boolean(opts.onlyNew);
    const filterText = String(opts.filterText || '').trim();
    const maxNodes = opts.maxNodes || 128;

    const focusMeta = readNode(rec, opts.focusId | 0) || readNode(rec, LIVE_ROOT_ID);
    const focusId = focusMeta.id;
    const diff = diffSnapshots(base, rec);
    const hasDiff = Boolean(diff && diff.hasDiff);

    // Build transient address set ONLY if comparing against a different baseline snapshot
    let baseAddrs = null;
    if (hasDiff) {
      baseAddrs = buildTempAddrSet(base);
    }

    // Annotate top growing labelDeltas with the heaviest live node ID (for instant jump)
    if (diff && diff.labelDeltas.length > 0) {
      for (const item of diff.labelDeltas.slice(0, 8)) {
        const hit = rec.nodes.query()
          .where(q.and(q.strEq('kind_name', item.kindName), q.strEq('label', item.label)))
          .orderBy('total_bytes', true)
          .limit(6)
          .toArray();
        if (hit.length > 0) {
          let chosen = hit[0].id | 0;
          if (baseAddrs) {
            const fresh = hit.find((h) => !baseAddrs.has(h.addr));
            if (fresh) chosen = fresh.id | 0;
          }
          item.sampleId = chosen;
        }
      }
    }

    // Breadcrumb trail from GC Root down to focusId
    const breadcrumbs = [];
    {
      let cur = focusId;
      const seen = new Set();
      while (cur >= 0 && !seen.has(cur) && breadcrumbs.length < 16) {
        seen.add(cur);
        const m = readNode(rec, cur);
        const d = readDomRow(rec, cur);
        if (!m || !d) break;
        breadcrumbs.push({ id: cur, label: m.label, kindName: m.kindName, retained: d.retainedWeight });
        if (cur === LIVE_ROOT_ID || d.idom < 0) break;
        cur = d.idom;
      }
      breadcrumbs.reverse();
    }

    const visibleNodes = new Map();
    const absorbedBacking = new Map();
    const domParentMap = new Map();

    function ensureVisibleNode(id, semanticParentId = -1) {
      if (visibleNodes.has(id)) return visibleNodes.get(id);
      const m = readNode(rec, id);
      const d = readDomRow(rec, id);
      if (!m || !d) return null;
      const isNew = Boolean(baseAddrs && !SYNTHETIC_ROOT_IDS.has(id) && !baseAddrs.has(m.addr));
      const entry = {
        ...m,
        idom: d.idom,
        depth: d.depth,
        retainedWeight: d.retainedWeight,
        semanticParentId: id === focusId ? -1 : semanticParentId,
        absorbedBytes: 0,
        absorbedCount: 0,
        sccSize: rec.cycleNodeSet.has(id) ? 2 : 1,
        isNew,
      };
      visibleNodes.set(id, entry);
      if (id !== focusId && semanticParentId >= 0) {
        domParentMap.set(id, semanticParentId);
      }
      return entry;
    }

    function expandSemanticChildren(parentDomId, parentSemanticId, limit, backingDepth = 0) {
      const rawChildren = rec.domTbl.query()
        .where(q.eq('idom', parentDomId))
        .orderBy('retained_weight', true)
        .limit(limit)
        .toArray();
      const out = [];
      for (const row of rawChildren) {
        const cid = row.node_id | 0;
        if (cid === parentDomId) continue;
        const m = readNode(rec, cid);
        if (!m) continue;
        if (collapseSlots && BACKING_KINDS.has(m.kindName) && backingDepth < 2 && cid !== opts.selectedId && cid !== focusId) {
          const acc = absorbedBacking.get(parentSemanticId) || { bytes: 0, count: 0 };
          acc.bytes += m.totalBytes;
          acc.count += 1;
          absorbedBacking.set(parentSemanticId, acc);
          const nested = expandSemanticChildren(cid, parentSemanticId, Math.max(8, Math.floor(limit * 0.8)), backingDepth + 1);
          for (const nc of nested) out.push(nc);
        } else {
          out.push({ id: cid, retainedWeight: Number(row.retained_weight || m.totalBytes) });
        }
      }
      out.sort((a, b) => b.retainedWeight - a.retainedWeight);
      return out;
    }

    // BFS priority expansion of the dominator tree below focusId
    ensureVisibleNode(focusId, -1);
    const frontier = [focusId];
    const expanded = new Set();
    let fIdx = 0;
    while (fIdx < frontier.length && visibleNodes.size < maxNodes) {
      const pid = frontier[fIdx++];
      if (expanded.has(pid)) continue;
      expanded.add(pid);
      const branchLimit = pid === focusId ? 10 : (visibleNodes.size < 60 ? 10 : 6);
      const kids = expandSemanticChildren(pid, pid, branchLimit * 2);
      let added = 0;
      for (const kid of kids) {
        if (visibleNodes.size >= maxNodes) break;
        if (added >= branchLimit && kid.retainedWeight < 1024) break;
        if (kid.retainedWeight <= 0 && visibleNodes.size > 40) break;
        if (!visibleNodes.has(kid.id)) {
          ensureVisibleNode(kid.id, pid);
          frontier.push(kid.id);
          added++;
        }
      }
    }

    // Determine valid selectedId and ensure its ancestor spine + shortest retainer path are visible
    let selId = (opts.selectedId !== null && opts.selectedId !== undefined) ? (opts.selectedId | 0) : -1;
    if (selId < 0 || !readNode(rec, selId)) {
      const firstReal = Array.from(visibleNodes.values())
        .filter((n) => n.id !== focusId && !SYNTHETIC_ROOT_IDS.has(n.id))
        .sort((a, b) => b.retainedWeight - a.retainedWeight)[0];
      selId = firstReal ? firstReal.id : focusId;
    }

    // Pull chain from selId up to focusId or GC Root into visibleNodes
    if (!visibleNodes.has(selId)) {
      const chain = [];
      let cur = selId;
      const seen = new Set();
      while (cur >= 0 && !seen.has(cur) && chain.length < 18) {
        seen.add(cur);
        const d = readDomRow(rec, cur);
        if (!d) break;
        chain.push({ id: cur, idom: d.idom });
        if (visibleNodes.has(cur) || cur === focusId || cur === LIVE_ROOT_ID) break;
        cur = d.idom;
      }
      chain.reverse();
      for (let i = 0; i < chain.length; i++) {
        const item = chain[i];
        if (!visibleNodes.has(item.id)) {
          const parentId = visibleNodes.has(item.idom)
            ? item.idom
            : (i > 0 && visibleNodes.has(chain[i - 1].id) ? chain[i - 1].id : focusId);
          ensureVisibleNode(item.id, parentId);
        }
      }
    }

    // Fold accumulated backing slot stats onto their parent nodes
    for (const [pid, acc] of absorbedBacking.entries()) {
      const node = visibleNodes.get(pid);
      if (node) {
        node.absorbedBytes = acc.bytes;
        node.absorbedCount = acc.count;
      }
    }

    // Shortest retainer path from GC Root to selId
    const spRes = selId === LIVE_ROOT_ID
      ? { found: true, nodes: [LIVE_ROOT_ID] }
      : rec.graph.shortestPath(LIVE_ROOT_ID, selId, { weighted: false });
    const rawPathIds = spRes && spRes.found ? (spRes.nodes || []) : [selId];
    const retainerPath = [];
    for (const pid of rawPathIds) {
      const m = readNode(rec, pid);
      const d = readDomRow(rec, pid);
      if (!m) continue;
      if (collapseSlots && BACKING_KINDS.has(m.kindName) && pid !== selId && pid !== focusId) continue;
      retainerPath.push({
        id: pid,
        label: m.label,
        kindName: m.kindName,
        retained: d ? d.retainedWeight : m.totalBytes,
      });
    }

    // Top outgoing references & direct incoming retainers for selId
    const resolveHop = (rawEdges, dir) => {
      const seenIds = new Set();
      const out = [];
      for (const e of rawEdges) {
        const targetId = dir === 'out' ? (e.dst | 0) : (e.src | 0);
        if (targetId === selId || seenIds.has(targetId)) continue;
        const m = readNode(rec, targetId);
        if (!m) continue;
        if (collapseSlots && BACKING_KINDS.has(m.kindName)) {
          const subEdges = rec.edges.query()
            .where(q.eq(dir === 'out' ? 'src' : 'dst', targetId))
            .limit(12)
            .toArray();
          for (const se of subEdges) {
            const subId = dir === 'out' ? (se.dst | 0) : (se.src | 0);
            if (subId === selId || seenIds.has(subId)) continue;
            const sm = readNode(rec, subId);
            const sd = readDomRow(rec, subId);
            if (!sm || BACKING_KINDS.has(sm.kindName)) continue;
            seenIds.add(subId);
            out.push({
              id: subId,
              label: sm.label,
              kindName: sm.kindName,
              retained: sd ? sd.retainedWeight : sm.totalBytes,
              viaBacking: m.kindName,
            });
          }
        } else {
          seenIds.add(targetId);
          const d = readDomRow(rec, targetId);
          out.push({
            id: targetId,
            label: m.label,
            kindName: m.kindName,
            retained: d ? d.retainedWeight : m.totalBytes,
            viaBacking: null,
          });
        }
      }
      out.sort((a, b) => b.retained - a.retained);
      return out.slice(0, 16);
    };

    const selectedOutgoing = resolveHop(
      rec.edges.query().where(q.eq('src', selId)).limit(32).toArray(),
      'out'
    );
    const selectedRetainers = resolveHop(
      rec.edges.query().where(q.eq('dst', selId)).limit(24).toArray(),
      'in'
    );

    // Search filter query across full C++ table when active
    let searchMatches = [];
    if (filterText.length > 0) {
      const hitRows = rec.nodes.query()
        .where(q.or(q.contains('label', filterText), q.contains('kind_name', filterText)))
        .orderBy('total_bytes', true)
        .limit(24)
        .toArray();
      searchMatches = hitRows.map((r) => {
        const nid = r.id | 0;
        const d = readDomRow(rec, nid);
        return {
          id: nid,
          label: String(r.label || ''),
          kindName: String(r.kind_name || ''),
          retained: d ? d.retainedWeight : Number(r.total_bytes || 0),
          selfBytes: Number(r.total_bytes || 0),
          isNew: Boolean(baseAddrs && !baseAddrs.has(r.addr)),
        };
      });
    }

    // Build visible edge list: dominator backbone + retainer chain + cycle edges
    const edges = [];
    const edgeKeys = new Set();
    const pushEdge = (src, dst, flag) => {
      if (!visibleNodes.has(src) || !visibleNodes.has(dst) || src === dst) return;
      const k = `${src}->${dst}`;
      if (edgeKeys.has(k)) return;
      edgeKeys.add(k);
      edges.push({ src, dst, flag });
    };
    for (const node of visibleNodes.values()) {
      if (node.id !== focusId && node.semanticParentId >= 0) {
        pushEdge(node.semanticParentId, node.id, 'dom');
      }
    }
    for (let i = 0; i + 1 < retainerPath.length; i++) {
      pushEdge(retainerPath[i].id, retainerPath[i + 1].id, 'path');
    }
    for (const grp of rec.cycleGroups.slice(0, 6)) {
      for (const mid of grp.memberIds.slice(0, 6)) {
        if (!visibleNodes.has(mid)) continue;
        const eRows = rec.edges.query().where(q.eq('src', mid)).limit(8).toArray();
        for (const e of eRows) {
          if (rec.cycleNodeSet.has(e.dst | 0)) pushEdge(mid, e.dst | 0, 'cycle');
        }
      }
    }

    // Ranked real objects for Retainers tab (skip synthetic roots when inspecting GC Root)
    const topRetainers = Array.from(visibleNodes.values())
      .filter((n) => n.id !== focusId && (focusId !== LIVE_ROOT_ID || !SYNTHETIC_ROOT_IDS.has(n.id)))
      .filter((n) => !onlyNew || !hasDiff || n.isNew)
      .sort((a, b) => b.retainedWeight - a.retainedWeight)
      .slice(0, 14);

    // Cycle summary entries with human-readable labels
    const cycleItems = rec.cycleGroups.slice(0, 10).map((g) => {
      const leadId = g.memberIds[0];
      const lead = readNode(rec, leadId);
      const dom = readDomRow(rec, leadId);
      return {
        componentId: g.componentId,
        size: g.size,
        leadId,
        label: lead ? lead.label : `Obj#${leadId}`,
        kindName: lead ? lead.kindName : 'Object',
        retained: dom ? dom.retainedWeight : 0,
      };
    });

    baseAddrs = null;

    return {
      rec,
      base,
      diff,
      hasDiff,
      focusId,
      selectedId: selId,
      collapseSlots,
      onlyNew,
      filterText,
      breadcrumbs,
      nodes: Array.from(visibleNodes.values()),
      edges,
      rawPathIds,
      retainerPath,
      selectedMeta: visibleNodes.get(selId) || readNode(rec, selId),
      selectedDom: readDomRow(rec, selId),
      selectedOutgoing,
      selectedRetainers,
      topRetainers,
      searchMatches,
      cycleItems,
      kindSummary: rec.kindSummary,
    };
  }

  function allocRealLeak(batchCount = 40) {
    if (!globalThis.__chronosLeakLab) {
      globalThis.__chronosLeakLab = new Map();
    }
    const lab = globalThis.__chronosLeakLab;
    const baseIdx = lab.size;
    for (let i = 0; i < batchCount; i += 2) {
      const a = new LivePacketLeak(baseIdx + i, null);
      const b = new LivePacketLeak(baseIdx + i + 1, a);
      a.peer = b; // Intentional 2-object reference cycle captured with closure + Float32Array
      lab.set(`pkt_${baseIdx + i}`, a);
      lab.set(`pkt_${baseIdx + i + 1}`, b);
    }
    // Also retain a >1 MiB ArrayBuffer in off-GC ExternalStore so external_bytes delta is measurable
    const extBuf = new Float32Array(270000);
    extBuf[0] = 42.5;
    lab.set(`__externalSlab_${leakBatches}`, extBuf);
    leakBatches++;
    return { leakCount: lab.size, batches: leakBatches };
  }

  function releaseRealLeak() {
    const prev = globalThis.__chronosLeakLab ? globalThis.__chronosLeakLab.size : 0;
    globalThis.__chronosLeakLab = null;
    leakBatches = 0;
    return prev;
  }

  function getLeakLabStats() {
    return {
      active: Boolean(globalThis.__chronosLeakLab),
      retainedCount: globalThis.__chronosLeakLab ? globalThis.__chronosLeakLab.size : 0,
      batches: leakBatches,
    };
  }

  function reset() {
    nextTick = 0;
    baselineRec = null;
    snapshots.length = 0;
    telemetryTable = bro.table.create(LIVE_TELEMETRY_SCHEMA);
    releaseRealLeak();
  }

  return {
    get snapshots() { return snapshots; },
    get baseline() { return baselineRec; },
    get minTick() { return snapshots.length ? snapshots[0].tick : 0; },
    get maxTick() { return snapshots.length ? snapshots[snapshots.length - 1].tick : 0; },
    get telemetryTable() { return telemetryTable; },
    capture,
    getSnapshot,
    setBaseline,
    diffSnapshots,
    extractFocusedSubgraph,
    allocRealLeak,
    releaseRealLeak,
    getLeakLabStats,
    reset,
  };
}
