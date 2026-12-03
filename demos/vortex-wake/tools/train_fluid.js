// demos/vortex-wake/tools/train_fluid.js — Welds SubgridVorticityOrgan (14 -> 32 -> 2)
// against the 384x192 28-iter Vulkan Navier-Stokes oracle across all 3 obstacle presets.
// Run with: bro-headless.exe demos/vortex-wake --grant files demos/vortex-wake/tools/train_fluid.js

import { weldOrgan, computeR2Mae, makeRng } from "/lib/organ-kit.js";
import {
    FluidSim, PRESETS, COARSE_NX, COARSE_NY, ORACLE_NX, ORACLE_NY,
    FLUID_DIN, FLUID_DOUT, createSubgridModel, defaultFluidModelPath,
} from "/app/fluid_kernel.js";

function downsample4x4(src, fnx, fny, cnx, cny) {
    const dst = new Float32Array(cnx * cny);
    for (let cy = 0; cy < cny; cy++) {
        const fy0 = cy * 4;
        for (let cx = 0; cx < cnx; cx++) {
            const fx0 = cx * 4;
            let s = 0;
            for (let dy = 0; dy < 4; dy++) {
                const row = (fy0 + dy) * fnx + fx0;
                s += src[row] + src[row + 1] + src[row + 2] + src[row + 3];
            }
            dst[cy * cnx + cx] = s / 16.0;
        }
    }
    return dst;
}

const tStart = Date.now();
const rng = makeRng(2026);

const oracle = new FluidSim({ nx: ORACLE_NX, ny: ORACLE_NY, jacobiIters: 64, substeps: 4, useOrgan: false });
const coarse = new FluidSim({ nx: COARSE_NX, ny: COARSE_NY, jacobiIters: 10, substeps: 1, useOrgan: false });

const presetKeys = ['cylinder', 'twin-pier', 'harbor-hull'];
const samplesX = [];
const samplesY = [];
const samplesW = [];

console.log('[train_fluid] Generating 512x256 4x-refined oracle snapshots across 3 presets...');

for (const key of presetKeys) {
    const obs = PRESETS[key].obstacles;
    oracle.setObstacles(obs);
    coarse.setObstacles(obs);
    oracle.reset();
    coarse.reset();

    // Warm up Karman vortex shedding on the 512x256 oracle
    oracle.step(36);

    const SNAPSHOTS = 6;
    for (let snap = 0; snap < SNAPSHOTS; snap++) {
        const f0 = oracle.readFields();
        const u0c = downsample4x4(f0.u, ORACLE_NX, ORACLE_NY, COARSE_NX, COARSE_NY);
        const v0c = downsample4x4(f0.v, ORACLE_NX, ORACLE_NY, COARSE_NX, COARSE_NY);
        const om0c = downsample4x4(f0.omega, ORACLE_NX, ORACLE_NY, COARSE_NX, COARSE_NY);

        // Advance oracle 1 macro-step (= 4 fine substeps)
        oracle.step(1);
        const f1 = oracle.readFields();
        const u1True = downsample4x4(f1.u, ORACLE_NX, ORACLE_NY, COARSE_NX, COARSE_NY);
        const v1True = downsample4x4(f1.v, ORACLE_NX, ORACLE_NY, COARSE_NX, COARSE_NY);
        const om1True = downsample4x4(f1.omega, ORACLE_NX, ORACLE_NY, COARSE_NX, COARSE_NY);

        // Advance plain coarse 1 macro-step from the exact same downsampled velocity state
        coarse.simTime = oracle.simTime - 0.0045;
        coarse.uploadVelocity(u0c, v0c, true);
        coarse.step(1);
        const c1 = coarse.readFields();
        const feat = coarse.readFeatures();

        const u0 = coarse.u0;
        const denom = 0.035 * u0;
        for (let iy = 5; iy < COARSE_NY - 5; iy++) {
            for (let ix = 4; ix < COARSE_NX - 4; ix++) {
                const i = iy * COARSE_NX + ix;
                if (c1.solid[i] > 0.5) continue;
                const fBase = i * FLUID_DIN;
                const absOm = Math.abs(om0c[i]);
                if (absOm < 0.8 && rng() > 0.05) continue;
                if (absOm >= 0.8 && rng() > 0.55) continue;

                // Exact fine-vs-coarse sub-grid velocity residual + gentle vorticity confinement stabilization
                const du = u1True[i] - c1.u[i];
                const dv = v1True[i] - c1.v[i];
                const vortDeficit = Math.max(0, Math.min(1.4, (Math.abs(om1True[i]) - Math.abs(c1.omega[i])) / Math.max(2.0, Math.abs(om1True[i]))));
                const vcX = feat[fBase + 7];
                const vcY = feat[fBase + 8];

                const rawTx = Math.max(-0.80, Math.min(0.80, (du / denom) * 0.55));
                const rawTy = Math.max(-0.80, Math.min(0.80, (dv / denom) * 0.55));
                const atx = Math.atanh(rawTx) / 1.2 + vcX * (0.28 + 0.30 * vortDeficit);
                const aty = Math.atanh(rawTy) / 1.2 + vcY * (0.28 + 0.30 * vortDeficit);

                for (let k = 0; k < FLUID_DIN; k++) samplesX.push(feat[fBase + k]);
                samplesY.push(Math.max(-1.2, Math.min(1.2, atx)));
                samplesY.push(Math.max(-1.2, Math.min(1.2, aty)));
                samplesW.push(1.0 + Math.min(3.0, absOm * 0.35));
            }
        }
        // Advance oracle 5 more macro-steps between snapshots so wakes decorrelate
        oracle.step(5);
    }
}

const N = samplesW.length;
const X = new Float32Array(samplesX);
const Y = new Float32Array(samplesY);
console.log(`[train_fluid] Collected ${N} wake-enriched sub-grid samples in ${((Date.now() - tStart) / 1000).toFixed(1)}s`);

// Shuffle & split 85/15 train/val
const perm = new Int32Array(N);
for (let i = 0; i < N; i++) perm[i] = i;
for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
}
const nTrain = Math.floor(N * 0.85);
const nVal = N - nTrain;
const xTrain = new Float32Array(nTrain * FLUID_DIN);
const yTrain = new Float32Array(nTrain * FLUID_DOUT);
const xVal = new Float32Array(nVal * FLUID_DIN);
const yVal = new Float32Array(nVal * FLUID_DOUT);
for (let i = 0; i < nTrain; i++) {
    const p = perm[i];
    xTrain.set(X.subarray(p * FLUID_DIN, (p + 1) * FLUID_DIN), i * FLUID_DIN);
    yTrain.set(Y.subarray(p * FLUID_DOUT, (p + 1) * FLUID_DOUT), i * FLUID_DOUT);
}
for (let i = 0; i < nVal; i++) {
    const p = perm[nTrain + i];
    xVal.set(X.subarray(p * FLUID_DIN, (p + 1) * FLUID_DIN), i * FLUID_DIN);
    yVal.set(Y.subarray(p * FLUID_DOUT, (p + 1) * FLUID_DOUT), i * FLUID_DOUT);
}

const model = createSubgridModel();
weldOrgan({
    model,
    steps: 800,
    batchSize: Math.min(512, nTrain),
    lrMax: 3.5e-3,
    lrMin: 8e-5,
    warmup: 50,
    label: 'subgrid_vort',
    logEvery: 200,
    fillBatch(bx, by, step, B) {
        for (let b = 0; b < B; b++) {
            const idx = Math.floor(rng() * nTrain);
            bx.set(xTrain.subarray(idx * FLUID_DIN, (idx + 1) * FLUID_DIN), b * FLUID_DIN);
            by.set(yTrain.subarray(idx * FLUID_DOUT, (idx + 1) * FLUID_DOUT), b * FLUID_DOUT);
        }
    },
});

// Evaluate validation fit
const xValT = bro.tensor.createTensor(nVal, FLUID_DIN, 'fp32');
xValT.upload(xVal);
const pValT = model.forward(xValT, nVal, false);
const pVal = new Float32Array(nVal * FLUID_DOUT);
pValT.download(pVal);
const fit = computeR2Mae(yVal, pVal);
console.log(`[train_fluid] Val fit: R2=${fit.r2.toFixed(4)} MAE=${fit.mae.toFixed(4)} (${model.paramCount()} params)`);

const outPath = defaultFluidModelPath();
model.save(outPath, 'subgrid_vort');
console.log(`[train_fluid] Saved welded model -> ${outPath}`);

// Quick 180-step rollout sanity check: Neural vs Oracle vs Coarse enstrophy & stability
const neural = new FluidSim({ nx: COARSE_NX, ny: COARSE_NY, jacobiIters: 10, substeps: 1, useOrgan: true, model });
oracle.setObstacles(PRESETS.cylinder.obstacles);
coarse.setObstacles(PRESETS.cylinder.obstacles);
neural.setObstacles(PRESETS.cylinder.obstacles);
oracle.reset();
coarse.reset();
neural.reset();
oracle.step(180);
coarse.step(180);
neural.step(180);
const mO = oracle.computeMetrics();
const mN = neural.computeMetrics();
const mC = coarse.computeMetrics();
console.log(`[train_fluid] 180-step Cylinder: Oracle=${mO.wakeEnstrophy.toFixed(2)} (maxSpd=${mO.maxSpd.toFixed(2)}) | Neural=${mN.wakeEnstrophy.toFixed(2)} (maxSpd=${mN.maxSpd.toFixed(2)}, meanKe=${mN.meanKe.toFixed(2)}) | Coarse=${mC.wakeEnstrophy.toFixed(2)} -> Neural/Coarse=${(mN.wakeEnstrophy / Math.max(1e-6, mC.wakeEnstrophy)).toFixed(2)}x | total ${((Date.now() - tStart) / 1000).toFixed(1)}s`);
