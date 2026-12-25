// lib/strength/walls.js — where a part gives first, and what wall is too thin there.
//
// At the rim of a held face and in an inner corner without a radius the computed stress
// has no end: it only grows with smaller elements. There the stress is taken as it runs
// through the wall, straightened out (its mean and its bending), which has a value;
// elsewhere it is taken as it is.

import { along, dot, minus, unit } from './features.js';
import { asked } from './stress.js';

export const both = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

/** The place on a stretch of an edge that is nearest to p, and how far it is. */
function nearestOn(p, a, b) { const d = minus(b, a), l = dot(d, d); return along(a, d, l > 0 ? Math.max(0, Math.min(1, dot(minus(p, a), d) / l)) : 0); }
const off = (p, a, b) => Math.hypot(...minus(nearestOn(p, a, b), p));

/** The way straight on from inside the part to where it ends: { far, face, square } or null; `square` is 1 where the face there looks straight on. */
function through(f, from, way) {
    const { positions: X, indices: T, normal } = f.surface;
    let far = Infinity, face = -1, square = 0;
    for (let t = 0; t < normal.length; t++) {
        const steep = dot(normal[t], way);
        // A face that runs along the way, as a hole's side does, is not an end of it.
        if (!(steep > 0.02)) continue;
        const [a, b, c] = [0, 1, 2].map((k) => { const i = 3 * T[3 * t + k]; return [X[i] - from[0], X[i + 1] - from[1], X[i + 2] - from[2]]; }), d = dot(a, normal[t]) / steep;
        if (!(d > 0) || d >= far) continue;
        // Inside all three sides, a hair over them too, so that no gap is between two triangles.
        const q = way.map((v) => v * d), inside = [[a, b], [b, c], [c, a]].every(([u, v]) => { const s = minus(v, u), r = minus(q, u), n = normal[t]; return n[0] * (s[1] * r[2] - s[2] * r[1]) + n[1] * (s[2] * r[0] - s[0] * r[2]) + n[2] * (s[0] * r[1] - s[1] * r[0]) > -1e-7 * f.span * Math.hypot(...s); });
        if (inside) { far = d; face = f.of[t]; square = steep; }
    }
    return face < 0 ? null : { far, face, square };
}

/** A solved part looked over: what places are sharp, what faces meet at one, the wall behind it. */
export class Walls {
    /** `clamps` are places that another part or a bolt presses on, as sharp at their rims as `fixes`; where `skip(place)` is true nothing is told of the stress. */
    constructor({ features: f, surface: s, solver, fixes: own, clamps = [], skip = null, material, size }) {
        const fixes = [...own, ...clamps];
        Object.assign(this, { f, s, solver, skip, material, size, measure: asked(material), feature: new Map(f.list.map((g) => [g.id, g])), known: new Map() });
        const count = s.positions.length / 3, held = (g, p) => fixes.some((x) => x.mask[0] + x.mask[1] + x.mask[2] > 1 && x.faces.includes(g.id) && (!x.where || x.where(p, g.id)));
        /** What the material is asked to stand at each corner of the surface, in N/mm2. */
        this.asked = Float32Array.from({ length: count }, (_, i) => this.measure(s.stress.subarray(6 * i, 6 * i + 6)));
        this.face = new Int32Array(count);
        for (let t = 0; t < s.faces.length; t++) for (let k = 0; k < 3; k++) this.face[s.indices[3 * t + k]] = s.faces[t];
        this.same = new Map();
        for (let i = 0; i < count; i++) { const k = this.key(i), l = this.same.get(k); if (l) l.push(i); else this.same.set(k, [i]); }
        this.sharp = [];
        for (const { a, b, one, two, inner } of f.edges) { const m = a.map((v, k) => (v + b[k]) / 2), why = held(one, m) !== held(two, m) ? 'held' : inner ? 'corner' : null; if (why) this.sharp.push({ a, b, why }); }
        // Where a face is held in part, the border runs across it.
        for (const x of fixes) if (x.where) {
            const sides = new Uint8Array(count);
            for (let t = 0; t < s.faces.length; t++) if (x.faces.includes(s.faces[t])) { const v = [0, 1, 2].map((k) => s.indices[3 * t + k]), P = v.map((i) => this.at(i)), into = x.where([0, 1, 2].map((k) => (P[0][k] + P[1][k] + P[2][k]) / 3), s.faces[t]) ? 1 : 2; for (const i of v) sides[i] |= into; }
            for (let i = 0; i < count; i++) if (sides[i] === 3) this.sharp.push({ a: this.at(i), b: this.at(i), why: 'held' });
        }
        this.zone = Math.max(1.2 * size, 0.4 * f.thin);
    }
    at(i) { const P = this.s.positions; return [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; }
    key(i) { return this.at(i).map((v) => Math.round(v / (1e-5 * this.f.span))).join(); }
    /** 'held' or 'corner' near a place where stress has no end, or null. */
    why(i) {
        let w = this.known.get(i);
        if (w !== undefined) return w;
        let near = this.zone;
        w = null;
        const p = this.at(i);
        for (const e of this.sharp) { const d = off(p, e.a, e.b); if (d < near) { near = d; w = e.why; } }
        this.known.set(i, w);
        return w;
    }
    /** The faces that meet at a corner of the surface, and which way each looks there. */
    touching(i) { const N = this.s.normals; return this.same.get(this.key(i)).map((k) => ({ face: this.feature.get(this.face[k]), normal: [N[3 * k], N[3 * k + 1], N[3 * k + 2]] })); }
    where(i) { const on = [...new Set(this.touching(i).map((t) => t.face.label))]; return `${on.length > 1 ? `where ${on[0]} meets ${on[1]}` : `on ${on[0]}`}, at ${this.f.place(this.at(i))}`; }

    /**
     * Through the thinnest wall at a corner of the surface: { thickness, mean, bend, between, loose }, or null. A wall is what is
     * between two faces that look away from each other. Where there are none, as in a wedge, it is the shortest way through,
     * `loose`: the stress can be straightened out along it, but its length is no thickness. `solver` is another answer for the
     * same surface.
     */
    wall(i, solver = this.solver) {
        const { f, size } = this, p = this.at(i), touch = this.touching(i), inward = unit(touch.reduce((s, t) => along(s, t.normal, -1), [0, 0, 0])), ways = [], add = (n, face, on) => { if (!ways.some((w) => dot(w.n, n) > 0.94)) ways.push({ n, face, on }); };
        for (const t of touch) add(t.normal, t.face, p);
        // In a hole or a rounding: the walls whose flat faces it runs into, from where it meets them.
        for (const t of touch) if (t.face.kind !== 'flat') for (const g of t.face.beside) if (g.kind === 'flat') {
            let on = null, near = Infinity;
            for (const e of f.edges) if ((e.one === t.face && e.two === g) || (e.two === t.face && e.one === g)) { const q = nearestOn(p, e.a, e.b), d = Math.hypot(...minus(q, p)); if (d < near) { near = d; on = q; } }
            if (on) add(g.normal, g, on);
        }
        let best = null;
        for (const { n, face, on } of ways) {
            const from = along(on === p ? p : along(on, n, -0.05 * size), inward, 0.05 * size), out = through(f, from, n.map((v) => -v));
            if (!out || !(out.far > 0.02 * size)) continue;
            const w = { ...out, n, from, one: face, thickness: out.far + Math.max(0, dot(minus(on, from), n)), loose: out.square < 0.85 };
            if (!best || (best.loose && !w.loose) || (best.loose === w.loose && w.thickness < best.thickness)) best = w;
        }
        if (!best) return null;
        const { from } = best;
        // Simpson's rule over eight parts of the way through.
        const mean = new Array(6).fill(0), bend = new Array(6).fill(0);
        let last = null;
        for (let k = 0; k <= 8; k++) {
            const w = (k === 0 || k === 8 ? 1 : k % 2 ? 4 : 2) / 24, at = solver.at(along(from, best.n, (-best.far * (0.0005 + 0.999 * k)) / 8));
            if (at) last = at.stress;
            if (!last) return null;
            for (let c = 0; c < 6; c++) { mean[c] += w * last[c]; bend[c] += 6 * w * (0.5 - k / 8) * last[c]; }
        }
        const two = f.list[best.face];
        return { thickness: best.thickness, loose: best.loose, mean, bend, between: best.one !== two ? [best.one.label, two.label] : [two.label] };
    }

    /** Corners of the surface where `a`, a number for each, is greatest, well apart: { plain (4 at most), held (2), corner (2) }. */
    pick(a) {
        const { f } = this, order = Array.from(a.keys()).sort((p, q) => a[q] - a[p]), room = { plain: 4, held: 2, corner: 2 }, taken = { plain: [], held: [], corner: [] }, least = 0.05 * a[order[0]];
        let left = 8;
        for (const i of order) {
            if (!left || !(a[i] > least)) break;
            const p = this.at(i), free = (k) => taken[k].length < room[k] && taken[k].every((q) => Math.hypot(...minus(p, this.at(q))) > 0.12 * f.span);
            if (!free('plain') && !free('held') && !free('corner')) continue;
            const k = this.why(i) || 'plain';
            if (free(k)) { taken[k].push(i); left--; }
        }
        return taken;
    }
    /** The places nearest to giving, the first first: [{ index, point, where, sharp, stress, raw, own, wall }]. `stress` is what to go by. */
    get spots() { return (this._spots = this._spots || this.look(this.asked)); }
    /** The same for a = the most asked at each corner over several answers, solverOf(corner) giving the one it is from. */
    look(a, solverOf = () => this.solver) {
        if (this.skip) a = a.map((v, i) => (this.skip(this.at(i)) ? 0 : v));
        const { f } = this, out = Object.entries(this.pick(a)).flatMap(([k, list]) => list.map((i) => {
            const wall = this.wall(i, solverOf(i)), own = wall ? this.measure(wall.mean.map((v, c) => v + wall.bend[c])) : 0, sharp = k === 'plain' ? null : k;
            // With no way through found, the stress stands as it is.
            return { index: i, point: this.at(i), where: this.where(i), sharp, stress: sharp && wall ? own : a[i], raw: a[i], own, wall };
        }));
        // Just beside a rim, and as hard asked, is the same place: it is told once, by the rim.
        const same = (p, q) => Math.hypot(...minus(p.point, q.point)) < 0.12 * f.span && p.stress < 1.06 * q.stress;
        for (const p of out.filter((q) => !q.sharp)) { const q = out.find((s) => s.sharp && same(p, s)); if (q) { q.stress = Math.max(q.stress, p.stress); out.splice(out.indexOf(p), 1); } }
        return out.sort((p, q) => q.stress - p.stress);
    }

    /**
     * What would make it stand its load `target` times over: { thicken: [{ wall, thickness, to,
     * near, why }], round: places }. A wall r times as thick has 1/r of the pull and 1/r^2 of the
     * bending; what a hole or a radius adds goes along.
     */
    remedy(target, spots = this.spots) {
        const thicken = [], round = [], { measure } = this, limit = this.material.yield;
        for (const q of spots) if (q.stress * target > limit) {
            if (q.sharp === 'corner') round.push(q.where);
            const w = q.wall;
            if (!w || w.loose) continue;
            const extra = q.sharp || !(q.own > 0) ? 1 : Math.max(1, q.raw / q.own), at = (r) => extra * measure(w.mean.map((v, c) => v / r + w.bend[c] / (r * r))) * target;
            let lo = 1, hi = 20;
            if (at(hi) > limit) continue;
            for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (at(m) > limit) lo = m; else hi = m; }
            if (extra > 1.8) round.push(q.where);
            const wall = this.name(w), known = thicken.find((t) => t.wall === wall), next = { wall, thickness: w.thickness, to: w.thickness * hi, near: q.point, why: measure(w.bend) > measure(w.mean) ? 'it bends' : 'it is pulled, pressed or sheared along' };
            if (!known) thicken.push(next); else if (next.to / next.thickness > known.to / known.thickness) Object.assign(known, next);
        }
        return { thicken, round: [...new Set(round)] };
    }
    // The same from either side of it.
    name(w) { return w.between.length > 1 ? `the wall between ${both(w.between.slice().sort())}` : `the wall behind ${w.between[0]}`; }
    /** The corner of the surface nearest to a place. */
    nearest(p) { let at = 0, d = Infinity; for (let i = 0; i < this.asked.length; i++) { const q = Math.hypot(...minus(this.at(i), p)); if (q < d) { d = q; at = i; } } return at; }
}
