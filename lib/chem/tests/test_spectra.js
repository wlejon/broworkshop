// Spectra from structures, held against measured ones, and structures from spectra.
import { check, eq, near, throws, test, done, shot } from '/lib/kit/test.js';
import { accuracy, carbonNMR, drawSpectrum, exactMass, infrared, isotopePattern, massSpectrum, moleculeCanvas, moleculeSVG, molecule, peakText, protonNMR, readPeaks, whichOf } from '/lib/chem/index.js';
import { multipletLines, sticks } from '/lib/chem/spectra/index.js';

const told = (s) => s.peaks.map((p) => `${p.name} ${p.n}`);
const one = (name) => protonNMR(molecule(name));

test('how near the shifts are to measured ones', () => {
    const a = accuracy();
    for (const [kind, digits] of [['1H', 2], ['13C', 1]]) {
        const r = a[kind], far = r.rows.slice().sort((x, y) => Math.abs(y[1] - y[2]) - Math.abs(x[1] - x[2])).slice(0, 6).map(([n, m, p]) => `${n} ${m} -> ${p.toFixed(digits)}`);
        console.log(`${kind}: ${r.count} shifts, mean distance ${r.mean.toFixed(digits + 1)} ppm, nine in ten within ${r.within.toFixed(digits)}, worst: ${far.join('; ')}`);
    }
    check(a['1H'].count > 45 && a['1H'].mean < 0.12 && Math.abs(a['1H'].worst[1] - a['1H'].worst[2]) < 0.5, `1H ${a['1H'].mean} ${a['1H'].worst}`);
    check(a['13C'].count > 65 && a['13C'].mean < 2 && Math.abs(a['13C'].worst[1] - a['13C'].worst[2]) < 7, `13C ${a['13C'].mean} ${a['13C'].worst}`);
});

test('methyls on the nitrogen of an aromatic ring', () => {
    const methyls = (s) => one(s).peaks.filter((p) => p.n === 3).map((p) => p.shift).sort((a, b) => b - a);
    // Measured in CDCl3.
    for (const [s, seen] of [['caffeine', [3.99, 3.58, 3.40]], ['Cn1ccnc1', [3.69]], ['Cn1cccc1', [3.65]]]) { const got = methyls(s); eq(got.length, seen.length, s); got.forEach((v, i) => near(v, seen[i], 0.3, s)); }
});

test('signals, their protons and their couplings', () => {
    eq(told(one('ethyl acetate')), ['q 2', 's 3', 't 3']);
    eq(told(one('propan-2-ol')), ['sept 1', 'br s 1', 'd 6']);
    eq(told(one('benzene')), ['s 6']);
    eq(told(one('1-chloro-4-nitrobenzene')), ['d 2', 'd 2']);
    eq(told(one('toluene')).filter((x) => /3$/.test(x)), ['s 3']);
    eq(told(one('2-methylprop-1-ene')).sort(), ['s 2', 's 6']);
    for (const s of ['[NH3+]c1ccccc1', 'CC(=O)[O-]']) { throws(() => protonNMR(s), /has a charge/, s); throws(() => carbonNMR(s), /has a charge/, s); }
    // Vinyl: three protons that are all told apart.
    const v = one('styrene'), ends = v.peaks.filter((p) => p.shift < 6.2), mid = v.peaks.find((p) => p.name === 'dd' && p.n === 1 && p.couplings[0].J > 15);
    eq(ends.map((p) => p.n), [1, 1]); check(ends[0].atoms[0] === ends[1].atoms[0], 'both on one carbon');
    check(mid && mid.couplings.length === 2, 'the proton beside the ring is a dd'); check(ends.some((p) => p.couplings[0].J > 15) && ends.some((p) => p.couplings[0].J < 12), 'one of them trans, one cis');
    // E and Z are told apart.
    const J = (s) => Math.max(...protonNMR(s).peaks.filter((p) => p.shift > 5).flatMap((p) => p.couplings.map((c) => c.J)));
    check(J('CC/C=C/C(=O)OC') > 14 && J('CC/C=C\\C(=O)OC') < 13, 'trans couples more strongly than cis');
    for (const s of ['aspirin', 'ibuprofen', 'caffeine', 'cinnamaldehyde', 'vanillin', 'menthol', 'nicotine', 'paracetamol', 'phenylalanine', 'glycerol']) {
        const m = molecule(s), h = protonNMR(m), c = carbonNMR(m);
        eq(h.peaks.reduce((n, p) => n + p.n, 0), m.formula.count('H'), `protons of ${s}`); eq(c.peaks.reduce((n, p) => n + p.n, 0), m.formula.count('C'), `carbons of ${s}`);
        check([...h.peaks, ...c.peaks].every((p) => Number.isFinite(p.shift) && p.atoms.length && p.letter), s);
        check(h.peaks.every((p) => Math.abs(p.lines.reduce((x, l) => x + l.part, 0) - 1) < 1e-9), `lines of ${s} add up`);
    }
});

test('multiplets', () => {
    eq(multipletLines([{ J: 7, n: 3 }]).map((l) => l.part), [0.125, 0.375, 0.375, 0.125]);
    eq(multipletLines([{ J: 16, n: 1 }, { J: 6, n: 1 }]).map((l) => l.hz), [-11, -5, 5, 11]);
    eq(peakText('1H', one('ethyl acetate').peaks[0]).replace(/^[\d.]+ /, ''), '(q, J = 7.1 Hz, 2H)');
    eq(readPeaks('1H', '7.26 (d, J = 8.0 Hz, 2H), 3.70-3.60 (m, 4H), 2.35 (s, 3H)').map((p) => [Math.round(p.shift * 100), p.n, p.name]), [[726, 2, 'd'], [365, 4, 'm'], [235, 3, 's']]);
    eq(readPeaks('13C', '171.4, 60.5, 21.0').map((p) => p.shift), [171.4, 60.5, 21]);
    eq(readPeaks('MS', '43 (100), 58 (30)'), [{ mz: 43, height: 100 }, { mz: 58, height: 30 }]);
    throws(() => readPeaks('1H', 'none'), /can be read/);
});

test('isotopes are exact', () => {
    near(exactMass('C8H10N4O2'), 194.0804, 1e-4); near(exactMass('CH4'), 16.0313, 1e-4); near(exactMass('H3O+'), 19.0178, 1e-4);
    const cl = isotopePattern('CH2Cl2'), a = 0.7576, b = 0.2424, clean = 0.9893 * 0.999885 ** 2;
    eq(cl.map((p) => p.nominal).slice(0, 5), [84, 85, 86, 87, 88]);
    near(cl[0].share, a * a * clean, 1e-9, 'both of them 35Cl');
    near(cl[2].height, 100 * 2 * b / a, 0.05); near(cl[4].height, 100 * (b / a) ** 2, 0.05);
    const br = isotopePattern('Br2'); eq(br.map((p) => p.nominal), [158, 160, 162]); near(br[1].share, 2 * 0.5069 * 0.4931, 1e-9);
    near(isotopePattern('C60').find((p) => p.nominal === 721).height, 100 * 60 * 0.0107 / 0.9893, 1e-6);
    near(isotopePattern('C12H22O11', { least: 0 }).reduce((s, p) => s + p.share, 0), 1, 1e-6);
    eq(isotopePattern('K+')[0].nominal, 39);
    throws(() => isotopePattern('UO2'), /isotopes of U/);
});

test('fragments', () => {
    const base = (s) => massSpectrum(molecule(s)).base, at = (s, mz) => { const p = sticks(massSpectrum(molecule(s))).find((x) => x.mz === mz); return p ? p.height : 0; };
    eq(['acetone', 'toluene', 'propylbenzene', 'acetophenone', 'ethyl acetate', 'pentan-2-one', 'triethylamine', 'chloroform'].map(base), [43, 91, 91, 105, 43, 43, 86, 83]);
    check(at('pentan-2-one', 58) > 20, 'McLafferty'); check(at('butan-1-ol', 56) > 20 && at('butan-1-ol', 31) > 40, 'water lost, and CH2=OH+'); check(at('benzaldehyde', 105) > 50 && at('benzaldehyde', 77) > 20, 'M-1 and phenyl');
    near(at('bromobenzene', 158) / at('bromobenzene', 156), 0.973, 0.01, 'the pair of bromine');
    const s = massSpectrum(molecule('pentan-2-one'));
    check(s.peaks.every((p) => p.atoms.length && p.name) && s.peaks.some((p) => p.mz === 86 && p.atoms.length === 6), 'every peak has its atoms');
});

test('infrared bands', () => {
    const has = (s, re, from, to) => infrared(molecule(s)).peaks.some((p) => re.test(p.name) && p.at >= from && p.at <= to);
    check(has('acetone', /C=O/, 1705, 1725)); check(has('ethyl acetate', /C=O/, 1730, 1750)); check(has('acetophenone', /C=O/, 1675, 1695)); check(has('cyclopentanone', /C=O/, 1735, 1755)); check(has('acetamide', /C=O/, 1640, 1680));
    check(has('acetic anhydride', /C=O/, 1800, 1840), 'an anhydride has two'); check(has('ethanol', /O-H/, 3300, 3450)); check(has('acetic acid', /very broad/, 2800, 3000)); check(has('acetonitrile', /C#N/, 2240, 2265)); check(has('nitrobenzene', /N=O/, 1515, 1540));
    check(!infrared(molecule('hexane')).peaks.some((p) => p.at > 1500 && p.at < 2800), 'nothing in the middle for hexane');
});

test('which of them it is', () => {
    const list = ['ethyl acetate', 'methyl propanoate', 'butanoic acid', '2-methylpropanoic acid', '1,4-dioxane'], names = (r) => r.ranking.map((x) => x.candidate);
    const h = whichOf({ '1H': '4.12 (q, 2H), 2.05 (s, 3H), 1.26 (t, 3H)' }, list);
    eq(h.best.candidate, 'ethyl acetate'); check(h.clear, h.ranking.map((r) => `${r.candidate} ${r.misfit.toFixed(1)}`).join(', '));
    eq(h.best.parts['1H'].pairs.map((p) => p.peak && p.peak.name), ['q', 's', 't']);
    eq(whichOf({ '13C': '174.9, 51.4, 27.5, 9.2' }, list).best.candidate, 'methyl propanoate');
    eq(whichOf({ '1H': '3.71 (s, 8H)' }, list).best.candidate, '1,4-dioxane');
    eq(whichOf({ '1H': '11.5 (br s, 1H), 2.58 (sept, 1H), 1.20 (d, 6H)' }, list).best.candidate, '2-methylpropanoic acid');
    eq(whichOf({ IR: '3350, 2960, 1050' }, ['ethanol', 'dimethyl ether', 'acetaldehyde']).best.candidate, 'ethanol');
    eq(whichOf({ MS: '43 (100), 58 (30)' }, ['propanal', 'acetone']).best.candidate, 'acetone');
    const f = whichOf({ formula: 'C4H8O2', '1H': '3.71 (s, 8H)' }, ['1,4-dioxane', 'tetrahydrofuran']);
    eq(names(f), ['1,4-dioxane', 'tetrahydrofuran']); check(/not/.test(f.ranking[1].out), f.ranking[1].out);
    eq(whichOf({ formula: 'CH4', '1H': '0.2' }, ['ethane']).best, null);
    check(!whichOf({ '1H': '1.3 (m)' }, ['heptane', 'octane']).clear, 'heptane and octane are not told apart by this');
    throws(() => whichOf({}, ['ethane']), /given as/);
});

test('drawn, each peak with its atoms', () => {
    const page = document.createElement('div');
    page.style.cssText = 'display:grid;grid-template-columns:780px 780px;gap:12px;background:#fff;padding:12px';
    for (const [name, kind] of [['ethyl acetate', protonNMR], ['ibuprofen', protonNMR], ['vanillin', carbonNMR], ['acetophenone', infrared], ['pentan-2-one', massSpectrum], ['bromobenzene', massSpectrum]]) {
        const s = kind(molecule(name)), d = drawSpectrum(s), said = `${s.kind} of ${name}`;
        check(d.shapes.every((x) => [x.x, x.y, ...(x.a || []), ...(x.b || []), ...(x.points || []).flat()].every((v) => v === undefined || Number.isFinite(v))), `${said}: every place is a number`);
        check(d.shapes.filter((x) => x.box).every((x) => x.box[0] >= -1 && x.box[2] <= d.width + 1 && x.box[1] >= -1 && x.box[3] <= d.height + 1), `${said}: letters inside`);
        check(d.peaks.length && d.peaks.every((p) => p.peak.atoms.length && d.shapes.some((x) => x.t === 'text' && x.s.startsWith(`${p.letter} `))), `${said}: peaks with letters`);
        check(/^<svg.*<\/svg>$/s.test(moleculeSVG(d, said)), said);
        page.append(moleculeCanvas(d));
    }
    const s = protonNMR(molecule('ethyl acetate'));
    check(drawSpectrum(s, { show: 'a' }).shapes.some((x) => x.t === 'spot') && !drawSpectrum(s).shapes.some((x) => x.t === 'spot'), 'one peak shown at its atoms');
    document.body.append(page); shot('spectra'); page.remove();
});

done();
