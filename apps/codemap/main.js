// main.js — a folder of code as pictures one walks into: a click on a box of many
// opens it, on one thing shows its code beside the picture, and back goes out again.

import { Names } from '/lib/code/names.js';
import { diagram } from '/lib/diagram/index.js';
import { isCode } from '/lib/diagram/from-code/languages.js';
import { Sources } from '/lib/diagram/from-code/sources.js';
import { Index } from '/lib/diagram/from-code/store.js';
import { boot, clear, h, ids, prefStore, segmented, tabs } from '/lib/kit/index.js';
import { agentOf } from './agent.js';
import { Atlas, KINDS } from './atlas.js';
import { breaksOf } from './breaks.js';
import { compare, comparison } from './compare.js';
import { explain } from './explain.js';
import { Git, repoOf } from './git.js';
import { History } from './history.js';
import { COLOURS, dressed, reached } from './look.js';
import { ENDINGS, saveTo } from './out.js';
import { Pane, row } from './pane.js';
import { Panels } from './panels.js';
import { compareText, written } from './report.js';
import { crumbs, inside, outside, round, Walk } from './walk.js';

const path = require('path');
const slashes = (p) => p.replace(/\\/g, '/');
/** After what is on the page now has been seen. */
const painted = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); });
/** The second click of two that came too close must not go into what the first one opened. */
const CALM = 350;

class App {
    constructor() {
        this.prefs = prefStore('codemap.v1', { recent: [], colour: 'kind', size: false, tests: false, codeWidth: 520 });
        this.el = ids('where', 'open', 'again', 'kinds', 'colour', 'size', 'tests', 'saves', 'find', 'found', 'back', 'forward', 'crumbs', 'fit', 'picture', 'welcome', 'open-first', 'recent', 'nothing', 'git', 'path');
        const act = (fn) => () => { Promise.resolve().then(fn).catch((e) => this.status.error(e)); }, ask = act(() => this.askFolder());
        this.status = boot({ menu: { file: [{ id: 'file.open', label: 'Open a folder...', accel: 'Ctrl+O' }, { id: 'file.again', label: 'Read again', accel: 'F5' }], handlers: { 'file.open': ask, 'file.again': act(() => this.again()) } } }).status;
        this.walk = new Walk(); this.reset();
        this.pane = new Pane(this.prefs, () => this.el.picture.querySelector('.diagram')?.focus());
        this.panels = new Panels(this);
        this.kinds = null;
        this.tabs = tabs('#tabs', { onChange: (name) => this.panels[name]() });
        for (const [v, c] of Object.entries(COLOURS)) this.el.colour.append(h('option', { value: v, title: c.says }, c.label));
        this.el.colour.value = this.prefs.data.colour; this.el.size.checked = this.prefs.data.size; this.el.tests.checked = this.prefs.data.tests;
        this.el.open.addEventListener('click', ask); this.el.openFirst.addEventListener('click', ask);
        this.el.again.addEventListener('click', act(() => this.again()));
        this.el.colour.addEventListener('change', () => this.look({ colour: this.el.colour.value }));
        this.el.size.addEventListener('change', () => this.look({ size: this.el.size.checked }));
        this.el.tests.addEventListener('change', () => this.look({ tests: this.el.tests.checked }));
        this.el.back.addEventListener('click', () => this.back()); this.el.forward.addEventListener('click', () => this.forward());
        this.el.fit.addEventListener('click', () => { if (this.d) this.d.fit(); });
        for (const e of ENDINGS) this.el.saves.append(h('button.small', { dataset: { save: e }, disabled: true, title: e === 'md' ? 'The picture in words, with places in the code' : `The picture as ${e.toUpperCase()}`, onclick: act(() => this.askSave(e)) }, e === 'md' ? 'Words' : e.toUpperCase()));
        this.el.find.addEventListener('input', () => this.search(this.el.find.value));
        this.el.find.addEventListener('focus', () => this.search(this.el.find.value));
        this.el.find.addEventListener('keydown', (e) => this.searchKey(e));
        window.addEventListener('mousedown', (e) => { if (!e.target.closest('#search')) this.el.found.hidden = true; });
        // Before the picture has them, whose arrows and Escape mean other things.
        window.addEventListener('keydown', (e) => this.key(e, ask, act), true);
        this.el.picture.addEventListener('keydown', (e) => { if (e.key === 'Enter' && this.chosen.length === 1) { this.enter(this.chosen[0]); e.preventDefault(); } });
        this.el.picture.addEventListener('dblclick', () => this.twice());
        this.recent();
        if (bro.app.addEventListener) bro.app.addEventListener('instance', (e) => { const [dir] = this.given(e.argv, e.cwd); if (dir) this.openFolder(dir).catch((x) => this.status.error(x)); });
    }

    /** Forgets everything of the folder that was open. */
    reset() {
        if (this.d) this.d.destroy();
        if (this.names) this.names.dispose();
        Object.assign(this, { d: null, atlas: null, git: null, history: null, refs: [], spec: null, touched: null, word: null, names: null, versions: new Map(), raw: null, hits: [], last: null, went: -1e9 });
        this._breaks = this._overview = null;
        this.walk.clear();
    }
    /** The folders a command line names; one with a question is for ask.js. */
    given(argv, cwd) { return ((argv || []).includes('--ask') ? [] : argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    // --- folders ------------------------------------------------------------------------------------

    async askFolder() { const [dir] = await showOpenFolderDialogAsync(this.dir || '') || []; if (dir) await this.openFolder(dir); }

    /** Reads a folder and shows it. What git knows comes a little later: `this.learned` is a promise of it. */
    async openFolder(dir, view = null) {
        dir = path.resolve(dir);
        const mine = this.opening = {}, begun = Date.now();
        this.status.busy(`reading ${dir}`);
        await painted();
        // A little at a time: the page goes on meanwhile. What did not change since the last time is not read again.
        const src = Sources.folder(slashes(dir));
        let last = performance.now();
        for (const { done, of } of new Index(src, bro.app.cacheDir).fill()) {
            if (performance.now() - last < 20) continue;
            this.status.busy(`reading ${dir}: ${done.toLocaleString('en')} of ${of.toLocaleString('en')} files`);
            await painted();
            if (this.opening !== mine) return null;
            last = performance.now();
        }
        const atlas = new Atlas(src, { tests: this.prefs.data.tests });
        if (!atlas.kinds.length) throw new Error(`There is no code in ${dir} that can be drawn`);
        this.reset();
        this.dir = dir; this.atlas = atlas;
        this.el.where.textContent = this.el.where.title = dir;
        this.el.welcome.hidden = true; this.el.again.disabled = false;
        for (const b of this.el.saves.children) b.disabled = false;
        clear(this.el.kinds);
        this.kinds = segmented(this.el.kinds, atlas.kinds.map((k) => [k, KINDS[k].label]), { title: (k) => KINDS[k].says, onChange: (kind) => this.go({ kind }) });
        this.prefs.set({ recent: [dir, ...this.prefs.data.recent.filter((d) => d !== dir)].slice(0, 8) });
        this.pane.empty(); this.pane.show(false);
        // What the pictures do not read, as Go and Java, is searched by its names.
        const others = atlas.among('').filter((p) => !isCode(p));
        if (others.length) { this.names = new Names({ read: (f) => atlas.src.text(f) }); this.names.setFiles(others); }
        if (view && view.kind !== 'compare' && !this.go(view)) this.walk.clear();
        if (!this.walk.step) this.go({ kind: atlas.kinds[0] });
        this.status.set(`${this.status.text}, read in ${((Date.now() - begun) / 1000).toFixed(1)} s`);
        this.learned = this.learn(dir);
        return atlas;
    }
    /** The folder's commits and branches. */
    async learn(dir) {
        this.el.git.textContent = '';
        if (!repoOf(dir)) return null;
        const git = new Git(dir);
        let commits, refs;
        try { commits = await git.log(); refs = await git.refs(); } catch (e) { if (this.dir === dir) this.el.git.textContent = `git: ${e.message}`; return null; }
        // Another folder was opened while git was at work.
        if (this.dir !== dir) return null;
        this.git = git; this.refs = refs;
        this.history = commits.length ? new History(commits) : null;
        this.el.git.textContent = `${commits.length.toLocaleString('en')} commits`;
        if (this.prefs.data.colour !== 'kind') this.draw({ keep: true });
        this.panels[this.tabs.current]();
        return this.history;
    }
    async again() { if (!this.dir) return; const { view } = this, { chosen } = this; await this.openFolder(this.dir, view); if (chosen.length && this.d) this.select(chosen); }

    recent() { clear(this.el.recent).append(...this.prefs.data.recent.map((dir) => row(path.basename(dir), { sub: dir, onclick: () => this.openFolder(dir).catch((e) => { this.prefs.set({ recent: this.prefs.data.recent.filter((d) => d !== dir) }); this.recent(); this.status.error(e); }) }))); }

    // --- the picture ----------------------------------------------------------------------------------

    get view() { return this.walk.view; }
    /** The kind of things in the picture: those of a comparison and of a change's reach are of another picture. */
    get kind() { const v = this.view; return v.kind === 'touch' ? (this.touched ? this.touched.picture : v.picture) : v.kind === 'compare' ? 'modules' : v.kind; }
    /** What knows the things in the picture: what a change reaches has tests in it. */
    get book() { return this.view && this.view.kind === 'touch' ? this.atlas.whole : this.atlas; }
    get chosen() { return this.d ? [...this.d.chosen] : []; }
    get comparison() { const v = this.view; return (v && v.kind === 'compare' && this.versions.get(v.with)) || [...this.versions.values()].pop() || null; }
    get breaks() { return this._breaks ||= breaksOf(this.atlas); }
    get overview() { return this._overview ||= this.atlas.overview(); }
    /** A short name for a thing: a method with its class, a file by its last name. */
    short(id) { const s = this.atlas.symbol('calls', id) || this.atlas.symbol(this.kind, id); return s ? (s.of ? `${s.of}.${s.name}` : s.name) : id.replace(/\/\*?$/, '').split('/').pop(); }
    seen(id) { return !!this.spec && this.spec.nodes.some((n) => n.id === id); }

    /** The spec of a view in a theme, coloured and sized. */
    specOf(view, theme = 'dark') {
        const { colour, size } = this.prefs.data, { atlas } = this;
        if (view.kind === 'touch') {
            const s = atlas.whole.symbol(view.picture, view.of);
            if (!s) throw new Error(`Nothing here is called "${view.of}"`);
            const t = this.touched && this.touched.of === s ? this.touched : atlas.touch(s);
            this.touched = t;
            return dressed(reached(t, { ...view, theme }), { atlas: atlas.whole, view: { ...view, kind: t.picture }, size, theme });
        }
        if (view.kind === 'compare') {
            const c = this.versions.get(view.with);
            if (!c) throw new Error('This version has to be compared again');
            return dressed(comparison(c, view), { atlas: c.after, view: { ...view, kind: 'modules' }, size, theme });
        }
        // The same picture in other colours need not be read again.
        if (!this.raw || this.raw.view !== view || this.raw.tests !== atlas.tests) this.raw = { view, tests: atlas.tests, spec: atlas.spec(view) };
        const { spec } = this.raw, chosen = this.chosen.map((id) => spec.nodes.find((n) => n.id === id)).filter(Boolean).flatMap((n) => atlas.filesOf(view.kind, n, spec.facts));
        return dressed(spec, { atlas, view, colour, size, history: this.history, chosen, theme });
    }

    /** Goes to a view and draws it. False when it cannot be drawn: one is then where one was, and the status line says why. */
    go(view) {
        if (!this.atlas || !view) return false;
        const { walk } = this, steps = walk.steps.slice(), { at, step } = walk;
        if (step) step.chosen = this.chosen;
        if (!walk.go(view)) return !!this.spec;
        this.word = null;
        if (this.draw()) return true;
        if (at < 0) return false;
        const said = this.status.text;
        walk.steps = steps; walk.at = at;
        this.draw(); this.select(step.chosen);
        this.status.warn(said);
        return false;
    }
    back() { this.turn('back'); }
    forward() { this.turn('forward'); }
    turn(way) {
        const { step } = this.walk;
        if (step) step.chosen = this.chosen;
        if (!this.walk[way]()) return;
        this.word = null;
        this.draw();
        this.select(this.walk.step.chosen);
    }

    /** Draws the view one is at; `keep` stays where it was looked at, for other colours. False when there is nothing to draw. */
    draw({ keep = false } = {}) {
        const { view } = this, begun = Date.now(), { el } = this;
        let spec;
        try { spec = this.specOf(view); } catch (e) {
            const said = e.message.replace(/^(?:diagram|codemap): /, '');
            if (this.d) this.d.destroy();
            this.d = null; this.spec = null;
            el.nothing.hidden = false; el.nothing.textContent = said; this.status.warn(said);
            this.places(); this.panels[this.tabs.current]();
            return false;
        }
        el.nothing.hidden = true;
        this.spec = spec;
        if (keep && this.d) this.d.set(spec);
        else {
            if (this.d) this.d.destroy();
            const d = this.d = diagram(spec, { theme: 'dark', animate: 200, largest: 2 });
            d.on('click', (hit) => this.clicked(hit));
            d.on('select', () => this.selected());
            d.mount(el.picture);
            this.went = performance.now();
        }
        this.places();
        this.panels[this.tabs.current]();
        this.status.ok(`${spec.nodes.length} boxes${spec.facts && spec.facts.total > spec.nodes.length ? ` of ${spec.facts.total.toLocaleString('en')} things` : ''}, ${spec.edges.length} lines, drawn in ${Date.now() - begun} ms`);
        return true;
    }
    places() {
        const { el, view, walk } = this, list = crumbs(view, this.atlas.src.name);
        if (this.kinds) this.kinds.value = view.kind === 'touch' || view.kind === 'compare' ? '' : view.kind;
        el.back.disabled = walk.at < 1; el.forward.disabled = walk.at + 1 >= walk.steps.length;
        clear(el.crumbs).append(...list.flatMap((c, i) => [i ? h('i', null, '/') : null, h('button', { onclick: () => this.go(view.kind === 'compare' ? { ...c.view, with: view.with } : c.view) }, i || view.kind !== 'compare' ? c.label : this.spec ? this.spec.title : c.label)]).filter(Boolean));
    }

    /** Another colour, size or taking in of tests. */
    look(change) {
        this.prefs.set(change);
        const { colour, size, tests } = this.prefs.data;
        this.el.colour.value = colour; this.el.size.checked = size; this.el.tests.checked = tests;
        if (!this.atlas) return;
        const chosen = this.chosen;
        if ('tests' in change && tests !== this.atlas.tests) { this.atlas = this.atlas.with(tests); this._breaks = this._overview = this.touched = null; this.draw(); } else this.draw({ keep: true });
        this.select(chosen);
        if ('colour' in change && !this.history && colour !== 'kind') this.status.warn('There is no git history of this folder');
    }

    // --- choosing -----------------------------------------------------------------------------------------

    select(ids2) { if (this.d) this.d.select(ids2.filter((id) => this.seen(id))); }
    selected() {
        this.word = null;
        if (this.prefs.data.colour === 'together' && this.history && this.view.kind !== 'touch' && this.view.kind !== 'compare') this.draw({ keep: true });
        else if (this.tabs.current === 'here') this.panels.here();
    }
    clicked(hit) {
        if (!hit || performance.now() - this.went < CALM || this.chosen.length > 1) return;
        if (hit.kind === 'group') { if (hit.title && this.kind !== 'states') this.go(inside(this.view, { id: hit.id })); return; }
        if (hit.kind === 'edge') { if (this.tabs.current !== 'here') this.tabs.select('here'); return; }
        const node = this.spec.nodes.find((n) => n.id === hit.id), into = node && inside(this.view, node);
        if (into) this.go(into); else if (node) {
            const { shown } = this.pane;
            if (this.tabs.current === 'circles') this.tabs.select('here');
            this.showCode(node);
            this.last = { id: node.id, at: performance.now() };
            // The code took room from the picture: what is under the pointer now is another thing.
            if (this.pane.shown !== shown) this.went = this.last.at;
        }
    }
    /** A double click is on what its first click was on, wherever that is by the second. */
    twice() { const { last } = this; this.last = null; if (last && this.spec && performance.now() - last.at < 700) this.enter(last.id); }
    /** The view of the files a target is built from, or null when none of them is code of here. */
    filesView(id) {
        const { project } = this.atlas, known = new Set(project ? project.files : []), among = this.atlas.filesOf('targets', { id }).filter((f) => known.has(f));
        return among.length ? { kind: 'modules', among, label: `the files of ${id.split('/').pop()}` } : null;
    }
    /** Into a box of many, or a target; round one thing. */
    enter(id) {
        const node = this.spec.nodes.find((n) => n.id === id);
        if (!node) return;
        const s = this.atlas.symbol(this.kind, id), into = inside(this.view, node) || (s && s.kind === 'target' ? this.filesView(id) : null);
        if (into) this.go(into); else if (s && this.go(round({ kind: s.picture }, s.id))) this.select([s.id]);
    }
    /** The code of a node beside the picture; in a comparison what differs in it. */
    showCode(node) {
        if (this.view.kind === 'compare') { this.differs(node.id); return; }
        const at = this.book.placeOf(this.kind, node.id, this.spec.facts);
        if (at) this.code(at.file, at.line);
    }
    code(file, line = 1, atlas = this.atlas) { if (file && atlas.src.has(file)) this.pane.open(file, atlas.src.text(file), line, atlas === this.atlas ? '' : atlas.src.name); }
    /** What differs in a file between the versions compared. */
    differs(file) {
        const c = this.comparison, moved = c.files.moved.find((m) => m.to === file), was = moved ? moved.from : file, a = c.before.src.has(was), b = c.after.src.has(file);
        if (a && b) this.pane.compare(file, c.before.src.text(was), c.after.src.text(file), moved ? `was ${was}` : c.files.changed.includes(file) ? 'changed' : 'the same');
        else if (a) this.code(was, 1, c.before); else this.code(file, 1, c.after);
    }
    /** Chooses some of what is seen, and brings it into sight. */
    point(...list) { const some = list.filter((id) => this.seen(id)); if (some.length && this.d) { this.d.select(some); this.d.fit(some); } }

    /** One thing with what it uses and what uses it, chosen, its code beside it. */
    showId(kind, id) {
        const s = this.atlas.symbol(kind, id);
        if (!s) { this.status.warn(`${id} is in no picture`); return; }
        this.show(s);
    }
    show(s, { depth = 1, way = 'both' } = {}) {
        this.go({ kind: s.picture, focus: s.id, depth, way });
        this.select([s.id]);
        this.tabs.select('here');
        this.code(s.file, s.line);
    }
    /** A name that is known by its letters only: its code, and all places that have it. */
    async showWord(def) {
        this.code(def.file, def.line);
        const { places } = await this.names.uses(def.name, { limit: 400 });
        this.select([]);
        this.word = { ...def, places };
        this.tabs.select('here');
        return this.word;
    }

    /** A folder or file as a page of words at the left, each place in it leading to the code. */
    explain(what) {
        const page = explain(this.atlas, what, this.history);
        this.select([]);
        this.word = { page };
        this.tabs.select('here'); this.panels.here();
        return page;
    }

    // --- finding -------------------------------------------------------------------------------------------

    /** What fits a few letters: `{ symbol }` for what the pictures know, `{ word }` for other names. */
    finds(query, limit = 24) {
        if (!this.atlas || !query.trim()) return [];
        const known = this.atlas.find(query, { limit }).map((symbol) => ({ symbol })), more = this.names && known.length < limit ? this.names.find(query.trim(), { limit: limit - known.length }).map((word) => ({ word })) : [];
        return [...known, ...more];
    }
    search(query) {
        const { found } = this.el;
        this.hits = this.finds(query); this.at = 0;
        found.hidden = !query.trim() || !this.atlas;
        clear(found).append(...(this.hits.length ? this.hits.map((t, i) => { const s = t.symbol || t.word, of = s.of || s.within; return row(of ? `${of}.${s.name}` : s.name, { sub: `${s.file}:${s.line}`, side: s.kind, tone: i ? '' : 'on', onclick: () => this.take(i) }); }) : [h('div.facts', null, this.names && !this.names.ready ? 'Nothing yet: names are still being read' : 'Nothing')]));
    }
    take(i) {
        const t = this.hits[i];
        if (!t) return;
        this.el.found.hidden = true;
        this.el.find.blur();
        if (t.symbol) this.show(t.symbol); else this.showWord(t.word).catch((e) => this.status.error(e));
    }
    searchKey(e) {
        const { found, find } = this.el, step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (step && this.hits.length) {
            this.at = (this.at + step + this.hits.length) % this.hits.length;
            [...found.children].forEach((b, i) => b.classList.toggle('on', i === this.at));
            found.children[this.at].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') this.take(this.at); else if (e.key === 'Escape') { found.hidden = true; find.blur(); } else return;
        e.preventDefault(); e.stopPropagation();
    }

    key(e, ask, act) {
        if (e.defaultPrevented) return;
        const mod = e.ctrlKey || e.metaKey, at = e.target.closest ? e.target : document.body, code = !!at.closest('#editor'), typing = code || /^(?:INPUT|TEXTAREA|SELECT)$/.test(at.tagName);
        if (mod && e.key.toLowerCase() === 'o') ask();
        else if (mod && e.key.toLowerCase() === 'f' && !code) { this.el.find.focus(); this.el.find.select(); } else if (e.key === 'F5') act(() => this.again())();
        else if (e.altKey && e.key === 'ArrowLeft') this.back(); else if (e.altKey && e.key === 'ArrowRight') this.forward();
        else if (e.key === 'Backspace' && !typing && this.atlas) { const v = outside(this.view); if (v) this.go(v); } else if (e.key === 'Escape' && !typing && !this.chosen.length && this.pane.shown) this.pane.show(false);
        else return;
        e.preventDefault(); e.stopPropagation();
    }

    // --- versions ----------------------------------------------------------------------------------------------

    /** Compares the folder as it is with a version git has, or with another folder. */
    async compareWith(what, { folder = false } = {}) {
        if (!this.atlas) throw new Error('No folder is open');
        const { atlas, dir } = this;
        this.status.busy(`reading ${what}`);
        await painted();
        if (!folder && !this.git) { await this.learned; if (!this.git) throw new Error('This folder is in no git repository'); }
        const src = folder ? Sources.folder(slashes(path.resolve(what))) : await this.git.sourcesAt(what);
        if (this.dir !== dir) throw new Error('Another folder was opened meanwhile');
        const c = { ...compare(new Atlas(src, { tests: atlas.tests }), atlas), with: what };
        this.versions.delete(what); this.versions.set(what, c);
        // One that is seen already is drawn again: the version may be another one now.
        if (this.view.kind === 'compare' && this.view.with === what) this.draw(); else this.go({ kind: 'compare', with: what });
        this.tabs.select('versions');
        return c;
    }
    askCompare() { showOpenFolderDialogAsync(this.dir || '').then((l) => { const [dir] = l || []; return dir ? this.compareWith(dir, { folder: true }) : null; }).catch((e) => this.status.error(e)); }

    // --- out --------------------------------------------------------------------------------------------------------

    /** The picture in words. */
    words() {
        if (!this.spec) throw new Error('There is no picture');
        const c = this.view.kind === 'compare' ? this.comparison : null, text = written(c ? c.after : this.book, { ...this.view, ...(this.view.kind === 'touch' ? { picture: this.kind } : {}) }, this.spec, { history: this.history, circles: this.view.kind === 'modules' && !this.view.focus ? this.breaks.slice(0, 20) : null });
        return c ? `${text}\n${compareText(c)}` : text;
    }
    /** Saves the picture by the file's ending, on white unless `theme` says 'dark'. */
    save(file, { theme = 'light', scale = 2 } = {}) {
        if (!this.d) throw new Error('There is no picture to save');
        const d = theme === 'dark' ? this.d : diagram(this.specOf(this.view, theme), { theme });
        return saveTo(path.resolve(file), d, { title: this.spec.title, scale, words: () => this.words() });
    }
    async askSave(kind) {
        const name = `${this.atlas.src.name || 'code'}-${this.view.kind}.${kind}`, [file] = [].concat(await showSaveFileDialogAsync(`${kind === 'md' ? 'Markdown' : kind.toUpperCase()}|${kind}`, name) || []);
        if (file) this.status.ok(`saved ${this.save(/\.\w+$/.test(file) ? file : `${file}.${kind}`)}`);
    }
}

export const app = new App();
globalThis.codemap = agentOf(app);
const [first] = app.given(bro.app.argv, bro.app.cwd);
if (first) app.openFolder(first).catch((e) => app.status.error(e));
