// officer_worker.js — Dedicated background Web Worker executing all 3
// cooperating GPU neural tiers (L1 Spatial Cortex ConvUNet2D -> L2 Institutional
// Allocator MLP -> L3 Batched 208-Candidate Tactical Policy MLP) + Autonomous
// Outcome Critic & Live GPU Adam Self-Training completely off the render thread!

import {
    createNeuralStack,
    loadNeuralStack,
    runThreeTierInference,
    runAutonomousCriticAndAdapt,
} from '/app/neural_stack.js';

let stack = null;

function handleInit(msg) {
    try {
        const t0 = performance.now();
        stack = createNeuralStack();
        loadNeuralStack(stack, msg.modelsDir);
        self.postMessage({
            type: 'init_done',
            ok: true,
            loadMs: performance.now() - t0,
            params: stack.l1.paramCount() + stack.l2.paramCount() + stack.l3.paramCount(),
        });
    } catch (e) {
        self.postMessage({ type: 'init_done', ok: false, reason: e && e.message ? e.message : String(e) });
    }
}

function handleTick(msg) {
    if (!stack || !stack.loaded) {
        self.postMessage({ type: 'tick_done', skipped: true });
        return;
    }
    const res = runThreeTierInference(stack, msg.snap);
    let adaptRes = null;
    if (msg.runCritic) {
        adaptRes = runAutonomousCriticAndAdapt(stack, msg.snap);
    }
    self.postMessage({
        type: 'tick_done',
        l2Plan: res.l2Plan,
        companyOrders: res.companyOrders,
        timings: res.timings,
        adapt: adaptRes,
        adaptations: stack.adaptations,
        lastAdaptLoss: stack.lastAdaptLoss,
    });
}

self.onmessage = (e) => {
    const msg = e.data;
    if (!msg || !msg.type) return;
    try {
        if (msg.type === 'init') handleInit(msg);
        else if (msg.type === 'tick') handleTick(msg);
    } catch (err) {
        self.postMessage({ type: 'error', message: err && err.message ? err.message : String(err) });
    }
};
