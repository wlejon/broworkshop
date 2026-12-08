// Non-ML smoke & unit test for Embedding-Layer YuE2 Radio:
//   - boots cleanly with bespoke studio UI (zero kit.css, zero authored genre/world recipes)
//   - verifies bro.music.embedBasis (8 unsupervised PCs of model.embed_tokens.weight)
//   - verifies continuous [12, 2048] tagEmbeds synthesis, RMS norm matching, and anchor morphing
//   - verifies unbiased embedding director, variations, score re-voicing, and optional NL override
//   - verifies 24-bit PCM & 32-bit float WAV roundtrip + Ableton stem submix
//   - captures visual screenshots of Radio, Endless Flow, and Ableton Crate + bro.eye.audit()

import { check, eq, frames, clickOn, q, test, done } from "/lib/kit/test.js";
import { buildSheet, endlessVocaliseSheet, VOCALISE_STYLES } from "/app/lib/vocalise.js";
import { emptySurfaceState, buildTagEmbeds, randomCoords, getEmbedBasis } from "/app/lib/embed_surface.js";
import { createDirector } from "/app/lib/director.js";
import { writeWavFile, readWavFile, parseAbcBpm } from "/app/lib/wav_util.js";
import { buildInstrumentalStem, STEM_QUALITY } from "/app/lib/stems.js";

frames(6);

test('boots with direct embedding-layer control surface and bro.music.embedBasis', () => {
    check(globalThis.__yue2Radio, 'app test hook exposed');
    check(q('#pad-embed-a') && q('#pad-embed-b'), 'dual embedding XY pads present');
    check(q('#fader-drift') && q('#fader-energy'), 'drift & live energy faders present');
    check(q('#sr-pin') && q('#sr-start') && q('#sr-save-stems'), 'Radio controls + Pin Anchor present');
    check(!document.querySelector('#world-grid'), 'no hardcoded Sonic Worlds menu');

    if (bro.music && bro.music.available !== false) {
        check(typeof bro.music.writeWav === 'function', 'bro.music.writeWav exposed');
        const b = bro.music.embedBasis;
        check(b && b.hidden === 2048 && b.pcs.length === 8 && b.mean.length === 2048 && b.targetRms > 0.1,
            'bro.music.embedBasis has 8 unsupervised PCs');
        const kr = bro.music.knobRanges;
        for (const ax of ['energy', 'texture', 'percussion', 'arrangement', 'density', 'timbre', 'groove', 'valence', 'electronic']) {
            check(kr[ax] && kr[ax].min < 0 && kr[ax].max > 0, 'calibrated trim axis exposed: ' + ax);
        }
    }
});

test('embedding surface builds RMS-matched [12, 2048] tagEmbeds & blends pinned anchors cleanly', () => {
    const basis = getEmbedBasis();
    const st = emptySurfaceState({ coords: [1.5, -1.0, 0.5, 0, -1.2, 0, 0, 0], drift: 0 });
    const built = buildTagEmbeds(st, Math.random, { noDrift: true });
    eq(built.tagEmbeds.length, 12 * 2048, 'tagEmbeds shape is 12 x 2048');
    // Check row 0 L2 norm matches basis.targetRms
    let ss = 0;
    for (let j = 0; j < 2048; j++) ss += built.tagEmbeds[j] * built.tagEmbeds[j];
    const norm = Math.sqrt(ss);
    check(Math.abs(norm - basis.targetRms) < 1e-3, 'row RMS matches embed_tokens norm (' + norm.toFixed(4) + ')');

    // Two distinct pinned anchors blended 60/40
    const a1 = buildTagEmbeds(emptySurfaceState({ coords: [-2, 0, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    const a2 = buildTagEmbeds(emptySurfaceState({ coords: [2, 0, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    const blended = buildTagEmbeds(emptySurfaceState({
        coords: [0, 0, 0, 0, 0, 0, 0, 0],
        drift: 0,
        anchors: [
            { id: 'a', label: 'A', weight: 0.6, embed: a1 },
            { id: 'b', label: 'B', weight: 0.4, embed: a2 },
        ],
    }), Math.random, { noDrift: true });
    eq(blended.anchorCount, 2, '2 active anchors blended');
    let ssB = 0;
    for (let j = 0; j < 2048; j++) ssB += blended.tagEmbeds[j] * blended.tagEmbeds[j];
    check(Math.abs(Math.sqrt(ssB) - basis.targetRms) < 1e-3, 'blended anchor stays RMS-matched');

    const rc = randomCoords(Math.random, 2.0);
    eq(rc.length, 8, 'randomCoords generates 8D hypersphere point');
});

test('embedding director rolls zero-text tagEmbeds, variations, score re-voicing, and optional NL override', () => {
    const dir = createDirector();
    const st = emptySurfaceState({ coords: [1.0, -0.5, 0, 0.8, -1.2, 0, 0, 0], drift: 0.25, vocalMode: 'instrumental', cot: 'off' });
    const c = dir.roll(st, 101);
    eq(c.style, '', 'zero authored style text in manifold mode');
    check(c.tagEmbeds && c.tagEmbeds.length === 12 * 2048, 'concept carries 12 x 2048 tagEmbeds');
    const song = dir.toStreamSong(c);
    check(song.tagEmbeds === c.tagEmbeds && song.style === '', 'toStreamSong forwards tagEmbeds cleanly');

    const v = dir.variationOf(c, st);
    check(v.seed !== c.seed && v.tagEmbeds === c.tagEmbeds, 'variation preserves embedding with fresh seed');

    const abc = 'X:1\nM:4/4\nQ:1/4=108\nK:C\nCDEF|\n';
    eq(parseAbcBpm(abc), 108, 'parseAbcBpm reads Q: header');
    const rs = dir.restyleScoreOf(c, abc, st);
    eq(rs.abc, abc, 'score re-voicing preserves ABC');
    check(rs.tagEmbeds && rs.tagEmbeds.length === 12 * 2048, 'score re-voicing carries current embedding surface');

    const ov = emptySurfaceState({ promptMode: 'override', promptText: 'solo acoustic cello in a cathedral' });
    const cov = dir.roll(ov, 202);
    eq(cov.style, 'solo acoustic cello in a cathedral', 'optional NL override passes raw text');
    eq(cov.tagEmbeds, null, 'NL override disables tagEmbeds');
});

test('instrumental and wordless vocalise sheets + 24/32-bit WAV roundtrip', () => {
    const inst = buildSheet({ seed: 42, genre: '', mood: '', instrumental: true });
    check(inst.lyrics.includes('[Instrumental]'), 'instrumental sheet');
    for (const st of VOCALISE_STYLES) {
        const w = buildSheet({ seed: 77, genre: '', mood: '', instrumental: false, vocaliseStyle: st });
        check(w.lyrics.includes('[Intro]') && w.lyrics.includes('[Chorus]') && w.lyrics.includes('[Outro]'),
            'section structure for ' + st);
    }
    check(endlessVocaliseSheet('ethereal', 10).includes('[Chorus]'), 'endless vocalise sheet');
    eq(endlessVocaliseSheet('instrumental', 10), null, 'instrumental endless vocalise is null');

    const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
    const tmpDir = path.join(os.tmpdir(), 'yue2-radio-smoke-' + Date.now());
    fs.mkdirSync(tmpDir, { recursive: true });
    const framesN = 256;
    const samples = new Float32Array(framesN * 2);
    for (let i = 0; i < framesN; i++) {
        samples[i] = Math.sin(i * 0.1) * 0.5;
        samples[framesN + i] = Math.cos(i * 0.1) * 0.4;
    }
    const src = { samples, channels: 2, frames: framesN, sampleRate: 48000 };
    for (const bits of [16, 24, 32]) {
        const p = path.join(tmpDir, 'test_' + bits + '.wav');
        writeWavFile(p, src, bits);
        const back = readWavFile(p);
        eq(back.frames, framesN, bits + '-bit frame count');
        let maxErr = 0;
        for (let i = 0; i < samples.length; i++) maxErr = Math.max(maxErr, Math.abs(back.samples[i] - samples[i]));
        check(maxErr < (bits === 16 ? 1e-3 : 1e-5), bits + '-bit roundtrip error ' + maxErr);
    }
    const instMix = buildInstrumentalStem({ drums: src, bass: src, other: src });
    check(instMix && Math.abs(instMix.samples[10] - src.samples[10] * 3) < 1e-5, 'instrumental submix');
    check(STEM_QUALITY.high.shifts === 2 && STEM_QUALITY.studio.shifts === 4, 'studio stem presets');
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('embedding surface interactions, pinned anchors, screenshots and eye audit', () => {
    // Jump to a random point on the 8D manifold
    clickOn('#btn-random-point');
    frames(3);

    // Pin two synthetic test anchors so we verify anchor rendering visually
    const b1 = buildTagEmbeds(emptySurfaceState({ coords: [-1.8, 0.9, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    const b2 = buildTagEmbeds(emptySurfaceState({ coords: [1.5, -1.2, 0, 0, 1.4, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    globalThis.__yue2Radio.surface.addAnchor({ label: 'Point #4', kind: 'audio', source: 'PC1 -1.8', embed: b1, weight: 0.65 });
    globalThis.__yue2Radio.surface.addAnchor({ label: 'Point #9', kind: 'manifold', source: 'PC1 +1.5', embed: b2, weight: 0.35 });
    frames(3);
    eq(document.querySelectorAll('#anchor-list .anchor-row').length, 2, '2 pinned anchors rendered');

    // Verify PC3-8 and Fine Trim drawers open/close cleanly
    clickOn('#btn-more-pcs'); frames(2);
    check(!q('#secondary-pcs-box').hidden, 'PC3-8 drawer opened');
    clickOn('#btn-more-pcs'); frames(2);
    clickOn('#btn-trim-toggle'); frames(2);
    check(!q('#fine-axes-box').hidden, 'Fine Trim drawer opened');
    clickOn('#btn-trim-toggle'); frames(2);

    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-songs.png');

    clickOn('#ws-nav button[data-ws="flow"]');
    frames(3);
    check(!q('[data-ws-pane="flow"]').hidden, 'Endless Flow visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-flow.png');

    clickOn('#ws-nav button[data-ws="library"]');
    frames(3);
    check(!q('[data-ws-pane="library"]').hidden, 'Ableton Crate visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-library.png');

    clickOn('#ws-nav button[data-ws="songs"]');
    frames(3);
    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const a = bro.eye.audit();
        check(a && a.ok, 'eye audit ok: ' + JSON.stringify(a && a.issues));
    }
});

done();
