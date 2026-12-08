// Non-ML smoke & unit test for Dual-Atlas Multi-Spot YuE2 Radio:
//   - verifies the Genre Atlas and Instrument Atlas (100+ landmarks each)
//   - verifies the always-present Now Playing bar and Score on by default
//   - verifies multi-spot selection, blend polygons, weighted slot-partitioned fusion
//   - verifies Genres / Instruments / Both Maps views, + Add Spot mode, Active Mix dock
//   - verifies director, variations, score re-voicing, WAV roundtrip, and bro.eye.audit()

import { check, eq, frames, clickOn, q, test, done } from "/lib/kit/test.js";
import { buildSheet, endlessVocaliseSheet, VOCALISE_STYLES } from "/app/lib/vocalise.js";
import { emptySurfaceState, buildTagEmbeds, randomCoords, getEmbedBasis } from "/app/lib/embed_surface.js";
import { createFallbackAtlas, buildDualAtlasTagEmbeds, atlasNeighborhood } from "/app/lib/genre_atlas.js";
import { createDirector } from "/app/lib/director.js";
import { writeWavFile, readWavFile, parseAbcBpm } from "/app/lib/wav_util.js";
import { buildInstrumentalStem, STEM_QUALITY } from "/app/lib/stems.js";

frames(6);

test('boots on the Genres map with one spot on synthwave, the pad a tab away', () => {
    check(globalThis.__yue2Radio, 'app test hook exposed');
    const st = globalThis.__yue2Radio.state();
    eq(st.mapView, 'genres', 'opens on the Genres map');
    eq(st.genreSpots.length, 1, 'one genre spot');
    eq(st.genreSpots[0].snapped, 'synthwave', 'the spot is synthwave');
    const syn = globalThis.__yue2Radio.atlas().points.find((p) => p.name === 'synthwave');
    check(syn && st.genreSpots[0].coords.every((v, i) => Math.abs(v - syn.coords[i]) < 1e-6), 'the spot sits on the synthwave landmark');
    check(q('#map-view-pills button[data-view="pad"]'), 'Pad tab present');
    check(q('#btn-live-auto').classList.contains('on'), 'Live Updates enabled by default');
    check(q('#btn-add-spot'), '+ Add Spot toggle present');
    check(q('#map-view-pills button[data-view="instruments"]'), 'Instruments map tab present');
    check(q('#map-view-pills button[data-view="both"]'), 'Both Maps split view tab present');
    eq(globalThis.__yue2Radio.state().cot, 'full', 'Score is Full by default');
    check(q('#cot-mode button[data-cot="full"]').classList.contains('on'), 'Score control shows Full');
    const bar = q('#now-bar').getBoundingClientRect();
    check(bar.height >= 60 && bar.width >= 1000, 'Now Playing bar spans the window');
    for (const ws of ['songs', 'library', 'flow']) {
        globalThis.__yue2Radio.switchWorkspace(ws);
        frames(1);
        check(q('#now-bar').getBoundingClientRect().height >= 60, 'Now Playing bar visible on ' + ws);
    }

    if (bro.music && bro.music.available !== false) {
        const b = bro.music.embedBasis;
        check(b && b.hidden === 2048 && b.pcs.length === 8 && b.targetRms > 0.1, 'embedBasis exposed');
    }
});

test('dual atlas multi-spot slot partitioning produces RMS-matched [12, 2048] tagEmbeds', () => {
    const gAtlas = createFallbackAtlas('genres');
    const iAtlas = createFallbackAtlas('instruments');
    check(gAtlas.points.length >= 100 && iAtlas.points.length >= 100,
        `rich dual atlases (${gAtlas.points.length} genres, ${iAtlas.points.length} instruments)`);
    for (const a of [gAtlas, iAtlas]) {
        const names = a.points.map((p) => p.name.toLowerCase());
        eq(new Set(names).size, names.length, a.kind + ' landmark names are unique');
    }

    const dub = gAtlas.points.find((p) => p.name === 'dub techno');
    const bossa = gAtlas.points.find((p) => p.name === 'bossa nova');
    const rhodes = iAtlas.points.find((p) => p.name === 'Rhodes piano');
    const bass = iAtlas.points.find((p) => p.name === 'upright bass');
    const d808 = iAtlas.points.find((p) => p.name === '808 drums');
    check(dub && bossa && rhodes && bass && d808, 'core genre & instrument landmarks present');

    const nb = atlasNeighborhood(iAtlas, rhodes.coords, [0, 1], 4);
    eq(nb[0].point.name, 'Rhodes piano', 'instrument neighborhood finds Rhodes piano');

    const st = emptySurfaceState({
        genreSpots: [
            { id: 'g1', coords: Array.from(dub.coords), snapped: 'dub techno', weight: 1.2 },
            { id: 'g2', coords: Array.from(bossa.coords), snapped: 'bossa nova', weight: 0.8 },
        ],
        instSpots: [
            { id: 'i1', coords: Array.from(rhodes.coords), snapped: 'Rhodes piano', weight: 1.0 },
            { id: 'i2', coords: Array.from(bass.coords), snapped: 'upright bass', weight: 0.9 },
            { id: 'i3', coords: Array.from(d808.coords), snapped: '808 drums', weight: 0.7 },
        ],
        instBalance: 0.5,
        drift: 0,
    });
    const built = buildDualAtlasTagEmbeds(gAtlas, iAtlas, st, Math.random, { noDrift: true });
    eq(built.tagEmbeds.length, 12 * 2048, 'dual tagEmbeds shape is 12 x 2048');
    eq(built.genreSlots, 6, '6 genre slots allocated at 0.5 balance');
    eq(built.instSlots, 6, '6 instrument slots allocated at 0.5 balance');
    check(built.label.includes('dub techno') && built.label.includes('Rhodes piano'),
        'combined label includes genres and instruments: ' + built.label);

    // Verify independent Main + Deep + Free blending (switching views never moves Main!)
    const mainOnly = buildDualAtlasTagEmbeds(gAtlas, iAtlas, st, Math.random, { noDrift: true });
    const withDeepAndFree = buildDualAtlasTagEmbeds(gAtlas, iAtlas, Object.assign({}, st, {
        genreDeepSpots: [{ id: 'gd1', coords: [0, 0, 1.4, -0.8, 0, 0, 0, 0], snapped: 'cinematic', weight: 0.8 }],
        freeSpots: [{ id: 'f1', coords: [1.2, -0.7, 0, 0, 0, 0, 0, 0], snapped: null, weight: 0.6 }],
    }), Math.random, { noDrift: true });
    let deltaDF = 0;
    for (let i = 0; i < 2048; i++) deltaDF += Math.abs(mainOnly.tagEmbeds[i] - withDeepAndFree.tagEmbeds[i]);
    check(deltaDF > 1.0 && withDeepAndFree.freeLabel.length > 0, 'Deep + Free layers blend cleanly with Main');

    const basis = getEmbedBasis();
    for (let r = 0; r < 12; r++) {
        let ss = 0;
        for (let j = 0; j < 2048; j++) ss += withDeepAndFree.tagEmbeds[r * 2048 + j] ** 2;
        check(Math.abs(Math.sqrt(ss) - basis.targetRms) < 1e-3, `slot ${r} RMS-matched after Deep+Free blend`);
    }
});

test('director rolls dual-atlas tagEmbeds, variations, score re-voicing, and optional NL override', () => {
    const gAtlas = createFallbackAtlas('genres');
    const iAtlas = createFallbackAtlas('instruments');
    const dir = createDirector({ getAtlases: () => ({ genres: gAtlas, instruments: iAtlas }) });
    const st = emptySurfaceState({
        genreSpots: [{ id: 'g1', coords: [0.85, 0.55, 0, 0, 0, 0, 0, 0], snapped: 'dub techno', weight: 1 }],
        instSpots: [{ id: 'i1', coords: [0.2, 0.65, 0, 0, 0, 0, 0, 0], snapped: 'Rhodes piano', weight: 1 }],
        drift: 0.2,
    });
    const c = dir.roll(st, 101);
    eq(c.style, '', 'zero authored text in dual-atlas mode');
    check(c.tagEmbeds && c.tagEmbeds.length === 12 * 2048, 'concept carries 12 x 2048 tagEmbeds');
    check(c.title.includes('Dub Techno') && c.title.includes('Rhodes Piano'), 'title reflects genre + instrument: ' + c.title);

    const v = dir.variationOf(c, st);
    check(v.seed !== c.seed && v.tagEmbeds === c.tagEmbeds, 'variation preserves embedding with fresh seed');

    const abc = 'X:1\nM:4/4\nQ:1/4=108\nK:C\nCDEF|\n';
    eq(parseAbcBpm(abc), 108, 'parseAbcBpm reads Q: header');
    const rs = dir.restyleScoreOf(c, abc, st);
    eq(rs.abc, abc, 'score re-voicing preserves ABC');

    const ov = emptySurfaceState({ promptMode: 'override', promptText: 'solo acoustic cello in a cathedral' });
    const cov = dir.roll(ov, 202);
    eq(cov.style, 'solo acoustic cello in a cathedral', 'optional NL override passes raw text');
    eq(cov.tagEmbeds, null, 'NL override disables tagEmbeds');
});

test('vocalise sheets + 24/32-bit WAV roundtrip', () => {
    const inst = buildSheet({ seed: 42, genre: '', mood: '', instrumental: true });
    check(inst.lyrics.includes('[Instrumental]'), 'instrumental sheet');
    for (const st of VOCALISE_STYLES) {
        const w = buildSheet({ seed: 77, genre: '', mood: '', instrumental: false, vocaliseStyle: st });
        check(w.lyrics.includes('[Intro]') && w.lyrics.includes('[Chorus]'), 'vocalise structure ' + st);
    }
    check(endlessVocaliseSheet('ethereal', 10).includes('[Chorus]'), 'endless vocalise sheet');
    eq(endlessVocaliseSheet('instrumental', 10), null, 'instrumental endless vocalise is null');

    const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
    const tmpDir = path.join(os.tmpdir(), 'yue2-radio-smoke-' + Date.now());
    fs.mkdirSync(tmpDir, { recursive: true });
    const framesN = 256, samples = new Float32Array(framesN * 2);
    for (let i = 0; i < framesN; i++) { samples[i] = Math.sin(i * 0.1) * 0.5; samples[framesN + i] = Math.cos(i * 0.1) * 0.4; }
    const src = { samples, channels: 2, frames: framesN, sampleRate: 48000 };
    for (const bits of [16, 24, 32]) {
        const p = path.join(tmpDir, 'test_' + bits + '.wav');
        writeWavFile(p, src, bits);
        const back = readWavFile(p);
        eq(back.frames, framesN, bits + '-bit frame count');
    }
    const instMix = buildInstrumentalStem({ drums: src, bass: src, other: src });
    check(instMix && Math.abs(instMix.samples[10] - src.samples[10] * 3) < 1e-5, 'instrumental submix');
    check(STEM_QUALITY.high.shifts === 2 && STEM_QUALITY.studio.shifts === 4, 'studio stem presets');
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('the pad: bilinear shares, corner picker, and spots the maps can see', () => {
    const app = globalThis.__yue2Radio;
    clickOn('#map-view-pills button[data-view="pad"]');
    frames(2);
    eq(app.state().mapView, 'pad', 'the Pad tab shows the pad');
    const rect = q('#pad-canvas').getBoundingClientRect();
    check(rect.width >= 700 && rect.height >= 450, `the pad is large (${Math.round(rect.width)}x${Math.round(rect.height)})`);
    const pad = app.surface.maps().pad;
    pad.moveTo(1, 0);
    frames(1);
    const st = app.state();
    const live = [...st.genreSpots, ...st.instSpots].filter((s) => !s.muted);
    eq(live.length, 1, 'a corner is 100% one sound');
    eq(live[0].snapped, st.pad.corners[1].name, 'top-right corner plays alone');
    pad.moveTo(0.5, 0.5);
    frames(1);
    const shares = [...st.genreSpots, ...st.instSpots].map((s) => s.weight);
    check(shares.every((w) => Math.abs(w - 0.25) < 0.01), 'the centre is 25% each: ' + shares.join(', '));

    clickOn('.pad-corner.pc-2');
    frames(1);
    check(!q('.pad-picker').hidden, 'clicking a corner opens the picker');
    const inp = q('.pad-picker input');
    inp.value = 'bossa';
    inp.dispatchEvent(new Event('input'));
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    frames(1);
    eq(st.pad.corners[2].name, 'bossa nova', 'Enter picks the first match');
    check(q('.pad-picker').hidden, 'picking closes the picker');
    check(st.genreSpots.some((s) => s.snapped === 'bossa nova'), 'the new corner sound is in the mix');
    if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-pad.png');

    // Any words can be a corner; without the model the corner waits.
    clickOn('.pad-corner.pc-0');
    frames(1);
    inp.value = 'glitchy music box lullaby';
    inp.dispatchEvent(new Event('input'));
    frames(1);
    check(q('.pp-typed'), 'the picker offers the words as a typed sound');
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    frames(1);
    eq(st.pad.corners[0].map, 'typed', 'Enter with no match makes a typed corner');
    if (!app.modelsReady()) {
        check(q('.pad-corner.pc-0 .pc-kind').textContent.includes('waits'), 'a typed corner waits for the model');
        check(!st.genreSpots.some((s) => s.snapped === 'glitchy music box lullaby'), 'and does not play yet');
    }

    // A journey: one minute from the top-left corner to the top-right.
    pad.journey.set([[0, 0], [0.5, 0.1], [1, 0]], 1, false);
    pad.journey.start();
    check(pad.journey.playing, 'the journey plays');
    for (let i = 0; i < 60; i++) { advanceTime(500); frames(1); }
    check(st.pad.journey.f > 0.4 && st.pad.journey.f < 0.6, 'half a minute is half the journey: ' + st.pad.journey.f.toFixed(2));
    check(st.pad.x > 0.3 && st.pad.x < 0.7, 'the puck is mid-way: ' + st.pad.x);
    for (let i = 0; i < 70; i++) { advanceTime(500); frames(1); }
    check(!pad.journey.playing && st.pad.x === 1 && st.pad.y === 0, 'it ends on the last point');
    check(q('.pj-time').textContent.startsWith('1:00'), 'the bar reads the full minute: ' + q('.pj-time').textContent);
});

test('multi-spot Genre + Instrument maps, Split View screenshots and eye audit', () => {
    const app = globalThis.__yue2Radio;
    // From the pad to the maps, starting with no spots.
    clickOn('#map-view-pills button[data-view="genres"]');
    app.state().genreSpots = [];
    app.state().instSpots = [];
    app.surface.syncFromState();
    frames(2);
    const rect = q('#atlas-canvas').getBoundingClientRect();
    check(rect.width >= 700 && rect.height >= 450,
        `genre map is large (${Math.round(rect.width)}x${Math.round(rect.height)})`);

    // Place 3 spots on Genre Map!
    check(app.surface.snapToGenre('dub techno', false), 'spot 1: dub techno');
    check(app.surface.snapToGenre('bossa nova', true), 'spot 2: bossa nova');
    check(app.surface.snapToGenre('ambient', true), 'spot 3: ambient');
    eq(app.state().genreSpots.length, 3, '3 genre spots active');

    // Place 3 spots on Instrument Map!
    check(app.surface.snapToInstrument('Rhodes piano', true), 'inst 1: Rhodes piano');
    check(app.surface.snapToInstrument('upright bass', true), 'inst 2: upright bass');
    check(app.surface.snapToInstrument('808 drums', true), 'inst 3: 808 drums');
    eq(app.state().instSpots.length, 3, '3 instrument spots active');
    check(!q('#balance-row').hidden, 'Genre<->Inst balance slider visible when both maps have spots');

    frames(3);
    if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-genres-multi.png');

    // Switch to Instruments Map full-screen!
    clickOn('#map-view-pills button[data-view="instruments"]');
    frames(3);
    const iRect = q('#inst-atlas-canvas').getBoundingClientRect();
    check(iRect.width >= 700 && iRect.height >= 500, `instrument map is large (${Math.round(iRect.width)}x${Math.round(iRect.height)})`);
    if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-instruments.png');

    // Switch to Both Maps (Split View) and open quick cheat-sheet bar!
    clickOn('#map-view-pills button[data-view="both"]');
    clickOn('#btn-help-toggle');
    frames(3);
    check(!q('#help-bar').hidden, 'quick help bar opened');
    if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-both-maps.png');
    clickOn('#btn-help-toggle');

    // Switch to Deep plane, add an independent Deep genre spot, and verify Main spots stayed untouched!
    clickOn('#map-view-pills button[data-view="genres"]');
    clickOn('#plane-pills button[data-plane="atlas34"]');
    frames(2);
    check(app.surface.snapToGenre('cinematic', true), 'added independent Deep spot: cinematic');
    eq(app.state().genreSpots.length, 3, 'Main genre spots untouched after adding Deep spot');
    eq(app.state().genreDeepSpots.length, 1, '1 independent Deep genre spot added');
    frames(2);
    if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-deep-blend.png');

    // Switch to Free Space, drop a raw spot via Random, and verify Main + Deep stayed untouched!
    clickOn('#plane-pills button[data-plane="raw"]');
    clickOn('#btn-random-point');
    frames(3);
    eq(app.state().freeSpots.length, 1, '1 independent Free Space spot added');
    eq(app.state().genreSpots.length, 3, 'Main spots still untouched');
    eq(app.state().genreDeepSpots.length, 1, 'Deep spots still untouched');
    if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-free-space.png');
    clickOn('#plane-pills button[data-plane="atlas12"]');
    frames(2);

    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const a = bro.eye.audit();
        check(a && a.ok, 'eye audit ok: ' + JSON.stringify(a && a.issues));
    }
});

done();
