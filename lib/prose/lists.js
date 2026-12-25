// lists.js — bullets, numbers and tasks. A list holds items and an item holds
// blocks, so a list in a list is just a block of its item, and moving an item
// in or out is a matter of where the closes and opens lie.

import { CLOSE, Open, Place, nodeAt } from '/lib/prose/node.js';
import { NODES } from '/lib/prose/schema.js';
import { liftOut, linesIn, run } from '/lib/prose/edit.js';

const listOpen = (kind, attrs) => Open.make('list', { kind, ...attrs });
const itemOpen = (attrs) => Open.make('item', attrs);

/** The list a position is in: `{ depth, list, item: the depth of the item }`, or null. */
export function listAt(doc, pos) {
    const place = new Place(doc, pos), depth = place.find('list'), cell = place.find((n) => NODES[n.type].isolates && !n.isTextblock);
    return depth < 0 || depth < cell ? null : { place, depth, list: place.node(depth), item: depth + 1 };
}

/** The items of one list that a stretch touches: `{ place, depth, from, to, first, last }`, or null. */
function itemsIn(doc, sel) {
    const p = new Place(doc, sel.from), shared = p.shared(sel.to);
    let d = shared;
    while (d >= 0 && p.node(d).type !== 'list' && !(NODES[p.node(d).type].isolates && !p.node(d).isTextblock)) d--;
    if (d < 0 || p.node(d).type !== 'list') return null;
    const q = new Place(doc, sel.to);
    if (p.depth <= d || q.depth <= d) return null;
    return { place: p, depth: d, from: p.before(d + 1), to: q.after(d + 1), first: p.index(d), last: q.index(d), list: p.node(d) };
}

/** Make the selected lines items of a `kind` of list, or plain lines again when they all are. */
export function toggleList(tr, kind, attrs = {}) {
    const lines = linesIn(tr.doc, tr.selection).filter((l) => l.node.type !== 'code' && l.node.type !== 'figure');
    if (!lines.length || tr.selection.type === 'cells') return false;
    const lists = lines.map((l) => listAt(tr.doc, l.pos + 1));
    if (lists.every((l) => l && l.list.attrs.kind === kind && (!attrs.format || attrs.format === l.list.attrs.format))) return lift(tr, true);
    if (lists.every(Boolean)) {
        const seen = new Set();
        for (const l of lists) {
            const pos = l.place.before(l.depth);
            if (!seen.has(pos)) tr.setNode(pos, 'list', { kind, ...attrs });
            seen.add(pos);
        }
        return true;
    }
    const { from, to, blocks } = run(tr.doc, tr.selection.from, tr.selection.to);
    const edits = [[from, from, listOpen(kind, attrs)]];
    let pos = from;
    blocks.forEach((b) => {
        const end = pos + b.size;
        // A list among them gives its items; anything else is an item itself.
        if (b.type === 'list') edits.push([pos, pos + 1], [end - 1, end]);
        else edits.push([pos, pos, itemOpen()], [end, end, CLOSE]);
        pos = end;
    });
    edits.push([to, to, CLOSE]);
    // Edits at the same place go in as they are written.
    tr.splice(...gather(edits));
    joinAround(tr, tr.mapping.maps.at(-1).map(from, -1));
    return true;
}

/** Edits at one place as one, so that their order is that of the list. */
function gather(edits) {
    const out = [];
    for (const e of edits) {
        const last = out[out.length - 1];
        if (last && last[1] >= e[0]) {
            last[1] = Math.max(last[1], e[1]);
            last.push(...e.slice(2));
        } else out.push([...e]);
    }
    return out;
}

/** Join the list at `pos` with one of its kind right before or after it. */
export function joinAround(tr, pos) {
    const same = (a, b) => a?.type === 'list' && b?.type === 'list' && a.attrs.kind === b.attrs.kind && a.attrs.format === b.attrs.format;
    const end = pos + (nodeAt(tr.doc, pos)?.size || 0);
    for (const at of [end, pos]) {
        const place = new Place(tr.doc, at);
        if (!place.textOffset && same(place.nodeBefore, place.nodeAfter)) tr.delete(at - 1, at + 1);
    }
    return tr;
}

/** Move the selected items one level in, under the item before them. */
export function sink(tr) {
    const items = itemsIn(tr.doc, tr.selection);
    if (!items || items.first === 0) return false;
    const { from, to, list } = items, before = list.children[items.first - 1], inner = before.children[before.children.length - 1];
    if (inner.type === 'list' && inner.attrs.kind === list.attrs.kind) tr.splice([from - 2, from], [to, to, CLOSE, CLOSE]);
    else tr.splice([from - 1, from, listOpen(list.attrs.kind)], [to, to, CLOSE, CLOSE]);
    return true;
}

/** Move the selected items one level out: to the list theirs is in, or out of lists. `all` takes them out of every list. */
export function lift(tr, all = false) {
    const items = itemsIn(tr.doc, tr.selection);
    if (!items) return false;
    const { place, depth, from, to, list } = items, pos = place.before(depth), end = place.after(depth);
    const outer = depth >= 2 && place.node(depth - 1).type === 'item' && place.node(depth - 2).type === 'list';
    if (!outer) {
        // Out of the list: the ends between the items go, and what they held stands by itself.
        const edits = [from === pos + 1 ? [pos, from + 1] : [from, from + 1, CLOSE]];
        let at = from;
        for (let i = items.first; i < items.last; i++) {
            at += list.children[i].size;
            edits.push([at - 1, at + 1]);
        }
        edits.push(to === end - 1 ? [to - 1, end] : [to - 1, to, Open.of(list)]);
        tr.splice(...edits);
        return true;
    }
    const last = list.children[items.last], rest = to < end - 1;
    // What came after in the inner list goes under the last item, and so does what followed that list.
    const head = from === pos + 1 ? [pos, pos + 1, CLOSE] : [from, from, CLOSE, CLOSE];
    const own = last.children[last.children.length - 1];
    if (rest && own.type === 'list' && own.attrs.kind === list.attrs.kind) tr.splice(head, [to - 2, to]);
    else if (rest) tr.splice(head, [to - 1, to, listOpen(list.attrs.kind, { format: list.attrs.format })]);
    else tr.splice(head, [to - 1, to + 1]);
    if (all) lift(tr, true);
    return true;
}

/** Take the block the caret is in out of the quote or list right around it. */
export function liftBlock(tr) {
    const { from, to, place, depth } = run(tr.doc, tr.selection.from, tr.selection.to);
    if (depth === 0) return false;
    if (place.node(depth).type === 'item') return lift(tr);
    if (place.node(depth).type !== 'quote') return false;
    liftOut(tr, place.before(depth), from, to);
    return true;
}

/** Tick or untick the task the caret is in, or the one at `pos`. */
export function toggleTask(tr, pos = tr.selection.head) {
    const at = nodeAt(tr.doc, pos)?.type === 'item' ? pos : null, found = at === null && listAt(tr.doc, pos);
    if (at === null && !found) return false;
    if ((found || listAt(tr.doc, pos)).list.attrs.kind !== 'task') return false;
    const item = at ?? found.place.before(found.item);
    tr.setAttrs(item, { done: !nodeAt(tr.doc, item).attrs.done });
    return true;
}
