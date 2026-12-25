// lib/diagram/render.js — a scene as SVG, in parts: `{ key, x, y, body }`, each a <g>
// moved to x, y. The page's view keeps the parts it has and writes only those that
// changed; a file has them all.

import { alongPoly, flatten, num, pathData, reversed, shorten } from "./geometry.js";
import { SHAPES, roundBox } from "./shapes.js";
import { FONT, MONO, baseline } from "./text.js";
import { paintOf } from "./theme.js";

export const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Every element is closed by a tag of its own, which HTML and XML both read alike.
const el = (tag, at, inner = '') => { let s = '<' + tag; for (const k in at) if (at[k] != null && at[k] !== '') s += ` ${k}="${typeof at[k] === 'number' ? num(at[k]) : escape(at[k])}"`; return `${s}>${inner}</${tag}>`; };
const path = (d, fill, stroke, width, more) => el('path', { d, fill: fill || 'none', ...(stroke && stroke !== 'none' ? { stroke, 'stroke-width': width ?? 1.4, 'stroke-linejoin': 'round' } : {}), ...more });

/** A block of text whose top left is x, y (`align` within its own width). */
export function textOf(b, x, y, ink, align = 'middle') {
    const at = align === 'middle' ? x + b.w / 2 : align === 'end' ? x + b.w : x, look = { 'font-size': b.size, 'font-weight': b.weight === 400 ? null : b.weight, 'font-family': b.mono ? MONO : null, fill: ink, 'text-anchor': align };
    if (b.lines.length === 1) return el('text', { x: at, y: y + baseline(b, 0), ...look }, escape(b.lines[0]));
    return el('text', look, b.lines.map((l, i) => el('tspan', { x: at, y: y + baseline(b, i) }, escape(l))).join(''));
}

// --- nodes -----------------------------------------------------------------------------------------

export function nodeBody(s, theme) {
    const { n, w, h } = s, S = SHAPES[n.shape], paint = paintOf(n, theme), line = { 'stroke-dasharray': n.dashed ? '5 4' : null };
    if (n.shape === 'table') return tableBody(s, theme);
    const [main, ...more] = S.draw(w, h);
    let out = '';
    if (n.shape === 'start') out = path(main, n.fill || n.tone ? paint.stroke : theme.line);
    else if (n.shape === 'bar') out = path(main, n.fill || n.tone ? paint.stroke : theme.line);
    else if (n.shape === 'end') out = path(main, theme.bg, n.tone ? paint.stroke : theme.line, 1.6) + path(more[0], n.tone ? paint.stroke : theme.line);
    else {
        if (main) out = path(main, paint.fill, paint.stroke, n.bold ? 2.6 : 1.4, line);
        for (const d of more) out += path(d, n.shape === 'person' ? paint.fill : 'none', paint.stroke, 1.4);
        // A figure stands on the page, not on a box, and text without a shape on nothing.
        const ink = n.shape === 'text' || n.shape === 'person' ? n.ink || theme.ink : paint.ink, all = (n.text ? n.text.h : 0) + (n.sub ? n.sub.h + 1 : 0);
        let y = (h - all) / 2 + (S.lift ? S.lift(h) * h : 0);
        if (n.text) { out += textOf(n.text, (w - n.text.w) / 2, y, ink); y += n.text.h + 1; }
        if (n.sub) out += textOf(n.sub, (w - n.sub.w) / 2, y, ink);
    }
    return out;
}

function tableBody(s, theme) {
    const { n, w, h } = s, paint = paintOf(n, theme, 'grey'), head = n.headH, ground = theme.tones.plain, r = 5;
    let out = path(roundBox(0, 0, w, h, r), ground[0]);
    out += path(n.rows.length ? `M0 ${num(head)}V${r}A${r} ${r} 0 0 1 ${r} 0H${num(w - r)}A${r} ${r} 0 0 1 ${num(w)} ${r}V${num(head)}Z` : roundBox(0, 0, w, h, r), paint.fill);
    if (n.rows.length) out += path(`M0 ${num(head)}H${num(w)}`, null, paint.stroke, 1);
    let y = 6;
    if (n.text) { out += textOf(n.text, (w - n.text.w) / 2, y, paint.ink); y += n.text.h; }
    if (n.sub) out += textOf(n.sub, (w - n.sub.w) / 2, y, paint.ink);
    n.rows.forEach((row, i) => {
        const top = head + i * n.rowH + 1, base = top + n.rowH / 2 + n.cellSize * 0.35;
        if (row.rule && i) out += path(`M0 ${num(top)}H${num(w)}`, null, paint.stroke, 1);
        row.cells.forEach((c, k) => { if (c) out += el('text', { x: n.colX[k], y: base, 'font-size': n.cellSize, 'font-weight': !k && row.key ? 600 : null, fill: k ? theme.muted : ground[2] }, escape(c)); });
    });
    return out + path(roundBox(0, 0, w, h, r), null, paint.stroke, 1.4);
}

function groupBody(s, theme) {
    const { g, w, h, title } = s, paint = g.tone || g.fill ? paintOf(g, theme) : theme.group;
    // Groups are pale, so that what is in them stands out.
    return path(roundBox(0, 0, w, h, 8), paint.fill, paint.stroke, 1.2, { 'stroke-dasharray': g.dashed ? '6 4' : null, 'fill-opacity': g.tone ? 0.45 : null }) + (title ? textOf(title.block, title.x - s.x, title.y - s.y, g.tone ? theme.ink : paint.ink, 'start') : '');
}

// --- edges -----------------------------------------------------------------------------------------

/** What may stand at an edge's end, and how much of the line gives way to it. */
export const HEADS = { none: 0, arrow: 7, open: 1.5, triangle: 12, diamond: 15, 'hollow-diamond': 15, circle: 8, cross: 0, crow: 0, one: 0, maybe: 0, many: 0, any: 0 };

function headBody(kind, [x, y], [ux, uy], color, ground, width) {
    const at = (d, s) => `${num(x - ux * d - uy * s)} ${num(y - uy * d + ux * s)}`, line = (d) => path(d, null, color, Math.max(1.4, width * 0.9), { 'stroke-linecap': 'round' });
    const ring = (d, r) => el('circle', { cx: x - ux * d, cy: y - uy * d, r, fill: ground, stroke: color, 'stroke-width': 1.4 }), bar = (d) => line(`M${at(d, 5)}L${at(d, -5)}`), fork = () => line(`M${at(0, 5.5)}L${at(11, 0)}L${at(0, -5.5)}`), big = width > 2 ? 1.25 : 1;
    switch (kind) {
        case 'arrow': return path(`M${at(0, 0)}L${at(9.5 * big, 4 * big)}L${at(7.5 * big, 0)}L${at(9.5 * big, -4 * big)}Z`, color);
        case 'open': return line(`M${at(8.5, 4.5)}L${at(0.7, 0)}L${at(8.5, -4.5)}`);
        case 'triangle': return path(`M${at(0.7, 0)}L${at(12, 6.5)}L${at(12, -6.5)}Z`, ground, color, 1.4);
        case 'diamond': return path(`M${at(0, 0)}L${at(7.5, 4.5)}L${at(15, 0)}L${at(7.5, -4.5)}Z`, color);
        case 'hollow-diamond': return path(`M${at(0.7, 0)}L${at(7.8, 4.5)}L${at(15, 0)}L${at(7.8, -4.5)}Z`, ground, color, 1.4);
        case 'circle': return ring(4.3, 3.6);
        case 'cross': return line(`M${at(3, 4)}L${at(11, -4)}M${at(3, -4)}L${at(11, 4)}`);
        case 'crow': return fork();
        case 'one': return bar(6) + bar(10);
        case 'maybe': return bar(6) + ring(12, 4);
        case 'many': return fork() + bar(14);
        case 'any': return fork() + ring(15.5, 4);
        default: return '';
    }
}

/** An edge's colour and width. */
export function penOf(e, theme) {
    const t = e.tone && theme.tones[e.tone];
    return { color: e.stroke || e.color || (t ? t[1] : e.quiet ? theme.muted : theme.edge), width: e.width || (e.line === 'thick' ? 2.8 : e.quiet ? 1.2 : 1.5), dash: e.line === 'dashed' ? '6 4' : e.line === 'dotted' ? '1.5 4.5' : null };
}

function edgeBody(s, theme) {
    const { e } = s, pen = penOf(e, theme), head = e.head || 'none', tail = e.tail || 'none';
    if (HEADS[head] === undefined || HEADS[tail] === undefined) throw new Error(`diagram: no head "${HEADS[head] === undefined ? head : tail}"; there are ${Object.keys(HEADS).join(', ')}`);
    if (s.pts.length < 2) return '';
    const poly = flatten(s), k = pen.width > 2 ? 1.25 : 1;
    let way = shorten(s, HEADS[head] * k), out = '';
    if (HEADS[tail]) way = reversed(shorten(reversed(way), HEADS[tail] * k));
    out += path(pathData(way, s.round), null, pen.color, pen.width, { 'stroke-dasharray': pen.dash, 'stroke-linecap': pen.dash === '1.5 4.5' ? 'round' : null });
    // The direction a little before the end, which on a curve is where the head points.
    const end = (p) => { const [x, y] = p[0], [a, b] = alongPoly(p, 5), l = Math.hypot(x - a, y - b) || 1; return [[x, y], [(x - a) / l, (y - b) / l]]; };
    if (head !== 'none') out += headBody(head, ...end(poly.slice().reverse()), pen.color, theme.bg, pen.width);
    if (tail !== 'none') out += headBody(tail, ...end(poly), pen.color, theme.bg, pen.width);
    return out;
}

const labelBody = (l, e, theme) => (l.role === 'label' ? path(roundBox(l.x, l.y, l.w, l.h, 3), theme.bg, null, 0, { 'fill-opacity': 0.92 }) : '') + textOf(l.block, l.x + (l.w - l.block.w) / 2, l.y + (l.h - l.block.h) / 2, e.ink || (l.role === 'label' ? theme.ink : theme.muted));

// --- the rest ----------------------------------------------------------------------------------------

function markBody(k, theme) {
    switch (k.k) {
        case 'line': return path(pathData({ pts: k.pts }), null, k.stroke, k.width, { 'stroke-dasharray': k.dash ? k.dash.join(' ') : null });
        case 'rect': return path(roundBox(k.x, k.y, k.w, k.h, k.r || 0), k.fill, k.width ? k.stroke : null, k.width);
        case 'path': return el('g', { transform: k.x || k.y ? `translate(${num(k.x || 0)} ${num(k.y || 0)})` : null }, path(k.d, k.fill, k.stroke, k.width));
        case 'dot': return el('circle', { cx: k.x, cy: k.y, r: k.r, fill: k.fill, stroke: k.stroke, 'stroke-width': k.width });
        case 'text': return textOf(k.block, k.x, k.y, k.ink || theme.ink, k.align);
        default: return '';
    }
}

/** The scene's parts in drawing order, each made when it is asked for. */
export function * partsOf(s, theme) {
    const count = new Map(), part = (kind, id, x, y, body) => { if (!body) return []; const base = `${kind}:${id}`, k = count.get(base) || 0; count.set(base, k + 1); return [{ key: k ? `${base}#${k}` : base, kind, id, x, y, body }]; };
    const under = s.marks.filter((k) => ['lane', 'lane head'].includes(k.role) || (k.over && s.marks.some((q) => q.role === 'lane'))), rest = s.marks.filter((k) => !under.includes(k));
    yield* part('mark', 'under', 0, 0, under.map((k) => markBody(k, theme)).join(''));
    for (const g of s.groups) yield* part('group', g.id, g.x, g.y, groupBody(g, theme));
    yield* part('mark', 'marks', 0, 0, rest.filter((k) => !k.top).map((k) => markBody(k, theme)).join(''));
    for (const e of s.edges) yield* part('edge', e.id, 0, 0, edgeBody(e, theme));
    for (const n of s.nodes) yield* part('node', n.id, n.x, n.y, nodeBody(n, theme));
    yield* part('mark', 'top', 0, 0, rest.filter((k) => k.top).map((k) => markBody(k, theme)).join(''));
    for (const e of s.edges) yield* part('label', e.id, 0, 0, e.labels.map((l) => labelBody(l, e.e, theme)).join(''));
    if (s.title) yield* part('mark', 'title', 0, 0, textOf(s.title.block, s.title.x, s.title.y, theme.ink));
}

const DATA = { node: 'data-node', edge: 'data-edge', group: 'data-group', label: 'data-label' };
/** What a part's <g> has as attributes. */
export const attributes = (p) => ({ ...(DATA[p.kind] ? { [DATA[p.kind]]: p.id } : {}), transform: p.x || p.y ? `translate(${num(p.x)} ${num(p.y)})` : null });

/** The whole scene as an SVG file. */
export function toSVG(s, theme, { ground = theme.bg, title = '', desc = '', scale = 1 } = {}) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(s.width * scale)}" height="${num(s.height * scale)}" viewBox="0 0 ${s.width} ${s.height}" role="img" font-family="${escape(FONT)}">\n`
        + (title ? el('title', {}, escape(title)) + '\n' : '') + (desc ? el('desc', {}, escape(desc)) + '\n' : '')
        + (ground ? el('rect', { width: s.width, height: s.height, fill: ground }) + '\n' : '')
        + [...partsOf(s, theme)].map((p) => el('g', attributes(p), p.body)).join('\n') + '\n</svg>\n';
}
