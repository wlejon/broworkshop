// test_aether_duel.js — the neural planner (0.4 s of lookahead, the position value network judging
// the rest) against the scripted team and against the full two-second planner, and the value field
// against the Monte Carlo search it replaces.

import { test, check, frames, clickOn, shot, done } from "/lib/kit/test.js";
import { duel, stepDuelFrame, stepDuelTick, setMode, setArena } from "/app/main.js";
import { resetFaceoff } from "/app/sim.js";
import { valueGrid, snapshot, FIELD_N, DECIDE_EVERY } from "/app/tactics.js";

function playSeconds(mode, arena, seconds) {
    setArena(arena);
    setMode(mode);
    const st = duel.state;
    st.scoreCyan = 0; st.scoreAmber = 0;
    resetFaceoff(st, 1);
    let decideMs = 0, plannerMs = 0, plans = 0;
    for (let t = 0; t < seconds * 60; t++) {
        stepDuelTick();
        if (duel.tick % DECIDE_EVERY === 1) {
            decideMs += duel.fleet.lastDecideMs;
            if (mode === 'nvp') plannerMs += duel.plannerMs;
            plans++;
        }
    }
    return { cyan: st.scoreCyan, amber: st.scoreAmber, decideMs: decideMs / plans, plannerMs: plannerMs / plans };
}

function corr(a, b) {
    let ma = 0, mb = 0;
    for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; }
    ma /= a.length; mb /= b.length;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return n / Math.sqrt(da * db + 1e-12);
}

test('boot: two networks load, the arena renders, dock audit clean', () => {
    frames(6);
    stepDuelFrame();
    check(duel.started, 'aether-duel started');
    check(duel.fleet && duel.fleet.loadedModels.length === 2, `expected 2 models, got ${duel.fleet?.loadedModels?.length}`);
    console.log(`[aether] ${duel.fleet.totalParamCount()} params, both networks ${duel.fleet.benchmarkPureNeuralMs(40).toFixed(2)} ms`);
    const c = document.getElementById('arena-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    check(Math.abs(c.width - Math.round(c.clientWidth * dpr)) <= 1, 'canvas at device resolution');
    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100, got ${audit.score}: ${JSON.stringify(audit.issues)}`);
    shot('boot');
});

test('strength: the neural planner outscores the scripted team on every arena', () => {
    let cy = 0, am = 0, ms = 0;
    for (const arena of ['classic', 'prisms', 'well']) {
        const r = playSeconds('nvs', arena, 60);
        console.log(`[aether] neural vs script, ${arena}, 60 s: ${r.cyan}-${r.amber}`);
        check(r.cyan > r.amber, `${arena}: neural should outscore the script (${r.cyan}-${r.amber})`);
        cy += r.cyan; am += r.amber; ms += r.decideMs / 3;
    }
    console.log(`[aether] neural vs script total ${cy}-${am}, ${ms.toFixed(1)} ms a team decision`);
    check(cy >= 4 * Math.max(1, am), `neural should score at least 4x the script (${cy}-${am})`);
});

test('search: the neural planner beats the full planner at a third of its cost', () => {
    let cy = 0, am = 0, nn = 0, full = 0;
    for (const arena of ['classic', 'prisms']) {
        const r = playSeconds('nvp', arena, 60);
        console.log(`[aether] neural vs full planner, ${arena}, 60 s: ${r.cyan}-${r.amber}`);
        cy += r.cyan; am += r.amber; nn += r.decideMs / 2; full += r.plannerMs / 2;
    }
    console.log(`[aether] neural vs full planner total ${cy}-${am}; neural ${nn.toFixed(1)} ms a team decision, full ${full.toFixed(1)} ms`);
    check(cy > am, `the neural planner should outscore the full planner (${cy}-${am})`);
    check(full > 2.5 * nn, 'the full planner costs over 2.5x the neural one');
    setMode('nvs');
});

test('value field: the network\'s Tactical Vision matches the Monte Carlo search', () => {
    setArena('prisms');
    for (let i = 0; i < 90; i++) stepDuelTick();
    // The search against itself (drops at other offsets) is the most agreement there is to have.
    let c = 0, self = 0, mcMs = 0, nnMs = 0;
    for (let k = 0; k < 3; k++) {
        for (let i = 0; i < 40; i++) stepDuelTick();
        const t0 = Date.now();
        const mc = new Float32Array(valueGrid(duel.state));
        mcMs += Date.now() - t0;
        const mc2 = valueGrid(duel.state, undefined, [-0.3, 0.1]);
        const t1 = Date.now();
        const nn = duel.fleet.valueField(duel.state);
        nnMs += Date.now() - t1;
        c += corr(nn, mc) / 3;
        self += corr(mc2, mc) / 3;
    }
    console.log(`[aether] value field vs Monte Carlo: correlation ${c.toFixed(3)} (the search against itself ${self.toFixed(3)}), network ${(nnMs / 3).toFixed(1)} ms, search ${(mcMs / 3).toFixed(0)} ms`);
    check(c > 0.6, `value field correlation > 0.6 (${c.toFixed(3)})`);
    check(c > 0.8 * self, `over 80% of the search's agreement with itself (${c.toFixed(3)} vs ${self.toFixed(3)})`);
    // (How many times depends on how the machine's GPU and CPU compare: 90 on an M2 Pro.)
    check(mcMs > 40 * nnMs, `the search costs over 40x the network (${(mcMs / nnMs).toFixed(0)}x)`);
    check(FIELD_N * FIELD_N === duel.fleet.field.length, 'field covers the grid');
    stepDuelFrame();
    shot('vision_prisms');
});

test('gravity well and co-op: dragging the well reshapes the field; co-op dock clean', () => {
    clickOn('#arena-well');
    frames(4);
    stepDuelFrame();
    const before = snapshot(duel.state);
    const c = document.getElementById('arena-canvas');
    const x0 = c.clientWidth * 0.5, y0 = c.clientHeight * 0.48;
    mouseDown(x0, y0, 0);
    mouseMove(x0 + 220, y0 - 90);
    mouseUp(x0 + 220, y0 - 90, 0);
    check(Math.hypot(duel.state.wellX - before.wellX, duel.state.wellY - before.wellY) > 3, 'dragging moves the well');
    // The same position with the well where it was and where it was dragged to: the network should
    // agree with the search for the well where it is, more than with the search for where it was.
    const moved = snapshot(before);
    moved.wellX = duel.state.wellX; moved.wellY = duel.state.wellY;
    const mcWas = new Float32Array(valueGrid(before)), mcNow = valueGrid(moved);
    const nnNow = duel.fleet.valueField(moved);
    const now = corr(nnNow, mcNow), was = corr(nnNow, mcWas), mcmc = corr(mcNow, mcWas);
    console.log(`[aether] well moved to (${moved.wellX.toFixed(1)}, ${moved.wellY.toFixed(1)}): network vs search for the well there ${now.toFixed(3)}, for where it was ${was.toFixed(3)} (the search's fields for the two wells ${mcmc.toFixed(3)})`);
    check(now > was + 0.05, 'the field follows the well');
    frames(2);
    for (let i = 0; i < 30; i++) stepDuelFrame();
    shot('gravity_well');

    clickOn('#arena-prisms');
    clickOn('#mode-coop');
    mouseMove(c.clientWidth * 0.62, c.clientHeight * 0.42);
    frames(8);
    stepDuelFrame();
    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `co-op audit 100 (${audit.score})`);
    shot('coop_prisms');
});

done('aether-duel');
