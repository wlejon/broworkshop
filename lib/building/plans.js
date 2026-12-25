// plans.js: a storey drawn as an architect draws it, cut at a little over a metre: walls with their layers
// hatched, doors with their swing, windows, the stair, furniture, names with areas, dimensions in chains.

import { chairsOf, groundOf } from './furnish.js';
import { materialOf } from './materials.js';
import { swings } from './model.js';
import { add, boxOf, dot, edgesOf, left, overlap, rectAt, sub, turned, unit, within, without } from './plane.js';
import { GREY, INK, PAPER, PEN, textWidth, TYPE } from './sheet.js';
import { footprint } from './walls.js';

export const CUT = 1.25;   // metres over the floor at which a plan is cut
const WET = ['bath', 'wc', 'ensuite', 'utility', 'kitchen'];

/** The stretches of an edge without openings, as [from, to] along its wall; `keep(opening)` leaves one closed. */
export function solidOf(edge, openings, keep = () => false) {
    return without(edge.s0, edge.s1, openings.filter((o) => o.edge === edge && !keep(o)).map((o) => [o.s0, o.s1]));
}
/** A wall's layers as { material, from, to }, metres to the left of its middle, from its outer face in (or its left one). */
export function layersOf(building, edge) {
    const { layers } = building.wallTypes[edge.wall.type], s = edge.outside < 0 ? 1 : -1;
    let at = -s * edge.half;
    return layers.map(({ material, thickness }) => { const a = at; at += s * thickness; return { material, from: Math.min(a, at), to: Math.max(a, at) }; });
}

/** Draws storey `n` through a View. */
export function drawPlan(view, building, n, { dims = true, furniture = true, names = true, floors = true } = {}) {
    const plan = building.plan(n);
    if (floors) for (const r of plan.rooms) if (WET.includes(r.use)) view.hatch([r.ring, ...r.holes], 'grid', { layer: 'SEEN' });
    if (furniture) for (const p of plan.storey.furniture) drawPiece(view, p);
    drawStairs(view, building, plan);
    for (const e of plan.net.edges) drawWall(view, building, plan, e);
    for (const o of plan.openings) drawOpening(view, o);
    // The smallest rooms first: they have the least choice of where their name stands, and the others keep clear of it.
    if (names) { const taken = []; for (const r of [...plan.rooms].sort((a, b) => a.area - b.area)) taken.push(nameRoom(view, plan, r, furniture, taken)); }
    if (dims) drawDims(view, building, plan);
    return plan;
}

// ---- Walls ----

function drawWall(view, building, plan, e) {
    const layers = layersOf(building, e), solids = solidOf(e, plan.openings), a = e.wall.a;
    for (const [from, to] of solids) {
        view.ring(footprint(e, from, to), { fill: '#e3e4e4', stroke: '#e3e4e4', width: 0.05, layer: 'HATCH' });
        for (const s of layers) {
            const m = materialOf(s.material), ring = footprint(e, from, to, s.from, s.to), wide = (s.to - s.from) * view.k;
            if (ring.length < 3) continue;
            view.ring(ring, { fill: m.paper, stroke: m.paper, width: 0.03, layer: 'HATCH' });
            if (wide >= 0.7) view.hatch([ring], m.hatch, { along: e.dir });
        }
        // Between layers a thin line, where paper has room for one.
        layers.slice(1).forEach((s, i) => {
            if (Math.min(s.to - s.from, layers[i].to - layers[i].from) * view.k < 0.22) return;
            const [p, q] = endsAt(e, from, to, e.outside < 0 ? s.from : s.to);
            view.line(p, q, { width: PEN.hair, layer: 'WALLS' });
        });
        // Its two faces, but where another wall runs into it.
        for (const side of [1, -1]) {
            const s = (end, g) => dot(sub(side > 0 ? end.l : end.r, a), e.dir) + g * (side > 0 ? end.gl : end.gr);
            const p = from <= e.s0 + 1e-9 ? s(e.start, 1) : from, q = to >= e.s1 - 1e-9 ? s(e.end, -1) : to;
            if (q - p > 1e-4) view.line(at(e, p, side * e.half), at(e, q, side * e.half), { width: PEN.cut, layer: 'WALLS' });
        }
    }
    for (const [end, s] of [[e.start, e.s0], [e.end, e.s1]]) if (end.open && solids.some(([p, q]) => Math.abs(p - s) < 1e-6 || Math.abs(q - s) < 1e-6)) view.line(end.l, end.r, { width: PEN.cut, layer: 'WALLS' });
    for (const o of plan.openings) if (o.edge === e) for (const s of [o.s0, o.s1]) view.line(at(e, s, e.half), at(e, s, -e.half), { width: PEN.cut, layer: 'WALLS' });
}
const at = (e, s, off) => add(add(e.wall.a, e.dir, s), e.normal, off);
function endsAt(e, from, to, off) {
    const ring = footprint(e, from, to, Math.min(off, off + 1e-4), Math.max(off, off + 1e-4)), along = ring.map((p) => dot(sub(p, e.wall.a), e.dir));
    return [at(e, Math.min(...along), off), at(e, Math.max(...along), off)];
}

// ---- Openings ----

function drawOpening(view, o) {
    const e = o.edge, p = (s, off) => at(e, s, off), h = e.half, thin = { width: PEN.fine, layer: 'WINDOWS' }, { s0, s1 } = o, w = s1 - s0;
    view.ring([p(s0, -h), p(s1, -h), p(s1, h), p(s0, h)], { fill: PAPER, stroke: '', layer: 'WINDOWS' });
    if (o.glass) {
        // The sill on both sides, and the frame with its glass.
        for (const off of [h, -h]) view.line(p(s0, off), p(s1, off), { width: PEN.fine, layer: 'WINDOWS' });
        const g = o.exterior ? -e.outside * 0.02 : 0, f = 0.035;
        view.ring([p(s0, g - f), p(s1, g - f), p(s1, g + f), p(s0, g + f)], { ...thin, fill: PAPER, width: PEN.thin });
        view.line(p(s0, g), p(s1, g), { ...thin, stroke: '#3d7ea6' });
        if (w > 1.3) for (const s of [s0 + 0.03, s1 - 0.03, (s0 + s1) / 2]) view.ring([p(s - 0.03, g - f), p(s + 0.03, g - f), p(s + 0.03, g + f), p(s - 0.03, g + f)], { ...thin, fill: INK, width: PEN.hair });
    }
    if (o.kind === 'french' && swings(o).length) { const side = o.exterior ? -e.outside : 1; leaf(view, o, 'a', side, w / 2, h); leaf(view, o, 'b', side, w / 2, h); }
    if (o.leaf) {
        if (o.exterior) for (const off of [h, -h]) view.line(p(s0, off), p(s1, off), { width: PEN.fine, layer: 'DOORS' });
        leaf(view, o, o.hinge, o.side === 'left' ? 1 : -1, w, h);
    }
    if (o.kind === 'opening') for (const off of [h, -h]) view.line(p(s0, off), p(s1, off), { width: PEN.fine, dash: [1, 0.7], layer: 'DOORS' });
    if (o.kind === 'sliding door') { view.ring([p(s0 - w * 0.92, h + 0.02), p(s0 + 0.04, h + 0.02), p(s0 + 0.04, h + 0.06), p(s0 - w * 0.92, h + 0.06)], { fill: PAPER, width: PEN.thin, layer: 'DOORS' }); view.line(p(s0, h + 0.04), p(s1, h + 0.04), { width: PEN.hair, dash: [0.8, 0.6], layer: 'DOORS' }); }
    if (o.kind === 'garage door') { const g = -e.outside * (h - 0.05); view.ring([p(s0, g - 0.03), p(s1, g - 0.03), p(s1, g + 0.03), p(s0, g + 0.03)], { fill: PAPER, width: PEN.thin, layer: 'DOORS' }); }
}

// A leaf stands open at a right angle, its arc says where it goes.
function leaf(view, o, hinge, side, w, h) {
    const e = o.edge, first = hinge === 'a', s = first ? o.s0 : o.s1, k = first ? 1 : -1, root = at(e, s, side * h), n = [e.normal[0] * side, e.normal[1] * side], d = [e.dir[0] * k, e.dir[1] * k], t = 0.04;
    view.path(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * Math.PI / 2; return add(add(root, d, w * Math.sin(a)), n, w * Math.cos(a)); }), { width: PEN.fine, layer: 'DOORS' });
    view.ring([root, add(root, n, w), add(add(root, n, w), d, t), add(root, d, t)], { fill: PAPER, width: PEN.seen, layer: 'DOORS' });
}

// ---- Stairs ----

function drawStairs(view, building, plan) {
    const pen = { width: PEN.thin, layer: 'STAIRS' }, own = plan.stairs, last = plan.voids.map((v) => v.stair).filter((s, i, l) => l.findIndex((o) => o.foot[0] === s.foot[0] && o.foot[1] === s.foot[1]) === i);
    // Up from here: whole below the cut, dashed above it.
    for (const s of own) {
        const low = s.treads.filter((t) => t.z < CUT), high = s.treads.slice(low.length), below = last.length > 0;
        for (const t of low) view.ring(t.ring, pen);
        if (!below) for (const t of high) view.ring(t.ring, { ...pen, width: PEN.fine, dash: [1.2, 0.8], stroke: GREY });
        else for (const l of last) for (const t of l.treads.slice(low.length)) view.ring(t.ring, pen);
        const end = low[low.length - 1];
        if (end) {
            // The line it is cut on, askew over its last step.
            const [, a, b] = end.ring, m = add(a, sub(b, a), 0.5), out = unit(sub(b, a)), way = left([-out[0], -out[1]]);
            const c = (u, v) => add(add(m, out, u), way, v), l = Math.hypot(...sub(b, a)) / 2;
            view.path([c(-l - 0.1, -0.1), c(-0.06, 0.02), c(-0.02, 0.14), c(0.03, -0.12), c(0.07, 0.03), c(l + 0.1, 0.14)], { width: PEN.seen, layer: 'STAIRS' });
        }
        arrow(view, s, end ? end.z : s.height);
    }
    if (!own.length) for (const s of last) { for (const t of s.treads) view.ring(t.ring, pen); arrow(view, s, s.height); }
    for (const v of plan.voids) view.ring(v.ring, { width: PEN.seen, layer: 'STAIRS' });
}

function arrow(view, s, to) {
    // The walking line as far as it is seen, with a ring at its foot and its steps told beside it.
    const line = [s.line[0]];
    for (let i = 1; i < s.line.length; i++) {
        const [p, q] = [s.line[i - 1], s.line[i]];
        if (q[2] >= to && q[2] > p[2]) { const k = Math.min(1, (to - p[2]) / (q[2] - p[2])); line.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); break; }
        line.push(q);
    }
    const pen = { width: PEN.fine, layer: 'STAIRS' }, points = line.map(([x, y]) => [x, y]), end = points[points.length - 1], d = unit(sub(end, points[points.length - 2])), n = left(d);
    view.path(points, pen);
    view.path([add(add(end, d, -0.16), n, 0.08), end, add(add(end, d, -0.16), n, -0.08)], pen);
    view.sheet.circle(view.at(points[0]), 0.7, { ...pen, fill: PAPER });
    const u = s.out, way = Math.atan2(u[1], u[0]) * 180 / Math.PI, angle = way > 90.01 || way <= -89.99 ? way + (way > 0 ? -180 : 180) : way, up = turned(angle + 90), middle = add(add(s.foot, u, Math.min(1.1, s.going * 4)), up, 0.1);
    view.text(`${s.risers} × ${Math.round(s.rise * 1000)}/${Math.round(s.going * 1000)}`, middle, { anchor: 'middle', angle, halo: true, layer: 'STAIRS' });
}

// ---- Furniture ----

function drawPiece(view, piece) {
    const [w, d] = piece.size, ex = turned(piece.angle), ey = left(ex), p = (x, y) => add(add(piece.at, ex, x), ey, y), pen = { width: PEN.fine, stroke: '#4c5257', layer: 'FURNITURE' };
    const box = (x0, y0, x1, y1, more) => view.ring([p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], { ...pen, fill: PAPER, ...more });
    const oval = (x, y, a, b, more) => view.ring(Array.from({ length: 28 }, (_, i) => p(x + a * Math.cos(i * Math.PI / 14), y + b * Math.sin(i * Math.PI / 14))), { ...pen, fill: PAPER, ...more });
    const whole = () => box(-w / 2, -d / 2, w / 2, d / 2);
    switch (piece.kind) {
        case 'bed': {
            whole();
            const two = w > 1.3, pw = two ? w / 2 - 0.12 : w - 0.2;
            for (const x of two ? [-w / 4, w / 4] : [0]) box(x - pw / 2, -d / 2 + 0.08, x + pw / 2, -d / 2 + 0.48);
            view.path([p(-w / 2, -d / 2 + 0.72), p(w / 2 - (two ? 0.5 : 0.35), -d / 2 + 0.72), p(w / 2, -d / 2 + 1.15)], pen);
            break;
        }
        case 'wardrobe': case 'coats': {
            whole();
            view.line(p(-w / 2, 0), p(w / 2, 0), pen);
            for (let x = -w / 2 + 0.1; x < w / 2 - 0.05; x += 0.14) view.line(p(x, -d * 0.36), p(x + 0.04, d * 0.36), { ...pen, width: PEN.hair });
            break;
        }
        case 'shelf': whole(); view.line(p(-w / 2, -d / 2), p(w / 2, d / 2), { ...pen, width: PEN.hair }); break;
        case 'sideboard':
            whole();
            view.line(p(0, -d / 2), p(0, d / 2), { ...pen, width: PEN.hair });
            // The low one of a living room has the television on it, with its foot.
            if (piece.height < 0.7) { box(-0.62, -d * 0.12, 0.62, d * 0.02, { fill: INK }); box(-0.2, d * 0.02, 0.2, d * 0.2, { width: PEN.hair }); view.path([p(-0.62, d / 2 + 0.1), p(0, d / 2 + 0.28), p(0.62, d / 2 + 0.1)], { ...pen, width: PEN.hair, dash: [0.8, 0.6] }); }
            break;
        case 'desk': whole(); oval(0, d / 2 + 0.22, 0.23, 0.23); box(-0.2, d / 2 + 0.38, 0.2, d / 2 + 0.44); break;
        case 'table': for (const [x, y, a] of chairsOf(piece.size)) { const s = a ? 1 : -1; box(x - 0.21, y - 0.2, x + 0.21, y + 0.2); box(x - 0.21, y + s * 0.2 - 0.03, x + 0.21, y + s * 0.2 + 0.03); } whole(); break;
        case 'sofa': case 'armchair': {
            whole();
            // Its back and arms, which tell where one sits, and the cushions.
            const soft = { fill: '#d5d9dc' };
            box(-w / 2, -d / 2, w / 2, -d / 2 + 0.24, soft); box(-w / 2, -d / 2, -w / 2 + 0.2, d / 2, soft); box(w / 2 - 0.2, -d / 2, w / 2, d / 2, soft);
            const seats = w > 1.2 ? Math.round((w - 0.4) / 0.7) : 1, sw = (w - 0.4) / seats;
            for (let i = 0; i < seats; i++) box(-w / 2 + 0.2 + i * sw, -d / 2 + 0.24, -w / 2 + 0.2 + (i + 1) * sw, d / 2);
            if (w > 1.2) box(-0.55, d / 2 + 0.38, 0.55, d / 2 + 0.93);
            break;
        }
        case 'kitchen': {
            whole();
            view.line(p(-w / 2, d / 2 - 0.03), p(w / 2, d / 2 - 0.03), { ...pen, width: PEN.hair });
            for (let x = -w / 2 + 0.6; x < w / 2 - 0.1; x += 0.6) view.line(p(x, d / 2 - 0.03), p(x, d / 2), { ...pen, width: PEN.hair });
            const sink = -w / 4, hob = w / 4;
            box(sink - 0.38, -0.2, sink + 0.02, 0.18); box(sink + 0.06, -0.2, sink + 0.4, 0.18, { width: PEN.hair });
            box(hob - 0.29, -0.23, hob + 0.29, 0.23);
            for (const [x, y] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.11], [0.14, 0.11]]) oval(hob + x, y, 0.08, 0.08, { width: PEN.hair });
            break;
        }
        case 'fridge': whole(); view.line(p(-w / 2, -d / 2), p(w / 2, d / 2), { ...pen, width: PEN.hair }); view.line(p(w / 2, -d / 2), p(-w / 2, d / 2), { ...pen, width: PEN.hair }); break;
        case 'toilet': box(-w / 2, -d / 2, w / 2, -d / 2 + 0.16); oval(0, 0.07, w / 2 - 0.01, d / 2 - 0.09); break;
        case 'basin': whole(); oval(0, 0.02, w / 2 - 0.08, d / 2 - 0.08); break;
        case 'tub': whole(); oval(0, 0, w / 2 - 0.07, d / 2 - 0.07); view.sheet.circle(view.at(p(w / 2 - 0.25, 0)), 0.3, pen); break;
        case 'shower': whole(); view.line(p(-w / 2, -d / 2), p(w / 2, d / 2), { ...pen, width: PEN.hair }); view.line(p(w / 2, -d / 2), p(-w / 2, d / 2), { ...pen, width: PEN.hair }); view.sheet.circle(view.at(p(0, 0)), 0.4, { ...pen, fill: PAPER }); break;
        case 'washer': case 'dryer': whole(); oval(0, 0.02, 0.2, 0.2); view.line(p(-w / 2, -d / 2 + 0.1), p(w / 2, -d / 2 + 0.1), pen); break;
        case 'car': whole(); box(-w * 0.38, -d * 0.2, w * 0.38, d * 0.24); view.path([p(-w * 0.44, d * 0.31), p(-w * 0.38, d * 0.24), p(w * 0.38, d * 0.24), p(w * 0.44, d * 0.31)], pen); break;
        default: whole();
    }
}

// ---- Names ----

/** Writes a room's name and area where there is most room for them, off the names in `taken`. Gives the box they fill. */
function nameRoom(view, plan, room, furniture, taken) {
    const size = 4, small = TYPE, area = `${room.area.toFixed(1)} m²`, name = room.name || '?', wide = (Math.max(textWidth(name, size), textWidth(area, small)) + 1.2) / view.k, high = 9.4 / view.k;
    const things = [...(furniture ? plan.storey.furniture.filter((f) => f.room === room.id).flatMap(groundOf) : []), ...plan.stairs.flatMap((s) => s.stands), ...plan.voids.map((v) => v.ring)];
    for (const o of plan.openings) things.push(...swings(o));
    const { lo, hi } = room.box;
    let best = { cost: Infinity, at: room.middle, angle: 0, hits: 0 };
    const spots = [room.middle];
    for (let x = lo[0]; x < hi[0]; x += 0.15) for (let y = lo[1]; y < hi[1]; y += 0.15) spots.push([x, y]);
    for (const angle of [0, 90]) for (const [x, y] of spots) {
        if (!within([x, y], room.ring, room.holes)) continue;
        const box = rectAt([x, y], turned(angle), wide, high), out = box.filter((p) => !within(p, room.ring, room.holes)).length, hits = things.filter((t) => overlap(t, box)).length;
        // Upright only where it cannot lie, and over something only where nothing is free.
        const cost = out * 40 + hits * 20 + taken.filter((t) => overlap(t, box)).length * 200 + (angle ? 6 : 0) + Math.hypot(x - room.middle[0], y - room.middle[1]) * 0.35;
        if (cost < best.cost) best = { cost, at: [x, y], angle, hits };
    }
    const up = turned(best.angle + 90), halo = true, filled = rectAt(best.at, turned(best.angle), wide, high);
    if (best.hits || WET.includes(room.use)) view.ring(filled, { fill: PAPER, stroke: '', layer: 'TEXT' });
    view.text(name, add(best.at, up, 0.6 / view.k), { size, anchor: 'middle', angle: best.angle, weight: 600, halo });
    view.text(area, add(best.at, up, -3.9 / view.k), { size: small, anchor: 'middle', angle: best.angle, fill: GREY, halo });
    return filled;
}

// ---- Dimensions ----

function drawDims(view, building, plan) {
    if (!plan.outline) return;
    const { lo, hi } = boxOf(plan.outline), corners = [lo, [hi[0], lo[1]], hi, [lo[0], hi[1]]];
    corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4], d = unit(sub(b, a)), out = [d[1], -d[0]], s = (p) => dot(sub(p, a), d), ends = [], jambs = [], rooms = [];
        for (const e of plan.net.edges) {
            if (!e.exterior || dot(building.outward(e), out) < 0.95) continue;
            const face = [at(e, e.s0, e.outside * e.half), at(e, e.s1, e.outside * e.half)];
            for (const o of plan.openings) if (o.edge === e) jambs.push(s(at(e, o.s0, 0)), s(at(e, o.s1, 0)));
            const room = e.left || e.right;
            for (const [p, q] of edgesOf(room.ring)) if (Math.abs(dot(unit(sub(q, p)), d)) > 0.99 && Math.abs(dot(sub(p, face[0]), out) + e.half * 2) < 0.01) rooms.push(s(p), s(q));
            ends.push(...face.map(s));
        }
        // Where the outline has corners of its own, and no more.
        const own = edgesOf(plan.outline).filter(([p, q]) => dot([unit(sub(q, p))[1], -unit(sub(q, p))[0]], out) > 0.95).flatMap(([p, q]) => [s(p), s(q)]);
        const all = [Math.min(...own), Math.max(...own)];
        let off = 11;
        if (jambs.length) { view.chain(a, d, [...own, ...jambs], off, { from: 2.5 }); off += 10; }
        if (rooms.length) { view.chain(a, d, [...own, ...rooms], off, { from: off - 2 }); off += 10; }
        view.chain(a, d, all, off, { from: off - 2 });
    });
}

/** Where a section is cut: a mark at both ends of the line from a to b, looking to its left. */
export function markSection(view, a, b, name) {
    const d = unit(sub(b, a)), n = left(d);
    for (const [p, k] of [[a, -1], [b, 1]]) {
        const at_ = view.at(add(p, d, k * 0.2)), u = [d[0] * k, -d[1] * k], w = [n[0], -n[1]];
        view.sheet.line(at_, [at_[0] + u[0] * 6, at_[1] + u[1] * 6], { width: 0.6, dash: [3, 1, 0.8, 1], layer: 'TEXT' });
        const tip = [at_[0] + u[0] * 6, at_[1] + u[1] * 6];
        view.sheet.path([[tip[0] - u[0] * 1.3, tip[1] - u[1] * 1.3], [tip[0] + u[0] * 1.3, tip[1] + u[1] * 1.3], [tip[0] + w[0] * 2.4, tip[1] + w[1] * 2.4]], { close: true, fill: INK, width: PEN.fine, layer: 'TEXT' });
        view.sheet.text(name, [tip[0] + w[0] * 5, tip[1] + w[1] * 5 + 1.5], { size: 4.6, weight: 600, anchor: 'middle' });
    }
}
