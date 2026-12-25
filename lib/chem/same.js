// lib/chem/same.js: whether two molecules are one, however they were written.

import { embed, odd } from './embed.js';
import { sideMarks } from './layout.js';
import { Molecule } from './smiles.js';

/** A copy, in which the rings of six electrons are aromatic also where they were written with double bonds. */
export function aromatized(m) {
    const atoms = m.atoms.map((a) => ({ ...a, order: a.order.slice() })), bonds = m.bonds.map((b) => ({ ...b })), out = new Molecule(atoms, bonds, m.source), rings = out.rings.filter((r) => r.length === 5 || r.length === 6);
    const gives = (i) => {
        const pair = out.near[i].find((n) => n.bond.order === 2);
        if (pair) return out.near[i].filter((n) => n.bond.order === 2).length === 1 && out.inRing(pair.bond) && rings.some((r) => r.includes(i) && r.includes(pair.to)) ? 1 : NaN;
        return atoms[i].charge === 0 && ((atoms[i].el === 'N' && out.near[i].length + atoms[i].h === 3) || ((atoms[i].el === 'O' || atoms[i].el === 'S') && out.near[i].length === 2 && !atoms[i].h)) ? 2 : NaN;
    };
    for (const r of rings) {
        if (r.reduce((s, i) => s + gives(i), 0) !== 6) continue;
        r.forEach((a, k) => { atoms[a].aromatic = true; out.bond(a, r[(k + 1) % r.length]).aromatic = true; });
    }
    return out;
}

/** A number for each atom of several molecules, equal where nothing about their surroundings tells them apart. */
export function classes(list) {
    let now = list.map((m) => m.atoms.map((a) => `${a.el},${a.charge},${a.h},${a.iso},${m.near[a.i].length}`)), kinds = 0;
    for (;;) {
        const id = new Map(), num = (s) => { if (!id.has(s)) id.set(s, id.size); return id.get(s); }, n = now.map((l) => l.map(num));
        if (id.size === kinds) return n;
        kinds = id.size;
        now = list.map((m, k) => m.atoms.map((a) => `${n[k][a.i]}|${m.near[a.i].map((x) => `${x.bond.aromatic ? 'a' : x.bond.order}:${n[k][x.to]}`).sort().join(' ')}`));
    }
}

/** Whether two molecules are the same; with `hands` false, whether they are but for the arrangement in space. */
export function sameMolecule(a, b, { hands = true } = {}) {
    if (a.atoms.length !== b.atoms.length || a.bonds.length !== b.bonds.length) return false;
    const x = aromatized(a), y = aromatized(b), [p, q] = classes([x, y]);
    if (p.slice().sort().join() !== q.slice().sort().join()) return false;
    const outside = (m) => sideMarks(m).filter((s) => !m.inRing(s.bond)), centres = (m) => m.atoms.filter((c) => c.turn && c.order.length === 4), sx = outside(x), sy = outside(y);
    if (hands && (centres(x).length !== centres(y).length || sx.length !== sy.length)) return false;
    return embed(x.near.map((l) => l.map((n) => n.to)), y.near.map((l) => l.map((n) => n.to)), {
        fits: (i, j) => p[i] === q[j],
        joined: (i, k, j, l) => { const u = x.bond(i, k), v = y.bond(j, l); return u.aromatic ? v.aromatic : !v.aromatic && u.order === v.order; },
    }, (map) => {
        if (!hands) return true;
        const to = (i) => (i < 0 ? -1 : map[i]);
        return centres(x).every((c) => { const d = y.atoms[map[c.i]]; return d.turn && d.order.length === 4 && odd(c.order.map(to), d.order) === (c.turn !== d.turn); })
            && sx.every((s) => sy.some((t) => {
                if (t.a === map[s.a] && t.b === map[s.b]) return s.same === ((t.x !== map[s.x]) !== (t.y !== map[s.y]) ? !t.same : t.same);
                if (t.a === map[s.b] && t.b === map[s.a]) return s.same === ((t.x !== map[s.y]) !== (t.y !== map[s.x]) ? !t.same : t.same);
                return false;
            }));
    });
}
