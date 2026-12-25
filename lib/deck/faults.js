// faults.js — what an audience would stumble over on a slide: text too small, too
// much of it, too little contrast, things off the edge or over each other.
//
// It looks at the slide as it is drawn (draw.js), on the page, so that a line
// that wraps or a text that does not fit is seen. Each fault says which item it
// is about, for the editor to say it there.

import { H, W, boundsOf, color, isEmpty, nameOf, nodeOf, placed, textOf } from './deck.js';
import { diagramOf, figureOf, isDark } from './draw.js';
import { contrast } from '/lib/diagram/theme.js';

export const LEAST = 18;        // points: smaller is not read from the last row
const SMALLEST = 12;
const WORDS = 75, LINES = 8;    // on one slide, beside the title

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
const count = (string) => [...segmenter.segment(string)].filter((s) => s.isWordLike).length;
const pt = (n) => `${Math.round(n * 10) / 10} pt`;
const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The points of the smallest text in an item, by what it and its runs say. */
function sizesOf(item) {
    const base = item.look?.size || (item.kind === 'code' ? 16 : 18), out = [];
    if (item.doc) {
        nodeOf(item.doc).walk((n) => {
            if (n.isText && n.text.trim() && !n.marks.some((m) => m.type === 'sup' || m.type === 'sub')) out.push(n.marks.find((m) => m.type === 'size')?.attrs.pt || base);
            return true;
        });
    } else if (item.text) out.push(base);
    return out;
}

/** The colours text of an item has. */
function inksOf(deck, item) {
    const c = deck.master.colors, fill = item.kind === 'shape' && color(deck, item.fill), base = color(deck, item.look?.color) || (fill ? (isDark(fill) ? '#ffffff' : '#1d1d1f') : c.ink), out = new Set();
    nodeOf(item.doc).walk((n) => {
        if (n.isText && n.text.trim()) out.add(n.marks.find((m) => m.type === 'color')?.attrs.color || base);
        return true;
    });
    return [...out];
}

/**
 * The faults of a slide: `{ id, fault, severity, what }`, the worst first; `id`
 * is the item's, or null for the whole slide. `el` is the slide as `drawSlide`
 * made it, on the page, at any scale. What an item lists as `fine` is not said.
 */
export function faultsOf(deck, slide, el) {
    const out = [], items = slide.items.map((i) => placed(deck, slide, i)).filter((i) => !isEmpty(i));
    const say = (item, fault, severity, what) => { if (!item?.fine?.includes(fault)) out.push({ id: item?.id ?? null, fault, severity, what }); };
    const ground = color(deck, slide.background) || deck.master.colors.ground, scale = el.getBoundingClientRect().width / W || 1;
    const drawn = (id) => [...el.children].find((c) => c.dataset.id === id);
    const texts = items.filter((i) => i.doc && textOf(i).trim());

    items.forEach((item, n) => {
        const b = boundsOf(item);
        const off = Math.max(-b.x, -b.y, b.x + b.w - W, b.y + b.h - H);
        // A picture may go to the edge and past it on purpose; nothing with words in it may.
        if (b.x >= W || b.y >= H || b.x + b.w <= 0 || b.y + b.h <= 0) say(item, 'off', 'error', 'Not on the slide');
        else if (off > 1 && !['image', 'shape', 'line'].includes(item.kind)) say(item, 'off', 'error', `Goes ${Math.round(off)} px over the edge`);
        else if (off > 1 && item.kind === 'shape' && textOf(item).trim()) say(item, 'off', 'warning', `Goes ${Math.round(off)} px over the edge`);

        const sizes = sizesOf(item), least = Math.min(...sizes), low = item.kind === 'code' ? 14 : item.role ? LEAST : 14;
        if (sizes.length && least < low) say(item, 'small', least < SMALLEST ? 'error' : 'warning', `${pt(least)} is too small to read from the back`);

        const here = drawn(item.id), hold = here?.querySelector('.hold > .prose') || here?.querySelector('.code');
        if (here && hold) {
            const box = here.getBoundingClientRect();
            // The turn of an item turns its rectangle too, so such a one is measured by its layout.
            const high = item.kind === 'code' ? hold.scrollHeight : item.rotate ? hold.offsetHeight : hold.getBoundingClientRect().height / scale, room = item.rotate ? here.offsetHeight : box.height / scale;
            if (high > room + 3) say(item, 'full', 'warning', `The text is ${Math.round(high - room)} px higher than its box`);
            if (item.kind === 'code' && hold.scrollWidth > hold.clientWidth + 2) say(item, 'wide', 'warning', 'Lines go on past the box');
        }

        if (item.doc && textOf(item).trim()) {
            const fill = color(deck, item.fill), under = fill ? null : items.slice(0, n).reverse().find((o) => (o.kind === 'image' || (o.kind === 'shape' && o.fill)) && over(boundsOf(o), b) > b.w * b.h * 0.5);
            if (under?.kind === 'image') say(item, 'contrast', 'note', 'Text over a picture: see that it can be read everywhere');
            else {
                const on = fill || (under && color(deck, under.fill)) || ground, worst = Math.min(...inksOf(deck, item).map((ink) => contrast(ink, on) ?? 21)), large = least >= 24 || (item.look?.bold && least >= 18);
                if (worst < (large ? 3 : 4.5)) say(item, 'contrast', worst < 2.5 ? 'error' : 'warning', `Too little contrast: ${worst.toFixed(1)} to 1, and ${large ? 3 : 4.5} is needed`);
            }
            for (const o of texts) {
                if (o === item || items.indexOf(o) < n || fill || o.fill) continue;
                if (over(boundsOf(o), b) > Math.min(b.w * b.h, o.w * o.h) * 0.12 && overlapOnPage(here, drawn(o.id))) say(o, 'over', 'warning', 'Lies over other text');
            }
        }
        if (['image', 'figure', 'diagram', 'code'].includes(item.kind)) {
            const r = drawn(item.id)?.getBoundingClientRect();
            if (r && texts.some((o) => items.indexOf(o) < n && wordsOn(drawn(o.id)).some((w) => meet(w, r)))) say(item, 'over', 'warning', 'Lies over words');
        }
        if (item.kind === 'image' && !item.alt) say(item, 'alt', 'note', 'Say what the picture shows, for who cannot see it');
        if (item.kind === 'figure' || item.kind === 'diagram') chart(deck, item, say);
    });

    const body = texts.filter((i) => i.role !== 'title'), total = body.reduce((n, i) => n + count(textOf(i)), 0);
    // A table is looked things up in, not read from top to bottom.
    const linesIn = (item) => {
        let n = 0;
        nodeOf(item.doc).walk((x) => {
            if (x.isTextblock && x.inside) n++;
            return x.type !== 'table' && !x.isTextblock;
        });
        return n;
    };
    const lines = Math.max(0, ...body.map(linesIn));
    const longest = body.sort((a, b) => count(textOf(b)) - count(textOf(a)))[0];
    if (total > WORDS) say(longest, 'much', total > WORDS * 1.6 ? 'error' : 'warning', `${total} words on one slide: they will read and not listen. Say it, or put it in the notes`);
    else if (lines > LINES) say(longest, 'much', 'warning', `${lines} lines: more than one takes in at a time`);
    if (slide.layout !== 'Blank' && !nameOf(slide) && slide.items.some((i) => !isEmpty(i))) say(null, 'title', 'note', 'Without a title it cannot be found in a list');
    const rank = { error: 0, warning: 1, note: 2 };
    return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Whether the words of two items are really over each other, not only their boxes. */
function overlapOnPage(a, b) {
    const mine = wordsOn(a), other = wordsOn(b);
    return mine.some((r) => other.some((s) => meet(r, s)));
}

const meet = (r, s) => Math.min(r.right, s.right) - Math.max(r.left, s.left) > 3 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 5;

/** Where the words of a drawn text are, as boxes in the window: its own box can be far larger. */
export function wordsOn(el) {
    const p = el?.querySelector('.hold > .prose');
    if (!p) return [];
    // (The boxes of a range over whole paragraphs would be as wide as the paragraphs.)
    const range = document.createRange(), letters = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), out = [];
    while (letters.nextNode()) {
        range.selectNodeContents(letters.currentNode);
        for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) out.push(r);
    }
    return out;
}

/** What the library that draws it says of a chart or a diagram, and whether its words can be read at this size. */
function chart(deck, item, say) {
    let list;
    try {
        if (item.kind === 'figure') list = figureOf(deck, item).check();
        else {
            const d = diagramOf(deck, item), k = Math.min(item.w / d.width, item.h / d.height), size = (item.options?.size || 13) * k * 0.75;
            if (size < 11) say(item, 'small', 'warning', `Its text is ${pt(size)} here: make it larger, or say less in it`);
            list = d.check();
        }
    } catch (e) { return say(item, 'broken', 'error', e.message); }
    const worst = [...list].find((f) => f.severity !== 'note' && f.fault !== 'text-small' && f.fault !== 'small');
    if (worst) say(item, 'chart', worst.severity, worst.what);
}

/** All of a deck: `[{ slide (its place), faults }]` where there are any. `host` is an element out of sight to draw in. */
export function checkAll(deck, host, draw) {
    const out = [];
    deck.slides.forEach((slide, n) => {
        const el = draw(deck, slide, { number: n + 1 });
        host.append(el);
        const faults = faultsOf(deck, slide, el);
        el.remove();
        if (faults.length) out.push({ slide: n, faults });
    });
    return out;
}
