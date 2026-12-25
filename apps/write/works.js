// works.js — the dialogs of a long document: the works it cites, what it refers
// to, its index entries, and how it is numbered and in which style it cites.

import { STYLES, cleaned, dateOf, findSources, idOf, nameOf, readSources, shortOf, styleName } from '/lib/cite/index.js';
import { ask } from '/lib/kit/float.js';
import { LANGUAGES } from './book.js';
import { choose } from './widgets.js';

const fs = require('fs').promises;

const TYPES = [['article-journal', 'Article in a journal'], ['book', 'Book'], ['chapter', 'Chapter of a book'], ['paper-conference', 'Paper at a conference'], ['thesis', 'Thesis'], ['report', 'Report'], ['webpage', 'Web page'], ['document', 'Something else']];
const NEW = Symbol('new'), FILE = Symbol('file');

// ── Works ──────────────────────────────────────────────────────

const peopleText = (list = []) => list.map((n) => (n.literal ? `{${n.literal}}` : [[n['dropping-particle'], n['non-dropping-particle'], n.family].filter(Boolean).join(' '), n.suffix, n.given].filter(Boolean).join(', '))).join('; ');
const peopleOf = (string) => string.split(';').map((s) => s.trim()).filter(Boolean).map(nameOf).filter(Boolean);
const dateText = (d) => (d?.['date-parts']?.[0] ? d['date-parts'].map((p) => p.map((n, i) => (i ? String(n).padStart(2, '0') : n)).join('-')).join('/') : d?.literal || '');

/** Write a new work, or change `item`; gives its id, or null. */
export async function workDialog(app, item = null) {
    const now = item || { type: 'article-journal' }, known = TYPES.some(([t]) => t === now.type);
    const got = await ask(item ? 'Work' : 'New work', [
        { name: 'type', label: 'Kind', kind: 'choice', choices: known ? TYPES : [...TYPES, [now.type, now.type]], value: now.type },
        { name: 'author', label: 'Authors', value: peopleText(now.author), hint: 'Last, First; Last, First' },
        { name: 'title', label: 'Title', value: now.title || '' },
        { name: 'issued', label: 'Year or date', value: dateText(now.issued), hint: '2024 or 2024-03-05' },
        { name: 'container-title', label: 'In', value: now['container-title'] || '', hint: 'journal, book or site' },
        { name: 'editor', label: 'Editors', value: peopleText(now.editor) },
        { name: 'volume', label: 'Volume', value: String(now.volume ?? '') },
        { name: 'issue', label: 'Issue', value: String(now.issue ?? '') },
        { name: 'page', label: 'Pages', value: String(now.page ?? '') },
        { name: 'publisher', label: 'Publisher', value: now.publisher || '' },
        { name: 'address', label: 'DOI or address', value: now.DOI || now.URL || '' },
    ], 'OK', (v) => (v.title.trim() || v.author.trim() ? null : 'A work has a title or an author'));
    if (!got) return null;
    const made = { ...now, type: got.type };
    const set = (name, value) => {
        if (value === '' || value === null || value?.length === 0) delete made[name];
        else made[name] = value;
    };
    set('author', peopleOf(got.author));
    set('editor', peopleOf(got.editor));
    set('issued', dateOf(got.issued));
    for (const k of ['title', 'container-title', 'volume', 'issue', 'page', 'publisher']) set(k, got[k].trim());
    const address = got.address.trim(), doi = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\S+)$/i.exec(address);
    set('DOI', doi ? doi[1] : '');
    if (address !== (now.DOI || now.URL || '')) set('URL', doi ? '' : address);
    return keep(app, cleaned(made));
}

/** Put a work among those of the document, in place of the one of its id. */
function keep(app, item) {
    const { references } = app.settings;
    if (!item.id) item.id = idOf(item, new Set(references.map((r) => r.id)));
    const there = references.some((r) => r.id === item.id);
    app.setSettings({ references: there ? references.map((r) => (r.id === item.id ? item : r)) : [...references, item] });
    return item.id;
}

/** Take in the works of a file's text; one that is there already is replaced. Gives how many there were. */
export function takeWorks(app, string) {
    const { items, problems } = readSources(string);
    if (!items.length) throw new Error(problems[0] || 'it has no works in it');
    const references = [...app.settings.references], taken = new Set(references.map((r) => r.id));
    for (const item of items) {
        const at = references.findIndex((r) => r.id === item.id), same = at >= 0 && String(references[at].title || '').toLowerCase() === String(item.title || '').toLowerCase();
        if (same) references[at] = item;
        else {
            // Another work of the same name gets one of its own.
            const made = at < 0 ? item : { ...item, id: idOf(item, taken) };
            taken.add(made.id);
            references.push(made);
        }
    }
    app.setSettings({ references });
    return items.length;
}

export async function worksFromFile(app) {
    const [file] = await showOpenFileDialogAsync('Works|bib;ris;json', false) || [];
    if (!file) return;
    try {
        const n = takeWorks(app, await fs.readFile(file, 'utf8'));
        app.note(n === 1 ? 'One work' : `${n} works`);
    } catch (e) { app.note(`${file.split(/[\\/]/).pop()} could not be read: ${e.message}`, 'error'); }
}

/** Choose one of the works, or make one; gives its id, or null. */
export async function pickWork(app, title = 'Citation') {
    for (;;) {
        const { references } = app.settings;
        const got = await choose(title, {
            hint: 'Author, year or title', none: references.length ? 'No work has these words' : 'No works yet: write one, or read a file (BibTeX, RIS, CSL-JSON)',
            find: (query) => findSources(references, query).map((item) => {
                const { who, when, title: words } = shortOf(item), name = [who, when].filter(Boolean).join(', ');
                return { value: item.id, title: name || words, sub: name ? words : '' };
            }),
            extra: [{ value: NEW, title: 'New work...' }, { value: FILE, title: 'From a file...' }],
        });
        if (got === FILE) await worksFromFile(app);
        else if (got !== NEW) return got;
        else {
            const id = await workDialog(app);
            if (id) return id;
        }
    }
}

export async function citeDialog(app) {
    const id = await pickWork(app);
    if (id) app.ed.run('cite', [{ id }]);
    app.ed.focus();
}

/** The works of the document, each to be changed. */
export async function worksDialog(app) {
    for (;;) {
        const id = await pickWork(app, 'Works'), item = app.settings.references.find((r) => r.id === id);
        if (!item) return app.ed.focus();
        await workDialog(app, item);
    }
}

// ── References ─────────────────────────────────────────────────

const KINDS = { heading: 'Heading', figure: 'Figure', table: 'Table', formula: 'Formula' };

export async function referDialog(app) {
    const list = app.book().targets().map(({ pos, type, label, name }) => {
        const title = /\d/.test(label) || type === 'heading' ? label : KINDS[type];
        return { value: pos, title, sub: name === title ? '' : name };
    });
    const pos = await choose('Cross reference', {
        hint: 'Number or words', none: list.length ? 'Nothing has these words' : 'Headings, figures, tables and formulas can be referred to: there are none yet',
        find: (query) => {
            const words = query.toLowerCase().split(/\s+/).filter(Boolean);
            return list.filter((t) => words.every((w) => `${t.title} ${t.sub}`.toLowerCase().includes(w)));
        },
    });
    if (pos !== null) app.ed.run('refer', pos, 'number');
    app.ed.focus();
}

export async function entryDialog(app) {
    const { session, selection: sel } = app.ed, words = sel.type === 'text' && !sel.empty ? session.text(sel.from, sel.to).replace(/\s+/g, ' ').trim() : '';
    const got = await ask('Index entry', [{ name: 'term', label: 'Under', value: words }, { name: 'sub', label: 'and there under', value: '', hint: 'nothing, or a part of it' }], 'OK', (v) => (v.term.trim() ? null : 'Under which word?'));
    if (got) app.ed.run('entry', got.term.trim(), got.sub.trim());
    app.ed.focus();
}

// ── The book ───────────────────────────────────────────────────

export async function bookDialog(app) {
    const { settings } = app, own = !STYLES[settings.citeStyle];
    const got = await ask('Numbers, language, citations', [
        { name: 'numbers', label: 'Number the headings', kind: 'check', value: settings.numbers },
        { name: 'floats', label: 'Fill the page before a figure that needs the next', kind: 'check', value: settings.floats },
        { name: 'author', label: 'Author', value: settings.author },
        { name: 'language', label: 'Language', kind: 'choice', choices: LANGUAGES, value: settings.language },
        { name: 'citeStyle', label: 'Citations', kind: 'choice', value: own ? 'own' : settings.citeStyle, choices: [...Object.keys(STYLES).map((s) => [s, styleName(s)]), ...(own ? [['own', styleName(settings.citeStyle)]] : []), ['file', 'Another style (.csl)...']] },
    ]);
    if (!got) return;
    const { citeStyle, ...rest } = got;
    app.setSettings({ ...rest, author: rest.author.trim(), ...(STYLES[citeStyle] ? { citeStyle } : {}) });
    if (citeStyle === 'file') await styleFromFile(app);
}

async function styleFromFile(app) {
    const [file] = await showOpenFileDialogAsync('Citation styles|csl;xml', false) || [];
    if (!file) return;
    try {
        const style = await fs.readFile(file, 'utf8');
        app.note(`Citations are in the style ${styleName(style)}`);
        app.setSettings({ citeStyle: style });
    } catch (e) { app.note(`${file.split(/[\\/]/).pop()} could not be read: ${e.message}`, 'error'); }
}
