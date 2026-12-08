// Non-ML smoke & unit test for YuE2 Radio:
//   - boots cleanly, all 3 workspaces render without layout errors
//   - stations, tri-state include/exclude chips, additive instruments
//   - instrumental & 5 wordless vocalise palettes
//   - adaptive Director taste memory, variations & ABC score restyling
//   - 24-bit PCM & 32-bit float WAV roundtrip via bro.music.writeWav / readWavFile
//   - captures visual screenshots of Song Radio, Endless Flow, and Library & Stems

import { check, eq, frames, clickOn, q, text, test, done } from "/lib/kit/test.js";
import { buildSheet, endlessVocaliseSheet, VOCALISE_STYLES } from "/app/lib/vocalise.js";
import { emptyStation, BUILTIN_STATIONS } from "/app/lib/stations.js";
import { createDirector } from "/app/lib/director.js";
import { writeWavFile, readWavFile, parseAbcBpm } from "/app/lib/wav_util.js";
import { buildInstrumentalStem, STEM_QUALITY } from "/app/lib/stems.js";

frames(6);

test('boots with curated stations and clean initial UI', () => {
    check(globalThis.__yue2Radio, 'app test hook exposed');
    check(BUILTIN_STATIONS.length >= 6, 'curated stations present: ' + BUILTIN_STATIONS.length);
    const pills = document.querySelectorAll('#station-list .station-pill');
    check(pills.length >= BUILTIN_STATIONS.length, 'station pills rendered: ' + pills.length);
    check(q('#sr-vis') && q('#sr-start') && q('#sr-save-stems'), 'Song Radio controls present');
    if (bro.music && bro.music.available !== false) {
        check(typeof bro.music.writeWav === 'function', 'bro.music.writeWav exposed');
    }
});

test('instrumental and wordless vocalise sheets are rich and valid', () => {
    const inst = buildSheet({ seed: 42, genre: 'synthwave', mood: 'dark', instrumental: true });
    check(inst.lyrics.includes('[Instrumental]') && inst.vocalTag === 'instrumental', 'instrumental sheet');
    for (const st of VOCALISE_STYLES) {
        const w = buildSheet({ seed: 77, genre: 'City Pop', mood: 'groovy', instrumental: false, vocaliseStyle: st });
        check(w.title.length > 2, 'clean title for ' + st + ': ' + w.title);
        check(w.lyrics.includes('[Intro]') && w.lyrics.includes('[Chorus]') && w.lyrics.includes('[Outro]'),
            'section structure for ' + st);
        check(!/paper moon|satellite|sparrow/i.test(w.lyrics), 'no old Mad-Libs word salad');
    }
    const ev = endlessVocaliseSheet('ethereal', 10);
    check(ev && ev.includes('[Chorus]'), 'endless vocalise sheet built');
    eq(endlessVocaliseSheet('instrumental', 10), null, 'instrumental endless vocalise is null');
});

test('director honors include/exclude, additive instruments, taste, variations and score restyle', () => {
    const dir = createDirector();
    const st = emptyStation({
        vibePrompt: 'warm 70s analog tape',
        genres: ['jazz-funk', 'City Pop'],
        excludeGenres: ['metal'],
        instruments: ['saxophone'],
        excludeInstruments: ['808'],
        vocalMode: 'wordless',
        vocaliseStyle: 'rhythmic',
        bpm: [100, 112],
    });
    for (let i = 1; i <= 15; i++) {
        const c = dir.roll(st, i * 17);
        check(c.genre === 'jazz-funk' || c.genre === 'City Pop', 'genre honored: ' + c.genre);
        check(c.instruments.includes('saxophone'), 'pinned instrument included');
        check(c.instruments.length >= 2, 'additive instruments kept band intact: ' + c.instruments.join(','));
        check(!c.instruments.includes('808'), 'excluded instrument avoided');
        check(c.style.includes('warm 70s analog tape'), 'free-text vibe prompt included');
        check(!c.instrumental && c.bpm >= 100 && c.bpm <= 112, 'wordless + bpm range honored');
    }
    const base = dir.roll(st, 999);
    dir.recordSkip(base, 4);
    dir.recordSave(base);
    dir.recordMoreLike(base);
    const ts = dir.tasteSummary();
    eq(ts.stats.saves, 1, 'save recorded');
    eq(ts.stats.skips, 1, 'skip recorded');

    const v = dir.variationOf(base, st);
    check(v.seed !== base.seed && v.genre === base.genre, 'variation keeps genre with fresh seed');

    const abc = 'X:1\nM:4/4\nQ:1/4=108\nK:C\nCDEF|\n';
    eq(parseAbcBpm(abc), 108, 'parseAbcBpm reads Q: header');
    const rs = dir.restyleScoreOf(base, abc, 'bossa nova', st);
    eq(rs.genre, 'bossa nova', 'restyle genre');
    eq(rs.abc, abc, 'restyle preserves ABC score');
});

test('24-bit PCM and 32-bit float WAV roundtrip + instrumental submix', () => {
    const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
    const tmpDir = path.join(os.tmpdir(), 'yue2-radio-smoke-' + Date.now());
    fs.mkdirSync(tmpDir, { recursive: true });
    const frames = 256;
    const samples = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) {
        samples[i] = Math.sin(i * 0.1) * 0.5;
        samples[frames + i] = Math.cos(i * 0.1) * 0.4;
    }
    const src = { samples, channels: 2, frames, sampleRate: 48000 };
    for (const bits of [16, 24, 32]) {
        const p = path.join(tmpDir, 'test_' + bits + '.wav');
        writeWavFile(p, src, bits);
        const back = readWavFile(p);
        eq(back.frames, frames, bits + '-bit frame count');
        eq(back.sampleRate, 48000, bits + '-bit sample rate');
        let maxErr = 0;
        for (let i = 0; i < samples.length; i++) maxErr = Math.max(maxErr, Math.abs(back.samples[i] - samples[i]));
        check(maxErr < (bits === 16 ? 1e-3 : 1e-5), bits + '-bit roundtrip error ' + maxErr);
    }
    const inst = buildInstrumentalStem({ drums: src, bass: src, other: src });
    check(inst && Math.abs(inst.samples[10] - src.samples[10] * 3) < 1e-5, 'instrumental submix sums drums+bass+other');
    check(STEM_QUALITY.high.shifts === 2 && STEM_QUALITY.studio.shifts === 4, 'studio stem presets configured');
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('workspace switching, tri-state chips, and visual screenshots', () => {
    // Collapse model drawer for clean listening screenshots
    clickOn('#btn-models-toggle');
    frames(3);
    // Select Midnight City Pop station
    const cityPop = [...document.querySelectorAll('#station-list .station-pill')].find((b) => /City Pop/.test(b.textContent));
    if (cityPop) clickOn(cityPop);
    frames(3);
    check(/City Pop/.test(text('#sr-station-badge')), 'station switched');

    // Tri-state genre chip cycle: click -> on, click -> exc, click -> neutral
    const rockChip = q('#chips-genres .tri-chip[data-tag="rock"]');
    clickOn(rockChip); frames(1);
    check(rockChip.classList.contains('on'), 'first click includes');
    clickOn(rockChip); frames(1);
    check(rockChip.classList.contains('exc'), 'second click excludes');
    clickOn(rockChip); frames(1);
    check(!rockChip.classList.contains('on') && !rockChip.classList.contains('exc'), 'third click clears');

    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-songs.png');

    clickOn('#ws-nav button[data-ws="flow"]');
    frames(3);
    check(!q('[data-ws-pane="flow"]').hidden, 'Endless Flow workspace visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-flow.png');

    clickOn('#ws-nav button[data-ws="library"]');
    frames(3);
    check(!q('[data-ws-pane="library"]').hidden, 'Library & Stems workspace visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-library.png');

    // Return to Song Radio
    clickOn('#ws-nav button[data-ws="songs"]');
    frames(2);
    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const a = bro.eye.audit();
        check(a && a.ok, 'eye audit ok: ' + JSON.stringify(a && a.issues));
    }
});

done();
