// demos/vortex-wake/tests/test_vortex_wake.js — verifies 500+ FPS Sub-Grid Fluid Organ:
//   1. Flume 128x64 < 0.65 ms GPU step, > 20x vs 512x256 oracle, < 1e-4 parity, audit === 100
//   2. 400-step bounded energy & > 1.4x wake enstrophy vs plain coarse (+ split_wake shot)
//   3. Harbor Hull wake + live obstacle drag + SceneGI lighting (+ harbor_neural shot)
//   4. Megascale 512x256 (eff. 2048x1024) 24-Turbine Offshore Wind Farm & 16-Island Archipelago + Ships

import { check, test, done, frames, shot, clickOn, setValue } from "/lib/kit/test.js";
import { lab } from "/app/main.js";
import { FLUID_DIN, FLUID_DOUT, COARSE_NX, COARSE_NY } from "/app/fluid_kernel.js";

lab.paused = true;
frames(4);

test('boot, speed, parity & audit: < 0.65 ms GPU step, > 20x vs 512x256 oracle, < 1e-4 parity', () => {
    check(lab.neuralSim.loaded, 'subgrid_vorticity.safetensors loaded');
    check(lab.gi.loaded, 'engine-wide scene_gi_organ.safetensors loaded');

    // Audit megascale default UI first
    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `UI audit === 100 (got ${audit.score}: ${JSON.stringify(audit.issues)})`);

    // Verify Vulkan .bk k_subgrid_organ parity against bro.tensor OrganResMLP forward (< 1e-4)
    lab.setPreset('flume-lab');
    const sim = lab.neuralSim;
    sim.reset();
    sim.step(60);
    const cells = COARSE_NX * COARSE_NY;
    sim._writeParams(sim.dt);
    bro.kernel.batch(() => {
        sim.kVort.dispatch([cells], sim.uA, sim.vA, sim.solidBuf, sim.paramsBuf, sim.omegaBuf);
        sim.kOrgan.dispatch([cells], sim.uA, sim.vA, sim.omegaBuf, sim.solidBuf, sim.paramsBuf, sim.weightsBuf, sim.featBuf, sim.uB, sim.vB);
    });
    const uIn = new Float32Array(cells), vIn = new Float32Array(cells);
    const uOut = new Float32Array(cells), vOut = new Float32Array(cells);
    const omega = new Float32Array(cells), solid = new Float32Array(cells);
    sim.uA.read(uIn); sim.vA.read(vIn);
    sim.uB.read(uOut); sim.vB.read(vOut);
    sim.omegaBuf.read(omega);
    sim.solidBuf.read(solid);
    const feat = sim.readFeatures();

    const xT = bro.tensor.createTensor(cells, FLUID_DIN, 'fp32');
    xT.upload(feat);
    const yT = sim.model.forward(xT, cells, false);
    const refOut = new Float32Array(cells * FLUID_DOUT);
    yT.download(refOut);

    let maxDiff = 0;
    const u0 = sim.u0;
    for (let iy = 5; iy < COARSE_NY - 5; iy++) {
        for (let ix = 3; ix < COARSE_NX - 3; ix++) {
            const i = iy * COARSE_NX + ix;
            if (solid[i] > 0.5) continue;
            const iL = iy * COARSE_NX + ix - 1, iR = iy * COARSE_NX + ix + 1;
            const iB = (iy - 1) * COARSE_NX + ix, iT = (iy + 1) * COARSE_NX + ix;
            if (solid[iL] > 0.5 || solid[iR] > 0.5 || solid[iB] > 0.5 || solid[iT] > 0.5) continue;
            const spd2 = (uIn[i] * uIn[i] + vIn[i] * vIn[i]) / (u0 * u0);
            const absOmDim = Math.abs(omega[i]) * sim.dx / u0;
            const vortGate = Math.max(0.0, Math.min(1.0, (absOmDim - 0.014) * 20.0));
            const dxScale = Math.max(0.34, Math.min(1.0, sim.dx * 64.0));
            const damp = Math.exp(-0.45 * spd2) * vortGate * dxScale;
            const lapU = feat[i * FLUID_DIN + 12];
            const lapV = feat[i * FLUID_DIN + 13];
            const refDfx = Math.tanh(refOut[i * 2 + 0] * 1.2) * 0.052 * u0 * damp + 0.003 * lapU * u0;
            const refDfy = Math.tanh(refOut[i * 2 + 1] * 1.2) * 0.052 * u0 * damp + 0.003 * lapV * u0;
            maxDiff = Math.max(maxDiff, Math.abs((uOut[i] - uIn[i]) - refDfx), Math.abs((vOut[i] - vIn[i]) - refDfy));
        }
    }
    console.log(`[vortex-wake] Vulkan .bk vs bro.tensor parity maxAbsDiff=${maxDiff.toExponential(2)}`);
    check(maxDiff < 1e-4, `Vulkan .bk vs bro.tensor parity < 1e-4 (got ${maxDiff.toExponential(2)})`);

    sim.step(10);
    const neuralMs = sim.benchmarkMs(60, 8);
    const oracle = lab.ensureOracle();
    oracle.step(2);
    const oracleMs = oracle.benchmarkMs(4, 2);
    const speedup = oracleMs / Math.max(0.005, neuralMs);
    const giMs = lab.gi.benchmarkMs(lab._buildGiBoxes(), 60);
    lab.lastStepMs = neuralMs;
    lab.lastGiMs = giMs;
    if (lab.onChange) lab.onChange();
    console.log(`[vortex-wake] Neural 128x64: ${neuralMs.toFixed(3)} ms (${Math.round(1000 / neuralMs)} fps) | Oracle 512x256: ${oracleMs.toFixed(2)} ms | Speedup: ${speedup.toFixed(1)}x | SceneGI: ${giMs.toFixed(3)} ms`);

    check(neuralMs < 0.65, `128x64 neural GPU step < 0.65 ms (got ${neuralMs.toFixed(3)} ms)`);
    check(speedup > 20, `speedup vs 512x256 oracle > 20x (got ${speedup.toFixed(1)}x)`);
    check(giMs < 0.45, `SceneGIOrgan updateGpu < 0.45 ms (got ${giMs.toFixed(3)} ms)`);
});

test('stability & wake fidelity: 400-step bounded energy & > 1.4x wake enstrophy vs plain coarse', () => {
    lab.setPreset('flume-lab');
    lab.resetAll();
    lab.neuralSim.step(400);
    lab.coarseSim.step(400);

    const mN = lab.neuralSim.computeMetrics();
    const mC = lab.coarseSim.computeMetrics();
    const ratio = mN.wakeEnstrophy / Math.max(1e-6, mC.wakeEnstrophy);
    console.log(`[vortex-wake] 400-step Cylinder: Neural enstrophy=${mN.wakeEnstrophy.toFixed(2)} (meanKe=${mN.meanKe.toFixed(2)}, maxSpd=${mN.maxSpd.toFixed(2)}) vs Coarse=${mC.wakeEnstrophy.toFixed(2)} -> ${ratio.toFixed(2)}x`);

    check(mN.finite, 'neural simulation remains strictly finite at step 400');
    check(mN.maxSpd < 4.5 && mN.meanKe > 0.3 && mN.meanKe < 3.5, `bounded kinetic energy at step 400 (meanKe=${mN.meanKe.toFixed(2)}, maxSpd=${mN.maxSpd.toFixed(2)})`);
    check(ratio > 1.4, `downstream wake enstrophy > 1.4x plain coarse (got ${ratio.toFixed(2)}x)`);

    lab.setMode('split');
    lab.setSplit(0.56);
    if (lab.onChange) lab.onChange();
    frames(3);
    shot('split_wake');
});

test('presets & interaction: Harbor Hull wake + live obstacle drag + SceneGI lighting', () => {
    lab.setPreset('harbor-hull');
    lab.setMode('neural');
    lab.neuralSim.step(180);
    const mH = lab.neuralSim.computeMetrics();
    console.log(`[vortex-wake] 180-step Harbor Hull: enstrophy=${mH.wakeEnstrophy.toFixed(2)}, maxSpd=${mH.maxSpd.toFixed(2)}`);
    check(mH.finite && mH.wakeEnstrophy > 2.0, `Harbor Hull develops vigorous vortex wake (enstrophy=${mH.wakeEnstrophy.toFixed(2)})`);

    if (lab.onChange) lab.onChange();
    frames(3);
    shot('harbor_neural');

    lab.dragObstacleTo(0.44, 0.56, 0);
    lab.neuralSim.step(30);
    const mDrag = lab.neuralSim.computeMetrics();
    check(mDrag.finite && mDrag.maxSpd < 4.5, 'live obstacle drag remains smooth and bounded');
});

test('megascale 512x256 (eff. 2048x1024): 24-Turbine Wind Farm & 16-Island Archipelago + Cruising Ships', () => {
    lab.setPreset('wind-farm');
    lab.setMode('neural');
    lab.megaSim.step(180);
    const megaMs = lab.megaSim.benchmarkMs(24, 4);
    const mWF = lab.megaSim.computeMetrics();
    lab.lastStepMs = megaMs;
    if (lab.onChange) lab.onChange();
    console.log(`[vortex-wake] Megascale 512x256 24-Turbine Farm (131,072 cells -> eff 2.1M): ${megaMs.toFixed(3)} ms (${Math.round(1000 / Math.max(0.01, megaMs))} fps) | enstrophy=${mWF.wakeEnstrophy.toFixed(2)}, maxSpd=${mWF.maxSpd.toFixed(2)}`);
    check(megaMs < 1.5, `512x256 megascale GPU step < 1.5 ms (got ${megaMs.toFixed(3)} ms)`);
    check(mWF.finite && mWF.wakeEnstrophy > 80.0, `24-turbine farm develops rich multi-wake turbulence (enstrophy=${mWF.wakeEnstrophy.toFixed(2)})`);
    frames(3);
    shot('megascale_windfarm');

    lab.setPreset('archipelago');
    const ship0Start = lab.obstacles[14].cx;
    for (let k = 0; k < 45; k++) lab.stepFrame(4);
    const ship0End = lab.obstacles[14].cx;
    const mArch = lab.megaSim.computeMetrics();
    console.log(`[vortex-wake] Megascale 512x256 Archipelago + Cruising Ships: enstrophy=${mArch.wakeEnstrophy.toFixed(2)}, shipX ${ship0Start.toFixed(2)} -> ${ship0End.toFixed(2)}`);
    check(mArch.finite && mArch.wakeEnstrophy > 60.0, `Archipelago develops vigorous multi-island wake network (enstrophy=${mArch.wakeEnstrophy.toFixed(2)})`);
    check(Math.abs(ship0End - ship0Start) > 0.10, `autonomous cargo ship cruises live through straits (${ship0Start.toFixed(2)} -> ${ship0End.toFixed(2)})`);
    if (lab.onChange) lab.onChange();
    frames(3);
    shot('megascale_archipelago');

    // Large Open-World Coastal Strait hero preset + full UI settings exercise
    clickOn('#preset-coastal-world');
    check(lab.megascale === true, 'Coastal Strait runs megascale 512x256 world');
    check(lab.worldEnv.nodes[0].visible === true && lab.flumeNodes[0].visible === false, 'open-world environment visible and flume tank walls hidden on Coastal Strait');
    check(lab.worldEnv.bridgeNodes[0].visible === true, 'suspension bridge visible on Coastal Strait');
    setValue('#inflow-speed', '1.70');
    for (let k = 0; k < 45; k++) lab.stepFrame(4);
    const mWorld = lab.megaSim.computeMetrics();
    console.log(`[vortex-wake] Open-World Coastal Strait (bridge + skyline + islands + turbines + 3 ships): enstrophy=${mWorld.wakeEnstrophy.toFixed(2)}, maxSpd=${mWorld.maxSpd.toFixed(2)}`);
    check(mWorld.finite && mWorld.wakeEnstrophy > 60.0, `Coastal Strait develops rich braided world wakes (enstrophy=${mWorld.wakeEnstrophy.toFixed(2)})`);
    frames(3);
    shot('world_coastal_strait');

    // Exercise split/coarse/neural/pause/reset/sliders & verify flume walls restore in Flume Split Lab
    clickOn('#mode-split');
    setValue('#split-pos', '0.62');
    lab.stepFrame(2);
    clickOn('#mode-coarse');
    lab.stepFrame(2);
    clickOn('#mode-neural');
    clickOn('#btn-pause');
    clickOn('#btn-pause');
    clickOn('#btn-reset');
    clickOn('#preset-flume-lab');
    check(lab.worldEnv.nodes[0].visible === false && lab.flumeNodes[0].visible === true, 'flume walls restore and world terrain hides on Flume Split Lab');
    clickOn('#preset-coastal-world');
    const auditEnd = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(auditEnd.score === 100, `UI audit === 100 after full settings exercise (got ${auditEnd.score}: ${JSON.stringify(auditEnd.issues)})`);
});

done('vortex-wake');
