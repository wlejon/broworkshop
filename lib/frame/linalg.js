// lib/frame/linalg.js — the little linear algebra that models need, in doubles.
// A matrix here is a list of columns, each a Float64Array.

const dot = (a, b, from = 0) => { let s = 0; for (let i = from; i < a.length; i++) s += a[i] * b[i]; return s; };

/**
 * Least squares by Householder reflections: `{ beta, rank, aliased, cov }`.
 * A column that the ones before it already make is left out: its beta is NaN and
 * `aliased` lists it. `cov` is the inverse of X'X over the columns kept (as
 * a function of two columns), NaN for one left out. `w` are weights.
 */
export function leastSquares(X, y, w = null, tolerance = 1e-9) {
    const n = y.length, p = X.length, root = w && Float64Array.from(w, Math.sqrt);
    const A = X.map((x) => (w ? Float64Array.from(x, (v, i) => v * root[i]) : Float64Array.from(x))), b = w ? Float64Array.from(y, (v, i) => v * root[i]) : Float64Array.from(y);
    const kept = [], aliased = [], diag = [];
    for (let j = 0; j < p; j++) {
        const a = A[j], k = kept.length, whole = Math.sqrt(dot(a, a)), size = k < n ? Math.sqrt(dot(a, a, k)) : 0;
        if (!(size > tolerance * whole)) { aliased.push(j); continue; }
        // The reflection that brings the rest of this column onto its k-th entry.
        const r = a[k] > 0 ? -size : size, v = new Float64Array(n);
        for (let i = k; i < n; i++) v[i] = a[i];
        v[k] -= r;
        const vv = dot(v, v, k), turn = (x) => { const f = (2 * dot(v, x, k)) / vv; for (let i = k; i < n; i++) x[i] -= f * v[i]; };
        for (let c = j + 1; c < p; c++) turn(A[c]);
        turn(b);
        diag.push(r); kept.push(j);
    }
    const m = kept.length, R = (i, j) => (i === j ? diag[i] : A[kept[j]][i]), beta = new Float64Array(p).fill(NaN), z = new Float64Array(m);
    for (let i = m - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < m; j++) s -= R(i, j) * z[j]; z[i] = s / diag[i]; beta[kept[i]] = z[i]; }
    // The inverse of R, whose rows multiplied together are the inverse of X'X.
    const inv = Array.from({ length: m }, () => new Float64Array(m));
    for (let c = 0; c < m; c++) for (let i = c; i >= 0; i--) { let s = i === c ? 1 : 0; for (let j = i + 1; j <= c; j++) s -= R(i, j) * inv[j][c]; inv[i][c] = s / diag[i]; }
    const place = new Map(kept.map((j, i) => [j, i]));
    const cov = (i, j) => { const a = place.get(i), c = place.get(j); return a === undefined || c === undefined ? NaN : dot(inv[a], inv[c]); };
    return { beta, rank: m, aliased, kept, cov };
}

/** X times beta, a beta that is NaN counting for nothing. */
export function times(X, beta, n) {
    const out = new Float64Array(n);
    X.forEach((x, j) => { const b = beta[j]; if (b === b) for (let i = 0; i < n; i++) out[i] += b * x[i]; });
    return out;
}

/** Eigenvalues, greatest first, and their unit vectors of a symmetric matrix, by Jacobi's rotations. */
export function eigenSymmetric(M) {
    const n = M.length, A = M.map((c) => Float64Array.from(c)), V = Array.from({ length: n }, (_, i) => { const v = new Float64Array(n); v[i] = 1; return v; });
    for (let sweep = 0; sweep < 100; sweep++) {
        let off = 0, all = 0;
        for (let i = 0; i < n; i++) { all += A[i][i] ** 2; for (let j = 0; j < i; j++) off += A[i][j] ** 2; }
        if (off <= 1e-32 * all || off === 0) break;
        for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
            const g = A[p][q];
            if (!g) continue;
            const u = (A[q][q] - A[p][p]) / (2 * g), t = Math.sign(u || 1) / (Math.abs(u) + Math.sqrt(u * u + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
            const Ap = A[p], Aq = A[q], Vp = V[p], Vq = V[q];
            for (let k = 0; k < n; k++) { const a = Ap[k], b = Aq[k]; Ap[k] = c * a - s * b; Aq[k] = s * a + c * b; }
            for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
            for (let k = 0; k < n; k++) { const a = Vp[k], b = Vq[k]; Vp[k] = c * a - s * b; Vq[k] = s * a + c * b; }
        }
    }
    const order = A.map((_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
    return { values: Float64Array.from(order, (i) => A[i][i]), vectors: order.map((i) => V[i]) };
}

/** Nelder and Mead's walk to a low place of `f` near `start`: `{ x, value }`. */
export function minimize(f, start, { step = 0.1, tolerance = 1e-10, most = 2000 } = {}) {
    const d = start.length, at = (x) => { const v = f(x); return { x, v: v === v ? v : Infinity }; };
    let s = [at([...start])];
    for (let i = 0; i < d; i++) { const x = [...start]; x[i] += step; s.push(at(x)); }
    for (let k = 0; k < most; k++) {
        s.sort((a, b) => a.v - b.v);
        const best = s[0], worst = s[d];
        if (Math.abs(worst.v - best.v) <= tolerance * (Math.abs(best.v) + tolerance)) break;
        const mid = best.x.map((_, i) => { let t = 0; for (let j = 0; j < d; j++) t += s[j].x[i]; return t / d; }), go = (t) => at(mid.map((m, i) => m + t * (worst.x[i] - m)));
        const r = go(-1);
        if (r.v < best.v) { const e = go(-2); s[d] = e.v < r.v ? e : r; } else if (r.v < s[d - 1].v) s[d] = r;
        else { const c = r.v < worst.v ? go(-0.5) : go(0.5); if (c.v < Math.min(r.v, worst.v)) s[d] = c; else s = s.map((p, i) => (i ? at(p.x.map((x, j) => (x + best.x[j]) / 2)) : p)); }
    }
    s.sort((a, b) => a.v - b.v);
    return { x: s[0].x, value: s[0].v };
}
