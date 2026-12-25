// lib/grid/mirror.js — the cells that are seen as elements nobody sees, for screen
// readers, and for programs that read a page by its roles and names. They are made
// when the grid has stood still for a moment, never while it scrolls.

let ids = 0;
const MOST = 1500;

export class Mirror {
    constructor(grid) {
        this.grid = grid; this.id = `gr${++ids}`; this.timer = 0;
        const el = this.el = document.createElement('div');
        el.className = 'gr-mirror'; el.id = this.id; el.setAttribute('role', 'grid');
        if (grid.options.label) el.setAttribute('aria-label', grid.options.label);
        grid.view.root.append(el);
        grid.view.area.setAttribute('aria-controls', this.id);
    }
    later() {
        const { grid } = this, { view, selection: s } = grid, now = [grid.stamp, view.sx, view.sy, view.width, view.height, s.row, s.col, grid.editor.on, JSON.stringify(s.ranges)].join();
        if (now === this.was || grid.options.mirror === false) return;
        this.was = now; this.stamp = grid.stamp;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => { if (!view.gone) this.make(); }, 140);
    }
    dispose() { clearTimeout(this.timer); }

    make() {
        const { grid, el } = this, { view, source, selection: s, editor } = grid;
        // Other rows or columns that are not drawn yet: the drawing that shows them calls again.
        if (!view.rows || this.stamp !== grid.stamp) return;
        const cols = [...view.cols[0], ...view.cols[1]], rows = [...view.rows[0], ...view.rows[1]].slice(0, Math.max(1, Math.floor(MOST / Math.max(1, cols.length))));
        const put = (parent, role, box, text, more) => {
            const d = document.createElement('div'); d.setAttribute('role', role);
            for (const k in more) if (more[k] !== null && more[k] !== undefined) d.setAttribute(k, more[k]);
            if (box) d.style.cssText = `left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px;`;
            if (text !== null) d.textContent = text;
            parent.append(d);
            return d;
        };
        el.textContent = '';
        el.setAttribute('aria-rowcount', String(source.rowCount + (view.head ? 1 : 0))); el.setAttribute('aria-colcount', String(grid.X.count)); el.setAttribute('aria-multiselectable', 'true'); el.setAttribute('aria-readonly', String(!grid.options.editable));
        const first = view.head ? 2 : 1;
        if (view.head) {
            const r = put(el, 'row', [0, 0, view.right, view.head], null, { 'aria-rowindex': 1 });
            for (const c of cols) { const q = grid.sorts.find((x) => x.key === grid.cols[c.i].key); put(r, 'columnheader', [c.at, 0, c.size, view.head], grid.cols[c.i].label, { 'aria-colindex': c.i + 1, 'aria-description': grid.options.headDetail ? grid.options.headDetail.say(grid.cols[c.i]) : null, 'aria-sort': q ? (q.desc ? 'descending' : 'ascending') : null }); }
        }
        let active = null;
        for (const row of rows) {
            const g = source.group(row.i), r = put(el, 'row', [0, row.at, view.right, row.size], null, { 'aria-rowindex': row.i + first, 'aria-expanded': g ? String(source.isOpen(g)) : null, 'aria-level': g ? g.level + 1 : null });
            // Elements in a row are placed from it.
            for (const c of cols) {
                const m = grid.mergeAt(row.i, c.i);
                if (m && (m.r0 !== row.i || m.c0 !== c.i)) continue;
                const text = grid.textOf(row.i, c.i);
                if (g && c.i && !text) continue;
                const d = put(r, 'gridcell', [c.at, 0, c.size, row.size], text, { 'aria-colindex': c.i + 1, 'aria-selected': String(s.has(row.i, c.i)) });
                if (row.i === s.row && c.i === s.col) { d.id = this.id + 'a'; active = d; }
            }
        }
        const { area } = view, name = `${grid.cellName(s.row, s.col)}${editor.on ? '' : `, ${grid.textOf(s.row, s.col) || 'empty'}`}`;
        if (active) area.setAttribute('aria-activedescendant', active.id); else area.removeAttribute('aria-activedescendant');
        area.setAttribute('aria-label', name);
    }
}
