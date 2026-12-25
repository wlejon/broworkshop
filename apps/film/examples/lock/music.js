// music.js — the sound of "How a lock keeps out". Its tune is the key: five notes, each as high as
// a cut is, gone round over a bar of four, so that they fall differently each time. While the wrong key
// is in, the second note is wrong too.

import { hz, noise, room, swell, thrown, tone } from '../lean/music.js';
import { CODES } from './plan.js';

const BEAT = 60 / 92, SCALE = [57, 59, 60, 62, 64, 66, 67, 69, 71, 72], CHORDS = [[45, 52, 60, 64], [41, 48, 57, 64], [38, 50, 57, 66], [40, 52, 59, 64]];
const noteOf = (depth) => SCALE[9 - depth] + 12;

/** `wrong` is from when to when the wrong key is shown, `turns` when the lock opens, all in seconds. */
export async function music({ seconds, wrong, turns }) {
    const { ctx, out, wet } = room(0.45, seconds), some = thrown(19), last = seconds - 2.2;
    // A tongue of metal over a box: a pure tone, a short one far above it, and the thumb's knock.
    const pluck = (n, t, level, pan) => {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        p.connect(out);
        p.connect(wet);
        for (const [k, a, fall] of [[1, 1, 0.42], [2.0, 0.16, 0.2], [5.42, 0.12, 0.05]]) tone(ctx, swell(ctx, [p], t, level * a, 0.003, 0, fall), 'sine', hz(n) * k, t, Math.min(seconds, t + fall * 8));
    };
    let i = 0;
    for (let t = 0.3; t < last; t += BEAT / 2, i++) {
        const code = t >= wrong[0] && t < wrong[1] ? CODES.wrong : CODES.right;
        pluck(noteOf(code[i % 5]), t + some() * 0.008, (i % 5 === 0 ? 0.11 : 0.075) * (0.85 + 0.3 * some()), (i % 5 - 2) * 0.22);
    }
    const bar = 4 * BEAT;
    for (let b = 0; b * bar + 0.3 < last; b++) {
        const t = b * bar + 0.3, notes = CHORDS[b % 4], end = Math.min(seconds, t + bar + 1);
        const soft = ctx.createBiquadFilter();
        soft.type = 'lowpass';
        soft.frequency.value = t > turns ? 1100 : 620;
        soft.connect(out);
        soft.connect(wet);
        notes.forEach((n, k) => { for (const cents of [-5, 6]) tone(ctx, swell(ctx, [soft], t, k ? 0.022 : 0.05, 0.5, bar - 0.7, 0.35), 'triangle', hz(n), t, end, cents); });
        // A low note on one and before three.
        for (const [at, level] of [[0, 0.16], [1.5, 0.1]]) tone(ctx, swell(ctx, [out], t + at * BEAT, level, 0.012, 0.25, 0.2), 'sine', hz(notes[0]), t + at * BEAT, Math.min(seconds, t + at * BEAT + 1.8));
    }
    // It ends on what it is in.
    for (const [k, n] of [45, 57, 64, 69, 76].entries()) pluck(n, last + 0.1 + k * 0.09, 0.12, (k - 2) * 0.25);
    return ctx.startRendering();
}

/** What the lock is heard to do, in seconds: `clicks` of pins, `stops` of a plug that is held, `opens` of one that turns, `slides` of a key. */
export async function workings({ seconds, clicks, stops, opens, slides }) {
    const { ctx, out, wet } = room(0.18, seconds), hiss = noise(ctx, 1, 9), some = thrown(5);
    const burst = (t, level, f, q, fall) => {
        const s = ctx.createBufferSource(), b = ctx.createBiquadFilter();
        s.buffer = hiss;
        b.type = 'bandpass';
        b.frequency.value = f;
        b.Q.value = q;
        s.connect(b);
        b.connect(swell(ctx, [out, wet], t, level, 0.001, 0.002, fall));
        s.start(t, some() * 0.5, 0.4);
    };
    const ring = (t, level, f, falls) => falls.forEach(([k, a, fall]) => tone(ctx, swell(ctx, [out, wet], t, level * a, 0.0015, 0, fall), 'sine', f * k, t, t + fall * 8));
    clicks.forEach((t, i) => { burst(t, 0.5, 3600 + 500 * (i % 5), 2.5, 0.009); ring(t, 0.05, 2350 + 180 * (i % 5), [[1, 1, 0.02], [2.7, 0.5, 0.01]]); });
    for (const t of stops) { burst(t, 0.8, 900, 1.2, 0.02); ring(t, 0.16, 310, [[1, 1, 0.05], [2.4, 0.5, 0.03], [5.1, 0.25, 0.015]]); }
    for (const t of opens) { burst(t, 0.5, 1500, 0.9, 0.05); ring(t + 0.42, 0.3, 172, [[1, 1, 0.12], [2.76, 0.5, 0.07], [5.4, 0.3, 0.035]]); burst(t + 0.42, 0.9, 700, 0.8, 0.03); }
    for (const [from, to] of slides) {
        const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = hiss;
        s.loop = true;
        b.type = 'bandpass';
        b.frequency.value = 2900;
        b.Q.value = 0.7;
        g.gain.setValueAtTime(0, from);
        g.gain.linearRampToValueAtTime(0.055, (from + to) / 2);
        g.gain.linearRampToValueAtTime(0, to);
        s.connect(b);
        b.connect(g);
        g.connect(out);
        s.start(from, 0, to - from);
    }
    return ctx.startRendering();
}
