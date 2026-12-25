// main.js: the program: one notebook on its page, the file it is from, and what the
// bar and the keys do.

import { $, h } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { keyName } from '/lib/code/index.js';
import { makeCell, readNotebook, titleOf, writeNotebook } from './cells.js';
import { MAKES, OPENS, SAVES, bytesOf, extOf, nameOf, readFile, stemOf, writeFile } from './files.js';
import { settled } from './geometry.js';
import { Notebook } from './graph.js';
import { CONTENT_CSS } from './look.js';
import { makeRunners } from './runners.js';
import { stopSound } from './sound.js';
import { Page } from './view.js';

const fs = require('fs').promises, path = require('path');

export const EXAMPLES = { pendulum: 'A pendulum beyond small angles', test: 'What a medical test says', lens: 'How a lens forms an image', epidemic: 'Fitting an epidemic curve', triangle: 'Three centres of a triangle', vinegar: 'How sour is vinegar' };

/** Notebooks hold code with the run of the machine, so one from elsewhere waits to be allowed. */
const seal = (text) => { let a = 0x811c9dc5, b = 0x9e3779b9; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); b ^= b >>> 13; } return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`; };
const hasCode = (cells) => cells.some((c) => c.kind === 'js' || (c.kind === 'prose' && c.source.includes('{=')));

const TABLES = 'csv;tsv;jsonl;ndjson;parquet;arrow;feather;xlsx;xls;ods';   // files that are tables, dropped or opened in a cell

class App {
    constructor() {
        this.prefs = prefStore('notebook.v1', { recent: [], allowed: [] });
        this.file = ''; this.clean = true; this.held = false; this.changes = 0;
        const style = h('style');
        style.textContent = CONTENT_CSS;
        document.head.append(style);
        this.page = new Page($('#page'), { onChange: () => this.touched(), onSteps: () => this.steps(), onTable: (view) => this.fill(view) });
        this.runners = makeRunners({ folder: () => (this.file ? path.dirname(this.file) : ''), held: () => this.held });
        this.put({ about: {}, cells: [] });
        this.wire();
    }
    get nb() { return this.page.nb; }

    async start() {
        const [file] = this.given(bro.app.argv, bro.app.cwd);
        if (file) await this.openFile(file); else this.newNotebook();
    }
    given(argv, cwd) { return (argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    wire() {
        $('#file').addEventListener('click', (e) => menu(e.currentTarget, this.fileMenu()));
        $('#make').addEventListener('click', (e) => menu(e.currentTarget, Object.entries(MAKES).map(([kind, [, title]]) => ({ title, key: kind === 'pdf' ? 'Ctrl+P' : '', run: () => this.make(kind) }))));
        $('#undo').addEventListener('click', () => this.page.back());
        $('#redo').addEventListener('click', () => this.page.forth());
        $('#examples').append(...this.examples().map(({ title, run }) => h('button', { type: 'button', onclick: run }, title)));
        $('#run-all').addEventListener('click', () => this.runAll());
        $('#allow').addEventListener('click', () => this.allow());
        window.addEventListener('keydown', (e) => {
            if (document.getElementById('dialog') || document.getElementById('menu')) return;
            const key = keyName(e), act = KEYS[key] || ((!this.typing(e.target) || (!this.page.editing && key.startsWith('ctrl+') && e.target.closest('.geometry-figure'))) && CELL_KEYS[key]) || (this.page.editing && EDIT_KEYS[key]);
            if (!act || (key === 'escape' && this.suggesting)) return;
            e.preventDefault();
            e.stopPropagation();
            act(this);
        }, true);
        $('#page').addEventListener('click', (e) => {
            const a = e.target.closest && e.target.closest('a[href]');
            if (!a) return;
            e.preventDefault();
            const to = a.getAttribute('href');
            if (/^(https?|mailto):/i.test(to)) window.open(to);
            else if (/\.(md|markdown|ipynb)$/i.test(to) && this.file) this.openFile(path.resolve(path.dirname(this.file), to));
        });
        window.addEventListener('beforeunload', (e) => { if (!this.mayLeave()) e.preventDefault(); });
        window.addEventListener('dragover', (e) => e.preventDefault());
        window.addEventListener('drop', (e) => {
            const [file] = e.defaultPrevented ? [] : e.dataTransfer.files;
            if (!file?.path) return;
            e.preventDefault();
            if (TABLES.split(';').includes(extOf(file.path))) this.table(file.path); else this.openFile(file.path);
        });
        bro.app.addEventListener?.('instance', (e) => { const [file] = this.given(e.argv, e.cwd); if (file) this.openFile(file); });
    }
    /** Whether keys go to a field, and not to the page. */
    typing(el) { return this.page.editing || !!(el && el.closest && el.closest('input, select, textarea, button, audio, .figure')); }
    get suggesting() { const ed = this.page.on && this.page.on.editor; return !!(ed && ((ed.completion && ed.completion.open) || (ed.finder && ed.finder.open))); }

    examples() { return Object.entries(EXAMPLES).map(([name, title]) => ({ title, run: () => { if (this.mayLeave()) this.example(name); } })); }
    steps() {
        if (!this.page) return;
        $('#undo').disabled = !this.page.undoable; $('#redo').disabled = !this.page.future.length;
    }
    fileMenu() {
        const recent = this.prefs.data.recent.filter((f) => f !== this.file).slice(0, 6);
        return [
            { title: 'New', key: 'Ctrl+N', run: () => this.newNotebook() }, { title: 'Open...', key: 'Ctrl+O', run: () => this.open() },
            { title: 'Save', key: 'Ctrl+S', run: () => this.save() }, { title: 'Save as...', key: 'Ctrl+Shift+S', run: () => this.save(true) },
            null, ...this.examples().map((e) => ({ ...e, title: `Example: ${e.title}` })),
            ...(recent.length ? [null, ...recent.map((f) => ({ title: nameOf(f), run: () => this.openFile(f) }))] : []),
        ];
    }

    note(text, kind = '') {
        const el = $('#st-note');
        el.textContent = text; el.className = kind;
        clearTimeout(this.noting);
        this.noting = setTimeout(() => { el.textContent = ''; }, kind === 'error' ? 12000 : 5000);
    }

    // ---- What is on the page ----

    /** Puts a notebook on the page in place of the one there, and runs it. */
    put({ about, cells }, file = '', held = false) {
        stopSound();
        this.file = file; this.clean = true; this.held = held;
        const nb = new Notebook(this.runners, { about, cells });
        nb.on('cell', () => this.count());
        nb.on('idle', () => this.count());
        $('#held').hidden = !held;
        $('#desk').scrollTop = 0;
        this.ready = this.page.show(nb);
        this.showName();
        return this.ready;
    }
    count() {
        const all = this.nb.cells.filter((c) => c.source.trim()).map((c) => this.nb.of(c).state), n = (s) => all.filter((x) => x === s).length, wrong = n('error'), late = n('waiting');
        $('#st-run').textContent = [wrong && !this.held ? `${wrong} cell${wrong > 1 ? 's' : ''} with an error` : '', late && !this.held ? `${late} waiting for ${late > 1 ? 'others' : 'another'}` : ''].filter(Boolean).join(', ');
    }
    allow() {
        this.held = false;
        $('#held').hidden = true;
        this.keepSeal(writeNotebook(this.nb));
        return this.nb.runAll();
    }
    keepSeal(text) { const s = seal(text); this.prefs.set({ allowed: [s, ...this.prefs.data.allowed.filter((x) => x !== s)].slice(0, 400) }); }
    runAll() { if (this.held) return this.allow(); this.page.finish(); return this.nb.runAll(); }

    touched() { this.changes++; if (this.clean) { this.clean = false; this.showName(); } }
    showName() {
        const name = this.file ? nameOf(this.file) : (this.nb && titleOf(this.nb)) || 'Untitled';
        $('#file-name').textContent = name; $('#file-dot').hidden = this.clean;
        document.title = `${name} - Notebook`;
        // An empty notebook offers what there is to look at.
        $('#examples').hidden = !this.clean || !!this.file || this.nb.cells.some((c) => c.source.trim());
    }
    mayLeave() { this.page.finish(); return this.clean || confirm(`Leave ${this.file ? nameOf(this.file) : 'this notebook'} without saving what was changed?`); }

    // ---- Files ----

    newNotebook() { if (this.mayLeave()) { this.put({ about: {}, cells: [makeCell('prose', '')] }); this.page.step(1); this.page.on.edit(); } }

    async example(name) {
        const text = await fs.readFile(path.join(bro.appDir, 'examples', `${name}.md`), 'utf8');
        await this.put(readNotebook(text));
    }
    async open() { const [file] = [].concat(await showOpenFileDialogAsync(OPENS, false) || []); if (file) await this.openFile(file); }
    async openFile(file) {
        if (!this.mayLeave()) return false;
        let book;
        try { book = await readFile(file); } catch (error) { this.note(`${nameOf(file)} could not be read: ${error.message}`, 'error'); return false; }
        const known = this.prefs.data.allowed.includes(seal(writeNotebook(book)));
        this.remember(file);
        // A page or a Jupyter file is read; what is saved from a page is a notebook of its own.
        const own = /^html?$/.test(extOf(file)) ? '' : file;
        if (book.problems.length) this.note(book.problems.join('; '), 'error');
        await this.put(book, own, hasCode(book.cells) && !known);
        return true;
    }
    remember(file) { this.prefs.set({ recent: [file, ...this.prefs.data.recent.filter((f) => f !== file)].slice(0, 12) }); }

    suggestion(ending) { return `${(this.file ? stemOf(this.file) : titleOf(this.nb).replace(/[\\/:*?"<>|]+/g, ' ').trim()) || 'notebook'}${ending}`; }
    async save(as = false) {
        this.page.finish();
        let { file } = this;
        if (as || !file) {
            [file] = [].concat(await showSaveFileDialogAsync(SAVES, this.suggestion('.nb.md')) || []);
            if (!file) return false;
            if (!['md', 'markdown', 'ipynb'].includes(extOf(file))) file += '.nb.md';
        }
        return this.saveTo(file);
    }
    async saveTo(file) {
        this.page.finish();
        const { changes } = this, moved = path.dirname(file) !== (this.file && path.dirname(this.file));
        try { await (extOf(file) === 'ipynb' ? settled(this.nb) : this.nb.run()); await writeFile(file, this.nb); } catch (error) { this.note(`${nameOf(file)} could not be saved: ${error.message}`, 'error'); return false; }
        this.file = file;
        this.clean = this.changes === changes;
        // What was written here may run here again. A Jupyter file is sealed as it will be read.
        if (!this.held) this.keepSeal(extOf(file) === 'ipynb' ? writeNotebook(await readFile(file)) : writeNotebook(this.nb));
        this.showName(); this.remember(file);
        this.note('Saved');
        // Files are looked for beside the notebook, which is somewhere else now.
        if (moved) { for (const c of this.nb.cells) if ((c.kind === 'data' && /^\s*file\s/.test(c.source)) || (c.kind === 'prose' && /!\[/.test(c.source))) this.nb.touch(c); await this.nb.run(); }
        return true;
    }

    /** Asks where, and makes a page, a PDF or a document of the notebook there. */
    async make(kind) {
        this.page.finish();
        const [file] = [].concat(await showSaveFileDialogAsync(`${MAKES[kind][0]}|${kind}`, this.suggestion(`.${kind}`)) || []);
        if (file) await this.makeTo(extOf(file) === kind ? file : `${file}.${kind}`);
    }
    async makeTo(file) {
        try { await settled(this.nb); await fs.writeFile(file, bytesOf(this.nb, extOf(file))); this.note(`Made ${nameOf(file)}`); return true; } catch (error) { this.note(`${nameOf(file)} could not be made: ${error.message}`, 'error'); return false; }
    }
    /** What a cell that reads this table holds: `{ name, source }`. */
    reading(file) {
        const near = this.file && path.dirname(file) === path.dirname(this.file), name = this.page.freeName(stemOf(file).replace(/[^\w$]+/g, '_').replace(/^(\d)/, '_$1') || 'data');
        return { name, source: `file ${near ? nameOf(file) : file.replace(/\\/g, '/')}` };
    }
    /** A file for the empty cell of data that is written in. */
    async fill(view) {
        const [file] = [].concat(await showOpenFileDialogAsync(`Open a table|${TABLES}`, false) || []);
        if (!file) return;
        const { name, source } = this.reading(file);
        view.finish(); this.page.remember(); this.nb.edit(view.cell, { source, name });
    }
    /** A cell that reads a table which was dropped on the page. */
    table(file) {
        const { name, source } = this.reading(file);
        this.page.finish(); this.page.remember();
        const at = this.page.on ? this.nb.cells.indexOf(this.page.on.cell) + 1 : this.nb.cells.length;
        this.nb.insert(at, makeCell('data', source, { name }));
    }
}

/** Keys that hold wherever the focus is. */
const KEYS = {
    'ctrl+n': (app) => app.newNotebook(), 'ctrl+o': (app) => app.open(), 'ctrl+s': (app) => app.save(), 'ctrl+shift+s': (app) => app.save(true), 'ctrl+p': (app) => app.make('pdf'),
    f5: (app) => app.runAll(), 'ctrl+enter': (app) => app.page.run(), 'shift+enter': (app) => app.page.run(true),
};
/** Those while a cell is written in. */
const EDIT_KEYS = { escape: (app) => { const { on } = app.page; on.finish(); app.page.select(on); } };
/** Those while none is. */
const shift = (by) => (app) => { const { page, nb } = app; if (!page.on) return; const { cell } = page.on, to = nb.cells.indexOf(cell) + by; if (to < 0 || to >= nb.cells.length) return; page.remember(); nb.move(cell, to); page.select(page.views.get(cell)); };
const CELL_KEYS = {
    up: (app) => app.page.step(-1), down: (app) => app.page.step(1), enter: (app) => app.page.on && app.page.on.edit(), delete: (app) => app.page.on && app.page.removeCell(app.page.on),
    'alt+up': shift(-1), 'alt+down': shift(1), 'ctrl+z': (app) => app.page.back(), 'ctrl+shift+z': (app) => app.page.forth(), 'ctrl+y': (app) => app.page.forth(),
};

export const app = new App();
export const started = app.start();
