// audio/luthiery_audio.js — Precompiled brass-JIT SynthGraph modal strike &
// continuous rim bow voices, bro.audio 3D world acoustics (BVH occlusion,
// Kurze-Anderson diffraction, early reflections, HRTF), GPU Resonant Rain
// (std::audio -> GpuAudioStream), and deterministic bro.ear measurement/WAV.

import { MATERIALS } from "/app/kernels/modal_physics.js";
import { RAIN_BK } from "/app/kernels/wave_chamber.js";
import { saveWav } from "/lib/kit/audio.js";

function buildStrikeGraphDesc() {
  const modes = [];
  for (let i = 0; i < 8; i++) {
    modes.push({ ratio: i + 1, decay: 1.8 / (1 + 0.35 * i), gain: 0.7 / (1 + 0.4 * i) });
  }
  return {
    duration: 2.2,
    layers: {
      attack: {
        gain: 0.32,
        nodes: {
          an: { type: 'noise', color: 'pink' },
          asw: { type: 'sweep', from: 3200, to: 420, time: 0.018, curve: 'exp' },
          af: { type: 'filter', mode: 'bandpass', input: 'an', cutoff: 'asw', q: 1.6, gain: 'ae' },
          ae: { type: 'env', attack: 0.0004, decay: 0.016, sustain: 0, release: 0.008 },
        },
        output: 'af',
      },
      body: {
        gain: 0.88,
        nodes: {
          bn: { type: 'noise', color: 'white', gain: 'be' },
          be: { type: 'env', attack: 0.0003, decay: 0.006, sustain: 0, release: 0.004 },
          bf: { type: 'filter', mode: 'lowpass', input: 'bn', cutoff: 5200, q: 0.7 },
          res: { type: 'resonator', input: 'bf', freq: 293.66, modes },
          sh: { type: 'shaper', mode: 'tanh', input: 'res', drive: 1.15 },
        },
        output: 'sh',
      },
    },
  };
}

function buildBowGraphDesc() {
  const modes = [];
  for (let i = 0; i < 8; i++) {
    modes.push({ ratio: i + 1, decay: 1.4 / (1 + 0.3 * i), gain: 0.65 / (1 + 0.45 * i) });
  }
  return {
    duration: 2.4,
    layers: {
      bow: {
        gain: 0.65,
        nodes: {
          rn: { type: 'noise', color: 'pink' },
          imp: { type: 'impulses', shape: 'hann', rate: 165, jitter: 0.45, length: 0.0045, ampJitter: 0.35 },
          ex: { type: 'mul', a: 'rn', b: 'imp', gain: 'benv' },
          benv: { type: 'env', attack: 0.14, decay: 0.12, sustain: 0.88, release: 0.42 },
          bp: { type: 'filter', mode: 'bandpass', input: 'ex', cutoff: 950, q: 1.4 },
          res: { type: 'resonator', input: 'bp', freq: 293.66, modes },
          sh: { type: 'shaper', mode: 'tanh', input: 'res', drive: 1.35 },
        },
        output: 'sh',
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

  // Register bespoke physical materials on bro.audio
  if (bro.audio) {
    bro.audio.registerMaterial('luthiery_bronze', {
      base: 'steel', archetype: 'modal', hardness: 0.86, density: 8800,
      baseFreqHz: 320, damping: 0.14, modalWeight: 0.92, transientWeight: 0.32,
    });
    bro.audio.registerMaterial('luthiery_rosewood', {
      base: 'wood', archetype: 'modal', hardness: 0.62, density: 880,
      baseFreqHz: 240, damping: 0.34, modalWeight: 0.88, transientWeight: 0.45,
    });
    bro.audio.registerMaterial('luthiery_quartz', {
      base: 'glass', archetype: 'modal', hardness: 0.94, density: 2200,
      baseFreqHz: 420, damping: 0.08, modalWeight: 0.96, transientWeight: 0.25,
    });
    bro.audio.registerMaterial('luthiery_steel', {
      base: 'steel', archetype: 'modal', hardness: 0.92, density: 7850,
      baseFreqHz: 380, damping: 0.12, modalWeight: 0.94, transientWeight: 0.34,
    });
    if (scene) {
      bro.audio.bindScene(scene);
      bro.audio.setAcoustics({
        enabled: true,
        rayBudget: 96,
        reflectionGain: 0.78,
        reverbGain: 0.56,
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

  let emitter = bro.audio
    ? bro.audio.createEmitter({
        material: 'luthiery_bronze',
        size: 0.45,
        mass: 6.5,
        shape: 'mesh',
        position: [0, 0.58, 0],
      })
    : null;

  let activeBowVoice = null;
  let strikeSeed = 101;
  let lastClip = null;
  let lastEar = null;
  let beforeSolveClip = null;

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

  function buildModalParams(hz, t60, gains, hardness = 0.65, velocity = 0.9) {
    const f0 = Math.max(28.0, hz[0] || 220.0);
    const p = {
      'res.freq': f0,
      'bf.cutoff': 1400 + 6800 * hardness,
      'asw.from': 1600 + 4800 * hardness,
      'asw.to': 240 + 600 * hardness,
      'attack.gain': (0.14 + 0.28 * hardness) * velocity,
      'body.gain': 0.72 + 0.24 * velocity,
      'sh.drive': 1.05 + 0.45 * velocity,
    };
    let maxT60 = 0.6;
    for (let k = 0; k < 8; k++) {
      const fk = Math.max(28.0, hz[k] || f0 * (k + 1));
      const dk = Math.max(0.12, Math.min(4.5, t60[k] || 1.2));
      const gk = Math.max(0.002, Math.min(1.0, (gains ? gains[k] : 1.0 / (k + 1)) * 0.78));
      p[`res.modes.${k}.ratio`] = fk / f0;
      p[`res.modes.${k}.decay`] = dk;
      p[`res.modes.${k}.gain`] = gk;
      if (gk > 0.08 && dk > maxT60) maxT60 = dk;
    }
    p.duration = Math.max(1.1, Math.min(2.6, maxT60 * 0.85));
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
    const hardness = opts.hardness ?? 0.68;
    const velocity = opts.velocity ?? 0.92;
    const seed = opts.seed ?? strikeSeed;
    const params = buildModalParams(hz, t60, gains, hardness, velocity);
    const clip = strikeGraph.render({ seed, params, sampleRate: 48000 });
    const ear = bro.ear ? bro.ear.measure(clip, { maxPartials: 8 }) : null;
    lastClip = clip;
    lastEar = ear;
    return { clip, ear, params };
  }

  function strike({ hz, t60, gains, point = [0, 0.58, 0], hardness = 0.68, velocity = 0.92, playLive = true }) {
    strikeSeed++;
    const { clip, ear, params } = renderAndMeasure(hz, t60, gains, { hardness, velocity, seed: strikeSeed });

    if (playLive && ctx) {
      try {
        ctx.playSynth(strikeGraph, {
          seed: strikeSeed,
          params,
          position: point,
          gain: 0.78 * velocity,
        });
      } catch (e) {
        // Headless without hardware audio output still succeeds offline
      }
    }
    if (playLive && emitter) {
      emitter.excite('impact', 0.42 * velocity, {
        point,
        contactHardness: hardness,
      });
    }
    return { clip, ear };
  }

  function startBow({ hz, t60, gains, point = [0, 0.58, 0], speed = 0.65 }) {
    stopBow();
    const f0 = Math.max(28.0, hz[0] || 220.0);
    const params = {
      'res.freq': f0,
      'imp.rate': 110 + 180 * speed,
      'bp.cutoff': Math.min(4800, f0 * 2.5),
      'bow.gain': 0.55 + 0.3 * speed,
    };
    for (let k = 0; k < 8; k++) {
      params[`res.modes.${k}.ratio`] = Math.max(28.0, hz[k]) / f0;
      params[`res.modes.${k}.decay`] = Math.max(0.25, Math.min(3.5, t60[k] || 1.2));
      params[`res.modes.${k}.gain`] = Math.max(0.01, (gains ? gains[k] : 0.5 / (k + 1)) * 0.75);
    }
    if (ctx) {
      try {
        activeBowVoice = ctx.playSynth(bowGraph, {
          seed: ++strikeSeed,
          params,
          position: point,
          loop: { length: 1.8, start: 0.35 },
          gain: 0.62,
        });
      } catch (e) {
        activeBowVoice = null;
      }
    }
    if (emitter) {
      emitter.excite('scrape', 0.35 * speed, { point });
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
