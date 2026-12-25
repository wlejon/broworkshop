// lib/grid/input.js — keys, the mouse, the wheel and the clipboard.

const NEAR = 450;

export class Input {
    constructor(grid) {
        this.grid = grid; this.drag = null; this.last = null; this.composing = false;
        const { root, area } = grid.view, on = (el, name, fn, o) => el.addEventListener(name, fn, o);
        on(area, 'keydown', (e) => this.key(e));
        on(area, 'input', () => { if (grid.editor.on) grid.editor.changed(); else if (area.value) grid.editor.begin({ quick: true }); });
        on(area, 'compositionstart', () => { this.composing = true; });
        on(area, 'compositionend', () => { this.composing = false; });
        on(area, 'copy', (e) => this.copy(e, false)); on(area, 'cut', (e) => this.copy(e, true));
        on(area, 'paste', (e) => {
            if (grid.editor.on) return;
            e.preventDefault();
            const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
            if (text) grid.paste(text);
        });
        on(area, 'focus', () => { grid.view.focused = true; grid.view.invalidate(); grid.emit('focus'); });
        on(area, 'blur', () => {
            grid.view.focused = false; grid.view.invalidate(); grid.emit('blur');
            // Asked a little later, when it is known where the focus went.
            setTimeout(() => { const to = document.activeElement; if (grid.editor.on && to !== area && !(grid.editor.friend && to === grid.editor.friend) && !grid.editor.commit()) grid.editor.cancel(); }, 0);
        });
        on(root, 'mousedown', (e) => { if (this.ours(e)) e.preventDefault(); });
        on(root, 'pointerdown', (e) => this.down(e)); on(root, 'pointermove', (e) => this.move(e));
        on(root, 'pointerup', (e) => this.up(e)); on(root, 'lostpointercapture', (e) => this.up(e));
        on(root, 'pointerleave', () => { if (!this.drag) this.over(null); });
        on(root, 'wheel', (e) => this.wheel(e), { passive: false });
        on(root, 'contextmenu', (e) => { if (this.ours(e)) grid.emit('context', { event: e, ...grid.view.at(e.clientX, e.clientY) }); });
    }
    dispose() { clearTimeout(this.edge); }
    ours(e) { const { view } = this.grid; return e.target === view.canvas || e.target === view.root; }

    // --- keys ---
    key(e) {
        const { grid } = this, { editor } = grid;
        if (this.composing || e.isComposing) return;
        if (grid.options.onKey && grid.options.onKey(e)) { e.preventDefault(); return; }
        if (editor.on ? this.editing(e) : this.moving(e)) { e.preventDefault(); e.stopPropagation(); }
    }

    editing(e) {
        const { editor } = this.grid, { choices } = editor, k = e.key;
        if (choices.on && (k === 'ArrowDown' || k === 'ArrowUp')) { choices.move(k === 'ArrowDown' ? 1 : -1); return true; }
        if (choices.on && k === 'Escape' && choices.items.some((i) => i.stay)) { choices.hide(); return true; }
        if (k === 'Escape') { editor.cancel(); return true; }
        if (choices.chosen && (k === 'Tab' || k === 'Enter')) { const it = choices.chosen; editor.take(it); if (it.stay) return true; }
        if (k === 'Enter' && (e.altKey || e.ctrlKey) && !e.shiftKey) { const { selectionStart: a, selectionEnd: b, value } = editor.area; editor.setText(value.slice(0, a) + '\n' + value.slice(b), a + 1); return true; }
        if (k === 'Enter') { editor.commit(e.shiftKey ? -1 : 1, 0); return true; }
        if (k === 'Tab') { editor.commit(0, e.shiftKey ? -1 : 1); return true; }
        if (k === 'F2') { editor.quick = !editor.quick; return true; }
        const step = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
        if (step && editor.quick) {
            if (this.grid.options.onPoint && this.grid.options.onPoint({ step, extend: e.shiftKey, jump: e.ctrlKey || e.metaKey })) return true;
            if (e.shiftKey) return false;
            editor.commit(...step); return true;
        }
        return false;
    }

    moving(e) {
        const { grid } = this, { selection: s, view } = grid, ctrl = e.ctrlKey || e.metaKey, extend = e.shiftKey, k = e.key;
        if (!grid.cols.length) return false;
        const step = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k], group = grid.source.group(s.row);
        if (e.altKey) {
            if (k === 'ArrowDown' && !ctrl) { if (grid.cols[s.col].options && grid.mayEdit(s.row, s.col)) grid.beginEdit(); else grid.openFilter(s.col); return true; }
            return false;
        }
        if (group && !ctrl && !extend && (k === 'ArrowLeft' || k === 'ArrowRight' || k === ' ' || k === 'Enter')) { const open = k === 'ArrowRight' ? true : k === 'ArrowLeft' ? false : undefined; if (open === undefined || grid.source.isOpen(group) !== open) { grid.toggle(group, open); return true; } }
        if (k === ' ' && !ctrl && !extend) {
            const { key } = grid.cols[s.col], v = grid.source.value(s.row, key);
            if (typeof v !== 'boolean' || !grid.mayEdit(s.row, s.col)) return false;
            grid.edit([{ row: s.row, key, value: !v }]); return true;
        }
        if (step) { grid.move(step[0], step[1], { extend, jump: ctrl }); return true; }
        const last = Math.max(0, grid.Y.count - 1), wide = grid.X.count - 1, to = (row, col) => { if (extend) s.extend({ row, col }); else s.set({ row, col }); grid.reveal(row, col); return true; }, at = extend ? s.to : s;
        if (k === 'PageDown' || k === 'PageUp') return to(Math.max(0, Math.min(last, at.row + (k === 'PageDown' ? 1 : -1) * view.pageRows)), at.col);
        if (k === 'Home') return to(ctrl ? 0 : at.row, 0);
        if (k === 'End') { const u = grid.used(); return to(ctrl ? u.row : at.row, ctrl ? u.col : Math.min(wide, u.col)); }
        if (k === 'Tab') { if (!s.step(false, extend)) grid.move(0, extend ? -1 : 1); return true; }
        if (k === 'Enter') { if (!s.step(true, extend)) grid.move(extend ? -1 : 1, 0); return true; }
        if (k === 'F2') { grid.beginEdit(); return true; }
        if (k === 'Delete' || k === 'Backspace') { grid.clear(); return true; }
        if (k === 'Escape') { if (s.count > 1) s.set({ row: s.row, col: s.col }); return true; }
        if (k === ' ' && ctrl) { s.set({ row: 0, col: s.range.c0 }, { row: last, col: s.range.c1 }); return true; }
        if (k === ' ' && extend) { s.set({ row: s.range.r0, col: 0 }, { row: s.range.r1, col: wide }); return true; }
        if (ctrl) {
            const c = k.toLowerCase();
            if (c === 'c' || c === 'x') { this.ready(); return false; }
            if (c === 'a') { s.set({ row: 0, col: 0 }, { row: last, col: wide }); return true; }
            if (c === 'z') { if (extend) grid.redo(); else grid.undo(); return true; }
            if (c === 'y') { grid.redo(); return true; }
            if (c === 'd') { grid.fillDown(); return true; }
            if (c === 'r') { grid.fillRight(); return true; }
        }
        return false;
    }

    // --- the clipboard ---
    /** The field needs something chosen in it for a copy to be made of. */
    ready() { const { area } = this.grid.view; area.value = ' '; area.setSelectionRange(0, 1); clearTimeout(this.wipe); this.wipe = setTimeout(() => { if (!this.grid.editor.on && area.value === ' ') area.value = ''; }, 0); }
    copy(e, cut) {
        const { grid } = this;
        if (grid.editor.on) return;
        e.preventDefault();
        const b = grid.block();
        if (b && e.clipboardData) { e.clipboardData.setData('text/plain', b.text); e.clipboardData.setData('text/html', b.html); grid.emit('copy', { ...b, cut }); if (cut && !grid.options.onCut) grid.clear('Cut'); else if (cut) grid.options.onCut(b); }
        grid.view.area.value = '';
    }

    // --- the mouse ---
    down(e) {
        const { grid } = this, { view, selection: s, editor } = grid;
        if (!this.ours(e)) return;
        const at = view.at(e.clientX, e.clientY), near = this.last && performance.now() - this.last.time < NEAR && Math.hypot(e.clientX - this.last.x, e.clientY - this.last.y) < 5 && this.last.button === e.button, twice = near && this.last.n === 1;
        this.last = { time: performance.now(), x: e.clientX, y: e.clientY, button: e.button, n: twice ? 2 : 1 };
        const hold = (drag) => { this.drag = drag; view.root.setPointerCapture(e.pointerId); };
        if (at.zone === 'bar' || at.zone === 'barX') {
            const t = view.thumbs(), up = at.zone === 'bar', pos = up ? at.y : at.x, start = up ? t.y : t.x, size = up ? t.h : t.w;
            hold({ kind: at.zone, grab: pos >= start && pos < start + size ? pos - start : size / 2 }); this.bar(e);
            return;
        }
        // While a formula is written a cell that is clicked goes into it.
        if (editor.on && at.zone === 'cell' && grid.options.onPoint && grid.options.onPoint({ from: at, to: at })) { hold({ kind: 'point', from: at }); return; }
        if (editor.on && !editor.commit()) return;
        const shown = grid.panel && grid.panel.col;
        grid.closeFilter();
        view.area.focus();
        const last = Math.max(0, grid.Y.count - 1), wide = Math.max(0, grid.X.count - 1), add = e.ctrlKey || e.metaKey, begin = (kind, from, to) => { if (e.shiftKey && s.ranges.length) s.extend(to); else s.set(from, to, { add }); hold({ kind }); };
        if (at.edge !== undefined) {
            const row = at.zone === 'gutter';
            if (twice) { if (row) grid.setRowHeight(at.edge, null); else grid.autoWidth(at.edge); return; }
            hold({ kind: 'size', row, i: at.edge, start: row ? e.clientY : e.clientX, was: (row ? grid.Y : grid.X).get(at.edge) });
        } else if (at.zone === 'handle') hold({ kind: 'fill', from: { ...s.range } });
        else if (at.zone === 'corner') s.set({ row: 0, col: 0 }, { row: last, col: wide });
        else if (at.zone === 'gutter' && !at.past) { if (!(e.button === 2 && s.has(at.row, 0) && s.has(at.row, wide))) begin('rows', { row: at.row, col: 0 }, { row: at.row, col: wide }); }
        else if (at.zone === 'head') {
            if (at.button) { if (shown !== at.col) grid.openFilter(at.col); }
            else if (grid.options.header === 'letters' || add || e.button === 2) { if (!(e.button === 2 && s.has(0, at.col) && s.has(last, at.col))) begin('cols', { row: 0, col: at.col }, { row: last, col: at.col }); }
            else if (e.button === 0) hold({ kind: 'head', col: at.col, x: e.clientX, y: e.clientY, shift: e.shiftKey });
        } else if (at.zone === 'cell' && !at.past) {
            const group = grid.source.group(at.row);
            if (e.button === 2) { if (!s.has(at.row, at.col)) s.set(at); return; }
            if (e.button !== 0) return;
            if (group && (twice || at.x < view.gutter + 22 + group.level * 16)) { s.set({ row: at.row, col: 0 }); grid.toggle(group); return; }
            if (twice && !e.shiftKey) { grid.beginEdit(); return; }
            begin('cells', { row: at.row, col: at.col }, { row: at.row, col: at.col });
            grid.emit('click', { ...at, event: e });
        }
    }

    move(e) {
        const { grid, drag } = this, { view } = grid;
        if (!drag) { this.over(this.ours(e) ? view.at(e.clientX, e.clientY) : null); return; }
        this.lastMove = e;
        if (drag.kind === 'bar' || drag.kind === 'barX') this.bar(e);
        else if (drag.kind === 'size') { const d = (drag.row ? e.clientY : e.clientX) - drag.start; if (drag.row) grid.setRowHeight(drag.i, Math.max(6, drag.was + d), true); else grid.setWidth(drag.i, Math.max(24, drag.was + d), true); }
        else if (drag.kind === 'head') { if (drag.moving || Math.abs(e.clientX - drag.x) > 6) { drag.moving = true; view.root.style.cursor = 'grabbing'; } }
        else { this.reach(e); this.scrollEdge(); }
    }
    /** What a drag has come to, wherever the pointer is. */
    reach(e) {
        const { grid, drag } = this, { view, selection: s } = grid, box = view.root.getBoundingClientRect(), c = (v, a, b) => Math.max(a, Math.min(b, v));
        const at = view.at(c(e.clientX, box.left + view.gutter + 1, box.left + view.right - 1), c(e.clientY, box.top + view.head + 1, box.top + view.bottom - 1)), last = Math.max(0, grid.Y.count - 1), wide = Math.max(0, grid.X.count - 1);
        if (drag.kind === 'cells') s.extend(at); else if (drag.kind === 'rows') s.extend({ row: at.row, col: wide }); else if (drag.kind === 'cols') s.extend({ row: last, col: at.col });
        else if (drag.kind === 'point') grid.options.onPoint({ from: drag.from, to: at });
        else if (drag.kind === 'fill') {
            const f = drag.from, down = Math.max(at.row - f.r1, f.r0 - at.row), over = Math.max(at.col - f.c1, f.c0 - at.col);
            grid.filling = down <= 0 && over <= 0 ? null : down >= over ? { ...f, r0: Math.min(f.r0, at.row), r1: Math.max(f.r1, at.row) } : { ...f, c0: Math.min(f.c0, at.col), c1: Math.max(f.c1, at.col) };
            view.invalidate();
        }
    }
    // Past an edge the cells go on scrolling while the button is held.
    scrollEdge() {
        clearTimeout(this.edge);
        const { view } = this.grid, e = this.lastMove;
        if (!this.drag || !/^(cells|rows|cols|fill|point)$/.test(this.drag.kind)) return;
        const b = view.root.getBoundingClientRect(), past = (v, a, z) => (v < a ? v - a : v > z ? v - z : 0), x = this.drag.kind === 'rows' ? 0 : past(e.clientX, b.left + view.gutter, b.left + view.right), y = this.drag.kind === 'cols' ? 0 : past(e.clientY, b.top + view.head, b.top + view.bottom);
        if (!x && !y) return;
        this.edge = setTimeout(() => { if (!this.drag || !view.scrollTo(view.sx + Math.max(-60, Math.min(60, x)), view.sy + Math.max(-400, Math.min(400, y * 2)))) return; this.reach(e); this.scrollEdge(); }, 30);
    }

    up(e) {
        const { grid, drag } = this, { view } = grid;
        clearTimeout(this.edge);
        if (!drag) return;
        this.drag = null;
        if (view.root.hasPointerCapture && view.root.hasPointerCapture(e.pointerId)) view.root.releasePointerCapture(e.pointerId);
        view.root.style.cursor = '';
        if (drag.kind === 'size') grid.emit(drag.row ? 'rowsize' : 'colsize', { i: drag.i, size: (drag.row ? grid.Y : grid.X).get(drag.i), was: drag.was });
        else if (drag.kind === 'head' && e.type === 'pointerup') {
            if (!drag.moving) grid.turnSort(drag.col, drag.shift);
            else { const at = view.at(e.clientX, e.clientY); grid.moveColumn(drag.col, at.col); }
        } else if (drag.kind === 'fill') { const to = grid.filling; grid.filling = null; view.invalidate(); if (to) grid.fill(drag.from, to); }
        else if (drag.kind === 'point') grid.options.onPoint({ done: true });
    }

    bar(e) {
        const { view } = this.grid, b = view.root.getBoundingClientRect(), t = view.thumbs(), { kind, grab } = this.drag;
        if (kind === 'bar') view.scrollTo(view.sx, ((e.clientY - b.top - view.top - grab) / Math.max(1, view.bodyH - t.h)) * view.maxY);
        else view.scrollTo(((e.clientX - b.left - view.left - grab) / Math.max(1, view.bodyW - t.w)) * view.maxX, view.sy);
    }
    over(at) {
        const { view } = this.grid, was = view.hover, name = (h) => (h ? `${h.zone}${h.zone === 'head' ? h.col : ''}` : '');
        view.canvas.style.cursor = !at ? '' : at.edge !== undefined ? (at.zone === 'gutter' ? 'ns-resize' : 'ew-resize') : at.zone === 'handle' ? 'crosshair' : at.button ? 'pointer' : 'default';
        view.hover = at;
        if (name(was) !== name(at)) view.invalidate();
        this.grid.emit('hover', at);
    }
    wheel(e) {
        const { view } = this.grid;
        if (!this.ours(e) && e.target !== view.area || e.ctrlKey) return;
        const unit = e.deltaMode === 1 ? this.grid.options.rowHeight : 1, [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        // At the end of the rows the page around the grid scrolls.
        if (view.scrollTo(view.sx + dx * unit, view.sy + dy * unit * (e.altKey ? 5 : 1))) e.preventDefault();
    }
}
