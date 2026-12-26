// breeze.js — one wind over a whole place: what blows here now blows a little further on a little later.
//
//   import { createBreeze } from '/lib/draw/breeze.js';
//   const air = createBreeze({ blows: (t) => 1 + 5 * gust(t), way: [0.8, 0, 0.6], carry: 3 });
//   air.at([x, y, z], t)          // [x, y, z] m/s there and then; y down, z toward us, places in metres
//   air.hard([x, y, z], t)        // how hard it blows there, without its eddies
//   air.reaches([x, y, z])        // how many seconds after `from` a gust comes to a place
//
// `blows(t)` is how hard it blows (m/s) at `from`; `carry` (m/s) how fast a gust goes over the ground. In it go eddies of many sizes, from
// `large` to `small` metres, carried along: `rough` how strong they are beside the wind that brings them (0.1 over water, 0.25 in a
// yard, 0.5 behind a house). Large ones turn it and come seldom, small ones shiver. The same `seed` is the same air.
import { chance } from '/lib/draw/line.js';
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

export function createBreeze({ blows = () => 4, way = [1, 0, 0], carry = 4, from = [0, 0, 0], rough = 0.25, large = 4, small = 0.35, many = 28, seed = 1 } = {}) {
    if (!(carry > 0)) throw new RangeError('a breeze has to go somewhere: carry is over 0');
    const w = unit(way), waves = [], K = new Float64Array(many * 8); let sum = 0;
    for (let i = 0; i < many; i++) {
        const c = (k) => chance(seed, i, k), size = large * (small / large) ** ((i + c(1)) / many), z = 2 * c(2) - 1, a = 2 * Math.PI * c(3), r = Math.sqrt(1 - z * z), k = [r * Math.cos(a), z, r * Math.sin(a)].map((v) => v * 2 * Math.PI / size);
        // Air goes round and does not pile up: an eddy blows across the way it is laid out. Larger ones are stronger.
        const e = unit(cross(k, [c(4) - 0.5, c(5) - 0.5, c(6) - 0.5])), much = (size / large) ** (1 / 3); sum += much * much / 2; waves.push([k, e, much, 2 * Math.PI * c(7)]);
    }
    waves.forEach(([k, e, much, phase], i) => K.set([...k, ...e.map((v) => v * much / Math.sqrt(sum / 3)), phase, dot(k, w) * carry], i * 8));
    const reaches = (p) => dot([p[0] - from[0], p[1] - from[1], p[2] - from[2]], w) / carry, hard = (p, t) => Math.max(0, blows(t - reaches(p)));
    /** The wind at x, y, z, into `out` from `o` on: for many places at once. */
    const into = (out, o, x, y, z, t) => {
        const h = Math.max(0, blows(t - ((x - from[0]) * w[0] + (y - from[1]) * w[1] + (z - from[2]) * w[2]) / carry)), m = h * rough; let a = 0, b = 0, c = 0;
        if (m > 0) for (let i = 0; i < K.length; i += 8) { const s = Math.sin(K[i] * x + K[i + 1] * y + K[i + 2] * z + K[i + 6] - K[i + 7] * t); a += K[i + 3] * s; b += K[i + 4] * s; c += K[i + 5] * s; }
        out[o] = w[0] * h + a * m; out[o + 1] = w[1] * h + b * m; out[o + 2] = w[2] * h + c * m;
    };
    return { way: w, carry, reaches, hard, into, at(p, t) { const out = [0, 0, 0]; into(out, 0, p[0], p[1], p[2], t); return out; } };
}
