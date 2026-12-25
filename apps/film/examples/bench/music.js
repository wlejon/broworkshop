// music.js — the sound of "Gerald": a slow waltz for a few plucked strings, which waits when it begins to rain and comes
// back fuller; and what is heard of the place: steps, rain, an umbrella, a bus, two who laugh.

import { madeSound } from '/lib/film/animate/speech.js';
import { hz, noise, room, swell, thrown, tone } from '../lean/music.js';

const BEAT = 60 / 92, BAR = 3 * BEAT;
const CHORDS = [[41, [57, 60, 65]], [46, [58, 62, 65]], [43, [58, 62, 67]], [48, [58, 60, 64]], [50, [57, 62, 65]], [46, [58, 62, 65]], [48, [60, 64, 67]], [41, [57, 60, 65]]];
// [bar, beat, note, beats], over eight bars.
const TUNE = [[0, 0, 72, 2], [0, 2, 74, 1], [1, 0, 77, 2.5], [2, 0, 74, 1], [2, 1, 72, 1], [2, 2, 70, 1], [3, 0, 67, 2.5], [4, 0, 69, 2], [4, 2, 72, 1], [5, 0, 74, 2.5], [6, 0, 72, 1], [6, 1, 70, 1], [6, 2, 67, 1], [7, 0, 65, 2.8]];

/** `waits`: [from, to] in seconds where it holds its breath; from there on a low string sings along. */
export async function music({ seconds, waits }) {
    const { ctx, out, wet } = room(0.35, seconds), some = thrown(31), last = Math.floor((seconds - 2.2) / BAR) * BAR, end = (t) => Math.min(seconds, t);
    const sides = [-0.35, 0, 0.35].map((v) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(out); p.connect(wet); return p; });
    const pluck = (n, t, level, to) => { for (const [k, a, fall] of [[1, 1, 0.55], [2.002, 0.42, 0.3], [3.006, 0.2, 0.17], [4.01, 0.09, 0.09]]) tone(ctx, swell(ctx, [to], t, level * a, 0.004, 0, fall), 'triangle', hz(n) * k, t, end(t + fall * 7)); };
    const sung = (n, t, long, level) => {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1100;
        f.connect(out);
        f.connect(wet);
        const g = swell(ctx, [f], t, level, 0.16, Math.max(0.05, long - 0.3), 0.22);
        for (const cents of [-5, 6]) {
            const o = tone(ctx, g, 'sawtooth', hz(n), t, end(t + long + 1.4), cents), by = ctx.createGain();
            by.gain.setValueAtTime(0, t);
            by.gain.linearRampToValueAtTime(hz(n) * 0.005, t + 0.7);
            by.connect(o.frequency);
            tone(ctx, by, 'sine', 5.3, t, end(t + long + 1.4));
        }
    };
    for (let b = 0; b * BAR < last; b++) {
        const t = b * BAR, [root, notes] = CHORDS[b % 8], still = t > waits[0] - BAR * 0.4 && t < waits[1] - BEAT, full = t >= waits[1] - BEAT;
        pluck(root, t, still ? 0.09 : 0.17, sides[1]);
        if (still) { pluck(notes[2] + 12, t + BEAT * 1.5, 0.04, sides[2]); continue; }
        for (const beat of [1, 2]) notes.forEach((n, i) => pluck(n, t + beat * BEAT + i * 0.014 + 0.006 * some(), 0.052, sides[i]));
        for (const [bar, beat, n, long] of TUNE) if (bar === b % 8) {
            const at = t + beat * BEAT;
            // The first eight bars are for the strings alone.
            if (b >= 8 || b % 2) pluck(n, at, 0.1, sides[2]);
            if (full) sung(n - 12, at, long * BEAT, 0.032);
        }
    }
    for (const [k, n] of [41, 53, 57, 60, 65, 72].entries()) pluck(n, last + k * 0.06, 0.11, sides[k % 3]);
    return ctx.startRendering();
}

/** What is heard of the play: `steps` [{ to, hard }], `rain`, `opens`, `bus` in seconds, `laughs` [{ at, voice }]. */
export async function place({ seconds, steps, rain, opens, bus, laughs }) {
    const { ctx, out, wet } = room(0.12, seconds), hiss = noise(ctx, 3, 9), some = thrown(5), end = (t) => Math.min(seconds, t);
    const air = (from, long, kind, f, q, to, off = 0) => {
        const s = ctx.createBufferSource(), b = ctx.createBiquadFilter();
        s.buffer = hiss;
        s.loop = true;
        b.type = kind;
        b.frequency.value = f;
        b.Q.value = q;
        s.connect(b);
        b.connect(to);
        s.start(from, off);
        s.stop(end(from + long));
        return b;
    };
    // A heel on stone, and then the sole.
    for (const { to, hard } of steps) for (const [later, k, f] of [[0, 1, 1250], [0.055, 0.45, 2100]]) {
        const t = to + later;
        air(t, 0.2, 'bandpass', f * (0.9 + 0.2 * some()), 1.4, swell(ctx, [out, wet], t, 0.16 * k * (0.4 + 0.6 * hard), 0.002, 0.004, 0.018), some() * 2);
        if (!later) { const o = tone(ctx, swell(ctx, [out], t, 0.12 * hard, 0.002, 0.004, 0.022), 'sine', 130, t, t + 0.25); o.frequency.exponentialRampToValueAtTime(70, t + 0.05); }
    }
    // Rain: a wide hiss that comes and stays, a duller one on the road, and single drops near by.
    const falls = ctx.createGain(), road = ctx.createGain();
    for (const [g, level] of [[falls, 0.05], [road, 0.07]]) { g.gain.setValueAtTime(0, rain); g.gain.linearRampToValueAtTime(level, rain + 2); g.connect(out); }
    air(rain, seconds, 'highpass', 3200, 0.3, falls);
    air(rain, seconds, 'bandpass', 620, 0.5, road, 1.1);
    // (The drops are some hundreds, written into one sound: each a note that goes up as it dies away.)
    const R = ctx.sampleRate, b = ctx.createBuffer(1, Math.round(seconds * R), R), drops = new Float32Array(b.length), all = ctx.createBufferSource();
    for (let t = rain - 0.4; t < seconds - 0.4; t += 0.05 + 0.2 * some()) {
        const from = Math.round(t * R), f = 900 + 1500 * some(), level = 0.012 + 0.03 * some() ** 2;
        let turn = 0;
        for (let i = 0; i < 0.09 * R && from + i < drops.length; i++) { const s = i / R; if (from + i >= 0) drops[from + i] += level * Math.min(1, s / 0.001) * Math.exp(-Math.max(0, s - 0.004) / 0.012) * Math.sin(turn); turn += 2 * Math.PI * f * 1.5 ** Math.min(1, s / 0.03) / R; }
    }
    b.copyToChannel(drops, 0);
    all.buffer = b;
    all.connect(out);
    all.connect(wet);
    all.start(0);
    // The cloth goes tight.
    for (const at of opens) { air(at, 0.4, 'bandpass', 900, 0.8, swell(ctx, [out, wet], at + 0.05, 0.3, 0.07, 0.01, 0.04)); const o = tone(ctx, swell(ctx, [out, wet], at + 0.13, 0.22, 0.002, 0.01, 0.05), 'sine', 190, at + 0.13, at + 0.6); o.frequency.exponentialRampToValueAtTime(95, at + 0.2); }
    // The bus: it grows, it goes by and its note falls.
    if (bus !== null) {
        const g = ctx.createGain(), p = ctx.createStereoPanner(), from = Math.max(0, bus - 1.6), mid = bus + 1.05, done = mid + 2.6;
        g.gain.setValueAtTime(0.0001, from);
        g.gain.exponentialRampToValueAtTime(0.5, mid);
        g.gain.exponentialRampToValueAtTime(0.0008, end(done));
        p.pan.setValueAtTime(-0.8, from);
        p.pan.linearRampToValueAtTime(0.8, end(done));
        g.connect(p);
        p.connect(out);
        const low = air(from, done - from, 'lowpass', 340, 0.7, g, 0.4);
        low.frequency.setValueAtTime(300, from);
        low.frequency.linearRampToValueAtTime(900, mid);
        low.frequency.linearRampToValueAtTime(240, end(done));
        for (const [f, level] of [[62, 0.5], [93, 0.24], [124, 0.16]]) {
            const v = ctx.createGain(), o = tone(ctx, v, 'sawtooth', f, from, end(done));
            v.gain.value = level * 0.4;
            v.connect(g);
            o.frequency.setValueAtTime(f * 1.05, mid - 0.25);
            o.frequency.linearRampToValueAtTime(f * 0.93, mid + 0.25);
        }
    }
    for (const { at, voice } of laughs) {
        const { samples, sampleRate } = madeSound('laugh', { ...voice, seed: Math.round(at * 10) }), b = ctx.createBuffer(1, samples.length, sampleRate), s = ctx.createBufferSource(), g = ctx.createGain();
        b.copyToChannel(samples, 0);
        s.buffer = b;
        g.gain.value = 0.3;
        s.connect(g);
        g.connect(out);
        g.connect(wet);
        s.start(at);
    }
    return ctx.startRendering();
}
