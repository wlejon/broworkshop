// measure.js — how high the blocks of a document are, and where a page may end in them.
//
// A top block is a list of units that no page's end cuts: a line, a row of a
// table, a picture, a line of a table of contents. It is measured once, and
// again when its node is another one or `drop` says so. A unit is
//
//     { top, ink, bottom, at, ok, keep, ends, breaks, head, row, inside, notes }
//
// `top`, `ink` and `bottom` in px from the block's top: the space above the
// words is between `top` and `ink`, and is dropped where a page begins because
// the one before was full. `at` is how far into the block it starts, a number or
// a function (finding where a line starts takes time, and few are asked). `ok`: a
// page may begin with it; `keep`: it stays with the next one; `ends`: the page
// ends after it; `breaks`: a page begins with it; `head`: how high the header of
// its table is, shown again on a page that begins with it; `row`: which line of a
// listing it is; `inside`: it goes on in something with a line at its side.

import { Grid } from '/lib/prose/index.js';

const AHEAD = 64;       // blocks measured with one question

export function notesIn(node) {
    const out = [];
    node.walk((n) => {
        if (n.type === 'note') out.push(n.attrs.text);
        return true;
    });
    return out;
}

export class Measure {
    /** `breaks(node)`: whether a new page begins with it because of its style. */
    constructor(view, breaks) {
        this.view = view;
        this.breaks = breaks;
        this.clear();
    }

    clear() {
        this.made = new WeakMap();
        this.edges = new Map();
    }

    drop(part) { this.made.delete(part); }

    /** What is known of a top block: `{ node, units, box, height }`, `height` with the space after it. */
    known(part) {
        const m = this.made.get(part);
        return m && m.node === part.node ? m : null;
    }

    /**
     * What is known of the top block `parts[i]`, which is measured first when it has
     * to be. Asking the page where text is takes as long for one line as for many,
     * so the plain lines of text after it are asked for with it.
     */
    of(parts, i) {
        const known = this.known(parts[i]), list = [];
        if (known) return known;
        for (let k = i; k < parts.length && list.length < AHEAD && isPlain(parts[k]) && !this.known(parts[k]); k++) list.push(parts[k]);
        if (list.length < 2) return this.take(parts[i]);
        const rects = this.rectsOf(list);
        let n = 0;
        for (const part of list) {
            const box = part.dom.getBoundingClientRect(), own = [];
            while (n < rects.length && rects[n].top + rects[n].height / 2 < box.bottom) own.push(rects[n++]);
            this.take(part, box, own);
        }
        return this.known(parts[i]);
    }

    /** Where the text of blocks one after another is, from above to below. */
    rectsOf(list) {
        const range = document.createRange(), last = list[list.length - 1].dom;
        range.setStartBefore(list[0].dom);
        range.setEndAfter(last);
        // The boxes of the blocks themselves are first.
        let boxes = 1;
        for (let el = list[0].dom; el !== last; el = el.nextElementSibling) boxes++;
        return [...range.getClientRects()].slice(boxes);
    }

    /** Take the gaps out of the blocks that are to be measured: in a line that has changed they are not where it wraps. Floats among them go back to their place. */
    close() {
        const { view } = this, { doc } = view.session, { kids } = view.root;
        const afloat = view.floats.filter((f) => {
            const part = kids[doc.childAt(f.pos)[0]];
            return part && this.known(part);
        });
        if (afloat.length !== view.floats.length) view.setFloats(afloat);
        const stay = view.gaps.filter((g) => {
            const [i, start] = doc.childAt(g.pos);
            return !kids[i] || (start === g.pos && !g.row) || this.known(kids[i]);
        });
        if (stay.length !== view.gaps.length) view.setGaps(stay);
    }

    /** Whether a block is no more as high as it was measured. The lines around the cells of a table that is cut are others. */
    stale(part) {
        const gaps = [...part.dom.querySelectorAll('[data-gap]')].reduce((sum, g) => sum + g.getBoundingClientRect().height, 0);
        return Math.abs(part.dom.getBoundingClientRect().height - gaps - this.known(part).box) > (part.node.type === 'table' ? 3 : 0.75);
    }

    /** Measure a block; `rects` is where its text is when that was asked for already. */
    take(part, box = part.dom.getBoundingClientRect(), rects = null) {
        const units = this.unitsOf(part, 0, (y) => y - box.top, rects);
        const made = { node: part.node, units, box: box.height, height: box.height + this.edge(part).margin };
        this.made.set(part, made);
        return made;
    }

    /** The padding of an element and the margin under it; alike for all lines of text that look alike. */
    edge({ node, dom }) {
        const { id, ...looks } = node.attrs, key = node.type === 'paragraph' || node.type === 'heading' ? `${node.type}${dom.parentNode.tagName}${JSON.stringify(looks)}` : null;
        let out = key && this.edges.get(key);
        if (out) return out;
        const s = getComputedStyle(dom), n = (name) => parseFloat(s[name]) || 0;
        out = { top: n('paddingTop') + n('borderTopWidth'), bottom: n('paddingBottom') + n('borderBottomWidth'), margin: n('marginBottom') };
        if (key) this.edges.set(key, out);
        return out;
    }

    // ── Units ──

    unitsOf(part, at, flat, rects = null) {
        const { node, dom } = part;
        if (node.type === 'table') return this.rowsOf(part, at, flat);
        if (node.type === 'listing' && dom.children.length) return this.listed(dom, at, flat);
        if (part.runs && node.type !== 'figure') return this.linesOf(part, at, flat, rects);
        if (!part.kids) return [this.whole(dom, at, flat, { ends: node.type === 'pageBreak', notes: notesIn(node) })];
        const out = [];
        let inner = at + 1;
        part.kids.forEach((kid, i) => {
            const units = this.unitsOf(kid, inner, flat);
            // Before the first line of a list is before the list.
            if (i === 0 && units.length) units[0].at = at;
            out.push(...units);
            inner += kid.node.size;
        });
        if (node.type === 'quote') for (const u of out.slice(1)) u.inside = true;
        return out;
    }

    whole(el, at, flat, more) {
        const r = el.getBoundingClientRect(), top = flat(r.top);
        return { top, ink: top, bottom: top + r.height, at, ok: true, keep: false, ends: false, breaks: false, head: 0, row: 0, inside: false, notes: [], ...more };
    }

    listed(dom, at, flat) {
        return [...dom.children].filter((c) => !c.hasAttribute('data-gap')).map((c, row) => this.whole(c, at, flat, { row, keep: c.hasAttribute('data-keep') }));
    }

    rowsOf(part, at, flat) {
        const grid = Grid.of(part.node), out = [], caption = [...part.dom.children].find((c) => c.tagName === 'CAPTION');
        if (caption) out.push(this.whole(caption, at, flat, { keep: true }));
        let inner = at + 1, head = 0;
        part.kids.forEach((row, y) => {
            const joined = grid.cells.some((c) => c.top < y && c.bottom > y), header = y === 0 && part.kids.length > 1 && isHeader(row.node);
            const u = this.whole(row.dom, y || caption ? inner : at, flat, { ok: !joined, keep: header, head, notes: notesIn(row.node) });
            if (header) head = u.bottom - u.top;
            out.push(u);
            inner += row.node.size;
        });
        return out;
    }

    linesOf(part, at, flat, rects) {
        const { node, dom } = part, edge = this.edge(part), whole = this.whole(dom, at, flat, { keep: node.type === 'heading', breaks: this.breaks(node), notes: notesIn(node) });
        whole.ink = whole.top + edge.top;
        whole.bottom -= edge.bottom;
        if (node.type === 'heading') return [whole];
        const lines = linesAt(rects || this.textRects(part), flat), n = lines.length;
        // Two lines stay together at the start and at the end.
        if (n < 4) return [whole];
        const starts = [];
        const startOf = (i) => at + 1 + (starts[i] ??= this.lineStart(part, lines[i].top - whole.top));
        // The line is higher than its letters; a page ends between two of them.
        return lines.map((l, i) => {
            const top = i ? (lines[i - 1].bottom + l.top) / 2 : whole.ink;
            return {
                ...whole, top: i ? top : whole.top, ink: top, bottom: i < n - 1 ? (l.bottom + lines[i + 1].top) / 2 : whole.bottom,
                at: i ? () => startOf(i) : at, ok: i !== 1 && i !== n - 1, breaks: !i && whole.breaks, notes: whole.notes.length ? notesOn(part, l, flat) : [],
            };
        });
    }

    /** Where the text of a line of text and the atoms in it are; there are no gaps in it. */
    textRects(part) {
        const out = [];
        if (!part.runs.length) return out;
        const range = document.createRange();
        range.selectNodeContents(part.hold);
        if (part.filler) range.setEndBefore(part.filler);
        if (part.runs.some((r) => r.kind === 'text')) out.push(...range.getClientRects());
        // Each atom by itself: it can be all there is, or higher than the text it is among.
        for (const run of part.runs) if (run.kind === 'atom') out.push(...run.dom.getClientRects());
        return out;
    }

    /** How far into its text the line of a part starts whose letters begin `top` px under the part's top, with gaps in it or without. */
    lineStart(part, top) {
        const box = part.dom.getBoundingClientRect(), range = document.createRange();
        const gaps = part.runs.filter((r) => r.kind === 'gap').map((r) => r.dom.getBoundingClientRect());
        const flat = (y) => y - box.top - gaps.reduce((sum, g) => sum + (g.top < y - 0.5 ? g.height : 0), 0);
        const middle = (n) => {
            const run = part.runs.find((r) => n < r.start + r.size);
            if (run.kind === 'text') {
                range.setStart(run.dom, n - run.start);
                range.setEnd(run.dom, n - run.start + 1);
            }
            const r = [...(run.kind === 'text' ? range : run.dom).getClientRects()].find((x) => x.height);
            return r ? flat(r.top) + r.height / 2 : -Infinity;
        };
        let low = 0, high = part.node.inside - 1;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (middle(mid) >= top) high = mid;
            else low = mid + 1;
        }
        return low;
    }
}

/** A line of text with nothing but text in it. */
const isPlain = ({ node, runs }) => (node.type === 'paragraph' || node.type === 'heading') && node.inside > 0 && runs.every((r) => r.kind === 'text');

/** The lines that boxes of letters and atoms are on. */
function linesAt(rects, flat) {
    const lines = [], spans = [...rects].filter((r) => r.height).map((r) => [flat(r.top), flat(r.top) + r.height]).sort((a, b) => a[0] - b[0]);
    for (const [top, bottom] of spans) {
        const last = lines[lines.length - 1];
        // What lies beside the middle of the line is on it, whatever its size.
        if (last && (top + bottom) / 2 < last.bottom) {
            last.bottom = Math.max(last.bottom, bottom);
            last.top = Math.min(last.top, top);
        } else lines.push({ top, bottom });
    }
    return lines;
}

/** A first row that is a table's header. */
export const isHeader = (row) => row.children.length > 0 && row.children.every((c) => c.attrs.header && c.attrs.rowspan === 1);

function notesOn(part, line, flat) {
    const out = [];
    for (const run of part.runs) {
        if (run.kind !== 'atom' || run.node.type !== 'note') continue;
        const r = run.dom.getBoundingClientRect(), y = flat(r.top) + r.height / 2;
        if (y >= line.top - 1 && y <= line.bottom + 1) out.push(run.node.attrs.text);
    }
    return out;
}
