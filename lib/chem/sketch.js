// lib/chem/sketch.js: a molecule as it is drawn by hand: atoms with places, bonds with wedges.
//
//     let s = Sketch.of(smiles('CCO'));   s = s.setAtom(2, { el: 'N' });   s.molecule.formula.hill;   // C2H7N
//
// A Sketch is never changed; each change gives another. Places have y upward and bonds of length 1. Hydrogens are not drawn but
// counted, from the bonds an atom can have. Hands are read from the wedges, and the sides of double bonds from where things stand.

import { ELEMENTS } from './elements.js';
import { ChemError } from './formula.js';
import { place, sideMarks } from './layout.js';
import { aromatized, classes } from './same.js';
import { drawMolecule, wedgesOf } from './skeletal.js';
import { Molecule, VALENCE, fits } from './smiles.js';
import { toSMILES } from './write.js';

const TAU = 2 * Math.PI, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/** The hydrogens an atom has with `used` bonds drawn: { h, most }, `most` the bonds it can have where `used` are too many. `oxo` is false where it holds something other than oxygen by a double or triple bond, which chlorine, bromine and iodine do not. */
export function hydrogens(el, charge, used, oxo = true) {
    if (el === 'H') return used > (charge ? 0 : 1) ? { h: 0, most: charge ? 0 : 1 } : { h: 0 };
    if (!VALENCE[el]) return { h: 0 };
    const halogen = ['Cl', 'Br', 'I'].includes(el), can = VALENCE[el].map((v) => (el === 'C' ? v - Math.abs(charge) : el === 'B' ? v - charge : v + charge)).filter((v) => v >= 0), fit = halogen && !oxo ? undefined : fits(el, can, used);
    if (halogen && fit === undefined) return { h: 0, most: can[0] ?? 0 };
    // Nitrogen goes from three bonds to five at once, in nitro groups as they are sometimes written.
    if (fit === undefined || (el === 'N' && !charge && used === 4)) return { h: 0, most: el === 'N' && !charge ? 3 : Math.max(0, ...can) };
    return { h: fit - used };
}

export class Sketch {
    /** `atoms` [{ x, y, el, charge, iso, h, aromatic, z }], `h` null for as many as belong there; `bonds` [{ a, b, order, aromatic, wedge, loose }], a wedge ('up' or 'down') narrow at a, `loose` a double bond whose sides are not known. */
    constructor(atoms = [], bonds = []) { this.atoms = atoms; this.bonds = bonds; this.from = null; }

    /** A molecule laid out. What it says of hands and sides stays with it. */
    static of(molecule) {
        const m = aromatized(molecule), pos = place(m), plain = pos.map((p) => p.slice()), wedges = wedgesOf(m, plain), told = new Set(sideMarks(m).map((s) => s.bond.i));
        const atoms = m.atoms.map((a, i) => { const used = m.near[i].reduce((s, n) => s + n.bond.order, 0), oxo = m.near[i].every((n) => n.bond.order === 1 || m.atoms[n.to].el === 'O'); return { x: pos[i][0], y: pos[i][1], z: pos.depth[i], el: a.el, charge: a.charge, iso: a.iso, aromatic: a.aromatic, h: hydrogens(a.el, a.charge, used, oxo).h === a.h ? null : a.h }; });
        const bonds = m.bonds.map((b) => { const w = wedges.get(b.i), turned = w && w.from === b.b; return { a: turned ? b.b : b.a, b: turned ? b.a : b.b, order: b.order, aromatic: !!b.aromatic, wedge: w ? (w.up ? 'up' : 'down') : '', loose: b.order === 2 && !b.aromatic && !told.has(b.i) }; });
        const s = new Sketch(atoms, bonds);
        s.from = m; s.depth = pos.depth; s.told = pos.told;
        return s;
    }
    static from(json) { return new Sketch(json.atoms.map((a) => ({ charge: 0, iso: 0, h: null, aromatic: false, ...a })), json.bonds.map((b) => ({ order: 1, aromatic: false, wedge: '', loose: false, ...b }))); }
    toJSON() { return { atoms: this.atoms.map(({ x, y, el, charge, iso, h, aromatic }) => ({ x, y, el, charge, iso, h, aromatic })), bonds: this.bonds.map(({ a, b, order, aromatic, wedge, loose }) => ({ a, b, order, aromatic, wedge, loose })) }; }

    get size() { return this.atoms.length; }
    near(i) { return this.bonds.flatMap((b, k) => (b.a === i ? [{ to: b.b, k, b }] : b.b === i ? [{ to: b.a, k, b }] : [])); }
    bondOf(a, b) { return this.bonds.findIndex((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)); }

    // ---- What it says ----

    /** The Molecule, its atoms and bonds in the same order. */
    get molecule() { return this.read().m; }
    /** What cannot be as it is drawn: [{ atom, says }]. */
    get faults() { return this.read().faults; }
    read() {
        if (this.said) return this.said;
        const faults = [], atoms = this.atoms.map((a, i) => {
            const near = this.near(i), used = near.reduce((s, n) => s + n.b.order, 0), { h, most } = hydrogens(a.el, a.charge, used, near.every((n) => n.b.order === 1 || this.atoms[n.to].el === 'O')), name = (ELEMENTS.get(a.el) || { name: a.el }).name.toLowerCase();
            if (most !== undefined) faults.push({ atom: i, says: `${name[0].toUpperCase()}${name.slice(1)} ${i + 1} has ${used} bonds; ${a.charge ? 'with this charge' : 'without a charge'} it can have ${most}` });
            return { i, el: a.el, charge: a.charge, iso: a.iso, h: a.h ?? h, aromatic: !!a.aromatic, order: [], turn: '' };
        });
        if (this.from) return (this.said = { m: this.from, faults });
        const m = aromatized(new Molecule(atoms,this.bonds.map((b, i) => ({ i, a: b.a, b: b.b, order: b.order, aromatic: !!b.aromatic, mark: '' })), ''));
        const [like] = classes([m]);
        this.hands(m, like, faults); this.sides(m, like);
        try { m.source = toSMILES(m); } catch (e) { if (!(e instanceof ChemError)) throw e; }
        return (this.said = { m, faults });
    }
    hands(m, like, faults) {
        const told = new Set(this.bonds.filter((b) => b.wedge).map((b) => b.a));
        for (const c of told) {
            const near = this.near(c), a = m.atoms[c], order = near.map((n) => n.to), here = this.atoms[c];
            if (a.h === 1) order.push(-1);
            const alone = near.filter((n) => m.near[n.to].length === 1).map((n) => like[n.to]);
            if (order.length !== 4 || near.some((n) => n.b.order > 1) || new Set(alone).size < alone.length) { faults.push({ atom: c, says: `The wedge at atom ${c + 1} says nothing: it has no four different neighbours`, mild: true }); continue; }
            const high = near.map((n) => (n.b.wedge && n.b.a === c ? (n.b.wedge === 'up' ? 1 : -1) : 0)), sum = high.reduce((s, z) => s + z, 0), rest = near.reduce((s, n) => [s[0] + this.atoms[n.to].x - here.x, s[1] + this.atoms[n.to].y - here.y], [0, 0]);
            const [p, u, v, w] = order.map((x, k) => (x < 0 ? [-0.3 * rest[0], -0.3 * rest[1], -Math.sign(sum) || -1] : [this.atoms[x].x - here.x, this.atoms[x].y - here.y, high[k]])), [e, f, g] = [u, v, w].map((q) => q.map((t, k) => t - p[k]));
            const det = e[0] * (f[1] * g[2] - f[2] * g[1]) - e[1] * (f[0] * g[2] - f[2] * g[0]) + e[2] * (f[0] * g[1] - f[1] * g[0]);
            if (Math.abs(det) < 0.02) { faults.push({ atom: c, says: `The wedges at atom ${c + 1} do not say which way it turns`, mild: true }); continue; }
            a.order = order; a.turn = det < 0 ? '@' : '@@';
        }
    }
    sides(m, like) {
        this.bonds.forEach((b, i) => {
            if (b.order !== 2 || b.loose || m.bonds[i].aromatic || !sided(m, m.bonds[i], like)) return;
            const [x, y] = [[b.a, b.b], [b.b, b.a]].map(([p, q]) => m.near[p].find((n) => n.to !== q).to), A = this.atoms[b.a], B = this.atoms[b.b], s = side(A, B, this.atoms[x]) * side(A, B, this.atoms[y]);
            if (Math.abs(s) > 1e-3) m.bonds[i].sides = { x, y, same: s > 0 };
        });
    }

    /** The shapes of the drawing as drawMolecule gives them, `bond` pixels to a bond: atom i stands at `atoms[i]`. */
    draw(options = {}) {
        const at = this.atoms.map((a) => [a.x, a.y]), wedges = new Map(this.bonds.flatMap((b, i) => (b.wedge && !(this.from && this.told.has(b.a)) ? [[i, { from: b.a, up: b.wedge === 'up' }]] : [])));
        at.depth = this.atoms.some((a) => a.z !== undefined && a.z !== null) ? this.atoms.map((a) => a.z ?? undefined) : [];
        return drawMolecule(this.molecule, { ...options, at, wedges });
    }

    // ---- Changes: each gives a new Sketch ----

    /** `act` on a copy. `shape` false where only places change. */
    change(act, shape = true) {
        const s = new Sketch(this.atoms.map((a) => ({ ...a, ...(shape ? { aromatic: false } : {}) })), this.bonds.map((b) => ({ ...b, ...(shape ? { aromatic: false } : {}) })));
        act(s);
        return s;
    }
    setAtom(i, { el, charge, iso } = {}) {
        if (el !== undefined && !ELEMENTS.has(el)) throw new ChemError(`there is no element ${el}`);
        return this.change((s) => { const a = s.atoms[i]; if (el !== undefined && el !== a.el) Object.assign(a, { el, charge: 0, iso: 0 }); if (charge !== undefined) a.charge = charge; if (iso !== undefined) a.iso = iso; a.h = null; });
    }
    /** order, wedge: 'up', 'down' or '', and `turn` true to have the wedge's narrow end at the other atom. */
    setBond(k, { order, wedge, turn } = {}) { return this.change((s) => { const b = s.bonds[k]; if (order !== undefined) { b.order = order; b.loose = false; if (order > 1) b.wedge = ''; } if (wedge !== undefined) { b.wedge = wedge; if (wedge) b.order = 1; } if (turn) [b.a, b.b] = [b.b, b.a]; for (const i of [b.a, b.b]) s.atoms[i].h = null; }); }
    /** Adds an atom, or an atom on a bond from `on`; the new one is the last. */
    add(x, y, el = 'C', { on = -1, order = 1, wedge = '' } = {}) { return this.change((s) => { s.atoms.push({ x, y, el, charge: 0, iso: 0, h: null, aromatic: false }); if (on >= 0) { s.bonds.push({ a: on, b: s.atoms.length - 1, order, aromatic: false, wedge, loose: false }); s.atoms[on].h = null; } }); }
    /** Adds one where there is most room on atom i. */
    grow(i, el = 'C', order = 1) { const { x, y } = this.room(i, order); return this.add(x, y, el, { on: i, order }); }
    join(a, b, { order = 1, wedge = '' } = {}) { const k = this.bondOf(a, b); if (a === b) return this; return k >= 0 ? this.setBond(k, { order: wedge ? 1 : order, wedge }) : this.change((s) => { s.bonds.push({ a, b, order, aromatic: false, wedge, loose: false }); s.atoms[a].h = s.atoms[b].h = null; }); }
    remove({ atoms = [], bonds = [] }) {
        return this.change((s) => {
            const gone = new Set(atoms), to = new Map();
            s.bonds.forEach((b, k) => { if (gone.has(b.a) || gone.has(b.b) || bonds.includes(k)) for (const i of [b.a, b.b]) s.atoms[i].h = null; });
            s.bonds = s.bonds.filter((b, k) => !bonds.includes(k) && !gone.has(b.a) && !gone.has(b.b));
            s.atoms = s.atoms.filter((_, i) => { if (gone.has(i)) return false; to.set(i, to.size); return true; });
            for (const b of s.bonds) { b.a = to.get(b.a); b.b = to.get(b.b); }
        });
    }
    /** Moves atoms; one let go on another becomes that one. */
    move(list, dx, dy, { merge = false } = {}) {
        const s = this.change((c) => { for (const i of list) { c.atoms[i].x += dx; c.atoms[i].y += dy; } }, false);
        if (!merge || list.length !== 1) return s;
        const [i] = list, on = s.atoms.findIndex((a, k) => k !== i && far(a, s.atoms[i]) < 0.3);
        if (on < 0) return s;
        return s.change((c) => { for (const b of c.bonds) { if (b.a === i) b.a = on; if (b.b === i) b.b = on; } c.atoms[on].h = null; const seen = new Set(); c.bonds = c.bonds.filter((b) => { const key = Math.min(b.a, b.b) * 1e5 + Math.max(b.a, b.b); if (b.a === b.b || seen.has(key)) return false; seen.add(key); return true; }); }).remove({ atoms: [i] });
    }
    /** The place for one more neighbour of atom i. */
    room(i, order = 1) {
        const a = this.atoms[i], near = this.near(i), dirs = near.map((n) => Math.atan2(this.atoms[n.to].y - a.y, this.atoms[n.to].x - a.x)), at = (t) => ({ x: a.x + Math.cos(t), y: a.y + Math.sin(t) });
        let tries;
        if (!dirs.length) tries = [Math.PI / 6]; else if (dirs.length === 1) { const lone = near[0].b.order === 3 || order === 3 || (near[0].b.order === 2 && order === 2); tries = lone ? [dirs[0] + Math.PI] : [dirs[0] + TAU / 3, dirs[0] - TAU / 3]; } else { const l = dirs.map((t) => ((t % TAU) + TAU) % TAU).sort((p, q) => p - q); tries = l.map((t, k) => { const wide = (k + 1 < l.length ? l[k + 1] : l[0] + TAU) - t; return { t: t + wide / 2, wide }; }).sort((p, q) => q.wide - p.wide).slice(0, 2).filter((q, k, all) => !k || q.wide > all[0].wide - 0.2).map((q) => q.t); }
        const free = (t) => { const p = at(t); return this.atoms.reduce((s, b, k) => (k === i ? s : Math.min(s, far(p, b))), 2); };
        // At the end of a chain the zigzag goes on.
        const before = dirs.length === 1 ? this.near(near[0].to).filter((n) => n.to !== i) : [], zig = (t) => (before.length === 1 && side(this.atoms[near[0].to], a, this.atoms[before[0].to]) * side(this.atoms[near[0].to], a, at(t)) > 0 ? 0.3 : 0);
        return at(tries.map((t) => ({ t, c: free(t) - zig(t) })).sort((p, q) => q.c - p.c)[0].t);
    }
    /** A ring of n on a place { x, y }, an atom { atom } or a bond { bond }; `aromatic` with alternating double bonds. */
    ring(n, where, aromatic = false) {
        const R = 0.5 / Math.sin(Math.PI / n), points = (c, t0, way = 1) => Array.from({ length: n }, (_, k) => ({ x: c.x + R * Math.cos(t0 + way * k * TAU / n), y: c.y + R * Math.sin(t0 + way * k * TAU / n) }));
        let list;
        if (where.bond !== undefined) {
            const b = this.bonds[where.bond], A = this.atoms[b.a], B = this.atoms[b.b], l = far(A, B) || 1, u = { x: (B.x - A.x) / l, y: (B.y - A.y) / l }, deep = R * Math.cos(Math.PI / n);
            const ways = [1, -1].map((w) => { const c = { x: (A.x + B.x) / 2 - w * u.y * deep, y: (A.y + B.y) / 2 + w * u.x * deep }, t = Math.atan2(A.y - c.y, A.x - c.x); return { p: points(c, t, w), full: this.atoms.filter((a) => a !== A && a !== B && far(a, c) < R + 0.2).length }; });
            list = ways[0].full <= ways[1].full ? ways[0].p : ways[1].p;
        } else if (where.atom !== undefined) { const a = this.atoms[where.atom], r = this.room(where.atom), t = this.near(where.atom).length === 1 ? Math.atan2(a.y - this.atoms[this.near(where.atom)[0].to].y, a.x - this.atoms[this.near(where.atom)[0].to].x) : Math.atan2(r.y - a.y, r.x - a.x); list = points({ x: a.x + R * Math.cos(t), y: a.y + R * Math.sin(t) }, t + Math.PI); } else list = points(where, Math.PI / 2 + (n % 2 ? 0 : n === 4 ? Math.PI / 4 : 0));
        return this.change((s) => {
            const ids = list.map((p) => { const k = s.atoms.findIndex((a) => far(a, p) < 0.3); if (k >= 0) { s.atoms[k].h = null; return k; } s.atoms.push({ ...p, el: 'C', charge: 0, iso: 0, h: null, aromatic: false }); return s.atoms.length - 1; });
            const edges = ids.map((a, k) => { const b = ids[(k + 1) % n], at = s.bondOf(a, b); if (at >= 0) return at; s.bonds.push({ a, b, order: 1, aromatic: false, wedge: '', loose: false }); return s.bonds.length - 1; });
            if (!aromatic) return;
            const full = (i) => s.near(i).some((q) => q.b.order > 1) || s.near(i).reduce((t, q) => t + q.b.order, 0) >= 4, open = (k) => { const b = s.bonds[edges[k]]; return b.order === 2 || (!full(b.a) && !full(b.b)); };
            const [first] = [0, 1].map((p) => ({ p, c: edges.filter((_, k) => k % 2 === p && open(k)).length })).sort((x, y) => y.c - x.c);
            const put = edges.filter((_, k) => k % 2 === first.p && open(k));
            for (const k of put) Object.assign(s.bonds[k], { order: 2, wedge: '', loose: false });
        });
    }
    /** Puts a group on atom i by its first atom, and lays the whole out anew. */
    attach(i, group) {
        const g = Sketch.of(group), at = this.room(i), t = Math.atan2(at.y - this.atoms[i].y, at.x - this.atoms[i].x), n = this.atoms.length;
        return this.change((s) => {
            const [o] = g.atoms, mean = g.atoms.reduce((c, a) => ({ x: c.x + a.x - o.x, y: c.y + a.y - o.y }), { x: 0, y: 0 }), turn = t - (g.atoms.length > 1 ? Math.atan2(mean.y, mean.x) : 0);
            for (const a of g.atoms) { const x = a.x - o.x, y = a.y - o.y; s.atoms.push({ ...a, x: at.x + Math.cos(turn) * x - Math.sin(turn) * y, y: at.y + Math.sin(turn) * x + Math.cos(turn) * y, aromatic: false, h: null, z: undefined }); }
            for (const b of g.bonds) s.bonds.push({ ...b, a: b.a + n, b: b.b + n, aromatic: false });
            s.bonds.push({ a: i, b: n, order: 1, aromatic: false, wedge: '', loose: false }); s.atoms[i].h = null;
        }).clean();
    }
    /** Laid out anew, hands and sides kept. */
    clean() { return this.size ? Sketch.of(this.molecule) : this; }
    /** Its mirror image: the drawing turned over from left to right, wedges as they are. */
    mirror() { const s = this.change((c) => { for (const a of c.atoms) a.x = -a.x; }, false); return s; }
}

/** Whether a double bond has two arrangements: each end with two different things on it, outside of small rings. */
export function sided(m, bond, like = classes([aromatized(m)])[0]) {
    if (bond.order !== 2 || bond.aromatic || m.rings.some((r) => r.length < 8 && r.includes(bond.a) && r.includes(bond.b))) return false;
    return [[bond.a, bond.b], [bond.b, bond.a]].every(([p, q]) => { const l = m.near[p].filter((n) => n.to !== q); if (!['C', 'N'].includes(m.atoms[p].el) || !l.length || l.length > 2 || m.atoms[p].h > 1 || l.some((n) => n.bond.order > 1 && !n.bond.aromatic)) return false; return l.length < 2 || like[l[0].to] !== like[l[1].to]; });
}
