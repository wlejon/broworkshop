// input.js — keys, text, input methods, the clipboard, the mouse and drops.
//
// Text comes through a textarea that cannot be seen and is kept at the caret, so
// that a keyboard, an input method and a screen reader have a real field. What
// it gets is taken out again at once: the document is the only text there is.

import { selectColumns } from './commands.js';
import { toggleFold } from './folding.js';
import * as motion from './motion.js';
import { endSnippet } from './snippets.js';
import { paste, type } from './typing.js';
import { SCROLLBAR } from './view.js';

export class Input {
    constructor(ed) {
        this.ed = ed;
        this.drag = null;
        this.composing = false;
        this.clicks = 0;
        const { root, area } = ed.view;
        const on = (el, name, fn) => el.addEventListener(name, fn);
        on(area, 'keydown', (e) => this.keydown(e));
        on(area, 'input', (e) => this.input(e));
        on(area, 'compositionstart', () => { this.composing = true; });
        on(area, 'compositionupdate', (e) => this.compose(e.data || ''));
        on(area, 'compositionend', (e) => { this.composing = false; this.compose(''); this.clear(); if (e.data) this.text(e.data); });
        on(area, 'copy', (e) => { e.preventDefault(); ed.run('copy'); });
        on(area, 'cut', (e) => { e.preventDefault(); ed.run('cut'); });
        on(area, 'paste', (e) => {
            const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
            e.preventDefault();
            if (text) paste(ed, text);
        });
        on(area, 'focus', () => this.focus(true));
        on(area, 'blur', () => this.focus(false));
        on(root, 'mousedown', (e) => { if (this.ours(e)) e.preventDefault(); });
        on(root, 'pointerdown', (e) => this.down(e));
        on(root, 'pointermove', (e) => this.move(e));
        on(root, 'pointerup', (e) => this.up(e));
        on(root, 'lostpointercapture', (e) => this.up(e));
        on(root, 'pointerleave', () => { if (!this.drag) this.over(null); });
        on(root, 'contextmenu', (e) => { if (this.ours(e)) ed.emit('contextmenu', e); });
        on(root, 'wheel', (e) => this.wheel(e));
        on(root, 'dragover', (e) => this.dragOver(e));
        on(root, 'dragleave', () => { ed.dropAt = -1; ed.view.invalidate(); });
        on(root, 'drop', (e) => this.drop(e));
    }

    // Whether an event is the text's and not that of a widget over it.
    ours(e) {
        const { view } = this.ed;
        return e.target === view.canvas || e.target === view.root || e.target === view.minimap.canvas || e.target === view.area || e.target === view.overlay;
    }

    focus(on) {
        const { view } = this.ed;
        view.focused = on;
        view.blink = true;
        view.root.classList.toggle('ce-focused', on);
        view.invalidate();
        if (!on) this.ed.keymap.first = '';
        this.ed.emit(on ? 'focus' : 'blur');
    }

    // ── Text ────────────────────────────────────────────────────────────────

    keydown(e) {
        if (this.composing || e.isComposing) return;
        if (this.ed.keymap.press(this.ed, e)) { e.preventDefault(); e.stopPropagation(); }
    }

    input(e) {
        if (this.composing || e.inputType === 'insertCompositionText') return;
        const text = e.data ?? this.ed.view.area.value;
        this.clear();
        if (text && !/^delete/.test(e.inputType || '')) this.text(text);
    }

    clear() { this.ed.view.area.value = ''; }

    text(text) {
        const { ed } = this;
        if (ed.options.readOnly) { ed.emit('refused'); return; }
        type(ed, text.replace(/\r\n?/g, '\n'));
    }

    // What an input method has so far is shown at the caret, and is not in the text yet.
    compose(text) {
        const { ed } = this;
        if (text && ed.selections.some((s) => !motion.empty(s))) ed.run('deleteLeft');
        ed.setInlays('compose', text ? ed.selections.map((s) => ({ pos: s.head, text, kind: 'compose' })) : []);
        ed.view.blink = true;
    }

    // ── Mouse ───────────────────────────────────────────────────────────────

    down(e) {
        const { ed } = this, { view, doc } = ed;
        if (!this.ours(e)) return;
        ed.focus();
        const at = view.at(e.clientX, e.clientY);
        const near = this.last && performance.now() - this.last.time < 450 && Math.hypot(e.clientX - this.last.x, e.clientY - this.last.y) < 5;
        this.clicks = near && e.button === this.last.button ? this.clicks + 1 : 1;
        this.last = { time: performance.now(), x: e.clientX, y: e.clientY, button: e.button };
        const hold = (drag) => { this.drag = drag; view.root.setPointerCapture(e.pointerId); };

        if (at.zone === 'bar' || at.zone === 'barX') {
            const t = view.thumbs(), down = at.zone === 'bar';
            const pos = down ? at.y : at.x, start = down ? t.y : t.x, size = down ? t.h : t.w;
            const grab = pos >= start && pos < start + size ? pos - start : size / 2;
            hold({ kind: at.zone, grab });
            this.dragBar(e);
            return;
        }
        if (at.zone === 'minimap') { hold({ kind: 'minimap' }); this.dragMap(e); return; }
        if (at.zone === 'fold' && e.button === 0 && ed.foldable(at.line) | !!view.layout.foldAt(at.line)) { toggleFold(ed, at.line); return; }
        if (at.zone === 'folded') { toggleFold(ed, at.line); return; }
        if (e.button === 2) {
            if (!ed.selections.some((s) => at.pos >= motion.from(s) && at.pos <= motion.to(s))) ed.select(at.pos);
            return;
        }
        ed.doc.seal();
        endSnippet(ed);
        if (at.zone === 'gutter' || at.zone === 'fold') {
            // From the numbers' side: less than 0 is in the column before them. A listener that sets `handled` keeps the line from being selected.
            const event = { line: at.line, x: at.x - view.column, handled: false };
            ed.emit('gutter', event);
            if (event.handled) return;
            this.clicks = 3;
        }
        if (e.button === 1 || (e.shiftKey && e.altKey)) {
            const line = e.button === 1 ? at.line : doc.lineOf(ed.main.anchor);
            const col = e.button === 1 ? view.virtualCol(at.x) : Math.round(view.layout.place(line, doc.at(ed.main.anchor).col).x / view.layout.charWidth);
            hold({ kind: 'columns', line, col });
            this.dragText(e);
            return;
        }
        if (e.button !== 0) return;
        if ((e.ctrlKey || e.metaKey) && !e.altKey && ed.link && ed.link(at.pos, at)) return;
        // Pressing in a selection may be the start of taking it somewhere else.
        const inside = this.clicks === 1 && !e.shiftKey && !e.altKey && ed.selections.length === 1 && at.pos > motion.from(ed.main) && at.pos < motion.to(ed.main);
        if (inside && !ed.options.readOnly) { hold({ kind: 'maybe', x: e.clientX, y: e.clientY, pos: at.pos }); return; }
        const unit = this.unit(at.pos);
        const others = e.altKey ? ed.selections : [];
        if (e.altKey && this.clicks === 1 && others.length > 1) {
            const there = others.find((s) => motion.empty(s) && s.head === at.pos);
            if (there) { ed.select(others.filter((s) => s !== there)); return; }
        }
        const kept = this.clicks > 1 && e.altKey ? others.slice(0, -1) : others;
        const base = e.shiftKey ? { from: ed.main.anchor, to: ed.main.anchor } : unit;
        hold({ kind: 'text', base, others: kept, clicks: this.clicks });
        this.dragText(e, at);
    }

    // What a click takes: a place, with two a word, with three a line, with four everything.
    unit(pos, clicks = this.clicks) {
        const { doc } = this.ed;
        if (clicks === 2) return motion.wordAt(doc, pos);
        if (clicks === 3) { const l = doc.lineOf(pos); return { from: doc.lineStart(l), to: l + 1 < doc.lines ? doc.lineStart(l + 1) : doc.length }; }
        if (clicks > 3) return { from: 0, to: doc.length };
        return { from: pos, to: pos };
    }

    dragText(e, at = this.ed.view.at(e.clientX, e.clientY)) {
        const { ed, drag } = this;
        if (drag.kind === 'columns') { selectColumns(ed, drag.line, drag.col, at.line, ed.view.virtualCol(at.x)); return; }
        const u = this.unit(at.pos, drag.clicks), { base } = drag;
        const s = u.from < base.from ? { anchor: base.to, head: u.from } : { anchor: base.from, head: Math.max(u.to, base.to) };
        if (drag.clicks === 1) s.end = at.end;
        ed.select([...drag.others, s], { reveal: false, push: !drag.begun });
        drag.begun = true;
        ed.mainIndex = Math.max(0, ed.selections.findIndex((x) => x.head === s.head));
    }

    dragBar(e) {
        const { view } = this.ed, box = view.root.getBoundingClientRect(), t = view.thumbs();
        if (this.drag.kind === 'bar') view.scrollTo(view.scrollX, (e.clientY - box.top - this.drag.grab) / Math.max(1, view.height - t.h) * view.maxY);
        else view.scrollTo((e.clientX - box.left - view.gutter - this.drag.grab) / Math.max(1, view.textWidth - t.w) * view.maxX, view.scrollY);
    }

    dragMap(e) {
        const { view } = this.ed, line = view.minimap.lineAt(e.clientY - view.root.getBoundingClientRect().top);
        view.scrollTo(view.scrollX, view.layout.rowOf(line) * view.lineHeight - view.height / 2);
    }

    move(e) {
        const { ed, drag } = this, { view } = ed;
        if (!drag) {
            if (!this.ours(e)) { this.over(null); return; }
            const at = view.at(e.clientX, e.clientY);
            this.over(at);
            ed.emit('point', { ...at, event: e });
            return;
        }
        this.lastMove = e;
        if (drag.kind === 'bar' || drag.kind === 'barX') return this.dragBar(e);
        if (drag.kind === 'minimap') return this.dragMap(e);
        if (drag.kind === 'maybe') {
            if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
            drag.kind = 'carry';
        }
        if (drag.kind === 'carry') {
            ed.dropAt = view.at(e.clientX, e.clientY).pos;
            view.root.style.cursor = e.ctrlKey ? 'copy' : 'move';
            view.invalidate();
        } else this.dragText(e);
        this.scrollEdge();
    }

    // Past an edge the text goes on scrolling while the button is held.
    scrollEdge() {
        clearTimeout(this.edge);
        const { ed, drag } = this, { view } = ed, e = this.lastMove;
        if (!drag || !/^(?:text|columns|carry)$/.test(drag.kind)) return;
        const box = view.root.getBoundingClientRect();
        const y = e.clientY < box.top ? e.clientY - box.top : e.clientY > box.bottom ? e.clientY - box.bottom : 0;
        const left = box.left + view.gutter, right = box.right - view.minimap.width - SCROLLBAR;
        const x = e.clientX < left ? e.clientX - left : e.clientX > right ? e.clientX - right : 0;
        if (!y && !x) return;
        this.edge = setTimeout(() => {
            if (!this.drag || !view.scrollTo(view.scrollX + Math.max(-40, Math.min(40, x / 2)), view.scrollY + Math.max(-120, Math.min(120, y)))) return;
            if (this.drag.kind === 'carry') ed.dropAt = view.at(e.clientX, e.clientY).pos; else this.dragText(e);
            this.scrollEdge();
        }, 30);
    }

    up(e) {
        const { ed, drag } = this;
        clearTimeout(this.edge);
        if (!drag) return;
        this.drag = null;
        const { root } = ed.view;
        if (root.hasPointerCapture && root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
        root.style.cursor = '';
        if (drag.kind === 'maybe') ed.select(drag.pos);
        if (drag.kind === 'carry') {
            const to = ed.dropAt;
            ed.dropAt = -1;
            if (e.type === 'pointerup' && to >= 0) this.moveText(to, e.ctrlKey || (e.altKey && e.metaKey));
        }
        ed.view.invalidate();
    }

    // Put the selected text at another place, and leave it where it was when `copy`.
    moveText(pos, copy) {
        const { ed } = this, a = motion.from(ed.main), b = motion.to(ed.main);
        if (pos >= a && pos <= b) { if (!copy) ed.select(pos); return; }
        const text = ed.doc.slice(a, b), edits = [{ from: pos, to: pos, text }];
        if (!copy) edits.push({ from: a, to: b, text: '' });
        const at = !copy && pos > b ? pos - (b - a) : pos;
        ed.edit(edits, { select: { anchor: at, head: at + text.length } });
    }

    over(at) {
        const { view } = this.ed, zone = at ? (at.zone === 'fold' ? 'gutter' : at.zone) : null;
        view.canvas.style.cursor = !zone || zone === 'text' ? 'text' : at.zone === 'fold' || zone === 'folded' ? 'pointer' : 'default';
        if (zone === view.hover) return;
        view.hover = zone;
        view.invalidate();
    }

    wheel(e) {
        const { ed } = this, { view } = ed;
        if (!this.ours(e)) return;
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); ed.run(e.deltaY < 0 ? 'fontZoomIn' : 'fontZoomOut'); return; }
        const fast = e.altKey ? 5 : 1;
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        // At the end of the text the page around the editor scrolls.
        if (view.scrollTo(view.scrollX + dx * fast, view.scrollY + dy * fast)) e.preventDefault();
    }

    // ── What is dropped from elsewhere ──────────────────────────────────────

    dragOver(e) {
        const { ed } = this;
        if (ed.options.readOnly || !e.dataTransfer || [...(e.dataTransfer.types || [])].includes('Files')) return;
        e.preventDefault();
        ed.dropAt = ed.view.at(e.clientX, e.clientY).pos;
        ed.view.invalidate();
    }

    drop(e) {
        const { ed } = this;
        ed.dropAt = -1;
        ed.view.invalidate();
        // Files are the app's to open: the event goes on to it.
        if (ed.options.readOnly || !e.dataTransfer || (e.dataTransfer.files && e.dataTransfer.files.length)) return;
        const text = (e.dataTransfer.getData('text/plain') || '').replace(/\r\n?/g, '\n');
        if (!text) return;
        e.preventDefault();
        const { pos } = ed.view.at(e.clientX, e.clientY);
        ed.edit([{ from: pos, to: pos, text }], { select: { anchor: pos, head: pos + text.length } });
        ed.focus();
    }

    dispose() { clearTimeout(this.edge); }
}
