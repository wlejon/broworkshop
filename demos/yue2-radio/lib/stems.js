// High-Quality Ableton Stem Engine & Exporter (HTDemucs htdemucs_ft).
//
// Uses bro.music.loadSeparator with Demucs v4 shift-equivariant averaging
// (shifts) and higher segment overlap, then writes studio 24-bit PCM or
// 32-bit float 48 kHz WAVs plus a clean instrumental submix (drums+bass+other)
// and Ableton beat-grid metadata (ableton_info.json + score.abc).

import { writeWavFile, analyzeBeat, parseAbcBpm, parseStyleBpm } from "./wav_util.js";

export const STEM_QUALITY = {
    fast:   { label: 'Fast (0 shifts · 25% overlap)', shifts: 0, overlap: 0.25 },
    high:   { label: 'High / Ableton (2 shifts · 50% overlap)', shifts: 2, overlap: 0.50 },
    studio: { label: 'Studio Max (4 shifts · 50% overlap)', shifts: 4, overlap: 0.50 },
};

export const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'];

/** Build a pure instrumental stem by summing drums + bass + other. */
export function buildInstrumentalStem(stems) {
    const ref = stems.drums || stems.bass || stems.other;
    if (!ref) return null;
    const frames = ref.frames, sr = ref.sampleRate || 48000;
    const out = new Float32Array(frames * 2);
    for (const k of ['drums', 'bass', 'other']) {
        const s = stems[k];
        if (!s) continue;
        const n = Math.min(frames, s.frames);
        for (let i = 0; i < n; i++) {
            out[i] += s.samples[i];
            out[frames + i] += s.samples[s.frames + i];
        }
    }
    return { samples: out, channels: 2, frames, sampleRate: sr };
}

/** Run async HTDemucs separation with quality preset. Returns a Promise<{ stems, handle }>. */
export function separateStemsAsync(sep, audio, opts) {
    const q = STEM_QUALITY[opts && opts.quality] || STEM_QUALITY.high;
    return new Promise((resolve, reject) => {
        try {
            const handle = sep.separate(audio, {
                stems: (opts && opts.stems) || STEM_NAMES,
                shifts: opts && opts.shifts != null ? opts.shifts : q.shifts,
                overlap: opts && opts.overlap != null ? opts.overlap : q.overlap,
                onProgress: (p) => { if (opts && opts.onProgress) opts.onProgress(p); },
                onDone: (res, info) => {
                    if (info && info.error) reject(new Error(info.error));
                    else if (!res || (info && info.cancelled)) reject(new Error('cancelled'));
                    // The instrumental is summed where the pack is written
                    // (exportAbletonStemPack, on the stem writer worker).
                    else resolve(Object.assign({}, res.stems));
                },
            });
            if (opts && opts.onHandle) opts.onHandle(handle);
        } catch (e) {
            reject(e);
        }
    });
}

/**
 * Export an Ableton-ready stem pack into `packDir`:
 *   00_mix.wav, 01_drums.wav, 02_bass.wav, 03_other.wav, 04_vocals.wav,
 *   05_instrumental.wav, score.abc (when present), ableton_info.json
 */
export function exportAbletonStemPack(packDir, meta, mixAudio, stems, opts) {
    const fs = require('node:fs'), path = require('node:path');
    const bits = (opts && opts.bits) || 24;
    if (!stems.instrumental) {
        const inst = buildInstrumentalStem(stems);
        if (inst) stems.instrumental = inst;
    }
    fs.mkdirSync(packDir, { recursive: true });
    const files = [];
    if (mixAudio && mixAudio.frames) {
        const p = path.join(packDir, '00_mix.wav');
        writeWavFile(p, mixAudio, bits);
        files.push('00_mix.wav');
    }
    const order = [
        ['drums', '01_drums.wav'],
        ['bass', '02_bass.wav'],
        ['other', '03_other.wav'],
        ['vocals', '04_vocals.wav'],
        ['instrumental', '05_instrumental.wav'],
    ];
    for (const [k, fname] of order) {
        if (!stems[k] || !stems[k].frames) continue;
        writeWavFile(path.join(packDir, fname), stems[k], bits);
        files.push(fname);
    }
    if (meta && meta.abc) {
        fs.writeFileSync(path.join(packDir, 'score.abc'), meta.abc);
        files.push('score.abc');
    }
    const hintBpm = parseAbcBpm(meta && meta.abc) || parseStyleBpm(meta && meta.style) || (meta && meta.bpm) || 0;
    const beat = analyzeBeat(stems.drums || mixAudio, hintBpm);
    const info = {
        title: (meta && meta.title) || 'YuE2 Track',
        style: (meta && meta.style) || '',
        bpmHint: hintBpm || null,
        beatGrid: beat,
        sampleRate: (mixAudio && mixAudio.sampleRate) || 48000,
        bitDepth: bits === 32 ? '32-bit float' : bits + '-bit PCM',
        quality: (opts && opts.quality) || 'high',
        seed: meta && meta.seed != null ? meta.seed : null,
        knobs: (meta && meta.knobs) || null,
        files,
        exportedAt: new Date().toISOString(),
        abletonNote: beat
            ? 'Set Ableton project tempo to ' + beat.bpm + ' BPM; first beat lands near ' + beat.firstBeatSeconds + ' s.'
            : 'Drop all stem WAVs onto separate Audio tracks starting at bar 1.1.1 (48 kHz, sample-aligned).',
    };
    fs.writeFileSync(path.join(packDir, 'ableton_info.json'), JSON.stringify(info, null, 2));
    return { packDir, files, beat, info };
}
