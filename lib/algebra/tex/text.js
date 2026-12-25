// lib/algebra/tex/text.js: TeX read as mathematics, and text typed by hand as TeX.
//
//     parseTeX('\\frac{x^2}{2}')        the expression x^2/2
//     texToText('\\frac{x^2}{2}')       the text parse() reads
//     textToTex('1/2 + 1/3')            '\\frac{1}{2} + \\frac{1}{3}': as it was typed, not worked out
//
// What print.js writes is read back as the same expression, but for what TeX does not tell
// apart: \gamma is the letter and never Euler's constant, x_{1} is x_1, and f, g and h before
// a bracket are functions. TeX that only sets type (arrays, colours, \pm) is refused with its place.

import { ParseError, parse } from '../parse.js';

/** Whether a line is TeX rather than plain text. */
export const isTex = (s) => /\\[A-Za-z,;!{|]|[\^_]\s*\{/.test(s);

const GREEK = new Set(`alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi rho sigma tau upsilon phi chi psi omega
    Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega varepsilon vartheta varphi varrho hbar ell`.split(/\s+/));
const TEX_FUNCTIONS = { sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', coth: 'coth', arcsin: 'asin', arccos: 'acos',
    arctan: 'atan', ln: 'log', log: 'log', exp: 'exp', max: 'max', min: 'min', arg: 'arg', Gamma: 'gamma' };
const OPERATORS = { Re: 're', Im: 'im', W: 'lambertW', Li_2: 'Li2' };
const INVERSE = { sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' };
const SPACES = new Set([',', ';', ':', '!', ' ', 'quad', 'qquad', 'displaystyle', 'textstyle', 'limits', 'nolimits', 'big', 'Big', 'bigl', 'bigr', 'Bigl', 'Bigr', 'thinspace']);
const RELATIONS = { '=': '=', '<': '<', '>': '>', ne: '!=', neq: '!=', le: '<=', leq: '<=', ge: '>=', geq: '>=', lt: '<', gt: '>', equiv: '=', coloneqq: ':=' };
const CLOSERS = new Set(['right', 'end', 'cdot', 'times', 'div', 'to', 'rightarrow', 'rvert', 'rfloor', 'rceil', '\\', '}', 'wedge', 'land', 'vee', 'lor']);
const BIG = new Set(['int', 'sum', 'prod', 'lim', 'operatorname']);

function texTokens(s) {
    const out = [];
    let at = 0;
    while (at < s.length) {
        const rest = s.slice(at), m = /^(?:\s+|~|&(?=\s*=))/.exec(rest);
        if (m) { at += m[0].length; continue; }
        const t = /^\\([A-Za-z]+|[\s\S])/.exec(rest) || /^(\d+\.?\d*|\.\d+)/.exec(rest) || /^[\s\S]/u.exec(rest);
        const kind = t[0][0] === '\\' && t[0].length > 1 ? 'cmd' : /\d/.test(t[0]) ? 'num' : /\p{L}/u.test(t[0]) ? 'letter' : 'sign';
        if (!(kind === 'cmd' && SPACES.has(t[1]))) out.push({ k: kind, v: kind === 'cmd' ? t[1] : t[0], at });
        at += t[0].length;
    }
    out.push({ k: 'end', v: '', at: s.length });
    return out;
}

/** TeX as text for `parse`. `functions`: names that are functions when a bracket follows, as f, g and h are. */
export function texToText(source, { functions = new Set() } = {}) {
    source = String(source);
    const list = texTokens(source);
    let p = 0, integral = null, level = 0, bars = false;   // bars: inside |...|, where the next bar ends it
    const fail = (message, t = list[p]) => { throw new ParseError(message, source, t.at); };
    const sign = (v, k = p) => list[k].k === 'sign' && list[k].v === v, cmd = (v, k = p) => list[k].k === 'cmd' && list[k].v === v;
    const take = (v) => sign(v) && !!++p;
    const need = (v) => { if (!take(v)) fail(`"${v}" is missing`); };
    /** The next argument: a group, or one token. */
    const argument = () => {
        if (take('{')) { const r = sign('}') ? '' : deeper(logic); need('}'); return r; }
        const t = list[p];
        if (t.k === 'num' && t.v.length > 1) { list[p] = { ...t, v: t.v.slice(1), at: t.at + 1 }; return t.v[0]; }   // x^23 is x^2 3
        return atom();
    };
    /** The letters of a group, for a name. */
    const wordIn = () => {
        if (!sign('{')) { const t = list[p++]; if (t.k === 'letter' || t.k === 'num' || (t.k === 'cmd' && GREEK.has(t.v))) return t.v; p--; return fail('a name was expected', t); }
        let w = '';
        for (p++; !sign('}'); p++) {
            const t = list[p];
            if (t.k === 'cmd' && ['text', 'mathrm', 'mathit', 'rm'].includes(t.v)) { p++; if (sign('{')) w += wordIn(); p--; } else if (t.k === 'letter' || t.k === 'num' || (t.k === 'cmd' && GREEK.has(t.v))) w += t.v;
            else if (t.k === 'end') fail('"}" is missing');
            else if (cmd('_') || t.v === '_') w += '_';
            else if (t.v !== ',') fail(`"${t.v}" cannot be in a name`, t);
        }
        p++;
        return w;
    };
    const isDee = (k) => (list[k].k === 'letter' && list[k].v === 'd' ? k + 1 : cmd('partial', k) ? k + 1 : cmd('mathrm', k) && sign('{', k + 1) && list[k + 2].v === 'd' && sign('}', k + 3) ? k + 4 : 0);
    /** The place after the d of dx at k, or 0. */
    const differential = (k) => { const after = isDee(k), t = after && list[after]; return t && (t.k === 'letter' || (t.k === 'cmd' && GREEK.has(t.v))) ? after : 0; };

    const relation = () => {
        const a = sum(), t = list[p], op = t.k !== 'end' && RELATIONS[t.v];
        if (!op || op === ':=') return a;
        p++;
        const b = sum(), t2 = list[p];
        if (t2.k !== 'end' && RELATIONS[t2.v]) fail('one relation at a time: put the next on a line of its own', t2);
        return `${a} ${op} ${b}`;
    };
    const joined = (inner, words, name) => { const out = [inner()]; while (words.some((w) => cmd(w))) { p++; out.push(inner()); } return out.length > 1 ? `${name}(${out.join(', ')})` : out[0]; };
    const logic = () => joined(() => joined(relation, ['wedge', 'land'], 'and'), ['vee', 'lor'], 'or');
    const done = () => integral && integral.x && integral.level === level;
    const deeper = (f) => { level++; try { return f(); } finally { level--; } };
    const sum = () => {
        let s = take('-') ? `-${product()}` : (take('+'), product());
        while (!done()) {
            if (take('+')) s += ` + ${product()}`; else if (take('-')) s += ` - ${product()}`; else break;
        }
        return s;
    };
    const starts = () => { const t = list[p]; return t.k === 'num' || t.k === 'letter' || sign('(') || sign('{') || sign('[') || (sign('|') && !bars) || (t.k === 'cmd' && !RELATIONS[t.v] && !CLOSERS.has(t.v)); };
    const product = () => {
        let s = '';
        const put = (sep, f) => { s = s ? `${s}${sep}${f}` : f; };
        for (;;) {
            if (done()) break;
            const d = integral && !integral.x && differential(p);
            if (d) { p = d; integral.x = nameHere(); if (!s) s = '1'; continue; }
            if (cmd('cdot') || cmd('times') || sign('*')) { p++; put('*', signed()); continue; }
            if (cmd('div') || sign('/')) { p++; put('/', signed()); continue; }
            if (starts()) { put('*', factor()); continue; }
            break;
        }
        if (!s) fail(list[p].k === 'end' ? 'something is missing at the end' : `"${list[p].k === 'cmd' ? '\\' : ''}${list[p].v}" cannot stand here`);
        return s;
    };
    const signed = () => (take('-') ? `(-${factor()})` : factor());
    const factor = () => {
        let b = atom();
        for (;;) {
            if (take('!')) b = `factorial(${b})`;
            else if (take('^')) {
                if (cmd('circ') || (sign('{') && cmd('circ', p + 1) && sign('}', p + 2))) { p += cmd('circ') ? 1 : 3; b = `(${b}*pi/180)`; } else b = `(${b})^(${argument()})`;
            } else return b;
        }
    };
    const nameHere = () => {
        const t = list[p++];
        let n = t.v;
        if (sign('_')) { p++; n += `_${wordIn()}`; }
        return n;
    };
    const opens = () => sign('(') || (cmd('left') && sign('(', p + 1));
    const callable = (n) => (functions.has(n) || /^[fgh]$/.test(n)) && opens();
    const arguments_ = () => {   // in brackets, with commas between
        const left = cmd('left');
        if (left) p++;
        need('(');
        const out = deeper(() => { const a = [logic()]; while (take(',')) a.push(logic()); return a; });
        if (left) { if (!cmd('right')) fail('"\\right" is missing'); p++; }
        need(')');
        return out.join(', ');
    };
    const named = (n) => {
        let primes = '';
        while (take("'")) primes += "'";
        return callable(n) || (primes && opens()) ? `${n}${primes}(${arguments_()})` : n + primes;
    };
    const bracketed = (open, close) => {
        const outer = bars;
        bars = open === '|';
        const inside = deeper(logic);
        bars = outer;
        if (cmd('right')) p++;
        if (list[p].v !== close) fail(`"${close}" is missing`);
        p++;
        return open === '|' ? `abs(${inside})` : `(${inside})`;
    };
    /** What a function without brackets is of: all of sin 2x, but only x of sin x + 1. */
    const loose = () => {
        if (opens()) return arguments_();
        if (sign('{')) return argument();
        const out = [];
        while (starts() && !(list[p].k === 'cmd' && (TEX_FUNCTIONS[list[p].v] || BIG.has(list[p].v)) && out.length) && !(out.length && opens()) && !(integral && !integral.x && differential(p))) out.push(factor());
        if (!out.length) fail('a function needs something to be of');
        return out.join('*');
    };
    const applied = (name) => {
        let power = '', base = '';
        for (;;) { if (take('^')) power = argument(); else if (name === 'log' && take('_')) base = argument(); else break; }
        if (power === '-1' && INVERSE[name]) return `${INVERSE[name]}(${loose()})`;
        const f = `${name}(${loose()}${base ? `, ${base}` : ''})`;
        return power ? `(${f})^(${power})` : f;
    };
    const limits = () => { let lo, hi; for (;;) { if (take('_')) lo = argument(); else if (take('^')) hi = argument(); else return [lo, hi]; } };

    const fraction = (from) => {
        if (!sign('{')) { const a = argument(), b = argument(); return `((${a})/(${b}))`; }   // \frac12
        p++;
        let close = p;
        for (let depth = 1; list[close].k !== 'end' && depth; close++) depth += sign('{', close) ? 1 : sign('}', close) ? -1 : 0;
        if (isDee(p) && list[close].k !== 'end' && differential(close + 1)) {   // d/dx f, dy/dx, d^2 y/dx^2
            p = isDee(p);
            let n = '1';
            if (take('^')) n = argument();
            const what = sign('}') ? '' : product();
            need('}'); need('{');
            p = differential(p);
            const v = nameHere();
            if (take('^')) argument();
            need('}');
            return `D(${what || product()}, ${v}, ${n})`;
        }
        // The dx of an integral may stand above the line.
        const top = deeper(() => { if (integral && !integral.x) integral.level = level; const r = sum(); if (integral) integral.level = integral.home; return r; });
        need('}');
        if (list[p].k === 'end') need('{');
        const bottom = argument();
        if (!top || !bottom) fail('a fraction needs both its parts', from);
        return `((${top})/(${bottom}))`;
    };
    const rowsOf = () => {
        const rows = [[]];
        deeper(() => { for (;;) { rows[rows.length - 1].push(otherwise() || logic()); if (take('&')) continue; if (cmd('\\')) { p++; if (cmd('end')) break; rows.push([]); continue; } break; } });
        if (!cmd('end')) fail('"\\end" is missing');
        p++; wordIn();
        return rows;
    };
    const otherwise = () => { if (!cmd('text') || !sign('{', p + 1)) return ''; const at = p; p++; if (/^(otherwise|else)$/.test(wordIn())) return 'true'; p = at; return ''; };
    const command = (t) => {
        const c = t.v;
        if (c === 'frac' || c === 'dfrac' || c === 'tfrac') return fraction(t);
        if (c === 'sqrt') { let n = ''; if (take('[')) { n = deeper(sum); need(']'); } const a = argument(); return n ? `(${a})^(1/(${n}))` : `sqrt(${a})`; }
        if (c === 'binom') { const n = argument(), k = argument(); return `binomial(${n}, ${k})`; }
        if (c === 'overline') return `conj(${argument()})`;
        if (c === 'neg' || c === 'lnot') return `not(${atom()})`;
        if (c === 'left' || c === 'lvert' || c === 'lfloor' || c === 'lceil') {
            const o = c === 'left' ? list[p++].v : c;
            if (o === '(' || o === '[' || o === '{') return bracketed(o, { '(': ')', '[': ']', '{': '}' }[o]);
            if (o === '|' || o === 'lvert') return bracketed('|', o === '|' ? '|' : 'rvert');
            if (o === 'lfloor' || o === 'lceil') return `${o.slice(1)}${bracketed('(', `r${o.slice(1)}`)}`;
            return fail(`nothing is known of the bracket "${o}"`, t);
        }
        if (c === 'pi') return 'pi';
        if (c === 'infty') return 'oo';
        if (c === 'Gamma' && !(opens() || sign('^'))) return named('Gamma');
        if ((c === 'zeta' || c === 'psi') && !functions.has(c) && (opens() || (sign('^') && opensAfterPower()))) return applied(c === 'psi' ? 'digamma' : 'zeta');
        if (TEX_FUNCTIONS[c]) return applied(TEX_FUNCTIONS[c]);
        if (c === 'operatorname') {
            let n = wordIn();
            if (take('_')) n += `_${wordIn()}`;
            n = Object.hasOwn(OPERATORS, n) ? OPERATORS[n] : n;
            return opens() ? `${n}(${arguments_()})` : applied(n);
        }
        if (GREEK.has(c)) { p--; return named(nameHere()); }
        if (['mathrm', 'text', 'mathit', 'mathbf', 'textrm'].includes(c)) { let n = wordIn(); if (n === 'true' || n === 'false') return n; if (take('_')) n += `_${wordIn()}`; return named(n); }
        if (c === 'int') {
            const [lo, hi] = limits(), outer = integral;
            integral = { x: '', level, home: level };
            let f, x;
            try { f = sum(); x = integral.x; } finally { integral = outer; }
            if (!x) fail('an integral ends in dx', t);
            if (lo !== undefined && hi === undefined) fail('the upper end is missing', t);
            return lo === undefined ? `integral(${f}, ${x})` : `integral(${f}, ${x}, ${lo}, ${hi})`;
        }
        if (c === 'sum' || c === 'prod') {
            const [lo, hi] = limits(), m = /^\(?([\p{L}]\w*) = (.+)$/u.exec(lo || '');
            if (!m || hi === undefined) fail(`\\${c} needs its ends: \\${c}_{k=1}^{n}`, t);
            return `${c === 'sum' ? 'sum' : 'product'}(${product()}, ${m[1]}, ${m[2]}, ${hi})`;
        }
        if (c === 'lim') {
            if (!take('_')) fail('\\lim needs \\lim_{x \\to a}', t);
            need('{');
            const x = nameHere();
            if (!(cmd('to') || cmd('rightarrow'))) fail('\\to is missing');
            p++;
            let side = '', a = (take('-') ? '-' : '') + atom();
            while (starts() || sign('+') || sign('-') || sign('/')) a += take('+') ? ` + ${factor()}` : take('-') ? ` - ${factor()}` : take('/') ? `/${factor()}` : `*${atom()}`;
            if (take('^')) { const b = take('{'); side = take('+') ? '1' : take('-') ? '-1' : fail('a side is + or -'); if (b) need('}'); }
            need('}');
            return `limit(${product()}, ${x}, ${a}${side && `, ${side}`})`;
        }
        if (c === 'begin') {
            const kind = wordIn();
            if (kind === 'cases') return `piecewise(${rowsOf().map((r) => (r.length < 2 || r[1] === 'true' ? r[0] : r.join(', '))).join(', ')})`;
            if (!/^[pbv]?matrix$/.test(kind)) fail(`"${kind}" has no value here`, t);
            const m = `matrix([${rowsOf().map((r) => `[${r.join(', ')}]`).join(', ')}])`;
            return kind === 'vmatrix' ? `det(${m})` : m;
        }
        return fail(`"\\${c}" has no value here`, t);
    };
    /** Whether a bracket stands after the power that begins here. */
    const opensAfterPower = () => {
        let k = p + 1, depth = 0;
        do { if (sign('{', k)) depth++; else if (sign('}', k)) depth--; k++; } while (depth && list[k].k !== 'end');
        return list[k] && (sign('(', k) || (cmd('left', k) && sign('(', k + 1)));
    };
    const atom = () => {
        const t = list[p++];
        if (t.k === 'num') return t.v;
        if (t.v === 'W' && !functions.has('W') && cmd('left') && sign('(', p + 1)) return applied('lambertW');   // as print.js writes it; W(x) is W times x
        if (t.k === 'letter') { p--; return named(nameHere()); }
        if (t.k === 'cmd') return command(t);
        if (t.v === '(' || t.v === '[') return bracketed(t.v, t.v === '(' ? ')' : ']');
        if (t.v === '|') return bracketed('|', '|');
        if (t.v === '{') { p--; return `(${argument()})`; }
        if (t.v === '-') return `-${atom()}`;
        p--;
        return fail(t.k === 'end' ? 'something is missing at the end' : `"${t.v}" cannot stand here`);
    };
    const r = logic();
    if (list[p].k !== 'end') fail(`"${list[p].k === 'cmd' ? '\\' : ''}${list[p].v}" is left over`);
    return r;
}

/** An expression from TeX; the options are those of `parse`. A ParseError tells the place in the TeX. */
export function parseTeX(source, options = {}) {
    const text = texToText(source, { functions: new Set(Object.keys(options.functions || {})) });
    try { return parse(text, options); } catch (error) {
        if (error instanceof ParseError) throw new ParseError(`${error.reason} (read as ${text})`, String(source), 0);
        throw error;
    }
}

// ---- Text to TeX ----

const NAMES = { oo: '\\infty', pi: '\\pi', infinity: '\\infty' };
const CALLS = { sin: '\\sin', cos: '\\cos', tan: '\\tan', cot: '\\cot', sec: '\\sec', csc: '\\csc', sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh', asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', log: '\\ln', ln: '\\ln',
    log10: '\\log_{10}', log2: '\\log_{2}', max: '\\max', min: '\\min', gamma: '\\Gamma', zeta: '\\zeta', arg: '\\arg' };
/** A name as TeX: theta, x_1, mass_total. */
export function nameToTex(name) {
    if (Object.hasOwn(NAMES, name)) return NAMES[name];
    const m = /^([^_]+)_(.+)$/.exec(name) || /^([A-Za-z])(\d+)$/.exec(name), one = (s) => (GREEK.has(s) ? `\\${s}` : s.length > 1 && /\D/.test(s) ? `\\mathrm{${s.replace(/_/g, '\\_')}}` : s);
    return m ? `${one(m[1])}_{${one(m[2])}}` : one(name);
}
const wrap = (s) => `\\left(${s}\\right)`;
const SAME_SIGN = { '**': '^', '==': '=', '−': '-', '·': '*', '×': '*', '≤': '<=', '≥': '>=', '≠': '!=' };
const TEX_SIGN = { '=': '=', '!=': '\\ne', '<': '<', '<=': '\\le', '>': '>', '>=': '\\ge', ':=': ':=' };

/** Text such as "1/2 + sin(x)^2" as TeX, just as it stands. What cannot be read comes back as words. */
export function textToTex(source) {
    const list = [];
    for (const m of source.matchAll(/\s+|(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|([\p{L}_][\p{L}\p{N}_]*)|(\*\*|<=|>=|!=|==|:=|.)/gu)) {
        if (m[1]) list.push(['num', m[1]]); else if (m[2]) list.push(['name', m[2]]); else if (m[3]) list.push(['op', SAME_SIGN[m[3]] || m[3]]);
    }
    list.push(['end', '']);
    let p = 0;
    const op = (v, k = p) => list[k][0] === 'op' && list[k][1] === v, take = (v) => op(v) && !!++p;
    const stop = () => { throw new SyntaxError('not to be read'); }, need = (v) => { if (!take(v)) stop(); };
    const at = (n, level) => (n.level < level ? wrap(n.s) : n.s);   // 0 relation, 1 sum, 2 product, 3 power, 4 atom
    const relation = () => {
        let a = sum();
        while (list[p][0] === 'op' && Object.hasOwn(TEX_SIGN, list[p][1])) { const sign = TEX_SIGN[list[p++][1]]; a = { s: `${a.s} ${sign} ${sum().s}`, level: 0 }; }
        return a;
    };
    const sum = () => {
        let a = product();
        while (op('+') || op('-')) { const sign = list[p++][1]; a = { s: `${a.s} ${sign} ${at(product(), 2)}`, level: 1 }; }
        return a;
    };
    const begins = () => ['num', 'name'].includes(list[p][0]) || op('(');
    // A minus in front of a product is that of the whole, and needs no brackets.
    // A stroke goes under what stands since the last *, which gives the same value and reads better.
    const join = (a, b, shown) => {
        const right = at(b, 2), dot = /^(\d|\\frac\{\d)/.test(right) || (shown && (/\\frac/.test(a.s + right) || /\\mathrm\{\w+\}$/.test(a.s)));
        // A name of several letters stands apart from what it is multiplied with.
        const apart = /\\mathrm\{\w+\}$/.test(a.s) || /^\\mathrm/.test(right);
        return { s: `${a.minus ? a.s : at(a, 2)}${dot ? ' \\cdot ' : apart ? ' \\, ' : ' '}${right}`, level: a.minus ? 1 : 2, minus: a.minus };
    };
    const product = () => {
        let before = null, a = unary();
        for (;;) {
            if (take('/')) a = { s: `\\frac{${a.s}}{${unary().s}}`, level: 3.5 };
            else if (take('*')) { before = before ? join(before, a, true) : a; a = unary(); }
            else if (begins()) a = join(a, power(), false);
            else return before ? join(before, a, true) : a;
        }
    };
    const unary = () => { if (take('-')) { const a = unary(); return { s: `-${at(a, 2)}`, level: 1, minus: true }; } take('+'); return power(); };
    const power = () => {
        const b = postfix();
        if (!take('^')) return b;
        const x = unary().s;
        if (b.call) return { s: `${b.call}^{${x}}${b.args}`, level: 3 };
        return { s: `${b.level < 4 ? wrap(b.s) : b.s}^{${x}}`, level: 3 };
    };
    const postfix = () => { let a = primary(); while (take('!')) a = { s: `${at(a, 4)}!`, level: 4 }; return a; };
    const inList = (close) => { const out = []; if (!take(close)) { do out.push(op('[') ? (p++, inList(']')) : relation()); while (take(',')); need(close); } return out; };
    const primary = () => {
        const [k, v] = list[p++];
        if (k === 'num') { const m = /^(.*?)[eE]\+?(-?\d+)$/.exec(v); return m ? { s: `${m[1]} \\cdot 10^{${m[2]}}`, level: 2 } : { s: v, level: 4 }; }
        if (k === 'op' && v === '(') { const a = relation(); need(')'); return { ...a, call: null }; }
        if (k === 'op' && v === '[') return { s: `\\left[${inList(']').map(show).join(', ')}\\right]`, level: 4 };
        if (k !== 'name') return stop();
        let primes = '';
        while (take("'")) primes += "'";
        if (op('(')) { p++; return call(v, inList(')'), primes); }
        if (op('[')) { p++; const i = inList(']').map(show).join(','); return { s: `${nameToTex(v)}_{${i}}`, level: 4 }; }
        if (Object.hasOwn(CALLS, v) && !GREEK.has(v) && begins()) { const a = power(); return { s: `${CALLS[v]} ${at(a, 3)}`, level: 3 }; }
        return { s: nameToTex(v) + primes, level: 4 };
    };
    const show = (a) => (Array.isArray(a) ? `\\left[${a.map(show).join(', ')}\\right]` : a.s);
    const call = (name, a, primes) => {
        const s = a.map(show), after = (n) => at(a[n], 2), big = (sign) => ({ s: `${sign} ${after(0)}`, level: 1.5 });
        switch (name) {
        case 'sqrt': return { s: `\\sqrt{${s[0]}}`, level: 4 };
        case 'cbrt': return { s: `\\sqrt[3]{${s[0]}}`, level: 4 };
        case 'abs': return { s: `\\left|${s[0]}\\right|`, level: 4 };
        case 'exp': return { s: `e^{${s[0]}}`, level: 3 };
        case 'factorial': return { s: `${at(a[0], 4)}!`, level: 4 };
        case 'binomial': return { s: `\\binom{${s[0]}}{${s[1]}}`, level: 4 };
        case 'diff': case 'D': { if (a.length < 2) break; const n = s[2] && s[2] !== '1' ? `^{${s[2]}}` : ''; return big(`\\frac{d${n}}{d${s[1]}${n}}`); }
        case 'integrate': case 'integral': if (a.length < 2) break; return { s: `\\int${s[2] === undefined ? '' : `_{${s[2]}}^{${s[3]}}`} ${after(0)}\\,d${s[1]}`, level: 1.5 };
        case 'sum': case 'product': if (a.length < 4) break; return big(`\\${name === 'sum' ? 'sum' : 'prod'}_{${s[1]}=${s[2]}}^{${s[3]}}`);
        case 'limit': if (a.length < 3) break; return big(`\\lim_{${s[1]}\\to ${s[2]}${s[3] ? `^{${s[3][0] === '-' ? '-' : '+'}}` : ''}}`);
        case 'matrix': if (Array.isArray(a[0]) && a[0].every(Array.isArray)) return { s: `\\begin{pmatrix}${a[0].map((r) => r.map(show).join(' & ')).join(' \\\\ ')}\\end{pmatrix}`, level: 4 }; break;
        case 'log': if (a.length === 2) return { s: `\\log_{${s[1]}}${wrap(s[0])}`, level: 3 }; break;
        default:
        }
        const own = Object.hasOwn(CALLS, name) ? CALLS[name] : null, f = (own || (name.length === 1 || GREEK.has(name) || /^[A-Za-z]_?\w$/.test(name) ? nameToTex(name) : `\\operatorname{${name.replace(/_/g, '\\_')}}`)) + primes;
        return { s: `${f}${wrap(s.join(', '))}`, level: 4, call: own ? f : null, args: wrap(s.join(', ')) };
    };
    try {
        const a = relation();
        if (list[p][0] !== 'end') stop();
        return a.s;
    } catch (error) {
        if (!(error instanceof SyntaxError) || error instanceof ParseError) throw error;
        return `\\text{${source.replace(/[\\{}$#%&_^~]/g, ' ')}}`;
    }
}
