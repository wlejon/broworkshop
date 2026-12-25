// Formulas, equations and amounts.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { balance, digits, empirical, formula, fromCounts, molesOf, oxidationStates, react } from '/lib/chem/index.js';
import { texToMathML } from '/lib/algebra/index.js';

const said = (f) => { try { f(); } catch (error) { return error.reason || String(error); } return ''; };
const stepsHold = (steps, what) => { check(steps.length > 1, `${what}: steps`); for (const s of steps) { check(!texToMathML(s.tex, { recover: true }).errors.length, `${what}: ${s.tex} is no TeX`); check(!s.check || s.check.status !== 'refuted', `${what}: ${s.why}`); } };

test('charges as people write them', () => {
    for (const [text, plain, z] of [['Fe3+', 'Fe^3+', 3], ['Na+', 'Na^+', 1], ['NO3-', 'NO3^-', -1], ['SO42-', 'SO4^2-', -2], ['SO4^2-', 'SO4^2-', -2], ['SO4 2-', 'SO4^2-', -2], ['NH4+', 'NH4^+', 1], ['Cr2O72-', 'Cr2O7^2-', -2], ['[Fe(CN)6]4-', '[Fe(CN)6]^4-', -4], ['Hg22+', 'Hg2^2+', 2], ['Cl-', 'Cl^-', -1], ['I3-', 'I3^-', -1], ['Zn(OH)42-', 'Zn(OH)4^2-', -2], ['PO₄³⁻', 'PO4^3-', -3], ['Al(OH)4-', 'Al(OH)4^-', -1], ['H3O+', 'H3O^+', 1], ['CH3COO-', 'CH3COO^-', -1], ['e-', 'e^-', -1]]) {
        const f = formula(text);
        eq([f.toText(), f.charge], [plain, z], text);
        eq(formula(f.toText()).toText(), plain, `${text} again`);
    }
});
test('hydrates, isotopes, brackets, states', () => {
    eq(formula('CuSO4.5H2O').hill, 'CuH10O9S');
    eq(formula('CuSO4·5H2O').toString(), 'CuSO₄·5H₂O');
    eq(formula('CaSO4·0.5H2O').count('H'), 1);
    eq(formula('Ca3(PO4)2').hill, 'Ca3O8P2');
    eq([formula('D2O').count('H'), formula('D2O').toText()], [2, 'D2O']);
    near(formula('D2O').weight.toNumber(), 20.0272, 1e-3);
    eq(formula('[13C]H4').toString(), '¹³CH₄');
    eq([formula('NaCl(aq)').state, formula('NaCl(aq)').hill], ['aq', 'ClNa']);
    eq(formula('SO4^2-').toHTML(), 'SO<sub>4</sub><sup>2−</sup>');
    eq(fromCounts({ H: 6, O: 1, C: 2 }).toText(), 'C2H6O');
    check(!texToMathML(formula('[13C]H3COO^-').toTex(), { recover: true }).errors.length, 'TeX');
});
test('what is wrong is said, and where', () => {
    check(said(() => formula('Xy2')).includes('no element Xy'), said(() => formula('Xy2')));
    check(said(() => formula('Ca(OH')).includes('missing'), 'bracket');
    check(said(() => formula('h2o')).includes('capital'), 'small letter');
    throws(() => formula('H0'));
    throws(() => formula(''));
});
test('molar masses and what is in them', () => {
    near(formula('H2O').weight.toNumber(), 18.015, 1e-9);
    near(formula('C6H12O6').weight.toNumber(), 180.156, 1e-9);
    near(formula('CuSO4.5H2O').weight.toNumber(), 249.677, 5e-3);
    near(formula('Fe2O3').composition.Fe, 0.69943, 1e-4);
    near(formula('NaCl').molarMass.toNumber('g/mol'), 58.44, 1e-9);
    check(formula('PuO2').rough && !formula('UO2').rough, 'mass numbers are marked');
});
test('oxidation states', () => {
    for (const [f, want] of [['KMnO4', { K: 1, O: -2, Mn: 7 }], ['Cr2O7^2-', { O: -2, Cr: 6 }], ['H2O2', { H: 1, O: -1 }], ['NaH', { Na: 1, H: -1 }], ['Fe2(SO4)3', { O: -2, S: 6, Fe: 3 }], ['OF2', { F: -1, O: 2 }], ['CuSO4.5H2O', { H: 1, O: -2, S: 6, Cu: 2 }], ['NH4^+', { H: 1, N: -3 }], ['O2', { O: 0 }]]) eq(oxidationStates(f), want, f);
    near(oxidationStates('Fe3O4').Fe, 8 / 3, 1e-12);
});
test('equations balanced, atoms and charge', () => {
    for (const [text, want] of [
        ['H2 + O2 -> H2O', '2 H2 + O2 -> 2 H2O'],
        ['C3H8 + O2 -> CO2 + H2O', 'C3H8 + 5 O2 -> 3 CO2 + 4 H2O'],
        ['Fe + O2 = Fe2O3', '4 Fe + 3 O2 -> 2 Fe2O3'],
        ['KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2', '2 KMnO4 + 16 HCl -> 2 KCl + 2 MnCl2 + 8 H2O + 5 Cl2'],
        ['MnO4- + Fe2+ + H+ -> Mn2+ + Fe3+ + H2O', 'MnO4^- + 5 Fe^2+ + 8 H^+ -> Mn^2+ + 5 Fe^3+ + 4 H2O'],
        ['K4Fe(CN)6 + H2SO4 + H2O -> K2SO4 + FeSO4 + (NH4)2SO4 + CO', 'K4Fe(CN)6 + 6 H2SO4 + 6 H2O -> 2 K2SO4 + FeSO4 + 3 (NH4)2SO4 + 6 CO'],
        ['Cu2+ + e- -> Cu', 'Cu^2+ + 2 e^- -> Cu'],
        ['CuSO4.5H2O -> CuSO4 + H2O', 'CuSO4·5H2O -> CuSO4 + 5 H2O'],
        ['N2 + H2 <=> NH3', 'N2 + 3 H2 <=> 2 NH3'],
    ]) { const b = balance(text); eq(b.value.toText(), want); eq(b.check.status, 'proved', text); stepsHold(b.steps(), text); }
});
test('water and H+ or OH- where a medium is given', () => {
    eq(balance('Cr2O7^2- + SO3^2- -> Cr^3+ + SO4^2-', { medium: 'acid' }).value.toText(), 'Cr2O7^2- + 3 SO3^2- + 8 H^+ -> 2 Cr^3+ + 3 SO4^2- + 4 H2O');
    const b = balance('MnO4^- + I^- -> MnO2 + I2', { medium: 'base' }).value;
    eq([b.coefficient('MnO4^-'), b.coefficient('I^-'), b.coefficient('OH^-'), b.coefficient('H2O')], [-2, -6, 8, -4]);
});
test('why there is no balance, or more than one', () => {
    check(said(() => balance('H2 -> NaCl')).includes('one side only'), said(() => balance('H2 -> NaCl')));
    check(said(() => balance('H2O -> H2 + O2 + H2O2')) === '', 'more than one way is no error');
    check(said(() => balance('Fe2+ -> Fe3+')).includes('charge'), 'charge');
    check(said(() => balance('H2 + N2 -> NH3 + He')).includes('He'), 'He');
    throws(() => balance('H2 + O2'));
    const two = balance('C + O2 -> CO + CO2');
    eq(two.value, null);
    eq(two.ways.map((r) => r.toText()).sort(), ['2 C + O2 -> 2 CO', 'C + O2 -> CO2']);
    // Aspirin and acetic acid: the numbers with everything in it are smaller than those of any part of it.
    const one = balance('C7H6O3 + C4H6O3 -> C9H8O4 + C2H4O2');
    eq(one.value.toText(), 'C7H6O3 + C4H6O3 -> C9H8O4 + C2H4O2'); eq([one.check.status, one.ways.length > 1], ['proved', true]); stepsHold(one.steps(), 'aspirin');
    eq(balance('KMnO4 + H2O2 + H2SO4 -> K2SO4 + MnSO4 + H2O + O2').value, null, 'peroxide also falls apart by itself');
});
test('which atoms give electrons', () => {
    eq(balance('MnO4- + Fe2+ + H+ -> Mn2+ + Fe3+ + H2O').value.redox.map((r) => [r.element, r.lost]), [['Mn', -5], ['Fe', 1]]);
    eq(balance('HCl + NaOH -> NaCl + H2O').value.redox, []);
});
test('the limiting reagent, what is left, and the yield', () => {
    const r = react('Al + Fe2O3 -> Al2O3 + Fe', { Al: '10 g', Fe2O3: '30 g' }), row = (f) => r.rows.find((x) => x.formula.hill === f);
    eq(r.limiting.map((f) => f.toText()), ['Al']);
    // 10 / 26.982 mol of Al, as much iron.
    near(row('Fe').grams.toNumber(), 10 / 26.982 * 55.845, 1e-9);
    near(row('Fe2O3').leftGrams.toNumber(), 30 - 5 / 26.982 * formula('Fe2O3').weight.toNumber(), 1e-9);
    eq(r.check.status, 'proved');
    stepsHold(r.steps(), 'thermite');
    const y = react('N2 + H2 -> NH3', { N2: '28.014 g', NH3: '17.031 g' });
    near(y.yield[0].part.toNumber(), 0.5, 1e-9);
    const need = react('CaCO3 -> CaO + CO2', { CaO: '1 kg' });
    near(need.rows[0].grams.toNumber(), 1000 * formula('CaCO3').weight.toNumber() / formula('CaO').weight.toNumber(), 1e-6);
});
test('solutions and gases', () => {
    near(molesOf('NaOH', '25 mL of 0.1 mol/L').n.toNumber(), 0.0025, 1e-12);
    near(molesOf('NaOH', '25 mL of 0.1 M').n.toNumber(), 0.0025, 1e-12);
    near(molesOf('O2', '24.789570 L', { T: '298.15 K', p: '1 bar' }).n.toNumber(), 1, 1e-6);
    near(molesOf('O2', '22.413970 L', { T: '0 degC', p: '1 atm' }).n.toNumber(), 1, 1e-6);
    throws(() => molesOf('O2', '1 L'));
    throws(() => molesOf('O2', '3 m/s'));
    eq([digits(0.0001234), digits(12.3456), digits(0)], ['1.234e-4', '12.35', '0']);
});
test('formulas from an analysis', () => {
    const r = empirical({ C: 40.0, H: 6.71, O: 53.29 }, 180.16);
    eq([r.value.toText(), r.molecular.toText()], ['CH2O', 'C6H12O6']);
    eq(empirical({ Fe: 72.36, O: 27.64 }).value.toText(), 'Fe3O4');
    eq(empirical({ C: 60.0, H: 4.48, O: 35.52 }, '180.16 g/mol').molecular.toText(), 'C9H8O4');
    stepsHold(r.steps(), 'sugar');
});
done('chem formulas');
