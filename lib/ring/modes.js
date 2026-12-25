// modes.js — how a round thing can ring: its own ways of moving, each with its pitch.
//
//   import { bell } from '/lib/ring/shape.js';
//   import { modes } from '/lib/ring/modes.js';
//   const m = modes(bell({ wide: 1.2 }), { upTo: 6000 });
//   m.list[0];        // { m: 2, n: 1, hz, ... }: `m` waves round the rim, the n-th of its kind from below
//
// The section is cut into bricks with curved edges (eight nodes, elastic all through, no thin-shell shortcut), and what
// goes round the axis is a cosine of m waves. Each m is a small problem of its own, solved exactly by bro.linalg.
import { along } from './shape.js';

const G3 = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];

/** The section as bricks: `at` [r, z] of each node, `bricks` of eight, and the skin round it. */
export function mesh(shape, { bricks = 0, deep = 1 } = {}) {
    const first = along(shape.stations, 100), long = first.reduce((s, p, i) => i ? s + Math.hypot(p[0] - first[i - 1][0], p[1] - first[i - 1][1]) : 0, 0);
    const n = bricks || 44, rows = 2 * n + 1, cols = 2 * deep + 1, line = along(shape.stations, 2 * n), at = [], id = new Int32Array(rows * cols).fill(-1);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        if (i % 2 && j % 2) continue;
        const u = j / (cols - 1), p = line[i]; id[i * cols + j] = at.length; at.push([p[0] + (p[2] - p[0]) * u, p[1] + (p[3] - p[1]) * u]);
    }
    const list = [], N = (i, j) => id[i * cols + j];
    for (let i = 0; i < 2 * n; i += 2) for (let j = 0; j < 2 * deep; j += 2) list.push([N(i, j), N(i + 2, j), N(i + 2, j + 2), N(i, j + 2), N(i + 1, j), N(i + 2, j + 1), N(i + 1, j + 2), N(i, j + 1)]);
    const outer = [], inner = []; for (let i = 0; i < rows; i++) { outer.push(N(i, 0)); inner.push(N(i, cols - 1)); }
    return { at, bricks: list, outer, inner, line, long };
}

// Of a brick at (a, b): the eight weights and their slopes.
function weights(a, b) {
    const w = new Float64Array(8), da = new Float64Array(8), db = new Float64Array(8), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const [x, y] = C[k], p = 1 + a * x, q = 1 + b * y, s = a * x + b * y - 1; w[k] = p * q * s / 4; da[k] = x * q * (s + p) / 4; db[k] = y * p * (s + q) / 4; }
    w[4] = (1 - a * a) * (1 - b) / 2; da[4] = -a * (1 - b); db[4] = -(1 - a * a) / 2;
    w[5] = (1 + a) * (1 - b * b) / 2; da[5] = (1 - b * b) / 2; db[5] = -b * (1 + a);
    w[6] = (1 - a * a) * (1 + b) / 2; da[6] = -a * (1 + b); db[6] = (1 - a * a) / 2;
    w[7] = (1 - a) * (1 - b * b) / 2; da[7] = -(1 - b * b) / 2; db[7] = -b * (1 - a);
    return [w, da, db];
}
const POINTS = G3.flatMap(([a, u]) => G3.map(([b, v]) => ({ by: weights(a, b), w: u * v })));

/** Stiffness and mass for `m` waves round. The three ways at a node: out, up, and round; round is left out for m = 0, where it is silent. */
function system(grid, { E, nu, rho }, m, fixed) {
    const ways = m ? 3 : 2, of = new Int32Array(grid.at.length * 3).fill(-1); let size = 0;
    for (let i = 0; i < grid.at.length; i++) if (!fixed[i]) for (let k = 0; k < ways; k++) of[3 * i + k] = size++;
    const lam = E * nu / ((1 + nu) * (1 - 2 * nu)), mu = E / (2 * (1 + nu)), about = m ? Math.PI : 2 * Math.PI, I = [], J = [], K = [], M = [];
    const k = new Float64Array(576), q = new Float64Array(64), B = new Float64Array(6 * 24);
    for (const b of grid.bricks) {
        k.fill(0); q.fill(0);
        for (const { by: [w, da, db], w: part } of POINTS) {
            let r = 0, ra = 0, rb = 0, za = 0, zb = 0;
            for (let e = 0; e < 8; e++) { const p = grid.at[b[e]]; r += w[e] * p[0]; ra += da[e] * p[0]; rb += db[e] * p[0]; za += da[e] * p[1]; zb += db[e] * p[1]; }
            const det = ra * zb - rb * za, vol = Math.abs(det) * part * r * about; r = Math.max(r, 1e-9); B.fill(0);
            for (let e = 0; e < 8; e++) {
                const dr = (da[e] * zb - db[e] * za) / det, dz = (db[e] * ra - da[e] * rb) / det, h = w[e] / r, c = 3 * e;
                B[c] = dr; B[24 + c + 1] = dz; B[48 + c] = h; B[48 + c + 2] = m * h;
                B[72 + c] = dz; B[72 + c + 1] = dr; B[96 + c + 2] = dz; B[96 + c + 1] = -m * h; B[120 + c + 2] = dr - h; B[120 + c] = -m * h;
                for (let f = 0; f < 8; f++) q[8 * e + f] += w[e] * w[f] * rho * vol;
            }
            for (let x = 0; x < 24; x++) {
                const a = B[x], d = B[24 + x], h = B[48 + x], t = lam * (a + d + h), s = [t + 2 * mu * a, t + 2 * mu * d, t + 2 * mu * h, mu * B[72 + x], mu * B[96 + x], mu * B[120 + x]];
                for (let y = 0; y < 24; y++) k[24 * x + y] += vol * (s[0] * B[y] + s[1] * B[24 + y] + s[2] * B[48 + y] + s[3] * B[72 + y] + s[4] * B[96 + y] + s[5] * B[120 + y]);
            }
        }
        for (let x = 0; x < 24; x++) {
            const i = of[3 * b[(x / 3) | 0] + x % 3]; if (i < 0) continue;
            for (let y = 0; y < 24; y++) { const j = of[3 * b[(y / 3) | 0] + y % 3]; if (j < 0) continue; I.push(i); J.push(j); K.push((k[24 * x + y] + k[24 * y + x]) / 2); M.push(x % 3 === y % 3 ? q[8 * ((x / 3) | 0) + ((y / 3) | 0)] : 0); }
        }
    }
    return { size, of, K: bro.linalg.sparse(size, size, I, J, K), M: bro.linalg.sparse(size, size, I, J, M) };
}

/** Those with `m` waves round, up to `upTo` Hz or `count` of them, from below; what merely drifts or swings is no mode. */
export function waves(shape, grid, m, { upTo = Infinity, count = 0 } = {}) {
    const fixed = grid.at.map(([r, z]) => !!shape.held && shape.held(r, z)), { size, of, K, M } = system(grid, shape.metal, m, fixed), free = m < 2 ? 3 : 0;
    // About how low a bar of this size and metal could be: what lies far below that is the whole thing moving.
    const least = 1e-4 * Math.sqrt(shape.metal.E / shape.metal.rho) / shape.wide, near = -((2 * Math.PI * least * 10) ** 2);
    let want = (count || 12) + free, got;
    for (;;) {
        got = bro.linalg.eigs(K, { b: M, count: Math.min(want, size - 2), near, tolerance: 1e-9 });
        if (count || Math.sqrt(got.values[got.values.length - 1]) / (2 * Math.PI) > upTo || want >= size - 2) break;
        want = Math.ceil(want * 1.8);
    }
    const out = [];
    for (let c = 0; c < got.values.length; c++) {
        const hz = Math.sqrt(Math.max(0, got.values[c])) / (2 * Math.PI); if (hz < least || hz > upTo || count && out.length >= count) continue;
        const move = new Float64Array(grid.at.length * 3); for (let i = 0; i < move.length; i++) if (of[i] >= 0) move[i] = got.vectors.data[of[i] * got.vectors.cols + c];
        out.push({ m, n: out.length + 1, hz, move });
    }
    return out;
}

/**
 * All ways of ringing up to `upTo` Hz, from the lowest. Each has `m` waves round, `n` its place among those, `hz`, and `move`:
 * for each node how far out, up and round it goes, as large as makes the mode's own mass 1 kg. Those with m > 0 are two at
 * one pitch, a cosine and a sine round the axis.
 */
export function modes(shape, { upTo = 6000, bricks = 0, deep = 1 } = {}) {
    const grid = mesh(shape, { bricks, deep }), list = []; let none = 0;
    for (let m = 0; m < 200 && none < 2; m++) { const some = waves(shape, grid, m, { upTo }); list.push(...some); none = some.length || m < 2 ? 0 : none + 1; }
    return { shape, grid, upTo, list: list.sort((a, b) => a.hz - b.hz) };
}
