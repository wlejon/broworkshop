// lib/algebra/core.js: expressions.
//
// An expression is an Expr: { k, name, args, v } with k one of
//   'num'   v a Q                       'sym'   name, and `is` what is assumed of it
//   'const' pi, e, oo, undefined        'add', 'mul', 'pow' [base, exponent]
//   'fn'    name(args)                  'rel'   name one of = != < <=
// They are only made by the functions here, which keep one canonical form (sums and
// products flat, collected and ordered, rational powers of numbers split into primes,
// i as (-1)^(1/2)) and one object for each expression: two are equal when they are ===.
// Every rewriting done here holds for complex values and principal branches, or by
// what is assumed of the symbols.

import { Q, Q0, Q1, bitLength, factorInt, fdiv, gcd, lcm, perfectPower } from './num.js';

const table = new Map();
let ids = 0;
/** Set by the modules that build on this one: sign of a constant, printing, parsing. */
export const hooks = { sign: () => null, text: null, tex: null, parse: null };

export class Expr {
    constructor(k, name, args, v, is) {
        this.k = k; this.name = name; this.args = args; this.v = v; this.is = is;
        this.id = ids++;
        this.syms = null;
    }
    add(...b) { return add(this, ...b); }
    sub(b) { return add(this, mul(MINUS, ex(b))); }
    mul(...b) { return mul(this, ...b); }
    div(b) { return mul(this, pow(ex(b), MINUS)); }
    pow(b) { return pow(this, b); }
    neg() { return mul(MINUS, this); }
    /** This expression with others put in place of parts of it: `e.at(x, 2)` or `e.at([[x, 2], [y, z]])`. */
    at(a, b) { return subs(this, Array.isArray(a) ? a : [[a, b]]); }
    toString() { return hooks.text ? hooks.text(this) : `#${this.id}`; }
    toTex() { return hooks.tex(this); }
    toJSON() { return this.toString(); }
}

const NONE = [];
function make(k, name, args, v) {
    let key = k + ':' + name;
    for (const a of args) key += ',' + a.id;
    let e = table.get(key);
    if (!e) table.set(key, e = new Expr(k, name, args, v, null));
    return e;
}

export const num = (x) => {
    const q = Q.from(x);
    return make('num', q.toString(), NONE, q);
};
const constant = (name) => make('const', name, NONE, null);

// ---- Symbols, and what is assumed of them ----

const IMPLIES = {
    positive: ['nonnegative', 'nonzero', 'real'], negative: ['nonpositive', 'nonzero', 'real'],
    nonnegative: ['real'], nonpositive: ['real'], integer: ['real'], real: [], nonzero: [],
};
/** A symbol. `assume`: { real, positive, negative, nonnegative, nonpositive, integer, nonzero }. */
export function sym(name, assume = {}) {
    const is = {};
    const take = (p) => { if (!is[p]) { is[p] = true; IMPLIES[p].forEach(take); } };
    for (const p of Object.keys(assume)) {
        if (!IMPLIES[p]) throw new TypeError(`nothing is known of the assumption "${p}" (${Object.keys(IMPLIES).join(', ')})`);
        if (assume[p]) take(p);
    }
    if (is.positive && is.nonpositive || is.negative && is.nonnegative) throw new TypeError(`${name} cannot be both`);
    if (is.nonnegative && is.nonzero) is.positive = true;
    if (is.nonpositive && is.nonzero) is.negative = true;
    const key = `sym:${name}|${Object.keys(is).sort().join(' ')}`;
    let e = table.get(key);
    if (!e) table.set(key, e = new Expr('sym', name, NONE, null, is));
    return e;
}
/** Symbols by name: `const [x, y] = symbols('x y', { real: true })`. */
export const symbols = (names, assume) => names.trim().split(/[\s,]+/).map((n) => sym(n, assume));
let dummies = 0;
/** A symbol no other is. */
export const dummy = (name = 't', assume = {}) => sym(`${name}_${++dummies}`, assume);

export const ZERO = num(0), ONE = num(1), TWO = num(2), MINUS = num(-1), HALF = num(Q.of(1n, 2n));
export const PI = constant('pi'), E = constant('e'), INF = constant('oo'), UNDEF = constant('undefined');
export const EULER = constant('EulerGamma');
export const I = make('pow', '', [MINUS, HALF], null);
const IPI = make('mul', '', [PI, I], null), NEG_INF = make('mul', '', [MINUS, INF], null);

/** Anything as an expression: an Expr, a number, a BigInt, a fraction, or text to be read. */
export function ex(x) {
    if (x instanceof Expr) return x;
    if (typeof x === 'string') return hooks.parse(x);
    if (x === Infinity) return INF;
    if (x === -Infinity) return NEG_INF;
    if (x === true || x === false) return fn(String(x));
    return num(x);
}

export const isNum = (e) => e.k === 'num';
export const isInt = (e) => e.k === 'num' && e.v.d === 1n;
export const isNegInf = (e) => e === NEG_INF;

/** The symbols in an expression, as a Set. */
export function symbolsOf(e) {
    if (e.syms) return e.syms;
    const out = new Set();
    if (e.k === 'sym') out.add(e);
    const bound = e.k === 'fn' ? BOUND.get(e.name) : undefined, at = bound && e.args.length > bound.when ? bound.at : -1;
    e.args.forEach((a, i) => { if (i !== at) for (const s of symbolsOf(a)) if (i > at || s !== e.args[at]) out.add(s); });
    return e.syms = out;
}
// Which argument is a variable that only stands inside, once there are more than `when` arguments.
export const BOUND = new Map([['integral', { at: 1, when: 2 }], ['sum', { at: 1, when: 2 }], ['product', { at: 1, when: 2 }],
    ['limit', { at: 1, when: 1 }], ['root', { at: 1, when: 0 }], ['rootsum', { at: 2, when: 0 }]]);
export const has = (e, x) => symbolsOf(e).has(x);
export const isConstant = (e) => symbolsOf(e).size === 0;
/** Whether `test` holds of the expression or anything in it. */
export function some(e, test, seen = new Set()) {
    if (seen.has(e)) return false;
    seen.add(e);
    return test(e) || e.args.some((a) => some(a, test, seen));
}

export const isReal = (e) => {
    switch (e.k) {
    case 'num': return true;
    case 'const': return e !== UNDEF && e !== INF;
    case 'sym': return !!e.is.real;
    case 'add': case 'mul': return e.args.every(isReal);
    case 'pow': {
        const [b, x] = e.args;
        if (isInteger(x)) return isReal(b);
        return isReal(x) && isNonneg(b);
    }
    case 'fn':
        if (ALWAYS_REAL.has(e.name)) return true;
        if (e.name === 'log' || e.name === 'Ei' || e.name === 'Ci') return isPositive(e.args[0]);
        if (e.name === 'asin' || e.name === 'acos' || e.name === 'atanh')
            return isConstant(e.args[0]) && isReal(e.args[0]) && isNonneg(sub(ONE, pow(e.args[0], TWO)));
        if (e.name === 'acosh') return isNonneg(sub(e.args[0], ONE));
        if (e.name === 'gamma') return isPositive(e.args[0]);
        if (REAL_OF_REAL.has(e.name)) return e.args.every(isReal);
        return !!FUNCTIONS.get(e.name)?.real?.(...e.args);
    default: return false;
    }
};
const ALWAYS_REAL = new Set(['abs', 're', 'im', 'arg', 'floor', 'ceil', 'heaviside']);
const REAL_OF_REAL = new Set(['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh', 'atan', 'asinh', 'erf', 'erfi', 'Si', 'sign', 'min', 'max',
    'binomial', 'atan2', 'conj']);

export const isInteger = (e) => {
    switch (e.k) {
    case 'num': return e.v.d === 1n;
    case 'sym': return !!e.is.integer;
    case 'add': case 'mul': return e.args.every(isInteger);
    case 'pow': return isInteger(e.args[0]) && isInteger(e.args[1]) && isNonneg(e.args[1]);
    case 'fn': return e.name === 'floor' || e.name === 'ceil' || (e.name === 'gamma' && isInteger(e.args[0]) && isPositive(e.args[0]));
    default: return false;
    }
};

/** 1, -1 or 0 where the sign is known by structure, assumption or (for a constant) by its value; else null. */
export function signOf(e) {
    switch (e.k) {
    case 'num': return e.v.sign();
    case 'const': return e === UNDEF ? null : 1;
    case 'sym': return e.is.positive ? 1 : e.is.negative ? -1 : null;
    case 'mul': {
        let s = 1;
        for (const a of e.args) { const t = signOf(a); if (t === null) { s = null; break; } s *= t; }
        if (s !== null) return s;
        break;
    }
    case 'add': {
        const signs = e.args.map(signOf);
        if (signs.includes(1) && e.args.every((a, i) => signs[i] === 1 || isNonneg_(a))) return 1;
        if (signs.includes(-1) && e.args.every((a, i) => signs[i] === -1 || isNonneg_(neg(a)))) return -1;
        break;
    }
    case 'pow': {
        const [b, x] = e.args, s = signOf(b);
        if (s === 1 && isReal(x)) return 1;
        if (x.k === 'num' && x.v.d === 1n && x.v.n % 2n === 0n && isReal(b) && isNonzero(b)) return 1;
        if (s === -1 && x.k === 'num' && x.v.d === 1n) return x.v.n % 2n === 0n ? 1 : -1;
        break;
    }
    case 'fn':
        if (e.name === 'cosh' && isReal(e.args[0])) return 1;
        if (e.name === 'gamma' && signOf(e.args[0]) === 1) return 1;
        if (e.name === 'abs' && isNonzero(e.args[0])) return 1;
        if (ODD_RISING.has(e.name) && isReal(e.args[0])) return signOf(e.args[0]);
        break;
    default: return null;
    }
    return isConstant(e) ? hooks.sign(e) : null;
}
const ODD_RISING = new Set(['sinh', 'tanh', 'atan', 'asinh', 'erf', 'erfi', 'sign', 'Si']);

function isNonneg_(e) {
    if (e.k === 'sym') return !!e.is.nonnegative;
    if (e.k === 'num') return e.v.n >= 0n;
    if (e.k === 'pow') {
        const [b, x] = e.args;
        if (x.k === 'num' && x.v.d === 1n && x.v.n % 2n === 0n) return isReal(b);
        return isReal(x) && isNonneg_(b);
    }
    if (e.k === 'mul') {
        const rest = e.args.filter((a) => !isNonneg_(a));
        if (!rest.length) return true;
        return rest.length % 2 === 0 && rest.every((a) => isNonpos_(a));
    }
    if (e.k === 'add') return e.args.every(isNonneg_);
    if (e.k === 'fn') return e.name === 'abs' || e.name === 'cosh' && isReal(e.args[0]) || (e.name === 'max' && e.args.some(isNonneg_)) || e.name === 'heaviside';
    return false;
}
const isNonpos_ = (e) => (e.k === 'sym' ? !!e.is.nonpositive : e.k === 'num' ? e.v.n <= 0n : false);

export const isPositive = (e) => signOf(e) === 1;
export const isNegative = (e) => signOf(e) === -1;
export const isNonneg = (e) => { if (isNonneg_(e)) return true; const s = signOf(e); return s === 1 || s === 0; };
export const isNonzero = (e) => {
    if (e.k === 'sym') return !!e.is.nonzero;
    if (e.k === 'pow') return isNonzero(e.args[0]);
    if (e.k === 'mul') return e.args.every(isNonzero);
    const s = signOf(e);
    return s === 1 || s === -1;
};

// ---- Order ----

const RANK = { sym: 0, fn: 1, mul: 2, add: 3, pow: 4, rel: 5, const: 6, num: 7 };
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const factorsOf = (e) => (e.k === 'mul' ? (e.args[0].k === 'num' ? e.args.slice(1) : e.args) : e.k === 'num' ? NONE : [e]);

function compareAtoms(a, b) {
    if (a === b) return 0;
    if (a.k !== b.k) return RANK[a.k] - RANK[b.k];
    if (a.k === 'num') return a.v.cmp(b.v);
    if (a.k === 'mul' || a.k === 'pow') return compare(a, b);
    const named = byName(a.name, b.name);
    if (named) return named;
    if (a.args.length !== b.args.length) return a.args.length - b.args.length;
    for (let i = 0; i < a.args.length; i++) { const c = compare(a.args[i], b.args[i]); if (c) return c; }
    return a.id - b.id;
}
/** The order sums and products stand in: like terms of a polynomial, high powers first, numbers last. */
export function compare(a, b) {
    if (a === b) return 0;
    const x = factorsOf(a), y = factorsOf(b);
    for (let i = 0; i < x.length && i < y.length; i++) {
        if (x[i] === y[i]) continue;
        const p = x[i].k === 'pow', q = y[i].k === 'pow', bx = p ? x[i].args[0] : x[i], by = q ? y[i].args[0] : y[i];
        if (bx !== by) return compareAtoms(bx, by);
        const ea = p ? x[i].args[1] : ONE, eb = q ? y[i].args[1] : ONE;
        if (ea.k === 'num' && eb.k === 'num') return eb.v.cmp(ea.v);
        return compare(ea, eb);
    }
    if (x.length !== y.length) return y.length - x.length;
    return coefficient(b)[0].cmp(coefficient(a)[0]);
}
const byBase = (a, b) => compareAtoms(a.k === 'pow' ? a.args[0] : a, b.k === 'pow' ? b.args[0] : b) || compare(a, b);

// ---- Sums ----

/** [c, rest] with e = c rest, c a Q. */
export function coefficient(e) {
    if (e.k === 'num') return [e.v, ONE];
    if (e.k !== 'mul' || e.args[0].k !== 'num') return [Q1, e];
    const rest = e.args.length === 2 ? e.args[1] : make('mul', '', e.args.slice(1), null);
    return [e.args[0].v, rest];
}
function scaled(c, rest) {
    if (rest === ONE) return num(c);
    if (c.isOne()) return rest;
    return make('mul', '', rest.k === 'mul' ? [num(c), ...rest.args] : [num(c), rest], null);
}
const list = (xs) => (xs.length === 1 && Array.isArray(xs[0]) ? xs[0] : xs).map(ex);

export function add(...xs) {
    let c = Q0, up = false, down = false, undef = false;
    const terms = new Map();
    const take = (e) => {
        if (e.k === 'num') c = c.add(e.v);
        else if (e.k === 'add') e.args.forEach(take);
        else if (e === UNDEF) undef = true;
        else if (e === INF) up = true;
        else if (e === NEG_INF) down = true;
        else {
            const [k, rest] = coefficient(e), t = terms.get(rest);
            terms.set(rest, t ? t.add(k) : k);
        }
    };
    list(xs).forEach(take);
    if (undef || (up && down)) return UNDEF;
    if (up || down) return up ? INF : NEG_INF;
    const out = [];
    for (const [rest, k] of terms) if (!k.isZero()) out.push(scaled(k, rest));
    out.sort(compare);
    if (!c.isZero()) out.push(num(c));
    return out.length === 0 ? ZERO : out.length === 1 ? out[0] : make('add', '', out, null);
}
export const sub = (a, b) => add(ex(a), mul(MINUS, ex(b)));
export const neg = (a) => mul(MINUS, a);

// ---- Products ----

export function mul(...xs) {
    let c = Q1, infinite = false, undef = false, merged = false;
    const bases = new Map();
    const push = (b, e, whole) => {
        const g = bases.get(b);
        if (g) { g.e.push(e); g.whole = null; merged = true; } else bases.set(b, { e: [e], whole });
    };
    const take = (f) => {
        if (f.k === 'num') c = c.mul(f.v);
        else if (f.k === 'mul') f.args.forEach(take);
        else if (f.k === 'pow') push(f.args[0], f.args[1], f);
        else if (f === UNDEF) undef = true;
        else if (f === INF) infinite = true;
        else push(f, ONE, f);
    };
    list(xs).forEach(take);
    if (undef) return UNDEF;
    let out = [];
    for (const [b, g] of bases) out.push(g.whole || pow(b, add(g.e)));
    // Powers brought together may have become numbers or products.
    if (merged && out.some((f) => f.k === 'num' || f.k === 'mul' || f === UNDEF || f === INF || (f.k !== 'pow' && !bases.has(f))))
        return mul(num(c), infinite ? INF : ONE, ...out);
    if (infinite) {
        if (c.isZero()) return UNDEF;
        let s = c.sign();
        for (const f of out) { const t = signOf(f); if (t === null) { s = null; break; } s *= t; }
        if (s === 0) return UNDEF;
        if (s !== null) return s > 0 ? INF : NEG_INF;
        out.push(INF);
    }
    if (c.isZero()) return ZERO;
    if (!out.length) return num(c);
    if (out.length === 1) {
        if (c.isOne()) return out[0];
        if (out[0].k === 'add') return add(out[0].args.map((t) => mul(num(c), t)));
    }
    out = out.sort(byBase);
    return make('mul', '', c.isOne() ? out : [num(c), ...out], null);
}
export const div = (a, b) => mul(ex(a), pow(ex(b), MINUS));

// ---- Powers ----

/** The greatest fraction c > 0 that every term's coefficient is a whole multiple of, with the first term's sign. */
export function contentOf(sum) {
    let n = 0n, d = 1n;
    for (const t of sum.args) { const [c] = coefficient(t); n = gcd(n, c.n); d = lcm(d, c.d); }
    const c = new Q(n, d);
    return coefficient(sum.args[0])[0].n < 0n ? c.neg() : c;
}

const primeParts = new Map();
function primesOf(n) {
    let f = primeParts.get(n);
    if (!f) primeParts.set(n, f = factorInt(n, 4000));
    return f;
}

function numberPower(q, r) {
    if (r.d === 1n) {
        const size = (bitLength(q.n) + bitLength(q.d)) * Math.abs(Number(r.n));
        if (size > 4000000 && !q.abs().isOne()) return make('pow', '', [num(q), num(r)], null);
        if (q.n === -1n && q.d === 1n) return r.n % 2n === 0n ? ONE : MINUS;
        return num(q.pow(Number(r.n)));
    }
    if (q.n < 0n) {
        if (q.n !== -1n || q.d !== 1n) return mul(numberPower(Q.of(-1n), r), numberPower(q.neg(), r));
        const turns = r.sub(new Q(2n * fdiv(r.n, 2n * r.d), 1n));   // in (0, 2)
        const over = turns.cmp(Q1) > 0, half = make('pow', '', [MINUS, num(over ? turns.sub(Q1) : turns)], null);
        return over ? make('mul', '', [MINUS, half], null) : half;
    }
    let whole = Q1;
    const roots = [];
    const parts = (n, sign) => {
        if (n === 1n) return;
        for (const [p, k] of primesOf(n)) {
            const e = r.mul(new Q(BigInt(sign * k), 1n)), w = e.floor(), rest = e.sub(new Q(w, 1n));
            if (w !== 0n) whole = whole.mul(new Q(p, 1n).pow(Number(w)));
            if (rest.n !== 0n) roots.push(make('pow', '', [num(p), num(rest)], null));
        }
    };
    parts(q.n, 1);
    parts(q.d, -1);
    if (!roots.length) return num(whole);
    if (roots.length === 1 && whole.isOne()) return roots[0];
    roots.sort(byBase);
    return make('mul', '', whole.isOne() ? roots : [num(whole), ...roots], null);
}

// A number to a power that is not a number: numeric parts of the exponent come out,
// and the base is brought to a whole number that is no power itself.
function numberToSymbolic(b, e) {
    const q = b.v;
    if (e.k === 'add') {
        const last = e.args[e.args.length - 1];
        if (last.k === 'num') return mul(numberPower(q, last.v), pow(b, add(e.args.slice(0, -1))));
    }
    if (q.n < 0n) {
        if (q.n !== -1n || q.d !== 1n) return mul(pow(MINUS, e), pow(num(q.neg()), e));
        const [c, rest] = coefficient(e);
        if (c.d === 1n && isInteger(rest)) {
            if (c.n % 2n === 0n) return ONE;
            if (!c.isOne()) return pow(MINUS, rest);
        }
        return make('pow', '', [b, e], null);
    }
    if (q.d !== 1n) return mul(pow(num(q.n), e), pow(num(q.d), neg(e)));
    const [r, k] = perfectPower(q.n);
    return k > 1 ? pow(num(r), mul(num(k), e)) : make('pow', '', [b, e], null);
}

// e^x: logarithms and whole and fractional turns come out of the exponent.
function expOf(e) {
    const kept = [], out = [];
    for (const t of e.k === 'add' ? e.args : [e]) {
        const [c, rest] = coefficient(t);
        if (rest === IPI) { out.push(numberPower(Q.of(-1n), c)); continue; }
        const fs = rest.k === 'mul' ? rest.args : [rest], i = fs.findIndex((f) => f.k === 'fn' && f.name === 'log');
        if (i >= 0) out.push(pow(fs[i].args[0], mul(num(c), ...fs.filter((_, j) => j !== i))));
        else kept.push(t);
    }
    const left = out.length ? add(kept) : e;
    const core = left === ZERO ? ONE : left === ONE ? E : left === UNDEF ? UNDEF : left === INF ? INF : left === NEG_INF ? ZERO : make('pow', '', [E, left], null);
    return out.length ? mul(core, ...out) : core;
}

export function pow(b, e) {
    b = ex(b); e = ex(e);
    if (b === UNDEF || e === UNDEF) return UNDEF;
    if (e === ONE) return b;
    if (e === ZERO) return b === INF || b === NEG_INF ? UNDEF : ONE;
    if (b === ONE) return e === INF || e === NEG_INF ? UNDEF : ONE;
    if (b === E) return expOf(e);
    if (e === INF || e === NEG_INF) {
        const s = signOf(b), t = s === 1 ? signOf(sub(b, ONE)) : null;
        if (t) return (t > 0) === (e === INF) ? INF : ZERO;
        return UNDEF;
    }
    if (b === ZERO) {
        const s = signOf(e);
        return s === 1 ? ZERO : s === null ? make('pow', '', [b, e], null) : UNDEF;
    }
    if (b === INF) {
        const s = signOf(e);
        return s === 1 ? INF : s === -1 ? ZERO : make('pow', '', [b, e], null);
    }
    if (b.k === 'num') return e.k === 'num' ? numberPower(b.v, e.v) : numberToSymbolic(b, e);
    if (b.k === 'pow') {
        const [b0, e0] = b.args;
        const inner = e0.k === 'num' && e0.v.cmp(new Q(-1n, 1n)) > 0 && e0.v.cmp(Q1) <= 0;
        if (isInteger(e) || inner || (isReal(e0) && isNonneg(b0))) return pow(b0, mul(e0, e));
        if (isInt(e0) && e0.v.n % 2n === 0n && isReal(b0)) return pow(fn('abs', b0), mul(e0, e));
    }
    if (b.k === 'mul') {
        if (isInteger(e)) return mul(b.args.map((a) => pow(a, e)));
        const out = [], rest = [];
        for (const a of b.args) {
            if (a.k === 'num') {
                if (a.v.n < 0n) rest.push(MINUS);
                if (a !== MINUS) out.push(pow(num(a.v.abs()), e));
            } else (isNonneg(a) ? out : rest).push(isNonneg(a) ? pow(a, e) : a);
        }
        if (out.length) return rest.length ? mul(pow(mul(rest), e), ...out) : mul(out);
    }
    if (b.k === 'add' && e.k === 'num') {
        let c = contentOf(b);
        if (e.v.d !== 1n) c = c.abs();
        if (!c.isOne()) return mul(numberPower(c, e.v), pow(add(b.args.map((t) => mul(num(c.inv()), t))), e));
    }
    return make('pow', '', [b, e], null);
}
export const sqrt = (a) => pow(ex(a), HALF);
export const exp = (a) => pow(E, ex(a));

// ---- Functions and relations ----

/** name -> { canon(...args) -> Expr or null, d(...args) -> [partial derivatives] }; functions.js fills it. */
export const FUNCTIONS = new Map();
export function fn(name, ...args) {
    args = args.map(ex);
    const f = FUNCTIONS.get(name);
    if (f) {
        if (args.includes(UNDEF)) return UNDEF;
        const r = f.canon ? f.canon(...args) : null;
        if (r) return r;
    }
    return make('fn', name, args, null);
}
export const log = (a) => fn('log', a), sin = (a) => fn('sin', a), cos = (a) => fn('cos', a), tan = (a) => fn('tan', a);
export const TRUE = make('fn', 'true', NONE, null), FALSE = make('fn', 'false', NONE, null);

/** A relation. `>` and `>=` are turned round. Between known numbers it is true or false. */
export function rel(op, a, b) {
    a = ex(a); b = ex(b);
    if (op === '==') op = '=';
    if (op === '>' || op === '>=') return rel(op === '>' ? '<' : '<=', b, a);
    if (a === b && a !== UNDEF) return op === '=' || op === '<=' ? TRUE : FALSE;
    if (isConstant(a) && isConstant(b) && a !== UNDEF && b !== UNDEF) {
        const s = signOf(sub(a, b));
        if (s !== null) return (op === '=' ? s === 0 : op === '!=' ? s !== 0 : op === '<' ? s < 0 : s <= 0) ? TRUE : FALSE;
    }
    return make('rel', op, [a, b], null);
}
export const equation = (a, b) => rel('=', a, b);

// ---- Going through ----

/** The same kind of expression over other arguments. */
export function rebuild(e, args) {
    if (args.every((a, i) => a === e.args[i])) return e;
    switch (e.k) {
    case 'add': return add(args);
    case 'mul': return mul(args);
    case 'pow': return pow(args[0], args[1]);
    case 'rel': return rel(e.name, args[0], args[1]);
    default: return fn(e.name, ...args);
    }
}
/** Each part, from the innermost out, given to `f`, which answers what stands in its place (or null to keep it). */
export function mapExpr(e, f, memo = new Map()) {
    let r = memo.get(e);
    if (r) return r;
    r = e.args.length ? rebuild(e, e.args.map((a) => mapExpr(a, f, memo))) : e;
    r = f(r) || r;
    memo.set(e, r);
    return r;
}
/** Put others in place of parts, all at once: pairs [what, by what]. A bound variable is left alone. */
export function subs(e, pairs) {
    const by = new Map(pairs.map(([a, b]) => [ex(a), ex(b)])), memo = new Map();
    const go = (x) => {
        const known = by.get(x) || memo.get(x);
        if (known) return known;
        let r = x;
        if (x.args.length) {
            const bound = x.k === 'fn' && BOUND.get(x.name);
            if (bound && by.has(x.args[bound.at])) {
                const inner = [...by].filter(([a]) => a !== x.args[bound.at]);
                r = rebuild(x, x.args.map((a, i) => (i === bound.at ? a : i > bound.at ? go(a) : subs(a, inner))));
            } else r = rebuild(x, x.args.map(go));
        }
        memo.set(x, r);
        return r;
    };
    return go(e);
}

/** Terms of a sum, factors of a product (the number first), base and exponent of anything. */
export const termsOf = (e) => (e.k === 'add' ? e.args : [e]);
export const factorsIn = (e) => (e.k === 'mul' ? e.args : [e]);
export const powerOf = (e) => (e.k === 'pow' ? e.args : [e, ONE]);

/** e = numerator / denominator by the signs of the exponents, nothing multiplied out. */
export function fraction(e) {
    const top = [], bottom = [];
    for (const f of factorsIn(e)) {
        if (f.k === 'num') { top.push(num(f.v.n)); bottom.push(num(f.v.d)); continue; }
        const [b, x] = powerOf(f);
        if (f.k === 'pow' && coefficient(x)[0].n < 0n) bottom.push(pow(b, neg(x)));
        else top.push(f);
    }
    return [mul(top), mul(bottom)];
}
/** How many nodes an expression has, shared ones counted each time (up to a limit). */
export function sizeOf(e, limit = 1e6) {
    let n = 0;
    const go = (x) => { if (++n < limit) x.args.forEach(go); };
    go(e);
    return n;
}
