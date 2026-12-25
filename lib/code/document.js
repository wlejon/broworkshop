// document.js — the text being edited: edits, what listeners are told of them, undo.
//
//   const doc = new Doc('hello\nworld');
//   doc.on('change', ({ edits, lines }) => ...);
//   doc.edit([{ from: 0, to: 5, text: 'bye' }]);
//   doc.undo();
//
// Positions are offsets in UTF-16 units, as JavaScript strings have them, with
// every line end one character. A list of edits is in the coordinates of the
// text before all of them, and no two overlap. Nothing here knows of a screen.

import * as rope from './rope.js';

/** Where a position of the old text is in the new one. At an insertion, `side` < 0 stays before it. */
export function mapPos(pos, edits, side = 1) {
    let shift = 0;
    for (const e of edits) {
        if (pos < e.from) break;
        const grown = e.text.length - (e.to - e.from);
        if (pos > e.to) { shift += grown; continue; }
        if (e.from === e.to) return e.from + shift + (side < 0 ? 0 : e.text.length);
        if (pos === e.from) return pos + shift;
        if (pos === e.to || side > 0) return e.from + shift + e.text.length;
        return e.from + shift;
    }
    return pos + shift;
}

/** A small event source: on(type, fn) returns what takes it off again. */
export class Emitter {
    constructor() { this.listeners = new Map(); }

    on(type, fn) {
        let list = this.listeners.get(type);
        if (!list) this.listeners.set(type, list = []);
        list.push(fn);
        return () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); };
    }

    emit(type, event) {
        const list = this.listeners.get(type);
        if (list) for (const fn of list.slice()) fn(event);
    }
}

let nextId = 1;
const UNDO_LIMIT = 5000, PAUSE = 3000;

export class Doc extends Emitter {
    constructor(text = '') {
        super();
        this.version = 1;
        this.undos = [];
        this.redos = [];
        this.load(text);
    }

    load(text) {
        this.eol = /\r\n/.test(text.slice(0, 100000)) ? '\r\n' : '\n';
        this.bom = text.charCodeAt(0) === 0xfeff;
        if (this.bom) text = text.slice(1);
        this.text = rope.fromString(text.indexOf('\r') >= 0 ? text.replace(/\r\n?/g, '\n') : text);
        this.saved = this.state;
    }

    get length() { return this.text.len; }
    get lines() { return this.text.breaks + 1; }

    lineStart(line) { return rope.lineStart(this.text, line); }
    lineEnd(line) { return line >= this.text.breaks ? this.text.len : rope.lineStart(this.text, line + 1) - 1; }
    lineOf(pos) { return rope.lineAt(this.text, pos); }
    line(line) {
        if (line < 0 || line >= this.lines) return '';
        // A very long line is put together from many pieces, and asked for many times a frame.
        const { long } = this;
        if (long && long.of === this.text && long.line === line) return long.text;
        const text = rope.slice(this.text, this.lineStart(line), this.lineEnd(line));
        if (text.length > 4096) this.long = { of: this.text, line, text };
        return text;
    }
    slice(from, to) { return rope.slice(this.text, from, to); }
    char(pos) { return pos < 0 || pos >= this.text.len ? '' : rope.slice(this.text, pos, pos + 1); }

    /** { line, col } of an offset. */
    at(pos) {
        const line = this.lineOf(pos);
        return { line, col: pos - this.lineStart(line) };
    }

    /** The offset of a line and column, kept inside the text. */
    pos(line, col) {
        if (line < 0) return 0;
        if (line >= this.lines) return this.length;
        const start = this.lineStart(line);
        return Math.max(start, Math.min(start + col, this.lineEnd(line)));
    }

    toString() { return rope.toString(this.text); }

    /** The text as a file has it: its own line ends and byte order mark. */
    fileText() {
        const s = this.toString();
        return (this.bom ? '\ufeff' : '') + (this.eol === '\n' ? s : s.replace(/\n/g, this.eol));
    }

    // Do the edits, tell the listeners, and answer the edits that take them back.
    commit(edits, origin) {
        const before = this.text;
        const back = [], lines = [];
        let shift = 0;
        for (const e of edits) {
            const from = e.from + shift;
            back.push({ from, to: from + e.text.length, text: rope.slice(before, e.from, e.to) });
            shift += e.text.length - (e.to - e.from);
            const line = rope.lineAt(before, e.from);
            lines.push({ line, removed: rope.lineAt(before, e.to) - line, added: rope.countBreaks(e.text) });
        }
        for (let i = edits.length - 1; i >= 0; i--) this.text = rope.replace(this.text, edits[i].from, edits[i].to, edits[i].text);
        this.version++;
        // `lines` are in the old text's lines: go through them from the last to the first.
        this.emit('change', { doc: this, edits, lines, before, origin, version: this.version });
        return back;
    }

    /**
     * Change the text. `kind` ('type', 'delete') lets edits that follow one
     * another be taken back together; `before` and `after` are selections that
     * undo and redo give back. Edits are sorted here; empty ones are left out.
     */
    edit(edits, { kind = '', before = null, after = null, origin = 'edit', join = false } = {}) {
        edits = edits.map((e) => ({ from: e.from, to: e.to ?? e.from, text: (e.text ?? '').replace(/\r\n?/g, '\n') }))
            .filter((e) => e.text || e.to > e.from)
            .sort((a, b) => a.from - b.from || a.to - b.to);
        for (let i = 1; i < edits.length; i++) if (edits[i].from < edits[i - 1].to) throw new Error('Doc.edit: edits overlap');
        if (!edits.length) return false;
        const now = Date.now();
        const top = this.undos[this.undos.length - 1];
        const joins = top && top.open && !this.redos.length && (join || (kind && kind === top.kind && now - top.time < PAUSE
            && !startsWord(top, edits, kind)));
        const back = this.commit(edits, origin);
        this.redos.length = 0;
        if (joins) {
            top.back.push(back);
            top.time = now;
            top.id = nextId++;
            top.after = after;
            top.last = edits[0].text;
        } else {
            this.undos.push({ id: nextId++, kind, time: now, back: [back], before, after, open: true, last: edits[0].text });
            if (this.undos.length > UNDO_LIMIT) this.undos.shift();
        }
        this.emit('state');
        return true;
    }

    /** What is typed next is a step of its own to undo. */
    seal() {
        const top = this.undos[this.undos.length - 1];
        if (top) top.open = false;
    }

    step(from, to, origin) {
        const group = from.pop();
        if (!group) return null;
        const back = [];
        for (let i = group.back.length - 1; i >= 0; i--) back.push(this.commit(group.back[i], origin));
        to.push({ ...group, back, open: false });
        this.emit('state');
        return group;
    }

    /** Take the last step back; answers the selection that was before it (null: none kept), or undefined with nothing to undo. */
    undo() { const g = this.step(this.undos, this.redos, 'undo'); return g ? g.before : undefined; }
    redo() { const g = this.step(this.redos, this.undos, 'redo'); return g ? g.after : undefined; }

    get state() { const top = this.undos[this.undos.length - 1]; return top ? top.id : 0; }
    get dirty() { return this.state !== this.saved; }

    /** The text as it is now is what the file has. */
    markSaved() {
        this.seal();
        this.saved = this.state;
        this.emit('state');
    }

    /** Make the text `text` with the smallest single edit, so marks and the caret stay where they can. */
    replaceAll(text, options) {
        text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        const old = this.toString();
        if (old === text) return false;
        let a = 0;
        const most = Math.min(old.length, text.length);
        while (a < most && old.charCodeAt(a) === text.charCodeAt(a)) a++;
        let b = 0;
        while (b < most - a && old.charCodeAt(old.length - 1 - b) === text.charCodeAt(text.length - 1 - b)) b++;
        return this.edit([{ from: a, to: old.length - b, text: text.slice(a, text.length - b) }], options);
    }
}

// A new word after a space begins a new step of undo.
function startsWord(top, edits, kind) {
    return kind === 'type' && /\s$/.test(top.last) && !/^\s/.test(edits[0].text);
}
