// actions.js — what the bar, its menus and the keys do. Keys are written as in
// lib/prose keys.js.

import { h } from '/lib/kit/dom.js';
import { ask, menu, swatches, tablePicker } from '/lib/kit/float.js';
import { LAYOUTS, MASTERS, SHAPES, TRANSITIONS, drawSlide, newSlide, relayout, remaster } from '/lib/deck/index.js';
import sky from './examples/sky.js';
import tuning from './examples/tuning.js';

/** Keys that work wherever the focus is. */
export const KEYS = {
    'Ctrl+N': (app) => app.newDeck(),
    'Ctrl+O': (app) => app.open(),
    'Ctrl+S': (app) => app.save(),
    'Ctrl+Shift+S': (app) => app.save(true),
    'Ctrl+P': (app) => app.exportAs('pdf'),
    'Ctrl+M': (app) => app.addSlide(),
    'Ctrl+Z': (app) => app.undo(),
    'Ctrl+Shift+Z': (app) => app.redo(),
    'Ctrl+Y': (app) => app.redo(),
    F5: (app) => app.speaker.start(0),
    'Shift+F5': (app) => app.speaker.start(app.index),
};

const nudge = (dx, dy) => (app) => (app.picked.length ? app.stage.nudge(dx, dy) : dy ? app.step(Math.sign(dy)) : app.step(Math.sign(dx)));

/** Keys for the slide and what is picked on it, while nothing is written in. */
export const PAGE_KEYS = {
    ArrowLeft: nudge(-1, 0), ArrowRight: nudge(1, 0), ArrowUp: nudge(0, -1), ArrowDown: nudge(0, 1),
    'Shift+ArrowLeft': nudge(-10, 0), 'Shift+ArrowRight': nudge(10, 0), 'Shift+ArrowUp': nudge(0, -10), 'Shift+ArrowDown': nudge(0, 10),
    PageUp: (app) => app.step(-1), PageDown: (app) => app.step(1),
    Delete: (app) => (app.picked.length ? app.remove() : app.layout || app.dropSlide()),
    Backspace: (app) => app.remove(),
    Enter: (app) => app.item && app.stage.edit(app.item.id),
    Tab: (app) => nextItem(app, 1), 'Shift+Tab': (app) => nextItem(app, -1),
    'Ctrl+A': (app) => app.pick(app.slide.items.map((i) => i.id)),
    'Ctrl+D': (app) => (app.picked.length ? app.double() : app.layout || app.doubleSlide()),
    'Ctrl+B': (app) => app.picked.length && app.look({ bold: !app.items[0].look?.bold }),
    'Ctrl+I': (app) => app.picked.length && app.look({ italic: !app.items[0].look?.italic }),
    'Ctrl+]': (app) => app.arrange(1), 'Ctrl+[': (app) => app.arrange(-1), 'Ctrl+Shift+]': (app) => app.arrange(1, true), 'Ctrl+Shift+[': (app) => app.arrange(-1, true),
    // With Shift some layouts give the other sign on the key.
    'Ctrl+Shift+}': (app) => app.arrange(1, true), 'Ctrl+Shift+{': (app) => app.arrange(-1, true),
};

function nextItem(app, by) {
    const { items } = app.slide, at = items.findIndex((i) => i.id === app.picked[0]);
    if (items.length) app.pick([items[at < 0 ? (by > 0 ? 0 : items.length - 1) : (at + by + items.length) % items.length].id]);
}

/** What can be put on a slide; `place` leaves only what goes in the layout's place for it. */
export function insertEntries(app, place = false) {
    const { stage } = app, soft = { fill: 'soft', look: { size: 18 } };
    const things = [
        { title: 'Picture...', run: () => app.picture() },
        { title: 'Chart', run: () => { app.insert('figure', { data: 'year,value\n2022,12\n2023,17\n2024,15\n2025,24', spec: { x: 'year', y: 'value', mark: 'bar' } }, 640, 400); app.context.source(app.item); } },
        { title: 'Diagram', run: () => { app.insert('diagram', { text: 'one -> two: leads to\none -> three' }, 560, 340); app.context.source(app.item); } },
        { title: 'Code', run: () => stage.edit(app.insert('code', { text: '', language: 'javascript', look: { size: 18 } }, 640, 300)) },
    ];
    if (place) return [...things, null, tablePicker((rows, columns) => stage.edit(app.insertTable(rows, columns)))];
    return [
        { title: 'Text', run: () => stage.write() }, ...things, null,
        tablePicker((rows, columns) => stage.edit(app.insertTable(rows, columns))), null,
        h('div.swatches', null, Object.entries(SHAPES).map(([name, [title, path]]) => {
            const el = h('button', { 'data-pick': '', title, onclick: () => app.insert('shape', { shape: name, ...soft }, 200, 130), style: 'background: none; border: none; width: 24px; padding: 2px' });
            el.innerHTML = `<svg width="20" height="16"><path d="${path(20, 16)}" fill="#6e6e73"/></svg>`;
            return el;
        })),
        { title: 'Line', run: () => app.insert('line', { x: 480, y: 360, x2: 800, y2: 360, width: 3 }) }, { title: 'Arrow', run: () => app.insert('line', { x: 480, y: 360, x2: 800, y2: 360, width: 3, end: true }) },
    ];
}

const file = (path) => path.split(/[\\/]/).pop();

export const MENUS = {
    file(app) {
        const recent = app.prefs.data.recent.filter((f) => f !== app.file).slice(0, 6), example = (title, make) => ({ title, run: () => { if (app.mayLeave()) app.load(make()); } });
        return [
            { title: 'New', key: 'Ctrl+N', run: () => app.newDeck() }, { title: 'Open...', key: 'Ctrl+O', run: () => app.open() }, { title: 'Save', key: 'Ctrl+S', run: () => app.save() }, { title: 'Save as...', key: 'Ctrl+Shift+S', run: () => app.save(true) }, null,
            { title: 'Make a PDF...', key: 'Ctrl+P', run: () => app.exportAs('pdf') }, { title: 'Make a PowerPoint file...', run: () => app.exportAs('pptx') }, { title: 'Make an OpenDocument file...', run: () => app.exportAs('odp') }, null,
            ...(recent.length ? [...recent.map((f) => ({ title: file(f), run: () => app.openFile(f) })), null] : []),
            example('Example: why the sky is blue', sky), example('Example: twelve notes', tuning),
        ];
    },
    insert: (app) => insertEntries(app),
    newSlide: (app) => [layoutsOf(app, (name) => app.addSlide(name))],
    design(app) {
        const { master } = app.deck, layout = app.layout || app.slide.layout;
        return [
            pictures(MASTERS.map(({ name }) => [name, remaster(app.deck, name), app.slide]), (name) => { app.prefs.set({ master: name }); app.change((d) => remaster(d, name)); }, master.name), null,
            { title: 'Colours and type...', run: () => colorsDialog(app) }, { title: 'Footer, numbers, talk...', run: () => deckDialog(app) }, null,
            app.layout ? { title: 'Back to the slides', key: 'Escape', run: () => app.editLayout(null) } : { title: `Change the layout "${layout}"`, run: () => app.editLayout(layout) },
            { title: `The layout "${layout}" as it was`, off: !LAYOUTS[layout] || JSON.stringify(LAYOUTS[layout]) === JSON.stringify(app.deck.layouts[layout]), run: () => app.change((d) => ({ ...d, layouts: { ...d.layouts, [layout]: structuredClone(LAYOUTS[layout]) } })) },
        ];
    },
    slide(app) {
        const { slide, deck } = app, { colors } = deck.master;
        if (app.layout) return [{ title: 'Back to the slides', key: 'Escape', run: () => app.editLayout(null) }];
        const set = (patch, all = false) => app.change((d) => ({ ...d, slides: d.slides.map((s) => (all || s.id === app.at ? { ...s, ...patch } : s)) }));
        return [
            layoutsOf(app, (name) => app.changeSlide((s) => relayout(deck, s, name)), slide.layout), null,
            ...Object.entries(TRANSITIONS).map(([name, title]) => ({ title: name === 'none' ? 'Comes at once' : title, on: (slide.transition || 'none') === name, run: () => set({ transition: name === 'none' ? undefined : name }) })),
            { title: 'All slides come so', run: () => set({ transition: slide.transition }, true) }, null,
            swatches([null, ...['soft', 'accent', 'ink'].map((k) => [k, colors[k], `Background: ${k}`])], (c) => set({ background: c || undefined })),
            { title: slide.hidden ? 'Show this slide' : 'Leave this slide out', on: !!slide.hidden, run: () => set({ hidden: !slide.hidden || undefined }) },
            { title: 'Copy this slide', key: 'Ctrl+D', run: () => app.doubleSlide() }, { title: 'Delete this slide', off: deck.slides.length === 1, run: () => app.dropSlide() },
        ];
    },
};

/** Slides to choose from as they look: `[name, deck, slide]` each. */
const pictures = (list, pick, now = null) => h('div.looks', null, list.map(([name, deck, slide]) => h('button', { 'data-pick': '', class: name === now ? 'on' : '', onclick: () => pick(name) }, h('div.mini', null, drawSlide(deck, slide, { hints: true })), name)));

const layoutsOf = (app, pick, now) => pictures(Object.keys(app.deck.layouts).map((name) => [name, app.deck, newSlide(app.deck, name)]), pick, now);

export function openMenu(app, button, name) { return menu(button, MENUS[name](app)); }

const HEX = /^#[0-9a-f]{6}$/i;

async function colorsDialog(app) {
    const { master } = app.deck, titles = { ground: 'Ground', ink: 'Text', dim: 'Quiet text', accent: 'Accent', second: 'Second accent', soft: 'Soft ground' };
    const got = await ask('Colours and type', [
        ...Object.entries(titles).map(([name, label]) => ({ name, label, value: master.colors[name], hint: '#rrggbb' })),
        { name: 'title', label: 'Font of titles', value: master.fonts.title }, { name: 'text', label: 'Font of text', value: master.fonts.text }, { name: 'code', label: 'Font of code', value: master.fonts.code },
    ], 'OK', (v) => { const wrong = Object.keys(titles).find((k) => !HEX.test(v[k].trim())); return wrong ? `${titles[wrong]}: a colour is written #rrggbb` : null; });
    if (!got) return;
    const colors = Object.fromEntries(Object.keys(titles).map((k) => [k, got[k].trim().toLowerCase()])), fonts = { title: got.title.trim() || master.fonts.title, text: got.text.trim() || master.fonts.text, code: got.code.trim() || master.fonts.code };
    app.change((d) => ({ ...d, master: { ...d.master, colors, fonts } }));
}

async function deckDialog(app) {
    const { deck } = app;
    const got = await ask('Footer, numbers, talk', [
        { name: 'footer', label: 'Footer', value: deck.master.footer }, { name: 'number', label: 'Slide numbers', kind: 'check', value: deck.master.number },
        { name: 'minutes', label: 'Minutes you have', value: deck.minutes ? String(deck.minutes) : '', hint: 'for the clock while you speak' },
        { name: 'title', label: 'Title of the file', value: deck.title }, { name: 'author', label: 'Author', value: deck.author || app.prefs.data.author },
    ], 'OK', (v) => (v.minutes.trim() && !(Number(v.minutes) > 0) ? 'Minutes are a number' : null));
    if (!got) return;
    app.prefs.set({ author: got.author.trim() });
    app.change((d) => ({ ...d, title: got.title.trim(), author: got.author.trim(), minutes: Number(got.minutes) || 0, master: { ...d.master, footer: got.footer.trim(), number: got.number } }));
}
