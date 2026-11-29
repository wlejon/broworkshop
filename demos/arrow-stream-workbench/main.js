// Zero-Copy Arrow Stream & Anomaly Workbench — 3D Helical Spectral Cloud + Pipeline Driver

import { $ } from "/lib/kit/dom.js";
import { sceneViewport, orbitRotation, Camera } from "/lib/kit/viewport3d.js";
import { h } from "/lib/kit/index.js";
import {
  CHANNEL_DEFS, MAX_RING_CHUNKS, MAX_RENDER_POINTS, createTelemetryIngest,
} from "./ingest.js";
import { createStreamAnalytics } from "./analytics.js";
import { drawSignalWindowChart, drawRingChunksChart } from "./charts.js";

const SCENE_HOOK_BK = `
module stream_helix_hook;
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

const vp = sceneViewport('#gpu-canvas', {
  orbit: { target: [0, 0, 0], rot: orbitRotation(0.65, -0.35), dist: 33, fov: 48, near: 0.2, far: 300 },
  controls: { minDist: 7, maxDist: 140 },
});
const { scene, cam, canvas } = vp;

scene.setAmbient([0.06, 0.09, 0.16]);
scene.setToneMap({ mode: 'aces' });
scene.setExposure({ compensation: 0.16 });
scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.35], color: [0.95, 0.98, 1.0], intensity: 2.2 });
scene.createLight({ type: 'directional', direction: [0.65, 0.45, 0.6], color: [0.25, 0.55, 0.98], intensity: 1.0 });

// Top & bottom containment rings for the 8-channel telemetry cylinder
scene.createMesh({
  mesh: 'torus', majorRadius: 11.4, minorRadius: 0.06, majorSegments: 72, minorSegments: 10,
  color: '#172538', emissive: 0.20, emissiveColor: '#28e0ff', y: -8.5,
});
scene.createMesh({
  mesh: 'torus', majorRadius: 11.4, minorRadius: 0.06, majorSegments: 72, minorSegments: 10,
  color: '#172538', emissive: 0.20, emissiveColor: '#ff4fd8', y: 8.5,
});

const ingest = createTelemetryIngest();
const analytics = createStreamAnalytics(ingest.table);

const idRows = new Float32Array(MAX_RENDER_POINTS * 16);
for (let i = 0; i < MAX_RENDER_POINTS; i++) {
  const o = i * 16;
  idRows[o] = 1; idRows[o + 5] = 1; idRows[o + 10] = 1;
  idRows[o + 12] = 1; idRows[o + 13] = 1; idRows[o + 14] = 1; idRows[o + 15] = 1;
}
const cloudMesh = Mesh.octahedron(0.9);
const cloudNode = scene.createInstancedMesh({ mesh: cloudMesh, roughness: 0.25, metallic: 0.22, instances: idRows });
cloudNode.setShader({ module: SCENE_HOOK_BK });
cloudNode.setShaderBuffer('poses', analytics.poseKb);
cloudNode.setShaderBuffer('tints', analytics.tintKb);
cloudNode.setInstanceCullSpheres(analytics.poseKb);
cloudNode.setCullBounds([-40, -30, -40], [40, 30, 40]);

// Legend strip
const legendEl = $('#channel-legend');
for (const c of CHANNEL_DEFS) {
  legendEl.appendChild(h('span.sci-legend-swatch', null,
    h('span.sci-legend-dot', { style: { background: c.hex } }),
    h('span', null, c.name)
  ));
}

const state = {
  paused: false,
  autoOrbit: true,
  threshold: 1.1,
  focusChannel: 0,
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

function renderSidebar(res) {
  const sv = $('#stream-vitals');
  sv.innerHTML = '';
  sv.appendChild(kvRow('Ring Buffer', `${ingest.table.rowCount.toLocaleString()} rows (${ingest.table.chunkCount}/${MAX_RING_CHUNKS} chunks)`));
  sv.appendChild(kvRow('Evicted Chunks', `${ingest.totalEvictedChunks}`));
  sv.appendChild(kvRow('External Zero-Copy Chunks', `${ingest.totalZeroCopyChunks}`));
  sv.appendChild(kvRow('Dirty Pack To GPU', `${res.packRes.chunksTouched} chunks · ${(res.packRes.bytesWritten / 1024).toFixed(1)} KB`));
  sv.appendChild(kvRow('ReactiveQuery Reuse', `${res.reusedChunks}/${res.reusedChunks + res.recomputedChunks} chunks`));
  sv.appendChild(kvRow('Anomalies (RangeIndex)', `${res.anomalyCount} (>= ${state.threshold.toFixed(1)})`));

  const av = $('#arrow-vitals');
  av.innerHTML = '';
  av.appendChild(kvRow(
    'In-Memory IPC',
    state.arrowMem ? `OK · ${(state.arrowMem.bytes / 1024).toFixed(1)} KB (${state.arrowMem.ms.toFixed(2)} ms)` : 'click Arrow IPC Round-Trip'
  ));
  av.appendChild(kvRow(
    'Disk mmap (.arrow)',
    state.arrowMmap ? `OK · ${(state.arrowMmap.bytes / 1024).toFixed(1)} KB (${state.arrowMmap.ms.toFixed(2)} ms)` : 'click Save & mmap .arrow'
  ));

  if (!state.lastProbe) {
    const lines = res.topAnomalies.map((a) =>
      `seq=${formatSeq(a.seq)} ch=${a.channel} t=${a.tick} |Δ|=${a.absDev.toFixed(2)}`
    );
    $('#probe-box').textContent = lines.length > 0
      ? `Top Anomalies (RangeIndex):\n${lines.join('\n')}`
      : 'No samples exceed threshold yet — try Inject Anomaly Spike.';
  }

  $('#hud-rows').textContent = ingest.table.rowCount.toLocaleString();
  $('#hud-chunks').textContent = `${ingest.table.chunkCount}/${MAX_RING_CHUNKS}`;
  $('#hud-pack').textContent = `${res.packRes.chunksTouched} ch`;
  $('#hud-reuse').textContent = `${res.reusedChunks}/${res.reusedChunks + res.recomputedChunks}`;
}

function refreshPipeline(evictedChunks = 0) {
  analytics.packGpuBuffers(evictedChunks);
  cloudNode.setInstanceCount(Math.min(MAX_RENDER_POINTS, ingest.table.rowCount));
  const res = analytics.analyze(state.focusChannel, state.threshold);
  state.lastAnalysis = res;
  drawSignalWindowChart($('#chart-signal'), res.chartSamples, state.focusChannel, state.threshold);
  drawRingChunksChart(
    $('#chart-ring'),
    ingest.table.chunkCount,
    res.packRes.chunksTouched | 0,
    res.reusedChunks,
    ingest.totalEvictedChunks
  );
  renderSidebar(res);
  return res;
}

function pushChunk(spikeChannel = -1, spikeGain = 2.4) {
  const { evicted } = ingest.pushStreamChunk(spikeChannel, spikeGain);
  return refreshPipeline(evicted);
}

function injectSpikeInPlace() {
  state.lastProbe = null;
  ingest.mutateLatestChunkInPlace(state.focusChannel);
  return refreshPipeline(0);
}

function appendZeroCopyChunk() {
  const { evicted } = ingest.appendZeroCopyExternalChunk(2048, state.focusChannel);
  return refreshPipeline(evicted);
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

// Seed 4 initial telemetry chunks (16,384 rows, 4/8 slots full) so 3D helix is dense & glowing immediately
for (let i = 0; i < 4; i++) {
  ingest.pushStreamChunk(i === 2 ? 0 : -1, 2.3);
}
refreshPipeline(0);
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
$('#btn-reframe').addEventListener('click', () => vp.reframe([0, 0, 0], 36));

$('#opt-thresh').addEventListener('input', (e) => {
  state.threshold = parseFloat(e.target.value) || 1.1;
  $('#opt-thresh-val').textContent = state.threshold.toFixed(1);
  refreshPipeline(0);
});
$('#opt-channel').addEventListener('input', (e) => {
  state.focusChannel = parseInt(e.target.value, 10) || 0;
  $('#opt-channel-val').textContent = `ch${state.focusChannel}`;
  refreshPipeline(0);
});

canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const ray = vp.ray(e.clientX - rect.left, e.clientY - rect.top);
  if (!ray) return;

  let best = null;
  let bestDist = Infinity;
  for (let d = 10; d <= 48; d += 4) {
    const pt = [ray.origin[0] + ray.dir[0] * d, ray.origin[1] + ray.dir[1] * d, ray.origin[2] + ray.dir[2] * d];
    const near = ingest.table.nearest('pos3d', pt, 2, 6.0);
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
      `SpatialIndex Probe · ${chDef.name}\n` +
      `seq (U64): ${formatSeq(best.seq)} · tick=${best.tick}\n` +
      `val=${best.val.toFixed(3)} · baseline=${best.baseline.toFixed(3)}\n` +
      `dist=${best.dist.toFixed(2)}`;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    e.preventDefault();
    state.paused = !state.paused;
    $('#btn-pause').textContent = state.paused ? 'Resume' : 'Pause';
  } else if (e.key === 'r' || e.key === 'R') {
    vp.reframe([0, 0, 0], 36);
  }
});

let streamTimer = 0;
vp.onFrame((dt) => {
  if (state.autoOrbit) Camera.orbitLook(cam, 14 * dt, 0);
  if (!state.paused) {
    streamTimer += dt;
    if (streamTimer >= 0.75) {
      streamTimer = 0;
      pushChunk(-1, 0);
    }
  }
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
