// audio/luthiery_audio.js — Clean, headroom-calibrated brass-JIT SynthGraph
// modal strike & silky rim-bowing voices, bro.audio 3D world acoustics
// (BVH occlusion, Kurze-Anderson diffraction, early reflections, HRTF),
// polyphonic consort playback, GPU Resonant Rain, and bro.ear verification.

import { MATERIALS } from "/app/kernels/modal_physics.js";
import { RAIN_BK } from "/app/kernels/wave_chamber.js";
import { saveWav } from "/lib/kit/audio.js";

function buildStrikeGraphDesc() {
  const modes = [];
  for (let i = 0; i < 8; i++) {
    modes.push({ ratio: i + 1, decay: 1.8 / (1 + 0.35 * i), gain: 0.22 / (1 + 0.5 * i) });
  }
  return {
    duration: 2.2,
    layers: {
      // Soft physical felt/wood mallet contact thud (low-passed, zero harsh hiss)
      attack: {
        gain: 0.055,
        nodes: {
          an: { type: 'noise', color: 'pink' },
          asw: { type: 'sweep', from: 760, to: 210, time: 0.011, curve: 'exp' },
          af: { type: 'filter', mode: 'bandpass', input: 'an', cutoff: 'asw', q: 1.15, gain: 'ae' },
          ae: { type: 'env', attack: 0.0008, decay: 0.0085, sustain: 0, release: 0.006 },
        },
        output: 'af',
      },
      // Pure single-impulse physical mallet pulse into 8-mode two-pole resonator bank
      // (zero overdrive shaper so eigenmodes ring cleanly with zero clipping!)
      body: {
        gain: 0.72,
        nodes: {
          imp: { type: 'impulses', shape: 'impulse', rate: 0 },
          mf1: { type: 'filter', mode: 'lowpass', input: 'imp', cutoff: 1750, q: 0.65 },
          mf2: { type: 'filter', mode: 'lowpass', input: 'mf1', cutoff: 2600, q: 0.65 },
          res: { type: 'resonator', input: 'mf2', freq: 293.66, modes },
        },
        output: 'res',
      },
    },
  };
}

function buildBowGraphDesc() {
  const modes = [];
  for (let i = 0; i < 8; i++) {
    modes.push({ ratio: i + 1, decay: 1.6 / (1 + 0.35 * i), gain: 0.16 / (1 + 0.55 * i) });
  }
  return {
    duration: 2.4,
    layers: {
      bow: {
        gain: 0.24,
        nodes: {
          rn: { type: 'noise', color: 'pink' },
          imp: { type: 'impulses', shape: 'hann', rate: 95, jitter: 0.5, length: 0.0085, ampJitter: 0.3 },
          ex: { type: 'mul', a: 'rn', b: 'imp', gain: 'benv' },
          benv: { type: 'env', attack: 0.26, decay: 0.16, sustain: 0.85, release: 0.55 },
          bp: { type: 'filter', mode: 'bandpass', input: 'ex', cutoff: 420, q: 1.8 },
          res: { type: 'resonator', input: 'bp', freq: 293.66, modes },
        },
        output: 'res',
      },
    },
  };
}

export function createLuthieryAudio(scene) {
  let ctx = null;
  try {
    ctx = new AudioContext();
  } catch (e) {
    ctx = null;
  }

  // Register bespoke physical materials on bro.audio (used for 3D scene acoustics & GPU rain)
  if (bro.audio) {
    bro.audio.registerMaterial('luthiery_bronze', {
      base: 'steel', archetype: 'modal', hardness: 0.72, density: 8800,
      baseFreqHz: 294, damping: 0.16, modalWeight: 0.90, transientWeight: 0.22,
    });
    bro.audio.registerMaterial('luthiery_rosewood', {
      base: 'wood', archetype: 'modal', hardness: 0.52, density: 880,
      baseFreqHz: 220, damping: 0.36, modalWeight: 0.88, transientWeight: 0.30,
    });
    bro.audio.registerMaterial('luthiery_quartz', {
      base: 'glass', archetype: 'modal', hardness: 0.84, density: 2200,
      baseFreqHz: 392, damping: 0.09, modalWeight: 0.95, transientWeight: 0.18,
    });
    bro.audio.registerMaterial('luthiery_steel', {
      base: 'steel', archetype: 'modal', hardness: 0.80, density: 7850,
      baseFreqHz: 262, damping: 0.14, modalWeight: 0.92, transientWeight: 0.24,
    });
    if (scene) {
      bro.audio.bindScene(scene);
      bro.audio.setAcoustics({
        enabled: true,
        rayBudget: 96,
        reflectionGain: 0.68,
        reverbGain: 0.48,
        maxReflectionDistance: 16.0,
      });
      bro.audio.setSpatialMode('hrtf');
    }
  }

  const strikeGraph = new SynthGraph(buildStrikeGraphDesc());
  const bowGraph = new SynthGraph(buildBowGraphDesc());
  try {
    strikeGraph.precompile();
    bowGraph.precompile();
  } catch (e) {
    // Fallback to interpreter cleanly if precompile unavailable
  }

  // Spatial acoustics probe emitter (used for occlusion/reverb telemetry, never double-excited!)
  let emitter = bro.audio
    ? bro.audio.createEmitter({
        material: 'luthiery_bronze',
        size: 0.45,
        mass: 6.5,
        shape: 'mesh',
        position: [0, 0.58, 0],
      })
    : null;

  const MAX_VOICES = 6;
  const activeVoices = [];
  let activeBowVoice = null;
  let strikeSeed = 101;
  let lastClip = null;
  let lastEar = null;
  let beforeSolveClip = null;

  function trackVoice(id) {
    if (id == null) return;
    activeVoices.push(id);
    while (activeVoices.length > MAX_VOICES) {
      const oldest = activeVoices.shift();
      if (ctx && oldest != null) {
        try { ctx.releaseSynth(oldest); } catch (e) {}
      }
    }
  }

  // --- GPU Resonant Rain (import std::audio -> bro.audio.createGpuStream) ---
  const RAIN_COUNT = 220;
  let rainState = {
    active: false,
    available: !!(bro.kernel && bro.kernel.gpu && bro.audio),
    simTime: 0,
    mod: null,
    kInit: null,
    kStep: null,
    posRadBuf: null,
    velMetaBuf: null,
    stream: null,
    clockId: -1,
    instNode: null,
    hostPosRad: new Float32Array(RAIN_COUNT * 4),
    instMat: new Float32Array(RAIN_COUNT * 16),
  };

  function ensureRainInitialized() {
    if (!rainState.available || rainState.mod) return rainState.available;
    rainState.mod = bro.kernel.compile(RAIN_BK, { file: 'luthiery_rain.bk' });
    rainState.kInit = rainState.mod.kernel('k_rain_init');
    rainState.kStep = rainState.mod.kernel('k_rain_step');
    rainState.posRadBuf = bro.kernel.createBuffer(RAIN_COUNT * 4 * 4);
    rainState.velMetaBuf = bro.kernel.createBuffer(RAIN_COUNT * 4 * 4);
    rainState.clockId = bro.audio.registerClock('luthiery_rain', { simLead: 0.04 });
    bro.audio.setClockTime(rainState.clockId, 0);
    rainState.stream = bro.audio.createGpuStream({
      clock: rainState.clockId,
      maxDiscrete: 512,
      topK: 64,
      clusterCellSize: 0.5,
      minAudible: 0.02,
    });
    if (scene) {
      const beadMesh = Mesh.sphere(1.0, 10, 8);
      beadMesh.computeNormals();
      rainState.instNode = scene.createInstancedMesh({
        mesh: beadMesh,
        capacity: RAIN_COUNT,
        color: '#f7d08a',
        metallic: 0.85,
        roughness: 0.18,
        emissive: 0.28,
        emissiveColor: '#f5b041',
        visible: false,
      });
    }
    return true;
  }

  function setRainActive(on, materialKey = 'bell_bronze') {
    if (!on) {
      rainState.active = false;
      if (rainState.instNode) rainState.instNode.visible = false;
      return false;
    }
    if (!ensureRainInitialized()) return false;
    const mat = MATERIALS[materialKey] || MATERIALS.bell_bronze;
    rainState.simTime = 0;
    rainState.kInit.dispatch(RAIN_COUNT, rainState.posRadBuf, rainState.velMetaBuf, RAIN_COUNT, 1337, mat.gpuMatId);
    rainState.active = true;
    if (rainState.instNode) rainState.instNode.visible = true;
    return true;
  }

  function stepRain(dt, bodyRad, bodyHalfH, materialKey = 'bell_bronze') {
    if (!rainState.active || !rainState.stream) return;
    const mat = MATERIALS[materialKey] || MATERIALS.bell_bronze;
    rainState.simTime += dt;
    bro.audio.setClockTime(rainState.clockId, rainState.simTime);
    const slot = rainState.stream.beginSlot();
    if (slot) {
      slot.reset();
      rainState.kStep.dispatch(
        RAIN_COUNT,
        rainState.posRadBuf,
        rainState.velMetaBuf,
        slot.ex,
        slot.exc,
        RAIN_COUNT,
        Math.min(dt, 0.033),
        rainState.simTime,
        Math.max(bodyRad, 0.16),
        Math.max(bodyHalfH, 0.12),
        mat.gpuMatId
      );
      rainState.stream.submitSlot(slot);
    }
    rainState.stream.poll();

    if (rainState.instNode) {
      rainState.posRadBuf.read(rainState.hostPosRad);
      const out = rainState.instMat;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const b = i * 4;
        const o = i * 16;
        const r = rainState.hostPosRad[b + 3];
        out[o + 0] = r; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = rainState.hostPosRad[b + 0];
        out[o + 4] = 0; out[o + 5] = r; out[o + 6] = 0; out[o + 7] = rainState.hostPosRad[b + 1];
        out[o + 8] = 0; out[o + 9] = 0; out[o + 10] = r; out[o + 11] = rainState.hostPosRad[b + 2];
        out[o + 12] = 1.0; out[o + 13] = 0.86; out[o + 14] = 0.56; out[o + 15] = 1.0;
      }
      rainState.instNode.setInstances(out, RAIN_COUNT);
    }
  }

  // Calibrated modal synthesizer parameters: guarantees peak <= -4 dBFS (zero clipping),
  // natural acoustic high-frequency radiation roll-off, and warm mallet-hardness shaping.
  function buildModalParams(hz, t60, gains, hardness = 0.42, velocity = 0.85, pitchScale = 1.0) {
    const scale = Math.max(0.25, Math.min(4.0, pitchScale));
    const f0 = Math.max(40.0, Math.min(2400.0, (hz[0] || 220.0) * scale));
    const hard = Math.max(0.1, Math.min(1.0, hardness));
    const vel = Math.max(0.15, Math.min(1.0, velocity));

    const rawGains = new Float32Array(8);
    const freqs = new Float32Array(8);
    const decays = new Float32Array(8);
    let sumG = 0;

    for (let k = 0; k < 8; k++) {
      const fk = Math.max(40.0, (hz[k] || f0 * (k + 1)) * scale);
      freqs[k] = fk;
      const baseDecay = Math.max(0.12, Math.min(4.2, (t60[k] || 1.2) / Math.pow(scale, 0.42)));
      // Upper partials naturally decay faster than the fundamental
      decays[k] = Math.max(0.09, baseDecay / (1.0 + 0.14 * k));

      // Smooth psychoacoustic high-frequency roll-off prevents piercing 3-6 kHz shrieks
      const hfRoll = fk > 4800.0 ? 0.0 : (1.0 / (1.0 + Math.pow(fk / 1850.0, 2.2)));
      const gRaw = (gains ? gains[k] : (1.0 / (1.0 + 0.65 * k))) * hfRoll;
      rawGains[k] = Math.max(0.0, gRaw);
      sumG += rawGains[k];
    }

    // Energy-budgeted normalization: sum of mode gains never exceeds 0.74
    // (rich concert presence around -6 dBFS peak, zero clipping, never boosts nodal shrieks!)
    const budget = 0.74;
    const normScale = sumG > budget ? (budget / sumG) : 1.0;

    const p = {
      'res.freq': f0,
      'mf1.cutoff': 650 + 2500 * hard,
      'mf2.cutoff': 1100 + 3400 * hard,
      'asw.from': 420 + 680 * hard,
      'asw.to': 160 + 180 * hard,
      'attack.gain': (0.032 + 0.068 * hard) * vel,
      'body.gain': 0.68 + 0.24 * vel,
    };

    let maxT60 = 0.55;
    for (let k = 0; k < 8; k++) {
      const gk = rawGains[k] * normScale;
      p[`res.modes.${k}.ratio`] = Math.min(18.0, freqs[k] / f0);
      p[`res.modes.${k}.decay`] = decays[k];
      p[`res.modes.${k}.gain`] = gk;
      if (gk > 0.04 && decays[k] > maxT60) maxT60 = decays[k];
    }
    p.duration = Math.max(1.0, Math.min(2.6, maxT60 * 0.82));
    return p;
  }

  function setMaterial(materialKey) {
    const mat = MATERIALS[materialKey] || MATERIALS.bell_bronze;
    if (emitter) emitter.setMaterial(mat.audioMat);
  }

  function setListenerPose(pos, target = [0, 0.58, 0]) {
    if (!bro.audio) return;
    const dx = target[0] - pos[0];
    const dy = target[1] - pos[1];
    const dz = target[2] - pos[2];
    const d = Math.hypot(dx, dy, dz) || 1.0;
    bro.audio.setListener(pos, [dx / d, dy / d, dz / d], [0, 1, 0]);
  }

  function renderAndMeasure(hz, t60, gains, opts = {}) {
    const hardness = opts.hardness ?? 0.42;
    const velocity = opts.velocity ?? 0.85;
    const pitchScale = opts.pitchScale ?? 1.0;
    const seed = opts.seed ?? strikeSeed;
    const params = buildModalParams(hz, t60, gains, hardness, velocity, pitchScale);
    const clip = strikeGraph.render({ seed, params, sampleRate: 48000 });
    const ear = bro.ear ? bro.ear.measure(clip, { maxPartials: 8 }) : null;
    lastClip = clip;
    lastEar = ear;
    return { clip, ear, params };
  }

  function strike({ hz, t60, gains, point = [0, 0.58, 0], hardness = 0.42, velocity = 0.85, pitchScale = 1.0, playLive = true }) {
    strikeSeed++;
    const { clip, ear, params } = renderAndMeasure(hz, t60, gains, { hardness, velocity, pitchScale, seed: strikeSeed });

    if (playLive && ctx) {
      try {
        const vid = ctx.playSynth(strikeGraph, {
          seed: strikeSeed,
          params,
          position: point,
          gain: 0.62 * velocity,
        });
        trackVoice(vid);
      } catch (e) {
        // Headless without hardware audio output still succeeds offline
      }
    }
    return { clip, ear };
  }

  // Low-latency polyphonic note playback for the playable Consort Keyboard & Phrase Player
  function playConsortNote({ hz, t60, gains, pitchScale = 1.0, point = [0, 0.58, 0], hardness = 0.42, velocity = 0.78, playLive = true, measure = false }) {
    strikeSeed++;
    const params = buildModalParams(hz, t60, gains, hardness, velocity, pitchScale);
    let clip = null;
    let ear = null;
    if (measure) {
      clip = strikeGraph.render({ seed: strikeSeed, params, sampleRate: 48000 });
      ear = bro.ear ? bro.ear.measure(clip, { maxPartials: 8 }) : null;
      lastClip = clip;
      lastEar = ear;
    }
    if (playLive && ctx) {
      try {
        const vid = ctx.playSynth(strikeGraph, {
          seed: strikeSeed,
          params,
          position: point,
          gain: 0.54 * velocity,
        });
        trackVoice(vid);
      } catch (e) {
        // Headless safe
      }
    }
    return { clip, ear, params };
  }

  function startBow({ hz, t60, gains, point = [0, 0.58, 0], speed = 0.65 }) {
    stopBow();
    const f0 = Math.max(40.0, hz[0] || 220.0);
    const params = {
      'res.freq': f0,
      'imp.rate': 75 + 85 * speed,
      'bp.cutoff': Math.min(2200, f0 * 1.45),
      'bow.gain': 0.20 + 0.10 * speed,
    };
    let sumG = 0;
    const raw = new Float32Array(8);
    for (let k = 0; k < 8; k++) {
      const fk = Math.max(40.0, hz[k] || f0 * (k + 1));
      const hfRoll = fk > 3600.0 ? 0.0 : (1.0 / (1.0 + Math.pow(fk / 1400.0, 2.2)));
      raw[k] = (gains ? gains[k] : 0.5 / (k + 1)) * hfRoll;
      sumG += raw[k];
    }
    const sc = sumG > 0.45 ? (0.45 / sumG) : 1.0;
    for (let k = 0; k < 8; k++) {
      params[`res.modes.${k}.ratio`] = Math.max(40.0, hz[k]) / f0;
      params[`res.modes.${k}.decay`] = Math.max(0.25, Math.min(3.5, t60[k] || 1.2));
      params[`res.modes.${k}.gain`] = raw[k] * sc;
    }
    if (ctx) {
      try {
        activeBowVoice = ctx.playSynth(bowGraph, {
          seed: ++strikeSeed,
          params,
          position: point,
          loop: { length: 1.8, start: 0.4 },
          gain: 0.46,
        });
      } catch (e) {
        activeBowVoice = null;
      }
    }
  }

  function stopBow() {
    if (activeBowVoice != null && ctx) {
      try { ctx.releaseSynth(activeBowVoice); } catch (e) {}
      activeBowVoice = null;
    }
  }

  function snapshotBeforeSolve() {
    if (lastClip) beforeSolveClip = lastClip;
  }

  function exportLastWav(path) {
    if (!lastClip) return false;
    let raw = lastClip.getChannelData ? lastClip.getChannelData(0) : (lastClip.samples || lastClip);
    if (!raw || !raw.length) return false;
    const samples = raw instanceof Float32Array ? raw : new Float32Array(raw);
    const rate = lastClip.sampleRate || 48000;
    return !!saveWav(samples, rate, { path });
  }

  function exportComparisonSpectrogram(path, afterClip = lastClip, beforeClip = beforeSolveClip) {
    if (!bro.ear || !afterClip) return null;
    const clips = beforeClip ? [beforeClip, afterClip] : [afterClip];
    const labels = beforeClip ? ['Untuned Blank', 'Autodiff-Tuned'] : ['Measured Resonance'];
    return bro.ear.spectrogram(clips, { labels, width: 920, height: 280, path });
  }

  function getStats() {
    const world = bro.audio ? bro.audio.stats() : null;
    const acoustics = bro.audio ? bro.audio.acousticsStats() : null;
    const rain = rainState.stream ? rainState.stream.stats() : null;
    const occ = emitter ? emitter.occlusion() : 0;
    return { world, acoustics, rain, emitterOcclusion: occ };
  }

  function destroy() {
    stopBow();
    while (activeVoices.length) {
      const v = activeVoices.shift();
      if (ctx && v != null) {
        try { ctx.releaseSynth(v); } catch (e) {}
      }
    }
    if (rainState.stream) rainState.stream.destroy();
    if (rainState.posRadBuf) rainState.posRadBuf.destroy();
    if (rainState.velMetaBuf) rainState.velMetaBuf.destroy();
    if (emitter) emitter.destroy();
  }

  return {
    get lastClip() { return lastClip; },
    get lastEar() { return lastEar; },
    get beforeSolveClip() { return beforeSolveClip; },
    get rainActive() { return rainState.active; },
    get rainAvailable() { return rainState.available; },
    setMaterial,
    setListenerPose,
    renderAndMeasure,
    strike,
    playConsortNote,
    startBow,
    stopBow,
    setRainActive,
    stepRain,
    snapshotBeforeSolve,
    exportLastWav,
    exportComparisonSpectrogram,
    getStats,
    destroy,
  };
}
