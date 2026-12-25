// The numerical core and control, against answers known in closed form.
import { check, done, near, test, throws } from "/lib/kit/test.js";
import { Cholesky, LU, Sparse, leastSquaresSolve, solve } from "/lib/model/num/sparse.js";
import { eigenvalues, expm, poly } from "/lib/model/num/dense.js";
import { newton } from "/lib/model/num/newton.js";
import { dae, ode } from "/lib/model/num/ode.js";
import { leastSquares, minimize, quadratic } from "/lib/model/num/nlp.js";
import { linear } from "/lib/model/num/linprog.js";
import { evaluate, diff, parse, text } from "/lib/model/expr.js";
import { KalmanFilter, kalman, lqr, rootLocus, ss, tf } from "/lib/model/control.js";

const worst = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
/** The five-point Laplacian on a k by k grid, with `skew` to make it unsymmetric. */
function grid(k, skew = 0) {
    const e = [];
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const a = i * k + j; e.push([a, a, 4]); if (i) e.push([a, a - k, -1 - skew]); if (i < k - 1) e.push([a, a + k, -1 + skew]); if (j) e.push([a, a - 1, -1]); if (j < k - 1) e.push([a, a + 1, -1]); }
    return Sparse.from(k * k, k * k, e);
}

test('sparse LU solves, refactors and solves the transpose', () => {
    const A = grid(30, 0.3), x = Float64Array.from({ length: 900 }, (_, i) => Math.sin(i)), f = new LU(A);
    check(worst(f.solve(A.mul(x)), x) < 1e-11, 'solve');
    check(worst(f.solveT(A.mulT(x)), x) < 1e-11, 'solveT');
    const B = new Sparse(A.m, A.n, A.p, A.i, A.x.map((v, q) => v * (1 + 0.1 * Math.cos(q))));
    check(worst(f.refactor(B).solve(B.mul(x)), x) < 1e-11, 'refactor');
    check(f.nnz < 25 * A.nnz, `the factors stay sparse (${f.nnz} of ${A.nnz})`);
});
test('LU pivots, and names what is singular', () => {
    const A = Sparse.from(3, 3, [[0, 1, 1], [1, 0, 2], [1, 2, 1], [2, 2, 3], [2, 1, 1]]);
    check(worst(new LU(A).solve(A.mul([1, 2, 3])), [1, 2, 3]) < 1e-14, 'a zero diagonal');
    throws(() => new LU(Sparse.from(2, 2, [[0, 0, 1], [1, 0, 1]]), { names: ['speed', 'force'] }), /nothing determines force/);
});
test('Cholesky, and its refusal', () => {
    const A = grid(25), x = Float64Array.from({ length: 625 }, (_, i) => i % 7);
    check(worst(new Cholesky(A).solve(A.mul(x)), x) < 1e-11, 'solve');
    throws(() => new Cholesky(Sparse.fromDense([[1, 2], [2, 1]])), /not positive definite/);
});
test('sparse least squares finds rank and fit', () => {
    const r = leastSquaresSolve(Sparse.fromDense([[1, 0], [1, 1], [1, 2]]), [1, 2, 4]);
    near(r.x[0], 5 / 6, 1e-13); near(r.x[1], 1.5, 1e-13); near(r.residual, Math.sqrt(1 / 6), 1e-13);
    check(leastSquaresSolve(Sparse.fromDense([[1, 1], [2, 2], [3, 3]]), [1, 2, 3]).rank === 1, 'rank');
});
test('a badly conditioned system says so', () => {
    const n = 8, H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => 1 / (i + j + 1))), r = solve(Sparse.fromDense(H), H.map((q) => q.reduce((a, b) => a + b, 0)));
    check(r.trust.condition > 1e9 && r.trust.condition < 1e12, `condition ${r.trust.condition}`);
    check(r.trust.digits < 8 && r.trust.backwardError < 1e-15, 'digits');
});
test('dense: eigenvalues, exponential, roots', () => {
    const e = eigenvalues([[0, 1], [-5, -2]]);
    near(e[0][0], -1, 1e-12); near(Math.abs(e[0][1]), 2, 1e-12);
    const E = expm([[0, 1], [-1, 0]]);
    near(E[0][0], Math.cos(1), 1e-14); near(E[0][1], Math.sin(1), 1e-14);
    const r = poly.roots([1, -6, 11, -6]).map((z) => z[0]).sort((a, b) => a - b);
    check(worst(r, [1, 2, 3]) < 1e-10, 'roots');
});
test('expressions: derivatives by hand', () => {
    const d = diff(parse('x^2*sin(a*x)'), 'x');
    near(evaluate(d, { x: 0.7, a: 2 }), 1.4 * Math.sin(1.4) + 0.49 * 2 * Math.cos(1.4), 1e-13, text(d));
    throws(() => parse('2*(x + '), /at its end/);
});
test('newton, and the equation that will not hold', () => {
    const r = newton((x, f) => { f[0] = x[0] ** 2 + x[1] ** 2 - 4; f[1] = Math.exp(x[0]) + x[1] - 1; }, [1, -1.7]);
    near(r.x[0] ** 2 + r.x[1] ** 2, 4, 1e-9);
    throws(() => newton((x, f) => { f[0] = x[0] ** 2 + 1; }, [1], { names: ['depth'], equations: ['depth^2 = -1'] }), /depth/);
});

test('ode: an oscillator to its tolerance, by both methods', () => {
    for (const method of ['rk', 'bdf']) {
        const s = ode((t, y, dy) => { dy[0] = y[1]; dy[1] = -y[0]; }, [0, 10], [1, 0], { method, rtol: 1e-8, atol: 1e-10, check: true, invariants: { energy: (t, y) => y[0] ** 2 + y[1] ** 2 } });
        near(s.end[0], Math.cos(10), 1e-5, method); near(s.at(3.3)[0], Math.cos(3.3), 1e-5, `${method} between steps`);
        check(s.trust.checked.error < 1e-5 && s.trust.drift.energy.relative < 1e-5, method);
    }
});
test('ode: Robertson, stiff', () => {
    const s = ode((t, y, d) => { d[0] = -0.04 * y[0] + 1e4 * y[1] * y[2]; d[2] = 3e7 * y[1] ** 2; d[1] = -d[0] - d[2]; }, [0, 40], [1, 0, 0], { atol: [1e-8, 1e-12, 1e-8] });
    near(s.end[0], 0.7158271, 1e-4); near(s.end[1], 9.1855e-6, 1e-8); check(s.stats.steps < 2000 && /bdf/.test(s.trust.method), `${s.stats.steps} ${s.trust.method}`);
});
test('ode: heat on a plate of 3600 places, stiff, with factors used again', () => {
    // The start is an eigenvector of the grid, so each place only dies away, at a rate known.
    const k = 60, h = 1 / (k + 1), L = grid(k), A = new Sparse(L.m, L.n, L.p, L.i, L.x.map((v) => -v / (h * h))), rate = (4 - 4 * Math.cos(Math.PI * h)) / (h * h);
    const y0 = Float64Array.from({ length: k * k }, (_, q) => Math.sin(Math.PI * h * (Math.floor(q / k) + 1)) * Math.sin(Math.PI * h * ((q % k) + 1)));
    const f = (t, y, d) => { A.mul(y, d); };
    for (const given of [{ pattern: A }, { jacobian: A }]) {
        const s = ode(f, [0, 0.2], y0, { method: 'bdf', rtol: 1e-7, save: [0.05, 0.1], ...given }), mid = 30 * k + 30, what = `${Object.keys(given)[0]}: ${JSON.stringify(s.stats)}`;
        for (const t of [0.05, 0.1, 0.2]) near(s.at(t)[mid] / (y0[mid] * Math.exp(-rate * t)), 1, 2e-4, `${what} at ${t}`);
        check(s.y.length === 4 && s.stats.factorizations < 0.7 * s.stats.steps, what);
        throws(() => s.at(0.07), /not among the times/);
    }
});
test('ode: with a mass matrix, whole and as a diagonal', () => {
    const n = 2500, h = 1 / (n + 1), e = [], m = [];
    for (let i = 0; i < n; i++) for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < n) { e.push([i, j, (i === j ? -2 : 1) / h]); m.push([i, j, (i === j ? 4 : 1) * h / 6]); }
    const K = Sparse.from(n, n, e), M = Sparse.from(n, n, m), y0 = Float64Array.from({ length: n }, (_, i) => Math.sin(Math.PI * h * (i + 1)));
    const c = Math.cos(Math.PI * h), rate = (6 * (2 - 2 * c)) / (h * h * (4 + 2 * c)), s = ode((t, y, d) => { K.mul(y, d); }, [0, 0.1], y0, { mass: M, jacobian: K, rtol: 1e-7 });
    near(s.end[1250] / (y0[1250] * Math.exp(-0.1 * rate)), 1, 2e-4, JSON.stringify(s.stats)); check(s.trust.method === 'bdf', s.trust.method);
    near(ode((t, y, d) => { d[0] = -y[0]; d[1] = 6 * y[0]; }, [0, 1], [1, 0], { mass: [2, 3], pattern: 'find', rtol: 1e-8 }).end[1], 4 * (1 - Math.exp(-0.5)), 1e-5);
    throws(() => ode((t, y, d) => { d[0] = 1; d[1] = y[0]; }, [0, 1], [0, 0], { mass: [1, 0] }), /mass matrix is singular/);
});
test('dae: the pattern found, for a chain with a sum at its end', () => {
    // y0' = -y0, y1' = y0 - y1, and y2 is their sum: exp(-t) (2 + t) from 1, 1.
    const s = dae((t, y, yp, r) => { r[0] = yp[0] + y[0]; r[1] = yp[1] - y[0] + y[1]; r[2] = y[2] - y[0] - y[1]; }, [0, 2], [1, 1, 0], { rtol: 1e-8, pattern: 'find' });
    near(s.end[2], 4 * Math.exp(-2), 1e-5); near(s.y[0][2], 2, 1e-9, 'the start');
});
test('ode: an event at its time', () => {
    const s = ode((t, y, d) => { d[0] = y[1]; d[1] = -9.81; }, [0, 2], [1, 0], { events: [{ name: 'floor', when: (t, y) => y[0], direction: -1, act: () => true }] });
    near(s.events[0].t, Math.sqrt(2 / 9.81), 1e-8); near(s.end[1], -Math.sqrt(2 * 9.81), 1e-7);
});
test('dae: index one, from an inconsistent start', () => {
    const s = dae((t, y, yp, r) => { r[0] = yp[0] + y[0] - y[1]; r[1] = y[1] - Math.sin(t); }, [0, 5], [0, 7], { rtol: 1e-7 });
    near(s.end[0], (Math.sin(5) - Math.cos(5) + Math.exp(-5)) / 2, 1e-5); near(s.end[1], Math.sin(5), 1e-6);
});

test('linear programs: answer, prices, whole numbers', () => {
    const p = { maximize: { chairs: 45, tables: 80 }, subject: { wood: [{ chairs: 5, tables: 20 }, '<=', 400], labour: [{ chairs: 10, tables: 15 }, '<=', 450] } }, r = linear(p);
    near(r.value, 2200, 1e-8); near(r.x.chairs, 24, 1e-9); near(r.rows.wood.price, 1, 1e-9); near(r.rows.labour.price, 4, 1e-9);
    const q = linear({ maximize: { x: 5, y: 4 }, subject: { a: [{ x: 6, y: 4 }, '<=', 24], b: [{ x: 1, y: 2 }, '<=', 6] }, integer: ['x', 'y'] });
    near(q.value, 20, 1e-9);
    throws(() => linear({ minimize: { x: 1 }, subject: { floor: [{ x: 1 }, '>=', 3], roof: [{ x: 1 }, '<=', 2] } }), /floor|roof/);
});
test('a quadratic program', () => {
    const r = quadratic({ H: [[2, 0], [0, 2]], g: [-2, -5], G: [[1, 2]], h: [3] });
    near(r.x[0], 0.4, 1e-8); near(r.x[1], 1.3, 1e-8); near(r.z[0], 1.2, 1e-7);
});
test('a nonlinear program', () => {
    const r = minimize((x) => x[0] ** 2 + x[1], [0.5, 0.5], { below: [{ name: 'on the disc', f: (x) => x[0] ** 2 + x[1] ** 2 - 1 }] });
    near(r.value, -1, 1e-6); near(r.multipliers['on the disc'], 0.5, 1e-4); check(r.trust.converged, r.trust.why);
});
test('a fit, and what the data cannot tell', () => {
    const data = Array.from({ length: 20 }, (_, i) => [i / 5, 3 * Math.exp((-0.7 * i) / 5)]);
    const r = leastSquares((p, o) => data.forEach(([x, y], i) => { o[i] = p[0] * Math.exp(-p[1] * x) - y; }), [1, 1], { count: 20, names: ['a', 'k'] });
    near(r.x[0], 3, 1e-7); near(r.x[1], 0.7, 1e-7);
    const u = leastSquares((p, o) => data.forEach(([x, y], i) => { o[i] = p[0] * p[1] * Math.exp(-0.7 * x) - y; }), [1, 1], { count: 20, names: ['a', 'b'] });
    check(u.trust.undetermined.length === 2, 'a and b only by their product');
});

test('margins, step and root locus', () => {
    const G = tf([1], [1, 3, 2, 0]), m = G.margins();
    near(m.gain, 6, 1e-6); near(m.gainAt, Math.SQRT2, 1e-6); check(m.stable && !G.times(7).margins().stable, 'stable to 6');
    const c = rootLocus(G).crossings.find((x) => x.to === 'unstable');
    near(c.gain, 6, 1e-6); near(c.frequency, Math.SQRT2, 1e-6);
    const s = tf([1], [1, 1, 1]).step(30, 6000).info;
    near(s.overshoot, Math.exp(-Math.PI / Math.sqrt(3)), 1e-5); near(s.final, 1, 1e-12); near(s.peakAt, (2 * Math.PI) / Math.sqrt(3), 0.01);
});
test('LQR and Kalman on the double integrator', () => {
    const A = [[0, 1], [0, 0]], r = lqr(A, [0, 1], [1, 1], 1);
    near(r.K[0][0], 1, 1e-10); near(r.K[0][1], Math.sqrt(3), 1e-10); check(r.trust.residual < 1e-12, 'residual');
    near(lqr(A, [0, 1], 1, 1).K[0][1], Math.sqrt(3), 1e-10, 'a number for each');
    const k = kalman(A, [1, 0], [0, 1], 1);
    near(k.L[0][0], Math.SQRT2, 1e-9); near(k.L[1][0], 1, 1e-9);
    throws(() => lqr([[1, 0], [0, -1]], [0, 1], [1, 1], 1), /input does not move it/);
});
test('sampling, and a filter that settles where the steady gain says', () => {
    near(tf([1], [1, 1]).c2d(0.1).poles[0][0], Math.exp(-0.1), 1e-12);
    const S = ss([[0, 1], [0, 0]], [0, 1], [1, 0]).c2d(0.1), W = [[1e-4, 0], [0, 1e-2]], f = new KalmanFilter({ A: S.A, C: [1, 0], W, V: 0.04 }), d = kalman(S.A, [1, 0], W, 0.04, { dt: 0.1 });
    for (let k = 0; k < 500; k++) { f.predict(); f.update(0); }
    f.predict();
    near(f.P[0][0], d.P[0][0], 1e-9);
});
done('numbers');
