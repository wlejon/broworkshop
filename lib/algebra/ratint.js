// lib/algebra/ratint.js: quotients of polynomials: partial fractions and integrals.

import { HALF, MINUS, ONE, ZERO, add, dummy, fn, isConstant, log, mul, neg, num, pow, signOf, sqrt, sub } from './core.js';
import { EF, coefficientsIn, factorList, fromCoefficients, normal, numeratorDenominator } from './normal.js';
import { deg, monic, padd, pderiv, pdivmod, pegcd, pmul, ppow, pscale, psub } from './upoly.js';

const F = EF;
/** [top, bottom] of e as coefficient lists in x, or null when it is no quotient of polynomials in x. */
export function rationalIn(e, x) {
    const [n, d] = numeratorDenominator(e), a = coefficientsIn(n, x), b = coefficientsIn(d, x);
    return a && b ? [a, b, d] : null;
}

/**
 * e = whole + the sum of a / p^k over `parts` [{ p, k, a }], p monic and irreducible over
 * the fractions (with the symbols and roots in e), as coefficient lists; null when e is no quotient.
 */
export function partialFractions(e, x) {
    const r = rationalIn(e, x);
    if (!r) return null;
    const [top, bottom, d] = r, [whole, rest] = pdivmod(F, top, bottom), parts = [];
    if (!rest.length) return { whole, parts };
    const lead = bottom[bottom.length - 1], list = factorList(d).factors.map(([f, k]) => [coefficientsIn(f, x), k]).filter(([c]) => c.length > 1).map(([c, k]) => [monic(F, c), k]);
    let a = pscale(F, rest, F.div(ONE, lead)), all = list.reduce((s, [p, k]) => pmul(F, s, ppow(F, p, k)), [ONE]);
    list.forEach(([p, k], i) => {
        const power = ppow(F, p, k);
        if (i === list.length - 1) { parts.push({ p, k, a }); return; }
        const others = pdivmod(F, all, power)[0], [, s] = pegcd(F, pdivmod(F, others, power)[1], power);
        const mine = pdivmod(F, pmul(F, a, s), power)[1];
        parts.push({ p, k, a: mine });
        a = pdivmod(F, psub(F, a, pmul(F, mine, others)), power)[0];
        all = others;
    });
    return { whole, parts: parts.filter((p) => p.a.length) };
}
/** Partial fractions, written out: every term a / p^k with a of less degree than p. */
export function apart(e, x) {
    const f = partialFractions(e, x);
    if (!f) throw new TypeError(`${e} is not a quotient of polynomials in ${x}`);
    const terms = [fromCoefficients(f.whole, x)];
    for (const { p, k, a } of f.parts) {
        const base = fromCoefficients(p, x);
        for (let r = a, j = k; r.length; j--) {
            const [q, low] = pdivmod(F, r, p);
            if (low.length) terms.push(mul(fromCoefficients(low, x), pow(base, num(-j))));
            r = q;
        }
    }
    return add(terms);
}

/** The integral of a quotient of polynomials in x: always found. Null when e is none. */
export function integrateRational(e, x) {
    const f = partialFractions(e, x);
    if (!f) return null;
    const out = [fromCoefficients([ZERO, ...f.whole.map((c, i) => F.div(c, num(i + 1)))], x)];
    for (const { p, k, a } of f.parts) {
        let top = a;
        if (k > 1) {   // Hermite: 1 = s p + t p', and t p' / p^k is a derivative but for t' / p^(k-1)
            const dp = pderiv(F, p), [, s, t] = pegcd(F, p, dp);
            for (let j = k; j > 1; j--) {
                const [q, r] = pdivmod(F, pmul(F, top, t), p), c = F.div(ONE, num(j - 1));
                out.push(mul(num(-1), c, fromCoefficients(r, x), pow(fromCoefficients(p, x), num(1 - j))));
                top = padd(F, padd(F, pmul(F, top, s), pmul(F, q, dp)), pscale(F, pderiv(F, r), c));
            }
            const [q, r] = pdivmod(F, top, p);
            if (q.length) out.push(fromCoefficients([ZERO, ...q.map((c, i) => F.div(c, num(i + 1)))], x));
            top = r;
        }
        if (top.length) out.push(logarithms(top, p, x));
    }
    return add(out);
}

/** The integral of a / p, p monic without a double root and of higher degree. */
function logarithms(a, p, x) {
    const n = deg(p), P = fromCoefficients(p, x);
    if (n === 1) return mul(a[0], log(P));
    const c = F.div(a[a.length - 1], num(n));
    if (deg(a) === n - 1 && psub(F, a, pscale(F, pderiv(F, p), c)).length === 0) return mul(c, log(P));
    if (n === 2) return quadratic(a, p, x);
    const split = splitting(p);
    if (split) {   // over roots that the coefficients do not have
        const [u, v] = split, [, s] = pegcd(F, v, u), low = pdivmod(F, pmul(F, a, s), u)[1];
        const high = pdivmod(F, psub(F, a, pmul(F, low, v)), u)[0];
        return add(low.length ? logarithms(low, u, x) : ZERO, high.length ? logarithms(high, v, x) : ZERO);
    }
    const z = dummy('z');
    return fn('rootsum', fromCoefficients(p, z), mul(fromCoefficients(a, z), pow(fromCoefficients(pderiv(F, p), z), MINUS), log(sub(x, z))), z);
}
// (a1 x + a0) / (x^2 + p1 x + p0)
function quadratic([a0, a1 = ZERO], [p0, p1], x) {
    const half = mul(HALF, a1), rest = F.sub(a0, mul(half, p1)), P = add(pow(x, num(2)), mul(p1, x), p0);
    const less = normal(sub(mul(num(4), p0), mul(p1, p1))), inner = add(mul(num(2), x), p1);
    let tail = ZERO;
    if (rest !== ZERO) {
        if (signOf(less) === -1) {
            const r = sqrt(neg(less));
            tail = mul(rest, pow(r, MINUS), sub(log(normal(mul(HALF, sub(inner, r)))), log(normal(mul(HALF, add(inner, r))))));
        } else {
            const r = sqrt(less);
            tail = mul(num(2), rest, pow(r, MINUS), fn('atan', mul(inner, pow(r, MINUS))));
        }
    }
    return add(half === ZERO ? ZERO : mul(half, log(P)), tail);
}
/** Two real factors of x^4 + b x^2 + c, or of x^3 + c; else null. */
function splitting(p) {
    if (deg(p) === 3 && p[1] === ZERO && p[2] === ZERO && isConstant(p[0])) {
        const minus = signOf(p[0]) === -1, r = pow(minus ? neg(p[0]) : p[0], F.div(ONE, num(3))), s = minus ? neg(r) : r;   // -s is the root
        return [[s, ONE], [pow(r, num(2)), neg(s), ONE]];
    }
    if (deg(p) === 4 && p[1] === ZERO && p[3] === ZERO && isConstant(p[0]) && isConstant(p[2])) {
        const b = p[2], c = p[0], d = normal(sub(mul(b, b), mul(num(4), c)));
        if (signOf(d) === 1) { const r = sqrt(d); return [[normal(mul(HALF, sub(b, r))), ZERO, ONE], [normal(mul(HALF, add(b, r))), ZERO, ONE]]; }
        if (signOf(c) === 1) {
            const r = sqrt(c), s = sqrt(normal(sub(mul(num(2), r), b)));
            return [[r, neg(s), ONE], [r, s, ONE]];
        }
    }
    return null;
}
