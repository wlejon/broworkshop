// cloth.js — what cloth sounds like as it moves: it hisses along itself, and cracks where it is stopped.
//
//   import { hem, flapping } from '/lib/foley/cloth.js';
//   const moves = hem(sheet, { from: 0, to: 36, metres: 0.0035 });             // a drape of lib/draw/drape.js: how fast it goes, and how suddenly it is stopped
//   const x = flapping(moves, { square: 1.6, weight: 0.15, wet: 0.2, seed: 2 });   // pascals at 1 m, from `from` on
//
// The sound is the drawing's: `hem()` follows some places along the cloth's free edge. Cloth that goes by fast rubs and
// leaks air, louder and brighter the faster; where an edge is brought up short, that is a crack, sharp for a light cloth
// (`weight`, kg to a square metre: a handkerchief 0.08, a sheet 0.15, sailcloth 0.4), with a thud under it that is lower the larger the
// cloth (`square` metres). `wet` 0 to 1 takes the top off and adds to the thud. Or give your own `moves`: { hz, speed, stop }, m/s and m/s².
import { RATE } from '/lib/sing/voice.js';
import { band } from '/lib/foley/foley.js';
import { dice } from '/lib/foley/touch.js';

/** How a drape's free edge goes between two times: { hz, speed, stop, places }, in metres, its quickest place counting most. */
export function hem(drape, { from = 0, to, metres = 0.0035, hz = 24, places = 7 }) {
    const n = Math.ceil((to - from) * hz) + 1, at = Array.from({ length: n }, (_, i) => { const { p, cols, rows } = drape.at(from + i / hz); return Array.from({ length: places }, (_, q) => { const k = ((rows - 1) * cols + Math.round(q / (places - 1) * (cols - 1))) * 3; return [p[k] * metres, p[k + 1] * metres, p[k + 2] * metres]; }); });
    const v = at.map((now, i) => now.map((q, e) => { const a = at[Math.max(0, i - 1)][e], b = at[Math.min(n - 1, i + 1)][e], s = hz / (i > 0 && i < n - 1 ? 2 : 1); return [(b[0] - a[0]) * s, (b[1] - a[1]) * s, (b[2] - a[2]) * s]; }));
    const most = (list) => Math.cbrt(list.reduce((s, x) => s + x ** 3, 0) / list.length), speed = v.map((l) => most(l.map((q) => Math.hypot(...q)))), stop = v.map((l, i) => most(l.map((q, e) => { const a = v[Math.max(0, i - 1)][e], b = v[Math.min(n - 1, i + 1)][e]; return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * hz / 2; })));
    return { hz, speed: Float32Array.from(speed), stop: Float32Array.from(stop), places };
}

export function flapping({ hz, speed, stop }, { square = 1.5, weight = 0.15, wet = 0, seed = 1 } = {}) {
    const n = Math.ceil(speed.length / hz * RATE), out = new Float32Array(n), rnd = dice(seed), of = (list, i) => { const x = Math.min(list.length - 1.001, i / RATE * hz), k = Math.floor(x); return list[k] + (list[k + 1] - list[k]) * (x - k); };
    const big = Math.sqrt(square), dull = Math.min(1, wet * 0.6 + weight * 0.9);
    // The rub: noise that opens upward with speed.
    let a = 0, b = 0, c = 0, near = 1; for (let i = 0; i < n; i++) { const v = of(speed, i), g = 0.0022 * Math.min(12, v) ** 1.6 * big, cut = Math.min(0.75, (0.06 + 0.05 * v) * (1 - 0.6 * dull)); if (i % 700 === 0) near = 0.6 + 0.8 * rnd(); a += (rnd() * 2 - 1 - a) * cut; b += (a - b) * 0.035; c += (near - c) * 0.002; out[i] = (a - b) * g * c; }
    // The cracks: where it is stopped hardest, a few at each, since an edge does not stop all at once.
    const mean = stop.reduce((s, v) => s + v, 0) / stop.length;
    for (let k = 1; k + 1 < stop.length; k++) {
        if (!(stop[k] >= stop[k - 1] && stop[k] > stop[k + 1] && stop[k] > Math.max(18, mean * 0.8))) continue;
        const hard = Math.min(1.4, stop[k] / 110), many = 1 + Math.floor(rnd() * 3), low = band(95 / big * (1 - 0.25 * dull), 45);
        for (let q = 0; q < many; q++) {
            const at = Math.floor((k / hz + q * (0.012 + 0.03 * rnd()) + 0.01 * rnd()) * RATE), g = hard ** 1.7 * (q ? 0.3 + 0.4 * rnd() : 1), tau = (0.004 + 0.007 * dull + 0.004 * rnd()) * RATE, long = Math.floor(tau * 9 + 0.12 * RATE); let s = 0, d = 0; const cut = 0.7 - 0.5 * dull;
            for (let i = 0; i < long && at + i < n; i++) { const x = rnd() * 2 - 1; s += (x - s) * cut; d += (s - d) * 0.06; const thud = low(x * Math.exp(-i / (0.018 * RATE))); out[at + i] += (s - d) * Math.min(1, i / 18) * Math.exp(-i / tau) * 0.32 * g * big + thud * 0.5 * g * (0.6 + dull) * big; }
        }
    }
    return out;
}
