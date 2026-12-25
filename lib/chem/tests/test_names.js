// Names read and given, SMILES written, R/S and E/Z, and reactions drawn as schemes.
import { check, eq, near, throws, test, done, shot } from '/lib/kit/test.js';
import { COMMON, KEPT } from '/lib/chem/nomen.js';
import { commonWith, drawingFaults, formula, handOf, molecule, moleculeCanvas, moleculeOf, moleculeSVG, nameOf, readScheme, sameMolecule, scheme, sideMarks, sideOf, smiles, toSMILES } from '/lib/chem/index.js';

/** Names that are given for a SMILES and read back to it. */
const BOTH = {
    C: 'methane', CC: 'ethane', 'CC(C)CC(C)(C)C': '2,2,4-trimethylpentane', 'CCC(CC)C(C)C': '3-ethyl-2-methylpentane', 'C=CC=C': 'buta-1,3-diene', 'C=CCC#C': 'pent-1-en-4-yne', 'CC(C)=C': '2-methylprop-1-ene',
    ClC: 'chloromethane', 'ClC(Cl)Cl': 'trichloromethane', 'ClCCl': 'dichloromethane', 'FC(F)(F)C(Cl)Br': '2-bromo-2-chloro-1,1,1-trifluoroethane', 'ClC=C': 'chloroethene', 'BrCC(C)C': '1-bromo-2-methylpropane',
    CO: 'methanol', CCO: 'ethanol', 'CC(C)O': 'propan-2-ol', 'OCC(O)CO': 'propane-1,2,3-triol', 'OCCCl': '2-chloroethan-1-ol', CCS: 'ethanethiol', 'CC(C)(C)O': '2-methylpropan-2-ol',
    'CC=O': 'acetaldehyde', 'CCC=O': 'propanal', 'CC(C)=O': 'propan-2-one', 'CC(=O)CC(C)=O': 'pentane-2,4-dione', 'O=C1CCCCC1': 'cyclohexanone', 'CC(=O)c1ccccc1': '1-phenylethan-1-one', 'O=C(c1ccccc1)c1ccccc1': 'diphenylmethanone',
    'OC=O': 'formic acid', 'CC(=O)O': 'acetic acid', 'CCC(=O)O': 'propanoic acid', 'OC(=O)CCC(=O)O': 'butanedioic acid', 'NCC(=O)O': 'aminoacetic acid', 'CC(O)C(=O)O': '2-hydroxypropanoic acid', 'OC(=O)CC(O)(CC(=O)O)C(=O)O': '2-hydroxypropane-1,2,3-tricarboxylic acid', 'C=CC(=O)O': 'prop-2-enoic acid', 'OC(=O)c1ccccc1': 'benzoic acid', 'OC(=O)C1CCCCC1': 'cyclohexanecarboxylic acid',
    'CC(=O)OCC': 'ethyl acetate', 'COC(=O)c1ccccc1O': 'methyl 2-hydroxybenzoate', 'COC(=O)CC(=O)OC': 'dimethyl propanedioate', 'CC(=O)OC(C)C': 'propan-2-yl acetate', 'CC(=O)Oc1ccccc1C(=O)O': '2-(acetyloxy)benzoic acid', 'CC(=O)OC(C)=O': 'acetic anhydride', 'CC(=O)Cl': 'acetyl chloride', 'O=C(Cl)c1ccccc1': 'benzoyl chloride',
    'CC(N)=O': 'acetamide', 'CN(C)C=O': 'N,N-dimethylformamide', 'CC(=O)Nc1ccc(O)cc1': 'N-(4-hydroxyphenyl)acetamide', 'CC#N': 'acetonitrile', 'N#Cc1ccccc1': 'benzonitrile', 'N#CCCCCC#N': 'hexanedinitrile',
    CN: 'methanamine', 'CCN(CC)CC': 'N,N-diethylethanamine', 'NCCCN': 'propane-1,3-diamine', 'Nc1ccccc1': 'aniline', 'CNc1ccccc1': 'N-methylaniline', 'CC(N)Cc1ccccc1': '1-phenylpropan-2-amine',
    'CCOCC': 'ethoxyethane', 'COC(C)(C)C': '2-methoxy-2-methylpropane', 'CSC': '(methylsulfanyl)methane',
    'Cc1ccccc1': 'toluene', 'Clc1ccc(Cl)cc1': '1,4-dichlorobenzene', 'Cc1ccc(cc1)[N+](=O)[O-]': '1-methyl-4-nitrobenzene', 'Oc1ccccc1': 'phenol', 'Oc1cccc(O)c1': 'benzene-1,3-diol', 'C=Cc1ccccc1': 'ethenylbenzene', 'Cc1ccc(cc1)S(=O)(=O)O': '4-methylbenzene-1-sulfonic acid', 'CC(C)Cc1ccc(cc1)C(C)C(=O)O': '2-[4-(2-methylpropyl)phenyl]propanoic acid',
    c1ccncc1: 'pyridine', 'OC(=O)c1cccnc1': 'pyridine-3-carboxylic acid', 'c1ccc2ccccc2c1': 'naphthalene', 'Oc1cccc2ccccc12': 'naphthalen-1-ol', 'Cc1ccco1': '2-methylfuran', 'NCCc1c[nH]c2ccc(O)cc12': '3-(2-aminoethyl)-1H-indol-5-ol', 'CN1CCCC1c1cccnc1': '3-(1-methylpyrrolidin-2-yl)pyridine', 'CC(=O)N1CCCCC1': '1-(piperidin-1-yl)ethan-1-one', 'O=C1CCCO1': 'oxolan-2-one',
    'C1CC2CC1CC2': 'bicyclo[2.2.1]heptane', 'CC1(C)C2CCC1(C)C(=O)C2': '1,7,7-trimethylbicyclo[2.2.1]heptan-2-one', 'NC12CC3CC(CC(C3)C1)C2': 'adamantan-1-amine', 'C1CCC2(C1)CCCCC2': 'spiro[4.5]decane', 'CC1CCCCC1O': '2-methylcyclohexan-1-ol', 'C1CC=CCC1': 'cyclohexene',
    'C/C=C/C(=O)O': '(2E)-but-2-enoic acid', 'CCCCCCCC/C=C\\CCCCCCCC(=O)O': '(9Z)-octadec-9-enoic acid', 'N[C@@H](C)C(=O)O': '(2S)-2-aminopropanoic acid', 'C[C@@H](O)CC': '(2R)-butan-2-ol',
};
test('SMILES written and read again', () => {
    for (const s of [...Object.keys(BOTH), 'C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C', 'CC1=C(C(CCC1)(C)C)/C=C/C(=C/C=C/C(=C/CO)/C)/C', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C', '[Na+].[O-]C(=O)C', '[13CH4]', 'c1ccccc1-c1ccccc1']) check(sameMolecule(smiles(s), smiles(toSMILES(smiles(s)))), `${s} became ${toSMILES(smiles(s))}`);
    check(sameMolecule(smiles('C1=CC=CC=C1C'), smiles('Cc1ccccc1')), 'Kekule and aromatic');
    check(!sameMolecule(smiles('N[C@@H](C)C(=O)O'), smiles('N[C@H](C)C(=O)O')), 'mirror images');
    check(sameMolecule(smiles('N[C@@H](C)C(=O)O'), smiles('N[C@H](C)C(=O)O'), { hands: false }));
    check(!sameMolecule(smiles('C/C=C/C'), smiles('C/C=C\\C')));
});
test('hands and sides', () => {
    const hands = (s) => { const m = smiles(s); return m.atoms.map((a) => handOf(m, a.i)).filter(Boolean).join(''); }, sides = (s) => { const m = smiles(s); return sideMarks(m).map((k) => sideOf(m, k)).join(''); };
    eq(hands('N[C@@H](C)C(=O)O'), 'S'); eq(hands('N[C@@H](CS)C(=O)O'), 'R', 'L-cysteine is R'); eq(hands('OC[C@@H](O)C=O'), 'R', 'D-glyceraldehyde');
    eq(hands('C[C@H](O)C'), '');
    eq(sides('F/C=C/F'), 'E'); eq(sides('Cl/C(F)=C/Br'), 'E'); eq(sides('F/C(Cl)=C/Br'), 'Z'); eq(sides('C/C=C\\C(=O)O'), 'Z');
});
for (const part of [0, 1, 2, 3]) test(`names given, ${part + 1} of 4`, () => {
    const wrong = [];
    Object.entries(BOTH).forEach(([s, name], i) => {
        if (i % 4 !== part) return;
        let got;
        try { got = nameOf(smiles(s)).name; } catch (e) { got = e.message; }
        if (got !== name) wrong.push(`${s}: ${got}, want ${name}`);
    });
    eq(wrong, []);
});
test('names read', () => {
    const wrong = [], as = (name, s) => { try { const m = moleculeOf(name); if (!sameMolecule(m, smiles(s))) wrong.push(`${name}: ${m}`); } catch (e) { wrong.push(`${name}: ${e.message}`); } };
    for (const [s, name] of Object.entries(BOTH)) as(name, s);
    for (const [name, s] of [['2-butanol', 'CCC(C)O'], ['4-methyl-2-pentanone', 'CC(C)CC(C)=O'], ['1,3-butadiene', 'C=CC=C'], ['Acetone', 'CC(C)=O'], ['butanone', 'CCC(C)=O'], ['tert-butyl alcohol', 'CC(C)(C)O'], ['methyl iodide', 'CI'], ['diethyl ether', 'CCOCC'], ['methyl ethyl ketone', 'CCC(C)=O'],
        ['trimethylamine', 'CN(C)C'], ['2-phenylethylamine', 'NCCc1ccccc1'], ['4-chlorobenzyl bromide', 'Clc1ccc(CBr)cc1'], ['diethyl malonate', 'CCOC(=O)CC(=O)OCC'], ['sodium benzoate', '[Na+].[O-]C(=O)c1ccccc1'], ['tetrahydrofuran', 'C1CCOC1'], ['trifluoroacetic acid', 'OC(=O)C(F)(F)F'],
        ['4-methylbenzenesulfonyl chloride', 'Cc1ccc(cc1)S(=O)(=O)Cl'], ['caffeine', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'], ['maleic acid', 'OC(=O)/C=C\\C(=O)O'], ['trans-but-2-ene', 'C/C=C/C'], ['3-methylbutyl acetate', 'CC(C)CCOC(C)=O'], ['n-butyl acetate', 'CCCCOC(C)=O'], ['hexachlorobenzene', 'Clc1c(Cl)c(Cl)c(Cl)c(Cl)c1Cl'], ['tetrachloroethene', 'ClC(Cl)=C(Cl)Cl']]) as(name, s);
    eq(wrong, []);
});
test('every common name stands for one molecule, and is found by its formula', () => {
    const wrong = [];
    for (const name of [...KEPT.map((k) => k.name), ...Object.keys(COMMON)]) try { moleculeOf(name); } catch (e) { wrong.push(`${name}: ${e.message}`); }
    eq(wrong, []);
    const found = commonWith(formula('C4H10O')).map((k) => k.name); check(found.includes('isobutanol') && found.includes('ether'), found.join()); eq(commonWith(formula('C2HCl3O')).map((k) => k.name), ['chloral']);
});
test('what is not certain is refused', () => {
    throws(() => moleculeOf('dichlorobenzene'), /more than one/); throws(() => moleculeOf('butanol'), /more than one/);
    for (const s of ['2-methylfoo', 'pentavalentane', '7-methylhexane', '2,2,2-trimethylpropane', 'ethanoate', '(2R)-propan-2-ol', '']) throws(() => moleculeOf(s), null, s);
    for (const s of ['[Na+].[Cl-]', '[13CH4]', 'C[Si](C)(C)C', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C', 'O[C@H]1CC[C@@H](C)CC1']) throws(() => nameOf(smiles(s)), null, s);
    eq(molecule('CCO').formula.hill, 'C2H6O'); eq(molecule('ethanol').formula.hill, 'C2H6O');
    throws(() => molecule('CCX'), /cannot stand/);
});
test('a scheme taken apart', () => {
    const [a, b, c] = readScheme('ethanol + 2 "O2" ->[Cu; heat][300 °C] CC=O as acetaldehyde (85%) + O <=>[[O-]] water');
    eq([a.parts.length, a.parts[1].times, a.parts[1].what.text], [2, '2', 'O2']);
    eq([b.arrow, b.parts.length, b.parts[0].label, b.parts[0].yields], [{ kind: '->', over: 'Cu; heat', under: '300 \u00b0C' }, 2, 'acetaldehyde', '85%']);
    eq([c.arrow.kind, c.arrow.over, c.parts.length], ['<=>', '[O-]', 1]);
    for (const s of ['CCO', 'CCO ->', '-> CCO', 'CCO + -> C', 'C ->[a C', '"O2 -> O']) throws(() => readScheme(s), null, s);
});
test('schemes drawn: over and under the arrow, within the width', () => {
    const SHOWN = ['salicylic acid as salicylic acid + acetic anhydride ->[H2SO4][85 °C, 15 min] aspirin as aspirin (82%) + acetic acid', 'cyclohexanol ->[Na2Cr2O7, H2SO4][H2O, 55 °C] cyclohexanone (70%) ->[NH2OH; HCl] ON=C1CCCCC1 as the oxime (91%) ->[H2SO4][Beckmann rearrangement, 120 °C] O=C1CCCCCN1 as caprolactam (88%)', '"N2" + 3 "H2" <=>[Fe][450 °C, 200 bar] 2 ammonia', 'camphor ->[NaBH4][MeOH, 0 °C] CC1(C)C2CCC1(C)C(O)C2 as isoborneol (95%)', '[O-]c1ccccc1 <-> O=C1C=C[CH-]C=C1'];
    const page = document.createElement('div');
    page.setAttribute('style', 'background: #fff; width: 900px');
    for (const s of SHOWN) {
        const d = scheme(s, { width: 880 });
        check(d.width <= 880, `${d.width} px wide: ${s}`);
        for (const x of d.shapes) for (const p of x.points || (x.a ? [x.a, x.b] : [[x.box ? x.box[0] : x.x, x.y]])) check(p[0] >= -1 && p[0] <= d.width + 1 && p[1] >= -1 && p[1] <= d.height + 1, `inside: ${s}`);
        check(drawingFaults(d).crossed < 16, `${drawingFaults(d).crossed} px of lines run through letters: ${s}`);
        const c = moleculeCanvas(d);
        c.setAttribute('style', 'display: block');
        page.append(c);
    }
    document.body.append(page); shot('schemes'); page.remove();
    const d = scheme(SHOWN[0]), text = (s) => d.shapes.find((x) => x.t === 'text' && x.s.includes(s)), shaft = d.shapes.find((x) => x.t === 'line' && x.bond === undefined && x.width === 1.5);
    check(text('SO').y < shaft.a[1] && text('85').y > shaft.a[1] && text('82%').y > shaft.a[1], 'reagents above, conditions and yields below');
    const tall = scheme(SHOWN[1], { width: 420 });
    check(tall.width <= 420 && tall.height > scheme(SHOWN[1], { width: 2000 }).height * 1.8, `${tall.width} x ${tall.height}`);
    check(moleculeSVG(d, 'aspirin').includes('<title>aspirin</title>'));
    near(d.steps.length, 2, 0);
});
done('chem names');
