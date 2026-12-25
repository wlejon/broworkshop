// Molecules: SMILES read, groups named, and drawings that hold what a chemist looks for.
import { check, eq, near, throws, test, done, shot } from '/lib/kit/test.js';
import { drawMolecule, drawingFaults, functionalGroups, layoutFaults, moleculeCanvas, moleculeSVG, place, sideMarks, smiles, wedgesOf } from '/lib/chem/index.js';

const names = (s) => functionalGroups(smiles(s)).map((g) => g.name).sort();
const KNOWN = {
    aspirin: ['CC(=O)Oc1ccccc1C(=O)O', 'C9H8O4'], caffeine: ['Cn1cnc2c1c(=O)n(C)c(=O)n2C', 'C8H10N4O2'], ibuprofen: ['CC(C)Cc1ccc(cc1)C(C)C(=O)O', 'C13H18O2'],
    glucose: ['OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O', 'C6H12O6'], cholesterol: ['C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C', 'C27H46O'],
    penicillin: ['CC1(C)SC2C(NC(=O)Cc3ccccc3)C(=O)N2C1C(=O)O', 'C16H18N2O4S'], pyrene: ['c1cc2ccc3cccc4ccc(c1)c2c34', 'C16H10'], tryptophan: ['NC(Cc1c[nH]c2ccccc12)C(=O)O', 'C11H12N2O2'],
    paracetamol: ['CC(=O)Nc1ccc(O)cc1', 'C8H9NO2'], retinol: ['CC1=C(C(CCC1)(C)C)/C=C/C(=C/C=C/C(=C/CO)/C)/C', 'C20H30O'], spiro: ['C1CCC2(C1)CCCCC2', 'C10H18'], atp: ['Nc1ncnc2c1ncn2C1OC(COP(=O)(O)OP(=O)(O)OP(=O)(O)O)C(O)C1O', 'C10H16N5O13P3'],
};
const BRIDGED = { camphor: ['CC1(C)C2CCC1(C)C(=O)C2', 'C10H16O'], norbornane: ['C1CC2CC1CC2', 'C7H12'], adamantane: ['C1C2CC3CC1CC(C2)C3', 'C10H16'], cubane: ['C12C3C4C1C5C2C3C45', 'C8H8'], morphine: ['CN1CCC23C4C1Cc5c2c(c(cc5)O)OC3C(C=C4)O', 'C17H19NO3'] };

test('atoms, hydrogens and formulas', () => {
    for (const [name, [s, f]] of Object.entries({ ...KNOWN, ...BRIDGED })) eq(smiles(s).formula.hill, f, name);
    eq(smiles('[NH4+].[Cl-]').pieces.length, 2);
    eq(smiles('[Na+].[O-]C(=O)C').charge, 0);
    eq(smiles('[13CH4]').formula.toText(), '[13C]H4');
    eq(smiles('C%10CCCCC%10').rings.length, 1);
});
test('rings', () => {
    const sizes = (s) => smiles(s).rings.map((r) => r.length).sort();
    eq(sizes(KNOWN.pyrene[0]), [6, 6, 6, 6]);
    eq(sizes(KNOWN.cholesterol[0]), [5, 6, 6, 6]);
    eq(sizes(BRIDGED.norbornane[0]), [5, 5]);
    eq(sizes(BRIDGED.cubane[0]), [4, 4, 4, 4, 4]);
    eq(sizes('CCO'), []);
});
test('aromatic rings get double bonds that alternate', () => {
    for (const s of ['c1ccccc1', KNOWN.pyrene[0], KNOWN.caffeine[0], 'c1ccc2[nH]ccc2c1', 'c1ccsc1', '[O-][n+]1ccccc1', 'c1ccccc1-c1ccccc1', 'c1ccccc1c1ccccc1']) {
        const m = smiles(s);
        for (const a of m.atoms) if (a.aromatic && a.el === 'C') eq(m.near[a.i].reduce((t, n) => t + n.bond.order, 0) + a.h, 4, s);
    }
    eq(smiles('c1ccccc1').bonds.filter((b) => b.order === 2).length, 3);
    throws(() => smiles('c1cccn1'), /\[nH\]/, 'pyrrole needs [nH]');
});
test('what is wrong in a SMILES is said', () => {
    for (const s of ['', 'C(', 'C)', 'C1CC', 'C=', 'Xx', '[C', 'C(C)(C)(C)(C)C', 'C%1', 'C==C', '=C']) throws(() => smiles(s), null, `"${s}"`);
});
test('functional groups', () => {
    eq(names(KNOWN.aspirin[0]), ['benzene ring', 'carboxylic acid', 'ester']);
    eq(names(KNOWN.paracetamol[0]), ['amide', 'benzene ring', 'phenol']);
    eq(names(KNOWN.penicillin[0]), ['amide', 'benzene ring', 'carboxylic acid', 'lactam', 'sulfide']);
    eq(names(KNOWN.tryptophan[0]), ['benzene ring', 'carboxylic acid', 'primary amine', 'pyrrole ring']);
    eq(names('CCO'), ['primary alcohol']); eq(names('CC(C)O'), ['secondary alcohol']); eq(names('CC(C)(C)O'), ['tertiary alcohol']);
    eq(names('CC=O'), ['aldehyde']); eq(names('CC(C)=O'), ['ketone']); eq(names('CC(=O)OC(C)=O'), ['anhydride']); eq(names('CC(=O)Cl'), ['acyl chloride']);
    eq(names('O=C1CCCO1'), ['lactone']); eq(names('NC(N)=O'), ['urea']); eq(names('COC(=O)N'), ['carbamate']); eq(names('C1CO1'), ['epoxide']); eq(names('CCOCC'), ['ether']);
    eq(names('CC#N'), ['nitrile']); eq(names('C[N+](=O)[O-]'), ['nitro group']); eq(names('CS(=O)(=O)N'), ['sulfonamide']); eq(names('CSSC'), ['disulfide']); eq(names('CS'), ['thiol']);
    eq(names('C[N+](C)(C)C'), ['quaternary ammonium']); eq(names('Nc1ccccc1'), ['benzene ring', 'primary aromatic amine']); eq(names('CC=NO'), ['oxime']); eq(names('COC(C)OC'), ['acetal']);
    eq(names('C=CC#C'), ['alkene', 'alkyne']); eq(names('Clc1ccccn1'), ['aryl chloride', 'pyridine ring']); eq(names('O'), []);
});
test('rings are placed well: bonds of one length, nothing on top of anything', () => {
    for (const [name, [s]] of Object.entries(KNOWN)) { const m = smiles(s), f = layoutFaults(m, place(m)); eq([f.close, f.crossed], [0, 0], name); near(f.uneven, 0, 1e-6, name); }
    for (const s of ['c1ccccc1', 'C1CCCC1']) {
        const m = smiles(s), p = place(m), n = p.length, c = [0, 1].map((k) => p.reduce((t, q) => t + q[k], 0) / n);
        for (const q of p) near(Math.hypot(q[0] - c[0], q[1] - c[1]), 0.5 / Math.sin(Math.PI / n), 1e-9, `${s} is regular`);
    }
});
test('bridged rings keep their atoms apart', () => {
    for (const [name, [s]] of Object.entries(BRIDGED)) { const m = smiles(s), f = layoutFaults(m, place(m)); eq(f.close, 0, name); check(f.uneven < 0.5, `${name}: a bond is off by ${f.uneven}`); }
});
test('known cages stand in perspective, with the hands they are written with', () => {
    const lines = (s) => { const m = smiles(s), d = drawMolecule(m), n = new Map(); for (const x of d.shapes) if (x.t === 'line') n.set(x.bond, (n.get(x.bond) || 0) + 1); return [...n.values()].filter((k) => k > 1).length; };
    for (const [name, s, broken] of [['norbornane', BRIDGED.norbornane[0], 1], ['bicyclooctane', 'C1CC2CCC1CC2', 1], ['tropane', 'C1CC2CCC(C1)N2', 1], ['adamantane', BRIDGED.adamantane[0], 1], ['cubane', BRIDGED.cubane[0], 2]]) {
        check(place(smiles(s)).depth.length > 0, `${name} has a depth`);
        eq(lines(s), broken, `${name}: bonds that pass behind another`);
    }
    const camphor = smiles(BRIDGED.camphor[0]), p = place(camphor), f = layoutFaults(camphor, p);
    eq([f.close, f.crossed], [0, 1], 'camphor');
    // Both bridgeheads are told by the picture alone, which turns the other way round for the mirror image.
    const one = smiles('C[C@@]12CC[C@@H](C1(C)C)CC2=O'), other = smiles('C[C@]12CC[C@H](C1(C)C)CC2=O');
    const way = (m) => { const q = place(m), v = m.near[1].map((n) => n.to).filter((i) => i !== 0).map((i) => [q[i][0] - q[1][0], q[i][1] - q[1][1], q.depth[i] - q.depth[1]]); return Math.sign(v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) - v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])); };
    eq([place(one).told.size, wedgesOf(one, place(one)).size, place(other).told.size], [2, 0, 2]);
    eq(way(one), -way(other));
});
test('sides of double bonds', () => {
    const same = (s) => { const m = smiles(s), pos = place(m); return sideMarks(m).map((k) => { const [a, b, x, y] = [k.a, k.b, k.x, k.y].map((i) => pos[i]), side = (p) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); eq(side(x) === side(y), k.same, s); return k.same; }); };
    eq(same('F/C=C/F'), [false]); eq(same('F/C=C\\F'), [true]); eq(same('C(/F)=C/F'), [true]);
    eq(same('CCCC/C=C\\CCCCCCCC(=O)O'), [true]);
});
test('hands: one molecule written two ways, and its mirror image', () => {
    // The hand as drawn: the turn of the three heaviest neighbours seen with the wedge toward the eye.
    const hand = (s) => {
        const m = smiles(s), pos = place(m), c = m.atoms.find((a) => a.turn), [[bond, w]] = [...wedgesOf(m, pos)], z = (i) => (m.bond(c.i, i).i === bond ? (w.up ? 1 : -1) : 0);
        const rank = (i) => ({ N: 3, C: m.near[i].length > 1 ? 2 : 1 }[m.atoms[i].el]), l = m.near[c.i].map((n) => n.to).sort((a, b) => rank(b) - rank(a)), v = l.map((i) => [pos[i][0] - pos[c.i][0], pos[i][1] - pos[c.i][1], z(i)]);
        return Math.sign(v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) - v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0]));
    };
    const L = hand('N[C@@H](C)C(=O)O');
    // L-alanine is S: amine, acid, methyl go against the clock seen from opposite the hydrogen, which is a determinant above 0.
    eq(L, 1);
    eq(hand('C[C@H](N)C(=O)O'), L); eq(hand('OC(=O)[C@@H](N)C'), L);
    eq(hand('N[C@H](C)C(=O)O'), -L);
});
test('drawings: letters clear of lines, and a file of them', () => {
    let y = 10, x = 10, high = 0;
    const sheet = document.createElement('canvas'), c = sheet.getContext('2d');
    sheet.width = 1500; sheet.height = 1400; sheet.setAttribute('style', 'display: block; width: 100%; height: auto'); c.fillStyle = '#fff'; c.fillRect(0, 0, 1500, 1400);
    for (const [name, [s]] of Object.entries({ ...KNOWN, ...BRIDGED })) {
        const m = smiles(s), d = drawMolecule(m), f = drawingFaults(d);
        eq(f.stacked, 0, `${name}: letters on letters`);
        if (KNOWN[name]) check(f.crossed < 4, `${name}: ${f.crossed} px of bonds run through letters`);
        if (x + d.width > 1490) { x = 10; y += high; high = 0; }
        c.drawImage(moleculeCanvas(d), x, y); x += d.width + 10; high = Math.max(high, d.height);
    }
    document.body.append(sheet);
    shot('molecules');
    sheet.remove();
    const small = drawMolecule(smiles(KNOWN.cholesterol[0]), { width: 220, height: 160 });
    check(small.width <= 224 && small.height <= 164, `${small.width} x ${small.height}`);
    const svg = moleculeSVG(drawMolecule(smiles('CC(=O)O'), { mark: 'carboxylic acid' }), 'acetic acid'), box = document.createElement('div');
    box.innerHTML = svg;
    eq([box.querySelector('title').textContent, box.querySelectorAll('circle').length], ['acetic acid', 3]);
});
done('chem molecules');
