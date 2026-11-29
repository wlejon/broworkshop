// Chronos VM & 3D Heap Dominator Debugger — Canonical GPU Scene + Time-Travel Inspector

import { $ } from "/lib/kit/dom.js";
import { sceneViewport, orbitRotation, Camera } from "/lib/kit/viewport3d.js";
import { h } from "/lib/kit/index.js";
import {
  KIND_DEFS, PRESET_META, ROOT_ID, MAX_NODES, MAX_EDGES,
  createVmHeapSession, formatHexAddr,
} from "./vm-sim.js";
import { createGraphLayoutEngine } from "./graph-layout.js";
import { drawRetainedHistoryChart, drawKindRetainedChart } from "./charts.js";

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
  orbit: { target: [0, -1.2, 0], rot: orbitRotation(0.62, -0.44), dist: 31, fov: 48, near: 0.2, far: 300 },
  controls: { minDist: 5, maxDist: 140 },
});
const { scene, cam, canvas } = vp;

scene.setAmbient([0.07, 0.10, 0.17]);
scene.setToneMap({ mode: 'aces' });
scene.setExposure({ compensation: 0.18 });
scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.35], color: [0.95, 0.98, 1.0], intensity: 2.2 });
scene.createLight({ type: 'directional', direction: [0.65, 0.45, 0.55], color: [0.25, 0.55, 0.98], intensity: 1.0 });

// Subtle reference ground grid ring underneath the dominator tree
scene.createMesh({
  mesh: 'torus', majorRadius: 11.5, minorRadius: 0.05, majorSegments: 72, minorSegments: 8,
  color: '#172538', emissive: 0.16, emissiveColor: '#34d4ff', y: -5.5,
});

const layout = createGraphLayoutEngine();

const idRows = new Float32Array(MAX_NODES * 16);
for (let i = 0; i < MAX_NODES; i++) {
  const o = i * 16;
  idRows[o] = 1; idRows[o + 5] = 1; idRows[o + 10] = 1;
  idRows[o + 12] = 1; idRows[o + 13] = 1; idRows[o + 14] = 1; idRows[o + 15] = 1;
}
const sphereMesh = Mesh.sphere(0.85, 16, 12);
const nodesMesh = scene.createInstancedMesh({ mesh: sphereMesh, roughness: 0.26, metallic: 0.22, instances: idRows });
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

// Legend bar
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
  followLive: true,
  inspectedTick: 0,
  selectedId: ROOT_ID,
  lastRqInfo: { recomputedChunks: 0, reusedChunks: 0 },
  lastDiff: null,
  tlFileStats: null,
};

let session = null;
let snapshotRq = null;
let telemetryTimer = 0;

function buildDetachedKindQuery(sourceSnap) {
  return sourceSnap.query()
    .groupBy(['kind'])
    .agg({
      count: q.count(),
      sumRetained: q.sum('retained_bytes'),
      maxRetained: q.max('retained_bytes'),
    })
    .orderBy('kind')
    .reactive();
}

function kvRow(k, v) {
  return h('div', null, h('span', null, k), h('b', null, v));
}

function renderInspector(cur) {
  const hv = $('#heap-vitals');
  hv.innerHTML = '';
  hv.appendChild(kvRow('Workload', PRESET_META[state.preset].label));
  hv.appendChild(kvRow('Inspecting Tick', `t=${cur.tick} / t=${session.maxTick} (${session.tickCount} commits)`));
  hv.appendChild(kvRow('Live Objects / Edges', `${cur.liveNodes} nodes · ${cur.liveEdges} edges`));
  hv.appendChild(kvRow('Total Retained Bytes', `${(cur.liveBytes / 1024).toFixed(1)} KB`));
  hv.appendChild(kvRow('Tarjan SCC Cycles (>1)', `${cur.cycleNodes} nodes (${cur.sccCount} SCC rings)`));
  hv.appendChild(kvRow('Graph Dom+SCC Time', `${cur.domMs.toFixed(2)} ms`));

  const meta = cur.selectedMeta;
  const dom = cur.selectedDom;
  if (meta) {
    const kindDef = KIND_DEFS[meta.kind] || KIND_DEFS[3];
    const pNodes = (cur.shortestPath?.nodes || []).map((id) => `#${id}`).join(' -> ');
    $('#probe-box').textContent =
      `Node #${meta.id} (${kindDef.name} · gen ${meta.gen})\n` +
      `Addr (U64): ${formatHexAddr(meta.addr)}\n` +
      `Self: ${(meta.selfBytes / 1024).toFixed(1)} KB · Retained: ${((dom?.retained || meta.selfBytes) / 1024).toFixed(1)} KB\n` +
      `Idom: #${dom?.idom ?? -1} · Depth: ${dom?.depth ?? 0} · DomSubtree: ${dom?.domCnt ?? 0}\n` +
      `SCC Size: ${cur.selectedSccSize}${cur.selectedSccSize > 1 ? ' [CYCLE]' : ''}\n` +
      `Retainer Path: ${pNodes || 'unreachable'}`;
  }

  $('#hud-tick').textContent = `${cur.tick}`;
  $('#hud-nodes').textContent = `${cur.liveNodes}`;
  $('#hud-dom').textContent = `${cur.domMs.toFixed(2)} ms`;
  $('#hud-reuse').textContent = `${state.lastRqInfo.reusedChunks}/${state.lastRqInfo.reusedChunks + state.lastRqInfo.recomputedChunks}`;
}

function inspectTick(tick, recordTelemetryPoint = false) {
  state.inspectedTick = Math.max(session.minTick, Math.min(session.maxTick, tick | 0));
  const { tick: t, nodesSnap, edgesSnap } = session.snapshotPair(state.inspectedTick);
  const cur = layout.build3dState(t, nodesSnap, edgesSnap, state.selectedId, true);

  nodesMesh.setInstanceCount(cur.liveNodes);
  edgeNode.setInstances(cur.edgeData);

  if (recordTelemetryPoint) {
    session.recordTelemetry(cur);
  }

  // Evaluate Query.window over tick telemetry history
  const winTbl = session.telemetryTable.evaluateWindows([
    { op: 'rolling_avg', alias: 'roll_bytes', inputCol: 'live_bytes', orderBy: 'tick', framePreceding: 4 },
    { op: 'delta', alias: 'delta_bytes', inputCol: 'live_bytes', orderBy: 'tick', defaultValue: 0 },
  ]);

  // Refresh detached ReactiveQuery from zero-copy snapshot
  if (!snapshotRq) {
    snapshotRq = buildDetachedKindQuery(cur.renderTbl.snapshot());
  }
  const rqRes = snapshotRq.refreshFromSnapshot(cur.renderTbl);
  state.lastRqInfo = {
    recomputedChunks: rqRes.recomputedChunks | 0,
    reusedChunks: rqRes.reusedChunks | 0,
  };
  const kindRows = rqRes.table ? rqRes.table.toArray() : [];

  drawRetainedHistoryChart($('#chart-retained'), winTbl, state.inspectedTick);
  drawKindRetainedChart($('#chart-kinds'), kindRows, state.lastRqInfo);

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
      state.followLive = true;
      cur = inspectTick(newTick, true);
    } else {
      // Sample intermediate tick telemetry quickly
      const { nodesSnap, edgesSnap } = session.snapshotPair(newTick);
      const st = layout.build3dState(newTick, nodesSnap, edgesSnap, state.selectedId, true);
      session.recordTelemetry(st);
    }
  }
  return cur;
}

function runTimelineDiff(fromT = null, toT = null) {
  const t1 = toT !== null ? toT : session.maxTick;
  const t0 = fromT !== null ? fromT : Math.max(session.minTick, t1 - Math.min(4, Math.max(1, t1 - session.minTick)));
  const d = session.nodeTimeline.diff(t0, t1);
  state.lastDiff = d;

  const dv = $('#diff-vitals');
  dv.innerHTML = '';
  dv.appendChild(kvRow('Diff Window', `t=${d.fromTick} -> t=${d.toTick}`));
  dv.appendChild(kvRow('Added Rows', `+${d.added.length}`));
  dv.appendChild(kvRow('Removed Rows', `-${d.removed.length}`));
  dv.appendChild(kvRow('Modified Cells', `~${d.modified.length}`));
  if (state.tlFileStats) {
    dv.appendChild(kvRow('.brtl Saved', `${(state.tlFileStats.bytes / 1024).toFixed(1)} KB (${state.tlFileStats.ticks} ticks)`));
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
  state.followLive = true;
  state.lastDiff = null;
  state.tlFileStats = null;
  if (snapshotRq) {
    snapshotRq.dispose();
    snapshotRq = null;
  }
  session = createVmHeapSession(preset);
  $('#preset-badge').textContent = PRESET_META[preset].label;
  // Seed 4 initial commits so 3D dominator tree & charts look rich immediately
  const initialCur = inspectTick(0, true);
  stepSimulation(4);
  // Pick a high-retained node cleanly so shortest retainer path is visible on launch
  const top = layout.lastState?.topDominators?.[0];
  if (top) state.selectedId = top.id;
  inspectTick(session.maxTick, false);
  runTimelineDiff(0, session.maxTick);
  return initialCur;
}

// Toolbar & controls wiring
$('#sel-preset').addEventListener('change', (e) => {
  resetSession(e.target.value);
});
$('#btn-step').addEventListener('click', () => stepSimulation(1));
$('#btn-burst').addEventListener('click', () => stepSimulation(8));
$('#btn-play').addEventListener('click', () => {
  state.playing = !state.playing;
  $('#btn-play').textContent = state.playing ? 'Pause' : 'Play';
});
$('#btn-diff').addEventListener('click', () => runTimelineDiff());
$('#btn-save-tl').addEventListener('click', () => saveAndReloadTimeline());
$('#btn-live').addEventListener('click', () => {
  state.followLive = true;
  inspectTick(session.maxTick, false);
});
$('#btn-reset').addEventListener('click', () => resetSession(state.preset));
$('#btn-autorotate').addEventListener('click', () => {
  state.autoOrbit = !state.autoOrbit;
  $('#btn-autorotate').textContent = `Auto-Orbit: ${state.autoOrbit ? 'On' : 'Off'}`;
});
$('#btn-reframe').addEventListener('click', () => vp.reframe([0, -1.2, 0], 31));

$('#opt-tick').addEventListener('input', (e) => {
  state.followLive = false;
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

  // Sample nearest node along click ray via SpatialIndex('pos3d')
  let bestRow = null;
  let bestScore = Infinity;
  for (let d = 6; d <= 54; d += 4) {
    const pt = [ray.origin[0] + ray.dir[0] * d, ray.origin[1] + ray.dir[1] * d, ray.origin[2] + ray.dir[2] * d];
    const near = cur.renderTbl.nearest('pos3d', pt, 2, 5.5);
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
    vp.reframe([0, -1.2, 0], 31);
  }
});

resetSession('closure_leak');
$('#status').textContent = 'ready';

vp.onFrame((dt) => {
  if (state.autoOrbit) Camera.orbitLook(cam, 14 * dt, 0);
  if (state.playing) {
    telemetryTimer += dt;
    if (telemetryTimer >= 0.45) {
      telemetryTimer = 0;
      stepSimulation(1);
      runTimelineDiff();
    }
  }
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
