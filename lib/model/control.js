// lib/model/control.js — linear systems and what is done to them: transfer
// functions and state space, joined in series, parallel and feedback; time and
// frequency responses, margins, root loci; LQR, Kalman, and sampling.
//
//   const G = tf([1], [1, 3, 2, 0]), L = G.times(5);
//   L.margins();                          // { gain, gainAt, phase, phaseAt, stable }
//   L.feedback().step(10).info;           // { rise, settle, overshoot, final }
//   rootLocus(G); lqr(A, B, Q, R).K;
//   ss(plant.linearize({ inputs: ['motor.V'], outputs: ['load.w'] }));
//
// `dt` on a system makes it sampled: its s is then z.

import { fail, only, show } from "./errors.js";
import { add, blocks, C, column, copy, eigenSymmetric, eigenvalues, eye, inverse, lstsqDense, matrix, mul, mulVec, normF, part, poly, row, scale, solveDense, symmetrize, transpose, zeros, expm } from "./num/dense.js";

/** A transfer function from its coefficients, highest power first. */
export const tf = (num, den = [1], options = {}) => new System({ num: poly.trim([num].flat()), den: poly.trim([den].flat()), ...options });
/** A transfer function from zeros, poles ([re, im] or real) and gain. */
export const zpk = (z, p, k = 1, options = {}) => tf(poly.fromRoots(z, k), poly.fromRoots(p), options);
/** State space: dx = A x + B u, y = C x + D u, from matrices or from { A, B, C, D }. A flat B is a column, a flat C a row. */
export function ss(A, B, Cm, D, options = {}) {
    if (A && A.A) return ss(A.A, A.B, A.C, A.D, { ...B, inputs: A.inputs, outputs: A.outputs, states: A.states });
    const a = copy(A), b = column(B), c = row(Cm), d = D === undefined || D === 0 ? zeros(c.length, b[0].length) : typeof D === 'number' ? [Float64Array.of(D)] : copy(D);
    if (a.some((r) => r.length !== a.length) || b.length !== a.length || c[0].length !== a.length || d.length !== c.length || d[0].length !== b[0].length) fail('input', `ss: A ${a.length} by ${a[0] && a[0].length}, B ${b.length} by ${b[0].length}, C ${c.length} by ${c[0].length} and D ${d.length} by ${d[0].length} do not fit`);
    return new System({ A: a, B: b, C: c, D: d, ...options });
}
/** Proportional, integral and derivative, the derivative filtered at n rad/s. */
export const pid = (kp, ki = 0, kd = 0, n = 100) => { let g = tf([kp], [1]); if (ki) g = g.plus(tf([ki], [1, 0])); if (kd) g = g.plus(tf([kd * n, 0], [1, n])); return g; };

export class System {
    constructor(o) {
        only('system', o, ['num', 'den', 'A', 'B', 'C', 'D', 'dt', 'inputs', 'outputs', 'states']);
        Object.assign(this, o);
        this.dt = o.dt || 0;
        if (o.den) { if (o.den.every((v) => v === 0)) fail('input', 'tf: the denominator is zero'); const k = o.den[0]; this.num = o.num.map((v) => v / k); this.den = o.den.map((v) => v / k); }
    }

    get siso() { return !!this.den || (this.B[0].length === 1 && this.C.length === 1); }
    alone(what) { if (!this.siso) fail('input', `${what} takes one input and one output; pick them with channel(output, input)`); return this; }
    channel(output = 0, input = 0) { const o = typeof output === 'string' ? this.outputs.indexOf(output) : output, i = typeof input === 'string' ? this.inputs.indexOf(input) : input; if (o < 0 || i < 0) fail('input', `channel: no ${o < 0 ? output : input}`); return this.den ? this : new System({ A: this.A, B: this.B.map((r) => Float64Array.of(r[i])), C: [this.C[o]], D: [Float64Array.of(this.D[o][i])], dt: this.dt }); }

    /** As a ratio of polynomials. */
    get tf() {
        if (this.den) return this;
        this.alone('a transfer function');
        const den = poly.fromRoots(eigenvalues(this.A)), d = this.D[0][0], shifted = poly.fromRoots(eigenvalues(add(this.A, mul(this.B, this.C), -1)));
        const num = shifted.map((v, i) => v + (d - 1) * den[i]), size = Math.max(...den.map(Math.abs), ...shifted.map(Math.abs));
        // What is rounding at the front would otherwise be zeros far away.
        let k = 0;
        while (k < num.length - 1 && Math.abs(num[k]) < 1e-12 * size) k++;
        return new System({ num: num.slice(k), den, dt: this.dt });
    }

    /** As state space (the controller form of a transfer function). */
    get ss() {
        if (this.A) return this;
        const n = this.den.length - 1;
        if (this.num.length > n + 1) fail('input', `a transfer function with ${this.num.length - 1} zeros and ${n} poles has no states: it differentiates its input`);
        const b = [...new Array(n + 1 - this.num.length).fill(0), ...this.num], d = b[0], A = zeros(n), B = zeros(n, 1), Cm = zeros(1, n);
        for (let j = 0; j < n; j++) { A[0][j] = -this.den[j + 1]; Cm[0][j] = b[j + 1] - d * this.den[j + 1]; if (j) A[j][j - 1] = 1; }
        if (n) B[0][0] = 1;
        return new System({ A, B, C: Cm, D: [Float64Array.of(d)], dt: this.dt });
    }

    // --- joining ---
    same(o) { const g = typeof o === 'number' ? tf([o], [1], { dt: this.dt }) : o; if (g.dt !== this.dt) fail('input', `systems sampled at ${this.dt} and ${g.dt} cannot be joined; c2d one of them`); return g; }
    times(o) { const a = this.tf, b = this.same(o).tf; return tf(poly.mul(a.num, b.num), poly.mul(a.den, b.den), { dt: this.dt }); }
    plus(o) { const a = this.tf, b = this.same(o).tf; return tf(poly.add(poly.mul(a.num, b.den), poly.mul(b.num, a.den)), poly.mul(a.den, b.den), { dt: this.dt }); }
    /** The loop closed through `h` (1), with the sign of the feedback. */
    feedback(h = 1, sign = -1) { const a = this.tf, b = this.same(h).tf; return tf(poly.mul(a.num, b.den), poly.add(poly.mul(a.den, b.den), poly.mul(a.num, b.num), -sign), { dt: this.dt }); }

    // --- what it is ---
    get poles() { return this.den ? poly.roots(this.den) : eigenvalues(this.A); }
    get zeros() { return poly.roots(this.tf.num); }
    get stable() { return this.poles.every((p) => (this.dt ? C.abs(p) < 1 : p[0] < 0)); }
    get dcGain() { const g = this.at(this.dt ? [1, 0] : [0, 0]); return g[0]; }
    /** Each pole's natural frequency and damping. */
    get damping() { return this.poles.map((p) => { const s = this.dt ? [Math.log(C.abs(p)) / this.dt, C.arg(p) / this.dt] : p, w = C.abs(s); return { pole: p, frequency: w, damping: w ? -s[0] / w : 1 }; }); }

    /** The transfer at a complex s (or z). */
    at(s) {
        if (this.den) return C.div(poly.at(this.num, s), poly.at(this.den, s));
        this.alone('at()');
        // (sI - A) x = B in real arithmetic of twice the size.
        const n = this.A.length, M = zeros(2 * n), b = new Float64Array(2 * n);
        for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] = M[n + i][n + j] = -this.A[i][j]; M[i][i] += s[0]; M[n + i][n + i] += s[0]; M[i][n + i] = -s[1]; M[n + i][i] = s[1]; b[i] = this.B[i][0]; }
        const x = solveDense(M, b, 'sI - A at a pole'), out = [this.D[0][0], 0];
        for (let j = 0; j < n; j++) { out[0] += this.C[0][j] * x[j]; out[1] += this.C[0][j] * x[n + j]; }
        return out;
    }
    /** The transfer at w rad/s. */
    freq(w) { return this.at(this.dt ? [Math.cos(w * this.dt), Math.sin(w * this.dt)] : [0, w]); }

    /** Gain in dB and phase in degrees, unwrapped, over frequencies in rad/s (about the poles and zeros unless told). */
    bode({ from, to, points = 300 } = {}) {
        const s = this.alone('bode').den ? this : this.tf, f = [...s.poles, ...s.zeros].map((r) => (this.dt ? Math.hypot(Math.log(C.abs(r) || 1e-9), C.arg(r)) / this.dt : C.abs(r))).filter((v) => v > 1e-9);
        const a = from || (f.length ? Math.min(...f) / 30 : 0.01), top = this.dt ? Math.PI / this.dt : Infinity, b = to || Math.min(top, f.length ? Math.max(...f) * 30 : 100), out = { w: new Float64Array(points), db: new Float64Array(points), phase: new Float64Array(points), re: new Float64Array(points), im: new Float64Array(points) };
        let last = null;
        for (let k = 0; k < points; k++) {
            const w = a * (b / a) ** (k / (points - 1)), g = s.freq(w);
            let p = (C.arg(g) * 180) / Math.PI;
            // The first is placed by counting what lies at the origin, the rest by going on from the one before.
            if (last === null) { if (!this.dt) { const at0 = (r) => r.filter((z) => C.abs(z) < 1e-9).length, k0 = (s.num[s.num.length - 1 - at0(s.zeros)] ?? 1) / (s.den[s.den.length - 1 - at0(s.poles)] ?? 1), low = 90 * (at0(s.zeros) - at0(s.poles)) - (k0 < 0 ? 180 : 0); p += 360 * Math.round((low - p) / 360); } } else p += 360 * Math.round((last - p) / 360);
            last = p;
            out.w[k] = w; out.db[k] = 20 * Math.log10(C.abs(g)); out.phase[k] = p; out.re[k] = g[0]; out.im[k] = g[1];
        }
        return out;
    }

    /**
     * How much gain and phase the closed loop (this, fed back) can bear before
     * it is unstable. `stable` is from the closed loop's own poles; the margins
     * are the smallest of all crossings.
     */
    margins() {
        const B = this.bode({ points: 2000 }), mid = (a, b, f) => { let u = f(a); for (let k = 0; k < 80; k++) { const m = Math.sqrt(a * b), v = f(m); if ((v > 0) === (u > 0)) { a = m; u = v; } else b = m; } return Math.sqrt(a * b); };
        const s = this.den ? this : this.tf, size = (w) => C.abs(s.freq(w)) - 1, im = (w) => s.freq(w)[1];
        let gain = Infinity, gainAt = null, phase = Infinity, phaseAt = null;
        for (let k = 1; k < B.w.length; k++) {
            if ((B.im[k] > 0) !== (B.im[k - 1] > 0) && (B.re[k] < 0 || B.re[k - 1] < 0)) { const w = mid(B.w[k - 1], B.w[k], im), g = s.freq(w); if (g[0] < 0 && Math.abs(g[1]) < 1e-3 * Math.abs(g[0])) { const m = -1 / g[0]; if (Math.abs(Math.log(m)) < Math.abs(Math.log(gain))) { gain = m; gainAt = w; } } }
            if ((B.db[k] > 0) !== (B.db[k - 1] > 0)) { const w = mid(B.w[k - 1], B.w[k], size), g = s.freq(w); let p = (C.arg(g) * 180) / Math.PI + 180; if (p > 180) p -= 360; if (Math.abs(p) < Math.abs(phase)) { phase = p; phaseAt = w; } }
        }
        // A sampled system's locus ends on the real axis, at half the sampling rate.
        if (this.dt) { const w = Math.PI / this.dt, m = -1 / s.freq(w)[0]; if (m > 0 && Math.abs(Math.log(m)) < Math.abs(Math.log(gain))) { gain = m; gainAt = w; } }
        return { gain, gainDb: 20 * Math.log10(gain), gainAt, phase, phaseAt, delay: phaseAt && phase > 0 ? (phase * Math.PI) / 180 / phaseAt : Infinity, stable: s.feedback().stable };
    }

    // --- through time ---
    /**
     * The answer to an input, exact for one that is straight between samples.
     * `u` is a function of time or a list; gives { t, y (one list per output), x }.
     */
    respond(u, { end, points = 500, x0 = null } = {}) {
        const S = this.ss, n = S.A.length, nu = S.B[0].length, dt = this.dt || end / (points - 1), N = this.dt ? Math.floor(end / dt + 1e-9) + 1 : points, t = Float64Array.from({ length: N }, (_, k) => k * dt);
        const input = (k) => { const v = typeof u === 'function' ? u(t[k]) : u[Math.min(k, u.length - 1)]; return typeof v === 'number' ? [v] : v; }, y = S.C.map(() => new Float64Array(N));
        let F, G0, G1;
        if (this.dt) { F = S.A; G0 = S.B; G1 = zeros(n, nu); } else {
            const E = expm(blocks([[scale(S.A, dt), scale(S.B, dt), zeros(n, nu)], [zeros(nu, n), zeros(nu), eye(nu)], [zeros(nu, n), zeros(nu), zeros(nu)]]));
            F = part(E, 0, n, 0, n); G1 = part(E, 0, n, n + nu, n + 2 * nu); G0 = add(part(E, 0, n, n, n + nu), G1, -1);
        }
        let x = x0 ? Float64Array.from(x0) : new Float64Array(n), v = input(0);
        for (let k = 0; k < N; k++) {
            const o = mulVec(S.C, x), d = mulVec(S.D, v);
            y.forEach((r, i) => { r[k] = o[i] + d[i]; });
            if (k + 1 === N) break;
            const w = input(k + 1), a = mulVec(F, x), b = mulVec(G0, v), c = mulVec(G1, w);
            for (let i = 0; i < n; i++) a[i] += b[i] + c[i];
            x = a; v = w;
        }
        return { t, y, x };
    }

    /** The answer to a step, with what is asked of one in `info`. `end` is ten of the slowest time constants unless given. */
    step(end = this.span(), points = 1000) {
        const r = this.alone('step').respond(() => 1, { end, points }), y = r.y[0], n = y.length, info = { final: this.stable ? this.dcGain : null, rise: null, settle: null, overshoot: null, peak: null, peakAt: null };
        if (this.stable && info.final !== 0) {
            const f = info.final, cross = (v) => { for (let k = 1; k < n; k++) if (y[k] / f >= v) return r.t[k - 1] + ((r.t[k] - r.t[k - 1]) * (v - y[k - 1] / f)) / ((y[k] - y[k - 1]) / f); return null; };
            const a = cross(0.1), b = cross(0.9);
            info.rise = a !== null && b !== null ? b - a : null;
            let k = n - 1;
            while (k >= 0 && Math.abs(y[k] / f - 1) <= 0.02) k--;
            info.settle = k < n - 1 ? r.t[k + 1] : null;
            const top = y.reduce((m, v, i) => (v / f > y[m] / f ? i : m), 0);
            info.peak = y[top]; info.peakAt = r.t[top]; info.overshoot = Math.max(0, y[top] / f - 1);
        }
        return { t: r.t, y, info };
    }
    impulse(end = this.span(), points = 1000) { const S = this.alone('impulse').ss; if (S.D[0][0] !== 0) fail('input', 'impulse: with as many zeros as poles the answer has an impulse of its own'); if (this.dt) { const r = this.respond((t) => (t === 0 ? 1 / this.dt : 0), { end }); return { t: r.t, y: r.y[0] }; } const r = S.respond(() => 0, { end, points, x0: S.B.map((b) => b[0]) }); return { t: r.t, y: r.y[0] }; }
    span() { const slow = Math.min(...this.poles.map((p) => Math.abs(this.dt ? Math.log(C.abs(p) || 1e-9) / this.dt : p[0])).filter((v) => v > 1e-9)); return Number.isFinite(slow) ? 10 / slow : 10; }

    /** Sampled every `dt`: 'zoh' holds the input between samples, 'tustin' maps by the trapezoidal rule. */
    c2d(dt, method = 'zoh') {
        const S = this.ss, n = S.A.length, m = S.B[0].length;
        if (this.dt) fail('input', 'c2d: it is sampled already');
        if (method === 'zoh') { const E = expm(blocks([[scale(S.A, dt), scale(S.B, dt)], [zeros(m, n), zeros(m)]])); return ss(part(E, 0, n, 0, n), part(E, 0, n, n, n + m), S.C, S.D, { dt }); }
        if (method !== 'tustin') fail('input', `c2d: no method "${method}"; there are zoh, tustin`);
        const M = inverse(add(eye(n), scale(S.A, dt / 2), -1), 'c2d'), Ad = mul(M, add(eye(n), scale(S.A, dt / 2))), Bd = scale(mul(M, S.B), dt), Cd = mul(S.C, M);
        return ss(Ad, Bd, Cd, add(S.D, scale(mul(S.C, M, S.B), dt / 2)), { dt });
    }
}

// --- root locus -----------------------------------------------------------------------------

/**
 * The closed loop's poles as the loop's gain goes from 0 to `most`: `branches`
 * follow each pole through `gains`. `crossings` are where one passes into or
 * out of instability, with the gain and the frequency there.
 */
export function rootLocus(G, { gains = null, most = null, points = 400 } = {}) {
    const g = G.alone('rootLocus').tf, n = g.den.length - 1, roots = (k) => poly.roots(poly.add(g.den, g.num.map((v) => v * k)));
    if (g.num.length > g.den.length) fail('input', 'rootLocus: more zeros than poles');
    const size = Math.max(...g.den.map(Math.abs)) / Math.max(...g.num.map(Math.abs)), top = most || 1000 * size, ks = gains || [0, ...Array.from({ length: points - 1 }, (_, i) => top * 1e-7 ** (1 - (i + 1) / (points - 1)))];
    const branches = Array.from({ length: n }, () => []), crossings = [], off = (p) => (g.dt ? C.abs(p) - 1 : p[0]);
    let last = roots(ks[0]);
    ks.forEach((k, q) => {
        const now = roots(k), put = new Array(n), free = new Set(now.keys());
        // Each branch takes the nearest root, the surest first.
        const pairs = [];
        last.forEach((p, i) => now.forEach((r, j) => pairs.push([C.abs(C.sub(p, r)), i, j])));
        pairs.sort((a, b) => a[0] - b[0]);
        for (const [, i, j] of pairs) if (put[i] === undefined && free.has(j)) { put[i] = now[j]; free.delete(j); }
        put.forEach((p, i) => {
            if (q && (off(p) > 0) !== (off(last[i]) > 0) && p[1] >= 0) {
                let a = ks[q - 1], b = k, near = last[i], at = p;
                const was = off(last[i]) > 0;
                for (let s = 0; s < 60; s++) { const m = (a + b) / 2, r = roots(m).reduce((x, y) => (C.abs(C.sub(y, near)) + C.abs(C.sub(y, at)) < C.abs(C.sub(x, near)) + C.abs(C.sub(x, at)) ? y : x)); if ((off(r) > 0) === was) { a = m; near = r; } else { b = m; at = r; } }
                crossings.push({ gain: b, pole: at, frequency: g.dt ? Math.abs(C.arg(at)) / g.dt : Math.abs(at[1]), to: was ? 'stable' : 'unstable' });
            }
            branches[i].push(p);
        });
        last = put;
    });
    const p = g.poles, z = g.zeros, d = p.length - z.length;
    return { gains: ks, branches, crossings, poles: p, zeros: z, asymptotes: d > 0 ? { centre: (p.reduce((s, r) => s + r[0], 0) - z.reduce((s, r) => s + r[0], 0)) / d, angles: Array.from({ length: d }, (_, i) => ((2 * i + 1) * 180) / d) } : null };
}

// --- optimal gains --------------------------------------------------------------------------------

/** Modes that B cannot move (or, for the transposes, that C cannot see), as eigenvalues; from the rank of [sI - A, B] at each. */
export function unreachable(A, B) {
    const a = copy(A), b = column(B), n = a.length;
    return eigenvalues(a).filter((s) => {
        // Rank deficiency shows as a zero least singular value, here of the real form of twice the size.
        const M = zeros(2 * n, 2 * n + 2 * b[0].length);
        for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] = M[n + i][n + j] = -a[i][j]; M[i][i] += s[0]; M[n + i][n + i] += s[0]; M[i][n + i] = -s[1]; M[n + i][i] = s[1]; b[i].forEach((v, j) => { M[i][2 * n + j] = v; M[n + i][2 * n + b[0].length + j] = v; }); }
        const S = mul(M, transpose(M));
        return eigenSymmetric(S).values[0] < 1e-14 * (1 + normF(S));
    });
}

/** A weight or covariance of n by n: a number stands for that much of each. */
function weights(v, n, what) { const M = typeof v === 'number' ? eye(n, v) : matrix(v); if (M.length !== n || M.some((r) => r.length !== n)) fail('input', `${what} is ${M.length} by ${M[0] ? M[0].length : 0}, where ${n} by ${n} is wanted`); return M; }

function checkPair(what, A, B, dt, words) { const bad = unreachable(A, B).filter((s) => (dt ? C.abs(s) >= 1 : s[0] >= 0)); if (bad.length) fail('structure', `${what}: the mode ${bad.map((s) => `${show(s[0])}${s[1] ? ` + ${show(s[1])}i` : ''}`).join(', ')} is not stable and ${words}`, { modes: bad }); }

/** The solution P of A'P + PA - P G P + Q = 0 that makes A - G P stable, by the sign of the Hamiltonian; `residual` is how nearly it holds. */
export function care(A, G, Q) {
    const n = A.length;
    let Z = blocks([[A, scale(G, -1)], [scale(Q, -1), scale(transpose(A), -1)]]);
    for (let k = 0; k < 100; k++) {
        const Y = inverse(Z, 'the Hamiltonian (it has a pole on the imaginary axis)'), c = Math.sqrt(normF(Y) / normF(Z)), next = add(scale(Z, c / 2), scale(Y, 1 / (2 * c))), move = normF(add(next, Z, -1));
        Z = next;
        if (move <= 1e-13 * normF(Z)) break;
        if (k === 99) fail('diverged', 'care: the sign iteration did not settle');
    }
    const S = (r0, r1, c0, c1) => part(Z, r0, r1, c0, c1), I = eye(n);
    const left = [...S(0, n, n, 2 * n), ...add(S(n, 2 * n, n, 2 * n), I)], right = scale([...add(S(0, n, 0, n), I), ...S(n, 2 * n, 0, n)], -1);
    const P = symmetrize(lstsqDense(left, right)), R = add(add(add(mul(transpose(A), P), mul(P, A)), Q), mul(P, G, P), -1);
    return { P, residual: normF(R) / (normF(Q) + 2 * normF(A) * normF(P) || 1) };
}

/** The same for P = A'P(I + G P)^-1 A + Q, sampled time, by structured doubling. */
export function dare(A, G, Q) {
    const n = A.length;
    let a = copy(A), g = copy(G), h = copy(Q);
    for (let k = 0; k < 60; k++) {
        const W = inverse(add(eye(n), mul(g, h)), 'dare'), aW = mul(a, W), h1 = symmetrize(add(h, mul(transpose(a), h, W, a))), g1 = symmetrize(add(g, mul(aW, g, transpose(a)))), move = normF(add(h1, h, -1));
        a = mul(aW, a); g = g1; h = h1;
        if (move <= 1e-14 * normF(h)) break;
        if (k === 59 || !Number.isFinite(move)) fail('diverged', 'dare: the doubling did not settle');
    }
    const R = add(add(mul(transpose(A), h, inverse(add(eye(n), mul(G, h)), 'dare'), A), Q), h, -1);
    return { P: h, residual: normF(R) / normF(h) };
}

/**
 * The gain K of u = -K x that makes the integral (or, with dt, the sum) of
 * x'Qx + u'Ru least. Q and R may be numbers or diagonals. Gives { K, P, poles, trust }.
 */
export function lqr(A, B, Q, R, { dt = 0 } = {}) {
    const a = copy(A), b = column(B), q = weights(Q, a.length, 'lqr: Q'), r = weights(R, b[0].length, 'lqr: R'), Ri = inverse(r, 'lqr: R'), G = mul(b, Ri, transpose(b));
    checkPair('lqr', a, b, dt, 'the input does not move it');
    const { P, residual } = dt ? dare(a, G, q) : care(a, G, q), bP = mul(transpose(b), P);
    const K = dt ? solveDense(add(r, mul(bP, b)), mul(bP, a)) : mul(Ri, bP), poles = eigenvalues(add(a, mul(b, K), -1));
    if (!poles.every((p) => (dt ? C.abs(p) < 1 : p[0] < 0))) fail('structure', 'lqr: the closed loop is not stable; Q leaves a mode on the edge of stability unweighed', { poles });
    return { K, P, poles, trust: { residual } };
}

/**
 * The steady Kalman gain L for dx = A x + w, y = C x + v (or, with dt, the
 * sampled forms, L then acting on the prediction) with noise covariances W and
 * V. Gives { L, P, poles, trust }.
 */
export function kalman(A, Cm, W, V, { dt = 0 } = {}) {
    const a = copy(A), c = row(Cm), w = weights(W, a.length, 'kalman: W'), v = weights(V, c.length, 'kalman: V'), Vi = inverse(v, 'kalman: V'), at = transpose(a), ct = transpose(c);
    checkPair('kalman', at, ct, dt, 'the measurements do not see it');
    const G = mul(ct, Vi, c), { P, residual } = dt ? dare(at, G, w) : care(at, G, w), Pc = mul(P, ct), L = dt ? mul(Pc, inverse(add(mul(c, Pc), v), 'kalman')) : mul(Pc, Vi);
    return { L, P, poles: eigenvalues(dt ? mul(a, add(eye(a.length), mul(L, c), -1)) : add(a, mul(L, c), -1)), trust: { residual } };
}

/**
 * A Kalman filter to be run: x' = A x + B u + w, y = C x + v, sampled.
 * `predict(u)`, `update(y)`; x and P after each. `surprise` is the last
 * measurement's squared distance from what was expected, in its own spread:
 * on average as many as there are measurements, if the model is right.
 */
export class KalmanFilter {
    constructor({ A, B = null, C: Cm, W, V, x = null, P = null }) { this.A = copy(A); this.B = B ? column(B) : null; this.C = row(Cm); const n = this.A.length; this.W = weights(W, n, 'KalmanFilter: W'); this.V = weights(V, this.C.length, 'KalmanFilter: V'); this.x = x ? Float64Array.from(x) : new Float64Array(n); this.P = P === null ? eye(n) : weights(P, n, 'KalmanFilter: P'); this.surprise = 0; }
    predict(u = null) { this.x = mulVec(this.A, this.x); if (this.B && u !== null) { const d = mulVec(this.B, typeof u === 'number' ? [u] : u); for (let i = 0; i < d.length; i++) this.x[i] += d[i]; } this.P = symmetrize(add(mul(this.A, this.P, transpose(this.A)), this.W)); return this.x; }
    update(y) {
        const z = typeof y === 'number' ? [y] : y, e = mulVec(this.C, this.x).map((v, i) => z[i] - v), Pc = mul(this.P, transpose(this.C)), Si = inverse(add(mul(this.C, Pc), this.V), 'KalmanFilter: C P C\' + V'), K = mul(Pc, Si), d = mulVec(K, e), I = add(eye(this.x.length), mul(K, this.C), -1);
        for (let i = 0; i < d.length; i++) this.x[i] += d[i];
        // Joseph's form keeps P positive through rounding.
        this.P = symmetrize(add(mul(I, this.P, transpose(I)), mul(K, this.V, transpose(K))));
        this.surprise = mulVec(Si, e).reduce((s, v, i) => s + v * e[i], 0);
        return this.x;
    }
}
