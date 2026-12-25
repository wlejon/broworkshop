// lib/assembly/drawings.js — numbers in circles on a bro.cad drawing, the bill as a table on
// it, and the sheets of a machine: whole, drawn apart, and step by step.

import { add, dot, len, place, sub } from '../mechanism/pose.js';
import { solidAt } from '../mechanism/machine.js';

const STEPS = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01], R = 4.2;
const r2 = (v) => String(Math.round(v * 100) / 100 || 0);
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const line = (a, b, more = '') => `<path fill="none" stroke="#000" stroke-width="0.18"${more} d="M${r2(a[0])} ${r2(a[1])} L${r2(b[0])} ${r2(b[1])}"/>`;
const text = (p, s, { size = 3.5, anchor = 'middle', bold = false } = {}) => `<text x="${r2(p[0])}" y="${r2(p[1])}" font-family="sans-serif" fill="#000" font-size="${size}" text-anchor="${anchor}"${bold ? ' font-weight="bold"' : ''}>${xml(s)}</text>`;

// What is drawn over a sheet: its svg() has it, and so its pdf() and write().
function over(drawing, pieces) {
    if (!drawing.over) {
        const plain = drawing.svg.bind(drawing);
        drawing.over = [];
        drawing.svg = () => plain().replace(/<\/svg>\s*$/, `${drawing.over.join('\n')}\n</svg>\n`);
    }
    drawing.over.push(...pieces);
    return drawing;
}
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

/**
 * Numbers in circles beside a view, each with a line to a place of the solid:
 * `marks` is [{ number, at: [x, y, z] }]. They stand in a column on each side of the view,
 * and their lines do not cross. Works on any CadDrawing, and gives it back.
 */
export function balloons(drawing, view, marks, { gap = 12 } = {}) {
    const all = marks.map((m) => ({ number: m.number, p: view.place(m.at) })), [w, h] = view.size, out = [], [cx, cy] = view.at;
    // Shared out by the side they are nearer to, neither column with more than it has room for.
    const room = Math.max(1, Math.floor(Math.min(drawing.size[1] - 40, Math.max(h, all.length * R * 1.3)) / (2.4 * R)));
    all.sort((a, b) => a.p[0] - b.p[0]);
    let split = all.findIndex((m) => m.p[0] >= cx);
    if (split < 0) split = all.length;
    split = Math.min(room, Math.max(all.length - room, split));
    for (const [mine, s] of [[all.slice(0, split), -1], [all.slice(split), 1]]) {
        const x = cx + s * (w / 2 + gap), step = Math.max(2.4 * R, Math.min(18, h / Math.max(1, mine.length)));
        const top = Math.min(Math.max(20, cy - step * (mine.length - 1) / 2), Math.max(20, drawing.size[1] - 45 - step * (mine.length - 1)));
        mine.sort((a, b) => a.p[1] - b.p[1]);
        const spot = (i) => [x, top + i * step];
        // Two whose lines cross change places, until none do.
        for (let go = true, n = 0; go && n < 50; n++) { go = false; for (let i = 0; i < mine.length; i++) for (let k = i + 1; k < mine.length; k++) if (crosses(mine[i].p, spot(i), mine[k].p, spot(k))) { [mine[i], mine[k]] = [mine[k], mine[i]]; go = true; } }
        mine.forEach((m, i) => {
            const c = spot(i), d = Math.hypot(m.p[0] - c[0], m.p[1] - c[1]) || 1, edge = [c[0] + (m.p[0] - c[0]) * R / d, c[1] + (m.p[1] - c[1]) * R / d];
            out.push(line(edge, m.p), `<circle cx="${r2(m.p[0])}" cy="${r2(m.p[1])}" r="0.6" fill="#000"/>`, `<circle cx="${r2(c[0])}" cy="${r2(c[1])}" r="${R}" fill="#fff" stroke="#000" stroke-width="0.3"/>`, text([c[0], c[1] + 1.25], m.number));
        });
    }
    return over(drawing, out);
}

/** A bill's rows as a table with its upper right corner at a place of a sheet. */
export function table(drawing, rows, { at = [drawing.size[0] - 12, 12], size = 2.8 } = {}) {
    const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s), cells = [['', '', 'part', 'what', 'kg'], ...rows.map((r) => [String(r.item), String(r.count), cut(r.name, 26), cut(r.note || r.material || '', 34), r.all < 0.0995 ? r.all.toFixed(3) : r.all.toFixed(2)])];
    const wide = cells[0].map((_, i) => Math.max(...cells.map((c) => c[i].length)) * size * 0.56 + 3), all = wide.reduce((a, b) => a + b, 0), high = size * 1.75, x0 = at[0] - all, out = [`<rect x="${r2(x0)}" y="${r2(at[1])}" width="${r2(all)}" height="${r2(high * cells.length)}" fill="#fff" stroke="#000" stroke-width="0.25"/>`];
    cells.forEach((c, i) => {
        let x = x0;
        const y = at[1] + high * i;
        if (i) out.push(line([x0, y], [at[0], y]));
        c.forEach((s, k) => { if (s) out.push(text([k === 4 || k < 2 ? x + wide[k] - 1.5 : x + 1.5, y + high * 0.7], s, { size, anchor: k === 4 || k < 2 ? 'end' : 'start', bold: !i })); x += wide[k]; });
    });
    over(drawing, out);
    return { width: all, height: high * cells.length };
}

// How much of a sheet's width a table of rows takes.
const tableWidth = (rows) => Math.min(150, 45 + 1.6 * (Math.min(26, Math.max(...rows.map((r) => r.name.length))) + Math.min(34, Math.max(...rows.map((r) => (r.note || r.material || '').length)))));
const fitted = (view, w, h) => { const [a, b] = view.size.map((v) => v / view.scale), fit = Math.min(w / a, h / b); return STEPS.find((s) => s <= fit) || fit; };

// A place on a part that is seen: of its edges' middles, the one nearest to the eye.
function spotOn(solid, view) {
    const n = view.plane.normal, mid = solid.bounds.min.map((v, i) => (v + solid.bounds.max[i]) / 2);
    let best = mid, far = -Infinity;
    for (const e of solid.edges()) { const v = dot(sub(e.mid, mid), n) - 0.5 * len(sub(e.mid, mid)); if (v > far) { far = v; best = e.mid; } }
    return best;
}
const joined = (solids) => (solids.length > 1 ? bro.cad.union(...solids) : solids[0]);

// One of each row to be numbered, the first that is drawn.
const numbered = (rows, drawn, view) => rows.map((r) => { const n = r.names.find((k) => drawn.has(k)); return n && { number: r.item, at: spotOn(drawn.get(n), view) }; }).filter(Boolean);

/** See Assembly.drawing. */
export function overview(asm, { sheet = 'A3', views = ['front', 'right', 'iso'], title = asm.name } = {}) {
    const drawn = new Map(asm.placed().map((p) => [p.name, p.solid])), rows = asm.bill().rows, d = bro.cad.drawing(joined([...drawn.values()]), { sheet, title: { name: title, material: `${asm.bill().mass.toFixed(2)} kg` }, scale: 1 });
    const [W, H] = d.size, wide = tableWidth(rows), room = W - wide - 45, last = views.length - 1;
    // The last view has the numbers and the larger part of the sheet; the others stand in a row under it.
    const high = views.length > 1 ? (H - 60) * 0.58 : H - 70, big = d.view(views[last], { hidden: false, scale: 1 });
    big.scale = fitted(big, room - 45, high - 10);
    big.at = [20 + room / 2, 15 + high / 2];
    const small = views.slice(0, last).map((v) => d.view(v, { hidden: false, scale: 1 }));
    if (small.length) {
        const each = room / small.length, tall = H - 60 - high - 12, s = Math.min(...small.map((v) => fitted(v, each - 30, tall - 12)));
        small.forEach((v, i) => { v.scale = s; v.at = [20 + each * (i + 0.5), 20 + high + tall / 2]; });
        // The size over all, once for each direction.
        const { min, max } = asm.placed().reduce((b, p) => ({ min: b.min.map((v, i) => Math.min(v, p.solid.bounds.min[i])), max: b.max.map((v, i) => Math.max(v, p.solid.bounds.max[i])) }), { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
        const front = small[views.indexOf('front')], right = small[views.indexOf('right')];
        if (front) { d.dimension(front, [min[0], min[1], min[2]], [max[0], min[1], min[2]], { along: 'x', offset: 8 }); d.dimension(front, [min[0], min[1], min[2]], [min[0], min[1], max[2]], { along: 'y', offset: 8 }); }
        if (right) d.dimension(right, [max[0], min[1], min[2]], [max[0], max[1], min[2]], { along: 'x', offset: 8 });
    }
    d.scale = big.scale;
    balloons(d, big, numbered(rows, drawn, big));
    table(d, rows);
    return d;
}

function boxOf(solid) { const { min, max } = solid.bounds; return { lo: min.slice(), hi: max.slice() }; }
/**
 * How far each part is drawn from its place: along the way it comes out, together with what
 * it sits on, until it is clear of what is drawn already: { part: [x, y, z] }. `steps`
 * are an order's; `still` stay where they are.
 */
export function shiftsOf(asm, plan, { gap = 8, steps = plan.steps, still = [plan.first] } = {}) {
    const { poses } = asm.assemble().state, out = {}, there = [];
    const lay = (name, shift) => { const b = boxOf(solidAt(asm.get(name).solid, poses[name])); out[name] = shift; there.push({ lo: add(b.lo, shift), hi: add(b.hi, shift) }); };
    still.forEach((n) => lay(n, [0, 0, 0]));
    for (const s of steps) for (const name of s.parts) {
        if (out[name]) continue;
        const p = asm.get(name), way = s.ways[name] || [0, 0, 1], own = boxOf(solidAt(p.solid, poses[name]));
        const mate = asm.mates.find((m) => m.a && ((m.a.part === name && out[m.b.part]) || (m.b.part === name && out[m.a.part]))), on = p.rides && out[p.rides] ? p.rides : mate && (mate.a.part === name ? mate.b.part : mate.a.part);
        let shift = on ? out[on].slice() : [0, 0, 0];
        for (let round = 0; round <= there.length; round++) {
            const lo = add(own.lo, shift), hi = add(own.hi, shift);
            let more = 0;
            for (const b of there) {
                if ([0, 1, 2].some((i) => lo[i] >= b.hi[i] + gap * 0.99 || hi[i] <= b.lo[i] - gap * 0.99)) continue;
                more = Math.max(more, Math.min(...[0, 1, 2].map((i) => (way[i] > 1e-6 ? (b.hi[i] + gap - lo[i]) / way[i] : way[i] < -1e-6 ? (b.lo[i] - gap - hi[i]) / way[i] : Infinity))));
            }
            if (!(more > 1e-9)) break;
            shift = add(shift, way, more);
        }
        lay(name, shift);
    }
    return out;
}

// One slanted view with what is moved, the ways back drawn thin, numbers and the rows it shows.
function apartSheet(asm, shifts, names, marked, { sheet, view, title, words }) {
    const { poses } = asm.assemble().state, drawn = new Map(names.map((n) => [n, solidAt(asm.get(n).solid, { q: poses[n].q, p: add(poses[n].p, shifts[n] || [0, 0, 0]) })])), d = bro.cad.drawing(joined([...drawn.values()]), { sheet, title: { name: title }, scale: 1 });
    const rows = asm.bill().rows.filter((r) => r.names.some((n) => marked.includes(n))).map((r) => { const own = r.names.filter((n) => marked.includes(n)); return { ...r, count: own.length, all: r.mass * own.length, names: own }; });
    const v = d.view(view, { hidden: false, scale: 1 }), [W, H] = d.size, room = W - tableWidth(rows) - 40, high = H - 70;
    v.scale = d.scale = fitted(v, room - 40, high);
    v.at = [20 + room / 2, 15 + high / 2];
    const ways = [];
    for (const n of marked) {
        const s = shifts[n];
        if (!s || len(s) < 1) continue;
        const { min, max } = asm.get(n).solid.bounds, mid = place(poses[n], min.map((a, i) => (a + max[i]) / 2));
        ways.push(line(v.place(mid), v.place(add(mid, s)), ' stroke-dasharray="4 1 1 1"'));
    }
    over(d, ways);
    balloons(d, v, numbered(rows, drawn, v));
    table(d, rows);
    // The words, in lines as long as the sheet has room for beside the title.
    if (words) {
        const long = Math.floor((W - 160) / 1.9), lines = [''];
        for (const w of words.split(' ')) { if ((lines[lines.length - 1] + w).length > long) lines.push(''); lines[lines.length - 1] += `${w} `; }
        over(d, lines.map((s, i) => text([20, H - 42 + i * 5.5], s.trim(), { anchor: 'start', size: 3.8 })));
    }
    return d;
}

/** See Assembly.exploded. */
export function exploded(asm, { sheet = 'A3', view = 'iso', gap = 8, title = `${asm.name}, drawn apart` } = {}) {
    const plan = asm.order(), names = [...asm.parts.values()].filter((p) => p.solid).map((p) => p.name);
    return apartSheet(asm, shiftsOf(asm, plan, { gap }), names, names, { sheet, view, title });
}

/** See Assembly.sheets. */
export function stepSheets(asm, { sheet = 'A3', view = 'iso', gap = 8, title = asm.name } = {}) {
    const plan = asm.order();
    return plan.steps.map((s) => {
        const names = [...s.there, ...s.parts], shifts = shiftsOf(asm, plan, { gap, steps: s.piece ? [] : [s], still: s.piece ? names : s.there });
        // A piece made beforehand comes as it is, all of it the same way.
        if (s.piece) { const together = pieceShift(asm, s, gap); for (const n of s.parts) shifts[n] = together; }
        return apartSheet(asm, shifts, names, s.there.length === 1 && !s.piece ? names : s.parts, { sheet, view, title: `${title}, step ${s.number} of ${plan.steps.length}`, words: s.text });
    });
}
function pieceShift(asm, s, gap) {
    const { poses } = asm.assemble().state, way = Object.values(s.ways)[0], ends = (names, k) => Math[k > 0 ? 'max' : 'min'](...names.map((n) => { const b = boxOf(solidAt(asm.get(n).solid, poses[n])); return [0, 1, 2].reduce((t, i) => t + way[i] * ((way[i] > 0) === (k > 0) ? b.hi[i] : b.lo[i]), 0); }));
    const away = ends(s.there, 1) - ends(s.parts, -1) + gap;
    return away > 0 ? way.map((v) => v * away) : way.map((v) => v * gap);
}
