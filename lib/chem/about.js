// lib/chem/about.js: what can be read off a molecule's structure, and how sure that is.

import { handOf, sideOf } from './cip.js';
import { functionalGroups } from './groups.js';
import { sideMarks } from './layout.js';
import { aromatized, classes } from './same.js';
import { sided } from './sketch.js';
import { exactMass } from './spectra/mass.js';

/** pKa in water as common for a group, [from, to]; for bases that of the ion with one more proton. Neighbours can shift it by several units. */
const ACIDITY = {
    'sulfonic acid': ['acid', -3, 1], 'carboxylic acid': ['acid', 3, 5], phenol: ['acid', 8, 10.5], thiol: ['acid', 9, 11], imide: ['acid', 8, 10], 'primary amine': ['base', 9, 11], 'secondary amine': ['base', 9, 11.5], 'tertiary amine': ['base', 8.5, 11],
    'primary aromatic amine': ['base', 3, 5.5], 'secondary aromatic amine': ['base', 3, 5.5], 'tertiary aromatic amine': ['base', 3, 6], 'pyridine ring': ['base', 4, 6.5], 'imidazole ring': ['base', 6, 7.5], guanidine: ['base', 12, 14], amidine: ['base', 11, 12.5],
};

/** Carbon atoms with four different neighbours: [{ atom, hand }], 'R', 'S', '?' where it is given but cannot be ranked, '' where it is not given. */
export function centresOf(given) {
    const m = aromatized(given), [like] = classes([m]);
    return m.atoms.flatMap((a) => {
        const near = m.near[a.i];
        if (a.turn && a.order.length === 4) { let hand = null; try { hand = handOf(m, a.i); } catch (e) { if (e.name !== 'ChemError') throw e; } return [{ atom: a.i, hand: hand || '?' }]; }
        return a.el === 'C' && !a.aromatic && near.length + a.h === 4 && a.h < 2 && near.every((n) => n.bond.order === 1) && new Set(near.map((n) => like[n.to])).size === near.length ? [{ atom: a.i, hand: '' }] : [];
    });
}
/** Double bonds with two arrangements: [{ bond, atoms, side }], 'E', 'Z', or '' where it is not given. */
export function sidesOf(given) {
    const m = aromatized(given), [like] = classes([m]), marks = sideMarks(m);
    return m.bonds.filter((b) => sided(m, b, like)).map((b) => { const s = marks.find((x) => x.bond.i === b.i); return { bond: b.i, atoms: [b.a, b.b], side: s ? sideOf(m, s) || '?' : '' }; });
}
/**
 * { formula, mass, exact (null where an element has no isotope table), unsaturation, donors, acceptors, turning, centres, sides,
 * groups, acidity: [{ atoms, what, kind, from, to }] }. Counted from the structure: donors are the hydrogens on N and O, acceptors all N
 * and O, as in Lipinski's rule; `turning` the single bonds that turn freely, those at the ends and of amides left out.
 */
export function about(given) {
    const m = aromatized(given), f = m.formula, groups = functionalGroups(m), count = (e) => f.count(e), halogens = ['F', 'Cl', 'Br', 'I'].reduce((s, e) => s + count(e), 0);
    const known = f.elements.every((e) => ['C', 'H', 'N', 'O', 'S', 'F', 'Cl', 'Br', 'I'].includes(e));
    let exact = null;
    try { exact = exactMass(f); } catch (e) { if (e.name !== 'ChemError') throw e; }
    const acyl = (i) => m.atoms[i].el === 'C' && m.near[i].some((n) => n.bond.order === 2 && m.atoms[n.to].el === 'O'), linear = (i) => m.near[i].some((n) => n.bond.order === 3);
    const turning = m.bonds.filter((b) => b.order === 1 && !b.aromatic && !m.inRing(b) && m.near[b.a].length > 1 && m.near[b.b].length > 1 && !linear(b.a) && !linear(b.b) && ![[b.a, b.b], [b.b, b.a]].some(([c, n]) => acyl(c) && m.atoms[n].el === 'N')).length;
    return {
        formula: f, mass: f.weight.toNumber(), exact, unsaturation: known && count('C') && m.pieces.length === 1 && !m.charge ? count('C') + 1 + (count('N') - count('H') - halogens) / 2 : null,
        donors: m.atoms.reduce((s, a) => s + (a.el === 'N' || a.el === 'O' ? a.h : 0), 0), acceptors: count('N') + count('O'), turning, centres: centresOf(m), sides: sidesOf(m), groups,
        acidity: groups.filter((g) => ACIDITY[g.name]).map((g) => { const [kind, from, to] = ACIDITY[g.name]; return { atoms: g.atoms, what: g.name, kind, from, to }; }),
    };
}
