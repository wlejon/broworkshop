// lib/signal/time.js — what a signal does in time: its envelope and momentary
// frequency (Hilbert), how it repeats (autocorrelation, period), what is in it
// at each time and scale (Morlet wavelets), and samples brought to even times.
//
//   envelope(x, { rate }).envelope;
//   period(x, { rate });                   // { period, frequency, strength } or null
//   wavelets(x, { rate, from: 1, to: 200 }).figure();
//   evenly(t, x).x;                        // uneven or broken samples, on an even grid

import { detrend, energy, fail, mean, median, only, quantile, rateOf, samples, say, vertex } from './common.js';
import { goodLength, planFor, realPlanFor } from './fft.js';
import { lines, mapFigure } from './plots.js';

/** The analytic signal { re, im }: x, and x with every part of it turned back a quarter. */
export function hilbert(x) {
    const v = samples(x), n = v.length, re = Float64Array.from(v), im = new Float64Array(n), P = planFor(n);
    P.run(re, im);
    // Twice what turns forward, nothing of what turns back.
    for (let k = 1; k < n; k++) { const g = 2 * k < n ? 2 : 2 * k === n ? 1 : 0; re[k] *= g; im[k] *= g; }
    P.back(re, im);
    return { re, im };
}

/**
 * How large x swings at each time: { envelope, phase (radians, unwrapped),
 * frequency (Hz, between samples) }. It means something for one band at a time: filter
 * first. `mean: false` leaves the mean in.
 */
export function envelope(x, { rate = 1, mean: out = true } = {}) {
    const { re, im } = hilbert(out ? detrend(samples(x)) : x), n = re.length, size = new Float64Array(n), phase = new Float64Array(n), frequency = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        size[i] = Math.hypot(re[i], im[i]);
        let a = Math.atan2(im[i], re[i]);
        if (i) a += 2 * Math.PI * Math.round((phase[i - 1] - a) / (2 * Math.PI));
        phase[i] = a;
    }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); frequency[i] = b > a ? ((phase[b] - phase[a]) / (b - a)) * (rate / (2 * Math.PI)) : 0; }
    return { envelope: size, phase, frequency };
}

/** x against itself `lags` later, 1 at lag 0; `unbiased` makes up for there being fewer pairs at long lags. */
export function autocorrelation(x, { lags = null, unbiased = false } = {}) {
    const v = detrend(samples(x)), n = v.length, m = Math.min(n - 1, lags ?? n - 1), N = goodLength(n + m + 1), P = realPlanFor(N), re = new Float64Array(P.bins), im = new Float64Array(P.bins), y = new Float64Array(N), all = energy(v);
    if (!(all > 0)) fail('input', 'autocorrelation: the signal never changes');
    y.set(v);
    P.run(y, re, im);
    for (let k = 0; k < P.bins; k++) { re[k] = re[k] ** 2 + im[k] ** 2; im[k] = 0; }
    P.back(re, im, y);
    return Float64Array.from({ length: m + 1 }, (_, k) => (y[k] / all) * (unbiased ? n / (n - k) : 1));
}

/**
 * After how long x repeats, whatever its shape: the first lag at which it is
 * nearly as like itself as at any other: { period (s), frequency, strength (1 for an
 * exact repeat), lag }, or null where nothing repeats by `least` (0.4).
 */
export function period(x, { rate = 1, shortest = 2 / rate, longest = null, least = 0.4 } = {}) {
    rateOf(rate);
    const v = detrend(samples(x, 'the signal', 8), 'line'), n = v.length, most = Math.min(Math.floor(n / 2), longest ? Math.ceil(longest * rate) + 2 : n), e = energy(v);
    if (!(e > 0)) return null;
    // McLeod's measure: twice the product over the energies of the two parts that lie on each other.
    const r = autocorrelation(v, { lags: most }), m = new Float64Array(most + 1);
    let both = 2 * e;
    for (let k = 0; k <= most; k++) { if (k) both -= v[k - 1] ** 2 + v[n - k] ** 2; m[k] = both > 0 ? (2 * r[k] * e) / both : 0; }
    let k = 1;
    while (k < most && m[k] > 0) k++;
    const tops = [];
    // The best of each stretch above zero.
    for (let i = Math.max(k, Math.floor(shortest * rate)); i < most; i++) {
        if (m[i] <= 0) continue;
        let best = i;
        while (i < most && m[i] > 0) { if (m[i] > m[best]) best = i; i++; }
        if (best < most && m[best] >= m[best - 1] && m[best] >= m[best + 1]) tops.push(best);
    }
    if (!tops.length) return null;
    const high = Math.max(...tops.map((i) => m[i])), at = tops.find((i) => m[i] >= 0.85 * high);
    if (high < least) return null;
    // Read again at the last repeat that is as good, which parts the error by how many there are.
    let [d, strength] = vertex(m[at - 1], m[at], m[at + 1]), lag = at + d;
    for (let c = 2; c * lag + 1 < most; c++) {
        const near = Math.round(c * lag), w = Math.max(1, Math.floor(lag / 8));
        let b = near;
        for (let i = Math.max(1, near - w); i <= Math.min(most - 1, near + w); i++) if (m[i] > m[b]) b = i;
        if (m[b] < 0.8 * strength || m[b] < m[b - 1] || m[b] < m[b + 1]) break;
        lag = (b + vertex(m[b - 1], m[b], m[b + 1])[0]) / c;
    }
    return { period: lag / rate, frequency: rate / lag, strength: Math.min(1, strength), lag };
}

/**
 * Morlet's wavelets: for each frequency, evenly on a logarithm (`voices` to an
 * octave), how large x swings there at each time: { t, f, amplitude (a list by time for each f),
 * phase, edge (for each f, how many seconds at either end are not to be trusted) }. A
 * sine of height A has amplitude A at its frequency. `cycles` (6) more are finer
 * in frequency and coarser in time.
 */
export function wavelets(x, options = {}) {
    only('wavelets', options, ['rate', 'from', 'to', 'voices', 'cycles', 'phase']);
    const { rate = 1, voices = 12, cycles = 6 } = options, v = detrend(samples(x, 'the signal', 16)), n = v.length, { to = rate / 2.5, from = (4 * rate) / n } = options;
    if (!(from > 0 && to > from && to <= rate / 2)) fail('input', `wavelets: from ${say(from)} to ${say(to)} Hz, sampled at ${say(rate)}`);
    const count = Math.floor(Math.log2(to / from) * voices + 1e-9) + 1, f = Float64Array.from({ length: count }, (_, k) => from * 2 ** (k / voices));
    // Room at the end, so that one end does not reach round to the other.
    const N = goodLength(n + Math.min(n, Math.ceil((3 * cycles * rate) / (2 * Math.PI * from)))), P = planFor(N), re = new Float64Array(N), im = new Float64Array(N), a = new Float64Array(N), b = new Float64Array(N), amplitude = [], phase = options.phase ? [] : null;
    re.set(v);
    P.run(re, im);
    for (let q = 0; q < count; q++) {
        a.fill(0); b.fill(0);
        const s = cycles / f[q], lo = Math.max(1, Math.floor(((cycles - 7) / s / rate) * N)), hi = Math.min(Math.floor((N - 1) / 2), Math.ceil(((cycles + 7) / s / rate) * N));
        for (let k = lo; k <= hi; k++) { const g = 2 * Math.exp(-0.5 * (((s * k * rate) / N) - cycles) ** 2); a[k] = re[k] * g; b[k] = im[k] * g; }
        P.back(a, b);
        amplitude.push(Float64Array.from({ length: n }, (_, i) => Math.hypot(a[i], b[i])));
        if (phase) phase.push(Float64Array.from({ length: n }, (_, i) => Math.atan2(b[i], a[i])));
    }
    const t = Float64Array.from({ length: n }, (_, i) => i / rate);
    return {
        t, f, amplitude, phase, edge: f.map((h) => (Math.SQRT2 * cycles) / (2 * Math.PI * h)),
        figure: (more = {}) => {
            // Turned to a list by frequency for each time that is drawn.
            const W = Math.min(n, 700), at = Array.from({ length: W }, (_, c) => Math.floor((c * n) / W));
            return mapFigure({ t: Float64Array.from(at, (i) => t[i]), f, values: at.map((i) => Float64Array.from(amplitude, (r) => r[i])), label: 'Amplitude', log: true }, { title: 'Wavelets', ...more });
        },
    };
}

/**
 * Samples at uneven times, or with gaps, brought to an even `rate` (that of the
 * middle step) by straight lines: { x, rate, start, step, gaps: [{ from, to }] (where more than
 * `gap` steps were missing, so what is there was made up), dropped (samples that were not numbers or
 * not later than the one before) }.
 */
export function evenly(t, x, { rate = null, gap = 3 } = {}) {
    if (!t || !x || t.length !== x.length) fail('input', `evenly: ${t && t.length} times and ${x && x.length} values`);
    const T = [], X = [];
    for (let i = 0; i < t.length; i++) if (Number.isFinite(t[i]) && Number.isFinite(x[i]) && (!T.length || t[i] > T[T.length - 1])) { T.push(t[i]); X.push(x[i]); }
    if (T.length < 2) fail('input', 'evenly: fewer than two samples are of any use');
    const steps = Float64Array.from({ length: T.length - 1 }, (_, i) => T[i + 1] - T[i]), step = rate ? 1 / rate : median(steps), n = Math.floor((T[T.length - 1] - T[0]) / step + 1e-6) + 1, out = new Float64Array(n), gaps = [];
    for (let i = 0; i < steps.length; i++) if (steps[i] > gap * step) gaps.push({ from: T[i], to: T[i + 1] });
    for (let i = 0, k = 0; i < n; i++) { const s = T[0] + i * step; while (k < T.length - 2 && T[k + 1] < s) k++; const u = Math.min(1, Math.max(0, (s - T[k]) / (T[k + 1] - T[k]))); out[i] = X[k] + u * (X[k + 1] - X[k]); }
    return { x: out, rate: 1 / step, start: T[0], step, gaps, dropped: t.length - T.length };
}

/** The level x swings about and how large, in windows of `width` seconds: { t, middle, low, high (10th to 90th of a hundred) }. */
export function levels(x, { rate = 1, width = x.length / rate / 100 } = {}) {
    const v = samples(x), w = Math.max(2, Math.round(width * rate)), n = Math.max(1, Math.floor(v.length / w)), of = (f) => Float64Array.from({ length: n }, (_, k) => f(v.subarray(k * w, k === n - 1 ? v.length : (k + 1) * w))), t = Float64Array.from({ length: n }, (_, k) => ((k + 0.5) * w) / rate);
    return { t, mean: of(mean), middle: of(median), low: of((q) => quantile(q, 0.1)), high: of((q) => quantile(q, 0.9)) };
}

/** x over time as a line. */
export const timeFigure = (x, { rate = 1, start = 0, unit = '', title = 'Signal', from = 0, to = Infinity, marks, ...options } = {}) => {
    const v = samples(x), a = Math.max(0, Math.floor(from * rate)), b = Math.min(v.length, Math.ceil(to * rate) + 1);
    return lines([{ name: 'signal', x: Float64Array.from({ length: b - a }, (_, i) => start + (a + i) / rate), y: v.subarray(a, b) }], { x: 'Time (s)', y: unit ? `Level (${unit})` : 'Level', title, marks }, options);
};
