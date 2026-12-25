// edit.js — the edits commands are made of: deleting any stretch, putting
// content in at any place, and wrapping and unwrapping blocks. Each takes a
// transaction and adds to it.

import { CLOSE, Open, Place, cut, node, nodeAt, paragraph, sizeOf, text, textblocks } from '/lib/prose/node.js';
import { MARKS, NODES, mayHold, sameMark } from '/lib/prose/schema.js';
import { Selection, caretBeside, near } from '/lib/prose/selection.js';

/** The innermost node around a place that keeps edits in, as the position its content starts at; 0 for the document. */
function cage(place) {
    const d = place.find((n) => NODES[n.type].isolates);
    return d < 0 ? 0 : place.start(d);
}

// ── Deleting ───────────────────────────────────────────────────

/** Edits that take out all that lies wholly in a..b, and what that leaves empty. Cells stay, empty. */
function sweep(doc, a, b) {
    const out = [];
    const visit = (parent, start) => {
        const mine = [];
        let all = true, pos = start;
        for (const c of parent.children) {
            const end = pos + c.size, from = Math.max(a, pos), to = Math.min(b, end);
            if (from >= to) all = false;
            else if (c.type === 'row') visit(c, pos + 1);
            else if (c.type === 'cell') {
                if (visit(c, pos + 1)) mine.push([pos + 1, end - 1, paragraph()]);
            } else if (from === pos && to === end) mine.push([pos, end]);
            else if (c.isTextblock || c.isInline) {
                const inner = c.isInline ? [from, to] : [Math.max(from, pos + 1), Math.min(to, end - 1)];
                if (inner[0] < inner[1]) mine.push(inner);
                all = false;
            } else if (visit(c, pos + 1)) mine.push([pos, end]);
            else all = false;
            pos = end;
        }
        const whole = all && parent.type !== 'row' && parent.type !== 'table';
        if (!whole) out.push(...mine);
        return whole;
    };
    return visit(doc, 0) ? [[0, doc.inside, paragraph()]] : out;
}

/** Take from..to out and join what is left of its first and last line. */
export function deleteRange(tr, from, to) {
    if (from >= to) return tr;
    const { doc } = tr, p = new Place(doc, from), q = new Place(doc, to);
    if (p.start() === q.start()) {
        const all = p.parent.inside === to - from && NODES[p.parent.type].min;
        return tr.splice([from, to, ...(all ? [paragraph()] : [])]);
    }
    if (cage(p) !== cage(q) || !p.parent.isTextblock || !q.parent.isTextblock) return tr.splice(...sweep(doc, from, to));

    // What the last line was in goes on: levels it had more of are closed or opened again behind it.
    const s = p.shared(to), more = (q.depth - s) - (p.depth - s), after = q.after();
    const second = [after, after];
    if (more < 0) second.push(...Array(-more).fill(CLOSE));
    for (let d = q.depth - 1; d >= q.depth - more; d--) {
        if (q.index(d) + 1 < q.node(d).children.length) {
            for (let up = q.depth - more; up <= d; up++) second.push(Open.of(q.node(up)));
            break;
        }
        second[1]++;
    }
    const takesOver = p.offset === 0 && to < q.end() && p.parent.type !== q.parent.type;
    try {
        tr.splice([from, to], second);
    } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        tr.splice([from, p.end(), ...cut(doc, to, q.end())], ...sweep(doc, p.after(), after));
    }
    return takesOver ? tr.setNode(p.before(), q.parent.type, q.parent.attrs) : tr;
}

/** Take out what is selected; true when there was something. The caret is left where it was. */
export function deleteSelection(tr) {
    const { selection: sel, doc } = tr;
    if (sel.empty) return false;
    if (sel.type === 'cells') {
        const ranges = sel.ranges(doc);
        tr.splice(...ranges.map(([a, b]) => [a, b, paragraph()]));
        tr.select(near(tr.doc, ranges[0][0]));
        return true;
    }
    const at = new Place(doc, sel.from);
    if (sel.type === 'node' && !nodeAt(doc, sel.from).isInline) {
        const alone = at.parent.children.length === 1;
        tr.splice([sel.from, sel.to, ...(alone ? [paragraph()] : [])]);
    } else deleteRange(tr, sel.from, sel.to);
    tr.select(near(tr.doc, Math.min(sel.from, tr.doc.inside)));
    return true;
}

// ── Putting in ─────────────────────────────────────────────────

/** Put nodes, all inline or all blocks, in the place of the selection, and the caret after them. */
export function insertNodes(tr, nodes) {
    deleteSelection(tr);
    if (!nodes.length) return tr;
    const pos = tr.selection.head, place = new Place(tr.doc, pos), line = place.parent;
    if (!line.isTextblock) {
        tr.insert(pos, ...nodes.filter((n) => mayHold(line.type, n.type)));
        return tr.select(near(tr.doc, tr.mapping.maps.at(-1).map(pos), -1));
    }
    if (line.type === 'code') return insertText(tr, nodes.map((n) => n.textContent).join('\n'));
    if (nodes[0].isInline) {
        const put = nodes.filter((n) => mayHold(line.type, n.type));
        tr.insert(pos, ...put);
        return tr.select(Selection.text(pos + sizeOf(put)));
    }
    if (nodes.length === 1 && nodes[0].type === 'paragraph') return insertNodes(tr, nodes[0].children);

    const first = nodes[0], last = nodes[nodes.length - 1], up = place.depth - 1;
    if (!line.inside && line.type !== 'figure') {
        // In place of an empty line; in place of an empty item when they are items themselves.
        const asItems = nodes.length === 1 && first.type === 'list' && place.node(up).type === 'item' && place.node(up).children.length === 1;
        const at = asItems ? up : place.depth;
        tr.splice([place.before(at), place.after(at), ...(asItems ? first.children : nodes)]);
        return endAt(tr, place.before(at) + sizeOf(asItems ? first.children : nodes), last);
    }
    const joinsFirst = first.type === 'paragraph', joinsLast = last.type === 'paragraph' && nodes.length > 1;
    if (!joinsFirst && !joinsLast && place.offset === 0) {
        tr.insert(place.before(), ...nodes);
        return endAt(tr, place.before() + sizeOf(nodes), last);
    }
    if (!joinsLast && pos === place.end()) {
        const rest = joinsFirst ? nodes.slice(1) : nodes, head = joinsFirst ? first.children : [];
        tr.splice([pos, pos, ...head], [place.after(), place.after(), ...rest]);
        return endAt(tr, place.after() + sizeOf(head) + sizeOf(rest), last);
    }
    const pieces = [
        ...(joinsFirst ? first.children : []), CLOSE,
        ...nodes.slice(joinsFirst ? 1 : 0, joinsLast ? -1 : undefined),
        ...(joinsLast ? [Open.of(last), ...last.children] : [Open.make('paragraph')]),
    ];
    tr.insert(pos, ...pieces);
    return tr.select(Selection.text(pos + sizeOf(pieces)));
}

/** The caret at the end of what ends at `pos`; past an atom there is always a line to go on in. */
function endAt(tr, pos, last) {
    if (last.isAtom || last.type === 'table') {
        const next = caretBeside(tr.doc, pos, 1);
        if (next === null || new Place(tr.doc, pos).nodeAfter === null) {
            tr.insert(pos, paragraph());
            return tr.select(Selection.text(pos + 1));
        }
        return tr.select(Selection.text(next));
    }
    return tr.select(near(tr.doc, pos, -1));
}

/** Put text in the place of the selection, with `marks` or those of the text it goes on from. */
export function insertText(tr, string, marks = tr.marks || marksAt(tr.doc, tr.selection)) {
    deleteSelection(tr);
    const pos = tr.selection.head, { parent } = new Place(tr.doc, pos);
    if (!parent.isTextblock || !string) return tr;
    tr.insert(pos, text(string, parent.type === 'code' ? [] : marks));
    return tr.select(Selection.text(pos + string.length));
}

/** The marks typing has at the start of a selection: of the text before it that goes on, or at the start of a line of the text after. */
export function marksAt(doc, sel) {
    const place = new Place(doc, sel.from);
    if (!place.parent.isTextblock) return [];
    const { nodeBefore: before, nodeAfter: after } = place;
    // What is typed is a change of its own.
    const goesOn = (m) => m.type !== 'inserted' && m.type !== 'deleted';
    if (!sel.empty) return (after || before)?.marks.filter(goesOn) || [];
    // Between two that both have it a mark goes on; at its end only one that grows.
    const both = (m) => !!before && !!after && after.marks.some((o) => sameMark(o, m));
    return (before || after)?.marks.filter((m) => goesOn(m) && (MARKS[m.type].grows !== false || both(m))) || [];
}

// ── Blocks ─────────────────────────────────────────────────────

/**
 * The blocks a stretch touches that lie side by side in one parent: `{ from,
 * to, blocks, parent, place, depth }`, where `depth` is that of the parent and
 * `place` is in the first.
 */
export function run(doc, from, to) {
    const p = new Place(doc, from), q = new Place(doc, to);
    let d = p.shared(to);
    while (d > 0 && (NODES[p.node(d).type].holds !== 'block')) d--;
    const a = p.depth > d ? p.before(d + 1) : from, b = q.depth > d ? q.after(d + 1) : to;
    return { from: a, to: b, blocks: cut(p.node(d), a - p.start(d), b - p.start(d)), parent: p.node(d), place: p, depth: d };
}

/** The lines of text a selection touches. */
export function linesIn(doc, sel) {
    const seen = new Set(), out = [];
    for (const [a, b] of sel.ranges(doc)) {
        for (const line of textblocks(doc, a, b)) {
            // A selection that ends before the first letter of a line does not take the line in.
            if (!sel.empty && a < b && line.pos + 1 === b && line.node.inside && a < line.pos) continue;
            if (!seen.has(line.pos)) out.push(line);
            seen.add(line.pos);
        }
    }
    return out;
}

/** Take away the node at `pos`, leaving its content where it was. */
export function unwrap(tr, pos) {
    const n = nodeAt(tr.doc, pos);
    return tr.splice([pos, pos + 1], [pos + n.size - 1, pos + n.size]);
}

/** Take the blocks in from..to, some of the children of the node at `pos`, out of it; it goes on before and after them. */
export function liftOut(tr, pos, from, to) {
    const n = nodeAt(tr.doc, pos), end = pos + n.size;
    return tr.splice(
        from === pos + 1 ? [pos, pos + 1] : [from, from, CLOSE],
        to === end - 1 ? [end - 1, end] : [to, to, Open.of(n)],
    );
}

/** A table of `rows` by `columns`, its first row a header when `header`. */
export function makeTable(rows, columns, header = true) {
    return node('table', null, Array.from({ length: rows }, (_, y) => node('row', null,
        Array.from({ length: columns }, () => node('cell', { header: header && y === 0 }, paragraph())))));
}
