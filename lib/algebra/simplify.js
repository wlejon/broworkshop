// lib/algebra/simplify.js: deciding whether two expressions are the same, and
// finding the shorter way to write one.

import { Q, factorInt } from './num.js';
import {
    E, FUNCTIONS, HALF, I, MINUS, ONE, TRUE, FALSE, TWO, ZERO, add, coefficient, cos, div, dummy, ex, exp, factorsIn, fn, has, isInt, isPositive, log, mapExpr, mul, neg, num, pow, powerOf, sin, some, sub, subs, symbolsOf, termsOf,
} from './core.js';
import { expand, factor, normal, overAngles } from './normal.js';
import { evaluate } from './numeric.js';
import { isAlgebraicZero, sumOverRoots } from './algebraic.js';

/** Logarithms of products, quotients, powers and whole numbers taken apart, where the parts are known to be positive. */
export function expandLogs(e) {
    return mapExpr(e, (x) => {
        if (x.k !== 'fn' || x.name !== 'log') return null;
        const a = x.args[0];
        if (a.k === 'num' && a.v.d === 1n && a.v.n > 0n) return add(factorInt(a.v.n).map(([p, k]) => mul(num(k), log(num(p)))));
        if (a.k === 'mul') {
            const open = a.args.filter((f) => !isPositive(f));
            if (open.length < a.args.length) return add(...a.args.filter(isPositive).map((f) => expandLogs(log(f))), open.length ? log(mul(open)) : ZERO);
        }
        return null;
    });
}
/** Sums of logarithms with number coefficients joined into one, where that holds. */
export function joinLogs(e) {
    return mapExpr(e, (x) => {
        if (x.k !== 'add') return null;
        const inside = [], rest = [];
        for (const t of x.args) {
            const [c, r] = coefficient(t);
            if (r.k === 'fn' && r.name === 'log' && isPositive(r.args[0])) inside.push(pow(r.args[0], num(c))); else rest.push(t);
        }
        return inside.length > 1 ? add(log(mul(inside)), ...rest) : null;
    });
}

/** Products of sines and cosines as sums of sines and cosines of sums. */
export function trigToSums(e) {
    if (e.k === 'rel' || !e.args.length) return e;
    const wave = (f) => { const [b, p] = powerOf(f); return b.k === 'fn' && (b.name === 'sin' || b.name === 'cos') && isInt(p) && p.v.n > 0n && p.v.n < 40n ? [b, Number(p.v.n)] : null; };
    return add(termsOf(expand(e)).map((t) => {
        const rest = [], waves = [];
        for (const f of factorsIn(t)) { const w = wave(f); if (w) for (let i = 0; i < w[1]; i++) waves.push(w[0]); else rest.push(f); }
        if (waves.length < 2) return t;
        let sum = [ONE];   // every term a number times one wave
        for (const w of waves) {
            const b = w.args[0];
            sum = termsOf(add(sum.flatMap((s) => {
                const [c, v] = coefficient(s);
                if (v === ONE) return [mul(num(c), w)];
                const a = v.args[0], h = num(c.mul(HALF.v)), k = v.name + w.name;
                if (v.k !== 'fn' || (v.name !== 'sin' && v.name !== 'cos')) return [mul(s, w)];
                if (k === 'sinsin') return [mul(h, cos(sub(a, b))), neg(mul(h, cos(add(a, b))))];
                if (k === 'coscos') return [mul(h, cos(sub(a, b))), mul(h, cos(add(a, b)))];
                return k === 'sincos' ? [mul(h, sin(add(a, b))), mul(h, sin(sub(a, b)))] : [mul(h, sin(add(a, b))), mul(h, sin(sub(b, a)))];
            })));
        }
        return expand(mul(...rest, add(sum)));
    }));
}

/** Rational sums over roots worked out. */
const rootSums = (e) => mapExpr(e, (x) => (x.k === 'fn' && x.name === 'rootsum' ? sumOverRoots(...x.args) : null));

/** Sines, cosines, tangents and hyperbolic functions as exponentials. */
export const trigToExp = (e) => mapExpr(e, (x) => {
    if (x.k !== 'fn' || x.args.length !== 1) return null;
    const a = x.args[0], u = exp(mul(I, a)), v = exp(neg(mul(I, a))), p = exp(a), m = exp(neg(a));
    switch (x.name) {
    case 'sin': return div(sub(u, v), mul(TWO, I));
    case 'cos': return mul(HALF, add(u, v));
    case 'tan': return div(sub(u, v), mul(I, add(u, v)));
    case 'sinh': return mul(HALF, sub(p, m));
    case 'cosh': return mul(HALF, add(p, m));
    case 'tanh': return div(sub(p, m), add(p, m));
    default: return null;
    }
});

// ---- Zero or not ----

let seed = 1;
const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
/** A value for a symbol that is as it is assumed to be. */
export function sampleOf(s, round) {
    if (s.is.integer) { const n = 1 + random(9); return num(s.is.positive || (round % 2 === 0 && !s.is.negative) ? n : s.is.nonnegative ? n - 1 : -n); }
    const v = Q.of(BigInt(1 + random(997)), BigInt(211 + random(400)));
    const down = s.is.negative || s.is.nonpositive || (!s.is.nonnegative && round % 2 === 1);
    return num(down ? v.neg() : v);
}
export const isUnknown = (e) => e.k === 'fn' && (e.name === 'D' || !FUNCTIONS.has(e.name)) && e !== TRUE && e !== FALSE;

/**
 * Whether e is zero for every value its symbols may have:
 *   { zero: true, sure: true, how }    proven
 *   { zero: true, sure: false, how }   zero to 60 bits or more at every point tried
 *   { zero: false, sure: true, at, holds }   it is not at `at` (`holds`: how many other points were zero)
 *   { zero: null }                     nothing could be said
 * Symbols nothing is assumed of are tried at real points on both sides of zero.
 */
export function isZero(e, { points = 8 } = {}) {
    e = ex(e);
    const proven = (how) => ({ zero: true, sure: true, how });
    if (e === ZERO) return proven('it cancels as it stands');
    if (some(e, isUnknown)) {   // f(x), f'(x) as symbols of their own
        const by = new Map();
        e = mapTop(e, (x) => { if (!isUnknown(x)) return null; if (!by.has(x)) by.set(x, dummy('u', { real: true })); return by.get(x); });
    }
    const forms = [normal, (x) => normal(rootSums(x)), (x) => normal(overAngles(x)), (x) => normal(expandLogs(overAngles(x)))];
    let form = e;
    for (let i = 0; i < forms.length; i++) {
        if (i === 1 && !some(form, (x) => x.k === 'fn' && x.name === 'rootsum')) continue;
        try { form = forms[i](form); } catch (error) { if (!(error instanceof RangeError)) throw error; break; }
        if (form === ZERO) return proven(i < 2 ? 'its normal form is 0' : 'its normal form is 0 over sines, cosines and exponentials');
    }
    const syms = [...symbolsOf(e)];
    if (!syms.length) {
        const exact = isAlgebraicZero(e);
        if (exact !== null) return exact ? proven('it is an algebraic number below the least one there could be') : { zero: false, sure: true, at: {}, holds: 0 };
    }
    let zeros = 0, tried = 0, against = null;
    for (let round = 0; round < points * 3 && tried < (syms.length ? points : 1); round++) {
        const at = syms.map((s) => [s, sampleOf(s, round)]), env = new Map(at.map(([s, v]) => [s, evaluate(v, new Map(), 220)]));
        const z = evaluate(e, env, 200);
        if (!z) continue;
        const off = z[0].sign() || z[1].sign();
        if (!off && Math.max(z[0].sizeExponent(), z[1].sizeExponent()) > -60) continue;
        tried++;
        if (off) against = against || Object.fromEntries(at.map(([s, v]) => [s.name, v.toString()])); else zeros++;
    }
    if (against) return { zero: false, sure: true, at: against, holds: zeros };
    const enough = syms.length ? 3 : 1;
    return zeros >= enough ? { zero: true, sure: false, how: `zero to 60 bits or more at ${zeros} point${zeros > 1 ? 's' : ''}` } : { zero: null, sure: false };
}
/** Like mapExpr, from the outside in: what `f` answers is not gone into. */
function mapTop(e, f, memo = new Map()) {
    if (memo.has(e)) return memo.get(e);
    let r = f(e);
    if (!r) r = e.args.length ? subs(e, [...new Set(e.args)].map((a) => [a, mapTop(a, f, memo)]).filter(([a, b]) => a !== b)) : e;
    memo.set(e, r);
    return r;
}
export const isSame = (a, b, options) => isZero(sub(ex(a), ex(b)), options);

/**
 * How far an answer was checked, as every result says it: { status, how, sure }.
 *   'proved'     it was shown to hold, `how` says by what
 *   'sampled'    it held to many digits wherever it was tried
 *   'unchecked'  nothing could be said
 *   'refuted'    it is wrong somewhere (`at`)
 */
export function verdict(test, what = '') {
    const say = (s) => (what ? `${what}: ${s}` : s);
    if (test.zero === true) return { status: test.sure ? 'proved' : 'sampled', how: say(test.how) };
    if (test.zero === false) return { status: 'refuted', how: say('it does not hold'), at: test.at, holds: test.holds };
    return { status: 'unchecked', how: say('it could not be decided') };
}
const RANK = { refuted: 0, unchecked: 1, sampled: 2, proved: 3 };
/** The weakest of several verdicts. */
export const weakest = (list) => list.reduce((a, b) => (RANK[b.status] < RANK[a.status] ? b : a), list[0] || { status: 'proved', how: 'nothing to check' });

// ---- Shorter ----

/** How long an expression is to read. */
export function costOf(e) {
    const memo = new Map();
    const go = (x) => {
        let c = memo.get(x);
        if (c !== undefined) return c;
        if (x.k === 'num') c = 1 + (x.v.n.toString().length + (x.v.d === 1n ? 0 : 1 + x.v.d.toString().length)) / 4;
        else if (x === I) c = 1;
        else { c = 1 + (x.k === 'fn' ? 1.5 : 0); for (const a of x.args) c += go(a); }
        memo.set(x, c);
        return c;
    };
    return go(e);
}
/** sin^2 as 1 - cos^2 (or the other way), and what cancels then. */
function squares(e, from) {
    return mapExpr(e, (x) => {
        if (x.k !== 'pow' || !isInt(x.args[1]) || x.args[1].v.n < 2n || x.args[0].k !== 'fn' || x.args[0].name !== from) return null;
        const n = x.args[1].v.n, a = x.args[0].args[0], other = from === 'sin' ? cos(a) : sin(a);
        return mul(pow(sub(ONE, pow(other, TWO)), num(n / 2n)), n % 2n ? x.args[0] : ONE);
    });
}
/** sin/cos as tan, where both stand in a product. */
const tangents = (e) => mapExpr(e, (x) => {
    if (x.k !== 'mul') return null;
    const waves = new Map(), rest = [];
    for (const f of x.args) {
        const [b, p] = powerOf(f);
        if (b.k === 'fn' && (b.name === 'sin' || b.name === 'cos') && isInt(p)) {
            const w = waves.get(b.args[0]) || { sin: 0, cos: 0 };
            w[b.name] += Number(p.v.n);
            waves.set(b.args[0], w);
        } else rest.push(f);
    }
    for (const [a, w] of waves) {
        const k = w.sin * w.cos < 0 ? Math.sign(w.sin) * Math.min(Math.abs(w.sin), Math.abs(w.cos)) : 0;
        rest.push(pow(fn('tan', a), num(k)), pow(sin(a), num(w.sin - k)), pow(cos(a), num(w.cos + k)));
    }
    return mul(rest);
});

/** The shortest of the ways to write e that are tried here; each is e for all values where both have one. */
export function simplify(e) {
    e = ex(e);
    if (!e.args.length) return e;
    if (e.k === 'rel') return mapRel(e);
    let best = e, least = costOf(e);
    const seen = new Set([e]);
    const offer = (make) => {
        let x;
        try { x = make(); } catch (error) { if (error instanceof RangeError) return null; throw error; }
        if (!x || seen.has(x)) return x;
        seen.add(x);
        const c = costOf(x);
        if (c < least) { best = x; least = c; }
        return x;
    };
    const both = (make) => { const x = offer(make); if (x) offer(() => factor(x)); return x; };
    const n = both(() => normal(rootSums(e)));
    offer(() => expand(e));
    const base = n || e;
    if (some(e, (x) => x.k === 'fn' && (x.name === 'log'))) { both(() => normal(expandLogs(e))); offer(() => joinLogs(base)); }
    if (some(e, (x) => x.k === 'fn' && WAVES.has(x.name))) {
        const a = both(() => normal(overAngles(e))) || base;
        both(() => normal(squares(a, 'cos')));
        both(() => normal(squares(a, 'sin')));
        for (const x of [base, a]) {
            const s = offer(() => trigToSums(x));
            if (s) offer(() => normal(s));
        }
        offer(() => trigToSums(normal(squares(factor(a), 'sin'))));
        const now = best;
        offer(() => tangents(now));
        offer(() => hyperbolics(best));
    }
    return best;
}
const WAVES = new Set(['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh']);
const mapRel = (e) => { const d = normal(sub(e.args[0], e.args[1])); return d === ZERO && e.name !== '!=' && e.name !== '<' ? TRUE : fnRel(e, simplify(e.args[0]), simplify(e.args[1])); };
const fnRel = (e, a, b) => (a === e.args[0] && b === e.args[1] ? e : subs(e, [[e.args[0], a], [e.args[1], b]]));
/** c e^u + c e^-u as 2 c cosh(u), and with a minus as a sinh. */
const hyperbolics = (e) => mapExpr(e, (x) => {
    if (x.k !== 'add') return null;
    const left = x.args.slice(), out = [];
    while (left.length) {
        const t = left.pop(), power = factorsIn(t).find((f) => f.k === 'pow' && f.args[0] === E);
        if (!power) { out.push(t); continue; }
        const c = div(t, power), back = pow(power, MINUS), i = left.findIndex((s) => s === mul(c, back) || s === neg(mul(c, back)));
        if (i < 0) { out.push(t); continue; }
        const same = left[i] === mul(c, back);
        left.splice(i, 1);
        out.push(mul(TWO, c, fn(same ? 'cosh' : 'sinh', power.args[1])));
    }
    return add(out);
});

/**
 * Roots of squares and the like by what is assumed: `simplify` after telling it more. `what` is
 * { x: 'positive', n: 'integer' }, or relations between a symbol and what is free of it: ['x > 2'] puts 2 + t for x, t positive.
 */
export const assuming = (e, what) => {
    if (typeof what === 'string' || Array.isArray(what) || what.k) {
        for (const r of (Array.isArray(what) ? what : [what]).map(ex)) {
            const [a, b] = r.k === 'rel' && (r.name === '<' || r.name === '<=') ? r.args : [];
            const x = a && (a.k === 'sym' && !has(b, a) ? a : b.k === 'sym' && !has(a, b) ? b : null);
            if (!x) throw new TypeError(`an assumption is written x > 2 or x < y, not ${r}`);
            const t = dummy('t', r.name === '<' ? { positive: true } : { nonnegative: true });
            e = simplify(e.at(x, x === a ? sub(b, t) : add(a, t))).at(t, x === a ? sub(b, x) : sub(x, a));
        }
        return e;
    }
    const pairs = Object.entries(what).flatMap(([name, assume]) => [...symbolsOf(e)].filter((s) => s.name === name).map((s) => [s, dummy(name, typeof assume === 'string' ? { [assume]: true } : assume)]));
    return subs(simplify(subs(e, pairs)), pairs.map(([a, b]) => [b, a]));
};
