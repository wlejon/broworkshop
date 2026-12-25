// lib/strength/moving.js — a load that moves over a part: a wheel on a rail, a trolley on a
// beam, a hand along a shelf. Each place of the part is told by the position that asks most of it.
//
//   const r = moving(beam, 'steel, held at the left and right ends, 2 kN down on the top');
//   r.safety; r.first.where; r.first.when;      // when: where the load is then
//   r.displacement; r.reactions; r.fatigue({ cycles: 1e6 }).text;      // a cycle is one passage

import { Elements } from './elements.js';
import { minus } from './features.js';
import { Fatigue } from './fatigue.js';
import { MOST, Study } from './study.js';
import { both, Walls } from './walls.js';

const three = (v) => +v.toPrecision(3);

/** The longest way over some faces, along x, y or z through their middle: two places. */
export function wayOver(f, load) {
    const { positions: X, indices: T } = f.surface, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const g of f.list) if (load.faces.includes(g.id)) for (const t of g.triangles) for (let k = 0; k < 9; k++) { const v = X[3 * T[3 * t + Math.floor(k / 3)] + (k % 3)]; lo[k % 3] = Math.min(lo[k % 3], v); hi[k % 3] = Math.max(hi[k % 3], v); }
    const k = [0, 1, 2].reduce((a, b) => (hi[b] - lo[b] > hi[a] - lo[a] ? b : a)), mid = lo.map((v, i) => (v + hi[i]) / 2);
    return [lo, hi].map((v) => mid.map((m, i) => (i === k ? v[i] : m)));
}
/** `steps` places along a line of places, its ends among them. */
export function placesOn(path, steps) {
    const far = [0];
    for (let k = 1; k < path.length; k++) far.push(far[k - 1] + Math.hypot(...minus(path[k], path[k - 1])));
    const whole = far[far.length - 1];
    return Array.from({ length: steps }, (_, i) => {
        const s = (whole * i) / (steps - 1);
        let k = 1;
        while (k < path.length - 1 && far[k] < s) k++;
        const t = far[k] > far[k - 1] ? (s - far[k - 1]) / (far[k] - far[k - 1]) : 0;
        return path[k - 1].map((v, c) => v + t * (path[k][c] - v));
    });
}
/** The load at a place: the most of it in the middle, nothing from `radius` on. */
export const placed = (load, at, radius) => ({ ...load, was: load, center: at, spread: (p) => Math.max(0, 1 - ((p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2 + (p[2] - at[2]) ** 2) / radius ** 2) });

/** What moving() gives. */
export class Moving {
    /** `states`: [{ when, loads, solver }], one for each position; `empty` the answer without the load. */
    constructor(how, states, empty, { target, radius }) {
        const { features: f, material, fixes } = how, s = states[0].solver, n = s.surface.positions.length / 3;
        Object.assign(this, { how, features: f, material, fixes, states, empty, target, radius, understood: how.understood, ignored: how.ignored, size: s.size, positions: states.map((q) => q.when) });
        this.walls = new Walls({ features: f, surface: s.surface, solver: s, fixes, material, size: s.size });
        /** The most that is asked of each corner of the surface, and at which position. */
        this.asked = new Float32Array(n); this.which = new Uint16Array(n);
        const far = { max: -1 };
        states.forEach(({ solver, when }, k) => {
            const { stress, move, positions: P } = solver.surface;
            for (let i = 0; i < n; i++) {
                const v = this.walls.measure(stress.subarray(6 * i, 6 * i + 6)), d = Math.hypot(move[3 * i], move[3 * i + 1], move[3 * i + 2]);
                if (v > this.asked[i]) { this.asked[i] = v; this.which[i] = k; }
                if (d > far.max) Object.assign(far, { max: d, at: [P[3 * i], P[3 * i + 1], P[3 * i + 2]], vector: Array.from(move.subarray(3 * i, 3 * i + 3)), when });
            }
        });
        /** The furthest that a place goes: { max, at, vector, when }. */
        this.displacement = far;
        /** As a Study's, each with `when`, the position that asks it. */
        this.spots = this.walls.look(this.asked, (i) => states[this.which[i]].solver).map((q) => ({ ...q, when: states[this.which[q.index]].when }));
        this.safety = material.yield && this.spots.length ? material.yield / this.spots[0].stress : null;
    }
    /** The material holds `target` times over at every position. Buckling is not in it. */
    get ok() { return this.safety !== null && this.safety >= this.target; }
    get first() { const w = this.spots[0]; return w ? { how: this.material.brittle ? 'breaks' : 'yields', where: w.where, point: w.point, stress: w.stress, sharp: w.sharp, when: w.when } : null; }
    get remedy() { return (this._remedy = this._remedy || (this.material.yield ? this.walls.remedy(this.target, this.spots) : { thicken: [], round: [] })); }
    get thicken() { return this.remedy.thicken; }
    get round() { return this.remedy.round; }
    /** The Study of the load where it asks the most, for its picture, its mesh and the stress at a place. */
    get worst() {
        if (this._worst) return this._worst;
        const { loads, solver } = this.states[this.which[this.spots[0].index]];
        return (this._worst = new Study({ ...this.how, loads }, solver, this.target, false));
    }
    /** What each fix gives back over the whole way, in N: [{ name, least: [x, y, z], most: [x, y, z] }]. */
    get reactions() {
        const all = this.states.map((s) => s.solver.reactions), over = (i, f) => [0, 1, 2].map((k) => f(...all.map((r) => r[i].force[k])));
        return all[0].map(({ name }, i) => ({ name, least: over(i, Math.min), most: over(i, Math.max) }));
    }
    /** How many times the load until it buckles, wherever that is: one search for each position, so it takes a while. */
    get buckling() {
        if (this._buckling !== undefined) return this._buckling;
        let like = null;
        const { features: f, material, fixes, size } = this, one = ({ loads, solver }) => {
            if (solver.kind === 'tetrahedra') return solver;
            const e = new Elements(f.part, material, fixes, loads, { size: Math.max(size, Math.cbrt((8.5 * f.part.volume) / MOST)), like });
            like = like || e;
            return e;
        };
        return (this._buckling = Math.min(...this.states.map((s) => one(s).buckling().factor)));
    }
    /** Passage after passage: `cycles` of them, with the part free of the load in between. The options are those of a Study's. */
    fatigue({ cycles, ...rest } = {}) {
        if (!(cycles > 0 && Number.isFinite(cycles))) throw new RangeError('strength: fatigue wants cycles, how often the load passes');
        return new Fatigue(this.walls, this.material, [{ cycles, states: [this.empty, ...this.states.map((s) => s.solver)].map((s) => ({ by: 1, stress: s.surface.stress, at: (p) => s.at(p) })) }], rest);
    }
    get text() {
        const { features: f, material: m, first, safety, target, thicken, round, displacement: d, positions: P } = this;
        const lines = [`Understood: ${m.name}; ${this.understood.join('; ')}, moving from ${f.place(P[0])} to ${f.place(P[P.length - 1])} in ${P.length} positions, spread over ${three(2 * this.radius)} mm.${this.ignored.length ? ` Passed over: ${this.ignored.join(', ')}.` : ''}`];
        if (safety !== null) lines.push(`Safety factor ${three(safety)} against ${m.brittle ? 'breaking' : 'yielding'} (${m.yield} N/mm2), ${target} wanted. Buckling is not in this.`);
        if (first) lines.push(`It ${safety === null ? 'is strained the most' : `${first.how} first`} ${first.where}, with the load at ${f.place(first.when)}: ${three(first.stress)} N/mm2${first.sharp ? ', as straightened out through the wall' : ''}.`);
        lines.push(`It moves ${f.len(d.max)} at most, at ${f.place(d.at)}, with the load at ${f.place(d.when)}.`);
        if (thicken.length) lines.push(`To reach ${target}: ${thicken.map((t) => `${t.wall} from ${f.len(t.thickness)} to about ${f.len(t.to)} (${t.why})`).join('; ')}.`);
        if (round.length) lines.push(`Give a larger radius ${both(round)}.`);
        return lines.join('\n');
    }
    toString() { return this.text; }
}
