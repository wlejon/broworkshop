// lib/model/events/random.js — random numbers with a shape, from a seed, and
// what a set of measurements says: means with the interval they are good to.
//
//   const r = new Random(7);
//   r.exponential(3);  r.normal(10, 2);  r.pick(list);  r.weighted({ a: 3, b: 1 });
//   const arrivals = r.stream('arrivals');   // its own numbers, whatever else is drawn
//
//   const t = new Tally('wait'); t.add(4); t.mean; t.sd; t.interval();   // { mean, half, low, high, batches, correlation }
//   confidence([3.1, 2.9, 3.4], 0.95);

import { fail } from "../errors.js";

function hash(text, seed) { let h = (seed ^ 0x811c9dc5) >>> 0; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; return (h ^ (h >>> 13)) >>> 0; }
const need = (ok, what) => { if (!ok) fail('input', `random: ${what}`); };

export class Random {
    constructor(seed = 0) { this.seed = seed; this.rng = new bro.math.Rng(seed); this.spare = null; }

    /** Numbers of their own for one purpose, the same for the same name and seed. */
    stream(name) { return new Random(hash(String(name), this.seed)); }

    /** From 0 up to 1, never 1, in steps of 2^-53. */
    unit() { return ((this.rng.uint32() >>> 5) * 67108864 + (this.rng.uint32() >>> 6)) / 9007199254740992; }
    uniform(a = 0, b = 1) { return a + (b - a) * this.unit(); }
    /** A whole number from a to b, both possible. */
    whole(a, b) { return a + Math.floor(this.unit() * (b - a + 1)); }
    chance(p) { return this.unit() < p; }
    exponential(mean) { need(mean > 0, `an exponential of mean ${mean}`); return -mean * Math.log(1 - this.unit()); }
    normal(mean = 0, sd = 1) {
        if (this.spare !== null) { const z = this.spare; this.spare = null; return mean + sd * z; }
        const r = Math.sqrt(-2 * Math.log(1 - this.unit())), a = 2 * Math.PI * this.unit();
        this.spare = r * Math.sin(a);
        return mean + sd * r * Math.cos(a);
    }
    /** By the mean and spread of the number itself, not of its logarithm. */
    lognormal(mean, sd) { need(mean > 0, `a lognormal of mean ${mean}`); const s2 = Math.log(1 + (sd / mean) ** 2); return Math.exp(Math.log(mean) - s2 / 2 + Math.sqrt(s2) * this.normal()); }
    triangular(low, mode, high) { need(low <= mode && mode <= high && low < high, `a triangle of ${low}, ${mode}, ${high}`); const u = this.unit(), c = (mode - low) / (high - low); return u < c ? low + Math.sqrt(u * (high - low) * (mode - low)) : high - Math.sqrt((1 - u) * (high - low) * (high - mode)); }
    weibull(shape, scale) { return scale * (-Math.log(1 - this.unit())) ** (1 / shape); }
    /** Of mean shape * scale (Marsaglia and Tsang). */
    gamma(shape, scale = 1) {
        need(shape > 0 && scale > 0, `a gamma of ${shape}, ${scale}`);
        if (shape < 1) return this.gamma(shape + 1, scale) * (1 - this.unit()) ** (1 / shape);
        const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
        for (;;) {
            const x = this.normal(), v = (1 + c * x) ** 3;
            if (v <= 0) continue;
            if (Math.log(1 - this.unit()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v * scale;
        }
    }
    erlang(stages, mean) { return this.gamma(stages, mean / stages); }
    beta(a, b) { const x = this.gamma(a), y = this.gamma(b); return x / (x + y); }
    poisson(mean) {
        need(mean >= 0, `a poisson of mean ${mean}`);
        // A large one is parted by the time of its middle event, which is a gamma.
        let n = 0;
        while (mean > 30) { const m = Math.floor(mean * 0.875), g = this.gamma(m); if (g > mean) return n + this.binomial(m - 1, mean / g); n += m; mean -= g; }
        for (let p = this.unit(), end = Math.exp(-mean); p > end; p *= this.unit()) n++;
        return n;
    }
    binomial(n, p) {
        let k = 0;
        // By the middle of n sorted uniforms, which is a beta, until few are left.
        while (n > 30) { const a = 1 + (n >> 1), b = n + 1 - a, x = this.beta(a, b); if (x >= p) { n = a - 1; p /= x; } else { k += a; n = b - 1; p = (p - x) / (1 - x); } }
        for (let i = 0; i < n; i++) if (this.unit() < p) k++;
        return k;
    }
    /** How many tries to the first success, at least 1. */
    geometric(p) { need(p > 0 && p <= 1, `a geometric of ${p}`); return p === 1 ? 1 : 1 + Math.floor(Math.log(1 - this.unit()) / Math.log(1 - p)); }
    pick(list) { need(list.length > 0, 'nothing to pick from'); return list[Math.floor(this.unit() * list.length)]; }
    /** A key of { key: weight }. */
    weighted(weights) { const e = Object.entries(weights), sum = e.reduce((s, x) => s + x[1], 0); need(sum > 0, 'the weights sum to nothing'); let u = this.unit() * sum; for (const [k, w] of e) if ((u -= w) < 0) return k; return e[e.length - 1][0]; }
    shuffle(list) { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.unit() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; }
}

// --- how sure a mean is -----------------------------------------------------------------------

function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6]; let y = x, s = 1.000000000190015; const t = x + 5.5; for (const k of c) s += k / ++y; return (x + 0.5) * Math.log(t) - t + Math.log((2.5066282746310005 * s) / x); }

/** The regularized incomplete beta function. */
export function incompleteBeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(b, a, 1 - x);
    const keep = (v) => (Math.abs(v) < 1e-300 ? 1e-300 : v);
    let c = 1, d = 1 / keep(1 - ((a + b) * x) / (a + 1)), h = d;
    for (let m = 1; m < 500; m++) {
        let k = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
        d = 1 / keep(1 + k * d); c = keep(1 + k / c); h *= d * c;
        k = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
        d = 1 / keep(1 + k * d); c = keep(1 + k / c); h *= d * c;
        if (Math.abs(d * c - 1) < 1e-14) break;
    }
    return (Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)) * h) / a;
}

/** The t that Student's distribution stays within, either way, with chance `level`. */
export function studentT(level, freedom) {
    if (!(level > 0 && level < 1 && freedom > 0)) return NaN;
    const out = (t) => incompleteBeta(freedom / 2, 0.5, freedom / (freedom + t * t));
    let a = 0, b = 1;
    while (out(b) > 1 - level) b *= 2;
    for (let k = 0; k < 80; k++) { const m = (a + b) / 2; if (out(m) > 1 - level) a = m; else b = m; }
    return (a + b) / 2;
}

/** The mean of independent values and the interval it lies in: { mean, half, low, high, sd, n }. */
export function confidence(values, level = 0.95) {
    const n = values.length, mean = values.reduce((a, b) => a + b, 0) / n, sd = n > 1 ? Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : NaN, half = n > 1 ? (sd === 0 ? 0 : (studentT(level, n - 1) * sd) / Math.sqrt(n)) : Infinity;
    return { mean, half, low: mean - half, high: mean + half, sd, n };
}

const BATCHES = 40;

/** Measurements one after another, such as waiting times. */
export class Tally {
    constructor(name = '', { keep = false } = {}) { this.name = name; this.keep = keep; this.clear(); }
    clear() { this.n = 0; this.m = 0; this.s = 0; this.min = Infinity; this.max = -Infinity; this.batches = []; this.size = 1; this.part = 0; this.inPart = 0; this.values = this.keep ? [] : null; }
    add(v) {
        const d = v - this.m;
        this.n++; this.m += d / this.n; this.s += d * (v - this.m);
        if (v < this.min) this.min = v;
        if (v > this.max) this.max = v;
        if (this.keep) this.values.push(v);
        this.part += v;
        if (++this.inPart === this.size) {
            this.batches.push(this.part / this.size); this.part = 0; this.inPart = 0;
            if (this.batches.length === 2 * BATCHES) { this.batches = Array.from({ length: BATCHES }, (_, k) => (this.batches[2 * k] + this.batches[2 * k + 1]) / 2); this.size *= 2; }
        }
    }
    get mean() { return this.n ? this.m : NaN; }
    get sum() { return this.m * this.n; }
    get sd() { return this.n > 1 ? Math.sqrt(this.s / (this.n - 1)) : NaN; }
    /** The share p of the measurements lies below; needs { keep: true }. */
    quantile(p) { if (!this.keep) fail('input', `${this.name}: quantiles need new Tally(name, { keep: true })`); const s = this.values.slice().sort((a, b) => a - b), at = p * (s.length - 1), i = Math.floor(at); return s.length ? s[i] + (at - i) * ((s[i + 1] ?? s[i]) - s[i]) : NaN; }
    /**
     * Neighbouring measurements of one run are alike, so the interval comes from
     * the means of 40 to 80 long batches. `correlation` is that between one batch and
     * the next: above about 0.3 the run is too short for the interval to hold.
     */
    interval(level = 0.95) {
        const b = this.batches, c = confidence(b, level);
        let top = 0, bottom = 0;
        for (let k = 0; k < b.length; k++) { bottom += (b[k] - c.mean) ** 2; if (k) top += (b[k] - c.mean) * (b[k - 1] - c.mean); }
        return { mean: this.mean, half: c.half, low: this.mean - c.half, high: this.mean + c.half, batches: b.length, correlation: bottom > 0 ? top / bottom : 0 };
    }
}

/** Something that has a value at every time, such as the length of a queue; its mean is over time. */
export class Level {
    constructor(name, clock, value = 0) { this.name = name; this.clock = clock; this.value = value; this.clear(); }
    clear() { this.from = this.last = this.clock(); this.area = 0; this.square = 0; this.min = this.max = this.value; }
    turn() { const t = this.clock(), d = t - this.last; this.area += this.value * d; this.square += this.value * this.value * d; this.last = t; }
    set(v) { this.turn(); this.value = v; if (v < this.min) this.min = v; if (v > this.max) this.max = v; }
    add(d) { this.set(this.value + d); }
    get mean() { this.turn(); const t = this.last - this.from; return t > 0 ? this.area / t : this.value; }
    get sd() { const m = this.mean, t = this.last - this.from; return t > 0 ? Math.sqrt(Math.max(0, this.square / t - m * m)) : 0; }
}
