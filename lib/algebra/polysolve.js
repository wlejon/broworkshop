// lib/algebra/polysolve.js: the roots of polynomials in one variable.

import { Q } from './num.js';
import { countRealRoots, deg } from './upoly.js';
import { HALF, I, MINUS, ONE, ZERO, add, ex, exp, fn, isConstant, mul, neg, num, pow, signOf, sqrt, sub, PI } from './core.js';
import { coefficientsIn, factorList, normal, numeratorDenominator } from './normal.js';
import { quadraticRoots, rootsOfIrreducible, wholeCoefficients } from './algebraic.js';

const third = num(Q.of(1n, 3n));
/** The roots of a x^3 + b x^2 + c x + d by Cardano's formula (for real numbers with three real roots, by cosines). */
export function cubicRoots(a, b, c, d) {
    const shift = normal(mul(num(-1), third, b, pow(a, MINUS)));
    const p = normal(sub(mul(c, pow(a, MINUS)), mul(third, pow(b, num(2)), pow(a, num(-2)))));
    const q = normal(add(mul(num(2), pow(b, num(3)), pow(mul(num(27), pow(a, num(3))), MINUS)), neg(mul(b, c, third, pow(a, num(-2)))), mul(d, pow(a, MINUS))));
    if (p === ZERO) {
        const r = signOf(q) === 1 ? neg(pow(q, third)) : pow(neg(q), third);
        return turns.map((w) => add(shift, mul(r, w)));
    }
    const inner = normal(add(mul(num(Q.of(1n, 4n)), pow(q, num(2))), mul(num(Q.of(1n, 27n)), pow(p, num(3)))));
    if (signOf(inner) === -1) {
        const size = mul(num(2), sqrt(neg(mul(third, p)))), angle = fn('acos', normal(mul(num(3), q, pow(mul(p, size), MINUS))));
        return [0, 1, 2].map((k) => add(shift, mul(size, fn('cos', sub(mul(third, angle), mul(num(Q.of(BigInt(2 * k), 3n)), PI))))));
    }
    // The other cube root by the product of the two, which is -p/3.
    const s = sqrt(inner), half = neg(mul(HALF, q)), one = add(half, signOf(half) === -1 ? neg(s) : s);
    const u = signOf(one) === -1 ? neg(pow(neg(one), third)) : pow(one, third), v = neg(mul(p, third, pow(u, MINUS)));
    return turns.map((w, k) => add(shift, mul(u, w), mul(v, turns[(3 - k) % 3])));
}
const turns = [ONE, add(neg(HALF), mul(HALF, sqrt(num(3)), I)), sub(neg(HALF), mul(HALF, sqrt(num(3)), I))];

/** The roots of a polynomial whose factors were taken, or null when there is no formula used here. */
function rootsOfFactor(p, x, radicals) {
    const c = coefficientsIn(p, x), n = c.length - 1;
    if (n === 1) return [normal(mul(num(-1), c[0], pow(c[1], MINUS)))];
    if (n === 2) return quadraticRoots(c[2], c[1], c[0]);
    let step = 0;   // the polynomial is one in x^step
    for (let i = n; i > 0; i--) if (c[i] !== ZERO) step = gcdOf(step, i);
    const whole = wholeCoefficients(p, x);
    if (step === n && (!whole || (n < 5 && radicals !== false))) {   // x^n = r
        const r = normal(mul(num(-1), c[0], pow(c[n], MINUS))), minus = signOf(r) === -1, base = pow(minus ? neg(r) : r, num(Q.of(1n, BigInt(n))));
        return Array.from({ length: n }, (_, k) => mul(base, exp(mul(num(Q.of(BigInt(2 * k + (minus ? 1 : 0)), BigInt(n))), I, PI))));
    }
    if (step === 2 && (n === 4 || (!whole && n === 6))) {   // a quadratic or a cubic in x^2
        const y = rootsOfFactor(add(Array.from({ length: n / 2 + 1 }, (_, i) => mul(c[2 * i], pow(x, num(i))))), x, radicals);
        return y && y.flatMap((r) => { const s = nestedSqrt(r); return [neg(s), s]; });
    }
    if (whole && !(radicals === true && n === 3)) return rootsOfIrreducible(whole);
    if (n === 3) return cubicRoots(c[3], c[2], c[1], c[0]).map(normal);
    return null;
}
const gcdOf = (a, b) => (b ? gcdOf(b, a % b) : a);

/** The square root of a + b, without a root in a root where that can be: sqrt(3 + 2 sqrt(2)) = 1 + sqrt(2). */
export function nestedSqrt(e) {
    if (e.k === 'add' && e.args.length === 2 && isConstant(e)) {
        const [r, a] = e.args, d = normal(sub(pow(a, num(2)), pow(r, num(2))));
        if (a.k === 'num' && normal(pow(r, num(2))).k === 'num' && d.k === 'num' && a.v.n > 0n) {
            const s = sqrt(d);
            if (s.k === 'num') {
                const u = sqrt(mul(HALF, add(a, s))), v = sqrt(mul(HALF, sub(a, s)));
                return signOf(r) === -1 ? sub(u, v) : add(u, v);
            }
        }
    }
    return sqrt(e);
}

/**
 * Every root of a polynomial in x: { roots: [{ root, multiplicity }], complete }. Rational
 * roots and those of quadratics (and quadratics in x^2, and x^n = a) are written out; others
 * with whole coefficients are root(p, z, k). `radicals: true` writes cubics by their formula.
 * `complete` is false when a factor with symbols in it has no formula.
 */
export function solvePolynomial(p, x, { radicals } = {}) {
    p = numeratorDenominator(ex(p))[0];
    if (!coefficientsIn(p, x)) throw new TypeError(`${p} is not a polynomial in ${x}`);
    const roots = [], left = [];
    let complete = true;
    for (const [f, k] of factorList(p).factors) {
        if ((coefficientsIn(f, x) || []).length < 2) continue;
        const found = rootsOfFactor(f, x, radicals);
        if (found) for (const root of found) {
            const same = roots.find((r) => r.root === root);
            if (same) same.multiplicity += k; else roots.push({ root, multiplicity: k });
        } else { complete = false; left.push(f); }
    }
    return { roots, complete, left };
}
/** How many different real roots a polynomial with fractions for coefficients has, or null. */
export function realRootCount(p, x) {
    let n = 0;
    for (const [f] of factorList(ex(p)).factors) {
        const c = wholeCoefficients(f, x);
        if (!c) return null;
        if (deg(c) > 0) n += countRealRoots(c);
    }
    return n;
}
