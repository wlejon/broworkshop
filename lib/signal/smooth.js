// lib/signal/smooth.js — smoothing that keeps shapes, and other rates:
// Savitzky and Golay's moving polynomials, with slopes; running medians;
// resampling by whole ratios.
//
//   savitzkyGolay(x, { width: 21, order: 3, derivative: 1, rate });   // the slope, smoothed
//   runningMedian(x, 5);                                          // spikes gone, steps kept
//   resample(x, 3, 2);  resampleTo(x, 44100, 48000);

import { eye, lstsqDense, zeros } from '/lib/model/num/dense.js';
import { fail, samples } from './common.js';
import { Filter } from './filter.js';
import { kaiserBeta } from './fir.js';
import { besselI0 } from './windows.js';

/**
 * The value (or a derivative) at each sample of the polynomial that fits the
 * `width` samples about it best. At the ends it is that of the last whole window.
 */
export function savitzkyGolay(x, { width = 11, order = 2, derivative = 0, rate = 1 } = {}) {
    const v = samples(x), n = v.length, m = (width - 1) / 2;
    if (!(width % 2 === 1 && width > order && derivative <= order)) fail('input', `savitzkyGolay: an odd width above the order, not ${width} for an order of ${order} and derivative ${derivative}`);
    if (n < width) fail('input', `savitzkyGolay: ${n} samples for a width of ${width}`);
    const J = zeros(width, order + 1);
    for (let i = 0; i < width; i++) for (let j = 0; j <= order; j++) J[i][j] = ((i - m) / (m || 1)) ** j;
    // Row j has the weights that give the polynomial's coefficient j.
    const P = lstsqDense(J, eye(width)), size = (rate / (m || 1)) ** derivative;
    const weights = (at) => { const u = at / (m || 1), w = new Float64Array(width); for (let j = derivative; j <= order; j++) { let c = u ** (j - derivative); for (let q = 0; q < derivative; q++) c *= j - q; for (let i = 0; i < width; i++) w[i] += c * P[j][i] * size; } return w; };
    const out = new Float64Array(n), mid = weights(0), put = (i, w, from) => { let s = 0; for (let k = 0; k < width; k++) s += w[k] * v[from + k]; out[i] = s; };
    for (let i = m; i < n - m; i++) put(i, mid, i - m);
    for (let i = 0; i < m; i++) { put(i, weights(i - m), 0); put(n - 1 - i, weights(m - i), n - width); }
    return out;
}

/** The median of the `width` samples about each; at the ends of as many as there are on both sides. */
export function runningMedian(x, width = 5) {
    const v = samples(x), n = v.length, m = (width - 1) / 2, out = new Float64Array(n);
    if (!(width % 2 === 1)) fail('input', `runningMedian: an odd width, not ${width}`);
    const list = [], find = (a) => { let lo = 0, hi = list.length; while (lo < hi) { const c = (lo + hi) >> 1; if (list[c] < a) lo = c + 1; else hi = c; } return lo; };
    let from = 0, to = -1;
    for (let i = 0; i < n; i++) {
        const r = Math.min(m, i, n - 1 - i);
        while (to < i + r) { const a = v[++to]; list.splice(find(a), 0, a); }
        while (from < i - r) list.splice(find(v[from++]), 1);
        out[i] = list[(list.length - 1) >> 1];
    }
    return out;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/**
 * x at `up` / `down` times its rate, by one filter that lets nothing fold back
 * (`attenuation` dB, 80). Sample k of the answer is at time k down / up of x's samples.
 */
export function resample(x, up, down, { attenuation = 80, zeros: half = 16 } = {}) {
    const v = samples(x), n = v.length;
    if (!(up >= 1 && down >= 1 && up === Math.floor(up) && down === Math.floor(down))) fail('input', `resample: by whole numbers, not ${up} / ${down}`);
    const g = gcd(up, down), p = up / g, q = down / g;
    if (p === q) return Float64Array.from(v);
    const big = Math.max(p, q), c = half * big, beta = kaiserBeta(attenuation), h = new Float64Array(2 * c + 1), I = besselI0(beta);
    // The filter's step ends where the lower of the two rates folds.
    const width = (attenuation - 7.95) / (14.357 * 2 * c), cut = Math.max(0.25 / big, 0.5 / big - width / 2);
    for (let k = -c; k <= c; k++) h[c + k] = (k ? Math.sin(2 * Math.PI * cut * k) / (Math.PI * k) : 2 * cut) * (besselI0(beta * Math.sqrt(1 - (k / c) ** 2)) / I) * p;
    // Every phase is made to pass a level as it is.
    for (let r = 0; r < p; r++) { let s = 0; for (let k = r; k < h.length; k += p) s += h[k]; for (let k = r; k < h.length; k += p) h[k] /= s; }
    const m = Math.ceil((n * p) / q), out = new Float64Array(m), at = (i) => (i < 0 ? 2 * v[0] - v[Math.min(n - 1, -i)] : i >= n ? 2 * v[n - 1] - v[Math.max(0, 2 * n - 2 - i)] : v[i]);
    for (let k = 0; k < m; k++) {
        const t = k * q + c, last = Math.floor(t / p), first = Math.ceil((t - 2 * c) / p);
        let s = 0;
        if (first >= 0 && last < n) for (let i = first, j = t - first * p; i <= last; i++, j -= p) s += v[i] * h[j];
        else for (let i = first, j = t - first * p; i <= last; i++, j -= p) s += at(i) * h[j];
        out[k] = s;
    }
    return out;
}
/** The whole ratio nearest a number, with a denominator up to `most`. */
export function ratio(x, most = 2000) {
    let [a, b, c, d] = [0, 1, 1, 0], r = x;
    for (let i = 0; i < 40; i++) { const w = Math.floor(r), e = a + w * c, f = b + w * d; if (f > most || e > most * Math.max(1, x)) break; [a, b, c, d] = [c, d, e, f]; if (Math.abs(r - w) < 1e-12 * Math.max(1, x) || Math.abs(c / d - x) <= 1e-13 * x) break; r = 1 / (r - w); }
    return [c, d];
}
/** From one rate to another, by the nearest whole ratio: { x, rate } with the rate it really has. */
export function resampleTo(x, from, to, options) {
    const [up, down] = ratio(to / from);
    if (!(up > 0)) fail('input', `resampleTo: from ${from} to ${to}`);
    return { x: resample(x, up, down, options), rate: (from * up) / down };
}
/** A moving average as a filter: `width` samples (odd ones leave shapes in place under `both`). */
export const average = (width, rate = 1) => new Filter({ b: new Float64Array(width).fill(1 / width), rate, method: 'average' });
