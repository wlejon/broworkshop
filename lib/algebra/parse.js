// lib/algebra/parse.js: expressions from text: "2x^2 + sin(x)/3", "y'' + y = 0".
//
// + - * / ^ (or **), ! after a number or name, relations = != < <= > >=, functions by
// name with or without brackets around one argument (sin x, sin^2(x)). Two things side by
// side are multiplied, as * would: 1/2x is x/2. pi, e, i, oo are what they say.
// f, g and h before a bracket, and longer names that are not known, are unknown functions;
// others are symbols.

import { Q } from './num.js';
import { E, EULER, FALSE, FUNCTIONS, I, INF, MINUS, PI, TRUE, add, div, ex, fn, hooks, mul, neg, num, pow, rel, sym } from './core.js';
import './functions.js';

/** What could not be read, and where: `at` an offset in the text, `line` and `column` from 1. */
export class ParseError extends Error {
    constructor(message, source, at) {
        const before = source.slice(0, at), line = before.split('\n').length, column = at - before.lastIndexOf('\n');
        super(`${message} at ${line}:${column}: ${source.slice(Math.max(0, at - 20), at)}»${source.slice(at, at + 20)}`);
        this.name = 'ParseError';
        this.at = at; this.line = line; this.column = column; this.reason = message;
    }
}

const NAMED = { pi: PI, 'π': PI, e: E, i: I, I, oo: INF, 'infinity': INF, '∞': INF, EulerGamma: EULER, true: TRUE, false: FALSE };
const isLetter = (c) => /[A-Za-z_]/.test(c) || c > '\u007f' && !/[−×·÷≤≥≠∞√]/.test(c);

function tokens(source) {
    const out = [];
    let at = 0;
    while (at < source.length) {
        const c = source[at];
        if (/\s/.test(c)) { at++; continue; }
        const number = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(source.slice(at, at + 400));
        if (number) { out.push({ t: 'num', v: number[0], at }); at += number[0].length; continue; }
        if (isLetter(c)) {
            let end = at + 1;
            while (end < source.length && (isLetter(source[end]) || /\d/.test(source[end]))) end++;
            out.push({ t: 'name', v: source.slice(at, end), at });
            at = end;
            continue;
        }
        const two = source.slice(at, at + 2), op = ['**', '<=', '>=', '!=', '=='].includes(two) ? two : c;
        const plain = { '−': '-', '×': '*', '·': '*', '÷': '/', '≤': '<=', '≥': '>=', '≠': '!=', '**': '^', '==': '=' }[op] || op;
        if (op === '∞') out.push({ t: 'name', v: 'oo', at });
        else if (op === '√') out.push({ t: 'name', v: 'sqrt', at });
        else if ('+-*/^(),!\'=<>[]'.includes(plain) || plain.length === 2) out.push({ t: 'op', v: plain, at });
        else throw new ParseError(`"${c}" has no meaning here`, source, at);
        at += op.length;
    }
    out.push({ t: 'end', v: 'the end', at: source.length });
    return out;
}

/**
 * @param {string} source
 * @param {{ symbols?: Object<string, Expr>, assume?: Object, functions?: Object<string, string|Expr> }} [options]
 *   symbols: what names stand for; assume: what is assumed of every other symbol;
 *   functions: names that stand for unknown functions and what of: { y: 'x' } reads y as y(x), y' as its derivative.
 */
export function parse(source, { symbols = {}, assume = {}, functions = {} } = {}) {
    source = String(source);
    const list = tokens(source);
    let p = 0;
    const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const peek = (v) => list[p].t === 'op' && list[p].v === v, take = (v) => peek(v) && !!++p;
    const fail = (message, t = list[p]) => { throw new ParseError(message, source, t.at); };
    const need = (v) => { if (!take(v)) fail(`expected "${v}" before ${list[p].t === 'end' ? 'the end' : `"${list[p].v}"`}`); };
    const symbol = (name) => (own(symbols, name) ? ex(symbols[name]) : sym(name, assume));

    const relation = () => {
        const a = sum(), t = list[p];
        if (t.t !== 'op' || !['=', '!=', '<', '<=', '>', '>='].includes(t.v)) return a;
        p++;
        return rel(t.v, a, sum());
    };
    const sum = () => {
        const terms = [product()];
        for (;;) {
            if (take('+')) terms.push(product());
            else if (take('-')) terms.push(neg(product()));
            else return add(terms);
        }
    };
    const starts = () => list[p].t === 'num' || list[p].t === 'name' || peek('(');
    const product = () => {
        let r = unary();
        for (;;) {
            if (take('*')) r = mul(r, unary());
            else if (take('/')) {
                const t = list[p], b = unary();
                if (b.k === 'num' && b.v.isZero()) fail('division by zero', t);
                r = div(r, b);
            } else if (starts()) r = mul(r, power());
            else return r;
        }
    };
    const unary = () => (take('-') ? mul(MINUS, unary()) : take('+') ? unary() : power());
    const power = () => {
        const b = postfix();
        return take('^') ? pow(b, unary()) : b;
    };
    const postfix = () => {
        let r = primary();
        while (peek('!')) { p++; r = fn('factorial', r); }
        return r;
    };
    const args = () => {
        need('(');
        const out = [];
        if (!take(')')) {
            do out.push(relation()); while (take(','));
            need(')');
        }
        return out;
    };
    const primary = () => {
        const t = list[p++];
        if (t.t === 'num') return num(Q.from(t.v.endsWith('.') ? t.v.slice(0, -1) : t.v.replace(/\.(?=[eE])/, '')));
        if (t.t === 'op' && t.v === '(') { const r = relation(); need(')'); return r; }
        if (t.t !== 'name') { p--; return fail(t.t === 'end' ? 'something is missing' : `"${t.v}" cannot stand here`); }
        const name = t.v;
        if (own(functions, name)) {
            let of = [ex(typeof functions[name] === 'string' ? symbol(functions[name]) : functions[name])], order = 0;
            const x = of[0];
            while (take("'")) order++;
            if (peek('(')) of = args();
            const f = fn(name, ...of);
            if (!order) return f;
            return of[0] === x ? fn('D', f, x, num(order)) : fn('D', fn(name, x), x, num(order)).at(x, of[0]);
        }
        if (own(symbols, name)) return symbol(name);
        if (FUNCTIONS.has(name)) return call(name, t);
        if (own(NAMED, name)) return NAMED[name];
        if (peek('(') && list[p].at === t.at + name.length && (name.length > 1 || 'fgh'.includes(name))) return fn(name, ...args());
        return symbol(name);
    };
    const call = (name, t) => {
        const exponent = take('^') ? unaryAtom() : null;
        let a;
        if (peek('(')) a = args();
        else {
            if (!starts()) fail(`${name} needs an argument`);
            a = [power()];
        }
        let r;
        try {
            if (name === 'log' && a.length === 2) r = div(fn('log', a[0]), fn('log', a[1]));
            else {
                const takes = ARITY[name] || [1, 1];
                if (a.length < takes[0] || a.length > takes[1]) fail(`${name} takes ${takes[0]}${takes[1] === takes[0] ? '' : ` or more`} argument${takes[1] > 1 ? 's' : ''}, not ${a.length}`, t);
                r = fn(name, ...a);
            }
        } catch (error) {
            if (error instanceof ParseError) throw error;
            fail(error.message, t);
        }
        return exponent ? pow(r, exponent) : r;
    };
    const unaryAtom = () => (take('-') ? neg(primary()) : primary());

    const result = relation();
    if (list[p].t !== 'end') fail(`"${list[p].v}" is left over`);
    return result;
}
const ARITY = {
    atan2: [2, 2], binomial: [2, 2], min: [1, Infinity], max: [1, Infinity], and: [1, Infinity], or: [1, Infinity], piecewise: [1, Infinity],
    D: [2, 3], integral: [2, 4], sum: [4, 4], product: [4, 4], limit: [3, 4], root: [3, 3], rootsum: [3, 3],
};
hooks.parse = parse;
