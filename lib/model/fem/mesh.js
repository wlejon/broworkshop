// lib/model/fem/mesh.js — triangles in an outline: with holes, with regions of
// other material, small where asked, and no thinner than an angle.
//
//   const m = mesh({ outline: rectangle(0, 0, 2, 1), holes: [circle(1, 0.5, 0.2, 'hole')], size: 0.1 });
//   m.count; m.trust;          // { smallestAngle, triangles, nodes, rounds, thin }
//   mesh({ outline, size: (x, y) => 0.02 + 0.1 * Math.hypot(x, y) });
//   mesh({ outline, regions: { copper: rectangle(...) }, size });    // elsewhere the region is 'body'
//
// An outline's edges have names, which loads and supports are given by:
// rectangle's are bottom, right, top, left; polygon([[x, y], ...], [names]).
//
// The points come from refining a Delaunay triangulation (Ruppert): an edge of
// the outline that is missing or has a point too near is halved, and a triangle
// that is too large or too thin gets a point at its circumcentre.

import { fail, only, show } from "../errors.js";

/** Its points in order, either way round, and a name for each edge (the i-th from point i to the next). */
export function polygon(points, names = 'edge') {
    if (points.length < 3) fail('input', 'polygon: fewer than three points');
    return { points: points.map((p) => [p[0], p[1]]), names: points.map((_, i) => (Array.isArray(names) ? names[i] ?? 'edge' : names)) };
}
export function rectangle(x, y, w, h, names = ['bottom', 'right', 'top', 'left']) { return polygon([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], names); }
/** Its boundary stays round however fine the mesh. */
export function circle(x, y, r, name = 'circle') {
    const c = polygon(Array.from({ length: 8 }, (_, k) => [x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4)]), name), onto = (p) => { const d = Math.hypot(p[0] - x, p[1] - y); return [x + ((p[0] - x) * r) / d, y + ((p[1] - y) * r) / d]; };
    return { ...c, curves: c.points.map(() => onto) };
}
/** An outline from stretches: [x, y] goes straight to it, { arc: [cx, cy], to: [x, y], turn: 1 | -1 } round the centre, and either may carry a `name` for the edge that ends there. */
export function path(start, ...stretches) {
    const points = [start.slice(0, 2)], names = [], curves = [];
    for (const s of stretches) {
        const from = points[points.length - 1], to = Array.isArray(s) ? s : s.to, name = (Array.isArray(s) ? s[2] : s.name) || 'edge';
        if (Array.isArray(s) || !s.arc) { points.push([to[0], to[1]]); names.push(name); curves.push(null); continue; }
        const [cx, cy] = s.arc, r = Math.hypot(from[0] - cx, from[1] - cy), a = Math.atan2(from[1] - cy, from[0] - cx), turn = s.turn || 1;
        if (Math.abs(Math.hypot(to[0] - cx, to[1] - cy) - r) > 1e-6 * r) fail('input', `path: the arc about ${cx}, ${cy} starts ${show(r)} from its centre and does not end so`);
        let b = Math.atan2(to[1] - cy, to[0] - cx);
        while ((b - a) * turn <= 1e-12) b += 2 * Math.PI * turn;
        const n = Math.max(1, Math.ceil(Math.abs(b - a) / (Math.PI / 4))), onto = (p) => { const d = Math.hypot(p[0] - cx, p[1] - cy); return [cx + ((p[0] - cx) * r) / d, cy + ((p[1] - cy) * r) / d]; };
        for (let k = 1; k <= n; k++) { const t = a + ((b - a) * k) / n; points.push(k === n ? [to[0], to[1]] : [cx + r * Math.cos(t), cy + r * Math.sin(t)]); names.push(name); curves.push(onto); }
    }
    const [p, q] = [points[0], points[points.length - 1]];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-12 * (1 + Math.abs(p[0]) + Math.abs(p[1]))) points.pop(); else { names.push('edge'); curves.push(null); }
    return { points, names, curves };
}

const area2 = (P, a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
function within(points, x, y) { let n = false; for (let i = 0, j = points.length - 1; i < points.length; j = i++) { const [a, b] = points[i], [c, d] = points[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) n = !n; } return n; }
const shoelace = (P) => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

export class Mesh {
    /** x, y by node; triangles counterclockwise by threes; region a name for each; edges [{ a, b, name, curve }], the domain on the left of a to b. */
    constructor(x, y, triangles, region, edges, spec) { Object.assign(this, { x, y, triangles, region, edges, spec, count: triangles.length / 3 }); this.bins = null; }
    get names() { return [...new Set(this.edges.map((e) => e.name))]; }
    /** The smallest angle of triangle t, in degrees. */
    angle(t) { const { x, y, triangles: T } = this; let least = 180; for (let k = 0; k < 3; k++) { const a = T[3 * t + k], b = T[3 * t + ((k + 1) % 3)], c = T[3 * t + ((k + 2) % 3)], ux = x[b] - x[a], uy = y[b] - y[a], vx = x[c] - x[a], vy = y[c] - y[a]; least = Math.min(least, (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI); } return least; }
    area(t) { const { x, y, triangles: T } = this, a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2]; return ((x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a])) / 2; }

    /** The triangle at a point and the point's shares of its corners, or the nearest triangle's where it lies just outside; null further off. */
    find(px, py) {
        const { x, y, triangles: T } = this;
        if (!this.bins) {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (let i = 0; i < x.length; i++) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]); }
            const s = Math.sqrt(((x1 - x0) * (y1 - y0)) / Math.max(1, this.count)) * 1.5, nx = Math.max(1, Math.ceil((x1 - x0) / s)), ny = Math.max(1, Math.ceil((y1 - y0) / s)), cell = Array.from({ length: nx * ny }, () => []);
            const cx = (v) => Math.max(0, Math.min(nx - 1, Math.floor((v - x0) / s))), cy = (v) => Math.max(0, Math.min(ny - 1, Math.floor((v - y0) / s)));
            for (let t = 0; t < this.count; t++) { const X = [0, 1, 2].map((k) => x[T[3 * t + k]]), Y = [0, 1, 2].map((k) => y[T[3 * t + k]]), g = 0.1 * s; for (let j = cy(Math.min(...Y) - g); j <= cy(Math.max(...Y) + g); j++) for (let i = cx(Math.min(...X) - g); i <= cx(Math.max(...X) + g); i++) cell[j * nx + i].push(t); }
            this.bins = { cell, nx, cx, cy };
        }
        const { cell, nx, cx, cy } = this.bins;
        let best = null, off = -0.2;
        for (const t of cell[cy(py) * nx + cx(px)]) {
            const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2], d = 2 * this.area(t), l0 = ((x[b] - px) * (y[c] - py) - (y[b] - py) * (x[c] - px)) / d, l1 = ((x[c] - px) * (y[a] - py) - (y[c] - py) * (x[a] - px)) / d, l2 = 1 - l0 - l1, m = Math.min(l0, l1, l2);
            if (m > off) { off = m; best = { t, l: [l0, l1, l2] }; if (m >= 0) break; }
        }
        return best;
    }
}

/**
 * { outline, holes: [...], regions: { name: outline }, size, angle, most }.
 * `size` is the edge length wanted, a number or a function of x and y; `angle`
 * the smallest allowed, in degrees (up to about 30).
 */
export function mesh(spec) {
    only('mesh', spec, ['outline', 'holes', 'regions', 'size', 'angle', 'most']);
    const { outline, holes = [], regions = {}, angle = 25, most = 200000 } = spec, loops = [outline, ...holes, ...Object.values(regions)];
    if (!outline || !outline.points) fail('input', 'mesh: an outline is wanted, from polygon(), rectangle(), circle() or path()');
    if (!(angle >= 0 && angle <= 32)) fail('input', `mesh: an angle of ${angle}; above 32 degrees there may be no end`);
    const box = outline.points.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]), span = Math.hypot(box[2] - box[0], box[3] - box[1]);
    const given = spec.size ?? span / 20, size = typeof given === 'function' ? given : () => given, near = 1e-9 * span;
    if (typeof given === 'number' && !(given > 0)) fail('input', `mesh: a size of ${given}`);

    // --- the outlines as segments; a point two of them share is one point ---
    const P = [], corner = [], find = new Map(), segs = [];
    const point = (x, y) => { const i = Math.round(x / (4 * near)), j = Math.round(y / (4 * near)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of find.get(`${i + a},${j + b}`) || []) if (Math.hypot(P[k][0] - x, P[k][1] - y) < 2 * near) return k; const key = `${i},${j}`; P.push([x, y]); corner.push(false); if (!find.has(key)) find.set(key, []); find.get(key).push(P.length - 1); return P.length - 1; };
    loops.forEach((loop, which) => {
        const n = loop.points.length, ids = loop.points.map(([x, y]) => { if (!(Number.isFinite(x) && Number.isFinite(y))) fail('input', `mesh: a point at ${x}, ${y}`); return point(x, y); });
        if (Math.abs(shoelace(loop.points)) < 1e-12 * span * span) fail('input', 'mesh: an outline encloses nothing');
        for (let i = 0; i < n; i++) if (ids[i] !== ids[(i + 1) % n]) { const a = ids[i], b = ids[(i + 1) % n]; if (!segs.some((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a))) segs.push({ a, b, name: loop.names[i], curve: loop.curves ? loop.curves[i] : null, inner: which > holes.length }); }
    });
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
        const s = segs[i], t = segs[j], shared = s.a === t.a || s.a === t.b ? s.a : s.b === t.a || s.b === t.b ? s.b : -1;
        if (shared < 0) { if (area2(P, s.a, s.b, t.a) * area2(P, s.a, s.b, t.b) < 0 && area2(P, t.a, t.b, s.a) * area2(P, t.a, t.b, s.b) < 0) fail('input', `mesh: the edges "${s.name}" and "${t.name}" cross near ${P[s.a].map(show).join(', ')}`); continue; }
        const p = P[s.a === shared ? s.b : s.a], q = P[t.a === shared ? t.b : t.a], o = P[shared], ux = p[0] - o[0], uy = p[1] - o[1], vx = q[0] - o[0], vy = q[1] - o[1];
        if ((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)) > 0.5) corner[shared] = true;
    }

    const full = () => fail('step', `mesh: more than ${most} points. The size may be too small, or two edges meet at too sharp an angle`);
    const add = (p) => { P.push(p); corner.push(false); if (P.length > most) full(); return P.length - 1; };
    /** Halves a segment; at a sharp corner by powers of two from it, so that neighbours do not chase each other. */
    const halve = (s) => {
        const A = P[s.a], B = P[s.b], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        let f = 0.5;
        if (corner[s.a] !== corner[s.b]) { const d = 2 ** Math.round(Math.log2(L / 2 / span)) * span, g = Math.max(0.25, Math.min(0.75, d / L)); f = corner[s.a] ? g : 1 - g; }
        let m = [A[0] + f * (B[0] - A[0]), A[1] + f * (B[1] - A[1])];
        if (s.curve) m = s.curve(m);
        const k = add(m);
        return [{ ...s, b: k }, { ...s, a: k }];
    };
    const divide = (which) => { const out = []; for (const s of segs) if (which.has(s)) out.push(...halve(s)); else out.push(s); segs.length = 0; for (const s of out) segs.push(s); };
    const length = (s) => Math.hypot(P[s.a][0] - P[s.b][0], P[s.a][1] - P[s.b][1]), at = (s) => size((P[s.a][0] + P[s.b][0]) / 2, (P[s.a][1] + P[s.b][1]) / 2);
    for (;;) { const long = new Set(segs.filter((s) => { const h = at(s); if (!(h > 0)) fail('input', `mesh: the size at ${P[s.a].map(show).join(', ')} is ${h}`); return length(s) > 1.3 * h; })); if (!long.size) break; divide(long); }

    // Of one size, an even pattern inside is better than any refining.
    if (typeof given === 'number') {
        const h = given, dy = (h * Math.sqrt(3)) / 2, solid = loops.slice(0, 1 + holes.length).map((l) => l.points);
        if (((box[2] - box[0]) * (box[3] - box[1])) / (h * dy) > most) full();
        const cells = new Map(), key = (x, y) => `${Math.floor(x / h)},${Math.floor(y / h)}`;
        for (const s of segs) { const [a, b] = [P[s.a], P[s.b]]; for (const f of [0, 0.5]) { const p = [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])], k = key(...p); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); } }
        const free = (x, y) => { const i = Math.floor(x / h), j = Math.floor(y / h); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of cells.get(`${i + a},${j + b}`) || []) if (Math.hypot(p[0] - x, p[1] - y) < 0.7 * h) return false; return true; };
        for (let r = 0, y = box[1] + dy / 2; y < box[3]; y += dy, r++) for (let x = box[0] + (r % 2 ? h / 2 : h / 4); x < box[2]; x += h) if (free(x, y) && within(solid[0], x, y) && !solid.slice(1).some((l) => within(l, x, y))) add([x, y]);
    }

    // --- refining ---
    const ratio = angle > 0 ? 1 / (2 * Math.sin((angle * Math.PI) / 180)) : Infinity, round = insideOf(loops);
    let T, H, keep, comp, rounds = 0, thin = 0;
    for (;; rounds++) {
        if (rounds > 400) fail('step', 'mesh: refining does not come to an end; ask for a smaller angle');
        const flat = new Float64Array(2 * P.length);
        P.forEach((p, i) => { flat[2 * i] = p[0]; flat[2 * i + 1] = p[1]; });
        ({ triangles: T, halfedges: H } = bro.geo.delaunay(flat));
        const n = P.length, edge = new Map(), mark = (a, b) => (a < b ? a * n + b : b * n + a);
        for (let e = 0; e < T.length; e++) { const a = T[e], b = T[e % 3 === 2 ? e - 2 : e + 1], k = mark(a, b); if (!edge.has(k)) edge.set(k, []); edge.get(k).push(e); }
        const split = new Set();
        for (const s of segs) {
            const list = edge.get(mark(s.a, s.b)), [a, b] = [P[s.a], P[s.b]];
            if (!list) { split.add(s); continue; }
            if (length(s) < 1e-4 * at(s)) continue;
            for (const e of list) { const v = T[e % 3 === 0 ? e + 2 : e - 1], c = P[v]; if ((a[0] - c[0]) * (b[0] - c[0]) + (a[1] - c[1]) * (b[1] - c[1]) < -1e-9 * length(s) ** 2 && !sharp(s, v)) { split.add(s); break; } }
        }
        if (split.size) { divide(split); continue; }

        // Parts that segments divide are each wholly in or out.
        const fence = new Set(segs.map((s) => mark(s.a, s.b))), tris = T.length / 3;
        comp = new Int32Array(tris).fill(-1);
        const biggest = [];
        for (let t = 0; t < tris; t++) {
            if (comp[t] >= 0) continue;
            const c = biggest.length, stack = [t];
            let best = t, size2 = 0;
            comp[t] = c;
            while (stack.length) { const u = stack.pop(), A = Math.abs(area2(P, T[3 * u], T[3 * u + 1], T[3 * u + 2])); if (A > size2) { size2 = A; best = u; } for (let k = 0; k < 3; k++) { const e = 3 * u + k, o = H[e]; if (o < 0 || comp[(o / 3) | 0] >= 0 || fence.has(mark(T[e], T[3 * u + ((k + 1) % 3)]))) continue; comp[(o / 3) | 0] = c; stack.push((o / 3) | 0); } }
            biggest.push(best);
        }
        keep = biggest.map((t) => { const x = (P[T[3 * t]][0] + P[T[3 * t + 1]][0] + P[T[3 * t + 2]][0]) / 3, y = (P[T[3 * t]][1] + P[T[3 * t + 1]][1] + P[T[3 * t + 2]][1]) / 3; if (!round(0, x, y)) return null; for (let k = 1; k <= holes.length; k++) if (round(k, x, y)) return null; let name = 'body'; Object.keys(regions).forEach((r, k) => { if (round(1 + holes.length + k, x, y)) name = r; }); return name; });

        const bad = [];
        thin = 0;
        for (let t = 0; t < tris; t++) {
            if (!keep[comp[t]]) continue;
            const v = [T[3 * t], T[3 * t + 1], T[3 * t + 2]], [a, b, c] = v.map((i) => P[i]), bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], d = 2 * (bx * cy - by * cx), B = bx * bx + by * by, C = cx * cx + cy * cy, L = [Math.hypot(bx, by), Math.hypot(cx - bx, cy - by), Math.hypot(cx, cy)], least = Math.min(...L), greatest = Math.max(...L);
            if (Math.abs(d) < 1e-14 * greatest * greatest) { thin++; continue; }
            const ux = (cy * B - by * C) / d, uy = (bx * C - cx * B) / d, R = Math.hypot(ux, uy), h = size((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3), slim = R > ratio * least;
            // A thin one across a sharp corner cannot be helped.
            if (slim && greatest <= 1.6 * h) { const k = L.indexOf(least), p = v[k], q = v[(k + 1) % 3], o = v[(k + 2) % 3]; if (corner[o] || least < 1e-3 * h || across(p, q)) { thin++; continue; } }
            if (greatest > 1.6 * h || slim) bad.push({ R, x: a[0] + ux, y: a[1] + uy, h: Math.min(R, h) });
        }
        if (!bad.length) break;
        bad.sort((p, q) => q.R - p.R);
        const cut = new Set(), put = new Map(), g = Math.max(...bad.map((b) => b.h)), key = (i, j) => `${i},${j}`;
        let added = 0;
        for (const b of bad) {
            const i = Math.floor(b.x / g), j = Math.floor(b.y / g);
            let clear = true;
            for (let u = -1; clear && u <= 1; u++) for (let w = -1; clear && w <= 1; w++) for (const o of put.get(key(i + u, j + w)) || []) if (Math.hypot(o.x - b.x, o.y - b.y) < 0.9 * Math.min(o.h, b.h)) { clear = false; break; }
            if (!clear) continue;
            let blocked = false;
            for (const s of segs) { const p = P[s.a], q = P[s.b]; if ((p[0] - b.x) * (q[0] - b.x) + (p[1] - b.y) * (q[1] - b.y) < 0) { blocked = true; if (length(s) > 1e-3 * at(s)) cut.add(s); } }
            if (blocked) continue;
            if (b.x < box[0] || b.x > box[2] || b.y < box[1] || b.y > box[3]) continue;
            if (!put.has(key(i, j))) put.set(key(i, j), []);
            put.get(key(i, j)).push(b); add([b.x, b.y]); added++;
        }
        if (cut.size) divide(cut); else if (!added) { thin += bad.length; break; }
    }
    /** A point that comes near a segment only because both run into one sharp corner. */
    function sharp(s, v) { return segs.some((o) => o !== s && (o.a === v || o.b === v) && [o.a, o.b].some((c) => corner[c] && (c === s.a || c === s.b))); }
    /** Whether p and q lie on two segments that meet at a sharp corner. */
    function across(p, q) { const on = (i) => segs.filter((s) => s.a === i || s.b === i).flatMap((s) => [s.a, s.b]); const A = on(p), B = on(q); return A.some((c) => corner[c] && B.includes(c)); }

    // --- what is inside, numbered anew ---
    const id = new Int32Array(P.length).fill(-1), X = [], Y = [], out = [], names = [], where = new Map();
    const use = (i) => { if (id[i] < 0) { id[i] = X.length; X.push(P[i][0]); Y.push(P[i][1]); } return id[i]; };
    for (let t = 0; t < T.length / 3; t++) {
        const name = keep[comp[t]], v = [T[3 * t], T[3 * t + 1], T[3 * t + 2]], A = area2(P, ...v);
        if (!name || A === 0) continue;
        if (A < 0) v.reverse();
        const u = v.map(use);
        out.push(...u); names.push(name);
        for (let k = 0; k < 3; k++) where.set(u[k] * P.length + u[(k + 1) % 3], names.length - 1);
    }
    if (!names.length) fail('input', 'mesh: nothing lies within the outline and outside its holes');
    const edges = [];
    for (const s of segs) { const a = id[s.a], b = id[s.b]; if (a < 0 || b < 0) continue; const f = where.has(a * P.length + b), r = where.has(b * P.length + a); if (f || r) edges.push({ a: f ? a : b, b: f ? b : a, name: s.name, curve: s.curve, inner: f && r }); }
    const M = new Mesh(Float64Array.from(X), Float64Array.from(Y), Int32Array.from(out), names, edges, spec);
    let least = 180;
    for (let t = 0; t < M.count; t++) least = Math.min(least, M.angle(t));
    M.trust = { smallestAngle: least, triangles: M.count, nodes: X.length, rounds, thin };
    return M;
}

/** (k, x, y): whether a point is within the k-th loop. A curved one is judged by many points on it, not by the few it was given by. */
function insideOf(loops) {
    const shapes = loops.map((l) => (l.curves && l.curves.some(Boolean) ? null : l.points));
    return (k, x, y) => {
        if (shapes[k]) return within(shapes[k], x, y);
        const l = loops[k], dense = [];
        l.points.forEach((p, i) => { const q = l.points[(i + 1) % l.points.length], c = l.curves[i]; for (let f = 0; f < 32; f++) { const m = [p[0] + (f / 32) * (q[0] - p[0]), p[1] + (f / 32) * (q[1] - p[1])]; dense.push(c && f ? c(m) : m); if (!c) break; } });
        shapes[k] = dense;
        return within(dense, x, y);
    };
}
