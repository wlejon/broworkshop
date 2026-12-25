// deck.js — a presentation as a value: slides of items, the layouts that say
// where things go, and the master that says how they look.
//
// A slide is 1280 by 720 CSS px, at 96 to the inch; sizes of text are points.
// An item is { id, kind, x, y, w, h, rotate, ... }; one with a `role` that has
// no place of its own is where its layout has that role. Colours are CSS
// colours or the names of the master's (ink, dim, accent, second, soft, ground).
// Nothing here is changed in place: every change gives another deck, and what it
// left alone is the same object.
//
//   text     doc (JSON of lib/prose), look, fill, line
//   shape    the same, and shape (shapes.js)
//   line     x, y to x2, y2; line, start, end
//   image    src, alt, fit
//   figure   data (CSV or rows), spec (of lib/figure; `layers`: [[mark, options]])
//   diagram  text and options (of lib/diagram)
//   code     text, language, look, focus (['1-3', '7'])

import { fromJSON } from '/lib/prose/index.js';

export const W = 1280, H = 720;
export const KINDS = ['text', 'shape', 'line', 'image', 'figure', 'diagram', 'code'];

const SANS = "'Segoe UI', 'Helvetica Neue', 'Noto Sans', system-ui, sans-serif", SERIF = "Georgia, 'Noto Serif', 'Times New Roman', serif";
const MONO = "'Cascadia Mono', 'SF Mono', Consolas, 'DejaVu Sans Mono', monospace";

const master = (name, colors, fonts = {}, items = []) => ({ name, colors, fonts: { title: SANS, text: SANS, code: MONO, ...fonts }, items, footer: '', number: true });

export const MASTERS = [
    master('Paper', { ground: '#ffffff', ink: '#1d1d1f', dim: '#5f6368', accent: '#0a66c2', second: '#c2410c', soft: '#eef2f7' }),
    master('Night', { ground: '#12151c', ink: '#f1f3f7', dim: '#a4acba', accent: '#7ab8ff', second: '#ffb26b', soft: '#222834' }),
    master('Sand', { ground: '#f7f1e6', ink: '#2c2419', dim: '#6d5f4b', accent: '#8a3b12', second: '#1f6f63', soft: '#ebe0cc' }, { title: SERIF, text: SERIF }),
    master('Board', { ground: '#17352c', ink: '#f3f6ec', dim: '#b4c8bb', accent: '#ffd479', second: '#9fd8ff', soft: '#24493d' }, {},
        [{ id: 'edge', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 12, h: H, fill: 'accent' }]),
];

const spot = (role, x, y, w, h, size, look = {}, hint = role === 'title' ? 'Title' : 'Text') => ({ id: role, kind: 'text', role, x, y, w, h, look: { size, ...look }, hint });
const HEAD = spot('title', 80, 44, 1120, 92, 34, { valign: 'bottom', bold: true, font: 'title', line: 1.12 });
const object = (x, y, w, h) => ({ id: 'object', kind: 'object', role: 'object', x, y, w, h, hint: 'Picture, chart, diagram or code' });

export const LAYOUTS = {
    Title: { items: [
        spot('title', 80, 164, 1120, 208, 54, { valign: 'bottom', bold: true, font: 'title', line: 1.1 }), spot('text', 80, 400, 1120, 110, 24, { color: 'dim' }, 'Who, where and when'),
    ] },
    Section: { items: [
        { id: 'bar', kind: 'shape', shape: 'rect', x: 80, y: 244, w: 72, h: 8, fill: 'accent' },
        spot('title', 80, 270, 1120, 120, 44, { valign: 'top', bold: true, font: 'title', line: 1.1 }), spot('text', 80, 400, 1000, 110, 24, { color: 'dim' }),
    ] },
    'Title and text': { items: [HEAD, spot('text', 80, 160, 1120, 480, 24)] },
    'Two columns': { items: [HEAD, spot('text', 80, 160, 540, 480, 22), spot('second', 660, 160, 540, 480, 22)] },
    'Text and object': { items: [HEAD, spot('text', 80, 160, 450, 480, 22), object(570, 160, 630, 480)] },
    Object: { items: [HEAD, object(80, 160, 1120, 480)] },
    'Title only': { items: [HEAD] },
    Statement: { items: [spot('title', 140, 150, 1000, 420, 44, { align: 'center', valign: 'middle', bold: true, font: 'title', line: 1.2 }, 'One sentence')] },
    Blank: { items: [] },
};

export const TRANSITIONS = { none: 'None', fade: 'Fade', push: 'Push', cover: 'Cover', move: 'Move what is on both' };
export const BUILDS = { appear: 'Appear', fade: 'Fade in', rise: 'Rise', wipe: 'Wipe', grow: 'Grow' };

// ── Making ─────────────────────────────────────────────────────

const para = (string) => ({ type: 'paragraph', ...(string ? { children: [{ type: 'text', text: string }] } : {}) });

/** A text's document from a string, a paragraph for each line. */
export const words = (string = '') => ({ type: 'doc', children: String(string).split('\n').map(para) });

const nodes = new WeakMap();
/** The node (lib/prose) of a document's JSON. */
export function nodeOf(doc) {
    let n = nodes.get(doc);
    if (!n) nodes.set(doc, n = fromJSON(doc));
    return n;
}

export const textOf = (item) => (item?.doc ? nodeOf(item.doc).textContent : item?.text || '');
export const isEmpty = (item) => item.kind === 'text' && !nodeOf(item.doc).children.some((c) => c.type !== 'paragraph' || c.inside);

/** Whether a text is a table and nothing else. */
export const isTable = ({ doc }) => doc?.children?.length === 1 && doc.children[0].type === 'table';

/** An id not among `taken`, which are items. */
export function freshId(kind, taken) {
    const has = new Set(taken.map((i) => i.id));
    let n = 1;
    while (has.has(`${kind}${n}`)) n++;
    return `${kind}${n}`;
}

let count = 0;
const slideId = () => `s${Date.now().toString(36)}${(count++).toString(36)}`;

/** A slide of a layout, its texts empty or as `say` has them by role (strings or documents). */
export function newSlide(deck, layout = 'Title and text', say = {}, more = {}) {
    const { items } = deck.layouts[layout] || { items: [] };
    return {
        id: slideId(), layout, notes: '', builds: [],
        items: items.filter((i) => i.role && i.kind === 'text').map((i) => ({ id: i.role, kind: 'text', role: i.role, doc: typeof say[i.role] === 'object' ? say[i.role] : words(say[i.role]) })), ...more,
    };
}

export function newDeck(name = 'Paper') {
    const deck = { format: 'bro-deck', version: 1, title: '', author: '', minutes: 0, master: structuredClone(MASTERS.find((m) => m.name === name) || MASTERS[0]), layouts: structuredClone(LAYOUTS), slides: [] };
    return { ...deck, slides: [newSlide(deck, 'Title')] };
}

// ── Reading ────────────────────────────────────────────────────

export const color = (deck, c) => (c && deck.master.colors[c]) || c || null;
export const slideOf = (deck, id) => deck.slides.find((s) => s.id === id);

/** An item with what its layout says of its role filled in. */
export function placed(deck, slide, item) {
    if (!item.role) return item;
    const spots = deck.layouts[slide.layout]?.items || [], own = spots.find((s) => s.role === item.role);
    if (!own) return item;
    const { id, kind, look, ...place } = own;
    return { ...place, ...item, look: { ...look, ...item.look } };
}

/** The box of an item, a line's too. */
export function boxOf(i) {
    if (i.kind !== 'line') return { x: i.x, y: i.y, w: i.w, h: i.h };
    return { x: Math.min(i.x, i.x2), y: Math.min(i.y, i.y2), w: Math.abs(i.x2 - i.x), h: Math.abs(i.y2 - i.y) };
}

/** The box around an item that is turned. */
export function boundsOf(i) {
    const b = boxOf(i);
    if (!i.rotate) return b;
    const a = i.rotate * Math.PI / 180, w = Math.abs(b.w * Math.cos(a)) + Math.abs(b.h * Math.sin(a)), h = Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a));
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
}

/** What a slide is called: its title, or what it says first. */
export function nameOf(slide) {
    const title = slide.items.find((i) => i.role === 'title') || slide.items.find((i) => i.doc && textOf(i).trim());
    return textOf(title).split('\n')[0].trim();
}

/** The parts of a text that come one after the other: blocks, and the items of a list. */
export const partsOf = (doc) => nodeOf(doc).children.flatMap((c) => (c.type === 'list' ? c.children : [c]));

/** How many parts an item can be built by. */
export const partCount = (item) => (item.kind === 'code' ? (item.focus || []).length : item.doc ? partsOf(item.doc).length : 0);

/**
 * What a slide's builds do, a list for each click: `{ id, how, part }`, `part`
 * null for the whole. The slide begins at step 0, before the first of them.
 */
export function stepsOf(slide) {
    const out = [];
    for (const b of slide.builds || []) {
        const item = slide.items.find((i) => i.id === b.id);
        if (!item) continue;
        const n = b.by === 'part' ? partCount(item) : 0;
        for (let part = n ? 0 : null; part === null || part < n; part++) {
            const one = { id: b.id, how: b.how, part };
            if (b.with && out.length && !part) out[out.length - 1].push(one);
            else out.push([one]);
            if (part === null) break;
        }
    }
    return out;
}

// ── Changing ───────────────────────────────────────────────────

export const setSlide = (deck, id, change) => ({ ...deck, slides: deck.slides.map((s) => (s.id === id ? { ...s, ...(typeof change === 'function' ? change(s) : change) } : s)) });

/** Change items of a slide by id; `change` is fields, or a function of the item that gives them. */
export const setItems = (slide, ids, change) => ({
    ...slide, items: slide.items.map((i) => {
        if (!ids.includes(i.id)) return i;
        const next = { ...i, ...(typeof change === 'function' ? change(i) : change) };
        for (const k in next) if (next[k] === undefined) delete next[k];
        return next;
    }),
});

export const addItem = (slide, item) => ({ ...slide, items: [...slide.items, item] });

/** Take items away, with their builds. */
export const dropItems = (slide, ids) => ({ ...slide, items: slide.items.filter((i) => !ids.includes(i.id)), builds: (slide.builds || []).filter((b) => !ids.includes(b.id)) });

/** The slide in another layout: what has a role there goes to its place, the rest stays where it was. */
export function relayout(deck, slide, layout) {
    const spots = deck.layouts[layout].items.filter((i) => i.role), old = deck.layouts[slide.layout]?.items || [], used = new Set();
    const items = [];
    for (const i of slide.items) {
        if (i.role && spots.some((s) => s.role === i.role)) {
            used.add(i.role);
            items.push(i);
        } else if (!i.role) items.push(i);
        else if (!isEmpty(i)) {
            const { role, ...rest } = i, { look, ...place } = placed(deck, slide, i);
            items.push({ ...rest, x: place.x, y: place.y, w: place.w, h: place.h, look: { ...old.find((s) => s.role === role)?.look, ...i.look } });
        }
    }
    const empty = spots.filter((s) => s.kind === 'text' && !used.has(s.role)).map((s) => {
        const id = items.some((i) => i.id === s.role) ? freshId(s.role, items) : s.role;
        return { id, kind: 'text', role: s.role, doc: words() };
    });
    return { ...slide, layout, items: [...empty, ...items] };
}

/** Another master. Its colours and type; the footer and the number stay as they were. */
export const remaster = (deck, name) => ({ ...deck, master: { ...structuredClone(MASTERS.find((m) => m.name === name)), footer: deck.master.footer, number: deck.master.number } });

/** A copy of a slide. Its items keep their ids, so that 'move' knows them again. */
export const copySlide = (slide) => ({ ...slide, id: slideId() });

// ── Files ──────────────────────────────────────────────────────

/** A deck from its file's text; throws in words when it is none. */
export function parseDeck(string) {
    let deck;
    try { deck = JSON.parse(string); } catch { throw new Error('it is not a deck'); }
    const wrong = checkDeck(deck);
    if (wrong) throw new Error(wrong);
    return deck;
}

export const writeDeck = (deck) => JSON.stringify(deck, null, 1);

/** What is wrong with a deck as data, in a sentence, or null. */
export function checkDeck(deck) {
    if (deck?.format !== 'bro-deck' || !Array.isArray(deck.slides)) return 'it is not a deck';
    if (deck.version !== 1) return `it is of version ${deck.version}, and this reads version 1`;
    if (!deck.master?.colors?.ground || !deck.layouts) return 'it has no master';
    const seen = new Set();
    for (const [n, slide] of deck.slides.entries()) {
        const at = `slide ${n + 1}`, ids = new Set();
        if (!slide.id || seen.has(slide.id)) return `${at}: its id is missing or another slide's`;
        seen.add(slide.id);
        for (const i of slide.items || []) {
            if (!i.id || ids.has(i.id)) return `${at}: two items are called ${i.id}`;
            ids.add(i.id);
            if (!KINDS.includes(i.kind)) return `${at}: ${i.id} is of no known kind: ${i.kind}`;
            const p = placed(deck, slide, i);
            if (![p.x, p.y, ...(i.kind === 'line' ? [p.x2, p.y2] : [p.w, p.h])].every(Number.isFinite)) return `${at}: ${i.id} has no place`;
            if (i.kind === 'text' && !i.doc) return `${at}: ${i.id} has no text`;
            if (i.doc) try { nodeOf(i.doc); } catch (e) { return `${at}: ${i.id}: ${e.message}`; }
        }
        for (const b of slide.builds || []) if (!ids.has(b.id)) return `${at}: ${b.id} is built and not there`;
    }
    return null;
}
