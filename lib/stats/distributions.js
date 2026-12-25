// lib/stats/distributions.js — those that post-hoc tests, the intervals of effect
// sizes and power need, beside lib/frame's: the studentized range, and t, F and
// chi-square away from no effect. Each has `below(x)` and `above(x)`; the
// smaller of the two is worked out by itself, true to about 1e-13.

import { betaShares, gammaShares } from '/lib/frame/distributions.js';
import { lgamma, normal } from '/lib/frame/index.js';

// The normal's share below x, from a table and the four terms after it.
const LOW = -38, HIGH = 9, STEP = 1 / 64, PEAK = 0.3989422804014327;
let shares = null;
function phi(x) {
    if (x <= LOW) return 0;
    if (x >= HIGH) return 1;
    if (!shares) { const z = normal(); shares = Float64Array.from({ length: (HIGH - LOW) / STEP + 1 }, (_, i) => z.below(LOW + i * STEP)); }
    const i = Math.round((x - LOW) / STEP), c = LOW + i * STEP, d = x - c;
    return shares[i] + PEAK * Math.exp(-0.5 * c * c) * d * (1 - (c * d) / 2 + ((c * c - 1) * d * d) / 6 - ((c * c * c - 3 * c) * d * d * d) / 24);
}

/** The mean of `f(s)` over s, a standard deviation found from `df` degrees of freedom where the true one is 1. */
function overSpread(df, f) {
    if (df > 1e7) return f(1);
    // Even steps in the log of s, to where nothing is left: such a sum is exact but for rounding, if the steps are
    // well under the curve's width (its lean makes that finer than a normal curve would need).
    const c = Math.log(2) + (df / 2) * Math.log(df / 2) - lgamma(df / 2), h = Math.min(0.1, 1 / (2.5 * Math.sqrt(2 * df))), rest = (t) => df * (t - Math.exp(2 * t) / 2);
    let sum = 0;
    for (const way of [1, -1]) for (let k = way > 0 ? 0 : 1; ; k++) { const t = way * k * h, w = rest(t); if (w + df / 2 < -40) break; sum += Math.exp(c + w) * f(Math.exp(t)); }
    return Math.min(1, h * sum);
}

/** Where a function that goes one way crosses 0 between two places; NaN when it does not. */
export function root(f, a, b) {
    let fa = f(a), fb = f(b), side = 0;
    if (fa === 0) return a;
    if (fb === 0) return b;
    if (!(fa * fb < 0)) return NaN;
    for (let i = 0; i < 200 && Math.abs(b - a) > 1e-12 * (1 + Math.abs(a) + Math.abs(b)); i++) {
        let c = (a * fb - b * fa) / (fb - fa);
        if (i % 6 === 5 || !(c > Math.min(a, b) && c < Math.max(a, b))) c = (a + b) / 2;
        const fc = f(c);
        if (Math.abs(fc) < 1e-14) return c;
        if (fc * fb > 0) { b = c; fb = fc; if (side < 0) fa /= 2; side = -1; } else { a = c; fa = fc; if (side > 0) fb /= 2; side = 1; }
    }
    return (a + b) / 2;
}

/** Student's t when the truth lies `shift` standard errors from none. */
export function noncentralT(df, shift) {
    return { below: (t) => overSpread(df, (s) => phi(t * s - shift)), above: (t) => overSpread(df, (s) => phi(shift - t * s)) };
}

/** The mean of shares over Poisson counts of mean m, from the likeliest count outward. */
function overCounts(m, share) {
    const j0 = Math.floor(m), w0 = m > 0 ? Math.exp(j0 * Math.log(m) - m - lgamma(j0 + 1)) : 1, out = [0, 0];
    const add = (j, w) => { const s = share(j); out[0] += w * s[0]; out[1] += w * s[1]; };
    for (let j = j0, w = w0; w > 1e-18; j++, w *= m / j) add(j, w);
    for (let j = j0 - 1, w = (w0 * j0) / (m || 1); j >= 0 && w > 1e-18; w *= j / m, j--) add(j, w);
    return out.map((x) => Math.min(1, x));
}
/** F when the groups differ: `shift` is the sum of n (mean - all)^2 over the variance. */
export function noncentralF(d1, d2, shift) {
    const both = (x) => (x <= 0 ? [0, 1] : overCounts(shift / 2, (j) => betaShares(d1 / 2 + j, d2 / 2, (d1 * x) / (d1 * x + d2), d2 / (d1 * x + d2))));
    return { below: (x) => both(x)[0], above: (x) => both(x)[1] };
}
export function noncentralChi2(df, shift) {
    const both = (x) => overCounts(shift / 2, (j) => gammaShares(df / 2 + j, x / 2));
    return { below: (x) => both(x)[0], above: (x) => both(x)[1] };
}

/** How far the greatest and least of k means lie apart, in standard errors of one: Tukey's q. */
export function studentizedRange(k, df) {
    // Of k normal values, how often they spread wider than w; summed so that small shares keep their digits.
    const wider = (w) => {
        if (w <= 0) return 1;
        const h = 0.2, end = 9 + Math.min(w, 76) / 2;
        let sum = 0;
        for (let z = -9; z <= end; z += h) {
            const a = phi(z), c = phi(z - w), b = a - c;
            let m = 0, power = 1;
            for (let i = 0; i <= k - 2; i++) { m = m * b + power; power *= a; }
            sum += Math.exp(-0.5 * z * z) * c * m;
        }
        return Math.min(1, k * h * PEAK * sum);
    };
    const above = (q) => (q <= 0 ? 1 : overSpread(df, (s) => wider(q * s)));
    return { above, below: (q) => 1 - above(q), beyond: (p) => { let hi = 4; while (above(hi) > p && hi < 1e6) hi *= 2; return root((q) => above(q) - p, 0, hi); } };
}

// --- effects with their intervals ------------------------------------------------------------------------------

/** The shifts of t that a found t leaves possible. */
export function shiftOfT(t, df, level = 0.95) {
    const a = (1 - level) / 2, reach = 9 + Math.abs(t);
    return [root((d) => noncentralT(df, d).above(t) - a, t - reach, t + reach), root((d) => noncentralT(df, d).below(t) - a, t - reach, t + reach)];
}
/** The same of F or chi-square, whose shift is never below 0; `made(shift)` gives the distribution. */
export function shiftAbove0(x, made, level = 0.95) {
    const a = (1 - level) / 2, end = (tail) => { let hi = 10; while (tail(hi) && hi < 1e9) hi *= 2; return hi; }, low = (s) => made(s).above(x) - a, high = (s) => a - made(s).below(x);
    return [low(0) >= 0 ? 0 : root(low, 0, end((s) => low(s) < 0)), high(0) >= 0 ? 0 : root(high, 0, end((s) => high(s) < 0))];
}
