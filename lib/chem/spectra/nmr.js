// lib/chem/spectra/nmr.js: the 1H and 13C spectra to be expected of a molecule, each signal with the atoms it comes from.
//
// Couplings are of the first order: n+1 lines for n neighbours with one coupling constant. Protons that are alike by what they are
// joined to count as one signal, so the two halves of a CH2 beside a centre with a hand are not told apart. Couplings through
// four bonds are given within benzene rings and in H-C#C-CH only.

import { ChemError } from '../formula.js';
import { carbonShift, protonShifts, sameSide } from './shifts.js';
import { carbonKind, el, letter, ready, ringPlaces, ringSize, tripleAt } from './kinds.js';

const NAMES = ['s', 'd', 't', 'q', 'quint', 'sext', 'sept', 'oct', 'non'];
/** The name of a multiplet by its couplings [{ J, n }]; those under 2 Hz only broaden it. */
export function multipletName(couplings) {
    const seen = couplings.filter((c) => c.J >= 2);
    if (!seen.length) return 's';
    if (seen.length > 3 || seen.some((c) => c.n >= NAMES.length)) return 'm';
    return seen.map((c) => NAMES[c.n]).join('');
}
/** The lines of a multiplet, [{ hz, part }], hz from its middle, the parts adding up to 1. */
export function multipletLines(couplings) {
    let lines = new Map([[0, 1]]);
    for (const { J, n } of couplings) for (let k = 0; k < n; k++) {
        const next = new Map();
        for (const [hz, part] of lines) for (const s of [-J / 2, J / 2]) { const at = Math.round((hz + s) * 1000) / 1000; next.set(at, (next.get(at) || 0) + part / 2); }
        lines = next;
    }
    return [...lines].map(([hz, part]) => ({ hz, part })).sort((a, b) => a.hz - b.hz);
}

/** The coupling in Hz between protons `a` on one carbon and `b` on another (or the same =CH2), 0 for none that shows. */
function coupling(m, a, b) {
    if (a.exchange || b.exchange || el(m, a.i) !== 'C' || el(m, b.i) !== 'C') return 0;
    if (a.i === b.i) return 1.8;
    const bond = m.bond(a.i, b.i), kinds = [carbonKind(m, a.i), carbonKind(m, b.i)], both = (x, y) => (kinds[0] === x && kinds[1] === y) || (kinds[0] === y && kinds[1] === x);
    if (!bond) {
        const ring = m.rings.find((r) => r.length === 6 && r.includes(a.i) && r.includes(b.i) && r.every((i) => m.atoms[i].aromatic));
        if (ring) { const d = Math.abs(ring.indexOf(a.i) - ring.indexOf(b.i)); return d === 2 || d === 4 ? 1.6 : 0; }
        const [acid, other] = kinds[0] === 'sp' ? [a, b] : [b, a];
        if (both('sp', 'sp3')) { const far = tripleAt(m, acid.i); return far && m.bond(far.to, other.i) ? 2.6 : 0; }
        return 0;
    }
    if (bond.aromatic) {
        const ring = m.rings.find((r) => r.includes(a.i) && r.includes(b.i) && r.every((i) => m.atoms[i].aromatic)), hetero = ring && ring.find((i) => el(m, i) !== 'C'), beside = hetero !== undefined && [a.i, b.i].some((i) => m.bond(i, hetero));
        if (!ring || ring.length === 6) return beside ? 4.9 : 7.8;
        return beside ? { O: 1.9, S: 5.2 }[el(m, hetero)] || 2.7 : 3.5;
    }
    if (bond.order === 2) {
        const size = ringSize(m, a.i) && m.inRing(bond) ? ringSize(m, a.i) : 0;
        if (size && size < 8) return { 3: 1, 4: 3, 5: 5.5, 6: 10 }[size] || 11;
        const subs = [a, b].map((x) => m.near[x.i].filter((n) => n.bond !== bond).map((n) => n.to));
        // A proton of =CH2 on the side of the other end's group is trans to the other end's proton.
        if (subs[0].length !== subs[1].length) { const two = subs[0].length ? b : a; return two.cis === null ? 10.4 : 17; }
        if (subs[0].length !== 1) return 10;
        const same = sameSide(m, a.i, b.i, subs[0][0], subs[1][0]);
        return same === null ? 13 : same ? 11 : 15.8;
    }
    if (kinds.includes('carbonyl')) return kinds.includes('sp2') ? 7.8 : 2;
    if (both('sp2', 'sp3')) return 6.5;
    if (both('sp2', 'sp2')) return 10.5;
    return both('sp3', 'sp3') ? 7.1 : 0;
}

/** `ready`, for what the tables of shifts cover: they have no groups with a charge, but for pairs as in nitro groups. */
function covered(given) {
    const out = ready(given), { m } = out, lone = m.atoms.find((a) => a.charge && !m.near[a.i].some((n) => m.atoms[n.to].charge * a.charge < 0));
    if (lone) throw new ChemError(`the shifts here are for uncharged groups, and ${lone.el} has a charge`);
    return out;
}
const finish = (kind, m, peaks, more) => { peaks.sort((a, b) => b.shift - a.shift); peaks.forEach((p, k) => { p.letter = letter(k); }); return { kind, molecule: m, peaks, ...more }; };

/**
 * The proton spectrum: { kind: '1H', molecule, mhz, peaks }. A peak is { letter, shift, spread, n (protons), atoms, name ('t'),
 * couplings [{ J, n, to: letter }], lines [{ shift, part }], exchange, tight }; `tight` marks one that lies so near what it couples
 * with that its lines lean and move in a measured spectrum.
 */
export function protonNMR(molecule, { mhz = 400 } = {}) {
    const { m, like } = covered(molecule), places = ringPlaces(m), all = m.atoms.flatMap((a) => protonShifts(m, a.i, places).map((p, k) => ({ ...p, i: a.i, key: `${like[a.i]}.${k}` }))), signals = new Map();
    // The two protons of =CH2 are one signal where the far end holds two groups of a kind.
    for (let k = all.length - 1; k > 0; k--) if (all[k].i === all[k - 1].i && Math.abs(all[k].shift - all[k - 1].shift) < 0.005) { all[k - 1].n += all[k].n; all.splice(k, 1); }
    for (const p of all) { if (!signals.has(p.key)) signals.set(p.key, { shift: 0, spread: p.spread, n: 0, atoms: [], exchange: !!p.exchange, one: p }); const s = signals.get(p.key); s.shift = (s.shift * s.n + p.shift * p.n) / (s.n + p.n); s.n += p.n; if (!s.atoms.includes(p.i)) s.atoms.push(p.i); }
    const peaks = [...signals].map(([key, s]) => {
        const found = new Map(), to = [];
        for (const q of all) if (q.key !== key) {
            const J = coupling(m, s.one, q);
            if (!J) continue;
            to.push({ J, key: q.key });
            const near = [...found.keys()].find((x) => Math.abs(x - J) < 0.35);
            found.set(near ?? J, (found.get(near ?? J) || 0) + q.n);
        }
        const couplings = [...found].map(([J, n]) => ({ J, n, to: [...new Set(to.filter((t) => Math.abs(t.J - J) < 0.35).map((t) => t.key))] })).sort((a, b) => b.J - a.J);
        return { key, shift: Math.round(s.shift * 100) / 100, spread: s.spread, n: s.n, atoms: s.atoms, name: s.exchange ? 'br s' : multipletName(couplings), couplings, exchange: s.exchange };
    });
    const out = finish('1H', m, peaks, { mhz }), by = new Map(peaks.map((p) => [p.key, p]));
    for (const p of peaks) {
        p.tight = p.couplings.some((c) => c.J > 2 && c.to.some((k) => Math.abs(by.get(k).shift - p.shift) * mhz < 8 * c.J));
        for (const c of p.couplings) c.to = c.to.map((k) => by.get(k).letter);
        p.lines = multipletLines(p.couplings).map(({ hz, part }) => ({ shift: p.shift + hz / mhz, part }));
    }
    for (const p of peaks) delete p.key;
    return out;
}

/** The carbon spectrum, protons decoupled: { kind: '13C', molecule, peaks: [{ letter, shift, spread, n (carbons), atoms, name ('CH3') }] }. */
export function carbonNMR(molecule) {
    const { m, like } = covered(molecule), places = ringPlaces(m), signals = new Map();
    for (const a of m.atoms) if (a.el === 'C') {
        const s = signals.get(like[a.i]);
        if (s) { s.n++; s.atoms.push(a.i); continue; }
        const { shift, spread } = carbonShift(m, a.i, places);
        signals.set(like[a.i], { shift: Math.round(shift * 10) / 10, spread, n: 1, atoms: [a.i], name: ['C', 'CH', 'CH2', 'CH3', 'CH4'][a.h] });
    }
    return finish('13C', m, [...signals.values()], {});
}

/** One line of a spectrum as it is reported: '4.05 (q, J = 7.1 Hz, 2H)', '60.5 (CH2)'. */
export function peakText(kind, p) {
    if (kind === '13C') return `${p.shift.toFixed(1)} (${p.name}${p.n > 1 ? `, ${p.n}C` : ''})`;
    const J = p.couplings ? p.couplings.filter((c) => c.J >= 2).map((c) => c.J.toFixed(1)) : [];
    return `${p.shift.toFixed(2)} (${p.name}${J.length && p.name !== 'm' ? `, J = ${J.join(', ')} Hz` : ''}, ${p.n}H)`;
}
