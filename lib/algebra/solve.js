// lib/algebra/solve.js: equations, systems of them, and inequalities.

import { Q } from './num.js';
import {
    FALSE, HALF, I, INF, MINUS, ONE, PI, TRUE, UNDEF, ZERO, add, coefficient, dummy, ex, exp, factorsIn, fn, has, isConstant, isInt, isReal, log, mul,
    neg, num, pow, powerOf, rel, signOf, some, sub, subs, symbolsOf, termsOf,
} from './core.js';
import { coefficientsIn, expand, factorList, normal, numeratorDenominator, overAngles, splitFree } from './normal.js';
import { diff } from './functions.js';
import { solvePolynomial } from './polysolve.js';
import { groebner } from './groebner.js';
import { isZero, joinLogs, sampleOf, simplify, verdict, weakest } from './simplify.js';
import { evaluate, holds, rootsOf, toNumber } from './numeric.js';
import * as R from './real.js';
import { Matrix } from './matrix.js';

const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError) return null; throw error; } };
const asZero = (e) => { e = ex(e); if (e.k !== 'rel') return e; if (e.name !== '=') throw new TypeError(`${e} is not an equation`); return sub(e.args[0], e.args[1]); };

/** x with g(x) = y, for the functions that can be turned round: a list, n any whole number. */
function inverses(name, y, n, reals) {
    const turn = mul(num(2), PI, n);
    switch (name) {
    case 'sin': { const a = fn('asin', y); return y === ZERO ? [mul(PI, n)] : y === ONE || y === MINUS ? [add(a, turn)] : [add(a, turn), add(sub(PI, a), turn)]; }
    case 'cos': { const a = fn('acos', y); return y === ZERO ? [add(mul(HALF, PI), mul(PI, n))] : y === ONE || y === MINUS ? [add(a, turn)] : [add(a, turn), sub(turn, a)]; }
    case 'tan': return [add(fn('atan', y), mul(PI, n))];
    case 'log': return [exp(y)];
    case 'asin': return [fn('sin', y)];
    case 'acos': return [fn('cos', y)];
    case 'atan': return [fn('tan', y)];
    case 'sinh': return reals ? [fn('asinh', y)] : [add(fn('asinh', y), mul(I, turn)), add(sub(mul(I, PI), fn('asinh', y)), mul(I, turn))];
    case 'cosh': return y === ONE && reals ? [ZERO] : [fn('acosh', y), neg(fn('acosh', y))].flatMap((a) => (reals ? [a] : [add(a, mul(I, turn))]));
    case 'tanh': return reals ? [fn('atanh', y)] : [add(fn('atanh', y), mul(I, PI, n))];
    case 'asinh': return [fn('sinh', y)];
    case 'acosh': return [fn('cosh', y)];
    case 'atanh': return [fn('tanh', y)];
    case 'abs': return y === ZERO ? [ZERO] : [y, neg(y)];
    case 'lambertW': return [mul(y, exp(y))];
    default: return null;
    }
}

/** Solutions of f = 0 in x, not yet held against f; null when no way was found. */
function roots(f, x, how, depth = 0) {
    if (depth > 8) return null;
    if (!has(f, x)) return [];
    if (f === x) return [ZERO];
    const top = guard(() => numeratorDenominator(f)[0]);
    if (!top) return null;
    if (!has(top, x)) return [];
    if (coefficientsIn(top, x)) {
        const { roots: found, complete } = solvePolynomial(top, x, how);
        how.complete = how.complete && complete;
        return found.map((r) => r.root);
    }
    const list = factorList(top).factors.filter(([g]) => has(g, x));
    if (list.length > 1) {
        const out = [];
        let open = 0;
        for (const [g] of list) { const r = roots(g, x, how, depth + 1); if (r) out.push(...r); else open++; }
        if (open) how.complete = false;
        return open < list.length ? out : null;
    }
    const g = list.length ? list[0][0] : top;
    return isolate(g, x, how, depth) || oneKernel(g, x, how, depth) || lambert(g, x) || unroot(g, x, how, depth) || angles(g, x, how, depth) || logs(g, x, how, depth);
}
/** c h(x) + d = 0 with x in one place. */
function isolate(f, x, how, depth) {
    const moving = termsOf(f).filter((t) => has(t, x));
    if (moving.length !== 1) return null;
    const [c, g] = splitFree(moving[0], x), y = normal(mul(num(-1), sub(f, moving[0]), pow(c, MINUS)));
    if (factorsIn(g).length !== 1) return null;
    return invert(g, y, x, how, depth);
}
function invert(g, y, x, how, depth) {
    if (g === x) return [y];
    const again = (u, v) => roots(sub(u, v), x, how, depth + 1), n = how.integer, all = (u, vs) => { const r = vs.map((v) => again(u, v)); return r.every(Boolean) ? r.flat() : null; };
    if (g.k === 'pow') {
        const [b, p] = g.args;
        if (!has(b, x)) {   // b^u = y
            if (y === ZERO || (how.real && isReal(b) && signOf(b) === 1 && signOf(y) === -1)) return [];
            const l = log(b);
            return again(p, how.real ? mul(log(y), pow(l, MINUS)) : mul(add(log(y), mul(num(2), PI, I, n)), pow(l, MINUS)));
        }
        if (p.k === 'num' && !has(p, x)) {   // b^(m/d) = y: every root of b^m = y^d, wrong ones to be dropped
            const m = num(p.v.n < 0n ? -p.v.n : p.v.n), target = pow(p.v.n < 0n ? pow(y, MINUS) : y, num(p.v.d));
            if (target === UNDEF) return [];
            return m === ONE ? again(b, target) : all(b, solvePolynomial(sub(pow(how.t, m), target), how.t).roots.map((r) => r.root));
        }
        return null;
    }
    if (g.k !== 'fn' || g.args.length !== 1) return null;
    if (g.name === 'abs' && signOf(y) === -1) return [];
    const vs = inverses(g.name, y, n, how.real);
    return vs && all(g.args[0], vs);
}
/** f as a polynomial in some g(x): solved for that, then g(x) for x. */
function oneKernel(f, x, how, depth) {
    const seen = new Set();
    some(f, (e) => { if (e !== x && has(e, x) && (e.k === 'fn' || e.k === 'pow')) seen.add(e); return false; });
    for (const g of [...seen].sort((a, b) => a.id - b.id)) {
        const t = dummy('t'), [b, p] = powerOf(g), [c, r] = coefficient(p), pairs = [[g, t]];
        for (const h of seen) if (h.k === 'pow' && g.k === 'pow' && h.args[0] === b && h !== g) { const [c2, r2] = coefficient(h.args[1]); if (r2 === r && c2.div(c).isInt()) pairs.push([h, pow(t, num(c2.div(c)))]); }
        const h = subs(f, pairs);
        if (has(h, x)) continue;
        const ts = roots(h, t, how, depth + 1);
        if (!ts) continue;
        const out = [];
        for (const v of ts) {
            if (has(v, how.integer)) { how.complete = false; continue; }
            const xs = invert(g, v, x, how, depth + 1);
            if (xs) out.push(...xs); else how.complete = false;
        }
        return out;
    }
    return null;
}
/** a x + b + c e^(d x + g) = 0 and x log x + ... = 0, by Lambert's W. */
function lambert(f, x) {
    let e = null;
    some(f, (y) => { if (y.k === 'pow' && has(y.args[1], x) && !has(y.args[0], x)) e = e && e !== y ? UNDEF : y; return false; });
    if (e && e !== UNDEF) {
        const t = dummy('t'), l = coefficientsIn(expand(subs(f, [[e, t]])), t), d = coefficientsIn(mul(e.args[1], log(e.args[0])), x);
        if (!l || l.length !== 2 || !d || d.length !== 2) return null;
        const line = coefficientsIn(l[0], x), c = coefficientsIn(l[1], x);
        if (!line || !c) return null;
        if (line.length === 2 && c.length === 1) {   // a x + b = -c e^(d x + g)
            const [b, a] = line, inner = mul(c[0], d[1], pow(a, MINUS), exp(sub(d[0], mul(d[1], b, pow(a, MINUS)))));
            return [sub(neg(mul(b, pow(a, MINUS))), mul(fn('lambertW', simplify(inner)), pow(d[1], MINUS)))];
        }
        if (line.length === 1 && c.length === 2) {   // (a x + b) e^(d x + g) = -l
            const [b, a] = c, inner = mul(num(-1), line[0], d[1], pow(a, MINUS), exp(sub(mul(b, d[1], pow(a, MINUS)), d[0])));
            return [sub(mul(fn('lambertW', simplify(inner)), pow(d[1], MINUS)), mul(b, pow(a, MINUS)))];
        }
        return null;
    }
    const lx = log(x);   // a x log x + b = 0: x = e^W(-b/a)
    const t = dummy('t'), c = coefficientsIn(expand(subs(f, [[lx, t]])), t);
    if (!c || c.length !== 2) return null;
    const a = coefficientsIn(c[1], x), b = coefficientsIn(c[0], x);
    if (!a || !b) return null;
    if (a.length === 2 && a[0] === ZERO && b.length === 1) return [exp(fn('lambertW', normal(mul(num(-1), b[0], pow(a[1], MINUS)))))];
    if (a.length === 1 && b.length === 2) { const k = pow(a[0], MINUS), inner = mul(b[1], k, exp(neg(mul(b[0], k)))); return [mul(fn('lambertW', simplify(inner)), a[0], pow(b[1], MINUS))]; }
    return null;
}
/** One root to a side, and both raised. */
function unroot(f, x, how, depth) {
    let g = null;
    some(f, (e) => { if (!g && e.k === 'pow' && e.args[1].k === 'num' && !isInt(e.args[1]) && has(e.args[0], x)) g = e; return false; });
    if (!g) return null;
    const [b, p] = g.args, d = num(p.v.d), t = dummy('t');
    const pairs = [];
    some(f, (e) => { if (e.k === 'pow' && e.args[0] === b && e.args[1].k === 'num' && p.v.d % e.args[1].v.d === 0n) pairs.push([e, pow(t, num(e.args[1].v.mul(Q.of(p.v.d))))]); return false; });
    const h = numeratorDenominator(subs(f, pairs))[0], c = coefficientsIn(h, t);
    if (!c) return null;
    if (c.length === 2) return roots(normal(sub(pow(c[0], d), mul(pow(num(-1), d), b, pow(c[1], d)))), x, how, depth + 1);
    const l = coefficientsIn(b, x);   // several powers of the root: x by t
    if (!l || l.length !== 2) return null;
    const back = mul(sub(pow(t, d), l[0]), pow(l[1], MINUS)), ts = roots(h.at(x, back), t, how, depth + 1);
    return ts && ts.map((v) => normal(back.at(t, v)));
}
/** Sines and cosines of one angle by t = tan(angle / 2). */
function angles(f, x, how, depth) {
    const g = overAngles(f), us = new Set();
    some(g, (e) => { if (e.k === 'fn' && (e.name === 'sin' || e.name === 'cos') && has(e, x)) us.add(e.args[0]); return false; });
    if (us.size !== 1) return null;
    const [u] = us, t = dummy('t'), down = pow(add(ONE, pow(t, num(2))), MINUS);
    if (g !== f) { const h = factorList(g).factors.filter(([q]) => has(q, x)); if (h.length > 1) { const r = h.map(([q]) => roots(q, x, how, depth + 1)); if (r.every(Boolean)) return r.flat(); } }
    const h = subs(g, [[fn('sin', u), mul(num(2), t, down)], [fn('cos', u), mul(sub(ONE, pow(t, num(2))), down)]]);
    if (has(h, x)) return null;
    const ts = roots(h, t, how, depth + 1);
    if (!ts) return null;
    const out = ts.flatMap((v) => roots(sub(u, add(mul(num(2), fn('atan', v)), mul(num(2), PI, how.integer))), x, how, depth + 1) || []);
    const S = fn('sin', PI), C = fn('cos', PI);   // t = oo, where the angle is pi
    if (isZero(subs(g, [[fn('sin', u), S], [fn('cos', u), C]])).zero) out.push(...(roots(sub(u, add(PI, mul(num(2), PI, how.integer))), x, how, depth + 1) || []));
    return out;
}
function logs(f, x, how, depth) {
    const pos = dummy(x.name, { positive: true }), g = joinLogs(f.at(x, pos)).at(pos, x);
    return g === f ? null : roots(g, x, how, depth + 1);
}

/**
 * The solutions of an equation in x: { value: [solutions], complete, check, integer }. A solution
 * with the symbol `integer` in it is one for every whole number put there. Real ones only with
 * `domain: 'real'` or when x is assumed real. Each is put back into the equation; what
 * fails there is dropped. `complete` false: there may be others.
 */
export function solve(equation, x, { domain, radicals } = {}) {
    if (Array.isArray(equation)) return solveSystem(equation, x, { domain });
    x = ex(x);
    const f = asZero(equation), real = domain === 'real' || !!x.is.real, how = { complete: true, integer: dummy('n', { integer: true }), t: dummy('t'), real, radicals };
    if (!has(f, x)) {
        const z = isZero(f);
        return { value: [], all: z.zero === true, complete: true, check: verdict(z.zero ? z : { zero: true, sure: z.zero === false, how: 'it has no x and does not hold' }) };
    }
    const found = roots(f, x, how);
    if (!found) return { value: [], complete: false, check: { status: 'unchecked', how: 'no way to solve it was found: nsolve finds numbers' } };
    const value = [], checks = [];
    let inexact = false;
    for (const r0 of [...new Set(found)]) {
        const r = guard(() => simplify(r0));
        if (!r || r === UNDEF || some(r, (e) => e === INF) || value.includes(r)) continue;
        if (real && !isRealValue(r)) continue;
        if (x.is.positive && signOf(r) !== 1 && isConstant(r)) continue;
        const z = guard(() => isZero(f.at(x, r)));
        if (z && z.zero === false && !(z.holds > 0)) continue;
        if (!z || z.zero !== true) inexact = true;
        value.push(r);
        checks.push(z ? (z.zero === false ? { status: 'unchecked', how: `it holds for some values of the symbols, not for ${JSON.stringify(z.at)}` } : verdict(z, 'put into the equation')) : { status: 'unchecked', how: 'it could not be put into the equation' });
    }
    const usesInteger = value.some((v) => has(v, how.integer));
    return { value, complete: how.complete && !inexact, ...(usesInteger ? { integer: how.integer } : {}), check: checks.length ? weakest(checks) : { status: how.complete ? 'proved' : 'unchecked', how: 'nothing that was found holds' } };
}
function isRealValue(r) {
    if (isReal(r)) return true;
    const at = [...symbolsOf(r)].map((s, i) => [s, evaluate(sampleOf(s, i), new Map(), 120)]), z = evaluate(r, new Map(at), 120);
    return !z || !z[1].sign();
}

// ---- Systems ----

/**
 * The common solutions of polynomial equations in `vars`: { value: [Map of symbol -> value], complete,
 * check, basis }. Linear systems keep free variables as they are; others go through a Groebner basis.
 */
export function solveSystem(equations, vars, { domain } = {}) {
    vars = (Array.isArray(vars) ? vars : [vars]).map(ex);
    const fs = equations.map(asZero), rows = fs.map((f) => linearRow(f, vars));
    const put = (m) => weakest(fs.map((f) => verdict(isZero(f.at([...m])), 'put into the equations')));
    if (rows.every(Boolean)) {
        const r = new Matrix(rows.map((row) => row.slice(0, -1))).solve(rows.map((row) => row[row.length - 1]));
        if (!r.value) return { value: [], complete: true, check: r.check, conditions: r.conditions };
        const free = r.nullspace.map((v) => vars.find((_, i) => v.at(i, 0) === ONE && r.nullspace.every((w) => w === v || w.at(i, 0) === ZERO)));
        const m = new Map(vars.map((v, i) => [v, normal(add(r.value.at(i, 0), ...r.nullspace.map((w, k) => mul(free[k], w.at(i, 0)))))]));
        return { value: [m], complete: true, free, conditions: r.conditions, check: put(m) };
    }
    const others = [...new Set(fs.flatMap((f) => [...symbolsOf(f)]))].filter((s) => !vars.includes(s)), tops = fs.map((f) => numeratorDenominator(f)[0]);
    const basis = guard(() => groebner(tops, [...vars, ...others]));
    if (!basis) return { value: [], complete: false, check: { status: 'unchecked', how: 'the Groebner basis takes too much work' } };
    if (basis.value.some((g) => !vars.some((v) => has(g, v)))) return { value: [], complete: true, basis, check: { status: 'proved', how: 'the equations contradict each other: their basis has an element without unknowns' } };
    const out = [], state = { complete: true };
    const climb = (i, m) => {   // from the last variable up
        if (i < 0) { out.push(m); return; }
        const v = vars[i], ps = basis.value.map((g) => guard(() => normal(g.at([...m])))).filter((g) => g && g !== ZERO && has(g, v) && !vars.slice(0, i).some((u) => has(g, u)));
        if (!ps.length) { state.complete = false; state.free = v; climb(i - 1, new Map([...m, [v, v]])); return; }
        const p = ps.sort((a, b) => coefficientsIn(a, v).length - coefficientsIn(b, v).length)[0], { roots: rs, complete } = solvePolynomial(p, v);
        if (!complete) state.complete = false;
        for (const { root } of rs) {
            if (ps.some((g) => g !== p && isZero(g.at(v, root)).zero === false)) continue;
            if (domain === 'real' && !isRealValue(root)) continue;
            climb(i - 1, new Map([...m, [v, root]]));
        }
    };
    climb(vars.length - 1, new Map());
    const good = [], checks = [];
    for (const m of out) { const c = put(m); if (c.status === 'refuted') continue; good.push(m); checks.push(c); }
    return { value: good, complete: state.complete, basis, check: good.length ? weakest(checks) : { status: state.complete ? 'proved' : 'unchecked', how: 'no root of the basis is one of the equations' } };
}
function linearRow(f, vars) {
    const row = [];
    let rest = expand(f);
    for (const v of vars) {
        const c = coefficientsIn(rest, v);
        if (!c || c.length > 2 || (c[1] && vars.some((u) => has(c[1], u)))) return null;
        row.push(c[1] || ZERO);
        rest = c[0] || ZERO;
    }
    return [...row, neg(rest)];
}

// ---- Numbers ----

/**
 * Real roots of f between lo and hi, each shown to be there: { value: [{ lo, hi, value, text }], complete, check }.
 * By interval arithmetic: a piece where f cannot be 0 is dropped, one where f' cannot be 0 and
 * f changes sign holds exactly one root. `complete` false: some small piece could not be decided.
 */
export function nsolve(equation, x, lo, hi, { digits = 15, most = 4000 } = {}) {
    x = ex(x);
    const f = asZero(equation), d = diff(f, x), found = [], unsure = [], p = 80 + Math.ceil(digits * 3.4);
    const ball = (a, b) => { const m = a.add(b).div(Q.of(2n)), c = R.fromQ(m, p), r = R.fromQ(b.sub(a).div(Q.of(2n)), p); return R.add(c, new R.Ball(0n, (r.m < 0n ? -r.m : r.m) + r.r, r.e), p); };
    const value = (g, z) => { const v = evaluate(g, new Map([[x, [z, R.ZERO]]]), p); return v && !v[1].sign() ? v[0] : null; };
    const signAt = (q) => { const v = value(f, R.fromQ(q, p)); return v ? v.sign() : null; };
    let left = [[Q.from(lo), Q.from(hi)]], count = 0;
    const least = Q.from(hi).sub(Q.from(lo)).div(Q.of(1n << 40n));
    while (left.length) {
        const [a, b] = left.pop();
        if (++count > most) { unsure.push([a, b]); break; }
        const z = ball(a, b), v = value(f, z), s = v && v.sign();
        if (s === 1 || s === -1) continue;
        const g = value(d, z), up = g && g.sign();
        if (up === 1 || up === -1) {
            const sa = signAt(a), sb = signAt(b);
            if (sa !== null && sb !== null && sa * sb > 0) continue;
            if (sa === 0 || sb === 0 || (sa !== null && sb !== null)) { found.push(narrow(a, b, sa, sb)); continue; }
        }
        if (b.sub(a).cmp(least) < 0) { unsure.push([a, b]); continue; }
        const m = a.add(b.sub(a).mul(Q.of(499n, 997n)));   // a place no root is likely to be
        left.push([a, m], [m, b]);
    }
    function narrow(a, b, sa, sb) {
        if (sa === 0) return [a, a];
        if (sb === 0) return [b, b];
        const goal = Q.of(1n, 10n ** BigInt(digits + 1));
        for (let i = 0; i < 40 && b.sub(a).cmp(goal.mul(Q.of(1n).add(a.abs()))) > 0; i++) {   // Newton's step in intervals
            const m = R.middle(R.fromQ(a.add(b).div(Q.of(2n)), p)), fm = value(f, R.fromQ(m, p)), g = value(d, ball(a, b)), step = g && fm && R.div(fm, g, p);
            let c = a, e = b;
            if (step) { const n = R.sub(R.fromQ(m, p), step, p); if (R.low(n).cmp(c) > 0) c = R.low(n); if (R.high(n).cmp(e) < 0) e = R.high(n); }
            if (!step || e.sub(c).cmp(b.sub(a).div(Q.of(2n))) > 0) { const s = signAt(m); if (s === 0) return [m, m]; if (s === null) break; if (s === sa) c = m; else e = m; }
            a = c; b = e;
        }
        return [a, b];
    }
    const out = [];
    for (const [a, b] of found.sort((u, v) => u[0].cmp(v[0]))) {
        const m = a.add(b).div(Q.of(2n));
        if (out.length && a.cmp(out[out.length - 1].hi) <= 0) continue;   // an end two pieces share
        out.push({ lo: a, hi: b, value: m.toNumber(), text: R.decimal(m, digits) });
    }
    return { value: out, complete: !unsure.length, unsure: unsure.map(([a, b]) => [a.toNumber(), b.toNumber()]),
        check: { status: 'proved', how: unsure.length ? 'the roots given are proved; pieces in `unsure` could not be decided' : 'by interval arithmetic: these roots are there and there are no others in the interval' } };
}
/** All roots of a polynomial in x as numbers to `digits` places, with multiplicities counted: [{ re, im, text }]. */
export function polyRoots(p, x, digits = 15) {
    const out = [];
    for (const [f, k] of factorList(ex(p)).factors) {
        const c = coefficientsIn(f, ex(x));
        if (!c || c.length < 2) continue;
        let z = null;
        for (let w = 64 + 4 * digits; !z && w < 8000; w *= 2) { const v = c.map((a) => evaluate(a, new Map(), w + 32)); if (v.some((a) => !a)) return null; z = rootsOf(v, w); }
        if (!z) return null;
        for (const [re, im] of z) for (let i = 0; i < k; i++) {
            const a = R.decimal(R.middle(re), digits), b = im.isExactZero() ? '0' : R.decimal(R.middle(im), digits);
            out.push({ re: Number(a), im: Number(b), text: b === '0' ? a : `${a}${b[0] === '-' ? ' - ' : ' + '}${b.replace('-', '')}*i` });
        }
    }
    return out;
}
/**
 * Whole numbers in given bounds for which all the relations hold: { value: { x: 3n, ... } or null, check }.
 * bro.solveWithCert looks for them (its numbers are of 32 bits); what it finds is put into the relations here, exactly.
 */
export function solveIntegers(relations, bounds, options = {}) {
    const list = relations.map((r) => { r = ex(r); return r.k === 'rel' ? r : rel('=', r, ZERO); }), names = Object.keys(bounds);
    if (typeof bro === 'undefined' || !bro.solveWithCert) return { value: null, check: { status: 'unchecked', how: 'bro.solveWithCert is not here' } };
    const js = (e) => {
        switch (e.k) {
        case 'num': if (!isInt(e)) throw new TypeError('only whole numbers can stand in it'); return e.v.n < 0n ? `(${e.v.n})` : `${e.v.n}`;
        case 'sym': if (!names.includes(e.name)) throw new TypeError(`${e} has no bounds`); return e.name;
        case 'add': return `(${e.args.map(js).join(' + ')})`;
        case 'mul': return `(${e.args.map(js).join(' * ')})`;
        case 'pow': if (isInt(e.args[1]) && e.args[1].v.n > 0n && e.args[1].v.n < 20n) return `(${new Array(Number(e.args[1].v.n)).fill(js(e.args[0])).join(' * ')})`;
        default: throw new TypeError(`${e} cannot be put to bro.solve`);
        }
    };
    const whole = list.map((r) => { const d = normal(sub(r.args[0], r.args[1])), l = num(termsOf(d).reduce((m, t) => { const c = coefficient(t)[0].d; return m * c / gcd(m, c); }, 1n)); return `${js(expand(mul(l, d)))} ${{ '=': '===', '!=': '!==' }[r.name] || r.name} 0`; });
    const { status, model } = bro.solveWithCert(`(${names.join(', ')}) => ${whole.join(' && ')}`, { ...options, bounds });
    if (!model) return { value: null, status, check: { status: 'unchecked', how: `bro.solveWithCert says ${status}, which is not checked again here` } };
    const value = Object.fromEntries(names.map((n) => [n, BigInt(model[n])]));
    const env = [...new Set(list.flatMap((r) => [...symbolsOf(r)]))].map((s) => [s, num(value[s.name])]), good = list.every((r) => r.at(env) === TRUE);
    return good ? { value, check: { status: 'proved', how: 'put into every relation, exactly' } } : { value: null, check: { status: 'refuted', how: 'what was found holds in 32 bits only' } };
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// ---- Inequalities ----

/**
 * Where relations in one real variable hold (all of them, for a list): { value: [{ lo, hi, open: [bool, bool] }], check, text }.
 * Between the places where a side is zero, has a pole or an edge the truth cannot change, so one
 * number from each piece decides. `complete` false when not all such places were found.
 */
export function solveInequality(relations, x) {
    x = ex(x);
    const list = (Array.isArray(relations) ? relations : [relations]).map(ex), flat = list.flatMap(function parts(r) { return r.k === 'fn' && (r.name === 'and' || r.name === 'or' || r.name === 'not') ? r.args.flatMap(parts) : [r]; });
    const real = dummy(x.name, { real: true }), edges = [];
    let complete = true;
    const zerosOf = (e) => { if (!has(e, real)) return; const s = solve(e, real, { domain: 'real' }); if (!s.complete || s.integer) complete = false; if (!s.integer) edges.push(...s.value); };
    for (const r of flat) {
        if (r === TRUE || r === FALSE) continue;
        if (r.k !== 'rel') throw new TypeError(`${r} is no relation`);
        const d = sub(r.args[0], r.args[1]).at(x, real);
        if (some(d, (e) => e.k === 'fn' && (e.name === 'floor' || e.name === 'ceil' || e.name === 'tan') && has(e, real))) complete = false;
        let g = d;
        // Each |u| cuts the line at u = 0, and has one sign on either side.
        const inner = [];
        some(d, (e) => {
            if (e.k === 'fn' && (e.name === 'abs' || e.name === 'sign' || e.name === 'log' || e.name === 'heaviside') && has(e, real)) inner.push(e);
            if (e.k === 'pow' && has(e.args[0], real) && (!isInt(e.args[1]) || e.args[1].v.n < 0n)) zerosOf(e.args[0]);
            return false;
        });
        for (const e of inner) zerosOf(e.args[0]);
        const bends = inner.filter((e) => e.name !== 'log');
        const ways = bends.length ? Array.from({ length: Math.min(64, 1 << bends.length) }, (_, m) => bends.map((e, i) => { const s = m >> i & 1 ? 1 : -1; return [e, e.name === 'abs' ? mul(num(s), e.args[0]) : num(e.name === 'sign' ? s : s > 0 ? 1 : 0)]; })) : [[]];
        for (const way of ways) { g = way.length ? subs(d, way) : d; zerosOf(g); }
    }
    const at = [...new Set(edges)].filter(isConstant).map((e) => [e, toNumber(e)]).filter(([, v]) => Number.isFinite(v));
    if ([...new Set(edges)].some((e) => !isConstant(e))) throw new TypeError(`an inequality can hold no other symbol than ${x}`);
    at.sort((a, b) => a[1] - b[1] || (signOf(sub(a[0], b[0])) || 0));
    const points = at.filter(([e], i) => !i || signOf(sub(e, at[i - 1][0])) !== 0).map(([e]) => e);
    const true_ = (e) => list.every((r) => { const v = r.at(x, e); return v === TRUE || (v !== FALSE && holds(v, new Map(), 200) === true); });
    const between = (a, b) => (!a && !b ? ZERO : !a ? sub(num(Math.floor(toNumber(b))), ONE) : !b ? add(num(Math.ceil(toNumber(a))), ONE) : rational(a, b));
    const pieces = [];
    for (let i = 0; i <= points.length; i++) {
        const lo = points[i - 1], hi = points[i];
        if (lo && true_(lo)) pieces.push([lo, lo, false, false]);
        if (true_(between(lo, hi))) pieces.push([lo || neg(INF), hi || INF, true, true]);
    }
    const out = [];
    for (const [lo, hi, a, b] of pieces) {
        const last = out[out.length - 1];
        if (last && last.hi === lo && !(last.open[1] && a)) { last.hi = hi; last.open[1] = b; } else out.push({ lo, hi, open: [a, b] });
    }
    const text = out.map(({ lo, hi, open }) => (lo === hi ? `{${lo}}` : `${open[0] ? '(' : '['}${lo}, ${hi}${open[1] ? ')' : ']'}`)).join(' or ') || 'nowhere';
    return { value: out, complete, text, check: complete ? { status: 'proved', how: 'one number from each piece between the edges was tried, and the edges themselves' } : { status: 'unchecked', how: 'there may be edges that were not found' } };
}
/** A short fraction between two numbers. */
function rational(a, b) {
    for (let p = 64; p < 5000; p *= 2) {
        const u = R.high(evaluate(a, new Map(), p)[0]), v = R.low(evaluate(b, new Map(), p)[0]);
        if (u.cmp(v) >= 0) continue;
        for (let d = 1n; ; d *= 2n) { const n = u.mul(Q.of(d)).floor() + 1n, q = Q.of(n, d); if (q.cmp(v) < 0) return num(q); }
    }
    throw new RangeError('two edges could not be told apart');
}