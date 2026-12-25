// lib/signal/fft.js — Fourier transforms of any length, over doubles held as
// two lists, `re` and `im`; and convolution and correlation by them.
//
//   const { re, im } = rfft(x);             // bins 0 to n/2 of n real samples
//   irfft({ re, im }, x.length);            // x again
//   fft(re, im); ifft({ re, im });          // complex, all n bins
//   fft2(picture, null, rows, columns);     // by rows, row after row
//
// Forward has e^(-i 2 pi j k / n) and no factor; the inverse divides by n. A
// length of twos, threes and fives goes by Stockham's passes, any other by
// Bluestein's chirp over a power of two, so all cost n log n; goodLength(n) is
// the next one of the quick kind. Plans are kept for lengths used lately.

import { fail, samples } from './common.js';

const KEPT = 32, plans = new Map(), realPlans = new Map();
function planned(map, n, make) {
    let p = map.get(n);
    if (p) { map.delete(n); map.set(n, p); return p; }
    p = make(n);
    map.set(n, p);
    if (map.size > KEPT) map.delete(map.keys().next().value);
    return p;
}
export const planFor = (n) => planned(plans, n, (k) => new Plan(k));
export const realPlanFor = (n) => planned(realPlans, n, (k) => new RealPlan(k));

function factors(n) {
    const out = [];
    for (const p of [4, 2, 3, 5]) while (n % p === 0) { out.push(p); n /= p; }
    return n === 1 ? out : null;
}

/** The least length, n or more, that has no other factors than 2, 3 and 5. */
export function goodLength(n) {
    let best = 1;
    while (best < n) best *= 2;
    for (let five = 1; five < best; five *= 5) for (let three = five; three < best; three *= 3) { let v = three; while (v < n) v *= 2; if (v < best) best = v; }
    return best;
}

/** A transform of one length, to be run many times: `run(re, im)` in place. */
export class Plan {
    constructor(n) {
        if (!(n >= 1) || n !== Math.floor(n)) fail('input', `a transform has a whole length above zero, not ${n}`);
        this.n = n;
        this.radices = factors(n);
        if (this.radices) {
            this.cos = new Float64Array(n); this.sin = new Float64Array(n);
            for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n; this.cos[k] = Math.cos(a); this.sin[k] = -Math.sin(a); }
            this.wr = new Float64Array(n); this.wi = new Float64Array(n);
            return;
        }
        // Bluestein: j k = (j^2 + k^2 - (k - j)^2) / 2 makes the sum a convolution with a chirp.
        let m = 1;
        while (m < 2 * n - 1) m *= 2;
        this.inner = new Plan(m);
        this.cr = new Float64Array(n); this.ci = new Float64Array(n);
        this.br = new Float64Array(m); this.bi = new Float64Array(m);
        for (let k = 0; k < n; k++) {
            const a = (Math.PI * ((k * k) % (2 * n))) / n;
            this.cr[k] = Math.cos(a); this.ci[k] = -Math.sin(a);
            this.br[k] = this.cr[k]; this.bi[k] = -this.ci[k];
            if (k) { this.br[m - k] = this.br[k]; this.bi[m - k] = this.bi[k]; }
        }
        this.inner.run(this.br, this.bi);
        this.ar = new Float64Array(m); this.ai = new Float64Array(m);
    }

    run(re, im) { if (this.radices) this.passes(re, im); else this.chirp(re, im); }
    /** The inverse, divided by n: the same with the two parts exchanged. */
    back(re, im) { this.run(im, re); const s = 1 / this.n; for (let i = 0; i < this.n; i++) { re[i] *= s; im[i] *= s; } }

    chirp(re, im) {
        const { n, cr, ci, br, bi, ar, ai, inner } = this, m = inner.n;
        ar.fill(0); ai.fill(0);
        for (let k = 0; k < n; k++) { ar[k] = re[k] * cr[k] - im[k] * ci[k]; ai[k] = re[k] * ci[k] + im[k] * cr[k]; }
        inner.run(ar, ai);
        for (let k = 0; k < m; k++) { const a = ar[k], b = ai[k]; ar[k] = a * br[k] - b * bi[k]; ai[k] = a * bi[k] + b * br[k]; }
        inner.back(ar, ai);
        for (let k = 0; k < n; k++) { re[k] = ar[k] * cr[k] - ai[k] * ci[k]; im[k] = ar[k] * ci[k] + ai[k] * cr[k]; }
    }

    passes(re, im) {
        const { cos, sin } = this;
        let xr = re, xi = im, yr = this.wr, yi = this.wi, n = this.n, s = 1;
        for (const p of this.radices) {
            const m = n / p;
            if (p === 4) four(xr, xi, yr, yi, m, s, cos, sin);
            else if (p === 2) two(xr, xi, yr, yi, m, s, cos, sin);
            else if (p === 3) three(xr, xi, yr, yi, m, s, cos, sin);
            else five(xr, xi, yr, yi, m, s, cos, sin);
            [xr, yr] = [yr, xr]; [xi, yi] = [yi, xi];
            n = m; s *= p;
        }
        if (xr !== re) { for (let i = 0; i < this.n; i++) { re[i] = xr[i]; im[i] = xi[i]; } }
    }
}

// One pass: m groups of what is left, s of them side by side; the group q's twiddle is the table's entry q * r * s.
function two(xr, xi, yr, yi, m, s, cos, sin) {
    for (let q = 0; q < m; q++) {
        const c = cos[q * s], d = sin[q * s], i0 = s * q, i1 = s * (q + m), o0 = s * 2 * q, o1 = o0 + s;
        for (let k = 0; k < s; k++) {
            const ar = xr[i0 + k], ai = xi[i0 + k], br = xr[i1 + k], bi = xi[i1 + k], ur = ar - br, ui = ai - bi;
            yr[o0 + k] = ar + br; yi[o0 + k] = ai + bi;
            yr[o1 + k] = ur * c - ui * d; yi[o1 + k] = ur * d + ui * c;
        }
    }
}
function four(xr, xi, yr, yi, m, s, cos, sin) {
    for (let q = 0; q < m; q++) {
        const w = q * s, c1 = cos[w], d1 = sin[w], c2 = cos[2 * w], d2 = sin[2 * w], c3 = cos[3 * w], d3 = sin[3 * w];
        const i0 = s * q, i1 = i0 + s * m, i2 = i1 + s * m, i3 = i2 + s * m, o0 = s * 4 * q, o1 = o0 + s, o2 = o1 + s, o3 = o2 + s;
        for (let k = 0; k < s; k++) {
            const ar = xr[i0 + k], ai = xi[i0 + k], br = xr[i1 + k], bi = xi[i1 + k], cr = xr[i2 + k], ci = xi[i2 + k], dr = xr[i3 + k], di = xi[i3 + k];
            const pr = ar + cr, pi = ai + ci, qr = ar - cr, qi = ai - ci, rr = br + dr, ri = bi + di, tr = bi - di, ti = dr - br;
            // t is -i (b - d).
            const er = qr + tr, ei = qi + ti, fr = pr - rr, fi = pi - ri, gr = qr - tr, gi = qi - ti;
            yr[o0 + k] = pr + rr; yi[o0 + k] = pi + ri;
            yr[o1 + k] = er * c1 - ei * d1; yi[o1 + k] = er * d1 + ei * c1;
            yr[o2 + k] = fr * c2 - fi * d2; yi[o2 + k] = fr * d2 + fi * c2;
            yr[o3 + k] = gr * c3 - gi * d3; yi[o3 + k] = gr * d3 + gi * c3;
        }
    }
}
const S3 = Math.sqrt(3) / 2;
function three(xr, xi, yr, yi, m, s, cos, sin) {
    for (let q = 0; q < m; q++) {
        const w = q * s, c1 = cos[w], d1 = sin[w], c2 = cos[2 * w], d2 = sin[2 * w];
        const i0 = s * q, i1 = i0 + s * m, i2 = i1 + s * m, o0 = s * 3 * q, o1 = o0 + s, o2 = o1 + s;
        for (let k = 0; k < s; k++) {
            const ar = xr[i0 + k], ai = xi[i0 + k], br = xr[i1 + k], bi = xi[i1 + k], cr = xr[i2 + k], ci = xi[i2 + k];
            const pr = br + cr, pi = bi + ci, tr = S3 * (bi - ci), ti = S3 * (cr - br), hr = ar - 0.5 * pr, hi = ai - 0.5 * pi;
            const er = hr + tr, ei = hi + ti, fr = hr - tr, fi = hi - ti;
            yr[o0 + k] = ar + pr; yi[o0 + k] = ai + pi;
            yr[o1 + k] = er * c1 - ei * d1; yi[o1 + k] = er * d1 + ei * c1;
            yr[o2 + k] = fr * c2 - fi * d2; yi[o2 + k] = fr * d2 + fi * c2;
        }
    }
}
const C51 = Math.cos((2 * Math.PI) / 5), C52 = Math.cos((4 * Math.PI) / 5), S51 = Math.sin((2 * Math.PI) / 5), S52 = Math.sin((4 * Math.PI) / 5);
function five(xr, xi, yr, yi, m, s, cos, sin) {
    for (let q = 0; q < m; q++) {
        const w = q * s, i0 = s * q, g = s * m, o0 = s * 5 * q;
        const c1 = cos[w], d1 = sin[w], c2 = cos[2 * w], d2 = sin[2 * w], c3 = cos[3 * w], d3 = sin[3 * w], c4 = cos[4 * w], d4 = sin[4 * w];
        for (let k = 0; k < s; k++) {
            const i = i0 + k, o = o0 + k, ar = xr[i], ai = xi[i], br = xr[i + g], bi = xi[i + g], cr = xr[i + 2 * g], ci = xi[i + 2 * g], dr = xr[i + 3 * g], di = xi[i + 3 * g], er = xr[i + 4 * g], ei = xi[i + 4 * g];
            const pr = br + er, pi = bi + ei, qr = cr + dr, qi = ci + di, ur = br - er, ui = bi - ei, vr = cr - dr, vi = ci - di;
            const h1r = ar + C51 * pr + C52 * qr, h1i = ai + C51 * pi + C52 * qi, h2r = ar + C52 * pr + C51 * qr, h2i = ai + C52 * pi + C51 * qi;
            // -i times the sines' part.
            const t1r = S51 * ui + S52 * vi, t1i = -(S51 * ur + S52 * vr), t2r = S52 * ui - S51 * vi, t2i = -(S52 * ur - S51 * vr);
            yr[o] = ar + pr + qr; yi[o] = ai + pi + qi;
            const a1 = h1r + t1r, b1 = h1i + t1i, a2 = h2r + t2r, b2 = h2i + t2i, a3 = h2r - t2r, b3 = h2i - t2i, a4 = h1r - t1r, b4 = h1i - t1i;
            yr[o + s] = a1 * c1 - b1 * d1; yi[o + s] = a1 * d1 + b1 * c1;
            yr[o + 2 * s] = a2 * c2 - b2 * d2; yi[o + 2 * s] = a2 * d2 + b2 * c2;
            yr[o + 3 * s] = a3 * c3 - b3 * d3; yi[o + 3 * s] = a3 * d3 + b3 * c3;
            yr[o + 4 * s] = a4 * c4 - b4 * d4; yi[o + 4 * s] = a4 * d4 + b4 * c4;
        }
    }
}

/** n real samples to their n/2 + 1 bins, by one complex transform of half the length where n is even. */
export class RealPlan {
    constructor(n) {
        this.n = n; this.bins = Math.floor(n / 2) + 1;
        this.half = n % 2 === 0 ? new Plan(n / 2) : null;
        const m = this.half ? n / 2 : n;
        this.zr = new Float64Array(m); this.zi = new Float64Array(m);
        if (!this.half) { this.whole = new Plan(n); return; }
        this.cos = new Float64Array(this.bins); this.sin = new Float64Array(this.bins);
        for (let k = 0; k < this.bins; k++) { const a = (2 * Math.PI * k) / n; this.cos[k] = Math.cos(a); this.sin[k] = Math.sin(a); }
    }
    run(x, re, im) {
        const { zr, zi, half, bins } = this;
        if (!half) { zr.set(x); zi.fill(0); this.whole.run(zr, zi); for (let k = 0; k < bins; k++) { re[k] = zr[k]; im[k] = zi[k]; } return; }
        const h = this.n / 2, { cos, sin } = this;
        for (let k = 0; k < h; k++) { zr[k] = x[2 * k]; zi[k] = x[2 * k + 1]; }
        half.run(zr, zi);
        for (let k = 0; k <= h; k++) {
            const i = k === h ? 0 : k, j = k === 0 ? 0 : h - k, a = zr[i], b = zi[i], c = zr[j], d = zi[j];
            const or = (b + d) / 2, oi = (c - a) / 2;
            re[k] = (a + c) / 2 + cos[k] * or + sin[k] * oi;
            im[k] = (b - d) / 2 + cos[k] * oi - sin[k] * or;
        }
    }
    back(re, im, x) {
        const { zr, zi, half, n } = this;
        if (!half) { for (let k = 0; k < n; k++) { const m = k < this.bins; zr[k] = m ? re[k] : re[n - k]; zi[k] = k === 0 ? 0 : m ? im[k] : -im[n - k]; } this.whole.back(zr, zi); x.set(zr); return; }
        const h = n / 2, { cos, sin } = this;
        for (let k = 0; k < h; k++) {
            // The first and last bins of a real signal have no imaginary part.
            const a = re[k], b = k === 0 ? 0 : im[k], c = re[h - k], d = k === 0 ? 0 : im[h - k];
            const er = (a + c) / 2, ei = (b - d) / 2, ur = (a - c) / 2, ui = (b + d) / 2, or = ur * cos[k] - ui * sin[k], oi = ur * sin[k] + ui * cos[k];
            zr[k] = er - oi; zi[k] = ei + or;
        }
        half.back(zr, zi);
        for (let k = 0; k < h; k++) { x[2 * k] = zr[k]; x[2 * k + 1] = zi[k]; }
    }
}

/** The transform of `re` and `im` (or of { re, im }, or of real samples alone): { re, im }, new lists. */
export function fft(re, im = null) {
    if (re && re.re) return fft(re.re, re.im);
    const a = Float64Array.from(samples(re)), b = im ? Float64Array.from(samples(im, 'the imaginary part')) : new Float64Array(a.length);
    if (a.length !== b.length) fail('input', `fft: ${a.length} real parts and ${b.length} imaginary ones`);
    planFor(a.length).run(a, b);
    return { re: a, im: b };
}
export function ifft(re, im = null) {
    if (re && re.re) return ifft(re.re, re.im);
    const a = Float64Array.from(samples(re)), b = im ? Float64Array.from(im) : new Float64Array(a.length);
    planFor(a.length).back(a, b);
    return { re: a, im: b };
}
/** Bins 0 to n/2 of real samples. */
export function rfft(x) {
    const v = samples(x), p = realPlanFor(v.length), re = new Float64Array(p.bins), im = new Float64Array(p.bins);
    p.run(v, re, im);
    return { re, im };
}
/** The n real samples whose bins these are; n is even unless told. */
export function irfft({ re, im }, n = 2 * (re.length - 1)) {
    const p = realPlanFor(n), x = new Float64Array(n);
    if (p.bins !== re.length) fail('input', `irfft: ${n} samples have ${p.bins} bins, not ${re.length}`);
    p.back(re, im, x);
    return x;
}
/** The frequency of each bin of rfft, in Hz. */
export const frequencies = (n, rate = 1) => Float64Array.from({ length: Math.floor(n / 2) + 1 }, (_, k) => (k * rate) / n);

function plane(re, im, rows, cols, inverse) {
    if (re.length !== rows * cols) fail('input', `fft2: ${rows} by ${cols} is ${rows * cols} values, not ${re.length}`);
    const a = Float64Array.from(re), b = im ? Float64Array.from(im) : new Float64Array(a.length), P = planFor(cols), Q = planFor(rows), u = new Float64Array(rows), v = new Float64Array(rows);
    for (let r = 0; r < rows; r++) { const x = a.subarray(r * cols, (r + 1) * cols), y = b.subarray(r * cols, (r + 1) * cols); if (inverse) P.back(x, y); else P.run(x, y); }
    for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) { u[r] = a[r * cols + c]; v[r] = b[r * cols + c]; }
        if (inverse) Q.back(u, v); else Q.run(u, v);
        for (let r = 0; r < rows; r++) { a[r * cols + c] = u[r]; b[r * cols + c] = v[r]; }
    }
    return { re: a, im: b };
}
/** In two dimensions, over values row after row. */
export const fft2 = (re, im, rows, cols) => plane(re, im, rows, cols, false);
export const ifft2 = (re, im, rows, cols) => plane(re, im, rows, cols, true);

// --- products of transforms -------------------------------------------------------------------

/** a * b: 'full' (all n + m - 1), 'same' (as long as a, its middle) or 'valid' (only where one lies wholly in the other). */
export function convolve(a, b, mode = 'full') {
    const x = samples(a), y = samples(b, 'the second'), n = x.length, m = y.length, full = n + m - 1;
    let out;
    if (Math.min(n, m) <= 48) {
        out = new Float64Array(full);
        const [l, s] = n >= m ? [x, y] : [y, x];
        for (let j = 0; j < s.length; j++) { const v = s[j]; if (v !== 0) for (let i = 0; i < l.length; i++) out[i + j] += v * l[i]; }
    } else {
        const N = goodLength(full), P = realPlanFor(N), k = P.bins, u = new Float64Array(N), v = new Float64Array(N), ur = new Float64Array(k), ui = new Float64Array(k), vr = new Float64Array(k), vi = new Float64Array(k);
        u.set(x); v.set(y);
        P.run(u, ur, ui); P.run(v, vr, vi);
        for (let i = 0; i < k; i++) { const p = ur[i], q = ui[i]; ur[i] = p * vr[i] - q * vi[i]; ui[i] = p * vi[i] + q * vr[i]; }
        P.back(ur, ui, u);
        out = u.slice(0, full);
    }
    if (mode === 'full') return out;
    if (mode === 'same') { const s = Math.floor((m - 1) / 2); return out.slice(s, s + n); }
    if (mode === 'valid') return out.slice(Math.min(n, m) - 1, Math.max(n, m));
    return fail('input', `convolve: 'full', 'same' or 'valid', not ${mode}`);
}

/**
 * How x and y go together at each lag: the sums of x[i] y[i + lag], for lags
 * from -`most` to `most`: { lags, values }. A y that is x later by d has its top at d.
 */
export function correlate(x, y, { most = Math.max(x.length, y.length) - 1 } = {}) {
    const a = samples(x), b = samples(y, 'the second'), full = convolve(Float64Array.from(a).reverse(), b), lags = new Int32Array(2 * most + 1), values = new Float64Array(2 * most + 1);
    for (let i = 0; i < lags.length; i++) { const lag = i - most, k = lag + a.length - 1; lags[i] = lag; values[i] = k >= 0 && k < full.length ? full[k] : 0; }
    return { lags, values };
}
