// lib/algebra/poly.js: polynomials in several variables with whole coefficients.
//
// A Poly has `nv` variables, known by number, and its terms { e, c } (exponents as
// Numbers, coefficient a BigInt) in falling order. The order is lexicographic, or
// another given to `inOrder` for Groebner bases.

import { babs, bitLength, gcd, isqrt } from './num.js';
import { factorZ, zprimitive } from './upoly.js';

export const lex = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
const total = (e) => { let n = 0; for (const x of e) n += x; return n; };
/** By total degree, then the one with less of the last variable first. */
export const grevlex = (a, b) => {
    const d = total(a) - total(b);
    if (d) return d;
    for (let i = a.length - 1; i >= 0; i--) if (a[i] !== b[i]) return b[i] - a[i];
    return 0;
};

export class Poly {
    constructor(nv, t, order = lex) { this.nv = nv; this.t = t; this.order = order; }

    static constant(nv, c) { return new Poly(nv, c === 0n ? [] : [{ e: new Array(nv).fill(0), c }]); }
    static variable(nv, i, k = 1) { const e = new Array(nv).fill(0); e[i] = k; return new Poly(nv, [{ e, c: 1n }]); }
    /** From terms in any order, like ones added. */
    static from(nv, terms, order = lex) {
        const by = new Map();
        for (const { e, c } of terms) {
            const key = e.join(), t = by.get(key);
            if (t) t.c += c; else by.set(key, { e, c });
        }
        return new Poly(nv, [...by.values()].filter((t) => t.c !== 0n).sort((a, b) => order(b.e, a.e)), order);
    }
    inOrder(order) { return new Poly(this.nv, this.t.slice().sort((a, b) => order(b.e, a.e)), order); }

    isZero() { return this.t.length === 0; }
    isConstant() { return this.t.length === 0 || (this.t.length === 1 && this.t[0].e.every((x) => x === 0)); }
    /** The value of a constant, or the coefficient of the constant term. */
    constantTerm() { const l = this.t[this.t.length - 1]; return l && l.e.every((x) => x === 0) ? l.c : 0n; }
    isOne() { return this.isConstant() && this.constantTerm() === 1n; }
    lead() { return this.t[0]; }
    equals(b) { return this.t.length === b.t.length && this.t.every((x, i) => x.c === b.t[i].c && lex(x.e, b.t[i].e) === 0); }

    plus(b, s = 1n) {   // this + s b
        const x = this.t, y = b.t, out = [];
        let i = 0, j = 0;
        while (i < x.length && j < y.length) {
            const d = this.order(x[i].e, y[j].e);
            if (d > 0) out.push(x[i++]);
            else if (d < 0) { out.push(s === 1n ? y[j] : { e: y[j].e, c: s * y[j].c }); j++; } else {
                const c = x[i].c + s * y[j].c;
                if (c !== 0n) out.push({ e: x[i].e, c });
                i++; j++;
            }
        }
        while (i < x.length) out.push(x[i++]);
        for (; j < y.length; j++) out.push(s === 1n ? y[j] : { e: y[j].e, c: s * y[j].c });
        return new Poly(this.nv, out, this.order);
    }
    minus(b) { return this.plus(b, -1n); }
    negated() { return this.scale(-1n); }
    scale(c) { return c === 1n ? this : c === 0n ? new Poly(this.nv, [], this.order) : new Poly(this.nv, this.t.map((t) => ({ e: t.e, c: t.c * c })), this.order); }
    timesTerm(e, c) { return new Poly(this.nv, this.t.map((t) => ({ e: t.e.map((x, i) => x + e[i]), c: t.c * c })), this.order); }
    times(b) {
        const [x, y] = this.t.length <= b.t.length ? [this, b] : [b, this];
        if (x.isZero()) return x;
        if (x.t.length === 1) return y.timesTerm(x.t[0].e, x.t[0].c);
        const terms = [];
        for (const s of x.t) for (const t of y.t) terms.push({ e: s.e.map((v, i) => v + t.e[i]), c: s.c * t.c });
        return Poly.from(this.nv, terms, this.order);
    }
    power(n) {
        let r = Poly.constant(this.nv, 1n), a = this;
        for (; n > 0; n >>= 1) { if (n & 1) r = r.times(a); if (n > 1) a = a.times(a); }
        return r;
    }

    degree(i) { let d = this.isZero() ? -1 : 0; for (const t of this.t) if (t.e[i] > d) d = t.e[i]; return d; }
    totalDegree() { let d = -1; for (const t of this.t) d = Math.max(d, total(t.e)); return d; }
    /** The numbers of the variables that occur. */
    variables() { const out = []; for (let i = 0; i < this.nv; i++) if (this.t.some((t) => t.e[i])) out.push(i); return out; }
    /** The coefficients of the powers of variable i, from the constant up, as polynomials in the others. */
    coefficients(i) {
        const out = Array.from({ length: Math.max(0, this.degree(i) + 1) }, () => []);
        for (const t of this.t) { const e = t.e.slice(), k = e[i]; e[i] = 0; out[k].push({ e, c: t.c }); }
        return out.map((t) => new Poly(this.nv, t, this.order));   // the order of the rest is kept: they differ elsewhere
    }
    static join(nv, i, list) {
        const terms = [];
        list.forEach((p, k) => { for (const t of p.t) { const e = t.e.slice(); e[i] += k; terms.push({ e, c: t.c }); } });
        return Poly.from(nv, terms);
    }
    /** Its coefficients as a polynomial in variable i alone, BigInts. */
    univariate(i) { const out = new Array(this.degree(i) + 1).fill(0n); for (const t of this.t) out[t.e[i]] += t.c; return out; }
    static ofUnivariate(nv, i, a) {
        const terms = [];
        for (let k = a.length - 1; k >= 0; k--) if (a[k] !== 0n) { const e = new Array(nv).fill(0); e[i] = k; terms.push({ e, c: a[k] }); }
        return new Poly(nv, terms);
    }
    derivative(i) {
        return new Poly(this.nv, this.t.filter((t) => t.e[i]).map((t) => {
            const e = t.e.slice();
            return { c: t.c * BigInt(e[i]--), e };
        }), this.order);
    }
    /** With the whole number x for variable i. */
    evaluate(i, x) {
        const powers = [1n];
        for (let k = this.degree(i), j = 1; j <= k; j++) powers.push(powers[j - 1] * x);
        return Poly.from(this.nv, this.t.map((t) => { const e = t.e.slice(), k = e[i]; e[i] = 0; return { e, c: t.c * powers[k] }; }), this.order);
    }

    content() { let g = 0n; for (const t of this.t) { g = gcd(g, t.c); if (g === 1n) break; } return g; }
    /** Without its content, the leading coefficient positive. */
    primitive() {
        if (this.isZero()) return this;
        const c = this.t[0].c < 0n ? -this.content() : this.content();
        return c === 1n ? this : new Poly(this.nv, this.t.map((t) => ({ e: t.e, c: t.c / c })), this.order);
    }
    /** this / b when b divides it, else null. */
    dividedBy(b) {
        if (b.isZero()) throw new RangeError('division by the zero polynomial');
        const { e: be, c: bc } = b.t[0], q = [];
        let r = this;
        if (b.t.length === 1) {
            for (const t of r.t) {
                if (t.c % bc !== 0n || t.e.some((x, i) => x < be[i])) return null;
                q.push({ e: t.e.map((x, i) => x - be[i]), c: t.c / bc });
            }
            return new Poly(this.nv, q, this.order);
        }
        while (!r.isZero()) {
            const { e, c } = r.t[0];
            if (c % bc !== 0n || e.some((x, i) => x < be[i])) return null;
            const t = { e: e.map((x, i) => x - be[i]), c: c / bc };
            q.push(t);
            r = r.minus(b.timesTerm(t.e, t.c));
        }
        return new Poly(this.nv, q, this.order);
    }
}

// ---- Greatest common divisor ----

// By values at a large whole number: quick, and what it answers divides both, so it is right; null when it finds none.
function heuristicGcd(f, g, vars) {
    const c = gcd(f.content(), g.content());
    if (!vars.length) return Poly.constant(f.nv, c);
    f = f.dividedBy(Poly.constant(f.nv, c));
    g = g.dividedBy(Poly.constant(f.nv, c));
    const [v, ...rest] = vars, size = (p) => p.t.reduce((m, t) => (babs(t.c) > m ? babs(t.c) : m), 0n);
    const a = size(f), b = size(g), degree = Math.max(f.degree(v), g.degree(v));
    let x = 2n * (a < b ? a : b) + 29n;
    for (let i = 0; i < 5; i++) {
        if (bitLength(x) * degree > 12000) return null;
        const ff = f.evaluate(v, x), gg = g.evaluate(v, x);
        if (!ff.isZero() && !gg.isZero()) {
            let h = heuristicGcd(ff, gg, rest);
            if (!h) return null;
            const digits = [];
            while (!h.isZero()) {
                const low = Poly.from(f.nv, h.t.map((t) => { let r = t.c % x; if (2n * r > x) r -= x; else if (2n * r < -x) r += x; return { e: t.e, c: r }; }));
                digits.push(low);
                h = h.minus(low).dividedBy(Poly.constant(f.nv, x));
            }
            const p = Poly.join(f.nv, v, digits).primitive();
            if (f.dividedBy(p) && g.dividedBy(p)) return p.scale(c);
        }
        x = 73794n * x * isqrt(isqrt(x)) / 27011n;
    }
    return null;
}

/** [content, primitive part] with respect to variable i: the content a polynomial in the others. */
export function contentIn(f, i) {
    let c = Poly.constant(f.nv, 0n);
    for (const p of f.coefficients(i).reverse()) { if (!p.isZero()) c = polyGcd(c, p); if (c.isOne()) return [c, f]; }
    return [c, f.dividedBy(c)];
}
/** What is left of c a after b is taken away as often as it goes, in variable i; c a power of b's leading coefficient. */
export function pseudoRemainder(a, b, i) {
    const n = b.degree(i), top = b.coefficients(i)[n];
    for (let d = a.degree(i); d >= n; d = a.degree(i)) {
        const c = a.coefficients(i)[d];
        a = a.times(top).minus(b.times(c).times(Poly.variable(a.nv, i, d - n)));
        if (d === 0) break;
    }
    return a;
}
/** The greatest common divisor, its leading coefficient positive. */
export function polyGcd(f, g) {
    if (f.isZero()) return g.isZero() ? g : g.t[0].c < 0n ? g.negated() : g;
    if (g.isZero()) return polyGcd(g, f);
    if (f.isConstant() || g.isConstant()) return Poly.constant(f.nv, gcd(f.content(), g.content()));
    if (f.t.length === 1 || g.t.length === 1) {
        const e = f.t[0].e.map((_, i) => Math.min(...f.t.map((t) => t.e[i]), ...g.t.map((t) => t.e[i])));
        return new Poly(f.nv, [{ e, c: gcd(f.content(), g.content()) }]);
    }
    const vars = f.variables(), others = g.variables(), alone = vars.find((v) => !others.includes(v));
    if (alone !== undefined) return polyGcd(contentIn(f, alone)[0], g);
    const extra = others.find((v) => !vars.includes(v));
    if (extra !== undefined) return polyGcd(f, contentIn(g, extra)[0]);
    const quick = heuristicGcd(f, g, vars);
    if (quick) return quick.t[0].c < 0n ? quick.negated() : quick;
    // Remainders in the variable of least degree, contents taken out as they come.
    const v = vars.reduce((a, b) => (Math.min(f.degree(b), g.degree(b)) < Math.min(f.degree(a), g.degree(a)) ? b : a));
    const [cf, pf] = contentIn(f, v), [cg, pg] = contentIn(g, v), c = polyGcd(cf, cg);
    let a = pf, b = pg;
    if (a.degree(v) < b.degree(v)) [a, b] = [b, a];
    while (!b.isZero()) {
        if (b.degree(v) === 0) return c;
        const r = pseudoRemainder(a, b, v);
        a = b;
        b = r.isZero() ? r : contentIn(r, v)[1];
    }
    a = contentIn(a, v)[1];
    return (a.t[0].c < 0n ? a.negated() : a).times(c);
}

// ---- Factoring ----

/** [[factor, k], ...] with no double factors inside each, for a primitive polynomial. */
function squarefreeParts(f) {
    if (f.isConstant()) return [];
    const v = f.variables()[0], [c, p] = contentIn(f, v), out = squarefreeParts(c), d = p.derivative(v), g = polyGcd(p, d);
    let b = p.dividedBy(g), e = d.dividedBy(g);
    for (let k = 1; !b.isConstant(); k++) {
        const y = e.minus(b.derivative(v)), a = y.isZero() ? b : polyGcd(b, y);
        if (!a.isConstant()) out.push([a, k]);
        b = b.dividedBy(a);
        e = y.isZero() ? y : y.dividedBy(a);
    }
    return out;
}

// Kronecker: each variable a power of one, whose factors are put together again.
function kronecker(f, vars, done) {
    const base = [], degrees = vars.map((v) => f.degree(v));
    let n = 1;
    for (const d of degrees) { base.push(n); n *= d + 1; }
    if (n > 400) { done.complete = false; return [f]; }
    const flat = new Array(n).fill(0n);
    for (const t of f.t) flat[vars.reduce((s, v, i) => s + t.e[v] * base[i], 0)] += t.c;
    while (flat[flat.length - 1] === 0n) flat.pop();
    const factors = factorZ(flat);
    if (!factors.complete) done.complete = false;
    let parts = factors.flatMap(([g, k]) => Array.from({ length: k }, () => g));
    if (parts.length === 1) return [f];
    const lift = (a) => {
        const terms = [];
        for (let k = 0; k < a.length; k++) {
            if (a[k] === 0n) continue;
            const e = new Array(f.nv).fill(0);
            vars.forEach((v, i) => { e[v] = Math.floor(k / base[i]) % (degrees[i] + 1); });
            terms.push({ e, c: a[k] });
        }
        return Poly.from(f.nv, terms).primitive();
    };
    const times = (a, b) => { const r = new Array(a.length + b.length - 1).fill(0n); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; })); return r; };
    const out = [];
    let rest = f, tries = 0;
    search: for (let size = 1; 2 * size <= parts.length;) {
        const pick = Array.from({ length: size }, (_, i) => i);
        for (;;) {
            const g = lift(zprimitive(pick.reduce((a, i) => times(a, parts[i]), [1n]))), q = g.isConstant() ? null : rest.dividedBy(g);
            if (q) {
                out.push(g);
                rest = q;
                parts = parts.filter((_, i) => !pick.includes(i));
                continue search;
            }
            if (++tries > 20000) { done.complete = false; break search; }
            let i = size - 1;
            while (i >= 0 && pick[i] === parts.length - size + i) i--;
            if (i < 0) break;
            pick[i]++;
            for (let j = i + 1; j < size; j++) pick[j] = pick[j - 1] + 1;
        }
        size++;
    }
    if (!rest.isConstant()) out.push(rest.primitive());
    return out;
}

/**
 * The factors over the fractions: { c, factors: [[p, k], ...], complete }, f being c
 * times the product of the p^k, each p primitive and irreducible (unless `complete` is false).
 */
export function factorPoly(f) {
    if (f.isZero()) return { c: 0n, factors: [], complete: true };
    const done = { complete: true }, p = f.primitive(), factors = [];
    const c = f.t[0].c / p.t[0].c;
    let core = p;
    const low = p.t[0].e.map((_, i) => Math.min(...p.t.map((t) => t.e[i])));
    low.forEach((k, i) => { if (k) factors.push([Poly.variable(f.nv, i), k]); });
    if (low.some((k) => k)) core = p.dividedBy(new Poly(f.nv, [{ e: low, c: 1n }]));
    for (const [g, k] of squarefreeParts(core)) for (const a of split(g, done)) factors.push([a.primitive(), k]);
    return { c, factors, complete: done.complete };
}
function split(g, done) {   // g without double factors
    const vars = g.variables();
    if (!vars.length) return [];
    if (vars.length === 1) {
        const list = factorZ(g.univariate(vars[0]));
        if (!list.complete) done.complete = false;
        return list.map(([a]) => Poly.ofUnivariate(g.nv, vars[0], a));
    }
    const v = vars.find((i) => g.degree(i) === 1);
    if (v === undefined) return kronecker(g, vars, done);
    const [c, p] = contentIn(g, v);   // of degree one and primitive, p cannot be split
    return [p, ...split(c, done)];
}

/** The determinant of a square array of polynomials (Bareiss: every division comes out even). */
export function polyDeterminant(rows) {
    const n = rows.length, a = rows.map((r) => r.slice());
    let sign = 1n, before = null;
    for (let k = 0; k < n - 1; k++) {
        let p = k;
        for (let i = k; i < n; i++) if (!a[i][k].isZero() && (a[p][k].isZero() || a[i][k].t.length < a[p][k].t.length)) p = i;
        if (a[p][k].isZero()) return a[p][k];
        if (p !== k) { [a[p], a[k]] = [a[k], a[p]]; sign = -sign; }
        for (let i = k + 1; i < n; i++) for (let j = k + 1; j < n; j++) {
            const x = a[i][j].times(a[k][k]).minus(a[i][k].times(a[k][j]));
            a[i][j] = before ? x.dividedBy(before) : x;
        }
        before = a[k][k];
    }
    return a[n - 1][n - 1].scale(sign);
}

/** The resultant of f and g by variable i: zero where they have a common root in it. */
export function resultant(f, g, i) {
    const a = f.coefficients(i).reverse(), b = g.coefficients(i).reverse(), m = a.length - 1, n = b.length - 1, zero = Poly.constant(f.nv, 0n);
    if (m < 0 || n < 0) return zero;
    if (m + n === 0) return Poly.constant(f.nv, 1n);
    const rows = [], row = (list, k) => Array.from({ length: m + n }, (_, j) => (j >= k && j - k < list.length ? list[j - k] : zero));
    for (let k = 0; k < n; k++) rows.push(row(a, k));
    for (let k = 0; k < m; k++) rows.push(row(b, k));
    return polyDeterminant(rows);
}
