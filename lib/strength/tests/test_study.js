// A part, and in words how it is held and loaded; and the same from both solvers.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { circle, mesh, rectangle } from '/lib/model/fem/mesh.js';
import { extrude } from '/lib/model/fem/solid.js';
import { features, strength, vibration } from '/lib/strength/index.js';
import { read } from '/lib/strength/words.js';

// Meshes are in metres; what is said of them in mm.
const bar = (w, h, d) => extrude(mesh({ outline: rectangle(0, 0, w, h), size: Math.max(w, h) / 8 }), d);
const plain = (part) => ({ positions: part.positions, indices: part.indices });
const holed = plain(extrude(mesh({ outline: rectangle(0, 0, 0.1, 0.04), holes: [circle(0.02, 0.02, 0.004), circle(0.08, 0.02, 0.004), circle(0.05, 0.02, 0.008)], size: 0.004 }), 0.01));
// An angle: a shelf 60 by 50 mm, and behind it an upright 60 mm high with two holes.
const angle = () => bro.cad.box(60, 50, 5, { name: 'shelf' }).add(bro.cad.box(60, 5, 60, { at: [0, 22.5, 0], name: 'upright' }))
    .subtract(bro.cad.cylinder(4.5, 20, { at: [-18, 15, 42], axis: 'y', name: 'bolt' }), bro.cad.cylinder(4.5, 20, { at: [18, 15, 42], axis: 'y', name: 'bolt' }));
const share = (a, b, part, what) => near(a / b, 1, part, `${what}: ${a} for ${b}`);

test('what a mesh has: faces, and holes by their size', () => {
    const f = features(holed);
    eq(f.list.length, 9); eq(f.holes.length, 3); eq(f.bosses.length, 0);
    const big = f.holes.reduce((a, h) => (h.radius > a.radius ? h : a));
    near(big.radius, 8, 0.01); near(big.center[0], 50, 0.01); near(big.length, 10, 1e-3); near(Math.abs(big.axis[2]), 1, 1e-6);
    eq(f.list.filter((g) => g.kind === 'flat').length, 6);
    share(f.part.volume, 40000 - 10 * Math.PI * (64 + 32), 5e-3, 'volume');
    const pin = features(plain(extrude(mesh({ outline: circle(0, 0, 0.01), size: 0.003 }), 0.05)));
    eq(pin.bosses.length, 1); near(pin.bosses[0].radius, 10, 0.01);
});
test('an angle from bro.cad has its holes and its inner corner', () => {
    const f = features(angle());
    eq(f.holes.length, 2, f.listing); near(f.holes[0].radius, 4.5, 0.02); near(f.holes[0].center[2], 42, 0.02);
    const inner = f.edges.filter((e) => e.inner);
    check(inner.length > 0 && inner.every((e) => Math.abs(e.a[1] - 20) < 1e-3 && Math.abs(e.a[2] - 5) < 1e-3), JSON.stringify(inner.map((e) => e.a)));
});
test('words that are understood', () => {
    const f = features(holed), of = (t) => read(t, f), whole = (v) => v.map((q) => Math.round(q * 1e6) / 1e6 || 0);
    let r = of('Steel, held at the two bolt holes, its own weight, 2 kN down on the large hole.');
    eq(r.material, 'S235'); eq(r.fixes.length, 2); eq(r.loads.length, 2); eq(r.ignored, []);
    for (const h of r.fixes) check(h.name.includes('8 mm hole'), h.name);
    eq(r.loads[0].kind, 'gravity'); eq(whole(r.loads[1].force), [0, -2000, 0]); check(r.loads[1].name.includes('16 mm hole'), r.loads[1].name);
    r = of('bolted at the left hole and 3 kg on the right end');
    near(r.fixes[0].center[0], 20, 0.01); near(r.loads[0].force[1], -29.41995, 1e-9);
    r = of('fixed at the left and right ends, 1,500 N to the front on the top');
    eq(r.fixes.length, 2); eq(whole(r.loads[0].force), [0, 0, 1500]);
    r = of('held at one end, 2 bar on the top; 5 Nm about x on the other end');
    near(r.fixes[0].center[0], 0, 1e-6); near(r.loads[0].pressure, 0.2, 1e-12); eq(r.loads[1].torque, 5000); eq(whole(r.loads[1].axis.dir), [1, 0, 0]); near(r.loads[1].center[0], 100, 1e-6);
    r = of('held at the left end, 10 N each up on the two 8 mm holes, pull with 4 N on the right side');
    eq(whole(r.loads[0].force), [0, 20, 0]); eq(whole(r.loads[1].force), [4, 0, 0]);
    r = of('standing on the bottom, held at the left side, 80 N down on the tip of the top');
    eq(r.fixes[0].mask, [0, 1, 0]); const top = r.loads[0].faces[0]; check(r.loads[0].where([90, 40, 5], top) && !r.loads[0].where([50, 40, 5], top), 'the tip is far from what is held');
    r = of(`held at face ${f.list.find((g) => g.normal[0] < -0.9).id}, 5 N down on the right end`);
    near(r.fixes[0].center[0], 0, 1e-6);
    eq(of('304 stainless steel, held at the left end, 5 N down on the top').material, 'stainless 304');
});
test('words that are not, and what is said then', () => {
    const f = features(holed), of = (t) => () => read(t, f);
    throws(of('held at the four holes, 5 N down on the top'), /4 holes are meant.*3 fit.*The part has/);
    throws(of('held at the handle, 5 N down on the top'), /"handle" is no place/);
    throws(of('held at the left, 5 N on the top hole'), /which way|do not lie apart/);
    throws(of('held at the left, 5 N sideways on the top'), /to the left or to the right/);
    throws(of('held at the left'), /nothing loads/);
    throws(of('5 N down on the top'), /how the part is held/);
    throws(of('not held at the left, 5 N down on the top'), /is not so/);
    throws(of('held at the left, 5 N 7 N down on the top'), /more than one load/);
    throws(of('held at the 5 mm holes, 5 N down on the top'), /no hole is 5 mm/);
});
test('a cantilever: where it gives, how far it bends, how thick it should be', () => {
    // 500 N at 200 mm on 20 by 10 mm: 300 N/mm2 at the clamp, 3.81 mm at the end.
    const words = 'held at the left end, 500 N down on the right end', material = { from: 'steel', nu: 0 }, r = strength(bar(0.2, 0.01, 0.02), words, { material, size: 7 });
    eq(r.solver.kind, 'tetrahedra'); share(r.safety, 235 / 300, 0.05, r.text); eq(r.first.how, 'yields'); eq(r.first.sharp, 'held'); check(r.first.point[0] < 20, r.first.where); check(!r.ok, 'it does not hold');
    share(r.displacement.max, 3.81, 0.03, 'the end');
    const t = r.thicken.find((q) => Math.abs(q.thickness - 10) < 0.2);
    check(t, JSON.stringify(r.thicken)); share(t.to, 10 * Math.sqrt((2 * 300) / 235), 0.06, r.text); check(/bends/.test(t.why), t.why);
    // As thick as was said, it holds.
    const again = strength(bar(0.2, t.to / 1000, 0.02), words, { material, size: 10, buckling: false });
    near(again.safety, 2, 0.15, again.text);
});
test('a thin column buckles before it yields', () => {
    const r = strength(bar(0.005, 0.3, 0.02), 'steel; held at the bottom; 1 kN down on the top', { size: 12, check: false });
    share(r.buckling, 1.199, 0.04, r.text); eq(r.first.how, 'buckles'); check(!r.ok, r.text);
    check(r.thicken.some((t) => /buckles/.test(t.why) && Math.abs(t.thickness - 5) < 0.2), JSON.stringify(r.thicken));
});
test('a long tube is done in layers: bending and buckling by the books', () => {
    // 1.2 m, 20 mm across, a wall of 2 mm, along x and held at one end.
    const L = 1200, I = (Math.PI / 64) * (20 ** 4 - 16 ** 4), tube = bro.cad.cylinder(10, L, { axis: 'x', name: 'tube' }).subtract(bro.cad.cylinder(8, L + 2, { at: [-1, 0, 0], axis: 'x', name: 'bore' })), o = { material: 'S235', fix: '<x', solver: 'tetrahedra', check: false };
    const r = strength(tube, { ...o, loads: [{ on: '>x', force: [0, 0, -20] }] }); check(r.elements < 15000, `${r.elements} elements`);
    share(r.displacement.max, (20 * L ** 3) / (3 * 210000 * I), 0.04, 'the end'); near(r.reactions[0].force[2], 20, 0.05, 'what holds it');
    share(strength(tube, { ...o, loads: [{ on: '>x', force: [-500, 0, 0] }] }).buckling, (Math.PI ** 2 * 210000 * I) / (4 * L * L) / 500, 0.05, 'buckling');
});
test('both solvers say the same', () => {
    const beam = bro.cad.box(100, 8, 10, { at: [50, 0, 0], name: 'beam' }), runs = [
        ['a beam', beam, { material: 'S355', fix: '<x', loads: [{ on: '>x', force: [0, 100, -300] }] }, 4, 3.5, [[50, 0, 10], [50, 4, 5], [30, 0, 0]]],
        ['a twisted beam', beam, { material: 'S355', fix: '<x', loads: [{ on: '>x', torque: 9000, axis: { origin: [0, 0, 5], axis: 'x' } }] }, 2.5, 2.5, [[50, 4, 5]]],
        ['an angle', angle(), 'steel, held at the two bolt holes, 500 N down on the shelf', 2.5, 3.5, [[0, 20, 20], [0, 25, 20], [0, 5, 5]]],
    ];
    for (const [name, part, how, brick, element, places] of runs) {
        const o = { check: false, buckling: false }, a = strength(part, how, { ...o, solver: 'bricks', size: brick }), b = strength(part, how, { ...o, solver: 'tetrahedra', size: element });
        eq([a.solver.kind, b.solver.kind], ['bricks', 'tetrahedra']);
        share(a.displacement.max, b.displacement.max, 0.02, `${name}: the furthest move`);
        for (const p of places) share(a.at(p).vonMises, b.at(p).vonMises, 0.02, `${name}: stress at ${p}`);
        for (let k = 0; k < 3; k++) near(a.applied[k], b.applied[k], 1, `${name}: the load`);
    }
});
test('words and picks are the same study', () => {
    const part = angle(), f = features(part), o = { size: 5, check: false }, a = strength(part, 'steel, held at the two bolt holes, 500 N down on the shelf', o);
    const shelf = f.list.find((g) => g.kind === 'flat' && g.normal[2] > 0.99 && Math.abs(g.center[2] - 5) < 1e-3), b = strength(part, { ...o, material: 'steel', fix: f.holes.flatMap((h) => h.faces.map((g) => g.id)), loads: [{ on: [shelf.id], force: [0, 0, -500] }] });
    near(a.displacement.max, b.displacement.max, 1e-9); near(a.safety, b.safety, 1e-9); eq(a.first.where, b.first.where);
});
test('an angle from bro.cad, and its picture', () => {
    const r = strength(angle(), 'steel, held at the two bolt holes, 500 N down on the shelf', { size: 5 }), up = r.reactions.reduce((a, v) => a + v.force[2], 0);
    near(up, 500, 0.5, r.text); eq(r.fixes.length, 2); check(!/undefined|NaN/.test(r.text) && !/undefined|NaN/.test(r.describe()), r.text);
    check(r.safety > 0.1 && r.safety < 20 && r.at([0, -24, 2]).move[2] < 0, r.text);
    const c = r.picture(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let drawn = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) drawn++;
    check(c.width === 1400 && drawn > 0.08 * c.width * c.height, `${drawn} pixels are drawn`);
});
test('how it rings', () => {
    // A steel bar held at one end: 1.8751^2 / (2 pi) sqrt(E I / (m L^4)).
    const r = vibration(bar(0.2, 0.01, 0.02), 'steel, held at the left end', { size: 8, count: 2 }), one = (h) => (1.875104 ** 2 / (2 * Math.PI)) * Math.sqrt((210e9 * h * h) / (12 * 7850 * 0.2 ** 4));
    share(r.frequencies[0], one(0.01), 0.02, 'over its thin side'); share(r.frequencies[1], one(0.02), 0.03, 'over its wide side'); share(r.mass, 7850 * 0.2 * 0.01 * 0.02, 1e-3, 'mass');
});
test('what cannot be studied is said', () => {
    const b = bar(0.1, 0.02, 0.02);
    throws(() => strength(b, 'held at the left end, 5 N down on the right end'), /which material/);
    throws(() => strength(b, 'steel, standing on the bottom, 5 N down on the top'), /lets it slide.*Say what else holds it/);
    throws(() => strength(b, 'steel, held at the left end, 5 N down on the left end'), /both held and loaded/);
    throws(() => strength({}, 'steel, held at the left end, 5 N down on the right end'), /must be a bro.cad solid/);
    throws(() => strength({ positions: holed.positions, indices: holed.indices.slice(3) }, 'steel, held at the left end, 5 N down on the right end'), /must be closed/);
});
done('study');
