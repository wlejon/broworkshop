// lib/model/num/linprog.js — linear programs, and with whole numbers among the
// unknowns: a bounded simplex method on a sparse factored basis, and branch
// and bound over it. (bro.solve answers questions over int32 with a proof;
// this is for real quantities, costs and capacities.)
//
//   const r = linear({
//       maximize: { chairs: 45, tables: 80 },
//       subject: { wood: [{ chairs: 5, tables: 20 }, '<=', 400], labour: [{ chairs: 10, tables: 15 }, '<=', 450] },
//       bounds: { chairs: [0, 100] }, integer: ['tables'],
//   });
//   r.x.tables; r.value; r.rows.wood.price;    // what one more unit of wood is worth
//
// Unknowns are nonnegative unless `bounds` says otherwise ([-Infinity, Infinity]
// is free). A row may also be [low, { ... }, high].

import { fail, only, show } from "../errors.js";
import { LU, Sparse } from "./sparse.js";

const TOL = 1e-9;

/** The program as arrays, scaled so its coefficients are near one. */
function read(problem) {
    only('linear', problem, ['minimize', 'maximize', 'subject', 'bounds', 'integer', 'gap', 'maxNodes']);
    const goal = problem.minimize || problem.maximize || {}, sign = problem.maximize ? -1 : 1, at = new Map(), names = [], rowNames = Object.keys(problem.subject || {}), entries = [], lo = [], hi = [];
    const id = (n) => { let j = at.get(n); if (j === undefined) { j = names.length; at.set(n, j); names.push(n); } return j; };
    for (const n in goal) id(n);
    const rlo = [], rhi = [];
    rowNames.forEach((r, i) => {
        const row = problem.subject[r];
        let terms, a = -Infinity, b = Infinity;
        if (typeof row[1] === 'string') { terms = row[0]; const v = row[2]; if (row[1] === '<=') b = v; else if (row[1] === '>=') a = v; else if (row[1] === '=' || row[1] === '==') a = b = v; else fail('input', `linear: ${r}: "${row[1]}" is none of <=, >=, =`, { component: r }); } else [a, terms, b] = row;
        if (!(a <= b)) fail('input', `linear: ${r} runs from ${a} to ${b}`, { component: r });
        for (const [n, v] of Object.entries(terms)) { if (!Number.isFinite(v)) fail('input', `linear: ${r}: ${n} has the coefficient ${v}`, { component: r }); if (v !== 0) entries.push([i, id(n), v]); else id(n); }
        rlo.push(a); rhi.push(b);
    });
    const n = names.length, m = rowNames.length;
    for (const name of [...Object.keys(problem.bounds || {}), ...(problem.integer || [])]) if (!at.has(name)) fail('input', `linear: ${name} is in no row and not in the goal`, { component: name });
    names.forEach((name, j) => { const [a, b] = (problem.bounds && problem.bounds[name]) || [0, Infinity]; if (!(a <= b)) fail('input', `linear: ${name} runs from ${a} to ${b}`, { component: name }); lo[j] = a; hi[j] = b; });
    // Powers of two, so scaling loses nothing.
    const R = new Float64Array(m).fill(1), Cs = new Float64Array(n).fill(1);
    for (let pass = 0; pass < 3; pass++) for (const [S, k, other, o] of [[R, 0, Cs, 1], [Cs, 1, R, 0]]) {
        const least = new Float64Array(S.length).fill(Infinity), most = new Float64Array(S.length);
        for (const e of entries) { const v = Math.abs(e[2]) * other[e[o]]; least[e[k]] = Math.min(least[e[k]], v); most[e[k]] = Math.max(most[e[k]], v); }
        for (let i = 0; i < S.length; i++) if (most[i] > 0) S[i] = 2 ** -Math.round(Math.log2(Math.sqrt(least[i] * most[i])));
    }
    const A = Sparse.from(m, n, entries.map(([i, j, v]) => [i, j, v * R[i] * Cs[j]])), c = new Float64Array(n);
    names.forEach((name, j) => { c[j] = sign * (goal[name] || 0) * Cs[j]; });
    return { A, c, n, m, names, rowNames, R, Cs, sign, lo: Float64Array.from([...lo.map((v, j) => v / Cs[j]), ...rlo.map((v, i) => v * R[i])]), hi: Float64Array.from([...hi.map((v, j) => v / Cs[j]), ...rhi.map((v, i) => v * R[i])]), integer: (problem.integer || []).map((name) => at.get(name)) };
}

/**
 * The simplex method on A x - s = 0 with bounds on x and on the row values s.
 * While basic values are out of bounds the sum of how far is what is lessened,
 * so it starts from any basis: branch and bound goes on from its parent's.
 */
class Simplex {
    constructor(P, lo, hi, from = null) {
        const { n, m } = P, N = n + m;
        this.P = P; this.lo = lo; this.hi = hi; this.x = new Float64Array(N); this.iterations = 0;
        this.basis = from ? from.basis.slice() : Int32Array.from({ length: m }, (_, i) => n + i);
        // -1 at the lower bound, -2 at the upper, -3 free at zero, else the place in the basis
        this.where = from ? from.where.slice() : new Int32Array(N).fill(-1);
        if (!from) this.basis.forEach((v, i) => { this.where[v] = i; });
        for (let j = 0; j < N; j++) if (this.where[j] < 0) {
            if (lo[j] === -Infinity && hi[j] === Infinity) { this.where[j] = -3; this.x[j] = 0; } else { if (this.where[j] === -3 || (this.where[j] === -1 && lo[j] === -Infinity)) this.where[j] = lo[j] === -Infinity ? -2 : -1; else if (this.where[j] === -2 && hi[j] === Infinity) this.where[j] = -1; this.x[j] = this.where[j] === -1 ? lo[j] : hi[j]; }
        }
        this.size = new Float64Array(N).fill(1);
        for (let j = 0; j < n; j++) { let s = 1; for (let q = P.A.p[j]; q < P.A.p[j + 1]; q++) s += P.A.x[q] ** 2; this.size[j] = Math.sqrt(s); }
        this.refactor();
    }

    refactor() {
        const { A, n, m } = this.P, I = [], J = [], X = [];
        for (let k = 0; k < m; k++) { const v = this.basis[k]; if (v >= n) { I.push(v - n); J.push(k); X.push(-1); } else for (let q = A.p[v]; q < A.p[v + 1]; q++) { I.push(A.i[q]); J.push(k); X.push(A.x[q]); } }
        this.lu = m ? new LU(Sparse.fromTriplets(m, m, I, J, X)) : null;
        this.etas = [];
        const r = new Float64Array(m);
        for (let j = 0; j < n + m; j++) if (this.where[j] < 0 && this.x[j] !== 0) { if (j >= n) r[j - n] += this.x[j]; else for (let q = A.p[j]; q < A.p[j + 1]; q++) r[A.i[q]] -= A.x[q] * this.x[j]; }
        const xb = this.forward(r);
        for (let k = 0; k < m; k++) this.x[this.basis[k]] = xb[k];
    }

    forward(b) {
        if (!this.P.m) return b;
        const x = this.lu.solve(b);
        for (const { r, w } of this.etas) { const v = (x[r] /= w[r]); if (v !== 0) for (let i = 0; i < w.length; i++) if (i !== r) x[i] -= w[i] * v; }
        return x;
    }
    backward(c) {
        if (!this.P.m) return c;
        const y = Float64Array.from(c);
        for (let k = this.etas.length - 1; k >= 0; k--) { const { r, w } = this.etas[k]; let v = y[r]; for (let i = 0; i < w.length; i++) if (i !== r) v -= w[i] * y[i]; y[r] = v / w[r]; }
        return this.lu.solveT(y);
    }

    price(y, j) { const { A, n } = this.P; if (j >= n) return y[j - n]; let d = 0; for (let q = A.p[j]; q < A.p[j + 1]; q++) d -= A.x[q] * y[A.i[q]]; return d; }

    /** 'optimal', 'infeasible' or 'unbounded'; `y` and `ray` tell why. */
    run() {
        const { P: { A, c, n, m }, lo, hi, x, where, basis } = this, N = n + m, near = (v) => TOL * (1 + Math.abs(v)), cb = new Float64Array(m);
        let still = 0;
        for (; ;) {
            if (++this.iterations > 50 * N + 5000) fail('diverged', 'linear: the simplex method does not end; the program is badly scaled');
            let short = 0;
            for (let k = 0; k < m; k++) { const v = basis[k]; cb[k] = x[v] < lo[v] - near(lo[v]) ? -1 : x[v] > hi[v] + near(hi[v]) ? 1 : 0; if (cb[k]) short++; }
            if (!short) for (let k = 0; k < m; k++) cb[k] = basis[k] < n ? c[basis[k]] : 0;
            const y = this.backward(cb), bland = still > 60;
            let q = -1, best = 0, dir = 1;
            for (let j = 0; j < N; j++) {
                if (where[j] >= 0 || lo[j] === hi[j]) continue;
                const d = (short || j >= n ? 0 : c[j]) + this.price(y, j), a = where[j] === -1 ? -d : where[j] === -2 ? d : Math.abs(d);
                if (a > TOL * 10 && (bland ? q < 0 : a / this.size[j] > best)) { q = j; best = a / this.size[j]; dir = where[j] === -1 || (where[j] === -3 && d < 0) ? 1 : -1; if (bland) break; }
            }
            if (q < 0) { this.y = y; return short ? 'infeasible' : 'optimal'; }
            const col = new Float64Array(m);
            if (q >= n) col[q - n] = -1; else for (let k = A.p[q]; k < A.p[q + 1]; k++) col[A.i[k]] = A.x[k];
            const w = this.forward(col), limit = (k, slack) => {
                // How far the entering value may go before basic k is stopped, a little beyond if `slack`.
                const v = basis[k], rate = -dir * w[k];
                if (Math.abs(rate) < 1e-9) return Infinity;
                const to = rate > 0 ? (x[v] < lo[v] - near(lo[v]) ? lo[v] : x[v] > hi[v] + near(hi[v]) ? Infinity : hi[v]) : x[v] > hi[v] + near(hi[v]) ? hi[v] : x[v] < lo[v] - near(lo[v]) ? -Infinity : lo[v];
                return Number.isFinite(to) ? Math.max(0, (to - x[v]) / rate) + (slack ? near(to) / Math.abs(rate) : 0) : Infinity;
            };
            let far = Infinity, r = -1, t = Infinity;
            for (let k = 0; k < m; k++) far = Math.min(far, limit(k, true));
            if (far < Infinity) for (let k = 0; k < m; k++) { const l = limit(k, false); if (l <= far && (r < 0 || (bland ? l < t - 1e-12 || (l <= t + 1e-12 && basis[k] < basis[r]) : Math.abs(w[k]) > Math.abs(w[r])))) { r = k; t = l; } }
            const flip = hi[q] - lo[q];
            if (flip <= t) { r = -1; t = flip; }
            if (t === Infinity) {
                if (short) { if (this.etas.length) { this.refactor(); continue; } fail('diverged', 'linear: the simplex method lost its footing; the program is badly scaled'); }
                this.ray = { enters: q, rates: basis.reduce((o, v, k) => { if (Math.abs(w[k]) > 1e-9) o.push([v, -dir * w[k]]); return o; }, [[q, dir]]) };
                return 'unbounded';
            }
            still = t < 1e-10 ? still + 1 : 0;
            for (let k = 0; k < m; k++) x[basis[k]] -= dir * t * w[k];
            if (r < 0) { where[q] = where[q] === -1 ? -2 : -1; x[q] = where[q] === -1 ? lo[q] : hi[q]; continue; }
            const out = basis[r], up = -dir * w[r] > 0;
            // It stops at the bound it was coming to, which for one out of bounds is the one it had passed.
            const stop = up ? (Math.abs(x[out] - lo[out]) < Math.abs(x[out] - hi[out]) ? -1 : -2) : Math.abs(x[out] - hi[out]) < Math.abs(x[out] - lo[out]) ? -2 : -1;
            where[out] = stop; x[out] = stop === -1 ? lo[out] : hi[out];
            x[q] += dir * t; where[q] = r; basis[r] = q;
            this.etas.push({ r, w });
            if (this.etas.length >= 50 || Math.abs(w[r]) < 1e-7) this.refactor();
        }
    }
}

/** Solves the program; throws 'infeasible' with the rows that cannot hold together, or 'unbounded'. */
export function linear(problem) {
    const P = read(problem), { n, m, names, rowNames, Cs, R, sign, integer } = P, S = new Simplex(P, P.lo, P.hi), title = (j) => (j < n ? names[j] : rowNames[j - n]);
    const state = S.run();
    if (state === 'infeasible') {
        const rows = rowNames.filter((_, i) => Math.abs(S.y[i]) > 1e-7), vars = names.filter((_, j) => S.where[j] < 0 && Math.abs(S.price(S.y, j)) > 1e-7);
        fail('infeasible', `linear: ${rows.join(', ')} cannot all hold${vars.length ? ` with the bounds of ${vars.join(', ')}` : ''}`, { component: rows[0] || null, rows, variables: vars });
    }
    if (state === 'unbounded') { const go = S.ray.rates.filter(([j]) => j < n).map(([j, r]) => `${names[j]} ${r > 0 ? 'rising' : 'falling'}`); fail('unbounded', `linear: the ${sign < 0 ? 'maximum' : 'minimum'} has no end: ${go.join(', ')}; a bound or a row is missing`, { component: title(S.ray.enters), directions: go }); }
    let best = S, nodes = 0, bound = null;
    const value = (T) => { let v = 0; for (let j = 0; j < n; j++) v += P.c[j] * T.x[j]; return v; };
    let iterations = S.iterations;
    if (integer.length) ({ best, nodes, bound, iterations } = branch(P, S, value, problem));
    const x = Float64Array.from({ length: n }, (_, j) => best.x[j] * Cs[j]), whole = new Set(integer);
    for (const j of whole) x[j] = Math.round(x[j]);
    // The answer judged against the program as given, not as scaled.
    const y = best.y, act = new Float64Array(m);
    let violation = 0, dual = 0, low = 0;
    rowNames.forEach((r, i) => { const row = problem.subject[r], terms = typeof row[1] === 'string' ? row[0] : row[1]; let s = 0, size = 1; for (const k in terms) { const v = terms[k] * x[names.indexOf(k)]; s += v; size = Math.max(size, Math.abs(v)); } act[i] = s; const a = P.lo[n + i] / R[i], b = P.hi[n + i] / R[i]; violation = Math.max(violation, (a - s) / size, (s - b) / size); });
    for (let j = 0; j < n + m; j++) {
        const d = (j < n ? P.c[j] : 0) + best.price(y, j);
        if (best.where[j] >= 0) { dual = Math.max(dual, Math.abs(d)); continue; }
        low += d * best.x[j];
        if (best.lo[j] !== best.hi[j]) dual = Math.max(dual, best.where[j] === -1 ? -d : best.where[j] === -2 ? d : Math.abs(d));
    }
    const total = value(best), goal = problem.minimize || problem.maximize || {}, rows = {}, reduced = {};
    rowNames.forEach((r, i) => { const a = P.lo[n + i] / R[i], b = P.hi[n + i] / R[i]; rows[r] = { value: act[i], price: sign * y[i] * R[i] + 0, slack: Math.min(act[i] - a, b - act[i]) }; });
    names.forEach((k, j) => { reduced[k] = (sign * (P.c[j] + best.price(y, j))) / Cs[j] + 0; });
    return {
        x: Object.fromEntries(names.map((k, j) => [k, x[j]])), value: names.reduce((s, k, j) => s + (goal[k] || 0) * x[j], 0), rows, reduced,
        trust: { violation: Math.max(0, violation), dual, gap: integer.length ? Math.max(0, total - bound) / (1 + Math.abs(total)) : Math.abs(total - low) / (1 + Math.abs(total)), iterations, nodes },
    };
}

/** Branch and bound: the most promising node first, each diving on from its parent's basis. */
function branch(P, root, value, { gap = 1e-9, maxNodes = 20000 }) {
    const { integer, Cs, lo, hi, n } = P, open = [{ S: root, v: value(root) }];
    let best = null, most = Infinity, nodes = 1, iterations = root.iterations, bound = value(root);
    // With whole coefficients on whole unknowns alone, the value moves in whole steps.
    const steps = P.c.every((c, j) => { const v = c / Cs[j]; return c === 0 || (integer.includes(j) && Number.isInteger(v)); }) ? 1 - 1e-6 : 0;
    const part = (S) => { let at = -1, off = 1e-7; for (const j of integer) { const v = S.x[j] * Cs[j], f = Math.abs(v - Math.round(v)); if (f > off) { off = f; at = j; } } return at; };
    const good = (v) => most === Infinity || v < most - Math.max(gap * (1 + Math.abs(most)), steps);
    while (open.length) {
        let k = 0;
        for (let i = 1; i < open.length; i++) if (open[i].v < open[k].v) k = i;
        bound = Math.min(most, open[k].v);
        let node = open.splice(k, 1)[0];
        if (most < Infinity && !good(node.v)) { bound = Math.min(most, node.v); break; }
        while (node) {
            const j = part(node.S);
            if (j < 0) { if (node.v < most) { most = node.v; best = node.S; } break; }
            if (nodes > maxNodes) { if (!best) fail('diverged', `linear: no whole-number answer in ${maxNodes} nodes`, { nodes }); return { best, nodes, bound, iterations }; }
            const v = node.S.x[j] * Cs[j], kids = [];
            for (const up of [0, 1]) {
                const a = node.S.lo.slice(), b = node.S.hi.slice();
                if (up) a[j] = Math.ceil(v) / Cs[j]; else b[j] = Math.floor(v) / Cs[j];
                if (a[j] > b[j]) continue;
                const S = new Simplex(P, a, b, node.S);
                nodes++;
                if (S.run() === 'optimal') { const w = value(S); if (good(w)) kids.push({ S, v: w }); }
                iterations += S.iterations;
            }
            kids.sort((a, b) => a.v - b.v);
            node = kids.shift() || null;
            for (const k1 of kids) open.push(k1);
        }
    }
    if (!best) fail('infeasible', `linear: the program holds for fractions but for no whole numbers of ${integer.slice(0, 6).map((j) => P.names[j]).join(', ')}${n > 6 ? ' ...' : ''} (${show(nodes)} nodes tried)`, { nodes, lo, hi });
    if (!open.length) bound = most;
    return { best, nodes, bound, iterations };
}
