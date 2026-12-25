// sounds.js — a double bass under a finger, and a small kit under brushes. From their physics, nothing recorded.
//
//   import { bass, KIT } from '/lib/jazz/sounds.js';
//   bass({ key: 41, loud: 0.6, long: 0.4 })              // mono at 48 kHz; `dead` a string that is stopped, not sounded
//   KIT.sweep({ loud: 0.5, long: 0.75 })                 // a brush once round the head; tap slap tom kick hat cymbal
//
// Where the strength of each lies, and how it goes, was measured of real ones (Karoryfer's Swirly Drums and Meatbass, CC0).
import { dice } from './changes.js';

export const RATE = 48000;
const TAU = 2 * Math.PI, blank = (s) => new Float32Array(Math.round(s * RATE)), close = (x, n = 480) => { for (let i = 0; i < n && i < x.length; i++) x[x.length - 1 - i] *= i / n; return x; };
// A mode that is struck: rings at hz and dies by `die` a second. `rise` samples to come up.
function ring(out, hz, a, die, rise = 30) { const w = TAU * hz / RATE, k = Math.exp(-die / RATE), b = 2 * k * Math.cos(w), c = -k * k; let y1 = 0, y2 = -a * Math.sin(w) / k; for (let i = 0; i < out.length; i++) { const y = b * y1 + c * y2; y2 = y1; y1 = y; out[i] += i < rise ? y * i / rise : y; } }
// Noise round a pitch, some octaves `wide`, its strength `shape(t)` in time: as strong whatever its pitch and width.
function hiss(out, rnd, hz, wide, g, shape) {
    const w = TAU * hz / RATE, al = Math.sin(w) * Math.sinh(Math.LN2 / 2 * wide * w / Math.sin(w)), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0, k = g * 0.35 / Math.sqrt(b0); let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e = 0, to = 0;
    for (let i = 0; i < out.length; i++) { if (i % 16 === 0) to = shape(i / RATE); e += (to - e) * 0.12; const x = rnd() * 2 - 1, y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] += y * k * e; }
}

// A round head's own pitches, times its lowest, as its two ways of folding give them; further up, too many to tell.
const ROUND = [1, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.50, 3.60, 3.65, 4.06, 4.15, 4.23, 4.60, 4.83, 4.90, 5.13, 5.41, 5.54, 5.65, 5.98, 6.15, 6.21, 6.53, 6.85, 7.07, 7.33, 7.61, 7.94, 8.26, 8.65, 9.1, 9.5, 10.1, 10.6, 11.2, 11.9, 12.6, 13.3, 14.2, 15.1, 16.2];
/** What rubs a head sets all of it singing, faintly: each of its pitches goes on as long as it is rubbed. `x` what rubs it. */
function sung(out, x, hz, g, own) { for (const m of ROUND) one(out, x, hz * m * (1 + 0.012 * (own() - 0.5)), 16 + hz * m / 60, g * (0.5 + own()) * (0.35 + 4 / m ** 2 + 0.6 / m)); }
function one(out, x, hz, die, g) { const k = Math.exp(-die / RATE), b = 2 * k * Math.cos(TAU * hz / RATE), c = -k * k, a = g * (1 - k * k) / 2; let y1 = 0, y2 = 0, x1 = 0, x2 = 0; for (let i = 0; i < out.length; i++) { const v = x[i], y = b * y1 + c * y2 + v - x2; x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] += y * a; } }
// Less of what lies over a pitch, 12 dB an octave: wire is thin, but it bends.
function duller(x, hz) { const a = 1 - Math.exp(-TAU * hz / RATE); let y = 0, z = 0; for (let i = 0; i < x.length; i++) { y += (x[i] - y) * a; z += (y - z) * a; x[i] = z; } return x; }

// One partial of the string, its pitch a hair sharp as it is let go; it may come up late (`swell` s).
function partial(out, hz, a, die, swell, bend, stop, shut) {
    let p = 0, e = a, up = 0; const keep = Math.exp(-die / RATE), rise = swell > 0 ? 1 - Math.exp(-1 / (swell * RATE)) : 1 / 40; let sharp = bend; const ease = Math.exp(-1 / (0.035 * RATE));
    for (let i = 0; i < out.length; i++) { p += TAU * hz * (1 + sharp) / RATE; sharp *= ease; up += (1 - up) * rise; e *= keep; if (i > stop) e *= shut; out[i] += Math.sin(p) * e * up; }
}
/**
 * A string of a double bass pulled with the side of a finger, a third of the way up from its bridge. It is wide and slow, so it lies against the board
 * as it swings: some of its partials come up after the note has begun, the harder it is pulled the more. That is the growl.
 */
export function bass({ key, loud = 0.6, long = 0.5, dead = false, seed = 1 }) {
    const rnd = dice(seed * 31 + key), hz = 440 * 2 ** ((key - 69 + 0.14 * (rnd() - 0.5)) / 12), n = Math.round((Math.min(long, 4) + (dead ? 0.08 : 0.22)) * RATE), out = new Float32Array(n), stop = Math.round(long * RATE), g = 0.9 * loud ** 1.25;
    if (dead) { for (const [f, a, d] of [[hz, 0.35, 45], [hz * 2, 0.3, 55], [105, 0.5, 40], [240, 0.35, 60], [610, 0.16, 90]]) ring(out, f, a * g, d, 40); hiss(out, rnd, 900, 2, 0.12 * g, (t) => Math.exp(-t / 0.008)); return close(out, 960); }
    // Every note of an instrument has its own strong and weak partials, the same each time.
    const own = dice(key * 97 + 5), where = 0.27 + 0.04 * rnd(), slow = 1.6 * (hz / 55) ** 0.6;
    for (let k = 1; k * hz < 3600 && k < 36; k++) {
        // A box this small for its lowest notes: under its air it gives them less.
        const f = k * hz * Math.sqrt(1 + 0.00012 * k * k), boxed = f ** 2 / (f ** 2 + 44 ** 2) * (1 + 0.7 * Math.exp(-(((f - 98) / 30) ** 2)) + 0.4 * Math.exp(-(((f - 190) / 45) ** 2)) + 0.5 * Math.exp(-(((f - 640) / 200) ** 2))), a = g * Math.abs(Math.sin(Math.PI * k * where)) / k ** (2.1 - 0.75 * loud) * Math.exp(-f / (900 + 1500 * loud)) * boxed * 10 ** ((own() - 0.5) * (k === 1 ? 2 : 14) / 20), die = slow * (0.7 + f / 600);
        if (k === 1) { partial(out, f, a * 0.6, die * 6, 0, 0.004 * loud, stop, Math.exp(-28 / RATE)); partial(out, f, a * 0.5, die * 1.3, 0.012, 0.002, stop, Math.exp(-22 / RATE)); } else { partial(out, f, a * 1.7, die * 4, 0, 0.004 * loud, stop, Math.exp(-28 / RATE)); partial(out, f * (1 + 0.0004 * rnd()), a * (0.5 + 1.1 * loud), die, 0.045 + 0.03 * rnd(), 0.004 * loud, stop, Math.exp(-28 / RATE)); }
    }
    // The finger leaving it, and the board it was pulled over.
    for (const [f, a, d] of [[62, 0.16, 14], [98, 0.20, 16], [131, 0.12, 20], [187, 0.12, 22], [265, 0.09, 28], [410, 0.05, 34], [640, 0.05, 45], [980, 0.025, 60]]) ring(out, f * (1 + 0.02 * rnd()), a * g * (0.6 + 0.8 * rnd()), d, 60);
    hiss(out, rnd, 750, 2.4, 0.42 * g, (t) => Math.exp(-t / 0.010)); hiss(out, rnd, 450, 2, 0.05 * g, (t) => Math.exp(-t / 0.08)); return close(out, 960);
}

// A brush is some thirty wires that do not land at once: `fan` s from the first to the last. How hard they press, in time.
function fall(rnd, fan, die) { const hits = Array.from({ length: 32 }, () => fan * (rnd() + rnd()) / 2); return (t) => { let e = 0; for (const h of hits) if (t >= h) e += Math.exp(-(t - h) / die); return e / 12; }; }
// A small drum's head under a brush. It hardly rings: it is patted, so its modes are short and it is broad, most of it from 150 to 700 Hz; and the wires under it hiss behind.
function pat(out, rnd, hz, g, { fan, ring: long = 1, rattle = 1 }) {
    const press = fall(rnd, fan, 0.004); for (const [m, a, d] of [[1, 1, 34], [1.52, 0.9, 38], [1.98, 0.5, 44], [2.44, 0.45, 48], [3.1, 0.3, 55], [4.2, 0.2, 70]]) ring(out, hz * m * (1 + 0.03 * (rnd() - 0.5)), g * 0.26 * a * (0.6 + 0.8 * rnd()), d / long, 70);
    hiss(out, rnd, 420, 2.2, g * 0.55, press); hiss(out, rnd, 1500, 1.8, g * 0.30, press); hiss(out, rnd, 4600, 1.6, g * 0.34, press); hiss(out, rnd, 9000, 0.9, g * 0.10, press);
    if (rattle) hiss(out, rnd, 2700, 2.4, g * 0.20 * rattle, (t) => (1 - Math.exp(-t / 0.006)) * Math.exp(-t / 0.034)); return close(duller(out, 7500));
}
// Thin plates of bronze: tones that have nothing to do with each other.
function plate(out, rnd, count, lo, hi, g, die, rise = 20) { for (let i = 0; i < count; i++) { const u = (i + rnd()) / count, hz = lo * (hi / lo) ** u; ring(out, hz, g * (0.4 + rnd()) / Math.sqrt(count) * (rnd() < 0.5 ? -1 : 1), die(hz), rise); } }

export const KIT = {
    /** Once round the head and never off it: hardly louder where the hand is quickest, but brighter there. One goes over into the next. */
    sweep({ loud, long, seed = 1 }) {
        const rnd = dice(seed), over = 0.09, out = blank(long + over), g = 0.5 * loud, a = 0.7 + 0.5 * rnd(), wob = Array.from({ length: Math.ceil((long + over) * 30) + 2 }, () => 0.82 + 0.36 * rnd());
        const go = (t) => { const k = t * 30, i = Math.floor(k); return Math.sin(Math.PI / 2 * Math.min(1, t / over)) * Math.sin(Math.PI / 2 * Math.min(1, Math.max(0, (long + over - t) / over))) * (wob[i] + (wob[i + 1] - wob[i]) * (k - i)); }, fast = (t) => Math.sin(TAU * (t / long - 0.06)) ** 2 * a;
        hiss(out, rnd, 1700, 2.1, g, (t) => go(t) * (0.8 + 0.25 * fast(t))); hiss(out, rnd, 5400, 1.4, g * 0.95, (t) => go(t) * (0.8 + 0.25 * fast(t))); hiss(out, rnd, 600, 1.4, g * 0.36, go);
        // The wires themselves, and the head under them.
        const wire = out.slice(); for (let i = 0; i < out.length; i++) out[i] *= 0.62; sung(out, wire, 204, 2.6, dice(12)); return duller(out, 8500);
    },
    tap: ({ loud, seed = 1 }) => { const rnd = dice(seed); return pat(blank(0.28), rnd, 206 + 22 * rnd(), loud ** 1.2, { fan: 0.010 + 0.006 * rnd() }); },
    slap: ({ loud, seed = 1 }) => { const rnd = dice(seed); return pat(blank(0.4), rnd, 184 + 10 * rnd(), 1.5 * loud ** 1.2, { fan: 0.006, ring: 1.1, rattle: 2.4 }); },
    tom: ({ loud, seed = 1 }) => { const rnd = dice(seed); return pat(blank(0.7), rnd, 98 + 40 * rnd(), 1.4 * loud ** 1.2, { fan: 0.006, ring: 3.2, rattle: 0 }); },
    /** A small big drum, open, under a soft beater. */
    kick({ loud, seed = 1 }) { const rnd = dice(seed), out = blank(0.4); for (const [f, a, d] of [[66, 0.8, 19], [104, 0.8, 24], [152, 0.7, 32], [226, 0.3, 42], [345, 0.16, 50]]) ring(out, f * (1 + 0.01 * rnd()), 0.55 * a * loud, d, 90); hiss(out, rnd, 420, 2.5, 0.3 * loud, (t) => Math.exp(-t / 0.012)); hiss(out, rnd, 2200, 2, 0.05 * loud, (t) => Math.exp(-t / 0.03)); return close(out); },
    /** Two cymbals shut by a foot: the clap of the air and the stand, a chick, and what is left of it held tight. */
    hat({ loud, seed = 1 }) {
        const rnd = dice(seed), out = blank(0.32); for (const [f, a, d] of [[72, 0.5, 45], [318, 1, 48], [440, 0.5, 60], [640, 0.4, 60]]) ring(out, f * (1 + 0.02 * rnd()), 0.14 * a * loud, d, 80);
        plate(out, rnd, 70, 900, 14000, 0.10 * loud, (hz) => 24 + hz / 700, 60); hiss(out, rnd, 7200, 1.7, 0.30 * loud, (t) => (1 - Math.exp(-t / 0.004)) * (Math.exp(-t / 0.028) + 0.12 * Math.exp(-t / 0.09))); hiss(out, rnd, 1600, 2, 0.10 * loud, (t) => (1 - Math.exp(-t / 0.003)) * Math.exp(-t / 0.03)); return close(out);
    },
    cymbal({ loud, long = 2.6, seed = 1 }) { const rnd = dice(seed), out = blank(long), press = fall(rnd, 0.012, 0.004); plate(out, rnd, 150, 330, 12500, 0.30 * loud, (hz) => 1.3 + hz / 2300, 200); hiss(out, rnd, 6000, 2, 0.3 * loud, press); return close(out, 9600); },
};
