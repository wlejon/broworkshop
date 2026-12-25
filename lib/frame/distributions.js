// lib/frame/distributions.js — the distributions tests and models ask: how much
// lies below a value, above it, and where a share is reached.
//
// `above` is worked out on its own and not as 1 - `below`, so that a p-value of
// 1e-40 is that and not 0.

// --- the functions under them ---------------------------------------------------------------------

const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
/** The log of the gamma function, for x above 0. */
export function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    let a = 0.99999999999980993;
    for (let i = 0; i < 8; i++) a += LANCZOS[i] / (x + i + 1);
    const t = x + 7.5;
    return 0.9189385332046727 + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
export const lchoose = (n, k) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
const lbeta = (a, b) => lgamma(a) + lgamma(b) - lgamma(a + b);

/** A continued fraction's factor this near 1 differs from it by rounding alone; going on would only gather more of that. */
const ROUNDING = 5e-16;

/** The incomplete gamma function's two shares, [below x, above x]. */
export function gammaShares(a, x) {
    if (x !== x || a !== a) return [NaN, NaN];
    if (x <= 0) return [0, 1];
    if (x === Infinity) return [1, 0];
    const front = Math.exp(a * Math.log(x) - x - lgamma(a));
    if (x < a + 1) {
        let term = 1 / a, s = term;
        for (let n = 1; n < 10000; n++) { term *= x / (a + n); s += term; if (term < s * 1e-17) break; }
        const p = Math.min(1, front * s);
        return [p, 1 - p];
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 10000; i++) {
        const an = -i * (i - a);
        b += 2;
        d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
        c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
        d = 1 / d;
        const f = d * c;
        h *= f;
        if (Math.abs(f - 1) < ROUNDING) break;
    }
    const q = front * h;
    return [1 - q, q];
}

/** The incomplete beta function at x, where y = 1 - x is given for its own digits: [below, above]. */
export function betaShares(a, b, x, y = 1 - x) {
    if (x !== x || a !== a || b !== b) return [NaN, NaN];
    if (x <= 0) return [0, 1];
    if (y <= 0) return [1, 0];
    if (x > (a + 1) / (a + b + 2)) { const [p, q] = betaShares(b, a, y, x); return [q, p]; }
    const front = Math.exp(a * Math.log(x) + b * Math.log(y) - lbeta(a, b)) / a, small = 1e-300;
    let c = 1, d = 1 - ((a + b) * x) / (a + 1);
    d = 1 / (Math.abs(d) < small ? small : d);
    let h = d;
    for (let m = 1; m < 10000; m++) {
        const step = (t) => { d = 1 + t * d; d = 1 / (Math.abs(d) < small ? small : d); c = 1 + t / c; if (Math.abs(c) < small) c = small; h *= d * c; return d * c; };
        step((m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)));
        if (Math.abs(step((-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))) - 1) < ROUNDING) break;
    }
    const p = Math.min(1, front * h);
    return [p, 1 - p];
}

/** 1 - erf(x), with its digits far out. */
export function erfc(x) { const [p, q] = gammaShares(0.5, x * x); return x >= 0 ? q : 1 + p; }
export function erf(x) { const p = gammaShares(0.5, x * x)[0]; return x >= 0 ? p : -p; }

/** The place in (lo, hi) where a rising function reaches 0; ends may be infinite. */
function solve(f, lo, hi, start) {
    if (lo === -Infinity || hi === Infinity) {
        let step = 1, a = start, b = start;
        while (f(a) > 0 && a > -1e300) { b = a; a = lo > -Infinity ? (a + lo) / 2 : a - step; step *= 2; if (a - lo < 1e-300) return lo; }
        while (f(b) < 0 && b < 1e300) { a = Math.max(a, b); b += step; step *= 2; }
        lo = a; hi = b;
    }
    for (let i = 0; i < 2000; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (f(m) < 0) lo = m; else hi = m; }
    return lo + (hi - lo) / 2;
}

// --- distributions ---------------------------------------------------------------------------------

/** A continuous one from its two shares; `at(p)` is where the share p lies below, `beyond(p)` where p lies above. */
function continuous(density, shares, lo, hi, start) {
    const at = (p, up) => {
        if (!(p >= 0 && p <= 1)) return NaN;
        if (p === 0 || p === 1) return (p === 0) === up ? hi : lo;
        // Asked of whichever share is the smaller, which has the digits.
        return up ? solve((x) => p - shares(x)[1], lo, hi, start) : p <= 0.5 ? solve((x) => shares(x)[0] - p, lo, hi, start) : solve((x) => 1 - p - shares(x)[1], lo, hi, start);
    };
    return { density, below: (x) => shares(x)[0], above: (x) => shares(x)[1], at: (p) => at(p, false), beyond: (p) => at(p, true) };
}

/** `normal(mean, sd)`, like all here `{ density(x), below(x), above(x), at(p), beyond(p) }`. */
export function normal(mean = 0, sd = 1) {
    const shares = (x) => { const z = (x - mean) / sd, q = erfc(Math.abs(z) / Math.SQRT2) / 2; return z < 0 ? [q, 1 - q] : [1 - q, q]; };
    return continuous((x) => Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * 2.5066282746310002), shares, -Infinity, Infinity, mean);
}
export function studentT(df) {
    if (df === Infinity) return normal();
    const shares = (t) => { if (t !== t) return [NaN, NaN]; const s = df + t * t, q = t * t === Infinity ? 0 : betaShares(df / 2, 0.5, df / s, (t * t) / s)[0] / 2; return t < 0 ? [q, 1 - q] : [1 - q, q]; };
    const c = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    return continuous((t) => Math.exp(c - ((df + 1) / 2) * Math.log1p((t * t) / df)), shares, -Infinity, Infinity, 0);
}
export const chiSquared = (df) => gammaDistribution(df / 2, 2);
export function fDistribution(d1, d2) {
    const shares = (x) => { if (x <= 0) return [0, 1]; if (x === Infinity) return [1, 0]; const s = d2 + d1 * x, [p, q] = betaShares(d2 / 2, d1 / 2, d2 / s, (d1 * x) / s); return [q, p]; };
    return continuous((x) => (x <= 0 ? 0 : Math.exp(0.5 * (d1 * Math.log(d1) + d2 * Math.log(d2)) + (d1 / 2 - 1) * Math.log(x) - ((d1 + d2) / 2) * Math.log(d2 + d1 * x) - lbeta(d1 / 2, d2 / 2))), shares, 0, Infinity, 1);
}
export function gammaDistribution(shape, scale = 1) {
    return continuous((x) => (x < 0 ? 0 : Math.exp((shape - 1) * Math.log(x / scale) - x / scale - lgamma(shape)) / scale), (x) => gammaShares(shape, x / scale), 0, Infinity, shape * scale);
}
export function betaDistribution(a, b) { return continuous((x) => (x < 0 || x > 1 ? 0 : Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - lbeta(a, b))), (x) => betaShares(a, b, x), 0, 1, 0.5); }

/** Of whole numbers `below(k)` includes k and `above(k)` does not; `at(p)` is the least k with p at or below it. */
function discrete(density, shares, most) {
    const at = (p) => { let lo = -1, hi = 1; if (!(p >= 0 && p <= 1)) return NaN; if (p === 1) return most; while (hi < most && shares(hi)[0] < p) hi = Math.min(most, hi * 2); while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (shares(m)[0] >= p * (1 - 1e-14)) hi = m; else lo = m; } return hi; };
    return { density, below: (k) => shares(Math.floor(k))[0], above: (k) => shares(Math.floor(k))[1], at };
}
export function binomial(n, p) { return discrete((k) => (k < 0 || k > n ? 0 : p === 0 ? +(k === 0) : p === 1 ? +(k === n) : Math.exp(lchoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p))), (k) => (k < 0 ? [0, 1] : k >= n ? [1, 0] : betaShares(n - k, k + 1, 1 - p, p)), n); }
export function poisson(mean) { return discrete((k) => (k < 0 ? 0 : Math.exp(k * Math.log(mean) - mean - lgamma(k + 1))), (k) => { if (k < 0) return [0, 1]; const [p, q] = gammaShares(k + 1, mean); return [q, p]; }, Infinity); }

// --- of the tests that go by ranks and steps -----------------------------------------------------------

/** How often the greatest gap between a sample of n and its distribution is `d` or more. */
export function kolmogorovAbove(n, d) {
    if (d <= 0) return 1;
    if (d >= 1) return 0;
    const s = d * d * n;
    if (s > 7.24 || (s > 3.76 && n > 99)) return Math.min(1, 2 * Math.exp(-(2.000071 + 0.331 / Math.sqrt(n) + 1.409 / n) * s));
    if (n > 1000) return kolmogorovLimit(Math.sqrt(n) * d);
    // Marsaglia, Tsang and Wang (2003): an entry of a matrix raised to the n.
    const k = Math.floor(n * d) + 1, m = 2 * k - 1, h = k - n * d, H = new Float64Array(m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) H[i * m + j] = i - j + 1 < 0 ? 0 : 1;
    for (let i = 0; i < m; i++) { H[i * m] -= h ** (i + 1); H[(m - 1) * m + i] -= h ** (m - i); }
    H[(m - 1) * m] += 2 * h - 1 > 0 ? (2 * h - 1) ** m : 0;
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) for (let g = 1; g <= i - j + 1; g++) H[i * m + j] /= g;
    const times = (A, B) => { const C = new Float64Array(m * m); for (let i = 0; i < m; i++) for (let l = 0; l < m; l++) { const a = A[i * m + l]; if (a) for (let j = 0; j < m; j++) C[i * m + j] += a * B[l * m + j]; } return C; };
    let out = null, e = 0, base = H, be = 0;
    const tame = (A) => { let x = 0; if (A[(k - 1) * m + k - 1] > 1e140) { for (let i = 0; i < A.length; i++) A[i] *= 1e-140; x = 140; } return x; };
    for (let p = n; p > 0; p = Math.floor(p / 2)) {
        if (p % 2) { out = out ? times(out, base) : base.slice(); e += be; e += tame(out); }
        if (p > 1) { base = times(base, base); be *= 2; be += tame(base); }
    }
    let r = out[(k - 1) * m + k - 1];
    for (let i = 1; i <= n; i++) { r *= i / n; if (r < 1e-140) { r *= 1e140; e -= 140; } }
    return Math.min(1, Math.max(0, 1 - r * 10 ** e));
}
/** The same for endless samples, of sqrt(n) d. */
export function kolmogorovLimit(x) {
    if (x <= 0) return 1;
    if (x < 1) { let s = 0; for (let k = 1; k < 40; k += 2) s += Math.exp((-k * k * Math.PI * Math.PI) / (8 * x * x)); return 1 - (Math.sqrt(2 * Math.PI) / x) * s; }
    let s = 0;
    for (let k = 1; k < 100; k++) { const t = Math.exp(-2 * k * k * x * x); s += k % 2 ? t : -t; if (t < 1e-18) break; }
    return Math.min(1, 2 * s);
}
/** How often two samples of m and n from one distribution are `d` or more apart at their widest; without ties. */
export function smirnovAbove(m, n, d) {
    const q = (0.5 + Math.floor(d * m * n - 1e-7)) / (m * n), u = new Float64Array(n + 1);
    for (let j = 0; j <= n; j++) u[j] = j / n > q ? 0 : 1;
    for (let i = 1; i <= m; i++) {
        const w = i / (i + n);
        u[0] = i / m > q ? 0 : w * u[0];
        for (let j = 1; j <= n; j++) u[j] = Math.abs(i / m - j / n) > q ? 0 : w * u[j] + u[j - 1];
    }
    return Math.min(1, Math.max(0, 1 - u[n]));
}

/** The share of all orders of m and n values in which the first ones beat `u` pairs, as a list over u. */
export function mannWhitneyShares(m, n) {
    // The Gaussian binomial, multiplied up and divided down one factor at a time.
    const top = m * n, c = new Float64Array(top + 1);
    c[0] = 1;
    for (let i = 1; i <= m; i++) {
        for (let u = top; u >= n + i; u--) c[u] -= c[u - n - i];
        for (let u = i; u <= top; u++) c[u] += c[u - i];
    }
    const all = c.reduce((a, b) => a + b, 0);
    return c.map((x) => x / all);
}
/** The share of all signs given to the ranks 1 to n whose positive ones add up to v, as a list over v. */
export function signedRankShares(n) {
    const top = (n * (n + 1)) / 2, c = new Float64Array(top + 1);
    c[0] = 1;
    for (let i = 1; i <= n; i++) for (let v = top; v >= i; v--) c[v] += c[v - i];
    return c.map((x) => x / 2 ** n);
}
