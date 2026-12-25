// steps.js — changes to a document as values: applied, undone, moved over other
// changes, and sent as JSON.
//
// There are two. A Splice puts pieces (node.js) in the place of others, at one
// or more places at once: typing, splitting (insert CLOSE OPEN), joining (take
// CLOSE OPEN out), wrapping (an OPEN here and a CLOSE there), and changing a
// node's kind or attributes (an OPEN for an OPEN) are all splices, and so all
// are undone and rebased by the same few lines. A Remark changes marks on text
// that stays where it is.

import { sameMarks, mark as makeMark, withMark, withoutMark } from '/lib/prose/schema.js';
import { CLOSE, Node, Open, build, cut, joined, nodeAt, piecesFromJSON, piecesToJSON, sizeOf } from '/lib/prose/node.js';

// ── Maps ───────────────────────────────────────────────────────

/** Where positions go when a step is made. `ranges` are [from, to, the new size], in the old document, in order. */
export class StepMap {
    constructor(ranges) { this.ranges = ranges; }

    /** The place of `pos` after. Where something was put in just there, `side` -1 stays before it and 1 goes after. */
    map(pos, side = 1) {
        let shift = 0;
        for (const [from, to, size] of this.ranges) {
            if (from > pos) break;
            if (pos <= to) {
                const s = from === to ? side : pos === from ? -1 : pos === to ? 1 : side;
                // At the end of one range another may start.
                if (!(s > 0 && pos === to)) return from + shift + (s < 0 ? 0 : size);
            }
            shift += size - (to - from);
        }
        return pos + shift;
    }

    /** Whether what was on both sides of `pos` is gone. */
    gone(pos) { return this.ranges.some(([from, to]) => from < pos && pos < to); }

    get inverse() {
        let shift = 0;
        return new StepMap(this.ranges.map(([from, to, size]) => {
            const out = [from + shift, from + shift + size, to - from];
            shift += size - (to - from);
            return out;
        }));
    }
}

export const STAY = new StepMap([]);

/** Several maps, one after the other. */
export class Mapping {
    constructor(maps = []) { this.maps = maps; }
    map(pos, side = 1) {
        for (const m of this.maps) pos = m.map(pos, side);
        return pos;
    }
    gone(pos, side = 1) {
        for (const m of this.maps) {
            if (m.gone(pos)) return true;
            pos = m.map(pos, side);
        }
        return false;
    }
    get inverse() { return new Mapping(this.maps.map((m) => m.inverse).reverse()); }
}

// ── Steps ──────────────────────────────────────────────────────

export class Splice {
    /** `edits`: [{ from, to, put: pieces }], in order and not overlapping. `still` when each is as long as what it replaces and stands for the same things. */
    constructor(edits, still = false) {
        this.edits = edits;
        this.still = still;
    }

    apply(doc) {
        const pieces = [];
        let at = 0;
        for (const { from, to, put } of this.edits) {
            if (from < at || to < from || to > doc.inside) throw new RangeError(`cannot replace ${from} to ${to}`);
            cut(doc, at, from, pieces);
            for (const p of put) pieces.push(p);
            at = to;
        }
        cut(doc, at, doc.inside, pieces);
        return build(doc, pieces);
    }

    get map() {
        return this.still ? STAY : new StepMap(this.edits.map((e) => [e.from, e.to, sizeOf(e.put)]));
    }

    invert(doc) {
        let shift = 0;
        return new Splice(this.edits.map(({ from, to, put }) => {
            const size = sizeOf(put), out = { from: from + shift, to: from + shift + size, put: cut(doc, from, to) };
            shift += size - (to - from);
            return out;
        }), this.still);
    }

    /**
     * The step as it is after `mapping`, or null when what it changes is gone.
     * What it puts in where the mapping put something in too comes after that
     * (`side` 1) or before it (-1).
     */
    over(mapping, side = 1) {
        const edits = [];
        for (const { from, to, put } of this.edits) {
            const a = mapping.map(from, from === to ? side : 1), b = from === to ? a : Math.max(a, mapping.map(to, -1));
            if (this.still && (b - a !== to - from || mapping.gone(from + 0.5))) return null;
            if (from !== to && a === b && !put.length) continue;
            edits.push({ from: a, to: b, put });
        }
        return edits.length ? new Splice(edits, this.still) : null;
    }

    toJSON() {
        return { splice: this.edits.map((e) => [e.from, e.to, piecesToJSON(e.put)]), ...(this.still ? { still: true } : {}) };
    }
}

export class Remark {
    /** `changes`: [{ from, to, add: [marks], remove: [marks] }]. */
    constructor(changes) { this.changes = changes; }

    apply(doc) {
        let out = doc;
        for (const { from, to, add, remove } of this.changes) {
            if (from < 0 || to < from || to > doc.inside) throw new RangeError(`cannot mark ${from} to ${to}`);
            out = remarked(out, from, to, (marks) => add.reduce(withMark, remove.reduce(withoutMark, marks)));
        }
        return out;
    }

    get map() { return STAY; }
    invert() { return new Remark(this.changes.map((c) => ({ from: c.from, to: c.to, add: c.remove, remove: c.add })).reverse()); }

    over(mapping) {
        const changes = [];
        for (const c of this.changes) {
            const from = mapping.map(c.from, 1), to = mapping.map(c.to, -1);
            if (from < to) changes.push({ ...c, from, to });
        }
        return changes.length ? new Remark(changes) : null;
    }

    toJSON() { return { marks: this.changes }; }
}

function remarked(n, from, to, change) {
    if (n.type === 'code') return n;
    let pos = 0, touched = false;
    const kids = [];
    for (const c of n.children) {
        const end = pos + c.size, a = Math.max(from, pos), b = Math.min(to, end);
        if (a >= b) kids.push(c);
        else if (c.isText) {
            if (a > pos) kids.push(c.cutText(0, a - pos));
            kids.push(c.cutText(a - pos, b - pos).withMarks(change(c.marks)));
            if (b < end) kids.push(c.cutText(b - pos, c.size));
            touched = true;
        } else if (c.isInline) {
            kids.push(c.withMarks(change(c.marks)));
            touched = true;
        } else {
            const made = remarked(c, a - pos - 1, b - pos - 1, change);
            touched = touched || made !== c;
            kids.push(made);
        }
        pos = end;
    }
    return touched ? n.copy(joined(kids)) : n;
}

export function stepFromJSON(json) {
    if (json.splice) return new Splice(json.splice.map(([from, to, put]) => ({ from, to, put: piecesFromJSON(put) })), !!json.still);
    if (json.marks) {
        const marks = (list) => list.map((m) => makeMark(m.type, m.attrs));
        return new Remark(json.marks.map((c) => ({ from: c.from, to: c.to, add: marks(c.add), remove: marks(c.remove) })));
    }
    throw new TypeError('not a step');
}

// ── Transactions ───────────────────────────────────────────────

/**
 * Steps on their way to being made, with the document as each leaves it. Every
 * method takes positions in `this.doc`, the document so far, and gives back the
 * transaction. A step that would break the schema throws and is not in it.
 */
export class Transaction {
    constructor(doc, selection, marks = null) {
        this.before = doc;
        this.doc = doc;
        this.docs = [];
        this.steps = [];
        this.mapping = new Mapping([]);
        this.selection = selection;
        this.marks = marks;     // what the next typed text will have, when not that of the text beside it
        this.meta = {};
    }

    get changed() { return this.steps.length > 0; }

    step(step) {
        const doc = step.apply(this.doc);
        this.docs.push(this.doc);
        this.steps.push(step);
        this.mapping.maps.push(step.map);
        this.doc = doc;
        if (this.selection) this.selection = this.selection.map(doc, step.map);
        this.marks = null;
        return this;
    }

    set(name, value) {
        this.meta[name] = value;
        return this;
    }

    select(selection) {
        this.selection = selection;
        this.marks = null;
        return this;
    }

    withMarks(marks) {
        this.marks = marks;
        return this;
    }

    /** Several edits at once, given in any order: each `[from, to, ...pieces]`. */
    splice(...edits) {
        const list = edits.filter((e) => e[0] !== e[1] || e.length > 2)
            .map(([from, to, ...put]) => ({ from, to, put: put.flat() })).sort((a, b) => a.from - b.from || a.to - b.to);
        return list.length ? this.step(new Splice(list)) : this;
    }

    delete(from, to) { return this.splice([from, to]); }
    insert(pos, ...nodes) { return this.splice([pos, pos, ...nodes]); }

    /** Change the kind or attributes of the node at `pos`, whose content stays. */
    setNode(pos, type, attrs) {
        const n = nodeAt(this.doc, pos);
        const open = Open.make(type, attrs);
        const put = n.isAtom ? new Node(type, open.attrs, [], n.marks, '') : open;
        return this.step(new Splice([{ from: pos, to: pos + 1, put: [put] }], true));
    }

    setAttrs(pos, attrs) {
        const n = nodeAt(this.doc, pos);
        return this.setNode(pos, n.type, { ...n.attrs, ...attrs });
    }

    /** Put marks on from..to and take others off: `add` and `remove` are lists of marks, `remove` may be a test. */
    remark(from, to, add, remove = []) {
        const changes = [], takes = typeof remove === 'function' ? remove : (m) => remove.some((r) => sameMarks([r], [m]));
        this.doc.between(from, to, (n, pos, parent) => {
            if (n.type === 'code') return false;
            if (!n.isInline) return true;
            const a = Math.max(from, pos), b = Math.min(to, pos + n.size);
            if (a >= b) return false;
            const after = add.reduce(withMark, n.marks.filter((m) => !takes(m)));
            if (sameMarks(after, n.marks)) return false;
            const has = (list, m) => list.some((o) => sameMarks([o], [m]));
            changes.push({ from: a, to: b, add: after.filter((m) => !has(n.marks, m)), remove: n.marks.filter((m) => !has(after, m)) });
            return false;
        });
        return changes.length ? this.step(new Remark(changes)) : this;
    }

    /** Wrap the blocks in from..to, which lie side by side, in nodes given outermost first as Open pieces. */
    wrap(from, to, ...opens) { return this.splice([from, from, ...opens], [to, to, ...opens.map(() => CLOSE)]); }
}
