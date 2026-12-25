// lib/frame/compile.js — expressions as JavaScript over typed arrays. Every
// filter and derived column of a run of steps becomes one loop body, each value
// computed once into a local, so ten steps pass over the rows a single time.
//
// Missing values follow SQL: arithmetic on one is missing, a comparison with one
// is neither true nor false, and a filter keeps only what is true. To say so
// without testing twice, a condition compiles to two texts: T, when it is
// true, and F, when it is false; `not` changes them over.
//
// An expression that reads one text column alone (upper(name), city in (...),
// contains(note, 'x')) is worked out once for each text in the column's
// dictionary, and the loop looks the answer up by code.
//
// Where a realm refuses `new Function`, interpret.js carries out the same text.

import { BOOL_NULL, Column, DictBuilder, I32_NULL, arrayFor } from './column.js';
import * as D from './dates.js';
import { columnsOf, noColumn, show } from './expr.js';
import { interpret } from './interpret.js';

/** What compiled code calls. */
const H = {
    ...D,
    text: (v) => (v === v ? String(v) : null),
    iso: (v, day) => (v === v ? D.formatDate(v, day) : null),
    // Halves go away from zero, and 1.005 to two places is 1.01 as it reads, not 1 as it is held.
    round: (x, d) => { const p = 10 ** d, y = x * p, r = Math.round(Math.abs(y) * (1 + Number.EPSILON)); return (y < 0 ? -r : r) / p; },
    number: (s) => { if (s === null) return NaN; const t = s.replace(/[\s,_]/g, ''); return t === '' ? NaN : Number(t.replace(/^([+-]?)[$€£¥]/, '$1')); },
    date: (s) => (s === null ? NaN : D.parseISO(s)),
    substr: (s, a, n) => (s === null ? null : s.slice(a, n === undefined ? undefined : (a < 0 ? s.length + a : a) + n)),
    part: (s, sep, i) => { if (s === null) return null; const p = s.split(sep); return p[i < 0 ? p.length + i : i] ?? null; },
    extract: (s, re, g) => { const m = s === null ? null : re.exec(s); return m ? m[g] ?? null : null; },
    concat: (...v) => { for (const x of v) if (x === null) return null; return v.join(''); },
};

const M1 = ['abs', 'sqrt', 'exp', 'log', 'log10', 'log2', 'log1p', 'expm1', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'floor', 'ceil', 'sign', 'cbrt'];
const TOTAL = new Set(['abs', 'floor', 'ceil', 'sign', 'exp', 'atan', 'tanh', 'cbrt']);      // never missing for a number
const num = (args, code, o = {}) => ({ args, t: 'number', code, ...o });
const text = (args, code, o = {}) => ({ args, t: 'string', code, ...o });
const test = (args, code) => ({ args, t: 'bool', code });
/** name: the kinds of its arguments ('?' after one that may be left out, '!' for a literal), what it gives, its code. */
const FN = {
    round: num(['number', 'number?'], (x, d = '0') => `H.round(${x}, ${d})`),
    pow: num(['number', 'number'], (a, b) => `(${a} ** ${b})`),
    atan2: num(['number', 'number'], (a, b) => `Math.atan2(${a}, ${b})`),
    hypot: num(['number', 'number'], (a, b) => `Math.sqrt(${a} * ${a} + ${b} * ${b})`),
    least: num(['number', 'number', 'number?', 'number?'], (...a) => `Math.min(${a.join(', ')})`),
    greatest: num(['number', 'number', 'number?', 'number?'], (...a) => `Math.max(${a.join(', ')})`),
    clamp: num(['number', 'number', 'number'], (x, a, b) => `Math.min(${b}, Math.max(${a}, ${x}))`),
    bin: num(['number', 'number'], (x, w) => `(Math.floor(${x} / ${w}) * ${w})`),
    row_index: num([], () => 'i'),
    length: num(['string'], (s) => `(${s} === null ? NaN : ${s}.length)`, { n: true }),
    number: num(['string'], (s) => `H.number(${s})`, { n: true }),
    days: num(['number'], (n) => `(${n} * 86400000)`), hours: num(['number'], (n) => `(${n} * 3600000)`), minutes: num(['number'], (n) => `(${n} * 60000)`), seconds: num(['number'], (n) => `(${n} * 1000)`),
    days_between: num(['date', 'date'], (a, b) => `((${b} - ${a}) / 86400000)`),
    date: { args: ['string'], t: 'date', code: (s) => `H.date(${s})`, n: true },
    date_trunc: { args: ['date', 'string!'], t: 'date', code: (d, s) => `H.trunc(${d}, ${s})`, day: (span) => { const s = D.parseSpan(span); return !!s.months || s.ms % 86400000 === 0; } },
    date_add: { args: ['date', 'string!', 'number?'], t: 'date', code: (d, s, n = '1') => `H.addSpan(${d}, ${s}, ${n})` },
    upper: text(['string'], (s) => `(${s} === null ? null : ${s}.toUpperCase())`),
    lower: text(['string'], (s) => `(${s} === null ? null : ${s}.toLowerCase())`),
    trim: text(['string'], (s) => `(${s} === null ? null : ${s}.trim())`),
    substr: text(['string', 'number', 'number?'], (s, a, n) => `H.substr(${s}, ${a}${n === undefined ? '' : ', ' + n})`),
    replace: text(['string', 'string!', 'string!'], (s, a, b) => `(${s} === null ? null : ${s}.split(${a}).join(${b}))`),
    split_part: text(['string', 'string!', 'number'], (s, sep, i) => `H.part(${s}, ${sep}, ${i})`),
    extract: text(['string', 'regexp!', 'number?'], (s, re, g = '1') => `H.extract(${s}, ${re}, ${g})`),
    contains: test(['string', 'string!'], (s, p) => `${s}.includes(${p})`),
    starts_with: test(['string', 'string!'], (s, p) => `${s}.startsWith(${p})`),
    ends_with: test(['string', 'string!'], (s, p) => `${s}.endsWith(${p})`),
    matches: test(['string', 'regexp!'], (s, re) => `${re}.test(${s})`),
    like: test(['string', 'like!'], (s, re) => `${re}.test(${s})`),
};
for (const f of M1) FN[f] = num(['number'], (x) => `Math.${f}(${x})`, { n: !TOTAL.has(f) || undefined });
for (const f of ['year', 'month', 'day', 'quarter', 'hour', 'minute', 'second', 'weekday', 'week']) FN[f] = num(['date'], (x) => `H.${f}(${x})`);
FN.day_of_year = num(['date'], (x) => `H.dayOfYear(${x})`);
export const functions = [...Object.keys(FN), 'if', 'coalesce', 'is_null', 'text', 'concat', 'in'].sort();

const SIMPLE = /^(?:[A-Za-z_$][\w$]*|-?\d+(?:\.\d+)?|NaN|null)$/;
const likeRe = (p) => new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[^]*').replace(/_/g, '[^]') + '$', 'i');

/**
 * Turns expressions over `columns` (a Map of name to Column) into statements of
 * one loop body. A compiled value is `{ t: 'number' | 'date' | 'bool' | 'string',
 * n: may be missing, v: its code }`, with T and F for conditions, and for texts
 * `code` and `dict` where they are places in a dictionary.
 */
export class Compiler {
    constructor(columns, n, { tables = true } = {}) {
        this.n = n; this.tables = tables; this.params = []; this.body = []; this.memo = new Map(); this.locals = 0;
        this.names = [...columns.keys()];
        this.scope = new Map();
        for (const [k, c] of columns) this.scope.set(k, { column: c });
        this.filtered = false;
    }

    param(v) { const at = this.params.indexOf(v); return 'p' + (at >= 0 ? at : this.params.push(v) - 1); }
    /** A local holding this code's value: the same code twice is one local. */
    bind(code) {
        if (SIMPLE.test(code)) return code;
        let l = this.memo.get(code);
        if (!l) { l = 't' + this.locals++; this.memo.set(code, l); this.body.push(`const ${l} = ${code};`); }
        return l;
    }

    /** The value of a column at the place `at` is code for. */
    load(c, at = 'i') {
        const raw = this.bind(`${this.param(c.data)}[${at}]`), n = c.nullCount > 0;
        if (c.type === 'string') return { t: 'string', n, code: raw, dict: c.dict };
        if (c.type === 'bool') return { t: 'bool', n, v: n ? this.bind(`(${raw} === ${BOOL_NULL} ? NaN : ${raw})`) : raw, T: `${raw} === 1`, F: `${raw} === 0` };
        if (c.type === 'i32') return { t: 'number', n, v: n ? this.bind(`(${raw} === ${I32_NULL} ? NaN : ${raw})`) : raw };
        return { t: c.type === 'date' ? 'date' : 'number', n, v: raw, day: c.day };
    }

    column(name) {
        const s = this.scope.get(name);
        if (!s) throw noColumn(name, [...this.scope.keys()]);
        return s.value || (s.value = this.load(s.column));
    }

    // --- values as the code wants them ---

    text(x) {
        if (x.t === 'string') return x.v || (x.v = this.bind(`(${x.code} < 0 ? null : ${this.param(x.dict)}[${x.code}])`));
        if (x.t === 'date') return this.bind(`H.iso(${x.v}, ${!!x.day})`);
        return x.t === 'bool' ? this.bind(`(${x.T} ? 'true' : ${x.F} ? 'false' : null)`) : this.bind(`H.text(${x.v})`);
    }
    number(x) { return x.t === 'bool' ? x.v || (x.v = this.bind(x.n ? `(${x.T} ? 1 : ${x.F} ? 0 : NaN)` : `(${x.T} ? 1 : 0)`)) : x.v; }

    condition(e) {
        const x = this.compile(e);
        if (x.none) return { t: 'bool', n: true, T: 'false', F: 'false' };
        if (x.t !== 'bool') throw new Error(`frame: ${show(e)} is a ${x.t}, not a condition`);
        return x;
    }

    /** A literal text where a date stands on the other side is that date. */
    agree(a, b, ea, eb) {
        if (a.t === 'date' && b.t === 'string' && eb.op === 'lit') return [a, this.dateLiteral(eb)];
        if (b.t === 'date' && a.t === 'string' && ea.op === 'lit') return [this.dateLiteral(ea), b];
        return [a, b];
    }
    dateLiteral(e) {
        const v = D.parseISO(e.value);
        if (v !== v) throw new Error(`frame: "${e.value}" is no date; write year-month-day`);
        return { t: 'date', n: false, v: String(v), day: v % 86400000 === 0 };
    }

    // --- nodes ---

    compile(e) {
        if (this.tables && e.op !== 'col' && e.op !== 'lit') { const t = this.table(e); if (t) return t; }
        switch (e.op) {
            case 'col': return this.column(e.name);
            case 'lit': return this.literal(e);
            case 'not': { const x = this.condition(e.a); return { t: 'bool', n: x.n, T: x.F, F: x.T }; }
            case 'bin': return this.binary(e);
            case 'call': return this.call(e);
            case 'agg': throw new Error(`frame: ${show(e)} sums up many rows: use it in agg(), or in window() to give each row its group's`);
            case 'win': throw new Error(`frame: ${show(e)} looks at other rows: use it in window()`);
            default: throw new Error(`frame: a list stands only after "in"`);
        }
    }

    literal(e) {
        const v = e.value;
        if (v === null || v !== v) return { t: 'number', n: true, v: 'NaN', none: true };
        if (e.date) return { t: 'date', n: false, v: String(v), day: v % 86400000 === 0 };
        if (typeof v === 'boolean') return { t: 'bool', n: false, v: v ? '1' : '0', T: String(v), F: String(!v) };
        if (typeof v === 'number') return { t: 'number', n: false, v: Object.is(v, -0) ? '0' : String(v) };
        return { t: 'string', n: false, code: '0', dict: [String(v)], v: this.param(String(v)) };
    }

    /** An expression of one text column, looked up by the text's code. */
    table(e) {
        const names = [...columnsOf(e)];
        if (names.length !== 1) return null;
        const s = this.scope.get(names[0]);
        if (!s) throw noColumn(names[0], [...this.scope.keys()]);
        const dict = s.column ? s.column.dict : s.value.dict;
        if (!dict || dict.length > 4 * this.n + 1000) return null;
        // row_index() is not the text's.
        if (show(e).includes('row_index(')) return null;
        const codes = new Int32Array(dict.length + 1);
        for (let i = 0; i < dict.length; i++) codes[i] = i;
        codes[dict.length] = -1;
        const key = names[0], r = evaluate(e, new Map([[key, new Column('string', codes, { dict })]]), codes.length, { tables: false });
        const x = this.column(key), at = x.n ? this.bind(`(${x.code} < 0 ? ${dict.length} : ${x.code})`) : x.code;
        const v = this.load(r, at);
        // The place for a missing text counts only where one can be.
        if (!x.n && r.isNull(dict.length) && r.nullCount === 1) v.n = false;
        return v;
    }

    binary(e) {
        const f = e.fn;
        if (f === 'and' || f === 'or') {
            const a = this.condition(e.a), b = this.condition(e.b), n = a.n || b.n;
            return f === 'and' ? { t: 'bool', n, T: `(${a.T} && ${b.T})`, F: `(${a.F} || ${b.F})` } : { t: 'bool', n, T: `(${a.T} || ${b.T})`, F: `(${a.F} && ${b.F})` };
        }
        let a = this.compile(e.a), b = this.compile(e.b);
        if (f === '==' || f === '!=') {
            // `x == null` means what it says in JavaScript.
            if (a.none || b.none) { const x = this.isNull(a.none ? b : a); return f === '==' ? x : { ...x, T: x.F, F: x.T, v: undefined }; }
        }
        [a, b] = this.agree(a, b, e.a, e.b);
        if (['==', '!=', '<', '<=', '>', '>='].includes(f)) return this.compare(f, a, b, e);
        if (f === '+' && (a.t === 'string' || b.t === 'string')) { const x = this.text(a), y = this.text(b); return { t: 'string', n: true, v: this.bind(`(${x} === null || ${y} === null ? null : ${x} + ${y})`) }; }
        if (a.t === 'string' || b.t === 'string') throw new Error(`frame: ${show(e)}: ${show(a.t === 'string' ? e.a : e.b)} is text; number(...) reads it as a number`);
        const x = this.number(a), y = this.number(b), dates = (a.t === 'date') + (b.t === 'date');
        if (dates && f !== '+' && f !== '-') throw new Error(`frame: ${show(e)}: a date can only be added to or taken from`);
        const t = dates === 1 ? 'date' : 'number', n = a.n || b.n || f === '/' || f === '%' || f === '**', wrap = (s) => (s.startsWith('-') ? `(${s})` : s);
        return { t, n, v: this.bind(`(${wrap(x)} ${f} ${wrap(y)})`) };
    }

    compare(f, a, b, e) {
        if (a.none || b.none) return { t: 'bool', n: true, T: 'false', F: 'false' };
        if ((a.t === 'string') !== (b.t === 'string')) {
            const s = a.t === 'string' ? e.a : e.b;
            throw new Error(`frame: ${show(e)} compares text with a ${a.t === 'string' ? b.t : a.t}: ${show(s)} is text${s.op === 'col' ? `; read it with ${(a.t === 'string' ? b : a).t === 'date' ? 'date' : 'number'}(${show(s)})` : ''}`);
        }
        const strings = a.t === 'string' && b.t === 'string', n = a.n || b.n;
        // Two texts of one dictionary are alike when their places are.
        const same = strings && a.dict && a.dict === b.dict && a.code && b.code && (f === '==' || f === '!=');
        const x = same ? a.code : strings ? this.text(a) : this.number(a), y = same ? b.code : strings ? this.text(b) : this.number(b);
        const both = !strings ? '' : n ? (same ? `${x} >= 0 && ${y} >= 0 && ` : `${x} !== null && ${y} !== null && `) : '';
        const eq = `(${both}${x} === ${y})`, ne = strings ? `(${both}${x} !== ${y})` : n ? `(${x} < ${y} || ${x} > ${y})` : `(${x} !== ${y})`;
        if (f === '==') return { t: 'bool', n, T: eq, F: ne };
        if (f === '!=') return { t: 'bool', n, T: ne, F: eq };
        const not = { '<': '>=', '<=': '>', '>': '<=', '>=': '<' }[f];
        return { t: 'bool', n, T: `(${both}${x} ${f} ${y})`, F: `(${both}${x} ${not} ${y})` };
    }

    isNull(x) {
        if (x.none) return { t: 'bool', n: false, T: 'true', F: 'false' };
        if (x.t === 'string') { const v = x.code ? `${x.code} < 0` : `${x.v} === null`, w = x.code ? `${x.code} >= 0` : `${x.v} !== null`; return { t: 'bool', n: false, T: `(${v})`, F: `(${w})` }; }
        const v = this.number(x);
        return { t: 'bool', n: false, T: `(${v} !== ${v})`, F: `(${v} === ${v})` };
    }

    /** Several values that must be of one type, a missing one of any: [type, their codes]. */
    unify(xs, es, what) {
        const real = xs.filter((x) => !x.none), types = [...new Set(real.map((x) => x.t))];
        if (types.length > 1) {
            if (types.includes('date') && xs.some((x, i) => x.t === 'string' && es[i].op === 'lit')) return this.unify(xs.map((x, i) => (x.t === 'string' && es[i].op === 'lit' ? this.dateLiteral(es[i]) : x)), es.map(() => ({ op: 'col' })), what);
            if (types.includes('string') || types.includes('date')) throw new Error(`frame: ${what} would give ${types.join(' or ')}: text(...) makes texts of them`);
            types.splice(0, types.length, 'number');
        }
        const t = types[0] || 'number';
        return [t, xs.map((x) => (t === 'string' ? (x.none ? 'null' : this.text(x)) : this.number(x)))];
    }
    /** A value of a type from code that gives it, bound to a local. */
    made(t, code, n, day) {
        const v = this.bind(code);
        return t === 'bool' ? { t, n, v, T: `${v} === 1`, F: `${v} === 0` } : { t, n, v, day };
    }

    call(e) {
        const { fn, args } = e;
        if (fn === 'if') {
            if (args.length !== 3) throw new Error(`frame: if(test, a, b) takes three: ${show(e)}`);
            const c = this.condition(args[0]), a = this.compile(args[1]), b = this.compile(args[2]), [t, v] = this.unify([a, b], args.slice(1), show(e));
            return this.made(t, `(${c.T} ? ${v[0]} : ${v[1]})`, a.n || b.n, a.day !== false && b.day !== false && !!(a.day || b.day));
        }
        if (fn === 'coalesce') {
            const xs = args.map((x) => this.compile(x)), [t, v] = this.unify(xs, args, show(e));
            let code = v[v.length - 1];
            for (let i = v.length - 2; i >= 0; i--) code = `(${t === 'string' ? `${v[i]} !== null` : `${v[i]} === ${v[i]}`} ? ${v[i]} : ${code})`;
            return this.made(t, code, xs.every((x) => x.n), xs.every((x) => x.day || x.none));
        }
        if (fn === 'is_null') return this.isNull(this.compile(args[0]));
        if (fn === 'text') return { t: 'string', n: true, v: this.text(this.compile(args[0])) };
        if (fn === 'concat') return { t: 'string', n: true, v: this.bind(`H.concat(${args.map((x) => this.text(this.compile(x))).join(', ')})`) };
        if (fn === 'in') return this.isIn(e);
        if (fn === 'number' && args.length === 1) { const x = this.compile(args[0]); if (x.t !== 'string') return { t: 'number', n: x.n, v: this.number(x) }; }
        if (fn === 'date' && args.length === 1) { const x = this.compile(args[0]); if (x.t === 'date') return x; if (x.t === 'number') return { t: 'date', n: x.n, v: x.v }; }
        const f = FN[fn];
        if (!f) throw new Error(`frame: no function "${fn}"; there are ${functions.join(', ')}; in agg() and window() also count, sum, mean, lag, rank and their like`);
        const least = f.args.filter((k) => !k.endsWith('?')).length;
        if (args.length < least || args.length > f.args.length) throw new Error(`frame: ${fn}() takes ${least}${least < f.args.length ? ` to ${f.args.length}` : ''}, not ${args.length}: ${show(e)}`);
        let n = f.n === true, day = false, t = f.t;
        const codes = args.map((x, i) => {
            const kind = f.args[i];
            if (kind.endsWith('!')) {
                if (x.op !== 'lit' || typeof x.value !== 'string') throw new Error(`frame: ${fn}() wants a text written out as its ${i + 1}. argument: ${show(e)}`);
                if (f.day) day = f.day(x.value);
                return this.param(kind === 'regexp!' ? new RegExp(x.value) : kind === 'like!' ? likeRe(x.value) : f.t === 'date' ? D.parseSpan(x.value) : x.value);
            }
            const want = kind.replace('?', '');
            let v = this.compile(x);
            if (want === 'date' && v.t === 'string' && x.op === 'lit') v = this.dateLiteral(x);
            if (want === 'number' && v.t === 'bool') v = { t: 'number', n: v.n, v: this.number(v) };
            if (v.none && want === 'string') return 'null';
            if (v.t !== want && !v.none && !(want === 'number' && v.t === 'date' && (fn === 'least' || fn === 'greatest'))) {
                throw new Error(`frame: ${fn}() wants a ${want}, and ${show(x)} is a ${v.t}${want === 'date' && v.t === 'string' ? `; read it with date(${show(x)})` : want === 'number' && v.t === 'string' ? `; read it with number(${show(x)})` : ''}`);
            }
            n = n || v.n;
            if (v.t === 'date' && want === 'number') t = 'date';
            return want === 'string' ? this.text(v) : this.bind(this.number(v));
        });
        if (f.t === 'bool') { const c = f.code(...codes), s = codes[0]; return { t: 'bool', n: true, T: `(${s} !== null && ${c})`, F: `(${s} !== null && !${c})` }; }
        const v = this.bind(f.code(...codes));
        return { t, n: n || t === 'string', v, day };
    }

    isIn(e) {
        const [ex, list] = e.args;
        if (!list || list.op !== 'list') throw new Error(`frame: "in" wants a list: ${show(e)}`);
        const x = this.compile(ex);
        if (list.items.some((i) => i.op !== 'lit')) return this.compile(list.items.reduce((a, i) => { const q = { op: 'bin', fn: '==', a: ex, b: i }; return a ? { op: 'bin', fn: 'or', a, b: q } : q; }, null) || { op: 'lit', value: false });
        const wanted = new Set();
        for (const i of list.items) {
            if (i.value === null) continue;
            if (x.t === 'string' ? typeof i.value !== 'string' : x.t !== 'date' && typeof i.value === 'string') throw new Error(`frame: ${show(e)} looks for ${show(i)} among values of type ${x.t}`);
            wanted.add(x.t === 'date' && typeof i.value === 'string' ? Number(this.dateLiteral(i).v) : typeof i.value === 'boolean' ? +i.value : i.value);
        }
        const v = x.t === 'string' ? this.text(x) : this.bind(this.number(x)), s = this.param(wanted), there = x.t === 'string' ? `${v} !== null` : `${v} === ${v}`;
        return { t: 'bool', n: x.n, T: `${s}.has(${v})`, F: `(${there} && !${s}.has(${v}))` };
    }

    // --- steps ---

    derive(name, e) {
        const x = this.compile(e), value = { ...x };
        if (x.t === 'string') { if (x.code) value.code = this.bind(x.code); else value.v = this.bind(x.v); }
        else if (x.t === 'bool') { value.v = this.bind(this.number(x)); value.T = `${value.v} === 1`; value.F = `${value.v} === 0`; }
        else value.v = this.bind(x.v);
        this.scope.set(name, { value });
    }
    filter(e) { const x = this.condition(e); this.body.push(`if (!(${x.T})) continue;`); this.filtered = true; }
    /** Keeps these columns, in this order: pairs of [new name, name]. */
    select(pairs) {
        const next = new Map();
        for (const [to, from] of pairs) { const s = this.scope.get(from); if (!s) throw noColumn(from, [...this.scope.keys()]); next.set(to, s); }
        this.scope = next;
    }
    step(s) { if (s.kind === 'filter') this.filter(s.expr); else if (s.kind === 'select') this.select(s.pairs); else for (const [k, e] of s.exprs) this.derive(k, e); }

    /** The loop with `sink` at its end, run over rows `lo` to `hi`; what `ends` says is what it gives back. */
    run(sink, before, ends, lo = 0, hi = this.n) {
        const loop = `${this.body.join('\n')}\n${sink}`;
        if (interpreted) return interpret({ params: this.params, H, before, loop, ends, lo, hi });
        const src = `'use strict';\n${this.params.map((_, i) => `const p${i} = P[${i}];`).join(' ')}\n${before}\nfor (let i = lo; i < hi; i++) {\n${loop}\n}\nreturn ${ends};`;
        let f = kernels.get(src);
        if (!f) { if (kernels.size > 500) kernels.clear(); f = new Function('P', 'H', 'lo', 'hi', src); kernels.set(src, f); }
        return f(this.params, H, lo, hi);
    }
}
const kernels = new Map();

/** Whether this realm lets text become code. */
const allowed = (() => { try { return new Function('return 1')() === 1; } catch { return false; } })();
let interpreted = !allowed;
/** Whether loops are compiled here, and not interpreted. */
export const compiles = () => !interpreted;
/** Has this realm interpret its loops, or, with false, compile them again where it may. */
export function interpretLoops(on = true) { interpreted = on || !allowed; }

/** Puts a compiled value in an output array: `{ line: the statement, column(k): the finished column of k values }`. */
function output(c, x, size) {
    const at = c.filtered ? 'k' : 'i - lo', cut = (a, k) => (k === a.length ? a : k * 2 < a.length ? a.slice(0, k) : a.subarray(0, k));
    if (x.t === 'string') {
        const out = arrayFor('string', size), o = c.param(out);
        if (x.code) return { line: `${o}[${at}] = ${x.code};`, column: (k) => new Column('string', cut(out, k), { dict: x.dict }) };
        const b = new DictBuilder();
        return { line: `${o}[${at}] = ${c.param(b)}.code(${x.v});`, column: (k) => new Column('string', cut(out, k), { dict: b.dict }) };
    }
    const type = x.t === 'number' ? 'f64' : x.t, out = arrayFor(type, size), o = c.param(out), v = c.number(x);
    return { line: type === 'bool' && x.n ? `${o}[${at}] = ${v} === ${v} ? ${v} : ${BOOL_NULL};` : `${o}[${at}] = ${v};`, column: (k) => new Column(type, cut(out, k), { day: x.day, nulls: x.n ? -1 : 0 }) };
}

/**
 * Runs filters, derived columns and selections as one loop over rows `lo` to
 * `hi`: `{ columns: a Map, idx, n }`, `idx` the rows kept, or null where all
 * were. `need` names the columns wanted of the result; null wants all.
 */
export function runSteps(columns, n, steps, need = null, lo = 0, hi = n, gather = true) {
    const c = new Compiler(columns, n);
    for (const s of steps) c.step(s);
    const outs = [], result = new Map(), size = hi - lo;
    const wanted = [...c.scope].filter(([k]) => !need || need.has(k));
    for (const [k, s] of wanted) {
        // A column only passed through is taken by its rows afterwards, unless all are kept.
        if (s.column) { result.set(k, s); continue; }
        const o = output(c, s.value, size);
        outs.push(o); result.set(k, o);
    }
    let idx = null, k = size;
    if (c.filtered || outs.length) {
        if (c.filtered) idx = new Int32Array(size);
        const x = idx && c.param(idx);
        k = c.run([...(idx ? [`${x}[k] = i;`] : []), ...outs.map((o) => o.line), idx ? 'k++;' : ''].join('\n'), 'let k = 0;', idx ? 'k' : 'hi - lo', lo, hi);
        if (idx) idx = k * 2 < size ? idx.slice(0, k) : idx.subarray(0, k);
    }
    for (const [name, s] of result) result.set(name, s.column instanceof Column ? (!gather ? s.column : idx ? s.column.take(idx, false) : lo === 0 && hi === n ? s.column : s.column.slice(lo, hi)) : s.column(k));
    return { columns: result, idx, n: k };
}

/** One expression over columns, as a column. */
export function evaluate(e, columns, n, options) {
    if (e.op === 'col') { const x = columns.get(e.name); if (!x) throw noColumn(e.name, [...columns.keys()]); return x; }
    const c = new Compiler(columns, n, options);
    c.derive('out', e);
    const o = output(c, c.scope.get('out').value, n);
    c.run(o.line, '', 'hi', 0, n);
    return o.column(n);
}
