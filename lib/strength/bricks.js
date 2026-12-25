// lib/strength/bricks.js — a part in bricks (grid.js) under its loads, solved on the GPU
// (solve.js): what holds it, what pulls, and the stress as it is between the bricks' places.
//
// It takes and gives what elements.js does: mm, N, N/mm2.

import { AT, find, finer, gridOf, overFaces, SHARE, weights } from './grid.js';
import { forces, solve, stresses, system } from './solve.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Places over a region: { faces, where }, where `where(place, face)` leaves out a part of them. */
const over = (grid, r, f) => overFaces(grid, r.faces, r.where ? (e, t, p, n, area, face) => { if (r.where(p, face)) f(e, t, p, n, area); } : f);

function loadsOn(grid, loads, density) {
    const f = new Float64Array(3 * grid.nodes), N = new Float64Array(27), sum = [0, 0, 0];
    let size = 0;
    const push = (e, t, v) => { size += Math.hypot(...v); weights(t, N); for (let a = 0; a < 27; a++) { const n = 3 * grid.conn[27 * e + a]; f[n] += N[a] * v[0]; f[n + 1] += N[a] * v[1]; f[n + 2] += N[a] * v[2]; } for (let i = 0; i < 3; i++) sum[i] += v[i]; };
    for (const l of loads) {
        if (l.kind === 'gravity') {
            for (let e = 0; e < grid.cells; e++) {
                const v = [0, 1, 2].reduce((p, a) => p * (grid.lines[a][grid.ijk[3 * e + a] + 1] - grid.lines[a][grid.ijk[3 * e + a]]), 1);
                for (let q = 0; q < 64; q++) { const w = grid.fill[64 * e + q] * v * SHARE[q & 3] * SHARE[(q >> 2) & 3] * SHARE[q >> 4] * density * 1e-9; if (w) push(e, [AT[q & 3], AT[(q >> 2) & 3], AT[q >> 4]], l.g.map((c) => c * w)); }
            }
            continue;
        }
        // Spread so that the whole of it is what was asked for.
        let whole = 0;
        const F = l.force && Math.hypot(...l.force), way = F ? l.force.map((c) => c / F) : null, arm = (p) => { const r = sub(p, l.axis.origin); return cross(l.axis.dir, r); };
        over(grid, l, (e, t, p, n, area) => { whole += area * (l.kind === 'torque' ? dot(arm(p), arm(p)) : l.bearing ? Math.max(0, -dot(n, way)) ** 2 : l.spread ? l.spread(p) : 1); });
        if (!(whole > 0)) throw new RangeError(l.bearing ? 'strength: a force that bears on a face pushes into it, and nothing of the picked faces is in its way' : 'strength: the loaded faces have no area');
        over(grid, l, (e, t, p, n, area) => {
            if (l.kind === 'pressure') push(e, t, n.map((c) => -c * l.pressure * area));
            else if (l.kind === 'torque') push(e, t, arm(p).map((c) => c * l.torque / whole * area));
            else if (l.bearing) { const s = Math.max(0, -dot(n, way)); if (s) push(e, t, n.map((c) => -c * F * s / whole * area)); } else { const s = area * (l.spread ? l.spread(p) : 1) / whole; if (s) push(e, t, l.force.map((c) => c * s)); }
        });
    }
    return { f, sum, size };
}

// The faces that are held, as stiff springs all over them; and whether they hold the part at all. A way that nothing holds
// and the loads (`sum`, of `total` in all) do not push is held at one place, which then bears nothing.
function holdsOn(grid, fixes, E, { sum, size: total }) {
    const holds = new Map(), N = new Float64Array(27), stiff = 100 * E / grid.h, G = new Float64Array(36), { min, max } = grid.solid.bounds, mid = min.map((v, i) => (v + max[i]) / 2), size = Math.hypot(...sub(max, min)) / 2;
    let whole = 0;
    for (const x of fixes) over(grid, x, (e, t, p, n, area) => {
        let M = holds.get(e);
        if (!M) holds.set(e, M = new Float64Array(2187));
        weights(t, N);
        const w = stiff * area, r = sub(p, mid).map((v) => v / size);
        for (let c = 0; c < 3; c++) if (x.mask[c]) {
            for (let a = 0; a < 27; a++) { const k = w * N[a], o = 729 * c + 27 * a; for (let b = 0; b < 27; b++) M[o + b] += k * N[b]; }
            // How the six movements of a stiff body show here along this axis.
            const m = [0, 0, 0, 0, 0, 0];
            m[c] = 1;
            for (let k = 0; k < 3; k++) { const u = [0, 0, 0]; u[k] = 1; m[3 + k] = cross(u, r)[c]; }
            for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) G[6 * i + j] += area * m[i] * m[j];
        }
        whole += area;
    });
    const NAMES = ['slide along x', 'slide along y', 'slide along z', 'turn about x', 'turn about y', 'turn about z'], loose = [], afloat = [];
    for (let i = 0; i < 6; i++) {
        if (G[7 * i] < 1e-7 * whole) {
            if (i < 3 && whole > 0 && Math.abs(sum[i]) <= 1e-6 * total) afloat.push(i); else loose.push(NAMES[i]);
            continue;
        }
        for (let j = i + 1; j < 6; j++) { const k = G[6 * j + i] / G[7 * i]; for (let m = i; m < 6; m++) G[6 * j + m] -= k * G[6 * i + m]; }
    }
    if (loose.length || !(whole > 0)) throw new Error(`strength: what holds the part lets it ${(loose.length ? [...afloat.map((i) => NAMES[i]), ...loose] : ['go']).join(' and ')}`);
    if (afloat.length) {
        // The node in the middle of the brick nearest the part's middle.
        const off = (e) => Math.hypot(...[0, 1, 2].map((a) => (grid.lines[a][grid.ijk[3 * e + a]] + grid.lines[a][grid.ijk[3 * e + a] + 1]) / 2 - mid[a]));
        let e = 0;
        for (let k = 1; k < grid.cells; k++) if (off(k) < off(e)) e = k;
        if (!holds.has(e)) holds.set(e, new Float64Array(2187));
        for (const c of afloat) holds.get(e)[729 * c + 28 * 13] += stiff * grid.h * grid.h;
    }
    return holds;
}

/** Stress at any place of the part: about each corner of the grid the best curved field through the bricks' places round it, blended. */
class Field {
    constructor(grid, raw) { this.grid = grid; this.raw = raw; this.known = new Map(); }
    corner(I, J, K) {
        const { lines: G, n, at, fill } = this.grid, id = (K * (n[1] + 1) + J) * (n[0] + 1) + I, old = this.known.get(id);
        if (old) return old;
        const c = [I, J, K], x0 = c.map((v, a) => G[a][v]), h = c.map((v, a) => Math.max(v ? G[a][v] - G[a][v - 1] : 0, v < n[a] ? G[a][v + 1] - G[a][v] : 0)), A = new Float64Array(100), B = new Float64Array(60), m = new Float64Array(10);
        let whole = 0;
        for (let k = K - 1; k <= K; k++) for (let j = J - 1; j <= J; j++) for (let i = I - 1; i <= I; i++) {
            if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) continue;
            const e = at[(k * n[1] + j) * n[0] + i];
            if (e < 0) continue;
            const d = [G[0][i + 1] - G[0][i], G[1][j + 1] - G[1][j], G[2][k + 1] - G[2][k]], v = d[0] * d[1] * d[2] / (h[0] * h[1] * h[2]);
            for (let q = 0; q < 64; q++) {
                const w = v * fill[64 * e + q] * SHARE[q & 3] * SHARE[(q >> 2) & 3] * SHARE[q >> 4];
                if (!(w > 0)) continue;
                const x = (G[0][i] + d[0] * AT[q & 3] - x0[0]) / h[0], y = (G[1][j] + d[1] * AT[(q >> 2) & 3] - x0[1]) / h[1], z = (G[2][k] + d[2] * AT[q >> 4] - x0[2]) / h[2], o = 6 * (64 * e + q);
                m[0] = 1; m[1] = x; m[2] = y; m[3] = z; m[4] = x * x; m[5] = y * y; m[6] = z * z; m[7] = x * y; m[8] = y * z; m[9] = z * x;
                for (let a = 0; a < 10; a++) { const wa = w * m[a]; for (let b = 0; b <= a; b++) A[10 * a + b] += wa * m[b]; for (let s = 0; s < 6; s++) B[6 * a + s] += wa * this.raw[o + s]; }
                whole += w;
            }
        }
        // Where the places say little of how it bends, it does not.
        for (let a = 0; a < 10; a++) A[11 * a] += whole * (a === 0 ? 0 : a < 4 ? 1e-6 : 1e-4) + 1e-300;
        for (let a = 0; a < 10; a++) {
            for (let b = 0; b <= a; b++) { let s = A[10 * a + b]; for (let k = 0; k < b; k++) s -= A[10 * a + k] * A[10 * b + k]; A[10 * a + b] = a === b ? Math.sqrt(Math.max(s, 1e-300)) : s / A[11 * b]; }
            for (let s = 0; s < 6; s++) { let t = B[6 * a + s]; for (let k = 0; k < a; k++) t -= A[10 * a + k] * B[6 * k + s]; B[6 * a + s] = t / A[11 * a]; }
        }
        for (let a = 9; a >= 0; a--) for (let s = 0; s < 6; s++) { let t = B[6 * a + s]; for (let k = a + 1; k < 10; k++) t -= A[10 * k + a] * B[6 * k + s]; B[6 * a + s] = t / A[11 * a]; }
        const out = whole > 0 ? { B, h, x0 } : { none: true };
        this.known.set(id, out);
        return out;
    }
    at(p, e, t) {
        const { ijk } = this.grid, out = [0, 0, 0, 0, 0, 0], u = t.map((v) => Math.min(1, Math.max(0, v)));
        let whole = 0;
        for (let c = 0; c < 8; c++) {
            const w = (c & 1 ? u[0] : 1 - u[0]) * (c & 2 ? u[1] : 1 - u[1]) * (c & 4 ? u[2] : 1 - u[2]);
            if (w < 1e-9) continue;
            const f = this.corner(ijk[3 * e] + (c & 1), ijk[3 * e + 1] + ((c >> 1) & 1), ijk[3 * e + 2] + (c >> 2));
            if (f.none) continue;
            const x = (p[0] - f.x0[0]) / f.h[0], y = (p[1] - f.x0[1]) / f.h[1], z = (p[2] - f.x0[2]) / f.h[2], m = [1, x, y, z, x * x, y * y, z * z, x * y, y * z, z * x];
            for (let s = 0; s < 6; s++) { let v = 0; for (let a = 0; a < 10; a++) v += m[a] * f.B[6 * a + s]; out[s] += w * v; }
            whole += w;
        }
        return whole ? out.map((v) => v / whole) : out;
    }
}

/** What the bricks say of a part under loads. `like` is an answer for the same part held the same: its grid serves again. */
export class Bricks {
    constructor(part, material, fixes, loads, { size, like = null, ...o }) {
        const grid = like ? like.grid : gridOf(part, size), pushed = loadsOn(grid, loads, material.density), { f, sum } = pushed, sys = like ? like.system : system(grid, material, holdsOn(grid, fixes, material.E, pushed)), answer = solve(sys, f, o);
        if (!(answer.residual < 1e-4)) throw new Error(`strength: no answer came out (${answer.residual.toExponential(1)} of the loads is left over after ${answer.steps} steps); take other bricks with size`);
        Object.assign(this, { kind: 'bricks', grid, system: sys, material, fixes, u: answer.u, size: grid.h, count: grid.cells, nodes: grid.nodes, steps: answer.steps, residual: answer.residual, applied: sum, error: null });
        this.field = new Field(grid, stresses(sys, answer.u));
        const s = this.surface = { ...(like ? like.surface : finer(grid.mesh, 0.7 * grid.h)) }, count = s.positions.length / 3, N = new Float64Array(27);
        s.move = new Float32Array(3 * count);
        s.stress = new Float32Array(6 * count);
        for (let i = 0; i < count; i++) {
            const p = [s.positions[3 * i], s.positions[3 * i + 1], s.positions[3 * i + 2]], at = find(grid, p, [-s.normals[3 * i], -s.normals[3 * i + 1], -s.normals[3 * i + 2]]);
            if (!at) continue;
            weights(at.t, N);
            s.move.set(this.moveIn(at.e, N), 3 * i);
            s.stress.set(this.field.at(p, at.e, at.t), 6 * i);
        }
    }
    moveIn(e, N) {
        const { conn } = this.grid, o = [0, 0, 0];
        for (let a = 0; a < 27; a++) { const n = 3 * conn[27 * e + a]; o[0] += N[a] * this.u[n]; o[1] += N[a] * this.u[n + 1]; o[2] += N[a] * this.u[n + 2]; }
        return o;
    }
    /** { move, stress } at a place, or null outside. */
    at(p) { const at = find(this.grid, p); return at ? { move: this.moveIn(at.e, weights(at.t)), stress: this.field.at(p, at.e, at.t) } : null; }
    /** What each fix gives back, in N. */
    get reactions() {
        const N = new Float64Array(27), k = 100 * this.material.E / this.grid.h;
        return (this._back ||= this.fixes.map((x) => { const force = [0, 0, 0]; over(this.grid, x, (e, t, p, n, area) => { const u = this.moveIn(e, weights(t, N)); for (let c = 0; c < 3; c++) if (x.mask[c]) force[c] -= k * area * u[c]; }); return { name: x.name, force }; }));
    }
    get energy() { const f = forces(this.system, this.u); return f.reduce((s, v, i) => s + v * this.u[i], 0) / 2; }
}
