// lib/mechanism/dynamics.js — what a machine's drives have to give and what its mates
// carry: forces in N, moments in N mm, from masses in kg and places in mm. Nothing rubs.

import { add, conj, cross, dot, len, mul, place, solveSpd, sub, turn } from './pose.js';
import { equations, freedom, normal, rateOf, speedOf } from './solve.js';

const DEG = 180 / Math.PI;
const times = (M, v) => M.map((r) => dot(r, v));

/** The pull on a part as [force, moment about its origin], put into the columns. */
function pull(machine, state, b, part, f, at, m = null) {
    const c = machine.index[part];
    if (c < 0) return;
    const w = cross(sub(at, state.poses[part].p), f);
    for (let i = 0; i < 3; i++) { b[c + i] += f[i]; b[c + 3 + i] += w[i] + (m ? m[i] : 0); }
}

// How fast a place of a part goes.
function speedAt(machine, state, x, part, at) {
    const { v, w } = speedOf(machine, x, part);
    return add(v, cross(w, sub(at, state.poses[part].p)));
}

/**
 * Forces of one moment, `frame` with its speeds `x` and how they change, `rate`:
 *
 *   drives   by coordinate { effort: N mm or N, power: W }
 *   mates    by name { force, moment, at }: what the first part does to the second, at
 *            the place it is held; a tie of two coordinates has { effort } instead
 *   springs  by name { force, length }, the force positive when it pulls
 *   kinetic  energy in motion, in J
 *   shared   how many of the forces the mates could as well carry otherwise; where it is
 *            not 0 they are shared out evenly, as stiffness is not asked about
 */
export function wrenches(machine, { t, state, x, rate }) {
    const n = machine.columns, need = new Float64Array(n), { freedom: open, free, twice } = freedom(machine, state);
    if (open) throw new Error(`mechanism '${machine.name}': the forces are open while ${free.join(', ')} can move; hold or drive ${free.length > 1 ? 'them' : 'it'}`);
    let kinetic = 0;
    // What each part needs to move as it does, less what pulls at it already.
    for (const p of machine.parts.values()) {
        const c = machine.index[p.name], m = machine.massOf(p.name);
        if (c < 0 || !m.mass) continue;
        const { v, w } = speedOf(machine, x, p.name), { v: a, w: alpha } = speedOf(machine, rate, p.name), pose = state.poses[p.name], r = turn(pose.q, m.center);
        const inertia = (u) => turn(pose.q, times(m.inertia, turn(conj(pose.q), u)));
        const accel = add(add(a, cross(alpha, r)), cross(w, cross(w, r))), f = sub(mul(accel, m.mass * 1e-3), mul(machine.gravity, m.mass)), spin = inertia(w);
        pull(machine, state, need, p.name, f, place(pose, m.center), mul(add(inertia(alpha), cross(w, spin)), 1e-3));
        const vc = add(v, cross(w, r));
        kinetic += 0.5e-6 * (m.mass * dot(vc, vc) + dot(w, spin));
    }
    const springs = {};
    for (const s of machine.springs) {
        const A = place(state.poses[s.a.part], s.a.origin), B = place(state.poses[s.b.part], s.b.origin), gap = sub(B, A), length = len(gap);
        if (length < 1e-9) continue;
        const u = mul(gap, 1 / length), going = dot(sub(speedAt(machine, state, x, s.b.part, B), speedAt(machine, state, x, s.a.part, A)), u), force = s.rate * (length - s.free) + s.damping * going;
        pull(machine, state, need, s.a.part, mul(u, -force), A);
        pull(machine, state, need, s.b.part, mul(u, force), B);
        springs[s.name] = { force, length };
    }
    const say = {
        t,
        value: (name) => state.values[machine.known(name).name] * (machine.known(name).kind === 'turn' ? DEG : 1),
        rate: (name) => rateOf(machine, state, x, machine.known(name)) * (machine.known(name).kind === 'turn' ? DEG : 1),
    };
    for (const l of machine.loads) {
        const f = (typeof l.force === 'function' ? l.force(say) : l.force) || [0, 0, 0], m = (typeof l.torque === 'function' ? l.torque(say) : l.torque) || null;
        pull(machine, state, need, l.part, mul(f, -1), place(state.poses[l.part], l.at), m && mul(m, -1));
    }
    // The equations pull along their own changes: the least pulls that add up to the need.
    const R = equations(machine, state), { A, s } = normal(machine, R), b = Float64Array.from(need, (v, i) => v * s[i]);
    let size = 0;
    for (let i = 0; i < n; i++) size = Math.max(size, A[i * n + i]);
    for (let i = 0; i < n; i++) A[i * n + i] += size * 1e-13;
    const y = n ? solveSpd(A, b, n) : b;
    if (!y) throw new Error(`mechanism '${machine.name}': the forces have no answer here`);
    const out = { t, drives: {}, mates: {}, springs, kinetic, shared: twice };
    const pulls = R.J.map((j, i) => { let q = 0; for (let k = 0; k < n; k++) q += j[k] * s[k] * y[k]; return q * (R.angular[i] ? machine.reach ** 2 : 1); });
    for (let i = 0; i < pulls.length; i++) {
        const m = R.of[i], j = R.J[i];
        if (m.kind === 'drive') { out.drives[m.out.name] = { effort: pulls[i], power: pulls[i] * rateOf(machine, state, x, m.out) * 1e-3 }; continue; }
        if (m.kind === 'couple') { out.mates[m.name] = { effort: pulls[i] }; continue; }
        const e = out.mates[m.name] || (out.mates[m.name] = { force: [0, 0, 0], moment: [0, 0, 0], at: place(state.poses[m.b.part], m.b.origin) });
        // Read from the second part's columns, or as the opposite of the first's.
        const own = machine.index[m.b.part] >= 0, c = machine.index[own ? m.b.part : m.a.part], sign = own ? 1 : -1;
        if (c < 0) continue;
        for (let k = 0; k < 3; k++) { e.force[k] += sign * pulls[i] * j[c + k]; e.moment[k] += sign * pulls[i] * j[c + 3 + k]; }
        e.from = state.poses[own ? m.b.part : m.a.part].p;
    }
    for (const e of Object.values(out.mates)) if (e.from) { e.moment = sub(e.moment, cross(sub(e.at, e.from), e.force)); delete e.from; }
    return out;
}
