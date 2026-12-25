// apps/sheet/charts.js — a sheet's charts drawn by lib/figure, over the cells
// they stand on, moving with them as the sheet is scrolled. One is dragged to
// another place, made larger at its corner, and taken away with Delete.

import { area, bar, dot, figure, line, pie } from '/lib/figure/index.js';
import { cellName, readRange } from './refs.js';

const LEAST = [160, 110];

/** One of bro.sheet's charts as a figure of its own size; null when it has nothing to show. */
export function chartFigure(c, size = { width: Math.round(c.width), height: Math.round(c.height), text: 12 }) {
    const rows = [], many = c.series.length > 1, scatter = c.type === 'scatter';
    c.series.forEach((s, k) => s.data.forEach((v, i) => {
        if (v === null) return;
        const label = s.labels && s.labels[i] !== undefined && s.labels[i] !== null ? s.labels[i] : i + 1;
        rows.push({ series: s.name || `Series ${k + 1}`, label: scatter ? Number(label) : label instanceof Date ? label : String(label), value: v });
    }));
    if (!rows.length) return null;
    const title = (a) => (typeof a === 'string' ? a : (a && a.title) || ''), names = [...new Set(rows.map((r) => r.series))];
    const x = { value: 'label', label: title(c.x) }, y = { value: 'value', label: title(c.y) || (many || names[0] === c.title ? '' : names[0]), ...(c.y && c.y.min !== undefined ? { domain: [c.y.min, c.y.max ?? null] } : {}) }, color = many ? { color: { value: 'series', label: '' } } : {};
    const layout = c.stacked === 'percent' ? 'normalize' : c.stacked ? 'stack' : 'dodge', spec = { title: c.title || '', theme: 'light', size, x, y, ...color };
    // Categories stand in the order of the sheet, not of the alphabet.
    if (!scatter && !rows.some((r) => r.label instanceof Date)) x.type = 'band';
    if (c.type === 'pie' || c.type === 'doughnut') return figure(rows.filter((r) => r.series === names[0]), { title: c.title || '', theme: 'light', size, marks: [pie({ value: 'value', color: 'label', hole: c.type === 'pie' ? 0 : 0.55 })] });
    if (c.type === 'bar') return figure(rows, { ...spec, x: y, y: { ...x, reverse: false }, marks: [bar({ layout })] });
    return figure(rows, { ...spec, marks: [scatter ? dot({}) : c.type === 'line' ? line({ points: true }) : c.type === 'area' ? area({ layout: c.stacked ? layout : 'overlay' }) : bar({ layout })] });
}

/** The charts of the sheet that is shown, in a layer over the grid. */
export class Charts {
    /** `attempt(fn)` runs a change and says what goes wrong. */
    constructor(grid, doc, attempt) {
        this.grid = grid; this.doc = doc; this.attempt = attempt; this.list = []; this.key = ''; this.chosen = -1;
        this.layer = document.createElement('div'); this.layer.className = 'charts';
        grid.view.root.append(this.layer);
        // Over a chart the wheel still scrolls the sheet.
        this.layer.addEventListener('wheel', (e) => { if (!e.ctrlKey && grid.view.scrollTo(grid.view.sx + e.deltaX, grid.view.sy + e.deltaY)) e.preventDefault(); }, { passive: false });
        grid.on('paint', () => this.place());
    }
    /** Draws them again where what they show has changed. */
    update() {
        const all = this.doc.sheet.charts, key = this.doc.index + JSON.stringify(all);
        if (key === this.key) return;
        // A chart that was moved is still the chosen one when it is drawn anew.
        const again = this.chosen;
        this.key = key; this.layer.textContent = ''; this.list = [];
        for (const c of all) {
            const box = document.createElement('div'); box.className = 'chart'; box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', `Chart ${c.title || c.type} at ${c.at}. Arrow keys move it, Delete takes it away`);
            box.style.width = `${c.width}px`; box.style.height = `${c.height}px`;
            let fig = null;
            try { fig = chartFigure(c); } catch (e) { box.textContent = `${c.title || 'Chart'}: ${e.message}`; }
            if (fig) box.append(fig.element); else if (!box.textContent) box.textContent = `${c.title || 'Chart'}: no values`;
            const corner = document.createElement('div'); corner.className = 'corner'; box.append(corner);
            this.layer.append(box);
            const item = { chart: c, box, corner, fig, at: readRange(String(c.at || 'A1').split(':')[0]) };
            this.listen(item, this.list.length); this.list.push(item);
        }
        this.place();
        if (again >= 0 && this.list[again]) this.list[again].box.focus(); else this.chosen = -1;
    }

    listen(item, i) {
        const { box, corner, chart: c } = item, { grid } = this, on = (name, fn) => box.addEventListener(name, fn, true);
        let drag = null;
        on('focus', () => { this.chosen = i; }); on('blur', () => { if (box.isConnected) this.chosen = -1; });
        // Taken before the figure has it, which would move its own axes; hovering still reaches it.
        on('pointerdown', (e) => {
            if (e.button !== 0 || !grid.leave()) return;
            e.preventDefault(); e.stopPropagation(); box.focus(); box.setPointerCapture(e.pointerId);
            drag = { x: e.clientX, y: e.clientY, size: e.target === corner, dx: 0, dy: 0 };
        });
        on('pointermove', (e) => {
            if (!drag) return;
            e.stopPropagation(); drag.dx = e.clientX - drag.x; drag.dy = e.clientY - drag.y;
            if (drag.size) { box.style.width = `${Math.max(LEAST[0], c.width + drag.dx)}px`; box.style.height = `${Math.max(LEAST[1], c.height + drag.dy)}px`; } else { item.off = [drag.dx, drag.dy]; this.place(); }
        });
        const end = (keep) => {
            const d = drag;
            if (!d) return;
            drag = null; item.off = null;
            if (keep && Math.abs(d.dx) + Math.abs(d.dy) > 2) { if (d.size) this.resize(i, c.width + d.dx, c.height + d.dy); else this.move(i, d.dx, d.dy); } else { box.style.width = `${c.width}px`; box.style.height = `${c.height}px`; this.place(); }
        };
        on('pointerup', (e) => { if (drag) e.stopPropagation(); end(true); }); on('pointercancel', () => end(false));
        on('keydown', (e) => {
            const k = e.key, step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[k], ctrl = e.ctrlKey || e.metaKey;
            if (step) { if (e.shiftKey) this.resize(i, c.width + step[0], c.height + step[1]); else this.move(i, ...step); } else if (k === 'Delete' || k === 'Backspace') this.remove(i); else if (k === 'Escape') { if (drag) end(false); else grid.focus(); } else if (ctrl && k.toLowerCase() === 'z') grid.undo(); else if (ctrl && k.toLowerCase() === 'y') grid.redo(); else return;
            e.preventDefault(); e.stopPropagation();
        });
    }
    /** Moves a chart by so many pixels: to the cell its corner then lies in. */
    move(i, dx, dy) {
        const { chart: c, at } = this.list[i], { view, X, Y, frozenCols, frozenRows } = this.grid;
        // What is frozen does not scroll, so a place there is another one than beside it.
        const spot = (axis, frozen, first, scroll, p) => { const px = Math.max(0, p - first), all = px < axis.offset(frozen) ? px : px + scroll, k = axis.at(all); return [k, Math.max(0, Math.round(all - axis.offset(k)))]; };
        const [col, x] = spot(X, frozenCols, view.gutter, view.sx, view.colX(at.c0) + (c.dx || 0) + dx), [row, y] = spot(Y, frozenRows, view.head, view.sy, view.rowY(at.r0) + (c.dy || 0) + dy);
        this.attempt(() => this.doc.change('Move a chart', (book, sheet) => sheet.moveChart(i, { at: cellName(row, col), dx: x, dy: y })));
    }
    resize(i, width, height) { this.attempt(() => this.doc.change('Size of a chart', (book, sheet) => sheet.moveChart(i, { width: Math.max(LEAST[0], Math.round(width)), height: Math.max(LEAST[1], Math.round(height)) }))); }
    remove(i) { this.chosen = -1; this.attempt(() => this.doc.change('Remove a chart', (book, sheet) => sheet.removeChart(i))); this.grid.focus(); }
    place() {
        const { view } = this.grid, st = this.layer.style;
        if (view.gutter === undefined) return;   // the grid is not laid out yet, and says so when it is
        st.left = view.gutter + 'px'; st.top = view.head + 'px'; st.width = Math.max(0, view.right - view.gutter) + 'px'; st.height = Math.max(0, view.bottom - view.head) + 'px';
        for (const { box, at, chart: c, off } of this.list) { if (!at) continue; box.style.transform = `translate(${view.colX(at.c0) - view.gutter + (c.dx || 0) + (off ? off[0] : 0)}px, ${view.rowY(at.r0) - view.head + (c.dy || 0) + (off ? off[1] : 0)}px)`; }
    }
}
