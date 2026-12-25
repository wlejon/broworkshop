// main.js — the app: one document on its pages, the file it is from, and what is
// around it. What the menus and keys do is in actions.js.

import { $, $$, h } from '/lib/kit/dom.js';
import { prefStore } from '/lib/kit/prefs.js';
import { compared, keyName, nodeAt, proseEditor } from '/lib/prose/index.js';
import { KEYS, openMenu, pageDialog } from './actions.js';
import { Book } from './book.js';
import { Context } from './context.js';
import { EPUB, OPENS, SAVES, extOf, kindFor, nameOf, readFile, writeFile } from './files.js';
import { Pages } from './pages.js';
import { FindBar, Margin, Outline, StylesPane } from './panels.js';
import { applyStyle, cssOf, newSettings, styleOf } from './paper.js';
import { printPDF, unsaid } from './print.js';
import { Spelling } from './spell.js';

const fs = require('fs').promises, path = require('path');
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const CARDS = 256;      // the room comments take beside the page

/** What a change that cannot be marked is of. */
const WHAT = { table: 'tables', figure: 'figures', code: 'code', formula: 'formulas', list: 'lists', listing: 'listings', rule: 'lines', pageBreak: 'page breaks' };

const counts = new WeakMap();

/** How many words a block has; asked again only of another one. */
function wordsIn(block) {
    let n = counts.get(block);
    if (n === undefined) {
        n = 0;
        for (const s of words.segment(block.textContent)) if (s.isWordLike) n++;
        counts.set(block, n);
    }
    return n;
}

class App {
    constructor() {
        this.prefs = prefStore('write.v1', { recent: [], author: 'You' });
        this.file = '';
        this.settings = newSettings();
        this.clean = true;
        this.paper = $('#paper');
        this.desk = $('#desk');
        this.ed = proseEditor($('#text'), {
            hint: 'Write', label: 'The document', author: this.prefs.data.author, commands: { applyStyle },
            onLink: (href) => this.follow(href), onFiles: (files) => files[0].path && this.openFile(files[0].path),
        });
        // After the editor's own, so that a document's styles are over it.
        this.sheet = h('style');
        document.head.append(this.sheet);
        this.pages = new Pages(this.ed, { paper: this.paper, sheets: $('#sheets'), text: $('#text'), settings: () => this.settings, book: () => this.book() });
        this.outline = new Outline(this, $('#outline'));
        this.stylesPane = new StylesPane(this, $('#styles'));
        this.margin = new Margin(this, $('#margin'));
        this.findBar = new FindBar(this);
        this.context = new Context(this);
        this.spelling = new Spelling(this);
        this.wire();
        this.lookAgain();
        this.showName();
    }

    async start() {
        const [file] = this.given(bro.app.argv, bro.app.cwd);
        if (file) await this.openFile(file);
        this.ed.focus();
        await this.spelling.start();
    }

    /** What the document says as it is now: numbers, references, listings (book.js). */
    book() {
        const { doc } = this.ed.session, { settings } = this;
        if (this.said?.doc !== doc || this.said.settings !== settings) this.said = new Book(doc, settings);
        return this.said;
    }

    given(argv, cwd) { return (argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    wire() {
        const { ed, pages } = this;
        ed.on('change', () => {
            this.touched();
            this.countSoon();
        });
        ed.on('comments', () => {
            this.touched();
            this.around();
        });
        ed.on('select', () => {
            this.context.linking = false;
            this.around();
        });
        ed.on('state', () => $('#review').classList.toggle('on', ed.session.tracking));
        pages.onLayout = () => this.around();
        this.desk.addEventListener('scroll', () => this.context.place());
        window.addEventListener('resize', () => this.around());
        document.addEventListener('focusin', (e) => this.context.aside(e.target));

        const bar = { file: '#file', style: '#style-name', text: '#more-text', lists: '#lists', align: '#align', insert: '#insert', review: '#review' };
        for (const name in bar) $(bar[name]).addEventListener('click', (e) => openMenu(this, e.currentTarget, name));
        for (const b of $$('#bar [data-mark]')) b.addEventListener('click', () => ed.run(b.dataset.mark));
        for (const what of ['undo', 'redo']) $(`#${what}`).addEventListener('click', () => { ed.session[what](); ed.focus(); });
        // The bar takes no focus from the text.
        $('#bar').addEventListener('mousedown', (e) => e.preventDefault());

        this.paper.addEventListener('mousedown', (e) => {
            if (ed.host.contains(e.target) || $('#margin').contains(e.target)) return;
            e.preventDefault();
            ed.focus();
            const at = ed.view.posAtPoint(e.clientX, e.clientY);
            if (at === null) ed.session.select(ed.doc.inside);
            else ed.caretAt(e.clientX, e.clientY);
        });
        this.paper.addEventListener('dblclick', (e) => { if (this.inEdge(e)) pageDialog(this); });
        // A line of a listing leads to its place.
        ed.host.addEventListener('click', (e) => {
            const a = e.target.closest('.prose-listing a[href^="#"]');
            if (a) this.follow(a.getAttribute('href'));
        });

        window.addEventListener('keydown', (e) => {
            const act = !document.getElementById('dialog') && KEYS[keyName(e)];
            if (!act) return;
            e.preventDefault();
            e.stopPropagation();
            act(this);
        }, true);
        window.addEventListener('beforeunload', (e) => { if (!this.mayLeave()) e.preventDefault(); });
        this.desk.addEventListener('dragover', (e) => e.preventDefault());
        this.desk.addEventListener('drop', (e) => {
            const [file] = e.defaultPrevented ? [] : e.dataTransfer.files;
            if (!file?.path) return;
            e.preventDefault();
            this.openFile(file.path);
        });
        bro.app.addEventListener?.('instance', (e) => {
            const [file] = this.given(e.argv, e.cwd);
            if (file) this.openFile(file);
        });
    }

    /** Whether a point of the paper is in the head or foot of a page. */
    inEdge(e) {
        const { size } = this.pages, y = e.clientY - this.paper.getBoundingClientRect().top;
        return [...$('#sheets').children].some((s) => {
            const at = y - parseFloat(s.style.top);
            return at >= 0 && at < size.height && (at < size.top || at > size.height - size.bottom);
        });
    }

    // ── What is around the text ──

    /** Bring the bar and the panels to where the caret is and what is there. */
    around() {
        const { ed, pages, margin } = this, on = ed.session.activeMarks;
        for (const b of $$('#bar [data-mark]')) b.classList.toggle('on', b.dataset.mark in on);
        $('#undo').disabled = !ed.session.canUndo; $('#redo').disabled = !ed.session.canRedo;
        $('#style-name').textContent = styleOf(ed.session.block?.node);
        this.outline.update();
        this.stylesPane.update();
        margin.update();
        // The page makes room for its cards when the desk has none at its side.
        const spare = this.desk.clientWidth - pages.size.width;
        this.paper.style.marginLeft = margin.wanted && spare / 2 < CARDS ? `${Math.max(16, spare - CARDS)}px` : '';
        this.paper.style.marginRight = margin.wanted && spare / 2 < CARDS ? `${CARDS}px` : '';
        $('#margin').hidden = !margin.wanted;
        $('#margin').style.left = `${pages.size.width + 16}px`;
        if (pages.pages.length) $('#st-page').textContent = `Page ${pages.pageOf(ed.selection.head)} of ${pages.pages.length}`;
        this.context.update();
    }

    countSoon() {
        clearTimeout(this.counting);
        this.counting = setTimeout(() => {
            let n = 0;
            for (const block of this.ed.doc.children) n += wordsIn(block);
            $('#st-words').textContent = n === 1 ? '1 word' : `${n} words`;
        }, 250);
    }

    note(text, kind = '') {
        const el = $('#st-note');
        el.textContent = text;
        el.className = kind;
        clearTimeout(this.noting);
        this.noting = setTimeout(() => { el.textContent = ''; }, kind === 'error' ? 12000 : 5000);
    }

    // ── Paper and styles ──

    /** Change what a document has besides its text (paper.js). */
    setSettings(patch) {
        const { floats } = this.settings;
        this.settings = { ...this.settings, ...patch };
        this.touched();
        if (patch.page || patch.looks || this.settings.floats !== floats) return this.lookAgain();
        // Its text may say something else, and its pages at their head and foot.
        this.pages.rounds = 0;
        this.pages.ask();
        this.stylesPane.update();
    }

    lookAgain() {
        this.sheet.textContent = cssOf(this.settings.looks);
        this.pages.reset();
        this.stylesPane.update();
    }

    style(name) {
        this.ed.run('applyStyle', name);
        this.ed.focus();
    }

    setAuthor(author) {
        this.ed.session.author = author;
        this.prefs.set({ author });
    }

    // ── The file ──

    /** What it is called: its file, else its title, set or written at its top. */
    get name() {
        if (this.file) return nameOf(this.file).replace(/\.\w+$/, '');
        const top = this.ed.doc.children.slice(0, 3).find((n) => n.attrs.style === 'Title' || n.type === 'heading');
        return (this.settings.title || (top ? top.textContent : '')).replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 80) || 'Untitled';
    }

    touched() {
        this.changes = (this.changes || 0) + 1;
        if (this.clean) {
            this.clean = false;
            this.showName();
        }
    }

    showName() {
        $('#file-name').textContent = this.file ? nameOf(this.file) : 'Untitled';
        $('#file-dot').hidden = this.clean;
        document.title = `${this.file ? nameOf(this.file) : 'Untitled'} - Write`;
    }

    mayLeave() { return this.clean || confirm(`Leave ${this.file ? nameOf(this.file) : 'this document'} without saving what was changed?`); }

    /** Put a document in place of the one that is here. */
    load({ doc, settings, comments }, file = '') {
        this.settings = settings;
        this.ed.session.load(doc, comments);
        this.file = file;
        this.lookAgain();
        this.clean = true;
        this.showName();
        this.desk.scrollTop = 0;
        this.ed.focus();
    }

    newDocument() {
        if (this.mayLeave()) this.load({ doc: null, settings: newSettings(), comments: {} });
    }

    async open() {
        const [file] = await showOpenFileDialogAsync(OPENS, false) || [];
        if (file) await this.openFile(file);
    }

    async openFile(file) {
        if (!this.mayLeave()) return false;
        try {
            const read = await readFile(file);
            this.load(read, file);
            if (read.lost?.length) this.note(`Opened, without ${read.lost.join(' and ')}`);
        } catch (e) {
            this.note(`${nameOf(file)} could not be read: ${e.message}`, 'error');
            return false;
        }
        this.remember(file);
        return true;
    }

    remember(file) { this.prefs.set({ recent: [file, ...this.prefs.data.recent.filter((f) => f !== file)].slice(0, 12) }); }

    /** Save, asking where when there is no file yet or with `as`. */
    async save(as = false) {
        let { file } = this;
        // What is written has no macros, so a .docm is not written over.
        if (as || !file || extOf(file) === 'docm') {
            const was = extOf(file || ''), kind = ['docx', 'html'].includes(was) ? was : was === 'docm' ? 'docx' : kindFor({ doc: this.ed.session.doc, settings: this.settings, comments: this.ed.session.comments });
            file = await showSaveFileDialogAsync(SAVES, `${this.name}.${kind}`);
            if (!file) return false;
            if (!extOf(file)) file += `.${kind}`;
        }
        return this.saveTo(file);
    }

    async saveTo(file) {
        const { changes, pages, ed: { session } } = this;
        let lost;
        try {
            // A Word file says the pages of the index and of references.
            if (extOf(file) === 'docx') pages.settle();
            lost = await writeFile(file, { doc: session.doc, settings: this.settings, comments: session.comments }, { pageOf: (pos) => pages.pageOf(pos) });
        } catch (e) {
            this.note(`${nameOf(file)} could not be saved: ${e.message}`, 'error');
            return false;
        }
        this.file = file;
        // What was typed while it was written is not in it.
        this.clean = this.changes === changes;
        this.showName();
        this.remember(file);
        this.note(lost.length ? `Saved, without ${lost.join(' and ')}: a web page (.html) keeps them` : 'Saved');
        return true;
    }

    async pdf() {
        const file = await showSaveFileDialogAsync('PDF|pdf', `${this.name}.pdf`);
        if (!file) return;
        try {
            await fs.writeFile(file, printPDF(this));
            const silent = unsaid(this.ed.doc);
            this.note(`Made ${nameOf(file)}${silent ? `. ${silent === 1 ? 'A picture has' : `${silent} pictures have`} no description for who cannot see it` : ''}`);
        } catch (e) { this.note(`The PDF could not be made: ${e.message}`, 'error'); }
    }

    /** The document as a book for a reader, which this program does not open again. */
    async epub() {
        const file = await showSaveFileDialogAsync(EPUB, `${this.name}.epub`);
        if (!file) return;
        const { session } = this.ed;
        try {
            await writeFile(file, { doc: session.doc, settings: { ...this.settings, title: this.settings.title || this.name }, comments: session.comments });
            this.note(`Made ${nameOf(file)}`);
        } catch (e) { this.note(`The EPUB could not be made: ${e.message}`, 'error'); }
    }

    /** What is other here than in an earlier version, as tracked changes in a document of its own. */
    async compare() {
        const [file] = await showOpenFileDialogAsync(OPENS, false) || [];
        if (file) await this.compareWith(file);
    }

    async compareWith(file) {
        let before;
        try { before = await readFile(file); } catch (e) {
            this.note(`${nameOf(file)} could not be read: ${e.message}`, 'error');
            return false;
        }
        const { session } = this.ed, { doc, outright, changes } = compared(before.doc, session.doc, session.author);
        if (!changes) {
            this.note(`Nothing is other than in ${nameOf(file)}`);
            return false;
        }
        if (!this.mayLeave()) return false;
        this.load({ doc, settings: this.settings, comments: {} });
        this.clean = false;
        this.showName();
        const unmarked = outright.length ? `, ${outright.length === 1 ? 'one' : outright.length} of them not marked (${[...new Set(outright.map((o) => WHAT[o.type] || 'looks'))].join(', ')})` : '';
        this.note(`${changes === 1 ? 'One change' : `${changes} changes`} since ${nameOf(file)}${unmarked}`);
        this.nextChange();
        return true;
    }

    /** A picture from a file, kept in the document. */
    async picture() {
        const [file] = await showOpenFileDialogAsync('Pictures|png;jpg;jpeg;gif;webp;bmp;avif;svg', false) || [];
        if (!file) return;
        const type = { jpg: 'jpeg', svg: 'svg+xml' }[extOf(file)] || extOf(file);
        try {
            this.ed.run('figure', { src: `data:image/${type};base64,${(await fs.readFile(file)).toString('base64')}`, alt: '' });
            this.ed.focus();
        } catch (e) { this.note(`${nameOf(file)} could not be read: ${e.message}`, 'error'); }
    }

    /** Open an address, or go to a place in the document by its key (book.js), as in '#h3'. */
    follow(href) {
        if (/^(https?|mailto):/i.test(href)) return void window.open(href);
        const pos = href.startsWith('#') ? this.book().find(href.slice(1)) : null;
        if (pos !== null) this.goTo(pos);
    }

    /** Bring the thing at `pos` into sight with the caret in it. */
    goTo(pos) {
        const { ed } = this, n = nodeAt(ed.doc, pos);
        // All before it is to be on its pages first.
        this.pages.settle();
        if (n.isTextblock && n.type !== 'figure') ed.session.select(pos + 1);
        else ed.session.selectNode(pos);
        ed.focus();
        ed.reveal(pos);
    }

    nextChange() {
        const { ed } = this, list = ed.session.changes(), next = list.find((c) => c.from > ed.selection.head) || list[0];
        if (!next) return;
        ed.session.select(next.to);
        ed.focus();
        ed.reveal();
    }
}

export const app = new App();
export const started = app.start();
