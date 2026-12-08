// Non-ML smoke & unit test for YuE2 Radio — Hero Genre Embedding Atlas:
//   - boots directly into Live Map with the giant cartographic Genre Embedding Atlas
//   - verifies genre_atlas.js (49 genre landmarks, neighborhood weights, RMS-matched tagEmbeds)
//   - verifies plane switching (Atlas 1·2 / Atlas 3·4 / Raw Embed), genre snap, and pinned anchors on map
//   - verifies unbiased director, variations, score re-voicing, and optional NL override
//   - verifies 24-bit PCM & 32-bit float WAV roundtrip + Ableton stem submix
//   - captures visual screenshots of Live Map, Song Radio, and Ableton Crate + bro.eye.audit()

import { check, eq, frames, clickOn, q, test, done } from "/lib/kit/test.js";
import { buildSheet, endlessVocaliseSheet, VOCALISE_STYLES } from "/app/lib/vocalise.js";
import { emptySurfaceState, buildTagEmbeds, randomCoords, getEmbedBasis } from "/app/lib/embed_surface.js";
import { createFallbackAtlas, buildAtlasTagEmbeds, atlasNeighborhood, formatAtlasMix } from "/app/lib/genre_atlas.js";
import { createDirector } from "/app/lib/director.js";
import { writeWavFile, readWavFile, parseAbcBpm } from "/app/lib/wav_util.js";
import { buildInstrumentalStem, STEM_QUALITY } from "/app/lib/stems.js";

frames(6);

test('boots directly into hero Genre Embedding Atlas with Live Updates enabled', () => {
    check(globalThis.__yue2Radio, 'app test hook exposed');
    const canvas = q('#atlas-canvas');
    const rect = canvas.getBoundingClientRect();
    check(rect.width >= 700 && rect.height >= 500,
        `hero atlas map is large (${Math.round(rect.width)}x${Math.round(rect.height)})`);
    check(q('#btn-live-auto').classList.contains('on'), 'Live Updates enabled by default');
    check(q('#fl-start') && q('#fl-pin') && q('#fader-energy'), 'Live Map dock controls present');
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

test('genre atlas computes neighborhoods, mixes, RMS-matched tagEmbeds, and anchor blends', () => {
    const atlas = createFallbackAtlas();
    check(atlas.points.length >= 40, 'rich genre landmark atlas (' + atlas.points.length + ' genres)');
    const dub = atlas.points.find((p) => p.name === 'dub techno');
    check(!!dub, 'dub techno landmark present');

    const nb = atlasNeighborhood(atlas, dub.coords, [0, 1], 4);
    eq(nb[0].point.name, 'dub techno', 'nearest landmark at dub techno coords is dub techno');
    const label = formatAtlasMix(atlas, [0.4, 0.7, 0, 0, 0, 0, 0, 0], null, [0, 1]);
    check(label.length > 3, 'formatAtlasMix returns readable blend: ' + label);

    const basis = getEmbedBasis();
    const st = emptySurfaceState({ coords: Array.from(dub.coords), drift: 0 });
    const built = buildAtlasTagEmbeds(atlas, st, Math.random, { noDrift: true });
    eq(built.tagEmbeds.length, 12 * 2048, 'atlas tagEmbeds shape is 12 x 2048');
    let ss = 0;
    for (let j = 0; j < 2048; j++) ss += built.tagEmbeds[j] * built.tagEmbeds[j];
    check(Math.abs(Math.sqrt(ss) - basis.targetRms) < 1e-3, 'atlas tagEmbeds RMS-matched to embed_tokens');

    // Also verify raw embed_surface fallback + 2-anchor blend
    const a1 = buildTagEmbeds(emptySurfaceState({ coords: [-2, 0, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    const a2 = buildTagEmbeds(emptySurfaceState({ coords: [2, 0, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    const blended = buildAtlasTagEmbeds(atlas, emptySurfaceState({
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

test('atlas director rolls zero-text tagEmbeds, variations, score re-voicing, and optional NL override', () => {
    const atlas = createFallbackAtlas();
    const dir = createDirector({ getAtlas: () => atlas });
    const st = emptySurfaceState({ coords: [0.6, 0.5, 0, 0, 0, 0, 0, 0], drift: 0.25, vocalMode: 'instrumental', cot: 'off' });
    const c = dir.roll(st, 101);
    eq(c.style, '', 'zero authored style text in atlas mode');
    check(c.tagEmbeds && c.tagEmbeds.length === 12 * 2048, 'concept carries 12 x 2048 tagEmbeds');
    const song = dir.toStreamSong(c);
    check(song.tagEmbeds === c.tagEmbeds && song.style === '', 'toStreamSong forwards tagEmbeds cleanly');

    const v = dir.variationOf(c, st);
    check(v.seed !== c.seed && v.tagEmbeds === c.tagEmbeds, 'variation preserves embedding with fresh seed');

    const abc = 'X:1\nM:4/4\nQ:1/4=108\nK:C\nCDEF|\n';
    eq(parseAbcBpm(abc), 108, 'parseAbcBpm reads Q: header');
    const rs = dir.restyleScoreOf(c, abc, st);
    eq(rs.abc, abc, 'score re-voicing preserves ABC');
    check(rs.tagEmbeds && rs.tagEmbeds.length === 12 * 2048, 'score re-voicing carries current atlas embedding');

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

test('hero atlas interactions, pinned map beacons, screenshots and eye audit', () => {
    const app = globalThis.__yue2Radio;

    // Snap directly to dub techno, then nudge into a live blend and show ON AIR + ETA visual state
    check(app.surface.snapToGenre('dub techno'), 'snapToGenre("dub techno") succeeded');
    frames(2);
    app.surface.setOnAir([-0.25, 1.55, 0, 0, 0, 0, 0, 0]); // ON AIR at ambient
    app.surface.setEta({ active: true, remainingSec: 3.4, totalSec: 5.0, label: 'dub techno' });

    // Pin two anchors directly onto the map so we verify ◆ beacons & weight mixer visually
    const b1 = buildTagEmbeds(emptySurfaceState({ coords: [-0.85, -0.15, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    const b2 = buildTagEmbeds(emptySurfaceState({ coords: [0.30, 0.15, 0, 0, 0, 0, 0, 0], drift: 0 }), Math.random, { noDrift: true }).tagEmbeds;
    app.surface.addAnchor({ label: 'bossa nova', kind: 'genre', source: 'bossa nova', embed: b1, coords: [-0.85, -0.15, 0, 0, 0, 0, 0, 0], weight: 0.65 });
    app.surface.addAnchor({ label: 'Live Clip #2', kind: 'audio', source: 'Live Flow', embed: b2, coords: [0.30, 0.15, 0, 0, 0, 0, 0, 0], weight: 0.35 });
    app.surface.redrawMap();
    frames(3);
    eq(document.querySelectorAll('#anchor-list .anchor-row').length, 2, '2 pinned anchors rendered');

    // Capture primary Live Map hero screenshot!
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-flow.png');

    // Switch to Song Radio (hero map stays huge, right dock switches to Radio + Queue!)
    clickOn('#ws-nav button[data-ws="songs"]');
    frames(3);
    check(!q('[data-dock-pane="songs"]').hidden, 'Song Radio dock visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-songs.png');

    // Switch to Atlas 3·4 plane and back
    clickOn('#plane-pills button[data-plane="atlas34"]');
    frames(2);
    clickOn('#plane-pills button[data-plane="atlas12"]');
    frames(2);

    // Switch to Ableton Crate
    clickOn('#ws-nav button[data-ws="library"]');
    frames(3);
    check(!q('[data-ws-pane="library"]').hidden, 'Ableton Crate visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-library.png');

    // Back to Live Map for final eye audit
    clickOn('#ws-nav button[data-ws="flow"]');
    frames(3);
    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const a = bro.eye.audit();
        check(a && a.ok, 'eye audit ok: ' + JSON.stringify(a && a.issues));
    }
});

done();
