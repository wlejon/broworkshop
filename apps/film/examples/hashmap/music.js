// music.js — the tune of "What a hash map does": a wooden bar instrument that plays in fours, over a round bass. It is thinner
// where names collide, and full once the map has grown.

import { hz, noise, room, swell, thrown, tone } from '../lean/music.js';

const BEAT = 60 / 104, BAR = 4 * BEAT;
const CHORDS = [[45, [57, 60, 64, 67]], [41, [57, 60, 65, 69]], [48, [55, 60, 64, 71]], [43, [55, 59, 62, 69]]], ORDER = [0, 2, 1, 3, 2, 0, 3, 1];

/** `marks` are the seconds of the cues of the script. */
export async function music({ seconds, marks }) {
    const { ctx, out, wet } = room(0.28, seconds), some = thrown(23), hiss = noise(ctx, 1, 9), last = Math.floor((seconds - 1.8) / BAR) * BAR, end = (t) => Math.min(seconds, t);
    const sides = [-0.45, -0.15, 0.15, 0.45].map((v) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(out); p.connect(wet); return p; });
    // A struck bar of wood: its second partial is two octaves up, and gone at once.
    const wood = (n, t, level, to) => { for (const [k, a, fall] of [[1, 1, 0.17], [3.98, 0.32, 0.045], [9.2, 0.08, 0.015]]) tone(ctx, swell(ctx, [to], t, level * a, 0.002, 0, fall), 'sine', hz(n) * k, t, end(t + fall * 8)); };
    for (let b = 0; b * BAR < last; b++) {
        const t = b * BAR, [root, notes] = CHORDS[b % 4], thin = t > marks.gus - BAR / 2 && t < marks.grows - BAR / 2, full = t >= marks.grows - BAR / 2;
        for (let e = 0; e < 8; e++) {
            if (thin && e % 2) continue;
            wood(notes[ORDER[(e + b) % 8]] + 12, t + e * BEAT / 2 + some() * 0.005, (e % 4 ? 0.07 : 0.1) * (0.85 + 0.3 * some()), sides[e % 4]);
            if (full && e % 4 === 2) wood(notes[3 - (b % 2)] + 24, t + e * BEAT / 2, 0.045, sides[3 - e % 4]);
        }
        for (const [at, n, long] of [[0, root, 1.3], [1.5, root, 0.4], [2.5, root + 7, 1.2]]) { const s = t + at * BEAT; tone(ctx, swell(ctx, [out], s, thin ? 0.12 : 0.19, 0.012, long * BEAT * 0.6, 0.09), 'triangle', hz(n), s, end(s + long * BEAT + 0.8)); }
        if (b > 1 && !thin) for (let e = 1; e < 8; e += 2) {
            const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), at = t + e * BEAT / 2;
            s.buffer = hiss;
            f.type = 'highpass';
            f.frequency.value = 6500;
            s.connect(f);
            f.connect(swell(ctx, [out], at, 0.022, 0.002, 0.004, 0.02));
            s.start(at, some() * 0.7, 0.2);
        }
    }
    for (const [i, n] of [45, 57, 64, 69, 72, 76].entries()) wood(n, last + i * 0.045, 0.12, sides[i % 4]);
    return ctx.startRendering();
}
