// music.js — what is heard of a board while it is drawn on (the `sounds` of lib/film/explain): a pencil that draws and writes,
// things that slide, a drop that runs along an arrow, a tap where something is marked.

import { noise, room, swell, thrown, tone } from '../lean/music.js';

/** `list`: [{ at, kind, long }] in seconds. */
export async function pencil({ seconds, list }) {
    const { ctx, out, wet } = room(0.12, seconds), hiss = noise(ctx, 2, 31), some = thrown(5), end = (t) => Math.min(seconds, t);
    // Graphite on paper: a band of noise that comes and goes with the hand.
    const stroke = (t, long, f, level) => {
        if (t + long > seconds - 0.1) return;
        const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), n = Math.max(1, Math.round(long / 0.09));
        s.buffer = hiss;
        s.loop = true;
        b.type = 'bandpass';
        b.frequency.value = f * (0.9 + 0.2 * some());
        b.Q.value = 0.9;
        g.gain.setValueAtTime(0, t);
        for (let i = 0; i < n; i++) g.gain.linearRampToValueAtTime(level * (0.45 + 0.55 * some()), t + long * (i + 0.5) / n);
        g.gain.linearRampToValueAtTime(0, t + long);
        s.connect(b);
        b.connect(g);
        g.connect(out);
        s.start(t, some() * 1.5);
        s.stop(t + long + 0.02);
    };
    const drop = (t, from, to, long, level) => { const o = tone(ctx, swell(ctx, [out, wet], t, level, 0.004, 0.01, long / 3), 'sine', from, t, end(t + long * 3)); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + long); };
    for (const { at, kind, long } of list) {
        if (at > seconds - 0.4) continue;
        if (kind === 'draw') stroke(at, Math.min(1.2, long), 2300, 0.17);
        // Letters are short strokes, one after another.
        else if (kind === 'write') for (let t = 0; t < long; t += 0.075) stroke(at + t, 0.055, 3600, 0.13);
        else if (kind === 'move') stroke(at, long, 620, 0.2);
        else if (kind === 'send') { drop(at, 420, 760, 0.12, 0.1); drop(at + long * 0.92, 760, 500, 0.08, 0.13); }
        else if (kind === 'mark') drop(at, 900, 640, 0.04, 0.09);
    }
    return ctx.startRendering();
}
