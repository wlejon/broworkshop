// lib/robot/dynamics.js — the forces in an arm: what its joints must give for a
// motion, how it moves under what they give, and what that asks of the motors.
//
//   inverseDynamics(arm, q, qd, qdd);               // torque of each joint (Nm; N where it slides)
//   massMatrix(arm, q);  gravityTorque(arm, q);
//   forward(arm, q, qd, torque);                    // the joints' accelerations
//   drives(arm.holding({ mass: 3 }), motion).text;  // torque, speed and heat of every motor
//
// Newton and Euler's equations, once out along the arm and once back, in the
// world's axes. `gravity` is the acceleration of falling, [0, 0, -9.81] unless said.

import { solveDense, zeros } from '/lib/model/num/dense.js';
import { panel, level, stack } from '/lib/signal/plots.js';
import { add, apply, cross, dot, fail, GRAVITY, only, placeOf, plural, say, sayTime, sub, times, turn, unturn } from './common.js';

const FALL = [0, 0, -GRAVITY];

/**
 * The torque of each joint that moves the arm with speeds `qd` and accelerations `qdd`. `friction: false` leaves the joints' own
 * out; `push` is { force, torque } that the tool gives to what it touches, in the world, at the tool's place.
 */
export function inverseDynamics(arm, q, qd = null, qdd = null, { gravity = FALL, friction = true, push = null, frames = arm.frames(q) } = {}) {
    const n = arm.n, X = arm.axes(q, frames), C = new Array(n), F = new Array(n), N = new Array(n), out = new Float64Array(n);
    // Falling is the same as a base that speeds upward.
    let w = [0, 0, 0], al = [0, 0, 0], a = times(gravity, -1), from = placeOf(arm.base);
    for (let i = 0; i < n; i++) {
        const j = arm.joints[i], z = X[i].along, v = qd ? qd[i] : 0, u = qdd ? qdd[i] : 0, r = sub(X[i].at, from);
        a = add(add(a, cross(al, r)), cross(w, cross(w, r)));
        if (j.type === 'revolute') { al = add(add(al, z, u), cross(w, z), v); w = add(w, z, v); } else a = add(add(a, z, u), cross(w, z), 2 * v);
        from = X[i].at;
        const { mass, com, inertia } = j.link, T = frames[i], c = sub(apply(T, com), from);
        C[i] = c;
        F[i] = times(add(add(a, cross(al, c)), cross(w, cross(w, c))), mass);
        const about = (x) => turn(T, turn(inertia, unturn(T, x)));
        N[i] = add(about(al), cross(w, about(w)));
    }
    let f = push ? times(push.force || [0, 0, 0], 1) : [0, 0, 0], m = push ? times(push.torque || [0, 0, 0], 1) : [0, 0, 0], at = placeOf(frames[n]);
    for (let i = n - 1; i >= 0; i--) {
        const j = arm.joints[i], o = X[i].at;
        m = add(add(add(m, cross(sub(at, o), f)), N[i]), cross(C[i], F[i]));
        f = add(f, F[i]); at = o;
        out[i] = dot(X[i].along, j.type === 'revolute' ? m : f);
        if (friction && qd) out[i] += j.viscous * qd[i] + j.coulomb * Math.sign(qd[i]);
    }
    return out;
}
/** What holds the arm still against its weight. */
export const gravityTorque = (arm, q, gravity = FALL) => inverseDynamics(arm, q, null, null, { gravity });
/** M of torque = M qdd + the rest: n by n, symmetric. */
export function massMatrix(arm, q) {
    const n = arm.n, M = zeros(n), frames = arm.frames(q), e = new Float64Array(n);
    for (let k = 0; k < n; k++) { e.fill(0); e[k] = 1; inverseDynamics(arm, q, null, e, { gravity: [0, 0, 0], frames }).forEach((v, i) => { M[i][k] = v; }); }
    for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) M[i][k] = M[k][i] = (M[i][k] + M[k][i]) / 2;
    return M;
}
/** The accelerations that `torque` gives. */
export function forward(arm, q, qd, torque, options = {}) {
    const rest = inverseDynamics(arm, q, qd, null, options);
    return solveDense(massMatrix(arm, q), Float64Array.from(rest, (v, i) => torque[i] - v), "the arm's mass matrix (a joint moves nothing that has a mass)");
}
/** { moving, height }: the energy of motion, and that of weight (0 with every mass at the world's zero). */
export function energy(arm, q, qd, gravity = FALL) {
    const M = massMatrix(arm, q), F = arm.frames(q);
    let moving = 0, height = 0;
    for (let i = 0; i < arm.n; i++) { for (let k = 0; k < arm.n; k++) moving += (qd[i] * M[i][k] * qd[k]) / 2; height -= arm.joints[i].link.mass * dot(gravity, apply(F[i], arm.joints[i].link.com)); }
    return { moving, height };
}
/** A right side for lib/model's `ode`: y is q and then qd; `torque(t, q, qd)` is the joints'. */
export function bodyOf(arm, torque = () => new Float64Array(arm.n), options = {}) {
    return (t, y, out) => {
        const n = arm.n, q = Array.from(y.subarray ? y.subarray(0, n) : y.slice(0, n)), qd = Array.from(y.subarray ? y.subarray(n) : y.slice(n)), a = forward(arm, q, qd, torque(t, q, qd), options), d = out || new Float64Array(2 * n);
        for (let i = 0; i < n; i++) { d[i] = qd[i]; d[n + i] = a[i]; }
        return d;
    };
}

/**
 * What a motion asks of every joint and its motor. A joint's `motor` is { ratio, efficiency, inertia (kg m2 of
 * the rotor), rated and peak torque (Nm), fastest (rad/s), and, for the current, constant (Nm/A) and resistance (ohm); for the heat, warms (kelvin that
 * its rated torque warms it by in the end) and tau (s) }. `rest` is a pause (s) after the motion, which then goes on over and over.
 * Gives { joints: [{ name, peak, rms, fastest, share, ... , motor }], worst, ok, text, figure() }: `share` is of what the joint can bear, `limit` which bound that is.
 */
export function drives(arm, motion, options = {}) {
    only('drives', options, ['rest', 'steps', 'push', 'ambient']);
    const { rest = 0, steps = Math.max(200, Math.ceil(motion.duration / 0.005)), push = null, ambient = 25 } = options, n = arm.n, T = motion.duration, h = T / steps, whole = T + rest;
    if (!(T > 0)) fail('input', 'drives: the motion takes no time');
    const t = Float64Array.from({ length: steps + 1 }, (_, k) => k * h), joint = arm.joints.map(() => new Float64Array(steps + 1)), shaft = arm.joints.map(() => new Float64Array(steps + 1)), fast = new Float64Array(n);
    let work = 0;
    for (let k = 0; k <= steps; k++) {
        const s = motion.at(t[k]), tau = inverseDynamics(arm, s.q, s.v, s.a, { push });
        for (let i = 0; i < n; i++) {
            const m = arm.joints[i].motor;
            joint[i][k] = tau[i]; fast[i] = Math.max(fast[i], Math.abs(s.v[i]));
            // Losses in the gear help to brake.
            if (m) shaft[i][k] = (tau[i] / m.ratio) * (tau[i] * s.v[i] >= 0 ? 1 / (m.efficiency || 1) : m.efficiency || 1) + (m.inertia || 0) * m.ratio * s.a[i];
            work += (k && k < steps ? h : h / 2) * Math.max(0, tau[i] * s.v[i]);
        }
    }
    // While it rests, the arm is held up where it stopped.
    const still = rest > 0 ? inverseDynamics(arm, motion.at(T).q, null, null, { push }) : null;
    const top = (v) => v.reduce((a, b) => Math.max(a, Math.abs(b)), 0), mean2 = (v, held) => { let s = 0; for (let k = 0; k <= steps; k++) s += (k && k < steps ? h : h / 2) * v[k] * v[k]; return Math.sqrt((s + rest * held * held) / whole); };
    const joints = arm.joints.map((j, i) => {
        const out = { name: j.name, unit: j.type === 'revolute' ? 'Nm' : 'N', peak: top(joint[i]), rms: mean2(joint[i], still ? still[i] : 0), speed: fast[i] }, bounds = [['its speed', fast[i] / j.speed], ['the joint\'s torque', out.peak / j.torque]], m = j.motor;
        if (m) {
            const held = still ? still[i] / m.ratio : 0, peak = top(shaft[i]), rms = mean2(shaft[i], held), M = { peak, rms, speed: fast[i] * m.ratio };
            if (m.constant) M.current = peak / m.constant;
            if (m.constant && m.resistance) M.heat = (rms / m.constant) ** 2 * m.resistance;
            if (m.warms && m.rated) { M.warmer = m.warms * (rms / m.rated) ** 2; M.after = M.warmer * (m.tau ? -Math.expm1(-whole / m.tau) : 1); }
            if (m.peak) bounds.push(["the motor's peak torque", peak / m.peak]);
            if (m.rated) bounds.push(["the motor's lasting torque (heat)", rms / m.rated]);
            if (m.fastest) bounds.push(["the motor's speed", M.speed / m.fastest]);
            out.motor = M;
        }
        const [limit, share] = bounds.reduce((a, b) => (b[1] > a[1] ? b : a));
        return { ...out, limit, share };
    });
    const worst = joints.reduce((a, b) => (b.share > a.share ? b : a)), over = joints.filter((j) => j.share > 1 + 1e-6), hot = joints.filter((j) => j.motor && j.motor.warmer !== undefined).reduce((a, b) => (!a || b.motor.warmer > a.motor.warmer ? b : a), null);
    return {
        joints, worst, ok: !over.length, work, t, torque: joint, shaft,
        text: `${over.length ? `${plural(over.length, 'joint')} cannot do it: ${over.map((j) => `${j.name} needs ${say(j.share * 100)} % of ${j.limit}`).join('; ')}.` : `Every joint can do it; the hardest pressed is ${worst.name}, at ${say(worst.share * 100)} % of ${worst.limit}.`}${hot ? ` Done over and over${rest ? ` with ${sayTime(rest)} of rest` : ''}, the hottest motor, of ${hot.name}, settles ${say(hot.motor.warmer)} K above the room (${Math.round(ambient + hot.motor.warmer)} °C in ${ambient} °C).` : ''} One time through takes ${say(work)} J from the joints.`,
        figure: (more = {}) => stack([
            panel(arm.joints.map((j, i) => ({ name: j.name, x: t, y: joint[i].map((v) => (Number.isFinite(j.torque) ? (100 * v) / j.torque : v)) })), { x: 'Time (s)', y: arm.joints.every((j) => Number.isFinite(j.torque)) ? 'Torque (% of what the joint bears)' : 'Torque (Nm, or % where a limit is known)', title: 'Torque of the joints', marks: [level(0)] }),
            panel(arm.joints.map((j, i) => ({ name: j.name, x: t, y: Float64Array.from(t, (s) => (100 * motion.at(s).v[i]) / j.speed) })), { x: 'Time (s)', y: 'Speed (% of the limit)', title: 'Speed of the joints' }),
        ], { height: 560, ...more }),
    };
}
