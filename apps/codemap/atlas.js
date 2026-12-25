// atlas.js — a folder of code as the pictures lib/diagram makes of it, and what is
// asked beside them: where a thing in a picture is, what uses it, how long it is,
// what a change to it would touch.
//
// Things are called as in the pictures: a file by its path, what is in it by
// `path/name` or `path/Class/method`, a target and a table as from-code has them.
//
// What is asked decides what is worked out: a question about files needs only their imports, one
// about a folder that changed only the calls that could lead there. What takes long is worked
// out once for all files, tests too (`whole`), and kept by saved.js.

import { callsAmong, fileOf, plainly } from '/lib/diagram/from-code/calls.js';
import { classesAmong, factsOf } from '/lib/diagram/from-code/classes.js';
import { calls, classes, modules, states, tables, targets } from '/lib/diagram/from-code/index.js';
import { TOP } from '/lib/diagram/from-code/js.js';
import { CPP, isCode } from '/lib/diagram/from-code/languages.js';
import { importsAmong, importsWithin } from '/lib/diagram/from-code/modules.js';
import { Project } from '/lib/diagram/from-code/project.js';
import { folderOf, isTest, Sources } from '/lib/diagram/from-code/sources.js';
import { isCounted, linesOf, signsOf } from '/lib/diagram/from-code/store.js';
import { Saved } from './saved.js';

const LISTS = /(?:^|\/)CMakeLists\.txt$/i, SCHEMA = /\.(?:sql|ddl)$/i;
/** The last name of `ui::Box::` and of `this.box`. */
const last = (s) => { const t = s.endsWith('::') ? s.slice(0, -2) : s, i = Math.max(t.lastIndexOf(':'), t.lastIndexOf('.')); return i < 0 ? t : t.slice(i + 1); };

/** The pictures there are: what makes each, what it takes, and what it is made from. */
export const KINDS = {
    modules: { label: 'Modules', says: 'which file imports which', make: modules, takes: ['within', 'among', 'focus', 'depth', 'way', 'tests', 'packages', 'max'], fits: (p) => isCode(p), noun: 'file' },
    classes: { label: 'Classes', says: 'classes, what they come from and have', make: classes, takes: ['within', 'among', 'focus', 'depth', 'tests', 'max'], fits: (p) => isCode(p), noun: 'class' },
    calls: { label: 'Calls', says: 'which function calls which', make: calls, takes: ['within', 'among', 'focus', 'depth', 'way', 'tests', 'max'], fits: (p) => isCode(p), noun: 'function' },
    targets: { label: 'Targets', says: 'what CMake builds and links', make: targets, takes: ['within', 'among', 'focus', 'depth', 'way', 'tests', 'max'], fits: (p) => LISTS.test(p), noun: 'target' },
    tables: { label: 'Tables', says: 'the tables SQL makes and their keys', make: tables, takes: ['within', 'among', 'focus', 'depth', 'max'], fits: (p) => SCHEMA.test(p), noun: 'table' },
    states: { label: 'States', says: 'a state machine in the code', make: states, takes: ['file', 'variable'], fits: isCounted, noun: 'state' },
};
const bare = (id) => id.replace(/\/\*?$/, '');
const quiet = (make, none) => { try { return make(); } catch { return none; } };

export class Atlas {
    /**
     * `src` is a folder's path or Sources; `tests` true takes tests in like other code. `brief` is for one or two
     * questions: where all calls are not known they are answered from a part, which a page would soon ask for again.
     */
    constructor(src, { tests = false, brief = false } = {}) {
        this.src = Sources.of(src); this.tests = tests; this.brief = brief; this.made = new Map();
        const all = [...this.src.files.keys()];
        this.kinds = Object.keys(KINDS).filter((k) => all.some(KINDS[k].fits));
        // Of a program in C++ the first question is what is built of it, and from what.
        const code = all.filter(isCode).length;
        if (this.kinds.includes('targets') && code && all.filter((p) => CPP.test(p)).length * 2 > code) this.kinds = ['targets', ...this.kinds.filter((k) => k !== 'targets')];
    }

    /** The same files with tests or without. */
    with(tests) {
        if (tests === this.tests) return this;
        if (tests) return this.whole;
        const a = new Atlas(this.src, { brief: this.brief });
        a.made.set('whole', this);
        return a;
    }
    keep(what, make) { if (!this.made.has(what)) this.made.set(what, make()); return this.made.get(what); }

    /** The spec of a picture, for a view `{ kind, within, among, focus, depth, way, file, variable, packages, max }`. */
    spec(view) {
        const k = KINDS[view.kind];
        if (!k) throw new Error(`There is no picture "${view.kind}"; there are ${this.kinds.join(', ')}`);
        const o = {};
        for (const t of k.takes) if (view[t] !== undefined && view[t] !== null && view[t] !== '') o[t] = view[t];
        if (k.takes.includes('tests')) o.tests = this.tests;
        if (this.project && /^(?:modules|classes|calls)$/.test(view.kind)) return k.make(this.project, view.kind === 'modules' ? { ...o, known: this.graph } : o);
        if (view.kind !== 'states' || o.file) return k.make(this.src, o);
        const [src, note] = this.likely, spec = k.make(src, o);
        if (note) spec.problems.push({ what: note, remedy: '', severity: 'note' });
        return spec;
    }
    /** The files a state machine is looked for in: all of a small folder, of a large one those that say most of states. */
    get likely() {
        return this.keep('likely', () => {
            const all = this.among('').filter(isCounted), most = 80;
            if (all.length <= most) return [this.src, ''];
            const count = all.map((p) => [this.src.keep('signs', p, () => signsOf(this.src.text(p))), p]).filter(([n]) => n > 1).sort((a, b) => b[0] - a[0]).slice(0, most);
            if (!count.length) return [this.src, ''];
            const src = Sources.of(Object.fromEntries(count.map(([, p]) => [p, this.src.text(p)])));
            src.name = this.src.name;
            return [src, `Looked for in the ${count.length} files that say most of states, of ${all.length}.`];
        });
    }

    // --- what is joined to what --------------------------------------------------------------

    get code() { return this.keep('code', () => [...this.src.files.keys()].some(isCode)); }
    get project() { return this.keep('project', () => (this.code ? new Project(this.src, { tests: this.tests }) : null)); }
    /** The files of code that are asked about. */
    get own() { return this.keep('own', () => new Set(this.project ? this.project.files : [])); }
    /** Whether a thing is in one of those. */
    mine(id) { return this.own.has(fileOf(this.src, id)); }
    /** What saved.js has of this folder, null where nothing is kept. */
    get saved() { return this.tests ? this.keep('saved', () => Saved.of(this.src.index)) : this.whole.saved; }
    /** A part of the whole that takes long: as it was saved, or made and put there. */
    _long(name, make) { const { saved } = this, had = saved && saved.get(name); if (had) return had; const got = make(); if (saved) saved.put(name, got); return got; }
    /** Writes what was worked out for the next time; answers whether there was something. */
    save() {
        const { saved, whole } = this;
        if (!saved || !saved.changed) return false;
        // Where things are is known once calls are.
        if (saved.has('calls')) for (const f of whole.own) if (!saved.has(`in ${f}`)) saved.put(`in ${f}`, whole.listOf(f));
        return saved.write();
    }

    /** The facts of all imports: `links`, `circles`, `entries`, `missing`, `packages`. */
    get graph() {
        return this.keep('graph', () => {
            if (!this.code) return { links: [], circles: [], entries: [], missing: [], outer: new Map(), packages: new Map() };
            const { files } = this.project, g = importsWithin(files, this.tests ? this._long('graph', () => importsAmong(this.project)) : this.whole.graph);
            return { ...g, packages: new Map([...g.outer].map(([n, u]) => [n, u.size])) };
        });
    }
    /** The imports alone, without the links from a header to the file of its name. */
    get importing() { return this.keep('importing', () => this.graph.links.filter((l) => l.kind !== 'body')); }
    get calling() { return this.keep('calling', () => (!this.code ? [] : this.tests ? this._long('calls', () => plainly(callsAmong(this.project).links)) : this.whole.calling.filter((l) => this.mine(l.from) && this.mine(l.to)))); }
    get classy() {
        return this.keep('classy', () => {
            if (!this.code) return { classes: [], links: [] };
            if (this.tests) return this._long('classes', () => factsOf(classesAmong(this.project)));
            const { classes: all, links } = this.whole.classy;
            return { classes: all.filter((c) => this.own.has(c.file)), links: links.filter((l) => this.mine(l.from) && this.mine(l.to)) };
        });
    }
    get building() {
        if (!this.tests) return this.whole.building;
        return this.keep('building', () => (this.kinds.includes('targets') ? this._long('targets', () => { const f = quiet(() => targets(this.src, { tests: true, max: 4 }).facts, { targets: [], links: [] }); return { targets: f.targets, links: f.links }; }) : { targets: [], links: [] }));
    }
    get storing() { return this.keep('storing', () => (this.kinds.includes('tables') ? quiet(() => tables(this.src, { max: 4 }).facts, { tables: [], links: [] }) : { tables: [], links: [] })); }
    /** With the tests, for what a change touches. */
    get whole() { return this.tests ? this : this.keep('whole', () => new Atlas(this.src, { tests: true, brief: this.brief })); }

    /** Whether a part of all calls will do: some files have just changed, so that what was saved does not hold. */
    get partly() { const { index } = this.src, { whole } = this; return this.brief && this.code && !!index && index.fresh > 0 && index.known > index.fresh * 4 && !whole.made.has('calling') && !(whole.saved && whole.saved.has('calls')); }
    /** Calls and links of classes that begin (`way` 'from') or end ('to') in some files; others may be among them. */
    joining(way, files) {
        if (!this.partly) return { calls: this.calling, classes: this.classy.links };
        const p = this.project, some = files.filter((f) => this.own.has(f));
        if (way === 'from') { const only = new Set(some); return { calls: plainly(callsAmong(p, { files: some }).links), classes: factsOf(classesAmong(p, { only: (f) => only.has(f) })).links }; }
        // A call has the name of what it calls, or one that an import or an export gave it, or is on something that has.
        const names = new Set();
        for (const f of some) { const { units, classes: own, exports } = p.parsed(f); for (const u of units.values()) names.add(last(u.name)); for (const c of own.values()) { names.add(last(c.name)); for (const m of c.units.keys()) names.add(m); } for (const n of exports.keys()) names.add(n); }
        for (const f of p.files) { for (const i of p.imports(f)) for (const n of i.names) if (n.as && n.as !== n.name) names.add(n.as); if (CPP.test(f)) for (const a of p.raw(f).alias) if (names.has(last(a.to))) names.add(a.name); }
        names.delete('constructor'); names.delete(TOP);
        const wanted = (name, on) => names.has(name) || on === 'super' || (on.length > 1 && on !== 'this' && names.has(last(on)));
        return { calls: plainly(callsAmong(p, { wanted }).links), classes: factsOf(classesAmong(p, { wanted: (n) => names.has(last(n)) })).links };
    }

    /** All links of a kind of picture, each at least `{ from, to }`. */
    linksOf(kind) { return { modules: this.importing, classes: this.classy.links, calls: this.calling, targets: this.building.links, tables: this.storing.links }[kind] || []; }
    /** The links that a line between two nodes of a picture stands for, each with where it is written. */
    between(kind, a, b) {
        const of = (n) => { const ids = n.rest || [bare(n.id)]; return (id) => ids.some((i) => id === i || id.startsWith(`${i}/`)); }, from = of(a), to = of(b);
        return this.linksOf(kind).filter((l) => from(l.from) && to(l.to)).map((l) => { const p = this.placeOf(kind, l.from); return { from: l.from, to: l.to, file: l.file || (p ? p.file : ''), line: l.line || (p ? p.line : 1), kind: l.kind || 'call' }; });
    }

    /** The names an import brings in from one file to another; '*' for all of it. */
    namesOf({ from, to }) {
        const p = this.project, out = new Set();
        for (const i of p.imports(from)) if (p.resolve(i.from, from).file === to) for (const n of i.names) out.add(n.name);
        return [...out];
    }

    // --- things and where they are ---------------------------------------------------------------

    /** Everything that has a name: [{ name, id, kind, picture, file, line, of }]. */
    get symbols() {
        return this.keep('symbols', () => {
            const out = [];
            for (const f of this.own) for (const s of this.symbolsOf(f)) out.push(s);
            return out.concat(this.others);
        });
    }
    /** Targets and tables. */
    get others() {
        return this.keep('others', () => [
            ...this.building.targets.filter((t) => t.id).map((t) => ({ name: t.name, id: t.id, kind: 'target', picture: 'targets', file: t.file, line: t.line })),
            ...this.storing.tables.map((t) => ({ name: t.name, id: t.id, kind: t.kind, picture: 'tables', file: t.file, line: t.line })),
        ]);
    }
    /** What is in a file, itself first; nothing for one that is not asked about. */
    symbolsOf(f) {
        if (!this.own.has(f)) return [];
        if (!this.tests) return this.whole.symbolsOf(f);
        return this.keep(`symbols ${f}`, () => {
            const { saved } = this, out = [this._file(f)];
            // A function has no class, a class its kind, a method the class it is of.
            for (const [name, line, kind, of, file] of (saved && saved.get(`in ${f}`)) || this.listOf(f)) out.push(of ? { name, id: `${f}/${of}/${name}`, kind, picture: 'calls', file: file || f, line, of } : { name, id: `${f}/${name}`, kind, picture: kind === 'function' ? 'calls' : 'classes', file: f, line });
            return out;
        });
    }
    /** The same as plain lists: [name, line, kind, class or 0, file or 0]. */
    listOf(f) {
        const { units, classes: own } = this.project.parsed(f), out = [];
        for (const [name, u] of units) if (name !== TOP) out.push([name, u.line + 1, 'function', 0, 0]);
        for (const [name, c] of own) { out.push([name, c.line + 1, c.kind, 0, 0]); for (const [m, u] of c.units) out.push([m, u.line + 1, 'method', name, u.file && u.file !== f ? u.file : 0]); }
        return out;
    }
    _file(f) { return this.whole.keep(`file ${f}`, () => ({ name: f.split('/').pop(), id: f, kind: 'file', picture: 'modules', file: f, line: 1 })); }
    /** The thing with an id in a picture. A class in the picture of calls is the class. */
    symbol(kind, id) {
        if (kind === 'targets' || kind === 'tables') return this.keep('others by id', () => new Map(this.others.map((s) => [`${s.picture}\n${s.id}`, s]))).get(`${kind}\n${id}`) || null;
        if (kind === 'modules') return this.own.has(id) ? this._file(id) : null;
        const f = fileOf(this.src, id);
        if (f === id || !this.own.has(f)) return null;
        const all = this.whole.keep(`by id ${f}`, () => new Map(this.whole.symbolsOf(f).map((s) => [`${s.picture}\n${s.id}`, s])));
        return all.get(`${kind}\n${id}`) || (kind === 'calls' ? all.get(`classes\n${id}`) : null) || null;
    }

    /** Things whose names fit what is looked for, the best first. Several words must all be in the name or the path. */
    find(query, { limit = 40, kind = '' } = {}) {
        const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean), out = [];
        if (!words.length) return out;
        for (const s of this.symbols) {
            if (kind && s.kind !== kind) continue;
            const name = (s.of ? `${s.of}.${s.name}` : s.name).toLowerCase(), last = s.name.toLowerCase(), path = s.id.toLowerCase();
            let score = 0;
            for (const w of words) {
                const n = last === w || name === w ? 100 : last.replace(/\.\w+$/, '') === w ? 90 : last.startsWith(w) ? 60 : name.includes(w) ? 40 - Math.min(20, name.indexOf(w)) : path.includes(w) ? 8 : letters(w, last) ? 5 : 0;
                if (!n) { score = 0; break; }
                score += n;
            }
            if (score) out.push([score - Math.min(6, s.name.length / 8) + (s.kind === 'method' ? -2 : 0), s]);
        }
        return out.sort((a, b) => b[0] - a[0] || (a[1].id < b[1].id ? -1 : 1)).slice(0, limit).map(([, s]) => s);
    }
    /** The one thing a name means; throws, and names some, when it is none or several. */
    one(name) {
        if (this.own.has(name)) return this._file(name);
        // ui::Box::turn of C++: the namespace is in no id, so it is left off step by step.
        if (/^[\w:~]+$/.test(name) && name.includes('::')) for (let rest = name; ; rest = rest.slice(rest.indexOf('::') + 2)) {
            const i = rest.lastIndexOf('::'), got = this.symbols.filter((s) => s.name === rest || (i > 0 && s.of === rest.slice(0, i) && s.name === rest.slice(i + 2)));
            if (got.length === 1) return got[0];
            if (got.length || i < 0) break;
        }
        const same = this.symbols.filter((s) => s.id === name), short = same.length ? same : this.symbols.filter((s) => s.id.endsWith(`/${name}`) || s.name === name || (s.of && `${s.of}.${s.name}` === name));
        if (short.length === 1 || (short.length && short.every((s) => s.file === short[0].file && s.name === short[0].name))) return short[0];
        const list = (short.length ? short : this.find(name, { limit: 8 })).slice(0, 8).map((s) => s.id);
        throw new Error(short.length ? `"${name}" is the name of several: ${list.join(', ')}` : `Nothing here is called "${name}"${list.length ? `; there are ${list.join(', ')}` : ''}`);
    }

    /** A folder by its path or the end of it, as a thing that touch() takes; null when there is none or there are several. */
    folder(name) {
        const path = name.replace(/\\/g, '/').replace(/^\.\/|\/+$/g, ''), dirs = this.keep('folders', () => { const d = new Set(); for (const p of this.among('')) for (let f = folderOf(p); f && !d.has(f); f = folderOf(f)) d.add(f); return d; });
        const got = dirs.has(path) ? [path] : [...dirs].filter((d) => d.endsWith(`/${path}`));
        return path && got.length === 1 ? { id: got[0], name: got[0].split('/').pop(), kind: 'folder', picture: 'modules', file: got[0], line: 1 } : null;
    }

    /** Where a node of a picture is: `{ file, line }`, or null for one that is many things or none of here. */
    placeOf(kind, id, facts = {}) {
        if (kind === 'states') return facts.file ? { file: facts.file, line: this.lineOf(facts.file, id) } : null;
        const s = this.symbol(kind, bare(id));
        if (s) return { file: s.file, line: s.line };
        if (id.endsWith('*')) return null;
        for (let p = bare(id); p; p = folderOf(p)) if (this.src.has(p)) return { file: p, line: 1 };
        return null;
    }
    /** The first line of a file that has a word, or 1. */
    lineOf(file, word) { const t = this.src.text(file), m = /^[\w$.]+$/.test(word) ? new RegExp(`(?<![\\w$])${word.split('.').pop().replace(/\$/g, '\\$&')}(?![\\w$])`).exec(t) : null; return m ? t.slice(0, m.index).split('\n').length : 1; }

    /** The files a node of a picture stands for. */
    filesOf(kind, node, facts = {}) {
        const under = (p) => (this.src.has(p) ? [p] : this.among(p)), ids = node.rest || [bare(node.id)];
        if (kind === 'states') return facts.file ? [facts.file] : [];
        if (kind === 'targets') return this.building.targets.filter((t) => t.id && ids.some((i) => t.id === i || t.id.startsWith(`${i}/`))).flatMap((t) => (t.files.length ? this.withHeaders(t.files) : t.dir ? this.among(t.dir) : [t.file]));
        if (kind === 'tables') return [...new Set(this.storing.tables.filter((t) => ids.some((i) => t.id === i || t.id.startsWith(`${i}/`))).map((t) => t.file))];
        return [...new Set(ids.flatMap((i) => { const at = this.placeOf(kind, i); return at ? [at.file] : under(i); }))];
    }
    /** Sources with the headers they write out, which lists of CMake leave out. */
    withHeaders(files) { const all = new Set(files); for (const l of this.whole.graph.links) if (l.kind === 'body' && all.has(l.to)) all.add(l.from); return [...all]; }
    /** The targets of CMake that files are built into: [{ name, id, kind, files }], `files` those of the ones asked about. */
    targetsOf(files) {
        const some = new Set(files), out = [];
        for (const t of this.building.targets) { const own = t.files.filter((f) => some.has(f)); if (own.length) out.push({ name: t.name, id: t.id, kind: t.kind, files: own }); }
        return out;
    }
    /** The sources in a folder: what is counted and coloured for it. */
    among(dir) {
        const all = this.keep('sources', () => this.src.paths.filter((p) => (isCounted(p) || LISTS.test(p) || SCHEMA.test(p)) && (this.tests || !isTest(p))));
        return dir ? all.filter((p) => p.startsWith(`${dir}/`)) : all;
    }
    lines(paths) { let n = 0; for (const p of paths) n += this.src.keep('lines', p, () => linesOf(this.src.text(p))); return n; }

    /** How many lines a function or class has: to where the next thing in its file that is not a part of it begins, or its bracket ends. */
    span(s) {
        return this.src.keep('span', s.id, () => {
            const rows = this.src.text(s.file).split('\n'), from = s.line - 1, deep = (r) => /^\s*/.exec(r || '')[0].length, indent = deep(rows[from]);
            // It ends at the first line after it that is no deeper than its own: with that line when it is its
            // bracket, before it when that is the bracket of what it is in, or as in Python the next thing.
            for (let i = from + 1; i < rows.length; i++) { if (!rows[i].trim() || deep(rows[i]) > indent) continue; return deep(rows[i]) === indent && /^\s*[})\]]/.test(rows[i]) ? i - from + 1 : deep(rows[i]) === indent && /^\s*\{/.test(rows[i]) ? 1 + this._block(rows, i) - from : Math.max(1, lastFull(rows, i) - from); }
            return Math.max(1, lastFull(rows, rows.length) - from);
        });
    }
    /** The line at which a bracket that stands alone on a line is closed, for those who write it so. */
    _block(rows, i) { const indent = /^\s*/.exec(rows[i])[0].length; for (let k = i + 1; k < rows.length; k++) if (/^\s*\}/.test(rows[k]) && /^\s*/.exec(rows[k])[0].length <= indent) return k; return rows.length - 1; }

    // --- uses ----------------------------------------------------------------------------------------

    /** The links that end or begin at a thing, each `{ id, file, line, what, count }`: `line` is where it is written. */
    uses(s) { return this._joined(s, 'to', 'from'); }
    needs(s) { return this._joined(s, 'from', 'to'); }
    _joined(s, at, other) {
        const out = new Map(), add = (l, what, file, line) => { const id = l[other], key = `${id}\n${what}`, had = out.get(key); if (had) had.count += l.count || 1; else out.set(key, { id, file, line, what, count: l.count || 1 }); };
        const written = (picture, l) => { const p = this.placeOf(picture, l.from); return [l.file || (p ? p.file : ''), l.line || (p ? p.line : 1)]; };
        if (s.kind === 'file') for (const l of this.graph.links) if (l[at] === s.id) add(l, { type: 'types only', lazy: 'when needed', worker: 'as a worker', mod: 'declares it', export: 'gives it on', body: 'is written there' }[l.kind] || 'imports', l.from, l.line);
        const near = s.picture === 'calls' || s.picture === 'classes' ? this.joining(at, [fileOf(this.src, s.id)]) : null;
        const own = s.kind === 'target' ? this.building.links : s.picture === 'tables' ? this.storing.links : s.picture === 'classes' ? near.classes : [];
        for (const l of own) if (l[at] === s.id) add(l, { link: 'links', depends: 'after it', key: 'key', reads: 'reads', extends: 'extends', implements: 'implements', has: 'has' }[l.kind] || l.kind, ...written(s.picture, l));
        // A class is made by calling its constructor, and used by calling any of its methods.
        const parts = s.picture === 'classes' ? (id) => id === s.id || id.startsWith(`${s.id}/`) : (id) => id === s.id;
        if (near) for (const l of near.calls) if (parts(l[at]) && !(s.picture === 'classes' && parts(l[other]))) add(l, s.picture === 'classes' && at === 'to' ? `calls ${/\/constructor$/.test(l.to) || l.to === s.id ? 'new' : l.to.split('/').pop()}` : l.kind === 'override' ? 'may run it' : 'calls', ...written('calls', l));
        return [...out.values()].sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1));
    }

    /**
     * What a change to a file, function or class would touch, going back along who uses it: `rows`
     * [{ id, file, line, distance, via }] by distance, `files` of them, the `tests` among those, the
     * `distance` by id, and the `links` between them. Everything that is reached is not broken by it, but nothing else can be, as far as the code says.
     */
    touch(s) {
        const all = this.whole, functions = s.picture === 'calls', own = (id) => (s.picture === 'classes' || s.kind === 'folder') && id.startsWith(`${s.id}/`), links = functions ? all.calling : s.picture === 'classes' ? all.calling.concat(all.classy.links) : s.kind === 'target' ? this.building.links : s.picture === 'tables' ? this.storing.links : all.graph.links, picture = functions || s.picture === 'classes' ? 'calls' : s.picture;
        const back = new Map(), distance = new Map(), rows = [];
        for (const l of links) { if (!back.has(l.to)) back.set(l.to, []); back.get(l.to).push(l); }
        // A class is all of its methods, and what they do among themselves is not told of.
        const inside = new Set([s.id]);
        if (s.picture === 'classes' || s.kind === 'folder') for (const l of links) { if (own(l.from)) inside.add(l.from); if (own(l.to)) inside.add(l.to); }
        const first = [...inside];
        for (const id of first) distance.set(id, 0);
        for (let edge = first, d = 1; edge.length; d++) {
            const more = [];
            for (const id of edge) for (const l of back.get(id) || []) {
                if (distance.has(l.from)) continue;
                distance.set(l.from, d); more.push(l.from);
                const at = all.placeOf(picture, l.from);
                rows.push({ id: l.from, file: l.file || (at ? at.file : ''), line: l.line || (at ? at.line : 1), distance: d, via: id });
            }
            edge = more;
        }
        const files = [...new Set(rows.map((r) => r.file).filter(Boolean))];
        return { of: s, src: this.src, picture, rows, files: files.filter((f) => !isTest(f)), tests: files.filter(isTest), distance, links: links.filter((l) => distance.has(l.from) && distance.has(l.to)) };
    }

    /** The whole in numbers and lists, for a page of its own or an agent. */
    overview() {
        const g = this.graph, users = new Map(), files = this.project ? this.project.files : this.among('');
        for (const l of this.importing) users.set(l.to, (users.get(l.to) || 0) + 1);
        return {
            name: this.src.name, root: this.src.root || '', files: files.length, lines: this.lines(files), pictures: this.kinds,
            classes: this.classy.classes.length, functions: this.symbols.filter((s) => s.picture === 'calls').length, targets: this.building.targets.length, tables: this.storing.tables.length,
            circles: g.circles.length, begin: g.entries, missing: g.missing, left: this.src.leftOut(),
            largest: files.map((f) => ({ file: f, lines: this.lines([f]) })).sort((a, b) => b.lines - a.lines).slice(0, 10),
            used: [...users].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([file, by]) => ({ file, by })),
        };
    }
}

/** The line after the last one before i that has something in it. */
const lastFull = (rows, i) => { while (i > 0 && !rows[i - 1].trim()) i--; return i; };
/** Whether letters are in a name one after another. */
function letters(w, name) { let i = 0; for (const c of name) if (c === w[i]) i++; return w.length > 2 && i === w.length; }
