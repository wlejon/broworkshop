// 3D Terraced Subsystem + Spiral Leak Funnel Layout + CSR Graph Analysis.
// Supports both Live Bronze Heap focused subgraphs and Simulated Scenario timelines,
// packing node poses & tints into persistent GPU KernelBuffers.

import { KIND_DEFS, ROOT_ID, MAX_NODES, MAX_EDGES, formatHexAddr } from "./vm-sim.js";
import { LIVE_KIND_DEFS, BACKING_KINDS, wallNowMs } from "./live-heap.js";

const POSE_PACK = { layout: 'aos', fields: ['x', 'y', 'z', 'scale'] };
const TINT_PACK = { layout: 'aos', fields: ['r', 'g', 'b', 'glow'] };
const GOLDEN_ANGLE = 2.399963229728653;

function packOrientedEdges(edgeSpecs, posMap) {
  const count = Math.min(MAX_EDGES, edgeSpecs.length);
  const edgeData = new Float32Array(count * 16);
  let activeEdges = 0;

  for (let i = 0; i < count; i++) {
    const e = edgeSpecs[i];
    const p0 = posMap.get(e.src);
    const p1 = posMap.get(e.dst);
    if (!p0 || !p1) continue;

    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-4) continue;

    const ux = dx / len, uy = dy / len, uz = dz / len;
    const ry0 = Math.abs(uy) > 0.9 ? 0.0 : 1.0;
    const rz0 = Math.abs(uy) > 0.9 ? 1.0 : 0.0;
    let sx = ry0 * uz - rz0 * uy;
    let sy = rz0 * ux;
    let sz = -ry0 * ux;
    const slen = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1.0;
    sx /= slen; sy /= slen; sz /= slen;
    const fx = uy * sz - uz * sy;
    const fy = uz * sx - ux * sz;
    const fz = ux * sy - uy * sx;

    const rad = e.rad;
    const mx = (p0[0] + p1[0]) * 0.5;
    const my = (p0[1] + p1[1]) * 0.5;
    const mz = (p0[2] + p1[2]) * 0.5;

    const o = activeEdges * 16;
    edgeData[o + 0] = sx * rad; edgeData[o + 1] = ux * len; edgeData[o + 2] = fx * rad;  edgeData[o + 3] = mx;
    edgeData[o + 4] = sy * rad; edgeData[o + 5] = uy * len; edgeData[o + 6] = fy * rad;  edgeData[o + 7] = my;
    edgeData[o + 8] = sz * rad; edgeData[o + 9] = uz * len; edgeData[o + 10] = fz * rad; edgeData[o + 11] = mz;
    edgeData[o + 12] = e.r; edgeData[o + 13] = e.g; edgeData[o + 14] = e.b; edgeData[o + 15] = e.glow;
    activeEdges++;
  }
  return edgeData.subarray(0, activeEdges * 16);
}

function layoutTerracedTree(apexId, childrenMap, isCycleFn, tier1FilterFn) {
  const posMap = new Map();
  posMap.set(apexId, [0, 6.2, 0]);

  const rootKids = (childrenMap.get(apexId) || []).slice();
  const tier1Nodes = tier1FilterFn ? rootKids.filter(tier1FilterFn) : rootKids;
  const miscRootKids = tier1FilterFn ? rootKids.filter((id) => !tier1FilterFn(id)) : [];

  const subPos = new Map();
  const subCount = Math.max(1, tier1Nodes.length);
  for (let i = 0; i < tier1Nodes.length; i++) {
    const sid = tier1Nodes[i];
    const ang = (i / subCount) * Math.PI * 2.0 - Math.PI * 0.5;
    const rad = subCount > 10 ? 10.2 : 9.0;
    const p = [Math.cos(ang) * rad, 2.5, Math.sin(ang) * rad];
    posMap.set(sid, p);
    subPos.set(sid, { pos: p, ang });
  }
  for (let i = 0; i < miscRootKids.length; i++) {
    const ang = (i + 0.5) * 1.4;
    posMap.set(miscRootKids[i], [Math.cos(ang) * 3.0, 4.4, Math.sin(ang) * 3.0]);
  }

  const placeLeavesAround = (anchorPos, baseAng, parentId, tierDepth) => {
    const kids = childrenMap.get(parentId) || [];
    if (kids.length === 0) return;
    const m = kids.length;
    for (let i = 0; i < m; i++) {
      const kid = kids[i];
      if (posMap.has(kid)) continue;
      const inCycle = isCycleFn(kid);
      const spread = (inCycle ? 1.25 : 1.15) * (m > 6 ? 1.35 : 1.0);
      const a = m > 6
        ? (i * GOLDEN_ANGLE)
        : (baseAng + ((i - (m - 1) * 0.5) * 0.82) + (inCycle ? 0.65 : 0.0));
      const px = anchorPos[0] + Math.cos(a) * spread;
      const py = anchorPos[1] - (inCycle ? 0.45 : 0.65) - (tierDepth > 3 ? 0.25 : 0.0) - (m > 6 ? i * 0.12 : 0.0);
      const pz = anchorPos[2] + Math.sin(a) * spread;
      posMap.set(kid, [px, py, pz]);
      placeLeavesAround([px, py, pz], a + 0.5, kid, tierDepth + 1);
    }
  };

  for (const sid of tier1Nodes) {
    const { pos: hub, ang: hubAng } = subPos.get(sid);
    const kids = (childrenMap.get(sid) || []).slice();
    const m = kids.length;
    if (m <= 8) {
      for (let i = 0; i < m; i++) {
        const kid = kids[i];
        if (posMap.has(kid)) continue;
        const a = hubAng + (i - (m - 1) * 0.5) * 0.65;
        const r = 2.6;
        const p = [hub[0] + Math.cos(a) * r, hub[1] - 2.6, hub[2] + Math.sin(a) * r];
        posMap.set(kid, p);
        placeLeavesAround(p, a, kid, 2);
      }
    } else {
      const verticalSpan = Math.min(10.5, 3.6 + Math.sqrt(m) * 1.25);
      for (let i = 0; i < m; i++) {
        const kid = kids[i];
        if (posMap.has(kid)) continue;
        const t = i / Math.max(1, m - 1);
        const a = i * GOLDEN_ANGLE;
        const rad = 1.9 + Math.sqrt(t) * 2.8;
        const p = [
          hub[0] + Math.cos(a) * rad,
          hub[1] - 1.85 - t * verticalSpan,
          hub[2] + Math.sin(a) * rad,
        ];
        posMap.set(kid, p);
        placeLeavesAround(p, a, kid, 2);
      }
    }
  }

  for (const mk of miscRootKids) {
    const p = posMap.get(mk);
    if (p) placeLeavesAround(p, 0.3, mk, 2);
  }

  return { posMap, tier1Nodes };
}

export function createGraphLayoutEngine() {
  const poseKb = bro.kernel.createBuffer(MAX_NODES * 16);
  const tintKb = bro.kernel.createBuffer(MAX_NODES * 16);
  let lastState = null;

  function buildLive3dState(subgraph) {
    const rec = subgraph.rec;
    const focusId = subgraph.focusId;
    const selId = subgraph.selectedId;
    const visNodes = subgraph.nodes;
    const activeCount = Math.min(MAX_NODES, visNodes.length);

    const byId = new Map();
    const childrenMap = new Map();
    let maxRetainedNonApex = 1;
    for (const n of visNodes) {
      byId.set(n.id, n);
      if (n.id !== focusId && n.retainedWeight > maxRetainedNonApex) {
        maxRetainedNonApex = n.retainedWeight;
      }
      if (n.id !== focusId && n.semanticParentId >= 0) {
        if (!childrenMap.has(n.semanticParentId)) childrenMap.set(n.semanticParentId, []);
        childrenMap.get(n.semanticParentId).push(n.id);
      }
    }
    for (const list of childrenMap.values()) {
      list.sort((a, b) => (byId.get(b)?.retainedWeight || 0) - (byId.get(a)?.retainedWeight || 0));
    }

    const { posMap, tier1Nodes } = layoutTerracedTree(
      focusId,
      childrenMap,
      (nid) => (byId.get(nid)?.sccSize || 1) > 1,
      null
    );

    let orphanIdx = 0;
    for (const n of visNodes) {
      if (!posMap.has(n.id)) {
        const ang = orphanIdx * GOLDEN_ANGLE;
        posMap.set(n.id, [Math.cos(ang) * 14.0, -6.5, Math.sin(ang) * 14.0]);
        orphanIdx++;
      }
    }

    const pathNodeSet = new Set(subgraph.retainerPath.map((p) => p.id));
    const renderTbl = bro.table.create({
      id: 'i32', kind: 'i32',
      x: 'f32', y: 'f32', z: 'f32', scale: 'f32',
      r: 'f32', g: 'f32', b: 'f32', glow: 'f32',
      retained_bytes: 'f32', self_bytes: 'f32', dom_depth: 'i32', scc_size: 'i32',
    });

    const idArr = new Int32Array(activeCount);
    const kindArr = new Int32Array(activeCount);
    const xArr = new Float32Array(activeCount);
    const yArr = new Float32Array(activeCount);
    const zArr = new Float32Array(activeCount);
    const sArr = new Float32Array(activeCount);
    const rArr = new Float32Array(activeCount);
    const gArr = new Float32Array(activeCount);
    const bArr = new Float32Array(activeCount);
    const wArr = new Float32Array(activeCount);
    const retArr = new Float32Array(activeCount);
    const selfArr = new Float32Array(activeCount);
    const depthArr = new Int32Array(activeCount);
    const sccArr = new Int32Array(activeCount);

    for (let i = 0; i < activeCount; i++) {
      const n = visNodes[i];
      const [px, py, pz] = posMap.get(n.id) || [0, 0, 0];
      const def = LIVE_KIND_DEFS[n.kind] || LIVE_KIND_DEFS[1];
      const retRatio = n.id === focusId ? 1.0 : Math.min(1.0, n.retainedWeight / maxRetainedNonApex);
      const isTier1 = tier1Nodes.includes(n.id);
      const sc = n.id === focusId
        ? 0.98
        : (isTier1
            ? (0.48 + Math.min(0.42, Math.sqrt(retRatio) * 0.42))
            : (0.20 + Math.min(0.30, Math.log10(1 + n.retainedWeight / 1024) * 0.12)));

      let cr = def.rgb[0], cg = def.rgb[1], cb = def.rgb[2];
      let glow = 0.24 + retRatio * 0.36;
      if (n.id === selId && selId !== focusId) {
        cr = 0.95; cg = 0.98; cb = 1.00; glow = 1.25;
      } else if (n.id === focusId) {
        cr = 1.00; cg = 0.83; cb = 0.28; glow = 0.88;
      } else if (subgraph.hasDiff && n.isNew) {
        cr = 1.00; cg = 0.30; cb = 0.28; glow = 0.94;
      } else if (n.sccSize > 1) {
        cr = 1.00; cg = 0.22; cb = 0.82; glow = 0.86;
      } else if (subgraph.onlyNew && subgraph.hasDiff && !pathNodeSet.has(n.id)) {
        cr *= 0.36; cg *= 0.36; cb *= 0.36; glow = 0.08;
      } else if (pathNodeSet.has(n.id)) {
        glow = 0.72;
      }

      idArr[i] = n.id;
      kindArr[i] = n.kind;
      xArr[i] = px; yArr[i] = py; zArr[i] = pz; sArr[i] = sc;
      rArr[i] = cr; gArr[i] = cg; bArr[i] = cb; wArr[i] = glow;
      retArr[i] = n.retainedWeight;
      selfArr[i] = n.totalBytes + (n.absorbedBytes || 0);
      depthArr[i] = n.depth;
      sccArr[i] = n.sccSize;
    }

    renderTbl.insertMany({
      id: idArr, kind: kindArr,
      x: xArr, y: yArr, z: zArr, scale: sArr,
      r: rArr, g: gArr, b: bArr, glow: wArr,
      retained_bytes: retArr, self_bytes: selfArr, dom_depth: depthArr, scc_size: sccArr,
    });
    renderTbl.createSpatialIndex('pos3d', ['x', 'y', 'z'], 2.5);

    const posePackRes = renderTbl.packDirtyToKernelBuffer(0, POSE_PACK, poseKb);
    renderTbl.packDirtyToKernelBuffer(0, TINT_PACK, tintKb);

    const edgeSpecs = [];
    for (const e of subgraph.edges) {
      if (e.flag === 'path') {
        edgeSpecs.push({ src: e.src, dst: e.dst, rad: 1.55, r: 0.28, g: 0.96, b: 1.00, glow: 1.0 });
      } else if (e.flag === 'cycle') {
        edgeSpecs.push({ src: e.src, dst: e.dst, rad: 1.25, r: 1.00, g: 0.24, b: 0.82, glow: 1.0 });
      } else if (e.src === focusId) {
        edgeSpecs.push({ src: e.src, dst: e.dst, rad: 0.95, r: 0.96, g: 0.78, b: 0.32, glow: 0.95 });
      } else {
        const dn = byId.get(e.dst);
        const isNewEdge = Boolean(subgraph.hasDiff && dn && dn.isNew);
        edgeSpecs.push(isNewEdge
          ? { src: e.src, dst: e.dst, rad: 0.62, r: 1.00, g: 0.36, b: 0.32, glow: 0.85 }
          : { src: e.src, dst: e.dst, rad: 0.38, r: 0.34, g: 0.48, b: 0.70, glow: 0.42 });
      }
    }
    const edgeData = packOrientedEdges(edgeSpecs, posMap);

    // Top 6 semantic hubs for 2D projected overlay callouts
    const overlayHubs = subgraph.topRetainers
      .filter((n) => !BACKING_KINDS.has(n.kindName))
      .slice(0, 6)
      .map((n) => ({
        id: n.id,
        label: n.label,
        kindName: n.kindName,
        retained: n.retainedWeight,
        isNew: n.isNew,
        pos: posMap.get(n.id) || [0, 0, 0],
      }));

    lastState = {
      mode: 'live',
      tick: rec.tick,
      domMs: rec.domMs,
      totalNodes: rec.stats.nodeCount,
      liveNodes: activeCount,
      liveEdges: edgeData.length / 16,
      liveBytes: rec.stats.totalHeapBytes,
      totalSelfBytes: rec.stats.totalSelfBytes,
      externalBytes: rec.stats.externalBytes,
      cycleNodes: rec.cycleNodes,
      sccCount: rec.sccCount,
      focusId,
      focusMeta: byId.get(focusId) || null,
      selectedId: selId,
      selectedMeta: subgraph.selectedMeta,
      selectedPos: posMap.get(selId) || [0, 0, 0],
      selectedDom: subgraph.selectedDom,
      selectedPath: subgraph.retainerPath,
      rootPos: posMap.get(focusId) || [0, 6.2, 0],
      overlayHubs,
      subgraph,
      renderTbl,
      posePackRes,
      edgeData,
    };
    return lastState;
  }

  function build3dState(tick, nodesSnap, edgesSnap, selectedId = ROOT_ID, preset = 'closure_leak') {
    const t0 = wallNowMs();
    const graph = bro.table.createGraph(edgesSnap, {
      srcCol: 'src', dstCol: 'dst', weightCol: 'weight', directed: true, buildReverse: true,
    });
    const domTbl = graph.dominators(ROOT_ID, {
      nodeTable: nodesSnap, nodeIdCol: 'id', selfWeightCol: 'self_bytes',
    });
    const sccTbl = graph.connectedComponents({ weaklyConnected: false });
    const domMs = Math.max(0, wallNowMs() - t0);

    const nRows = nodesSnap.rowCount;
    const byId = new Map();
    for (let i = 0; i < nRows; i++) {
      const id = nodesSnap.get(i, 'id') | 0;
      const rawLabel = nodesSnap.get(i, 'label');
      byId.set(id, {
        id,
        addr: nodesSnap.get(i, 'addr'),
        kind: nodesSnap.get(i, 'kind') | 0,
        label: rawLabel ? String(rawLabel) : `Obj#${id}`,
        gen: nodesSnap.get(i, 'gen') | 0,
        selfBytes: Number(nodesSnap.get(i, 'self_bytes') || 0),
      });
    }

    const sccCounts = new Map();
    const nodeToScc = new Map();
    for (let i = 0; i < sccTbl.rowCount; i++) {
      const nid = sccTbl.get(i, 'node_id') | 0;
      const cid = sccTbl.get(i, 'component_id') | 0;
      nodeToScc.set(nid, cid);
      sccCounts.set(cid, (sccCounts.get(cid) || 0) + 1);
    }
    let multiSccGroups = 0;
    for (const cnt of sccCounts.values()) if (cnt > 1) multiSccGroups++;

    const domInfo = new Map();
    const childrenMap = new Map();
    let totalRetained = 0;
    let maxRetainedNonRoot = 1;
    for (let i = 0; i < domTbl.rowCount; i++) {
      const nid = domTbl.get(i, 'node_id') | 0;
      const idom = domTbl.get(i, 'idom') | 0;
      const depth = domTbl.get(i, 'dom_depth') | 0;
      const retained = Number(domTbl.get(i, 'retained_weight') || 0);
      if (nid === ROOT_ID) totalRetained = retained;
      else if (retained > maxRetainedNonRoot) maxRetainedNonRoot = retained;
      domInfo.set(nid, { nid, idom, depth, domCnt: 0, retained });
      if (nid !== ROOT_ID && idom >= 0) {
        if (!childrenMap.has(idom)) childrenMap.set(idom, []);
        childrenMap.get(idom).push(nid);
      }
    }

    const countSubtree = (nid) => {
      const info = domInfo.get(nid);
      if (!info) return 0;
      let total = 0;
      for (const k of childrenMap.get(nid) || []) total += 1 + countSubtree(k);
      info.domCnt = total;
      return total;
    };
    countSubtree(ROOT_ID);
    for (const [pid, list] of childrenMap.entries()) {
      list.sort((a, b) => (pid === ROOT_ID ? 0 : a - b));
    }

    const { posMap, tier1Nodes } = layoutTerracedTree(
      ROOT_ID,
      childrenMap,
      (nid) => (sccCounts.get(nodeToScc.get(nid)) || 1) > 1,
      (nid) => byId.get(nid)?.kind === 1
    );

    let orphanIdx = 0;
    for (const [nid] of byId) {
      if (!posMap.has(nid)) {
        const ang = orphanIdx * GOLDEN_ANGLE;
        posMap.set(nid, [Math.cos(ang) * 14.0, -6.5, Math.sin(ang) * 14.0]);
        orphanIdx++;
      }
    }

    const selId = byId.has(selectedId) ? selectedId : (tier1Nodes[0] ?? ROOT_ID);
    const pathRes = selId === ROOT_ID
      ? { found: true, nodes: [ROOT_ID], edgeLocs: [], totalWeight: 0 }
      : graph.shortestPath(ROOT_ID, selId, { weighted: false });
    const pathEdgeSet = new Set();
    const pathNodeSet = new Set(pathRes.nodes || []);
    for (let i = 0; i + 1 < (pathRes.nodes || []).length; i++) {
      pathEdgeSet.add(`${pathRes.nodes[i]}->${pathRes.nodes[i + 1]}`);
    }

    const activeIds = Array.from(byId.keys()).sort((a, b) => a - b);
    const activeCount = Math.min(MAX_NODES, activeIds.length);
    const renderTbl = bro.table.create({
      id: 'i32', kind: 'i32',
      x: 'f32', y: 'f32', z: 'f32', scale: 'f32',
      r: 'f32', g: 'f32', b: 'f32', glow: 'f32',
      retained_bytes: 'f32', self_bytes: 'f32', dom_depth: 'i32', scc_size: 'i32',
    });

    const idArr = new Int32Array(activeCount);
    const kindArr = new Int32Array(activeCount);
    const xArr = new Float32Array(activeCount);
    const yArr = new Float32Array(activeCount);
    const zArr = new Float32Array(activeCount);
    const sArr = new Float32Array(activeCount);
    const rArr = new Float32Array(activeCount);
    const gArr = new Float32Array(activeCount);
    const bArr = new Float32Array(activeCount);
    const wArr = new Float32Array(activeCount);
    const retArr = new Float32Array(activeCount);
    const selfArr = new Float32Array(activeCount);
    const depthArr = new Int32Array(activeCount);
    const sccArr = new Int32Array(activeCount);

    let cycleNodeCount = 0;
    let totalSelfBytes = 0;
    const topDominators = [];
    const subsystemSummaries = [];

    for (let i = 0; i < activeCount; i++) {
      const nid = activeIds[i];
      const meta = byId.get(nid);
      const di = domInfo.get(nid) || { idom: -1, depth: 0, domCnt: 0, retained: meta.selfBytes };
      const sccSz = sccCounts.get(nodeToScc.get(nid)) || 1;
      const inCycle = sccSz > 1;
      if (inCycle) cycleNodeCount++;
      totalSelfBytes += meta.selfBytes;

      const [px, py, pz] = posMap.get(nid) || [0, 0, 0];
      const def = KIND_DEFS[meta.kind] || KIND_DEFS[3];
      const retRatio = nid === ROOT_ID ? 1.0 : Math.min(1.0, di.retained / maxRetainedNonRoot);
      const sc = nid === ROOT_ID
        ? 0.96
        : (meta.kind === 1
            ? (0.58 + Math.min(0.42, retRatio * 0.42))
            : (0.20 + Math.min(0.28, Math.log10(1 + di.retained / 1024) * 0.14)));

      let cr = def.rgb[0], cg = def.rgb[1], cb = def.rgb[2], glow = 0.25 + retRatio * 0.38;
      if (nid === selId && selId !== ROOT_ID) {
        cr = 0.95; cg = 0.98; cb = 1.00; glow = 1.25;
      } else if (inCycle) {
        cr = 1.00; cg = 0.20; cb = 0.80; glow = 0.88;
      } else if (meta.kind === 1 && retRatio > 0.55 && preset === 'closure_leak') {
        cr = 1.00; cg = 0.26; cb = 0.24; glow = 0.92;
      } else if (pathNodeSet.has(nid) && nid !== ROOT_ID) {
        glow = 0.72;
      }

      idArr[i] = nid; kindArr[i] = meta.kind;
      xArr[i] = px; yArr[i] = py; zArr[i] = pz; sArr[i] = sc;
      rArr[i] = cr; gArr[i] = cg; bArr[i] = cb; wArr[i] = glow;
      retArr[i] = di.retained; selfArr[i] = meta.selfBytes;
      depthArr[i] = di.depth; sccArr[i] = sccSz;

      const entry = {
        id: nid, label: meta.label, addrHex: formatHexAddr(meta.addr),
        kindName: def.name, retained: di.retained, selfBytes: meta.selfBytes,
        domCnt: di.domCnt, sccSz, pos: [px, py, pz],
      };
      if (meta.kind === 1) subsystemSummaries.push(entry);
      if (nid !== ROOT_ID) topDominators.push(entry);
    }

    renderTbl.insertMany({
      id: idArr, kind: kindArr,
      x: xArr, y: yArr, z: zArr, scale: sArr,
      r: rArr, g: gArr, b: bArr, glow: wArr,
      retained_bytes: retArr, self_bytes: selfArr, dom_depth: depthArr, scc_size: sccArr,
    });
    renderTbl.createSpatialIndex('pos3d', ['x', 'y', 'z'], 2.5);
    const posePackRes = renderTbl.packDirtyToKernelBuffer(0, POSE_PACK, poseKb);
    renderTbl.packDirtyToKernelBuffer(0, TINT_PACK, tintKb);

    const eCount = Math.min(MAX_EDGES, edgesSnap.rowCount);
    const edgeSpecs = [];
    for (let i = 0; i < eCount; i++) {
      const sId = edgesSnap.get(i, 'src') | 0;
      const dId = edgesSnap.get(i, 'dst') | 0;
      const onPath = pathEdgeSet.has(`${sId}->${dId}`);
      const dScc = sccCounts.get(nodeToScc.get(dId)) || 1;
      const sScc = sccCounts.get(nodeToScc.get(sId)) || 1;
      const isCycleEdge = (dScc > 1 && sScc > 1 && nodeToScc.get(sId) === nodeToScc.get(dId));
      if (onPath) edgeSpecs.push({ src: sId, dst: dId, rad: 1.55, r: 0.28, g: 0.96, b: 1.00, glow: 1.0 });
      else if (isCycleEdge) edgeSpecs.push({ src: sId, dst: dId, rad: 1.25, r: 1.00, g: 0.24, b: 0.82, glow: 1.0 });
      else if (sId === ROOT_ID) edgeSpecs.push({ src: sId, dst: dId, rad: 0.95, r: 0.96, g: 0.78, b: 0.32, glow: 0.95 });
      else edgeSpecs.push({ src: sId, dst: dId, rad: 0.36, r: 0.34, g: 0.48, b: 0.70, glow: 0.42 });
    }
    const edgeData = packOrientedEdges(edgeSpecs, posMap);

    topDominators.sort((a, b) => b.retained - a.retained);
    subsystemSummaries.sort((a, b) => b.retained - a.retained);
    const totalHeap = totalRetained > 0 ? totalRetained : totalSelfBytes;
    const topSub = subsystemSummaries[0] || null;
    const namedPath = (pathRes.nodes || []).map((id) => {
      const m = byId.get(id);
      return m ? `${m.label}(#${id})` : `#${id}`;
    });

    lastState = {
      mode: 'sim',
      tick, domMs, liveNodes: activeCount, liveEdges: edgeData.length / 16,
      liveBytes: totalHeap, totalSelfBytes, cycleNodes: cycleNodeCount, sccCount: multiSccGroups,
      selectedId: selId, selectedMeta: byId.get(selId) || null, selectedPos: posMap.get(selId) || [0, 0, 0],
      selectedDom: domInfo.get(selId) || null,
      selectedIdomLabel: byId.get(domInfo.get(selId)?.idom)?.label || 'none',
      selectedSccSize: sccCounts.get(nodeToScc.get(selId)) || 1,
      shortestPath: pathRes, namedPath, topDominators: topDominators.slice(0, 5),
      subsystemSummaries, topSub, topShare: topSub && totalHeap > 0 ? (topSub.retained / totalHeap) : 0,
      rootPos: posMap.get(ROOT_ID) || [0, 6.2, 0], renderTbl, posePackRes, edgeData,
    };
    return lastState;
  }

  return { poseKb, tintKb, get lastState() { return lastState; }, buildLive3dState, build3dState };
}
