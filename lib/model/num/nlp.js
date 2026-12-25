// lib/model/num/nlp.js — the best of a continuous choice: fitting (nonlinear
// least squares), quadratic programs, and smooth objectives under nonlinear
// constraints. Each answer says how nearly the conditions of an optimum hold.
//
//   const fit = leastSquares((p, r) => data.forEach(([x, y], i) => { r[i] = p[0] * Math.exp(-p[1] * x) - y; }), [1, 1], { count: data.length, names: ['a', 'k'] });
//   fit.x; fit.error;              // values and their standard errors
//   quadratic({ H: [[2, 0], [0, 2]], g: [-2, -5], G: [[1, 2]], h: [3] });
//   minimize((x) => x[0] ** 2 + x[1], [1, 1], { below: [{ name: 'on the disc', f: (x) => x[0] ** 2 + x[1] ** 2 - 1 }] });
//
// `minimize` finds a local optimum; start it from several places where there
// may be more than one.

import { fail, only, show } from "../errors.js";
import { eigenSymmetric, eye, mulVec, solveDense, zeros } from "./dense.js";
import { numericJacobian } from "./newton.js";
import { leastSquaresSolve, LU, Sparse } from "./sparse.js";

const maxAbs = (v) => { let m = 0; for (const a of v) m = Math.max(m, Math.abs(a)); return m; };
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// --- fitting --------------------------------------------------------------------------

/**
 * Least sum of squares of r(x), by Levenberg and Marquardt with QR steps.
 * `residuals(x, out)`; options: count (how many residuals), jacobian(x) as a
 * Sparse, names, lower, upper, tol, maxIterations. Gives { x, cost, residuals,
 * error (standard errors), correlation, trust }, with `trust.undetermined`
 * naming the unknowns that the data does not tell apart.
 */
export function leastSquares(residuals, x0, options = {}) {
    only('leastSquares', options, ['count', 'jacobian', 'names', 'lower', 'upper', 'tol', 'maxIterations']);
    const { count: m, jacobian, names, lower, upper, tol = 1e-10, maxIterations = 200 } = options, n = x0.length;
    if (!(m > 0)) fail('input', 'leastSquares: count is how many residuals there are');
    const x = Float64Array.from(x0), f = new Float64Array(m), y = new Float64Array(n), fy = new Float64Array(m), D = new Float64Array(n), clamp = (v, j) => Math.min(upper ? upper[j] : Infinity, Math.max(lower ? lower[j] : -Infinity, v));
    const half = (v) => dot(v, v) / 2, columns = (J) => Float64Array.from({ length: n }, (_, j) => { let s = 0; for (let q = J.p[j]; q < J.p[j + 1]; q++) s += J.x[q] ** 2; return Math.sqrt(s); });
    for (let j = 0; j < n; j++) x[j] = clamp(x[j], j);
    residuals(x, f);
    let cost = half(f), mu = 1e-3, grow = 2, it = 0, J = null, slant = 1, why = 'the limit of iterations';
    if (!Number.isFinite(cost)) fail('input', 'leastSquares: the residuals are not finite at the starting point', { x });
    for (; it < maxIterations; it++) {
        J = jacobian ? jacobian(x) : numericJacobian(residuals, x, f, { m });
        const g = J.mulT(f), c = columns(J), held = new Uint8Array(n), F = Math.sqrt(2 * cost);
        slant = 0;
        for (let j = 0; j < n; j++) {
            D[j] = Math.max(D[j], c[j]);
            held[j] = +((lower && x[j] <= lower[j] && g[j] > 0) || (upper && x[j] >= upper[j] && g[j] < 0));
            if (!held[j] && c[j] > 0 && F > 0) slant = Math.max(slant, Math.abs(g[j]) / (c[j] * F));
        }
        if (cost === 0 || slant <= tol) { why = 'converged'; break; }
        let done = false;
        for (let tries = 0; tries < 60; tries++) {
            const I = [], Jc = [], X = [], b = new Float64Array(m + n);
            for (let j = 0; j < n; j++) {
                if (!held[j]) for (let q = J.p[j]; q < J.p[j + 1]; q++) { I.push(J.i[q]); Jc.push(j); X.push(J.x[q]); }
                I.push(m + j); Jc.push(j); X.push(held[j] ? 1 : Math.sqrt(mu) * (D[j] || 1));
            }
            for (let i = 0; i < m; i++) b[i] = -f[i];
            const d = leastSquaresSolve(Sparse.fromTriplets(m + n, n, I, Jc, X), b).x;
            for (let j = 0; j < n; j++) { y[j] = clamp(x[j] + d[j], j); d[j] = y[j] - x[j]; }
            residuals(y, fy);
            const next = half(fy), line = J.mul(d);
            for (let i = 0; i < m; i++) line[i] += f[i];
            const hoped = cost - half(line), gain = (cost - next) / hoped, small = maxAbs(d.map((v, j) => v / (Math.abs(x[j]) + 1e-8))) < Math.max(tol, 1e-15);
            if (Number.isFinite(next) && next < cost && gain > 1e-4) {
                const flat = cost - next <= 1e-16 * cost;
                x.set(y); f.set(fy); cost = next; mu = Math.max(1e-16, mu * Math.max(1 / 3, 1 - (2 * gain - 1) ** 3)); grow = 2;
                if (flat) { done = true; why = 'converged'; }
                break;
            }
            if (small) { done = true; why = 'converged'; break; }
            mu *= grow; grow *= 2;
            if (tries === 59) { done = true; why = 'no step gains'; }
        }
        if (done) break;
    }
    // The spread of the answer, on columns of equal size so units do not hide what is undetermined.
    const c = columns(J), N = zeros(n), dense = J.transpose(), scaled = c.map((v) => v || 1);
    for (let r = 0; r < m; r++) for (let a = dense.p[r]; a < dense.p[r + 1]; a++) for (let b = dense.p[r]; b < dense.p[r + 1]; b++) N[dense.i[a]][dense.i[b]] += (dense.x[a] * dense.x[b]) / (scaled[dense.i[a]] * scaled[dense.i[b]]);
    const undetermined = new Set(), name = (j) => (names ? names[j] : `x[${j}]`), variance = m > n ? (2 * cost) / (m - n) : NaN;
    let error = new Float64Array(n).fill(NaN), correlation = null, condition = Infinity;
    if (n <= 200) {
        const E = eigenSymmetric(N);
        condition = Math.sqrt(Math.max(1, E.values[n - 1] / Math.max(1e-300, E.values[0])));
        E.values.forEach((v, k) => { if (v < 1e-12 * n) for (let j = 0; j < n; j++) if (Math.abs(E.vectors[j][k]) > 0.1) undetermined.add(name(j)); });
        if (!undetermined.size) {
            const inv = zeros(n);
            for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) inv[i][j] += (E.vectors[i][k] * E.vectors[j][k]) / E.values[k];
            error = Float64Array.from({ length: n }, (_, j) => Math.sqrt(variance * inv[j][j]) / scaled[j]);
            correlation = inv.map((r, i) => r.map((v, j) => v / Math.sqrt(inv[i][i] * inv[j][j])));
        }
    }
    return { x, cost, residuals: Float64Array.from(f), error, correlation, trust: { converged: why === 'converged', why, gradient: slant, iterations: it, condition, undetermined: [...undetermined] } };
}

// --- quadratic programs --------------------------------------------------------------------

const sparse = (A, n) => (!A || !A.length ? (A instanceof Sparse ? A : new Sparse(0, n, new Int32Array(n + 1), new Int32Array(0), new Float64Array(0))) : Sparse.fromDense(A));

/**
 * Least x'Hx/2 + g'x with A x = b and G x <= h, for a convex H, by Mehrotra's
 * interior point method. Matrices are rows or Sparse. `names` are the rows of
 * A and then of G. Gives { x, y, z, value, trust: { stationarity, violation, gap } }.
 */
export function quadratic(problem, options = {}) {
    only('quadratic', problem, ['H', 'g', 'A', 'b', 'G', 'h', 'names']);
    const { tol = 1e-10, maxIterations = 100 } = options, g = Float64Array.from(problem.g), n = g.length;
    const H = sparse(problem.H, n), Hs = H.m ? H : new Sparse(n, n, new Int32Array(n + 1), new Int32Array(0), new Float64Array(0)), A = sparse(problem.A, n), G = sparse(problem.G, n), b = Float64Array.from(problem.b || []), h = Float64Array.from(problem.h || []);
    const me = A.m, mi = G.m, N = n + me + mi, x = new Float64Array(n), y = new Float64Array(me), z = new Float64Array(mi).fill(1), s = Float64Array.from(h, (v) => Math.max(1, v));
    if (b.length !== me || h.length !== mi) fail('input', `quadratic: ${me} rows of A for ${b.length} of b, ${mi} of G for ${h.length} of h`);
    const I = [], J = [], X = [], put = (i, j, v) => { I.push(i); J.push(j); X.push(v); };
    for (let j = 0; j < n; j++) {
        put(j, j, 1e-11 * (1 + maxAbs(Hs.x)));
        for (let q = Hs.p[j]; q < Hs.p[j + 1]; q++) put(Hs.i[q], j, Hs.x[q]);
        for (let q = A.p[j]; q < A.p[j + 1]; q++) { put(n + A.i[q], j, A.x[q]); put(j, n + A.i[q], A.x[q]); }
        for (let q = G.p[j]; q < G.p[j + 1]; q++) { put(n + me + G.i[q], j, G.x[q]); put(j, n + me + G.i[q], G.x[q]); }
    }
    for (let i = 0; i < me; i++) put(n + i, n + i, -1e-11);
    const base = X.length, rows = [...I, ...Array.from({ length: mi }, (_, i) => n + me + i)], cols = [...J, ...Array.from({ length: mi }, (_, i) => n + me + i)];
    const size = 1 + Math.max(maxAbs(g), maxAbs(b), maxAbs(h), maxAbs(Hs.x));
    let lu = null, last = null, bad = 0;
    for (let it = 0; it <= maxIterations; it++) {
        const Hx = Hs.mul(x), rd = Hx.map((v, j) => v + g[j]), Ay = A.mulT(y), Gz = G.mulT(z), rp = A.mul(x).map((v, i) => v - b[i]), rg = G.mul(x).map((v, i) => v + s[i] - h[i]);
        for (let j = 0; j < n; j++) rd[j] += Ay[j] + Gz[j];
        const gap = mi ? dot(s, z) / mi : 0, value = dot(x, Hx) / 2 + dot(g, x);
        const scale = size + maxAbs(Gz) + maxAbs(Ay), trust = { stationarity: maxAbs(rd) / scale, violation: Math.max(maxAbs(rp), maxAbs(rg)) / (size + maxAbs(x)), gap: gap / (1 + Math.abs(value)), iterations: it };
        const worst = Math.max(trust.stationarity, trust.violation, trust.gap);
        if (!last || worst < Math.max(last.trust.stationarity, last.trust.violation, last.trust.gap)) { last = { x: x.slice(), y: y.slice(), z: z.slice(), value, trust }; bad = 0; } else bad++;
        if (worst <= tol) return last;
        if (it === maxIterations || !Number.isFinite(worst) || bad > 25) break;
        const vals = Float64Array.from([...X, ...s.map((v, i) => -v / z[i] - 1e-13)]), K = Sparse.fromTriplets(N, N, rows, cols, vals);
        try { lu = lu ? lu.refactor(K) : new LU(K); } catch (e) { if (e.kind !== 'singular') throw e; break; }
        const solve = (rc) => {
            const r = new Float64Array(N);
            for (let j = 0; j < n; j++) r[j] = -rd[j];
            for (let i = 0; i < me; i++) r[n + i] = -rp[i];
            for (let i = 0; i < mi; i++) r[n + me + i] = -rg[i] + rc[i] / z[i];
            const d = lu.solve(r), e = K.mul(d).map((v, i) => r[i] - v), fix = lu.solve(e);
            for (let i = 0; i < N; i++) d[i] += fix[i];
            const dx = d.subarray(0, n), ds = G.mul(dx).map((v, i) => -rg[i] - v);
            return { dx, dy: d.subarray(n, n + me), dz: d.subarray(n + me), ds };
        };
        const reach = (d, v) => { let a = Infinity; for (let i = 0; i < mi; i++) if (d[i] < 0) a = Math.min(a, -v[i] / d[i]); return a; };
        let d = solve(s.map((v, i) => v * z[i]));
        if (mi) {
            const a = Math.min(1, reach(d.ds, s), reach(d.dz, z));
            let after = 0;
            for (let i = 0; i < mi; i++) after += (s[i] + a * d.ds[i]) * (z[i] + a * d.dz[i]);
            const sigma = (after / mi / gap) ** 3, p = d;
            d = solve(s.map((v, i) => v * z[i] + p.ds[i] * p.dz[i] - sigma * gap));
        }
        const as = Math.min(1, 0.995 * reach(d.ds, s)), az = Math.min(1, 0.995 * reach(d.dz, z)), a = Hs.nnz ? Math.min(as, az) : as, c = Hs.nnz ? a : az;
        for (let j = 0; j < n; j++) x[j] += a * d.dx[j];
        for (let i = 0; i < me; i++) y[i] += c * d.dy[i];
        for (let i = 0; i < mi; i++) { s[i] += a * d.ds[i]; z[i] += c * d.dz[i]; }
    }
    if (last && Math.max(last.trust.stationarity, last.trust.violation, last.trust.gap) < 1e-6) return last;
    const v = [...A.mul(x).map((q, i) => Math.abs(q - b[i])), ...G.mul(x).map((q, i) => Math.max(0, q - h[i]))], at = v.reduce((k, q, i) => (q > v[k] ? i : k), 0), name = problem.names ? problem.names[at] : at < me ? `equality ${at}` : `row ${at - me} of G`;
    return fail('infeasible', `quadratic: no x satisfies all the constraints, or the value has no bound below; ${name} is still off by ${show(v[at])}`, { component: name, violation: v[at] });
}

// --- nonlinear, with constraints --------------------------------------------------------------

function slopes(f, gradient, x, lower, upper) {
    if (gradient) return Float64Array.from(gradient(x));
    const y = Float64Array.from(x), g = new Float64Array(x.length);
    for (let j = 0; j < x.length; j++) {
        const h = 6e-6 * Math.max(Math.abs(x[j]), 1e-2), a = Math.min(upper ? upper[j] : Infinity, x[j] + h), b = Math.max(lower ? lower[j] : -Infinity, x[j] - h);
        if (a === b) continue;
        y[j] = a; const u = f(y); y[j] = b; const v = f(y); y[j] = x[j];
        g[j] = (u - v) / (a - b);
    }
    return g;
}

/**
 * A local least of f(x), by sequential quadratic programming with a damped BFGS
 * Hessian. Options: gradient(x); equal and below, lists of { name, f, gradient }
 * held to f = 0 and f <= 0; lower and upper bounds; names; tol; maxIterations.
 * Gives { x, value, multipliers: { name: rate }, trust }: a multiplier is how
 * much the value falls for each unit the constraint is let out.
 */
export function minimize(f, x0, options = {}) {
    only('minimize', options, ['gradient', 'equal', 'below', 'lower', 'upper', 'names', 'tol', 'maxIterations']);
    const { gradient, equal = [], below = [], lower, upper, tol = 1e-7, maxIterations = 300 } = options, n = x0.length, me = equal.length, all = [...equal, ...below], m = all.length;
    const title = (i) => all[i].name || (i < me ? `equal ${i}` : `below ${i - me}`), weight = new Float64Array(m);
    let x = Float64Array.from(x0, (v, j) => Math.min(upper ? upper[j] : Infinity, Math.max(lower ? lower[j] : -Infinity, v))), B = eye(n), it = 0, why = 'the limit of iterations', lambda = new Float64Array(m), scaled = false;
    const values = (y) => Float64Array.from(all, (c) => c.f(y)), off = (c) => Float64Array.from(c, (v, i) => (i < me ? Math.abs(v) : Math.max(0, v)));
    let fx = f(x), c = values(x), g = slopes(f, gradient, x, lower, upper), J = all.map((q) => slopes(q.f, q.gradient, x, lower, upper));
    if (!Number.isFinite(fx) || c.some((v) => !Number.isFinite(v))) fail('input', `minimize: ${Number.isFinite(fx) ? title(c.findIndex((v) => !Number.isFinite(v))) : 'the value'} is not finite at the starting point`, { x });
    const boundRows = (extra) => { const G = [], h = []; for (let j = 0; j < n; j++) { if (upper && upper[j] < Infinity) { const r = new Float64Array(n + extra); r[j] = 1; G.push(r); h.push(upper[j] - x[j]); } if (lower && lower[j] > -Infinity) { const r = new Float64Array(n + extra); r[j] = -1; G.push(r); h.push(x[j] - lower[j]); } } return { G, h }; };
    const subproblem = () => {
        const b0 = boundRows(0);
        try { const q = quadratic({ H: B, g, A: J.slice(0, me), b: c.slice(0, me).map((v) => -v), G: [...J.slice(me), ...b0.G], h: [...c.slice(me).map((v) => -v), ...b0.h] }, { tol: 1e-11, maxIterations: 60 }); return { d: q.x, l: Float64Array.from([...q.y, ...q.z.slice(0, m - me)]), bound: q.z.slice(m - me) }; } catch (e) { if (e.kind !== 'infeasible') throw e; }
        // The linearized constraints cannot all hold: each may give, at a price.
        const extra = m + me, H = zeros(n + extra), price = 10 * (1 + maxAbs(lambda) + maxAbs(g)), b1 = boundRows(extra), wide = (r, i) => { const w = new Float64Array(n + extra); w.set(r); w[n + i] = -1; if (i < me) w[n + m + i] = 1; return w; };
        for (let i = 0; i < n; i++) H[i].set(B[i]);
        for (let i = n; i < n + extra; i++) H[i][i] = 1e-8;
        const q = quadratic({ H, g: [...g, ...new Array(extra).fill(price)], A: J.slice(0, me).map(wide), b: c.slice(0, me).map((v) => -v), G: [...J.slice(me).map((r, i) => wide(r, me + i)), ...b1.G, ...Array.from({ length: extra }, (_, i) => { const w = new Float64Array(n + extra); w[n + i] = -1; return w; })], h: [...c.slice(me).map((v) => -v), ...b1.h, ...new Array(extra).fill(0)] }, { tol: 1e-9 });
        return { d: q.x.slice(0, n), l: Float64Array.from([...q.y, ...q.z.slice(0, m - me)]), bound: q.z.slice(m - me, m - me + b1.h.length) };
    };
    let trust = null;
    for (; it < maxIterations; it++) {
        const { d, l, bound } = subproblem(), v = off(c);
        lambda = l;
        // How far from an optimum's conditions, with these multipliers.
        const L = Float64Array.from(g);
        for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) L[j] += l[i] * J[i][j];
        let k = 0;
        for (let j = 0; j < n; j++) { if (upper && upper[j] < Infinity) L[j] += bound[k++]; if (lower && lower[j] > -Infinity) L[j] -= bound[k++]; }
        let slack = 0;
        for (let i = me; i < m; i++) slack = Math.max(slack, Math.abs(l[i] * c[i]));
        trust = { stationarity: maxAbs(L) / (1 + maxAbs(g) + maxAbs(l)), violation: maxAbs(v), complementarity: slack / (1 + Math.abs(fx)), iterations: it };
        const step = maxAbs(d.map((q, j) => q / (1 + Math.abs(x[j]))));
        if (trust.violation <= tol && ((trust.stationarity <= tol && trust.complementarity <= tol) || step < tol * 1e-3)) { why = 'converged'; break; }
        for (let i = 0; i < m; i++) weight[i] = Math.max(1.5 * Math.abs(l[i]), (weight[i] + Math.abs(l[i])) / 2);
        const merit = (fv, cv) => fv + dot(weight, off(cv)), was = merit(fx, c), slope = dot(g, d) - dot(weight, v);
        let y = null, fy = 0, cy = null, a = 1;
        const at = (p) => { const u = Float64Array.from(p, (q, j) => Math.min(upper ? upper[j] : Infinity, Math.max(lower ? lower[j] : -Infinity, q))), fu = f(u), cu = values(u), ok = Number.isFinite(fu) && merit(fu, cu) <= was + 1e-4 * a * Math.min(slope, 0) + 1e-14 * Math.abs(was); if (ok) { y = u; fy = fu; cy = cu; } return { ok, cu }; };
        const full = at(x.map((q, j) => q + d[j]));
        if (!full.ok && m) {
            // A curved constraint can spoil a good step; one correction back onto it saves the step.
            const active = all.map((_, i) => i).filter((i) => i < me || l[i] > 1e-8);
            if (active.length && full.cu.every(Number.isFinite)) { const M = active.map((i) => active.map((q) => dot(J[i], J[q]))); active.forEach((_, i) => { M[i][i] *= 1 + 1e-12; }); try { const w = solveDense(M, active.map((i) => -full.cu[i])); at(x.map((q, j) => q + d[j] + active.reduce((s, i, r) => s + w[r] * J[i][j], 0))); } catch (e) { if (e.kind !== 'singular') throw e; } }
        }
        while (!y && a > 1e-10) { a /= 2; at(x.map((q, j) => q + a * d[j])); }
        if (!y) { why = trust.violation <= 1e-5 && trust.stationarity <= 1e-4 ? 'converged' : 'no step gains'; break; }
        const g1 = slopes(f, gradient, y, lower, upper), J1 = all.map((q) => slopes(q.f, q.gradient, y, lower, upper)), s = y.map((q, j) => q - x[j]), u = g1.map((q, j) => q - g[j]);
        for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) u[j] += l[i] * (J1[i][j] - J[i][j]);
        if (!scaled && dot(s, u) > 0) { const r = dot(u, u) / dot(s, u); B = eye(n, Math.min(1e6, Math.max(1e-6, r))); scaled = true; }
        const Bs = mulVec(B, s), sBs = dot(s, Bs), su = dot(s, u), th = su >= 0.2 * sBs ? 1 : (0.8 * sBs) / (sBs - su), r = u.map((q, j) => th * q + (1 - th) * Bs[j]), sr = dot(s, r);
        if (sBs > 1e-300 && sr > 1e-300) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) B[i][j] += (r[i] * r[j]) / sr - (Bs[i] * Bs[j]) / sBs;
        x = y; fx = fy; c = cy; g = g1; J = J1;
    }
    const worst = off(c).reduce((k, v, i, a) => (v > a[k] ? i : k), 0);
    if (m && off(c)[worst] > 1e-4 * (1 + maxAbs(x))) fail('infeasible', `minimize: ${title(worst)} stays off by ${show(off(c)[worst])} (${why} after ${it} iterations); no point near here satisfies it`, { component: title(worst), violation: off(c)[worst], x });
    return { x, value: fx, multipliers: Object.fromEntries(all.map((_, i) => [title(i), lambda[i]])), trust: { ...trust, converged: why === 'converged', why, local: true } };
}
