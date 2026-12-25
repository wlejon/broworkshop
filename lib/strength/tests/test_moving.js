// A load that goes along a beam, against what the books have of it.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { moving, strength } from '/lib/strength/index.js';

const { cad } = bro, share = (a, b, part, what) => near(a / b, 1, part, `${what}: ${a} for ${b}`);
const L = 200, B = 20, H = 10, F = 300, STEEL = { from: 'steel', nu: 0 }, beam = cad.box(L, B, H, { at: [L / 2, 0, 0], name: 'beam' }), HOLD = 'held at the left and right ends, 300 N down on the top';

test('a beam held at both ends', () => {
    const r = moving(beam, HOLD, { material: STEEL, size: 5, radius: 8 });
    eq(r.solver, undefined); eq(r.states[0].solver.kind, 'tetrahedra'); eq(r.positions.length, 13); near(r.positions[0][0], 0, 1e-6); near(r.positions[12][0], L, 1e-6);
    // The most at an end, 4 F L / 27, comes with the load a third of the way along.
    share(r.spots[0].stress, (4 * F * L) / 27 / ((B * H * H) / 6), 0.06, r.text); eq(r.first.sharp, 'held');
    const from = Math.min(Math.abs(r.first.when[0] - L / 3), Math.abs(r.first.when[0] - (2 * L) / 3)); check(from < L / 12 + 1e-6, r.text);
    // The furthest move comes with it in the middle: F L^3 / 192 E I, and what shear adds.
    share(r.displacement.max, (F * L ** 3) / (16 * 210000 * B * H ** 3) + (0.6 * F * L) / (210000 * B * H), 0.03, 'the middle'); near(r.displacement.when[0], L / 2, 1e-6);
    // Each end bears all of it when it stands there.
    for (const e of r.reactions) near(e.most[2], F, 3, e.name);
    check(!/undefined|NaN/.test(r.text), r.text); near(r.worst.stress.max, Math.max(...r.asked), 0.01, 'one of the two positions that mirror each other');
});
test('one position is as strength has it, and what stays put stays', () => {
    const how = { material: 'steel', fix: ['<x', '>x'], loads: [{ on: '>z', force: [0, 0, -F], name: 'wheel' }, { on: '<z', force: [0, 0, 200], name: 'prop' }, { gravity: [0, 0, -9.81] }] };
    const r = moving(beam, how, { which: 'wheel', size: 5, radius: 1000, steps: 3 });
    // Spread so wide it is as even as it can be: half of what it is in the middle from anywhere on.
    const even = strength(beam, how, { size: 5, check: false, buckling: false }), middle = r.states[1].solver;
    share(middle.at([100, 0, 5]).move[2], even.at([100, 0, 5]).move[2], 0.01, 'the middle');
    near(r.reactions.reduce((s, e) => s + e.least[2], 0), F - 200 + (L * B * H * 7850e-9 * 9.81), 8, 'what the ends bear');
});
test('bricks say the same', () => {
    const o = { material: STEEL, radius: 10, steps: 4 }, a = moving(beam, HOLD, { ...o, solver: 'bricks', size: 5 }), b = moving(beam, HOLD, { ...o, solver: 'tetrahedra', size: 5 });
    share(a.displacement.max, b.displacement.max, 0.02, 'the furthest move'); share(a.safety, b.safety, 0.05, 'safety');
});
test('passage after passage', () => {
    const r = moving(beam, HOLD, { material: 'steel', size: 6, steps: 7 }), t = r.fatigue({ cycles: 2e6 }), once = r.worst.fatigue({ cycles: 2e6 });
    check(t.factor > 0 && t.factor <= once.factor * 1.02, `${t.factor} for the way, ${once.factor} for its worst place alone`); check(!/undefined|NaN/.test(t.text), t.text);
});
test('what cannot move is said', () => {
    throws(() => moving(beam, 'steel, held at the left end, 2 bar on the top'), /A force is wanted/);
    throws(() => moving(beam, 'steel, held at the left end, 9 N down on the top', { path: [[0, 0, 10], [0, 0, 400]], radius: 10 }), /touches nothing/);
    throws(() => moving(beam, 'steel, held at the left end, 9 N down on the top', { path: [[0, 0]] }), /two places/);
});
done('moving');
