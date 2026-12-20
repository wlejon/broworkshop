// knocks.js — what is heard when one thing meets another, or somebody blows or
// pulls something: each by what it is made of and how that rings (world.sound).
// Those of one sort differ a little from each other, by their seed.
import { random } from "/lib/nature/noise.js";
import { level } from "/lib/nature/voices.js";
import { add, bell, eased, swept } from "./spells.js";

const TAU = 2 * Math.PI;
const of = (sr, s) => new Float32Array(Math.round(s * sr));
/** Modes of something struck at once: [times hz, how loud, s it rings]. */
const struck = (out, sr, hz, modes, at = 0, gain = 1) => { for (const [k, g, s] of modes) bell(out, sr, at, hz * k, s, g * gain, [[1, 1]]); return out; };
/** A knock's own edge: `ms` of noise, dull or sharp. */
const edge = (sr, rnd, ms, hz, gain) => swept(Math.round(ms * sr / 1000), sr, rnd, () => hz, 0.9, (t) => gain * (1 - t) ** 2);

/** `out`, its last `part` going down to nothing, for what still rings at its end. */
const fades = (out, part = 0.4) => { const n = Math.floor(part * out.length); for (let i = 0; i < n; i++) out[out.length - 1 - i] *= (i / n) ** 1.5; return out; };

/** A great gong: low at first, then its shimmer swells and dies away slowly. */
export function gong(sr, seed) {
    const rnd = random(seed * 17 + 1), out = of(sr, 7), base = 92 * (0.97 + 0.06 * rnd());
    for (const [k, g, s, late] of [[1, 1, 2.6, 0], [1.51, 0.7, 2.2, 0.01], [2.03, 0.8, 2, 0.03], [2.71, 0.55, 1.8, 0.08], [3.42, 0.5, 1.6, 0.12], [4.3, 0.42, 1.4, 0.18], [5.27, 0.36, 1.2, 0.2], [6.9, 0.28, 0.95, 0.24], [8.8, 0.26, 1, 0.26], [11.3, 0.22, 0.9, 0.28], [14.6, 0.2, 0.8, 0.3], [18.9, 0.17, 0.7, 0.32], [23.7, 0.14, 0.6, 0.33], [30.1, 0.11, 0.5, 0.34], [38.3, 0.08, 0.4, 0.34]]) for (const off of [-1, 1]) {
        // (Each mode is two that beat, and the high ones take a while to wake.)
        const w = TAU * base * k * (1 + off * 0.0016 * (1 + rnd())) / sr, p = rnd() * TAU;
        for (let i = 0; i < out.length; i++) { const t = i / sr; out[i] += 0.5 * g * Math.sin(w * i + p) * Math.exp(-t / s) * (late ? 1 - Math.exp(-t / late) : Math.min(1, t / 0.006)); }
    }
    add(out, edge(sr, rnd, 45, 300, 1.6));
    return eased(level(fades(out), 0.11), sr, 0.002);
}
/** A cast bell, its hum under it. */
export function toll(sr, seed) {
    const rnd = random(seed * 17 + 2), out = of(sr, 5), hz = 392 * (0.97 + 0.06 * rnd());
    struck(out, sr, hz, [[0.5, 0.45, 2.2], [1, 0.9, 1.5], [1.19, 0.6, 1.2], [1.5, 0.35, 0.9], [2, 1, 0.8], [2.51, 0.3, 0.5], [3.01, 0.35, 0.4], [4.1, 0.25, 0.25], [5.4, 0.15, 0.15]]);
    add(out, edge(sr, rnd, 8, 3200, 0.7));
    return eased(level(fades(out, 0.6), 0.1), sr, 0.001);
}
/** Wood struck on wood. */
export function knock(sr, seed) {
    const rnd = random(seed * 17 + 3), out = of(sr, 0.35);
    struck(out, sr, 290 * (0.85 + 0.3 * rnd()), [[1, 1, 0.035], [2.3, 0.6, 0.022], [3.9, 0.35, 0.014], [6.1, 0.2, 0.008]]);
    add(out, edge(sr, rnd, 6, 1900, 0.9));
    return eased(level(out, 0.1), sr, 0.0005);
}
/** Iron on iron. */
export function clank(sr, seed) {
    const rnd = random(seed * 17 + 4), out = of(sr, 1.3);
    struck(out, sr, 610 * (0.8 + 0.4 * rnd()), [[1, 0.7, 0.24], [1.58, 1, 0.2], [2.24, 0.8, 0.17], [2.92, 0.7, 0.13], [4.16, 0.5, 0.1], [5.43, 0.45, 0.07], [6.79, 0.35, 0.05], [9.2, 0.2, 0.03]]);
    add(out, edge(sr, rnd, 5, 4200, 1.2));
    return eased(level(fades(out), 0.1), sr, 0.0005);
}
/** Something heavy that falls on earth. */
export function thud(sr, seed) {
    const rnd = random(seed * 17 + 5), out = of(sr, 0.6);
    for (let i = 0, a = 0; i < out.length; i++) { const t = i / sr; a += TAU * (48 + 60 * Math.exp(-40 * t)) / sr; out[i] = Math.sin(a) * Math.exp(-13 * t); }
    add(out, edge(sr, rnd, 70, 210, 1.5));
    return eased(level(out, 0.13), sr, 0.001);
}
/** A drum of skin. */
export function drum(sr, seed) {
    const rnd = random(seed * 17 + 6), out = of(sr, 0.9);
    for (let i = 0, a = 0; i < out.length; i++) { const t = i / sr; a += TAU * (88 + 34 * Math.exp(-30 * t)) / sr; out[i] = Math.sin(a) * Math.exp(-6.5 * t); }
    struck(out, sr, 88, [[1.59, 0.4, 0.09], [2.14, 0.3, 0.07], [2.65, 0.2, 0.05]]);
    add(out, edge(sr, rnd, 14, 900, 0.7));
    return eased(level(out, 0.13), sr, 0.001);
}
/** A catch that drops, a latch, a clock's tick. */
export function click(sr, seed) {
    const rnd = random(seed * 17 + 7), out = of(sr, 0.09);
    struck(out, sr, 2300 * (0.85 + 0.3 * rnd()), [[1, 1, 0.006], [1.7, 0.6, 0.004]]);
    struck(out, sr, 1700, [[1, 0.7, 0.005]], Math.round(0.013 * sr));
    return eased(level(out, 0.06), sr, 0.0003);
}
/** Dry wood under strain: it sticks and slips, faster and then slower. */
export function creak(sr, seed) {
    const rnd = random(seed * 17 + 8), out = of(sr, 1.2);
    for (let t = 0.02; t < 1.05;) { const u = t / 1.1; struck(out, sr, 520 * (0.95 + 0.1 * rnd()) * (1 + 0.5 * u), [[1, 1, 0.01], [2.1, 0.7, 0.008], [3.7, 0.5, 0.005]], Math.round(t * sr), Math.sin(Math.PI * u) * (0.6 + 0.4 * rnd())); t += (0.011 + 0.03 * (2 * u - 1) ** 2) * (0.85 + 0.3 * rnd()); }
    return eased(level(out, 0.07), sr, 0.002);
}
/** Something goes into the water: the slap, the hole it leaves closing, and drops that fall back. */
export function splash(sr, seed) {
    const n = Math.round(1.5 * sr), rnd = random(seed * 17 + 9), out = swept(n, sr, rnd, (t) => 900 + 2400 * Math.exp(-5 * t), 0.8, (t) => Math.min(1, 60 * t) * (Math.exp(-9 * t) + 0.16 * Math.exp(-3 * t)));
    for (let k = 0; k < 26; k++) drop(out, sr, Math.floor((0.12 + 1.1 * rnd() ** 1.4) * sr), 420 + 1900 * rnd() ** 2, 0.35 * rnd());
    drop(out, sr, Math.round(0.09 * sr), 190, 1.1, 0.05);
    return eased(level(out, 0.11), sr, 0.001);
}
/** A bubble: its note goes up as it closes. */
function drop(out, sr, at, hz, gain, s = 0.014) { const n = Math.min(out.length - at, Math.ceil(5 * s * sr)); for (let j = 0, a = 0; j < n; j++) { const t = j / sr; a += TAU * hz * (1 + 5 * t / (10 * s)) / sr; out[at + j] += gain * Math.sin(a) * Math.exp(-t / s) * Math.min(1, j / 30); } }
export function pop(sr, seed) {
    const rnd = random(seed * 17 + 10), out = of(sr, 0.25);
    drop(out, sr, 0, 330 * (0.8 + 0.5 * rnd()), 1, 0.022);
    return eased(level(out, 0.07), sr, 0.001);
}
/** Something blown or sounded at `notes`, [times hz, how loud], for `s` seconds: each with `rich` harmonics, and a breath of air. */
function blown(sr, rnd, { hz, notes, s, rich, air, rise = 0.05, bend = 0 }) {
    const out = of(sr, s + 0.12);
    for (const [k, g] of notes) for (let h = 1; h <= 14 && hz * k * h < 0.42 * sr; h++) {
        const part = g * rich ** (h - 1) / Math.sqrt(h), p = rnd() * TAU;
        for (let i = 0, a = p; i < out.length; i++) { const t = i / sr; a += TAU * hz * k * h * (1 - bend * Math.exp(-t / 0.05) + 0.003 * Math.sin(TAU * 5.2 * t)) / sr; out[i] += part * Math.sin(a) * Math.min(1, t / (rise * (1 + 0.12 * h))) * Math.min(1, Math.max(0, (s + 0.1 - t) / 0.1)); }
    }
    return add(out, swept(out.length, sr, rnd, () => 2.2 * hz, 1, (t) => air * Math.min(1, 12 * t) * (1 - t)));
}
/** A hunting horn. */
export const horn = (sr, seed) => eased(level(blown(sr, random(seed * 17 + 11), { hz: 220, notes: [[1, 1]], s: 1.7, rich: 0.74, air: 0.12, rise: 0.06, bend: 0.06 }), 0.11), sr, 0.004);
/** A steam whistle of three notes. */
export const whistle = (sr, seed) => eased(level(blown(sr, random(seed * 17 + 12), { hz: 370, notes: [[1, 1], [1.26, 0.8], [1.5, 0.8]], s: 1.5, rich: 0.4, air: 0.9, rise: 0.09, bend: 0.1 }), 0.11), sr, 0.004);
/** A motor horn: two reeds. */
export const toot = (sr, seed) => eased(level(blown(sr, random(seed * 17 + 13), { hz: 349, notes: [[1, 1], [1.26, 0.9]], s: 0.45, rich: 0.86, air: 0.04, rise: 0.012 }), 0.11), sr, 0.004);
