// tools/train_models.js — 2-Stage welding for Lumina Stage v2's Separable B3-Spline + Spatial
// Refiner Neural GI Operator (~85s total on RTX 4090).
//   bro-headless --grant files demos/lumina-stage demos/lumina-stage/tools/train_models.js

import { ensureTensorReady } from "/lib/bro-nn.js";
import { PANEL_SWATCHES, SAMPLE_CHANNELS, LuminaRenderEngine, neuralGridFor } from "/app/render_kernel.js";
import { LuminaModelFleet, MODEL_SPECS, REFINER_SPEC, INPUT_SPP, packTargetPixels } from "/app/fleet.js";

const VIEW_W = 1600, VIEW_H = 960;
const { gw: GW, gh: GH } = neuralGridFor(VIEW_W, VIEW_H);
const CELLS = GW * GH;
const NUM_SCENES = +(globalThis.LUMINA_SCENES ?? 84);
const TARGET_SPP = 2048;
const TARGET_PASS_SPP = 128;
const STEPS_S1 = +(globalThis.LUMINA_STEPS_S1 ?? 320);
const STEPS_S2 = +(globalThis.LUMINA_STEPS_S2 ?? 200);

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

ensureTensorReady();
const g = bro.tensor;
console.log(`[lumina-v2] backend=${g.backend}, full-frame ${GW}x${GH}, ${NUM_SCENES} scenes @ ${TARGET_SPP} spp`);
const engine = new LuminaRenderEngine();
const fleet = new LuminaModelFleet();
const rng = makeRng(20261205);

const scenes = [];
const targets = [];
const fullScratch = new Float32Array(SAMPLE_CHANNELS * CELLS);
const t0 = Date.now();
for (let i = 0; i < NUM_SCENES; i++) {
    const scene = randomScene(rng, i);
    scenes.push(scene);
    targets.push(convergedGrid(engine, scene, 1000 + i * 104729, fullScratch, new Float32Array(7 * CELLS)));
    if ((i + 1) % 28 === 0 || i + 1 === NUM_SCENES) {
        console.log(`[targets] ${i + 1}/${NUM_SCENES} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    }
}

const vrng = makeRng(777001);
const valSet = [];
for (let k = 0; k < 6; k++) {
    const scene = randomScene(vrng, 3 + k);
    const conv = convergedGrid(engine, scene, 5_000_000 + k * 31, fullScratch, new Float32Array(7 * CELLS));
    for (let i = CELLS; i < 7 * CELLS; i++) conv[i] = Math.log1p(Math.max(0, conv[i]));
    const samp = new Float32Array(engine.sampleGrid(scene, VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed: 99 + k }));
    valSet.push({ scene, conv, samp });
}

function xrayEvaluate(label, fl) {
    const sums = { V: [0, 0], E: [0, 0], G: [0, 0] };
    for (const item of valSet) {
        const rad = fl.infer(item.samp, GW, GH);
        const acc = (name, c0, c1) => {
            for (let i = c0 * CELLS; i < c1 * CELLS; i++) {
                sums[name][0] += (item.samp[i] - item.conv[i]) ** 2 / ((c1 - c0) * CELLS * valSet.length);
                sums[name][1] += (rad[i] - item.conv[i]) ** 2 / ((c1 - c0) * CELLS * valSet.length);
            }
        };
        acc('V', 0, 1); acc('E', 1, 4); acc('G', 4, 7);
    }
    const parts = Object.entries(sums).map(([k, [raw, den]]) =>
        `${k}: ${raw.toExponential(2)}->${den.toExponential(2)} (+${(10 * Math.log10(raw / Math.max(1e-12, den))).toFixed(1)} dB)`
    );
    console.log(`[xray:${label}] ${parts.join(' | ')}`);
}

xrayEvaluate('pre-weld-anchor', fleet);

// ---- Stage 1 Welding: 3-room balanced full-frame batches (288,000 pixels/step) ------------
const ROOMS = 3;
const N_BATCH = ROOMS * CELLS;
const tmpX = MODEL_SPECS.map((s) => new Float32Array(CELLS * s.cIn));
const trainers = MODEL_SPECS.map((s) => ({
    spec: s,
    model: fleet.models[s.key],
    xHost: new Float32Array(N_BATCH * s.cIn),
    yHost: new Float32Array(N_BATCH * s.cOut),
    xT: g.createTensor(N_BATCH, s.cIn, 'fp32'),
    yT: g.createTensor(N_BATCH, s.cOut, 'fp32'),
    dY: g.createTensor(N_BATCH, s.cOut, 'fp32'),
    loss: 0,
}));

const tS1 = Date.now();
for (let step = 1; step <= STEPS_S1; step++) {
    for (let r = 0; r < ROOMS; r++) {
        const si = Math.floor(rng() * (NUM_SCENES / 3)) * 3 + r;
        const seed = (step * 197 + r * 31 + 13) >>> 0;
        const sampBuf = engine.sampleGridGpu(scenes[si], VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed });
        fleet.organKernel.extractFeaturesFromGpu(sampBuf, GW, GH, tmpX[0], tmpX[1], tmpX[2]);
        for (let m = 0; m < trainers.length; m++) {
            const t = trainers[m];
            t.xHost.set(tmpX[m], r * CELLS * t.spec.cIn);
            packTargetPixels(t.spec.key, targets[si], CELLS, t.yHost, r * CELLS);
        }
    }
    const tt = (step - 1) / Math.max(1, STEPS_S1 - 1);
    const lr = step < 30 ? 3e-3 * step / 30 : 5e-5 + 0.5 * (3e-3 - 5e-5) * (1 + Math.cos(Math.PI * tt));
    for (const t of trainers) {
        t.xT.upload(t.xHost);
        t.yT.upload(t.yHost);
        const pred = t.model.forward(t.xT, N_BATCH, true);
        const loss = g.mseVecForward(pred, t.yT);
        g.mseVecBackward(pred, t.yT, t.dY);
        t.model.backward(t.dY);
        t.model.stepAdam(lr, step);
        t.loss = t.loss === 0 ? loss : t.loss * 0.92 + loss * 0.08;
    }
    if (step % 80 === 0 || step === STEPS_S1) {
        console.log(`[stage1] step ${step}/${STEPS_S1} ` + trainers.map((t) => `${t.spec.key}=${t.loss.toExponential(3)}`).join(' ') + ` (${((Date.now() - tS1) / 1000).toFixed(1)} s)`);
    }
}
g.sync();
fleet.syncGpuWeights();
xrayEvaluate('post-stage1', fleet);

// ---- Stage 2 Welding: Spatial PDE Refiner over Stage-1 Vulkan neighborhood context --------
const tmpRef = new Float32Array(CELLS * REFINER_SPEC.cIn);
const refXHost = new Float32Array(N_BATCH * REFINER_SPEC.cIn);
const refYHost = new Float32Array(N_BATCH * 7);
const refXT = g.createTensor(N_BATCH, REFINER_SPEC.cIn, 'fp32');
const refYT = g.createTensor(N_BATCH, 7, 'fp32');
const refDY = g.createTensor(N_BATCH, 7, 'fp32');
let refLoss = 0;

const tS2 = Date.now();
for (let step = 1; step <= STEPS_S2; step++) {
    for (let r = 0; r < ROOMS; r++) {
        const si = Math.floor(rng() * (NUM_SCENES / 3)) * 3 + r;
        const seed = (step * 251 + r * 43 + 9001) >>> 0;
        const sampBuf = engine.sampleGridGpu(scenes[si], VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed });
        fleet.organKernel.extractRefinerFeaturesFromGpu(sampBuf, GW, GH, tmpRef);
        refXHost.set(tmpRef, r * CELLS * REFINER_SPEC.cIn);
        packTargetPixels('refiner', targets[si], CELLS, refYHost, r * CELLS);
    }
    const tt = (step - 1) / Math.max(1, STEPS_S2 - 1);
    const lr = step < 25 ? 2e-3 * step / 25 : 4e-5 + 0.5 * (2e-3 - 4e-5) * (1 + Math.cos(Math.PI * tt));
    refXT.upload(refXHost);
    refYT.upload(refYHost);
    const pred = fleet.refiner.forward(refXT, N_BATCH, true);
    const loss = g.mseVecForward(pred, refYT);
    g.mseVecBackward(pred, refYT, refDY);
    fleet.refiner.backward(refDY);
    fleet.refiner.stepAdam(lr, step);
    refLoss = refLoss === 0 ? loss : refLoss * 0.92 + loss * 0.08;
    if (step % 50 === 0 || step === STEPS_S2) {
        console.log(`[stage2] step ${step}/${STEPS_S2} refiner=${refLoss.toExponential(3)} (${((Date.now() - tS2) / 1000).toFixed(1)} s)`);
    }
}
g.sync();

const modelsDir = bro.resolvePath('models');
fleet.saveAll(modelsDir);

const verify = new LuminaModelFleet();
verify.loadAll(modelsDir);
xrayEvaluate('post-stage2-spatial', verify);

engine.sampleGridGpu(valSet[0].scene, VIEW_W, VIEW_H, GW, GH, { spp: INPUT_SPP, seed: 99 });
verify.inferGpu(engine, GW, GH);
const gpuRad = new Float32Array(7 * CELLS);
engine.radBuf.read(gpuRad);
const cpuRad = verify.infer(valSet[0].samp, GW, GH);
let maxDiff = 0;
for (let i = 0; i < gpuRad.length; i++) maxDiff = Math.max(maxDiff, Math.abs(gpuRad[i] - cpuRad[i]));
const gpuMs = verify.benchmarkPureNeuralMs(160);
console.log(`[parity] Vulkan .bk vs bro.tensor maxAbsDiff=${maxDiff.toExponential(2)}`);
console.log(`[summary] total params=${verify.totalParamCount()} (vs 636,247 U-Net), 2-stage Vulkan pure neural ${GW}x${GH} = ${gpuMs.toFixed(3)} ms (${Math.round(1000 / Math.max(0.01, gpuMs))} fps)`);
