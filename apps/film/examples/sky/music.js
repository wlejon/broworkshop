// music.js — the tune of "Why the sky is blue": slow, a soft organ of few partials with single high notes that echo from side to
// side, as light does in the air. At sunset it goes down to a warmer chord and stays there.

import { hz, room, swell, thrown, tone } from '../lean/music.js';

const BAR = 3.2;
const DAY = [[50, [57, 62, 66, 69]], [47, [54, 62, 66, 69]], [43, [55, 59, 66, 71]], [45, [57, 61, 64, 71]]], EVENING = [[46, [53, 58, 62, 69]], [43, [55, 58, 62, 65]], [48, [55, 60, 64, 67]], [41, [53, 57, 60, 69]]];
const HIGH = [[78, 81, 85, 88], [78, 81, 83, 86], [79, 83, 86, 90], [76, 81, 83, 88]], WARM = [[77, 82, 86], [74, 79, 82], [76, 79, 84], [77, 81, 84]];

/** `marks` are the seconds of the cues of the script. */
export async function music({ seconds, marks }) {
    const { ctx, out, wet } = room(0.6, seconds), some = thrown(41), end = (t) => Math.min(seconds, t), dusk = Math.round(marks.sunset / BAR), bars = Math.ceil((seconds - 1) / BAR);
    const pan = (v, to = [out, wet]) => { const p = ctx.createStereoPanner(); p.pan.value = v; for (const x of to) p.connect(x); return p; }, left = pan(-0.7), right = pan(0.7), soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.setValueAtTime(700, 0);
    soft.frequency.linearRampToValueAtTime(1500, Math.max(1, marks.everywhere));
    soft.frequency.linearRampToValueAtTime(800, seconds);
    soft.connect(out);
    soft.connect(wet);
    for (let b = 0; b < bars; b++) {
        const t = b * BAR, evening = b >= dusk, [root, notes] = (evening ? EVENING : DAY)[(evening ? b - dusk : b) % 4], high = (evening ? WARM : HIGH)[(evening ? b - dusk : b) % 4];
        notes.forEach((n, i) => { for (const [k, a] of [[1, 1], [2, 0.35], [3, 0.12]]) for (const cents of [-4, 4]) tone(ctx, swell(ctx, [soft], t, 0.026 * a, 0.7, BAR - 0.8, 0.4), 'sine', hz(n) * k, t, end(t + BAR + 2.4), cents + i); });
        tone(ctx, swell(ctx, [out], t, 0.13, 0.12, BAR * 0.6, 0.5), 'triangle', hz(root - 12), t, end(t + BAR + 2));
        tone(ctx, swell(ctx, [out], t, 0.09, 0.12, BAR * 0.6, 0.5), 'sine', hz(root), t, end(t + BAR + 2));
        // Single notes, each heard again on the other side, and again.
        for (let i = 0; i < 4; i++) {
            const at = t + (i + 0.5) * BAR / 4 + (some() - 0.5) * 0.06, n = high[Math.floor(some() * high.length)];
            if (b < 1 || some() > 0.8) continue;
            for (let k = 0; k < 4; k++) { const s = at + k * 0.31, level = 0.05 * 0.5 ** k; if (s < seconds - 1.5) for (const [m, a, fall] of [[1, 1, 0.3], [2.76, 0.12, 0.08]]) tone(ctx, swell(ctx, [(i + k) % 2 ? left : right], s, level * a, 0.004, 0, fall), 'sine', hz(n) * m, s, end(s + fall * 7)); }
        }
    }
    return ctx.startRendering();
}
