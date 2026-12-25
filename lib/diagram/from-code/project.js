// lib/diagram/from-code/project.js — the code of a project as a whole: which file
// an import means, and where the thing a name stands for is.

import { CODE, CPP, importsOf, isCode, parseCode, PYTHON, RUST } from './languages.js';
import { factsFrom, importsFrom } from './packed.js';
import { Program } from './program.js';
import { crateOf } from './rust.js';
import { folderOf, isTest, join, normal, Sources } from './sources.js';

const ENDINGS = ['', '.js', '.ts', '.tsx', '.jsx', '.mjs', '.mts', '.cjs', '.cts', '.d.ts', '.json', '/index.js', '/index.ts', '/index.tsx', '/index.jsx', '/index.mjs'];
/** What TypeScript is called once it is compiled, which is how it is imported. */
const COMPILED = [[/\.js$/, ['.ts', '.tsx', '.d.ts']], [/\.jsx$/, ['.tsx']], [/\.mjs$/, ['.mts']], [/\.cjs$/, ['.cts']]];

/** Headers that come with C and C++ and with systems, by the names they have without a folder. */
const STANDARD = /^(?:assert|complex|ctype|errno|fenv|float|inttypes|iso646|limits|locale|math|setjmp|signal|stdalign|stdarg|stdatomic|stdbool|stddef|stdint|stdio|stdlib|stdnoreturn|string|tgmath|threads|time|uchar|wchar|wctype)\.h$/;

const loose = (text) => { try { return JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")|\/\/.*|\/\*[\s\S]*?\*\//g, '$1').replace(/,(\s*[}\]])/g, '$1')); } catch { return {}; } };

export class Project {
    /** `alias` maps the beginning of an import to a folder, `{ '@/': 'src/' }`; `tests` true takes in tests. */
    constructor(from, { ignore, alias = {}, tests = false } = {}) {
        const src = this.src = Sources.of(from, { ignore });
        const all = src.list(CODE).filter(isCode);
        this.files = tests ? all : all.filter((p) => !isTest(p));
        // Where there is nothing else, tests are what is asked about.
        if (!this.files.length) this.files = all;
        if (!all.length) throw new Error('diagram: there is no JavaScript, TypeScript, Python, Rust, C or C++ here');
        this.notes = [...src.notes];
        const left = all.length - this.files.length;
        if (left) this.notes.push(left === 1 ? '1 test file is left out.' : `${left} test files are left out.`);
        this.alias = Object.entries(alias).map(([a, b]) => [a, normal(b), a.endsWith('/')]);
        this.packages = new Map();
        for (const p of src.list(/(?:^|\/)package\.json$/)) { const j = loose(src.text(p)); if (j.name) this.packages.set(j.name, { dir: folderOf(p), main: j.source || j.module || (typeof j.main === 'string' ? j.main : '') }); }
        for (const p of src.list(/(?:^|\/)[jt]sconfig(?:\.base)?\.json$/)) {
            const { baseUrl = '.', paths = {} } = loose(src.text(p)).compilerOptions || {}, base = join(folderOf(p), baseUrl);
            for (const [a, [b]] of Object.entries(paths)) if (b && base !== null) { const dir = join(base, b.replace(/\*$/, '')); if (dir !== null) this.alias.push([a.replace(/\*$/, ''), dir, a.endsWith('*')]); }
        }
        this.alias.sort((a, b) => b[0].length - a[0].length);
        this.crates = new Map();
        for (const p of src.list(/(?:^|\/)Cargo\.toml$/)) { const name = crateOf(src.text(p)); if (name) this.crates.set(name, join(folderOf(p), 'src')); }
        this.known = new Map();
    }

    /** What a file says by itself; from store.js, where it was read by that. */
    raw(path) { return this.src.keep('raw', path, () => factsFrom(this.src.packed.get(path)) || parseCode(this.src.text(path), path)); }
    /** Whether a file is read already, and need not be looked into to see if it is worth it. */
    isRead(path) { return this.src.packed.has(path) || this.src.kept.has(`raw\n${path}`); }
    imports(path) { return this.src.keep('imports', path, () => this._parted(path, this.src.kept.has(`raw\n${path}`) ? this.raw(path).imports : importsFrom(this.src.packed.get(path)) || importsOf(this.src.text(path), path))); }
    /** What a file says, seen with the others: a class of C++ has its methods from the files they are written in. */
    parsed(path) {
        if (CPP.test(path)) { this.program; return this.raw(path); }
        return this.src.keep('code', path, () => ({ ...this.raw(path), imports: this.imports(path) }));
    }
    /** The C and C++ here as one; it changes what raw() gave, so there is one for all who ask of the same files. */
    get program() { return this.src.keep('program', '', () => new Program(this)); }

    /** In Python and Rust a name that is brought in may be a module: `from . import store` brings in store.py. */
    _parted(path, list) {
        const sign = PYTHON.test(path) ? '.' : RUST.test(path) ? '::' : '';
        if (!sign) return list;
        return list.flatMap((i) => {
            const own = [], out = [];
            for (const n of i.names) {
                const from = n.name === '*' ? null : i.from.endsWith('.') ? i.from + n.name : i.from + sign + n.name, at = from && this.resolve(from, path);
                if (at && at.file && at.whole) out.push({ ...i, from, names: [{ name: '*', as: n.as }] }); else own.push(n);
            }
            return own.length || !out.length ? [{ ...i, names: own }, ...out] : out;
        });
    }

    _file(path) {
        if (path === null) return null;
        for (const e of ENDINGS) if (this.src.has(path + e)) return path + e;
        for (const [js, list] of COMPILED) if (js.test(path)) for (const e of list) { const p = path.replace(js, e); if (this.src.has(p)) return p; }
        return null;
    }

    /**
     * What an import in a file means: `{ file }`, `{ package }`, or `{ missing }` when it should be here and is
     * not. In Python and Rust `whole` says that all of it is the file's name, and nothing of it a thing in the file.
     */
    resolve(spec, from) {
        if (CPP.test(from)) {
            const dir = folderOf(from), at = `${dir} c\n${spec}`;
            if (!this.known.has(at)) this.known.set(at, this._include(spec, dir));
            return this.known.get(at);
        }
        const rust = RUST.test(from), key = `${rust ? from : `${folderOf(from)}${PYTHON.test(from) ? ' py' : ''}`}\n${spec}`;
        if (!this.known.has(key)) this.known.set(key, rust ? this._rust(spec.split('::'), from) : PYTHON.test(from) ? this._python(spec, folderOf(from)) : this._resolve(spec.replace(/[?#].*$/, ''), folderOf(from)));
        return this.known.get(key);
    }

    /**
     * `"ui/box.h"` and `<ui/box.h>`: beside the file, or wherever a path ends so. Which folders a compiler is given is
     * not asked; of several such paths it is the one that has most folders in common with the file.
     */
    _include(spec, dir) {
        const angled = spec[0] === '<', name = angled ? spec.slice(1, -1).trim() : spec, beside = angled ? null : join(dir, name);
        if (beside !== null && this.src.has(beside)) return { file: beside };
        if (angled && !name.includes('/') && (!name.includes('.') || STANDARD.test(name))) return { package: 'std' };
        const end = name.replace(/\\/g, '/').replace(/^(?:\.\.?\/)+/, ''), own = dir.split('/');
        let best = null, most = -1;
        for (const p of this._ends().get(end.split('/').pop()) || []) {
            if (p !== end && !p.endsWith(`/${end}`)) continue;
            const parts = p.split('/');
            let n = 0;
            while (n < own.length && own[n] === parts[n]) n++;
            const s = n * 100 - parts.length;
            if (best === null || s > most) { best = p; most = s; }
        }
        if (best) return { file: best };
        return name.includes('/') ? { package: end.split('/')[0] } : angled ? { package: name.replace(/\.\w+$/, '') } : { missing: name };
    }
    /** Files that may be included, by their last names. */
    _ends() {
        return this.src.keep('ends', '', () => { const out = new Map(); for (const p of this.src.list(CPP)) { const n = p.split('/').pop(); if (out.has(n)) out.get(n).push(p); else out.set(n, [p]); } return out; });
    }

    _python(spec, dir) {
        const file = (path) => { if (path === null) return null; for (const p of path ? [`${path}.py`, `${path}/__init__.py`, `${path}.pyw`] : ['__init__.py']) if (this.src.has(p)) return p; return null; };
        const dots = /^\.*/.exec(spec)[0].length, parts = spec.slice(dots).split('.').filter(Boolean);
        if (dots) {
            const base = join(dir, '../'.repeat(dots - 1)), at = file(base === null ? null : [base, ...parts].filter(Boolean).join('/'));
            return at ? { file: at, whole: true } : { missing: spec };
        }
        // From the folders a program may be started in: those above the file, and `src`, the nearest first.
        const roots = [];
        for (let d = dir; ; d = folderOf(d)) { roots.push(d, d ? `${d}/src` : 'src'); if (!d) break; }
        for (const r of roots) { const at = file([r, ...parts].filter(Boolean).join('/')); if (at) return { file: at, whole: true }; }
        // A folder of modules without an __init__.py is here too, though it is no file.
        const own = parts.length && roots.some((r) => this._folders().has([r, ...parts].filter(Boolean).join('/')));
        return own ? { folder: true } : { package: parts[0] || spec };
    }
    _folders() {
        if (!this.folders) { this.folders = new Set(); for (const p of this.src.files.keys()) if (PYTHON.test(p)) for (let d = folderOf(p); d; d = folderOf(d)) this.folders.add(d); }
        return this.folders;
    }

    /** `crate::a::b`, `self::a`, `super::a`, `a::b`: the file of the longest part of it that is a module. */
    _rust(parts, from) {
        const own = /(?:^|\/)(?:mod|lib|main)\.rs$/.test(from) ? folderOf(from) : from.replace(/\.rs$/, '');
        const top = () => { for (let d = folderOf(from); ; d = folderOf(d)) { const f = ['lib.rs', 'main.rs'].map((n) => join(d, n)).find((p) => this.src.has(p)); if (f) return [d, f]; if (!d) return [folderOf(from), null]; } };
        const down = (base, rest, root) => {
            for (let n = rest.length; n > 0; n--) { const p = [base, ...rest.slice(0, n)].filter(Boolean).join('/'), f = [`${p}.rs`, `${p}/mod.rs`].find((q) => this.src.has(q)); if (f) return { file: f, whole: n === rest.length }; }
            return root ? { file: root, whole: !rest.length } : null;
        };
        const [first, ...rest] = parts;
        if (first === 'crate') { const [dir, root] = top(); return down(dir, rest, root) || { missing: parts.join('::') }; }
        if (first === 'self') return down(own, rest, from) || { missing: parts.join('::') };
        if (first === 'super') {
            let dir = own, k = 0;
            while (parts[k] === 'super') { dir = folderOf(dir); k++; }
            const root = [`${dir}.rs`, `${dir}/mod.rs`, join(dir, 'lib.rs'), join(dir, 'main.rs')].find((p) => p && this.src.has(p));
            return down(dir, parts.slice(k), root) || { missing: parts.join('::') };
        }
        const crate = this.crates.get(first);
        if (crate !== undefined) { const root = ['lib.rs', 'main.rs'].map((n) => join(crate, n)).find((p) => this.src.has(p)); return down(crate, rest, root) || { package: first }; }
        return down(own, parts, null) || { package: first };
    }
    _resolve(spec, dir) {
        if (/^\.\.?(?:\/|$)/.test(spec)) { const file = this._file(join(dir, spec)); return file ? { file } : { missing: spec }; }
        for (const [a, to, more] of this.alias) if (more ? spec.startsWith(a) : spec === a) { const file = this._file(join(to, spec.slice(a.length))); if (file) return { file }; }
        if (spec[0] === '/') {
            // From a root of its own: the project's, or a folder's above the file, as a server would have it,
            // or below the first name, which stands for such a folder (`/app/main.js`), or for the project itself.
            const path = normal(spec) || '', parts = path.split('/'), own = parts.indexOf(this.src.name);
            for (const rest of [path, parts.slice(1).join('/')]) if (rest) for (let d = dir; ; d = folderOf(d)) { const file = this._file(join(d, rest)); if (file) return { file }; if (!d) break; }
            if (own >= 0) { const file = this._file(parts.slice(own + 1).join('/')); if (file) return { file }; }
            return { missing: spec };
        }
        if (/^[a-z]+:/i.test(spec)) return { package: spec.replace(/^node:/, '') };
        const name = spec.split('/').slice(0, spec[0] === '@' ? 2 : 1).join('/'), own = this.packages.get(name);
        if (own) {
            const rest = spec.slice(name.length + 1);
            for (const p of rest ? [rest, `src/${rest}`] : [own.main, 'index', 'src/index', 'src/main'].filter(Boolean)) { const file = this._file(join(own.dir, p)); if (file) return { file }; }
        }
        return { package: name };
    }

    // --- names --------------------------------------------------------------------------------

    _bound(path) {
        return this.src.keep('bound', path, () => {
            const out = new Map();
            // `pub use` of Rust gives a name out and has it here too, which `export from` does not.
            for (const i of this.parsed(path).imports) if (i.kind !== 'export' || RUST.test(path)) for (const n of i.names) if (n.as) out.set(n.as, { from: i.from, name: n.name });
            return out;
        });
    }
    _has(path, name) { const p = this.parsed(path); return p.units.has(name) || p.classes.has(name); }

    /** Where what a name in a file stands for is: `{ path, name }`, `{ path, all: true }` for a whole module, or null. */
    lookup(path, name, deep = 0) {
        if (deep > 12) return null;
        if (this._has(path, name)) return { path, name };
        const b = this._bound(path).get(name);
        if (!b && name.includes('::')) return this._along(path, name.split('::'), deep);
        if (!b) {
            // `use super::*` and `from x import *` bring in names without saying them.
            if (PYTHON.test(path) || RUST.test(path)) for (const i of this.parsed(path).imports) if (i.names.some((n) => n.name === '*' && !n.as)) { const { file } = this.resolve(i.from, path), at = file && file !== path && isCode(file) ? this.given(file, name, deep + 2) : null; if (at) return at; }
            return null;
        }
        const { file } = this.resolve(b.from, path);
        if (!file || !isCode(file)) return null;
        return b.name === '*' ? { path: file, all: true } : this.given(file, b.name, deep + 1);
    }
    /** A path as Rust writes them in the middle of code: from a name that is known here, or from the crate. */
    _along(path, parts, deep) {
        let at = /^(?:crate|self|super)$/.test(parts[0]) || this.crates.has(parts[0]) ? null : this.lookup(path, parts[0], deep + 1), k = 1;
        if (!at) {
            const { file, whole } = this.resolve(parts.join('::'), path);
            if (whole) return { path: file, all: true };
            const up = this.resolve(parts.slice(0, -1).join('::'), path);
            return up.file ? this.given(up.file, parts[parts.length - 1], deep + 1) : null;
        }
        for (; k < parts.length; k++) { if (!at || !at.all) return null; at = this.given(at.path, parts[k], deep + 1); }
        return at;
    }
    /** Where what a module gives out under a name is. */
    given(path, name, deep = 0) {
        if (deep > 12) return null;
        const p = this.parsed(path), here = p.exports.get(name);
        if (here !== undefined) return this.lookup(path, here, deep + 1);
        for (const i of p.imports) {
            if (i.kind !== 'export') continue;
            for (const n of i.names) {
                if (n.as !== name && (n.as || name === 'default')) continue;
                const { file } = this.resolve(i.from, path);
                if (!file || !isCode(file)) continue;
                if (n.as && n.name === '*') return { path: file, all: true };
                const got = this.given(file, n.as ? n.name : name, deep + 1);
                if (got) return got;
            }
        }
        return null;
    }

    /** The class a name in a file means: `{ path, name, cls }` or null. In C++ `scope` is the namespace or class it is said in. */
    classOf(path, name, scope = '') {
        if (CPP.test(path)) return this.program.classOf(path, name, scope);
        const at = name && this.lookup(path, name), cls = at && !at.all && this.parsed(at.path).classes.get(at.name);
        return cls ? { ...at, cls } : null;
    }
    /** The class, it or one it comes from, that has a method. */
    methodOf(at, name) {
        for (let k = 0; at && k < 12; k++) { if (at.cls.units.has(name)) return { ...at, method: name }; at = this.classOf(at.path, at.cls.base[0]); }
        return null;
    }
    /** What a class says of a field, looked for in those it comes from too. */
    fieldOf(at, name) {
        for (let k = 0; at && k < 12; k++) { const t = at.cls.fields.get(name); if (t) return this.classOf(at.path, t); at = this.classOf(at.path, at.cls.base[0]); }
        return null;
    }
}
