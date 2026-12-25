// editor.js — the Markdown textarea: formatting helpers, Tab indent, stats,
// and the live preview (lib/markdown.js with tables, task lists and callouts;
// preview checkboxes toggle the source). Undo/redo is the
// textarea's own history: every edit goes through setRangeText, which records
// into it, so typing and formatting undo in one order (Ctrl+Z natively, the
// Edit menu through execCommand).

import { renderMarkdown } from "/lib/markdown.js";

const MD_OPTS = { tables: true, tasks: true, alerts: true };
// A task line, optionally inside blockquotes: the same lines the preview numbers.
const TASK_LINE = /^((?:\s*>)*\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/gm;

export class NoteEditor {
    /** els: { textarea, preview }; onChange(content) after every edit. */
    constructor(els, onChange) {
        this.ta = els.textarea;
        this.preview = els.preview;
        this.onChange = onChange || (() => {});

        this.ta.addEventListener('input', () => this.changed());
        this.ta.addEventListener('keydown', (e) => this.onKey(e));
        this.preview.addEventListener('change', (e) => {
            const box = e.target;
            if (box && box.classList && box.classList.contains('md-task-box')) {
                this.setTask(parseInt(box.dataset.taskIndex, 10), box.checked);
            }
        });
    }

    onKey(e) {
        if (e.key === 'Tab') { e.preventDefault(); if (e.shiftKey) this.outdent(); else this.indent(); }
    }

    get value() { return this.ta.value; }

    /** Load a note, from its top: assigning value resets the textarea's history; no onChange. */
    setValue(content) {
        this.ta.value = content || '';
        this.ta.setSelectionRange(0, 0);
        this.ta.scrollTop = this.preview.scrollTop = 0;
        this.refresh();
    }

    /** Re-render the preview from the textarea. */
    refresh() { this.preview.innerHTML = renderMarkdown(this.ta.value, MD_OPTS); }

    /** After any edit: refresh and tell the app. */
    changed() {
        this.refresh();
        this.onChange(this.ta.value);
    }

    /** Replace the whole text as one undoable edit. */
    replaceAll(text) {
        this.splice(text, 0, this.ta.value.length, 'preserve');
        this.changed();
    }

    stats() {
        const text = this.ta.value;
        // Words, not the marks between them ("#", "-", "|").
        const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
        return { chars: text.length, words, lines: text.split('\n').length };
    }

    // ── formatting ───────────────────────────────────────────────────────────

    /**
     * Replace [start, end) with `text`; mode 'select' selects the new text,
     * 'end' puts the caret after it.
     */
    splice(text, start, end, mode) {
        this.ta.setRangeText(text, start, end, mode);
    }

    /** Wrap the selection (or `placeholder`) in prefix/suffix and select the inner text. */
    wrap(prefix, suffix, placeholder) {
        const s = this.ta.selectionStart, e = this.ta.selectionEnd;
        const inner = this.ta.value.slice(s, e) || placeholder || 'text';
        this.splice(prefix + inner + suffix, s, e, 'select');
        this.ta.setSelectionRange(s + prefix.length, s + prefix.length + inner.length);
        this.ta.focus();
        this.changed();
    }

    /** Insert a block at the caret, on its own line. */
    insertBlock(template) {
        const s = this.ta.selectionStart, e = this.ta.selectionEnd;
        const lead = s > 0 && this.ta.value[s - 1] !== '\n' ? '\n' : '';
        this.splice(lead + template, s, e, 'end');
        this.ta.focus();
        this.changed();
    }

    /** Prefix the caret's line with a level-N heading marker. */
    heading(level) {
        const s = this.ta.selectionStart;
        const lineStart = this.ta.value.lastIndexOf('\n', s - 1) + 1;
        this.splice('#'.repeat(level) + ' ', lineStart, lineStart, 'end');
        this.ta.focus();
        this.changed();
    }

    /** The whole lines the selection touches: { start, end, lines }. */
    selectedLines() {
        const text = this.ta.value, s = this.ta.selectionStart, e = this.ta.selectionEnd;
        const start = text.lastIndexOf('\n', s - 1) + 1;
        const nl = text.indexOf('\n', e);
        const end = nl < 0 ? text.length : nl;
        return { start, end, lines: text.slice(start, end).split('\n') };
    }

    indent() {
        const s = this.ta.selectionStart;        if (s === this.ta.selectionEnd) this.splice('  ', s, s, 'end');
        else {
            const b = this.selectedLines();
            this.splice(b.lines.map((l) => '  ' + l).join('\n'), b.start, b.end, 'select');
        }
        this.changed();
    }

    outdent() {
        const b = this.selectedLines();
        this.splice(b.lines.map((l) => l.replace(/^ {1,2}/, '')).join('\n'), b.start, b.end, 'select');
        this.changed();
    }

    /** Check or uncheck the index-th task line of the source. */
    setTask(index, checked) {
        let n = 0;
        const text = this.ta.value.replace(TASK_LINE, (m, a, mark, b) => (n++ === index ? a + (checked ? 'x' : ' ') + b : m));
        if (text !== this.ta.value) this.replaceAll(text);
    }

    // ── history ──────────────────────────────────────────────────────────────
    // The textarea's own; stepping it fires `input`, which calls changed().

    undo() { this.ta.focus(); document.execCommand('undo'); }
    redo() { this.ta.focus(); document.execCommand('redo'); }
}
