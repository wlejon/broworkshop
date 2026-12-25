// lib/signal/state.js — control by the state: gains from poles or from weights
// (lqr of lib/model), an integral that leaves no error, observers, and model
// predictive control that keeps its limits. Each controller has
// step(reference, measured), so loop.js's simulate and a machine run it alike.
//
//   const c = new StateController({ plant: ss(A, B, C), dt: 0.02, Q: [10, 1, 100, 1], R: 1, W: 1e-3, V: 1e-4 });
//   const m = new Predictive({ plant: G, dt: 0.1, horizon: 30, moves: 5, output: 1, move: 0.1, low: 0, high: 5 });

import { kalman, lqr, ss, unreachable } from '/lib/model/control.js';
import { quadratic } from '/lib/model/num/nlp.js';
import { add, blocks, C as Z, column, copy, eigenvalues, eye, mul, mulVec, poly, row, scale, solveDense, transpose, zeros } from '/lib/model/num/dense.js';
import { fail, only, say } from './common.js';

/**
 * The K of u = -K x that puts the poles of A - B K where `poles` says (numbers or [re, im]
 * with their conjugates), for one input, by Ackermann's formula: for a handful of states.
 */
export function place(A, B, poles) {
    const a = copy(A), b = column(B), n = a.length;
    if (b[0].length !== 1) fail('input', 'place: one input; for several take lqr');
    if (poles.length !== n) fail('input', `place: ${poles.length} poles for ${n} states`);
    const lost = unreachable(a, b);
    if (lost.length) fail('structure', `place: the input does not move the mode ${lost.map((p) => say(p[0])).join(', ')}`);
    let v = b;
    const cols = [];
    for (let k = 0; k < n; k++) { cols.push(v.map((r) => r[0])); v = mul(a, v); }
    // phi(A), its powers by Horner.
    let P = zeros(n);
    for (const c of poly.fromRoots(poles)) P = add(mul(P, a), eye(n, c));
    const last = solveDense(cols, Float64Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : 0)), 'place: the controllability matrix'), K = mul([Float64Array.from(last)], P);
    const got = eigenvalues(add(a, mul(b, K), -1)), want = poles.map((p) => (typeof p === 'number' ? [p, 0] : p));
    return { K, poles: got, trust: { off: Math.max(...want.map((p) => Math.min(...got.map((q) => Z.abs(Z.sub(p, q)))))) } };
}
/** The observer's gain L of A - L C by the same: the plant's own mirror. */
export function placeObserver(A, C, poles) { const r = place(transpose(copy(A)), transpose(row(C)), poles); return { L: transpose(r.K), poles: r.poles, trust: r.trust }; }

const sampled = (plant, dt) => { const S = plant.ss; if (S.dt) { if (dt && Math.abs(S.dt - dt) > 1e-9 * dt) fail('input', `the plant is sampled at ${S.dt} s, not ${dt}`); return S; } if (!(dt > 0)) fail('input', 'dt (seconds between steps) is needed'); return S.c2d(dt); };
// A weight as a matrix: a number stands for that much of each, a list for the diagonal.
const square = (v, n) => (typeof v === 'number' ? eye(n, v) : typeof v[0] === 'number' ? zeros(n).map((r, i) => { r[i] = v[i]; return r; }) : copy(v));

/**
 * The best estimate of the state from what is measured, steady: `update(y)` with a
 * sample, then `predict(u)` with what was put in. From a sampled system and the
 * covariances W of what disturbs its states and V of the measurements, or a gain L.
 */
export class Observer {
    constructor(system, { W = 1, V = 1, L = null, x = null } = {}) {
        this.S = system; this.n = system.A.length;
        this.L = L ? column(L) : kalman(system.A, system.C, W, V, { dt: system.dt }).L;
        this.x = x ? Float64Array.from(x) : new Float64Array(this.n);
        this.error = new Float64Array(system.C.length);
    }
    update(y, u = null) {
        const seen = typeof y === 'number' ? [y] : y, want = mulVec(this.S.C, this.x), d = u === null ? null : mulVec(this.S.D, u);
        for (let i = 0; i < want.length; i++) this.error[i] = seen[i] - want[i] - (d ? d[i] : 0);
        const more = mulVec(this.L, this.error);
        for (let i = 0; i < this.n; i++) this.x[i] += more[i];
        return this.x;
    }
    predict(u) { const a = mulVec(this.S.A, this.x), b = mulVec(this.S.B, typeof u === 'number' ? [u] : u); for (let i = 0; i < this.n; i++) this.x[i] = a[i] + b[i]; return this.x; }
}

/**
 * Feedback of the estimated state with the gain that costs least by Q (of the
 * states) and R (of the inputs), limits and, with `integral` (a weight, or one for each), as
 * many integrals of output `track` as leave no lasting error. `Q`, `R`, `W`, `V` are numbers, diagonals or matrices.
 * Without `integral` the reference is met by the plant's own gain at rest. `K` may be given instead of Q and R.
 */
export class StateController {
    constructor(options) {
        only('StateController', options, ['plant', 'dt', 'Q', 'R', 'W', 'V', 'K', 'integral', 'track', 'low', 'high', 'x', 'measured']);
        const { plant, dt, Q = 1, R = 1, W = 1e-3, V = 1e-3, integral = null, track = [0], low = -Infinity, high = Infinity, x = null, measured = 'outputs' } = options, S = sampled(plant, dt), n = S.A.length, m = S.B[0].length, q = track.length;
        this.S = S; this.dt = S.dt; this.low = low; this.high = high; this.track = track; this.m = m;
        const Ct = track.map((i) => S.C[i]);
        let K;
        if (options.K) K = row(options.K);
        else if (integral === null) K = lqr(S.A, S.B, square(Q, n), square(R, m), { dt: S.dt }).K;
        else {
            // The integral's sum is one more state for each output that is tracked.
            const A = blocks([[S.A, zeros(n, q)], [scale(Ct, -S.dt), eye(q)]]), B = [...copy(S.B), ...zeros(q, m)], QQ = blocks([[square(Q, n), zeros(n, q)], [zeros(q, n), square(integral, q)]]);
            K = lqr(A, B, QQ, square(R, m), { dt: S.dt }).K;
        }
        this.K = K.map((r) => r.slice(0, n)); this.Ki = K[0].length > n ? K.map((r) => r.slice(n)) : null;
        this.sum = new Float64Array(q);
        /** 'states' when what is measured is the state itself, and there is nothing to estimate. */
        this.observer = measured === 'states' ? null : new Observer(S, { W, V, x });
        // The state and the input at which the outputs rest at 1, one column for each.
        this.rest = null;
        if (m === q) try { const M = blocks([[add(S.A, eye(n), -1), S.B], [Ct, zeros(q, m)]]), N = solveDense(M, [...zeros(n, q), ...eye(q)]); this.rest = { x: N.slice(0, n), u: N.slice(n) }; } catch (e) { if (e.kind !== 'singular') throw e; }
        if (!this.Ki && !this.rest) fail('structure', 'StateController: the outputs tracked cannot be held anywhere by these inputs (give as many of the one as of the other)');
        this.closed = eigenvalues(add(S.A, mul(S.B, this.K), -1));
    }
    step(reference, measured) {
        const r = typeof reference === 'number' ? new Float64Array(this.track.length).fill(reference) : reference, y = typeof measured === 'number' ? [measured] : measured, x = this.observer ? this.observer.update(y) : Float64Array.from(y), u = new Float64Array(this.m), at = this.rest ? mulVec(this.rest.x, r) : new Float64Array(x.length), up = this.rest ? mulVec(this.rest.u, r) : u;
        // What is summed is the error as measured: the estimate is off by what a push it does not know of makes.
        const err = this.track.map((i, k) => r[k] - (this.observer ? y[i] : x.reduce((s, v, j) => s + v * this.S.C[i][j], 0)));
        for (let i = 0; i < this.m; i++) { u[i] = up[i]; for (let j = 0; j < x.length; j++) u[i] -= this.K[i][j] * (x[j] - at[j]); if (this.Ki) for (let k = 0; k < this.sum.length; k++) u[i] -= this.Ki[i][k] * this.sum[k]; }
        const held = u.some((v) => v > this.high || v < this.low), out = u.map((v) => Math.min(this.high, Math.max(this.low, v)));
        // At a limit the sums wait, unless they would lead back from it.
        if (this.Ki) for (let k = 0; k < this.sum.length; k++) { const d = err[k] * this.dt, worse = held && this.Ki.some((row2, i) => (u[i] > this.high && -row2[k] * d > 0) || (u[i] < this.low && -row2[k] * d < 0)); if (!worse) this.sum[k] += d; }
        if (this.observer) this.observer.predict(out);
        return this.m === 1 ? out[0] : out;
    }
}

/**
 * Model predictive control: at every step the moves of the inputs that bring the outputs
 * nearest to their references over `horizon` steps, within the limits, by a quadratic
 * program; the first is made. Weights: `output` (of the squared errors, one or each), `move` (of the
 * squared changes of input). Limits: `low`, `high` and `rate` (a second) of the inputs, always kept; `least` and
 * `most` of the outputs, given way to at a price when they cannot be. A disturbance at the inputs
 * is estimated, so that no lasting error is left. For systems of some ten states and a horizon to a hundred.
 */
export class Predictive {
    constructor(options) {
        only('Predictive', options, ['plant', 'dt', 'horizon', 'moves', 'output', 'move', 'low', 'high', 'rate', 'least', 'most', 'W', 'V', 'x', 'u']);
        const { plant, dt, horizon: N = 20, moves: M = Math.min(5, N), output = 1, move = 0.1, low = -Infinity, high = Infinity, rate = Infinity, least = -Infinity, most = Infinity, W = 1e-2, V = 1e-3, x = null, u = 0 } = options, S = sampled(plant, dt), n = S.A.length, m = S.B[0].length, p = S.C.length, each = (v, k) => (typeof v === 'number' ? new Float64Array(k).fill(v) : Float64Array.from(v));
        if (!(N >= 1 && M >= 1 && M <= N)) fail('input', `Predictive: ${M} moves in a horizon of ${N}`);
        if (S.D.some((r) => r.some((v) => v !== 0))) fail('input', 'Predictive: the plant passes its input straight to its output; give it one sample of delay');
        Object.assign(this, { S, dt: S.dt, N, M, n, m, p, low: each(low, m), high: each(high, m), rate: each(rate, m), least: each(least, p), most: each(most, p), Q: each(output, p), R: each(move, m) });
        // The plant with a constant push at its inputs, which the observer finds.
        const A = blocks([[S.A, S.B], [zeros(m, n), eye(m)]]), B = [...copy(S.B), ...zeros(m)], C = S.C.map((r) => Float64Array.from([...r, ...new Array(m).fill(0)])), w = zeros(n + m);
        for (let i = 0; i < n + m; i++) w[i][i] = i < n ? W * 1e-2 : W;
        try { this.observer = new Observer({ A, B, C, D: S.D, dt: S.dt }, { W: w, V, x: x ? [...x, ...new Array(m).fill(0)] : null }); } catch (e) { if (e.kind !== 'structure') throw e; fail('structure', `Predictive: the measurements do not tell the state and a push at the inputs apart (${e.message})`); }
        // Answers of the outputs, k steps on, to the state now and to a step of each input.
        const free = [], steps = [];
        let P = C, G = zeros(p, m);
        for (let k = 1; k <= N; k++) { G = add(G, mul(P, B)); P = mul(P, A); free.push(P); steps.push(copy(G)); }
        this.free = free; this.steps = steps;
        const T = zeros(N * p, M * m);
        for (let k = 0; k < N; k++) for (let j = 0; j < M && j <= k; j++) for (let a = 0; a < p; a++) for (let b = 0; b < m; b++) T[k * p + a][j * m + b] = steps[k - j][a][b];
        const TQ = transpose(T).map((r) => r.map((v, i) => v * this.Q[i % p])), H = scale(mul(TQ, T), 2);
        for (let i = 0; i < M * m; i++) H[i][i] += 2 * this.R[i % m] + 1e-12;
        this.T = T; this.TQ = TQ; this.H = H; this.back = solveDense(H, eye(M * m), 'Predictive: its weights');
        // Limits on the moves: the same rows every step, only their right sides change.
        const rows = [], right = [], unit = (f) => { const r = new Float64Array(M * m); f(r); return r; };
        for (let j = 0; j < M; j++) for (let b = 0; b < m; b++) {
            const sums = (s) => unit((r) => { for (let i = 0; i <= j; i++) r[i * m + b] = s; });
            if (this.high[b] < Infinity) { rows.push(sums(1)); right.push(() => this.high[b] - this.u[b]); }
            if (this.low[b] > -Infinity) { rows.push(sums(-1)); right.push(() => this.u[b] - this.low[b]); }
            if (this.rate[b] < Infinity) for (const s of [1, -1]) { rows.push(unit((r) => { r[j * m + b] = s; })); right.push(() => this.rate[b] * S.dt); }
        }
        this.hard = rows; this.right = right;
        this.soft = [];
        for (let k = 0; k < N; k++) for (let a = 0; a < p; a++) { if (this.most[a] < Infinity) this.soft.push([k * p + a, 1, this.most[a]]); if (this.least[a] > -Infinity) this.soft.push([k * p + a, -1, this.least[a]]); }
        this.u = each(u, m); this.last = null;
    }
    /** The input for this step. `reference` is a number, one for each output, or a function (k, output) of the steps ahead. */
    step(reference, measured) {
        const { N, M, m, p, T, TQ, H, back, hard, soft } = this, x = this.observer.update(measured), base = new Float64Array(N * p), g = new Float64Array(M * m), ref = typeof reference === 'function' ? reference : typeof reference === 'number' ? () => reference : (_, a) => reference[a];
        for (let k = 0; k < N; k++) { const y = mulVec(this.free[k], x), s = mulVec(this.steps[k], this.u); for (let a = 0; a < p; a++) base[k * p + a] = y[a] + s[a]; }
        for (let i = 0; i < M * m; i++) { let s = 0; for (let q = 0; q < N * p; q++) s += TQ[i][q] * (base[q] - ref(Math.floor(q / p) + 1, q % p)); g[i] = 2 * s; }
        // Without limits in the way the answer is at hand.
        let d = mulVec(back, g).map((v) => -v);
        const h = this.right.map((f) => f()), size = 1e-9 * (1 + Math.max(0, ...h.filter(Number.isFinite).map(Math.abs))), over = hard.some((r, i) => r.reduce((s, v, j) => s + v * d[j], 0) > h[i] + size), out = soft.some(([q, s, limit]) => s * (base[q] + T[q].reduce((t, v, j) => t + v * d[j], 0) - limit) > 1e-9);
        let limited = null;
        if (over || out) {
            // One slack for all the outputs' limits, dear enough to be used only when it must be.
            const extra = soft.length ? 1 : 0, dim = M * m + extra, wide = (r, e = 0) => { const w = new Float64Array(dim); w.set(r); if (extra) w[dim - 1] = e; return w; }, HH = zeros(dim), price = 1e3 * (1 + Math.max(...H.map((r, i) => r[i])));
            H.forEach((r, i) => HH[i].set(r));
            const gg = new Float64Array(dim); gg.set(g);
            const G = hard.map((r) => wide(r)), hh = h.map((v) => Math.max(v, 0));
            if (extra) { HH[dim - 1][dim - 1] = price; gg[dim - 1] = price; for (const [q, s, limit] of soft) { G.push(wide(T[q].map((v) => s * v), -1)); hh.push(s * (limit - base[q])); } G.push(wide(new Float64Array(M * m), -1)); hh.push(0); }
            const a = quadratic({ H: HH, g: gg, G, h: hh }, { tol: 1e-7 });
            d = a.x; limited = { slack: extra ? Math.max(0, a.x[dim - 1]) : 0, iterations: a.trust.iterations };
        }
        for (let b = 0; b < m; b++) { const by = Math.min(this.rate[b] * this.dt, Math.max(-this.rate[b] * this.dt, d[b])); this.u[b] = Math.min(this.high[b], Math.max(this.low[b], this.u[b] + by)); }
        /** Of the last step: the outputs expected over the horizon, the push found at the inputs, and whether limits were met. */
        this.last = { limited, push: Array.from(x.slice(this.n)), expected: Float64Array.from(base, (v, q) => { let s = v; for (let j = 0; j < M * m; j++) s += T[q][j] * d[j]; return s; }) };
        this.observer.predict(this.u);
        return m === 1 ? this.u[0] : Array.from(this.u);
    }
    /** The poles of the loop while no limit is met, plant and observer together. */
    get poles() {
        const { n, m, p, N, S } = this, F = zeros(m, n + m), E = zeros(m);
        // The first move as a gain on the state and on the input held before.
        const first = this.back.slice(0, m), K = scale(mul(first, this.TQ), -2), X = zeros(N * p, n + m), U = zeros(N * p, m);
        for (let k = 0; k < N; k++) for (let a = 0; a < p; a++) { X[k * p + a].set(this.free[k][a]); U[k * p + a].set(this.steps[k][a]); }
        const Kx = mul(K, X), Ku = mul(K, U);
        for (let i = 0; i < m; i++) { F[i].set(Kx[i]); for (let j = 0; j < m; j++) E[i][j] = Ku[i][j] + (i === j ? 1 : 0); }
        // States: the plant's, the observer's prediction, the input before.
        const O = this.observer, L = O.L, q = n + m, I = eye(q), LC = mul(L, O.S.C), keep = add(I, LC, -1), LCx = mul(L, S.C), uX = mul(F, LCx), uO = mul(F, keep);
        const big = blocks([[add(S.A, mul(S.B, uX)), mul(S.B, uO), mul(S.B, E)], [add(mul(O.S.A, LCx), mul(O.S.B, uX)), add(mul(O.S.A, keep), mul(O.S.B, uO)), mul(O.S.B, E)], [uX, uO, E]]);
        return eigenvalues(big);
    }
}
/** The plant of an observer or controller as a system: `ss` from matrices. */
export const system = (A, B, C, D, dt = 0) => ss(A, B, C, D, { dt });
