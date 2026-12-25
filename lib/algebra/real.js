// lib/algebra/real.js: real numbers to any precision, with their error known.
//
// A Ball { m, r, e } is every number from (m - r) 2^e to (m + r) 2^e; m and r are
// BigInts, e a Number. Each function takes the precision p in bits and answers a
// ball that holds every value its arguments' balls allow, so "this ball is all
// above zero" is a proof. What cannot be said (a quotient by a ball round zero,
// an exponential too large) is null.

import { Q, babs, bitLength, fdiv, isqrt, bernoulli } from './num.js';

export class Ball {
    constructor(m, r, e) { this.m = m; this.r = r; this.e = e; }
    /** 1, -1, 0 for exactly zero, or null when the ball reaches both sides or touches zero. */
    sign() {
        if (this.m > this.r) return 1;
        if (-this.m > this.r) return -1;
        return this.m === 0n && this.r === 0n ? 0 : null;
    }
    isExactZero() { return this.m === 0n && this.r === 0n; }
    hasZero() { return babs(this.m) <= this.r; }
    /** The middle as a double. What no double can hold is 0 or endless, and is not written out to find that. */
    toNumber() {
        const size = bitLength(this.m) + this.e;
        if (this.m === 0n || size < -1080) return 0;
        if (size > 1025) return this.m < 0n ? -Infinity : Infinity;
        return ratio(this.m, this.e).toNumber();
    }
    /** The binary exponent the error is below, -Infinity for none. */
    errorExponent() { return this.r === 0n ? -Infinity : bitLength(this.r) + this.e; }
    /** The binary exponent its size is below. */
    sizeExponent() { const a = babs(this.m) + this.r; return a === 0n ? -Infinity : bitLength(a) + this.e; }
}

export const ZERO = new Ball(0n, 0n, 0), ONE = new Ball(1n, 0n, 0), HALF = new Ball(1n, 0n, -1);

const ratio = (m, e) => (e >= 0 ? new Q(m << BigInt(e), 1n) : Q.of(m, 1n << BigInt(-e)));
const shift = (m, k) => (k >= 0 ? m << BigInt(k) : m >> BigInt(-k));
/** An error r 2^e in units of 2^-w, rounded up. */
const errorIn = (r, e, w) => (r === 0n ? 0n : shift(r, e + w) + 1n);

function trim(m, r, e, p) {
    const s = Math.max(bitLength(m) - p, bitLength(r) - 32);
    if (s > 0) {
        const S = BigInt(s);
        return new Ball(m >> S, (r >> S) + 2n, e + s);
    }
    return new Ball(m, r, e);
}

export function fromQ(q, p) {
    if (q.d === 1n) return trim(q.n, 0n, 0, Math.max(p, bitLength(q.n)));
    const s = Math.max(0, p + 4 - bitLength(q.n) + bitLength(q.d));
    return new Ball(fdiv(q.n << BigInt(s), q.d), 1n, -s);
}
/** The ball about x with radius 2^k. */
export const around = (x, k, p) => { const b = fromQ(x, p); return add(b, new Ball(0n, 1n, k), p); };

/** The middle of a ball as a fraction, and its two ends. */
export const middle = (a) => ratio(a.m, a.e);
export const low = (a) => ratio(a.m - a.r, a.e);
export const high = (a) => ratio(a.m + a.r, a.e);

export const neg = (a) => new Ball(-a.m, a.r, a.e);
export const abs = (a) => {
    if (babs(a.m) >= a.r) return a.m < 0n ? neg(a) : a;
    const h = babs(a.m) + a.r;   // from zero to h
    return new Ball(h, h, a.e - 1);
};

export function add(a, b, p) {
    if (a.isExactZero()) return b;
    if (b.isExactZero()) return a;
    if (a.e < b.e) { const t = a; a = b; b = t; }
    const s = a.e - b.e, k = Math.min(s, Math.max(0, p + 8 - bitLength(a.m))), t = s - k;
    const K = BigInt(k), T = BigInt(t);
    const bm = t ? b.m >> T : b.m, br = t ? (b.r >> T) + 2n : b.r;
    return trim((a.m << K) + bm, (a.r << K) + br, a.e - k, p);
}
export const sub = (a, b, p) => add(a, neg(b), p);

export function mul(a, b, p) {
    if (a.isExactZero() || b.isExactZero()) return ZERO;
    return trim(a.m * b.m, babs(a.m) * b.r + babs(b.m) * a.r + a.r * b.r, a.e + b.e, p);
}

export function div(a, b, p) {
    if (b.hasZero()) return null;
    if (a.isExactZero()) return ZERO;
    const bm = babs(b.m), s = Math.max(0, p + 4 + bitLength(b.m) - bitLength(a.m)), S = BigInt(s);
    const m = fdiv(a.m << S, b.m);
    const r = a.r === 0n && b.r === 0n ? 1n : ((a.r * bm + babs(a.m) * b.r) << S) / (bm * (bm - b.r)) + 2n;
    return trim(m, r, a.e - b.e - s, p);
}

export function sqrt(a, p) {
    if (a.isExactZero()) return ZERO;
    if (a.m <= a.r) {   // it may be zero
        if (a.m + a.r < 0n) return null;
        const odd = a.e & 1, h = isqrt((a.m + a.r) << BigInt(odd)) + 1n;
        return new Ball(h, h, (a.e - odd) / 2 - 1);
    }
    let s = Math.max(0, 2 * p + 4 - bitLength(a.m));
    if ((a.e - s) & 1) s++;
    const S = BigInt(s), q = isqrt(a.m << S);
    return trim(q, a.r === 0n ? 1n : (a.r << S) / q + 2n, (a.e - s) / 2, p);
}

export function powInt(a, k, p) {
    if (k < 0) { const b = powInt(a, -k, p); return b && div(ONE, b, p); }
    let r = ONE;
    const w = p + 2 * bitLength(BigInt(k)) + 4;
    for (; k > 0; k = Math.floor(k / 2)) {
        if (k & 1) r = mul(r, a, w);
        if (k > 1) a = mul(a, a, w);
    }
    return trim(r.m, r.r, r.e, p);
}

// ---- Constants, in fixed point: the value times 2^w, within a few units ----

function cached(compute) {
    let bits = 0, value = 0n;
    return (w) => {
        if (w > bits) { bits = w + 64; value = compute(bits + 32) >> 32n; }
        return value >> BigInt(bits - w);
    };
}
/** The sum of s^k / ((2k + 1) n^(2k + 1)), for s = -1 or 1. */
function arcOfInverse(n, s, w) {
    let term = (1n << BigInt(w)) / n, sum = term;
    for (let k = 1n; term !== 0n; k++) {
        term = term / (n * n) * s;
        sum += term / (2n * k + 1n);
    }
    return sum;
}
export const piFixed = cached((w) => 4n * (4n * arcOfInverse(5n, -1n, w) - arcOfInverse(239n, -1n, w)));
export const ln2Fixed = cached((w) =>
    18n * arcOfInverse(26n, 1n, w) - 2n * arcOfInverse(4801n, 1n, w) + 8n * arcOfInverse(8749n, 1n, w));

export const pi = (p) => new Ball(piFixed(p + 8), 8n, -(p + 8));
export const ln2 = (p) => new Ball(ln2Fixed(p + 8), 8n, -(p + 8));

/** Euler's constant, by Brent and McMillan. */
const gammaFixed = cached((w) => {
    const n = BigInt(Math.ceil(w * 0.1733) + 2), one = 1n << BigInt(w);
    const ln = log(new Ball(n, 0n, 0), w + 8), l = shift(ln.m, ln.e + w);
    let t = one, h = 0n, u = 0n, v = 0n;
    for (let k = 1n; t !== 0n; k++) {
        v += t;
        u += t * h >> BigInt(w);
        t = t * n * n / (k * k);
        h += one / k;
    }
    return (u << BigInt(w)) / v - l;
});
export const eulerGamma = (p) => new Ball(gammaFixed(p + 24), 1n << 20n, -(p + 24));

// ---- Elementary functions ----

export function exp(a, p) {
    if (a.isExactZero()) return ONE;
    const top = bitLength(a.m) + a.e;
    if (top > 34 || a.errorExponent() > 0) return null;
    const k = Math.ceil(Math.sqrt(p)), w = p + 2 * k + 40 + Math.max(0, top), W = BigInt(w), l = ln2Fixed(w);
    const x = shift(a.m, a.e + w), n = fdiv(2n * x + l, 2n * l), y = (x - n * l) >> BigInt(k);
    let term = 1n << W, sum = term;
    for (let i = 1n; term !== 0n && term !== -1n; i++) { term = (term * y >> W) / i; sum += term; }
    for (let i = 0; i < k; i++) sum = sum * sum >> W;
    const r = (sum >> BigInt(p)) + 1n + (a.r === 0n ? 0n : shift(2n * sum * a.r, a.e) + 1n);
    return trim(sum, r, Number(n) - w, p);
}

export function log(a, p) {
    if (a.m <= a.r) return null;
    if (a.m === 1n && a.r === 0n && a.e === 0) return ZERO;
    const b = bitLength(a.m), j = Math.ceil(Math.sqrt(p) / 2);
    let k = b + a.e;
    const w = p + 2 * j + 40 + bitLength(BigInt(k)), W = BigInt(w), one = 1n << W;
    let f = shift(a.m, w - b);   // from a half up to one
    if (4n * f < 3n * one) { f = shift(a.m, w - b + 1); k--; }
    for (let i = 0; i < j; i++) f = isqrt(f << W);
    const y = ((f - one) << W) / (f + one), y2 = y * y >> W;
    let term = y, sum = y;
    for (let i = 3n; term !== 0n && term !== -1n; i += 2n) { term = term * y2 >> W; sum += term / i; }
    const m = (sum << BigInt(j + 1)) + BigInt(k) * ln2Fixed(w);
    return trim(m, (1n << BigInt(w - p)) + (a.r === 0n ? 0n : (a.r << W) / (a.m - a.r) + 1n), -w, p);
}

/** [sin, cos] */
export function sincos(a, p) {
    if (a.isExactZero()) return [ZERO, ONE];
    const top = bitLength(a.m) + a.e;
    if (top > 20000 || a.errorExponent() > 0) return null;
    const k = Math.ceil(Math.sqrt(p) / 2), w = p + 3 * k + 40 + Math.max(0, top), W = BigInt(w);
    const quarter = piFixed(w) >> 1n, x = shift(a.m, a.e + w), n = fdiv(2n * x + quarter, 2n * quarter);
    const y = (x - n * quarter) >> BigInt(k), y2 = y * y >> W;
    let s = y, c = 1n << W, ts = s, tc = c;
    for (let i = 1n; ts !== 0n || tc !== 0n; i += 2n) {
        tc = -(tc * y2 >> W) / (i * (i + 1n));
        ts = -(ts * y2 >> W) / ((i + 1n) * (i + 2n));
        c += tc;
        s += ts;
    }
    for (let i = 0; i < k; i++) {
        const t = 2n * s * c >> W;
        c = (c * c - s * s) >> W;
        s = t;
    }
    const q = Number(fdiv(n, 1n) & 3n), r = (1n << BigInt(w - p)) + errorIn(a.r, a.e, w);
    const S = q === 0 ? s : q === 1 ? c : q === 2 ? -s : -c, C = q === 0 ? c : q === 1 ? -s : q === 2 ? -c : s;
    return [trim(S, r, -w, p), trim(C, r, -w, p)];
}

export function atan(a, p) {
    if (a.isExactZero()) return ZERO;
    const j = Math.ceil(Math.sqrt(p) / 2), top = bitLength(a.m) + a.e;
    if (top > p + 40) {   // a quarter turn, less than 1/|a| away
        if (a.hasZero()) return new Ball(0n, 2n, 0);
        const turn = mul(pi(p + 4), HALF, p + 4), near = add(turn, new Ball(0n, 1n, 1 - bitLength(babs(a.m) - a.r) - a.e), p);
        return a.m < 0n ? neg(near) : near;
    }
    const w = p + 2 * j + 40 + Math.max(0, top), W = BigInt(w), one = 1n << W;
    let x = shift(babs(a.m), a.e + w);
    const inverted = x > one;
    if (inverted) x = (one << W) / x;
    for (let i = 0; i < j; i++) x = (x << W) / (one + isqrt((one << W) + x * x));
    const x2 = x * x >> W;
    let term = x, sum = x;
    for (let i = 3n; term !== 0n && term !== -1n; i += 2n) { term = -(term * x2 >> W); sum += term / i; }
    sum <<= BigInt(j);
    if (inverted) sum = (piFixed(w) >> 1n) - sum;
    return trim(a.m < 0n ? -sum : sum, (1n << BigInt(w - p)) + errorIn(a.r, a.e, w), -w, p);
}

/** The angle of the point (x, y), in (-pi, pi]; null across the cut or round the origin. */
export function atan2(y, x, p) {
    const sx = x.sign(), sy = y.sign();
    if (sx === 1) return atan(div(y, x, p + 4), p);
    if (sy === 1 || sy === -1) {
        const turn = mul(pi(p + 4), HALF, p + 4), t = atan(div(x, y, p + 4), p + 4);
        return sub(sy === 1 ? turn : neg(turn), t, p);
    }
    return sx === -1 && sy === 0 ? pi(p) : null;
}

// ---- Special functions of a real argument ----

/** The sum of terms whose ratio falls below a half once `falling(k)` says so. */
function series(first, next, falling, p) {
    let term = first, sum = first;
    for (let k = 1; k < 100000; k++) {
        term = next(term, k);
        if (!term) return null;
        sum = add(sum, term, p);
        if (falling(k) && term.sizeExponent() < -p) return add(sum, new Ball(0n, 1n, term.sizeExponent() + 1), p);
    }
    return null;
}
const over = (a, n, p) => div(a, new Ball(BigInt(n), 0n, 0), p);
const small = (a, limit) => a.sizeExponent() < 12 && Math.abs(a.toNumber()) < limit;

export function erf(a, p) {
    if (a.isExactZero()) return ZERO;
    const x = Math.abs(a.toNumber());
    if (a.sizeExponent() > 30 || x * x > p * 0.6932 + 8) {
        if (a.sign() === null) return null;
        return new Ball(BigInt(a.sign()) << BigInt(p), 1n, -p);
    }
    const w = p + 16 + Math.ceil(3 * x * x), x2 = mul(a, a, w), two = mul(x2, new Ball(2n, 0n, 0), w);
    const sum = series(a, (t, k) => over(mul(t, two, w), 2 * k + 1, w), (k) => k > 2 * x * x + 2, w), e = exp(neg(x2), w);
    return sum && e && div(mul(mul(sum, e, w), new Ball(2n, 0n, 0), w), sqrt(pi(w), w), p);
}
export function erfi(a, p) {
    if (a.isExactZero()) return ZERO;
    if (!small(a, 60)) return null;
    const x = Math.abs(a.toNumber()), w = p + 16 + Math.ceil(2 * x * x), x2 = mul(a, a, w);
    let power = a;   // x^(2k+1) / k!
    const sum = series(a, (t, k) => { power = over(mul(power, x2, w), k, w); return over(power, 2 * k + 1, w); },
        (k) => k > 2 * x * x + 2, w);
    return sum && div(mul(sum, new Ball(2n, 0n, 0), w), sqrt(pi(w), w), p);
}
export function Ei(a, p) {
    if (a.sign() === null || a.sign() === 0 || !small(a, 1000)) return null;
    const x = Math.abs(a.toNumber()), w = p + 16 + Math.ceil(3 * x);
    let power = a;
    const sum = series(a, (t, k) => { power = over(mul(power, a, w), k + 1, w); return over(power, k + 1, w); }, (k) => k > 2 * x + 2, w);
    return sum && add(add(sum, log(abs(a), w), w), eulerGamma(w), p);
}
export function Si(a, p) {
    if (a.isExactZero()) return ZERO;
    if (!small(a, 1000)) return null;
    const x = Math.abs(a.toNumber()), w = p + 16 + Math.ceil(3 * x), x2 = neg(mul(a, a, w));
    let power = a;
    return series(a, (t, k) => { power = over(mul(power, x2, w), 2 * k * (2 * k + 1), w); return over(power, 2 * k + 1, w); },
        (k) => k > x + 2, w);
}
export function Ci(a, p) {
    if (a.sign() !== 1 || !small(a, 1000)) return null;
    const x = a.toNumber(), w = p + 16 + Math.ceil(3 * x), x2 = neg(mul(a, a, w));
    let power = ONE;
    const step = (t, k) => { power = over(mul(power, x2, w), (2 * k - 1) * (2 * k), w); return over(power, 2 * k, w); };
    const sum = series(ZERO, step, (k) => k > x + 2, w);
    return sum && add(add(sum, log(a, w), w), eulerGamma(w), p);
}
/** The dilogarithm, the integral of -log(1 - t)/t from 0, for x <= 1. */
export function Li2(a, p) {
    if (a.isExactZero()) return ZERO;
    const x = a.toNumber(), w = p + 24;
    if (a.sizeExponent() > 2000 || high(a).cmp(new Q(1n, 1n)) > 0) return null;
    const sixth = () => over(mul(pi(w), pi(w), w), 6, w);
    if (x < -1) {   // -pi^2/6 - log(-x)^2/2 - Li2(1/x)
        const l = log(neg(a), w), inner = l && Li2(div(ONE, a, w), w);
        return inner && neg(add(add(sixth(), mul(mul(l, l, w), HALF, w), w), inner, p));
    }
    if (x < -0.5) {   // Li2(x) = -Li2(x/(x-1)) - log(1-x)^2/2
        const l = log(sub(ONE, a, w), w), inner = l && Li2(div(a, sub(a, ONE, w), w), w);
        return inner && neg(add(inner, mul(mul(l, l, w), HALF, w), p));
    }
    if (x > 0.5) {
        const rest = sub(ONE, a, w);
        if (rest.isExactZero()) return sixth();
        const l = log(a, w), m = log(rest, w), inner = Li2(rest, w);
        return l && m && inner && sub(sub(sixth(), mul(l, m, w), w), inner, p);
    }
    let power = a;
    return series(a, (t, k) => { power = mul(power, a, w); return over(over(power, k + 1, w), k + 1, w); }, () => true, w + 1);
}

/** Gamma, by Stirling's series after a shift; by reflection below a half. */
export function gamma(a, p) {
    const x = a.toNumber(), w = p + 40;
    if (a.sizeExponent() > 14 || a.errorExponent() > -2) return null;
    if (x < 0.5) {   // pi / (sin(pi x) Gamma(1 - x))
        const s = sincos(mul(pi(w), a, w), w), g = gamma(sub(ONE, a, w), w), d = s && g && mul(s[0], g, w);
        return d && div(pi(w), d, p);
    }
    const shiftBy = Math.max(0, Math.ceil(w / 7 + 10 - x));
    let z = a, product = ONE;
    for (let i = 0; i < shiftBy; i++) { product = mul(product, z, w); z = add(z, ONE, w); }
    let sum = sub(mul(sub(z, HALF, w), log(z, w + 16), w), z, w);
    sum = add(sum, mul(log(mul(pi(w), new Ball(2n, 0n, 0), w), w), HALF, w), w);
    const z2 = mul(z, z, w);
    let power = z;
    for (let k = 1; ; k++) {
        const b = bernoulli(2 * k), term = div(fromQ(b.div(new Q(BigInt(2 * k * (2 * k - 1)), 1n)), w), power, w);
        if (term.sizeExponent() < -w + 6 || k > w) { sum = add(sum, new Ball(0n, 1n, term.sizeExponent()), w); break; }
        sum = add(sum, term, w);
        power = mul(power, z2, w);
    }
    const g = exp(sum, w);
    return g && div(g, product, p);
}

/** The principal W with W e^W = x, for x > -1/e: found in doubles, refined, and enclosed by its two sides. */
export function lambertW(a, p) {
    if (a.isExactZero()) return ZERO;
    const x = a.toNumber(), w = p + 24;
    if (!(x > -0.3678) || a.sizeExponent() > 900) return null;
    let y = x < 1 ? x / (1 + x) : Math.log(x) - Math.log(Math.log(x) + 1);
    for (let i = 0; i < 40; i++) { const e = Math.exp(y); y -= (y * e - x) / (e * (y + 1) || 1); }
    if (!Number.isFinite(y)) return null;
    let b = fromQ(Q.from(y), w);
    const side = (c) => { const e = exp(c, w); return e && sub(mul(c, e, w), a, w); };
    for (let bits = 40; bits < 2 * w; bits *= 2) {
        const v = side(b), slope = mul(exp(b, w), add(b, ONE, w), w), step = v && div(v, slope, w);
        if (!step) return null;
        const next = sub(b, step, w);
        b = new Ball(next.m, 0n, next.e);
    }
    for (let k = -p; k < 0; k += 8) {
        const d = new Ball(1n, 0n, k), lo = side(sub(b, d, w)), hi = side(add(b, d, w));
        if (lo && hi && lo.sign() === -1 && hi.sign() === 1) return add(b, new Ball(0n, 1n, k), p);
    }
    return null;
}

/** The decimal digits of a fraction, rounded half away from zero: "-12.3450", "1.25e-30". */
export function decimal(q, digits) {
    if (q.n === 0n) return '0';
    const a = q.abs();
    let e = Math.floor((bitLength(a.n) - bitLength(a.d)) * 0.30103);   // close to its decimal exponent
    const scaled = (k) => (k >= 0 ? new Q(a.n * 10n ** BigInt(k), a.d) : new Q(a.n, a.d * 10n ** BigInt(-k)));
    const round = (k) => { const s = scaled(k); return (2n * s.n + s.d) / (2n * s.d); };
    let n = round(digits - 1 - e);
    while (n >= 10n ** BigInt(digits)) n = round(digits - 1 - ++e);
    while (n < 10n ** BigInt(digits - 1)) n = round(digits - 1 - --e);
    let s = n.toString();
    if (e >= digits + 5 || e < -7) s = s[0] + (s.length > 1 ? '.' + s.slice(1) : '') + 'e' + e;
    else if (e >= digits - 1) s += '0'.repeat(e - digits + 1);
    else if (e >= 0) s = s.slice(0, e + 1) + '.' + s.slice(e + 1);
    else s = '0.' + '0'.repeat(-e - 1) + s;
    return (q.n < 0n ? '-' : '') + s;
}
