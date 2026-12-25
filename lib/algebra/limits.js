// lib/algebra/limits.js: limits, by Gruntz's algorithm.
//
// Everything is brought to x -> oo. Of the parts of an expression that grow or shrink
// the fastest one, w -> 0, is chosen, the others of its class are written by it, and
// the first term of the series in w has a coefficient made of slower parts only.

import {
    E, INF, MINUS, ONE, UNDEF, ZERO, add, dummy, ex, exp, fn, has, isInt, isNegInf, log, mapExpr, mul, neg, num, pow, signOf, sizeOf, sub, subs, symbolsOf,
} from './core.js';
import { normal } from './normal.js';
import { evaluate } from './numeric.js';
import { sampleOf, simplify } from './simplify.js';
import { farOut, leading } from './series.js';

const fail = (why) => { throw new RangeError(why); };
const isEndless = (e) => e === INF || isNegInf(e);
/** s where e = exp(s), for a power with x in its exponent. */
const exponentOf = (e, x) => (e.k === 'pow' && has(e.args[1], x) ? (e.args[0] === E ? e.args[1] : mul(e.args[1], log(e.args[0]))) : null);

const memo = new Map();
let depth = 0;
/** The limit of e as x -> oo, x a symbol assumed positive. */
function atInfinity(e, x) {
    if (!has(e, x)) return e;
    const key = `${e.id}:${x.id}`;
    if (memo.has(key)) return memo.get(key);
    if (depth > 60) fail('no limit was found');
    depth++;
    try {
        const r = work(tamed(e, x), x);
        if (memo.size > 5000) memo.clear();
        memo.set(key, r);
        return r;
    } finally { depth--; }
}
function work(e, x) {
    if (!has(e, x)) return e;
    if (e === x) return INF;
    const first = firstTerm(e, x);
    if (!first) return ZERO;
    const [k, c] = first, s = k.sign();
    if (s > 0) return ZERO;
    if (s < 0) { const g = signFar(c, x); return g > 0 ? INF : neg(INF); }
    return atInfinity(c, x);
}
/** The sign of e for great x. */
function signFar(e, x) {
    for (let i = 0; i < 20; i++) {
        if (!has(e, x)) { const s = signOf(e); return s || fail(`the sign of ${e} is not known`); }
        const s = signOf(e);
        if (s) return s;
        if (e === x) return 1;
        const first = firstTerm(e, x);
        if (!first) return 0;
        e = first[1];
    }
    return fail('no sign was found');
}

// Functions with jumps, and special functions whose argument grows, by what they are far out.
function tamed(e, x) {
    return mapExpr(e, (y) => {
        if (y.k !== 'fn' || !has(y, x)) return null;
        const u = y.args[0];
        switch (y.name) {
        case 'sign': return num(signFar(u, x));
        case 'abs': return signFar(u, x) < 0 ? neg(u) : u;
        case 'heaviside': return signFar(u, x) > 0 ? ONE : ZERO;
        case 'floor': case 'ceil': {
            const l = atInfinity(u, x);
            if (isEndless(l)) return add(u, neg(wobble));   // u minus something from 0 to 1
            if (!isInt(l)) return fn(y.name, l);
            const s = signFar(sub(u, l), x);
            return y.name === 'floor' ? (s < 0 ? sub(l, ONE) : l) : s > 0 ? add(l, ONE) : l;
        }
        case 'max': case 'min': return y.args.reduce((a, b) => (signFar(sub(a, b), x) * (y.name === 'max' ? 1 : -1) >= 0 ? a : b));
        case 'gamma': case 'digamma': case 'erf': case 'erfi': case 'Ei': case 'Si': case 'Ci': {
            const l = atInfinity(u, x);
            return isEndless(l) ? farOut(y.name, u, l === INF ? 1 : -1) || fail(`${y.name} has no limit there`) : null;
        }
        case 'sin': case 'cos': {
            const l = atInfinity(u, x);
            if (!isEndless(l)) return null;
            if (!waves.has(y)) waves.set(y, dummy('wave', { real: true }));
            return waves.get(y);   // some number from -1 to 1, that must not matter
        }
        case 'tan': return isEndless(atInfinity(u, x)) ? fail('it has no limit: tan swings for ever') : null;
        default: return null;
        }
    });
}
const waves = new Map(), wobble = dummy('part', { real: true });

// ---- The fastest parts ----

/** Whether e is made of x by sums, products and fixed powers alone. */
const algebraic = (e, x) => !has(e, x) || (e.k !== 'fn' && !(e.k === 'pow' && has(e.args[1], x)) && e.args.every((a) => algebraic(a, x)));
function compareGrowth(a, b, x) {   // log a / log b
    // e^u beside x: such a u, which is endless, grows as a power of x and so beats log x.
    // The limit of u / log x would come back to this same question.
    if (b === x && a !== x && algebraic(exponentOf(a, x), x)) return 1;
    if (a === x && b !== x && algebraic(exponentOf(b, x), x)) return -1;
    const l = atInfinity(mul(a === x ? log(x) : exponentOf(a, x), pow(b === x ? log(x) : exponentOf(b, x), MINUS)), x);
    return l === ZERO ? -1 : isEndless(l) ? 1 : 0;
}
function fastest(a, b, x) {
    if (!a.length) return b;
    if (!b.length) return a;
    if (a.some((y) => b.includes(y))) return [...new Set([...a, ...b])];
    const c = compareGrowth(a[0], b[0], x);
    return c > 0 ? a : c < 0 ? b : [...new Set([...a, ...b])];
}
function mostRapid(e, x) {
    if (!has(e, x)) return [];
    if (e === x) return [x];
    const s = exponentOf(e, x);
    if (s) {
        const inner = mostRapid(s, x);
        return isEndless(atInfinity(s, x)) ? fastest([e], inner, x) : inner;
    }
    return e.args.reduce((m, a) => fastest(m, mostRapid(a, x), x), []);
}
/** [exponent, coefficient] of e in its fastest part. */
function firstTerm(e, x) {
    let all = mostRapid(e, x);
    for (let i = 0; all.includes(x); i++) {   // x itself is among them: one storey up, e^x for x
        if (i > 4) fail('no limit was found');
        e = e.at(x, exp(x));
        all = mostRapid(e, x);
        if (!all.length) return leading(e, x);
    }
    if (!all.length) return leading(e, x);
    const g = all.reduce((a, b) => (sizeOf(b) < sizeOf(a) ? b : a));
    let s = exponentOf(g, x);
    if (signFar(s, x) > 0) s = neg(s);   // w = exp(s) -> 0
    const w = dummy('w', { positive: true });
    let f = e;
    for (const y of all.sort((a, b) => sizeOf(b) - sizeOf(a))) {
        const u = exponentOf(y, x), c = atInfinity(mul(u, pow(s, MINUS)), x);
        if (c.k !== 'num') fail('parts that grow alike but for a power that is no fraction');
        f = subs(f, [[y, mul(pow(w, c), exp(normal(sub(u, mul(c, s)))))]]);
    }
    return leading(f, w, s);
}

// ---- Limits as they are asked for ----

function oneSided(e, x, a, side) {
    const t = dummy('x', { positive: true }), way = a === INF ? t : isNegInf(a) ? neg(t) : add(a, side === '-' ? neg(pow(t, MINUS)) : pow(t, MINUS));
    const f = e.at(x, way);
    if (f === UNDEF) return { value: null, f, t, why: 'it has no value there' };
    try {
        const v = simplify(atInfinity(f, t)), free = [...symbolsOf(v)];
        if (free.some((s) => s.name.startsWith('wave_') || s === wobble)) return { value: null, f, t, why: 'it swings for ever' };
        return { value: v, f, t };
    } catch (error) {
        if (error instanceof RangeError) return { value: null, f, t, why: error.message };
        throw error;
    }
}
/** Whether values far out come nearer to `value`. */
function approach({ value, f, t }) {
    const at = [...symbolsOf(f)].filter((s) => s !== t).map((s) => [s, evaluate(sampleOf(s, 0), new Map(), 300)]);
    const go = (e, k) => { const z = evaluate(e, new Map([...at, [t, evaluate(num(k), new Map(), 300)]]), 300); return z && z[0].toNumber(); };
    const far = [17n, 1009n, 1000003n, 1000000007n].map((k) => go(f, k)).filter((v) => v !== null && !Number.isNaN(v));
    if (far.length < 2) return { status: 'unchecked', how: 'too few values far out' };
    if (isEndless(value)) {
        const s = value === INF ? 1 : -1, ok = far.every((v, i) => !i || s * v > s * far[i - 1] || Math.abs(v) === Infinity) && s * far[far.length - 1] > 1;
        return ok ? { status: 'sampled', how: 'values grow without end on the way' } : { status: 'unchecked', how: 'values on the way do not show it' };
    }
    const v = go(value, 1n);
    if (v === null) return { status: 'unchecked', how: 'the limit has no value to compare' };
    const off = far.map((y) => Math.abs(y - v)), last = off[off.length - 1];
    return last <= 1e-6 * (1 + Math.abs(v)) || last < 0.5 * off[0] ? { status: 'sampled', how: `values come within ${last.toExponential(1)} of it` }
        : { status: 'unchecked', how: `values are still ${last.toExponential(1)} away far out` };
}
/**
 * The limit of e as x -> a (a number, oo or -oo): { value, check, left, right }. `side` '+' or '-'
 * for one side; without it both sides must agree. `value` is null when there is no limit or
 * none was found, `why` says which.
 */
export function limit(e, x, a, side) {
    e = ex(e); x = ex(x); a = ex(a);
    if (!isEndless(a) && !side) {
        const l = limit(e, x, a, '-'), r = limit(e, x, a, '+');
        if (l.value && r.value === l.value) return { ...r, left: l.value, right: r.value };
        return { value: null, left: l.value, right: r.value, why: l.value && r.value ? 'the two sides differ' : l.why || r.why, check: { status: 'unchecked', how: 'there is no one limit' } };
    }
    const r = oneSided(e, x, a, side);
    return r.value ? { value: r.value, check: approach(r) } : { value: null, why: r.why, check: { status: 'unchecked', how: r.why } };
}
