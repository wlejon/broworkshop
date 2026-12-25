// lib/model/num/ode.js — equations through time, with the error held to a
// tolerance, events found and acted on, and the answer readable at any time.
//
//   const s = ode((t, y, dy) => { dy[0] = y[1]; dy[1] = -y[0]; }, [0, 10], [1, 0], { names: ['x', 'v'] });
//   s.at(3.7)[0]; s.series('x'); s.end; s.trust;
//   const d = dae((t, y, yp, r) => { r[0] = yp[0] + y[0] - y[1]; r[1] = y[1] - Math.sin(t); }, [0, 5], [0, 0]);
//
// Methods: 'rk' is Dormand and Prince's explicit 5(4); 'bdf' the implicit
// numerical differentiation formulas of orders 1 to 5 (Shampine's NDFs), for
// stiff equations and for F(t, y, y') = 0 of index one; 'auto' starts with rk
// and changes over where the step is held down by stability, not by error.
//
// Thousands of unknowns that each touch a few: give the `pattern` (or 'find') or the
// `jacobian`, `mass` for M y' = f, and `save` for the times to keep. From 100
// unknowns on, the factors stay in use while the step is within 30 % of the one
// they were made for, with Newton's corrections scaled for the difference.
//   ode(f, [0, 60], u, { method: 'bdf', mass: M, jacobian: K, save: [1, 10, 60] });

import { fail, only, show } from "../errors.js";
import { colour, findPattern, newton, numericJacobian } from "./newton.js";
import { LU, Sparse } from "./sparse.js";

const EPS = 2.220446049250313e-16;
const COMMON = ['rtol', 'atol', 'maxStep', 'firstStep', 'maxSteps', 'events', 'stops', 'names', 'check', 'invariants', 'afterStep', 'save'];

// --- the explicit method -------------------------------------------------------------

const A = [[1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
const CT = [1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];
const DD = [-12715105075 / 11282082432, 0, 87487479700 / 32700410799, -10690763975 / 1880347072, 701980252875 / 199316789632, -1453857185 / 822651844, 69997945 / 29380423];

class DormandPrince {
    constructor(P, t, y, o) {
        this.P = P; this.o = o; this.t = t; this.y = Float64Array.from(y); this.n = y.length;
        this.k = Array.from({ length: 7 }, () => new Float64Array(this.n));
        this.old = 1e-4; this.stiff = 0; this.easy = 0;
        P.f(t, this.y, this.k[0]);
        this.h = o.firstStep || firstStep(P, t, this.y, this.k[0], 5, o);
    }

    nudged() { this.P.f(this.t, this.y, this.k[0]); }

    step(tmax) {
        const { n, k, o, y } = this, u = new Float64Array(n), y1 = new Float64Array(n), sixth = new Float64Array(n);
        for (let rejected = false; ;) {
            let h = Math.min(this.h, o.maxStep), last = false;
            if (this.t + 1.0001 * h >= tmax) { h = tmax - this.t; last = true; }
            if (!(h > 8 * EPS * Math.max(Math.abs(this.t), Math.abs(tmax) * 1e-6)) && !last) tooSmall(this, h);
            for (let s = 0; s < 6; s++) {
                const a = A[s], v = s === 5 ? y1 : u;
                for (let i = 0; i < n; i++) { let d = 0; for (let j = 0; j <= s; j++) d += a[j] * k[j][i]; v[i] = y[i] + h * d; }
                if (s === 4) sixth.set(u);
                this.P.f(this.t + CT[s] * h, v, k[s + 1]);
            }
            let err = 0, most = -1;
            for (let i = 0; i < n; i++) {
                let e = 0;
                for (let j = 0; j < 7; j++) e += E[j] * k[j][i];
                e = (h * e) / (o.atol[i] + o.rtol * Math.max(Math.abs(y[i]), Math.abs(y1[i])));
                err += e * e;
                if (Math.abs(e) > most || e !== e) { most = Math.abs(e); this.worst = i; }
            }
            err = Math.sqrt(err / n);
            if (!Number.isFinite(err)) { this.h = h / 5; rejected = true; o.stats.rejected++; continue; }
            const f = err ** 0.17;
            if (err > 1) { this.h = h / Math.min(5, f / 0.9); rejected = true; o.stats.rejected++; continue; }
            const next = h / Math.max(rejected ? 1 : 0.2, Math.min(10, f / this.old ** 0.04 / 0.9));
            this.old = Math.max(err, 1e-4);
            let num = 0, den = 0;
            for (let i = 0; i < n; i++) { num += (k[6][i] - k[5][i]) ** 2; den += (y1[i] - sixth[i]) ** 2; }
            if (den > 0 && h * Math.sqrt(num / den) > 3.25) { this.easy = 0; this.stiff++; } else if (++this.easy === 6) this.stiff = 0;
            const r = [Float64Array.from(y), new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
            for (let i = 0; i < n; i++) {
                const d = y1[i] - y[i], b = h * k[0][i] - d;
                let e = 0;
                for (let j = 0; j < 7; j++) e += DD[j] * k[j][i];
                r[1][i] = d; r[2][i] = b; r[3][i] = d - h * k[6][i] - b; r[4][i] = h * e;
            }
            const t0 = this.t, t1 = last ? tmax : this.t + h;
            this.t = t1; this.y.set(y1); k[0].set(k[6]);
            // The step cut short to end at tmax says nothing about the next one.
            this.h = last ? Math.max(next, this.h) : next;
            return { t0, t1, at(t, out) { const s = (t - t0) / h, c = 1 - s; for (let i = 0; i < n; i++) out[i] = r[0][i] + s * (r[1][i] + c * (r[2][i] + s * (r[3][i] + c * r[4][i]))); return out; } };
        }
    }
}

function firstStep(P, t, y, f, order, o) {
    const n = y.length, norm = (v) => { let s = 0; for (let i = 0; i < n; i++) s += (v[i] / (o.atol[i] + o.rtol * Math.abs(y[i]))) ** 2; return Math.sqrt(s / Math.max(1, n)); };
    const d0 = norm(y), d1 = norm(f), h0 = Math.min(o.maxStep, d0 < 1e-5 || d1 < 1e-5 ? 1e-6 * Math.min(1, o.span) : (0.01 * d0) / d1), g = new Float64Array(n);
    P.f(t + h0, y.map((v, i) => v + h0 * f[i]), g);
    const d2 = norm(g.map((v, i) => v - f[i])) / h0, big = Math.max(d1, d2);
    if (!Number.isFinite(d2)) return h0 / 100;
    const h1 = big <= 1e-15 ? Math.max(1e-6 * o.span, h0 * 1e-3) : (0.01 / big) ** (1 / order);
    return Math.min(100 * h0, h1, o.maxStep, o.span);
}

function tooSmall(S, h) {
    const names = S.o.names, w = S.worst ?? 0;
    fail('step', `at t = ${show(S.t)} the step has shrunk to ${show(h)} and the error in ${names ? names[w] : `y[${w}]`} still does not come under the tolerance: a singularity, or a jump that is not an event`, { component: names ? names[w] : null, t: S.t, y: Float64Array.from(S.y) });
}

// --- the implicit method -----------------------------------------------------------------

const KAPPA = [0, -0.185, -1 / 9, -0.0823, -0.0415, 0];
const GAMMA = [0, 1, 3 / 2, 11 / 6, 25 / 12, 137 / 60];
const ALPHA = GAMMA.map((g, i) => (1 - KAPPA[i]) * g);
const ERROR = GAMMA.map((g, i) => KAPPA[i] * g + 1 / (i + 1));

/** Backward differences D rewritten for a step `factor` times as long. */
function restep(D, order, factor) {
    const R = (f) => {
        const M = Array.from({ length: order + 1 }, () => new Float64Array(order + 1));
        M[0].fill(1);
        for (let i = 1; i <= order; i++) for (let j = 1; j <= order; j++) M[i][j] = (M[i - 1][j] * (i - 1 - f * j)) / i;
        return M;
    };
    const P = R(factor), U = R(1), n = D[0].length, old = D.slice(0, order + 1).map((r) => Float64Array.from(r));
    for (let i = 0; i <= order; i++) {
        D[i].fill(0);
        for (let j = 0; j <= order; j++) { let c = 0; for (let k = 0; k <= order; k++) c += P[j][k] * U[k][i]; if (c !== 0) for (let q = 0; q < n; q++) D[i][q] += c * old[j][q]; }
    }
}

class Differentiation {
    constructor(P, t, y, o) {
        this.P = P; this.o = o; this.t = t; this.y = Float64Array.from(y); this.n = y.length; this.order = 1; this.equal = 0;
        // The factors in use, the c they were made for, and how far c may go from it.
        this.lu = null; this.c = 0; this.slack = this.n >= 100 ? 0.3 : 0;
        const yp = P.slope(t, this.y);
        this.D = Array.from({ length: 8 }, () => new Float64Array(this.n));
        const h = o.firstStep || firstStep({ f: P.f ? (s, v, out) => out.set(P.slope(s, v)) : (s, v, out) => out.set(yp) }, t, this.y, yp, 2, o);
        this.h = Math.min(h, o.maxStep);
        this.D[0].set(this.y);
        for (let i = 0; i < this.n; i++) this.D[1][i] = yp[i] * this.h;
        this.J = P.jacobians(t, this.y, yp);
        this.tol = Math.max((10 * EPS) / o.rtol, Math.min(0.03, Math.sqrt(o.rtol)));
    }

    nudged() { this.D[0].set(this.y); }

    change(factor, order = this.order) { restep(this.D, order, factor); this.h *= factor; this.equal = 0; }

    step(tmax) {
        const { n, D, o, P } = this, scale = new Float64Array(n), guess = new Float64Array(n), psi = new Float64Array(n), d = new Float64Array(n), y = new Float64Array(n), yp = new Float64Array(n), F = new Float64Array(n);
        const norm = (v, c = 1) => { let s = 0, most = -1; for (let i = 0; i < n; i++) { const e = Math.abs((c * v[i]) / scale[i]); s += e * e; if (e > most) { most = e; this.worst = i; } } return Math.sqrt(s / n); };
        if (this.h > o.maxStep) this.change(o.maxStep / this.h);
        for (let fresh = false; ;) {
            const order = this.order;
            let last = false;
            if (this.t + 1.0001 * this.h >= tmax) { const left = tmax - this.t; if (left < this.h * 0.9999 || left > this.h * 1.0001) this.change(left / this.h); last = true; }
            const h = this.h, t = last ? tmax : this.t + h, c = h / ALPHA[order];
            if (!(h > 8 * EPS * Math.max(Math.abs(this.t), Math.abs(tmax) * 1e-6)) && !last) tooSmall(this, h);
            for (let i = 0; i < n; i++) {
                let g = 0, p = 0;
                for (let k = 0; k <= order; k++) { g += D[k][i]; p += GAMMA[k] * D[k][i]; }
                guess[i] = g; psi[i] = p / ALPHA[order]; scale[i] = o.atol[i] + o.rtol * Math.abs(g);
            }
            let good = false, tries = 0;
            for (; ;) {
                try {
                    if (!this.lu || Math.abs(c / this.c - 1) > this.slack) {
                        const M = this.J.dy.plus(this.J.dyp, 1 / c);
                        this.lu = null;
                        this.lu = P.solver = P.solver ? P.solver.refactor(M) : new LU(M, { names: o.names });
                        this.c = c; o.stats.factorizations++;
                    }
                } catch (e) {
                    if (e.kind !== 'singular') throw e;
                    P.solver = null;
                    if (!fresh) { for (let i = 0; i < n; i++) yp[i] = psi[i] / c; this.J = P.jacobians(t, guess, yp); fresh = true; continue; }
                    fail('singular', `at t = ${show(this.t)}: ${e.message} (are the equations of index one?)`, { component: e.component, t: this.t });
                }
                d.fill(0); y.set(guess);
                let before = -1;
                // Between what a slow part of y wants, c / this.c, and a fast one, 1.
                const g = c / this.c, scaled = (2 * g) / (1 + g);
                for (tries = 0; tries < 4;) {
                    for (let i = 0; i < n; i++) yp[i] = (psi[i] + d[i]) / c;
                    P.residual(t, y, yp, F);
                    for (let i = 0; i < n; i++) F[i] = -F[i];
                    const e = this.lu.solve(F);
                    if (g !== 1) for (let i = 0; i < n; i++) e[i] *= scaled;
                    const size = norm(e);
                    tries++;
                    if (!Number.isFinite(size)) break;
                    const rate = before > 0 ? size / before : -1;
                    // A correction this small is rounding, whatever its rate.
                    if (size < 1e-6) { for (let i = 0; i < n; i++) { y[i] += e[i]; d[i] += e[i]; } good = true; break; }
                    if (rate >= 0 && (rate >= 1 || (rate ** (4 - tries + 1) / (1 - rate)) * size > this.tol)) break;
                    for (let i = 0; i < n; i++) { y[i] += e[i]; d[i] += e[i]; }
                    if (size === 0 || (rate >= 0 && (rate / (1 - rate)) * size < this.tol)) { good = true; break; }
                    before = size;
                }
                if (good || fresh || (P.constant && g === 1)) break;
                for (let i = 0; i < n; i++) yp[i] = psi[i] / c;
                this.J = P.jacobians(t, guess, yp); fresh = true; this.lu = null;
            }
            if (!good) { this.change(0.5); o.stats.rejected++; continue; }
            for (let i = 0; i < n; i++) scale[i] = o.atol[i] + o.rtol * Math.abs(y[i]);
            const safety = (0.9 * 9) / (8 + tries), err = norm(d, ERROR[order]);
            if (err > 1) { this.change(Math.max(0.2, safety * err ** (-1 / (order + 1)))); o.stats.rejected++; continue; }
            this.equal++;
            const t0 = this.t;
            this.t = t; this.y.set(y);
            for (let i = 0; i < n; i++) { D[order + 2][i] = d[i] - D[order + 1][i]; D[order + 1][i] = d[i]; }
            for (let k = order; k >= 0; k--) for (let i = 0; i < n; i++) D[k][i] += D[k + 1][i];
            const S = D.slice(0, order + 1).map((r) => Float64Array.from(r));
            if (this.equal > order) {
                const lower = order > 1 ? norm(D[order], ERROR[order - 1]) : Infinity, upper = order < 5 ? norm(D[order + 2], ERROR[order + 1]) : Infinity;
                const f = [lower ** (-1 / order), err ** (-1 / (order + 1)), upper ** (-1 / (order + 2))];
                let best = 1;
                if (f[0] > f[best]) best = 0;
                if (f[2] > f[best]) best = 2;
                this.order = order + best - 1;
                this.change(Math.min(10, safety * f[best]));
            }
            return {
                t0, t1: t, at(s, out) {
                    out.set(S[0]);
                    let p = 1;
                    for (let k = 0; k < order; k++) { p *= (s - (t - h * k)) / (h * (1 + k)); const r = S[k + 1]; for (let i = 0; i < n; i++) out[i] += p * r[i]; }
                    return out;
                },
            };
        }
    }
}

// --- the drive through time ------------------------------------------------------------------

/**
 * What came of an integration. `y[k]` is the state at `t[k]`; at an event there are
 * two rows, before and after. With the option `save` the rows are the start, those
 * times, the events and the end, and `at` gives only them.
 */
export class Solution {
    constructor(names, saved = null) { this.names = names; this.saved = saved; this.t = []; this.y = []; this.pieces = []; this.events = []; this.stats = { steps: 0, evaluations: 0, factorizations: 0, rejected: 0 }; this.trust = null; }
    get end() { return this.y[this.y.length - 1]; }
    index(which) { if (typeof which === 'number') return which; const k = this.names ? this.names.indexOf(which) : -1; if (k < 0) fail('input', `no variable "${which}"${this.names ? `; there are ${this.names.slice(0, 40).join(', ')}` : ''}`); return k; }
    /** The state at any time of the run, to the accuracy of the steps. */
    at(t, out = new Float64Array(this.y[0].length)) {
        const P = this.pieces;
        if (this.saved) {
            const near = 1e-12 * Math.max(Math.abs(this.t[0]), Math.abs(this.t[this.t.length - 1])), k = this.t.findLastIndex((s) => Math.abs(s - t) <= near);
            if (k < 0) fail('input', `t = ${show(t)} was not among the times to save`);
            out.set(this.y[k]);
            return out;
        }
        if (!P.length) { out.set(this.y[0]); return out; }
        let a = 0, b = P.length - 1;
        while (a < b) { const m = (a + b + 1) >> 1; if (P[m].t0 <= t) a = m; else b = m - 1; }
        return P[a].at(Math.max(P[a].t0, Math.min(P[a].t1, t)), out);
    }
    value(which, t) { return this.at(t)[this.index(which)]; }
    /** One variable: at the steps, or at `count` even times. */
    series(which, count = 0) {
        const k = this.index(which);
        if (!count) return { t: Float64Array.from(this.t), v: Float64Array.from(this.y, (r) => r[k]) };
        const a = this.t[0], b = this.t[this.t.length - 1], t = Float64Array.from({ length: count }, (_, i) => a + ((b - a) * i) / (count - 1)), v = t.map((s) => this.at(s)[k]);
        return { t, v };
    }
}

function drive(make, [t0, t1], y0, options) {
    const n = y0.length, { rtol = 1e-6, atol = 1e-9, names = null, events = [], stops = [], maxSteps = 200000, invariants = null, afterStep = null, save = null } = options;
    if (!(t1 > t0)) fail('input', `ode: the time runs from ${t0} to ${t1}`);
    if (save) for (const t of save) if (!(t >= t0 && t <= t1)) fail('input', `ode: the time to save ${t} is not between ${t0} and ${t1}`);
    if (names && names.length !== n) fail('input', `ode: ${names.length} names for ${n} variables`);
    for (let i = 0; i < n; i++) if (!Number.isFinite(y0[i])) fail('input', `ode: ${names ? names[i] : `y[${i}]`} starts at ${y0[i]}`, { component: names ? names[i] : null });
    const saves = save ? [...new Set([...save, t1])].filter((t) => t > t0).sort((a, b) => a - b) : null;
    let saved = 0;
    const row = (t, y) => { s.t.push(t); s.y.push(Float64Array.from(y)); };
    const keep = (piece, y) => {
        if (!saves) { s.pieces.push(piece); row(piece.t1, y); return; }
        for (; saved < saves.length && saves[saved] <= piece.t1; saved++) row(saves[saved], saves[saved] === piece.t1 ? y : piece.at(saves[saved], new Float64Array(n)));
    };
    const s = new Solution(names, saves), o = { ...options, rtol: Math.max(rtol, 1e-13), atol: typeof atol === 'number' ? new Float64Array(n).fill(atol) : Float64Array.from(atol), maxStep: options.maxStep || t1 - t0, span: t1 - t0, stats: s.stats };
    const marks = [...new Set([...stops, t1])].filter((t) => t > t0 && t <= t1).sort((a, b) => a - b), drift = {}, first = {}, most = {};
    const g = events.map((e) => e.when(t0, y0)), z = new Float64Array(n);
    const watch = (t, y) => { for (const k in invariants) { const v = invariants[k](t, y); if (!(k in first)) { first[k] = v; drift[k] = 0; most[k] = 0; } most[k] = Math.max(most[k], Math.abs(v)); drift[k] = Math.max(drift[k], Math.abs(v - first[k])); } };
    s.t.push(t0); s.y.push(Float64Array.from(y0));
    watch(t0, y0);
    let S = make(t0, y0, o), mark = 0, stopped = false;
    while (!stopped && mark < marks.length) {
        if (s.stats.steps++ >= maxSteps) fail('step', `ode: ${maxSteps} steps and only at t = ${show(S.t)} of ${show(t1)}`, { t: S.t });
        let piece = S.step(marks[mark]);
        if (S.stiff >= 15 && o.stiffer) { S = o.stiffer(S.t, S.y, o); s.stats.changedAt = S.t; }
        let hit = null;
        if (events.length) {
            // Looked for at four places in the step, so a value that goes and comes back is mostly seen.
            for (let q = 1; q <= 4 && !hit; q++) {
                const a = piece.t0 + ((piece.t1 - piece.t0) * (q - 1)) / 4, b = q === 4 ? piece.t1 : piece.t0 + ((piece.t1 - piece.t0) * q) / 4, now = [];
                piece.at(b, z);
                events.forEach((e, i) => { now[i] = e.when(b, z); if (crossed(g[i], now[i], e.direction)) { const at = root(e, piece, a, b, g[i], z); if (!hit || at < hit) hit = at; } piece.at(b, z); });
                if (!hit) for (let i = 0; i < g.length; i++) if (now[i] !== 0) g[i] = now[i];
            }
        }
        if (hit) {
            const whole = piece, y = whole.at(hit, new Float64Array(n));
            piece = { t0: whole.t0, t1: hit, at: whole.at };
            keep(piece, y);
            if (s.t[s.t.length - 1] !== hit) row(hit, y);
            watch(hit, y);
            const hits = events.map((e, i) => ({ e, from: g[i] })).filter(({ e, from }) => crossed(from, e.when(hit, y), e.direction));
            for (const { e, from } of hits) { s.events.push({ name: e.name || 'event', t: hit, y: Float64Array.from(y) }); if (e.act && e.act(hit, y, from) === true) stopped = true; }
            s.t.push(hit); s.y.push(Float64Array.from(y));
            // Acting may change what is conserved, so its drift is counted from here.
            for (const k in invariants) first[k] = invariants[k](hit, y);
            events.forEach((e, i) => { g[i] = e.when(hit, y); });
            if (!stopped && hit < t1) S = make(hit, y, { ...o, firstStep: Math.min(o.firstStep || Infinity, Math.max(S.h * 0.1, (t1 - t0) * 1e-9)) });
            while (mark < marks.length && marks[mark] <= hit) mark++;
            continue;
        }
        keep(piece, S.y);
        watch(S.t, S.y);
        // A small correction (back onto a constraint, say) is taken up without starting over.
        if (afterStep && afterStep(S.t, S.y)) { S.nudged(); if (s.t[s.t.length - 1] === S.t) s.y[s.y.length - 1].set(S.y); }
        if (S.t >= marks[mark]) { mark++; if (mark < marks.length) S = make(S.t, S.y, { ...o, firstStep: Math.min(S.h, (marks[mark] - S.t) * 0.01) }); }
    }
    s.trust = { rtol: o.rtol, atol, steps: s.stats.steps, rejected: s.stats.rejected };
    if (invariants) s.trust.drift = Object.fromEntries(Object.keys(drift).map((k) => [k, { most: drift[k], relative: most[k] ? drift[k] / most[k] : 0 }]));
    return s;
}

const crossed = (a, b, direction = 0) => (a > 0 && b <= 0 && direction <= 0) || (a < 0 && b >= 0 && direction >= 0);

/** The time just past the crossing, in [a, b]. */
function root(e, piece, a, b, ga, z) {
    let gb = e.when(b, piece.at(b, z)), side = 0;
    for (let k = 0; k < 100 && b - a > 4 * EPS * Math.max(Math.abs(a), Math.abs(b)); k++) {
        let t = k % 3 === 2 || gb === ga ? (a + b) / 2 : b - (gb * (b - a)) / (gb - ga);
        if (!(t > a && t < b)) t = (a + b) / 2;
        if (t <= a || t >= b) break;
        const g = e.when(t, piece.at(t, z));
        if (g === 0 || (g > 0) === (gb > 0)) { b = t; gb = g; if (g === 0) break; if (side === 1) ga /= 2; side = 1; } else { a = t; ga = g; if (side === -1) gb /= 2; side = -1; }
    }
    return b;
}

/** Runs again at a tenth of the tolerance and says how far the two came apart, over each variable's largest value. */
function compare(s, again) {
    const n = s.y[0].length, most = new Float64Array(n), gap = new Float64Array(n), a = new Float64Array(n), b = new Float64Array(n), last = Math.min(s.t[s.t.length - 1], again.t[again.t.length - 1]);
    for (const y of s.y) for (let i = 0; i < n; i++) most[i] = Math.max(most[i], Math.abs(y[i]));
    const times = s.saved ? s.saved.filter((t) => t <= last) : Array.from({ length: 201 }, (_, k) => s.t[0] + ((last - s.t[0]) * k) / 200);
    for (const t of times) { s.at(t, a); again.at(t, b); for (let i = 0; i < n; i++) gap[i] = Math.max(gap[i], Math.abs(a[i] - b[i])); }
    let worst = 0;
    for (let i = 0; i < n; i++) if (gap[i] / (most[i] || 1) > gap[worst] / (most[worst] || 1)) worst = i;
    return { error: gap[worst] / (most[worst] || 1), variable: s.names ? s.names[worst] : worst, absolute: gap };
}

function withCheck(run, options) {
    const s = run(options);
    if (options.check) {
        const a = options.atol ?? 1e-9;
        s.trust.checked = compare(s, run({ ...options, check: false, rtol: (options.rtol ?? 1e-6) / 10, atol: typeof a === 'number' ? a / 10 : a.map((v) => v / 10) }));
    }
    return s;
}

/**
 * y' = f(t, y): `f(t, y, dy)` writes the slope. Options: method 'auto' | 'rk' |
 * 'bdf', rtol (1e-6), atol (1e-9, or one each), maxStep, firstStep, maxSteps,
 * names, jacobian(t, y) giving a Sparse, or a Sparse where it never changes,
 * pattern (a Sparse whose places are the nonzero ones, or 'find' to have them
 * looked for in as many runs of f as there are unknowns; a place left out costs
 * steps, not truth), mass (a Sparse M, or its diagonal as an array: then f is
 * M y', the method is bdf, and M must not be singular), save (the only times
 * whose states are kept), stops (times the slope jumps at), events
 * [{ name, when(t, y), direction, act(t, y) }] fired where `when` passes zero
 * (act may change y, and returns true to end the run; its third argument is
 * the value `when` had before), invariants
 * { energy: (t, y) => ... } whose drift is told, check: true to measure the
 * true error by a second, finer run (trust.checked), afterStep(t, y), which may
 * correct y a little and then returns true.
 */
export function ode(f, span, y0, options = {}) {
    only('ode', options, [...COMMON, 'method', 'jacobian', 'pattern', 'mass', 'stiffer', 'span', 'stats']);
    const { method = 'auto', jacobian, mass = null } = options, n = y0.length;
    if (!['auto', 'rk', 'bdf'].includes(method)) fail('input', `ode: no method "${method}"; there are auto, rk, bdf`);
    if (mass && method === 'rk') fail('input', 'ode: a mass matrix is for bdf');
    const M = !mass ? Sparse.identity(n) : mass instanceof Sparse ? mass : new Sparse(n, n, Int32Array.from({ length: mass.length + 1 }, (_, k) => k), Int32Array.from(mass, (_, k) => k), Float64Array.from(mass));
    const constant = jacobian instanceof Sparse ? jacobian : null;
    for (const [what, A] of [['mass', M], ['jacobian', constant]]) if (A && (A.m !== n || A.n !== n || A.p.length !== n + 1)) fail('input', `ode: the ${what} is for ${A.p.length - 1} unknowns, not ${n}`);
    const pattern = jacobian ? null : options.pattern === 'find' ? findPattern((v, out) => f(span[0], v, out), y0) : options.pattern || null, groups = pattern ? colour(pattern) : null;
    let massLU = null;
    return withCheck((o) => {
        let count = 0;
        const raw = (t, y) => { const d = new Float64Array(n); P.f(t, y, d); return d; };
        const minus = (J) => new Sparse(n, n, J.p, J.i, J.x.map((v) => -v));
        const P = {
            constant: constant ? { dy: minus(constant), dyp: M } : null,
            solver: null,
            f(t, y, dy) { count++; f(t, y, dy); },
            slope(t, y) {
                const d = raw(t, y);
                if (!mass) return d;
                try { massLU = massLU || new LU(M, { names: options.names }); } catch (e) { if (e.kind === 'singular') fail('singular', `ode: the mass matrix is singular (${e.message}); such equations are for dae`, { component: e.component }); throw e; }
                return massLU.solve(d);
            },
            residual(t, y, yp, out) {
                P.f(t, y, out);
                if (!mass) { for (let i = 0; i < n; i++) out[i] = yp[i] - out[i]; return; }
                const w = M.mul(yp);
                for (let i = 0; i < n; i++) out[i] = w[i] - out[i];
            },
            jacobians(t, y) {
                if (P.constant) return P.constant;
                return { dy: minus(jacobian ? jacobian(t, y) : numericJacobian((v, out) => P.f(t, v, out), y, raw(t, y), { pattern, groups, m: n })), dyp: M };
            },
        };
        const stiffer = (t, y, q) => new Differentiation(P, t, y, { ...q, firstStep: 0 });
        let implicit = method === 'bdf' || !!mass;
        const make = (t, y, q) => (implicit ? new Differentiation(P, t, y, q) : new DormandPrince(P, t, y, q));
        const s = drive(make, span, y0, { ...o, stiffer: method === 'auto' ? (...a) => { implicit = true; return stiffer(...a); } : null });
        s.stats.evaluations = count;
        s.trust.method = method === 'auto' && !mass ? (implicit ? 'rk, then bdf' : 'rk') : mass ? 'bdf' : method;
        return s;
    }, options);
}

/**
 * F(t, y, y') = 0 of index one: `F(t, y, yp, out)`. The start is made
 * consistent: given y0 for what is differentiated, y' and the algebraic
 * unknowns are solved for (`differential` says which are which where the
 * equations at the start do not show it). Options as for `ode`, without its
 * method, jacobian and mass; the `pattern` holds the places of y and of y'
 * together. `equations` names the equations for errors.
 */
export function dae(F, span, y0, options = {}) {
    only('dae', options, [...COMMON, 'differential', 'yp0', 'equations', 'pattern']);
    const n = y0.length, slopes = options.yp0 || new Float64Array(n);
    let pattern = options.pattern || null;
    if (pattern === 'find') pattern = findPattern((v, out) => F(span[0], v, slopes, out), y0).plus(findPattern((v, out) => F(span[0], Float64Array.from(y0), v, out), slopes));
    const groups = pattern ? colour(pattern) : null;
    options = { ...options, pattern };
    const start = consistent(F, span[0], y0, options);
    return withCheck((o) => {
        let count = 0, slope = start.yp, fresh = true;
        const P = {
            residual(t, y, yp, out) { count++; F(t, y, yp, out); },
            slope(t, y) { if (!fresh) { const c = consistent(F, t, y, { ...options, differential: start.differential, yp0: slope }); y.set(c.y); slope = c.yp; } fresh = false; return slope; },
            jacobians(t, y, yp) {
                const f0 = new Float64Array(n);
                P.residual(t, y, yp, f0);
                return {
                    dy: numericJacobian((v, out) => P.residual(t, v, yp, out), y, f0, { pattern, groups, m: n }),
                    dyp: numericJacobian((v, out) => P.residual(t, y, v, out), yp, f0, { pattern, groups, m: n }),
                };
            },
        };
        const s = drive((t, y, q) => new Differentiation(P, t, y, q), span, start.y, o);
        s.stats.evaluations = count;
        s.trust.method = 'bdf'; s.trust.start = start.trust;
        return s;
    }, options);
}

/** Values y and slopes yp that satisfy F at t, the differentiated y kept as they are. */
export function consistent(F, t, y0, { differential, yp0, names, equations, pattern = null } = {}) {
    const n = y0.length, y = Float64Array.from(y0), yp = yp0 ? Float64Array.from(yp0) : new Float64Array(n), f = new Float64Array(n);
    if (!differential) {
        F(t, y, yp, f);
        const J = numericJacobian((v, out) => F(t, y, v, out), yp, f, { m: n, pattern });
        differential = Array.from({ length: n }, (_, j) => J.x.subarray(J.p[j], J.p[j + 1]).some((v) => v !== 0));
    }
    const put = (z) => { for (let j = 0; j < n; j++) if (differential[j]) yp[j] = z[j]; else y[j] = z[j]; };
    const label = Array.from({ length: n }, (_, j) => `${differential[j] ? 'the slope of ' : ''}${names ? names[j] : `y[${j}]`}`);
    const r = newton((z, out) => { put(z); F(t, y, yp, out); }, Float64Array.from(y, (v, j) => (differential[j] ? yp[j] : v)), { names: label, equations, what: 'dae: a consistent start', ...(pattern ? { pattern } : {}) });
    put(r.x);
    return { y, yp, differential, trust: r.trust };
}
