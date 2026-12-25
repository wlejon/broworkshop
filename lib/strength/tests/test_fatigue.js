// Loads that repeat, against the formulas by hand.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { strength } from '/lib/strength/index.js';

const { cad } = bro, share = (a, b, part, what) => near(a / b, 1, part, `${what}: ${a} for ${b}`);
// A bar 10 by 10 mm, pulled with 100 N/mm2 all through.
const M = { E: 200000, nu: 0, yield: 500, density: 7850, tensile: 600, endurance: { stress: 300, cycles: 1e6, forever: true } }, plain = { finish: 'polished', survival: 0.5, notch: 1 };
const pulled = (stress, more = {}) => strength(cad.box(10, 10, 60, { name: 'bar' }), { material: { ...M, ...more }, fix: '<z', loads: [{ on: '>z', force: [0, 0, 100 * stress] }], check: false, buckling: false });
const END = 300 * 1.24 * 10 ** -0.107, SLOPE = Math.log(540 / END) / Math.log(1e3);

test('to and fro, over the endurance and under it', () => {
    const r = pulled(400).fatigue({ cycles: 1e4, from: -1, to: 1, ...plain });
    share(r.life, 1e3 * (540 / 400) ** (1 / SLOPE), 0.03, 'life'); near(r.first.swings[0].amplitude, 400, 1); near(r.first.swings[0].mean, 0, 1e-3);
    // Ten thousand times it bears 540 (10)^-slope.
    share(r.factor, (540 * 10 ** -SLOPE) / 400, 0.01, 'factor');
    const low = pulled(200).fatigue({ cycles: 1e9, from: -1, to: 1, ...plain });
    eq(low.life, Infinity); share(low.factor, END / 200, 0.01, 'factor'); check(/for ever/.test(low.text), low.text);
});
test('a pull that comes and goes counts what it swings about', () => {
    const r = pulled(300).fatigue({ cycles: 1e7, ...plain });
    // a = m = 150: the factor c with 150 c / (1 - 150 c / 600) = END.
    share(r.factor, END / (150 * (1 + END / 600)), 0.01, 'factor');
    // Pressed instead of pulled, only the swing counts.
    share(pulled(-300).fatigue({ cycles: 1e7, ...plain }).factor, END / 150, 0.01, 'pressed');
});
test('cycles of two kinds add up', () => {
    const s = pulled(400), one = s.fatigue({ cycles: 1e4, from: -1, to: 1, ...plain }), two = s.fatigue({ blocks: [{ from: -1, to: 1, cycles: 1e4 }, { from: -0.9, to: 0.9, cycles: 1e4 }], ...plain });
    share(two.damage, 1e4 / (1e3 * (540 / 400) ** (1 / SLOPE)) + 1e4 / (1e3 * (540 / 360) ** (1 / SLOPE)), 0.03, 'damage'); check(two.damage > one.damage && two.factor < one.factor, two.text);
    // Under the endurance they harm once others go above it, and not alone.
    const small = { from: -0.5, to: 0.5, cycles: 1e8 };
    eq(s.fatigue({ blocks: [small], ...plain }).damage, 0); check(s.fatigue({ blocks: [{ from: -1, to: 1, cycles: 1e4 }, small], ...plain }).damage > 1.05 * one.damage, 'the small ones add to it');
});
test('finish, certainty and a rim take their share', () => {
    const s = pulled(200), o = { cycles: 1e9, from: -1, to: 1 }, best = s.fatigue({ ...o, ...plain }).factor;
    share(s.fatigue({ ...o, ...plain, finish: 'machined' }).factor, best * 4.51 * 600 ** -0.265, 0.01, 'machined');
    share(s.fatigue({ ...o, ...plain, survival: 0.99 }).factor, best * 0.814, 0.01, 'survival');
    const rim = s.fatigue({ ...o, ...plain, notch: 2 });
    share(rim.factor, best / 2, 0.02, 'the rim'); eq(rim.first.sharp, 'held'); check(!/undefined|NaN/.test(rim.text), rim.text);
});
test('what is not known is said', () => {
    throws(() => strength(cad.box(10, 10, 60), { material: 'PLA', fix: '<z', loads: [{ on: '>z', force: [0, 0, 10] }], check: false }).fatigue({ cycles: 1e6 }), /no endurance is known of PLA/);
    throws(() => pulled(100).fatigue({}), /wants cycles/);
    throws(() => pulled(100).fatigue({ cycles: 10, surface: 'rough' }), /no option 'surface'/);
});
done('fatigue');
