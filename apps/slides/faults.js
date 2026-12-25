// faults.js — what can be done at once about what is wrong (lib/deck faults.js),
// asked for at the thing itself.

import { menu } from '/lib/kit/float.js';
import { H, LEAST, W, boundsOf, placed } from '/lib/deck/index.js';

/** A text's JSON with each size that runs have of their own changed. */
function resized(doc, fn) {
    const go = (n) => ({
        ...n, ...(n.children ? { children: n.children.map(go) } : {}),
        ...(n.marks ? { marks: n.marks.map((m) => (m.type === 'size' ? { ...m, attrs: { pt: fn(m.attrs.pt) } } : m)) } : {}),
    });
    return go(doc);
}

/** An item with its text at least so large. */
const atLeast = (pt) => (i, p) => ({ look: { ...i.look, size: Math.max(pt, p.look?.size || 0) }, ...(i.doc ? { doc: resized(i.doc, (v) => Math.max(pt, v)) } : {}) });
const smaller = (i, p) => {
    const size = p.look?.size || 18, k = Math.max(0.6, (size - 2) / size);
    return { look: { ...i.look, size: Math.round(size * k) }, ...(i.doc ? { doc: resized(i.doc, (v) => Math.round(v * k)) } : {}) };
};

function inside(i, p) {
    const b = boundsOf(p), dx = Math.max(0, -b.x) - Math.max(0, b.x + b.w - W), dy = Math.max(0, -b.y) - Math.max(0, b.y + b.h - H);
    return { x: Math.round(p.x + dx), y: Math.round(p.y + dy), w: p.w, h: p.h, ...(p.kind === 'line' ? { x2: Math.round(p.x2 + dx), y2: Math.round(p.y2 + dy), w: undefined, h: undefined } : {}) };
}

/** By fault: what is offered, each a title and the change of the item, or what is run. */
const HELP = {
    small: (app, item) => (item.kind === 'figure' || item.kind === 'diagram' ? [] : [[`Make it ${item.kind === 'text' && item.role ? LEAST : 14} pt`, atLeast(item.kind === 'text' && item.role ? LEAST : 14)]]),
    off: () => [['Bring it onto the slide', inside]],
    full: (app, item) => [['Make the text smaller', smaller], ...(item.y + item.h < H - 40 ? [['Make the box higher', (i, p) => ({ x: p.x, y: p.y, w: p.w, h: Math.min(H - 30 - p.y, Math.round(p.h * 1.3)) })]] : [])],
    wide: () => [['Make the text smaller', smaller]],
    contrast: () => [['Take the plain text colour', (i) => ({
        look: { ...i.look, color: undefined }, ...(i.doc ? { doc: plain(i.doc) } : {}),
    })]],
    alt: (app) => [['Say what it shows...', () => app.context.describe()]],
    broken: (app, item) => [['Change it...', () => app.context.source(item)]],
    chart: (app, item) => [['Change it...', () => app.context.source(item)]],
};

const plain = (n) => ({ ...n, ...(n.children ? { children: n.children.map(plain) } : {}), ...(n.marks ? { marks: n.marks.filter((m) => m.type !== 'color') } : {}) });
const RUNS = new Set(['alt', 'broken', 'chart']);

/** The menu at a fault's dot. */
export function faultMenu(app, fault, anchor) {
    // The dot is drawn anew when its item is picked.
    const rect = anchor.getBoundingClientRect();
    if (app.stage.editing) app.stage.endEdit();
    const given = app.slide.items.find((i) => i.id === fault.id);
    if (!given) return;
    app.pick([fault.id]);
    const item = placed(app.deck, app.slide, given), at = { getBoundingClientRect: () => rect, contains: () => false };
    const help = (HELP[fault.fault]?.(app, item) || []).map(([title, act]) => ({
        title, run: () => (RUNS.has(fault.fault) ? act() : app.set((i) => act(i, item), null, false, [fault.id])),
    }));
    menu(at, [...help, ...(help.length ? [null] : []), { title: 'It is meant so', run: () => app.set((i) => ({ fine: [...(i.fine || []), fault.fault] }), null, false, [fault.id]) }]);
}
