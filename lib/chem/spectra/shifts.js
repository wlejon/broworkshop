// lib/chem/spectra/shifts.js: chemical shifts by increments, in ppm from tetramethylsilane, for solutions in CDCl3.
//
// The tables are the usual ones of textbooks (Shoolery, Grant and Paul, Pascual, Meier and Simon, and those for substituted
// benzenes), with the values for a single group on a chain set to what such chains show. Solvent, concentration, hydrogen bonds,
// the shape of a molecule and rings near in space are not in them. known.js holds them against measured spectra.

import { sideMarks } from '../layout.js';
import { carbonKind, carbonylKind, doubleTo, el, flat, groupAt, ringSize } from './kinds.js';

const table = (text) => Object.fromEntries(text.trim().split(/\s*;\s*/).map((row) => { const [key, ...v] = row.trim().split(/\s+/); return [key, v.length > 1 ? v.map(Number) : Number(v[0])]; }));

// ---- Protons on sp3 carbon ----

/** By the group on the carbon: a methyl's shift, and what a CH2 (over 1.25) and a CH (over 1.5) gain. */
const ALPHA = table(`F 4.27 3.15 3.3; Cl 3.05 2.2 2.6; Br 2.68 2.1 2.7; I 2.16 1.95 2.7; OH 3.45 2.4 2.5; OR 3.32 2.2 2.1; OPh 3.79 2.72 3.0; OCOR 3.67 2.85 3.5;
    NH2 2.45 1.45 1.55; NHR 2.42 1.38 1.4; NR2 2.25 1.2 1.4; NPh 2.9 1.9 2.1; NAr 3.7 2.72 2.85; NCOR 2.9 2.02 2.55; NO2 4.33 3.12 3.1; SH 2.05 1.28 1.6; SR 2.1 1.25 1.45; SO 2.6 1.45 1.3; SO2 2.95 1.75 1.65;
    Ph 2.34 1.37 1.4; COR 2.14 1.18 1.05; CHO 2.2 1.17 0.9; COOH 2.1 1.1 1.06; COOR 2.05 1.06 1.05; CON 2.05 0.97 1.0; COCl 2.66 1.6 1.5; CN 2.05 1.1 1.17; C=C 1.7 0.77 0.8; C#C 1.8 0.93 1.1; alkyl 0.88 0 0`);
/** What a group one carbon further adds. */
const BETA = table('F 0.3; Cl 0.55; Br 0.65; I 0.65; OH 0.34; OR 0.32; OPh 0.45; OCOR 0.38; NH2 0.2; NHR 0.2; NR2 0.17; NPh 0.35; NAr 0.55; NCOR 0.25; NO2 0.7; SH 0.4; SR 0.35; SO 0.4; SO2 0.45; Ph 0.36; COR 0.2; CHO 0.25; COOH 0.3; COOR 0.27; CON 0.27; COCl 0.4; CN 0.42; C=C 0.12; C#C 0.25; alkyl 0');
const RING_H = { 3: -1, 4: 0.7, 5: 0.25, 6: 0.17 };
const falling = (list, by) => list.slice().sort((a, b) => Math.abs(b) - Math.abs(a)).reduce((s, x, i) => s + x * by[Math.min(i, by.length - 1)], 0);

/** The group on an sp3 carbon; a nitrogen within an aromatic ring (NAr) takes more than one beside it. */
const onChain = (m, from, to) => (el(m, to) === 'N' && m.atoms[to].aromatic ? 'NAr' : groupAt(m, from, to));

function sp3H(m, i) {
    const h = m.atoms[i].h, groups = m.near[i].map((n) => onChain(m, i, n.to)), col = h === 3 ? 0 : h === 2 ? 1 : 2, own = groups.filter((g) => g !== 'alkyl');
    if (h === 4) return 0.23;
    let beta = 0;
    m.near[i].forEach((n, k) => { if (groups[k] === 'alkyl' && el(m, n.to) === 'C') beta += falling(m.near[n.to].filter((x) => x.to !== i).map((x) => BETA[onChain(m, n.to, x.to)] || 0), [1, 0.6, 0.4]); });
    if (own.some((g) => /^(F|Cl|Br|I|O.*|N.*)$/.test(g))) beta *= 0.3;
    const ring = ringSize(m, i), ringed = ring && !own.some((g) => /^CO/.test(g)) ? RING_H[ring] || 0 : 0;
    // In a ring of six the nitrogen stands beside a C=O, as in pyridones.
    if (h === 3) return ALPHA[groups[0] || 'alkyl'][0] + beta - (groups[0] === 'NAr' && ringSize(m, m.near[i][0].to) === 6 ? 0.2 : 0);
    return (h === 2 ? 1.25 : 1.5) + falling(own.map((g) => ALPHA[g][col]), h === 2 ? [1, 0.85] : [1, 0.85, 0.4]) + beta + ringed;
}

// ---- Protons on double bonds: 5.25 + geminal + cis + trans ----

const ETHENE = table(`alkyl 0.45 -0.22 -0.28; ring 0.69 -0.25 -0.28; CO 0.64 -0.01 -0.02; CX 0.70 0.11 -0.04; CN1 0.58 -0.10 -0.08; CPh 1.05 -0.29 -0.32; CN 0.27 0.75 0.55; C#C 0.47 0.38 0.12; C=C 1.00 -0.09 -0.23; COR 1.10 1.12 0.87; COOH 0.97 1.41 0.71; COOR 0.80 1.18 0.55;
    CHO 1.02 0.95 1.17; CON 1.37 0.98 0.46; COCl 1.11 1.46 1.01; OR 1.22 -1.07 -1.21; OPh 1.21 -0.60 -1.00; OH 1.22 -1.07 -1.21; OCOR 2.11 -0.35 -0.64; F 1.54 -0.40 -1.02; Cl 1.08 0.18 0.13; Br 1.07 0.45 0.55; I 1.14 0.81 0.88; NH2 0.80 -1.26 -1.21; NHR 0.80 -1.26 -1.21; NR2 0.80 -1.26 -1.21; NPh 1.17 -0.53 -0.99; NCOR 2.08 -0.57 -0.72;
    Ph 1.38 0.36 -0.07; SR 1.11 -0.29 -0.13; SH 1.11 -0.29 -0.13; SO 1.27 0.67 0.41; SO2 1.55 1.16 0.93; NO2 1.87 1.30 0.62`);
function etheneKey(m, from, to, shared) {
    const g = groupAt(m, from, to);
    if (g !== 'alkyl') return g;
    if (shared) return 'ring';
    const next = m.near[to].map((n) => groupAt(m, to, n.to));
    return next.some((x) => /^O/.test(x)) ? 'CO' : next.some((x) => ['Cl', 'Br', 'F', 'I'].includes(x)) ? 'CX' : next.some((x) => /^N/.test(x) && x !== 'NO2') ? 'CN1' : next.includes('Ph') ? 'CPh' : 'alkyl';
}
/** Whether x on a and y on b are on one side of a=b: from the marks, from a small ring they share, or null when it is not said. */
export function sameSide(m, a, b, x, y) {
    if (m.rings.some((r) => r.length < 8 && [a, b, x, y].every((i) => r.includes(i)))) return true;
    for (const s of sideMarks(m)) {
        const swap = s.a === b && s.b === a;
        if (!swap && !(s.a === a && s.b === b)) continue;
        const [p, q] = swap ? [s.y, s.x] : [s.x, s.y];
        return (p !== x) === (q !== y) ? s.same : !s.same;
    }
    return null;
}
/** The protons of a =CH- or =CH2 carbon: [{ n, shift, cis }], `cis` the group across the bond that is on their side. */
function sp2H(m, i) {
    const p = doubleTo(m, i, 'C').to, mine = m.near[i].filter((n) => n.to !== p).map((n) => n.to), theirs = m.near[p].filter((n) => n.to !== i).map((n) => n.to), small = (a, b) => m.rings.some((r) => r.length < 8 && r.includes(a) && r.includes(b));
    const base = 5.25 + mine.reduce((s, x) => s + ETHENE[etheneKey(m, i, x, small(i, x) && small(i, p))][0], 0), across = (y, col) => ETHENE[etheneKey(m, p, y, small(p, y) && small(i, p))][col], mean = (y) => (across(y, 1) + across(y, 2)) / 2;
    if (m.atoms[i].h === 2) {
        if (!theirs.length) return [{ n: 2, shift: 5.40, cis: null }];
        const [y, z] = theirs, one = (c, t) => 5.25 + (c === undefined ? 0 : across(c, 1)) + (t === undefined ? 0 : across(t, 2));
        return [{ n: 1, shift: one(y, z), cis: y }, { n: 1, shift: one(z, y), cis: z ?? null }];
    }
    let add = 0, cis = null;
    for (const y of theirs) { const same = mine.length ? sameSide(m, i, p, mine[0], y) : null; add += same === null ? mean(y) : across(y, same ? 2 : 1); if (same === false) cis = y; }
    return [{ n: 1, shift: base + add, cis }];
}

// ---- Aromatic rings: what stands there without substituents, and what a substituent adds beside, across one, and opposite ----

const RING_BASE = {   // protons, carbons, by the numbers of nomen.js; '3a' and the like carry no proton
    benzene: { H: { 1: 7.29 }, C: { 1: 128.4 } },
    pyridine: { H: { 2: 8.6, 3: 7.27, 4: 7.66 }, C: { 2: 149.9, 3: 123.7, 4: 135.9 } }, pyrimidine: { H: { 2: 9.26, 4: 8.78, 5: 7.36 }, C: { 2: 159, 4: 157, 5: 122 } }, pyrazine: { H: { 2: 8.6 }, C: { 2: 145.2 } }, pyridazine: { H: { 3: 9.2, 4: 7.5 }, C: { 3: 151.5, 4: 126.5 } },
    '1H-pyrrole': { H: { 2: 6.8, 3: 6.25 }, C: { 2: 118, 3: 108 } }, furan: { H: { 2: 7.42, 3: 6.37 }, C: { 2: 142.7, 3: 109.5 } }, thiophene: { H: { 2: 7.32, 3: 7.1 }, C: { 2: 125.1, 3: 126.9 } }, '1H-imidazole': { H: { 2: 7.7, 4: 7.12, 5: 7.12 }, C: { 2: 135.3, 4: 121.9, 5: 121.9 } }, '1H-pyrazole': { H: { 3: 7.6, 4: 6.33, 5: 7.6 }, C: { 3: 133.5, 4: 105, 5: 133.5 } },
    naphthalene: { H: { 1: 7.84, 2: 7.48 }, C: { 1: 127.9, 2: 125.8, '4a': 133.5 } }, quinoline: { H: { 2: 8.91, 3: 7.38, 4: 8.13, 5: 7.8, 6: 7.53, 7: 7.7, 8: 8.11 }, C: { 2: 150.3, 3: 121, 4: 135.9, '4a': 128.2, 5: 127.7, 6: 126.5, 7: 129.4, 8: 129.4, '8a': 148.3 } },
    '1H-indole': { H: { 2: 7.18, 3: 6.54, 4: 7.65, 5: 7.12, 6: 7.19, 7: 7.38 }, C: { 2: 124.2, 3: 102.5, '3a': 127.8, 4: 120.7, 5: 121.9, 6: 119.8, 7: 111, '7a': 135.7 } },
};
const TWIN = { benzene: () => '1', pyridine: (l) => ({ 5: '3', 6: '2' }[l] || l), pyrazine: () => '2', pyrimidine: (l) => ({ 6: '4' }[l] || l), pyridazine: (l) => ({ 5: '4', 6: '3' }[l] || l), naphthalene: (l) => (/a$/.test(l) ? '4a' : ['1', '4', '5', '8'].includes(l) ? '1' : '2'), '1H-pyrrole': (l) => ({ 4: '3', 5: '2' }[l] || l), furan: (l) => ({ 4: '3', 5: '2' }[l] || l), thiophene: (l) => ({ 4: '3', 5: '2' }[l] || l) };
const BENZENE_H = table(`Me -0.17 -0.09 -0.17; alkyl -0.13 -0.06 -0.16; C=C 0.06 -0.03 -0.10; C#C 0.20 -0.02 0.00; Ph 0.30 0.12 0.05; F -0.26 0.00 -0.20; Cl 0.03 -0.02 -0.09; Br 0.18 -0.08 -0.04; I 0.39 -0.21 0.00; OH -0.53 -0.14 -0.44; OR -0.45 -0.07 -0.41; OPh -0.33 -0.03 -0.22; OCOR -0.22 0.02 -0.13;
    NH2 -0.71 -0.22 -0.62; NHR -0.78 -0.17 -0.70; NR2 -0.62 -0.12 -0.65; NPh -0.30 -0.08 -0.40; NCOR 0.16 -0.03 -0.24; NO2 0.95 0.24 0.38; CN 0.34 0.14 0.28; CHO 0.57 0.22 0.32; COR 0.63 0.13 0.24; COOH 0.82 0.17 0.29; COOR 0.72 0.11 0.24; CON 0.53 0.12 0.18; COCl 0.80 0.20 0.36; SH -0.08 -0.16 -0.22; SR -0.05 -0.05 -0.17; SO 0.35 0.2 0.2; SO2 0.63 0.24 0.32`);
const BENZENE_C = table(`Me 9.3 0.6 -0.2 -3.1; Et 15.7 -0.6 -0.1 -2.8; iPr 20.2 -2.2 -0.3 -2.8; tBu 22.4 -3.3 -0.4 -3.1; CO 12.4 -1.4 0.1 -1.0; C=C 9.1 -2.3 0.0 -0.7; C#C -6.1 3.8 -0.2 -0.1; Ph 12.9 -1.2 0.4 -1.1; F 34.6 -13.1 1.5 -4.5; Cl 6.0 0.3 1.4 -1.9; Br -5.8 3.2 1.6 -1.6; I -34.0 8.9 1.6 -1.1; OH 26.9 -12.9 1.3 -7.5; OR 31.3 -14.4 1.1 -7.7; OPh 28.9 -9.5 1.3 -5.2; OCOR 22.4 -7.0 1.0 -2.6;
    NH2 18.1 -13.3 0.9 -9.9; NHR 21.0 -16.0 0.8 -11.2; NR2 22.3 -15.7 0.7 -11.8; NPh 14.7 -10.6 0.9 -7.5; NCOR 9.6 -8.3 0.5 -4.1; NO2 19.8 -4.9 0.9 6.2; CN -16.0 3.6 0.7 4.4; CHO 8.0 1.3 0.6 6.0; COR 8.7 0.0 0.1 4.6; COOH 1.0 1.8 0.1 5.3; COOR 2.0 1.2 -0.1 4.4; CON 5.0 -1.1 0.1 3.3; COCl 4.8 2.9 0.6 6.9; SH 2.1 0.7 0.3 -3.2; SR 10.0 -1.9 0.2 -3.6; SO 17.0 -4.5 1.0 2.5; SO2 12.5 -1.2 0.9 5.0`);
const benzylic = (m, x) => { const l = m.near[x].map((n) => groupAt(m, x, n.to)), c = m.near[x].length; return l.some((g) => /^(O|N)/.test(g)) ? 'CO' : { 1: 'Me', 2: 'Et', 3: 'iPr', 4: 'tBu' }[c] || 'Et'; };

/** An atom of an aromatic ring: its base and what the substituents of its rings add; `col` 'H' or 'C'. `rough` where the ring is in no table. */
function onRing(m, i, places, col) {
    const at = places.get(i), base = at && RING_BASE[at.ring], label = at && (TWIN[at.ring] || ((l) => l))(at.label), found = base && base[col][label];
    // In rings of no table a carbon with =O on it, as in caffeine, stands apart from the others.
    let v = found ?? (col === 'H' ? 7.4 : doubleTo(m, i, 'O') ? 158 : 128);
    const seen = new Set();
    for (const r of m.rings.filter((x) => x.includes(i) && x.every((a) => m.atoms[a].aromatic))) {
        const k = r.indexOf(i);
        r.forEach((a, j) => {
            const d = Math.min(Math.abs(j - k), r.length - Math.abs(j - k));
            if (seen.has(a)) return;
            seen.add(a);
            for (const n of m.near[a]) {
                if (n.bond.aromatic || (el(m, a) !== 'C' && col === 'C')) continue;
                let g = groupAt(m, a, n.to);
                if (g === '=O') continue;
                if (g === 'alkyl' && el(m, n.to) === 'C') g = col === 'C' ? benzylic(m, n.to) : m.near[n.to].length === 1 ? 'Me' : 'alkyl';
                const row = (col === 'H' ? BENZENE_H : BENZENE_C)[g];
                if (!row) continue;
                const steps = col === 'H' ? [0, ...row] : row;
                v += r.length === 6 ? steps[d] : d < 2 ? steps[d] : (steps[2] + steps[3]) / 2;
            }
        });
    }
    return { shift: v, rough: found === undefined };
}

/**
 * The protons on atom i: [{ n, shift, spread, exchange, cis }]. `spread` is how far off such a value commonly is;
 * `exchange` marks those on O, N and S, which come anywhere in a wide range and couple with nothing.
 */
export function protonShifts(m, i, places) {
    const { h, el: e, aromatic } = m.atoms[i];
    if (!h) return [];
    const near = m.near[i].map((n) => n.to), one = (shift, spread, more = {}) => [{ n: h, shift, spread, ...more }], loose = { exchange: true };
    if (e === 'O') return near.some((x) => el(m, x) === 'C' && carbonKind(m, x) === 'carbonyl') ? one(11, 1.5, loose) : near.some((x) => flat(m, x)) ? one(5.4, 1.5, loose) : near.length ? one(2.3, 1.5, loose) : one(1.6, 1, loose);
    if (e === 'N') return aromatic ? one(8.5, 1.5, loose) : groupAt(m, -1, i) === 'NCOR' ? one(6.2, 1.2, loose) : near.some((x) => flat(m, x)) ? one(3.7, 0.7, loose) : one(1.5, 1, loose);
    if (e === 'S') return one(near.some((x) => flat(m, x)) ? 3.4 : 1.5, 0.5, loose);
    if (e !== 'C') return [];
    if (aromatic) { const r = onRing(m, i, places, 'H'); return one(r.shift, r.rough ? 0.8 : 0.2); }
    switch (carbonKind(m, i)) {
        case 'sp3': return one(sp3H(m, i), near.some((x) => onChain(m, i, x) === 'NAr') ? 0.35 : 0.25);
        case 'sp2': return sp2H(m, i).map((x) => ({ ...x, spread: 0.3 }));
        case 'sp': return one(near.some((x) => m.near[x].some((n) => n.to !== i && flat(m, n.to))) ? 3.06 : 1.95, 0.25);
        case 'carbonyl': { const k = carbonylKind(m, i), x = near.find((y) => el(m, y) === 'C'); return one(k !== 'CHO' ? 8.04 : x === undefined ? 9.6 : m.atoms[x].aromatic ? 10 : flat(m, x) ? 9.55 : 9.77, 0.2); }
        default: return one(4.7, 1);
    }
}

// ---- Carbon ----

const METHYL_C = table('F 72; Cl 25.6; Br 9.8; I -22; OH 50.4; OR 58.8; OPh 55.2; OCOR 51.6; NH2 28.3; NHR 36; NR2 46.5; NPh 38; NAr 33; NCOR 34; NO2 62; SH 6.5; SR 18.5; SO 40.8; SO2 43.5; Ph 21.4; COR 30; CHO 30.9; COOH 20.8; COOR 21; CON 21.5; COCl 33.6; CN 1.9; C=C 19; C#C 3.7');
/** In place of a hydrogen: at the carbon of a chain's end, at one within a chain, one further, two further. */
const CHAIN_C = table(`F 68 72 9 -4; Cl 31 36 10.5 -4.5; Br 20 27 11 -3.5; I -7 4 11 -1.5; OH 48 46 9.5 -5.5; OR 58 52 8 -5; OPh 55 53 7 -4; OCOR 52 50 6.5 -3.5; NH2 29 27 11 -5; NHR 37 32 8 -4; NR2 41 37 6 -3; NPh 33 31 8 -4; NAr 35 33 9.5 -4; NCOR 29 26 8 -3.5; NO2 63 61 4.5 -4; SH 11 11 11.5 -4; SR 19 18 7 -3; SO 40 38 1 -3; SO2 42 40 1 -3;
    Ph 23 17 9 -2; COR 30 24 1.2 -2; CHO 31 25 0 -2; COOH 21 17 2.5 -2; COOR 20.5 17 3 -2; CON 22 17.5 3 -1.5; COCl 33 28 3 -2; CN 4 4.5 3.5 -3; C=C 20 16 6 -0.5; C#C 4.5 6 5.5 -3.5`);
const CROWDED = { 1: { 3: -1.1, 4: -3.4 }, 2: { 3: -2.5, 4: -7.2 }, 3: { 2: -3.7, 3: -8.5, 4: -10 }, 4: { 1: -1.5, 2: -8.4, 3: -12 } };
const RING_C = { 3: -18.7, 4: -2.9, 5: -8.7, 6: -5.3, 7: -1.3 };
const isChain = (m, i) => el(m, i) === 'C' && carbonKind(m, i) === 'sp3';

function sp3C(m, i) {
    const groups = (a, but) => m.near[a].filter((n) => n.to !== but && !isChain(m, n.to)).map((n) => onChain(m, a, n.to)).filter((g) => CHAIN_C[g]);
    const mine = groups(i, -1);
    if (!m.near[i].length) return -2.3;
    if (m.atoms[i].h === 3 && mine.length) return METHYL_C[mine[0]];
    const far = new Map([[i, 0]]), from = new Map([[i, -1]]), line = [i], links = (a) => m.near[a].filter((n) => isChain(m, n.to));
    for (const v of line) for (const { to } of links(v)) if (!far.has(to) && far.get(v) < 5) { far.set(to, far.get(v) + 1); from.set(to, v); line.push(to); }
    let v = -2.3;
    const own = links(i).length;
    for (const [a, d] of far) {
        if (!d) continue;
        v += [0, 9.1, 9.4, -2.5, 0.3, 0.1][d];
        if (d === 1) v += (CROWDED[own] || {})[links(a).length] || 0;
        if (d < 3) for (const g of groups(a, from.get(a))) v += CHAIN_C[g][d + 1];
    }
    v += falling(mine.map((g) => CHAIN_C[g][own > 1 ? 1 : 0]), [1, 0.9, 0.7, 0.6]);
    const size = ringSize(m, i);
    if (size) { const ring = m.rings.find((r) => r.length === size && r.includes(i)), other = ring.filter((a) => !isChain(m, a)), hetero = other.length && other.every((a) => el(m, a) !== 'C'); v += !other.length ? RING_C[size] || 0 : size === 3 ? -32 : hetero ? { 5: -3.7, 6: -5.3 }[size] || 0 : 0; }
    return v;
}

const ETHENE_C = table('Cl 2.8 -6.1; Br -8.6 -0.9; I -38.1 7; F 24.9 -34.3; OR 29.4 -38.9; OPh 28 -32; OH 28 -35; OCOR 18.4 -26.7; NH2 24 -30; NHR 24 -30; NR2 28 -32; NPh 12 -25; NCOR 6.5 -29.2; NO2 22.3 -0.9; Ph 12.5 -11; C=C 13.6 -7; C#C -6 5.6; CHO 15.3 14.5; COR 13.8 4.7; COOH 5 9.8; COOR 6.3 7; CON 7.5 3.5; COCl 8.1 14; CN -15.1 14.2; SR 9 -12.8; SH 9 -12.8; SO 16 0; SO2 14.3 7.9');
function sp2C(m, i) {
    const p = doubleTo(m, i, 'C').to, sides = [[i, p, 0], [p, i, 1]], small = ringSize(m, i);
    let v = 123.3;
    for (const [a, b, col] of sides) for (const n of m.near[a]) {
        if (n.to === b) continue;
        const g = groupAt(m, a, n.to);
        if (ETHENE_C[g]) { v += ETHENE_C[g][col]; continue; }
        v += [10.6, -7.9][col];
        for (const x of m.near[n.to]) if (x.to !== a) { const hetero = !['C'].includes(el(m, x.to)); v += [hetero ? 0 : 7.2, hetero ? 0 : -1.8][col]; }
    }
    if (!small) for (const x of m.near[i]) for (const y of m.near[p]) if (x.to !== p && y.to !== i && isChain(m, x.to) && isChain(m, y.to) && sameSide(m, i, p, x.to, y.to)) v -= 1.1;
    return v;
}
function carbonylC(m, i) {
    const rest = m.near[i].filter((n) => el(m, n.to) === 'C').map((n) => n.to), k = carbonylKind(m, i), joined = rest.filter((x) => flat(m, x)).length, longer = rest.reduce((s, x) => s + (isChain(m, x) ? m.near[x].filter((n) => el(m, n.to) === 'C').length - 1 : 0), 0), size = ringSize(m, i);
    if (k === 'COR') return (joined ? 198.5 - 2 * (joined - 1) : 207) + 2.3 * longer - (size ? 2.3 * longer - ({ 4: 1.5, 5: 11, 6: 4.5 }[size] || 4) : 0);
    if (k === 'CHO') return joined ? 192.8 : 200.5 + 2 * longer;
    const hetero = m.near[i].filter((n) => n.bond.order === 1 && el(m, n.to) !== 'C').map((n) => el(m, n.to));
    if (hetero.length > 1) return hetero.includes('N') ? (hetero.every((e) => e === 'N') ? 160 : 156) : 155.5;
    if (k === 'COCl') return 170 + 3 * longer - (joined ? 2 : 0);
    if (!rest.length) return k === 'CON' ? 162.6 : 161.3;
    const o = m.near[i].find((n) => n.bond.order === 1 && el(m, n.to) === 'O'), anhydride = o && groupAt(m, i, o.to) === 'OCOR';
    if (anhydride) return joined ? 162.5 : 166.8 + 3 * longer;
    if (k === 'COOH') return joined ? 172 : 176.5 + 2.9 * longer;
    if (k === 'COOR') return (joined ? 166.7 : 171 + 2.8 * longer) + (size === 5 ? 4 : 0);
    return joined ? 169 : 170.6 + 2.8 * longer + (size === 5 ? 3 : 0);
}
/** The shift of carbon i: { shift, spread }. */
export function carbonShift(m, i, places) {
    const near = m.near[i].map((n) => n.to), said = (shift, spread) => ({ shift, spread });
    if (m.atoms[i].aromatic) { const r = onRing(m, i, places, 'C'); return said(r.shift, r.rough ? 12 : 2.5); }
    switch (carbonKind(m, i)) {
        case 'sp3': return said(sp3C(m, i), 3.5);
        case 'sp2': return said(sp2C(m, i), 5);
        case 'carbonyl': return said(carbonylC(m, i), 3.5);
        case 'nitrile': return said(near.some((x) => flat(m, x)) ? 118.7 : 116.5 + 1.8 * near.filter((x) => isChain(m, x)).reduce((s, x) => s + m.near[x].filter((n) => el(m, n.to) === 'C').length - 1, 0), 2);
        case 'sp': { const p = m.near[i].find((n) => n.bond.order === 3).to, arene = (a) => m.near[a].some((n) => n.bond.order === 1 && flat(m, n.to)); return said(m.atoms[i].h ? (arene(p) ? 77.2 : 68.5) : m.atoms[p].h ? (arene(i) ? 83.6 : 84) : arene(i) ? 80.5 : arene(p) ? 90 : 80, 4); }
        default: return said(doubleTo(m, i, 'N') ? 160 : 150, 25);
    }
}
