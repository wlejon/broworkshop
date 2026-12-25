// review.js — comments, and changes that are kept to be accepted or rejected.
//
// A comment is a mark with the id of its thread; the thread itself is in
// `session.comments`. A tracked change is a mark, `inserted` or `deleted`, on
// text; a line that was begun or taken back has it on the block after the break
// (its `change` attribute). Lists, tables, marks and attributes are changed
// outright: only what is said is tracked.

import { CLOSE, Node, Open, Place, cut, joined } from '/lib/prose/node.js';
import { mark, withMark } from '/lib/prose/schema.js';
import { Mapping, Splice, Transaction } from '/lib/prose/steps.js';
import { Selection, caretBeside } from '/lib/prose/selection.js';
import { deleteRange } from '/lib/prose/edit.js';

const has = (n, type) => n.marks.find((m) => m.type === type);

// ── Tracking ───────────────────────────────────────────────────

/** What can be marked as put in or taken out. A cell cannot: a table is not whole with cells that are only marked. */
const LINES = ['paragraph', 'heading', 'item', 'list', 'quote'];

/** Whether pieces are only text, breaks between lines, and whole lines or lists of them. */
function says(pieces) {
    return pieces.every((p) => p === CLOSE || p.isInline || (LINES.includes(p.type) && (p instanceof Open || says(p.children))));
}

/** Whether pieces end at the depth they began at. Those that do not wrap or unwrap something. */
const level = (pieces) => pieces.reduce((n, p) => n + (p === CLOSE ? -1 : p instanceof Open ? 1 : 0), 0) === 0;

const isText = (pieces) => says(pieces) && level(pieces);

/** The transaction with the text it takes out only marked as deleted, and what it puts in marked as inserted. */
export function tracked(tr, author) {
    const outright = (s, i) => !(s instanceof Splice) || s.still || s.edits.some((e) => !isText(e.put) || !isText(cut(tr.docs[i], e.from, e.to)));
    if (tr.steps.some(outright)) return tr;
    try { return retold(tr, author); } catch (e) {
        if (e instanceof RangeError) return tr;
        throw e;
    }
}

function retold(tr, author) {
    // By the minute, so that words typed one after the other are one text.
    const who = { author, at: Math.floor(Date.now() / 60000) * 60000 }, inserted = mark('inserted', who), deleted = mark('deleted', who);
    const out = new Transaction(tr.before, null);
    out.meta = tr.meta;
    // Where the caret is by what was taken out: past it when something was put in after it.
    const puts = tr.steps.some((s) => s.edits.some((e) => e.put.length)), side = puts || tr.meta.forward ? 1 : -1;
    const undoing = [];
    for (const step of tr.steps) {
        const back = new Mapping([...undoing].reverse());
        const at = (pos, s) => out.mapping.map(back.map(pos, s), s);
        for (const { from, to, put } of [...step.edits].reverse()) {
            const a = at(from, 1), b = from === to ? a : at(to, -1);
            const end = a < b ? takeOut(out, a, b, deleted) : a;
            // The empty line that keeps a cell from being empty is not needed when nothing goes.
            const filler = a < b && put.length === 1 && put[0].type === 'paragraph' && !put[0].inside;
            if (put.length && !filler) out.insert(end, ...put.map((p) => putIn(p, inserted)));
        }
        undoing.push(step.map.inverse);
    }
    const back = new Mapping(undoing.reverse());
    const place = (pos) => Math.max(0, Math.min(out.doc.inside, out.mapping.map(back.map(pos, side), side)));
    if (tr.selection.type === 'text') out.select(Selection.text(place(tr.selection.anchor), place(tr.selection.head)));
    else out.select(tr.selection.map(out.doc, new Mapping([...back.maps, ...out.mapping.maps])));
    return out.withMarks(tr.marks);
}

/** A piece marked as put in. Texts that differed only by having been put in before are one then. */
function putIn(p, inserted) {
    if (p === CLOSE) return p;
    const change = { kind: 'insert', ...inserted.attrs };
    if (p instanceof Open) return 'change' in p.attrs ? new Open(p.type, { ...p.attrs, change }) : p;
    if (p.isInline) return p.withMarks(withMark(p.marks, inserted));
    return new Node(p.type, 'change' in p.attrs ? { ...p.attrs, change } : p.attrs, joined(p.children.map((c) => putIn(c, inserted))), p.marks, p.text);
}

/** Mark a..b as deleted, or take it out where the same author had put it in; gives where its end is now. */
function takeOut(tr, a, b, deleted) {
    const own = [], { author } = deleted.attrs;
    tr.doc.between(a, b, (n, pos) => {
        if (n.isInline) {
            const from = Math.max(a, pos), to = Math.min(b, pos + n.size), was = has(n, 'inserted');
            if (from < to && was && was.attrs.author === author) own.push([from, to]);
        } else if (n.isTextblock && pos >= a && pos < b) {
            const { change } = n.attrs, before = caretBeside(tr.doc, pos, -1);
            if (change?.kind === 'insert' && change.author === author && before !== null && before >= a - 1) own.push([before, pos + 1]);
            else if (!change && 'change' in n.attrs) tr.setAttrs(pos, { change: { kind: 'delete', ...deleted.attrs } });
        }
        return !n.isInline;
    });
    tr.doc.between(a, b, (n, pos) => {
        if (!n.isInline) return true;
        const from = Math.max(a, pos), to = Math.min(b, pos + n.size);
        if (from < to && !has(n, 'inserted') && !has(n, 'deleted')) tr.remark(from, to, [deleted]);
        // To delete what another put in is to reject it.
        else if (from < to && has(n, 'inserted') && has(n, 'inserted').attrs.author !== author) own.push([from, to]);
        return false;
    });
    const done = tr.mapping.maps.length;
    for (const [from, to] of merged(own).reverse()) deleteRange(tr, from, to);
    return new Mapping(tr.mapping.maps.slice(done)).map(b, 1);
}

function merged(ranges) {
    const out = [];
    for (const [from, to] of ranges.sort((x, y) => x[0] - y[0])) {
        const last = out[out.length - 1];
        if (last && from <= last[1]) last[1] = Math.max(last[1], to);
        else out.push([from, to]);
    }
    return out;
}

// ── Reading and settling changes ───────────────────────────────

/** Every tracked change, in order: `{ kind: 'insert' | 'delete', author, at, from, to, text }`. */
export function listChanges(doc) {
    const out = [];
    const add = (kind, who, from, to, string) => {
        const last = out[out.length - 1];
        // A break and the text beside it, or two texts, are one change.
        if (last && last.kind === kind && last.author === who.author && from <= last.to) {
            last.to = to;
            last.text += string;
        } else out.push({ kind, author: who.author, at: who.at, from, to, text: string });
    };
    doc.walk((n, pos) => {
        const { change } = n.attrs;
        if (change) add(change.kind, change, caretBeside(doc, pos, -1) ?? pos, pos + 1, '\n');
        const m = n.isInline && (has(n, 'inserted') || has(n, 'deleted'));
        if (m) add(m.type === 'inserted' ? 'insert' : 'delete', m.attrs, pos, pos + n.size, n.textContent);
        return !n.isInline;
    });
    return out;
}

/** Settle all of from..to: accept or reject. */
export function settleRange(tr, from, to, accept) {
    const list = [];
    tr.doc.between(from, to, (n, pos) => {
        if (n.attrs.change && pos + 1 > from && pos < to) list.push({ pos, block: true, kind: n.attrs.change.kind });
        const m = n.isInline && (has(n, 'inserted') || has(n, 'deleted')), a = Math.max(from, pos), b = Math.min(to, pos + n.size);
        if (m && a < b) list.push({ from: a, to: b, mark: m, kind: m.type === 'inserted' ? 'insert' : 'delete' });
        return !n.isInline;
    });
    for (const c of list.reverse()) {
        const stays = (c.kind === 'insert') === accept;
        if (!c.block) {
            if (stays) tr.remark(c.from, c.to, [], [c.mark]);
            else deleteRange(tr, c.from, c.to);
        } else {
            tr.setAttrs(c.pos, { change: null });
            const before = stays ? null : caretBeside(tr.doc, c.pos, -1);
            if (before !== null) deleteRange(tr, before, c.pos + 1);
        }
    }
    tr.set('outright', true);
    return tr.changed;
}

/** The change around a position, or in a stretch that touches it. */
export const changeAt = (doc, pos) => listChanges(doc).find((c) => c.from <= pos && c.to >= pos) || null;

export function resolveChange(tr, accept, at = tr.selection.head) {
    const c = typeof at === 'object' ? at : changeAt(tr.doc, at);
    return !!c && settleRange(tr, c.from, c.to, accept);
}

export const resolveChanges = (tr, accept) => settleRange(tr, 0, tr.doc.inside, accept);

/** The document as it is read: every change accepted, and no comments on it. */
export function settled(doc) {
    const tr = new Transaction(doc, null);
    settleRange(tr, 0, doc.inside, true);
    return tr.remark(0, tr.doc.inside, [], (m) => m.type === 'comment').doc;
}

// ── Comments ───────────────────────────────────────────────────

let serial = 0;

/** Put a comment on what is selected (or the word the caret is in). */
export function addComment(tr, session, words, id = `c${Date.now().toString(36)}${(++serial).toString(36)}`) {
    let { from, to } = tr.selection;
    if (from === to) {
        const place = new Place(tr.doc, from);
        if (!place.parent.isTextblock || !place.parent.inside) return false;
        const line = place.parent.children.map((c) => (c.isText ? c.text : ' ')).join('');
        while (from > place.start() && /[\p{L}\p{N}'’]/u.test(line[from - place.start() - 1])) from--;
        while (to < place.end() && /[\p{L}\p{N}'’]/u.test(line[to - place.start()])) to++;
        if (from === to) return false;
    }
    tr.remark(from, to, [mark('comment', { id })]);
    if (!tr.changed) return false;
    // The session keeps it when the transaction is made.
    tr.set('thread', { id, author: session.author, at: Date.now(), text: String(words || '') });
    return true;
}

/** Take a comment off the text; its thread stays with the session, so that undo brings both back. */
export function removeComment(tr, session, id) {
    tr.remark(0, tr.doc.inside, [], (m) => m.type === 'comment' && m.attrs.id === id);
    return tr.changed;
}

/** The comments on the text, in order: `{ id, from, to, text: what it is on, thread }`. */
export function listComments(doc, threads = {}) {
    const byId = new Map();
    doc.walk((n, pos) => {
        for (const m of n.marks) {
            if (m.type !== 'comment') continue;
            const c = byId.get(m.attrs.id);
            if (c) {
                c.to = pos + n.size;
                c.text += n.textContent;
            } else byId.set(m.attrs.id, { id: m.attrs.id, from: pos, to: pos + n.size, text: n.textContent, thread: threads[m.attrs.id] || null });
        }
        return !n.isInline;
    });
    return [...byId.values()];
}
