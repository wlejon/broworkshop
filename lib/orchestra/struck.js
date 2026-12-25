// struck.js — what rings by itself once it is touched: timpani, harp, strings plucked, cymbal, triangle, celesta.
//
//   import { STRUCK } from '/lib/orchestra/struck.js';
//   const x = STRUCK.timpani({ key: 45, loud: 0.6, long: 2, seed: 1 });     // mono, 48 kHz, as at a metre
//
// `key` a midi key, `loud` 0 to 1, `long` s until it is damped, as the page has it.
import { pluck, strike } from '../sing/accompany.js';

const RATE = 48000, TAU = 2 * Math.PI;
const dice = (seed) => { let s = (seed * 69621 + 11) | 1; for (let i = 0; i < 3; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; } return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };

function ring(out, hz, a, die, from, stop, shut) {
    const w = TAU * hz / RATE, keep = Math.exp(-die / RATE), b = 2 * keep * Math.cos(w), c = -keep * keep; let y1 = 0, y2 = -a * Math.sin(w) / keep, e = 1;
    for (let i = from; i < out.length; i++) { const y = b * y1 + c * y2; y2 = y1; y1 = y; if (i > stop) e *= shut; out[i] += y * e * Math.min(1, (i - from) / 40); }
}
const scaled = (x, g, stop, fall) => { const at = Math.round(stop * RATE), k = Math.exp(-1 / (fall * RATE)); let e = 1; for (let i = 0; i < x.length; i++) { if (i > at) e *= k; x[i] *= g * e; } return x; };

/** A kettle: the head's round modes, tuned near 1, 1.5, 2, 2.5 of its note by the air under it, and a thud that has none. */
function timpani({ key, loud, long = 3, seed = 1 }) {
    const rnd = dice(seed), hz = 440 * 2 ** ((key - 69) / 12), out = new Float32Array(Math.round(Math.min(long + 0.5, 5) * RATE)), g = 1.5 * loud ** 1.7, stop = Math.round(long * RATE), hard = 0.25 + 0.9 * loud;
    for (const [m, a, die] of [[1, 1, 1.3], [1.504, 0.75 * hard, 1.6], [1.742, 0.15, 5], [2.0, 0.42 * hard, 2.0], [2.245, 0.12, 6], [2.494, 0.3 * hard ** 1.5, 2.5], [2.979, 0.18 * hard ** 2, 3.2], [3.46, 0.10 * hard ** 2, 4], [0.86, 0.6, 14], [1.35, 0.35, 18]]) ring(out, hz * m * (1 + 0.002 * rnd()), g * a * (1 + 0.2 * rnd()), die * (hz / 110) ** 0.5, 0, stop, Math.exp(-14 / RATE));
    let lo = 0; const cut = 0.02 + 0.10 * loud * loud; for (let i = 0; i < 3600; i++) { lo += (rnd() - lo) * cut; out[i] += lo * g * 1.5 * Math.exp(-i / 700) * Math.min(1, i / 50); }
    return out;
}
/** A harp's string: gut, taken near its middle, ringing on, longer the lower. */
function harp({ key, loud, long = 4, seed = 1 }) { const last = Math.min(5, Math.max(1.2, long + 0.8)); return scaled(pluck(key, { loud: 0.25 + 0.6 * loud, seconds: last, where: 0.36, ring: 5.5 * 2 ** (-(key - 48) / 22), seed }), 1.3 * (0.25 + loud), long + 0.2, 0.35); }
/** A bowed instrument's string plucked by a finger: short. Its body is its desk's (player.js body()). */
const pizz = (name, low) => ({ key, loud, seed = 1 }) => scaled(pluck(key, { loud: 0.3 + 0.6 * loud, seconds: 1.6, where: 0.18, ring: (name === 'violin' ? 0.55 : name === 'viola' ? 0.8 : name === 'cello' ? 1.3 : 1.9) * 2 ** (-(key - low) / 30), seed }), 2.2 * (0.15 + loud) ** 1.2, 1.2, 0.12);
/** A cymbal: hundreds of tones that have nothing to do with each other. `roll` true: from nothing to `loud` over `long`, by soft sticks. */
function cymbal({ loud, long = 3, roll = false, seed = 1 }) {
    const rnd = dice(seed), n = Math.round((long + 3.5) * RATE), out = new Float32Array(n), drive = new Float32Array(n), top = Math.round(long * RATE); let e = 0, lo = 0;
    for (let i = 0; i < n; i++) { const u = i / top; e = roll ? (u < 1 ? u ** 2.2 : Math.exp(-(i - top) / RATE / 0.05)) : Math.exp(-i / 260); lo += (rnd() - lo) * (0.25 + 0.5 * loud * Math.min(1, u)); drive[i] = lo * e; }
    for (let k = 0; k < 90; k++) { const u = Math.abs(rnd()), hz = 260 * (13000 / 260) ** (0.12 + 0.88 * u), die = 1.1 + (hz / 5200) ** 1.2; voice(out, drive, hz, die, (1 + 0.5 * rnd()) * (hz / 3000) ** 0.25); }
    let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) out[i] *= 6 * loud ** 1.6 / m * Math.min(1, (n - i) / 9600); return out;
}
function voice(out, x, hz, die, g) { const r = Math.exp(-die / RATE), b = 2 * r * Math.cos(TAU * hz / RATE), c = -r * r; let y1 = 0, y2 = 0; for (let i = 0; i < out.length; i++) { const y = x[i] + b * y1 + c * y2; y2 = y1; y1 = y; out[i] += y * g; } }
const triangle = ({ loud, long = 2, seed = 1 }) => { const rnd = dice(seed), out = new Float32Array(Math.round((Math.min(long, 3) + 0.4) * RATE)); for (const [hz, a, die] of [[1180, 0.12, 1.6], [2460, 0.2, 1.5], [3890, 0.5, 1.3], [5330, 0.7, 1.6], [6940, 0.6, 2], [8750, 0.4, 2.6], [10900, 0.25, 3.4]]) ring(out, hz * (1 + 0.004 * rnd()), 0.9 * loud * a, die, 0, Math.round(long * RATE), Math.exp(-20 / RATE)); return out; };
const celesta = ({ key, loud, seed = 1 }) => strike(key, { loud: 0.3 + 0.6 * loud, ring: 2.2, seed }).map((v) => v * 0.28);

export const STRUCK = { timpani, harp, 'violin pizz': pizz('violin', 55), 'viola pizz': pizz('viola', 48), 'cello pizz': pizz('cello', 36), 'bass pizz': pizz('bass', 28), cymbal, triangle, celesta };
