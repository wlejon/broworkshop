// music.js — the tune of "How GPS knows where you are": two clocks that tick, one at either side, over slow open chords of strings.
// While the clocks in orbit are spoken of, the right one runs ahead of the left, a little more with every beat; when they are built
// to run slow, it comes back to it.

import { hz, room, swell, thrown, tone } from '../lean/music.js';

const BEAT = 60 / 92, BAR = 6 * BEAT;
const CHORDS = [[38, [57, 62, 64, 69]], [43, [55, 62, 66, 71]], [40, [55, 59, 64, 71]], [45, [57, 61, 64, 69]], [35, [54, 59, 62, 69]], [43, [55, 59, 62, 69]], [36, [55, 60, 64, 67]], [45, [55, 61, 64, 69]]];
/** Which note of the chord is plucked at each half beat of a bar; -1 is none. */
const FIGURE = [0, -1, 2, 1, -1, 3, 2, -1, 1, 3, -1, 2];

/** How far the right clock is ahead of the left one at `t`, in beats: none until `from`, most at `to`, and none again soon after. */
export function ahead(t, from, to) {
    if (t <= from) return 0;
    if (t < to) return 0.45 * ((t - from) / (to - from)) ** 1.4;
    return 0.45 * Math.max(0, 1 - (t - to) / 5);
}

/** `marks` are the seconds of the cues of the script. */
export async function music({ seconds, marks }) {
    const { ctx, out, wet } = room(0.4, seconds), some = thrown(67), end = (t) => Math.min(seconds, t), last = seconds - 2.6;
    const side = (v) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(out); p.connect(wet); return p; }, left = side(-0.6), right = side(0.6), near = side(-0.2), soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1300;
    soft.connect(out);
    soft.connect(wet);
    const tick = (t, to, high, level) => { for (const [k, a, fall] of [[1, 1, 0.012], [2.41, 0.5, 0.006]]) tone(ctx, swell(ctx, [to], t, level * a, 0.001, 0, fall), 'sine', high * k, t, end(t + 0.12)); };
    const strange = marks.yours, mended = marks.there;
    for (let b = 0; b * BEAT < last; b++) {
        const t = b * BEAT, r = t - ahead(t, strange, mended) * BEAT;
        tick(t, left, b % 6 ? 1500 : 1900, 0.05);
        if (r >= 0) tick(r, right, b % 6 ? 1750 : 2200, 0.045);
    }
    for (let b = 0; b * BAR < last; b++) {
        const t = b * BAR, [root, notes] = CHORDS[b % CHORDS.length], odd = t > strange - BAR / 2 && t < mended - BAR / 2, full = !odd && t > marks.fourth - BAR / 2;
        for (const n of notes.slice(0, odd ? 2 : 4)) for (const cents of [-7, 6]) tone(ctx, swell(ctx, [soft], t, 0.017, 1.1, BAR - 1.4, 0.6), 'sawtooth', hz(n), t, end(t + BAR + 3), cents);
        for (const [k, a] of [[1, 0.13], [2, 0.04]]) tone(ctx, swell(ctx, [out], t, a, 0.05, BAR * 0.5, 0.6), 'sine', hz(root) * k, t, end(t + BAR + 2.5));
        if (b < 1 || odd) continue;
        FIGURE.forEach((i, e) => {
            const at = t + e * BEAT / 2 + some() * 0.006;
            if (i < 0 || at > last || (!full && e % 2)) return;
            for (const [k, a, fall] of [[1, 1, 0.24], [2, 0.3, 0.1], [3, 0.12, 0.05]]) tone(ctx, swell(ctx, [near], at, 0.055 * a * (0.8 + 0.4 * some()), 0.003, 0, fall), 'triangle', hz(notes[i] + 12) * k, at, end(at + fall * 7));
        });
    }
    for (const [i, n] of [38, 57, 62, 66, 69, 74].entries()) tone(ctx, swell(ctx, [near], last + i * 0.05, 0.05, 0.004, 0.1, 0.5), 'triangle', hz(n), last + i * 0.05, end(seconds));
    return ctx.startRendering();
}
