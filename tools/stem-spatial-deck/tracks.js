// tracks.js — Instant zero-download 4-stem stereo synthesizer + DSP helpers.
// Synthesizes 3 distinct 4-bar stereo grooves (<80 ms each at 44.1 kHz) giving
// both the summed Master Mix and 4 clean ground-truth stereo stems:
// drums, bass, other, vocals.

export const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'];

export const STEM_META = {
    drums:  { label: 'Drums',  color: '#ff6b6b', glow: 'rgba(255, 107, 107, 0.38)', short: 'DRM' },
    bass:   { label: 'Bass',   color: '#f7b955', glow: 'rgba(247, 185, 85, 0.38)',  short: 'BAS' },
    other:  { label: 'Other',  color: '#4fd1ff', glow: 'rgba(79, 209, 255, 0.38)',  short: 'OTH' },
    vocals: { label: 'Vocals', color: '#b68cff', glow: 'rgba(182, 140, 255, 0.38)', short: 'VOX' },
};

export const TRACK_LIST = [
    {
        id: 'neon-breakbeat',
        name: 'Neon Breakbeat',
        bpm: 124,
        key: 'C minor',
        desc: 'Punchy breakbeat drums, rolling sub-bass, detuned synth stabs, formant vocal lead',
    },
    {
        id: 'crystal-ambient',
        name: 'Crystal Ambient',
        bpm: 96,
        key: 'D maj9',
        desc: 'Brushed percussion, warm sine bass swell, shimmering bell arpeggio, airy choir pad',
    },
    {
        id: 'acid-groove',
        name: 'Acid Groove',
        bpm: 130,
        key: 'F minor',
        desc: 'Four-on-the-floor drums, resonant 303 bassline, metallic FM chords, chopped vocal hook',
    },
];

export const SAMPLE_RATE = 44100;
const TWO_PI = Math.PI * 2;

function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

// Fast deterministic PRNG for crisp reproducible percussion transients
function makePrng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return (s / 4294967296) * 2 - 1;
    };
}

/** Convert planar stereo Float32Array (L..., R...) to interleaved (L0, R0, ...). */
export function planarToInterleaved(planar, frames) {
    const out = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) {
        out[i * 2] = planar[i];
        out[i * 2 + 1] = planar[frames + i];
    }
    return out;
}

/** Convert interleaved stereo Float32Array to planar stereo. */
export function interleavedToPlanar(interleaved, frames) {
    const out = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) {
        out[i] = interleaved[i * 2];
        out[frames + i] = interleaved[i * 2 + 1];
    }
    return out;
}

/** Compute compact min/max + RMS bins for fast canvas waveform rendering. */
export function computeWaveBins(planar, frames, numBins = 160) {
    const safeBins = Math.max(1, numBins | 0);
    const mins = new Float32Array(safeBins);
    const maxs = new Float32Array(safeBins);
    const rms = new Float32Array(safeBins);
    const step = frames / safeBins;
    for (let b = 0; b < safeBins; b++) {
        const s0 = Math.floor(b * step);
        const s1 = Math.min(frames, Math.max(s0 + 1, Math.floor((b + 1) * step)));
        let mn = 0, mx = 0, sq = 0;
        const stride = Math.max(1, Math.floor((s1 - s0) / 48));
        let cnt = 0;
        for (let i = s0; i < s1; i += stride) {
            const v = 0.5 * (planar[i] + planar[frames + i]);
            if (v < mn) mn = v;
            if (v > mx) mx = v;
            sq += v * v;
            cnt++;
        }
        mins[b] = mn;
        maxs[b] = mx;
        rms[b] = cnt > 0 ? Math.sqrt(sq / cnt) : 0;
    }
    return { mins, maxs, rms, numBins: safeBins };
}

/** Signal-to-Distortion Ratio (dB) between estimated and reference planar stereo stems. */
export function computeSdrDb(estPlanar, refPlanar) {
    const n = Math.min(estPlanar.length, refPlanar.length);
    if (n === 0) return 0;
    let sig = 0;
    let err = 0;
    for (let i = 0; i < n; i++) {
        const r = refPlanar[i];
        const d = estPlanar[i] - r;
        sig += r * r;
        err += d * d;
    }
    if (sig < 1e-12) return 0;
    if (err < 1e-12) return 60;
    const ratio = sig / err;
    return ratio > 0 ? 10 * Math.log10(ratio) : 0;
}

/** Linear-resample planar stereo audio to a target frame count. */
export function resamplePlanar(planar, srcFrames, dstFrames) {
    if (srcFrames === dstFrames || dstFrames <= 0 || srcFrames <= 1) return planar;
    const out = new Float32Array(dstFrames * 2);
    const ratio = srcFrames / dstFrames;
    for (let i = 0; i < dstFrames; i++) {
        const p = i * ratio;
        const idx = Math.min(srcFrames - 2, p | 0);
        const f = p - idx;
        out[i] = planar[idx] * (1 - f) + planar[idx + 1] * f;
        out[dstFrames + i] = planar[srcFrames + idx] * (1 - f) + planar[srcFrames + idx + 1] * f;
    }
    return out;
}

// ── Track synthesis engines ─────────────────────────────────────────────────

function addKick(L, R, start, durSamples, f0, f1, amp, pan) {
    const end = Math.min(L.length, start + durSamples);
    const gL = amp * Math.cos((pan + 1) * Math.PI * 0.25);
    const gR = amp * Math.sin((pan + 1) * Math.PI * 0.25);
    let phase = 0;
    for (let i = start; i < end; i++) {
        const t = (i - start) / SAMPLE_RATE;
        const env = Math.exp(-t * 11.5);
        const freq = f1 + (f0 - f1) * Math.exp(-t * 36);
        phase += TWO_PI * freq / SAMPLE_RATE;
        const click = t < 0.004 ? Math.sin(TWO_PI * 1400 * t) * (1 - t / 0.004) * 0.35 : 0;
        const v = Math.tanh((Math.sin(phase) * env + click) * 1.35);
        L[i] += v * gL;
        R[i] += v * gR;
    }
}

function addSnare(L, R, start, durSamples, amp, pan, rand, tonalHz = 195) {
    const end = Math.min(L.length, start + durSamples);
    const gL = amp * Math.cos((pan + 1) * Math.PI * 0.25);
    const gR = amp * Math.sin((pan + 1) * Math.PI * 0.25);
    let hp = 0;
    let prev = 0;
    for (let i = start; i < end; i++) {
        const t = (i - start) / SAMPLE_RATE;
        const n = rand();
        hp = 0.72 * (hp + n - prev);
        prev = n;
        const noise = hp * Math.exp(-t * 17);
        const body = Math.sin(TWO_PI * tonalHz * t) * Math.exp(-t * 28) * 0.45;
        const v = (noise * 0.75 + body);
        L[i] += v * gL;
        R[i] += v * gR;
    }
}

function addHat(L, R, start, durSamples, amp, pan, rand, decay = 48) {
    const end = Math.min(L.length, start + durSamples);
    const gL = amp * Math.cos((pan + 1) * Math.PI * 0.25);
    const gR = amp * Math.sin((pan + 1) * Math.PI * 0.25);
    let hp1 = 0, hp2 = 0, p1 = 0;
    for (let i = start; i < end; i++) {
        const t = (i - start) / SAMPLE_RATE;
        const n = rand();
        hp1 = 0.82 * (hp1 + n - p1);
        p1 = n;
        hp2 = 0.82 * (hp2 + hp1);
        const v = (n - hp2 * 0.35) * Math.exp(-t * decay);
        L[i] += v * gL;
        R[i] += v * gR;
    }
}

function addFormantNote(L, R, start, durSamples, hz, f1, f2, amp, pan, vibRate = 5.2, vibDepth = 0.008) {
    const end = Math.min(L.length, start + durSamples);
    const gL = amp * Math.cos((pan + 1) * Math.PI * 0.25);
    const gR = amp * Math.sin((pan + 1) * Math.PI * 0.25);
    const dur = durSamples / SAMPLE_RATE;
    let ph0 = 0, ph1 = 0, ph2 = 0;
    for (let i = start; i < end; i++) {
        const t = (i - start) / SAMPLE_RATE;
        const att = Math.min(1, t / 0.035);
        const rel = Math.min(1, Math.max(0, (dur - t) / 0.075));
        const env = att * rel;
        const vib = 1 + Math.sin(TWO_PI * vibRate * t) * vibDepth;
        const f = hz * vib;
        ph0 += TWO_PI * f / SAMPLE_RATE;
        ph1 += TWO_PI * f1 / SAMPLE_RATE;
        ph2 += TWO_PI * f2 / SAMPLE_RATE;
        // Glottal-like carrier modulated by two vocal formants
        const mod = 0.55 + 0.45 * Math.sin(ph0);
        const form = Math.sin(ph1) * 0.62 + Math.sin(ph2) * 0.38;
        const v = (0.42 * Math.sin(ph0) + 0.58 * form * mod) * env;
        L[i] += v * gL;
        R[i] += v * gR;
    }
}

function synthNeonBreakbeat() {
    const bpm = 124;
    const stepSec = 60 / bpm / 4; // 16th note
    const totalSteps = 64;        // 4 bars
    const frames = Math.round(totalSteps * stepSec * SAMPLE_RATE);
    const rand = makePrng(0x9E0B1A7);

    const stems = {};
    for (const s of STEM_NAMES) stems[s] = new Float32Array(frames * 2);

    const dL = stems.drums.subarray(0, frames), dR = stems.drums.subarray(frames);
    const bL = stems.bass.subarray(0, frames),  bR = stems.bass.subarray(frames);
    const oL = stems.other.subarray(0, frames), oR = stems.other.subarray(frames);
    const vL = stems.vocals.subarray(0, frames), vR = stems.vocals.subarray(frames);

    // 1. Drums: syncopated breakbeat
    const kickPat  = [1,0,0,0, 0,0,1,0, 0,0,1,0, 0,0,0,0];
    const snarePat = [0,0,0,0, 1,0,0,1, 0,0,0,0, 1,0,0,0];
    for (let st = 0; st < totalSteps; st++) {
        const pos = Math.floor(st * stepSec * SAMPLE_RATE);
        const p = st % 16;
        if (kickPat[p]) addKick(dL, dR, pos, 14000, 145, 44, 0.72, 0.0);
        if (snarePat[p]) addSnare(dL, dR, pos, 9500, p === 7 ? 0.28 : 0.54, p === 7 ? -0.18 : 0.06, rand, 210);
        const hatAmp = (st % 2 === 0) ? 0.20 : 0.12;
        const hatDecay = (p === 14) ? 14 : 52;
        addHat(dL, dR, pos, p === 14 ? 7000 : 2800, hatAmp, (st % 4 < 2) ? -0.25 : 0.25, rand, hatDecay);
    }

    // 2. Bass: C minor sub + punchy octave pattern
    const bassNotes = [36,0,36,0, 39,0,36,43, 41,0,41,0, 43,0,39,34];
    for (let st = 0; st < totalSteps; st++) {
        const note = bassNotes[st % 16];
        if (!note) continue;
        const pos = Math.floor(st * stepSec * SAMPLE_RATE);
        const dur = Math.floor(stepSec * 1.75 * SAMPLE_RATE);
        const end = Math.min(frames, pos + dur);
        const hz = midiToHz(note);
        let ph = 0;
        for (let i = pos; i < end; i++) {
            const t = (i - pos) / SAMPLE_RATE;
            const env = Math.min(1, t / 0.008) * Math.exp(-t * 5.2);
            ph += TWO_PI * hz / SAMPLE_RATE;
            const v = Math.tanh((Math.sin(ph) * 0.8 + Math.sin(ph * 2) * 0.35 + Math.sin(ph * 3) * 0.12) * 1.2) * env * 0.55;
            bL[i] += v;
            bR[i] += v;
        }
    }

    // 3. Other: detuned synth chord stabs
    const chords = [
        [60, 63, 67, 70], // Cm7
        [56, 60, 63, 67], // Abmaj7
        [58, 62, 65, 68], // Bb7
        [55, 58, 62, 67], // Gm7
    ];
    const stabSteps = [0, 3, 6, 10, 12];
    for (let bar = 0; bar < 4; bar++) {
        const ch = chords[bar];
        for (const s of stabSteps) {
            const pos = Math.floor((bar * 16 + s) * stepSec * SAMPLE_RATE);
            const dur = Math.floor(stepSec * 2.4 * SAMPLE_RATE);
            const end = Math.min(frames, pos + dur);
            const chDenom = Math.max(1, ch.length - 1);
            for (let n = 0; n < ch.length; n++) {
                const hz = midiToHz(ch[n]);
                const pan = -0.45 + (n / chDenom) * 0.9;
                const gL = Math.cos((pan + 1) * Math.PI * 0.25) * 0.14;
                const gR = Math.sin((pan + 1) * Math.PI * 0.25) * 0.14;
                let pA = 0, pB = 0;
                for (let i = pos; i < end; i++) {
                    const t = (i - pos) / SAMPLE_RATE;
                    const env = Math.min(1, t / 0.012) * Math.exp(-t * 5.6);
                    pA += TWO_PI * hz / SAMPLE_RATE;
                    pB += TWO_PI * (hz * 1.0055) / SAMPLE_RATE;
                    // Band-limited bright synth wave
                    const w = (Math.sin(pA) + 0.5 * Math.sin(pA * 2) + 0.25 * Math.sin(pA * 3) + Math.sin(pB) * 0.7) * 0.45 * env;
                    oL[i] += w * gL;
                    oR[i] += w * gR;
                }
            }
        }
    }

    // 4. Vocals: expressive formant vocal lead
    const voxPhrase = [
        { s: 0,  len: 5, m: 72, f1: 730, f2: 1120 },
        { s: 6,  len: 4, m: 75, f1: 520, f2: 1840 },
        { s: 10, len: 5, m: 74, f1: 600, f2: 1450 },
        { s: 16, len: 6, m: 72, f1: 420, f2: 2150 },
        { s: 24, len: 5, m: 70, f1: 660, f2: 1200 },
        { s: 32, len: 6, m: 75, f1: 720, f2: 1180 },
        { s: 40, len: 4, m: 77, f1: 500, f2: 1920 },
        { s: 46, len: 6, m: 75, f1: 580, f2: 1650 },
        { s: 54, len: 8, m: 72, f1: 460, f2: 1320 },
    ];
    for (const vn of voxPhrase) {
        const pos = Math.floor(vn.s * stepSec * SAMPLE_RATE);
        const dur = Math.floor(vn.len * stepSec * SAMPLE_RATE);
        addFormantNote(vL, vR, pos, dur, midiToHz(vn.m), vn.f1, vn.f2, 0.44, 0.08, 5.5, 0.009);
    }

    return buildTrackBundle('neon-breakbeat', bpm, frames, stems);
}

function synthCrystalAmbient() {
    const bpm = 96;
    const stepSec = 60 / bpm / 4;
    const totalSteps = 64;
    const frames = Math.round(totalSteps * stepSec * SAMPLE_RATE);
    const rand = makePrng(0xC8157A1);

    const stems = {};
    for (const s of STEM_NAMES) stems[s] = new Float32Array(frames * 2);

    const dL = stems.drums.subarray(0, frames), dR = stems.drums.subarray(frames);
    const bL = stems.bass.subarray(0, frames),  bR = stems.bass.subarray(frames);
    const oL = stems.other.subarray(0, frames), oR = stems.other.subarray(frames);
    const vL = stems.vocals.subarray(0, frames), vR = stems.vocals.subarray(frames);

    // 1. Drums: brushed shaker + soft heartbeat pulse
    for (let st = 0; st < totalSteps; st++) {
        const pos = Math.floor(st * stepSec * SAMPLE_RATE);
        const p = st % 16;
        if (p === 0 || p === 10) addKick(dL, dR, pos, 16000, 96, 46, 0.44, 0.0);
        if (p === 4 || p === 12) addSnare(dL, dR, pos, 7500, 0.16, p === 4 ? -0.22 : 0.22, rand, 320);
        addHat(dL, dR, pos, 3600, (st % 2 === 0) ? 0.13 : 0.07, Math.sin(st * 0.5) * 0.45, rand, 28);
    }

    // 2. Bass: warm sustained sine bass (D - A - B - G)
    const bassRoots = [38, 45, 47, 43];
    for (let bar = 0; bar < 4; bar++) {
        const pos = Math.floor(bar * 16 * stepSec * SAMPLE_RATE);
        const dur = Math.floor(16 * stepSec * SAMPLE_RATE);
        const end = Math.min(frames, pos + dur);
        const hz = midiToHz(bassRoots[bar]);
        let ph = 0;
        for (let i = pos; i < end; i++) {
            const t = (i - pos) / SAMPLE_RATE;
            const env = Math.min(1, t / 0.22) * Math.min(1, (dur / SAMPLE_RATE - t) / 0.22);
            ph += TWO_PI * hz / SAMPLE_RATE;
            const v = (Math.sin(ph) * 0.82 + Math.sin(ph * 2) * 0.18) * env * 0.52;
            bL[i] += v;
            bR[i] += v;
        }
    }

    // 3. Other: crystalline bell 16th-note arpeggio
    const arpScale = [62, 66, 69, 73, 76, 78, 73, 69, 64, 69, 73, 76, 81, 78, 73, 69];
    for (let st = 0; st < totalSteps; st++) {
        const note = arpScale[st % 16] + (st >= 32 && st < 48 ? 2 : 0);
        const pos = Math.floor(st * stepSec * SAMPLE_RATE);
        const dur = Math.floor(stepSec * 4.2 * SAMPLE_RATE);
        const end = Math.min(frames, pos + dur);
        const hz = midiToHz(note);
        const pan = Math.sin(st * 0.65) * 0.65;
        const gL = Math.cos((pan + 1) * Math.PI * 0.25) * 0.22;
        const gR = Math.sin((pan + 1) * Math.PI * 0.25) * 0.22;
        let ph = 0, phM = 0;
        for (let i = pos; i < end; i++) {
            const t = (i - pos) / SAMPLE_RATE;
            const env = Math.min(1, t / 0.006) * Math.exp(-t * 4.4);
            ph += TWO_PI * hz / SAMPLE_RATE;
            phM += TWO_PI * (hz * 2.0) / SAMPLE_RATE;
            const v = Math.sin(ph + Math.sin(phM) * 0.55 * env) * env;
            oL[i] += v * gL;
            oR[i] += v * gR;
        }
    }

    // 4. Vocals: airy multi-voice choir pad
    const choirChords = [
        [62, 66, 69],
        [64, 69, 73],
        [66, 71, 74],
        [67, 71, 74],
    ];
    for (let bar = 0; bar < 4; bar++) {
        const ch = choirChords[bar];
        const pos = Math.floor(bar * 16 * stepSec * SAMPLE_RATE);
        const dur = Math.floor(15.6 * stepSec * SAMPLE_RATE);
        for (let k = 0; k < ch.length; k++) {
            addFormantNote(
                vL, vR, pos, dur,
                midiToHz(ch[k]),
                480 + k * 90,
                1350 + k * 210,
                0.22,
                (k - 1) * 0.45,
                4.2 + k * 0.4,
                0.006
            );
        }
    }

    return buildTrackBundle('crystal-ambient', bpm, frames, stems);
}

function synthAcidGroove() {
    const bpm = 130;
    const stepSec = 60 / bpm / 4;
    const totalSteps = 64;
    const frames = Math.round(totalSteps * stepSec * SAMPLE_RATE);
    const rand = makePrng(0xAC1D303);

    const stems = {};
    for (const s of STEM_NAMES) stems[s] = new Float32Array(frames * 2);

    const dL = stems.drums.subarray(0, frames), dR = stems.drums.subarray(frames);
    const bL = stems.bass.subarray(0, frames),  bR = stems.bass.subarray(frames);
    const oL = stems.other.subarray(0, frames), oR = stems.other.subarray(frames);
    const vL = stems.vocals.subarray(0, frames), vR = stems.vocals.subarray(frames);

    // 1. Drums: four-on-the-floor kick, clap on 2 & 4, offbeat open hat
    for (let st = 0; st < totalSteps; st++) {
        const pos = Math.floor(st * stepSec * SAMPLE_RATE);
        const p = st % 16;
        if (p % 4 === 0) addKick(dL, dR, pos, 13000, 165, 48, 0.74, 0.0);
        if (p === 4 || p === 12) addSnare(dL, dR, pos, 8200, 0.48, 0.0, rand, 260);
        if (p % 4 === 2) addHat(dL, dR, pos, 6200, 0.24, 0.22, rand, 18);
        else addHat(dL, dR, pos, 2200, 0.11, -0.22, rand, 58);
    }

    // 2. Bass: resonant 303-style filtered sawtooth bassline in F minor
    const acidNotes = [41,41,53,41, 44,41,48,41, 41,53,46,41, 48,51,44,41];
    const accents   = [1, 0, 1, 0,  0, 0, 1, 0,  1, 1, 0, 0,  1, 0, 1, 0];
    let lp = 0, bp = 0;
    for (let st = 0; st < totalSteps; st++) {
        const pos = Math.floor(st * stepSec * SAMPLE_RATE);
        const dur = Math.floor(stepSec * 0.96 * SAMPLE_RATE);
        const end = Math.min(frames, pos + dur);
        const hz = midiToHz(acidNotes[st % 16]);
        const acc = accents[st % 16];
        const barSweep = 0.5 + 0.5 * Math.sin((st / totalSteps) * TWO_PI);
        let ph = 0;
        for (let i = pos; i < end; i++) {
            const t = (i - pos) / SAMPLE_RATE;
            const env = Math.exp(-t * (acc ? 11 : 16));
            ph += hz / SAMPLE_RATE;
            if (ph >= 1) ph -= 1;
            const saw = ph * 2 - 1;
            // State-variable resonant lowpass
            const cutHz = 220 + (acc ? 2400 : 1200) * env + barSweep * 700;
            const f = Math.min(0.65, TWO_PI * cutHz / SAMPLE_RATE);
            const q = acc ? 0.26 : 0.42;
            const hp = saw - lp - q * bp;
            bp += f * hp;
            lp += f * bp;
            const v = Math.tanh(lp * (acc ? 1.85 : 1.35)) * Math.min(1, t / 0.004) * 0.48;
            bL[i] += v;
            bR[i] += v;
        }
    }

    // 3. Other: metallic FM chord hits
    const fmSteps = [0, 6, 12, 18, 24, 30, 38, 44, 52, 58];
    const fmRoots = [65, 68, 72];
    for (let k = 0; k < fmSteps.length; k++) {
        const pos = Math.floor(fmSteps[k] * stepSec * SAMPLE_RATE);
        const dur = Math.floor(stepSec * 3.0 * SAMPLE_RATE);
        const end = Math.min(frames, pos + dur);
        const shift = (k % 2 === 1) ? 3 : 0;
        for (let n = 0; n < fmRoots.length; n++) {
            const hz = midiToHz(fmRoots[n] + shift);
            const pan = (n - 1) * 0.55;
            const gL = Math.cos((pan + 1) * Math.PI * 0.25) * 0.16;
            const gR = Math.sin((pan + 1) * Math.PI * 0.25) * 0.16;
            let pc = 0, pm = 0;
            for (let i = pos; i < end; i++) {
                const t = (i - pos) / SAMPLE_RATE;
                const env = Math.min(1, t / 0.005) * Math.exp(-t * 7.2);
                pc += TWO_PI * hz / SAMPLE_RATE;
                pm += TWO_PI * (hz * 3.5) / SAMPLE_RATE;
                const v = Math.sin(pc + Math.sin(pm) * 1.4 * env) * env;
                oL[i] += v * gL;
                oR[i] += v * gR;
            }
        }
    }

    // 4. Vocals: rhythmic chopped vocal hook
    const chops = [
        { s: 2,  len: 3, m: 77, f1: 750, f2: 1200, pan: -0.25 },
        { s: 8,  len: 2, m: 80, f1: 520, f2: 1900, pan:  0.25 },
        { s: 14, len: 2, m: 77, f1: 680, f2: 1450, pan: -0.15 },
        { s: 18, len: 3, m: 75, f1: 450, f2: 2050, pan:  0.20 },
        { s: 26, len: 4, m: 77, f1: 730, f2: 1180, pan:  0.00 },
        { s: 34, len: 3, m: 80, f1: 550, f2: 1850, pan: -0.25 },
        { s: 42, len: 3, m: 82, f1: 470, f2: 2150, pan:  0.25 },
        { s: 50, len: 4, m: 77, f1: 650, f2: 1500, pan: -0.10 },
        { s: 58, len: 4, m: 75, f1: 720, f2: 1220, pan:  0.10 },
    ];
    for (const c of chops) {
        addFormantNote(
            vL, vR,
            Math.floor(c.s * stepSec * SAMPLE_RATE),
            Math.floor(c.len * stepSec * SAMPLE_RATE),
            midiToHz(c.m), c.f1, c.f2, 0.44, c.pan, 6.2, 0.007
        );
    }

    return buildTrackBundle('acid-groove', bpm, frames, stems);
}

function buildTrackBundle(id, bpm, frames, stems) {
    // Sum stems into stereo master mix with gentle headroom safety
    const master = new Float32Array(frames * 2);
    for (let i = 0; i < frames * 2; i++) {
        const s = stems.drums[i] + stems.bass[i] + stems.other[i] + stems.vocals[i];
        master[i] = Math.tanh(s * 0.92);
    }
    const meta = TRACK_LIST.find((t) => t.id === id) || { id, name: id, bpm, key: '' };
    const stemData = {};
    for (const name of STEM_NAMES) {
        const planar = stems[name];
        stemData[name] = {
            planar,
            originalPlanar: new Float32Array(planar),
            interleaved: planarToInterleaved(planar, frames),
            bins: computeWaveBins(planar, frames, 160),
            source: 'synth',
            timbre: null,
        };
    }
    return {
        id: meta.id,
        name: meta.name,
        bpm,
        key: meta.key,
        sampleRate: SAMPLE_RATE,
        frames,
        duration: frames / SAMPLE_RATE,
        masterPlanar: master,
        stems: stemData,
        isCustomWav: false,
    };
}

const trackCache = new Map();

export function getOrSynthesizeTrack(trackId) {
    if (trackCache.has(trackId)) return trackCache.get(trackId);
    const t0 = performance.now();
    let bundle;
    if (trackId === 'crystal-ambient') bundle = synthCrystalAmbient();
    else if (trackId === 'acid-groove') bundle = synthAcidGroove();
    else bundle = synthNeonBreakbeat();
    bundle.synthMs = performance.now() - t0;
    trackCache.set(bundle.id, bundle);
    return bundle;
}

/** Build a track bundle from a decoded external audio buffer (mono or stereo interleaved). */
export function buildTrackFromDecoded(name, interleaved, channels, sampleRate, numFrames) {
    const frames = Math.min(numFrames, sampleRate * 16); // cap at 16s for snappy interactive separation
    const master = new Float32Array(frames * 2);
    if (channels >= 2) {
        for (let i = 0; i < frames; i++) {
            master[i] = interleaved[i * channels];
            master[frames + i] = interleaved[i * channels + 1];
        }
    } else {
        for (let i = 0; i < frames; i++) {
            master[i] = interleaved[i];
            master[frames + i] = interleaved[i];
        }
    }
    // Simple frequency-band split preview until HTDemucs runs
    const stems = {};
    for (const s of STEM_NAMES) stems[s] = new Float32Array(frames * 2);
    let lpB = 0, lpM = 0;
    let lpBR = 0, lpMR = 0;
    for (let i = 0; i < frames; i++) {
        const l = master[i], r = master[frames + i];
        lpB += 0.032 * (l - lpB);
        lpBR += 0.032 * (r - lpBR);
        lpM += 0.16 * (l - lpM);
        lpMR += 0.16 * (r - lpMR);
        const midL = lpM - lpB, midR = lpMR - lpBR;
        const hiL = l - lpM, hiR = r - lpMR;
        const centerL = 0.5 * (midL + midR);
        const sideL = 0.5 * (midL - midR);
        stems.bass[i] = lpB; stems.bass[frames + i] = lpBR;
        stems.vocals[i] = centerL; stems.vocals[frames + i] = centerL;
        stems.other[i] = sideL; stems.other[frames + i] = -sideL;
        stems.drums[i] = hiL; stems.drums[frames + i] = hiR;
    }
    const stemData = {};
    for (const s of STEM_NAMES) {
        stemData[s] = {
            planar: stems[s],
            originalPlanar: new Float32Array(stems[s]),
            interleaved: planarToInterleaved(stems[s], frames),
            bins: computeWaveBins(stems[s], frames, 160),
            source: 'band-split',
            timbre: null,
        };
    }
    const safeRate = Math.max(1, sampleRate);
    return {
        id: 'custom:' + name,
        name,
        bpm: 120,
        key: 'WAV',
        sampleRate: safeRate,
        frames,
        duration: frames / safeRate,
        masterPlanar: master,
        stems: stemData,
        isCustomWav: true,
        synthMs: 0,
    };
}

/**
 * Musical DSP Harmonic Timbre Shaper fallback when RAVE neural weights are
 * unavailable. Preserves the stem's envelope and pitch contour while imparting
 * a distinct harmonic timbre signature.
 */
export function applyDspTimbre(planar, frames, sampleRate, presetId) {
    const safeRate = Math.max(1, sampleRate);
    const out = new Float32Array(frames * 2);
    let lpL = 0, lpR = 0;
    const delayLen = Math.max(64, Math.floor(safeRate * 0.018));
    const bufL = new Float32Array(delayLen);
    const bufR = new Float32Array(delayLen);
    let idx = 0;

    for (let i = 0; i < frames; i++) {
        const t = i / safeRate;
        const l = planar[i];
        const r = planar[frames + i];
        let yL = l, yR = r;

        if (presetId.includes('organ')) {
            // Drawbar octave-harmonic organ saturation + gentle rotary chorus
            const rot = 0.5 + 0.5 * Math.sin(TWO_PI * 4.8 * t);
            const hL = Math.tanh(l * 2.4) * 0.65 + (2 * l * l - 0.15 * Math.abs(l)) * 0.32;
            const hR = Math.tanh(r * 2.4) * 0.65 + (2 * r * r - 0.15 * Math.abs(r)) * 0.32;
            yL = hL * (0.75 + 0.25 * rot);
            yR = hR * (0.75 + 0.25 * (1 - rot));
        } else if (presetId.includes('sax')) {
            // Reedy asymmetric wavefold + warm formant resonant body
            const fL = Math.sin(l * 3.1) * 0.7 + Math.tanh(l * 3.8 + 0.12) * 0.3;
            const fR = Math.sin(r * 3.1) * 0.7 + Math.tanh(r * 3.8 + 0.12) * 0.3;
            lpL += 0.22 * (fL - lpL);
            lpR += 0.22 * (fR - lpR);
            yL = lpL * 0.9;
            yR = lpR * 0.9;
        } else if (presetId.includes('magnets')) {
            // Metallic ring + resonant comb shimmer
            const mod = Math.sin(TWO_PI * 185 * t) * 0.45 + 0.55;
            const cL = l * mod + bufL[idx] * 0.52;
            const cR = r * mod + bufR[idx] * 0.52;
            bufL[idx] = Math.tanh(cL);
            bufR[idx] = Math.tanh(cR);
            yL = cL * 0.72;
            yR = cR * 0.72;
        } else {
            // Airy shimmer chorus (birds / ambient fallback)
            const sh = Math.sin(TWO_PI * 3.2 * t);
            const tap = (idx + Math.floor((0.5 + 0.45 * sh) * (delayLen - 2))) % delayLen;
            bufL[idx] = l;
            bufR[idx] = r;
            yL = l * 0.6 + bufR[tap] * 0.5;
            yR = r * 0.6 + bufL[tap] * 0.5;
        }

        idx = (idx + 1) % delayLen;
        out[i] = Math.max(-0.98, Math.min(0.98, yL));
        out[frames + i] = Math.max(-0.98, Math.min(0.98, yR));
    }
    return out;
}

/**
 * Real multi-band + mid/side + transient/harmonic spectral separation pass on
 * a stereo Master Mix. Produces 4 reconstructed stereo stems (drums, bass,
 * other, vocals) purely from masterPlanar so users can run an interactive
 * separation pass and inspect real computed dB SDR even without htdemucs_ft
 * weights on disk.
 */
export function separateMasterSpectral(masterPlanar, frames, sampleRate) {
    const safeRate = Math.max(1, sampleRate || SAMPLE_RATE);
    const stems = {};
    for (const s of STEM_NAMES) stems[s] = new Float32Array(frames * 2);

    // 2nd-order cascaded one-pole crossover coefficients
    const aSub = Math.min(0.5, TWO_PI * 155 / safeRate);
    const aMid = Math.min(0.5, TWO_PI * 2400 / safeRate);
    const aFast = Math.min(0.5, 1 / (0.004 * safeRate));
    const aSlow = Math.min(0.5, 1 / (0.048 * safeRate));

    let b1L = 0, b2L = 0, b1R = 0, b2R = 0;
    let m1L = 0, m2L = 0, m1R = 0, m2R = 0;
    let envFast = 0, envSlow = 0;

    for (let i = 0; i < frames; i++) {
        const l = masterPlanar[i];
        const r = masterPlanar[frames + i];

        // Sub / Bass lowpass (~155 Hz)
        b1L += aSub * (l - b1L);
        b2L += aSub * (b1L - b2L);
        b1R += aSub * (r - b1R);
        b2R += aSub * (b1R - b2R);

        // Mid band lowpass (~2.4 kHz)
        m1L += aMid * (l - m1L);
        m2L += aMid * (m1L - m2L);
        m1R += aMid * (r - m1R);
        m2R += aMid * (m1R - m2R);

        const midL = m2L - b2L;
        const midR = m2R - b2R;
        const hiL = l - m2L;
        const hiR = r - m2R;

        // Transient detector separates percussive hits from sustained tones
        const mag = Math.abs(l) + Math.abs(r);
        envFast += aFast * (mag - envFast);
        envSlow += aSlow * (mag - envSlow);
        const trans = Math.max(0, Math.min(1, (envFast - envSlow * 1.12) * 3.8));

        // Mid/Side decomposition separates center vocals from wide stereo synths
        const centerMid = 0.5 * (midL + midR);
        const sideL = 0.5 * (midL - midR);
        const sideR = -sideL;

        // Drums: high-frequency transients + kick punch
        const kickPartL = b2L * trans * 0.72;
        const kickPartR = b2R * trans * 0.72;
        stems.drums[i] = hiL * (0.55 + 0.45 * trans) + midL * trans * 0.55 + kickPartL;
        stems.drums[frames + i] = hiR * (0.55 + 0.45 * trans) + midR * trans * 0.55 + kickPartR;

        // Bass: sustained sub/low energy
        stems.bass[i] = b2L - kickPartL;
        stems.bass[frames + i] = b2R - kickPartR;

        // Vocals: sustained center-panned mid band
        const voxMix = (1 - trans * 0.55) * 0.78;
        stems.vocals[i] = centerMid * voxMix;
        stems.vocals[frames + i] = centerMid * voxMix;

        // Other: wide stereo side + residual harmonic upper-mids
        stems.other[i] = sideL + centerMid * (1 - voxMix) * 0.6 + hiL * (1 - trans) * 0.35;
        stems.other[frames + i] = sideR + centerMid * (1 - voxMix) * 0.6 + hiR * (1 - trans) * 0.35;
    }

    return stems;
}

