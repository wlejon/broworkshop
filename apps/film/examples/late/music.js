// music.js — the sound of "Late": a tune on short dry strings and the same tune on a clarinet, which comes a beat after
// it, as the shadow does. While the shadow is alone it plays alone; from the time they jump together they are together.

import { hz, noise, room, swell, thrown, tone } from '../lean/music.js';

const BEAT = 60 / 126;
// A bass note and what is over it for every two beats, eight of them to the tune.
const BASS = [38, 45, 38, 45, 43, 38, 45, 38], HARMONY = [[57, 62, 65], [57, 61, 64], [57, 62, 65], [55, 61, 64], [58, 62, 67], [57, 62, 65], [55, 61, 64], [57, 62, 65]];
// [beat, note, beats] over sixteen beats.
const TUNE = [[0, 74, 0.5], [0.5, 77, 0.5], [1, 81, 0.5], [2, 79, 0.5], [2.5, 77, 0.5], [3, 76, 0.5], [4, 74, 0.5], [4.5, 76, 0.5], [5, 77, 0.5], [6, 73, 1], [8, 79, 0.5], [8.5, 82, 0.5], [9, 79, 0.5], [10, 77, 0.5], [10.5, 81, 0.5], [11, 77, 0.5], [12, 76, 0.5], [12.5, 79, 0.5], [13, 76, 0.5], [13.5, 73, 0.5], [14, 74, 1.2]];

/** `seconds` of it; `alone` [[from, to], ...] where only the clarinet plays, `both` when they come together, `steps` of each, [{ to, hard }]. */
export async function music({ seconds, alone, both, steps, hers }) {
    const { ctx, out, wet } = room(0.22, seconds), some = thrown(17), hiss = noise(ctx, 1, 4), last = Math.floor((seconds - 1.6) / (4 * BEAT)) * 4 * BEAT, end = (t) => Math.min(seconds, t);
    const panned = (v) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(out); p.connect(wet); return p; }, [left, middle, right] = [-0.3, 0, 0.3].map(panned);
    const pluck = (n, t, level, to, fall = 0.16) => { for (const [k, a, f] of [[1, 1, 1], [2.004, 0.5, 0.6], [3.01, 0.22, 0.35]]) tone(ctx, swell(ctx, [to], t, level * a, 0.003, 0, fall * f), 'triangle', hz(n) * k, t, end(t + fall * 7)); };
    // Odd partials alone, and a little breath: a pipe shut at one end.
    const reed = ctx.createPeriodicWave(new Float32Array(10), new Float32Array([0, 1, 0.03, 0.42, 0.03, 0.2, 0.02, 0.09, 0.01, 0.04]));
    const blown = (n, t, long, level) => tone(ctx, swell(ctx, [right], t, level, 0.025, Math.max(0.03, long - 0.07), 0.035), reed, hz(n), t, end(t + long + 0.4));
    const only = (t) => alone.some(([a, b]) => t >= a && t < b);
    for (let beat = 0; beat * BEAT < last; beat++) {
        const t = beat * BEAT, chord = Math.floor(beat / 2) % 8, quiet = only(t);
        if (beat % 2 === 0) pluck(BASS[chord], t, quiet ? 0.1 : 0.2, middle, 0.26);
        else HARMONY[chord].forEach((n, i) => pluck(n, t + 0.008 * i, quiet ? 0.018 : 0.036, left, 0.09));
        // Brushes.
        for (const [off, level] of [[0, beat % 2 ? 0.05 : 0.02], [0.64, 0.018]]) {
            const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
            s.buffer = hiss;
            f.type = 'bandpass';
            f.frequency.value = 5200;
            f.Q.value = 0.7;
            s.connect(f);
            f.connect(swell(ctx, [out], t + off * BEAT, level, 0.008, 0.01, 0.03));
            s.start(t + off * BEAT, some() * 0.7, 0.25);
        }
    }
    for (let from = 0; from < last; from += 16 * BEAT) for (const [beat, n, long] of TUNE) {
        const t = from + beat * BEAT, late = t + (t < both ? BEAT : 0);
        if (t >= last) continue;
        if (!only(t)) pluck(n, t, 0.13, left);
        // (The first time it is only the strings: nobody knows yet that there is another.)
        if (late < last && from > 0 || only(t)) blown(n - 12, late, long * BEAT * 0.86, 0.075);
    }
    pluck(38, last, 0.24, middle, 0.4);
    pluck(74, last, 0.13, left, 0.3);
    blown(62, last + BEAT, 0.5, 0.08);
    // Her heels are hard and the shadow's are felt.
    for (const [list, f, level] of [[hers, 1500, 0.2], [steps, 330, 0.3]]) for (const { to, hard } of list) {
        if (to > seconds - 0.4) continue;
        const s = ctx.createBufferSource(), b = ctx.createBiquadFilter();
        s.buffer = hiss;
        b.type = 'bandpass';
        b.frequency.value = f * (0.9 + 0.2 * some());
        b.Q.value = 1.6;
        s.connect(b);
        b.connect(swell(ctx, [out, wet], to, level * (0.35 + 0.65 * hard), 0.002, 0.006, 0.022));
        s.start(to, some() * 0.7, 0.2);
    }
    return ctx.startRendering();
}
