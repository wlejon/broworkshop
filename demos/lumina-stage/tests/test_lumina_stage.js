// test_lumina_stage.js — the denoisers against the path tracer they were trained to match.

import { test, check, frames, clickOn, shot, done } from "/lib/kit/test.js";
import { stage, renderStageFrame, setViewMode } from "/app/main.js";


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

// Neural, raw-sample and converged-reference frames of the current scene.
function compareToReference(refSpp) {
    setViewMode(0);
    renderStageFrame();
    const neural = frameRgba();
    setViewMode(3);
    renderStageFrame();
    const raw = frameRgba();
    setViewMode(2);
    stage.refFrame = 0;
    for (let i = 0; i < refSpp; i++) renderStageFrame();
    const ref = frameRgba();
    setViewMode(0);
    return { neural: psnr(neural, ref), raw: psnr(raw, ref) };
}

test('boot: three denoisers load, dock audit clean', () => {
    frames(4);
    renderStageFrame();
    check(stage.started, 'lumina-stage started');
    check(stage.fleet.loadedModels.length === 3, `expected 3 models, got ${stage.fleet.loadedModels.length}`);
    const ms = stage.fleet.benchmarkPureNeuralMs(20);
    console.log(`[lumina-stage] ${stage.fleet.totalParamCount()} params, grid ${stage.grid.gw}x${stage.grid.gh}, three forward passes ${ms.toFixed(2)} ms, sample+infer ${stage.lastInferMs} ms`);

    const c = document.getElementById('stage-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    check(Math.abs(c.width - Math.round(c.clientWidth * dpr)) <= 1, 'canvas at device resolution');

    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100, got ${audit.score}: ${JSON.stringify(audit.issues)}`);
    shot('gallery_neural');
});

test('quality: neural frame tracks the converged path tracer far closer than its own 4-spp input', () => {
    const scenes = [
        ['gallery', () => {}],
        ['atrium moved light', () => { clickOn('#room-atrium'); stage.lightX = -0.9; stage.lightZ = 0.4; stage.dirtyGI = true; }],
        ['sanctuary cobalt', () => { clickOn('#room-sanctuary'); clickOn('#swatch-cobalt'); stage.panelX = 1.2; stage.orbX = -0.6; stage.dirtyGI = true; }],
    ];
    for (const [name, setup] of scenes) {
        setup();
        const r = compareToReference(1024);
        console.log(`[lumina-stage] ${name}: neural ${r.neural.toFixed(2)} dB, raw 4 spp ${r.raw.toFixed(2)} dB vs 1024-spp reference`);
        check(r.neural > r.raw + 8, `${name}: neural should beat its raw input by > 8 dB (${r.neural.toFixed(2)} vs ${r.raw.toFixed(2)})`);
        check(r.neural > 36, `${name}: neural PSNR against the reference above 36 dB (${r.neural.toFixed(2)})`);
    }
    setViewMode(1);
    stage.refFrame = 0;
    for (let i = 0; i < 256; i++) renderStageFrame();
    shot('split_sanctuary');
    setViewMode(0);
    clickOn('#room-gallery');
    clickOn('#swatch-crimson');
});

// Mean (R - G) shift between two frames over the pixels that are not the panel itself (those that
// change by less than `panelDelta` in every channel): the light the panel bounces into the room.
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

test('color bleed: swapping the panel colour shifts the room the way the path tracer does', () => {
    stage.panelX = -1.05; stage.panelZ = -0.55; stage.orbX = 0.45; stage.lightX = 0.25; stage.lightZ = -0.25;
    stage.dirtyGI = true;
    renderStageFrame();
    const crimsonN = frameRgba();
    clickOn('#swatch-emerald');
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

    console.log(`[lumina-stage] crimson->emerald room R-G shift: neural ${neural.toFixed(2)}, path traced ${ref.toFixed(2)}`);
    check(neural > 1.0, `the room should turn from red toward green (${neural.toFixed(2)})`);
    check(Math.abs(neural - ref) < 0.2 * ref, `neural bleed within 20% of the path tracer's (${neural.toFixed(2)} vs ${ref.toFixed(2)})`);
    shot('emerald_bleed');
});

done('lumina-stage');
