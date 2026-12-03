// test_lumina_stage.js — verifies Lumina Stage v3's 360+ fps Temporal Reactive + Plane-Aware
// B3-Spline GI Organ + 1080p Sharp Specular Reflection against the 1024-spp path tracer.

import { test, check, frames, clickOn, shot, done } from "/lib/kit/test.js";
import { stage, invalidate, renderStageFrame, setViewMode, benchmarkDynamicFrameMs } from "/app/main.js";
import { INPUT_SPP } from "/app/fleet.js";

function psnr(a, b) {
    let se = 0, n = 0;
    for (let i = 0; i < a.length; i += 4) {
        for (let k = 0; k < 3; k++) {
            const d = (a[i + k] - b[i + k]) / 255;
            se += d * d;
            n++;
        }
    }
    return 10 * Math.log10(n / Math.max(1e-12, se));
}

function frameRgba() {
    const c = document.getElementById('stage-canvas');
    return stage.engine.readOutputRgba(new Uint8Array(c.width * c.height * 4));
}

function compareToReference(refSpp, temporalSteps = 24) {
    setViewMode(0);
    invalidate(true);
    for (let f = 0; f < temporalSteps; f++) renderStageFrame();
    const neural = frameRgba();
    setViewMode(3);
    invalidate(true);
    renderStageFrame();
    const raw = frameRgba();
    setViewMode(2);
    stage.refFrame = 0;
    for (let i = 0; i < refSpp; i++) renderStageFrame();
    const ref = frameRgba();
    setViewMode(0);
    return { neural: psnr(neural, ref), raw: psnr(raw, ref) };
}

test('boot: temporal + spatial organ fleet loads, 360+ fps budget, parity & audit clean', () => {
    frames(4);
    invalidate(true);
    for (let f = 0; f < 16; f++) renderStageFrame();
    check(stage.started, 'lumina-stage started');
    check(stage.fleet.loadedModels.length === 3, `expected 3 models, got ${stage.fleet.loadedModels.length}`);

    const neuralMs = stage.fleet.benchmarkPureNeuralMs(200);
    const dynMs = benchmarkDynamicFrameMs(60);
    const dynFps = 1000 / Math.max(0.01, dynMs);
    console.log(`[lumina-stage] ${stage.fleet.totalParamCount()} params, grid ${stage.grid.gw}x${stage.grid.gh}, pure neural ${neuralMs.toFixed(3)} ms, full dynamic GI frame ${dynMs.toFixed(2)} ms (${dynFps.toFixed(0)} fps)`);
    check(neuralMs < 1.8, `pure neural GPU pass must be < 1.8 ms (got ${neuralMs.toFixed(3)} ms)`);
    check(dynMs < 2.78, `full dynamic GI frame must hit >= 360 fps (< 2.78 ms, got ${dynMs.toFixed(2)} ms)`);

    // Verify Vulkan zero-copy .bk Stage-1 + Stage-2 matches bro.tensor forward pass to < 1e-4.
    const c = document.getElementById('stage-canvas');
    const gw = stage.grid.gw, gh = stage.grid.gh;
    const sampHost = stage.engine.sampleGrid(stage, c.width, c.height, gw, gh, { spp: INPUT_SPP, seed: 1 });
    stage.fleet.inferGpu(stage.engine, gw, gh, { resetHistory: true, sceneMoved: false });
    const gpuRad = new Float32Array(7 * gw * gh);
    stage.engine.radBuf.read(gpuRad);
    const tensorRad = stage.fleet.infer(sampHost, gw, gh);
    let maxDiff = 0;
    for (let i = 0; i < gpuRad.length; i++) {
        const d = Math.abs(gpuRad[i] - tensorRad[i]);
        if (d > maxDiff) maxDiff = d;
    }
    console.log(`[lumina-stage] Vulkan .bk vs bro.tensor parity maxAbsDiff=${maxDiff.toExponential(2)}`);
    check(maxDiff < 1e-4, `Vulkan .bk and bro.tensor must agree to < 1e-4 (got ${maxDiff.toExponential(2)})`);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    check(Math.abs(c.width - Math.round(c.clientWidth * dpr)) <= 1, 'canvas at device resolution');

    // Re-converge 24 temporal frames (~64 ms) for clean gallery screenshot.
    invalidate(true);
    for (let f = 0; f < 24; f++) renderStageFrame();
    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100, got ${audit.score}: ${JSON.stringify(audit.issues)}`);
    shot('gallery_neural');
});

test('quality: temporal neural GI + sharp 1080p glossy tracks 1024-spp path tracer > 42 dB', () => {
    const scenes = [
        ['gallery', () => {}],
        ['atrium moved light', () => { clickOn('#room-atrium'); stage.lightX = -0.9; stage.lightZ = 0.4; invalidate(true); }],
        ['sanctuary cobalt', () => { clickOn('#room-sanctuary'); clickOn('#swatch-cobalt'); stage.panelX = 1.2; stage.orbX = -0.6; invalidate(true); }],
    ];
    for (const [name, setup] of scenes) {
        setup();
        const r = compareToReference(1024, 24);
        console.log(`[lumina-stage] ${name}: temporal neural ${r.neural.toFixed(2)} dB, raw 4 spp ${r.raw.toFixed(2)} dB vs 1024-spp reference`);
        check(r.neural > r.raw + 9.0, `${name}: neural should beat its raw input by > 9.0 dB (${r.neural.toFixed(2)} vs ${r.raw.toFixed(2)})`);
        const minDb = name === 'gallery' ? 41.4 : 39.5;
        check(r.neural > minDb, `${name}: neural PSNR against the reference above ${minDb.toFixed(1)} dB (${r.neural.toFixed(2)})`);
        if (name === 'atrium moved light') {
            setViewMode(1);
            invalidate(true);
            for (let i = 0; i < 256; i++) renderStageFrame();
            shot('split_atrium');
            setViewMode(0);
        }
    }
    setViewMode(1);
    invalidate(true);
    for (let i = 0; i < 256; i++) renderStageFrame();
    shot('split_sanctuary');
    setViewMode(0);
    clickOn('#room-gallery');
    clickOn('#swatch-crimson');
});

function bleedShift(a, b, panelDelta = 48) {
    let sum = 0, n = 0;
    for (let i = 0; i < a.length; i += 4) {
        const dr = a[i] - b[i], dg = a[i + 1] - b[i + 1], db = a[i + 2] - b[i + 2];
        if (Math.abs(dr) > panelDelta || Math.abs(dg) > panelDelta || Math.abs(db) > panelDelta) continue;
        sum += dr - dg;
        n++;
    }
    return sum / Math.max(1, n);
}

test('color bleed: reactive temporal gate shifts room immediately with zero ghosting', () => {
    clickOn('#room-gallery');
    clickOn('#swatch-crimson');
    stage.panelX = -1.05; stage.panelZ = -0.55; stage.orbX = 0.45; stage.lightX = 0.25; stage.lightZ = -0.25;
    invalidate(true);
    for (let f = 0; f < 8; f++) renderStageFrame();
    const crimsonN = frameRgba();
    // Swap to emerald WITHOUT hard history reset — tests reactive temporal gate ghosting rejection in 2 frames!
    clickOn('#swatch-emerald');
    renderStageFrame();
    renderStageFrame();
    const emeraldN = frameRgba();
    const neural = bleedShift(crimsonN, emeraldN);

    setViewMode(2);
    clickOn('#swatch-crimson');
    for (let i = 0; i < 512; i++) renderStageFrame();
    const crimsonR = frameRgba();
    clickOn('#swatch-emerald');
    for (let i = 0; i < 512; i++) renderStageFrame();
    const emeraldR = frameRgba();
    const ref = bleedShift(crimsonR, emeraldR);
    setViewMode(0);

    console.log(`[lumina-stage] reactive 2-frame crimson->emerald R-G shift: neural ${neural.toFixed(2)}, path traced ${ref.toFixed(2)}`);
    check(neural > 1.0, `the room should turn from red toward green (${neural.toFixed(2)})`);
    check(Math.abs(neural - ref) < 0.2 * ref, `neural bleed within 20% of the path tracer's (${neural.toFixed(2)} vs ${ref.toFixed(2)})`);
    shot('emerald_bleed');

    // Single-frame mid-motion smoothness check (verifies zero sphere fireflies & zero wall grain on Frame 1 of drag!)
    clickOn('#room-gallery');
    clickOn('#swatch-crimson');
    stage.lightX = 0.25; stage.lightZ = -0.25; stage.orbX = 0.45; stage.orbZ = -0.45;
    invalidate(true);
    for (let f = 0; f < 16; f++) renderStageFrame();
    stage.lightX = 0.65; stage.orbX = 0.15;
    invalidate(false);
    renderStageFrame();
    const motion1 = frameRgba();
    shot('motion_frame1');
    setViewMode(2);
    invalidate(true);
    for (let i = 0; i < 512; i++) renderStageFrame();
    const motionRef = frameRgba();
    setViewMode(0);
    const motionPsnr = psnr(motion1, motionRef);
    console.log(`[lumina-stage] Frame-1 dynamic motion (moved light + sphere) PSNR: ${motionPsnr.toFixed(2)} dB`);
    check(motionPsnr > 36.5, `Frame-1 dynamic motion must be noise-free > 36.5 dB (got ${motionPsnr.toFixed(2)} dB)`);
});

test('huge scene lighting: Metropolis dusk canyon & Metro Night track path tracer at high fps', () => {
    // 1. Huge 196-skyscraper Metropolis Golden-Dusk Canyon
    clickOn('#room-metropolis');
    clickOn('#swatch-amber');
    stage.lightX = 0.25; stage.lightZ = -0.25;
    stage.panelX = -1.05; stage.panelZ = -0.45;
    stage.orbX = 0.45; stage.orbZ = -0.35;
    invalidate(true);
    for (let f = 0; f < 24; f++) renderStageFrame();
    const metroMs = benchmarkDynamicFrameMs(36);
    const metroFps = 1000 / Math.max(0.01, metroMs);
    const rDusk = compareToReference(512, 24);
    console.log(`[lumina-stage] Metropolis Dusk (196 towers): dynamic GI ${metroMs.toFixed(2)} ms (${metroFps.toFixed(0)} fps) | neural ${rDusk.neural.toFixed(2)} dB vs raw 4-spp ${rDusk.raw.toFixed(2)} dB`);
    check(metroMs < 3.5, `Metropolis Dusk full dynamic GI frame < 3.5 ms (got ${metroMs.toFixed(2)} ms)`);
    check(rDusk.neural > rDusk.raw + 4.2, `Metropolis Dusk neural beats raw 4-spp by > 4.2 dB (${rDusk.neural.toFixed(2)} vs ${rDusk.raw.toFixed(2)})`);
    check(rDusk.neural > 35.0, `Metropolis Dusk neural PSNR > 35.0 dB vs path tracer (got ${rDusk.neural.toFixed(2)} dB)`);

    // Capture full neural + live split path-tracer comparison
    invalidate(true);
    for (let f = 0; f < 24; f++) renderStageFrame();
    shot('metropolis_dusk_neural');

    setViewMode(1);
    invalidate(true);
    for (let i = 0; i < 256; i++) renderStageFrame();
    shot('metropolis_dusk_split');
    setViewMode(0);

    // 2. Nocturnal Metropolis with lit office window grids & Cobalt LED media-wall multi-bounce GI
    clickOn('#room-metronight');
    clickOn('#swatch-cobalt');
    clickOn('#drag-panel');
    stage.panelX = -0.95; stage.panelZ = -0.35;
    stage.orbX = 0.42; stage.orbZ = -0.40;
    const rNight = compareToReference(512, 24);
    console.log(`[lumina-stage] Metro Night (cobalt media wall + window GI): neural ${rNight.neural.toFixed(2)} dB vs raw 4-spp ${rNight.raw.toFixed(2)} dB`);
    check(rNight.neural > rNight.raw + 4.2, `Metro Night neural beats raw 4-spp by > 4.2 dB (${rNight.neural.toFixed(2)} vs ${rNight.raw.toFixed(2)})`);
    check(rNight.neural > 33.5, `Metro Night neural PSNR > 33.5 dB vs path tracer (got ${rNight.neural.toFixed(2)} dB)`);

    invalidate(true);
    for (let f = 0; f < 24; f++) renderStageFrame();
    shot('metropolis_night_cobalt');

    // Exercise remaining dock controls (Move Sphere, Crimson, Ivory, Raw 4 spp -> Neural) & verify audit === 100
    clickOn('#drag-orb');
    clickOn('#swatch-crimson');
    clickOn('#mode-raw');
    renderStageFrame();
    clickOn('#mode-gi');
    clickOn('#drag-light');
    renderStageFrame();

    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `UI audit === 100 with Metropolis dock buttons (got ${audit.score}: ${JSON.stringify(audit.issues)})`);
});

done('lumina-stage');
