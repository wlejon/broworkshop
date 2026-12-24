// lib-tests/test_difftape_splat_world.js — End-to-end non-ML guard exercising
// bro's zero-copy VRAM interop, unified DiffTape (splatRender + perceptualLoss,
// modalSynth + audioPerceptualLoss, .bk @knob VJP), GPU captureGBufferTensors,
// and solid GaussianSplatNode RT + Box3D collider sync.

import { check, test, done, frames, skip } from "/lib/kit/test.js";

if (!bro?.tensor?.createTape || !bro?.tensor?.createSharedBuffer) {
    skip('bro.tensor.createTape / createSharedBuffer unavailable');
}

bro.tensor.init();

const canvas = document.createElement('canvas');
canvas.width = 96;
canvas.height = 96;
document.body.appendChild(canvas);
flush();

const scene = canvas.getContext('scene');
if (!scene) skip('no GPU scene context');

scene.setToneMap({ mode: 'linear', gamma: 1 });
scene.setAmbient(0.25, 0.25, 0.28);
scene.createLight({ type: 'directional', direction: [-0.3, -0.9, -0.3], color: [1, 0.96, 0.9], intensity: 2.5, castsShadow: true });
scene.setCamera({ fov: 50, near: 0.1, far: 80, position: [0, 2.5, 4.5], target: [0, 0, 0], up: [0, 1, 0] });

function makeSharedSplatGrid() {
    const coords = [];
    for (let ix = -3; ix <= 3; ix++) {
        for (let iz = -3; iz <= 3; iz++) {
            coords.push([ix * 0.32, 0.0, iz * 0.32]);
        }
    }
    const N = coords.length;
    const shared = bro.tensor.createSharedBuffer(N, 16);
    const rows = new Float32Array(N * 16);
    for (let i = 0; i < N; i++) {
        const o = i * 16;
        rows[o + 0] = coords[i][0]; rows[o + 1] = coords[i][1]; rows[o + 2] = coords[i][2]; rows[o + 3] = 0.92;
        rows[o + 4] = 0.24; rows[o + 5] = 0.18; rows[o + 6] = 0.24; rows[o + 7] = 0.0;
        rows[o + 8] = 0; rows[o + 9] = 0; rows[o + 10] = 0; rows[o + 11] = 1;
        rows[o + 12] = 0.85; rows[o + 13] = 0.35; rows[o + 14] = 0.22; rows[o + 15] = 0.0;
    }
    shared.tensor.upload(rows);
    shared.syncToEngine?.();
    return { shared, count: N };
}

test('zero-copy GaussianSplatNode renders, exports G-buffer tensors, and syncs Box3D collider', () => {
    const { shared, count } = makeSharedSplatGrid();
    const splat = scene.createGaussianSplat({ name: 'shared_slab', buffer: shared.buffer, count });
    check(splat.splatCount === count, 'splatCount=' + splat.splatCount);
    splat.setRaytraceProxy({ resolution: 36, isoLevel: 0.18, castsShadow: true });
    frames(3);

    const gbuf = scene.captureGBufferTensors({ width: 64, height: 64 });
    check(gbuf && gbuf.hdr && gbuf.position && gbuf.normal && gbuf.albedo && gbuf.material,
        'captureGBufferTensors exported all 6 zero-copy GPU tensors');

    const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
    const sync = world.syncGaussianSplat(splat, { material: 'stone' });
    check(sync && sync.activeBodies === 1 && sync.triangles > 20, 'syncGaussianSplat built collider');
    const ball = world.addSphere({ position: [0, 2.0, 0], radius: 0.25, mass: 1.0, restitution: 0.1 });
    for (let s = 0; s < 100; s++) world.step(1 / 60);
    const p = world.pose(ball);
    check(p[1] > 0.15 && p[1] < 1.2, 'sphere landed on GaussianSplatNode collider (y=' + p[1].toFixed(2) + ')');
    world.destroy();

    // Differentiable splatRender + perceptualLoss optimization directly on shared VRAM
    const target = bro.tensor.createTensor(32 * 32, 4);
    const tHost = new Float32Array(32 * 32 * 4);
    for (let i = 0; i < 32 * 32; i++) { tHost[i * 4 + 0] = 0.25; tHost[i * 4 + 1] = 0.65; tHost[i * 4 + 2] = 0.85; tHost[i * 4 + 3] = 1.0; }
    target.upload(tHost);

    const tape = bro.tensor.createTape();
    tape.param(shared.tensor);
    let l0 = 0, lN = 0;
    for (let step = 0; step < 10; step++) {
        tape.begin();
        const pred = tape.splatRender(shared.tensor, scene, 32, 32);
        const loss = tape.perceptualLoss(pred, target, { width: 32, height: 32, inputSpace: 'linear' });
        if (step === 0) l0 = loss;
        lN = loss;
        tape.backward();
        tape.adamStep({ lr: 0.04 });
    }
    check(lN < l0 * 0.85, `DiffTape splatRender + perceptualLoss dropped: ${l0.toFixed(4)} -> ${lN.toFixed(4)}`);
    splat.destroy();
});

test('DiffTape modalSynth + audioPerceptualLoss optimizes physical modal resonator parameters on GPU', () => {
    const SR = 48000;
    const numSamples = 2048;
    const targetModes = bro.tensor.createTensor(2, 4);
    targetModes.upload(new Float32Array([
        440.0, 0.24, 0.45, 0.0,
        920.0, 0.14, 0.30, 0.0,
    ]));
    const refTape = bro.tensor.createTape();
    refTape.begin();
    const targetWave = refTape.modalSynth(targetModes, numSamples, { sampleRate: SR });

    const scaleHost = new Float32Array([
        200.0, 0.10, 0.20, 0.10,
        200.0, 0.10, 0.20, 0.10,
    ]);
    const initHost = new Float32Array([
        390.0, 0.14, 0.24, 0.0,
        840.0, 0.08, 0.15, 0.0,
    ]);
    const uInit = new Float32Array(8);
    for (let i = 0; i < 8; i++) uInit[i] = initHost[i] / scaleHost[i];
    const scaleT = bro.tensor.createTensor(2, 4);
    scaleT.upload(scaleHost);
    const uParam = bro.tensor.createTensor(2, 4);
    uParam.upload(uInit);

    const tape = bro.tensor.createTape();
    tape.param(uParam);
    let a0 = 0, aN = 0;
    for (let step = 0; step < 30; step++) {
        tape.begin();
        const modesScaled = tape.mul(uParam, scaleT);
        const predWave = tape.modalSynth(modesScaled, numSamples, { sampleRate: SR });
        const loss = tape.audioPerceptualLoss(predWave, targetWave, { sampleRate: SR });
        if (step === 0) a0 = loss;
        aN = loss;
        tape.backward();
        tape.adamStep({ lr: 0.04 });
    }
    check(aN < a0 * 0.75, `DiffTape modalSynth + audioPerceptualLoss dropped: ${a0.toFixed(4)} -> ${aN.toFixed(4)}`);
});

test('DiffTape differentiates .bk @knob kernel directly alongside GPU tensors', () => {
    const mod = bro.kernel.compile(`
        @knob const GAIN: f32 = 0.25;
        @kernel @grid(1)
        pub fn scale_sig(g: grid<1>, inp: read_store<f32, 1>, out: write_store<f32, 1>) {
            let i: i32 = g.x();
            out[i] = inp[i] * GAIN;
        }
    `, { file: 'tape_knob_test.bk', runtimeKnobs: true });

    const N = 64;
    const x = bro.tensor.createTensor(N, 1);
    const y = bro.tensor.createTensor(N, 1);
    const xh = new Float32Array(N);
    const yh = new Float32Array(N);
    for (let i = 0; i < N; i++) { xh[i] = (i + 1) / N; yh[i] = xh[i] * 1.5; }
    x.upload(xh);
    y.upload(yh);

    const tape = bro.tensor.createTape();
    tape.knobs(mod, ['GAIN']);
    let k0 = 0, kN = 0;
    for (let step = 0; step < 30; step++) {
        tape.begin();
        const pred = tape.kernel(mod, 'scale_sig', N, [x], { outShape: [N, 1] });
        const loss = tape.mseLoss(pred, y);
        if (step === 0) k0 = loss;
        kN = loss;
        tape.backward();
        tape.adamStep({ lr: 0.08 });
    }
    const fitted = tape.knobValue(mod, 'GAIN');
    check(kN < k0 * 0.1, `DiffTape .bk @knob loss dropped: ${k0.toFixed(5)} -> ${kN.toFixed(5)} (GAIN=${fitted.toFixed(3)})`);
});

done('difftape + splat world');
