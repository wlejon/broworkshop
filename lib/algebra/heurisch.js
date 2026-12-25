// lib/algebra/heurisch.js: integrals by the parallel Risch method.
//
// The integrand is a quotient of polynomials in its kernels (x, exponentials,
// logarithms, sines and cosines, roots). An integral is looked for as a quotient whose
// denominator is known from the integrand's, plus multiples of logarithms of the
// factors of that denominator and of special functions that could occur; its
// derivative being the integrand is a linear system for the coefficients.

import { HALF, MINUS, ONE, PI, TWO, ZERO, add, coefficient, exp, fn, has, log, mul, neg, num, pow, signOf, sin, some, cos, sqrt, sub, E } from './core.js';
import { EF, Kernels, coefficientsIn, normal } from './normal.js';
import { Poly, factorPoly, polyGcd } from './poly.js';
import { QF } from './upoly.js';
import { Q } from './num.js';
import { diff } from './functions.js';
import { solveOver } from './matrix.js';

const linear = (u, x) => { const c = coefficientsIn(u, x); return c && c.length === 2 ? c : null; };
const quadratic = (u, x) => { const c = coefficientsIn(u, x); return c && c.length === 3 ? c : null; };

/** Special functions that the integral may need, as [what, its derivative]. */
function hints(f, nodes, factors, x) {
    const out = [], poles = [x, ...factors].map((p) => linear(p, x)).filter(Boolean).map((c) => EF.div(neg(c[0]), c[1]));
    const roots = [...new Set(poles)], put = (what, d) => out.push([what, d]);
    const isExp = (g) => g.k === 'pow' && g.args[0] === E, powers = nodes.filter(isExp).flatMap((g) => [1, -1, 2, -2].map((m) => pow(g, num(m))));
    some(f, (g) => { if (isExp(g) && has(g, x)) powers.push(g); return false; });
    for (const g of [...new Set(powers), ...nodes.filter((n) => !isExp(n))]) {
        if (isExp(g)) {
            const u = g.args[1], q = quadratic(u, x), l = linear(u, x);
            if (q) {   // a x^2 + b x + c = a (x + h)^2 + rest
                const [c, b, a] = q, h = mul(b, pow(mul(TWO, a), MINUS)), rest = sub(c, mul(a, h, h)), down = signOf(a) === -1 || (signOf(a) === null && coefficient(a)[0].n < 0n);
                const r = sqrt(down ? neg(a) : a);
                put(mul(HALF, sqrt(PI), pow(r, MINUS), exp(rest), fn(down ? 'erf' : 'erfi', normal(mul(r, add(x, h))))), g);
            }
            if (l) for (const r of roots) put(mul(exp(add(l[0], mul(l[1], r))), fn('Ei', mul(l[1], sub(x, r)))), mul(g, pow(sub(x, r), MINUS)));
        }
        if (g.k === 'fn' && (g.name === 'sin' || g.name === 'cos')) {
            const l = linear(g.args[0], x);
            if (l) for (const r of roots) {
                const phase = normal(add(l[0], mul(l[1], r))), u = mul(l[1], sub(x, r)), S = fn('Si', u), C = fn('Ci', u);
                put(g.name === 'sin' ? add(mul(cos(phase), S), mul(sin(phase), C)) : sub(mul(cos(phase), C), mul(sin(phase), S)), mul(g, pow(sub(x, r), MINUS)));
            }
        }
        if (g.k === 'fn' && g.name === 'log') {
            const u = g.args[0], l = linear(u, x);
            for (let n = 0; n < 4; n++) put(fn('Ei', mul(num(n + 1), g)), mul(pow(u, num(n)), diff(u, x), pow(g, MINUS)));
            if (l) for (const r of roots) {
                const c = normal(add(mul(l[1], r), l[0]));
                if (signOf(c) === -1) {   // so that it is real where the logarithm is
                    const v = mul(u, pow(c, MINUS));
                    put(add(mul(g, log(sub(ONE, v))), fn('Li2', v)), mul(g, pow(sub(x, r), MINUS)));
                } else if (c !== ZERO) put(sub(mul(log(c), log(sub(x, r))), fn('Li2', mul(num(-1), l[1], sub(x, r), pow(c, MINUS)))), mul(g, pow(sub(x, r), MINUS)));
            }
        }
        if (g.k === 'pow' && g.args[1] === HALF) {
            const q = quadratic(g.args[0], x);
            if (!q) continue;
            const [c, b, a] = q, inner = add(mul(TWO, a, x), b);
            if (signOf(a) === -1) put(mul(num(-1), pow(neg(a), num(Q.of(-1n, 2n))), fn('asin', normal(mul(inner, pow(sub(mul(b, b), mul(num(4), a, c)), num(Q.of(-1n, 2n))))))), pow(g, MINUS));
            else put(mul(pow(a, num(Q.of(-1n, 2n))), log(add(inner, mul(TWO, sqrt(a), g)))), pow(g, MINUS));
        }
    }
    return out;
}

/** An integral of f by x, or null when none was found of the shape looked for. */
export function heurisch(f, x, { most = 100 } = {}) {
    f = normal(f);
    let ks = null, count = -1;
    for (let list = [f, x], round = 0; ; round++) {   // closed under differentiation
        ks = new Kernels(list);
        if (ks.nv === count) break;
        if (ks.nv > 9 || round > 6) return null;
        count = ks.nv;
        const more = ks.nodes.filter((g) => g !== x && has(g, x));
        try { list = [f, x, ...ks.nodes, ...more.map((g) => normal(diff(g, x)))]; } catch (error) { if (error instanceof RangeError) return null; throw error; }
    }
    if (ks.nodes.some((g) => has(g, x) && g.k === 'fn' && (g.name === 'abs' || g.name === 'integral' || g.name === 'sign'))) return null;
    const nv = ks.nv, moving = ks.nodes.map((g) => has(g, x)), at = moving.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
    const over = (e) => ks.reduce(ks.toRat(normal(e)));
    const d = ks.nodes.map((g, i) => (moving[i] ? over(diff(g, x)) : null));
    let q = Poly.constant(nv, 1n);   // the derivatives' common denominator
    for (const i of at) q = q.times(d[i].d.dividedBy(polyGcd(q, d[i].d)));
    const dq = d.map((r) => (r ? r.n.times(q.dividedBy(r.d)) : null));
    const D = (p) => at.reduce((s, i) => { const t = p.derivative(i); return t.isZero() ? s : s.plus(t.times(dq[i])); }, Poly.constant(nv, 0n));   // q p'
    const r = over(f), movingIn = (p) => p.variables().some((i) => moving[i]);
    // What may stand below: p^(k-1) for a factor p^k, and p^k when p divides its own derivative.
    let below = Poly.constant(nv, 1n);
    const factors = [];
    for (const [p, k] of factorPoly(r.d).factors) {
        if (!movingIn(p)) continue;
        const special = D(p).dividedBy(p) !== null;
        if (!special) factors.push(p);
        below = below.times(p.power(special ? k : k - 1));
    }
    for (const [p] of factorPoly(q).factors) if (movingIn(p) && !factors.some((g) => g.equals(p)) && p.t.length > 1) factors.push(p);
    const degreeOf = (p) => p.t.reduce((m, t) => Math.max(m, at.reduce((s, i) => s + t.e[i], 0)), 0);
    const bound = 1 + Math.max(degreeOf(r.n), degreeOf(r.d)) + Math.min(2, degreeOf(q)), cap = ks.entries.map(() => bound);
    for (const { i, m } of ks.known()) cap[i] = m - 1;
    const monomials = [], walk = (j, e, left) => {
        if (monomials.length > most) return;
        if (j === at.length) { monomials.push(e); return; }
        for (let k = 0; k <= Math.min(left, cap[at[j]]); k++) { const u = e.slice(); u[at[j]] = k; walk(j + 1, u, left - k); }
    };
    let size = bound;
    do { monomials.length = 0; walk(0, new Array(nv).fill(0), size); } while (monomials.length > most && --size > 0);
    // Each candidate with its derivative over the kernels.
    const names = factors.map((p) => ks.toExpr(p)), db = D(below), candidates = [];
    const inBelow = ks.toExpr(below);
    for (const e of monomials) {
        if (e.every((k) => !k) && below.isOne()) continue;
        const m = new Poly(nv, [{ e, c: 1n }]);
        candidates.push({ what: () => mul(ks.toExpr(m), pow(inBelow, MINUS)), d: { n: D(m).times(below).minus(m.times(db)), d: q.times(below).times(below) } });
    }
    factors.forEach((p, i) => candidates.push({ what: () => log(names[i]), d: { n: D(p), d: q.times(p) } }));
    for (const [what, by] of hints(f, ks.nodes.filter((g) => has(g, x)), names, x)) {
        if (!new Kernels([normal(by)]).nodes.every((g) => ks.nodes.includes(g))) continue;
        candidates.push({ what: () => what, d: over(by) });
    }
    if (!candidates.length) return null;
    const reduced = [...candidates.map((c) => c.d), r].map(({ n, d: b }) => { const u = ks.reducePoly(n), v = ks.reducePoly(b); return { n: u.n.times(v.d), d: u.d.times(v.n) }; });
    let common = Poly.constant(nv, 1n);
    for (const c of reduced) common = common.times(c.d.dividedBy(polyGcd(common, c.d)));
    let columns = reduced.map((c) => ks.reducePoly(c.n.times(common.dividedBy(c.d))));
    let again = Poly.constant(nv, 1n);
    for (const c of columns) again = again.times(c.d.dividedBy(polyGcd(again, c.d)));
    if (!again.isOne()) columns = columns.map((c) => ({ n: c.n.times(again.dividedBy(c.d)) }));
    // One equation for each monomial of the kernels that x moves.
    const rows = new Map(), n = candidates.length, still = ks.nodes.some((_, i) => !moving[i]);
    columns.forEach(({ n: p }, j) => {
        for (const t of p.t) {
            const key = at.map((i) => t.e[i]).join();
            if (!rows.has(key)) rows.set(key, Array.from({ length: n + 1 }, () => []));
            rows.get(key)[j].push({ e: t.e.map((k, i) => (moving[i] ? 0 : k)), c: t.c });
        }
    });
    const F = still ? EF : QF, value = still ? (ts) => ks.toExpr(new Poly(nv, ts)) : (ts) => ts.reduce((s, t) => s.add(Q.of(t.c)), Q.of(0n));
    if (still && rows.size * n > 6000) return null;
    const system = [...rows.values()].map((row) => row.map(value));
    const c = solveOver(F, system.map((row) => row.slice(0, n)), system.map((row) => row[n]));
    if (!c) return null;
    return add(c.map((a, j) => (F.isZero(a) ? ZERO : mul(still ? a : num(a), candidates[j].what()))));
}
