// lib/tailor/paper.js — a pattern as drawings: each piece with its cutting and sewing lines, grain,
// notches and words; as SVG, DXF, on A0, and on tiles for a printer at home. A drawing is a list of
// shapes in cm, y going down: { points, close, pen } or { text, at, size, ... }.

import { add, along, box, cm, dist, inside, left, lengthOf, mul, sub, unit } from './curve.js';
import { onPaper } from './lay.js';

/** Lines, by what they are for: [layer, colour, mm wide, dashes in cm]. */
export const PENS = { cut: ['CUT', '#111', 0.5], sew: ['SEW', '#777', 0.2, [0.6, 0.3]], fold: ['FOLD', '#1a5fa8', 0.35, [1.2, 0.3, 0.2, 0.3]], grain: ['GRAIN', '#111', 0.25], notch: ['NOTCH', '#111', 0.5], mark: ['MARK', '#1a5fa8', 0.25, [0.4, 0.3]], help: ['HELP', '#c33', 0.15], thin: ['HELP', '#bbb', 0.15], strong: ['SEAM', '#c5281c', 0.9] };
const DXF_COLOUR = { CUT: 7, SEW: 8, FOLD: 5, GRAIN: 3, NOTCH: 1, MARK: 4, HELP: 9, SEAM: 1, TEXT: 7 };
const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
export const escaped = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const line = (points, pen, more = {}) => ({ points, pen, ...more });
export const text = (s, at, size = 0.5, more = {}) => ({ text: String(s), at, size, ...more });
export const boundsOf = (shapes) => box(shapes.flatMap((s) => s.points || [s.at]));

/** How many to cut, in words: 'cut 1 on the fold', 'cut 2 (a pair), 1 of interfacing'. */
export function counts(q) {
    const say = (n, c) => `${n}${n === 2 && !q.folded ? ' (a pair)' : ''}${c === 'main' ? '' : ` of ${c}`}${q.folded ? ' on the fold' : ''}`;
    return `cut ${Object.entries(q.cuts).map(([c, n]) => say(n, c)).join(', ')}`;
}

/** A piece's shapes where `to` puts its points. `half: false` draws both halves of what is on the fold. */
export function drawPiece(q, { to = (p) => p, allow = 1, half = true, title = '', words = true, number = 0 } = {}) {
    const out = [], at = (p) => { const [x, y] = to(p); return [x, -y]; }, both = q.folded && !half, flip = ([x, y]) => [-x, y], put = (points, pen, more) => { out.push(line(points.map(at), pen, more)); if (both) out.push(line(points.map((p) => at(flip(p))), pen, more)); };
    out.push(line((both ? q.whole(allow) : q.cut(allow)).map(at), 'cut', { close: true }));
    // Of a corner that is cut away nothing is drawn.
    const left_ = q.away ? q.cut(allow) : null, there = (p) => !left_ || inside(left_, p);
    for (const e of q.edges.values()) {
        if (e.fold) {
            if (both) { put(e.line, 'thin'); continue; }
            put(e.line, 'fold');
            // Two arrows that point at the fold, joined by a line.
            const a = e.line[0], b = e.line[e.line.length - 1], l = dist(a, b), s = [Math.min(2, l * 0.2), l - Math.min(2, l * 0.2)].map((v) => along(e.line, v).p), r = Math.min(1.5, l * 0.1);
            put([s[0], add(s[0], [r, 0]), add(s[1], [r, 0]), s[1]], 'grain');
            for (const v of s) put([add(v, [r * 0.4, r * 0.25]), v, add(v, [r * 0.4, -r * 0.25])], 'grain');
            if (words && l > 12) out.push(text('FOLD OF THE CLOTH', at(add(along(e.line, l / 2).p, [r + 0.7, 0])), 0.45, { way: sub(at([0, 1]), at([0, 0])), middle: true, pen: 'fold' }));
        } else if (e.allow !== 0) { const own = q.line(e).filter(there); if (own.length > 1) put(own, 'sew'); }
    }
    if (q.away) put(q.away.line, 'sew');
    for (const t of q.takes) {
        if (t.kind === 'dart') put([t.a, t.tip, t.b], 'sew');
        else for (const v of [t.a, t.b]) put([v, add(v, mul(t.axis, t.depth))], 'mark');
    }
    // Notches go from the cutting line inwards, across the allowance.
    const ends = q.takes.map((t) => [t.edge, t.from]).concat(q.takes.map((t) => [t.edge, t.to])).map(([edge, s]) => ({ edge, s, count: 1 }));
    for (const n of [...q.notches, ...ends]) {
        const e = q.edge(n.edge), a = e.allow === null ? allow : e.allow, { p, d } = along(e.line, n.s), o = mul(left(d), -q.sign), k = Math.min(0.6, a * 0.6);
        if (a && there(p)) for (let i = 0; i < n.count; i++) { const v = add(add(p, mul(o, a)), mul(d, (i - (n.count - 1) / 2) * 0.7)); put([v, sub(v, mul(o, k))], 'notch'); }
    }
    for (const m of q.marks) { put(m.line, 'mark'); if (words && lengthOf(m.line) > 8 && !both) { const l = along(m.line, lengthOf(m.line) * 0.3); out.push(text(m.label, at(add(l.p, mul(left(l.d), 0.3))), 0.4, { way: sub(at(add(l.p, l.d)), at(l.p)), pen: 'mark' })); } }
    q.buttons.forEach((b) => put([[b[0] - 0.8, b[1]], [b[0] + 0.8, b[1]]], 'mark'));
    const [g0, g1] = q.arrow(), d = unit(sub(g1, g0)), n = left(d), tip = (v, s) => out.push(line([add(add(v, mul(d, -0.8 * s)), mul(n, 0.3)), v, add(add(v, mul(d, -0.8 * s)), mul(n, -0.3))].map(at), 'grain'));
    if (dist(g0, g1) > 3) { out.push(line([g0, g1].map(at), 'grain')); tip(g0, -1); tip(g1, 1); }
    if (words) {
        const b = box(q.ring()), ring = q.ring(), big = Math.max(0.35, Math.min(0.9, Math.min(...b.size) / 9)), rows = [`${number ? `${number}  ` : ''}${q.name.toUpperCase()}`, counts(q), ...(title ? [title] : []), ...(q.note ? [q.note] : []), `seam allowance ${cm(allow)} cm is in it`];
        // Beside the grain line where there is most room.
        const grid = []; for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const p = [b.lo[0] + b.size[0] * i / 12, b.lo[1] + b.size[1] * j / 12]; if (inside(ring, p)) grid.push([p, Math.min(...ring.map((v) => dist(v, p))) - 0.02 * dist(p, [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2])]); }
        const spot = grid.length ? grid.reduce((x, y) => (y[1] > x[1] ? y : x))[0] : [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2], [x, y] = at(spot), size = b.size[1] < 9 ? Math.min(big, 0.45) : big;
        rows.forEach((s, i) => out.push(text(s, [x, y + (i - (rows.length - 1) / 2) * size * 1.35], i ? size * 0.72 : size, { middle: true, bold: !i })));
    }
    return out;
}

const n3 = (v) => String(+v.toFixed(3));
/** Shapes as SVG elements, in millimetres. */
export function marked(shapes, thick = 1) {
    return shapes.map((s) => {
        if (s.text !== undefined) {
            const [x, y] = s.at, way = s.way || [1, 0];
            let a = Math.atan2(way[1], way[0]) * 180 / Math.PI;
            if (a > 90.1 || a < -89.9) a += a > 0 ? -180 : 180;
            return `<text x="${n3(x * 10)}" y="${n3(y * 10)}" font-size="${n3(s.size * 10)}"${s.bold ? ' font-weight="600"' : ''}${s.middle ? ' text-anchor="middle"' : ''} fill="${s.fill || (s.pen ? PENS[s.pen][1] : '#222')}"${Math.abs(a) > 0.1 ? ` transform="rotate(${n3(a)} ${n3(x * 10)} ${n3(y * 10)})"` : ''}>${escaped(s.text)}</text>`;
        }
        const [, colour, wide, dash] = PENS[s.pen] || PENS.thin;
        return `<path d="M${s.points.map((p) => `${n3(p[0] * 10)} ${n3(p[1] * 10)}`).join('L')}${s.close ? 'Z' : ''}" fill="${s.fill || 'none'}"${s.pen === 'none' ? '' : ` stroke="${s.stroke || colour}" stroke-width="${n3(wide * thick)}" stroke-linejoin="round"`}${dash && !s.solid ? ` stroke-dasharray="${dash.map((v) => n3(v * 10)).join(' ')}"` : ''}${s.opacity ? ` opacity="${s.opacity}"` : ''}/>`;
    }).join('');
}
/** A window of a drawing as an SVG in its real size: `from` its upper left corner, `size` in cm. */
export const svgOf = (shapes, { from = [0, 0], size, title = '', scale = 1, thick = 1 }) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(size[0] * 10 * scale)}mm" height="${n3(size[1] * 10 * scale)}mm" viewBox="${[from[0] * 10, from[1] * 10, size[0] * 10, size[1] * 10].map(n3).join(' ')}" font-family="${escaped(FONT)}" role="img" aria-label="${escaped(title)}"><title>${escaped(title)}</title>${marked(shapes, thick)}</svg>`;

/** Shapes as a DXF of release 12 in millimetres, a layer for each kind of line. */
export function dxfOf(shapes) {
    const out = [], put = (...pairs) => { for (let i = 0; i < pairs.length; i += 2) out.push(String(pairs[i]), typeof pairs[i + 1] === 'number' && !Number.isInteger(pairs[i + 1]) ? pairs[i + 1].toFixed(4) : String(pairs[i + 1])); };
    const layer = (s) => (s.text !== undefined ? 'TEXT' : (PENS[s.pen] || PENS.thin)[0]), layers = [...new Set(shapes.map(layer))], { lo, hi } = boundsOf(shapes), plain = (s) => [...s].map((c) => (c.codePointAt(0) < 128 ? c : `\\U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');
    put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, lo[0] * 10, 20, -hi[1] * 10, 9, '$EXTMAX', 10, hi[0] * 10, 20, -lo[1] * 10, 0, 'ENDSEC');
    put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid', 72, 65, 73, 0, 40, 0, 0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, layers.length);
    for (const l of layers) put(0, 'LAYER', 2, l, 70, 0, 62, DXF_COLOUR[l] || 7, 6, 'CONTINUOUS');
    put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    for (const s of shapes) {
        if (s.text !== undefined) { const a = s.way ? -Math.atan2(s.way[1], s.way[0]) * 180 / Math.PI : 0; put(0, 'TEXT', 8, 'TEXT', 10, s.at[0] * 10, 20, -s.at[1] * 10, 30, 0, 40, s.size * 7.2, 1, plain(s.text), 50, a); if (s.middle) put(72, 1, 11, s.at[0] * 10, 21, -s.at[1] * 10, 31, 0); continue; }
        if (s.pen === 'none') continue;
        put(0, 'POLYLINE', 8, layer(s), 66, 1, 10, 0, 20, 0, 30, 0, 70, s.close ? 1 : 0);
        for (const p of s.points) put(0, 'VERTEX', 8, layer(s), 10, p[0] * 10, 20, -p[1] * 10, 30, 0);
        put(0, 'SEQEND', 8, layer(s));
    }
    put(0, 'ENDSEC', 0, 'EOF');
    return `${out.join('\r\n')}\r\n`;
}

/** SVGs as the pages of one PDF; `size` [width, height] in cm. Its bytes, or the path it was written to. */
export function pdfOf(svgs, { size: [w, h], title, path }) {
    const all = document.createElement('div');
    all.style.cssText = `position:fixed;left:-20000px;top:0;width:${w}cm;background:#fff;`;
    svgs.forEach((s, i) => {
        const page = document.createElement('div');
        page.style.cssText = `width:${w}cm;height:${h - 0.02}cm;overflow:hidden;${i ? 'break-before:page;' : ''}`;
        page.innerHTML = s;
        page.firstElementChild.style.display = 'block';
        all.append(page);
    });
    document.body.append(all);
    try { return bro.pdf.print(all, { size: { width: `${w}cm`, height: `${h}cm` }, margins: 0, title, ...(path ? { path } : {}) }); } finally { all.remove(); }
}

export const PAPERS = { A4: [21, 29.7], letter: [21.59, 27.94], A3: [29.7, 42], A0: [84.1, 118.9] };
const paperOf = (name) => { const s = PAPERS[name]; if (!s) throw new RangeError(`tailor: '${name}' is not a paper: ${Object.keys(PAPERS).join(', ')}`); return s; };
// A square to measure after printing: if it is not 5 cm, the printer has scaled the page.
const square = ([x, y]) => [line([[x, y], [x + 5, y], [x + 5, y + 5], [x, y + 5]], 'cut', { close: true }), text('5 cm × 5 cm', [x + 2.5, y + 2.4], 0.5, { middle: true, bold: true }), text('measure me', [x + 2.5, y + 3.1], 0.38, { middle: true })];

/** All pieces of a pattern laid beside each other: { shapes, size, missing }, y going down from 0. */
export function sheetOf(p, { width, page = 0, pieces = p.real } = {}) {
    const lay = onPaper(p, { width, page, pieces }), shapes = lay.placed.flatMap((q) => drawPiece(q.piece, { to: q.to, allow: p.allow, title: p.name, number: p.real.indexOf(q.piece) + 1 })), high = page ? Math.ceil(lay.length / page - 1e-6) * page : lay.length;
    for (const s of shapes) if (s.points) s.points = s.points.map(([x, y]) => [x, y + high]); else s.at = [s.at[0], s.at[1] + high];
    return { shapes, size: [width, high], missing: lay.missing };
}

/** On sheets of A0 for a copy shop: { pages (SVG), size, missing }. */
export function large(p, { paper = 'A0', margin = 1.5 } = {}) {
    const [w, h] = paperOf(paper), foot = 6, s = sheetOf(p, { width: w - 2 * margin, page: h - 2 * margin - foot }), high = h - 2 * margin - foot, n = Math.round(s.size[1] / high);
    const pages = Array.from({ length: n }, (_, i) => {
        // The first page is what lies lowest: the drawing's lower end.
        const top = s.size[1] - (i + 1) * high, own = shift(s.shapes.filter((q) => within(q, [0, top], [s.size[0], high])), [margin, margin - top]);
        return svgOf([...own, ...square([margin, h - margin - 5]), text(`${p.name}, ${i + 1} of ${n}. Print at 100 %, not fitted to the page. Lengths are in cm.`, [margin + 6, h - margin - 2.3], 0.6)], { size: [w, h], title: `${p.name}, sheet ${i + 1}` });
    });
    return { pages, size: [w, h], missing: s.missing };
}
const shift = (shapes, [x, y]) => shapes.map((s) => (s.points ? { ...s, points: s.points.map((p) => [p[0] + x, p[1] + y]) } : { ...s, at: [s.at[0] + x, s.at[1] + y] }));
const within = (s, [x, y], [w, h], room = 0) => { const { lo, hi } = box(s.points || [[s.at[0] - s.text.length * s.size * 0.4, s.at[1] - s.size], [s.at[0] + s.text.length * s.size * 0.6, s.at[1] + s.size]]); return hi[0] >= x - room && lo[0] <= x + w + room && hi[1] >= y - room && lo[1] <= y + h + room; };
const letters = (i) => (i >= 26 ? letters(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);

/**
 * On pages for a printer at home: { pages (SVG), size, across, down, missing }. The first has a plan and a
 * square to measure. Each other is a tile with a frame; the frames are laid on each other, the
 * same signs meeting. Tiles with nothing on them are left out.
 */
export function tiled(p, { paper = 'A4', margin = 1.2, columns = 0 } = {}) {
    const [w, h] = paperOf(paper), tile = [w - 2 * margin, h - 2 * margin];
    // As many columns as take the fewest pages.
    const tries = (columns ? [columns] : [3, 4, 5, 6]).map((c) => { const s = sheetOf(p, { width: c * tile[0] }); return { ...s, c, rows: Math.max(1, Math.ceil(s.size[1] / tile[1] - 1e-6)) }; }), s = tries.reduce((a, b) => (b.missing.length < a.missing.length || (b.missing.length === a.missing.length && b.c * b.rows < a.c * a.rows) ? b : a)), { c, rows } = s;
    const list = [], name = (i, j) => `${letters(j)}${i + 1}`;
    for (let j = 0; j < rows; j++) for (let i = 0; i < c; i++) { const at = [i * tile[0], j * tile[1]], own = s.shapes.filter((q) => within(q, at, tile)); if (own.some((q) => q.points)) list.push({ i, j, at, own }); }
    const pages = list.map(({ i, j, at, own }, k) => {
        const [x0, y0, x1, y1] = [margin, margin, w - margin, h - margin], frame = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], marks = [line(frame, 'thin', { close: true })];
        // Half a diamond on each side that has a neighbour, with the number of the joint.
        const sign = (v, d, label) => { const t = left(d), a = add(v, mul(t, 0.6)), b = add(v, mul(t, -0.6)), e = add(v, mul(d, 0.6)); marks.push(line([a, e, b], 'help', { close: true })); marks.push(text(label, add(v, add(mul(d, 0.95), [0, 0.12])), 0.3, { middle: true, fill: '#c33' })); };
        const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
        if (i) sign([x0, my], [1, 0], `${name(i - 1, j)}-${name(i, j)}`);
        if (i < c - 1) sign([x1, my], [-1, 0], `${name(i, j)}-${name(i + 1, j)}`);
        if (j) sign([mx, y0], [0, 1], `${name(i, j - 1)}-${name(i, j)}`);
        if (j < rows - 1) sign([mx, y1], [0, -1], `${name(i, j)}-${name(i, j + 1)}`);
        const inner = marked(shift(own, [margin - at[0], margin - at[1]])), clip = `t${k}`;
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(w * 10)}mm" height="${n3(h * 10)}mm" viewBox="0 0 ${n3(w * 10)} ${n3(h * 10)}" font-family="${escaped(FONT)}" role="img" aria-label="tile ${name(i, j)}"><defs><clipPath id="${clip}"><rect x="${n3(x0 * 10)}" y="${n3(y0 * 10)}" width="${n3(tile[0] * 10)}" height="${n3(tile[1] * 10)}"/></clipPath></defs>${marked([text(name(i, j), [x0 + 1.6, y0 + 1.7], 1.3, { middle: true, fill: '#d8d8d8', bold: true })])}<g clip-path="url(#${clip})">${inner}</g>${marked([...marks, text(`${p.name}  ${name(i, j)}  page ${k + 2} of ${list.length + 1}`, [x0, h - margin + 0.6], 0.32)])}</svg>`;
    });
    // The plan of all tiles, small.
    const k = Math.min((w - 2 * margin) / (c * tile[0]), (h - 2 * margin - 13) / (rows * tile[1])), small = (q) => (q.points ? { ...q, points: q.points.map((v) => [margin + v[0] * k, margin + 11 + v[1] * k]) } : q), plan = s.shapes.filter((q) => q.points && (q.pen === 'cut' || q.pen === 'fold')).map(small);
    for (const { i, j } of list) { const [x, y] = [margin + i * tile[0] * k, margin + 11 + j * tile[1] * k], [a, b] = [tile[0] * k, tile[1] * k]; plan.push(line([[x, y], [x + a, y], [x + a, y + b], [x, y + b]], 'thin', { close: true }), text(name(i, j), [x + a / 2, y + b / 2 + 0.2], Math.min(0.8, a / 3), { middle: true, fill: '#999' })); }
    const say = ['Print all pages at 100 %, not fitted to the page, and measure the square.', 'Cut each page along two sides of its frame, the right and the lower.', 'Lay it on the next so that the frames and the red signs meet, and tape it.', `${list.length} tiles, ${c} across and ${rows} down. Lengths are in cm.`];
    pages.unshift(svgOf([text(p.name, [margin, margin + 0.8], 0.9, { bold: true }), ...square([margin, margin + 2]), ...say.map((t, i) => text(t, [margin + 6, margin + 2.8 + i * 0.75], 0.42)), ...plan], { size: [w, h], title: `${p.name}, plan` }));
    return { pages, size: [w, h], across: c, down: rows, tiles: list.map((t) => name(t.i, t.j)), missing: s.missing };
}

/** The pieces on their cloth, the length from left to right: an SVG. */
export function laySvg(lay, { title = '' } = {}) {
    const high = lay.use, long = Math.max(lay.length, 10), side = ([x, y]) => [y, x], shapes = [line([[0, 0], [long, 0], [long, high], [0, high]].map(([x, y]) => [x, y]), 'thin', { close: true, fill: '#f3eee4' })];
    const [rx, ry] = lay.fabric.repeat || [0, 0];
    if (rx > 0.6) for (let x = 0; x <= high; x += rx) shapes.push(line([[0, x], [long, x]], 'thin', { stroke: '#dcc9b0' }));
    if (ry > 0.6) for (let y = 0; y <= long; y += ry) shapes.push(line([[y, 0], [y, high]], 'thin', { stroke: '#dcc9b0' }));
    if (lay.folded) shapes.push(line([[0, 0], [long, 0]], 'fold'), text('fold', [0.5, -0.6], 1.6, { pen: 'fold' }));
    for (const q of lay.placed) {
        const b = box(q.ring.map(side)), arrow = q.piece.arrow().map(q.to).map(side);
        shapes.push(line(q.ring.map(side), 'cut', { close: true, fill: q.once ? '#e6cfc0' : '#cfdce6' }), line(arrow, 'grain'));
        const size = Math.max(1, Math.min(2.6, b.size[0] / (q.name.length * 0.62), b.size[1] * 0.5));
        shapes.push(text(q.name, [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2 + size * 0.35], size, { middle: true }));
        if (q.once) shapes.push(text('cut from one layer', [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2 + size * 1.5], size * 0.65, { middle: true }));
    }
    for (let v = 0; v <= long; v += 50) shapes.push(line([[v, high], [v, high + 1.5]], 'cut'), text(`${v}`, [v + 0.4, high + 2.6], 1.8));
    shapes.push(text(`${title}${title ? ': ' : ''}${lay.fabric.name}, ${cm(lay.width)} cm wide, ${lay.folded ? 'folded along its length' : 'flat, the right side up'}: buy ${lay.buy} cm. ${Math.round(lay.used * 100)} % is used.`, [0, -3.2], 2.2, { bold: true }));
    return svgOf(shapes, { from: [-3, -7], size: [long + 6, high + 12], title: `${title} on the cloth`, scale: Math.min(1, 28 / (long + 6)), thick: 3 });
}

/** Sizes of one pattern inside each other, piece by piece, the way a bought pattern has them: an SVG. `list` of [name, pattern]. */
export function nested(list) {
    const colours = ['#c5281c', '#d98a1f', '#4d8f3a', '#1a7fa8', '#5a4bb0', '#a03a86', '#555'], [, first] = list[list.length - 1], shapes = [];
    let x = 0, high = 0;
    for (const q of first.real) {
        const all = list.map(([, p]) => p.pieces.get(q.name)).map((v, i) => v && v.cut(list[i][1].allow)), b = box(all.filter(Boolean).flat());
        // Each size on the same point: the fold or the middle, and the waist or the nape.
        all.forEach((ring, i) => ring && shapes.push(line(ring.map((v) => [x + v[0] - b.lo[0], b.hi[1] - v[1]]), 'cut', { close: true, stroke: colours[i % colours.length] })));
        shapes.push(text(q.name, [x, b.size[1] + 2.5], 1.8, { bold: true }));
        x += b.size[0] + 5;
        high = Math.max(high, b.size[1] + 5);
    }
    list.forEach(([n], i) => shapes.push(text(n, [i * 14, high + 2], 1.8, { fill: colours[i % colours.length], bold: true })));
    return svgOf(shapes, { from: [-2, -2], size: [Math.max(x, list.length * 14) + 4, high + 7], title: 'sizes' });
}
