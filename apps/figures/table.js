// apps/figures/table.js — the figure's table, to look at and change. The table of
// an example belongs to its code and can only be looked at.

import { ask } from '/lib/kit/float.js';
import { h } from '/lib/kit/dom.js';
import { grid } from '/lib/grid/index.js';
import { Call, getIn, written } from './call.js';

const $ = (s) => document.querySelector(s);

export class TableView {
    /** `change(rows, what, code)` takes a new table, a Map of columns by name; `turn(rows)` one that needs another figure; `undo` and `redo` are the app's. */
    constructor({ change, turn, undo, redo, status }) {
        Object.assign(this, { change, status, rows: null, grid: null });
        // The grid's steps are the app's: each edit goes there, and comes back from there.
        this.history = { record() {}, clear() {}, undo, redo };
        $('#add-row').onclick = () => { this.change(this.map((v) => [...v, null]), 'row'); this.grid.select(this.size - 1, this.names[0]); this.grid.focus(); };
        $('#add-column').onclick = () => this.name('New column', '', 'Add', (name) => this.change(new Map([...this.rows, [name, new Array(this.size).fill(null)]]), ''));
        $('#turn').onclick = () => turn(turned(this.rows));
        $('#rename').onclick = () => {
            const old = this.names[this.grid.selection?.ranges?.[0]?.c0 ?? 0] ?? this.names[0];
            this.name(`Rename “${old}”`, old, 'Rename', (name) => this.change(new Map([...this.rows].map(([k, v]) => [k === old ? name : k, v])), '',renamed(this.code, old, name)));
        };
    }
    get names() { return this.rows ? [...this.rows.keys()] : []; }
    get size() { return this.rows ? this.rows.get(this.names[0]).length : 0; }
    map(fn) { return new Map([...this.rows].map(([k, v]) => [k, fn(v, k)])); }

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
        const plain = own ? rows : new Map(t.names.map((k) => [k, t.column(k)])), n = plain.get([...plain.keys()][0]).length;
        $('#shape').textContent = `${n.toLocaleString('en-US')} rows`; $('#turn').disabled = n > 60;
        this.grid = grid(host.appendChild(h('div', { style: { position: 'absolute', inset: '0' } })), plain, { editable: own, history: this.history, theme: 'dark', label: 'The figure\'s data' });
        this.grid.on('edit', ({ changes }) => {
            const next = new Map(this.rows);
            for (const { id, key, value } of changes) { if (next.get(key) === this.rows.get(key)) next.set(key, Array.from(next.get(key))); next.get(key)[id] = value; }
            this.rows = next;
            this.change(next, '');
        });
    }
}

/** The code with a column under its new name, where x, y, colour, size and panels name it. */
export function renamed(code, old, name) {
    for (const k of ['x', 'y', 'color', 'r', 'facet']) {
        const c = new Call(code), t = c.get(k), names = t === null ? [] : c.names(k) || [], next = names.map((n) => (n === old ? name : n));
        if (names.includes(old)) code = c.set(getIn(t, ['value']) === t ? [k] : [k, 'value'], written(c.plain([k, 'value']) === old ? name : next));
    }
    return code;
}

/** The table with its rows as columns: the first column with words in it, or else the first, has their headings. */
export function turned(rows) {
    const all = [...rows], [head, heads] = all.find(([, v]) => Array.from(v).some((q) => typeof q === 'string')) || all[0], rest = all.filter(([k]) => k !== head), names = rest.map(([k]) => k), years = names.length > 0 && names.every((k) => /^(1[5-9]|2[01])\d\d$/.test(k));
    const out = new Map([[years ? 'Year' : head, years ? names.map(Number) : names]]);
    Array.from(heads).forEach((h, i) => {
        const plain = String(h ?? '').trim() || `Column ${i + 2}`;
        let name = plain;
        for (let k = 2; out.has(name); k++) name = `${plain} ${k}`;
        out.set(name, rest.map(([, v]) => v[i] ?? null));
    });
    return out;
}
