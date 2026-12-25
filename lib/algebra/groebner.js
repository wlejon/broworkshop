// lib/algebra/groebner.js: Groebner bases over the fractions, by Buchberger's algorithm.

import { gcd } from './num.js';
import { Poly, grevlex, lex } from './poly.js';
import { ex, num } from './core.js';
import { asPolynomials, fromPolynomial } from './normal.js';

const divides = (a, b) => a.every((x, i) => x <= b[i]);
const lcmOf = (a, b) => a.map((x, i) => Math.max(x, b[i]));
const total = (e) => e.reduce((a, b) => a + b, 0);

/** [r, m]: m p = a combination of the basis + r, no term of r a multiple of a leading term; m a whole number. */
export function remainder(p, basis) {
    let r = p, m = 1n, kept = [];
    while (!r.isZero()) {
        const t = r.t[0], b = basis.find((g) => divides(g.t[0].e, t.e));
        if (!b) { kept.push(t); r = new Poly(r.nv, r.t.slice(1), r.order); continue; }
        const g = gcd(t.c, b.t[0].c), up = b.t[0].c / g, by = t.c / g;
        if (up !== 1n) { r = r.scale(up); m *= up; kept = kept.map((k) => ({ e: k.e, c: k.c * up })); }
        r = r.minus(b.timesTerm(t.e.map((x, i) => x - b.t[0].e[i]), by));
    }
    return [new Poly(p.nv, kept, p.order), m];
}
/** f and g each times what makes their leading terms alike, one less the other. */
export function sPolynomial(f, g) {
    const l = lcmOf(f.t[0].e, g.t[0].e), d = gcd(f.t[0].c, g.t[0].c);
    return f.timesTerm(l.map((x, i) => x - f.t[0].e[i]), g.t[0].c / d).minus(g.timesTerm(l.map((x, i) => x - g.t[0].e[i]), f.t[0].c / d));
}

/** The reduced basis of some polynomials (Polys in `order`), primitive; null after `limit` pairs. */
export function basisOf(polys, limit = 4000) {
    const basis = [], pairs = [], open = new Set();
    const key = (i, j) => (i < j ? `${i},${j}` : `${j},${i}`);
    const take = (p) => {
        const j = basis.length;
        basis.push(p.primitive());
        for (let i = 0; i < j; i++) {
            const l = lcmOf(basis[i].t[0].e, p.t[0].e);
            if (total(l) === total(basis[i].t[0].e) + total(p.t[0].e)) continue;   // nothing in common: it reduces to 0
            pairs.push({ i, j, l, d: total(l) });
            open.add(key(i, j));
        }
    };
    for (const p of polys) { const [r] = remainder(p, basis); if (!r.isZero()) take(r); }
    for (let n = 0; pairs.length; n++) {
        if (n > limit) return null;
        let at = 0;
        for (let k = 1; k < pairs.length; k++) if (pairs[k].d < pairs[at].d) at = k;
        const { i, j, l } = pairs.splice(at, 1)[0];
        open.delete(key(i, j));
        if (basis.some((g, k) => k !== i && k !== j && divides(g.t[0].e, l) && !open.has(key(i, k)) && !open.has(key(j, k)))) continue;
        const [r] = remainder(sPolynomial(basis[i], basis[j]), basis);
        if (r.isZero()) continue;
        if (r.isConstant()) return [Poly.constant(r.nv, 1n)];
        take(r);
    }
    const least = basis.filter((p, i) => !basis.some((q, j) => j !== i && divides(q.t[0].e, p.t[0].e) && (j < i || !divides(p.t[0].e, q.t[0].e))));
    return least.map((p, i) => remainder(p, least.filter((_, j) => j !== i))[0].primitive()).sort((a, b) => a.order(a.t[0].e, b.t[0].e));
}
/** Whether a basis is one, and holds what it was made of. */
const isBasis = (basis, polys) => polys.every((p) => remainder(p, basis)[0].isZero())
    && basis.every((f, i) => basis.slice(0, i).every((g) => remainder(sPolynomial(f, g), basis)[0].isZero()));

/**
 * The reduced Groebner basis of polynomials (or equations, or text) in `vars`, the greatest first.
 * `order` is 'lex' (which eliminates: the last ones hold the fewest variables) or 'grevlex' (quicker).
 */
export function groebner(list, vars, { order = 'lex', limit } = {}) {
    vars = vars.map(ex);
    const flat = list.map(ex).map((e) => (e.k === 'rel' ? e.args[0].sub(e.args[1]) : e)), found = asPolynomials(flat, vars), by = order === 'lex' ? lex : grevlex;
    if (!found) throw new TypeError(`not all of these are polynomials in ${vars.join(', ')} with fractions for coefficients`);
    const polys = found.map(({ p }) => p.inOrder(by)).filter((p) => !p.isZero()), basis = basisOf(polys, limit);
    if (!basis) return null;
    return {
        value: basis.map((p) => fromPolynomial(p, vars)), polys: basis, vars, order,
        check: isBasis(basis, polys) ? { status: 'proved', how: 'what was given and every S-polynomial reduce to 0 by the basis' }
            : { status: 'refuted', how: 'something does not reduce to 0 by the basis' },
        /** What is left of e by the basis: 0 exactly when e is in the ideal. */
        reduce(e) {
            const [{ p, d }] = asPolynomials([ex(e)], vars), [r, m] = remainder(p.inOrder(by), basis);
            return fromPolynomial(r, vars).div(num(d * m));
        },
    };
}
