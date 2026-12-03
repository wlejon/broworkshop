// tools/train_temporal.js — Fast (~2s) welding for Lumina Stage v3's Temporal Reactive Gate Organ
// (`temporal_gate.safetensors`, 12 -> 16 -> 2, 540 params) fused into k_atrous_init.
// Uses low-noise 64-spp coarse deltas (dVc, dEc) to separate static convergence from live scene edits.

import { ensureTensorReady } from "/lib/bro-nn.js";
import { weldOrgan, makeRng } from "/lib/organ-kit.js";
import { PANEL_SWATCHES, LuminaRenderEngine, neuralGridFor } from "/app/render_kernel.js";
import { LuminaModelFleet, INPUT_SPP } from "/app/fleet.js";
import { D_TMP } from "/app/organ_kernel.js";

const VIEW_W = 1600, VIEW_H = 960;
const { gw: GW, gh: GH } = neuralGridFor(VIEW_W, VIEW_H);
const CELLS = GW * GH;
const SWATCHES = Object.values(PANEL_SWATCHES).map((s) => s.rgb);

function randScene(rng, roomId) {
    return {
        roomId,
        lightX: (rng() * 2 - 1) * 1.6, lightZ: (rng() * 2 - 1) * 1.4,
        panelX: (rng() * 2 - 1) * 1.9, panelZ: -1.4 + rng() * 2.4,
        panelColor: SWATCHES[Math.floor(rng() * SWATCHES.length)],
        orbX: (rng() * 2 - 1) * 1.6, orbZ: -1.2 + rng() * 2.2,
        orbRough: 0.08 + rng() * 0.25, sunEl: 0.9 + rng() * 0.4, sunAz: (rng() - 0.5) * 0.8,
    };
}

ensureTensorReady();
const engine = new LuminaRenderEngine();
const fleet = new LuminaModelFleet();
const modelsDir = bro.resolvePath('models');
fleet.loadAll(modelsDir);

const rng = makeRng(20261212);
const N_SAMPLES = 36000;
const X = new Float32Array(N_SAMPLES * D_TMP);
const Y = new Float32Array(N_SAMPLES * 2);

const sampHist = new Float32Array(27 * CELLS);
const sampCurr = new Float32Array(27 * CELLS);
const t0 = Date.now();
let ptr = 0;

for (let p = 0; p < 36; p++) {
    const isMoved = p >= 18;
    const scA = randScene(rng, p % 3);
    const scB = isMoved ? {
        ...scA,
        lightX: Math.max(-1.8, Math.min(1.8, scA.lightX + (rng() - 0.5) * 1.2)),
        panelColor: SWATCHES[Math.floor(rng() * SWATCHES.length)],
    } : scA;

    engine.sampleGridGpu(scA, VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed: 10 + p * 97 });
    engine.sampBuf.read(sampHist);
    engine.sampleGridGpu(scB, VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed: 5000 + p * 31 });
    engine.sampBuf.read(sampCurr);

    const perPair = (N_SAMPLES / 36) | 0;
    for (let k = 0; k < perPair && ptr < N_SAMPLES; k++, ptr++) {
        const i = Math.floor(rng() * CELLS);
        const age = isMoved ? (2 + rng() * 30) : (1 + rng() * 48);
        const cvc = sampCurr[26 * CELLS + i], hvc = sampHist[26 * CELLS + i];
        const dVc = Math.abs(cvc - hvc);
        const dEc = Math.hypot(
            sampCurr[23 * CELLS + i] - sampHist[23 * CELLS + i],
            sampCurr[24 * CELLS + i] - sampHist[24 * CELLS + i],
            sampCurr[25 * CELLS + i] - sampHist[25 * CELLS + i],
        );
        const dG = Math.hypot(
            sampCurr[4 * CELLS + i] - sampHist[4 * CELLS + i],
            sampCurr[5 * CELLS + i] - sampHist[5 * CELLS + i],
            sampCurr[6 * CELLS + i] - sampHist[6 * CELLS + i],
        );
        const dV = Math.abs(sampCurr[0 * CELLS + i] - sampHist[0 * CELLS + i]);
        const cecMag = Math.hypot(sampCurr[23 * CELLS + i], sampCurr[24 * CELLS + i], sampCurr[25 * CELLS + i]);

        const o = ptr * D_TMP;
        X[o + 0] = dVc; X[o + 1] = dEc; X[o + 2] = dG;
        X[o + 3] = dV;
        X[o + 4] = 1.0 / (1.0 + age);
        X[o + 5] = 1.0;
        X[o + 6] = isMoved ? 1.0 : 0.0;
        X[o + 7] = cvc; X[o + 8] = hvc;
        X[o + 9] = cecMag;
        X[o + 10] = sampCurr[15 * CELLS + i];
        X[o + 11] = sampCurr[20 * CELLS + i];

        const baseA = Math.max(0.035, 1.0 / (1.0 + age));
        const shockV = isMoved ? Math.min(1.0, 0.55 + dVc * 5.0) : Math.min(0.20, baseA + Math.max(0, dVc - 0.14) * 0.4);
        const shockE = isMoved ? Math.min(1.0, 0.65 + dEc * 6.0) : Math.min(0.20, baseA + Math.max(0, dEc - 0.08) * 0.4);
        Y[ptr * 2 + 0] = Math.max(baseA, shockV);
        Y[ptr * 2 + 1] = Math.max(baseA, shockE);
    }
}
console.log(`[temporal] built ${ptr} coarse-guided gate samples in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

weldOrgan({
    model: fleet.temporal, steps: 600, batchSize: 512, lrMax: 3e-3, lrMin: 8e-5, warmup: 40, logEvery: 200, label: 'temporal-gate',
    fillBatch(xHost, yHost, _step, B) {
        for (let b = 0; b < B; b++) {
            const idx = Math.floor(rng() * ptr);
            xHost.set(X.subarray(idx * D_TMP, (idx + 1) * D_TMP), b * D_TMP);
            yHost.set(Y.subarray(idx * 2, (idx + 1) * 2), b * 2);
        }
    },
});
fleet.saveTemporalOnly(modelsDir);
console.log(`[temporal] saved temporal_gate.safetensors (${fleet.temporal.paramCount()} params, fleet total=${fleet.totalParamCount()})`);
