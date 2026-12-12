// voices.js — the clockroom's own sounds, made sample by sample (choir.js): an
// escapement's tick in each clock's case, a bell, a gong, a cuckoo's two
// pipes, and how the room answers.
import { random, smooth } from "/lib/nature/noise.js";
import { filtered, level, peaked } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;

/**
 * What each kind of clock is, as a tooth lands in it: a case with many notes
 * of its own, none held, about `box` Hz and up to `top`; how many cycles each
 * is heard for (`dead`, the more wood the fewer); how much of it is the
 * movement's `metal`, and how sharp the blow.
 */
const CASES = {
    great: { box: 280, top: 5500, dead: 3, metal: 0.16, sharp: 0.9 },
    deep: { box: 420, top: 6000, dead: 3, metal: 0.18, sharp: 0.9 },
    plain: { box: 620, top: 6500, dead: 4, metal: 0.16, sharp: 1.0 },
    light: { box: 780, top: 6000, dead: 3, metal: 0.08, sharp: 1.0 },
    stone: { box: 1150, top: 8000, dead: 8, metal: 0.3, sharp: 0.8 },
    skeleton: { box: 1500, top: 9500, dead: 11, metal: 0.5, sharp: 1.0 },
    watch: { box: 3600, top: 11000, dead: 9, metal: 0.4, sharp: 1.2 },
};

/** One kind's notes, the same each time it beats: [Hz, how loud, how long (s)]. */
function notes({ box, top, dead, metal }, rnd) {
    const all = [];
    for (let hz = box * 0.62; hz < top; hz *= 1.06 + 0.13 * rnd()) {
        const off = Math.log2(hz / box);
        all.push([hz, (0.35 + rnd()) * Math.exp(-0.5 * (off / (off < 0 ? 0.5 : 1.5)) ** 2), dead * (0.6 + 0.8 * rnd()) / (Math.PI * hz)]);
    }
    for (let k = 0; k < 5; k++) { const hz = 2300 + 5200 * rnd(); all.push([hz, metal * (0.1 + 0.25 * rnd()), 0.012 + 0.03 * rnd()]); }
    return all;
}

/** One landing of a tooth, laid into `out` at `from`. */
function landing(out, sr, from, rings, sharp, loud, rnd, pitch) {
    for (const [hz, g, long] of rings) {
        const w = TAU * hz * pitch / sr, gain = 0.5 * loud * g * (0.6 + 0.8 * rnd()) * (rnd() < 0.5 ? -1 : 1);
        if (w > 2.8) continue;
        for (let i = 0, n = Math.min(out.length - from, Math.floor(7 * long * sr)); i < n; i++) out[from + i] += gain * Math.sin(w * i) * Math.exp(-i / (long * sr));
    }
    let low = 0;
    const tau = 0.0008 * sr / sharp;
    for (let i = 0; i < 8 * tau && from + i < out.length; i++) { const v = rnd() * 2 - 1; low += 0.5 * (v - low); out[from + i] += 0.9 * loud * sharp * low * Math.exp(-i / tau); }
}

/**
 * A tick (or, with `tock`, its answer, a little lower): the tooth drops on the
 * pallet, the wheel recoils, and the lock settles, three small blows in some
 * hundredths of a second.
 */
export function tick(sr, seed, kind, tock = false) {
    const of = CASES[kind], rings = notes(of, random(Object.keys(CASES).indexOf(kind) * 97 + (tock ? 12 : 11))), rnd = random(seed), out = new Float32Array(Math.round(sr * 0.5)), pitch = tock ? 0.93 : 1, at = (s) => Math.floor(s * sr);
    landing(out, sr, at(0.002), rings, of.sharp, 0.3, rnd, pitch);
    landing(out, sr, at(0.009 + 0.004 * rnd()), rings, of.sharp, 1, rnd, pitch);
    landing(out, sr, at(0.022 + 0.010 * rnd()), rings, of.sharp, 0.25, rnd, pitch);
    if (rnd() < 0.6) landing(out, sr, at(0.045 + 0.02 * rnd()), rings, of.sharp, 0.08, rnd, pitch);
    return peaked(filtered(out, sr, 'high', 130), 0.8);
}

/** A watch going, or several: five ticks a second, round the loop. */
export function ticking(sr, seed, { seconds = 4, per = 5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), pitch = 0.9 + 0.2 * rnd(), { sharp } = CASES.watch, rings = notes(CASES.watch, rnd);
    for (let k = 0; k < seconds * per; k++) {
        const one = new Float32Array(Math.round(sr * 0.05));
        landing(one, sr, 1, rings, sharp, 0.5, rnd, pitch * (k & 1 ? 0.95 : 1));
        landing(one, sr, Math.floor(0.0065 * sr), rings, sharp, 1, rnd, pitch * (k & 1 ? 0.95 : 1));
        const from = Math.floor((k + (k & 1 ? 0.03 : 0)) / per * sr);
        for (let i = 0; i < one.length; i++) out[(from + i) % n] += one[i];
    }
    return peaked(out, 0.7);
}

/** A hammer on something that rings: its partials [ratio, how loud, how long (s)] over `hz`, each beating with its twin. */
function struck(sr, seed, hz, partials, seconds, knock) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    for (const [ratio, g, long] of partials) {
        const f = hz * ratio;
        if (f > sr * 0.45) continue;
        for (const s of [-1, 1]) {
            const w = TAU * (f + s * (0.25 + 0.5 * rnd())) / sr, ph = rnd() * TAU, a = g * (s > 0 ? 0.6 : 0.4);
            for (let i = 0; i < n; i++) out[i] += a * Math.sin(w * i + ph) * Math.exp(-i / (long * sr)) * Math.min(1, i / (0.0012 * sr));
        }
    }
    for (let i = 0; i < 0.012 * sr; i++) out[i] += knock * (rnd() * 2 - 1) * Math.exp(-i / (0.0018 * sr));
    const fade = Math.floor(0.2 * sr);
    for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
    return peaked(out, 0.7);
}

/** The long case clock's bell: a small cast dome, its hum under it. */
export const bell = (sr, seed) => struck(sr, seed, 740, [[0.5, 0.3, 2.6], [1, 0.6, 1.9], [1.19, 0.5, 1.5], [1.51, 0.42, 1.2], [2.01, 0.8, 1.1], [2.62, 0.5, 0.8], [3.01, 0.5, 0.7], [4.16, 0.5, 0.5], [5.43, 0.4, 0.34], [6.8, 0.32, 0.22], [8.2, 0.25, 0.15], [10.1, 0.18, 0.09]], 5.5, 0.6);

/** The mantel clock's gong: a coil of steel, low and long, no note of it sure. */
export const gong = (sr, seed) => struck(sr, seed, 196, [[1, 0.8, 2.2], [1.63, 0.5, 2.0], [2.41, 0.65, 1.7], [3.37, 0.5, 1.3], [4.53, 0.4, 0.9], [5.9, 0.28, 0.6], [7.5, 0.2, 0.4], [9.4, 0.12, 0.24]], 5.5, 0.25);

/** Cuckoo: two wooden pipes, a third apart, each blown by a small bellows that falls shut. */
export function cuckoo(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 1.05), out = new Float32Array(n), breath = new Float32Array(n);
    for (const [at, long, hz] of [[0.02, 0.24, 665], [0.40, 0.36, 528]]) {
        let ph = 0;
        for (let i = 0, m = Math.floor(long * sr), from = Math.floor(at * sr); i < m; i++) {
            const u = i / m, env = smooth(0, 0.12, u) * smooth(1, 0.72, u);
            ph += TAU * hz * (1 - 0.018 * u + 0.012 * (1 - smooth(0, 0.1, u))) / sr;
            out[from + i] += env * (Math.sin(ph) + 0.10 * Math.sin(2 * ph + 0.4) + 0.16 * Math.sin(3 * ph + 1) + 0.04 * Math.sin(5 * ph));
            breath[from + i] += (rnd() * 2 - 1) * env * (0.5 + Math.exp(-u * 25));
        }
        // (The bellows' lid lands.)
        const shut = Math.floor((at + long + 0.015) * sr);
        for (let i = 0; i < 0.04 * sr && shut + i < n; i++) out[shut + i] += 0.12 * Math.sin(TAU * 240 * i / sr) * Math.exp(-i / (0.007 * sr));
    }
    const air = filtered(breath, sr, 'band', 1500, 0.8);
    for (let i = 0; i < n; i++) out[i] += 0.14 * air[i];
    return peaked(out, 0.6);
}

/**
 * A small stir of the room's own: wood that gives as the air cools, by stick
 * and slip, grain catching and letting go some 40 times a second and quicker
 * to 120 as it goes, a little slower again at its end, each slip ringing the
 * board's low modes. (Slips 30 a second and fewer were heard as a helicopter's
 * beat; a short one, ringing higher, as a cat purring.)
 */
export function creak(sr, seed, { long = 1.5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * (long + 0.2)), slips = new Float32Array(n), out = new Float32Array(n);
    for (let t = 0.01; t < long;) {
        const u = t / long, rate = (40 + 80 * Math.sin(0.5 * Math.PI * Math.min(1, u / 0.7))) * (1 - Math.max(0, u - 0.7));
        slips[Math.floor(t * sr)] += Math.sin(Math.PI * u) ** 0.5 * (0.6 + 0.8 * rnd());
        t += (1 / rate) * (1 + 0.25 * (rnd() - 0.5));
    }
    for (const [hz, tau, g] of [[260, 0.006, 1], [640, 0.003, 0.5], [1400, 0.0015, 0.2]]) {
        const r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(TAU * hz / sr);
        let y1 = 0, y2 = 0;
        for (let i = 0; i < n; i++) { const y = slips[i] + c * y1 - r * r * y2; y2 = y1; y1 = y; out[i] += g * y; }
    }
    return peaked(filtered(out, sr, 'low', 3500), 0.5);
}

/** The room's answer: walls a step or two away, much wood and cloth, gone in a third of a second. */
export function chamber(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 0.7), out = new Float32Array(n);
    for (const [ms, g] of [[4.1, 0.6], [6.7, -0.5], [9.8, 0.42], [12.9, 0.36], [15.2, -0.32], [19.7, 0.26], [24.3, 0.2]]) out[Math.floor(ms / 1000 * sr)] += g;
    let dull = 0;
    for (let i = Math.floor(0.008 * sr); i < n; i++) {
        const t = i / sr, k = 0.12 + 0.6 * Math.exp(-t * 9);
        dull += k * ((rnd() * 2 - 1) - dull);
        out[i] += 0.16 * dull * Math.exp(-t / 0.075);
    }
    let sum = 0;
    for (const v of out) sum += v * v;
    for (let i = 0; i < n; i++) out[i] /= Math.sqrt(sum);
    return out;
}

/**
 * Rain on the window, heard from within: `drops` a second, each a soft tap on
 * a small pane held in putty, which answers low and shortly with a few notes
 * of its own; the most of them faint.
 */
export function taps(sr, seed, { seconds = 13, drops = 34 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    const panes = Array.from({ length: 9 }, () => { const hz = 210 + 170 * rnd(); return [1, 1.83, 2.61, 3.9, 5.7].map((r, i) => [hz * r * (0.97 + 0.06 * rnd()), 1 / (1 + 0.4 * i), 0.0065 / (1 + 0.45 * i)]); });
    for (let k = 0; k < drops * seconds; k++) {
        const from = Math.floor(rnd() * n), loud = 0.12 + rnd() ** 5, soft = 0.0005 + 0.0007 * rnd();
        for (const [hz, g, long] of panes[Math.floor(rnd() * panes.length)]) {
            const w = TAU * hz / sr, gain = loud * g * (0.5 + rnd()), m = Math.floor(5 * long * sr);
            for (let i = 0; i < m; i++) out[(from + i) % n] += gain * Math.sin(w * i) * Math.exp(-i / (long * sr)) * Math.min(1, i / (soft * sr));
        }
        // (And the little splash of it.)
        let low = 0;
        for (let i = 0, m = Math.floor(0.006 * sr); i < m; i++) { low += 0.35 * ((rnd() * 2 - 1) - low); out[(from + i) % n] += 1.3 * loud * low * Math.exp(-4 * i / m); }
    }
    return level(filtered(out, sr, 'low', 5200), 0.08);
}

/**
 * A cat's purr, heard close: its larynx shuts some 23 times a second, and
 * each time air is forced rough through it for most of the beat, which rings
 * its throat (120 Hz) and chest (400 Hz). A little quicker breathing in, and
 * swelling from nothing and back with each breath. (Clean thuds were heard
 * as a motorcycle; a rush of breath between the beats as static.)
 */
export function purr(sr, seed, { breaths = 5, seconds = 2.4, rate = 23 } = {}) {
    const rnd = random(seed), n = Math.round(sr * breaths * seconds), push = new Float32Array(n), out = new Float32Array(n);
    const swell = (t) => { const k = (t / seconds) % 1, inward = 0.45, s = k < inward ? k / inward : (k - inward) / (1 - inward); return Math.sin(Math.PI * s) ** 0.7; };
    for (let at = 0; at < n;) {
        const t = at / sr, going = ((t / seconds) % 1) < 0.45;
        const beat = Math.round(sr / (rate * (going ? 1.05 : 0.95) * (1 + 0.08 * (rnd() - 0.5)))), loud = swell(t) * (0.8 + 0.4 * rnd()), w = Math.round(0.6 * beat);
        for (let j = 0; j < w && at + j < n; j++) push[at + j] = loud * (rnd() * 2 - 1) * Math.sin(Math.PI * j / w);
        at += beat;
    }
    // Each ring a two-pole resonator on the push.
    for (const [hz, tau, gain] of [[120, 0.02, 1], [400, 0.008, 0.6]]) {
        const r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(TAU * hz / sr);
        let y1 = 0, y2 = 0;
        for (let i = 0; i < n; i++) { const y = push[i] + c * y1 - r * r * y2; y2 = y1; y1 = y; out[i] += gain * y; }
    }
    return level(out, 0.1);
}

/** A kettle kept just off the boil: small bubbles that shut again before they are up, close on each other's heels, and its lid's faint tremble. */
export function simmer(sr, seed, { seconds = 14, bubbles = 420 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), hiss = new Float32Array(n);
    for (let k = 0; k < bubbles * seconds; k++) {
        const from = Math.floor(rnd() * n), hz = 900 + 3200 * rnd() ** 2, w = TAU * hz / sr, tail = 1.4 / hz, loud = 0.15 + rnd() ** 4;
        for (let i = 0, m = Math.floor(5 * tail * sr); i < m; i++) out[(from + i) % n] += loud * Math.sin(w * i * (1 + 0.15 * i / m)) * Math.exp(-i / (tail * sr));
    }
    for (let i = 0; i < n; i++) hiss[i] = (rnd() * 2 - 1) * (1 + 0.4 * Math.sin(TAU * 3 * i / n) + 0.25 * Math.sin(TAU * 7 * i / n + 2));
    const body = level(filtered(filtered(hiss, sr, 'high', 300), sr, 'low', 1500), 1), top = level(out, 1);
    return level(top.map((v, i) => v + 0.8 * body[i]), 0.08);
}

/** The lane through the glass: a low breath of air and town, nothing in it one could name. */
export function lane(sr, seed, { seconds = 21 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) { a += 0.03 * ((rnd() * 2 - 1) - a); b += 0.02 * (a - b); out[i] = b; }
    const swell = (i) => 1 + 0.35 * Math.sin(TAU * 2 * i / n + 1) + 0.25 * Math.sin(TAU * 5 * i / n);
    for (let i = 0; i < n; i++) out[i] *= swell(i);
    // (Joined end to end over its first second.)
    const m = Math.floor(sr);
    for (let i = 0; i < m; i++) { const t = i / m; out[i] = out[i] * Math.sqrt(t) + out[n - m + i] * Math.sqrt(1 - t); }
    return level(filtered(out.slice(0, n - m), sr, 'high', 110), 0.1);
}
