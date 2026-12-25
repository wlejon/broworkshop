// lib/diagram/layout.js — from a Model to a scene: everything measured, laid out
// by the layout that fits its kind, its edges finished and their labels placed.
//
// A scene is what render.js draws, view.js moves and check.js looks through:
//   { width, height, nodes, edges, groups, marks, title }
//   node  { id, n, x, y, w, h, shape }        n: the Model's node, with its text measured
//   edge  { id, e, from, to, pts, curve, round, labels: [{ x, y, w, h, block, role }], shared }
//   group { id, g, x, y, w, h, title: { block, x, y, w, h } }
//   mark  what else is drawn: { k: 'line' | 'rect' | 'path' | 'text' | 'dot', role, ... }

import { around, boxOf, flatten, grow, inBox, mid, toSegment } from "./geometry.js";
import { bow, curveOf, landBoth, placeLabels, smooth, wallsOf } from "./edges.js";
import { free } from "./free.js";
import { layered } from "./layered.js";
import { Router } from "./route.js";
import { gantt, timeline } from "./timeline.js";
import { penOf } from "./render.js";
import { sequence } from "./sequence.js";
import { measure } from "./shapes.js";
import { block } from "./text.js";
import { forest, radial, tree } from "./tree.js";
import { TURN } from "./theme.js";

/** Which layout a kind of diagram has, and how its edges run, unless the spec says otherwise. */
export const KINDS = {
    flow: ['layered', 'ortho'], state: ['layered', 'spline'], entity: ['layered', 'ortho'], lanes: ['layered', 'ortho'], tree: ['tree', 'ortho'], mindmap: ['tree', 'spline'],
    radial: ['radial', 'straight'], network: ['stress', 'straight'], stress: ['stress', 'straight'], force: ['force', 'straight'], circle: ['circle', 'straight'], pack: ['pack', 'ortho'],
    sequence: ['sequence', 'straight'], timeline: ['timeline', 'straight'], gantt: ['gantt', 'ortho'],
};
const LAYOUTS = ['layered', 'tree', 'radial', 'stress', 'force', 'circle', 'pack', 'sequence', 'timeline', 'gantt'];

export function kindOf(type, layout) {
    const k = KINDS[type];
    if (!k) throw new Error(`diagram: no type "${type}"; there are ${Object.keys(KINDS).join(', ')}`);
    if (layout && !LAYOUTS.includes(layout)) throw new Error(`diagram: no layout "${layout}"; there are ${LAYOUTS.join(', ')}`);
    return layout || k[0];
}

/** Measures a Model and places it: the part that is not done again when a node is dragged. */
export function solve(m, o) {
    const { size } = o, kind = kindOf(m.type, o.layout);
    if (kind === 'sequence') return { scene: sequence(m, o) };
    if (kind === 'timeline') return { scene: timeline(m, o) };
    if (kind === 'gantt') return { scene: gantt(m, o) };
    for (const n of m.nodes.values()) measure(n, size);
    for (const g of m.groups.values()) { g.title = g.label ? block(g.label, { size: size - 1, weight: 600, max: 260 }) : null; if (g.title) g.title.h += 6; }
    for (const e of m.edges) {
        const text = (t, max) => (t ? block(t, { size: size - 1.5, max }) : null);
        e.block = text(e.label, 150); e.fromBlock = text(e.fromLabel, 90); e.toBlock = text(e.toLabel, 90);
    }
    const flat = m.direction === 'right' || m.direction === 'left';
    for (const l of m.lanes) { l.block = block(l.label, { size, weight: 600, max: flat ? 110 : 200 }); l.room = flat ? l.block.h + 20 : l.block.w + 28; }
    if ((kind === 'tree' || kind === 'radial') && m.groups.size) m.odd('Groups are not drawn in trees.', 'Use `layout: \'layered\'`.');
    if (m.type === 'mindmap') branches(m);
    let r;
    // Straight edges take the curves' way between the layers, which has no corners to undo.
    if (kind === 'layered') r = layered(m, { ...o, routing: o.routing === 'straight' ? 'spline' : o.routing });
    else if (kind === 'tree') r = tree(m, o);
    else if (kind === 'radial') r = radial(m, o);
    else r = free(m, o, kind);
    return { ...r, kind };
}

/** Gives each main branch of a mind map a tone of its own, down to its leaves. */
function branches(m) {
    const f = forest(m);
    let k = 0;
    const paint = (id, tone) => { const n = m.nodes.get(id), t = n.tone || tone, e = f.branch.get(id); if (!n.fill) n.tone = t; if (e && !e.tone && !e.stroke) e.tone = t; for (const c of f.kids.get(id)) paint(c, t); };
    for (const r of f.roots) { const n = m.nodes.get(r); if (!n.tone && !n.fill) n.tone = 'solid'; for (const c of f.kids.get(r)) paint(c, TURN[k++ % TURN.length]); }
}

/** The scene of what `solve` gave, with `pins` (id -> middle, in solve's own px) standing where they were put. */
export function finish(m, base, o, pins = new Map()) {
    const s = base.scene ? { ...base.scene, nodes: base.scene.nodes.map((n) => ({ ...n })), edges: base.scene.edges.map((e) => ({ ...e, labels: e.labels.map((l) => ({ ...l })) })), marks: base.scene.marks.map((k) => ({ ...k })), groups: [] } : graph(m, base, o, pins);
    if (m.title) s.title = { block: block(m.title, { size: o.size + 4, weight: 650, max: 900 }) };
    return settle(s, o);
}

function graph(m, base, o, pins) {
    const s = { nodes: [], edges: [], groups: [], marks: [] }, at = new Map(), says = new Map(), moved = new Set();
    for (const b of base.boxes) {
        if (b.edge) { says.set(b.edge, b); continue; }
        const box = b.group ? { id: b.id, g: m.groups.get(b.id), group: true, x: b.x, y: b.y, w: b.w, h: b.h } : { id: b.id, n: m.nodes.get(b.id), x: b.x, y: b.y, w: b.w, h: b.h, shape: m.nodes.get(b.id).shape };
        const pin = !b.group && pins.get(b.id);
        if (pin && Math.hypot(pin[0] - b.x - b.w / 2, pin[1] - b.y - b.h / 2) > 0.5) { box.x = pin[0] - b.w / 2; box.y = pin[1] - b.h / 2; moved.add(b.id); }
        at.set(b.id, box); (b.group ? s.groups : s.nodes).push(box);
    }
    // Groups reach round what was moved out of them.
    if (moved.size) for (const g of s.groups.slice().reverse()) {
        const kids = [...s.nodes.filter((b) => (b.n.group ?? null) === g.id), ...s.groups.filter((b) => b.g.parent === g.id)];
        if (kids.length) Object.assign(g, around([g, ...kids.map((k) => grow(k, o.pad * 0.7))]));
    }
    for (const g of s.groups) if (g.g.title) { const t = g.g.title; g.title = { block: t, x: g.x + o.pad * 0.7, y: g.y + 6, w: t.w, h: t.h - 6 }; }
    if (m.lanes.length && base.lines) lanes(m, base, s, o);
    edges(m, base, s, o, at, says, moved);
    trunks(s, o, at);
    if (m.legend && m.legend.length) legend(m.legend, s, o);
    return s;
}

/** How many edges come through one place in a group's border, said there, where they came as one trunk. */
function trunks(s, o, at) {
    const places = new Map();
    for (const e of s.edges) {
        const g = e.e.trunk && at.get(e.e.trunk);
        if (!g || !g.group) continue;
        for (let i = 1; i < e.pts.length; i++) {
            const [a, b] = [e.pts[i - 1], e.pts[i]], flat = Math.abs(a[1] - b[1]) < 0.5, k = flat ? 0 : 1, [lo, hi] = flat ? [g.x, g.x + g.w] : [g.y, g.y + g.h], cut = [lo, hi].find((v) => (a[k] < v) !== (b[k] < v)), side = flat ? a[1] : a[0];
            if (cut === undefined || side < (flat ? g.y : g.x) || side > (flat ? g.y + g.h : g.x + g.w)) continue;
            const p = flat ? [cut, side] : [side, cut], key = `${e.e.trunk}\n${p.map(Math.round)}`;
            if (!places.has(key)) places.set(key, { p, n: 0, trunk: e.e.trunk });
            places.get(key).n++;
            break;
        }
    }
    for (const { p: [x, y], n, trunk } of places.values()) {
        if (n < 2) continue;
        const t = block(String(n), { size: o.size - 2, weight: 600 }), w = Math.max(18, t.w + 10), h = 16;
        s.marks.push({ k: 'rect', x: x - w / 2, y: y - h / 2, w, h, r: 8, fill: o.theme.bg, stroke: o.theme.edge, width: 1.2, role: 'trunk', top: true }, { k: 'text', block: t, x: x - t.w / 2, y: y - t.h / 2, align: 'middle', ink: o.theme.ink, role: 'text', top: true, trunk });
    }
}

/** What the lines and fills in use mean, in rows under everything: `[{ label, line, tone, width, fill }]`, `fill` for a box instead of a line. */
function legend(list, s, o) {
    const b = bounds(s), { theme } = o, most = Math.max(b.w, 360);
    let x = b.x, y = b.y + b.h + 22;
    for (const it of list) {
        const t = block(it.label, { size: o.size - 2, max: 420 }), w = 34 + t.w, pen = penOf(it, theme);
        if (x > b.x && x + w > b.x + most) { x = b.x; y += t.h + 7; }
        const m = y + t.h / 2;
        if (it.fill) { const [fill, stroke] = theme.tones[it.fill] || [it.fill, it.stroke || theme.line]; s.marks.push({ k: 'rect', x, y: m - 6, w: 26, h: 12, r: 3, fill, stroke, width: 1.2, role: 'legend' }); } else s.marks.push({ k: 'line', pts: [[x, m], [x + 26, m]], stroke: pen.color, width: pen.width, dash: pen.dash && pen.dash.split(' '), role: 'legend' });
        s.marks.push({ k: 'text', block: t, x: x + 34, y, align: 'start', ink: theme.muted, role: 'legend' });
        x += w + 22;
    }
}

function edges(m, base, s, o, at, says, moved) {
    const later = [], router = new Router(s.nodes, s.groups, { routing: o.routing === 'ortho' ? 'ortho' : 'taut' });
    const shape = (e) => ({ id: e.id, e, from: e.from, to: e.to, pts: [], curve: false, round: 0, labels: [], block: e.block, fromBlock: e.fromBlock, toBlock: e.toBlock });
    for (const e of m.edges) {
        const w = base.ways && base.ways.get(e), a = at.get(e.from), b = at.get(e.to), q = shape(e);
        // A hidden edge has had its say in the layout.
        if (!a || !b || e.hidden) continue;
        s.edges.push(q);
        const hit = moved.size && w && !w.redo && [...moved].some((id) => id !== e.from && id !== e.to && inBox(w.pts, at.get(id)) > 1), pulled = moved.has(e.from) || moved.has(e.to) || (moved.size && (a.group || b.group));
        if (e.from === e.to) { loop(q, a, m, w && !w.redo && !pulled ? w : null, says.get(e)); continue; }
        if (!w || w.redo || pulled || hit) { later.push([q, a, b]); continue; }
        const side = w.dir === 'right' || w.dir === 'left', flow = side ? [1, 0] : [0, 1], b2 = says.get(e), held = e.fromPort != null || e.toPort != null;
        let pts = landBoth(w.pts, a, b, flow);
        if (o.routing === 'spline') {
            if (!w.shared && !held && pts.length > 2) { const mine = new Set([e.from, e.to]); pts = smooth(pts, side, wallsOf(s.nodes, mine, 6).concat([...says].filter(([k]) => k !== e).map(([, b3]) => b3)), b2 && { at: mid(b2) }); }
            q.pts = curveOf(pts, side); q.curve = true;
        } else if (o.routing === 'straight') { q.pts = held ? pts : direct(pts, wallsOf(s.nodes, new Set([e.from, e.to]), 6), b2 && mid(b2)); q.round = 10; }
        else { q.pts = pts; q.round = 7; }
        if (b2) q.labels.push({ x: b2.x - 3, y: b2.y - 1, w: b2.w + 6, h: b2.h + 2, block: e.block, role: 'label' });
        if (w.shared) q.shared = true;
    }
    if (later.length) {
        for (const q of s.edges) if (q.pts.length) router.keep(flatten(q));
        // The short ones first, which have the least choice.
        const far = ([, a, b]) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2), twins = new Map(), key = (q) => [q.from, q.to].sort().join('\n');
        later.sort((p, q) => far(p) - far(q));
        for (const [q] of later) { const k = key(q); if (!twins.has(k)) twins.set(k, []); twins.get(k).push(q); }
        for (const [q, a, b] of later) {
            const holds = (g) => [q.from, q.to].some((id) => id === g.id || m.chain(id).includes(g.id)), pts = landBoth(router.way(q.e, a, b, holds), a, b, null), t = twins.get(key(q));
            // Counted from the same end, so that two that run against each other bend apart too.
            const turned = q.from > q.to, bent = o.routing === 'ortho' ? null : bow(turned ? pts.slice().reverse() : pts, t.indexOf(q), t.length);
            if (bent) { q.pts = turned ? bent.reverse() : bent; q.curve = true; } else { q.pts = pts; q.round = o.routing === 'ortho' ? 7 : o.routing === 'spline' ? 40 : 14; }
        }
    }
    placeLabels(s.edges, [...s.nodes, ...s.groups.filter((g) => g.title).map((g) => g.title)]);
}

/** An edge from a node to itself: at its right side, where the layout made no room of its own. */
function loop(q, a, m, w, said) {
    const e = q.e;
    q.round = 9;
    if (w) { q.pts = landBoth(w.pts, a, a, null); if (said) q.labels.push({ x: said.x - 3, y: said.y - 1, w: said.w + 6, h: said.h + 2, block: e.block, role: 'label' }); return; }
    const k = m.edges.filter((o) => o.from === e.from && o.to === e.to).indexOf(e), d = Math.min(a.h / 2 - 2, 8 + 6 * k), x = a.x + a.w, y = a.y + a.h / 2, out = x + 20 + 9 * k;
    q.pts = landBoth([[x, y - d], [out, y - d], [out, y + d], [x, y + d]], a, a, null);
    if (e.block) q.labels.push({ x: out + 5, y: y - e.block.h / 2, w: e.block.w + 4, h: e.block.h, block: e.block, role: 'label' });
}

/** A way with the corners left out that a straight line can do without. */
function direct(pts, walls, label) {
    // The step that runs through the label: what replaces it has to run there too.
    const k = label ? pts.findIndex((p, i) => i && toSegment(label, pts[i - 1], p) < 1) : -1, out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
        let j = pts.length - 1;
        while (j > i + 1 && (walls.some((w) => inBox([pts[i], pts[j]], w) > 0.5) || (k > i && k <= j && toSegment(label, pts[i], pts[j]) > 3))) j--;
        out.push(pts[j]); i = j;
    }
    return out;
}

function lanes(m, base, s, o) {
    const flat = m.direction === 'right' || m.direction === 'left', { theme } = o, long = (flat ? base.w : base.h) + 40, head = flat ? Math.max(...m.lanes.map((l) => l.block.w)) + 24 : Math.max(...m.lanes.map((l) => l.block.h)) + 14;
    m.lanes.forEach((l, k) => {
        const a = base.lines[k], b = base.lines[k + 1], tone = theme.tones[l.tone || TURN[k % TURN.length]], [x, y, w, h] = flat ? [-20, a, long, b - a] : [a, -20, b - a, long], t = l.block;
        s.marks.push({ k: 'rect', x, y, w, h, r: 0, fill: k % 2 ? theme.bg : theme.group.fill, stroke: theme.group.stroke, width: 1, role: 'lane', id: l.id });
        const c = flat ? { x: x - head, y, w: head, h } : { x, y: y - head, w, h: head };
        s.marks.push({ k: 'rect', ...c, r: 0, fill: tone[0], stroke: theme.group.stroke, width: 1, role: 'lane head' }, { k: 'text', block: t, x: c.x + c.w / 2 - t.w / 2, y: c.y + c.h / 2 - t.h / 2, align: 'middle', ink: tone[2], over: tone[0], role: 'text' });
    });
}

/** The box round everything in a scene. */
function bounds(s) {
    const of = (k) => (k.k === 'line' ? boxOf(k.pts) : k.k === 'rect' ? k : k.k === 'text' ? { x: k.x, y: k.y, w: k.block.w, h: k.block.h } : k.k === 'dot' ? { x: k.x - k.r, y: k.y - k.r, w: 2 * k.r, h: 2 * k.r } : null);
    return around([...s.nodes, ...s.groups, ...s.edges.filter((e) => e.pts.length).map((e) => boxOf(flatten(e))), ...s.edges.flatMap((e) => e.labels), ...s.marks.map(of).filter(Boolean)]) || { x: 0, y: 0, w: 0, h: 0 };
}

/** Moves a scene to begin at its margin, under its title, and says how large it is and by how much it moved. */
function settle(s, o) {
    const b = bounds(s), t = s.title && s.title.block, top = t ? t.h + 14 : 0, wide = Math.max(b.w, t ? t.w : 0), dx = o.margin - b.x + (wide - b.w) / 2, dy = o.margin - b.y + top, by = (q) => { q.x += dx; q.y += dy; };
    s.nodes.forEach(by); s.groups.forEach((g) => { by(g); if (g.title) by(g.title); });
    for (const e of s.edges) { e.pts = e.pts.map(([x, y]) => [x + dx, y + dy]); e.labels.forEach(by); }
    for (const k of s.marks) { if (k.pts) k.pts = k.pts.map(([x, y]) => [x + dx, y + dy]); else if (k.k === 'path') { k.x = (k.x || 0) + dx; k.y = (k.y || 0) + dy; } else by(k); }
    if (t) Object.assign(s.title, { x: o.margin + (wide - t.w) / 2, y: o.margin, w: t.w, h: t.h });
    s.width = Math.ceil(wide + 2 * o.margin); s.height = Math.ceil(b.h + top + 2 * o.margin); s.moved = [dx, dy];
    return s;
}

/** The middle of every node and group of a scene, in solve's own px. */
export const middles = (s) => new Map([...s.nodes, ...s.groups].map((b) => [b.id, [b.x + b.w / 2 - s.moved[0], b.y + b.h / 2 - s.moved[1]]]));
