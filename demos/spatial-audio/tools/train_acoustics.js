// tools/train_acoustics.js — Multi-world welding for Spatial Audio's scene-agnostic 3D
// Ray-Stencil Wave & Reverb Neural Operator (DEFAULT_WORLD + 40 procedural 3D multi-room worlds).
//   bro-headless --grant files demos/spatial-audio demos/spatial-audio/tools/train_acoustics.js

import { ensureTensorReady } from "/lib/bro-nn.js";
import { EMITTERS } from "/app/world.js";
import { DEFAULT_WORLD, makeProceduralWorld, solveWaveOracle } from "/app/acoustics_oracle.js";
import {
    SceneAcousticsOrganNet, extractAcousticOrgans, ACOUSTICS_DIN, ACOUSTICS_DOUT,
} from "/app/acoustics_net.js";

const N_DEFAULT_TRAIN = +(globalThis.ACOUSTICS_DEF_TRAIN ?? 2400);
const N_PROC_WORLDS = +(globalThis.ACOUSTICS_PROC_WORLDS ?? 40);
const N_PER_WORLD = +(globalThis.ACOUSTICS_PER_WORLD ?? 60);
const N_TRAIN = N_DEFAULT_TRAIN + N_PROC_WORLDS * N_PER_WORLD;
const N_VAL_DEF = 240;
const N_VAL_PROC_WORLDS = 8;
const N_VAL_PER_WORLD = 30;
const N_VAL = N_VAL_DEF + N_VAL_PROC_WORLDS * N_VAL_PER_WORLD;
const STEPS = +(globalThis.ACOUSTICS_STEPS ?? 2600);
const BATCH = 256;

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

const EMITTER_LIST = Object.values(EMITTERS);

function sampleDefaultListener(rng) {
    const r = rng();
    if (r < 0.25) return [-29 + rng() * 16.5, 0.8 + rng() * 4.5, -9 + rng() * 18]; // cave
    if (r < 0.50) return [-7.5 + rng() * 15, 0.8 + rng() * 6.5, -9 + rng() * 18];  // forest
    if (r < 0.72) return [12.5 + rng() * 16.5, 0.8 + rng() * 6.5, -9 + rng() * 18]; // metal
    if (r < 0.82) return [-12 + rng() * 4, 1.4 + rng() * 1.5, -2 + rng() * 4];     // west bridge
    if (r < 0.90) return [8 + rng() * 4, 1.4 + rng() * 1.5, -2 + rng() * 4];       // east bridge
    if (r < 0.95) return [-3.5 + rng() * 7, 8.6 + rng() * 2.5, -3.5 + rng() * 7];  // sky platform
    return [-6 + rng() * 12, -3.4 + rng() * 2.8, -6 + rng() * 12];                 // pool chamber
}

function sampleDefaultSource(rng) {
    if (rng() < 0.65) {
        const p = EMITTER_LIST[Math.floor(rng() * EMITTER_LIST.length)];
        return [p[0] + (rng() - 0.5) * 1.5, p[1] + (rng() - 0.5) * 0.8, p[2] + (rng() - 0.5) * 1.5];
    }
    return sampleDefaultListener(rng);
}

function buildMultiWorldDataset(rng, nDef, nProcWorlds, nPerWorld) {
    const total = nDef + nProcWorlds * nPerWorld;
    const X = new Float32Array(total * ACOUSTICS_DIN);
    const Y = new Float32Array(total * ACOUSTICS_DOUT);
    const t0 = Date.now();
    let idx = 0;

    for (let i = 0; i < nDef; i++, idx++) {
        const L = sampleDefaultListener(rng);
        const S = sampleDefaultSource(rng);
        const freq = 50 * Math.pow(60, rng());
        const gt = solveWaveOracle(L, S, freq, DEFAULT_WORLD);
        extractAcousticOrgans(L, S, gt.hits, freq, X, idx, DEFAULT_WORLD);
        Y[idx * 4 + 0] = gt.diffGain;
        Y[idx * 4 + 1] = gt.cutoffNorm;
        Y[idx * 4 + 2] = gt.occMuffle;
        Y[idx * 4 + 3] = gt.wetSend;
    }

    for (let w = 0; w < nProcWorlds; w++) {
        const world = makeProceduralWorld(rng);
        for (let k = 0; k < nPerWorld; k++, idx++) {
            const L = world.samplePoint(rng);
            const S = world.samplePoint(rng);
            const freq = 50 * Math.pow(60, rng());
            const gt = solveWaveOracle(L, S, freq, world);
            extractAcousticOrgans(L, S, gt.hits, freq, X, idx, world);
            Y[idx * 4 + 0] = gt.diffGain;
            Y[idx * 4 + 1] = gt.cutoffNorm;
            Y[idx * 4 + 2] = gt.occMuffle;
            Y[idx * 4 + 3] = gt.wetSend;
        }
    }
    return { X, Y, total, ms: Date.now() - t0 };
}

function evalSlice(label, net, ds, offset, count) {
    const subX = ds.X.subarray(offset * ACOUSTICS_DIN, (offset + count) * ACOUSTICS_DIN);
    const pred = net.predictTensor(subX, count);
    const names = ['diffGain', 'cutoffNorm', 'occMuffle', 'wetSend'];
    const parts = [];
    for (let c = 0; c < 4; c++) {
        let sumY = 0, mae = 0, mse = 0;
        for (let i = 0; i < count; i++) sumY += ds.Y[(offset + i) * 4 + c];
        const meanY = sumY / count;
        let sst = 0;
        for (let i = 0; i < count; i++) {
            const y = ds.Y[(offset + i) * 4 + c];
            const p = Math.max(0, Math.min(1, pred[i * 4 + c]));
            const d = p - y;
            mae += Math.abs(d);
            mse += d * d;
            sst += (y - meanY) * (y - meanY);
        }
        const r2 = 1 - mse / Math.max(1e-12, sst);
        parts.push(`${names[c]}: R2=${r2.toFixed(3)} MAE=${(mae / count).toFixed(4)}`);
    }
    console.log(`[xray:${label}] ${parts.join(' | ')}`);
}

ensureTensorReady();
const g = bro.tensor;
const net = new SceneAcousticsOrganNet();
const rng = makeRng(20261206);

console.log(`[acoustics-v2] generating ${N_TRAIN} train (${N_DEFAULT_TRAIN} default + ${N_PROC_WORLDS} procedural worlds) & ${N_VAL} val samples...`);
const trainDs = buildMultiWorldDataset(rng, N_DEFAULT_TRAIN, N_PROC_WORLDS, N_PER_WORLD);
const valDs = buildMultiWorldDataset(makeRng(777555), N_VAL_DEF, N_VAL_PROC_WORLDS, N_VAL_PER_WORLD);
console.log(`[acoustics-v2] oracle generated in ${((trainDs.ms + valDs.ms) / 1000).toFixed(1)} s (${(trainDs.ms / N_TRAIN).toFixed(3)} ms/query)`);

evalSlice('pre-weld-default', net, valDs, 0, N_VAL_DEF);
evalSlice('pre-weld-unseen-worlds', net, valDs, N_VAL_DEF, N_VAL - N_VAL_DEF);

const xHost = new Float32Array(BATCH * ACOUSTICS_DIN);
const yHost = new Float32Array(BATCH * ACOUSTICS_DOUT);
const xT = g.createTensor(BATCH, ACOUSTICS_DIN, 'fp32');
const yT = g.createTensor(BATCH, ACOUSTICS_DOUT, 'fp32');
const dY = g.createTensor(BATCH, ACOUSTICS_DOUT, 'fp32');

const LR_MAX = 3.5e-3, LR_MIN = 6e-5, WARMUP = 120;
const tTrain = Date.now();
let emaLoss = 0;

for (let step = 1; step <= STEPS; step++) {
    for (let b = 0; b < BATCH; b++) {
        const idx = Math.floor(rng() * N_TRAIN);
        xHost.set(trainDs.X.subarray(idx * ACOUSTICS_DIN, (idx + 1) * ACOUSTICS_DIN), b * ACOUSTICS_DIN);
        yHost.set(trainDs.Y.subarray(idx * ACOUSTICS_DOUT, (idx + 1) * ACOUSTICS_DOUT), b * ACOUSTICS_DOUT);
    }
    xT.upload(xHost);
    yT.upload(yHost);
    const pred = net.model.forward(xT, BATCH, true);
    const loss = g.mseVecForward(pred, yT);
    g.mseVecBackward(pred, yT, dY);
    net.model.backward(dY);

    const tt = (step - 1) / Math.max(1, STEPS - 1);
    const lr = step < WARMUP ? LR_MAX * step / WARMUP : LR_MIN + 0.5 * (LR_MAX - LR_MIN) * (1 + Math.cos(Math.PI * tt));
    net.model.stepAdam(lr, step);
    emaLoss = emaLoss === 0 ? loss : emaLoss * 0.96 + loss * 0.04;

    if (step % 650 === 0 || step === STEPS) {
        console.log(`[train] step ${step}/${STEPS} lr=${lr.toExponential(2)} mse=${emaLoss.toExponential(3)} (${((Date.now() - tTrain) / 1000).toFixed(1)} s)`);
    }
}
g.sync();

const outPath = `${bro.resolvePath('models').replace(/\\/g, '/')}/acoustics_organ.safetensors`;
net.save(outPath);
evalSlice('post-weld-default', net, valDs, 0, N_VAL_DEF);
evalSlice('post-weld-unseen-worlds', net, valDs, N_VAL_DEF, N_VAL - N_VAL_DEF);

const testSources = EMITTER_LIST.map((pos, i) => ({ pos, freq: 120 + i * 180 }));
const hits = testSources.map((s) => solveWaveOracle([0, 1.6, 8], s.pos, s.freq, DEFAULT_WORLD).hits);
const tOracle = Date.now();
for (let k = 0; k < 20; k++) {
    for (const s of testSources) solveWaveOracle([0, 1.6, 8], s.pos, s.freq, DEFAULT_WORLD);
}
const oracleMs = (Date.now() - tOracle) / 20;

net.predictBatch([0, 1.6, 8], testSources, hits, DEFAULT_WORLD);
const tNet = Date.now();
for (let k = 0; k < 400; k++) net.predictBatch([0, 1.6, 8], testSources, hits, DEFAULT_WORLD);
const netMs = (Date.now() - tNet) / 400;
console.log(`[summary] scene-agnostic acoustics_organ params=${net.model.paramCount()}, 11-source solve: neural=${netMs.toFixed(3)} ms (${Math.round(1000 / Math.max(0.005, netMs))} fps) vs oracle=${oracleMs.toFixed(2)} ms (${(oracleMs / Math.max(0.001, netMs)).toFixed(0)}x faster)`);
