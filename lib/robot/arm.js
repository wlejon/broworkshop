// lib/robot/arm.js — serial arms: joints one after another from a base to a
// tool, by Denavit-Hartenberg's four numbers or joint by joint. Where the tool
// is, how it moves with the joints, and where it cannot move every way.
//
//   const arm = fromDH([{ d: 0.4, a: 0.05, alpha: -Math.PI / 2, low: -170, high: 170 }, ...], { degrees: true });
//   arm.fk(q);                         // the tool's pose
//   arm.jacobian(q);                   // six rows: the tool's speed (m/s), then its turning (rad/s)
//   arm.singular(q).text;              // which way it cannot go here
//   arm.ik(down([0.5, 0, 0.2]));       // every way of standing there (ik.js)

import { eigenSymmetric, zeros } from '/lib/model/num/dense.js';
import { about, add, apply, compose, cross, dot, fail, invert, len, only, placeOf, point, pose, poseOf, RAD, say, STILL, sub, times, turn, turnBack, turnMul, unit } from './common.js';
import { inverse } from './ik.js';

const NONE = Object.freeze({ mass: 0, com: [0, 0, 0], inertia: [0, 0, 0, 0, 0, 0, 0, 0, 0], shapes: [] });
const JOINT = ['name', 'type', 'before', 'axis', 'low', 'high', 'speed', 'acceleration', 'jerk', 'torque', 'viscous', 'coulomb', 'motor', 'link'];

/** Nine numbers of a tensor of inertia, from nine, or three (the diagonal), or six (xx, yy, zz, xy, yz, xz). */
export function tensor(I) {
    if (I.length === 9) return Array.from(I);
    const [x, y, z, xy = 0, yz = 0, xz = 0] = I;
    return [x, xy, xz, xy, y, yz, xz, yz, z];
}
/** The inertia of a mass spread evenly through a shape, about its middle and in the axes it is given in, with that middle. */
export function solidInertia(mass, shape) {
    if (shape.kind === 'box') {
        const [a, b, c] = shape.half.map((h) => h * h), D = [mass * (b + c) / 3, 0, 0, 0, mass * (a + c) / 3, 0, 0, 0, mass * (a + b) / 3];
        return { com: placeOf(shape.pose), inertia: turnMul(turnMul(shape.pose, D), turnBack(shape.pose)) };
    }
    // A capsule, reckoned as the cylinder that reaches half a radius past each of its ends.
    const d = sub(shape.b, shape.a), l = len(d) + shape.r, n = len(d) > 1e-9 ? unit(d) : [0, 0, 1], side = mass * (3 * shape.r ** 2 + l * l) / 12, along = mass * shape.r ** 2 / 2;
    return { com: times(add(shape.a, shape.b), 0.5), inertia: STILL.map((v, i) => side * v + (along - side) * n[Math.floor(i / 3)] * n[i % 3]) };
}
function linkOf(given = NONE, what = 'a link') {
    only(what, given, ['mass', 'com', 'inertia', 'shapes']);
    const shapes = (given.shapes || []).map((s) => shapeOf(s, what)), mass = given.mass || 0;
    if (!(mass >= 0)) fail('input', `${what}: mass is kilograms, not ${given.mass}`);
    const solid = mass > 0 && shapes.length ? solidInertia(mass, shapes[0]) : NONE;
    return { mass, com: given.com ? point(given.com, `${what}'s centre of mass`) : solid.com, inertia: given.inertia ? tensor(given.inertia) : solid.inertia, shapes };
}
/** A shape that a link has: { a, b, r } (a rod with round ends), { at, r } (a ball), or { half, pose } (a box). */
export function shapeOf(s, what = 'a shape') {
    if (s.half) return { kind: 'box', half: point(s.half, `${what}: half`), pose: poseOf(s.pose || s.at || [0, 0, 0], `${what}: pose`) };
    if (!(s.r > 0)) fail('input', `${what} is { a, b, r }, { at, r } or { half, pose }`);
    const a = point(s.a || s.at, `${what}: a`);
    return { kind: 'rod', a, b: s.b ? point(s.b, `${what}: b`) : a, r: s.r };
}
export const moveShape = (T, s) => (s.kind === 'box' ? { ...s, pose: compose(T, s.pose) } : { ...s, a: apply(T, s.a), b: apply(T, s.b) });
/** Two links as one, the second standing at T in the first's frame. */
export function joined(a, b, T = pose()) {
    const m = a.mass + b.mass, there = apply(T, b.com), com = m > 0 ? times(add(times(a.com, a.mass), there, b.mass), 1 / m) : [0, 0, 0];
    const moved = turnMul(turnMul(T, b.inertia), turnBack(T)), I = a.inertia.map((v, i) => v + moved[i]);
    for (const [mass, c] of [[a.mass, a.com], [b.mass, there]]) { const r = sub(c, com), rr = dot(r, r); for (let i = 0; i < 9; i++) I[i] += mass * (rr * STILL[i] - r[Math.floor(i / 3)] * r[i % 3]); }
    return { mass: m, com, inertia: I, shapes: [...a.shapes, ...b.shapes.map((s) => moveShape(T, s))] };
}

export class Arm {
    /**
     * `joints`, from the base on, each { name, type: 'revolute' | 'prismatic', before, axis, low, high, speed, acceleration, jerk,
     * torque, viscous, coulomb, motor, link }: `before` is the pose of the joint's frame in that of the joint before it, `axis` a
     * direction in its own, and `link` ({ mass, com, inertia, shapes }) is what moves with it, in that frame. `tool` is the
     * tool's pose in the last joint's frame, `base` that of the arm in the world, `foot` the shapes that stand still.
     */
    constructor(options) {
        only('Arm', options, ['name', 'joints', 'tool', 'base', 'foot', 'home', 'notes']);
        const { name = 'arm', joints, tool = pose(), base = pose(), foot = [], home, notes = [] } = options;
        if (!joints || !joints.length) fail('input', 'Arm: joints are needed, from the base on');
        this.name = name; this.tool = poseOf(tool, 'the tool'); this.base = poseOf(base, 'the base'); this.foot = foot.map((s) => shapeOf(s, 'the foot')); this.notes = notes; this.load = 0;
        this.joints = joints.map((j, i) => {
            const what = j.name || `joint ${i + 1}`;
            only(what, j, JOINT);
            const type = j.type || 'revolute';
            if (type !== 'revolute' && type !== 'prismatic') fail('input', `${what}: type is 'revolute' or 'prismatic', not ${type}`);
            const low = j.low ?? (type === 'revolute' ? -Math.PI : 0), high = j.high ?? (type === 'revolute' ? Math.PI : 1);
            if (!(low < high)) fail('input', `${what}: low (${low}) is to be below high (${high})`);
            const over = (k, usual) => { const v = j[k] ?? usual; if (!(v > 0)) fail('input', `${what}: ${k} is above zero`); return v; };
            const speed = over('speed', type === 'revolute' ? Math.PI : 1), acceleration = over('acceleration', 4 * speed);
            return { name: what, type, before: poseOf(j.before || [0, 0, 0], `${what}: before`), axis: unit(j.axis || [0, 0, 1], `${what}'s axis`), low, high, speed, acceleration, jerk: over('jerk', 10 * acceleration), torque: over('torque', Infinity), viscous: j.viscous || 0, coulomb: j.coulomb || 0, motor: j.motor || null, link: linkOf(j.link, `${what}'s link`) };
        });
        this.n = this.joints.length;
        this.home = home ? Array.from(home) : this.joints.map((j) => Math.min(j.high, Math.max(j.low, 0)));
    }

    /** The same arm with some of it changed: { tool, base, name, home, ... }. */
    with(changes) { const a = new Arm({ name: this.name, joints: this.joints, tool: this.tool, base: this.base, foot: this.foot, home: this.home, notes: this.notes, ...changes }); a.load = this.load; return a; }
    /** The arm with something in its tool: { mass, com, inertia, half (of a box about com), shapes }, in the tool's frame. */
    holding(load) {
        only('holding', load, ['mass', 'com', 'inertia', 'half', 'shapes']);
        const com = load.com || [0, 0, 0], shapes = load.shapes || (load.half ? [{ half: load.half, at: com }] : []);
        const last = this.joints[this.n - 1], link = joined(last.link, linkOf({ mass: load.mass || 0, com, shapes, ...(load.inertia ? { inertia: load.inertia } : {}) }, 'the load'), this.tool);
        const held = this.with({}); held.joints[this.n - 1].link = link; held.load = load.mass || 0;
        return held;
    }

    take(q) {
        if (!q || q.length !== this.n) fail('input', `${this.name} has ${this.n} joints; q has ${q ? q.length : 'no'} numbers`);
        return q;
    }
    /** The pose of every joint's frame, as turned, and last the tool's. */
    frames(q) {
        this.take(q);
        const out = new Array(this.n + 1);
        let T = this.base;
        for (let i = 0; i < this.n; i++) {
            const j = this.joints[i];
            T = compose(T, j.before);
            T = j.type === 'revolute' ? compose(T, pose([0, 0, 0], about(j.axis, q[i]))) : compose(T, pose(times(j.axis, q[i])));
            out[i] = T;
        }
        out[this.n] = compose(T, this.tool);
        return out;
    }
    /** The tool's pose. */
    fk(q) { return this.frames(q)[this.n]; }
    /** Every joint's axis in the world, as { at, along }. */
    axes(q, frames = this.frames(q)) { return this.joints.map((j, i) => ({ at: placeOf(frames[i]), along: turn(frames[i], j.axis) })); }
    /** Six rows by n: what a unit of speed of each joint gives the tool, or the point `at` (in the world) of the last link. */
    jacobian(q, { at, frames = this.frames(q) } = {}) {
        const J = zeros(6, this.n), p = at || placeOf(frames[this.n]);
        this.axes(q, frames).forEach((x, i) => {
            const turns = this.joints[i].type === 'revolute', v = turns ? cross(x.along, sub(p, x.at)) : x.along;
            for (let k = 0; k < 3; k++) { J[k][i] = v[k]; J[3 + k][i] = turns ? x.along[k] : 0; }
        });
        return J;
    }

    /** How far the tool can be from the first joint at the very most: the links laid end to end. */
    get span() {
        let s = len(placeOf(this.tool));
        for (let i = 1; i < this.n; i++) s += len(placeOf(this.joints[i].before));
        for (const j of this.joints) if (j.type === 'prismatic') s += Math.max(Math.abs(j.low), Math.abs(j.high));
        return s;
    }
    /** For each joint, no point it moves is further than this from where it is: what bounds how far a turn carries anything. */
    get extents() {
        const out = new Array(this.n), size = (s) => (s.kind === 'box' ? len(placeOf(s.pose)) + len(s.half) : Math.max(len(s.a), len(s.b)) + s.r);
        let far = len(placeOf(this.tool));
        for (let i = this.n - 1; i >= 0; i--) {
            const j = this.joints[i];
            out[i] = far = Math.max(far, ...j.link.shapes.map(size));
            far += len(placeOf(j.before)) + (j.type === 'prismatic' ? Math.max(Math.abs(j.low), Math.abs(j.high)) : 0);
        }
        return out;
    }
    /** Whether q keeps to the joints' limits. */
    within(q, slack = 1e-9) { return this.joints.every((j, i) => q[i] >= j.low - slack && q[i] <= j.high + slack); }
    /** How far the nearest joint is from its limit: { joint, left }, `left` below zero where it is past it. */
    toLimit(q) {
        let best = { joint: this.joints[0].name, left: Infinity };
        this.joints.forEach((j, i) => { const left = Math.min(q[i] - j.low, j.high - q[i]); if (left < best.left) best = { joint: j.name, left }; });
        return best;
    }
    /** Joints chosen evenly between their limits; `random` is a lib/frame Random. */
    random(random) { return this.joints.map((j) => { const lo = Math.max(j.low, -Math.PI), hi = Math.min(j.high, j.type === 'revolute' && j.high === Infinity ? Math.PI : j.high); return lo + (hi - lo) * random.uniform(); }); }

    /** Every q that brings the tool to a pose, or the nearest to it: see ik.js. */
    ik(target, options) { return inverse(this, target, options); }

    /**
     * How freely the tool moves at q: { ease, lost, kind, text }. `ease` is the least speed that a unit of
     * joint speed gives over the greatest, turning counted at the arm's span: 0 where some way is closed.
     * `lost` is that way, { move, turn }; `kind` 'wrist', 'elbow' or 'shoulder' where the arm has such.
     */
    singular(q, { least = 0.02 } = {}) {
        const J = this.jacobian(q), L = this.span / 2, M = zeros(6);
        for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) { let s = 0; for (let k = 0; k < this.n; k++) s += (J[a][k] / (a < 3 ? L : 1)) * (J[b][k] / (b < 3 ? L : 1)); M[a][b] = s; }
        const { values, vectors } = eigenSymmetric(M), v = vectors.map((r) => r[0]), ease = Math.sqrt(Math.max(0, values[0]) / Math.max(1e-300, values[5]));
        const lost = { move: v.slice(0, 3), turn: v.slice(3) }, near = ease < least, kind = near ? this.kindOf(q) : null;
        const way = (d) => { const u = unit(d), k = u.findIndex((c) => Math.abs(c) > 0.98); return k >= 0 ? 'xyz'[k] : `(${u.map((c) => c.toFixed(2)).join(', ')})`; };
        const m = len(lost.move), r = len(lost.turn), what = m > 0.95 ? `move along ${way(lost.move)}` : r > 0.95 ? `turn about ${way(lost.turn)}` : `move along ${way(lost.move)} and turn about ${way(lost.turn)} as it would have to`;
        const why = { wrist: 'two axes of the wrist stand in one line', elbow: 'the elbow is stretched or folded', shoulder: 'the wrist is over the first axis' }[kind];
        const few = this.n < 6;
        return { ease, lost, kind, near, text: few ? `With ${this.n} joints the tool can never move every way; here it cannot ${what}.` : near ? `The tool can hardly ${what} here${why ? `: ${why}` : ''}.` : `The tool moves every way here; the hardest is to ${what}, ${say(1 / ease)} times harder than the easiest.` };
    }
    kindOf(q) {
        const w = this.wrist;
        if (!w) return null;
        const F = this.frames(q), x = this.axes(q, F), c = apply(F[3], w.inFourth), bend = Math.abs(dot(cross(x[3].along, x[4].along), x[5].along));
        const v = [0, 1, 2].map((i) => cross(x[i].along, sub(c, x[i].at))), L = this.span / 2, det = Math.abs(dot(cross(v[0], v[1]), v[2])) / L ** 3;
        if (bend < 0.1 && bend < 10 * det) return 'wrist';
        return len(cross(v[1], v[2])) < 0.1 * Math.max(1e-12, len(v[1]) * len(v[2])) ? 'elbow' : 'shoulder';
    }
    /** Where the last three of six turning axes meet, if they do: { inFourth, at } (in the fourth joint's frame, and in the world at q = 0); null else. */
    get wrist() {
        if (this._wrist !== undefined) return this._wrist;
        this._wrist = null;
        if (this.n !== 6 || this.joints.some((j) => j.type !== 'revolute')) return null;
        const F = this.frames(new Array(6).fill(0)), x = this.axes(null, F), [a, b, c] = [x[3], x[4], x[5]], n = cross(a.along, b.along), nn = dot(n, n);
        if (nn < 1e-12) return null;
        const d = sub(b.at, a.at), t = dot(cross(d, b.along), n) / nn, p = add(a.at, a.along, t), off = (l) => len(cross(sub(p, l.at), l.along)), hair = 1e-7 * Math.max(0.1, this.span);
        if (off(b) > hair || off(c) > hair || len(cross(b.along, c.along)) < 1e-6) return null;
        return (this._wrist = { at: p, inFourth: apply(invert(F[3]), p) });
    }

    /** What the arm is, in words. */
    describe() {
        const parts = this.joints.map((j) => (j.type === 'revolute' ? (j.low === -Infinity ? `${j.name} turns without end` : `${j.name} from ${Math.round(j.low / RAD)} to ${Math.round(j.high / RAD)} degrees`) : `${j.name} slides from ${say(j.low)} to ${say(j.high)} m`));
        const mass = this.joints.reduce((s, j) => s + j.link.mass, 0);
        return `${this.name}: ${this.n} joints (${parts.join('; ')}); ${say(this.span)} m from the first joint at most${mass ? `; its moving parts weigh ${say(mass)} kg` : ''}.${this.wrist ? ' Its last three axes meet, so its joints follow from a pose in closed form.' : ''}${this.notes.length ? ` ${this.notes.join(' ')}` : ''}`;
    }
}

/**
 * An arm from Denavit and Hartenberg's table (each frame at its link's far end): rows of { d, a, alpha, theta },
 * where a turning joint adds to `theta` and a sliding one (type 'prismatic') to `d`, with a joint's other options. A row's
 * `link` is given in that row's frame, as tables have it. With `degrees`, theta, alpha, low, high, and speed, acceleration
 * and jerk of turning joints are in degrees. `modified` takes Craig's form: alpha and a come before the turn.
 */
export function fromDH(rows, options = {}) {
    only('fromDH', options, ['degrees', 'modified', 'name', 'tool', 'base', 'foot', 'home']);
    const { degrees = false, modified = false, tool = pose(), ...rest } = options, u = degrees ? RAD : 1, joints = [];
    let carried = pose();
    rows.forEach((row, i) => {
        const { d = 0, a = 0, alpha = 0, theta = 0, link, ...more } = row, turns = (more.type || 'revolute') === 'revolute';
        if (turns) for (const k of ['low', 'high', 'speed', 'acceleration', 'jerk']) if (more[k] !== undefined) more[k] *= u;
        const across = pose([a, 0, 0], about([1, 0, 0], alpha * u)), up = pose([0, 0, d], about([0, 0, 1], theta * u));
        const before = modified ? compose(compose(carried, across), up) : compose(carried, pose([0, 0, 0], about([0, 0, 1], theta * u)));
        const after = modified ? pose() : compose(pose([0, 0, d]), across);
        joints.push({ name: `joint ${i + 1}`, ...more, before, ...(link ? { link: joined(NONE, linkOf(link, `row ${i + 1}'s link`), after) } : {}) });
        carried = after;
    });
    const home = rest.home && rest.home.map((v, i) => (joints[i].type === 'prismatic' ? v : v * u));
    return new Arm({ ...rest, ...(home ? { home } : {}), joints, tool: compose(carried, poseOf(tool, 'the tool')) });
}
