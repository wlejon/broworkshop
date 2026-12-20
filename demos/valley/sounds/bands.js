// bands.js — what plays by itself in a room: a small band that swings, for a
// jukebox; a piano at a boogie; and the comb of a music box. Each is a loop
// without a seam, made sample by sample.
import { random } from "/lib/nature/noise.js";
import { filtered, level } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;
/** The twelve bars of a blues, the half tones each chord stands on; and the notes one sings over them. */
const BARS = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7], BLUES = [0, 3, 5, 6, 7, 10, 12, 15];
const LOW_F = 87.31, at12 = (half) => LOW_F * 2 ** (half / 12);

/** A loop of `beats`, each s long: { out, n, when(beat): the sample it begins at, put(i, v) }. */
function tape(sr, beats, s) {
    const n = Math.round(beats * s * sr), out = new Float32Array(n);
    return { out, n, when: (beat) => Math.round(beat * s * sr), put: (i, v) => { out[((i % n) + n) % n] += v; } };
}

/** What is struck rings at `f` Hz, dying to a third in `s` seconds, stopped after `held`: added to the tape from `from` on. */
function rings({ put }, sr, from, f, s, gain, held = 4 * s) {
    if (f > 0.45 * sr) return;
    const w = TAU * f / sr, r = Math.exp(-1 / (s * sr)), a = 2 * r * Math.cos(w), b = r * r, lasts = Math.round(Math.min(held, 5 * s) * sr), off = Math.round(0.04 * sr);
    for (let i = 0, y1 = 0, y2 = -Math.sin(w) / r; i < lasts + off; i++) {
        const y = a * y1 - b * y2;
        put(from + i, gain * y1 * (i > lasts ? 1 - (i - lasts) / off : 1));
        y2 = y1;
        y1 = y;
    }
}

/** A piano's string, `loud` 0 to 1, held s seconds: its partials a little sharp of whole, the high ones gone first; the louder the brighter. */
function key(on, sr, rnd, from, f, loud, held) {
    const long = 2.4 * (220 / f) ** 0.5;
    for (let h = 1; h <= 9; h++) rings(on, sr, from, f * h * Math.sqrt(1 + 0.0004 * h * h), long / (1 + 0.55 * h), 0.5 * loud * h ** -(1.9 - 0.8 * loud) * (h === 7 ? 0.4 : 1), held);
    // (Two strings to a key, not quite alike.)
    rings(on, sr, from, f * 1.0013, long / 1.6, 0.3 * loud, held);
    for (let i = 0, soft = 0; i < 0.012 * sr; i++) { soft += 0.3 * (rnd() * 2 - 1 - soft); on.put(from + i, 0.35 * loud * soft * (1 - i / (0.012 * sr))); }
}

/** Noise for `s` seconds from `from` on, bright (over a difference) or not. */
function hiss(on, sr, rnd, from, s, gain, bright) {
    const lasts = Math.round(5 * s * sr);
    for (let i = 0, was = 0, two = 0; i < lasts; i++) { const x = rnd() * 2 - 1, v = bright ? x - 2 * was + two : x; two = was; was = x; on.put(from + i, (bright ? 0.35 : 1) * gain * v * Math.exp(-i / (s * sr))); }
}

/** Tunes of two bars, sung thrice in a blues, the third otherwise: [{ at: in beats, to: how many, half }]. */
function phrase(rnd) {
    const starts = [[0, 0.667, 1, 1.667, 2.667, 4, 4.667], [0.667, 1, 2, 2.667, 3, 3.667], [0, 1, 1.667, 2, 3.667, 4], [0, 0.667, 1.667, 2.667, 3.667, 4, 5]][Math.floor(rnd() * 4)];
    let k = 2 + Math.floor(rnd() * 3);
    return starts.map((at, i) => { const last = i === starts.length - 1; k = last ? [0, 4, 6][Math.floor(rnd() * 3)] : Math.max(0, Math.min(7, k + [-2, -1, -1, 1, 1, 2][Math.floor(rnd() * 6)])); return { at, to: last ? 1.6 : 0.85 * (starts[i + 1] - at), half: BLUES[k] }; });
}

/** Four who swing a blues: a bass that walks, drums, a piano's chords, and a horn over them. */
export function band(sr, seed) {
    const rnd = random(seed * 353 + 11), s = 0.42, on = tape(sr, 48, s), { when, put } = on;
    BARS.forEach((chord, bar) => {
        const b = 4 * bar, next = BARS[(bar + 1) % 12], walk = bar % 2 ? [12, 10, 7, next - chord + (rnd() < 0.5 ? 1 : -1)] : [0, 4, 7, 9];
        walk.forEach((half, i) => { const f = at12(chord + half - (chord + half > 12 ? 12 : 0)) / 1; for (const [h, g, d] of [[1, 0.26, 0.45], [2, 0.24, 0.32], [3, 0.13, 0.18], [4, 0.07, 0.1]]) rings(on, sr, when(b + i), f * h, d, g, 0.95 * s); hiss(on, sr, rnd, when(b + i), 0.004, 0.12); });
        for (let i = 0; i < 4; i++) {
            // (The cymbal: every beat, and before the first and the third again.)
            for (const [at, g] of i % 2 ? [[0, 0.16], [0.667, 0.1]] : [[0, 0.11]]) { hiss(on, sr, rnd, when(b + i + at), 0.05, g, true); for (const f of [3170, 4410, 6230]) rings(on, sr, when(b + i + at), f, 0.16, 0.012); }
            if (i % 2) { hiss(on, sr, rnd, when(b + i), 0.045, 0.22); rings(on, sr, when(b + i), 196, 0.05, 0.2); } else for (let j = 0, p = 0; j < 0.2 * sr; j++) { p += (52 + 60 * Math.exp(-j / (0.012 * sr))) / sr; put(when(b + i) + j, 0.4 * Math.sin(TAU * p) * Math.exp(-j / (0.06 * sr))); }
        }
        const places = [[0, 1.667], [0.667, 2.667], [1.667, 3]][Math.floor(rnd() * 3)];
        for (const at of places) for (const half of [4, 10, 14]) key(on, sr, rnd, when(b + at), at12(chord + half + 12), 0.2, 0.22);
    });
    const a = phrase(rnd), other = phrase(rnd);
    [a, a, other].forEach((line, i) => { for (const { at, to, half } of line) horn(on, sr, rnd, when(16 * i + at), at12(half + 24), to * s, 0.62); });
    // (And answers itself in the gap.)
    [other, other, a].forEach((line, i) => { for (const { at, to, half } of line.slice(0, 4)) key(on, sr, rnd, when(16 * i + 8 + at), at12(half + 36), 0.5, to * s); });
    return level(filtered(on.out, sr, 'low', 7000), 0.1);
}

/** A saxophone's note: it is leant into from under, trembles as it is held, and has breath in it. */
function horn({ put }, sr, rnd, from, f, long, gain) {
    const lasts = Math.round((long + 0.04) * sr);
    for (let i = 0, p = 0, breath = 0; i < lasts; i++) {
        const t = i / sr, up = Math.min(1, t / 0.025) * Math.min(1, (lasts - i) / (0.045 * sr)), bright = 0.55 + 0.45 * Math.min(1, t / 0.06);
        p += f * (1 - 0.035 * Math.exp(-t / 0.03) + 0.007 * Math.min(1, Math.max(0, t - 0.15) / 0.2) * Math.sin(TAU * 5.4 * t)) / sr;
        let v = 0;
        for (let h = 1; h <= 8; h++) v += Math.sin(TAU * h * p) * [0.8, 1, 0.75, 0.55, 0.3, 0.22, 0.14, 0.1][h - 1] * bright ** (h - 1);
        breath += 0.4 * (rnd() * 2 - 1 - breath);
        put(from + i, 0.3 * gain * up * (v + 0.5 * breath));
    }
}

/** A piano alone, at a boogie: the left hand rolls in eighths, the right riffs over it. */
export function piano(sr, seed) {
    const rnd = random(seed * 419 + 5), s = 0.4, on = tape(sr, 48, s), { when } = on, lines = [phrase(rnd), phrase(rnd), phrase(rnd)];
    BARS.forEach((chord, bar) => {
        const down = chord > 4 ? -12 : 0;
        [0, 12, 4, 16, 7, 19, 9, 21].forEach((half, i) => key(on, sr, rnd, when(4 * bar + (i >> 1) + (i % 2 ? 0.64 : 0)), at12(chord + half + down), i % 2 ? 0.17 : 0.24, 0.3));
    });
    [0, 0, 1].forEach((k, i) => {
        for (const { at, to, half } of lines[k]) { key(on, sr, rnd, when(16 * i + at), at12(half + 36), 0.6, to * s); if (half > 4) key(on, sr, rnd, when(16 * i + at), at12(half + 33 - (half === 10 ? 2 : 1)), 0.22, to * s); }
        // (And three notes rolled over one another, where a line has ended.)
        for (let j = 0; j < 9; j++) key(on, sr, rnd, when(16 * i + 8 + lines[2][0].at + j * 0.333), at12([24, 28, 31][j % 3] + 12 + BARS[4 * i + 2]), 0.3, 0.16);
    });
    return level(on.out, 0.1);
}

/** A music box: the teeth of its comb, high and clear, plucked by the pins of a drum. `notes` is { melody, under, long }, `hz(step)` how high a step is. */
export function musicbox(sr, seed, { melody, under, long }, hz) {
    const rnd = random(seed * 523 + 7), s = 0.235, on = tape(sr, long, s), { when, put } = on;
    const tooth = (from, f, loud) => {
        for (const [k, g, d] of [[1, 1, 0.95], [2.003, 0.1, 0.4], [6.27, 0.22, 0.07], [17.5, 0.06, 0.02]]) rings(on, sr, from, k * f, d * (880 / f) ** 0.35, 0.4 * loud * g);
        // (The pin lets go of it.)
        for (let i = 0; i < 0.002 * sr; i++) put(from + i, 0.05 * (rnd() * 2 - 1));
    };
    const late = () => Math.round(0.006 * rnd() * sr);
    for (const { at, step, loud } of melody) tooth(when(at) + late(), 2 * hz(step), 0.55 + 0.45 * loud);
    for (const { at, step, loud } of under) tooth(when(at) + late(), 2 * hz(step), 0.6 * loud);
    return level(on.out, 0.1);
}
