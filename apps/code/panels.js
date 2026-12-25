// panels.js — the panels beside the text but for the files: a search through the
// folder, with replacing; where a name is used; the names in the shown file; and
// the problems the servers found.

import { clear, h } from '/lib/kit/dom.js';
import { keyText } from '/lib/kit/keys.js';
import { Doc } from '/lib/code/document.js';
import { expand } from '/lib/code/find.js';
import { outline } from '/lib/code/structure.js';
import { symbols } from '/lib/code/lsp/features.js';
import { toUri } from '/lib/code/lsp/client.js';
import { nameOf, path, readText, relative } from './disk.js';
import { replacePlaces, Results } from './results.js';
import { MOST, searchFolder } from './search.js';

const SEVERITY = ['error', 'error', 'warning', 'info', 'hint'];

export class SearchPanel {
    constructor(el, app) {
        this.app = app;
        this.options = { caseSensitive: false, word: false, regex: false };
        this.query = h('input#search-query', { placeholder: 'Search in files', 'aria-label': 'Search in files' });
        this.globs = h('input#search-globs', { placeholder: 'Files: *.js, !dist/**', 'aria-label': 'Which files' });
        const toggle = (text, title, name) => h('button.toggle', { title, onclick: (e) => { this.options[name] = !this.options[name]; e.currentTarget.classList.toggle('on', this.options[name]); this.later(0); } }, text);
        this.replacing = false;
        this.with = h('input#search-with', { placeholder: 'Replace with', 'aria-label': 'Replace with' });
        this.swap = h('button.toggle', { title: 'Replace (Ctrl+Shift+H)', 'aria-label': 'Replace', onclick: () => this.showReplace(!this.replacing) }, '⇄');
        this.withLine = h('div.line', { hidden: true }, this.with, h('button.all', { title: 'Replace all that are listed', onclick: () => this.replace(this.list.places) }, 'Replace all'));
        this.count = h('div.quiet', { 'aria-live': 'polite' });
        this.did = h('div.quiet', { 'aria-live': 'polite', hidden: true });
        const results = h('div#search-results');
        this.list = new Results(results, app, (places) => this.replace(places));
        el.append(h('div.form', null, h('div.line', null, this.query, toggle('Aa', 'Match case', 'caseSensitive'), toggle('ab', 'Whole words', 'word'), toggle('.*', 'Regular expression', 'regex'), this.swap), this.withLine, this.globs), this.did, this.count, results);
        this.query.addEventListener('input', () => this.later(250));
        this.globs.addEventListener('input', () => this.later(400));
        this.with.addEventListener('input', () => { clearTimeout(this.previewing); this.previewing = setTimeout(() => this.preview(), 120); });
        for (const f of [this.query, this.globs]) f.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.later(0); });
    }

    /** With replacing on, the list shows what each place would become. */
    showReplace(on) {
        this.replacing = on;
        this.withLine.hidden = !on;
        this.swap.classList.toggle('on', on);
        this.preview();
        // What to look for comes first, and what to put there after it.
        if (on) (this.query.value ? this.with : this.query).focus();
    }

    // What each place would become: with a regular expression $1 and \n stand for what they do.
    preview() {
        clearTimeout(this.previewing);
        const text = this.with.value;
        for (const p of this.list.places) p.new = this.replacing && p.match ? (this.options.regex ? expand(text, p.match) : text) : undefined;
        this.list.draw();
    }

    /** Replace places of the list; the bar that says so can take it back. */
    async replace(places) {
        if (this.busy || !this.replacing || !places.length) return;
        // What is listed must be what the fields say.
        if (!this.found) { this.app.note('The search is not done yet', 'warning'); return; }
        this.busy = true;
        try {
            this.preview();
            const { count, files, tabs, skipped, failed, undo } = await replacePlaces(this.app, places);
            const said = [`Replaced ${count} in ${files} files`, skipped ? `${skipped} left: changed since, or not found again` : '', ...failed].filter(Boolean).join('. ');
            clear(this.did);
            this.did.hidden = false;
            this.did.append(h('span', null, said + ' '));
            this.takeBack = async () => {
                this.did.hidden = true;
                this.takeBack = this.app.wide = null;
                const left = await undo();
                this.app.note(left ? `${left} files were changed since and are left as they are` : 'Taken back', left ? 'warning' : '');
                await this.search();
            };
            this.app.changedWide(files, tabs, () => this.takeBack && this.takeBack());
            if (count) this.did.append(h('button.link', { onclick: () => this.takeBack && this.takeBack() }, 'Undo'));
            await this.search();
        } finally { this.busy = false; }
    }

    focus() {
        const { editor } = this.app, a = Math.min(editor.main.anchor, editor.main.head), b = Math.max(editor.main.anchor, editor.main.head);
        const text = b - a < 200 ? editor.doc.slice(a, b) : '';
        if (text && !text.includes('\n')) { this.query.value = text; this.later(0); }
        this.query.focus();
        this.query.select();
    }

    later(ms) { this.found = false; clearTimeout(this.timer); this.timer = setTimeout(() => this.search(), ms); }

    async search() {
        this.found = false;
        if (this.token) this.token.cancel();
        clearTimeout(this.timer);
        const query = this.query.value, { root } = this.app;
        let places = [];
        if (!query || !root) { this.token = null; this.count.textContent = root ? '' : 'Open a folder to search in it.'; this.list.show(places); return; }
        const token = this.token = new bro.search.CancellationToken();
        this.count.textContent = 'Searching';
        try {
            const globs = this.globs.value.split(',').map((g) => g.trim()).filter(Boolean);
            const found = await searchFolder(this.app, query, { ...this.options, globs, token, current: () => token === this.token });
            if (!found || token !== this.token) return;
            ({ places } = found);
            const files = new Set(places.map((p) => p.file)).size;
            this.count.textContent = places.length ? `${places.length} in ${files} files${found.ended ? `: the search ended at ${MOST} lines` : ''}` : 'Nothing found';
        } catch (e) {
            if (token !== this.token) return;
            this.count.textContent = e.message;
        }
        this.list.show(places);
        this.found = true;
        if (this.replacing) this.preview();
    }
}

/** Where a name is used, as a language server says or as the index does (project.js), and who calls it with what. */
export class ReferencesPanel {
    constructor(el, app) {
        this.app = app;
        this.query = h('input#uses-query', { placeholder: 'A name, or a call: load(null)', 'aria-label': 'A name, or a call', title: 'load: where it is used\nload(null): calls with null first\nload(_, null): second\nload(..., null): anywhere' });
        this.query.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.ask(this.query.value); });
        this.count = h('div.quiet', { 'aria-live': 'polite' }, keyText('Pick a name in the text and press Shift+F12, or write it above'));
        const results = h('div');
        this.list = new Results(results, app);
        el.append(h('div.form', null, this.query), this.count, results);
    }

    /** Ask the index: a name, or a call in the form of names.js calls(). */
    async ask(text) {
        text = text.trim();
        const { project } = this.app, mine = this.asked = {}, call = text.includes('(');
        this.app.showSide('references');
        this.query.value = text;
        if (!text) return;
        if (!project.on) { this.count.textContent = this.app.root ? 'The index is turned off in the settings.' : 'Open a folder to look in it.'; this.list.show([]); return; }
        this.count.textContent = project.names.ready ? 'Looking' : 'Reading the folder first';
        await project.whole();
        if (mine !== this.asked) return;
        const { places, more } = call ? await project.names.calls(text) : await project.names.uses(text);
        if (mine !== this.asked) return;
        // What defines it before what uses it.
        const defined = new Set(places.filter((p) => p.kind === 'definition').map((p) => p.file));
        if (!call) places.sort((a, b) => defined.has(b.file) - defined.has(a.file));
        this.list.show(places.map((p) => ({ ...p, why: p.why || (p.kind === 'definition' ? 'defined' : p.kind === 'write' ? 'written' : '') })));
        this.count.textContent = places.length ? `${text}: ${places.length}${more ? ' and more' : ''} in ${this.list.files} files, by its name` : `${text}: nothing found`;
    }

    /** `list` is [{ path, range, maybe }], a range as a server gives it, `maybe` for one of which only the name is known to be the same. */
    async show(list, name) {
        const mine = this.asked = {}, texts = new Map(), { buffers } = this.app;
        this.app.showSide('references');
        for (const { path: file } of list) {
            if (texts.has(file)) continue;
            const b = buffers.find(file);
            texts.set(file, b ? b.doc : null);
            if (!b) try { texts.set(file, new Doc(await readText(file))); } catch { /* listed without its text */ }
            if (mine !== this.asked) return;
        }
        const maybe = list.filter((l) => l.maybe).length;
        const places = list.map(({ path: file, range: { start, end }, maybe: unsure }) => {
            const doc = texts.get(file), text = doc ? doc.line(start.line) : '';
            return { file: path.resolve(file), line: start.line + 1, column: start.character + 1, length: end.line === start.line ? end.character - start.character : Math.max(0, text.length - start.character), text, why: unsure ? 'maybe' : '' };
        }).sort((a, b) => (a.file === b.file ? a.line - b.line || a.column - b.column : 0));
        this.list.show(places);
        this.count.textContent = `${name}: ${places.length - maybe}${maybe ? ` and ${maybe} that may be another ${name}` : ''}, in ${this.list.files} files`;
    }
}

export class OutlinePanel {
    constructor(el, app) {
        Object.assign(this, { el, app, list: [], shown: false });
        el.addEventListener('click', (e) => { const row = e.target.closest('.row'); if (row) { const s = this.list[Number(row.dataset.index)]; app.editor.goTo(s.line + 1, s.col + 1); app.editor.focus(); } });
        app.editor.on('change', () => this.later(400));
        app.editor.on('lexed', () => this.later(0));
        app.editor.on('select', () => this.mark());
        app.on('server', () => this.later(300));
    }

    later(ms) { if (!this.shown) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.update(), ms); }

    /** The names in the shown file: the server's when it has them, else what the text looks like. */
    async names() {
        const { active, servers, editor } = this.app, s = servers.current;
        if (!active) return [];
        const known = active.path && s && s.client && s.state === 'ready' ? await symbols(s.client, toUri(active.path)) : null;
        return known || outline(editor.hl);
    }

    async update() {
        const { active } = this.app, list = await this.names();
        if (active !== this.app.active) return;
        this.list = list.slice(0, 3000);
        clear(this.el);
        if (!list.length) this.el.append(h('div.quiet', null, 'No names found in this file.'));
        this.el.append(...this.list.map((s, i) => h('div.row', { dataset: { index: String(i) }, style: `padding-left:${8 + s.depth * 12}px` }, h('span.name', null, s.name), h('span.more', null, s.kind))));
        this.mark();
    }

    // The name that the caret is under.
    mark() {
        if (!this.shown || !this.list.length) return;
        const line = this.app.editor.doc.lineOf(this.app.editor.main.head);
        let at = -1;
        this.list.forEach((s, i) => { if (s.line <= line) at = i; });
        if (this.at !== undefined && this.el.children[this.at]) this.el.children[this.at].classList.remove('on');
        this.at = at;
        if (this.el.children[at]) this.el.children[at].classList.add('on');
    }
}

export class ProblemsPanel {
    constructor(el, app) {
        Object.assign(this, { el, app, rows: [], shown: false, counts: { error: 0, warning: 0 } });
        el.addEventListener('click', (e) => { const row = e.target.closest('.row'); const r = row && this.rows[Number(row.dataset.index)]; if (r && r.d) app.openFile(r.path, { line: r.d.range.start.line + 1, col: r.d.range.start.character + 1 }); });
        app.on('problems', () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.update(), 100); });
    }

    /** Why nothing is found in this file, when what would look is not there. */
    missing() { const s = this.app.servers.current; return s && s.state === 'missing' ? `Needs ${s.name}, which is not installed.` : ''; }

    update() {
        const files = this.app.servers.problems();
        this.counts = { error: 0, warning: 0 };
        for (const f of files) for (const d of f.list) { const s = SEVERITY[d.severity || 1]; if (s in this.counts) this.counts[s]++; }
        this.app.emit('counted');
        if (!this.shown) return;
        this.rows = files.flatMap((f) => [{ path: f.path, count: f.list.length }, ...f.list.map((d) => ({ path: f.path, d }))]).slice(0, 2000);
        clear(this.el);
        if (!this.rows.length) this.el.append(h('div.quiet', null, this.missing() || 'No problems found.'));
        this.el.append(...this.rows.map((r, i) => (r.d
            ? h('div.row', { dataset: { index: String(i) }, title: r.d.message, style: 'padding-left:20px' }, h('span.' + SEVERITY[r.d.severity || 1], null, '●'), h('span.name', null, r.d.message.split('\n')[0]), h('span.more', null, String(r.d.range.start.line + 1)))
            : h('div.row', { dataset: { index: String(i) }, title: r.path }, h('span.name', null, nameOf(r.path)), h('span.more', null, `${relative(this.app.root, path.dirname(r.path))} ${r.count}`)))));
    }
}
