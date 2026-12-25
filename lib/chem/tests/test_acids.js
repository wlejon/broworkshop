// pH by the whole equilibrium: against closed forms, against itself, and at the edges where shortcuts fail.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { buffer, formula, solution, titration } from '/lib/chem/index.js';
import { texToMathML } from '/lib/algebra/index.js';

const pH = (s, o) => { const r = solution(s, o); eq(r.check.status, 'proved', JSON.stringify(s)); return r.pH; };
const log = Math.log10;

test('strong acids and bases, and water between them', () => {
    near(pH({ HCl: 0.1 }), 1, 1e-6);
    near(pH({ NaOH: 0.01 }), 12, 1e-6);
    near(pH({ 'Ca(OH)2': 0.01 }), 14 + log(0.02), 1e-6);
    near(pH({ NaCl: 1 }), 7, 1e-6);
    near(pH({ H2O: 55 }), 7, 1e-6);
    // 1e-8 mol/L of HCl is no base: h = (c + sqrt(c^2 + 4 Kw)) / 2.
    near(pH({ HCl: 1e-8 }), -log((1e-8 + Math.sqrt(1e-16 + 4e-14)) / 2), 1e-6);
    near(pH({ HCl: 0.1, NaOH: 0.1 }), 7, 1e-6);
});
test('a weak acid is the root of its cubic', () => {
    for (const c of [1, 0.1, 1e-3, 1e-6]) {
        const r = solution({ CH3COOH: c }), h = r.h, K = Number((10 ** -4.756).toExponential(4));
        near((h ** 3 + K * h * h - (K * c + 1e-14) * h - 1e-14 * K) / (h ** 3), 0, 1e-5, `c = ${c}`);
    }
    near(pH({ 'acetic acid': '0.1 mol/L' }), 2.88, 0.01);
});
test('salts, amphoteric ions and several protons', () => {
    near(pH({ NaCH3COO: 0.1 }), 8.88, 0.01);
    near(pH({ NH4Cl: 0.1 }), 5.13, 0.01);
    near(pH({ NH3: 0.1 }), 11.12, 0.01);
    near(pH({ NaHCO3: 0.1 }), (6.35 + 10.33) / 2, 0.02);
    near(pH({ H2SO4: 0.01 }), 1.84, 0.02);
    near(pH({ NH4CH3COO: 0.1 }), 7, 0.01);
    near(pH({ 'Na2CO3.10H2O': 0.1 }), pH({ Na2CO3: 0.1 }), 1e-9);
    check(pH({ Na3PO4: 0.1 }) > 12, 'phosphate');
});
test('concentrations of all there is', () => {
    const r = solution({ Na2HPO4: 0.05, NaH2PO4: 0.05 }), all = (re) => r.species.filter((x) => re.test(x.formula.toText())).reduce((s, x) => s + x.c, 0);
    near(all(/PO4/), 0.1, 1e-9);
    near(r.species.reduce((s, x) => s + x.c * x.formula.charge, 0), 0, 1e-7);
    near(r.pH, 7.21, 0.02);
    near(r.ionicStrength, 0.2, 0.001);
    const steps = r.steps();
    check(steps.length > 5, 'steps');
    for (const s of steps) check(!texToMathML(s.tex, { recover: true }).errors.length, s.tex);
});
test('mass concentrations, own constants, single ions', () => {
    near(pH({ NaOH: '0.4 g/L' }), pH({ NaOH: 0.4 / formula('NaOH').weight.toNumber() }), 1e-6);
    near(pH({ C10H15N: 0.01 }, { acids: { 'C10H16N+': 9.9 } }), 14 - -log(Math.sqrt(0.01 * 10 ** -4.1)), 0.03);
    near(pH({ 'NH4+': 0.1 }), pH({ NH4Cl: 0.1 }), 1e-9);
    throws(() => solution({ C6H14: 0.1 }));
});
test('a buffer holds the pH it is made for', () => {
    for (const [name, want] of [['acetic acid', 5], ['phosphoric acid', 7.4], ['ammonia', 9], ['tris', 8]]) {
        const b = buffer(name, { pH: want, total: 0.1 });
        eq(b.check.status, 'proved', name);
        near(b.acid.c + b.base.c, 0.1, 1e-12);
    }
    near(log(buffer('acetic acid', { pH: 5, total: 0.1 }).ratio), 5 - 4.756, 0.001);
    throws(() => buffer('acetic acid', { pH: 11, total: 0.1 }));
});
test('titrations: the points of equivalence', () => {
    const weak = titration({ CH3COOH: 0.1 }, '25 mL', { NaOH: 0.1 });
    eq(weak.equivalence.length, 1);
    near(weak.equivalence[0].V, 0.025, 1e-12);
    near(weak.equivalence[0].pH, 8.73, 0.01);
    near(weak.at(0.0125).pH, 4.76, 0.01, 'half way it is the pKa');
    check(weak.points.every((p, i, l) => !i || p.pH >= l[i - 1].pH - 1e-9), 'the curve only rises');
    eq(titration({ H3PO4: 0.1 }, '25 mL', { NaOH: 0.1 }).equivalence.map((e) => Math.round(e.V * 1e6)), [25000, 50000]);
    eq(titration({ Na2CO3: 0.1 }, '10 mL', { HCl: 0.1 }).equivalence.map((e) => Math.round(e.V * 1e6)), [10000, 20000]);
    eq(titration({ H2SO4: 0.1 }, '10 mL', { NaOH: 0.1 }).equivalence.map((e) => Math.round(e.V * 1e6)), [20000]);
    throws(() => titration({ HCl: 0.1 }, '10 mL', { NH3: 0.1 }));
});
done('chem acids');
