// ball.js — a filled ball heard: how it strikes a floor, rolls on it, and is squeezed.
//
//   import { rolling, squeeze, thump } from '/lib/foley/ball.js';
//   for (const l of ball.lands) addTo(track, thump({ hard: l.hard / 1500, size: 1 }), l.at * RATE);        // lib/draw/ball.js's blows
//   addTo(track, rolling({ seconds: 60, speed: (t) => ball.at(t).on ? ball.at(t).vx / 95 : 0 }), 0, 0.3);  // radii a second
//   addTo(track, squeeze({ seconds: 0.5, hard: 0.6 }), 12 * RATE, 0.1);
//
// As foley.js: mono Float32Arrays, 48 kHz, peak about 1 at `hard` 1, the same for the same `seed`. A ball's sound is three things at once:
// the floor it is thrown at, its own skin, and the air shut up in it, which rings at the notes of a round room of that size.
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, C = 343, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x51a3c96d, 48271) >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
/** The first notes of the air in a round room, as times c / (2 pi r). */
const AIR = [2.082, 3.342, 4.493, 4.514, 5.646, 5.94];
// A tone set going by a push that lasts `push` s: the softer the blow, the longer, and the fewer of the high ones it wakes.
function ring(out, hz, dies, g, push, phase = 0) { const wakes = Math.exp(-((hz * push * 1.1) ** 2)), n = Math.min(out.length, Math.round(dies * 7 * RATE)), rise = push * 0.5; for (let i = 0; i < n; i++) { const t = i / RATE; out[i] += g * wakes * Math.sin(TAU * hz * t + phase) * Math.exp(-t / dies) * Math.min(1, t / rise); } }

/** One blow on the floor. `hard` 0 to 1 and over, `size` 1 a ball half a metre across, `full` 1 pumped hard, 0.3 tired; `floor` 'boards' or 'stone'. */
export function thump({ hard = 0.7, size = 1, full = 0.8, floor = 'boards', seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round(0.9 * RATE)), h = clamp(hard, 0.02, 1.3), r = 0.25 * size, push = (0.011 - 0.005 * Math.min(1, h)) * size * (1.5 - 0.5 * full), g = h ** 1.15, near = () => 0.96 + 0.08 * rnd();
    for (const [hz, dies, a] of floor === 'stone' ? [[46, 0.03, 0.5], [71, 0.02, 0.3]] : [[52, 0.085, 0.8], [83, 0.07, 0.55], [128, 0.05, 0.34], [197, 0.034, 0.2], [311, 0.02, 0.1]]) ring(out, hz * near(), dies, a * g, push, rnd() * 0.4);
    // The skin, stretched by what it holds.
    for (let k = 1; k <= 5; k++) ring(out, 96 / size * Math.sqrt(full) * Math.sqrt(k * (k + 1.7)) * near(), 0.055 / k ** 0.5, 0.34 / k * g, push, rnd() * 0.6);
    AIR.forEach((x, k) => ring(out, x * C / (TAU * r) * (0.995 + 0.01 * rnd()), (0.16 - 0.018 * k) * full, 0.3 * full / (1 + 0.55 * k) * g ** 1.2, push * 0.35, rnd()));
    // The slap of it, only when it is thrown.
    let low = 0; const slap = 0.5 * Math.max(0, h - 0.25) ** 1.4; for (let i = 0; i < 0.03 * RATE; i++) { low += (rnd() * 2 - 1 - low) * 0.22; out[i] += slap * low * Math.min(1, i / 24) * Math.exp(-i / RATE / 0.005); }
    for (let i = 0, n = Math.round(0.02 * RATE); i < n; i++) out[out.length - 1 - i] *= i / n; return out;
}

/** Rolling, for `seconds`, at `speed(t)` in radii a second either way: the floor's grain gone over, felt through the ball, and its seam once a turn. */
export function rolling({ seconds, speed, size = 1, rough = 0.5, seed = 1 }) {
    const rnd = dice(seed), out = new Float32Array(Math.round(seconds * RATE)), grain = Float32Array.from({ length: 4096 }, () => rnd() * 2 - 1), bump = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return grain[i & 4095] * (1 - u) + grain[(i + 1) & 4095] * u; };
    let v = 0, x = 0, a = 0, b = 0, c = 0, deep = 0, was = 0, y1 = 0, y2 = 0; const w = TAU * AIR[0] * C / (TAU * 0.25 * size) / RATE, keep = 0.9965, hum = 2 * keep * Math.cos(w);
    for (let i = 0; i < out.length; i++) {
        if (i % 64 === 0) c = Math.abs(speed(i / RATE)); v += (c - v) * 0.0008; x += v / RATE;
        // Bigger bumps and smaller ones, gone over sooner the faster it goes: their push is how fast the height changes.
        const h = bump(x * 21) + 0.5 * bump(x * 57 + 900) + 0.3 * rough * bump(x * 170 + 77), d = (h - was) * 30; was = h; a += (d - a) * 0.07; b += (a - b) * 0.07; deep += (b - deep) * 0.009; const f = b - deep;
        const y = hum * y1 - keep * keep * y2 + f * 0.02; y2 = y1; y1 = y; out[i] = 0.5 * (f + y * 0.25) * Math.min(1, v) ** 0.6 * (1 + 0.35 * Math.max(0, Math.cos(x)) ** 12);
    }
    return out;
}

/** Its skin rubbed on itself or on a balloon: it sticks and slips, its note going `up` with the strain (1 up, -1 down). `thin` 1 a balloon's. */
export function squeeze({ seconds = 0.5, hard = 0.5, up = 1, thin = 0, seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round((seconds + 0.06) * RATE)), base = (110 + 420 * thin) * (0.9 + 0.2 * rnd()), tones = [[2.3, 1], [4.1, 0.6], [6.6, 0.34], [9.7, 0.16]].map(([k, g]) => ({ w: TAU * base * k / RATE, g, y1: 0, y2: 0 })); let next = 0, kick = 0, soft = 0;
    for (let i = 0; i < out.length; i++) {
        const u = i / RATE / seconds; if (u >= 1) kick = 0; else if (i >= next) { const f = base * (1 + 0.5 * up * u) * (0.82 + 0.36 * rnd()); next = i + RATE / f; kick = Math.sin(Math.PI * u) ** 1.2 * (0.35 + 0.65 * rnd()) * hard; }
        kick *= 0.8; soft += (kick - soft) * 0.3; let s = 0; for (const t of tones) { const r = 0.985, y = 2 * r * Math.cos(t.w * (1 + 0.12 * up * Math.min(1, u))) * t.y1 - r * r * t.y2 + soft * t.g; t.y2 = t.y1; t.y1 = y; s += y * Math.sin(t.w); } out[i] = s * 0.5;
    }
    return out;
}
