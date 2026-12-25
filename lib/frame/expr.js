// lib/frame/expr.js — expressions over a row, written as text or built from
// col(), and kept as plain data so that they can be planned, compiled, shown
// and sent to a worker.
//
//   'price * qty > 100 and city in ("Oslo", "Bergen")'
//   col('price').mul(col('qty')).gt(100).and(col('city').isIn(['Oslo', 'Bergen']))
//
// Nodes: { op: 'col', name }, { op: 'lit', value }, { op: 'bin', fn, a, b },
// { op: 'not', a }, { op: 'call', fn, args }, { op: 'agg', fn, args },
// { op: 'win', fn, args }.

/** What sums a group up. `by row` ones run inside the loop over the rows; the rest need a group's values together. */
export const AGGS = {
    count: 1, sum: 1, mean: 1, avg: 1, min: 1, max: 1, variance: 1, sd: 1, first: 1, last: 1,
    median: 0, quantile: 0, nunique: 0, mode: 0, skewness: 0, kurtosis: 0, corr: 0, mad: 0, iqr: 0, texts: 0,
};
/** What gives each row a value from the rows about it, in a window(). */
export const WINDOWS = new Set(['row_number', 'rank', 'dense_rank', 'percent_rank', 'ntile', 'lag', 'lead', 'diff', 'pct_change', 'cumsum', 'cummean', 'cummin', 'cummax', 'ffill', 'bfill', 'interpolate', 'ewm',
    'rolling_sum', 'rolling_mean', 'rolling_min', 'rolling_max', 'rolling_sd', 'rolling_median', 'rolling_count', 'first_value', 'last_value']);

export class Expr {
    constructor(node) { this.node = node; }
    toString() { return show(this.node); }
}
const bin = (fn, a, b) => ({ op: 'bin', fn, a, b });
const lit = (value) => (value instanceof Date ? { op: 'lit', value: +value, date: true } : { op: 'lit', value: value === undefined ? null : value });
/** An expression or a plain value as a node: a text here is a text, not an expression. */
const node = (x) => (x instanceof Expr ? x.node : Array.isArray(x) ? { op: 'list', items: x.map((v) => node(v)) } : lit(x));
export const literal = (x) => new Expr(lit(x));
export const col = (name) => new Expr({ op: 'col', name });

const BINARY = { add: '+', sub: '-', mul: '*', div: '/', mod: '%', pow: '**', gt: '>', gte: '>=', lt: '<', lte: '<=', eq: '==', ne: '!=', and: 'and', or: 'or' };
for (const [name, fn] of Object.entries(BINARY)) Expr.prototype[name] = function (x) { return new Expr(bin(fn, this.node, node(x))); };
Expr.prototype.not = function () { return new Expr({ op: 'not', a: this.node }); };
Expr.prototype.isIn = function (list) { return new Expr({ op: 'call', fn: 'in', args: [this.node, node([...list])] }); };
Expr.prototype.call = function (fn, ...args) { return call(fn, this, ...args); };
Expr.prototype.isNull = function () { return call('is_null', this); };
Expr.prototype.coalesce = function (x) { return call('coalesce', this, x); };

/** Any function of an expression by its name: call('round', col('x'), 2). */
export function call(fn, ...args) { return new Expr(callNode(fn, args.map(node))); }
/** `test ? a : b`, as an expression. */
export const when = (test, a, b) => new Expr({ op: 'call', fn: 'if', args: [expr(test), node(a), node(b)] });

function callNode(fn, args) {
    if (AGGS[fn] !== undefined) return { op: 'agg', fn: fn === 'avg' ? 'mean' : fn, args };
    return { op: WINDOWS.has(fn) ? 'win' : 'call', fn, args };
}

/** What a verb was given as a node: an Expr, a text (read as an expression), a number, a Date. */
export function expr(x) {
    if (x instanceof Expr) return x.node;
    if (typeof x === 'string') return parse(x);
    if (x && typeof x === 'object' && x.op) return x;
    return node(x);
}

// --- reading ---------------------------------------------------------------------------

const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|`([^`]+)`|([\p{L}_$][\p{L}\p{N}_$.]*)|(\*\*|===|!==|==|!=|<>|<=|>=|&&|\|\||[-+*/%<>=!?:(),\[\]]))/uy;
const WORDS = { and: 'and', or: 'or', not: '!', in: 'in', is: 'is', like: 'like', between: 'between' };
const SAME = { '===': '==', '=': '==', '!==': '!=', '<>': '!=', '&&': 'and', '||': 'or' };
const cache = new Map();

/** Text as a node; `**`, `* / %`, `+ -`, comparisons, `not`, `and`, `or`, `? :` bind in that order. */
export function parse(text) {
    const had = cache.get(text);
    if (had) return had;
    const toks = [];
    TOKEN.lastIndex = 0;
    let at = 0;
    while (at < text.length) {
        if (!text.slice(at).trim()) break;
        TOKEN.lastIndex = at;
        const m = TOKEN.exec(text);
        if (!m) throw bad(text, at, `cannot read "${text.slice(at).trim().slice(0, 12)}"`);
        if (m[1] !== undefined) toks.push({ k: 'num', v: Number(m[1]), at });
        else if (m[2] !== undefined) toks.push({ k: 'str', v: m[2].slice(1, -1).replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t' })[c] || c), at });
        else if (m[3] !== undefined) toks.push({ k: 'name', v: m[3], at });
        else if (m[4] !== undefined) { const w = WORDS[m[4].toLowerCase()]; toks.push(w ? { k: 'op', v: w, at } : { k: 'name', v: m[4], word: true, at }); }
        else toks.push({ k: 'op', v: SAME[m[5]] || m[5], at });
        at = TOKEN.lastIndex;
    }
    let p = 0;
    const is = (v) => p < toks.length && toks[p].k === 'op' && toks[p].v === v;
    const eat = (v) => (is(v) ? (p++, true) : false);
    const need = (v) => { if (!eat(v)) throw bad(text, p < toks.length ? toks[p].at : text.length, `expected "${v}"`); };

    const ternary = () => { const c = or(); if (!eat('?')) return c; const a = ternary(); need(':'); return { op: 'call', fn: 'if', args: [c, a, ternary()] }; };
    const or = () => { let a = and(); while (eat('or')) a = bin('or', a, and()); return a; };
    const and = () => { let a = not(); while (eat('and')) a = bin('and', a, not()); return a; };
    const not = () => (eat('!') ? { op: 'not', a: not() } : compare());
    const compare = () => {
        let a = sum();
        for (;;) {
            const flip = is('!') && toks[p + 1] && ['in', 'like', 'between'].includes(toks[p + 1].v) ? (p++, true) : false;
            let e = null;
            if (eat('in')) { const close = eat('[') ? ']' : (need('('), ')'), items = []; while (!is(close)) { items.push(ternary()); if (!eat(',')) break; } need(close); e = { op: 'call', fn: 'in', args: [a, { op: 'list', items }] }; }
            else if (eat('like')) e = { op: 'call', fn: 'like', args: [a, sum()] };
            else if (eat('between')) { const lo = sum(); need('and'); e = bin('and', bin('>=', a, lo), bin('<=', a, sum())); }
            else if (eat('is')) { const no = eat('!'), t = toks[p++]; if (!t || String(t.v).toLowerCase() !== 'null') throw bad(text, t ? t.at : text.length, 'expected "null" after "is"'); e = { op: 'call', fn: 'is_null', args: [a] }; if (no) e = { op: 'not', a: e }; }
            else { const o = ['==', '!=', '<=', '>=', '<', '>'].find((v) => is(v)); if (!o) return a; p++; e = bin(o, a, sum()); }
            a = flip ? { op: 'not', a: e } : e;
        }
    };
    const sum = () => { let a = term(); for (;;) { if (eat('+')) a = bin('+', a, term()); else if (eat('-')) a = bin('-', a, term()); else return a; } };
    const term = () => { let a = unary(); for (;;) { const o = ['*', '/', '%'].find((v) => is(v)); if (!o) return a; p++; a = bin(o, a, unary()); } };
    const unary = () => {
        if (eat('-')) { const a = unary(); return a.op === 'lit' && typeof a.value === 'number' ? lit(-a.value) : bin('-', lit(0), a); }
        if (eat('+')) return unary();
        const a = atom();
        return eat('**') ? bin('**', a, unary()) : a;
    };
    const atom = () => {
        const t = toks[p++];
        if (!t) throw bad(text, text.length, 'it ends too soon');
        if (t.k === 'num' || t.k === 'str') return lit(t.v);
        if (t.k === 'op' && t.v === '(') { const a = ternary(); need(')'); return a; }
        if (t.k !== 'name') throw bad(text, t.at, `did not expect "${t.v}"`);
        if (t.word && eat('(')) {
            const args = [];
            while (!is(')')) { if (eat('*')) continue; args.push(ternary()); if (!eat(',')) break; }
            need(')');
            return callNode(t.v.toLowerCase(), args);
        }
        if (t.word) { const w = t.v.toLowerCase(); if (w === 'null') return lit(null); if (w === 'true' || w === 'false') return lit(w === 'true'); }
        return { op: 'col', name: t.v };
    };
    const e = ternary();
    if (p < toks.length) throw bad(text, toks[p].at, `did not expect "${toks[p].v}"`);
    if (cache.size > 2000) cache.clear();
    cache.set(text, e);
    return e;
}
const bad = (text, at, why) => new Error(`frame: ${why} at ${at + 1} in the expression: ${text}`);

// --- looking at them ---------------------------------------------------------------------

export function walk(e, f) {
    f(e);
    if (e.a) walk(e.a, f);
    if (e.b) walk(e.b, f);
    for (const x of e.args || e.items || []) walk(x, f);
}
/** The columns an expression reads. */
export function columnsOf(e, into = new Set()) { walk(e, (n) => { if (n.op === 'col') into.add(n.name); }); return into; }
export function has(e, op) { let found = false; walk(e, (n) => { if (n.op === op) found = true; }); return found; }

/** The expression with each node `f` answers for replaced by its answer. */
export function rewrite(e, f) {
    const r = f(e);
    if (r) return r;
    const out = { ...e };
    if (e.a) out.a = rewrite(e.a, f);
    if (e.b) out.b = rewrite(e.b, f);
    if (e.args) out.args = e.args.map((x) => rewrite(x, f));
    if (e.items) out.items = e.items.map((x) => rewrite(x, f));
    return out;
}

/** The expression as text. */
export function show(e) {
    switch (e.op) {
        case 'col': return /^[\p{L}_$][\p{L}\p{N}_$.]*$/u.test(e.name) && !WORDS[e.name.toLowerCase()] ? e.name : '`' + e.name + '`';
        case 'lit': return e.date ? `"${new Date(e.value).toISOString()}"` : typeof e.value === 'string' ? JSON.stringify(e.value) : String(e.value);
        case 'bin': return `(${show(e.a)} ${e.fn} ${show(e.b)})`;
        case 'not': return `not ${show(e.a)}`;
        case 'list': return `(${e.items.length > 8 ? e.items.slice(0, 8).map(show).join(', ') + ', …' : e.items.map(show).join(', ')})`;
        default: return e.fn === 'in' ? `${show(e.args[0])} in ${show(e.args[1])}` : `${e.fn}(${e.args.map(show).join(', ')})`;
    }
}

/** "no column", with what there is and the name that may have been meant. */
export function noColumn(name, names) {
    const low = String(name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    let best = null, least = Math.max(1, Math.floor(low.length / 3)) + 1;
    for (const n of names) { const d = distance(low, n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), least); if (d < least) { least = d; best = n; } }
    const all = names.length > 30 ? names.slice(0, 30).join(', ') + `, and ${names.length - 30} more` : names.join(', ');
    return new Error(`frame: no column "${name}"${best ? `; is it "${best}"?` : ''} (there are ${all || 'none'})`);
}
function distance(a, b, stop) {
    if (Math.abs(a.length - b.length) >= stop) return stop;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
}
