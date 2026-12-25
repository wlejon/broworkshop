// Molecules drawn by hand, their files, their models in space, and preparations.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { Sketch, about, drawMolecule, formula, fromMolfile, handOf, inSpace, modelMolfile, molecule, prepare, sameMolecule, smiles, toMolfile, toSMILES } from '/lib/chem/index.js';

const WRITTEN = ['CCO', 'CC(=O)Oc1ccccc1C(=O)O', 'N[C@@H](C)C(=O)O', 'C/C=C/C', 'C/C=C\\C', 'OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O', 'C[N+](=O)[O-]', '[Na+].[O-]C(C)=O', 'C[C@@]12CC[C@@H](C1(C)C)CC2=O', '[13CH4]', 'c1ccc2ccccc2c1', 'CC(O)C(F)Cl'];
/** The same after everything is read from the drawing again. */
const redrawn = (s) => s.change(() => {}).molecule;

test('a drawing says what the molecule was: hydrogens, charges, hands, sides', () => {
    for (const s of WRITTEN) { const m = smiles(s), k = Sketch.of(m); eq(k.faults, [], s); check(sameMolecule(redrawn(k), m), `${s} came back as ${toSMILES(redrawn(k))}`); check(sameMolecule(Sketch.from(JSON.parse(JSON.stringify(k))).molecule, m), `${s} as data`); check(sameMolecule(k.clean().molecule, m), `${s} laid out anew`); }
    const caffeine = Sketch.of(molecule('caffeine')); eq(redrawn(caffeine).formula.hill, 'C8H10N4O2');
    check(!sameMolecule(Sketch.of(smiles(WRITTEN[2])).mirror().molecule, smiles(WRITTEN[2])), 'the mirror image is another');
    eq(about(Sketch.of(smiles('CC=CC')).change(() => {}).molecule).sides.map((x) => x.side), [''], 'a side that was not said stays open');
});
test('drawn from nothing', () => {
    let s = new Sketch().add(0, 0); eq(s.molecule.formula.hill, 'CH4');
    s = s.grow(0).grow(1, 'O'); eq(s.molecule.formula.hill, 'C2H6O'); near(Math.hypot(s.atoms[2].x - s.atoms[1].x, s.atoms[2].y - s.atoms[1].y), 1, 1e-9);
    s = s.setBond(1, { order: 2 }); check(sameMolecule(s.molecule, molecule('acetaldehyde')), s.molecule.source);
    const over = s.setBond(1, { order: 3 }); eq(over.faults.length, 1); check(/Oxygen 3 has 3 bonds/.test(over.faults[0].says), over.faults[0].says); eq(over.clean().faults.length, 1, 'laid out anew it is still wrong'); eq(Sketch.of(smiles('O=Cl(=O)(=O)O')).faults, [], 'perchloric acid'); check(sameMolecule(smiles(toSMILES(smiles('O=Cl(=O)(=O)O'))), smiles('O=Cl(=O)(=O)O')), 'written and read'); throws(() => smiles('CClC'), /Cl has 2 bonds/); eq(new Sketch().add(0, 0).grow(0, 'Cl', 3).faults.length, 1, 'no triple bond to chlorine');
    eq(s.setAtom(2, { el: 'N' }).molecule.formula.hill, 'C2H5N'); eq(new Sketch().add(0, 0, 'N').setAtom(0, { charge: 1 }).molecule.formula.hill, 'H4N'); eq(s.remove({ atoms: [0] }).molecule.formula.hill, 'CH2O');
    const benzene = new Sketch().ring(6, { x: 0, y: 0 }, true); check(sameMolecule(benzene.molecule, smiles('c1ccccc1')), 'benzene');
    const single = benzene.bonds.findIndex((b) => b.order === 1), twice = benzene.bonds.findIndex((b) => b.order === 2);
    for (const k of [single, twice]) check(sameMolecule(benzene.ring(6, { bond: k }, true).molecule, smiles('c1ccc2ccccc2c1')), `naphthalene on bond ${k}`);
    check(sameMolecule(new Sketch().add(0, 0).grow(0).ring(6, { atom: 1 }, true).molecule, smiles('Cc1ccccc1')), 'toluene'); eq(new Sketch().ring(5, { x: 0, y: 0 }).ring(6, { atom: 0 }).molecule.rings.length, 2);
    check(sameMolecule(Sketch.of(smiles('Cc1ccccc1')).attach(4, smiles('[N+](=O)[O-]')).molecule, smiles('Cc1ccc([N+](=O)[O-])cc1')), 'a group put on');
    const joined = new Sketch().add(0, 0).grow(0).add(3, 0).move([2], -3.1, 0, { merge: true }); eq([joined.size, joined.bonds.length], [2, 1]);
});
test('a wedge says a hand, and turned over the other one', () => {
    let s = Sketch.of(smiles('NC(C)C(=O)O')); eq(about(s.molecule).centres.map((c) => c.hand), ['']);
    const k = s.bonds.findIndex((b) => [b.a, b.b].includes(1) && [b.a, b.b].includes(2)), at = (w) => s.setBond(k, { wedge: w, turn: s.bonds[k].a !== 1 }).molecule, up = handOf(at('up'), 1), down = handOf(at('down'), 1);
    check(up && down && up !== down, `${up} ${down}`);
    const nothing = Sketch.of(smiles('CC(C)O')).setBond(0, { wedge: 'up', turn: true }); check(nothing.faults[0] && nothing.faults[0].mild, 'no centre'); eq(nothing.molecule.formula.hill, 'C3H8O');
});
test('drawn where it stands', () => { const s = Sketch.of(smiles('CCO')).move([2], 1, 1), d = s.draw({ bond: 40 }); near(d.atoms[2][0] - d.atoms[0][0], 40 * (s.atoms[2].x - s.atoms[0].x), 1e-6); near(d.atoms[2][1] - d.atoms[0][1], -40 * (s.atoms[2].y - s.atoms[0].y), 1e-6); check(drawMolecule(smiles('CCO')).shapes.length > 2, 'and without places'); });
test('molfiles there and back', () => {
    for (const s of WRITTEN) { const m = smiles(s), text = toMolfile(Sketch.of(m), { title: s }), back = fromMolfile(text); check(sameMolecule(back.molecule, m), `${s}: ${toSMILES(back.molecule)}\n${text}`); }
    const lines = toMolfile(Sketch.of(smiles('C[N+](=O)[O-]'))).split('\n'); eq(lines[3], '  4  3  0  0  0  0  0  0  0  0999 V2000'); eq(lines[4].length, 69); check(/^M  CHG  2 /.test(lines[11]), lines[11]);
    check(sameMolecule(fromMolfile(modelMolfile(inSpace(smiles('CCO')), smiles('CCO'))).molecule, smiles('CCO')), 'from the model');
    throws(() => fromMolfile('hello'), /no molfile/); throws(() => fromMolfile('\n\n\n  1  0  0     0  0            999 V3000'), /V2000/); throws(() => toMolfile(new Sketch().add(0, 0, 'O').grow(0, 'C', 3)), /bonds/);
});
test('in space: lengths, angles, flat rings, chairs, hands and sides', () => {
    const at = (t, i) => t.atoms[i].at, d = (t, i, j) => Math.hypot(...at(t, i).map((v, k) => v - at(t, j)[k])), angle = (t, i, j, k) => { const u = at(t, i).map((v, c) => v - at(t, j)[c]), w = at(t, k).map((v, c) => v - at(t, j)[c]); return Math.acos((u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / Math.hypot(...u) / Math.hypot(...w)) * 180 / Math.PI; };
    /** How far the atoms stand from a plane through the first three. */
    const off = (t, list) => { const [p, q, r] = list.map((i) => at(t, i)), u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); return Math.max(...list.map((i) => Math.abs(at(t, i).reduce((s, v, k) => s + (v - p[k]) * n[k], 0) / l))); };
    const methane = inSpace(smiles('C')); eq(methane.atoms.length, 5); near(d(methane, 0, 1), 1.09, 0.03); near(angle(methane, 1, 0, 2), 109.5, 1.5);
    const benzene = inSpace(smiles('c1ccccc1')); near(d(benzene, 0, 1), 1.39, 0.03); check(off(benzene, [0, 2, 4, 1, 3, 5, 6, 9]) < 0.06, `benzene is off its plane by ${off(benzene, [0, 2, 4, 1, 3, 5, 6, 9])}`);
    const chair = inSpace(smiles('C1CCCCC1')); check(off(chair, [0, 2, 4, 1, 3, 5]) > 0.35, 'cyclohexane is no flat ring'); near(d(chair, 0, 3), 2.95, 0.15, 'across the chair');
    near(angle(inSpace(smiles('CC#N')), 0, 1, 2), 180, 3); near(angle(inSpace(smiles('C1CC1')), 0, 1, 2), 60, 2); near(d(inSpace(smiles('CC=O')), 1, 2), 1.23, 0.03);
    near(d(inSpace(smiles('C/C=C/C')), 0, 3), 3.9, 0.2); near(d(inSpace(smiles('C/C=C\\C')), 0, 3), 3.05, 0.25);
    for (const s of [...WRITTEN, 'CN1CC[C@]23[C@H]4[C@H]1Cc5c2c(c(cc5)O)O[C@H]3[C@H](C=C4)O', 'C1C2CC3CC1CC(C2)C3', 'c1cc2ccc3cccc4ccc(c1)c2c34', 'C[S@](=O)c1ccccc1', 'O=P(O)(O)O', 'CC(C)(C)C(C)(C)C']) {
        const m = smiles(s), t = inSpace(m); check(t.fair, `${s}: ${t.why}`); eq(t.atoms.length, m.atoms.length + m.atoms.reduce((n, a) => n + a.h, 0), s);
        for (const c of m.atoms) if (c.turn && c.order.length === 4) { const [p, a, b, e] = c.order.map((x) => at(t, x < 0 ? t.atoms.findIndex((q, i) => i >= m.atoms.length && q.of === c.i) : x)), u = a.map((v, i) => v - p[i]), v = b.map((x, i) => x - p[i]), w = e.map((x, i) => x - p[i]); check((u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]) < 0) === (c.turn === '@'), `${s}: the hand of atom ${c.i}`); }
    }
});
test('what is read off a structure', () => {
    const a = about(molecule('aspirin')); eq([a.formula.hill, a.unsaturation, a.donors, a.acceptors, a.turning], ['C9H8O4', 6, 1, 4, 3]); near(a.exact, 180.0423, 1e-3); eq(a.acidity.map((x) => [x.what, x.kind]), [['carboxylic acid', 'acid']]);
    eq(about(smiles('N[C@@H](C)C(=O)O')).centres.map((c) => c.hand), ['S']); eq(about(smiles('CC(O)CC')).centres.map((c) => c.hand), ['']); eq(about(smiles('C/C=C/C')).sides.map((s) => s.side), ['E']); eq(about(smiles('[Na+].[Cl-]')).unsaturation, null);
});
test('a preparation: balanced, what runs out, what is left, the yield', () => {
    const r = prepare('salicylic acid + acetic anhydride -> aspirin + acetic acid', { 'salicylic acid': '5 g', 'acetic anhydride': '8 mL', aspirin: '5.2 g' });
    eq(r.check.status, 'proved'); eq(r.limiting, ['salicylic acid']); near(r.parts[0].mol, 5 / 138.12, 1e-4); near(r.parts[1].before, 8 * 1.08 / 102.09, 1e-3); near(r.parts[2].grams, 6.52, 0.02); near(r.yield.part, 0.797, 0.01); check(r.notes.some((n) => /1\.08 g\/mL/.test(n)), r.notes.join()); check(r.work().length > 4, 'steps');
    const w = prepare('ethanol + acetic acid ->[H2SO4] ethyl acetate'); eq(w.parts.map((p) => p.name), ['ethanol', 'acetic acid', 'ethyl acetate', 'water']); check(/Water was added/.test(w.notes[0]), w.notes[0]); eq(w.parts.map((p) => p.mol), [null, null, null, null]);
    const back = prepare('ethanol + acetic acid -> ethyl acetate + water', { 'ethyl acetate': '10 g' }, { at: 0.5 }); near(back.parts[0].grams, 2 * 10 * 46.07 / 88.11, 0.02);
    const f = prepare('Fe + O2 -> Fe2O3', { Fe: '10 g' }); eq(f.parts.map((p) => p.n), [4, 3, 2]); near(f.parts[2].grams, 14.3, 0.02); eq(prepare('ethanol + O2 -> acetic acid').parts.map((p) => p.formula.same(formula('H2O'))), [false, false, false, true]);
    throws(() => prepare('ethanol -> benzene'), /does not balance/); throws(() => prepare('ethanol + acetic acid -> ethyl acetate + water', { methane: '1 g' }), /not in the reaction/); throws(() => prepare('phenol + Br2 -> 2,4,6-tribromophenol + HBr', { phenol: '3 mL' }), /density/); throws(() => prepare('propan-1-ol -> propan-2-ol', { 'propan-1-ol': '1 g' }), /told apart/);
});
done('chem sketch');
