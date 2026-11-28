// main.js — Caustic Atelier: paint light on the bench and the glass that casts it is solved as you
// paint by two small networks (fleet.js), traced through the .bk Snell tracer. Exact Solve runs the
// optimal-transport solver they were distilled from (transport.js) for comparison.

import {
    CELL_COUNT, MEDIA,
    PhysicalOpticsEngine, generateMotif, paintGaussian, normalizeTargetMeanOne, computePearsonCorrelation,
} from "/app/optics_kernel.js";
import { CausticModelFleet } from "/app/fleet.js";
import { glassFor, refineTraced } from "/app/transport.js";
import { createCrystalStage } from "/app/crystal3d.js";

const fs = require('fs');

const BRUSH_RADII = { s: 0.036, m: 0.064, l: 0.105 };

export const atelier = {
    started: false,
    tool: 'paint', // 'paint' | 'erase'
    mandala: false,
    brushKey: 'm',
    viewMode: 'bench', // 'bench' | 'split' | '3d'
    mediumKey: 'crystal',
    autoRefocus: true,
    activeMotif: 'lotus',
    lampX: 0.0,
    lampY: 0.0,
    dirtySolve: true,
    dirtyTrace: true,
    target64: new Float32Array(CELL_COUNT),   // as painted
    tNorm: new Float32Array(CELL_COUNT),      // normalised to mean one: what the solvers and Compare see
    crystal64: new Float32Array(CELL_COUNT),  // solved glass for crystal under a centred lamp
    height64: new Float32Array(CELL_COUNT),   // that glass for the chosen medium and lamp
    solver: 'neural',                         // which solver made crystal64: 'neural' | 'exact'
    exactPending: false,
    engine: null,
    fleet: null,
    stage3d: null,
    lastInferMs: 0,
    lastExactMs: 0,
    match: 0,                                 // correlation of the traced light with the painting
};

let exactWorker = null;
let exactSeq = 0;

let benchCanvas = null;
let kernelCtx = null;
let stage3dEl = null;
let cursorRing = null;
let splitLabels = null;

function syncCanvasResolution(canvas) {
    if (!canvas) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(64, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(64, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        return true;
    }
    return false;
}

function benchRectCss(canvas) {
    const fw = canvas.clientWidth || 1600;
    const fh = canvas.clientHeight || 960;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = canvas.width || Math.round(fw * dpr);
    const ch = canvas.height || Math.round(fh * dpr);
    const pad = 28.0;
    const sidePx = Math.max(64.0, Math.min(cw, ch - 56.0) - pad);
    const x0Px = (cw - sidePx) * 0.5;
    const y0Px = (ch - sidePx) * 0.5 - 12.0;
    return { x0: x0Px / dpr, y0: y0Px / dpr, side: sidePx / dpr };
}

function clientToBenchUV(ev) {
    const rect = benchCanvas.getBoundingClientRect();
    const lx = ev.clientX - rect.left;
    const ly = ev.clientY - rect.top;
    const box = benchRectCss(benchCanvas);
    const u = (lx - box.x0) / box.side;
    const v = (ly - box.y0) / box.side;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return { u, v, lx, ly, box };
}

export function strokeLightAt(u, v) {
    const rad = BRUSH_RADII[atelier.brushKey] || 0.064;
    const isErase = atelier.tool === 'erase';
    const strength = isErase ? 0.42 : 0.34;
    if (atelier.mandala) {
        const dx = u - 0.5, dy = v - 0.5;
        const r = Math.hypot(dx, dy);
        const baseAng = Math.atan2(dy, dx);
        for (let f = 0; f < 6; f++) {
            const ang = baseAng + (f * Math.PI * 2) / 6;
            const mu = 0.5 + r * Math.cos(ang);
            const mv = 0.5 + r * Math.sin(ang);
            if (mu >= 0.05 && mu <= 0.95 && mv >= 0.05 && mv <= 0.95) {
                paintGaussian(atelier.target64, mu, mv, rad, strength, isErase);
            }
        }
    } else {
        paintGaussian(atelier.target64, u, v, rad, strength, isErase);
    }
    atelier.dirtySolve = true;
}

export function loadMotif(name) {
    atelier.activeMotif = name;
    generateMotif(name, atelier.target64);
    atelier.dirtySolve = true;
    document.querySelectorAll('[id^="motif-"]').forEach((b) => {
        b.classList.toggle('active', b.id === `motif-${name}`);
    });
}

export function clearLight() {
    atelier.target64.fill(0.12);
    atelier.activeMotif = '';
    atelier.dirtySolve = true;
    document.querySelectorAll('[id^="motif-"]').forEach((b) => b.classList.remove('active'));
}

export function setViewMode(mode) {
    atelier.viewMode = mode;
    const is3d = mode === '3d';
    benchCanvas.classList.toggle('hidden', is3d);
    stage3dEl.classList.toggle('hidden', !is3d);
    splitLabels.classList.toggle('hidden', mode !== 'split');
    if (is3d) cursorRing.classList.add('hidden');
    if (is3d) {
        syncCanvasResolution(stage3dEl);
        atelier.dirtyTrace = true;
    } else {
        syncCanvasResolution(benchCanvas);
    }
    ['bench', 'split', '3d'].forEach((k) => {
        const el = document.getElementById(`view-${k}`);
        if (el) el.classList.toggle('active', k === mode);
    });
}

export function setMedium(key) {
    if (!MEDIA[key]) return;
    atelier.mediumKey = key;
    atelier.dirtyTrace = true;
    Object.keys(MEDIA).forEach((k) => {
        const el = document.getElementById(`med-${k}`);
        if (el) el.classList.toggle('active', k === key);
    });
}

function updateStats() {
    const el = document.getElementById('atelier-stats');
    if (!el) return;
    if (!atelier.fleet) {
        el.textContent = 'No trained models: run tools/train_models.js';
        return;
    }
    const match = `traced light matches the painting ${(atelier.match * 100).toFixed(1)}%`;
    if (atelier.exactPending) el.textContent = `Exact solver running… · ${match}`;
    else if (atelier.solver === 'exact') el.textContent = `Exact solver ${(atelier.lastExactMs / 1000).toFixed(1)} s · ${match}`;
    else el.textContent = `Neural solver ${atelier.lastInferMs} ms · ${match}`;
}

// The exact solver for the current painting: transport map on a Worker, traced refinement here.
export function exactSolve() {
    if (!atelier.started || atelier.exactPending) return Promise.resolve(null);
    if (!exactWorker) exactWorker = new Worker(bro.resolvePath('sinkhorn_worker.js'), { type: 'module' });
    const id = ++exactSeq;
    const t0 = Date.now();
    const tNorm = normalizeTargetMeanOne(atelier.target64, new Float32Array(CELL_COUNT));
    atelier.exactPending = true;
    updateStats();
    return new Promise((resolve) => {
        exactWorker.onmessage = (e) => {
            atelier.exactPending = false;
            if (e.data.id !== exactSeq) { resolve(null); return; } // painted over meanwhile
            const h = refineTraced(atelier.engine, tNorm, new Float32Array(e.data.height), 12);
            atelier.crystal64.set(h);
            atelier.solver = 'exact';
            atelier.lastExactMs = Date.now() - t0;
            atelier.dirtyTrace = true;
            resolve(h);
        };
        exactWorker.postMessage({ id, target: tNorm });
    });
}

export function renderOpticalStep() {
    if (!atelier.started) return;
    const med = MEDIA[atelier.mediumKey];

    if (atelier.dirtySolve) {
        normalizeTargetMeanOne(atelier.target64, atelier.tNorm);
        if (atelier.fleet) {
            atelier.crystal64.set(atelier.fleet.infer(atelier.tNorm, atelier.engine));
            atelier.lastInferMs = atelier.fleet.lastInferMs;
        }
        atelier.solver = 'neural';
        exactSeq++;
        atelier.dirtySolve = false;
        atelier.dirtyTrace = true;
    }
    if (atelier.dirtyTrace) {
        if (atelier.autoRefocus) {
            glassFor(atelier.crystal64, { ior: med.ior, lampX: atelier.lampX, lampY: atelier.lampY }, atelier.height64);
        } else {
            atelier.height64.set(atelier.crystal64);
        }
        atelier.engine.traceHeightfield(atelier.height64, {
            ior: med.ior,
            disp: med.disp,
            lampX: atelier.lampX,
            lampY: atelier.lampY,
        });
        atelier.match = computePearsonCorrelation(atelier.tNorm, atelier.engine.readLuma64());
        atelier.dirtyTrace = false;
        updateStats();
    }

    if (atelier.viewMode === '3d') {
        syncCanvasResolution(stage3dEl);
        atelier.engine.readAccumRgb512();
        atelier.stage3d.sync(atelier.height64, atelier.engine.accumHost, {
            ior: med.ior,
            lampX: atelier.lampX,
            lampY: atelier.lampY,
        });
    } else {
        syncCanvasResolution(benchCanvas);
        atelier.engine.composeToCanvas(benchCanvas, kernelCtx, {
            target64: atelier.tNorm,
            splitMode: atelier.viewMode === 'split' ? 1 : 0,
            lampX: atelier.lampX,
            lampY: atelier.lampY,
        });
    }
}

function wireUI() {
    document.getElementById('tool-paint').addEventListener('click', () => {
        atelier.tool = 'paint';
        document.getElementById('tool-paint').classList.add('active');
        document.getElementById('tool-erase').classList.remove('active');
    });
    document.getElementById('tool-erase').addEventListener('click', () => {
        atelier.tool = 'erase';
        document.getElementById('tool-erase').classList.add('active');
        document.getElementById('tool-paint').classList.remove('active');
    });
    document.getElementById('tool-mandala').addEventListener('click', (e) => {
        atelier.mandala = !atelier.mandala;
        e.currentTarget.classList.toggle('active', atelier.mandala);
    });
    document.getElementById('tool-clear').addEventListener('click', clearLight);

    ['s', 'm', 'l'].forEach((k) => {
        document.getElementById(`brush-${k}`).addEventListener('click', () => {
            atelier.brushKey = k;
            ['s', 'm', 'l'].forEach((x) => {
                document.getElementById(`brush-${x}`).classList.toggle('active', x === k);
            });
        });
    });

    document.getElementById('view-bench').addEventListener('click', () => setViewMode('bench'));
    document.getElementById('view-split').addEventListener('click', () => setViewMode('split'));
    document.getElementById('view-3d').addEventListener('click', () => setViewMode('3d'));

    Object.keys(MEDIA).forEach((k) => {
        document.getElementById(`med-${k}`).addEventListener('click', () => setMedium(k));
    });

    document.getElementById('btn-refocus').addEventListener('click', (e) => {
        atelier.autoRefocus = !atelier.autoRefocus;
        e.currentTarget.classList.toggle('active', atelier.autoRefocus);
        atelier.dirtyTrace = true;
    });
    document.getElementById('btn-exact').addEventListener('click', () => { exactSolve(); });

    ['lotus', 'constellation', 'wave', 'spiral', 'rings'].forEach((m) => {
        document.getElementById(`motif-${m}`).addEventListener('click', () => loadMotif(m));
    });

    // Pointer + Mouse interaction on 2D optical bench: Left-drag paints light, Right-drag tilts lamp
    let painting = false;
    let tiltingLamp = false;
    let lastRx = 0, lastRy = 0;
    let activeInput = null;

    const fadeHint = () => {
        const h = document.getElementById('atelier-hint');
        if (h) h.classList.add('faded');
    };

    const onBenchDown = (src, e) => {
        if (activeInput && activeInput !== src) return;
        activeInput = src;
        if (e.button === 2) {
            tiltingLamp = true;
            lastRx = e.clientX;
            lastRy = e.clientY;
            fadeHint();
            return;
        }
        if (e.button === 0) {
            painting = true;
            const hit = clientToBenchUV(e);
            if (hit) strokeLightAt(hit.u, hit.v);
            fadeHint();
        }
    };

    const onBenchMove = (src, e) => {
        if (atelier.viewMode === '3d') return;
        if (activeInput && activeInput !== src && (painting || tiltingLamp)) return;
        const hit = clientToBenchUV(e);
        if (hit && cursorRing) {
            const radPx = (BRUSH_RADII[atelier.brushKey] || 0.064) * hit.box.side;
            cursorRing.style.left = `${hit.lx}px`;
            cursorRing.style.top = `${hit.ly}px`;
            cursorRing.style.width = `${radPx * 2}px`;
            cursorRing.style.height = `${radPx * 2}px`;
            cursorRing.classList.remove('hidden');
        } else if (cursorRing) {
            cursorRing.classList.add('hidden');
        }
        if (painting && hit) {
            strokeLightAt(hit.u, hit.v);
        } else if (tiltingLamp) {
            const dx = (e.clientX - lastRx) / 260;
            const dy = (e.clientY - lastRy) / 260;
            lastRx = e.clientX;
            lastRy = e.clientY;
            atelier.lampX = Math.max(-0.42, Math.min(0.42, atelier.lampX + dx));
            atelier.lampY = Math.max(-0.42, Math.min(0.42, atelier.lampY + dy));
            atelier.dirtyTrace = true;
        }
    };

    const onBenchUp = (src) => {
        if (activeInput && activeInput !== src) return;
        painting = false;
        tiltingLamp = false;
        activeInput = null;
    };

    benchCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    benchCanvas.addEventListener('pointerdown', (e) => onBenchDown('ptr', e));
    benchCanvas.addEventListener('mousedown', (e) => onBenchDown('mouse', e));
    window.addEventListener('pointermove', (e) => onBenchMove('ptr', e));
    window.addEventListener('mousemove', (e) => onBenchMove('mouse', e));
    window.addEventListener('pointerup', () => onBenchUp('ptr'));
    window.addEventListener('mouseup', () => onBenchUp('mouse'));

    // Pointer + Mouse painting on the 3D crystal stage pedestal too
    let painting3d = false;
    stage3dEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        painting3d = true;
        const hit = atelier.stage3d.pickBenchUV(e);
        if (hit) strokeLightAt(hit.u, hit.v);
        fadeHint();
    });
    window.addEventListener('pointermove', (e) => {
        if (!painting3d || atelier.viewMode !== '3d') return;
        const hit = atelier.stage3d.pickBenchUV(e);
        if (hit) strokeLightAt(hit.u, hit.v);
    });
    window.addEventListener('pointerup', () => { painting3d = false; });

    window.addEventListener('resize', () => {
        syncCanvasResolution(benchCanvas);
        syncCanvasResolution(stage3dEl);
    });
}

export function startAtelier() {
    if (atelier.started) return atelier;
    benchCanvas = document.getElementById('bench-canvas');
    stage3dEl = document.getElementById('stage3d');
    cursorRing = document.getElementById('cursor-ring');
    splitLabels = document.getElementById('split-labels');

    syncCanvasResolution(benchCanvas);
    kernelCtx = benchCanvas.getContext('kernel');
    atelier.engine = new PhysicalOpticsEngine();
    // Without trained weights (a fresh checkout before tools/train_models.js) the bench still runs:
    // Exact Solve works, the neural solver is reported missing.
    const modelsDir = bro.resolvePath('models');
    if (bro.tensor?.available !== false && fs.existsSync(`${modelsDir}/transport_solver.safetensors`)) {
        atelier.fleet = new CausticModelFleet();
        atelier.fleet.loadAll(modelsDir);
    }
    atelier.stage3d = createCrystalStage('#stage3d');

    atelier.started = true;
    wireUI();
    loadMotif('lotus');
    renderOpticalStep();

    const loop = () => {
        renderOpticalStep();
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return atelier;
}

if (typeof globalThis.__ATELIER_MANUAL_BOOT === 'undefined') {
    startAtelier();
}
