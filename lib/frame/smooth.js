// lib/frame/smooth.js — densities, smooth lines, and series in time: their
// season and trend taken apart, and carried on.

import { normal } from './distributions.js';
import { minimize } from './linalg.js';
import { complete, mean, median, numbers, present, quantileSorted, sd, sorted, variance } from './summary.js';

/** How wide a density's bell should be: 'nrd0' (Silverman's, with the lesser of two spreads) or 'scott'. */
export function bandwidth(x, rule = 'nrd0') {
    const s = sorted(x), n = s.length, a = sd(s), b = (quantileSorted(s, 0.75) - quantileSorted(s, 0.25)) / 1.34, spread = Math.min(a, b) || a || Math.abs(s[0]) || 1;
    const f = { nrd0: 0.9, scott: 1.06 }[rule];
    if (!f) throw new Error(`frame: a bandwidth is a number, 'nrd0' or 'scott', not "${rule}"`);
    return f * spread * n ** -0.2;
}
/**
 * The density of values: `{ x, y, bandwidth, n }`, y at `points` even places, or
 * at `at`. `low` and `high` are walls the values cannot pass (0, for a price):
 * what would leak through one is folded back.
 */
export function density(values, { bandwidth: h = 'nrd0', points = 512, at, cut = 3, low = -Infinity, high = Infinity, weights } = {}) {
    const [v, w0] = weights ? complete(values, weights).lists : [present(values), null], n = v.length;
    if (!n) throw new Error('frame: no values to take a density of');
    if (typeof h !== 'number') h = bandwidth(v, h);
    if (!(h > 0)) throw new Error('frame: a bandwidth must be above 0');
    let lo = Infinity, hi = -Infinity, all = 0;
    for (let i = 0; i < n; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; all += w0 ? w0[i] : 1; }
    let at0 = v, w = w0;
    if (n > 4096) {
        // Many values are shared out between the places of a fine grid first.
        const m = Math.max(2, Math.min(16384, Math.ceil(((hi - lo) / h) * 20) + 1)), step = (hi - lo) / (m - 1) || 1;
        at0 = Float64Array.from({ length: m }, (_, i) => lo + i * step); w = new Float64Array(m);
        for (let i = 0; i < n; i++) { const u = (v[i] - lo) / step, k = Math.min(m - 2, Math.floor(u)), f = u - k, q = w0 ? w0[i] : 1; w[k] += q * (1 - f); w[k + 1] += q * f; }
    }
    const from = Math.max(low, lo - cut * h), to = Math.min(high, hi + cut * h), x = at ? numbers(at) : Float64Array.from({ length: points }, (_, i) => from + ((to - from) * i) / (points - 1)), y = new Float64Array(x.length), c = 1 / (all * h * Math.sqrt(2 * Math.PI));
    const add = (p) => { let s = 0; for (let i = 0; i < at0.length; i++) { const u = (p - at0[i]) / h; if (u < 9 && u > -9) s += (w ? w[i] : 1) * Math.exp(-0.5 * u * u); } return s; };
    for (let j = 0; j < x.length; j++) { const p = x[j]; if (p < low || p > high) continue; y[j] = c * (add(p) + (low > -Infinity ? add(2 * low - p) : 0) + (high < Infinity ? add(2 * high - p) : 0)); }
    return { x, y, bandwidth: h, n };
}

// --- local fits ------------------------------------------------------------------------------------------

/** The curve of degree 0, 1 or 2 through y about x0, near rows counting most (tricube); rows l to r of rising x. */
function local(x, y, w, l, r, x0, h, degree) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
    for (let i = l; i < r; i++) {
        const u = h > 0 ? (x[i] - x0) / h : 0, a = Math.abs(u);
        if (a >= 1) continue;
        const k = (1 - a * a * a) ** 3 * (w ? w[i] : 1), ku = k * u, kuu = ku * u;
        s0 += k; s1 += ku; s2 += kuu; s3 += kuu * u; s4 += kuu * u * u; t0 += k * y[i]; t1 += ku * y[i]; t2 += kuu * y[i];
    }
    if (!(s0 > 0)) return NaN;
    if (degree === 2) { const a = s2 * s4 - s3 * s3, b = s1 * s4 - s2 * s3, c = s1 * s3 - s2 * s2, D = s0 * a - s1 * b + s2 * c; if (Math.abs(D) > 1e-10 * s0 * s0 * s0) return (t0 * a - t1 * b + t2 * c) / D; }
    const D = s0 * s2 - s1 * s1;
    return degree && D > 1e-10 * s0 * s0 ? (t0 * s2 - t1 * s1) / D : t0 / s0;
}

/**
 * A smooth line through points: `{ x, y, fitted, residuals, at(x) }`, x rising.
 * `span` is the share of points each place looks at, `degree` 1 or 2, `robust`
 * how many times over far-off points are made to count less. `points` gives the
 * line at that many even places as `line`.
 */
export function loess(xs, ys, { span = 0.75, degree = 2, robust = 0, points = 0 } = {}) {
    const { lists: [a, b] } = complete(xs, ys), n = a.length, order = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i] - a[j]), x = Float64Array.from(order, (i) => a[i]), y = Float64Array.from(order, (i) => b[i]), q = Math.min(n, Math.max(degree + 1, Math.floor(span * n + 1e-9)));
    if (n < degree + 2) throw new Error(`frame: ${n} points are too few for a smooth line`);
    let w = null;
    const at = (x0) => {
        // The q points nearest x0: a run of the rising x, found by halving.
        let lo = 0, hi = n - q;
        while (lo < hi) { const m = (lo + hi) >> 1; if (x0 - x[m] > x[m + q] - x0) lo = m + 1; else hi = m; }
        const h = Math.max(x0 - x[lo], x[lo + q - 1] - x0) * (span > 1 ? span : 1) * 1.0000001;
        return local(x, y, w, lo, lo + q, x0, h, degree);
    };
    const all = () => { const f = new Float64Array(n); for (let i = 0; i < n; i++) f[i] = i && x[i] === x[i - 1] ? f[i - 1] : at(x[i]); return f; };
    let fitted = all();
    for (let k = 0; k < robust; k++) { w = lessened(y.map((v, i) => v - fitted[i])); if (!w) break; fitted = all(); }
    const line = points ? { x: Float64Array.from({ length: points }, (_, i) => x[0] + ((x[n - 1] - x[0]) * i) / (points - 1)) } : null;
    if (line) line.y = line.x.map(at);
    return { x, y, fitted, residuals: y.map((v, i) => v - fitted[i]), at, ...(line ? { line } : {}) };
}
/** Weights that let far-off rows count less (bisquare at six medians); null when there is no spread. */
function lessened(res) { const h = 6 * median(res.map(Math.abs)); return h > 0 ? res.map((r) => { const u = Math.abs(r) / h; return u < 0.001 ? 1 : u > 0.999 ? 0 : (1 - u * u) ** 2; }) : null; }

// --- series -------------------------------------------------------------------------------------------------

const whole = (x) => { const v = numbers(x); if (v.some((a) => a !== a)) throw new Error("frame: a series must have no gaps; fill them first (resample with fill, or window 'interpolate(x)')"); return v; };

/** The mean of the `width` values about each (`center`), or up to it; NaN where there are not as many. An even width about its middle counts its two ends by half. */
export function movingAverage(x, width, { center = true } = {}) {
    const v = numbers(x), n = v.length, out = new Float64Array(n).fill(NaN), even = center && width % 2 === 0, half = Math.floor(width / 2);
    for (let i = 0; i < n; i++) {
        const lo = center ? i - half : i - width + 1, hi = center ? i + half : i;
        if (lo < 0 || hi >= n) continue;
        let s = 0;
        for (let k = lo; k <= hi; k++) s += v[k];
        if (even) s -= (v[lo] + v[hi]) / 2;
        out[i] = s / width;
    }
    return out;
}

/** How a series goes with itself `k` steps before, for k from 0: `{ acf, pacf, band }`; within the band is what noise gives. */
export function autocorrelation(x, lags) {
    const v = whole(x), n = v.length, m = mean(v), most = Math.min(n - 1, lags ?? Math.floor(10 * Math.log10(n))), acf = new Float64Array(most + 1), pacf = new Float64Array(most + 1);
    let all = 0;
    for (let i = 0; i < n; i++) all += (v[i] - m) ** 2;
    for (let k = 0; k <= most; k++) { let s = 0; for (let i = k; i < n; i++) s += (v[i] - m) * (v[i - k] - m); acf[k] = s / all; }
    // Durbin and Levinson's recursion.
    let phi = [];
    pacf[0] = 1;
    for (let k = 1; k <= most; k++) { let a = acf[k], b = 1; for (let j = 0; j < phi.length; j++) { a -= phi[j] * acf[k - 1 - j]; b -= phi[j] * acf[j + 1]; } const p = a / b; phi = [...phi.map((f, j) => f - p * phi[phi.length - 1 - j]), p]; pacf[k] = p; }
    return { acf, pacf, band: 1.959964 / Math.sqrt(n) };
}
/** The number of steps after which a series comes round again, or null: the first clear peak of its autocorrelation once its trend is out. */
export function findPeriod(x, { most } = {}) {
    const v = whole(x), n = v.length, top = Math.min(most || Infinity, Math.floor(n / 2) - 1);
    if (top < 3) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += i; sy += v[i]; sxx += i * i; sxy += i * v[i]; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n, { acf } = autocorrelation(v.map((y, i) => y - a - b * i), top + 1);
    let best = null;
    for (let k = 2; k <= top; k++) if (acf[k] > acf[k - 1] && acf[k] >= acf[k + 1] && acf[k] > 0.2 && (best === null || acf[k] > acf[best] * 1.1)) best = k;
    return best;
}

const odd = (x) => { const k = Math.max(3, Math.ceil(x)); return k % 2 ? k : k + 1; };
/** Loess of an evenly spaced series with a window of q, at the places from..to (beyond the ends too). */
function evenLoess(y, w, q, degree, from, to) {
    const n = y.length, x = Float64Array.from({ length: n }, (_, i) => i), out = new Float64Array(to - from), k = Math.min(q, n);
    for (let t = from; t < to; t++) {
        const l = Math.max(0, Math.min(n - k, t - (k >> 1))), r = l + k;
        let h = Math.max(t - l, r - 1 - t);
        if (q > n) h += (q - n) / 2;
        const v = local(x, y, w, l, r, t, h * 1.001, degree);
        out[t - from] = v === v ? v : y[Math.max(0, Math.min(n - 1, t))];
    }
    return out;
}

/**
 * A series as trend + season + remainder (Cleveland's STL): `{ trend, seasonal,
 * remainder, period, strength: { trend, seasonal } }`, strengths from 0 to 1.
 * `season` is how many cycles are looked at together, 'same' when each cycle is
 * like the last; `robust` keeps odd values out of trend and season.
 */
export function decompose(x, { period, season = 'same', trend, robust = false } = {}) {
    const y = whole(x), n = y.length, p = period || findPeriod(y);
    if (!p) throw new Error('frame: no period was given, and none is to be seen');
    if (n < 2 * p) throw new Error(`frame: ${n} values are less than two cycles of ${p}`);
    const same = season === 'same', ns = same ? 10 * n + 1 : odd(Math.max(7, season)), nt = odd(trend || (1.5 * p) / (1 - 1.5 / ns)), nl = odd(p), outer = robust ? 15 : 0, inner = robust ? 1 : 2;
    let T = new Float64Array(n), S = new Float64Array(n), w = null;
    const average = (v, k) => { const out = new Float64Array(v.length - k + 1); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= k) s -= v[i - k]; if (i >= k - 1) out[i - k + 1] = s / k; } return out; };
    for (let o = 0; o <= outer; o++) {
        for (let it = 0; it < inner; it++) {
            // Each phase of the cycle smoothed by itself, a step beyond both ends.
            const C = new Float64Array(n + 2 * p);
            for (let j = 0; j < p; j++) { const m = Math.floor((n - 1 - j) / p) + 1, d = new Float64Array(m), dw = w && new Float64Array(m); for (let k = 0; k < m; k++) { d[k] = y[j + k * p] - T[j + k * p]; if (w) dw[k] = w[j + k * p]; } const s = evenLoess(d, dw, ns, same ? 0 : 1, -1, m + 1); for (let k = 0; k < m + 2; k++) C[j + k * p] = s[k]; }
            // What of it is slow belongs to the trend.
            const L = evenLoess(average(average(average(C, p), p), 3), null, nl, 1, 0, n);
            S = Float64Array.from({ length: n }, (_, i) => C[i + p] - L[i]);
            T = evenLoess(y.map((v, i) => v - S[i]), w, nt, 1, 0, n);
        }
        if (o < outer) { w = lessened(y.map((v, i) => v - T[i] - S[i])); if (!w) break; }
    }
    if (same) for (let j = 0; j < p; j++) { let s = 0, k = 0; for (let i = j; i < n; i += p) { s += S[i]; k++; } for (let i = j; i < n; i += p) S[i] = s / k; }
    const R = y.map((v, i) => v - T[i] - S[i]), left = variance(R), part = (v) => Math.max(0, 1 - left / (variance(v.map((a, i) => a + R[i])) || 1));
    return { trend: T, seasonal: S, remainder: R, period: p, strength: { trend: part(T), seasonal: part(S) } };
}

/**
 * Exponential smoothing: the level alone, with `trend` (true or 'damped') and
 * with `season` ('add', or 'multiply', which is the same of the logs) of a
 * `period`. Its shares alpha, beta, gamma and phi are fitted unless given.
 * `forecast(steps, { level })` gives `{ mean, low, high }`.
 */
export function smooth(x, { trend = false, season = null, period, alpha, beta, gamma, phi } = {}) {
    const raw = whole(x), n = raw.length, logs = season === 'multiply', p = season ? period || findPeriod(raw) : 0;
    if (season && season !== 'add' && !logs) throw new Error(`frame: season is 'add' or 'multiply', not "${season}"`);
    if (season && !p) throw new Error('frame: no period was given, and none is to be seen');
    if (n < (season ? 2 * p : 3)) throw new Error(`frame: ${n} values are too few${season ? ` for a season of ${p}` : ''}`);
    if (logs && raw.some((v) => v <= 0)) throw new Error("frame: a season that multiplies needs values above 0; season: 'add' does not");
    const y = logs ? raw.map(Math.log) : raw, begin = () => {
        if (!season) return { l: y[0], b: trend ? (y[Math.min(n - 1, 4)] - y[0]) / Math.min(n - 1, 4) : 0, s: null };
        const one = mean(y.subarray(0, p)), two = mean(y.subarray(p, 2 * p)), slope = (two - one) / p, b = trend ? slope : 0;
        return { l: one - (b * (p + 1)) / 2, b, s: Float64Array.from({ length: p }, (_, i) => (y[i] - one - slope * (i - (p - 1) / 2) + y[p + i] - two - slope * (i - (p - 1) / 2)) / 2) };
    };
    const run = (a, b, g, f, keep) => {
        const st = begin();
        let sse = 0;
        for (let i = 0; i < n; i++) {
            const base = st.l + f * st.b, k = p ? i % p : 0, e = y[i] - base - (p ? st.s[k] : 0);
            sse += e * e;
            if (keep) keep[i] = y[i] - e;
            st.l = base + a * e; st.b = trend ? f * st.b + a * b * e : 0;
            if (p) st.s[k] += g * (1 - a) * e;
        }
        return { ...st, sse };
    };
    // Shares are looked for on a scale without ends.
    const open = [['alpha', alpha, 0.3, true], ['beta', beta, 0.1, !!trend], ['gamma', gamma, 0.1, !!season], ['phi', phi, 0.9, trend === 'damped']], free = open.filter((o) => o[3] && o[1] === undefined), fixed = { alpha, beta: trend ? beta : 0, gamma: season ? gamma : 0, phi: trend === 'damped' ? phi : 1 };
    const undo = (name, u) => { const q = 1 / (1 + Math.exp(-u)); return name === 'phi' ? 0.8 + 0.198 * q : q; }, shares = (u) => { const o = { ...fixed }; free.forEach((x, i) => { o[x[0]] = undo(x[0], u[i]); }); return o; };
    let best = null;
    // From a few places, for there may be more than one hollow.
    for (const a0 of free.length ? [-2, 0, 2] : [0]) { const r = free.length ? minimize((u) => { const o = shares(u); return run(o.alpha, o.beta, o.gamma, o.phi).sse; }, free.map((f, i) => (i ? -2 : a0)), { step: 0.7 }) : { x: [], value: 0 }; if (!best || r.value < best.value) best = r; }
    const o = shares(best.x), back = logs ? Math.exp : (v) => v, kept = new Float64Array(n), st = run(o.alpha, o.beta, o.gamma, o.phi, kept), used = free.length + 1 + (trend ? 1 : 0) + (season ? p : 0), sigma2 = st.sse / Math.max(1, n - used);
    const forecast = (steps, { level = 0.95 } = {}) => {
        const q = normal().beyond((1 - level) / 2), out = { mean: new Float64Array(steps), low: new Float64Array(steps), high: new Float64Array(steps) };
        let v = 1, f = 0;
        for (let h = 1; h <= steps; h++) {
            f += o.phi ** h;
            const m = st.l + f * st.b + (p ? st.s[(n + h - 1) % p] : 0), s = Math.sqrt(sigma2 * v);
            out.mean[h - 1] = back(m); out.low[h - 1] = back(m - q * s); out.high[h - 1] = back(m + q * s);
            v += (o.alpha * (1 + o.beta * f) + (p && h % p === 0 ? o.gamma * (1 - o.alpha) : 0)) ** 2;
        }
        return out;
    };
    const fitted = kept.map(back);
    return { ...o, period: p || null, level: back(st.l), slope: st.b, fitted, residuals: raw.map((v, i) => v - fitted[i]), sse: st.sse, sigma: Math.sqrt(sigma2), aic: n * Math.log(st.sse / n) + 2 * used, forecast };
}
