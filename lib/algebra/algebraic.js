// lib/algebra/algebraic.js: algebraic numbers.
//
// root(p, z, k) is the k-th root of the irreducible polynomial p in z: real roots
// first, rising, then the others by real and then imaginary part. Whether a number
// made of whole numbers, roots, field operations and circular functions of rational
// turns is zero is decided for good: it is, once its value is known to be smaller
// than any such number that is not zero can be (the bound of Burnikel, Fleischer,
// Mehlhorn, Schirra and Schmitt).

import { Q, babs, bitLength } from './num.js';
import { Poly, factorPoly, resultant } from './poly.js';
import { countRealRoots, deg, factorZ, monic, pdivmod, pegcd, pmul, toZ } from './upoly.js';
import { FUNCTIONS, MINUS, ONE, PI, ZERO, add, coefficient, ex, fn, hooks, isConstant, mul, neg, num, pow, sqrt, sub, sym } from './core.js';
import { EF, Kernels, coefficientsIn, fromCoefficients, normal, numeratorDenominator } from './normal.js';
import { evaluate } from './numeric.js';

const Z = sym('_z');

/** The coefficients of p in x as whole numbers of a primitive polynomial, or null when they are not fractions. */
export function wholeCoefficients(p, x) {
    const c = coefficientsIn(p, x);
    return c && c.every((a) => a.k === 'num') ? toZ(c.map((a) => a.v))[1] : null;
}
const written = (c) => fromCoefficients(c.map((a) => num(a)), Z);

/** The two roots of a z^2 + b z + c, the one with the minus before the square root first. */
export function quadraticRoots(a, b, c) {
    const d = sqrt(normal(sub(mul(b, b), mul(num(4), a, c)))), half = pow(mul(num(2), a), MINUS);
    return [normal(mul(half, sub(neg(b), d))), normal(mul(half, add(neg(b), d)))];
}

FUNCTIONS.set('root', {
    canon(p, z, k) {
        const c = wholeCoefficients(p, z);
        if (!c || k.k !== 'num') return null;
        if (deg(c) === 1) return num(Q.of(-c[0], c[1]));
        if (deg(c) === 2) return quadraticRoots(num(c[2]), num(c[1]), num(c[0]))[Number(k.v.n)];
        return z === Z ? null : fn('root', written(c), Z, k);
    },
    real(p, z, k) { const c = wholeCoefficients(p, z); return !!c && k.v.n < BigInt(countRealRoots(c)); },
});
/** The k-th root of a polynomial in x that cannot be factored. */
export const rootOf = (p, x, k) => {
    const c = wholeCoefficients(ex(p), x);
    if (!c) throw new TypeError(`${p} is not a polynomial in ${x} with fractions for coefficients`);
    const f = factorZ(c);
    if (f.length !== 1 || f[0][1] !== 1) throw new RangeError(`${p} can be factored: its roots are those of its factors`);
    if (!(k >= 0 && k < deg(c))) throw new RangeError(`${p} has ${deg(c)} roots, 0 to ${deg(c) - 1}`);
    return fn('root', written(c), Z, num(k));
};
/** All roots of an irreducible polynomial with whole coefficients, as root() nodes or by the formula. */
export const rootsOfIrreducible = (c) => Array.from({ length: deg(c) }, (_, k) => fn('root', written(c), Z, num(k)));

// ---- Zero or not ----

// log2 of (u, l): u bounds every conjugate of the top, l of the bottom; `degrees` gathers one degree for each root.
function measure(e, degrees, memo) {
    const known = memo.get(e);
    if (known) return known;
    const bits = (n) => (n === 0n ? 0 : bitLength(n));
    let r = null;
    const root = ([u, l], k, key) => {
        degrees.set(key, Math.max(degrees.get(key) || 1, k));
        return u >= l ? [(u + (k - 1) * l) / k, l] : [u, ((k - 1) * u + l) / k];
    };
    switch (e.k) {
    case 'num': r = [bits(babs(e.v.n)), bits(e.v.d)]; break;
    case 'add': case 'mul':
        for (const a of e.args) {
            const m = measure(a, degrees, memo);
            if (!m) return null;
            r = !r ? m : e.k === 'mul' ? [r[0] + m[0], r[1] + m[1]] : [Math.max(r[0] + m[1], r[1] + m[0]) + 1, r[1] + m[1]];
        }
        break;
    case 'pow': {
        const [b, x] = e.args;
        if (x.k !== 'num') return null;
        let m = measure(b, degrees, memo);
        if (!m) return null;
        const n = Number(x.v.n), k = Number(x.v.d);
        if (n < 0) m = [m[1], m[0]];
        m = [m[0] * Math.abs(n), m[1] * Math.abs(n)];
        r = k === 1 ? m : root(m, k, `${b.id}/${k}/${n}`);
        break;
    }
    case 'fn':
        if (e.name === 'root') {
            const c = wholeCoefficients(e.args[0], e.args[1]), most = c.reduce((m, a) => (babs(a) > m ? babs(a) : m), 0n);
            degrees.set(`root ${e.id}`, deg(c));
            r = [bitLength(most) + 1, bitLength(c[c.length - 1])];
        } else if (e.name === 'sin' || e.name === 'cos') {
            const [c, rest] = coefficient(e.args[0]);
            if (rest !== PI) return null;
            degrees.set('turns', (degrees.get('turns') || 1) * 2 * Number(c.d));
            r = [1, 1];
        }
        break;
    default: return null;
    }
    memo.set(e, r);
    return r;
}
/** True or false when e is an algebraic number and that could be settled, else null. */
export function isAlgebraicZero(e) {
    if (!isConstant(e)) return null;
    const degrees = new Map(), m = measure(e, degrees, new Map());
    if (!m) return null;
    let d = 1;
    for (const k of degrees.values()) d *= k;
    const bits = Math.ceil((d - 1) * m[0] + m[1]) + 2;
    for (let p = 64; ; p *= 4) {
        const last = p > bits, z = evaluate(e, new Map(), last ? bits + 64 + Math.ceil(m[0]) : p);
        if (!z) return null;
        if (z[0].sign() || z[1].sign()) return false;
        if (last) return z[0].sizeExponent() < -bits && z[1].sizeExponent() < -bits ? true : null;
        if (bits > 300000 && p > 4000) return null;
    }
}
hooks.isAlgebraicZero = isAlgebraicZero;

/** The polynomial of least degree over the fractions that e is a root of, in x; null when e is not algebraic or it takes too much. */
export function minimalPolynomial(e, x) {
    e = normal(ex(e));
    if (e.k === 'fn' && e.name === 'root') return e.args[0].at(e.args[1], x);
    const ks = new Kernels([e, x]), r = ks.reduce(ks.toRat(e)), at = ks.variable(x, ONE).i;
    if (ks.entries.some((f) => !f.bound && f.i !== at)) return null;
    let p = r.d.times(Poly.variable(ks.nv, at)).minus(r.n);
    // A root under a root comes back when the outer one goes, so until none is left.
    for (let next; (next = ks.known().find(({ i }) => p.degree(i) > 0));) {
        const { i, m, tail } = next;
        p = resultant(p, Poly.variable(ks.nv, i, m).times(tail.d).minus(tail.n), i).primitive();
        if (p.degree(at) > 60) return null;
    }
    for (const [f] of factorPoly(p).factors) {
        const c = f.univariate(at), q = fromCoefficients(c.map((a) => num(a)), x);
        if (isAlgebraicZero(q.at(x, e))) return q;
    }
    return null;
}

// ---- Sums over the roots of a polynomial ----

/** The sum of s over the roots z of p, when s is a quotient of polynomials in z: exact, without the roots. Else null. */
export function sumOverRoots(p, s, z) {
    const c = coefficientsIn(p, z);
    if (!c || c.length < 2) return null;
    const [top, bottom] = numeratorDenominator(s), a = coefficientsIn(top, z), b = coefficientsIn(bottom, z);
    if (!a || !b) return null;
    const f = monic(EF, c), n = deg(f);
    let g = pdivmod(EF, a, f)[1];
    if (deg(b) > 0) {
        const [common, inverse] = pegcd(EF, pdivmod(EF, b, f)[1], f);
        if (deg(common) !== 0) return null;
        g = pdivmod(EF, pmul(EF, g, inverse), f)[1];
    } else g = g.map((x) => EF.div(x, b[0]));
    const powers = [num(n)];   // of the roots, summed: Newton's identities
    for (let k = 1; k < n; k++) {
        let t = EF.mul(num(k), f[n - k]);
        for (let i = 1; i < k; i++) t = EF.add(t, EF.mul(f[n - i], powers[k - i]));
        powers[k] = EF.neg(t);
    }
    return g.reduce((t, x, i) => EF.add(t, EF.mul(x, powers[i])), ZERO);
}
