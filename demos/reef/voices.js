// voices.js — the reef's own sounds, made sample by sample (choir.js): the
// crackle of snapping shrimps, parrotfish at the coral, a fish's grunts, a
// whale far off, and how the sea about it answers.
import { random, smooth } from "/lib/nature/noise.js";
import { drift, filtered, level, peaked, white } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;

/**
 * Snapping shrimps, all over the reef, `rate` a second: each shuts a claw and
 * a bubble bursts, a click of a fifth of a millisecond and nothing after but
 * its way off the rock. Most are far, a few by the ear.
 */
export function snaps(sr, seed, { seconds = 17, rate = 190, dull = 2600 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    for (let t = 0; t < seconds; t -= Math.log(1 - rnd()) / rate) {
        // (None very near the ear: the few that would be stand out of the hiss as ticks.)
        const loud = Math.min(2.5, 0.35 * (1 - rnd()) ** -0.62), at = Math.floor(t * sr), long = sr * (0.00009 + 0.00014 * rnd());
        const claw = (from, g) => { for (let i = 0; i < 7 * long; i++) { const u = (i - 2.5 * long) / long; out[(from + i) % n] += g * (1 - 2 * u * u) * Math.exp(-u * u); } };
        claw(at, rnd() < 0.5 ? loud : -loud);
        for (let k = 0; k < 3; k++) claw(at + Math.floor(sr * (0.0006 + 0.006 * rnd())), (rnd() - 0.5) * loud * 0.7);
    }
    // (The water takes the edge off what comes far through it.)
    return level(filtered(filtered(out, sr, 'low', dull, 0.6), sr, 'high', 700, 0.6), 0.05);
}

/** A parrotfish biting the coral: a few rasps of its beak, each a run of small cracks. */
export function crunch(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 1.6), out = new Float32Array(n);
    let at = 0.02;
    for (let bite = 2 + Math.floor(3 * rnd()); bite > 0; bite--) {
        const long = 0.07 + 0.09 * rnd(), loud = 0.6 + 0.4 * rnd();
        for (let t = 0; t < long; t -= Math.log(1 - rnd()) / 420) {
            const from = Math.floor((at + t) * sr), g = loud * Math.sin(Math.PI * Math.min(1, t / long + 0.1)) * (0.3 + 0.7 * rnd()), tau = sr * (0.0006 + 0.0012 * rnd());
            for (let i = 0; i < 6 * tau && from + i < n; i++) out[from + i] += g * (rnd() * 2 - 1) * Math.exp(-i / tau);
        }
        at += long + 0.12 + 0.22 * rnd();
    }
    return peaked(filtered(filtered(out, sr, 'band', 1500, 0.5), sr, 'low', 3200), 0.7);
}

/** A soldierfish in its hole, drumming on its own swim bladder: a few low knocks on each other's heels. */
export function grunts(sr, seed) {
    const rnd = random(seed), out = new Float32Array(Math.round(sr * 1.1)), hz = 150 + 70 * rnd(), gap = 0.028 + 0.016 * rnd();
    for (let k = 3 + Math.floor(5 * rnd()), t = 0.02; k > 0; k--, t += gap * (0.9 + 0.2 * rnd())) {
        const from = Math.floor(t * sr), loud = 0.6 + 0.4 * rnd();
        for (let i = 0; i < 0.05 * sr && from + i < out.length; i++) { const s = i / sr; out[from + i] += loud * Math.sin(TAU * hz * s * (1 - 1.5 * s)) * Math.exp(-s / 0.009) * Math.min(1, s / 0.0015); }
    }
    return peaked(out, 0.7);
}

/**
 * A humpback's phrase, miles off: long calls that bend, each a throat's tone
 * with a few of its overtones, the highs lost on the way.
 */
export function moan(sr, seed) {
    const rnd = random(seed), seconds = 9, n = Math.round(sr * seconds), out = new Float32Array(n), low = 110 + 60 * rnd();
    let at = 0.1;
    while (at < seconds - 2.6) {
        const long = 0.9 + 1.5 * rnd(), high = rnd() < 0.3, f0 = (high ? 3.2 : 1) * low * (0.85 + 0.5 * rnd()), bend = [0, 1, 2].map(() => 1 + (high ? 0.45 : 0.28) * (rnd() - 0.45)), loud = (high ? 0.5 : 1) * (0.7 + 0.3 * rnd());
        const sides = [1, 0.55, 0.28, 0.12].map((g) => g * (0.6 + 0.8 * rnd()));
        let ph = 0;
        for (let i = 0, m = Math.floor(long * sr), from = Math.floor(at * sr); i < m && from + i < n; i++) {
            const u = i / m, b = u < 0.5 ? 1 + (bend[0] - 1) * smooth(0, 0.5, u) : bend[0] + (bend[1] - bend[0]) * smooth(0.5, 1, u), shake = 1 + 0.006 * Math.sin(TAU * 4.7 * i / sr);
            ph += TAU * f0 * b * shake / sr;
            let v = 0;
            for (let k = 0; k < 4; k++) v += sides[k] * Math.sin((k + 1) * ph + k);
            out[from + i] += loud * v * smooth(0, 0.16, u) * smooth(1, 0.55, u);
        }
        at += long * (0.8 + 0.5 * rnd()) + 0.25 + 0.6 * rnd();
    }
    return peaked(filtered(out, sr, 'low', 900), 0.6);
}

/** Waves lapping overhead, heard from under them: soft gulps and swashes with nothing sharp to them. */
export function overhead(sr, seed, { seconds = 19 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    for (const [hz, g, quick] of [[170, 1, 0.5], [320, 0.6, 0.8], [620, 0.28, 1.3]]) {
        const band = level(filtered(white(n, rnd), sr, 'band', hz, 0.9), g), swell = drift(n, sr, rnd, quick);
        for (let i = 0; i < n; i++) out[i] += band[i] * swell(i) ** 2.2;
    }
    return level(out, 0.1);
}

/**
 * Rain on the sea, heard from under it: each small drop takes a bubble down
 * that rings for a few milliseconds, high, about 14 kHz, `drops` a second of
 * them a fizz; and under that a soft hiss of the rest, `hiss` of it.
 */
export function shower(sr, seed, { seconds = 13, drops = 2500, hiss = 0.5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    for (let t = 0; t < seconds; t -= Math.log(1 - rnd()) / drops) {
        const at = Math.floor(t * sr), hz = 12500 + 3500 * rnd() ** 0.7, long = sr * (0.002 + 0.004 * rnd()), loud = 0.3 * (1 - rnd()) ** -0.4, w = TAU * hz / sr;
        for (let i = 0; i < 4 * long; i++) out[(at + i) % n] += loud * Math.sin(w * i * (1 + 0.15 * i / long / 4)) * Math.exp(-i / long);
    }
    const bubbles = level(out, 1), under = level(filtered(filtered(white(n, rnd), sr, 'high', 1500), sr, 'low', 9000, 0.6), 1);
    return level(bubbles.map((v, i) => v + hiss * under[i]), 0.1);
}

/** The sea's answer: no wall near, a long soft murmur that loses its highs, from the bottom and the waves by turns. */
export function fathom(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 4.2), out = new Float32Array(n);
    let dull = 0;
    for (let i = 0; i < n; i++) {
        const t = i / sr, k = 0.04 + 0.4 * Math.exp(-t * 1.6);
        dull += k * ((rnd() * 2 - 1) - dull);
        out[i] = dull * Math.exp(-t * 1.5) * Math.min(1, t / 0.05) * (0.8 + 0.2 * Math.sin(TAU * t * 1.7));
    }
    let sum = 0;
    for (const v of out) sum += v * v;
    for (let i = 0; i < n; i++) out[i] /= Math.sqrt(sum);
    return out;
}
