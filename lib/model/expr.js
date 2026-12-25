// lib/model/expr.js — expressions and equations as text: read, differentiated,
// simplified and turned into JavaScript. The acausal components write their
// equations in it, and SPICE netlists their {parameters}.
//
//   const e = parse('a*x^2 + sin(x)');
//   text(diff(e, 'x'));                    // '2*a*x + cos(x)'
//   evaluate(e, { a: 1, x: 2 });
//
// Written: + - * / ^, comparisons, `and` `or` `not` (and && || !), numbers with
// exponents, names with dots (p.v), `time`, `pi`, der(x), if(condition, then,
// else), and the functions of FUNCTIONS. An equation is `left = right`.
//
// A node is { k: 'num', v } | { k: 'var', n, d } (d: how many times
// differentiated) | { k: '+', a, b } and the other operators | { k: 'neg', a }
// | { k: 'call', f, a: [...] } | { k: 'if', c, a, b }.

import { fail } from "./errors.js";

// Each function: its JavaScript, and its derivative by argument (given argument nodes and the call itself).
const D = (s) => { let t = null; return (a) => substitute(t || (t = parse(s)), (n) => (n.n === 'u' ? a[0] : n.n === 'v' ? a[1] : null)); };
export const FUNCTIONS = {
    sin: { js: 'Math.sin', f: Math.sin, d: [D('cos(u)')] }, cos: { js: 'Math.cos', f: Math.cos, d: [D('-sin(u)')] }, tan: { js: 'Math.tan', f: Math.tan, d: [D('1 + tan(u)^2')] },
    asin: { js: 'Math.asin', f: Math.asin, d: [D('1/sqrt(1 - u^2)')] }, acos: { js: 'Math.acos', f: Math.acos, d: [D('-1/sqrt(1 - u^2)')] }, atan: { js: 'Math.atan', f: Math.atan, d: [D('1/(1 + u^2)')] },
    atan2: { js: 'Math.atan2', f: Math.atan2, d: [D('v/(u^2 + v^2)'), D('-u/(u^2 + v^2)')] },
    sinh: { js: 'Math.sinh', f: Math.sinh, d: [D('cosh(u)')] }, cosh: { js: 'Math.cosh', f: Math.cosh, d: [D('sinh(u)')] }, tanh: { js: 'Math.tanh', f: Math.tanh, d: [D('1 - tanh(u)^2')] },
    exp: { js: 'Math.exp', f: Math.exp, d: [D('exp(u)')] }, log: { js: 'Math.log', f: Math.log, d: [D('1/u')] }, log10: { js: 'Math.log10', f: Math.log10, d: [D('0.4342944819032518/u')] },
    sqrt: { js: 'Math.sqrt', f: Math.sqrt, d: [D('0.5/sqrt(u)')] }, abs: { js: 'Math.abs', f: Math.abs, d: [D('sign(u)')] }, sign: { js: 'Math.sign', f: Math.sign, d: [D('0')] },
    min: { js: 'Math.min', f: Math.min, d: [D('if(u < v, 1, 0)'), D('if(u < v, 0, 1)')] }, max: { js: 'Math.max', f: Math.max, d: [D('if(u > v, 1, 0)'), D('if(u > v, 0, 1)')] },
    pow: { js: 'Math.pow', f: Math.pow, d: [D('v*u^(v - 1)'), D('u^v*log(u)')] }, floor: { js: 'Math.floor', f: Math.floor, d: [D('0')] },
    // Smooth forms for flows and friction: no infinite slope at zero, no exponential overflow.
    sqrts: { js: 'R.sqrts', f: (u, w) => u / Math.sqrt(Math.sqrt(u * u + w * w)), d: [D('(0.5*u^2 + v^2)/(u^2 + v^2)^1.25'), D('-0.5*u*v/(u^2 + v^2)^1.25')] },
    expl: { js: 'R.expl', f: (u, w) => (u < w ? Math.exp(u) : Math.exp(w) * (1 + u - w)), d: [D('if(u < v, exp(u), exp(v))'), D('0')] },
};
/** What compiled code reaches by the name R. */
export const RUNTIME = { sqrts: FUNCTIONS.sqrts.f, expl: FUNCTIONS.expl.f };

export const num = (v) => ({ k: 'num', v });
export const variable = (n, d = 0) => ({ k: 'var', n, d });
const isNum = (e, v) => e.k === 'num' && (v === undefined || e.v === v);

// --- reading -----------------------------------------------------------------------------

const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][\w]*(?:\.[A-Za-z_]\w*|\[\d+\])*)|(<=|>=|==|!=|&&|\|\||\*\*|[-+*/^(),<>=!]))/y;

function tokens(s) {
    const out = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < s.length) {
        const at = TOKEN.lastIndex, m = TOKEN.exec(s);
        if (!m) { if (/^\s*$/.test(s.slice(at))) break; fail('parse', `cannot read "${s}" at "${s.slice(at).trim()}"`, { equation: s }); }
        out.push(m[1] !== undefined ? { num: parseFloat(m[1]) } : m[2] !== undefined ? { name: m[2] } : { op: m[3] });
    }
    return out;
}

function reader(s) {
    const T = tokens(s);
    let i = 0;
    const is = (...ops) => i < T.length && ((T[i].op && ops.includes(T[i].op)) || (T[i].name && ops.includes(T[i].name)));
    const wrong = (want) => fail('parse', `cannot read "${s}": ${want}${i < T.length ? `, not "${T[i].op || T[i].name || T[i].num}"` : ' at its end'}`, { equation: s });
    const take = (op) => { if (!is(op)) wrong(`"${op}" is wanted`); i++; };
    const left = (next, ops) => () => { let a = next(); while (is(...Object.keys(ops))) { const op = T[i].op || T[i].name; i++; a = { k: ops[op], a, b: next() }; } return a; };
    const atom = () => {
        const t = T[i];
        if (!t) wrong('a value is wanted');
        if (t.num !== undefined) { i++; return num(t.num); }
        if (is('(')) { i++; const e = either(); take(')'); return e; }
        if (!t.name) wrong('a value is wanted');
        i++;
        if (!is('(')) return t.name === 'pi' ? num(Math.PI) : variable(t.name);
        i++;
        const a = [];
        while (!is(')')) { a.push(either()); if (is(',')) i++; else if (!is(')')) wrong('"," or ")" is wanted'); }
        i++;
        if (t.name === 'der') { if (a.length !== 1) wrong('der takes one argument'); return { k: 'der', a: a[0] }; }
        if (t.name === 'if') { if (a.length !== 3) wrong('if takes a condition and two values'); return { k: 'if', c: a[0], a: a[1], b: a[2] }; }
        const f = Object.hasOwn(FUNCTIONS, t.name) ? FUNCTIONS[t.name] : null;
        if (!f) fail('parse', `cannot read "${s}": there is no function ${t.name}; there are der, if, ${Object.keys(FUNCTIONS).join(', ')}`, { equation: s });
        if (a.length !== f.d.length) wrong(`${t.name} takes ${f.d.length} argument${f.d.length > 1 ? 's' : ''}`);
        return { k: 'call', f: t.name, a };
    };
    const power = () => { const a = atom(); if (is('^', '**')) { i++; return { k: '^', a, b: unary() }; } return a; };
    const unary = () => { if (is('-')) { i++; return { k: 'neg', a: unary() }; } if (is('+')) { i++; return unary(); } return power(); };
    const product = left(unary, { '*': '*', '/': '/' }), sum = left(product, { '+': '+', '-': '-' });
    const compared = left(sum, { '<': '<', '>': '>', '<=': '<=', '>=': '>=', '==': '==', '!=': '!=' });
    const negated = () => { if (is('!', 'not')) { i++; return { k: 'not', a: negated() }; } return compared(); };
    const both = left(negated, { '&&': 'and', and: 'and' }), either = left(both, { '||': 'or', or: 'or' });
    return { either, is, step: () => { i++; }, end: () => { if (i < T.length) wrong('an operator is wanted'); } };
}

export function parse(s) {
    if (typeof s === 'number') return num(s);
    const r = reader(s), e = r.either();
    r.end();
    return e;
}

/** `left = right` as { a, b, text }. */
export function parseEquation(s) {
    const r = reader(s), a = r.either();
    if (!r.is('=')) fail('parse', `"${s}" is no equation: "left = right" is wanted`, { equation: s });
    r.step();
    const b = r.either();
    r.end();
    return { a, b, text: s };
}

// --- working with them ---------------------------------------------------------------------

/** Rebuilds an expression, its children by `f`. */
export function map(e, f) {
    switch (e.k) {
        case 'num': case 'var': return e;
        case 'neg': case 'not': case 'der': return { ...e, a: f(e.a) };
        case 'call': return { ...e, a: e.a.map(f) };
        case 'if': return { k: 'if', c: f(e.c), a: f(e.a), b: f(e.b), m: e.m };
        default: return { k: e.k, a: f(e.a), b: f(e.b) };
    }
}

export function each(e, f) {
    f(e);
    switch (e.k) {
        case 'num': case 'var': return;
        case 'neg': case 'not': case 'der': each(e.a, f); return;
        case 'call': for (const a of e.a) each(a, f); return;
        case 'if': each(e.c, f);
        // falls through
        default: each(e.a, f); each(e.b, f);
    }
}

/** Every variable for which `by(node)` gives an expression, replaced. */
export function substitute(e, by) { return e.k === 'var' ? by(e) || e : map(e, (c) => substitute(c, by)); }

/** The variables in it, as a Map of key ("x", or "der(x)" and "der(der(x))") to node. */
export function variables(e) { const out = new Map(); each(e, (n) => { if (n.k === 'var') out.set(key(n), n); }); return out; }
export const key = (n) => 'der('.repeat(n.d) + n.n + ')'.repeat(n.d);

const OP = {
    '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '^': (a, b) => a ** b,
    '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b),
    and: (a, b) => +(!!a && !!b), or: (a, b) => +(!!a || !!b),
};

/** Its value, for `values` an object or a function of the variable's node. */
export function evaluate(e, values = {}) {
    const look = typeof values === 'function' ? values : (n) => { const v = values[key(n)]; if (v === undefined) fail('input', `"${text(e)}" needs ${key(n)}, which has no value`, { equation: text(e) }); return v; };
    const go = (n) => {
        switch (n.k) {
            case 'num': return n.v;
            case 'var': return look(n);
            case 'neg': return -go(n.a);
            case 'not': return go(n.a) ? 0 : 1;
            case 'call': return FUNCTIONS[n.f].f(...n.a.map(go));
            case 'if': return go(n.c) ? go(n.a) : go(n.b);
            case 'der': return fail('input', `der() has no value in "${text(e)}"`);
            default: return OP[n.k](go(n.a), go(n.b));
        }
    };
    return go(e);
}

/** Constants folded and nothings dropped. */
export function simplify(e) {
    if (e.k === 'num' || e.k === 'var') return e;
    const s = map(e, simplify), { a, b } = s;
    switch (s.k) {
        case 'neg': return isNum(a) ? num(-a.v) : a.k === 'neg' ? a.a : s;
        case 'not': return isNum(a) ? num(a.v ? 0 : 1) : s;
        case 'der': return isNum(a) ? num(0) : s;
        case 'call': return a.every((x) => isNum(x)) ? num(FUNCTIONS[s.f].f(...a.map((x) => x.v))) : s;
        case 'if': return isNum(s.c) ? (s.c.v ? a : b) : isNum(a) && isNum(b) && a.v === b.v ? a : s;
        default:
    }
    if (isNum(a) && isNum(b)) return num(OP[s.k](a.v, b.v));
    switch (s.k) {
        case '+': return isNum(a, 0) ? b : isNum(b, 0) ? a : b.k === 'neg' ? { k: '-', a, b: b.a } : s;
        case '-': return isNum(b, 0) ? a : isNum(a, 0) ? simplify({ k: 'neg', a: b }) : b.k === 'neg' ? { k: '+', a, b: b.a } : s;
        case '*':
            if (isNum(a, 0) || isNum(b, 0)) return num(0);
            if (isNum(a, 1)) return b;
            if (isNum(b, 1)) return a;
            if (isNum(a, -1)) return simplify({ k: 'neg', a: b });
            if (isNum(b, -1)) return simplify({ k: 'neg', a });
            if (isNum(b)) return simplify({ k: '*', a: b, b: a });
            if (isNum(a) && b.k === '*' && isNum(b.a)) return simplify({ k: '*', a: num(a.v * b.a.v), b: b.b });
            if (a.k === 'neg') return simplify({ k: 'neg', a: { k: '*', a: a.a, b } });
            if (b.k === 'neg') return simplify({ k: 'neg', a: { k: '*', a, b: b.a } });
            return s;
        case '/': return isNum(a, 0) ? num(0) : isNum(b, 1) ? a : isNum(b, -1) ? simplify({ k: 'neg', a }) : s;
        case '^': return isNum(b, 1) ? a : isNum(b, 0) ? num(1) : s;
        default: return s;
    }
}

/** The derivative by whatever `by` says: for each variable node, the expression of its own derivative (or null for none). */
export function derivative(e, by) {
    const d = (n) => {
        switch (n.k) {
            case 'num': return num(0);
            case 'var': return by(n) || num(0);
            case 'neg': return { k: 'neg', a: d(n.a) };
            case '+': case '-': return { k: n.k, a: d(n.a), b: d(n.b) };
            case '*': return { k: '+', a: { k: '*', a: d(n.a), b: n.b }, b: { k: '*', a: n.a, b: d(n.b) } };
            case '/': return { k: '-', a: { k: '/', a: d(n.a), b: n.b }, b: { k: '/', a: { k: '*', a: n, b: d(n.b) }, b: n.b } };
            case '^': {
                const db = simplify(d(n.b)), da = { k: '*', a: { k: '*', a: n.b, b: { k: '^', a: n.a, b: simplify({ k: '-', a: n.b, b: num(1) }) } }, b: d(n.a) };
                return isNum(db, 0) ? da : { k: '+', a: da, b: { k: '*', a: { k: '*', a: n, b: { k: 'call', f: 'log', a: [n.a] } }, b: db } };
            }
            case 'call': return n.a.map((a, i) => ({ k: '*', a: FUNCTIONS[n.f].d[i](n.a), b: d(a) })).reduce((p, q) => ({ k: '+', a: p, b: q }));
            case 'if': return { k: 'if', c: n.c, a: d(n.a), b: d(n.b), m: n.m };
            case 'der': return fail('structure', `der() of an expression is not reduced yet: ${text(n)}`);
            default: return num(0);
        }
    };
    return simplify(d(e));
}

/** The partial derivative by one variable, given by its key. */
export const diff = (e, name) => derivative(e, (n) => (key(n) === name ? num(1) : null));

/** The derivative by time: x becomes der(x). `fixed(node)` says what does not change with time. */
export const byTime = (e, fixed = () => false) => derivative(e, (n) => (n.n === 'time' ? num(1) : fixed(n) ? null : variable(n.n, n.d + 1)));

/** der(expression) spread out until only variables are differentiated. */
export function expandDer(e, fixed) { const s = map(e, (c) => expandDer(c, fixed)); return s.k === 'der' ? byTime(s.a, fixed) : s; }

// --- writing ---------------------------------------------------------------------------------

const RANK = { or: 1, and: 2, not: 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '==': 4, '!=': 4, '+': 5, '-': 5, '*': 6, '/': 6, neg: 7, '^': 8 };

/** As one would write it. */
export function text(e, above = 0) {
    const wrap = (s, r) => (r < above ? `(${s})` : s);
    switch (e.k) {
        case 'num': return e.v < 0 && above > 5 ? `(${+e.v.toPrecision(12)})` : String(+e.v.toPrecision(12));
        case 'var': return key(e);
        case 'neg': return wrap(`-${text(e.a, 7)}`, 7);
        case 'not': return wrap(`not ${text(e.a, 3)}`, 3);
        case 'der': return `der(${text(e.a)})`;
        case 'call': return `${e.f}(${e.a.map((a) => text(a)).join(', ')})`;
        case 'if': return `if(${text(e.c)}, ${text(e.a)}, ${text(e.b)})`;
        default: { const r = RANK[e.k], tight = e.k === '*' || e.k === '/' || e.k === '^' ? '' : ' '; return wrap(`${text(e.a, e.k === '^' ? 9 : r)}${tight}${e.k}${tight}${text(e.b, e.k === '^' ? 8 : r + (e.k === '-' || e.k === '/' ? 1 : 0))}`, r); }
    }
}

const JS = { '^': (a, b) => `Math.pow(${a}, ${b})`, '==': (a, b) => `(${a} === ${b})`, '!=': (a, b) => `(${a} !== ${b})`, and: (a, b) => `(${a} && ${b})`, or: (a, b) => `(${a} || ${b})` };

/** As JavaScript; `name(node)` gives each variable's code, `mode(node)` an if's condition in place of its own. */
export function code(e, name, mode = null) {
    const go = (n) => {
        switch (n.k) {
            case 'num': return n.v < 0 || Object.is(n.v, -0) ? `(${n.v})` : String(n.v);
            case 'var': return name(n);
            case 'neg': return `(-${go(n.a)})`;
            case 'not': return `(!${go(n.a)})`;
            case 'call': return `${FUNCTIONS[n.f].js}(${n.a.map(go).join(', ')})`;
            case 'if': return `(${mode ? mode(n) : go(n.c)} ? ${go(n.a)} : ${go(n.b)})`;
            case '^': if (isNum(n.b, 2)) { const a = go(n.a); if (a.length < 40) return `(${a} * ${a})`; } return JS['^'](go(n.a), go(n.b));
            default: return JS[n.k] ? JS[n.k](go(n.a), go(n.b)) : `(${go(n.a)} ${n.k} ${go(n.b)})`;
        }
    };
    return go(e);
}
