// lib/grid/edit.js — the field a cell is changed in, and the list under it.
//
// The field is there all the time, unseen at the chosen cell: what is typed, by an
// input method too, comes into it, and it is shown from the first letter on.

/** A list to choose from under a field: `items` are texts or `{ text, label, note }`. */
export class Choices {
    constructor(root, take) { this.root = root; this.take = take; this.el = null; this.items = []; this.at = -1; }
    show(items, x, y, at = 0) {
        this.items = items.map((i) => (typeof i === 'object' ? i : { text: String(i) }));
        if (!this.items.length) { this.hide(); return; }
        if (!this.el) {
            this.el = document.createElement('div');
            this.el.className = 'gr-popup gr-choices'; this.el.setAttribute('role', 'listbox');
            this.el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const row = e.target.closest('[data-i]'); if (row) this.take(this.items[Number(row.dataset.i)]); });
            this.el.addEventListener('mousedown', (e) => e.preventDefault());
            this.root.append(this.el);
        }
        this.el.textContent = '';
        this.items.forEach((it, i) => {
            const d = document.createElement('div');
            d.dataset.i = i; d.setAttribute('role', 'option'); d.textContent = it.label || it.text;
            if (it.note) { const s = document.createElement('small'); s.textContent = it.note; d.append(s); }
            this.el.append(d);
        });
        this.el.style.left = x + 'px'; this.el.style.top = y + 'px';
        this.go(at);
        const b = this.el.getBoundingClientRect(), r = this.root.getBoundingClientRect();
        if (b.right > r.right) this.el.style.left = Math.max(0, r.width - b.width - 4) + 'px';
    }
    get on() { return !!this.el; }
    get chosen() { return this.on ? this.items[this.at] || null : null; }
    go(i) { this.at = i < 0 ? -1 : i % this.items.length; [...this.el.children].forEach((d, k) => { d.classList.toggle('on', k === this.at); d.setAttribute('aria-selected', String(k === this.at)); if (k === this.at && d.scrollIntoView) d.scrollIntoView({ block: 'nearest' }); }); }
    move(d) { if (this.on) this.go((this.at + d + this.items.length) % this.items.length); }
    hide() { if (this.el) { this.el.remove(); this.el = null; } this.items = []; this.at = -1; }
}

export class Editor {
    constructor(grid) {
        this.grid = grid; this.on = false; this.row = this.col = 0; this.quick = false; this.fault = null; this.friend = null;
        this.choices = new Choices(grid.view.root, (it) => { this.take(it); if (!it.stay) this.commit(1, 0); });
    }
    get area() { return this.grid.view.area; }
    get column() { return this.grid.cols[this.col]; }
    get text() { return this.area.value; }

    /**
     * Opens the chosen cell. `text` is put in place of what is in it; `quick` is
     * typing over a cell, where the arrows go on to the next one. False when it may not be changed.
     */
    begin({ text, quick = false, select = false, focus = true } = {}) {
        const { grid } = this, { row, col } = grid.selection;
        if (this.on) return true;
        if (!grid.mayEdit(row, col)) { this.area.value = ''; grid.emit('refused', { row, col }); return false; }
        grid.view.reveal(row, col);
        this.on = true; this.row = row; this.col = col; this.quick = quick;
        const { area } = this;
        // What an input method is making must not be touched.
        if (text !== undefined && area.value !== text) area.value = text;
        area.classList.add('on');
        if (focus) area.focus();
        if (!quick) area.setSelectionRange(select ? 0 : area.value.length, area.value.length);
        this.place();
        grid.emit('editstart', { row, col });
        this.changed();
        return true;
    }
    /** The field's text, from elsewhere: a formula bar, a list, a cell that was pointed at. */
    setText(text, caret = text.length) { this.area.value = text; this.area.setSelectionRange(caret, caret); this.changed(); }

    changed() {
        this.say(null);
        const { grid, column } = this, { value, selectionStart } = this.area;
        const list = grid.options.complete ? grid.options.complete(value, selectionStart, column, this.row) : null;
        // What is there already is the one marked; of what is only begun, the first.
        if (list) { const same = list.findIndex((i) => (i.text ?? i) === value); this.list(list, same >= 0 ? same : value === '' ? -1 : 0); }
        else if (column.options) { const s = value.toLowerCase(), all = column.options.map(String), some = all.filter((o) => o.toLowerCase().startsWith(s)); this.list(value === '' || all.includes(value) ? all : some, all.includes(value) ? all.indexOf(value) : column.strict && value && some.length ? 0 : -1); } else this.choices.hide();
        this.place();
        grid.emit('editinput', { row: this.row, col: this.col, text: value, caret: selectionStart });
    }
    list(items, at = 0) { const b = this.grid.view.rect(this.row, this.col); if (items.length) this.choices.show(items, b.x, b.y + b.h + 1, at); else this.choices.hide(); }
    /** Puts a choice in: all of the text, or from `from` to the caret. */
    take(it) {
        if (it.from === undefined) this.setText(it.text);
        else { const { value, selectionStart: at } = this.area; this.setText(value.slice(0, it.from) + it.text + value.slice(at), it.from + it.text.length); }
    }

    /** Puts what was typed into the cell and goes on by so many rows and columns; stays, and says why, when it is no value for it. */
    commit(dr = 0, dc = 0) {
        if (!this.on) return true;
        const { grid, column, row, col } = this, text = this.area.value, r = grid.read(row, column, text);
        if (r.error) { this.say(r.error); grid.emit('invalid', { row, col, text, error: r.error }); return false; }
        this.close();
        const key = column.key, was = grid.source.value(row, key), same = r.same ?? (was === r.value || (was instanceof Date && r.value instanceof Date && +was === +r.value));
        if (!same) grid.edit([{ row, key, value: r.value }], 'Edit');
        if ((dr || dc) && !grid.selection.step(!!dr, dr < 0 || dc < 0)) grid.move(dr, dc);
        return true;
    }
    cancel() { if (this.on) this.close(); }
    close() {
        const had = document.activeElement === this.friend;
        this.on = false; this.choices.hide(); this.say(null);
        this.area.value = ''; this.area.classList.remove('on');
        if (had) this.area.focus();
        this.place(); this.grid.view.invalidate();
        this.grid.emit('editend', { row: this.row, col: this.col });
    }
    say(error) {
        this.area.classList.toggle('bad', !!error);
        if (this.fault) { this.fault.remove(); this.fault = null; }
        if (!error) return;
        this.choices.hide();
        this.fault = document.createElement('div');
        this.fault.className = 'gr-popup gr-fault'; this.fault.setAttribute('role', 'alert'); this.fault.textContent = error;
        const b = this.grid.view.rect(this.row, this.col);
        this.fault.style.left = b.x + 'px'; this.fault.style.top = b.y + b.h + 3 + 'px';
        this.grid.view.root.append(this.fault);
    }

    /** The field where the cell is, wide enough for what is in it. */
    place() {
        const { grid, area } = this, { view } = grid, s = grid.selection, b = view.rect(this.on ? this.row : s.row, this.on ? this.col : s.col), st = area.style;
        if (!view.width) return;
        const lines = this.on ? area.value.split('\n') : [''], font = view.font(), w = this.on ? Math.max(b.w + 1, Math.min(view.right - b.x, 18 + Math.max(...lines.map((l) => view.measure(l, font))))) : 2;
        const x = Math.round(Math.max(0, Math.min(view.width - 20, b.x))), y = Math.round(Math.max(0, Math.min(view.height - 20, b.y))), h = this.on ? Math.max(b.h + 1, 6 + lines.length * Math.round(grid.options.fontSize * 1.35)) : 18, now = [x, y, w, h].join();
        if (now === this.at) return;
        this.at = now;
        st.left = x - (this.on ? 1 : 0) + 'px'; st.top = y - (this.on ? 1 : 0) + 'px'; st.width = w + 'px'; st.height = h + 'px'; st.font = font; st.lineHeight = this.on && lines.length === 1 ? h - 6 + 'px' : Math.round(grid.options.fontSize * 1.35) + 'px';
    }
}
