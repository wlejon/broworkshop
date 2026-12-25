// lib/diagram/edges.js — the last of an edge: its ends brought onto the outlines of
// what it joins, its way made a curve where curves are asked for, and what is
// written on it put where nothing else is.

import { alongPoly, depth, dist, flatten, grow, inBox, lengthOf, rayTo } from "./geometry.js";
import { outlineOf } from "./shapes.js";

/** Moves the first point of a way onto an outline, along the way's own first step or `flow` where that slants. */
export function land(pts, outline, flow = null) {
    const [a, b] = pts, l = dist(a, b);
    if (l < 1e-6) return pts;
    let u = [(a[0] - b[0]) / l, (a[1] - b[1]) / l], from = b;
    if (flow && Math.abs(u[0]) > 0.01 && Math.abs(u[1]) > 0.01) { const s = u[0] * flow[0] + u[1] * flow[1] < 0 ? -1 : 1; u = [flow[0] * s, flow[1] * s]; from = [a[0] - u[0], a[1] - u[1]]; }
    const t = rayTo(outline, from, u);
    return t === null ? pts : [[from[0] + u[0] * t, from[1] + u[1] * t], ...pts.slice(1)];
}

/** Both ends of a way on the outlines of the nodes they are at. */
export function landBoth(pts, a, b, flow) {
    if (a && a.n) pts = land(pts, outlineOf(a), flow);
    if (b && b.n) pts = land(pts.slice().reverse(), outlineOf(b), flow).reverse();
    return pts;
}

// --- curves --------------------------------------------------------------------------------------

const straightTo = (a, b) => [[a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + ((b[0] - a[0]) * 2) / 3, a[1] + ((b[1] - a[1]) * 2) / 3], b];
const swing = (a, b, side) => { const k = 0.55; return side ? [[a[0] + (b[0] - a[0]) * k, a[1]], [b[0] - (b[0] - a[0]) * k, b[1]], b] : [[a[0], a[1] + (b[1] - a[1]) * k], [b[0], b[1] - (b[1] - a[1]) * k], b]; };

/**
 * A way as a curve: a step that slants swings from layer to layer, leaving and
 * arriving along the flow (`side`: the flow runs left and right), square corners are rounded.
 */
export function curveOf(pts, side) {
    const out = [pts[0]], slants = (a, b) => Math.abs(a[0] - b[0]) > 0.3 && Math.abs(a[1] - b[1]) > 0.3;
    let at = pts[0];
    for (let i = 1; i < pts.length; i++) {
        const b = pts[i], c = pts[i + 1];
        if (slants(pts[i - 1], b)) { out.push(...swing(at, b, side)); at = b; continue; }
        if (!c || slants(b, c)) { out.push(...straightTo(at, b)); at = b; continue; }
        const l = dist(at, b), m = dist(b, c), r = Math.min(16, l / 2, m / 2);
        if (r < 0.5) { out.push(...straightTo(at, b)); at = b; continue; }
        const p = [b[0] + ((at[0] - b[0]) * r) / l, b[1] + ((at[1] - b[1]) * r) / l], q = [b[0] + ((c[0] - b[0]) * r) / m, b[1] + ((c[1] - b[1]) * r) / m];
        out.push(...straightTo(at, p), [p[0] + (b[0] - p[0]) * 0.6, p[1] + (b[1] - p[1]) * 0.6], [q[0] + (b[0] - q[0]) * 0.6, q[1] + (b[1] - q[1]) * 0.6], q);
        at = q;
    }
    return out;
}

/**
 * Leaves out bends a curve does not need: from each point it swings straight to
 * the farthest it reaches with `clear` boxes in the way of nothing, through its label if it has one.
 */
export function smooth(pts, side, walls, label) {
    const f = side ? 0 : 1, way = Math.sign(pts[pts.length - 1][f] - pts[0][f]) || 1, c = 1 - f, out = [pts[0]];
    const good = (a, b, i, j) => {
        const run = (b[f] - a[f]) * way;
        if (run < 8 || run < Math.abs(b[c] - a[c]) * 0.3) return false;
        const poly = flatten({ pts: [a, ...swing(a, b, side)], curve: true });
        if (label && (label.at[f] - a[f]) * way > 0 && (b[f] - label.at[f]) * way > 0) { const k = poly.findIndex((p, q) => q && (poly[q][f] - label.at[f]) * way >= 0), p = poly[k - 1], q = poly[k], t = (label.at[f] - p[f]) / (q[f] - p[f] || 1); if (Math.abs(p[c] + (q[c] - p[c]) * t - label.at[c]) > 4) return false; }
        // Only what the detour itself kept clear of has to be cleared.
        return walls.every((w) => inBox(poly, w) < 0.5);
    };
    let i = 0;
    while (i < pts.length - 1) {
        let j = pts.length - 1;
        for (; j > i + 1; j--) if (good(pts[i], pts[j], i, j)) break;
        out.push(pts[j]); i = j;
    }
    return out;
}

/** Edges between the same two nodes, each bent aside a little from the next. */
export function bow(pts, k, count) {
    if (count < 2 || pts.length !== 2) return null;
    const [a, b] = pts, l = dist(a, b), off = (k - (count - 1) / 2) * Math.min(34, l * 0.3), nx = -(b[1] - a[1]) / (l || 1), ny = (b[0] - a[0]) / (l || 1);
    if (Math.abs(off) < 0.5) return null;
    const p = (t) => [a[0] + (b[0] - a[0]) * t + nx * off * 1.33, a[1] + (b[1] - a[1]) * t + ny * off * 1.33];
    return [a, p(0.3), p(0.7), b];
}

// --- what is written on edges ----------------------------------------------------------------------

/** How much a box at a place covers: boxes weigh most, then lines of other edges. */
function covers(box, boxes, lines, own) {
    let bad = 0;
    for (const b of boxes) { const d = depth(box, b); if (d > 0) bad += 40 + d * 6; }
    for (const { poly, e, box: b } of lines) { if (e === own || depth(box, b) <= -1) continue; const l = inBox(poly, box); if (l > 0) bad += 12 + l; }
    return bad;
}

/** The box round a polyline, never quite flat. */
const hull = (poly) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0 - 1, y: y0 - 1, w: x1 - x0 + 2, h: y1 - y0 + 2 }; };

/**
 * Places the labels of edges that have none yet, and what stands at their ends.
 * `edges` are the scene's; `solid` the boxes of nodes and titles.
 */
export function placeLabels(edges, solid) {
    const lines = edges.map((e) => { const poly = flatten(e); return { e, poly, box: hull(poly) }; }), boxes = solid.concat(edges.flatMap((e) => e.labels));
    const put = (e, block, tries, role) => {
        let best = null, least = Infinity;
        for (const [cx, cy, cost, over] of tries) {
            const box = { x: cx - block.w / 2 - 3, y: cy - block.h / 2 - 1, w: block.w + 6, h: block.h + 2 }, own = role === 'end' ? null : over ? e : null;
            const bad = cost + covers(box, boxes, lines, own);
            if (bad < least - 1e-6) { least = bad; best = box; }
            if (bad <= cost + 1e-6 && cost < 1) break;
        }
        const l = { ...best, block, role };
        e.labels.push(l); boxes.push(l);
    };
    for (const { e, poly } of lines) {
        const len = lengthOf(poly);
        // What stands at an end first: it has the least choice.
        for (const [block, start] of [[e.fromBlock, true], [e.toBlock, false]]) {
            if (!block) continue;
            const tries = [];
            for (const at of [16, 22, 30, 40]) for (const s of [1, -1]) {
                const [x, y, ux, uy] = alongPoly(start ? poly : poly.slice().reverse(), Math.min(at, len * 0.45)), off = Math.abs(uy) * (block.w / 2 + 6) + Math.abs(ux) * (block.h / 2 + 5);
                tries.push([x - uy * s * off, y + ux * s * off, at / 12 + (s > 0 ? 0 : 0.2), false]);
            }
            put(e, block, tries, 'end');
        }
        if (!e.block || e.labels.some((l) => l.role === 'label')) continue;
        const tries = [];
        for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) {
            const [x, y, ux, uy] = alongPoly(poly, len * t), room = Math.abs(ux) * (e.block.w + 16) + Math.abs(uy) * (e.block.h + 8);
            tries.push([x, y, Math.abs(t - 0.5) * 4 + (room > len ? 30 : 0), true]);
            for (const s of [1, -1]) { const off = Math.abs(uy) * (e.block.w / 2 + 7) + Math.abs(ux) * (e.block.h / 2 + 5); tries.push([x - uy * s * off, y + ux * s * off, 6 + Math.abs(t - 0.5) * 4, false]); }
        }
        tries.sort((a, b) => a[2] - b[2]);
        put(e, e.block, tries, 'label');
    }
}

export const wallsOf = (nodes, not, d) => nodes.filter((n) => !not.has(n.id)).map((n) => grow(n, d));
