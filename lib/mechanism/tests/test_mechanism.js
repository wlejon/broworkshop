// Mates, motion and forces, against machines whose answers are known on paper.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { machine } from '/lib/mechanism/index.js';

const { cad } = bro, RAD = Math.PI / 180;
const bar = (l, name = 'bar') => cad.extrude(cad.slot(l, 5).move(l / 2, 0), 4, { name });

// A crank of r and a rod of l that push a slider along x; everything turns about z.
function crank(r = 30, l = 100, o = {}) {
    const m = machine('crank');
    m.gravity = o.gravity || [0, 0, 0];
    m.part('base', cad.box(20, 20, 2, { at: [0, 0, -10] }))
        .part('crank', bar(r), { density: o.density || 1 })
        .part('rod', bar(l), { at: [r, 0, 5], density: o.density || 1 })
        .part('ram', cad.box(20, 20, 4), { at: [r + l, 0, 10], density: o.ram || 7850 });
    m.hinge(['base', 'z'], ['crank', 'z'], { name: 'main' })
        .hinge(['crank', { origin: [r, 0, 0], axis: 'z' }], ['rod', 'z'], { name: 'pin' })
        .hinge(['rod', { origin: [l, 0, 0], axis: 'z' }], ['ram', 'z'], { name: 'wrist' })
        .slider(['base', 'x'], ['ram', 'x'], { name: 'guide' })
        .turning('angle', 'crank', 'z').travel('stroke', 'ram', 'x');
    return m;
}

test('parts go where their mates hold', () => {
    const plate = cad.box(60, 40, 10, { name: 'plate' }).hole({ on: 'plate:top', at: [[15, 0]], diameter: 8, name: 'bore' });
    const m = machine('pin').part('plate', plate).part('pin', cad.cylinder(4, 30, { name: 'pin' }), { at: [100, 50, 70], rotate: ['x', 75] });
    m.concentric(['plate', { tag: 'bore' }], ['pin', 'pin:side']).coincident(['plate', 'plate:bottom'], ['pin', 'pin:top'], { flip: true });
    const s = m.solid('pin');
    near(s.center[0], 15, 1e-6);
    near(s.center[1], 0, 1e-6);
    near(Math.min(Math.abs(s.bounds.min[2]), Math.abs(s.bounds.max[2])), 0, 1e-6, 'its end is in the plate\'s lower face');
    eq(m.freedom.freedom, 1, 'it can still turn');
    eq(m.freedom.free, ['pin']);
});

test('faces that touch look at each other', () => {
    const m = machine('stack').part('a', cad.box(40, 40, 10, { name: 'a' })).part('b', cad.box(20, 20, 6, { name: 'b' }), { at: [3, 4, 30], rotate: ['y', 170] });
    m.coincident(['a', 'a:top'], ['b', 'b:top']);
    const b = m.solid('b').bounds;
    near(b.min[2], 10, 1e-6);
    near(b.max[2], 16, 1e-6);
    eq(m.freedom.freedom, 3);
});

test('mates that cannot hold are named', () => {
    const m = machine('wrong').part('a', cad.box(40, 40, 10, { name: 'a' })).part('b', cad.box(20, 20, 6, { name: 'b' }), { at: [0, 0, 10] });
    m.coincident(['a', 'a:top'], ['b', 'b:bottom'], { name: 'sits' }).distance(['a', 'a:top'], ['b', 'b:bottom'], 5, { name: 'floats' });
    throws(() => m.assemble(), /does not go together.*(sits|floats)/);
});

test('a crank and its slider', () => {
    const r = 30, l = 100, m = crank(r, l);
    eq(m.mobility, 1);
    throws(() => m.motion(), /nothing drives it/);
    m.drive('angle', 360);
    const run = m.motion({ to: 1, steps: 36 }), stroke = run.curve('stroke'), w = 2 * Math.PI;
    eq(run.stuck, null);
    stroke.forEach((s, i) => {
        const a = i * 10 * RAD, q = Math.sqrt(l * l - (r * Math.sin(a)) ** 2);
        near(s.value, r * Math.cos(a) + q - r - l, 1e-6, `where, at ${i * 10}`);
        near(s.speed, w * (-r * Math.sin(a) - r * r * Math.sin(a) * Math.cos(a) / q), 1e-3, `how fast, at ${i * 10}`);
        const acc = w * w * (-r * Math.cos(a) - r * r * Math.cos(2 * a) / q - r ** 4 * (Math.sin(a) * Math.cos(a)) ** 2 / q ** 3);
        near(s.acceleration, acc, 0.5, `how that changes, at ${i * 10}`);
    });
    near(run.curve('angle')[36].value, 360, 1e-6, 'a turn is counted on past half');
});

test('the torque that a slider needs', () => {
    // Only the ram has mass that matters: the power in is what its kinetic energy grows by.
    const r = 30, l = 100, m = crank(r, l, { density: 1e-6 });
    m.drive('angle', 360);
    const run = m.motion({ steps: 24 }), kg = m.massOf('ram').mass, w = 2 * Math.PI, s = run.curve('stroke'), f = run.effort('angle');
    near(kg, 20 * 20 * 4 * 7850e-9, 1e-9);
    f.effort.forEach((t, i) => near(t, kg * s[i].acceleration * s[i].speed / w * 1e-3, 1e-3, `at ${i * 15}`));
    near(f.mean, 0, 1e-3, 'what is lent is given back');
    // A push on the ram alone, at rest: by the same lever.
    const p = crank(r, l, { density: 1e-6 }).load('ram', { force: [-1000, 0, 0] }).drive('angle', (t) => 90 * t);
    const held = p.motion({ steps: 9 }).forces()[9].drives.angle.effort;
    near(held, -1000 * r, 0.5, 'square to the slide the lever is the crank, and the push drives it on');
});

test('weights and what the mates carry', () => {
    const m = machine('arm').part('wall', cad.box(10, 10, 10)).part('arm', cad.box(200, 10, 10, { at: [100, 0, 0], name: 'arm' }), { density: 7850 });
    m.hinge(['wall', 'y'], ['arm', 'y'], { name: 'joint' }).turning('lift', 'arm', 'y', { reverse: true }).drive('lift', 0);
    const f = m.statics(), n = 200 * 10 * 10 * 7850e-9 * 9.81;
    near(f.drives.lift.effort, n * 100, n * 0.01, 'half its length times its weight');
    near(f.mates.joint.force[2], n, 1e-6, 'the joint holds it up');
    // A spring at the end that carries all of it.
    m.spring(['wall', [200, 0, 105]], ['arm', [200, 0, 5]], { rate: n / 2 / 20, free: 80 });
    near(m.statics().drives.lift.effort, 0, n * 0.01);
});

test('gears, a belt, a screw and a rack', () => {
    const wheel = (r) => cad.cylinder(r, 5), m = machine('train');
    m.gravity = [0, 0, 0];
    m.part('base', cad.box(200, 80, 2, { at: [0, 0, -5] })).part('a', wheel(10)).part('b', wheel(30), { at: [40, 0, 0] }).part('c', wheel(15), { at: [120, 0, 0] }).part('nut', cad.box(9, 9, 5), { at: [120, 0, 20] }).part('rack', cad.box(100, 5, 5), { at: [0, -12.5, 0] });
    for (const [p, x] of [['a', 0], ['b', 40], ['c', 120]]) m.hinge(['base', { origin: [x, 0, 0], axis: 'z' }], [p, 'z']).turning(p, p, 'z');
    m.slider(['base', { origin: [120, 0, 0], axis: 'z' }], ['nut', 'z']).travel('nut', 'nut', 'z').slider(['base', 'x'], ['rack', 'x']).travel('rack', 'rack', 'x');
    m.gear('a', 'b', [20, 60]).belt('b', 'c', [60, 30]).screw('c', 'nut', 2).rack('a', 'rack', 10);
    eq(m.mobility, 1);
    m.drive('a', 720);
    const run = m.motion({ to: 2, steps: 20 }), end = (n) => run.curve(n)[20].value;
    near(end('b'), -480, 1e-6);
    near(end('c'), -960, 1e-6);
    near(end('nut'), -960 / 360 * 2, 1e-7);
    near(end('rack'), 1440 * RAD * 10, 1e-6);
    // A load on the last wheel, seen through both ratios.
    m.load('c', { torque: [0, 0, 100] });
    near(run.machine.motion({ to: 0.1, steps: 2 }).effort('a').mean, 100 * 2 / 3, 1e-3);
});

test('a linkage that cannot go on says when', () => {
    // A crank longer than its rocker lets it be: it stops where the rod and rocker are in line.
    const m = machine('rocker').part('base', cad.box(5, 5, 1, { at: [0, 0, -5] })).part('crank', bar(60)).part('rod', bar(50), { at: [60, 0, 5], rotate: ['z', 45] }).part('rocker', bar(50), { at: [100, 0, 10], rotate: ['z', 100] });
    m.hinge(['base', 'z'], ['crank', 'z']).hinge(['base', { origin: [100, 0, 0], axis: 'z' }], ['rocker', 'z']).hinge(['crank', { origin: [60, 0, 0], axis: 'z' }], ['rod', 'z']).onAxis(['rod', { origin: [50, 0, 0], axis: 'z' }], ['rocker', [50, 0, 0]]);
    m.turning('a', 'crank', 'z');
    m.assemble();
    const start = 2 * Math.atan2(m.state.poses.crank.q[2], m.state.poses.crank.q[3]) / RAD;
    m.drive('a', 90);
    const run = m.motion({ to: 2, steps: 60 }), limit = Math.acos((60 * 60 + 100 * 100 - 100 * 100) / (2 * 60 * 100)) / RAD;
    check(run.stuck !== null, 'it stops');
    near(start + run.stuck * 90, limit, 0.5, 'where the rod and the rocker are in line');
});

test('what runs into what, and when', () => {
    const m = machine('door').part('frame', cad.box(10, 10, 20, { at: [60, 60, 0] }).add(cad.box(200, 200, 2, { at: [0, 0, -4] }))).part('door', cad.box(100, 4, 10, { at: [50, 0, 0] }));
    m.hinge(['frame', 'z'], ['door', 'z']).turning('open', 'door', 'z').drive('open', 90);
    const run = m.motion({ steps: 30 }), hits = run.clashes();
    eq(hits.length, 1);
    // The post's corner [65, 55] is met by the door's face, 2 before its middle line.
    const meets = (Math.atan2(55, 65) - Math.asin(2 / Math.hypot(55, 65))) / RAD / 90;
    near(hits[0].from, meets, 2e-3);
    near(hits[0].worst.t, 0.5, 0.05);
    near(hits[0].worst.at[0], 60, 1);
});

test('where two parts come nearest', () => {
    const m = machine('gap').part('post', cad.cylinder(5, 20)).part('arm', cad.box(12, 4, 10, { at: [6, 0, 0] }), { at: [20, 0, 0] });
    m.hinge(['post', { origin: [20, 0, 0], axis: 'z' }], ['arm', 'z']).turning('a', 'arm', 'z').drive('a', 360);
    // One of the arm's corners is nearest, a little before or after it points at the post.
    const c = m.motion({ steps: 25 }).clearance('post', 'arm');
    near(c.distance, 15 - Math.hypot(12, 2), 0.01);
    near(Math.abs(c.t - 0.5), Math.atan2(2, 12) / (2 * Math.PI), 0.005);
});

test('a pendulum in bro.dynamics needs the torque that is worked out', () => {
    const m = machine('arm').part('wall', cad.box(10, 10, 10), {}).part('arm', cad.box(200, 20, 20, { at: [100, 0, 0], name: 'arm' }));
    m.hinge(['wall', 'y'], ['arm', 'y'], { name: 'joint' }).turning('lift', 'arm', 'y', { reverse: true }).drive('lift', 0);
    const w = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] }), made = m.toDynamics(w);
    eq(made.left, []);
    w.setJointMotor(made.joints.joint, 0, 1000);
    for (let i = 0; i < 120; i++) w.step(1 / 120, 8);
    const want = m.statics().drives.lift.effort / 1000;
    near(Math.abs(w.jointState(made.joints.joint).motorEffort), want, want * 0.03, 'N m');
    w.destroy();
});

done('mechanism');
