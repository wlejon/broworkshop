// main.js — a folder of code as pictures one walks into: a click on a box of many
// opens it, on one thing shows its code beside the picture, and back goes out again.
//
// Nothing is worked out or laid out here: desk.js does that in a Worker, and the page asks it. What one
// sees stays until the next picture is there, and of several that were asked for only the newest comes.

import { Names } from '/lib/code/names.js';
import { diagram } from '/lib/diagram/index.js';
import { LARGEST } from '/lib/diagram/from-code/sources.js';
import { menu } from '/lib/kit/float.js';
import { boot, clear, h, ids, prefStore, segmented, tabs } from '/lib/kit/index.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { agentOf } from './agent.js';
import { repoOf } from './git.js';
import { COLOURS } from './history.js';
import { ENDINGS, saveTo } from './out.js';
import { Pane, row } from './pane.js';
import { Panels } from './panels.js';
import { Remote } from './remote.js';
import { crumbs, inside, outside, round, Walk } from './walk.js';

const fs = require('fs'), path = require('path');
/** The second click of two that came too close must not go into what the first one opened. */
const CALM = 350;
/** A picture that takes longer than this is said to be on its way. */
const SLOW = 200;
/** So many boxes, lines and names of a picture are put on the page in one frame. */
const SLICE = 16;

class App {
    constructor() {
        this.prefs = prefStore('codemap.v1', { colour: 'kind', size: false, tests: false, codeWidth: 520 });
        this.el = ids('file', 'title', 'kinds', 'look', 'save', 'find', 'found', 'back', 'forward', 'crumbs', 'fit', 'picture', 'welcome', 'working', 'nothing', 'git', 'path');
        const act = (fn) => () => { this.act(fn); }, ask = act(() => this.askFolder());
        this.status = boot({ title: 'Codemap' }).status;
        this.recent = recentFiles('codemap');
        this.walk = new Walk(); this.coming = null; this.working = 0; this.reset();
        this.pane = new Pane(this.prefs, () => this.el.picture.querySelector('.diagram')?.focus());
        this.panels = new Panels(this);
        this.kinds = null;
        this.tabs = tabs('#tabs', { onChange: (name) => this.panels[name]() });
        this.el.file.addEventListener('click', () => menu(this.el.file, [{ title: 'Open a folder…', key: 'Ctrl+O', run: ask }, { title: 'Read it again', key: 'F5', off: !this.dir, run: act(() => this.again()) },
            ...this.others().flatMap((dir, i) => [i ? undefined : null, { title: dir.replace(require('os').homedir(), '~'), run: act(() => this.openFolder(dir)) }]).filter((e) => e !== undefined)]));
        this.el.look.addEventListener('click', () => {
            const { colour, size, tests } = this.prefs.data, entry = (title, on, change) => ({ title, on, key: on ? '✓' : '', run: act(() => this.look(change)) });
            menu(this.el.look, [...Object.entries(COLOURS).map(([v, c]) => entry(`Colour: ${c.label.toLowerCase()}`, v === colour, { colour: v })), null, entry('Larger boxes for more lines', size, { size: !size }), entry('Tests too', tests, { tests: !tests }), null, { title: 'Show all of it', key: '0', run: () => { if (this.d) this.d.fit(); } }]);
        });
        this.el.save.addEventListener('click', () => menu(this.el.save, ENDINGS.map(([kind, title]) => ({ title, off: !this.d, run: act(() => this.askSave(kind)) }))));
        this.el.back.addEventListener('click', act(() => this.back())); this.el.forward.addEventListener('click', act(() => this.forward()));
        this.el.fit.addEventListener('click', () => { if (this.d) this.d.fit(); });
        this.el.find.addEventListener('input', act(() => this.search(this.el.find.value)));
        this.el.find.addEventListener('focus', act(() => this.search(this.el.find.value)));
        this.el.find.addEventListener('keydown', (e) => this.searchKey(e));
        window.addEventListener('mousedown', (e) => { if (!e.target.closest('#search')) this.shut(); });
        // Before the picture has them, whose arrows and Escape mean other things.
        window.addEventListener('keydown', (e) => this.key(e, ask, act), true);
        this.el.picture.addEventListener('keydown', (e) => { if (e.key === 'Enter' && this.chosen.length === 1) { const [id] = this.chosen; this.act(() => this.enter(id)); e.preventDefault(); } });
        this.el.picture.addEventListener('dblclick', act(() => this.twice()));
        document.body.classList.add('none');
        startScreen(this.el.welcome, { begin: [['Open a folder of code', ask]], recent: this.recent.files, open: (dir) => this.act(() => this.openFolder(dir)) });
        if (bro.app.addEventListener) bro.app.addEventListener('instance', (e) => { const [dir] = this.given(e.argv, e.cwd); if (dir) this.act(() => this.openFolder(dir)); });
    }

    /** Does something that a click or key asked for; what goes wrong is said in the status line. */
    async act(fn) {
        this.working++;
        try { return await fn(); } catch (e) { if (!e.gone) this.status.error(e); return undefined; } finally { this.working--; }
    }
    /** When everything that was asked for is there, and what follows from it. */
    async idle() {
        for (let calm = 0; calm < 2;) {
            if (this.working || this.coming || this.asked || (this.desk && this.desk.pending) || (this.d && this.d.view && this.d.view.job)) calm = 0; else calm++;
            await new Promise((r) => { setTimeout(r, 0); });
        }
    }

    /** Forgets everything of the folder that was open. */
    reset() {
        if (this.d) this.d.destroy();
        if (this.names) this.names.dispose();
        if (this.desk) this.desk.end();
        Object.assign(this, { d: null, desk: null, folder: null, history: null, learning: null, picture: null, asked: null, opened: null, turned: null, word: null, names: null, versions: new Map(), hits: [], at: 0, finding: null, last: null, went: -1e9 });
        this.walk.clear();
    }
    /** The folders a command line names; one with a question is for ask.js. */
    given(argv, cwd) { return ((argv || []).some((a) => /^--(?:ask|impact|diff)$/.test(a)) ? [] : argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    // --- folders ------------------------------------------------------------------------------------

    async askFolder() { const [dir] = await showOpenFolderDialogAsync(this.dir || '') || []; if (dir) await this.openFolder(dir); }

    /** Reads a folder and shows it; null when another was opened meanwhile. What git knows comes a little later, see `learned`. */
    async openFolder(dir, view = null) {
        dir = path.resolve(dir);
        if (this.coming) this.coming.end();
        const desk = this.coming = new Remote(({ done, of }) => { if (this.coming === desk) this.busy(`Reading ${path.basename(dir)}: ${done.toLocaleString('en')} of ${of.toLocaleString('en')} files`); else if (this.desk === desk) this.status.busy(`reading with the repositories beside it: ${done.toLocaleString('en')} of ${of.toLocaleString('en')} files`); });
        this.busy(`Reading ${path.basename(dir)}…`);
        let got;
        try { got = await desk.ask('open', dir, { tests: this.prefs.data.tests, cacheDir: bro.app.cacheDir }); } catch (e) {
            desk.end();
            if (this.coming !== desk) return null;
            this.coming = null; this.busy('');
            throw e;
        }
        if (this.coming !== desk) { desk.end(); return null; }
        this.coming = null;
        // What was open stays until now: a folder that cannot be read takes nothing away.
        this.reset();
        this.busy(''); this.el.file.title = dir;
        document.body.classList.remove('none');
        this.dir = dir; this.desk = desk; this.folder = got;
        this.el.title.textContent = got.name || path.basename(dir);
        this.el.welcome.hidden = true; this.el.path.hidden = false;
        clear(this.el.kinds);
        const says = new Map(got.kinds.map((k) => [k.kind, k.says]));
        this.kinds = segmented(this.el.kinds, got.kinds.map((k) => [k.kind, k.label]), { title: (k) => says.get(k), onChange: (kind) => this.act(() => { this.pane.show(false); return this.go({ kind }); }) });
        this.recent.add(dir);
        this.pane.empty(); this.pane.show(false);
        if (got.others.length) { this.names = new Names({ read: (f) => this.read(f) }); this.names.setFiles(got.others); }
        // To open a folder raises no question whether git may start: that comes with the first thing that needs it.
        clear(this.el.git); this.el.git.title = '';
        if (this.prefs.data.colour !== 'kind' || !bro.app.permissions.undecided.includes('spawn')) void this.learned;
        else if (repoOf(dir)) this.el.git.append(h('button.k-link', { onclick: () => this.learned }, 'Show git history'));
        if (view && view.kind !== 'compare' && view.kind !== 'impact') await this.go(view);
        if (this.desk === desk && !this.walk.step) await this.go({ kind: got.kinds[0].kind });
        return got;
    }
    /** A promise of the folder's commits and branches, { refs, commits, recent } or null; git is asked for them the first time. */
    get learned() { return this.learning ||= this.desk ? this.learn(this.desk) : null; }
    async learn(desk) {
        this.el.git.textContent = this.el.git.title = '';
        let got;
        try { got = await desk.ask('learn'); } catch (e) { if (this.desk === desk && !e.gone) { this.el.git.textContent = 'No git history'; this.el.git.title = e.message; } return null; }
        // Another folder was opened while git was at work.
        if (!got || this.desk !== desk) return null;
        this.history = got;
        this.el.git.textContent = `${got.commits.toLocaleString('en')} commits`;
        if (this.prefs.data.colour !== 'kind') await this.redraw(); else this.panels[this.tabs.current]();
        return got;
    }
    async again() { if (!this.dir) return; const { view, chosen } = this; if (await this.openFolder(this.dir, view) && chosen.length) this.select(chosen); }

    /** The folders opened before, without the one that is open. */
    others() { return this.recent.files.filter((d) => d !== this.dir); }
    /** Says over the picture what is being waited for; nothing with ''. */
    busy(what) { this.el.working.hidden = !what; this.el.working.textContent = what; }

    // --- the picture ----------------------------------------------------------------------------------

    get view() { return this.walk.view; }
    get spec() { return this.picture && this.picture.laid.spec; }
    /** The kind of things in the picture: those of a comparison and of a change's reach are of another picture. */
    get kind() { return this.picture ? this.picture.kind : ''; }
    get chosen() { return this.d ? [...this.d.chosen] : []; }
    get looks() { const { colour, size, tests } = this.prefs.data; return { colour, size, tests }; }
    get comparison() { const v = this.view; return (v && v.kind === 'compare' && this.versions.get(v.with)) || [...this.versions.values()].pop() || null; }
    seen(id) { return !!this.spec && this.spec.nodes.some((n) => n.id === id); }

    /**
     * Goes to a view and draws it, with `chosen` chosen. True when it is there, false when it cannot be drawn:
     * one is then where one was, and the status line says why. Null when another was asked for meanwhile.
     */
    async go(view, { chosen = [] } = {}) {
        if (!this.desk || !view) return false;
        if (this.walk.is(view) && this.spec) { this.asked = null; if (chosen.length) this.select(chosen); return true; }
        return this.draw(view, { move: () => this.walk.go(view), chosen });
    }
    back() { return this.turn('back'); }
    forward() { return this.turn('forward'); }
    /** One after another: two that come close together are two steps. */
    turn(way) {
        const go = async () => { const step = this.walk.steps[this.walk.at + (way === 'back' ? -1 : 1)]; return this.desk && step ? this.draw(step.view, { move: () => this.walk[way](), chosen: step.chosen }) : false; };
        this.turned = this.turned ? this.turned.then(go, go) : go();
        return this.turned;
    }

    /** Asks for the picture of a view and shows it; `move` is done once it is there, `keep` stays where it was looked at, for other colours. */
    async draw(view, { keep = false, move = null, chosen = [] } = {}) {
        const { desk, walk } = this, mine = this.asked = { view, move, chosen }, slow = setTimeout(() => { if (this.asked === mine) this.busy('Drawing…'); }, SLOW);
        let p;
        try { p = await desk.ask('picture', view, this.looks, { chosen: this.chosen, near: keep && !move && this.d ? this.d.standing() : null }); } catch (e) {
            if (e.gone || this.asked !== mine) return null;
            this.asked = null;
            if (!move || !this.spec) this.none(e.message);
            this.status.warn(e.message);
            return false;
        } finally { clearTimeout(slow); if (this.asked === mine || !this.asked) this.busy(''); }
        if (this.asked !== mine) return null;
        keep &&= !move && !!this.d;
        const d = keep ? null : await this.lay(p, () => this.asked === mine);
        if (this.asked !== mine) return null;
        this.asked = null;
        if (walk.step && this.d) walk.step.chosen = this.chosen;
        if (move) { move(); this.word = null; }
        await this.show(p, d);
        if (this.picture !== p) return null;
        if (chosen.length) this.select(chosen);
        this.panels[this.tabs.current]();
        const { spec } = this;
        this.status.ok(`${spec.nodes.length} boxes${spec.facts.total > spec.nodes.length ? ` of ${spec.facts.total.toLocaleString('en')} things` : ''}, ${spec.edges.length} links`);
        return true;
    }
    /** The same picture as things are now, or the one that is on its way. */
    async redraw(keep = true) {
        const { asked, view } = this;
        return asked && asked.move ? this.draw(asked.view, asked) : view ? this.draw(view, { keep, chosen: this.chosen }) : false;
    }
    /** Puts a picture under the one that is seen, some of it in each frame, until all is there or it is not `wanted` any more: its diagram, or null. */
    async lay(p, wanted) {
        const d = this.next = diagram(p.laid, { animate: 200, largest: 2, slice: SLICE });
        d.on('click', (hit) => this.clicked(hit));
        d.on('select', () => this.selected());
        d.mount(this.el.picture);
        d.element.style.visibility = 'hidden';
        this.el.picture.prepend(d.element);
        await d.drawn;
        if (this.next === d) this.next = null;
        if (wanted()) return d;
        d.destroy();
        return null;
    }
    /** Shows a picture: `d` in place of the one that is seen, or without it that one changed, some of it in each frame. */
    async show(p, d) {
        this.picture = p;
        this.el.nothing.hidden = true;
        if (d) {
            if (this.d) this.d.destroy();
            this.d = d;
            d.element.style.visibility = '';
            this.went = performance.now();
        } else this.d.set(p.laid);
        this.places();
        await this.d.drawn;
    }
    /** There is no picture, and why. */
    none(why) {
        if (this.d) this.d.destroy();
        this.d = this.picture = null;
        this.el.nothing.hidden = false; this.el.nothing.textContent = why;
        this.places(); this.panels[this.tabs.current]();
    }
    places() {
        const { el, view, walk } = this, list = view ? crumbs(view, this.folder.name) : [];
        if (this.kinds) this.kinds.value = !view || view.kind === 'touch' || view.kind === 'compare' || view.kind === 'impact' ? '' : view.kind;
        el.back.disabled = walk.at < 1; el.forward.disabled = walk.at + 1 >= walk.steps.length;
        clear(el.crumbs).append(...list.flatMap((c, i) => [i ? h('i', null, '/') : null, h('button', { onclick: () => this.act(() => this.go(view.kind === 'compare' ? { ...c.view, with: view.with } : c.view)) }, i || view.kind !== 'compare' ? c.label : this.spec ? this.spec.title : c.label)]).filter(Boolean));
    }

    /** Another colour, size or taking in of tests. */
    async look(change) {
        this.prefs.set(change);
        const { colour } = this.prefs.data;
        if (!this.desk) return;
        const { desk } = this;
        await this.redraw(!('tests' in change));
        if ('colour' in change && colour !== 'kind') { await this.learned; if (this.desk === desk && !(this.history && this.history.commits)) this.status.warn('There is no git history of this folder'); }
    }

    // --- choosing -----------------------------------------------------------------------------------------

    select(ids2) { if (this.d) this.d.select(ids2.filter((id) => this.seen(id))); }
    selected() {
        this.word = null;
        const { kind } = this.picture.view;
        if (this.prefs.data.colour === 'together' && this.history && kind !== 'touch' && kind !== 'compare' && kind !== 'impact' && !(this.asked && this.asked.move)) this.act(() => this.draw(this.view, { keep: true }));
        else if (this.tabs.current === 'here') this.panels.here();
    }
    clicked(hit) {
        if (!hit || performance.now() - this.went < CALM || this.chosen.length > 1) return;
        const { view } = this.picture;
        if (hit.kind === 'group') { if (hit.title && this.kind !== 'states') this.act(() => this.go(inside(view, { id: hit.id }))); return; }
        if (hit.kind === 'edge') { if (this.tabs.current !== 'here') this.tabs.select('here'); return; }
        const node = this.spec.nodes.find((n) => n.id === hit.id), into = node && inside(view, node);
        if (into) this.act(() => this.go(into)); else if (node) {
            const { shown } = this.pane;
            if (this.tabs.current === 'circles') this.tabs.select('here');
            this.last = { id: node.id, at: performance.now() };
            this.act(async () => {
                await this.showCode(node);
                // The code took room from the picture: what is under the pointer now is another thing.
                if (this.pane.shown !== shown) this.went = performance.now();
            });
        }
    }
    /** A double click is on what its first click was on, wherever that is by the second. */
    async twice() { const { last } = this; this.last = null; if (last && this.spec && performance.now() - last.at < 700) await this.enter(last.id); }
    /** Into a box of many, or a target; round one thing. */
    async enter(id) { const w = this.seen(id) && await this.desk.ask('way', this.picture.at, id); return w ? this.go(w.view, { chosen: w.chosen }) : false; }
    /** The code of a node beside the picture; in a comparison what differs in it. */
    async showCode(node) {
        if (this.picture.view.kind === 'compare') { await this.differs(node.id); return; }
        const at = this.picture.places[node.id];
        if (at) await this.code(at.file, at.line);
    }
    /** The text of a file of the folder, null when there is none; one that is too large is ''. */
    read(file) {
        try {
            const at = path.join(this.folder.root, file), text = fs.statSync(at).size > LARGEST ? '' : fs.readFileSync(at, 'utf8');
            return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
        } catch { return null; }
    }
    /** The code of a file as it is, or as it was in a version that was compared. Of several that were asked for the last one stays. */
    async code(file, line = 1, version = '') {
        if (!file) return;
        const mine = this.opened = {}, got = version ? await this.desk.ask('before', version, file) : { text: this.read(file), note: '' };
        if (this.opened !== mine) return;
        if (!got || got.text === null) { this.status.warn(`${file} is not there any more`); return; }
        this.pane.open(file, got.text, line, got.note);
    }
    /** What differs in a file between the versions compared. */
    async differs(file) {
        const mine = this.opened = {}, got = await this.desk.ask('differs', this.comparison.with, file);
        if (!got || this.opened !== mine) return;
        if (got.modified !== undefined) this.pane.compare(got.file, got.original, got.modified, got.note); else this.pane.open(got.file, got.text, 1, got.note);
    }
    /** Chooses some of what is seen, and brings it into sight. */
    point(...list) { const some = list.filter((id) => this.seen(id)); if (some.length && this.d) { this.d.select(some); this.d.fit(some); } }

    /** One thing with what it uses and what uses it, chosen, its code beside it. */
    async showId(kind, id) {
        const s = await this.desk.ask('symbol', kind, id);
        if (s) await this.showThing(s); else this.status.warn(`${id} is in no picture`);
    }
    async showThing(s, { depth = 1, way = 'both' } = {}) {
        if (await this.go(round({ kind: s.picture }, s.id, { depth, way }), { chosen: [s.id] }) === null) return;
        this.tabs.select('here');
        await this.code(s.file, s.line);
    }
    /** A name that is known by its letters only: its code, and all places that have it. */
    async showWord(def) {
        const { names } = this;
        await this.code(def.file, def.line);
        const { places } = await names.uses(def.name, { limit: 400 });
        if (this.names !== names) return null;
        this.select([]);
        this.word = { ...def, places };
        this.tabs.select('here');
        return this.word;
    }

    /** A folder or file as a page of words at the left, each place in it leading to the code; answers it as text. */
    async explain(what) {
        const { desk } = this, { page, text } = await desk.ask('explain', what);
        if (this.desk !== desk) return text;
        this.select([]);
        this.word = { page };
        this.tabs.select('here');
        return text;
    }

    // --- finding -------------------------------------------------------------------------------------------

    /** What fits a few letters: `{ symbol }` for what the pictures know, `{ word }` for other names. */
    async finds(query, limit = 24) {
        if (!this.desk || !query.trim()) return [];
        const { names } = this, known = (await this.desk.ask('find', query, { limit })).map((symbol) => ({ symbol })), more = names && known.length < limit ? names.find(query.trim(), { limit: limit - known.length }).map((word) => ({ word })) : [];
        return [...known, ...more];
    }
    /** Shows what fits; `this.finding` is a promise of it, for an Enter that comes sooner. */
    search(query) {
        const mine = this.finding = this.finds(query).then((hits) => { if (this.finding === mine) this.list(query, hits); });
        return mine;
    }
    list(query, hits) {
        const { found } = this.el;
        this.hits = hits; this.at = 0;
        found.hidden = !query.trim() || !this.desk;
        clear(found).append(...(hits.length ? hits.map((t, i) => { const s = t.symbol || t.word, of = s.of || s.within; return row(of ? `${of}.${s.name}` : s.name, { sub: `${s.file}:${s.line}`, side: s.kind, tone: i ? '' : 'on', onclick: () => this.act(() => this.take(i)) }); }) : [h('div.facts', null, this.names && !this.names.ready ? 'Still reading names…' : 'No match')]));
    }
    /** Shuts the list; what is still being looked for does not open it again. */
    shut() { this.finding = null; this.el.found.hidden = true; }
    async take(i) {
        const t = this.hits[i];
        if (!t) return;
        this.shut();
        this.el.find.blur();
        await (t.symbol ? this.showThing(t.symbol) : this.showWord(t.word));
    }
    searchKey(e) {
        const { found, find } = this.el, step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (step && this.hits.length) {
            this.at = (this.at + step + this.hits.length) % this.hits.length;
            [...found.children].forEach((b, i) => b.classList.toggle('on', i === this.at));
            found.children[this.at]?.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') this.act(async () => { await this.finding; await this.take(this.at); }); else if (e.key === 'Escape') { this.shut(); find.blur(); } else return;
        e.preventDefault(); e.stopPropagation();
    }

    key(e, ask, act) {
        // An open menu has its own keys.
        if (e.defaultPrevented || document.getElementById('menu')) return;
        const mod = e.ctrlKey || e.metaKey, at = e.target.closest ? e.target : document.body, code = !!at.closest('#editor'), typing = code || /^(?:INPUT|TEXTAREA|SELECT)$/.test(at.tagName);
        if (mod && e.key.toLowerCase() === 'o') ask();
        else if (!this.desk) return;
        else if (mod && e.key.toLowerCase() === 'f' && !code) { this.el.find.focus(); this.el.find.select(); } else if (e.key === 'F5') act(() => this.again())();
        else if (e.altKey && e.key === 'ArrowLeft') act(() => this.back())(); else if (e.altKey && e.key === 'ArrowRight') act(() => this.forward())();
        else if (e.key === 'Backspace' && !typing && this.view) { const v = outside(this.view); if (v) act(() => this.go(v))(); } else if (e.key === 'Escape' && !typing && !this.chosen.length && this.pane.shown) this.pane.show(false);
        else return;
        e.preventDefault(); e.stopPropagation();
    }

    // --- versions ----------------------------------------------------------------------------------------------

    /** Compares the folder as it is with a version git has, or with another folder; answers what differs as text. */
    async compareWith(what, { folder = false } = {}) {
        if (!this.desk) throw new Error('No folder is open');
        const { desk } = this;
        this.status.busy(`reading ${what}`);
        if (folder) what = path.resolve(what); else await this.learned;
        let got;
        try { got = await desk.ask('compare', what, { folder }); } catch (e) { if (e.gone) throw new Error('Another folder was opened meanwhile'); this.status.error(e); throw e; }
        this.versions.delete(what); this.versions.set(what, got.page);
        const view = { kind: 'compare', with: what };
        // One that is seen already is drawn again: the version may be another one now.
        if (this.view && this.view.kind === 'compare' && this.view.with === what) await this.draw(this.view); else await this.go(view);
        this.tabs.select('versions');
        return got.text;
    }
    /** What a change touches, as a picture and beside it the tests to run first: a commit, `a..b`, '' for what is not committed, or a name. Answers it as `{ text, data }`. */
    async impactOf(change = '', options = {}) {
        if (!this.desk) throw new Error('No folder is open');
        const { desk } = this;
        this.status.busy('reading with the repositories beside it');
        let got;
        try { got = await desk.ask('impact', change, options); } catch (e) { if (e.gone) throw new Error('Another folder was opened meanwhile'); this.status.error(e); throw e; }
        const view = { kind: 'impact', of: got.of };
        if (this.view && this.view.kind === 'impact' && this.view.of === got.of) await this.draw(view); else await this.go(view);
        this.select([]);
        this.tabs.select('here');
        return got;
    }
    async askCompare() { const [dir] = await showOpenFolderDialogAsync(this.dir || '') || []; if (dir) await this.compareWith(dir, { folder: true }); }

    // --- out --------------------------------------------------------------------------------------------------------

    /** The picture in words. */
    async words() { if (!this.picture) throw new Error('There is no picture'); return this.desk.ask('words', this.picture.at); }
    /** Saves the picture by the file's ending, on white unless `theme` says 'dark'. */
    async save(file, { theme = 'light', scale = 2 } = {}) {
        if (!this.d) throw new Error('There is no picture to save');
        const { d, desk } = this, { view } = this.picture, { title } = this.spec;
        return saveTo(path.resolve(file), { title, words: () => this.words(), drawn: (kind) => desk.ask('file', kind, { scale, ...(theme === 'dark' ? { laid: d.laid() } : { view, look: this.looks, chosen: this.chosen }) }) });
    }
    async askSave(kind) {
        const name = `${this.folder.name || 'code'}-${this.view.kind}.${kind}`, [file] = [].concat(await showSaveFileDialogAsync(`${kind === 'md' ? 'Text' : kind.toUpperCase()}|${kind}`, name) || []);
        if (file) this.status.ok(`Saved ${await this.save(/\.\w+$/.test(file) ? file : `${file}.${kind}`)}`);
    }
}

export const app = new App();
globalThis.codemap = agentOf(app);
const [first] = app.given(bro.app.argv, bro.app.cwd);
if (first) app.act(() => app.openFolder(first));
