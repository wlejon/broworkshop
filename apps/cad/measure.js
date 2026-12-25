// measure.js — what a face or an edge is, and what is between two of them. An item is
// { kind: 'face' | 'edge', data, point }: a CadFace or a CadEdge, and where it was picked.

import { add, dot, len, sub, unit } from './trace.js';

/** A number as it is read: three places at most. */
export const mm = (v) => String(+v.toFixed(3) || 0);
const degrees = (v) => `${+v.toFixed(2) || 0}°`;
const area = (v) => (v >= 1000 ? `${+(v / 100).toFixed(2)} cm²` : `${+v.toFixed(2)} mm²`);

/** One line about an item. */
export function describe({ kind, data: d }) {
    if (kind === 'edge') {
        if (d.type === 'line') return `Edge, ${mm(d.length)} long`;
        if (d.type === 'circle') return d.closed ? `Circle ⌀${mm(2 * d.radius)}` : `Arc R${mm(d.radius)}, ${mm(d.length)} long`;
        return `Curved edge, ${mm(d.length)} long`;
    }
    const size = area(d.area);
    switch (d.type) {
        case 'plane': return `Flat face, ${size}`;
        case 'cylinder': return `${d.inward ? 'Hole' : 'Round'} ⌀${mm(2 * d.radius)}, ${size}`;
        case 'cone': return `Cone, ${degrees(2 * d.angle)} across, ${size}`;
        case 'sphere': return `Sphere R${mm(d.radius)}, ${size}`;
        case 'torus': return `Ring R${mm(d.radius)}, tube R${mm(d.tube)}, ${size}`;
        case 'helix': return `Thread, pitch ${mm(d.pitch)}`;
        default: return `Curved face, ${size}`;
    }
}

// What an item is to a measure: a plane, a line that may be an axis, or a place.
function shapeOf({ kind, data: d, point }) {
    if (kind === 'face' && d.type === 'plane') return { is: 'plane', at: point, way: d.normal };
    if (kind === 'edge' && d.type === 'line') return { is: 'line', at: d.start, way: d.direction };
    if (d.axis && kind === 'edge' && d.center) return { is: 'line', at: d.center, way: d.axis, axis: true };
    if (d.axis && d.origin) return { is: 'line', at: d.origin, way: d.axis, axis: true };
    if (kind === 'face' && d.type === 'sphere') return { is: 'place', at: d.origin || d.center };
    return { is: 'place', at: point };
}
const onto = (p, { at, way }) => add(at, way, dot(sub(p, at), way));
const drop = (p, { at, way }) => add(p, way, -dot(sub(p, at), way));

/** What is between two items: { text, a, b }, the two places that the distance is between, or none for an angle. */
export function between(first, second) {
    const a = shapeOf(first), b = shapeOf(second);
    const far = (p, q, what) => ({ text: `${mm(len(sub(p, q)))} ${what}`, value: len(sub(p, q)), a: p, b: q });
    if (a.is === 'place' && b.is === 'place') return far(a.at, b.at, 'between the two places');
    if (a.is === 'place' || b.is === 'place') {
        const [p, o, turned] = a.is === 'place' ? [a, b, false] : [b, a, true], q = o.is === 'plane' ? drop(p.at, o) : onto(p.at, o), r = far(p.at, q, o.is === 'plane' ? 'to the plane' : o.axis ? 'to the axis' : 'to the line');
        return turned ? { ...r, a: r.b, b: r.a } : r;
    }
    const c = Math.min(1, Math.abs(dot(a.way, b.way))), along = c > 1 - 1e-9;
    if (a.is === 'plane' && b.is === 'plane') {
        if (along) return far(first.point, drop(first.point, b), 'apart');
        return { text: `${degrees(Math.acos(dot(a.way, b.way)) * 180 / Math.PI)} between their ways out`, value: Math.acos(dot(a.way, b.way)) * 180 / Math.PI };
    }
    if (a.is === 'line' && b.is === 'line') {
        if (along) { const p = onto(first.point, a); return far(p, onto(p, b), a.axis && b.axis ? 'between axes' : 'apart'); }
        return { text: `${degrees(Math.acos(c) * 180 / Math.PI)} between them`, value: Math.acos(c) * 180 / Math.PI };
    }
    const [plane, line] = a.is === 'plane' ? [a, b] : [b, a];
    if (c < 1e-9) { const p = onto(a.is === 'line' ? first.point : second.point, line); return far(p, drop(p, plane), line.axis ? 'from axis to face' : 'apart'); }
    if (c > 1 - 1e-9) return { text: 'Square to each other', value: 90 };
    return { text: `${degrees(90 - Math.acos(c) * 180 / Math.PI)} from the face`, value: 90 - Math.acos(c) * 180 / Math.PI };
}

/** An edge as points along it, for drawing and for finding it under the pointer. */
export function pointsOf(e) {
    if (e.type !== 'circle' || !e.center) return e.closed ? [e.mid] : e.type === 'line' ? [e.start, e.end] : [e.start, e.mid, e.end];
    const from = sub(e.start, e.center), r = len(from), u = unit(from), k = e.axis, v = [k[1] * u[2] - k[2] * u[1], k[2] * u[0] - k[0] * u[2], k[0] * u[1] - k[1] * u[0]];
    const turn = (p) => { const w = sub(p, e.center), a = Math.atan2(dot(w, v), dot(w, u)); return a < 0 ? a + 2 * Math.PI : a; };
    let sweep = 2 * Math.PI;
    if (!e.closed) { sweep = turn(e.end); if (turn(e.mid) > sweep) sweep -= 2 * Math.PI; }
    const n = Math.max(4, Math.ceil(Math.abs(sweep) / 0.1));
    return Array.from({ length: n + 1 }, (_, i) => { const a = (sweep * i) / n; return add(add(e.center, u, r * Math.cos(a)), v, r * Math.sin(a)); });
}
