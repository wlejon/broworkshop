// follow.js — what trails after: hair, a scarf, a skirt's hem, a cloth in the wind.
//
//   const tail = follow({ lengths: [22, 22, 18], anchor: (t) => [x, y, z] });
//   tail(3.2);                       // its points then, whatever was asked for before
//   const flag = cloth({ cols: 10, rows: 7, wide: 90, tall: 56, anchor: (t, u) => [x, y + 56 * u, 0], wind });
//
// Such things have a past, and a film is asked for in any order. So each is worked out from the start in
// even steps, once, and every step is kept: a time gives the same however it is come to.

import { createTrail } from '/lib/draw/move.js';

/** Steps a second. */
export const RATE = 60;

/** Steps of numbers made one after another and kept: `begin()` gives the first, `next(before, t, dt)` the one after. Gives (t) → numbers between two steps. */
export function kept(begin, next) {
    const all = [Float32Array.from(begin())];
    return (t) => {
        const at = Math.max(0, t) * RATE, i = Math.floor(at + 1e-6), u = Math.max(0, at - i);
        while (all.length <= i + 1) all.push(Float32Array.from(next(all[all.length - 1], all.length / RATE, 1 / RATE)));
        const a = all[i], b = all[i + 1];
        return u < 1e-4 ? a : a.map((v, e) => v + (b[e] - v) * u);
    };
}

const triples = (flat) => { const out = []; for (let i = 0; i < flat.length; i += 3) out.push([flat[i], flat[i + 1], flat[i + 2]]); return out; };

/** A string of joints hung from a moving place (lib/draw's trail): (t) → [[x, y, z], ...]. `way(t)` is how it would lie, `wind(t)` pushes it. */
export function follow({ anchor, lengths, way = () => [0, 1, 0], wind = () => [0, 0, 0], ...trail }) {
    const string = createTrail({ lengths, ...trail }), now = () => string.points.flat();
    string.step(anchor(0), way(0), 1 / RATE, wind(0));
    // Hanging still when the film begins.
    for (let i = 0; i < 40; i++) string.step(anchor(0), way(0), 1 / RATE, wind(0));
    const at = kept(now, (_before, t, dt) => { string.step(anchor(t), way(t), dt, wind(t)); return now(); });
    return (t) => triples(at(t));
}

/**
 * How far a hem or a mane swings out behind what carries it: (t) → [x, y, z], where its weight is, from
 * where it hangs. `quick` is how many times a second it would swing by itself, `damp` how soon it stops.
 */
export function lag({ anchor, quick = 1.9, damp = 0.35 }) {
    const w = quick * 2 * Math.PI, SUB = 4, a0 = anchor(0);
    const at = kept(() => [...a0, 0, 0, 0], (s, t, dt) => {
        const from = anchor(t - dt), to = anchor(t), p = [...s], h = dt / SUB;
        for (let k = 1; k <= SUB; k++) for (let e = 0; e < 3; e++) {
            p[3 + e] += (w * w * (from[e] + (to[e] - from[e]) * k / SUB - p[e]) - 2 * damp * w * p[3 + e]) * h;
            p[e] += p[3 + e] * h;
        }
        return p;
    });
    return (t) => { const s = at(t), a = anchor(t); return [s[0] - a[0], s[1] - a[1], s[2] - a[2]]; };
}

/** Wind that comes and goes: (t) → [x, y, z], `strong` lengths a second a second along x. */
export const breeze = (strong = 500, { gust = 0.6, seed = 1 } = {}) => (t, x = 0) => {
    const g = 0.5 + 0.3 * Math.sin(t * 0.9 + seed - x * 0.004) + 0.2 * Math.sin(t * 2.3 + seed * 2.7 - x * 0.011);
    return [strong * (1 - gust + gust * 2 * g), strong * 0.12 * Math.sin(t * 5.1 + x * 0.03 + seed), strong * 0.7 * Math.sin(t * 3.7 + x * 0.05 + seed * 1.9) * g];
};

/**
 * A cloth held at one edge: (t) → its points, rows of [x, y, z], the first of each row held. `anchor(t, u)` is where the
 * held edge is, u from 0 to 1 along it; `along` is the way it goes from there at first.
 */
export function cloth({ cols = 9, rows = 7, wide, tall, anchor, along = [1, 0, 0], wind = () => [0, 0, 0], weight = 700, drag = 1.6 }) {
    const n = cols * rows, dx = wide / (cols - 1), dy = tall / (rows - 1), id = (i, j) => (j * cols + i) * 3, SUB = 6, ROUNDS = 5, links = [];
    const link = (a, b, long) => links.push([a, b, long]);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        if (i + 1 < cols) link(id(i, j), id(i + 1, j), dx);
        if (j + 1 < rows) link(id(i, j), id(i, j + 1), dy);
        if (i + 1 < cols && j + 1 < rows) { link(id(i, j), id(i + 1, j + 1), Math.hypot(dx, dy)); link(id(i + 1, j), id(i, j + 1), Math.hypot(dx, dy)); }
        // It does not fold sharply.
        if (i + 2 < cols) link(id(i, j), id(i + 2, j), dx * 2);
    }
    const begin = () => {
        const p = [];
        for (let j = 0; j < rows; j++) { const a = anchor(0, j / (rows - 1)); for (let i = 0; i < cols; i++) p.push(a[0] + along[0] * dx * i, a[1] + along[1] * dx * i, a[2] + along[2] * dx * i + Math.sin(i * 0.9 + j * 0.4)); }
        return [...p, ...Array(n * 3).fill(0)];
    };
    const at = kept(begin, (before, t, dt) => {
        const s = Float64Array.from(before), h = dt / SUB, still = Math.exp(-drag * h);
        for (let k = 1; k <= SUB; k++) {
            const was = s.slice(0, n * 3), now = t - dt + h * k;
            for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
                const q = id(i, j);
                if (i === 0) { anchor(now, j / (rows - 1)).forEach((v, e) => { s[q + e] = v; }); continue; }
                const w = wind(now, s[q]);
                for (let e = 0; e < 3; e++) { const v = (s[n * 3 + q + e] + (w[e] + (e === 1 ? weight : 0)) * h) * still; s[q + e] += v * h; }
            }
            for (let r = 0; r < ROUNDS; r++) for (const [a, b, long] of links) {
                const x = s[b] - s[a], y = s[b + 1] - s[a + 1], z = s[b + 2] - s[a + 2], l = Math.hypot(x, y, z) || 1e-6, held = a % (cols * 3) === 0, stuck = b % (cols * 3) === 0;
                if (held && stuck) continue;
                const off = (l - long) / l, ka = held ? 0 : stuck ? 1 : 0.5, kb = stuck ? 0 : held ? 1 : 0.5;
                s[a] += x * off * ka; s[a + 1] += y * off * ka; s[a + 2] += z * off * ka;
                s[b] -= x * off * kb; s[b + 1] -= y * off * kb; s[b + 2] -= z * off * kb;
            }
            for (let q = 0; q < n * 3; q++) s[n * 3 + q] = (s[q] - was[q]) / h;
        }
        return s;
    });
    return (t) => { const flat = triples(at(t).subarray(0, n * 3)); return Array.from({ length: rows }, (_, j) => flat.slice(j * cols, (j + 1) * cols)); };
}
