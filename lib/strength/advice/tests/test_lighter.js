// What can be left out of a part, and that what is left still holds.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { lighter } from '/lib/strength/advice/index.js';
import { largest } from '/lib/strength/advice/sites.js';
import { strength } from '/lib/strength/index.js';

const { cad } = bro, plate = () => cad.box(120, 60, 12, { name: 'plate' }), HOW = 'steel, held at the left end, 500 N down on the right end', o = { size: 6, tries: 10, solver: 'tetrahedra' };

test('the largest rectangle', () => {
    const rows = ['.##..', '.###.', '.###.', '...##'];
    eq(largest(5, 4, (i, j) => rows[j][i] === '#'), { i0: 1, i1: 2, j0: 0, j1: 2 }); eq(largest(3, 2, () => false), null);
});
let r;
test('a plate held at one end', () => {
    const p = plate();
    r = lighter(p, HOW, { ...o, safety: 2 });
    check(r.ok && r.changes.length > 0, r.text); check(r.saved > 0.08, r.text); check(r.study.safety >= 2 && r.study.safety < r.before.safety, r.text);
    const c = r.part.check(); check(c.closed && c.lumps === 1 && c.exact, c.problems.join());
    // What it says it saves is what is gone, in mm3 and in grams.
    near(r.changes.reduce((s, q) => s + q.saves, 0) / (p.volume - r.part.volume), 1, 1e-6); near(r.mass.before, 120 * 60 * 12 * r.study.material.density * 1e-6, 1e-3);
    // Held and loaded faces are as they were.
    for (const w of ['<x', '>x']) near(r.part.face(w).area, 720, 1e-3);
    check(!/undefined|NaN/.test(r.text) && r.changes.every((q) => !/undefined|NaN/.test(q.code)), `${r.text}\n${r.changes.map((q) => q.code).join('\n')}`);
});
test('strength itself says so too', () => {
    const s = strength(r.part, { material: r.study.material, fix: '<x', loads: [{ on: '>x', force: [0, 0, -500] }] }, { size: o.size / 1.4, solver: 'tetrahedra', check: false });
    near(s.safety / r.study.safety, 1, 0.1); check(s.safety > 1.8, `${s.safety}`);
});
test('no wall is thinner than was asked', () => {
    const t = r.part.thickness({ min: r.wall - 0.6 });
    check(!t.thin.length, `${r.wall} mm wanted: ${JSON.stringify(t.thin.slice(0, 3))}`);
});
test('the same as steps of a part', () => {
    const p = cad.part('plate', {}).step('plate', plate);
    r.apply(p);
    near(p.solid.volume, r.part.volume, 1e-3); eq(p.steps.length, 1 + r.changes.length); near(r.apply(plate()).volume, r.part.volume, 1e-3);
});
test('it moves no further than it may', () => {
    const s = lighter(plate(), HOW, { ...o, safety: 2, move: 1.05 * r.before.displacement.max });
    check(s.study.displacement.max <= 1.05 * r.before.displacement.max, s.text);
});
test('a face that is kept stays whole', () => {
    const s = lighter(plate(), HOW, { ...o, tries: 4, keep: ['>z', '<z'] });
    for (const w of ['>z', '<z']) near(s.part.face(w).area, 7200, 1e-3);
});
test('a part with nothing to spare', () => {
    const s = lighter(plate(), 'steel, held at the left end, 4 kN down on the right end', o);
    eq(s.changes.length, 0); check(!s.ok && /does not do/.test(s.text), s.text); eq(s.saved, 0);
});
test('what cannot be done is said', () => {
    throws(() => lighter({ positions: [], indices: [] }, HOW), /bro.cad solid/);
    throws(() => lighter(plate(), HOW, { safety: 0 }), /safety is above nothing/);
    throws(() => lighter(plate(), HOW, { ...o, keep: 'no such face' }), /no face is picked/);
});
done('lighter');
