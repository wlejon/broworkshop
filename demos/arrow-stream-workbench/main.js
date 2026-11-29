// Zero-Copy Telemetry & Anomaly Monitor — 8-Channel Parallel 3D Waterfall + Fixed GPU Ring Slots

import { $ } from "/lib/kit/dom.js";
import { sceneViewport, orbitRotation, Camera } from "/lib/kit/viewport3d.js";
import { h } from "/lib/kit/index.js";
import {
  CHANNEL_DEFS, MAX_RING_CHUNKS, MAX_RENDER_POINTS,
  laneX, createTelemetryIngest,
} from "./ingest.js";
import { createStreamAnalytics } from "./analytics.js";
import { drawSignalWindowChart, drawRingSlotsChart, drawTelemetryOverlay } from "./charts.js";

const SCENE_HOOK_BK = `
module stream_waterfall_hook;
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
    out.base_color = v.v0.rgb * 0.74;
    out.emissive = v.v0.rgb * glow;
    return out;
}
`;

const vp = sceneViewport('#gpu-canvas', {
  orbit: { target: [0, 0.8, 0], rot: orbitRotation(0.28, -0.44), dist: 38, fov: 44, near: 0.2, far: 300 },
  controls: { minDist: 8, maxDist: 140 },
});
const { scene, cam, canvas } = vp;
const overlayCanvas = $('#overlay-canvas');

scene.setAmbient([0.07, 0.10, 0.17]);
scene.setToneMap({ mode: 'aces' });
scene.setExposure({ compensation: 0.16 });
scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.35], color: [0.95, 0.98, 1.0], intensity: 2.2 });
scene.createLight({ type: 'directional', direction: [0.65, 0.45, 0.6], color: [0.25, 0.55, 0.98], intensity: 1.0 });

// Structured 3D stage: 8 subtle channel lane floor rails + front/back time boundaries
for (const ch of CHANNEL_DEFS) {
  scene.createMesh({
    mesh: Mesh.box(0.10, 0.04, 24.4),
    color: ch.hex,
    emissive: 0.22,
    emissiveColor: ch.hex,
    x: laneX(ch.id),
    y: -1.65,
    z: 0,
  });
}
scene.createMesh({
  mesh: Mesh.box(28.0, 0.04, 0.08),
  color: '#28456c', emissive: 0.18, emissiveColor: '#34d4ff', x: 0, y: -1.65, z: -12.2,
});
scene.createMesh({
  mesh: Mesh.box(28.0, 0.04, 0.08),
  color: '#28456c', emissive: 0.24, emissiveColor: '#ff4fd8', x: 0, y: -1.65, z: 12.2,
});

const ingest = createTelemetryIngest();
const analytics = createStreamAnalytics(ingest.table);

const idRows = new Float32Array(MAX_RENDER_POINTS * 16);
for (let i = 0; i < MAX_RENDER_POINTS; i++) {
  const o = i * 16;
  idRows[o] = 1; idRows[o + 5] = 1; idRows[o + 10] = 1;
  idRows[o + 12] = 1; idRows[o + 13] = 1; idRows[o + 14] = 1; idRows[o + 15] = 1;
}
const cloudNode = scene.createInstancedMesh({
  mesh: Mesh.octahedron(0.95), roughness: 0.25, metallic: 0.22, instances: idRows,
});
cloudNode.setShader({ module: SCENE_HOOK_BK });
cloudNode.setShaderBuffer('poses', analytics.poseKb);
cloudNode.setShaderBuffer('tints', analytics.tintKb);
cloudNode.setInstanceCullSpheres(analytics.poseKb);
cloudNode.setCullBounds([-35, -10, -25], [35, 25, 25]);

const legendEl = $('#channel-legend');
for (const c of CHANNEL_DEFS) {
  legendEl.appendChild(h('span.sci-legend-swatch', null,
    h('span.sci-legend-dot', { style: { background: c.hex } }),
    h('span', null, c.name)
  ));
}

const state = {
  paused: false,
  autoOrbit: false,
  threshold: 1.1,
  focusChannel: 2,
  lastAnalysis: null,
  arrowMem: null,
  arrowMmap: null,
  lastProbe: null,
};

function kvRow(k, v) {
  return h('div', null, h('span', null, k), h('b', null, v));
}

function formatSeq(v) {
  return typeof v === 'bigint' ? v.toString() : String(Math.floor(Number(v) || 0));
}

function setFocusChannel(ch) {
  state.focusChannel = Math.max(0, Math.min(7, ch | 0));
  $('#opt-channel').value = `${state.focusChannel}`;
  $('#opt-channel-val').textContent = CHANNEL_DEFS[state.focusChannel].name;
  refreshPipeline();
}

function renderSidebar(res) {
  const sv = $('#stream-vitals');
  sv.innerHTML = '';
  sv.appendChild(kvRow('Ring Buffer', `${ingest.table.rowCount.toLocaleString()} rows (${ingest.table.chunkCount}/${MAX_RING_CHUNKS} slots)`));
  sv.appendChild(kvRow('Evicted Old Chunks', `${ingest.totalEvictedChunks}`));
  sv.appendChild(kvRow('External Zero-Copy Chunks', `${ingest.totalZeroCopyChunks}`));
  sv.appendChild(kvRow('GPU Upload (Fixed Slot)', `${res.packRes.chunksTouched}/${MAX_RING_CHUNKS} ch · ${(res.packRes.bytesWritten / 1024).toFixed(1)} KB`));
  const rqTotal = res.reusedChunks + res.recomputedChunks;
  sv.appendChild(kvRow('ReactiveQuery Reuse', `${res.reusedChunks}/${rqTotal} chunks`));
  sv.appendChild(kvRow('Flagged Spikes (RangeIdx)', `${res.anomalyCount} (|Δ| >= ${state.threshold.toFixed(1)})`));

  const av = $('#arrow-vitals');
  av.innerHTML = '';
  av.appendChild(kvRow(
    'In-Memory IPC Stream',
    state.arrowMem ? `OK · ${(state.arrowMem.bytes / 1024).toFixed(0)} KB (${state.arrowMem.ms.toFixed(2)} ms)` : 'click Verify Arrow IPC'
  ));
  av.appendChild(kvRow(
    'Zero-Copy mmap (.arrow)',
    state.arrowMmap ? `OK · ${(state.arrowMmap.bytes / 1024).toFixed(0)} KB (${state.arrowMmap.ms.toFixed(2)} ms)` : 'click Export & mmap .arrow'
  ));

  const anomEl = $('#anom-list');
  anomEl.innerHTML = '';
  for (const a of res.topAnomalies.slice(0, 4)) {
    const chDef = CHANNEL_DEFS[a.channel] || CHANNEL_DEFS[0];
    const row = h('div.wb-anom-row' + (a.channel === state.focusChannel ? '.active' : ''), null,
      h('span', null, `${chDef.name} · t=${a.tick}`),
      h('span.wb-anom-val', null, `+${a.absDev.toFixed(2)}`)
    );
    row.addEventListener('click', () => setFocusChannel(a.channel));
    anomEl.appendChild(row);
  }

  $('#hud-rows').textContent = ingest.table.rowCount.toLocaleString();
  $('#hud-chunks').textContent = `${ingest.table.chunkCount}/${MAX_RING_CHUNKS}`;
  $('#hud-pack').textContent = `${res.packRes.chunksTouched}/${MAX_RING_CHUNKS} ch`;
  $('#hud-reuse').textContent = `${res.reusedChunks}/${rqTotal}`;
}

function refreshPipeline() {
  analytics.packRingSlotsToGpu();
  cloudNode.setInstanceCount(MAX_RENDER_POINTS);
  const res = analytics.analyze(state.focusChannel, state.threshold);
  state.lastAnalysis = res;

  drawSignalWindowChart($('#chart-signal'), res.chartSamples, state.focusChannel, state.threshold);
  const rqTotal = res.reusedChunks + res.recomputedChunks;
  drawRingSlotsChart(
    $('#chart-ring'),
    res.gpuSlots,
    res.packRes.chunksTouched | 0,
    res.reusedChunks,
    rqTotal,
    ingest.totalEvictedChunks
  );
  renderSidebar(res);
  return res;
}

function pushChunk(spikeChannel = -1, spikeGain = 2.5) {
  ingest.pushStreamChunk(spikeChannel, spikeGain);
  return refreshPipeline();
}

function injectSpikeInPlace() {
  ingest.mutateLatestChunkInPlace(state.focusChannel);
  return refreshPipeline();
}

function appendZeroCopyChunk() {
  ingest.appendZeroCopyExternalChunk(state.focusChannel);
  return refreshPipeline();
}

function verifyArrowBuffer() {
  state.arrowMem = ingest.roundTripArrowBuffer();
  if (state.lastAnalysis) renderSidebar(state.lastAnalysis);
  return state.arrowMem;
}

function verifyArrowMmap() {
  state.arrowMmap = ingest.saveAndMmapArrow();
  if (state.lastAnalysis) renderSidebar(state.lastAnalysis);
  return state.arrowMmap;
}

// Fill all 8 ring slots (32,768 rows) + roll 1 chunk so steady-state 7/8 REUSE & 1/8 UPLOAD is visible immediately!
for (let i = 0; i < MAX_RING_CHUNKS; i++) {
  ingest.pushStreamChunk(i === 5 ? 2 : (i === 7 ? 5 : -1), 2.55);
}
refreshPipeline();
// Advance 1 more chunk (evicts oldest slot, uploads ONLY 1 slot, RQ reuses 7/8!)
pushChunk(2, 2.7);
$('#opt-channel').value = `${state.focusChannel}`;
$('#opt-channel-val').textContent = CHANNEL_DEFS[state.focusChannel].name;
$('#status').textContent = 'ready';

// Controls
$('#btn-push-chunk').addEventListener('click', () => pushChunk(-1, 0));
$('#btn-spike').addEventListener('click', () => injectSpikeInPlace());
$('#btn-zerocopy').addEventListener('click', () => appendZeroCopyChunk());
$('#btn-arrow-ipc').addEventListener('click', () => verifyArrowBuffer());
$('#btn-arrow-mmap').addEventListener('click', () => verifyArrowMmap());
$('#btn-pause').addEventListener('click', () => {
  state.paused = !state.paused;
  $('#btn-pause').textContent = state.paused ? 'Resume' : 'Pause';
});
$('#btn-autorotate').addEventListener('click', () => {
  state.autoOrbit = !state.autoOrbit;
  $('#btn-autorotate').textContent = `Auto-Orbit: ${state.autoOrbit ? 'On' : 'Off'}`;
});
$('#btn-reframe').addEventListener('click', () => vp.reframe([0, 0.8, 0], 33));

$('#opt-thresh').addEventListener('input', (e) => {
  state.threshold = parseFloat(e.target.value) || 1.1;
  $('#opt-thresh-val').textContent = state.threshold.toFixed(1);
  refreshPipeline();
});
$('#opt-channel').addEventListener('input', (e) => {
  setFocusChannel(parseInt(e.target.value, 10) || 0);
});

canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const ray = vp.ray(e.clientX - rect.left, e.clientY - rect.top);
  if (!ray) return;

  let best = null, bestDist = Infinity;
  for (let d = 10; d <= 56; d += 3.5) {
    const pt = [ray.origin[0] + ray.dir[0] * d, ray.origin[1] + ray.dir[1] * d, ray.origin[2] + ray.dir[2] * d];
    const near = ingest.table.nearest('pos3d', pt, 2, 5.0);
    if (near.rowCount > 0) {
      const nd = Number(near.get(0, '_distance') || 999);
      if (nd < bestDist) {
        bestDist = nd;
        best = {
          seq: near.get(0, 'seq'),
          tick: near.get(0, 'tick') | 0,
          channel: near.get(0, 'channel') | 0,
          val: Number(near.get(0, 'val') || 0),
          baseline: Number(near.get(0, 'baseline') || 0),
          dist: nd,
        };
      }
    }
  }
  if (best) {
    state.lastProbe = best;
    const chDef = CHANNEL_DEFS[best.channel] || CHANNEL_DEFS[0];
    $('#probe-box').textContent =
      `Probed ${chDef.name} · tick=${best.tick}\n` +
      `U64 seq: ${formatSeq(best.seq)}\n` +
      `val=${best.val.toFixed(3)} · baseline=${best.baseline.toFixed(3)} · Δ=${(best.val - best.baseline).toFixed(2)}`;
    setFocusChannel(best.channel);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    e.preventDefault();
    state.paused = !state.paused;
    $('#btn-pause').textContent = state.paused ? 'Resume' : 'Pause';
  } else if (e.key === 'r' || e.key === 'R') {
    vp.reframe([0, 0.8, 0], 33);
  }
});

let streamTimer = 0;
vp.onFrame((dt) => {
  if (state.autoOrbit) Camera.orbitLook(cam, 12 * dt, 0);
  if (!state.paused) {
    streamTimer += dt;
    if (streamTimer >= 0.85) {
      streamTimer = 0;
      pushChunk(-1, 0);
    }
  }
  drawTelemetryOverlay(overlayCanvas, vp, state.focusChannel, state.lastAnalysis?.topAnomalies || []);
});

globalThis.__arrowWorkbench = {
  ingest,
  analytics,
  cloudNode,
  state,
  pushChunk,
  injectSpikeInPlace,
  appendZeroCopyChunk,
  verifyArrowBuffer,
  verifyArrowMmap,
};
