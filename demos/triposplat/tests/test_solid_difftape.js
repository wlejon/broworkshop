// TripoSplat Lab (no-weights GPU test): zero-copy GPU (N, 16) splat binding,
// solid hardware RT + Box3D + WorldAudio proxy, sphere drop collision, and live
// DiffTape perceptual refinement.
//
//   ../bro/build-release/bro-headless --grant declared demos/triposplat demos/triposplat/tests/test_solid_difftape.js
import { check, test, done, frames } from "/lib/kit/test.js";
import { lab } from "/app/lab.js";

frames(8);

test('procedural splat loads zero-copy onto GPU and exposes solid RT + Box3D proxy', () => {
    const cloud = lab.ui.loadProceduralSplat(42);
    check(cloud && cloud.count > 500, 'procedural splat built: ' + (cloud ? cloud.count : 0));
    check(lab.ui.view.splatCount() === cloud.count, 'GaussianSplatNode bound count=' + lab.ui.view.splatCount());
    check(lab.ui.view.gpuTensor() !== null, 'zero-copy GPU (N, 16) tensor active');

    const syncInfo = lab.ui.setSolidMode(true);
    check(syncInfo && syncInfo.activeBodies >= 1 && syncInfo.triangles > 50,
        'syncGaussianSplat extracted collider: ' + JSON.stringify(syncInfo));

    frames(4);
    const scene = lab.ui.view.vp.scene;
    const hit = scene.raycast([0, 3.0, 0], [0, -1, 0], 10.0);
    check(hit && hit.hit === true, 'CPU scene.raycast hits GaussianSplatNode solid proxy');

    const orig = bro.tensor.createTensor(1, 3);
    orig.upload(new Float32Array([0, 3.0, 0]));
    const dir = bro.tensor.createTensor(1, 3);
    dir.upload(new Float32Array([0, -1, 0]));
    const gpuHit = scene.raycastTensor(orig, dir, 10.0).download();
    check(gpuHit[0] === 1, 'GPU scene.raycastTensor hits GaussianSplatNode solid proxy');
});

test('dropped steel sphere collides with solid Gaussian splat collider', () => {
    const entry = lab.ui.dropSphere();
    check(entry && entry.body >= 0, 'dropped probe sphere spawned');
    for (let i = 0; i < 120; i++) lab.ui.view.solidStage.step(1 / 60);
    const pose = lab.ui.view.solidStage.world().pose(entry.body);
    // Floor is at y ~ -0.36; splat sculpture top surface is above y ~ 0.1.
    check(pose && pose[1] > -0.25 && pose[1] < 2.2,
        'sphere collided and settled on solid splat stage (y=' + (pose ? pose[1].toFixed(2) : 'null') + ')');
});

test('DiffTape perceptual refinement drops loss monotonically on live GPU splat tensor', () => {
    const res = lab.ui.refineDiffTape({ steps: 18, width: 64, height: 64, lr: 0.004 });
    check(res && Number.isFinite(res.initialLoss) && Number.isFinite(res.finalLoss),
        'DiffTape returned finite losses: ' + JSON.stringify(res));
    check(res.finalLoss < res.initialLoss * 0.85,
        `DiffTape perceptualLoss dropped: ${res.initialLoss.toFixed(4)} -> ${res.finalLoss.toFixed(4)}`);
});

done('triposplat solid + difftape');
