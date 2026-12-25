// An attachment looked at without saving it: PDF, office files, pictures, text
// and mail. It is read by bro alone; nothing in it runs and nothing is fetched
// for it, so what a document only links to stays out.

import { h, clear, fmtBytes } from '/lib/kit/dom.js';
import { BYTES, kindOf, letters, plainOf } from '../words.js';

const ROWS = 300, COLUMNS = 40, LETTERS = 500000;

const plain = (text) => h('pre.page', null, text.length > LETTERS ? text.slice(0, LETTERS) + '\n\n(It goes on: save it to see all.)' : text);

// Pictures a document only names, by a path or an address, are left out of it.
const linked = (value) => !!value && typeof value.image === 'string' && !value.image.startsWith('data:');
function withoutLinked(value) {
    if (Array.isArray(value)) return value.filter((v) => !linked(v)).map(withoutLinked);
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof Date) return value;
    const out = {};
    for (const key of Object.keys(value)) if (key !== 'image' || !linked(value)) out[key] = withoutLinked(value[key]);
    return out;
}

function table(sheet) {
    const rows = Math.min(sheet.rowCount, ROWS), columns = Math.min(sheet.columnCount, COLUMNS), body = h('tbody');
    for (let r = 1; r <= rows; r++) {
        const row = h('tr', null, h('th', null, String(r)));
        for (let c = 1; c <= columns; c++) {
            const cell = sheet.cell(r, c);
            row.appendChild(h('td', { class: typeof cell.value === 'number' ? 'number' : '' }, cell.text));
        }
        body.appendChild(row);
    }
    const more = sheet.rowCount > rows || sheet.columnCount > columns;
    return h('div', null, rows ? h('table', null, body) : h('p.soft', null, 'Empty'),
        more && h('p.soft', null, `The first ${rows} of ${sheet.rowCount} rows and ${columns} of ${sheet.columnCount} columns: save it to see all.`));
}

function workbook(book) {
    const sheets = book.sheets.filter((s) => s.state === 'visible'), at = h('div'), page = h('div.page.sheet');
    const show = (sheet, button) => {
        for (const b of page.querySelectorAll('.tabs button')) b.classList.toggle('chosen', b === button);
        clear(at).appendChild(table(sheet));
    };
    const tabs = sheets.map((sheet) => h('button', { onclick: (e) => show(sheet, e.currentTarget) }, sheet.name));
    page.append(h('div.row.tabs', null, tabs), at);
    if (sheets.length) show(sheets[0], tabs[0]);
    return page;
}

function slides(deck) {
    const words = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : Array.isArray(v) ? v.map(words).join('\n') : !v ? '' : v.runs ? v.runs.map(words).join('') : words(v.text));
    return h('div.page', null, deck.slides.map((slide, i) => h('section.slide', null,
        h('h3', null, `${i + 1}. ${words(slide.title)}`),
        [slide.subtitle, slide.content && (slide.content.text || slide.content)].concat((slide.items || []).map((item) => (item.table ? item.table.map((row) => row.map(words).join('  |  ')).join('\n') : item.text)))
            .map(words).filter(Boolean).map((text) => h('p', null, text)))));
}

export class Preview {
    /** hooks: save(part), tell(text) */
    constructor(root, hooks) {
        this.root = root;
        this.hooks = hooks;
        this.view = null;
        this.url = '';
    }

    get shown() { return !this.root.hidden; }

    close() {
        if (this.view) this.view.close();
        if (this.url) URL.revokeObjectURL(this.url);
        this.view = null;
        this.url = '';
        this.root.hidden = true;
        clear(this.root);
    }

    show(part) {
        this.close();
        const at = h('div.at');
        this.root.append(h('div.row', null, h('b.grow', null, `${part.filename || part.type} (${fmtBytes(part.size)})`),
            h('button#preview-save', { onclick: () => this.hooks.save(part) }, 'Save'), h('button#preview-close.main', { onclick: () => this.close() }, 'Close')), at);
        this.root.hidden = false;
        try {
            if (part.size > BYTES) throw new Error('It is too big to be shown here.');
            this.fill(at, part, kindOf(part));
        } catch (e) {
            clear(at).appendChild(h('p.wrong', null, e.code === 'password' ? 'It needs a password: save it and open it from there.' : `It cannot be shown here. ${e.message}`));
        }
    }

    pdf(at, source) {
        this.view = bro.pdf.view(at, source, { onLink: (url) => this.hooks.tell(`This link leads to ${url}`) });
    }

    fill(at, part, kind) {
        const { content } = part;
        if (kind === 'pdf') return this.pdf(at, content);
        if (kind === 'document') return this.pdf(at, bro.doc.toPDF(withoutLinked(bro.doc.read(content))));
        at.appendChild(this.page(part, kind, content));
    }

    page(part, kind, content) {
        if (kind === 'sheet') return workbook(bro.sheet.open(content));
        if (kind === 'csv') return workbook(bro.sheet.csv(letters(part)));
        if (kind === 'slides') return slides(bro.slides.read(content));
        if (kind === 'picture') {
            this.url = URL.createObjectURL(new Blob([content], { type: part.type }));
            return h('div.page', null, h('img', { src: this.url, alt: part.filename || '' }));
        }
        return plain(plainOf(part, kind));
    }
}
