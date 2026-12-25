// can(): yes or no, with what margin, and what stops it. And the two examples.

import { check, done, eq, near, test } from '/lib/kit/test.js';
import { boxAt, can, Cart, down, GridMap, Room, sixAxis } from '../index.js';
import { stacker } from '../examples/stacker.js';

const arm = sixAxis({ gripper: 0.1 });

test('a light thing nearby: yes, and how much more it could carry', () => {
    const r = can(arm, { to: down([0.45, 0.2, 0.2]), hold: 1 });
    check(r.ok && /^Yes/.test(r.text), r.text); check(r.margin.left > 0 && r.margin.left < 1, JSON.stringify(r.margin)); check(r.most > 1, `${r.most} kg`);
    check(can(arm, { to: down([0.45, 0.2, 0.2]), hold: 0.9 * r.most }).ok, 'nine tenths of the most'); check(!can(arm, { to: down([0.45, 0.2, 0.2]), hold: 1.2 * r.most }).ok, 'a fifth over the most');
});
test('too far, too heavy, too fast: no, and why', () => {
    const far = can(arm, { to: down([1.4, 0, 0.2]) }); eq(far.stops, 'the reach'); check(/^No/.test(far.text) && /out of reach/.test(far.text), far.text);
    const heavy = can(arm, { to: down([0.6, 0, 0.2]), hold: 60 }); eq(heavy.stops, 'the strength to hold still'); check(/60 kg/.test(heavy.text), heavy.text);
    const fast = can(arm, { to: down([0, 0.5, 0.2]), within: 0.2 }); eq(fast.stops, 'the time'); check(/allowed/.test(fast.text), fast.text);
});
test('a thing in the way of the goal is named', () => {
    const r = can(new Room(arm, [boxAt([0.5, 0, 0.3], [0.2, 0.2, 0.6], 0, 'cupboard')]), { to: down([0.5, 0, 0.3]) });
    check(!r.ok && /cupboard/.test(r.text), r.text); eq(r.stops, 'a clear way');
});
test('a cart and a door: the width decides', () => {
    const world = GridMap.of({ cell: 0.02, lo: [0, 0], size: [4, 2] }, ([x, y]) => x < 0.05 || y < 0.05 || x > 3.95 || y > 1.95 || (Math.abs(x - 2) < 0.05 && Math.abs(y - 1) > 0.25));
    const slim = can(new Cart({ world, at: [1, 1, 0], radius: 0.15 }), { to: [3, 1], within: 60 }), wide = can(new Cart({ world, at: [1, 1, 0], radius: 0.3 }), { to: [3, 1] });
    check(slim.ok, slim.text); near(slim.length, 2, 0.1); check(!wide.ok && /narrowest/.test(wide.text), wide.text); eq(wide.stops, 'the width of the way');
    const wall = can(new Cart({ world, at: [1, 1, 0] }), { to: [2, 0.3] }); check(!wall.ok && /Something stands at the goal/.test(wall.text), wall.text);
});
test('the arm stacks its boxes, clear of everything, and lets each stand where it should', () => {
    const s = stacker({ boxes: 3 });
    check(s.ok, s.text);
    const e = s.at(s.duration); e.boxes.forEach((T, i) => { near(T[9], s.pile[0], 1e-5); near(T[10], s.pile[1], 1e-5); near(T[11], (i + 0.5) * s.size[2], 1e-5); });
    // A box moves only while it is held, and never jumps.
    let last = s.at(0); for (let k = 1; k <= 2000; k++) { const n = s.at((s.duration * k) / 2000); n.boxes.forEach((T, i) => { const d = Math.hypot(T[9] - last.boxes[i][9], T[10] - last.boxes[i][10], T[11] - last.boxes[i][11]); check(d < 0.05, `box ${i + 1} jumps ${d} m`); }); last = n; }
});
done('robot: can it?');
