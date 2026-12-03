// demos/wrecking-lab/tools/train_mesh_skin.js — Welds MeshDeformOrgan (16 -> 32 -> 6)
// against the elastoplastic shell buckling + Poisson bulge + Voronoi mortar-crack oracle.
// Run with: bro-headless.exe demos/wrecking-lab --grant files demos/wrecking-lab/tools/train_mesh_skin.js

import { weldOrgan, computeR2Mae, makeRng } from "/lib/organ-kit.js";
import {
    SKIN_DIN, SKIN_DOUT, createMeshSkinModel, evalMeshSkinOracle, defaultMeshSkinModelPath,
} from "/app/mesh_skin.js";

const t0 = Date.now();
const rng = makeRng(202607);
const N = 26000;
const X = new Float32Array(N * SKIN_DIN);
const Y = new Float32Array(N * SKIN_DOUT);

for (let i = 0; i < N; i++) {
    const o = i * SKIN_DIN;
    // Unit normal on sphere
    let nx = rng() * 2 - 1, ny = rng() * 2 - 1, nz = rng() * 2 - 1;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    // Diverse deformation regimes: rest/near-zero (15%), elastic denting (45%), fracture/collapse (40%)
    const reg = rng();
    const scale = reg < 0.15 ? 0.08 : (reg < 0.60 ? 0.85 : 2.2);
    const dx = (rng() * 2 - 1) * scale;
    const dy = (rng() * 2 - 1) * scale - (reg > 0.60 ? rng() * 0.8 : 0);
    const dz = (rng() * 2 - 1) * scale;
    const dMag = Math.hypot(dx, dy, dz);

    const sScale = reg < 0.15 ? 0.05 : (0.15 + rng() * 1.15);
    const sx = (rng() * 2 - 1) * sScale;
    const sy = (rng() * 2 - 1) * sScale;
    const sz = (rng() * 2 - 1) * sScale;
    const prob = reg < 0.15 ? rng() * 0.12 : Math.min(1, Math.max(0, rng() * (reg > 0.60 ? 1.1 : 0.85)));

    X[o + 0] = Math.max(-2, Math.min(2, dx * 0.35));
    X[o + 1] = Math.max(-2, Math.min(2, dy * 0.35));
    X[o + 2] = Math.max(-2, Math.min(2, dz * 0.35));
    X[o + 3] = Math.max(-2, Math.min(2, sx * 1.5));
    X[o + 4] = Math.max(-2, Math.min(2, sy * 1.5));
    X[o + 5] = Math.max(-2, Math.min(2, sz * 1.5));
    X[o + 6] = prob;
    X[o + 7] = Math.min(2, dMag * 0.45);
    X[o + 8] = nx;
    X[o + 9] = ny;
    X[o + 10] = nz;
    X[o + 11] = rng() * 2 - 1;
    X[o + 12] = rng() * 2 - 1;
    X[o + 13] = rng() * 2 - 1;
    X[o + 14] = rng() * 1.1;
    X[o + 15] = Math.max(-2, Math.min(2, -(dx * nx + dy * ny + dz * nz) * 0.65));

    const y = evalMeshSkinOracle(X, o);
    for (let k = 0; k < SKIN_DOUT; k++) Y[i * SKIN_DOUT + k] = y[k];
}

const nTrain = 22000, nVal = N - nTrain;
const model = createMeshSkinModel();
weldOrgan({
    model,
    steps: 900,
    batchSize: 512,
    lrMax: 4.0e-3,
    lrMin: 8e-5,
    warmup: 60,
    label: 'mesh_skin',
    logEvery: 450,
    fillBatch(bx, by, step, B) {
        for (let b = 0; b < B; b++) {
            const idx = Math.floor(rng() * nTrain);
            bx.set(X.subarray(idx * SKIN_DIN, (idx + 1) * SKIN_DIN), b * SKIN_DIN);
            by.set(Y.subarray(idx * SKIN_DOUT, (idx + 1) * SKIN_DOUT), b * SKIN_DOUT);
        }
    },
});

const xValT = bro.tensor.createTensor(nVal, SKIN_DIN, 'fp32');
xValT.upload(X.subarray(nTrain * SKIN_DIN));
const yPredT = model.forward(xValT, nVal, false);
const yPred = new Float32Array(nVal * SKIN_DOUT);
yPredT.download(yPred);
const fit = computeR2Mae(Y.subarray(nTrain * SKIN_DOUT), yPred);
console.log(`[train_mesh_skin] MeshDeformOrgan Val: R2=${fit.r2.toFixed(4)} MAE=${fit.mae.toFixed(4)} (${model.paramCount()} params)`);
const outPath = defaultMeshSkinModelPath();
model.save(outPath, 'mesh_skin');
console.log(`[train_mesh_skin] Saved ${outPath} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
