// main.js — the app: a deck, the slide that is worked on, what is picked on it,
// and the way back. A deck never changes in place (lib/deck), so undo is a list
// of decks. What menus and keys do is in actions.js.

import { $, h } from '/lib/kit/dom.js';
import { prefStore } from '/lib/kit/prefs.js';
import {
    addItem, copySlide, drawSlide, dropItems, faultsOf, freshId, isEmpty, isTable, newDeck, newSlide, placed, setItems, setSlide, slideOf, textOf, words,
} from '/lib/deck/index.js';
import { keyName, makeTable } from '/lib/prose/index.js';
import { KEYS, PAGE_KEYS, openMenu } from './actions.js';
import { Context } from './context.js';
import { OPENS, SAVES, dataURL, extOf, isPicture, nameOf, readFile, sizeOfPicture, writeFile } from './files.js';
import { printPDF } from './print.js';
import { Rail } from './rail.js';
import { Speaker } from './speaker.js';
import { Stage } from './stage.js';

const fs = require('fs').promises, path = require('path');
const NOTHING = words(), MOST = 300;
const typing = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable || !!el.closest?.('.code-edit, [contenteditable="true"]'));

class App {
    constructor() {
        this.prefs = prefStore('slides.v1', { recent: [], author: '', master: 'Paper' });
        this.deck = newDeck(this.prefs.data.master);
        this.at = this.deck.slides[0].id;
        this.picked = [];
        this.layout = null;         // the name of the layout that is edited in place of a slide
        this.past = [];
        this.future = [];
        this.group = null;
        this.clip = null;
        this.file = '';
        this.clean = true;
        this.faults = new Map();    // slide → its faults; a slide that was changed is another object
        this.stage = new Stage(this);
        this.rail = new Rail(this, $('#rail'));
        this.context = new Context(this);
        this.speaker = new Speaker(this);
        this.unseen = h('div', { 'aria-hidden': 'true', style: 'position: fixed; left: -4000px; top: 0; visibility: hidden' });
        document.body.append(this.unseen);
        this.wire();
        this.refresh();
    }

    async start() {
        const [file] = this.given(bro.app.argv, bro.app.cwd);
        if (file) await this.openFile(file);
        this.stage.focus();
    }

    given(argv, cwd) { return (argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    wire() {
        const bar = { file: '#file', insert: '#insert', design: '#design', slide: '#slide-menu', newSlide: '#new-slide' };
        for (const name in bar) $(bar[name]).addEventListener('click', (e) => openMenu(this, e.currentTarget, name));
        for (const what of ['undo', 'redo']) $(`#${what}`).addEventListener('click', () => this[what]());
        $('#present').addEventListener('click', () => this.speaker.start(this.index));
        $('#bar').addEventListener('mousedown', (e) => e.preventDefault());
        $('#notes').addEventListener('input', (e) => this.change((d) => setSlide(d, this.at, { notes: e.target.value }), `notes:${this.at}`, true));

        window.addEventListener('keydown', (e) => {
            if (this.speaker.on) return void this.speaker.key(e);
            if (document.getElementById('dialog') || document.getElementById('menu')) return;
            const name = keyName(e), busy = typing(document.activeElement), act = KEYS[name] || (!busy && PAGE_KEYS[name]);
            if (name === 'Escape' && this.leave()) return void e.preventDefault();
            // From a title on to the text under it.
            if (busy && (name === 'Tab' || name === 'Shift+Tab') && this.stage.nextText(name === 'Tab' ? 1 : -1)) return void (e.preventDefault(), e.stopPropagation());
            // The letter itself goes where the caret is by then.
            if (!act && !busy && [...e.key].length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) return void this.stage.type();
            // Text has its own way back while it is written.
            if (!act || (busy && /^Ctrl\+(Shift\+)?[ZY]$/.test(name))) return;
            e.preventDefault();
            e.stopPropagation();
            act(this);
        }, true);
        document.addEventListener('copy', (e) => this.copy(e));
        document.addEventListener('cut', (e) => { if (this.copy(e)) this.remove(); });
        document.addEventListener('paste', (e) => this.paste(e));
        window.addEventListener('resize', () => {
            this.stage.fit();
            this.context.update();
        });
        window.addEventListener('beforeunload', (e) => { if (!this.mayLeave()) e.preventDefault(); });
        $('#stage').addEventListener('dragover', (e) => e.preventDefault());
        $('#stage').addEventListener('drop', (e) => {
            e.preventDefault();
            for (const f of e.dataTransfer.files) if (f.path) (isPicture(f.path) ? this.picture(f.path) : this.openFile(f.path));
        });
        bro.app.addEventListener?.('instance', (e) => {
            const [file] = this.given(e.argv, e.cwd);
            if (file) this.openFile(file);
        });
    }

    /** Escape: out of what is written, then of what is picked, then of the layout. */
    leave() {
        if (this.context.close()) return true;
        if (this.stage.editing) {
            this.stage.endEdit();
            this.stage.focus();
        } else if (this.picked.length) this.pick([]);
        else if (this.layout) this.editLayout(null);
        else return false;
        return true;
    }

    // ── The slide that is worked on ──

    get index() { return Math.max(0, this.deck.slides.findIndex((s) => s.id === this.at)); }

    /** The slide, or the layout as if it were one: its places are items like others. */
    get slide() {
        if (!this.layout) return slideOf(this.deck, this.at) || this.deck.slides[0];
        const { items } = this.deck.layouts[this.layout];
        if (this.asSlide?.of !== items) this.asSlide = { of: items, slide: { id: `layout ${this.layout}`, layout: '', notes: '', builds: [], items: items.map((i) => (i.kind === 'text' && !i.doc ? { ...i, doc: NOTHING } : i)) } };
        return this.asSlide.slide;
    }

    /** The picked items as they are on the slide. */
    get items() { return this.slide.items.filter((i) => this.picked.includes(i.id)).map((i) => placed(this.deck, this.slide, i)); }
    get item() { const { items } = this; return items.length === 1 ? items[0] : null; }

    pick(ids) {
        this.group = null;
        this.picked = ids;
        this.stage.drawOver();
        this.context.update();
    }

    goTo(id) {
        if (id === this.at && !this.layout) return;
        this.stage.endEdit();
        this.context.close();
        Object.assign(this, { at: id, picked: [], layout: null, group: null });
        this.refresh();
    }

    step(by) {
        const s = this.deck.slides[this.index + by];
        if (s) this.goTo(s.id);
    }

    /** Edit a layout in place of a slide; null goes back. */
    editLayout(name) {
        this.stage.endEdit();
        Object.assign(this, { layout: name, picked: [], group: null });
        this.refresh();
    }

    // ── Changes ──

    /**
     * Put another deck in the place of this one. Changes of one `group` that
     * follow each other are undone together; a `quiet` one is already to be seen.
     */
    change(fn, group = null, quiet = false) {
        const next = fn(this.deck);
        if (next === this.deck) return;
        if (!group || group !== this.group) {
            this.past.push(this.state());
            if (this.past.length > MOST) this.past.shift();
        }
        this.future = [];
        this.group = group;
        this.deck = next;
        this.touched();
        this.refresh(quiet);
    }

    /** Change the slide that is worked on, a layout too. */
    changeSlide(fn, group, quiet) {
        const { layout } = this;
        if (!layout) return this.change((d) => setSlide(d, this.at, fn), group, quiet);
        const items = fn(this.slide).items.map((i) => {
            if (i.doc !== NOTHING && !(i.role && i.doc)) return i;
            const { doc, ...rest } = i;
            return rest;
        });
        return this.change((d) => ({ ...d, layouts: { ...d.layouts, [layout]: { ...d.layouts[layout], items } } }), group, quiet);
    }

    set(change, group, quiet, ids = this.picked) { this.changeSlide((s) => setItems(s, ids, change), group, quiet); }

    look(patch, group) { this.set((i) => ({ look: { ...i.look, ...patch } }), group); }

    state() { return { deck: this.deck, at: this.at, picked: this.picked, layout: this.layout }; }

    undo() { this.travel(this.past, this.future); }
    redo() { this.travel(this.future, this.past); }
    travel(from, to) {
        this.stage.endEdit();
        this.context.close();
        if (!from.length) return;
        to.push(this.state());
        Object.assign(this, from.pop(), { group: null });
        this.touched();
        this.refresh();
    }

    refresh(quiet = false) {
        if (!slideOf(this.deck, this.at)) this.at = this.deck.slides[0].id;
        const { slide } = this, n = this.deck.slides.length;
        this.picked = this.picked.filter((id) => slide.items.some((i) => i.id === id));
        this.rail.update();
        if (!quiet) this.stage.update();
        const notes = $('#notes');
        notes.hidden = !!this.layout;
        if (notes.value !== slide.notes) notes.value = slide.notes || '';
        $('#st-slide').textContent = this.layout ? `Layout "${this.layout}": all slides of it follow` : `Slide ${this.index + 1} of ${n}`;
        const spoken = this.deck.slides.reduce((sum, s) => sum + (s.hidden ? 0 : (s.notes || '').split(/\s+/).filter(Boolean).length), 0), min = Math.round(spoken / 130);
        $('#st-time').textContent = min ? `The notes take about ${min} min` : '';
        $('#undo').disabled = !this.past.length;
        $('#redo').disabled = !this.future.length;
        this.context.update();
        this.checkSoon();
    }

    // ── What an audience would stumble over ──

    checkSoon() {
        clearTimeout(this.checking);
        this.checking = setTimeout(() => this.checkSome(), 200);
    }

    /** Look at the slide that is worked on, then at one more that was changed, until all are known. */
    checkSome() {
        const { deck } = this, look = `${JSON.stringify([deck.master, deck.layouts])}`;
        if (look !== this.checkedLook) {
            this.checkedLook = look;
            this.faults.clear();
        }
        for (const s of [...this.faults.keys()]) if (!deck.slides.includes(s)) this.faults.delete(s);
        const now = this.layout ? null : this.slide, next = [now, ...deck.slides].find((s) => s && !this.faults.has(s));
        if (!next) return;
        const own = next === now && this.stage.el, el = own || drawSlide(deck, next);
        if (!own) this.unseen.append(el);
        try { this.faults.set(next, faultsOf(deck, next, el)); } catch (e) {
            this.faults.set(next, []);
            console.error(`slide ${deck.slides.indexOf(next) + 1} could not be checked: ${e.stack || e}`);
        }
        if (!own) el.remove();
        this.rail.mark();
        if (next === now) this.stage.drawOver();
        this.checking = setTimeout(() => this.checkSome(), 30);
    }

    // ── Slides ──

    addSlide(layout = null) {
        const was = this.slide, { index } = this, name = layout || (this.layout ? this.layout : was.layout === 'Title' || was.layout === 'Section' ? 'Title and text' : was.layout), s = newSlide(this.deck, this.deck.layouts[name] ? name : 'Title and text');
        this.insertSlides([s], index + 1);
        return s;
    }

    insertSlides(list, index) {
        this.stage.endEdit();
        this.layout = null;
        this.change((d) => ({ ...d, slides: [...d.slides.slice(0, index), ...list, ...d.slides.slice(index)] }));
        this.goTo(list[0].id);
    }

    doubleSlide(id = this.at) {
        const i = this.deck.slides.findIndex((s) => s.id === id);
        this.insertSlides([copySlide(this.deck.slides[i])], i + 1);
    }

    dropSlide(id = this.at) {
        if (this.deck.slides.length === 1) return;
        this.stage.endEdit();
        const i = this.deck.slides.findIndex((s) => s.id === id), next = this.deck.slides[i + 1] || this.deck.slides[i - 1];
        const was = this.at;
        // The one it is on now must be there when the page is drawn again.
        if (id === was) this.at = next.id;
        this.change((d) => ({ ...d, slides: d.slides.filter((s) => s.id !== id) }));
        this.past[this.past.length - 1].at = was;
    }

    moveSlide(id, to) {
        const { slides } = this.deck, from = slides.findIndex((s) => s.id === id), rest = slides.filter((s) => s.id !== id), at = to > from ? to - 1 : to;
        if (at !== from) this.change((d) => ({ ...d, slides: [...rest.slice(0, at), slides[from], ...rest.slice(at)] }));
    }

    // ── Items ──

    /** Put a new item on the slide: in the layout's empty place for one, where there is room, or in the middle. */
    insert(kind, fields = {}, w = 560, high = 340) {
        this.stage.endEdit();
        const { slide, deck } = this, id = freshId(kind, slide.items);
        const place = !this.layout && (['image', 'figure', 'diagram', 'code'].includes(kind) || isTable(fields)) && deck.layouts[slide.layout]?.items.find((i) => i.kind === 'object' && !slide.items.some((o) => o.role === i.role));
        const middle = kind === 'line' ? {} : (!place && fields.x === undefined && this.stage.room(w, high)) || { x: Math.round((1280 - w) / 2), y: Math.round((720 - high) / 2), w: Math.round(w), h: Math.round(high) };
        const item = { id, kind, ...(place ? { role: place.role } : middle), ...fields };
        // Two of a kind do not lie on one another.
        while (!place && slide.items.some((i) => i.x === item.x && i.y === item.y)) Object.assign(item, { x: item.x + 24, y: item.y + 24, ...(kind === 'line' ? { x2: item.x2 + 24, y2: item.y2 + 24 } : {}) });
        this.changeSlide((s) => addItem(s, item));
        this.pick([id]);
        return id;
    }

    insertTable(rows, columns) {
        const doc = { type: 'doc', children: [makeTable(rows, columns).toJSON()] };
        return this.insert('text', { doc, look: { size: 18 } }, Math.min(1120, 160 + 160 * columns), Math.min(560, 48 * rows + 4));
    }

    remove() {
        if (!this.picked.length || this.stage.editing) return;
        const ids = this.picked;
        this.changeSlide((s) => dropItems(s, ids));
    }

    /** Items as they are, with a place of their own and ids that are free. */
    addCopies(items, by = 24) {
        const { slide } = this, all = [...slide.items], ids = [];
        const fresh = items.map(({ role, hint, ...i }) => {
            const id = freshId(i.kind, all), made = { ...i, id, x: i.x + by, y: i.y + by, ...(i.kind === 'line' ? { x2: i.x2 + by, y2: i.y2 + by } : {}) };
            all.push(made);
            ids.push(id);
            return made;
        });
        this.changeSlide((s) => ({ ...s, items: [...s.items, ...fresh] }));
        this.pick(ids);
    }

    double() { if (this.picked.length) this.addCopies(this.items); }

    /** Bring what is picked to the front (`end` 1) or the back (-1), or one step that way. */
    arrange(way, end = false) {
        const ids = this.picked;
        this.changeSlide((s) => {
            const items = [...s.items], mine = items.filter((i) => ids.includes(i.id)), rest = items.filter((i) => !ids.includes(i.id));
            if (end) return { ...s, items: way > 0 ? [...rest, ...mine] : [...mine, ...rest] };
            const order = way > 0 ? [...mine].reverse() : mine;
            for (const i of order) {
                const at = items.indexOf(i), to = at + way;
                if (to < 0 || to >= items.length || ids.includes(items[to].id)) continue;
                items.splice(at, 1);
                items.splice(to, 0, i);
            }
            return { ...s, items };
        });
    }

    copy(e) {
        if (this.speaker.on || typing(document.activeElement) || !this.picked.length) return false;
        const { items } = this, string = items.map(textOf).filter(Boolean).join('\n\n') || nameOf(this.file || 'slide');
        this.clip = { string, items };
        e.clipboardData.setData('text/plain', string);
        e.preventDefault();
        return true;
    }

    paste(e) {
        if (this.speaker.on || typing(document.activeElement)) return;
        const string = e.clipboardData.getData('text/plain'), [file] = e.clipboardData.files || [];
        e.preventDefault();
        if (this.clip && string.replace(/\r\n/g, '\n') === this.clip.string) this.addCopies(this.clip.items);
        else if (file && file.type.startsWith('image/')) this.pictureOf(file);
        else if (string.trim()) this.insert('text', { doc: words(string.replace(/\r\n/g, '\n').trimEnd()), look: { size: 20 } }, 600, Math.min(480, 30 + 36 * string.split('\n').length));
    }

    async pictureOf(blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        this.placePicture(bytes, blob.type.slice(6));
    }

    /** A picture from a file, asked for when none is given; `id` is the picture whose place it takes. */
    async picture(file = null, id = null) {
        if (!file) [file] = await showOpenFileDialogAsync('Pictures|png;jpg;jpeg;gif;webp;bmp;avif;svg', false) || [];
        if (!file) return;
        try { this.placePicture(await fs.readFile(file), extOf(file), id); } catch (e) { this.note(`${nameOf(file)} could not be read: ${e.message}`, 'error'); }
    }

    placePicture(bytes, type, id = null) {
        const src = dataURL(bytes, type);
        if (id) return void this.set({ src, alt: undefined }, null, false, [id]);
        const size = sizeOfPicture(bytes) || { width: 640, height: 400 }, k = Math.min(1, 900 / size.width, 480 / size.height);
        this.insert('image', { src }, size.width * k, size.height * k);
    }

    // ── The file ──

    get name() { return this.file ? nameOf(this.file).replace(/\.\w+$/, '') : this.deck.title || textOf(this.deck.slides[0].items.find((i) => !isEmpty(i) && i.doc)).split('\n')[0] || 'Untitled'; }

    touched() {
        this.changes = (this.changes || 0) + 1;
        this.clean = false;
        this.showName();
    }

    showName() {
        const name = this.file ? nameOf(this.file) : 'Untitled';
        $('#file-name').textContent = name;
        $('#file-dot').hidden = this.clean;
        document.title = `${name} - Slides`;
    }

    note(text, kind = '') {
        const el = $('#st-note');
        el.textContent = text;
        el.className = kind;
        clearTimeout(this.noting);
        this.noting = setTimeout(() => { el.textContent = ''; }, kind === 'error' ? 12000 : 6000);
    }

    mayLeave() { return this.clean || confirm(`Leave ${this.file ? nameOf(this.file) : 'these slides'} without saving what was changed?`); }

    /** Put a deck in place of the one that is here. */
    load(deck, file = '') {
        this.stage.endEdit();
        this.context.close();
        Object.assign(this, { deck, file, at: deck.slides[0].id, picked: [], layout: null, past: [], future: [], group: null, clean: true });
        this.refresh();
        this.showName();
        this.stage.focus();
    }

    newDeck() { if (this.mayLeave()) this.load(newDeck(this.prefs.data.master)); }

    async open() {
        const [file] = await showOpenFileDialogAsync(OPENS, false) || [];
        if (file) await this.openFile(file);
    }

    async openFile(file) {
        if (!this.mayLeave()) return false;
        try {
            const { deck, lost } = await readFile(file);
            this.load(deck, file);
            if (lost.length) this.note(`Read without ${lost.join(' and ')}`);
        } catch (e) {
            this.note(`${nameOf(file)} could not be read: ${e.message}`, 'error');
            return false;
        }
        this.remember(file);
        return true;
    }

    remember(file) { this.prefs.set({ recent: [file, ...this.prefs.data.recent.filter((f) => f !== file)].slice(0, 12) }); }

    /** Save as a deck. A file that came from Office is saved beside it: only a deck keeps everything. */
    async save(as = false) {
        let { file } = this;
        if (as || extOf(file) !== 'deck') {
            file = await showSaveFileDialogAsync(SAVES, `${this.name}.deck`);
            if (!file) return false;
            if (!extOf(file)) file += '.deck';
        }
        return this.saveTo(file);
    }

    async saveTo(file) {
        const { changes } = this, own = extOf(file) === 'deck';
        let lost;
        try { lost = await writeFile(file, this.deck); } catch (e) {
            this.note(`${nameOf(file)} could not be written: ${e.message}`, 'error');
            return false;
        }
        if (own) {
            this.file = file;
            this.clean = this.changes === changes;
            this.showName();
            this.remember(file);
        }
        this.note(lost.length ? `Made ${nameOf(file)}, without ${lost.join(', ')}` : own ? 'Saved' : `Made ${nameOf(file)}`);
        return true;
    }

    /** Another format, a copy: 'pptx', 'odp' or 'pdf'. */
    async exportAs(type) {
        this.stage.endEdit();
        const file = await showSaveFileDialogAsync({ pptx: 'PowerPoint|pptx', odp: 'OpenDocument|odp', pdf: 'PDF|pdf' }[type], `${this.name}.${type}`);
        if (!file) return;
        if (type !== 'pdf') return void await this.saveTo(extOf(file) ? file : `${file}.${type}`);
        try {
            await fs.writeFile(file, printPDF(this.deck, this.name));
            this.note(`Made ${nameOf(file)}`);
        } catch (e) { this.note(`The PDF could not be made: ${e.message}`, 'error'); }
    }
}

export const app = new App();
export const started = app.start();
