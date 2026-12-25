// read.js — a Go text read as far as a text alone says: its scopes, what is declared in each, what it imports,
// and which declaration a name in it means.
//
//   const m = readGo(text);
//   m.decls                      // everything declared: { name, kind, scope, token, params, results, body, type, value, ... }
//   m.meaning(token)             // { how, decl, ... } for a word
//
// It reads what is written, also when half of it is missing: nothing here throws.

import { Reader } from '../reader/base.js';

export const RESERVED = new Set('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var'.split(' '));
/** Names that are there without an import. */
export const BUILTINS = new Set('any bool byte comparable complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr true false iota nil append cap clear close complex copy delete imag len make max min new panic print println real recover'.split(' '));

const TOKEN = /[ \t\r\f]+|\n|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?|`[^`]*`?|'(?:[^'\\\n]|\\.)*'?|\.?\d(?:[eEpP][+-]|[\w.])*|[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*|:=|<-|&\^=?|<<=?|>>=?|\.\.\.|&&|\|\||\+\+|--|[-+*\/%&|^<>=!]=|[\s\S]/y;
const ENDS = /^(?:break|continue|fallthrough|return|\+\+|--|[)\]}])$/;

/** { tokens, comments }; the ; that a line's end stands for is a token without length. */
export function tokensOf(text) {
    const tokens = [], comments = [];
    const newline = (at) => { const last = tokens[tokens.length - 1]; if (last && !last.auto && (last.type === 'string' || last.type === 'number' || (last.type === 'word' ? !RESERVED.has(last.value) || ENDS.test(last.value) : ENDS.test(last.value)))) tokens.push({ type: 'mark', value: ';', start: at, end: at, auto: true }); };
    TOKEN.lastIndex = 0;
    for (let at = 0; at < text.length;) {
        TOKEN.lastIndex = at;
        const [value] = TOKEN.exec(text), start = at, c = value[0];
        at += value.length;
        if (value === '\n') { newline(start); continue; }
        if (/[ \t\r\f]/.test(c)) continue;
        if (value.startsWith('//') || value.startsWith('/*')) { comments.push({ start, end: at }); if (value.includes('\n')) newline(start); continue; }
        const type = /["'`]/.test(c) ? 'string' : /^\.?\d/.test(value) ? 'number' : /[A-Za-z_\u0080-\uffff]/.test(c) ? 'word' : 'mark';
        tokens.push({ type, value, start, end: at });
    }
    newline(text.length);
    return { tokens, comments };
}

export function readGo(text) { return new GoReader(text).read(); }

class GoReader extends Reader {
    constructor(text) {
        const { tokens, comments } = tokensOf(text);
        super(text, tokens, comments, RESERVED);
        // Braces that are blocks, structs and interfaces: the others write out a value.
        Object.assign(this, { pkg: '', imports: [], blocks: new Set(), labels: new Set(), paths: new Set() });
    }

    read() {
        this.top = this.scope('file', null, 0, this.t.length - 1);
        const end = this.t.length;
        for (let i = 0; i < end;) {
            const v = this.v(i);
            if (v === 'package') { this.pkg = this.word(i + 1) ? this.v(i + 1) : ''; this.paths.add(i + 1); this.pkgAt = i + 1; i += 2; } else if (v === 'import') i = this.importing(i, end);
            else if (v === 'func') i = this.func(i, end);
            else if (v === 'type' || v === 'var' || v === 'const') i = this.group(i, end, this.top);
            else i = this.opens(i) ? this.close(i) + 1 : i + 1;
        }
        return this.settled();
    }

    stop(i, end) { return this.find(i, end, [';']); }

    importing(i, end) {
        const open = this.v(i + 1) === '(' ? i + 1 : -1, last = open > 0 ? this.close(open) : this.stop(i, end);
        for (const [a, b] of this.parts(open > 0 ? open + 1 : i + 1, last, [';'])) {
            const s = b - 1;
            if (this.type(s) !== 'string') continue;
            const im = { a, b, at: s, path: this.v(s).slice(1, -1), as: s > a ? this.v(a) : '', group: open, from: i, to: last };
            if (s > a && this.name(a) && im.as !== '_') im.decl = this.declare(this.top, a, 'import', { item: im });
            this.imports.push(im);
        }
        return last + 1;
    }

    // [T any, K comparable] after a name.
    kinds(open, scope) { const close = this.close(open); this.fields(open + 1, close, scope, 'type'); return close + 1; }

    // `(a, b int, c ...string)`: names have a type after them, or all are types. [{ name, at, type }].
    fields(a, b, scope, kind) {
        const parts = this.parts(a, b), named = parts.some(([x, y]) => this.name(x) && y - x > 1 && this.v(x + 1) !== '.' && !(this.v(x + 1) === '[' && this.close(x + 1) === y - 1)), out = [];
        parts.forEach(([x, y], n) => {
            if (!named || !this.name(x)) { out.push({ name: '', at: -1, a: x, b: y, type: [x, y] }); return; }
            const typed = parts.slice(n).find(([p, q]) => q - p > 1) || [x, y], type = [typed[0] + 1, typed[1]], p = { name: this.v(x), at: x, a: x, b: y, type, star: this.v(type[0]) === '...' };
            if (p.name !== '_') p.decl = this.declare(scope, x, kind, { type: p.star ? [type[0] + 1, type[1]] : type, many: p.star, param: p });
            out.push(p);
        });
        this.types(a, b, scope);
        return out;
    }

    func(i, end) {
        let k = i + 1, receiver = null;
        if (this.v(k) === '(') { receiver = [k + 1, this.close(k)]; k = this.close(k) + 1; }
        if (!this.name(k)) return this.stop(i, end) + 1;
        const at = k, own = { kind: 'function', parent: this.top, names: new Map(), name: '' };
        k++;
        // The type is the last word, before what it is given: (l *List[T]).
        const word = receiver ? (() => { let e = this.find(...receiver, ['[']) - 1; if (this.v(e) === ')') e--; return e; })() : -1;
        const d = this.declare(this.top, at, receiver ? 'method' : 'function', { head: i, owner: receiver ? this.v(word) : '', ownerAt: word, pointer: !!receiver && this.v(word - 1) === '*' });
        // Methods are not known by their name alone.
        if (receiver) { const list = this.top.names.get(d.name); if (list.length === 1) this.top.names.delete(d.name); else list.splice(list.indexOf(d), 1); }
        this.scopes.push(own);
        own.decl = d;
        d.own = own;
        const filled = this.fills.length;
        if (receiver) {
            const g = this.find(...receiver, ['[']);
            if (g < receiver[1]) for (let q = g + 1; q < this.close(g); q++) if (this.name(q)) this.declare(own, q, 'type');
            if (word > receiver[0] && this.name(receiver[0]) && this.v(receiver[0] + 1) !== '.' && this.v(receiver[0]) !== '_') this.declare(own, receiver[0], 'param', { type: [receiver[0] + 1, receiver[1]], receiver: true });
        }
        if (this.v(k) === '[') k = this.kinds(k, own);
        k = this.signature(k, end, own, d);
        const last = this.body(k, own, d);
        Object.assign(own, { a: receiver ? receiver[0] : at + 1, b: last });
        // Outer ones come first.
        this.fills.splice(filled, 0, [own.a, own.b + 1, own]);
        return this.v(last + 1) === ';' ? last + 2 : last + 1;
    }
    // Parameters and results from the ( on: the token after them.
    signature(k, end, scope, d) {
        const close = this.close(k);
        Object.assign(d, { open: k, close, params: this.v(k) === '(' ? this.fields(k + 1, close, scope, 'param') : [], results: [] });
        k = Math.min(close + 1, end);
        if (this.v(k) === '(') { d.results = this.fields(k + 1, this.close(k), scope, 'param'); return this.close(k) + 1; }
        const e = this.typeEnd(k, end);
        if (e > k) { d.results = [{ name: '', at: -1, a: k, b: e, type: [k, e] }]; this.types(k, e, scope); }
        return e;
    }
    body(k, own, d) {
        d.tail = k;
        if (this.v(k) !== '{') { d.body = null; return k - 1; }
        const last = Math.min(this.close(k), this.t.length - 1);
        this.blocks.add(k);
        d.body = [k, last];
        this.block(k + 1, last, own);
        return last;
    }

    /** Where a type that begins at k ends; k when there is none. */
    typeEnd(k, end) {
        const v = this.v(k);
        if (k >= end) return k;
        if (v === '*' || v === '...' || v === '~') return this.typeEnd(k + 1, end);
        if (v === '<-') return this.typeEnd(k + 1, end);
        if (v === '[') return this.typeEnd(this.close(k) + 1, end);
        if (v === '(') return this.close(k) + 1;
        if (v === 'map') return this.typeEnd(this.close(k + 1) + 1, end);
        if (v === 'chan') return this.typeEnd(this.v(k + 1) === '<-' ? k + 2 : k + 1, end);
        if (v === 'func') { const c = this.close(k + 1) + 1; return this.v(c) === '(' ? this.close(c) + 1 : this.typeEnd(c, end); }
        if (v === 'struct' || v === 'interface') return this.close(k + 1) + 1;
        if (!this.name(k)) return k;
        let e = k + 1;
        if (this.v(e) === '.' && this.name(e + 1)) e += 2;
        if (this.v(e) === '[' && this.v(e + 1) !== ']') e = this.close(e) + 1;
        return e;
    }

    // Structs and interfaces that are written out in a type.
    types(a, b, scope) { for (let k = a; k < b; k++) if ((this.v(k) === 'struct' || this.v(k) === 'interface') && this.v(k + 1) === '{') { this.members(k, scope, ''); k = this.close(k + 1); } }

    // The fields of a struct, the methods of an interface.
    members(k, scope, name, decl = null) {
        const open = k + 1, close = Math.min(this.close(open), this.t.length - 1), is = this.v(k), own = this.scope('class', scope, open, close, { name, decl, is, embeds: [] });
        this.blocks.add(open);
        for (const [a, b] of this.parts(open + 1, close, [';'])) {
            if (is === 'interface') {
                if (this.name(a) && this.v(a + 1) === '(') { const d = this.declare(own, a, 'method', { head: a, abstract: true }), sig = this.scope('function', own, a + 1, b - 1, { decl: d }); d.own = sig; this.signature(a + 1, b, sig, d); d.tail = b; } else if (this.find(a, b, ['|']) === b && this.v(a) !== '~') own.embeds.push([a, b]);
                continue;
            }
            const tag = this.type(b - 1) === 'string' ? b - 1 : -1, stop = tag > 0 ? tag : b;
            let e = a;
            if (this.v(e) === '*') e++;
            // A type alone is a field with the name of the type.
            const alone = this.typeEnd(e, stop) === stop && this.name(e) && (this.v(e + 1) !== '[' || this.close(e + 1) === stop - 1 && this.word(e + 2) && e + 1 < stop && !/^\d/.test(this.v(e + 2)));
            if (alone) { const at = this.v(e + 1) === '.' ? e + 2 : e, d = { name: this.v(at), kind: 'field', scope: own, token: this.t[at], from: this.t[at].start, type: [a, stop], embedded: true, tag, params: null, body: null, value: null }; this.decls.push(d); own.names.set(d.name, [d]); own.embeds.push([a, stop]); continue; }
            const first = this.parts(a, stop), typed = first[first.length - 1], type = [typed[0] + 1, stop];
            for (const [x] of first) if (this.name(x)) this.declare(own, x, 'field', { type, tag, head: a });
            this.types(...type, own);
        }
        return own;
    }

    // type, var and const, with or without a bracket round several.
    group(i, end, scope) {
        const kind = this.v(i), many = this.v(i + 1) === '(', last = many ? this.close(i + 1) : this.stop(i, end);
        for (const [a, b] of many ? this.parts(i + 2, last, [';']) : [[i + 1, last]]) if (kind === 'type') this.typeSpec(a, b, scope, many ? a : i); else this.valueSpec(a, b, scope, kind, many ? a : i);
        return last + 1;
    }
    typeSpec(a, b, scope, head) {
        if (!this.name(a)) return;
        let k = a + 1;
        const d = this.declare(scope, a, 'type', { head, alias: false });
        // `[T any]`, but not `[]int` and `[4]int`.
        const generic = this.v(k) === '[' && this.name(k + 1) && (this.word(k + 2) || /^[,~[]$/.test(this.v(k + 2))) && this.close(k) < b - 1;
        let inner = scope;
        if (generic) { inner = this.scope('generic', scope, k, b - 1); k = this.kinds(k, inner); }
        if (this.v(k) === '=') { d.alias = true; k++; }
        d.type = [k, b];
        d.body = [k, b];
        if ((this.v(k) === 'struct' || this.v(k) === 'interface') && this.v(k + 1) === '{') { d.own = this.members(k, inner, d.name, d); d.is = this.v(k); } else this.types(k, b, inner);
    }
    valueSpec(a, b, scope, kind, head) {
        const eq = this.find(a, b, ['=']), names = this.parts(a, eq), last = names[names.length - 1];
        if (!last) return;
        const type = last[1] - last[0] > 1 ? [last[0] + 1, last[1]] : null, values = eq < b ? this.parts(eq + 1, b) : [];
        this.inside(eq + 1, b, scope);
        if (type) this.types(...type, scope);
        names.forEach(([x], n) => { if (this.name(x) && this.v(x) !== '_') this.declare(scope, x, kind === 'const' ? 'constant' : 'variable', { head, type, from: scope === this.top ? 0 : this.t[Math.min(b, this.t.length - 1)].start, ...this.valueOf(values, n) }); });
    }
    // What the nth of several names is given: a value of its own, or a part of what one call gives.
    valueOf(values, n) { return values.length > 1 || !n ? { value: values[n] || null, nth: 0 } : { value: values[0] || null, nth: n }; }

    // ── What a function does ────────────────────────────────────────────────

    block(a, b, scope) { for (let k = a; k < b;) { if (this.v(k) === ';') { k++; continue; } k = Math.max(k + 1, this.statement(k, b, scope)); } }

    // The { of a statement's block: not that of a value or a function in its head.
    brace(k, end) {
        for (; k < end; k++) {
            const v = this.v(k);
            if (v === 'func') { k = this.typeEnd(k, end); if (this.v(k) === '{') { k = this.close(k); continue; } k--; continue; }
            if (v === 'struct' || v === 'interface') { k = this.close(k + 1); if (this.v(k + 1) === '{') k = this.close(k + 1); continue; }
            if (v === '{') { let p = k - 1; while (this.v(p) === '.' || (this.word(p) && !RESERVED.has(this.v(p)) && (this.v(p - 1) === '.' || this.v(p - 1) === ']'))) p--; const open = this.v(p) === ']' && this.v(p + 1) !== '{' ? this.close(p) : -1; if (open >= 0 && !(this.name(open - 1) || /^[)\]]$/.test(this.v(open - 1)))) { k = this.close(k); continue; } return k; }
            if (this.opens(k)) k = this.close(k);
        }
        return end;
    }

    statement(k, b, scope) {
        const v = this.v(k);
        if (v === '{') { const e = this.close(k); this.blocks.add(k); this.block(k + 1, e, this.scope('block', scope, k, e)); return e + 1; }
        if (v === 'if' || v === 'for' || v === 'switch' || v === 'select') return this.control(k, b, scope);
        if (v === 'var' || v === 'const' || v === 'type') return this.group(k, b, scope);
        if (this.name(k) && this.v(k + 1) === ':') { this.labels.add(k); return k + 2; }
        if (/^(?:goto|break|continue)$/.test(v) && this.name(k + 1)) this.labels.add(k + 1);
        const e = this.stop(k, b);
        this.simple(k, e, scope);
        return e + 1;
    }

    control(k, b, scope) {
        const open = this.brace(k + 1, b), v = this.v(k), own = this.scope('block', scope, k + 1, k + 1), filled = this.fills.pop(), at = this.fills.length;
        for (const [x, y] of this.parts(k + 1, open, [';'])) this.simple(x, y, own, true);
        const close = Math.min(this.close(open), b);
        let last = close;
        if (this.v(open) === '{') {
            this.blocks.add(open);
            if (v === 'switch' || v === 'select') this.clauses(open + 1, close, own); else this.block(open + 1, close, this.scope('block', own, open, close));
            if (v === 'if' && this.v(close + 1) === 'else') last = (this.v(close + 2) === 'if' ? this.control(close + 2, b, own) : this.statement(close + 2, b, own)) - 1;
        }
        own.b = last;
        this.fills.splice(at, 0, [filled[0], last + 1, own]);
        return last + 1;
    }
    clauses(a, b, scope) {
        for (let k = a; k < b;) {
            if (this.v(k) !== 'case' && this.v(k) !== 'default') { k++; continue; }
            const colon = this.find(k, b, [':']), next = this.find(colon + 1, b, ['case', 'default']), own = this.scope('block', scope, k, next - 1);
            this.simple(k + 1, colon, own);
            this.block(colon + 1, next, own);
            k = next;
        }
    }

    simple(a, b, scope, head = false) {
        const at = this.find(a, b, [':=']), eq = at < b ? at : this.find(a, b, ['=']);
        this.inside(a, b, scope);
        if (at >= b) return;
        const each = this.v(at + 1) === 'range', values = each ? [[at + 2, b]] : this.parts(at + 1, b);
        // The kind that a type switch finds is another in each case.
        const kind = values.length === 1 && this.v(values[0][1] - 2) === 'type' && this.v(values[0][1] - 1) === ')';
        this.parts(a, eq).forEach(([x], n) => {
            if (!this.name(x) || this.v(x) === '_') return;
            const there = scope.names.get(this.v(x));
            // := gives a new value to what is of the same block.
            if (there && !head) { this.byToken.set(x, there[there.length - 1]); return; }
            this.declare(scope, x, 'variable', { from: this.t[Math.min(b, this.t.length - 1)].start, head: a, ...(each ? { each: values[0], nth: n } : kind ? {} : this.valueOf(values, n)) });
        });
    }

    // Functions and types that are written out in an expression.
    inside(a, b, scope) {
        for (let k = a; k < b; k++) {
            const v = this.v(k);
            if (v === 'func' && this.v(k + 1) === '(') {
                const d = {}, own = this.scope('function', scope, k + 1, k + 1, { literal: d }), filled = this.fills.pop(), at = this.fills.length, tail = this.signature(k + 1, b, own, d), last = this.body(tail, own, d);
                own.b = last;
                this.fills.splice(at, 0, [filled[0], last + 1, own]);
                k = last;
            } else if ((v === 'struct' || v === 'interface') && this.v(k + 1) === '{') { this.members(k, scope, ''); k = this.close(k + 1); }
        }
    }

    // ── Asking ──────────────────────────────────────────────────────────────

    /**
     * What a word is there: { how: 'declares', decl } | { how: 'member', object } (the token before the dot) | { how: 'key', brace }
     * before the : of a value that is written out | { how: 'label' } | { how: 'path' } | { how: 'name', decl or null }; `import: im` when the name is that of an import.
     */
    meaning(t) {
        const own = this.byToken.get(t.i);
        if (own) return { how: 'declares', decl: own };
        if (this.labels.has(t.i)) return { how: 'label' };
        if (this.paths.has(t.i)) return { how: 'path' };
        if (this.v(t.i - 1) === '.' && this.type(t.i - 1) === 'mark') return { how: 'member', object: t.i - 2 };
        const r = this.round[t.i];
        if (this.v(t.i + 1) === ':' && r >= 0 && this.v(r) === '{' && !this.blocks.has(r) && /^[{,]$/.test(this.v(t.i - 1))) return { how: 'key', brace: r };
        return { how: 'name', decl: this.lookup(t.value, this.of[t.i], t.start) };
    }

    /** The declaration in this file that a name means in a scope, or null: what another file of the package has is not here. */
    lookup(name, scope, pos = Infinity) {
        for (let s = scope; s; s = s.parent) {
            if (s.kind === 'class') continue;
            const list = s.names.get(name);
            if (!list) continue;
            const hit = s === this.top ? list[0] : list.filter((d) => d.kind === 'param' || d.kind === 'type' || d.from <= pos).pop();
            if (hit) return hit;
        }
        return null;
    }
}
