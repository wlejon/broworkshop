// ML integration test for upgraded bro.music seams + YuE2 Radio:
//   1. YuE2Stream: previewOdeSteps, enqueueNext, skipTo, setLiveEnergy,
//      flushQueue, getAudio, getTake, 24-bit saveSong
//   2. YuE2Endless: keepSeconds, wordless vocalise target, getRecentAudio, 24-bit saveClip
//   3. HTDemucs: studio shifts (shifts: 2, overlap: 0.5) Ableton stem pack export

import { check, eq, frames, test, done } from "/lib/kit/test.js";
import { findWeights } from "/lib/kit/weights.js";
import { readWavFile } from "/app/lib/wav_util.js";
import { separateStemsAsync, exportAbletonStemPack } from "/app/lib/stems.js";
import { endlessVocaliseSheet } from "/app/lib/vocalise.js";

frames(4);

const modelDir = findWeights(['YuE2-3B'], 'qwen.tiktoken');
const vaeDir = findWeights(['brosoundml/weights/yue2-vae'], 'model.safetensors');
const sepDir = findWeights(['brosoundml/weights/htdemucs_ft', 'htdemucs_ft'], 'config.json');

if (!bro.music || bro.music.available === false || !modelDir || !vaeDir) {
    console.log('SKIP: YuE2 weights not present');
    done();
}

const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const tmpDir = path.join(os.tmpdir(), 'yue2-radio-ml-' + Date.now());
fs.mkdirSync(tmpDir, { recursive: true });

const yue = bro.music.loadYuE2(modelDir, { arWeights: 'int8' });
const vae = bro.music.loadVae(vaeDir, { decoderOnly: true });

function pumpUntil(cond, maxMs = 120000) {
    const t0 = performance.now();
    while (!cond() && performance.now() - t0 < maxMs) {
        if (typeof advanceTime === 'function') advanceTime(50);
        frames(1);
    }
    return cond();
}

test('upgraded YuE2Stream: previewOdeSteps, setLiveEnergy, enqueueNext, skipTo, flushQueue, getAudio/Take, 24-bit save', () => {
    const events = [];
    let pushedSamples = 0;
    let streamDone = false;
    const lyrics = '[Intro]\n\n[Instrumental]\n\n[Outro]\n';
    const st = yue.stream({
        vae,
        radio: false,
        aheadSongs: 2,
        previewSeconds: 10,
        previewOdeSteps: 8,
        keepPlayed: 4,
        songs: [
            { style: 'lo-fi, Rhodes piano, warm, instrumental, 85 bpm', lyrics, cot: 'off', seed: 101, odeSteps: 12, tag: 's0' },
            { style: 'synthwave, analog synth, instrumental, 118 bpm', lyrics, cot: 'off', seed: 102, odeSteps: 12, tag: 's1' },
        ],
        onAudio: (c) => { pushedSamples = c.sample0 + c.frames; },
        onEvent: (e) => { events.push(e); },
        onDone: () => { streamDone = true; },
    });

    // Wait for first audio + song #1 built
    const gotFirst = pumpUntil(() => {
        st.setPlayhead(pushedSamples);
        return events.some((e) => e.kind === 'firstAudio' && e.song === 0) && pushedSamples >= 48000;
    }, 90000);
    check(gotFirst, 'song #0 reached firstAudio');

    // Live energy update on playing song
    const clamped = st.setLiveEnergy(-0.4);
    check(Math.abs(clamped - (-0.4)) < 1e-4, 'setLiveEnergy returned clamped value');

    // Priority enqueueNext + per-song calibrated knobs (including newly calibrated groove, valence, electronic)
    st.enqueueNext({
        style: 'indie folk, acoustic guitar, instrumental, 95 bpm',
        lyrics, cot: 'off', seed: 103, odeSteps: 10, tag: 'priority',
        knobs: { texture: 0.5, groove: 0.6, valence: -0.5, electronic: -0.8 },
    });

    // Wait for song #2 (priority) or #1 to be ready and jump via skipTo
    const gotBuilt = pumpUntil(() => {
        st.setPlayhead(pushedSamples);
        return st.stats.songs.some((s) => s.index === 2 && s.ready);
    }, 90000);
    check(gotBuilt, 'enqueueNext priority song #2 built ahead');

    // In-memory getAudio & getTake without disk write
    const audio0 = st.getAudio(0);
    const take0 = st.getTake(0);
    check(audio0 && audio0.frames > 0 && audio0.sampleRate === 48000, 'getAudio(0) returned in-memory audio');
    check(take0 && take0.semantic.length > 0 && take0.latents.length === take0.semantic.length * 64, 'getTake(0) returned take');

    // Save 24-bit WAV
    const wavPath = path.join(tmpDir, 'song0_24bit.wav');
    st.saveSong(0, wavPath, { bits: 24 });
    const savedOk = pumpUntil(() => {
        st.setPlayhead(pushedSamples);
        return events.some((e) => e.kind === 'saved' && e.song === 0);
    }, 60000);
    check(savedOk, '24-bit saveSong emitted saved event');
    const savedWav = readWavFile(wavPath);
    check(savedWav.frames > 48000, '24-bit saved WAV readable: ' + savedWav.frames + ' frames');

    // Jump directly to song #2 and flush remaining queue
    st.skipTo(2);
    const jumped = pumpUntil(() => {
        st.setPlayhead(pushedSamples);
        return events.some((e) => e.kind === 'songStart' && e.song === 2);
    }, 30000);
    check(jumped, 'skipTo(2) switched on air to priority song #2');

    st.flushQueue();
    pumpUntil(() => {
        st.setPlayhead(pushedSamples);
        return events.some((e) => e.kind === 'dropped');
    }, 15000);
    check(events.some((e) => e.kind === 'dropped'), 'flushQueue dropped unplayed songs');

    st.stop();
    check(pumpUntil(() => streamDone, 15000), 'stream stopped cleanly');
});

test('upgraded YuE2Endless: keepSeconds, wordless vocalise target, getRecentAudio & 24-bit saveClip', () => {
    const events = [];
    let pushed = 0, doneFlag = false;
    const st = yue.endless({
        vae,
        keepSeconds: 30,
        chunkFrames: 100,
        memory: 50,
        odeSteps: 8,
        target: {
            style: 'ambient, warm pads, ethereal female vocal, 80 bpm',
            vocalise: endlessVocaliseSheet('ethereal', 7),
            knobs: { groove: -0.6, valence: 0.3, electronic: 0.7 },
            tag: 'ethereal-flow',
        },
        onAudio: (c) => { pushed = c.sample0 + c.frames; },
        onEvent: (e) => { events.push(e); },
        onDone: () => { doneFlag = true; },
    });

    const gotAudio = pumpUntil(() => {
        st.setPlayhead(pushed);
        return pushed >= 48000 * 3;
    }, 90000);
    check(gotAudio, 'endless produced >= 3s audio');

    const recent = st.getRecentAudio(3);
    check(recent && recent.frames >= 48000 * 2, 'getRecentAudio returned rolling audio');

    const clipPath = path.join(tmpDir, 'flow_clip_24bit.wav');
    st.saveClip(3, clipPath, { bits: 24 });
    const clipSaved = pumpUntil(() => {
        st.setPlayhead(pushed);
        return events.some((e) => e.kind === 'saved');
    }, 30000);
    check(clipSaved && fs.existsSync(clipPath), 'endless saveClip wrote 24-bit WAV');
    const back = readWavFile(clipPath);
    check(back.frames >= 48000 * 2, 'endless 24-bit clip readable');

    st.stop();
    check(pumpUntil(() => doneFlag, 15000), 'endless stopped cleanly');
});

if (sepDir) {
    test('HTDemucs high-quality stems (shifts: 2, overlap: 0.5) & Ableton pack export', () => {
        const sep = bro.music.loadSeparator(sepDir);
        const wavPath = path.join(tmpDir, 'flow_clip_24bit.wav');
        const mix = readWavFile(wavPath);
        let result = null, err = null;
        separateStemsAsync(sep, mix, { quality: 'high' })
            .then((r) => { result = r; }, (e) => { err = e; });
        check(pumpUntil(() => result || err, 90000), 'HTDemucs finished');
        check(!err && result && result.drums && result.bass && result.other && result.vocals && result.instrumental,
            'all 4 stems + instrumental submix produced' + (err ? ': ' + err.message : ''));
        const packDir = path.join(tmpDir, 'ableton_pack');
        const exp = exportAbletonStemPack(packDir, { title: 'Flow Test', style: 'ambient, 80 bpm' }, mix, result, { quality: 'high', bits: 24 });
        check(exp.files.includes('01_drums.wav') && exp.files.includes('05_instrumental.wav'), 'Ableton stem WAVs written');
        check(fs.existsSync(path.join(packDir, 'ableton_info.json')), 'ableton_info.json written');
    });
}

fs.rmSync(tmpDir, { recursive: true, force: true });
done();
