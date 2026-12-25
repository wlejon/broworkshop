// lib/chem/cip.js: R and S, E and Z, by the order of Cahn, Ingold and Prelog.
//
// Neighbours are ranked by atomic number, sphere by sphere outward (rule 1a), an atom that a double bond or a ring leads back to
// counting once more without neighbours of its own. Neighbours that only differ in isotopes or in hands of their own come out equal.

import { ELEMENTS } from './elements.js';
import { odd } from './embed.js';
import { ChemError } from './formula.js';

/** The neighbours `list` of atom `at` (-1 for its hydrogen), highest first; null when two of them are equal. */
function ranked(m, at, list) {
    let budget = 30000;
    const z = (i) => ELEMENTS.get(m.atoms[i].el).number, start = { v: at, up: null };
    const real = (v, up) => ({ z: z(v), v, up, kids: null }), twin = (n) => ({ z: n, kids: [] });
    const kids = (n) => {
        if (n.kids) return n.kids;
        const out = [], a = m.atoms[n.v];
        if ((budget -= m.near[n.v].length + 1) < 0) throw new ChemError('the groups about this atom are too much alike to be ranked');
        for (const { to, bond } of m.near[n.v]) {
            if (to !== n.up.v) { let p = n.up; while (p && p.v !== to) p = p.up; out.push(p ? twin(z(to)) : real(to, n)); }
            for (let k = 1; k < bond.order; k++) out.push(twin(z(to)));
        }
        for (let k = 0; k < a.h; k++) out.push(twin(1));
        return (n.kids = out.sort(compare));
    };
    const compare = (x, y) => {
        if (x.z !== y.z) return y.z - x.z;
        let p = [x], q = [y];
        for (;;) {
            const a = p.map(kids), b = q.map(kids);
            for (let i = 0; i < a.length; i++) for (let k = 0; k < Math.max(a[i].length, b[i].length); k++) { const d = (b[i][k] ? b[i][k].z : 0) - (a[i][k] ? a[i][k].z : 0); if (d) return d; }
            p = a.flat(); q = b.flat();
            if (!p.length) return 0;
        }
    };
    const l = list.map((i) => ({ i, node: i < 0 ? twin(1) : real(i, start) })).sort((a, b) => compare(a.node, b.node));
    return l.some((n, i) => i && compare(l[i - 1].node, n.node) === 0) ? null : l.map((n) => n.i);
}

/** The neighbours of a centre as its hand is read, the lowest first and then from the highest down; null when it is no centre. */
function reading(m, i) {
    const a = m.atoms[i], list = m.near[i].map((n) => n.to);
    if (a.h === 1) list.push(-1);
    if (list.length !== 4 || a.h > 1) return null;
    const r = ranked(m, i, list);
    return r && [r[3], r[0], r[1], r[2]];
}
/** 'R' or 'S' for an atom whose arrangement is given; null when two of its neighbours are equal. */
export function handOf(m, i) {
    const a = m.atoms[i], list = a.turn && a.order.length === 4 ? reading(m, i) : null;
    return list && ((odd(list, a.order) ? a.turn === '@@' : a.turn === '@') ? 'R' : 'S');
}
/** Gives an atom the hand 'R' or 'S'. */
export function setHand(m, i, hand) {
    const list = reading(m, i);
    if (!list) throw new ChemError(`there is no ${hand} here: the atom has no four different neighbours`);
    m.atoms[i].order = list; m.atoms[i].turn = hand === 'R' ? '@' : '@@';
}

const highest = (m, end, other) => { const l = m.near[end].filter((n) => n.to !== other).map((n) => n.to); if (m.atoms[end].h > 1 || !l.length) return null; const r = l.length < 2 ? l : ranked(m, end, l); return r && r[0]; };
/** 'E' or 'Z' for one of `sideMarks(m)`; null when an end holds two of the same. */
export function sideOf(m, s) {
    const x = highest(m, s.a, s.b), y = highest(m, s.b, s.a);
    if (x === null || y === null) return null;
    return ((x !== s.x) === (y !== s.y) ? s.same : !s.same) ? 'Z' : 'E';
}
/** Gives a double bond its arrangement: 'E', 'Z', or 'cis', 'trans' where each end holds one group. */
export function setSide(m, bond, how) {
    const plain = how === 'cis' || how === 'trans', alone = (i, o) => { const l = m.near[i].filter((n) => n.to !== o); return l.length === 1 ? l[0].to : null; };
    const [x, y] = plain ? [alone(bond.a, bond.b), alone(bond.b, bond.a)] : [highest(m, bond.a, bond.b), highest(m, bond.b, bond.a)];
    if (x === null || y === null) throw new ChemError(`this double bond has no ${how} form`);
    bond.sides = { x, y, same: how === 'Z' || how === 'cis' };
}
