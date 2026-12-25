// lib/signal/common.js — what every part here begins with: samples as doubles,
// sums over them, trends taken out, and how a wrong argument is said.

import { fail, only, show } from '/lib/model/errors.js';

export { fail, only, show };

/** Samples as a Float64Array (the same one if it is one already); a missing or infinite one is an error that says where. */
export function samples(x, what = 'the signal', least = 1) {
    if (!x || typeof x === 'string' || !(x.length >= 0)) fail('input', `${what} is a list of numbers, not ${x === null ? 'null' : typeof x}`);
    const v = x instanceof Float64Array ? x : Float64Array.from(x);
    if (v.length < least) fail('input', `${what} has ${v.length} samples; ${least} are wanted at least`);
    for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) fail('input', `${what}: sample ${i} is ${v[i]}; fill the gaps first (evenly() does)`, { at: i });
    return v;
}
export function rateOf(rate) { if (!(rate > 0) || rate === Infinity) fail('input', `rate is samples a second, above zero, not ${rate}`); return rate; }

export const sum = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]; return s; };
export const mean = (x) => sum(x) / x.length;
export const energy = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return s; };
/** The mean square about the mean. */
export const variance = (x) => { const m = mean(x); let s = 0; for (let i = 0; i < x.length; i++) s += (x[i] - m) ** 2; return s / x.length; };
export const rms = (x) => Math.sqrt(energy(x) / x.length);
export const maxAbs = (x) => { let m = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } return m; };
export const extremes = (x) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < x.length; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; } return [lo, hi]; };
/** The value with a share p of the others below it, between neighbours in proportion. */
export function quantile(x, p) {
    const s = Float64Array.from(x).sort(), at = p * (s.length - 1), i = Math.floor(at);
    return i + 1 < s.length ? s[i] + (at - i) * (s[i + 1] - s[i]) : s[i];
}
export const median = (x) => quantile(x, 0.5);
/** The spread of what is normal in x, whatever outliers it has: the median distance from the median, as a standard deviation. */
export const robustSd = (x, mid = median(x)) => 1.4826022185056018 * median(Float64Array.from(x, (v) => Math.abs(v - mid)));
/** Fourth moment over the variance squared: 3 for normal noise, more where a few samples stand out. */
export function kurtosis(x) {
    const m = mean(x);
    let a = 0, b = 0;
    for (let i = 0; i < x.length; i++) { const d = (x[i] - m) ** 2; a += d; b += d * d; }
    return a > 0 ? (b * x.length) / (a * a) : 3;
}

/** The straight line of least squares through x against its places: value `at` the middle, `slope` for each sample. */
export function trend(x) {
    const n = x.length, c = (n - 1) / 2, at = mean(x);
    let s = 0, d = 0;
    for (let i = 0; i < n; i++) { s += (i - c) * x[i]; d += (i - c) ** 2; }
    return { at, slope: d ? s / d : 0 };
}
/** A copy without its mean ('mean'), or without its trend ('line'); false leaves it as it is. */
export function detrend(x, how = 'mean') {
    const v = Float64Array.from(x);
    if (!how) return v;
    if (how !== 'mean' && how !== 'line') fail('input', `detrend: 'mean', 'line' or false, not ${how}`);
    const { at, slope } = how === 'line' ? trend(v) : { at: mean(v), slope: 0 }, c = (v.length - 1) / 2;
    for (let i = 0; i < v.length; i++) v[i] -= at + slope * (i - c);
    return v;
}

/** The place of a parabola's top through three even values, from the middle one, and its height. */
export function vertex(a, b, c) {
    const d = a - 2 * b + c;
    if (d === 0) return [0, b];
    const at = Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d)));
    return [at, b - ((a - c) * at) / 4];
}

export const dB = (power) => 10 * Math.log10(power);
/** A number for a sentence: three or four figures, no exponent where it can be helped. */
export function say(x, figures = 3) {
    if (!Number.isFinite(x)) return String(x);
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a >= 1e6 || a < 1e-3) return x.toExponential(figures - 1);
    return a >= 10 ** figures ? String(Math.round(x)) : String(+x.toPrecision(figures));
}
/** A span of time in the unit it is easiest read in. */
export function sayTime(s) {
    const a = Math.abs(s);
    if (a === 0) return '0 s';
    if (a < 1e-3) return `${say(s * 1e6)} us`;
    if (a < 1) return `${say(s * 1e3)} ms`;
    if (a < 180) return `${say(s)} s`;
    if (a < 10800) return `${say(s / 60)} min`;
    if (a < 259200) return `${say(s / 3600)} h`;
    return `${say(s / 86400)} days`;
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
