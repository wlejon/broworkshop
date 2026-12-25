// lib/algebra/series.js: power series, with negative and broken powers and logarithms.
//
// Inside, a series in w is { t: [[exponent, coefficient], ...], o }: exponents Q and
// rising, coefficients expressions without w that are not zero, and everything from
// w^o on unknown (o null: nothing is, the series is exact).

import { Q, Q0, Q1, bernoulli, factorial } from './num.js';
import {
    E, EULER, INF, MINUS, ONE, PI, UNDEF, ZERO, add, coefficient, cos, dummy, ex, exp, fn, has, isInt, isNegInf, log, mul, neg, num, pow, signOf, sin, some, sub,
    symbolsOf, termsOf,
} from './core.js';
import { normal } from './normal.js';
import { diff } from './functions.js';
import { isZero, sampleOf, simplify } from './simplify.js';
import { evaluate } from './numeric.js';

/** Thrown where more terms are wanted before anything can be said. */
class Unsettled extends Error {}
const fail = (why) => { throw new RangeError(why); };

const zeros = new Map();
function vanishes(c) {
    if (c === ZERO || !some(c, (e) => e.k === 'add')) return c === ZERO;   // only a sum can hide a zero
    let z = zeros.get(c);
    if (z === undefined) { z = isZero(c).zero === true; if (zeros.size > 5000) zeros.clear(); zeros.set(c, z); }
    return z;
}
const least = (a, b) => (a === null ? b : b === null ? a : a.cmp(b) <= 0 ? a : b);
function made(terms, o) {
    const by = new Map();
    for (const [e, c] of terms) if (o === null || e.cmp(o) < 0) { const k = e.toString(), t = by.get(k); if (t) t[1].push(c); else by.set(k, [e, [c]]); }
    const t = [...by.values()].map(([e, cs]) => [e, cs.length > 1 || cs[0].k === 'add' || cs[0].k === 'mul' ? normal(add(cs)) : cs[0]]).filter(([, c]) => !vanishes(c));
    return { t: t.sort((a, b) => a[0].cmp(b[0])), o };
}
const plain = (c, e = Q0) => ({ t: c === ZERO ? [] : [[e, c]], o: null });
const plus = (a, b) => made([...a.t, ...b.t], least(a.o, b.o));
const start = (a) => (a.t.length ? a.t[0][0] : a.o);
function times(a, b) {
    if ((!a.t.length && a.o === null) || (!b.t.length && b.o === null)) return plain(ZERO);
    const o = least(a.o && a.o.add(start(b)), b.o && b.o.add(start(a))), out = [];
    for (const [e, c] of a.t) for (const [f, d] of b.t) { const g = e.add(f); if (o === null || g.cmp(o) < 0) out.push([g, mul(c, d)]); }
    return made(out, o);
}
const cut = (a, n) => (a.t.some(([e]) => e.cmp(n) >= 0) ? { t: a.t.filter(([e]) => e.cmp(n) < 0), o: least(a.o, n) } : a);
const scaled = (a, c) => made(a.t.map(([e, d]) => [e, mul(c, d)]), a.o);
const shifted = (a, k) => ({ t: a.t.map(([e, c]) => [e.add(k), c]), o: a.o && a.o.add(k) });
/** [constant, the rest] of a series with no negative powers. */
function parted(a) {
    if (a.t.length ? a.t[0][0].sign() < 0 : a.o !== null && a.o.sign() <= 0) { if (!a.t.length) throw new Unsettled(); return null; }
    if (a.o !== null && a.o.sign() <= 0) throw new Unsettled();
    const at0 = a.t.length && a.t[0][0].isZero();
    return [at0 ? a.t[0][1] : ZERO, at0 ? { t: a.t.slice(1), o: a.o } : a];
}
/** The sum of c(k) u^k, u without a constant term, up to w^n. */
function compose(c, u, n) {
    let sum = plain(c(0)), power = plain(ONE);
    if (!u.t.length && u.o === null) return sum;
    for (let k = 1; ; k++) {
        power = cut(times(power, u), n);
        const c1 = c(k);
        sum = plus(sum, c1 === ZERO ? { t: [], o: power.o } : scaled(power, c1));
        if (!power.t.length || start(power).cmp(n) >= 0) return { t: sum.t, o: least(sum.o, n) };
    }
}
const inverseFactorial = (k) => num(Q.of(1n, factorial(k)));
const alternating = (k) => (k ? num(Q.of(k % 2 ? 1n : -1n, BigInt(k))) : ZERO);   // log(1 + u)

/** e as a series in w up to about w^n, with `lw` standing for log(w). */
export function seriesOf(e, w, n, lw = log(w)) {
    const memo = new Map();
    n = Q.from(n);
    const go = (x) => {
        if (!has(x, w)) return x === UNDEF || x === INF || isNegInf(x) ? fail('it has no finite value') : plain(x);
        if (x === w) return plain(ONE, Q1);
        let r = memo.get(x);
        if (!r) memo.set(x, r = cut(step(x), n));
        return r;
    };
    const step = (x) => {
        if (x.k === 'add') return x.args.map(go).reduce(plus);
        if (x.k === 'mul') return x.args.map(go).reduce((a, b) => cut(times(a, b), n));
        if (x.k === 'pow') return raised(x.args[0], x.args[1]);
        if (x.k === 'fn') return called(x);
        return fail(`no series for ${x}`);
    };
    const lead = (a) => { if (a.t.length) return a.t[0]; if (a.o === null) return null; throw new Unsettled(); };
    const raised = (b, p) => {
        if (b === E) return exponential(go(p));
        if (has(p, w)) return exponential(cut(times(go(p), logarithm(go(b))), n));
        const s = go(b), l = lead(s);
        if (!l) { const g = signOf(p); return g === 1 ? plain(ZERO) : fail('division by zero'); }
        if (isInt(p) && p.v.n > 0n && p.v.n < 60n && s.o === null) { let r = s; for (let k = 1n; k < p.v.n; k++) r = cut(times(r, s), n); return r; }
        const [e0, c0] = l;
        let c = ONE, k0 = 0;
        const binomial = (k) => { for (; k0 < k; k0++) c = mul(c, sub(p, num(k0)), pow(num(k0 + 1), MINUS)); return c; };
        const u = shifted(scaled({ t: s.t.slice(1), o: s.o }, pow(c0, MINUS)), e0.neg()), out = e0.isZero() ? Q0 : p.k === 'num' ? e0.mul(p.v) : fail('a power that is no fraction');
        return shifted(scaled(compose(binomial, u, out.sign() < 0 ? n.sub(out) : n), pow(c0, p)), out);
    };
    const exponential = (s) => {
        const p = parted(s);
        if (!p) return fail('an essential singularity');
        let [c, u] = p, k = Q0;
        for (const t of termsOf(c)) { const [q, r] = coefficient(t); if (r === lw && r.k === 'fn') { k = k.add(q); c = sub(c, t); } }   // e^(k log w) = w^k
        return shifted(scaled(compose(inverseFactorial, u, n), exp(c)), k);
    };
    const logarithm = (s) => {
        const l = lead(s);
        if (!l) return fail('the logarithm of zero');
        const [e, c] = l, u = shifted(scaled({ t: s.t.slice(1), o: s.o }, pow(c, MINUS)), e.neg());
        return plus(plain(add(log(c), mul(num(e), lw))), compose(alternating, u, n));
    };
    const viaE = (s, sign) => { const a = exponential(s), b = exponential(scaled(s, MINUS)); return scaled(plus(a, scaled(b, num(sign))), num(Q.of(1n, 2n))); };
    const over = (a, b) => cut(times(a, reciprocal(b)), n);
    const reciprocal = (s) => {
        const [e, c] = lead(s) || fail('division by zero'), u = shifted(scaled({ t: s.t.slice(1), o: s.o }, pow(c, MINUS)), e.neg());
        return shifted(scaled(compose((k) => num(k % 2 ? -1 : 1), u, e.sign() > 0 ? n.add(e) : n), pow(c, MINUS)), e.neg());
    };
    const wave = (s) => {
        const p = parted(s);
        if (!p) return fail('it oscillates');
        const [c, u] = p, S = compose((k) => (k % 2 ? mul(num(k % 4 === 1 ? 1 : -1), inverseFactorial(k)) : ZERO), u, n);
        const C = compose((k) => (k % 2 ? ZERO : mul(num(k % 4 === 0 ? 1 : -1), inverseFactorial(k))), u, n);
        return [plus(scaled(C, sin(c)), scaled(S, cos(c))), plus(scaled(C, cos(c)), scaled(S, neg(sin(c))))];
    };
    /** log gamma(1 + u) */
    const logGamma = (u) => compose((k) => (k === 0 ? ZERO : k === 1 ? neg(EULER) : mul(num(Q.of(k % 2 ? -1n : 1n, BigInt(k))), fn('zeta', num(k)))), u, n);
    const called = (x) => {
        const s = x.args.length === 1 ? go(x.args[0]) : fail(`no series for ${x.name}`);
        switch (x.name) {
        case 'log': return logarithm(s);
        case 'sin': return wave(s)[0];
        case 'cos': return wave(s)[1];
        case 'tan': { const [a, b] = wave(s); return over(a, b); }
        case 'sinh': return viaE(s, -1);
        case 'cosh': return viaE(s, 1);
        case 'tanh': return over(viaE(s, -1), viaE(s, 1));
        case 'asinh': { const a = x.args[0]; return go(log(add(a, pow(add(pow(a, num(2)), ONE), num(Q.of(1n, 2n)))))); }
        case 'acosh': { const a = x.args[0], h = num(Q.of(1n, 2n)); return go(log(add(a, mul(pow(sub(a, ONE), h), pow(add(a, ONE), h))))); }
        case 'sign': case 'abs': {
            const l = lead(s), g = l ? signOf(l[1]) : 0;
            if (g === null) fail(`the sign of ${l[1]} is not known`);
            return x.name === 'sign' ? plain(num(g)) : scaled(s, num(g));
        }
        default:
        }
        const l = lead(s), p = parted(s);
        if (!p) {   // at infinity
            const up = signOf(l[1]);
            if (x.name === 'atan' && up) return plus(plain(mul(num(Q.of(BigInt(up), 2n)), PI)), scaled(taylor('atan', ZERO, reciprocal(s)), MINUS));
            return fail(`no series for ${x.name} at infinity`);
        }
        const [c, u] = p;
        if ((x.name === 'asin' || x.name === 'acos') && (c === ONE || c === MINUS)) {
            const a = x.args[0], t = fn('atan', mul(a, pow(sub(ONE, pow(a, num(2))), num(Q.of(-1n, 2n)))));
            return go(x.name === 'asin' ? t : sub(mul(num(Q.of(1n, 2n)), PI), t));
        }
        if ((x.name === 'gamma' || x.name === 'digamma') && isInt(c)) {
            const k = Number(c.v.n) - 1;   // gamma(1 + k + u)
            if (x.name === 'gamma') {
                let r = exponential(logGamma(u));
                for (let i = 1; i <= k; i++) r = times(r, plus(plain(num(i)), u));
                for (let i = 0; i > k; i--) r = over(r, plus(plain(num(i)), u));
                return r;
            }
            let r = compose((i) => (i === 0 ? neg(EULER) : mul(num(i % 2 ? 1 : -1), fn('zeta', num(i + 1)))), u, n);
            for (let i = 1; i <= k; i++) r = plus(r, reciprocal(plus(plain(num(i)), u)));
            for (let i = 0; i > k; i--) r = plus(r, scaled(reciprocal(plus(plain(num(i)), u)), MINUS));
            return r;
        }
        if ((x.name === 'Ei' || x.name === 'Ci') && c === ZERO) {
            const term = x.name === 'Ei' ? (k) => (k ? mul(num(Q.of(1n, BigInt(k))), inverseFactorial(k)) : EULER)
                : (k) => (k % 2 ? ZERO : k ? mul(num(Q.of(k % 4 ? -1n : 1n, BigInt(k))), inverseFactorial(k)) : EULER);
            return plus(logarithm(s), compose(term, u, n));
        }
        if (x.name === 'Li2' && c === ONE) {
            const a = x.args[0], b = sub(ONE, a);
            return go(add(mul(num(Q.of(1n, 6n)), pow(PI, num(2))), neg(mul(log(a), log(b))), neg(fn('Li2', b))));
        }
        return taylor(x.name, c, u);
    };
    const taylor = (name, c, u) => {
        const y = dummy('y');
        let d = fn(name, y), at = 0;
        return compose((k) => {
            for (; at < k; at++) d = normal(diff(d, y));
            let v = d.at(y, c);
            if (v === UNDEF) v = c === ZERO ? removable(name, k) : fail(`no series for ${name} at ${c}`);
            return mul(v, inverseFactorial(k));
        }, u, n);
    };
    return go(e);
}
/** The k-th derivative at 0 of what is written as a quotient there. */
function removable(name, k) {
    if (name === 'Si') return k % 2 ? num(Q.of(k % 4 === 1 ? 1n : -1n, BigInt(k))) : ZERO;
    if (name === 'Li2') return k ? num(Q.of(factorial(k), BigInt(k * k))) : ZERO;
    if (name === 'lambertW') return k ? num(Q.of(BigInt(-k)).pow(k - 1)) : ZERO;
    return fail(`no series for ${name} here`);
}

/** [exponent, coefficient] of the first term of e in w at 0+, null when e is 0. */
export function leading(e, w, lw) {
    for (const n of [1, 2, 4, 7, 12, 20]) {
        try {
            const s = seriesOf(e, w, n, lw);
            if (s.t.length) return s.t[0];
            if (s.o === null) return null;
        } catch (error) { if (!(error instanceof Unsettled)) throw error; }
    }
    throw new RangeError('no first term was found');
}

/**
 * The series of e in x about a (a number, oo or -oo), all terms below the n-th power:
 *   { value, terms: [[exponent, coefficient], ...], order, exact, check }
 * `value` is the sum of the terms; what is left out is of the size (x - a)^order (1/x^order
 * at infinity). The check: that the remainder shrinks as it has to near a.
 */
export function series(e, x, a = ZERO, n = 6) {
    e = ex(e); x = ex(x); a = ex(a);
    const far = a === INF || isNegInf(a), w = dummy('w', { positive: true }), way = a === INF ? pow(w, MINUS) : far ? neg(pow(w, MINUS)) : add(a, w);
    const f = e.at(x, way), back = a === INF ? pow(x, MINUS) : far ? neg(pow(x, MINUS)) : sub(x, a), goal = Q.from(n);
    let s = null;
    for (let m = n; m < 4 * n + 24; m += 3) {
        try { s = seriesOf(f, w, m); } catch (error) { if (!(error instanceof Unsettled)) throw error; s = null; continue; }
        if (s.o === null || s.o.cmp(goal) >= 0) break;
    }
    if (!s || (s.o !== null && s.o.cmp(goal) < 0)) throw new RangeError(`no series of ${e} was found`);
    const cutAt = cut(s, goal), exact = cutAt.o === null, terms = cutAt.t.map(([k, c]) => [num(k), simplify(c.at(log(w), log(back)))]);
    const value = add(terms.map(([k, c]) => mul(c, pow(back, k))));
    return { value, terms, exact, order: exact ? INF : num(cutAt.o), check: remainderOf(f, cutAt, w) };
}
function remainderOf(f, s, w) {
    const rest = sub(f, add(s.t.map(([k, c]) => mul(c, pow(w, num(k)))))), last = s.o === null ? 0 : s.o.toNumber();
    if (s.o === null) { const z = isZero(rest); return z.zero ? { status: z.sure ? 'proved' : 'sampled', how: 'nothing is left out' } : { status: 'unchecked', how: 'the remainder could not be decided' }; }
    const at = [...symbolsOf(rest)].filter((y) => y !== w).map((y) => [y, evaluate(sampleOf(y, 0), new Map(), 400)]);
    const size = (k) => { const z = evaluate(rest, new Map([...at, [w, evaluate(num(Q.of(1n, 1n << BigInt(k))), new Map(), 400)]]), 400); return z && Math.hypot(z[0].toNumber(), z[1].toNumber()); };
    const a = size(8), b = size(14);
    if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return { status: 'unchecked', how: 'the remainder has no value near by' };
    const order = b === 0 ? Infinity : Math.log2(a / b) / 6;
    return order > last - 0.6 ? { status: 'sampled', how: `the remainder shrinks as the power ${Math.min(99, order).toFixed(1)} of the distance` }
        : { status: 'refuted', how: `the remainder shrinks as the power ${order.toFixed(1)} only` };
}

/** gamma, erf, Ei and the like far out, as exponentials and powers (a few terms of their asymptotic series). */
export function farOut(name, u, up) {
    const inv = pow(u, MINUS), sq = pow(u, num(-2)), sum = (c, y, n = 6) => add(Array.from({ length: n }, (_, k) => mul(num(c(k)), pow(y, num(k)))));
    const odd = (k) => { let r = 1n; for (let i = 1; i < 2 * k; i += 2) r *= BigInt(i); return r; };
    switch (name) {
    case 'gamma': return up > 0 ? exp(add(mul(sub(u, num(Q.of(1n, 2n))), log(u)), neg(u), mul(num(Q.of(1n, 2n)), log(mul(num(2), PI))),
        ...[1, 2, 3].map((k) => mul(num(bernoulli(2 * k).div(Q.of(BigInt(2 * k * (2 * k - 1))))), pow(u, num(1 - 2 * k)))))) : null;
    case 'digamma': return up > 0 ? add(log(u), mul(num(Q.of(-1n, 2n)), inv), ...[1, 2, 3].map((k) => mul(num(bernoulli(2 * k).div(Q.of(BigInt(-2 * k)))), pow(u, num(-2 * k))))) : null;
    case 'erf': return sub(num(up), mul(exp(neg(pow(u, num(2)))), inv, pow(PI, num(Q.of(-1n, 2n))), sum((k) => Q.of(k % 2 ? -odd(k) : odd(k), 1n << BigInt(k)), sq)));
    case 'erfi': return mul(exp(pow(u, num(2))), inv, pow(PI, num(Q.of(-1n, 2n))), sum((k) => Q.of(odd(k), 1n << BigInt(k)), sq));
    case 'Ei': return mul(exp(u), inv, sum((k) => Q.of(factorial(k)), inv));
    case 'Si': return add(mul(num(Q.of(BigInt(up), 2n)), PI), neg(mul(cos(u), inv, sum((k) => Q.of((k % 2 ? -1n : 1n) * factorial(2 * k)), sq, 4))), neg(mul(sin(u), sq, sum((k) => Q.of((k % 2 ? -1n : 1n) * factorial(2 * k + 1)), sq, 4))));
    case 'Ci': return up > 0 ? sub(mul(sin(u), inv), mul(cos(u), sq)) : null;
    default: return null;
    }
}
