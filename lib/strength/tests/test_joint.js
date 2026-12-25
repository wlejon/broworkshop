// Two parts bolted together: what the forces on each must come to, and how far they give.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { bolted } from '/lib/strength/index.js';

const { cad } = bro, share = (a, b, part, what) => near(a / b, 1, part, `${what}: ${a} for ${b}`);
// Two plates 30 by 30 by 10 mm on each other, a 9 mm hole through both.
const plate = (z, name, r = 4.5, deep = 30) => cad.box(30, 30, 10, { at: [0, 0, z], name }).subtract(cad.cylinder(r, deep, { at: [0, 0, z - 5], name: 'bolt' }));
const STEEL = { from: 'steel', nu: 0 }, pair = (load, options = {}, upper = plate(10, 'upper')) => bolted({ lower: { part: plate(0, 'lower'), how: { material: STEEL, fix: '<x' } }, upper: { part: upper, how: { material: STEEL, ...(load ? { loads: [load] } : {}) } } }, { size: 6, bolts: { preload: 10000 }, ...options });

// Pulled apart with 4 kN; two tests look at it.
let pulled = null;
const apart = () => (pulled = pulled || pair({ on: '>z', force: [0, 0, 4000] }));

test('tightened, they press with what the bolt pulls', () => {
    const r = pair(null);
    eq(r.bolts.length, 1); eq(r.bolts[0].size, 'M8'); eq(r.names, ['lower', 'upper']);
    share(r.bolts[0].tension, 10000, 2e-3, 'the bolt'); share(r.contact.force, 10000, 2e-3, 'the faces'); share(r.contact.before.force, 10000, 2e-3, 'before'); check(r.contact.slip > 20, `slip ${r.contact.slip}`);
    // The far corners do not press: the plates bulge apart there.
    check(r.contact.before.area < 0.98, `${r.contact.before.area} of the faces press`);
    check(!/undefined|NaN/.test(r.text), r.text);
});
test('a pull that parts them goes little into the bolt while they press', () => {
    const P = 4000, r = apart(), b = r.bolts[0];
    share(b.tension - r.contact.force, P, 5e-3, 'bolt less faces'); check(b.tension > 10000 && b.tension < 10000 + 0.5 * P, `the bolt has ${b.tension} N`); check(r.contact.force < 10000, r.text);
    near(b.swing, (b.tension - 10000) / 2, 1e-6);
    const back = r.parts.lower.reactions.reduce((s, v) => s + v.force[2], 0);
    near(back, -P, 20, 'the wall');
});
test('what goes along is held by friction, or by the bolt alone', () => {
    const T = 600, r = pair({ on: '>z', force: [0, T, 0] });
    // As arrows: the bolt's pull alone already lets friction and bolt push a little against each other, sideways to the load.
    [0, T, 0].forEach((v, k) => near(r.contact.holds[k] + r.bolts[0].holds[k], v, 1e-3 * T, `both, along ${'xyz'[k]}: ${r.contact.holds} and ${r.bolts[0].holds}`)); share(r.contact.slip, (0.12 * r.contact.force) / r.contact.along, 1e-6, 'slip'); check(r.contact.along > 0.9 * T, 'the faces have the most of it');
    // Without friction the upper plate would turn about its one bolt: a side is kept from going along x.
    throws(() => pair({ on: '>z', force: [0, T, 0] }, { friction: 0 }), /can still move/);
    const s = bolted({ lower: { part: plate(0, 'lower'), how: { material: STEEL, fix: '<x' } }, upper: { part: plate(10, 'upper'), how: { material: STEEL, fix: { on: '<x', along: 'x' }, loads: [{ on: '>z', force: [0, T, 0] }] } } }, { size: 6, bolts: { preload: 10000 }, friction: 0 });
    share(s.bolts[0].shear, T, 0.01, 'the bolt'); eq(s.contact.along, 0);
    check(!pair({ on: '>z', force: [0, 3000, 0] }).ok, 'three kN slide');
});
test('pressed together they are as stiff as one', () => {
    const how = (more) => ({ lower: { part: plate(0, 'lower'), how: { material: STEEL, fix: '<z' } }, upper: { part: plate(10, 'upper'), how: { material: STEEL, ...more } } }), o = { size: 6, bolts: { preload: 10000 } };
    // Tightened all over by the load itself, 60 N/mm2.
    const A = 900 - Math.PI * 4.5 ** 2, a = bolted(how({ loads: [{ on: '>z', force: [0, 0, -60 * A] }] }), o), b = bolted(how({ loads: [{ on: '>z', force: [0, 0, -30 * A] }] }), o), at = [14, 14, 20], more = b.parts.upper.at(at).move[2] - a.parts.upper.at(at).move[2];
    share(more, (30 * 20) / 210000, 0.06, 'thirty more');
    check(a.contact.open === 0, 'nothing opens');
});
test('a thread in the second part takes the place of the nut', () => {
    const r = pair({ on: '>x', force: [500, 0, 0] }, { bolts: { size: 'M8', preload: 12000 } }, plate(10, 'upper', 3.4));
    eq(r.bolts[0].under[1], null); check(r.bolts[0].under[0] > 0, 'the head is on the other'); share(r.contact.before.force, 12000, 5e-3, 'the faces');
});
test('passage of the load', () => {
    const f = apart().fatigue({ cycles: 2e6 });
    check(f.factor > 0 && f.factor <= Math.min(...f.bolts) && Object.keys(f.parts).length === 2, `${f.factor}`);
});
test('words, for each part its own', () => {
    // An angle on a wall, by two holes.
    const hole = (s) => s.subtract(cad.cylinder(4.5, 40, { at: [-18, 5, 42], axis: 'y', name: 'bolt' }), cad.cylinder(4.5, 40, { at: [18, 5, 42], axis: 'y', name: 'bolt' }));
    const r = bolted({ wall: { part: hole(cad.box(80, 12, 80, { at: [0, 31, -10], name: 'wall' })), how: 'steel, held at the left and right sides' }, angle: { part: hole(cad.box(60, 50, 5, { name: 'shelf' }).add(cad.box(60, 5, 60, { at: [0, 22.5, 0], name: 'upright' }))), how: 'steel, 500 N down on the shelf' } }, { size: 8 });
    eq(r.bolts.length, 2); share(r.parts.wall.reactions.reduce((s, v) => s + v.force[2], 0), 500, 0.01, 'the wall bears it'); check(r.contact.slip > 1, r.text); check(!/undefined|NaN/.test(r.text), r.text);
    check(r.picture('angle').width === 1400, 'a picture');
});
test('what cannot be joined is said', () => {
    throws(() => pair({ on: '>z', force: [0, 0, 60000] }), /come apart/);
    throws(() => pair(null, {}, plate(10.5, 'upper')), /no hole|no flat faces/);
    throws(() => pair(null, { bolts: { size: 'M12' } }), /does not go into/);
    throws(() => bolted({ a: { part: plate(0, 'a'), how: 'steel' }, b: { part: plate(10, 'b'), how: 'steel' } }), /neither a nor b is held/);
});
done('joint');
