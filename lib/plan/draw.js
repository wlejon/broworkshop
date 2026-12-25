// lib/plan/draw.js: a sheet to draw a plan on, in CSS px, and out of it an element, SVG, PNG or
// PDF. It is made of lib/figure's plain items, so its text is measured and its lines stay lines.

import { Path, paint, toSVG } from '/lib/figure/list.js';
import { clip, textWidth, wrap } from '/lib/figure/text.js';
import { toCanvas, toPDF, toPNG } from '/lib/figure/output.js';

export { clip, textWidth, wrap };

export const INK = '#16181d', MUTED = '#565b66', GRID = '#e4e6ea', LINE = '#8a8f9a', SHADE = '#f3f4f6', RED = '#c0392b', PAPER = '#ffffff';
/** Fills that black text can be read on, and the strong tone of each for edges. */
export const TONES = [['#b9d3ee', '#2f6fae'], ['#f7cfa3', '#b8651b'], ['#bfe0c0', '#3b8145'], ['#e3c6e6', '#8a4a92'], ['#f3e3a0', '#94791a'], ['#b8e0dd', '#2a7d78'], ['#f2c1c1', '#b04747'], ['#d3cfee', '#5d53a8'], ['#dccab8', '#7d5b3a'], ['#d5d9df', '#5c6572']];
export const toneOf = (i) => TONES[((i % TONES.length) + TONES.length) % TONES.length];

export class Picture {
    /** `spots` says where what one may point at was drawn, `axis` or `grid` how places turn into days or cells. */
    constructor(width, height, title = '') { this.width = width; this.height = height; this.title = title; this.items = []; this.spots = []; }
    rect(x, y, w, h, fill, { stroke, line = 1, r = 0, alpha, dash } = {}) { if (w > 0 && h > 0) this.items.push({ k: r || dash ? 'path' : 'rect', ...(r || dash ? { d: rounded(x, y, w, h, Math.min(r, w / 2, h / 2)) } : { x, y, w, h }), fill, stroke, width: line, alpha, dash }); return this; }
    line(points, stroke = LINE, width = 1, { dash, alpha } = {}) { this.items.push({ k: 'line', pts: Float64Array.from(points.flat()), stroke, width, dash, alpha }); return this; }
    poly(points, fill, stroke, width = 1) { this.items.push({ k: 'path', d: new Path().poly(points.flat()), fill, stroke, width }); return this; }
    dot(x, y, r, fill, stroke = null) { this.items.push({ k: 'path', d: new Path().circle(x, y, r), fill, stroke, width: 1.2 }); return this; }
    arrow(points, stroke = LINE, width = 1) {
        const [x, y] = points[points.length - 1], [u, v] = points[points.length - 2], l = Math.hypot(x - u, y - v) || 1, a = (x - u) / l, b = (y - v) / l, s = 3 + width * 1.6;
        this.line([...points.slice(0, -1), [x - a * s, y - b * s]], stroke, width);
        return this.poly([[x, y], [x - a * s * 1.5 - b * s * 0.7, y - b * s * 1.5 + a * s * 0.7], [x - a * s * 1.5 + b * s * 0.7, y - b * s * 1.5 - a * s * 0.7]], stroke);
    }
    /** `max` cuts what is wider; `anchor` is start, middle or end, `base` top, middle or bottom. */
    text(x, y, text, { size = 11, fill = INK, weight = 400, anchor = 'start', base = 'middle', max, halo, rotate } = {}) {
        const s = max === undefined ? String(text) : clip(String(text), max, size, weight);
        if (s) this.items.push({ k: 'text', x, y, text: s, size, weight, fill, anchor, base, halo, rotate });
        return this;
    }
    /** A title, and under it lines that fit the width; gives where what follows may begin. */
    head(title, lines = [], margin = 24) {
        this.text(margin, 28, title, { size: 18, weight: 600, max: this.width - 2 * margin });
        let y = 46;
        for (const l of lines) { const w = wrap(l, this.width - 2 * margin, 11.5); this.text(margin, y, w, { size: 11.5, fill: MUTED, base: 'top' }); y += w.split('\n').length * 14 + 2; }
        return y + 8;
    }
    svg() { return toSVG(this.items, this.width, this.height, { background: PAPER, title: this.title }); }
    canvas(scale = 1) { return toCanvas(this, scale, PAPER); }
    png({ dpi = 192 } = {}) { return toPNG(this, { dpi, background: PAPER }); }
    pdf({ path } = {}) { return toPDF(this, { title: this.title || 'Plan', background: PAPER, path }); }
    paint(context, scale = 1) { paint(context, this.items, scale); }
    /** An element with the picture in it, as wide as its host at most. */
    get element() { const e = document.createElement('div'); e.className = 'plan-picture'; e.style.maxWidth = `${this.width}px`; e.innerHTML = this.svg().replace(/<svg ([^>]*?)width="[^"]*" height="[^"]*"/, '<svg $1width="100%"'); return e; }
    save(path) {
        const kind = path.split('.').pop().toLowerCase(), fs = require('fs');
        if (kind === 'pdf') this.pdf({ path });
        else if (kind === 'png') fs.writeFileSync(path, this.png());
        else if (kind === 'svg') fs.writeFileSync(path, this.svg());
        else throw new Error(`plan: save as .svg, .png or .pdf, not .${kind}`);
        return path;
    }
}

function rounded(x, y, w, h, r) {
    const p = new Path();
    if (!r) return p.poly([x, y, x + w, y, x + w, y + h, x, y + h]);
    const k = r * 0.4477, X = x + w, Y = y + h;
    return p.M(x + r, y).L(X - r, y).C(X - k, y, X, y + k, X, y + r).L(X, Y - r).C(X, Y - k, X - k, Y, X - r, Y).L(x + r, Y).C(x + k, Y, x, Y - k, x, Y - r).L(x, y + r).C(x, y + k, x + k, y, x + r, y).Z();
}

/**
 * A table with coloured cells: a roster, a timetable. `columns` [{ text, shade, under }], `rows`
 * [{ text, cells: [{ text, fill, ink, weight, edge } or null], after: [text] }], `groups` [{ text, count }] over the columns.
 */
export function gridPicture({ title, lines = [], columns, rows, groups = null, after = [], side = 150, cell = 34, high = 24, afterWidth = 46, legend = [] }) {
    const m = 24, w = m * 2 + side + columns.length * cell + after.length * afterWidth, p = new Picture(Math.max(w, 420), 100, title);
    let y = p.head(title, lines, m);
    const x0 = m + side, end = x0 + columns.length * cell;
    if (groups) { let x = x0; for (const g of groups) { p.text(x + 4, y + 8, g.text, { size: 11, weight: 600, max: g.count * cell - 6 }); p.line([[x, y], [x, y + 18]], GRID); x += g.count * cell; } y += 18; }
    const two = columns.some((c) => c.under), top = y;
    columns.forEach((c, i) => { p.text(x0 + (i + 0.5) * cell, y + 9, c.text, { size: 10.5, weight: 600, anchor: 'middle', max: cell - 2 }); if (c.under) p.text(x0 + (i + 0.5) * cell, y + 22, c.under, { size: 9.5, fill: MUTED, anchor: 'middle', max: cell - 2 }); });
    after.forEach((a, i) => p.text(end + (i + 1) * afterWidth - 4, y + 9, a, { size: 10, fill: MUTED, anchor: 'end', max: afterWidth - 4 }));
    y += two ? 32 : 20;
    const first = y;
    columns.forEach((c, i) => { if (c.shade) p.rect(x0 + i * cell, top - 2, cell, first - top + 2 + rows.length * high, SHADE); });
    // Shades were drawn after the heads of their columns: they go under them.
    const shades = p.items.splice(p.items.length - columns.filter((c) => c.shade).length);
    p.items.unshift(...shades);
    p.grid = { x: x0, y: first, cell, high, columns: columns.length, rows: rows.length };
    for (const [n, r] of rows.entries()) {
        p.line([[m, y], [end + after.length * afterWidth, y]], GRID);
        p.text(m, y + high / 2, r.text, { size: 11, weight: r.weight || 400, max: side - 8 });
        r.cells.forEach((c, i) => {
            if (!c) return;
            const x = x0 + i * cell;
            p.spots.push({ row: n, column: i, x, y, w: cell, h: high });
            if (c.fill) p.rect(x + 1, y + 1, cell - 2, high - 2, c.fill, { r: 2, stroke: c.edge, line: 1.4 });
            if (c.text !== undefined && c.text !== '') {
                const l = String(c.text).split('\n'), size = high > 30 ? 9.5 : 10;
                l.forEach((t, k) => p.text(x + cell / 2, y + high / 2 + (k - (l.length - 1) / 2) * (size + 1.5), t, { size, weight: c.weight || (k ? 400 : 500), fill: c.ink || INK, anchor: 'middle', max: cell - 5 }));
            }
        });
        (r.after || []).forEach((a, i) => p.text(end + (i + 1) * afterWidth - 4, y + high / 2, a, { size: 10.5, anchor: 'end', max: afterWidth - 4 }));
        y += high;
    }
    p.line([[m, y], [end + after.length * afterWidth, y]], LINE);
    y += 16;
    let x = m;
    for (const l of legend) {
        const wide = 18 + textWidth(l.text, 10.5) + 16;
        if (x + wide > p.width - m && x > m) { x = m; y += 18; }
        p.rect(x, y - 6, 12, 12, l.fill, { stroke: l.edge || LINE, r: 2 }); p.text(x + 17, y, l.text, { size: 10.5 });
        x += wide;
    }
    p.height = y + (legend.length ? 20 : 8);
    return p;
}
