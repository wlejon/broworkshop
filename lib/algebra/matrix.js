// lib/algebra/matrix.js: linear algebra over expressions, exact.
//
// A pivot that is not zero for all values of its symbols, but may be for some, is
// used and noted in `conditions`: the answer holds where none of them is zero.

import { MINUS, ONE, ZERO, add, ex, exp, isConstant, isReal, mul, num, pow, sqrt, sub, dummy } from './core.js';
import { EF, factorList, normal } from './normal.js';
import { costOf, isZero, simplify, weakest, verdict } from './simplify.js';
import { diff } from './functions.js';
import { solvePolynomial } from './polysolve.js';
import { toNumber } from './numeric.js';

const vanishes = (e) => e === ZERO || (e.k !== 'num' && isZero(e).zero === true);

/** Row reduction over any field: { rows, pivots } with a one in each pivot, in place. */
export function rowReduce(F, rows, columns = rows[0]?.length || 0, seen = null) {
    const pivots = [];
    let r = 0;
    for (let c = 0; c < columns && r < rows.length; c++) {
        let best = -1, least = Infinity;
        for (let i = r; i < rows.length; i++) {
            if (F.isZero(rows[i][c])) continue;
            const cost = F.cost ? F.cost(rows[i][c]) : 0;
            if (cost < least) { best = i; least = cost; if (!cost) break; }
        }
        if (best < 0) continue;
        [rows[r], rows[best]] = [rows[best], rows[r]];
        if (seen) seen(rows[r][c]);
        const p = rows[r][c];
        rows[r] = rows[r].map((x) => (F.isZero(x) ? F.zero : F.div(x, p)));
        for (let i = 0; i < rows.length; i++) {
            const k = rows[i][c];
            if (i === r || F.isZero(k)) continue;
            rows[i] = rows[i].map((x, j) => (F.isZero(rows[r][j]) ? x : F.sub(x, F.mul(k, rows[r][j]))));
        }
        pivots.push(c);
        r++;
    }
    return { rows, pivots };
}
const FIELD = { ...EF, isZero: vanishes, cost: (e) => (e.k === 'num' ? 0 : isConstant(e) ? 1 + costOf(e) : 1000 + costOf(e)) };
/** One solution of rows x = right over a field, with zeros for what is free: null when there is none. */
export function solveOver(F, rows, right) {
    const n = rows[0].length, { rows: out, pivots } = rowReduce(F, rows.map((r, i) => [...r, right[i]]), n);
    if (out.slice(pivots.length).some((r) => !F.isZero(r[n]))) return null;
    const x = new Array(n).fill(F.zero);
    pivots.forEach((c, i) => { x[c] = out[i][n]; });
    return x;
}

export class Matrix {
    constructor(rows) {
        this.rows = rows.map((r) => r.map(ex));
        this.height = rows.length;
        this.width = rows.length ? rows[0].length : 0;
        if (this.rows.some((r) => r.length !== this.width)) throw new TypeError('the rows of a matrix are of one length');
    }
    static identity(n) { return Matrix.of(n, n, (i, j) => (i === j ? ONE : ZERO)); }
    static of(m, n, f) { return new Matrix(Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => f(i, j)))); }
    static column(list) { return new Matrix(list.map((x) => [x])); }

    at(i, j) { return this.rows[i][j]; }
    column(j) { return this.rows.map((r) => r[j]); }
    map(f) { return Matrix.of(this.height, this.width, (i, j) => f(this.rows[i][j], i, j)); }
    transpose() { return Matrix.of(this.width, this.height, (i, j) => this.rows[j][i]); }
    plus(b) { return this.same(b).map((x, i, j) => EF.add(x, b.rows[i][j])); }
    minus(b) { return this.same(b).map((x, i, j) => EF.sub(x, b.rows[i][j])); }
    scale(c) { c = ex(c); return this.map((x) => EF.mul(c, x)); }
    times(b) {
        if (!(b instanceof Matrix)) return this.scale(b);
        if (this.width !== b.height) throw new TypeError(`a matrix of width ${this.width} cannot take one of height ${b.height}`);
        return Matrix.of(this.height, b.width, (i, j) => normal(add(this.rows[i].map((x, k) => mul(x, b.rows[k][j])))));
    }
    power(n) {
        if (n < 0) return this.inverse().value.power(-n);
        let r = Matrix.identity(this.square()), a = this;
        for (; n > 0; n = Math.floor(n / 2)) { if (n % 2) r = r.times(a); if (n > 1) a = a.times(a); }
        return r;
    }
    diff(x) { return this.map((e) => diff(e, x)); }
    simplify() { return this.map(simplify); }
    trace() { this.square(); return normal(add(this.rows.map((r, i) => r[i]))); }
    isZero() { return weakest(this.rows.flat().map((e) => verdict(isZero(e)))); }
    square() { if (this.height !== this.width) throw new TypeError(`a ${this.height} by ${this.width} matrix is not square`); return this.height; }
    same(b) { if (b.height !== this.height || b.width !== this.width) throw new TypeError('the matrices are of different sizes'); return this; }

    /** The determinant, by Bareiss's elimination. */
    det() {
        const n = this.square(), a = this.rows.map((r) => r.map(normal));
        let sign = ONE, before = ONE;
        for (let k = 0; k < n - 1; k++) {
            let p = -1;
            for (let i = k; i < n; i++) if (!vanishes(a[i][k]) && (p < 0 || FIELD.cost(a[i][k]) < FIELD.cost(a[p][k]))) p = i;
            if (p < 0) return ZERO;
            if (p !== k) { [a[p], a[k]] = [a[k], a[p]]; sign = mul(MINUS, sign); }
            for (let i = k + 1; i < n; i++) for (let j = k + 1; j < n; j++)
                a[i][j] = normal(mul(sub(mul(a[i][j], a[k][k]), mul(a[i][k], a[k][j])), pow(before, MINUS)));
            before = a[k][k];
        }
        return n ? normal(mul(sign, a[n - 1][n - 1])) : ONE;
    }
    /** { value, pivots, conditions }: the reduced row echelon form. */
    rref(columns) {
        const conditions = [], { rows, pivots } = rowReduce(FIELD, this.rows.map((r) => r.map(normal)), columns ?? this.width, (p) => { if (!isConstant(p)) conditions.push(...factorsOf(p)); });
        return { value: new Matrix(rows), pivots, conditions: [...new Set(conditions)] };
    }
    rank() { return this.rref().pivots.length; }
    /** { value, check, conditions }; `value` null when there is no inverse. */
    inverse() {
        const n = this.square(), { value, pivots, conditions } = Matrix.of(n, 2 * n, (i, j) => (j < n ? this.rows[i][j] : j - n === i ? ONE : ZERO)).rref(n);
        if (pivots.length < n) return { value: null, conditions, check: verdict(isZero(this.det()), 'the determinant') };
        const inv = Matrix.of(n, n, (i, j) => value.rows[i][j + n]);
        return { value: inv, conditions, check: say(this.times(inv).minus(Matrix.identity(n)).isZero(), 'A times its inverse is 1') };
    }
    /**
     * A x = b: { value: a column or null, nullspace: [columns], conditions, check }. Every
     * solution is `value` plus a combination of the `nullspace`.
     */
    solve(b) {
        b = b instanceof Matrix ? b : Matrix.column(b);
        const n = this.width, { value, pivots, conditions } = Matrix.of(this.height, n + b.width, (i, j) => (j < n ? this.rows[i][j] : b.rows[i][j - n])).rref(n);
        const left = value.rows.slice(pivots.length).some((r) => r.slice(n).some((x) => !vanishes(x)));
        if (left) return { value: null, nullspace: [], conditions, check: { status: 'proved', how: 'a row says 0 = 1' } };
        const x = Matrix.of(n, b.width, (i, j) => { const r = pivots.indexOf(i); return r < 0 ? ZERO : value.rows[r][n + j]; });
        return { value: x, nullspace: kernelOf(value, pivots, n), conditions, check: say(this.times(x).minus(b).isZero(), 'A x = b') };
    }
    /** A basis of what A sends to 0. */
    nullspace() { const { value, pivots } = this.rref(); return kernelOf(value, pivots, this.width); }

    /** det(x - A), and the matrices of Faddeev and LeVerrier on the way: its value at A is 0. */
    charpoly(x) {
        const n = this.square(), c = [ONE];   // from the top
        let m = Matrix.identity(n);
        for (let k = 1; k <= n; k++) {
            const a = this.times(m);
            c.push(normal(mul(num(-1), pow(num(k), MINUS), a.trace())));
            m = a.plus(Matrix.identity(n).scale(c[k]));
        }
        return add(c.map((a, i) => mul(a, pow(ex(x), num(n - i)))));
    }
    /** { value: [{ value, multiplicity, vectors }], check }: `diagonalizable` when the vectors are enough. */
    eigen() {
        const n = this.square(), x = dummy('lambda'), { roots, complete } = solvePolynomial(this.charpoly(x), x), checks = [];
        const value = roots.map(({ root, multiplicity }) => {
            const vectors = this.minus(Matrix.identity(n).scale(root)).nullspace();
            for (const v of vectors) checks.push(this.times(v).minus(v.scale(root)).isZero());
            return { value: root, multiplicity, vectors };
        });
        const enough = value.reduce((s, r) => s + r.vectors.length, 0);
        if (value.some((r) => !r.vectors.length)) checks.push({ status: 'unchecked', how: 'an eigenvalue was found with no vector' });
        return { value, complete, diagonalizable: complete ? enough === n : null, check: say(weakest(checks), 'A v = lambda v') };
    }
    /**
     * { P, J, chains, check } with A P = P J, J in Jordan's form: `chains` are { value, vectors }, each vector
     * sent to the one before it by A - value. P is null where not all eigenvalues could be written down.
     */
    jordan() {
        const n = this.square(), x = dummy('lambda'), { roots, complete } = solvePolynomial(this.charpoly(x), x), chains = [];
        if (!complete) return { P: null, J: null, chains, check: { status: 'unchecked', how: 'not all eigenvalues could be written down' } };
        for (const { root, multiplicity } of roots) {
            const N = this.minus(Matrix.identity(n).scale(root)), kernels = [[]];   // what N, N^2, ... send to 0
            for (let M = N; kernels[kernels.length - 1].length < multiplicity && kernels.length <= multiplicity; M = M.times(N)) kernels.push(M.nullspace());
            let level = [];   // from the longer chains, those that N^k sends to 0 and N^(k - 1) does not
            for (let k = kernels.length - 1; k > 0; k--) {
                level = level.map((v) => N.times(v));
                for (const v of kernels[k]) {
                    if (level.length >= kernels[k].length - kernels[k - 1].length) break;
                    const beside = [...kernels[k - 1], ...level, v];
                    if (joinColumns(beside).rank() < beside.length) continue;
                    const chain = [v];
                    for (let i = 1; i < k; i++) chain.unshift(N.times(chain[0]));
                    chains.push({ value: root, vectors: chain });
                    level.push(v);
                }
            }
        }
        const columns = chains.flatMap((c) => c.vectors);
        if (columns.length < n) return { P: null, J: null, chains, check: { status: 'unchecked', how: 'too few vectors were found' } };
        const P = joinColumns(columns), at = chains.flatMap((c) => c.vectors.map((_, i) => [c.value, i])), J = Matrix.of(n, n, (i, j) => (i === j ? at[i][0] : j === i + 1 && at[j][1] > 0 ? ONE : ZERO));
        const test = isZero(P.det());
        return { P, J, chains, check: weakest([say(this.times(P).minus(P.times(J)).isZero(), 'A P = P J'), test.zero === false ? { status: 'proved', how: 'det P is not 0' } : { status: 'unchecked', how: 'whether P has an inverse' }]) };
    }
    /**
     * The singular values, exact: { U, S, V, values, rank, check } with A = U S V^T, the columns of U and of V at
     * right angles and of length one, the values falling. For real entries; U is null where they could not be written down.
     */
    svd() {
        if (this.rows.flat().some((e) => !isReal(e))) throw new TypeError('the singular values are found here for real entries only');
        const m = this.height, n = this.width, { value, complete } = this.transpose().times(this).eigen();
        if (!complete) return { U: null, S: null, V: null, values: [], check: { status: 'unchecked', how: 'not all singular values could be written down' } };
        const size = (e) => (isConstant(e) ? toNumber(e) : NaN), squares = value.slice().sort((a, b) => (vanishes(a.value) ? 1 : vanishes(b.value) ? -1 : size(b.value) - size(a.value) || 0));
        const vs = [], us = [], values = [];
        for (const { value: square, vectors } of squares) for (const v of atRightAngles(vectors)) {
            const s = vanishes(square) ? ZERO : simplify(sqrt(square));
            vs.push(v); values.push(s);
            if (s !== ZERO) us.push(this.times(v).map((e) => simplify(mul(e, pow(s, MINUS)))));
        }
        const rank = us.length;
        us.push(...atRightAngles(this.transpose().nullspace()));
        if (vs.length < n || us.length < m) return { U: null, S: null, V: null, values, check: { status: 'unchecked', how: 'too few vectors were found' } };
        const U = joinColumns(us), V = joinColumns(vs), S = Matrix.of(m, n, (i, j) => (i === j ? values[i] : ZERO)), unit = (Q, k, name) => say(Q.transpose().times(Q).minus(Matrix.identity(k)).isZero(), `${name}^T ${name} = 1`);
        return { U, S, V, values: values.slice(0, Math.min(m, n)), rank, check: weakest([say(U.times(S).times(V.transpose()).minus(this).isZero(), 'A = U S V^T'), unit(U, m, 'U'), unit(V, n, 'V')]) };
    }
    /** { P, L, U, check } with P A = L U. */
    lu() {
        const n = this.square(), u = this.rows.map((r) => r.map(normal)), l = Matrix.identity(n).rows.map((r) => r.slice()), order = u.map((_, i) => i);
        for (let k = 0; k < n; k++) {
            const p = u.findIndex((r, i) => i >= k && !vanishes(r[k]));
            if (p < 0) continue;
            if (p !== k) {
                [u[p], u[k]] = [u[k], u[p]]; [order[p], order[k]] = [order[k], order[p]];
                for (let j = 0; j < k; j++) [l[p][j], l[k][j]] = [l[k][j], l[p][j]];
            }
            for (let i = k + 1; i < n; i++) {
                const f = l[i][k] = EF.div(u[i][k], u[k][k]);
                u[i] = u[i].map((x, j) => (j < k ? x : EF.sub(x, EF.mul(f, u[k][j]))));
            }
        }
        const P = Matrix.of(n, n, (i, j) => (order[i] === j ? ONE : ZERO)), L = new Matrix(l), U = new Matrix(u);
        return { P, L, U, check: say(P.times(this).minus(L.times(U)).isZero(), 'P A = L U') };
    }
    /** { Q, R, check } with A = Q R, the columns of Q at right angles and of length one (for real entries). */
    qr() {
        const qs = [], R = Matrix.of(this.width, this.width, () => ZERO).rows.map((r) => r.slice()), dot = (a, b) => normal(add(a.map((x, i) => mul(x, b[i]))));
        for (let j = 0; j < this.width; j++) {
            let v = this.column(j);
            qs.forEach((q, i) => { const c = R[i][j] = dot(q, this.column(j)); v = v.map((x, k) => EF.sub(x, EF.mul(c, q[k]))); });
            const size = simplify(sqrt(dot(v, v)));
            if (vanishes(size)) throw new RangeError('the columns are not independent');
            R[j][j] = size;
            qs.push(v.map((x) => EF.div(x, size)));
        }
        const Q = new Matrix(qs).transpose(), r = new Matrix(R);
        return { Q, R: r, check: weakest([say(Q.times(r).minus(this).isZero(), 'A = Q R'), say(Q.transpose().times(Q).minus(Matrix.identity(this.width)).isZero(), 'Q^T Q = 1')]) };
    }
    /** e^(A t), by Putzer's method: { value, check }, checked by its derivative and its value at 0. */
    exp(t = ONE) {
        t = ex(t);
        const n = this.square(), s = dummy('s'), { roots, complete } = solvePolynomial(this.charpoly(s), s);
        if (!complete) return { value: null, check: { status: 'unchecked', how: 'not all eigenvalues could be written down' } };
        const l = roots.flatMap(({ root, multiplicity }) => new Array(multiplicity).fill(root));
        // r1' = l1 r1, r_k' = l_k r_k + r_(k-1); each r a sum of p(s) e^(l s), kept as [l, [coefficients]].
        let r = [[l[0], [ONE]]], P = Matrix.identity(n), sum = P.scale(exp(mul(l[0], s)));
        for (let k = 1; k < n; k++) {
            P = P.times(this.minus(Matrix.identity(n).scale(l[k - 1])));
            r = forced(r, l[k]);
            const by = add(r.map(([m, c]) => mul(exp(mul(m, s)), add(c.map((a, p) => mul(a, pow(s, num(p)))))))), before = sum.rows, now = P.rows;
            sum = Matrix.of(n, n, (i, j) => add(before[i][j], mul(now[i][j], by)));
        }
        const d = sum.map((e) => diff(e, s)), rule = Matrix.of(n, n, (i, j) => sub(d.rows[i][j], add(this.rows[i].map((a, k) => mul(a, sum.rows[k][j])))));
        const start = sum.map((e) => e.at(s, ZERO)).minus(Matrix.identity(n));
        return { value: sum.map((e) => simplify(e.at(s, t))), check: weakest([say(rule.isZero(), "X' = A X"), say(start.isZero(), 'X(0) = 1')]) };
    }

    toString() { return `[${this.rows.map((r) => `[${r.join(', ')}]`).join(', ')}]`; }
    toTex() { return `\\begin{pmatrix}${this.rows.map((r) => r.map((e) => e.toTex()).join(' & ')).join(' \\\\ ')}\\end{pmatrix}`; }
    toJSON() { return this.rows; }
}
export const joinColumns = (list) => Matrix.of(list[0].height, list.length, (i, j) => list[j].at(i, 0));
/** Columns of length one at right angles to each other that span the same (Gram and Schmidt), real ones. */
function atRightAngles(list) {
    const dot = (a, b) => normal(add(a.column(0).map((x, i) => mul(x, b.at(i, 0))))), out = [];
    for (let v of list) {
        for (const u of out) v = v.minus(u.scale(dot(u, v)));   // u of length 1
        const size = sqrt(dot(v, v));
        if (!vanishes(size)) out.push(v.map((e) => simplify(mul(e, pow(size, MINUS)))));
    }
    return out;
}
const say = (check, what) => ({ ...check, how: `${what}: ${check.how}` });
const factorsOf = (p) => factorList(p).factors.filter(([f, k]) => k > 0 && !isConstant(f)).map(([f]) => f);
function kernelOf(value, pivots, n) {
    const out = [];
    for (let c = 0; c < n; c++) {
        if (pivots.includes(c)) continue;
        out.push(Matrix.column(Array.from({ length: n }, (_, i) => { const r = pivots.indexOf(i); return i === c ? ONE : r < 0 ? ZERO : mul(MINUS, value.rows[r][c]); })));
    }
    return out;
}
/** y with y' = l y + r and y(0) = 0, for r = the sum of p(s) e^(m s). */
function forced(r, l) {
    const out = [];
    let start = ZERO;   // what e^(l s) has to take away at 0
    const own = [ZERO];
    for (const [m, c] of r) {
        const d = normal(sub(m, l));
        if (vanishes(d)) { c.forEach((a, k) => { own[k + 1] = add(own[k + 1] || ZERO, mul(a, pow(num(k + 1), MINUS))); }); continue; }
        const p = new Array(c.length).fill(ZERO);   // d p + p' = c
        for (let k = c.length - 1; k >= 0; k--) p[k] = normal(mul(sub(c[k], mul(num(k + 1), p[k + 1] || ZERO)), pow(d, MINUS)));
        out.push([m, p]);
        start = add(start, p[0]);
    }
    own[0] = mul(MINUS, start);
    out.push([l, Array.from(own, (a) => a || ZERO)]);
    return out;
}
export const matrix = (rows) => (rows instanceof Matrix ? rows : new Matrix(rows));
