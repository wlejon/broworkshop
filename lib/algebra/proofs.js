// lib/algebra/proofs.js: what a definite integral and a limit rest on, shown and not sampled:
// where an expression is continuous, where it could fail to be, and the limits that are plain.

import { E, HALF, INF, MINUS, ONE, PI, UNDEF, ZERO, add, factorsIn, fn, has, isConstant, isInt, isNegInf, isReal, mul, neg, num, pow, signOf, some, sub, termsOf } from './core.js';
import { Q } from './num.js';
import { coefficientsIn, expand, normal, numeratorDenominator } from './normal.js';
import { isZero, simplify } from './simplify.js';
import { limit } from './limits.js';
import { nsolve, solve } from './solve.js';
import { toNumber } from './numeric.js';

const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError || error instanceof TypeError) return null; throw error; } };
const endless = (e) => e === INF || isNegInf(e);
const EVERYWHERE = new Set(['sin', 'cos', 'sinh', 'cosh', 'tanh', 'atan', 'asinh', 'erf', 'erfi', 'Si', 'abs', 'max', 'min']);

/**
 * The parts of e that must not be 0 for it to be continuous in the real symbol x, or null when that is
 * not known here (steps, special functions, what is not real).
 */
export function dangers(e, x) {
    const out = new Set();
    const unknown = some(e, (y) => {
        if (y === x || !has(y, x) || y.k === 'add' || y.k === 'mul') return false;
        if (y.k === 'pow') {
            const [b, p] = y.args;
            if (!has(b, x)) return !(signOf(b) === 1);
            if (has(p, x)) { out.add(b); return !isReal(b); }
            if (isInt(p) && signOf(p) === 1) return false;
            if (signOf(p) !== 1) out.add(b);
            return !isInt(p) && !isReal(b);
        }
        if (y.k !== 'fn' || !y.args.every(isReal)) return true;
        if (EVERYWHERE.has(y.name)) return false;
        const u = y.args[0];
        switch (y.name) {
        case 'log': case 'Ei': case 'Ci': out.add(u); return false;
        case 'tan': out.add(fn('cos', u)); return false;
        case 'asin': case 'acos': case 'atanh': out.add(sub(ONE, u)); out.add(add(ONE, u)); return false;
        default: return true;
        }
    });
    return unknown ? null : [...out];
}

/** Whether e is shown to be continuous at the finite place x = a. */
export function continuousAt(e, x, a) {
    const list = endless(a) ? null : dangers(e, x);
    return !!list && list.every((g) => { const z = guard(() => isZero(g.at(x, a))); return !!z && z.zero === false && z.sure; });
}

/** The sign of p - q, either of which may be endless; null when it is not known. */
function order(p, q) {
    if (p === q) return 0;
    if (p === INF || isNegInf(q)) return 1;
    if (q === INF || isNegInf(p)) return -1;
    const d = guard(() => normal(sub(p, q)));
    return d && (d === ZERO ? 0 : signOf(d) ?? null);
}

/** Every zero of g strictly between a and b, exactly, or null when it cannot be told that these are all. */
export function zerosBetween(g, x, a, b) {
    if (!has(g, x)) { const z = isZero(g); return z.zero === false && z.sure ? [] : null; }
    if (signOf(g) === 1 || signOf(g) === -1) return [];
    const s = guard(() => solve(g, x, { domain: 'real' })), lo = isNegInf(a) ? -Infinity : a === INF ? NaN : isConstant(a) ? toNumber(a) : NaN, hi = b === INF ? Infinity : isConstant(b) ? toNumber(b) : NaN;
    if (s && s.complete && !s.all) {
        let all = s.value;
        if (s.integer) all = Number.isFinite(lo) && Number.isFinite(hi) ? all.flatMap((v) => family(v, s.integer, lo, hi) || [UNDEF]) : [UNDEF];
        const sides = all.map((r) => [r, order(r, a), order(b, r)]);
        if (!all.includes(UNDEF) && sides.every(([, l, r]) => l !== null && r !== null)) return [...new Set(sides.filter(([, l, r]) => l > 0 && r > 0).map(([r]) => r))];
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(lo < hi)) return null;
    // Without a formula: intervals show that there are none, or that the only ones are the ends themselves.
    const wide = 1e-9 * (1 + Math.abs(lo) + Math.abs(hi)), n = guard(() => nsolve(g, x, lo - wide, hi + wide, { most: 600 }));
    if (!n || !n.complete) return null;
    return n.value.every(({ value: v }) => [[a, lo], [b, hi]].some(([p, at]) => Math.abs(v - at) < 4 * wide && isZero(g.at(x, p)).zero === true)) ? [] : null;
}
/** Of the solutions v(n), n any whole number, those near the interval; null for too many. */
function family(v, n, lo, hi) {
    if (!has(v, n)) return [v];
    const c = guard(() => coefficientsIn(v, n));
    if (!c || c.length !== 2) return null;
    const p = toNumber(c[0]), q = toNumber(c[1]), ends = [(lo - p) / q, (hi - p) / q].sort((s, t) => s - t), out = [];
    if (!ends.every(Number.isFinite) || ends[1] - ends[0] > 200) return null;
    for (let k = Math.floor(ends[0]) - 1; k <= Math.ceil(ends[1]) + 1; k++) out.push(simplify(v.at(n, num(k))));
    return out;
}

/** The limit of e as the symbol x grows without end, by plain rules only; null when none of them says. */
export function plainLimit(e, x) {
    if (!has(e, x)) return e;
    if (e === x) return INF;
    const quotient = guard(() => numeratorDenominator(e)), [p, q] = quotient ? quotient.map((s) => guard(() => coefficientsIn(s, x))) : [];
    if (p && q) {
        const d = p.length - q.length, r = normal(mul(p[p.length - 1], pow(q[q.length - 1], MINUS)));
        if (d <= 0) return d < 0 ? ZERO : r;
        const s = signOf(r);
        return s === 1 ? INF : s === -1 ? neg(INF) : null;
    }
    const go = (u) => plainLimit(u, x);
    if (e.k === 'add') {
        const all = e.args.map(go);
        if (all.includes(null)) return null;
        const far = all.filter(endless);
        return !far.length ? simplify(add(all)) : far.every((f) => f === far[0]) ? far[0] : null;
    }
    if (e.k === 'mul') {
        const list = factorsIn(e), falls = list.filter((f) => f.k === 'pow' && f.args[0] === E && has(f.args[1], x));
        // A falling exponential beats every power and logarithm.
        const mild = (f) => !has(f, x) || f === x || (f.k === 'pow' && !has(f.args[1], x) && mild(f.args[0])) || (f.k === 'add' && f.args.every((t) => factorsIn(t).every(mild))) || (f.k === 'fn' && (f.name === 'log' || f.name === 'sin' || f.name === 'cos') && !!coefficientsIn(f.args[0], x));
        if (falls.length && list.every((f) => falls.includes(f) || mild(f))) { const u = go(add(falls.map((f) => f.args[1]))); if (u && isNegInf(u) && coefficientsIn(add(falls.map((f) => f.args[1])), x)) return ZERO; }
        const all = list.map(go);
        if (all.includes(null)) return null;
        if (!all.some(endless)) return simplify(mul(all));
        const signs = all.map((l) => (endless(l) ? (l === INF ? 1 : -1) : signOf(l)));
        if (signs.some((s) => !s)) return null;
        return signs.reduce((s, t) => s * t, 1) > 0 ? INF : neg(INF);
    }
    if (e.k === 'pow') {
        const [b, k] = e.args;
        if (!has(b, x)) {
            const u = go(k), up = b === E ? 1 : signOf(sub(b, ONE));
            if (!u || signOf(b) !== 1 || !up) return null;
            return endless(u) ? ((u === INF) === (up === 1) ? INF : ZERO) : simplify(pow(b, u));
        }
        if (has(k, x) || !isReal(k)) return null;
        const u = go(b), s = signOf(k);
        if (!u || !s) return null;
        if (u === INF) return s === 1 ? INF : ZERO;
        if (isNegInf(u)) return isInt(k) ? (s === -1 ? ZERO : k.v.n % 2n ? neg(INF) : INF) : null;
        return signOf(u) === 1 || (isInt(k) && s === 1) ? simplify(pow(u, k)) : null;
    }
    if (e.k !== 'fn' || e.args.length !== 1) return null;
    const u = go(e.args[0]);
    if (!u) return null;
    if (!endless(u)) return (EVERYWHERE.has(e.name) && e.name !== 'abs') || (e.name === 'log' && signOf(u) === 1) ? simplify(fn(e.name, u)) : null;
    const side = u === INF ? ONE : MINUS;
    switch (e.name) {
    case 'atan': return mul(side, HALF, PI);
    case 'tanh': case 'erf': return side;
    case 'Si': return mul(side, HALF, PI);
    case 'log': case 'abs': case 'cosh': return e.name === 'log' && side !== ONE ? null : INF;
    case 'sinh': case 'asinh': return u;
    default: return null;
    }
}

/** The value of e at x = a, from one side where it has none there: { value, plain, sure }, or null. */
export function edgeOf(e, x, a, side) {
    if (!endless(a)) {
        if (continuousAt(e, x, a)) return { value: simplify(e.at(x, a)), plain: true, sure: true };
        // Terms such as x log x go to 0, and the others can be put in.
        for (const form of new Set([e, guard(() => expand(e)) || e])) {
            const rest = termsOf(form).filter((t) => !vanishing(t, x, a));
            if (rest.every((t) => continuousAt(t, x, a))) return { value: simplify(add(rest).at(x, a)), plain: false, sure: true };
        }
    } else {
        const v = guard(() => plainLimit(a === INF ? e : e.at(x, neg(x)), x));
        if (v && v !== UNDEF) return { value: v, plain: false, sure: true };
    }
    const r = guard(() => limit(e, x, a, endless(a) ? undefined : side));
    return r && r.value ? { value: r.value, plain: false, sure: false } : null;
}
/** (x - a)^p times powers of log(x - a) with p > 0, and what is continuous there: such a term goes to 0. */
function vanishing(t, x, a) {
    let up = null;
    for (const f of factorsIn(t)) {
        const [b, p] = f.k === 'pow' ? f.args : [f, ONE];
        if (has(p, x)) return false;
        const c = has(b, x) ? guard(() => coefficientsIn(b, x)) : null;
        if (c && c.length === 2 && isZero(b.at(x, a)).zero === true) { if (p.k !== 'num') return false; up = (up || Q.of(0n)).add(p.v); continue; }
        if (b.k === 'fn' && b.name === 'log' && isInt(p)) { const d = guard(() => coefficientsIn(b.args[0], x)); if (d && d.length === 2 && isZero(b.args[0].at(x, a)).zero === true) continue; }
        if (has(f, x) && !continuousAt(f, x, a)) return false;
    }
    return up !== null && up.sign() > 0;
}

/**
 * What an antiderivative F gives from a to b, x a real symbol: { cuts, ends: [{ from, to, low, high }], value, sure }. It
 * is cut where F could jump; `sure` when it is shown that there are no other such places, and
 * every value at an end is. Null when it cannot be told.
 */
export function between(F, x, a, b) {
    const list = dangers(F, x);
    if (!list) return null;
    const found = list.map((g) => zerosBetween(g, x, a, b));
    if (found.includes(null)) return null;
    const cuts = [...new Set(found.flat())];
    if (cuts.length > 1) { if (!cuts.every(isConstant)) return null; cuts.sort((p, q) => toNumber(p) - toNumber(q)); }
    const stops = [a, ...cuts, b], ends = [];
    for (let i = 1; i < stops.length; i++) {
        const low = edgeOf(F, x, stops[i - 1], '+'), high = edgeOf(F, x, stops[i], '-');
        if (!low || !high) return null;
        ends.push({ from: stops[i - 1], to: stops[i], low, high });
    }
    if (ends.some(({ low, high }) => endless(low.value) || endless(high.value))) return { cuts, ends, value: null, sure: false };
    return { cuts, ends, value: simplify(add(ends.map(({ low, high }) => sub(high.value, low.value)))), sure: ends.every(({ low, high }) => low.sure && high.sure) };
}
export const HOW = 'its derivative is the integrand, it is continuous between the ends, and these are its values there';
