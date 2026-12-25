// lib/sky/drawing.js: drawings as lists of shapes, sharp at any size, for a canvas or an SVG file; and labels that keep clear of each other.
//
// A drawing is { width, height, unit ('mm' or 'px'), background, title, shapes }. The shapes, in its units, y down:
//
//   { t: 'path', rings: [[[x, y], ...], ...], closed, fill, stroke, width, dash, opacity }     inside and outside in turn where rings overlap
//   { t: 'circle', x, y, r, fill, stroke, width, opacity }
//   { t: 'text', x, y, s, size, fill, anchor ('start', 'middle', 'end'), angle, bold, italic, halo, spacing, kind }   y is the middle of the capitals
//   { t: 'group', clip: { circle: [x, y, r] } or { rect: [x, y, w, h] }, shapes }
//   { t: 'paint', draw(context) }     what only a canvas can do, for pictures that are never an SVG
//
// A fill is a colour or { from: [x, y], to: [x, y], stops: [[0, colour], ...] }.

export const FACE = "'Segoe UI', 'Helvetica Neue', 'DejaVu Sans', sans-serif";
const MM = 96 / 25.4, CAP = 0.7, { cos, sin, PI, hypot } = Math;

let ruler = null;
const widths = new Map();
/** How wide words are, for a size of 1. */
function unitWidth(s, bold, italic) {
    const key = `${bold ? 'b' : ''}${italic ? 'i' : ''} ${s}`;
    if (!widths.has(key)) { ruler ??= document.createElement('canvas').getContext('2d'); ruler.font = `${italic ? 'italic ' : ''}${bold ? '600 ' : ''}100px ${FACE}`; widths.set(key, ruler.measureText(s).width / 100); }
    return widths.get(key);
}
export const textWidth = ({ s, size, bold, italic, spacing = 0 }) => unitWidth(s, bold, italic) * size + spacing * size * [...s].length;
/** The box [x0, y0, x1, y1] that a text fills. */
export function textBox(l) {
    const w = textWidth(l), h = l.size * CAP / 2 + l.size * 0.12, x0 = l.anchor === 'middle' ? -w / 2 : l.anchor === 'end' ? -w : 0;
    if (!l.angle) return [l.x + x0, l.y - h, l.x + x0 + w, l.y + h];
    const a = l.angle * PI / 180, corners = [[x0, -h], [x0 + w, -h], [x0, h], [x0 + w, h]].map(([x, y]) => [l.x + x * cos(a) - y * sin(a), l.y + x * sin(a) + y * cos(a)]), xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const meet = (a, b, gap = 0) => a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap;

/** Keeps names clear of each other: those that are asked for first have the first choice. `inside(box)` says whether a place is on the picture. */
export class Labels {
    constructor(inside = () => true, gap = 0.4) { this.inside = inside; this.gap = gap; this.boxes = []; this.shapes = []; this.dropped = []; }
    /** A place that no name may cover. */
    block(x0, y0, x1, y1) { this.boxes.push([x0, y0, x1, y1]); return this; }
    spot(x, y, r) { return this.block(x - r, y - r, x + r, y + r); }
    free(box) { return this.inside(box) && !this.boxes.some((b) => meet(b, box, this.gap)); }
    /** A name beside a point of radius r: to the right, the left, above, below, then askew; false when there is no room. */
    beside(x, y, r, text) {
        const d = r + text.size * 0.35, up = r + text.size * 0.75, s = 0.72;
        for (const [dx, dy, anchor] of [[d, 0, 'start'], [-d, 0, 'end'], [d * s, -up * s, 'start'], [d * s, up * s, 'start'], [-d * s, -up * s, 'end'], [-d * s, up * s, 'end'], [0, -up, 'middle'], [0, up, 'middle']]) if (this.put({ ...text, x: x + dx, y: y + dy, anchor })) return true;
        this.dropped.push(text.s);
        return false;
    }
    /** A name with its middle here, or a little off it. */
    about(x, y, text, reach = 3) {
        for (let k = 0; k < 1 + 8 * reach; k++) { const ring = Math.ceil(k / 8), a = k * PI / 4, l = { ...text, x: x + ring * text.size * 1.2 * cos(a), y: y + ring * text.size * 0.9 * sin(a), anchor: 'middle' }; if (this.put(l)) return true; }
        this.dropped.push(text.s);
        return false;
    }
    put(text) { const l = { t: 'text', ...text }, box = textBox(l); if (!this.free(box)) return false; this.boxes.push(box); this.shapes.push(l); return true; }
}

// ---- shapes that several pictures want ------------------------------------------------------------------------------------------------

export const line = (points, stroke, width, more = {}) => ({ t: 'path', rings: [points], closed: false, stroke, width, ...more });
export const area = (rings, fill, more = {}) => ({ t: 'path', rings, closed: true, fill, ...more });
export const dot = (x, y, r, fill, more = {}) => ({ t: 'circle', x, y, r, fill, ...more });
export const words = (x, y, s, size, fill, more = {}) => ({ t: 'text', x, y, s, size, fill, anchor: 'start', ...more });

/** The bright part of a ball, of which so much is lit; the middle of its bright edge is in the page's direction [dx, dy]. */
export function litPart(x, y, r, lit, [dx, dy]) {
    const n = hypot(dx, dy) || 1, u = [dx / n, dy / n], w = [-u[1], u[0]], ring = [], at = (c, s) => ring.push([x + r * (c * u[0] + s * w[0]), y + r * (c * u[1] + s * w[1])]);
    for (let a = -90; a <= 90; a += 6) at(cos(a * PI / 180), sin(a * PI / 180));
    for (let a = 90; a >= -90; a -= 6) at((1 - 2 * lit) * cos(a * PI / 180), sin(a * PI / 180));
    return ring;
}
/** The Moon or another ball in its phase: the dark disc and the bright part. */
export const ballShapes = (x, y, r, lit, way, { bright = '#fff', dark = '#444', edge, width = r * 0.06 } = {}) => [dot(x, y, r, dark, edge ? { stroke: edge, width } : {}), area([litPart(x, y, r, lit, way)], bright)];

/** A colour between two, '#rrggbb'. */
export function blend(a, b, k) { const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), [x, y] = [p(a), p(b)]; return `#${x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, k))).toString(16).padStart(2, '0')).join('')}`; }

// ---- putting them out --------------------------------------------------------------------------------------------------------------------

/** Draws on a 2D context in the drawing's own units. */
export function paint(c, { shapes }) {
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round'; c.textBaseline = 'alphabetic';
    const ink = (f) => { if (typeof f === 'string') return f; const g = c.createLinearGradient(...f.from, ...f.to); for (const [at, color] of f.stops) g.addColorStop(at, color); return g; };
    const draw = (s) => {
        if (s.t === 'group') { c.save(); c.beginPath(); if (s.clip.circle) c.arc(...s.clip.circle, 0, 2 * PI); else c.rect(...s.clip.rect); c.clip(); s.shapes.forEach(draw); c.restore(); return; }
        c.globalAlpha = s.opacity ?? 1;
        if (s.t === 'paint') { c.save(); s.draw(c); c.restore(); return; }
        if (s.t === 'text') {
            c.save(); c.translate(s.x, s.y);
            if (s.angle) c.rotate(s.angle * PI / 180);
            // Set large and made small, so that sizes of a few millimetres keep their shapes.
            const k = s.size / 32;
            c.scale(k, k);
            c.font = `${s.italic ? 'italic ' : ''}${s.bold ? '600 ' : ''}32px ${FACE}`; c.textAlign = 'left';
            const parts = s.spacing ? [...s.s] : [s.s], w = textWidth(s) / k, y = 32 * CAP / 2;
            for (const halo of s.halo ? [true, false] : [false]) {
                let x = s.anchor === 'middle' ? -w / 2 : s.anchor === 'end' ? -w : 0;
                for (const p of parts) { if (halo) { c.strokeStyle = s.halo; c.lineWidth = 32 * 0.22; c.strokeText(p, x, y); } else { c.fillStyle = s.fill; c.fillText(p, x, y); } if (parts.length > 1) x += (unitWidth(p, s.bold, s.italic) + s.spacing) * 32; }
            }
            c.restore();
            return;
        }
        c.beginPath();
        if (s.t === 'circle') c.arc(s.x, s.y, s.r, 0, 2 * PI); else for (const ring of s.rings) { ring.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (s.closed) c.closePath(); }
        if (s.fill) { c.fillStyle = ink(s.fill); if (s.t === 'path') c.fill('evenodd'); else c.fill(); }
        if (s.stroke) { c.strokeStyle = s.stroke; c.lineWidth = s.width; c.setLineDash(s.dash || []); c.stroke(); }
    };
    shapes.forEach(draw);
    c.restore();
}
/** The drawing on a canvas, `scale` pixels to each of its units (at first 96 to the inch). */
export function toCanvas(d, scale = d.unit === 'mm' ? MM : 1, canvas = document.createElement('canvas')) {
    canvas.width = Math.round(d.width * scale); canvas.height = Math.round(d.height * scale);
    const c = canvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, 0, 0);
    if (d.background) { c.fillStyle = d.background; c.fillRect(0, 0, d.width, d.height); }
    paint(c, d);
    return canvas;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), num = (x) => String(Number(x.toFixed(3)));
/** The drawing as the text of an SVG file, in its true size when it is in millimetres. */
export function toSVG(d) {
    const defs = [];
    let count = 0;
    const ink = (f) => { if (typeof f === 'string') return f; const id = `g${count++}`; defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(f.from[0])}" y1="${num(f.from[1])}" x2="${num(f.to[0])}" y2="${num(f.to[1])}">${f.stops.map(([at, c]) => `<stop offset="${num(at)}" stop-color="${c}"/>`).join('')}</linearGradient>`); return `url(#${id})`; };
    const looks = (s) => `${s.fill ? ` fill="${ink(s.fill)}"` : ' fill="none"'}${s.stroke ? ` stroke="${s.stroke}" stroke-width="${num(s.width)}"${s.dash && s.dash.length ? ` stroke-dasharray="${s.dash.map(num).join(' ')}"` : ''}` : ''}${s.opacity !== undefined && s.opacity !== 1 ? ` opacity="${num(s.opacity)}"` : ''}`;
    const one = (s) => {
        if (s.t === 'group') { const id = `c${count++}`, { circle, rect } = s.clip; defs.push(`<clipPath id="${id}">${circle ? `<circle cx="${num(circle[0])}" cy="${num(circle[1])}" r="${num(circle[2])}"/>` : `<rect x="${num(rect[0])}" y="${num(rect[1])}" width="${num(rect[2])}" height="${num(rect[3])}"/>`}</clipPath>`); return `<g clip-path="url(#${id})">${s.shapes.map(one).join('')}</g>`; }
        if (s.t === 'circle') return `<circle cx="${num(s.x)}" cy="${num(s.y)}" r="${num(s.r)}"${looks(s)}/>`;
        if (s.t === 'path') return `<path d="${s.rings.map((r) => `M${r.map((p) => `${num(p[0])} ${num(p[1])}`).join('L')}${s.closed ? 'Z' : ''}`).join('')}"${s.fill ? ' fill-rule="evenodd"' : ''}${looks(s)}/>`;
        const y = s.size * CAP / 2, turned = s.angle ? ` transform="rotate(${num(s.angle)} ${num(s.x)} ${num(s.y)})"` : '';
        // The last letter's spacing is not a part of the middle.
        return `<text x="${num(s.x + (s.spacing && s.anchor === 'middle' ? s.spacing * s.size / 2 : 0))}" y="${num(s.y + y)}" font-size="${num(s.size)}" fill="${s.fill}"${s.anchor && s.anchor !== 'start' ? ` text-anchor="${s.anchor}"` : ''}${s.bold ? ' font-weight="600"' : ''}${s.italic ? ' font-style="italic"' : ''}${s.spacing ? ` letter-spacing="${num(s.spacing * s.size)}"` : ''}${s.halo ? ` stroke="${s.halo}" stroke-width="${num(s.size * 0.22)}" paint-order="stroke"` : ''}${turned}>${esc(s.s)}</text>`;
    };
    const body = d.shapes.map(one).join('\n'), unit = d.unit === 'mm' ? 'mm' : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(d.width)}${unit}" height="${num(d.height)}${unit}" viewBox="0 0 ${num(d.width)} ${num(d.height)}" role="img" font-family="${esc(FACE)}" stroke-linecap="round" stroke-linejoin="round">${d.title ? `<title>${esc(d.title)}</title>` : ''}${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${d.background ? `<rect width="${num(d.width)}" height="${num(d.height)}" fill="${d.background}"/>` : ''}\n${body}\n</svg>\n`;
}

/** All texts of a drawing, those in groups too. */
export const textsOf = (d) => d.shapes.flatMap((s) => (s.t === 'group' ? textsOf(s) : s.t === 'text' ? [s] : []));
/** Pairs of texts that lie on each other, and texts that go over the edge of the page. For tests. */
export function faultsOf(d) {
    const all = textsOf(d).map((l) => ({ s: l.s, box: textBox(l) })), stacked = [];
    all.forEach((a, i) => { for (const b of all.slice(0, i)) if (meet(a.box, b.box, -0.05)) stacked.push([b.s, a.s]); });
    return { stacked, over: all.filter(({ box }) => box[0] < 0 || box[1] < 0 || box[2] > d.width || box[3] > d.height).map((a) => a.s) };
}
