// lib/diagram/from-code/cpp-body.js — the types that C++ says of things, and what the body of
// a function calls and on what. cpp.js reads what stands round the bodies.

import { isWord, partners } from './tokens.js';

/** Asked like a pattern, of nearly every word there is. */
const oneOf = (list) => { const all = new Set(list.split(' ')); return { test: (t) => all.has(t) }; };
/** Words before a type that say nothing of it. */
export const LOOSE = oneOf('const volatile static inline constexpr consteval constinit extern virtual explicit mutable thread_local register typename struct class enum union friend __forceinline __inline __restrict restrict _Noreturn');
const PLAIN = oneOf('void bool char short int long float double signed unsigned size_t ssize_t ptrdiff_t int_t uint_t intptr_t uintptr_t intmax_t uintmax_t int8_t uint8_t int16_t uint16_t int32_t uint32_t int64_t uint64_t char8_t char16_t char32_t wchar_t byte FILE DWORD HRESULT BOOL UINT va_list');
/** What holds others and is looked through: a pointer, a list, a map to what it leads to. */
const HOLDS = /(?:^|_)(?:ptr|ref|wrapper|vector|optional|span|array|list|deque|set|multiset|map|multimap|atomic|queue|stack|pair|expected|future)$|^(?:Ref|RefPtr|ComPtr|Span|Array|Vec|Optional|Own)$/;
const SECOND = /map$|^(?:pair)$/;
const CAST = /^(?:static|dynamic|reinterpret|const|bit|static_pointer|dynamic_pointer)_cast$/;
/** Words before a bracket or a name that neither call nor declare. */
const NOT = new Set(('if else for while do switch case default break continue return goto throw try catch new delete sizeof alignof alignas decltype typeid noexcept static_assert co_return co_yield co_await '
    + 'using namespace template typename operator public private protected friend typedef requires asm __asm __attribute__ __declspec static_cast dynamic_cast reinterpret_cast const_cast and or not defined').split(' '));
const MACRO = /^[A-Z][A-Z\d_]+$/;
const LOOPS = /^(?:for|if|while|switch|catch|constexpr)$/;

export class Body {
    constructor(toks) { this.toks = toks; this.to = partners(toks); }
    is(i, t) { return !!this.toks[i] && this.toks[i].t === t; }
    end(i) { return this.to[i] < 0 ? this.toks.length : this.to[i]; }

    /** After the > that closes the < at i, or -1 where it is no bracket. `sure` that it is one lets conditions stand in it. */
    angles(i, sure = false) {
        const { toks } = this;
        let deep = 0;
        for (let j = i; j < toks.length && j < i + 600; j++) {
            const { t } = toks[j];
            if (t === '<') deep++; else if (t === '>') { if (!--deep) return j + 1; } else if (t === ';' || t === '}' || t === ')' || t === ']') return -1;
            else if (t === '{') { if (!sure) return -1; j = this.end(j); } else if (t === '(' || t === '[') j = this.end(j);
            else if (!sure && (t === '||' || (t === '&&' && !/^[>,]$/.test(toks[j + 1]?.t || '')))) return -1;
        }
        return -1;
    }
    /** The < that a > at k closes, or -1. */
    back(k) {
        let deep = 0;
        for (let j = k; j >= 0 && j > k - 300; j--) {
            const { t } = this.toks[j];
            if (t === '>') deep++; else if (t === '<') { if (!--deep) return j; } else if (t === ';' || t === '{') return -1; else if (this.to[j] >= 0 && this.to[j] < j) j = this.to[j];
        }
        return -1;
    }
    /** The next comma that is in no bracket. */
    comma(i, hi) { for (; i < hi; i++) { const { t } = this.toks[i]; if (t === ',') return i; if (t === '<') { const e = this.angles(i); if (e > 0) i = e - 1; } else if (this.to[i] > i) i = this.end(i); } return hi; }

    /** The class a type is of, without what holds it: a path, 'auto', or null for a number and the like. */
    type(lo, hi) {
        const { toks } = this;
        for (let i = lo; i < hi; i++) {
            const a = toks[i];
            if (this.to[i] > i) { i = this.end(i); continue; }
            if (!isWord(a) || LOOSE.test(a.t)) continue;
            let path = a.t, last = a.t;
            while (this.is(i + 1, '::') && isWord(toks[i + 2])) { i += 2; last = toks[i].t; path += `::${last}`; }
            if (MACRO.test(path) && i + 1 < hi && isWord(toks[i + 1]) && !LOOSE.test(toks[i + 1].t)) continue;
            if (last === 'auto') return 'auto';
            if (PLAIN.test(last)) return null;
            if (HOLDS.test(last) && this.is(i + 1, '<')) {
                const e = this.angles(i + 1, true);
                if (e < 0) return null;
                const a0 = i + 2, b = e - 1, c = this.comma(a0, b);
                return SECOND.test(last) && c < b ? this.type(c + 1, this.comma(c + 1, b)) : this.type(a0, c);
            }
            return path.startsWith('std::') ? null : path;
        }
        return null;
    }

    /** What stands in the brackets of a function: names are its own, with their types. */
    takes(u, open, close) {
        const { toks } = this;
        for (let a = open + 1; a < close;) {
            const z = this.comma(a, close);
            let n = a;
            while (n < z && !this.is(n, '=')) n = this.to[n] > n ? this.end(n) + 1 : n + 1;
            n--;
            while (n > a && this.is(n, ']')) n = this.to[n] - 1;
            const w = toks[n];
            if (n > a && isWord(w) && !this.is(n - 1, '::') && !PLAIN.test(w.t) && !LOOSE.test(w.t) && toks.slice(a, n).some((t) => isWord(t) && !LOOSE.test(t.t))) this.owns(u, w.t, this.type(a, n));
            a = z + 1;
        }
    }
    owns(u, name, type) { u.own.add(name); if (type && type !== 'auto') u.types.set(name, type); else u.types.delete(name); }

    /** Whether a statement can begin at i. */
    fresh(i, lo) {
        if (i === lo) return true;
        const { t } = this.toks[i - 1];
        if (t === ';' || t === '{' || t === '}' || t === ':') return true;
        if (t === '(') return LOOPS.test(this.toks[i - 2]?.t || '');
        return t === ')' && this.to[i - 1] > 0 && LOOPS.test(this.toks[this.to[i - 1] - 1]?.t || '');
    }
    /** A variable made at i, `const Box& b = ...`: takes note of it and answers where its name is, or -1 when none is made. */
    local(u, i, hi) {
        const { toks } = this;
        let j = i;
        while (j < hi && LOOSE.test(toks[j].t)) j++;
        if (j >= hi || !isWord(toks[j]) || NOT.has(toks[j].t)) return -1;
        const from = j;
        while (PLAIN.test(toks[j].t) && isWord(toks[j + 1]) && PLAIN.test(toks[j + 1].t)) j++;
        while (this.is(j + 1, '::') && isWord(toks[j + 2])) j += 2;
        const raw = toks.slice(from, j + 1).map((t) => t.t).join('');
        j++;
        if (this.is(j, '<')) { const e = this.angles(j); if (e < 0) return -1; j = e; while (this.is(j, '::') && isWord(toks[j + 1])) j += 2; }
        let far = false;
        while (j < hi && /^(?:\*|&|&&|const|volatile)$/.test(toks[j].t)) { if (toks[j].t !== 'const') far = true; j++; }
        if (j >= hi) return -1;
        // auto [a, b] = f(): of a map's pair the second is what is asked about.
        if (this.is(j, '[') && toks[from].t === 'auto') {
            const e = this.end(j), names = toks.slice(j + 1, e).filter(isWord), of = /^[=:]$/.test(toks[e + 1]?.t || '') ? this.expr(e + 2, hi) : '';
            for (const w of names) this.owns(u, w.t, null);
            if (of && names.length) u.types.set(names[names.length - 1].t, `=${of}`);
            return e;
        }
        const w = toks[j], next = toks[j + 1]?.t || '';
        if (j === from || !isWord(w) || NOT.has(w.t) || !/^(?:=|;|\(|\{|,|:|\[|\))$/.test(next)) return -1;
        const type = this.type(i, j);
        if (type === 'auto') {
            const of = /^[=:({]$/.test(next) ? this.expr(j + 2, hi) : '';
            this.owns(u, w.t, null);
            if (of) u.types.set(w.t, `=${of}`);
        } else {
            this.owns(u, w.t, type);
            if (type && type === raw && !far && /^[({;]$/.test(next)) u.calls.push({ name: 'constructor', on: `${type}::`, make: true, line: w.line });
        }
        return j;
    }

    /** What a value is, as a chain that program.js can follow, or '' where it is more than that. */
    expr(i, hi) {
        const { toks } = this;
        while (i < hi && /^(?:\*|&|\(|!|co_await)$/.test(toks[i].t)) i++;
        const a = toks[i];
        let out = '';
        if (i >= hi || !isWord(a)) return '';
        if (a.t === 'new') { let z = i + 1; while (z < hi && !/^[({;,)[]$/.test(toks[z].t)) z++; const t = this.type(i + 1, z); return t && t !== 'auto' ? `<${t}>` : ''; }
        let path = a.t, last = a.t, held = null;
        while (this.is(i + 1, '::') && isWord(toks[i + 2])) { i += 2; last = toks[i].t; path += `::${last}`; }
        i++;
        if (this.is(i, '<')) { const e = this.angles(i); if (e > 0) { held = this.type(i + 1, this.comma(i + 1, e - 1)); i = e; } }
        const called = this.is(i, '(') || this.is(i, '{');
        if (called && /^(?:move|forward|as_const|ref|cref|exchange)$/.test(last)) return this.expr(i + 1, hi);
        // make_unique<Box>(...) is a Box; make_box(...), without a type, is a function like any other.
        if (called && (CAST.test(last) || (held && /^(?:make_|Make)/.test(last)))) { if (!held || held === 'auto') return ''; out = `<${held}>`; i = this.end(i) + 1; } else if (NOT.has(path) || PLAIN.test(last) || path.startsWith('std::')) return ''; else { out = called ? `${path}()` : path; if (called) i = this.end(i) + 1; }
        for (;;) {
            if (this.is(i, '[')) { i = this.end(i) + 1; continue; }
            if (!(this.is(i, '.') || this.is(i, '->')) || !isWord(toks[i + 1])) break;
            out += `.${toks[i + 1].t}`; i += 2;
            if (this.is(i, '<')) { const e = this.angles(i); if (e > 0 && this.is(e, '(')) i = e; }
            if (this.is(i, '(')) { out += '()'; i = this.end(i) + 1; }
        }
        return i >= hi || /^[;,)}\]]$/.test(toks[i].t) ? out : '';
    }

    /** What a method is called on, back from the sign at k: `a.b()->c` is a.b().c. '?' where it cannot be said. */
    chain(k) {
        const { toks } = this, parts = [];
        for (let n = 0; n < 12; n++) {
            let j = k - 1;
            while (this.is(j, ']') && this.to[j] > 0) j = this.to[j] - 1;
            if (this.is(j, ')') && this.to[j] >= 0) {
                const open = this.to[j];
                let f = open - 1;
                if (this.is(f, '>')) {
                    const b = this.back(f);
                    if (b < 1) return '?';
                    if (CAST.test(toks[b - 1].t)) { const t = this.type(b + 1, f); return t && t !== 'auto' ? [`<${t}>`, ...parts].join('.') : '?'; }
                    f = b - 1;
                }
                if (!isWord(toks[f]) || NOT.has(toks[f].t)) { const inner = toks.slice(open + 1, j).filter((t) => t.t !== '*' && t.t !== '&'); return inner.length === 1 && isWord(inner[0]) ? [inner[0].t, ...parts].join('.') : '?'; }
                let s = `${toks[f].t}()`;
                f--;
                while (this.is(f, '::') && isWord(toks[f - 1])) { s = `${toks[f - 1].t}::${s}`; f -= 2; }
                parts.unshift(s); j = f;
            } else if (isWord(toks[j])) {
                let s = toks[j--].t;
                while (this.is(j, '::') && isWord(toks[j - 1])) { s = `${toks[j - 1].t}::${s}`; j -= 2; }
                parts.unshift(s);
            } else return '?';
            if (!this.is(j, '.') && !this.is(j, '->')) return parts.join('.');
            k = j;
        }
        return '?';
    }

    /** What a stretch of code calls. */
    body(u, lo, hi) {
        const { toks } = this, make = (type, line) => { if (type && type !== 'auto') u.calls.push({ name: 'constructor', on: `${type}::`, make: true, line }); };
        for (let i = lo; i < hi; i++) {
            const a = toks[i], p = toks[i - 1];
            if (a.k !== 'word') {
                // [this](Box& b) { ... }: its brackets are taken like a function's, its body like a part of this one.
                if (a.t === '[' && !(p && (p.k === 'word' && !NOT.has(p.t) || p.t === ')' || p.t === ']')) && this.end(i) < hi) { i = this.end(i); if (this.is(i + 1, '(')) { this.takes(u, i + 1, this.end(i + 1)); i = this.end(i + 1); } }
                continue;
            }
            if (this.fresh(i, lo)) { const n = this.local(u, i, hi); if (n >= 0) { i = n; continue; } }
            if (a.t === 'new') {
                let b = i + 1;
                if (this.is(b, '(')) b = this.end(b) + 1;
                let z = b;
                while (z < hi && !/^[({;,)[]$/.test(toks[z].t)) z++;
                make(this.type(b, z), a.line);
                i = z - 1; continue;
            }
            if (CAST.test(a.t) && this.is(i + 1, '<')) { const e = this.angles(i + 1, true); if (e > 0) i = e - 1; continue; }
            if (NOT.has(a.t) || LOOSE.test(a.t) || PLAIN.test(a.t)) continue;
            const path = [a.t], here = i;
            let j = i, open = i + 1, args = -1;
            for (;;) {
                if (this.is(open, '::') && isWord(toks[open + 1])) { path.push(toks[open + 1].t); j = open + 1; open = j + 1; args = -1; continue; }
                if (this.is(open, '<') && args < 0) { const e = this.angles(open); if (e > 0 && /^(?:\(|\{|::)$/.test(toks[e]?.t || '')) { args = open; open = e; continue; } }
                break;
            }
            const name = path[path.length - 1], dotted = !!p && (p.t === '.' || p.t === '->'), says = path.slice(0, -1).join('::');
            if (this.is(open, '{')) { if (/^[A-Z]/.test(name) && !dotted && !(p && /^(?:\)|struct|class|enum|union|>)$/.test(p.t))) make(path.join('::'), a.line); i = open - 1; continue; }
            if (!this.is(open, '(')) {
                // &Box::turn and &turn, given to something, are as good as called.
                if (p && p.t === '&' && /^[(,={]$/.test(toks[i - 2]?.t || '') && (says || !u.own.has(name))) u.calls.push({ name, on: says ? `${says}::` : '', make: false, line: a.line });
                i = j; continue;
            }
            i = open - 1;
            if (/^(?:make_(?:unique|shared)|Make)/.test(name) && args >= 0) { make(this.type(args + 1, this.comma(args + 1, open - 1)), a.line); continue; }
            if (path[0] === 'std' || (!dotted && MACRO.test(name))) continue;
            u.calls.push({ name, on: dotted ? (says ? '?' : this.chain(here - 1)) : says ? `${says}::` : p && p.t === '::' ? '::' : '', make: false, line: a.line });
        }
    }

    /** Keeps of a unit what its calls need, and one record of those that are alike, with how many. */
    trim(u) {
        const calls = new Map(), need = new Set(), head = (chain) => { const [h] = chain.split('.'); return h.replace(/\(\)$/, ''); };
        for (const c of u.calls) { const key = `${c.name}\n${c.on}`, had = calls.get(key); if (had) had.n = (had.n || 1) + (c.n || 1); else calls.set(key, c); need.add(c.on ? head(c.on) : c.name); }
        for (const n of need) { const t = u.types.get(n); if (t && t[0] === '=') need.add(head(t.slice(1))); }
        u.calls = [...calls.values()];
        u.own = new Set([...u.own].filter((n) => need.has(n)));
        u.types = new Map([...u.types].filter(([n]) => need.has(n)));
    }
}
