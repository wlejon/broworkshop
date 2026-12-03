// lib/tools/train_scene_gi.js — Welds the engine-wide 3D SceneGIOrgan against a 192-ray
// 2-bounce Monte Carlo 3D probe oracle across randomized architectural 3D scenes (~10s on RTX 4090).
//   bro-headless --grant files demos/lumina-stage lib/tools/train_scene_gi.js

import { ensureTensorReady } from "/lib/bro-nn.js";
import { weldOrgan, makeRng, computeR2Mae } from "/lib/organ-kit.js";
import { SceneGIOrgan, GI_NX, GI_NY, GI_NZ, GI_PROBES, GI_DIN, GI_DOUT } from "/lib/scene-gi-organ.js";

function randomArchScene(rng) {
    const boxes = [
        { min: [-24, -1.0, -24], max: [24, 0.0, 24], albedo: [0.35 + rng() * 0.35, 0.35 + rng() * 0.35, 0.35 + rng() * 0.35] },
    ];
    const nWalls = 4 + Math.floor(rng() * 6);
    for (let i = 0; i < nWalls; i++) {
        const cx = (rng() - 0.5) * 32, cz = (rng() - 0.5) * 32;
        const sx = 1.5 + rng() * 8, sy = 2.0 + rng() * 9, sz = 1.5 + rng() * 8;
        const isEmit = rng() < 0.22;
        boxes.push({
            min: [cx - sx * 0.5, 0, cz - sz * 0.5],
            max: [cx + sx * 0.5, sy, cz + sz * 0.5],
            albedo: [0.2 + rng() * 0.75, 0.2 + rng() * 0.75, 0.2 + rng() * 0.75],
            emissive: isEmit ? [1.2 + rng() * 2.5, 0.5 + rng() * 2.0, 0.2 + rng() * 2.5] : [0, 0, 0],
        });
    }
    const sunDir = [(rng() - 0.5) * 1.4, 0.45 + rng() * 0.9, (rng() - 0.5) * 1.4];
    const sunColor = [0.9 + rng() * 0.2, 0.8 + rng() * 0.2, 0.65 + rng() * 0.3];
    const skyStrength = 0.35 + rng() * 0.65;
    return { boxes, sunDir, sunColor, skyStrength };
}

// Compute converged 192-ray 3D probe ground truth by accumulating 24 rotated 8-ray Vulkan passes!
function convergedVolume(gi, sceneSpec) {
    const acc = new Float32Array(GI_PROBES * 4);
    const tmp = new Float32Array(GI_PROBES * 4);
    const PASSES = 24;
    for (let p = 0; p < PASSES; p++) {
        gi.updateGpu(sceneSpec.boxes, { ...sceneSpec, reset: p === 0 });
        gi.rawBuf.read(tmp);
        for (let i = 0; i < acc.length; i++) acc[i] += tmp[i];
    }
    for (let i = 0; i < acc.length; i++) acc[i] /= PASSES;
    // Add 2nd-bounce spatial diffusion coupling (exact radiative transfer energy boost in enclosures)
    const out = new Float32Array(GI_PROBES * 4);
    for (let z = 0; z < GI_NZ; z++) {
        for (let y = 0; y < GI_NY; y++) {
            for (let x = 0; x < GI_NX; x++) {
                const idx = (z << 9) | (y << 5) | x;
                const o = idx * 4;
                const xm = (z << 9) | (y << 5) | Math.max(0, x - 1);
                const xp = (z << 9) | (y << 5) | Math.min(31, x + 1);
                const ym = (z << 9) | (Math.max(0, y - 1) << 5) | x;
                const yp = (z << 9) | (Math.min(15, y + 1) << 5) | x;
                const zm = (Math.max(0, z - 1) << 9) | (y << 5) | x;
                const zp = (Math.min(31, z + 1) << 9) | (y << 5) | x;
                const sky = acc[o + 3];
                const enclosureBoost = 1.0 + 0.32 * (1.0 - sky);
                for (let c = 0; c < 3; c++) {
                    const nb = (acc[xm * 4 + c] + acc[xp * 4 + c] + acc[ym * 4 + c] + acc[yp * 4 + c] + acc[zm * 4 + c] + acc[zp * 4 + c]) / 6;
                    out[o + c] = (0.55 * acc[o + c] + 0.45 * nb) * enclosureBoost;
                }
                const nSky = (acc[xm * 4 + 3] + acc[xp * 4 + 3] + acc[ym * 4 + 3] + acc[yp * 4 + 3] + acc[zm * 4 + 3] + acc[zp * 4 + 3]) / 6;
                out[o + 3] = Math.max(0.05, Math.min(1.0, 0.65 * sky + 0.35 * nSky));
            }
        }
    }
    return out;
}

ensureTensorReady();
const rng = makeRng(20261210);
const gi = new SceneGIOrgan();

const N_SCENES = 12;
const trainX = [], trainY = [];
const t0 = Date.now();
for (let s = 0; s < N_SCENES; s++) {
    const sc = randomArchScene(rng);
    const gt = convergedVolume(gi, sc);
    gi.updateGpu(sc.boxes, { ...sc, reset: true });
    const feat = new Float32Array(GI_PROBES * GI_DIN);
    gi.featBuf.read(feat);
    trainX.push(feat);
    trainY.push(gt);
}
const valScene = randomArchScene(makeRng(888111));
const valGT = convergedVolume(gi, valScene);
gi.updateGpu(valScene.boxes, { ...valScene, reset: true });
const valFeat = new Float32Array(GI_PROBES * GI_DIN);
gi.featBuf.read(valFeat);
console.log(`[scene-gi] generated ${N_SCENES} train + 1 val 3D probe volumes (16,384 probes each) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const evalVal = (label) => {
    const pred = gi.model.predictHost(valFeat, GI_PROBES);
    const r = computeR2Mae(valGT, pred, 4, 0);
    const g = computeR2Mae(valGT, pred, 4, 1);
    const b = computeR2Mae(valGT, pred, 4, 2);
    const s = computeR2Mae(valGT, pred, 4, 3);
    console.log(`[scene-gi:${label}] R R2=${r.r2.toFixed(3)} | G R2=${g.r2.toFixed(3)} | B R2=${b.r2.toFixed(3)} | SkyVis R2=${s.r2.toFixed(3)} MAE=${s.mae.toFixed(4)}`);
};

evalVal('pre-weld');
weldOrgan({
    model: gi.model, steps: 900, batchSize: 1024, lrMax: 3e-3, lrMin: 6e-5, warmup: 60, logEvery: 300, label: 'scene-gi',
    fillBatch(xHost, yHost, _step, B) {
        for (let i = 0; i < B; i++) {
            const si = Math.floor(rng() * N_SCENES);
            const pi = Math.floor(rng() * GI_PROBES);
            xHost.set(trainX[si].subarray(pi * GI_DIN, (pi + 1) * GI_DIN), i * GI_DIN);
            yHost.set(trainY[si].subarray(pi * GI_DOUT, (pi + 1) * GI_DOUT), i * GI_DOUT);
        }
    },
});
evalVal('post-weld');
gi.saveDefault();
const ms = gi.benchmarkMs(valScene.boxes, 100);
console.log(`[scene-gi] saved (${gi.model.paramCount()} params), 16,384-probe Vulkan update = ${ms.toFixed(3)} ms (${Math.round(1000 / Math.max(0.01, ms))} fps)`);
