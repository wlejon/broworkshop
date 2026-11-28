// tools/train_models.js — trains Caustic Atelier's two networks in bro-headless on bro.tensor.
//   bro-headless --grant files demos/caustic-atelier demos/caustic-atelier/tools/train_models.js
// Teacher: the exact solver (transport.js), Sinkhorn on a pool of Workers then 12 traced
// refinements, over random light paintings (targets.js); the set is cached in the app's cache dir.
// Both networks train under the bench's 8 symmetries (flips and transpose), exact for the tracer.

import { ensureTensorReady } from "/lib/bro-nn.js";
import { GRID_N, CELL_COUNT, PhysicalOpticsEngine, computePearsonCorrelation } from "/app/optics_kernel.js";
import { refineTraced, REF_IOR, REF_THROW } from "/app/transport.js";
import { randomTarget, makeRng } from "/app/targets.js";
import {
    CausticModelFleet, MODEL_SPECS, RHO_STD, negLaplacian, packTransport, packRefine,
} from "/app/fleet.js";

const fs = require('fs');

// Optional arguments after the script: set=N (paintings), steps=N (per network).
const arg = Object.fromEntries((bro.app?.argv ?? []).map((a) => a.split('=')));
const NUM = +(arg.set ?? 4000);
const HOLD = Math.min(200, NUM >> 3);  // the last HOLD paintings are never trained on
const WORKERS = 24;
const TEACHER_REFINE = 12;
const BATCH = 16;
const STEPS = +(arg.steps ?? 8000);
const C = CELL_COUNT;

ensureTensorReady();
const g = bro.tensor;
const engine = new PhysicalOpticsEngine();

// ---- Teacher set ---------------------------------------------------------------------------
const cacheDir = bro.app?.cacheDir || bro.resolvePath('.');
const cachePath = `${cacheDir}/caustic_teacher_${NUM}_r${TEACHER_REFINE}.bin`;
const targets = new Float32Array(NUM * C);
const heights = new Float32Array(NUM * C);

function buildTeacherSet() {
    for (let k = 0; k < NUM; k++) randomTarget(k, targets.subarray(k * C, (k + 1) * C));
    const pool = [];
    let next = 0, done = 0;
    const t0 = Date.now();
    const feed = (w) => {
        if (next >= NUM) return;
        const k = next++;
        w.postMessage({ id: k, target: targets.slice(k * C, (k + 1) * C) });
    };
    for (let i = 0; i < WORKERS; i++) {
        const w = new Worker(bro.resolvePath('sinkhorn_worker.js'), { type: 'module' });
        w.onmessage = (e) => {
            const k = e.data.id;
            feed(w);
            const H = heights.subarray(k * C, (k + 1) * C);
            H.set(e.data.height);
            refineTraced(engine, targets.subarray(k * C, (k + 1) * C), H, TEACHER_REFINE);
            done++;
            if (done % 200 === 0) console.log(`[teacher] ${done}/${NUM} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
        };
        w.onerror = (e) => console.log(`[teacher] worker error ${e.message}`);
        pool.push(w);
        feed(w);
    }
    // Pump the event loop (worker replies arrive in advanceTime) for as long as the set takes.
    while (done < NUM) {
        advanceTime(16);
        wallSleep(4);
    }
    for (const w of pool) w.terminate();
    const out = new Uint8Array(2 * NUM * C * 4);
    out.set(new Uint8Array(targets.buffer), 0);
    out.set(new Uint8Array(heights.buffer), NUM * C * 4);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cachePath, out);
    console.log(`[teacher] ${NUM} exact solves in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${cachePath}`);
}

if (fs.existsSync(cachePath)) {
    const buf = fs.readFileSync(cachePath);
    const all = new Float32Array(buf.buffer, buf.byteOffset, 2 * NUM * C);
    targets.set(all.subarray(0, NUM * C));
    heights.set(all.subarray(NUM * C));
    console.log(`[teacher] loaded ${NUM} exact solves from ${cachePath}`);
} else {
    buildTeacherSet();
}

const rhoStar = new Float32Array(NUM * C);
let rs = 0;
for (let k = 0; k < NUM; k++) {
    const r = negLaplacian(heights.subarray(k * C, (k + 1) * C), rhoStar.subarray(k * C, (k + 1) * C));
    for (let i = 0; i < C; i++) { r[i] /= RHO_STD; rs += r[i] * r[i]; }
}
console.log(`[teacher] curvature spread ${Math.sqrt(rs / (NUM * C)).toFixed(3)} x RHO_STD`);

// ---- The bench's symmetries ---------------------------------------------------------------
// d bits: 1 flip x, 2 flip y, 4 transpose. dst(x, y) = src(SYM[d][y * 64 + x]).
const SYM = [];
for (let d = 0; d < 8; d++) {
    const m = new Int32Array(C);
    for (let y = 0; y < GRID_N; y++) for (let x = 0; x < GRID_N; x++) {
        let a = x, b = y;
        if (d & 4) { a = y; b = x; }
        if (d & 1) a = 63 - a;
        if (d & 2) b = 63 - b;
        m[y * GRID_N + x] = b * GRID_N + a;
    }
    SYM.push(m);
}
function sym(src, d, out) {
    const m = SYM[d];
    for (let i = 0; i < C; i++) out[i] = src[m[i]];
    return out;
}

// ---- Training loop --------------------------------------------------------------------------
const fleet = new CausticModelFleet();
const rng = makeRng(20261128);
const TRAIN = NUM - HOLD;
const LR_MAX = 2e-3, LR_MIN = 3e-5, WARMUP = 200;

function train(spec, fill) {
    const model = fleet.models[spec.key];
    const xHost = new Float32Array(BATCH * spec.cIn * C);
    const yHost = new Float32Array(BATCH * C);
    const xT = g.createTensor(BATCH, spec.cIn * C, 'fp32');
    const yT = g.createTensor(BATCH, C, 'fp32');
    const dY = g.createTensor(BATCH, C, 'fp32');
    let ema = 0;
    const t0 = Date.now();
    for (let step = 1; step <= STEPS; step++) {
        for (let b = 0; b < BATCH; b++) {
            fill((rng() * TRAIN) | 0, (rng() * 8) | 0, xHost, b * spec.cIn * C, yHost.subarray(b * C, (b + 1) * C));
        }
        const tt = (step - 1) / Math.max(1, STEPS - 1);
        const lr = step < WARMUP ? LR_MAX * step / WARMUP : LR_MIN + 0.5 * (LR_MAX - LR_MIN) * (1 + Math.cos(Math.PI * tt));
        xT.upload(xHost);
        yT.upload(yHost);
        const pred = model.forward(xT, BATCH, GRID_N, GRID_N, true);
        const loss = g.mseVecForward(pred, yT);
        g.mseVecBackward(pred, yT, dY);
        model.backward(dY);
        model.stepAdam(lr, step);
        ema = ema === 0 ? loss : ema * 0.98 + loss * 0.02;
        if (step % 500 === 0 || step === STEPS) {
            console.log(`[train ${spec.key}] step ${step}/${STEPS} lr=${lr.toExponential(2)} loss=${ema.toExponential(3)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
        }
    }
    g.sync();
}

const tS = new Float32Array(C), hS = new Float32Array(C), rS = new Float32Array(C), r0S = new Float32Array(C), rayS = new Float32Array(C);
const scratch = new Float32Array(C);

// Stage 1: target -> curvature.
train(MODEL_SPECS[0], (k, d, x, off, y) => {
    sym(targets.subarray(k * C, (k + 1) * C), d, tS);
    packTransport(tS, x, off);
    sym(rhoStar.subarray(k * C, (k + 1) * C), d, y);
});

// Stage 2 data: the transport net's glass for every painting and a trace of it.
const rho0 = new Float32Array(NUM * C);
const h0 = new Float32Array(NUM * C);
const ray0 = new Float32Array(NUM * C);
{
    const t0 = Date.now();
    for (let k = 0; k < NUM; k++) {
        const t = targets.subarray(k * C, (k + 1) * C);
        fleet.transport(t, rho0.subarray(k * C, (k + 1) * C), h0.subarray(k * C, (k + 1) * C));
        engine.traceHeightfield(h0.subarray(k * C, (k + 1) * C), { ior: REF_IOR, throwDist: REF_THROW });
        engine.readLuma64(ray0.subarray(k * C, (k + 1) * C));
    }
    console.log(`[refine data] ${NUM} transport solves + traces in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

// Stage 2: one trace of that glass -> curvature correction.
train(MODEL_SPECS[1], (k, d, x, off, y) => {
    const s = k * C, e = s + C;
    sym(targets.subarray(s, e), d, tS);
    sym(rho0.subarray(s, e), d, r0S);
    sym(h0.subarray(s, e), d, hS);
    sym(ray0.subarray(s, e), d, rayS);
    packRefine(tS, r0S, hS, rayS, x, off, scratch);
    sym(rhoStar.subarray(s, e), d, rS);
    for (let i = 0; i < C; i++) y[i] = rS[i] - r0S[i];
});

const modelsDir = bro.resolvePath('models');
fleet.saveAll(modelsDir);

// ---- Held-out check: traced correlation with the painting, per solver ------------------------
const verify = new CausticModelFleet();
verify.loadAll(modelsDir);
const ray = new Float32Array(C);
const corrOf = (t, H) => {
    engine.traceHeightfield(H, { ior: REF_IOR, throwDist: REF_THROW });
    engine.readLuma64(ray);
    return computePearsonCorrelation(t, ray);
};
const sums = { transport: 0, neural: 0, neural2: 0, exact: 0, traced32: 0 };
let msNeural = 0, msTraced = 0;
const NV = Math.min(60, HOLD);
for (let j = 0; j < NV; j++) {
    const k = TRAIN + j;
    const t = targets.subarray(k * C, (k + 1) * C);
    const t0 = Date.now();
    const h = new Float32Array(verify.infer(t, engine));
    msNeural += Date.now() - t0;
    sums.neural += corrOf(t, h);
    const rho = new Float32Array(verify.rho);
    sums.neural2 += corrOf(t, verify.refine(engine, t, rho, new Float32Array(h)));
    sums.transport += corrOf(t, verify.transport(t, new Float32Array(C), new Float32Array(C)));
    sums.exact += corrOf(t, heights.subarray(k * C, (k + 1) * C));
    const t1 = Date.now();
    const hT = refineTraced(engine, t, new Float32Array(C), 32);
    msTraced += Date.now() - t1;
    sums.traced32 += corrOf(t, hT);
}
for (const [name, s] of Object.entries(sums)) console.log(`[verify] ${name}: mean traced correlation ${(s / NV).toFixed(4)}`);
console.log(`[verify] neural solve ${(msNeural / NV).toFixed(1)} ms, traced-from-flat 32 iterations ${(msTraced / NV).toFixed(0)} ms`);
console.log(`[summary] total params=${verify.totalParamCount()}, two passes ${verify.benchmarkPureNeuralMs(20).toFixed(2)} ms`);
