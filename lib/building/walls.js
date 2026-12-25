// walls.js: walls drawn by their middle lines become a network: cut where they meet, joined at
// corners and T's, and the rooms are what they enclose.
//
//   network(walls, half) -> { nodes, edges, rooms, outlines, holes }
//
// `walls` are { id, a, b, type }, `half` gives half the thickness of one. An edge is a wall from one
// joint to the next. Its two ends are each { l, m, r }: where its left face, its middle and its right face
// stop, seen along the wall from a to b; `gl` and `gr` are how far from there the face is
// covered by another wall of the same kind. So the edges fill every joint once.

import { add, areaOf, boxOf, clamp, dist, dot, edgesOf, forward, inside, left, len, meet, offSegment, perimeterOf, roomiest, sub, tidy, unit } from './plane.js';

const NEAR = 1e-3;
const STRAIGHT = -0.9998;   // the cosine past which two walls go on into each other

/** Where along a wall (metres from a) others meet or cross it. */
function cutsOf(wall, walls) {
    const { a, b } = wall, d = sub(b, a), l = len(d), u = unit(d), at = [0, l];
    for (const o of walls) {
        if (o === wall) continue;
        for (const p of [o.a, o.b]) if (offSegment(p, a, b) < NEAR) at.push(dot(sub(p, a), u));
        const e = sub(o.b, o.a), s = meet(a, u, o.a, e);
        if (s === null || s < -NEAR || s > l + NEAR) continue;
        const t = dot(sub(add(a, u, s), o.a), e) / dot(e, e);
        if (t > 0 && t < 1) at.push(s);
    }
    at.sort((p, q) => p - q);
    return at.filter((s, i) => i === 0 || s - at[i - 1] > NEAR).map((s) => clamp(s, 0, l));
}

export function network(walls, half) {
    const nodes = [], edges = [];
    const nodeAt = (p) => { let n = nodes.find((o) => dist(o.p, p) < NEAR * 1.5); if (!n) nodes.push(n = { p, outs: [] }); return n; };
    for (const wall of walls) {
        const l = dist(wall.a, wall.b);
        if (l < NEAR * 2) continue;
        const dir = unit(sub(wall.b, wall.a)), cuts = cutsOf(wall, walls);
        for (let i = 0; i + 1 < cuts.length; i++) {
            const from = nodeAt(add(wall.a, dir, cuts[i])), to = nodeAt(add(wall.a, dir, cuts[i + 1]));
            if (from === to || edges.some((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from))) continue;
            const e = { index: edges.length, wall, from, to, s0: cuts[i], s1: cuts[i + 1], half: half(wall), dir, normal: left(dir), left: null, right: null };
            e.length = e.s1 - e.s0;
            edges.push(e);
            from.outs.push({ edge: e, first: true, d: dir, h: e.half });
            to.outs.push({ edge: e, first: false, d: [-dir[0], -dir[1]], h: e.half });
        }
    }
    for (const n of nodes) {
        n.outs.sort((a, b) => Math.atan2(a.d[1], a.d[0]) - Math.atan2(b.d[1], b.d[0]));
        resolve(n);
    }
    return { nodes, edges, ...facesOf(nodes, edges) };
}

// ---- Joints ----

// Left and right as seen going out of the joint; the edge keeps them as seen from its a to its b.
function put(o, L, M, R) {
    const { edge, first } = o;
    o.end = first ? { l: L, m: M, r: R, gl: 0, gr: 0 } : { l: R, m: M, r: L, gl: 0, gr: 0 };
    if (first) edge.start = o.end; else edge.end = o.end;
}
const cover = (o, onLeft, by) => { const k = onLeft === o.first ? 'gl' : 'gr'; o.end[k] = Math.max(o.end[k], by); };

function resolve(node) {
    const { p, outs } = node, square = (o) => put(o, add(p, left(o.d), o.h), p, add(p, left(o.d), -o.h));
    if (outs.length === 1) { square(outs[0]); outs[0].end.open = true; return; }
    const most = Math.max(...outs.map((o) => o.h)), thick = outs.filter((o) => o.h > most - 1e-6);
    const straight = (list) => { for (const a of list) for (const b of outs) if (a !== b && dot(a.d, b.d) < STRAIGHT) return [a, b]; return null; };
    // Two thick walls in line go through; two that turn are mitred; a thick one alone goes on in what is in line with it.
    const pair = thick.length === 1 ? straight(thick) : thick.flatMap((a, i) => thick.slice(i + 1).filter((b) => dot(a.d, b.d) < STRAIGHT).map((b) => [a, b]))[0];
    const main = pair || (thick.length > 1 ? thick : outs);
    if (pair) pair.forEach(square); else mitre(node, main, square);
    for (const o of outs) if (!main.includes(o)) { o.butt = true; butt(p, o, main); }
}
const TURN = 2 * Math.PI, turnTo = (a, b) => (Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]) + 2 * TURN) % TURN;
// Between two walls that end at a mitred corner of thicker ones, the corner itself comes out into the room.
function cornersAt({ p, corners }, from, to) {
    return !corners || !from.butt || !to.butt ? [] : corners.filter((c) => turnTo(from.d, sub(c, p)) < turnTo(from.d, to.d));
}

function mitre(node, list, square) {
    const { p } = node, corners = list.map((a, i) => {
        const b = list[(i + 1) % list.length], q = add(p, left(a.d), a.h), t = meet(q, a.d, add(p, left(b.d), -b.h), b.d);
        const x = t === null ? null : add(q, a.d, t);
        return x && dist(x, p) < 5 * Math.max(a.h, b.h) ? x : null;
    });
    // Walls that meet at too sharp an angle are cut square.
    if (corners.some((c) => !c)) { list.forEach(square); return; }
    node.corners = corners;
    list.forEach((o, i) => put(o, corners[i], p, corners[(i + list.length - 1) % list.length]));
}

// Ends at the face of what goes through.
function butt(p, o, main) {
    const n = left(o.d), reach = (side) => {
        let t = 0;
        for (const m of main) {
            const f = left(m.d), s = Math.sign(dot(o.d, f));
            if (Math.abs(dot(o.d, f)) < 0.02) continue;
            t = Math.max(t, meet(add(p, n, side * o.h), o.d, add(p, f, s * m.h), m.d));
        }
        return t;
    };
    const L = add(add(p, n, o.h), o.d, reach(1)), R = add(add(p, n, -o.h), o.d, reach(-1));
    put(o, L, [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2], R);
    for (const m of main) {
        if (m.edge.wall.type !== o.edge.wall.type) continue;
        cover(m, dot(o.d, left(m.d)) > 0, Math.max(0, dot(sub(L, p), m.d), dot(sub(R, p), m.d)));
    }
}

/** Where an end cuts the wall at a distance to the left of its middle. */
export function cutAt(end, half, off) {
    const t = clamp(off / half, -1, 1), to = t >= 0 ? end.l : end.r, k = Math.abs(t);
    return [end.m[0] + (to[0] - end.m[0]) * k, end.m[1] + (to[1] - end.m[1]) * k];
}

/** The ground a stretch of an edge covers between two distances to the left of its middle: from `s0` to `s1` along the wall, to its very ends where they are the edge's. */
export function footprint(edge, s0 = edge.s0, s1 = edge.s1, off0 = -edge.half, off1 = edge.half) {
    const { wall, half, dir, normal } = edge, at = (s, off) => add(add(wall.a, dir, s), normal, off);
    const start = s0 <= edge.s0 + 1e-9, end = s1 >= edge.s1 - 1e-9, ring = [];
    const across = off0 < -1e-9 && off1 > 1e-9;
    ring.push(start ? cutAt(edge.start, half, off0) : at(s0, off0), end ? cutAt(edge.end, half, off0) : at(s1, off0));
    if (end && across) ring.push(edge.end.m);
    ring.push(end ? cutAt(edge.end, half, off1) : at(s1, off1), start ? cutAt(edge.start, half, off1) : at(s0, off1));
    if (start && across) ring.push(edge.start.m);
    return tidy(ring);
}

// ---- Rooms ----

function facesOf(nodes, edges) {
    const seen = new Set(), loops = [], key = (o) => o.edge.index * 2 + (o.first ? 0 : 1);
    for (const node of nodes) for (const start of node.outs) {
        if (seen.has(key(start))) continue;
        const axis = [], points = [], sides = [];
        let o = start, guard = edges.length * 2 + 2;
        while (!seen.has(key(o)) && guard-- > 0) {
            seen.add(key(o));
            const { edge, first } = o;
            axis.push(first ? edge.from.p : edge.to.p);
            points.push(...(first ? [edge.start.l, edge.end.l] : [edge.end.r, edge.start.r]));
            sides.push({ edge, left: first });
            // At the next joint, the wall to the right of the one that came in.
            const next = first ? edge.to : edge.from, i = next.outs.findIndex((q) => q.edge === edge && q.first !== first);
            o = next.outs[(i + next.outs.length - 1) % next.outs.length];
            points.push(...cornersAt(next, o, next.outs[i]));
        }
        loops.push({ axis, area: areaOf(axis), ring: tidy(points), sides });
    }
    const rooms = loops.filter((f) => f.area > 1e-4 && areaOf(f.ring) > 1e-3).map((f) => ({ ring: f.ring, axis: tidy(f.axis), sides: f.sides, holes: [] }));
    const outlines = [];
    for (const f of loops) {
        if (f.area > 1e-4) continue;
        const ring = forward(f.ring), p = f.axis[0];
        // Walls that stand by themselves within a room are a hole in it.
        const about = rooms.filter((r) => !f.sides.some((s) => r.sides.some((t) => t.edge === s.edge)) && inside(p, r.ring)).sort((a, b) => areaOf(a.ring) - areaOf(b.ring))[0];
        if (about) { about.holes.push(ring); f.within = about; } else if (Math.abs(f.area) > 1e-4) outlines.push(ring);
    }
    for (const r of rooms) {
        r.area = areaOf(r.ring) - r.holes.reduce((n, h) => n + areaOf(h), 0);
        r.perimeter = perimeterOf(r.ring) + r.holes.reduce((n, h) => n + perimeterOf(h), 0);
        r.box = boxOf(r.ring);
        r.middle = roomiest(r.ring, r.holes).at;
        for (const { edge, left: on } of r.sides) edge[on ? 'left' : 'right'] = r;
    }
    for (const f of loops) if (f.within) for (const { edge, left: on } of f.sides) edge[on ? 'left' : 'right'] = f.within;
    for (const e of edges) {
        e.exterior = !e.left !== !e.right;
        e.outside = e.exterior ? (e.left ? -1 : 1) : 0;   // 1: outside is on the left
    }
    return { rooms, outlines: outlines.sort((a, b) => areaOf(b) - areaOf(a)) };
}

/** The clear width and length of a room: of the narrowest strip that holds it and across that. */
export function spanOf(ring) {
    let best = null;
    for (const [a, b] of edgesOf(ring)) {
        const d = unit(sub(b, a)), n = left(d), along = ring.map((p) => dot(p, d)), over = ring.map((p) => dot(p, n));
        const w = Math.max(...over) - Math.min(...over), l = Math.max(...along) - Math.min(...along);
        if (!best || Math.min(w, l) < best[0] - 1e-9) best = [Math.min(w, l), Math.max(w, l)];
    }
    return best;
}
