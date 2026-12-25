// lib/strength/joint.js — two parts bolted together: they press on each other where they
// touch, part where they are pulled away, and hold by friction what goes along.
//
// Both parts are cut into tetrahedra and solved as one. First the bolts are tightened, each a
// force between the ring under its head and the ring under its nut (or the thread's hole);
// then the loads come, and each bolt is a spring as stiff as its shank, tight already. At
// places all over the faces that meet stands a very stiff spring that only presses: those
// that would pull are taken out, and the rest solved again, until none changes. Where the
// parts press they do not slide; whether friction can do that is told as `slip`.

import { materialOf as elastic, stiffness, strained, throughout } from '/lib/model/fem/elastic3.js';
import { POINTS, shapes, System } from '/lib/model/fem/solve.js';
import { Sparse } from '/lib/model/num/sparse.js';
import { cut, Elements, fixedBy, loading, skin } from './elements.js';
import { Fatigue } from './fatigue.js';
import { along, cross, dot, minus, unit } from './features.js';
import { Study } from './study.js';

/** Metric screws: across, the stressed area of the thread in mm2, and across the bearing face of the head. */
const SIZES = { M3: [3, 5.03, 5.5], M4: [4, 8.78, 7], M5: [5, 14.2, 8.5], M6: [6, 20.1, 10], M8: [8, 36.6, 13], M10: [10, 58, 16], M12: [12, 84.3, 18], M16: [16, 157, 24], M20: [20, 245, 30], M24: [24, 353, 36] };
/** What they stretch for good at, in N/mm2. */
const GRADES = { '4.6': 240, '5.6': 300, '8.8': 640, '10.9': 900, '12.9': 1080, 'A2-70': 450, 'A4-80': 600 };
const STEEL = 205000, three = (v) => +v.toPrecision(3), fail = (m) => { throw new RangeError(`strength: ${m}`); };

/** The bolts where a hole of one part goes on in the other: [{ size, across, area, head, n (from the first part to the second), at, rings, grip, thread }]. */
function boltsOf([a, b], names, { size, grade = '8.8', preload } = {}) {
    if (!GRADES[grade]) fail(`a grade is ${Object.keys(GRADES).join(', ')}, not '${grade}'`);
    if (size !== undefined && !SIZES[size]) fail(`a bolt is ${Object.keys(SIZES).join(', ')}, not '${size}'`);
    const out = [];
    for (const h of a.holes) for (const k of b.holes) {
        if (Math.abs(dot(h.axis, k.axis)) < 0.999) continue;
        const d = minus(k.center, h.center), s = dot(d, h.axis), wide = Math.max(h.radius, k.radius);
        if (Math.hypot(...along(d, h.axis, -s)) > 0.3 * wide || Math.abs(Math.abs(s) - (h.length + k.length) / 2) > 0.02 * wide) continue;
        const n = h.axis.map((v) => v * Math.sign(s)), name = size || Object.keys(SIZES).filter((m) => SIZES[m][0] <= 2.002 * wide).pop() || fail(`a hole of ${three(2 * wide)} mm takes no bolt that is known; the smallest is M3`), [across, area, head] = SIZES[name];
        if (across > 2.002 * wide) fail(`${name} does not go into holes of ${three(2 * wide)} mm`);
        const from = (p) => { const r = minus(p, h.center); return Math.hypot(...along(r, n, -dot(r, n))); }, meet = along(h.center, n, h.length / 2);
        // Under a head or nut: the flat face about the hole's outer end. A hole that is too narrow, or has no outer end, is a thread.
        const end = (f, hole, way, which) => {
            const faces = [...new Set(hole.faces.flatMap((g) => [...g.beside]))].filter((g) => g.kind === 'flat' && dot(g.normal, way) > 0.99).map((g) => g.id), tapped = 2 * hole.radius < 0.97 * across || !faces.length;
            return tapped ? { thread: true, faces: hole.faces.map((g) => g.id), where: (p) => Math.abs(dot(minus(p, meet), n)) < 1.5 * across, length: Math.min(hole.length, 0.5 * across) } : { thread: false, faces, where: (p) => from(p) < head / 2, length: hole.length, which };
        };
        const ends = [end(a, h, n.map((v) => -v), names[0]), end(b, k, n, names[1])];
        if (ends[0].thread && ends[1].thread) fail(`the hole at ${a.place(meet)} is a thread in both parts, or has no flat face about its ends for a head`);
        out.push({ size: name, grade, across, area, head, n, at: meet, ends, from, grip: ends[0].length + ends[1].length, limit: GRADES[grade], preload: preload === undefined ? 0.7 * GRADES[grade] * area : preload });
    }
    if (!out.length) fail(`no hole of ${names[0]} goes on in ${names[1]}, so there is nowhere for a bolt. ${names[0]} has: ${a.listing}. ${names[1]} has: ${b.listing}`);
    if (out.some((k) => !(k.preload > 0))) fail('preload, in N, is above nothing');
    return out;
}
/** The flat faces of both that lie on each other: [[ids of the first], [ids of the second]]. */
function meeting([a, b], names) {
    const one = new Set(), two = new Set(), near = 1e-3 * Math.min(a.span, b.span);
    for (const g of a.list) for (const h of b.list) if (g.kind === 'flat' && h.kind === 'flat' && dot(g.normal, h.normal) < -0.9999 && Math.abs(dot(g.normal, minus(h.center, g.center))) < near) { one.add(g.id); two.add(h.id); }
    if (!one.size) fail(`${names[0]} and ${names[1]} have no flat faces that lie on each other; both are taken where they stand, in mm`);
    return [[...one], [...two]];
}

// A triangle in 64 parts alike, for places whose rim goes through elements.
const FINE = [];
for (let i = 0; i < 8; i++) for (let k = 0; k < 8 - i; k++) { FINE.push([(i + 1 / 3) / 8, (k + 1 / 3) / 8]); if (k < 7 - i) FINE.push([(i + 2 / 3) / 8, (k + 2 / 3) / 8]); }
const FINELY = FINE.map(([a, b]) => ({ w: 1 / 64, a, b, N: shapes(a, b).N })), USUAL = POINTS.map((p) => ({ w: 2 * p.w, a: p.a, b: p.b, N: shapes(p.a, p.b).N }));

/** Calls at(triangle, place, area, N) all over some faces of a part. */
function over({ mesh, face }, ids, points, at) {
    const { positions: X, triangles: T } = mesh, want = new Set(ids);
    for (let f = 0; f < face.length; f++) if (want.has(face[f])) {
        const [a, b, c] = [0, 1, 2].map((k) => 3 * T[6 * f + k]);
        for (const p of points) at(f, [0, 1, 2].map((k) => (1 - p.a - p.b) * X[a + k] + p.a * X[b + k] + p.b * X[c + k]), p.w * mesh.faceArea[f], p.N);
    }
}
/** Finds the triangle of some faces that a place lies on: { f, N } or null. */
function finder({ mesh, face }, ids) {
    const { positions: X, triangles: T } = mesh, want = new Set(ids), list = [];
    for (let f = 0; f < face.length; f++) if (want.has(face[f])) {
        const [a, b, c] = [0, 1, 2].map((k) => { const i = 3 * T[6 * f + k]; return [X[i], X[i + 1], X[i + 2]]; }), u = minus(b, a), v = minus(c, a), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v);
        list.push({ f, a, u, v, uu, uv, vv, det: uu * vv - uv * uv, n: Array.from(mesh.normal.subarray(3 * f, 3 * f + 3)), near: 0.02 * Math.sqrt(uu) });
    }
    return (p) => {
        for (const t of list) {
            const r = minus(p, t.a);
            if (Math.abs(dot(r, t.n)) > t.near) continue;
            const x = dot(r, t.u), y = dot(r, t.v), s = (t.vv * x - t.uv * y) / t.det, q = (t.uu * y - t.uv * x) / t.det;
            if (s > -1e-6 && q > -1e-6 && s + q < 1 + 1e-6) return { f: t.f, N: shapes(s, q).N };
        }
        return null;
    };
}

/** Both parts as one system of springs and bodies. */
class Assembly {
    constructor(sides, bolts, touch, size) {
        this.sides = sides; this.bolts = bolts;
        // Round the bolts' holes the stress is left out, so their sides need not be fine.
        const error = Math.min(...sides.flatMap((s) => s.features.holes.map((h) => h.radius / 12)));
        for (const [i, s] of sides.entries()) {
            s.pieces = cut(s.features.part, [...s.fixes, ...s.loads.filter((l) => l.kind !== 'gravity')], { size, error });
            s.stiff = elastic('strength', s.pieces.mesh, { E: s.material.E, nu: s.material.nu });
            s.K = stiffness(s.pieces.mesh, s.stiff);
            s.from = i ? sides[0].from + 3 * sides[0].pieces.mesh.n : 0;
            s.loading = loading(s.pieces, s.material, s.loads);
            s.fixed = fixedBy(s.fixes, s.pieces.of);
        }
        const [a, b] = sides, n = (this.n = b.from + 3 * b.pieces.mesh.n), p = new Int32Array(n + 1), split = a.K.nnz;
        p.set(a.K.p); b.K.p.forEach((v, j) => { p[a.K.n + j] = split + v; });
        const rows = new Int32Array(split + b.K.nnz), x = new Float64Array(rows.length);
        rows.set(a.K.i); x.set(a.K.x); x.set(b.K.x, split); b.K.i.forEach((v, q) => { rows[split + q] = a.K.n + v; });
        this.K = new Sparse(n, n, p, rows, x);
        this.held = new Map();
        for (const s of sides) for (const name in s.fixed) for (const i of s.pieces.mesh.nodes(name)) ['x', 'y', 'z'].forEach((k, d) => { if (s.fixed[name][k] !== undefined) this.held.set(s.from + 3 * i + d, 0); });
        // Where they press: at places of the first part's faces that the second's lie on.
        const on = (this.on = [finder(a.pieces, touch[0]), finder(b.pieces, touch[1])]);
        this.hard = (100 * Math.min(a.material.E, b.material.E)) / size;
        this.places = [];
        over(a.pieces, touch[0], USUAL, (f, at, area, N) => {
            const g = on[1](at);
            if (!g) return;
            const T = a.pieces.mesh.triangles, U = b.pieces.mesh.triangles, node = [], w = [];
            for (let k = 0; k < 6; k++) { node.push(a.from + 3 * T[6 * f + k]); w.push(-N[k]); }
            for (let k = 0; k < 6; k++) { node.push(b.from + 3 * U[6 * g.f + k]); w.push(g.N[k]); }
            this.places.push({ at, area, n: Array.from(a.pieces.mesh.normal.subarray(3 * f, 3 * f + 3)), node, w });
        });
        this.area = this.places.reduce((s, q) => s + q.area, 0);
        if (!(this.area > 0)) fail('the faces that meet do not lie over each other');
        for (const k of bolts) this.grips(k);
    }
    /** How a bolt's length and its sideways shift go by the nodes: the mean over the ring at its nut less that at its head. */
    grips(bolt) {
        const mean = new Map();
        bolt.pressed = [];
        this.sides.forEach((s, i) => {
            const e = bolt.ends[i], own = new Map(), T = s.pieces.mesh.triangles;
            let whole = 0;
            over(s.pieces, e.faces, FINELY, (f, p, area, N) => { if (!e.where(p)) return; whole += area; for (let k = 0; k < 6; k++) { const q = s.from + 3 * T[6 * f + k]; own.set(q, (own.get(q) || 0) + area * N[k]); } });
            if (!(whole > 0)) fail(`the face under the ${bolt.size} at ${s.features.place(bolt.at)} is not found`);
            bolt.pressed.push(e.thread ? null : whole);
            for (const [q, v] of own) mean.set(q, ((i ? 1 : -1) * v) / whole);
        });
        const t = unit(cross(bolt.n, Math.abs(bolt.n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])), long = bolt.grip + 0.8 * bolt.across;
        bolt.axes = [bolt.n, t, cross(bolt.n, t)];
        bolt.ways = bolt.axes.map((d) => { const i = [], x = []; for (const [q, v] of mean) for (let c = 0; c < 3; c++) if (Math.abs(d[c]) > 1e-12) { i.push(q + c); x.push(v * d[c]); } return { i, x }; });
        bolt.stiff = (STEEL * bolt.area) / long;
        // Bent to and fro between head and nut, neither of which turns.
        bolt.across2 = (12 * STEEL * bolt.area ** 2) / (4 * Math.PI) / long ** 3;
    }
    /** The loads as forces on the nodes. */
    get outside() {
        const f = new Float64Array(this.n);
        for (const { pieces: { mesh }, loading: { load, weight }, stiff, from } of this.sides) {
            mesh.over(load, (t, name, x, y, z, area, N) => { const v = load[name](x, y, z, ...mesh.normal.subarray(3 * t, 3 * t + 3)); for (let k = 0; k < 6; k++) for (let c = 0; c < 3; c++) f[from + 3 * mesh.triangles[6 * t + k] + c] += N[k] * area * v[c]; });
            if (weight.some(Boolean)) throughout(mesh, stiff, (t, P, g, x, D, w) => { for (let k = 0; k < 10; k++) for (let c = 0; c < 3; c++) f[from + 3 * mesh.elements[10 * t + k] + c] += w * P.N[k] * weight[c]; });
        }
        return f;
    }
    shift(way, u) { let s = 0; way.i.forEach((i, k) => { s += way.x[k] * u[i]; }); return s; }
    /** How the second part has moved off the first at a place: [x, y, z]. */
    off(q, u) { const d = [0, 0, 0]; q.node.forEach((i, k) => { for (let c = 0; c < 3; c++) d[c] += q.w[k] * u[i + c]; }); return d; }

    /** Which places press, and the movements, under forces f; `tight` once the bolts are springs. `sticks`: what presses does not slide. */
    settle(f, tight, pressing, sticks) {
        // How often each place went to and fro. One that does so three times is at the very rim of what presses: it is left pressing,
        // and that is taken if all of these together pull next to nothing; if they pull more they may let go like any other.
        const { places, hard } = this, turns = new Int32Array(places.length);
        const apart = 'strength: the parts come apart under this load, or can still move as a whole: more preload, more bolts or another hold is wanted';
        let leave = true;
        for (let round = 1; ; round++) {
            if (tight && !pressing.some(Boolean)) throw new Error(apart);
            let count = 0;
            for (let k = 0; k < places.length; k++) if (pressing[k]) count += sticks ? 432 : 1296;
            for (const b of this.bolts) for (const w of b.ways) count += w.i.length ** 2;
            const I = new Int32Array(count), J = new Int32Array(count), X = new Float64Array(count);
            let at = 0;
            const put = (i, j, v) => { I[at] = i; J[at] = j; X[at++] = v; };
            places.forEach((q, k) => {
                if (!pressing[k]) return;
                const s = hard * q.area;
                for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const v = s * q.w[i] * q.w[j]; if (sticks) for (let c = 0; c < 3; c++) put(q.node[i] + c, q.node[j] + c, v); else for (let c = 0; c < 3; c++) for (let d = 0; d < 3; d++) if (q.n[c] && q.n[d]) put(q.node[i] + c, q.node[j] + d, v * q.n[c] * q.n[d]); }
            });
            for (const b of this.bolts) b.ways.forEach((w, k) => { const s = k ? b.across2 : tight ? b.stiff : 0; if (s) for (let i = 0; i < w.i.length; i++) for (let j = 0; j < w.i.length; j++) put(w.i[i], w.i[j], s * w.x[i] * w.x[j]); });
            const S = new System(this.n);
            S.held = this.held;
            S.ready(() => { throw new Error(tight ? apart :'strength: tightened, the parts can still move as a whole: hold one of them'); }, this.K.plus(Sparse.fromTriplets(this.n, this.n, I, J, X, at)), { sure: round > 1 && pressing.filter(Boolean).length > 0.2 * places.length });
            const { u, reaction, residual } = S.solve(f), gap = places.map((q) => dot(this.off(q, u), q.n)), left = (k) => leave && pressing[k] && turns[k] >= 3;
            // Still joined all over as when tightened: if the faces as a whole would have to pull, the load is more than the preload can hold together.
            if (tight && round === 1 && places.reduce((s, q, k) => s - (pressing[k] ? hard * q.area * gap[k] : 0), 0) <= 0) throw new Error(apart);
            let next = gap.map((g, k) => g < 0 || left(k));
            const changes = () => next.reduce((s, v, k) => s + (v !== pressing[k] ? places[k].area : 0), 0);
            let changed = changes(), wavers = changed, pull = 0;
            // (With nothing left that presses, the next round says that they come apart.)
            if (changed <= 1e-2 * this.area) {
                // What presses, and what is wrong with it: the pull of places that should be open, and what open ones would press with.
                let force = 0;
                places.forEach((q, k) => { const p = -hard * q.area * gap[k]; if (!pressing[k]) { if (p > 0) pull += p; } else if (p > 0) force += p; else { pull -= p; if (next[k]) wavers += q.area; } });
                if (pull <= 2e-3 * force || (!leave && changed <= 1e-3 * this.area)) return { u, reaction, residual, pressing, rounds: round, wavers: wavers / this.area, pull };
                if (changed <= 1e-3 * this.area) { leave = false; next = gap.map((g) => g < 0); changed = changes(); if (changed <= 1e-3 * this.area) return { u, reaction, residual, pressing, rounds: round, wavers: changed / this.area, pull }; }
            }
            if (round === 40) throw new Error(`strength: where the parts press on each other does not settle (${three((100 * changed) / this.area)} % of the faces still change); take another size`);
            // Late on only half of what would change does, so that it does not go to and fro.
            pressing = next.map((v, k) => { if (v === pressing[k] || (round > 12 && (k + round) % 2)) return pressing[k]; turns[k]++; return v; });
        }
    }
    /** What a part of the answer says of one side, as Elements does. */
    side(s, { u, reaction, residual }, applied) {
        const { mesh, face, of } = s.pieces, field = strained(mesh, s.stiff, u.slice(s.from, s.from + 3 * mesh.n)), seen = new Set();
        field.reaction = {};
        for (const name in s.fixed) { const r = (field.reaction[name] = [0, 0, 0]); for (const i of mesh.nodes(name)) ['x', 'y', 'z'].forEach((k, d) => { const q = s.from + 3 * i + d; if (s.fixed[name][k] !== undefined && !seen.has(q)) { seen.add(q); r[d] += reaction[q]; } }); }
        return Object.assign(Object.create(Elements.prototype), { kind: 'tetrahedra', field, fixes: s.fixes, of, pieces: s.pieces, size: Math.cbrt((8.5 * mesh.trust.volume) / mesh.count), count: mesh.count, nodes: mesh.n, residual, steps: 0, applied, error: field.smoothed.error, energy: field.energy, surface: skin(mesh, face, field) });
    }
}

/** A Study of one of the parts, bolted. `solver` is the loaded part, `tight` the same with its bolts tightened and no load. */
class Half extends Study {
    constructor(how, solver, target, tight) { super(how, solver, target, false); this.tight = tight; }
    /** The load coming and going while the bolts stay tight: { cycles, ... } as a Study's, without from, to and blocks. */
    fatigue({ cycles, ...rest } = {}) {
        if (!(cycles > 0 && Number.isFinite(cycles))) throw new RangeError('strength: fatigue wants cycles, how often the load comes');
        return new Fatigue(this.walls, this.material, [{ cycles, states: [this.tight, this.solver].map((s) => ({ by: 1, stress: s.surface.stress, at: (p) => s.at(p) })) }], rest);
    }
}

/** What bolted() gives. */
export class Joint {
    constructor(sides, names, { bolts: wanted, friction = 0.12, target = 2, size }) {
        if (!(friction >= 0)) fail(`a friction of ${friction}`);
        const f = sides.map((s) => s.features), bolts = boltsOf(f, names, wanted), touch = meeting(f, names), volume = f[0].part.volume + f[1].part.volume;
        // Small enough for the rings under the heads, and not too many.
        const h = size || Math.max(Math.min(Math.cbrt((8.5 * volume) / 8000), Math.min(...bolts.map((b) => b.head)) / 2.5), Math.cbrt((8.5 * volume) / 16000));
        const A = new Assembly(sides, bolts, touch, h), sticks = friction > 0, pull = (to, by) => bolts.forEach((b, i) => { const { i: at, x } = b.ways[0]; at.forEach((q, k) => { to[q] -= by[i] * x[k]; }); });
        const first = new Float64Array(A.n);
        pull(first, bolts.map((b) => b.preload));
        const tight = A.settle(first, false, A.places.map(() => true), sticks), slack = bolts.map((b) => A.shift(b.ways[0], tight.u)), then = A.outside;
        pull(then, bolts.map((b, i) => b.preload - b.stiff * slack[i]));
        const loaded = A.settle(then, true, tight.pressing, sticks), press = (r) => { let N = 0, most = 0, area = 0; const T = [0, 0, 0], n = [0, 0, 0]; A.places.forEach((q, k) => { if (!r.pressing[k]) return; const d = A.off(q, r.u), g = dot(d, q.n), p = -A.hard * g; N += p * q.area; area += q.area; most = Math.max(most, p); for (let c = 0; c < 3; c++) { n[c] += p * q.area * q.n[c]; if (sticks) T[c] += A.hard * q.area * (d[c] - g * q.n[c]); } }); return { force: N, along: Math.hypot(...T), holds: T, most, area: area / A.area }; };
        const before = press(tight), now = press(loaded);
        Object.assign(this, { names, friction, target, size: h, elements: sides.reduce((s, q) => s + q.pieces.mesh.count, 0), rounds: tight.rounds + loaded.rounds });
        /** Where they meet: { force and before.force (N, pressing), along (N, what friction holds), holds (the same as [x, y, z]: with the bolts' `holds` it is what pushes the second part along), wavers (the share of the faces, at the rim of what presses, that may as well be open: it carries next to nothing), slip (how many times over it can; Infinity where nothing goes along), most (N/mm2), open (the share of what pressed when tightened that the load has parted) }. */
        this.contact = { ...now, before, wavers: Math.max(tight.wavers, loaded.wavers), slip: now.along > 1e-6 * now.force ? (friction * now.force) / now.along : Infinity, open: Math.max(0, 1 - now.area / before.area) };
        /** [{ size, grade, at, preload, tension, shear (N), holds (the shear as [x, y, z]), used (of what its thread stretches at), under (N/mm2 beneath head and nut), swing (N, half of what the load adds) }]. */
        this.bolts = bolts.map((b, i) => {
            const tension = b.preload + b.stiff * (A.shift(b.ways[0], loaded.u) - slack[i]), side = [1, 2].map((k) => b.across2 * A.shift(b.ways[k], loaded.u)), shear = Math.hypot(...side), holds = [0, 1, 2].map((c) => side[0] * b.axes[1][c] + side[1] * b.axes[2][c]);
            return { size: b.size, grade: b.grade, at: b.at, across: b.across, area: b.area, preload: b.preload, tension, shear, holds, used: Math.sqrt((tension / b.area) ** 2 + 3 * (shear / b.area) ** 2) / b.limit, under: b.pressed.map((a) => (a ? tension / a : null)), swing: Math.abs(tension - b.preload) / 2 };
        });
        /** A Study of each part, by its name. Right beneath a head its stress is left out of `safety`; there `under` tells. */
        this.parts = {};
        sides.forEach((s, i) => {
            const clamps = [{ faces: touch[i], where: (p) => A.on[1 - i](p) !== null, mask: [1, 1, 1] }, ...bolts.filter((b) => !b.ends[i].thread).map((b) => ({ faces: b.ends[i].faces, where: b.ends[i].where, mask: [1, 1, 1] }))];
            const skip = (p) => bolts.some((b) => b.from(p) < 0.55 * b.head && Math.abs(dot(minus(p, b.at), b.n)) < b.grip + b.across);
            this.parts[names[i]] = new Half({ ...s, clamps, skip }, A.side(s, loaded, s.loading.applied), target, A.side(s, tight, [0, 0, 0]));
        });
    }
    /** Each part's safety factor reaches `target`, no bolt is beyond 0.9 of what it stretches at, friction holds 1.2 times over, and no head is pressed in. */
    get ok() { return !this.faults.length; }
    get faults() {
        const out = [], f = Object.values(this.parts)[0].features;
        for (const [name, s] of Object.entries(this.parts)) {
            if (s.safety !== null && s.safety < this.target) out.push(`${name} has a safety factor of ${three(s.safety)}, ${this.target} wanted`);
            const i = this.names.indexOf(name), worst = Math.max(...this.bolts.map((b) => b.under[i] || 0));
            if (s.material.yield && worst > 1.5 * s.material.yield) out.push(`the heads or nuts press on ${name} with ${three(worst)} N/mm2, more than one and a half times the ${s.material.yield} it yields at: put washers there, or tighten less`);
        }
        for (const b of this.bolts) if (b.used > 0.9) out.push(`the ${b.size} at ${f.place(b.at)} is at ${Math.round(100 * b.used)} % of what it stretches at`);
        if (this.contact.slip < 1.2) out.push(this.friction > 0 ? `the parts slide: friction holds ${three(this.contact.slip)} times what goes along` : 'nothing but the bolts holds what goes along');
        return out;
    }
    /** The load coming and going: { parts: { name: Fatigue }, bolts: [factors], factor (the least) }. The options are a Study's. */
    fatigue(options = {}) {
        const parts = Object.fromEntries(Object.entries(this.parts).map(([name, s]) => [name, s.fatigue(options)]));
        // A thread rolled before it was hardened (VDI 2230), whatever its grade.
        const bolts = this.bolts.map((b) => (0.85 * (150 / b.across + 45) * Math.max(1, (2e6 / options.cycles) ** (1 / 3))) / Math.max(b.swing / b.area, 1e-9));
        return { parts, bolts, factor: Math.min(...bolts, ...Object.values(parts).map((p) => p.factor)) };
    }
    /** The sheet of one of the parts. */
    picture(name = this.names[0], options) { return (this.parts[name] || fail(`no part is called '${name}'; there are ${this.names.join(' and ')}`)).picture(options); }
    get text() {
        const { contact: c, faults, names } = this, f = this.parts[names[0]].features, lines = [faults.length ? `It does not do: ${faults.join('; ')}.` : 'It holds.'];
        for (const b of this.bolts) lines.push(`${b.size} ${b.grade} at ${f.place(b.at)}: tightened to ${three(b.preload)} N, ${three(b.tension)} N under load${b.shear > 0.01 * b.tension ? ` and ${three(b.shear)} N across` : ''}, ${Math.round(100 * b.used)} % of what it stretches at.`);
        lines.push(`The parts press on each other with ${three(c.before.force)} N once tightened and ${three(c.force)} N under load, ${three(c.most)} N/mm2 at most${c.open > 0.01 ? `; the load parts ${Math.round(100 * c.open)} % of where they pressed` : ''}. ${c.slip === Infinity ? (this.friction > 0 ? 'Nothing goes along.' : '') : `Friction (${this.friction}) holds ${three(c.slip)} times what goes along.`}`.trim());
        if (c.wavers > 1e-3) lines.push(`Whether ${three(100 * c.wavers)} % of the faces, at the rim of what presses, still touch is not decided; they carry next to nothing.`);
        for (const n of names) lines.push(`${n}:${this.parts[n].describe()}`);
        return lines.join('\n');
    }
    toString() { return this.text; }
}
