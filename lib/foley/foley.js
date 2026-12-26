// foley.js — the small sounds under a picture, made: feet in snow, a tap on ice, water, the sea, wind.
//
//   import { footfall, tap, drip, splash, water, wind } from '/lib/foley/foley.js';
//   import { addTo } from '/lib/sing/accompany.js';
//   for (const s of walk.steps) addTo(track, footfall({ hard: s.hard, seed: s.to }), s.to * RATE - footfall.lands, 0.3);
//   addTo(track, splash({ size: 1 }), 8 * RATE, 0.5);
//
// Each gives a Float32Array, mono, 48 kHz, its peak about 1 when as loud as it gets.
// The same `seed` gives the same sound, another another of its kind: no two steps are alike.
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Numbers from 0 to 1. */
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x5bd1e995, 48271) >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
/** A resonance: what a band lets through, or what a struck thing rings at. */
export const band = (hz, width) => { const r = Math.exp(-Math.PI * width / RATE), b = 2 * r * Math.cos(TAU * hz / RATE), c = -r * r, a = (1 - r * r) / 2; let y1 = 0, y2 = 0, x1 = 0, x2 = 0; return (x) => { const y = a * (x - x2) + b * y1 + c * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
const level = (out, to) => { let p = 1e-9; for (const v of out) p = Math.max(p, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= to / p; return out; };

/**
 * A foot put down in snow: grains that give way one after another, the heel's and then the
 * toe's, over the dull weight of it. `hard` 0 to 1; `size` 1 a child's boot, 0.3 a bird's foot;
 * `dry` 0 wet to 1 squeaking cold. It lands `footfall.lands` samples in.
 */
export function footfall({ hard = 0.7, size = 1, dry = 0.6, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round((0.16 + 0.16 * size) * RATE), out = new Float32Array(n), roll = 0.05 + 0.05 * size;
    const grains = Math.round((90 + 150 * size) * (0.5 + hard));
    for (let k = 0; k < grains; k++) {
        const toe = rnd() < 0.45, at = (toe ? 0.012 + roll : 0.012) + (rnd() * rnd()) * (0.05 + 0.06 * size), hz = (900 + 3800 * rnd() ** 1.6) * (1 + 0.5 * dry) / (0.7 + 0.3 * size), long = 0.0012 + 0.004 * rnd(), g = (0.25 + rnd() ** 3) * (toe ? 0.7 : 1), p0 = rnd() * TAU;
        for (let i = Math.round(at * RATE), j = 0; j < long * 5 * RATE && i < n; i++, j++) { const t = j / RATE; out[i] += g * Math.sin(TAU * hz * t + p0) * Math.exp(-t / long) * Math.min(1, j / 12); }
    }
    level(out, (0.35 + 0.65 * hard) * 0.8);
    const low = 95 / (0.4 + 0.6 * size), thud = 0.45 * hard * size;
    for (let i = 0; i < n; i++) { const t = i / RATE - 0.01; if (t > 0) out[i] += thud * Math.sin(TAU * low * t * (1 - 0.8 * t)) * Math.exp(-t / 0.035) * Math.min(1, t / 0.004); out[i] *= Math.min(1, (n - i) / 900); }
    return out;
}
footfall.lands = Math.round(0.014 * RATE);

/** Something small and hard on something that rings. `on`: 'ice' (with the drop in pitch ice over water has), 'wood', 'glass'. */
export function tap({ on = 'ice', loud = 0.7, seed = 1 } = {}) {
    const kinds = { ice: [[620, 0.05, 1], [1490, 0.035, 0.7], [2610, 0.022, 0.5], [4180, 0.012, 0.35]], wood: [[410, 0.028, 1], [930, 0.018, 0.6], [1720, 0.010, 0.35]], glass: [[1850, 0.22, 1], [4300, 0.12, 0.5], [7200, 0.05, 0.3]] };
    if (!kinds[on]) throw new Error(`no tap on '${on}': ${Object.keys(kinds).join(', ')}`);
    const rnd = dice(seed), n = Math.round(0.6 * RATE), out = new Float32Array(n);
    for (const [hz, long, g] of kinds[on]) { const f = hz * (0.96 + 0.08 * rnd()), a = g * (0.5 + 0.5 * loud) ** (hz / 1200); for (let i = 0; i < n; i++) { const t = i / RATE; out[i] += a * Math.sin(TAU * f * t) * Math.exp(-t / long); } }
    // High sounds run through a sheet of ice faster than low ones: a far tap comes back as a falling chirp.
    if (on === 'ice') { let p = 0; for (let i = 0; i < n; i++) { const t = i / RATE - 0.018; if (t < 0) continue; p += TAU * (420 + 2600 * Math.exp(-t / 0.028)) / RATE; out[i] += 0.22 * loud * Math.sin(p) * Math.exp(-t / 0.075) * Math.min(1, t / 0.006); } }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / 10) * Math.min(1, (n - i) / 2400);
    return level(out, loud);
}

/** A bubble shut into water: `mm` across, it rings the lower the larger, and rises a little as it nears the top. */
function bubble(out, at, mm, g, up) {
    const hz = 6500 / mm, long = 0.012 + 0.0045 * mm, i0 = Math.round(at * RATE); let p = 0;
    for (let i = Math.max(0, i0), j = i - i0; i < out.length && j < long * 6 * RATE; i++, j++) { const t = j / RATE; p += TAU * hz * (1 + up * t / long) / RATE; out[i] += g * Math.sin(p) * Math.exp(-t / long) * Math.min(1, j / 20); }
}

/** One drop into water. `mm` the bubble it shuts in. */
export function drip({ mm = 7, loud = 0.7, seed = 1 } = {}) {
    const out = new Float32Array(Math.round(0.35 * RATE)), rnd = dice(seed); bubble(out, 0.004, mm * (0.9 + 0.2 * rnd()), 1, 0.12); bubble(out, 0.03 + 0.03 * rnd(), mm * 0.6, 0.3, 0.1);
    return level(out, loud);
}

/** Something into water, or shaking it off: a sheet of spray, then what falls back. `size` 1 a duck, 3 a child. */
export function splash({ size = 1, loud = 0.8, seconds = 1.1 + 0.3 * size, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n), hiss = [band(2600, 2600), band(5200, 3600), band(900 / size ** 0.4, 700)];
    for (let i = 0; i < n; i++) { const t = i / RATE, w = rnd() * 2 - 1, e = Math.min(1, t / 0.012) * (0.75 * Math.exp(-t / (0.07 * size ** 0.5)) + 0.25 * Math.exp(-t / 0.28)); out[i] = e * (hiss[0](w) * 1.0 + hiss[1](w) * 0.7 * Math.exp(-t / 0.12) + hiss[2](w) * 1.6); }
    level(out, 0.6);
    for (let k = 0, m = Math.round(90 * seconds); k < m; k++) { const at = 0.015 + (rnd() ** 1.8) * (seconds - 0.2); bubble(out, at, 2.2 + 9 * rnd() ** 2.4 * size ** 0.4, 0.42 * rnd() ** 1.5 * (1 - 0.7 * at / seconds), 0.15); }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, (n - i) / 4800);
    return level(out, loud);
}

/** Water at rest that is not quite: a lap now and then. `busy` 0 to 1. */
export function water({ seconds = 6, busy = 0.4, seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round(seconds * RATE));
    for (let t = 0.1; t < seconds - 0.3; t += (0.25 + 1.1 * rnd()) / (0.3 + busy)) for (let k = 0, m = 2 + Math.floor(rnd() * 5); k < m; k++) bubble(out, t + 0.045 * k * (0.6 + rnd()), 6 + 11 * rnd() ** 1.5, 0.35 * rnd() + 0.08, 0.2);
    return level(out, 0.7);
}

/**
 * Open water in a swell, or along a boat that goes through it: foam, so many bubbles that it is a hush and no drop, brighter as it rises and dull as it draws back.
 * `rough` 0 to 1 how hard; `swells(t)`, 0 to 1, if it is known when it comes (from the way a boat pitches), else each `every` seconds or so.
 */
export function sea({ seconds = 10, rough = 0.5, every = 4, swells = null, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n); let a = 0, b = 0, h = 0, k = 0, u = 0, from = -every * rnd(), long = every, high = 0.8; const kh = 1 - Math.exp(-TAU * 60 / RATE);
    for (let i = 0; i < n; i++) {
        // It comes up in a third of its time and takes the rest to go.
        if (i % 64 === 0) { const t = i / RATE; if (swells) u = clamp(swells(t), 0, 1); else { if (t >= from + long) { from = t; long = every * (0.7 + 0.6 * rnd()); high = 0.55 + 0.45 * rnd(); } const v = (t - from) / long; u = high * (v < 0.33 ? Math.sin(v / 0.33 * Math.PI / 2) ** 2 : Math.cos((v - 0.33) / 0.67 * Math.PI / 2) ** 2); } k = 1 - Math.exp(-TAU * (230 + (700 + 1300 * rough) * u) / RATE); }
        a += (rnd() * 2 - 1 - a) * k; b += (a - b) * k; h += (b - h) * kh; out[i] = (b - h) * (0.12 + 0.88 * u ** 1.5);
    }
    return level(out, 0.35 + 0.55 * rough);
}

/** Air over open ground, in gusts that rise in pitch as they rise. `cold` 0 to 1 thins it and lets it whistle. `blows(t)`, 0 still to 1, if it is known how it blows: then it is still when that is. */
export function wind({ seconds = 10, strong = 0.4, cold = 0.5, blows = null, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n);
    // Three sizes of gust, each as long as it likes: from one height to another in a time of its own.
    const sway = [[7, 0.3], [2.6, 0.22], [1, 0.13]].map(([long, much]) => ({ long, much, a: 0, b: rnd() * 2 - 1, from: 0, to: long * rnd() })), at = (s, t) => { while (t >= s.to) { s.a = s.b; s.b = rnd() * 2 - 1; s.from = s.to; s.to += s.long * (0.35 + 1.5 * rnd()); } const u = (t - s.from) / (s.to - s.from); return s.much * 1.4 * (s.a + (s.b - s.a) * u * u * (3 - 2 * u)); };
    let l1 = 0, l2 = 0, h = 0, w1 = 0, w2 = 0, gust = 0.3, k = 0, kh = 0, g = 0, b = 0, c = 0;
    for (let i = 0; i < n; i++) {
        if (i % 64 === 0) {
            const t = i / RATE; gust = blows ? clamp(blows(t) * (1 + 0.5 * at(sway[1], t) + 0.6 * at(sway[2], t)), 0, 1) : clamp(0.5 + at(sway[0], t) + at(sway[1], t) + at(sway[2], t), 0.05, 1);
            const hz = 160 + 520 * gust * (0.5 + strong); k = 1 - Math.exp(-TAU * hz / RATE); kh = 1 - Math.exp(-TAU * 90 / RATE); g = blows ? gust ** 1.7 : 0.25 + 0.75 * gust * gust;
            const whistle = 520 + 420 * gust, r = Math.exp(-Math.PI * 60 / RATE); b = 2 * r * Math.cos(TAU * whistle / RATE); c = -r * r;
        }
        const w = rnd() * 2 - 1; l1 += (w - l1) * k; l2 += (l1 - l2) * k; h += (l2 - h) * kh;
        const y = w * 0.004 + b * w1 + c * w2; w2 = w1; w1 = y;
        out[i] = ((l2 - h) + y * 0.35 * cold * gust * gust) * g;
    }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / (0.8 * RATE), (n - i) / (0.8 * RATE));
    return level(out, 0.4 + 0.5 * strong);
}
