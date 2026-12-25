// lib/grid/filter.js — the panel under a column's heading: how its values lie, and
// which of them to keep. A histogram (lib/figure) is brushed; texts are ticked.

import { figure, rect } from '/lib/figure/index.js';
import { editText, readValue } from './format.js';

const SHOWN = 200;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (text, fn, on) => { const b = el('button', on ? 'on' : '', text); b.type = 'button'; b.onclick = fn; return b; };

export class FilterPanel {
    constructor(grid, col) {
        this.grid = grid; this.col = col; this.column = grid.cols[col];
        const { root } = grid.view, box = this.el = el('div', 'gr-popup gr-filter'), r = grid.view.colX(col);
        box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', `Filter ${this.column.label}`);
        box.style.left = Math.max(0, Math.min(root.clientWidth - 304, r)) + 'px'; box.style.top = grid.view.head + 'px';
        box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); grid.closeFilter(); grid.focus(); } });
        this.top = el('div', 'row'); this.body = el('div'); this.body.style.cssText = 'display:flex;flex-direction:column;gap:8px;'; this.foot = el('div', 'row');
        box.append(this.top, this.body, this.foot);
        root.append(box);
        this.heads(); this.build();
    }
    close() { this.gone = true; this.el.remove(); }

    get filter() { return this.grid.filters.get(this.column.key) || null; }
    apply(f) { this.grid.filter(this.column.key, f); this.heads(); this.feet(); }

    heads() {
        const { grid, column } = this, { key } = column, s = grid.sorts.find((q) => q.key === key);
        this.top.textContent = '';
        this.top.append(el('b', '', column.label), button('A\u2191', () => { grid.sort([{ key }]); this.heads(); }, s && !s.desc), button('Z\u2193', () => { grid.sort([{ key, desc: true }]); this.heads(); }, s && s.desc));
        if (grid.source.groupsBy) { const on = grid.source.groups.includes(key); this.top.append(button('Group', () => { grid.groupBy(on ? grid.source.groups.filter((k) => k !== key) : [...grid.source.groups, key]); this.heads(); }, on)); }
    }
    feet() {
        this.foot.textContent = '';
        const n = this.grid.source.rowCount, said = this.grid.source.order ? this.grid.source.order.length : n;
        const s = el('small', '', `${said.toLocaleString('en-US')} rows`); s.style.flex = '1';
        this.foot.append(s);
        if (this.missing) { const only = this.filter && this.filter.empty === true; this.foot.append(button(`${this.missing.toLocaleString('en-US')} empty`, () => { this.apply(only ? null : { empty: true }); this.build(); }, only)); }
        if (this.filter) this.foot.append(button('Clear', () => { this.apply(null); this.build(); }));
    }

    async build() {
        const { source } = this.grid;
        let d = source.distribution ? source.distribution(this.column.key) : null;
        if (d && typeof d.then === 'function') { this.body.textContent = ''; this.body.append(el('small', '', 'Counting...')); try { d = await d; } catch (e) { d = null; } if (this.gone) return; }
        this.body.textContent = ''; this.missing = d ? d.missing : 0;
        if (d && d.kind === 'bins' && d.bins.length) this.bins(d); else if (d && d.kind === 'values') this.values(d); else this.words();
        this.feet();
    }

    // --- numbers and dates ---
    bins(d) {
        const { grid, column } = this, dated = column.type === 'date' || column.type === 'datetime', as = (v) => (dated ? new Date(v) : v), n = d.bins.length;
        const table = { a: d.bins.map((b) => as(b.from)), b: d.bins.map((b) => as(b.to)), zero: new Array(n).fill(0), all: d.bins.map((b) => b.all), left: d.bins.map((b) => b.left) }, th = grid.theme;
        const fig = this.figure = figure(table, {
            marks: [rect({ x1: 'a', x2: 'b', y1: 'zero', y2: 'all', color: th.barPale, inset: 0.5 }), rect({ x1: 'a', x2: 'b', y1: 'zero', y2: 'left', color: th.bar, inset: 0.5 })],
            x: { label: '', ...(dated ? { zone: 'UTC' } : {}) }, y: { hide: true }, theme: { base: th.dark ? 'dark' : 'light', bg: th.popup }, size: { width: 278, height: 118, text: 11, least: 8 }, alt: `How ${column.label} is spread over its values`,
        });
        const lo = el('input'), hi = el('input'), f = this.filter || {}, show = (v) => (v === undefined || v === null ? '' : editText(dated && !(v instanceof Date) ? new Date(v) : v, column));
        for (const [i, name, v, at] of [[lo, 'From', f.min, d.min], [hi, 'To', f.max, d.max]]) { i.type = 'text'; i.setAttribute('aria-label', `${name} ${column.label}`); i.placeholder = show(at); i.value = show(v); }
        const read = (i) => { const r = readValue(i.value, { ...column, loose: true }); i.style.borderColor = r.error ? th.error : ''; return r; };
        const typed = () => { const a = read(lo), b = read(hi); if (!a.error && !b.error) this.apply(a.value === null && b.value === null ? null : { min: a.value, max: b.value }); };
        lo.onchange = hi.onchange = typed;
        for (const i of [lo, hi]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') typed(); });
        fig.on('brush', (e) => {
            if (!e || !e.x) { if (!e) { lo.value = hi.value = ''; this.apply(null); } return; }
            let [a, b] = e.x.map(Number);
            // What is brushed to the edge has no end there; whole numbers are taken whole.
            if (d.whole) { a = Math.ceil(a - 1e-9); b = Math.ceil(b - 1e-9) - 1; if (b < a) b = a; } else if (!dated) { const p = Math.max(0, 2 - Math.floor(Math.log10((d.max - d.min) || 1))); a = Number(a.toFixed(p)); b = Number(b.toFixed(p)); }
            const min = a <= d.min ? null : as(a), max = b >= d.max ? null : as(b);
            lo.value = show(min); hi.value = show(max);
            this.apply(min === null && max === null ? null : { min, max });
        });
        const row = el('div', 'row'); row.append(lo, el('small', '', 'to'), hi);
        this.body.append(fig.element, row);
    }

    // --- texts and yes or no ---
    values(d) {
        const { column } = this, kept = this.filter && this.filter.in ? new Set(this.filter.in) : null, most = Math.max(1, ...d.values.map((v) => v.all));
        let chosen = kept;
        const find = el('input'), box = el('div', 'gr-values'), row = el('div', 'row');
        find.type = 'text'; find.placeholder = `Find in ${d.values.length.toLocaleString('en-US')}`; find.setAttribute('aria-label', `Find in ${column.label}`); find.value = (this.filter && this.filter.text) || '';
        const fill = () => {
            const s = find.value.toLowerCase(), list = d.values.filter((v) => !s || String(v.value).toLowerCase().includes(s));
            box.textContent = '';
            for (const v of list.slice(0, SHOWN)) {
                const l = el('label'), c = el('input'), i = el('i');
                c.type = 'checkbox'; c.checked = chosen ? chosen.has(v.value) : false;
                c.onchange = () => { chosen = new Set(chosen || []); if (c.checked) chosen.add(v.value); else chosen.delete(v.value); find.value = s ? find.value : ''; this.apply(chosen.size ? { in: [...chosen] } : null); };
                i.style.width = `${(v.left / most) * 230}px`;
                l.append(c, el('span', '', this.grid.write(column, v.value)), el('small', '', v.left === v.all ? v.all.toLocaleString('en-US') : `${v.left.toLocaleString('en-US')} of ${v.all.toLocaleString('en-US')}`), i);
                box.append(l);
            }
            if (list.length > SHOWN) box.append(el('small', '', `and ${(list.length - SHOWN).toLocaleString('en-US')} more`));
        };
        find.oninput = fill;
        row.append(find);
        if (column.type !== 'bool') row.append(button('Has it', () => { chosen = null; this.apply(find.value ? { text: find.value } : null); fill(); }));
        this.body.append(row, box);
        fill();
    }

    // --- where nothing is known of the values ---
    words() {
        const i = el('input'), f = this.filter;
        i.type = 'text'; i.placeholder = 'Contains'; i.setAttribute('aria-label', `${this.column.label} contains`); i.value = (f && f.text) || '';
        i.onchange = () => this.apply(i.value ? { text: i.value } : null);
        const row = el('div', 'row'); row.append(i);
        this.body.append(row);
    }
}
