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
import { buildAtlasFromModel, buildDualAtlasTagEmbeds, projectEmbedToAtlas } from "/app/lib/genre_atlas.js";
import { emptySurfaceState } from "/app/lib/embed_surface.js";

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
    const t0 = Date.now();
    while (!cond() && Date.now() - t0 < maxMs) {
        if (typeof advanceTime === 'function') advanceTime(16);
        if (typeof wallSleep === 'function') wallSleep(4);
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

test('native tagEmbeds, embedBasis, embedTags & embedCodecs across generate/stream/endless', () => {
    const b = bro.music.embedBasis;
    check(b && b.hidden === 2048 && b.pcs.length === 8 && b.mean.length === 2048 && b.targetRms > 0.1,
        'bro.music.embedBasis exposed (8 PCs, rms=' + (b && b.targetRms) + ')');

    const makeEmbed = (c0, c1) => {
        const H = b.hidden, K = b.defaultSlots, out = new Float32Array(K * H);
        for (let r = 0; r < K; r++) {
            let ss = 0;
            for (let j = 0; j < H; j++) {
                const v = b.mean[j] + (c0 * b.pcs[0][j] + c1 * b.pcs[1][j]) * 0.65 * b.targetRms;
                out[r * H + j] = v;
                ss += v * v;
            }
            const sc = b.targetRms / Math.sqrt(ss);
            for (let j = 0; j < H; j++) out[r * H + j] *= sc;
        }
        return out;
    };

    const lyrics = '[Intro]\n\n[Instrumental]\n\n[Outro]\n';
    const runGen = (opts) => {
        let res = null, err = null;
        yue.generate(Object.assign({}, opts, {
            onDone: (r, i) => { if (i && i.error) err = i.error; else res = r; },
        }));
        check(pumpUntil(() => res !== null || err !== null, 90000), 'generate settled');
        if (err) throw new Error(err);
        return res;
    };

    const eNeg = makeEmbed(-2, 0), ePos = makeEmbed(2, 0);
    const r1 = runGen({ tagEmbeds: eNeg, lyrics, cot: 'off', seed: 901, odeSteps: 8, semanticSampling: { minTokens: 32, maxTokens: 120 } });
    const r2 = runGen({ tagEmbeds: ePos, lyrics, cot: 'off', seed: 901, odeSteps: 8, semanticSampling: { minTokens: 32, maxTokens: 120 } });
    const r3 = runGen({ tagEmbeds: ePos, lyrics, cot: 'full', seed: 901, odeSteps: 8, semanticSampling: { minTokens: 32, maxTokens: 120 } });
    let diff = 0;
    for (let i = 0; i < Math.min(r1.semantic.length, r2.semantic.length); i++) if (r1.semantic[i] !== r2.semantic[i]) diff++;
    check(r1.frames >= 32 && r2.frames >= 32 && diff > 10, 'tagEmbeds moves cot=off generation (' + diff + ' token diffs)');
    check(r3.frames >= 32 && r3.plan && r3.plan.abc.length > 20, 'tagEmbeds drives cot=full ABC plan (' + r3.plan.abc.length + ' chars)');

    const cEmb = yue.embedCodecs(r1.semantic, 12);
    const tEmb = yue.embedTags('warm analog chords', 12);
    eq(cEmb.length, 12 * 2048, 'embedCodecs returned 12 x 2048 floats');
    eq(tEmb.length, 12 * 2048, 'embedTags returned 12 x 2048 floats');

    // Verify tagEmbeds inside Yue2Stream & Yue2Endless
    let sAud = 0, sDone = false;
    const st = yue.stream({
        vae, radio: false, aheadSongs: 1, previewSeconds: 10, previewOdeSteps: 8,
        songs: [{ tagEmbeds: cEmb, lyrics, cot: 'off', seed: 902, odeSteps: 8, tag: 'emb-song' }],
        onAudio: (c) => { sAud = c.sample0 + c.frames; },
        onDone: () => { sDone = true; },
    });
    check(pumpUntil(() => { st.setPlayhead(sAud); return sAud >= 48000; }, 60000), 'Yue2Stream produced audio from tagEmbeds');
    st.stop();
    check(pumpUntil(() => sDone, 15000), 'Yue2Stream stopped');

    let eAud = 0, eDone = false, sampledTokens = null, plannedCount = 0;
    const gAtlas = buildAtlasFromModel(yue, 'genres');
    const iAtlas = buildAtlasFromModel(yue, 'instruments');
    check(gAtlas.liveModel && gAtlas.points.length >= 45 && gAtlas.varExplained[0] > 0.03,
        `live YuE2 genre atlas (${gAtlas.points.length} genres, PC1=${(gAtlas.varExplained[0] * 100).toFixed(1)}%)`);
    check(iAtlas.liveModel && iAtlas.points.length >= 45 && iAtlas.varExplained[0] > 0.03,
        `live YuE2 instrument atlas (${iAtlas.points.length} instruments, PC1=${(iAtlas.varExplained[0] * 100).toFixed(1)}%)`);

    const byIX = iAtlas.points.slice().sort((a, b) => a.coords[0] - b.coords[0]);
    const byIY = iAtlas.points.slice().sort((a, b) => a.coords[1] - b.coords[1]);
    console.log('INST PC1- :', byIX.slice(0, 5).map((p) => p.name).join(', '));
    console.log('INST PC1+ :', byIX.slice(-5).map((p) => p.name).join(', '));
    console.log('INST PC2- :', byIY.slice(0, 5).map((p) => p.name).join(', '));
    console.log('INST PC2+ :', byIY.slice(-5).map((p) => p.name).join(', '));

    if (globalThis.__yue2Radio && globalThis.__yue2Radio.surface) {
        const s = globalThis.__yue2Radio.surface;
        s.refreshAtlases(gAtlas, iAtlas);
        s.snapToGenre('dub techno', false);
        s.snapToGenre('bossa nova', true);
        s.snapToInstrument('Rhodes piano', true);
        s.snapToInstrument('upright bass', true);
        s.snapToInstrument('808 drums', true);
        s.setMapView('instruments');
        frames(3);
        if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-cuda-insts.png');
        s.setMapView('both');
        frames(3);
        if (typeof screenshot === 'function') screenshot('D:/projects/broworkshop/demos/yue2-radio/tests/out/shots/yue2-radio-cuda-both.png');
    }

    const dubPt = gAtlas.points.find((p) => p.name === 'dub techno');
    const bossaPt = gAtlas.points.find((p) => p.name === 'bossa nova');
    const rhodesPt = iAtlas.points.find((p) => p.name === 'Rhodes piano');
    const guitarPt = iAtlas.points.find((p) => p.name === 'distorted guitar');
    const bassPt = iAtlas.points.find((p) => p.name === 'upright bass');

    // Dual-atlas multi-spot fusion: hold Genre fixed (dub techno + bossa nova), swap Instruments!
    const mixA = buildDualAtlasTagEmbeds(gAtlas, iAtlas, emptySurfaceState({
        genreSpots: [
            { id: 'g1', coords: Array.from(dubPt.coords), snapped: 'dub techno', weight: 1 },
            { id: 'g2', coords: Array.from(bossaPt.coords), snapped: 'bossa nova', weight: 0.7 },
        ],
        instSpots: [
            { id: 'i1', coords: Array.from(rhodesPt.coords), snapped: 'Rhodes piano', weight: 1 },
            { id: 'i2', coords: Array.from(bassPt.coords), snapped: 'upright bass', weight: 1 },
        ],
        instBalance: 0.5,
        drift: 0,
    }), Math.random, { noDrift: true });
    const mixB = buildDualAtlasTagEmbeds(gAtlas, iAtlas, emptySurfaceState({
        genreSpots: [
            { id: 'g1', coords: Array.from(dubPt.coords), snapped: 'dub techno', weight: 1 },
            { id: 'g2', coords: Array.from(bossaPt.coords), snapped: 'bossa nova', weight: 0.7 },
        ],
        instSpots: [
            { id: 'i1', coords: Array.from(guitarPt.coords), snapped: 'distorted guitar', weight: 1 },
        ],
        instBalance: 0.5,
        drift: 0,
    }), Math.random, { noDrift: true });

    const gA = runGen({ tagEmbeds: mixA.tagEmbeds, lyrics, cot: 'off', seed: 915, odeSteps: 8, semanticSampling: { minTokens: 32, maxTokens: 90 } });
    const gB = runGen({ tagEmbeds: mixB.tagEmbeds, lyrics, cot: 'off', seed: 915, odeSteps: 8, semanticSampling: { minTokens: 32, maxTokens: 90 } });
    let instDiff = 0;
    for (let i = 0; i < Math.min(gA.semantic.length, gB.semantic.length); i++) if (gA.semantic[i] !== gB.semantic[i]) instDiff++;
    check(instDiff > 10, `swapping Instrument Map spots shifts generation cleanly (${instDiff} token diffs)`);

    // Verify independent Deep + Free layer blending shifts generation without moving Main!
    const cinPt = gAtlas.points.find((p) => p.name === 'cinematic');
    const mixWithDeep = buildDualAtlasTagEmbeds(gAtlas, iAtlas, emptySurfaceState({
        genreSpots: [
            { id: 'g1', coords: Array.from(dubPt.coords), snapped: 'dub techno', weight: 1 },
            { id: 'g2', coords: Array.from(bossaPt.coords), snapped: 'bossa nova', weight: 0.7 },
        ],
        genreDeepSpots: [
            { id: 'gd1', coords: Array.from(cinPt.coords), snapped: 'cinematic', weight: 1.0 },
        ],
        instSpots: [
            { id: 'i1', coords: Array.from(rhodesPt.coords), snapped: 'Rhodes piano', weight: 1 },
            { id: 'i2', coords: Array.from(bassPt.coords), snapped: 'upright bass', weight: 1 },
        ],
        freeSpots: [{ id: 'f1', coords: [1.5, -1.0, 0, 0, 0, 0, 0, 0], snapped: null, weight: 0.8 }],
        instBalance: 0.5,
        drift: 0,
    }), Math.random, { noDrift: true });
    const gC = runGen({ tagEmbeds: mixWithDeep.tagEmbeds, lyrics, cot: 'off', seed: 915, odeSteps: 8, semanticSampling: { minTokens: 32, maxTokens: 90 } });
    let deepDiff = 0;
    for (let i = 0; i < Math.min(gA.semantic.length, gC.semantic.length); i++) if (gA.semantic[i] !== gC.semantic[i]) deepDiff++;
    check(deepDiff > 10, `blending Deep + Free layers onto Main shifts generation cleanly (${deepDiff} token diffs)`);

    const es = yue.endless({
        vae, chunkFrames: 125, memory: 150, changeMemory: 12, lookahead: 25, narLeft: 350,
        odeSteps: 16, emitLeadSeconds: 0.45, decodeLeadSeconds: 1.5, aheadSeconds: 5.0,
        retarget: true, chunkData: true,
        target: { tagEmbeds: mixA.tagEmbeds, tag: mixA.label },
        onAudio: (c) => { eAud = c.sample0 + c.frames; },
        onEvent: (e) => {
            if (e.kind === 'sampled' && e.tokens && e.tokens.length >= 12) sampledTokens = Int32Array.from(e.tokens);
            if (e.kind === 'planned') plannedCount++;
        },
        onDone: () => { eDone = true; },
    });
    check(pumpUntil(() => { es.setPlayhead(eAud); return eAud >= 48000 && sampledTokens !== null; }, 60000),
        '5s-chunk Live Flow produced audio + chunkData tokens from dual-atlas tagEmbeds');
    es.setTarget({ tagEmbeds: mixB.tagEmbeds, tag: mixB.label });
    check(pumpUntil(() => { es.setPlayhead(eAud); return plannedCount >= 1; }, 15000),
        'live setTarget(dual tagEmbeds) emitted planned morph event');
    const livePinEmb = yue.embedCodecs(sampledTokens, 12);
    const liveProj = projectEmbedToAtlas(gAtlas, livePinEmb);
    check(Number.isFinite(liveProj[0]) && Number.isFinite(liveProj[1]),
        `pinned live audio projects cleanly onto map (${liveProj[0].toFixed(2)}, ${liveProj[1].toFixed(2)})`);
    es.stop();
    check(pumpUntil(() => eDone, 15000), 'Yue2Endless stopped');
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
