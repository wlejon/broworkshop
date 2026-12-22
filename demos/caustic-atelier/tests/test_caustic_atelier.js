// test_caustic_atelier.js — the neural inverse-optics solver against the solvers it replaces, on
// paintings it never trained on, traced through the real optics.

import { test, check, frames, clickOn, shot, done, waitRealtime } from "/lib/kit/test.js";
import { atelier, renderOpticalStep } from "/app/main.js";
import { CELL_COUNT, computePearsonCorrelation, normalizeTargetMeanOne } from "/app/optics_kernel.js";
import { refineTraced, REF_IOR, REF_THROW } from "/app/transport.js";
import { randomTarget } from "/app/targets.js";

function tracedMatch(t, h) {
    atelier.engine.traceHeightfield(h, { ior: REF_IOR, throwDist: REF_THROW });
    return computePearsonCorrelation(t, atelier.engine.readLuma64(new Float32Array(CELL_COUNT)));
}

test('boot: two networks load, the bench solves the opening motif, dock audit clean', () => {
    frames(6);
    renderOpticalStep();
    check(atelier.started, 'atelier started');
    check(atelier.fleet && atelier.fleet.loadedModels.length === 2, `expected 2 models, got ${atelier.fleet?.loadedModels?.length}`);
    const ms = atelier.fleet.benchmarkPureNeuralMs(40);
    console.log(`[caustic] ${atelier.fleet.totalParamCount()} params, two forward passes ${ms.toFixed(2)} ms, whole neural solve ${atelier.lastInferMs} ms, lotus match ${atelier.match.toFixed(4)}`);
    check(atelier.match > 0.95, `lotus traced match > 0.95 (${atelier.match.toFixed(4)})`);

    const c = document.getElementById('bench-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    check(Math.abs(c.width - Math.round(c.clientWidth * dpr)) <= 1, 'canvas at device resolution');
    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100, got ${audit.score}: ${JSON.stringify(audit.issues)}`);
    shot('lotus');
});

test('held-out paintings: the neural solve beats the traced solver it replaces at a fraction of its cost', () => {
    const targets = [];
    for (let k = 0; k < 10; k++) targets.push(randomTarget(500000 + k));
    let neural = 0, traced = 0, msN = 0, msT = 0;
    for (const t of targets) {
        const t0 = Date.now();
        const h = new Float32Array(atelier.fleet.infer(t, atelier.engine));
        msN += Date.now() - t0;
        neural += tracedMatch(t, h);
        const t1 = Date.now();
        const hT = refineTraced(atelier.engine, t, new Float32Array(CELL_COUNT), 32);
        msT += Date.now() - t1;
        traced += tracedMatch(t, hT);
    }
    neural /= targets.length; traced /= targets.length;
    console.log(`[caustic] held-out: neural match ${neural.toFixed(4)} in ${(msN / targets.length).toFixed(1)} ms, traced 32 iterations ${traced.toFixed(4)} in ${(msT / targets.length).toFixed(0)} ms`);
    check(neural > traced + 0.02, `neural (${neural.toFixed(4)}) should beat 32 traced iterations (${traced.toFixed(4)})`);
    check(neural > 0.96, `neural held-out match > 0.96 (${neural.toFixed(4)})`);
    // (15 times on a laptop's GPU, over 40 on a desktop's.)
    check(msN * 5 < msT, 'neural at under a fifth of the traced solver\'s time');
});

test('exact solve: the optimal-transport solver it was distilled from agrees, in seconds', () => {
    clickOn('#motif-constellation');
    frames(2);
    const neural = atelier.match;
    clickOn('#btn-exact');
    waitRealtime(() => atelier.solver === 'exact' && !atelier.dirtyTrace, 'exact solve', 60000, 50);
    frames(1);
    console.log(`[caustic] constellation: neural ${neural.toFixed(4)} in ${atelier.lastInferMs} ms, exact ${atelier.match.toFixed(4)} in ${(atelier.lastExactMs / 1000).toFixed(1)} s`);
    check(atelier.match > 0.97, `exact match > 0.97 (${atelier.match.toFixed(4)})`);
    check(neural > atelier.match - 0.03, `neural within 0.03 of exact (${neural.toFixed(4)} vs ${atelier.match.toFixed(4)})`);
    check(atelier.lastExactMs > 30 * atelier.lastInferMs, 'exact takes over 30x the neural solve');
    shot('constellation_exact');
});

test('medium and lamp: the glass re-cut for diamond and a tilted lamp keeps the picture', () => {
    clickOn('#motif-lotus');
    frames(2);
    const base = atelier.match;
    clickOn('#med-diamond');
    atelier.lampX = 0.3; atelier.lampY = -0.2; atelier.dirtyTrace = true;
    frames(2);
    const refocused = atelier.match;
    clickOn('#btn-refocus');
    frames(2);
    const raw = atelier.match;
    console.log(`[caustic] lotus: crystal ${base.toFixed(4)}, diamond + tilted lamp re-cut ${refocused.toFixed(4)}, not re-cut ${raw.toFixed(4)}`);
    check(refocused > base - 0.01, 're-cut glass keeps the match');
    check(raw < refocused - 0.2, 'uncompensated glass loses the picture');
    clickOn('#btn-refocus');
    clickOn('#view-split');
    frames(2);
    shot('compare_diamond');
    clickOn('#med-crystal');
    clickOn('#view-bench');
    atelier.lampX = 0; atelier.lampY = 0; atelier.dirtyTrace = true;
});

test('painting: strokes on a blank bench are solved as they land', () => {
    clickOn('#tool-clear');
    frames(1);
    const c = document.getElementById('bench-canvas');
    const r = c.getBoundingClientRect();
    const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.48;
    mouseDown(cx - 120, cy, 0);
    for (let i = 0; i <= 12; i++) { mouseMove(cx - 120 + i * 20, cy + Math.sin(i * 0.6) * 60); frames(1); }
    mouseUp(cx + 120, cy, 0);
    frames(2);
    const t = normalizeTargetMeanOne(atelier.target64, new Float32Array(CELL_COUNT));
    let peak = 0;
    for (const v of t) peak = Math.max(peak, v);
    console.log(`[caustic] painted stroke: peak ${peak.toFixed(2)}x mean, match ${atelier.match.toFixed(4)}`);
    check(peak > 2, 'the stroke is on the target');
    check(atelier.match > 0.9, `stroke match > 0.9 (${atelier.match.toFixed(4)})`);
    shot('painted_stroke');
    clickOn('#motif-spiral');
    clickOn('#view-3d');
    frames(4);
    shot('spiral_3d');
    clickOn('#view-bench');
});

done('caustic-atelier');
