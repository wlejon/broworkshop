// lib/diagram/check.js — the faults a reader would find in a drawn diagram, as
// data: what is wrong, where, between which things, and what to do about it.
//
//   for (const f of d.check()) print(f.severity, f.what, f.where, f.remedy);
//
// 'error' is what cannot be read or misleads, 'warning' what is likely to,
// 'note' what is worth knowing. The list has `ok` (nothing worse than a note),
// `text` (a line each) and `counts` ({ crossings, bends, overlaps }).

import { alongside, boxOf, crossing, depth, dist, flatten, grow, inBox, inPolygon, lengthOf, through } from "./geometry.js";
import { HEADS, penOf } from "./render.js";
import { SHAPES, outlineOf } from "./shapes.js";
import { widthOf } from "./text.js";
import { contrast, paintOf } from "./theme.js";

const RANK = { error: 0, warning: 1, note: 2 };
const place = (b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });
const quote = (t) => `"${String(t).replace(/\s+/g, ' ').slice(0, 40)}"`;
const both = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y }; };
const BOXY = new Set(['box', 'rect', 'table', 'pill', 'note', 'text', 'subroutine', 'bar', 'person', 'document']);

/** How much of a polyline runs inside a node's own outline, its rim not counted. */
function insideNode(poly, n) {
    const l = inBox(poly, grow(n, -2));
    if (l < 1 || BOXY.has(n.shape)) return l;
    const o = outlineOf(n);
    let sum = 0;
    for (let i = 1; i < poly.length; i++) {
        const [a, b] = [poly[i - 1], poly[i]], m = dist(a, b), k = Math.ceil(m / 2);
        if (!through(a, b, n)) continue;
        for (let q = 0; q < k; q++) { const t = (q + 0.5) / k, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (inPolygon(o, x + (x - n.x - n.w / 2) * 0.06, y + (y - n.y - n.h / 2) * 0.06)) sum += m / k; }
    }
    return sum;
}

/** Looks through a scene. `width` is how wide it will be shown, where that is less than it is. */
export function check(s, theme, { problems = [], width = 0, chain = () => [], type = 'flow' } = {}) {
    const out = [], fault = (kind, severity, what, where, ids, remedy) => out.push({ fault: kind, severity, what, where: where && place(where), ids, remedy }), counts = { crossings: 0, bends: 0, overlaps: 0 };
    for (const p of new Map(problems.map((q) => [q.what, q])).values()) fault('spec', p.severity || 'warning', p.what, null, [], p.remedy || '');
    const lines = s.edges.filter((e) => e.pts.length > 1).map((e) => { const poly = flatten(e); return { e, poly, box: grow(boxOf(poly), 1) }; }), name = (e) => `${e.from} -> ${e.to}`;
    nodes(s, chain, fault, counts);
    texts(s, lines, name, fault, counts);
    ways(s, lines, name, fault, counts, type);
    colours(s, theme, fault);
    const all = [...s.nodes, ...s.groups, ...s.edges.flatMap((e) => e.labels), ...lines.map((l) => l.box)];
    for (const b of all) if (b.x < -0.5 || b.y < -0.5 || b.x + b.w > s.width + 0.5 || b.y + b.h > s.height + 0.5) { fault('outside', 'error', 'Something runs off the diagram.', b, b.id ? [b.id] : [], 'Report this: the size should have held it.'); break; }
    const long = s.width / Math.max(1, s.height), k = width ? Math.min(1, width / s.width) : 1;
    if (s.nodes.length > 5 && (long > 7 || long < 1 / 7)) fault('shape', 'note', `The diagram is ${s.width} by ${s.height} px, a strip.`, null, [], `Set direction: '${long > 1 ? 'down' : 'right'}', or part it into groups.`);
    const least = Math.min(...s.nodes.filter((n) => n.n.text).map((n) => n.n.text.size), Infinity) * k;
    if (least < 8) fault('small', 'warning', `Shown ${width} px wide, its names are ${least.toFixed(1)} px high.`, null, [], 'Show it larger, show a part of it, or make a diagram for each part.');
    const lone = s.edges.length ? s.nodes.filter((n) => !n.note && !['timeline', 'gantt', 'pack', 'sequence'].includes(type) && !s.edges.some((e) => e.from === n.id || e.to === n.id) && !s.edges.some((e) => chain(n.id).includes(e.from) || chain(n.id).includes(e.to))) : [];
    if (lone.length) fault('lone', 'note', `Nothing leads to or from ${lone.slice(0, 6).map((n) => quote(n.id)).join(', ')}${lone.length > 6 ? ` and ${lone.length - 6} more` : ''}.`, lone[0], lone.map((n) => n.id), 'Join them, or leave them out, if that is not meant.');
    out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
    const hide = (key, value) => Object.defineProperty(out, key, { value, enumerable: false });
    hide('ok', !out.some((f) => f.severity !== 'note')); hide('counts', counts);
    hide('text', out.length ? out.map((f) => `${f.severity}: ${f.what}${f.where ? ` At ${f.where.x}, ${f.where.y} (${f.where.w} by ${f.where.h}).` : ''} ${f.remedy}`.trim()).join('\n') : 'No faults found.');
    return out;
}

function nodes(s, chain, fault, counts) {
    const list = s.nodes.slice().sort((a, b) => a.x - b.x);
    list.forEach((a, i) => {
        for (let j = i + 1; j < list.length && list[j].x < a.x + a.w; j++) {
            const b = list[j], d = depth(a, b);
            if (d <= 1) continue;
            counts.overlaps++;
            fault('node-overlap', 'error', `${quote(a.id)} and ${quote(b.id)} lie over each other by ${d.toFixed(0)} px.`, both(a, b), [a.id, b.id], a.pinned || b.pinned ? 'Move one of them away, or call relayout().' : 'Call relayout().');
        }
        const n = a.n, t = n.text, S = SHAPES[a.shape];
        if (n.shape === 'table') {
            const wide = Math.max(0, ...n.rows.map((r) => r.cells.reduce((m, c, k) => Math.max(m, n.colX[k] + widthOf(c, n.cellSize)), 0)));
            if (wide > a.w + 0.5 || n.headH + n.rows.length * n.rowH > a.h + 1.5) fault('label-clipped', 'error', `The rows of ${quote(a.id)} do not fit it.`, a, [a.id], 'Leave out its `width` and `height`.');
        } else if (t && a.shape !== 'text' && a.shape !== 'person') {
            const w = Math.max(t.w, n.sub ? n.sub.w : 0), h = t.h + (n.sub ? n.sub.h + 1 : 0), cx = a.w / 2, cy = a.h / 2 + (S.lift ? S.lift(a.h) * a.h : 0), o = S.outline(a.w, a.h);
            // Half the room between lines stands above and below the letters.
            if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([u, v]) => !inPolygon(o, cx + u * (w / 2 - 1), cy + v * (h / 2 - 2.5)))) fault('label-clipped', 'error', `${quote(n.label)} does not fit its ${a.shape}.`, a, [a.id], 'Leave out `width` and `height`, or shorten it.');
        }
    });
    for (const g of s.groups) {
        for (const n of s.nodes) if (depth(g, n) > 1 && !chain(n.id).includes(g.id)) fault('foreign', 'error', `${quote(n.id)} lies on group ${quote(g.id)}, to which it does not belong.`, both(g, n), [n.id, g.id], 'Move it away, or call relayout().');
        for (const q of s.groups) if (q.id > g.id && depth(g, q) > 1 && !chain(q.id).includes(g.id) && !chain(g.id).includes(q.id)) fault('group-overlap', 'error', `Groups ${quote(g.id)} and ${quote(q.id)} lie over each other.`, both(g, q), [g.id, q.id], 'Call relayout().');
        if (g.title && g.title.w > g.w - 6) fault('label-clipped', 'error', `The title of group ${quote(g.id)} is wider than the group.`, g, [g.id], 'Shorten its label.');
    }
}

function texts(s, lines, name, fault, counts) {
    const said = [
        ...s.edges.flatMap((e) => e.labels.map((l) => ({ b: grow(l, l.role === 'label' ? -3 : -1), text: l.block.lines.join(' '), id: e.id, e, role: l.role }))),
        ...s.groups.filter((g) => g.title).map((g) => ({ b: g.title, text: g.title.block.lines.join(' '), id: g.id })),
        ...s.marks.filter((k) => k.k === 'text').map((k) => ({ b: { x: k.x, y: k.y + 1.5, w: k.block.w, h: k.block.h - 3 }, text: k.block.lines.join(' '), id: null, trunk: k.trunk })),
    ];
    said.forEach((a, i) => {
        for (let j = i + 1; j < said.length; j++) if (depth(a.b, said[j].b) > 1.5) { counts.overlaps++; fault('label-overlap', 'error', `${quote(a.text)} and ${quote(said[j].text)} lie over each other.`, both(a.b, said[j].b), [a.id, said[j].id].filter((v) => v != null), 'Shorten the labels, or give more room with `gap`.'); }
        for (const n of s.nodes) if (depth(a.b, n) > 1.5) { counts.overlaps++; fault('label-on-node', 'error', `${quote(a.text)} lies on ${quote(n.id)}.`, both(a.b, n), [a.id, n.id].filter((v) => v != null), 'Shorten the label, or give more room with `gap`.'); }
        for (const { e, poly, box } of lines) {
            // A label sits on its own line; what stands at an end stands beside it.
            if ((a.e === e && a.role === 'label') || (a.trunk && e.e.trunk === a.trunk) || depth(a.b, box) <= -1) continue;
            const l = inBox(poly, grow(a.b, -1.5));
            if (l > 2) fault('line-through-label', a.e === e ? 'warning' : 'error', `The edge ${name(e)} runs through ${quote(a.text)}.`, a.b, [e.id, a.id].filter((v) => v != null), 'Shorten the label, or give more room with `gap`.');
        }
    });
}

function ways(s, lines, name, fault, counts, type) {
    const at = new Map(s.nodes.map((n) => [n.id, n]));
    for (const { e, poly, box } of lines) {
        if (!e.curve) counts.bends += Math.max(0, e.pts.length - 2);
        // In a chart of tasks what waits runs down past the bars between.
        for (const n of type === 'gantt' ? [] : s.nodes) {
            if (depth(grow(box, 1), n) <= 0 || (n.note && type === 'sequence')) continue;
            const own = n.id === e.from || n.id === e.to, l = insideNode(poly, n);
            if (l > (own ? 7 : 2)) fault('edge-through-node', own ? 'warning' : 'error', own ? `The edge ${name(e)} runs over its own end ${quote(n.id)}.` : `The edge ${name(e)} runs through ${quote(n.id)}, which it does not join.`, both(box, n), [e.id, n.id], own ? 'Give another port, such as `from: "a:right"`.' : 'Call relayout(), move the node, or use routing: \'ortho\'.');
        }
        const len = lengthOf(poly), needs = (HEADS[e.e.head] || 0) + (HEADS[e.e.tail] || 0) + 6;
        if (len < needs) fault('short-edge', 'warning', `The edge ${name(e)} is ${len.toFixed(0)} px long, too short to see which way it points.`, box, [e.id], 'Give more room with `gap: { layer }`, or move its ends apart.');
    }
    const lost = s.edges.filter((e) => e.pts.length < 2 && at.has(e.from) && at.has(e.to));
    for (const e of lost) fault('no-way', 'error', `The edge ${name(e)} was not drawn.`, at.get(e.from), [e.id], 'Report this with the spec.');
    let more = 0;
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i], b = lines[j];
        if (depth(a.box, b.box) <= 0) continue;
        const twins = type === 'gantt' || (a.e.e.trunk && a.e.e.trunk === b.e.e.trunk) || ((a.e.shared || b.e.shared) && (a.e.from === b.e.from || a.e.to === b.e.to));
        let run = 0, spot = null;
        const meets = [];
        for (let p = 1; p < a.poly.length; p++) {
            const u = a.poly[p - 1], v = a.poly[p], x0 = Math.min(u[0], v[0]) - 2, x1 = Math.max(u[0], v[0]) + 2, y0 = Math.min(u[1], v[1]) - 2, y1 = Math.max(u[1], v[1]) + 2;
            for (let q = 1; q < b.poly.length; q++) {
                const c = b.poly[q - 1], d = b.poly[q];
                if (Math.max(c[0], d[0]) < x0 || Math.min(c[0], d[0]) > x1 || Math.max(c[1], d[1]) < y0 || Math.min(c[1], d[1]) > y1) continue;
                const x = crossing(u, v, c, d);
                if (x) meets.push(x);
                else { const l = alongside(u, v, c, d); if (l > 1) { run += l; spot ||= [Math.max(u[0], Math.min(c[0], d[0])), Math.max(Math.min(u[1], v[1]), Math.min(c[1], d[1]))]; } }
            }
        }
        if (twins) continue;
        if (run > 12) { counts.overlaps++; fault('edges-merge', 'warning', `The edges ${name(a.e)} and ${name(b.e)} run on each other for ${run.toFixed(0)} px.`, { x: spot[0], y: spot[1], w: 1, h: 1 }, [a.e.id, b.e.id], 'Give more room with `gap: { edge }`, or call relayout().'); }
        for (const x of meets) { counts.crossings++; if (counts.crossings <= 12) fault('crossing', 'note', `The edges ${name(a.e)} and ${name(b.e)} cross.`, { x: x[0], y: x[1], w: 1, h: 1 }, [a.e.id, b.e.id], ''); else more++; }
    }
    if (more) fault('crossing', 'note', `${more} more crossings.`, null, [], '');
    if (counts.crossings > Math.max(8, lines.length * 0.8)) fault('tangle', 'warning', `${counts.crossings} crossings among ${lines.length} edges make it hard to follow.`, null, [], 'Leave out lesser edges, put nodes into groups, or make several diagrams.');
}

function colours(s, theme, fault) {
    const low = [], look = (ink, ground, text, box, id) => { const c = contrast(ink, ground); if (c !== null && c < 4.5) low.push({ c, text, box, id }); };
    for (const n of s.nodes) if (n.n.text && !['person', 'text'].includes(n.shape)) { const p = paintOf(n.n, theme, n.shape === 'table' ? 'grey' : 'plain'); look(p.ink, p.fill, n.n.label, n, n.id); }
    low.sort((a, b) => a.c - b.c).slice(0, 6).forEach((q) => fault('contrast', q.c < 3 ? 'error' : 'warning', `${quote(q.text)} has a contrast of ${q.c.toFixed(1)} to 1 with its ground.`, q.box, [q.id], 'Use a `tone`, or leave out `ink`.'));
    const faint = s.edges.filter((e) => { const c = contrast(penOf(e.e, theme).color, theme.bg); return c !== null && c < 1.8; });
    if (faint.length) fault('faint', 'warning', `${faint.length === 1 ? `The edge ${faint[0].from} -> ${faint[0].to} hardly shows` : `${faint.length} edges hardly show`} on the ground.`, null, faint.map((e) => e.id), 'Use a `tone`, or a colour further from the ground.');
}
