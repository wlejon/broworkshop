// WAV read/write helpers & beat-grid analysis for Ableton-ready stem packs.
// Supports 16-bit PCM, 24-bit PCM, and 32-bit IEEE float WAVs in planar stereo.

/** Interleave planar L/R Float32Arrays for bro's AudioContext. */
export function interleave(l, r) {
    const n = Math.min(l.length, r.length);
    const out = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { out[2 * i] = l[i]; out[2 * i + 1] = r[i]; }
    return out;
}

/** Write planar stereo audio via bro.music.writeWav (16/24/32-bit float), with fallback. */
export function writeWavFile(filePath, audio, bits = 24) {
    if (typeof bro !== 'undefined' && bro.music && typeof bro.music.writeWav === 'function') {
        bro.music.writeWav(filePath, audio, { bits, sampleRate: audio.sampleRate || 48000 });
        return;
    }
    const fs = require('node:fs');
    const frames = audio.frames;
    const ch = audio.channels || 2;
    const sr = audio.sampleRate || 48000;
    const bps = bits === 32 ? 4 : bits === 24 ? 3 : 2;
    const dataLen = frames * ch * bps;
    const buf = new ArrayBuffer(44 + dataLen);
    const dv = new DataView(buf);
    const str = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + dataLen, true); str(8, 'WAVE');
    str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, bits === 32 ? 3 : 1, true);
    dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * ch * bps, true); dv.setUint16(32, ch * bps, true); dv.setUint16(34, bits, true);
    str(36, 'data'); dv.setUint32(40, dataLen, true);
    let o = 44;
    for (let i = 0; i < frames; i++) {
        for (let c = 0; c < ch; c++) {
            const v = audio.samples[c * frames + i];
            if (bits === 32) { dv.setFloat32(o, v, true); o += 4; }
            else if (bits === 24) {
                const s = Math.max(-8388608, Math.min(8388607, Math.round(Math.max(-1, Math.min(1, v)) * 8388607)));
                dv.setUint8(o++, s & 0xff); dv.setUint8(o++, (s >> 8) & 0xff); dv.setUint8(o++, (s >> 16) & 0xff);
            } else {
                const s = Math.max(-32768, Math.min(32767, Math.round(Math.max(-1, Math.min(1, v)) * 32767)));
                dv.setInt16(o, s, true); o += 2;
            }
        }
    }
    fs.writeFileSync(filePath, new Uint8Array(buf));
}

/** Read a 16-bit, 24-bit PCM, or 32-bit float WAV into planar stereo { samples, channels: 2, frames, sampleRate }. */
export function readWavFile(filePath) {
    const fs = require('node:fs');
    const raw = fs.readFileSync(filePath);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const tag = (off) => String.fromCharCode(dv.getUint8(off), dv.getUint8(off + 1), dv.getUint8(off + 2), dv.getUint8(off + 3));
    if (raw.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file');
    let fmt = 1, ch = 2, sr = 48000, bits = 16, dataOff = -1, dataLen = 0;
    for (let p = 12; p + 8 <= raw.byteLength;) {
        const id = tag(p), len = dv.getUint32(p + 4, true);
        if (id === 'fmt ') {
            fmt = dv.getUint16(p + 8, true);
            ch = dv.getUint16(p + 10, true);
            sr = dv.getUint32(p + 12, true);
            bits = dv.getUint16(p + 22, true);
        } else if (id === 'data') {
            dataOff = p + 8; dataLen = Math.min(len, raw.byteLength - dataOff);
            break;
        }
        p += 8 + len + (len & 1);
    }
    if (dataOff < 0 || ch < 1) throw new Error('WAV missing data chunk');
    const bps = bits / 8;
    if (bps <= 0) throw new Error('unsupported WAV bit depth: ' + bits);
    const frameBytes = ch * bps;
    const frames = frameBytes > 0 ? Math.floor(dataLen / frameBytes) : 0;
    const samples = new Float32Array(frames * 2);
    // Stereo 24-bit (what this app writes) decodes straight from the bytes.
    if (fmt === 1 && bits === 24 && ch === 2) {
        const u8 = new Uint8Array(raw.buffer, raw.byteOffset + dataOff, frames * 6);
        const k = 1 / 8388608;
        for (let i = 0, o = 0; i < frames; i++, o += 6) {
            samples[i] = (((u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16)) << 8) >> 8) * k;
            samples[frames + i] = (((u8[o + 3] | (u8[o + 4] << 8) | (u8[o + 5] << 16)) << 8) >> 8) * k;
        }
        return { samples, channels: 2, frames, sampleRate: sr };
    }
    let o = dataOff;
    for (let i = 0; i < frames; i++) {
        let l = 0, r = 0;
        for (let c = 0; c < ch; c++) {
            let v = 0;
            if (fmt === 3 && bits === 32) { v = dv.getFloat32(o, true); o += 4; }
            else if (fmt === 1 && bits === 24) {
                const b0 = dv.getUint8(o) & 0xff, b1 = dv.getUint8(o + 1) & 0xff, b2 = dv.getUint8(o + 2) & 0xff;
                let s = b0 | (b1 << 8) | (b2 << 16);
                if (s & 0x800000) s |= 0xff000000;
                v = s / 8388608; o += 3;
            } else if (fmt === 1 && bits === 16) {
                v = dv.getInt16(o, true) / 32768; o += 2;
            } else {
                throw new Error('unsupported WAV format ' + fmt + ' / ' + bits + '-bit');
            }
            if (c === 0) l = v;
            if (c === 1) r = v;
        }
        if (ch === 1) r = l;
        samples[i] = l;
        samples[frames + i] = r;
    }
    return { samples, channels: 2, frames, sampleRate: sr };
}

/** Parse BPM from an ABC score's Q: header (e.g. "Q:1/4=92" or "Q:120"), or 0. */
export function parseAbcBpm(abc) {
    if (!abc) return 0;
    const m = /^Q:\s*(?:(\d+)\s*\/\s*(\d+)\s*=\s*)?(\d+(?:\.\d+)?)/m.exec(abc);
    if (!m) return 0;
    const val = parseFloat(m[3]);
    if (!Number.isFinite(val) || val <= 0) return 0;
    if (m[1] && m[2]) {
        const den = parseInt(m[2], 10);
        const unit = den > 0 ? parseInt(m[1], 10) / den : 0;
        if (unit > 0) return Math.round(val * (unit / 0.25) * 10) / 10;
    }
    return Math.round(val * 10) / 10;
}

/** Parse BPM from a style string ("... 118 bpm ..."), or 0. */
export function parseStyleBpm(style) {
    const m = /(\d{2,3})\s*bpm/i.exec(String(style || ''));
    return m ? parseInt(m[1], 10) : 0;
}

/** Fit beat grid using bro.music.beat() for Ableton Live warp-marker alignment. */
export function analyzeBeat(audio, hintBpm) {
    if (!audio || !audio.frames || audio.sampleRate !== 48000) return null;
    if (typeof bro === 'undefined' || !bro.music || typeof bro.music.beat !== 'function') return null;
    const candidates = hintBpm > 40 && hintBpm < 220
        ? [hintBpm]
        : [75, 85, 95, 105, 115, 122, 130, 140];
    // The grid is fitted on the first 90 s: a fixed-tempo song's period and
    // first beat are all there, and each candidate costs time per second.
    const maxFrames = 90 * 48000;
    let clip = audio;
    if (audio.frames > maxFrames) {
        const samples = new Float32Array(maxFrames * 2);
        samples.set(audio.samples.subarray(0, maxFrames), 0);
        samples.set(audio.samples.subarray(audio.frames, audio.frames + maxFrames), maxFrames);
        clip = { samples, channels: 2, frames: maxFrames, sampleRate: 48000 };
    }
    let best = null;
    for (const bpm of candidates) {
        try {
            const fit = bro.music.beat(clip, { bpm, searchPeriod: true });
            if (!best || fit.contrast > best.contrast) best = fit;
        } catch (e) { /* skip */ }
    }
    if (!best || !(best.period > 0)) return null;
    return {
        bpm: Math.round((60 / best.period) * 100) / 100,
        periodSeconds: best.period,
        firstBeatSeconds: Math.max(0, Math.round((best.firstBeat + 0.04) * 10000) / 10000),
        contrast: Math.round(best.contrast * 100) / 100,
        beats: best.beats,
    };
}
