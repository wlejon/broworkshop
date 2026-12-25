// lib/diagram/from-code/rust.js — what a Rust file uses, defines and calls, in the shape
// js.js gives: structs are classes, traits interfaces, `Self` and `self` are `this`.
// What macros make is not seen, and neither is a module of tests.

import { Class, Unit } from './js.js';
import { scanRust } from './scan.js';
import { isWord, partners, said } from './tokens.js';

const MAKES = /^(?:struct|enum|union|trait)$/;
const NOT = /^(?:if|while|for|match|return|in|let|fn|move|loop|else|as|where|impl|dyn|ref|mut|Some|Ok|Err|Fn|FnMut|FnOnce)$/;

export const importsOf = (text) => (/\b(?:use|mod)\b/.test(text) ? parseCode(text).imports : []);

export function parseCode(text) { return new Reader(scanRust(text)).read(); }

class Reader {
    constructor(toks) { this.toks = toks; this.to = partners(toks); this.out = { imports: [], exports: new Map(), units: new Map(), classes: new Map(), types: new Map() }; }
    is(i, t) { return !!this.toks[i] && this.toks[i].t === t; }
    end(i) { return this.to[i] < 0 ? this.toks.length : this.to[i]; }
    /** Past `<...>`, in which `->` closes nothing. */
    angles(i) { let deep = 0; for (; i < this.toks.length; i++) { const { t } = this.toks[i]; if (t === '<') deep++; else if (t === '>') { if (!--deep) return i + 1; } else if (t === '{' || t === ';') return i; else if (this.to[i] > i) i = this.to[i]; } return i; }
    /** The next of some signs, brackets passed over. */
    next(i, hi, signs) { for (; i < hi; i++) { if (signs.includes(this.toks[i].t)) return i; if (this.to[i] > i) i = this.end(i); } return hi; }
    /** The next comma that is not within brackets or `<...>`. */
    comma(i, hi) { for (; i < hi; i++) { const { t } = this.toks[i]; if (t === ',') return i; if (t === '<') i = this.angles(i) - 1; else if (this.to[i] > i) i = this.end(i); } return hi; }
    /** The name a type goes by, without references, boxes and what it is made of: `Option<Arc<a::Store>>` is a::Store. */
    type(lo, hi) {
        const { toks } = this;
        for (let i = lo; i < hi; i++) {
            if (!isWord(toks[i]) || /^(?:mut|dyn|impl|const|ref)$/.test(toks[i].t)) continue;
            let path = toks[i].t;
            while (this.is(i + 1, '::') && isWord(toks[i + 2])) { i += 2; path += `::${toks[i].t}`; }
            if (/^(?:Option|Box|Rc|Arc|Vec|RefCell|Cell|Mutex|RwLock|Weak|Pin|Result|VecDeque)$/.test(toks[i].t) && this.is(i + 1, '<')) continue;
            return path;
        }
        return null;
    }
    klass(name, kind, line) {
        const { classes, exports } = this.out;
        let c = classes.get(name);
        // An impl may stand before what it is for, or in another file than that.
        if (!c) { c = new Class(name, kind || 'class', line); classes.set(name, c); exports.set(name, name); } else if (kind) { c.kind = kind; c.line = line; }
        return c;
    }

    read() {
        this.items(0, this.toks.length, null);
        return this.out;
    }

    items(lo, hi, cls) {
        const { toks, out } = this;
        for (let i = lo, pub = false; i < hi; i++) {
            const a = toks[i];
            if (a.k === 'string') continue;
            if (a.t === 'pub') { pub = true; if (this.is(i + 1, '(')) i = this.end(i + 1); continue; }
            if (a.t === 'use') { const e = this.next(i + 1, hi, ';'); this.uses(i + 1, e, [], pub ? 'export' : 'static', a.line); pub = false; i = e; continue; }
            pub = false;
            if (a.t === 'mod' && isWord(toks[i + 1])) {
                const name = toks[i + 1].t;
                if (this.is(i + 2, '{')) { const e = this.end(i + 2); if (!/^tests?$/.test(name)) this.items(i + 3, e, null); i = e; } else { out.imports.push({ from: `self::${name}`, kind: 'mod', names: [{ name: '*', as: name }], line: a.line }); out.exports.set(name, name); i += 2; }
                continue;
            }
            if (a.t === 'fn' && isWord(toks[i + 1])) { i = this.func(i, hi, cls); continue; }
            if (MAKES.test(a.t) && isWord(toks[i + 1])) { i = this.thing(i, hi); continue; }
            if (a.t === 'impl') { i = this.impl(i, hi); continue; }
            if ((a.t === 'const' || a.t === 'static') && !this.is(i + 1, 'fn') && !this.is(i + 1, 'unsafe')) { const n = this.is(i + 1, 'mut') ? i + 2 : i + 1, e = this.next(i + 1, hi, ';'); if (this.is(n + 1, ':')) { const t = this.type(n + 2, this.next(n + 2, e, '=')); if (t && !cls) out.types.set(toks[n].t, t); } i = e; continue; }
            if (a.t === 'type') { i = this.next(i + 1, hi, ';'); continue; }
            if (this.to[i] > i) i = this.end(i);
        }
    }

    /** The tree of a `use`: `a::{b, c::{self, d as e}, f::*}`. */
    uses(lo, hi, before, kind, line) {
        const { toks, out } = this, path = before.slice();
        for (let i = lo; i < hi; i++) {
            const a = toks[i];
            if (a.t === '::') continue;
            if (a.t === '{') {
                const e = this.end(i);
                for (let j = i + 1; j < e;) { const z = this.next(j, e, ','); this.uses(j, z, path, kind, line); j = z + 1; }
                return;
            }
            if (a.t === '*') { out.imports.push({ from: path.join('::'), kind, names: [{ name: '*', as: null }], line }); return; }
            if (a.t === 'as') { this.used(path, toks[i + 1].t, kind, line); return; }
            if (!isWord(a)) return;
            path.push(a.t);
        }
        if (path.length) this.used(path, null, kind, line);
    }
    used(path, as, kind, line) {
        const p = path.slice();
        if (p[p.length - 1] === 'self' && p.length > 1) p.pop();
        const name = p.pop();
        if (as === '_') return;
        this.out.imports.push(p.length ? { from: p.join('::'), kind, names: [{ name, as: as || name }], line } : { from: name, kind, names: [{ name: '*', as: as || name }], line });
        if (!this.out.exports.has(as || name)) this.out.exports.set(as || name, as || name);
    }

    /** From `fn` on; gives the index of its last token. */
    func(i, hi, cls) {
        const { toks, out } = this, name = toks[i + 1].t, { line } = toks[i];
        let j = i + 2;
        if (this.is(j, '<')) j = this.angles(j);
        if (!this.is(j, '(')) return i + 1;
        const e = this.end(j), open = this.next(e + 1, hi, '{;'), u = cls ? cls.unit(name, line) : out.units.get(name) || new Unit(name, null, line);
        if (!cls) { out.units.set(name, u); out.exports.set(name, name); }
        let own = false;
        for (let k = j + 1; k < e;) {
            const z = this.comma(k, e), c = this.next(k, z, ':');
            if (c === z) own = own || toks.slice(k, z).some((t) => t.t === 'self');
            else { const w = toks.slice(k, c).filter(isWord).pop(), t = this.type(c + 1, z); if (w) { u.own.add(w.t); if (t) u.types.set(w.t, t); } }
            k = z + 1;
        }
        if (cls) {
            const back = this.is(e + 1, '->') ? e + 2 : this.is(e + 1, '-') ? e + 3 : 0, where = back ? toks.slice(back, open).findIndex((t) => t.t === 'where') : -1, first = this.next(j + 1, e, ',');
            cls.member({ name, kind: 'method', static: !own, hidden: false, takes: said(toks, own ? first + 1 : j + 1, e, 18), type: back ? said(toks, back, where < 0 ? open : back + where, 18) : null });
        }
        if (!this.is(open, '{')) return open;
        this.body(u, open + 1, this.end(open));
        return this.end(open);
    }

    /** A struct, enum, union or trait. */
    thing(i, hi) {
        const { toks } = this, word = toks[i].t, c = this.klass(toks[i + 1].t, word === 'trait' ? 'interface' : word === 'enum' ? 'enum' : 'class', toks[i].line);
        let j = i + 2;
        if (this.is(j, '<')) j = this.angles(j);
        const open = this.next(j, hi, '{;'), e = this.is(open, '{') ? this.end(open) : open;
        if (word === 'trait') {
            // trait A: B + C
            if (this.is(j, ':')) for (let k = j + 1; k < open && !this.is(k, 'where'); k++) { if (this.is(k, '<')) { k = this.angles(k) - 1; continue; } if (isWord(toks[k]) && !this.is(k + 1, '::')) c.base.push(toks[k].t); }
            if (this.is(open, '{')) this.items(open + 1, e, c);
        } else if (this.is(open, '{')) for (let k = open + 1; k < e;) {
            const z = this.comma(k, e);
            let n = k, hidden = true;
            if (this.is(n, 'pub')) { hidden = false; n++; if (this.is(n, '(')) n = this.end(n) + 1; }
            if (isWord(toks[n]) && n < z) {
                if (word === 'enum') c.member({ name: toks[n].t, kind: 'value', static: false, hidden: false, type: null });
                else { const name = toks[n].t; c.member({ name, kind: 'field', static: false, hidden, type: said(toks, n + 2, z, 22) }); const t = this.type(n + 2, z); if (t) c.fields.set(name, t); }
            }
            k = z + 1;
        } else if (this.is(j, '(')) { let k = j + 1, n = 0; const q = this.end(j); while (k < q) { const z = this.comma(k, q), t = this.type(k, z); if (t) { c.member({ name: String(n), kind: 'field', static: false, hidden: !this.is(k, 'pub'), type: said(toks, this.is(k, 'pub') ? k + 1 : k, z, 22) }); c.fields.set(String(n), t); } n++; k = z + 1; } }
        return e;
    }

    /** `impl<T> Trait for Type { ... }`. */
    impl(i, hi) {
        const { toks } = this, start = this.is(i + 1, '<') ? this.angles(i + 1) : i + 1, open = this.next(start, hi, '{;');
        if (!this.is(open, '{')) return open;
        let on = -1;
        for (let k = start; k < open && !this.is(k, 'where'); k++) { if (this.is(k, '<')) { k = this.angles(k) - 1; continue; } if (this.is(k, 'for')) on = k; }
        const name = (this.type(on < 0 ? start : on + 1, open) || '').split('::').pop(), e = this.end(open);
        if (!name) return e;
        const c = this.klass(name, null, toks[i].line), does = on < 0 ? null : this.type(start, on);
        if (does && !c.does.includes(does)) c.does.push(does);
        this.items(open + 1, e, c);
        return e;
    }

    body(u, lo, hi) {
        const { toks } = this;
        for (let i = lo; i < hi; i++) {
            const a = toks[i];
            if (a.k === 'string') continue;
            if (a.t === 'fn' && isWord(toks[i + 1])) { u.own.add(toks[i + 1].t); i++; continue; }
            if (a.t === 'let') {
                const n = this.is(i + 1, 'mut') ? i + 2 : i + 1;
                if (!isWord(toks[n]) || /^[A-Z]/.test(toks[n].t)) continue;
                u.own.add(toks[n].t);
                const eq = this.next(n, hi, '=;');
                if (this.is(n + 1, ':')) { const t = this.type(n + 2, eq); if (t) u.types.set(toks[n].t, t); } else if (this.is(eq, '=') && isWord(toks[eq + 1]) && /^[A-Z]/.test(toks[eq + 1].t) && (this.is(eq + 2, '::') || this.is(eq + 2, '{'))) u.types.set(toks[n].t, toks[eq + 1].t);
                i = n; continue;
            }
            // foo(...) and foo::<T>(...)
            if (!isWord(a) || NOT.test(a.t)) continue;
            let open = i + 1;
            if (this.is(open, '::') && this.is(open + 1, '<')) open = this.angles(open + 1);
            if (!this.is(open, '(')) continue;
            const chain = [], dot = this.is(i - 1, '.');
            let j = i - 1, far = false;
            while ((this.is(j, '::') || this.is(j, '.')) && isWord(toks[j - 1])) { chain.unshift(toks[j - 1].t); if (this.is(j, '.') !== dot) far = true; j -= 2; }
            const loose = this.is(j, '.') || this.is(j, '::'), mine = /^(?:self|Self)$/.test(chain[0] || '');
            const on = loose || far ? '?' : !chain.length ? '' : !dot ? (mine && chain.length === 1 && chain[0] === 'Self' ? 'this' : chain.join('::')) : mine ? (chain.length === 1 ? 'this' : chain.length === 2 ? `this.${chain[1]}` : '?') : chain.length === 1 ? chain[0] : '?';
            u.calls.push({ name: a.t, on, make: false, line: a.line });
        }
    }
}

/** The name a Cargo.toml gives its package, as code writes it. */
export function crateOf(text) {
    const part = text.split(/^[ \t]*\[package\]/m)[1], m = part && /^\s*name\s*=\s*["']([^"']+)["']/m.exec(part.split(/^[ \t]*\[/m)[0]);
    return m ? m[1].replace(/-/g, '_') : '';
}
