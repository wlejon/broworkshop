// apps/figures/table.js — the figure's table, to look at and change. The table of
// an example belongs to its code and can only be looked at.

import { ask } from '/lib/kit/float.js';
import { h } from '/lib/kit/dom.js';
import { grid } from '/lib/grid/index.js';
import { Call, getIn, written } from './call.js';

const $ = (s) => document.querySelector(s);

export class TableView {
    /** `change(rows, what, code)` takes a new table as columns; `undo` and `redo` are the app's. */
    constructor({ change, undo, redo, status }) {
        Object.assign(this, { change, status, rows: null, grid: null });
        // The grid's steps are the app's: each edit goes there, and comes back from there.
        this.history = { record() {}, clear() {}, undo, redo };
        $('#add-row').onclick = () => { this.change(this.map((v) => [...v, null]), 'row'); this.grid.select(this.size - 1, this.names[0]); this.grid.focus(); };
        $('#add-column').onclick = () => this.name('New column', '', 'Add', (name) => this.change({ ...this.rows, [name]: new Array(this.size).fill(null) }, ''));
        $('#rename').onclick = () => {
            const old = this.names[this.grid.selection?.ranges?.[0]?.c0 ?? 0] ?? this.names[0];
            this.name(`Rename “${old}”`, old, 'Rename', (name) => this.change(Object.fromEntries(Object.entries(this.rows).map(([k, v]) => [k === old ? name : k, v])), '', renamed(this.code, old, name)));
        };
    }
    get names() { return Object.keys(this.rows || {}); }
    get size() { return this.rows ? this.rows[this.names[0]].length : 0; }
    map(fn) { return Object.fromEntries(Object.entries(this.rows).map(([k, v]) => [k, fn(v, k)])); }

    async name(title, value, action, done) {
        const got = await ask(title, [{ name: 'name', label: 'Name', value }], action, ({ name }) => (!name.trim() ? 'It needs a name' : name.trim() !== value && this.names.includes(name.trim()) ? 'There is a column of this name' : null));
        if (got && got.name.trim() !== value) done(got.name.trim());
    }

    /** Shows this table, or for null what the figure was made of. */
    show(rows, fig) {
        this.code = fig ? globalThis.__figures?.state.code : '';
        const own = !!rows, t = own ? rows : fig?.prepared.table;
        for (const b of $('#data-tools').querySelectorAll('button')) b.hidden = !own;
        if (own && this.grid && rows === this.rows) return;
        this.grid?.destroy?.(); this.grid = null; this.rows = own ? rows : null;
        const host = $('#grid');
        host.textContent = '';
        if (!t || (!own && !t.n)) { $('#shape').textContent = 'No table'; return; }
        const plain = own ? rows : Object.fromEntries(t.names.map((k) => [k, t.column(k)])), n = Object.values(plain)[0].length;
        $('#shape').textContent = `${n.toLocaleString('en-US')} rows`;
        this.grid = grid(host.appendChild(h('div', { style: { position: 'absolute', inset: '0' } })), plain, { editable: own, history: this.history, theme: 'dark', label: 'The figure\'s data' });
        this.grid.on('edit', ({ changes }) => {
            const next = { ...this.rows };
            for (const { id, key, value } of changes) { if (next[key] === this.rows[key]) next[key] = Array.from(next[key]); next[key][id] = value; }
            this.rows = next;
            this.change(next, '');
        });
    }
}

/** The code with a column under its new name, where x, y, colour, size and panels name it. */
export function renamed(code, old, name) {
    for (const k of ['x', 'y', 'color', 'r', 'facet']) {
        const c = new Call(code), t = c.get(k);
        if (t !== null && c.plain([k, 'value']) === old) code = c.set(getIn(t, ['value']) === t ? [k] : [k, 'value'], written(name));
    }
    return code;
}
