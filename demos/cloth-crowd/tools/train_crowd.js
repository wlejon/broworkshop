// demos/cloth-crowd/tools/train_crowd.js — Welds sphere-blind ClothDrapeOrgan (16 -> 32 -> 3)
// against 24-substep multi-material XPBD aerodynamic normal-pressure + thin-shell bending oracle
// AND ClothWrinkleOrgan (12 -> 32 -> 3) against Foppl-von Karman compression buckling oracle.
// Run with: bro-headless.exe demos/cloth-crowd --grant files demos/cloth-crowd/tools/train_crowd.js

import { weldOrgan, computeR2Mae, makeRng } from "/lib/organ-kit.js";
import {
    DRAPE_DIN, DRAPE_DOUT, WRINKLE_DIN, WRINKLE_DOUT, FABRICS,
    createClothDrapeModel, createClothWrinkleModel, defaultClothModelPaths,
} from "/app/crowd_kernel.js";
import {
    ORACLE_W, ORACLE_H, createBannerState, stepXpbdBanner,
    computeVertexNormalAndLap, evalAeroBendAccel, fillDrapeFeatureRow, evalWrinkleOracle,
} from "/app/tools/oracles.js";

const t0 = Date.now();
const rng = makeRng(4090);
const paths = defaultClothModelPaths();

// ============================================================================
// 1. Weld sphere-blind ClothDrapeOrgan (16 -> 32 -> 3) on 24-Substep XPBD States
// ============================================================================
const TRAJS = 36;
const STEPS_PER_TRAJ = 18;
const drapeSamplesX = [];
const drapeSamplesY = [];
const tmpRow = new Float32Array(DRAPE_DIN);

for (let tr = 0; tr < TRAJS; tr++) {
    const fab = FABRICS[tr % FABRICS.length];
    const st = createBannerState();
    const wMag = rng() * 16.0;
    const wAng = (rng() * 2 - 1) * 1.5;
    const wY = (rng() * 2 - 1) * 1.8;
    const sphR = 0.65 + rng() * 0.45;
    let sphX = (rng() * 2 - 1) * 1.1;
    const sphY = -1.0 - rng() * 1.4;
    let sphZ = 1.05 + rng() * 0.35;
    const sphVz = -1.6 - rng() * 0.8;
    const sphVx = (rng() * 2 - 1) * 0.6;

    for (let s = 0; s < STEPS_PER_TRAJ; s++) {
        const gust = 1.0 + 0.35 * Math.sin(s * 0.4 + tr);
        const windLoc = [Math.sin(wAng) * wMag * gust, wY, Math.cos(wAng) * wMag * gust];
        sphX += sphVx * (1 / 60);
        sphZ += sphVz * (1 / 60);
        const sphRel = [sphX, sphY, sphZ];

        stepXpbdBanner(st, { fabric: fab, windLoc, sphRel, sphR, sphVel: [sphVx, 0, sphVz], substeps: 24, iters: 4 });

        if (s >= 2 && s % 2 === 0) {
            for (let v = 1; v < ORACLE_H; v++) {
                const vN = v / (ORACLE_H - 1);
                for (let u = 0; u < ORACLE_W; u++) {
                    const uN = u / (ORACLE_W - 1);
                    const i3 = (v * ORACLE_W + u) * 3;
                    const nl = computeVertexNormalAndLap(st.pos, v, u);
                    const velLoc = [st.vel[i3], st.vel[i3 + 1], st.vel[i3 + 2]];
                    const nLoc = [nl.nx, nl.ny, nl.nz];
                    const lapLoc = [nl.lx, nl.ly, nl.lz];
                    fillDrapeFeatureRow(tmpRow, 0, fab, uN, vN, windLoc, nLoc, velLoc, lapLoc);
                    const acc = evalAeroBendAccel(fab, uN, vN, windLoc, nLoc, velLoc, lapLoc);
                    for (let k = 0; k < DRAPE_DIN; k++) drapeSamplesX.push(tmpRow[k]);
                    drapeSamplesY.push(acc[0] * 0.1, acc[1] * 0.1, acc[2] * 0.1);
                }
            }
        }
    }
}

// Augment with broad aerodynamic / normal / velocity / curvature coverage for out-of-distribution gusts
for (let i = 0; i < 6000; i++) {
    const fab = FABRICS[i % FABRICS.length];
    const uN = rng(), vN = 0.05 + rng() * 0.95;
    const windLoc = [(rng() * 2 - 1) * 13, (rng() * 2 - 1) * 3, (rng() * 2 - 1) * 13];
    let nx = rng() * 2 - 1, ny = rng() * 2 - 1, nz = rng() * 2 - 1;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const nLoc = [nx / nl, ny / nl, nz / nl];
    const velLoc = [(rng() * 2 - 1) * 5, (rng() * 2 - 1) * 5, (rng() * 2 - 1) * 5];
    const lapLoc = [(rng() * 2 - 1) * 0.14, (rng() * 2 - 1) * 0.14, (rng() * 2 - 1) * 0.14];
    fillDrapeFeatureRow(tmpRow, 0, fab, uN, vN, windLoc, nLoc, velLoc, lapLoc);
    const acc = evalAeroBendAccel(fab, uN, vN, windLoc, nLoc, velLoc, lapLoc);
    for (let k = 0; k < DRAPE_DIN; k++) drapeSamplesX.push(tmpRow[k]);
    drapeSamplesY.push(acc[0] * 0.1, acc[1] * 0.1, acc[2] * 0.1);
}

const nDrape = (drapeSamplesY.length / DRAPE_DOUT) | 0;
// Shuffle so trajectory and coverage samples are well mixed across train/val
const perm = new Int32Array(nDrape);
for (let i = 0; i < nDrape; i++) perm[i] = i;
for (let i = nDrape - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
}
const drapeX = new Float32Array(nDrape * DRAPE_DIN);
const drapeY = new Float32Array(nDrape * DRAPE_DOUT);
for (let i = 0; i < nDrape; i++) {
    const src = perm[i];
    for (let k = 0; k < DRAPE_DIN; k++) drapeX[i * DRAPE_DIN + k] = drapeSamplesX[src * DRAPE_DIN + k];
    for (let k = 0; k < DRAPE_DOUT; k++) drapeY[i * DRAPE_DOUT + k] = drapeSamplesY[src * DRAPE_DOUT + k];
}
const nDrapeTrain = Math.floor(nDrape * 0.85);
const nDrapeVal = nDrape - nDrapeTrain;
console.log(`[train_crowd] Collected ${nDrape} sphere-blind aero+bending XPBD samples in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

const drapeModel = createClothDrapeModel();
weldOrgan({
    model: drapeModel,
    steps: 900,
    batchSize: 512,
    lrMax: 4.0e-3,
    lrMin: 8e-5,
    warmup: 60,
    label: 'cloth_drape',
    logEvery: 450,
    fillBatch(bx, by, step, B) {
        for (let b = 0; b < B; b++) {
            const idx = Math.floor(rng() * nDrapeTrain);
            bx.set(drapeX.subarray(idx * DRAPE_DIN, (idx + 1) * DRAPE_DIN), b * DRAPE_DIN);
            by.set(drapeY.subarray(idx * DRAPE_DOUT, (idx + 1) * DRAPE_DOUT), b * DRAPE_DOUT);
        }
    },
});

const dxValT = bro.tensor.createTensor(nDrapeVal, DRAPE_DIN, 'fp32');
dxValT.upload(drapeX.subarray(nDrapeTrain * DRAPE_DIN));
const dpValT = drapeModel.forward(dxValT, nDrapeVal, false);
const dpVal = new Float32Array(nDrapeVal * DRAPE_DOUT);
dpValT.download(dpVal);
const drapeFit = computeR2Mae(drapeY.subarray(nDrapeTrain * DRAPE_DOUT), dpVal);
console.log(`[train_crowd] ClothDrapeOrgan Val: R2=${drapeFit.r2.toFixed(4)} MAE=${drapeFit.mae.toFixed(4)} (${drapeModel.paramCount()} params)`);
drapeModel.save(paths.drape, 'cloth_drape');

// ============================================================================
// 2. Weld ClothWrinkleOrgan (12 -> 32 -> 3) against Thin-Shell Buckling Oracle
// ============================================================================
const N_WR = 22000;
const wrX = new Float32Array(N_WR * WRINKLE_DIN);
const wrY = new Float32Array(N_WR * WRINKLE_DOUT);
for (let i = 0; i < N_WR; i++) {
    const o = i * WRINKLE_DIN;
    const ph1 = rng() * Math.PI * 2, ph2 = rng() * Math.PI * 2;
    wrX[o + 0] = rng() * 2 - 1;
    wrX[o + 1] = rng();
    wrX[o + 2] = 0.25 + rng() * 0.72;
    wrX[o + 3] = rng() * 1.1 - 0.35;
    wrX[o + 4] = rng() * 1.1 - 0.35;
    wrX[o + 5] = (rng() * 2 - 1) * 0.85;
    wrX[o + 6] = rng() * rng();
    wrX[o + 7] = rng() * 1.3;
    wrX[o + 8] = Math.sin(ph1);
    wrX[o + 9] = Math.cos(ph1);
    wrX[o + 10] = Math.sin(ph2);
    wrX[o + 11] = Math.cos(ph2);
    const y = evalWrinkleOracle(wrX, o);
    wrY[i * 3 + 0] = y[0]; wrY[i * 3 + 1] = y[1]; wrY[i * 3 + 2] = y[2];
}
const nWrTrain = 18500, nWrVal = N_WR - nWrTrain;
const wrinkleModel = createClothWrinkleModel();
weldOrgan({
    model: wrinkleModel,
    steps: 700,
    batchSize: 512,
    lrMax: 4e-3,
    lrMin: 8e-5,
    warmup: 50,
    label: 'cloth_wrinkle',
    logEvery: 350,
    fillBatch(bx, by, step, B) {
        for (let b = 0; b < B; b++) {
            const idx = Math.floor(rng() * nWrTrain);
            bx.set(wrX.subarray(idx * WRINKLE_DIN, (idx + 1) * WRINKLE_DIN), b * WRINKLE_DIN);
            by.set(wrY.subarray(idx * WRINKLE_DOUT, (idx + 1) * WRINKLE_DOUT), b * WRINKLE_DOUT);
        }
    },
});

const wxValT = bro.tensor.createTensor(nWrVal, WRINKLE_DIN, 'fp32');
wxValT.upload(wrX.subarray(nWrTrain * WRINKLE_DIN));
const wpValT = wrinkleModel.forward(wxValT, nWrVal, false);
const wpVal = new Float32Array(nWrVal * WRINKLE_DOUT);
wpValT.download(wpVal);
const wrFit = computeR2Mae(wrY.subarray(nWrTrain * WRINKLE_DOUT), wpVal);
console.log(`[train_crowd] ClothWrinkleOrgan Val: R2=${wrFit.r2.toFixed(4)} MAE=${wrFit.mae.toFixed(4)} (${wrinkleModel.paramCount()} params)`);
wrinkleModel.save(paths.wrinkle, 'cloth_wrinkle');
console.log(`[train_crowd] Saved both welded cloth organs in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
