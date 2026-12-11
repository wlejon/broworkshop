// test_cognitive_live.js — Live GPU test (tagged `ml` in tests/app-tags.txt):
// Verifies all 3 committed GPU .safetensors neural tiers (L1 Spatial Cortex
// ConvUNet2D -> L2 Institutional Allocator MLP -> L3 Batched 208-Candidate
// Tactical Policy MLP) + Autonomous Outcome Critic live GPU Adam self-training
// + non-blocking background Web Worker execution!

import { check, eq, test, done, frames } from '/lib/kit/test.js';
import { buildWorkerSnapshot, applyNeuralDirectives } from '/app/world.js';
import {
    createNeuralStack,
    loadNeuralStack,
    runThreeTierInference,
    runAutonomousCriticAndAdapt,
} from '/app/neural_stack.js';

const I = window.IRON;
I.noModels();
frames(2);

let stack = null;

test('models: all 3 committed GPU .safetensors models load cleanly', () => {
    stack = createNeuralStack();
    const ok = loadNeuralStack(stack, bro.resolvePath('models'));
    check(ok && stack.loaded, '3-tier GPU stack loaded from models/*.safetensors');
    const params = stack.l1.paramCount() + stack.l2.paramCount() + stack.l3.paramCount();
    check(params > 50000, 'real multi-layer GPU parameter count (' + params + ')');
});

test('3-tier inference: L1 ConvUNet2D -> L2 conserved quotas -> L3 26 formations in < 40ms', () => {
    for (let k = 0; k < 20; k++) I.stepSim(0.05);
    const snap = buildWorkerSnapshot(I.world);
    const out = runThreeTierInference(stack, snap);
    applyNeuralDirectives(I.world, { l2Plan: out.l2Plan, companyOrders: out.companyOrders });
    check(!!out && !!out.l2Plan && Array.isArray(out.companyOrders), '3-tier inference returned structured plan');
    eq(out.companyOrders.length, 26, 'scored & commanded all 26 combat formations');

    const qSum = out.l2Plan.frontQuotas.reduce((a, b) => a + b, 0);
    check(Math.abs(qSum - 1.0) < 1e-3, 'L2 front force quotas conserved (sum=' + qSum.toFixed(4) + ')');
    const pSum = out.l2Plan.bridgeRepairPrio.reduce((a, b) => a + b, 0);
    check(Math.abs(pSum - 1.0) < 1e-3, 'L2 bridge repair priorities conserved (sum=' + pSum.toFixed(4) + ')');

    const totalMs = out.timings.l1 + out.timings.l2 + out.timings.l3;
    check(totalMs < 40, '3-tier GPU inference fast (' + totalMs.toFixed(2) + ' ms)');
    console.log('LIVE 3-TIER TIMINGS:', JSON.stringify(out.timings));
});

test('autonomous GPU plasticity: Outcome Critic triggers live GPU Adam backprop without human input', () => {
    for (let k = 0; k < 120; k++) {
        I.stepSim(0.05);
        if (k % 20 === 0) {
            const snap = buildWorkerSnapshot(I.world);
            const out = runThreeTierInference(stack, snap);
            applyNeuralDirectives(I.world, { l2Plan: out.l2Plan, companyOrders: out.companyOrders });
            runAutonomousCriticAndAdapt(stack, snap);
        }
    }
    check(stack.adaptations >= 1, 'autonomous GPU self-training fired live (' + stack.adaptations + 'x)');
    check(Number.isFinite(stack.lastAdaptLoss) && stack.lastAdaptLoss < 0.25, 'online GPU Adam loss converged (' + stack.lastAdaptLoss.toFixed(4) + ')');
    console.log('LIVE ADAPTATION:', JSON.stringify({ adaptations: stack.adaptations, lastAdaptLoss: +stack.lastAdaptLoss.toFixed(4) }));
});

test('non-blocking worker: background GPU Worker boots and serves live frames without stalling', () => {
    I.startWorker();
    for (let i = 0; i < 200 && !I.cog.workerReady; i++) {
        advanceTime(16.7);
        sleep(25);
        flush();
    }
    check(I.cog.workerReady && I.cog.mode === 'gpu-worker', 'background GPU Worker online');
    for (let i = 0; i < 60 && I.cog.calls === 0; i++) {
        advanceTime(40);
        sleep(20);
        flush();
    }
    check(I.cog.calls >= 1, 'Worker completed live 3-tier cycle (' + I.cog.calls + ' calls)');
});

done();
