// lib/diagram/from-code/cpp.js — what a C or C++ file includes, defines and calls, in the
// shape js.js gives, with what only C++ has beside it:
//
//   parts   methods defined outside of their class: [{ of, name, unit }]
//   says    functions that are declared here: [{ name, ns }]
//   alias   other names for types: [{ name, ns, to }];  using: namespaces;  spaces: { fs: 'std::filesystem' }
//
// A Class has its `full` name with namespaces, a Unit its `ns`, what it `gives` back, and `bare` when it is
// only declared. A type is kept without what holds it: `std::vector<std::unique_ptr<ui::Box>>&` is ui::Box.
// What a call is made on is a chain as `this.box_.parent()`, a class as `ui::Box::`, or `<ui::Box>` for what was
// cast or made as one; the type of an `auto` is `=` and the chain it is set to. What each means is found by
// program.js, which knows the other files.

import { directives, cut } from './cpp-tokens.js';
import { Body } from './cpp-body.js';
import { Class, TOP, Unit } from './js.js';
import { isWord, said } from './tokens.js';

export const importsOf = (text) => directives(text).includes.map(({ from, line }) => ({ from, kind: 'static', names: [], line }));

export function parseCode(text) {
    const { text: plain, includes } = directives(text);
    return new Reader(cut(plain), includes.map(({ from, line }) => ({ from, kind: 'static', names: [], line }))).read();
}

/** Words before a bracket at which no function begins. */
const SKIPPED = /^(?:alignas|decltype|__declspec|__attribute__|noexcept|explicit|requires|_Pragma|__pragma)$/;
const LOOSE = /^(?:const|volatile|static|inline|constexpr|consteval|constinit|extern|virtual|explicit|mutable|thread_local|register|typename|struct|class|enum|union|friend|__forceinline|__inline|__restrict|restrict|_Noreturn)$/;
const MACRO = /^[A-Z][A-Z\d_]+$/;
const joined = (a, b) => (a && b ? `${a}::${b}` : a || b);

class Reader extends Body {
    constructor(toks, imports) {
        super(toks);
        this.out = { imports, exports: new Map(), units: new Map(), classes: new Map(), types: new Map(), parts: [], says: [], alias: [], using: [], spaces: {} };
    }
    read() {
        const top = this.top = new Unit(TOP, null, 0);
        top.ns = '';
        this.out.units.set(TOP, top);
        this.items(0, this.toks.length, { cls: null, ns: '', local: false });
        this.trim(top);
        return this.out;
    }

    /** What is in a file, a namespace or a class. */
    items(lo, hi, ctx) {
        const { toks } = this;
        let hidden = !!ctx.cls && ctx.cls.kind === 'class', i = lo;
        while (i < hi) {
            const { t } = toks[i], was = i;
            if (t === ';' || t === '}' || t === ')' || t === ',') { i++; continue; }
            if (t === '[') { i = this.end(i) + 1; continue; }
            if ((t === 'public' || t === 'private' || t === 'protected') && (this.is(i + 1, ':') || this.is(i + 2, ':'))) { hidden = t !== 'public'; i += this.is(i + 1, ':') ? 2 : 3; continue; }
            if (t === 'namespace') i = this.space(i, hi, ctx);
            else if (t === 'inline' && this.is(i + 1, 'namespace')) i = this.space(i + 1, hi, ctx);
            else if (t === 'extern' && toks[i + 1] && toks[i + 1].k === 'string') { if (this.is(i + 2, '{')) { this.items(i + 3, Math.min(this.end(i + 2), hi), ctx); i = this.end(i + 2) + 1; } else i += 2; }
            else if (t === 'using') i = this.using(i, hi, ctx);
            else if (t === 'template') { const e = this.is(i + 1, '<') ? this.angles(i + 1, true) : -1; i = e < 0 ? i + 2 : e; }
            else if (t === 'requires') i = this.needs(i + 1, hi);
            else if (t === 'friend' || t === 'static_assert' || t === 'asm' || t === 'concept') i = this.after(i, hi);
            else if (t === 'typedef') i = this.typedef(i, hi, ctx);
            else i = (/^(?:class|struct|union|enum)$/.test(t) && this.klass(i, hi, ctx, hidden)) || this.decl(i, hi, ctx, hidden);
            if (i <= was) i = was + 1;
        }
    }
    /** Past a declaration: after its semicolon, or its body. */
    after(i, hi) { for (; i < hi; i++) { if (this.is(i, ';')) return i + 1; if (this.is(i, '{')) return this.end(i) + 1; if (this.is(i, '}')) return i; if (this.to[i] > i) i = this.end(i); } return hi; }
    /** Past a `requires` before a declaration. */
    needs(i, hi) {
        while (i < hi) {
            if (this.is(i, '(')) i = this.end(i) + 1;
            else { while (isWord(this.toks[i]) && this.is(i + 1, '::')) i += 2; i++; if (this.is(i, '<')) { const e = this.angles(i, true); i = e < 0 ? i + 1 : e; } }
            if (!this.is(i, '&&') && !this.is(i, '||')) break;
            i++;
        }
        return i;
    }

    space(i, hi, ctx) {
        const { toks, out } = this, names = [];
        let j = i + 1;
        for (; j < hi && !/^[{;=]$/.test(toks[j].t); j++) { if (this.to[j] > j) j = this.end(j); else if (isWord(toks[j]) && toks[j].t !== 'inline') names.push(toks[j].t); }
        if (this.is(j, '=')) { const e = this.after(j, hi); if (names[0]) out.spaces[names[0]] = toks.slice(j + 1, e - 1).map((t) => t.t).join('').replace(/^::/, ''); return e; }
        if (!this.is(j, '{')) return j + 1;
        const e = Math.min(this.end(j), hi);
        this.items(j + 1, e, { cls: null, ns: joined(ctx.ns, names.join('::')), local: ctx.local || !names.length });
        return e + 1;
    }
    using(i, hi, ctx) {
        const { toks, out } = this, e = this.after(i, hi), scope = ctx.cls ? ctx.cls.full : ctx.ns, path = (a) => { let s = ''; for (; a < e && (isWord(toks[a]) || this.is(a, '::')); a++) s += toks[a].t; return s.replace(/^::/, ''); };
        if (this.is(i + 1, 'namespace')) { const s = path(i + 2); if (!/^std\b/.test(s) && !out.using.includes(s)) out.using.push(s); return e; }
        if (this.is(i + 2, '=')) { const to = this.type(i + 3, e - 1); if (to && to !== 'auto') out.alias.push({ name: toks[i + 1].t, ns: scope, to }); return e; }
        const s = path(i + 1);
        if (!ctx.cls && s.includes('::') && !s.startsWith('std::')) out.alias.push({ name: s.split('::').pop(), ns: scope, to: s });
        return e;
    }
    typedef(i, hi, ctx) {
        const { toks } = this;
        let j = i + 1;
        while (j < hi && !this.is(j, ';') && !this.is(j, '{')) j = this.to[j] > j ? this.end(j) + 1 : j + 1;
        if (this.is(j, '{') && /^(?:struct|union|enum|class)$/.test(toks[i + 1].t)) return this.klass(i + 1, hi, ctx, false, true) || this.after(i, hi);
        if (isWord(toks[j - 1]) && j - 1 > i + 1) { const to = this.type(i + 1, j - 1), name = toks[j - 1].t; if (to && to !== 'auto' && to !== name) this.out.alias.push({ name, ns: ctx.cls ? ctx.cls.full : ctx.ns, to }); }
        return j + 1;
    }

    /** A class, struct, union or enum with a body; answers where it ends, or 0 when it is something else that begins with the word. */
    klass(i, hi, ctx, hidden, typedef = false) {
        const { toks, out } = this, kind = toks[i].t, { line } = toks[i];
        let j = i + 1, words = 0, parts = [];
        if (kind === 'enum' && /^(?:class|struct)$/.test(toks[j]?.t || '')) j++;
        for (; j < hi; j++) {
            const { t } = toks[j], p = toks[j - 1].t;
            if (t === '{' || t === ';' || t === ':') break;
            if (t === '[' || (t === '(' && (SKIPPED.test(p) || MACRO.test(p)))) { j = this.end(j); continue; }
            if (t === '<') { const e = this.angles(j, true); if (e < 0) return 0; j = e - 1; continue; }
            if (t === 'final' || t === '::' || SKIPPED.test(t)) continue;
            if (!isWord(toks[j])) return 0;
            if (p === '::' && parts.length) parts.push(t); else { parts = [t]; if (!MACRO.test(t)) words++; }
        }
        if (j >= hi) return 0;
        // `struct point at;` has a name of its own; `struct point;` only says that there is one.
        if (this.is(j, ';')) return words > 1 ? 0 : j + 1;
        const base = [];
        if (this.is(j, ':')) {
            let path = '';
            for (j++; j < hi && !this.is(j, '{'); j++) {
                if (this.is(j, ';')) return 0;
                if (this.is(j, ',')) { if (path) base.push(path); path = ''; } else if (this.is(j, '<')) { const e = this.angles(j, true); if (e > 0) j = e - 1; } else if (isWord(toks[j]) && !/^(?:public|protected|private|virtual)$/.test(toks[j].t)) path = this.is(j - 1, '::') && path ? `${path}::${toks[j].t}` : toks[j].t;
            }
            if (path) base.push(path);
        }
        if (!this.is(j, '{')) return 0;
        const e = Math.min(this.end(j), hi), next = isWord(toks[e + 1]) && e + 1 < hi ? toks[e + 1].t : '', name = parts.join('::') || (typedef ? next : '');
        const rest = (at) => { while (at < hi && !this.is(at, ';')) { if (this.is(at, '}') || (this.is(at, '{') && this.to[at] < 0)) return at; at = this.to[at] > at ? this.end(at) + 1 : at + 1; } return at + 1; }, stop = this.is(e + 1, ';') ? e + 2 : next || this.is(e + 1, '*') ? rest(e + 1) : e + 1;
        if (!name) {
            // Without a name what is in it is in what it is in; one that a field is made of is not told of.
            if (kind !== 'enum' && ctx.cls && !next) this.items(j + 1, e, ctx);
            else if (next && ctx.cls) this.field(ctx.cls, next, null, { hidden });
            return stop;
        }
        const outer = ctx.cls ? ctx.cls.full : ctx.ns, full = joined(outer, name), short = ctx.cls ? `${ctx.cls.name}::${name}` : name, had = out.classes.get(short), key = had && had.full !== full ? full : short;
        const c = had && had.full === full ? had : new Class(key, kind, line);
        c.full = full; c.ns = ctx.ns;
        for (const b of kind === 'enum' ? [] : base) if (!c.base.includes(b)) c.base.push(b);
        out.classes.set(key, c);
        if (kind === 'enum') { for (let k = j + 1, first = true; k < e; k++) { if (first && isWord(toks[k])) c.member({ name: toks[k].t, kind: 'value', static: false, hidden: false, type: null }); first = this.is(k, ','); if (this.to[k] > k) k = this.end(k); } } else {
            this.items(j + 1, e, { cls: c, ns: ctx.ns, local: ctx.local });
            const units = [...c.units.values()];
            if (units.some((u) => u.pure) && !c.fields.size && units.every((u) => u.pure || u.name === 'constructor' || u.name[0] === '~')) c.kind = 'interface';
        }
        if (next && !typedef && ctx.cls) this.field(ctx.cls, next, name, { hidden });
        return stop;
    }
    field(c, name, type, { hidden = false, fixed = false, says = type } = {}) {
        c.member({ name, kind: 'field', static: fixed, hidden, type: says });
        if (type) c.fields.set(name, type); else c.fields.delete(name);
    }

    /** A function or a variable. */
    decl(i, hi, ctx, hidden) {
        const { toks } = this;
        let j = i, open = -1, at = -1, name = '', op = false;
        for (; j < hi; j++) {
            const { t } = toks[j], p = toks[j - 1];
            if (t === 'operator') {
                let k = j + 1;
                if (this.is(k, '(') && this.is(k + 1, ')')) { k += 2; name = 'operator()'; } else { const a = k; while (k < hi && !this.is(k, '(') && !this.is(k, ';')) k++; name = `operator${isWord(toks[a]) ? ' ' : ''}${toks.slice(a, k).map((q) => q.t).join('')}`.replace(/\//g, ' divide'); }
                at = j; open = this.is(k, '(') ? k : -1; op = true;
                break;
            }
            if (t === '(') {
                if (j > i && isWord(p) && this.is(j + 1, '*') && this.is(this.end(j) + 1, '(')) return this.pointer(j, hi, ctx, hidden);
                if (j > i && isWord(p) && !SKIPPED.test(p.t)) { open = j; at = j - 1; name = p.t; break; }
                if (j > i && p.t === '>') { const b = this.back(j - 1); if (b > i && isWord(toks[b - 1])) { open = j; at = b - 1; name = toks[at].t; break; } }
                j = this.end(j); continue;
            }
            if (t === ';' || t === '{' || t === '=' || t === '}' || t === ',' || t === ':') break;
            if (t === '<') { const e = this.angles(j, true); if (e < 0) break; j = e - 1; } else if (t === '[') j = this.end(j);
        }
        return open < 0 ? this.variable(i, j, hi, ctx, hidden) : this.func(i, { at, open, name, op }, hi, ctx, hidden);
    }

    /** `void (*done)(int);` */
    pointer(j, hi, ctx, hidden) {
        const w = this.toks.slice(j + 1, this.end(j)).filter(isWord).pop();
        if (w && ctx.cls) this.field(ctx.cls, w.t, null, { hidden });
        return this.after(this.end(this.end(j) + 1) + 1, hi);
    }
    variable(i, j, hi, ctx, hidden) {
        const { toks, out } = this, fixed = toks.slice(i, Math.min(j, i + 5)).some((t) => t.t === 'static');
        let k = j - 1;
        while (k > i && this.is(k, ']')) k = this.to[k] - 1;
        if (k <= i || !isWord(toks[k]) || this.is(k - 1, '::')) return this.after(j, hi);
        const type = this.type(i, k), start = this.plainly(i, k);
        if (ctx.cls) {
            const auto = type === 'auto';
            for (let n = k; ;) {
                this.field(ctx.cls, toks[n].t, auto ? null : type, { hidden, fixed, says: said(toks, start, k, 26) });
                // int a = 1, *b;
                while (j < hi && !/^[,;}]$/.test(toks[j].t)) j = this.to[j] > j ? this.end(j) + 1 : j + 1;
                if (!this.is(j, ',')) break;
                for (n = ++j; n < hi && /^[*&]$/.test(toks[n].t); n++);
                if (!isWord(toks[n])) break;
                j = n + 1;
            }
            return this.is(j, ';') ? j + 1 : this.after(j, hi);
        }
        const made = type === 'auto' && this.is(j, '=') ? this.expr(j + 1, hi) : '', is = type === 'auto' ? made && `=${made}` : type;
        if (is) out.types.set(toks[k].t, is);
        // To the semicolon, whatever brackets the value has in it: what it calls is called when the program begins.
        let e = j;
        while (e < hi && !this.is(e, ';') && !this.is(e, '}')) e = this.to[e] > e ? this.end(e) + 1 : e + 1;
        if (j < e) this.body(this.top, j, Math.min(e, hi));
        return e + 1;
    }
    /** Past the words before a type that say nothing of it. */
    plainly(i, hi) { while (i < hi && (LOOSE.test(this.toks[i].t) || (MACRO.test(this.toks[i].t) && isWord(this.toks[i + 1])))) i++; return i; }

    /** From where its name and bracket were found to its end. */
    func(i, { at, open, name, op }, hi, ctx, hidden) {
        const { toks, out } = this, { line } = toks[at], close = Math.min(this.end(open), hi), q = [];
        let k = at - 1;
        if (this.is(k, '~')) { name = `~${name}`; k--; }
        while (k >= i && this.is(k, '::')) {
            k--;
            if (this.is(k, '>')) { const b = this.back(k); if (b < i) break; k = b - 1; }
            if (k < i || !isWord(toks[k])) break;
            q.unshift(toks[k--].t);
        }
        const own = ctx.cls ? ctx.cls.full.split('::').pop() : q[q.length - 1], maker = !!own && (name === own || name[0] === '~'), start = this.plainly(i, k + 1), typed = start <= k;
        let test = false;
        if (!typed && !maker && !op) {
            // A macro that stands alone, or one that a test framework makes a function of.
            if (!this.is(close + 1, '{') || ctx.cls) return this.is(close + 1, ';') ? close + 2 : close + 1;
            if (MACRO.test(name)) { test = true; name = this.titled(name, open + 1, close); }
        }
        // What stands between the ) and the body: const, noexcept, override, -> type, : a(1), b{2}
        let j = close + 1, body = -1, pure = false, over = false, gives = typed ? this.type(start, k + 1) : null, none = false;
        const inits = [];
        for (; j < hi; j++) {
            const { t } = toks[j];
            if (t === '{') { body = j; break; }
            if (t === ';' || t === '}') break;
            if (t === ',') return this.after(j, hi);
            if (t === '=') { pure = this.is(j + 1, '0'); none = this.is(j + 1, 'delete'); } else if (t === 'override' || t === 'final') over = true;
            else if (t === '->') { let z = j + 1; while (z < hi && !/^[{;=]$/.test(toks[z].t) && !this.is(z, 'override')) z = this.to[z] > z ? this.end(z) + 1 : z + 1; gives = this.type(j + 1, z); j = z - 1; } else if (t === ':') { j = this.inits(j + 1, hi, inits) - 1; } else if (t === '<') { const e = this.angles(j, true); if (e > 0) j = e - 1; } else if (this.to[j] > j) j = this.end(j);
        }
        const head = toks.slice(i, k + 1).map((t) => t.t), called = maker && name[0] !== '~' ? 'constructor' : name, stop = body < 0 ? (this.is(j, ';') ? j + 1 : j) : Math.min(this.end(body), hi) + 1;
        if (none) return stop;
        let u;
        if (ctx.cls && !q.length) {
            u = ctx.cls.unit(called, line);
            if (u.ns === undefined) { u.ns = ctx.ns; u.bare = body < 0; } else if (u.bare && body >= 0) { u.bare = false; u.line = line; }
            if (pure) { u.pure = true; u.bare = false; }
            if (over || head.includes('virtual')) u.virtual = true;
            if (!maker) ctx.cls.member({ name, kind: 'method', static: head.includes('static'), hidden, takes: said(toks, open + 1, close, 18), type: typed ? said(toks, start, k + 1, 18) : null });
        } else if (q.length) {
            // Without a body it is a static member that is given its value.
            if (body < 0) return stop;
            u = new Unit(called, null, line); u.ns = ctx.ns;
            out.parts.push({ of: q.join('::'), name: called, unit: u });
        } else if (body < 0) { if (typed && !op && !out.says.some((s) => s.name === name && s.ns === ctx.ns)) out.says.push({ name, ns: ctx.ns }); return stop; } else {
            const had = out.units.get(name), key = had && had.ns !== ctx.ns ? `${ctx.ns}::${name}` : name;
            u = out.units.get(key) || new Unit(name, null, line);
            u.ns = ctx.ns; if (ctx.local || head.includes('static')) u.local = true;
            if (test) u.test = true;
            out.units.set(key, u);
        }
        if (gives && gives !== 'auto') u.gives = gives;
        if (body < 0) return stop;
        if (!test) this.takes(u, open, close);
        for (const [path, a, b] of inits) { if (/^[A-Z]|::/.test(path)) u.calls.push({ name: 'constructor', on: `${path}::`, make: true, line: toks[a].line }); this.body(u, a, b); }
        this.body(u, body + 1, stop - 1);
        this.trim(u);
        return stop;
    }
    /** `: a(1), b{2} {`: what is set, and where the body begins. */
    inits(j, hi, into) {
        const { toks } = this;
        while (j < hi && isWord(toks[j])) {
            let path = toks[j++].t;
            while (this.is(j, '::') && isWord(toks[j + 1])) { path += `::${toks[j + 1].t}`; j += 2; }
            if (this.is(j, '<')) { const e = this.angles(j, true); if (e < 0) return j; j = e; }
            if (!this.is(j, '(') && !this.is(j, '{')) return j;
            into.push([path, j + 1, this.end(j)]);
            j = this.end(j) + 1;
            if (this.is(j, '...')) j++;
            if (!this.is(j, ',')) return j;
            j++;
        }
        return j;
    }
    /** What a test is called: `TEST(Store, Saves)` is Store.Saves, `TEST_CASE("saves twice")` what it says. */
    titled(macro, lo, hi) {
        const first = this.toks[lo];
        if (!first || lo >= hi) return macro;
        if (first.k === 'string') return first.t.replace(/^\w*"|"$/g, '').replace(/\//g, ' ') || macro;
        const words = [];
        for (let i = lo; i < hi; i = this.comma(i, hi) + 1) if (isWord(this.toks[i])) words.push(this.toks[i].t);
        return words.join('.') || macro;
    }
}
