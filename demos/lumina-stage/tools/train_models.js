// tools/train_models.js — trains Lumina Stage's three denoisers in bro-headless on bro.tensor.
//   bro-headless --grant files demos/lumina-stage demos/lumina-stage/tools/train_models.js
// Targets: the scene's own estimator (render_kernel.js k_samples) at TARGET_SPP over the whole
// quarter-res grid of random scenes. Inputs: the same estimator at INPUT_SPP with a fresh seed
// every step, over random crops, so the networks never see the same noise twice.

import { ensureTensorReady } from "/lib/bro-nn.js";
import { PANEL_SWATCHES, SAMPLE_CHANNELS, LuminaRenderEngine, neuralGridFor } from "/app/render_kernel.js";
import { LuminaModelFleet, MODEL_SPECS, INPUT_SPP, packInput, packTarget } from "/app/fleet.js";

const VIEW_W = 1600, VIEW_H = 960;
const { gw: GW, gh: GH } = neuralGridFor(VIEW_W, VIEW_H);
const CELLS = GW * GH;
const NUM_SCENES = +(globalThis.LUMINA_SCENES ?? 320);
const TARGET_SPP = 4096;
const TARGET_PASS_SPP = 128;
const CROP = 128;
const BATCH = 8;
const STEPS = +(globalThis.LUMINA_STEPS ?? 6000);

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function hsv(h, s, v) {
    const f = (n) => {
        const k = (n + h * 6) % 6;
        return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)];
}

const SWATCHES = Object.values(PANEL_SWATCHES).map((s) => s.rgb);

function randomScene(rng, i) {
    const canonical = i < 3;
    return {
        roomId: i % 3,
        lightX: canonical ? 0.25 : (rng() * 2 - 1) * 1.85,
        lightZ: canonical ? -0.25 : (rng() * 2 - 1) * 1.55,
        panelX: canonical ? -1.05 : (rng() * 2 - 1) * 2.1,
        panelZ: canonical ? -0.55 : -1.6 + rng() * 2.8,
        panelColor: canonical ? PANEL_SWATCHES.crimson.rgb
            : (rng() < 0.6 ? SWATCHES[Math.floor(rng() * SWATCHES.length)] : hsv(rng(), 0.3 + 0.7 * rng(), 0.5 + 0.5 * rng())),
        orbX: canonical ? 0.45 : (rng() * 2 - 1) * 1.8,
        orbZ: canonical ? -0.45 : -1.4 + rng() * 2.6,
        orbRough: canonical ? 0.12 : 0.04 + rng() * 0.36,
        sunEl: canonical ? 1.05 : 0.8 + rng() * 0.5,
        sunAz: canonical ? 0.38 : (rng() * 2 - 1) * 0.75,
    };
}

// Converged V/E/G (channels 0..6) over the whole grid: TARGET_SPP samples in passes.
function convergedGrid(engine, scene, seedBase, scratch, out) {
    const passes = TARGET_SPP / TARGET_PASS_SPP;
    out.fill(0);
    for (let p = 0; p < passes; p++) {
        engine.sampleRegion(scene, VIEW_W, VIEW_H, GW, GH, 0, 0, GW, GH, TARGET_PASS_SPP, seedBase + p * 7919, scratch, false);
        for (let i = 0; i < 7 * CELLS; i++) out[i] += scratch[i];
    }
    for (let i = 0; i < 7 * CELLS; i++) out[i] /= passes;
    return out;
}

function cropOf(full, x0, y0, out) {
    for (let c = 0; c < 7; c++) {
        for (let y = 0; y < CROP; y++) {
            const src = c * CELLS + (y0 + y) * GW + x0;
            out.set(full.subarray(src, src + CROP), c * CROP * CROP + y * CROP);
        }
    }
    return out;
}

ensureTensorReady();
const g = bro.tensor;
console.log(`[lumina] backend=${g.backend}, grid ${GW}x${GH}, ${NUM_SCENES} scenes at ${TARGET_SPP} spp, inputs at ${INPUT_SPP} spp`);
const engine = new LuminaRenderEngine();
const fleet = new LuminaModelFleet();
const rng = makeRng(20261128);

// ---- Targets ------------------------------------------------------------------------------
const scenes = [];
const targets = [];
const fullScratch = new Float32Array(SAMPLE_CHANNELS * CELLS);
const t0 = Date.now();
for (let i = 0; i < NUM_SCENES; i++) {
    const scene = randomScene(rng, i);
    scenes.push(scene);
    targets.push(convergedGrid(engine, scene, 1000 + i * 104729, fullScratch, new Float32Array(7 * CELLS)));
    if ((i + 1) % 20 === 0) console.log(`[targets] ${i + 1}/${NUM_SCENES} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

// ---- Training -----------------------------------------------------------------------------
const CC = CROP * CROP;
const cropSamp = new Float32Array(SAMPLE_CHANNELS * CC);
const cropConv = new Float32Array(7 * CC);
const trainers = MODEL_SPECS.map((s) => ({
    spec: s,
    model: fleet.models[s.key],
    xHost: new Float32Array(BATCH * s.cIn * CC),
    yHost: new Float32Array(BATCH * s.cOut * CC),
    xT: g.createTensor(BATCH, s.cIn * CC, 'fp32'),
    yT: g.createTensor(BATCH, s.cOut * CC, 'fp32'),
    dY: g.createTensor(BATCH, s.cOut * CC, 'fp32'),
    loss: 0,
}));

const LR_MAX = 2e-3, LR_MIN = 3e-5, WARMUP = 200;
const tTrain = Date.now();
for (let step = 1; step <= STEPS; step++) {
    for (let b = 0; b < BATCH; b++) {
        const si = Math.floor(rng() * NUM_SCENES);
        const x0 = Math.floor(rng() * (GW - CROP + 1));
        const y0 = Math.floor(rng() * (GH - CROP + 1));
        engine.sampleRegion(scenes[si], VIEW_W, VIEW_H, GW, GH, x0, y0, CROP, CROP, INPUT_SPP,
            (step * 131 + b * 17 + 5) >>> 0, cropSamp);
        cropOf(targets[si], x0, y0, cropConv);
        for (const t of trainers) {
            packInput(t.spec.key, cropSamp, CC, t.xHost, b * t.spec.cIn * CC);
            packTarget(t.spec.key, cropConv, cropSamp, CC, t.yHost, b * t.spec.cOut * CC);
        }
    }
    const tt = (step - 1) / Math.max(1, STEPS - 1);
    const lr = step < WARMUP ? LR_MAX * step / WARMUP : LR_MIN + 0.5 * (LR_MAX - LR_MIN) * (1 + Math.cos(Math.PI * tt));
    for (const t of trainers) {
        t.xT.upload(t.xHost);
        t.yT.upload(t.yHost);
        const pred = t.model.forward(t.xT, BATCH, CROP, CROP, true);
        const loss = g.mseVecForward(pred, t.yT);
        g.mseVecBackward(pred, t.yT, t.dY);
        t.model.backward(t.dY);
        t.model.stepAdam(lr, step);
        t.loss = t.loss === 0 ? loss : t.loss * 0.98 + loss * 0.02;
    }
    if (step % 250 === 0 || step === STEPS) {
        const parts = trainers.map((t) => `${t.spec.key}=${t.loss.toExponential(3)}`).join(' ');
        console.log(`[train] step ${step}/${STEPS} lr=${lr.toExponential(2)} ${parts} (${((Date.now() - tTrain) / 1000).toFixed(0)} s)`);
    }
}
g.sync();

const modelsDir = bro.resolvePath('models');
fleet.saveAll(modelsDir);

// ---- Held-out check: denoised vs raw-input error against fresh converged scenes -------------
const verify = new LuminaModelFleet();
verify.loadAll(modelsDir);
const vrng = makeRng(777001);
const sums = { V: [0, 0], E: [0, 0], G: [0, 0] };
for (let k = 0; k < 6; k++) {
    const scene = randomScene(vrng, 3 + k);
    const conv = convergedGrid(engine, scene, 5_000_000 + k * 31, fullScratch, new Float32Array(7 * CELLS));
    const samp = new Float32Array(engine.sampleGrid(scene, VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed: 99 + k }));
    const rad = verify.infer(samp, GW, GH);
    for (let i = CELLS; i < 7 * CELLS; i++) conv[i] = Math.log1p(Math.max(0, conv[i])); // E, G as the nets see them
    const acc = (name, c0, c1) => {
        for (let i = c0 * CELLS; i < c1 * CELLS; i++) {
            sums[name][0] += (samp[i] - conv[i]) ** 2 / ((c1 - c0) * CELLS * 6);
            sums[name][1] += (rad[i] - conv[i]) ** 2 / ((c1 - c0) * CELLS * 6);
        }
    };
    acc('V', 0, 1);
    acc('E', 1, 4);
    acc('G', 4, 7);
}
for (const [name, [raw, den]] of Object.entries(sums)) {
    console.log(`[verify] ${name}: ${INPUT_SPP}-spp input MSE ${raw.toExponential(3)} -> denoised ${den.toExponential(3)} (${(10 * Math.log10(raw / den)).toFixed(1)} dB better)`);
}
console.log(`[summary] total params=${verify.totalParamCount()}, three passes on ${GW}x${GH} = ${verify.benchmarkPureNeuralMs(20).toFixed(2)} ms`);
