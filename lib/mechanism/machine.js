// lib/mechanism/machine.js — parts, what holds them together, and what drives them.

import { about, across, add, axisOf, between, conj, cross, dot, inverse, len, mul, place, qmul, STILL, sub, turn, within } from './pose.js';
import { gripOf, KINDS } from './mates.js';
import { equations, freedom, moved, rateOf, settle, speeds, stateOf } from './solve.js';
import { Motion } from './motion.js';
import { wrenches } from './dynamics.js';

const RAD = Math.PI / 180;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, what) => { if (!Array.isArray(v) || v.length !== 3 || !v.every(isNum)) throw new TypeError(`mechanism: ${what} is [x, y, z]`); return v.slice(); };
// The same chance every time.
function chance(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }

/** A solid at a place. */
export function solidAt(solid, m) {
    const { axis, degrees } = axisOf(m.q), t = degrees ? solid.rotate(axis, degrees) : solid;
    return m.p.some((v) => v !== 0) ? t.move(m.p) : t;
}

export class Machine {
    constructor(name = 'machine') {
        this.name = name;
        this.parts = new Map();
        this.mates = [];
        this.coords = new Map();
        this.springs = [];
        this.loads = [];
        this.gravity = [0, 0, -9.81];
        this.state = null;
        /** How long one go of the machine is, in s, and in how many steps: what `motion` takes unless told. */
        this.span = 1;
        this.steps = 72;
        /** What the CAD app asks lib/strength about one part: { part, material, fix, loads }. */
        this.strain = null;
    }
    lasts(seconds, steps = this.steps) { this.span = seconds; this.steps = steps; return this; }

    // ── Parts ───────────────────────────────────────────────────────────────

    /**
     * A part, drawn in its own coordinates (or `{ solid }`, as a cad.part and the standard
     * parts are) and put about where it goes: `rotate` as [axis, degrees], or a list of
     * those one after another, then `at`. The first one stays where it is, and so do
     * those with `fixed`. `density` in kg/m3 (7850), or `mass` in kg for one without a solid.
     */
    part(name, what, options = {}) {
        if (this.parts.has(name)) throw new RangeError(`mechanism: there is a part '${name}' already`);
        const solid = what && what.solid ? what.solid : what || null, o = { ...(what && what.solid && what.options), ...options };
        let q = STILL.q;
        for (const [axis, degrees] of !o.rotate ? [] : Array.isArray(o.rotate[0]) && Array.isArray(o.rotate[0][0]) || typeof o.rotate[0][0] === 'string' && Array.isArray(o.rotate[0]) ? o.rotate : [o.rotate]) q = qmul(about(bro.cad.direction(axis), degrees), q);
        const pose = { p: o.at ? vec(o.at, `the place of '${name}'`) : [0, 0, 0], q };
        this.parts.set(name, { name, solid, pose, fixed: o.fixed !== undefined ? !!o.fixed : !this.parts.size, density: o.density || 7850, mass: o.mass, color: o.color, note: o.note || (what && what.note) || '', group: o.group });
        this.state = null;
        return this;
    }
    get(name) {
        const p = this.parts.get(name);
        if (!p) throw new RangeError(`mechanism: there is no part '${name}'; there are ${[...this.parts.keys()].join(', ')}`);
        return p;
    }
    /** What a part weighs: { mass (kg), center, inertia (kg mm2, about the centre) }, in its own coordinates. */
    massOf(name) {
        const p = this.get(name);
        if (p.weight) return p.weight;
        if (!p.solid) return (p.weight = { mass: p.mass || 0, center: [0, 0, 0], inertia: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] });
        const m = p.solid.mass(p.density), k = (p.mass ? p.mass / m.mass : 1e-3);
        return (p.weight = { mass: m.mass * k, center: m.center, inertia: m.inertia.map((r) => r.map((v) => v * k)) });
    }

    // ── What holds them ─────────────────────────────────────────────────────

    grip([part, pick], what) {
        const p = this.get(part);
        try { return { ...gripOf(p.solid, pick, part), part }; } catch (e) { throw new Error(`${what}, '${part}': ${e.message}`); }
    }
    mate(kind, a, b, o = {}) {
        if (!Array.isArray(a) || !Array.isArray(b)) throw new TypeError(`mechanism.${kind}: each side is [part, pick]`);
        if (a[0] === b[0]) throw new RangeError(`mechanism.${kind}: a part is not held to itself`);
        const name = o.name || `${kind} ${a[0]}-${b[0]}`, m = { ...o, name: this.mates.some((k) => k.name === name) ? `${name} ${this.mates.length}` : name, kind, a: this.grip(a, kind), b: this.grip(b, kind) };
        if (KINDS[kind].check) KINDS[kind].check(m);
        this.mates.push(m);
        this.state = null;
        return m;
    }
    /** Two flat faces against each other, or with `flip` looking the same way. */
    coincident(a, b, o = {}) { this.mate('coincident', a, b, { ...o, d: 0 }); return this; }
    /** Two flat faces `d` mm apart, along the way the first one looks. */
    distance(a, b, d, o = {}) { this.mate('coincident', a, b, { ...o, d }); return this; }
    /** Two axes in one line, free to turn and to slide. */
    concentric(a, b, o) { this.mate('concentric', a, b, o); return this; }
    parallel(a, b, o) { this.mate('parallel', a, b, o); return this; }
    /** Two directions at an angle, in degrees. */
    angle(a, b, degrees, o = {}) { this.mate('angle', a, b, { ...o, cosine: Math.cos(degrees * RAD) }); return this; }
    perpendicular(a, b, o) { return this.angle(a, b, 90, o); }
    /** Two places as one. */
    ball(a, b, o) { this.mate('ball', a, b, o); return this; }
    onPlane(a, b, o = {}) { this.mate('onPlane', a, b, { d: 0, ...o }); return this; }
    onAxis(a, b, o) { this.mate('onAxis', a, b, o); return this; }
    /** A round face on a flat one, or two round ones; `inside`: one within the other. */
    tangent(a, b, o) { this.mate('tangent', a, b, o); return this; }
    /** Two places as far apart as they are put, or `d`. */
    link(a, b, d, o = {}) { this.mate('link', a, b, { ...o, d }); return this; }
    /** Turns about an axis. Along it the two stay as they are put, or `d` from one axis's origin to the other's. */
    hinge(a, b, o = {}) { this.mate('hinge', a, b, { d: undefined, ...o }); return this; }
    /** Slides along a direction and does not turn. */
    slider(a, b, o) { this.mate('slider', a, b, o); return this; }
    /** Held as they are put. */
    lock(a, b, o = {}) { this.mate('lock', [a, [0, 0, 0]], [b, [0, 0, 0]], o); return this; }

    // ── Coordinates, and what ties them ─────────────────────────────────────

    coord(kind, name, part, pick, o) {
        if (this.coords.has(name)) throw new RangeError(`mechanism: there is a coordinate '${name}' already`);
        const g = this.grip([part, pick], kind);
        if (!g.dir) throw new TypeError(`mechanism.${kind}: '${name}' needs an axis or a direction`);
        const from = o.from || [...this.parts.values()].find((p) => p.fixed).name;
        this.get(from);
        if (from === part) throw new RangeError(`mechanism.${kind}: '${name}' is of '${part}' against itself; give another with from`);
        this.coords.set(name, { kind, name, part, from, grip: g, reverse: !!o.reverse });
        this.state = null;
        return this;
    }
    /** Names how far a part has turned about an axis of its own, in degrees from where it starts, seen from the fixed part or from `from`. */
    turning(name, part, axis, o = {}) { return this.coord('turn', name, part, axis, o); }
    /** Names how far a part has gone along a direction, in mm. */
    travel(name, part, direction, o = {}) { return this.coord('travel', name, part, direction, o); }

    known(name) { const c = this.coords.get(name); if (!c) throw new RangeError(`mechanism: there is no coordinate '${name}'; there are ${[...this.coords.keys()].join(', ') || 'none'}`); return c; }
    /** `out` follows `by`: out = f(by) - f(0), in degrees and mm. `slope` is how f changes, worked out by steps when it is left out. */
    couple(out, by, f, slope, o = {}) {
        const y = this.known(out), x = this.known(by), a = x.kind === 'turn' ? RAD : 1, b = y.kind === 'turn' ? RAD : 1, h = x.kind === 'turn' ? 1e-3 : 1e-4, start = f(0);
        const s = slope || ((v) => (f(v + h) - f(v - h)) / (2 * h));
        this.mates.push({ kind: 'couple', name: o.name || `${out} by ${by}`, out: y, by: x, f: (v) => (f(v / a) - start) * b, slope: (v) => s(v / a) * b / a, what: o.what || 'couple' });
        this.state = null;
        return this;
    }
    ratio(out, by, k, what) { return this.couple(out, by, (v) => k * v, () => k, { what }); }
    /** Two gears in mesh by their numbers of teeth; `inside`: the first runs in a ring. Coordinates of a planet's gears are taken from its carrier. */
    gear(by, out, teeth, { inside = false } = {}) { return this.ratio(out, by, (inside ? 1 : -1) * this.sameWay(by, out) * teeth[0] / teeth[1], 'gear'); }
    /** A belt or a chain between two wheels, by their diameters or teeth; `crossed` turns the second the other way. */
    belt(by, out, sizes, { crossed = false } = {}) { return this.ratio(out, by, (crossed ? -1 : 1) * this.sameWay(by, out) * sizes[0] / sizes[1], 'belt'); }
    /** A rack goes along as its pinion of a pitch radius turns. */
    rack(by, out, radius, { reverse = false } = {}) { return this.ratio(out, by, (reverse ? -1 : 1) * radius * RAD, 'rack'); }
    /** A screw of a lead goes along its axis as it turns; `nut`: it is the nut that goes, and the screw that turns. */
    screw(by, out, lead, { left = false, nut = false } = {}) { return this.ratio(out, by, (left ? -1 : 1) * (nut ? -1 : 1) * lead / 360, 'screw'); }
    /** A follower goes by a cam's law: { at(degrees), slope(degrees) } from cams.js, or a function. */
    cam(by, out, law) { return typeof law === 'function' ? this.couple(out, by, law, null, { what: 'cam' }) : this.couple(out, by, (v) => law.at(v), (v) => law.slope(v), { what: 'cam' }); }
    // Whether two axes point the same way as they are drawn: a ratio is about the wheels, not about which way their axes were taken.
    sameWay(a, b) {
        const d = [a, b].map((n) => { const c = this.known(n); return mul(turn(this.get(c.part).pose.q, c.grip.dir), c.reverse ? -1 : 1); });
        return dot(d[0], d[1]) < 0 ? -1 : 1;
    }

    /** What a coordinate is to do: a function of the time in seconds, or so many degrees or mm a second. */
    drive(name, law) {
        const c = this.known(name), f = typeof law === 'function' ? law : (t) => law * t;
        this.mates = this.mates.filter((m) => m.kind !== 'drive' || m.out !== c);
        this.mates.push({ kind: 'drive', name: `drive ${name}`, out: c, law: (t) => f(t) * (c.kind === 'turn' ? RAD : 1), want: 0 });
        this.state = null;
        return this;
    }

    // ── What pulls at them ──────────────────────────────────────────────────

    /** A spring between two places [part, place], of a rate in N/mm and a length without load. `damping` in N s/mm. */
    spring(a, b, { rate, free, damping = 0, name = `spring ${a[0]}-${b[0]}` }) {
        if (!(rate > 0) || !isNum(free)) throw new TypeError('mechanism.spring: a rate in N/mm and a free length are needed');
        this.springs.push({ name, a: this.grip(a, 'spring'), b: this.grip(b, 'spring'), rate, free, damping });
        return this;
    }
    /** A force in N on a place of a part, and a torque in N mm; each a vector or a function of { t, value(name), rate(name) }. */
    load(part, { at = [0, 0, 0], force = null, torque = null, name = `load on ${part}` }) {
        this.get(part);
        this.loads.push({ name, part, at: vec(at, 'the place of a load'), force, torque });
        return this;
    }

    // ── Put together ────────────────────────────────────────────────────────

    active() { return this.started ? this.mates : this.mates.filter((m) => m.a); }

    layOut() {
        this.index = {};
        this.columns = 0;
        let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const p of this.parts.values()) {
            this.index[p.name] = p.fixed ? -1 : this.columns;
            if (!p.fixed) this.columns += 6;
            if (!p.solid) continue;
            const { min, max } = p.solid.bounds, c = place(p.pose, min.map((v, i) => (v + max[i]) / 2)), r = Math.hypot(...min.map((v, i) => max[i] - v)) / 2;
            lo = lo.map((v, i) => Math.min(v, c[i] - r));
            hi = hi.map((v, i) => Math.max(v, c[i] + r));
        }
        this.reach = Math.max(1, Math.min(1e5, Number.isFinite(lo[0]) ? Math.hypot(...sub(hi, lo)) / 4 : 50));
    }

    // Part by part from the fixed ones, turned and moved so that the mates to those before it
    // nearly hold: from there the solver finds the rest.
    roughly(poses) {
        const done = new Set([...this.parts.values()].filter((p) => p.fixed).map((p) => p.name)), left = [...this.parts.keys()].filter((n) => !done.has(n));
        const holding = (name) => this.mates.filter((m) => m.a && m.kind !== 'tangent' && m.kind !== 'link' && m.kind !== 'lock' && ((m.a.part === name && done.has(m.b.part)) || (m.b.part === name && done.has(m.a.part))))
            .map((m) => (m.a.part === name ? { m, a: m.b, b: m.a, swap: true } : { m, a: m.a, b: m.b, swap: false }));
        while (left.length) {
            const name = left.splice(Math.max(0, left.findIndex((n) => holding(n).length)), 1)[0], all = holding(name);
            // Faces say which way they look, and go first; an axis goes the nearer way.
            const ways = all.filter((k) => ['coincident', 'concentric', 'hinge', 'slider', 'parallel'].includes(k.m.kind)).sort((x, y) => (y.m.kind === 'coincident') - (x.m.kind === 'coincident'));
            const aim = (k) => { const want = turn(poses[k.a.part].q, k.a.dir), is = turn(poses[name].q, k.b.dir); return { is, want: mul(want, k.m.kind === 'coincident' ? (k.m.flip ? 1 : -1) : dot(want, is) < 0 ? -1 : 1) }; };
            const turned = (q) => { poses[name] = { ...poses[name], q: qmul(q, poses[name].q) }; };
            if (ways.length) {
                const { is, want: n } = aim(ways[0]);
                turned(between(is, n));
                // What is left is a turn about that, for the next one that looks another way.
                const next = ways.slice(1).map(aim).map((k) => ({ is: add(k.is, n, -dot(k.is, n)), want: add(k.want, n, -dot(k.want, n)) })).find((k) => len(k.is) > 0.1 && len(k.want) > 0.1);
                if (next) turned(about(n, Math.atan2(dot(cross(next.is, next.want), n), dot(next.is, next.want)) / RAD));
            }
            for (const { m, a, b, swap } of all) {
                if (m.kind === 'parallel' || m.kind === 'angle' || m.kind === 'slider') continue;
                let gap = sub(place(poses[a.part], a.origin), place(poses[name], b.origin));
                const n = m.a.dir && turn(poses[m.a.part].q, m.a.dir);
                if (m.kind === 'coincident' || m.kind === 'onPlane') gap = mul(n, dot(gap, n) + (swap ? -1 : 1) * (m.d || 0));
                if ((m.kind === 'concentric' || m.kind === 'hinge' || m.kind === 'onAxis') && n) gap = add(gap, n, -dot(gap, n));
                poses[name] = { ...poses[name], p: add(poses[name].p, gap) };
            }
            done.add(name);
        }
        return poses;
    }

    /**
     * Puts the parts where all mates hold, nearest to where they were put, and counts
     * every coordinate from there. Throws, naming the mates that do not hold.
     */
    assemble() {
        if (this.state) return this;
        this.layOut();
        this.started = false;
        const drawn = Object.fromEntries([...this.parts.values()].map((p) => [p.name, p.pose]));
        for (const m of this.mates) {
            if (!m.a) continue;
            const A = drawn[m.a.part], B = drawn[m.b.part], rel = within(inverse(A), B);
            if (m.kind === 'link' && m.d === undefined) m.d = Math.hypot(...sub(place(B, m.b.origin), place(A, m.a.origin)));
            if (m.kind === 'hinge' && m.d === undefined) m.d = dot(sub(place(rel, m.b.origin), m.a.origin), m.a.dir);
            if (m.kind === 'lock') { m.a.origin = rel.p; m.b.origin = [0, 0, 0]; m.held = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => turn(conj(rel.q), v)); }
        }
        const saved = this.coords;
        this.coords = new Map();    // there is nothing to count from yet
        let best = null;
        try {
            for (const m of this.mates) if (m.kind === 'slider') this.guide(m, drawn);
            best = settle(this, stateOf(this, drawn));
            // Where that fails, or faces look the wrong way, from a rougher beginning, and then from others about it.
            if (!best.ok || !this.facing(best.state)) {
                const rough = this.roughly({ ...drawn }), any = chance(7);
                for (let i = 0; i < 24 && !(best.ok && this.facing(best.state)); i++) {
                    const x = Array.from({ length: this.columns }, (_, c) => (i ? any() * (c % 6 < 3 ? 0.3 * this.reach : 0.9) : 0)), next = settle(this, stateOf(this, moved(this, rough, x)));
                    if ((next.ok && this.facing(next.state)) || next.error < best.error) best = next;
                }
            }
        } finally { this.coords = saved; }
        if (!best.ok || !this.facing(best.state)) {
            const R = equations(this, { ...best.state, values: {} }), wrong = new Map();
            R.r.forEach((r, i) => { const e = Math.abs(r) * (R.angular[i] ? this.reach : 1); if (e > 1e-6 * this.reach) wrong.set(R.of[i].name, Math.max(e, wrong.get(R.of[i].name) || 0)); });
            throw new Error(wrong.size ? `mechanism '${this.name}' does not go together: ${[...wrong].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, e]) => `${n} is ${e.toPrecision(3)} mm off`).join(', ')}` : `mechanism '${this.name}': two faces that are to touch look the same way; turn a part, or give flip`);
        }
        const { poses } = best.state;
        for (const c of this.coords.values()) {
            const A = poses[c.from], B = poses[c.part], at = place(B, c.grip.origin), dir = turn(B.q, c.grip.dir);
            c.dir = mul(turn(conj(A.q), dir), c.reverse ? -1 : 1);
            c.origin = c.grip.origin;
            c.base = place(inverse(A), at);
            c.rest = conj(qmul(conj(A.q), B.q));
            c.zero = 0;
        }
        this.started = true;
        for (const m of this.mates) if (m.kind === 'drive') m.want = 0;
        this.state = stateOf(this, poses);
        this.start = this.state;
        return this;
    }
    // The way across that a slider keeps, from how the two are drawn.
    guide(m, poses) {
        const A = poses[m.a.part], B = poses[m.b.part], rel = within(inverse(A), B), sides = m.a.sides || (m.a.sides = across(m.a.dir)), gap = sub(place(rel, m.b.origin), m.a.origin);
        m.u = m.u === undefined ? dot(gap, sides[0]) : m.u;
        m.v = m.v === undefined ? dot(gap, sides[1]) : m.v;
        m.side = turn(conj(rel.q), sides[1]);
    }
    // Whether faces that are to touch look at each other.
    facing(state) {
        return this.mates.every((m) => m.kind !== 'coincident' || (dot(turn(state.poses[m.a.part].q, m.a.dir), turn(state.poses[m.b.part].q, m.b.dir)) > 0) === !!m.flip);
    }

    /** { freedom, free: [parts], twice }: what the mates, ties and drives leave open. */
    get freedom() { this.assemble(); return freedom(this, this.state); }
    /** The same without the drives: in how many ways the machine can move. */
    get mobility() { const all = this.mates; this.assemble(); this.mates = all.filter((m) => m.kind !== 'drive'); try { return freedom(this, this.state).freedom; } finally { this.mates = all; } }

    // ── Moved ───────────────────────────────────────────────────────────────

    // How fast the drives go at a time.
    ratesAt(t, h) { return new Map(this.mates.filter((m) => m.kind === 'drive').map((m) => [m, (m.law(t + h) - m.law(t - h)) / (2 * h)])); }
    speedsAt(state, t, h) { return speeds(this, state, this.ratesAt(t, h)); }

    // The state at t1 from the one at t0, near to it. Null when there is none, or only one that is a jump away.
    step(state, t0, t1, h) {
        const x = this.speedsAt(state, t0, h).map((v) => v * (t1 - t0)), near = {};
        for (const c of this.coords.values()) near[c.name] = state.values[c.name] + rateOf(this, state, x, c);
        for (const m of this.mates) if (m.kind === 'drive') m.want = m.law(t1) - m.law(this.began || 0);
        const guess = stateOf(this, moved(this, state.poses, x), near), found = settle(this, guess);
        if (!found.ok) return null;
        for (const [name, c] of Object.entries(this.index)) {
            if (c < 0) continue;
            const a = guess.poses[name], b = found.state.poses[name], d = Math.abs(a.q.reduce((s, v, i) => s + v * b.q[i], 0));
            if (d < Math.cos(0.2) || Math.hypot(...sub(a.p, b.p)) > 0.4 * this.reach) return null;
        }
        return found.state;
    }
    // In smaller steps where one is too much.
    follow(state, t0, t1, h) {
        let at = t0, dt = t1 - t0;
        const least = Math.abs(dt) / 1024;
        while (Math.abs(t1 - at) > 1e-12 * Math.max(1, Math.abs(t1))) {
            if (Math.abs(dt) > Math.abs(t1 - at)) dt = t1 - at;
            const next = this.step(state, at, at + dt, h);
            if (next) { state = next; at += dt; dt *= 2; } else { dt /= 2; if (Math.abs(dt) < least) return { state, at, stuck: true }; }
        }
        return { state, at: t1, stuck: false };
    }

    /**
     * The machine driven from one time to another: a Motion of `steps` + 1 frames. It ends
     * early, and says so in `stuck`, where the parts cannot go on.
     */
    motion({ from = 0, to = from + this.span, steps = this.steps } = {}) {
        this.assemble();
        if (!this.mates.some((m) => m.kind === 'drive')) throw new Error(`mechanism '${this.name}': nothing drives it; name a coordinate with turning or travel, and give it to drive`);
        const { freedom: open, free } = this.freedom;
        if (open) throw new Error(`mechanism '${this.name}': ${open} way${open > 1 ? 's' : ''} to move ${open > 1 ? 'are' : 'is'} left open, by ${free.join(', ')}; hold or drive ${free.length > 1 ? 'them' : 'it'}`);
        const h = Math.abs(to - from) * 1e-5 || 1e-5, frames = [];
        this.began = from;
        let state = this.start, stuck = null;
        for (let i = 0; i <= steps; i++) {
            const t = from + (to - from) * i / steps;
            if (i) {
                const next = this.follow(state, frames[i - 1].t, t, h);
                state = next.state;
                if (next.stuck) { stuck = next.at; break; }
            }
            frames.push({ t, state });
        }
        return new Motion(this, frames, { stuck, h });
    }

    // Everything about one time: speeds, and how those change.
    detail(frame, h) {
        if (frame.x) return frame;
        const { t, state } = frame, d = 20 * h, x = this.speedsAt(state, t, h);
        const side = (k) => { const s = this.step(state, t, t + k * d, h); return s ? this.speedsAt(s, t + k * d, h) : null; };
        const a = side(-1), b = side(1), rate = Float64Array.from(x, (v, i) => (a && b ? (b[i] - a[i]) / (2 * d) : b ? (b[i] - v) / d : a ? (v - a[i]) / d : 0));
        return Object.assign(frame, { x, rate });
    }

    /** What the drives must give, and what the mates carry, with the machine at rest where it stands. */
    statics() { this.assemble(); return wrenches(this, { t: 0, state: this.state, x: new Float64Array(this.columns), rate: new Float64Array(this.columns) }); }

    // ── Shown and handed on ─────────────────────────────────────────────────

    /** A part's solid where it is at a state. */
    solid(name, state = this.assemble().state) { const p = this.get(name); return p.solid && solidAt(p.solid, state.poses[name]); }
    /** Every part where it is: what bro.cad writes and the CAD app shows. */
    placed(state = this.assemble().state) { return [...this.parts.values()].filter((p) => p.solid).map((p) => ({ name: p.name, solid: this.solid(p.name, state), color: p.color })); }
    // For bro.cad.encode: a STEP file has a part that is used twice once.
    _nodes() {
        const { poses } = this.assemble().state, rows = (m) => [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap((v) => turn(m.q, v)).concat(m.p);
        return [{ name: this.name, parent: -1, place: rows(STILL), solids: [] }, ...[...this.parts.values()].filter((p) => p.solid).map((p) => ({ name: p.name, parent: 0, place: rows(poses[p.name]), solids: [p.solid] }))];
    }
    mass() {
        const { poses } = this.assemble().state;
        let mass = 0, c = [0, 0, 0];
        const parts = [...this.parts.keys()].map((name) => { const m = this.massOf(name), center = place(poses[name], m.center); mass += m.mass; c = add(c, center, m.mass); return { name, mass: m.mass, center }; });
        return { mass, center: mass ? mul(c, 1 / mass) : c, parts };
    }

    /**
     * Bodies and joints in a bro.dynamics world, in metres, y up. Convex hulls stand for
     * the shapes, and the parts do not touch each other (`collide` lets them). Hinges,
     * sliders, balls, locks and links become joints; the other mates have no joint there
     * and are named in `left`, as are gears, belts, screws and cams.
     */
    toDynamics(world, { position = [0, 0, 0], collide = false, friction = 0.5 } = {}) {
        const { poses } = this.assemble().state, up = about([1, 0, 0], -90), k = 1e-3, bodies = {}, joints = {}, left = [];
        const at = (p) => add(position, turn(up, p), k);
        for (const p of this.parts.values()) {
            if (!p.solid) continue;
            const m = this.massOf(p.name), pts = p.solid.mesh({ chord: Math.hypot(...p.solid.bounds.size) / 200 }).positions, points = new Float32Array(pts.length);
            for (let i = 0; i < pts.length; i++) points[i] = (pts[i] - m.center[i % 3]) * k;
            bodies[p.name] = world.addHull({ points, position: at(place(poses[p.name], m.center)), rotation: qmul(up, poses[p.name].q), mass: p.fixed ? 0 : m.mass, friction, ...(collide ? {} : { layers: 2, mask: 1 }) });
        }
        const kinds = { hinge: 'hinge', slider: 'slider', ball: 'ball', lock: 'weld', link: 'distance' };
        for (const m of this.mates) {
            if (!m.a || !kinds[m.kind] || bodies[m.a.part] === undefined || bodies[m.b.part] === undefined) { if (m.kind !== 'drive') left.push(m.name); continue; }
            const A = poses[m.a.part], B = poses[m.b.part];
            joints[m.name] = world.addJoint({ kind: kinds[m.kind], a: bodies[m.a.part], b: bodies[m.b.part], anchor: at(m.kind === 'link' ? place(A, m.a.origin) : place(B, m.b.origin)), ...(m.kind === 'link' ? { anchorB: at(place(B, m.b.origin)) } : {}), ...(m.a.dir ? { axis: turn(up, turn(A.q, m.a.dir)) } : {}) });
        }
        return { bodies, joints, left };
    }
}

/** @param {string} [name] @returns {Machine} */
export const machine = (name) => new Machine(name);
