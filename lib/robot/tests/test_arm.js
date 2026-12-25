// Arms: where the tool is, every way of getting there, and where it is stuck.
//   bash scripts/validate.sh --tests lib/robot

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { Arm, fromDH } from '../arm.js';
import { down } from '../common.js';
import { reach, turns } from '../reach.js';
import { planar, puma560, sixAxis } from '../robots.js';
import { fromURDF, toURDF } from '../urdf.js';

const P = Math.PI, place = (T) => [T[9], T[10], T[11]], apart = (A, B) => Math.max(...A.map((v, i) => Math.abs(v - B[i])));

test('the PUMA 560 stands where its makers say', () => {
    const T = puma560().fk([0, 0, 0, 0, 0, 0]);
    near(T[9], 0.4521, 1e-9); near(T[10], -0.15005, 1e-9); near(T[11], 0.4318, 1e-9);
});
test('two rods in a plane: l1 cos a + l2 cos (a + b)', () => {
    const T = planar([1, 0.8]).fk([0.3, 0.5]);
    near(T[9], Math.cos(0.3) + 0.8 * Math.cos(0.8), 1e-12); near(T[11], Math.sin(0.3) + 0.8 * Math.sin(0.8), 1e-12);
    // The tool's z points along the last rod.
    near(T[2], Math.cos(0.8), 1e-12); near(T[8], Math.sin(0.8), 1e-12);
});
test('the Jacobian is the slope of where the tool is', () => {
    const arm = sixAxis({ gripper: 0.1 }), q = [0.3, -0.4, 0.5, 0.9, 1.1, -0.2], J = arm.jacobian(q), h = 1e-6;
    for (let i = 0; i < 6; i++) {
        const a = arm.fk(q.map((v, k) => v + (k === i ? h : 0))), b = arm.fk(q.map((v, k) => v - (k === i ? h : 0)));
        for (let k = 0; k < 3; k++) near(J[k][i], (a[9 + k] - b[9 + k]) / (2 * h), 1e-8);
        // The turning: dR R' has the axis in it.
        const D = a.slice(0, 9).map((v, k) => (v - b[k]) / (2 * h)), R = arm.fk(q), w = (r, c) => D[3 * r] * R[3 * c] + D[3 * r + 1] * R[3 * c + 1] + D[3 * r + 2] * R[3 * c + 2];
        near(J[3][i], w(2, 1), 1e-8); near(J[4][i], w(0, 2), 1e-8); near(J[5][i], w(1, 0), 1e-8);
    }
});
for (const [name, make] of [['the six-axis arm', () => sixAxis({ gripper: 0.12 })], ['the PUMA 560', puma560]]) test(`closed form: ${name} gets back every pose it was put in`, () => {
    const arm = make(), random = new Random(7);
    let most = 0;
    for (let k = 0; k < 200; k++) {
        const q = arm.random(random), T = arm.fk(q), r = arm.ik(T, { near: q });
        eq(r.method, 'closed form');
        check(r.solutions.length > 0, `none at ${q}`);
        for (const s of [...r.solutions, ...r.outside]) check(apart(arm.fk(s.q), T) < 1e-8, `off by ${apart(arm.fk(s.q), T)}`);
        check(r.solutions[0].q.every((v, i) => Math.abs(v - q[i]) < 1e-5), `stand ${k}: its own joints are not among them`);
        const all = r.solutions.length + r.outside.length;
        check(all % 2 === 0 && all <= 8, `${all} ways`);
        most = Math.max(most, all);
    }
    eq(most, 8, 'ways at most');
});
test('closed form where the first two axes are parallel, and where the shoulder is askew', () => {
    const slope = 0.5, tail = [{ d: 0.4, alpha: 90 }, { alpha: -90 }, { d: 0.05 }], all = { low: -180, high: 180 }, random = new Random(3);
    for (const front of [[{ a: 0.3 }, { a: 0.3, alpha: 90 }, { a: 0.1, alpha: -90 }], [{ d: 0.2, a: 0.1, alpha: -70 }, { a: 0.4, d: 0.05, alpha: 20 }, { a: 0.05, alpha: -90 }]]) {
        const arm = fromDH([...front, ...tail].map((r) => ({ ...all, ...r })), { degrees: true });
        for (let k = 0; k < 60; k++) { const q = arm.random(random).map((v) => v * (1 - slope / 10)), r = arm.ik(arm.fk(q), { near: q }); check(r.solutions.length && r.solutions[0].q.every((v, i) => Math.abs(v - q[i]) < 1e-5), `stand ${k} of ${front.length}`); }
    }
});
test('out of reach, or past a limit, is said', () => {
    const arm = sixAxis(), r = arm.ik(down([1.5, 0, 0.2]));
    eq(r.solutions.length, 0); check(/out of reach/.test(r.text), r.text); check(r.short > 0.4 && r.short < 0.8, `short by ${r.short}`);
    const narrow = sixAxis(); narrow.joints[0].high = 0.5; narrow.joints[0].low = -0.5;
    const b = narrow.ik(down([0, 0.5, 0.2]));
    eq(b.solutions.length, 0); check(b.outside.length > 0 && /past its limit/.test(b.text), b.text); eq(b.outside[0].over, 'joint 1');
});
test('damped steps find what the closed form finds', () => {
    const arm = sixAxis(), T = down([0.45, 0.1, 0.25], 0.3), a = arm.ik(T), b = arm.ik(T, { method: 'steps' });
    check(b.solutions.length > 0 && b.method === 'damped steps', b.text);
    for (const s of b.solutions) check(a.solutions.some((t) => t.q.every((v, i) => Math.abs(Math.sin((v - s.q[i]) / 2)) < 1e-4)), `not one of the ${a.solutions.length}: ${s.q}`);
});
test('an arm of seven joints, and a task that leaves the spin free', () => {
    const seven = new Arm({ name: 'seven', joints: [[0, 0, 0.3], [0, 0, 0], [0, 0, 0.4], [0, 0, 0], [0, 0, 0.4], [0, 0, 0], [0, 0, 0.1]].map((before, i) => ({ before, axis: i % 2 ? [0, 1, 0] : [0, 0, 1], low: -2.5, high: 2.5 })) });
    const r = seven.ik(down([0.4, 0.2, 0.4]));
    check(r.solutions.length > 3, r.text); for (const s of r.solutions) check(s.error < 1e-6, `${s.error}`);
    const five = sixAxis(), s = five.ik(down([0.5, 0, 0.3]), { only: 'spin' });
    check(s.solutions.length > 0, s.text); const T = five.fk(s.solutions[0].q); near(T[8], -1, 1e-9); near(T[9], 0.5, 1e-6);
});
test('stuck: a straight wrist, a stretched elbow, the wrist over the first axis', () => {
    const arm = sixAxis();
    eq(arm.singular([0.2, 0.3, 0.1, 0, 0, 0]).kind, 'wrist');
    check(!arm.singular([0.2, 0.3, 0.1, 0.4, 1, 0]).near, 'a free stand');
    // The forearm goes off by its small offset, so the elbow is straight a little before a right angle.
    eq(arm.singular([0, 0.5, -P / 2 + Math.atan2(0.035, 0.4), 0, 1, 0]).kind, 'elbow');
    // Upper arm leant back, forearm forward until the wrist is over the foot.
    const lean = -1.2, forth = Math.atan2(0.035, 0.4) - Math.acos((-0.05 - 0.42 * Math.sin(lean)) / Math.hypot(0.4, 0.035));
    eq(arm.singular([0, lean, forth - lean, 0, 1, 0]).kind, 'shoulder');
});
test('a URDF read and written again is the same arm', () => {
    const arm = sixAxis({ gripper: 0.1 }), back = fromURDF(toURDF(arm)), random = new Random(5);
    eq(back.n, 6);
    for (let k = 0; k < 20; k++) { const q = arm.random(random); check(apart(arm.fk(q), back.fk(q)) < 1e-7, 'the tool is elsewhere'); }
    arm.joints.forEach((j, i) => { near(back.joints[i].link.mass, j.link.mass, 1e-9); near(back.joints[i].link.com[2], j.link.com[2], 1e-7); near(back.joints[i].low, j.low, 1e-9); eq(back.joints[i].link.shapes.length, j.link.shapes.length); });
});
test('fixed joints and side branches melt into what they are fixed to', () => {
    const arm = fromURDF(`<robot name="r"><link name="a"/><link name="b"><inertial><mass value="1"/><inertia ixx="0" iyy="0" izz="0"/></inertial></link><link name="c"><inertial><mass value="3"/><inertia ixx="0" iyy="0" izz="0"/></inertial></link><link name="d"/>
        <joint name="j" type="revolute"><parent link="a"/><child link="b"/><origin xyz="0 0 1"/><axis xyz="0 0 1"/><limit lower="-1" upper="1" velocity="2" effort="5"/></joint>
        <joint name="f" type="fixed"><parent link="b"/><child link="c"/><origin xyz="0 0 0.4"/></joint><joint name="g" type="fixed"><parent link="c"/><child link="d"/><origin xyz="0 0 0.1"/></joint></robot>`, { tip: 'd' });
    eq(arm.n, 1); near(arm.joints[0].link.mass, 4); near(arm.joints[0].link.com[2], 0.3, 1e-12); near(arm.joints[0].link.inertia[0], 1 * 0.09 + 3 * 0.01, 1e-12); near(place(arm.fk([0]))[2], 1.5, 1e-12);
    throws(() => fromURDF('<robot><link name="a"/><joint name="j" type="ball"><parent link="a"/><child link="b"/></joint></robot>'), /child is link "b"/);
});
test('reach: the farthest is near the links laid end to end, and turns are fewer at the edge', () => {
    const arm = sixAxis(), r = reach(arm, { count: 3000 });
    check(r.most > 0.8 && r.most <= 0.05 + 0.42 + Math.hypot(0.4, 0.035) + 0.08 + 1e-9, `${r.most}`);
    check(r.holds(r.best.r, r.best.z) && !r.holds(1.2, 0.4), 'the grid'); check(r.figure().svg().length > 1000, 'the figure');
    check(turns(arm, [0.45, 0, 0.4], { count: 20, spins: 2 }).share > turns(arm, [0.88, 0, 0.4], { count: 20, spins: 2 }).share, 'the edge is as free as the middle');
});
done('robot: arms');
