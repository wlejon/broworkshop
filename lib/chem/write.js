// lib/chem/write.js: a molecule written as SMILES.

import { odd } from './embed.js';
import { ChemError } from './formula.js';
import { sideMarks } from './layout.js';
import { VALENCE, fits } from './smiles.js';

/** A SMILES that `smiles` reads as the same molecule. It is not a canonical one: another order of the atoms gives another text. */
export function toSMILES(m) {
    const seen = new Set(), kids = m.atoms.map(() => []), closing = m.atoms.map(() => []), used = new Set(), up = marks(m);
    let digits = 0;
    // First the tree, then the text: a ring's bond is known to be one only when its far end has been reached.
    const visit = (v) => {
        seen.add(v);
        const size = (n) => (n.bond.order > 1 && !n.bond.aromatic ? 0 : m.near[n.to].length > 1 ? 2 : 1);
        for (const { to, bond } of m.near[v].slice().sort((a, b) => size(a) - size(b))) {
            if (used.has(bond.i)) continue;
            used.add(bond.i);
            if (seen.has(to)) { const n = ++digits; closing[to].push({ to: v, bond, n, opens: true }); closing[v].push({ to, bond, n, opens: false }); } else { kids[v].push({ to, bond }); visit(to); }
        }
    };
    const sign = (b, from, to) => {
        if (b.aromatic) return '';
        if (up.has(b.i)) { const u = up.get(b.i); return (u.at === from ? u.up : !u.up) ? '/' : '\\'; }
        return b.order === 1 ? (m.atoms[from].aromatic && m.atoms[to].aromatic ? '-' : '') : { 2: '=', 3: '#', 4: '$' }[b.order];
    };
    const letters = (a, parent) => {
        const total = m.near[a.i].reduce((s, n) => s + n.bond.order, 0), can = VALENCE[a.el], sym = a.aromatic ? a.el.toLowerCase() : a.el;
        const plain = can && !a.charge && !a.iso && !a.turn && !(a.aromatic && a.h && a.el !== 'C') && (fits(a.el, can, total) ?? NaN) - total === a.h;
        if (plain) return sym;
        const written = [...(parent < 0 ? [] : [parent]), ...(a.h ? [-1] : []), ...closing[a.i].map((c) => c.to), ...kids[a.i].map((k) => k.to)];
        const turn = a.turn && a.order.length === 4 ? (odd(written, a.order) ? (a.turn === '@' ? '@@' : '@') : a.turn) : '';
        const q = Math.abs(a.charge);
        return `[${a.iso || ''}${sym}${turn}${a.h ? `H${a.h > 1 ? a.h : ''}` : ''}${a.charge ? `${a.charge > 0 ? '+' : '-'}${q > 1 ? q : ''}` : ''}]`;
    };
    const text = (v, parent) => {
        const rings = closing[v].map((c) => `${c.opens ? sign(c.bond, v, c.to) : ''}${c.n > 9 ? `%${c.n}` : c.n}`).join('');
        const arms = kids[v].map((k) => sign(k.bond, v, k.to) + text(k.to, v));
        return letters(m.atoms[v], parent) + rings + arms.map((s, i) => (i < arms.length - 1 ? `(${s})` : s)).join('');
    };
    return m.pieces.map((piece) => {
        const root = piece.find((i) => m.near[i].length <= 1) ?? piece[0];
        visit(root);
        if (digits > 99) throw new ChemError('too many rings to write');
        return text(root, -1);
    }).join('.');
}

/** For the single bonds beside double ones: bond -> { at, up }, whether its other end lies above the atom `at`. */
function marks(m) {
    const out = new Map(), above = (i, bond) => { const u = out.get(bond.i); return u && (u.at === i ? u.up : !u.up); };
    for (const s of sideMarks(m)) {
        const pick = (i, other, x) => m.near[i].find((n) => n.to !== other && n.bond.order === 1 && out.has(n.bond.i)) || m.near[i].find((n) => n.to === x);
        const p = pick(s.a, s.b, s.x), q = pick(s.b, s.a, s.y), same = (p.to !== s.x) === (q.to !== s.y) ? s.same : !s.same;
        let u = above(s.a, p.bond), v = above(s.b, q.bond);
        if (u !== undefined && v !== undefined && (u === v) !== same) throw new ChemError('the sides of these double bonds cannot be written');
        if (u === undefined) { u = v === undefined ? true : v === same; out.set(p.bond.i, { at: s.a, up: u }); }
        if (v === undefined) { v = u === same; out.set(q.bond.i, { at: s.b, up: v }); }
    }
    return out;
}
