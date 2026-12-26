// Instrument Maker: shape a bell, bar, plate or bowl, have it reshaped until it
// rings the note wanted, and play it. The shapes' notes come from a model of
// how each vibrates (kernels/modal_physics.js), whose gradient tunes it; the
// room's panels are turned the same way (kernels/wave_chamber.js).

import { boot } from "/lib/kit/app.js";
import { $, h } from "/lib/kit/dom.js";
import { segmented, frameLoop } from "/lib/kit/ui.js";
import { menu } from "/lib/kit/float.js";
import { History } from "/lib/kit/history.js";
import { pickSaveFile, baseName } from "/lib/kit/ml.js";

import {
  MODAL_KNOB_META, FAMILIES, MATERIALS,
  FAMILY_DEFAULTS, CHORD_PRESETS, createModalKernel,
} from "/app/kernels/modal_physics.js";
import { createWaveChamberKernel } from "/app/kernels/wave_chamber.js";
import {
  computeStationMassProfile, computeStrikeModeGains, worldPointToUV,
  buildCombinedBafflesMesh, exportMeshFile,
} from "/app/geometry/resonator_mesh.js";
import { createLuthieryAudio } from "/app/audio/luthiery_audio.js";
import { createOvertones, createRoomMap } from "/app/ui/canvases.js";
import { createStageScene } from "/app/ui/stage_scene.js";
import { createKeyboard, KEY_TO_SEMI } from "/app/ui/keyboard.js";
import { CHARACTERS, INSTRUMENTS, MATERIAL_NAMES, SHAPES, centsOff, hzOf, midiOf, noteName, tuning } from "/app/ui/words.js";

const SCALE_VIS = 2.6;
const TUNING_FRAMES = 36;

const app = boot({ status: '#status', menu: false });

const modalKernel = createModalKernel();
const chamberKernel = createWaveChamberKernel();
const stage = createStageScene({ modalKernel, chamberKernel, scaleVis: SCALE_VIS });
const { vp, scene, strikeRingNode, contactMarkerNode } = stage;
const audio = createLuthieryAudio(scene);

const state = {
  familyKey: 'bell',
  materialKey: 'bell_bronze',
  chordKey: 'bianzhong_dual',    // '' once an overtone was dragged elsewhere
  view: 'instrument',            // or 'room'
  heatmapMode: 'blend',          // coloured by how much each part moves; 'pbr' is the material alone
  strikeAxis: '0',               // the bell's front, or '45', its side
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
  cutting: false,                // the cutter is shown
  quietZone: { x: -2.1, z: 2.2, r: 0.65 },
  focusZone: { x: 1.85, z: 2.05, r: 0.65 },
  listenerPos: [1.85, 0.58, 2.05],
  zoneStats: null,
  rmsCents: 0,
  solving: null,                 // { kind: 'tuning' | 'baffles', left, before }
  phase: 0,
  strikeFlash: 0,
};

const familyId = () => FAMILIES[state.familyKey].id;
const matProps = () => {
  const m = MATERIALS[state.materialKey];
  return new Float32Array([m.cL, m.nu, m.eta, m.density]);
};

// --- What it rings -------------------------------------------------------------

function applyChordPreset(key) {
  const preset = CHORD_PRESETS[key];
  state.chordKey = key;
  for (let k = 0; k < 8; k++) {
    state.targetHz[k] = Math.max(40, Math.min(9000, state.f0 * preset.ratios[k]));
    state.modeWeights[k] = preset.weights[k];
  }
}

function computeRmsCents() {
  let sum = 0, weights = 0;
  for (let k = 0; k < 8; k++) {
    const w = state.modeWeights[k], c = centsOff(state.modalHz[k], state.targetHz[k]);
    sum += w * c * c;
    weights += w;
  }
  state.rmsCents = Math.sqrt(sum / Math.max(weights, 1e-6));
}

const measureRoom = () => { state.zoneStats = chamberKernel.measureZones(state.quietZone, state.focusZone, state.modalHz[0]); };

function evaluateAllPhysics() {
  state.stationMassMul = computeStationMassProfile(state.csgOps, familyId(), modalKernel.values, SCALE_VIS);
  const res = modalKernel.evaluateModes(familyId(), matProps(), state.stationMassMul);
  state.modalHz.set(res.hz);
  state.modalT60.set(res.t60);
  computeRmsCents();
  measureRoom();
}

const rebuild = (colorsOnly) => stage.rebuildResonatorGeometry(state, familyId(), colorsOnly);

function shapeChanged() {
  evaluateAllPhysics();
  rebuild(false);
  stage.syncStandVisibility(state.familyKey);
  stage.syncCsgPreview(state);
  renderAllUI();
}

// --- An instrument as it is, to go back to and to keep -------------------------

const history = new History({ limit: 60, onChange: () => showUndo() });
function showUndo() {
  $('#btn-undo').disabled = !history.canUndo();
  $('#btn-redo').disabled = !history.canRedo();
}

const snapshot = () => ({
  material: state.materialKey, chord: state.chordKey, f0: state.f0, target: Array.from(state.targetHz), weights: Array.from(state.modeWeights),
  knobs: { ...modalKernel.values }, cuts: state.csgOps.map((o) => ({ ...o })),
});

function restore(s) {
  state.solving = null;
  state.materialKey = s.material;
  audio.setMaterial(s.material);
  state.chordKey = s.chord;
  state.f0 = s.f0;
  state.targetHz.set(s.target);
  state.modeWeights.set(s.weights);
  state.csgOps = s.cuts.map((o) => ({ ...o }));
  modalKernel.applyKnobs({ ...s.knobs });
  shapeChanged();
}

/** What was changed since `before` can be undone, and is kept for the next time. */
function record(label, before) {
  const after = snapshot();
  if (JSON.stringify(after) === JSON.stringify(before)) return;
  history.record(label, () => restore(after), () => restore(before));
  keep();
}
function change(label, fn) {
  const before = snapshot();
  fn();
  record(label, before);
}

const KEPT = 'instruments';
const kept = (() => { try { return JSON.parse(localStorage.getItem(KEPT)) || {}; } catch (_) { return {}; } })();
function keep() {
  kept[state.familyKey] = snapshot();
  localStorage.setItem(KEPT, JSON.stringify(kept));
}

// --- The pictures --------------------------------------------------------------

const fieldCanvas = $('#field-canvas');
const kernelCtx = bro.kernel.gpu ? fieldCanvas.getContext('kernel') : null;

const overtones = createOvertones($('#spectrum-canvas'), {
  onDrag(k, hz) {
    state.targetHz[k] = Math.max(75, Math.min(4800, hz));
    state.chordKey = '';
    if (k === 0) state.f0 = state.targetHz[0];
    computeRmsCents();
    renderAllUI();
  },
  onAlone(k) {
    setSoloMode(k);
    strike();
  },
});

const roomMap = createRoomMap($('#field-hud'), (which, x, z) => {
  if (which === 'you') {
    state.listenerPos[0] = x;
    state.listenerPos[2] = z;
  } else Object.assign(which === 'quiet' ? state.quietZone : state.focusZone, { x, z });
  stage.syncZoneNodes(state, audio);
  measureRoom();
  renderAllUI();
});

function renderFieldFrame() {
  if (!kernelCtx || state.view !== 'room') return;
  const size = (px) => Math.max(96, Math.min(384, Math.round((px || 320) * 0.75)));
  const w = size(fieldCanvas.clientWidth), high = size(fieldCanvas.clientHeight);
  if (fieldCanvas.width !== w || fieldCanvas.height !== high) {
    fieldCanvas.width = w;
    fieldCanvas.height = high;
  }
  chamberKernel.renderWaveToCanvas(kernelCtx, w, high, state.modalHz[0], state.phase * 2.2, true);
}

// --- The controls --------------------------------------------------------------

const segFamily = segmented('#seg-family', INSTRUMENTS, { value: state.familyKey, small: false, onChange: (v) => openFamily(v) });
const segView = segmented('#seg-view', { instrument: 'Instrument', room: 'Room' }, { value: state.view, small: false, onChange: (v) => setView(v) });
segmented('#seg-axis', { 0: 'Front', 45: 'Side' }, { value: state.strikeAxis, onChange: (v) => { state.strikeAxis = v; strike(); } });

const option = ([value, label]) => h('option', { value }, label);
$('#sel-material').append(...Object.entries(MATERIAL_NAMES).map(option));

/** A slider whose whole drag is one step to undo. */
function slider(input, label, moved, done) {
  let before = null;
  input.addEventListener('input', () => {
    before = before || snapshot();
    moved(parseFloat(input.value));
  });
  input.addEventListener('change', () => {
    const from = before;
    before = null;
    if (from) done ? done(from) : record(label, from);
  });
}

let sliders = {};
/** The sliders of this instrument's shape, called what they are on it. */
function showSliders() {
  sliders = {};
  const { first, more } = SHAPES[state.familyKey];
  for (const [box, names] of [['#knobs', first], ['#knobs-more', more]]) {
    $(box).textContent = '';
    for (const [name, label] of Object.entries(names)) {
      const { min, max, step } = MODAL_KNOB_META[name];
      const input = h('input', { type: 'range', min, max, step }), value = h('span.k-val');
      slider(input, label, (v) => { modalKernel.applyKnobs({ [name]: v }); shapeChanged(); });
      sliders[name] = { input, value };
      $(box).appendChild(h('label.k-field', {}, h('span', {}, label), input, value));
    }
  }
}

function sizeText(name, v) {
  const { unit, min, max } = MODAL_KNOB_META[name];
  if (unit === 'm') return v < 0.05 ? `${(v * 1000).toFixed(1)} mm` : `${(v * 100).toFixed(1)} cm`;
  return `${Math.round((min < 0 ? v / Math.max(-min, max) : (v - min) / (max - min)) * 100)}%`;
}

slider($('#note'), 'Note', (midi) => {
  state.f0 = hzOf(midi);
  applyChordPreset(state.chordKey || FAMILY_DEFAULTS[state.familyKey].chord);
  computeRmsCents();
  renderAllUI();
}, (before) => startSolve('tuning', before));
$('#sel-chord').addEventListener('change', (e) => {
  const before = snapshot();
  setChord(e.target.value);
  startSolve('tuning', before);
});
$('#sel-material').addEventListener('change', (e) => change('Material', () => setMaterial(e.target.value)));
$('#hardness').addEventListener('input', (e) => { state.hardness = parseFloat(e.target.value); showMallet(); });
$('#hardness').addEventListener('change', () => strike());
const showMallet = () => { $('#hardness-val').textContent = state.hardness < 0.4 ? 'Soft' : state.hardness < 0.7 ? 'Medium' : 'Hard'; };

$('#btn-strike').addEventListener('click', () => strike());
$('#btn-tune').addEventListener('click', () => startSolve('tuning'));
$('#btn-aim').addEventListener('click', () => startSolve('baffles'));
$('#btn-undo').addEventListener('click', undo);
$('#btn-redo').addEventListener('click', redo);
$('#btn-solo-clear').addEventListener('click', () => { setSoloMode(-1); strike(); });
$('#btn-blank').addEventListener('click', () => change('Blank', () => {
  state.csgOps = [];
  modalKernel.applyKnobs({ ...FAMILY_DEFAULTS[state.familyKey].knobs });
  shapeChanged();
  strike();
}));
$('#btn-rain').addEventListener('click', () => setRain(!audio.rainActive));
$('#btn-pattern').addEventListener('click', () => setHeatmapMode(state.heatmapMode === 'pbr' ? 'blend' : 'pbr'));

$('#cutting').addEventListener('toggle', () => { state.cutting = $('#cutting').open; stage.syncCsgPreview(state); });
$('#sel-cut-shape').addEventListener('change', (e) => { state.csgSpec.shape = e.target.value; stage.syncCsgPreview(state); });
$('#cut-size').addEventListener('input', (e) => { state.csgSpec.radius = parseFloat(e.target.value); stage.syncCsgPreview(state); });
$('#cut-where').addEventListener('input', (e) => { state.csgSpec.pos = parseFloat(e.target.value); stage.syncCsgPreview(state); });
$('#btn-cut').addEventListener('click', () => carveCsg());
$('#btn-uncut').addEventListener('click', () => clearCsg());

$('#btn-save').addEventListener('click', () => {
  const name = INSTRUMENTS[state.familyKey];
  const save = (kind, file, write) => {
    const path = pickSaveFile(kind, file);
    if (!path) return;
    if (write(path.replace(/\\/g, '/'))) app.status.ok(`Saved ${baseName(path)}`);
    else app.status.error(`${baseName(path)} could not be written`);
  };
  menu($('#btn-save'), [
    { title: 'Its shape, for 3D printing (.stl)', run: () => save('3D shape|stl', `${name}.stl`, exportInstrumentSTL) },
    { title: 'Its sound (.wav)', run: () => save('Sound|wav', `${name}.wav`, exportWav) },
    { title: "The room's panels (.stl)", run: () => save('3D shape|stl', 'Room panels.stl', exportBafflesSTL) },
  ]);
});

// --- Struck and bowed where it is clicked --------------------------------------

let bowing = false;
const stage3d = $('#stage3d');
stage3d.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const r = stage3d.getBoundingClientRect();
  const hit = stage.pickResonator(e.clientX - r.left, e.clientY - r.top);
  if (!hit) return;
  const [u, v] = worldPointToUV(hit.at, familyId(), modalKernel.values, SCALE_VIS);
  if (!e.shiftKey) return strike({ u, v, point: hit.point });
  bowing = true;
  const gains = computeStrikeModeGains(u, v, familyId(), state.soloMode, 0.35);
  state.modeGains.set(gains);
  state.liveModeAmps.set(gains);
  contactMarkerNode.position = hit.point;
  contactMarkerNode.visible = true;
  audio.startBow({ hz: state.modalHz, t60: state.modalT60, gains, point: hit.point, speed: 0.65 });
  renderAllUI();
});
window.addEventListener('pointerup', () => {
  if (!bowing) return;
  bowing = false;
  contactMarkerNode.visible = false;
  audio.stopBow();
});

document.addEventListener('keydown', (e) => {
  const el = e.target, k = (e.key || '').toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (k === 'y') { e.preventDefault(); redo(); }
    return;
  }
  if (e.altKey || el?.tagName === 'SELECT' || (el?.tagName === 'INPUT' && el.type !== 'range')) return;
  if (e.code === 'Space') {
    e.preventDefault();         // not a click on the button used last
    if (!e.repeat) strike();
  } else if (k in KEY_TO_SEMI) { if (!e.repeat) keyboard.press(KEY_TO_SEMI[k]); }
  else if (k === 'i') startSolve('tuning');
  else if (k === 'b' && state.view === 'room') startSolve('baffles');
});

// --- What can be done with it --------------------------------------------------

function showFamily(key) {
  state.familyKey = key;
  segFamily.value = key;
  $('#seg-axis').hidden = key !== 'bell';
  $('#sel-chord').replaceChildren(...Object.entries(CHARACTERS[key]).map(option), h('option', { value: '', hidden: true }, 'Your own'));
  showSliders();
  keyboard.suit(key);
  history.clear();
  showUndo();
}

/** The plain blank of one, nothing kept. */
function setFamily(key) {
  const def = FAMILY_DEFAULTS[key];
  showFamily(key);
  state.solving = null;
  state.materialKey = def.material;
  audio.setMaterial(def.material);
  state.f0 = def.f0;
  state.csgOps = [];
  modalKernel.applyKnobs({ ...def.knobs });
  applyChordPreset(def.chord);
  shapeChanged();
  strike();
}

/** The one left here before, or a new one, tuned. */
function openFamily(key) {
  keep();
  setSoloMode(-1);
  app.status.set('');
  if (kept[key]) {
    showFamily(key);
    restore(kept[key]);
  } else {
    setFamily(key);
    solveTuningSync(140);
  }
  strike();
}

function setMaterial(key) {
  state.materialKey = key;
  audio.setMaterial(key);
  evaluateAllPhysics();
  rebuild(true);
  strike();
}

function setChord(key) {
  applyChordPreset(key);
  computeRmsCents();
  renderAllUI();
}

function setF0(hz) {
  state.f0 = Math.max(110, Math.min(660, hz));
  setChord(state.chordKey || FAMILY_DEFAULTS[state.familyKey].chord);
}

function setHeatmapMode(mode) {
  state.heatmapMode = mode;
  $('#btn-pattern').classList.toggle('active', mode !== 'pbr');
  rebuild(true);
}

function setRain(on) {
  audio.setRainActive(on, state.materialKey);
  $('#btn-rain').classList.toggle('active', audio.rainActive);
}

function setView(view) {
  state.view = view;
  segView.value = view;
  const room = view === 'room';
  $('#map').hidden = $('#room-side').hidden = !room;
  $('#shape-side').hidden = $('#sound-side').hidden = $('#overtones').hidden = room;
  $('#help').textContent = room ? 'drag Loud, Quiet and You on the map' : 'click it to strike · Shift-drag bows · right-drag turns it';
  stage.showRoom(room);
  stage.setCameraPreset(room ? 'chamber' : 'bench');
  renderFieldFrame();
  renderAllUI();
}

function setSoloMode(k) {
  state.soloMode = k;
  $('#btn-solo-clear').hidden = k < 0;
  rebuild(true);
  renderAllUI();
}

function struckAt(side) {
  return [state.familyKey === 'bar' ? 0.5 : state.familyKey === 'bell' ? 0.12 : 0.86, side === '45' ? 0.125 : 0];
}

function flash(u, v, strength, point) {
  const gains = computeStrikeModeGains(u, v, familyId(), state.soloMode, state.hardness);
  state.modeGains.set(gains);
  state.liveModeAmps.set(gains);
  state.strikeFlash = strength;
  strikeRingNode.scale = [1, 1, 1];
  strikeRingNode.visible = true;
  contactMarkerNode.visible = !!point;
  if (point) contactMarkerNode.position = point;
  return gains;
}

function strike({ u, v, point, playLive = true } = {}) {
  const [du, dv] = struckAt(state.strikeAxis);
  const gains = flash(u ?? du, v ?? dv, 1, point);
  const res = audio.strike({
    hz: state.modalHz, t60: state.modalT60, gains, point: point || [0, 0.58, 0.35],
    hardness: state.hardness, velocity: 0.85, playLive,
  });
  rebuild(true);
  renderAllUI();
  if (state.view === 'instrument') app.status.set(`Rang ${noteName(state.modalHz[gains.indexOf(Math.max(...gains))])}`);
  return res;
}

function playConsortNote(semitone = 0, velocity = 0.82, side = null, { playLive = true, measure = false } = {}) {
  const gains = flash(...struckAt(side || state.strikeAxis), 0.78, null);
  return audio.playConsortNote({
    hz: state.modalHz, t60: state.modalT60, gains, pitchScale: Math.pow(2, semitone / 12),
    point: [0, 0.58, 0.25], hardness: state.hardness, velocity, playLive, measure,
  });
}

const keyboard = createKeyboard((semi, vel, side) => playConsortNote(semi, vel, side));

/** Shows it being reshaped, or the room's panels turning, a few steps a frame. */
function startSolve(kind, before = snapshot()) {
  (kind === 'tuning' ? modalKernel : chamberKernel).resetAdam();
  state.solving = { kind, before, left: TUNING_FRAMES };
  if (kind === 'tuning') audio.snapshotBeforeSolve();
  renderAllUI();
}

function solveStep() {
  const { kind, before } = state.solving;
  if (kind === 'tuning') {
    for (let s = 0; s < 5; s++) tuneStep();
    if (state.solving.left === 1) settleNote();
    rebuild(false);
    stage.syncStandVisibility(state.familyKey);
  } else {
    for (let s = 0; s < 4; s++) state.zoneStats = chamberKernel.stepInverseBaffles(state.quietZone, state.focusZone, state.modalHz[0], 0.055);
    stage.syncVaneNodes();
  }
  if (--state.solving.left <= 0) {
    state.solving = null;
    if (kind === 'tuning') record('Tune', before);
    strike();
  } else renderAllUI();
}

function tuneStep(rate = 1.0) {
  const last = modalKernel.stepInverseTuning(state.targetHz, state.modeWeights, matProps(), state.stationMassMul, familyId(), rate);
  state.modalHz.set(last.hz);
  state.modalT60.set(last.t60);
  state.rmsCents = last.rmsCents;
  return last;
}

/** Its note comes before its overtones, which may not all be had. */
function settleNote() {
  const res = modalKernel.sizeToNote(state.targetHz[0], matProps(), state.stationMassMul, familyId());
  state.modalHz.set(res.hz);
  state.modalT60.set(res.t60);
  computeRmsCents();
  measureRoom();
}

function solveTuningSync(steps = 150, rate = 1.0) {
  audio.snapshotBeforeSolve();
  modalKernel.resetAdam();
  let last = null;
  for (let i = 0; i < steps; i++) last = tuneStep(rate);
  settleNote();
  last = { ...last, rmsCents: state.rmsCents };
  rebuild(false);
  stage.syncStandVisibility(state.familyKey);
  strike({ playLive: false });
  return last;
}

function solveBafflesSync(steps = 100, rate = 0.055) {
  chamberKernel.resetAdam();
  for (let i = 0; i < steps; i++) state.zoneStats = chamberKernel.stepInverseBaffles(state.quietZone, state.focusZone, state.modalHz[0], rate);
  stage.syncVaneNodes();
  renderAllUI();
  return state.zoneStats;
}

function carveCsg(spec = state.csgSpec) {
  const along = (spec.pos ?? 0) * modalKernel.values.SCALE_LEN * SCALE_VIS, bar = state.familyKey === 'bar';
  const op = {
    shape: spec.shape, op: spec.op, radius: spec.radius, length: 0.95,
    x: bar ? along : 0, y: bar ? 0.58 : 0.58 + along, z: 0, axis: bar ? 'y' : 'z',
  };
  change('Cut', () => {
    state.csgOps = [...state.csgOps, op];
    shapeChanged();
    strike();
  });
  return stage.getMesh();
}

function clearCsg() {
  change('Fill the holes', () => {
    state.csgOps = [];
    shapeChanged();
    strike();
  });
}

function undo() { if (history.undo()) keep(); }
function redo() { if (history.redo()) keep(); }

const exportInstrumentSTL = (path) => exportMeshFile(stage.getMesh(), path, 'stl');
const exportBafflesSTL = (path) => exportMeshFile(buildCombinedBafflesMesh(chamberKernel.getVanePoses()), path, 'stl');
const exportWav = (path) => audio.exportLastWav(path);

/** The kernels' own proofs, for the tests. */
const runProofs = () => ({ modal: modalKernel.runFormalProofs(), chamber: chamberKernel.runChamberProofs() });

// --- Shown ---------------------------------------------------------------------

function renderAllUI() {
  const cents = centsOff(state.modalHz[0], state.targetHz[0]), how = tuning(cents, state.rmsCents);
  const tuningNow = state.solving?.kind === 'tuning';
  $('#rings').textContent = noteName(state.modalHz[0]);
  $('#tuned').textContent = tuningNow ? 'Tuning…' : how.says;
  $('#tuned').className = tuningNow ? 'dim' : how.kind;
  $('#btn-tune').disabled = tuningNow;
  $('#btn-aim').disabled = state.solving?.kind === 'baffles';
  $('#btn-uncut').disabled = !state.csgOps.length;

  for (const [name, { input, value }] of Object.entries(sliders)) {
    const v = modalKernel.values[name];
    if (document.activeElement !== input || tuningNow) input.value = String(v);
    value.textContent = sizeText(name, v);
  }
  $('#sel-material').value = state.materialKey;
  $('#sel-chord').value = state.chordKey;
  $('#note').value = String(Math.round(midiOf(state.f0)));
  $('#note-val').textContent = noteName(state.f0);
  keyboard.name(state.modalHz[0]);

  const rows = [
    ['Rings at', `${state.modalHz[0].toFixed(1)} Hz`],
    ['Wanted', `${state.targetHz[0].toFixed(1)} Hz`],
    ['Off by', `${Math.abs(cents).toFixed(0)} cents`],
    ['Overtones off by', `${state.rmsCents.toFixed(0)} cents`],
    ['Rings for', `${(audio.lastEar?.t60 || state.modalT60[0]).toFixed(1)} s`],
  ];
  $('#details').className = 'k-kv';
  $('#details').replaceChildren(...rows.map(([k, v]) => h('div', {}, h('span', {}, k), h('b', {}, v))));

  if (state.view === 'room') {
    const { contrastDb } = state.zoneStats;
    $('#room-db').textContent = `${contrastDb < 0 ? '−' : ''}${Math.abs(contrastDb).toFixed(0)} dB`;
    roomMap.draw([
      { id: 'quiet', name: 'Quiet', color: '#818cf8', ...state.quietZone },
      { id: 'loud', name: 'Loud', color: '#f2b84b', ...state.focusZone },
      { id: 'you', name: 'You', color: '#38bdf8', x: state.listenerPos[0], z: state.listenerPos[2] },
    ]);
  } else {
    overtones.draw({ targetHz: state.targetHz, modalHz: state.modalHz, modeWeights: state.modeWeights, modeGains: state.modeGains, solo: state.soloMode });
  }
}

window.addEventListener('resize', () => renderAllUI());

frameLoop((dt) => {
  dt = Math.min(dt, 0.05);
  state.phase += dt * 3.8;
  if (state.solving) solveStep();

  // The ring on the floor widens and the colours swing as it rings.
  if (state.strikeFlash > 0.01) {
    state.strikeFlash = Math.max(0, state.strikeFlash - dt * 1.45);
    const s = 1 + (1 - state.strikeFlash) * 3.2;
    strikeRingNode.scale = [s, s, s];
    strikeRingNode.visible = state.strikeFlash > 0.06;
    if (contactMarkerNode.visible) {
      const c = 0.5 + 0.9 * state.strikeFlash;
      contactMarkerNode.scale = [c, c, c];
      if (state.strikeFlash <= 0.08 && !bowing) contactMarkerNode.visible = false;
    }
    if (state.heatmapMode !== 'pbr') rebuild(true);
  } else if (bowing) rebuild(true);

  keyboard.step(dt);
  if (audio.rainActive) audio.stepRain(dt, modalKernel.values.RAD_BASE * SCALE_VIS, modalKernel.values.SCALE_LEN * SCALE_VIS * 0.5, state.materialKey);
  renderFieldFrame();
});

// --- Begin ---------------------------------------------------------------------

stage.syncVaneNodes();
stage.syncZoneNodes(state, audio);
showMallet();
showFamily(state.familyKey);
if (kept.bell) restore(kept.bell);
else {
  applyChordPreset(state.chordKey);
  evaluateAllPhysics();
  solveTuningSync(140);
}
setView('instrument');
app.status.set('');

export const studio = {
  state, scene, vp, modalKernel, chamberKernel, audio, history, keyboard,
  getMesh: () => stage.getMesh(),
  setFamily, openFamily, setMaterial, setChord, setF0, setView, setSoloMode, setHeatmapMode,
  strike, playConsortNote, startSolve, solveTuningSync, solveBafflesSync,
  carveCsg, clearCsg, undo, redo,
  exportInstrumentSTL, exportBafflesSTL, exportWav, runProofs,
};
