// selection.js — what is selected: text between two places, one node (a picture,
// a formula, a rule), or a block of table cells.
//
// `anchor` is where it was begun and `head` where it goes on from; for a node
// they are its two sides, and for cells the places before the first cell
// pressed and the last. `from` and `to` are in order.

import { Place, nodeAt } from '/lib/prose/node.js';
import { NODES } from '/lib/prose/schema.js';
import { gridAt } from '/lib/prose/grid.js';

export class Selection {
    constructor(type, anchor, head = anchor) {
        this.type = type;
        this.anchor = anchor;
        this.head = head;
    }

    static text(anchor, head = anchor) { return new Selection('text', anchor, head); }
    static node(doc, pos) { return new Selection('node', pos, pos + nodeAt(doc, pos).size); }
    static cells(anchor, head = anchor) { return new Selection('cells', anchor, head); }

    get from() { return Math.min(this.anchor, this.head); }
    get to() { return Math.max(this.anchor, this.head); }
    get empty() { return this.type === 'text' && this.anchor === this.head; }

    /** The node that is selected, or null. */
    node(doc) { return this.type === 'node' ? nodeAt(doc, this.from) : null; }

    /** The stretches it is made of, [from, to] each: one, or one for the content of each cell. */
    ranges(doc) {
        if (this.type !== 'cells') return [[this.from, this.to]];
        const { grid, start } = gridAt(doc, this.anchor);
        return grid.cellsIn(grid.rectOf(this.anchor - start, this.head - start))
            .map((at) => [start + at + 1, start + at + nodeAt(doc, start + at).size - 1]);
    }

    /** It after a step, in the document that made. */
    map(doc, map) {
        const anchor = map.map(this.anchor, 1), head = map.map(this.head, 1);
        if (this.type === 'text') return settle(doc, new Selection('text', anchor, head));
        const n = nodeAt(doc, anchor), lost = map.gone(this.anchor + 0.5);
        if (this.type === 'node' && n && !n.isText && !lost) return new Selection('node', anchor, anchor + n.size);
        if (this.type === 'cells' && !lost && n?.type === 'cell' && nodeAt(doc, head)?.type === 'cell' && sameTable(doc, anchor, head)) {
            return Selection.cells(anchor, head);
        }
        return near(doc, Math.min(anchor, doc.inside));
    }

    equals(o) { return !!o && this.type === o.type && this.anchor === o.anchor && this.head === o.head; }
    toJSON() { return { type: this.type, anchor: this.anchor, head: this.head }; }
}

const sameTable = (doc, a, b) => gridAt(doc, a)?.pos === gridAt(doc, b)?.pos;

/** The selection made right for `doc`: both ends in lines of text. */
export function settle(doc, sel) {
    const inText = (pos) => pos >= 0 && pos <= doc.inside && new Place(doc, pos).parent.isTextblock;
    if (sel.type !== 'text') {
        const n = nodeAt(doc, sel.from), cells = sel.type === 'cells';
        return n && (!cells || (n.type === 'cell' && nodeAt(doc, sel.to)?.type === 'cell')) ? sel : near(doc, sel.from);
    }
    const a = inText(sel.anchor), h = inText(sel.head);
    if (a && h) return sel;
    if (sel.empty) return near(doc, sel.head);
    const back = sel.anchor <= sel.head;
    const anchor = a ? sel.anchor : caretBeside(doc, sel.anchor, back ? 1 : -1) ?? caretBeside(doc, sel.anchor, back ? -1 : 1);
    const head = h ? sel.head : caretBeside(doc, sel.head, back ? -1 : 1) ?? caretBeside(doc, sel.head, back ? 1 : -1);
    return anchor === null || head === null ? near(doc, sel.from) : Selection.text(anchor, head);
}

/** The nearest place for a caret at or past `pos` going `dir`, or null. */
export function caretBeside(doc, pos, dir) {
    pos = Math.max(0, Math.min(doc.inside, pos));
    if (new Place(doc, pos).parent.isTextblock) return pos;
    let found = null;
    doc.walk((n, at) => {
        if (dir > 0 && found !== null) return false;
        if (!n.isTextblock) return !n.isInline;
        if (dir > 0 && at >= pos) found = at + 1;
        if (dir < 0 && at + n.size <= pos) found = at + 1 + n.inside;
        return false;
    });
    return found;
}

/** What is best selected at `pos`: the caret there, or in the nearest line of text (`dir` first), or an atom when there is none. */
export function near(doc, pos, dir = 1) {
    const at = caretBeside(doc, pos, dir) ?? caretBeside(doc, pos, -dir);
    if (at !== null) return Selection.text(at);
    let atom = null;
    doc.walk((n, p) => {
        if (atom === null && n.isAtom) atom = p;
        return atom === null;
    });
    return Selection.node(doc, atom ?? 0);
}

/**
 * What the caret comes to going `dir` from `pos`, which is at the edge of its
 * line: the next line of text, or an atom, picture or code on the way, whole.
 */
export function beyond(doc, pos, dir) {
    const place = new Place(doc, pos);
    let found = null;
    const edge = place.depth === 0 ? pos : dir > 0 ? place.after() : place.before();
    doc.walk((n, at) => {
        if (dir > 0 && found) return false;
        const past = dir > 0 ? at >= edge : at + n.size <= edge;
        if (n.isInline) return false;
        if (past && (NODES[n.type].holds === null || n.type === 'figure' || n.type === 'code')) {
            found = Selection.node(doc, at);
            return false;
        }
        if (n.isTextblock) {
            if (past) found = Selection.text(dir > 0 ? at + 1 : at + 1 + n.inside);
            return false;
        }
        return true;
    });
    return found;
}

export function selectionFromJSON(doc, json) { return settle(doc, new Selection(json.type, json.anchor, json.head)); }
