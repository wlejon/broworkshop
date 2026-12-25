// lib/signal/pid.js — PID controllers: one to be run, with limits and an
// integral that does not wind up; a dozen rules to begin from; and one tuned by
// trying it against what is asked.
//
//   const c = new Pid({ kp: 2, ti: 5, td: 0.5, dt: 0.1, low: 0, high: 100 });
//   u = c.step(wanted, measured);                      // once every dt
//   rules({ gain: 2, tau: 10, delay: 2 }, 'PID');       // { 'ziegler-nichols': { kp, ti, td }, simc: ..., ... }
//   const best = tunePid(G, { delay: 0.5, overshoot: 0.05, sensitivity: 1.6, low: 0, high: 10 });
//   best.text;  best.controller();  best.figure();

import { pid, tf } from '/lib/model/control.js';
import { leastSquares } from '/lib/model/num/nlp.js';
import { fail, only, samples, say, sayTime } from './common.js';
import { sayInfo, simulate } from './loop.js';
import { discretize, margins, span, withDelay } from './systems.js';
import { C } from '/lib/model/num/dense.js';

/**
 * A PID controller sampled every `dt`: gains as { kp, ki, kd }, or { kp, ti, td }
 * in seconds. The derivative is of the measurement, through a lag of `filter` seconds (a
 * tenth of td); `weight` is the share of the reference the proportional part sees
 * (1: quick, 0: gentle); `low`, `high` and `rate` (a second) are what the actuator can do. Where a
 * limit holds the output back, the integral is led back to match it, in `track` seconds.
 */
export class Pid {
    constructor(options) {
        only('Pid', options, ['kp', 'ki', 'kd', 'ti', 'td', 'dt', 'filter', 'weight', 'low', 'high', 'rate', 'track', 'bias']);
        const { kp, dt, ti = Infinity, td = 0, weight = 1, low = -Infinity, high = Infinity, rate = Infinity, bias = 0 } = options;
        if (!Number.isFinite(kp) || !(dt > 0)) fail('input', 'Pid: kp and dt (seconds between steps) are needed');
        this.kp = kp; this.ki = options.ki ?? kp / ti; this.kd = options.kd ?? kp * td;
        this.dt = dt; this.weight = weight; this.low = low; this.high = high; this.rate = rate; this.bias = bias;
        const D = this.kp ? Math.abs(this.kd / this.kp) : 0, I = this.ki ? Math.abs(this.kp / this.ki) : Infinity;
        this.filter = options.filter ?? D / 10;
        this.track = options.track ?? (D > 0 && I < Infinity ? Math.sqrt(D * I) : I);
        this.reset();
    }
    reset(integral = 0) { this.integral = integral; this.slope = 0; this.was = null; this.out = null; return this; }
    /** The output for this sample. */
    step(wanted, measured) {
        const { kp, ki, kd, dt } = this, e = wanted - measured;
        if (this.was === null) this.was = measured;
        this.slope = (this.filter * this.slope - kd * (measured - this.was)) / (this.filter + dt);
        this.was = measured;
        const free = this.bias + kp * (this.weight * wanted - measured) + this.integral + this.slope;
        let u = Math.min(this.high, Math.max(this.low, free));
        if (this.out !== null && this.rate < Infinity) u = Math.min(this.out + this.rate * dt, Math.max(this.out - this.rate * dt, u));
        if (ki) this.integral += ki * e * dt + (u - free) * Math.min(1, dt / (this.track || dt));
        this.out = u;
        return u;
    }
    /** What it is without limits, as a transfer function in s (from the error, as if `weight` were 1). */
    get system() { return pid(this.kp, this.ki, this.kd, 1 / Math.max(this.filter, this.dt / 2)); }
}

/**
 * The plant { gain, tau, delay } (gain e^(-delay s) / (tau s + 1)) nearest an answer to a step,
 * from its times and values (`size` of the step, given at `at`), or nearest a System's own answer. With
 * `error` for each, and `rest`, the root mean square of what it leaves.
 */
export function firstOrder(t, y = null, { size = 1, at = 0, delay = 0 } = {}) {
    if (y === null) {
        const G = t;
        if (!G.stable) fail('input', 'firstOrder: the plant does not come to rest after a step; tune it by its ultimate gain, or by tunePid');
        const s = G.step(G.span(), 1500), m = firstOrder(s.t, s.y);
        return { ...m, delay: m.delay + delay };
    }
    const T = samples(t, 'the times', 8), v = samples(y, 'the answer', 8), n = T.length, tail = Math.max(1, Math.floor(n / 20));
    let start = 0, count = 0, end = 0;
    for (let i = 0; i < n; i++) if (T[i] <= at) { start += v[i]; count++; }
    start = count ? start / count : v[0];
    for (let i = n - tail; i < n; i++) end += v[i] / tail;
    const cross = (p) => { for (let i = 1; i < n; i++) if (T[i] >= at && (v[i] - start) / (end - start) >= p) return T[i] - at; return T[n - 1] - at; };
    if (Math.abs(end - start) < 1e-12) fail('input', 'firstOrder: the answer ends where it began');
    // Where it has come 28.3 and 63.2 parts of a hundred of the way says the rest.
    const t1 = cross(0.283), t2 = cross(0.632), tau = Math.max(1.5 * (t2 - t1), (T[n - 1] - at) * 1e-4), L = Math.max(0, t2 - tau);
    const fit = leastSquares((p, r) => { for (let i = 0; i < n; i++) { const s = T[i] - at - p[2]; r[i] = p[3] + (s > 0 ? p[0] * size * -Math.expm1(-s / p[1]) : 0) - v[i]; } }, [(end - start) / size, tau, L, start], { count: n, names: ['gain', 'tau', 'delay', 'start'], lower: [-Infinity, 1e-9, 0, -Infinity], tol: 1e-8 });
    return { gain: fit.x[0], tau: fit.x[1], delay: fit.x[2] + delay, start: fit.x[3], error: { gain: fit.error[0], tau: fit.error[1], delay: fit.error[2] }, rest: Math.sqrt((2 * fit.cost) / n) };
}

/** The gain at which the loop just swings, and how long a swing is: { gain, period, w }, or null where no gain does it. */
export function ultimate(G, { delay = 0 } = {}) { const m = margins(G, { delay }); return m.gainAt && m.gain > 0 && Number.isFinite(m.gain) ? { gain: m.gain, period: (2 * Math.PI) / m.gainAt, w: m.gainAt } : null; }

// Each from { K, T, L } (first order with dead time) or { Ku, Tu }; Infinity stands for no integral.
const BY_STEP = {
    'ziegler-nichols': { P: ({ K, T, L }) => [T / (K * L)], PI: ({ K, T, L }) => [(0.9 * T) / (K * L), L / 0.3], PID: ({ K, T, L }) => [(1.2 * T) / (K * L), 2 * L, 0.5 * L] },
    'cohen-coon': {
        P: ({ K, T, L }) => [(T / (K * L)) * (1 + L / T / 3)],
        PI: ({ K, T, L }) => { const r = L / T; return [(0.9 + r / 12) / (K * r), (L * (30 + 3 * r)) / (9 + 20 * r)]; },
        PID: ({ K, T, L }) => { const r = L / T; return [(4 / 3 + r / 4) / (K * r), (L * (32 + 6 * r)) / (13 + 8 * r), (4 * L) / (11 + 2 * r)]; },
    },
    simc: { PI: ({ K, T, L }) => [T / (K * 2 * L), Math.min(T, 8 * L)] },
    imc: { PI: ({ K, T, L }) => { const l = Math.max(1.7 * L, 0.2 * T); return [(T + L / 2) / (K * l), T + L / 2]; }, PID: ({ K, T, L }) => { const l = Math.max(0.8 * L, 0.2 * T); return [(T + L / 2) / (K * (l + L / 2)), T + L / 2, (T * L) / (2 * T + L)]; } },
    amigo: {
        PI: ({ K, T, L }) => [0.15 / K + (0.35 - (L * T) / (L + T) ** 2) * (T / (K * L)), 0.35 * L + (13 * L * T * T) / (T * T + 12 * L * T + 7 * L * L)],
        PID: ({ K, T, L }) => [(0.2 + (0.45 * T) / L) / K, ((0.4 * L + 0.8 * T) / (L + 0.1 * T)) * L, (0.5 * L * T) / (0.3 * L + T)],
    },
};
const BY_SWING = {
    'ziegler-nichols swing': { P: ({ Ku }) => [0.5 * Ku], PI: ({ Ku, Tu }) => [0.45 * Ku, Tu / 1.2], PID: ({ Ku, Tu }) => [0.6 * Ku, Tu / 2, Tu / 8] },
    'tyreus-luyben': { PI: ({ Ku, Tu }) => [Ku / 3.2, 2.2 * Tu], PID: ({ Ku, Tu }) => [Ku / 2.2, 2.2 * Tu, Tu / 6.3] },
    'no overshoot': { PID: ({ Ku, Tu }) => [0.2 * Ku, Tu / 2, Tu / 3] },
};
/**
 * What each rule gives, by its name: { kp, ti, td }. `plant` is { gain, tau, delay }, and with it or
 * alone { ultimate: { gain, period } }. Ziegler and Nichols's are lively (a quarter of
 * each swing is left at the next); simc, imc and amigo are calm.
 */
export function rules(plant, kind = 'PID') {
    const out = {}, { gain: K, tau: T, delay: L, ultimate: u } = plant, put = (set, a) => { for (const name in set) if (set[name][kind]) { const [kp, ti = Infinity, td = 0] = set[name][kind](a); out[name] = { kp, ti, td }; } };
    if (!['P', 'PI', 'PID'].includes(kind)) fail('input', `rules: P, PI or PID, not ${kind}`);
    if (K && T > 0 && L > 0) put(BY_STEP, { K, T, L });
    if (u) put(BY_SWING, { Ku: u.gain, Tu: u.period });
    if (!Object.keys(out).length) fail('input', 'rules: a plant is { gain, tau, delay } with some dead time, or { ultimate: { gain, period } }');
    return out;
}

/** The least of f near x, without slopes (Nelder and Mead). */
export function simplexSearch(f, x0, { step = 0.3, tol = 1e-4, most = 400 } = {}) {
    const n = x0.length, S = [Array.from(x0), ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? step : 0)))].map((x) => ({ x, v: f(x) }));
    let used = n + 1;
    while (used < most) {
        S.sort((a, b) => a.v - b.v);
        const [best, worst] = [S[0], S[n]], wide = Math.max(...S.map((s) => Math.max(...s.x.map((v, j) => Math.abs(v - best.x[j])))));
        if (wide < tol) break;
        const mid = x0.map((_, j) => S.slice(0, n).reduce((s, q) => s + q.x[j], 0) / n), at = (k) => { const x = mid.map((m, j) => m + k * (worst.x[j] - m)); used++; return { x, v: f(x) }; };
        const r = at(-1);
        if (r.v < best.v) { const e = at(-2); S[n] = e.v < r.v ? e : r; } else if (r.v < S[n - 1].v) S[n] = r; else {
            const c = r.v < worst.v ? at(-0.5) : at(0.5);
            if (c.v < Math.min(r.v, worst.v)) S[n] = c; else for (let i = 1; i <= n; i++) { S[i].x = S[i].x.map((v, j) => best.x[j] + (v - best.x[j]) / 2); S[i].v = f(S[i].x); used++; }
        }
    }
    S.sort((a, b) => a.v - b.v);
    return { x: S[0].x, value: S[0].v, used };
}

/** A loop of one input and one output in flat arrays, for trying thousands of controllers. */
function quick(G, dt, N, late, step, push, c) {
    const S = G.dt ? G.ss : discretize(G, dt), n = S.A.length, A = new Float64Array(n * n), B = Float64Array.from(S.B, (r) => r[0]), Cm = Float64Array.from(S.C[0]), d = S.D[0][0];
    S.A.forEach((r, i) => A.set(r, i * n));
    const x = new Float64Array(n), z = new Float64Array(n), line = new Float64Array(late + 1);
    return (options) => {
        const p = new Pid({ ...c, ...options, dt }), half = N >> 1;
        x.fill(0); line.fill(0);
        let cost = 0, top = 0, last = 0, acting = 0, moved = 0, before = 0;
        for (let k = 0; k < N; k++) {
            let y = d * acting;
            for (let i = 0; i < n; i++) y += Cm[i] * x[i];
            if (!(Math.abs(y) < 1e6 * Math.abs(step))) return null;
            const e = Math.abs(step - y), u = p.step(step, y);
            cost += e; moved += Math.abs(u - before); before = u;
            if (k < half) { if (y / step > top) top = y / step; if (e > 0.02 * Math.abs(step)) last = k + 1; }
            line[k % (late + 1)] = u;
            acting = (k >= late ? line[(k - late) % (late + 1)] : 0) + (k >= half ? push : 0);
            for (let i = 0; i < n; i++) { let s = B[i] * acting; for (let j = 0; j < n; j++) s += A[i * n + j] * x[j]; z[i] = s; }
            x.set(z);
        }
        return { cost: (cost * dt) / Math.abs(step), overshoot: Math.max(0, top - 1), settle: last * dt, moved, left: Math.abs(before) };
    };
}

/**
 * A PID (or 'PI', 'P': `kind`) for the plant G (a System with one input and output, plus `delay` s of
 * dead time), by trying: the least error after a step of the reference and then a push at the plant's
 * input, so long as the overshoot (0.1: a part of the step), the greatest sensitivity (1.7) and, if given, the
 * time to settle hold. `step` (1) and `push` (half the step's input) say how large they are, which
 * counts with limits `low` and `high`. Gives { kp, ki, kd, ti, td, filter, weight, met, misses,
 * margins, run, controller(more), text, figure }.
 */
export function tunePid(G, options = {}) {
    only('tunePid', options, ['delay', 'kind', 'overshoot', 'sensitivity', 'settle', 'low', 'high', 'rate', 'step', 'push', 'dt', 'end', 'start']);
    const { delay = 0, kind = 'PID', overshoot = 0.1, sensitivity = 1.7, settle = null, low = -Infinity, high = Infinity, rate = Infinity, step = 1 } = options;
    if (!G.siso) fail('input', 'tunePid: one input and one output; pick them with channel(output, input)');
    if (!['P', 'PI', 'PID'].includes(kind)) fail('input', `tunePid: P, PI or PID, not ${kind}`);
    const g = G.tf, swing = ultimate(g, { delay }), still = g.stable && Math.abs(g.dcGain) > 1e-12, model = still ? firstOrder(g, null, { delay }) : null;
    // How long to watch: some of the slower of the plant's times and the loop's.
    const [, fastest] = span(g, delay), slow = model ? model.tau + model.delay : swing ? 3 * swing.period : 1e3 / fastest, end = options.end || (settle ? Math.max(6 * settle, 6 * (delay + slow)) : 12 * (delay + slow));
    let dt = options.dt || g.dt || Math.min(end / 2000, slow / 50);
    if (!options.dt && !g.dt) { dt = Math.max(dt, end / 20000); if (delay) dt = delay / Math.ceil(delay / dt); }
    const late = Math.round(delay / dt), N = Math.floor(end / dt), sign = still ? Math.sign(g.dcGain) : swing ? 1 : Math.sign(g.num[0]), push = options.push ?? (still ? (0.5 * step) / g.dcGain : 0.5 * step * (swing ? swing.gain : 1) * 0.1), run = quick(g, dt, N, late, step, push, { low, high, rate });
    // The plant's answer over frequency once, and each controller's times it.
    const [a, b] = span(g, delay), top = Math.min(b, Math.PI / dt), W = Float64Array.from({ length: 400 }, (_, k) => Math.max(a, top * 1e-7) * (top / Math.max(a, top * 1e-7)) ** (k / 399)), H = Array.from(W, (w) => withDelay(g, w, delay + (g.dt ? 0 : dt / 2)));
    const peak = ({ kp, ti, td }) => { let s = 0; const f = Math.max(td / 10, dt / 2); for (let k = 0; k < 400; k++) { const w = W[k], q = C.div([0, td * w], [1, f * w]), c = [kp * (1 + q[0]), kp * (q[1] - (ti < Infinity ? 1 / (ti * w) : 0))], l = C.mul(H[k], c), v = 1 / Math.hypot(1 + l[0], l[1]); if (v > s) s = v; } return s; };
    const read = (v) => ({ kp: sign * Math.exp(v[0]), ti: kind === 'P' ? Infinity : Math.exp(v[1]), td: kind === 'PID' ? Math.exp(v[2]) : 0, weight: kind === 'P' ? 1 : 1 / (1 + Math.exp(-v[v.length - 1])) });
    const over = (v, limit, scale) => Math.max(0, (v - limit) / scale);
    let unit = null;
    const cost = (v) => {
        const c = read(v), r = run(c);
        if (!r) return 1e9;
        if (unit === null) unit = r.cost || 1;
        const s = peak(c), miss = over(r.overshoot, overshoot, 0.05) + over(s, sensitivity, 0.2) + (settle ? over(r.settle, settle, 0.2 * settle) : 0);
        // The way the input runs to and fro counts a little, so that nothing is gained by shaking.
        return r.cost / unit + 0.002 * (r.moved / (Math.abs(push) + r.left || 1)) + 4 * miss + (miss > 0 ? 0.5 : 0);
    };
    const starts = [], from = (r) => { if (r && Math.abs(r.kp) > 0 && Number.isFinite(r.kp)) { const v = [Math.log(Math.abs(r.kp))]; if (kind !== 'P') v.push(Math.log(r.ti < Infinity ? r.ti : 4 * slow)); if (kind === 'PID') v.push(Math.log(r.td > 0 ? r.td : slow / 20)); if (kind !== 'P') v.push(1); starts.push(v); } };
    from(options.start);
    if (model) { const m = { gain: Math.abs(model.gain), tau: model.tau, delay: Math.max(model.delay, 0.05 * model.tau, dt) }, r = rules(m, kind === 'P' ? 'P' : kind); for (const name in r) from(r[name]); }
    if (swing) { const r = rules({ ultimate: swing }, kind); for (const name in r) from(r[name]); }
    // Without a model a wide net: gains by what the plant does at a few of its frequencies.
    if (!model || !starts.length) for (const k of [0.3, 1, 3]) { const w = k / slow, at = C.abs(g.freq(w)); from({ kp: 1 / at, ti: 5 / w, td: 1 / w }); from({ kp: 3 / at, ti: 10 / w, td: 2 / w }); }
    const tried = starts.map((v) => ({ v, c: cost(v) })).sort((p, q) => p.c - q.c).slice(0, 3);
    if (!tried.length || tried[0].c >= 1e9) fail('diverged', 'tunePid: no controller tried keeps the loop together; give a `start` { kp, ti, td } that does, or a longer `end`');
    let best = null;
    for (const s of tried) { let r = simplexSearch(cost, s.v, { step: 0.5, most: 250 }); r = simplexSearch(cost, r.x, { step: 0.15, most: 200 }); if (!best || r.value < best.value) best = r; }
    const c = read(best.x), settings = { kp: c.kp, ti: c.ti, td: c.td, filter: Math.max(c.td / 10, 0), weight: c.weight, low, high, rate }, r = run(c), s = peak(c), m = margins(g.dt ? discretize(new Pid({ ...settings, dt }).system, dt, 'tustin').tf.times(g) : new Pid({ ...settings, dt }).system.times(g), { delay: delay + (g.dt ? 0 : dt / 2) });
    const misses = [];
    if (r.overshoot > overshoot * 1.02 + 1e-3) misses.push(`It overshoots by ${say(100 * r.overshoot)}%, where ${say(100 * overshoot)}% was asked`);
    if (s > sensitivity * 1.02) misses.push(`Sensitivity rises to ${say(s)}, where ${say(sensitivity)} was asked`);
    if (settle && r.settle > settle * 1.02) misses.push(`It settles in ${sayTime(r.settle)}, where ${sayTime(settle)} was asked`);
    if (!m.stable) misses.push('Without limits the loop is not stable');
    const controller = (more = {}) => new Pid({ ...settings, dt, ...more });
    let whole = null;
    return {
        kp: c.kp, ti: c.ti, td: c.td, ki: c.kp / c.ti, kd: c.kp * c.td, filter: settings.filter, weight: c.weight, dt, met: !misses.length, misses, margins: m, overshoot: r.overshoot, settle: r.settle, controller,
        /** The step, and half way the push, as simulated. */
        get run() { return whole || (whole = simulate({ plant: g, controller: controller(), reference: step, disturbance: (t) => (t >= (N >> 1) * dt ? push : 0), end, dt, delay: late * dt, low, high })); },
        text: `kp ${say(c.kp)}${c.ti < Infinity ? `, ti ${sayTime(c.ti)}` : ''}${c.td ? `, td ${sayTime(c.td)}` : ''}${kind === 'P' ? '' : `, ${say(100 * c.weight, 2)}% of the reference in the proportional part`}, every ${sayTime(dt)}. ${misses.length ? `${misses.join('. ')}.` : `It meets what was asked: overshoot ${say(100 * r.overshoot, 2)}%, settled after ${sayTime(r.settle)}, sensitivity ${say(s)}.`}`,
        figure(more) { return this.run.figure({ title: 'A step, and then a push', ...more }); },
    };
}
/** `sayInfo(run.info)`: rise, settling and overshoot as a sentence. */
export { sayInfo };
/** The transfer function { gain, tau, delay } stands for, without its dead time. */
export const lag = ({ gain, tau }) => tf([gain], [tau, 1]);
