// tools/train_models.js — trains Aether Duel's two networks in bro-headless on bro.tensor.
//   bro-headless --grant files demos/aether-duel demos/aether-duel/tools/train_models.js
//       [values=N] [steps=N] [fields=N] [fieldSteps=N] [verify=seconds] [only=field]
// Position value: positions where the neural planner asks for values (tactics.js valueSamples, on a
// pool of Workers), each labelled with one two-second rollout from both sides; the network learns
// the expected outcome. Value field: Monte Carlo grids (tactics.js valueGrid) of positions from
// base-policy and neural-planner matches (the well moved every five seconds), cached in the app's cache dir, trained with the arenas'
// half-turn symmetry. only=field keeps the trained position value network.
// Verification: the field against held-out grids, and the neural planner against the base policy,
// the full planner, the same short search with a hand-written leaf score, and the scripted team.

import { ensureTensorReady, loadModelSafetensors } from "/lib/bro-nn.js";
import { ARENA_W, ARENA_H, createMatchState, stepMatch, computeScriptedTeamActions } from "/app/sim.js";
import {
    MOVES, AIMS, PATH_TICKS, GOAL_REWARD, FIELD_N, VALUE_FEATURES,
    discPath, baseDecisions, controlAction, planTeam, snapshot,
} from "/app/tactics.js";
import { AetherFleet, FIELD_IN, LEAF_TICKS, packField } from "/app/fleet.js";
import { duel } from "/app/main.js";

duel.started = false; // the page's own match loop stays out of the way

const arg = Object.fromEntries((bro.app?.argv ?? []).map((a) => a.split('=')));
const VALUES = +(arg.values ?? 240000);        // positions, each labelled from both sides
const STEPS = +(arg.steps ?? 20000);
const FIELD_STATES = +(arg.fields ?? 4000);
const FIELD_STEPS = +(arg.fieldSteps ?? 8000);
const VERIFY_S = +(arg.verify ?? 120);         // seconds per arena of each verification match
const WORKERS = 24;
const FC = FIELD_N * FIELD_N;
const fs = require('fs');
const cacheDir = bro.app?.cacheDir || bro.resolvePath('.');

ensureTensorReady();
const g = bro.tensor;
const fleet = new AetherFleet();

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
}
const rng = makeRng(20261128);

// ---- Worker pool ------------------------------------------------------------------------------
const pool = [];
for (let i = 0; i < WORKERS; i++) pool.push(new Worker(bro.resolvePath('plan_worker.js'), { type: 'module' }));

// Run jobs on the pool, pumping the event loop until every reply is in.
function runJobs(jobs, onReply) {
    let next = 0, done = 0;
    const t0 = Date.now();
    const feed = (w) => { if (next < jobs.length) { const id = next++; w.postMessage({ id, ...jobs[id] }); } };
    for (const w of pool) {
        w.onmessage = (e) => { feed(w); onReply(e.data.id, e.data); done++; };
        w.onerror = (e) => console.log(`[pool] worker error ${e.message}`);
        feed(w);
    }
    while (done < jobs.length) { advanceTime(16); wallSleep(2); }
    return (Date.now() - t0) / 1000;
}

// only=field: keep the trained position value network, retrain the field (on cached grids).
const ONLY_FIELD = arg.only === 'field';
if (ONLY_FIELD) loadModelSafetensors(bro.resolvePath('models/position_value.safetensors'), fleet.models.value, 'value');

// ---- Position value ---------------------------------------------------------------------------
if (!ONLY_FIELD) {
    const CHUNK = 2000;
    const jobs = [];
    for (let i = 0; i < VALUES / CHUNK; i++) jobs.push({ kind: 'values', seed: 9001 + i * 7919, count: CHUNK, leafTicks: LEAF_TICKS });
    const rows = 2 * jobs.length * CHUNK;
    const X = new Float32Array(rows * VALUE_FEATURES), Y = new Float32Array(rows);
    const secs = runJobs(jobs, (id, r) => {
        X.set(r.X, id * 2 * CHUNK * VALUE_FEATURES);
        Y.set(r.Y, id * 2 * CHUNK);
    });
    let ms = 0;
    for (const y of Y) ms += y * y / rows;
    console.log(`[value] ${rows} labelled positions in ${secs.toFixed(0)} s, outcome mean square ${ms.toFixed(3)}`);

    const B = 512, HOLD = 4000, TRAIN = rows - HOLD;
    const model = fleet.models.value;
    const xH = new Float32Array(B * VALUE_FEATURES), yH = new Float32Array(B);
    const xT = g.createTensor(B, VALUE_FEATURES, 'fp32'), yT = g.createTensor(B, 1, 'fp32'), dY = g.createTensor(B, 1, 'fp32');
    let ema = 0;
    for (let step = 1; step <= STEPS; step++) {
        for (let b = 0; b < B; b++) {
            const r = (rng() * TRAIN) | 0;
            xH.set(X.subarray(r * VALUE_FEATURES, (r + 1) * VALUE_FEATURES), b * VALUE_FEATURES);
            yH[b] = Y[r];
        }
        xT.upload(xH); yT.upload(yH);
        const lr = 2e-5 + 0.5 * (1e-3 - 2e-5) * (1 + Math.cos(Math.PI * (step - 1) / STEPS));
        const pred = model.forward(xT, B, true);
        const loss = g.mseVecForward(pred, yT);
        g.mseVecBackward(pred, yT, dY);
        model.backward(dY);
        model.stepAdam(lr, step);
        ema = ema === 0 ? loss : ema * 0.98 + loss * 0.02;
        if (step % 2000 === 0) console.log(`[train value] step ${step}/${STEPS} loss=${ema.toExponential(3)}`);
    }
    g.sync();
    // Held-out loss against single rollouts (the noise floor is in there too).
    let hl = 0;
    for (let i = TRAIN; i + B <= rows; i += B) {
        xT.upload(X.subarray(i * VALUE_FEATURES, (i + B) * VALUE_FEATURES));
        const p = new Float32Array(B);
        model.forward(xT, B, false).download(p);
        for (let b = 0; b < B; b++) hl += (p[b] - Y[i + b]) ** 2;
    }
    console.log(`[verify] value held-out mean square error ${(hl / (Math.floor(HOLD / B) * B)).toFixed(3)} (outcomes ${ms.toFixed(3)})`);
}

// ---- Value field ----------------------------------------------------------------------------------
// Positions from matches against the base policy or the script: Cyan on the base policy (random
// options mixed in), or with `neural`, on the neural planner, as the app plays.
function playForStates(count, neural = false) {
    const out = [];
    const path = new Float32Array(PATH_TICKS * 2);
    const dec = [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]]];
    let match = 0;
    while (out.length < count) {
        const arena = match % 3;
        const scripted = neural || (match / 3 | 0) % 2 === 0;
        const st = createMatchState(arena, 'nvs', 1000 + match * 7919 + (neural ? 1 : 0));
        match++;
        for (let t = 0; t < 60 * 60 && out.length < count; t++) {
            // The well moves every five seconds, anywhere the app lets it be dragged.
            if (arena === 2 && t % 300 === 0) {
                st.wellX = (rng() * 2 - 1) * (ARENA_W - 2.5); st.wellY = (rng() * 2 - 1) * (ARENA_H - 2.0);
            }
            discPath(st, path);
            if (t % 6 === 0) for (const team of [0, 1]) {
                if (neural && team === 0) { dec[0] = fleet.decide(st, [0]).decisions[0]; continue; }
                baseDecisions(st, team, path, PATH_TICKS, dec[team]);
                for (let k = 0; k < 3; k++) if (rng() < 0.15) dec[team][k] = [(rng() * MOVES.length) | 0, (rng() * AIMS.length) | 0];
            }
            const acts = [0, 1].map((team) => [0, 1, 2].map((k) => controlAction(st, team, team * 3 + k, dec[team][k][0], dec[team][k][1], path, PATH_TICKS)));
            stepMatch(st, acts[0], scripted ? computeScriptedTeamActions(st, 1) : acts[1], 1 / 60);
            if (t % 37 === 20) out.push(snapshot(st));
        }
    }
    return out;
}

// The arenas are symmetric under a half turn: turning a position about the centre and swapping the
// teams turns Cyan's value field about the centre and negates it.
function halfTurn(s) {
    const t = JSON.parse(JSON.stringify(s));
    for (const d of t.drones) { d.x = -d.x; d.y = -d.y; d.vx = -d.vx; d.vy = -d.vy; }
    t.drones = [...t.drones.slice(3), ...t.drones.slice(0, 3)];
    t.wellX = -t.wellX; t.wellY = -t.wellY;
    return t;
}

{
    // The Monte Carlo grids are cached (about 4 s each); delete the cache files to regather.
    const fieldCache = `${cacheDir}/aether_field_${FIELD_STATES}_v5`;
    let picks;
    const FY = new Float32Array(FIELD_STATES * FC);
    if (fs.existsSync(`${fieldCache}.json`)) {
        picks = JSON.parse(fs.readFileSync(`${fieldCache}.json`, 'utf8'));
        const buf = fs.readFileSync(`${fieldCache}.bin`);
        FY.set(new Float32Array(buf.buffer, buf.byteOffset, FIELD_STATES * FC));
        console.log(`[field] ${FIELD_STATES} Monte Carlo grids from ${fieldCache}`);
    } else {
        // Half from base-policy play, half from the neural planner's (interleaved, so the held-out
        // tail has both).
        const t0 = Date.now();
        const a = playForStates(FIELD_STATES >> 1), b = playForStates(FIELD_STATES - (FIELD_STATES >> 1), true);
        picks = [];
        for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) picks.push(a[i]); if (i < b.length) picks.push(b[i]); }
        console.log(`[field] ${picks.length} positions in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
        const secs = runJobs(picks.map((s) => ({ kind: 'field', state: s })), (id, r) => {
            for (let i = 0; i < FC; i++) FY[id * FC + i] = r.field[i] / GOAL_REWARD;
        });
        console.log(`[field] ${FIELD_STATES} Monte Carlo grids in ${secs.toFixed(0)} s (${(secs * 1000 * WORKERS / FIELD_STATES).toFixed(0)} ms each)`);
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(`${fieldCache}.json`, JSON.stringify(picks));
        fs.writeFileSync(`${fieldCache}.bin`, new Uint8Array(FY.buffer));
    }
    const turned = picks.map(halfTurn);
    // Held out: every twentieth run of 200 positions (whole matches, so nothing held out shares a
    // match with what is trained on, and all three arenas are in it).
    const held = (k) => ((k / 200) | 0) % 20 === 19;
    const trainIdx = [], heldIdx = [];
    for (let k = 0; k < FIELD_STATES; k++) (held(k) ? heldIdx : trainIdx).push(k);
    const B = 16;
    const model = fleet.models.field;
    const xH = new Float32Array(B * FIELD_IN * FC), yH = new Float32Array(B * FC);
    const xT = g.createTensor(B, FIELD_IN * FC, 'fp32'), yT = g.createTensor(B, FC, 'fp32'), dY = g.createTensor(B, FC, 'fp32');
    let ema = 0;
    for (let step = 1; step <= FIELD_STEPS; step++) {
        for (let b = 0; b < B; b++) {
            const k = trainIdx[(rng() * trainIdx.length) | 0];
            const y = FY.subarray(k * FC, (k + 1) * FC);
            if (rng() < 0.5) {
                packField(picks[k], xH, b * FIELD_IN * FC);
                yH.set(y, b * FC);
            } else {
                packField(turned[k], xH, b * FIELD_IN * FC);
                for (let i = 0; i < FC; i++) yH[b * FC + i] = -y[FC - 1 - i];
            }
        }
        xT.upload(xH); yT.upload(yH);
        const lr = 3e-5 + 0.5 * (2e-3 - 3e-5) * (1 + Math.cos(Math.PI * (step - 1) / FIELD_STEPS));
        const pred = model.forward(xT, B, FIELD_N, FIELD_N, true);
        const loss = g.mseVecForward(pred, yT);
        g.mseVecBackward(pred, yT, dY);
        model.backward(dY);
        model.stepAdam(lr, step);
        ema = ema === 0 ? loss : ema * 0.98 + loss * 0.02;
        if (step % 1000 === 0) console.log(`[train field] step ${step}/${FIELD_STEPS} loss=${ema.toExponential(3)}`);
    }
    g.sync();
    // Held-out: correlation of the network's field with the Monte Carlo one.
    const corr = [0, 0, 0], count = [0, 0, 0];
    for (const k of heldIdx) {
        const out = fleet.valueField(picks[k]);
        const y = FY.subarray(k * FC, (k + 1) * FC);
        let ma = 0, mb = 0;
        for (let i = 0; i < FC; i++) { ma += out[i]; mb += y[i]; }
        ma /= FC; mb /= FC;
        let num = 0, da = 0, db = 0;
        for (let i = 0; i < FC; i++) { num += (out[i] - ma) * (y[i] - mb); da += (out[i] - ma) ** 2; db += (y[i] - mb) ** 2; }
        corr[picks[k].arenaId] += num / Math.sqrt(da * db + 1e-12);
        count[picks[k].arenaId]++;
    }
    const all = corr.reduce((a, b) => a + b) / heldIdx.length;
    console.log(`[verify] value field vs Monte Carlo on ${heldIdx.length} held-out positions: mean correlation ${all.toFixed(3)} (classic ${(corr[0] / count[0]).toFixed(3)}, prisms ${(corr[1] / count[1]).toFixed(3)}, well ${(corr[2] / count[2]).toFixed(3)})`);
}

fleet.saveAll(bro.resolvePath('models'));

// ---- Verification: play -----------------------------------------------------------------------
function play(cyan, amber, arena, seed, seconds) {
    const st = createMatchState(arena, 'nvs', seed);
    const dec = [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]]];
    const ms = [0, 0], plans = [0, 0];
    const path = new Float32Array(PATH_TICKS * 2);
    for (let t = 0; t < seconds * 60; t++) {
        discPath(st, path);
        if (t % 6 === 0) for (const [team, who] of [[0, cyan], [1, amber]]) {
            const t0 = Date.now();
            if (who === 'neural') dec[team] = fleet.decide(st, [team]).decisions[team];
            else if (who === 'planner') dec[team] = planTeam(st, team).choice;
            else if (who === 'short') dec[team] = planTeam(st, team, { horizon: LEAF_TICKS }).choice;
            else if (who === 'base') baseDecisions(st, team, path, PATH_TICKS, dec[team]);
            ms[team] += Date.now() - t0; plans[team]++;
        }
        const acts = [0, 1].map((team) => [0, 1, 2].map((k) => controlAction(st, team, team * 3 + k, dec[team][k][0], dec[team][k][1], path, PATH_TICKS)));
        stepMatch(st, acts[0], amber === 'script' ? computeScriptedTeamActions(st, 1) : acts[1], 1 / 60);
    }
    return { cyan: st.scoreCyan, amber: st.scoreAmber, ms: ms.map((v, i) => v / Math.max(1, plans[i])) };
}
// 'short' is the neural planner's search with the hand-written position score at its leaves in place
// of the network: what the network adds.
for (const [cyan, amber] of ONLY_FIELD ? [] : [['base', 'script'], ['planner', 'script'], ['short', 'script'], ['neural', 'script'], ['neural', 'planner'], ['neural', 'short']]) {
    let c = 0, a = 0, m0 = 0, m1 = 0;
    for (const arena of [0, 1, 2]) {
        const r = play(cyan, amber, arena, 777 + arena, VERIFY_S);
        c += r.cyan; a += r.amber; m0 += r.ms[0] / 3; m1 += r.ms[1] / 3;
    }
    console.log(`[verify] ${cyan} vs ${amber}, 3 x ${VERIFY_S} s: ${c}-${a} (${cyan} ${m0.toFixed(1)} ms a team decision${amber === 'script' ? '' : `, ${amber} ${m1.toFixed(1)} ms`})`);
}

for (const w of pool) w.terminate();
console.log(`[summary] params=${fleet.totalParamCount()}, both networks ${fleet.benchmarkPureNeuralMs(40).toFixed(2)} ms`);
