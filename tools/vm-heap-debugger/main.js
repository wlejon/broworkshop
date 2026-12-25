// Heap Debugger: the live bronze heap, its growth between snapshots, and its
// dominators and retainers in 3D.

import { $, rowKeys } from "/lib/kit/dom.js";
import { sceneViewport, orbitRotation, Camera } from "/lib/kit/viewport3d.js";
import { h } from "/lib/kit/index.js";
import {
  KIND_DEFS, PRESET_META, ROOT_ID, MAX_NODES,
  createVmHeapSession, formatHexAddr,
} from "./vm-sim.js";
import { LIVE_KIND_DEFS, LIVE_ROOT_ID, createLiveHeapSession } from "./live-heap.js";
import { createGraphLayoutEngine } from "./graph-layout.js";
import {
  drawRetainedHistoryChart, drawKindSelfBytesChart,
  drawLiveBreakdownChart, drawHeapOverlayLabels,
} from "./charts.js";

const fs = require('fs');
const os = require('os');
const path = require('path');

const SCENE_HOOK_BK = `
module heap_nodes_hook;
import mesh;
@binding(4, 14) var poses: read_buffer<vec4<f32>>;
@binding(4, 15) var tints: read_buffer<vec4<f32>>;

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var out = v;
    let p = poses[v.instance_index];
    out.pos = out.pos * p.w + p.xyz;
    out.v0 = tints[v.instance_index];
    return out;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let glow = v.v0.a;
    out.base_color = v.v0.rgb * 0.72;
    out.emissive = v.v0.rgb * glow;
    return out;
}
`;

const q = bro.table;

const vp = sceneViewport('#gpu-canvas', {
  orbit: { target: [0, -0.5, 0], rot: orbitRotation(0.55, -0.34), dist: 30, fov: 46, near: 0.2, far: 300 },
  controls: { minDist: 6, maxDist: 140 },
});
const { scene, cam, canvas } = vp;
const overlayCanvas = $('#overlay-canvas');

scene.setAmbient([0.07, 0.10, 0.17]);
scene.setToneMap({ mode: 'aces' });
scene.setExposure({ compensation: 0.18 });
scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.35], color: [0.95, 0.98, 1.0], intensity: 2.2 });
scene.createLight({ type: 'directional', direction: [0.65, 0.45, 0.55], color: [0.25, 0.55, 0.98], intensity: 1.0 });

scene.createMesh({
  mesh: 'torus', majorRadius: 9.0, minorRadius: 0.04, majorSegments: 72, minorSegments: 8,
  color: '#1b2b42', emissive: 0.14, emissiveColor: '#34d4ff', y: 2.5,
});
scene.createMesh({
  mesh: 'torus', majorRadius: 12.0, minorRadius: 0.05, majorSegments: 72, minorSegments: 8,
  color: '#131f30', emissive: 0.10, emissiveColor: '#2888cc', y: -8.5,
});

const layout = createGraphLayoutEngine();

const idRows = new Float32Array(MAX_NODES * 16);
for (let i = 0; i < MAX_NODES; i++) {
  const o = i * 16;
  idRows[o] = 1; idRows[o + 5] = 1; idRows[o + 10] = 1;
  idRows[o + 12] = 1; idRows[o + 13] = 1; idRows[o + 14] = 1; idRows[o + 15] = 1;
}
const nodesMesh = scene.createInstancedMesh({ mesh: Mesh.sphere(0.85, 16, 12), roughness: 0.26, metallic: 0.22, instances: idRows });
nodesMesh.setShader({ module: SCENE_HOOK_BK });
nodesMesh.setShaderBuffer('poses', layout.poseKb);
nodesMesh.setShaderBuffer('tints', layout.tintKb);
nodesMesh.setInstanceCullSpheres(layout.poseKb);
nodesMesh.setCullBounds([-60, -40, -60], [60, 40, 60]);

const edgeInit = new Float32Array(16);
edgeInit[0] = 0.01; edgeInit[5] = 0.01; edgeInit[10] = 0.01;
edgeInit[12] = 0.3; edgeInit[13] = 0.5; edgeInit[14] = 0.8; edgeInit[15] = 0.5;
const edgeNode = scene.createInstancedMesh({
  mesh: Mesh.cylinder(0.055, 0.5, 8), roughness: 0.35, metallic: 0.25, unlit: true, instances: edgeInit,
});
edgeNode.setCullBounds([-60, -40, -60], [60, 40, 60]);

const state = {
  mode: 'live',
  preset: 'closure_leak',
  playing: false,
  autoOrbit: true,
  inspectedTick: 0,
  focusId: LIVE_ROOT_ID,
  selectedId: null,
  collapseSlots: true,
  onlyNew: false,
  filterText: '',
  activeTab: 'retainers',
  lastRqInfo: { recomputedChunks: 0, reusedChunks: 0 },
  lastSelfSum: 0,
  lastDiff: null,
  tlFileStats: null,
};

let liveSession = createLiveHeapSession();
let simSession = null;
let snapshotRq = null;
let playTimer = 0;

function fmtKB(b) {
  const sign = b < 0 ? '-' : '';
  const ab = Math.abs(b);
  if (ab >= 1024 * 1024) return `${sign}${(ab / (1024 * 1024)).toFixed(2)} MB`;
  return `${sign}${(ab / 1024).toFixed(1)} KB`;
}

function kvRow(k, v) {
  return h('div', null, h('span', null, k), h('b', null, v));
}

function renderLegend() {
  const defs = state.mode === 'live' ? LIVE_KIND_DEFS : KIND_DEFS;
  const el = $('#kind-legend');
  el.innerHTML = '';
  for (const k of defs) {
    el.appendChild(h('span.sci-legend-swatch', null,
      h('span.sci-legend-dot', { style: { background: k.hex } }),
      h('span', null, k.name)
    ));
  }
}

function updateLiveVerdict(st) {
  const el = $('#verdict-box');
  el.className = 'dbg-verdict';
  const sg = st.subgraph;
  const rec = sg.rec;
  const diff = sg.diff;

  if (diff && diff.hasDiff && diff.bytesDelta >= 64 * 1024) {
    const topL = diff.topGrowingLabel;
    const topK = diff.topGrowingKind;
    el.textContent = `Heap Growth Detected (+${fmtKB(diff.bytesDelta)} · +${diff.nodeDelta} objs vs t=${diff.fromTick}): ` +
      (topL ? `top signature "${topL.label}" (+${topL.countDelta} · +${fmtKB(topL.bytesDelta)}). ` : '') +
      (topK ? `Largest kind growth: ${topK.kindName} (+${fmtKB(topK.bytesDelta)}). ` : '') +
      `Switch to Growth Δ tab or click coral nodes to trace retainer chains.`;
    return;
  }
  if (diff && diff.hasDiff && diff.bytesDelta <= -64 * 1024) {
    el.classList.add('ok');
    el.textContent = `GC Reclamation Verified (${fmtKB(diff.bytesDelta)} · ${diff.nodeDelta} objs vs t=${diff.fromTick}): ` +
      `Heap now ${fmtKB(st.liveBytes)} (${fmtKB(st.totalSelfBytes)} GC + ${fmtKB(st.externalBytes)} External).`;
    return;
  }
  if (rec.sccCount > 0 && st.cycleNodes > 4) {
    el.classList.add('ok');
    el.textContent = `Live Bronze Heap Baseline (t=${rec.tick}): ${fmtKB(st.liveBytes)} across ${st.totalNodes} objs ` +
      `(${fmtKB(st.totalSelfBytes)} GC + ${fmtKB(st.externalBytes)} External) · ${rec.sccCount} cycle groups (Cycles tab).`;
    return;
  }
  el.classList.add('ok');
  const topKind = sg.kindSummary[0];
  el.textContent = `Live Bronze Heap Baseline (t=${rec.tick}): ${st.totalNodes} objects · ` +
    `${fmtKB(st.totalSelfBytes)} GC + ${fmtKB(st.externalBytes)} External. ` +
    `Heaviest kind: ${topKind ? `${topKind.kindName} (${fmtKB(topKind.totalBytes)})` : 'none'}. Capture after changes or run Alloc Real Leak.`;
}

function syncDomList(container, items, makeFn, updateFn) {
  while (container.children.length < items.length) {
    container.appendChild(makeFn());
  }
  for (let i = 0; i < container.children.length; i++) {
    const el = container.children[i];
    if (i < items.length) {
      el.style.display = '';
      updateFn(el, items[i], i);
    } else {
      el.style.display = 'none';
    }
  }
}

function wireDelegatedLists() {
  const listEl = $('#top-retainers');
  rowKeys(listEl, '.dbg-ret-row');
  listEl.addEventListener('click', (e) => {
    const row = e.target.closest('.dbg-ret-row');
    if (!row || !row.dataset.nid) return;
    state.selectedId = parseInt(row.dataset.nid, 10);
    if (state.mode === 'live') renderLiveView();
    else inspectSimTick(state.inspectedTick, false);
  });
  listEl.addEventListener('dblclick', (e) => {
    if (state.mode !== 'live') return;
    const row = e.target.closest('.dbg-ret-row');
    if (!row || row.dataset.nodrill === '1' || !row.dataset.nid) return;
    focusSubtree(parseInt(row.dataset.nid, 10));
  });
  $('#breadcrumb-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('.dbg-crumb');
    if (!btn || !btn.dataset.nid) return;
    focusSubtree(parseInt(btn.dataset.nid, 10));
  });
  $('#retainer-chain').addEventListener('click', (e) => {
    const btn = e.target.closest('.dbg-hop');
    if (!btn || !btn.dataset.nid) return;
    state.selectedId = parseInt(btn.dataset.nid, 10);
    renderLiveView();
  });
}
wireDelegatedLists();

function renderLiveSidebar(st) {
  updateLiveVerdict(st);

  const sg = st.subgraph;
  const rec = sg.rec;
  const base = sg.base;
  const diff = sg.diff;

  const badge = $('#preset-badge');
  badge.className = `k-badge ${diff && diff.hasDiff && diff.bytesDelta >= 64 * 1024 ? 'warn' : 'ok'}`;
  badge.textContent = diff && diff.hasDiff ? `LIVE DIFF Δ${diff.bytesDelta >= 0 ? '+' : ''}${fmtKB(diff.bytesDelta)}` : 'LIVE HEAP';

  const kvItems = [
    ['Active vs Baseline', `t=${rec.tick} vs Base t=${base.tick} (${rec.tag})`],
    ['Total Live Objects', `${rec.stats.nodeCount} objs · ${rec.stats.edgeCount} refs`],
    ['GC / External / Total', `${fmtKB(st.totalSelfBytes)} / ${fmtKB(st.externalBytes)} / ${fmtKB(st.liveBytes)}`],
    diff && diff.hasDiff
      ? [`Delta (t=${base.tick}->${rec.tick})`, `${diff.bytesDelta >= 0 ? '+' : ''}${fmtKB(diff.bytesDelta)} (${diff.nodeDelta >= 0 ? '+' : ''}${diff.nodeDelta} objs)`]
      : ['VM Young / Old / Com', `${fmtKB(rec.stats.youngUsedBytes)} / ${fmtKB(rec.stats.oldUsedBytes)} / ${fmtKB(rec.stats.committedBytes)}`],
    ['Capture + Dominator', `${rec.stats.captureMs.toFixed(1)} ms + ${rec.domMs.toFixed(1)} ms`],
  ];
  if (rec.stats.gpuTotalBytes > 0) {
    const used = Math.max(0, rec.stats.gpuTotalBytes - rec.stats.gpuFreeBytes);
    const toGB = (b) => `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    kvItems.push(['GPU VRAM', `${toGB(used)} / ${toGB(rec.stats.gpuTotalBytes)}`]);
  }
  syncDomList(
    $('#diff-vitals'),
    kvItems,
    () => h('div', null, h('span'), h('b')),
    (el, [k, v]) => { el.children[0].textContent = k; el.children[1].textContent = v; }
  );

  syncDomList(
    $('#breadcrumb-bar'),
    sg.breadcrumbs,
    () => h('button.dbg-crumb'),
    (el, b, i) => {
      el.className = `dbg-crumb${i === sg.breadcrumbs.length - 1 ? ' cur' : ''}`;
      el.dataset.nid = String(b.id);
      el.textContent = `${i > 0 ? '› ' : ''}${b.label.slice(0, 20)} (${fmtKB(b.retained)})`;
    }
  );

  const explorerRows = [];
  if (state.filterText.trim().length > 0 && state.activeTab === 'retainers') {
    if (sg.searchMatches.length === 0) {
      explorerRows.push({ empty: true, name: 'No heap objects match filter.', size: '' });
    } else {
      for (const hit of sg.searchMatches) {
        explorerRows.push({
          nid: hit.id, active: hit.id === st.selectedId, isNew: hit.isNew,
          name: `${hit.label} [${hit.kindName}]`, size: fmtKB(hit.retained),
        });
      }
    }
  } else if (state.activeTab === 'retainers') {
    for (const item of sg.topRetainers) {
      const pct = st.liveBytes > 0 ? Math.round((item.retainedWeight / st.liveBytes) * 100) : 0;
      explorerRows.push({
        nid: item.id, active: item.id === st.selectedId, isNew: sg.hasDiff && item.isNew,
        name: `${sg.hasDiff && item.isNew ? '● ' : ''}${item.label}`, size: `${fmtKB(item.retainedWeight)} · ${pct}%`,
      });
    }
  } else if (state.activeTab === 'growth') {
    const items = diff && diff.hasDiff ? diff.labelDeltas : [];
    if (items.length === 0) {
      explorerRows.push({
        empty: true,
        name: diff && diff.hasDiff ? 'No deltas >= 128 B vs baseline.' : 'Capture new snapshot to see growth.',
        size: '',
      });
    } else {
      for (const d of items) {
        const sign = d.bytesDelta >= 0 ? '+' : '';
        explorerRows.push({
          nid: d.sampleId, nodrill: true, cls: d.bytesDelta >= 0 ? 'pos' : 'neg',
          name: `${d.label || d.kindName} (${d.countDelta >= 0 ? '+' : ''}${d.countDelta})`,
          size: `${sign}${fmtKB(d.bytesDelta)}`,
        });
      }
    }
  } else if (state.activeTab === 'children') {
    if (sg.selectedOutgoing.length === 0) {
      explorerRows.push({ empty: true, name: 'Selected object holds 0 outgoing edges.', size: '' });
    } else {
      for (const ch of sg.selectedOutgoing) {
        explorerRows.push({
          nid: ch.id, name: `${ch.label}${ch.viaBacking ? ` (via ${ch.viaBacking})` : ''}`, size: fmtKB(ch.retained),
        });
      }
    }
  } else if (state.activeTab === 'cycles') {
    if (sg.cycleItems.length === 0) {
      explorerRows.push({ empty: true, name: '0 strong reference cycles in snapshot.', size: '' });
    } else {
      for (const c of sg.cycleItems) {
        explorerRows.push({
          nid: c.leadId, active: c.leadId === st.selectedId, nodrill: true,
          name: `${c.label} (${c.size} nodes)`, size: fmtKB(c.retained),
        });
      }
    }
  }

  syncDomList(
    $('#top-retainers'),
    explorerRows,
    () => h('div.dbg-ret-row', null, h('span.dbg-ret-name'), h('span.dbg-ret-size')),
    (el, r) => {
      el.className = `dbg-ret-row${r.active ? ' active' : ''}${r.isNew ? ' is-new' : ''}`;
      el.dataset.nid = r.nid !== null && r.nid !== undefined ? String(r.nid) : '';
      el.dataset.nodrill = r.nodrill ? '1' : '';
      el.children[0].textContent = r.name;
      el.children[1].className = `dbg-ret-size${r.cls ? ' ' + r.cls : ''}`;
      el.children[1].textContent = r.size;
    }
  );

  const meta = st.selectedMeta;
  const dom = st.selectedDom;
  if (meta) {
    const absText = meta.absorbedCount > 0 ? ` (+${fmtKB(meta.absorbedBytes)} in ${meta.absorbedCount} VM slots)` : '';
    const genName = meta.gen === 2 ? 'Root' : (meta.gen === 0 ? 'Young' : 'Old');
    $('#probe-box').textContent =
      `${meta.label} (#${meta.id} · ${meta.kindName} · ${genName}${sg.hasDiff && meta.isNew ? ' · NEW' : ''})\n` +
      `Addr: ${formatHexAddr(meta.addr)} · Self: ${fmtKB(meta.selfBytes)} · Ext: ${fmtKB(meta.externalBytes)}\n` +
      `Retained: ${fmtKB(dom?.retainedWeight || meta.totalBytes)}${absText}\n` +
      `Direct Retainers: ${sg.selectedRetainers.slice(0, 3).map((r) => r.label).join(', ') || 'GC Root'}`;
  }

  syncDomList(
    $('#retainer-chain'),
    sg.retainerPath,
    () => h('button.dbg-hop'),
    (el, hop, i) => {
      el.dataset.nid = String(hop.id);
      el.title = `${hop.label} (${fmtKB(hop.retained)})`;
      el.textContent = `${i > 0 ? '→ ' : ''}${hop.label.slice(0, 18)}`;
    }
  );

  $('#hud-tick').textContent = `${rec.tick}`;
  $('#hud-nodes').textContent = `${st.liveNodes}/${st.totalNodes}`;
  $('#hud-heap').textContent = fmtKB(st.liveBytes);
  $('#hud-dom').textContent = `${rec.domMs.toFixed(1)} ms`;
}

function renderLiveView() {
  const rec = liveSession.getSnapshot(state.inspectedTick) || liveSession.snapshots[liveSession.snapshots.length - 1];
  if (!rec) return null;
  state.inspectedTick = rec.tick;
  const base = liveSession.baseline || rec;

  const sg = liveSession.extractFocusedSubgraph(rec, base, {
    focusId: state.focusId,
    selectedId: state.selectedId,
    collapseSlots: state.collapseSlots,
    onlyNew: state.onlyNew,
    filterText: state.filterText,
    maxNodes: 128,
  });
  state.focusId = sg.focusId;
  state.selectedId = sg.selectedId;

  const st = layout.buildLive3dState(sg);
  nodesMesh.setInstanceCount(st.liveNodes);
  edgeNode.setInstances(st.edgeData);

  const winTbl = liveSession.telemetryTable.evaluateWindows([
    { op: 'rolling_avg', alias: 'roll_bytes', inputCol: 'live_bytes', orderBy: 'tick', framePreceding: 4 },
    { op: 'delta', alias: 'delta_bytes', inputCol: 'live_bytes', orderBy: 'tick', defaultValue: 0 },
  ]);
  drawRetainedHistoryChart($('#chart-retained'), winTbl, rec.tick, base.tick);
  drawLiveBreakdownChart($('#chart-kinds'), st);

  const slider = $('#opt-tick');
  slider.min = `${liveSession.minTick}`;
  slider.max = `${liveSession.maxTick}`;
  slider.value = `${rec.tick}`;
  $('#opt-tick-val').textContent = `t=${rec.tick}`;

  $('#title-chart-left').textContent = 'Total Live Heap vs External Buffers (Query.window)';
  $('#title-chart-right').textContent = sg.hasDiff
    ? `Constructor Delta vs Baseline t=${base.tick} (+Growth / -Freed)`
    : 'Live Heap Breakdown by Object Kind (GC + External)';

  renderLiveSidebar(st);
  return st;
}

function captureLiveSnapshot(collect = true, tag = '') {
  const rec = liveSession.capture(collect, tag);
  state.inspectedTick = rec.tick;
  if (rec.tick > 0 && liveSession.baseline && liveSession.baseline.tick !== rec.tick) {
    const d = liveSession.diffSnapshots(liveSession.baseline, rec);
    if (d && d.bytesDelta > 1024 && d.topGrowingLabel) {
      const sgPreview = liveSession.extractFocusedSubgraph(rec, liveSession.baseline, {
        focusId: state.focusId,
        selectedId: state.selectedId,
        collapseSlots: state.collapseSlots,
      });
      const sample = sgPreview.diff?.labelDeltas?.[0]?.sampleId;
      if (sample !== null && sample !== undefined) state.selectedId = sample;
    }
  }
  return renderLiveView();
}

function focusSubtree(nodeId) {
  state.focusId = nodeId | 0;
  state.selectedId = nodeId | 0;
  return renderLiveView();
}

// Simulated Scenario mode helpers (preserved for regression & synthetic cycle demos)
function buildDetachedKindQuery(sourceSnap) {
  return sourceSnap.query().groupBy(['kind']).agg({ count: q.count(), sumSelf: q.sum('self_bytes') }).orderBy('kind').reactive();
}

function updateSimVerdict(cur) {
  const el = $('#verdict-box');
  el.className = 'dbg-verdict';
  if (cur.sccCount > 0) {
    el.classList.add('cycle');
    el.textContent = `Reference Cycles Detected: ${cur.sccCount} strong cycles (${cur.cycleNodes} objects) under ${cur.topSub?.label || 'CacheMap'}.`;
  } else if (state.preset === 'closure_leak' && cur.topSub && cur.topShare >= 0.45) {
    el.textContent = `Memory Leak Suspected: ${cur.topSub.label} retains ${fmtKB(cur.topSub.retained)} (${Math.round(cur.topShare * 100)}% of heap, ${cur.topSub.domCnt} dominated objects).`;
  } else if (state.preset === 'gc_thrash') {
    el.classList.add('ok');
    el.textContent = `Bounded Heap (High Churn): WorkerPool allocates short-lived jobs while GC sweeps dead nursery batches every tick.`;
  } else {
    el.classList.add('ok');
    el.textContent = `Healthy Balanced Heap: Memory (${fmtKB(cur.liveBytes)} across ${cur.liveNodes} objects) is evenly distributed.`;
  }
}

function inspectSimTick(tick, recordTelemetryPoint = false) {
  state.inspectedTick = Math.max(simSession.minTick, Math.min(simSession.maxTick, tick | 0));
  const { tick: t, nodesSnap, edgesSnap } = simSession.snapshotPair(state.inspectedTick);
  const cur = layout.build3dState(t, nodesSnap, edgesSnap, state.selectedId, state.preset);
  nodesMesh.setInstanceCount(cur.liveNodes);
  edgeNode.setInstances(cur.edgeData);
  if (recordTelemetryPoint) simSession.recordTelemetry(cur);

  const winTbl = simSession.telemetryTable.evaluateWindows([
    { op: 'rolling_avg', alias: 'roll_bytes', inputCol: 'live_bytes', orderBy: 'tick', framePreceding: 4 },
    { op: 'delta', alias: 'delta_bytes', inputCol: 'live_bytes', orderBy: 'tick', defaultValue: 0 },
  ]);
  if (!snapshotRq) snapshotRq = buildDetachedKindQuery(cur.renderTbl.snapshot());
  const rqRes = snapshotRq.refreshFromSnapshot(cur.renderTbl);
  state.lastRqInfo = { recomputedChunks: rqRes.recomputedChunks | 0, reusedChunks: rqRes.reusedChunks | 0 };
  const kindRows = rqRes.table ? rqRes.table.toArray() : [];
  state.lastSelfSum = kindRows.reduce((acc, r) => acc + Number(r.sumSelf || 0), 0);

  drawRetainedHistoryChart($('#chart-retained'), winTbl, state.inspectedTick);
  drawKindSelfBytesChart($('#chart-kinds'), kindRows, state.lastRqInfo);

  const slider = $('#opt-tick');
  slider.min = `${simSession.minTick}`; slider.max = `${simSession.maxTick}`;
  slider.value = `${state.inspectedTick}`;
  $('#opt-tick-val').textContent = `t=${state.inspectedTick}`;

  updateSimVerdict(cur);
  syncDomList(
    $('#top-retainers'),
    cur.topDominators,
    () => h('div.dbg-ret-row', null, h('span.dbg-ret-name'), h('span.dbg-ret-size')),
    (el, item) => {
      const pct = cur.liveBytes > 0 ? Math.round((item.retained / cur.liveBytes) * 100) : 0;
      el.className = `dbg-ret-row${item.id === cur.selectedId ? ' active' : ''}`;
      el.dataset.nid = String(item.id);
      el.dataset.nodrill = '1';
      el.children[0].textContent = `${item.label} (#${item.id})`;
      el.children[1].className = 'dbg-ret-size';
      el.children[1].textContent = `${fmtKB(item.retained)} · ${pct}%`;
    }
  );
  const meta = cur.selectedMeta, dom = cur.selectedDom;
  if (meta) {
    const kindDef = KIND_DEFS[meta.kind] || KIND_DEFS[3];
    $('#probe-box').textContent =
      `${meta.label} (#${meta.id} · ${kindDef.name} · gen ${meta.gen})\n` +
      `Addr: ${formatHexAddr(meta.addr)} · Self: ${fmtKB(meta.selfBytes)} · Retained: ${fmtKB(dom?.retained || meta.selfBytes)}\n` +
      `Dominated Subtree: ${dom?.domCnt ?? 0} objs · SCC Size: ${cur.selectedSccSize}${cur.selectedSccSize > 1 ? ' [CYCLE]' : ''}\n` +
      `Why Alive: ${cur.namedPath.join(' -> ')}`;
  }
  syncDomList($('#retainer-chain'), [], () => h('button.dbg-hop'), () => {});
  syncDomList($('#breadcrumb-bar'), [], () => h('button.dbg-crumb'), () => {});
  $('#hud-tick').textContent = `${cur.tick}`;
  $('#hud-nodes').textContent = `${cur.liveNodes}`;
  $('#hud-heap').textContent = fmtKB(cur.liveBytes);
  $('#hud-dom').textContent = `${cur.domMs.toFixed(2)} ms`;
  return cur;
}

function stepSimulation(count = 1) {
  let cur = null;
  for (let i = 0; i < count; i++) {
    const newTick = simSession.advanceTick();
    if (i === count - 1) cur = inspectSimTick(newTick, true);
    else simSession.recordTelemetry(layout.build3dState(newTick, simSession.snapshotPair(newTick).nodesSnap, simSession.snapshotPair(newTick).edgesSnap, state.selectedId, state.preset));
  }
  return cur;
}

function runTimelineDiff(fromT = null, toT = null) {
  const t1 = toT !== null ? toT : simSession.maxTick;
  const t0 = fromT !== null ? fromT : Math.max(simSession.minTick, t1 - Math.min(6, Math.max(1, t1 - simSession.minTick)));
  const d = simSession.nodeTimeline.diff(t0, t1);
  state.lastDiff = d;
  const dv = $('#diff-vitals');
  dv.innerHTML = '';
  dv.appendChild(kvRow('Timeline Commits', `${simSession.tickCount} ticks (t=${simSession.minTick}..${simSession.maxTick})`));
  dv.appendChild(kvRow(`Diff t=${d.fromTick}->${d.toTick}`, `+${d.added.length} added · -${d.removed.length} freed · ~${d.modified.length} mod`));
  if (state.tlFileStats) dv.appendChild(kvRow('.brtl Verified', `${(state.tlFileStats.bytes / 1024).toFixed(1)} KB (${state.tlFileStats.ticks} ticks)`));
  return d;
}

function saveAndReloadTimeline() {
  const tlPath = path.join(os.tmpdir(), 'bro_chronos_vm_heap.brtl');
  const ok = simSession.nodeTimeline.save(tlPath);
  const loaded = q.loadTimeline(tlPath);
  const bytes = fs.statSync(tlPath).size;
  const origSnap = simSession.nodeTimeline.snapshotAt(simSession.maxTick);
  const loadedSnap = loaded.snapshotAt(loaded.maxTick);
  state.tlFileStats = { ok: Boolean(ok && origSnap && loadedSnap && origSnap.rowCount === loadedSnap.rowCount), bytes, ticks: loaded.tickCount, path: tlPath };
  runTimelineDiff();
  return state.tlFileStats;
}

function resetSimSession(preset = state.preset) {
  state.preset = preset;
  state.selectedId = ROOT_ID;
  state.lastDiff = null;
  state.tlFileStats = null;
  if (snapshotRq) { snapshotRq.dispose(); snapshotRq = null; }
  simSession = createVmHeapSession(preset);
  const meta = PRESET_META[preset];
  $('#preset-badge').className = `k-badge ${meta.badgeClass}`;
  $('#preset-badge').textContent = meta.label;
  inspectSimTick(0, true);
  stepSimulation(8);
  const top = layout.lastState?.topSub || layout.lastState?.topDominators?.[0];
  if (top) state.selectedId = top.id;
  inspectSimTick(simSession.maxTick, false);
  runTimelineDiff(0, simSession.maxTick);
}

function setMode(mode) {
  state.mode = mode === 'sim' ? 'sim' : 'live';
  state.playing = false;
  $('#btn-play').textContent = 'Play';
  $('#sel-mode').value = state.mode;
  $('#live-controls').classList.toggle('hidden', state.mode !== 'live');
  $('#sim-controls').classList.toggle('hidden', state.mode !== 'sim');
  $('#explorer-tabs').classList.toggle('hidden', state.mode !== 'live');
  $('#live-drill-actions').classList.toggle('hidden', state.mode !== 'live');
  renderLegend();

  if (state.mode === 'live') {
    state.focusId = LIVE_ROOT_ID;
    state.selectedId = null;
    if (liveSession.snapshots.length === 0) {
      captureLiveSnapshot(true, 'Boot');
    } else {
      renderLiveView();
    }
  } else {
    resetSimSession(state.preset);
  }
}

// Event bindings
$('#sel-mode').addEventListener('change', (e) => setMode(e.target.value));
$('#btn-snap-gc').addEventListener('click', () => { captureLiveSnapshot(true, 'GC'); $('#status').textContent = 'captured GC snapshot'; });
$('#btn-snap-nogc').addEventListener('click', () => { captureLiveSnapshot(false, 'Raw'); $('#status').textContent = 'captured raw snapshot'; });
$('#btn-pin-base').addEventListener('click', () => {
  liveSession.setBaseline(state.inspectedTick);
  renderLiveView();
  $('#status').textContent = `pinned t=${state.inspectedTick} as baseline`;
});
$('#btn-alloc-leak').addEventListener('click', () => {
  const res = liveSession.allocRealLeak(40);
  $('#status').textContent = `allocated ${res.leakCount} LivePacketLeak objs — click Capture (GC)`;
});
$('#btn-release-leak').addEventListener('click', () => {
  const released = liveSession.releaseRealLeak();
  captureLiveSnapshot(true, 'Release+GC');
  $('#status').textContent = `released ${released} objs + ran GC`;
});
$('#chk-collapse').addEventListener('change', (e) => { state.collapseSlots = Boolean(e.target.checked); renderLiveView(); });
$('#chk-only-new').addEventListener('change', (e) => { state.onlyNew = Boolean(e.target.checked); renderLiveView(); });
$('#txt-filter').addEventListener('input', (e) => {
  state.filterText = String(e.target.value || '');
  state.activeTab = 'retainers';
  document.querySelectorAll('.dbg-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === 'retainers'));
  renderLiveView();
});

document.querySelectorAll('.dbg-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.activeTab = btn.dataset.tab || 'retainers';
    document.querySelectorAll('.dbg-tab').forEach((b) => b.classList.toggle('active', b === btn));
    if (state.mode === 'live') renderLiveView();
  });
});

$('#btn-focus-sub').addEventListener('click', () => focusSubtree(state.selectedId));
$('#btn-drill-root').addEventListener('click', () => focusSubtree(LIVE_ROOT_ID));

$('#sel-preset').addEventListener('change', (e) => resetSimSession(e.target.value));
$('#btn-step').addEventListener('click', () => { stepSimulation(1); runTimelineDiff(); });
$('#btn-burst').addEventListener('click', () => { stepSimulation(12); runTimelineDiff(); });
$('#btn-play').addEventListener('click', () => { state.playing = !state.playing; $('#btn-play').textContent = state.playing ? 'Pause' : 'Play'; });
$('#btn-diff').addEventListener('click', () => runTimelineDiff());
$('#btn-save-tl').addEventListener('click', () => saveAndReloadTimeline());
$('#btn-live').addEventListener('click', () => {
  if (state.mode === 'live') { state.inspectedTick = liveSession.maxTick; renderLiveView(); }
  else inspectSimTick(simSession.maxTick, false);
});
$('#btn-reset').addEventListener('click', () => {
  if (state.mode === 'live') { liveSession.reset(); state.focusId = LIVE_ROOT_ID; state.selectedId = null; captureLiveSnapshot(true, 'Reset'); }
  else resetSimSession(state.preset);
});
$('#btn-autorotate').addEventListener('click', () => {
  state.autoOrbit = !state.autoOrbit;
  $('#btn-autorotate').textContent = `Auto-Orbit: ${state.autoOrbit ? 'On' : 'Off'}`;
});
$('#btn-reframe').addEventListener('click', () => vp.reframe([0, -0.5, 0], 30));

$('#opt-tick').addEventListener('input', (e) => {
  const val = parseInt(e.target.value, 10) || 0;
  state.playing = false;
  $('#btn-play').textContent = 'Play';
  state.inspectedTick = val;
  if (state.mode === 'live') renderLiveView();
  else inspectSimTick(val, false);
});

canvas.addEventListener('click', (e) => {
  const cur = layout.lastState;
  if (!cur || !cur.renderTbl) return;
  const rect = canvas.getBoundingClientRect();
  const ray = vp.ray(e.clientX - rect.left, e.clientY - rect.top);
  if (!ray) return;

  let bestRow = null, bestScore = Infinity;
  for (let d = 6; d <= 58; d += 3.5) {
    const pt = [ray.origin[0] + ray.dir[0] * d, ray.origin[1] + ray.dir[1] * d, ray.origin[2] + ray.dir[2] * d];
    const near = cur.renderTbl.nearest('pos3d', pt, 2, 4.8);
    if (near.rowCount > 0) {
      const dist = Number(near.get(0, '_distance') || 999);
      if (dist < bestScore) { bestScore = dist; bestRow = near.get(0, 'id') | 0; }
    }
  }
  if (bestRow !== null) {
    state.selectedId = bestRow;
    if (state.mode === 'live') {
      if (e.detail === 2) focusSubtree(bestRow);
      else renderLiveView();
    } else {
      inspectSimTick(state.inspectedTick, false);
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  if (e.key === ' ' && state.mode === 'sim') {
    e.preventDefault();
    state.playing = !state.playing;
    $('#btn-play').textContent = state.playing ? 'Pause' : 'Play';
  } else if (e.key === 'r' || e.key === 'R') {
    vp.reframe([0, -0.5, 0], 30);
  }
});

setMode('live');
$('#status').textContent = 'ready';

vp.onFrame((dt) => {
  if (state.autoOrbit) Camera.orbitLook(cam, 10 * dt, 0);
  if (state.mode === 'sim' && state.playing) {
    playTimer += dt;
    if (playTimer >= 0.45) {
      playTimer = 0;
      stepSimulation(1);
      runTimelineDiff();
    }
  }
  drawHeapOverlayLabels(overlayCanvas, vp, layout.lastState, state.preset);
});

globalThis.__vmHeapDebugger = {
  get session() { return state.mode === 'live' ? liveSession : simSession; },
  get liveSession() { return liveSession; },
  get simSession() { return simSession; },
  get layout() { return layout; },
  state,
  nodesMesh,
  edgeNode,
  setMode,
  captureLiveSnapshot,
  focusSubtree,
  stepSimulation,
  inspectTick: inspectSimTick,
  resetSession: resetSimSession,
  runTimelineDiff,
  saveAndReloadTimeline,
};
