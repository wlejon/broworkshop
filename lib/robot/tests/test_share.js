// Two arms at one table: the work shared out, done at one time, and nothing touched.

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { boxAt, distance, Room } from '../collide.js';
import { placeOf } from '../common.js';
import { pair } from '../examples/pair.js';
import { programOf, readProgram } from '../program.js';
import { share } from '../share.js';

const p = pair();
test('two piles by two arms: all is done, sooner than by one after another, and both work', () => {
    check(p.ok, p.text); eq(p.jobs.length, 6); eq([...new Set(p.jobs.map((j) => j.arm))].sort(), ['the left arm', 'the right arm']); check(p.duration < 0.8 * p.alone, p.text); check(p.jobs.every((j) => j.waits >= -1e-9), 'a wait below zero');
    const end = p.at(p.duration), top = end.boxes.map((T) => placeOf(T)); eq(end.holds, [-1, -1]); top.forEach((T, i) => near(T[2], 0.04 + 0.08 * Math.floor(i / 2), 1e-9, `box ${i + 1}`)); near(top[0][0], 0.39, 1e-9); near(top[1][0], 0.61, 1e-9);
});
test('looked at anew, fifty times a second: the arms and what they hold keep apart, no box jumps or runs into another', () => {
    const rooms = new Map(), n = Math.ceil(p.duration / 0.02), half = p.boxes[0].size.map((v) => v / 2), solid = (T) => ({ kind: 'box', half, pose: T }), laden = (k, i) => (i < 0 ? p.arms[k] : p.arms[k].holding({ mass: 1.2, com: [0, 0, half[2]], half }));
    let last = null, least = Infinity, together = 0;
    for (let k = 0; k <= n; k++) {
        const t = (p.duration * k) / n, s = p.at(t), key = s.holds.map((h) => h >= 0).join(' ');
        if (!rooms.has(key)) rooms.set(key, new Room([laden(0, s.holds[0]), laden(1, s.holds[1])], [], { own: false }));
        const c = rooms.get(key).clearance([...s.q[0], ...s.q[1]]); least = Math.min(least, c.left); check(c.left > 0.015, `${c.between} at ${t} s: ${c.left} m`);
        if (last) s.boxes.forEach((T, i) => check(Math.hypot(T[9] - last.boxes[i][9], T[10] - last.boxes[i][10], T[11] - last.boxes[i][11]) < 0.08, `box ${i + 1} jumps at ${t} s`));
        for (let i = 0; i < s.boxes.length; i++) for (let j = 0; j < i; j++) check(distance(solid(s.boxes[i]), solid(s.boxes[j])) > -1e-4, `box ${i + 1} is in box ${j + 1} at ${t} s`);
        // No arm runs through a box that lies.
        if (k % 5 === 0) for (const a of [0, 1]) { const others = s.boxes.flatMap((T, i) => (s.holds.includes(i) ? [] : [{ name: `box ${i + 1}`, ...solid(T) }])), d = new Room(p.arms[a], others, { own: false }).clearance(s.q[a], { upTo: 0.05 }); check(d.left > -0.0015, `${d.between} at ${t} s: ${d.left} m`); }
        if (s.holds[0] >= 0 && s.holds[1] >= 0) together++; last = s;
    }
    near(Math.min(0.3, least), Math.min(0.3, p.least), 0.02); check(together > 0, 'never do both carry at one time');
});
test('one half a second behind the other they still keep apart, and each has its programme, waiting included', () => {
    const { arms } = p, size = [0.1, 0.1, 0.08], late = 0.5, table = boxAt([0.5, 0, -0.03], [1.9, 1.4, 0.06], 0, 'table'), boxes = [0, 1, 2, 3].map((i) => ({ name: `box ${i + 1}`, size, at: [0.5 + (i % 2 ? 1 : -1) * (0.09 + 0.15 * (i >> 1)), -0.22, 0], mass: 1.2 })), goals = boxes.map((_, i) => ({ at: [0.5 + (i % 2 ? 0.11 : -0.11), 0.3, 0.08 * (i >> 1)] })), r = share(arms, [table], boxes, goals, { late });
    check(r.ok, r.text); check(/0\.5 s behind|500 ms behind/.test(r.text), r.text); const bare = new Room(arms, [], { own: false });
    for (const by of [-late, 0, late]) for (let t = 0; t <= r.duration; t += 0.05) { const c = bare.clearance([...r.at(t).q[0], ...r.at(Math.max(0, Math.min(r.duration, t + by))).q[1]]); check(c.left > 0.015, `${c.between} at ${t} s, ${by} s off: ${c.left} m`); }
    r.steps.forEach((steps, k) => { const g = programOf(arms[k], steps, { name: `side ${k}` }); near(g.duration, r.duration, 1e-3); check(g.check().ok, g.check().text); const c = g.compare({ duration: r.duration, at: (t) => ({ q: r.at(t).q[k] }) }); check(c.ok, c.text); for (const text of [g.urscript({ start: 0 }), g.ros('json'), g.ros('yaml')]) { const b = readProgram(text).compare(g, { tol: 1e-6 }); check(b.ok, b.text); } });
});
test('a box that no arm reaches is said, and the others are carried', () => {
    const { arms } = p, table = boxAt([0.5, 0, -0.03], [6, 6, 0.06], 0, 'table'), size = [0.1, 0.1, 0.08], r = share(arms, [table], [{ name: 'near', size, at: [0.41, -0.22, 0], mass: 1 }, { name: 'far', size, at: [0.5, -2.5, 0], mass: 1 }, { name: 'stays', size, at: [0.7, 0.3, 0], mass: 1 }], [{ at: [0.39, 0.3, 0] }, { at: [0.5, 0, 0] }, null]);
    check(!r.ok && /far/.test(r.text), r.text); eq(r.left, ['far']); eq(r.jobs.map((j) => [j.arm, j.box]), [['the left arm', 'near']]); throws(() => share(arms, [], [{ name: 'a', size, at: [0, 0, 0], mass: 1 }], []), /each needs one/);
});
done('robot: two arms');
