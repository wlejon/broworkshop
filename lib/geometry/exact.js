// lib/geometry/exact.js: a construction in coordinates that are polynomials.
//
// The first free point is put at (0, 0) and the second on the axis (at (1, 0) where no length is
// given in numbers); every other free number is a variable. Points are [x, y, z] for (x/z, y/z),
// lines [a, b, c], circles k (x^2 + y^2) + d x z + e y z + f z^2 = 0. Square roots are variables w
// of their own with w^2 = S, S without square factors, and every product is reduced by that:
// this is Wu's triangular form, so what reduces to 0 holds for every placement and either
// sign of the roots.

import { Q, factorInt } from '/lib/algebra/num.js';
import { Poly, factorPoly, polyGcd } from '/lib/algebra/poly.js';

/** Thrown where a construction has no exact form here; `message` says why. */
export class NotExact extends Error {}
const fail = (why) => { throw new NotExact(why); };

const ROOTS = 8, LARGEST = 6000;
const count = (g) => g.free.reduce((n, i) => n + (i.kind === 'point' ? 2 : 1), 0);

/**
 * The exact side of a construction. `signs` are the signs taken by those square roots whose sign is
 * not the same everywhere (|x| for the root of x^2): `choices` counts how many there were.
 */
export class Exact {
    constructor(g, { signs = [], absolute = false } = {}) {
        this.g = g; this.signs = signs; this.choices = 0;
        this.absolute = absolute || g.items.some((i) => i.rule.absolute);
        this.params = count(g);
        this.nv = this.params + ROOTS + 2;   // two more for Groebner bases with a condition
        this.names = []; this.positive = new Set(); this.next = 0;
        this.squares = [];   // w_i^2, for the variables from `params` on
        this.at = new Map(); this.notes = [];
        let points = 0;
        for (const item of g.items) {
            if (item.type === 'locus' || item.type === 'polygon') continue;
            if (item.kind === 'point') this.at.set(item.name, this.freePoint(points++, item.name));
            else this.at.set(item.name, this.make(item));
        }
    }
    get(name) { return this.at.get(name) || fail(`${name} has no exact form`); }
    /** Every variable's name, for writing polynomials down. */
    get variables() { return Array.from({ length: this.nv }, (_, i) => (i < this.params ? this.names[i] || `u_${i + 1}` : i < this.params + ROOTS ? `w_${i - this.params + 1}` : `t_${i - this.params - ROOTS + 1}`)); }

    // ---- Polynomials ----

    n(k) { return Poly.constant(this.nv, BigInt(k)); }
    variable(name, positive = false) { const i = this.next++; this.names[i] = name; if (positive) this.positive.add(i); return Poly.variable(this.nv, i); }
    reduce(p) {
        for (let i = this.squares.length - 1; i >= 0; i--) {
            const v = this.params + i;
            if (p.degree(v) < 2) continue;
            const by = this.squares[i], c = p.coefficients(v);
            let even = this.n(0), odd = this.n(0), power = this.n(1);
            for (let k = 0; k < c.length; k += 2) {
                even = even.plus(c[k].times(power));
                if (c[k + 1]) odd = odd.plus(c[k + 1].times(power));
                power = power.times(by);
            }
            p = even.plus(odd.times(Poly.variable(this.nv, v)));
        }
        if (p.t.length > LARGEST) fail('the polynomials grow too large');
        return p;
    }
    mul(...ps) { return ps.reduce((a, b) => this.reduce(a.times(b))); }
    add(...ps) { return ps.reduce((a, b) => a.plus(b)); }
    sub(a, b) { return a.minus(b); }
    square(a) { return this.mul(a, a); }
    /** A row of coordinates without what they have in common. */
    tidy(list) {
        list = list.map((p) => this.reduce(p));
        if (list.every((p) => p.isZero())) fail('it does not exist in any placement');
        let c = null;
        for (const p of list) { if (p.isZero()) continue; c = c ? polyGcd(c, p) : p; if (c.isConstant() && c.content() === 1n) break; }
        return c.isOne() || c.isZero() ? list : list.map((p) => p.dividedBy(c) || fail('a division did not come out even'));
    }
    point(x, y, z) { if (this.reduce(z).isZero()) fail('it lies infinitely far away in every placement'); return this.tidy([x, y, z]); }
    /** A sum of fractions [top, bottom] as one. */
    sum(list) { return list.reduce(([a, b], [c, d]) => [this.add(this.mul(a, d), this.mul(c, b)), this.mul(b, d)]); }
    fromFractions([x, dx], [y, dy]) { return this.point(this.mul(x, dy), this.mul(y, dx), this.mul(dx, dy)); }

    // ---- Square roots ----

    /** Whether a polynomial is nowhere below 0, as far as its form tells: even powers added up, or a quadratic form that is a sum of squares. */
    definite(p) {
        if (p.t.every((t) => t.c > 0n && t.e.every((k, i) => k % 2 === 0 || this.positive.has(i)))) return true;
        if (p.totalDegree() !== 2) return false;
        const at = p.variables(), n = at.length + 1, m = Array.from({ length: n }, () => new Array(n).fill(Q.of(0n)));   // the last row for 1
        for (const { e, c } of p.t) {
            const in_ = at.flatMap((v, i) => new Array(e[v]).fill(i)), i = in_[0] ?? n - 1, j = in_[1] ?? n - 1;
            if (i === j) m[i][i] = Q.of(c); else m[i][j] = m[j][i] = Q.of(c, 2n);
        }
        for (let k = 0; k < n; k++) {   // squares taken off one after the other
            const s = m[k][k].sign();
            if (s < 0 || (s === 0 && m[k].some((x, j) => j > k && !x.isZero()))) return false;
            if (s) for (let i = k + 1; i < n; i++) for (let j = k + 1; j < n; j++) m[i][j] = m[i][j].sub(m[i][k].mul(m[k][j]).div(m[k][k]));
        }
        return true;
    }
    /** p with the sign that makes it |p|, as `signs` has it where that changes from placement to placement. */
    size(p) {
        if (p.isConstant()) return p.constantTerm() < 0n ? p.negated() : p;
        const { c, factors } = factorPoly(p);
        let s = c < 0n ? -1 : 1, open = false;
        for (const [f, k] of factors) if (k % 2 && !this.definite(f)) { if (this.definite(f.negated())) s = -s; else open = true; }
        if (open) s = this.signs[this.choices++] ?? 1;
        return s < 0 ? p.negated() : p;
    }
    /** The root of D >= 0 as a polynomial with w's in it. */
    root(D) {
        D = this.reduce(D);
        if (D.isZero()) return D;
        const { c, factors } = factorPoly(D);
        let out = 1n, inner = c < 0n ? -1n : 1n, r = this.n(1), S = this.n(1);
        for (const [p, k] of factorInt(c < 0n ? -c : c)) { out *= p ** BigInt(Math.floor(k / 2)); if (k % 2) inner *= p; }
        for (const [f, k] of factors) { if (k > 1) r = this.mul(r, f.power(Math.floor(k / 2))); if (k % 2) S = this.mul(S, f); }
        // What is above 0 as it stands needs no sign; two odd factors turned round make the same product.
        r = this.size(r).scale(out);
        S = S.scale(inner);
        if (S.isOne()) return r;
        let i = this.squares.findIndex((q) => q.equals(S));
        if (i < 0) {
            if (this.squares.length >= ROOTS) fail('there are too many square roots in it');
            i = this.squares.push(S) - 1;
        }
        return this.mul(r, Poly.variable(this.nv, this.params + i));
    }
    /** |PQ| as a fraction. */
    length(p, q) {
        const x = this.sub(this.mul(p[0], q[2]), this.mul(q[0], p[2])), y = this.sub(this.mul(p[1], q[2]), this.mul(q[1], p[2]));
        return [this.root(this.add(this.square(x), this.square(y))), this.size(this.mul(p[2], q[2]))];
    }
    /** |PQ|^2 as a fraction. */
    quadrance(p, q) {
        const x = this.sub(this.mul(p[0], q[2]), this.mul(q[0], p[2])), y = this.sub(this.mul(p[1], q[2]), this.mul(q[1], p[2]));
        return [this.add(this.square(x), this.square(y)), this.square(this.mul(p[2], q[2]))];
    }
    /** Q - P as [x, y, below]. */
    vector(p, q) { return [this.sub(this.mul(q[0], p[2]), this.mul(p[0], q[2])), this.sub(this.mul(q[1], p[2]), this.mul(p[1], q[2])), this.mul(p[2], q[2])]; }

    // ---- Constructions ----

    freePoint(i, name) {
        const o = this.n(0), one = this.n(1);
        if (i === 0) { this.notes.push([name, '0', '0']); this.next += 2; return [o, o, one]; }
        if (i === 1) {
            if (!this.absolute) { this.notes.push([name, '1', '0']); this.next += 2; return [one, o, one]; }
            const u = this.variable(`u_${name}`, true);
            this.next++;
            this.notes.push([name, `u_${name}`, '0']);
            return [u, o, one];
        }
        this.notes.push([name, `u_${name}`, `v_${name}`]);
        return [this.variable(`u_${name}`), this.variable(`v_${name}`), one];
    }
    cross(p, q) { return this.tidy([this.sub(this.mul(p[1], q[2]), this.mul(p[2], q[1])), this.sub(this.mul(p[2], q[0]), this.mul(p[0], q[2])), this.sub(this.mul(p[0], q[1]), this.mul(p[1], q[0]))]); }
    lineOf(p, q) { return this.cross(p, q); }
    meetOf(l, m) { const r = this.cross(l, m); return this.point(...r); }
    perpendicular(p, [a, b]) { return this.tidy([this.mul(b, p[2]), this.mul(a, p[2]).negated(), this.sub(this.mul(a, p[1]), this.mul(b, p[0]))]); }
    parallel(p, [a, b]) { return this.tidy([this.mul(a, p[2]), this.mul(b, p[2]), this.add(this.mul(a, p[0]), this.mul(b, p[1])).negated()]); }
    middle(p, q) { return this.point(this.add(this.mul(p[0], q[2]), this.mul(q[0], p[2])), this.add(this.mul(p[1], q[2]), this.mul(q[1], p[2])), this.mul(p[2], q[2]).scale(2n)); }
    foot(p, l) { return this.meetOf(l, this.perpendicular(p, l)); }
    mirror(p, m) { return this.point(this.sub(this.mul(m[0], p[2]).scale(2n), this.mul(p[0], m[2])), this.sub(this.mul(m[1], p[2]).scale(2n), this.mul(p[1], m[2])), this.mul(m[2], p[2])); }
    mediator(p, q) { return this.perpendicular(this.middle(p, q), this.lineOf(p, q)); }
    /** p + the sum of the vectors [x, y, below], each times a fraction. */
    moved(p, list) {
        const part = (i) => this.sum([[p[i], p[2]], ...list.map(([v, [n, d]]) => [this.mul(v[i], n), this.mul(v[2], d)])]);
        return this.fromFractions(part(0), part(1));
    }
    /** The circle about o whose radius has the square [n, d]; `p` a point on it, where one is known. */
    circle(o, [n, d], p = null) {
        const zz = this.square(o[2]), below = this.mul(zz, d);
        const K = this.tidy([below, this.mul(o[0], o[2], d).scale(-2n), this.mul(o[1], o[2], d).scale(-2n), this.sub(this.mul(this.add(this.square(o[0]), this.square(o[1])), d), this.mul(n, zz))]);
        return { K, o, p };
    }
    through(o, p) { return this.circle(o, this.quadrance(o, p), p); }
    /** 4 k^2 r^2 of a circle. */
    spread([k, d, e, f]) { return this.sub(this.add(this.square(d), this.square(e)), this.mul(k, f).scale(4n)); }
    radical(j, k) { return this.tidy([1, 2, 3].map((i) => this.sub(this.mul(j.K[i], k.K[0]), this.mul(k.K[i], j.K[0])))); }
    lineCircle([a, b, c], { K: [k, d, e, f] }, sign) {
        const nn = this.add(this.square(a), this.square(b)), q = this.sub(this.mul(e, a), this.mul(d, b));
        const D = this.sub(this.square(q), this.mul(k, this.add(this.mul(k, this.square(c)), this.mul(d, a, c).negated(), this.mul(e, b, c).negated(), this.mul(f, nn))).scale(4n));
        const w = this.root(D), s = sign < 0 ? this.add(q, w).negated() : this.sub(w, q);
        return this.point(this.sub(this.mul(k, a, c).scale(-2n), this.mul(b, s)), this.add(this.mul(k, b, c).scale(-2n), this.mul(a, s)), this.mul(k, nn).scale(2n));
    }
    /** [cos, sin] of so many degrees, as fractions, for multiples of 30 and 45. */
    turn(degrees) {
        const t = ((degrees % 360) + 360) % 360, quarter = Math.floor(t / 90), rest = t - 90 * quarter, one = this.n(1), two = this.n(2);
        let c, s;
        if (rest === 0) [c, s] = [[one, one], [this.n(0), one]];
        else if (rest === 45) c = s = [this.root(two), two];
        else if (rest === 30) [c, s] = [[this.root(this.n(3)), two], [one, two]];
        else if (rest === 60) [c, s] = [[one, two], [this.root(this.n(3)), two]];
        else fail(`${degrees} degrees has no simple exact form`);
        for (let i = 0; i < quarter; i++) [c, s] = [[s[0].negated(), s[1]], c];
        return [c, s];
    }
    /** o + the vector v turned by [cos, sin]. */
    turned(o, v, [[c, cd], [s, sd]]) {
        const x = this.sum([[this.mul(v[0], c), this.mul(v[2], cd)], [this.mul(v[1], s).negated(), this.mul(v[2], sd)]]), y = this.sum([[this.mul(v[0], s), this.mul(v[2], sd)], [this.mul(v[1], c), this.mul(v[2], cd)]]);
        return this.fromFractions(this.sum([[o[0], o[2]], x]), this.sum([[o[1], o[2]], y]));
    }

    make(item) {
        const a = item.args.map((v) => (typeof v === 'number' ? v : this.get(v))), one = this.n(1);
        switch (item.kind) {
        case 'on': {
            const t = this.variable(`t_${item.name}`), k = a[0];
            this.notes.push([item.name, `t_${item.name}`]);
            if (item.types[0] === 'line') {   // from the foot of (0, 0), along the line
                const n = this.add(this.square(k[0]), this.square(k[1]));
                return this.point(this.sub(this.mul(k[0], k[2]).negated(), this.mul(k[1], t)), this.add(this.mul(k[1], k[2]).negated(), this.mul(k[0], t)), n);
            }
            if (!k.p) fail(`no point of ${item.args[0]} is known in exact form`);
            const tt = this.square(t), n = this.add(one, tt);   // cos and sin by the tangent of half the angle
            return this.turned(k.o, this.vector(k.o, k.p), [[this.sub(one, tt), n], [t.scale(2n), n]]);
        }
        case 'line': case 'segment': case 'ray': return this.lineOf(a[0], a[1]);
        case 'circle': {
            if (item.args.length === 3) { const o = this.meetOf(this.mediator(a[0], a[1]), this.mediator(a[1], a[2])); return this.through(o, a[0]); }
            if (typeof a[1] !== 'number') return this.through(a[0], a[1]);
            const [n, d] = this.number(a[1]);
            return this.circle(a[0], [this.square(n), this.square(d)], this.moved(a[0], [[[one, this.n(0), one], [n, d]]]));
        }
        case 'compass': return this.circle(a[0], this.quadrance(a[1], a[2]), this.moved(a[0], [[this.vector(a[1], a[2]), [one, one]]]));
        case 'midpoint': return this.middle(a[0], a[1]);
        case 'divide': return this.moved(a[0], [[this.vector(a[0], a[1]), this.number(a[2])]]);
        case 'shift': return this.moved(a[0], [[this.vector(a[1], a[2]), [one, one]]]);
        case 'perpendicular': return this.perpendicular(a[0], a[1]);
        case 'parallel': return this.parallel(a[0], a[1]);
        case 'mediator': return this.mediator(a[0], a[1]);
        case 'bisector': {
            const u = this.vector(a[1], a[0]), v = this.vector(a[1], a[2]);
            return this.lineOf(a[1], this.moved(a[1], [[u, this.length(a[1], a[2])], [v, this.length(a[1], a[0])]]));
        }
        case 'foot': return this.foot(a[0], a[1]);
        case 'tangent': return this.perpendicular(a[0], this.lineOf(a[1].o, a[0]));
        case 'tangents': {
            const m = this.middle(a[0], a[1].o), over = this.circle(m, this.quadrance(m, a[0]), a[0]);
            return this.lineOf(a[0], this.lineCircle(this.radical(over, a[1]), a[1], item.pick ? -1 : 1));
        }
        case 'meet': {
            const [t1, t2] = item.types;
            if (item.known && item.pick) return this.get(item.known);
            if (t1 === 'line' && t2 === 'line') return this.meetOf(a[0], a[1]);
            const line = t1 === 'line' ? a[0] : t2 === 'line' ? a[1] : this.radical(a[0], a[1]), k = t1 === 'line' ? a[1] : a[0];
            return item.known ? this.mirror(this.get(item.known), this.foot(k.o, line)) : this.lineCircle(line, k, item.pick ? -1 : 1);
        }
        case 'reflect': return item.types[1] === 'line' ? this.mirror(a[0], this.foot(a[0], a[1])) : this.mirror(a[0], a[1]);
        case 'rotate': return this.turned(a[1], this.vector(a[1], a[0]), this.turn(a[2]));
        case 'invert': {
            const [n, d] = this.quadrance(a[1].o, a[0]), [k] = a[1].K;   // r^2 / |OP|^2, r^2 = spread / 4 k^2
            return this.moved(a[1].o, [[this.vector(a[1].o, a[0]), [this.mul(this.spread(a[1].K), d), this.mul(this.square(k), n).scale(4n)]]]);
        }
        case 'center': return a[0].o;
        case 'centroid': return this.fromFractions(...[0, 1].map((i) => { const [n, d] = this.sum(a.map((p) => [p[i], p[2]])); return [n, d.scale(3n)]; }));
        case 'circumcenter': return this.meetOf(this.mediator(a[0], a[1]), this.mediator(a[1], a[2]));
        case 'orthocenter': return this.meetOf(this.perpendicular(a[2], this.lineOf(a[0], a[1])), this.perpendicular(a[0], this.lineOf(a[1], a[2])));
        case 'incenter': {   // where two of the lines that halve the angles meet
            const halves = (p, q, r) => this.lineOf(q, this.moved(q, [[this.vector(q, p), this.length(q, r)], [this.vector(q, r), this.length(q, p)]]));
            return this.meetOf(halves(a[1], a[0], a[2]), halves(a[0], a[1], a[2]));
        }
        default: return fail(`${item.kind} has no exact form`);
        }
    }
    /** A number as it was written, as a fraction of whole ones. */
    number(x) {
        for (let d = 1; d <= 1000; d++) if (Math.abs(x * d - Math.round(x * d)) < 1e-12 * Math.max(1, Math.abs(x * d))) return [this.n(Math.round(x * d)), this.n(d)];
        const d = 1e9;
        return [this.n(Math.round(x * d)), this.n(d)];
    }
}
