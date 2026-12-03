// lib/tests/test_organ_kit.js — Verifies /lib/organ-kit.js (OrganResMLP, bkMlpSource GPU & @cpu
// codegen, weldOrgan, < 1e-5 parity) AND /lib/scene-gi-organ.js (3D Vulkan irradiance volume).

import { test, check, done } from "/lib/kit/test.js";
import { ensureTensorReady } from "/lib/bro-nn.js";
import {
    OrganResMLP, bkMlpSource, bkStencilSource, weldOrgan, maxAbsDiff, computeR2Mae, makeRng,
} from "/lib/organ-kit.js";
import { SceneGIOrgan, GI_PROBES, GI_DIN } from "/lib/scene-gi-organ.js";

test('organ-kit: auto-generated Vulkan GPU + @cpu SIMD .bk matches bro.tensor to < 1e-5', () => {
    ensureTensorReady();
    const DIN = 8, DOUT = 3, H = 32, N = 256;
    const model = new OrganResMLP(DIN, DOUT, { hidden: H, seed: 42, anchorMap: [[0, 0, 1.0], [1, 1, 1.0], [2, 2, 1.0]] });
    const rng = makeRng(12345);

    weldOrgan({
        model, steps: 200, batchSize: 128, lrMax: 4e-3, lrMin: 1e-4, warmup: 20, logEvery: 0, label: 'synth',
        fillBatch(x, y, _step, B) {
            for (let i = 0; i < B; i++) {
                const a = rng() * 2 - 1, b = rng() * 2 - 1, c = rng() * 2 - 1;
                const o = i * DIN;
                x[o + 0] = a; x[o + 1] = b; x[o + 2] = c;
                x[o + 3] = a * a; x[o + 4] = b * b; x[o + 5] = a * b; x[o + 6] = Math.sin(c); x[o + 7] = Math.cos(a);
                y[i * DOUT + 0] = a + 0.3 * a * b;
                y[i * DOUT + 1] = b - 0.25 * Math.sin(c);
                y[i * DOUT + 2] = c + 0.2 * (a * a - b * b);
            }
        },
    });

    const gen = bkMlpSource([{ name: 'synth', cIn: DIN, cOut: DOUT, hidden: H }]);
    const bkSrc = `
${gen.code}
${bkStencilSource()}
@kernel @grid(1)
fn k_gpu(g: grid<1>, f: read_store<f32, 1>, w: read_store<f32, 1>, out: write_store<f32, 1>, n: i32) {
    let i = g.x() as i32;
    if i >= n { return; }
    let v = eval_synth(f, i * ${DIN}, w);
    out[i * 3 + 0] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
}
@kernel @cpu @grid(1)
fn k_cpu(g: grid<1>, f: read_store<f32, 1>, w: read_store<f32, 1>, out: write_store<f32, 1>, n: i32) {
    let i = g.x() as i32;
    if i >= n { return; }
    let v = eval_synth(f, i * ${DIN}, w);
    out[i * 3 + 0] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
}
`;
    const mod = bro.kernel.compile(bkSrc, { file: 'test_organ_kit.bk' });
    const xHost = new Float32Array(N * DIN);
    const yTrue = new Float32Array(N * DOUT);
    for (let i = 0; i < N; i++) {
        const a = rng() * 2 - 1, b = rng() * 2 - 1, c = rng() * 2 - 1;
        const o = i * DIN;
        xHost[o + 0] = a; xHost[o + 1] = b; xHost[o + 2] = c;
        xHost[o + 3] = a * a; xHost[o + 4] = b * b; xHost[o + 5] = a * b; xHost[o + 6] = Math.sin(c); xHost[o + 7] = Math.cos(a);
        yTrue[i * DOUT + 0] = a + 0.3 * a * b;
        yTrue[i * DOUT + 1] = b - 0.25 * Math.sin(c);
        yTrue[i * DOUT + 2] = c + 0.2 * (a * a - b * b);
    }
    const wHost = new Float32Array(gen.totalFloats);
    model.packInto(wHost, 0);

    const tOut = model.predictHost(xHost, N);
    const xBuf = bro.kernel.createBuffer(xHost);
    const wBuf = bro.kernel.createBuffer(wHost);
    const gBuf = bro.kernel.createBuffer(N * DOUT * 4);
    mod.kernel('k_gpu').dispatch([N], xBuf, wBuf, gBuf, N);
    const gOut = new Float32Array(N * DOUT);
    gBuf.read(gOut);

    const cOut = new Float32Array(N * DOUT);
    mod.kernel('k_cpu').run([N], xHost, wHost, cOut, N);

    const diffGpu = maxAbsDiff(tOut, gOut);
    const diffCpu = maxAbsDiff(tOut, cOut);
    const m0 = computeR2Mae(yTrue, tOut, 3, 0);
    console.log(`[organ-kit] R2=${m0.r2.toFixed(4)}, parity GPU=${diffGpu.toExponential(2)}, @cpu=${diffCpu.toExponential(2)}`);
    check(m0.r2 > 0.99, `welded organ R2 > 0.99 (got ${m0.r2.toFixed(4)})`);
    check(diffGpu < 1e-5, `Vulkan GPU parity < 1e-5 (got ${diffGpu.toExponential(2)})`);
    check(diffCpu < 1e-5, `@cpu SIMD parity < 1e-5 (got ${diffCpu.toExponential(2)})`);
});

test('scene-gi-organ: loads welded 3D GI volume, < 0.6 ms Vulkan update, GPU-vs-tensor parity', () => {
    const gi = new SceneGIOrgan();
    const ok = gi.loadDefault();
    check(ok, 'scene_gi_organ.safetensors loaded');

    const boxes = [
        { min: [-24, -1, -24], max: [24, 0, 24], albedo: [0.55, 0.52, 0.48] },
        { min: [-6, 0, -4], max: [-2, 6, 4], albedo: [0.85, 0.18, 0.16] },
        { min: [4, 0, -2], max: [7, 4, 2], albedo: [0.2, 0.45, 0.85], emissive: [0.6, 1.4, 2.2] },
    ];
    gi.updateGpu(boxes, { reset: true });
    const feat = new Float32Array(GI_PROBES * GI_DIN);
    const gpuOut = new Float32Array(GI_PROBES * 4);
    gi.featBuf.read(feat);
    gi.giTexBuf.read(gpuOut);

    const tOut = gi.model.predictHost(feat, GI_PROBES);
    let maxD = 0;
    for (let i = 0; i < GI_PROBES; i++) {
        for (let c = 0; c < 3; c++) maxD = Math.max(maxD, Math.abs(Math.max(0, tOut[i * 4 + c]) - gpuOut[i * 4 + c]));
        maxD = Math.max(maxD, Math.abs(Math.max(0.05, Math.min(1, tOut[i * 4 + 3])) - gpuOut[i * 4 + 3]));
    }
    const ms = gi.benchmarkMs(boxes, 120);
    console.log(`[scene-gi-organ] 16,384 probes, ${gi.model.paramCount()} params, Vulkan=${ms.toFixed(3)} ms (${Math.round(1000 / Math.max(0.01, ms))} fps), parity=${maxD.toExponential(2)}`);
    check(maxD < 1e-4, `SceneGIOrgan parity < 1e-4 (got ${maxD.toExponential(2)})`);
    check(ms < 0.6, `SceneGIOrgan 16,384-probe update < 0.6 ms (got ${ms.toFixed(3)} ms)`);
});

done('organ-kit');
