// spells.js — what spells are heard by, each made of what it is: air torn
// open, fire, ice that cracks, a peal of thunder, small bells, a dome that
// hums. Each is heard once, but for hum(), which is a loop.
import { random } from "/lib/nature/noise.js";
import { filtered, level, white } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;
/** `x` with nothing at its ends, so that it begins and ends without a click. */
export const eased = (x, sr, s = 0.004) => { const n = Math.min(x.length >> 1, Math.ceil(s * sr)); for (let i = 0; i < n; i++) { x[i] *= i / n; x[x.length - 1 - i] *= i / n; } return x; };
/** Noise let through about `hz(t)`, `q` narrow, as loud as `loud(t)` has it, t from 0 to 1. */
export function swept(n, sr, rnd, hz, q, loud) {
    const out = new Float32Array(n);
    let low = 0, band = 0;
    for (let i = 0; i < n; i++) {
        const t = i / n, f = 2 * Math.sin(Math.PI * Math.min(0.16, hz(t) / sr)), high = rnd() * 2 - 1 - low - band / q;
        band += f * high;
        low += f * band;
        out[i] = band * loud(t);
    }
    return out;
}
/** A bell of `hz` struck at sample `i`, its partials not quite in tune with it, dying in `s` seconds. */
export function bell(out, sr, i, hz, s, gain, partials = [[1, 1], [2.76, 0.45], [5.4, 0.22]]) {
    for (const [k, g] of partials) {
        const w = TAU * hz * k / sr, fall = Math.exp(-1 / (s / Math.sqrt(k) * sr)), n = Math.min(out.length - i, Math.ceil(6 * s / Math.sqrt(k) * sr));
        if (hz * k > 0.45 * sr) continue;
        for (let j = 0, e = g * gain; j < n; j++, e *= fall) out[i + j] += e * Math.sin(w * j) * Math.min(1, j / 60);
    }
}
export const add = (to, x, k = 1, at = 0) => { for (let i = 0; i < x.length && at + i < to.length; i++) to[at + i] += k * x[i]; return to; };

/** Force let go of: a tone that falls into a rush of air. */
export function cast(sr, seed) {
    const n = Math.round(0.55 * sr), rnd = random(seed * 31 + 7), out = swept(n, sr, rnd, (t) => 500 + 3800 * Math.exp(-5 * t), 2.2, (t) => Math.min(1, 14 * t) * Math.exp(-5 * t));
    for (let i = 0, a = 0, b = 0; i < n; i++) { const t = i / n, hz = 210 + 900 * Math.exp(-7 * t); a += TAU * hz / sr; b += TAU * 1.505 * hz / sr; out[i] += (0.3 * Math.sin(a + 1.4 * Math.sin(b)) + 0.16 * Math.sin(b)) * Math.min(1, 40 * t) * Math.exp(-6 * t); }
    return eased(level(out, 0.13), sr);
}
/** Fire that takes: a soft thump of air, and a roar that dies into crackling. */
export function whoof(sr, seed) {
    const n = Math.round(1.5 * sr), rnd = random(seed * 31 + 8), out = swept(n, sr, rnd, (t) => 190 + 900 * Math.exp(-6 * t), 0.9, (t) => Math.min(1, 25 * t) * Math.exp(-4.2 * t));
    for (let k = 0; k < 46; k++) { const i = Math.floor((0.08 + 0.85 * rnd() ** 0.8) * n), m = Math.ceil(0.004 * sr), g = 0.5 * rnd() ** 2 * (1 - i / n); for (let j = 0; j < m && i + j < n; j++) out[i + j] += g * (rnd() * 2 - 1) * Math.exp(-6 * j / m); }
    return eased(level(out, 0.12), sr);
}
/** A blast: the crack of it, the blow in one's chest, and what rolls away. */
export function boom(sr, seed) {
    const n = Math.round(2.1 * sr), rnd = random(seed * 31 + 9), out = swept(n, sr, rnd, (t) => 70 + 1500 * Math.exp(-16 * t), 0.8, (t) => Math.exp(-5.5 * t) + 0.18 * Math.exp(-2 * t));
    for (let i = 0, a = 0; i < n; i++) { const s = i / sr; a += TAU * (34 + 85 * Math.exp(-17 * s)) / sr; out[i] = Math.tanh(1.5 * (out[i] * (1 + 5 * Math.exp(-90 * s)) + 1.25 * Math.sin(a) * Math.exp(-5 * s))); }
    return eased(level(out, 0.16), sr, 0.0007);
}
/** Thunder close by: it tears, it strikes, and it goes off round the hills. */
export function thunder(sr, seed) {
    const n = Math.round(4.6 * sr), rnd = random(seed * 31 + 10), out = new Float32Array(n);
    // (Each bend of the bolt is heard when its sound gets here: the near ones at once and sharp, the far ones late and dull.)
    for (let k = 0; k < 64; k++) {
        const far = k < 9 ? 0.03 * rnd() : rnd() ** 1.7, at = Math.floor((far * 2.6 + 0.02 * rnd()) * sr), m = Math.ceil((0.006 + 0.09 * far) * sr), g = (1 - 0.82 * far) * (0.3 + 0.7 * rnd());
        let low = 0;
        for (let j = 0; j < m * 5 && at + j < n; j++) { low += (rnd() * 2 - 1 - low) * (0.75 * (1 - far) ** 3 + 0.03); out[at + j] += g * low * Math.exp(-j / m) * (1 + 3 * far) * Math.min(1, j / (1 + 0.8 * far * m)); }
    }
    add(out, swept(n, sr, rnd, (t) => 60 + 130 * Math.exp(-3 * t), 0.9, (t) => 0.95 * Math.min(1, 16 * t) * Math.exp(-2.3 * t) * (1 - t)));
    for (let i = 0; i < n; i++) out[i] = Math.tanh(1.7 * out[i]);
    return eased(level(out, 0.15), sr, 0.0005);
}
/** Ice that comes over something: it cracks, and rings like thin glass. */
export function ice(sr, seed) {
    const n = Math.round(1.7 * sr), rnd = random(seed * 31 + 11), out = swept(n, sr, rnd, (t) => 5200 - 2600 * t, 1.4, (t) => 0.25 * Math.min(1, 8 * t) * Math.exp(-4 * t));
    for (let k = 0; k < 60; k++) { const t = 0.6 * rnd() ** 1.6; bell(out, sr, Math.floor(t * n), 1900 + 4200 * rnd(), 0.015 + 0.07 * rnd(), 0.3 * (1 - t) * rnd(), [[1, 1], [1.83, 0.6]]); }
    for (const [hz, at] of [[1318, 0.05], [1975, 0.11], [2637, 0.2]]) bell(out, sr, Math.floor(at * sr), hz, 0.3, 0.1);
    return eased(level(out, 0.08), sr);
}
/** A gust that goes by. */
export function gust(sr, seed) {
    const n = Math.round(1.6 * sr), rnd = random(seed * 31 + 12);
    return eased(level(swept(n, sr, rnd, (t) => 240 + 950 * Math.sin(Math.PI * Math.min(1, 1.5 * t)) ** 2, 1.1, (t) => Math.sin(Math.PI * t ** 0.6) ** 2), 0.12), sr, 0.02);
}
/** Small bells, one after the other, up: a charm, something that goes or comes back. */
export function chime(sr, seed) {
    const n = Math.round(2.4 * sr), rnd = random(seed * 31 + 13), out = new Float32Array(n), notes = [0, 2, 4, 7, 9, 12, 14, 16, 19, 24].map((k) => 659 * 2 ** (k / 12));
    notes.forEach((hz, i) => bell(out, sr, Math.floor((0.075 * i + 0.02 * rnd()) * sr), hz, 0.45, 0.5 * (0.7 + 0.3 * rnd())));
    return eased(level(out, 0.07), sr);
}
/** Stars that burst: the report, and what crackles after it as they fall. */
export function stars(sr, seed) {
    const n = Math.round(2.6 * sr), rnd = random(seed * 31 + 14), out = new Float32Array(n);
    add(out, boom(sr, seed + 3).subarray(0, n), 0.8);
    for (let k = 0; k < 210; k++) { const t = 0.12 + 0.75 * rnd() ** 0.7, i = Math.floor(t * n), m = Math.ceil((0.001 + 0.004 * rnd()) * sr), g = 0.75 * rnd() * (1 - t); for (let j = 0; j < 4 * m && i + j < n; j++) out[i + j] += g * (rnd() * 2 - 1) * Math.exp(-j / m); }
    return eased(level(out, 0.11), sr, 0.0007);
}
/** A firework going up: it whistles, higher and then lower, over a hiss. */
export function rise(sr, seed) {
    const n = Math.round(1.1 * sr), rnd = random(seed * 31 + 15), out = swept(n, sr, rnd, () => 2600, 0.9, (t) => 0.3 * Math.min(1, 12 * t) * (1 - t));
    for (let i = 0, a = 0; i < n; i++) { const t = i / n; a += TAU * (900 + 1500 * Math.sin(0.62 * Math.PI * t)) / sr; out[i] += 0.16 * Math.sin(a + 0.5 * Math.sin(0.5 * a)) * Math.min(1, 12 * t) * (1 - t); }
    return eased(level(out, 0.06), sr);
}
/** Tones of `hz` that beat with one another, whole over their loop: a dome, or what holds a thing up. */
export function hum(sr, seed, { hz = 110, seconds = 4, airy = 0.2 } = {}) {
    const n = Math.round(seconds * sr), rnd = random(seed * 31 + 16), out = new Float32Array(n);
    for (const [k, g] of [[1, 1], [1.5, 0.6], [2, 0.5], [3.01, 0.26], [4.02, 0.14]]) for (const off of [-1, 1]) { const w = TAU * (Math.round(hz * k * seconds) + off) / n, p = rnd() * TAU; for (let i = 0; i < n; i++) out[i] += g * Math.sin(w * i + p); }
    const air = filtered(white(n, rnd), sr, 'band', 1400, 1.2);
    return level(add(out, level(air, 1), airy), 0.08);
}
