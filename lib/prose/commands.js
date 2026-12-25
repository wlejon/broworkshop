// commands.js — everything that can be done to a document, by name.
//
// A command is `(tr, session, ...args)`: it adds to the transaction and
// returns false when it does not apply at the selection. `session.run(name,
// ...args)` makes it, `session.can(name, ...args)` only asks. README.md lists
// them with their arguments.

import { CLOSE, Node, Open, Place, node, nodeAt, paragraph, text } from '/lib/prose/node.js';
import { NODES, REVIEW_MARKS, mark, nodeAttrs, sameAttrs, sharedAttrs, withMark } from '/lib/prose/schema.js';
import { Selection, beyond, caretBeside } from '/lib/prose/selection.js';
import { deleteRange, deleteSelection, insertNodes, insertText, linesIn, marksAt, run, unwrap } from '/lib/prose/edit.js';
import { lift, liftBlock, listAt, sink, toggleList, toggleTask } from '/lib/prose/lists.js';
import * as tables from '/lib/prose/tables.js';
import { addComment, removeComment, resolveChange, resolveChanges } from '/lib/prose/review.js';
import { nodesOf } from '/lib/prose/html.js';
import { fromMarkdown } from '/lib/prose/markdown.js';

// ── Text ───────────────────────────────────────────────────────

const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

/** How far one step of `unit` goes from `pos` in its line, `dir` -1 or 1; an atom is a letter. */
function reach(place, dir, unit) {
    const base = place.parent;
    let line = '';
    for (const c of base.children) line += c.isText ? c.text : '\uFFFC';
    const said = dir < 0 ? line.slice(0, place.offset) : line.slice(place.offset);
    if (!said) return 0;
    if (unit === 'line') return said.length;
    const parts = [...(unit === 'word' ? words : letters).segment(said)];
    let n = 0;
    while (parts.length) {
        const p = dir < 0 ? parts.pop() : parts.shift();
        n += p.segment.length;
        // White space goes with the word past it.
        if (unit !== 'word' || p.segment.trim()) break;
    }
    return n;
}

/** Backspace and Delete with nothing selected, a letter, a word or a line. */
function deleteBeside(tr, dir, unit) {
    const pos = tr.selection.head, place = new Place(tr.doc, pos), n = reach(place, dir, unit);
    tr.set('group', dir < 0 ? 'delete' : 'delete forward').set('forward', dir > 0);
    if (n) {
        tr.delete(dir < 0 ? pos - n : pos, dir < 0 ? pos : pos + n);
        return tr.select(Selection.text(dir < 0 ? pos - n : pos));
    }
    return dir < 0 ? joinBefore(tr, place) : joinAfter(tr, place);
}

function joinBefore(tr, place) {
    const { parent } = place, up = place.depth - 1;
    if (parent.type === 'code') return !parent.inside && (tr.setNode(place.before(), 'paragraph'), true);
    if (parent.type === 'figure') return false;
    if (parent.attrs.indent) {
        tr.setAttrs(place.before(), { indent: parent.attrs.indent - 1 });
        return true;
    }
    if (place.index(up) === 0 && (place.node(up).type === 'item' || place.node(up).type === 'quote')) return liftBlock(tr);
    if (place.index(up) === 0 && place.node(up).type === 'cell') return false;
    const before = new Place(tr.doc, place.before()).nodeBefore;
    if (!before) {
        if (parent.type === 'paragraph') return false;
        tr.setNode(place.before(), 'paragraph', sharedAttrs('paragraph', parent.attrs));
        return true;
    }
    if (before.type === 'rule' || before.type === 'pageBreak') {
        tr.delete(place.before() - 1, place.before());
        return true;
    }
    const target = beyond(tr.doc, place.pos, -1);
    const alone = !parent.inside && place.node(up).children.length > 1;
    if (before.type === 'table' || target.type === 'node') {
        // It cannot take the line in: an empty line goes, and what is there is picked up.
        if (alone) tr.delete(place.before(), place.after());
        tr.select(target);
        return true;
    }
    deleteRange(tr, target.head, place.pos);
    tr.select(Selection.text(target.head));
    return true;
}

function joinAfter(tr, place) {
    if (place.parent.type === 'code' || place.parent.type === 'figure') return false;
    const target = beyond(tr.doc, place.pos, 1);
    const cell = (p) => p.find('cell') < 0 ? -1 : p.before(p.find('cell'));
    if (!target || cell(new Place(tr.doc, target.from)) !== cell(place)) return false;
    if (target.type === 'node') {
        const n = nodeAt(tr.doc, target.from);
        if (n.type === 'rule' || n.type === 'pageBreak') tr.delete(target.from, target.to);
        else {
            if (!place.parent.inside && place.node(place.depth - 1).children.length > 1) tr.delete(place.before(), place.after());
            tr.select(target.map(tr.doc, tr.mapping));
        }
        return true;
    }
    deleteRange(tr, place.pos, target.head);
    tr.select(Selection.text(place.pos));
    return true;
}

const deleting = (dir, unit) => (tr) => (deleteSelection(tr) ? true : deleteBeside(tr, dir, unit));

/** Enter: a new line of text, a new item, or out of an empty one. */
function enter(tr) {
    const { selection } = tr;
    if (selection.type === 'node') {
        const n = nodeAt(tr.doc, selection.from);
        if (!n.isInline) {
            tr.insert(selection.to, paragraph());
            return tr.select(Selection.text(selection.to + 1));
        }
    }
    deleteSelection(tr);
    const pos = tr.selection.head, place = new Place(tr.doc, pos), { parent } = place, up = place.depth - 1, holder = place.node(up);
    if (!parent.isTextblock) return false;
    if (parent.type === 'code') return insertText(tr, '\n');
    if (parent.type === 'figure') {
        tr.insert(place.after(), paragraph());
        return tr.select(Selection.text(place.after() + 1));
    }
    if (!parent.inside && place.index(up) === holder.children.length - 1) {
        if (holder.type === 'item' && holder.children.length === 1) return lift(tr);
        if (holder.type === 'quote') return liftBlock(tr);
    }
    const atEnd = pos === place.end(), keep = sharedAttrs('paragraph', parent.attrs);
    // After a heading or a title comes plain text; any other style goes on.
    const style = parent.type === 'heading' || /title/i.test(keep.style || '') ? null : keep.style;
    const next = atEnd ? Open.make('paragraph', { ...keep, change: null, style }) : Open.make(parent.type, { ...parent.attrs, change: null, ...(parent.attrs.id ? { id: null } : {}) });
    const inItem = holder.type === 'item' && place.index(up) === 0;
    const pieces = inItem ? [CLOSE, CLOSE, Open.make('item'), next] : [CLOSE, next];
    // At the start of a heading the new line comes before it, and is no heading.
    if (place.offset === 0 && parent.inside && parent.type === 'heading') {
        tr.insert(place.before(), paragraph());
        return tr.select(Selection.text(pos + 2));
    }
    const marks = atEnd && parent.type === 'paragraph' ? marksAt(tr.doc, tr.selection) : null;
    tr.insert(pos, ...pieces);
    tr.select(Selection.text(pos + pieces.length));
    return marks && marks.length ? tr.withMarks(marks) : tr;
}

/** Add what `source` says at the selection: nodes, a Node, or `{ html }`, `{ markdown }`, `{ text }`. */
function insert(tr, session, source) {
    let nodes;
    if (source instanceof Node) nodes = source.type === 'doc' ? source.children : [source];
    else if (Array.isArray(source)) nodes = source;
    else if (source.html !== undefined) nodes = nodesOf(source.html);
    else if (source.markdown !== undefined) nodes = fromMarkdown(source.markdown).children;
    else {
        const lines = String(source.text ?? source).split(/\r?\n/);
        if (lines.length === 1 || new Place(tr.doc, tr.selection.from).parent.type === 'code') return insertText(tr, lines.join('\n'));
        const marks = marksAt(tr.doc, tr.selection);
        nodes = lines.map((t) => paragraph(t && text(t, marks)));
    }
    return nodes.length ? insertNodes(tr, nodes) : false;
}

// ── Marks ──────────────────────────────────────────────────────

const only = (type) => (m) => m.type === type;

function setMark(tr, session, type, attrs) {
    const m = mark(type, attrs), { selection: sel } = tr;
    if (sel.empty) return tr.withMarks(withMark(tr.marks || marksAt(tr.doc, sel), m));
    for (const [a, b] of sel.ranges(tr.doc)) tr.remark(a, b, [m]);
    return tr.changed;
}

function unsetMark(tr, session, type) {
    const { selection: sel } = tr;
    if (sel.empty) return tr.withMarks((tr.marks || marksAt(tr.doc, sel)).filter((m) => m.type !== type));
    for (const [a, b] of sel.ranges(tr.doc)) tr.remark(a, b, [], only(type));
    return tr.changed;
}

const toggle = (type) => (tr, session, attrs) => {
    if (new Place(tr.doc, tr.selection.from).parent.type === 'code') return false;
    return type in session.activeMarks ? unsetMark(tr, session, type) : setMark(tr, session, type, attrs);
};

function clearMarks(tr) {
    const looks = (m) => !REVIEW_MARKS.includes(m.type) && m.type !== 'link';
    if (tr.selection.empty) return tr.withMarks([]);
    for (const [a, b] of tr.selection.ranges(tr.doc)) tr.remark(a, b, [], looks);
    return tr.changed;
}

/** The stretch of the mark `type` that `pos` is in or beside: `{ from, to, mark }`, or null. */
export function markAround(doc, pos, type) {
    const place = new Place(doc, pos);
    if (!place.parent.isTextblock) return null;
    const beside = [place.nodeAfter, place.nodeBefore].find((n) => n && n.marks.some(only(type)));
    if (!beside) return null;
    const m = beside.marks.find(only(type)), has = (n) => n.marks.some((o) => o.type === type && sameAttrs(o.attrs, m.attrs));
    let from = null, to = null, at = place.start();
    for (const c of place.parent.children) {
        const end = at + c.size;
        if (has(c)) {
            if (from === null) from = at;
            to = end;
        } else if (from !== null) {
            if (to >= pos) break;
            from = null;
        }
        at = end;
    }
    return { from, to, mark: m };
}

/** Make the selection a link, or change the one the caret is in; with nothing to link its address is put in as text. */
function link(tr, session, href, title = null) {
    href = String(href || '').trim();
    if (!href) return unlink(tr);
    if (/^\s*(javascript|vbscript|data):/i.test(href)) return false;
    if (/^[\w.-]+\.[a-z]{2,}([/?#]|$)/i.test(href)) href = 'https://' + href;
    const m = mark('link', { href, title });
    let { from, to, empty } = tr.selection;
    if (empty) {
        const around = markAround(tr.doc, from, 'link');
        if (around) ({ from, to } = around);
        else {
            insertText(tr, href.replace(/^mailto:/, ''));
            to = tr.selection.head;
        }
    }
    return tr.remark(from, to, [m]);
}

function unlink(tr) {
    let { from, to, empty } = tr.selection;
    const around = empty && markAround(tr.doc, from, 'link');
    if (empty && !around) return false;
    if (around) ({ from, to } = around);
    return tr.remark(from, to, [], only('link')).changed;
}

// ── Blocks ─────────────────────────────────────────────────────

/** Make the selected lines `type`: 'paragraph', 'heading' or 'code'. */
function setBlock(tr, session, type, attrs = {}) {
    if (!NODES[type] || NODES[type].group !== 'block' || !NODES[type].holds) return false;
    for (const { node: n, pos } of linesIn(tr.doc, tr.selection).reverse()) {
        const next = nodeAttrs(type, { ...sharedAttrs(type, n.attrs), ...(type === 'paragraph' && n.type === 'heading' ? { style: null } : {}), ...attrs });
        if (n.type === type && sameAttrs(n.attrs, next)) continue;
        if (type === 'code' || n.type === 'figure') tr.splice([pos, pos + n.size, node(type, next, type === 'code' ? n.textContent : n.children)]);
        else tr.setNode(pos, type, next);
    }
    return tr.changed;
}

const eachLine = (change) => (tr, session, ...args) => {
    for (const { node: n, pos } of linesIn(tr.doc, tr.selection)) {
        const attrs = change(n, ...args);
        const fits = attrs && Object.keys(attrs).every((k) => k in n.attrs);
        if (fits && !sameAttrs({ ...n.attrs, ...attrs }, n.attrs)) tr.setAttrs(pos, attrs);
    }
    return tr.changed;
};

const indentLines = eachLine((n, by) => ({ indent: Math.max(0, Math.min(12, (n.attrs.indent || 0) + by)) }));

function quote(tr) {
    const { from, to, place, depth } = run(tr.doc, tr.selection.from, tr.selection.to), at = place.find('quote');
    if (at >= 0) return at === depth ? liftBlock(tr) : unwrap(tr, place.before(at));
    return tr.wrap(from, to, Open.make('quote'));
}

function moveBlock(tr, session, dir) {
    const at = run(tr.doc, tr.selection.from, tr.selection.to), { doc } = tr;
    // An item moves whole.
    const item = at.parent.type === 'item' ? at.place.before(at.depth) : null;
    const from = item ?? at.from, to = item === null ? at.to : item + at.parent.size;
    const other = dir < 0 ? new Place(doc, from).nodeBefore : new Place(doc, to).nodeAfter;
    if (!other) return false;
    const { anchor, head } = tr.selection, shift = dir * other.size;
    if (dir < 0) tr.splice([from - other.size, from], [to, to, other]);
    else tr.splice([from, from, other], [to, to + other.size]);
    return tr.select(new Selection(tr.selection.type, anchor + shift, head + shift));
}

/** Change the attributes of the selected node, or of the one at `pos`. */
function setAttrs(tr, session, attrs, pos = tr.selection.from) {
    const n = nodeAt(tr.doc, pos);
    if (!n || n.isText) return false;
    tr.setAttrs(pos, attrs);
    return tr;
}

const atom = (type) => (tr, session, attrs) => insertNodes(tr, [node(type, attrs)]);

function addNote(tr, session, string = '') {
    const pos = tr.selection.to;
    tr.insert(pos, node('note', { text: string }));
    return tr.select(Selection.node(tr.doc, pos));
}

/** Mark what is selected, or the caret's place, for the index: the entry goes after it. */
function addEntry(tr, session, term, sub = '') {
    const pos = tr.selection.to;
    if (!term || !new Place(tr.doc, pos).parent.isTextblock) return false;
    tr.insert(pos, node('entry', { term, sub }));
    return tr.select(Selection.text(pos + 1));
}

let serial = 0;

/** Refer to the heading, figure, table or formula at `pos`: `show` its 'number', 'name' or 'page'. It gets the name that references know it by. */
function refer(tr, session, pos, show = 'number') {
    const n = nodeAt(tr.doc, pos);
    if (!n || !('id' in n.attrs)) return false;
    const id = n.attrs.id || `r${Date.now().toString(36)}${(++serial).toString(36)}`, caption = n.type === 'table' && n.attrs.caption === null;
    if (!n.attrs.id || caption) tr.setAttrs(pos, { id, ...(caption ? { caption: '' } : {}) });
    return insertNodes(tr, [node('ref', { to: id, show })]);
}

// ── Selecting ──────────────────────────────────────────────────

function selectAll(tr) {
    const a = caretBeside(tr.doc, 0, 1), b = caretBeside(tr.doc, tr.doc.inside, -1);
    return a === null ? false : tr.select(Selection.text(a, b));
}

function selectParent(tr) {
    const place = new Place(tr.doc, tr.selection.from), d = place.find((n) => NODES[n.type].group === 'block');
    return d < 1 ? false : tr.select(Selection.node(tr.doc, place.before(d)));
}

const typed = (tr, string, group) => (string ? insertText(tr, string).set('group', group) : false);

export const commands = {
    insertText: (tr, session, string) => typed(tr, string, 'type'),
    insert,
    deleteSelection: (tr) => deleteSelection(tr),
    deleteBackward: deleting(-1, 'letter'),
    deleteForward: deleting(1, 'letter'),
    deleteWordBackward: deleting(-1, 'word'),
    deleteWordForward: deleting(1, 'word'),
    deleteLineBackward: deleting(-1, 'line'),
    enter,
    lineBreak: (tr) => (new Place(tr.doc, tr.selection.from).parent.type === 'code' ? insertText(tr, '\n') : insertNodes(tr, [node('break')])),

    ...Object.fromEntries(['strong', 'em', 'underline', 'strike', 'code', 'sup', 'sub', 'highlight'].map((m) => [m, toggle(m)])),
    setMark,
    unsetMark,
    clearMarks,
    link,
    unlink,

    setBlock,
    heading: (tr, session, level) => setBlock(tr, session, 'heading', { level, style: null }),
    paragraph: (tr, session) => setBlock(tr, session, 'paragraph', { style: null }),
    style: eachLine((n, name) => ({ style: name || null })),
    align: eachLine((n, align) => ({ align: align || null })),
    direction: eachLine((n, dir) => ({ dir: dir || null })),
    indent: (tr, session) => sink(tr) || (!listAt(tr.doc, tr.selection.from) && indentLines(tr, session, 1)),
    outdent: (tr, session) => lift(tr) || indentLines(tr, session, -1),
    bullets: (tr) => toggleList(tr, 'bullet'),
    numbers: (tr, session, format) => toggleList(tr, 'number', format ? { format } : {}),
    tasks: (tr) => toggleList(tr, 'task'),
    toggleTask: (tr, session, pos) => toggleTask(tr, pos),
    quote,
    moveUp: (tr, session) => moveBlock(tr, session, -1),
    moveDown: (tr, session) => moveBlock(tr, session, 1),
    setAttrs,

    rule: atom('rule'),
    pageBreak: atom('pageBreak'),
    formula: (tr, session, latex) => insertNodes(tr, [node('formula', { latex })]),
    math: (tr, session, latex) => insertNodes(tr, [node('math', { latex })]),
    codeBlock: (tr, session, language = '') => setBlock(tr, session, 'code', { language }),
    image: atom('image'),
    figure: (tr, session, attrs, caption = '') => insertNodes(tr, [node('figure', attrs, caption)]),
    note: addNote,
    refer,
    cite: (tr, session, items, as = 'usual') => insertNodes(tr, [node('cite', { items, as })]),
    entry: addEntry,
    listing: atom('listing'),

    table: (tr, session, rows, columns, header) => tables.insertTable(tr, rows, columns, header),
    addRow: (tr, session, side) => tables.addRow(tr, side),
    addColumn: (tr, session, side) => tables.addColumn(tr, side),
    deleteRows: (tr) => tables.deleteRows(tr),
    deleteColumns: (tr) => tables.deleteColumns(tr),
    deleteTable: (tr) => tables.deleteTable(tr),
    mergeCells: (tr) => tables.mergeCells(tr),
    splitCell: (tr) => tables.splitCell(tr),
    setCells: (tr, session, attrs) => tables.setCells(tr, attrs),
    toggleHeader: (tr, session, which) => tables.toggleHeader(tr, which),
    setWidths: (tr, session, widths, pos) => tables.setWidths(tr, widths, pos),
    nextCell: (tr, session, dir) => tables.nextCell(tr, dir),

    comment: addComment,
    removeComment,
    acceptChange: (tr, session, at) => resolveChange(tr, true, at),
    rejectChange: (tr, session, at) => resolveChange(tr, false, at),
    acceptAll: (tr) => resolveChanges(tr, true),
    rejectAll: (tr) => resolveChanges(tr, false),

    selectAll,
    selectParent,
    // Made by the session itself.
    undo: () => false,
    redo: () => false,
};
