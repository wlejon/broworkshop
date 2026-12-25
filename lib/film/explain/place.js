// place.js — where everything on the board is: a Map of key -> its place, for a state of state.js.
//
//   box     { kind: 'node' | 'cell' | 'draw' | 'figure', x, y, w, h, k }     x, y its middle; k how large its letters are
//   edge    { kind: 'edge', pts: 40 points from end to end, x, y, k }        x, y where its label is
//   number  { kind: 'number', x, y, k, text }                                under a cell
//
// Lengths are those of a picture 1920 by 1080. Things that arrows join are laid out by lib/diagram, which
// keeps lines off boxes; rows stand under or over them, and a drawing or a figure takes the room that is left.

import { diagram } from '../../diagram/index.js';
import { alongPoly, flatten, lengthOf } from '../../diagram/geometry.js';
import { fontAt, measurer } from '../motion/common.js';

/** The room there is, under the title and over the captions. */
export const ROOM = { x: 100, y: 150, w: 1720, h: 700 };
export const TEXT = { size: 42, detail: 36, label: 35, number: 42, weight: 650 };
/** How wide what is on the board becomes when there is little of it, how much larger its letters may get for that, and those on a drawing. */
const FULL = 0.7 * 1920, LARGEST = 1.9, PINNED = 1.2;
const POINTS = 40, STEP = 1.18;

/** A text in lines no wider than `most`. */
export function linesOf(text, px, most = 380, weight = TEXT.weight) {
    const m = measurer(), out = [];
    m.font = fontAt(px, { weight });
    for (const part of String(text).split('\n')) {
        let line = '';
        for (const w of part.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && m.measureText(next).width > most) { out.push(line); line = w; } else line = next; }
        out.push(line);
    }
    return out;
}
export function widthOf(text, px, weight = TEXT.weight) { const m = measurer(); m.font = fontAt(px, { weight }); return m.measureText(text).width; }

function sizeOf(n) {
    const lines = linesOf(n.label, TEXT.size), wide = Math.max(...lines.map((l) => widthOf(l, TEXT.size)), n.detail ? widthOf(n.detail, TEXT.detail, 500) : 0), high = lines.length * TEXT.size * STEP + (n.detail ? TEXT.detail * STEP : 0);
    if (n.shape === 'circle') { const d = Math.max(130, Math.hypot(wide, high) + 34); return [d, d]; }
    if (n.shape === 'diamond') return [wide * 1.5 + 90, high * 1.7 + 60];
    if (n.shape === 'text') return [wide + 24, high + 16];
    return [Math.max(130, wide + (n.shape === 'pill' ? 84 : 58)), high + (n.shape === 'cylinder' ? 74 : 44)];
}

/** `POINTS` points evenly along a polyline. */
function evenly(poly) {
    const long = lengthOf(poly);
    return Array.from({ length: POINTS }, (_, i) => alongPoly(poly, long * i / (POINTS - 1)).slice(0, 2));
}

// Where a line from the middle of a box towards a point leaves it, with a little room.
function edgeOfBox(b, [x, y], room = 10) {
    const dx = x - b.x, dy = y - b.y, t = Math.min(Math.abs(dx) > 1e-6 ? (b.w / 2 + room) / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? (b.h / 2 + room) / Math.abs(dy) : Infinity, 1);
    return [b.x + dx * t, b.y + dy * t];
}

/** Things and the arrows among them, about their own middle: { w, h, boxes: Map, lines: Map }. */
function flow(nodes, edges, way) {
    const boxes = new Map(), lines = new Map(), sizes = nodes.map(sizeOf);
    if (!nodes.length) return { w: 0, h: 0, boxes, lines };
    if (!edges.length) {
        // Nothing joins them: a row, or two when they would not fit in one.
        const gap = 60, rows = [[]];
        let wide = 0;
        nodes.forEach((n, i) => { if (wide + sizes[i][0] > ROOM.w && rows[rows.length - 1].length) { rows.push([]); wide = 0; } rows[rows.length - 1].push(i); wide += sizes[i][0] + gap; });
        const widths = rows.map((r) => r.reduce((s, i) => s + sizes[i][0], (r.length - 1) * gap)), highs = rows.map((r) => Math.max(...r.map((i) => sizes[i][1]))), h = highs.reduce((a, b) => a + b, (rows.length - 1) * 40);
        let y = -h / 2;
        rows.forEach((r, k) => { let x = -widths[k] / 2; for (const i of r) { const [w, high] = sizes[i]; boxes.set(nodes[i].key, { x: x + w / 2, y: y + highs[k] / 2, w, h: high }); x += w + gap; } y += highs[k] + 40; });
        return { w: Math.max(...widths), h, boxes, lines };
    }
    // Asked for at half the size, for lib/diagram's letters and distances are those of a page.
    const d = diagram({
        type: 'flow', direction: way,
        nodes: nodes.map((n, i) => ({ id: n.key, label: 'x', shape: n.shape === 'text' ? 'text' : n.shape, width: Math.ceil(sizes[i][0] / 2), height: Math.ceil(sizes[i][1] / 2) })),
        edges: edges.map((e) => ({ id: e.key, from: e.from, to: e.to, label: e.label ? e.label.replace(/ /g, '\u00a0') : undefined })),
    }, { size: 19, routing: 'spline', margin: 0, gap: { layer: 66, node: 30, edge: 18 } }), s = d.scene, at = (x, y) => [2 * x - s.width, 2 * y - s.height];
    for (const n of s.nodes) { const [x, y] = at(n.x + n.w / 2, n.y + n.h / 2); boxes.set(n.id, { x, y, w: n.w * 2, h: n.h * 2 }); }
    for (const e of s.edges) {
        const pts = evenly(flatten(e).map(([x, y]) => at(x, y))), l = e.labels.find((q) => q.role === 'label'), [x, y] = l ? at(l.x + l.w / 2, l.y + l.h / 2) : pts[POINTS >> 1];
        lines.set(e.id, { pts, x, y });
    }
    return { w: s.width * 2, h: s.height * 2, boxes, lines };
}

/**
 * How a thing's words lie in `w` by `h` of which `room` is kept free at the sides: { rows: [[text, px, weight]], q }, the letters being
 * `q` times those sizes: `k`, or what fits.
 */
export function fitted({ label, detail }, { w, h, k }, room = 20) {
    const rows = [...(label ? linesOf(label, TEXT.size) : []).map((s) => [s, TEXT.size, TEXT.weight]), ...(detail ? [[detail, TEXT.detail, 500]] : [])];
    const wide = Math.max(1, ...rows.map(([s, px, weight]) => widthOf(s, px, weight))), high = rows.reduce((s, r) => s + r[1] * STEP, 0);
    return { rows, q: Math.min(k, (w - room) / wide, (h - 6) / Math.max(1, high)) };
}

const CELL = { h: 140, gap: 10, number: 62 };
function rowSize(r, s) {
    const wide = Math.max(0, ...r.cells.map((c) => (c.label ? widthOf(c.label, TEXT.size) + 40 : 0))), w = Math.min(Math.max(190, wide), ROOM.w / r.cells.length), deep = Math.max(1, ...r.cells.map((c) => s.nodes.filter((n) => n.host === c.key).length));
    return { cell: w, w: w * r.cells.length, h: (CELL.h + CELL.gap) * deep - CELL.gap + (r.numbered ? CELL.number : 0) };
}

/** See the head of this file. `sizeOfDraw` and `sizeOfFigure` give [w, h] by a name, `anchor` a point of a drawing, in its own lengths, from its values. */
export function place(s, { sizeOfDraw = () => [1720, 700], sizeOfFigure = () => [1400, 700], anchor = () => null } = {}) {
    const out = new Map(), free = s.nodes.filter((n) => !n.host && !n.at), own = new Set(free.map((n) => n.key)), inside = s.edges.filter((e) => own.has(e.from) && own.has(e.to));
    const fixed = [], loose = [];
    for (const b of s.blocks) {
        const row = s.rows.find((r) => r.key === b), draw = s.draws.find((d) => d.key === b), figure = s.figures.find((f) => f.key === b);
        // Room is kept for things that come and go over a row, for the row not to jump each time.
        if (b === 'flow') { const f = flow(free, inside, s.way); if (free.length || s.rows.length) fixed.push({ f, w: f.w, h: s.rows.length ? Math.max(f.h, 210) : f.h }); }
        else if (row) fixed.push({ row, ...rowSize(row, s) });
        else if (draw || figure) loose.push({ key: b, kind: draw ? 'draw' : 'figure', size: draw ? sizeOfDraw(draw.name) : sizeOfFigure(figure.name) });
    }
    const GAP = 64, high = fixed.reduce((a, b) => a + b.h, 0) + GAP * Math.max(0, fixed.length - 1), wide = Math.max(1, ...fixed.map((b) => b.w)), room = loose.length ? ROOM.h * 0.4 : ROOM.h;
    // Little is drawn large; what is many is made to fit.
    const k = Math.min(LARGEST, Math.max(1.15, FULL / wide), ROOM.w / wide, room / Math.max(1, high)), used = high * k, middle = ROOM.x + ROOM.w / 2;
    if (loose.length) {
        const h = ROOM.h - (used ? used + 40 : 0), w = (ROOM.w - 50 * (loose.length - 1)) / loose.length;
        loose.forEach((b, i) => { const q = Math.min(w / b.size[0], h / b.size[1]); out.set(b.key, { kind: b.kind, x: ROOM.x + w / 2 + i * (w + 50), y: ROOM.y + h / 2, w: b.size[0] * q, h: b.size[1] * q, k: q }); });
    }
    let y = loose.length ? ROOM.y + ROOM.h - used : ROOM.y + (ROOM.h - used) / 2;
    for (const b of fixed) {
        const my = y + b.h * k / 2;
        if (b.f) {
            for (const [key, q] of b.f.boxes) out.set(key, { kind: 'node', x: middle + q.x * k, y: my + q.y * k, w: q.w * k, h: q.h * k, k });
            for (const [key, q] of b.f.lines) out.set(key, { kind: 'edge', pts: q.pts.map(([px, py]) => [middle + px * k, my + py * k]), x: middle + q.x * k, y: my + q.y * k, k });
        } else {
            b.row.cells.forEach((c, i) => {
                const w = b.cell * k, h = CELL.h * k, x = middle + (i + 0.5 - b.row.cells.length / 2) * w, top = y + (b.row.numbered ? CELL.number * k : 0);
                out.set(c.key, { kind: 'cell', x, y: top + h / 2, w, h, k });
                if (b.row.numbered) out.set(`${b.row.key}:${i}`, { kind: 'number', x, y: y + CELL.number * k * 0.45, k, text: String(i) });
                s.nodes.filter((n) => n.host === c.key).forEach((n, j) => {
                    const [nw, nh] = sizeOf(n), q = Math.min(k, (w - 14) / nw);
                    out.set(n.key, { kind: 'node', x, y: top + h / 2 + j * (h + CELL.gap * k), w: n.shape === 'box' || n.shape === 'pill' ? w - 14 : nw * q, h: Math.min(h - 14, n.shape === 'circle' ? nw * q : nh * k), k });
                });
            });
        }
        y += (b.h + GAP) * k;
    }
    for (const n of s.nodes) if (n.at && !n.host) {
        const [name, point] = n.at.split('.'), d = s.draws.find((x) => x.name === name), b = d && out.get(d.key), p = b && anchor(name, point, d.values);
        if (!p) throw new Error(d ? `the drawing "${name}" has no place "${point}"` : `there is no drawing "${name}" on the board`);
        const [w, h] = sizeOf(n), [dw, dh] = sizeOfDraw(name);
        // `pin` says where it belongs, for it to go along when the drawing changes.
        out.set(n.key, { kind: 'node', x: b.x + (p[0] - dw / 2) * b.k, y: b.y + (p[1] - dh / 2) * b.k, w: w * PINNED, h: h * PINNED, k: PINNED, pin: { key: d.key, point } });
    }
    // Arrows between what stands in different places go straight, with a slight bend.
    for (const e of s.edges) if (!out.has(e.key)) {
        const a = out.get(e.from), b = out.get(e.to), p = edgeOfBox(a, [b.x, b.y]), q = edgeOfBox(b, [a.x, a.y]), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, by = Math.min(40, l * 0.1), nx = -(q[1] - p[1]) / l * by, ny = (q[0] - p[0]) / l * by;
        const pts = Array.from({ length: POINTS }, (_, i) => { const u = i / (POINTS - 1), c = 4 * u * (1 - u); return [p[0] + (q[0] - p[0]) * u + nx * c, p[1] + (q[1] - p[1]) * u + ny * c]; });
        out.set(e.key, { kind: 'edge', pts, x: pts[POINTS >> 1][0], y: pts[POINTS >> 1][1], k });
    }
    return out;
}
