// lib/model/num/dense.js — small dense matrices as arrays of rows, for control
// design and for blocks of a few equations: products, LU, inverse, exponential,
// eigenvalues, symmetric eigenvectors, and polynomials with their roots.

import { fail } from "../errors.js";

export const zeros = (m, n = m) => Array.from({ length: m }, () => new Float64Array(n));
export const eye = (n, v = 1) => { const A = zeros(n); for (let i = 0; i < n; i++) A[i][i] = v; return A; };
export const copy = (A) => A.map((r) => Float64Array.from(r));
/** Rows, or a number, or a diagonal given as a flat list, as a matrix of doubles. */
export const matrix = (A) => (typeof A === 'number' ? [Float64Array.of(A)] : typeof A[0] === 'number' ? A.map((v, i) => { const r = new Float64Array(A.length); r[i] = v; return r; }) : copy(A));
/** A flat list as one column (a list of rows stays as it is). */
export const column = (b) => (typeof b === 'number' ? [Float64Array.of(b)] : typeof b[0] === 'number' ? Array.from(b, (v) => Float64Array.of(v)) : copy(b));
/** A flat list as one row (a list of rows stays as it is). */
export const row = (c) => (typeof c === 'number' ? [Float64Array.of(c)] : typeof c[0] === 'number' ? [Float64Array.from(c)] : copy(c));
export const transpose = (A) => { const T = zeros(A.length ? A[0].length : 0, A.length); A.forEach((r, i) => r.forEach((v, j) => { T[j][i] = v; })); return T; };
export const scale = (A, s) => A.map((r) => r.map((v) => v * s));
export const add = (A, B, s = 1) => A.map((r, i) => r.map((v, j) => v + s * B[i][j]));
export const mulVec = (A, x) => Float64Array.from(A, (r) => { let s = 0; for (let j = 0; j < r.length; j++) s += r[j] * x[j]; return s; });
export const trace = (A) => A.reduce((s, r, i) => s + r[i], 0);
export const normF = (A) => Math.sqrt(A.reduce((s, r) => r.reduce((t, v) => t + v * v, s), 0));
export const symmetrize = (A) => A.map((r, i) => r.map((v, j) => (v + A[j][i]) / 2));

/** The product of two matrices, or of more. */
export function mul(A, B, ...more) {
    if (A.length && A[0].length !== B.length) fail('input', `matrix product: ${A.length} by ${A[0].length} times ${B.length} by ${B[0].length}`);
    const n = B.length ? B[0].length : 0, C = zeros(A.length, n);
    for (let i = 0; i < A.length; i++) for (let k = 0; k < B.length; k++) { const v = A[i][k]; if (v !== 0) for (let j = 0; j < n; j++) C[i][j] += v * B[k][j]; }
    return more.length ? mul(C, ...more) : C;
}

/** Matrices side by side in rows of blocks: `blocks([[A, B], [C, D]])`. */
export function blocks(rows) {
    const out = [];
    for (const r of rows) for (let i = 0; i < r[0].length; i++) out.push(Float64Array.from(r.flatMap((M) => Array.from(M[i]))));
    return out;
}
export const part = (A, r0, r1, c0, c1) => A.slice(r0, r1).map((r) => r.slice(c0, c1));

// --- LU ----------------------------------------------------------------------------

/** Factors in place of a copy, rows exchanged. `singular` is the first column without a pivot, or -1. */
export function luDense(A) {
    const n = A.length, M = copy(A), perm = Array.from({ length: n }, (_, i) => i);
    let singular = -1, sign = 1;
    for (let k = 0; k < n; k++) {
        let p = k, size = 0;
        for (let i = 0; i < n; i++) size = Math.max(size, Math.abs(A[i][k]));
        for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
        if (!(Math.abs(M[p][k]) > 1e-16 * size)) { if (singular < 0) singular = k; continue; }
        if (p !== k) { [M[p], M[k]] = [M[k], M[p]]; [perm[p], perm[k]] = [perm[k], perm[p]]; sign = -sign; }
        const Mk = M[k];
        for (let i = k + 1; i < n; i++) { const Mi = M[i], l = Mi[k] / Mk[k]; Mi[k] = l; if (l !== 0) for (let j = k + 1; j < n; j++) Mi[j] -= l * Mk[j]; }
    }
    const solve = (b) => {
        const x = new Float64Array(n);
        for (let i = 0; i < n; i++) { let s = b[perm[i]]; for (let j = 0; j < i; j++) s -= M[i][j] * x[j]; x[i] = s; }
        for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
        return x;
    };
    return { solve, singular, det: singular >= 0 ? 0 : M.reduce((d, r, i) => d * r[i], sign) };
}

/** A X = B, for B a matrix or a flat list. */
export function solveDense(A, B, what = 'a matrix') {
    const f = luDense(A);
    if (f.singular >= 0) fail('singular', `${what} is singular (column ${f.singular})`, { column: f.singular });
    if (typeof B[0] === 'number') return f.solve(B);
    return transpose(transpose(B).map((c) => f.solve(c)));
}
export const inverse = (A, what) => solveDense(A, eye(A.length), what);

/** The x of least |A x - B| for tall A of full rank, by Householder. B is a matrix. */
export function lstsqDense(A, B) {
    const m = A.length, n = A[0].length, Q = copy(A), Y = copy(B);
    for (let k = 0; k < n; k++) {
        let s = 0;
        for (let i = k; i < m; i++) s += Q[i][k] ** 2;
        s = Math.sqrt(s);
        if (s === 0) fail('singular', 'least squares: the columns are dependent', { column: k });
        const a = Q[k][k] > 0 ? -s : s, v = new Float64Array(m);
        for (let i = k; i < m; i++) v[i] = Q[i][k];
        v[k] -= a;
        const vv = v.reduce((t, x) => t + x * x, 0);
        for (const M of [Q, Y]) for (let j = 0; j < M[0].length; j++) { let d = 0; for (let i = k; i < m; i++) d += v[i] * M[i][j]; d *= 2 / vv; for (let i = k; i < m; i++) M[i][j] -= d * v[i]; }
    }
    const X = zeros(n, B[0].length);
    for (let j = 0; j < B[0].length; j++) for (let i = n - 1; i >= 0; i--) { let s = Y[i][j]; for (let k = i + 1; k < n; k++) s -= Q[i][k] * X[k][j]; X[i][j] = s / Q[i][i]; }
    return X;
}

/** e^A, by a Pade fraction on A / 2^s squared s times. */
export function expm(A) {
    const n = A.length, big = Math.max(0, ...A.map((r) => r.reduce((s, v) => s + Math.abs(v), 0)));
    const s = big > 0.5 ? Math.max(0, Math.ceil(Math.log2(big)) + 1) : 0, X0 = scale(A, 2 ** -s), q = 8;
    let N = eye(n), D = eye(n), X = eye(n), c = 1;
    for (let k = 1; k <= q; k++) {
        c *= (q - k + 1) / (k * (2 * q - k + 1));
        X = mul(X0, X);
        N = add(N, X, c); D = add(D, X, k % 2 ? -c : c);
    }
    let E = solveDense(D, N, 'expm');
    for (let k = 0; k < s; k++) E = mul(E, E);
    return E;
}

// --- eigenvalues --------------------------------------------------------------------

/** The eigenvalues of a real matrix as [re, im] pairs: balanced, to Hessenberg form, then shifted QR. */
export function eigenvalues(M) {
    const n = M.length, a = copy(M), out = [];
    for (let again = true; again;) {
        again = false;
        for (let i = 0; i < n; i++) {
            let c = 0, r = 0;
            for (let j = 0; j < n; j++) if (j !== i) { c += Math.abs(a[j][i]); r += Math.abs(a[i][j]); }
            if (!c || !r) continue;
            let f = 1;
            const s = c + r;
            while (c < r / 2) { f *= 2; c *= 4; }
            while (c > r * 2) { f /= 2; c /= 4; }
            if ((c + r) / f < 0.95 * s) { again = true; for (let j = 0; j < n; j++) a[i][j] /= f; for (let j = 0; j < n; j++) a[j][i] *= f; }
        }
    }
    for (let m = 1; m < n - 1; m++) {
        let i = m;
        for (let j = m; j < n; j++) if (Math.abs(a[j][m - 1]) > Math.abs(a[i][m - 1])) i = j;
        if (a[i][m - 1] === 0) continue;
        if (i !== m) { [a[i], a[m]] = [a[m], a[i]]; for (let j = 0; j < n; j++) { const t = a[j][i]; a[j][i] = a[j][m]; a[j][m] = t; } }
        for (let k = m + 1; k < n; k++) {
            const y = a[k][m - 1] / a[m][m - 1];
            if (y === 0) continue;
            for (let j = m - 1; j < n; j++) a[k][j] -= y * a[m][j];
            for (let j = 0; j < n; j++) a[j][m] += y * a[j][k];
        }
    }
    for (let i = 2; i < n; i++) for (let j = 0; j < i - 1; j++) a[i][j] = 0;
    let norm = 0;
    for (let i = 0; i < n; i++) for (let j = Math.max(i - 1, 0); j < n; j++) norm += Math.abs(a[i][j]);
    let hi = n - 1, shift = 0, tries = 0;
    while (hi >= 0) {
        let l = hi;
        for (; l >= 1; l--) { const s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l]) || norm; if (Math.abs(a[l][l - 1]) <= 1.1e-16 * s) { a[l][l - 1] = 0; break; } }
        let x = a[hi][hi];
        if (l === hi) { out.push([x + shift, 0]); hi--; tries = 0; continue; }
        let y = a[hi - 1][hi - 1], w = a[hi][hi - 1] * a[hi - 1][hi];
        if (l === hi - 1) {
            const p = (y - x) / 2, q = p * p + w, z = Math.sqrt(Math.abs(q));
            x += shift;
            if (q >= 0) { const s = p + (p < 0 ? -z : z); out.push([x + s, 0], [s !== 0 ? x - w / s : x, 0]); } else out.push([x + p, z], [x + p, -z]);
            hi -= 2; tries = 0;
            continue;
        }
        if (tries === 60) fail('diverged', 'eigenvalues: QR did not converge');
        if (tries === 10 || tries === 20 || tries === 40) { shift += x; for (let i = 0; i <= hi; i++) a[i][i] -= x; const s = Math.abs(a[hi][hi - 1]) + Math.abs(a[hi - 1][hi - 2]); x = y = 0.75 * s; w = -0.4375 * s * s; }
        tries++;
        let m = hi - 2, p = 0, q = 0, r = 0;
        for (; m >= l; m--) {
            const z = a[m][m], u = x - z, v = y - z;
            p = (u * v - w) / a[m + 1][m] + a[m][m + 1]; q = a[m + 1][m + 1] - z - u - v; r = a[m + 2][m + 1];
            const s = Math.abs(p) + Math.abs(q) + Math.abs(r);
            p /= s; q /= s; r /= s;
            if (m === l) break;
            if (Math.abs(a[m][m - 1]) * (Math.abs(q) + Math.abs(r)) <= 1.1e-16 * Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1]))) break;
        }
        for (let i = m + 2; i <= hi; i++) { a[i][i - 2] = 0; if (i > m + 2) a[i][i - 3] = 0; }
        for (let k = m; k <= hi - 1; k++) {
            if (k !== m) {
                p = a[k][k - 1]; q = a[k + 1][k - 1]; r = k !== hi - 1 ? a[k + 2][k - 1] : 0;
                x = Math.abs(p) + Math.abs(q) + Math.abs(r);
                if (x !== 0) { p /= x; q /= x; r /= x; }
            }
            const s0 = Math.sqrt(p * p + q * q + r * r), s = p < 0 ? -s0 : s0;
            if (s === 0) continue;
            if (k === m) { if (l !== m) a[k][k - 1] = -a[k][k - 1]; } else a[k][k - 1] = -s * x;
            p += s; x = p / s; y = q / s;
            const z = r / s;
            q /= p; r /= p;
            for (let j = k; j <= hi; j++) { let t = a[k][j] + q * a[k + 1][j]; if (k !== hi - 1) { t += r * a[k + 2][j]; a[k + 2][j] -= t * z; } a[k + 1][j] -= t * y; a[k][j] -= t * x; }
            const last = hi < k + 3 ? hi : k + 3;
            for (let i = l; i <= last; i++) { let t = x * a[i][k] + y * a[i][k + 1]; if (k !== hi - 1) { t += z * a[i][k + 2]; a[i][k + 2] -= t * r; } a[i][k + 1] -= t * q; a[i][k] -= t; }
        }
    }
    return out.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
}

/** A symmetric matrix's eigenvalues, ascending, and its orthonormal eigenvectors as columns, by Jacobi's rotations. */
export function eigenSymmetric(M) {
    const n = M.length, A = copy(M), V = eye(n);
    for (let sweep = 0; sweep < 60; sweep++) {
        let off = 0, all = 0;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { all += A[i][j] ** 2; if (i !== j) off += A[i][j] ** 2; }
        if (off <= 1e-30 * all) break;
        for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
            if (A[p][q] === 0) continue;
            const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
            for (let k = 0; k < n; k++) { const u = A[k][p], v = A[k][q]; A[k][p] = c * u - s * v; A[k][q] = s * u + c * v; }
            for (let k = 0; k < n; k++) { const u = A[p][k], v = A[q][k]; A[p][k] = c * u - s * v; A[q][k] = s * u + c * v; }
            for (let k = 0; k < n; k++) { const u = V[k][p], v = V[k][q]; V[k][p] = c * u - s * v; V[k][q] = s * u + c * v; }
        }
    }
    const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => A[i][i] - A[j][j]);
    return { values: Float64Array.from(order, (i) => A[i][i]), vectors: V.map((r) => Float64Array.from(order, (i) => r[i])) };
}

// --- complex numbers as [re, im], and polynomials, highest power first ----------------

export const C = {
    mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
    div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
    add: (a, b) => [a[0] + b[0], a[1] + b[1]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
    abs: (a) => Math.hypot(a[0], a[1]),
    arg: (a) => Math.atan2(a[1], a[0]),
    exp: (a) => { const e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; },
};

export const poly = {
    trim: (p) => { let k = 0; while (k < p.length - 1 && p[k] === 0) k++; return Array.from(p).slice(k); },
    mul: (a, b) => { const out = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; })); return out; },
    add: (a, b, s = 1) => { const n = Math.max(a.length, b.length), out = new Array(n).fill(0); a.forEach((x, i) => { out[n - a.length + i] += x; }); b.forEach((x, i) => { out[n - b.length + i] += s * x; }); return poly.trim(out); },
    derivative: (p) => (p.length < 2 ? [0] : p.slice(0, -1).map((v, i) => v * (p.length - 1 - i))),
    /** At a complex z, or a real one. */
    at: (p, z) => { const s = typeof z === 'number' ? [z, 0] : z; let v = [0, 0]; for (const c of p) v = [v[0] * s[0] - v[1] * s[1] + c, v[0] * s[1] + v[1] * s[0]]; return v; },
    /** From roots; those that are complex come in pairs, and the result is real. */
    fromRoots: (roots, k = 1) => { let p = [[k, 0]]; for (const r of roots) { const z = typeof r === 'number' ? [r, 0] : r, q = [...p, [0, 0]]; p.forEach((c, i) => { q[i + 1] = C.sub(q[i + 1], C.mul(c, z)); }); p = q; } return p.map((c) => c[0]); },
    roots: (p) => {
        const a = poly.trim(p), zero = [];
        while (a.length > 1 && a[a.length - 1] === 0) { a.pop(); zero.push([0, 0]); }
        const n = a.length - 1;
        if (n < 1) return zero;
        if (n === 1) return [...zero, [-a[1] / a[0], 0]];
        const M = zeros(n);
        for (let j = 0; j < n; j++) M[0][j] = -a[j + 1] / a[0];
        for (let i = 1; i < n; i++) M[i][i - 1] = 1;
        const d = poly.derivative(a);
        // Two Newton steps on each, kept where they help: the companion matrix is less exact than the polynomial.
        return [...zero, ...eigenvalues(M).map((z) => {
            for (let k = 0; k < 2; k++) { const f = poly.at(a, z), g = poly.at(d, z); if (C.abs(g) === 0) break; const y = C.sub(z, C.div(f, g)); if (z[1] === 0) y[1] = 0; if (C.abs(poly.at(a, y)) < C.abs(f)) z = y; else break; }
            return z;
        })];
    },
};
