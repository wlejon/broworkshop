// lib/figure — figures from data in one call: drawn, interactive, printed,
// described in words and checked for faults. README.md has every mark.
//
//   import { figure, line, dot } from '/lib/figure/index.js';
//   const fig = figure(rows, { x: 'day', y: 'price', color: 'city', title: 'Prices' });
//   document.body.append(fig.element);
//   fig.describe().text; fig.check().text;
//   fig.save('prices.pdf'); fig.save('prices.png', { dpi: 300 });
//   transition(fig, other, { key: 'city' }).png(0.5);

import * as plain from "./marks.js";
import * as stats from "./stats.js";
import * as shapes from "./shapes.js";
import * as flow from "./flow.js";
import * as polarMarks from "./polar.js";
import * as geoMarks from "./geo.js";
import * as threeMarks from "./three.js";
import { compose, prepare, register } from "./plot.js";
import { describe } from "./describe.js";
import { check } from "./check.js";
import { toCanvas, toPDF, toPNG, toSVG } from "./output.js";
import { View } from "./view.js";
import { isData } from "./data.js";
import { valueByRow } from "./rows.js";
import { transition } from "./tween.js";

export { transition };
export const { dot, line, area, ribbon, bar, rect, cell, rule, tick, segment, arrow, errorbar, text } = plain;
export const { histogram, density, ecdf, qq, box, violin, ridgeline, regression, heatmap, hexbin, contour, strip } = stats;
export const { candlestick, stream, quiver, waffle, pie, calendar } = shapes;
export const { sankey, chord, network, tree, treemap } = flow;
export const { radar, polar, ternary, parallel } = polarMarks;
export const { geo, geodot } = geoMarks;
export const { surface, scatter3 } = threeMarks;
export * as transform from "./transforms.js";

export const marks = {
    dot, line, area, ribbon, bar, rect, cell, rule, tick, segment, arrow, errorbar, text, histogram, density, ecdf, qq, box, violin, ridgeline, regression, heatmap, hexbin, contour, strip,
    candlestick, stream, quiver, waffle, pie, calendar, sankey, chord, network, tree, treemap, radar, polar, ternary, parallel, geo, geodot, surface, scatter3,
};
register(marks);

/** A figure of `data` (rows, columns as `{ a: [...], b: [...] }`, a lib/frame table, a bro.table, a bro.geo layer, a list of numbers) as `spec` says. */
export function figure(data, spec) {
    // `figure({ marks: [...] })` has no data of its own: its marks do.
    if (spec === undefined && data && !isData(data) && (data.marks || data.panels)) return new Figure([], data);
    return new Figure(data, spec || {});
}

export class Figure {
    constructor(data, spec) { this._data = data; this.spec = spec; this.heard = {}; this.links = []; this.chosen = null; this.prepared = prepare(data, spec); }

    compose(w, h, view) { return compose(this.prepared, { x: 0, y: 0, w, h }, view ? { view } : {}); }
    /** The figure as every output has it: whole, at its own size. */
    get drawn() { return this._drawn || (this._drawn = this.compose(this.prepared.size.width, this.prepared.size.height)); }

    /** The interactive element, made when first asked for. */
    get element() { return this.mount().element; }
    /** The same, with options: `fit` takes the width of what it is put in. Given a host, it is appended to it. */
    mount(host, options) { if (!this.view) this.view = new View(this, options); if (host) host.append(this.view.element); return this.view; }

    /**
     * Changes the spec, or with `{ data }` the data, and draws again; the zoom
     * stays. `over` is how many ms the marks take to get there, `key` the column
     * that says which rows are the same; `fig.moving` resolves when they have.
     */
    set({ data, ...spec }, { over = 0, key, ease } = {}) {
        const next = { ...this.spec, ...spec };
        for (const k in next) if (next[k] === undefined) delete next[k];
        const d = data === undefined ? this._data : data, P = prepare(d, next);
        this._data = d; this.spec = next; this.prepared = P; this._drawn = null;
        if (this.view && over > 0) this.moving = this.view.play(transition(this.view.out, this.view.next(), { key, ease }), over);
        else if (this.view) this.view.draw();
        return this;
    }

    describe() { return describe(this.drawn); }
    check() { return check(this.drawn); }

    // Every output takes a `view`: what is zoomed to, `{ x, y }`, or the camera of 3D, `{ turn, tilt, near }`.
    _seen(view) { return view ? this.compose(this.prepared.size.width, this.prepared.size.height, view) : this.drawn; }
    svg({ view } = {}) { const P = this.prepared, o = this._seen(view); return toSVG(o.items, o.width, o.height, { background: P.theme.bg, title: this.spec.title, desc: this.spec.alt || this.describe().text }); }
    /** PNG bytes; `dpi` 192 unless given, `transparent` leaves the ground out. */
    png({ dpi, transparent, view } = {}) { return toPNG(this._seen(view), { dpi, background: transparent ? null : this.prepared.theme.bg }); }
    pdf({ dpi, path, view } = {}) { return toPDF(this._seen(view), { dpi, path, title: this.spec.title, background: this.prepared.theme.bg }); }
    canvas(scale = 1, { view } = {}) { return toCanvas(this._seen(view), scale, this.prepared.theme.bg); }
    /** Writes the file the path's ending says: .png, .svg or .pdf. */
    save(path, options = {}) {
        const kind = path.split('.').pop().toLowerCase(), fs = require('fs');
        if (kind === 'png') fs.writeFileSync(path, this.png(options)); else if (kind === 'svg') fs.writeFileSync(path, this.svg(options)); else if (kind === 'pdf') fs.writeFileSync(path, this.pdf(options)); else throw new Error(`figure: save as .png, .svg or .pdf, not .${kind}`);
        return path;
    }

    // --- events and links ---
    /**
     * 'hover' and 'click' (`{ row, rows, values, type, x, y }` or null; `rows` are all behind the mark, `row` the
     * one or -1), 'brush' (`{ rows, x, y }` or null), 'view' (`{ x, y }`, in 3D `{ turn, tilt, near }`, or null).
     * Gives a function that stops it.
     */
    on(name, f) { (this.heard[name] || (this.heard[name] = new Set())).add(f); return () => this.heard[name].delete(f); }
    emit(name, e) { for (const f of this.heard[name] || []) f(e); }
    /** Chooses rows (a Set or a list of their places in the data), or none for null. */
    choose(rows, range = {}, quiet = false) {
        const had = this.chosen;
        this.chosen = rows == null ? null : rows instanceof Set ? rows : new Set(rows);
        if (this.view) this.view.mark();
        if (!quiet && (had || this.chosen)) this.emit('brush', this.chosen && { rows: this.chosen, ...range });
    }
    zoomTo(view) { this.mount().go(view); return this; }
}

/**
 * Links figures of the same rows: what is pointed at or brushed in one shows
 * in all. `key` is a column that says which rows of different data are the
 * same; `view: true` (or 'x', 'y') zooms them together. Gives a function that parts them.
 */
export function link(figures, { key, view = false } = {}) {
    const off = [], known = new Map(), plain = (v) => (v instanceof Date ? +v : v);
    // Read again when a figure is given other data.
    const keyed = (f) => {
        const t = f.prepared.table;
        if (!known.has(f) || known.get(f).t !== t) {
            const get = valueByRow(t, key), back = new Map();
            for (let i = 0; i < t.n; i++) { const r = t.at(i), v = plain(get(r)); if (!back.has(v)) back.set(v, []); back.get(v).push(r); }
            known.set(f, { t, get, back });
        }
        return known.get(f);
    };
    const over = (rows, a, b) => { if (!key) return rows; const out = new Set(), { get } = keyed(a), { back } = keyed(b); for (const r of rows) for (const q of back.get(plain(get(r))) || []) out.add(q); return out; };
    for (const a of figures) for (const b of figures) if (a !== b) {
        off.push(a.on('hover', (e) => { if (b.view) b.view.point(e && e.rows.length ? over(new Set(e.rows), a, b) : null); }));
        off.push(a.on('brush', (e) => b.choose(e && over(e.rows, a, b), {}, true)));
        if (view) off.push(a.on('view', (v) => { if (b.view) b.view.go(v && (view === true ? v : { [view]: v[view] }), true); }));
    }
    return () => off.forEach((f) => f());
}
