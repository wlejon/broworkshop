// lib/signal/fir.js — filters without feedback, all of odd length and symmetric,
// so that every frequency is late by the same (n - 1) / 2 samples: windowed
// (Kaiser), least squares, and Parks and McClellan's, whose ripples are even.
//
// Bands are [{ from, to, gain, weight }] with frequencies as parts of the rate
// (0 to 0.5), and the coefficients come as a Float64Array. filter.js's design()
// finds the length that a specification needs.

import { solveDense, zeros } from '/lib/model/num/dense.js';
import { fail } from './common.js';
import { windowOf } from './windows.js';

const odd = (n) => { const k = Math.max(3, Math.ceil(n)); return k % 2 ? k : k + 1; };
const symmetric = (a) => { const L = a.length - 1, h = new Float64Array(2 * L + 1); h[L] = a[0]; for (let k = 1; k <= L; k++) h[L + k] = h[L - k] = a[k] / 2; return h; };

/** Kaiser's window for a stop band `attenuation` dB down. */
export const kaiserBeta = (attenuation) => (attenuation > 50 ? 0.1102 * (attenuation - 8.7) : attenuation > 21 ? 0.5842 * (attenuation - 21) ** 0.4 + 0.07886 * (attenuation - 21) : 0);
/** And how long it has to be for a step `width` wide (part of the rate). */
export const kaiserLength = (attenuation, width) => odd((attenuation - 7.95) / (14.357 * width) + 1);
/** What an equiripple filter takes, about, for deviations dp and ds. */
export const equirippleLength = (dp, ds, width) => odd((-10 * Math.log10(dp * ds) - 13) / (14.6 * width) + 1);

/** The bands' ideal response cut off by a window, its steps midway between them. */
export function windowed(n, bands, window) {
    const N = odd(n), L = (N - 1) / 2, h = new Float64Array(N), w = windowOf(window, N, { symmetric: true });
    // A step at each border between bands adds its share of a low pass.
    for (let i = 0; i < bands.length; i++) {
        const c = i + 1 < bands.length ? (bands[i].to + bands[i + 1].from) / 2 : 0.5, step = bands[i].gain - (i + 1 < bands.length ? bands[i + 1].gain : 0);
        if (step !== 0) for (let k = -L; k <= L; k++) h[L + k] += step * (k ? (c === 0.5 ? 0 : Math.sin(2 * Math.PI * c * k) / (Math.PI * k)) : 2 * c);
    }
    for (let k = 0; k < N; k++) h[k] *= w[k];
    // Put right in the middle of the first band that is let through.
    const b = bands.find((q) => q.gain !== 0), f = b.from === 0 ? 0 : b.to === 0.5 ? 0.5 : (b.from + b.to) / 2;
    let g = 0;
    for (let k = 0; k < N; k++) g += h[k] * Math.cos(2 * Math.PI * f * (k - L));
    return h.map((v) => (v * b.gain) / g);
}

/** The least weighed squares of what is wrong over the bands; what is between them does not count. */
export function leastSquares(n, bands) {
    const L = (odd(n) - 1) / 2, q = new Float64Array(2 * L + 1), r = new Float64Array(L + 1);
    for (const { from, to, gain, weight = 1 } of bands) for (let m = 0; m <= 2 * L; m++) {
        const a = 2 * Math.PI * from, b = 2 * Math.PI * to, area = m ? (Math.sin(m * b) - Math.sin(m * a)) / m : b - a;
        q[m] += weight * area;
        if (m <= L) r[m] += weight * gain * area;
    }
    const Q = zeros(L + 1);
    for (let j = 0; j <= L; j++) { for (let k = 0; k <= L; k++) Q[j][k] = (q[Math.abs(j - k)] + q[j + k]) / 2; Q[j][j] *= 1 + 1e-14; }
    return symmetric(solveDense(Q, r, 'the least squares filter (its bands leave too much open for so long a one)'));
}

/**
 * The least greatest weighed error over the bands (Remez's exchange): { h, ripple
 * (that error, before weighing), iterations }.
 */
export function equiripple(n, bands, { density = 20, tol = 1e-5, maxIterations = 100 } = {}) {
    const N = odd(n), L = (N - 1) / 2, r = L + 2, W = [], D = [], G = [], ends = new Set(), step = 0.5 / (density * r);
    for (const { from, to, gain, weight = 1 } of bands) {
        const m = Math.max(2, Math.ceil((to - from) / step));
        ends.add(G.length);
        for (let i = 0; i <= m; i++) { G.push(from + ((to - from) * i) / m); D.push(gain); W.push(weight); }
        ends.add(G.length - 1);
    }
    const M = G.length, X = Float64Array.from(G, (f) => Math.cos(2 * Math.PI * f)), E = new Float64Array(M);
    if (M < r) fail('input', 'equiripple: the bands are too narrow for so long a filter');
    let at = Array.from({ length: r }, (_, i) => Math.round((i * (M - 1)) / (r - 1))), x, c, w, delta = 0, it = 0;
    const A = (u) => { let a = 0, b = 0; for (let k = 0; k < r - 1; k++) { const d = u - x[k]; if (Math.abs(d) < 1e-15) return c[k]; const t = w[k] / d; a += t * c[k]; b += t; } return a / b; };
    for (; it < maxIterations; it++) {
        x = at.map((i) => X[i]);
        // The factors are doubled, as those on an interval of length 2 have a mean of a half.
        const b = x.map((v, k) => { let p = 1; for (let j = 0; j < r; j++) if (j !== k) p *= 2 * (v - x[j]); return 1 / p; });
        let up = 0, low = 0;
        for (let k = 0; k < r; k++) { up += b[k] * D[at[k]]; low += ((k % 2 ? -1 : 1) * b[k]) / W[at[k]]; }
        delta = up / low;
        c = x.map((_, k) => D[at[k]] - ((k % 2 ? -1 : 1) * delta) / W[at[k]]);
        w = b.map((v, k) => v * (x[k] - x[r - 1]));
        let top = 0;
        for (let i = 0; i < M; i++) { E[i] = W[i] * (D[i] - A(X[i])); if (Math.abs(E[i]) > top) top = Math.abs(E[i]); }
        if (!Number.isFinite(top)) fail('diverged', 'equiripple: the exchange lost its digits; a shorter filter, or one by least squares, will do');
        if (top - Math.abs(delta) <= tol * top) break;
        // The tops of the error, one for each stretch of one sign.
        const tops = [];
        for (let i = 0; i < M; i++) {
            const s = Math.sign(E[i]) || 1, a = i === 0 || ends.has(i) && ends.has(i - 1) ? -Infinity : s * E[i - 1], z = i === M - 1 || ends.has(i) && ends.has(i + 1) ? -Infinity : s * E[i + 1];
            if (s * E[i] < a || s * E[i] < z || Math.abs(E[i]) < Math.abs(delta) * (1 - 1e-6)) continue;
            const last = tops[tops.length - 1];
            if (last !== undefined && Math.sign(E[last]) === s) { if (Math.abs(E[i]) > Math.abs(E[last])) tops[tops.length - 1] = i; } else tops.push(i);
        }
        // More than are wanted: the least goes, with a neighbour where signs would otherwise meet.
        while (tops.length > r) {
            if (tops.length === r + 1) { if (Math.abs(E[tops[0]]) < Math.abs(E[tops[r]])) tops.shift(); else tops.pop(); break; }
            let k = 0;
            for (let i = 1; i < tops.length; i++) if (Math.abs(E[tops[i]]) < Math.abs(E[tops[k]])) k = i;
            if (k === 0) tops.shift(); else if (k === tops.length - 1) tops.pop();
            else tops.splice(Math.abs(E[tops[k - 1]]) < Math.abs(E[tops[k + 1]]) ? k - 1 : k, 2);
        }
        if (tops.length < r || tops.every((v, i) => v === at[i])) break;
        at = tops;
    }
    // Its amplitude at N even places is its transform.
    const a = Float64Array.from({ length: L + 1 }, (_, k) => A(Math.cos((2 * Math.PI * k) / N))), h = new Float64Array(N);
    for (let m = 0; m <= L; m++) { let s = a[0]; for (let k = 1; k <= L; k++) s += 2 * a[k] * Math.cos((2 * Math.PI * ((k * m) % N)) / N); h[L + m] = h[L - m] = s / N; }
    return { h, ripple: Math.abs(delta), iterations: it };
}
