// lib/algebra/normal.js: expressions as quotients of polynomials.
//
// `normal(e)` writes e as one fraction in lowest terms over its kernels: symbols,
// functions, roots and exponentials that are not products of others in it. What is
// known between kernels is used (k^2 = 2 for the root of 2, the cyclotomic polynomial
// for a root of -1), and roots leave the denominator where that takes one or two
// steps. An expression whose normal form is 0 is zero: that is a proof.

import './functions.js';
import { Q, lcm } from './num.js';
import { Poly, factorPoly, polyGcd } from './poly.js';
import { QF, cyclotomic, deg, pegcd, toQ } from './upoly.js';
import {
    E, MINUS, ONE, ZERO, add, coefficient, compare, cos, factorsIn, has, isInt, mul, num, pow, powerOf, rebuild, rel, sin, some, sub, termsOf,
} from './core.js';

const INERT = new Set(['integral', 'sum', 'product', 'limit', 'root', 'rootsum', 'D']);
const isAtom = (e) => e.k === 'sym' || e.k === 'const' || e.k === 'fn' || e.k === 'rel';

// ---- Quotients of polynomials ----

const over1 = (n) => ({ n, d: Poly.constant(n.nv, 1n) });
function cancel(n, d) {
    if (d.isZero()) throw new RangeError('division by zero');
    if (n.isZero()) return over1(n);
    if (d.t[0].c < 0n) { n = n.negated(); d = d.negated(); }
    if (d.isOne()) return { n, d };
    const g = polyGcd(n, d);
    return g.isOne() ? { n, d } : { n: n.dividedBy(g), d: d.dividedBy(g) };
}
function ratAdd(a, b) {
    if (a.d.equals(b.d)) return a.d.isOne() ? over1(a.n.plus(b.n)) : cancel(a.n.plus(b.n), a.d);
    const g = polyGcd(a.d, b.d), x = b.d.dividedBy(g), y = a.d.dividedBy(g);
    return cancel(a.n.times(x).plus(b.n.times(y)), a.d.times(x));
}
function ratMul(a, b) {
    if (a.d.isOne() && b.d.isOne()) return over1(a.n.times(b.n));
    const x = cancel(a.n, b.d), y = cancel(b.n, a.d);
    return { n: x.n.times(y.n), d: x.d.times(y.d) };
}
const ratPow = (a, k) => (k >= 0 ? { n: a.n.power(k), d: a.d.power(k) } : cancel(a.d.power(-k), a.n.power(-k)));

// ---- Kernels ----

/** The symbols, functions, roots and exponentials of some expressions, as numbered variables, and what is known between them. */
export class Kernels {
    constructor(list) {
        this.found = new Map();
        list.forEach((e) => this.scan(e));
        this.entries = [...this.found.values()];
        for (const f of this.entries) {
            f.node = f.rest === ONE ? pow(f.b, num(Q.of(1n, f.l))) : pow(f.b, mul(num(Q.of(1n, f.l)), f.rest));
            f.bound = f.rest === ONE && f.l > 1n && !isAtom(f.b);
        }
        this.entries.sort((x, y) => (y.bound ? 1 : 0) - (x.bound ? 1 : 0) || compare(x.node, y.node));
        this.entries.forEach((f, i) => { f.i = i; });
        this.nv = this.entries.length;
        this.nodes = this.entries.map((f) => f.node);
        this.relations = null;
    }
    register(b, rest, l) {
        const key = `${b.id}:${rest.id}`, f = this.found.get(key);
        if (f) f.l = lcm(f.l, l); else this.found.set(key, { b, rest, l });
    }
    scan(e) {
        if (e.k === 'num') return;
        if (e.k === 'add' || e.k === 'mul') { e.args.forEach((a) => this.scan(a)); return; }
        if (e.k !== 'pow') { this.register(e, ONE, 1n); return; }
        const [b, x] = e.args;
        if (isInt(x)) { this.scan(b); return; }
        for (const t of termsOf(x)) {
            const [c, rest] = coefficient(t);
            this.register(b, rest, c.d);
            if (rest === ONE && !isAtom(b)) this.scan(b);
        }
    }
    variable(b, rest) { return this.found.get(`${b.id}:${rest.id}`); }

    toRat(e) {
        if (e.k === 'num') return { n: Poly.constant(this.nv, e.v.n), d: Poly.constant(this.nv, e.v.d) };
        if (e.k === 'add') return e.args.map((a) => this.toRat(a)).reduce(ratAdd);
        if (e.k === 'mul') return e.args.map((a) => this.toRat(a)).reduce(ratMul);
        if (e.k !== 'pow') { const f = this.variable(e, ONE); return over1(Poly.variable(this.nv, f.i, Number(f.l))); }
        const [b, x] = e.args;
        if (isInt(x)) return ratPow(this.toRat(b), Number(x.v.n));
        let r = over1(Poly.constant(this.nv, 1n));
        for (const t of termsOf(x)) {
            const [c, rest] = coefficient(t), f = this.variable(b, rest);
            r = ratMul(r, ratPow(over1(Poly.variable(this.nv, f.i)), Number(c.n * (f.l / c.d))));
        }
        return r;
    }
    toExpr(p) {
        return add(p.t.map((t) => mul(num(t.c), ...t.e.map((k, i) => (k ? pow(this.nodes[i], num(k)) : ONE)))));
    }

    /** k^m = tail for each kernel that is a root of something, and s^2 = 1 - c^2. */
    known() {
        if (this.relations) return this.relations;
        const out = [];
        this.relations = [];   // while the tails are made
        for (const f of this.entries) {
            if (!f.bound) continue;
            if (f.b === MINUS) {
                const c = cyclotomic(2 * Number(f.l)), m = deg(c);
                out.push({ i: f.i, m, tail: over1(Poly.ofUnivariate(this.nv, f.i, c.slice(0, m).map((x) => -x))), least: c, root: true });
            } else {
                const m = Number(f.l), tail = this.toRat(f.b);
                const least = tail.n.isConstant() && tail.d.isOne() ? [-tail.n.constantTerm(), ...new Array(m - 1).fill(0n), 1n] : null;
                out.push({ i: f.i, m, tail, least, root: true });
            }
        }
        for (const f of this.entries) {
            if (f.b.k !== 'fn' || f.b.name !== 'sin' || f.rest !== ONE || f.l !== 1n) continue;
            const c = this.variable(cos(f.b.args[0]), ONE);
            if (!c || c.l !== 1n) continue;
            const one = Poly.constant(this.nv, 1n);
            out.push({ i: f.i, m: 2, tail: over1(one.minus(Poly.variable(this.nv, c.i, 2))), least: null, root: false });
        }
        return this.relations = out;
    }
    reducePoly(p) {
        let r = over1(p);
        for (let again = true; again;) {
            again = false;
            for (const { i, m, tail } of this.known()) {
                while (r.n.degree(i) >= m) {
                    again = true;
                    const c = r.n.coefficients(i);
                    let sum = over1(Poly.join(this.nv, i, c.slice(0, m))), high = Poly.join(this.nv, i, c.slice(m));
                    sum = ratAdd(sum, ratMul(over1(high), tail));
                    r = cancel(sum.n, sum.d.times(r.d));
                }
            }
        }
        return r;
    }
    reduce(r) {
        if (!this.known().length) return r;
        const n = this.reducePoly(r.n);
        let d = this.reducePoly(r.d);
        if (d.n.isZero()) throw new RangeError('division by zero');
        let out = ratMul(n, { n: d.d, d: d.n });
        // Roots out of the denominator.
        for (const { i, m, tail, least, root } of this.known()) {
            if (!root) continue;
            const k = out.d.degree(i);
            if (k < 1) continue;
            let by = null;
            if (least && out.d.variables().length === 1) {
                const [, s] = pegcd(QF, toQ(out.d.univariate(i)), toQ(least)), l = s.reduce((x, c) => lcm(x, c.d), 1n);
                by = Poly.ofUnivariate(this.nv, i, s.map((c) => c.n * (l / c.d)));
            } else if (m === 2 && k === 1) {   // k^2 = (u k + v) / w: a + b k by its conjugate a + b (u/w - k)
                const [a, b] = out.d.coefficients(i), u = tail.n.degree(i) > 0 ? tail.n.coefficients(i)[1] : Poly.constant(this.nv, 0n), w = tail.d;
                by = a.times(w).plus(b.times(u)).minus(b.times(w).times(Poly.variable(this.nv, i)));
            }
            if (!by) continue;
            const top = this.reducePoly(out.n.times(by));
            d = this.reducePoly(out.d.times(by));
            if (d.n.isZero()) throw new RangeError('division by zero');
            out = ratMul(top, { n: d.d, d: d.n });
        }
        return out;
    }
    finish(r) {
        if (r.d.isOne()) return this.toExpr(r.n);
        const top = r.n.primitive(), bottom = r.d.primitive();
        return mul(num(Q.of(r.n.t[0].c / top.t[0].c, r.d.t[0].c / bottom.t[0].c)), this.toExpr(top), pow(this.toExpr(bottom), MINUS));
    }
}

// ---- What is built on them ----

const memo = new Map();
const remember = (e, r) => { if (memo.size > 20000) memo.clear(); memo.set(e, r); memo.set(r, r); return r; };

// Arguments of functions, bases of roots and exponents first.
function inside(e) {
    if (!e.args.length) return e;
    if (e.k === 'fn') return INERT.has(e.name) ? e : rebuild(e, e.args.map(normal));
    if (e.k === 'rel') return rebuild(e, e.args.map(normal));
    if (e.k === 'pow' && !isInt(e.args[1])) return pow(normal(e.args[0]), normal(e.args[1]));
    return rebuild(e, e.args.map(inside));
}

/** One fraction in lowest terms, top and bottom multiplied out. */
export function normal(e) {
    if (!e.args.length) return e;
    const known = memo.get(e);
    if (known) return known;
    const x = inside(e);
    if (!x.args.length || x.k === 'fn' || x.k === 'rel') return remember(e, x);
    if (hasInfinite(x)) return e;
    const ks = new Kernels([x]);
    return remember(e, ks.finish(ks.reduce(ks.toRat(x))));
}
const hasInfinite = (e) => (e.k === 'const' ? e.name === 'oo' || e.name === 'undefined' : e.k !== 'fn' && e.args.some(hasInfinite));

/** Expressions as a field, for upoly.js: every result in normal form. */
export const EF = {
    zero: ZERO, one: ONE, from: (n) => num(n), isZero: (a) => a === ZERO, neg: (a) => mul(MINUS, a),
    add: (a, b) => normal(add(a, b)), sub: (a, b) => normal(sub(a, b)), mul: (a, b) => normal(mul(a, b)), div: (a, b) => normal(mul(a, pow(b, MINUS))),
};

/** [top, bottom] of the normal form. */
export function numeratorDenominator(e) {
    const x = inside(e), ks = new Kernels([x]), r = ks.reduce(ks.toRat(x));
    return [ks.toExpr(r.n), ks.toExpr(r.d)];
}

/** Products and whole powers of sums multiplied out; quotients stay as they are. */
export function expand(e) {
    if (e.k === 'rel') return rel(e.name, expand(e.args[0]), expand(e.args[1]));
    if (e.k !== 'mul' && e.k !== 'add' && e.k !== 'pow') return e;
    if (e.k === 'pow' && !(isInt(e.args[1]) && e.args[1].v.n > 1n && e.args[1].v.n <= 200n)) {
        // b^(x + y) with whole parts, and the inside of a denominator
        return isInt(e.args[1]) && e.args[1].v.n < 0n ? pow(expand(e.args[0]), e.args[1]) : e;
    }
    if (e.k === 'add') return add(e.args.map(expand));
    const factors = e.k === 'pow' ? new Array(Number(e.args[1].v.n)).fill(expand(e.args[0])) : e.args.map(expand);
    if (!factors.some((f) => f.k === 'add')) return mul(factors);
    if (e.k === 'pow') {   // by polynomials, for the like terms it saves
        const parts = termsOf(factors[0]), nv = parts.length, l = parts.reduce((x, t) => lcm(x, coefficient(t)[0].d), 1n);
        const p = Poly.from(nv, parts.map((t, i) => ({ e: Poly.variable(nv, i).t[0].e, c: coefficient(t)[0].n * (l / coefficient(t)[0].d) }))).power(factors.length);
        const nodes = parts.map((t) => coefficient(t)[1]);
        return again(add(p.t.map((t) => mul(num(Q.of(t.c, l ** BigInt(factors.length))), ...t.e.map((k, i) => (k ? pow(nodes[i], num(k)) : ONE))))));
    }
    let sum = [ONE];
    for (const f of factors) {
        const next = [];
        for (const a of sum) for (const b of termsOf(f)) next.push(mul(a, b));
        sum = termsOf(add(next));
    }
    return again(add(sum));
}
// Powers that met may have left a product of sums behind.
const again = (e) => (termsOf(e).some((t) => t.k === 'mul' && t.args.some((f) => f.k === 'add' || (f.k === 'pow' && f.args[0].k === 'add' && isInt(f.args[1]) && f.args[1].v.n > 0n))) ? expand(e) : e);

/** The coefficients of e as a polynomial in x, from the constant up; null when it is none. */
export function coefficientsIn(e, x) {
    if (!has(e, x)) return e === ZERO ? [] : [e];
    const by = [];
    for (const t of termsOf(expand(e))) {
        let k = 0;
        const rest = [];
        for (const f of factorsIn(t)) {
            if (!has(f, x)) { rest.push(f); continue; }
            const [b, p] = powerOf(f);
            if (b !== x || !isInt(p) || p.v.n < 0n || p.v.n > 10000n) return null;
            k += Number(p.v.n);
        }
        (by[k] || (by[k] = [])).push(mul(rest));
    }
    const out = Array.from(by, (list) => (list ? normal(add(list)) : ZERO));
    while (out.length && out[out.length - 1] === ZERO) out.pop();
    return out;
}
export const fromCoefficients = (list, x) => add(list.map((c, i) => mul(c, pow(x, num(i)))));
/** A polynomial in x with its coefficients gathered. */
export function collect(e, x) {
    const c = coefficientsIn(e, x);
    return c ? fromCoefficients(c, x) : e;
}

/**
 * Expressions as polynomials with whole coefficients in the symbols (or other atoms)
 * `vars`, each times the same as its own denominator `d`; null where one is none.
 */
export function asPolynomials(list, vars) {
    const nv = vars.length, at = new Map(vars.map((v, i) => [v, i]));
    const go = (e) => {
        if (at.has(e)) return over1(Poly.variable(nv, at.get(e)));
        if (e.k === 'num') return { n: Poly.constant(nv, e.v.n), d: Poly.constant(nv, e.v.d) };
        if (e.k === 'pow' && isInt(e.args[1]) && e.args[1].v.n > 0n) { const b = go(e.args[0]); return b && ratPow(b, Number(e.args[1].v.n)); }
        if (e.k !== 'add' && e.k !== 'mul') return null;
        let r = null;
        for (const a of e.args) {
            const p = go(a);
            if (!p) return null;
            r = !r ? p : e.k === 'add' ? ratAdd(r, p) : ratMul(r, p);
        }
        return r;
    };
    const out = [];
    for (const e of list) {
        const r = go(e);
        if (!r) return null;
        out.push({ p: r.n, d: r.d.constantTerm() });
    }
    return out;
}
export const fromPolynomial = (p, vars) => add(p.t.map((t) => mul(num(t.c), ...t.e.map((k, i) => (k ? pow(vars[i], num(k)) : ONE)))));

/** e = c * product of f^k: { c, factors: [[f, k], ...], complete }, k negative below the line. */
export function factorList(e) {
    const x = inside(e), ks = new Kernels([x]), r = ks.reduce(ks.toRat(x)), top = factorPoly(r.n), bottom = factorPoly(r.d);
    const c = r.n.isZero() ? ZERO : num(Q.of(top.c, bottom.c));
    return { c, complete: top.complete && bottom.complete,
        factors: [...top.factors.map(([p, k]) => [ks.toExpr(p), k]), ...bottom.factors.map(([p, k]) => [ks.toExpr(p), -k])] };
}
/** Factored over the fractions. */
export function factor(e) {
    if (e.k === 'rel') return rel(e.name, factor(e.args[0]), factor(e.args[1]));
    const { c, factors } = factorList(e);
    return mul(c, ...factors.map(([f, k]) => pow(f, num(k))));
}
/** The greatest common divisor of polynomials, up to a number. */
export function gcdOf(a, b) {
    const ks = new Kernels([a, b]), x = ks.toRat(a), y = ks.toRat(b);
    return ks.toExpr(polyGcd(x.n, y.n).primitive());
}
/** e as what it is by x: [c, p] with e = c p, c free of x. */
export function splitFree(e, x) {
    const free = [], rest = [];
    for (const f of factorsIn(e)) (has(f, x) ? rest : free).push(f);
    return [mul(free), mul(rest)];
}

// ---- Circular and hyperbolic functions over a common angle ----

/** Every sine, cosine, tangent and hyperbolic function by the sines, cosines and exponentials of as few angles as will do. */
export function overAngles(e) {
    const parts = new Map(), seen = new Set(), TRIG = new Set(['sin', 'cos', 'tan']);
    const collectAngles = (x) => {
        if (seen.has(x)) return;
        seen.add(x);
        if (x.k === 'fn' && TRIG.has(x.name))
            for (const t of termsOf(expand(x.args[0]))) { const [c, r] = coefficient(t); parts.set(r, lcm(parts.get(r) || 1n, c.d)); }
        x.args.forEach(collectAngles);
    };
    collectAngles(e);
    const both = (angle) => {   // [cos, sin] multiplied out
        let c = ONE, s = ZERO;
        for (const t of termsOf(expand(angle))) {
            const [k, r] = coefficient(t), l = parts.get(r), n = Number(k.n * (l / k.d)), a = mul(num(Q.of(1n, l)), r);
            const m = Math.abs(n);
            let c1 = cos(mul(num(m), a)), s1 = sin(mul(num(m), a));
            if (m > 1 && m <= 30 && some(c1, (y) => y.k === 'fn')) {
                const x = cos(a), y = sin(a);
                c1 = ONE; s1 = ZERO;
                for (let i = 0; i < m; i++) [c1, s1] = [expand(sub(mul(c1, x), mul(s1, y))), expand(add(mul(s1, x), mul(c1, y)))];
            }
            if (n < 0) s1 = mul(MINUS, s1);
            [c, s] = [expand(sub(mul(c, c1), mul(s, s1))), expand(add(mul(s, c1), mul(c, s1)))];
        }
        return [c, s];
    };
    const memoized = new Map();
    const go = (x) => {
        if (!x.args.length) return x;
        let r = memoized.get(x);
        if (r) return r;
        r = x.k === 'fn' && INERT.has(x.name) ? x : rebuild(x, x.args.map(go));
        if (x.k === 'fn' && TRIG.has(x.name)) {
            const [c, s] = both(x.args[0]);
            r = x.name === 'sin' ? s : x.name === 'cos' ? c : mul(s, pow(c, MINUS));
        } else if (r.k === 'fn' && (r.name === 'sinh' || r.name === 'cosh' || r.name === 'tanh')) {
            const u = pow(E, r.args[0]), v = pow(u, MINUS), half = num(Q.of(1n, 2n));
            r = r.name === 'sinh' ? mul(half, sub(u, v)) : r.name === 'cosh' ? mul(half, add(u, v)) : mul(sub(u, v), pow(add(u, v), MINUS));
        }
        memoized.set(x, r);
        return r;
    };
    return go(e);
}
