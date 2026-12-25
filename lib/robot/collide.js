// lib/robot/collide.js — how far an arm is from what stands round it, from
// itself and from another arm.
//
//   const room = new Room(arm, [boxAt([0.5, 0, 0.1], [0.4, 0.6, 0.2], 0, 'table'), meshOf(mesh, pose(), 'vice')]);
//   room.clearance(q);                       // { left, between: ['link 4', 'table'] }
//   room.between(q0, q1);  room.along(motion);
//
// Rods with round ends (segments with a radius) are measured exactly against each other,
// against boxes and against a mesh's triangles. Two boxes, or a box and a triangle, are measured by
// the gap between their faces and edges, which is never more than the true distance. A mesh is
// a skin: what is wholly inside it touches nothing. Ways are followed in steps no longer than the clearance found
// allows, so that nothing is passed through unseen.

import { Random } from '/lib/frame/random.js';
import { about, add, apply, compose, cross, dist, dot, fail, invert, len, only, placeOf, point, pose, poseOf, say, sayTime, sub, times, turn } from './common.js';
import { moveShape, shapeOf } from './arm.js';

/** A box by its middle and whole sizes, turned about the upright by `angle`. */
export const boxAt = (at, size, angle = 0, name = 'box') => ({ name, kind: 'box', half: times(point(size, `${name}'s size`), 0.5), pose: pose(point(at, `${name}'s place`), about([0, 0, 1], angle)) });
export const rodAt = (a, b, r, name = 'rod') => ({ name, ...shapeOf({ a, b, r }, name) });
/** A mesh { positions, indices } standing at a pose. */
export function meshOf(mesh, at = pose(), name = 'mesh') {
    const T = poseOf(at, name), P = mesh.positions, I = mesh.indices || Array.from({ length: P.length / 3 }, (_, i) => i), tris = [];
    if (!P || !(I.length >= 3)) fail('input', `${name}: a mesh has positions and indices`);
    for (let k = 0; k + 2 < I.length; k += 3) tris.push([0, 1, 2].map((e) => { const v = 3 * I[k + e]; return apply(T, [P[v], P[v + 1], P[v + 2]]); }));
    const box = (list) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const t of list) for (const p of t) for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } return { lo, hi }; };
    const node = (list) => {
        const b = box(list);
        if (list.length <= 4) return { ...b, list };
        const d = sub(b.hi, b.lo), k = d.indexOf(Math.max(...d)), s = list.slice().sort((p, q) => p[0][k] + p[1][k] + p[2][k] - q[0][k] - q[1][k] - q[2][k]), m = s.length >> 1;
        return { ...b, kids: [node(s.slice(0, m)), node(s.slice(m))] };
    };
    return { name, kind: 'mesh', tree: node(tris), count: tris.length };
}

// --- distances --------------------------------------------------------------------------------

/** Between two segments. */
export function segments(p, q, a, b) {
    const u = sub(q, p), v = sub(b, a), w = sub(p, a), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), den = A * C - B * B, c01 = (x) => Math.max(0, Math.min(1, x));
    let s = den > 1e-14 * A * C ? c01((B * E - C * D) / den) : 0;
    let t = C > 0 ? (B * s + E) / C : 0;
    if (t < 0 || t > 1 || C === 0) { t = c01(t); s = A > 0 ? c01((B * t - D) / A) : 0; }
    return len(add(add(w, u, s), v, -t));
}
/** From a point to a box about zero: below zero inside. */
const toBox = (p, h) => { const x = Math.abs(p[0]) - h[0], y = Math.abs(p[1]) - h[1], z = Math.abs(p[2]) - h[2]; return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0); };
function rodBox(rod, box) {
    const T = invert(box.pose), a = apply(T, rod.a), d = sub(apply(T, rod.b), a), f = (t) => toBox(add(a, d, t), box.half);
    // The distance to a box is convex along a line, so the least is closed in on.
    let lo = 0, hi = 1, least = Math.min(f(0), f(1));
    const l = len(d);
    if (l > 1e-9) for (let k = 0, c = 0.381966, e = 0.618034, u = f(c), v = f(e); k < 40 && (hi - lo) * l > 1e-7; k++) {
        if (u < v) { hi = e; e = c; v = u; c = lo + 0.381966 * (hi - lo); u = f(c); } else { lo = c; c = e; u = v; e = lo + 0.618034 * (hi - lo); v = f(e); }
        least = Math.min(least, u, v);
    }
    return least - rod.r;
}
const column = (T, k) => [T[k], T[3 + k], T[6 + k]];
function boxBox(A, B) {
    const a = [0, 1, 2].map((k) => column(A.pose, k)), b = [0, 1, 2].map((k) => column(B.pose, k)), d = sub(placeOf(B.pose), placeOf(A.pose));
    let most = -Infinity;
    const gap = (n) => { const l = len(n); if (l < 1e-9) return; let s = Math.abs(dot(d, n)); for (let k = 0; k < 3; k++) s -= A.half[k] * Math.abs(dot(a[k], n)) + B.half[k] * Math.abs(dot(b[k], n)); most = Math.max(most, s / l); };
    for (const n of a) gap(n);
    for (const n of b) gap(n);
    for (const n of a) for (const m of b) gap(cross(n, m));
    return most;
}
function rodTriangle(rod, [a, b, c]) {
    const { a: p, b: q } = rod, n = cross(sub(b, a), sub(c, a)), nn = dot(n, n);
    let least = Math.min(segments(p, q, a, b), segments(p, q, b, c), segments(p, q, c, a));
    if (nn > 1e-30) {
        const inside = (x) => dot(cross(sub(b, a), sub(x, a)), n) >= 0 && dot(cross(sub(c, b), sub(x, b)), n) >= 0 && dot(cross(sub(a, c), sub(x, c)), n) >= 0;
        const l = Math.sqrt(nn), hp = dot(sub(p, a), n) / l, hq = dot(sub(q, a), n) / l;
        if (inside(p)) least = Math.min(least, Math.abs(hp));
        if (inside(q)) least = Math.min(least, Math.abs(hq));
        if (hp * hq < 0 && inside(add(p, sub(q, p), hp / (hp - hq)))) least = 0;
    }
    return least - rod.r;
}
function boxTriangle(box, tri) {
    const T = invert(box.pose), [a, b, c] = tri.map((p) => apply(T, p)), e = [sub(b, a), sub(c, b), sub(a, c)], h = box.half;
    let most = -Infinity;
    const gap = (n) => { const l = len(n); if (l < 1e-9) return; const r = h[0] * Math.abs(n[0]) + h[1] * Math.abs(n[1]) + h[2] * Math.abs(n[2]), x = dot(a, n), y = dot(b, n), z = dot(c, n); most = Math.max(most, (Math.min(x, y, z) - r) / l, (-Math.max(x, y, z) - r) / l); };
    const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const n of axes) gap(n);
    gap(cross(e[0], e[1]));
    for (const n of axes) for (const m of e) gap(cross(n, m));
    return most;
}
function toMesh(s, mesh, upTo) {
    const [lo, hi] = s.kind === 'rod' ? [s.a.map((v, i) => Math.min(v, s.b[i]) - s.r), s.a.map((v, i) => Math.max(v, s.b[i]) + s.r)] : [-1, 1].map((g) => [0, 1, 2].map((i) => s.pose[9 + i] + g * (Math.abs(s.pose[3 * i]) * s.half[0] + Math.abs(s.pose[3 * i + 1]) * s.half[1] + Math.abs(s.pose[3 * i + 2]) * s.half[2])));
    const off = (n) => Math.hypot(...[0, 1, 2].map((i) => Math.max(0, n.lo[i] - hi[i], lo[i] - n.hi[i])));
    let best = upTo;
    const go = (n) => {
        if (off(n) > Math.max(0, best)) return;
        if (n.list) { for (const t of n.list) best = Math.min(best, s.kind === 'rod' ? rodTriangle(s, t) : boxTriangle(s, t)); return; }
        const [p, q] = n.kids;
        if (off(p) <= off(q)) { go(p); go(q); } else { go(q); go(p); }
    };
    go(mesh.tree);
    return best;
}
/** Between two shapes in the world, below zero where they overlap; more than `upTo` is given as `upTo`. */
export function distance(A, B, upTo = Infinity) {
    if (A.kind === 'mesh' && B.kind === 'mesh') fail('input', 'distance: two meshes are not measured against each other; one of them as boxes');
    if (A.kind === 'mesh') return toMesh(B, A, upTo);
    if (B.kind === 'mesh') return toMesh(A, B, upTo);
    if (A.kind === 'rod' && B.kind === 'rod') return Math.min(upTo, segments(A.a, A.b, B.a, B.b) - A.r - B.r);
    if (A.kind === 'box' && B.kind === 'box') return Math.min(upTo, boxBox(A, B));
    return Math.min(upTo, A.kind === 'rod' ? rodBox(A, B) : rodBox(B, A));
}
const ballOf = (s) => (s.kind === 'rod' ? [times(add(s.a, s.b), 0.5), dist(s.a, s.b) / 2 + s.r] : s.kind === 'box' ? [placeOf(s.pose), len(s.half)] : [times(add(s.tree.lo, s.tree.hi), 0.5), dist(s.tree.lo, s.tree.hi) / 2]);

// --- arms among things ------------------------------------------------------------------------

export class Room {
    /**
     * One arm, or a list of them, whose joints are then one list, the first arm's first. `things` are what boxAt, rodAt and meshOf give, or shapes with a name.
     * Links that touch in almost every stand (they are joined there) are not held against each other; with `own: false` no arm is held against itself.
     */
    constructor(arms, things = [], options = {}) {
        only('Room', options, ['margin', 'seed', 'own']);
        this.arms = Array.isArray(arms) ? arms : [arms]; this.margin = options.margin ?? 0.005; this.seed = options.seed ?? 1; this.own = options.own ?? true;
        this.joints = this.arms.flatMap((a) => a.joints); this.n = this.joints.length;
        this.extents = this.arms.flatMap((a) => a.extents);
        this.things = things.map((t, i) => { const s = t.kind ? t : shapeOf(t, t.name || `thing ${i + 1}`); return { name: t.name || `thing ${i + 1}`, shape: s, ball: ballOf(s) }; });
        const many = this.arms.length > 1;
        this.parts = this.arms.flatMap((arm, a) => arm.joints.flatMap((j, i) => j.link.shapes.map((shape) => ({ a, i, shape, name: `${many ? `${arm.name}'s ` : ''}link ${i + 1}` }))));
        this.feet = this.arms.flatMap((arm, a) => arm.foot.map((s) => { const shape = moveShape(arm.base, s); return { a, name: `${many ? `${arm.name}'s ` : ''}foot`, shape, ball: ballOf(shape) }; }));
        this.pairs = [];
        this.parts.forEach((p, x) => {
            for (let y = x + 1; y < this.parts.length; y++) { const o = this.parts[y]; if (o.a !== p.a || (this.own && Math.abs(o.i - p.i) > 1)) this.pairs.push([x, y]); }
        });
        this.grounds = this.parts.map((p) => this.feet.filter((f) => f.a !== p.a || (this.own && p.i > 0)));
        // Those that are always in touch are neighbours in fact.
        const random = new Random(this.seed), hits = new Int32Array(this.pairs.length), N = 40;
        for (let k = 0; k < N; k++) { const s = this.shapes(this.arms.flatMap((a) => a.random(random))); this.pairs.forEach(([x, y], h) => { if (this.parts[x].a === this.parts[y].a && distance(s[x], s[y], 1) <= 0) hits[h]++; }); }
        this.pairs = this.pairs.filter((_, h) => hits[h] < 0.9 * N);
    }
    /** The same arms among other things. */
    with(things) { return new Room(this.arms, things, { margin: this.margin, seed: this.seed, own: this.own }); }
    shapes(q) {
        if (q.length !== this.n) fail('input', `the arms have ${this.n} joints together; q has ${q.length} numbers`);
        let at = 0;
        const frames = this.arms.map((a) => { const F = a.frames(q.slice(at, at + a.n)); at += a.n; return F; });
        return this.parts.map((p) => moveShape(frames[p.a][p.i], p.shape));
    }
    /** The least distance, and between which two: { left, between }. Beyond `upTo` it is not looked further into. */
    clearance(q, { upTo = 0.5, ignore = [] } = {}) {
        const S = this.shapes(q), balls = S.map(ballOf);
        let left = upTo, between = null;
        const tryPair = (A, a, B, b, names) => { if (dist(a[0], b[0]) - a[1] - b[1] >= left) return; const d = distance(A, B, left); if (d < left) { left = d; between = names; } };
        S.forEach((s, x) => {
            const name = this.parts[x].name;
            for (const t of this.things) if (!ignore.includes(t.name)) tryPair(s, balls[x], t.shape, t.ball, [name, t.name]);
            for (const f of this.grounds[x]) tryPair(s, balls[x], f.shape, f.ball, [name, f.name]);
        });
        for (const [x, y] of this.pairs) tryPair(S[x], balls[x], S[y], balls[y], [this.parts[x].name, this.parts[y].name]);
        return { left, between };
    }
    /** Whether q keeps to the limits and clear of everything. */
    free(q, options) { return this.joints.every((j, i) => q[i] >= j.low - 1e-9 && q[i] <= j.high + 1e-9) && this.clearance(q, options).left >= (options && options.margin !== undefined ? options.margin : this.margin); }

    // Goes along at(t), t from 0 to 1, no point moving faster than `most` a unit of t.
    follow(at, most, { margin = this.margin, ignore = [], upTo = 0.3 } = {}) {
        let t = 0, reached = 0, least = { left: Infinity, between: null, at: 0 };
        for (;;) {
            const c = this.clearance(at(t), { ignore, upTo });
            if (c.left < least.left) least = { ...c, at: t };
            if (c.left < margin) return { ok: false, reached, hit: c.between, at: t, least };
            reached = t;
            if (t >= 1) return { ok: true, reached: 1, hit: null, at: 1, least };
            // A clearance of zero asked for gives no step of its own: a tenth of a millimetre then.
            t = Math.min(1, t + Math.max(c.left, 1e-4) / Math.max(most, 1e-9));
        }
    }
    /** The joints' straight way from a to b: { ok, reached (the share that is free), hit, least }. */
    between(a, b, options) {
        const d = Array.from(a, (v, i) => b[i] - v);
        return this.follow((t) => d.map((v, i) => a[i] + v * t), d.reduce((s, v, i) => s + Math.abs(v) * this.extents[i], 0), options);
    }
    /** A whole motion: { ok, at (seconds), hit, least, text }. */
    along(motion, options) {
        const T = motion.duration, top = new Float64Array(this.n);
        for (let k = 0; k <= 400; k++) motion.at((T * k) / 400).v.forEach((v, i) => { top[i] = Math.max(top[i], Math.abs(v)); });
        const r = this.follow((t) => motion.at(t * T).q, 1.02 * T * top.reduce((s, v, i) => s + v * this.extents[i], 0), options), when = r.at * T;
        return { ...r, at: when, least: { ...r.least, at: r.least.at * T }, text: r.ok ? (r.least.between ? `Nothing touches; the nearest is ${r.least.between.join(' to ')}, ${say(r.least.left * 1000)} mm at ${sayTime(r.least.at * T)}.` : 'Nothing comes near anything.') : `${r.hit.join(' and ')} come${r.least.left <= 0 ? ' together' : ` within ${say(r.least.left * 1000)} mm`} at ${sayTime(when)}.` };
    }
}
