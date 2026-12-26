// space.js — what lies between a sound and who hears it: a room of stone, a square with its houses, a mile of fields.
//
//   import { room, open, response, through, gusts } from '/lib/foley/space.js';
//   const ears = await response(room({ size: [6, 5, 6], from: [1, 2, -1], ear: [0, 1.6, 2], seconds: 1.4 }));
//   const [l, r] = through(bell, ears);                                  // mono samples at RATE, as heard there
//   room({ size, from, faces: [0, 0, 1] })                               // somebody who speaks towards +z
//   const far = await response(open({ from: [0, 22, -900], ground: 'grass', walls: [...] }));
//   gusts(through(bell, far), { away: 900, wind: 4 });                   // the wind lets it come and go
//
// Metres: x right, y up, z behind; a listener looks towards -z. Every way a sound can take is a tap: when it comes, from
// where, how much is left of each tone. The ways are put round the head by place(), once, for an impulse; after that any sound
// goes through them at the price of a convolution. A response is for a source 1 m from whose middle the pressure is the sound's own.
import { RATE } from '/lib/sing/voice.js';
import { fft } from '/lib/orchestra/fft.js';
import { air, place } from './place.js';

const C = 343, TAU = 2 * Math.PI, RAD = Math.PI / 180, TAP = 1024, F1 = fft(TAP);
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x3ad8025f, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 6; i++) r(); return r; };
const way = (d) => { const l = Math.hypot(...d) || 1e-6; return { long: l, turn: Math.atan2(d[0], -d[2]) / RAD, up: Math.asin(d[1] / l) / RAD }; };

// ---- the ground

// e^(-z2) erfc(-iz), by Weideman's sum of 24.
const W24 = (() => {
    const N = 24, L = Math.sqrt(N / Math.SQRT2), M = 2 * N, a = new Float64Array(N + 1);
    for (let n = 1; n <= N; n++) { let s = 0; for (let k = -M + 1; k < M; k++) { const th = k * Math.PI / M, t = L * Math.tan(th / 2); s += Math.exp(-t * t) * (L * L + t * t) * Math.cos(n * th); } a[n] = s / (2 * M); }
    return { N, L, a };
})();
function faddeeva(x, y) {
    if (y < 0) { const [a, b] = faddeeva(-x, -y), e = 2 * Math.exp(Math.min(60, y * y - x * x)), p = -2 * x * y; return [e * Math.cos(p) - a, e * Math.sin(p) - b]; }
    const { N, L, a } = W24, dr = L + y, di = -x, d = dr * dr + di * di, nr = L - y, ni = x, zr = (nr * dr + ni * di) / d, zi = (ni * dr - nr * di) / d; let pr = 0, pi = 0;
    for (let n = N; n >= 1; n--) { const t = pr * zr - pi * zi + a[n]; pi = pr * zi + pi * zr; pr = t; }
    const ir = dr / d, ii = -di / d, qr = ir * ir - ii * ii, qi = 2 * ir * ii, s = 1 / Math.sqrt(Math.PI);
    return [2 * (pr * qr - pi * qi) + s * ir, 2 * (pr * qi + pi * qr) + s * ii];
}

/** How hard the ground is to blow through, kPa s/m2: snow swallows, stone throws back. */
export const GROUNDS = { snow: 25, forest: 50, grass: 200, earth: 1000, gravel: 2500, stone: 50000, water: 1e6 };
/** What the ground's echo makes of the straight sound at `hz`: a factor. `hs`, `he` the heights, `d` between them (Delany and Bazley, Weyl and Van der Pol). */
export function underfoot(hz, hs, he, d, ground = 'grass') {
    const flow = typeof ground === 'number' ? ground : GROUNDS[ground]; if (!flow) throw new Error(`no ground '${ground}': ${Object.keys(GROUNDS).join(', ')}`);
    const r1 = Math.hypot(d, hs - he), r2 = Math.hypot(d, hs + he), sin = (hs + he) / r2, k = TAU * hz / C, u = hz / flow, zr = 1 + 9.08 * u ** -0.75, zi = 11.9 * u ** -0.73, zz = zr * zr + zi * zi, br = zr / zz, bi = -zi / zz;
    // The plane wave's part, then what a round one adds near the ground.
    const nr = sin - br, ni = -bi, pr = sin + br, pi = bi, pp = pr * pr + pi * pi, Rr = (nr * pr + ni * pi) / pp, Ri = (ni * pr - nr * pi) / pp;
    const s = Math.sqrt(k * r2 / 2) * Math.SQRT1_2, wr = s * (pr - pi), wi = s * (pr + pi), [er, ei] = faddeeva(wr, wi), q = Math.sqrt(Math.PI), ar = -q * wi, ai = q * wr, fr = 1 + ar * er - ai * ei, fi = ar * ei + ai * er;
    const Qr = Rr + (1 - Rr) * fr + Ri * fi, Qi = Ri + (1 - Rr) * fi - Ri * fr, g = r1 / r2, size = g * Math.hypot(Qr, Qi), phase = Math.atan2(Qi, Qr) + k * (r2 - r1);
    // Moving air parts the two ways: far off they no longer meet in step.
    const same = Math.exp(-3e-6 * 0.886 * k * k * 1.2 * d);
    return Math.sqrt(Math.max(1e-6, 1 + size * size + 2 * size * same * Math.cos(phase)));
}
/** What is left behind an edge that makes the way `more` m longer: a roof, a wall, a hill (Maekawa, Kurze and Anderson). Below 0 the edge is cleared, by that much, and takes little or nothing. */
export function behind(hz, more) {
    if (more === 0) return 1; if (more < 0) return 10 ** (-5 * Math.exp(-4 * Math.sqrt(-2 * more * hz / C)) / 20);
    const n = Math.sqrt(TAU * 2 * more * hz / C); return 10 ** (-Math.min(25, 5 + 20 * Math.log10(n / Math.tanh(n))) / 20);
}

// ---- places

/**
 * The open air. `from` where the sound is and `ear` where it is heard ([0, 1.6, 0]); `ground` one of GROUNDS; `over` how many
 * metres longer the way is for a roof or a hill between them. `walls`: [{ a: [x, z], b: [x, z], high, back }], each a front that
 * throws `back` (0.8) of what meets it, twice over when it lies so (`bounces` 2); `houses` is how many more there are about that nobody drew,
 * within `about` m: they answer from all sides, late and low. `celsius` and `humid` as air() has them.
 */
export function open({ from, ear = [0, 1.6, 0], ground = 'grass', over = 0, walls = [], bounces = 2, houses = 0, about = 80, seed = 1, celsius = 14, humid = 75 } = {}) {
    const taps = [], far = (l, g, dull) => (hz) => g * 10 ** (-air(hz, { celsius, humid }) * l / 20) / l / (1 + (hz / 6000) * dull);
    const d = from.map((v, i) => v - ear[i]), w = way(d), flat = Math.hypot(d[0], d[2]), straight = far(w.long, 1, 0);
    taps.push({ at: w.long / C, turn: w.turn, up: w.up, left: (hz) => straight(hz) * (flat > 0.5 ? underfoot(hz, Math.max(0.1, from[1]), Math.max(0.1, ear[1]), flat, ground) : 1) * behind(hz, over) });
    const seen = (at, back, last, left) => {
        for (const wall of walls) {
            if (wall === last) continue;
            const ax = wall.a[0], az = wall.a[1], ex = wall.b[0] - ax, ez = wall.b[1] - az, l2 = ex * ex + ez * ez, side = ((at[0] - ax) * ez - (at[2] - az) * ex) / l2;
            const im = [at[0] - 2 * side * ez, at[1], at[2] + 2 * side * ex], e = [im[0] - ear[0], im[1] - ear[1], im[2] - ear[2]], here = ((ear[0] - ax) * ez - (ear[2] - az) * ex) / l2; if (here * side <= 0) continue;
            // Where that way meets the wall: between its ends and under its eaves, or it only grazes them.
            const t = here / (here + side), px = ear[0] + e[0] * t, py = ear[1] + e[1] * t, pz = ear[2] + e[2] * t, u = ((px - ax) * ex + (pz - az) * ez) / l2, off = Math.max(0, -u, u - 1) * Math.sqrt(l2) + Math.max(0, py - (wall.high ?? 9)), q = way(e), g = back * (wall.back ?? 0.8) * Math.exp(-off / 1.5);
            if (g > 0.02) { const f = far(q.long, g, 1 - (wall.back ?? 0.8)); taps.push({ at: q.long / C, turn: q.turn, up: q.up, left: f, rough: 0.0025 }); }
            if (left > 1) seen(im, back * (wall.back ?? 0.8), wall, left - 1);
        }
    };
    seen(from, 1, null, bounces);
    const rnd = dice(seed);
    for (let i = 0; i < houses; i++) {
        // Each a front of some fifty square metres, somewhere, that scatters rather than mirrors.
        const r = about * Math.sqrt(0.06 + 0.94 * rnd()), turn = 360 * rnd(), x = ear[0] + r * Math.sin(turn * RAD), z = ear[2] - r * Math.cos(turn * RAD), l1 = Math.hypot(x - from[0], 5 - from[1], z - from[2]), f = far(1, 2.2 * (0.5 + rnd()), 0.6);
        taps.push({ at: (l1 + r) / C, turn, up: 4 + 8 * rnd(), left: (hz) => f(hz) * 10 ** (-air(hz, { celsius, humid }) * (l1 + r) / 20) / l1 / r, rough: 0.008 });
    }
    return { taps };
}

/** What a metre of leaves takes from a tone, in dB (ISO 9613-2, its table for foliage). */
export function leaves(hz) { const T = [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.09, 0.12], u = Math.max(0, Math.min(6.999, Math.log2(Math.max(63, hz) / 63))), i = Math.floor(u); return T[i] + (T[i + 1] - T[i]) * (u - i); }
/** Where a wood's trunks stand: [{ x, z, r }] within `about` m of the middle, `every` m from one another, always the same for a seed. */
export function trunks({ about = 90, every = 4.2, thick = 0.17, seed = 1 } = {}) { const rnd = dice(seed), out = [], n = Math.ceil(about / every); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = (i + 0.9 * (rnd() - 0.5)) * every, z = (j + 0.9 * (rnd() - 0.5)) * every, r = thick * (0.4 + 1.5 * rnd() ** 2); if (Math.hypot(x, z) < about && Math.hypot(x, z) > 1.2) out.push({ x, z, r }); } return out; }
/**
 * In a wood. Every trunk throws a little of the sound on, a round thing's echo, so that a short note has a hundred small ones after it from all sides; those
 * go from trunk to trunk until leaves and air have had them, treble first. The further off, the more is echo. `among` the trunks (trunks()); `leaf` how
 * much is in leaf (0 a bare wood, 1); `many` how many trunks are heard singly.
 */
export function wood({ from, ear = [0, 1.6, 0], among, leaf = 0.6, many = 110, ground = 'forest', seed = 1, celsius = 8, humid = 92 } = {}) {
    if (!among?.length) throw new Error('wood: among which trunks? trunks() plants them');
    const lost = (hz, l) => 10 ** (-((air(hz, { celsius, humid }) + leaf * leaves(hz)) * l) / 20), d = from.map((v, i) => v - ear[i]), w = way(d), flat = Math.hypot(d[0], d[2]), near = Math.max(0.5, w.long);
    // What the trunks in between throw aside is missing from the straight way, and is the echo's: a wavelength longer than they are thick goes by.
    const wide = among.reduce((m, t) => Math.max(m, Math.hypot(t.x, t.z)), 1), cover = among.reduce((s, t) => s + 2 * t.r, 0) / (Math.PI * wide * wide), goes = (hz) => Math.exp(-cover * near / (1 + (150 / hz) ** 2));
    const taps = [{ at: near / C, turn: w.turn, up: w.up, left: (hz) => Math.sqrt(goes(hz)) * lost(hz, near) / near * (flat > 0.5 ? underfoot(hz, Math.max(0.2, from[1]), Math.max(0.1, ear[1]), flat, ground) : 1) }], all = [];
    for (const t of among) {
        // The heights take part in the way there and back; a cylinder spreads what it throws, more the thinner it is.
        const a = Math.hypot(t.x - from[0], t.z - from[2]), b = Math.hypot(t.x - ear[0], t.z - ear[2]); if (a < 0.5 || b < 0.5) continue; const l = Math.hypot(a + b, d[1]), g = Math.sqrt(t.r / (2 * a * b * (a + b))); all.push({ t, a, b, l, g, h: ear[1] + d[1] * b / (a + b) });
    }
    all.sort((p, q) => q.g - p.g); const heard = all.slice(0, many), rnd = dice(seed + from[0] * 0.37 + from[2] * 0.11);
    for (const { t, b, l, g, h } of heard) { const x = t.x - ear[0], z = t.z - ear[2], small = 343 / (TAU * t.r); taps.push({ at: l / C, turn: Math.atan2(x, -z) / RAD, up: Math.atan2(h - ear[1], b) / RAD, left: (hz) => g * lost(hz, l) / Math.sqrt(1 + (small / hz) ** 3) * (0.9 + 0.2 * rnd()) }); }
    // After that, no single one: sound that has been to several trunks, lost to leaves, to air and upwards.
    const dies = (hz) => 60 / (C * (air(hz, { celsius, humid }) + leaf * leaves(hz) * 0.8) + 32), rate = heard.reduce((s, p) => s + p.g * p.g * 10 ** (-(leaf * 0.09 * p.l) / 10), 0), first = Math.max(0.03, (near + 10) / C), long = Math.min(1.8, near / C + 1.05 * dies(1000));
    return { taps, tail: { seconds: dies, long: Math.max(0.35, long), start: near / C, from: first, level: Math.sqrt((rate * 0.55 + (1 - goes(2000)) * (lost(2000, near) / near) ** 2) * 13.8 / (dies(2000) * RATE)) * Math.exp(6.91 * near / C / dies(2000)), left: (hz) => 1 / Math.sqrt(1 + (320 / hz) ** 2), seed: seed + Math.round(from[0]) } };
}

/**
 * A room, `size` [wide, high, deep] m, its floor at 0 and its middle at x = z = 0. Its walls mirror the sound up to three times,
 * each time from where it would seem to come; after that it is a noise that dies in `seconds` (by 60 dB, at 500 Hz; the treble `dull` times as long),
 * as loud as a room of that size and that echo has it. `faces` [x, y, z] makes the source a mouth that is turned that way: what leaves it
 * to the side or behind is duller, on every way it takes. `over` is how many metres longer the straight way is for the heads in between,
 * `mirrored` how often a wall gives it back before all is noise (3; for a crowd 1 will do).
 */
export function room({ size, from, ear = [0, 1.6, 0], seconds = 1, dull = 0.5, faces = null, over = 0, mirrored = 3, seed = 1 }) {
    const [w, h, d] = size, V = w * h * d, S = 2 * (w * h + h * d + w * d), taps = [], lasts = (hz) => seconds * (hz < 500 ? 1 + 0.15 * Math.log2(500 / Math.max(63, hz)) : dull + (1 - dull) / (1 + ((hz - 500) / 2500) ** 1.2)), back = (hz) => Math.exp(-0.5 * 0.161 * V / (S * lasts(hz)));
    for (const [v, i] of [[from, 0], [ear, 0]].map(([p]) => [p, p.findIndex((q, k) => k === 1 ? q <= 0 || q >= h : Math.abs(q) >= size[k] / 2)])) if (i >= 0) throw new Error(`room: [${v.join(', ')}] is not inside ${size.join(' by ')} m`);
    const most = mirrored, long = faces ? Math.hypot(...faces) : 1; let last = 0;
    for (let i = -most; i <= most; i++) for (let j = -most; j <= most; j++) for (let k = -most; k <= most; k++) {
        const n = Math.abs(i) + Math.abs(j) + Math.abs(k); if (n > most) continue;
        const e = [i * w + (i % 2 ? -from[0] : from[0]) - ear[0], j * h + (j % 2 ? h - from[1] : from[1]) - ear[1], k * d + (k % 2 ? -from[2] : from[2]) - ear[2]], q = way(e); last = Math.max(last, q.long / C);
        // Which way it left: the way it comes, turned about by each wall it met.
        const ahead = faces ? -(e[0] * faces[0] * (i % 2 ? -1 : 1) + e[1] * faces[1] * (j % 2 ? -1 : 1) + e[2] * faces[2] * (k % 2 ? -1 : 1)) / q.long / long : 1;
        taps.push({ at: q.long / C, turn: q.turn, up: q.up, left: (hz) => back(hz) ** n / Math.max(0.3, q.long) * (faces ? mouth(hz, ahead) : 1) * (n ? 1 : behind(hz, over)), rough: n ? 0.0006 * n : 0 });
    }
    // The straight way first.
    taps.sort((a, b) => a.at - b.at);
    return { taps, tail: { seconds: lasts, long: seconds * 1.35, from: Math.min(last, 2.5 * 4 * V / S / C), level: Math.sqrt(4 * Math.PI * C / V / RATE), left: faces ? mouthAround : null, seed } };
}

/** What is left of a voice beside, or behind, the mouth it comes from: a factor. `ahead` is 1 straight before it, 0 to the side, -1 behind. */
export function mouth(hz, ahead) { return 10 ** (-(2 + 3 * Math.max(0, Math.log2(hz / 125))) * ((1 - ahead) / 2) ** 1.5 / 20); }
/** The same all round it, which is what fills a room. */
export const mouthAround = (hz) => { let s = 0; for (let i = 0; i < 12; i++) s += mouth(hz, (i + 0.5) / 6 - 1) ** 2; return Math.sqrt(s / 12); };

// ---- what the ears are given

// An impulse with so much left of each tone, all of it as early as can be (minimum phase).
function shaped(left) {
    const re = new Float32Array(TAP), im = new Float32Array(TAP), half = TAP / 2;
    for (let k = 0; k <= half; k++) { const v = Math.log(Math.max(1e-9, left(Math.max(20, k * RATE / TAP)))); re[k] = v; re[(TAP - k) % TAP] = v; }
    F1(re, im); for (let k = 0; k < TAP; k++) { const g = (k === 0 || k === half ? 1 : k < half ? 2 : 0) / TAP; re[k] *= g; im[k] *= g; }
    // Folded, and back: the transform of the folded one is log size and phase.
    F1(re, im); for (let k = 0; k < TAP; k++) { const e = Math.exp(re[k]), p = im[k]; re[k] = e * Math.cos(p); im[k] = -e * Math.sin(p); }
    F1(re, im); const out = new Float32Array(half); for (let i = 0; i < half; i++) out[i] = re[i] / TAP * (i > half - 64 ? (half - i) / 64 : 1);
    return out;
}

/** The two ears' answers to one click, from `taps` and a `tail`: [left, right] at RATE. `straight` false leaves the first tap out, true gives it alone. */
export async function response({ taps, tail = null }, { straight = null, seed = 1 } = {}) {
    const rnd = dice(seed), some = straight === null ? taps : straight ? taps.slice(0, 1) : taps.slice(1), parts = [];
    for (const t of some) {
        const clip = shaped(t.left);
        // A wall is not flat: a handful of arrivals close together, as strong as one.
        if (!t.rough) parts.push({ clip, at: t.at, turn: t.turn, up: t.up }); else for (let i = 0; i < 5; i++) parts.push({ clip, at: t.at + (i ? rnd() * t.rough * 2 : 0), turn: t.turn + (i ? 8 * (rnd() - 0.5) : 0), up: t.up, level: (i ? 0.42 * (rnd() < 0.5 ? -1 : 1) : 0.55) });
    }
    const long = Math.max(0.1, tail && straight !== true ? tail.long : 0, ...some.map((t) => t.at + 0.05)), ears = await place(parts, { seconds: long, near: 3 });
    if (tail && straight !== true) {
        const n = ears[0].length, N = 2 ** Math.ceil(Math.log2(n)), F = fft(N), from = tail.from * RATE, start = (tail.start ?? tail.from * 0.4) * RATE, BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000], dies = BANDS.map((b) => 6.91 / (tail.seconds(b) * RATE)), r2 = dice(tail.seed * 7 + 3), g = () => (r2() + r2() + r2() + r2() - 2) * 1.732;
        const a = Float32Array.from({ length: N }, g), b = Float32Array.from({ length: N }, g); F(a, b);
        for (let q = 0; q < BANDS.length; q++) {
            const re = new Float32Array(N), im = new Float32Array(N);
            for (let k = 1; k < N; k++) { const hz = Math.min(k, N - k) * RATE / N, u = Math.log2(hz / BANDS[q]), g = Math.abs(u) < 1 ? Math.cos(u * Math.PI / 2) : (q === 0 && u < 0) || (q === BANDS.length - 1 && u > 0) ? 1 : 0; re[k] = a[k] * g; im[k] = b[k] * g; }
            F(im, re); for (let i = Math.floor(start); i < n; i++) { const e = tail.level * (tail.left ? tail.left(BANDS[q]) : 1) * Math.exp(-dies[q] * i) * Math.min(1, (i - start) / (from - start + 1)) / N; ears[0][i] += re[i] * e; ears[1][i] += im[i] * e; }
        }
    }
    return ears;
}

/** Mono samples as heard through a response: [left, right], as long as the sound and its echo. */
export function through(x, ears) {
    const m = ears[0].length, N = 2 ** Math.ceil(Math.log2(Math.max(4096, m * 3))), F = fft(N), step = N - m, hr = new Float32Array(N), hi = new Float32Array(N), out = [new Float32Array(x.length + m), new Float32Array(x.length + m)];
    // Both ears in one complex number: a real sound times (left + i right) is left heard, and i times right heard.
    hr.set(ears[0]); hi.set(ears[1]); F(hr, hi);
    for (let i0 = 0; i0 < x.length; i0 += step) {
        const re = new Float32Array(N), im = new Float32Array(N); re.set(x.subarray(i0, i0 + step)); F(re, im);
        for (let k = 0; k < N; k++) { const a = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = a; }
        F(im, re); const n = Math.min(N, out[0].length - i0); for (let i = 0; i < n; i++) { out[0][i0 + i] += re[i] / N; out[1][i0 + i] += im[i] / N; }
    }
    return out;
}

/**
 * Wind over a long way: the sound swells and sinks, high tones more and faster than low ones, both ears alike. In place.
 * `away` m, `wind` m/s, `much` 1 for a mild day.
 */
export function gusts(ears, { away = 500, wind = 3, much = 1, seed = 1 } = {}) {
    const N = 2048, H = N / 2, F = fft(N), n = ears[0].length, rnd = dice(seed), BANDS = 7, every = Math.max(1, Math.round(1.2 / Math.max(0.5, wind) * RATE / H)), win = Float32Array.from({ length: N }, (_, i) => Math.sin(Math.PI * (i + 0.5) / N)), out = ears.map(() => new Float32Array(n));
    // dB of swing by octave: saturated far off, as light from stars is.
    const deep = Array.from({ length: BANDS }, (_, b) => { const s = much * 5.5 * (1 - Math.exp(-((away / 900) ** 0.9) * (125 * 2 ** b / 700) ** 0.6)); return s; }), next = () => Float32Array.from({ length: BANDS }, () => (rnd() + rnd() + rnd() - 1.5) * 2);
    let a = next(), b = next(), all = [0, 0]; const slow = () => (rnd() + rnd() - 1) * 1.6;
    all[1] = slow(); const g = new Float32Array(H + 1), re = new Float32Array(N), im = new Float32Array(N);
    for (let i0 = -H, f = 0; i0 < n; i0 += H, f++) {
        const u = (f % every) / every; if (f && f % every === 0) { a = b; b = next(); for (let q = 1; q < BANDS; q++) b[q] = 0.6 * b[q] + 0.55 * b[q - 1]; } if (f % (every * 5) === 0) all = [all[1], slow()];
        const e = u * u * (3 - 2 * u), v = (f % (every * 5)) / (every * 5), s = all[0] + (all[1] - all[0]) * v * v * (3 - 2 * v);
        for (let k = 0; k <= H; k++) { const o = Math.max(0, Math.min(BANDS - 1.001, Math.log2(Math.max(1, k * RATE / N / 125)))), q = Math.floor(o), t = o - q, w = (a[q] * (1 - t) + a[q + 1] * t) * (1 - e) + (b[q] * (1 - t) + b[q + 1] * t) * e; g[k] = 10 ** ((w * 0.7 + s) * (deep[q] * (1 - t) + deep[q + 1] * t) / 20); }
        for (let i = 0; i < N; i++) { const j = i0 + i, w = j >= 0 && j < n ? win[i] : 0; re[i] = w ? ears[0][j] * w : 0; im[i] = w ? ears[1][j] * w : 0; }
        F(re, im); for (let k = 0; k < N; k++) { const h = g[Math.min(k, N - k)]; re[k] *= h; im[k] *= h; }
        F(im, re); for (let i = 0; i < N; i++) { const j = i0 + i; if (j >= 0 && j < n) { out[0][j] += re[i] * win[i] / N; out[1][j] += im[i] * win[i] / N; } }
    }
    ears.forEach((x, c) => x.set(out[c])); return ears;
}
