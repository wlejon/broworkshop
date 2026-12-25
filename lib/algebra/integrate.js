// lib/algebra/integrate.js: integrals, indefinite and definite.

import {
    E, HALF, INF, MINUS, ONE, PI, TWO, UNDEF, ZERO, add, coefficient, cos, dummy, ex, exp, factorsIn, fn, has, isInt, isNegInf, isPositive, log,
    mul, neg, num, pow, powerOf, signOf, sin, some, sqrt, sub, subs, symbolsOf,
} from './core.js';
import { coefficientsIn, expand, normal, overAngles, splitFree } from './normal.js';
import { diff } from './functions.js';
import { Q } from './num.js';
import { costOf, isUnknown, isZero, simplify, trigToSums, verdict } from './simplify.js';
import { integrateRational } from './ratint.js';
import { heurisch } from './heurisch.js';
import { evaluate, toNumber, valueOf } from './numeric.js';
import { limit } from './limits.js';
import { HOW, between } from './proofs.js';

const isWave = (e) => e.k === 'fn' && (e.name === 'sin' || e.name === 'cos' || e.name === 'tan');
const linearIn = (u, x) => { const c = coefficientsIn(u, x); return c && c.length === 2 ? c : null; };
const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError) return null; throw error; } };

// ---- Ways to an antiderivative; each answers one or null ----

/** What is known outright: g'(x) h(g(x)) with g linear. */
function table(f, x) {
    if (f === x) return mul(HALF, pow(x, TWO));
    const [b, p] = powerOf(f);
    if (!has(p, x)) {
        const l = linearIn(b, x);
        if (l) return p === MINUS ? mul(log(b), pow(l[1], MINUS)) : mul(pow(b, add(p, ONE)), pow(mul(l[1], add(p, ONE)), MINUS));
    }
    if (f.k === 'pow' && !has(b, x)) {
        const l = linearIn(p, x);
        if (l) return mul(f, pow(mul(l[1], log(b)), MINUS));
    }
    if (f.k !== 'fn' || f.args.length !== 1) return null;
    const u = f.args[0], l = linearIn(u, x);
    if (!l) return null;
    const g = {
        sin: () => neg(cos(u)), cos: () => sin(u), tan: () => neg(log(cos(u))), sinh: () => fn('cosh', u), cosh: () => fn('sinh', u), tanh: () => log(fn('cosh', u)),
        log: () => sub(mul(u, log(u)), u),
        asin: () => add(mul(u, f), sqrt(sub(ONE, pow(u, TWO)))), acos: () => sub(mul(u, f), sqrt(sub(ONE, pow(u, TWO)))),
        atan: () => sub(mul(u, f), mul(HALF, log(add(ONE, pow(u, TWO))))), atanh: () => add(mul(u, f), mul(HALF, log(sub(ONE, pow(u, TWO))))),
        asinh: () => sub(mul(u, f), sqrt(add(ONE, pow(u, TWO)))), acosh: () => sub(mul(u, f), mul(sqrt(sub(u, ONE)), sqrt(add(u, ONE)))),
        erf: () => add(mul(u, f), mul(exp(neg(pow(u, TWO))), pow(sqrt(PI), MINUS))),
        Ei: () => sub(mul(u, f), exp(u)), Si: () => add(mul(u, f), cos(u)), Ci: () => sub(mul(u, f), sin(u)),
        lambertW: () => mul(u, add(f, MINUS, pow(f, MINUS))),
        abs: () => mul(HALF, u, f), sign: () => fn('abs', u), heaviside: () => mul(u, f),
    }[f.name];
    return g ? mul(g(), pow(l[1], MINUS)) : null;
}

/** f = h(u) u' with h(u) free of x otherwise: by the integral of h. */
function substitution(f, x, depth) {
    const seen = new Set(), inner = [];
    const look = (e) => {
        if (seen.has(e) || !has(e, x)) return;
        seen.add(e);
        if (e.k === 'fn') { inner.push(e, ...e.args); }
        if (e.k === 'pow') { inner.push(e.args[0], e.args[1]); if (!isInt(e.args[1])) inner.push(e); }
        e.args.forEach(look);
    };
    look(f);
    const tried = [...new Set(inner)].filter((u) => u !== x && has(u, x) && !linearIn(u, x)).sort((a, b) => costOf(b) - costOf(a));
    for (const u of tried.slice(0, 12)) {
        const du = guard(() => diff(u, x));
        if (!du || du === ZERO) continue;
        const t = dummy('t', isPositive(u) ? { positive: true } : {}), h = guard(() => normal(mul(f, pow(du, MINUS))));
        if (!h) continue;
        const g = inTermsOf(h, u, t, x);
        if (!g || has(g, x)) continue;
        const G = antiderivative(g, t, depth + 1);
        if (G) return G.at(t, u);
    }
    return null;
}
/** h with u written t, also where u stands in other powers of its base. */
function inTermsOf(h, u, t, x) {
    let g = subs(h, [[u, t]]);
    if (!has(g, x)) return g;
    const [b, p] = powerOf(u), [c, r] = coefficient(p);
    if (u.k === 'pow') {   // b^(k p) = t^k
        const m = [];
        some(g, (e) => {
            if (e.k === 'pow' && e.args[0] === b) { const [c2, r2] = coefficient(e.args[1]); if (r2 === r && c2.div(c).isInt()) m.push([e, pow(t, num(c2.div(c)))]); }
            return false;
        });
        g = subs(g, m);
        if (!has(g, x) || r !== ONE || b.k !== 'sym') return g;
    } else if (u.k === 'add') {   // x^2 = t - 1 from t = x^2 + 1, where u is a single power and a constant
        const rest = u.args.filter((a) => has(a, x));
        if (rest.length === 1) { const [cc, power] = splitFree(rest[0], x); return subs(g, [[power, mul(sub(t, sub(u, rest[0])), pow(cc, MINUS))]]); }
    }
    return g;
}

/** Roots of linear expressions, or of quotients of them: t for the root. */
function radical(f, x, depth) {
    let base = null, l = 1n, many = false;
    some(f, (e) => {
        if (e.k === 'pow' && e.args[1].k === 'num' && !isInt(e.args[1]) && has(e.args[0], x)) { if (base && base !== e.args[0]) many = true; base = e.args[0]; l = l * e.args[1].v.d / gcd(l, e.args[1].v.d); }
        return false;
    });
    if (!base || many) return null;
    const c = linearIn(base, x);
    if (c) {
        const t = dummy('t', { positive: true }), root = pow(base, num(Q.of(1n, l))), back = mul(sub(pow(t, num(l)), c[0]), pow(c[1], MINUS));
        const g = normal(mul(f.at(x, back), num(l), pow(t, num(l - 1n)), pow(c[1], MINUS))), G = has(g, x) ? null : antiderivative(g, t, depth + 1);
        return G && G.at(t, root);
    }
    const q = coefficientsIn(base, x);
    if (l !== 2n || !q || q.length !== 3) return null;
    // Euler: k = t - sqrt(a) x, or k = x t + sqrt(c) where a is negative.
    const [q0, q1, a] = q, t = dummy('t'), k = sqrt(base);
    let xt, kt, tx;
    if (signOf(a) !== -1) {
        const s = sqrt(a);
        xt = mul(sub(pow(t, TWO), q0), pow(add(mul(TWO, s, t), q1), MINUS)); kt = sub(t, mul(s, xt)); tx = add(k, mul(s, x));
    } else if (signOf(q0) === 1) {
        const s = sqrt(q0);
        xt = mul(sub(q1, mul(TWO, s, t)), pow(sub(pow(t, TWO), a), MINUS)); kt = add(mul(xt, t), s); tx = mul(sub(k, s), pow(x, MINUS));
    } else return null;
    const mark = dummy('k'), powers = [];
    some(f, (e) => { if (e.k === 'pow' && e.args[0] === base && !isInt(e.args[1])) powers.push([e, pow(mark, num(e.args[1].v.mul(Q.of(2n))))]); return false; });
    const g = subs(f, powers);
    const r = normal(mul(g.at([[x, xt], [mark, kt]]), diff(xt, t))), R = guard(() => integrateRational(r, t));
    return R && R.at(t, tx);
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Quotients of sines and cosines of one angle: t = tan(angle / 2), or simpler where the sign changes of f allow it. */
function weierstrass(f, x) {
    const g = overAngles(f), angles = new Set();
    some(g, (e) => { if (isWave(e) && has(e, x)) angles.add(e.args[0]); return false; });
    if (angles.size !== 1) return null;
    const [u] = angles, l = linearIn(u, x);
    if (!l) return null;
    const S = dummy('s'), C = dummy('c'), r = subs(g, [[sin(u), S], [cos(u), C]]), t = dummy('t');
    if (has(r, x)) return null;
    const same = (a, b) => normal(sub(a, b)) === ZERO, R = (s, c, dt, back) => { const G = guard(() => integrateRational(normal(mul(r.at([[S, s], [C, c]]), dt, pow(l[1], MINUS))), t)); return G && G.at(t, back); };
    const down = pow(add(ONE, pow(t, TWO)), MINUS);
    if (same(r.at([[S, neg(S)], [C, neg(C)]]), r)) {   // even in both together: t = tan
        const h = evenIn(normal(r.at(S, mul(t, C))), C, down);
        if (h) { const G = guard(() => integrateRational(normal(mul(h, down, pow(l[1], MINUS))), t)); if (G) return G.at(t, fn('tan', u)); }
    }
    return R(mul(TWO, t, down), mul(sub(ONE, pow(t, TWO)), down), mul(TWO, down), fn('tan', mul(HALF, u)));
}
/** p with C^2 = c2, when only even powers of C are in it. */
function evenIn(p, C, c2) {
    const h = subs(p, Array.from({ length: 24 }, (_, i) => i - 12).filter((k) => k).map((k) => [pow(C, num(2 * k)), pow(c2, num(k))]));
    return has(h, C) ? null : h;
}

/** u v' = (u v)' - u' v, where u is a logarithm or an inverse function and the rest can be done. */
function byParts(f, x, depth) {
    const fs = factorsIn(f);
    const PARTS = new Set(['log', 'atan', 'asin', 'acos', 'asinh', 'acosh', 'atanh', 'erf', 'erfi', 'Ei', 'Si', 'Ci', 'Li2', 'lambertW']);
    for (const g of fs) {
        const [b, p] = powerOf(g);
        if (b.k !== 'fn' || !PARTS.has(b.name) || !isInt(p) || p.v.n < 1n) continue;
        const rest = mul(fs.filter((h) => h !== g)), V = rest === ONE ? x : antiderivative(rest, x, depth + 2);
        if (!V || some(V, (e) => e.k === 'fn' && (e.name === 'rootsum' || PARTS.has(e.name)) && e !== b)) continue;
        const W = antiderivative(normal(mul(V, diff(g, x))), x, depth + 1);
        if (W) return sub(mul(g, V), W);
    }
    return null;
}

const DEEPEST = 5;
const busy = new Set();
/** Some F with F' = f, not yet checked, or null. */
export function antiderivative(f, x, depth = 0) {
    if (!has(f, x)) return mul(f, x);
    if (depth > DEEPEST || some(f, (e) => isUnknown(e) && has(e, x))) return null;
    const [c, g] = splitFree(f, x);
    if (c !== ONE) { const G = antiderivative(g, x, depth); return G && mul(c, G); }
    if (g.k === 'fn' && g.name === 'piecewise') {
        const parts = g.args.map((a, i) => (i % 2 ? a : antiderivative(a, x, depth + 1)));
        return parts.every(Boolean) ? fn('piecewise', ...parts) : null;
    }
    const direct = table(g, x);
    if (direct) return direct;
    const key = `${g.id}:${x.id}`;
    if (busy.has(key)) return null;
    busy.add(key);
    try {
        const rational = guard(() => integrateRational(g, x));
        if (rational) return rational;
        const wide = expand(g);
        if (wide.k === 'add') {
            const parts = [];
            for (const t of wide.args) { const T = antiderivative(t, x, depth + 1); if (!T) { parts.length = 0; break; } parts.push(T); }
            if (parts.length) return add(parts);
        }
        const waves = some(g, (e) => isWave(e) && has(e, x));
        if (waves) {
            const sums = trigToSums(g);
            if (sums !== g && sums.k === 'add') { const S = antiderivative(sums, x, depth + 1); if (S) return S; }
        }
        for (const way of [() => substitution(g, x, depth), () => (waves ? weierstrass(g, x) : null), () => (depth < 2 ? heurisch(g, x) : null), () => byParts(g, x, depth), () => radical(g, x, depth)]) {
            const G = guard(way);
            if (G) return G;
        }
        return null;
    } finally { busy.delete(key); }
}

// ---- Results ----

/**
 * The integral of f by x: { value, found, check }. When none is found `value` is the
 * integral as it was put and `found` false. The check: that the derivative of the
 * value is f.
 */
export function integrate(f, x, a, b) {
    if (a !== undefined) return definite(f, x, a, b);
    f = ex(f); x = ex(x);
    let left = null;
    const works = (F) => { const r = guard(() => isZero(sub(diff(F, x), f))); return r && r.zero !== false ? r : null; };
    const wanted = [() => antiderivative(f, x), () => antiderivative(simplify(f), x), () => heurisch(overAngles(f), x)];
    for (const way of wanted) {
        const F = guard(way), test = F && works(F);
        if (!test) continue;
        const short = guard(() => simplify(F)), same = short && short !== F && costOf(short) < costOf(F) ? works(short) : null;
        const result = { value: same ? short : F, found: true, check: verdict(same || test, 'the derivative of the value is the integrand') };
        if (result.check.status !== 'unchecked') return result;
        left = left || result;
    }
    return left || { value: fn('integral', f, x), found: false, check: { status: 'unchecked', how: 'no integral was found' } };
}

/** The integral of f from a to b in doubles: tanh and sinh make ends that are singular or endless do no harm. { value, error } */
export function quadrature(f, x, a, b, env = new Map()) {
    const F = (t) => { const v = toNumber(f, new Map([...env, [x, valueOf(t)]])); return Number.isFinite(v) ? v : 0; };
    let g = F, lo = a, hi = b;
    if (a === -Infinity && b === Infinity) { g = (s) => F(s / (1 - s * s)) * (1 + s * s) / (1 - s * s) ** 2; lo = -1; hi = 1; } else if (b === Infinity) {
        g = (s) => F(a + s / (1 - s)) / (1 - s) ** 2; lo = 0; hi = 1;
    } else if (a === -Infinity) { g = (s) => F(b - (1 - s) / s) / (s * s); lo = 0; hi = 1; }
    const half = (hi - lo) / 2, mid = (hi + lo) / 2, at = (t) => {
        const u = Math.PI / 2 * Math.sinh(t), c = Math.cosh(u), s = mid + half * Math.tanh(u);
        if (s <= lo || s >= hi) return 0;
        const v = g(s) * Math.PI / 2 * Math.cosh(t) / (c * c);
        return Number.isFinite(v) ? v : 0;
    };
    let h = 0.5, sum = at(0), last = NaN, value = 0;
    for (let k = 1; k * h < 4; k++) sum += at(k * h) + at(-k * h);
    for (let level = 0; level < 5; level++) {
        value = sum * h * half;
        if (Math.abs(value - last) <= 1e-12 * Math.abs(value)) break;
        if (level === 4) break;
        last = value;
        for (let k = 1; k * h / 2 < 4; k += 2) sum += at(k * h / 2) + at(-k * h / 2);
        h /= 2;
    }
    return { value, error: Math.abs(value - last) };
}

/** Values for the symbols of an integral (but x), a few that suit what is assumed. */
function trials(list, x) {
    const syms = [...new Set(list.flatMap((e) => [...symbolsOf(e)]))].filter((s) => s !== x);
    if (!syms.length) return [new Map()];
    return [1.37, 0.71, 2.23].map((v, r) => new Map(syms.map((s, i) => [s, ex(s.is.integer ? r + i + 1 : (s.is.negative ? -1 : 1) * (v + 0.31 * i))])));
}
/** x^p e^(-c x^q) from 0 to oo, by the gamma function. */
function gammaIntegral(f, x) {
    let p = ZERO, u = null, c = ONE;
    for (const g of factorsIn(f)) {
        const [b, e] = powerOf(g);
        if (!has(g, x)) c = mul(c, g);
        else if (b === x && !has(e, x)) p = add(p, e);
        else if (b === E && !u) u = neg(e); else return null;
    }
    if (!u) return null;
    const [k, w] = splitFree(u, x), [b, q] = powerOf(w);
    if (b !== x || has(q, x) || signOf(k) === -1 || signOf(q) === -1) return null;
    const s = mul(add(p, ONE), pow(q, MINUS));
    return mul(c, fn('gamma', s), pow(mul(q, pow(k, s)), MINUS));
}

/**
 * The integral of f from a to b (oo allowed): { value, found, check, numeric }. By an antiderivative
 * where one is found, held against quadrature: one that jumps inside is noticed and cut where it does. The
 * check is 'proved' where proofs.js shows the antiderivative to be continuous between the ends.
 */
function definite(f, x, a, b) {
    f = ex(f); x = ex(x); a = ex(a); b = ex(b);
    const real = dummy(x.name, { real: true, ...(signOf(a) === 1 || a === ZERO ? { positive: true } : {}) }), g = f.at(x, real), tests = trials([f, a, b], x);
    const values = tests.map((env) => { const lo = isNegInf(a) ? -Infinity : toNumber(a, env), hi = b === INF ? Infinity : toNumber(b, env); return quadrature(f, x, lo, hi, env); });
    const steady = values.every((v) => v.error <= 1e-6 * (1 + Math.abs(v.value)));
    const agrees = (value) => value !== UNDEF && steady && values.every((v, i) => { const z = evaluate(value, new Map([...tests[i]].map(([s, e]) => [s, evaluate(e)])), 80); return z && Math.abs(z[0].toNumber() - v.value) <= 1e-7 * (1 + Math.abs(v.value)) + 10 * v.error; });
    const answer = (value) => ({ value, found: true, numeric: values[0].value, check: agrees(value) ? { status: 'sampled', how: 'the value and quadrature agree' }
        : steady ? { status: 'refuted', how: `quadrature gives ${values[0].value}` } : { status: 'unchecked', how: 'quadrature did not settle' } });
    const known = a === ZERO && b === INF ? guard(() => gammaIntegral(g, real)) : null, options = [];
    let F = null;
    if (known) options.push(answer(simplify(known)));
    if (options[0]?.check.status !== 'sampled') {
        F = integrate(g, real);
        if (F.found) {
            const edge = (p, side) => guard(() => { const plain = finite(p) ? F.value.at(real, p) : null; return plain && plain !== UNDEF && finite(plain) ? plain : limit(F.value, real, p, side).value; });
            const hi = edge(b, '-'), lo = edge(a, '+');
            if (hi && lo && hi !== UNDEF && lo !== UNDEF) {
                const first = answer(simplify(sub(hi, lo)));
                if (first.value !== UNDEF) options.push(first);
                if (first.check.status === 'refuted') {   // it may jump by the same amount some whole number of times
                    const cuts = jumps(F.value, real, a, b);
                    if (cuts) {
                        const total = guard(() => cuts.reduce((s, c) => add(s, limit(F.value, real, c, '-').value, neg(limit(F.value, real, c, '+').value)), sub(hi, lo)));
                        if (total) options.push(answer(simplify(total)));
                    }
                }
            }
        }
    }
    const good = options.find((o) => o.check.status === 'sampled') || options.find((o) => o.check.status === 'unchecked');
    if (good && F && F.found && F.check.status === 'proved') {
        const shown = guard(() => between(F.value, real, a, b));
        if (shown && shown.sure && isZero(sub(shown.value, good.value)).sure && isZero(sub(shown.value, good.value)).zero) good.check = { status: 'proved', how: HOW };
    }
    if (good) return good;
    return { value: fn('integral', f, x, a, b), found: false, numeric: steady ? values[0].value : NaN, check: { status: steady ? 'sampled' : 'unchecked', how: steady ? 'only the number, by quadrature' : 'quadrature did not settle: it may have no value' } };
}
const finite = (e) => !some(e, (p) => p === INF || p === UNDEF);
/** Where tangents in F have their poles between a and b. */
function jumps(F, x, a, b) {
    const lo = isNegInf(a) ? NaN : toNumber(a), hi = toNumber(b), out = new Map();
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
    some(F, (e) => {
        const l = e.k === 'fn' && e.name === 'tan' ? linearIn(e.args[0], x) : null;
        if (!l) return false;
        for (let k = -40; k <= 40; k++) {
            const at = normal(mul(sub(mul(num(Q.of(BigInt(2 * k + 1), 2n)), PI), l[0]), pow(l[1], MINUS))), v = toNumber(at);
            if (v > lo && v < hi) out.set(at, v);
        }
        return false;
    });
    return out.size ? [...out.keys()] : null;
}
