// player.js — one player and one instrument: a line of notes made as one sound, not a row of them.
//
//   import { line, INSTRUMENTS } from '/lib/orchestra/player.js';
//   const x = line('oboe', [
//       { at: 0.1, end: 1.3, key: 69, loud: 0.5 },                    // tongued
//       { at: 1.3, end: 2.9, key: 74, loud: 0.6, slur: true },        // the same breath, another finger
//   ], { seconds: 4, seed: 1 });                                       // mono, 48 kHz, as at a metre from it
//
// A note: `at` and `end` s, a midi `key`, `loud` 0 to 1 (0.16 ppp, 0.54 mf, 0.94 fff), and if wanted `slur`
// (goes on from the last), `cents` off the key, `bite` 0 to 1 (how hard it begins), `swell` dB (more, or
// less, in its middle), `fade` dB lost by its end, `vib` 0 to 1.5 (of what is usual), `slide` s to get there.
//
// How strong each harmonic is comes from timbre.js, between soft and loud by what the sound is at that
// moment: an attack is dull before it is bright, as breath and bow make it. No harmonic holds still, nor do
// they move together: that, more than how strong they are, is what a synthesizer lacks. Pitch wanders and
// is a little rough, vibrato grows into a long note, breath and bow are heard. A string's body rings under it: body().
import { TIMBRE } from './timbre.js';

export const RATE = 48000;
const BLOCK = 64, SIZE = 2048, STEPS = 6, TAU = 2 * Math.PI;
const dice = (seed) => { let s = (seed * 69621 + 11) | 1; for (let i = 0; i < 4; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; } return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };
const amp = (dB) => 10 ** (dB / 20), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * What each instrument is, beside its harmonics. `low` `high` its keys; `level` dB at a metre at its
 * loudest and `span` dB down to nothing; `climb` dB louder an octave up (from its middle); `rise` s to
 * speak when soft and when loud, `fall` s to stop; `join` s from note to note in a slur, and `dip` how
 * much of the sound is lost there; `scoop` cents it begins under; `vib` { hz, cents, swell (of its
 * loudness), after s }; `noise` { dB under it, hz, chiff }; `breath` s it can go on, at mf; `bell` dB a long note under others eases by, spoken and let go (ensemble.js); `rough` cents its pitch
 * trembles from one turn to the next, `alive` dB each harmonic comes and goes by itself.
 */
export const INSTRUMENTS = {
    flute:    { low: 60, high: 96, level: 91, span: 24, climb: 5, rise: [0.075, 0.035], fall: 0.05, join: 0.010, dip: 0.10, scoop: 8, vib: { hz: 5.1, cents: 3.5, swell: 0.18, after: 0.25 }, noise: { dB: -29, hz: 2600, chiff: 0.5 }, rough: 5, alive: 2.6, breath: 11 },
    oboe:     { low: 58, high: 91, level: 89, span: 20, climb: 0, rise: [0.050, 0.022], fall: 0.035, join: 0.008, dip: 0.06, scoop: 6, vib: { hz: 5.0, cents: 2, swell: 0.12, after: 0.4 }, noise: { dB: -40, hz: 2400, chiff: 0.12 }, rough: 1.5, alive: 3, breath: 18 },
    clarinet: { low: 50, high: 89, level: 94, span: 29, climb: 1, rise: [0.080, 0.028], fall: 0.05, join: 0.009, dip: 0.04, scoop: 5, vib: { hz: 4.6, cents: 1.5, swell: 0.03, after: 0.6 }, noise: { dB: -39, hz: 2200, chiff: 0.12 }, rough: 2.5, alive: 1.8, breath: 13 },
    bassoon:  { low: 34, high: 75, level: 90, span: 24, climb: -1, rise: [0.055, 0.028], fall: 0.045, join: 0.010, dip: 0.08, scoop: 6, vib: { hz: 5.0, cents: 3, swell: 0.13, after: 0.35 }, noise: { dB: -42, hz: 1300, chiff: 0.2 }, rough: 4, alive: 2.4, breath: 11 },
    horn:     { low: 33, high: 77, level: 98, span: 30, climb: 3, rise: [0.070, 0.032], fall: 0.10, bell: 4, join: 0.018, dip: 0.16, scoop: 22, vib: { hz: 4.8, cents: 2, swell: 0.02, after: 0.6 }, noise: { dB: -42, hz: 900, chiff: 0.10 }, rough: 4, alive: 1.6, breath: 10 },
    trumpet:  { low: 53, high: 84, level: 101, span: 32, climb: 2, rise: [0.050, 0.022], fall: 0.08, bell: 6, join: 0.010, dip: 0.12, scoop: 14, vib: { hz: 5.4, cents: 3.5, swell: 0.08, after: 0.45 }, noise: { dB: -40, hz: 2600, chiff: 0.12 }, rough: 4, alive: 2.4, breath: 10 },
    trombone: { low: 34, high: 70, level: 101, span: 32, climb: 1, rise: [0.055, 0.026], fall: 0.13, bell: 7, join: 0.022, dip: 0.2, scoop: 16, vib: { hz: 5.0, cents: 3, swell: 0.03, after: 0.6 }, noise: { dB: -41, hz: 1500, chiff: 0.12 }, rough: 4, alive: 1.8, breath: 9 },
    violin:   { low: 55, high: 100, level: 88, span: 28, climb: 1, rise: [0.105, 0.026], fall: 0.085, join: 0.008, dip: 0.0, scoop: 9, vib: { hz: 5.7, cents: 17, swell: 0.03, after: 0.12 }, noise: { dB: -28, hz: 2900, chiff: 0.5 }, rough: 9, alive: 2, bow: 5, body: 1 },
    viola:    { low: 48, high: 88, level: 86, span: 28, climb: 0, rise: [0.115, 0.030], fall: 0.09, join: 0.009, dip: 0.0, scoop: 9, vib: { hz: 5.4, cents: 16, swell: 0.03, after: 0.14 }, noise: { dB: -29, hz: 2300, chiff: 0.5 }, rough: 9, alive: 2, bow: 5, body: 1.32 },
    cello:    { low: 36, high: 79, level: 87, span: 28, climb: 0, rise: [0.120, 0.032], fall: 0.10, join: 0.011, dip: 0.0, scoop: 10, vib: { hz: 5.2, cents: 15, swell: 0.03, after: 0.16 }, noise: { dB: -30, hz: 1700, chiff: 0.45 }, rough: 8, alive: 2, bow: 4.5, body: 2.4 },
    bass:     { low: 28, high: 62, level: 88, span: 26, climb: 0, rise: [0.140, 0.045], fall: 0.13, join: 0.014, dip: 0.0, scoop: 10, vib: { hz: 4.8, cents: 8, swell: 0.02, after: 0.25 }, noise: { dB: -33, hz: 1300, chiff: 0.4 }, rough: 8, alive: 2, bow: 4, body: 4 },
};
const known = (name) => { const q = INSTRUMENTS[name]; if (!q) throw new Error(`no instrument '${name}'; there are ${Object.keys(INSTRUMENTS).join(', ')}`); return q; };

// ---- One turn of the sound, for a key and how bright it is; the same phases in all, so that one runs into the next.
const kept = new Map(), rows = {};
function tables(name, key) {
    const k = `${name}${key}`; if (kept.has(k)) return kept.get(k);
    const T = TIMBRE[name]; rows[name] ??= ['soft', 'loud'].map((l) => T[l].map((r) => r.split(' ').map(Number)));
    const at = clamp((key - T.from) / T.step, 0, T.soft.length - 1), a = Math.floor(at), b = Math.min(T.soft.length - 1, a + 1), w = at - a, hz = 440 * 2 ** ((key - 69) / 12), most = Math.min(32, Math.floor(15000 / hz)), out = [];
    // Past what was measured it goes on falling as it fell.
    const read = (row, h) => (h < row.length ? row[h] : row.at(-1) - 1.2 * (h - row.length + 1)), dB = (l, h) => read(rows[name][l][a], h) * (1 - w) + read(rows[name][l][b], h) * w;
    for (let s = 0; s < STEPS; s++) {
        const bright = -0.1 + 1.3 * s / (STEPS - 1); let sum = 0;
        const g = []; for (let h = 0; h < most; h++) { const soft = dB(0, h), loud = dB(1, h); let v = soft + (loud - soft) * bright; if (bright > 1 || bright < 0) v = Math.min(v, Math.max(soft, loud) + 3); g.push(amp(v)); sum += g[h] ** 2; }
        const n = Math.SQRT2 / Math.sqrt(sum);
        // Two of each, that differ harmonic by harmonic: between them is where the sound moves.
        for (const side of [1, -1]) { const t = new Float32Array(SIZE + 1), rnd = dice(key * 37 + 3); for (let h = 0; h < most; h++) harmonic(t, h + 1, g[h] * n * amp(side * (rnd() + rnd()) * known(name).alive * 1.5), 0.35 * h * h / (1 + 0.15 * h)); t[SIZE] = t[0]; out.push(t); }
    }
    kept.set(k, out); return out;
}
function harmonic(t, h, g, phase) { const w = TAU * h / SIZE, b = 2 * Math.cos(w); let y1 = Math.sin(phase - w), y2 = Math.sin(phase - 2 * w); for (let i = 0; i < SIZE; i++) { const y = b * y1 - y2; y2 = y1; y1 = y; t[i] += y * g; } }

// ---- The loops, each by itself.
function turn(out, i0, p, d0, d1, T, s, mix, m0, m1, a0, a1) {
    const A = T[2 * s], A2 = T[2 * s + 1], B = T[2 * s + 2], B2 = T[2 * s + 3], dd = (d1 - d0) / BLOCK, da = (a1 - a0) / BLOCK, dm = (m1 - m0) / BLOCK;
    for (let i = 0; i < BLOCK; i++) {
        const q = p * SIZE, j = q | 0, f = q - j, x = A[j] + (A[j + 1] - A[j]) * f, x2 = A2[j] + (A2[j + 1] - A2[j]) * f, y = B[j] + (B[j + 1] - B[j]) * f, y2 = B2[j] + (B2[j + 1] - B2[j]) * f, u = x + (x2 - x) * m0, v = y + (y2 - y) * m0;
        out[i0 + i] += (u + (v - u) * mix) * a0; a0 += da; m0 += dm; p += d0; d0 += dd; if (p >= 1) p -= 1;
    }
    return p;
}
function hiss(out, i0, s, p, d, a0, a1, grip) {
    let { r, lo, mid } = s; const { f, q } = s, da = (a1 - a0) / BLOCK;
    // Bow and reed let the noise through once a turn, more than between.
    for (let i = 0; i < BLOCK; i++) { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; const hi = r / 2147483648 - lo - q * mid; mid += f * hi; lo += f * mid; out[i0 + i] += mid * a0 * (1 - grip * p); a0 += da; p += d; if (p >= 1) p -= 1; }
    s.r = r; s.lo = lo; s.mid = mid;
}

/** The sound of a line. Throws for a note the instrument has not got, or one that begins before the last. */
export function line(name, notes, { seconds, seed = 1 } = {}) {
    const I = known(name), rnd = dice(seed * 7919 + name.length), last = notes.reduce((m, q) => Math.max(m, q.end), 0), n = Math.ceil((seconds ?? last + 0.6) * RATE / BLOCK), out = new Float32Array(n * BLOCK), dt = BLOCK / RATE;
    notes.forEach((q, i) => { if (q.key < I.low - 0.5 || q.key > I.high + 0.5) throw new Error(`${name}: key ${q.key} at ${q.at.toFixed(2)} s is out of its reach, ${I.low} to ${I.high}`); if (i && q.at < notes[i - 1].at) throw new Error(`${name}: the note at ${q.at.toFixed(2)} s comes before the last; a player has one line`); });
    const middle = (I.low + I.high) / 2, loudest = (key) => amp(I.level - 100 + I.climb * (key - middle) / 12), wind = !I.bow, hissing = { r: (seed * 48271) | 1, lo: 0, mid: 0, f: 2 * Math.sin(Math.PI * I.noise.hz / RATE), q: wind ? 1.3 : 1.6 };
    const vibHz = I.vib.hz * (1 + 0.07 * rnd()), hush = amp(I.noise.dB) * 5.5;
    let k = -1, y1 = 0, y = 0, was = 0, p = Math.abs(rnd()), cents = 0, drift = 0, slow = 0, shimmer = 0, sway = 0, tremble = 0, move = 0.5, vp = Math.abs(rnd()), depth = 0, T = null, old = null, cross = 0, d0 = 0, hissWas = 0, key = 0, off = 0, begun = 0;
    for (let b = 0; b < n; b++) {
        const t = b * dt;
        while (k + 1 < notes.length && notes[k + 1].at <= t) {
            const q = notes[++k], fresh = !q.slur || y < 1e-5; if (T) { old = T; cross = 1; }
            T = tables(name, Math.round(q.key)); if (fresh) { cents = -I.scoop * (0.5 + 0.8 * Math.abs(rnd())); if (y < 1e-5) { cross = 0; old = null; } begun = t; depth *= 0.3; } else cents = (key - q.key) * 100 + cents;
            key = q.key; off = rnd() * (wind ? 2 : 6);
        }
        const q = notes[k]; if (!q || (t > q.end && y < 1e-6)) { y1 = y = was = 0; hissWas = 0; continue; }
        const on = t < q.end, u = clamp((t - q.at) / (q.end - q.at), 0, 1), top = loudest(q.key), bite = q.bite ?? 0.3, since = t - q.at;
        // Where the loudness is going, and how fast it gets there.
        let dB = -I.span * (1 - q.loud) + (q.swell ?? 0) * (Math.sin(Math.PI * u ** 0.8) - 0.4) - (q.fade ?? 0) * u ** 1.6; if (!q.slur && bite > 0.5) dB += (bite - 0.5) * 7 * Math.exp(-since / 0.09);
        const goal = on ? top * amp(dB) * (q.slur && since < 0.035 ? 1 - I.dip : 1) : 0, rise = (I.rise[0] + (I.rise[1] - I.rise[0]) * clamp(q.loud * 0.7 + bite * 0.5, 0, 1)) / 2.6, tau = goal > y ? (q.slur ? 0.022 : rise) : on ? 0.03 : I.fall / 2, g = 1 - Math.exp(-dt / tau); y1 += (goal - y1) * g; y += (y1 - y) * g;
        // Its pitch: gliding to the key, wandering, and vibrato that grows.
        drift += (rnd() * 30 - drift) * 0.004; slow += (rnd() * 14 - slow) * 0.0012; shimmer += (rnd() * 6 - shimmer) * 0.01; sway += (rnd() * 9 - sway) * 0.012; tremble += (rnd() * 1.9 - tremble) * 0.35; cents += -cents * (1 - Math.exp(-dt / (q.slur ? q.slide ?? I.join : 0.028)));
        const want = (q.vib ?? 1) * clamp((t - (q.slur ? begun : q.at) - I.vib.after) / 0.35, 0, 1) * (on ? 1 : 0.6) * (0.8 + 0.35 * u); depth += (want - depth) * 0.012; vp += vibHz * (1 + 0.012 * drift) * dt; const v = Math.sin(TAU * vp) + 0.12 * Math.sin(2 * TAU * vp);
        const hz = 440 * 2 ** ((q.key - 69) / 12 + (cents + off + drift + slow + tremble * I.rough + (q.cents ?? 0) + v * I.vib.cents * depth) / 1200), d1 = Math.min(0.45, hz / RATE); if (!d0) d0 = d1;
        const now = y * (1 + v * I.vib.swell * depth) * (1 + 0.045 * shimmer), bright = clamp(1 + 20 * Math.log10(now / top + 1e-6) / I.span + (wind ? 0 : 0.10 * Math.exp(-since / 0.05) * (q.slur ? 0 : 1)), -0.1, 1.19), at = (bright + 0.1) / 1.3 * (STEPS - 1), s = Math.min(STEPS - 2, Math.floor(at)), mix = at - s;
        const p0 = p, m = clamp(0.5 + 0.5 * sway + 0.45 * v * depth * (wind ? Math.min(1, I.vib.swell * 8) : 0.6), -0.3, 1.3), go = (S, a0, a1) => turn(out, b * BLOCK, p0, d0, d1, S, s, mix, move, m, a0, a1);
        if (cross > 0) { const next = Math.max(0, cross - dt / 0.03); go(old, was * cross, now * next); p = go(T, was * (1 - cross), now * (1 - next)); cross = next; } else p = go(T, was, now); move = m;
        // Breath, or hair on a string; and the tongue or the bow's bite as it begins.
        const begin = q.slur ? 0 : I.noise.chiff * (0.4 + bite) * Math.exp(-(((since - 0.012) / 0.022) ** 2)) * top * amp(dB) * 0.55, h = hush * now * (1.35 - 0.5 * clamp(bright, 0, 1)) + begin; hiss(out, b * BLOCK, hissing, p0, d1, hissWas, h, wind ? 0.35 : 0.7); hissWas = h; was = now; d0 = d1;
    }
    return out;
}

/** A string instrument's box, round what its strings do: peaks and holes that vibrato moves through. In place; one `seed` one instrument. */
export function body(name, x, seed = 1) {
    const { body: big } = known(name); if (!big) return x; const rnd = dice(seed * 131 + 5);
    for (let hz = 270 / big; hz < 7000; hz *= 1.07 + 0.035 * rnd()) {
        const dB = (rnd() > 0 ? 1 : -1) * (3 + 6 * Math.abs(rnd())) * (hz > 4000 ? 0.6 : Math.min(1, 0.35 + 0.65 * (hz * big / 270 - 1) / 2)), q = 18 + 22 * Math.abs(rnd()), A = 10 ** (dB / 40), w = TAU * hz / RATE, al = Math.sin(w) / 2 / q, a0 = 1 + al / A;
        peak(x, (1 + al * A) / a0, -2 * Math.cos(w) / a0, (1 - al * A) / a0, (1 - al / A) / a0);
    }
    return x;
}
function peak(x, b0, b1, b2, a2) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * (x1 - y1) + b2 * x2 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; } }
