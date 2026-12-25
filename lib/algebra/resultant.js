// lib/algebra/resultant.js: resultants and discriminants of expressions.

import { MINUS, ex, mul, num, pow } from './core.js';
import { Kernels, coefficientsIn, normal } from './normal.js';
import { resultant } from './poly.js';
import { diff } from './functions.js';

/** The resultant of polynomials f and g by x, free of x: 0 exactly where they share a root. */
export function resultantOf(f, g, x) {
    f = normal(ex(f)); g = normal(ex(g)); x = ex(x);
    const m = coefficientsIn(f, x), n = coefficientsIn(g, x);
    if (!m || !n) throw new TypeError(`both have to be polynomials in ${x}`);
    const ks = new Kernels([f, g, x]), a = ks.toRat(f), b = ks.toRat(g), at = ks.nodes.indexOf(x), over = (p) => ks.toExpr(p);
    const top = over(resultant(a.n, b.n, at)), down = mul(pow(over(a.d), num(Math.max(0, n.length - 1))), pow(over(b.d), num(Math.max(0, m.length - 1))));
    return normal(mul(top, pow(down, MINUS)));
}
/** The discriminant of a polynomial in x: 0 exactly where it has a double root. */
export function discriminant(f, x) {
    f = ex(f); x = ex(x);
    const c = coefficientsIn(f, x), n = c.length - 1, r = resultantOf(f, diff(f, x), x);
    return normal(mul(num((n * (n - 1) / 2) % 2 ? -1 : 1), r, pow(c[n], MINUS)));
}
