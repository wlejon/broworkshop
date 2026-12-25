// lib/geometry/relations.js: what can be said of a figure: that points are on one line, that two lengths are the same.
//
//     collinear(P, Q, R, ...)   concyclic(P, Q, R, S, ...)   concurrent(l, m, n, ...)   same(P, Q)
//     parallel(l, m)   perpendicular(l, m)   on(P, k)   tangent(k, l)
//     |AB| = 2 |CD|    |AB|^2 + |BC|^2 = |AC|^2    angle(A, B, C) = 2 angle(D, E, F)    area(A, B, C) = area(D, E, F)
//
// Each relation has two sides: `off(at)`, how far a placement is from it (numbers that are 0 where it holds,
// free of the figure's size), and `exact(X)`, the polynomials that vanish where it holds.

import { asPolynomials, coefficientsIn } from '/lib/algebra/normal.js';
import { closureOf, numeratorDenominator, parse, sub as minus, symbolsOf } from '/lib/algebra/index.js';
import * as G from './plane.js';
import { GeometryError, splitArguments } from './construction.js';
import { NotExact } from './exact.js';

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const centred = (ps) => { const o = [0, 1].map((i) => ps.reduce((s, p) => s + p[i], 0) / ps.length), size = Math.max(...ps.map((p) => G.dist(p, o))) || 1; return ps.map((p) => [(p[0] - o[0]) / size, (p[1] - o[1]) / size]); };
/** How great a placement is: the widest distance between its points. */
export function sizeOf(at) {
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const v of at.values()) for (const p of !v ? [] : v.o ? [[v.o[0] - v.r, v.o[1] - v.r], [v.o[0] + v.r, v.o[1] + v.r]] : Array.isArray(v) && !Array.isArray(v[0]) ? [v] : []) { lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])]; }
    return Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) || 1;
}
function determinant(m) {
    if (m.length === 1) return m[0][0];
    return m[0].reduce((s, v, j) => s + (v ? (j % 2 ? -1 : 1) * v * determinant(m.slice(1).map((r) => r.filter((_, k) => k !== j))) : 0), 0);
}
function exactDeterminant(X, m) {
    if (m.length === 1) return m[0][0];
    return m[0].reduce((s, v, j) => (v.isZero() ? s : X.add(s, X.mul(v, exactDeterminant(X, m.slice(1).map((r) => r.filter((_, k) => k !== j)))).scale(j % 2 ? -1n : 1n))), X.n(0));
}

/** The relations with a name: what they take, how many at least, and both sides. */
const NAMED = {
    collinear: {
        takes: 'point', least: 3, says: (n) => `${list(n)} are on one line`,
        off(ps) { const q = centred(ps); let far = [q[0], q[1]]; for (const a of q) for (const b of q) if (G.dist(a, b) > G.dist(...far)) far = [a, b]; return q.map((p) => G.cross(G.sub(far[1], far[0]), G.sub(p, far[0]))); },
        exact: (X, ps) => ps.slice(2).map((p) => exactDeterminant(X, [ps[0], ps[1], p])),
    },
    concyclic: {
        takes: 'point', least: 4, says: (n) => `${list(n)} are on one circle`,
        // Three on one line have no circle, and the determinant would not tell.
        off(ps) { const q = centred(ps), row = ([x, y]) => [x * x + y * y, x, y, 1]; if (Math.abs(G.cross(G.sub(q[1], q[0]), G.sub(q[2], q[0]))) < 1e-7) return null; return q.slice(3).map((p) => determinant([q[0], q[1], q[2], p].map(row))); },
        exact: (X, ps) => ps.slice(3).map((p) => exactDeterminant(X, [ps[0], ps[1], ps[2], p].map(([x, y, z]) => [X.add(X.square(x), X.square(y)), X.mul(x, z), X.mul(y, z), X.square(z)]))),
    },
    concurrent: {
        takes: 'line', least: 3, says: (n) => `${list(n)} meet in one point`,
        off: (ls, at) => { const s = sizeOf(at), p = ls[0].p; if (Math.abs(ls[0].a * ls[1].b - ls[0].b * ls[1].a) < 1e-7) return null; return ls.slice(2).map((l) => determinant([ls[0], ls[1], l].map((m) => [m.a, m.b, G.offset(m, p) / s]))); },
        exact: (X, ls) => ls.slice(2).map((l) => exactDeterminant(X, [ls[0], ls[1], l])),
    },
    parallel: { takes: 'line', least: 2, most: 2, says: (n) => `${n[0]} is parallel to ${n[1]}`, off: ([l, m]) => [l.a * m.b - l.b * m.a], exact: (X, [l, m]) => [X.sub(X.mul(l[0], m[1]), X.mul(l[1], m[0]))] },
    perpendicular: { takes: 'line', least: 2, most: 2, says: (n) => `${n[0]} is at right angles to ${n[1]}`, off: ([l, m]) => [l.a * m.a + l.b * m.b], exact: (X, [l, m]) => [X.add(X.mul(l[0], m[0]), X.mul(l[1], m[1]))] },
    same: { takes: 'point', least: 2, most: 2, says: (n) => `${n[0]} and ${n[1]} are the same point`, off: ([p, q], at) => { const s = sizeOf(at); return [(p[0] - q[0]) / s, (p[1] - q[1]) / s]; }, exact: (X, [p, q]) => X.vector(p, q).slice(0, 2) },
    on: {
        least: 2, most: 2, says: (n) => `${n[0]} is on ${n[1]}`,
        off: ([p, k], at) => [(k.o ? G.dist(p, k.o) - k.r : G.offset(k, p)) / sizeOf(at)],
        exact: (X, [p, k]) => [k.K ? X.add(X.mul(k.K[0], X.add(X.square(p[0]), X.square(p[1]))), X.mul(k.K[1], p[0], p[2]), X.mul(k.K[2], p[1], p[2]), X.mul(k.K[3], p[2], p[2])) : X.add(X.mul(k[0], p[0]), X.mul(k[1], p[1]), X.mul(k[2], p[2]))],
    },
    tangent: {
        least: 2, most: 2, says: (n) => `${n[0]} touches ${n[1]}`,
        off([k, l], at) {
            const s = sizeOf(at);
            if (!k.o) [k, l] = [l, k];
            if (!l.o) return [(Math.abs(G.offset(l, k.o)) - k.r) / s];
            const d = G.dist(k.o, l.o), out = d - k.r - l.r, in_ = d - Math.abs(k.r - l.r);
            return [(Math.abs(out) < Math.abs(in_) ? out : in_) / s];
        },
        exact(X, [k, l]) {
            if (!k.K) [k, l] = [l, k];
            const [k0, d, e] = k.K, S = X.spread(k.K);
            if (!l.K) return [X.sub(X.square(X.sub(X.add(X.mul(l[0], d), X.mul(l[1], e)), X.mul(k0, l[2]).scale(2n))), X.mul(S, X.add(X.square(l[0]), X.square(l[1]))))];
            const [m0, g, h] = l.K, T = X.spread(l.K), gap = X.add(X.square(X.sub(X.mul(d, m0), X.mul(g, k0))), X.square(X.sub(X.mul(e, m0), X.mul(h, k0)))), a = X.mul(S, X.square(m0)), b = X.mul(T, X.square(k0));
            return [X.sub(X.square(X.sub(gap, X.add(a, b))), X.mul(a, b).scale(4n))];
        },
    },
};
export const RELATIONS = Object.keys(NAMED);

/** The points in "AB", "A B" or "A, B". */
function pointsIn(g, text, wanted) {
    const parts = text.split(/[\s,]+/).filter(Boolean), isPoint = (n) => g.by.get(n)?.type === 'point';
    if (parts.length === wanted && parts.every(isPoint)) return parts;
    if (parts.length === 1) {   // letters side by side
        const go = (rest, k) => { if (!k) return rest ? null : []; for (let i = rest.length; i > 0; i--) { const n = rest.slice(0, i); if (isPoint(n)) { const more = go(rest.slice(i), k - 1); if (more) return [n, ...more]; } } return null; };
        const found = go(parts[0], wanted);
        if (found) return found;
    }
    throw new GeometryError(`"${text}" does not name ${wanted === 2 ? 'two' : 'three'} points that are there`);
}

/** Measures in a text, each a symbol: { expr, parts: [{ kind, args, sym }] }. Kinds are length, radius, area and angle. */
function measured(g, text) {
    const parts = [], put = (kind, args) => { const key = `${kind} ${args.join(' ')}`, old = parts.find((p) => p.key === key); if (old) return ` ${old.name} `; parts.push({ kind, args, key, name: `m_${parts.length + 1}` }); return ` m_${parts.length} `; };
    const rest = text.replace(/\|([^|]+)\|/g, (_, s) => put('length', pointsIn(g, s, 2))).replace(/\b(angle|area|dist|radius)\s*\(([^()]*)\)/g, (_, kind, s) => {
        if (kind === 'radius') { if (g.get(s.trim()).type !== 'circle') throw new GeometryError(`${s} is no circle`); return put('radius', [s.trim()]); }
        return kind === 'dist' ? put('length', pointsIn(g, s, 2)) : put(kind, pointsIn(g, s, 3));
    });
    let expr;
    try { expr = parse(rest); } catch (error) { throw new GeometryError(`"${text}" cannot be read: ${error.reason || error.message}`); }
    for (const p of parts) p.sym = parse(p.name);
    const strange = [...symbolsOf(expr)].find((s) => !parts.some((p) => p.sym === s));
    if (strange) throw new GeometryError(`${strange} is no measure: write |AB|, angle(A, B, C), area(A, B, C) or radius(k)`);
    return { expr, parts };
}
const amountOf = ({ kind, args }, at) => {
    const v = args.map((a) => at.get(a));
    if (v.some((p) => !p)) return NaN;
    return kind === 'length' ? G.dist(...v) : kind === 'radius' ? v[0].r : kind === 'area' ? Math.abs(G.area(...v)) : G.angle(...v);
};
const says = (text) => text.replace(/\s+/g, ' ').replace(/angle\(([^()]*)\)/g, (_, s) => `\u2220${s.replace(/[\s,]+/g, '')}`).replace(/area\(([^()]*)\)/g, (_, s) => `area ${s.replace(/[\s,]+/g, '')}`).replace(/\*/g, '\u00b7');

/** An expression of measures, to be shown: { text, value(at) }. */
export function measure(g, text) {
    const { expr, parts } = measured(g, text), f = closureOf(expr, parts.map((p) => p.sym));
    return { text: says(text), angle: parts.length > 0 && parts.every((p) => p.kind === 'angle'), value: (at) => f(...parts.map((p) => amountOf(p, at))) };
}

/** A relation from its text: { text, says, off(at), exact(X, sides), absolute, patterns }. */
export function readRelation(g, text) {
    const call = /^(\w+)\s*\((.*)\)$/.exec(text.trim()), rule = call && Object.hasOwn(NAMED, call[1]) && !/=/.test(text) ? NAMED[call[1]] : null;
    if (!rule) return equality(g, text);
    const names = splitArguments(call[2]).map((a) => g.argument(a)), types = names.map((n) => g.get(n).type);
    if (names.length < rule.least || names.length > (rule.most || 40)) throw new GeometryError(`${call[1]} takes ${rule.most ? 'two' : `${rule.least} or more`} things`);
    if (rule.takes && types.some((t) => t !== rule.takes)) throw new GeometryError(`${call[1]} is said of ${rule.takes}s`);
    if (call[1] === 'on' && !(types[0] === 'point' && (types[1] === 'line' || types[1] === 'circle'))) throw new GeometryError('on takes a point and a line or circle');
    if (call[1] === 'tangent' && !(types.includes('circle') && types.every((t) => t === 'line' || t === 'circle'))) throw new GeometryError('tangent takes a circle and a line or another circle');
    if (new Set(names).size < names.length) throw new GeometryError('the same is named twice');
    return {
        text: text.trim(), kind: call[1], names, says: rule.says(names), absolute: false,
        off(at) { const v = names.map((n) => at.get(n)); return v.every(Boolean) ? rule.off(v, at) : null; },
        exact: (X) => rule.exact(X, names.map((n) => X.get(n))),
    };
}

function equality(g, text) {
    const { expr, parts } = measured(g, text);
    if (expr.k !== 'rel' || expr.name !== '=') throw new GeometryError(`"${text}" is no relation: write ${RELATIONS.slice(0, 3).join('(...), ')}(...), or an equation such as |AB| = |CD|`);
    const angles = parts.filter((p) => p.kind === 'angle'), syms = parts.map((p) => p.sym);
    if (angles.length && angles.length < parts.length) throw new GeometryError('angles cannot be compared with lengths');
    if (!parts.length) throw new GeometryError('there is no measure in it');
    const [l, r] = expr.args.map((e) => closureOf(e, syms));
    const base = { text: text.trim(), kind: 'equality', names: [...new Set(parts.flatMap((p) => p.args))], says: says(text), absolute: false,
        off(at) { const v = parts.map((p) => amountOf(p, at)), a = l(...v), b = r(...v); return Number.isFinite(a) && Number.isFinite(b) ? [(a - b) / (angles.length ? 180 : Math.max(Math.abs(a), Math.abs(b), 1e-300))] : null; } };
    return angles.length ? angular(expr, parts, base) : metric(expr, parts, base);
}

// ---- Lengths and areas ----

const weight = { length: 1, radius: 1, area: 2 };
function metric(expr, parts, base) {
    const top = numeratorDenominator(minus(expr.args[0], expr.args[1]))[0], found = asPolynomials([top], parts.map((p) => p.sym));
    if (!found) return { ...base, exact() { throw new NotExact('it is no polynomial in the measures'); } };
    let terms = found[0].p.t.map(({ e, c }) => ({ e: e.slice(), c }));
    const degrees = new Set(terms.map(({ e }) => e.reduce((s, k, i) => s + k * weight[parts[i].kind], 0)));
    base.absolute = degrees.size > 1;
    // Two things that are not below 0 are the same exactly when their squares are.
    if (terms.length === 2 && terms[0].c * terms[1].c < 0n && terms.some(({ e }) => e.some((k) => k % 2))) terms = terms.map(({ e, c }) => ({ e: e.map((k) => 2 * k), c: c < 0n ? -c * c : c * c }));
    const even = terms.every(({ e }) => e.every((k) => k % 2 === 0));
    return { ...base, exact(X) {
        const values = parts.map(({ kind, args }) => {
            const v = args.map((a) => X.get(a));
            if (kind === 'length') return even ? X.quadrance(...v) : X.length(...v);
            if (kind === 'radius') { const S = X.spread(v[0].K), k = v[0].K[0].scale(2n); return even ? [S, X.square(k)] : [X.root(S), X.size(k)]; }
            const d = exactDeterminant(X, v), z = X.mul(v[0][2], v[1][2], v[2][2]).scale(2n);
            return even ? [X.square(d), X.square(z)] : [X.size(d), X.size(z)];
        });
        const step = even ? 2 : 1, most = parts.map((_, i) => Math.max(...terms.map(({ e }) => e[i])) / step), power = (p, k) => { let r = X.n(1); for (let i = 0; i < k; i++) r = X.mul(r, p); return r; };
        return [terms.reduce((s, { e, c }) => X.add(s, values.reduce((t, [n, d], i) => X.mul(t, power(n, e[i] / step), power(d, most[i] - e[i] / step)), X.n(1)).scale(c)), X.n(0))];
    } };
}

// ---- Angles ----

/** Sums of angles, as the argument of a product of complex numbers: exact for angles between lines, that is up to 180 degrees. */
function angular(expr, parts, base) {
    let rest = minus(expr.args[0], expr.args[1]);
    const factors = [];
    for (const p of parts) { const c = coefficientsIn(rest, p.sym); if (!c || c.length > 2 || (c[1] && c[1].k !== 'num')) return { ...base, exact() { throw new NotExact('angles can only be added and taken so many times'); } }; factors.push(c[1] ? c[1].v : null); rest = c[0] || parse('0'); }
    const all = factors.filter(Boolean), whole = all.reduce((l, q) => l * q.d / gcd(l, q.d), 1n), times = factors.map((q) => (q ? Number(q.n * (whole / q.d)) : 0)), constant = rest.k === 'num' ? rest.v.toNumber() * Number(whole) : NaN;
    /** Which way round each angle goes, the first taken as positive. */
    const sides = (at) => { const s = parts.map(({ args }) => { const [p, q, r] = args.map((a) => at.get(a)); return Math.sign(G.cross(G.sub(p, q), G.sub(r, q))); }), first = s.find((v) => v) || 1; return s.map((v) => (v * first < 0 ? -1 : 1)); };
    return { ...base, sides, exact(X, turns = parts.map(() => 1)) {
        if (!Number.isFinite(constant)) throw new NotExact('the angle is no plain number of degrees');
        const by = ([a, b], [c, d]) => [X.sub(X.mul(a, c), X.mul(b, d)), X.add(X.mul(a, d), X.mul(b, c))];
        // cos and sin of the constant over their common denominator, which is above 0.
        const [[c, cd], [s, sd]] = X.turn(-constant);
        let z = [X.mul(c, sd), X.mul(s, cd)];
        parts.forEach(({ args }, i) => {
            const [p, q, r] = args.map((a) => X.get(a)), u = X.vector(q, p), v = X.vector(q, r), dot = X.add(X.mul(u[0], v[0]), X.mul(u[1], v[1])), cross = X.sub(X.mul(u[0], v[1]), X.mul(u[1], v[0]));
            const w = [dot, times[i] * turns[i] < 0 ? cross.negated() : cross];
            for (let k = 0; k < Math.abs(times[i]); k++) z = by(z, w);
        });
        return [z[1]];
    } };
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
