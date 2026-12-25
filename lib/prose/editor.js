// editor.js — a document on the page to be written in: a session (session.js),
// its drawing (view.js) and its keys and mouse (input.js), as one thing.

import { Session } from '/lib/prose/session.js';
import { View } from '/lib/prose/view.js';
import { Input } from '/lib/prose/input.js';
import { Finder } from '/lib/prose/find.js';
import { copy, pasteNow } from '/lib/prose/clipboard.js';
import { near } from '/lib/prose/selection.js';
import { installStyle } from '/lib/prose/style.js';

export class Editor {
    /**
     * `element` holds the text; give it a width. Options are those of a
     * session, and `keys`, `onKey`, `onLink`, `onFiles` (input.js), `hint` (in
     * an empty document), `code` (for code blocks, as lib/code takes them),
     * `label` (for a screen reader), `focus`.
     */
    constructor(element, options = {}) {
        installStyle();
        this.element = element;
        this.session = options.session || new Session(options);
        const host = this.host = document.createElement('div');
        host.className = 'prose';
        host.setAttribute('role', 'textbox');
        host.setAttribute('aria-multiline', 'true');
        host.setAttribute('aria-label', options.label || 'Document');
        host.setAttribute('spellcheck', 'false');
        host.setAttribute('tabindex', '0');
        host.setAttribute('contenteditable', String(!this.session.readOnly));
        element.appendChild(host);
        this.hint = options.hint || '';
        this.view = new View(host, this.session, { code: { theme: 'light', fontSize: 13, ...options.code } });
        this.input = new Input(this.view, this.session, options);
        this.finder = new Finder(this.session);
        this.offs = [
            this.session.on('change', () => this.showHint()),
            this.session.on('state', () => this.showState()),
        ];
        this.showHint();
        if (options.focus) this.focus();
    }

    /** The document empty but for one line, which shows the hint. */
    showHint() {
        const { doc } = this.session, first = this.host.firstElementChild, empty = !!this.hint && doc.children.length === 1 && doc.children[0].type === 'paragraph' && !doc.children[0].inside;
        this.host.toggleAttribute('data-empty', empty);
        if (empty) first.setAttribute('data-hint', this.hint);
        else if (this.hinted && this.hinted !== first) this.hinted.removeAttribute('data-hint');
        this.hinted = empty ? first : null;
    }

    showState() {
        const { readOnly } = this.session;
        this.host.setAttribute('contenteditable', String(!readOnly));
        const each = (part) => {
            if (part.editor) part.editor.setOptions({ readOnly });
            for (const k of part.kids || []) each(k);
        };
        each(this.view.root);
    }

    get doc() { return this.session.doc; }
    get selection() { return this.session.selection; }

    run(name, ...args) { return this.session.run(name, ...args); }
    can(name, ...args) { return this.session.can(name, ...args); }
    on(type, fn) { return this.session.on(type, fn); }

    focus() {
        this.host.focus({ preventScroll: true });
        this.input.show();
    }

    get focused() { return this.host.contains(document.activeElement); }

    /** Bring a position into sight, in whatever it is scrolled in. */
    reveal(pos = this.session.selection.head) {
        const el = this.view.elementAt(pos) || this.view.lineAt(pos)?.part?.dom, rect = this.view.rectAt(pos);
        if (!el || !rect) return;
        let box = this.host.parentElement;
        while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        if (!box) return void el.scrollIntoView({ block: 'nearest' });
        const seen = box.getBoundingClientRect(), room = Math.min(60, seen.height / 5);
        if (rect.top < seen.top + room) box.scrollTop -= seen.top + room - rect.top;
        else if (rect.bottom > seen.bottom - room) box.scrollTop += rect.bottom - seen.bottom + room;
    }

    copy() { return copy(this.session); }
    cut() { return copy(this.session) && this.session.run('deleteSelection'); }
    paste(options) { return pasteNow(this.session, options); }

    /** Put the caret at the point of a mouse event. */
    caretAt(x, y) {
        const pos = this.view.posAtPoint(x, y);
        return pos === null ? false : this.session.select(near(this.session.doc, pos));
    }

    /** What is wrong, in the document or on the page, in a sentence; null when nothing is. */
    check() { return this.session.check() || this.view.check(); }

    destroy() {
        for (const off of this.offs) off();
        this.finder.destroy();
        this.input.destroy();
        this.view.destroy();
        this.host.remove();
    }
}

/** A rich-text editor in `element`. See README.md. */
export function proseEditor(element, options) {
    return new Editor(element, options);
}
