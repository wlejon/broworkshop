// app.js — Acoustic Luthiery Studio controller: fuses brokernel analytical
// autodiff (modal Rayleigh-Ritz + architectural wave diffraction), watertight
// 3D CAD/CSG sculpting, brass-JIT SynthGraph + bro.audio world acoustics,
// bro.ear psychoacoustic verification, and live GPU 'kernel' visualization.

import { boot } from "/lib/kit/app.js";
import { $, h } from "/lib/kit/dom.js";
import { segmented, frameLoop, fpsMeter } from "/lib/kit/ui.js";
import { History } from "/lib/kit/history.js";
import { pickSaveFile } from "/lib/kit/ml.js";

import {
  MODAL_KNOB_NAMES, MODAL_KNOB_META, FAMILIES, MATERIALS,
  FAMILY_DEFAULTS, CHORD_PRESETS, createModalKernel,
} from "/app/kernels/modal_physics.js";
import {
  CHAMBER_EXTENT, createWaveChamberKernel,
} from "/app/kernels/wave_chamber.js";
import {
  computeStationMassProfile, computeStrikeModeGains, worldPointToUV,
  buildCombinedBafflesMesh, exportMeshFile,
} from "/app/geometry/resonator_mesh.js";
import { createLuthieryAudio } from "/app/audio/luthiery_audio.js";
import {
  freqToNoteName, createSpectrumRack, createWaveConvergenceScope, createFieldHudOverlay,
} from "/app/ui/canvases.js";
import { createStageScene } from "/app/ui/stage_scene.js";
import { createConsortPlayer, KEY_TO_SEMI } from "/app/ui/consort_player.js";
import {
  renderProbeBox as renderProbeDom,
  renderProofs as renderProofsDom,
  renderHeaderAndTelemetry,
} from "/app/ui/telemetry.js";

const SCALE_VIS = 2.6;

// --- Boot, Kernels, Stage & Audio ----------------------------------------------

const app = boot({ status: '#status', menu: false });

const modalKernel = createModalKernel();
const chamberKernel = createWaveChamberKernel();
const stage = createStageScene({ modalKernel, chamberKernel, scaleVis: SCALE_VIS });
const { vp, scene, strikeRingNode, contactMarkerNode } = stage;
const audio = createLuthieryAudio(scene);
const history = new History({ limit: 40 });

const state = {
  familyKey: 'bell',
  materialKey: 'bell_bronze',
  chordKey: 'bianzhong_dual',
  tool: 'strike',        // 'strike' | 'bow' | 'rain' | 'chisel' | 'zones'
  heatmapMode: 'blend',  // 'pbr' | 'blend' | 'chladni'
  fieldMode: 'chladni',  // 'chladni' | 'chamber'
  strikeAxis: '0',       // '0' (Sui 0 deg) | '45' (Gu 45 deg)
  soloMode: -1,
  f0: FAMILY_DEFAULTS.bell.f0,
  hardness: 0.42,
  targetHz: new Float32Array(8),
  modeWeights: new Float32Array(8),
  modalHz: new Float32Array(8),
  modalT60: new Float32Array(8),
  modeGains: new Float32Array([1.0, 0.32, 0.65, 0.25, 0.45, 0.28, 0.20, 0.14]),
  liveModeAmps: new Float32Array([0.9, 0.25, 0.55, 0.20, 0.38, 0.22, 0.16, 0.10]),
  stationMassMul: new Float32Array(28).fill(1.0),
  csgOps: [],
  csgSpec: { shape: 'cylinder', op: 'subtract', radius: 0.12, pos: 0.0 },
  quietZone: { x: -2.1, z: 2.2, r: 0.65 },
  focusZone: { x: 1.85, z: 2.05, r: 0.65 },
  listenerPos: [1.85, 0.58, 2.05],
  zoneStats: null,
  rmsCents: 0,
  solvingTuning: false,
  solvingBaffles: false,
  solveTicksLeft: 0,
  tuningHistory: [],
  chamberHistory: [],
  hoverPx: null,
  lastProbe: null,
  proofs: null,
  phase: 0,
  strikeFlash: 0,
  strikePoint: [0, 0.58, 0],
};

function familyId() { return FAMILIES[state.familyKey].id; }

function currentMatProps() {
  const m = MATERIALS[state.materialKey] || MATERIALS.bell_bronze;
  return new Float32Array([m.cL, m.nu, m.eta, m.density]);
}

function applyChordPreset(key) {
  const preset = CHORD_PRESETS[key] || CHORD_PRESETS.bianzhong_dual;
  state.chordKey = key;
  for (let k = 0; k < 8; k++) {
    state.targetHz[k] = Math.max(40, Math.min(9000, state.f0 * preset.ratios[k]));
    state.modeWeights[k] = preset.weights[k];
  }
  updateChordButtons();
}

function computeRmsCents() {
  let sum = 0, wSum = 0;
  for (let k = 0; k < 8; k++) {
    const w = state.modeWeights[k];
    if (w > 0) {
      const c = 1200 * Math.log2(Math.max(24, state.modalHz[k]) / Math.max(24, state.targetHz[k]));
      sum += w * c * c;
      wSum += w;
    }
  }
  state.rmsCents = Math.sqrt(sum / Math.max(wSum, 1e-6));
  return state.rmsCents;
}

function evaluateAllPhysics() {
  state.stationMassMul = computeStationMassProfile(state.csgOps, familyId(), modalKernel.values, SCALE_VIS);
  const res = modalKernel.evaluateModes(familyId(), currentMatProps(), state.stationMassMul);
  state.modalHz.set(res.hz);
  state.modalT60.set(res.t60);
  computeRmsCents();
  state.zoneStats = chamberKernel.measureZones(state.quietZone, state.focusZone, state.modalHz[0]);
}

function rebuildResonatorGeometry(updateColorsOnly = false) {
  stage.rebuildResonatorGeometry(state, familyId(), updateColorsOnly);
}

// --- Canvases & GPU Field Context ----------------------------------------------

const fieldCanvas = $('#field-canvas');
const kernelCtx = bro.kernel.gpu ? fieldCanvas.getContext('kernel') : null;

const spectrumRack = createSpectrumRack($('#spectrum-canvas'), {
  onDragTarget(idx, newHz) {
    state.targetHz[idx] = Math.max(55, Math.min(6000, newHz));
    if (idx === 0) {
      state.f0 = state.targetHz[0];
      syncF0Controls();
    }
    computeRmsCents();
    renderAllUI();
  },
  onSoloMode(modeIdx) {
    setSoloMode(modeIdx);
  },
});

const waveScope = createWaveConvergenceScope($('#wave-canvas'));

const fieldHud = createFieldHudOverlay($('#field-hud'), {
  onMoveZone(which, x, z) {
    if (which === 'quiet') {
      state.quietZone.x = x;
      state.quietZone.z = z;
    } else if (which === 'focus') {
      state.focusZone.x = x;
      state.focusZone.z = z;
    } else if (which === 'listener') {
      state.listenerPos[0] = x;
      state.listenerPos[2] = z;
    }
    stage.syncZoneNodes(state, audio);
    state.zoneStats = chamberKernel.measureZones(state.quietZone, state.focusZone, state.modalHz[0]);
    renderAllUI();
  },
  onHoverField(u, v, px) {
    state.hoverPx = px;
    if (u < 0 || v < 0) {
      state.lastProbe = null;
      return;
    }
    if (state.fieldMode === 'chladni') {
      state.lastProbe = {
        mode: 'chladni',
        values: modalKernel.probeAt(u, v, familyId(), state.soloMode >= 0 ? state.soloMode : 0),
      };
    } else {
      const wx = (u * 2 - 1) * CHAMBER_EXTENT;
      const wz = (v * 2 - 1) * CHAMBER_EXTENT;
      state.lastProbe = {
        mode: 'chamber',
        values: chamberKernel.probeAt(wx, wz, state.modalHz[0]),
      };
    }
    renderProbeDom(state);
  },
});

// --- UI Widgets & Bindings -----------------------------------------------------

const knobInputs = {};
const knobVals = {};
const knobListEl = $('#knob-list');
for (const name of MODAL_KNOB_NAMES) {
  const meta = MODAL_KNOB_META[name];
  const inp = h('input', { type: 'range', min: meta.min, max: meta.max, step: meta.step, value: modalKernel.values[name] });
  const valEl = h('span.l-val', {}, '');
  inp.addEventListener('input', () => {
    modalKernel.applyKnobs({ [name]: parseFloat(inp.value) });
    valEl.textContent = formatKnobVal(name, modalKernel.values[name]);
    evaluateAllPhysics();
    rebuildResonatorGeometry(false);
    renderAllUI();
  });
  knobInputs[name] = inp;
  knobVals[name] = valEl;
  knobListEl.appendChild(h('div.l-knob-row', {}, h('label', {}, meta.label), inp, valEl));
}

function formatKnobVal(name, v) {
  const m = MODAL_KNOB_META[name];
  if (m.unit === 'm') return (v * 1000).toFixed(1) + 'mm';
  return v.toFixed(3);
}

function syncKnobSliders() {
  for (const name of MODAL_KNOB_NAMES) {
    const v = modalKernel.values[name];
    knobInputs[name].value = String(v);
    knobVals[name].textContent = formatKnobVal(name, v);
  }
}

const segFamily = segmented('#seg-family', [
  ['bell', 'Bell'], ['bar', 'Marimba'], ['plate', 'Plate'], ['vessel', 'Vessel'],
], {
  value: state.familyKey,
  onChange: (v) => setFamily(v),
});

const segTool = segmented('#seg-tool', [
  ['strike', 'Strike'], ['bow', 'Bow'], ['rain', 'GPU Rain'], ['chisel', 'CSG Chisel'], ['zones', 'Room Zones'],
], {
  value: state.tool,
  onChange: (v) => setTool(v),
});

const segAxis = segmented('#seg-axis', [['0', '0° Sui'], ['45', '45° Gu']], {
  value: state.strikeAxis,
  onChange: (v) => { state.strikeAxis = v; strike({}); },
});

const chordButtons = {};
const chordGrid = $('#chord-grid');
for (const [key, ch] of Object.entries(CHORD_PRESETS)) {
  const btn = h('button', { type: 'button', title: ch.desc, onclick: () => setChord(key) }, ch.name);
  chordButtons[key] = btn;
  chordGrid.appendChild(btn);
}

function updateChordButtons() {
  for (const [k, b] of Object.entries(chordButtons)) {
    b.classList.toggle('active', k === state.chordKey);
  }
}

function syncF0Controls() {
  $('#inp-f0').value = String(state.f0);
  $('#val-f0').textContent = state.f0.toFixed(1);
  $('#pill-f0').textContent = `${freqToNoteName(state.f0)} · ${state.f0.toFixed(0)} Hz`;
}

$('#inp-f0').addEventListener('input', (e) => {
  state.f0 = parseFloat(e.target.value);
  syncF0Controls();
  applyChordPreset(state.chordKey);
  evaluateAllPhysics();
  renderAllUI();
});

$('#inp-hardness').addEventListener('input', (e) => {
  state.hardness = parseFloat(e.target.value);
  $('#val-hardness').textContent = state.hardness.toFixed(2);
});

$('#sel-material').addEventListener('change', (e) => setMaterial(e.target.value));
$('#btn-strike').addEventListener('click', () => strike({}));
$('#btn-solve-tuning').addEventListener('click', () => startSolve('tuning'));
$('#btn-solve-baffles').addEventListener('click', () => startSolve('baffles'));
$('#btn-solve-joint').addEventListener('click', () => startSolve('joint'));
$('#btn-reset-knobs').addEventListener('click', () => {
  const prev = { ...modalKernel.values };
  const next = { ...FAMILY_DEFAULTS[state.familyKey].knobs };
  history.record('Reset @knobs', () => { modalKernel.applyKnobs(next); afterGeomChange(); },
    () => { modalKernel.applyKnobs(prev); afterGeomChange(); });
  modalKernel.applyKnobs(next);
  afterGeomChange();
});

$('#btn-undo').addEventListener('click', () => undo());
$('#btn-redo').addEventListener('click', () => redo());
$('#btn-solo-clear').addEventListener('click', () => setSoloMode(-1));
$('#btn-run-proofs').addEventListener('click', () => runProofs());

// CSG controls
$('#sel-csg-shape').addEventListener('change', (e) => { state.csgSpec.shape = e.target.value; stage.syncCsgPreview(state); });
$('#sel-csg-op').addEventListener('change', (e) => { state.csgSpec.op = e.target.value; stage.syncCsgPreview(state); });
$('#inp-csg-rad').addEventListener('input', (e) => {
  state.csgSpec.radius = parseFloat(e.target.value);
  $('#val-csg-rad').textContent = state.csgSpec.radius.toFixed(2) + 'm';
  stage.syncCsgPreview(state);
});
$('#inp-csg-pos').addEventListener('input', (e) => {
  state.csgSpec.pos = parseFloat(e.target.value);
  $('#val-csg-pos').textContent = state.csgSpec.pos.toFixed(2);
  stage.syncCsgPreview(state);
});
$('#btn-csg-carve').addEventListener('click', () => carveCsg());
$('#btn-csg-clear').addEventListener('click', () => clearCsg());

// Heatmap, camera & field pills
for (const btn of document.querySelectorAll('#pills-heatmap button')) {
  btn.addEventListener('click', () => setHeatmapMode(btn.dataset.hm));
}
for (const btn of document.querySelectorAll('#pills-cam button')) {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
}
for (const btn of document.querySelectorAll('#pills-field button')) {
  btn.addEventListener('click', () => setFieldMode(btn.dataset.fm));
}

// Export buttons
$('#btn-export-stl').addEventListener('click', () => {
  const p = pickSaveFile('STL|stl', `luthiery_${state.familyKey}.stl`);
  if (p) {
    const ok = exportInstrumentSTL(p.replace(/\\/g, '/'));
    app.status.set(ok ? `Exported watertight instrument STL: ${p}` : 'STL export failed', ok ? 'ok' : 'err');
  }
});
$('#btn-export-baffles').addEventListener('click', () => {
  const p = pickSaveFile('STL|stl', 'luthiery_diffuser_baffles.stl');
  if (p) {
    const ok = exportBafflesSTL(p.replace(/\\/g, '/'));
    app.status.set(ok ? `Exported 8-vane acoustic diffuser STL: ${p}` : 'Baffles STL export failed', ok ? 'ok' : 'err');
  }
});
$('#btn-export-wav').addEventListener('click', () => {
  const p = pickSaveFile('WAV|wav', `luthiery_${state.familyKey}.wav`);
  if (p) {
    const ok = exportWav(p.replace(/\\/g, '/'));
    app.status.set(ok ? `Exported 48 kHz WAV recording: ${p}` : 'WAV export failed', ok ? 'ok' : 'err');
  }
});

// --- 3D Raycast Strike & Continuous Rim Bowing ---------------------------------

let bowingActive = false;
const stage3dCanvas = $('#stage3d');

function describeHitZone(u, v) {
  if (state.familyKey === 'bell') {
    const deg = ((v * 360) % 90 + 90) % 90;
    const axis = (deg < 22 || deg > 68) ? '0° Sui (Main Tone)' : '45° Gu (2nd Tone)';
    const region = u < 0.35 ? 'Soundbow Rim' : (u < 0.72 ? 'Bell Waist' : 'Upper Crown');
    return `${region} · ${axis}`;
  }
  if (state.familyKey === 'bar') {
    const dMid = Math.abs(u - 0.5);
    return dMid < 0.16 ? 'Center Arch (Fundamental)' : (dMid < 0.32 ? 'Nodal Zone (2nd Harmonic)' : 'Bar Tip');
  }
  if (state.familyKey === 'plate') {
    return `Plate (${u.toFixed(2)}, ${v.toFixed(2)})`;
  }
  return u > 0.62 ? 'Singing Bowl Rim' : 'Vessel Belly';
}

stage3dCanvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  const r = stage3dCanvas.getBoundingClientRect();
  const hit = stage.pickResonator(ev.clientX - r.left, ev.clientY - r.top);
  if (!hit || !hit.point) return;

  if (state.tool === 'bow' || ev.shiftKey) {
    bowingActive = true;
    const [u, v] = worldPointToUV(hit.point, familyId(), modalKernel.values, SCALE_VIS);
    const gains = computeStrikeModeGains(u, v, familyId(), state.soloMode, 0.35);
    state.modeGains.set(gains);
    state.liveModeAmps.set(gains);
    contactMarkerNode.position = hit.point;
    contactMarkerNode.visible = true;
    audio.startBow({ hz: state.modalHz, t60: state.modalT60, gains, point: hit.point, speed: 0.65 });
    app.status.set(`Bowing ${describeHitZone(u, v)} — sustaining modal resonance`);
  } else if (state.tool === 'strike') {
    const [u, v] = worldPointToUV(hit.point, familyId(), modalKernel.values, SCALE_VIS);
    strike({ u, v, point: hit.point });
    const zone = describeHitZone(u, v);
    $('#hud-3d-strike').textContent = `Struck ${zone} · f0 ${state.modalHz[0].toFixed(0)} Hz`;
    app.status.set(`Struck ${zone}`);
  }
});

stage3dCanvas.addEventListener('pointerup', () => {
  if (bowingActive) {
    bowingActive = false;
    contactMarkerNode.visible = false;
    audio.stopBow();
    app.status.set('Bow released — sustaining modal decay');
  }
});

// Keyboard shortcuts + Consort Keyboard (A W S E D F T G Y H U J K)
document.addEventListener('keydown', (ev) => {
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const k = (ev.key || '').toLowerCase();
  if (ev.code === 'Space') { ev.preventDefault(); strike({}); }
  else if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && Object.prototype.hasOwnProperty.call(KEY_TO_SEMI, k)) {
    if (!ev.repeat) consort.triggerPad(KEY_TO_SEMI[k], 0.84, null);
  }
  else if (k === '1') setFamily('bell');
  else if (k === '2') setFamily('bar');
  else if (k === '3') setFamily('plate');
  else if (k === '4') setFamily('vessel');
  else if (k === 'i') startSolve('tuning');
  else if (k === 'b') startSolve('baffles');
  else if (k === 'm') {
    const order = ['pbr', 'blend', 'chladni'];
    setHeatmapMode(order[(order.indexOf(state.heatmapMode) + 1) % 3]);
  } else if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); undo(); }
  else if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); redo(); }
});

// --- Core Studio Actions -------------------------------------------------------

function afterGeomChange() {
  syncKnobSliders();
  evaluateAllPhysics();
  rebuildResonatorGeometry(false);
  renderAllUI();
}

function setFamily(key) {
  if (!FAMILIES[key]) return;
  state.familyKey = key;
  segFamily.value = key;
  const def = FAMILY_DEFAULTS[key];
  state.materialKey = def.material;
  $('#sel-material').value = def.material;
  audio.setMaterial(def.material);
  state.f0 = def.f0;
  state.csgOps = [];
  modalKernel.resetAdam();
  modalKernel.applyKnobs({ ...def.knobs });
  syncF0Controls();
  applyChordPreset(def.chord);
  stage.syncStandVisibility(key);
  stage.syncCsgPreview(state);
  state.tuningHistory = [];
  afterGeomChange();
  strike({ playLive: true });
  app.status.set(`Loaded ${FAMILIES[key].name} (${MATERIALS[def.material].name})`);
}

function setMaterial(key) {
  if (!MATERIALS[key]) return;
  state.materialKey = key;
  $('#sel-material').value = key;
  audio.setMaterial(key);
  evaluateAllPhysics();
  rebuildResonatorGeometry(true);
  strike({ playLive: true });
  renderAllUI();
}

function setChord(key) {
  if (!CHORD_PRESETS[key]) return;
  applyChordPreset(key);
  evaluateAllPhysics();
  renderAllUI();
  app.status.set(`Target chord set: ${CHORD_PRESETS[key].name}`);
}

function setF0(hz) {
  state.f0 = Math.max(110, Math.min(660, hz));
  syncF0Controls();
  applyChordPreset(state.chordKey);
  evaluateAllPhysics();
  renderAllUI();
}

function setTool(tool) {
  state.tool = tool;
  segTool.value = tool;
  if (tool !== 'bow') audio.stopBow();
  audio.setRainActive(tool === 'rain', state.materialKey);
  if (tool === 'zones') setFieldMode('chamber');
  stage.syncCsgPreview(state);
  app.status.set(
    tool === 'rain' ? 'GPU Resonant Rain active (std::audio -> GpuAudioStream)'
    : tool === 'chisel' ? 'CSG Luthier Chisel active — position & click Carve Cut'
    : tool === 'zones' ? 'Drag QUIET, FOCUS, or EAR markers in Wave Diffraction field'
    : tool === 'bow' ? 'Drag across the 3D sculpture rim to continuously bow'
    : 'Mallet Strike ready — click anywhere on the 3D sculpture'
  );
}

function setHeatmapMode(mode) {
  state.heatmapMode = mode;
  for (const b of document.querySelectorAll('#pills-heatmap button')) {
    b.classList.toggle('active', b.dataset.hm === mode);
  }
  rebuildResonatorGeometry(true);
}

function setCameraPreset(preset) {
  stage.setCameraPreset(preset);
}

function setFieldMode(mode) {
  state.fieldMode = mode;
  for (const b of document.querySelectorAll('#pills-field button')) {
    b.classList.toggle('active', b.dataset.fm === mode);
  }
  $('#hud-field-title').textContent = mode === 'chladni'
    ? '2D GPU Chladni Nodes (grad() normalized)'
    : '2D GPU Wavefront & Kurze-Anderson Diffraction';
  refreshDefaultProbe();
  renderFieldFrame();
  renderAllUI();
}

function refreshDefaultProbe() {
  if (state.fieldMode === 'chladni') {
    state.lastProbe = {
      mode: 'chladni',
      values: modalKernel.probeAt(0.25, 0.125, familyId(), state.soloMode >= 0 ? state.soloMode : 0),
    };
  } else {
    state.lastProbe = {
      mode: 'chamber',
      values: chamberKernel.probeAt(state.focusZone.x, state.focusZone.z, state.modalHz[0]),
    };
  }
}

function setSoloMode(modeIdx) {
  state.soloMode = modeIdx;
  $('#btn-solo-clear').classList.toggle('active', modeIdx < 0);
  $('#btn-solo-clear').textContent = modeIdx < 0 ? 'All Modes' : `Solo M${modeIdx} (Clear)`;
  rebuildResonatorGeometry(true);
  renderAllUI();
}

function strike(opts = {}) {
  const defaultU = state.familyKey === 'bar' ? 0.5 : (state.familyKey === 'bell' ? 0.12 : 0.86);
  const defaultV = state.strikeAxis === '45' ? 0.125 : 0.0;
  const u = opts.u ?? defaultU;
  const v = opts.v ?? defaultV;
  const gains = computeStrikeModeGains(u, v, familyId(), state.soloMode, state.hardness);
  state.modeGains.set(gains);
  state.liveModeAmps.set(gains);
  state.strikeFlash = 1.0;
  state.strikePoint = opts.point || [0, 0.58, 0.35];
  strikeRingNode.position = [0, 0.015, 0];
  strikeRingNode.scale = [1.0, 1.0, 1.0];
  strikeRingNode.visible = true;
  if (opts.point) {
    contactMarkerNode.position = opts.point;
    contactMarkerNode.visible = true;
  } else {
    contactMarkerNode.visible = false;
  }

  const res = audio.strike({
    hz: state.modalHz,
    t60: state.modalT60,
    gains,
    point: state.strikePoint,
    hardness: state.hardness,
    velocity: opts.velocity ?? 0.85,
    pitchScale: opts.pitchScale ?? 1.0,
    playLive: opts.playLive !== false,
  });
  rebuildResonatorGeometry(true);
  renderAllUI();
  return res;
}

function playConsortNote(semitone = 0, vel = 0.82, axisOverride = null, opts = {}) {
  const pitchScale = Math.pow(2, semitone / 12);
  const ax = axisOverride || state.strikeAxis;
  const defaultU = state.familyKey === 'bar' ? 0.5 : (state.familyKey === 'bell' ? 0.12 : 0.86);
  const defaultV = ax === '45' ? 0.125 : 0.0;
  const gains = computeStrikeModeGains(defaultU, defaultV, familyId(), state.soloMode, state.hardness);
  state.modeGains.set(gains);
  state.liveModeAmps.set(gains);
  state.strikeFlash = 0.78;
  strikeRingNode.position = [0, 0.015, 0];
  strikeRingNode.scale = [1.0, 1.0, 1.0];
  strikeRingNode.visible = true;
  contactMarkerNode.visible = false;

  const res = audio.playConsortNote({
    hz: state.modalHz,
    t60: state.modalT60,
    gains,
    pitchScale,
    point: [0, 0.58, 0.25],
    hardness: state.hardness,
    velocity: vel,
    playLive: opts.playLive !== false,
    measure: !!opts.measure,
  });
  rebuildResonatorGeometry(true);
  return res;
}

const consort = createConsortPlayer({
  onPlayNote(semi, vel, axis) {
    playConsortNote(semi, vel, axis, { playLive: true, measure: false });
  },
  onRunMission(id) {
    consort.setPlaying(false);
    if (id === 'bianzhong') {
      setFamily('bell');
      setChord('bianzhong_dual');
      setF0(293.66);
      setCameraPreset('bench');
      setFieldMode('chladni');
      solveTuningSync(140, 1.0);
      strike({ u: 0.12, v: 0.0, playLive: true });
    } else if (id === 'marimba') {
      setFamily('bar');
      setChord('marimba_harmonic');
      setF0(220.0);
      setCameraPreset('bench');
      setFieldMode('chladni');
      strike({ u: 0.5, v: 0.5, playLive: true });
    } else if (id === 'heal') {
      setFamily('bar');
      setChord('marimba_harmonic');
      setF0(220.0);
      setCameraPreset('bench');
      setFieldMode('chladni');
      solveTuningSync(140, 1.0);
      carveCsg({ shape: 'cylinder', op: 'subtract', radius: 0.10, pos: 0.20 });
    } else if (id === 'chamber') {
      setFamily('vessel');
      setChord('crystal_fifths');
      setF0(392.0);
      solveTuningSync(120, 1.0);
      setCameraPreset('chamber');
      setFieldMode('chamber');
      startSolve('baffles');
    }
  },
  onHearRawBlank() {
    state.csgOps = [];
    modalKernel.resetAdam();
    modalKernel.applyKnobs({ ...FAMILY_DEFAULTS[state.familyKey].knobs });
    afterGeomChange();
    strike({ playLive: true });
    app.status.set('Reset to Raw Untuned Blank — click Auto-Tune Shape to hear autodiff lock the overtones!');
  },
});

function startSolve(kind) {
  audio.snapshotBeforeSolve();
  if (kind === 'tuning' || kind === 'joint') {
    modalKernel.resetAdam();
    state.solvingTuning = true;
    state.tuningHistory = [state.rmsCents];
  }
  if (kind === 'baffles' || kind === 'joint') {
    chamberKernel.resetAdam();
    state.solvingBaffles = true;
    if (state.zoneStats) state.chamberHistory = [state.zoneStats.contrastDb];
    if (kind === 'baffles') setFieldMode('chamber');
  }
  state.solveTicksLeft = 36;
  updateSolveButtons();
  app.status.set(`Running analytical brokernel autodiff (${kind})...`, 'busy');
}

function updateSolveButtons() {
  $('#btn-solve-tuning').classList.toggle('solving', state.solvingTuning);
  $('#btn-solve-baffles').classList.toggle('solving', state.solvingBaffles);
  $('#btn-solve-joint').classList.toggle('solving', state.solvingTuning && state.solvingBaffles);
}

function solveTuningSync(steps = 150, lrScale = 1.0) {
  audio.snapshotBeforeSolve();
  modalKernel.resetAdam();
  const mat = currentMatProps();
  state.tuningHistory = [state.rmsCents];
  let last = null;
  for (let i = 0; i < steps; i++) {
    last = modalKernel.stepInverseTuning(state.targetHz, state.modeWeights, mat, state.stationMassMul, familyId(), lrScale);
    if (i % 3 === 0 || i === steps - 1) state.tuningHistory.push(last.rmsCents);
  }
  state.modalHz.set(last.hz);
  state.modalT60.set(last.t60);
  state.rmsCents = last.rmsCents;
  syncKnobSliders();
  rebuildResonatorGeometry(false);
  strike({ playLive: false });
  renderAllUI();
  return last;
}

function solveBafflesSync(steps = 100, lr = 0.055) {
  chamberKernel.resetAdam();
  state.zoneStats = chamberKernel.measureZones(state.quietZone, state.focusZone, state.modalHz[0]);
  state.chamberHistory = [state.zoneStats.contrastDb];
  let last = state.zoneStats;
  for (let i = 0; i < steps; i++) {
    last = chamberKernel.stepInverseBaffles(state.quietZone, state.focusZone, state.modalHz[0], lr);
    if (i % 2 === 0 || i === steps - 1) state.chamberHistory.push(last.contrastDb);
  }
  state.zoneStats = last;
  stage.syncVaneNodes();
  renderAllUI();
  return last;
}

function carveCsg(customSpec) {
  const L = modalKernel.values.SCALE_LEN * SCALE_VIS;
  const src = customSpec || state.csgSpec;
  const op = {
    shape: src.shape || 'cylinder',
    op: src.op || 'subtract',
    radius: src.radius ?? 0.12,
    length: src.length ?? 0.95,
    x: src.x ?? (state.familyKey === 'bar' ? (src.pos ?? 0) * L : 0),
    y: src.y ?? (state.familyKey === 'bar' ? 0.58 : 0.58 + (src.pos ?? 0) * L),
    z: src.z ?? 0,
    axis: src.axis ?? (state.familyKey === 'bar' ? 'y' : 'z'),
  };
  const prevOps = state.csgOps.map((o) => ({ ...o }));
  const nextOps = [...prevOps, op];
  history.record(`CSG ${op.op} ${op.shape}`,
    () => { state.csgOps = nextOps.map((o) => ({ ...o })); afterGeomChange(); },
    () => { state.csgOps = prevOps.map((o) => ({ ...o })); afterGeomChange(); });
  state.csgOps = nextOps;
  afterGeomChange();
  strike({ playLive: true });
  app.status.set(`CSG ${op.op} (${op.shape}) applied — modal pitches shifted; run Solve Tuning to compensate!`);
  return stage.getMesh();
}

function clearCsg() {
  if (state.csgOps.length === 0) return;
  const prevOps = state.csgOps.map((o) => ({ ...o }));
  history.record('Clear CSG cuts',
    () => { state.csgOps = []; afterGeomChange(); },
    () => { state.csgOps = prevOps.map((o) => ({ ...o })); afterGeomChange(); });
  state.csgOps = [];
  afterGeomChange();
}

function undo() { if (history.undo()) app.status.set('Undid edit'); }
function redo() { if (history.redo()) app.status.set('Redid edit'); }

function exportInstrumentSTL(path) { return exportMeshFile(stage.getMesh(), path, 'stl'); }
function exportBafflesSTL(path) { return exportMeshFile(buildCombinedBafflesMesh(chamberKernel.getVanePoses()), path, 'stl'); }
function exportWav(path) { return audio.exportLastWav(path); }
function exportSpectrogram(path) { return audio.exportComparisonSpectrogram(path); }

function runProofs() {
  state.proofs = {
    modal: modalKernel.runFormalProofs(),
    chamber: chamberKernel.runChamberProofs(),
  };
  renderProofsDom(state);
  return state.proofs;
}

// --- Render Telemetry & GPU Field ----------------------------------------------

function renderAllUI() {
  renderHeaderAndTelemetry(state, { modalKernel, chamberKernel, audio });

  spectrumRack.draw({
    targetHz: state.targetHz,
    modalHz: state.modalHz,
    modeWeights: state.modeWeights,
    modeGains: state.modeGains,
    ear: audio.lastEar,
    soloMode: state.soloMode,
    familyKey: state.familyKey,
  });

  waveScope.draw({
    clip: audio.lastClip,
    ear: audio.lastEar,
    tuningHistory: state.tuningHistory,
    chamberHistory: state.chamberHistory,
  });

  fieldHud.draw({
    fieldMode: state.fieldMode,
    quietZone: state.quietZone,
    focusZone: state.focusZone,
    listenerPos: state.listenerPos,
    zoneStats: state.zoneStats,
    hoverPx: state.hoverPx,
  });
  consort.updatePadLabels(state.modalHz[0]);
  renderProbeDom(state);
}

function renderFieldFrame() {
  if (!kernelCtx) return;
  const w = Math.max(96, Math.min(384, Math.round((fieldCanvas.clientWidth || 320) * 0.75)));
  const h = Math.max(96, Math.min(384, Math.round((fieldCanvas.clientHeight || 280) * 0.75)));
  if (fieldCanvas.width !== w || fieldCanvas.height !== h) {
    fieldCanvas.width = w;
    fieldCanvas.height = h;
  }
  if (state.fieldMode === 'chladni') {
    modalKernel.renderChladniToCanvas(kernelCtx, w, h, state.liveModeAmps, familyId(), state.soloMode, state.phase);
  } else {
    chamberKernel.renderWaveToCanvas(kernelCtx, w, h, state.modalHz[0], state.phase * 2.2, true);
  }
}

// --- Frame Loop ----------------------------------------------------------------

const fps = fpsMeter();
let uiThrottle = 0;

frameLoop((dt) => {
  const safeDt = Math.min(dt, 0.05);
  state.phase += safeDt * 3.8;

  // Step active autodiff solvers at 60 fps!
  if (state.solvingTuning || state.solvingBaffles) {
    const mat = currentMatProps();
    if (state.solvingTuning) {
      let last = null;
      for (let s = 0; s < 5; s++) {
        last = modalKernel.stepInverseTuning(state.targetHz, state.modeWeights, mat, state.stationMassMul, familyId(), 1.0);
      }
      state.modalHz.set(last.hz);
      state.modalT60.set(last.t60);
      state.rmsCents = last.rmsCents;
      state.tuningHistory.push(last.rmsCents);
      syncKnobSliders();
      rebuildResonatorGeometry(false);
    }
    if (state.solvingBaffles) {
      let last = null;
      for (let s = 0; s < 4; s++) {
        last = chamberKernel.stepInverseBaffles(state.quietZone, state.focusZone, state.modalHz[0], 0.055);
      }
      state.zoneStats = last;
      state.chamberHistory.push(last.contrastDb);
      stage.syncVaneNodes();
    }
    state.solveTicksLeft--;
    if (state.solveTicksLeft <= 0) {
      state.solvingTuning = false;
      state.solvingBaffles = false;
      updateSolveButtons();
      strike({ playLive: true });
      app.status.set(
        `Autodiff converged: ${state.rmsCents.toFixed(1)}¢ RMS · Room Δ=${state.zoneStats.contrastDb.toFixed(1)} dB (0 recompiles)`,
        'ok'
      );
    }
    renderAllUI();
  }

  // Animate strike ripple, surface contact bead & standing-wave Chladni glow
  if (state.strikeFlash > 0.01) {
    state.strikeFlash = Math.max(0, state.strikeFlash - safeDt * 1.45);
    const sc = 1.0 + (1.0 - state.strikeFlash) * 3.2;
    strikeRingNode.scale = [sc, sc, sc];
    strikeRingNode.visible = state.strikeFlash > 0.06;
    if (contactMarkerNode.visible) {
      const cs = 0.5 + 0.9 * state.strikeFlash;
      contactMarkerNode.scale = [cs, cs, cs];
      if (state.strikeFlash <= 0.08 && !bowingActive) contactMarkerNode.visible = false;
    }
    rebuildResonatorGeometry(true);
  } else if (bowingActive) {
    rebuildResonatorGeometry(true);
  }

  // Advance playable Consort keyboard LEDs & Melody phrase player
  consort.step(safeDt);

  // Step GPU Resonant Rain when active
  if (audio.rainActive) {
    audio.stepRain(safeDt, modalKernel.values.RAD_BASE * SCALE_VIS, modalKernel.values.SCALE_LEN * SCALE_VIS * 0.5, state.materialKey);
  }

  renderFieldFrame();
  fieldHud.draw({
    fieldMode: state.fieldMode,
    quietZone: state.quietZone,
    focusZone: state.focusZone,
    listenerPos: state.listenerPos,
    zoneStats: state.zoneStats,
    hoverPx: state.hoverPx,
  });

  uiThrottle++;
  if (uiThrottle % 10 === 0) {
    const f = fps.tick();
    const m = stage.getMesh();
    const vc = m ? m.vertexCount : 0;
    const tc = m ? m.triangleCount : 0;
    $('#stats-right').textContent = `${vc.toLocaleString()} verts · ${tc.toLocaleString()} tris · ${f.toFixed(0)} fps`;
  }
});

// --- Initial Startup -----------------------------------------------------------

syncF0Controls();
applyChordPreset(state.chordKey);
syncKnobSliders();
stage.syncStandVisibility(state.familyKey);
stage.syncVaneNodes();
stage.syncZoneNodes(state, audio);
evaluateAllPhysics();
// Boot freshly tuned so the very first click, key press, or Spacebar strike sounds pure & musical!
solveTuningSync(140, 1.0);
refreshDefaultProbe();
runProofs();
renderFieldFrame();
renderAllUI();

export const studio = {
  state,
  scene,
  vp,
  modalKernel,
  chamberKernel,
  audio,
  history,
  consort,
  getMesh: () => stage.getMesh(),
  setFamily,
  setMaterial,
  setChord,
  setF0,
  setTool,
  setHeatmapMode,
  setCameraPreset,
  setFieldMode,
  setSoloMode,
  refreshDefaultProbe,
  setStrikeAxis: (ax) => { state.strikeAxis = String(ax); segAxis.value = String(ax); },
  strike,
  playConsortNote,
  selectMission: (id) => consort.selectMission(id),
  startSolve,
  solveTuningSync,
  solveBafflesSync,
  carveCsg,
  clearCsg,
  undo,
  redo,
  exportInstrumentSTL,
  exportBafflesSTL,
  exportWav,
  exportSpectrogram,
  runProofs,
  renderFieldFrame,
  renderAllUI,
};
globalThis.__luthiery = studio;
