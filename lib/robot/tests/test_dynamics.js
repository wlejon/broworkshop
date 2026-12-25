// Forces in an arm against the textbooks' formulas.

import { check, done, near, test } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { ode } from '/lib/model/num/ode.js';
import { bodyOf, drives, energy, forward, gravityTorque, inverseDynamics, massMatrix } from '../dynamics.js';
import { moveJoints } from '../motion.js';
import { planar, puma560, sixAxis } from '../robots.js';

const P = Math.PI, g = 9.81;

test('the PUMA 560 held out against its weight, as published', () => {
    const t = gravityTorque(puma560(), [0, P / 4, P, 0, P / 4, 0]);
    [0, 31.6399, 6.0351, 0, 0.0283, 0].forEach((v, i) => near(t[i], v, 6e-5, `joint ${i + 1}`));
});
test('two rods with their masses at the ends: the formula of every textbook', () => {
    const [l1, l2, m1, m2] = [1, 0.7, 2, 1.5], arm = planar([l1, l2], { masses: [m1, m2], ends: true }), random = new Random(2);
    for (let k = 0; k < 20; k++) {
        const [a, b, u, v, p, r] = Array.from({ length: 6 }, () => 2 * random.normal()), c = Math.cos(b), s = Math.sin(b), t = inverseDynamics(arm, [a, b], [u, v], [p, r]);
        near(t[0], (m1 * l1 ** 2 + m2 * (l1 ** 2 + 2 * l1 * l2 * c + l2 ** 2)) * p + m2 * (l1 * l2 * c + l2 ** 2) * r - m2 * l1 * l2 * s * (2 * u * v + v * v) + (m1 + m2) * l1 * g * Math.cos(a) + m2 * g * l2 * Math.cos(a + b), 1e-9);
        near(t[1], m2 * (l1 * l2 * c + l2 ** 2) * p + m2 * l2 ** 2 * r + m2 * l1 * l2 * s * u * u + m2 * g * l2 * Math.cos(a + b), 1e-9);
    }
});
test('torque to acceleration and back', () => {
    const arm = sixAxis(), q = [0.2, 0.4, -0.3, 1, 0.8, 2], v = [1, -0.5, 0.7, 2, -1, 3], a = [2, 1, -3, 4, 5, -6], back = forward(arm, q, v, inverseDynamics(arm, q, v, a));
    a.forEach((x, i) => near(back[i], x, 1e-8));
    const M = massMatrix(arm, q);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) near(M[i][k], M[k][i], 1e-12);
});
test('a push at the tool comes back through the turned Jacobian', () => {
    const arm = sixAxis(), q = [0.2, 0.4, -0.3, 1, 0.8, 2], w = [3, -2, 5, 0.3, 0.1, -0.4], J = arm.jacobian(q), t = inverseDynamics(arm, q, null, null, { gravity: [0, 0, 0], push: { force: w.slice(0, 3), torque: w.slice(3) } });
    for (let i = 0; i < 6; i++) near(t[i], w.reduce((s, x, k) => s + x * J[k][i], 0), 1e-10);
});
test('swinging freely, no energy is lost', () => {
    const arm = planar([0.6, 0.5], { masses: [1, 0.8] }), s = ode(bodyOf(arm), [0, 3], [0.4, 0.9, 0, 0], { rtol: 1e-9, atol: 1e-9 }), at = (y) => { const e = energy(arm, Array.from(y).slice(0, 2), Array.from(y).slice(2)); return e.moving + e.height; };
    near(at(s.at(3)), at([0.4, 0.9, 0, 0]), 1e-5);
});
test('a load in the tool is as heavy as it is', () => {
    const arm = sixAxis(), q = [0, 0.6, 0.2, 0, 0.9, 0], a = gravityTorque(arm, q), b = gravityTorque(arm.holding({ mass: 2 }), q), J = arm.jacobian(q);
    for (let i = 0; i < 6; i++) near(b[i] - a[i], 2 * g * J[2][i], 1e-9);
});
test('one rod lifted: peak, speed and heat of its motor', () => {
    const motor = { ratio: 50, efficiency: 1, inertia: 0, rated: 0.2, peak: 1, constant: 0.1, resistance: 2, warms: 80, tau: 600 }, one = planar([0.5], { masses: [0.001], ends: true, speed: 1e3, acceleration: 1e3, jerk: 1e4, torque: 100 }).holding({ mass: 2 });
    one.joints[0].motor = motor;
    // Held level, all the while.
    const d = drives(one, { duration: 10, at: () => ({ q: [0], v: [0], a: [0] }) }), t = (2.001 * g * 0.5) / 50;
    near(d.joints[0].motor.rms, t, 1e-9); near(d.joints[0].motor.heat, (t / 0.1) ** 2 * 2, 1e-9); near(d.joints[0].motor.warmer, 80 * (t / 0.2) ** 2, 1e-9); near(d.joints[0].share, t / 0.2, 1e-9);
    check(/heat/.test(d.worst.limit) && d.ok, d.text);
});
test('a move of the six-axis arm is within its motors, and with ten times the load it is not', () => {
    const arm = sixAxis({ gripper: 0.1 }), m = moveJoints(arm, [0, 0, 0, 0, P / 2, 0], [1.2, 0.8, 0.3, 0, 1, 0]), a = drives(arm.holding({ mass: 3 }), m, { rest: 1 }), b = drives(arm.holding({ mass: 30 }), m);
    check(a.ok, a.text); check(!b.ok && /cannot/.test(b.text), b.text); check(a.figure().svg().length > 1000, 'the figure');
});
done('robot: forces');
