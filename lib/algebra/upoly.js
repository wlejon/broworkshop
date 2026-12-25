// lib/algebra/upoly.js: polynomials in one variable, as arrays of coefficients from
// the constant up, [] for zero.
//
// First over any field, given as an object of its operations (`QF` is the
// fractions); then over the whole numbers (BigInt): factoring by Zassenhaus,
// real roots by Sturm.

import { Q, Q0, Q1, babs, bitLength, gcd, isqrt, lcm, smallPrimes } from './num.js';

export const QF = {
    zero: Q0, one: Q1, from: (n) => Q.from(n), isZero: (a) => a.n === 0n,
    add: (a, b) => a.add(b), sub: (a, b) => a.sub(b), mul: (a, b) => a.mul(b), div: (a, b) => a.div(b), neg: (a) => a.neg(),
};

export const deg = (a) => a.length - 1;
export const lead = (a) => a[a.length - 1];
export function trim(F, a) {
    let n = a.length;
    while (n > 0 && F.isZero(a[n - 1])) n--;
    return n === a.length ? a : a.slice(0, n);
}
export function padd(F, a, b) {
    const out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) out.push(i >= a.length ? b[i] : i >= b.length ? a[i] : F.add(a[i], b[i]));
    return trim(F, out);
}
export const pscale = (F, a, c) => (F.isZero(c) ? [] : a.map((x) => F.mul(x, c)));
export const psub = (F, a, b) => padd(F, a, b.map(F.neg));
export function pmul(F, a, b) {
    if (!a.length || !b.length) return [];
    const out = new Array(a.length + b.length - 1).fill(F.zero);
    for (let i = 0; i < a.length; i++) {
        if (F.isZero(a[i])) continue;
        for (let j = 0; j < b.length; j++) out[i + j] = F.add(out[i + j], F.mul(a[i], b[j]));
    }
    return trim(F, out);
}
export function pdivmod(F, a, b) {
    if (!b.length) throw new RangeError('division by the zero polynomial');
    const r = a.slice(), q = new Array(Math.max(0, a.length - b.length + 1)).fill(F.zero), top = lead(b);
    for (let i = a.length - b.length; i >= 0; i--) {
        const c = F.isZero(r[i + b.length - 1]) ? F.zero : F.div(r[i + b.length - 1], top);
        q[i] = c;
        if (F.isZero(c)) continue;
        for (let j = 0; j < b.length - 1; j++) r[i + j] = F.sub(r[i + j], F.mul(c, b[j]));
    }
    return [trim(F, q), trim(F, r.slice(0, Math.min(a.length, b.length - 1)))];
}
export const monic = (F, a) => (a.length ? pscale(F, a, F.div(F.one, lead(a))) : a);
export function pgcd(F, a, b) {
    while (b.length) { const r = pdivmod(F, a, b)[1]; a = b; b = r; }
    return monic(F, a);
}
/** [g, s, t]: s a + t b = g, g monic. */
export function pegcd(F, a, b) {
    let r0 = a, r1 = b, s0 = [F.one], s1 = [], t0 = [], t1 = [F.one];
    while (r1.length) {
        const [q, r] = pdivmod(F, r0, r1);
        r0 = r1; r1 = r;
        let x = psub(F, s0, pmul(F, q, s1)); s0 = s1; s1 = x;
        x = psub(F, t0, pmul(F, q, t1)); t0 = t1; t1 = x;
    }
    const c = F.div(F.one, lead(r0));
    return [pscale(F, r0, c), pscale(F, s0, c), pscale(F, t0, c)];
}
export const pderiv = (F, a) => trim(F, a.slice(1).map((c, i) => F.mul(c, F.from(i + 1))));
export function peval(F, a, x) {
    let r = F.zero;
    for (let i = a.length - 1; i >= 0; i--) r = F.add(F.mul(r, x), a[i]);
    return r;
}
export function ppow(F, a, n) {
    let r = [F.one];
    for (; n > 0; n >>= 1) { if (n & 1) r = pmul(F, r, a); if (n > 1) a = pmul(F, a, a); }
    return r;
}
/** Yun: a = its leading coefficient times the product of f^k over the [f, k], each f monic with no double root. */
export function squarefree(F, a) {
    const out = [];
    if (a.length < 2) return out;
    const d = pderiv(F, a), g = pgcd(F, a, d);
    let b = pdivmod(F, monic(F, a), g)[0], c = pdivmod(F, pscale(F, d, F.div(F.one, lead(a))), g)[0], k = 1;
    for (; deg(b) > 0; k++) {
        const e = psub(F, c, pderiv(F, b)), f = pgcd(F, b, e);
        if (deg(f) > 0) out.push([f, k]);
        b = pdivmod(F, b, f)[0];
        c = pdivmod(F, e, f)[0];
    }
    return out;
}

// ---- Over the whole numbers ----

export const zcontent = (a) => a.reduce(gcd, 0n);
/** The primitive part, its leading coefficient positive. */
export function zprimitive(a) {
    if (!a.length) return a;
    const c = lead(a) < 0n ? -zcontent(a) : zcontent(a);
    return c === 1n ? a : a.map((x) => x / c);
}
/** [c, p]: the fractions of `a` as a fraction c times a primitive polynomial p. */
export function toZ(a) {
    if (!a.length) return [Q0, []];
    const d = a.reduce((m, x) => lcm(m, x.d), 1n), ints = a.map((x) => x.n * (d / x.d)), p = zprimitive(ints);
    return [Q.of(lead(ints), d * lead(p)), p];
}
export const toQ = (a) => a.map((x) => new Q(x, 1n));
const ztrim = (a) => { let n = a.length; while (n > 0 && a[n - 1] === 0n) n--; return n === a.length ? a : a.slice(0, n); };
export function zmul(a, b) {
    if (!a.length || !b.length) return [];
    const out = new Array(a.length + b.length - 1).fill(0n);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
    return out;
}
/** a / b when it is one, else null. */
export function zdivide(a, b) {
    if (a.length < b.length) return a.length ? null : [];
    const r = a.slice(), q = new Array(a.length - b.length + 1), top = lead(b);
    for (let i = q.length - 1; i >= 0; i--) {
        const t = r[i + b.length - 1];
        if (t % top !== 0n) return null;
        const c = q[i] = t / top;
        if (c !== 0n) for (let j = 0; j < b.length; j++) r[i + j] -= c * b[j];
    }
    return r.every((x) => x === 0n) ? q : null;
}
export const zderiv = (a) => a.slice(1).map((c, i) => c * BigInt(i + 1));
/** The sign of a at the fraction x. */
export function zsignAt(a, x) {
    let r = 0n, d = 1n;
    for (let i = a.length - 1; i >= 0; i--) { r = r * x.n + a[i] * d; d *= x.d; }
    return r > 0n ? 1 : r < 0n ? -1 : 0;
}

// Modulo a small prime, coefficients as Numbers.
const mtrim = (a) => { while (a.length && a[a.length - 1] === 0) a.pop(); return a; };
const minv = (a, p) => { let r0 = p, r1 = a, t0 = 0, t1 = 1; while (r1) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; } return ((t0 % p) + p) % p; };
function mmul(a, b, p) {
    if (!a.length || !b.length) return [];
    const out = new Array(a.length + b.length - 1).fill(0);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] = (out[i + j] + a[i] * b[j]) % p;
    return mtrim(out);
}
function mdivmod(a, b, p) {
    const r = a.slice(), q = new Array(Math.max(0, a.length - b.length + 1)).fill(0), inv = minv(b[b.length - 1], p);
    for (let i = a.length - b.length; i >= 0; i--) {
        const c = q[i] = r[i + b.length - 1] * inv % p;
        if (c) for (let j = 0; j < b.length; j++) r[i + j] = (r[i + j] + (p - c) * b[j]) % p;
    }
    return [mtrim(q), mtrim(r.slice(0, Math.min(a.length, b.length - 1)))];
}
const mmonic = (a, p) => { const c = minv(a[a.length - 1], p); return a.map((x) => x * c % p); };
function mgcd(a, b, p) {
    while (b.length) { const r = mdivmod(a, b, p)[1]; a = b; b = r; }
    return a.length ? mmonic(a, p) : a;
}
const msub = (a, b, p) => { const out = []; for (let i = 0; i < Math.max(a.length, b.length); i++) out.push(((a[i] || 0) - (b[i] || 0) + p) % p); return mtrim(out); };
function mpow(a, e, f, p) {   // a^e mod f, e a BigInt
    let r = [1];
    for (a = mdivmod(a, f, p)[1]; e > 0n; e >>= 1n) {
        if (e & 1n) r = mdivmod(mmul(r, a, p), f, p)[1];
        a = mdivmod(mmul(a, a, p), f, p)[1];
    }
    return r;
}
function distinctDegrees(f, p) {   // [[product of the factors of degree d, d], ...]
    const out = [], x = [0, 1];
    let h = x;
    for (let d = 1; 2 * d < f.length; d++) {
        h = mpow(h, BigInt(p), f, p);
        const g = mgcd(f, msub(h, x, p), p);
        if (g.length > 1) { out.push([g, d]); f = mdivmod(f, g, p)[0]; h = mdivmod(h, f, p)[1]; }
    }
    if (f.length > 1) out.push([f, f.length - 1]);
    return out;
}
let seed = 12345;
const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
function equalDegrees(f, d, p) {
    if (f.length - 1 === d) return [f];
    const e = (BigInt(p) ** BigInt(d) - 1n) / 2n;
    for (;;) {
        const r = mtrim(Array.from({ length: f.length - 1 }, () => random(p)));
        if (r.length < 2) continue;
        const g = mgcd(f, msub(mpow(r, e, f, p), [1], p), p);
        if (g.length > 1 && g.length < f.length) return [...equalDegrees(g, d, p), ...equalDegrees(mdivmod(f, g, p)[0], d, p)];
    }
}

// Modulo a power of the prime, coefficients as BigInts from 0.
const reduce = (a, m) => ztrim(a.map((x) => { const r = x % m; return r < 0n ? r + m : r; }));
const zadd = (a, b, s = 1n) => { const out = []; for (let i = 0; i < Math.max(a.length, b.length); i++) out.push((a[i] || 0n) + s * (b[i] || 0n)); return out; };
function divideByMonic(a, b, m) {
    const r = a.slice(), q = new Array(Math.max(0, a.length - b.length + 1)).fill(0n);
    for (let i = a.length - b.length; i >= 0; i--) {
        const c = q[i] = ((r[i + b.length - 1] % m) + m) % m;
        if (c !== 0n) for (let j = 0; j < b.length; j++) r[i + j] -= c * b[j];
    }
    return [ztrim(q), reduce(r.slice(0, Math.min(a.length, b.length - 1)), m)];
}
const big = (a) => a.map(BigInt);
const MF = (p) => ({ zero: 0, one: 1, from: (n) => ((n % p) + p) % p, isZero: (a) => a === 0, add: (a, b) => (a + b) % p, sub: (a, b) => (a - b + p) % p,
    mul: (a, b) => a * b % p, div: (a, b) => a * minv(b, p) % p, neg: (a) => (p - a) % p });

// f = g h mod p with h monic, brought to modulus p^(2^k) >= goal, by Hensel's lemma.
function liftPair(f, g, h, p, goal) {
    let [, s, t] = pegcd(MF(p), g, h);
    let m = BigInt(p);
    g = big(g); h = big(h); s = big(s); t = big(t);
    while (m < goal) {
        m *= m;
        const e = reduce(zadd(f, zmul(g, h), -1n), m), [q, r] = divideByMonic(zmul(s, e), h, m);
        g = reduce(zadd(zadd(g, zmul(t, e)), zmul(q, g)), m);
        h = reduce(zadd(h, r), m);
        const b = reduce(zadd(zadd(zmul(s, g), zmul(t, h)), [1n], -1n), m), [c, d] = divideByMonic(zmul(s, b), h, m);
        s = reduce(zadd(s, d, -1n), m);
        t = reduce(zadd(zadd(t, zmul(t, b), -1n), zmul(c, g), -1n), m);
    }
    return [g, h];
}
function liftAll(f, factors, p, goal, modulus) {   // the factors, monic, modulo `modulus`
    if (factors.length === 1) {
        const top = lead(f);
        let inverse = BigInt(minv(Number(top % BigInt(p)), p));
        for (let m = BigInt(p); m < modulus; m *= m) inverse = inverse * (2n - top * inverse) % (m * m);
        return [reduce(f.map((x) => x * inverse), modulus)];
    }
    const cut = factors.length >> 1, product = (list, c) => list.reduce((a, b) => mmul(a, b, p), [c]);
    const [g, h] = liftPair(f, product(factors.slice(0, cut), Number(((lead(f) % BigInt(p)) + BigInt(p)) % BigInt(p))), product(factors.slice(cut), 1), p, goal);
    return [...liftAll(g, factors.slice(0, cut), p, goal, modulus), ...liftAll(h, factors.slice(cut), p, goal, modulus)];
}

// The irreducible factors of a primitive polynomial with no double root and a constant term.
function zassenhaus(f) {
    if (deg(f) < 2) return [f];
    let best = null, tried = 0;
    for (const p of smallPrimes) {
        if (p < 5 || lead(f) % BigInt(p) === 0n) continue;
        const F = MF(p), m = mmonic(f.map((x) => Number(((x % BigInt(p)) + BigInt(p)) % BigInt(p))), p);
        if (mgcd(m, pderiv(F, m), p).length !== 1) continue;
        const parts = distinctDegrees(m, p), count = parts.reduce((n, [g, d]) => n + (g.length - 1) / d, 0);
        if (count === 1) return [f];
        if (!best || count < best.count) best = { p, parts, count };
        if (++tried === 5) break;
    }
    if (!best) throw new RangeError('no prime is good for this polynomial');
    const { p } = best, modular = best.parts.flatMap(([g, d]) => equalDegrees(g, d, p));
    const norm = isqrt(f.reduce((s, x) => s + x * x, 0n)) + 1n, goal = 2n * (norm << BigInt(deg(f))) * lead(f) + 1n;
    let modulus = BigInt(p);
    while (modulus < goal) modulus *= modulus;
    let lifted = liftAll(reduce(f, modulus), modular, p, goal, modulus);
    const out = [], centred = (x) => { const r = ((x % modulus) + modulus) % modulus; return 2n * r > modulus ? r - modulus : r; };
    let tries = 0;
    for (let size = 1; 2 * size <= lifted.length;) {
        const pick = Array.from({ length: size }, (_, i) => i);
        let found = null;
        for (;;) {
            const top = lead(f), constant = centred(pick.reduce((c, i) => c * lifted[i][0] % modulus, top));
            if (constant !== 0n && top * f[0] % constant === 0n) {
                const g = zprimitive(pick.reduce((a, i) => reduce(zmul(a, lifted[i]), modulus), [top]).map(centred));
                const rest = zdivide(f, g);
                if (rest) { found = g; f = rest; break; }
            }
            if (++tries > 400000) { out.push(f); out.complete = false; return out; }
            let i = size - 1;
            while (i >= 0 && pick[i] === lifted.length - size + i) i--;
            if (i < 0) break;
            pick[i]++;
            for (let j = i + 1; j < size; j++) pick[j] = pick[j - 1] + 1;
        }
        if (found) { out.push(found); lifted = lifted.filter((_, i) => !pick.includes(i)); } else size++;
    }
    if (deg(f) > 0) out.push(f);
    return out;
}

/**
 * The irreducible factors over the fractions of a polynomial with whole coefficients:
 * [[factor, multiplicity], ...], each primitive with a positive leading coefficient.
 * The content is left out. `complete` is false when a factor may split further.
 */
export function factorZ(a) {
    const out = [];
    out.complete = true;
    a = zprimitive(ztrim(a));
    let zeros = 0;
    while (a.length && a[0] === 0n) { a = a.slice(1); zeros++; }
    if (zeros) out.push([[0n, 1n], zeros]);
    for (const [f, k] of squarefree(QF, toQ(a))) {
        const parts = zassenhaus(toZ(f)[1]);
        if (parts.complete === false) out.complete = false;
        for (const g of parts) out.push([g, k]);
    }
    return out.sort((x, y) => x[0].length - y[0].length || x[1] - y[1]);
}

// ---- Real roots ----

function sturm(f) {
    const chain = [f, zderiv(f)];
    for (;;) {
        const b = chain[chain.length - 1], top = lead(b), size = babs(top), s = top < 0n ? -1n : 1n;
        let r = chain[chain.length - 2];
        while (r.length >= b.length) {
            const c = lead(r) * s, k = r.length - b.length;
            r = ztrim(r.map((x, i) => x * size - (i >= k ? c * b[i - k] : 0n)));
        }
        if (!r.length) return chain;
        const c = zcontent(r);
        chain.push(r.map((x) => -x / c));
    }
}
function changes(signs) {
    let n = 0, last = 0;
    for (const s of signs) if (s) { if (last && s !== last) n++; last = s; }
    return n;
}
const signOfBig = (x) => (x > 0n ? 1 : x < 0n ? -1 : 0);

/** How many real roots a polynomial with no double root has. */
export function countRealRoots(f) {
    if (deg(f) < 1) return 0;
    const chain = sturm(f);
    return changes(chain.map((g) => signOfBig(lead(g)) * (deg(g) % 2 ? -1 : 1))) - changes(chain.map((g) => signOfBig(lead(g))));
}
/** Its real roots in rising order, each alone between { lo, hi }, fractions that are not roots themselves. */
export function realRoots(f) {
    if (deg(f) < 1) return [];
    const chain = sturm(f), at = (x) => changes(chain.map((g) => zsignAt(g, x)));
    const top = babs(lead(f)), most = f.slice(0, -1).reduce((m, x) => (babs(x) > m ? babs(x) : m), 0n);
    const bound = new Q(1n << BigInt(bitLength(most / top + 2n)), 1n), out = [];
    const work = [[bound.neg(), bound, at(bound.neg()), at(bound)]];
    while (work.length) {
        const [lo, hi, a, b] = work.pop();
        if (a === b) continue;
        if (a - b === 1) { out.push({ lo, hi }); continue; }
        const mid = between(f, lo, hi), m = at(mid);
        work.push([mid, hi, m, b], [lo, mid, a, m]);
    }
    return out;
}
function between(f, lo, hi) {   // about half way, and no root
    for (const [n, d] of [[1n, 2n], [3n, 8n], [5n, 8n], [7n, 16n], [9n, 16n]]) {
        const x = lo.add(hi.sub(lo).mul(Q.of(n, d)));
        if (zsignAt(f, x)) return x;
    }
    for (let d = 17n; ; d++) { const x = lo.add(hi.sub(lo).mul(Q.of(8n, d))); if (zsignAt(f, x)) return x; }
}
/** The same root between ends no more than 2^-bits apart. */
export function refineRoot(f, { lo, hi }, bits) {
    const width = Q.of(1n, 1n << BigInt(Math.max(0, bits))), s = zsignAt(f, lo);
    while (hi.sub(lo).cmp(width) > 0) {
        const mid = between(f, lo, hi);
        if (zsignAt(f, mid) === s) lo = mid; else hi = mid;
    }
    return { lo, hi };
}

const cyclotomics = new Map();
/** The n-th cyclotomic polynomial. */
export function cyclotomic(n) {
    let f = cyclotomics.get(n);
    if (f) return f;
    f = new Array(n + 1).fill(0n);
    f[0] = -1n;
    f[n] = 1n;
    for (let d = 1; d < n; d++) if (n % d === 0) f = zdivide(f, cyclotomic(d));
    cyclotomics.set(n, f);
    return f;
}
