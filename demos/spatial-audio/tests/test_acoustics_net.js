// test_acoustics_net.js — verifies Spatial Audio v2's scene-agnostic 3D ray-stencil wave & reverb
// organ network against the 128-ray 4-bounce Fresnel oracle, zero-shot generalization on unseen
// procedural 3D multi-room worlds, AND real rendered audio spectral changes via bro.ear.measure.

import { check, frames, test, done, shot } from "/lib/kit/test.js";
import { lab } from "/app/lab.js";
import { EMITTERS } from "/app/world.js";
import { DEFAULT_WORLD, makeProceduralWorld, solveWaveOracle } from "/app/acoustics_oracle.js";
import { extractAcousticOrgans, ACOUSTICS_DIN } from "/app/acoustics_net.js";

frames(4);
const { ctx, snd, acoustics } = lab;
lab.state.autoTick = false;

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
}

function evalMetrics(yAll, pAll) {
    const N = yAll[0].length;
    const r2s = [], maes = [];
    for (let c = 0; c < 4; c++) {
        const mean = yAll[c].reduce((a, b) => a + b, 0) / N;
        let mse = 0, sst = 0, mae = 0;
        for (let i = 0; i < N; i++) {
            const d = pAll[c][i] - yAll[c][i];
            mse += d * d; mae += Math.abs(d); sst += (yAll[c][i] - mean) ** 2;
        }
        r2s.push(1 - mse / Math.max(1e-12, sst));
        maes.push(mae / N);
    }
    return { r2s, maes };
}

test('boot & speed: scene-agnostic acoustics organ net loads, < 0.5 ms for 11 voices, tensor parity', () => {
    check(acoustics && acoustics.loaded, 'acoustics_organ.safetensors loaded');

    const listener = [0, 1.6, 8];
    const hits = snd.sources.map((s) => solveWaveOracle(listener, s.pos, s.freq, DEFAULT_WORLD).hits);

    const tOracle = Date.now();
    for (let k = 0; k < 40; k++) {
        for (const s of snd.sources) solveWaveOracle(listener, s.pos, s.freq, DEFAULT_WORLD);
    }
    const oracleMs = (Date.now() - tOracle) / 40;

    acoustics.predictBatch(listener, snd.sources, hits, DEFAULT_WORLD);
    const tNet = Date.now();
    for (let k = 0; k < 400; k++) acoustics.predictBatch(listener, snd.sources, hits, DEFAULT_WORLD);
    const netMs = (Date.now() - tNet) / 400;

    const speedup = oracleMs / Math.max(0.001, netMs);
    console.log(`[spatial-audio] ${acoustics.model.paramCount()} params, 11-source solve: neural=${netMs.toFixed(3)} ms (${Math.round(1000 / Math.max(0.005, netMs))} fps) vs oracle=${oracleMs.toFixed(2)} ms (${speedup.toFixed(0)}x faster)`);
    check(netMs < 0.5, `11-source neural solve must be < 0.5 ms (got ${netMs.toFixed(3)} ms)`);
    check(speedup > 20, `must beat 128-ray 4-bounce oracle by > 20x (got ${speedup.toFixed(0)}x)`);

    // Verify native @cpu SIMD kernel matches bro.tensor forward pass to < 1e-4.
    const N = snd.sources.length;
    const feat = new Float32Array(N * ACOUSTICS_DIN);
    for (let i = 0; i < N; i++) extractAcousticOrgans(listener, snd.sources[i].pos, hits[i], snd.sources[i].freq, feat, i, DEFAULT_WORLD);
    const tOut = acoustics.predictTensor(feat, N);
    const cOut = acoustics.predictBatch(listener, snd.sources, hits, DEFAULT_WORLD);
    let maxDiff = 0;
    for (let i = 0; i < N; i++) {
        maxDiff = Math.max(maxDiff, Math.abs(Math.max(0.05, Math.min(1.0, tOut[i * 4 + 0])) - cOut[i].diffGain));
        maxDiff = Math.max(maxDiff, Math.abs(Math.max(0.0, Math.min(1.0, tOut[i * 4 + 1])) - cOut[i].cutoffNorm));
        maxDiff = Math.max(maxDiff, Math.abs(Math.max(0.0, Math.min(0.95, tOut[i * 4 + 2])) - cOut[i].occMuffle));
        maxDiff = Math.max(maxDiff, Math.abs(Math.max(0.0, Math.min(0.85, tOut[i * 4 + 3])) - cOut[i].wetSend));
    }
    console.log(`[spatial-audio] @cpu SIMD vs bro.tensor maxAbsDiff=${maxDiff.toExponential(2)}`);
    check(maxDiff < 1e-4, `SIMD vs tensor parity < 1e-4 (got ${maxDiff.toExponential(2)})`);

    const audit = bro.eye.audit({ minFontPx: 10, minHitPx: 24 });
    check(audit.score === 100, `audit 100, got ${audit.score}: ${JSON.stringify(audit.issues)}`);
});

test('accuracy: tracks unseen 128-ray 4-bounce + Fresnel-Kirchhoff oracle in spatial-audio world', () => {
    const rng = makeRng(998877);
    const emitterList = Object.values(EMITTERS);
    const N = 200;
    const names = ['diffGain', 'cutoffNorm', 'occMuffle', 'wetSend'];
    const yAll = [[], [], [], []], pAll = [[], [], [], []];

    for (let i = 0; i < N; i++) {
        const L = [-28 + rng() * 56, -3 + rng() * 13, -9 + rng() * 18];
        const S = emitterList[i % emitterList.length];
        const freq = 100 + rng() * 2400;
        const gt = solveWaveOracle(L, S, freq, DEFAULT_WORLD);
        const pred = acoustics.predictBatch(L, [{ pos: S, freq }], [gt.hits], DEFAULT_WORLD)[0];
        yAll[0].push(gt.diffGain);   pAll[0].push(pred.diffGain);
        yAll[1].push(gt.cutoffNorm); pAll[1].push(pred.cutoffNorm);
        yAll[2].push(gt.occMuffle);  pAll[2].push(pred.occMuffle);
        yAll[3].push(gt.wetSend);    pAll[3].push(pred.wetSend);
    }
    const { r2s, maes } = evalMetrics(yAll, pAll);
    console.log(`[spatial-audio] default world holdout (${N} pairs): ` + names.map((nm, c) => `${nm} R2=${r2s[c].toFixed(3)} MAE=${maes[c].toFixed(4)}`).join(' | '));
    check(r2s[0] > 0.90 && r2s[1] > 0.90 && r2s[2] > 0.90, `diffraction R2 > 0.90 (got ${r2s.slice(0, 3).map(v => v.toFixed(3)).join(', ')})`);
    check(maes[1] < 0.06, `cutoffNorm MAE < 0.06 (got ${maes[1].toFixed(4)})`);
    check(maes[3] < 0.055, `wetSend MAE < 0.055 (got ${maes[3].toFixed(4)})`);
});

test('generalization: zero-shot accuracy on unseen procedural 3D multi-room worlds', () => {
    const rng = makeRng(424242);
    const names = ['diffGain', 'cutoffNorm', 'occMuffle', 'wetSend'];
    const yAll = [[], [], [], []], pAll = [[], [], [], []];

    for (let w = 0; w < 8; w++) {
        const world = makeProceduralWorld(rng);
        for (let k = 0; k < 25; k++) {
            const L = world.samplePoint(rng);
            const S = world.samplePoint(rng);
            const freq = 100 + rng() * 2400;
            const gt = solveWaveOracle(L, S, freq, world);
            const pred = acoustics.predictBatch(L, [{ pos: S, freq }], [gt.hits], world)[0];
            yAll[0].push(gt.diffGain);   pAll[0].push(pred.diffGain);
            yAll[1].push(gt.cutoffNorm); pAll[1].push(pred.cutoffNorm);
            yAll[2].push(gt.occMuffle);  pAll[2].push(pred.occMuffle);
            yAll[3].push(gt.wetSend);    pAll[3].push(pred.wetSend);
        }
    }
    const { r2s, maes } = evalMetrics(yAll, pAll);
    console.log(`[spatial-audio] UNSEEN procedural 3D worlds (8 worlds, 200 pairs): ` + names.map((nm, c) => `${nm} R2=${r2s[c].toFixed(3)} MAE=${maes[c].toFixed(4)}`).join(' | '));
    check(r2s[0] > 0.88 && r2s[1] > 0.88 && r2s[2] > 0.88, `unseen-world diffraction R2 > 0.88 (got ${r2s.slice(0, 3).map(v => v.toFixed(3)).join(', ')})`);
    check(maes[3] < 0.065, `unseen-world wetSend MAE < 0.065 (got ${maes[3].toFixed(4)})`);
});

test('perceptual audio (bro.ear): Fresnel diffraction drops spectral centroid & cave boosts wet reflections', () => {
    for (const src of snd.sources) ctx.setVoiceGain(src.voice, 0.0);
    for (const k of ['cave', 'forest', 'metal']) ctx.setBusGain(snd.buses[k], 0.0);
    ctx.setBusGain(snd.reverbReturnBus, 0.0);

    const probe = ctx.createVoice();
    ctx.setVoiceWaveform(probe, 'whitenoise');
    ctx.setVoiceGain(probe, 0.6);
    ctx.setVoiceAttack(probe, 0.005);
    ctx.setVoiceDecay(probe, 0.05);
    ctx.setVoiceSustain(probe, 1.0);
    ctx.setVoiceRelease(probe, 0.05);
    ctx.setVoicePersistent(probe, true);
    ctx.setVoiceBus(probe, 0);
    ctx.setVoiceSpatialEnabled(probe, true);
    ctx.setVoiceSpatialRefDistance(probe, 4.0);
    ctx.setVoiceSpatialMaxDistance(probe, 60.0);
    ctx.setVoiceSpatialRolloff(probe, 0.5);
    ctx.setListenerPosition(0, 1.6, 8);
    ctx.setListenerOrientation(0, 0, -1, 0, 1, 0);
    ctx.startVoice(probe, ctx.currentTime);

    const sr = ctx.sampleRate;
    const renderProbe = (listenerPos, srcPos) => {
        const hits = solveWaveOracle(listenerPos, srcPos, 2000, DEFAULT_WORLD).hits;
        const pred = acoustics.predictBatch(listenerPos, [{ pos: srcPos, freq: 2000 }], [hits], DEFAULT_WORLD)[0];
        ctx.setListenerPosition(listenerPos[0], listenerPos[1], listenerPos[2]);
        ctx.setVoiceSpatialPosition(probe, srcPos[0], srcPos[1], srcPos[2]);
        ctx.setVoiceSpatialOcclusion(probe, pred.occMuffle);
        ctx.renderBlock(2048);
        const pcm = ctx.renderBlock(16384);
        return { pred, ear: bro.ear.measure(pcm, { sampleRate: sr }) };
    };

    const clearRes = renderProbe([0, 1.6, 4], [0, 2.0, -2]);
    const diffRes  = renderProbe([0, 1.6, 4], [-21, 2.0, 0]);
    const cavePred = acoustics.predictBatch([-21, 2.0, 0], [{ pos: [-16, 2.0, 0], freq: 1000 }], [0], DEFAULT_WORLD)[0];
    const openPred = acoustics.predictBatch([0, 2.0, 4], [{ pos: [0, 2.0, -1], freq: 1000 }], [0], DEFAULT_WORLD)[0];

    ctx.stopVoice(probe, ctx.currentTime);
    ctx.removeVoice(probe);

    console.log(`[spatial-audio] bro.ear clear centroid=${clearRes.ear.centroidHz.toFixed(0)} Hz (muffle=${clearRes.pred.occMuffle.toFixed(2)}) -> diffracted behind cave wall centroid=${diffRes.ear.centroidHz.toFixed(0)} Hz (muffle=${diffRes.pred.occMuffle.toFixed(2)})`);
    console.log(`[spatial-audio] room reflections wetSend: enclosed stone cave=${cavePred.wetSend.toFixed(3)} vs open forest=${openPred.wetSend.toFixed(3)}`);
    check(diffRes.ear.centroidHz < clearRes.ear.centroidHz * 0.72,
        `diffracted audio must darken spectral centroid (${clearRes.ear.centroidHz.toFixed(0)} -> ${diffRes.ear.centroidHz.toFixed(0)} Hz)`);
    check(cavePred.wetSend > openPred.wetSend + 0.12,
        `enclosed cave must predict higher early-reflection wet send than open forest (${cavePred.wetSend.toFixed(3)} vs ${openPred.wetSend.toFixed(3)})`);

    // Restore live scene audio & paint populated HUD + polar wavefield radar before screenshot.
    for (const s of snd.sources) ctx.setVoiceGain(s.voice, s.baseGain);
    lab.tick(0.016);
    lab.updateOcclusion(lab.fly.cam.pos);
    lab.paintHud();
    frames(2);
    shot('acoustics_organ');
});

done('spatial-audio-acoustics');
