// Chronos Memory Profiler — 3D Heap Dominator Tree, Automatic Diagnosis & Time-Travel Inspector

import { $ } from "/lib/kit/dom.js";
import { sceneViewport, orbitRotation, Camera } from "/lib/kit/viewport3d.js";
import { h } from "/lib/kit/index.js";
import {
  KIND_DEFS, PRESET_META, ROOT_ID, MAX_NODES,
  createVmHeapSession, formatHexAddr,
} from "./vm-sim.js";
import { createGraphLayoutEngine } from "./graph-layout.js";
import { drawRetainedHistoryChart, drawKindSelfBytesChart, drawHeapOverlayLabels } from "./charts.js";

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

// Upper subsystem collar ring & floor reference ring for immediate 3D depth cues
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
  mesh: Mesh.cylinder(0.055, 0.5, 8),
  roughness: 0.35,
  metallic: 0.25,
  unlit: true,
  instances: edgeInit,
});
edgeNode.setCullBounds([-60, -40, -60], [60, 40, 60]);

const legendEl = $('#kind-legend');
for (const k of KIND_DEFS) {
  legendEl.appendChild(h('span.sci-legend-swatch', null,
    h('span.sci-legend-dot', { style: { background: k.hex } }),
    h('span', null, k.name)
  ));
}

const state = {
  preset: 'closure_leak',
  playing: false,
  autoOrbit: true,
  inspectedTick: 0,
  selectedId: ROOT_ID,
  lastRqInfo: { recomputedChunks: 0, reusedChunks: 0 },
  lastSelfSum: 0,
  lastDiff: null,
  tlFileStats: null,
};

let session = null;
let snapshotRq = null;
let playTimer = 0;

function fmtKB(b) {
  return b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(2)} MB` : `${(b / 1024).toFixed(1)} KB`;
}

function buildDetachedKindQuery(sourceSnap) {
  return sourceSnap.query()
    .groupBy(['kind'])
    .agg({
      count: q.count(),
      sumSelf: q.sum('self_bytes'),
    })
    .orderBy('kind')
    .reactive();
}

function kvRow(k, v) {
  return h('div', null, h('span', null, k), h('b', null, v));
}

function updateVerdict(cur) {
  const el = $('#verdict-box');
  el.className = 'dbg-verdict';
  if (cur.sccCount > 0) {
    el.classList.add('cycle');
    el.textContent = `Reference Cycles Detected: ${cur.sccCount} strong cycles (${cur.cycleNodes} objects) under ${cur.topSub?.label || 'CacheMap'}. Reference counting alone cannot free these rings; tracing GC or weak refs required.`;
  } else if (state.preset === 'closure_leak' && cur.topSub && cur.topShare >= 0.45) {
    el.textContent = `Memory Leak Suspected: ${cur.topSub.label} retains ${fmtKB(cur.topSub.retained)} (${Math.round(cur.topShare * 100)}% of heap, ${cur.topSub.domCnt} dominated objects). Scrub the tick slider to watch the spiral funnel grow.`;
  } else if (state.preset === 'gc_thrash') {
    el.classList.add('ok');
    el.textContent = `Bounded Heap (High Churn): WorkerPool allocates short-lived jobs while GC sweeps dead nursery batches every tick (${cur.liveNodes} live objects, ${fmtKB(cur.liveBytes)}).`;
  } else {
    el.classList.add('ok');
    el.textContent = `Healthy Balanced Heap: Memory (${fmtKB(cur.liveBytes)} across ${cur.liveNodes} objects) is distributed across ${cur.subsystemSummaries.length} subsystems with 0 strong cycles.`;
  }
}

function renderInspector(cur) {
  updateVerdict(cur);

  // Clickable Top Memory Retainers list
  const retEl = $('#top-retainers');
  retEl.innerHTML = '';
  for (const item of cur.topDominators) {
    const pct = cur.liveBytes > 0 ? Math.round((item.retained / cur.liveBytes) * 100) : 0;
    const row = h('div.dbg-ret-row' + (item.id === cur.selectedId ? '.active' : ''), null,
      h('span.dbg-ret-name', null, `${item.label} (#${item.id})`),
      h('span.dbg-ret-size', null, `${fmtKB(item.retained)} · ${pct}%`)
    );
    row.addEventListener('click', () => {
      state.selectedId = item.id;
      inspectTick(state.inspectedTick, false);
    });
    retEl.appendChild(row);
  }

  // Selected object & named retainer chain
  const meta = cur.selectedMeta;
  const dom = cur.selectedDom;
  if (meta) {
    const kindDef = KIND_DEFS[meta.kind] || KIND_DEFS[3];
    $('#probe-box').textContent =
      `${meta.label} (#${meta.id} · ${kindDef.name} · gen ${meta.gen})\n` +
      `Address (U64): ${formatHexAddr(meta.addr)}\n` +
      `Self: ${fmtKB(meta.selfBytes)} · Retained: ${fmtKB(dom?.retained || meta.selfBytes)}\n` +
      `Immediate Dominator: ${cur.selectedIdomLabel} (#${dom?.idom ?? -1})\n` +
      `Dominated Subtree: ${dom?.domCnt ?? 0} objs · SCC Size: ${cur.selectedSccSize}${cur.selectedSccSize > 1 ? ' [CYCLE]' : ''}\n` +
      `Why Alive: ${cur.namedPath.join(' -> ')}`;
  }

  $('#hud-tick').textContent = `${cur.tick}`;
  $('#hud-nodes').textContent = `${cur.liveNodes}`;
  $('#hud-heap').textContent = fmtKB(cur.liveBytes);
  $('#hud-dom').textContent = `${cur.domMs.toFixed(2)} ms`;
}

function inspectTick(tick, recordTelemetryPoint = false) {
  state.inspectedTick = Math.max(session.minTick, Math.min(session.maxTick, tick | 0));
  const { tick: t, nodesSnap, edgesSnap } = session.snapshotPair(state.inspectedTick);
  const cur = layout.build3dState(t, nodesSnap, edgesSnap, state.selectedId, state.preset);

  nodesMesh.setInstanceCount(cur.liveNodes);
  edgeNode.setInstances(cur.edgeData);

  if (recordTelemetryPoint) session.recordTelemetry(cur);

  const winTbl = session.telemetryTable.evaluateWindows([
    { op: 'rolling_avg', alias: 'roll_bytes', inputCol: 'live_bytes', orderBy: 'tick', framePreceding: 4 },
    { op: 'delta', alias: 'delta_bytes', inputCol: 'live_bytes', orderBy: 'tick', defaultValue: 0 },
  ]);

  if (!snapshotRq) snapshotRq = buildDetachedKindQuery(cur.renderTbl.snapshot());
  const rqRes = snapshotRq.refreshFromSnapshot(cur.renderTbl);
  state.lastRqInfo = {
    recomputedChunks: rqRes.recomputedChunks | 0,
    reusedChunks: rqRes.reusedChunks | 0,
  };
  const kindRows = rqRes.table ? rqRes.table.toArray() : [];
  state.lastSelfSum = kindRows.reduce((acc, r) => acc + Number(r.sumSelf || 0), 0);

  drawRetainedHistoryChart($('#chart-retained'), winTbl, state.inspectedTick);
  drawKindSelfBytesChart($('#chart-kinds'), kindRows, state.lastRqInfo);

  const slider = $('#opt-tick');
  slider.min = `${session.minTick}`;
  slider.max = `${session.maxTick}`;
  slider.value = `${state.inspectedTick}`;
  $('#opt-tick-val').textContent = `t=${state.inspectedTick}`;

  renderInspector(cur);
  return cur;
}

function stepSimulation(count = 1) {
  let cur = null;
  for (let i = 0; i < count; i++) {
    const newTick = session.advanceTick();
    if (i === count - 1) {
      cur = inspectTick(newTick, true);
    } else {
      const { nodesSnap, edgesSnap } = session.snapshotPair(newTick);
      const st = layout.build3dState(newTick, nodesSnap, edgesSnap, state.selectedId, state.preset);
      session.recordTelemetry(st);
    }
  }
  return cur;
}

function runTimelineDiff(fromT = null, toT = null) {
  const t1 = toT !== null ? toT : session.maxTick;
  const t0 = fromT !== null ? fromT : Math.max(session.minTick, t1 - Math.min(6, Math.max(1, t1 - session.minTick)));
  const d = session.nodeTimeline.diff(t0, t1);
  state.lastDiff = d;

  const dv = $('#diff-vitals');
  dv.innerHTML = '';
  dv.appendChild(kvRow('Timeline Commits', `${session.tickCount} ticks (t=${session.minTick}..${session.maxTick})`));
  dv.appendChild(kvRow(`Diff t=${d.fromTick}->${d.toTick}`, `+${d.added.length} added · -${d.removed.length} freed · ~${d.modified.length} mod`));
  if (state.tlFileStats) {
    dv.appendChild(kvRow('.brtl Verified', `${(state.tlFileStats.bytes / 1024).toFixed(1)} KB (${state.tlFileStats.ticks} ticks)`));
  }
  return d;
}

function saveAndReloadTimeline() {
  const tlPath = path.join(os.tmpdir(), 'bro_chronos_vm_heap.brtl');
  const ok = session.nodeTimeline.save(tlPath);
  const loaded = q.loadTimeline(tlPath);
  const bytes = fs.statSync(tlPath).size;
  const origSnap = session.nodeTimeline.snapshotAt(session.maxTick);
  const loadedSnap = loaded.snapshotAt(loaded.maxTick);
  const verified = Boolean(ok && origSnap && loadedSnap && origSnap.rowCount === loadedSnap.rowCount);
  state.tlFileStats = { ok: verified, bytes, ticks: loaded.tickCount, path: tlPath };
  runTimelineDiff();
  return state.tlFileStats;
}

function resetSession(preset = state.preset) {
  state.preset = preset;
  state.selectedId = ROOT_ID;
  state.lastDiff = null;
  state.tlFileStats = null;
  if (snapshotRq) {
    snapshotRq.dispose();
    snapshotRq = null;
  }
  session = createVmHeapSession(preset);
  $('#preset-badge').textContent = PRESET_META[preset].label;
  inspectTick(0, true);
  stepSimulation(8);
  const top = layout.lastState?.topSub || layout.lastState?.topDominators?.[0];
  if (top) state.selectedId = top.id;
  inspectTick(session.maxTick, false);
  runTimelineDiff(0, session.maxTick);
}

$('#sel-preset').addEventListener('change', (e) => resetSession(e.target.value));
$('#btn-step').addEventListener('click', () => { stepSimulation(1); runTimelineDiff(); });
$('#btn-burst').addEventListener('click', () => { stepSimulation(12); runTimelineDiff(); });
$('#btn-play').addEventListener('click', () => {
  state.playing = !state.playing;
  $('#btn-play').textContent = state.playing ? 'Pause' : 'Play';
});
$('#btn-diff').addEventListener('click', () => runTimelineDiff());
$('#btn-save-tl').addEventListener('click', () => saveAndReloadTimeline());
$('#btn-live').addEventListener('click', () => inspectTick(session.maxTick, false));
$('#btn-reset').addEventListener('click', () => resetSession(state.preset));
$('#btn-autorotate').addEventListener('click', () => {
  state.autoOrbit = !state.autoOrbit;
  $('#btn-autorotate').textContent = `Auto-Orbit: ${state.autoOrbit ? 'On' : 'Off'}`;
});
$('#btn-reframe').addEventListener('click', () => vp.reframe([0, -0.5, 0], 30));

$('#opt-tick').addEventListener('input', (e) => {
  state.playing = false;
  $('#btn-play').textContent = 'Play';
  inspectTick(parseInt(e.target.value, 10) || 0, false);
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
      if (dist < bestScore) {
        bestScore = dist;
        bestRow = near.get(0, 'id') | 0;
      }
    }
  }
  if (bestRow !== null) {
    state.selectedId = bestRow;
    inspectTick(state.inspectedTick, false);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    e.preventDefault();
    state.playing = !state.playing;
    $('#btn-play').textContent = state.playing ? 'Pause' : 'Play';
  } else if (e.key === 'r' || e.key === 'R') {
    vp.reframe([0, -0.5, 0], 30);
  }
});

resetSession('closure_leak');
$('#status').textContent = 'ready';

vp.onFrame((dt) => {
  if (state.autoOrbit) Camera.orbitLook(cam, 12 * dt, 0);
  if (state.playing) {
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
  get session() { return session; },
  get layout() { return layout; },
  state,
  nodesMesh,
  edgeNode,
  stepSimulation,
  inspectTick,
  resetSession,
  runTimelineDiff,
  saveAndReloadTimeline,
};
