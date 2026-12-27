// waters.js — water as it is heard close to: a stony brook, rain on one matter
// or another, and rain farther off. (Designed by ear by Neon, of Gemini.) Each
// is a loop without a seam, made of thousands of small bursts of noise that
// glide as they go: water, where a steady band of noise is only a hiss and a
// tone that rings a drain.
import { random } from "./noise.js";
import { drift, filtered, level, white } from "./voices.js";

const rmsOf = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length) || 1; };
const held = (v, least = 0) => Math.max(least, Math.min(1, v));

/**
 * One burst added to the loop `dst` at `from`, `len` samples long: noise
 * through a band that goes from f0 to f1 Hz, of the same strength whatever
 * they are. `skew`: the share of it that it rises for. (A q of 1.5 to 5.5 is
 * wet: over 7 it rings.)
 */
function grain(dst, sr, rnd, from, len, f0, f1, q, amp, skew = 0.22) {
    const n = dst.length;
    if (len < 4) return;
    let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0, norm = 0;
    const rise = Math.max(1, Math.min(len - 2, Math.floor(len * skew))), falls = len - rise, start = ((from % n) + n) % n;
    for (let m = 0; m < len; m++) {
        if ((m & 15) === 0) {
            const hz = Math.min(0.42 * sr, Math.max(32, f0 * (f1 / f0) ** (m / len))), g = Math.tan(Math.PI * hz / sr), k = 1 / q;
            a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
            norm = 1 / Math.sqrt(Math.max(1e-5, g * q));
        }
        const env = m < rise ? Math.sin(0.5 * Math.PI * m / rise) : (1 - (m - rise) / falls) ** 1.8;
        const x = rnd() * 2 - 1, v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
        dst[(start + m) % n] += amp * env * v1 * norm;
    }
}

/**
 * A length of a stony brook a step or two away: the low body of the current,
 * hollow sloshes where it turns over the stones, the chatter of a riffle, and
 * fine splashes off their lips, all of them surging together in three places.
 * `big` 0..1 is how much water goes over, `stones` 0..1 how broken it is: a
 * smooth run, or a chute between boulders.
 */
export function brook(sr, seed, { big = 0.5, stones = 0.5, seconds = 15 } = {}) {
    const b = held(big), s = held(stones), rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);

    // Its body, in bands that each move by themselves.
    const bed = new Float32Array(n), BANDS = 4, low = 105 - 40 * b, high = 2200 + 2600 * s, depth = 0.25 + 0.25 * s;
    for (let k = 0; k < BANDS; k++) {
        const u = k / (BANDS - 1), hz = low * (high / low) ** u * (0.92 + 0.16 * rnd()), band = level(filtered(white(n, rnd), sr, 'band', hz, 0.85), 1);
        const slow = drift(n, sr, rnd, 0.45 + 1.2 * u), med = drift(n, sr, rnd, 1.4 + 2.8 * u), tilt = 10 ** ((-(9 - 3.5 * s) * u * 1.5 + (u < 0.35 ? 3 * b - 1.5 : 0)) / 20);
        for (let i = 0; i < n; i++) bed[i] += tilt * band[i] * (1 - depth + depth * (0.65 * slow(i) + 0.35 * med(i)) * 1.6);
    }

    const surges = Array.from({ length: 3 }, (_, e) => ({ wave: drift(n, sr, rnd, (0.55 + 0.75 * s) * (0.75 + 0.45 * e)), fast: drift(n, sr, rnd, 1.8 + 1.4 * rnd()), bias: 0.82 + 0.36 * rnd() }));

    const slosh = new Float32Array(n);
    for (let k = 0, many = Math.round(seconds * (38 + 58 * s) * (0.72 + 0.52 * b)); k < many; k++) {
        const at = Math.floor(rnd() * n), sg = surges[k % 3], push = (0.35 + 0.65 * sg.wave(at)) * (0.7 + 0.3 * sg.fast(at));
        if (rnd() > push ** (0.8 + 0.8 * s)) continue;
        const f0 = (130 + 65 * (1 - b)) * sg.bias * ((1400 / 160) ** (rnd() ** 1.25)), glide = rnd() < 0.55 ? 0.64 + 0.24 * rnd() : 1.10 + 0.26 * rnd();
        const len = Math.floor(sr * (0.028 + 0.082 * rnd() ** 1.4) * (0.85 + 0.35 * b)), amp = push * (0.4 + 0.6 * rnd() ** 1.6) * (f0 < 400 ? 1.25 : 0.9);
        grain(slosh, sr, rnd, at, len, f0, f0 * glide, 1.9 + 1.7 * rnd(), amp, 0.24);
    }

    // (Bubbles that close go up.)
    const chatter = new Float32Array(n);
    for (let k = 0, many = Math.round(seconds * (110 + 270 * s) * (0.8 + 0.4 * b)); k < many; k++) {
        const at = Math.floor(rnd() * n), sg = surges[k % 3], push = (0.25 + 0.75 * sg.wave(at)) * (0.5 + 0.5 * sg.fast(at));
        if (rnd() > push ** (0.9 + 0.7 * s)) continue;
        const f0 = (580 + 180 * s) * ((4600 / 650) ** (rnd() ** 1.15)), len = Math.floor(sr * (0.005 + 0.015 * rnd() ** 1.4)), amp = push * (0.35 + 0.65 * rnd() ** 1.8);
        // (Under a q of 2, or going down, they are dry, and the brook is heard as rain on leaves.)
        grain(chatter, sr, rnd, at, len, f0, f0 * (1.12 + 0.22 * rnd()), 2.8 + 2.1 * rnd(), amp, 0.2);
    }

    const spray = new Float32Array(n);
    for (let k = 0, many = Math.round(seconds * (85 + 230 * s)); k < many; k++) {
        const at = Math.floor(rnd() * n), push = 0.3 + 0.7 * surges[k % 3].wave(at);
        if (rnd() > push ** 1.1) continue;
        const f0 = 1800 * ((6500 / 1800) ** rnd()), len = Math.floor(sr * (0.003 + 0.008 * rnd() ** 1.3));
        grain(spray, sr, rnd, at, len, f0, f0 * (0.74 + 0.18 * rnd()), 1.4 + 1.1 * rnd(), push * (0.35 + 0.65 * rnd() ** 1.7), 0.16);
    }

    const w = [[bed, 0.48 - 0.15 * s], [slosh, (0.52 + 0.48 * s) * (0.75 + 0.5 * b)], [chatter, 0.34 + 0.56 * s], [spray, 0.10 + 0.28 * s]];
    for (const [part, share] of w) { const g = share / rmsOf(part); for (let i = 0; i < n; i++) out[i] += g * part[i]; }
    return level(out, 0.1);
}

/** What the drops past counting are on each matter: bands of [Hz, q, share]; and how many a second are heard apart, from a light rain to a hard one. */
const MATTERS = {
    tarmac: { bed: [[420, 0.8, 0.28], [2100, 0.7, 0.75], [5200, 0.65, 0.72]], drops: [140, 360] },
    gravel: { bed: [[480, 0.8, 0.58], [1650, 0.75, 0.80], [3800, 0.7, 0.42]], drops: [115, 310] },
    grass: { bed: [[380, 0.8, 0.52], [1250, 0.75, 0.85], [2700, 0.7, 0.34]], drops: [95, 260] },
    puddle: { bed: [[380, 0.8, 0.32], [1500, 0.75, 0.72], [4400, 0.65, 0.76]], drops: [105, 290] },
};
/** One drop of `size` 0..1 on each: `add(after s, long s, Hz, glide, q, share, skew)`. */
const DROPS = {
    // A smack on a film of water, and under a heavy one the ground.
    tarmac(rnd, size, add) {
        add(0, 0.0022 + 0.005 * size, 1000 * ((5200 / 1000) ** rnd()), 0.72 + 0.18 * rnd(), 1.0 + 0.8 * rnd(), 1, 0.16);
        // (And the water it threw up comes down about it: without, it is dry, a tick on paper.)
        if (size > 0.45) add(0.003 + 0.009 * rnd(), 0.010 + 0.018 * rnd(), 800 + 1700 * rnd(), 0.75 + 0.15 * rnd(), 0.9 + 0.5 * rnd(), 0.4, 0.3);
        if (size > 0.68) add(0, 0.0028 + 0.0035 * rnd(), 340 + 520 * rnd(), 0.85, 1.3 + 0.7 * rnd(), 0.42, 0.14);
    },
    // A tick on a stone's face; a heavy one is heard in the stones below, and splashes the next.
    gravel(rnd, size, add) {
        add(0, 0.0018 + 0.0046 * size, 950 * ((5200 / 950) ** (rnd() ** 1.1)), 0.76 + 0.18 * rnd(), 1.7 + 1.3 * rnd(), 1, 0.14);
        if (size <= 0.62) return;
        add(0, 0.0035 + 0.005 * rnd(), 380 + 750 * rnd(), 0.82, 1.6 + rnd(), 0.5, 0.18);
        add(0.004 + 0.014 * rnd(), 0.003, 1600 + 2600 * rnd(), 0.82, 1.5 + 0.9 * rnd(), 0.26, 0.2);
    },
    // A soft pat, for the blade gives; and now and then it shakes another off.
    grass(rnd, size, add) {
        add(0, 0.0038 + 0.0085 * size, 620 * ((3300 / 620) ** (rnd() ** 1.15)), 0.72 + 0.18 * rnd(), 1.1 + rnd(), 1, 0.30);
        if (size > 0.58 && rnd() < 0.45) add(0.010 + 0.024 * rnd(), 0.004 + 0.005 * rnd(), 750 + 1800 * rnd(), 0.8, 1.2 + 0.8 * rnd(), 0.38, 0.32);
    },
    // Its crown, and at times the pocket of air it leaves, which goes up as it closes.
    puddle(rnd, size, add) {
        add(0, 0.0022 + 0.0055 * size, 1200 * ((6200 / 1200) ** rnd()), 0.76 + 0.16 * rnd(), 1.3 + rnd(), 1, 0.16);
        if (rnd() >= 0.38) return;
        const deep = size > 0.78 && rnd() < 0.22;
        add(0.002 + 0.005 * rnd(), deep ? 0.009 + 0.007 * rnd() : 0.0045 + 0.0085 * rnd(), deep ? 680 + 680 * rnd() : 1650 * ((5600 / 1650) ** rnd()), 1.13 + 0.18 * rnd(), deep ? 3.2 + 1.4 * rnd() : 3.6 + 2 * rnd(), deep ? 0.45 : 0.68, 0.18);
    },
};

/** Rain within a few steps, on one matter: `on` one of MATTERS; `hard` 0..1 is how hard it rains. It comes in slow curtains. */
export function rainfall(sr, seed, { on = 'gravel', hard = 0.5, seconds = 15 } = {}) {
    const h = held(hard, 0.05), rnd = random(seed), n = Math.round(sr * seconds), drops = new Float32Array(n), bed = new Float32Array(n), matter = MATTERS[on];
    const broad = drift(n, sr, rnd, 0.17 + 0.10 * rnd()), less = drift(n, sr, rnd, 0.36 + 0.18 * rnd()), sheet = (i) => 0.70 + 0.48 * broad(i) + 0.20 * less(i);
    for (const [hz, q, share] of matter.bed) {
        const band = level(filtered(white(n, rnd), sr, 'band', hz * (0.94 + 0.12 * rnd()), q), 1), own = drift(n, sr, rnd, 0.4 + 0.9 * rnd());
        for (let i = 0; i < n; i++) bed[i] += share * band[i] * sheet(i) * (0.78 + 0.44 * own(i));
    }
    for (let k = 0, many = Math.round(seconds * (matter.drops[0] + matter.drops[1] * h)); k < many; k++) {
        const at = Math.floor(rnd() * n), comes = sheet(at);
        if (rnd() > Math.min(1, comes * 0.82)) continue;
        // (None is much over the rest: those that are, are heard as gravel thrown. Now and then a few heavy ones come down together.)
        const more = rnd() < 0.02 ? 2 + Math.floor(3 * rnd()) : 0;
        for (let j = 0, from = at; j <= more; j++, from += Math.floor(sr * (0.02 + 0.09 * rnd()))) {
            const size = more ? 0.7 + 0.3 * rnd() : 0.14 + 0.86 * rnd() ** (2.6 - 0.8 * h);
            DROPS[on](rnd, size, (after, long, hz, glide, q, share, skew) => grain(drops, sr, rnd, from + Math.floor(sr * after), Math.floor(sr * long), hz, hz * glide, q, share * comes * size, skew));
        }
    }
    // The harder it rains, the more it is one sheet.
    const wDrops = (1 - 0.38 * h) / rmsOf(drops), wBed = (0.20 + 0.42 * h ** 0.85) / rmsOf(bed), out = drops.map((v, i) => wDrops * v + wBed * bed[i]);
    return level(on === 'grass' ? filtered(out, sr, 'low', 4600 + 800 * h, 0.55) : out, 0.1);
}

/** Rain farther off, none of it told apart: warm, for the air and the leaves between have its highs, in slow curtains, with a veiled grain in it that is no drop's. */
export function drizzle(sr, seed, { hard = 0.5, seconds = 15 } = {}) {
    const h = held(hard, 0.05), rnd = random(seed), n = Math.round(sr * seconds), wash = new Float32Array(n), veil = new Float32Array(n);
    const BANDS = 5, low = 200 - 55 * h, high = 3600 + 1400 * h;
    for (let k = 0; k < BANDS; k++) {
        const u = k / (BANDS - 1), hz = low * (high / low) ** u * (0.93 + 0.14 * rnd()), band = level(filtered(white(n, rnd), sr, 'band', hz, 0.75), 1);
        const slow = drift(n, sr, rnd, 0.09 + 0.16 * u), med = drift(n, sr, rnd, 0.24 + 0.22 * u), depth = 0.16 + 0.18 * Math.sin(Math.PI * u);
        const tilt = 10 ** ((-1.8 * ((u - (0.36 - 0.10 * h)) / 0.42) ** 2 + (u > 0.45 ? -(10 - 2.5 * h) * (u - 0.45) : 0)) / 20);
        for (let i = 0; i < n; i++) wash[i] += tilt * band[i] * (1 - depth + depth * (0.65 * slow(i) + 0.35 * med(i)) * 1.65);
    }
    const broad = drift(n, sr, rnd, 0.13 + 0.07 * rnd()), less = drift(n, sr, rnd, 0.28 + 0.12 * rnd());
    for (let k = 0, many = Math.round(seconds * (150 + 200 * h)); k < many; k++) {
        const at = Math.floor(rnd() * n), comes = 0.55 + 0.45 * (0.65 * broad(at) + 0.35 * less(at));
        if (rnd() > comes) continue;
        const f0 = 420 * ((3200 / 420) ** (rnd() ** 1.2)), len = Math.floor(sr * (0.015 + 0.042 * rnd() ** 1.3));
        grain(veil, sr, rnd, at, len, f0, f0 * (0.86 + 0.28 * rnd()), 1.2 + rnd(), comes * (0.4 + 0.6 * rnd()), 0.36);
    }
    const wWash = 0.88 / rmsOf(wash), wVeil = (0.24 + 0.08 * h) / rmsOf(veil);
    return level(filtered(wash.map((v, i) => wWash * v + wVeil * veil[i]), sr, 'low', 3600 + 1800 * h, 0.55), 0.1);
}
