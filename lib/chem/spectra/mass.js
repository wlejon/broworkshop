// lib/chem/spectra/mass.js: isotope patterns, and the electron impact spectrum to be expected of a molecule.
//
// The pattern of a formula is worked out in full: every way its isotopes can fall, those of one mass number together. Which
// fragments come follows the rules one learns first (cleavage beside a carbonyl, a nitrogen or an oxygen, benzyl and tertiary
// cations, loss of water, McLafferty's rearrangement). Their heights are a guess at strong, middle and weak, no more.

import { ChemError, formula, fromCounts } from '../formula.js';
import { carbonKind, carbonylKind, el, flat, groupAt, letter, ready } from './kinds.js';

/** Mass and share of the stable isotopes. */
export const ISOTOPES = {
    H: [[1.00782503, 0.999885], [2.01410178, 0.000115]], B: [[10.0129369, 0.199], [11.0093054, 0.801]], C: [[12, 0.9893], [13.00335484, 0.0107]], N: [[14.003074, 0.99636], [15.0001089, 0.00364]], O: [[15.99491462, 0.99757], [16.99913176, 0.00038], [17.99915961, 0.00205]],
    F: [[18.99840316, 1]], Na: [[22.98976928, 1]], Si: [[27.97692653, 0.92223], [28.97649466, 0.04685], [29.97377014, 0.03092]], P: [[30.973762, 1]], S: [[31.97207117, 0.9499], [32.97145891, 0.0075], [33.967867, 0.0425], [35.96708071, 0.0001]],
    Cl: [[34.96885268, 0.7576], [36.9659026, 0.2424]], K: [[38.96370649, 0.932581], [39.96399817, 0.000117], [40.96182526, 0.067302]], Br: [[78.9183376, 0.5069], [80.9162897, 0.4931]], I: [[126.9044719, 1]],
};
const ELECTRON = 0.00054858;
function countsOf(f) {
    const out = [];
    for (const [key, n] of formula(f).counts) {
        const [, iso, e] = /^(\d*)(.*)$/.exec(key), all = ISOTOPES[e];
        if (!all) throw new ChemError(`the isotopes of ${e} are not in the table`);
        const one = iso ? all.filter(([mass]) => Math.round(mass) === Number(iso)).map(([mass]) => [mass, 1]) : all;
        if (!one.length || !n.isInt()) throw new ChemError(iso ? `${iso}${e} is not in the table` : 'a formula of whole atoms is needed');
        out.push([one, n.toNumber()]);
    }
    return out;
}
const commonest = (iso) => iso.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
/** The mass number of the molecule made of the commonest isotopes. */
export const nominalMass = (f) => countsOf(f).reduce((s, [iso, n]) => s + n * Math.round(commonest(iso)), 0);
/** Its exact mass. */
export const exactMass = (f) => countsOf(f).reduce((s, [iso, n]) => s + n * commonest(iso), 0) - formula(f).charge * ELECTRON;

/**
 * The isotope pattern of a formula: [{ nominal, mass, share, height }], `share` of all molecules, `height` in percent of the
 * highest, `mass` the mean of those with that mass number (of m/z where the formula has a charge). Peaks under `least` percent are left out.
 */
export function isotopePattern(f, { least = 0.01 } = {}) {
    // Mass number -> [share, share x mass].
    const times = (p, q) => { const out = new Map(); for (const [a, [s, w]] of p) for (const [b, [t, v]] of q) { const share = s * t; if (share < 1e-18) continue; const x = out.get(a + b) || [0, 0]; x[0] += share; x[1] += share * (w / s + v / t); out.set(a + b, x); } return out; };
    let all = new Map([[0, [1, 0]]]);
    for (const [iso, n] of countsOf(f)) {
        let one = new Map(iso.map(([mass, share]) => [Math.round(mass), [share, share * mass]]));
        for (let k = n; k > 0; k = Math.floor(k / 2)) { if (k % 2) all = times(all, one); if (k > 1) one = times(one, one); }
    }
    const charge = formula(f).charge, z = Math.abs(charge) || 1, top = Math.max(...[...all.values()].map(([s]) => s));
    return [...all].sort((a, b) => a[0] - b[0]).map(([nominal, [share, w]]) => ({ nominal: nominal / z, mass: (w / share - charge * ELECTRON) / z, share, height: 100 * share / top })).filter((p) => p.height >= least);
}

const HALOGENS = ['F', 'Cl', 'Br', 'I'];
/** The atoms on a's side of the bond a-b. */
function beyond(m, a, b) { const seen = new Set([b, a]), l = [a]; for (const v of l) for (const { to } of m.near[v]) if (!seen.has(to)) { seen.add(to); l.push(to); } return l; }

/**
 * The spectrum by electron impact at 70 eV: { kind: 'MS', molecule, base, peaks: [{ letter, mz, height, formula, mass, atoms, name }] },
 * heights in percent of the base peak. Peaks named 'isotope' belong to the fragment before them.
 */
export function massSpectrum(molecule) {
    const { m } = ready(molecule), found = new Map(), whole = m.atoms.map((a) => a.i);
    if (m.pieces.length > 1 || m.charge) throw new ChemError('a mass spectrum is given for one uncharged molecule');
    const put = (atoms, hydrogens, height, name) => {
        const counts = { H: hydrogens };
        for (const i of atoms) { const a = m.atoms[i], key = `${a.iso || ''}${a.el}`; counts[key] = (counts[key] || 0) + 1; counts.H += a.h; }
        if (counts.H < 0 || !atoms.length) return;
        const f = fromCounts(counts, 1), mz = nominalMass(f), key = f.hill;
        const old = found.get(key);
        if (!old || old.height < height) found.set(key, { mz, height: old ? Math.min(110, height + 0.15 * old.height) : height, formula: f, mass: exactMass(f), atoms: atoms.slice(), name });
        else old.height = Math.min(110, old.height + 0.15 * height);
    };
    const groups = (i, but) => m.near[i].filter((n) => n.to !== but).map((n) => groupAt(m, i, n.to)), carbons = (i) => m.near[i].filter((n) => el(m, n.to) === 'C').length;
    const has = (test) => m.atoms.some((a) => test(a)), ring = has((a) => a.aromatic), alcohol = m.atoms.find((a) => a.el === 'O' && a.h && m.near[a.i].length === 1 && carbonKind(m, m.near[a.i][0].to) === 'sp3');
    const crowded = has((a) => a.el === 'C' && !a.aromatic && a.h === 0 && carbonKind(m, a.i) === 'sp3');
    put(whole, 0, ring ? 60 : alcohol ? 4 : crowded ? 2 : has((a) => a.el === 'C' && carbonKind(m, a.i) === 'carbonyl') ? 18 : has((a) => HALOGENS.includes(a.el)) ? 15 : 14, 'the molecule itself, M');
    for (const b of m.bonds) {
        if (b.order !== 1 || b.aromatic || m.inRing(b)) continue;
        for (const [a, x] of [[b.a, b.b], [b.b, b.a]]) {
            const side = beyond(m, a, x), lost = whole.length - side.length, e = el(m, a), ex = el(m, x);
            if (e !== 'C') continue;   // the charge stays on carbon in all of these
            const kind = carbonKind(m, a), g = groups(a, x), big = 1 + 0.12 * Math.min(4, lost - 1);
            const said = `loss of ${lostText(m, whole.filter((i) => !side.includes(i)))}`;
            if (kind === 'carbonyl') { const k = carbonylKind(m, a); put(side, 0, m.near[a].some((n) => n.to !== x && flat(m, n.to)) ? 100 : flat(m, x) ? 18 : k === 'CON' && ex === 'C' ? 45 : (k === 'COOR' || k === 'COOH') && ex === 'C' ? 25 : ex === 'C' ? 70 * big : 75, `${said}, an acylium ion`); continue; }
            if (kind === 'aromatic') { const y = groupAt(m, a, x); if (/^CO|^CHO|NO2|Cl|Br|^I$|SO/.test(y)) put(side, 0, 55, `${said}, an aryl cation`); continue; }
            if (kind === 'sp2') { put(side, 0, 12, said); continue; }
            if (kind !== 'sp3') continue;
            const alone = carbons(a) - (ex === 'C' ? 1 : 0);
            if (ex === 'C' && g.some((y) => /^N(H|R)|^NPh/.test(y))) put(side, 0, 100 * big, `${said} beside nitrogen`);
            else if (ex === 'C' && g.some((y) => ['OH', 'OR', 'SR', 'SH', 'OPh'].includes(y)) && carbonKind(m, x) === 'sp3') put(side, 0, (g.includes('OPh') ? 15 : 80) * big, `${said} beside ${g.some((y) => y[0] === 'S') ? 'sulfur' : 'oxygen'}`);
            else if (g.includes('Ph')) put(side, 0, 100, `${said}, a benzyl (tropylium) ion`);
            else if (g.includes('C=C')) put(side, 0, 60, `${said}, an allyl cation`);
            else if (/^(CO|CN|NO2|N)/.test(groupAt(m, a, x)) || carbonKindOf(m, x) === 'carbonyl') put(side, 0, [6, 25, 45, 60][Math.min(3, alone)], `${said}, an alkyl cation`);
            else if (HALOGENS.includes(ex)) put(side, 0, ex === 'F' ? 15 : [20, 60, 80, 95][Math.min(3, alone)], `${said}, an alkyl cation`);
            else put(side, 0, ([4, 28, 60, 95][Math.min(3, alone)] + (side.length === 3 || side.length === 4 ? 40 : 0)) * (lost === 1 && alone < 3 ? 0.15 : 1), `${said}, an alkyl cation`);
        }
    }
    for (const c of m.atoms) {
        if (c.el === 'C' && c.h && carbonKind(m, c.i) === 'sp3') {
            const g = groups(c.i, -1);
            if (c.h === 3 && g[0] === 'Ph') put(whole, -1, 100, 'loss of H, a benzyl (tropylium) ion');
            else if (g.some((y) => /^(OH|NH2|NHR|NR2)$/.test(y))) put(whole, -1, carbons(c.i) ? 8 : 60, 'loss of H beside oxygen or nitrogen');
        }
        if (c.el !== 'C' || carbonKind(m, c.i) !== 'carbonyl') continue;
        if (c.h && carbonylKind(m, c.i) === 'CHO') put(whole, -1, m.near[c.i].some((n) => flat(m, n.to)) ? 90 : 12, 'loss of H, an acylium ion');
        // McLafferty: a hydrogen from the third carbon on goes to the oxygen, and the bond between the first two breaks.
        for (const { to: p } of m.near[c.i]) for (const { to: q, bond } of m.near[p]) {
            if (q === c.i || el(m, p) !== 'C' || carbonKind(m, p) !== 'sp3' || el(m, q) !== 'C' || carbonKind(m, q) !== 'sp3' || m.inRing(bond)) continue;
            if (!m.near[q].some((n) => n.to !== p && el(m, n.to) === 'C' && m.atoms[n.to].h && carbonKind(m, n.to) === 'sp3')) continue;
            const kept = beyond(m, p, q);
            put(kept, 1, 85, `McLafferty rearrangement, loss of ${lostText(m, whole.filter((i) => !kept.includes(i)), -1)}`);
        }
    }
    if (alcohol && m.near[m.near[alcohol.i][0].to].some((n) => el(m, n.to) === 'C' && m.atoms[n.to].h)) put(whole.filter((i) => i !== alcohol.i), -1, 45, 'loss of H2O');
    const list = [...found.values()].filter((p) => p.mz > 14), top = Math.max(...list.map((p) => p.height)), peaks = [];
    for (const p of list.sort((a, b) => a.mz - b.mz)) {
        p.height = 100 * p.height / top;
        const pattern = isotopePattern(p.formula, { least: 0.5 }), mono = pattern.find((x) => x.nominal === p.mz) || pattern[0];
        for (const x of pattern) peaks.push(x === mono ? { ...p, mass: p.mass } : { mz: x.nominal, height: p.height * x.height / mono.height, formula: p.formula, mass: x.mass, atoms: p.atoms, name: 'isotope', of: p.mz });
    }
    const out = peaks.filter((p) => p.height >= 0.1).sort((a, b) => a.mz - b.mz || b.height - a.height);
    let k = 0;
    for (const p of out) p.letter = p.name === 'isotope' ? '' : letter(k++);
    return { kind: 'MS', molecule: m, base: out.reduce((a, b) => (b.height > a.height ? b : a)).mz, peaks: out };
}
const carbonKindOf = (m, i) => (el(m, i) === 'C' ? carbonKind(m, i) : '');
/** What went off, as a formula; `more` hydrogens beyond those of its atoms. */
function lostText(m, atoms, more = 0) { const c = { H: more }; for (const i of atoms) { const a = m.atoms[i]; c[a.el] = (c[a.el] || 0) + 1; c.H += a.h; } if (!c.H) delete c.H; return String(fromCounts(c)); }
/** The peaks as a stick for each m/z, what falls together added: [{ mz, height }]. */
export function sticks(spectrum) { const at = new Map(); for (const p of spectrum.peaks) at.set(p.mz, (at.get(p.mz) || 0) + p.height); const top = Math.max(...at.values()); return [...at].map(([mz, h]) => ({ mz, height: 100 * h / top })).sort((a, b) => a.mz - b.mz); }
