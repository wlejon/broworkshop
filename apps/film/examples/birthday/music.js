// music.js — the music of "The birthday problem": light and quick, plucked and clapped, thinner while
// something is being worked out. And its sounds: pops, and a bell where two find each other.

import { hz, noise, room, swell, thrown, tone } from '../lean/music.js';

const BEAT = 60 / 116, BAR = 4 * BEAT;
const CHORDS = [[48, [64, 67, 72]], [45, [64, 69, 72]], [41, [65, 69, 72]], [43, [62, 67, 71]]];
const TUNE = [[76, 0], [79, 1.5], [81, 2.5], [79, 3], [76, 4], [72, 5.5], [74, 6.5], [76, 8], [77, 9.5], [81, 10.5], [79, 11], [74, 12], [71, 13.5], [74, 14.5]];

/** `quiet`: [from, to] in seconds without tune and claps, and lower; `full`: when all of it plays. */
export async function music({ seconds, quiet, full }) {
    const { ctx, out, wet } = room(0.22, seconds), hiss = noise(ctx, 1, 21), some = thrown(77), last = Math.floor((seconds - 1.6) / BAR) * BAR;
    const pan = (v) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(out); p.connect(wet); return p; }, sides = [-0.4, -0.1, 0.15, 0.4].map(pan);
    const end = (t) => Math.min(seconds, t);
    const string = (n, t, level, to) => { for (const [k, a, fall] of [[1, 1, 0.16], [2, 0.5, 0.1], [3, 0.24, 0.06], [4, 0.1, 0.04]]) tone(ctx, swell(ctx, [to], t, level * a, 0.003, 0, fall), 'triangle', hz(n) * k, t, end(t + fall * 8)); };
    const clap = (t, level) => {
        for (const off of [0, 0.011, 0.021]) {
            const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
            s.buffer = hiss;
            f.type = 'bandpass';
            f.frequency.value = 1500;
            f.Q.value = 1.1;
            s.connect(f);
            f.connect(swell(ctx, [out, wet], t + off, level, 0.001, 0.002, off > 0.02 ? 0.06 : 0.008));
            s.start(t + off, some() * 0.5, 0.4);
        }
    };
    for (let b = 0; b * BAR < last; b++) {
        const t = b * BAR, [root, notes] = CHORDS[b % 4], still = t >= quiet[0] - BEAT && t < quiet[1] - BEAT, all = t >= full;
        // Chords between the beats.
        for (let e = 0; e < 8; e++) if (e % 2 || (all && e % 4 === 2)) notes.forEach((n, k) => string(n, t + e * BEAT / 2 + k * 0.006, 0.055, sides[k]));
        // Something being worked out has its pulse too, lower and without the claps.
        const low = still ? 0.6 + 0.3 * Math.max(0, 1 - (t - quiet[0]) / (2 * BAR)) : 1;
        for (const [at, n] of [[0, root], [1.5, root], [2, root + 7], [3.5, root + 12]]) { const s = t + at * BEAT; tone(ctx, swell(ctx, [out], s, 0.2 * low, 0.006, 0.09, 0.07), 'triangle', hz(n), s, end(s + 0.8)); }
        if (!still) for (const at of [1, 3]) clap(t + at * BEAT, 0.13);
        for (const at of [0, 2]) { const s = t + at * BEAT, o = tone(ctx, swell(ctx, [out], s, 0.3 * low, 0.002, 0.02, 0.06), 'sine', 120, s, end(s + 0.6)); o.frequency.setValueAtTime(120, s); o.frequency.exponentialRampToValueAtTime(50, s + 0.08); }
        if (b % 4 === 0 && b >= 4 && !still) for (const [n, beat] of TUNE) { const s = t + beat * BEAT; if (s < last && !(s >= quiet[0] - BEAT && s < quiet[1])) string(n + (all ? 12 : 0), s, all ? 0.075 : 0.085, sides[3]); }
    }
    // A chord held over into the quiet part, so that the loud one does not fall away beneath it.
    for (const [k, n] of [48, 55, 60, 64, 67].entries()) for (const cents of [-5, 5]) {
        const t = Math.max(0, quiet[0] - 2 * BEAT);
        tone(ctx, swell(ctx, [sides[k % 4]], t, 0.05, 1.6 * BEAT, 3 * BEAT, 1.1), 'triangle', hz(n), t, end(t + 8), cents);
    }
    for (const [k, n] of [48, 60, 64, 67, 72, 76].entries()) string(n, last + k * 0.03, 0.1, sides[k % 4]);
    clap(last, 0.16);
    return ctx.startRendering();
}

/** `pops`: [second, how high 0..1]; `bells`: seconds. */
export async function sounds({ seconds, pops, bells }) {
    const { ctx, out, wet } = room(0.2, seconds);
    for (const [t, high] of pops) {
        const f = 330 * 2 ** (high * 1.6), o = tone(ctx, swell(ctx, [out, wet], t, 0.16, 0.002, 0.01, 0.022), 'sine', f, t, t + 0.25);
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.8, t + 0.05);
    }
    for (const at of bells) for (const [off, n] of [[0, 79], [0.1, 84]]) for (const [k, a, fall] of [[1, 1, 0.5], [2.76, 0.3, 0.2], [5.4, 0.1, 0.08]]) tone(ctx, swell(ctx, [out, wet], at + off, 0.2 * a, 0.002, 0, fall), 'sine', hz(n) * k, at + off, Math.min(seconds, at + off + fall * 7));
    return ctx.startRendering();
}
