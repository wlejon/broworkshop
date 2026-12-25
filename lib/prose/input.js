// input.js — keys, typing, input methods, mouse, clipboard and drops, made into
// commands.
//
// The page's own editing is not used: every `beforeinput` is cancelled and what
// it asked for is done to the document, which then draws itself. Moving the
// caret is left to the page, and read back from its selection.
//
// bro does the default of Backspace, Enter, Ctrl+B and the arrows before it
// sends their `keydown`, a browser after. Both come out the same here: what a
// `beforeinput` asked for is remembered until the `keydown` (or the end of the
// event), and a key whose `beforeinput` has not come yet does it itself.

import { Place, nodeAt, paragraph } from '/lib/prose/node.js';
import { Selection, beyond, near } from '/lib/prose/selection.js';
import { gridAt } from '/lib/prose/grid.js';
import { copy, paste, pasteImages } from '/lib/prose/clipboard.js';
import { KEYS, byCommand, byWord, keyName } from '/lib/prose/keys.js';

const ARROWS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
const MOVES = new Set([...Object.keys(ARROWS), 'Home', 'End', 'PageUp', 'PageDown']);

/** What a key does by itself, that a `beforeinput` may have asked for already. */
const EDITS = {
    Enter: (e) => (e.shiftKey ? 'insertLineBreak' : 'insertParagraph'),
    Backspace: () => 'deleteContentBackward',
    Delete: () => 'deleteContentForward',
};

/** The page's selection as four values to compare, or null. */
function pageSelection() {
    const s = document.getSelection();
    return s && s.anchorNode ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
}

export class Input {
    /** `options`: `keys` (more, or null to take one away), `onLink(href)`, `onKey(name, event)` first, true when it took the key. */
    constructor(view, session, options = {}) {
        this.view = view;
        this.session = session;
        this.options = options;
        this.keys = { ...KEYS, ...options.keys };
        this.asked = null;          // { type, data, timer }: asked for by a beforeinput and not done yet
        this.composing = false;
        this.mouse = false;
        this.cells = false;         // while the mouse is dragged over cells
        this.seen = null;          // the page's selection when it was last read or written
        this.offs = [session.on('select', () => this.show())];
        const { host } = view, on = (target, type, fn, capture = false) => {
            target.addEventListener(type, fn, capture);
            this.offs.push(() => target.removeEventListener(type, fn, capture));
        };
        const own = (fn) => (e) => { if (!this.inCode(e.target)) fn.call(this, e); };
        on(host, 'beforeinput', own(this.beforeInput));
        on(host, 'keydown', (e) => { if (this.inCode(e.target)) this.codeKey(e); }, true);
        on(host, 'keydown', own(this.keyDown));
        on(host, 'compositionstart', own(this.compositionStart));
        on(host, 'compositionend', own(this.compositionEnd));
        on(host, 'mousedown', own(this.mouseDown));
        on(host, 'click', own(this.click));
        on(host, 'copy', own((e) => copy(session, e)));
        on(host, 'cut', own((e) => {
            if (copy(session, e) && !session.readOnly) session.run('deleteSelection');
        }));
        on(host, 'paste', own((e) => {
            e.preventDefault();
            this.flush();
            paste(session, e.clipboardData);
        }));
        on(host, 'dragover', own((e) => e.preventDefault()));
        on(host, 'drop', own(this.drop));
        on(host, 'focus', () => this.show());
        on(document, 'selectionchange', () => { if (this.focused && !this.composing) this.sync(); });
    }

    get focused() { return document.activeElement === this.view.host; }

    /** Whether an event is a code block's own. */
    inCode(target) { return !!(target && target.closest && target.closest('.prose-code')); }

    // ── The selection ──

    /** Show the session's selection on the page. */
    show() {
        this.view.showPicked();
        if (this.composing) return;
        const part = this.codeAt();
        if (part && !part.editor.focused && (this.focused || this.view.host.contains(document.activeElement))) this.enterCode(part);
        else if (this.focused && !this.mouse) {
            this.view.writeSelection();
            this.seen = pageSelection();
        }
    }

    /** The code block the selection is in, or null. */
    codeAt() {
        const { selection: sel, doc } = this.session;
        if (sel.type !== 'text') return null;
        const line = new Place(doc, sel.head).parent.type === 'code' ? this.view.lineAt(sel.head) : null;
        return line?.part?.editor ? line.part : null;
    }

    enterCode(part) {
        const start = this.view.startOf(part) + 1, { anchor, head } = this.session.selection;
        part.editor.focus();
        part.editor.select([{ anchor: anchor - start, head: head - start }]);
    }

    /** Read the page's selection into the session, when the person moved it. */
    sync() {
        if (this.cells) return;
        const { session, view } = this, seen = pageSelection();
        // What the page shows already is no news: cells and picked nodes are not its selection.
        if (seen && this.seen && seen.every((v, i) => v === this.seen[i])) return;
        const read = view.readSelection();
        if (!read) return;
        this.seen = seen;
        let next = Selection.text(read.anchor, read.head);
        if (read.anchor !== read.head) {
            // From one cell into another of the table is a block of cells.
            const a = gridAt(session.doc, read.anchor), b = gridAt(session.doc, read.head);
            if (a && b && a.pos === b.pos && a.cell !== null && b.cell !== null && a.cell !== b.cell) next = Selection.cells(a.cell, b.cell);
        }
        if (!next.equals(session.selection)) session.select(next);
    }

    // ── Typing ──

    beforeInput(e) {
        if (this.composing || /Composition/.test(e.inputType)) return;
        e.preventDefault();
        this.flush();
        this.sync();
        if (/^insert(Text|ReplacementText)$/.test(e.inputType)) {
            if (e.data) this.session.type(e.data);
            return;
        }
        // Its key, if there is one, follows at once and knows more (Ctrl).
        this.asked = { type: e.inputType, timer: setTimeout(() => this.flush(), 0) };
    }

    /** Do what was asked for and no key came for. */
    flush() {
        const { asked } = this;
        if (!asked) return;
        clearTimeout(asked.timer);
        this.asked = null;
        this.edit(asked.type);
    }

    edit(type, e = null) {
        const { session } = this, word = !!e && byWord(e), line = word && e.shiftKey;
        switch (type) {
            case 'insertParagraph': return session.run('enter');
            case 'insertLineBreak': return session.run('lineBreak');
            case 'deleteContentBackward':
                if (session.ruled && !word) return session.undo();
                return session.run(line ? 'deleteLineBackward' : word ? 'deleteWordBackward' : 'deleteBackward');
            case 'deleteContentForward': return session.run(word ? 'deleteWordForward' : 'deleteForward');
            case 'deleteWordBackward': case 'deleteWordForward': return session.run(type);
            case 'formatBold': return session.run('strong');
            case 'formatItalic': return session.run('em');
            case 'formatUnderline': return session.run('underline');
            case 'historyUndo': return session.undo();
            case 'historyRedo': return session.redo();
        }
        return false;
    }

    keyDown(e) {
        if (this.composing || e.isComposing) return;
        const { session } = this, name = keyName(e), asked = this.asked;
        if (asked) clearTimeout(asked.timer);
        this.asked = null;
        if (!name) return;
        if (this.options.onKey?.(name, e)) return void e.preventDefault();

        if (EDITS[e.key] && !(name in this.keys)) {
            e.preventDefault();
            if (!asked) this.sync();
            const code = e.key === 'Enter' && session.selection.type === 'node' && session.selection.node(session.doc).type === 'code';
            if (code) session.select(session.selection.from + 1);
            else this.edit(EDITS[e.key](e), e);
            return;
        }
        if (MOVES.has(e.key) && !(name in this.keys)) return this.moved(e);
        if (byCommand(e) && !e.altKey && /^z$/i.test(e.key)) {
            e.preventDefault();
            return void (e.shiftKey ? session.redo() : session.undo());
        }
        if (byCommand(e) && /^y$/i.test(e.key)) {
            e.preventDefault();
            return void session.redo();
        }
        if (name === 'Ctrl+A') {
            e.preventDefault();
            session.run('selectAll');
            return void this.view.writeSelection();
        }
        if (e.key === 'Tab') return void (this.tab(e) && e.preventDefault());
        if (e.key === 'Escape' && session.selection.type !== 'text') {
            e.preventDefault();
            return void session.select(near(session.doc, session.selection.from));
        }
        const command = this.keys[name];
        if (command) {
            e.preventDefault();
            session.run(...command);
        } else if (asked) this.edit(asked.type);
    }

    tab(e) {
        const { session } = this, back = e.shiftKey;
        if (e.ctrlKey || e.altKey || e.metaKey) return false;
        if (gridAt(session.doc, session.selection.head)?.cell != null) return session.run('nextCell', back ? -1 : 1);
        // Where there is nothing to indent Tab still does not leave the text.
        session.run(back ? 'outdent' : 'indent');
        return true;
    }

    /** An arrow, Home, or End: the page has moved its caret, or will not when a picked thing is beside it. */
    moved(e) {
        const { session, view } = this, old = session.selection, dir = ARROWS[e.key], { doc } = session;
        if (dir && !e.shiftKey && old.type === 'node') {
            e.preventDefault();
            const n = nodeAt(doc, old.from);
            if (n.isInline) return void session.select(dir < 0 ? old.from : old.to);
            const next = beyond(doc, dir < 0 ? old.from : old.to, dir);
            return void this.go(next || old, dir);
        }
        if (e.shiftKey && old.type === 'cells' && dir) {
            // The block of cells grows by the cell beside its head.
            e.preventDefault();
            const { grid, start } = gridAt(doc, old.head), box = grid.cell(old.head - start);
            const x = e.key === 'ArrowLeft' ? box.left - 1 : e.key === 'ArrowRight' ? box.right : box.left;
            const y = e.key === 'ArrowUp' ? box.top - 1 : e.key === 'ArrowDown' ? box.bottom : box.top, to = grid.at[y]?.[x];
            if (to) session.selectCells(old.anchor, start + to.pos);
            return;
        }
        // The caret has moved already, or moves when this returns.
        const read = view.readSelection();
        if (!read) return;
        if (!e.shiftKey && dir && old.empty) {
            const place = new Place(doc, old.head), left = read.head === old.head || !(read.head >= place.start() && read.head <= place.end());
            const edge = e.key === 'ArrowLeft' ? old.head === place.start() : e.key === 'ArrowRight' ? old.head === place.end() : this.onEdgeLine(old.head, dir);
            const next = left && edge ? beyond(doc, old.head, dir) : null;
            if (next && next.type === 'node') {
                e.preventDefault();
                return void this.go(next, dir);
            }
        }
        this.sync();
    }

    /** Whether the caret at `pos` is in the first (or last) line that its text is broken into. */
    onEdgeLine(pos, dir) {
        const line = this.view.lineAt(pos), a = this.view.rectAt(pos), b = line && this.view.rectAt(dir < 0 ? line.start : line.start + line.part.node.inside);
        return !a || !b || Math.abs(a.top - b.top) < Math.max(4, a.height / 2);
    }

    /** Select what an arrow came to; into code it goes on as a caret. */
    go(target, dir) {
        const { session } = this, n = target.type === 'node' && nodeAt(session.doc, target.from);
        if (n && n.type === 'code') session.select(dir > 0 ? target.from + 1 : target.to - 1);
        else session.select(target);
    }

    /** Keys in a code block that lead out of it. The rest are its editor's. */
    codeKey(e) {
        const el = e.target.closest('.prose-code'), { part } = this.view.owners.get(el), { editor } = part, { head, anchor } = editor.main;
        const { session } = this, dir = ARROWS[e.key], start = this.view.startOf(part), end = start + part.node.size;
        const row = editor.doc.lineOf(head), leaves = head === anchor && !e.shiftKey && !e.ctrlKey && !e.altKey && !editor.completion?.open && dir
            && (e.key === 'ArrowUp' ? row === 0 : e.key === 'ArrowDown' ? row === editor.doc.lines - 1 : e.key === 'ArrowLeft' ? head === 0 : head === editor.doc.length);
        const empty = e.key === 'Backspace' && !editor.doc.length;
        if (!leaves && !empty && !(e.key === 'Enter' && byCommand(e)) && !(byCommand(e) && /^[zy]$/i.test(e.key))) return;
        e.preventDefault();
        e.stopPropagation();
        if (byCommand(e) && e.key !== 'Enter') return void (/^y$/i.test(e.key) || e.shiftKey ? session.redo() : session.undo());
        if (empty) {
            session.select(start + 1);
            session.run('paragraph');
        } else if (e.key === 'Enter' || (dir > 0 && !beyond(session.doc, end, 1))) {
            const { tr } = session;
            tr.insert(end, paragraph());
            session.dispatch(tr.select(Selection.text(end + 1)));
        } else {
            const next = beyond(session.doc, dir < 0 ? start : end, dir);
            if (next) this.go(next, dir);
        }
        // Taking the focus shows the selection where it is now.
        this.view.host.focus();
    }

    // ── Input methods ──

    // The letters being composed are drawn by the page in its own text. When they
    // are done the line is drawn as the document has it, and they are typed.
    compositionStart() {
        this.flush();
        this.composing = true;
        const sel = this.session.selection, line = this.view.lineAt(sel.head);
        this.composed = { selection: sel, part: line?.part, first: this.view.host.firstChild };
    }

    compositionEnd(e) {
        const { selection, part, first } = this.composed, { view, session } = this;
        this.composing = false;
        // A selection that was typed over may have reached further than one line.
        if (selection.empty && part?.runs && part.dom.isConnected && view.host.firstChild === first) view.redraw(part);
        else view.rebuild();
        if (e.data && session.selection.equals(selection)) session.type(e.data);
        view.writeSelection();
    }

    // ── Mouse ──

    /** The node an element on the page stands for whole: an atom, or a picture with its caption beside it. */
    atomAt(target) {
        for (let el = target; el && el !== this.view.host; el = el.parentNode) {
            const own = this.view.owners.get(el);
            if (own?.run && own.run.kind === 'atom' && own.run.node.type !== 'break') return this.view.startOf(own.part) + 1 + own.run.start;
            if (own && !own.run && own.part.dom === el && (own.part.node.isAtom || (own.part.node.type === 'figure' && (target.tagName === 'IMG' || target.closest('.prose-drawn'))))) return this.view.startOf(own.part);
        }
        return null;
    }

    mouseDown(e) {
        this.flush();
        if (e.button !== 0) return;
        const { session, view } = this, atom = this.atomAt(e.target);
        if (atom !== null) {
            e.preventDefault();
            view.host.focus();
            return void session.selectNode(atom);
        }
        const task = this.taskAt(e);
        if (task !== null) {
            e.preventDefault();
            return void session.run('toggleTask', task);
        }
        this.mouse = true;
        const cell = this.cellAt(e.target);
        // From one cell to another the cells are what is selected, whatever text is near the pointer.
        const move = (m) => {
            const to = cell === null ? null : this.cellAt(m.target);
            if (to === null || (to === cell && !this.cells) || gridAt(session.doc, to).pos !== gridAt(session.doc, cell).pos) return;
            this.cells = true;
            session.selectCells(cell, to);
        };
        const up = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
            this.mouse = false;
            if (this.cells) {
                setTimeout(() => {
                    this.cells = false;
                    this.seen = pageSelection();
                }, 0);
                return;
            }
            // The page's selection is made by the time the next task runs.
            setTimeout(() => {
                if (!this.focused || this.composing) return;
                this.sync();
                this.show();
            }, 0);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
    }

    /** The position of the innermost cell an element is in, or null. */
    cellAt(target) {
        const el = target?.closest?.('td, th'), own = el && this.view.host.contains(el) && this.view.owners.get(el);
        return own ? this.view.startOf(own.part) : null;
    }

    /** The task whose box is under the mouse, as a position, or null. */
    taskAt(e) {
        const li = e.target.tagName === 'LI' ? e.target : null, own = li && this.view.owners.get(li);
        if (!own || own.part.parent.node.attrs.kind !== 'task') return null;
        const box = li.getBoundingClientRect(), hold = own.part.kids[0].dom.getBoundingClientRect();
        const beside = getComputedStyle(li).direction === 'rtl' ? e.clientX > hold.right : e.clientX < hold.left;
        return beside && e.clientY < Math.min(box.bottom, hold.top + 32) ? this.view.startOf(own.part) : null;
    }

    click(e) {
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a) return;
        e.preventDefault();
        if (byCommand(e)) this.options.onLink?.(a.getAttribute('href'));
    }

    drop(e) {
        e.preventDefault();
        const { session, view } = this, pos = view.posAtPoint(e.clientX, e.clientY);
        const files = [...e.dataTransfer.files], pictures = files.filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(f.name || ''));
        if (files.length && !pictures.length) return void this.options.onFiles?.(files);
        if (pos !== null) session.select(pos);
        if (pictures.length) pasteImages(session, pictures);
        else paste(session, e.dataTransfer);
        view.host.focus();
    }

    destroy() {
        if (this.asked) clearTimeout(this.asked.timer);
        for (const off of this.offs) off();
    }
}
