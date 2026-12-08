// Song file work off the page thread. Reading a full song, writing a stem
// pack (six 24-bit WAVs) and fitting its beat grid take seconds; on the page
// thread they stalled the radio's audio past its lead. The page sends audio
// in and takes it back as transferred buffers.
import { serveWorker, emit } from "/lib/kit/worker-rpc.js";
import { readWavFile, analyzeBeat } from "./wav_util.js";
import { exportAbletonStemPack } from "./stems.js";

const STEM_FILES = [['drums', '01_drums.wav'], ['bass', '02_bass.wav'], ['other', '03_other.wav'], ['vocals', '04_vocals.wav']];

function buffersOf(stems) {
    const out = [];
    for (const k of Object.keys(stems || {})) if (stems[k] && stems[k].samples) out.push(stems[k].samples.buffer);
    return out;
}

serveWorker({
    /** A Crate track: its mix, any stems on disk, and its beat grid unless known. */
    loadTrack(msg) {
        const fs = require('node:fs'), path = require('node:path');
        const audio = readWavFile(msg.wavPath);
        let stems = null;
        if (msg.stemDir) {
            const map = {};
            for (const [k, f] of STEM_FILES) {
                const p = path.join(msg.stemDir, f);
                if (fs.existsSync(p)) { try { map[k] = readWavFile(p); } catch (e) { /* skip */ } }
            }
            if (Object.keys(map).length) stems = map;
        }
        // The beat grid follows as a 'beat' event: the track plays without it.
        if (msg.needBeat) {
            const n = Math.min(audio.frames, 90 * 48000);
            const samples = new Float32Array(n * 2);
            samples.set(audio.samples.subarray(0, n), 0);
            samples.set(audio.samples.subarray(audio.frames, audio.frames + n), n);
            const clip = { samples, channels: 2, frames: n, sampleRate: audio.sampleRate };
            setTimeout(() => emit('beat', { wavPath: msg.wavPath, beat: analyzeBeat(clip, msg.hintBpm || 0) }), 0);
        }
        return { type: 'track', audio, stems, transfer: [audio.samples.buffer, ...buffersOf(stems)] };
    },
    readMix(msg) {
        const mix = readWavFile(msg.path);
        return { type: 'mix', mix, transfer: [mix.samples.buffer] };
    },
    /** Write the Ableton stem pack; the audio comes back for the player. */
    exportPack(msg) {
        const mix = msg.mixPath ? readWavFile(msg.mixPath) : null;
        const res = exportAbletonStemPack(msg.packDir, msg.meta, mix, msg.stems, msg.opts);
        return { type: 'pack', files: res.files, beat: res.beat, stems: msg.stems, transfer: buffersOf(msg.stems) };
    },
});
