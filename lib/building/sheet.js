// sheet.js: a sheet of paper that drawings are put on, and how it leaves: canvas, SVG, PDF and DXF.
//
// A sheet is a list of shapes in millimetres of paper, y down, each on a layer:
//   { t: 'path', rings, close, fill, stroke, width, dash, layer, opacity }
//   { t: 'text', x, y, text, size, anchor, angle, weight, fill, halo, layer }
// A View puts metres of a building on it at a scale.

import { boxOf, chords, dot, left, turned } from './plane.js';

export const PAPERS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], letter: [279.4, 215.9], tabloid: [431.8, 279.4] };
export const SCALES = [20, 25, 50, 75, 100, 150, 200, 250, 500];
/** Lines in millimetres: what is cut, what is seen, and what only helps to read. */
export const PEN = { cut: 0.5, edge: 0.35, seen: 0.25, thin: 0.18, fine: 0.13, hair: 0.09 };
/** The smallest type on a sheet, in millimetres: its capitals are 2.5 mm high. */
export const TYPE = 3.5;
export const INK = '#1b1d20', GREY = '#6b7075', PALE = '#a9adb1', PAPER = '#ffffff';
const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
/** About how wide a text is, in the unit of its size. */
export const textWidth = (text, size) => [...String(text)].reduce((n, c) => n + (/[il.,:;'|! ]/.test(c) ? 0.28 : /[mwMW]/.test(c) ? 0.85 : /[A-Z]/.test(c) ? 0.66 : 0.54), 0) * size;

export class Sheet {
    constructor({ paper = 'A3', upright = false, title = '', name = '' } = {}) {
        const size = Array.isArray(paper) ? paper : PAPERS[paper];
        if (!size) throw new RangeError(`building: '${paper}' is not a paper: ${Object.keys(PAPERS).join(', ')}`);
        [this.width, this.height] = upright ? [Math.min(...size), Math.max(...size)] : size;
        Object.assign(this, { title, name, shapes: [], scale: 100 });
    }
    path(points, { close = false, fill = '', stroke = INK, width = PEN.thin, dash = null, layer = 'SEEN', opacity = 1 } = {}) { return this.rings([points], { close, fill, stroke, width, dash, layer, opacity }); }
    rings(rings, { close = true, fill = '', stroke = INK, width = PEN.thin, dash = null, layer = 'SEEN', opacity = 1 } = {}) {
        const some = rings.filter((r) => r.length > 1);
        if (some.length) this.shapes.push({ t: 'path', rings: some, close, fill, stroke, width, dash, layer, opacity });
        return this;
    }
    line(a, b, options) { return this.path([a, b], options); }
    circle([x, y], r, options = {}) { return this.path(Array.from({ length: 48 }, (_, i) => [x + r * Math.cos(i * Math.PI / 24), y + r * Math.sin(i * Math.PI / 24)]), { close: true, ...options }); }
    text(text, [x, y], { size = TYPE, anchor = 'start', angle = 0, weight = 400, fill = INK, halo = false, layer = 'TEXT' } = {}) {
        this.shapes.push({ t: 'text', x, y, text: String(text), size, anchor, angle, weight, fill, halo, layer });
        return this;
    }
    /** Lines within rings (a hole is a ring too), in paper millimetres; the same everywhere, so that neighbours go on into each other. */
    hatch(rings, kind, { along = [1, 0], stroke = GREY, layer = 'HATCH' } = {}) {
        const pen = { close: false, stroke, width: PEN.hair, layer };
        const strokes = (angle, gap) => {
            const [c, s] = turned(angle), d = [c, s], n = left(d), over = rings[0].map((p) => dot(p, n)), out = [];
            for (let k = Math.ceil(Math.min(...over) / gap); k * gap < Math.max(...over); k++) { const p = [n[0] * k * gap, n[1] * k * gap]; for (const [a, b] of chords(rings, p, d)) out.push([[p[0] + d[0] * a, p[1] + d[1] * a], [p[0] + d[0] * b, p[1] + d[1] * b]]); }
            return out;
        };
        if (kind === 'brick') this.rings(strokes(-45, 0.9), pen);
        else if (kind === 'timber') this.rings(strokes(45, 0.7), pen);
        else if (kind === 'concrete') { this.rings(strokes(-45, 1.8), pen); this.dots(rings, 1.5, pen); } else if (kind === 'dots') this.dots(rings, 1.1, pen);
        else if (kind === 'grid') this.rings([...strokes(0, 3), ...strokes(90, 3)], { ...pen, stroke: '#d9dcde' });
        else if (kind === 'insulation') this.zigzag(rings[0], along, pen);
        return this;
    }
    dots(rings, gap, pen) {
        const { lo, hi } = boxOf(rings[0]), out = [];
        for (let j = Math.ceil(lo[1] / gap); j * gap < hi[1]; j++) for (const [a, b] of chords(rings, [0, j * gap], [1, 0])) for (let i = Math.ceil(a / gap); i * gap < b - 0.2; i++) {
            const x = i * gap + ((i * 7 + j * 13) % 5) * 0.1 - 0.2;
            if (x > a && x < b - 0.2) out.push([[x, j * gap], [x + 0.2, j * gap]]);
        }
        this.rings(out, { ...pen, width: 0.16 });
    }
    // From face to face of a strip that runs along d.
    zigzag(ring, d, pen) {
        const n = left(d), over = ring.map((p) => dot(p, n)), lo = Math.min(...over), hi = Math.max(...over), wide = hi - lo;
        if (wide < 0.3) return;
        const ends = [lo + wide * 0.02, hi - wide * 0.02].map((v) => chords([ring], [n[0] * v, n[1] * v], d)[0]);
        if (!ends[0] || !ends[1]) return;
        const from = Math.max(ends[0][0], ends[1][0]), to = Math.min(ends[0][1], ends[1][1]), step = wide * 0.42, points = [];
        for (let i = 0, s = from; s <= to; s += step, i++) { const v = i % 2 ? hi : lo; points.push([d[0] * s + n[0] * v, d[1] * s + n[1] * v]); }
        this.path(points, pen);
    }

    // ---- What every sheet has ----

    /** The frame and its title: `facts` are pairs of a word and what it says. */
    frame(facts = []) {
        const { width: w, height: h } = this, m = 8, bw = 62, x = w - m - bw, rows = facts.length, top = h - m - 18 - rows * 6;
        this.path([[m, m], [w - m, m], [w - m, h - m], [m, h - m]], { close: true, width: PEN.edge, layer: 'FRAME' });
        this.path([[x, top], [w - m, top], [w - m, h - m], [x, h - m]], { close: true, fill: PAPER, width: PEN.edge, layer: 'FRAME' });
        this.text(this.title, [x + 3, top + 7], { size: 4.2, weight: 600, layer: 'FRAME' });
        this.text(this.name, [x + 3, top + 13], { size: TYPE, fill: GREY, layer: 'FRAME' });
        facts.forEach(([a, b], i) => {
            const y = top + 17 + i * 6;
            this.line([x, y], [w - m, y], { width: PEN.fine, stroke: PALE, layer: 'FRAME' });
            this.text(a, [x + 3, y + 4.2], { fill: GREY, layer: 'FRAME' });
            this.text(b, [w - m - 3, y + 4.2], { anchor: 'end', layer: 'FRAME' });
        });
        this.block = { x, y: top };
        return this;
    }
    /** An arrow to the north; `bearing` is the compass bearing of what is up on the sheet. */
    north([x, y], bearing, r = 8) {
        const to = (a, k) => { const t = (a - bearing) * Math.PI / 180; return [x + Math.sin(t) * r * k, y - Math.cos(t) * r * k]; };
        this.circle([x, y], r, { width: PEN.thin, layer: 'FRAME' });
        this.path([to(0, 1), to(155, 0.92), to(180, 0.55)], { close: true, fill: INK, width: PEN.thin, layer: 'FRAME' });
        this.path([to(0, 1), to(205, 0.92), to(180, 0.55)], { close: true, fill: PAPER, width: PEN.thin, layer: 'FRAME' });
        const [a, b] = to(0, 1.32);
        this.text('N', [a, b + 1.3], { size: 3.6, anchor: 'middle', weight: 600, layer: 'FRAME' });
        return this;
    }
    /** A bar of metres. */
    scaleBar([x, y], scale = this.scale) {
        const mm = 1000 / scale, step = [0.5, 1, 2, 5, 10].find((s) => s * mm >= 9) || 20;
        for (let i = 0; i < 5; i++) this.path([[x + i * step * mm, y], [x + (i + 1) * step * mm, y], [x + (i + 1) * step * mm, y + 1.6], [x + i * step * mm, y + 1.6]], { close: true, fill: i % 2 ? PAPER : INK, width: PEN.fine, layer: 'FRAME' });
        for (const i of [0, 1, 5]) this.text(`${i * step}${i === 5 ? ' m' : ''}`, [x + i * step * mm, y + 5.2], { anchor: 'middle', layer: 'FRAME' });
        return this;
    }
    /** A table: `rows` of texts under `head`, at x `columns` from its left; numbers stand to the right of theirs when `right` has their place. */
    table([x, y], head, rows, columns, { size = TYPE, right = [], step = 6 } = {}) {
        const put = (cells, line, weight) => cells.forEach((c, i) => this.text(c, [x + columns[i], y + line * step], { size, weight, anchor: right.includes(i) ? 'end' : 'start' }));
        put(head, 0, 600);
        this.line([x, y + 1.4], [x + Math.max(...columns) + (right.includes(columns.length - 1) ? 0 : 24), y + 1.4], { width: PEN.thin });
        rows.forEach((r, i) => put(r, i + 1.15, 400));
        return this;
    }

    // ---- Out ----

    /** Draws it on a 2D context, `k` pixels to a millimetre. */
    paint(c, k = 4) {
        c.save();
        c.lineJoin = 'miter';
        c.lineCap = 'butt';
        for (const s of this.shapes) {
            c.globalAlpha = s.opacity === undefined ? 1 : s.opacity;
            if (s.t === 'text') {
                c.save();
                c.translate(s.x * k, s.y * k);
                if (s.angle) c.rotate(-s.angle * Math.PI / 180);
                c.font = `${s.weight} ${(s.size * k).toFixed(2)}px ${FONT}`;
                c.textAlign = { start: 'left', middle: 'center', end: 'right' }[s.anchor];
                c.textBaseline = 'alphabetic';
                if (s.halo) { c.strokeStyle = PAPER; c.lineWidth = s.size * 0.35 * k; c.lineJoin = 'round'; c.strokeText(s.text, 0, 0); }
                c.fillStyle = s.fill;
                c.fillText(s.text, 0, 0);
                c.restore();
                continue;
            }
            c.beginPath();
            for (const r of s.rings) { r.forEach((p, i) => (i ? c.lineTo(p[0] * k, p[1] * k) : c.moveTo(p[0] * k, p[1] * k))); if (s.close) c.closePath(); }
            if (s.fill) { c.fillStyle = s.fill; c.fill('evenodd'); }
            if (s.stroke) { c.strokeStyle = s.stroke; c.lineWidth = s.width * k; c.setLineDash((s.dash || []).map((v) => v * k)); c.stroke(); }
        }
        c.restore();
    }
    /** A canvas with the sheet on it at `dpi`. */
    canvas({ dpi = 150, canvas = document.createElement('canvas') } = {}) {
        const k = dpi / 25.4;
        canvas.width = Math.round(this.width * k);
        canvas.height = Math.round(this.height * k);
        const c = canvas.getContext('2d');
        c.fillStyle = PAPER;
        c.fillRect(0, 0, canvas.width, canvas.height);
        this.paint(c, k);
        return canvas;
    }
    /** An SVG in millimetres, its layers as groups in the order things lie over each other. */
    svg() {
        const n = (v) => String(+v.toFixed(3)), out = [];
        let layer = '';
        for (const s of this.shapes) {
            if (s.layer !== layer) { out.push(`${layer ? '</g>' : ''}<g class="${s.layer}">`); layer = s.layer; }
            if (s.t === 'text') {
                const turn = s.angle ? ` transform="rotate(${n(-s.angle)} ${n(s.x)} ${n(s.y)})"` : '', halo = s.halo ? ` stroke="${PAPER}" stroke-width="${n(s.size * 0.35)}" stroke-linejoin="round" paint-order="stroke"` : '';
                out.push(`<text x="${n(s.x)}" y="${n(s.y)}" font-size="${n(s.size)}"${s.weight === 400 ? '' : ` font-weight="${s.weight}"`} text-anchor="${s.anchor}" fill="${s.fill}"${halo}${turn}>${escaped(s.text)}</text>`);
                continue;
            }
            const d = s.rings.map((r) => `M${r.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}${s.close ? 'Z' : ''}`).join('');
            out.push(`<path d="${d}" fill="${s.fill || 'none'}"${s.fill && s.rings.length > 1 ? ' fill-rule="evenodd"' : ''}${s.stroke ? ` stroke="${s.stroke}" stroke-width="${n(s.width)}"` : ''}${s.dash ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''}${s.opacity < 1 ? ` opacity="${s.opacity}"` : ''}/>`);
        }
        if (layer) out.push('</g>');
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(this.width)}mm" height="${n(this.height)}mm" viewBox="0 0 ${n(this.width)} ${n(this.height)}" role="img" font-family="${FONT.replace(/"/g, '&quot;')}"><title>${escaped([this.title, this.name].filter(Boolean).join(', '))}</title><rect width="${n(this.width)}" height="${n(this.height)}" fill="${PAPER}"/>${out.join('')}</svg>`;
    }
    /** A DXF (release 12, which every program reads) in millimetres of the building itself, a layer for each kind of line. */
    dxf() {
        const k = this.scale, layers = [...new Set(this.shapes.map((s) => s.layer))], out = [], put = (...pairs) => { for (let i = 0; i < pairs.length; i += 2) out.push(String(pairs[i]), typeof pairs[i + 1] === 'number' && !Number.isInteger(pairs[i + 1]) ? pairs[i + 1].toFixed(4) : String(pairs[i + 1])); };
        const X = (x) => Number((x * k).toFixed(3)), Y = (y) => Number(((this.height - y) * k).toFixed(3)), plain = (s) => [...s].map((c) => (c.codePointAt(0) < 128 ? c : `\\U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');
        put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, 0, 20, 0, 9, '$EXTMAX', 10, X(this.width), 20, Y(0), 9, '$LTSCALE', 40, 1, 0, 'ENDSEC');
        put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 2, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid', 72, 65, 73, 0, 40, 0, 0, 'LTYPE', 2, 'DASHED', 70, 0, 3, 'Dashed', 72, 65, 73, 2, 40, 2 * k, 49, 1.2 * k, 49, -0.8 * k, 0, 'ENDTAB');
        put(0, 'TABLE', 2, 'LAYER', 70, layers.length);
        for (const l of layers) put(0, 'LAYER', 2, l, 70, 0, 62, COLOURS[l] || 7, 6, 'CONTINUOUS');
        put(0, 'ENDTAB', 0, 'TABLE', 2, 'STYLE', 70, 1, 0, 'STYLE', 2, 'STANDARD', 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, 'arial.ttf', 4, '', 0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
        for (const s of this.shapes) {
            if (s.t === 'text') {
                put(0, 'TEXT', 8, s.layer, 10, X(s.x), 20, Y(s.y), 30, 0, 40, s.size * 0.72 * k, 1, plain(s.text), 50, s.angle || 0, 7, 'STANDARD');
                const j = { start: 0, middle: 1, end: 2 }[s.anchor];
                if (j) put(72, j, 11, X(s.x), 21, Y(s.y), 31, 0);
                continue;
            }
            // What only covers what is under it has no line here.
            if (!s.stroke || s.stroke === PAPER) continue;
            for (const r of s.rings) {
                const line = s.dash ? [6, 'DASHED'] : [];
                if (r.length === 2) { put(0, 'LINE', 8, s.layer, ...line, 10, X(r[0][0]), 20, Y(r[0][1]), 30, 0, 11, X(r[1][0]), 21, Y(r[1][1]), 31, 0); continue; }
                put(0, 'POLYLINE', 8, s.layer, ...line, 66, 1, 10, 0, 20, 0, 30, 0, 70, s.close ? 1 : 0);
                for (const p of r) put(0, 'VERTEX', 8, s.layer, 10, X(p[0]), 20, Y(p[1]), 30, 0);
                put(0, 'SEQEND', 8, s.layer);
            }
        }
        put(0, 'ENDSEC', 0, 'EOF');
        return `${out.join('\r\n')}\r\n`;
    }
}
const COLOURS = { WALLS: 7, HATCH: 8, DOORS: 3, WINDOWS: 5, FURNITURE: 9, STAIRS: 30, DIMENSIONS: 1, TEXT: 7, SEEN: 8, ROOF: 32, FRAME: 7 };
const escaped = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sheets as one PDF, a page each, in vectors: its bytes, or with `path` the file. */
export function toPDF(sheets, { path, title = sheets[0].title, ...rest } = {}) {
    const all = document.createElement('div'), { width, height } = sheets[0];
    all.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}mm;background:#fff;`;
    sheets.forEach((s, i) => {
        const page = document.createElement('div');
        page.style.cssText = `width:${s.width}mm;height:${s.height - 0.2}mm;overflow:hidden;${i ? 'break-before:page;' : ''}`;
        page.innerHTML = s.svg();
        page.firstElementChild.style.display = 'block';
        page.firstElementChild.setAttribute('aria-label', [s.title, s.name].filter(Boolean).join(', '));
        all.append(page);
    });
    document.body.append(all);
    try {
        return bro.pdf.print(all, { size: { width: `${width}mm`, height: `${height}mm` }, margins: 0, title, ...(path ? { path } : {}), ...rest });
    } finally {
        all.remove();
    }
}

/** Metres of a building on a sheet: `at` is where its [0, 0] lies on the paper, y going up. */
export class View {
    constructor(sheet, at, scale = sheet.scale) { Object.assign(this, { sheet, origin: at, scale, k: 1000 / scale }); }
    at([x, y]) { return [this.origin[0] + x * this.k, this.origin[1] - y * this.k]; }
    path(points, options) { this.sheet.path(points.map((p) => this.at(p)), options); return this; }
    line(a, b, options) { return this.path([a, b], options); }
    ring(points, options) { return this.path(points, { close: true, ...options }); }
    rings(rings, options) { this.sheet.rings(rings.map((r) => r.map((p) => this.at(p))), options); return this; }
    text(text, p, options) { this.sheet.text(text, this.at(p), options); return this; }
    hatch(rings, kind, { along = [1, 0], ...rest } = {}) { this.sheet.hatch(rings.map((r) => r.map((p) => this.at(p))), kind, { along: [along[0], -along[1]], ...rest }); return this; }

    /**
     * A chain of dimensions through places on a line from a along d (of length one), `off` millimetres of paper
     * to its right, with what is measured in millimetres. `from` is how far the thin lines start from a.
     */
    chain(a, d, stops, off, { from = off - 5, size = TYPE } = {}) {
        const list = stops.slice().sort((p, q) => p - q).filter((s, i, l) => i === 0 || s - l[i - 1] > 0.004);
        if (list.length < 2) return this;
        const o = this.at(a), u = [d[0], -d[1]], n = [-u[1], u[0]], spot = (s, k) => [o[0] + u[0] * s * this.k + n[0] * k, o[1] + u[1] * s * this.k + n[1] * k], pen = { layer: 'DIMENSIONS', stroke: '#3f4449' };
        this.sheet.line(spot(list[0], off), spot(list[list.length - 1], off), { ...pen, width: PEN.fine });
        // Read from below or from the right.
        let angle = Math.atan2(-u[1], u[0]) * 180 / Math.PI;
        const turned_ = angle > 90.01 || angle <= -89.99;
        if (turned_) angle += angle > 0 ? -180 : 180;
        let high = false;
        list.forEach((s, i) => {
            const [x, y] = spot(s, off), t = [u[0] - n[0], u[1] - n[1]];
            this.sheet.line(spot(s, from), spot(s, off + 1), { ...pen, width: PEN.hair });
            this.sheet.line([x - t[0] * 0.85, y - t[1] * 0.85], [x + t[0] * 0.85, y + t[1] * 0.85], { ...pen, width: PEN.edge });
            if (!i) return;
            const wide = (s - list[i - 1]) * this.k, text = String(Math.round((s - list[i - 1]) * 1000)), tight = textWidth(text, size) > wide - 0.6;
            // What has no room stands over the line, by turns higher.
            const lift = tight && !high ? 0.9 + size : 0.9, side = turned_ ? 1 : -1;
            high = tight && !high;
            this.sheet.text(text, spot((s + list[i - 1]) / 2, off + side * lift), { size, anchor: 'middle', angle, layer: 'DIMENSIONS', fill: '#3f4449' });
        });
        return this;
    }
}
