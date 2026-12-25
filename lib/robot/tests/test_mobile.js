// Carts: where they are, what they see, and the ways they take.

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { Cart, explore } from '../cart.js';
import { avoid, Follower, purePursuit } from '../follow.js';
import { GridMap, scanOf } from '../gridmap.js';
import { ParticleFilter, PoseFilter } from '../locate.js';
import { arc, Odometry, then, undo } from '../plane.js';
import { matchScan, PoseGraph, Slam } from '../slam.js';

const P = Math.PI;
/** Two rooms of 3 by 3 m with a door 0.9 m wide between them, and a chest in the left one. */
const inside = ([x, y]) => (x > 0 && x < 3 && y > 0 && y < 3 && !(x < 0.6 && y > 2)) || (x > 3.1 && x < 6.1 && y > 0 && y < 3) || (x >= 3 && x <= 3.1 && y > 1 && y < 1.9), rooms = (cell = 0.02) => GridMap.of({ cell, lo: [-0.2, -0.2], size: [6.5, 3.4] }, (p) => !inside(p));

test('steps on the floor: there and back, and a quarter of a circle', () => {
    const a = [1, 2, 0.7], b = then(a, [0.5, -0.2, 0.4]), c = undo(a, b); near(c[0], 0.5, 1e-12); near(c[1], -0.2, 1e-12); near(c[2], 0.4, 1e-12);
    const o = new Odometry({ wheel: 0.05, track: 0.4 }); o.turned((0.8 * P) / 2 / 0.05, (1.2 * P) / 2 / 0.05);
    near(o.at[0], 1, 1e-12); near(o.at[1], 1, 1e-12); near(o.at[2], P / 2, 1e-12);
    const [l, r] = o.wheels(0.3, 0.5); near(((l + r) / 2) * 0.05, 0.3, 1e-12); near(((r - l) * 0.05) / 0.4, 0.5, 1e-12);
});
test('how unsure the wheels get is what chance does to them', () => {
    const random = new Random(3), say = new Odometry({ wheel: 0.05, track: 0.3, slip: 0.02 }), ends = [], steps = 40, l = 0.04, r = 0.05;
    for (let k = 0; k < steps; k++) say.turned(l / 0.05, r / 0.05);
    for (let n = 0; n < 1500; n++) { let q = [0, 0, 0]; for (let k = 0; k < steps; k++) { const a = l + 0.02 * Math.sqrt(l) * random.normal(), b = r + 0.02 * Math.sqrt(r) * random.normal(); q = then(q, arc((a + b) / 2, (b - a) / 0.3)); } ends.push(q); }
    for (let i = 0; i < 3; i++) { const m = ends.reduce((s, q) => s + q[i], 0) / ends.length, v = ends.reduce((s, q) => s + (q[i] - m) ** 2, 0) / ends.length; near(Math.sqrt(say.spread[i][i]) / Math.sqrt(v), 1, 0.08, `number ${i + 1}`); }
});
test('one sight of a known mark: the weights of the textbook', () => {
    const f = new PoseFilter({ at: [0, 0, 0], sure: [0.3, 1e-9, 1e-9] }), r = f.see([5, 0], { range: 4.8, bearing: 0 }, { sd: [0.1, 0.1] });
    check(r.taken, `off by ${r.off}`); near(f.at[0], 0.2 * 0.9, 1e-9); near(Math.sqrt(f.spread[0][0]), Math.sqrt(0.009), 1e-9);
    check(!f.see([5, 0], { range: 2, bearing: 0 }, { sd: [0.1, 0.1] }).taken, 'a wild sight was taken');
});
test('marks learnt on the way: the filter stays nearer than the wheels', () => {
    const random = new Random(8), marks = { a: [2, 2], b: [-2, 2], c: [0, -3] }, f = new PoseFilter({}), o = new Odometry({ wheel: 0.05, track: 0.3, slip: 0.05 });
    let at = [0, 0, 0];
    for (let k = 0; k < 400; k++) {
        const l = 0.045, r = 0.055, a = l + 0.05 * Math.sqrt(l) * random.normal(), b = r + 0.05 * Math.sqrt(r) * random.normal(), s = o.step(l / 0.05, r / 0.05);
        at = then(at, arc((a + b) / 2, (b - a) / 0.3)); o.turned(l / 0.05, r / 0.05); f.move(s.step, s.spread);
        if (k % 5 === 0) for (const n in marks) { const d = undo(at, [...marks[n], 0]); f.see(n, { range: Math.hypot(d[0], d[1]) + 0.05 * random.normal(), bearing: Math.atan2(d[1], d[0]) + 0.02 * random.normal() }, { sd: [0.05, 0.02] }); }
    }
    const off = (p) => Math.hypot(p[0] - at[0], p[1] - at[1]);
    check(off(f.at) < 0.12 && off(f.at) < off(o.at), `${off(f.at)} against ${off(o.at)}`); check(Math.hypot(f.mark('a')[0] - 2, f.mark('a')[1] - 2) < 0.15, `${f.mark('a')}`);
});
test('beams, distances and ways on a map', () => {
    const m = rooms(), p = [1.5, 1.51];
    near(m.cast(p, 0), 4.6, 0.021); near(m.cast(p, P / 2), 1.49, 0.021); near(m.cast(p, -P / 4), 1.5 * Math.SQRT2, 0.03); near(m.cast(p, P), 1.5, 0.021);
    near(m.offAt(0.5, 1)[0], 0.5, 0.02); near(m.offAt(0.5, 1)[1], 1, 0.05);
    const w = m.way([1.5, 0.5], [4.6, 0.5], { clear: 0.2 }), long = w.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - w[i][0], q[1] - w[i][1]), 0);
    check(long > 3.2 && long < 4.3, `${long} m`); check(w.every((q) => m.offAt(q[0], q[1])[0] > 0.19), 'too near');
    eq(m.way([1.5, 0.5], [4.6, 0.5], { clear: 0.5 }), null, 'too wide for the door');
});
test('a map from scans is the room they were taken in', () => {
    const world = rooms(), m = new GridMap({ cell: 0.05, lo: [-0.5, -0.5], size: [7, 4.2] }), random = new Random(1);
    for (const at of [[1, 1, 0], [2, 2.2, 1], [2, 0.6, 2], [4, 1, 0], [5, 2, 1]]) for (let k = 0; k < 3; k++) m.see(at, scanOf(world, at, { count: 360, noise: 0.01, random }));
    let wrong = 0, open = 0;
    for (let c = 0; c < m.odds.length; c++) { const p = m.place(c), clear = world.offAt(p[0], p[1])[0]; if (m.odds[c] < -0.4) { open++; if (!inside(p)) wrong++; } else if (m.odds[c] > 0.4 && clear > 0.1) wrong++; }
    check(open > 6000 && wrong < 20, `${open} open, ${wrong} wrong`);
});
test('a scan laid onto a map finds its place again', () => {
    const world = rooms(0.05), at = [1.4, 1.2, 0.4], scan = scanOf(world, at, { count: 180 }), m = matchScan(world, scan, [1.5, 1.1, 0.46], { hold: [1, 1] });
    near(m.at[0], at[0], 0.03); near(m.at[1], at[1], 0.03); near(m.at[2], at[2], 0.02); check(m.fit > 0.8, `${m.fit}`);
    const far = matchScan(world, scan, [1.7, 0.95, 0.2], { far: 0.4, turn: 0.3, hold: [1, 1] }); near(far.at[0], at[0], 0.03); near(far.at[1], at[1], 0.03);
});
test('particles: lost in two rooms, found by driving on', () => {
    const world = rooms(0.05), cart = new Cart({ world, at: [1, 0.8, 0.3], seed: 4 }), f = new ParticleFilter(world, { count: 3000, seed: 2 });
    let was = cart.odometry.at;
    for (let k = 0; k < 40; k++) { cart.drive(0.25, 0.25 * Math.sin(k / 6), 0.2); f.move(undo(was, cart.odometry.at), new Odometry({ wheel: 0.04, track: 0.24, slip: 0.06 }).step(1.2, 1.2).spread); was = cart.odometry.at; f.see(cart.scan()); }
    const d = Math.hypot(f.at[0] - cart.at[0], f.at[1] - cart.at[1]); check(d < 0.12, `${d} m off; ${f.text}`);
});
test('a graph of places: what a ring does not close by is shared out evenly', () => {
    const g = new PoseGraph(), sd = [0.1, 0.1, 0.1];
    [0, 1, 2, 3].forEach((x) => g.node([x, 0, 0])); for (let k = 0; k < 3; k++) g.edge(k, k + 1, [1, 0, 0], sd); g.edge(0, 3, [2.7, 0, 0], sd);
    g.settle(); near(g.nodes[1][0], 0.925, 1e-7); near(g.nodes[3][0], 2.775, 1e-7); near(g.cost, (4 * 0.075 ** 2) / 0.01 / 2, 1e-7);
    // A square walked round, its places thrown about, goes back to where the steps say.
    const q = new PoseGraph(), random = new Random(6), true_ = [[0, 0, 0]]; for (let k = 1; k < 40; k++) true_.push(then(true_[k - 1], k % 10 ? [0.5, 0, 0] : [0.5, 0, P / 2]));
    true_.forEach((p, k) => q.node(k ? p.map((v) => v + 0.15 * random.normal()) : p)); true_.forEach((p, k) => { if (k) q.edge(k - 1, k, undo(true_[k - 1], p)); }); q.edge(39, 0, undo(true_[39], true_[0]));
    const r = q.settle(); true_.forEach((p, k) => near(Math.hypot(q.nodes[k][0] - p[0], q.nodes[k][1] - p[1]), 0, 1e-5)); check(r.cost < 1e-8 && r.moved > 0.1, JSON.stringify(r));
    // One false claim of having come back hardly moves them.
    q.edge(5, 25, [0, 0, 0], [0.05, 0.05, 0.03], true); q.settle(); check(q.nodes.every((n, k) => Math.hypot(n[0] - true_[k][0], n[1] - true_[k][1]) < 0.25), 'a false one bent the graph');
    const lone = new PoseGraph(); lone.node([0, 0, 0]); lone.node([1, 0, 0]); throws(() => lone.settle(), /joined to the first by nothing/);
});
test('pure pursuit: on a circle it steers that circle, and a cart keeps to a way', () => {
    const ring = Array.from({ length: 721 }, (_, k) => [2 * Math.sin((k * P) / 360), 2 - 2 * Math.cos((k * P) / 360)]); near(purePursuit(ring, [0, 0, 0], 0.5).curvature, 0.5, 1e-3);
    const way = [[0, 0], [2, 0], [2, 1.5], [0, 1.5]], cart = new Cart({ at: [0, 0.05, 0], slip: 0 }), f = new Follower(way, { speed: 0.4, ahead: 0.25 });
    let s = { done: false }, off = 0, k = 0;
    for (; k < 400 && !s.done; k++) { s = f.step(cart.at); cart.drive(s.speed, s.turning, 0.1); off = Math.max(off, s.off); }
    check(s.done, 'it never came there'); check(off < 0.15, `${off} m from the way`); check(k * 0.1 < 25, `${k * 0.1} s`);
});
test('it stops before a wall it is told to drive into', () => {
    const world = rooms(); let at = [2, 0.6, 0], now = { speed: 0, turning: 0 }, least = 9;
    for (let k = 0; k < 100; k++) { now = avoid(world, at, now, { speed: 0.5, turning: 0 }); at = then(at, arc(now.speed * 0.1, now.turning * 0.1)); least = Math.min(least, world.offAt(at[0], at[1])[0]); }
    check(least > 0.18, `${least} m from the wall`);
});
test('against a wall its wheels are held, and it can back off', () => {
    const cart = new Cart({ world: rooms(), at: [2, 0.6, 0], seed: 2 });
    for (let k = 0; k < 60; k++) cart.drive(0.4, 0, 0.1);
    check(cart.bumps >= 1 && cart.bumps < 6, `${cart.bumps} knocks`); check(cart.at[0] > 2.7 && cart.at[0] < 2.9, `it stands at ${cart.at}`); near(cart.odometry.at[0], cart.at[0], 0.4, 'the wheels ran on (free, they would say 4.4)');
    const x = cart.at[0]; for (let k = 0; k < 10; k++) cart.drive(-0.2, 0, 0.1); check(cart.at[0] < x - 0.1 && !cart.touching, `it stands at ${cart.at}`);
});
test('a scan that does not fit is left out of the map', () => {
    const world = rooms(), at = [1.5, 1, 0], s = new Slam({ lo: [-0.5, -0.5], size: [7, 4.2], at }), good = scanOf(world, at, { count: 180 }); s.add([0, 0, 0], good);
    const was = s.map.odds.slice(); s.add([0.4, 0, 0], { ...good, ranges: new Float64Array(180).fill(0.3) }, true);
    eq([s.doubt, s.poor], [1, 1]); check(s.map.odds.every((v, c) => v === was[c]), 'the map changed'); near(s.at[0], 1.5, 1e-9, 'a knock moved it');
    s.add([0, 0, 0], good); eq(s.doubt, 0); near(s.at[0], 1.5, 0.03);
});
test('two rooms it has never seen, all mapped', () => {
    const cart = new Cart({ world: rooms(), at: [1.5, 1, 0], seed: 5 }), r = explore(cart, { most: 300 });
    check(r.done, r.text); check(r.seen.known / r.seen.whole > 0.93, `${r.seen.known} of ${r.seen.whole} m2`); eq(cart.bumps, 0); check(r.off.most < 0.12, r.text); check(r.figure().svg().length > 1000, 'the figure');
});
test('a box put in its way where it had seen open floor: it knocks once or twice, backs off, maps the box and goes round', () => {
    const world = rooms(), cart = new Cart({ world, at: [1.5, 1, 0], seed: 5 }), half = 0.12;
    let box = null;
    const each = ({ way }) => {
        // As it drives, right before it, where there is room to pass and the door stays open.
        if (box || !way || ((cart.spin[0] + cart.spin[1]) / 2) * cart.wheel < 0.25) return;
        const [x, y, a] = cart.at, p = [x + 0.42 * Math.cos(a), y + 0.42 * Math.sin(a)], end = way[way.length - 1];
        if (Math.hypot(end[0] - x, end[1] - y) < 0.6 || world.offAt(...p)[0] < 0.5 || Math.abs(p[0] - 3.05) < 0.6) return;
        box = p;
        for (let c = 0; c < world.odds.length; c++) { const q = world.place(c); if (Math.abs(q[0] - p[0]) < half && Math.abs(q[1] - p[1]) < half) world.odds[c] = 5; }
        world.changed = true;
    }, r = explore(cart, { most: 300, each });
    check(box, 'the box was never put there'); check(cart.bumps >= 1 && cart.bumps <= 4, `${cart.bumps} knocks`); check(r.done && !r.lost && /knock/.test(r.text), r.text); check(r.off.most < 0.25, r.text); check(r.seen.known / r.seen.whole > 0.85, `${r.seen.known} of ${r.seen.whole} m2`);
    let seen = 0; for (let c = 0; c < r.map.odds.length; c++) { const q = r.map.place(c); if (r.map.odds[c] > 0.4 && Math.abs(q[0] - box[0]) < half + 0.05 && Math.abs(q[1] - box[1]) < half + 0.05) seen++; }
    check(seen >= 5, `${seen} squares of the box are on the map`);
});
test('wheels that slip wildly: it is lost, and says so', () => {
    const cart = new Cart({ world: rooms(), at: [1.5, 1, 0], seed: 3, slip: 1 }), r = explore(cart, { most: 60 });
    check(r.lost && !r.done, r.text); check(/lost its place/.test(r.text) && !/is mapped/.test(r.text), r.text);
});
done('robot: carts');
