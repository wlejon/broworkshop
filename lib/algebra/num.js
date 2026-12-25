// lib/algebra/num.js: whole numbers and fractions, exact.
//
// Whole numbers are BigInts. A fraction is a Q: { n, d } in lowest terms, d > 0.

export const babs = (a) => (a < 0n ? -a : a);
export const bmin = (a, b) => (a < b ? a : b);
export const bmax = (a, b) => (a > b ? a : b);

/** Division toward minus infinity, and the remainder that goes with it (0 <= r < b for b > 0). */
export function fdiv(a, b) {
    const q = a / b;
    return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q;
}
export const fmod = (a, b) => { const r = a % b; return r !== 0n && (r < 0n) !== (b < 0n) ? r + b : r; };

export function bitLength(a) {
    if (a === 0n) return 0;
    const h = babs(a).toString(16);
    return (h.length - 1) * 4 + 32 - Math.clz32(parseInt(h[0], 16));
}

export function gcd(a, b) {
    a = babs(a); b = babs(b);
    while (b !== 0n) { const t = a % b; a = b; b = t; }
    return a;
}
export const lcm = (a, b) => (a === 0n || b === 0n ? 0n : babs(a / gcd(a, b) * b));

/** [g, s, t] with s a + t b = g >= 0. */
export function egcd(a, b) {
    let r0 = a, r1 = b, s0 = 1n, s1 = 0n, t0 = 0n, t1 = 1n;
    while (r1 !== 0n) {
        const q = r0 / r1;
        let t = r0 - q * r1; r0 = r1; r1 = t;
        t = s0 - q * s1; s0 = s1; s1 = t;
        t = t0 - q * t1; t0 = t1; t1 = t;
    }
    return r0 < 0n ? [-r0, -s0, -t0] : [r0, s0, t0];
}
export function modinv(a, m) {
    const [g, s] = egcd(fmod(a, m), m);
    if (g !== 1n) throw new RangeError(`${a} has no inverse modulo ${m}`);
    return fmod(s, m);
}
export function modpow(b, e, m) {
    let r = 1n;
    for (b = fmod(b, m); e > 0n; e >>= 1n) {
        if (e & 1n) r = r * b % m;
        b = b * b % m;
    }
    return r % m;
}

/** The whole part of the k-th root of n >= 0. */
export function iroot(n, k) {
    if (n < 0n) throw new RangeError('root of a negative whole number');
    if (n < 2n || k === 1) return n;
    const K = BigInt(k), K1 = K - 1n;
    let x = 1n << BigInt(Math.ceil(bitLength(n) / k));
    for (;;) {
        const y = (K1 * x + n / x ** K1) / K;
        if (y >= x) return x;
        x = y;
    }
}
export const isqrt = (n) => iroot(n, 2);

/** n = b^k with the greatest k, for n > 1; [n, 1] when it is no power. */
export function perfectPower(n) {
    let k = 1;
    for (let p = 2; p <= bitLength(n); p++) {
        if (p > 3 && (p % 2 === 0 || p % 3 === 0)) continue;
        for (;;) {
            const r = iroot(n, p);
            if (r < 2n || r ** BigInt(p) !== n) break;
            n = r;
            k *= p;
        }
    }
    return [n, k];
}

const SMALL = (() => {
    const out = [], sieve = new Uint8Array(2000);
    for (let i = 2; i < 2000; i++) {
        if (sieve[i]) continue;
        out.push(i);
        for (let j = i * i; j < 2000; j += i) sieve[j] = 1;
    }
    return out;
})();
export const smallPrimes = SMALL;
const WITNESSES = SMALL.slice(0, 13).map(BigInt);

/** Miller-Rabin: a proof below 3.3e24, beyond that no composite is known to pass (40 bases are tried). */
export function isPrime(n) {
    if (n < 2n) return false;
    for (const p of WITNESSES) if (n % p === 0n) return n === p;
    if (n < 1681n) return true;
    let d = n - 1n, s = 0;
    while (!(d & 1n)) { d >>= 1n; s++; }
    const bases = n < 3317044064679887385961981n ? WITNESSES : SMALL.slice(0, 40).map(BigInt);
    outer: for (const a of bases) {
        let x = modpow(a, d, n);
        if (x === 1n || x === n - 1n) continue;
        for (let i = 1; i < s; i++) {
            x = x * x % n;
            if (x === n - 1n) continue outer;
        }
        return false;
    }
    return true;
}

function splitOff(n, effort) {   // Pollard's rho; null when it runs out of effort
    for (let c = 1n; c < 8n; c++) {
        let x = 2n, y = 2n, product = 1n;
        for (let i = 1; i <= effort; i++) {
            x = (x * x + c) % n;
            y = (y * y + c) % n;
            y = (y * y + c) % n;
            if (x === y) break;
            product = product * babs(x - y) % n;
            if (product === 0n) { const g = gcd(x - y, n); if (g > 1n && g < n) return g; break; }
            if (i % 64 === 0 || i === effort) {
                const g = gcd(product, n);
                if (g > 1n && g < n) return g;
            }
        }
        const g = gcd(product, n);
        if (g > 1n && g < n) return g;
    }
    return null;
}

/**
 * The prime factors of n >= 1 as [[p, k], ...], smallest first. `complete` on the
 * list is false when a composite was too hard to split and stands as it is.
 */
export function factorInt(n, effort = 60000) {
    const found = new Map(), out = [];
    out.complete = true;
    n = babs(n);
    if (n === 0n) return out;
    const put = (p, k) => found.set(p, (found.get(p) || 0) + k);
    for (const p of SMALL) {
        const P = BigInt(p);
        if (P * P > n) break;
        while (n % P === 0n) { put(P, 1); n /= P; }
    }
    const work = n > 1n ? [[n, 1]] : [];
    while (work.length) {
        const [m, k] = work.pop();
        if (m < 3988009n || isPrime(m)) { put(m, k); continue; }
        const [b, e] = perfectPower(m);
        if (e > 1) { work.push([b, k * e]); continue; }
        const g = splitOff(m, effort);
        if (g === null) { put(m, k); out.complete = false; continue; }
        work.push([g, k], [m / g, k]);
    }
    for (const pair of found) out.push(pair);
    out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return out;
}

/** The whole numbers that divide n, from 1. */
export function divisors(n) {
    let out = [1n];
    for (const [p, k] of factorInt(n)) {
        const next = [];
        let q = 1n;
        for (let i = 0; i <= k; i++, q *= p) for (const d of out) next.push(d * q);
        out = next;
    }
    return out.sort((a, b) => (a < b ? -1 : 1));
}

export function factorial(n) {
    let r = 1n;
    for (let i = 2; i <= n; i++) r *= BigInt(i);
    return r;
}

export class Q {
    constructor(n, d) { this.n = n; this.d = d; }

    static of(n, d = 1n) {
        if (d === 0n) throw new RangeError('division by zero');
        if (d === 1n) return new Q(n, d);
        const g = gcd(n, d);
        if (d < 0n) return new Q(-n / g, -d / g);
        return new Q(n / g, d / g);
    }

    /** From a whole number, a Number (as it is written: 0.1 is 1/10), "3/4", "-1.25e3" or a Q. */
    static from(x) {
        if (x instanceof Q) return x;
        if (typeof x === 'bigint') return new Q(x, 1n);
        if (typeof x === 'number') {
            if (Number.isSafeInteger(x)) return new Q(BigInt(x), 1n);
            if (!Number.isFinite(x)) throw new RangeError(`${x} is not a fraction`);
        }
        const text = String(x).trim();
        const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?(?:\/(\d+))?$/.exec(text);
        if (!m || (!m[2] && !m[3])) throw new SyntaxError(`"${text}" is not a number`);
        const fraction = m[3] || '', e = Number(m[4] || 0) - fraction.length;
        let n = BigInt((m[2] || '') + fraction), d = BigInt(m[5] || 1);
        if (e >= 0) n *= 10n ** BigInt(e); else d *= 10n ** BigInt(-e);
        return Q.of(m[1] === '-' ? -n : n, d);
    }

    add(b) { return this.d === b.d ? Q.of(this.n + b.n, this.d) : Q.of(this.n * b.d + b.n * this.d, this.d * b.d); }
    sub(b) { return Q.of(this.n * b.d - b.n * this.d, this.d * b.d); }
    mul(b) { return Q.of(this.n * b.n, this.d * b.d); }
    div(b) { return Q.of(this.n * b.d, this.d * b.n); }
    neg() { return new Q(-this.n, this.d); }
    inv() { return Q.of(this.d, this.n); }
    abs() { return this.n < 0n ? this.neg() : this; }
    sign() { return this.n > 0n ? 1 : this.n < 0n ? -1 : 0; }
    isZero() { return this.n === 0n; }
    isOne() { return this.n === 1n && this.d === 1n; }
    isInt() { return this.d === 1n; }
    eq(b) { return this.n === b.n && this.d === b.d; }
    cmp(b) { const x = this.n * b.d, y = b.n * this.d; return x < y ? -1 : x > y ? 1 : 0; }
    floor() { return fdiv(this.n, this.d); }
    ceil() { return -fdiv(-this.n, this.d); }
    pow(k) {   // k a whole Number
        if (k < 0) return this.inv().pow(-k);
        const K = BigInt(k);
        return new Q(this.n ** K, this.d ** K);
    }

    /** The nearest double. */
    toNumber() {
        const { n, d } = this;
        if (n === 0n) return 0;
        const s = 66 - bitLength(n) + bitLength(d), a = babs(n);
        const top = s >= 0 ? a << BigInt(s) : a, bottom = s >= 0 ? d : d << BigInt(-s);
        let q = top / bottom;
        if (q * bottom !== top) q |= 1n;   // what is left over still decides a tie
        const half = Math.trunc(s / 2), v = Number(q) * 2 ** -half * 2 ** -(s - half);
        return n < 0n ? -v : v;
    }
    toString() { return this.d === 1n ? this.n.toString() : `${this.n}/${this.d}`; }
}

export const Q0 = new Q(0n, 1n), Q1 = new Q(1n, 1n);

const bernoulli_ = [Q1, new Q(-1n, 2n)];
/** The Bernoulli number B(n), with B(1) = -1/2. */
export function bernoulli(n) {
    for (let m = bernoulli_.length; m <= n; m++) {
        let sum = Q0, c = 1n;   // c = binomial(m + 1, k)
        if (m % 2 === 0) {
            for (let k = 0; k < m; k++) {
                if (bernoulli_[k].n !== 0n) sum = sum.add(new Q(c * bernoulli_[k].n, bernoulli_[k].d));
                c = c * BigInt(m + 1 - k) / BigInt(k + 1);
            }
            sum = sum.div(new Q(BigInt(-(m + 1)), 1n));
        }
        bernoulli_[m] = sum;
    }
    return bernoulli_[n];
}
