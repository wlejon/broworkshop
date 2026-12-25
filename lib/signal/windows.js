// lib/signal/windows.js — windows for spectra and filters.
//
//   windowOf('hann', 1024);  windowOf(['kaiser', 8], 1024);  windowOf(myList, 1024);
//   dpss(1024, 4, 7);        // Slepian's sequences, for multitaper spectra
//
// For spectra a window is periodic (its next sample would be its first); filters
// want `symmetric`. Which to take: 'hann' for most; 'flattop' to read the height
// of a line; 'blackmanharris' for a weak line near a strong one; 'rect' when a
// whole number of periods is in the record.

import { convolve } from './fft.js';
import { fail } from './common.js';

const COSINES = {
    rect: [1],
    hann: [0.5, 0.5],
    hamming: [0.54, 0.46],
    blackman: [0.42, 0.5, 0.08],
    blackmanharris: [0.35875, 0.48829, 0.14128, 0.01168],
    flattop: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368],
};
const SHAPED = {
    // u goes from -1 at one end to 1 at the other.
    bartlett: (u) => 1 - Math.abs(u),
    tukey: (u, share = 0.5) => { const flat = 1 - share; return Math.abs(u) <= flat || share === 0 ? 1 : 0.5 * (1 + Math.cos((Math.PI * (Math.abs(u) - flat)) / share)); },
    gaussian: (u, sd = 0.4) => Math.exp(-0.5 * (u / sd) ** 2),
    kaiser: (u, beta = 8) => besselI0(beta * Math.sqrt(Math.max(0, 1 - u * u))) / besselI0(beta),
};
export const WINDOWS = [...Object.keys(COSINES), ...Object.keys(SHAPED)];

/** The modified Bessel function of order 0. */
export function besselI0(x) {
    let s = 1, t = 1;
    for (let k = 1; k < 500; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < 1e-17 * s) break; }
    return s;
}

/** A window of n samples by name, by [name, parameter], or a list that is one already. */
export function windowOf(kind, n, { symmetric = false } = {}) {
    const [name, p] = Array.isArray(kind) && typeof kind[0] === 'string' ? kind : [kind];
    if (typeof name !== 'string') { if (!name || name.length !== n) fail('input', `the window has ${name ? name.length : 0} samples where ${n} are wanted`); return Float64Array.from(name); }
    const w = new Float64Array(n), N = symmetric ? n - 1 : n;
    if (n === 1) return w.fill(1);
    if (COSINES[name]) { COSINES[name].forEach((a, k) => { for (let i = 0; i < n; i++) w[i] += (k % 2 ? -a : a) * Math.cos((2 * Math.PI * k * i) / N); }); return w; }
    if (!SHAPED[name]) fail('input', `no window "${name}"; there are ${WINDOWS.join(', ')}`);
    for (let i = 0; i < n; i++) w[i] = SHAPED[name]((2 * i) / N - 1, p);
    return w;
}

/** What a window does to a spectrum: `gain` (its mean), `noise` (its bandwidth for noise, in bins), `loss` in dB of a line midway between bins. */
export function windowFigures(w) {
    let s = 0, e = 0, a = 0, b = 0;
    for (let i = 0; i < w.length; i++) { s += w[i]; e += w[i] * w[i]; const t = (Math.PI * i) / w.length; a += w[i] * Math.cos(t); b -= w[i] * Math.sin(t); }
    return { gain: s / w.length, noise: (w.length * e) / (s * s), loss: -20 * Math.log10(Math.hypot(a, b) / Math.abs(s)) };
}

// How many eigenvalues of the symmetric tridiagonal (d, e) lie below x.
function below(d, e, x) {
    let n = 0, q = 1;
    for (let i = 0; i < d.length; i++) { q = d[i] - x - (i ? (e[i] * e[i]) / q : 0); if (q === 0) q = 1e-300; if (q < 0) n++; }
    return n;
}
// (T - x) y = b for that matrix, in place in b, rows exchanged where the pivot is small.
function tridiagonal(d0, e, x, b) {
    const n = d0.length, d = d0.map((v) => v - x), l = new Float64Array(n), u = new Float64Array(n), u2 = new Float64Array(n);
    for (let i = 0; i + 1 < n; i++) l[i] = u[i] = e[i + 1];
    for (let i = 0; i + 1 < n; i++) {
        if (Math.abs(d[i]) >= Math.abs(l[i])) {
            const f = l[i] / (d[i] || 1e-300);
            d[i + 1] -= f * u[i]; b[i + 1] -= f * b[i];
        } else {
            const f = d[i] / l[i], t = d[i + 1], v = b[i];
            d[i] = l[i]; d[i + 1] = u[i] - f * t; u[i] = t;
            if (i + 2 < n) { u2[i] = u[i + 1]; u[i + 1] = -f * u[i + 1]; }
            b[i] = b[i + 1]; b[i + 1] = v - f * b[i];
        }
    }
    // At an eigenvalue the last pivot is nothing but rounding; it stands for something as small.
    let tiny = 1e-300;
    for (let i = 0; i < n; i++) tiny = Math.max(tiny, 1e-17 * (Math.abs(d0[i]) + e[i]));
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; if (i + 1 < n) s -= u[i] * b[i + 1]; if (i + 2 < n) s -= u2[i] * b[i + 2]; b[i] = s / (Math.abs(d[i]) < tiny ? tiny : d[i]); }
}

const tapers = new Map();
/**
 * The k sequences of n samples with the most of their energy within `half`/n of a
 * cycle a sample on either side of zero, each of energy 1: { tapers, shares },
 * shares being how much of it lies there. k is 2 half - 1 unless told.
 */
export function dpss(n, half = 4, k = Math.max(1, Math.floor(2 * half) - 1)) {
    if (!(half > 0 && half < n / 2)) fail('input', `dpss: a half bandwidth of ${half} for ${n} samples`);
    const key = `${n} ${half} ${k}`;
    if (tapers.has(key)) return tapers.get(key);
    const W = half / n, d = new Float64Array(n), e = new Float64Array(n), out = [], shares = new Float64Array(k), c = Math.cos(2 * Math.PI * W);
    // Slepian's tridiagonal matrix has the same vectors as the sinc's, and its eigenvalues are far apart.
    for (let i = 0; i < n; i++) { d[i] = ((n - 1 - 2 * i) / 2) ** 2 * c; e[i] = (i * (n - i)) / 2; }
    let least = Infinity, most = -Infinity;
    for (let i = 0; i < n; i++) { const r = e[i] + (i + 1 < n ? e[i + 1] : 0); least = Math.min(least, d[i] - r); most = Math.max(most, d[i] + r); }
    for (let j = 0; j < k; j++) {
        let lo = least, hi = most;
        for (let s = 0; s < 200; s++) { const m = (lo + hi) / 2; if (m <= lo || m >= hi) break; if (below(d, e, m) >= n - j) hi = m; else lo = m; }
        const v = Float64Array.from({ length: n }, (_, i) => 1 + 0.5 * Math.sin(1.7 * i + j) + (j % 2 ? (2 * i) / n - 1 : 0));
        for (let s = 0; s < 4; s++) {
            tridiagonal(d, e, (lo + hi) / 2, v);
            let big = 0, norm = 0;
            for (const a of v) big = Math.max(big, Math.abs(a));
            for (let i = 0; i < n; i++) { v[i] /= big; norm += v[i] * v[i]; }
            norm = Math.sqrt(norm);
            for (let i = 0; i < n; i++) v[i] /= norm;
        }
        // Even ones stand up, odd ones rise first.
        let side = 0;
        for (let i = 0; i < n; i++) side += j % 2 ? v[i] * (n - 1 - 2 * i) : v[i];
        if (side < 0) for (let i = 0; i < n; i++) v[i] = -v[i];
        const r = convolve(v, Float64Array.from(v).reverse());
        let share = 2 * W * r[n - 1];
        for (let m = 1; m < n; m++) share += (2 * r[n - 1 + m] * Math.sin(2 * Math.PI * W * m)) / (Math.PI * m);
        out.push(v); shares[j] = Math.min(1, share);
    }
    const made = { tapers: out, shares };
    tapers.set(key, made);
    if (tapers.size > 16) tapers.delete(tapers.keys().next().value);
    return made;
}
