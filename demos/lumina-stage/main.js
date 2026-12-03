// main.js — Lumina Stage: real-time 360+ fps zero-copy neural global illumination using
// hand-structured bilateral & optical neural organs on Vulkan + bro.tensor.

import { SCENE_PRESETS, PANEL_SWATCHES, LuminaRenderEngine, neuralGridFor } from "/app/render_kernel.js";
import { LuminaModelFleet, INPUT_SPP } from "/app/fleet.js";

// viewMode: 0 neural, 1 split (reference | neural), 2 reference, 3 raw samples
const MODE_IDS = ['mode-gi', 'mode-split', 'mode-pt', 'mode-raw'];
const REF_MAX_SPP = 8192;

export const stage = {
    started: false,
    dragTarget: 'light', // 'light' | 'panel' | 'orb'
    roomKey: 'gallery',
    roomId: 0,
    swatchKey: 'crimson',
    panelColor: [...PANEL_SWATCHES.crimson.rgb],
    lightX: 0.25,
    lightZ: -0.25,
    panelX: -1.05,
    panelZ: -0.55,
    orbX: 0.45,
    orbZ: -0.45,
    orbRough: 0.12,
    sunEl: 1.05,
    sunAz: 0.38,
    viewMode: 0,
    wipeX: 0.50,
    dirtyGI: true,
    sceneMoved: false,
    resetHistory: true,
    temporalFrames: 0,
    neuralReady: false,
    refFrame: 0,
    engine: null,
    fleet: null,
    grid: null,
    lastInferMs: 0,
};

const TEMPORAL_CONVERGE_FRAMES = 48;

let canvas = null;
let kernelCtx = null;
let wipeLabels = null;
let statsEl = null;

export function invalidate(hardReset = false) {
    stage.dirtyGI = true;
    stage.sceneMoved = true;
    if (hardReset) stage.resetHistory = true;
    stage.temporalFrames = 0;
    stage.refFrame = 0;
}

function syncCanvasResolution() {
    if (!canvas) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(128, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(128, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        invalidate(true);
        return true;
    }
    return false;
}

export function setSwatch(key) {
    if (!PANEL_SWATCHES[key]) return;
    stage.swatchKey = key;
    stage.panelColor = [...PANEL_SWATCHES[key].rgb];
    invalidate();
    Object.keys(PANEL_SWATCHES).forEach((k) => {
        const el = document.getElementById(`swatch-${k}`);
        if (el) el.classList.toggle('active', k === key);
    });
}

export function setRoom(key) {
    if (!SCENE_PRESETS[key]) return;
    stage.roomKey = key;
    stage.roomId = SCENE_PRESETS[key].id;
    invalidate(true);
    Object.keys(SCENE_PRESETS).forEach((k) => {
        const el = document.getElementById(`room-${k}`);
        if (el) el.classList.toggle('active', k === key);
    });
}

export function setViewMode(mode) {
    stage.viewMode = mode;
    if (wipeLabels) wipeLabels.classList.toggle('hidden', mode !== 1);
    MODE_IDS.forEach((id, i) => document.getElementById(id).classList.toggle('active', i === mode));
}

function referenceShown() {
    return stage.viewMode === 1 || stage.viewMode === 2;
}

function updateStats() {
    if (!statsEl) return;
    const g = stage.grid;
    const ms = stage.lastInferMs;
    const fps = ms > 0.05 ? Math.min(9999, Math.round(1000 / ms)) : 9999;
    const neural = `${INPUT_SPP} spp on ${g.gw}×${g.gh} → temporal organ GI, ${ms.toFixed(2)} ms (${fps} fps)`;
    const ref = referenceShown() ? ` · reference ${stage.refFrame} spp` : '';
    statsEl.textContent = neural + ref;
}

export function renderStageFrame() {
    if (!stage.started) return;
    syncCanvasResolution();
    const w = canvas.width, h = canvas.height;
    stage.grid = neuralGridFor(w, h);
    let refFrame = 0;
    if (referenceShown() && stage.refFrame < REF_MAX_SPP) {
        stage.refFrame++;
        refFrame = stage.refFrame;
    }

    if (stage.dirtyGI) {
        stage.temporalFrames = 0;
        stage.sceneMoved = true;
        stage.dirtyGI = false;
    }
    const doGI = !stage.neuralReady || stage.temporalFrames < TEMPORAL_CONVERGE_FRAMES;
    const resetThisFrame = stage.resetHistory || !stage.neuralReady;
    const movedThisFrame = stage.sceneMoved;
    const specSeed = 1 + stage.temporalFrames * 29;
    const t0 = doGI ? Date.now() : 0;
    bro.kernel.batch(() => {
        if (doGI) {
            const seed = 1 + stage.temporalFrames * 17;
            stage.engine.sampleGridGpu(stage, w, h, stage.grid.gw, stage.grid.gh, { spp: INPUT_SPP, seed });
            stage.fleet.inferGpu(stage.engine, stage.grid.gw, stage.grid.gh, {
                resetHistory: resetThisFrame,
                sceneMoved: movedThisFrame,
            });
            stage.neuralReady = true;
            stage.resetHistory = false;
            stage.sceneMoved = false;
            stage.temporalFrames++;
        }
        stage.engine.composeFromGpuRad(canvas, kernelCtx, stage, refFrame, stage.viewMode === 3, {
            specSeed,
            resetSpec: resetThisFrame || movedThisFrame,
            updateSpec: doGI,
        });
    });
    if (doGI) {
        const dt = Date.now() - t0;
        if (dt > 0) {
            stage.lastInferMs = stage.lastInferMs > 0 ? 0.85 * stage.lastInferMs + 0.15 * dt : dt;
        }
    }
    updateStats();
}

// Benchmark full synchronized wall-clock GPU frame cost while moving the light every frame.
export function benchmarkDynamicFrameMs(iters = 60) {
    if (!stage.started) return 0;
    syncCanvasResolution();
    const w = canvas.width, h = canvas.height;
    const g = neuralGridFor(w, h);
    const savedX = stage.lightX;
    bro.kernel.batch(() => {
        stage.engine.sampleGridGpu(stage, w, h, g.gw, g.gh, { spp: INPUT_SPP, seed: 1 });
        stage.fleet.inferGpu(stage.engine, g.gw, g.gh, { resetHistory: true, sceneMoved: true });
        stage.engine.composeFromGpuRad(canvas, kernelCtx, stage, 0, false, { specSeed: 1, resetSpec: true, updateSpec: true });
    });
    stage.fleet.organKernel.syncGpu(stage.engine.radBuf);

    const t0 = Date.now();
    for (let i = 0; i < iters; i++) {
        stage.lightX = -1.0 + (2.0 * i) / Math.max(1, iters - 1);
        bro.kernel.batch(() => {
            stage.engine.sampleGridGpu(stage, w, h, g.gw, g.gh, { spp: INPUT_SPP, seed: 1 + i * 17 });
            stage.fleet.inferGpu(stage.engine, g.gw, g.gh, { resetHistory: false, sceneMoved: true });
            stage.engine.composeFromGpuRad(canvas, kernelCtx, stage, 0, false, { specSeed: 1 + i * 29, resetSpec: true, updateSpec: true });
        });
    }
    stage.fleet.organKernel.syncGpu(stage.engine.radBuf);
    const ms = (Date.now() - t0) / iters;
    stage.lightX = savedX;
    invalidate(true);
    renderStageFrame();
    return ms;
}

function wireUI() {
    ['light', 'panel', 'orb'].forEach((k) => {
        document.getElementById(`drag-${k}`).addEventListener('click', () => {
            stage.dragTarget = k;
            ['light', 'panel', 'orb'].forEach((x) => {
                document.getElementById(`drag-${x}`).classList.toggle('active', x === k);
            });
        });
    });

    Object.keys(PANEL_SWATCHES).forEach((k) => {
        document.getElementById(`swatch-${k}`).addEventListener('click', () => setSwatch(k));
    });
    Object.keys(SCENE_PRESETS).forEach((k) => {
        document.getElementById(`room-${k}`).addEventListener('click', () => setRoom(k));
    });
    MODE_IDS.forEach((id, i) => document.getElementById(id).addEventListener('click', () => setViewMode(i)));

    let dragging = false;
    let draggingWipe = false;
    let lastX = 0, lastY = 0;
    let activeInput = null;

    const onDown = (src, e) => {
        if (activeInput && activeInput !== src) return;
        activeInput = src;
        if (e.button !== 0) return;
        const rect = canvas.getBoundingClientRect();
        const u = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (stage.viewMode === 1 && Math.abs(u - stage.wipeX) < 0.045) {
            draggingWipe = true;
            return;
        }
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
    };

    const onMove = (src, e) => {
        if (activeInput && activeInput !== src) return;
        const rect = canvas.getBoundingClientRect();
        if (draggingWipe) {
            stage.wipeX = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / Math.max(1, rect.width)));
            return;
        }
        if (!dragging) return;
        const dx = ((e.clientX - lastX) / Math.max(1, rect.width)) * 4.2;
        const dy = ((e.clientY - lastY) / Math.max(1, rect.height)) * 3.2;
        lastX = e.clientX;
        lastY = e.clientY;

        if (stage.dragTarget === 'light') {
            stage.lightX = Math.max(-1.85, Math.min(1.85, stage.lightX + dx));
            stage.lightZ = Math.max(-1.55, Math.min(1.55, stage.lightZ + dy));
            stage.sunAz = Math.max(-0.75, Math.min(0.75, stage.sunAz + dx * 0.25));
        } else if (stage.dragTarget === 'panel') {
            stage.panelX = Math.max(-2.1, Math.min(2.1, stage.panelX + dx));
            stage.panelZ = Math.max(-1.6, Math.min(1.2, stage.panelZ + dy));
        } else if (stage.dragTarget === 'orb') {
            stage.orbX = Math.max(-1.8, Math.min(1.8, stage.orbX + dx));
            stage.orbZ = Math.max(-1.4, Math.min(1.2, stage.orbZ + dy));
        }
        invalidate();
    };

    const onUp = (src) => {
        if (activeInput && activeInput !== src) return;
        dragging = false;
        draggingWipe = false;
        activeInput = null;
    };

    canvas.addEventListener('pointerdown', (e) => onDown('ptr', e));
    canvas.addEventListener('mousedown', (e) => onDown('mouse', e));
    window.addEventListener('pointermove', (e) => onMove('ptr', e));
    window.addEventListener('mousemove', (e) => onMove('mouse', e));
    window.addEventListener('pointerup', () => onUp('ptr'));
    window.addEventListener('mouseup', () => onUp('mouse'));
    window.addEventListener('resize', syncCanvasResolution);
}

export function startStage() {
    if (stage.started) return stage;
    canvas = document.getElementById('stage-canvas');
    wipeLabels = document.getElementById('wipe-labels');
    statsEl = document.getElementById('stage-stats');
    syncCanvasResolution();
    kernelCtx = canvas.getContext('kernel');

    stage.engine = new LuminaRenderEngine();
    stage.fleet = new LuminaModelFleet();
    try {
        stage.fleet.loadAll(bro.resolvePath('models'));
    } catch (e) {
        console.warn(`[lumina-stage] models not loaded yet: ${e.message}`);
        stage.fleet.syncGpuWeights();
    }
    stage.started = true;
    wireUI();
    renderStageFrame();
    if (stage.fleet.loadedModels.length === 3) {
        stage.lastInferMs = benchmarkDynamicFrameMs(12);
        updateStats();
    }

    const loop = () => {
        renderStageFrame();
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return stage;
}

if (typeof globalThis.__LUMINA_MANUAL_BOOT === 'undefined') {
    startStage();
}
