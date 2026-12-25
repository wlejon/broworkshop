// node.js — the document itself: nodes that never change, and places in them.
//
// A place is one number. Counting from the start of the document, entering a
// node is one, leaving it is one, a character (UTF-16 unit) is one, and an atom
// is one. So <paragraph>ab</paragraph> is 4 long, and between a and b is 2.
//
// The same count makes a document a row of pieces: OPEN(paragraph) a b CLOSE.
// `cut` gives the pieces between two places and `build` makes nodes of a row of
// pieces, and every change to a document is made of these two (steps.js).

import { NODES, fault, isTextblock, isInline, mark, nodeAttrs, sameAttrs, sameMarks } from '/lib/prose/schema.js';

const NONE = [];

export class Node {
    constructor(type, attrs, children, marks, text) {
        this.type = type;
        this.attrs = attrs;
        this.children = children;
        this.marks = marks;
        this.text = text;
        // What is between its edges, and all of it.
        let inside = 0;
        for (const c of children) inside += c.size;
        this.inside = inside;
        this.size = type === 'text' ? text.length : NODES[type].holds === null ? 1 : inside + 2;
        this.starts = null;
    }

    /** The child that `offset`, counted from where the content starts, is before or in: `[index, where it starts]`. Past the last it is their number. */
    childAt(offset) {
        const { children } = this, n = children.length;
        if (n < 24) {
            let i = 0, at = 0;
            while (i < n && at + children[i].size <= offset) at += children[i++].size;
            return [i, at];
        }
        const starts = this.childStarts();
        if (offset >= this.inside) return [n, this.inside];
        let lo = 0, hi = n - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (starts[mid] <= offset) lo = mid;
            else hi = mid - 1;
        }
        return [lo, starts[lo]];
    }

    /** Where each child starts, from where the content does. */
    childStarts() {
        if (this.starts) return this.starts;
        let at = 0;
        return this.starts = this.children.map((c) => {
            at += c.size;
            return at - c.size;
        });
    }

    get isText() { return this.type === 'text'; }
    get isAtom() { return NODES[this.type].holds === null && this.type !== 'text'; }
    get isTextblock() { return isTextblock(this.type); }
    get isInline() { return isInline(this.type); }

    /** All its text: blocks by lines, a break as a line break, atoms by what they say. */
    get textContent() {
        if (this.isText) return this.text;
        if (this.type === 'break') return '\n';
        if (this.type === 'math' || this.type === 'formula') return this.attrs.latex;
        if (this.isAtom) return this.attrs.alt || '';
        return this.children.map((c) => c.textContent).join(this.isTextblock ? '' : this.type === 'row' ? '\t' : '\n');
    }

    copy(children) { return new Node(this.type, this.attrs, children, this.marks, this.text); }
    withMarks(marks) { return sameMarks(marks, this.marks) ? this : new Node(this.type, this.attrs, this.children, marks, this.text); }
    withAttrs(attrs) { return new Node(this.type, nodeAttrs(this.type, { ...this.attrs, ...attrs }), this.children, this.marks, this.text); }
    cutText(from, to) { return from === 0 && to === this.text.length ? this : new Node('text', this.attrs, NONE, this.marks, this.text.slice(from, to)); }

    equals(o) {
        if (this === o) return true;
        return this.type === o.type && this.size === o.size && this.text === o.text && sameAttrs(this.attrs, o.attrs)
            && sameMarks(this.marks, o.marks) && this.children.length === o.children.length
            && this.children.every((c, i) => c.equals(o.children[i]));
    }

    /** Every node inside, `fn(node, pos, parent, index)`; returning false passes over its children. `at` is where its content starts. */
    walk(fn, at = 0) {
        let pos = at;
        for (let i = 0; i < this.children.length; i++) {
            const c = this.children[i];
            if (fn(c, pos, this, i) !== false && c.children.length) c.walk(fn, pos + 1);
            pos += c.size;
        }
    }

    /** As `walk`, over the nodes that touch from..to. */
    between(from, to, fn, at = 0) {
        // From the child before the one `from` is in, which may end just there.
        let [first] = this.childAt(Math.max(0, from - at));
        if (first > 0) first--;
        let pos = at + (first ? this.childStarts()[first] : 0);
        for (let i = first; i < this.children.length && pos <= to; i++) {
            const c = this.children[i], end = pos + c.size;
            if (end >= from && fn(c, pos, this, i) !== false && c.children.length) c.between(from, to, fn, pos + 1);
            pos = end;
        }
    }

    toJSON() {
        const out = { type: this.type }, spec = NODES[this.type].attrs, attrs = {};
        for (const k in this.attrs) if (!sameAttrs(this.attrs[k], spec[k].value)) attrs[k] = this.attrs[k];
        if (Object.keys(attrs).length) out.attrs = attrs;
        if (this.isText) out.text = this.text;
        if (this.marks.length) out.marks = this.marks.map((m) => (Object.keys(m.attrs).length ? { type: m.type, attrs: m.attrs } : { type: m.type }));
        if (this.children.length) out.children = this.children.map((c) => c.toJSON());
        return out;
    }
}

// ── Making nodes ───────────────────────────────────────────────

/** Children in order, with neighbouring texts of the same marks made one. */
export function joined(children) {
    const out = [];
    for (const c of children) {
        const last = out[out.length - 1];
        if (c.isText && !c.text) continue;
        if (last && last.isText && c.isText && sameMarks(last.marks, c.marks)) {
            out[out.length - 1] = new Node('text', last.attrs, NONE, last.marks, last.text + c.text);
        } else out.push(c);
    }
    return out;
}

/** A node: `node('heading', { level: 2 }, 'Title')`; children are nodes, strings, or lists of them. */
export function node(type, attrs, ...children) {
    const kids = joined(children.flat(3).filter((c) => c != null && c !== '').map((c) => (typeof c === 'string' ? text(c) : c)));
    const made = new Node(type, nodeAttrs(type, attrs), kids, NONE, '');
    const wrong = fault(made);
    if (wrong) throw new RangeError(wrong);
    return made;
}

export const text = (string, marks) => new Node('text', {}, NONE, marks || NONE, string);
export const paragraph = (...children) => node('paragraph', null, ...children);

export function fromJSON(json) {
    if (json instanceof Node) return json;
    const marks = (json.marks || NONE).map((m) => mark(m.type, m.attrs));
    const made = new Node(json.type, nodeAttrs(json.type, json.attrs), joined((json.children || NONE).map(fromJSON)), marks, json.text || '');
    const wrong = fault(made);
    if (wrong) throw new RangeError(wrong);
    return made;
}

export const emptyDoc = () => node('doc', null, paragraph());

// ── Pieces ─────────────────────────────────────────────────────

/** The end of a node, as a piece. */
export const CLOSE = { close: true, size: 1 };

/** The start of a node, as a piece. */
export class Open {
    constructor(type, attrs) {
        this.type = type;
        this.attrs = attrs;
        this.size = 1;
    }

    static of(n) { return new Open(n.type, n.attrs); }
    static make(type, attrs) { return new Open(type, nodeAttrs(type, attrs)); }
}

/** The pieces of `from`..`to` in what `n` holds; a node that is wholly in there is one piece. */
export function cut(n, from, to, out = []) {
    let pos = 0;
    for (const c of n.children) {
        const end = pos + c.size;
        if (pos >= to) break;
        if (end > from) {
            if (pos >= from && end <= to) out.push(c);
            else if (c.isText) out.push(c.cutText(Math.max(0, from - pos), Math.min(c.size, to - pos)));
            else {
                if (from <= pos) out.push(Open.of(c));
                cut(c, Math.max(0, from - pos - 1), Math.min(c.inside, to - pos - 1), out);
                if (to >= end) out.push(CLOSE);
            }
        }
        pos = end;
    }
    return out;
}

/** What `of` would be holding `pieces`; throws RangeError when they do not make a document. */
export function build(of, pieces) {
    const stack = [{ type: of.type, attrs: of.attrs, children: [] }];
    const finish = (frame) => {
        const made = new Node(frame.type, frame.attrs, joined(frame.children), NONE, '');
        const wrong = fault(made);
        if (wrong) throw new RangeError(wrong);
        return made;
    };
    for (const p of pieces) {
        if (p === CLOSE) {
            if (stack.length === 1) throw new RangeError('an end without its start');
            const made = finish(stack.pop());
            stack[stack.length - 1].children.push(made);
        } else if (p instanceof Open) stack.push({ type: p.type, attrs: p.attrs, children: [] });
        else stack[stack.length - 1].children.push(p);
    }
    if (stack.length !== 1) throw new RangeError('a start without its end');
    return finish(stack[0]);
}

export const sizeOf = (pieces) => pieces.reduce((n, p) => n + p.size, 0);
export const piecesToJSON = (pieces) => pieces.map((p) => (p === CLOSE ? 0 : p instanceof Open ? { open: p.type, attrs: p.attrs } : p.toJSON()));
export const piecesFromJSON = (list) => list.map((p) => (p === 0 ? CLOSE : p.open ? Open.make(p.open, p.attrs) : fromJSON(p)));

// ── Places ─────────────────────────────────────────────────────

/** Where a position is: the nodes around it, outermost first, and what lies beside it. */
export class Place {
    constructor(doc, pos) {
        if (!(pos >= 0 && pos <= doc.inside)) throw new RangeError(`position ${pos} is outside the document`);
        this.pos = pos;
        // One entry per node it is in: the node, where its content starts, and the index of the child at or after the position.
        this.path = [];
        let n = doc, start = 0;
        for (;;) {
            const [i, offset] = n.childAt(pos - start), at = start + offset;
            this.path.push({ node: n, start, index: i });
            const next = n.children[i];
            // Inside the text, or between children.
            if (!next || at === pos || next.isText) {
                this.textOffset = pos - at;
                break;
            }
            n = next;
            start = at + 1;
        }
        this.depth = this.path.length - 1;
    }

    node(depth = this.depth) { return this.path[depth].node; }
    /** Where the content of the node at `depth` starts, and ends. */
    start(depth = this.depth) { return this.path[depth].start; }
    end(depth = this.depth) { return this.path[depth].start + this.path[depth].node.inside; }
    /** Before and after the node at `depth` (1 or more). */
    before(depth = this.depth) { return this.path[depth].start - 1; }
    after(depth = this.depth) { return this.end(depth) + 1; }
    index(depth = this.depth) { return this.path[depth].index; }

    get parent() { return this.path[this.depth].node; }
    get offset() { return this.pos - this.path[this.depth].start; }
    get nodeAfter() {
        const n = this.parent.children[this.index()];
        return !n ? null : this.textOffset ? n.cutText(this.textOffset, n.size) : n;
    }
    get nodeBefore() {
        const n = this.parent.children[this.index() - (this.textOffset ? 0 : 1)];
        return !n ? null : this.textOffset ? n.cutText(0, this.textOffset) : n;
    }

    /** The depth of the innermost node around it that `test` (a kind, or a function) takes, or -1. */
    find(test) {
        const ok = typeof test === 'string' ? (n) => n.type === test : test;
        for (let d = this.depth; d >= 0; d--) if (ok(this.node(d))) return d;
        return -1;
    }

    /** The depth of the innermost node that holds this and the position `pos`. */
    shared(pos) {
        for (let d = this.depth; d > 0; d--) if (this.start(d) <= pos && this.end(d) >= pos) return d;
        return 0;
    }
}

/** The node that starts at `pos`, or null. */
export function nodeAt(doc, pos) {
    let n = doc, start = 0;
    for (;;) {
        const [i, offset] = n.childAt(pos - start), at = start + offset, next = n.children[i];
        if (!next) return null;
        if (at === pos || next.isText) return at === pos ? next : null;
        n = next;
        start = at + 1;
    }
}

/** Every line of text of the document, or of from..to: `{ node, pos }`, `pos` before it. */
export function textblocks(doc, from = 0, to = doc.inside) {
    const out = [];
    doc.between(from, to, (n, pos) => {
        if (!n.isTextblock) return !n.isInline;
        if (pos + 1 <= to && pos + 1 + n.inside >= from) out.push({ node: n, pos });
        return false;
    });
    return out;
}

/** The text of from..to, with a line for each block; `leaf` stands for an atom in the text, one character. */
export function textBetween(doc, from, to, leaf = '') {
    const lines = [];
    for (const { node: block, pos } of textblocks(doc, from, to)) {
        let line = '', at = pos + 1;
        for (const c of block.children) {
            const a = Math.max(from, at), b = Math.min(to, at + c.size);
            if (a < b) line += c.isText ? c.text.slice(a - at, b - at) : leaf || c.textContent;
            at += c.size;
        }
        lines.push(line);
    }
    return lines.join('\n');
}
