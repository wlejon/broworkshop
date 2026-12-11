// main.js — Zero-UI-control full-bleed autonomous Self-Compiling Neural Circuit.
// Decouples 60-120 FPS Canvas visualization from background Worker neural inference
// & GPU ReflexTrainer specialist compilation.

import { createCircuitRenderer } from './renderer.js';

const canvas = document.getElementById('stage');
const whisperEl = document.getElementById('whisper');
const renderer = createCircuitRenderer(canvas);

const state = {
    ready: false,
    mode: 'booting',
    smtActive: false,
    waveIdx: 0,
    cycle: 0,
    compiling: false,
    pendingNovel: 0,
    spawnTrigger: 24,
    lastSpId: 0,
    lastWasFast: true,
    silentErrors: 0,
    eventsSeen: 0,
    compilePulses: 0,
    specialists: [{ id: 0, label: 'S0', records: 120, compileCount: 0, hits: 0 }],
    matrix: [],
    scriptBaseline: [1.0, 0.625, 0.0, 0.25, 0.583],
    regimeLabels: ['R0 KV', 'R1 Prose', 'R2 Polarity', 'R3 Cascade', 'R4 Sec/Time'],
    stats: { totalEvents: 0, fastAccepted: 0, escalated: 0, compilePulses: 0, version: 0 },
    lastBurstDone: 0,
    fps: 60,
};

const worker = new Worker(new URL('./circuit_worker.js', import.meta.url));
let workerError = null;

worker.onerror = (e) => {
    workerError = e && e.message ? e.message : String(e);
    state.mode = 'error';
    console.error('[circuit worker error]', workerError);
};

worker.onmessage = (e) => {
    const msg = e.data || {};
    if (msg.type === 'warn') {
        console.warn('[circuit worker]', msg.message);
    } else if (msg.type === 'ready') {
        state.ready = true;
        state.mode = msg.mode;
        state.smtActive = !!msg.smtActive;
        state.specialists = msg.specialists || state.specialists;
        state.matrix = msg.matrix || [];
        state.scriptBaseline = msg.scriptBaseline || state.scriptBaseline;
        state.regimeLabels = msg.regimeLabels || state.regimeLabels;
    } else if (msg.type === 'matrix_update') {
        if (msg.matrix) state.matrix = msg.matrix;
        if (msg.specialists) state.specialists = msg.specialists;
    } else if (msg.type === 'compile_start') {
        state.compiling = true;
    } else if (msg.type === 'compile_done') {
        state.compiling = false;
        state.compilePulses++;
        state.specialists = msg.specialists || state.specialists;
        state.matrix = msg.matrix || state.matrix;
        renderer.onCompile(msg.report);
    } else if (msg.type === 'wave_change') {
        state.waveIdx = msg.waveIdx;
        state.cycle = msg.cycle;
        if (msg.matrix) state.matrix = msg.matrix;
        if (msg.specialists) state.specialists = msg.specialists;
    } else if (msg.type === 'event') {
        state.eventsSeen++;
        state.waveIdx = msg.waveIdx;
        state.cycle = msg.cycle;
        state.pendingNovel = msg.pendingNovel;
        state.spawnTrigger = msg.spawnTrigger || state.spawnTrigger;
        state.lastSpId = msg.specialistId;
        state.lastWasFast = msg.path === 'fast_reflex';
        if (msg.silentError) state.silentErrors++;
        if (msg.specialists) state.specialists = msg.specialists;
        if (msg.stats) state.stats = msg.stats;
        renderer.onEvent(msg, state);
    } else if (msg.type === 'burst_done') {
        state.compiling = false;
        if (msg.matrix) state.matrix = msg.matrix;
        if (msg.specialists) state.specialists = msg.specialists;
        if (msg.stats) state.stats = msg.stats;
        state.lastBurstDone++;
    }
    updateWhisper();
};

const resolvedPaths = {
    tracesPath: typeof bro !== 'undefined' && typeof bro.resolvePath === 'function'
        ? bro.resolvePath('data/qwen4_cold_traces.json')
        : 'data/qwen4_cold_traces.json',
    weightsDir: typeof bro !== 'undefined' && typeof bro.resolvePath === 'function'
        ? bro.resolvePath('../../../brolm/weights/self_compile')
        : '../../../brolm/weights/self_compile',
    scriptsDir: typeof bro !== 'undefined' && typeof bro.resolvePath === 'function'
        ? bro.resolvePath('../../../brolm/scripts/self_compile')
        : '../../../brolm/scripts/self_compile',
};
worker.postMessage({ cmd: 'init', paths: resolvedPaths });

function updateWhisper() {
    const avgAll = state.matrix.length
        ? (state.matrix.reduce((a, b) => a + b.acc, 0) / state.matrix.length * 100).toFixed(1)
        : '—';
    whisperEl.textContent =
        `MODE ${state.mode}  ·  SPECIALISTS ${state.specialists.length}  ·  ` +
        `COMPILES ${state.stats.compilePulses || state.compilePulses}  ·  ` +
        `HOLDOUT ${avgAll}%  ·  EVENTS ${state.eventsSeen}  ·  ${state.fps.toFixed(0)} FPS`;
}

let lastT = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;

function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) * 0.001));
    lastT = now;
    fpsAcc += dt;
    fpsFrames++;
    if (fpsAcc >= 0.4) {
        state.fps = fpsFrames / fpsAcc;
        fpsAcc = 0;
        fpsFrames = 0;
        updateWhisper();
    }
    renderer.render(dt, state);
    requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

window.__circuit = {
    state,
    setFastMode(enabled) { worker.postMessage({ cmd: 'fast_mode', enabled: !!enabled }); },
    runBurst(count) { worker.postMessage({ cmd: 'run_burst', count: count | 0 }); },
};
