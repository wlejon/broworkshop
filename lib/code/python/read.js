// read.js — a Python text read as far as a text alone says: its scopes, what is declared in each, what it
// imports, and which declaration a name in it means. What is in the braces of an f-string is read as the code it is.
//
//   const m = readPython(text);
//   m.decls                      // everything declared: { name, kind, scope, token, params, body, type, value, ... }
//   m.meaning(token)             // { how, decl, ... } for a word
//
// It reads what is written, also when half of it is missing: nothing here throws.

import { Reader } from '../reader/base.js';

export const RESERVED = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
/** Names that are there without an import. */
export const BUILTINS = new Set(('abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex copyright credits delattr dict dir divmod enumerate eval exec exit filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len license list locals map max '
    + 'memoryview min next object oct open ord pow print property quit range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip __import__ __name__ __file__ __doc__ __package__ __spec__ __loader__ __builtins__ __debug__ __path__ __class__ __annotations__ __dict__ NotImplemented Ellipsis '
    + 'BaseException BaseExceptionGroup GeneratorExit KeyboardInterrupt SystemExit Exception ArithmeticError AssertionError AttributeError BlockingIOError BrokenPipeError BufferError ChildProcessError ConnectionAbortedError ConnectionError ConnectionRefusedError ConnectionResetError EOFError EnvironmentError ExceptionGroup FileExistsError '
    + 'FileNotFoundError FloatingPointError IOError ImportError IndentationError IndexError InterruptedError IsADirectoryError KeyError LookupError MemoryError ModuleNotFoundError NameError NotADirectoryError NotImplementedError OSError OverflowError PermissionError ProcessLookupError PythonFinalizationError RecursionError ReferenceError '
    + 'RuntimeError StopAsyncIteration StopIteration SyntaxError SystemError TabError TimeoutError TypeError UnboundLocalError UnicodeDecodeError UnicodeEncodeError UnicodeError UnicodeTranslateError ValueError WindowsError ZeroDivisionError BytesWarning DeprecationWarning EncodingWarning FutureWarning ImportWarning '
    + 'PendingDeprecationWarning ResourceWarning RuntimeWarning SyntaxWarning UnicodeWarning UserWarning Warning reveal_type').split(' '));

const QUOTE = /[rRbBuUfFtT]{0,2}("""|'''|"|')/y, WORD = /[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y, NUMBER = /\.?\d(?:[eE][+-](?=\d)|[\w.])*/y;
const MARK = /->|:=|\*\*=|\/\/=|>>=|<<=|\.\.\.|[-+*\/%@&|^=!<>]=|\*\*|\/\/|<<|>>|[\s\S]/y;

/** { tokens, comments, lines }: `lines` are those of the language, [from, to) in tokens and how far each is in. */
export function tokensOf(text) {
    const tokens = [], comments = [], lines = [];
    let at = 0, depth = 0, line = null, row = 0;
    const push = (type, start, end) => { tokens.push({ type, value: text.slice(start, end), start, end, i: tokens.length }); };
    const test = (re) => { re.lastIndex = at; return re.exec(text); };
    const endLine = () => { if (line) { line.to = tokens.length; lines.push(line); line = null; } };

    // The parts of an f-string between its braces, up to its quote or, in what comes after a :, up to the brace.
    const literal = (start, quote, spec) => {
        let from = start;
        const part = () => { if (at > from) push('string', from, at); };
        while (at < text.length) {
            const c = text[at];
            if (text.startsWith(quote, at)) { if (!spec) at += quote.length; part(); return; }
            if (c === '\n' && quote.length === 1) break;
            if (c === '\\') { if (text[at + 1] === 'N' && text[at + 2] === '{') { const e = text.indexOf('}', at); at = e < 0 ? text.length : e + 1; } else at += /[{}]/.test(text[at + 1] || '') ? 1 : 2; continue; }
            if (c === '{') { if (!spec && text[at + 1] === '{') { at += 2; continue; } part(); field(quote); from = at; continue; }
            if (c === '}') { if (spec) break; at++; }
            at++;
        }
        at = Math.min(at, text.length);
        part();
    };
    const field = (quote) => {
        push('mark', at, at + 1);
        at++;
        for (let deep = 0; at < text.length;) {
            const c = text[at];
            if (!deep) {
                if (c === '}' || (c === '\n' && quote.length === 1)) break;
                if (c === '!' && text[at + 1] !== '=') { at++; const w = test(WORD); if (w) at += w[0].length; continue; }
                if (c === '=' && /^=\s*[}!:]/.test(text.slice(at, at + 20))) { at++; continue; }
                if (c === ':') { const s = at++; literal(s, quote, true); break; }
            }
            if (c === '(' || c === '[' || c === '{') deep++; else if (c === ')' || c === ']' || c === '}') deep--;
            one(true);
        }
        if (text[at] === '}') { push('mark', at, at + 1); at++; }
    };

    const one = (inner) => {
        const c = text[at], start = at;
        if (c === '\n') {
            at++;
            row = at;
            if (inner) return;
            // A bracket that is never closed does not take the rest of the file with it.
            if (depth > 0 && /^(?:def |class |import |@)/.test(text.slice(at, at + 8))) depth = 0;
            if (depth <= 0) { depth = 0; endLine(); }
            return;
        }
        if (c === ' ' || c === '\t' || c === '\f' || c === '\r') { at++; return; }
        if (c === '\\' && text[at + 1] === '\n') { at += 2; return; }
        if (c === '#') { const e = text.indexOf('\n', at); at = e < 0 ? text.length : e; comments.push({ start, end: at }); return; }
        if (!inner && !line) { let indent = 0; for (let k = row; k < at; k++) indent = text[k] === '\t' ? (indent >> 3) * 8 + 8 : indent + 1; line = { from: tokens.length, to: 0, indent, start: row }; }
        const q = test(QUOTE);
        if (q) {
            const quote = q[1], prefix = q[0].slice(0, -quote.length);
            at += q[0].length;
            if (/[fFtT]/.test(prefix)) { literal(start, quote, false); return; }
            while (at < text.length && !text.startsWith(quote, at) && !(text[at] === '\n' && quote.length === 1)) at += text[at] === '\\' ? 2 : 1;
            at = Math.min(text.length, text.startsWith(quote, at) ? at + quote.length : at);
            push('string', start, at);
            return;
        }
        const w = test(WORD), n = w ? null : test(NUMBER), m = w || n || test(MARK);
        at += m[0].length;
        push(w ? 'word' : n ? 'number' : 'mark', start, at);
        if (!inner && !w && !n) { if (c === '(' || c === '[' || c === '{') depth++; else if (c === ')' || c === ']' || c === '}') depth--; }
    };
    while (at < text.length) one(false);
    endLine();
    return { tokens, comments, lines };
}

export function readPython(text) { return new PythonReader(text).read(); }

const AUGMENTED = /^(?:[-+*\/%@&|^]|\*\*|\/\/|<<|>>)=$/;

class PythonReader extends Reader {
    constructor(text) {
        const { tokens, comments, lines } = tokensOf(text);
        super(text, tokens, comments, RESERVED);
        Object.assign(this, { lines, imports: [], itemAt: new Map(), notes: [], tries: [], all: [] });
    }

    read() {
        this.top = this.scope('file', null, 0, this.t.length - 1);
        this.block(0, this.lines.length, this.top);
        return this.settled();
    }

    // ── Statements ──────────────────────────────────────────────────────────

    block(k, end, scope) { while (k < end) k = this.entry(k, end, scope); }
    // The lines that are further in than this one: where they end.
    under(k, end) { let n = k + 1; while (n < end && this.lines[n].indent > this.lines[k].indent) n++; return n; }

    entry(k, end, scope) {
        const { from, to } = this.lines[k];
        let i = from;
        if (this.v(i) === '@') { this.inside(i + 1, to, scope); this.marks ||= { at: i, words: [] }; this.marks.words.push(this.textOf(i + 1, this.find(i + 1, to, ['(']))); return k + 1; }
        const marks = this.marks || { at: i, words: [] };
        this.marks = null;
        if (this.v(i) === 'async') i++;
        const v = this.v(i);
        if (v === 'def' && this.name(i + 1)) return this.def(k, i, end, scope, marks);
        if (v === 'class' && this.name(i + 1)) return this.cls(k, i, end, scope, marks);
        const compound = /^(?:if|elif|else|while|for|try|except|finally|with)$/.test(v) || ((v === 'match' || v === 'case') && !/^[=.,:)]$/.test(this.v(i + 1)) && this.colon(i + 1, to) < to);
        if (!compound) { this.simple(i, to, scope); return k + 1; }
        const colon = this.colon(i + 1, to);
        if (v === 'try' || v === 'except') { const last = this.lines[this.under(k, end) - 1]; this.tries.push([colon, last.to]); }
        if (v === 'for') { const at = this.find(i + 1, colon, ['in']); this.bind(i + 1, at, scope, { each: [at + 1, colon] }); this.inside(i + 1, colon, scope); } else if (v === 'case') this.captures(i + 1, colon, scope);
        else { this.inside(i + 1, colon, scope); if (v === 'with' || v === 'except') this.named(i + 1, colon, scope, v); }
        // What is further in is in the same scope: the next lines.
        if (colon + 1 < to) this.simple(colon + 1, to, scope);
        return k + 1;
    }

    // The : that ends a header.
    colon(a, b) { for (let k = a; k < b; k++) { if (this.opens(k)) { k = this.close(k); continue; } if (this.v(k) === 'lambda') { k = this.find(k + 1, b, [':']); continue; } if (this.v(k) === ':') return k; } return b; }

    // `with a as b, c as d`, `except E as e`.
    named(a, b, scope, what) {
        for (let k = a; k < b; k++) {
            if (this.v(k) !== 'as') { if (this.opens(k) && (k > a || what === 'except')) k = this.close(k); continue; }
            const before = what === 'with' ? (() => { let q = k; while (q > a && this.v(q - 1) !== ',' && !(this.v(q - 1) === '(' && q - 1 === a)) q = this.mate.has(q - 1) && !this.opens(q - 1) ? this.close(q - 1) : q - 1; return q; })() : k;
            if (this.opens(k + 1)) { this.bind(k + 1, this.close(k + 1) + 1, scope); k = this.close(k + 1); continue; }
            let e = k + 2;
            while (e < b && (this.v(e) === '.' || this.v(e - 1) === '.')) e++;
            this.bind(k + 1, e, scope, what === 'with' ? { entered: [before, k] } : { caught: true });
        }
    }

    // The names that `case Point(x=a, y=b) | [a, *rest]` gives.
    captures(a, b, scope) {
        const guard = this.find(a, b, ['if']);
        for (let k = a; k < guard; k++) if (this.name(k) && this.v(k) !== '_' && this.v(k - 1) !== '.' && !/^[.(=]$/.test(this.v(k + 1))) this.declare(scope, k, 'variable');
        this.inside(guard, b, scope);
    }

    simple(a, b, scope) { for (const [x, y] of this.parts(a, b, [';'])) this.statement(x, y, scope); }

    statement(a, b, scope) {
        const v = this.v(a);
        if (v === 'import') { this.importing(a, b, scope); return; }
        if (v === 'from') { this.importingFrom(a, b, scope); return; }
        if (v === 'global' || v === 'nonlocal') { for (let k = a + 1; k < b; k++) if (this.name(k)) { scope[v] ||= new Set(); scope[v].add(this.v(k)); } return; }
        if (v === 'type' && this.name(a + 1) && /^[=[]$/.test(this.v(a + 2))) { const eq = this.find(a + 2, b, ['=']); this.declare(scope, a + 1, 'type', { head: a, value: [eq + 1, b] }); this.inside(eq + 1, b, scope); return; }
        if (RESERVED.has(v) && !/^(?:None|True|False|await|not|lambda)$/.test(v)) { this.inside(a + 1, b, scope); return; }
        const colon = this.colon(a, b), eq = this.find(a, b, ['=']);
        if (colon < eq && colon < b) {
            const more = { type: [colon + 1, eq], value: eq < b ? [eq + 1, b] : null, head: a };
            this.notes.push([colon + 1, eq]);
            this.bind(a, colon, scope, more);
        } else if (eq < b) {
            const parts = this.parts(a, b, ['=']), value = parts.pop();
            for (const [x, y] of parts) this.bind(x, y, scope, { value, head: a, only: this.find(x, y, [',']) === y });
            if (parts.length === 1 && this.v(a) === '__all__' && eq === a + 1) this.exports(value);
        } else {
            const at = [...Array(b - a).keys()].map((n) => a + n).find((k) => AUGMENTED.test(this.v(k)) && this.round[k] === this.round[a]);
            if (at) { this.bind(a, at, scope, { again: true }); if (this.v(a) === '__all__') this.exports([at + 1, b]); }
        }
        this.inside(a, b, scope);
    }
    exports([a, b]) { for (let k = a; k < b; k++) if (this.type(k) === 'string') this.all.push(k); }

    importing(a, b, scope) {
        const im = { a, b, scope, module: '', whole: true, names: [], trying: false };
        for (const [x, y] of this.parts(a + 1, b)) {
            const as = this.find(x, y, ['as']), path = this.textOf(x, as).replace(/\s/g, ''), item = { name: path, at: x, a: x, b: y, as: as < y ? as + 1 : -1, im };
            if (!this.name(x)) continue;
            item.decl = this.declare(scope, as < y && this.name(as + 1) ? as + 1 : x, 'import', { item });
            for (let k = x; k < as; k++) if (this.word(k)) this.itemAt.set(k, item);
            im.names.push(item);
        }
        this.imports.push(im);
    }

    importingFrom(a, b, scope) {
        const at = this.find(a + 1, b, ['import']), im = { a, b, scope, module: this.textOf(a + 1, at).replace(/\s/g, ''), whole: false, names: [], star: this.v(at + 1) === '*', open: this.v(at + 1) === '(' ? at + 1 : -1, first: at + 1 };
        for (let k = a + 1; k < at; k++) if (this.word(k)) this.itemAt.set(k, { im, module: true });
        const [x, y] = im.open > 0 ? [im.open + 1, Math.min(this.close(im.open), b)] : [at + 1, b];
        for (const [p, q] of im.star ? [] : this.parts(x, y)) {
            if (!this.name(p)) continue;
            const as = this.v(p + 1) === 'as' && this.name(p + 2) ? p + 2 : -1, item = { name: this.v(p), at: p, a: p, b: q, as, im };
            item.decl = this.declare(scope, as > 0 ? as : p, 'import', { item });
            this.itemAt.set(p, item);
            im.names.push(item);
        }
        this.imports.push(im);
    }

    // ── Functions and classes ───────────────────────────────────────────────

    def(k, i, end, scope, marks) {
        const { to } = this.lines[k], open = this.find(i + 2, to, ['(']), close = Math.min(this.close(open), to), colon = this.colon(close + 1, to), stop = this.under(k, end), last = this.lines[stop - 1].to - 1, arrow = this.find(close + 1, colon, ['->']);
        const d = this.declare(this.homeOf(scope, this.v(i + 1)), i + 1, scope.kind === 'class' ? 'method' : 'function', { head: marks.at, def: this.v(i - 1) === 'async' ? i - 1 : i, marks: marks.words, open, close, colon, body: [colon + 1, last + 1], returns: arrow < colon ? [arrow + 1, colon] : null });
        const own = this.scope('function', scope, open, last, { name: d.name, decl: d });
        d.own = own;
        if (this.v(i + 2) === '[') this.kinds(i + 2, own);
        if (d.returns) { this.fill(arrow + 1, colon, scope); this.notes.push(d.returns); this.inside(arrow + 1, colon, scope); }
        d.params = this.params(open + 1, close, own, scope);
        if (colon + 1 < to) this.simple(colon + 1, to, own); else this.block(k + 1, stop, own);
        return stop;
    }
    // def f[T: int, *Ts](...).
    kinds(open, scope) { for (const [a] of this.parts(open + 1, this.close(open))) { const n = this.word(a) ? a : a + 1; if (this.name(n)) this.declare(scope, n, 'type'); } this.fill(open, this.close(open) + 1, scope); }
    homeOf(scope, name) { return scope.global && scope.global.has(name) ? this.top : scope; }

    /** [{ name, at, star, type, value, a, b }]; types and defaults are read outside of the function. */
    params(a, b, own, outer) {
        const out = [];
        for (const [x, y] of this.parts(a, b)) {
            const star = /^\*\*?$/.test(this.v(x)) ? this.v(x) : '', n = star ? x + 1 : x;
            if (!this.name(n) || n >= y) { out.push({ name: '', star: this.v(x), at: -1, a: x, b: y, type: null, value: null }); continue; }
            const eq = this.find(n + 1, y, ['=']), type = this.v(n + 1) === ':' ? [n + 2, eq] : null, value = eq < y ? [eq + 1, y] : null, p = { name: this.v(n), star, at: n, a: x, b: y, type, value };
            p.decl = this.declare(own, n, 'param', { type, param: p, first: !out.length });
            if (type) { this.fill(...type, outer); this.notes.push(type); this.inside(...type, outer); }
            if (value) { this.fill(...value, outer); this.inside(...value, outer); }
            out.push(p);
        }
        return out;
    }

    cls(k, i, end, scope, marks) {
        const { to } = this.lines[k], colon = this.colon(i + 2, to), stop = this.under(k, end), last = this.lines[stop - 1].to - 1, open = this.find(i + 2, colon, ['(']), bases = [];
        if (open < colon) { for (const [a, b] of this.parts(open + 1, this.close(open))) if (this.word(a) && this.v(a + 1) !== '=') bases.push([a, this.find(a, b, ['['])]); this.inside(open + 1, this.close(open), scope); }
        const d = this.declare(this.homeOf(scope, this.v(i + 1)), i + 1, 'class', { head: marks.at, def: i, marks: marks.words, colon, body: [colon + 1, last + 1], bases });
        const own = this.scope('class', scope, colon, last, { name: d.name, decl: d, fields: new Map() });
        d.own = own;
        if (this.v(i + 2) === '[') this.kinds(i + 2, own);
        if (colon + 1 < to) this.simple(colon + 1, to, own); else this.block(k + 1, stop, own);
        return stop;
    }

    // ── What is given a value ───────────────────────────────────────────────

    // Targets: `a, (b, *c)`, `self.x`; not a[i] or f().x.
    bind(a, b, scope, more = {}) {
        for (let k = a; k < b; k++) {
            if (this.opens(k)) { if (k > a && (this.word(k - 1) || /^[)\]]$/.test(this.v(k - 1)))) k = this.close(k); continue; }
            if (!this.name(k)) continue;
            let e = k;
            while (this.v(e + 1) === '.' && this.word(e + 2)) e += 2;
            const called = e + 1 < b && /^[([]$/.test(this.v(e + 1));
            if (e === k + 2 && !called) this.attribute(k, e, scope, more);
            else if (e === k && !called) { const home = this.homeOf(this.function(scope, false), this.v(k)), there = home.names.get(this.v(k)); if (more.again && there) this.byToken.set(k, there[0]); else if (!(scope.nonlocal && scope.nonlocal.has(this.v(k)))) this.declare(scope.kind === 'comprehension' ? scope : this.homeOf(scope, this.v(k)), k, 'variable', more); }
            k = e;
        }
    }
    // The scope that := gives a name in; with `past` false, itself.
    function(scope, past = true) { let s = scope; while (past && s.kind === 'comprehension') s = s.parent; return s; }

    /** The class that a name is the self of at a scope, or null: { cls, type }, `type` whether it is the class itself. */
    selfAt(name, scope) {
        for (let s = scope; s; s = s.parent) {
            const list = s.names.get(name);
            if (!list || s.kind === 'class') continue;
            const [d] = list, f = s.decl;
            if (d.kind !== 'param' || !d.first || d.param.star || !f || !s.parent || s.parent.kind !== 'class' || f.marks.includes('staticmethod')) return null;
            return { cls: s.parent, type: f.marks.includes('classmethod') || f.name === '__new__' || f.name === '__init_subclass__' };
        }
        return null;
    }
    attribute(k, e, scope, more) {
        const self = this.selfAt(this.v(k), scope);
        if (!self) return;
        const token = this.t[e], { cls } = self, d = { name: token.value, kind: 'field', scope: cls, token, from: token.start, params: null, body: null, type: null, value: null, ...more };
        if (more.again) return;
        this.decls.push(d);
        this.byToken.set(e, d);
        if (cls.fields.has(d.name)) cls.fields.get(d.name).push(d); else cls.fields.set(d.name, [d]);
    }

    // ── Expressions ─────────────────────────────────────────────────────────

    // lambda, comprehensions and := from a to b.
    inside(a, b, scope) {
        for (let k = a; k < b; k++) {
            const v = this.v(k);
            if (this.type(k) === 'string') continue;
            if (v === 'lambda') {
                const colon = this.find(k + 1, b, [':']);
                let e = colon + 1;
                while (e < b && !/^(?:[,;:)\]}]|for|async)$/.test(this.v(e))) { if (this.v(e) === 'lambda') e = this.find(e + 1, b, [':']); else if (this.opens(e)) e = this.close(e); e++; }
                e = Math.min(e, b);
                const own = this.scope('function', scope, k, e - 1, { lambda: true });
                this.params(k + 1, colon, own, scope);
                this.inside(colon + 1, e, own);
                k = e - 1;
                continue;
            }
            if (this.opens(k)) {
                const shut = Math.min(this.close(k), b), each = this.find(k + 1, shut, ['for']);
                if (each < shut) { this.comprehension(k, each, shut, scope); k = shut; }
                continue;
            }
            if (this.v(k + 1) === ':=' && this.name(k)) { const home = this.function(scope), to = this.find(k + 2, b, [',', ')', ']', '}']); this.declare(this.homeOf(home, v), k, 'variable', { value: [k + 2, to], only: true }); }
        }
    }

    comprehension(open, each, shut, scope) {
        const own = this.scope('comprehension', scope, open, shut);
        let k = each, first = true;
        this.inside(open + 1, each, own);
        while (k < shut) {
            const next = this.find(k + 1, shut, ['for', 'if', 'async']);
            if (this.v(k) === 'for') {
                const at = this.find(k + 1, next, ['in']);
                this.bind(k + 1, at, own, { each: [at + 1, next] });
                if (first) { this.fill(at + 1, next, scope); this.inside(at + 1, next, scope); } else this.inside(at + 1, next, own);
                first = false;
            } else this.inside(k + 1, next, own);
            k = next;
        }
    }

    // ── Asking ──────────────────────────────────────────────────────────────

    /**
     * What a word is there: { how: 'declares', decl } | { how: 'module', item } in the path of an import | { how: 'imported', item } the
     * name before `as` | { how: 'member', object } (the token before the dot) | { how: 'keyword', call } (`call` the token before the
     * bracket) | { how: 'name', decl or null }.
     */
    meaning(t) {
        const own = this.byToken.get(t.i), item = this.itemAt.get(t.i);
        if (own) return { how: 'declares', decl: own };
        if (item) return item.module || item.im.whole ? { how: 'module', item } : { how: 'imported', item };
        if (this.v(t.i - 1) === '.') return { how: 'member', object: t.i - 2 };
        const r = this.round[t.i];
        if (this.v(t.i + 1) === '=' && r > 0 && this.v(r) === '(' && /^[(,]$/.test(this.v(t.i - 1)) && (this.word(r - 1) || /^[)\]]$/.test(this.v(r - 1)))) return { how: 'keyword', call: r - 1 };
        return { how: 'name', decl: this.lookup(t.value, this.of[t.i]) };
    }

    /** The first declaration of what a name means in a scope, or null. Names of a class are not known in its functions. */
    lookup(name, scope) {
        for (let s = scope; s; s = s.parent) {
            if (s.global && s.global.has(name)) return (this.top.names.get(name) || [null])[0];
            if (s.kind === 'class' && s !== scope) continue;
            if (s.nonlocal && s.nonlocal.has(name)) continue;
            const list = s.names.get(name);
            if (list) return list[0];
        }
        return null;
    }

    /** Whether a token is in the type of something. */
    noted(i) { return this.notes.some(([a, b]) => i >= a && i < b); }
}
