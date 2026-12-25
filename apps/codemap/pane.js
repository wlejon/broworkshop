// pane.js — the code beside the picture: a file at a line, or what differs in it
// between two versions. Nothing is changed here.

import { codeEditor, diffView } from '/lib/code/index.js';
import { Doc } from '/lib/code/document.js';
import { clear, h, ids, trackDrag } from '/lib/kit/index.js';

export class Pane {
    /** `prefs` keeps how wide it is and whether it is there; `closed()` is told when it is shut. */
    constructor(prefs, closed) {
        this.el = ids('code', 'code-grip', 'code-name', 'code-note', 'editor', 'code-close');
        this.prefs = prefs; this.editor = this.diff = null; this.file = ''; this.line = 0;
        this.el.codeClose.addEventListener('click', () => { this.show(false); closed(); });
        this.el.codeGrip.addEventListener('mousedown', (e) => {
            const w = this.el.code.offsetWidth, x = e.clientX;
            e.preventDefault();
            trackDrag((m) => { this.el.code.style.width = `${Math.max(260, Math.min(window.innerWidth - 420, w + x - m.clientX))}px`; }, () => this.prefs.set({ codeWidth: this.el.code.offsetWidth }));
        });
        this.show(false);
    }
    get shown() { return !this.el.code.hidden; }
    /** No more than two fifths of the window, so that the picture keeps the larger part, when it opens. */
    show(on) { if (on && !this.shown) this.el.code.style.width = `${Math.min(this.prefs.data.codeWidth, Math.max(300, Math.round(0.4 * window.innerWidth)))}px`; this.el.code.hidden = !on; this.el.codeGrip.hidden = !on; }

    /** A file's text with a line in the middle. */
    open(file, text, line = 1, note = '') {
        this.show(true);
        if (this.diff) this.empty();
        if (!this.editor) this.editor = codeEditor(this.el.editor, { value: '', readOnly: true, theme: 'dark', minimap: false, label: 'The code' });
        if (this.file !== file || this.text !== text) this.editor.setDoc(new Doc(text), { path: file });
        this.name(file, text, `${note ? `${note}, ` : ''}line ${line}`);
        this.line = Math.max(1, Math.min(line, this.editor.doc.lines));
        this.editor.goTo(this.line, 1);
    }
    /** Two versions of a file in one column. */
    compare(file, original, modified, note = '') {
        this.show(true);
        this.empty();
        this.diff = diffView(this.el.editor, { original, modified, mode: 'inline', path: file, readOnly: true, theme: 'dark' });
        this.name(file, modified, note);
        this.line = 0;
    }
    name(file, text, note) {
        this.file = file; this.text = text;
        this.el.codeName.textContent = file; this.el.codeName.title = file;
        this.el.codeNote.textContent = note;
    }
    empty() {
        if (this.editor) this.editor.dispose();
        if (this.diff) this.diff.dispose();
        this.editor = this.diff = null; this.file = ''; this.text = '';
        clear(this.el.editor);
    }
}

/** A row that leads somewhere: a name, words under it, and at its right a number. */
export function row(name, { sub = '', side = '', tone = '', title = '', onclick = null, data = {} } = {}) {
    return h('button.row', { class: tone, title: title || name, onclick, dataset: data }, h('span.row-name', null, name), side !== '' ? h('span.row-side', null, String(side)) : null, sub && sub !== name ? h('span.row-sub', null, sub) : null);
}
