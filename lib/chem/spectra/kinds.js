// lib/chem/spectra/kinds.js: a molecule as the tables of shifts see it: what kind of group hangs on an atom, and which atoms are alike.

import { RINGS } from '../nomen.js';
import { embed } from '../embed.js';
import { aromatized, classes } from '../same.js';
import { molecule } from '../names.js';
import { smiles } from '../smiles.js';

/** A molecule, its SMILES or its name made ready: { m (with aromatic rings marked), like (atoms alike by what they are joined to have one number) }. */
export function ready(given) {
    const m = aromatized(typeof given === 'string' ? molecule(given) : given);
    return { m, like: classes([m])[0] };
}
/** The letter of the k-th peak: a ... z, aa, ab ... */
export const letter = (k) => (k < 26 ? '' : letter(Math.floor(k / 26) - 1)) + String.fromCharCode(97 + (k % 26));
export const el = (m, i) => m.atoms[i].el;
export const doubleTo = (m, i, e) => m.near[i].find((n) => n.bond.order === 2 && !n.bond.aromatic && (!e || el(m, n.to) === e));
export const tripleAt = (m, i) => m.near[i].find((n) => n.bond.order === 3);
const inRing = (m, i) => m.near[i].some((n) => m.inRing(n.bond));
/** sp3, sp2 (a C=C carbon), carbonyl, aromatic, sp (C#C), nitrile, or other, for a carbon. */
export function carbonKind(m, i) {
    if (m.atoms[i].aromatic) return 'aromatic';
    const t = tripleAt(m, i), twice = m.near[i].filter((n) => n.bond.order === 2);
    if (t) return el(m, t.to) === 'N' ? 'nitrile' : 'sp';
    if (twice.length > 1) return 'other';
    if (!twice.length) return 'sp3';
    const e = el(m, twice[0].to);
    return e === 'O' ? 'carbonyl' : e === 'C' ? 'sp2' : 'other';
}
/** Aromatic, or a double bond's: what a carbonyl or an oxygen is conjugated with. */
export const flat = (m, i) => el(m, i) === 'C' && ['aromatic', 'sp2'].includes(carbonKind(m, i));

/** What a carbonyl carbon belongs to, by its other neighbours: CHO, COR, COOH, COOR, CON, COCl. */
export function carbonylKind(m, i) {
    const rest = m.near[i].filter((n) => n.bond.order === 1 || n.bond.aromatic).map((n) => n.to), has = (e) => rest.find((x) => el(m, x) === e), o = has('O');
    if (has('N') !== undefined) return 'CON';
    if (o !== undefined) return m.atoms[o].h ? 'COOH' : 'COOR';
    if (rest.some((x) => ['F', 'Cl', 'Br', 'I'].includes(el(m, x)))) return 'COCl';
    return m.atoms[i].h ? 'CHO' : 'COR';
}

/** The kind of the group that atom `to` begins, as seen from its neighbour `from`: a key of the tables in shifts.js. */
export function groupAt(m, from, to) {
    const a = m.atoms[to], rest = m.near[to].filter((n) => n.to !== from);
    switch (a.el) {
        case 'F': case 'Cl': case 'Br': case 'I': return a.el;
        case 'O': {
            if (m.bond(from, to).order === 2) return '=O';
            if (a.h) return 'OH';
            const x = rest[0] && rest[0].to;
            if (x === undefined) return 'OH';
            if (el(m, x) === 'C' && carbonKind(m, x) === 'carbonyl') return 'OCOR';
            if (el(m, x) === 'S' || el(m, x) === 'N' || el(m, x) === 'P') return 'OCOR';
            return flat(m, x) ? 'OPh' : 'OR';
        }
        case 'N': {
            if (a.charge > 0 && rest.filter((n) => el(m, n.to) === 'O').length === 2) return 'NO2';
            if (a.aromatic) return 'NPh';
            if (rest.some((n) => (el(m, n.to) === 'C' && carbonKind(m, n.to) === 'carbonyl') || el(m, n.to) === 'S')) return 'NCOR';
            if (rest.some((n) => flat(m, n.to))) return 'NPh';
            return rest.length === 0 ? 'NH2' : rest.length === 1 ? 'NHR' : 'NR2';
        }
        case 'S': { const o = m.near[to].filter((n) => n.bond.order === 2).length; return o === 2 ? 'SO2' : o ? 'SO' : a.h ? 'SH' : 'SR'; }
        case 'C': {
            const k = carbonKind(m, to);
            return k === 'aromatic' ? 'Ph' : k === 'carbonyl' ? carbonylKind(m, to) : k === 'sp2' ? 'C=C' : k === 'sp' ? 'C#C' : k === 'nitrile' ? 'CN' : 'alkyl';
        }
        default: return 'alkyl';
    }
}

/** The smallest ring an atom is in, 0 for none. */
export const ringSize = (m, i) => (inRing(m, i) ? Math.min(...m.rings.filter((r) => r.includes(i)).map((r) => r.length)) : 0);

/** For the atoms of aromatic ring systems the ring's name in nomen.js and their numbers there: Map(atom -> { ring, label }). */
export function ringPlaces(m) {
    const out = new Map(), left = new Set(m.atoms.filter((a) => a.aromatic).map((a) => a.i));
    while (left.size) {
        const [first] = left, list = [first], seen = new Set(list);
        for (const v of list) for (const n of m.near[v]) if (n.bond.aromatic && !seen.has(n.to)) { seen.add(n.to); list.push(n.to); }
        for (const i of list) left.delete(i);
        const id = new Map(list.map((a, i) => [a, i])), near = list.map((a) => m.near[a].filter((n) => n.bond.aromatic && id.has(n.to)).map((n) => id.get(n.to)));
        for (const r of RINGS) {
            if (r.labels.length !== list.length) continue;
            const t = smiles(r.smiles), hit = embed(t.near.map((l) => l.map((n) => n.to)), near, { fits: (i, j) => t.atoms[i].aromatic && t.atoms[i].el === el(m, list[j]) }, (map) => { map.forEach((j, i) => out.set(list[j], { ring: r.name, label: r.labels[i] })); return true; });
            if (hit) break;
        }
    }
    return out;
}
