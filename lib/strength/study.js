// lib/strength/study.js — what is known of a part under its loads, whichever solver found
// it: bricks.js or elements.js.

import { Elements } from './elements.js';
import { blocksOf, Fatigue } from './fatigue.js';
import { picture } from './picture.js';
import { principal, vonMises } from './stress.js';
import { both, Walls } from './walls.js';

const RAMP = [[0.17, 0.24, 0.55], [0.13, 0.5, 0.65], [0.3, 0.7, 0.5], [0.85, 0.8, 0.35], [0.9, 0.5, 0.2], [0.75, 0.15, 0.15]];
/** The colour of 0 to 1, from calm blue to red. */
export function colour(v) { const x = Math.max(0, Math.min(1, v)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)); return RAMP[i].map((c, k) => c + (RAMP[i + 1][k] - c) * (x - i)); }

const three = (v) => +v.toPrecision(3), figure = (v) => (v >= 1000 ? '1000 or more' : String(+v.toPrecision(v >= 100 ? 3 : 2)));
/** No more elements than this for buckling and vibration, unless a size is given. */
export const MOST = 12000;

/** What `strength` gives. */
export class Study {
    constructor(how, solver, target, buckling) {
        const { features, material, fixes, loads, understood, ignored } = how, s = solver.surface, count = s.positions.length / 3;
        Object.assign(this, { solid: features.part, features, material, fixes, loads, understood, ignored, target, solver, surface: s, applied: solver.applied, steps: solver.steps, residual: solver.residual, size: solver.size, elements: solver.count, nodes: solver.nodes });
        this.clamps = how.clamps || []; this.skip = how.skip || null;
        this.wanted = buckling;
        this.mises = Float32Array.from({ length: count }, (_, i) => vonMises(s.stress.subarray(6 * i, 6 * i + 6)));
        const place = (i) => [s.positions[3 * i], s.positions[3 * i + 1], s.positions[3 * i + 2]], far = { max: -1 };
        let top = 0;
        for (let i = 0; i < count; i++) {
            const u = Array.from(s.move.subarray(3 * i, 3 * i + 3)), d = Math.hypot(...u);
            if (d > far.max) Object.assign(far, { max: d, at: place(i), vector: u });
            if (this.mises[i] > this.mises[top]) top = i;
        }
        const held = new Set(fixes.flatMap((f) => f.faces)), on = new Uint8Array(count), near = [];
        for (let t = 0; t < s.faces.length; t++) if (held.has(s.faces[t])) for (let k = 0; k < 3; k++) on[s.indices[3 * t + k]] = 1;
        for (let i = 0; i < count; i++) if (on[i]) near.push(place(i));
        const clear = Array.from(this.mises.keys()).sort((a, b) => this.mises[b] - this.mises[a]).find((i) => { const p = place(i); return !near.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1.5 * this.size); }), told = (i) => ({ max: this.mises[i], at: place(i) });
        /** The furthest that a place goes: { max (mm), at, vector }. */
        this.displacement = far;
        /** The greatest von Mises stress: { max (N/mm2), at, away: { max, at } }, `away` the greatest that is not beside a held face. */
        this.stress = { ...told(top), away: told(clear === undefined ? top : clear) };
        this.walls = new Walls(this);
        /** The places nearest to giving, the first first: { point, where, stress, raw, sharp, wall }. */
        this.spots = this.walls.spots;
        /** How many times over it holds before the material gives way; under 1 it does not. At a held rim or a sharp inner corner by the stress straightened out through the wall. */
        this.safety = material.yield && this.spots.length ? material.yield / this.spots[0].stress : null;
        /** What two sizes of element say of it: set by `strength`. */
        this.settled = null;
    }
    /** At a place in or on the part: { move, stress: [xx, yy, zz, xy, yz, zx], vonMises, principal }. */
    at(p) {
        const a = this.solver.at(p);
        if (!a) throw new RangeError(`strength: ${p.map((v) => +v.toFixed(3)).join(', ')} is not in the part`);
        return { ...a, vonMises: vonMises(a.stress), principal: principal(a.stress) };
    }
    /** What each fix gives back, in N: [{ name, force }]. With the loads they come to nothing. */
    get reactions() { return this.solver.reactions; }
    /** What the loads put into it by bending it, in N mm. */
    get energy() { return this.solver.energy; }

    get bent() {
        if (this._bent) return this._bent;
        const r = { factor: null, shape: null, note: null };
        if (this.wanted) try {
            const e = this.solver.kind === 'tetrahedra' ? this.solver : new Elements(this.solid, this.material, this.fixes, this.loads, { size: Math.max(this.size, Math.cbrt((8.5 * this.solid.volume) / MOST)) });
            Object.assign(r, e.buckling());
        } catch (e) { r.note = `buckling was not found out: ${e.message}`; }
        return (this._bent = r);
    }
    /** How many times the load until it buckles, Infinity where it does not; worked out when first asked for. Null with `buckling: false`, or where it was not found out (`text` says why). */
    get buckling() { return this.bent.factor; }
    /** It stands its load `target` times over, by its material and by buckling. */
    get ok() { return this.safety !== null && this.safety >= this.target && !this.bent.note && (this.buckling === null || this.buckling >= this.target); }
    /** Where it gives first: { how: 'yields' | 'breaks' | 'buckles', where, point, stress, sharp }. */
    get first() {
        const w = this.spots[0], k = this.buckling;
        if (k !== null && Number.isFinite(k) && (this.safety === null || k < this.safety)) return { how: 'buckles', where: 'as a whole', point: this.displacement.at, stress: null, sharp: null };
        return w ? { how: this.material.brittle ? 'breaks' : 'yields', where: w.where, point: w.point, stress: w.stress, sharp: w.sharp } : null;
    }
    /** { thicken: [{ wall, thickness, to, near, why }], round }: for the target, reckoned with the load as it is. Study the changed part to see. */
    get remedy() {
        if (this._remedy) return this._remedy;
        const r = this.material.yield ? this.walls.remedy(this.target) : { thicken: [], round: [] }, { factor, shape } = this.bent;
        if (shape && factor < this.target) {
            const { u, mesh } = shape;
            let far = 0, most = 0;
            for (let i = 0; i < mesh.n; i++) { const d = Math.hypot(u[3 * i], u[3 * i + 1], u[3 * i + 2]); if (d > most) { most = d; far = i; } }
            const i = this.walls.nearest(Array.from(mesh.positions.subarray(3 * far, 3 * far + 3))), w = this.walls.wall(i);
            if (w && !w.loose) r.thicken.push({ wall: this.walls.name(w), thickness: w.thickness, to: w.thickness * Math.cbrt(this.target / factor), near: this.walls.at(i), why: 'it buckles' });
        }
        return (this._remedy = r);
    }
    get thicken() { return this.remedy.thicken; }
    get round() { return this.remedy.round; }

    /**
     * The part bent, with colours, for scene.createMesh: { positions, normals, colors, indices,
     * exaggerated, most }. `of` 'stress' (against `most`, the greatest unless given), 'safety'
     * (red where the material gives way) or 'movement'. `exaggerate` is how many times the
     * movement is drawn; so that it is seen, unless given.
     */
    mesh({ of = 'stress', exaggerate, most } = {}) {
        const s = this.surface, { size } = this.solid.bounds, by = exaggerate === undefined ? Math.min(1e6, 0.04 * Math.hypot(...size) / (this.displacement.max || 1)) : exaggerate, count = this.mises.length;
        if (!['stress', 'safety', 'movement'].includes(of)) throw new RangeError("strength.mesh: of is 'stress', 'safety' or 'movement'");
        const top = most || (of === 'safety' ? this.material.yield : of === 'movement' ? this.displacement.max : this.stress.max) || 1, positions = new Float32Array(3 * count), colors = new Float32Array(4 * count);
        for (let i = 0; i < count; i++) {
            for (let k = 0; k < 3; k++) positions[3 * i + k] = s.positions[3 * i + k] + by * s.move[3 * i + k];
            colors.set([...colour((of === 'movement' ? Math.hypot(s.move[3 * i], s.move[3 * i + 1], s.move[3 * i + 2]) : this.mises[i]) / top), 1], 4 * i);
        }
        return { positions, normals: s.normals, colors, indices: s.indices, exaggerated: by, most: top };
    }
    /**
     * The same loads, coming again and again: { cycles, from, to } as shares of them, 0 and 1
     * unless given, or { blocks: [{ cycles, from, to }] } for several kinds; finish ('machined',
     * 'polished', 'ground', 'rolled', 'forged'), survival (0.99), notch (2: what a held rim or a
     * sharp inner corner adds to the straightened stress), target (1.5). See fatigue.js.
     */
    fatigue(options = {}) { const { blocks, rest } = blocksOf(this.solver, options); return new Fatigue(this.walls, this.material, blocks, rest); }
    /** An OffscreenCanvas: the part as it bends, its stress, loads, supports, where it gives first, and `text`. */
    picture(options) { return picture(this, options); }

    /** In a few sentences, without buckling. */
    describe() {
        const { stress: s, displacement: d, settled: k, material: m, features: f } = this, w = this.spots[0];
        const out = [`It moves ${three(d.max)} mm at most, at ${f.place(d.at)}, and is strained to ${three(s.max)} N/mm2 at ${f.place(s.at)}.`];
        if (this.safety !== null) {
            const by = w.sharp ? `${three(w.stress)} N/mm2, straightened out through the wall ${w.sharp === 'held' ? 'at the edge of what is held' : 'at a sharp inner corner'}` : `${three(w.stress)} N/mm2`;
            out.push(this.safety >= 1 ? `${m.name} ${m.brittle ? 'breaks' : 'gives way'} at ${m.yield} N/mm2: by ${by}, it holds ${three(this.safety)} times over.` : `${by[0].toUpperCase()}${by.slice(1)}, is more than the ${m.yield} N/mm2 that ${m.name} stands: it does not hold.`);
        }
        if (k) out.push(k.why);
        return out.join(' ');
    }
    /** All that was found, a line for each: how it was understood, how it holds, where it gives first, what to change. */
    get text() {
        const { material: m, features: f, target, first, buckling, bent } = this, { thicken, round } = this.remedy, axis = (v) => { const k = v.findIndex((q) => q !== 0); return `${v[k] < 0 ? '-' : '+'}${'xyz'[k]}`; };
        const lines = [`Understood: ${m.name}; ${this.understood.join('; ')}. Up is ${axis(f.way.up)}, the front looks along ${axis(f.way.front)}.${this.ignored.length ? ` Passed over: ${this.ignored.join(', ')}.` : ''}`];
        const bends = buckling === null ? '' : buckling > 100 ? ' Buckling is far off.' : ` It buckles at ${figure(buckling)} times the load.`;
        lines.push(this.safety === null ? `No safety factor: the material has no yield stress given.${bends}` : `Safety factor ${figure(this.safety)} against ${m.brittle ? 'breaking' : 'yielding'} (${m.yield} N/mm2), ${target} wanted.${bends}`);
        if (first) lines.push(first.how === 'buckles' ? `It buckles before it ${m.brittle ? 'breaks' : 'yields'}.` : `It ${this.safety === null ? 'is strained the most' : `${first.how} first`} ${first.where}: ${three(first.stress)} N/mm2${first.sharp ? `, as straightened out through the wall (${first.sharp === 'held' ? 'at the edge of what is held' : 'in an inner corner without a radius'} the stress itself has no end)` : ''}.`);
        lines.push(`It moves ${f.len(this.displacement.max)} at most, at ${f.place(this.displacement.at)}.`);
        if (thicken.length) lines.push(`To reach ${target}: ${thicken.map((t) => `${t.wall} from ${f.len(t.thickness)} to about ${f.len(t.to)} (${t.why})`).join('; ')}.`);
        if (round.length) lines.push(`Give a larger radius ${both(round)}.`);
        if (this.safety !== null && !this.ok && !bent.note && !thicken.length && !round.length) lines.push('Thicker walls alone do not get it there: it wants another shape, a stronger material, or more places that hold it.');
        if (this.settled) lines.push(this.settled.why);
        if (bent.note) lines.push(`${bent.note}.`);
        return lines.join('\n');
    }
    toString() { return this.text; }
}
