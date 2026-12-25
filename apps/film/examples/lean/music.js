// music.js — the sound of "The lean", made by broaudio with nothing played: music at 90
// beats a minute in fifteen bars, and the sounds of the picture's movements on their own.

export const BEAT = 60 / 90, BAR = 4 * BEAT, SECONDS = 15 * BAR;
const RATE = 48000, TAIL = 0.02;
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function thrown(seed) {
    let a = seed;
    return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
}

// Each bar's bass and the four notes over it.
const D = [38, [57, 62, 66, 69]], D9 = [38, [57, 64, 66, 69]], Bm = [35, [59, 62, 66, 69]], G = [43, [55, 62, 66, 71]], Fs = [42, [57, 62, 66, 69]], A = [45, [57, 61, 64, 69]], Em = [40, [55, 62, 64, 67]], As = [45, [57, 62, 64, 69]];
const BARS = [D, D9, Bm, G, Fs, A, Em, G, D, Bm, G, As, A, D, D9];

function hall(ctx, seconds) {
    const n = Math.round(seconds * RATE), b = ctx.createBuffer(2, n, RATE), some = thrown(7);
    for (let c = 0; c < 2; c++) {
        const x = new Float32Array(n);
        let dull = 0;
        for (let i = 0; i < n; i++) {
            const u = i / n;
            // The high notes die away first.
            dull += (some() * 2 - 1 - dull) * (0.75 - 0.65 * u);
            x[i] = dull * Math.exp(-6 * u) * Math.min(1, i / 400);
        }
        b.copyToChannel(x, c);
    }
    const node = ctx.createConvolver();
    node.buffer = b;
    return node;
}

export function noise(ctx, seconds, seed) {
    const n = Math.round(seconds * RATE), b = ctx.createBuffer(1, n, RATE), x = new Float32Array(n), some = thrown(seed);
    for (let i = 0; i < n; i++) x[i] = some() * 2 - 1;
    b.copyToChannel(x, 0);
    return b;
}

/** A place to play into: `dry`, and `wet`, which is heard in a hall. */
export function room(wetness, seconds = SECONDS) {
    const ctx = new OfflineAudioContext(2, Math.round((seconds + TAIL) * RATE), RATE), out = ctx.createGain(), wet = ctx.createGain(), back = hall(ctx, 2.6);
    out.connect(ctx.destination);
    wet.gain.value = wetness;
    wet.connect(back);
    back.connect(out);
    return { ctx, out, wet };
}

// A gain that goes up in `attack` and dies away with time constant `fall` after `hold`.
export function swell(ctx, to, t, level, attack, hold, fall) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.setTargetAtTime(0, t + attack + hold, fall);
    for (const x of to) g.connect(x);
    return g;
}

export function tone(ctx, to, type, f, t, end, detune = 0) {
    const o = ctx.createOscillator();
    if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
}

export async function music() {
    const { ctx, out, wet } = room(0.5);
    // Soft strings, opening as the film goes on and closing again at its end.
    const strings = ctx.createBiquadFilter();
    strings.type = 'lowpass';
    strings.Q.value = 0.4;
    strings.frequency.setValueAtTime(420, 0);
    strings.frequency.linearRampToValueAtTime(700, 3 * BAR);
    strings.frequency.linearRampToValueAtTime(1500, 11 * BAR);
    strings.frequency.linearRampToValueAtTime(1500, 13 * BAR);
    strings.frequency.linearRampToValueAtTime(520, 15 * BAR);
    strings.connect(out);
    strings.connect(wet);
    BARS.forEach(([, notes], bar) => {
        const t = bar * BAR;
        notes.forEach((n, i) => {
            const pan = ctx.createStereoPanner(), g = swell(ctx, [pan], t, 0.034, 0.5, BAR - 0.55, 0.35);
            pan.pan.value = (i - 1.5) * 0.4;
            pan.connect(strings);
            for (const cents of [-6, 5]) tone(ctx, g, 'sawtooth', hz(n), t, Math.min(SECONDS, t + BAR + 1.8), cents);
        });
    });

    // A plucked string: its partials a little out of tune, the high ones short.
    const pluck = (n, t, level, pan) => {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        p.connect(out);
        p.connect(wet);
        [[1, 1, 0.5], [2.003, 0.42, 0.26], [3.01, 0.2, 0.14], [4.03, 0.1, 0.07]].forEach(([k, a, fall]) => {
            tone(ctx, swell(ctx, [p], t, level * a, 0.004, 0, fall), 'sine', hz(n) * k, t, t + fall * 7);
        });
    };
    const some = thrown(11), ORDER = [0, 2, 1, 3, 2, 1, 3, 2];
    BARS.forEach(([, notes], bar) => {
        // It begins with the globe, at eighths, and stops for the last two bars.
        if (bar < 3 || bar > 12) return;
        for (let i = 0; i < 8; i++) {
            const n = notes[ORDER[(i + bar * 3) % 8]] + (bar > 7 && i % 4 === 3 ? 24 : 12);
            pluck(n, bar * BAR + i * BEAT / 2 + some() * 0.006, (i % 4 ? 0.055 : 0.085) * (0.85 + 0.3 * some()), (i % 2 ? 0.45 : -0.45) * (0.5 + 0.5 * some()));
        }
    });
    // The tune, one long note after another: [beat, note, beats].
    const TUNE = [[2, 74, 2], [4, 76, 3], [8, 78, 4], [24, 79, 3], [27, 78, 1], [28, 74, 4], [32, 78, 3], [35, 81, 1], [36, 78, 4], [40, 79, 3], [43, 78, 1], [44, 76, 4], [48, 73, 4], [52, 74, 4], [56, 78, 1], [57, 76, 3]];
    for (const [beat, n, beats] of TUNE) {
        const t = beat * BEAT, end = t + beats * BEAT, g = swell(ctx, [out, wet], t, 0.075, 0.09, Math.max(0, beats * BEAT - 0.2), 0.28), o = tone(ctx, g, 'triangle', hz(n), t, Math.min(SECONDS, end + 2));
        tone(ctx, swell(ctx, [out, wet], t, 0.02, 0.05, 0.1, 0.3), 'sine', hz(n + 12), t, t + 2);
        // It trembles once it has stood a while.
        const by = ctx.createGain();
        by.gain.setValueAtTime(0, t);
        by.gain.linearRampToValueAtTime(hz(n) * 0.0035, t + 0.8);
        by.connect(o.frequency);
        tone(ctx, by, 'sine', 5.1, t, Math.min(SECONDS, end + 2));
    }

    BARS.forEach(([root], bar) => {
        const t = bar * BAR, bass = (at, beats, level) => {
            const g = swell(ctx, [out], at, level, 0.015, beats * BEAT * 0.7, 0.12);
            tone(ctx, g, 'sine', hz(root), at, at + beats * BEAT + 0.8);
            tone(ctx, swell(ctx, [out], at, level * 0.22, 0.01, 0.05, 0.16), 'triangle', hz(root + 12), at, at + 1.2);
        };
        if (bar < 3) bass(t, 3.5, 0.13);
        else if (bar < 13) { bass(t, 1.5, 0.2); bass(t + 1.5 * BEAT, 1, 0.14); bass(t + 2.5 * BEAT, 1.5, 0.17); }
        else bass(t, 3.6, 0.15);
    });

    const hiss = noise(ctx, 1, 3);
    for (let beat = 24; beat < 52; beat++) {
        const t = beat * BEAT, step = beat % 4;
        if (step === 0 || step === 2) {
            const o = tone(ctx, swell(ctx, [out], t, 0.34, 0.002, 0.03, 0.075), 'sine', 110, t, t + 0.8);
            o.frequency.setValueAtTime(110, t);
            o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
        }
        // Brushes between the beats, from the chart on.
        if (beat >= 32) for (const [off, level] of [[0.5, 0.05], [0.75, 0.022]]) {
            const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
            s.buffer = hiss;
            f.type = 'bandpass';
            f.frequency.value = 6800;
            f.Q.value = 0.8;
            s.connect(f);
            f.connect(swell(ctx, [out, wet], t + off * BEAT, level, 0.006, 0.01, 0.035));
            s.start(t + off * BEAT, some() * 0.6, 0.3);
        }
    }
    return ctx.startRendering();
}

/** What is heard of the picture: `winds` are cuts that air rushes up to, `leans` where something tips over, `bells` where one rings. In seconds. */
export async function movements({ winds, leans, bells }) {
    const { ctx, out, wet } = room(0.6), air = noise(ctx, 2, 5);
    for (const at of winds) {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), from = at - 0.75;
        s.buffer = air;
        f.type = 'bandpass';
        f.Q.value = 1.1;
        f.frequency.setValueAtTime(260, from);
        f.frequency.exponentialRampToValueAtTime(2400, at);
        f.frequency.exponentialRampToValueAtTime(500, at + 0.55);
        g.gain.setValueAtTime(0, from);
        g.gain.linearRampToValueAtTime(0.2, at);
        g.gain.setTargetAtTime(0, at, 0.14);
        s.connect(f);
        f.connect(g);
        g.connect(out);
        g.connect(wet);
        s.start(from, 0, 1.7);
    }
    for (const at of leans) {
        const o = tone(ctx, swell(ctx, [out, wet], at, 0.32, 0.03, 0.25, 0.3), 'sine', 98, at, at + 2.4);
        o.frequency.setValueAtTime(98, at);
        o.frequency.exponentialRampToValueAtTime(49, at + 0.7);
    }
    // Partials of a bar of metal, struck.
    for (const [at, n] of bells) for (const [k, a, fall] of [[1, 1, 0.9], [2.76, 0.4, 0.4], [5.4, 0.14, 0.15]]) {
        tone(ctx, swell(ctx, [out, wet], at, 0.1 * a, 0.002, 0, fall), 'sine', hz(n) * k, at, Math.min(SECONDS, at + fall * 7));
    }
    return ctx.startRendering();
}

/** Write a buffer as a 16-bit WAV, its loudest sample at `peak`. */
export function writeWav(path, buffer, peak = 0.8) {
    const n = buffer.length, sides = [buffer.getChannelData(0), buffer.getChannelData(1)], b = new DataView(new ArrayBuffer(44 + n * 4)), word = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
    let most = 1e-9;
    for (const x of sides) for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(x[i]));
    word(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); word(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true);
    b.setUint32(24, buffer.sampleRate, true); b.setUint32(28, buffer.sampleRate * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); word(36, 'data'); b.setUint32(40, n * 4, true);
    const k = 32767 * peak / most;
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.setInt16(44 + i * 4 + c * 2, Math.round(sides[c][i] * k), true);
    require('fs').writeFileSync(path, new Uint8Array(b.buffer));
    return path;
}
