// session.js — a document being edited, with or without a page: its selection,
// its history, its comments, its marks for the eye, and its commands by name.
//
//     import { openDocument } from '/lib/prose/index.js';
//     const doc = openDocument({ markdown: '# Title\n\nSome words.' });
//     doc.selectText('words');
//     doc.run('strong');
//     doc.run('insertText', 'letters');
//     doc.html();  doc.markdown();  doc.check();   // null when all is well
//
// Events: 'change' { before, doc, steps, docs, mapping, origin }, 'select',
// 'state' (tracking, read-only), 'comments', 'decorations'.

import { Emitter } from '/lib/code/document.js';
import { Node, Place, emptyDoc, fromJSON, nodeAt, textBetween, textblocks } from '/lib/prose/node.js';
import { Mapping, Transaction } from '/lib/prose/steps.js';
import { Selection, near, selectionFromJSON, settle } from '/lib/prose/selection.js';
import { tearsTable } from '/lib/prose/grid.js';
import { marksAt } from '/lib/prose/edit.js';
import { commands } from '/lib/prose/commands.js';
import { inputRule } from '/lib/prose/rules.js';
import { listChanges, tracked } from '/lib/prose/review.js';
import { moveUndo } from '/lib/prose/rebase.js';
import { fromHTML, toHTML } from '/lib/prose/html.js';
import { fromMarkdown, toMarkdown } from '/lib/prose/markdown.js';
import { checkDocument } from '/lib/prose/check.js';
import { findAll } from '/lib/prose/find.js';

/** Typing goes on as one undo while no longer than this lies between two keys. */
const PAUSE = 900;
const KEEP = 1000;

/** The document `value` says: a Node, its JSON, or an object with `html`, `markdown`, `text` or `json`. */
export function documentOf(value) {
    if (!value) return emptyDoc();
    if (value instanceof Node) return value;
    if (value.type === 'doc') return fromJSON(value);
    if (value.json) return fromJSON(value.json);
    if (value.html !== undefined) return fromHTML(value.html);
    if (value.markdown !== undefined) return fromMarkdown(value.markdown);
    if (value.text !== undefined) {
        return fromJSON({ type: 'doc', children: String(value.text).split(/\r?\n/).map((t) => ({ type: 'paragraph', children: t ? [{ type: 'text', text: t }] : [] })) });
    }
    throw new TypeError('a document is html, markdown, text or json');
}

export class Session extends Emitter {
    /**
     * Options: `html` | `markdown` | `text` | `json` or `doc` (what it holds),
     * `author` (of comments and changes), `tracking`, `readOnly`, `rules`
     * (false for no input rules), `comments` (threads by id), `commands` (more,
     * by name: `(tr, session, ...args)`, false when it does not apply).
     */
    constructor(options = {}) {
        super();
        this.doc = options.doc ? documentOf(options.doc) : documentOf(options.html ?? options.markdown ?? options.text ?? options.json ? options : null);
        this.selection = near(this.doc, 0);
        this.marks = null;
        this.author = options.author || 'You';
        this.tracking = !!options.tracking;
        this.readOnly = !!options.readOnly;
        this.rules = options.rules !== false;
        this.comments = { ...options.comments };
        this.commands = Object.assign(Object.create(commands), options.commands);
        this.done = [];
        this.undone = [];
        this.group = null;      // { kind, time } while the last undo can still grow
        this.ruled = null;      // the last input rule made, for Backspace to take back
        this.layers = new Map();
        this.revision = 0;
    }

    // ── Changing ──

    get tr() { return new Transaction(this.doc, this.selection, this.marks); }

    /**
     * Make a transaction. Its `meta`: `group` (a name; steps of one group next
     * to each other are undone together), `history: false`, `origin`, `outright`
     * (not as a tracked change), `forward` (a deletion after the caret).
     */
    dispatch(tr) {
        if (tr.before !== this.doc) throw new Error('the document has changed since this transaction was begun');
        // What is only marked, or was so already, may leave nothing to do but move the caret.
        if (this.tracking && tr.changed && !this.readOnly && !tr.meta.outright && !tr.meta.origin) tr = tracked(tr, this.author);
        if (!tr.changed) {
            const selection = settle(this.doc, tr.selection), moved = !selection.equals(this.selection), marks = tr.marks !== this.marks;
            this.selection = selection;
            this.marks = tr.marks;
            if (moved) {
                this.group = null;
                this.ruled = null;
            }
            if (moved || marks) this.emit('select', this);
            return true;
        }
        if (this.readOnly) return false;
        const selection = this.selection.toJSON();
        if (tr.meta.history !== false) this.remember(tr, selection);
        this.settle(tr.doc, tr.selection, tr.marks, tr.mapping);
        if (tr.meta.thread) this.setComment(tr.meta.thread);
        this.emit('change', { before: tr.before, doc: tr.doc, steps: tr.steps, docs: tr.docs, mapping: tr.mapping, origin: tr.meta.origin || 'edit' });
        this.emit('select', this);
        return true;
    }

    settle(doc, selection, marks, mapping) {
        this.doc = doc;
        this.selection = settle(doc, selection);
        this.marks = marks;
        this.revision++;
        this.ruled = null;
        for (const layer of this.layers.values()) {
            layer.ranges = layer.ranges.map((r) => ({ ...r, from: mapping.map(r.from, 1), to: mapping.map(r.to, -1) })).filter((r) => r.from < r.to);
        }
    }

    remember(tr, selection) {
        const now = performance.now(), kind = tr.meta.group || null;
        const goesOn = kind && this.group && this.group.kind === kind && now - this.group.time < PAUSE;
        if (!goesOn) this.done.push([]);
        const top = this.done[this.done.length - 1];
        tr.steps.forEach((step, i) => top.push({ step: step.invert(tr.docs[i]), selection: i === 0 && !top.length ? selection : null }));
        if (this.done.length > KEEP) this.done.shift();
        this.undone = [];
        this.group = kind ? { kind, time: now } : null;
    }

    /** The next change begins an undo of its own. */
    seal() { this.group = null; }

    get canUndo() { return this.done.length > 0; }
    get canRedo() { return this.undone.length > 0; }
    undo() { return this.takeBack(this.done, this.undone); }
    redo() { return this.takeBack(this.undone, this.done); }

    takeBack(from, to) {
        if (this.readOnly || !from.length) return false;
        const group = from.pop(), tr = this.tr, back = [], selection = this.selection.toJSON();
        for (const { step } of [...group].reverse()) {
            if (!step) continue;
            // What it was about may have been changed by someone else.
            try { if (tearsTable(step.apply(tr.doc), tr.doc)) continue; } catch (e) {
                if (!(e instanceof RangeError)) throw e;
                continue;
            }
            tr.step(step);
            back.push({ step: step.invert(tr.docs[tr.docs.length - 1]), selection: back.length ? null : selection });
        }
        this.group = null;
        if (!tr.changed) return this.takeBack(from, to);
        to.push(back);
        const was = group.find((i) => i.selection)?.selection;
        if (was) tr.select(selectionFromJSON(tr.doc, { ...was, anchor: Math.min(was.anchor, tr.doc.inside), head: Math.min(was.head, tr.doc.inside) }));
        this.settle(tr.doc, tr.selection, null, tr.mapping);
        this.emit('change', { before: tr.before, doc: tr.doc, steps: tr.steps, docs: tr.docs, mapping: tr.mapping, origin: 'history' });
        this.emit('select', this);
        return true;
    }

    /** Steps of others have come in under what was made here (rebase.js): `doc` is the document now, `carry` them. */
    rebased(doc, carry) {
        const before = this.doc, mapping = new Mapping(carry.map((s) => s.map));
        const shift = (stack) => {
            const flat = stack.flatMap((group, g) => group.map((item) => ({ ...item, g })));
            const moved = moveUndo(flat, carry), out = stack.map(() => []);
            for (const { g, ...item } of moved) out[g].push(item);
            return out;
        };
        this.done = shift(this.done);
        this.undone = shift(this.undone);
        const { type, anchor, head } = this.selection;
        const clamp = (pos) => Math.max(0, Math.min(doc.inside, mapping.map(pos, 1)));
        const text = Selection.text(clamp(anchor), clamp(head));
        const kept = type !== 'text' && nodeAt(doc, clamp(anchor))?.type === nodeAt(before, anchor)?.type ? this.selection.map(doc, mapping) : settle(doc, text);
        this.settle(doc, kept, null, mapping);
        this.emit('change', { before, doc, steps: carry, docs: [], mapping, origin: 'remote' });
        this.emit('select', this);
    }

    /** Put another document in, with an empty history. */
    load(value, comments = {}) {
        const before = this.doc;
        this.doc = documentOf(value);
        this.selection = near(this.doc, 0);
        this.marks = null;
        this.done = [];
        this.undone = [];
        this.group = null;
        this.ruled = null;
        this.layers.clear();
        this.comments = { ...comments };
        this.revision++;
        this.emit('change', { before, doc: this.doc, steps: [], docs: [], mapping: new Mapping([]), origin: 'load' });
        this.emit('select', this);
        this.emit('comments', this);
    }

    // ── Commands ──

    /** Run a command by name; false when it does not apply here. */
    run(name, ...args) {
        const fn = this.commands[name];
        if (!fn) throw new TypeError(`no such command: ${name}`);
        if (name === 'undo' || name === 'redo') return this[name]();
        const tr = this.try(fn, args);
        return tr ? this.dispatch(tr) : false;
    }

    /** Whether a command would do something here. */
    can(name, ...args) {
        if (name === 'undo') return this.canUndo;
        if (name === 'redo') return this.canRedo;
        const tr = this.try(this.commands[name], args);
        return !!tr && !(this.readOnly && tr.changed);
    }

    try(fn, args) {
        const { tr } = this;
        try { return fn(tr, this, ...args) === false ? null : tr; } catch (e) {
            if (e instanceof RangeError) return null;
            throw e;
        }
    }

    /** What a person types: text at the selection, and then the input rule it completes. */
    type(string) {
        if (!this.run('insertText', string)) return false;
        const { tr } = this, undo = this.rules && !this.readOnly && [...string].length === 1 ? inputRule(tr) : null;
        if (undo) {
            this.seal();
            this.dispatch(tr.set('outright', true));
            this.ruled = undo;
        }
        return true;
    }

    // ── Selecting ──

    select(anchor, head = anchor) {
        const sel = anchor instanceof Selection ? anchor : Selection.text(anchor, head);
        return this.dispatch(this.tr.select(settle(this.doc, sel)));
    }

    selectNode(pos) { return this.dispatch(this.tr.select(Selection.node(this.doc, pos))); }
    selectCells(anchor, head = anchor) { return this.dispatch(this.tr.select(Selection.cells(anchor, head))); }

    /** Select the `n`th place that says `string`; false when there is none. */
    selectText(string, n = 1) {
        const found = findAll(this.doc, string, { caseSensitive: true })[n - 1];
        return found ? this.select(found.from, found.to) : false;
    }

    /** The marks of what is selected, or that typing would have, by name. */
    get activeMarks() {
        const { selection: sel, doc } = this, out = {};
        if (sel.empty) {
            for (const m of this.marks || marksAt(doc, sel)) out[m.type] = m.attrs;
            return out;
        }
        let common = null;
        for (const [a, b] of sel.ranges(doc)) {
            doc.between(a, b, (n, pos) => {
                if (n.isInline && Math.max(a, pos) < Math.min(b, pos + n.size)) common = common ? common.filter((m) => n.marks.some((o) => o.type === m.type)) : n.marks;
                return !n.isInline;
            });
        }
        for (const m of common || []) out[m.type] = m.attrs;
        return out;
    }

    /** The line of text the selection starts in: `{ node, pos }`, or null. */
    get block() {
        const place = new Place(this.doc, this.selection.from), d = place.find((n) => n.isTextblock);
        return d < 1 ? null : { node: place.node(d), pos: place.before(d) };
    }

    // ── Reading ──

    json() { return this.doc.toJSON(); }
    html(options) { return toHTML(this.doc, options); }
    markdown(options) { return toMarkdown(this.doc, options); }
    text(from = 0, to = this.doc.inside) { return textBetween(this.doc, from, to); }

    /** The headings: `{ pos, level, text }`. */
    outline() {
        if (this.headings?.doc !== this.doc) {
            const list = textblocks(this.doc).filter((l) => l.node.type === 'heading').map(({ node, pos }) => ({ pos, level: node.attrs.level, text: node.textContent }));
            this.headings = { doc: this.doc, list };
        }
        return this.headings.list;
    }

    /** Every line of text with where it starts: `{ pos, type, text }`; `pos` is where its first letter is. */
    lines() { return textblocks(this.doc).map(({ node, pos }) => ({ pos: pos + 1, type: node.type, text: node.textContent })); }

    find(query, options) { return findAll(this.doc, query, options); }
    changes() {
        if (this.listed?.doc !== this.doc) this.listed = { doc: this.doc, changes: listChanges(this.doc) };
        return this.listed.changes;
    }

    /** What is wrong with the document, in a sentence, or null. */
    check() { return checkDocument(this.doc, this.selection); }

    // ── Comments ──

    /** Put a comment thread in, or change one: `{ id, author, at, text, replies, done }`. */
    setComment(thread) {
        this.comments = { ...this.comments, [thread.id]: { replies: [], done: false, ...this.comments[thread.id], ...thread } };
        this.emit('comments', this);
    }

    // ── For the eye ──

    /**
     * Stretches the page shows in a certain way without the document knowing:
     * `[{ from, to, ... }]` under a name, painted by `::highlight(prose-<name>)`.
     * They move with the text.
     */
    decorate(name, ranges) {
        if (ranges && ranges.length) this.layers.set(name, { ranges: ranges.filter((r) => r.from < r.to) });
        else if (!this.layers.delete(name)) return;
        this.emit('decorations', name);
    }

    decorations(name) { return this.layers.get(name)?.ranges || []; }

    setTracking(on) {
        this.tracking = !!on;
        this.emit('state', this);
    }

    setReadOnly(on) {
        this.readOnly = !!on;
        this.emit('state', this);
    }
}
