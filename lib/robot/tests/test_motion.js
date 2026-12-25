// Motions within limits, the quickest along a path, and ways round things.

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { boxAt, distance, meshOf, rodAt, Room } from '../collide.js';
import { compose, down, pose, rpy } from '../common.js';
import { inverseDynamics } from '../dynamics.js';
import { inTurn, moveJoints, moveStraight, moveThrough } from '../motion.js';
import { Path } from '../path.js';
import { plan, takeTurns, together } from '../plan.js';
import { planar, sixAxis } from '../robots.js';
import { topp } from '../topp.js';

const one = (more) => planar([1], { low: -10, high: 10, ...more }), top = (m, k) => { const v = []; for (let i = 0; i <= 2000; i++) m.at((m.duration * i) / 2000)[k].forEach((x, j) => { v[j] = Math.max(v[j] || 0, Math.abs(x)); }); return v; };

test('topp: one joint, up to speed and back, D/v + v/a, and too short for its speed, 2 sqrt(D/a)', () => {
    near(topp(Path.through([[0], [2]]), { speed: [1], acceleration: [2] }).duration, 2.5, 0.01);
    near(topp(Path.through([[0], [0.2]]), { speed: [1], acceleration: [2] }).duration, 2 * Math.sqrt(0.1), 0.005);
});
test('topp: round a circle the pull to its middle sets the speed', () => {
    // Joints on a circle of radius 1: at speed w each needs w^2 at its worst, so the corner speeds are sqrt(a).
    const ring = Array.from({ length: 81 }, (_, k) => [Math.cos((k * Math.PI) / 20), Math.sin((k * Math.PI) / 20)]), r = topp(Path.through(ring), { speed: [100, 100], acceleration: [4, 4], steps: 800 });
    const middle = Array.from(r.rate).slice(200, 600), least = Math.min(...middle);
    check(least > 1.9 && least < 2.15, `least speed ${least}`); check(/acceleration/.test(r.held[0].why), JSON.stringify(r.held));
});
test('seven phases: D/v + v/a + a/j', () => {
    const m = moveJoints(one({ speed: 1, acceleration: 2, jerk: 10 }), [0], [2]);
    near(m.duration, 2.7, 0.02); near(m.at(m.duration).q[0], 2, 1e-9); near(m.at(0).v[0], 0, 1e-9);
    check(top(m, 'v')[0] <= 1.001 && top(m, 'a')[0] <= 2.002 && top(m, 'j')[0] <= 10.02, `${top(m, 'v')} ${top(m, 'a')} ${top(m, 'j')}`);
});
test('through points: every one met, every limit kept, and its slopes are true', () => {
    const arm = sixAxis(), random = new Random(4), points = [arm.home, ...Array.from({ length: 4 }, () => arm.random(random).map((v, i) => 0.4 * v + (i === 4 ? 0.8 : 0)))], m = moveThrough(arm, points);
    for (const [k, key] of [['v', 'speed'], ['a', 'acceleration'], ['j', 'jerk']]) top(m, k).forEach((v, i) => check(v <= arm.joints[i][key] * 1.01, `${key} of joint ${i + 1}: ${v} of ${arm.joints[i][key]}`));
    const rows = m.sample(m.duration / 4000);
    for (const p of points) check(rows.some((r) => r.q.every((v, i) => Math.abs(v - p[i]) < 0.01)), 'a point is missed');
    const t = m.duration * 0.37, h = 1e-5, a = m.at(t - h), b = m.at(t + h), c = m.at(t);
    for (let i = 0; i < 6; i++) { near((b.q[i] - a.q[i]) / (2 * h), c.v[i], 1e-5); near((b.v[i] - a.v[i]) / (2 * h), c.a[i], 1e-2); }
    // One limit at least is used up nearly.
    const used = Math.max(...['v', 'a', 'j'].flatMap((k, n) => top(m, k).map((v, i) => v / arm.joints[i][['speed', 'acceleration', 'jerk'][n]])));
    check(used > 0.97, `only ${used} of any limit`);
});
test('with limits of torque it is slower, and keeps them', () => {
    const arm = sixAxis().holding({ mass: 3 }), a = [0, 0, 0, 0, 1.5, 0], b = [1.5, 1, 0.2, 0, 1, 0], limits = [35, 130, 75, 26, 26, 14], free = moveJoints(arm, a, b), held = moveJoints(arm, a, b, { torque: limits });
    check(held.duration > free.duration, `${held.duration} against ${free.duration}`);
    for (let i = 0; i <= 300; i++) { const s = held.at((held.duration * i) / 300); inverseDynamics(arm, s.q, s.v, s.a).forEach((v, k) => check(Math.abs(v) <= limits[k] * 1.01, `joint ${k + 1}: ${v}`)); }
    throws(() => moveJoints(arm, a, b, { torque: [60, 40, 75, 26, 26, 14] }), /cannot hold the arm up/);
});
test('the tool in a straight line, at a speed that was asked for', () => {
    const arm = sixAxis(), from = arm.ik(down([0.45, -0.2, 0.3])).solutions[0].q, m = moveStraight(arm, from, down([0.45, 0.2, 0.3]), { toolSpeed: 0.25 });
    let last = null, fast = 0;
    for (const r of m.sample(0.005)) { const T = arm.fk(r.q); near(T[9], 0.45, 2e-4); near(T[11], 0.3, 2e-4); near(T[8], -1, 1e-6); if (last && r.t < m.duration) fast = Math.max(fast, Math.abs(T[10] - last) / 0.005); last = T[10]; }
    near(last, 0.2, 1e-6); near(fast, 0.25, 0.005);
    throws(() => moveStraight(arm, from, down([1.2, 0, 0.3])), /cannot go straight/);
});
test('distances of rods, boxes and meshes', () => {
    near(distance(rodAt([0, 0, 0], [1, 0, 0], 0.1), rodAt([0.5, -1, 0.5], [0.5, 1, 0.5], 0.2)), 0.2, 1e-12);
    near(distance(rodAt([0, 0, 0], [1, 0, 0], 0.1), rodAt([2, 1, 0], [3, 5, 0], 0.1)), Math.SQRT2 - 0.2, 1e-12);
    const box = boxAt([0, 0, 0], [2, 2, 2]);
    near(distance(rodAt([2, 2, 0], [2, 2, 5], 0.25), box), Math.SQRT2 - 0.25, 1e-6); near(distance(rodAt([3, 0, 2], [0, 3, 2], 0.1), box), Math.sqrt(1.5) - 0.1, 1e-6);
    near(distance(rodAt([-3, 0, 0], [3, 0, 0], 0.1), box), -1.1, 1e-6);
    near(distance(boxAt([3, 0, 0], [1, 1, 1], Math.PI / 4), box), 2 - Math.SQRT1_2, 1e-9);
    // The same box as a mesh gives the same distances from outside.
    const P = [], I = []; for (let i = 0; i < 8; i++) P.push(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1);
    for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) I.push(a, b, c, a, c, d);
    const T = pose([0.3, -0.2, 0.1], rpy(0.4, 0.9, -0.3)), mesh = meshOf({ positions: P, indices: I }, T), same = { kind: 'box', half: [1, 1, 1], pose: T }, random = new Random(9);
    for (let k = 0; k < 60; k++) { const a = Array.from({ length: 3 }, () => 3 * random.normal()), b = a.map((v) => v + random.normal()), rod = rodAt(a, b, 0.1), d = distance(rod, same); if (d > 0) near(distance(rod, mesh), d, 1e-5, `rod ${k}`); }
    const small = { kind: 'box', half: [0.2, 0.3, 0.1], pose: compose(T, pose([2, 0.1, 0.2])) }; near(distance(small, mesh), 0.8, 1e-9);
});
test('a way that is followed misses no thin thing', () => {
    const arm = planar([0.5, 0.4], { flat: true, low: -3, high: 3 }), room = new Room(arm, [rodAt([0.7, 0.1, -1], [0.7, 0.1, 1], 0.001, 'wire')]);
    const r = room.between([-0.5, 0], [0.7, 0]);
    check(!r.ok && r.hit.includes('wire'), JSON.stringify(r)); check(room.between([-0.5, 0], [-0.1, 0]).ok, 'before the wire it is free');
});
const post = [boxAt([0.45, 0, 0.35], [0.12, 0.12, 0.7], 0, 'post'), boxAt([0, 0, -0.03], [2, 2, 0.05], 0, 'table')];
test('round a post, and the whole way is clear of it', () => {
    const arm = sixAxis({ gripper: 0.1 }), room = new Room(arm, post), a = arm.ik(down([0.4, -0.35, 0.25])).solutions.find((s) => room.free(s.q)).q, r = plan(room, a, down([0.4, 0.35, 0.25]));
    check(r.ok, r.text); check(r.tried > 0, 'the straight way goes through the post'); check(r.least.left > 0.0035, `${r.least.left}`);
    for (let k = 0; k <= 500; k++) check(room.clearance(r.motion.at((r.motion.duration * k) / 500).q).left > 0.003, `at ${k / 5} %`);
    const T = arm.fk(r.motion.end); near(T[9], 0.4, 1e-6); near(T[10], 0.35, 1e-6);
});
test('why there is no way: a blocked goal, a goal out of reach', () => {
    const arm = sixAxis(), room = new Room(arm, post);
    const r = plan(room, arm.home, down([0.45, 0, 0.5])); eq(r.why, 'goal'); check(/post/.test(r.text), r.text);
    eq(plan(room, arm.home, down([2, 0, 0.5])).why, 'reach');
});
test('two arms over one table: one waits, and they do not touch', () => {
    const left = sixAxis({ name: 'left' }), right = sixAxis({ name: 'right', base: pose([0.9, 0, 0], rpy(0, 0, Math.PI)) }), room = new Room([left, right]), arc = (arm) => { const q = arm.ik(down([0.45, -0.3, 0.3])).solutions[0].q, e = arm.ik(down([0.45, 0.3, 0.3]), { near: q }).solutions[0].q; return moveThrough(arm, [arm.home.map((v, i) => (i === 1 ? -0.9 : v)), q, e, arm.home.map((v, i) => (i === 1 ? -0.9 : v))], { corner: 0.2 }); };
    const a = arc(left), b = arc(right);
    check(!room.along(together(a, b)).ok, 'at once they should touch');
    const r = takeTurns(room, a, b); check(r.ok && r.wait !== 0, r.text); check(room.along(r.motion).ok, 'it was said to be clear'); check(/waits/.test(r.text), r.text);
});
test('one after another', () => {
    const arm = sixAxis(), p = [arm.home, arm.home.map((v, i) => v + (i === 0 ? 1 : 0)), arm.home], m = inTurn([moveJoints(arm, p[0], p[1]), moveJoints(arm, p[1], p[2])], 0.5);
    near(m.at(m.starts[1] - 0.2).q[0], 1, 1e-9); near(m.at(m.starts[1] - 0.2).v[0], 0); near(m.end[0], 0, 1e-9);
    throws(() => inTurn([moveJoints(arm, p[0], p[1]), moveJoints(arm, p[0], p[1])]), /does not begin where/);
});
done('robot: motions');
