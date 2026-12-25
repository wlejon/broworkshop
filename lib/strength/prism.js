// lib/strength/prism.js — a long part with thin walls and the same section all along (a tube,
// a hollow beam) in elements. Elements as small as its wall is thick all over would be a
// hundred thousand; here its section is meshed once and stacked in layers that are longer
// than the wall is thick, as the stress changes slowly along it.

import { mesh as flat, polygon } from '/lib/model/fem/mesh.js';
import { layered } from '/lib/model/fem/solid.js';
import { cross, dot, minus, unit } from './features.js';

/** Layers are no longer than this many times the size of the section's triangles. */
const LONG = 10;

/** How thick a part is, as a wall: twice its volume for its surface. */
export const thinOf = (part) => (2 * part.volume) / part.faces().reduce((s, f) => s + f.area, 0);

/** { mesh, ids }: elements of about `size` by their number, and the face that each triangle of the surface is of; null where the part is not such a one. */
export function prism(part, size, chord) {
    const thin = thinOf(part);
    if (!(thin < 0.8 * size)) return null;
    const planes = part.faces((f) => f.type === 'plane'), { size: box } = part.bounds;
    for (const top of planes) {
        const a = Array.from(top.normal), across = planes.filter((f) => Math.abs(dot(f.normal, a)) > 1 - 1e-6), low = across.find((f) => dot(f.normal, a) < 0);
        if (across.length !== 2 || !low) continue;
        const long = dot(minus(top.center, low.center), a);
        if (long < 0.7 * Math.max(...box) || long < 8 * thin) continue;
        const section = sectionOf(part.mesh({ chord: Math.min(chord, thin / 50) }), a, top.id, low.id, new Set(part.faces((f) => f.type === 'cylinder').map((f) => f.id)), 1.5 * thin);
        if (!section) continue;
        const { outline, holes, u, v } = section, m = flat({ outline, holes, size: 1.5 * thin }), wanted = (8.5 * part.volume) / size ** 3, layers = Math.max(Math.ceil(long / (LONG * 1.5 * thin)), Math.round(wanted / (3 * m.count))), from = dot(low.center, a);
        const mesh = layered(m, [{ depth: long, count: layers }], { from, front: String(top.id), back: String(low.id) });
        // Stood where the part stands.
        for (const list of [mesh.positions, mesh.normal, mesh.slopes]) for (let i = 0; i < list.length; i += 3) { const p = [list[i], list[i + 1], list[i + 2]]; for (let k = 0; k < 3; k++) list[i + k] = p[0] * u[k] + p[1] * v[k] + p[2] * a[k]; }
        return { mesh, ids: mesh.face.map(Number) };
    }
    return null;
}

const areaOf = (P) => P.reduce((s, [x, y], i) => { const [r, w] = P[(i + 1) % P.length]; return s + (x * w - r * y) / 2; }, 0);
/** A circle with fewer corners, its sides about `side` long, that encloses as much as it did. */
function fewer({ points, names }, side) {
    const n = points.length, around = points.reduce((s, p, i) => { const q = points[(i + 1) % n]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0), want = Math.max(12, Math.ceil(around / side));
    if (want >= n) return { points, names };
    const at = Array.from({ length: want }, (_, i) => Math.floor((i * n) / want)), kept = at.map((i) => points[i]), by = Math.sqrt(areaOf(points) / areaOf(kept)), mid = [0, 1].map((k) => points.reduce((s, p) => s + p[k], 0) / n);
    return { points: kept.map((p) => p.map((v, k) => mid[k] + by * (v - mid[k]))), names: at.map((i) => names[i]) };
}

/** The section square to `a` as outlines whose edges are called by the faces that stand on them; null where a face is not along `a`. `round`: the faces that are cylinders. */
function sectionOf({ positions: X, indices: T, faces }, a, top, low, round, long) {
    const at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], span = X.reduce((m, q) => Math.max(m, Math.abs(q)), 0), key = (p) => p.map((q) => Math.round(q / (1e-6 * span))).join(), side = new Map(), rim = new Map();
    for (let t = 0; t < faces.length; t++) {
        if (faces[t] === low) continue;
        const P = [0, 1, 2].map((k) => at(T[3 * t + k])), n = cross(minus(P[1], P[0]), minus(P[2], P[0]));
        if (faces[t] !== top && Math.abs(dot(n, a)) > 1e-3 * Math.hypot(...n)) return null;
        for (let k = 0; k < 3; k++) { const p = P[k], q = P[(k + 1) % 3], one = key(p), two = key(q); if (faces[t] !== top) side.set(`${two}|${one}`, faces[t]); else if (!rim.delete(`${two}|${one}`)) rim.set(`${one}|${two}`, { p, one, two }); }
    }
    const next = new Map();
    for (const [k, e] of rim) { const id = side.get(k); if (id === undefined || next.has(e.one)) return null; next.set(e.one, { ...e, id }); }
    const u = unit(cross(Math.abs(a[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], a)), v = cross(a, u), loops = [];
    while (next.size) {
        const points = [], names = [];
        let e = next.values().next().value;
        while (e) { next.delete(e.one); points.push([dot(e.p, u), dot(e.p, v)]); names.push(String(e.id)); e = next.get(e.two); }
        if (points.length < 3) return null;
        loops.push({ ...(names.every((n) => round.has(Number(n))) ? fewer({ points, names }, long) : { points, names }), area: areaOf(points) });
    }
    // Seen from outside the outline runs to the left, the holes in it to the right.
    const outer = loops.filter((l) => l.area > 0);
    return outer.length === 1 ? { outline: polygon(outer[0].points, outer[0].names), holes: loops.filter((l) => l.area < 0).map((l) => polygon(l.points, l.names)), u, v } : null;
}
