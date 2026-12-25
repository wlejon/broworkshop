// read.js — a C or C++ text read as far as a text alone says: its scopes, what is declared in
// each and where, and which declaration a name in it means.
//
// The preprocessor is not run and no other file is looked at. Both sides of an #if are read, or the first alone
// where they open different brackets. What cannot be told from the text is left open, not guessed.
//
//   const m = readCpp(text);
//   m.decls                      // everything declared: { name, kind, scope, token, type, params, body, ... }
//   m.meaning(token)             // { how, decl, ... } for a word

const TOKEN = /[ \t\r\f\v]+|\n|\/\/(?:[^\n\\]|\\[\s\S])*|\/\*[\s\S]*?(?:\*\/|$)|#|(?:u8|[uUL])?R"([^\s()\\"]*)\([\s\S]*?\)\1"|(?:u8|[uUL])?"(?:[^"\\\n]|\\[\s\S])*"?|(?:u8|[uUL])?'(?:[^'\\\n]|\\[\s\S])*'?|\.?\d(?:[eEpP][+-]|[\w.]|'\w)*|[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*|->\*?|::|<=>|\.\.\.|&&|\|\||[-+*\/%^&|!=<]=|\+\+|--|<<=?|[\s\S]/y;
const DIRECTIVE = /#[ \t]*([a-z_]*)(?:[^\n\\]|\\[\s\S])*/y;

/** Words that are never a name. */
export const RESERVED = new Set(('alignas alignof asm auto bool break case catch char char8_t char16_t char32_t class co_await co_return co_yield concept const consteval constexpr constinit const_cast continue decltype default delete do double dynamic_cast '
    + 'else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept nullptr operator private protected public register reinterpret_cast requires restrict return short signed sizeof static static_assert static_cast '
    + 'struct switch template this thread_local throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while').split(' '));
const TYPES = new Set('auto bool char char8_t char16_t char32_t double float int long short signed unsigned void wchar_t'.split(' '));
const SPECIFIERS = new Set('static inline virtual explicit extern constexpr consteval constinit friend mutable register thread_local typename const volatile struct class enum union'.split(' '));
// What begins a statement that declares nothing.
const NOT_DECL = new Set('return delete new throw goto case default else break continue do co_return co_yield co_await sizeof this true false nullptr if for while switch try catch operator static_assert public private protected static_cast dynamic_cast reinterpret_cast const_cast'.split(' '));

/** { tokens, comments, directives }. */
export function tokensOf(text) {
    const tokens = [], comments = [], directives = [], open = [];
    let at = 0, fresh = true;
    // The brackets that a stretch of tokens leaves open.
    const level = (from) => tokens.slice(from).reduce((n, t) => n + (t.type !== 'mark' ? 0 : /^[{(]$/.test(t.value) ? 1 : /^[})]$/.test(t.value) ? -1 : 0), 0);
    while (at < text.length) {
        TOKEN.lastIndex = at;
        const [value] = TOKEN.exec(text), start = at, c = value[0];
        at += value.length;
        if (value === '\n') { fresh = true; continue; }
        if (/\s/.test(c)) continue;
        if (value.startsWith('//') || value.startsWith('/*')) { comments.push({ start, end: at }); continue; }
        if (c === '#' && fresh) {
            DIRECTIVE.lastIndex = start;
            const m = DIRECTIVE.exec(text);
            // A comment at the end of the line is not of it.
            const own = m[0].replace(/\/\/.*$|\/\*[^*]*\*\/\s*$/, '').trimEnd(), word = m[1];
            at = start + m[0].length;
            directives.push({ word, start, end: start + own.length, text: own, inside: open.length });
            if (/^if/.test(word)) open.push({ from: tokens.length, kept: tokens.length, odd: false });
            const o = open[open.length - 1];
            if (o && (word === 'else' || word === 'elif' || word === 'endif' || word === 'elifdef')) {
                if (o.first === undefined) { o.first = level(o.from); o.kept = tokens.length; } else if (o.first !== 0 || level(o.from) !== 0) tokens.length = o.kept;
                o.from = tokens.length;
                if (word === 'endif') open.pop();
            }
            continue;
        }
        fresh = false;
        const type = /["']$/.test(value) && /^(?:u8|[uUL])?R?["']/.test(value) ? 'string' : /^\.?\d/.test(value) ? 'number' : /[A-Za-z_$\u0080-\uffff]/.test(c) ? 'word' : 'mark';
        tokens.push({ type, value, start, end: at, i: 0 });
    }
    tokens.forEach((t, i) => { t.i = i; });
    return { tokens, comments, directives };
}

/** Read a text: { text, tokens, comments, directives, includes, top, scopes, decls, usings, meaning(token), at(pos), scopeAt(pos), pathOf(scope) }. */
export function readCpp(text) { return new Reader(text).read(); }

class Reader {
    constructor(text) {
        const { tokens, comments, directives } = tokensOf(text);
        Object.assign(this, { text, t: tokens, comments, directives, scopes: [], decls: [], usings: [], mate: new Map(), byToken: new Map(), inits: new Set() });
        const open = [];
        for (const k of tokens) {
            if (k.type !== 'mark') continue;
            if (/^[([{]$/.test(k.value)) open.push(k.i);
            else if (/^[)\]}]$/.test(k.value)) {
                const want = { ')': '(', ']': '[', '}': '{' }[k.value];
                // One that closes nothing, from a macro say, is passed over.
                for (let n = open.length - 1; n >= 0; n--) if (tokens[open[n]].value === want) { this.mate.set(open[n], k.i); this.mate.set(k.i, open[n]); open.length = n; break; }
            }
        }
        this.odd = open.length > 0;
    }

    v(i) { const k = this.t[i]; return k ? k.value : ''; }
    word(i) { const k = this.t[i]; return !!k && k.type === 'word'; }
    name(i) { return this.word(i) && !RESERVED.has(this.t[i].value); }
    close(i) { return this.mate.has(i) ? this.mate.get(i) : this.t.length; }
    textOf(a, b) { return b > a ? this.text.slice(this.t[a].start, this.t[b - 1].end) : ''; }

    scope(kind, parent, from, to, more = {}) { const s = { kind, parent, start: this.t[from] ? this.t[from].start : this.text.length, end: this.t[to] ? this.t[to].end : this.text.length, names: new Map(), name: '', ...more }; this.scopes.push(s); return s; }
    declare(scope, i, kind, more = {}) {
        const token = this.t[i], d = { name: token.value, kind, scope, token, from: token.start, type: '', qualifier: '', params: null, body: null, ...more };
        this.decls.push(d);
        this.byToken.set(i, d);
        // What has a qualifier is declared elsewhere, and known there.
        if (!d.qualifier) { if (scope.names.has(d.name)) scope.names.get(d.name).push(d); else scope.names.set(d.name, [d]); }
        return d;
    }

    // Past <...> after a name, when it can be the arguments of a template; else -1.
    angles(i, end) {
        if (this.v(i) !== '<') return -1;
        for (let k = i, depth = 0; k < end; k++) {
            const { type, value } = this.t[k];
            if (type !== 'mark') continue;
            if (value === '<') depth++;
            else if (value === '>') { if (!--depth) return k + 1; } else if (value === '(' || value === '[' || value === '{') k = this.close(k);
            else if (/^(?:;|\)|\]|\}|&&|\|\||=|==|!=|<=|<<|\+=|-=|\?|!|\.|->)$/.test(value) && !(value === '&&' && /^[>,]$/.test(this.v(k + 1)))) return -1;
        }
        return -1;
    }

    // The A::B:: before a name: { from, text }, `from` its first token.
    qualified(i, low) {
        let k = i;
        if (this.v(k - 1) === '~') k--;
        while (k - 1 >= low && this.v(k - 1) === '::') {
            let p = k - 2;
            if (this.v(p) === '>') { for (let depth = 0; p >= low; p--) { if (this.v(p) === '>') depth++; else if (this.v(p) === '<' && !--depth) break; } p--; }
            if (p < low || !this.name(p)) { k--; break; }
            k = p;
        }
        const out = [];
        for (let p = k; p < i; p++) { if (this.v(p) === '<') { const e = this.angles(p, i); if (e > 0) { p = e - 1; continue; } } if (this.word(p)) out.push(this.v(p)); }
        return { from: k, text: out.join('::') };
    }

    // ── Files, namespaces and classes ───────────────────────────────────────

    read() {
        this.top = this.scope('file', null, 0, this.t.length);
        this.top.start = 0;
        this.outer(0, this.t.length, this.top);
        for (const x of this.directives) if (x.word === 'define') { const m = /^#[ \t]*define[ \t]+([A-Za-z_]\w*)/.exec(x.text); if (m) { const start = x.start + m[0].length - m[1].length, d = { name: m[1], kind: 'macro', scope: this.top, token: { type: 'word', value: m[1], start, end: start + m[1].length, i: -1 }, from: start, type: '', qualifier: '', params: null, body: null }; this.decls.push(d); if (this.top.names.has(m[1])) this.top.names.get(m[1]).push(d); else this.top.names.set(m[1], [d]); } }
        this.includes = this.directives.filter((x) => x.word === 'include').map((x) => { const m = /(["<])([^">]+)[">]/.exec(x.text); return m ? { source: m[2], angled: m[1] === '<', start: x.start, end: x.end, inside: x.inside } : null; }).filter(Boolean);
        // The narrowest scope is the last one that begins before a place and ends after it.
        this.sorted = this.scopes.slice().sort((a, b) => a.start - b.start || b.end - a.end);
        return this;
    }

    outer(i, end, scope) {
        while (i < end) {
            const v = this.v(i);
            if (v === ';' || v === '}' || v === ')' || v === ']') { i++; continue; }
            if (/^(?:public|private|protected|signals|slots)$/.test(v) && (this.v(i + 1) === ':' || this.v(i + 2) === ':')) { scope.access = v; (scope.sections ||= []).push({ access: v, at: this.t[i].start }); i += this.v(i + 1) === ':' ? 2 : 3; continue; }
            if (v === 'extern' && this.t[i + 1] && this.t[i + 1].type === 'string' && this.v(i + 2) === '{') { const e = this.close(i + 2); this.outer(i + 3, e, scope); i = e + 1; continue; }
            i = this.one(i, end, scope);
        }
    }

    toEnd(i, end) { for (; i < end; i++) { const v = this.v(i); if (v === ';') return i + 1; if (v === '(' || v === '[' || v === '{') i = this.close(i); else if (v === '}') return i; } return end; }

    // One declaration, from its first token: answers where the next begins.
    one(start, end, scope) {
        let i = start, template = false;
        while (this.v(i) === 'template') { const e = this.angles(i + 1, end); template = true; if (e < 0) { i++; break; } i = e; }
        if (this.v(i) === 'requires' && template) { i++; if (this.v(i) === '(') i = this.close(i) + 1; }
        while (this.v(i) === '[' && this.v(i + 1) === '[') i = this.close(i) + 1;
        const v = this.v(i), more = { head: this.t[start] ? this.t[start].start : 0, template };
        if (v === 'inline' && this.v(i + 1) === 'namespace') i++;
        if (this.v(i) === 'namespace') {
            let k = i + 1;
            const parts = [];
            while (this.name(k) || this.v(k) === '::' || this.v(k) === 'inline') { if (this.name(k)) parts.push(k); k++; }
            if (this.v(k) !== '{') { if (parts.length) this.declare(scope, parts[0], 'alias', more); return this.toEnd(k, end); }
            const e = this.close(k);
            let own = scope;
            for (const p of parts) { this.declare(own, p, 'namespace', more); own = this.scope('namespace', own, k, e, { name: this.v(p) }); }
            if (!parts.length) own = this.scope('namespace', scope, k, e, { hidden: true });
            this.outer(k + 1, e, own);
            return e + 1;
        }
        if (v === 'using') {
            const stop = this.toEnd(i, end);
            if (this.v(i + 1) === 'namespace') this.usings.push({ path: this.textOf(i + 2, stop - 1).replace(/\s/g, ''), scope, whole: true });
            else if (this.name(i + 1) && (this.v(i + 2) === '=' || this.v(i + 2) === '[')) this.declare(scope, i + 1, 'type', { ...more, type: this.textOf(i + 3, stop - 1) });
            else this.usings.push({ path: this.textOf(i + 1, stop - 1).replace(/\s|typename/g, ''), scope, whole: false });
            return stop;
        }
        if (v === 'friend' || v === 'static_assert' || v === 'asm') { const stop = this.toEnd(i, end); return stop; }
        if (v === 'concept' && this.name(i + 1)) { this.declare(scope, i + 1, 'type', more); return this.toEnd(i, end); }
        const typedef = v === 'typedef';
        if (typedef) i++;
        let k = i;
        while (/^(?:static|inline|constexpr|const|extern|constinit|thread_local)$/.test(this.v(k))) k++;
        if (/^(?:class|struct|union|enum)$/.test(this.v(k))) {
            const next = this.tagged(k, end, scope, more);
            if (next > 0) {
                // Names after the bracket are variables of it, or with typedef other names.
                if (this.v(next) !== ';') this.declarators(next, end, scope, { ...more, kind: typedef ? 'type' : scope.kind === 'class' ? 'field' : 'variable', type: this.v(k + 1) });
                return this.toEnd(next, end);
            }
        }
        if (typedef) {
            const stop = this.toEnd(i, end);
            // `typedef void (*Name)(int);` or the last word there is.
            let p = stop - 2;
            for (let q = i; q < stop - 2; q++) if (this.v(q) === '(' && this.v(q + 1) === '*' && this.name(q + 2)) { p = q + 2; break; }
            while (p > i && !this.name(p)) p = this.v(p) === ']' ? this.close(p) - 1 : p - 1;
            if (this.name(p)) this.declare(scope, p, 'type', { ...more, type: this.textOf(i, p) });
            return stop;
        }
        return this.general(i, end, scope, more);
    }

    // class, struct, union or enum with a body or a name alone: where it ends, or -1 when it is only a part of a type.
    tagged(k, end, scope, more) {
        const kind = this.v(k), sure = kind === 'enum' && /^(?:class|struct)$/.test(this.v(k + 1));
        let n = k + (sure ? 2 : 1), name = -1;
        for (; n < end; n++) {
            const v = this.v(n);
            if (v === '[' || (v === '(' && name >= 0)) { n = this.close(n); continue; }
            if (v === '{' || v === ';' || (v === ':' && name >= 0) || v === ':') break;
            if (v === '<') { const e = this.angles(n, end); if (e < 0) return -1; n = e - 1; continue; }
            if (this.name(n) && v !== 'final') { if (name >= 0 && !/^[A-Z][A-Z\d_]+$/.test(this.v(name)) && this.v(n - 1) !== '::') return -1; name = n; } else if (v !== '::' && v !== 'final' && v !== 'alignas') return -1;
        }
        if (this.v(n) === ';') { if (name < 0) return -1; const q = this.qualified(name, k + 1); this.declare(scope, name, kind === 'enum' ? 'enum' : 'class', { ...more, forward: true, qualifier: q.text }); return n; }
        const bases = [];
        if (this.v(n) === ':') for (n++; n < end && this.v(n) !== '{' && this.v(n) !== ';'; n++) { if (this.v(n) === '<') { const e = this.angles(n, end); if (e > 0) { n = e - 1; continue; } } if (this.name(n) && this.v(n + 1) !== '::') bases.push(this.v(n)); }
        if (this.v(n) !== '{') return -1;
        const e = this.close(n), q = name >= 0 ? this.qualified(name, k + 1) : { text: '' };
        const own = this.scope(kind === 'enum' ? 'enum' : 'class', scope, n, e, { name: name >= 0 ? this.v(name) : '', qualifier: q.text, bases, scoped: sure, access: kind === 'class' ? 'private' : 'public', open: name < 0 });
        if (name >= 0) own.decl = this.declare(scope, name, kind === 'enum' ? 'enum' : 'class', { ...more, qualifier: q.text, body: [n, e], own, bases });
        if (kind === 'enum') { for (let p = n + 1; p < e; p++) { if (this.name(p) && (p === n + 1 || this.v(p - 1) === ',')) this.declare(sure ? own : scope, p, 'enumerator', { type: own.name }); if (/^[({[]$/.test(this.v(p))) p = this.close(p); } } else this.outer(n + 1, e, own.name ? own : Object.assign(own, { parent: scope }));
        return e + 1;
    }

    // Names with commas between them, each with what it is set to: up to the ;.
    declarators(i, end, scope, { kind, type, head, template }) {
        for (let k = i; k < end; k++) {
            const v = this.v(k);
            if (v === ';') return k;
            if (this.name(k) && /^(?:[=;,[{:(]|)$/.test(this.v(k + 1)) && (k === i || /^[*&,]$|^&&$|^const$/.test(this.v(k - 1)))) { this.declare(scope, k, kind, { type, head, template }); k = this.past(k + 1, end) - 1; }
        }
        return end;
    }
    // From = to the next , or ; that is not in brackets.
    past(k, end) { for (; k < end; k++) { const v = this.v(k); if (v === ',' || v === ';') return k; if (/^[({[]$/.test(v)) k = this.close(k); else if (v === '<' && this.word(k - 1)) { const e = this.angles(k, end); if (e > 0) k = e - 1; } } return end; }

    // A function, or variables.
    general(i, end, scope, more) {
        const start = i, inClass = scope.kind === 'class';
        for (let k = i; k < end; k++) {
            const v = this.v(k);
            if (v === ';' || v === '}') { if (this.name(k - 1) && k - 1 > start) this.declare(scope, k - 1, inClass ? 'field' : 'variable', { ...more, type: this.typeOf(start, k - 1), ...this.owner(k - 1, start) }); return k + (v === ';' ? 1 : 0); }
            if (v === '<' && this.word(k - 1)) { const e = this.angles(k, end); if (e > 0) { k = e - 1; continue; } }
            if (v === '[' && this.v(k + 1) === '[') { k = this.close(k); continue; }
            if (v === 'operator') { let p = k + 1; while (p < end && (this.v(p) !== '(' || (p === k + 1 && this.v(p + 1) === ')' && this.v(p + 2) === '('))) p++; const q = this.owner(k, start); const next = this.func(k, p, end, scope, { ...more, kind: 'operator', type: this.typeOf(start, q.first), ...q }); return next; }
            if (v === '(') {
                if (/^(?:decltype|alignas|noexcept|__attribute__|__declspec|explicit)$/.test(this.v(k - 1))) { k = this.close(k); continue; }
                if (!this.name(k - 1)) {
                    // `void (*name)(int)`.
                    if (this.v(k + 1) === '*' && this.name(k + 2)) this.declare(scope, k + 2, inClass ? 'field' : 'variable', { ...more, type: 'function' });
                    return this.toEnd(k, end);
                }
                const q = this.owner(k - 1, start), close = this.close(k), after = this.v(close + 1), type = this.typeOf(start, q.first);
                // A macro that stands for something: no ; after it and nothing that a function has.
                if (!type && !q.qualifier && !(inClass && this.v(k - 1) === scope.name) && this.v(q.first) !== '~') { if (after === ';') return close + 2; if (after !== '{' && after !== ':' && after !== 'noexcept') return close + 1; }
                const inside = this.t[k + 1];
                if (after === ';' && inside && (inside.type === 'number' || inside.type === 'string') && close > k + 1) { this.declare(scope, k - 1, inClass ? 'field' : 'variable', { ...more, type, ...q }); return close + 2; }
                return this.func(k - 1, k, end, scope, { ...more, kind: inClass || q.qualifier ? 'method' : 'function', type, ...q });
            }
            if (v === '=' || v === '{' || v === ',' || v === '[' || (v === ':' && inClass)) {
                if (this.name(k - 1) && k - 1 > start) {
                    const type = this.typeOf(start, this.owner(k - 1, start).first), kind = inClass ? 'field' : 'variable';
                    this.declare(scope, k - 1, kind, { ...more, type, ...this.owner(k - 1, start) });
                    let p = this.past(k, end);
                    if (this.v(p) === ',') p = this.declarators(p, end, scope, { ...more, kind, type });
                    this.inside(k, p, scope);
                    return p + 1;
                }
                if (v === '{' || v === '[') k = this.close(k); else return this.toEnd(k, end);
            }
        }
        return end;
    }

    owner(i, low) { const q = this.qualified(i, low); return { first: q.from, qualifier: q.text }; }
    typeOf(a, b) { let k = a; while (k < b && SPECIFIERS.has(this.v(k)) && this.v(k) !== 'const') k++; return this.textOf(k, b).replace(/\s+/g, ' '); }

    // A function from its name and the bracket of its parameters.
    func(name, open, end, scope, { first, ...more }) {
        const close = this.close(open);
        let k = close + 1, init = 0;
        for (; k < end; k++) {
            const v = this.v(k);
            if (v === ';' || v === '{' || v === ':' || v === 'try' || v === '}') break;
            if (v === ',') break;
            if (v === '(' || v === '[') k = this.close(k); else if (v === '<') { const e = this.angles(k, end); if (e > 0) k = e - 1; }
        }
        const quals = this.textOf(close + 1, k);
        if (this.v(k) === ':' || this.v(k) === 'try') {
            init = k;
            // `a(1), b{2} {`: the bracket that comes after no name is the body's.
            for (k++; k < end; k++) { const v = this.v(k); if (v === '(' || (v === '{' && (this.word(k - 1) || this.v(k - 1) === '>') && this.v(k - 1) !== 'try')) { if (this.name(k - 1)) this.inits.add(k - 1); k = this.close(k); } else if (v === '{' || v === ';') break; }
        }
        const d = this.declare(scope, name, more.kind, { ...more, start: first ?? name, open, close, quals, init });
        const last = this.v(k) === '{' ? this.close(k) : Math.max(close, k);
        const own = this.scope('function', scope, open, last, { decl: d, qualifier: d.qualifier });
        d.own = own;
        d.params = this.params(open + 1, close, own);
        if (this.v(k) === '{') { d.body = [k, last]; if (init) this.inside(init + 1, k, own); this.block(k + 1, last, own); d.stop = last; return last + 1; }
        d.stop = k;
        return this.v(k) === ',' ? this.toEnd(k, end) : k + (this.v(k) === ';' ? 1 : 0);
    }

    // Parameters: [{ type, name, value, from, to }], tokens.
    params(a, b, scope) {
        const out = [];
        let from = a;
        const add = (to) => {
            if (to <= from) return;
            let stop = from;
            for (; stop < to; stop++) { const v = this.v(stop); if (v === '=') break; if (v === '<') { const e = this.angles(stop, to); if (e > 0) stop = e - 1; } else if (/^[({[]$/.test(v)) stop = this.close(stop); }
            let n = stop - 1;
            while (n > from && this.v(n) === ']') n = this.close(n) - 1;
            // `void (*f)(int)`
            for (let q = from; q < stop; q++) if (this.v(q) === '(' && /^[*&]$/.test(this.v(q + 1)) && this.name(q + 2)) n = q + 2;
            // One word alone is a type without a name.
            const named = n > from && this.name(n) && this.v(n - 1) !== '::' && !(n === from + 1 && /^(?:const|struct|class|enum|typename)$/.test(this.v(from)));
            if (named) this.declare(scope, n, 'param', { type: this.textOf(from, n) });
            out.push({ name: named ? this.v(n) : '', at: named ? n : -1, type: (named ? `${this.textOf(from, n)}${this.textOf(n + 1, stop)}` : this.textOf(from, stop)).replace(/\s+/g, ' ').trim(), from, to, stop });
        };
        for (let k = a; k < b; k++) { const v = this.v(k); if (v === ',') { add(k); from = k + 1; } else if (/^[({[]$/.test(v)) k = this.close(k); else if (v === '<') { const e = this.angles(k, b); if (e > 0) k = e - 1; } }
        if (this.textOf(from, b) !== 'void') add(b);
        this.inside(a, b, scope);
        return out;
    }

    // ── What a function does ────────────────────────────────────────────────

    // Lambdas and blocks in an expression.
    inside(a, b, scope) {
        for (let k = a; k < b; k++) if (this.v(k) === '[' && this.v(k + 1) !== '[') { const e = this.lambda(k, b, scope); if (e > 0) k = e; }
    }

    // [a, &b, c = d](int x) -> T { ... }: its last token, or -1.
    lambda(k, end, scope) {
        const before = this.t[k - 1];
        if (before && ((before.type === 'word' && !/^(?:return|co_return|co_yield|case|else)$/.test(before.value)) || before.type === 'string' || /^[)\]]$/.test(before.value))) return -1;
        const shut = this.close(k);
        let p = shut + 1, open = -1;
        if (this.v(p) === '<') { const e = this.angles(p, end); if (e > 0) p = e; }
        if (this.v(p) === '(') { open = p; p = this.close(p) + 1; }
        while (p < end && this.v(p) !== '{') { if (/^[;,)=]$/.test(this.v(p))) return -1; p = this.v(p) === '(' ? this.close(p) + 1 : p + 1; }
        if (p >= end) return -1;
        const last = this.close(p), own = this.scope('block', scope, k, last, { lambda: true });
        for (let q = k + 1; q < shut; q++) if (this.name(q) && this.v(q + 1) === '=' && /^(?:[[,&]|\.\.\.)$/.test(this.v(q - 1))) { this.declare(own, q, 'variable', { type: 'auto', from: this.t[shut].start }); }
        if (open > 0) this.params(open + 1, this.close(open), own);
        this.inside(k + 1, shut, scope);
        this.block(p + 1, last, own);
        return last;
    }

    // Statements from a to b.
    block(a, b, scope) {
        for (let k = a; k < b;) {
            const v = this.v(k);
            if (v === '{') { const e = this.close(k); this.block(k + 1, e, this.scope('block', scope, k, e)); k = e + 1; continue; }
            if (v === ';' || v === '}' || v === 'else' || v === 'do' || v === 'try') { k++; continue; }
            if (/^(?:if|for|while|switch|catch)$/.test(v)) { k = this.control(k, b, scope); continue; }
            if ((v === 'case' || v === 'default') || (this.name(k) && this.v(k + 1) === ':')) { while (k < b && this.v(k) !== ':') k++; k++; continue; }
            if (/^(?:class|struct|union|enum|using|typedef|template|namespace)$/.test(v)) { const e = this.one(k, b, scope); k = Math.max(e, k + 1); continue; }
            k = this.statement(k, b, scope);
        }
    }

    // One statement up to its ;, with what it declares.
    statement(k, b, scope) {
        const stop = this.toEnd(k, b);
        this.local(k, stop, scope);
        this.inside(k, stop, scope);
        return Math.max(stop, k + 1);
    }

    // if (...) ... else ...: what the brackets declare is known up to its end.
    control(k, b, scope) {
        let open = k + 1;
        while (open < b && this.v(open) !== '(' && this.v(open) !== '{') open++;
        const own = this.scope('block', scope, open, open), shut = this.close(open);
        if (this.v(open) === '(') {
            // The parts between the ; of a for and an if.
            for (let from = open + 1, p = from; p <= shut; p++) if (p === shut || this.v(p) === ';') { this.local(from, p, own); from = p + 1; } else if (/^[({[]$/.test(this.v(p))) p = this.close(p);
            this.inside(open + 1, shut, own);
        }
        let e = this.follow(this.v(open) === '(' ? shut + 1 : open, b, own);
        while (this.v(k) === 'if' && this.v(e) === 'else') e = this.follow(e + 1, b, own);
        own.end = this.t[e - 1] ? this.t[e - 1].end : this.text.length;
        return Math.max(e, k + 1);
    }
    // The statement after a bracket.
    follow(k, b, scope) {
        const v = this.v(k);
        if (v === '{') { const e = this.close(k); this.block(k + 1, e, this.scope('block', scope, k, e)); return e + 1; }
        return /^(?:if|for|while|switch)$/.test(v) ? this.control(k, b, scope) : this.statement(k, b, scope);
    }

    // `Type name = ...`, `Type a, *b;`, `auto [a, b] = ...` at the start of a statement.
    local(a, b, scope) {
        let k = a;
        while (SPECIFIERS.has(this.v(k)) || (this.v(k) === '[' && this.v(k + 1) === '[')) k = this.v(k) === '[' ? this.close(k) + 1 : k + 1;
        if (NOT_DECL.has(this.v(k)) || !this.word(k)) return;
        const first = k;
        if (TYPES.has(this.v(k))) while (TYPES.has(this.v(k)) || this.v(k) === 'const') k++;
        else for (;;) {
            if (!this.name(k)) return;
            k++;
            if (this.v(k) === '<') { const e = this.angles(k, b); if (e < 0) return; k = e; }
            if (this.v(k) !== '::') break;
            k++;
            if (this.v(k) === 'template') k++;
        }
        while (/^(?:\*|&|&&|const)$/.test(this.v(k))) k++;
        const type = this.textOf(a, k).replace(/^(?:static|constexpr|thread_local)\s+/, '');
        if (this.v(k) === '[' && this.v(first) === 'auto') { for (let p = k + 1; p < this.close(k); p++) if (this.name(p)) this.declare(scope, p, 'variable', { type: 'auto' }); return; }
        if (!this.name(k) || !(k + 1 >= b || /^[=;,({[:]$/.test(this.v(k + 1)))) return;
        this.declare(scope, k, 'variable', { type });
        for (let p = k + 1; p < b; p++) {
            const v = this.v(p);
            if (/^[({[]$/.test(v)) p = this.close(p);
            else if (v === '<' && this.word(p - 1)) { const e = this.angles(p, b); if (e > 0) p = e - 1; } else if (v === ',') { let q = p + 1; while (/^[*&]$/.test(this.v(q))) q++; if (this.name(q) && (q + 1 >= b || /^[=;,({[]$/.test(this.v(q + 1)))) this.declare(scope, q, 'variable', { type }); p = q; }
        }
    }

    // ── Asking ──────────────────────────────────────────────────────────────

    /** The word at an offset, or null; also one in a directive. */
    at(pos) {
        const t = this.t.find((x) => x.start <= pos && x.end >= pos && x.type === 'word');
        if (t) return t;
        const d = this.decls.find((x) => x.kind === 'macro' && x.token.start <= pos && x.token.end >= pos);
        return d ? d.token : null;
    }

    /** The narrowest scope round an offset. */
    scopeAt(pos) { let best = this.top; for (const s of this.sorted) { if (s.start > pos) break; if (s.end > pos && s.end - s.start <= best.end - best.start) best = s; } return best; }

    /** The names round a scope: ['bro', 'engine', 'Layers'], with what a definition says before its name; without functions. */
    pathOf(scope) {
        const out = [];
        for (let s = scope; s; s = s.parent) { const own = [...(s.qualifier ? s.qualifier.split('::') : []), ...(s.name && (s.kind !== 'enum' || s.scoped) ? [s.name] : [])]; out.unshift(...own); }
        return out;
    }
    /** What a declaration is in. */
    ownerOf(d) { return [...this.pathOf(d.scope), ...(d.qualifier ? d.qualifier.split('::') : [])]; }

    /**
     * What a word is there: { how: 'declares', decl } | { how: 'member', object } (after . or ->, `object` the token before it or
     * null) | { how: 'qualified', path } | { how: 'name', decl or null }.
     */
    meaning(t) {
        const own = this.byToken.get(t.i);
        if (own) return { how: 'declares', decl: own };
        const p = this.v(t.i - 1);
        if (p === '.' || p === '->') return { how: 'member', arrow: p === '->', object: this.word(t.i - 2) ? this.t[t.i - 2] : null, plain: !/^(?:\.|->|::)$/.test(this.v(t.i - 3)) };
        if (p === '::') { const q = this.qualified(t.i, 0); return { how: 'qualified', path: q.text ? q.text.split('::') : [] }; }
        // In `Foo(int x) : x(x)` the first is the field and the second the parameter.
        if (this.inits.has(t.i)) { let s = this.scopeAt(t.start); while (s.kind === 'block' || s.kind === 'function') s = s.parent; return { how: 'name', decl: this.lookup(t.value, t.start, s) }; }
        return { how: 'name', decl: this.lookup(t.value, t.start) };
    }

    /** The declaration that a name means at an offset, of those in this text, or null. */
    lookup(name, pos, from = this.scopeAt(pos)) {
        for (let s = from; s; s = s.parent) {
            const list = s.names.get(name);
            if (!list) continue;
            const wide = s.kind !== 'block' && s.kind !== 'function', hit = wide ? list[0] : list.filter((d) => d.from <= pos).pop();
            if (hit) return hit;
        }
        return null;
    }
}

/** Whether something is known only inside a function. */
export const isLocal = (d) => { for (let s = d.scope; s; s = s.parent) if (s.kind === 'function' || s.kind === 'block') return true; return false; };
