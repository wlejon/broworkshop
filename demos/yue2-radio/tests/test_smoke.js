// Non-ML smoke & unit test for redesigned YuE2 Radio:
//   - boots cleanly with bespoke studio UI (no kit.css), all 3 workspaces render cleanly
//   - verifies all 9 calibrated bro.music.knobRanges axes (including groove, valence, electronic)
//   - Sonic Worlds A/B blending, Space fader, exclusions, Natural Language Blend vs Override
//   - instrumental & 5 wordless vocalise palettes, Score-Locked Restyle, Variations
//   - 24-bit PCM & 32-bit float WAV roundtrip + Ableton stem submix
//   - captures visual screenshots of Radio, Endless Flow, and Ableton Crate + bro.eye.audit()

import { check, eq, frames, clickOn, q, text, test, done } from "/lib/kit/test.js";
import { buildSheet, endlessVocaliseSheet, VOCALISE_STYLES } from "/app/lib/vocalise.js";
import { emptyPreset, BUILTIN_PRESETS, SONIC_WORLDS } from "/app/lib/palettes.js";
import { createDirector } from "/app/lib/director.js";
import { writeWavFile, readWavFile, parseAbcBpm } from "/app/lib/wav_util.js";
import { buildInstrumentalStem, STEM_QUALITY } from "/app/lib/stems.js";

frames(6);

test('boots with studio control surface and all 9 calibrated residual axes', () => {
    check(globalThis.__yue2Radio, 'app test hook exposed');
    check(BUILTIN_PRESETS.length >= 6, 'curated presets present: ' + BUILTIN_PRESETS.length);
    check(SONIC_WORLDS.length >= 12, 'curated Sonic Worlds present: ' + SONIC_WORLDS.length);
    check(q('#pad-tone') && q('#pad-motion'), 'dual calibrated XY pads present');
    check(q('#fader-valence') && q('#fader-space') && q('#fader-energy'), 'studio macro faders present');
    check(q('#sr-vis') && q('#sr-start') && q('#sr-save-stems'), 'Radio stage controls present');
    const worlds = document.querySelectorAll('#world-grid .world-card');
    check(worlds.length === SONIC_WORLDS.length, 'all Sonic World cards rendered: ' + worlds.length);

    if (bro.music && bro.music.available !== false) {
        check(typeof bro.music.writeWav === 'function', 'bro.music.writeWav exposed');
        const kr = bro.music.knobRanges;
        for (const ax of ['energy', 'texture', 'percussion', 'arrangement', 'density', 'timbre', 'groove', 'valence', 'electronic']) {
            check(kr[ax] && kr[ax].min < 0 && kr[ax].max > 0, 'calibrated axis exposed: ' + ax);
        }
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

test('unbiased director compiles World A/B blends, Space, exclusions, NL override, and score restyle', () => {
    const dir = createDirector();
    const p = emptyPreset({
        worldA: 'midnight-tokyo',
        worldB: 'cinema-horizon',
        blend: 0.4,
        space: 0.75,
        exclusions: ['no-heavy'],
        promptMode: 'blend',
        promptText: 'warm 1980s tape saturation',
        vocalMode: 'wordless',
        vocaliseStyle: 'rhythmic',
        bpm: [104, 118],
        knobs: { electronic: 0.9, groove: 0.7 },
    });
    for (let i = 1; i <= 10; i++) {
        const c = dir.roll(p, i * 19);
        check(c.worldLabel.includes('Midnight Tokyo') && c.worldLabel.includes('Cinema Horizon'), 'A/B blend label: ' + c.worldLabel);
        check(c.style.includes('City Pop') && c.style.includes('post-rock'), 'both worlds compiled into style');
        check(c.style.includes('hall reverb'), 'space fader compiled into tags');
        check(c.style.includes('no distortion'), 'exclusion compiled into tags');
        check(c.style.includes('warm 1980s tape saturation'), 'blend NL text included');
        check(!c.instrumental && c.bpm >= 104 && c.bpm <= 118, 'wordless + bpm range honored');
    }

    // Natural Language Override mode
    const ov = emptyPreset({
        promptMode: 'override',
        promptText: 'solo acoustic harp in a stone chapel, baroque counterpoint',
        vocalMode: 'instrumental',
    });
    const cov = dir.roll(ov, 1234);
    check(cov.style.startsWith('solo acoustic harp in a stone chapel'), 'override mode uses NL text directly');

    // Variation & Score-Locked Restyle
    const base = dir.roll(p, 999);
    const v = dir.variationOf(base, p);
    check(v.seed !== base.seed && v.genre === base.genre, 'variation keeps genre with fresh seed');

    const abc = 'X:1\nM:4/4\nQ:1/4=108\nK:C\nCDEF|\n';
    eq(parseAbcBpm(abc), 108, 'parseAbcBpm reads Q: header');
    const rs = dir.restyleScoreOf(base, abc, 'velvet-bossa', p);
    eq(rs.worldId, 'velvet-bossa', 'restyle target world');
    eq(rs.abc, abc, 'restyle preserves ABC score');
});

test('24-bit PCM and 32-bit float WAV roundtrip + instrumental submix', () => {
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

test('studio surface interactions, workspace switching, screenshots and eye audit', () => {
    // Select Midnight Cruise preset
    const sel = q('#preset-select');
    sel.value = 'midnight-cruise';
    sel.dispatchEvent(new Event('change'));
    frames(3);
    check(/Midnight Cruise/.test(text('#sr-station-badge')), 'preset switched to Midnight Cruise');

    // Toggle Fine (9) axes drawer open and back closed
    clickOn('#btn-fine-toggle');
    frames(2);
    check(!q('#fine-axes-box').hidden, 'Fine (9) drawer opened');
    check(document.querySelectorAll('#fine-axes-list .fine-row').length === 9, 'all 9 calibrated axes sliders rendered');
    clickOn('#btn-fine-toggle');
    frames(2);

    // Toggle Natural Language drawer open then closed
    clickOn('#btn-nl-toggle');
    frames(2);
    check(!q('#nl-drawer').hidden, 'Natural Language drawer opened');
    clickOn('#btn-nl-toggle');
    frames(2);

    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-songs.png');

    // Switch to Endless Flow
    clickOn('#ws-nav button[data-ws="flow"]');
    frames(3);
    check(!q('[data-ws-pane="flow"]').hidden, 'Endless Flow workspace visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-flow.png');

    // Switch to Ableton Crate
    clickOn('#ws-nav button[data-ws="library"]');
    frames(3);
    check(!q('[data-ws-pane="library"]').hidden, 'Ableton Crate workspace visible');
    if (typeof screenshot === 'function') screenshot('tests/out/shots/yue2-radio-library.png');

    // Return to Radio and run bro.eye.audit()
    clickOn('#ws-nav button[data-ws="songs"]');
    frames(3);
    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const a = bro.eye.audit();
        check(a && a.ok, 'eye audit ok: ' + JSON.stringify(a && a.issues));
    }
});

done();
