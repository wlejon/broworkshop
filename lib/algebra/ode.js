// lib/algebra/ode.js: ordinary differential equations.
//
// The equation holds y(x) and its derivatives: parse("y'' + y = x", { functions: { y: 'x' } }).
// Every solution is put back into it; the result says how that went.

import {
    MINUS, ONE, ZERO, add, coefficient, cos, dummy, ex, exp, fn, has, isConstant, isReal, log, mul, neg, num, pow, rel, sin, some, sub, subs, sym, symbolsOf,
} from './core.js';
import { coefficientsIn, factorList, normal } from './normal.js';
import { diff, reIm } from './functions.js';
import { solvePolynomial } from './polysolve.js';
import { costOf, isZero, simplify, verdict, weakest } from './simplify.js';
import { integrate } from './integrate.js';
import { solve, solveSystem } from './solve.js';
import { Matrix, matrix } from './matrix.js';

const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError) return null; throw error; } };
/** The integral of f by x, or null when it is not found in closed form. */
const integral = (f, x) => { const r = integrate(f, x); return r.found && r.check.status !== 'refuted' ? r.value : null; };
/** Logarithms in an exponent as they are in e^(k log u + rest) = u^k e^rest, tidied. */
const expOf = (e) => simplify(exp(simplify(e)));

/** The unknown function of an equation: [y(x), x, order]. */
function unknownIn(e) {
    let f = null, order = 0;
    some(e, (g) => {
        const isD = g.k === 'fn' && g.name === 'D', y = isD ? g.args[0] : g;
        if (y.k !== 'fn' || y.args.length !== 1 || y.args[0].k !== 'sym') return false;
        if (isD || (f === null && unknown(y))) { f = y; if (isD) order = Math.max(order, Number(g.args[2].v.n)); }
        return false;
    });
    return f && [f, f.args[0], order];
}
const unknown = (y) => { try { return diff(y, y.args[0]).name === 'D'; } catch { return false; } };

/**
 * dsolve(equation, y?, { at }): y an expression such as y(x) (found when left out), `at` conditions
 * [[order, x0, value], ...] or { 'y(0)': 1, "y'(0)": 0 }.
 *   { value: y in x and the constants C1, C2, ... (or null), implicit: a relation, kind, constants, check, y, work }
 * `work` holds what was found on the way, by the class it was solved as (see steps/ode.js).
 */
export function dsolve(equation, y, { at } = {}) {
    const e = ex(equation), f = e.k === 'rel' ? sub(e.args[0], e.args[1]) : e;
    if (y === undefined || (y && !y.k)) { if (y && !y.k) at = y.at; const u = unknownIn(f); if (!u) throw new TypeError('no unknown function was found in the equation'); y = u[0]; }
    const x = y.args[0];
    let n = 0;
    some(f, (g) => { if (g.k === 'fn' && g.name === 'D' && g.args[0] === y) n = Math.max(n, Number(g.args[2].v.n)); return false; });
    if (!n) throw new TypeError(`the equation has no derivative of ${y}`);
    const Y = Array.from({ length: n + 1 }, (_, i) => dummy(`y${i}`)), names = Y.map((s, i) => [i ? fn('D', y, x, num(i)) : y, s]), g = subs(f, names), ctx = { x, Y, n, g };
    const conditions = at ? readConditions(at, y) : null, checks = [];
    for (const way of n === 1 ? FIRST : HIGHER) {
        const found = guard(() => way(ctx));
        if (!found) continue;
        for (const s of found) {
            const r = { kind: s.kind, constants: [], y, work: s.work };
            if (s.implicit) {   // G(x, y) = C, held against G_x + G_y y' = 0
                r.value = null;
                r.constants = [C(1)];
                r.implicit = rel('=', s.implicit.at(Y[0], y), C(1));
                r.check = verdict(holdsImplicitly(s.implicit, ctx), 'the total derivative is 0 by the equation');
            } else {
                r.value = simplify(s.value);
                r.constants = [...symbolsOf(r.value)].filter((c) => c === C(1) || /^C\d+$/.test(c.name));
                r.check = holdsFor(r.value, ctx);
            }
            if (r.check.status === 'refuted') continue;
            checks.push(r);
        }
        if (checks.length) break;
    }
    if (!checks.length) return { value: null, kind: null, check: { status: 'unchecked', how: 'the equation is of no kind known here' } };
    const best = checks[0];
    if (checks.length > 1) best.others = checks.slice(1);
    return conditions ? withConditions(checks, conditions, ctx, y) : best;
}
const C = (i) => sym(`C${i}`);

function holdsFor(value, { x, Y, g }) {
    const pairs = Y.map((s, i) => [s, diff(value, x, i)]), z = guard(() => isZero(g.at(pairs)));
    if (!z) return { status: 'unchecked', how: 'it could not be put into the equation' };
    if (z.zero === false && z.holds > 0) return { status: 'sampled', how: `it holds on one branch, not for ${JSON.stringify(z.at)}` };
    return verdict(z, 'put into the equation');
}
function holdsImplicitly(G, { x, Y, g }) {
    const slope = neg(mul(diff(G, x), pow(diff(G, Y[0]), MINUS)));
    return isZero(g.at(Y[1], slope));
}

// ---- Conditions ----

function readConditions(at, y) {
    if (Array.isArray(at)) return at.map(([k, a, b]) => [k, ex(a), ex(b)]);
    return Object.entries(at).map(([key, v]) => {
        const m = /^\s*([A-Za-z]\w*)('*)\((.*)\)\s*$/.exec(key);
        if (!m || m[1] !== y.name) throw new TypeError(`a condition is written ${y.name}(0) or ${y.name}'(0), not ${key}`);
        return [m[2].length, ex(m[3]), ex(v)];
    });
}
function withConditions(list, conditions, ctx, y) {
    for (const s of list) {
        const eqs = conditions.map(([k, a, b]) => (s.implicit ? (k ? ZERO : sub(s.implicit.args[0].at([[y, b], [ctx.x, a]]), C(1))) : sub(diff(s.value, ctx.x, k).at(ctx.x, a), b)));
        let m = null;
        if (s.constants.length === 1) { const r = guard(() => solve(eqs.find((e) => has(e, s.constants[0])) || ZERO, s.constants[0])); if (r && r.value.length) m = new Map([[s.constants[0], r.value[0]]]); } else {
            const r = guard(() => solveSystem(eqs, s.constants)); if (r && r.value.length) m = r.value[0];
        }
        if (!m) continue;
        const pairs = [...m], left = s.constants.filter((c) => !m.has(c) || m.get(c) === c);
        const found = { conditions, constantsAre: pairs };
        if (s.implicit) return { ...s, ...found, implicit: s.implicit.at(pairs), constants: left };
        const value = simplify(s.value.at(pairs));
        const held = conditions.map(([k, a, b]) => verdict(isZero(sub(diff(value, ctx.x, k).at(ctx.x, a), b)), 'put into the conditions'));
        const check = weakest([holdsFor(value, ctx), ...held]);
        if (check.status !== 'refuted') return { ...s, ...found, general: s.value, value, constants: left, check, others: undefined };
    }
    return { value: null, kind: list[0].kind, general: list[0], check: { status: 'unchecked', how: 'the constants could not be found from the conditions' } };
}

// ---- First order: y' = h(x, y) ----

const slopes = ({ g, Y }) => { const r = solve(g, Y[1]); return r.value; };
/** Solve G(x, y) = C for y where that is easy, else leave it. */
function explicit(G, { Y }, kind, work) {
    const c = C(1), t = dummy('y'), out = [], F = sub(G.at(Y[0], t), c);
    const r = guard(() => solve(F, t));
    if (r && r.value.length && r.complete) for (const v of r.value) {
        out.push({ value: renamed(r.integer ? v.at(r.integer, ZERO) : v), kind, work: { ...work, G, y: Y[0] } });
    }
    return out.length ? out : [{ implicit: G, kind, work: { ...work, G, y: Y[0] } }];
}
/** With log(C1) for C1 where that is shorter: e^(x + C1) as C1 e^x. */
function renamed(v) {
    const w = simplify(v.at(C(1), log(C(1)))), u = simplify(v);
    return costOf(w) < costOf(u) ? w : u;
}

const FIRST = [
    function linear(ctx) {   // y' + p y = q
        const { x, Y: [y] } = ctx, out = [];
        for (const h of slopes(ctx)) {
            const c = coefficientsIn(h, y);
            if (!c || c.length > 2) return null;
            const p = neg(c[1] || ZERO), P = integral(p, x);
            if (P === null) return null;
            const m = expOf(P), G = integral(simplify(mul(c[0] || ZERO, m)), x);
            if (G === null) return null;
            out.push({ value: mul(add(G, C(1)), pow(m, MINUS)), kind: 'linear, first order', work: { p, q: c[0] || ZERO, P, m, G } });
        }
        return out.length ? out : null;
    },
    function separable(ctx) {   // y' = a(x) b(y)
        const { x, Y: [y] } = ctx, out = [];
        for (const h of slopes(ctx)) {
            const { c, factors } = factorList(h);
            let a = c, b = ONE;
            for (const [f, k] of factors) { if (!has(f, y)) a = mul(a, pow(f, num(k))); else if (!has(f, x)) b = mul(b, pow(f, num(k))); else return null; }
            const A = integral(a, x), B = integral(pow(b, MINUS), y);
            if (A === null || B === null) return null;
            out.push(...explicit(simplify(sub(B, A)), ctx, 'separable', { a, b, A, B }));
        }
        return out.length ? out : null;
    },
    function bernoulli(ctx) {   // y' = p y + q y^n: by u = y^(1 - n)
        const { x, Y: [y] } = ctx;
        for (const h of slopes(ctx)) {
            const by = new Map();
            for (const t of (normal(h).k === 'add' ? normal(h).args : [h])) {
                let k = ZERO;
                const rest = [];
                for (const f of t.k === 'mul' ? t.args : [t]) { const [b, p] = f.k === 'pow' ? f.args : [f, ONE]; if (b === y && !has(p, y)) k = add(k, p); else rest.push(f); }
                if (rest.some((r) => has(r, y))) return null;
                by.set(k, add(by.get(k) || ZERO, mul(rest)));
            }
            const n = [...by.keys()].find((k) => k !== ONE);
            if (by.size !== 2 || !by.has(ONE) || n === undefined || n === ZERO) return null;
            const m = sub(ONE, n), P = integral(mul(num(-1), m, by.get(ONE)), x);
            if (P === null) return null;
            const e = expOf(P), G = integral(simplify(mul(m, by.get(n), e)), x);
            if (G === null) return null;
            const u = mul(add(G, C(1)), pow(e, MINUS)), v = pow(u, pow(m, MINUS)), work = { p: by.get(ONE), q: by.get(n), n, m: e, G, u };
            return (m.k === 'num' && m.v.n % 2n === 0n ? [v, neg(v)] : [v]).map((value) => ({ value, kind: 'Bernoulli', work }));
        }
        return null;
    },
    function exact(ctx) {   // M + N y' = 0, with a factor of x or of y alone where one helps
        const { x, Y: [y, d], g } = ctx, c = coefficientsIn(g, d);
        if (!c || c.length !== 2) return null;
        let [M, N] = c;
        const off = normal(sub(diff(M, y), diff(N, x))), work = { M, N, factor: ONE };
        if (off !== ZERO) {
            const a = simplify(mul(off, pow(N, MINUS))), b = simplify(mul(num(-1), off, pow(M, MINUS)));
            const P = !has(a, y) ? integral(a, x) : !has(b, x) ? integral(b, y) : null;
            if (P === null) return null;
            const m = work.factor = expOf(P);
            M = simplify(mul(M, m)); N = simplify(mul(N, m));
        }
        const A = integral(M, x);
        if (A === null) return null;
        const B = integral(simplify(sub(N, diff(A, y))), y);
        return B === null ? null : explicit(simplify(add(A, B)), ctx, 'exact', { ...work, M2: M, N2: N, A, B });
    },
    function homogeneous(ctx) {   // y' = h(y / x): by y = v x
        const { x, Y: [y] } = ctx, out = [], v = dummy('v');
        for (const h of slopes(ctx)) {
            const r = simplify(normal(h.at(y, mul(v, x))));
            if (has(r, x)) return null;
            const B = integral(simplify(pow(sub(r, v), MINUS)), v);
            if (B === null) return null;
            out.push(...explicit(simplify(sub(B.at(v, mul(y, pow(x, MINUS))), log(x))), ctx, 'homogeneous in x and y', { h: r, B, v }));
        }
        return out.length ? out : null;
    },
    function line(ctx) {   // y' = h(a x + b y + c): by u = a x + b y
        const { x, Y: [y] } = ctx, u = dummy('u');
        for (const h of slopes(ctx)) {
            const a = guard(() => simplify(mul(diff(h, x), pow(diff(h, y), MINUS))));
            if (!a || has(a, x) || has(a, y)) return null;
            const r = simplify(h.at(y, sub(u, mul(a, x))));
            if (has(r, x)) return null;
            const B = integral(simplify(pow(add(a, r), MINUS)), u);
            return B === null ? null : explicit(simplify(sub(B.at(u, add(y, mul(a, x))), x)), ctx, 'by u = y + a x', { h: r, a, B, u });
        }
        return null;
    },
    function riccati(ctx) {   // y' = q0 + q1 y + q2 y^2: by y = -u' / (q2 u)
        const { x, Y: [y] } = ctx;
        for (const h of slopes(ctx)) {
            const q = coefficientsIn(h, y);
            if (!q || q.length !== 3) return null;
            const Y2 = [dummy('u0'), dummy('u1'), dummy('u2')], a = add(q[1], mul(diff(q[2], x), pow(q[2], MINUS)));
            const g = add(Y2[2], neg(mul(a, Y2[1])), mul(q[2], q[0], Y2[0])), r = linearEquation({ x, Y: Y2, n: 2, g });
            if (!r) return null;
            const u = r[0].value.at([[C(1), ONE], [C(2), C(1)]]);
            return [{ value: mul(num(-1), diff(u, x), pow(mul(q[2], u), MINUS)), kind: 'Riccati', work: { q, a, u, inner: r[0] } }];
        }
        return null;
    },
];

// ---- Higher order ----

/** Linear equations with constant coefficients, or a_k x^k, and any right side that can be integrated. */
function linearEquation({ x, Y, n, g }) {
    const c = [];
    let rest = g;
    for (const s of Y) {
        const k = coefficientsIn(rest, s);
        if (!k || k.length > 2 || (k[1] && Y.some((u) => has(k[1], u)))) return null;
        c.push(k[1] || ZERO);
        rest = k[0] || ZERO;
    }
    let right = neg(rest), kind = 'linear, constant coefficients', t = x, back = x;
    const given = c.slice();
    let a = c.map((k) => normal(mul(k, pow(c[n], MINUS))));
    right = normal(mul(right, pow(c[n], MINUS)));
    if (a.some((k) => has(k, x))) {   // Cauchy and Euler: x = e^t
        const e = a.map((k, i) => normal(mul(k, pow(x, num(n - i)))));
        if (e.some((k) => has(k, x))) return null;
        // x^k y^(k) = D (D - 1) ... (D - k + 1) y
        const s = dummy('s'), p = add(e.map((k, i) => mul(k, ...Array.from({ length: i }, (_, j) => sub(s, num(j))))));
        a = coefficientsIn(p, s);
        t = dummy('t', { real: true }); back = log(x);
        right = simplify(mul(right, pow(x, num(n))).at(x, exp(t)));
        kind = 'linear, of Cauchy and Euler';
    }
    const s = dummy('r'), characteristic = add(a.map((k, i) => mul(k, pow(s, num(i))))), { roots, complete } = solvePolynomial(characteristic, s);
    if (!complete) return null;
    const basis = [];
    for (const { root, multiplicity } of roots) for (let k = 0; k < multiplicity; k++) {
        const by = pow(t, num(k)), parts = isReal(root) ? null : reIm(root);
        if (!parts || parts[1] === ZERO) { basis.push(mul(by, exp(mul(root, t)))); continue; }
        // A pair of conjugates, taken once: by the cosine and the sine.
        const mate = roots.some((r) => normal(sub(add(r.root, root), mul(num(2), parts[0]))) === ZERO);
        if (!mate) { basis.push(mul(by, exp(mul(root, t)))); continue; }
        const minus = coefficient(parts[1].k === 'add' ? parts[1].args[0] : parts[1])[0].n < 0n;
        basis.push(mul(by, exp(mul(parts[0], t)), minus ? sin(mul(neg(parts[1]), t)) : cos(mul(parts[1], t))));
    }
    let particular = ZERO;
    if (right !== ZERO) {
        // y = the sum over roots, one after the other: (D - r) u = f gives u = e^(r t) times the integral of e^(-r t) f.
        const all = roots.flatMap(({ root, multiplicity }) => new Array(multiplicity).fill(root));
        particular = right;
        for (const r of all) {
            const G = integral(simplify(mul(exp(neg(mul(r, t))), particular)), t);
            if (G === null) { particular = variation(basis, right, t); break; }
            particular = simplify(mul(exp(mul(r, t)), G));
        }
        if (particular === null) return null;
        if (!isReal(particular)) { const p = reIm(particular.at(t, dummyReal)); if (p) particular = simplify(p[0]).at(dummyReal, t); }
    }
    const value = add(particular, ...basis.map((b, i) => mul(C(i + 1), b)));
    return [{ value: value.at(t, back), kind, work: { given, right: neg(rest), characteristic, r: s, roots, basis: basis.map((b) => b.at(t, back)), particular: simplify(particular.at(t, back)) } }];
}
const dummyReal = dummy('t', { real: true });
/** Variation of constants, by the Wronskian. */
function variation(basis, right, t) {
    const n = basis.length, W = Matrix.of(n, n, (i, j) => diff(basis[j], t, i)), w = simplify(W.det());
    const parts = basis.map((b, j) => {
        const top = Matrix.of(n, n, (i, k) => (k === j ? (i === n - 1 ? right : ZERO) : W.at(i, k))).det(), I = integral(simplify(mul(top, pow(w, MINUS))), t);
        return I === null ? null : mul(b, I);
    });
    return parts.every(Boolean) ? add(parts) : null;
}
const HIGHER = [
    linearEquation,
    function reduced(ctx) {   // no y: an equation of lower order for y'
        const { x, Y, n, g } = ctx, low = Y.findIndex((s) => has(g, s));
        if (low < 1) return null;
        const u = fn('u', x), m = n - low, r = dsolve(g.at(Y.slice(low).map((s, i) => [s, i ? fn('D', u, x, num(i)) : u])), u);
        if (!r.value) return null;
        let v = r.value;
        for (let i = 0; i < low; i++) { const V = integral(v, x); if (V === null) return null; v = add(V, C(m + i + 1)); }
        return [{ value: v, kind: `by u = y${"'".repeat(low)}: ${r.kind}`, work: { low, u, inner: r } }];
    },
    function autonomous(ctx) {   // y'' = h(y, y') without x: p = y', y'' = p dp/dy
        const { x, Y, n, g } = ctx;
        if (n !== 2 || has(g, x)) return null;
        const s = dummy('s'), p = fn('p', s), r = dsolve(g.at([[Y[0], s], [Y[1], p], [Y[2], mul(p, fn('D', p, s, ONE))]]), p);
        const out = [];
        for (const one of [r, ...(r.others || [])]) {
            if (!one.value) continue;
            const B = integral(simplify(pow(one.value, MINUS)), s);
            if (B === null) continue;
            const t = dummy('y'), q = guard(() => solve(sub(B.at(s, t), add(x, C(2))), t));
            if (q && q.value.length) for (const v of q.value) out.push({ value: q.integer ? v.at(q.integer, ZERO) : v, kind: 'without x: by p = y\'', work: { inner: one, s, B } });
        }
        return out.length ? out : null;
    },
    function known(ctx) {   // y'' + a y' + b y = 0 with x^k or e^(r x) for one solution
        const { x, Y, n, g } = ctx;
        if (n !== 2) return null;
        const c = [];
        let rest = g;
        for (const s of Y) { const k = coefficientsIn(rest, s); if (!k || k.length > 2) return null; c.push(k[1] || ZERO); rest = k[0] || ZERO; }
        if (rest !== ZERO || c.some((k) => Y.some((s) => has(k, s)))) return null;
        const s = dummy('s');
        for (const make of [(k) => pow(x, k), (k) => exp(mul(k, x))]) {
            const p = normal(mul(add(c.map((k, i) => mul(k, diff(make(s), x, i)))), pow(make(s), MINUS))), list = coefficientsIn(p, s);
            if (!list || list.length < 2 || isConstant(p)) continue;
            for (const { root } of solvePolynomial(p, s).roots.filter((r) => !has(r.root, x) && r.root.k === 'num')) {
                const u = make(root), P = integral(simplify(mul(c[1], pow(c[2], MINUS))), x);
                if (P === null) return null;
                const w = integral(simplify(mul(expOf(neg(P)), pow(u, num(-2)))), x);
                return w === null ? null : [{ value: mul(u, add(C(1), mul(C(2), w))), kind: 'linear: by one solution that was guessed', work: { u, w, slope: simplify(mul(expOf(neg(P)), pow(u, num(-2)))) } }];
            }
        }
        return null;
    },
];

/**
 * y' = A y + b, A a matrix of constants: { value: [y1, y2, ...], check }, with constants C1, C2, ...,
 * or from the values `start` at x = 0.
 */
export function dsolveSystem(A, x, { b, start } = {}) {
    A = matrix(A); x = ex(x);
    const n = A.square(), s = dummy('s', { real: true }), { value: E_, check } = A.exp(s);
    if (!E_) return { value: null, check };
    const c = Matrix.column(Array.from({ length: n }, (_, i) => (start ? ex(start[i]) : C(i + 1))));
    let inner = c;
    if (b) {   // e^(A x) (c + the integral of e^(-A s) b)
        const back = E_.map((e) => e.at(s, neg(s))), f = back.times(Matrix.column(b.map((e) => ex(e).at(x, s)))), parts = f.column(0).map((e) => integral(simplify(e), s));
        if (!parts.every(Boolean)) return { value: null, check: { status: 'unchecked', how: 'the right side could not be integrated' } };
        inner = c.plus(Matrix.column(parts.map((p) => sub(p, p.at(s, ZERO)))));
    }
    const y = E_.times(inner).map((e) => simplify(e.at(s, x))), rule = y.diff(x).minus(A.times(y)).minus(Matrix.column(Array.from({ length: n }, (_, i) => (b ? ex(b[i]) : ZERO))));
    const at0 = y.map((e) => e.at(x, ZERO)).minus(c);
    return { value: y.column(0), check: weakest([rule.isZero(), at0.isZero()].map((v, i) => ({ ...v, how: `${i ? 'at 0' : "y' = A y + b"}: ${v.how}` }))) };
}
