// workspace.js — the files: their texts, on the disk or as they are being written, their trees
// and scopes, and which file an import means, as bro finds it.
//
//   const ws = new Workspace({ host, root });       // host: { read(path), time(path), folder(path) }
//   ws.open(path, text); ws.change(path, text); ws.close(path);
//   const f = ws.file(path);                        // null when there is none
//   f.text; f.m;                                    // m is what scope.js says, with m.ast.errors
//   ws.resolve(f, './a.js')                         // { file } | { builtin } | { missing } | { unknown }
//   ws.exported(f, 'load')                          // whose that is, over as many files as pass it on
//
// All of it is synchronous: it runs in a Worker, where nothing else waits.

import { analyseTree } from '../scope.js';
import { readLoosely } from './tolerant.js';

export const slashes = (p) => p.replace(/\\/g, '/');
export const nameOf = (p) => p.slice(p.lastIndexOf('/') + 1);
export const folderOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf('/')));
export const isScript = (p) => /\.[cm]?js$/i.test(p);

/** A path without . and .. in it. */
export function normal(path) {
    const out = [];
    for (const part of path.split('/')) if (part === '..') { if (out.length > 1 || (out.length && out[0])) out.pop(); } else if (part !== '.' && (part || !out.length)) out.push(part);
    return out.join('/');
}

/** One file as another imports it. */
export function sourceTo(from, to) {
    const a = folderOf(from).split('/'), b = to.split('/');
    let same = 0;
    while (same < a.length && same < b.length - 1 && a[same].toLowerCase() === b[same].toLowerCase()) same++;
    const up = a.length - same;
    return (up ? '../'.repeat(up) : './') + b.slice(same).join('/');
}

// Trees of so much text are kept beside those of open files; a tree takes about sixty times its text.
const KEPT = 3000000;
// A file that nobody watches is looked at again after so many milliseconds.
const TRUST = 2000;
const LONGEST = 3000000;

export class File {
    constructor(ws, path) { Object.assign(this, { ws, path, key: ws.key(path), name: nameOf(path), version: 0, own: null, disk: null, time: -1, checked: 0, m_: null, facts_: null, exports_: null }); }

    get open() { return this.own !== null; }

    /** The text, with line ends as \n; '' for one that cannot be read. */
    get text() {
        if (this.own !== null) return this.own;
        const now = Date.now();
        if (this.disk === null || (now - this.checked > TRUST && !this.ws.watches(this.key))) this.look(now);
        return this.disk || '';
    }

    /** See whether the disk has another text; true when it has. */
    look(now = Date.now()) {
        const { host } = this.ws, time = host.time(this.path), was = this.disk;
        this.checked = now;
        if (time === this.time && was !== null) return false;
        this.time = time;
        const text = time < 0 ? '' : host.read(this.path);
        this.disk = typeof text === 'string' && text.length < LONGEST ? text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n') : '';
        if (was === this.disk) return false;
        if (was !== null && this.own === null) this.changed();
        return was !== null;
    }

    changed() { this.version++; this.m_ = this.facts_ = this.exports_ = this.starts_ = null; this.ws.epoch++; this.ws.stirred.add(this.path); this.ws.stirredNames.add(this.path); }

    /** What scope.js says of it, from a tree that is there whatever is wrong in the text. */
    get m() {
        const { text } = this;
        if (!this.m_) {
            this.m_ = analyseTree(readLoosely(text), text);
            this.m_.file = this;
            this.ws.read++;
        }
        this.ws.keep(this);
        return this.m_;
    }

    /** What can be told quickly, without the tree: { sources, names }, what it imports and exports as the text has it. */
    get facts() {
        const { text } = this;
        if (!this.facts_) {
            const sources = new Set();
            for (const m of text.matchAll(/\b(?:from|import)\s*\(?\s*(['"])([^'"\n]+)\1/g)) sources.add(m[2]);
            const names = new Set();
            for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)|^export\s*\{([^}]*)\}/gm)) {
                if (m[1]) names.add(m[1]); else for (const part of m[2].split(',')) { const n = /([A-Za-z_$][\w$]*)\s*$/.exec(part); if (n && n[1] !== 'default') names.add(n[1]); }
            }
            this.facts_ = { sources: [...sources], names: [...names] };
        }
        return this.facts_;
    }

    /** What it exports: { names: Map name → { local, from, name, start }, stars: [source], whole }, `whole` when that is all. */
    get exports() {
        const { m } = this;
        if (!this.exports_) {
            const names = new Map();
            for (const e of m.exports) {
                if (e.name === undefined) continue;
                const source = e.node.source ? e.node.source.value : '';
                names.set(e.name, { local: e.local ? e.local.name ?? e.local.value : '', from: source, start: (e.spec ? e.spec.exported : e.local || e.node).start });
            }
            const stars = [];
            for (const n of m.stars) if (n.exported) names.set(n.exported.name ?? n.exported.value, { local: '*', from: n.source.value, start: n.exported.start }); else stars.push(n.source.value);
            const modern = m.exports.length > 0 || m.stars.length > 0 || m.imports.length > 0;
            // module.exports is not followed.
            this.exports_ = { names, stars, whole: !m.ast.unread && !m.ast.lost && (modern || !(m.globals.has('module') || m.globals.has('exports') || m.globals.has('define'))) && !m.ast.gaps.length };
        }
        return this.exports_;
    }

    get starts() {
        const { text } = this;
        if (!this.starts_) { const all = [0]; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) all.push(i + 1); this.starts_ = all; }
        return this.starts_;
    }

    /** The line and character of an offset, and back. */
    at(pos) { const { starts } = this; let a = 0, b = starts.length - 1; while (a < b) { const mid = (a + b + 1) >> 1; if (starts[mid] <= pos) a = mid; else b = mid - 1; } return { line: a, character: pos - starts[a] }; }
    pos({ line, character }) { const { starts, text } = this; if (line >= starts.length) return text.length; return Math.min(starts[line] + character, line + 1 < starts.length ? starts[line + 1] - 1 : text.length); }
    range(start, end) { return { start: this.at(start), end: this.at(end) }; }
}

export class Workspace {
    constructor({ host, root = '', builtins = [] }) {
        Object.assign(this, { host, root: slashes(root).replace(/\/$/, ''), files: new Map(), list: [], epoch: 0, read: 0, kept: new Map(), size: 0, apps: new Map(), builtins: new Set(builtins), missing: new Map(), stirred: new Set(), stirredNames: new Set(), all: null, watched: false, known: false, users_: null, names_: null });
    }

    /** Whether somebody tells of a file's changes: touch(). */
    watches(key) { return this.watched && !!this.all && this.all.has(key); }

    key(path) { return /^[A-Za-z]:/.test(path) ? path.toLowerCase() : path; }

    // ── Files ───────────────────────────────────────────────────────────────

    /** The files of the folder, all kinds. */
    setFiles(paths) {
        this.list = paths.map(slashes);
        this.all = new Set(this.list.map((p) => this.key(p)));
        this.apps.clear();
        this.missing.clear();
        this.epoch++;
        this.users_ = this.names_ = null;
    }

    /** The scripts of the folder. */
    get scripts() { return this.list.filter(isScript); }

    file(path) {
        path = slashes(path);
        const key = this.key(path), there = this.files.get(key);
        if (there) { if (there.own !== null || there.time >= 0) return there; if (Date.now() - there.checked < TRUST) return null; there.look(); return there.time >= 0 ? there : null; }
        const f = new File(this, path);
        f.look();
        this.files.set(key, f);
        return f.time >= 0 ? f : null;
    }

    open(path, text) {
        path = slashes(path);
        const key = this.key(path);
        let f = this.files.get(key);
        if (!f) this.files.set(key, f = new File(this, path));
        this.missing.clear();
        f.own = text;
        f.changed();
        return f;
    }

    change(f, text) { if (f.own === text) return; f.own = text; f.changed(); }

    close(f) { f.own = null; f.disk = null; f.checked = 0; f.changed(); }

    /** Something may have changed on the disk: the files that did, and whether there are others than before. */
    touch(paths) {
        const out = [];
        let other = false;
        this.missing.clear();
        for (const p of paths.map(slashes)) {
            const f = this.files.get(this.key(p));
            if (this.all) { if (this.host.time(p) >= 0) this.all.add(this.key(p)); else this.all.delete(this.key(p)); }
            if (/(?:^|\/)bro\.json$/.test(p)) this.apps.clear();
            if (!f || f.time < 0) other = true;
            if (!f) { out.push(p); this.epoch++; continue; }
            const had = f.time >= 0;
            if (f.disk !== null && f.look()) { out.push(p); if (had !== f.time >= 0) other = true; }
        }
        // An import that led nowhere may lead somewhere now.
        if (other) this.users_ = this.names_ = null;
        return { paths: out, other };
    }

    // The trees of files that were asked for last are kept.
    keep(f) {
        const { kept } = this, had = kept.get(f);
        if (had !== undefined) { kept.delete(f); this.size -= had; }
        const { length } = f.own ?? f.disk ?? '';
        kept.set(f, length);
        this.size += length;
    }

    /** Let go of trees when there are too many. Between two questions: what holds a node of one is to be forgotten then, which `epoch` says. */
    sweep() {
        const { kept } = this;
        if (this.size <= KEPT) return;
        for (const [g, n] of kept) {
            if (this.size <= KEPT * 0.7) break;
            if (g.own !== null) continue;
            kept.delete(g);
            this.size -= n;
            g.m_ = null;
        }
        this.epoch++;
    }

    // ── Which file an import means ──────────────────────────────────────────

    exists(path) {
        const key = this.key(path);
        if (this.all && this.all.has(key)) return true;
        const f = this.files.get(key);
        if (f && f.own !== null) return true;
        const seen = this.missing.get(key), now = Date.now();
        if (seen !== undefined && now - Math.abs(seen) < TRUST) return seen > 0;
        const is = this.host.time(path) >= 0;
        this.missing.set(key, is ? now : -now);
        return is;
    }

    /** The app a file is in: { dir, lib, mounts }; null when no folder above it has a bro.json. */
    app(path) {
        const dir = folderOf(path);
        if (!dir) return null;
        if (this.apps.has(dir)) return this.apps.get(dir);
        let app = null;
        const text = this.host.time(`${dir}/bro.json`) >= 0 ? this.host.read(`${dir}/bro.json`) : null;
        if (text !== null) {
            let json = {};
            try { json = JSON.parse(text.replace(/^\ufeff/, '')); } catch { /* as if it said nothing */ }
            const mounts = {};
            for (const [name, to] of Object.entries((json && json.mounts) || {})) if (typeof to === 'string') mounts[name] = normal(`${dir}/${slashes(to)}`);
            app = { dir, lib: json && typeof json.lib === 'string' ? normal(`${dir}/${slashes(json.lib)}`) : '', mounts };
        } else if (dir !== path && dir.includes('/')) app = this.app(dir);
        this.apps.set(dir, app);
        return app;
    }

    /** What a source in a file means: { file: path }, { builtin }, { missing: path, near }, or { unknown: true } where that is not for this to say. */
    resolve(from, source) {
        const text = source.replace(/[?#].*$/, '');
        if (!text) return { unknown: true };
        if (/^\.\.?(?:\/|$)/.test(text)) return this.found(from.path, normal(`${folderOf(from.path)}/${text}`));
        if (/^[A-Za-z]:\//.test(text)) return this.found(from.path, normal(text));
        if (text[0] === '/') return this.mounted(from.path, text);
        const name = text.replace(/^node:/, '');
        if (this.builtins.has(name)) return { builtin: name };
        return { unknown: true, bare: /^[@\w]/.test(text) && !text.includes(':') };
    }

    found(from, path) {
        if (this.exists(path)) return { file: path };
        const near = ['.js', '.mjs', '.cjs', '/index.js'].map((end) => path + end).find((p) => this.exists(p)) || '';
        // A bundler finds a file without its ending, bro does not.
        if (near && !this.app(from)) return { file: near };
        return { missing: path, near };
    }

    mounted(from, text) {
        const [, name] = text.split('/'), app = this.app(from), rest = text.slice(name.length + 1);
        if (app) {
            if (name === 'app') {
                const path = normal(app.dir + rest);
                // What stands in a library is for the app that loads it.
                return this.exists(path) || !(app.lib && this.key(`${from}/`).startsWith(this.key(`${app.lib}/`))) ? this.found(from, path) : { unknown: true };
            }
            if (name === 'lib' && app.lib) return this.found(from, normal(app.lib + rest));
            if (app.mounts[name]) return this.found(from, normal(app.mounts[name] + rest));
        }
        for (let dir = folderOf(from); dir.includes('/'); dir = folderOf(dir)) if (this.exists(normal(dir + text))) return { file: normal(dir + text) };
        return { unknown: true };
    }

    /** The file that a source means, or null. */
    from(f, source) { const r = this.resolve(f, source); return r.file ? this.file(r.file) : null; }

    /**
     * Whose a file's export is: { f, b } a binding, { f, node } a default value, { f, all: true } a whole module,
     * { unknown: true } where that cannot be told, or null when nothing of that name is exported.
     */
    exported(f, name, seen = new Set()) {
        if (seen.has(f)) return null;
        seen.add(f);
        if (!isScript(f.path)) return { unknown: true };
        const { names, stars, whole } = f.exports, e = names.get(name);
        if (e) {
            if (e.from) { const g = this.from(f, e.from); return !g ? { unknown: true } : e.local === '*' ? { f: g, all: true } : this.exported(g, e.local, new Set(seen)) || { unknown: true, passed: true }; }
            const { m } = f, b = e.local && m.top.names.get(e.local);
            if (b && b.kind === 'import') return this.imported(f, b, seen);
            if (b) return { f, b };
            const own = m.exports.find((x) => x.name === name);
            return own && own.node.type === 'ExportDefaultDeclaration' ? { f, node: own.node.declaration, at: own.node } : { unknown: true };
        }
        let unsure = !whole;
        if (name !== 'default') for (const s of stars) {
            const r = this.resolve(f, s), g = r.file && this.file(r.file), hit = g && this.exported(g, name, seen);
            if (hit && !hit.unknown) return hit;
            if (!g || hit) unsure = true;
        }
        return unsure ? { unknown: true } : null;
    }

    /** What an imported name is, in the form of exported(). */
    imported(f, b, seen = new Set()) {
        const { node, spec } = b.from, r = this.resolve(f, node.source.value);
        if (r.builtin) return { builtin: r.builtin, name: spec.type === 'ImportSpecifier' ? spec.imported.name ?? spec.imported.value : '' };
        const g = r.file && this.file(r.file);
        if (!g) return { unknown: true };
        if (spec.type === 'ImportNamespaceSpecifier') return { f: g, all: true };
        return this.exported(g, spec.type === 'ImportDefaultSpecifier' ? 'default' : spec.imported.name ?? spec.imported.value, seen);
    }

    /** All that a file exports, with what others give it: Map name → { f, start }. */
    allExports(f, out = new Map(), seen = new Set()) {
        if (seen.has(f) || !isScript(f.path)) return out;
        seen.add(f);
        for (const [name, e] of f.exports.names) if (!out.has(name) && !(name === 'default' && seen.size > 1)) out.set(name, { f, start: e.start });
        for (const s of f.exports.stars) { const g = this.from(f, s); if (g) this.allExports(g, out, seen); }
        return out;
    }

    /** Which files import which: Map key → Set of paths, of the folder and what is open. Goes over all of it once, and then over what changes. */
    get users() {
        let files = this.stirred;
        if (!this.users_) { this.users_ = { map: new Map(), takes: new Map() }; files = new Set([...this.scripts, ...[...this.files.values()].filter((f) => f.own !== null).map((f) => f.path)]); }
        const { map, takes } = this.users_;
        this.stirred = new Set();
        for (const path of files) {
            const f = isScript(path) && this.file(path), sources = f ? f.facts.sources : [], sign = sources.join('\n'), had = takes.get(path);
            if (had ? had.sign === sign : !sources.length) continue;
            if (had) for (const k of had.keys) map.get(k).delete(path);
            const keys = f ? sources.map((s) => this.resolve(f, s).file).filter(Boolean).map((p) => this.key(p)) : [];
            for (const k of keys) { if (!map.has(k)) map.set(k, new Set()); map.get(k).add(path); }
            takes.set(path, { sign, keys });
        }
        return map;
    }

    /** Which files export a name: Map name → Set of paths, kept as `users` is. Empty until `known`: nobody who types is to wait for all files. */
    get names() {
        if (!this.known) return new Map();
        let files = this.stirredNames;
        if (!this.names_) { this.names_ = { map: new Map(), had: new Map() }; files = this.scripts; }
        const { map, had } = this.names_;
        this.stirredNames = new Set();
        for (const path of files) {
            const f = isScript(path) && this.file(path), now = f ? f.facts.names : [], was = had.get(path) || [];
            if (now.length === was.length && now.every((n, i) => n === was[i])) continue;
            for (const n of was) { const s = map.get(n); s.delete(path); if (!s.size) map.delete(n); }
            for (const n of now) { if (!map.has(n)) map.set(n, new Set()); map.get(n).add(path); }
            had.set(path, now);
        }
        return map;
    }

    /** The files that take something from a file, and from those that pass it on. */
    usersOf(f) {
        const { users } = this, out = new Set(), next = [f.path];
        while (next.length) for (const p of users.get(this.key(next.pop())) || []) {
            if (out.has(p)) continue;
            out.add(p);
            const g = this.file(p);
            if (g && /\bexport\b[^;]*\bfrom\b|\bexport\s*\{/.test(g.text)) next.push(p);
        }
        out.delete(f.path);
        return [...out].map((p) => this.file(p)).filter(Boolean);
    }
}
