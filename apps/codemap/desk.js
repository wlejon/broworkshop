// desk.js — the work behind the page: it reads a folder, asks git, works out each picture, lays it out, and
// says what is told beside it. The page has it in a Worker (desk-worker.js, remote.js), so that
// nothing here holds the page up, however long it takes.
//
// What goes in and what comes out is plain data. A picture that was given is known by its number, so that
// what the page asks of one is answered of that one, though another may be on its way.

import { diagram } from '/lib/diagram/index.js';
import { isCode } from '/lib/diagram/from-code/languages.js';
import { Sources } from '/lib/diagram/from-code/sources.js';
import { Index } from '/lib/diagram/from-code/store.js';
import { answer } from './asks.js';
import { Atlas, KINDS } from './atlas.js';
import { breaksOf } from './breaks.js';
import { compare, comparison } from './compare.js';
import { explain, explainText } from './explain.js';
import { Git, repoOf } from './git.js';
import { History } from './history.js';
import { impactText } from './impact.js';
import { impactMap } from './impact-map.js';
import { Impacts } from './impacts.js';
import { dressed, reached } from './look.js';
import { circlesText, compareText, overviewText, touchText, written } from './report.js';
import { inside, round } from './walk.js';

/** More rows than this are counted and not listed. */
const MOST = 40;
/** So many pictures can still be asked about, and so many commits can be chosen from. */
const KEPT = 6, RECENT = 200;

const some = (list, make = (x) => x, most = MOST) => ({ of: list.length, rows: list.slice(0, most).map(make) });
const slashes = (p) => p.replace(/\\/g, '/');
const nameOf = (s) => (s.of ? `${s.of}.${s.name}` : s.name);
const place = (l) => ({ id: l.id, at: `${l.file}:${l.line}`, ...(l.what ? { what: l.what } : {}), ...(l.count > 1 ? { count: l.count } : {}) });

export class Desk {
    /** `said({ done, of })` is told how far the reading of a folder is. */
    constructor(said = () => {}) { this.said = said; this.dir = ''; this.atlas = this.git = this.history = this.raw = this.touched = null; this.books = new Map(); this.pictures = new Map(); this.versions = new Map(); this.impacts = null; this.touchedBy = new Map(); this.next = 1; }

    // --- the folder ------------------------------------------------------------------------------------

    /** Reads a folder. What was read is kept in `cacheDir` for the next time. */
    async open(dir, { tests = false, cacheDir = '' } = {}) {
        const src = Sources.folder(slashes(dir));
        let last = 0;
        for await (const { done, of } of new Index(src, cacheDir).read()) if (Date.now() - last > 80) { last = Date.now(); this.said({ done, of }); }
        const atlas = new Atlas(src, { tests });
        if (!atlas.kinds.length) throw new Error(`There is no code in ${dir} that can be drawn`);
        this.dir = dir; this.cacheDir = cacheDir; this.atlas = atlas; this.books.set(tests, atlas);
        // What the pictures do not read, as Go and Java, the page searches by its names.
        return { name: src.name, root: src.root || '', kinds: atlas.kinds.map((kind) => ({ kind, label: KINDS[kind].label, says: KINDS[kind].says })), others: atlas.among('').filter((p) => !isCode(p)) };
    }
    /** The folder's commits and branches, or null where there is no repository. */
    async learn() {
        if (!repoOf(this.dir)) return null;
        const git = new Git(this.dir), commits = await git.log({ keep: this.cacheDir }), refs = await git.refs();
        this.git = git;
        this.history = commits.length ? new History(commits) : null;
        return { refs, commits: commits.length, recent: commits.slice(0, RECENT).map(({ hash, time, subject }) => ({ hash, time, subject })) };
    }
    /** Writes what was worked out for the next time. */
    keep() { const own = !!this.atlas && this.atlas.save(); return (!!this.impacts && this.impacts.save()) || own; }

    // --- pictures ----------------------------------------------------------------------------------------

    /** Tests taken in or left out from here on. */
    _with(tests) { if (tests !== this.atlas.tests) { if (!this.books.has(tests)) this.books.set(tests, this.atlas.with(tests)); this.atlas = this.books.get(tests); } return this.atlas; }

    /** A picture as this desk remembers it: the spec, the kind of the things in it, and the atlas that knows them. */
    _picture(view, { colour = 'kind', size = false }, chosen, theme) {
        const { atlas, history } = this;
        if (view.kind === 'touch') {
            const s = atlas.whole.symbol(view.picture, view.of);
            if (!s) throw new Error(`Nothing here is called "${view.of}"`);
            // What a change reaches has tests in it.
            const t = this.touched && this.touched.of === s ? this.touched : atlas.whole.touch(s);
            this.touched = t;
            return { view, kind: t.picture, book: atlas.whole, touched: t, spec: dressed(reached(t, { ...view, theme }), { atlas: atlas.whole, view: { ...view, kind: t.picture }, size, theme }) };
        }
        if (view.kind === 'compare') {
            const c = this.versions.get(view.with);
            if (!c) throw new Error('This version has to be compared again');
            return { view, kind: 'modules', book: atlas, versions: c, spec: dressed(comparison(c, view), { atlas: c.after, view: { ...view, kind: 'modules' }, size, theme }) };
        }
        if (view.kind === 'impact') {
            const i = this.touchedBy.get(view.of);
            if (!i) throw new Error('What this change touches has to be worked out again');
            // Its functions are known to the picture of calls, with the tests.
            return { view, kind: 'calls', book: atlas.whole, impact: i, ...impactMap(i, { theme, move: this._mover() }) };
        }
        // The same picture in other colours need not be read again.
        const key = `${atlas.tests} ${JSON.stringify(view)}`;
        if (!this.raw || this.raw.key !== key) this.raw = { key, spec: atlas.spec(view) };
        const { spec } = this.raw, files = colour === 'together' ? chosen.map((id) => spec.nodes.find((n) => n.id === id)).filter(Boolean).flatMap((n) => atlas.filesOf(view.kind, n, spec.facts)) : [];
        return { view, kind: view.kind, book: atlas, spec: dressed(spec, { atlas, view, colour, size, history, chosen: files, theme }) };
    }
    /** A picture's diagram. All links and all things are in the facts of its spec too: the page needs none of them. */
    _drawn({ spec: { facts = {}, ...spec } }, options) { return diagram({ fold: 0.6, ...spec, facts: { total: facts.total, name: facts.name, file: facts.file, found: facts.found } }, options); }
    /**
     * The picture of a view: `{ at, view, kind, laid, places }`, `at` its number, `laid` its diagram laid out, `places` where the code
     * of a node is. `look` is { colour, size, tests }, `chosen` the nodes that a colour is about, `near` how the diagram stands that
     * it takes the place of, where things are to stay about where they are.
     */
    picture(view, look, { chosen = [], near = null } = {}) {
        this._with(!!look.tests);
        const p = this._picture(view, look, chosen, 'dark'), laid = this._drawn(p, { theme: 'dark', near }).laid(), places = {};
        for (const n of p.spec.nodes) { const at = p.places ? p.places[n.id] : p.book.placeOf(p.kind, n.id, p.spec.facts || {}); if (at) places[n.id] = at; }
        const at = this.next++;
        this.pictures.set(at, p);
        for (const k of this.pictures.keys()) if (this.pictures.size > KEPT) this.pictures.delete(k);
        return { at, view, kind: p.kind, laid, places };
    }
    /** A picture as a file: `{ data }`, the text of an SVG or the bytes of a PNG, with its `width` and `height`. Of the view on white, or of a diagram that is `laid` out already as it is. */
    file(kind, { view = null, look = {}, chosen = [], laid = null, scale = 2 } = {}) {
        if (!laid) this._with(!!look.tests);
        const d = laid ? diagram(laid) : this._drawn(this._picture(view, look, chosen, 'light'), { theme: 'light' });
        return { data: kind === 'png' ? d.png({ scale }) : d.svg(), width: d.width, height: d.height };
    }
    /** What is wrong with a diagram that is laid out, a line for each fault. */
    faults(laid) { return diagram(laid).check().text; }
    _at(at) { const p = this.pictures.get(at); if (!p) throw new Error('This picture is no longer known; go to it again'); return p; }
    /** A short name for a thing: a method with its class, a file by its last name. */
    _short(p, id) { const s = p.book.symbol('calls', id) || p.book.symbol(p.kind, id); return s ? nameOf(s) : id.replace(/\/\*?$/, '').split('/').pop(); }

    /** The picture in words. */
    words(at) {
        const p = this._at(at), c = p.versions, { view } = p;
        if (p.impact) return impactText(p.impact);
        const text = written(c ? c.after : p.book, { ...view, ...(view.kind === 'touch' ? { picture: p.kind } : {}) }, p.spec, { history: this.history, circles: view.kind === 'modules' && !view.focus ? this.breaks.slice(0, 20) : null });
        return c ? `${text}\n${compareText(c)}` : text;
    }

    // --- beside a picture ------------------------------------------------------------------------------------

    /** What is told of a picture: of a `node` by its id, of an `edge` { from, to, label }, else of the whole. */
    beside(at, { node = '', edge = null } = {}) {
        const p = this._at(at), n = node && p.spec.nodes.find((q) => q.id === node);
        if (n) return { node: this._node(p, n) };
        return edge ? { edge: this._edge(p, edge) } : { whole: this._whole(p) };
    }
    _joined(p, l) { return { id: l.id, name: this._short(p, l.id), what: l.what || '', file: l.file, line: l.line, count: l.count || 1 }; }
    _whole(p) {
        const { view, touched: t, impact: i } = p, out = {};
        if (i) {
            const move = this._mover(), at = (s) => { const m = /^(.*):(\d+)$/.exec(s); return { file: move(m ? m[1] : s), line: m ? Number(m[2]) : 1 }; }, tests = i.tests.filter((q) => q.sure !== 'maybe');
            out.impact = {
                says: i.says, gates: i.gates, run: i.run, others: i.tests.length - tests.length, tests: some(tests, (q) => ({ ...q, file: move(q.file) })), unsure: some(tests.length ? [] : i.tests, (q) => ({ ...q, file: move(q.file) })),
                uncovered: some(i.uncovered, (c) => ({ name: c.name, ...at(c.at) })), near: some(i.reached, (r) => ({ id: r.id, distance: r.distance, sure: r.sure, ...at(r.at) })),
                repos: i.repos.map((r) => ({ ...r, rows: r.rows.slice(0, 8).map((q) => ({ id: q.id, ...at(q.at) })) })), docs: some(i.docs, (d) => ({ ...d, ...at(d.path) })),
            };
        } else if (t) {
            const near = t.rows.filter((r) => r.distance === 1), far = t.rows.filter((r) => r.distance > 1);
            out.touched = { picture: t.picture, tests: some(t.tests), near: some(near, (r) => this._joined(p, { ...r, what: '' })), far: some(far, (r) => ({ ...this._joined(p, r), by: this._short(p, r.via), distance: r.distance })) };
        } else if (view.kind !== 'states' && view.kind !== 'compare' && !view.within && !view.focus && !view.among) { const o = p.book.keep('overview', () => p.book.overview()); out.overview = { ...o, missing: some(o.missing), begin: [] }; }
        return out;
    }
    _node(p, n) {
        const { book: atlas, kind, view, spec } = p, { history } = this;
        // A test, a document or another repository is told of by where it is.
        if (p.places && !atlas.symbol(kind, n.id)) return { title: n.label.replace(/^\d+\. /, ''), place: p.places[n.id] || null, what: n.detail || '', lines: 0, files: 0, git: null, thing: null, folder: '' };
        const s = atlas.symbol(kind, n.id.replace(/\/$/, '')), files = atlas.filesOf(kind, n, spec.facts);
        const own = !!s && s.kind !== 'file' && (s.picture === 'calls' || s.picture === 'classes'), git = history ? history.of(files) : null, here = view.kind !== 'compare';
        const out = { title: s ? nameOf(s) : n.label, place: atlas.placeOf(kind, n.id, spec.facts), what: s ? s.kind : n.detail, lines: own ? atlas.span(s) : atlas.lines(files), files: files.length, git: git && git.last !== null ? { ...git, now: history.now, own } : null, thing: null, folder: '' };
        if (!s) { if (n.id.endsWith('/') && here && atlas.folder(n.id)) out.folder = n.id.slice(0, -1); return out; }
        return {
            ...out, thing: { id: s.id, picture: s.picture, kind: s.kind, file: s.picture !== 'modules' && s.file !== s.id && atlas.symbol('modules', s.file) ? s.file : '', built: s.kind === 'target' ? this._built(atlas, s.id) : null, explained: s.kind === 'file' && here },
            uses: some(atlas.uses(s), (l) => this._joined(p, l)), needs: some(atlas.needs(s), (l) => this._joined(p, l)),
            holds: some(here && s.kind === 'file' ? atlas.symbolsOf(s.id).filter((q) => q.kind !== 'file' && !q.of) : [], ({ name, kind: k, file, line }) => ({ name, kind: k, file, line })),
            together: history ? history.together(files).slice(0, 12).map((t) => ({ path: t.path, both: t.both, of: t.of, here: atlas.src.has(t.path) })) : [],
        };
    }
    _edge(p, e) {
        const at = (id) => p.spec.nodes.find((n) => n.id === id), a = at(e.from), b = at(e.to), links = a && b ? p.book.between(p.kind, a, b) : [];
        return { title: `${a ? a.label : e.from} -> ${b ? b.label : e.to}`, label: e.label || '', kind: p.kind, links: some(links, (l) => ({ from: this._short(p, l.from), to: this._short(p, l.to), file: l.file, line: l.line })) };
    }

    // --- things ---------------------------------------------------------------------------------------------------

    symbol(kind, id) { return this.atlas.symbol(kind, id); }
    one(name) { return this.atlas.one(name); }
    find(query, options) { return this.atlas.find(query, options); }
    /** The view of the files a target is built from, or null when none of them is code of here. */
    _built(atlas, id) {
        const among = atlas.filesOf('targets', { id }).filter((f) => atlas.own.has(f));
        return among.length ? { kind: 'modules', among, label: `the files of ${id.split('/').pop()}` } : null;
    }
    /** Where a node leads: `{ view, chosen }`, into a box of many or a target, round one thing; null for one that is none. */
    way(at, id) {
        const p = this._at(at), n = p.spec.nodes.find((q) => q.id === id), s = n && p.book.symbol(p.kind, id), into = n && (inside(p.view, n) || (s && s.kind === 'target' ? this._built(p.book, id) : null));
        return into ? { view: into, chosen: [] } : s ? { view: round({ kind: s.picture }, s.id), chosen: [s.id] } : null;
    }
    /** A view as an agent gives it: without a kind the first there is, `focus` by its name alone. */
    view(given = {}) {
        const { atlas } = this, v = { kind: atlas.kinds[0], ...given };
        if (v.focus && !atlas.symbol(v.kind, v.focus)) { const s = atlas.symbols.find((q) => q.picture === v.kind && (q.name === v.focus || `${q.of}.${q.name}` === v.focus || q.id.endsWith(`/${v.focus}`))); if (s) v.focus = s.id; }
        return v;
    }
    /** What uses a thing and what it uses, with places. */
    uses(name) { const s = this.atlas.one(name); return { thing: s, by: this.atlas.uses(s).map(place), of: this.atlas.needs(s).map(place) }; }

    // --- the folder in words ----------------------------------------------------------------------------------------

    get breaks() { const { atlas } = this; return atlas.keep('breaks', () => breaksOf(atlas)); }
    circles() { return { code: this.atlas.code, ...some(this.breaks) }; }
    /** The words of what an agent asks for: overview, circles. */
    told(what) { return what === 'circles' ? `${circlesText(this.breaks).join('\n')}\n` : overviewText(this.atlas.keep('overview', () => this.atlas.overview())); }
    /** What the change reaches that a picture shows, in words. */
    reach(at) { const { touched: t } = this._at(at); return touchText(t, this.history ? this.history.together([t.of.file]).slice(0, 12) : []); }
    /** A folder or file as data for the page and as text. */
    explain(what) {
        const { atlas } = this, e = explain(atlas, what, this.history), into = (folder) => (atlas.src.has(folder) ? round({ kind: 'modules' }, folder) : { kind: 'modules', within: folder });
        return { page: { ...e, parts: e.parts.map((p) => ({ ...p, view: into(p.folder) })), leans: e.leans.map((l) => ({ ...l, view: into(l.folder) })) }, text: explainText(e) };
    }
    answer(question, json = false) { const { text, ...data } = answer(this.atlas, question, this.history); return json ? data : text; }
    /** The commits that changed a file or folder, and what is changed with it. */
    changes(name) {
        const { atlas, history } = this;
        if (!history) throw new Error('There is no git history of this folder');
        const files = atlas.src.has(name) ? [name] : atlas.among(name.replace(/\/+$/, ''));
        if (!files.length) throw new Error(`There is no file or folder "${name}"`);
        return { commits: history.commitsOf(files).slice(0, 30).map((c) => ({ commit: c.hash.slice(0, 10), when: new Date(c.time).toISOString().slice(0, 10), by: c.author, subject: c.subject })), together: history.together(files).map(({ path, both, of }) => ({ path, both, of })) };
    }

    /**
     * What a change touches in this repository and in those that build against it: `{ of, text, data }`. The change is as impacts.js has it.
     * Each time the code is looked at anew, for lines of a change are those of the files as they are. `options` are those of Impacts.
     */
    async impact(what = '', options = {}) {
        // What was worked out is there for the next reading.
        if (this.impacts) this.impacts.save();
        const i = await new Impacts(this.dir, { cacheDir: this.cacheDir, said: this.said, ...options }).open(), got = await i.of(what);
        this.impacts = i;
        this.touchedBy.delete(what); this.touchedBy.set(what, got);
        return { of: what, text: impactText(got), data: got };
    }
    /** From a path of the repository to one from the folder that is open, which may be a part of it. */
    _mover() {
        const deep = slashes(require('path').relative(this.impacts.top, this.dir)).split('/').filter(Boolean), pre = deep.length ? `${deep.join('/')}/` : '';
        return (p) => (!pre ? p : p.startsWith(pre) ? p.slice(pre.length) : `${'../'.repeat(deep.length)}${p}`);
    }

    // --- versions ----------------------------------------------------------------------------------------------------

    /** Compares the folder as it is with a version git has, or with another folder: `{ page, text }`. */
    async compare(what, { folder = false } = {}) {
        if (!folder && !this.git) throw new Error('This folder is in no git repository');
        const { atlas } = this, src = folder ? Sources.folder(slashes(what)) : await this.git.sourcesAt(what), c = compare(new Atlas(src, { tests: atlas.tests }), atlas);
        this.versions.delete(what); this.versions.set(what, c);
        const thing = (s) => ({ name: nameOf(s), file: s.file, line: s.line }), { files, circles, names } = c;
        return {
            page: { with: what, files: { added: some(files.added), gone: some(files.gone), changed: some(files.changed), moved: some(files.moved) }, circles: some(circles.made), names: { added: some(names.added, thing), gone: some(names.gone, thing), moved: some(names.moved, (m) => ({ from: thing(m.from), to: thing(m.to) })) } },
            text: compareText(c),
        };
    }
    _version(what) { const c = this.versions.get(what); if (!c) throw new Error('This version has to be compared again'); return c; }
    /** The text of a file in a version that was compared: `{ text, note }`, null when it is not there. */
    before(what, file) { const { src } = this._version(what).before; return src.has(file) ? { text: src.text(file), note: src.name } : null; }
    /** What differs in a file: both texts, or the one there is. */
    differs(what, file) {
        const c = this._version(what), moved = c.files.moved.find((m) => m.to === file), was = moved ? moved.from : file, a = c.before.src.has(was), b = c.after.src.has(file);
        if (a && b) return { file, original: c.before.src.text(was), modified: c.after.src.text(file), note: moved ? `was ${was}` : c.files.changed.includes(file) ? 'changed' : 'the same' };
        const { src } = a ? c.before : c.after, one = a ? was : file;
        return a || b ? { file: one, text: src.text(one), note: a ? src.name : '' } : null;
    }
}
