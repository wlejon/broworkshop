// Programmes for a robot's own controller: written, read back, and held against the motion.

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { down } from '../common.js';
import { inTurn, moveJoints, moveStraight, moveThrough } from '../motion.js';
import { programOf, readProgram } from '../program.js';
import { planar, sixAxis } from '../robots.js';

const arm = sixAxis({ gripper: 0.1 }), first = moveThrough(arm, [arm.home, [0.6, 0.3, 0.2, 0.1, 1.2, 0.2], [1, 0.5, 0.1, 0, 1.1, 0.4]], { corner: 0.2 }), above = moveJoints(arm, first.end, arm.ik(down([0.45, 0.2, 0.3]), { near: first.end }).solutions[0].q), low = moveStraight(arm, above.end, down([0.45, 0.2, 0.15]), { toolSpeed: 0.3 });
const p = programOf(arm, [{ motion: inTurn([first, above]), text: 'over' }, { motion: low, text: 'down' }, { grip: 'close', seconds: 0.35, width: 0.08, text: 'takes it' }, { motion: moveJoints(arm, low.end, arm.home), text: 'home' }], { name: 'a test' });

test('between its points it is the motion, within the limits', () => {
    eq(p.steps.map((s) => s.do), ['move', 'move', 'move', 'grip', 'move']); near(p.duration, first.duration + above.duration + low.duration + 0.35 + p.steps[4].points[p.steps[4].points.length - 1].t, 1e-6);
    let off = 0; for (let k = 0; k <= 2000; k++) { const t = (first.duration * k) / 2000, a = p.at(t).q, b = first.at(t).q; a.forEach((v, i) => { off = Math.max(off, Math.abs(v - b[i])); }); }
    check(off < 5e-4,`${off} rad off`); const c = p.check(); check(c.ok, c.text);
    // Its slopes are true: speed and acceleration belong to the place.
    const t = 0.41 * first.duration, h = 1e-5, a = p.at(t - h), b = p.at(t + h), m = p.at(t); for (let i = 0; i < 6; i++) { near((b.q[i] - a.q[i]) / (2 * h), m.v[i], 1e-5); near((b.v[i] - a.v[i]) / (2 * h), m.a[i], 1e-2); }
});
for (const [what, text] of [['URScript', p.urscript()], ['JSON', p.ros('json')], ['YAML', p.ros('yaml')]]) test(`${what}: read back it is the same`, () => {
    const r = readProgram(text), c = r.compare(p, { tol: 1e-6 }); check(c.ok, c.text); eq(r.robot, p.robot); eq(r.steps.map((s) => s.text), p.steps.map((s) => s.text)); eq(r.steps[3], p.steps[3]);
    r.joints.forEach((j, i) => { eq(j.name, p.joints[i].name); near(j.speed, p.joints[i].speed, 1e-7); near(j.low, p.joints[i].low, 1e-7); }); check(r.check().ok, r.check().text);
});
test('the URScript is whole: every def and while has its end, every number a point', () => {
    const s = p.urscript(), opened = (s.match(/^\s*(?:def|while)\b/gm) || []).length; eq((s.match(/^\s*end$/gm) || []).length, opened); check(/^def a_test\(\):/.test(s), s.slice(0, 40)); check(!/\de-?\d/.test(s), 'a number with an exponent'); check(/set_standard_digital_out\(0, True\)/.test(s), 'the hand');
    check(s.split('\n').filter((l) => /^ {2}(?:begin|through)\(\[/.test(l)).every((l) => l.match(/-?\d+(?:\.\d+)?/g).every((n) => n.includes('.'))), 'a whole number among the points');
});
test('for ROS 2: messages as they are defined, times that rise, rest at both ends', () => {
    const d = JSON.parse(p.ros('json')), { trajectory: t } = d.steps[0].goal; eq(d.steps[0].type, 'control_msgs/action/FollowJointTrajectory'); eq(t.joint_names, arm.joints.map((j) => j.name)); eq(Object.keys(t.points[0]), ['positions', 'velocities', 'accelerations', 'time_from_start']);
    let last = -1; for (const q of t.points) { const s = q.time_from_start.sec + q.time_from_start.nanosec * 1e-9; check(s > last && q.time_from_start.nanosec < 1e9, `${s} after ${last}`); last = s; } check(t.points[0].velocities.concat(t.points[t.points.length - 1].velocities).every((v) => v === 0), 'rest'); eq(d.steps[3].goal, { command: { position: 0.08, max_effort: 40 } }); check(!/\de-?\d/.test(p.ros('yaml')), 'a number with an exponent');
    // Another order of the joints, as a controller may have it, is read by the names.
    for (const s of d.steps) if (s.goal.trajectory) { s.goal.trajectory.joint_names.reverse(); for (const q of s.goal.trajectory.points) for (const k of ['positions', 'velocities', 'accelerations']) q[k].reverse(); } check(readProgram(JSON.stringify(d)).compare(p).ok, 'by the names');
});
test('a changed programme is told from the motion, and one too fast is found out', () => {
    const d = JSON.parse(p.ros('json')); d.steps[1].goal.trajectory.points[3].positions[2] += 0.01; const c = readProgram(JSON.stringify(d)).compare(p); check(!c.ok && c.joint === 'joint 3' && c.off > 0.003, c.text);
    const f = JSON.parse(p.ros('json')); for (const j of f.joints) { j.speed /= 3; j.acceleration /= 3; } const s = readProgram(JSON.stringify(f)).check(); check(!s.ok && /breaks a limit/.test(s.text), s.text);
});
test('what it cannot write or read, it says', () => {
    const two = planar([0.5, 0.4]), q = programOf(two, [{ motion: moveJoints(two, [0, 0], [0.5, 0.5]) }]); throws(() => q.urscript(), /six turning joints/); check(readProgram(q.ros('yaml')).compare(q).ok, 'two joints for ROS');
    throws(() => readProgram('def other():\n  movej([0,0,0,0,0,0])\nend\n'), /not written by/); throws(() => readProgram('a: [1,\n'), /not of the form/); throws(() => readProgram('{"joints": 3}'), /joints and steps/);
    throws(() => programOf(arm, [{ motion: low }, { motion: first }]), /does not begin where/); throws(() => programOf(arm, [{ grip: 'close' }]), /one motion at least/);
});
done('robot: programmes');
