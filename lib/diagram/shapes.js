// lib/diagram/shapes.js — what a node looks like: the box its text needs, its
// outline for edges to end at, and the paths that draw it.
//
// A shape is { fit(w, h) -> [w, h] of the whole for text of w by h,
//              outline(w, h) -> its corners, clockwise,
//              draw(w, h) -> [path to fill and stroke, paths only stroked...],
//              lift: how far below the middle the text's middle is, as a part of h }.

import { num } from "./geometry.js";
import { block, widthOf } from "./text.js";

const line = (pts, close = true) => 'M' + pts.map(([x, y]) => `${num(x)} ${num(y)}`).join('L') + (close ? 'Z' : '');
const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const ring = (w, h, n = 40) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)]; });
const oval = (x, y, rx, ry) => `M${num(x - rx)} ${num(y)}A${num(rx)} ${num(ry)} 0 1 1 ${num(x + rx)} ${num(y)}A${num(rx)} ${num(ry)} 0 1 1 ${num(x - rx)} ${num(y)}Z`;

/** A box with round corners as a path. */
export function roundBox(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    if (r < 0.1) return line([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
    return `M${num(x + r)} ${num(y)}H${num(x + w - r)}A${num(r)} ${num(r)} 0 0 1 ${num(x + w)} ${num(y + r)}V${num(y + h - r)}A${num(r)} ${num(r)} 0 0 1 ${num(x + w - r)} ${num(y + h)}H${num(x + r)}A${num(r)} ${num(r)} 0 0 1 ${num(x)} ${num(y + h - r)}V${num(y + r)}A${num(r)} ${num(r)} 0 0 1 ${num(x + r)} ${num(y)}Z`;
}

const padded = (px, py) => (w, h) => [w + 2 * px, h + 2 * py];
const pillOutline = (w, h) => {
    const r = h / 2, out = [];
    if (w <= h) return ring(w, h);
    for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI; out.push([w - r + r * Math.cos(a), r + r * Math.sin(a)]); }
    for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 + (i / 10) * Math.PI; out.push([r + r * Math.cos(a), r + r * Math.sin(a)]); }
    return out;
};
const CAP = 8, FOLD = 11, SLANT = 14;
const hexagon = (w, h) => { const c = Math.min(h / 2, 16); return [[c, 0], [w - c, 0], [w, h / 2], [w - c, h], [c, h], [0, h / 2]]; };
const wave = (w, h) => `M0 0H${num(w)}V${num(h - 7)}C${num(w * 0.75)} ${num(h - 15)} ${num(w * 0.45)} ${num(h + 5)} 0 ${num(h - 3)}Z`;

export const SHAPES = {
    box: { fit: padded(14, 9), outline: rect, draw: (w, h) => [roundBox(0, 0, w, h, 6)] },
    rect: { fit: padded(14, 9), outline: rect, draw: (w, h) => [line(rect(w, h))] },
    pill: { fit: (w, h) => [w + Math.max(28, h + 10), h + 18], outline: pillOutline, draw: (w, h) => [roundBox(0, 0, w, h, h / 2)] },
    circle: { fit: (w, h) => { const d = Math.max(34, Math.hypot(w, h) + 12); return [d, d]; }, outline: ring, draw: (w, h) => [oval(w / 2, h / 2, w / 2, h / 2)] },
    ellipse: { fit: (w, h) => [w * 1.32 + 18, h * 1.36 + 12], outline: ring, draw: (w, h) => [oval(w / 2, h / 2, w / 2, h / 2)] },
    // The text's box touches the sides of a diamond where x / w + y / h = 1/2.
    diamond: { fit: (w, h) => { w += 10; h += 6; const k = Math.sqrt((w / h) * 1.7); return [Math.max(56, w + h * k), Math.max(40, h + w / k)]; }, outline: (w, h) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]], draw: (w, h) => [line([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]])] },
    hexagon: { fit: padded(24, 10), outline: hexagon, draw: (w, h) => [line(hexagon(w, h))] },
    cylinder: {
        fit: (w, h) => [Math.max(w + 28, 60), h + 18 + 2 * CAP], lift: (h) => CAP / h,
        outline: (w, h) => [...ring(w, 2 * CAP).slice(20).concat([[w, CAP]]), ...ring(w, 2 * CAP).slice(0, 21).map(([x, y]) => [x, y + h - 2 * CAP])],
        draw: (w, h) => [`M0 ${CAP}A${num(w / 2)} ${CAP} 0 0 1 ${num(w)} ${CAP}V${num(h - CAP)}A${num(w / 2)} ${CAP} 0 0 1 0 ${num(h - CAP)}Z`, `M0 ${CAP}A${num(w / 2)} ${CAP} 0 0 0 ${num(w)} ${CAP}`],
    },
    slant: { fit: padded(14 + SLANT, 9), outline: (w, h) => [[SLANT, 0], [w, 0], [w - SLANT, h], [0, h]], draw: (w, h) => [line([[SLANT, 0], [w, 0], [w - SLANT, h], [0, h]])] },
    trapezoid: { fit: padded(14 + SLANT, 9), outline: (w, h) => [[SLANT, 0], [w - SLANT, 0], [w, h], [0, h]], draw: (w, h) => [line([[SLANT, 0], [w - SLANT, 0], [w, h], [0, h]])] },
    funnel: { fit: padded(14 + SLANT, 9), outline: (w, h) => [[0, 0], [w, 0], [w - SLANT, h], [SLANT, h]], draw: (w, h) => [line([[0, 0], [w, 0], [w - SLANT, h], [SLANT, h]])] },
    flag: { fit: padded(22, 9), outline: (w, h) => [[0, 0], [w, 0], [w, h], [0, h], [12, h / 2]], draw: (w, h) => [line([[0, 0], [w, 0], [w, h], [0, h], [12, h / 2]])] },
    subroutine: { fit: padded(22, 9), outline: rect, draw: (w, h) => [line(rect(w, h)), `M8 0V${num(h)}M${num(w - 8)} 0V${num(h)}`] },
    document: { fit: (w, h) => [w + 28, h + 28], lift: (h) => -5 / h, outline: (w, h) => [[0, 0], [w, 0], [w, h - 7], [w * 0.7, h - 8.5], [w * 0.35, h - 3], [0, h - 3]], draw: (w, h) => [wave(w, h)] },
    note: { fit: padded(13, 9), outline: (w, h) => [[0, 0], [w - FOLD, 0], [w, FOLD], [w, h], [0, h]], draw: (w, h) => [line([[0, 0], [w - FOLD, 0], [w, FOLD], [w, h], [0, h]]), `M${num(w - FOLD)} 0V${FOLD}H${num(w)}`] },
    person: {
        fit: (w, h) => [Math.max(w + 8, 40), h + 44], lift: (h) => 21 / h, outline: rect,
        draw: (w) => [oval(w / 2, 9, 8, 8), `M${num(w / 2 - 15)} 40V36A15 15 0 0 1 ${num(w / 2 + 15)} 36V40Z`],
    },
    text: { fit: padded(4, 3), outline: rect, draw: () => [] },
    start: { fit: () => [18, 18], outline: ring, draw: (w, h) => [oval(w / 2, h / 2, w / 2, h / 2)], mark: true },
    end: { fit: () => [22, 22], outline: ring, draw: (w, h) => [oval(w / 2, h / 2, w / 2, h / 2), oval(w / 2, h / 2, w / 2 - 5, h / 2 - 5)], mark: true },
    bar: { fit: () => [70, 7], outline: rect, draw: (w, h) => [roundBox(0, 0, w, h, 2)], mark: true },
    table: { fit: (w, h) => [w, h], outline: rect, draw: (w, h) => [roundBox(0, 0, w, h, 5)] },
};
const OTHER = { rectangle: 'box', round: 'box', rounded: 'box', square: 'rect', stadium: 'pill', terminal: 'pill', decision: 'diamond', rhombus: 'diamond', database: 'cylinder', db: 'cylinder', store: 'cylinder', actor: 'person', user: 'person', io: 'slant', parallelogram: 'slant', process: 'box', oval: 'ellipse', entity: 'table', class: 'table', record: 'table', plain: 'text', none: 'text', fork: 'bar', join: 'bar', doc: 'document', component: 'subroutine' };

export function shapeName(name) {
    const s = OTHER[name] || name;
    if (!SHAPES[s]) throw new Error(`diagram: no shape "${name}"; there are ${Object.keys(SHAPES).join(', ')}`);
    return s;
}

/** A node's corners where it stands. */
export const outlineOf = (n) => SHAPES[n.shape].outline(n.w, n.h).map(([x, y]) => [x + n.x, y + n.y]);

const ROW = 1.65;

/**
 * Measures a node: sets `w` and `h` (the author's own are the least it has),
 * `text` and `sub` (blocks), and for a table `cells` and `rowH`.
 */
export function measure(n, size) {
    const S = SHAPES[n.shape], max = n.max || 190;
    n.text = !S.mark && n.label ? block(n.label, { size, weight: n.shape === 'table' ? 600 : n.weight || (n.detail ? 600 : 400), max }) : null;
    n.sub = !S.mark && n.detail ? block(n.detail, { size: size - 2, max }) : null;
    if (n.shape === 'table') { table(n, size); return; }
    const w = Math.max(n.text ? n.text.w : 0, n.sub ? n.sub.w : 0), h = (n.text ? n.text.h : 0) + (n.sub ? n.sub.h + 1 : 0);
    let [fw, fh] = S.fit(w, h);
    // Short names make boxes of one width, which line up better than each at its own.
    if (!S.mark && ['box', 'rect', 'pill', 'subroutine'].includes(n.shape)) fw = Math.max(fw, size * 4.6);
    n.w = Math.max(Math.ceil(fw), n.width || 0); n.h = Math.max(Math.ceil(fh), n.height || 0);
    if (n.shape === 'circle') n.w = n.h = Math.max(n.w, n.h);
}

function table(n, size) {
    const s = size - 1, wide = [];
    n.rowH = Math.round(s * ROW); n.headH = (n.text ? n.text.h : 0) + (n.sub ? n.sub.h : 0) + 12;
    for (const r of n.rows) r.cells.forEach((c, i) => { wide[i] = Math.max(wide[i] || 0, widthOf(c, s, i === 0 && r.key ? 600 : 400)); });
    n.colX = [];
    let x = 11;
    wide.forEach((w, i) => { n.colX.push(x); x += Math.ceil(w) + 14; });
    n.w = Math.max(x - 3, (n.text ? n.text.w : 0) + 24, (n.sub ? n.sub.w : 0) + 24, 76, n.width || 0);
    n.h = Math.max(n.headH + n.rows.length * n.rowH + (n.rows.length ? 5 : 0), n.height || 0);
    n.cellSize = s;
}

/** How far a table's row is below the node's top, its middle, or null for no such row. */
export function rowAt(n, port) {
    if (!n.rows) return null;
    const i = n.rows.findIndex((r) => r.id === port || r.id.toLowerCase() === String(port).toLowerCase());
    return i < 0 ? null : n.headH + (i + 0.5) * n.rowH + 1;
}
