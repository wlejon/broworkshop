// cognitive.js — Main-thread bridge to the non-blocking 3-level GPU neural
// Worker (officer_worker.js). Keeps the UI render thread 100% free of neural
// weight loading, GPU tensor execution, and backpropagation!

import { buildWorkerSnapshot, applyNeuralDirectives } from '/app/world.js';

export function createCognitiveBridge(world) {
    return {
        world,
        mode: 'booting', // 'booting' | 'gpu-worker' | 'offline'
        disabled: false,
        worker: null,
        workerReady: false,
        workerBusy: false,
        tickClock: 0,
        criticClock: 0,
        calls: 0,
        adaptations: 0,
        lastAdaptLoss: 0,
        params: 0,
        timings: { l1: 0, l2: 0, l3: 0 },
    };
}

export function startNeuralWorker(cog) {
    if (cog.disabled || cog.worker) return false;
    if (typeof Worker !== 'function') {
        cog.mode = 'offline';
        return false;
    }
    try {
        const modelsDir = bro.resolvePath('models');
        const w = new Worker(new URL('./officer_worker.js', import.meta.url), { type: 'module' });
        cog.worker = w;
        cog.workerBusy = true;
        w.onmessage = (e) => {
            const msg = e.data;
            if (!msg || !msg.type) return;
            if (msg.type === 'init_done') {
                cog.workerBusy = false;
                if (msg.ok) {
                    cog.workerReady = true;
                    cog.mode = 'gpu-worker';
                    cog.params = msg.params || 0;
                } else {
                    cog.mode = 'offline';
                }
            } else if (msg.type === 'tick_done') {
                cog.workerBusy = false;
                if (msg.skipped) return;
                cog.calls++;
                cog.timings = msg.timings;
                cog.adaptations = msg.adaptations || 0;
                cog.lastAdaptLoss = msg.lastAdaptLoss || 0;
                applyNeuralDirectives(cog.world, msg);
            } else if (msg.type === 'error') {
                cog.workerBusy = false;
            }
        };
        w.onerror = () => {
            cog.workerBusy = false;
            cog.workerReady = false;
            cog.mode = 'offline';
        };
        w.postMessage({ type: 'init', modelsDir });
        return true;
    } catch (_) {
        cog.mode = 'offline';
        return false;
    }
}

export function stopNeuralWorker(cog) {
    if (cog.worker) {
        try { cog.worker.terminate(); } catch (_) {}
        cog.worker = null;
        cog.workerReady = false;
        cog.workerBusy = false;
    }
}

export function stepCognitiveAsync(cog, dt) {
    if (cog.disabled || !cog.workerReady || !cog.worker || cog.workerBusy) return;
    cog.tickClock += dt;
    cog.criticClock += dt;
    if (cog.tickClock < 0.35) return;
    cog.tickClock = 0;

    const runCritic = cog.criticClock >= 2.2;
    if (runCritic) cog.criticClock = 0;

    cog.workerBusy = true;
    const snap = buildWorkerSnapshot(cog.world);
    cog.worker.postMessage({ type: 'tick', snap, runCritic });
}
