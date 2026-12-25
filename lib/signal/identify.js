// lib/signal/identify.js — a model of a plant from what went in and what came
// out: ARX, output error and subspace (N4SID's kind) models, the dead time, and
// whether to believe any of it, on data the model has not seen.
//
//   const r = identify(u, y, { dt: 0.1 });       // tries kinds and orders, judges on the last third
//   r.best.system;                               // a sampled System, for bode, tunePid, lqr
//   r.text;  r.best.check(u2, y2).figure();
//   arx(u, y, { na: 2, nb: 2, delay: 3, dt });  outputError(...);  subspace(u, y, { order: 3, dt });
//
// u and y are lists; for subspace, of several channels a list of lists each.

import { normal } from '/lib/frame/distributions.js';
import { ss, tf } from '/lib/model/control.js';
import { C as Z, eigenvalues, lstsqDense, mul, mulVec, poly, scale, transpose, zeros } from '/lib/model/num/dense.js';
import { autocorrelation } from './time.js';
import { energy, fail, maxAbs, mean, only, samples, say, sayTime, variance, vertex } from './common.js';
import { correlate } from './fft.js';
import { level, panel, stack } from './plots.js';

/**
 * Least squares by QR for columns of numbers: { x, error (standard errors, for white
 * residuals), covariance, variance (of what is left), rest }.
 */
export function regress(columns, y) {
    const m = y.length, p = columns.length;
    if (m <= p) fail('input', `${p} unknowns want more than ${m} samples`);
    const size = columns.map((c) => Math.sqrt(energy(c)) || 1), data = new Float64Array(m * (p + 1));
    for (let j = 0; j < p; j++) { const c = columns[j], s = size[j]; for (let i = 0; i < m; i++) data[i * (p + 1) + j] = c[i] / s; }
    for (let i = 0; i < m; i++) data[i * (p + 1) + p] = y[i];
    // The triangle of [A y] has the answer, and in its corner what is left over.
    const { r } = bro.linalg.qr({ rows: m, cols: p + 1, data }), R = zeros(p), x = new Float64Array(p), inv = zeros(p);
    for (let i = 0; i < p; i++) for (let j = i; j < p; j++) R[i][j] = r.at(i, j);
    let least = Infinity;
    for (let i = 0; i < p; i++) least = Math.min(least, Math.abs(R[i][i]));
    if (!(least > 1e-12)) fail('singular', 'the data do not tell the coefficients apart: the input does too little, or the order is too high');
    for (let i = p - 1; i >= 0; i--) { let s = r.at(i, p); for (let j = i + 1; j < p; j++) s -= R[i][j] * x[j]; x[i] = s / R[i][i]; }
    for (let c = 0; c < p; c++) for (let i = c; i >= 0; i--) { let s = i === c ? 1 : 0; for (let j = i + 1; j <= c; j++) s -= R[i][j] * inv[j][c]; inv[i][c] = s / R[i][i]; }
    const rest = r.at(p, p) ** 2, left = rest / (m - p), covariance = mul(inv, transpose(inv)).map((q, i) => q.map((v, j) => (v * left) / (size[i] * size[j])));
    return { x: x.map((v, j) => v / size[j]), error: Float64Array.from({ length: p }, (_, j) => Math.sqrt(covariance[j][j])), covariance, variance: left, rest };
}

/** x through (b0 + b1 q^-1 + ...) / (1 + a1 q^-1 + ...), from rest. */
function rational(b, a, x) {
    const n = x.length, y = new Float64Array(n);
    for (let t = 0; t < n; t++) { let s = 0; for (let k = 0; k < b.length && k <= t; k++) s += b[k] * x[t - k]; for (let k = 1; k < a.length && k <= t; k++) s -= a[k] * y[t - k]; y[t] = s; }
    return y;
}
const later = (x, d, from = 0) => { const y = new Float64Array(x.length - from); for (let t = 0; t < y.length; t++) y[t] = t + from >= d ? x[t + from - d] : 0; return y; };
const pairOf = (u, y, what) => { const a = samples(u, `${what}: the input`, 8), b = samples(y, `${what}: the output`, 8); if (a.length !== b.length) fail('input', `${what}: ${a.length} samples in and ${b.length} out`); if (variance(a) === 0) fail('input', `${what}: the input never changes, so nothing can be told of what it does`); return [a, b]; };
const without = (x, m) => Float64Array.from(x, (v) => v - m);

/** A fitted plant of any kind: `system` (sampled), the levels it rests about, and what is known of its coefficients. */
export class Model {
    constructor(o) { Object.assign(this, o); }
    /** Coefficients as { name, value, error }, for the kinds that have them. */
    get coefficients() { return this.b ? [...this.a.slice(1).map((v, i) => ({ name: `a${i + 1}`, value: v, error: this.error.a[i] })), ...this.b.map((v, i) => ({ name: `b${i + this.delay}`, value: v, error: this.error.b[i] }))] : []; }
    /** Each pole as what it does in time: { pole, tau (s, to fall to a third or so), frequency (Hz), damping }. */
    get modes() { return this.system.damping.filter((m) => Z.abs(m.pole) > 1e-6).map((m) => ({ pole: m.pole, tau: m.frequency * m.damping ? 1 / (m.frequency * m.damping) : Infinity, frequency: Math.abs(Z.arg(m.pole)) / (2 * Math.PI * this.dt), damping: m.damping })); }
    get gain() { return this.system.siso ? this.system.dcGain : null; }

    /** The output from the input alone. With the measured `y` the state it began in is fitted, else it begins at rest. */
    simulate(u, y = null) {
        const S = this.system.ss, U = channels(u).map((c, i) => without(c, this.offset.u[i])), n = S.A.length, N = U[0].length, l = S.C.length, go = (x, on) => {
            const out = S.C.map(() => new Float64Array(N));
            for (let t = 0; t < N; t++) {
                const v = on ? U.map((c) => c[t]) : null, o = mulVec(S.C, x), d = on ? mulVec(S.D, v) : null, next = mulVec(S.A, x), b = on ? mulVec(S.B, v) : null;
                for (let i = 0; i < l; i++) out[i][t] = o[i] + (on ? d[i] : 0);
                if (on) for (let i = 0; i < n; i++) next[i] += b[i];
                x = next;
            }
            return out;
        }, forced = go(new Float64Array(n), true);
        if (y) {
            const Y = channels(y), left = Float64Array.from({ length: N * l }, (_, k) => { const i = Math.floor(k / N), t = k % N; return Y[i][t] - this.offset.y[i] - forced[i][t]; }), cols = Array.from({ length: n }, (_, j) => { const f = go(Float64Array.from({ length: n }, (__, i) => +(i === j)), false), c = new Float64Array(N * l); f.forEach((r, i) => c.set(r, i * N)); return c; }), able = cols.filter((c) => maxAbs(c) > 1e-9);
            // States that die at once (pure delays) or look alike need no fitting.
            if (able.length) try { const { x } = regress(able, left); able.forEach((c, j) => { for (let i = 0; i < l; i++) for (let t = 0; t < N; t++) forced[i][t] += x[j] * c[i * N + t]; }); } catch (e) { if (e.kind !== 'singular') throw e; }
        }
        const out = forced.map((r, i) => r.map((v) => v + this.offset.y[i]));
        return typeof u[0] === 'number' && l === 1 ? out[0] : out;
    }
    /** The output one step ahead, knowing all before it: of an ARX model. The others have no model of the noise, and simulate. */
    predict(u, y) {
        if (this.kind !== 'arx') return this.simulate(u, y);
        const x = without(u, this.offset.u[0]), v = without(y, this.offset.y[0]), out = Float64Array.from(y);
        for (let t = Math.max(this.a.length - 1, this.delay + this.b.length - 1); t < v.length; t++) { let s = 0; for (let k = 1; k < this.a.length; k++) s -= this.a[k] * v[t - k]; for (let k = 0; k < this.b.length; k++) s += this.b[k] * x[t - this.delay - k]; out[t] = s + this.offset.y[0]; }
        return out;
    }
    check(u, y) { return validate(this, u, y); }
    get text() {
        const m = this.modes.map((q) => (q.frequency > 1e-9 && q.damping < 0.99 ? `${say(q.frequency)} Hz damped ${say(q.damping, 2)}` : sayTime(q.tau)));
        return `${{ arx: 'ARX', 'output error': 'Output error', subspace: 'Subspace' }[this.kind]} model of order ${this.order}${this.delay ? `, dead time ${sayTime(this.delay * this.dt)}` : ''}${this.gain !== null && Number.isFinite(this.gain) ? `, gain at rest ${say(this.gain)}` : ''}${m.length ? `, with ${m.join(' and ')}` : ''}.`;
    }
}
const channels = (v) => (typeof v[0] === 'number' ? [samples(v)] : Array.from(v, (c, i) => samples(c, `channel ${i + 1}`)));

const inZ = (a, b, delay, dt) => { const N = Math.max(a.length - 1, delay + b.length - 1), num = new Array(N + 1).fill(0), den = new Array(N + 1).fill(0); a.forEach((v, i) => { den[i] = v; }); b.forEach((v, i) => { num[delay + i] = v; }); return tf(num, den, { dt }); };
function made(kind, { a, b, delay, dt, offset, error, variance: v, samples: n, unknowns }) {
    return new Model({ kind, a, b, delay, dt, order: Math.max(a.length - 1, b.length - 1), offset, error, variance: v, aic: n * Math.log(v) + 2 * unknowns, system: inZ(a, b, delay, dt), trust: { samples: n, unknowns } });
}

/**
 * y(t) + a1 y(t-1) + ... = b0 u(t - delay) + b1 u(t - delay - 1) + ... + e(t), by least squares.
 * Exact and quick, and good at one step ahead; with much noise on the
 * measurement its poles come out too fast, where outputError's do not.
 */
export function arx(u, y, options = {}) {
    only('arx', options, ['na', 'nb', 'delay', 'dt']);
    const { na = 2, nb = na, delay = 1, dt = 1 } = options, [U, Y] = pairOf(u, y, 'arx'), um = mean(U), ym = mean(Y), x = without(U, um), v = without(Y, ym), from = Math.max(na, delay + nb - 1);
    if (!(nb >= 1 && na >= 0 && delay >= 0)) fail('input', `arx: na ${na}, nb ${nb}, delay ${delay}`);
    const cols = [];
    for (let k = 1; k <= na; k++) cols.push(later(v, k, from).map((q) => -q));
    for (let k = 0; k < nb; k++) cols.push(later(x, delay + k, from));
    cols.push(new Float64Array(v.length - from).fill(1));
    const r = regress(cols, v.subarray(from)), a = [1, ...r.x.slice(0, na)], b = Array.from(r.x.slice(na, na + nb)), at1 = a.reduce((s, q) => s + q, 0);
    return made('arx', { a, b, delay, dt, offset: { u: [um], y: [ym + (Math.abs(at1) > 1e-6 ? r.x[na + nb] / at1 : 0)] }, error: { a: Array.from(r.error.slice(0, na)), b: Array.from(r.error.slice(na, na + nb)) }, variance: r.variance, samples: v.length - from, unknowns: na + nb + 1 });
}

const inside = (a) => { let moved = false; const r = poly.roots(a).map((z) => { const s = Z.abs(z); if (s < 0.9999) return z; moved = true; const k = s > 1.0001 ? 1 / (s * s) : 0.9998 / s; return [z[0] * k, z[1] * k]; }); return moved ? poly.fromRoots(r) : a; };

/**
 * y = (B / F) u + noise that has nothing to do with the plant: the coefficients whose
 * output from the input alone lies nearest, from an ARX model on, by Gauss and
 * Newton's steps. What the plant was doing before the record began is fitted along.
 */
export function outputError(u, y, options = {}) {
    only('outputError', options, ['nf', 'nb', 'delay', 'dt', 'iterations']);
    const { nf = 2, nb = nf, delay = 1, dt = 1, iterations = 60 } = options, [U, Y] = pairOf(u, y, 'outputError'), um = mean(U), ym = mean(Y), x = without(U, um), v = without(Y, ym), n = v.length, knock = new Float64Array(n), ones = new Float64Array(n).fill(1);
    knock[0] = 1;
    // Columns that say how the output moves with each unknown: b, f, the start, the level.
    const columns = (f, w) => { const g = rational([1], f, x), h = rational([1], f, w), k = rational([1], f, knock), out = []; for (let i = 0; i < nb; i++) out.push(later(g, delay + i)); for (let i = 1; i <= nf; i++) out.push(later(h, i).map((q) => -q)); for (let i = 0; i < nf; i++) out.push(later(k, i)); out.push(ones); return out; };
    let f = inside(arx(U, Y, { na: nf, nb, delay, dt }).a), p = null;
    // Steiglitz and McBride: the same least squares over again, on data freed of the last denominator.
    for (let i = 0; i < 8; i++) { const next = regress(columns(f, v), rational([1], f, v)), a = inside([1, ...next.x.slice(nb, nb + nf)]); p = next.x; const moved = Math.max(0, ...a.map((q, k) => Math.abs(q - f[k]))); f = a; if (moved < 1e-6) break; }
    // The linear unknowns that go with this denominator.
    const linear = (g) => { const c = columns(g, v).filter((_, i) => i < nb || i >= nb + nf), r = regress(c, v); return { b: r.x.slice(0, nb), s: r.x.slice(nb, nb + nf), level: r.x[nb + nf] }; };
    const run = (q) => { const head = new Float64Array(n); q.s.forEach((a, i) => { head[i] = a; }); const b = [...new Array(delay).fill(0), ...q.b], in1 = rational(b, [1], x); for (let t = 0; t < nf; t++) in1[t] += head[t]; const w = rational([1], q.f, in1), e = v.map((a, t) => a - w[t] - q.level); return { w, e, cost: energy(e) }; };
    let at = { f, ...linear(f) }, now = run(at), it = 0, J = null;
    for (; it < iterations; it++) {
        J = regress(columns(at.f, now.w), now.e);
        const d = J.x;
        let k = 1, next = null, got = null;
        for (; k > 1e-4; k /= 2) {
            next = { b: at.b.map((q, i) => q + k * d[i]), f: at.f.map((q, i) => (i ? q + k * d[nb + i - 1] : 1)), s: at.s.map((q, i) => q + k * d[nb + nf + i]), level: at.level + k * d[nb + 2 * nf] };
            if (nf && poly.roots(next.f).some((z) => Z.abs(z) >= 1)) continue;
            got = run(next);
            if (got.cost <= now.cost) break;
            got = null;
        }
        if (!got) break;
        const gain = (now.cost - got.cost) / now.cost;
        at = next; now = got;
        if (!(gain > 1e-10)) break;
    }
    J = regress(columns(at.f, now.w), now.e);
    const left = now.cost / (n - J.x.length), grown = Math.sqrt(left / J.variance) || 1, at1 = at.f.reduce((s, q) => s + q, 0);
    const m = made('output error', { a: Array.from(at.f), b: Array.from(at.b), delay, dt, offset: { u: [um], y: [ym + at.level] }, error: { a: Array.from(J.error.slice(nb, nb + nf), (q) => q * grown), b: Array.from(J.error.slice(0, nb), (q) => q * grown) }, variance: left, samples: n, unknowns: nb + 2 * nf + 1 });
    m.trust.iterations = it; m.trust.integrating = Math.abs(at1) < 1e-3;
    return m;
}

/**
 * A model by states, for several inputs and outputs as well, without a search: the
 * states are read from how the future hangs on the past (N4SID's family; the past as
 * instruments, by QR and singular values). `order` is where the singular values fall
 * most unless given; `block` rows (15) are how far past and future reach. Its `singular`
 * values show how clear that was. Models the plant, not the noise.
 */
export function subspace(u, y, options = {}) {
    only('subspace', options, ['order', 'block', 'dt', 'direct', 'most']);
    const { dt = 1, direct = false, most = 8 } = options, U0 = channels(u), Y0 = channels(y), m = U0.length, l = Y0.length, N = U0[0].length, i = options.block || Math.max(10, Math.min(15, Math.floor(N / 40)), 2 * (options.order || 0)), j = N - 2 * i + 1, cols = 1 + 2 * i * (m + l);
    if ([...U0, ...Y0].some((c) => c.length !== N)) fail('input', 'subspace: every channel has as many samples as the others');
    if (j < 2 * cols) fail('input', `subspace: ${N} samples are too few for ${i} rows of past and future of ${m + l} channels`);
    const um = U0.map(mean), ym = Y0.map(mean), us = U0.map((c, k) => Math.sqrt(variance(c)) || fail('input', `subspace: input ${k + 1} never changes`)), ys = Y0.map((c) => Math.sqrt(variance(c)) || 1), U = U0.map((c, k) => c.map((v) => (v - um[k]) / us[k])), Y = Y0.map((c, k) => c.map((v) => (v - ym[k]) / ys[k]));
    const data = new Float64Array(j * cols);
    for (let t = 0; t < j; t++) {
        let k = t * cols;
        // A constant goes first, so that all the rest is without one: the means of a record that
        // began away from rest are not the levels it rests at, and the difference would pass for a state.
        data[k++] = 1;
        for (let q = i; q < 2 * i; q++) for (const c of U) data[k++] = c[t + q];
        for (let q = 0; q < i; q++) for (const c of U) data[k++] = c[t + q];
        for (let q = 0; q < i; q++) for (const c of Y) data[k++] = c[t + q];
        for (let q = i; q < 2 * i; q++) for (const c of Y) data[k++] = c[t + q];
    }
    const { r } = bro.linalg.qr({ rows: j, cols, data }), a = 1 + i * m, b = a + i * (m + l), O = new Float64Array(i * l * (b - a));
    // The future outputs along the past, with the future inputs taken out.
    for (let p = 0; p < i * l; p++) for (let q = a; q < b; q++) O[p * (b - a) + q - a] = r.at(q, b + p);
    const { u: left, s } = bro.linalg.svd({ rows: i * l, cols: b - a, data: O }), top = Math.min(most, s.length - 1, (i - 1) * l);
    let n = options.order;
    if (!n) { n = 1; let best = 0; for (let k = 1; k <= top; k++) { const fall = Math.log(s[k - 1] / Math.max(s[k], 1e-12 * s[0])); if (fall > best + 0.05) { best = fall; n = k; } } }
    if (n > (i - 1) * l) fail('input', `subspace: an order of ${n} wants more rows than ${i}`);
    const G = Array.from({ length: i * l }, (_, p) => Float64Array.from({ length: n }, (__, q) => left.at(p, q) * Math.sqrt(s[q])));
    let A = lstsqDense(G.slice(0, (i - 1) * l), G.slice(l)), forced = false;
    const wide = Math.max(...eigenvalues(A).map(Z.abs));
    if (wide >= 1) { A = scale(A, 0.9999 / wide); forced = true; }
    const Cm = G.slice(0, l);
    // With A and C known the output is linear in B, D, the start and the level.
    const columns = [], push = (f) => { const c = new Float64Array(N * l); for (let q = 0; q < l; q++) for (let t = 0; t < N; t++) c[q * N + t] = f[q][t]; columns.push(c); }, go = (x0, k, c) => { const out = Array.from({ length: l }, () => new Float64Array(N)); let x = x0; for (let t = 0; t < N; t++) { for (let q = 0; q < l; q++) { let v = 0; for (let e = 0; e < n; e++) v += Cm[q][e] * x[e]; out[q][t] = v; } x = mulVec(A, x); if (c) x[k] += c[t]; } return out; }, none = () => new Float64Array(n), blank = () => Array.from({ length: l }, () => new Float64Array(N));
    for (const c of U) for (let k = 0; k < n; k++) push(go(none(), k, c));
    if (direct) for (const c of U) for (let q = 0; q < l; q++) { const f = blank(); f[q] = c; push(f); }
    for (let k = 0; k < n; k++) { const x = none(); x[k] = 1; push(go(x, 0, null)); }
    for (let q = 0; q < l; q++) { const f = blank(); f[q].fill(1); push(f); }
    const target = new Float64Array(N * l);
    Y.forEach((c, q) => target.set(c, q * N));
    const fit = regress(columns, target), B = zeros(n, m), D = zeros(l, m);
    for (let c = 0; c < m; c++) for (let k = 0; k < n; k++) B[k][c] = fit.x[c * n + k] / us[c];
    if (direct) for (let c = 0; c < m; c++) for (let q = 0; q < l; q++) D[q][c] = (fit.x[m * n + c * l + q] * ys[q]) / us[c];
    const at = columns.length - l, vary = fit.variance * (l === 1 ? ys[0] ** 2 : 1);
    return new Model({ kind: 'subspace', dt, order: n, delay: 0, offset: { u: um, y: ym.map((v, q) => v + fit.x[at + q] * ys[q]) }, variance: vary, aic: N * l * Math.log(fit.variance) + 2 * (n * (m + l) + n * m), singular: s, system: ss(A, B, Cm.map((q, k) => q.map((v) => v * ys[k])), D, { dt }), trust: { samples: N, forced } });
}
export { subspace as n4sid };

/**
 * How many samples go by before the input is seen at the output: the first
 * coefficient of a long ARX model that stands `clear` (4) of its error. { samples, seconds,
 * impulse (the plant's first answers), error }, `samples` null where none does.
 */
export function deadTimeOf(u, y, { most = 30, dt = 1, clear = 4, na = 4 } = {}) {
    const [U, Y] = pairOf(u, y, 'deadTimeOf'), nb = Math.min(most + 1, Math.floor(U.length / 5) - na - 1);
    if (nb < 2) fail('input', `deadTimeOf: ${U.length} samples are too few`);
    // Data without noise leave nothing for terms beyond the plant's own: then with fewer.
    let m = null;
    for (let q = na; !m; q--) try { m = arx(U, Y, { na: q, nb, delay: 0, dt }); } catch (e) { if (e.kind !== 'singular' || q === 0) throw e; }
    const k = m.b.findIndex((b, i) => Math.abs(b) > clear * m.error.b[i]), knock = new Float64Array(nb);
    knock[0] = 1;
    return { samples: k < 0 ? null : k, seconds: k < 0 ? null : k * dt, impulse: rational(m.b, m.a, knock), error: Float64Array.from(m.error.b) };
}

/** How much later y shows what x does, between samples too: { seconds, samples, strength (-1 to 1, the correlation there) }. */
export function lagBetween(x, y, { rate = 1, most = null } = {}) {
    const [a, b] = pairOf(x, y, 'lagBetween'), c = without(a, mean(a)), d = without(b, mean(b)), reach = most ? Math.ceil(most * rate) : Math.floor(a.length / 2), { lags, values } = correlate(c, d, { most: reach }), size = Math.sqrt(energy(c) * energy(d)) || 1;
    let k = 0;
    for (let i = 1; i < values.length; i++) if (Math.abs(values[i]) > Math.abs(values[k])) k = i;
    const s = Math.sign(values[k]), [at] = k > 0 && k < values.length - 1 ? vertex(s * values[k - 1], s * values[k], s * values[k + 1]) : [0];
    return { seconds: (lags[k] + at) / rate, samples: lags[k] + at, strength: values[k] / size };
}

// --- whether to believe it --------------------------------------------------------------------------------

/**
 * A model against data, best not that it was made from: { fit (100 is exact, 0 no better than the
 * mean, from the input alone), ahead (the same one step ahead), white (the errors hold nothing more to be
 * predicted from themselves), whole (nor from the input: what the plant does is all in the model), problems, text, figure }.
 */
export function validate(model, u, y, { lags = 20, sure = 0.99 } = {}) {
    const one = typeof y[0] === 'number', Y = channels(y), sim = one ? [model.simulate(u, y)] : model.simulate(u, y), ahead = one ? [model.predict(u, y)] : sim, score = (z) => mean(Y.map((c, i) => 100 * (1 - Math.sqrt(energy(c.map((v, t) => v - z[i][t])) / (energy(without(c, mean(c))) || 1))))), fit = score(sim), next = score(ahead), problems = [];
    const e = Y[0].map((v, t) => v - ahead[0][t]).subarray(model.kind === 'arx' ? Math.max(model.a.length, model.delay + model.b.length) : 0), N = e.length, bound = normal().at(1 - (1 - sure) / 2) / Math.sqrt(N), m = Math.min(lags, Math.floor(N / 4)), self = variance(e) > 0 ? autocorrelation(e, { lags: m }) : new Float64Array(m + 1), U = channels(u)[0].slice(-N), size = Math.sqrt(variance(U) * variance(e)) * N || 1;
    const across = correlate(without(U, mean(U)), without(e, mean(e)), { most: m }), cross = across.values.map((v) => v / size), out = (list) => list.filter((v) => Math.abs(v) > bound).length, chance = (n) => Math.max(1, Math.ceil(n * (1 - sure) + 2 * Math.sqrt(n * (1 - sure))));
    // The input's own memory widens the spread of the cross terms.
    const memory = variance(U) > 0 ? autocorrelation(U, { lags: m }) : self, wide = Math.sqrt(Math.max(1, 1 + 2 * memory.reduce((s, v, k) => (k ? s + v * self[k] : s), 0)));
    // Errors of rounding only are not looked into.
    const nothing = variance(e) <= 1e-16 * variance(Y[0]), white = nothing || out(self.subarray(1)) <= chance(m), past = cross.filter((_, i) => across.lags[i] >= 0), whole = nothing || past.filter((v) => Math.abs(v) > bound * wide).length <= chance(m + 1);
    if (fit < 50) problems.push(`From the input alone it explains ${say(Math.max(0, fit), 2)}% of the output's swing`);
    if (!whole) problems.push('The errors still follow the input: the order or the dead time is wrong, or the plant is not linear');
    if (!white && model.kind === 'arx') problems.push('The errors follow each other: the noise is not of the kind an ARX model takes it for, so its standard errors are too small');
    if (!model.system.stable) problems.push('The model is not stable');
    if (model.trust.forced) problems.push('A pole came out unstable and was moved inside');
    return {
        fit, ahead: next, white, whole, problems, residuals: e, bound,
        text: `It explains ${say(fit)}% of the output from the input alone${model.kind === 'arx' ? `, ${say(next)}% one step ahead` : ''}. ${problems.length ? `${problems.join('. ')}.` : 'What it leaves over does not follow the input.'}`,
        figure(options) {
            const t = Float64Array.from(Y[0], (_, k) => k * model.dt), k = Float64Array.from(self, (_, i) => i), b = [level(bound), level(-bound)];
            return stack([
                panel([{ name: 'measured', x: t, y: Y[0] }, { name: 'model', x: t, y: sim[0] }], { x: 'Time (s)', y: 'Output', title: `From the input alone: ${say(fit)}%` }),
                panel([{ name: 'errors with themselves', x: k.subarray(1), y: self.subarray(1) }], { x: 'Lag (samples)', y: 'Errors with themselves', marks: b }),
                panel([{ name: 'errors with the input', x: Float64Array.from(across.lags), y: cross }], { x: 'Lag (samples)', y: 'Errors with the input', marks: b }),
            ], options);
        },
    };
}

/**
 * The simplest model that explains data it was not made from about as well as any:
 * ARX, output error and subspace models of orders 1 to `most` (4), with the dead time found first (or
 * `delay` in samples), fitted on all but the last `held` (a third) and judged on that. Then `best` is
 * fitted again on everything. Gives { best, tried: [{ kind, order, fit }], delay, check, text, figure }.
 */
export function identify(u, y, options = {}) {
    only('identify', options, ['dt', 'rate', 'held', 'most', 'delay', 'kinds']);
    const dt = options.dt || (options.rate ? 1 / options.rate : 1), { held = 1 / 3, most = 4, kinds = ['arx', 'output error', 'subspace'] } = options, [U, Y] = pairOf(u, y, 'identify'), cut = Math.floor(U.length * (1 - held)), a = [U.subarray(0, cut), Y.subarray(0, cut)], b = [U.subarray(cut), Y.subarray(cut)];
    if (b[0].length < 20 || a[0].length < 60) fail('input', `identify: ${U.length} samples are too few to hold some back`);
    if (variance(b[0]) === 0) fail('input', 'identify: the input does not change in the part held back; give `held` so that it does');
    const seen = options.delay ?? deadTimeOf(...a, { dt, most: Math.min(30, Math.floor(cut / 12)) }).samples, delay = seen ?? 1, make = { arx: (n, d) => arx(...d, { na: n, nb: n, delay, dt }), 'output error': (n, d) => outputError(...d, { nf: n, nb: n, delay, dt }), subspace: (n, d) => subspace(...d, { order: n, dt, direct: delay === 0 }) }, tried = [];
    for (const kind of kinds) { if (!make[kind]) fail('input', `identify: no kind "${kind}"; there are ${Object.keys(make).join(', ')}`); for (let n = 1; n <= most; n++) {
        // A model that cannot be made of these data is only one that is out of the running.
        try { const m = make[kind](n, a), v = validate(m, ...b); if (Number.isFinite(v.fit) && m.system.stable) tried.push({ kind, order: n, fit: v.fit, whole: v.whole, model: m }); } catch (e) { if (!e.kind) throw e; tried.push({ kind, order: n, fit: -Infinity, why: e.message }); }
    } }
    const good = tried.filter((q) => q.model).sort((p, q) => q.fit - p.fit);
    if (!good.length) fail('diverged', `identify: no model could be made: ${tried.map((q) => q.why).find(Boolean) || 'all were unstable'}`);
    // Within a fiftieth of what the best leaves over, the lower order is the better.
    const top = good[0].fit, pick = good.filter((q) => q.fit >= top - Math.max(0.3, 0.02 * (100 - top))).sort((p, q) => p.order - q.order || q.fit - p.fit)[0], check = validate(pick.model, ...b);
    let best = pick.model;
    try { const all = make[pick.kind](pick.order, [U, Y]); if (all.system.stable) best = all; } catch (e) { if (!e.kind) throw e; }
    return {
        best, tried, delay, check,
        text: `${best.text} On the last ${say(held * 100, 2)}% of the record, which it had not seen: ${check.text}${seen === null ? ' No clear answer to the input was found when the dead time was looked for.' : ''}`,
        figure: (o) => check.figure(o),
    };
}
