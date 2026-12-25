// main.js — the app: one PDF, the file it is from, its changes and the keys.

import { $, $$, clear, h } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { closeFloat, openFloat } from './float.js';
import { Layers } from './layers.js';
import { Side } from './pages.js';
import { Signing } from './sign.js';
import { Tools } from './tools.js';

const path = require('path');

const HOW = {
    note: 'Click where the note goes',
    text: 'Click where the text begins',
    ink: 'Draw on the page',
    rectangle: 'Drag out the box',
    redact: 'Drag over what is to go',
    sign: 'Drag out where the signature goes',
};

class App {
    constructor() {
        this.prefs = prefStore('pdf.v1', { recent: [], author: '', certificate: '' });
        this.doc = this.view = null;
        this.file = '';
        this.clean = true;
        this.undos = [];
        this.redos = [];
        this.tool = '';
        this.hit = null;
        this.colours = { highlight: '#ffe633', underline: '#1a5fd9', strikeout: '#d9201a', note: '#ffe633', text: '#1d1d1f', ink: '#d9201a', rectangle: '#d9201a' };
        this.layers = new Layers(this);
        this.side = new Side(this);
        this.tools = new Tools(this);
        this.signing = new Signing(this);
        this.wire();
        this.showRecent();
    }

    get author() { return this.prefs.data.author; }
    get name() { return this.file ? path.basename(this.file).replace(/\.pdf$/i, '') : 'Untitled'; }

    start() {
        const [file] = this.given(bro.app.argv, bro.app.cwd);
        if (file) this.openFile(file);
    }

    given(argv, cwd) { return (argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    wire() {
        $('#file').addEventListener('click', (e) => { closeFloat(); menu(e.currentTarget, this.fileMenu()); });
        $('#open-first').addEventListener('click', () => this.open());
        $('#save').addEventListener('click', () => this.save());
        $('#undo').addEventListener('click', () => this.undo());
        $('#redo').addEventListener('click', () => this.redo());
        $('#signed').addEventListener('click', (e) => this.showSignatures(e.currentTarget));
        for (const b of $$('[data-tool]')) b.addEventListener('click', () => this.setTool(this.tool === b.dataset.tool ? '' : b.dataset.tool));
        $('#smaller').addEventListener('click', () => this.zoom(1 / 1.2));
        $('#larger').addEventListener('click', () => this.zoom(1.2));
        $('#scale').addEventListener('click', () => this.zoom(0));

        const find = $('#find');
        find.addEventListener('input', () => {
            clearTimeout(this.finding);
            this.finding = setTimeout(() => this.find(find.value), 150);
        });
        find.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                if (find.value !== this.query) this.find(find.value);
                else this.step(e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
                find.value = '';
                this.find('');
                find.blur();
            } else return;
            e.preventDefault();
        });

        window.addEventListener('keydown', (e) => this.key(e));
        window.addEventListener('beforeunload', (e) => { if (!this.mayLeave()) e.preventDefault(); });
        const work = $('#work');
        work.addEventListener('dragover', (e) => e.preventDefault());
        work.addEventListener('drop', (e) => {
            const [file] = e.dataTransfer.files;
            if (!file?.path) return;
            e.preventDefault();
            // On the pages it is added to them; anywhere else it is opened.
            if (this.doc && $('#side').contains(e.target)) this.side.addFile(file.path);
            else this.openFile(file.path);
        });
        bro.app.addEventListener?.('instance', (e) => {
            const [file] = this.given(e.argv, e.cwd);
            if (file) this.openFile(file);
        });
    }

    key(e) {
        const writing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || ''), k = e.key.toLowerCase();
        if (e.key === 'Escape') {
            this.setTool('');
            this.view?.select();
            return;
        }
        if (!(e.ctrlKey || e.metaKey)) return;
        if (k === 'o') this.open();
        else if (!this.doc) return;
        else if (k === 's') this.save(e.shiftKey);
        else if (k === 'f') {
            $('#find').focus();
            $('#find').select();
        } else if (k === '0') this.zoom(0);
        else if (k === '=' || k === '+') this.zoom(1.2);
        else if (k === '-') this.zoom(1 / 1.2);
        else if (writing) return;
        else if (k === 'y' || (k === 'z' && e.shiftKey)) this.redo();
        else if (k === 'z') this.undo();
        else return;
        e.preventDefault();
    }

    note(text, kind = '') {
        const el = $('#st-note');
        $('#status').hidden = false;
        el.textContent = text;
        el.className = kind;
        clearTimeout(this.noting);
        this.noting = setTimeout(() => { el.textContent = ''; }, kind === 'error' ? 12000 : 6000);
    }

    // ── The file ──

    fileMenu() {
        const recent = this.prefs.data.recent.filter((f) => f !== this.file).slice(0, 6);
        return [
            { title: 'Open...', key: 'Ctrl+O', run: () => this.open() },
            { title: 'Save', key: 'Ctrl+S', run: () => this.save() }, { title: 'Save as...', key: 'Ctrl+Shift+S', run: () => this.save(true) },
            ...(recent.length ? [null, ...recent.map((f) => ({ title: path.basename(f), run: () => this.openFile(f) }))] : []),
        ];
    }

    mayLeave() { return this.clean || confirm(`Leave ${path.basename(this.file) || 'this document'} without saving what was changed?`); }

    async open() {
        const [file] = await showOpenFileDialogAsync('PDF|pdf', false) || [];
        if (file) this.openFile(file);
    }

    openFile(file, password) {
        if (password === undefined && !this.mayLeave()) return false;
        let doc;
        try {
            doc = bro.pdf.open(file, { password });
        } catch (e) {
            if (e.code === 'password') this.askPassword(file, password !== undefined);
            else this.note(`${path.basename(file)} could not be read: ${e.message}`, 'error');
            return false;
        }
        this.load(doc, file);
        this.prefs.set({ recent: [file, ...this.prefs.data.recent.filter((f) => f !== file)].slice(0, 8) });
        if (doc.problems.length) this.note(`Part of the file is damaged: ${doc.problems[0]}`);
        return true;
    }

    askPassword(file, wrong) {
        const word = h('input', { type: 'password', placeholder: 'Password', 'aria-label': 'Password' });
        const go = () => {
            closeFloat(true);
            this.openFile(file, word.value);
        };
        word.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } });
        openFloat($(this.doc ? '#file' : '#open-first').getBoundingClientRect(), [
            h('div.wide', null, wrong ? 'That is not its password' : `${path.basename(file)} is locked`), word, h('button.main', { onclick: go }, 'Open'),
        ], { label: 'Password' });
    }

    load(doc, file) {
        closeFloat(true);
        this.view?.close();
        this.doc?.close();
        Object.assign(this, { doc, file, clean: true, whole: true, undos: [], redos: [], hit: null, query: '' });
        this.side.chosen.clear();
        this.layers.shown.clear();
        this.layers.forget();
        $('#find').value = $('#find-count').textContent = '';
        for (const id of ['#bar', '#side', '#status']) $(id).hidden = false;
        $('#empty').hidden = true;
        this.view = bro.pdf.view($('#desk'), doc, {
            background: '#e9e9ec',
            onLink: (url) => { if (/^(https?|mailto):/i.test(url)) window.open(url); },
            onShow: (number, element, scale) => this.layers.show(number, element, scale),
            onFind: (found) => this.found(found),
        });
        this.tools.attach(this.view);
        this.view.element.addEventListener('scroll', () => this.where());
        this.view.element.addEventListener('wheel', (e) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            this.zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1);
        }, { passive: false });
        this.setTool('');
        this.side.update();
        this.showSigned();
        this.around();
    }

    /** Save, asking where when there is no file yet or with `as`. */
    async save(as = false) {
        document.activeElement?.blur();   // a field that is being written in
        closeFloat();
        let { file } = this;
        // Saved over the file it came from, what is blacked out would be nowhere any more.
        const lost = this.whole && this.undos.some((s) => s.lost);
        if (!as && file && lost) {
            openFloat($('#save').getBoundingClientRect(), [
                h('div.wide', null, `What is blacked out will be gone from ${path.basename(file)} for good.`),
                h('button.main', { onclick: () => this.save(true) }, 'Save a copy...'), h('button', { onclick: () => { closeFloat(); this.saveTo(file); } }, 'Save anyway'),
            ], { label: 'Blacked out' });
            return false;
        }
        if (as || !file) file = await showSaveFileDialogAsync('PDF|pdf', `${this.name}${lost ? ' blacked out' : ''}.pdf`);
        if (!file) return false;
        return this.saveTo(/\.pdf$/i.test(file) ? file : `${file}.pdf`);
    }

    saveTo(file) {
        try {
            this.doc.save({ path: file });
        } catch (e) {
            this.note(e.message, 'error');
            return false;
        }
        this.file = file;
        this.clean = true;
        if (this.undos.some((s) => s.lost)) this.whole = false;
        this.around();
        this.note('Saved');
        return true;
    }

    showRecent() {
        clear($('#recent')).append(...this.prefs.data.recent.slice(0, 6).map((f) => h('button', { title: f, onclick: () => this.openFile(f) }, path.basename(f))));
    }

    // ── Changes ──

    /** Let `f` change the document, as one step to undo, `lost` when it takes away what cannot be had back from the file. What fails leaves it as it was. */
    change(f, { lost = false } = {}) {
        const before = this.doc.mark();
        try {
            f(this.doc);
        } catch (e) {
            this.doc.rewind(before);
            this.note(e.message, 'error');
            this.changed();
            return false;
        }
        this.undos.push({ mark: before, lost });
        this.redos = [];
        this.clean = false;
        this.changed();
        return true;
    }

    changed() {
        this.layers.forget();
        this.layers.shown.clear();
        this.hit = null;
        this.from = 0;   // nothing is gone to: the search is only done again
        this.view.update();
        this.side.update();
        this.around();
    }

    undo() { this.back(this.undos, this.redos); }
    redo() { this.back(this.redos, this.undos); }
    back(from, to) {
        if (!from.length) return;
        closeFloat(true);
        const { mark, lost } = from.pop();
        to.push({ mark: this.doc.mark(), lost });
        this.doc.rewind(mark);
        this.clean = false;
        this.changed();
    }

    // ── What is around the pages ──

    around() {
        $('#file-name').textContent = this.file ? path.basename(this.file) : 'Untitled';
        $('#file-dot').classList.toggle('none', this.clean);
        $('#save').disabled = false;
        $('#undo').disabled = !this.undos.length;
        $('#redo').disabled = !this.redos.length;
        document.title = `${this.name} - PDF`;
        this.where();
    }

    where() {
        const { page } = this.view;
        $('#st-page').textContent = `Page ${page} of ${this.doc.pageCount}`;
        $('#scale').textContent = `${Math.round(this.view.scale * 75)}%`;   // 100% is as large as on paper: 96 to the inch
        if (page !== this.at) {
            this.at = page;
            this.side.show();
        }
    }

    zoom(by) {
        if (!this.view) return;
        if (by) this.view.scale *= by;
        else this.view.fit();
        this.where();
    }

    setTool(tool) {
        this.tool = tool;
        for (const b of $$('[data-tool]')) {
            b.classList.toggle('on', b.dataset.tool === tool);
            b.disabled = !this.doc;
        }
        $('#desk').classList.toggle('placing', !!tool);
        if (this.view) this.view.selectable = !tool;
        // How it is used, for as long as it is in hand.
        const how = HOW[tool] || '', el = $('#st-note');
        if (how) {
            this.note(how);
            clearTimeout(this.noting);
        } else if (Object.values(HOW).includes(el.textContent)) el.textContent = '';
    }

    // ── Finding ──

    find(text) {
        if (!this.view) return;
        this.query = text;
        this.hit = null;
        this.from = this.view.page;
        this.view.search(text);
        this.layers.hit();
        this.count();
    }

    /** More was found, or all there is. The first is the one the view goes to. */
    found(all) {
        if (!this.hit && this.from && all.length) {
            this.hit = all.find((f) => f.page >= this.from) || all[0];
            this.layers.hit();
        }
        this.count();
    }

    step(by) {
        const { found } = this.view;
        if (!found.length) return;
        const at = this.hit ? found.indexOf(this.hit) + by : 0;
        this.hit = found[(at + found.length) % found.length];
        this.view.goTo(this.hit.page, Math.max(0, (this.hit.boxes[0]?.y || 0) - 80));
        this.layers.hit();
        this.count();
    }

    count() {
        const n = this.view.found.length, at = this.view.found.indexOf(this.hit), more = this.view.searching;
        $('#find-count').textContent = !this.query ? '' : !n ? (more ? 'Searching' : 'Not found') : `${at < 0 ? '' : `${at + 1} of `}${n}${more ? '+' : ''}`;
    }

    // ── Signatures ──

    showSigned() {
        const all = this.signatures = this.doc.signatures, b = $('#signed');
        b.hidden = !all.length;
        if (!all.length) return;
        const good = all.every((s) => s.intact), whole = all.some((s) => s.wholeFile);
        b.classList.toggle('bad', !good);
        b.textContent = !good ? 'Signature broken' : whole ? 'Signed' : 'Signed, added to since';
    }

    showSignatures(from) {
        const time = (s) => new Date(s).toLocaleString();
        openFloat(from.getBoundingClientRect(), this.signatures.map((s) => {
            const since = s.intact && !s.wholeFile ? sinceThen(s.changes) : '';
            return h('div.wide', null,
                h('b', null, s.signer || s.name || s.field), ` ${s.timestamp ? time(s.timestamp.time) : s.signedAt || s.date ? time(s.signedAt || s.date) : ''}`,
                h('div.who', null, !s.intact ? s.problem : since ? `Since then: ${since}` : 'Nothing was changed since'),
                s.issuer && s.issuer !== s.signer ? h('div.who', null, `Certified by ${s.issuer}`) : s.issuer ? h('div.who', null, 'The certificate is signed by itself') : '');
        }), { label: 'Signatures' });
    }
}

/** What was changed after a signature, in a few words. */
function sinceThen(changes) {
    const few = changes.slice(0, 4).map((c) => {
        const what = c.what === 'field' || c.what === 'signature' ? `${c.what} ${c.name}` : c.what === 'annotation' ? c.name || 'annotation' : c.what === 'document' ? c.name : 'page';
        return c.what === 'page' ? `page ${c.page} ${c.how}` : `${what} ${c.how}${c.page ? ` on page ${c.page}` : ''}`;
    });
    return few.join(', ') + (changes.length > 4 ? ` and ${changes.length - 4} more` : '');
}

export const app = new App();
app.start();
