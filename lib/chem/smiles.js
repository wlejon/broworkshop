// lib/chem/smiles.js: molecules from SMILES.
//
//     smiles('CC(=O)Oc1ccccc1C(=O)O')
//
// A Molecule has `atoms` [{ i, el, charge, iso, h, aromatic, order, turn }] and `bonds` [{ i, a, b, order, aromatic, mark }].
// Aromatic rings are given alternating double bonds as they are read (`aromatic` stays set), so valences can be counted plainly.
// `turn` is '@' or '@@' for a centre, over the neighbours in `order` (-1 for its hydrogen); `mark` is '/' or '\' for a bond
// written from a to b.

import { ELEMENTS } from './elements.js';
import { ChemError, fromCounts } from './formula.js';

export const VALENCE = { B: [3], C: [4], N: [3, 5], O: [2], P: [3, 5], S: [2, 4, 6], F: [1], Cl: [1, 3, 5, 7], Br: [1, 3, 5, 7], I: [1, 3, 5, 7] };
/** Chlorine, bromine and iodine have more than one bond only where all are written: no hydrogen fills them up. */
export const fits = (el, can, used) => can.find((v) => v === used || (v > used && !(v > can[0] && ['Cl', 'Br', 'I'].includes(el))));
const PLAIN = /^(Cl|Br|[BCNOPSFI]|[bcnops])/, ORDERS = { '-': 1, '=': 2, '#': 3, $: 4, ':': 1.5, '/': 1, '\\': 1 };

export class Molecule {
    constructor(atoms, bonds, source = '') {
        this.atoms = atoms; this.bonds = bonds; this.source = source;
        this.near = atoms.map(() => []);   // by atom: [{ to, bond }]
        for (const b of bonds) { this.near[b.a].push({ to: b.b, bond: b }); this.near[b.b].push({ to: b.a, bond: b }); }
    }
    get charge() { return this.atoms.reduce((s, a) => s + a.charge, 0); }
    get formula() {
        const c = {};
        for (const a of this.atoms) { const k = `${a.iso || ''}${a.el}`; c[k] = (c[k] || 0) + 1; if (a.h) c.H = (c.H || 0) + a.h; }
        return fromCounts(c, this.charge);
    }
    bond(a, b) { const n = this.near[a].find((x) => x.to === b); return n ? n.bond : null; }
    /** The parts that hang together: lists of atoms. */
    get pieces() {
        if (this._pieces) return this._pieces;
        const seen = new Set(), out = [];
        for (const a of this.atoms) { if (seen.has(a.i)) continue; const list = [a.i]; seen.add(a.i); for (const i of list) for (const { to } of this.near[i]) if (!seen.has(to)) { seen.add(to); list.push(to); } out.push(list); }
        return (this._pieces = out);
    }
    /** A smallest set of smallest rings: each the atoms in their order round it. */
    get rings() { return this._rings || (this._rings = ringsOf(this)); }
    /** Whether a bond is part of a ring. */
    inRing(bond) { if (!this._ringBonds) this._ringBonds = ringBonds(this); return this._ringBonds.has(bond.i); }
    toString() { return this.source; }
}

/** Reads a SMILES. A ChemError says what is wrong and where. */
export function smiles(text) {
    const s = String(text).trim(), atoms = [], bonds = [], stack = [], open = new Map();
    let at = 0, last = -1, bond = '', bondAt = 0;
    const fail = (why, where = at) => { throw new ChemError(why, s, where); };
    if (!s) fail('there is no SMILES');
    const join = (a, b, how, slot = -1) => {
        if (a === b || bonds.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) fail('two atoms are joined twice');
        const both = atoms[a].aromatic && atoms[b].aromatic;
        bonds.push({ i: bonds.length, a, b, order: how ? ORDERS[how] : both ? 1.5 : 1, loose: !how && both, mark: how === '/' || how === '\\' ? how : '' });
        if (slot < 0) atoms[a].order.push(b); else atoms[a].order[slot] = b;
        atoms[b].order.push(a);
    };
    const put = (atom) => {
        atoms.push({ i: atoms.length, el: 'C', charge: 0, iso: 0, h: null, aromatic: false, order: [], turn: '', at, ...atom });
        const me = atoms.length - 1;
        if (last >= 0) join(last, me, bond); else if (bond) fail('a bond begins nowhere', bondAt);
        if (atoms[me].turn && atoms[me].h) atoms[me].order.push(-1);
        last = me; bond = '';
    };
    while (at < s.length) {
        const c = s[at], rest = s.slice(at), plain = PLAIN.exec(rest);
        if (plain) {
            const low = plain[0] === plain[0].toLowerCase();
            put({ el: low ? plain[0].toUpperCase() : plain[0], aromatic: low });
            at += plain[0].length;
        } else if (c === '[') {
            const m = /^\[(\d+)?(se|as|[bcnops]|[A-Z][a-z]?)(@@?)?(?:(H)(\d*))?(\++|-+|[+-]\d+)?(?::\d+)?\]/.exec(rest);
            if (!m) fail(rest.includes(']') ? 'this atom cannot be read' : '"]" is missing');
            const low = m[2][0] === m[2][0].toLowerCase(), el = low ? m[2][0].toUpperCase() + m[2].slice(1) : m[2], q = m[6] || '';
            if (!ELEMENTS.has(el)) fail(`there is no element ${el}`);
            const size = /\d/.test(q) ? Number(q.slice(1)) : q.length;
            put({ el, aromatic: low, iso: Number(m[1] || 0), turn: m[3] || '', h: m[4] ? Number(m[5] || 1) : 0, charge: q[0] === '-' ? -size : size });
            at += m[0].length;
        } else if (c === '(') { if (last < 0) fail('a branch begins nowhere'); stack.push([last, at]); at++; } else if (c === ')') {
            if (!stack.length) fail('")" without "("');
            if (bond) fail('a bond ends nowhere', bondAt);
            [last] = stack.pop(); at++;
        } else if (ORDERS[c]) { if (bond) fail('two bonds in a row'); bond = c; bondAt = at; at++; } else if (/[\d%]/.test(c)) {
            const m = /^(?:%(\d\d)|%\((\d+)\)|(\d))/.exec(rest);
            if (!m) fail('two digits belong after %');
            if (last < 0) fail('a ring begins nowhere');
            const n = Number(m[1] || m[2] || m[3]), from = open.get(n);
            if (from) {
                open.delete(n);
                if (from.how && bond && ORDERS[from.how] !== ORDERS[bond]) fail('the two ends of this ring name different bonds');
                // The mark at the opening is read from there, so the bond keeps that direction.
                join(from.atom, last, from.how || (bond === '/' ? '\\' : bond === '\\' ? '/' : bond), from.slot);
            } else { open.set(n, { atom: last, how: bond, slot: atoms[last].order.length, at }); atoms[last].order.push(-2); }
            bond = ''; at += m[0].length;
        } else if (c === '.') { if (bond) fail('a bond ends nowhere', bondAt); last = -1; at++; } else fail(`"${c}" cannot stand here`);
    }
    if (bond) fail('a bond ends nowhere', bondAt);
    if (stack.length) fail('")" is missing', stack[0][1]);
    if (open.size) { const [n, o] = [...open][0]; fail(`ring ${n} is not closed`, o.at); }
    const m = new Molecule(atoms, bonds, s);
    // Between two aromatic rings, as in biphenyl, an unwritten bond is a single one.
    for (const b of bonds) if (b.loose && !m.inRing(b)) b.order = 1;
    for (const b of bonds) { b.aromatic = b.order === 1.5; delete b.loose; }
    alternate(m, fail);
    for (const a of atoms) {
        const used = m.near[a.i].reduce((x, n) => x + n.bond.order, 0), can = VALENCE[a.el];
        if (a.h === null) {
            const v = fits(a.el, can, used);
            if (v === undefined) fail(`${a.el} has ${used} bonds here; it can have ${can.join(' or ')}`, a.at);
            a.h = v - used;
        } else if (a.el === 'C' && used + a.h > 4) fail(`C has ${used + a.h} bonds here; it can have 4`, a.at);
    }
    return m;
}

/** Double bonds given to the aromatic atoms that take part in one, each exactly one. */
function alternate(m, fail) {
    const wants = (a) => {
        if (!a.aromatic) return false;
        const n = m.near[a.i], outer = n.some((x) => !x.bond.aromatic && x.bond.order >= 2), count = n.length + (a.h || 0);
        if (outer) return false;
        if (a.el === 'C' || a.el === 'Si') return a.charge === 0;
        if (['N', 'P', 'As'].includes(a.el)) return a.charge > 0 ? true : a.charge === 0 && count === 2;
        return ['O', 'S', 'Se'].includes(a.el) && a.charge > 0;
    };
    const open = new Set(m.atoms.filter(wants).map((a) => a.i)), mate = new Map(), choices = (i) => m.near[i].filter((n) => n.bond.aromatic && open.has(n.to));
    // Augmenting by search: the atom with the fewest choices first, and back where it does not come out.
    let effort = 200000;
    const go = () => {
        if (!open.size) return true;
        if (!effort--) return false;
        let best = -1, few = Infinity;
        for (const i of open) { const k = choices(i).length; if (k < few) { best = i; few = k; if (k < 2) break; } }
        if (!few) return false;
        for (const { to, bond } of choices(best)) {
            open.delete(best); open.delete(to); mate.set(bond.i, bond);
            if (go()) return true;
            mate.delete(bond.i); open.add(best); open.add(to);
        }
        return false;
    };
    const first = m.atoms.find((a) => a.aromatic);
    if (!go()) fail('the double bonds of this aromatic ring do not come out (a nitrogen with a hydrogen is written [nH])', first.at);
    for (const b of m.bonds) if (b.aromatic) b.order = mate.has(b.i) ? 2 : 1;
}

function ringBonds(m) {   // those that are no bridges
    const low = [], num = [], out = new Set(m.bonds.map((b) => b.i));
    let t = 0;
    for (const root of m.atoms) {
        if (num[root.i] !== undefined) continue;
        const stack = [[root.i, -1, 0]];
        num[root.i] = low[root.i] = t++;
        while (stack.length) {
            const top = stack[stack.length - 1], [v, by] = top, n = m.near[v][top[2]++];
            if (!n) { stack.pop(); if (stack.length) { const u = stack[stack.length - 1][0]; low[u] = Math.min(low[u], low[v]); if (low[v] > num[u]) out.delete(by); } continue; }
            if (n.bond.i === by) continue;
            if (num[n.to] === undefined) { num[n.to] = low[n.to] = t++; stack.push([n.to, n.bond.i, 0]); } else low[v] = Math.min(low[v], num[n.to]);
        }
    }
    return out;
}

function ringsOf(m) {
    const inside = m.bonds.filter((b) => m.inRing(b)), atoms = [...new Set(inside.flatMap((b) => [b.a, b.b]))], want = inside.length - atoms.length + groupsOf(atoms, inside).length, found = new Map();
    const near = new Map(atoms.map((i) => [i, m.near[i].filter((n) => m.inRing(n.bond))]));
    for (const root of atoms) {
        const from = new Map([[root, null]]), far = new Map([[root, 0]]), line = [root];
        for (const v of line) for (const { to } of near.get(v)) if (!far.has(to)) { far.set(to, far.get(v) + 1); from.set(to, v); line.push(to); }
        const path = (v) => { const p = []; for (let x = v; x !== null; x = from.get(x)) p.push(x); return p; };
        for (const b of inside) {
            if (!far.has(b.a) || from.get(b.a) === b.b || from.get(b.b) === b.a) continue;
            const p = path(b.a), q = path(b.b);
            if (p.filter((x) => q.includes(x)).length !== 1) continue;
            const ring = [...p.reverse(), ...q.slice(0, -1)];   // root ... a, b ... beside the root
            const key = ring.slice().sort((x, y) => x - y).join(',');
            if (!found.has(key)) found.set(key, ring);
        }
    }
    const out = [], rows = [];   // rows: independent sets of bonds as bits
    for (const ring of [...found.values()].sort((a, b) => a.length - b.length)) {
        if (out.length === want) break;
        let bits = 0n;
        ring.forEach((a, i) => { bits |= 1n << BigInt(m.bond(a, ring[(i + 1) % ring.length]).i); });
        for (const r of rows) if (bits & (r & -r)) bits ^= r;
        if (!bits) continue;
        const low = bits & -bits;
        rows.forEach((r, i) => { if (r & low) rows[i] = r ^ bits; });
        rows.push(bits);
        out.push(ring);
    }
    return out;
}
function groupsOf(atoms, bonds) {
    const of = new Map(atoms.map((a) => [a, a])), top = (a) => { while (of.get(a) !== a) a = of.get(a); return a; };
    for (const b of bonds) of.set(top(b.a), top(b.b));
    return [...new Set(atoms.map(top))];
}
