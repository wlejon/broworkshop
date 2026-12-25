// lib/mechanism/motion.js — a machine followed through a time: where everything is, how
// fast, with what force, what runs into what and where two parts come nearest.

import { add, conj, cross, inverse, len, place, sub, turn, within } from './pose.js';
import { solidAt } from './machine.js';
import { rateOf, speedOf } from './solve.js';
import { wrenches } from './dynamics.js';

const DEG = 180 / Math.PI;

/** What Machine.motion gives. `stuck` is the time at which the parts could not go on, or null. */
export class Motion {
    constructor(machine, frames, { stuck, h }) {
        this.machine = machine;
        this.frames = frames;
        this.stuck = stuck;
        this.h = h;
    }
    get times() { return this.frames.map((f) => f.t); }
    frame(i) { const f = this.frames[i]; if (!f) throw new RangeError(`mechanism: a motion of ${this.frames.length} frames has no frame ${i}`); return f; }

    /** The state at any time within the motion. */
    stateAt(t) {
        const f = this.frames;
        let i = 0;
        while (i + 1 < f.length && f[i + 1].t <= t) i++;
        if (t < f[0].t || (i + 1 === f.length && t > f[i].t)) throw new RangeError(`mechanism: ${t} s is outside the motion, ${f[0].t} to ${f[f.length - 1].t} s`);
        if (f[i].t === t) return f[i].state;
        this.machine.began = f[0].t;
        return this.machine.follow(f[i].state, f[i].t, t, this.h).state;
    }
    /** Every part at a frame, as bro.cad and the CAD app take them. */
    placed(i) { return this.machine.placed(this.frame(i).state); }
    /** Where a part is at a frame: { p, q }, for a node in a scene. */
    pose(i, part) { this.machine.get(part); return this.frame(i).state.poses[part]; }

    /** A coordinate through the motion: [{ t, value, speed, acceleration }], in degrees or mm, and seconds. */
    curve(name) {
        const m = this.machine, c = m.known(name), k = c.kind === 'turn' ? DEG : 1;
        const rows = this.frames.map((f) => { m.began = this.frames[0].t; const { x } = m.detail(f, this.h); return { t: f.t, value: f.state.values[name] * k, speed: rateOf(m, f.state, x, c) * k }; });
        // How the speed changes: from the states a little before and after.
        const d = 20 * this.h;
        rows.forEach((r, i) => {
            const f = this.frames[i], side = (s) => { const q = m.step(f.state, f.t, f.t + s * d, this.h); return q ? rateOf(m, q, m.speedsAt(q, f.t + s * d, this.h), c) * k : null; }, a = side(-1), b = side(1);
            r.acceleration = a !== null && b !== null ? (b - a) / (2 * d) : b !== null ? (b - r.speed) / d : a !== null ? (r.speed - a) / d : 0;
        });
        return rows;
    }
    /** The way of a place of a part: [{ t, at, speed, acceleration }], as vectors. */
    path(part, point = [0, 0, 0]) {
        const m = this.machine;
        m.get(part);
        m.began = this.frames[0].t;
        return this.frames.map((f) => {
            const { x, rate } = m.detail(f, this.h), pose = f.state.poses[part], r = turn(pose.q, point), { v, w } = speedOf(m, x, part), { v: a, w: alpha } = speedOf(m, rate, part);
            return { t: f.t, at: place(pose, point), speed: add(v, cross(w, r)), acceleration: add(add(a, cross(alpha, r)), cross(w, cross(w, r))) };
        });
    }

    /** Forces at every frame, as `wrenches` gives them. */
    forces() {
        const m = this.machine;
        m.began = this.frames[0].t;
        return (this.known ||= this.frames.map((f) => { m.detail(f, this.h); return wrenches(m, f); }));
    }
    /**
     * What a drive has to give through the motion: { effort: [N mm or N], peak: { effort, t,
     * value }, mean, rms, power: { peak, mean } in W }.
     */
    effort(name) {
        const { kind } = this.machine.known(name), all = this.forces();
        if (!all[0].drives[name]) throw new RangeError(`mechanism: '${name}' is not driven`);
        const effort = all.map((f) => f.drives[name].effort), power = all.map((f) => f.drives[name].power);
        // Over the time: the first and the last count half.
        const mean = (list) => (list.length < 2 ? list[0] : (list.reduce((s, v) => s + v, 0) - (list[0] + list[list.length - 1]) / 2) / (list.length - 1));
        const i = effort.reduce((b, v, k) => (Math.abs(v) > Math.abs(effort[b]) ? k : b), 0);
        return { effort, peak: { effort: effort[i], t: this.frames[i].t, value: this.frames[i].state.values[name] * (kind === 'turn' ? DEG : 1) }, mean: mean(effort), rms: Math.sqrt(mean(effort.map((v) => v * v))), power: { peak: power.reduce((b, v) => (Math.abs(v) > Math.abs(b) ? v : b), 0), mean: mean(power) } };
    }
    /** The most that a mate carries: { force (N), moment (N mm), t }. */
    carried(mate) {
        const all = this.forces();
        if (!all[0].mates[mate]) throw new RangeError(`mechanism: there is no mate '${mate}'; there are ${Object.keys(all[0].mates).join(', ')}`);
        return all.reduce((b, f) => { const m = f.mates[mate], force = m.force ? len(m.force) : Math.abs(m.effort); return force > b.force ? { force, moment: m.moment ? len(m.moment) : 0, t: f.t, vector: m.force } : b; }, { force: -1 });
    }

    // ── Against each other ──────────────────────────────────────────────────

    // Pairs with solids, those of `only` or all but `skip`.
    pairs({ only, skip = [] } = {}) {
        if (only) return only.map(([a, b]) => [this.machine.get(a).name, this.machine.get(b).name]);
        const names = [...this.machine.parts.values()].filter((p) => p.solid).map((p) => p.name), out = [];
        const left = (a, b) => skip.some((s) => (Array.isArray(s) ? s.includes(a) && s.includes(b) : s === a || s === b));
        for (let i = 0; i < names.length; i++) for (let k = i + 1; k < names.length; k++) if (!left(names[i], names[k])) out.push([names[i], names[k]]);
        return out;
    }
    // The second part as the first one sees it, and the least that their boxes are apart.
    seen(state, a, b) {
        const m = this.machine, A = state.poses[a], rel = within(inverse(A), state.poses[b]), P = m.get(a).solid, Q = m.get(b).solid;
        const p = P.bounds, q = Q.bounds, half = q.size.map((v) => v / 2), mid = place(rel, q.min.map((v, i) => v + half[i]));
        // The box of the second one's box, turned.
        const wide = [0, 1, 2].map((i) => [0, 1, 2].reduce((s, k) => { const e = [0, 0, 0]; e[k] = 1; return s + Math.abs(turn(rel.q, e)[i]) * half[k]; }, 0));
        const gap = [0, 1, 2].map((i) => Math.max(0, p.min[i] - (mid[i] + wide[i]), mid[i] - wide[i] - p.max[i]));
        return { A, rel, P, apart: len(gap), Q: () => solidAt(Q, rel) };
    }
    // Whether the two are as they were before, as they see each other.
    same(a, b) { return !!a && len(sub(a.p, b.p)) < 1e-7 && Math.abs(a.q.reduce((s, v, i) => s + v * b.q[i], 0)) > 1 - 1e-14; }

    /**
     * What runs into what: [{ a, b, from, to, worst: { t, volume, at, size } }], times in
     * seconds, the volume shared in mm3 and where its middle is. Parts share more than
     * `volume` (0.01) to count: what only touches does not. The ends are found between the
     * frames too; one that is shorter than a frame may be missed. `skip` leaves out parts,
     * or pairs [a, b]; `only` is the pairs to look at.
     */
    clashes({ volume = 0.01, skip, only, refine = 5 } = {}) {
        const out = [];
        for (const [a, b] of this.pairs({ only, skip })) {
            let open = null, last = null, shared = null;
            const look = (state) => {
                const s = this.seen(state, a, b);
                if (this.same(last, s.rel)) return shared && { ...shared, at: shared.center && place(s.A, shared.center) };
                last = s.rel;
                shared = null;
                if (s.apart > 0) return null;
                const r = s.P.interference(s.Q());
                if (r.volume > volume) shared = r;
                return shared && { ...shared, at: place(s.A, shared.center) };
            };
            // The time between two at which it begins or ends.
            const edge = (t0, t1, inside) => { for (let k = 0; k < refine; k++) { const t = (t0 + t1) / 2; if (!!look(this.stateAt(t)) === inside) t0 = t; else t1 = t; } return (t0 + t1) / 2; };
            this.frames.forEach((f, i) => {
                const hit = look(f.state);
                if (hit) {
                    if (!open) out.push(open = { a, b, from: i ? edge(this.frames[i - 1].t, f.t, false) : f.t, to: f.t, worst: null });
                    open.to = f.t;
                    if (!open.worst || hit.volume > open.worst.volume) open.worst = { t: f.t, volume: hit.volume, at: hit.at, size: hit.bounds && hit.bounds.size };
                } else if (open) { open.to = edge(this.frames[i - 1].t, f.t, true); open = null; }
            });
        }
        return out.sort((p, q) => q.worst.volume - p.worst.volume);
    }

    /** Where two parts come nearest: { distance, t, a, b }, the places in the world. 0 where they touch. */
    clearance(a, b, { tolerance = 0.001, refine = 12 } = {}) {
        let best = { distance: Infinity }, last = null, at = 0;
        const look = (t, state) => {
            const s = this.seen(state, a, b);
            if (this.same(last, s.rel) || s.apart >= best.distance) return Infinity;
            last = s.rel;
            const d = s.P.distance(s.Q(), { tolerance });
            if (d.distance < best.distance) best = { distance: d.distance, t, a: place(s.A, d.a), b: place(s.A, d.b) };
            return d.distance;
        };
        this.frames.forEach((f, i) => { const old = best.distance; look(f.t, f.state); if (best.distance < old) at = i; });
        // Nearer still between the frames beside it.
        if (this.frames.length > 1 && best.distance > 0) {
            let lo = this.frames[Math.max(0, at - 1)].t, hi = this.frames[Math.min(this.frames.length - 1, at + 1)].t;
            for (let k = 0; k < refine && best.distance > 0; k++) {
                const step = (hi - lo) / 4, t = best.t;
                for (const s of [Math.max(lo, t - step), Math.min(hi, t + step)]) look(s, this.stateAt(s));
                lo = Math.max(lo, best.t - step);
                hi = Math.min(hi, best.t + step);
            }
        }
        return best;
    }
    /** `clearance` of all pairs, the nearest first; `under` leaves out what stays further apart. */
    clearances({ under = Infinity, skip, only, tolerance } = {}) {
        return this.pairs({ only, skip }).map(([a, b]) => ({ parts: [a, b], ...this.clearance(a, b, { tolerance }) })).filter((c) => c.distance < under).sort((p, q) => p.distance - q.distance);
    }
    /** The room the whole machine takes: { min, max, size }, by the parts' boxes. */
    room() {
        let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (const f of this.frames) for (const p of this.machine.parts.values()) {
            if (!p.solid) continue;
            const { min: lo, max: hi } = p.solid.bounds;
            for (let c = 0; c < 8; c++) {
                const at = place(f.state.poses[p.name], [c & 1 ? hi[0] : lo[0], c & 2 ? hi[1] : lo[1], c & 4 ? hi[2] : lo[2]]);
                min = min.map((v, i) => Math.min(v, at[i]));
                max = max.map((v, i) => Math.max(v, at[i]));
            }
        }
        return { min, max, size: max.map((v, i) => v - min[i]) };
    }
}

/** The same place given in a part's own coordinates. */
export const inPart = (pose, at) => turn(conj(pose.q), sub(at, pose.p));
