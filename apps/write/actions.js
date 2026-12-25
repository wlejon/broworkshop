// actions.js — what the bar, its menus and the keys do. A key is written as in
// lib/prose keys.js, whose own keys go on working in the text.

import { keyFor } from '/lib/prose/index.js';
import { ask, menu, swatches } from '/lib/kit/float.js';
import { CHART, DIAGRAM } from './figures.js';
import { SIZES, styleOf } from './paper.js';
import { openSource } from './source.js';
import { tablePicker } from './widgets.js';
import { bookDialog, citeDialog, entryDialog, referDialog, worksDialog } from './works.js';

const MM = 72 / 25.4;
const INKS = [null, '#1d1d1f', '#6e6e73', '#b3261e', '#b45f06', '#11734b', '#0a66c2', '#6a3fb5'];
const MARKERS = [null, '#fff1a8', '#c9f0d0', '#cfe5ff', '#ffd6d6', '#e8dcff'];
export const FILLS = [null, '#f5f5f7', '#fff6d6', '#e3f4e6', '#e2eefb', '#fbe4e4'];

/** Keys of the app, wherever the focus is. */
export const KEYS = {
    'Ctrl+N': (app) => app.newDocument(),
    'Ctrl+O': (app) => app.open(),
    'Ctrl+S': (app) => app.save(),
    'Ctrl+Shift+S': (app) => app.save(true),
    'Ctrl+P': (app) => app.pdf(),
    'Ctrl+F': (app) => app.findBar.open(),
    'Ctrl+H': (app) => app.findBar.open(true),
    'Ctrl+K': (app) => app.context.editLink(),
    'Ctrl+Alt+M': (app) => app.margin.add(),
    F7: (app) => app.spelling.next(),
};

const command = (app, title, name, ...args) => ({
    title, key: keyFor(name, ...args), off: !app.ed.can(name, ...args), run: () => { app.ed.run(name, ...args); app.ed.focus(); },
});

const listKind = (app) => {
    const { block, doc } = app.ed.session;
    if (!block) return null;
    let kind = null;
    doc.between(block.pos, block.pos + 1, (n, pos) => {
        if (n.type === 'list' && pos < block.pos && pos + n.size > block.pos) kind = n.attrs.kind;
        return !n.isTextblock;
    });
    return kind;
};

export const MENUS = {
    file(app) {
        const recent = app.prefs.data.recent.filter((f) => f !== app.file).slice(0, 6);
        return [
            { title: 'New', key: 'Ctrl+N', run: () => app.newDocument() },
            { title: 'Open...', key: 'Ctrl+O', run: () => app.open() },
            { title: 'Save', key: 'Ctrl+S', run: () => app.save() },
            { title: 'Save as...', key: 'Ctrl+Shift+S', run: () => app.save(true) },
            { title: 'Make a PDF...', key: 'Ctrl+P', run: () => app.pdf() },
            { title: 'Make an EPUB...', run: () => app.epub() },
            null,
            { title: 'Page, header and footer...', run: () => pageDialog(app) },
            { title: 'Numbers, language, citations...', run: () => bookDialog(app) },
            ...(recent.length ? [null, ...recent.map((f) => ({ title: f.split(/[\\/]/).pop(), run: () => app.openFile(f) }))] : []),
        ];
    },
    style(app) {
        const { block } = app.ed.session, now = styleOf(block?.node), heading = app.settings.numbers && block?.node.type === 'heading';
        return [
            ...[...Object.keys(app.settings.looks).filter((n) => n !== 'Caption'), 'Code'].map((name) => ({
                title: name, on: name === now, key: /^Heading (\d)$/.test(name) ? keyFor('heading', Number(name.slice(8))) : name === 'Normal' ? keyFor('paragraph') : '', run: () => app.style(name),
            })),
            null,
            ...(heading ? [{ title: 'Without a number', on: !block.node.attrs.numbered, run: () => { app.ed.run('setAttrs', { numbered: !block.node.attrs.numbered }, block.pos); app.ed.focus(); } }] : []),
            { title: 'Change styles...', run: () => app.stylesPane.toggle(true) },
        ];
    },
    text(app) {
        const { session } = app.ed, on = session.activeMarks, mark = (type, attrs) => { session.run(attrs ? 'setMark' : 'unsetMark', type, attrs); app.ed.focus(); };
        return [
            ...[['Strikethrough', 'strike'], ['Code', 'code'], ['Superscript', 'sup'], ['Subscript', 'sub']].map(([title, name]) => ({ ...command(app, title, name), on: name in on })),
            null, swatches(INKS, (c) => mark('color', c && { color: c })), swatches(MARKERS, (c) => mark('highlight', c && { color: c })), null,
            { title: 'Font and size...', run: () => fontDialog(app) },
            command(app, 'As plain text', 'clearMarks'),
        ];
    },
    lists(app) {
        const kind = listKind(app);
        return [
            { ...command(app, 'Bullets', 'bullets'), on: kind === 'bullet' }, { ...command(app, 'Numbers', 'numbers'), on: kind === 'number' }, { ...command(app, 'Tasks', 'tasks'), on: kind === 'task' },
            ...(kind === 'number' ? [null, ...[['1, 2, 3', '1'], ['a, b, c', 'a'], ['A, B, C', 'A'], ['i, ii, iii', 'i'], ['I, II, III', 'I']].map(([t, f]) => command(app, t, 'numbers', f))] : []),
            null, command(app, 'Further in', 'indent'), command(app, 'Further out', 'outdent'),
        ];
    },
    align(app) {
        const now = app.ed.session.block?.node.attrs.align;
        return [
            ...['left', 'center', 'right', 'justify'].map((side) => ({ ...command(app, { left: 'Left', center: 'Middle', right: 'Right', justify: 'Both edges' }[side], 'align', side), on: now === side })),
            null, command(app, 'Right to left', 'direction', 'rtl'), command(app, 'Left to right', 'direction', 'ltr'),
        ];
    },
    insert(app) {
        const { ed } = app, listed = new Set(app.book().of('listing').map((i) => i.node.attrs.kind));
        const drawn = (source) => () => {
            if (!ed.run('figure', { source })) return;
            app.context.pickLast('figure');
            openSource(app);
        };
        // A book has one of each.
        const listing = (title, kind) => ({ ...command(app, title, 'listing', { kind }), off: listed.has(kind) || !ed.can('listing', { kind }) });
        return [
            tablePicker((rows, columns) => { ed.run('table', rows, columns); ed.focus(); }), null,
            { title: 'Picture...', run: () => app.picture() },
            { title: 'Chart', run: drawn(CHART) }, { title: 'Diagram', run: drawn(DIAGRAM) },
            { title: 'Link...', key: 'Ctrl+K', run: () => app.context.editLink() },
            { title: 'Footnote', run: () => { ed.run('note', ''); app.context.enter(); } },
            { title: 'Formula', run: () => { if (ed.run('formula', '')) app.context.pickLast('formula'); } },
            { title: 'Formula in the line', run: () => { if (ed.run('math', '')) app.context.pickLast('math'); } },
            command(app, 'Quote', 'quote'), command(app, 'Line across', 'rule'), command(app, 'Page break', 'pageBreak'), null,
            { title: 'References and lists', more: [{ title: 'Cross reference...', run: () => referDialog(app) }, { title: 'Citation...', run: () => citeDialog(app) }, { title: 'Index entry...', run: () => entryDialog(app) },
            { title: 'Works...', off: !app.settings.references.length, run: () => worksDialog(app) }, null,
            listing('Contents', 'contents'), listing('List of figures', 'figures'), listing('List of tables', 'tables'), listing('Index', 'index'), listing('Works cited', 'sources')] },
        ];
    },
    review(app) {
        const { session } = app.ed, changes = session.changes().length;
        return [
            { title: 'Comment', key: 'Ctrl+Alt+M', run: () => app.margin.add() },
            null,
            { title: session.tracking ? 'Stop tracking changes' : 'Track changes', on: session.tracking, run: () => session.setTracking(!session.tracking) },
            { title: 'Next change', off: !changes, run: () => app.nextChange() },
            { ...command(app, 'Accept all changes', 'acceptAll'), off: !changes }, { ...command(app, 'Reject all changes', 'rejectAll'), off: !changes },
            { title: 'Compare with a file...', run: () => app.compare() },
            null, ...app.spelling.entries(), null,
            { title: 'Your name...', run: () => nameDialog(app) },
        ];
    },
};

export function openMenu(app, button, name) { return menu(button, MENUS[name](app)); }

export async function pageDialog(app) {
    const { settings } = app, m = settings.page.margin, mm = (v) => Math.round(v / MM * 10) / 10, own = Array.isArray(settings.page.size);
    const got = await ask('Page', [
        { name: 'size', label: 'Paper', kind: 'choice', choices: [...Object.keys(SIZES), ...(own ? ['As it is'] : [])], value: own ? 'As it is' : settings.page.size },
        { name: 'landscape', label: 'On its side', kind: 'check', value: settings.page.landscape },
        { name: 'margin', label: 'Margins, mm', kind: 'numbers', names: ['top', 'right', 'bottom', 'left'], value: { top: mm(m.top), right: mm(m.right), bottom: mm(m.bottom), left: mm(m.left) } },
        { name: 'title', label: 'Title', value: settings.title },
        { name: 'header', label: 'Header', value: settings.header, hint: 'left | middle | right' },
        { name: 'footer', label: 'Footer', value: settings.footer, hint: '{page} of {pages}, {title}, {chapter}, {date}' },
        { name: 'firstPage', label: 'On the first page too', kind: 'check', value: settings.firstPage },
    ]);
    if (!got) return;
    // A margin that was not touched stays exactly what it was.
    const margin = Object.fromEntries(Object.entries(got.margin).map(([side, v]) => [side, v === mm(m[side]) ? m[side] : v * MM]));
    app.setSettings({
        page: { size: got.size === 'As it is' ? settings.page.size : got.size, landscape: got.landscape, margin },
        title: got.title.trim(), header: got.header, footer: got.footer, firstPage: got.firstPage,
    });
}

async function fontDialog(app) {
    const { session } = app.ed, on = session.activeMarks;
    const got = await ask('Font', [
        { name: 'family', label: 'Font', value: on.font?.family || '', hint: 'as the style has it' },
        { name: 'pt', label: 'Size', value: String(on.size?.pt || ''), hint: 'as the style has it' },
    ]);
    if (!got) return;
    const family = got.family.trim(), pt = Number(got.pt);
    session.run(family ? 'setMark' : 'unsetMark', 'font', family ? { family } : undefined);
    session.run(pt > 0 ? 'setMark' : 'unsetMark', 'size', pt > 0 ? { pt } : undefined);
    app.ed.focus();
}

async function nameDialog(app) {
    const got = await ask('Your name', [{ name: 'author', label: 'On comments and changes', value: app.ed.session.author }]);
    if (got?.author.trim()) app.setAuthor(got.author.trim());
}
