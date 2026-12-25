// Bought parts, profiles, bolted joints, ranges of motion, the order of assembly, bills and sheets.
//
// Run: bash scripts/validate.sh --tests lib/assembly
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import * as A from '/lib/assembly/index.js';
import { lamp, vice } from '/lib/assembly/examples/machines.js';

const { cad } = bro;
const sound = (s, what) => { const c = s.check(); check(c.ok, `${what}: ${c.problems.join('; ')}`); return s; };
// A lid on a block.
const pair = (thick = 5, deep = 30, more = {}) => A.assembly('pair').part('block', cad.box(60, 40, deep, { name: 'block' }), more).part('lid', cad.box(60, 40, thick, { name: 'lid' }), { at: [0, 0, deep] });

test('what is bought', () => {
    for (const [head, sizes] of Object.entries(A.HEADS)) for (const size of Object.keys(sizes)) {
        const s = A.screw(size, 25, { head }), h = A.headOf(size, head);
        sound(s.solid, `${size} ${head}`);
        near(s.solid.bounds.min[2], -25, 1e-6);
        near(s.solid.bounds.max[2], h.height, 1e-6);
    }
    for (const size of ['M4', 'M8']) sound(A.lockNut(size).solid, 'lock nut');
    for (const size of Object.keys(A.INSERTS)) sound(A.insert(size).solid, 'insert');
    sound(A.rod('M8', 100).solid, 'rod');
    sound(A.pin(6, 30).solid, 'pin');
    for (const d of Object.keys(A.RINGS)) sound(A.ring(d).solid, `ring ${d}`);
    sound(A.bush(8, 10, 10, { flange: [15, 1] }).solid, 'bush');
    sound(A.knob('M6').solid, 'knob');
    check(A.screw('M5', 20).solid === A.screw('M5', 20).solid, 'one size is one solid');
    throws(() => A.screw('M5', 20, { head: 'round' }), /not one of button/);
});

test('profiles and the bars they are cut from', () => {
    for (const [kind, { sizes }] of Object.entries(A.STOCK)) for (const size of sizes) sound(A.profile(kind, size, 50).solid, `${kind} ${size}`);
    const t = A.profile('square tube', [20, 2], 500);
    near(t.kgm, (400 - 256 - (4 - Math.PI) * 9 + (4 - Math.PI)) * 7850e-6, 1e-4, 'kg a metre');
    check(t.usual && !A.profile('square tube', [22, 2], 500).usual, 'on the shelf');
    eq(A.nearestStock('square tube', [22, 2]), [20, 2]);
    near(A.profile('frame', 20, 100).kgm, 0.48, 0.04);
    throws(() => A.profile('flat', 20, 100), /is given as/);
    const piece = (name, length) => ({ name, stock: { name: 'bar', length, bar: 1000 } }), [c] = A.cutting([piece('a', 600), piece('b', 500), piece('c', 390), piece('d', 497)], { kerf: 3 });
    eq(c.bars.map((b) => b.cuts.map((k) => k.name)), [['a', 'c'], ['b', 'd']]);
    throws(() => A.cutting([piece('a', 1200)]), /long, and a bar/);
});

test('a screw into a thread', () => {
    const a = pair().bolt('lid screws', { size: 'M5', on: ['lid', 'lid:top'], at: [[-20, 0], [20, 0]], into: 'block' }), [b] = a.bolts;
    eq(b.faults, []);
    // 5 of lid, 1 of washer and 5 in the thread: 11, and 12 is sold.
    eq([b.length, b.places, a.parts.size], [12, 2, 6]);
    near(b.grip, 5, 1e-6);
    near(b.engaged, 6, 1e-6);
    near(a.get('lid screws screw 1').pose.p[2], 36, 1e-6, 'on its washer');
    near(a.get('lid').solid.faces({ type: 'cylinder' })[0].radius, 2.75, 1e-6, 'a clearance hole');
    eq(a.get('block').solid.threads.length, 2);
    eq(a.sweep().faults, [], 'nothing shares a place');
    near(b.torque, 0.2 * 0.75 * A.screwLoad('M5').proof * 5, 1, 'what the screw bears');
    check(a.mates.some((m) => m.name === 'bolted lid-block'), 'the lid is held');
});

test('sunk, countersunk, into nuts and inserts', () => {
    const sunk = pair(10).bolt('s', { size: 'M5', on: ['lid', 'lid:top'], into: 'block', sunk: true });
    eq(sunk.bolts[0].faults, []);
    near(sunk.get('s screw').pose.p[2] + 5, 39.6, 1e-6, 'the head is below the face');
    eq(sunk.sweep().faults, []);
    const flat = pair(5).bolt('c', { size: 'M5', head: 'countersunk', on: ['lid', 'lid:top'], into: 'block' });
    eq(flat.sweep().faults, []);
    const nut = pair(5, 8).bolt('n', { size: 'M6', on: ['lid', 'lid:top'], through: ['lid', 'block'] }), [n] = nut.bolts;
    // 13 clamped, two washers, the nut and a pitch: 13 + 1.6 + 1.6 + 5.2 + 1.
    eq(n.length, 25);
    near(nut.get('n nut').pose.p[2], -1.6, 1e-6);
    eq(nut.sweep().faults, []);
    const brass = pair(3, 20, { material: 'PETG' }).bolt('i', { size: 'M3', on: ['lid', 'lid:top'], into: 'block', insert: true }), [i] = brass.bolts;
    eq(i.faults, []);
    eq(brass.sweep().faults, []);
    check(/thread in 'block'/.test(i.limit) && i.torque > 200 && i.torque < 900, `${i.torque} N mm in plastic`);
});

test('what is wrong with a screw is said', () => {
    const air = A.assembly('gap').part('block', cad.box(40, 40, 20, { name: 'block' })).part('lid', cad.box(40, 40, 5, { name: 'lid' }), { at: [0, 0, 22] }).bolt('b', { size: 'M5', on: ['lid', 'lid:top'], into: 'block' });
    check(/2 mm of air before 'block'/.test(air.bolts[0].faults.join()), air.bolts[0].faults.join());
    const thin = pair(5, 3, { material: 'aluminium' }).bolt('b', { size: 'M5', on: ['lid', 'lid:top'], into: 'block' });
    check(/3 mm of thread in 'block', which is aluminium; 7.5 are wanted/.test(thin.bolts[0].faults.join()), thin.bolts[0].faults.join());
    const deep = pair(5).bolt('b', { size: 'M5', on: ['lid', 'lid:top'], into: 'block', sunk: true });
    check(/left under the sunk head/.test(deep.bolts[0].faults.join()), deep.bolts[0].faults.join());
    throws(() => pair().bolt('b', { size: 'M5', on: ['lid', 'lid:top'], at: [100, 0] }), /does not go through 'lid'/);
});

test('a hole that is there is used', () => {
    const lid = cad.box(60, 40, 5, { name: 'lid' }).hole({ on: 'lid:top', clears: 'M5', name: 'mine' }), a = A.assembly('drilled').part('block', cad.box(60, 40, 30, { name: 'block' })).part('lid', lid, { at: [0, 0, 30] });
    a.bolt('b', { size: 'M5', on: ['lid', { origin: [0, 0, 5], normal: '+z' }], into: 'block' });
    eq(a.bolts[0].faults, []);
    check(a.get('lid').solid === lid, 'the lid is as it was');
});

test('flush faces, and a pin in a slot', () => {
    const a = A.assembly('flush').part('a', cad.box(20, 20, 30, { name: 'a' })).part('b', cad.box(10, 10, 12, { name: 'b' }), { at: [20, 0, 3] });
    a.flush(['a', 'a:top'], ['b', 'b:top']).assemble();
    near(a.state.poses.b.p[2] + 12, 30, 1e-6);
    // A crank's pin drives a bar with a slot across its way.
    const bar = cad.extrude(cad.rect(14, 60).with(cad.slot(40, 3.1, { angle: 90 }).named('slot')), 5, { name: 'bar' }).add(cad.box(60, 8, 5, { at: [36, 0, 0], name: 'rod' }));
    const crank = cad.cylinder(18, 5, { at: [0, 0, -6], name: 'disc' }).add(cad.cylinder(3, 12, { at: [15, 0, -5], name: 'pin' }));
    const yoke = (length) => {
        const y = A.assembly('yoke').part('bed', cad.box(200, 60, 4, { at: [40, 0, -14], name: 'bed' })).part('crank', crank).part('bar', bar, { at: [15, 0, 0] });
        y.hinge(['bed', { origin: [0, 0, 0], axis: 'z' }], ['crank', 'z']).slider(['bed', 'x'], ['bar', 'x']);
        y.slot(['bar', length ? { origin: [0, 0, 0], axis: 'z', along: 'y', length } : 'bar:side:slot'], ['crank', 'pin:side']);
        return y.turning('crank', 'crank', 'z', { min: 0, max: 360 });
    };
    const s = yoke().sweep({ steps: 24 });
    eq(s.faults, []);
    check(/would leave its slot/.test(yoke(20).sweep().faults.join()), 'a slot that is too short');
});

test('joints through all of their range', () => {
    const arm = cad.box(60, 10, 6, { at: [25, 0, 0], name: 'arm' }), bed = cad.box(120, 120, 4, { at: [0, 0, -4.5], name: 'bed' }).add(cad.cylinder(4, 20, { at: [0, 45, -1], name: 'post' }));
    const a = A.assembly('swing').part('bed', bed).part('arm', arm);
    a.hinge(['bed', { origin: [0, 0, 0], axis: 'z' }], ['arm', 'z']).turning('swing', 'arm', 'z', { min: 0, max: 120 });
    const s = a.sweep({ steps: 24 }), hit = s.clashes[0];
    eq([s.rest.length, s.clashes.length], [0, 1]);
    // The arm is 5 to either side and the post 4, 45 out.
    near(hit.from, 90 - Math.asin(9 / 45) * 180 / Math.PI, 0.4, 'where it begins');
    check(/'bed' runs into 'arm' when 'swing' is past 78/.test(hit.text), hit.text);
    throws(() => A.assembly('open').part('bed', bed).part('arm', arm).sweep(), /arm can still move/);
    throws(() => a.travel('t', 'arm', 'x', { min: 2, max: 5 }), /within it/);
});

test('two joints that only clash together', () => {
    const a = A.assembly('two').part('bed', cad.box(200, 40, 4, { at: [0, 0, -4.5], name: 'bed' })), block = cad.box(20, 20, 10, { name: 'block' });
    a.part('left', block, { at: [-30, 0, 0] }).part('right', block, { at: [30, 0, 0] });
    for (const [n, min, max] of [['left', 0, 25], ['right', -25, 0]]) a.slider(['bed', 'x'], [n, 'x']).travel(n, n, 'x', { min, max });
    const s = a.sweep();
    eq(s.clashes.length, 1);
    eq(s.clashes[0].when, { left: 25, right: -25 });
    check(/with 'left' at 25 mm, 'right' at -25 mm/.test(s.clashes[0].text), s.clashes[0].text);
});

test('what a joint holds', () => {
    const a = A.assembly('hold').part('bed', cad.box(20, 20, 4, { at: [0, 0, -60] })).part('arm', cad.box(100, 10, 10, { at: [50, 0, -5], name: 'arm' }), { density: 1000 });
    a.hinge(['bed', { origin: [0, 0, 0], axis: 'y' }], ['arm', 'y']).turning('arm', 'arm', 'y', { min: 0, max: 90 });
    const h = a.holding().arm;
    near(Math.abs(h.effort), 0.01 * 9.81 * 50, 1e-3, 'level it is heaviest');
    near(h.when.arm, 0, 1e-9);
});

test('an order that a tool can follow', () => {
    // A cover over the screws of what is under it: those come first.
    const a = pair(5).bolt('lid screws', { size: 'M5', on: ['lid', 'lid:top'], at: [[-20, 0], [20, 0]], into: 'block' });
    a.part('cover', cad.box(60, 40, 14, { name: 'cover' }).subtract(cad.box(56, 36, 12, { at: [0, 0, -1], name: 'inside' })), { at: [0, 0, 35], material: 'PLA' }).coincident(['lid', 'lid:top'], ['cover', { origin: [0, 0, 0], normal: '-z' }]);
    const o = a.order();
    eq(o.faults, []);
    eq(o.steps.map((s) => s.parts.filter((n) => !/ (screw|washer)/.test(n)).concat(s.tool || [])), [['lid'], ['4 mm hex key'], ['cover']]);
    check(/2 screws M5x12 ISO 4762 8.8 through 'lid' into 'block', from above, 2 washers; tighten to 6.4 N m with a 4 mm hex key/.test(o.steps[1].text), o.steps[1].text);
    // Between two walls there is no room for any.
    const walls = cad.box(60, 60, 60, { name: 'case' }).subtract(cad.box(12, 12, 60, { at: [0, 0, 20], name: 'well' })), deep = A.assembly('well').part('case', walls).part('plate', cad.box(10, 10, 3, { name: 'plate' }), { at: [0, 0, 20] });
    deep.bolt('b', { size: 'M4', on: ['plate', 'plate:top'], into: 'case' });
    eq(deep.order().faults, [], 'the long leg of a key reaches');
    deep.part('roof', cad.box(60, 60, 5, { name: 'roof' }).subtract(cad.cylinder(2, 9, { at: [0, 0, -2] })), { at: [0, 0, 60] }).lock('case', 'roof');
    eq(deep.order().steps.map((s) => s.parts[0]), ['plate', 'b washer', 'roof']);
});

test('what does not go together is said', () => {
    // A ball in a cage that is smaller outside than within.
    const cage = cad.box(40, 40, 40, { name: 'cage' }).subtract(cad.sphere(15, { at: [0, 0, 20] }), cad.cylinder(6, 60, { at: [0, 0, -5] })), a = A.assembly('caught').part('cage', cage).part('ball', cad.sphere(12), { at: [0, 0, 20] }).lock('cage', 'ball');
    check(/'ball' does not go in along any straight way: 'cage' is in its way/.test(a.order().faults.join()), a.order().faults.join());
});

test('a bill', () => {
    const a = pair().bolt('lid screws', { size: 'M5', on: ['lid', 'lid:top'], at: [[-20, 0], [20, 0]], into: 'block' });
    for (const [i, x] of [0, 40].entries()) a.part(`rail ${i + 1}`, A.profile('flat', [20, 3], 150), { at: [x, 60, 0] }).lock('block', `rail ${i + 1}`);
    const b = a.bill();
    eq(b.rows.map((r) => [r.item, r.count, r.kind]), [[1, 1, 'made'], [2, 1, 'made'], [3, 2, 'sawn'], [4, 2, 'bought'], [5, 2, 'bought']]);
    eq([b.of('rail 2').name, b.count], ['rail', 8]);
    near(b.mass, a.mass().mass, 1e-9);
    near(b.of('rail 1').mass, 0.02 * 0.003 * 0.15 * 7850, 1e-6);
    check(/From 1 bar of flat 20x3 steel/.test(b.text()) && /M5x12 ISO 4762/.test(b.csv()), b.text());
});

test('numbers on a drawing', () => {
    const s = cad.box(60, 40, 20), d = cad.drawing(s, { title: { name: 'block' } }), v = d.view('front');
    A.balloons(d, v, [{ number: 7, at: [-30, -20, 5] }, { number: 8, at: [30, -20, 15] }]);
    const svg = d.svg();
    check(/>7<\/text>/.test(svg) && (svg.match(/<circle/g) || []).length >= 4 && /<\/svg>\s*$/.test(svg), 'two numbers in circles');
});

test('a desk lamp', () => {
    const a = lamp(), c = a.check({ sweep: { steps: 12, most: 64 } });
    eq(c.faults, []);
    eq(a.bolts.map((b) => b.places), [4, 1, 1, 1]);
    const hold = a.holding({ steps: 4, most: 27 });
    check(Object.keys(hold).join() === 'shoulder,elbow,tilt' && Math.abs(hold.shoulder.effort) > Math.abs(hold.elbow.effort) && Math.abs(hold.elbow.effort) > Math.abs(hold.tilt.effort), JSON.stringify(hold));
    const low = a.at({ shoulder: 30 }).find((p) => p.name === 'shade').solid.bounds, stands = a.placed().find((p) => p.name === 'shade').solid.bounds;
    check(low.min[2] < stands.min[2] - 20, 'the shade comes down');
    const names = c.order.steps.map((s) => s.parts[0]);
    check(names.indexOf('post') === 0 && names.indexOf('lower arm') < names.indexOf('upper arm') && names.indexOf('upper arm') < names.indexOf('shade'), names.join(', '));
});

test('a bench vice', () => {
    const a = vice(), c = a.check({ sweep: { steps: 8 } });
    eq(c.faults, []);
    const at = (n) => c.order.steps.findIndex((s) => s.parts.includes(n));
    check(at('jaw') < at('guide 1') && at('spindle') < at('keeper') && at('keeper') < at('keeper screws screw 1'), c.order.steps.map((s) => s.text).join('\n'));
    const said = a.describe({ sweep: { steps: 8 } });
    check(!/undefined|NaN/.test(said) && /Steps:/.test(said), said);
});

test('sheets', () => {
    const a = pair().bolt('lid screws', { size: 'M5', on: ['lid', 'lid:top'], at: [[-20, 0], [20, 0]], into: 'block' });
    const whole = a.drawing().svg(), apart = a.exploded().svg(), steps = a.sheets();
    check(/>pair</.test(whole) && />1<\/text>/.test(whole) && /M5x12/.test(whole), 'the whole, numbered');
    check(/drawn apart/.test(apart) && /stroke-dasharray="4 1 1 1"/.test(apart), 'the ways back');
    eq(steps.length, a.order().steps.length);
    check(/step 1 of 2/.test(steps[0].svg()) && /tighten to/.test(steps[1].svg()), 'the words are on it');
});

done('lib/assembly');
