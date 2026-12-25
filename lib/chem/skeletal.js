// lib/chem/skeletal.js: a molecule as a skeletal formula.
//
// `drawMolecule(m)` gives { shapes, width, height } in pixels, for `paintMolecule` on a canvas and `moleculeSVG` as a file:
//
//     { t: 'line', a, b, width, stroke }    { t: 'wedge', points, fill }    { t: 'text', x, y, s, size, fill, box, atom }
//     { t: 'spot', x, y, r, fill }       { t: 'path', points, width, stroke }, the curves of spectra
//
// Carbon and its hydrogens go without letters, but for a lone carbon, a charge or an isotope.

import { functionalGroups } from './groups.js';
import { place } from './layout.js';

export const INK = '#22262d', PAPER = '#ffffff', FACE = "'Segoe UI', 'Helvetica Neue', 'DejaVu Sans', sans-serif", GLOW = 'rgba(255, 196, 64, 0.45)';
const COLORS = { O: '#c62121', N: '#2450c8', S: '#96710a', P: '#b8570c', F: '#2a7d3a', Cl: '#2a7d3a', Br: '#8f3518', I: '#6b2a94' };
let ruler = null;
export function widthOf(s, size) { if (!ruler) ruler = document.createElement('canvas').getContext('2d'); ruler.font = `${size}px ${FACE}`; return ruler.measureText(s).width; }

/**
 * `bond` is the length of a bond in pixels, less where `width` or `height` (at most) ask for it; `mark` a list of atoms to set off, or
 * the name of a functional group. `at` gives places of one's own (bonds of length 1, y upward, `at.depth` as `place` gives it) and
 * `wedges` the bonds to be drawn as wedges, as `wedgesOf` gives them.
 */
export function drawMolecule(m, { bond = 34, width = Infinity, height = Infinity, margin = 14, mark = [], at = null, wedges: given = null } = {}) {
    const flat = at || place(m), xs = flat.map((p) => p[0]), ys = flat.map((p) => p[1]), x0 = Math.min(...xs), y1 = Math.max(...ys), w = Math.max(...xs) - x0, h = y1 - Math.min(...ys);
    // Letters need room beyond the outermost atoms.
    const scale = Math.max(6, Math.min(bond, (width - 2 * margin) / (w + 1.1), (height - 2 * margin) / (h + 0.7))), size = Math.max(7, scale * 0.44), px = flat.map(([x, y]) => [(x - x0) * scale, (y1 - y) * scale]);
    const labels = m.atoms.map((a) => labelOf(m, a, px, size)), shapes = [], thin = Math.max(1, scale * 0.045);
    const marked = typeof mark === 'string' ? functionalGroups(m).filter((g) => g.name === mark).flatMap((g) => g.atoms) : mark;
    for (const i of new Set(marked)) shapes.push({ t: 'spot', x: px[i][0], y: px[i][1], r: scale * 0.42, fill: GLOW });
    const wedges = given || wedgesOf(m, flat);
    for (const b of m.bonds) { const own = []; bondShapes(m, b, px, labels, scale, thin, wedges.get(b.i), own); shapes.push(...(flat.depth && flat.depth.length && !wedges.has(b.i) ? behind(m, b, own, px, flat.depth, scale) : own)); }
    for (const l of labels) if (l) shapes.push(...l.runs);
    // The edges of what is drawn, letters and all.
    const box = [Infinity, Infinity, -Infinity, -Infinity], take = (x, y) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); };
    for (const p of px) take(...p);
    for (const s of shapes) { if (s.t === 'text') { take(s.box[0], s.box[1]); take(s.box[2], s.box[3]); } else if (s.t === 'spot') { take(s.x - s.r, s.y - s.r); take(s.x + s.r, s.y + s.r); } else for (const p of s.points || [s.a, s.b]) take(...p); }
    const dx = margin - box[0], dy = margin - box[1], go = (p) => [p[0] + dx, p[1] + dy];
    for (const s of shapes) {
        if (s.a) { s.a = go(s.a); s.b = go(s.b); } else if (s.points) s.points = s.points.map(go); else { s.x += dx; s.y += dy; }
        if (s.box) s.box = [...go(s.box.slice(0, 2)), ...go(s.box.slice(2))];
    }
    return { shapes, width: Math.ceil(box[2] - box[0] + 2 * margin), height: Math.ceil(box[3] - box[1] + 2 * margin), atoms: px.map(go) };
}

/** The letters of an atom and the boxes they fill; null for a corner without letters. */
function labelOf(m, a, px, size) {
    const near = m.near[a.i];
    if (a.el === 'C' && near.length && !a.charge && !a.iso) return null;
    const [x, y] = px[a.i], dirs = near.map(({ to }) => Math.atan2(y - px[to][1], px[to][0] - x)), small = size * 0.7, fill = COLORS[a.el] || INK, runs = [], high = size * 0.72;
    const text = (s, sz, left, base) => { const w = widthOf(s, sz), run = { t: 'text', x: left, y: base, s, size: sz, fill, atom: a.i, box: [left, base - sz * 0.74, left + w, base + sz * 0.04] }; runs.push(run); return left + w; };
    const w = widthOf(a.el, size), base = y + high / 2;
    let end = text(a.el, size, x - w / 2, base), start = x - w / 2;
    const clear = (t) => (dirs.length ? Math.min(...dirs.map((d) => Math.abs(Math.atan2(Math.sin(d - t), Math.cos(d - t))))) : Math.PI);
    if (a.h) {
        const sides = [[0, 0.02], [Math.PI, 0], ...(near.length > 1 ? [[Math.PI / 2, -0.3], [-Math.PI / 2, -0.3]] : [])].map(([t, liking]) => ({ t, c: Math.min(clear(t), 2) + liking })).sort((p, q) => q.c - p.c), [{ t }] = sides, n = a.h > 1 ? String(a.h) : '', wide = widthOf('H', size) + (n ? widthOf(n, small) : 0);
        if (t === 0) { end = text('H', size, end, base); if (n) end = text(n, small, end, base + size * 0.2); } else if (t === Math.PI) { start -= wide; const e = text('H', size, start, base); if (n) text(n, small, e, base + size * 0.2); } else { const b = t > 0 ? base - size * 0.86 : base + size * 0.86, e = text('H', size, x - widthOf('H', size) / 2, b); if (n) text(n, small, e, b + size * 0.2); }
    }
    if (a.charge) text(`${Math.abs(a.charge) > 1 ? Math.abs(a.charge) : ''}${a.charge > 0 ? '+' : '\u2212'}`, small, end, base - size * 0.42);
    if (a.iso) text(String(a.iso), small, start - widthOf(String(a.iso), small), base - size * 0.42);
    return { runs };
}

/** How far along a-b one comes before leaving the boxes that hold a, or 0. */
function leaves(a, b, label, rim) {
    let t = 0;
    for (const { box: [x0, y0, x1, y1] } of label.runs) {
        const d = [b[0] - a[0], b[1] - a[1]];
        let from = 0, to = 1;
        for (const [p, q] of [[-d[0], a[0] - x0 + rim], [d[0], x1 + rim - a[0]], [-d[1], a[1] - y0 + rim], [d[1], y1 + rim - a[1]]]) { if (!p) { if (q < 0) to = -1; continue; } if (p < 0) from = Math.max(from, q / p); else to = Math.min(to, q / p); }
        if (to > from) t = Math.max(t, to);
    }
    return Math.min(0.45, t);
}

function bondShapes(m, b, px, labels, scale, thin, wedge, out) {
    const p = px[b.a], q = px[b.b], n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / n, (q[1] - p[1]) / n], v = [-u[1], u[0]], rim = Math.max(1.5, scale * 0.06);
    const cut = [labels[b.a] ? leaves(p, q, labels[b.a], rim) * n : 0, labels[b.b] ? leaves(q, p, labels[b.b], rim) * n : 0];
    const at = (s, side) => [p[0] + u[0] * s + v[0] * side, p[1] + u[1] * s + v[1] * side], line = (side, trimA = 0, trimB = 0) => out.push({ t: 'line', a: at(Math.max(cut[0], trimA), side), b: at(n - Math.max(cut[1], trimB), side), width: thin, stroke: INK, bond: b.i });
    if (wedge) {
        // Narrow at the centre it tells of.
        const back = wedge.from === b.b, s0 = back ? n - cut[1] : cut[0], s1 = back ? cut[0] : n - cut[1], half = scale * 0.11;
        if (wedge.up) out.push({ t: 'wedge', points: [at(s0, 0), at(s1, half), at(s1, -half)], fill: INK, bond: b.i });
        else { const k = Math.max(4, Math.round(Math.abs(s1 - s0) / (scale * 0.11))); for (let i = 1; i <= k; i++) { const s = s0 + (s1 - s0) * i / k, r = half * i / k; out.push({ t: 'line', a: at(s, r), b: at(s, -r), width: thin, stroke: INK, bond: b.i }); } }
        return;
    }
    const gap = scale * 0.17;
    if (b.order === 1) line(0);
    if (b.order === 3) { line(0); line(gap); line(-gap); }
    if (b.order === 4) for (const k of [-1.5, -0.5, 0.5, 1.5]) line(k * gap * 0.8);
    if (b.order !== 2) return;
    const rings = m.rings.filter((r) => r.includes(b.a) && r.includes(b.b)).sort((x, y) => y.every((i) => m.atoms[i].aromatic) - x.every((i) => m.atoms[i].aromatic) || x.length - y.length), on = (o) => (o[0] - p[0]) * v[0] + (o[1] - p[1]) * v[1];
    let side = 0;
    if (rings.length) side = rings[0].reduce((s, i) => s + on(px[i]), 0);
    else if (m.near[b.a].length > 1 && m.near[b.b].length > 1 && m.near[b.a].every((x) => x.to === b.b || x.bond.order === 1) && m.near[b.b].every((x) => x.to === b.a || x.bond.order === 1)) side = [...m.near[b.a], ...m.near[b.b]].reduce((s, x) => s + (Math.abs(on(px[x.to])) < 0.1 * scale ? 0 : Math.sign(on(px[x.to]))), 0) || 1;
    if (!side) { line(gap / 2); line(-gap / 2); return; }
    line(0);
    line(Math.sign(side) * gap, m.near[b.a].length > 1 ? gap * 0.65 : 0, m.near[b.b].length > 1 ? gap * 0.65 : 0);
}

/** The lines of a bond, open where another passes in front of it. */
function behind(m, b, lines, px, depth, scale) {
    const at = (p, q, t) => [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
    let out = lines;
    for (const c of m.bonds) {
        if ([c.a, c.b].some((i) => i === b.a || i === b.b) || [b.a, b.b, c.a, c.b].some((i) => depth[i] === undefined)) continue;
        out = out.flatMap((s) => {
            const [p, q, r] = [px[c.a], px[c.b], [s.b[0] - s.a[0], s.b[1] - s.a[1]]], d = [q[0] - p[0], q[1] - p[1]], det = r[0] * d[1] - r[1] * d[0];
            if (Math.abs(det) < 1e-6) return [s];
            const o = [p[0] - s.a[0], p[1] - s.a[1]], t = (o[0] * d[1] - o[1] * d[0]) / det, u = (o[0] * r[1] - o[1] * r[0]) / det;
            if (t <= 0 || t >= 1 || u <= 0 || u >= 1 || depth[b.a] + t * (depth[b.b] - depth[b.a]) >= depth[c.a] + u * (depth[c.b] - depth[c.a])) return [s];
            // As wide as leaves the same room beside the front bond at any angle.
            const n = Math.hypot(...r), half = 0.12 * scale * Math.hypot(...d) / Math.abs(det);
            return [[0, t - half], [t + half, 1]].filter(([x, y]) => (y - x) * n > 0.04 * scale).map(([x, y]) => ({ ...s, a: at(s.a, s.b, x), b: at(s.a, s.b, y) }));
        });
    }
    return out;
}

/** For each centre with a hand that no perspective shows, the bond that tells it: bond -> { from, up }. */
export function wedgesOf(m, pos) {
    const out = new Map();
    for (const c of m.atoms) {
        if (!c.turn || (pos.told && pos.told.has(c.i)) || c.order.length !== 4 || c.order.filter((x) => x < 0).length > 1) continue;
        const pick = m.near[c.i].filter((n) => n.bond.order === 1 && !out.has(n.bond.i)).map((n) => ({ ...n, cost: (m.inRing(n.bond) ? 4 : 0) + (m.atoms[n.to].turn ? 3 : 0) + (m.near[n.to].length > 1 ? 1 : 0) + (m.atoms[n.to].el === 'H' ? -2 : 0) })).sort((a, b) => a.cost - b.cost)[0];
        if (!pick) continue;
        const o = pos[c.i], dirs = c.order.map((x) => (x < 0 ? null : [pos[x][0] - o[0], pos[x][1] - o[1], x === pick.to ? 1 : 0])), rest = dirs.filter(Boolean).reduce((s, d) => [s[0] + d[0], s[1] + d[1]], [0, 0]);
        const [p, a, b, d] = dirs.map((x) => x || [-0.3 * rest[0], -0.3 * rest[1], -1]), [e, f, g] = [a, b, d].map((x) => [x[0] - p[0], x[1] - p[1], x[2] - p[2]]);
        const det = e[0] * (f[1] * g[2] - f[2] * g[1]) - e[1] * (f[0] * g[2] - f[2] * g[0]) + e[2] * (f[0] * g[1] - f[1] * g[0]);
        // Below 0: seen from the first of them, the others go round against the clock, which is '@'.
        out.set(pick.bond.i, { from: c.i, up: det < 0 === (c.turn === '@') });
    }
    return out;
}

/** Draws on a 2D context; `scale` pixels to each of the drawing's when it makes the canvas itself. */
export function paintMolecule(c, { shapes }) {
    c.lineCap = 'round'; c.lineJoin = 'round'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    for (const s of shapes) {
        if (s.t === 'text') { c.font = `${s.size}px ${FACE}`; c.fillStyle = s.fill; c.fillText(s.s, s.x, s.y); continue; }
        c.beginPath();
        if (s.t === 'line') { c.moveTo(...s.a); c.lineTo(...s.b); c.strokeStyle = s.stroke; c.lineWidth = s.width; c.stroke(); continue; }
        if (s.t === 'path') { s.points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.strokeStyle = s.stroke; c.lineWidth = s.width; c.stroke(); continue; }
        if (s.t === 'spot') c.arc(s.x, s.y, s.r, 0, 2 * Math.PI); else { s.points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); }
        c.fillStyle = s.fill; c.fill();
    }
}
export function moleculeCanvas(drawing, scale = 1, canvas = document.createElement('canvas')) {
    const c = canvas.getContext('2d');
    canvas.width = Math.round(drawing.width * scale); canvas.height = Math.round(drawing.height * scale);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.fillStyle = PAPER; c.fillRect(0, 0, drawing.width, drawing.height);
    paintMolecule(c, drawing);
    return canvas;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), n2 = (x) => String(Number(x.toFixed(2)));
export function moleculeSVG({ shapes, width, height }, title = '') {
    const out = shapes.map((s) => (s.t === 'text' ? `<text x="${n2(s.x)}" y="${n2(s.y)}" font-size="${n2(s.size)}" fill="${s.fill}">${esc(s.s)}</text>` : s.t === 'line' ? `<path d="M${s.a.map(n2).join(' ')}L${s.b.map(n2).join(' ')}" stroke="${s.stroke}" stroke-width="${n2(s.width)}"/>`
        : s.t === 'path' ? `<path d="M${s.points.map((p) => p.map(n2).join(' ')).join('L')}" stroke="${s.stroke}" stroke-width="${n2(s.width)}"/>`
        : s.t === 'spot' ? `<circle cx="${n2(s.x)}" cy="${n2(s.y)}" r="${n2(s.r)}" fill="${s.fill}"/>` : `<path d="M${s.points.map((p) => p.map(n2).join(' ')).join('L')}Z" fill="${s.fill}"/>`));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" font-family="${esc(FACE)}" stroke-linecap="round" fill="none">${title ? `<title>${esc(title)}</title>` : ''}<rect width="${width}" height="${height}" fill="${PAPER}"/>${out.join('')}</svg>`;
}
/** How much of the bonds runs through letters, in pixels, and how many atoms' letters lie on another's. For tests. */
export function drawingFaults({ shapes }) {
    const texts = shapes.filter((s) => s.t === 'text');
    let crossed = 0, stacked = 0;
    for (const { box } of texts) for (const s of shapes) if (s.t === 'line') for (let i = 0; i < 40; i++) { const t = (i + 0.5) / 40, x = s.a[0] + t * (s.b[0] - s.a[0]), y = s.a[1] + t * (s.b[1] - s.a[1]); if (x > box[0] && x < box[2] && y > box[1] && y < box[3]) crossed += Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 40; }
    texts.forEach((a, i) => { for (const b of texts.slice(0, i)) if (a.atom !== b.atom && Math.min(a.box[2], b.box[2]) > Math.max(a.box[0], b.box[0]) && Math.min(a.box[3], b.box[3]) > Math.max(a.box[1], b.box[1])) stacked++; });
    return { crossed, stacked };
}
