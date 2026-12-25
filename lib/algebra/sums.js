// lib/algebra/sums.js: sums and products in closed form.

import { Q, factorial } from './num.js';
import {
    INF, MINUS, ONE, TWO, UNDEF, ZERO, add, dummy, ex, exp, factorsIn, fn, has, isInt, isNegInf, log, mul, neg, num, pow, powerOf, signOf, some, sub, symbolsOf,
} from './core.js';
import { EF, coefficientsIn, expand, factorList, fromCoefficients, normal, numeratorDenominator, splitFree } from './normal.js';
import { deg, monic, padd, pdivmod, peval, pgcd, pmul, pscale } from './upoly.js';
import { isZero, sampleOf, simplify, verdict } from './simplify.js';
import { solveOver } from './matrix.js';
import { partialFractions } from './ratint.js';
import { evaluate, toNumber, valueOf } from './numeric.js';
import { limit } from './limits.js';

const F = EF;

/** f(k + 1) / f(k) as a quotient of polynomials in k (over what is free of k), or null: powers, factorials and binomials. */
export function termRatio(f, k) {
    const next = add(k, ONE), out = [];
    const linear = (u) => { const c = coefficientsIn(u, k); return c && c.length === 2 && isInt(c[1]) && c[1].v.abs().toNumber() <= 12 ? Number(c[1].v.n) : null; };
    const gammaStep = (u) => {   // gamma(u(k + 1)) / gamma(u(k))
        const m = has(u, k) ? linear(u) : 0;
        if (m === null) return null;
        return m >= 0 ? mul(Array.from({ length: m }, (_, i) => add(u, num(i)))) : pow(mul(Array.from({ length: -m }, (_, i) => sub(u, num(i + 1)))), MINUS);
    };
    for (const g of factorsIn(f)) {
        if (!has(g, k)) continue;
        const [b, p] = powerOf(g);
        if (b.k === 'fn' && !has(p, k) && isInt(p) && (b.name === 'gamma' || b.name === 'binomial')) {
            const [n, m] = b.args, r = b.name === 'gamma' ? [gammaStep(n)] : [gammaStep(add(n, ONE)), gammaStep(add(m, ONE)), gammaStep(add(sub(n, m), ONE))];
            if (r.some((x) => !x)) return null;
            out.push(pow(r[0], p), ...r.slice(1).map((x) => pow(x, neg(p))));
        } else if (has(p, k)) {
            if (has(b, k) || (coefficientsIn(p, k) || []).length !== 2) return null;
            out.push(pow(b, expand(sub(p.at(k, next), p))));
        } else if (isInt(p)) out.push(pow(b.at(k, next), p), pow(b, neg(p)));
        else return null;
    }
    const r = numeratorDenominator(mul(out)), a = coefficientsIn(r[0], k), b = coefficientsIn(r[1], k);
    return a && b ? [a, b] : null;
}
const at = (p, k, h) => coefficientsIn(fromCoefficients(p, k).at(k, add(k, num(h))), k) || [];

/** T with T(k + 1) - T(k) = f, by Gosper's algorithm; null proves there is none that is hypergeometric over f. */
export function antidifference(f, k) {
    if (!has(f, k)) return mul(f, k);
    const ratio = termRatio(f, k);
    if (!ratio) return null;
    let [q, r] = ratio, p = [ONE];
    const lead = F.div(q[q.length - 1], r[r.length - 1]);
    q = monic(F, q); r = monic(F, r);
    // q(k) and r(k + h) may have nothing in common for whole h >= 0.
    for (const h of shiftsOf(q, r, k)) {
        const g = pgcd(F, q, at(r, k, h));
        if (deg(g) < 1) continue;
        q = pdivmod(F, q, g)[0];
        r = pdivmod(F, r, at(g, k, -h))[0];
        for (let i = 1; i <= h; i++) p = pmul(F, p, at(g, k, -i));
    }
    q = pscale(F, q, lead);
    // p(k) = q(k) s(k + 1) - r(k - 1) s(k)
    const R = at(r, k, -1), plus = padd(F, q, R), minus = padd(F, q, pscale(F, R, MINUS));
    let n;
    if (deg(minus) >= deg(plus)) n = deg(p) - deg(minus);
    else {
        const d = deg(plus), u = plus[d], v = minus[d - 1] || ZERO, c = F.div(F.mul(num(-2), v), u);
        n = Math.max(deg(p) - d + 1, isInt(c) && c.v.n >= 0n ? Number(c.v.n) : -1);
    }
    if (n < 0 || n > 60) return null;
    const columns = Array.from({ length: n + 1 }, (_, i) => {
        const e = new Array(i + 1).fill(ZERO); e[i] = ONE;
        return padd(F, pmul(F, q, at(e, k, 1)), pscale(F, pmul(F, R, e), MINUS));
    });
    const rows = Array.from({ length: Math.max(p.length, ...columns.map((c) => c.length)) }, (_, i) => columns.map((c) => c[i] || ZERO));
    const s = solveOver(F, rows, rows.map((_, i) => p[i] || ZERO));
    if (!s) return null;
    return mul(normal(mul(fromCoefficients(R, k), fromCoefficients(s, k), pow(fromCoefficients(p, k), MINUS))), f);
}
/** The whole h >= 0 for which q(k) and r(k + h) have a root in common. */
function shiftsOf(q, r, k) {
    const out = new Set(), parts = (p) => factorList(fromCoefficients(p, k)).factors.map(([f]) => coefficientsIn(f, k)).filter((c) => c && c.length > 1).map((c) => monic(F, c));
    const b = parts(r);
    for (const x of parts(q)) for (const y of b) {
        if (x.length !== y.length) continue;
        const n = deg(x), h = F.div(F.sub(x[n - 1], y[n - 1]), num(n));   // x(k) = y(k + h)
        if (isInt(h) && h.v.n >= 0n && h.v.n < 2000n && fromCoefficients(at(y, k, Number(h.v.n)), k) === fromCoefficients(x, k)) out.add(Number(h.v.n));
    }
    return [...out].sort((a, b) => a - b);
}

// ---- Endless sums ----

const zetaFrom = (s, a) => {   // the sum of 1/k^s from a on
    let t = fn('zeta', num(s));
    for (let i = 1; i < a; i++) t = sub(t, num(Q.of(1n, BigInt(i) ** BigInt(s))));
    for (let i = a; i < 1; i++) t = i === 0 ? UNDEF : add(t, num(Q.of(1n, BigInt(i) ** BigInt(s))));
    return t;
};
const parityFrom = (s, a) => {   // the sum of (-1)^k / k^s from a on
    let t = s === 1 ? neg(log(2)) : neg(mul(sub(ONE, pow(TWO, num(1 - s))), fn('zeta', num(s))));
    for (let i = 1; i < a; i++) t = sub(t, num(Q.of(i % 2 ? -1n : 1n, BigInt(i) ** BigInt(s))));
    for (let i = a; i < 1; i++) t = i === 0 ? UNDEF : add(t, num(Q.of(i % 2 ? -1n : 1n, BigInt(i) ** BigInt(s))));
    return t;
};
/** A quotient of polynomials times 1, (-1)^k or r^k, from a on. */
function rationalTail(f, k, a) {
    let r = ONE, g = f;
    for (const x of factorsIn(f)) if (x.k === 'pow' && !has(x.args[0], k) && has(x.args[1], k)) {
        const step = expand(sub(x.args[1].at(k, add(k, ONE)), x.args[1]));
        if (has(step, k)) return null;
        r = mul(r, pow(x.args[0], step));
        g = mul(g, pow(x, MINUS), x.at(k, ZERO));
    }
    const parts = partialFractions(g, k);
    if (!parts || !isInt(a)) return null;
    if (parts.whole.length && r === ONE) return null;
    const terms = [];
    if (parts.whole.length) {
        const p = mul(fromCoefficients(parts.whole, k), pow(r, k)), T = antidifference(p, k);
        if (!T) return null;
        terms.push(neg(T.at(k, a)));   // T(oo) = 0 where |r| < 1
    }
    let harmonic = ZERO;
    for (const { p, k: m, a: top } of parts.parts) {
        if (deg(p) !== 1) return null;
        for (let t = top, j = m; t.length; j--) {
            const [q, low] = pdivmod(F, t, p), c = low[0] || ZERO, shift = p[0];
            t = q;
            if (c === ZERO) continue;
            if (r === ONE && j === 1) { harmonic = add(harmonic, c); terms.push(mul(MINUS, c, fn('digamma', add(a, shift)))); continue; }
            if (!isInt(shift)) return null;
            const s = Number(shift.v.n), from = Number(a.v.n) + s;   // the sum of r^(i - s) / i^j from i = a + s
            if (r === ONE) terms.push(mul(c, zetaFrom(j, from)));
            else if (r === MINUS) terms.push(mul(c, num(s % 2 ? -1 : 1), parityFrom(j, from)));
            else if (j <= 2 && from >= 1) {
                let e = j === 1 ? neg(log(sub(ONE, r))) : fn('Li2', r);
                for (let i = 1; i < from; i++) e = sub(e, mul(pow(r, num(i)), num(Q.of(1n, BigInt(i) ** BigInt(j)))));
                terms.push(mul(c, pow(r, num(-s)), e));
            } else return null;
        }
    }
    return normal(harmonic) === ZERO ? add(terms) : null;
}
/** p(k) r^k / (k + s)! or r^k / (2k + s)!, from 0 on: by e^r, cosh and sinh. */
function exponentialTail(f, k, a) {
    if (a !== ZERO && !isInt(a)) return null;
    let below = null, r = ONE;
    const rest = [];
    for (const x of factorsIn(f)) {
        const [b, p] = powerOf(x);
        if (b.k === 'fn' && b.name === 'gamma' && p === MINUS && has(b, k)) { if (below) return null; below = b.args[0]; } else if (!has(b, k) && has(p, k)) {
            const step = expand(sub(p.at(k, add(k, ONE)), p));
            if (has(step, k)) return null;
            r = mul(r, pow(b, step)); rest.push(x.at(k, ZERO));
        } else rest.push(x);
    }
    const u = below && coefficientsIn(below, k), p = coefficientsIn(mul(rest), k);
    if (!u || u.length !== 2 || !p || !isInt(u[0]) || !isInt(u[1])) return null;
    const m = Number(u[1].v.n), s = Number(u[0].v.n) - 1, first = Number(a.v.n);
    let sum;
    if (m === 1) {   // j = k + s: r^-s times the sum of p(j - s) r^j / j!, p in falling factorials
        let q = at(p, k, -s), t = ZERO;
        for (let i = 0; q.length; i++) { const [next, low] = pdivmod(F, q, [num(-i), ONE]); if (low.length) t = add(t, mul(low[0], pow(r, num(i)))); q = next; }
        sum = mul(pow(r, num(-s)), exp(r), t);
        for (let j = 0; j < s; j++) sum = sub(sum, mul(peval(F, p, num(j - s)), pow(r, num(j - s)), num(Q.of(1n, factorial(j)))));
    } else if (m === 2 && deg(p) === 0 && (s === 0 || s === 1)) {
        const w = signOf(r) === -1 ? pow(neg(r), num(Q.of(1n, 2n))) : pow(r, num(Q.of(1n, 2n))), circular = signOf(r) === -1;
        sum = mul(p[0], s ? pow(w, MINUS) : ONE, fn(s ? (circular ? 'sin' : 'sinh') : circular ? 'cos' : 'cosh', w));
    } else return null;
    for (let j = Math.max(0, -s); j < first; j++) sum = sub(sum, f.at(k, num(j)));
    return first < Math.max(0, -s) ? null : sum;
}

/** The sum in doubles, sped up by Levin's transformation: { value, error }. */
export function sumNumber(f, k, a, env = new Map()) {
    const s = [], t = [];
    let sum = 0;
    for (let i = 0; i < 60; i++) {
        const v = toNumber(f, new Map([...env, [k, valueOf(a + i)]]));
        if (!Number.isFinite(v)) return { value: NaN, error: Infinity };
        sum += v;
        if (v !== 0) { s.push(sum); t.push(v); }
        if (v === 0 && i > 30) return { value: sum, error: 0 };
    }
    let best = { value: sum, error: Math.abs(t[t.length - 1] || 0) * 60 }, last = null;
    if (Math.abs(t[t.length - 1]) < 1e-17 * Math.abs(sum)) return { value: sum, error: 1e-15 * Math.abs(sum) };
    for (let n = 4; n < 26; n++) {
        let top = 0, bottom = 0, c = 1;
        for (let j = 0; j <= n; j++) {
            const w = c * ((j + 1) / (n + 1)) ** (n - 1) / ((j + 1) * t[j]) * (j % 2 ? -1 : 1);
            top += w * s[j]; bottom += w;
            c = c * (n - j) / (j + 1);
        }
        const v = top / bottom;
        if (last !== null && Math.abs(v - last) < best.error) best = { value: v, error: Math.abs(v - last) };
        last = v;
    }
    return best;
}

const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError) return null; throw error; } };

/**
 * The sum of f for k from a to b (b may be oo): { value, found, check }. Finite sums by
 * Gosper's algorithm are proved by T(k + 1) - T(k) = f; endless ones are held against numbers.
 */
export function sum(f, k, a, b) {
    f = simplify(ex(f)); k = ex(k); a = ex(a); b = ex(b);
    const unfound = (how) => ({ value: fn('sum', f, k, a, b), found: false, check: { status: 'unchecked', how } });
    if (isNegInf(a)) {
        const g = f.at(k, neg(k)), up = sum(g, k, neg(b), INF);
        if (b !== INF) return up.found ? up : unfound(up.check.how);
        const l = sum(f, k, ZERO, INF), r = sum(g, k, ONE, INF);
        return l.found && r.found ? { value: simplify(add(l.value, r.value)), found: true, check: l.check.status === 'proved' ? r.check : l.check } : unfound('no closed form was found');
    }
    if (isInt(a) && isInt(b)) {
        const n = b.v.n - a.v.n;
        if (n < 0n) return { value: ZERO, found: true, check: { status: 'proved', how: 'there are no terms' } };
        if (n <= 400n) return { value: simplify(add(Array.from({ length: Number(n) + 1 }, (_, i) => f.at(k, num(a.v.n + BigInt(i)))))), found: true, check: { status: 'proved', how: 'added term by term' } };
    }
    const wide = expand(f), T = guard(() => antidifference(f, k)) || (wide.k === 'add' ? guard(() => { const p = wide.args.map((t) => antidifference(t, k)); return p.every(Boolean) ? add(p) : null; }) : null);
    const step = T ? verdict(gosperHolds(T, f, k), 'T(k + 1) - T(k) = f') : null;
    if (b !== INF) {
        if (!T) return unfound('no closed form was found: Gosper\'s algorithm says there is none of the usual kind, or it does not apply');
        const lo = T.at(k, a), hi = T.at(k, add(b, ONE));
        return lo === UNDEF || hi === UNDEF ? unfound('the terms are not all defined') : { value: simplify(sub(hi, lo)), found: true, check: step };
    }
    const options = [];
    if (T) options.push(() => { const l = limit(T, k, INF); return l.value && !some(l.value, (e) => e === INF) ? sub(l.value, T.at(k, a)) : l.value; });
    const parts = wide.k === 'add' ? wide.args : [f];
    options.push(() => rationalTail(f, k, a), () => exponentialTail(f, k, a), () => { const p = parts.map((t) => rationalTail(t, k, a) || exponentialTail(t, k, a)); return p.every(Boolean) ? add(p) : null; },
        () => { const [c, g] = splitFree(f, k), r = termRatio(g, k); return r && deg(r[0]) === 0 && deg(r[1]) === 0 ? mul(c, g.at(k, a), pow(sub(ONE, F.div(r[0][0], r[1][0])), MINUS)) : null; });
    let kept = null;
    for (const option of options) {
        const v = guard(option);
        if (!v || some(v, (e) => e === UNDEF)) continue;
        const value = simplify(v), check = held(value, f, k, a);
        if (check.status === 'sampled') return { value, found: true, check };
        if (check.status === 'unchecked' && !kept) kept = { value, found: true, check };
    }
    return kept || unfound('no closed form was found');
}
function gosperHolds(T, f, k) {
    // Over f(k) both sides are quotients of polynomials.
    const r = termRatio(f, k), R = r && normal(mul(T, pow(f, MINUS)));
    if (!r || some(R, (e) => e.k === 'fn' && has(e, k))) return isZero(sub(sub(T.at(k, add(k, ONE)), T), f));
    return isZero(sub(sub(mul(R.at(k, add(k, ONE)), fromCoefficients(r[0], k), pow(fromCoefficients(r[1], k), MINUS)), R), ONE));
}
/** An endless sum against its terms added up. */
function held(value, f, k, a) {
    if (!isInt(a)) return { status: 'unchecked', how: 'it starts at no number' };
    if (value === INF || isNegInf(value)) return { status: 'unchecked', how: 'the terms were not shown to add up to more than any number' };
    const syms = [...new Set([...symbolsOf(f), ...symbolsOf(value)])].filter((s) => s !== k);
    let good = 0;
    for (const c of syms.length ? [0.31, 0.57, 0.13] : [0]) {   // inside the circle where powers add up
        const env = new Map(syms.map((s, i) => [s, s.is.integer ? sampleOf(s, 0) : ex(c + 0.07 * i)])), n = sumNumber(f, k, Number(a.v.n), env);
        const z = evaluate(value, new Map([...env].map(([s, e]) => [s, evaluate(e)])), 100);
        if (!z || !(n.error < 1e-5 * (1 + Math.abs(n.value)))) continue;
        if (Math.abs(z[0].toNumber() - n.value) > 1e-7 * (1 + Math.abs(n.value)) + 30 * n.error) return { status: 'refuted', how: `the terms add up to ${n.value}` };
        good++;
    }
    return good ? { status: 'sampled', how: syms.length ? 'the terms, added up, come to the value where they do add up (small values of the symbols)' : 'the terms, added up, come to the value' } : { status: 'unchecked', how: 'adding the terms did not settle' };
}

/** The product of f for k from a to b: { value, found, check }, for quotients of linear factors and powers in k. */
export function product(f, k, a, b) {
    f = ex(f); k = ex(k); a = ex(a); b = ex(b);
    const unfound = { value: fn('product', f, k, a, b), found: false, check: { status: 'unchecked', how: 'no closed form was found' } };
    if (isInt(a) && isInt(b) && b.v.n - a.v.n <= 400n) {
        const n = Number(b.v.n - a.v.n);
        return { value: simplify(mul(Array.from({ length: Math.max(0, n + 1) }, (_, i) => f.at(k, num(a.v.n + BigInt(i)))))), found: true, check: { status: 'proved', how: 'multiplied term by term' } };
    }
    const top = b === INF ? dummy('n', { integer: true, positive: true }) : b, count = add(sub(top, a), ONE), out = [];
    for (const g of factorsIn(f)) {
        const [u, p] = powerOf(g);
        if (!has(g, k)) { out.push(pow(g, count)); continue; }
        if (!has(u, k)) { const s = sum(p, k, a, top); if (!s.found) return unfound; out.push(pow(u, s.value)); continue; }
        if (!isInt(p)) return unfound;
        const { c, factors } = factorList(u);
        out.push(pow(c, mul(p, count)));
        for (const [q, m] of factors) {
            const l = coefficientsIn(q, k);
            if (!l) return unfound;
            if (l.length === 1) { out.push(pow(l[0], mul(num(m), p, count))); continue; }
            if (l.length !== 2) return unfound;
            const s = normal(mul(l[0], pow(l[1], MINUS)));
            out.push(pow(l[1], mul(num(m), p, count)), pow(mul(fn('gamma', add(top, s, ONE)), pow(fn('gamma', add(a, s)), MINUS)), mul(num(m), p)));
        }
    }
    let value = mul(out);
    if (b === INF) { const l = guard(() => limit(value, top, INF)); if (!l || !l.value) return unfound; value = l.value; }
    value = simplify(value);
    if (some(value, (e) => e === UNDEF)) return unfound;
    return { value, found: true, check: productHeld(value, f, k, a, b) };
}
function productHeld(value, f, k, a, b) {
    const syms = [...new Set([...symbolsOf(value), ...symbolsOf(f)])].filter((s) => s !== k);
    if (b === INF) {
        const n = sumNumber(log(f), k, isInt(a) ? Number(a.v.n) : 1), v = toNumber(value);
        return isInt(a) && !syms.length && Math.abs(Math.log(v) - n.value) < 1e-6 + 30 * n.error ? { status: 'sampled', how: 'the logarithms, added up, come to that of the value' } : { status: 'unchecked', how: 'it was not compared with numbers' };
    }
    if (!isInt(a) || b.k !== 'sym') return { status: 'unchecked', how: 'it was not compared with numbers' };
    for (const n of [1, 2, 5]) {
        const end = Number(a.v.n) + n, direct = mul(Array.from({ length: n + 1 }, (_, i) => f.at(k, num(Number(a.v.n) + i)))).at(b, num(end));
        if (isZero(sub(value.at(b, num(end)), direct)).zero !== true) return { status: 'refuted', how: `it fails at ${b} = ${end}` };
    }
    return { status: 'sampled', how: `it is the product written out for three values of ${b}` };
}
