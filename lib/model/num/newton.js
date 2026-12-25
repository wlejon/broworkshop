// lib/model/num/newton.js — systems of nonlinear equations F(x) = 0: Newton's
// method with a line search on equations weighed by their own size, and
// Levenberg-Marquardt steps where the Jacobian is singular or no Newton step
// gains. A Jacobian not given is differenced, by groups of columns when its
// pattern is.
//
//   const r = newton((x, f) => { f[0] = x[0] ** 2 - 2; }, [1], { names: ['root'], equations: ['x^2 = 2'] });
//   r.x[0]; r.trust;       // { residual, iterations, rate, condition }

import { fail, only, show } from "../errors.js";
import { leastSquaresSolve, LU, Sparse } from "./sparse.js";

const ROOT = 1.4901161193847656e-8;

/** Groups of columns that share no row, so one difference gives them all. */
export function colour(P) {
    const T = P.transpose(), group = new Int32Array(P.n).fill(-1), groups = [];
    for (let j = 0; j < P.n; j++) {
        const taken = new Set();
        for (let q = P.p[j]; q < P.p[j + 1]; q++) for (let k = T.p[P.i[q]]; k < T.p[P.i[q] + 1]; k++) if (group[T.i[k]] >= 0) taken.add(group[T.i[k]]);
        let g = 0;
        while (taken.has(g)) g++;
        group[j] = g;
        (groups[g] || (groups[g] = [])).push(j);
    }
    return groups;
}

/**
 * The places where F(x, out) may depend on x, as a Sparse: each unknown in turn is
 * made NaN and what turns NaN depends on it. It takes x.length runs of F. A
 * dependence behind a comparison (x > 0 ? 1 : 2) is not seen.
 */
export function findPattern(F, x, m = x.length) {
    const v = Float64Array.from(x), out = new Float64Array(m), I = [], J = [];
    F(v, out);
    const bad = out.findIndex((a) => a !== a);
    if (bad >= 0) fail('input', `the pattern cannot be found: equation ${bad} is NaN at the start`);
    for (let j = 0; j < v.length; j++) {
        v[j] = NaN;
        F(v, out);
        for (let i = 0; i < m; i++) if (out[i] !== out[i]) { I.push(i); J.push(j); }
        v[j] = x[j];
    }
    return Sparse.fromTriplets(m, v.length, I, J, new Float64Array(I.length).fill(1));
}

/** dF/dx at x by differences; `f0` is F(x). With a `pattern`, only its places are found. */
export function numericJacobian(F, x, f0, { pattern = null, groups = null, m = f0.length, size = null } = {}) {
    const n = x.length, y = Float64Array.from(x), f = new Float64Array(m), h = new Float64Array(n);
    const step = (j) => { const d = ROOT * Math.max(Math.abs(x[j]), size ? size[j] : 1e-3) * (x[j] < 0 ? -1 : 1); y[j] = x[j] + d; h[j] = y[j] - x[j]; };
    if (!pattern) {
        const I = [], J = [], X = [];
        for (let j = 0; j < n; j++) { step(j); F(y, f); y[j] = x[j]; for (let i = 0; i < m; i++) { const d = f[i] - f0[i]; if (d !== 0) { I.push(i); J.push(j); X.push(d / h[j]); } } }
        return Sparse.fromTriplets(m, n, I, J, X);
    }
    const v = new Float64Array(pattern.nnz);
    for (const g of groups || colour(pattern)) {
        for (const j of g) step(j);
        F(y, f);
        for (const j of g) { for (let q = pattern.p[j]; q < pattern.p[j + 1]; q++) v[q] = (f[pattern.i[q]] - f0[pattern.i[q]]) / h[j]; y[j] = x[j]; }
    }
    return new Sparse(m, n, pattern.p, pattern.i, v);
}

/**
 * Solves F(x, out) = 0 from x0. `tol` is on each equation's residual over the
 * size of its terms. `jacobian(x)` gives a Sparse. `names` are the unknowns',
 * `equations` the equations' (text, or `{ component, equation }`).
 */
export function newton(F, x0, options = {}) {
    only('newton', options, ['jacobian', 'pattern', 'tol', 'maxIterations', 'names', 'equations', 'lower', 'upper', 'size', 'what']);
    const { jacobian, pattern, tol = 1e-10, maxIterations = 80, names, equations, lower, upper, size, what = 'newton' } = options;
    const n = x0.length, x = Float64Array.from(x0), f = new Float64Array(n), y = new Float64Array(n), fy = new Float64Array(n), w = new Float64Array(n);
    const groups = pattern && !jacobian ? colour(pattern) : null, history = [];
    const inside = (v) => { for (let j = 0; j < n; j++) { if (lower && v[j] < lower[j]) v[j] = lower[j]; if (upper && v[j] > upper[j]) v[j] = upper[j]; } return v; };
    const finite = (v) => { for (const a of v) if (!Number.isFinite(a)) return false; return true; };
    const merit = (v) => { let s = 0; for (let i = 0; i < n; i++) s += (v[i] / w[i]) ** 2; return s; };
    const label = (i) => { const e = equations && equations[i]; return e ? (typeof e === 'string' ? { component: null, equation: e } : e) : { component: null, equation: `equation ${i}` }; };
    const worst = (count) => Array.from({ length: n }, (_, i) => ({ ...label(i), residual: f[i], relative: Math.abs(f[i] / w[i]) })).sort((a, b) => b.relative - a.relative).slice(0, count);
    const lost = (kind, why) => {
        const bad = worst(3), e = bad[0];
        fail(kind, `${what}: ${why}. Worst: ${bad.map((b) => `${b.component ? b.component + ': ' : ''}${b.equation} (off by ${show(b.residual)})`).join('; ')}`, { component: e.component, equation: e.equation, worst: bad, x: Float64Array.from(x), history });
    };
    inside(x);
    F(x, f);
    w.fill(1);
    if (!finite(f)) { const i = f.findIndex((v) => !Number.isFinite(v)), e = label(i); fail('input', `${what}: ${e.component ? e.component + ': ' : ''}${e.equation} is ${f[i]} at the starting point`, { ...e, x }); }
    let lu = null, mu = 0;
    for (let it = 0; it <= maxIterations; it++) {
        const J = jacobian ? jacobian(x) : numericJacobian(F, x, f, { pattern, groups, size });
        w.fill(0);
        for (let j = 0; j < n; j++) { const s = Math.max(Math.abs(x[j]), size ? size[j] : 1); for (let q = J.p[j]; q < J.p[j + 1]; q++) w[J.i[q]] = Math.max(w[J.i[q]], Math.abs(J.x[q]) * s); }
        for (let i = 0; i < n; i++) if (!(w[i] > 0)) w[i] = 1;
        const m0 = merit(f), residual = Math.max(0, ...worst(1).map((b) => b.relative));
        history.push(residual);
        if (residual <= tol) {
            const k = history.length, rate = k >= 3 && history[k - 1] > 0 && history[k - 3] > history[k - 2] ? Math.log(history[k - 1] / history[k - 2]) / Math.log(history[k - 2] / history[k - 3]) : null;
            let condition = Infinity;
            try { condition = new LU(J).condition(); } catch (e) { if (e.kind !== 'singular') throw e; }
            return { x, trust: { residual, iterations: it, rate, condition, history } };
        }
        if (it === maxIterations) lost('diverged', `not solved in ${maxIterations} iterations`);
        const attempt = (dx, least) => {
            for (let t = 1; t >= least; t /= 2) {
                for (let j = 0; j < n; j++) y[j] = x[j] + t * dx[j];
                F(inside(y), fy);
                if (finite(fy) && merit(fy) <= (1 - 1e-4 * t) * m0) { x.set(y); f.set(fy); return true; }
            }
            return false;
        };
        const back = f.map((v) => -v);
        let ok = false;
        try { lu = lu ? lu.refactor(J) : new LU(J, { names }); const dx = lu.solve(back); ok = finite(dx) && attempt(dx, 1 / 256); } catch (e) { if (e.kind !== 'singular') throw e; lu = null; }
        if (ok) { mu = 0; continue; }
        // Levenberg-Marquardt, on the weighed equations with steps weighed by the unknowns' size.
        const I = [], Jc = [], X = [], b = new Float64Array(2 * n);
        for (let j = 0; j < n; j++) for (let q = J.p[j]; q < J.p[j + 1]; q++) { I.push(J.i[q]); Jc.push(j); X.push(J.x[q] / w[J.i[q]]); }
        for (let i = 0; i < n; i++) b[i] = back[i] / w[i];
        mu = mu || 1e-6;
        for (; mu < 1e12 && !ok; mu *= 10) {
            const d = Array.from({ length: n }, (_, j) => Math.sqrt(mu) / Math.max(Math.abs(x[j]), size ? size[j] : 1));
            const A = Sparse.fromTriplets(2 * n, n, [...I, ...d.map((_, j) => n + j)], [...Jc, ...d.map((_, j) => j)], [...X, ...d]);
            ok = attempt(leastSquaresSolve(A, b).x, 0.9);
        }
        mu = Math.max(1e-12, mu / 100);
        if (!ok) lost('diverged', `stuck where no step makes the equations truer (after ${it} iterations)`);
    }
    return null;
}
