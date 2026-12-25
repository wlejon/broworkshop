// lib/diagram/from-code/program.js — the C and C++ of a project as one: methods brought to
// their classes from the files they are written in, and what a name, a chain or a call means,
// by namespaces, by what a file includes, and by the types that are said.
//
// A method is a thing of its class: `ui/box.h/Box/turn` is where Box is declared, and its `file` and
// `line` are where it is written. Of a function that each system has its own of, all are meant.

import { CPP, HEADER } from './languages.js';

const last = (name) => { const i = name.lastIndexOf('::'); return i < 0 ? name : name.slice(i + 2); };
const put = (map, key, v) => { const l = map.get(key); if (l) l.push(v); else map.set(key, [v]); };
/** Methods of what holds a thing, which lead to the thing itself. */
const SAME = /^(?:get|value|front|back|top|at|lock|load|begin|end|cbegin|find|data|release|operator->)$/;
/** More of the same name than this are not one function in several versions. */
const VERSIONS = 4;

export class Program {
    /** `p` is the Project, which knows its files and what an include means. */
    constructor(p) {
        this.p = p;
        this.types = new Map(); this.functions = new Map(); this.alias = new Map(); this.said = new Map(); this.globals = new Map();
        this.near = new Map(); this.seen = new Map(); this.found = new Map();
        const files = p.src.list(CPP), parts = [];
        for (const path of files) {
            const f = p.raw(path);
            for (const [name, cls] of f.classes) { cls.path = path; put(this.types, last(cls.full), { path, name, full: cls.full, cls }); }
            for (const [name, u] of f.units) { u.path = path; if (u.name !== '(top level)') put(this.functions, u.name, { path, name, full: u.ns ? `${u.ns}::${u.name}` : u.name, local: !!u.local, u }); }
            for (const a of f.alias) put(this.alias, a.name, { path, full: a.ns ? `${a.ns}::${a.name}` : a.name, to: a.to, ns: a.ns });
            for (const s of f.says) put(this.said, s.ns ? `${s.ns}::${s.name}` : s.name, path);
            for (const [name, type] of f.types) put(this.globals, name, { path, type });
            for (const part of f.parts) parts.push([path, part, f]);
        }
        for (const [path, part, f] of parts) this._bring(path, part, f);
        this._overrides();
        this.found.clear();
    }

    /** Puts a method that is written outside of its class into it; what has no class here is a function by its long name. */
    _bring(path, part, f) {
        const { unit, of, name } = part, at = this.classOf(path, of, unit.ns);
        if (!at) {
            const key = `${of}::${name}`;
            unit.name = name; unit.path = path;
            if (!f.units.has(key)) f.units.set(key, unit);
            put(this.functions, name, { path, name: key, full: [unit.ns, of, name].filter(Boolean).join('::'), local: false, u: unit });
            unit.ns = [unit.ns, of].filter(Boolean).join('::');
            return;
        }
        const u = at.cls.unit(name, unit.line);
        if (u.bare !== false || u.pure) {
            // It takes the place of what only said that there is one, with what that said of it.
            Object.assign(unit, { name, cls: at.cls, file: path, ns: u.ns ?? unit.ns, bare: false, gives: u.gives || unit.gives }, u.virtual ? { virtual: true } : {}, u.pure ? { pure: true } : {});
            at.cls.units.set(name, unit);
            return;
        }
        // Another of the same name: one more kind of arguments, or the same for another system.
        u.calls.push(...unit.calls.map((c) => ({ ...c, file: path })));
        for (const n of unit.own) u.own.add(n);
        for (const [n, t] of unit.types) if (!u.types.has(n)) u.types.set(n, t);
    }
    /** A call of a virtual method may run what a class below has in its place. */
    _overrides() {
        for (const list of this.types.values()) for (const { path, name, full, cls } of list) {
            if (!cls.base.length) continue;
            for (const u of cls.units.values()) {
                if (u.name === 'constructor' || u.name[0] === '~') continue;
                for (const b of cls.base) {
                    const m = this.method(this.classOf(path, b, full), u.name);
                    if (m && m.u !== u && (m.u.virtual || m.u.pure)) { m.u.calls.push({ name: u.name, on: '', make: false, line: m.u.line, kind: 'override', to: `${path}/${name}/${u.name}` }); u.virtual = true; }
                }
            }
        }
    }

    // --- what can be seen from where ------------------------------------------------------------

    /** The files that a file includes, by whatever way. */
    visible(path) {
        let s = this.seen.get(path);
        if (s) return s;
        s = new Set([path]);
        for (const work = [path]; work.length;) for (const f of this._includes(work.pop())) if (!s.has(f)) { s.add(f); work.push(f); }
        this.seen.set(path, s);
        return s;
    }
    _includes(path) {
        let l = this.near.get(path);
        if (!l) { l = CPP.test(path) ? [...new Set(this.p.raw(path).imports.map((i) => this.p.resolve(i.from, path).file).filter(Boolean))] : []; this.near.set(path, l); }
        return l;
    }

    /**
     * Which of some things a name in a file means, `scope` being the namespace and class it is in: those of the
     * innermost scope round it first, then of namespaces the file uses, then the only one it includes. What `reach`
     * says a thing is told of in must be included; without it a class that is only named beforehand will do.
     */
    pick(list, path, name, scope, reach = null) {
        if (!list) return [];
        const f = this.p.raw(path), [first, ...rest] = name.split('::');
        if (rest.length && f.spaces[first]) name = [f.spaces[first], ...rest].join('::');
        const some = [];
        let best = 0;
        for (const e of list) {
            if (e.full !== name && !e.full.endsWith(`::${name}`)) continue;
            // What only another source file has is not known here.
            if (e.path !== path && (e.local || e.cls) && !HEADER.test(e.path)) continue;
            const outer = e.full.length > name.length ? e.full.slice(0, -name.length - 2) : '', round = !outer || scope === outer || scope.startsWith(`${outer}::`), used = !round && f.using.some((u) => u === outer || outer.endsWith(`::${u}`));
            const s = (round ? 100 + outer.length : used ? 60 : 0) + (e.path === path ? 1000 : 0);
            some.push([s, e]); best = Math.max(best, s);
        }
        const got = some.filter(([s]) => s === best).map(([, e]) => e);
        if (!got.length || (best && !reach && got.length === 1)) return got;
        const seen = this.visible(path), here = got.filter((e) => seen.has(reach ? reach(e) : e.path));
        return here.length || reach || !best ? here : got;
    }

    /** The class a name means: `{ path, name, cls }` or null. */
    classOf(path, name, scope = '', deep = 0) {
        if (!name || deep > 6) return null;
        const key = `${path}\n${scope}\n${name}`, had = this.found.get(key);
        if (had !== undefined) return had;
        const list = this.pick(this.types.get(last(name)), path, name, scope), same = list.every((e) => e.full === list[0].full);
        let at = list.length && same ? { path: list[0].path, name: list[0].name, cls: list[0].cls } : null;
        if (!list.length) { const [a] = this.pick(this.alias.get(last(name)), path, name, scope); if (a && a.to !== name) at = this.classOf(a.path, a.to, a.ns, deep + 1); }
        this.found.set(key, at);
        return at;
    }
    /** The functions a name means, mostly one. */
    functionsOf(path, name, scope) {
        const declared = (e) => { const seen = this.visible(path), by = this.said.get(e.full); return (by && by.find((f) => seen.has(f))) || e.path; }, list = this.pick(this.functions.get(last(name)), path, name, scope, declared);
        return list.length <= VERSIONS && list.every((e) => e.full === list[0].full) ? list : [];
    }

    // --- what is in a class ------------------------------------------------------------------------

    /** The method that a class has under a name, its own or from one it comes from: `{ at, u }` or null. */
    method(at, name, deep = 0) {
        if (!at || deep > 10) return null;
        const u = at.cls.units.get(name);
        if (u) return { at, u };
        for (const b of at.cls.base) { const up = this.classOf(at.path, b, at.cls.full), m = up && up.cls !== at.cls ? this.method(up, name, deep + 1) : null; if (m) return m; }
        return null;
    }
    /** The class of a field. */
    field(at, name, deep = 0) {
        if (!at || deep > 10) return null;
        const t = at.cls.fields.get(name);
        if (t) return this.classOf(at.path, t, at.cls.full);
        for (const b of at.cls.base) { const up = this.classOf(at.path, b, at.cls.full), f = up && up.cls !== at.cls ? this.field(up, name, deep + 1) : null; if (f) return f; }
        return null;
    }
    /** The class of what a method gives back; a holder's own methods lead to what it holds. */
    _given(at, name) { const m = this.method(at, name); return m ? (m.u.gives ? this.classOf(m.at.path, m.u.gives, m.at.cls.full) : null) : SAME.test(name) ? at : null; }

    // --- calls -----------------------------------------------------------------------------------------

    _where(u) { return u.file || u.path || u.cls.path; }
    _scope(u) { return u.cls ? u.cls.full : u.ns || ''; }
    _own(u) { return u.cls ? { path: u.cls.path, name: u.cls.name, cls: u.cls } : null; }

    /** The class of what a chain leads to, as seen in a unit: `this.box_.parent()`. */
    typeOf(u, chain, deep = 0) {
        if (deep > 8 || chain === '?') return null;
        const path = this._where(u), scope = this._scope(u), [first, ...rest] = chain[0] === '<' ? [chain.slice(0, chain.indexOf('>') + 1), ...chain.slice(chain.indexOf('>') + 1).split('.').slice(1)] : chain.split('.');
        let at = this._begin(u, first, path, scope, deep);
        for (const step of rest) { if (!at) return null; at = step.endsWith('()') ? this._given(at, step.slice(0, -2)) : this.field(at, step); }
        return at;
    }
    _begin(u, first, path, scope, deep) {
        if (first === 'this') return this._own(u);
        if (first[0] === '<') return this.classOf(path, first.slice(1, -1), scope);
        const own = this._own(u);
        if (first.endsWith('()')) {
            const name = first.slice(0, -2), i = name.lastIndexOf('::');
            if (i > 0) { const c = this.classOf(path, name.slice(0, i), scope); if (c) return this._given(c, name.slice(i + 2)); } else if (own && this.method(own, name)) return this._given(own, name);
            const [f] = this.functionsOf(path, name, scope);
            return f ? (f.u.gives ? this.classOf(f.path, f.u.gives, f.u.ns || '') : null) : this.classOf(path, name, scope);
        }
        const t = u.types.get(first);
        if (t) return t[0] === '=' ? (t === `=${first}` ? null : this.typeOf(u, t.slice(1), deep + 1)) : this.classOf(path, t, scope);
        if (u.own.has(first)) return null;
        const f = own && this.field(own, first);
        if (f) return f;
        const list = this.globals.get(first) || [], g = list.find((e) => e.path === path) || list.find((e) => HEADER.test(e.path) && this.visible(path).has(e.path));
        if (g) return g.type[0] === '=' ? this.typeOf(this.p.raw(g.path).units.get('(top level)'), g.type.slice(1), deep + 1) : this.classOf(g.path, g.type, scope);
        const i = first.lastIndexOf('::'), c = i > 0 ? this.classOf(path, first.slice(0, i), scope) : null;
        return c ? this.field(c, first.slice(i + 2)) : null;
    }

    _id(m) { return m ? `${m.at.path}/${m.at.name}/${m.u.name}` : null; }
    /** Making one of a class: its constructor, or the class where it says none. */
    _make(at) { return !at || /^(?:enum|interface)$/.test(at.cls.kind) ? null : `${at.path}/${at.name}${at.cls.units.has('constructor') ? '/constructor' : ''}`; }

    /** What a call in a unit means: an id as calls.js has them, several, or null. */
    target(u, call) {
        if (call.to) return call.to;
        const { name, on } = call, path = call.file || this._where(u), scope = this._scope(u), ids = (list) => (list.length ? list.map((e) => `${e.path}/${e.name}`) : null);
        if (on === '' || on === '::') {
            if (!on) {
                if (u.own.has(name)) return null;
                const m = u.cls && this.method(this._own(u), name);
                if (m) return this._id(m);
            }
            return ids(this.functionsOf(path, name, on ? '' : scope)) || this._make(this.classOf(path, name, scope));
        }
        if (on.endsWith('::')) {
            const of = on.slice(0, -2), at = this.classOf(path, of, scope);
            if (name === 'constructor') return this._make(at);
            if (at) return this._id(this.method(at, name));
            return ids(this.functionsOf(path, `${of}::${name}`, scope)) || this._make(this.classOf(path, `${of}::${name}`, scope));
        }
        return this._id(this.method(this.typeOf(u, on), name));
    }
}
