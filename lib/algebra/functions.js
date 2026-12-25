// lib/algebra/functions.js: the functions that are known, their exact values and
// derivatives, and differentiation. A name that is not here (f in f(x)) is an
// unknown function: its derivatives stand as D(f(x), x, n).

import { Q, Q1, bernoulli, factorial, perfectPower } from './num.js';
import {
    E, EULER, FALSE, FUNCTIONS, HALF, I, INF, MINUS, ONE, PI, TRUE, TWO, UNDEF, ZERO,
    add, coefficient, compare, cos, div, dummy, ex, exp, fn, has, hooks, isConstant, isInt, isInteger, isNegInf, isNonneg,
    isNegative, isPositive, isReal, log, mul, neg, num, pow, rel, signOf, sin, sqrt, sub, tan, termsOf,
} from './core.js';

const q = (n, d = 1) => Q.of(BigInt(n), BigInt(d));
const over = (e, n) => mul(num(q(1, n)), e);
const def = (name, canon, d) => FUNCTIONS.set(name, { canon, d });

/** Whether an expression is written with a minus first. */
export const leadsWithMinus = (e) => coefficient(e.k === 'add' ? e.args[0] : e)[0].n < 0n;
const odd = (name) => (a) => (leadsWithMinus(a) ? neg(fn(name, neg(a))) : null);
/** y where e = i y is plainly written so, else null. */
const overI = (e) => (e === I ? ONE : e.k === 'mul' && e.args.includes(I) ? mul(e.args.filter((f) => f !== I)) : null);

// ---- Circular functions ----

const SINES = (() => {   // c -> sin(c pi), c from 0 to 1/2
    const r2 = sqrt(2), r3 = sqrt(3), r5 = sqrt(5), r6 = sqrt(6), m = new Map();
    const put = (n, d, e) => m.set(q(n, d).toString(), e);
    put(0, 1, ZERO); put(1, 12, over(sub(r6, r2), 4)); put(1, 6, HALF); put(1, 4, over(r2, 2)); put(1, 3, over(r3, 2));
    put(5, 12, over(add(r6, r2), 4)); put(1, 2, ONE);
    put(1, 10, over(sub(r5, ONE), 4)); put(3, 10, over(add(r5, ONE), 4));
    put(1, 5, over(sqrt(sub(num(10), mul(TWO, r5))), 4)); put(2, 5, over(sqrt(add(num(10), mul(TWO, r5))), 4));
    return m;
})();
const ARCS = new Map([...SINES].map(([c, e]) => [e, mul(num(c), PI)]));
const half = q(1, 2);
/** [value or null, sign, c in 0..1/2] for sin(c pi). */
function sineOfTurn(c) {
    let s = 1;
    c = c.sub(q(2).mul(Q.of(c.div(q(2)).floor())));
    if (c.cmp(Q1) >= 0) { s = -1; c = c.sub(Q1); }
    if (c.cmp(half) > 0) c = Q1.sub(c);
    return [SINES.get(c.toString()) || null, s, c];
}
/** e = c pi + rest */
function splitPi(e) {
    for (const t of termsOf(e)) {
        const [c, r] = coefficient(t);
        if (r === PI) return [c, sub(e, t)];
    }
    return [q(0), e];
}
const signed = (s, e) => (s < 0 ? neg(e) : e);

def('sin', (a) => {
    const [c, rest] = splitPi(a);
    if (rest === ZERO) {
        const [value, s, r] = sineOfTurn(c);
        return value ? signed(s, value) : s > 0 && r.eq(c) ? null : signed(s, fn('sin', mul(num(r), PI)));
    }
    if (!c.isZero() && c.mul(q(2)).isInt()) {
        const k = ((Number(c.mul(q(2)).n % 4n)) + 4) % 4;
        return [sin, cos, (x) => neg(sin(x)), (x) => neg(cos(x))][k](rest);
    }
    if (leadsWithMinus(a)) return neg(sin(neg(a)));
    const y = overI(a);
    if (y) return mul(I, fn('sinh', y));
    if (a.k === 'fn' && a.name === 'asin') return a.args[0];
    if (a.k === 'fn' && a.name === 'acos') return sqrt(sub(ONE, pow(a.args[0], TWO)));
    if (a.k === 'fn' && a.name === 'atan') return div(a.args[0], sqrt(add(ONE, pow(a.args[0], TWO))));
    return null;
}, (a) => [cos(a)]);

def('cos', (a) => {
    const [c, rest] = splitPi(a);
    if (rest === ZERO) {
        const [value, s] = sineOfTurn(c.add(half));
        if (value) return signed(s, value);
        let r = c.sub(q(2).mul(Q.of(c.div(q(2)).floor()))), t = 1;   // into 0..1/2
        if (r.cmp(Q1) > 0) r = q(2).sub(r);
        if (r.cmp(half) > 0) { r = Q1.sub(r); t = -1; }
        return r.eq(c) ? null : signed(t, fn('cos', mul(num(r), PI)));
    }
    if (!c.isZero() && c.mul(q(2)).isInt()) {
        const k = ((Number(c.mul(q(2)).n % 4n)) + 4) % 4;
        return [cos, (x) => neg(sin(x)), (x) => neg(cos(x)), sin][k](rest);
    }
    if (leadsWithMinus(a)) return cos(neg(a));
    const y = overI(a);
    if (y) return fn('cosh', y);
    if (a.k === 'fn' && a.name === 'acos') return a.args[0];
    if (a.k === 'fn' && a.name === 'asin') return sqrt(sub(ONE, pow(a.args[0], TWO)));
    if (a.k === 'fn' && a.name === 'atan') return pow(add(ONE, pow(a.args[0], TWO)), num(q(-1, 2)));
    return null;
}, (a) => [neg(sin(a))]);

def('tan', (a) => {
    const [c, rest] = splitPi(a);
    if (rest === ZERO) {
        const [s, t] = sineOfTurn(c), [u, v] = sineOfTurn(c.add(half));
        if (s && u) return u === ZERO ? UNDEF : signed(t * v, TANGENTS.get(`${s.id}/${u.id}`) || div(s, u));
        const r = c.sub(Q.of(c.floor()));
        return r.eq(c) ? null : fn('tan', mul(num(r), PI));
    }
    if (!c.isZero() && c.mul(q(2)).isInt()) return c.isInt() ? tan(rest) : neg(pow(tan(rest), MINUS));
    if (leadsWithMinus(a)) return neg(tan(neg(a)));
    const y = overI(a);
    if (y) return mul(I, fn('tanh', y));
    if (a.k === 'fn' && a.name === 'atan') return a.args[0];
    if (a.k === 'fn' && (a.name === 'asin' || a.name === 'acos')) return div(sin(a), cos(a));
    return null;
}, (a) => [add(ONE, pow(tan(a), TWO))]);

// tan(c pi) without roots below the line, by the sine and cosine it is the quotient of.
const TANGENTS = new Map(), ARCTANS = new Map([[ZERO, ZERO]]);
{
    const at = (c) => SINES.get(q(...c).toString()), r2 = sqrt(2), r3 = sqrt(3);
    const put = (c, d, value) => { TANGENTS.set(`${at(c).id}/${at(d).id}`, value); ARCTANS.set(value, mul(num(q(...c)), PI)); };
    put([1, 12], [5, 12], sub(TWO, r3));
    put([1, 6], [1, 3], over(r3, 3));
    put([1, 4], [1, 4], ONE);
    put([1, 3], [1, 6], r3);
    put([5, 12], [1, 12], add(TWO, r3));
    ARCTANS.set(sub(r2, ONE), over(PI, 8));
    ARCTANS.set(add(r2, ONE), mul(num(q(3, 8)), PI));
}

def('cot', (a) => div(cos(a), sin(a)));
def('sec', (a) => pow(cos(a), MINUS));
def('csc', (a) => pow(sin(a), MINUS));
const atInfinity = (value) => (a) => (a === INF ? value : isNegInf(a) ? neg(value) : null);
def('asin', (a) => ARCS.get(a) || odd('asin')(a), (a) => [pow(sub(ONE, pow(a, TWO)), num(q(-1, 2)))]);
def('acos', (a) => {
    if (ARCS.has(a)) return sub(over(PI, 2), ARCS.get(a));
    return leadsWithMinus(a) ? sub(PI, fn('acos', neg(a))) : null;
}, (a) => [neg(pow(sub(ONE, pow(a, TWO)), num(q(-1, 2))))]);
def('atan', (a) => ARCTANS.get(a) || atInfinity(over(PI, 2))(a) || odd('atan')(a), (a) => [pow(add(ONE, pow(a, TWO)), MINUS)]);
def('atan2', (y, x) => {
    const sx = signOf(x), sy = signOf(y);
    if (sx === 1) return fn('atan', div(y, x));
    if (sx === -1 && sy !== null) return add(fn('atan', div(y, x)), sy < 0 ? neg(PI) : PI);
    return sx === 0 && sy ? signed(sy, over(PI, 2)) : null;
}, (y, x) => { const r = pow(add(pow(x, TWO), pow(y, TWO)), MINUS); return [mul(x, r), neg(mul(y, r))]; });

// ---- Hyperbolic functions ----

def('sinh', (a) => {
    if (a === ZERO || a === INF || isNegInf(a)) return a;
    const y = overI(a);
    return y ? mul(I, sin(y)) : a.k === 'fn' && a.name === 'asinh' ? a.args[0] : odd('sinh')(a);
}, (a) => [fn('cosh', a)]);
def('cosh', (a) => {
    if (a === ZERO) return ONE;
    if (a === INF || isNegInf(a)) return INF;
    const y = overI(a);
    return y ? cos(y) : a.k === 'fn' && a.name === 'acosh' ? a.args[0] : leadsWithMinus(a) ? fn('cosh', neg(a)) : null;
}, (a) => [fn('sinh', a)]);
def('tanh', (a) => {
    if (a === ZERO) return ZERO;
    const y = overI(a);
    return y ? mul(I, tan(y)) : a.k === 'fn' && a.name === 'atanh' ? a.args[0] : atInfinity(ONE)(a) || odd('tanh')(a);
}, (a) => [sub(ONE, pow(fn('tanh', a), TWO))]);
def('coth', (a) => div(fn('cosh', a), fn('sinh', a)));
def('sech', (a) => pow(fn('cosh', a), MINUS));
def('csch', (a) => pow(fn('sinh', a), MINUS));
def('asinh', (a) => (a === ZERO || a === INF || isNegInf(a) ? a : odd('asinh')(a)), (a) => [pow(add(ONE, pow(a, TWO)), num(q(-1, 2)))]);
def('acosh', (a) => (a === ONE ? ZERO : a === INF ? INF : null),
    (a) => [mul(pow(sub(a, ONE), num(q(-1, 2))), pow(add(a, ONE), num(q(-1, 2))))]);
def('atanh', (a) => (a === ZERO ? ZERO : odd('atanh')(a)), (a) => [pow(sub(ONE, pow(a, TWO)), MINUS)]);

// ---- Exponential, logarithm, powers ----

def('exp', (a) => exp(a));
def('sqrt', (a) => sqrt(a));
def('cbrt', (a) => pow(a, num(q(1, 3))));
def('ln', (a) => log(a));
def('log2', (a) => div(log(a), log(2)));
def('log10', (a) => div(log(a), log(10)));
def('log', (a) => {
    if (a === ONE) return ZERO;
    if (a === E) return ONE;
    if (a === INF) return INF;
    if (a === ZERO) return neg(INF);
    if (a.k === 'num') {
        if (a.v.n < 0n) return add(log(neg(a)), mul(I, PI));
        if (a.v.d !== 1n) return sub(log(num(a.v.n)), log(num(a.v.d)));
        const [b, k] = perfectPower(a.v.n);
        return k > 1 ? mul(num(k), log(num(b))) : null;
    }
    if (a.k === 'pow') {
        const [b, e] = a.args;
        if (b === MINUS && e.k === 'num') return mul(e, I, PI);
        if (isReal(e) && isPositive(b)) return mul(e, log(b));
    }
    return null;
}, (a) => [pow(a, MINUS)]);

// ---- Parts and signs ----

/** [real part, imaginary part] where both can be written down, else null. */
export function reIm(e) {
    if (isReal(e)) return [e, ZERO];
    if (e === I) return [ZERO, ONE];
    if (e.k === 'add' || e.k === 'mul') {
        let r = null;
        for (const a of e.args) {
            const p = reIm(a);
            if (!p) return null;
            r = !r ? p : e.k === 'add' ? [add(r[0], p[0]), add(r[1], p[1])]
                : [sub(mul(r[0], p[0]), mul(r[1], p[1])), add(mul(r[0], p[1]), mul(r[1], p[0]))];
        }
        return r;
    }
    if (e.k === 'pow') {
        const [b, x] = e.args, p = b === E ? reIm(x) : reIm(b);
        if (!p) return null;
        if (b === E) return [mul(exp(p[0]), cos(p[1])), mul(exp(p[0]), sin(p[1]))];
        if (b === MINUS && x.k === 'num') return [cos(mul(x, PI)), sin(mul(x, PI))];
        if (isInt(x) && x.v.abs().cmp(q(12)) <= 0) {
            const k = Math.abs(Number(x.v.n)), s = add(pow(p[0], TWO), pow(p[1], TWO));
            const base = x.v.n < 0n ? [div(p[0], s), neg(div(p[1], s))] : p;
            let r = base;
            for (let i = 1; i < k; i++) r = [sub(mul(r[0], base[0]), mul(r[1], base[1])), add(mul(r[0], base[1]), mul(r[1], base[0]))];
            return r;
        }
    }
    return null;
}
def('re', (a) => { const p = reIm(a); return p && p[0]; });
def('im', (a) => { const p = reIm(a); return p && p[1]; });
def('conj', (a) => { const p = reIm(a); return p && sub(p[0], mul(I, p[1])); });
def('arg', (a) => { const p = reIm(a); return p && (p[0] === ZERO && p[1] === ZERO ? UNDEF : fn('atan2', p[1], p[0])); });
def('abs', (a) => {
    if (a.k === 'num') return num(a.v.abs());
    if (isNonneg(a) || a === INF) return a;
    if (isNegative(a) || isNegInf(a)) return neg(a);
    if (a.k === 'fn' && a.name === 'abs') return a;
    if (a.k === 'mul') return a.args.length > 1 ? mul(a.args.map((f) => fn('abs', f))) : null;
    if (a.k === 'pow') {
        const [b, x] = a.args;
        if (isInt(x)) return x.v.n % 2n === 0n && isReal(b) ? a : pow(fn('abs', b), x);
        if (b === E) { const p = reIm(x); if (p) return exp(p[0]); }
        if (b === MINUS && isReal(x)) return ONE;
    }
    if (leadsWithMinus(a)) return fn('abs', neg(a));
    if (isConstant(a)) { const p = reIm(a); if (p && p[1] !== ZERO) return sqrt(add(pow(p[0], TWO), pow(p[1], TWO))); }
    return null;
}, (a) => [fn('sign', a)]);
def('sign', (a) => {
    const s = signOf(a);
    if (s !== null) return num(s);
    if (a.k === 'mul') {
        let t = 1;
        const open = a.args.filter((f) => { const u = signOf(f); if (u === null) return true; t *= u; return false; });
        if (open.length < a.args.length) return signed(t, fn('sign', mul(open)));
    }
    return leadsWithMinus(a) ? neg(fn('sign', neg(a))) : null;
}, () => [ZERO]);
def('heaviside', (a) => { const s = signOf(a); return s === null ? null : s > 0 ? ONE : s < 0 ? ZERO : HALF; }, () => [ZERO]);
const rounding = (name, exact) => def(name, (a) => {
    if (a.k === 'num') return num(exact(a.v));
    if (isInteger(a)) return a;
    if (a.k === 'add') {
        const whole = a.args.filter(isInteger);
        if (whole.length) return add(...whole, fn(name, sub(a, add(whole))));
    }
    if (isConstant(a) && isReal(a) && hooks.floor) {
        const f = hooks.floor(a);
        if (f !== null) return num(name === 'floor' ? f : f + 1n);
    }
    return null;
}, () => [ZERO]);
rounding('floor', (v) => v.floor());
rounding('ceil', (v) => v.ceil());
const extreme = (name, s) => def(name, (...xs) => {
    const kept = [];
    for (const x of xs.flatMap((x) => (x.k === 'fn' && x.name === name ? x.args : [x]))) {
        let drop = false;
        for (let i = kept.length - 1; i >= 0; i--) {
            const d = x === kept[i] ? 0 : signOf(sub(x, kept[i]));
            if (d === null) continue;
            if (d * s <= 0) { drop = true; break; }
            kept.splice(i, 1);
        }
        if (!drop) kept.push(x);
    }
    if (kept.length === 1) return kept[0];
    kept.sort(compare);
    return kept.length === xs.length && kept.every((k, i) => k === xs[i]) ? null : fn(name, ...kept);
}, (...xs) => (xs.length === 2 ? [fn('heaviside', mul(num(s), sub(xs[0], xs[1]))), fn('heaviside', mul(num(s), sub(xs[1], xs[0])))] : null));
extreme('max', 1);
extreme('min', -1);

// ---- Gamma, zeta and other special functions ----

def('factorial', (n) => fn('gamma', add(n, ONE)));
def('gamma', (a) => {
    if (a === INF) return INF;
    if (a.k !== 'num') return null;
    if (a.v.isInt()) return a.v.n <= 0n ? UNDEF : a.v.n <= 1000n ? num(factorial(Number(a.v.n) - 1)) : null;
    if (a.v.d !== 2n || a.v.abs().cmp(q(200)) > 0) return null;
    let c = Q1;   // down or up to gamma(1/2)
    for (let v = a.v; v.cmp(half) > 0;) { v = v.sub(Q1); c = c.mul(v); }
    for (let v = a.v; v.cmp(half) < 0; v = v.add(Q1)) c = c.div(v);
    return mul(num(c), sqrt(PI));
}, (a) => [mul(fn('gamma', a), fn('digamma', a))]);
def('digamma', (a) => {
    if (a === ONE) return neg(EULER);
    if (a.k === 'num' && a.v.d === 2n && a.v.abs().cmp(q(200)) < 0) {   // up or down to 1/2
        let h = q(0), v = a.v;
        for (; v.cmp(half) > 0;) { v = v.sub(Q1); h = h.add(v.inv()); }
        for (; v.cmp(half) < 0; v = v.add(Q1)) h = h.sub(v.inv());
        return sub(sub(num(h), EULER), mul(TWO, log(2)));
    }
    if (!isInt(a) || a.v.n > 200n) return null;
    if (a.v.n <= 0n) return UNDEF;
    let h = q(0);
    for (let k = 1n; k < a.v.n; k++) h = h.add(Q.of(1n, k));
    return sub(num(h), EULER);
});
def('binomial', (n, k) => {
    if (k === ZERO) return ONE;
    if (k === ONE) return n;
    if (n === k) return ONE;
    if (!isInt(k)) return null;
    if (k.v.n < 0n) return ZERO;
    if (k.v.n > (n.k === 'num' ? 5000n : 12n)) return null;
    const top = [];
    if (n.k === 'num') {
        let r = Q1;
        for (let i = 0n; i < k.v.n; i++) r = r.mul(n.v.sub(Q.of(i))).div(Q.of(i + 1n));
        return num(r);
    }
    for (let i = 0; i < Number(k.v.n); i++) top.push(sub(n, num(i)));
    return mul(num(Q.of(1n, factorial(Number(k.v.n)))), ...top);
});
def('zeta', (s) => {
    if (s === ONE) return UNDEF;
    if (!isInt(s) || s.v.abs().cmp(q(400)) > 0) return null;
    const n = Number(s.v.n);
    if (n === 0) return num(q(-1, 2));
    if (n < 0) return num(bernoulli(1 - n).div(q(n - 1)));
    if (n % 2) return null;
    return mul(num(bernoulli(n).abs().mul(q(2).pow(n - 1)).div(Q.of(factorial(n)))), pow(PI, s));
});
const gauss = (s) => (a) => [mul(TWO, pow(PI, num(q(-1, 2))), exp(mul(num(s), pow(a, TWO))))];
def('erf', (a) => (a === ZERO ? ZERO : atInfinity(ONE)(a) || odd('erf')(a)), gauss(-1));
def('erfc', (a) => sub(ONE, fn('erf', a)));
def('erfi', (a) => (a === ZERO ? ZERO : atInfinity(INF)(a) || odd('erfi')(a)), gauss(1));
def('Ei', (a) => (a === INF ? INF : isNegInf(a) ? ZERO : null), (a) => [div(exp(a), a)]);
def('li', (a) => fn('Ei', log(a)));
def('Si', (a) => (a === ZERO ? ZERO : atInfinity(over(PI, 2))(a) || odd('Si')(a)), (a) => [div(sin(a), a)]);
def('Ci', (a) => (a === INF ? ZERO : null), (a) => [div(cos(a), a)]);
def('Li2', (a) => {
    if (a === ZERO) return ZERO;
    if (a === ONE) return over(pow(PI, TWO), 6);
    if (a === MINUS) return over(pow(PI, TWO), -12);
    return a === HALF ? sub(over(pow(PI, TWO), 12), over(pow(log(2), TWO), 2)) : null;
}, (a) => [neg(div(log(sub(ONE, a)), a))]);
def('lambertW', (a) => (a === ZERO ? ZERO : a === E ? ONE : a === INF ? INF : a === neg(exp(MINUS)) ? MINUS : null),
    (a) => { const w = fn('lambertW', a); return [div(w, mul(a, add(ONE, w)))]; });

// ---- Conditions and pieces ----

const OPPOSITE = { '=': '!=', '!=': '=' };
def('not', (a) => {
    if (a === TRUE) return FALSE;
    if (a === FALSE) return TRUE;
    if (a.k === 'rel') return OPPOSITE[a.name] ? rel(OPPOSITE[a.name], ...a.args) : rel(a.name === '<' ? '<=' : '<', a.args[1], a.args[0]);
    return a.k === 'fn' && a.name === 'not' ? a.args[0] : null;
});
const junction = (name, unit, absorbing) => def(name, (...xs) => {
    const flat = [...new Set(xs.flatMap((x) => (x.k === 'fn' && x.name === name ? x.args : [x])))].filter((x) => x !== unit);
    if (flat.includes(absorbing)) return absorbing;
    if (!flat.length) return unit;
    if (flat.length === 1) return flat[0];
    return flat.length === xs.length ? null : fn(name, ...flat);
});
junction('and', TRUE, FALSE);
junction('or', FALSE, TRUE);
/** piecewise(value, condition, value, condition, ..., otherwise) */
def('piecewise', (...xs) => {
    const out = [];
    let i = 0;
    for (; i + 1 < xs.length; i += 2) {
        if (xs[i + 1] === FALSE) continue;
        if (xs[i + 1] === TRUE) { out.push(xs[i]); i = Infinity; break; }
        out.push(xs[i], xs[i + 1]);
    }
    if (i < xs.length) out.push(xs[i]);
    if (!out.length) return UNDEF;
    return out.length === 1 ? out[0] : out.length === xs.length ? null : fn('piecewise', ...out);
});

// ---- What is written but not worked out ----

def('integral', (f, x, a, b) => (f === ZERO || (a && a === b) ? ZERO : null));
def('sum', null);
def('product', null);
def('limit', null);
def('rootsum', (p, f) => (f === ZERO ? ZERO : null));

const isUnknown = (e) => e.k === 'fn' && !FUNCTIONS.has(e.name);
def('D', (f, x, n) => {
    if (!n) return fn('D', f, x, ONE);
    if (n === ZERO) return f;
    if (f.k === 'fn' && f.name === 'D' && f.args[1] === x) return fn('D', f.args[0], x, add(f.args[2], n));
    return isUnknown(f) && has(f, x) ? null : diff(f, x, Number(n.v.n));
});

// ---- Differentiation ----

function derive(e, x, memo) {
    if (!has(e, x)) return ZERO;
    if (e === x) return ONE;
    const known = memo.get(e);
    if (known) return known;
    const d = (a) => derive(a, x, memo);
    let r;
    switch (e.k) {
    case 'add': r = add(e.args.map(d)); break;
    case 'mul': r = add(e.args.map((a, i) => (has(a, x) ? mul(d(a), ...e.args.filter((_, j) => j !== i)) : ZERO))); break;
    case 'pow': {
        const [b, p] = e.args;
        if (!has(p, x)) r = mul(p, pow(b, sub(p, ONE)), d(b));
        else if (!has(b, x)) r = mul(e, log(b), d(p));
        else r = mul(e, add(mul(d(p), log(b)), div(mul(p, d(b)), b)));
        break;
    }
    case 'rel': r = rel(e.name, d(e.args[0]), d(e.args[1])); break;
    case 'fn': r = deriveFunction(e, x, d); break;
    default: r = ZERO;
    }
    memo.set(e, r);
    return r;
}
function deriveFunction(e, x, d) {
    const a = e.args;
    switch (e.name) {
    case 'integral': {
        if (a.length === 2) return a[1] === x ? a[0] : fn('integral', d(a[0]), a[1]);
        const edge = (at) => (has(at, x) ? mul(a[0].at(a[1], at), d(at)) : ZERO);
        return add(fn('integral', a[1] === x ? ZERO : d(a[0]), a[1], a[2], a[3]), edge(a[3]), neg(edge(a[2])));
    }
    case 'sum':
        if (has(a[2], x) || has(a[3], x)) return inert(e, x);
        return fn('sum', d(a[0]), a[1], a[2], a[3]);
    case 'rootsum': return has(a[0], x) ? inert(e, x) : fn('rootsum', a[0], d(a[1]), a[2]);
    case 'piecewise': return fn('piecewise', ...a.map((v, i) => (i % 2 === 0 ? d(v) : v)));
    case 'D': return a[1] === x ? fn('D', a[0], x, add(a[2] || ONE, ONE)) : inert(e, x);
    default: {
        const f = FUNCTIONS.get(e.name), partials = f && f.d ? f.d(...a) : null;
        return partials ? add(partials.map((p, i) => mul(p, d(a[i])))) : inert(e, x);
    }
    }
}
// What has no derivative here is said to be one: D(e, x, 1), made without asking D again.
const inert = (e, x) => {
    if (!isUnknown(e)) throw new RangeError(`no derivative is known for ${e} by ${x}`);
    return fn('D', e, x, ONE);
};

/** The n-th derivative of e by x. */
export function diff(e, x, n = 1) {
    e = ex(e); x = ex(x);
    if (x.k !== 'sym' && !isUnknown(x) && x.name !== 'D') throw new TypeError(`cannot differentiate by ${x}`);
    if (x.k !== 'sym') {   // by f(x) or f'(x), as if it were a symbol
        const s = dummy('u');
        return diff(e.at(x, s), s, n).at(s, x);
    }
    for (let i = 0; i < n; i++) e = derive(e, x, new Map());
    return e;
}
export const gradient = (e, xs) => xs.map((x) => diff(e, x));
