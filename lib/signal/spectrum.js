// lib/signal/spectrum.js — how a signal's power lies over frequency, with how
// sure that is: Welch's averages, multitaper spectra, cross-spectra and
// coherence, spectrograms, lines and their frequency between bins, and
// Lomb-Scargle for samples at uneven times.
//
//   const s = spectrum(x, { rate: 1000, unit: 'g' });
//   s.p; s.low; s.high;                 // g^2/Hz, one-sided, and its 95% interval
//   s.peaks({ count: 5 });              // [{ f, amplitude, over, ... }]
//   s.rms(10, 100);                     // of what lies between 10 and 100 Hz
//   s.figure().save('spectrum.png');
//   cross(force, motion, { rate }).transfer;   // gain, phase and coherence
//
// Densities are one-sided: their integral from 0 to rate / 2 is the variance.

import { chiSquared } from '/lib/frame/distributions.js';
import { dB, detrend, fail, median, only, rateOf, samples, say, sum, variance, vertex } from './common.js';
import { realPlanFor } from './fft.js';
import { lines, mapFigure, level, named, panel, spectrumFigure, stack } from './plots.js';
import { dpss, windowFigures, windowOf } from './windows.js';

const OPTIONS = ['rate', 'segment', 'overlap', 'window', 'detrend', 'method', 'tapers', 'average', 'confidence', 'unit'];

/** Segments of n samples in N: some 8 to 30 of them, unless told otherwise. */
function cut(N, { segment, overlap }) {
    const n = Math.min(N, segment ? Math.round(segment) : Math.max(Math.min(N, 64), 2 ** Math.round(Math.log2(N / 6)))), step = Math.max(1, Math.round(n * (1 - overlap)));
    if (!(n >= 4)) fail('input', `a segment of ${n} samples is too short for a spectrum`);
    if (!(overlap >= 0 && overlap < 1)) fail('input', `overlap is from 0 up to 1, not ${overlap}`);
    return { n, step, count: Math.floor((N - n) / step) + 1 };
}

/** The variance of an average of overlapping windowed segments, as degrees of freedom (Welch). */
function freedom(w, step, count) {
    let e = 0, more = 0;
    for (const v of w) e += v * v;
    for (let j = 1; j < count && j * step < w.length; j++) { let r = 0; for (let i = j * step; i < w.length; i++) r += w[i] * w[i - j * step]; more += (1 - j / count) * (r / e) ** 2; }
    return (2 * count) / (1 + 2 * more);
}

/**
 * Power density of x. Options: rate (samples a second), method 'welch' (averages
 * of windowed segments) or 'multitaper' (the whole record under Slepian's tapers,
 * weighed by how much each leaks: finer, for short records and lines), segment
 * (samples), overlap (0.5), window ('hann'), detrend ('mean', 'line', false),
 * tapers (half bandwidth in bins, 4), average ('mean', or 'median' where bursts
 * should not count), confidence (0.95), unit (of x). Gives a Spectrum.
 */
export function spectrum(x, options = {}) {
    only('spectrum', options, OPTIONS);
    const { rate = 1, overlap = 0.5, window = 'hann', method = 'welch', average = 'mean', confidence = 0.95, unit = '' } = options, v = samples(x, 'the signal', 8);
    rateOf(rate);
    if (method === 'multitaper') return multitaper(v, { ...options, rate, confidence, unit });
    if (method !== 'welch') fail('input', `spectrum: 'welch' or 'multitaper', not ${method}`);
    if (average !== 'mean' && average !== 'median') fail('input', `spectrum: the average is 'mean' or 'median', not ${average}`);
    const { n, step, count } = cut(v.length, { segment: options.segment, overlap }), w = windowOf(window, n), P = realPlanFor(n), m = P.bins, re = new Float64Array(m), im = new Float64Array(m), p = new Float64Array(m), all = average === 'median' ? [] : null;
    let e = 0;
    for (const a of w) e += a * a;
    for (let s = 0; s < count; s++) {
        const y = detrend(v.subarray(s * step, s * step + n), options.detrend ?? 'mean');
        for (let i = 0; i < n; i++) y[i] *= w[i];
        P.run(y, re, im);
        const one = all ? new Float64Array(m) : p;
        for (let k = 0; k < m; k++) one[k] += ((re[k] * re[k] + im[k] * im[k]) * sided(k, n)) / (rate * e);
        if (all) all.push(one);
    }
    if (all) {
        // The median of an exponential spread lies under its mean by this sum.
        let bias = 0;
        for (let k = 1; k <= count; k += 2) bias += 1 / k;
        for (let k = 1; k < count; k += 2) bias -= 1 / (k + 1);
        for (let k = 0; k < m; k++) p[k] = median(all.map((q) => q[k])) / bias;
    } else for (let k = 0; k < m; k++) p[k] /= count;
    // A median of exponential values is surer of its mean by less than their average is.
    const dof = Math.max(2, freedom(w, step, count) * (all ? Math.LN2 ** 2 : 1));
    return new Spectrum({ f: grid(m, n, rate), p, rate, unit, dof, confidence, segments: count, n, noise: windowFigures(w).noise, window, method });
}
const sided = (k, n) => (k === 0 || (n % 2 === 0 && k === n / 2) ? 1 : 2);
const grid = (m, n, rate) => Float64Array.from({ length: m }, (_, k) => (k * rate) / n);

/** Thomson's estimate with adaptive weights, and his F test for lines in it. */
function multitaper(v, { rate, tapers: half = 4, confidence, unit, detrend: how = 'mean' }) {
    const n = v.length, { tapers, shares } = dpss(n, half), K = tapers.length, y = detrend(v, how), P = realPlanFor(n), m = P.bins, S = [], RE = [], IM = [], u = new Float64Array(n), noise = variance(y) / rate;
    for (const t of tapers) {
        const re = new Float64Array(m), im = new Float64Array(m);
        for (let i = 0; i < n; i++) u[i] = y[i] * t[i];
        P.run(u, re, im);
        RE.push(re); IM.push(im);
        S.push(Float64Array.from(re, (a, k) => (a * a + im[k] * im[k]) / rate));
    }
    const p = new Float64Array(m), dof = new Float64Array(m), line = new Float64Array(m), flat = tapers.map(sum), flat2 = flat.reduce((s, a) => s + a * a, 0);
    for (let k = 0; k < m; k++) {
        let s = K > 1 ? (S[0][k] + S[1][k]) / 2 : S[0][k], a = 0, b = 0;
        for (let it = 0; it < 100; it++) {
            a = b = 0;
            let q = 0;
            for (let j = 0; j < K; j++) { const w = s > 0 ? (s / (shares[j] * s + (1 - shares[j]) * noise)) ** 2 * shares[j] : shares[j]; q += w * S[j][k]; a += w; b += w * w; }
            const next = q / a, moved = Math.abs(next - s);
            s = next;
            if (moved <= 1e-8 * s) break;
        }
        p[k] = s * sided(k, n); dof[k] = (2 * a * a) / b;
        let mr = 0, mi = 0, left = 0;
        for (let j = 0; j < K; j++) { mr += flat[j] * RE[j][k]; mi += flat[j] * IM[j][k]; }
        mr /= flat2; mi /= flat2;
        for (let j = 0; j < K; j++) left += (RE[j][k] - mr * flat[j]) ** 2 + (IM[j][k] - mi * flat[j]) ** 2;
        // F with 2 and 2K - 2 degrees of freedom, as the chance of as much without a line.
        line[k] = K < 2 ? 1 : (1 + ((mr * mr + mi * mi) * flat2) / Math.max(left, 1e-300)) ** -(K - 1);
    }
    return new Spectrum({ f: grid(m, n, rate), p, rate, unit, dof, confidence, segments: K, n, noise: 2 * half, window: 'dpss', method: 'multitaper', line });
}

/**
 * A density over frequency: `f` in Hz, `p`, its interval `low` to `high`,
 * `dof` (degrees of freedom), `bandwidth` (Hz that one value stands for), and of a
 * multitaper one `line`, the chance that a bin so like a pure tone has none in it.
 */
export class Spectrum {
    constructor(o) {
        Object.assign(this, o);
        this.unit = o.unit ? `${o.unit}²/Hz` : '1/Hz';
        this.of = o.unit || '';
        this.bandwidth = (o.noise * o.rate) / o.n;
        const a = (1 - o.confidence) / 2, ends = (d) => { const c = chiSquared(d); return [d / c.beyond(a), d / c.at(a)]; }, one = typeof o.dof === 'number' ? ends(o.dof) : null, known = new Map();
        // Intervals change slowly with the degrees of freedom: a tenth is near enough.
        const of = (k) => { if (one) return one; const d = Math.round(o.dof[k] * 10) / 10; if (!known.has(d)) known.set(d, ends(d)); return known.get(d); };
        this.low = o.p.map((v, k) => v * of(k)[0]); this.high = o.p.map((v, k) => v * of(k)[1]);
    }
    /** The power between two frequencies, in the unit squared; its root is `rms`. */
    power(from = 0, to = Infinity) {
        const { f, p } = this, d = f[1] - f[0], last = f.length - 1;
        let s = 0;
        // Each bin stands for its own width; the first, and the last of an even length, have only half of one.
        for (let k = 0; k <= last; k++) {
            const lo = k ? f[k] - d / 2 : 0, hi = k === last && this.n % 2 === 0 ? f[k] : f[k] + d / 2, a = Math.max(from, lo), b = Math.min(to, hi);
            if (b > a) s += (p[k] * d * (b - a)) / (hi - lo);
        }
        return s;
    }
    rms(from, to) { return Math.sqrt(this.power(from, to)); }
    /** The height a sine would have in x to stand so high in each bin. */
    get amplitude() { return this.p.map((v) => Math.sqrt(2 * v * this.bandwidth)); }
    /** The density in dB beside `reference`. */
    db(reference = 1) { return this.p.map((v) => dB(v / reference)); }

    /** What lies under the lines: a running median of the logarithm, `width` Hz wide (40 bandwidths). */
    floor(width = 40 * this.bandwidth) {
        const { p, f } = this, h = Math.max(4, Math.round(width / (f[1] - f[0]) / 2)), l = p.map((v) => Math.log(Math.max(v, 1e-300))), out = new Float64Array(p.length), skip = Math.max(1, Math.floor(h / 8)), at = [];
        for (let k = 0; k < p.length; k += skip) at.push(k);
        if (at[at.length - 1] !== p.length - 1) at.push(p.length - 1);
        const mid = at.map((k) => median(l.subarray(Math.max(1, k - h), Math.min(p.length, k + h + 1))));
        for (let i = 0; i + 1 < at.length; i++) for (let k = at[i]; k <= at[i + 1]; k++) out[k] = Math.exp(mid[i] + ((mid[i + 1] - mid[i]) * (k - at[i])) / (at[i + 1] - at[i]));
        return out;
    }

    /**
     * Peaks that stand `over` (8) dB above the floor, highest above it first:
     * [{ f, p, amplitude, over, width, sharp, error }]. `f` is found between the bins,
     * `amplitude` is that of a sine there, `width` is between the half heights in Hz, `sharp`
     * says it is no wider than the window makes a pure tone.
     */
    peaks({ count = 10, over = 8, from = 0, to = this.rate / 2, floor = this.floor() } = {}) {
        const { f, p } = this, d = f[1] - f[0], found = [], lw = this.method === 'multitaper' ? this.noise : 0;
        for (let k = 1; k + 1 < p.length; k++) {
            if (f[k] < from || f[k] > to || !(p[k] >= p[k - 1] && p[k] > p[k + 1]) || dB(p[k] / floor[k]) < over) continue;
            // The top of what is around: of a flat multitaper hill the middle, of others the parabola's.
            let [at, top] = vertex(Math.log(p[k - 1] || 1e-300), Math.log(p[k]), Math.log(p[k + 1] || 1e-300));
            top = Math.exp(top);
            let a = k, b = k;
            while (a > 0 && p[a] > top / 2) a--;
            while (b < p.length - 1 && p[b] > top / 2) b++;
            const left = a + (top / 2 - p[a]) / (p[a + 1] - p[a] || 1), right = b - (top / 2 - p[b]) / (p[b - 1] - p[b] || 1), width = Math.max(0, right - left);
            let amplitude = Math.sqrt(2 * top * this.bandwidth);
            const sharp = width <= (lw || (this.window === 'hann' ? 1.44 : 1.2 * this.noise)) * 1.25;
            if (this.window === 'hann' && sharp) {
                // For a pure tone the two highest bins of a Hann window give its place exactly.
                const up = p[k + 1] >= p[k - 1], r = Math.sqrt((up ? p[k + 1] : p[k - 1]) / p[k]), u = Math.max(0, Math.min(0.5, (2 * r - 1) / (1 + r)));
                at = up ? u : -u;
                amplitude = Math.sqrt(2 * p[k] * this.bandwidth) * (u < 1e-6 ? 1 : ((1 - u * u) * Math.PI * u) / Math.sin(Math.PI * u));
            }
            let chance = null;
            if (lw) {
                // A tone makes a flat hill as wide as the tapers' band; the F test finds the tone in it.
                let best = k;
                for (let i = a; i <= b; i++) if (this.line[i] < this.line[best]) best = i;
                chance = this.line[best];
                at = (chance < 1e-3 ? best : (left + right) / 2) - k;
                amplitude = Math.sqrt(2 * this.power((left - 1) * d, (right + 1) * d));
            }
            found.push({ f: (k + at) * d, p: p[k], amplitude, over: dB(p[k] / floor[k]), width: width * d, sharp, error: d / Math.sqrt(Math.max(1, p[k] / floor[k])), chance, k });
        }
        found.sort((u, v) => v.over - u.over);
        // A lesser top on the side of a greater one is no peak of its own.
        const out = [];
        for (const q of found) if (out.length < count && !out.some((o) => Math.abs(o.f - q.f) < Math.max(o.width, (lw || 2.5) * d))) out.push(q);
        return out;
    }
    figure(options = {}) { return spectrumFigure({ ...this, what: 'Power density', unit: this.unit }, options); }
    get text() { return `${this.method === 'multitaper' ? `Multitaper spectrum, ${this.segments} tapers` : `Welch's average of ${this.segments} segments of ${this.n} samples`}: ${say(this.bandwidth)} Hz to a value, up to ${say(this.rate / 2)} Hz.`; }
}

/**
 * Two signals sampled together: their cross-spectrum and what y does when x
 * moves. Gives { f, re, im, pxx, pyy, coherence, floor (coherence that chance
 * alone passes in one bin of twenty), gain, phase (degrees, unwrapped), error
 * (of the gain, as a part of it), rate }; `transfer(k)` is y over x as [re, im].
 */
export function cross(x, y, options = {}) {
    only('cross', options, ['rate', 'segment', 'overlap', 'window', 'detrend', 'units']);
    const { rate = 1, overlap = 0.5, window = 'hann', units = ['', ''] } = options, u = samples(x, 'the first signal', 16), v = samples(y, 'the second signal', 16);
    if (u.length !== v.length) fail('input', `cross: ${u.length} samples of one and ${v.length} of the other`);
    const { n, step, count } = cut(u.length, { segment: options.segment, overlap }), w = windowOf(window, n), P = realPlanFor(n), m = P.bins, list = () => new Float64Array(m), ar = list(), ai = list(), br = list(), bi = list(), re = list(), im = list(), pxx = list(), pyy = list();
    if (count < 2) fail('input', 'cross: with one segment every coherence is 1; give a shorter segment');
    let e = 0;
    for (const a of w) e += a * a;
    for (let s = 0; s < count; s++) {
        const a = detrend(u.subarray(s * step, s * step + n), options.detrend ?? 'mean'), b = detrend(v.subarray(s * step, s * step + n), options.detrend ?? 'mean');
        for (let i = 0; i < n; i++) { a[i] *= w[i]; b[i] *= w[i]; }
        P.run(a, ar, ai); P.run(b, br, bi);
        for (let k = 0; k < m; k++) { const c = sided(k, n) / (rate * e * count); pxx[k] += c * (ar[k] ** 2 + ai[k] ** 2); pyy[k] += c * (br[k] ** 2 + bi[k] ** 2); re[k] += c * (ar[k] * br[k] + ai[k] * bi[k]); im[k] += c * (ar[k] * bi[k] - ai[k] * br[k]); }
    }
    const K = freedom(w, step, count) / 2, coherence = re.map((a, k) => (pxx[k] * pyy[k] > 0 ? Math.min(1, (a * a + im[k] ** 2) / (pxx[k] * pyy[k])) : 0)), gain = re.map((a, k) => (pxx[k] > 0 ? Math.hypot(a, im[k]) / pxx[k] : 0)), phase = list();
    let last = 0;
    for (let k = 0; k < m; k++) { let a = (Math.atan2(im[k], re[k]) * 180) / Math.PI; a += 360 * Math.round((last - a) / 360); phase[k] = a; if (coherence[k] > 0.3) last = a; }
    return {
        f: grid(m, n, rate), re, im, pxx, pyy, coherence, gain, phase, rate, segments: count, floor: 1 - 0.05 ** (1 / Math.max(1e-9, K - 1)),
        error: coherence.map((c) => (c > 0 ? Math.sqrt((1 - c) / (2 * K * c)) : Infinity)),
        transfer: (k) => [re[k] / pxx[k], im[k] / pxx[k]],
        figure(options2) {
            const f = this.f.subarray(1), at = (q) => q.subarray(1);
            return stack([
                panel([{ name: 'gain', x: f, y: at(gain) }], { x: 'Frequency (Hz)', y: `Gain${units[0] || units[1] ? ` (${units[1]}/${units[0]})` : ''}`, logY: true, title: 'What the second does for the first' }),
                panel([{ name: 'phase', x: f, y: at(phase) }], { x: 'Frequency (Hz)', y: 'Phase (degrees)' }),
                panel([{ name: 'coherence', x: f, y: at(coherence) }], { x: 'Frequency (Hz)', y: 'Coherence', domainY: [0, 1], marks: [level(this.floor, 'by chance')] }),
            ], options2);
        },
    };
}
export const coherence = (x, y, options) => { const c = cross(x, y, options); return { f: c.f, coherence: c.coherence, floor: c.floor }; };

/**
 * The spectrum as it changes: { t (the middle of each segment, s), f, p (for
 * each time a list by frequency), bandwidth }, with `figure({ floor: 80 })` in dB.
 */
export function spectrogram(x, options = {}) {
    only('spectrogram', options, ['rate', 'segment', 'overlap', 'window', 'detrend', 'unit']);
    const { rate = 1, window = 'hann', overlap = 0.75, unit = '' } = options, v = samples(x, 'the signal', 8), { n, step, count } = cut(v.length, { segment: options.segment || Math.max(32, 2 ** Math.round(Math.log2(Math.sqrt(v.length) * 2))), overlap }), w = windowOf(window, n), P = realPlanFor(n), m = P.bins, re = new Float64Array(m), im = new Float64Array(m), p = [], t = new Float64Array(count);
    let e = 0;
    for (const a of w) e += a * a;
    for (let s = 0; s < count; s++) {
        const y = detrend(v.subarray(s * step, s * step + n), options.detrend ?? 'mean');
        for (let i = 0; i < n; i++) y[i] *= w[i];
        P.run(y, re, im);
        p.push(Float64Array.from(re, (a, k) => ((a * a + im[k] * im[k]) * sided(k, n)) / (rate * e)));
        t[s] = (s * step + (n - 1) / 2) / rate;
    }
    const f = grid(m, n, rate);
    return {
        t, f, p, rate, bandwidth: (windowFigures(w).noise * rate) / n,
        figure({ floor = 80, ...more } = {}) {
            let top = 0;
            for (const r of p) for (const a of r) if (a > top) top = a;
            const least = dB(top || 1) - floor;
            return mapFigure({ t, f, values: p.map((r) => r.map((a) => Math.max(least, dB(a || 1e-300)))), label: `dB of ${unit || '1'}²/Hz` }, { title: 'Spectrum over time', ...more });
        },
    };
}

/**
 * Tops of any list y: [{ at (between samples), i, height, prominence, width }],
 * highest prominence first. `prominence` is how far one must go down before
 * climbing higher; `least` is the least of it that counts (3 times the spread of
 * the steps), `distance` samples part any two.
 */
export function peaks(y, { least = null, height = -Infinity, distance = 1, count = Infinity } = {}) {
    const v = samples(y, 'the list'), n = v.length, tops = [];
    let need = least;
    if (need === null) { const d = new Float64Array(Math.max(1, n - 1)); for (let i = 1; i < n; i++) d[i - 1] = Math.abs(v[i] - v[i - 1]); need = 3 * median(d); }
    for (let i = 1; i + 1 < n; i++) {
        if (!(v[i] > v[i - 1])) continue;
        let j = i;
        while (j + 1 < n && v[j + 1] === v[i]) j++;
        if (j + 1 < n && v[j + 1] < v[i] && v[i] >= height) tops.push([i, j]);
        i = j;
    }
    // Each side: down to the least value before something higher, by a stack of the tops still standing.
    const side = (from, to, by) => {
        const out = new Float64Array(n), S = [];
        for (let i = from; i !== to; i += by) { let low = v[i]; while (S.length && v[S[S.length - 1]] <= v[i]) low = Math.min(low, out[S.pop()]); out[i] = low; S.push(i); }
        return out;
    };
    const L = tops.length ? side(0, n, 1) : null, R = tops.length ? side(n - 1, -1, -1) : null, all = [];
    for (const [i, j] of tops) {
        const prominence = v[i] - Math.max(L[i], R[j]);
        if (!(prominence >= need) || prominence <= 0) continue;
        const half = v[i] - prominence / 2, [d, top] = i === j ? vertex(v[i - 1], v[i], v[i + 1]) : [(j - i) / 2, v[i]];
        let a = i, b = j;
        while (a > 0 && v[a] > half) a--;
        while (b < n - 1 && v[b] > half) b++;
        all.push({ at: i + d, i, height: top, prominence, width: b - (half - v[b]) / (v[b - 1] - v[b] || 1) - (a + (half - v[a]) / (v[a + 1] - v[a] || 1)) });
    }
    all.sort((p, q) => q.prominence - p.prominence);
    const out = [];
    for (const p of all) { if (out.length >= count) break; if (distance <= 1 || !out.some((q) => Math.abs(q.at - p.at) < distance)) out.push(p); }
    return out;
}

/**
 * One tone near `near` Hz (or the strongest there is), as exactly as the noise
 * lets it be told: { f, amplitude, phase (radians, of a cosine at the first
 * sample), error (of f, Hz: the least any method could have), rest (the root mean square of what is left) }.
 */
export function tone(x, { rate = 1, near = null, within = null } = {}) {
    const v = detrend(samples(x, 'the signal', 8)), n = v.length, w = windowOf('hann', n), P = realPlanFor(n), re = new Float64Array(P.bins), im = new Float64Array(P.bins), y = v.map((a, i) => a * w[i]), reach = within || (4 * rate) / n;
    P.run(y, re, im);
    let k = 0, top = -1;
    for (let i = 1; i < P.bins; i++) { if (near !== null && Math.abs((i * rate) / n - near) > reach) continue; const a = re[i] ** 2 + im[i] ** 2; if (a > top) { top = a; k = i; } }
    if (top < 0) fail('input', `tone: no bin within ${say(reach)} Hz of ${say(near)}`);
    // The transform at any frequency, by turning once a sample.
    const power = (c) => { const a = (2 * Math.PI * c) / n, ca = Math.cos(a), sa = Math.sin(a); let r = 0, q = 0, u = 1, s = 0; for (let i = 0; i < n; i++) { r += y[i] * u; q += y[i] * s; const t = u * ca - s * sa; s = u * sa + s * ca; u = t; } return r * r + q * q; };
    let a = k - 1, b = k + 1;
    const g = (Math.sqrt(5) - 1) / 2;
    let c = b - g * (b - a), d = a + g * (b - a), pc = power(c), pd = power(d);
    for (let i = 0; i < 40; i++) { if (pc > pd) { b = d; d = c; pd = pc; c = b - g * (b - a); pc = power(c); } else { a = c; c = d; pc = pd; d = a + g * (b - a); pd = power(d); } }
    const f = ((a + b) / 2 / n) * rate, o = (2 * Math.PI * f) / rate;
    let cc = 0, ss = 0, cs = 0, yc = 0, ys = 0;
    for (let i = 0; i < n; i++) { const p = Math.cos(o * i), q = Math.sin(o * i); cc += p * p; ss += q * q; cs += p * q; yc += v[i] * p; ys += v[i] * q; }
    const D = cc * ss - cs * cs || 1, A = (yc * ss - ys * cs) / D, B = (ys * cc - yc * cs) / D, amplitude = Math.hypot(A, B);
    let left = 0;
    for (let i = 0; i < n; i++) left += (v[i] - A * Math.cos(o * i) - B * Math.sin(o * i)) ** 2;
    left /= n;
    return { f, amplitude, phase: Math.atan2(-B, A), error: (Math.sqrt((24 * left) / (amplitude ** 2 * n * (n * n - 1))) * rate) / (2 * Math.PI), rest: Math.sqrt(left) };
}

/**
 * Periods in samples at uneven times (Lomb and Scargle, with the mean fitted
 * too): { f, power (0 to 1: the share of the spread a sine there explains),
 * best: { f, period, power, amplitude, chance } }, `chance` being that noise alone gives so high a
 * peak anywhere looked at. Frequencies go from 1 / span `to` half the middle rate unless told.
 */
export function lombScargle(t, x, { from = null, to = null, fine = 6, error = null } = {}) {
    const T = samples(t, 'the times', 5), y = samples(x, 'the signal', 5), n = T.length;
    if (y.length !== n) fail('input', `lombScargle: ${n} times and ${y.length} values`);
    let lo = Infinity, hi = -Infinity;
    for (const a of T) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
    const span = hi - lo, w = error ? Float64Array.from(error, (e) => 1 / (e * e)) : new Float64Array(n).fill(1), all = sum(w);
    if (!(span > 0)) fail('input', 'lombScargle: all the times are the same');
    const first = from ?? 1 / span, last = to ?? n / span / 2, step = 1 / (fine * span), count = Math.max(1, Math.floor((last - first) / step) + 1), f = Float64Array.from({ length: count }, (_, k) => first + k * step), power = new Float64Array(count);
    let Y = 0, YY = 0;
    for (let i = 0; i < n; i++) { w[i] /= all; Y += w[i] * y[i]; }
    for (let i = 0; i < n; i++) YY += w[i] * (y[i] - Y) ** 2;
    if (!(YY > 0)) fail('input', 'lombScargle: the signal never changes');
    const c = new Float64Array(n), s = new Float64Array(n), dc = new Float64Array(n), ds = new Float64Array(n);
    for (let i = 0; i < n; i++) { const d = 2 * Math.PI * step * (T[i] - lo); dc[i] = Math.cos(d); ds[i] = Math.sin(d); }
    const fit = () => {
        let C = 0, S = 0, YC = 0, YS = 0, CC = 0, CS = 0;
        for (let i = 0; i < n; i++) { const a = w[i] * c[i], b = w[i] * s[i], v = y[i] - Y; C += a; S += b; YC += a * v; YS += b * v; CC += a * c[i]; CS += a * s[i]; }
        const SS = 1 - CC - S * S;
        CC -= C * C; CS -= C * S;
        const D = CC * SS - CS * CS;
        // Where sine and cosine are one at these times, whichever of them there is.
        if (Math.abs(D) < 1e-12) return { p: CC > SS ? (YC * YC) / (CC * YY || 1) : (YS * YS) / (SS * YY || 1), a: CC > SS ? YC / CC : 0, b: CC > SS ? 0 : YS / (SS || 1) };
        return { p: (SS * YC * YC + CC * YS * YS - 2 * CS * YC * YS) / (YY * D), a: (YC * SS - YS * CS) / D, b: (YS * CC - YC * CS) / D };
    };
    const set = (q) => { for (let i = 0; i < n; i++) { const a = 2 * Math.PI * q * (T[i] - lo); c[i] = Math.cos(a); s[i] = Math.sin(a); } };
    for (let k = 0; k < count; k++) {
        // Turned on from the frequency before, and set afresh now and then.
        if (k % 256 === 0) set(f[k]); else for (let i = 0; i < n; i++) { const a = c[i] * dc[i] - s[i] * ds[i]; s[i] = s[i] * dc[i] + c[i] * ds[i]; c[i] = a; }
        power[k] = fit().p;
    }
    let k = 0;
    for (let i = 1; i < count; i++) if (power[i] > power[k]) k = i;
    const d = k > 0 && k < count - 1 ? vertex(power[k - 1], power[k], power[k + 1])[0] : 0, at = f[k] + d * step;
    set(at);
    const { p, a, b } = fit(), z = Math.min(1 - 1e-15, Math.max(p, power[k])), m = T.reduce((q, v) => q + v, 0) / n, spread = T.reduce((q, v) => q + (v - m) ** 2, 0) / n;
    // Baluev's bound on the chance of a peak so high.
    const single = (1 - z) ** ((n - 3) / 2), tau = last * Math.sqrt(4 * Math.PI * spread) * (1 - z) ** ((n - 4) / 2) * Math.sqrt(((n - 1) * z) / 2), chance = Math.min(1, single + (1 - single) * -Math.expm1(-tau));
    return {
        f, power, best: { f: at, period: 1 / at, power: z, amplitude: Math.hypot(a, b), chance },
        figure: (options) => lines([{ name: 'power', x: f, y: power }], { x: 'Frequency (Hz)', y: 'Share of the spread explained', title: 'Lomb-Scargle periodogram', marks: named([{ x: at, y: z, text: `${say(1 / at, 4)} s` }]) }, options),
    };
}
