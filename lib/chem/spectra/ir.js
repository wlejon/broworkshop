// lib/chem/spectra/ir.js: the infrared bands to be expected of a molecule, by its groups.
//
// These are the ranges in which a group's band is looked for, in cm-1. The many bands under 1500 that belong to the whole
// skeleton are not predicted: of these only the strong ones that a group is known by are given.

import { functionalGroups } from '../groups.js';
import { carbonKind, carbonylKind, doubleTo, el, flat, groupAt, letter, ready, ringSize, tripleAt } from './kinds.js';

/** { kind: 'IR', molecule, peaks: [{ letter, at, from, to, strength (0 to 1), width, name, atoms }] }, from high wavenumbers down. */
export function infrared(molecule) {
    const { m } = ready(molecule), bands = new Map();
    const add = (name, from, to, strength, atoms, width = 14) => { const key = `${name} ${from}`, b = bands.get(key); if (b) { for (const a of atoms) if (!b.atoms.includes(a)) b.atoms.push(a); b.strength = Math.min(0.97, b.strength + 0.05); } else bands.set(key, { name, from, to, at: (from + to) / 2, strength, width, atoms: atoms.slice() }); };
    for (const { i, el: e, h, aromatic } of m.atoms) {
        const near = m.near[i].map((n) => n.to), sp2 = near.some((x) => flat(m, x));
        if (e === 'O' && h) {
            const c = near[0];
            if (c === undefined) add('O-H stretch', 3200, 3600, 0.9, [i], 170); else if (el(m, c) === 'C' && carbonKind(m, c) === 'carbonyl') add('O-H stretch of an acid, very broad', 2500, 3300, 0.6, [i], 300); else add('O-H stretch, broad', 3200, 3550, 0.8, [i], 130);
        }
        if (e === 'O' && !h && near.length === 2 && near.every((x) => el(m, x) === 'C') && !aromatic) { const acyl = near.find((x) => carbonKind(m, x) === 'carbonyl'); if (acyl !== undefined) add('C-O stretch of an ester', 1160, 1280, 0.85, [i, ...near], 22); else if (sp2) add('C-O stretch, aryl or vinyl ether', 1220, 1270, 0.8, [i, ...near], 16); else add('C-O stretch of an ether', 1080, 1150, 0.75, [i, ...near], 18); }
        if (e === 'O' && h && near.length && el(m, near[0]) === 'C' && carbonKind(m, near[0]) !== 'carbonyl') { const c = near[0], chain = m.near[c].filter((n) => el(m, n.to) === 'C').length; if (sp2) add('C-O stretch of a phenol', 1200, 1260, 0.75, [i, c], 18); else add('C-O stretch of an alcohol', ...[[1000, 1060], [1000, 1075], [1090, 1125], [1130, 1200]][chain], 0.75, [i, c], 20); }
        if (e === 'N' && h && !aromatic) { const amide = groupAt(m, -1, i) === 'NCOR'; if (h === 2) { add(`N-H stretch, one of two${amide ? ', amide' : ''}`, amide ? 3330 : 3350, amide ? 3390 : 3420, amide ? 0.65 : 0.35, [i], 40); add(`N-H stretch, the other of two${amide ? ', amide' : ''}`, amide ? 3170 : 3270, amide ? 3210 : 3320, amide ? 0.65 : 0.3, [i], 40); add('N-H bend', 1590, 1640, 0.5, [i], 25); } else { add(`N-H stretch${amide ? ', amide' : ''}`, amide ? 3270 : 3300, amide ? 3330 : 3400, amide ? 0.6 : 0.2, [i], 45); if (amide) add('N-H bend, amide II', 1520, 1560, 0.6, [i], 22); } }
        if (e === 'N' && h && aromatic) add('N-H stretch', 3380, 3500, 0.6, [i], 45);
        if (e === 'S' && h) add('S-H stretch', 2550, 2600, 0.12, [i], 18);
        if (e === 'N' && near.length === 3 && groupAt(m, near.find((x) => el(m, x) === 'C') ?? near[0], i) === 'NO2') { add('N=O stretch, asymmetric', sp2 ? 1515 : 1545, sp2 ? 1540 : 1565, 0.9, [i, ...near.filter((x) => el(m, x) === 'O')], 14); add('N=O stretch, symmetric', sp2 ? 1340 : 1360, sp2 ? 1360 : 1385, 0.8, [i, ...near.filter((x) => el(m, x) === 'O')], 14); }
        if (['F', 'Cl', 'Br', 'I'].includes(e) && near.length && !sp2) add(`C-${e} stretch`, ...{ F: [1000, 1150], Cl: [650, 760], Br: [540, 650], I: [490, 600] }[e], 0.65, [i, near[0]], 18);
        if (e === 'S') { const o = m.near[i].filter((n) => n.bond.order === 2 && el(m, n.to) === 'O').map((n) => n.to); if (o.length === 2) { add('S=O stretch, asymmetric', 1300, 1350, 0.85, [i, ...o], 16); add('S=O stretch, symmetric', 1130, 1165, 0.85, [i, ...o], 16); } else if (o.length === 1) add('S=O stretch', 1030, 1060, 0.85, [i, ...o], 20); }
        if (e !== 'C') continue;
        const kind = carbonKind(m, i);
        if (h) {
            if (kind === 'sp3') { add('C-H stretch', 2850, 2970, 0.65, [i], 32); if (h > 1) add('C-H bend', 1440, 1470, 0.4, [i], 14); if (h === 3) add('CH3 bend', 1370, 1385, 0.3, [i], 10); }
            if (kind === 'aromatic') add('C-H stretch, aromatic', 3000, 3100, 0.25, [i], 22);
            if (kind === 'sp2') add('C-H stretch, =C-H', 3010, 3095, 0.3, [i], 18);
            if (kind === 'sp') add('C-H stretch, alkyne', 3280, 3320, 0.75, [i], 16);
            if (carbonylKind(m, i) === 'CHO' && kind === 'carbonyl' && near.some((x) => el(m, x) === 'C')) { add('C-H stretch of an aldehyde', 2700, 2740, 0.3, [i], 20); add('C-H stretch of an aldehyde', 2810, 2850, 0.3, [i], 20); }
        }
        if (kind === 'carbonyl') {
            const o = doubleTo(m, i, 'O').to, k = carbonylKind(m, i), size = ringSize(m, i), joined = near.some((x) => flat(m, x)), strain = { 3: 100, 4: 65, 5: 30 }[size] || 0;
            const ether = near.find((x) => el(m, x) === 'O' && x !== o), partner = ether !== undefined && groupAt(m, i, ether) === 'OCOR';
            const [name, base, less] = partner ? ['C=O stretch of an anhydride', 1755, 30] : k === 'COR' ? ['C=O stretch of a ketone', 1715, 28] : k === 'CHO' ? ['C=O stretch of an aldehyde', 1728, 26] : k === 'COOH' ? ['C=O stretch of an acid', 1712, 22] : k === 'COOR' ? [size ? 'C=O stretch of a lactone' : 'C=O stretch of an ester', 1740, 20] : k === 'COCl' ? ['C=O stretch of an acyl halide', 1802, 28] : ['C=O stretch of an amide', 1660, 8];
            const at = base - (joined ? less : 0) + strain, two = near.filter((x) => flat(m, x)).length > 1 ? 25 : 0;
            add(name, at - two - 10, at - two + 10, 0.95, [i, o], 13);
            if (partner) add('C=O stretch of an anhydride, the second', at + 55, at + 75, 0.85, [i, o], 13);
            if (k === 'COOH') add('C-O stretch of an acid', 1210, 1320, 0.65, [i, ether], 25);
        }
        if (kind === 'nitrile') add('C#N stretch', joinedTo(m, i) ? 2220 : 2240, joinedTo(m, i) ? 2235 : 2260, 0.45, [i, tripleAt(m, i).to], 9);
        if (kind === 'sp') { const p = tripleAt(m, i).to; if (p > i) { const end = h + m.atoms[p].h; add('C#C stretch', end ? 2100 : 2190, end ? 2150 : 2260, end ? 0.25 : 0.08, [i, p], 10); } }
        if (kind === 'sp2') { const p = doubleTo(m, i, 'C').to; if (p > i) { const joined = [i, p].some((x) => m.near[x].some((n) => n.to !== i && n.to !== p && (flat(m, n.to) || (el(m, n.to) === 'C' && carbonKind(m, n.to) === 'carbonyl')))), hs = [h, m.atoms[p].h].sort().join(''); add('C=C stretch', joined ? 1600 : 1640, joined ? 1640 : 1680, joined ? 0.5 : 0.3, [i, p], 13); if (hs === '12') { add('=C-H out of the plane, -CH=CH2', 985, 1000, 0.6, [i, p], 9); add('=CH2 out of the plane', 900, 915, 0.75, [i, p], 9); } if (hs === '02') add('=CH2 out of the plane, C=CH2', 885, 895, 0.75, [i, p], 9); } }
    }
    for (const r of m.rings) if (r.length === 6 && r.every((i) => m.atoms[i].aromatic)) {
        add('C=C stretch of the ring', 1580, 1610, 0.45, r, 12); add('C=C stretch of the ring', 1490, 1510, 0.55, r, 10);
        if (!r.every((i) => el(m, i) === 'C')) continue;
        // How many hydrogens stand side by side says where they swing out of the plane together.
        const free = r.map((i) => m.atoms[i].h > 0), start = free.indexOf(false), runs = [];
        if (start >= 0) { let n = 0; for (let k = 1; k <= 6; k++) { if (free[(start + k) % 6]) n++; else { if (n) runs.push(n); n = 0; } } }
        for (const n of new Set(runs)) { const at = { 5: [[730, 770], [690, 710]], 4: [[735, 770]], 3: [[750, 810]], 2: [[800, 860]], 1: [[860, 900]] }[n]; for (const [x, y] of at || []) add(`=C-H out of the plane, ${n} side by side`, x, y, n === 1 ? 0.35 : 0.75, r, 11); }
    }
    const peaks = [...bands.values()].sort((a, b) => b.at - a.at);
    peaks.forEach((p, k) => { p.letter = letter(k); });
    return { kind: 'IR', molecule: m, peaks, groups: functionalGroups(m).map((g) => g.name) };
}
const joinedTo = (m, i) => m.near[i].some((n) => flat(m, n.to));
