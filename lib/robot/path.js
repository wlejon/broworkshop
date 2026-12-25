// lib/robot/path.js — smooth ways through sets of joints, as cubic pieces
// whose slope and bend do not jump: through every point, or along straight
// lines whose corners are rounded off.
//
//   const way = Path.through([q0, q1, q2], weights);   way.at(0.4 * way.length);     // { q, d1, d2, d3 }
//   Path.rounded(points, 0.1, weights);                // never outside the corners it cuts

import { zeros, solveDense } from '/lib/model/num/dense.js';
import { fail } from './common.js';

const apart = (a, b, w) => Math.sqrt(a.reduce((s, v, i) => s + ((v - b[i]) * (w ? w[i] : 1)) ** 2, 0));
/** Points without those that repeat the one before them. */
function without(points, w) {
    const out = points.map((p) => Array.from(p)).filter((p, i, l) => i === 0 || apart(p, l[i - 1], w) > 1e-9);
    if (out.length < 2) fail('input', 'a path needs two different points at least');
    if (out.some((p) => p.length !== out[0].length || !p.every(Number.isFinite))) fail('input', 'the points of a path are lists of numbers of one length');
    return out;
}

export class Path {
    /** Knots, and for each piece four rows of coefficients (of 1, h, h^2, h^3, h from the piece's start). */
    constructor(knots, pieces) { this.knots = knots; this.pieces = pieces; this.length = knots[knots.length - 1]; this.n = pieces[0][0].length; }

    /** Through every point, straight at both ends (a natural spline over the points' distances). `weights` say how much each number counts. */
    static through(points, weights = null) {
        const p = without(points, weights), m = p.length - 1, h = Array.from({ length: m }, (_, i) => apart(p[i + 1], p[i], weights)), knots = [0], n = p[0].length;
        for (const v of h) knots.push(knots[knots.length - 1] + v);
        // The bends at the inner points, from the slopes' meeting there.
        const M = Array.from({ length: m + 1 }, () => new Float64Array(n));
        if (m > 1) {
            const A = zeros(m - 1), B = zeros(m - 1, n);
            for (let i = 1; i < m; i++) {
                A[i - 1][i - 1] = 2 * (h[i - 1] + h[i]);
                if (i > 1) A[i - 1][i - 2] = h[i - 1];
                if (i < m - 1) A[i - 1][i] = h[i];
                for (let k = 0; k < n; k++) B[i - 1][k] = 6 * ((p[i + 1][k] - p[i][k]) / h[i] - (p[i][k] - p[i - 1][k]) / h[i - 1]);
            }
            solveDense(A, B, 'the spline').forEach((r, i) => M[i + 1].set(r));
        }
        return new Path(knots, h.map((l, i) => {
            const c = Array.from({ length: 4 }, () => new Float64Array(n));
            for (let k = 0; k < n; k++) { c[0][k] = p[i][k]; c[1][k] = (p[i + 1][k] - p[i][k]) / l - (l * (2 * M[i][k] + M[i + 1][k])) / 6; c[2][k] = M[i][k] / 2; c[3][k] = (M[i + 1][k] - M[i][k]) / (6 * l); }
            return c;
        }));
    }

    /** Along the straight lines between the points, leaving a corner's two sides about `corner` before it (in the weighted distance). */
    static rounded(points, corner, weights = null) {
        const p = without(points, weights), P = [];
        for (let i = 0; i + 1 < p.length; i++) { const n = Math.max(4, Math.ceil((2 * apart(p[i + 1], p[i], weights)) / corner)); for (let k = 0; k < n; k++) P.push(p[i].map((v, j) => v + ((p[i + 1][j] - v) * k) / n)); }
        P.push(p[p.length - 1]);
        const last = P.length - 1;
        // One more at each end, mirrored, so that it begins and ends in the points themselves.
        P.unshift(P[0].map((v, j) => 2 * v - P[1][j])); P.push(P[last + 1].map((v, j) => 2 * v - P[last][j]));
        return new Path(Array.from({ length: last + 1 }, (_, i) => i), Array.from({ length: last }, (_, i) => {
            const [a, b, c, d] = P.slice(i, i + 4), f = (g) => Float64Array.from(a, (_, j) => g(a[j], b[j], c[j], d[j]));
            return [f((w, x, y) => (w + 4 * x + y) / 6), f((w, x, y) => (y - w) / 2), f((w, x, y) => (w - 2 * x + y) / 2), f((w, x, y, z) => (z - w + 3 * (x - y)) / 6)];
        }));
    }

    /** The place at s (0 to length), and its first three derivatives by s. */
    at(s) {
        const { knots, pieces, n } = this;
        let a = 0, b = pieces.length - 1;
        while (a < b) { const m = (a + b + 1) >> 1; if (knots[m] <= s) a = m; else b = m - 1; }
        const h = Math.max(0, Math.min(knots[a + 1], s)) - knots[a], [c0, c1, c2, c3] = pieces[a], q = new Array(n), d1 = new Array(n), d2 = new Array(n), d3 = new Array(n);
        for (let k = 0; k < n; k++) { q[k] = c0[k] + h * (c1[k] + h * (c2[k] + h * c3[k])); d1[k] = c1[k] + h * (2 * c2[k] + 3 * h * c3[k]); d2[k] = 2 * c2[k] + 6 * h * c3[k]; d3[k] = 6 * c3[k]; }
        return { q, d1, d2, d3 };
    }
    /** Places along it, `count` of them, both ends among them. */
    points(count) { return Array.from({ length: count }, (_, k) => this.at((this.length * k) / (count - 1)).q); }
}
