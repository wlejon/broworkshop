// test_fracture_net.js — verifies Wrecking Lab v3's directional 4-hop structural fracture organ,
// Vulkan-vs-bro.tensor parity, 48-ray GPU counterfactual Weak-Point Solver (< 2.5 ms), and
// real bro.dynamics proof that striking #1 weakpoint on Bridge collapses > 2.5x more cells than deck center!

import { check, test, done, frames, shot, setValue, clickOn } from "/lib/kit/test.js";
import { computeAuroc } from "/lib/organ-kit.js";
import { lab, SHOTS, rebuild, previewAtRay, scanWeakpoints, strikeWeakpoint, setMeshSkinEnabled, throwAt } from "/app/lab.js";
import { BUILDS } from "/app/buildings.js";
import { FRACTURE_DIN, FRACTURE_DOUT } from "/app/fracture_net.js";
import { SKIN_DIN, SKIN_DOUT } from "/app/mesh_skin.js";

function groundTruthRollout(buildName, origin, dir, shotKey, speed, steps = 75) {
    const spec = BUILDS[buildName]();
    const w = bro.dynamics.createWorld();
    w.addBox({ shape: 'box', half: [700, 1, 700], position: [0, -1.8, 0], mass: 0 });
    const st = w.addStructure({ members: spec.members, ties: spec.ties });
    const cells0 = new Float32Array(st.cells);
    const n = (cells0.length / 12) | 0;

    const hit = st.raycast(origin, dir, 200);
    const shotSpec = SHOTS[shotKey].spec;
    const entry = lab.predictor.resolveImpactPoint(hit.point, dir, shotSpec);
    const entryDist = Math.hypot(entry[0] - origin[0], entry[1] - origin[1], entry[2] - origin[2]);
    const reach = Math.max(0, entryDist - 12);
    const from = [origin[0] + dir[0] * reach, origin[1] + dir[1] * reach, origin[2] + dir[2] * reach];
    const vel = [dir[0] * speed, dir[1] * speed, dir[2] * speed];
    if (shotSpec.shape === 'sphere') w.addSphere({ ...shotSpec, position: from, velocity: vel, friction: 0.6 });
    else w.addBox({ ...shotSpec, position: from, velocity: vel, friction: 0.6 });

    const disp = new Float32Array(n);
    const t0 = Date.now();
    for (let s = 0; s < steps; s++) {
        w.step(1 / 60, 4);
        const m = st.moved();
        for (let k = 0; k < m.length; k += 8) {
            const ci = m[k] | 0;
            const c = ci * 12;
            const d = Math.hypot(m[k + 1] - cells0[c + 1], m[k + 2] - cells0[c + 2], m[k + 3] - cells0[c + 3]);
            if (d > disp[ci]) disp[ci] = d;
        }
    }
    const simMs = Date.now() - t0;
    const state = st.state();
    const label = new Uint8Array(n);
    let affected = 0;
    for (let i = 0; i < n; i++) {
        const a = (state[i] !== -1 || disp[i] > 0.08) ? 1 : 0;
        label[i] = a;
        affected += a;
    }
    const lost = n - st.counts.standing;
    w.destroy();
    return { hit, entry, n, label, affected, lost, simMs };
}

frames(4);

test('boot, speed & parity: 4-hop organ loads, < 1.0 ms GPU, < 1e-4 parity, audit clean', () => {
    check(lab.predictor && lab.predictor.loaded, 'fracture_organ.safetensors loaded');
    check(lab.world.counts.bodies === 1, 'stress preview & weakpoint reticles add zero physics bodies');

    setValue('#shot', 'truck');
    setValue('#speed', '40');
    const pred = previewAtRay({ origin: [3, 7.2, 42], dir: [0, 0, -1] }, 'truck', 40);
    check(pred && pred.nCells > 2000, `full tower analyzed: ${pred && pred.nCells} cells`);

    // Verify Vulkan .bk parity against bro.tensor OrganResMLP forward pass (< 1e-4).
    const n = pred.nCells;
    const feat = new Float32Array(n * FRACTURE_DIN);
    lab.predictor.extractImpactOrgansGpu([0, 8, 9], [0, 0, -1], SHOTS.truck.spec, 40, feat);
    const gpuPred = lab.predictor.predictImpact([0, 8, 9], [0, 0, -1], SHOTS.truck.spec, 40);
    const xT = bro.tensor.createTensor(n, FRACTURE_DIN, 'fp32');
    xT.upload(feat);
    const yT = lab.predictor.model.forward(xT, n, false);
    const refOut = new Float32Array(n * FRACTURE_DOUT);
    yT.download(refOut);
    let maxDiff = 0;
    for (let i = 0; i < n; i++) {
        const pRef = 1.0 / (1.0 + Math.exp(-Math.max(-20, Math.min(20, refOut[i * 2 + 0]))));
        const dRef = Math.exp(Math.max(0, Math.min(3, refOut[i * 2 + 1]))) - 1.0;
        maxDiff = Math.max(maxDiff, Math.abs(gpuPred.probs[i] - pRef), Math.abs(gpuPred.disps[i] - dRef));
    }
    console.log(`[wrecking-lab] Vulkan .bk vs bro.tensor parity maxAbsDiff=${maxDiff.toExponential(2)}`);
    check(maxDiff < 1e-4, `Vulkan .bk vs bro.tensor parity < 1e-4 (got ${maxDiff.toExponential(2)})`);

    const gpuMs = lab.predictor.benchmarkMs(200);
    const t0 = Date.now();
    for (let k = 0; k < 50; k++) lab.predictor.predictImpact([0, 8, 9], [0, 0, -1], SHOTS.truck.spec, 40);
    const fullMs = (Date.now() - t0) / 50;

    console.log(`[wrecking-lab] ${lab.predictor.model.paramCount()} params, ${pred.nCells} cells, pure GPU ${gpuMs.toFixed(3)} ms, end-to-end ${fullMs.toFixed(3)} ms (${Math.round(1000 / Math.max(0.01, fullMs))} fps)`);
    check(gpuMs < 1.0, `pure GPU < 1.0 ms (got ${gpuMs.toFixed(3)} ms)`);
    check(fullMs < 2.78, `end-to-end >= 360 fps (< 2.78 ms, got ${fullMs.toFixed(3)} ms)`);

    frames(2);
    shot('stress_preview_tower');
    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100, got ${audit.score}: ${JSON.stringify(audit.issues)}`);

    rebuild('block');
    previewAtRay({ origin: [0, 5.0, 36], dir: [0, 0, -1] }, 'truck', 40);
    frames(2);
    shot('stress_preview_block');

    // End-to-end mouse picking regression test (guards localPoint [x, y] -> pickRay -> unprojectLocal)
    rebuild('tower');
    frames(2);
    const rect = lab.vp.canvas.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    lab.vp.canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, buttons: 0, bubbles: true }));
    check(lab.lastPred !== null, 'mousemove hover picking previews fracture without unprojectLocal error');
    lab.vp.canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: cx, clientY: cy, button: 0, bubbles: true }));
    check(lab.thrown.length === 1, 'mousedown click picking launches projectile cleanly');
    rebuild('tower');
});

test('weakpoints: 48-ray GPU solver < 2.5 ms & Bridge #1 collapses > 2.5x more cells than deck center', () => {
    rebuild('bridge');
    frames(30);
    const c0 = lab.structure.counts;
    check(c0.standing === c0.cells, `bridge stands intact at rest: ${c0.standing}/${c0.cells}`);
    check(lab.world.counts.bodies === 1, `bridge adds zero extra bodies: ${lab.world.counts.bodies}`);

    // Warm up and benchmark 48-ray counterfactual GPU Weak-Point Solver
    const candRays = lab.predictor.buildCandidateRays(lab.structure, 48);
    check(candRays.length >= 24, `generated ${candRays.length} candidate rays on bridge`);
    lab.predictor.findOptimalWeakpoints(lab.structure, SHOTS.truck.spec, 40, 3, candRays);
    const t0 = Date.now();
    const ITERS = 20;
    let res = null;
    for (let k = 0; k < ITERS; k++) {
        res = lab.predictor.findOptimalWeakpoints(lab.structure, SHOTS.truck.spec, 40, 3, candRays);
    }
    const avgSolverMs = (Date.now() - t0) / ITERS;
    console.log(`[wrecking-lab] 48-ray GPU Weakpoint Solver on bridge (${candRays.length} rays): ${avgSolverMs.toFixed(2)} ms | #1 at [${res.weakpoints[0].point.map(v => v.toFixed(1)).join(', ')}] pred=${res.weakpoints[0].expectedAffected}`);
    check(avgSolverMs < 2.5, `48-ray GPU Weakpoint Solver must be < 2.5 ms (got ${avgSolverMs.toFixed(2)} ms)`);
    check(res.weakpoints.length === 3, `returned top-3 distinct weakpoints (got ${res.weakpoints.length})`);

    // Render glowing cyan weakpoint reticles + #1 stress preview on Bridge
    lab.weakpointsVisible = true;
    scanWeakpoints('truck', 40);
    frames(2);
    shot('weakpoint_bridge');
    lab.weakpointsVisible = false;

    // Ground-truth counterfactual proof in real bro.dynamics (120 steps): #1 weakpoint vs deck center!
    const top = res.weakpoints[0];
    const gtTop = groundTruthRollout('bridge', top.origin, top.dir, 'truck', 40, 120);
    const gtDeck = groundTruthRollout('bridge', [0, 13.0, 40], [0, 0, -1], 'truck', 40, 120);
    const ratio = gtTop.affected / Math.max(1, gtDeck.affected);
    console.log(`[wrecking-lab] Bridge counterfactual bro.dynamics: #1 weakpoint affected=${gtTop.affected} (lost=${gtTop.lost}) vs deck center affected=${gtDeck.affected} (lost=${gtDeck.lost}) -> ${ratio.toFixed(2)}x`);
    check(ratio > 2.5, `striking #1 weakpoint must collapse > 2.5x more cells than deck center (${gtTop.affected} vs ${gtDeck.affected}, ${ratio.toFixed(2)}x)`);
});

test('accuracy, calibration & monotonicity: tracks 75-step bro.dynamics outcomes across buildings', () => {
    const cases = [
        { build: 'tower',  origin: [-40, 3.0, 0],   dir: [1, 0, 0],  shot: 'truck',   speed: 60 },
        { build: 'tower',  origin: [3, 22.0, 42],   dir: [0, 0, -1], shot: 'wrecker', speed: 30 },
        { build: 'tower',  origin: [4, 10.0, 42],   dir: [0, 0, -1], shot: 'mech',    speed: 40 },
        { build: 'block',  origin: [0, 5.0, 36],    dir: [0, 0, -1], shot: 'truck',   speed: 40 },
        { build: 'wall',   origin: [2, 4.5, 30],    dir: [0, 0, -1], shot: 'wrecker', speed: 40 },
        { build: 'bridge', origin: [-11, 2.5, 36],  dir: [0, 0, -1], shot: 'truck',   speed: 40 },
    ];
    const allScores = [], allLabels = [];
    let totalSimMs = 0, totalNetMs = 0, fracMae = 0;

    for (const c of cases) {
        rebuild(c.build);
        const gt = groundTruthRollout(c.build, c.origin, c.dir, c.shot, c.speed);
        const pred = lab.predictor.predictImpact(gt.entry, c.dir, SHOTS[c.shot].spec, c.speed);
        for (let w = 0; w < 4; w++) lab.predictor.predictImpact(gt.entry, c.dir, SHOTS[c.shot].spec, c.speed);
        const tNet = Date.now();
        for (let k = 0; k < 100; k++) lab.predictor.predictImpact(gt.entry, c.dir, SHOTS[c.shot].spec, c.speed);
        const avgNetMs = (Date.now() - tNet) / 100;
        totalSimMs += gt.simMs;
        totalNetMs += avgNetMs;
        const caseAuroc = computeAuroc(Array.from(pred.probs), Array.from(gt.label));
        fracMae += Math.abs(pred.expectedAffected - gt.affected) / gt.n / cases.length;
        console.log(`[wrecking-lab] ${c.build} ${c.shot}@${c.speed}: AUROC=${caseAuroc.toFixed(3)}, pred=${pred.expectedAffected} vs true=${gt.affected}/${gt.n}, net=${avgNetMs.toFixed(2)} ms vs dynamics=${gt.simMs.toFixed(1)} ms`);
        for (let i = 0; i < gt.n; i++) {
            allScores.push(pred.probs[i]);
            allLabels.push(gt.label[i]);
        }
    }
    const overallAuroc = computeAuroc(allScores, allLabels);
    const speedup = totalSimMs / Math.max(0.01, totalNetMs);
    console.log(`[wrecking-lab] overall AUROC=${overallAuroc.toFixed(4)}, fracMAE=${fracMae.toFixed(4)}, speedup=${speedup.toFixed(0)}x (${(totalNetMs / cases.length).toFixed(2)} ms vs ${(totalSimMs / cases.length).toFixed(1)} ms)`);
    check(overallAuroc > 0.95, `overall AUROC > 0.95 (got ${overallAuroc.toFixed(4)})`);
    check(fracMae < 0.095, `calibrated affected-frac MAE < 0.095 (got ${fracMae.toFixed(4)})`);
    check(speedup > 25, `must beat dynamics rollout by > 25x (got ${speedup.toFixed(0)}x)`);

    rebuild('tower');
    const hitPt = [0, 3.0, 9.0], dir = [0, 0, -1];
    const pLight = lab.predictor.predictImpact(hitPt, dir, SHOTS.ball.spec, 10);
    const pMed = lab.predictor.predictImpact(hitPt, dir, SHOTS.wrecker.spec, 30);
    const pHeavy = lab.predictor.predictImpact(hitPt, dir, SHOTS.truck.spec, 80);
    console.log(`[wrecking-lab] monotonicity @ ground storey: ball@10=${pLight.expectedAffected}, wrecker@30=${pMed.expectedAffected}, truck@80=${pHeavy.expectedAffected}`);
    check(pHeavy.expectedAffected > pMed.expectedAffected, `truck@80 > wrecker@30`);
    check(pMed.expectedAffected >= pLight.expectedAffected, `wrecker@30 >= ball@10`);
});

test('neural architectural mesh skin & brittle bridge collapse: < 1e-4 parity, < 0.55 ms GPU, lost > 60 cells', () => {
    rebuild('tower');
    setMeshSkinEnabled(true);
    frames(4);
    check(lab.skin && lab.skin.loaded, 'mesh_skin_organ.safetensors loaded');
    check(lab.world.counts.bodies === 1, `neural mesh skin adds zero physics bodies (got ${lab.world.counts.bodies})`);
    check(lab.skin.nVerts >= 6000, `high-res architectural mesh skin built (${lab.skin.nVerts} verts)`);

    // Mode A: Live neural hover denting driven by fracture_organ -> MeshDeformOrgan
    const nv = lab.skin.nVerts;
    const restPos = new Float32Array(nv * 4);
    lab.skin.skinPosBuf.read(restPos);

    previewAtRay({ origin: [0, 14.0, 46], dir: [0, 0, -1] }, 'truck', 60);
    const dentPos = new Float32Array(nv * 4);
    lab.skin.skinPosBuf.read(dentPos);
    let maxVertDisp = 0;
    for (let i = 0; i < nv; i++) {
        const d = Math.hypot(dentPos[i * 4] - restPos[i * 4], dentPos[i * 4 + 1] - restPos[i * 4 + 1], dentPos[i * 4 + 2] - restPos[i * 4 + 2]);
        if (d > maxVertDisp) maxVertDisp = d;
    }

    // Verify Vulkan .bk vs bro.tensor parity on all active vertices of MeshDeformOrgan (< 1e-4)
    const feat = new Float32Array(nv * SKIN_DIN);
    const gpuOut = new Float32Array(nv * SKIN_DOUT);
    const aux = new Float32Array(nv * 4);
    lab.skin.skinFeatBuf.read(feat);
    lab.skin.skinOutBuf.read(gpuOut);
    lab.skin.skinAuxBuf.read(aux);
    const xT = bro.tensor.createTensor(nv, SKIN_DIN, 'fp32');
    xT.upload(feat);
    const yT = lab.skin.model.forward(xT, nv, false);
    const refOut = new Float32Array(nv * SKIN_DOUT);
    yT.download(refOut);
    let maxSkinDiff = 0, activeChecked = 0;
    for (let v = 0; v < nv; v++) {
        if (aux[v * 4 + 3] < 1e-3) continue;
        activeChecked++;
        for (let k = 0; k < SKIN_DOUT; k++) {
            maxSkinDiff = Math.max(maxSkinDiff, Math.abs(gpuOut[v * SKIN_DOUT + k] - refOut[v * SKIN_DOUT + k]));
        }
    }
    check(activeChecked > 5000, `checked > 5000 active vertices for parity (got ${activeChecked})`);
    const skinMs = lab.skin.benchmarkMs(120);
    console.log(`[wrecking-lab] MeshDeformOrgan (${nv} verts): ${skinMs.toFixed(3)} ms (${Math.round(1000 / Math.max(0.01, skinMs))} fps) | parity=${maxSkinDiff.toExponential(2)} | hover maxVertDisp=${maxVertDisp.toFixed(2)} m`);
    check(maxSkinDiff < 1e-4, `MeshDeformOrgan Vulkan vs bro.tensor parity < 1e-4 (got ${maxSkinDiff.toExponential(2)})`);
    check(skinMs < 0.55, `MeshDeformOrgan GPU skinning < 0.55 ms (got ${skinMs.toFixed(3)} ms)`);
    check(maxVertDisp > 0.25, `live neural hover dents architectural mesh (> 0.25 m, got ${maxVertDisp.toFixed(2)} m)`);
    frames(2);
    shot('neural_mesh_tower_dent');

    // Mode B: Real progressive masonry collapse on Bridge operated live by MeshDeformOrgan!
    rebuild('bridge');
    setMeshSkinEnabled(true);
    frames(20);
    const cBefore = lab.structure.counts.standing;
    scanWeakpoints('truck', 40);
    strikeWeakpoint(0, 'truck', 40);
    frames(150);
    const lost = cBefore - lab.structure.counts.standing;
    console.log(`[wrecking-lab] Bridge #1 strike real masonry collapse: lost=${lost}/${cBefore} cells, pieces=${lab.structure.counts.pieces}`);
    check(lost > 60, `Bridge #1 strike causes real progressive masonry collapse (lost > 60 cells, got ${lost})`);
    shot('neural_mesh_bridge_collapse');
});

test('ui settings exercise & damage persistence across toggles (Block & Tower)', () => {
    // Reproduces the exact user sequence: uncheck neural mesh, demolish Block, let rubble settle,
    // then re-check neural mesh, hover, miss sky, toggle stress preview / weakpoints / quarter speed!
    rebuild('block');
    const skinBox = document.getElementById('toggle-mesh-skin');
    const xrayBox = document.getElementById('xray');
    const wpBox = document.getElementById('toggle-weakpoints');
    const slowBox = document.getElementById('slow');

    // Capture rest positions for persistence verification
    const nv = lab.skin.nVerts;
    const restPos = new Float32Array(nv * 4);
    lab.skin.skinPosBuf.read(restPos);

    // 1. Uncheck neural mesh & bombard Block with heavy 60 t slabs @ 80 m/s
    skinBox.checked = false;
    skinBox.dispatchEvent(new Event('change', { bubbles: true }));
    check(!lab.meshSkinEnabled && !lab.skin.node.visible && lab.view.node.visible, 'unchecking neural mesh switches to box view');

    setValue('#shot', 'truck');
    setValue('#speed', '80');
    throwAt({ origin: [-4, 5.0, 40], dir: [0, 0, -1] }, 'truck', 80);
    frames(25);
    throwAt({ origin: [5, 7.0, 40], dir: [0, 0, -1] }, 'truck', 80);
    frames(25);
    throwAt({ origin: [0, 3.5, 40], dir: [0, 0, -1] }, 'truck', 80);
    frames(120); // allow loose rubble to fall & settle

    const cAfter = lab.structure.counts;
    const lostBlock = cAfter.cells - cAfter.standing;
    console.log(`[wrecking-lab] Block bombardment: standing=${cAfter.standing}/${cAfter.cells} (lost=${lostBlock}), pieces=${cAfter.pieces}`);
    check(lostBlock > 150 && cAfter.pieces > 20, `Block heavily damaged (lost=${lostBlock}, pieces=${cAfter.pieces})`);
    shot('block_damaged_boxes');

    // 2. Re-check neural mesh after rubble settles -> MUST NOT snap back to intact building!
    skinBox.checked = true;
    skinBox.dispatchEvent(new Event('change', { bubbles: true }));
    check(lab.meshSkinEnabled && lab.skin.node.visible && !lab.view.node.visible, 're-checking neural mesh restores neural skin view');

    // 3. Hover standing facade, then miss sky (triggers clearPreview), then toggle xray, weakpoints, slow!
    previewAtRay({ origin: [0, 8.0, 40], dir: [0, 0, -1] }, 'truck', 80);
    previewAtRay({ origin: [0, 8.0, 40], dir: [0, 1, 0] }, 'truck', 80); // miss -> clearPreview()

    xrayBox.checked = false;
    xrayBox.dispatchEvent(new Event('change', { bubbles: true }));
    xrayBox.checked = true;
    xrayBox.dispatchEvent(new Event('change', { bubbles: true }));

    wpBox.checked = true;
    wpBox.dispatchEvent(new Event('change', { bubbles: true }));
    frames(2);
    wpBox.checked = false;
    wpBox.dispatchEvent(new Event('change', { bubbles: true }));

    slowBox.checked = true;
    slowBox.dispatchEvent(new Event('change', { bubbles: true }));
    frames(4);
    slowBox.checked = false;
    slowBox.dispatchEvent(new Event('change', { bubbles: true }));

    frames(3);
    const afterPos = new Float32Array(nv * 4);
    lab.skin.skinPosBuf.read(afterPos);
    let displacedVerts = 0;
    for (let i = 0; i < nv; i++) {
        const d = Math.hypot(afterPos[i * 4] - restPos[i * 4], afterPos[i * 4 + 1] - restPos[i * 4 + 1], afterPos[i * 4 + 2] - restPos[i * 4 + 2]);
        if (d > 2.0) displacedVerts++;
    }
    console.log(`[wrecking-lab] Block post-toggle neural mesh persistence: ${displacedVerts}/${nv} vertices displaced > 2.0 m`);
    check(displacedVerts > 400, `NeuralMeshSkin preserves demolished cells & fallen rubble across all toggles (got ${displacedVerts} displaced verts)`);
    shot('block_damaged_neural_mesh');

    // 4. Exercise Tower solid interior damage on neural mesh too
    clickOn('#build-tower');
    frames(4);
    throwAt({ origin: [0, 10.0, 46], dir: [0, 0, -1] }, 'truck', 80);
    frames(20);
    throwAt({ origin: [2, 16.0, 46], dir: [0, 0, -1] }, 'truck', 80);
    frames(90);
    const towerLost = lab.structure.counts.cells - lab.structure.counts.standing;
    console.log(`[wrecking-lab] Tower solid-interior neural mesh damage: lost=${towerLost}, pieces=${lab.structure.counts.pieces}`);
    check(towerLost > 100, `Tower neural mesh shows solid interior damage (lost=${towerLost})`);
    shot('tower_damaged_neural_mesh');

    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100 after full toolbar exercise (got ${audit.score}: ${JSON.stringify(audit.issues)})`);
});

done('wrecking-lab-fracture');
