// lib/model/num/sparse.js — sparse matrices in double precision, on the CPU:
// compressed columns, a minimum-degree ordering, LU with threshold pivoting
// that can be refactored for new values, Cholesky, and least squares by QR.
// Factors of large matrices are bro.linalg's, where the runtime has it.
//
//   const A = Sparse.from(3, 3, [[0, 0, 4], [1, 1, 5], [2, 2, 6], [0, 2, 1]]);
//   const { x, trust } = solve(A, [1, 2, 3]);      // trust: { backwardError, condition, digits }
//   const f = new LU(A); f.solve(b); f.refactor(A2); f.solveT(b);

import { fail, show } from "../errors.js";

const EPS = 2.220446049250313e-16;

// --- the matrix --------------------------------------------------------------------

/** An m by n matrix by columns: column j's rows are i[p[j]..p[j+1]), ascending, with values x. */
export class Sparse {
    constructor(m, n, p, i, x) { this.m = m; this.n = n; this.p = p; this.i = i; this.x = x; }

    get nnz() { return this.p[this.n]; }

    /** From [row, column, value] entries; those of one place are added. */
    static from(m, n, entries) {
        const k = entries.length, I = new Int32Array(k), J = new Int32Array(k), X = new Float64Array(k);
        entries.forEach((e, q) => { I[q] = e[0]; J[q] = e[1]; X[q] = e[2]; });
        return Sparse.fromTriplets(m, n, I, J, X, k);
    }

    static fromTriplets(m, n, I, J, X, count = I.length) {
        // By rows first, then rows in order into columns, which leaves each column sorted.
        const rp = new Int32Array(m + 1), rj = new Int32Array(count), rx = new Float64Array(count);
        for (let k = 0; k < count; k++) {
            if (!(I[k] >= 0 && I[k] < m && J[k] >= 0 && J[k] < n)) fail('input', `sparse: entry (${I[k]}, ${J[k]}) is outside a ${m} by ${n} matrix`);
            rp[I[k] + 1]++;
        }
        for (let r = 0; r < m; r++) rp[r + 1] += rp[r];
        const at = rp.slice();
        for (let k = 0; k < count; k++) { const q = at[I[k]]++; rj[q] = J[k]; rx[q] = X[k]; }
        const p = new Int32Array(n + 1), last = new Int32Array(n).fill(-1);
        let nnz = 0;
        for (let r = 0; r < m; r++) for (let q = rp[r]; q < rp[r + 1]; q++) if (last[rj[q]] !== r) { last[rj[q]] = r; p[rj[q] + 1]++; nnz++; }
        for (let j = 0; j < n; j++) p[j + 1] += p[j];
        const i = new Int32Array(nnz), x = new Float64Array(nnz), next = p.slice();
        last.fill(-1);
        for (let r = 0; r < m; r++) for (let q = rp[r]; q < rp[r + 1]; q++) {
            const j = rj[q];
            if (last[j] !== r) { last[j] = r; i[next[j]] = r; x[next[j]++] = rx[q]; } else x[next[j] - 1] += rx[q];
        }
        return new Sparse(m, n, p, i, x);
    }

    /** From an array of rows. */
    static fromDense(A) {
        const e = [];
        A.forEach((row, i) => { for (let j = 0; j < row.length; j++) if (row[j] !== 0) e.push([i, j, row[j]]); });
        return Sparse.from(A.length, A.length ? A[0].length : 0, e);
    }

    static identity(n, v = 1) {
        const p = new Int32Array(n + 1), i = new Int32Array(n);
        for (let k = 0; k < n; k++) { i[k] = k; p[k + 1] = k + 1; }
        return new Sparse(n, n, p, i, new Float64Array(n).fill(v));
    }

    toDense() {
        const A = Array.from({ length: this.m }, () => new Float64Array(this.n));
        for (let j = 0; j < this.n; j++) for (let q = this.p[j]; q < this.p[j + 1]; q++) A[this.i[q]][j] += this.x[q];
        return A;
    }

    /** A v, added to nothing or written into `out`. */
    mul(v, out = new Float64Array(this.m)) {
        out.fill(0);
        for (let j = 0; j < this.n; j++) { const w = v[j]; if (w !== 0) for (let q = this.p[j]; q < this.p[j + 1]; q++) out[this.i[q]] += this.x[q] * w; }
        return out;
    }

    /** A' v. */
    mulT(v, out = new Float64Array(this.n)) {
        for (let j = 0; j < this.n; j++) { let s = 0; for (let q = this.p[j]; q < this.p[j + 1]; q++) s += this.x[q] * v[this.i[q]]; out[j] = s; }
        return out;
    }

    transpose() {
        const { m, n, p, i, x } = this, tp = new Int32Array(m + 1), ti = new Int32Array(p[n]), tx = new Float64Array(p[n]);
        for (let q = 0; q < p[n]; q++) tp[i[q] + 1]++;
        for (let r = 0; r < m; r++) tp[r + 1] += tp[r];
        const at = tp.slice();
        for (let j = 0; j < n; j++) for (let q = p[j]; q < p[j + 1]; q++) { const k = at[i[q]]++; ti[k] = j; tx[k] = x[q]; }
        return new Sparse(n, m, tp, ti, tx);
    }

    /** this + s B, on both patterns. */
    plus(B, s = 1) {
        const k = this.nnz + B.nnz, I = new Int32Array(k), J = new Int32Array(k), X = new Float64Array(k);
        let q = 0;
        for (const [M, w] of [[this, 1], [B, s]]) for (let j = 0; j < M.n; j++) for (let r = M.p[j]; r < M.p[j + 1]; r++) { I[q] = M.i[r]; J[q] = j; X[q++] = w * M.x[r]; }
        return Sparse.fromTriplets(this.m, this.n, I, J, X);
    }

    /** The product this * B. */
    times(B) {
        const I = [], J = [], X = [], w = new Float64Array(this.m), mark = new Int32Array(this.m).fill(-1);
        for (let j = 0; j < B.n; j++) {
            const rows = [];
            for (let q = B.p[j]; q < B.p[j + 1]; q++) {
                const c = B.i[q], v = B.x[q];
                for (let r = this.p[c]; r < this.p[c + 1]; r++) { const i = this.i[r]; if (mark[i] !== j) { mark[i] = j; w[i] = 0; rows.push(i); } w[i] += this.x[r] * v; }
            }
            for (const i of rows) { I.push(i); J.push(j); X.push(w[i]); }
        }
        return Sparse.fromTriplets(this.m, B.n, I, J, X);
    }

    norm1() { let most = 0; for (let j = 0; j < this.n; j++) { let s = 0; for (let q = this.p[j]; q < this.p[j + 1]; q++) s += Math.abs(this.x[q]); most = Math.max(most, s); } return most; }
    normInf() { const s = new Float64Array(this.m); for (let q = 0; q < this.nnz; q++) s[this.i[q]] += Math.abs(this.x[q]); return s.reduce((a, b) => Math.max(a, b), 0); }
}

/**
 * A matrix filled again and again on one pattern. `at(i, j)` gives a place its
 * number once; then each round `clear()`, `v[number] += value`, `matrix()`.
 */
export class Assembler {
    constructor(m, n = m) { this.m = m; this.n = n; this.places = new Map(); this.I = []; this.J = []; this.v = new Float64Array(0); this.built = null; }
    at(i, j) {
        const key = j * this.m + i;
        let h = this.places.get(key);
        if (h === undefined) { h = this.I.length; this.places.set(key, h); this.I.push(i); this.J.push(j); this.built = null; }
        return h;
    }
    clear() { if (this.v.length !== this.I.length) this.v = new Float64Array(this.I.length); else this.v.fill(0); return this.v; }
    matrix() {
        if (!this.built) {
            const k = this.I.length, tag = new Float64Array(k);
            for (let q = 0; q < k; q++) tag[q] = q;
            const M = Sparse.fromTriplets(this.m, this.n, this.I, this.J, tag);
            this.from = Int32Array.from(M.x);
            this.built = M;
        }
        const M = this.built, x = new Float64Array(M.x.length);
        for (let q = 0; q < x.length; q++) x[q] = this.v[this.from[q]];
        return new Sparse(M.m, M.n, M.p, M.i, x);
    }
}

// --- ordering ------------------------------------------------------------------------

/** The pattern of A + A' (or of A' A) without its diagonal, as lists of neighbours. */
function neighbours(A, normal) {
    const n = A.n, out = Array.from({ length: n }, () => []);
    if (!normal) {
        const T = A.transpose(), mark = new Int32Array(n).fill(-1);
        for (let j = 0; j < n; j++) {
            mark[j] = j;
            for (const M of [A, T]) for (let q = M.p[j]; q < M.p[j + 1]; q++) if (mark[M.i[q]] !== j) { mark[M.i[q]] = j; out[j].push(M.i[q]); }
        }
        return out;
    }
    const T = A.transpose(), mark = new Int32Array(n).fill(-1);
    for (let j = 0; j < n; j++) {
        mark[j] = j;
        for (let q = A.p[j]; q < A.p[j + 1]; q++) { const r = A.i[q]; for (let k = T.p[r]; k < T.p[r + 1]; k++) if (mark[T.i[k]] !== j) { mark[T.i[k]] = j; out[j].push(T.i[k]); } }
    }
    return out;
}

/**
 * An elimination order that keeps the factors sparse: approximate minimum
 * degree on a quotient graph. An eliminated node becomes an element, the clique
 * of what it touched; elements inside it are absorbed.
 */
export function minimumDegree(A, normal = false) {
    const n = A.n, vars = neighbours(A, normal), elems = Array.from({ length: n }, () => []), clique = new Array(n).fill(null);
    const degree = new Int32Array(n), head = new Int32Array(n + 1).fill(-1), next = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1);
    const gone = new Uint8Array(n), mark = new Int32Array(n).fill(-1), w = new Int32Array(n), stamp = new Int32Array(n).fill(-1), order = new Int32Array(n);
    const link = (i, d) => { degree[i] = d; prev[i] = -1; next[i] = head[d]; if (head[d] >= 0) prev[head[d]] = i; head[d] = i; };
    const unlink = (i) => { if (prev[i] >= 0) next[prev[i]] = next[i]; else head[degree[i]] = next[i]; if (next[i] >= 0) prev[next[i]] = prev[i]; };
    for (let i = n - 1; i >= 0; i--) link(i, vars[i].length);
    let k = 0, least = 0;
    while (k < n) {
        while (head[least] < 0) least++;
        const p = head[least], tag = k;
        unlink(p); gone[p] = 1; order[k++] = p;
        let L = [];
        mark[p] = tag;
        for (const i of vars[p]) if (!gone[i] && mark[i] !== tag) { mark[i] = tag; L.push(i); }
        for (const e of elems[p]) { if (clique[e]) for (const i of clique[e]) if (!gone[i] && mark[i] !== tag) { mark[i] = tag; L.push(i); } clique[e] = null; }
        vars[p] = elems[p] = null;
        // What touches nothing but this element can go with it, at no cost.
        const rest = [];
        for (const i of L) {
            vars[i] = vars[i].filter((v) => !gone[v] && mark[v] !== tag);
            elems[i] = elems[i].filter((e) => clique[e]);
            if (!vars[i].length && !elems[i].length) { unlink(i); gone[i] = 1; order[k++] = i; vars[i] = elems[i] = null; } else rest.push(i);
        }
        L = rest;
        clique[p] = L;
        for (const i of L) for (const e of elems[i]) { if (stamp[e] !== tag) { stamp[e] = tag; w[e] = clique[e].length; } w[e]--; }
        for (const i of L) {
            let d = vars[i].length + L.length - 1;
            elems[i] = elems[i].filter((e) => { if (w[e] <= 0) return false; d += w[e]; return true; });
            elems[i].push(p);
            unlink(i);
            d = Math.max(0, Math.min(d, n - k - 1, degree[i] + L.length - 1));
            link(i, d);
            if (d < least) least = d;
        }
    }
    return order;
}

// --- bro.linalg, for large ones -----------------------------------------------------------

const LARGE = 2000;

const forNative = (A) => ({ rows: A.m, cols: A.n, p: A.p, i: A.i, x: A.x });

/** What `work` gives, with a native failure told as this library tells it. */
function native(work, names) {
    try { return work(); } catch (e) {
        if (e.kind !== 'singular' && e.kind !== 'indefinite') throw e;
        const column = e.at ?? 0, name = names ? names[column] : `unknown ${column}`;
        fail('singular', e.kind === 'singular' ? `the matrix is singular: nothing determines ${name}` : `the matrix is not positive definite at ${name}`, { column, component: names ? name : null });
    }
}
/** A native factor, or null where the matrix is small or there is no bro.linalg. */
function nativeFactor(A, options, names) {
    const L = A.n >= LARGE && globalThis.bro ? globalThis.bro.linalg : null;
    return L ? native(() => L.factor(forNative(A), options), names) : null;
}

// --- LU --------------------------------------------------------------------------------

class Grow {
    constructor(n) { this.i = new Int32Array(n); this.x = new Float64Array(n); this.n = 0; }
    push(i, x) {
        if (this.n === this.i.length) { const I = new Int32Array(2 * this.n + 16), X = new Float64Array(2 * this.n + 16); I.set(this.i); X.set(this.x); this.i = I; this.x = X; }
        this.i[this.n] = i; this.x[this.n++] = x;
    }
}

/**
 * P A Q = L U, left-looking, a column at a time (Gilbert and Peierls). The
 * pivot is the diagonal while that is at least `pivot` times the column's
 * largest, so the ordering's sparsity survives. A singular matrix throws, with
 * the column in `detail.column`; `names` are the unknowns, for the message.
 */
export class LU {
    constructor(A, { pivot = 0.1, order = null, names = null } = {}) {
        if (A.m !== A.n) fail('input', `LU: the matrix is ${A.m} by ${A.n}, not square`);
        this.n = A.n; this.pivot = pivot; this.names = names; this.A = A;
        this.native = order ? null : nativeFactor(A, { method: 'lu', threshold: pivot }, names);
        if (this.native) { this.nnz = this.native.entries; return; }
        this.q = order || minimumDegree(A);
        this.factor(A);
    }

    factor(A) {
        const n = this.n, { p: Ap, i: Ai, x: Ax } = A, q = this.q, L = new Grow(4 * A.nnz + n), U = new Grow(4 * A.nnz + n);
        const Lp = new Int32Array(n + 1), Up = new Int32Array(n + 1), pinv = new Int32Array(n).fill(-1), x = new Float64Array(n);
        const xi = new Int32Array(n), at = new Int32Array(n), mark = new Int32Array(n).fill(-1);
        for (let k = 0; k < n; k++) {
            Lp[k] = L.n; Up[k] = U.n;
            const col = q[k];
            let top = n, size = 0;
            for (let a = Ap[col]; a < Ap[col + 1]; a++) {
                if (mark[Ai[a]] === k) continue;
                let h = 0;
                xi[0] = Ai[a];
                while (h >= 0) {
                    const j = xi[h], J = pinv[j];
                    if (mark[j] !== k) { mark[j] = k; at[h] = J < 0 ? 0 : Lp[J]; }
                    const end = J < 0 ? 0 : Lp[J + 1];
                    let deeper = false;
                    for (let r = at[h]; r < end; r++) if (mark[L.i[r]] !== k) { at[h] = r + 1; xi[++h] = L.i[r]; deeper = true; break; }
                    if (!deeper) { h--; xi[--top] = j; }
                }
            }
            for (let r = top; r < n; r++) x[xi[r]] = 0;
            for (let a = Ap[col]; a < Ap[col + 1]; a++) { x[Ai[a]] = Ax[a]; size = Math.max(size, Math.abs(Ax[a])); }
            for (let r = top; r < n; r++) {
                const J = pinv[xi[r]], v = x[xi[r]];
                if (J < 0) continue;
                U.push(J, v);
                if (v !== 0) for (let s = Lp[J] + 1; s < Lp[J + 1]; s++) x[L.i[s]] -= L.x[s] * v;
            }
            let best = -1, row = -1;
            for (let r = top; r < n; r++) if (pinv[xi[r]] < 0 && Math.abs(x[xi[r]]) > best) { best = Math.abs(x[xi[r]]); row = xi[r]; }
            if (row < 0 || !(best > 1e-16 * size)) {
                const name = this.names ? this.names[col] : `unknown ${col}`;
                fail('singular', `the matrix is singular: nothing determines ${name}`, { column: col, component: this.names ? name : null });
            }
            if (pinv[col] < 0 && mark[col] === k && Math.abs(x[col]) >= best * this.pivot) row = col;
            const d = x[row];
            U.push(k, d); pinv[row] = k; L.push(row, 1);
            for (let r = top; r < n; r++) { const j = xi[r]; if (pinv[j] < 0) L.push(j, x[j] / d); x[j] = 0; }
        }
        Lp[n] = L.n; Up[n] = U.n;
        for (let r = 0; r < L.n; r++) L.i[r] = pinv[L.i[r]];
        Object.assign(this, { Lp, Li: L.i, Lx: L.x, Up, Ui: U.i, Ux: U.x, pinv, A, nnz: L.n + U.n });
        return this;
    }

    /** New values on the old pattern, with the old pivots while those stay good; factors anew when they do not. */
    refactor(A) {
        if (this.native) {
            this.native = samePattern(A, this.A) ? native(() => this.native.refactor(A.x), this.names) : nativeFactor(A, { method: 'lu', threshold: this.pivot }, this.names);
            this.A = A; this.nnz = this.native.entries;
            return this;
        }
        const { n, q, Lp, Li, Lx, Up, Ui, Ux, pinv } = this;
        if (!samePattern(A, this.A)) return this.factor(A);
        const x = new Float64Array(n);
        for (let k = 0; k < n; k++) {
            const col = q[k];
            for (let a = A.p[col]; a < A.p[col + 1]; a++) x[pinv[A.i[a]]] = A.x[a];
            const end = Up[k + 1] - 1;
            for (let r = Up[k]; r < end; r++) {
                const j = Ui[r], v = x[j];
                Ux[r] = v; x[j] = 0;
                if (v !== 0) for (let s = Lp[j] + 1; s < Lp[j + 1]; s++) x[Li[s]] -= Lx[s] * v;
            }
            const d = x[k];
            let most = Math.abs(d);
            for (let s = Lp[k] + 1; s < Lp[k + 1]; s++) most = Math.max(most, Math.abs(x[Li[s]]));
            if (!(Math.abs(d) > 1e-3 * most) || most === 0) return this.factor(A);
            Ux[end] = d; x[k] = 0;
            for (let s = Lp[k] + 1; s < Lp[k + 1]; s++) { Lx[s] = x[Li[s]] / d; x[Li[s]] = 0; }
        }
        this.A = A;
        return this;
    }

    solve(b) {
        if (this.native) return this.native.solve(b).x;
        const { n, q, Lp, Li, Lx, Up, Ui, Ux, pinv } = this, x = new Float64Array(n), out = new Float64Array(n);
        for (let i = 0; i < n; i++) x[pinv[i]] = b[i];
        for (let j = 0; j < n; j++) { const v = x[j]; if (v !== 0) for (let s = Lp[j] + 1; s < Lp[j + 1]; s++) x[Li[s]] -= Lx[s] * v; }
        for (let j = n - 1; j >= 0; j--) { const e = Up[j + 1] - 1, v = (x[j] /= Ux[e]); if (v !== 0) for (let s = Up[j]; s < e; s++) x[Ui[s]] -= Ux[s] * v; }
        for (let k = 0; k < n; k++) out[q[k]] = x[k];
        return out;
    }

    /** Solves A' x = b. */
    solveT(b) {
        if (this.native) return this.native.solve(b, { transpose: true }).x;
        const { n, q, Lp, Li, Lx, Up, Ui, Ux, pinv } = this, x = new Float64Array(n), out = new Float64Array(n);
        for (let k = 0; k < n; k++) x[k] = b[q[k]];
        for (let j = 0; j < n; j++) { const e = Up[j + 1] - 1; let v = x[j]; for (let s = Up[j]; s < e; s++) v -= Ux[s] * x[Ui[s]]; x[j] = v / Ux[e]; }
        for (let j = n - 1; j >= 0; j--) { let v = x[j]; for (let s = Lp[j] + 1; s < Lp[j + 1]; s++) v -= Lx[s] * x[Li[s]]; x[j] = v; }
        for (let i = 0; i < n; i++) out[i] = x[pinv[i]];
        return out;
    }

    /** An estimate of the condition number in the 1-norm (Hager), seldom off by more than a few times. */
    condition() { return this.native ? this.native.condition() : this.A.norm1() * inverseNorm(this.n, (b) => this.solve(b), (b) => this.solveT(b)); }
}

function samePattern(A, B) {
    if (A.i === B.i && A.p === B.p) return true;
    if (A.nnz !== B.nnz) return false;
    for (let j = 0; j <= A.n; j++) if (A.p[j] !== B.p[j]) return false;
    for (let q = 0; q < A.nnz; q++) if (A.i[q] !== B.i[q]) return false;
    return true;
}

function inverseNorm(n, solve, solveT) {
    if (!n) return 0;
    let x = new Float64Array(n).fill(1 / n), est = 0;
    for (let round = 0; round < 5; round++) {
        const y = solve(x);
        let sum = 0;
        for (const v of y) sum += Math.abs(v);
        est = Math.max(est, sum);
        const z = solveT(y.map((v) => (v < 0 ? -1 : 1)));
        let at = 0, dot = 0;
        for (let i = 0; i < n; i++) { dot += z[i] * x[i]; if (Math.abs(z[i]) > Math.abs(z[at])) at = i; }
        if (Math.abs(z[at]) <= dot) break;
        x = new Float64Array(n); x[at] = 1;
    }
    return est;
}

// --- Cholesky ------------------------------------------------------------------------------

/** P A P' = L L' for a symmetric positive definite A (both halves given, or the upper one). Throws where it is not. */
export class Cholesky {
    constructor(A, { order = null, names = null } = {}) {
        this.n = A.n; this.A = A;
        this.native = order ? null : nativeFactor(A, { method: 'cholesky' }, names);
        if (this.native) { this.nnz = this.native.entries; return; }
        const n = A.n, q = this.q = order || minimumDegree(A), inv = new Int32Array(n);
        q.forEach((v, k) => { inv[v] = k; });
        // The upper half of the permuted matrix; an entry below the diagonal of a full A is the twin of one above.
        const I = [], J = [], X = [];
        for (let j = 0; j < n; j++) for (let r = A.p[j]; r < A.p[j + 1]; r++) if (A.i[r] <= j) { const a = inv[A.i[r]], b = inv[j]; I.push(Math.min(a, b)); J.push(Math.max(a, b)); X.push(A.x[r]); }
        const C = Sparse.fromTriplets(n, n, I, J, X), parent = new Int32Array(n).fill(-1), above = new Int32Array(n).fill(-1);
        for (let k = 0; k < n; k++) for (let r = C.p[k]; r < C.p[k + 1]; r++) for (let i = C.i[r]; i !== -1 && i < k;) { const up = above[i]; above[i] = k; if (up === -1) parent[i] = k; i = up; }
        const mark = new Int32Array(n).fill(-1), s = new Int32Array(n), path = new Int32Array(n);
        const reach = (k) => {
            let top = n;
            mark[k] = k;
            for (let r = C.p[k]; r < C.p[k + 1]; r++) { let len = 0; for (let i = C.i[r]; mark[i] !== k; i = parent[i]) { path[len++] = i; mark[i] = k; } while (len > 0) s[--top] = path[--len]; }
            return top;
        };
        const Lp = new Int32Array(n + 1), at = new Int32Array(n);
        for (let k = 0; k < n; k++) { Lp[k + 1]++; for (let t = reach(k); t < n; t++) Lp[s[t] + 1]++; }
        for (let k = 0; k < n; k++) { Lp[k + 1] += Lp[k]; at[k] = Lp[k]; }
        const Li = new Int32Array(Lp[n]), Lx = new Float64Array(Lp[n]), x = new Float64Array(n);
        mark.fill(-1);
        for (let k = 0; k < n; k++) {
            const top = reach(k);
            for (let r = C.p[k]; r < C.p[k + 1]; r++) x[C.i[r]] = C.x[r];
            const whole = x[k];
            let d = whole;
            x[k] = 0;
            for (let t = top; t < n; t++) {
                const i = s[t], l = x[i] / Lx[Lp[i]];
                x[i] = 0;
                for (let r = Lp[i] + 1; r < at[i]; r++) x[Li[r]] -= Lx[r] * l;
                d -= l * l;
                Li[at[i]] = k; Lx[at[i]++] = l;
            }
            if (!(d > 1e-15 * Math.abs(whole))) {
                const col = q[k], name = names ? names[col] : `unknown ${col}`;
                fail('singular', `the matrix is not positive definite at ${name} (pivot ${show(d)})`, { column: col, component: names ? name : null });
            }
            Li[at[k]] = k; Lx[at[k]++] = Math.sqrt(d);
        }
        Object.assign(this, { Lp, Li, Lx, nnz: Lp[n] });
    }

    solve(b) {
        if (this.native) return this.native.solve(b).x;
        const { n, q, Lp, Li, Lx } = this, x = new Float64Array(n), out = new Float64Array(n);
        for (let k = 0; k < n; k++) x[k] = b[q[k]];
        for (let j = 0; j < n; j++) { const v = (x[j] /= Lx[Lp[j]]); if (v !== 0) for (let r = Lp[j] + 1; r < Lp[j + 1]; r++) x[Li[r]] -= Lx[r] * v; }
        for (let j = n - 1; j >= 0; j--) { let v = x[j]; for (let r = Lp[j] + 1; r < Lp[j + 1]; r++) v -= Lx[r] * x[Li[r]]; x[j] = v / Lx[Lp[j]]; }
        for (let k = 0; k < n; k++) out[q[k]] = x[k];
        return out;
    }

    condition() { if (this.native) return this.native.condition(); const f = (b) => this.solve(b); return this.A.norm1() * inverseNorm(this.n, f, f); }
}

// --- QR --------------------------------------------------------------------------------------

/**
 * The x of least |A x - b|, by rotating A's rows one after another into a
 * triangle R (George and Heath): no squared condition number. Columns that
 * depend on others get zero and are listed in `free`.
 */
export function leastSquaresSolve(A, b) {
    const n = A.n, q = minimumDegree(A, true), inv = new Int32Array(n), T = A.transpose(), R = new Array(n).fill(null), c = new Float64Array(n);
    q.forEach((v, k) => { inv[v] = k; });
    let left = 0, biggest = 0;
    for (let r = 0; r < A.m; r++) {
        let row = [];
        for (let k = T.p[r]; k < T.p[r + 1]; k++) if (T.x[k] !== 0) row.push([inv[T.i[k]], T.x[k]]);
        row.sort((u, v) => u[0] - v[0]);
        let I = row.map((e) => e[0]), X = row.map((e) => e[1]), beta = b[r];
        while (I.length) {
            const j = I[0], P = R[j];
            if (!P) { R[j] = { I, X }; c[j] = beta; beta = 0; break; }
            const h = Math.hypot(P.X[0], X[0]), cs = P.X[0] / h, sn = X[0] / h, I1 = [j], X1 = [h], I2 = [], X2 = [];
            let a = 1, d = 1;
            while (a < P.I.length || d < I.length) {
                const ia = a < P.I.length ? P.I[a] : n, id = d < I.length ? I[d] : n, i = Math.min(ia, id);
                const u = ia === i ? P.X[a++] : 0, v = id === i ? X[d++] : 0;
                I1.push(i); X1.push(cs * u + sn * v);
                const w = cs * v - sn * u;
                if (Math.abs(w) > 1e-300) { I2.push(i); X2.push(w); }
            }
            const e = c[j];
            c[j] = cs * e + sn * beta; beta = cs * beta - sn * e;
            R[j] = { I: I1, X: X1 };
            I = I2; X = X2;
        }
        left += beta * beta;
    }
    for (const row of R) if (row) biggest = Math.max(biggest, Math.abs(row.X[0]));
    const x = new Float64Array(n), free = [], limit = biggest * EPS * Math.max(A.m, n) * 10;
    for (let k = n - 1; k >= 0; k--) {
        const row = R[k];
        if (!row || Math.abs(row.X[0]) <= limit) { free.push(q[k]); left += row ? c[k] * c[k] : 0; continue; }
        let s = c[k];
        for (let e = 1; e < row.I.length; e++) s -= row.X[e] * x[row.I[e]];
        x[k] = s / row.X[0];
    }
    const out = new Float64Array(n);
    for (let k = 0; k < n; k++) out[q[k]] = x[k];
    return { x: out, rank: n - free.length, free, residual: Math.sqrt(left) };
}

// --- solving, with a word on how well --------------------------------------------------------

/** One system solved and refined. `digits` is how many of x's figures the numbers can bear. */
export function solve(A, b, { symmetric = false, names = null } = {}) {
    let f;
    if (symmetric) f = new Cholesky(A, { names }); else f = new LU(A, { names });
    const x = f.solve(b), n = A.n, r = new Float64Array(A.m);
    const error = () => {
        A.mul(x, r);
        const scale = new Float64Array(A.m);
        for (let j = 0; j < n; j++) for (let q = A.p[j]; q < A.p[j + 1]; q++) scale[A.i[q]] += Math.abs(A.x[q] * x[j]);
        let worst = 0;
        for (let i = 0; i < A.m; i++) { r[i] = b[i] - r[i]; const s = scale[i] + Math.abs(b[i]); if (s > 0) worst = Math.max(worst, Math.abs(r[i]) / s); }
        return worst;
    };
    let backwardError = error();
    for (let k = 0; k < 3 && backwardError > 2 * EPS; k++) {
        const dx = f.solve(r), old = x.slice();
        for (let i = 0; i < n; i++) x[i] += dx[i];
        const now = error();
        if (!(now < backwardError / 2)) { if (!(now < backwardError)) { x.set(old); error(); } else backwardError = now; break; }
        backwardError = now;
    }
    const condition = f.condition(), digits = Math.max(0, Math.min(16, -Math.log10(Math.max(EPS, condition * Math.max(backwardError, EPS)))));
    return { x, factor: f, trust: { backwardError, condition, digits } };
}
