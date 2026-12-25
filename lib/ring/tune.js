// tune.js — a shape changed until it rings as wanted, as a founder does it: by how thick it is, and where, and by its outline.
//
//   import { founded, PARTIALS } from '/lib/ring/tune.js';
//   const f = founded(bell({ wide: 1.2 }), { hum: 0.5, prime: 1, tierce: 1.2, quint: 1.5, nominal: 2 });
//   f.shape;  f.cents;                      // { hum: 0.3, ... }: how far off each still is
//   founded(shape, { '2,1': 440 }, { by: 'hz' });       // or modes by their waves and place, at pitches
//
// The metal gets thicker or thinner towards the inside, smoothly, by no more than it must. The outside stays, as when a
// cast bell is turned on the lathe, unless `outline` lets it move, as when one is drawn.
import { mesh, waves } from './modes.js';

/** What bell founders call the lowest ways a bell rings: [waves round, place among those]. */
export const PARTIALS = { hum: [2, 1], prime: [2, 2], tierce: [3, 1], quint: [3, 2], nominal: [4, 1], superquint: [5, 1], octave: [6, 1] };
const modeOf = (name) => PARTIALS[name] || name.split(',').map(Number);

/** The pitches in Hz of some modes, by name: `{ hum: 220.1, ... }`. */
export function partials(shape, names = Object.keys(PARTIALS), { bricks = 0 } = {}) {
    const grid = mesh(shape, { bricks }), most = new Map(), out = {};
    for (const name of names) { const [m, n] = modeOf(name); if (!(m >= 0 && n >= 1)) throw new Error(`no partial '${name}': ${Object.keys(PARTIALS).join(', ')}, or '3,2'`); most.set(m, Math.max(most.get(m) || 0, n)); }
    const got = new Map([...most].map(([m, count]) => [m, waves(shape, grid, m, { count })]));
    for (const name of names) { const [m, n] = modeOf(name); out[name] = got.get(m)[n - 1].hz; }
    return out;
}

// What may change of n stations: n thicknesses, n widths and the height, each about 0. Those on the axis stay on it.
function changed(stations, x, wide) {
    const n = stations.length, tall = x.length > n ? Math.exp(x[2 * n]) : 1;
    return stations.map(([r, z, a, b], i) => {
        const t = Math.exp(x[i]), out = x.length > n && r > 0 ? Math.max(-0.9 * r, x[n + i] * wide * 0.25) : 0;
        return [r + out, z * tall, a > 0 ? Math.max(0, r + (a - r) * t + out) : 0, z * tall + (b - z) * t];
    });
}

/**
 * `wanted` is how the partials stand to one another; with `by: 'hz'` their pitches. `weights` says which matter most, `ease`
 * how little it minds changing the metal, `outline` the same of the outside (0: it stays), `most` how far a wall may go from
 * what it was (a factor). Gives the `shape`, the `cents` each is off, `pitch` (Hz of a wanted 1), `partials` and `rounds`.
 */
export function founded(shape, wanted, { by = 'ratio', weights = {}, ease = 1, outline = 0, most = 2, rounds = 24 } = {}) {
    const names = Object.keys(wanted), n = shape.stations.length, free = by === 'ratio', cents = (r) => 1200 * Math.log2(r), size = outline ? 2 * n + 1 : n;
    const make = (x) => shape.with(changed(shape.stations, x, shape.wide)), w = names.map((k) => weights[k] ?? 1), sum = w.reduce((a, b) => a + b, 0);
    // Of ratios, the pitch itself is no fault: the mean comes off. `bricks` 20 to go by, the full number at the end.
    const heard = (x, bricks = 20) => { const p = partials(make(x), names, { bricks }); return names.map((k) => cents(p[k] / wanted[k])); };
    const faults = (h) => { const c = free ? h.reduce((a, v, i) => a + v * w[i], 0) / sum : 0; return h.map((v) => v - c); }, cost = (f) => f.reduce((a, v, i) => a + (v * w[i]) ** 2, 0);
    let at = new Float64Array(size), done = 0, now = heard(at), stiff = 1;
    const wishes = []; let pull = 0.5;
    for (const [from, much] of outline ? [[0, 1 / ease], [n, 2 / outline]] : [[0, 1 / ease]]) {
        for (let i = 0; i < n; i++) wishes.push([[from + i, 0.2 * much]]);
        for (let i = 1; i < n - 1; i++) wishes.push([[from + i - 1, -much], [from + i, 2 * much], [from + i + 1, -much]]);
    }
    if (outline) wishes.push([[2 * n, 1 / outline]]);
    const pulled = (x) => wishes.reduce((s, some) => s + (pull * some.reduce((q, [i, v]) => q + v * x[i], 0)) ** 2, 0);
    // The coarse grid is a few cents sharp: by so much each aims lower.
    const fine = heard(at, 0).map((v, i) => v - now[i]); let bias = fine, best = cost(faults(now.map((v, i) => v + bias[i])));
    for (; done < rounds && Math.sqrt(best / names.length) > 0.3; done++) {
        const J = names.map(() => new Float64Array(size)), step = 0.01;
        for (let i = 0; i < size; i++) { const x = at.slice(); x[i] += step; const h = heard(x); for (let k = 0; k < names.length; k++) J[k][i] = (h[k] - now[k]) / step; }
        if (free) for (let i = 0; i < size; i++) { let c = 0; for (let k = 0; k < names.length; k++) c += J[k][i] * w[k] / sum; for (let k = 0; k < names.length; k++) J[k][i] -= c; }
        const f = faults(now.map((v, i) => v + bias[i])); let better = false;
        for (let tries = 0; tries < 6 && !better; tries++, stiff *= 3) {
            // The partials, then two wishes: that it end near what it was, and that neighbours change alike.
            const rows = [], b = [];
            for (let k = 0; k < names.length; k++) { rows.push(Array.from(J[k], (v) => v * w[k])); b.push(-f[k] * w[k]); }
            for (const some of wishes) { const r = new Array(size).fill(0); let is = 0; for (const [i, v] of some) { r[i] = pull * v; is += r[i] * at[i]; } rows.push(r); b.push(-is); }
            // And not too far at once.
            for (let i = 0; i < size; i++) { const r = new Array(size).fill(0); r[i] = 20 * stiff; rows.push(r); b.push(0); }
            const { x } = bro.linalg.leastSquares(rows, b), far = Math.max(...Array.from(x, Math.abs)), k = Math.min(1, 0.25 / far), lim = Math.log(most);
            const next = at.map((v, i) => Math.max(-lim, Math.min(lim, v + k * x[i]))), h = heard(next), c = cost(faults(h.map((v, i) => v + bias[i]))), d = c + pulled(next), was = best + pulled(at);
            if (d < was) { at = next; now = h; best = c; better = d < was * 0.95; stiff = Math.max(0.001, stiff / 9); if (!better) break; }
        }
        // As near as this pull lets it: a weaker one.
        if (!better) { if (pull < 1e-3) break; pull /= 5; stiff = Math.min(stiff, 1); }
        bias = heard(at, 0).map((v, i) => v - now[i]); best = cost(faults(now.map((v, i) => v + bias[i])));
    }
    const last = make(at), p = partials(last, names), f = faults(names.map((k) => cents(p[k] / wanted[k]))), off = {};
    names.forEach((k, i) => { off[k] = f[i]; });
    return { shape: last, cents: off, pitch: free ? Math.exp(names.reduce((a, k, i) => a + w[i] * Math.log(p[k] / wanted[k]), 0) / sum) : 1, partials: p, thickness: Array.from(at.subarray(0, n), Math.exp), rounds: done };
}

/** The same shape at the size at which one partial has a pitch: a small bell is a large one, scaled. */
export const sized = (shape, name, hz) => shape.scaled(partials(shape, [name])[name] / hz);
