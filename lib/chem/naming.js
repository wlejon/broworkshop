// lib/chem/naming.js: systematic names of molecules.
//
//     nameOf(smiles('CC(=O)Oc1ccccc1C(=O)O')).name     // 2-(acetyloxy)benzoic acid
//
// The parent is the chain or ring with most of the chief group, rings before chains, then the larger one; its numbers are the
// lowest for the chief group, then for double bonds, then for everything else. A name is given only when names.js reads it
// back as the same molecule, hands and sides included.

import { handOf, sideOf } from './cip.js';
import { embed } from './embed.js';
import { ChemError } from './formula.js';
import { sideMarks } from './layout.js';
import { moleculeOf } from './names.js';
import { KEPT, MULT, RINGS, STEMS, TIMES, bicyclo, chain, cyclo, locant, spiro } from './nomen.js';
import { aromatized, sameMolecule } from './same.js';
import { smiles } from './smiles.js';

const refuse = (why) => { throw new ChemError(why); };
const HALO = { F: 'fluoro', Cl: 'chloro', Br: 'bromo', I: 'iodo' }, HALIDE = { F: 'fluoride', Cl: 'chloride', Br: 'bromide', I: 'iodide' };
/** From the highest down. `chain` and `ring` are the suffixes for a group at the end of a chain and one on a ring. */
const CLASSES = {
    acid: { chain: 'oic acid', ring: 'carboxylic acid', one: 'benzoic acid', two: 'acetic acid', first: 'formic acid' }, sulfonic: { suffix: 'sulfonic acid' },
    ester: { chain: 'oate', ring: 'carboxylate', one: 'benzoate', two: 'acetate', first: 'formate' }, halide: { chain: 'oyl', ring: 'carbonyl', one: 'benzoyl', two: 'acetyl', first: 'formyl' },
    amide: { chain: 'amide', ring: 'carboxamide', one: 'benzamide', two: 'acetamide', first: 'formamide' }, sulfonamide: { suffix: 'sulfonamide' }, nitrile: { chain: 'nitrile', ring: 'carbonitrile', one: 'benzonitrile', two: 'acetonitrile', first: '' },
    aldehyde: { chain: 'al', ring: 'carbaldehyde', one: 'benzaldehyde', two: 'acetaldehyde', first: 'formaldehyde' }, ketone: { suffix: 'one' }, alcohol: { suffix: 'ol', one: 'phenol' }, thiol: { suffix: 'thiol' }, amine: { suffix: 'amine', one: 'aniline' },
};
const less = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; } return 0; };
/** The items for which `key`, a list of numbers, is lowest. */
const lowest = (list, key) => { let best = null, out = []; for (const x of list) { const k = key(x), d = best ? less(k, best) : -1; if (d < 0) { best = k; out = [x]; } else if (!d) out.push(x); } return out; };
const sorted = (labels) => labels.slice().sort((a, b) => locant(a) - locant(b));
const letters = (s) => s.replace(/\((?:\d*[a-z]?[RSEZ],?)+\)-/g, '').replace(/\d+H-/g, '').replace(/(tert|sec)-/g, '').replace(/[^a-z]/gi, '').toLowerCase();
const bracket = (s) => { let deep = 0, now = 0; for (const c of s) { if ('([{'.includes(c)) deep = Math.max(deep, ++now); else if (')]}'.includes(c)) now--; } return ['()', '[]', '{}'][deep % 3].split('').join(s); };
const elide = (mult, word) => (mult.endsWith('a') && /^[ao]/.test(word) ? mult.slice(0, -1) : mult);
/** Prefixes [{ loc, name, complex }] in the order of the alphabet, equal ones together; a `loc` of '' is left out. */
function prefixText(list) {
    const same = new Map();
    for (const p of list) { if (!same.has(p.name)) same.set(p.name, { ...p, locs: [] }); same.get(p.name).locs.push(p.loc); }
    let out = '';
    for (const [name, p] of [...same].sort(([a], [b]) => (letters(a) < letters(b) ? -1 : letters(a) > letters(b) ? 1 : a < b ? -1 : 1))) {
        const n = p.locs.length, locs = sorted(p.locs).filter(Boolean), word = p.complex ? bracket(name) : name;
        if (n > (p.complex ? 6 : 12)) refuse('too many groups of one kind');
        // Without numbers a second -yl goes in brackets: ethyl(methyl)amino.
        out += `${locs.length ? `${out ? '-' : ''}${locs.join()}-` : ''}${(p.complex ? TIMES : MULT)[n]}${n > 1 && /^(tert|sec)-/.test(word) ? '-' : ''}${out && !locs.length && n === 1 && /[^)\]}]yl$/.test(word) ? `(${word})` : word}`;
    }
    return out;
}

class Namer {
    constructor(m) {
        this.m = m; this.near = m.near; this.ring = new Set(m.rings.flat()); this.budget = 4000;
        this.sides = sideMarks(m).filter((s) => !m.inRing(s.bond));
        this.groups = this.find();
        this.chief = Object.keys(CLASSES).find((k) => this.groups.some((g) => g.cls === k)) || null;
        this.outside = new Set();   // carbons that are named as carboxy or cyano, never in a chain
        for (const g of this.groups) if ((g.cls === 'acid' || g.cls === 'nitrile') && g.c !== undefined) this.outside.add(g.c);
    }
    el(i) { return this.m.atoms[i].el; }
    h(i) { return this.m.atoms[i].h; }
    others(i, but) { return this.near[i].filter((n) => n.to !== but); }
    oxygen(i) { return this.near[i].filter((n) => n.bond.order === 2 && this.el(n.to) === 'O').map((n) => n.to); }

    /** The groups that a suffix can name: { cls, c (the carbon that is part of it), hosts (what it hangs on), n (its nitrogen), o (an ester's oxygen), x }. */
    find() {
        const { m } = this, out = [];
        for (const { i, el, h, charge } of m.atoms) {
            if (charge) continue;
            const near = this.near[i], single = near.filter((n) => n.bond.order === 1).map((n) => n.to), dO = this.oxygen(i);
            if (el === 'C' && this.ring.has(i)) { if (dO.length) out.push({ cls: 'ketone', c: i, hosts: [i], take: dO }); continue; }
            if (el === 'C') {
                const n3 = near.find((n) => n.bond.order === 3 && this.el(n.to) === 'N');
                if (n3) { out.push({ cls: 'nitrile', c: i, hosts: single, take: [n3.to] }); continue; }
                if (dO.length !== 1) continue;
                const hetero = single.filter((x) => this.el(x) !== 'C' && !(this.el(x) === 'N' && this.ring.has(x))), hosts = single.filter((x) => !hetero.includes(x));
                if (!hetero.length) { out.push(h ? { cls: 'aldehyde', c: i, hosts, take: dO } : { cls: 'ketone', c: i, hosts: [i], take: dO }); continue; }
                if (hetero.length > 1) continue;
                const [x] = hetero, e = this.el(x);
                if (e === 'O' && this.h(x)) out.push({ cls: 'acid', c: i, hosts, take: [...dO, x] });
                else if (e === 'O' && !m.atoms[x].charge && this.others(x, i).every((n) => this.el(n.to) === 'C')) out.push({ cls: 'ester', c: i, hosts, take: [...dO, x], o: x });
                else if (HALIDE[e]) out.push({ cls: 'halide', c: i, hosts, take: [...dO, x], x: e });
                else if (e === 'N' && !m.atoms[x].charge) out.push({ cls: 'amide', c: i, hosts, take: [...dO, x], n: x });
                continue;
            }
            if (el === 'S' && dO.length === 2 && single.length === 2) {
                const host = single.find((x) => this.el(x) === 'C'), x = single.find((y) => y !== host);
                if (host !== undefined && this.el(x) === 'O' && this.h(x)) out.push({ cls: 'sulfonic', hosts: [host], root: i, take: [i, ...dO, x] });
                if (host !== undefined && this.el(x) === 'N' && !this.ring.has(x)) out.push({ cls: 'sulfonamide', hosts: [host], root: i, take: [i, ...dO, x], n: x });
                continue;
            }
            if (this.ring.has(i) || near.length !== single.length) continue;
            const host = single[0], acyl = (x) => this.el(x) !== 'C' || (!this.ring.has(x) && this.near[x].some((n) => n.bond.order > 1 && this.el(n.to) !== 'C'));
            if ((el === 'O' || el === 'S') && h === 1 && single.length === 1 && !acyl(host)) out.push({ cls: el === 'O' ? 'alcohol' : 'thiol', hosts: [host], root: i, take: [i] });
            if (el === 'N' && single.length && !single.some(acyl)) out.push({ cls: 'amine', hosts: single, root: i, take: [i], n: i });
        }
        return out;
    }

    // ---- Parents ----

    /** All ways from atom to atom through the carbons outside of rings that `inside` allows, both ways round. */
    chains(inside, through) {
        const free = this.m.atoms.filter((a) => a.el === 'C' && !this.ring.has(a.i) && inside(a.i)).map((a) => a.i), set = new Set(free), out = [];
        for (const from of free) {
            const line = [[from]];
            for (const path of line) {
                if (through === undefined || path.includes(through)) out.push(path);
                for (const { to } of this.near[path[path.length - 1]]) if (set.has(to) && !path.includes(to)) line.push([...path, to]);
            }
            if (out.length > 20000) refuse('this molecule is too large to be named here');
        }
        return out;
    }
    chainParent(path) { return { kind: 'chain', n: path.length, stem: STEMS[path.length] || refuse('this chain is too long to be named here'), atoms: path, labels: new Map(path.map((a, i) => [a, String(i + 1)])) }; }

    /** A ring system with its numbers, every way they can be laid: [parent]. */
    ringParents(atom) {
        const rings = this.m.rings, atoms = new Set([atom]);
        for (let more = true; more;) { more = false; for (const r of rings) if (r.some((a) => atoms.has(a)) && !r.every((a) => atoms.has(a))) { r.forEach((a) => atoms.add(a)); more = true; } }
        const list = [...atoms], id = new Map(list.map((a, i) => [a, i])), joined = (a) => this.near[a].filter((n) => id.has(n.to) && this.m.inRing(n.bond)), near = list.map((a) => joined(a).map((n) => id.get(n.to))), out = [];
        const lay = (skeleton, about, exact) => {
            const t = smiles(skeleton.smiles);
            embed(t.near.map((l) => l.map((n) => n.to)), near, {
                fits: (i, j) => t.atoms[i].el === this.el(list[j]) && t.atoms[i].aromatic === this.m.atoms[list[j]].aromatic,
                joined: (i, k, j, l) => { const u = t.bond(i, k), v = this.m.bond(list[j], list[l]); return u.aromatic ? v.aromatic : !v.aromatic && (!exact || u.order === v.order); },
            }, (map) => { out.push({ ...about, n: list.length, atoms: map.map((j) => list[j]), labels: new Map(map.map((j, i) => [list[j], skeleton.labels[i]])) }); return out.length > 200; });
            return out.length;
        };
        const count = rings.filter((r) => atoms.has(r[0]) && r.every((a) => atoms.has(a))).length;
        for (const r of RINGS) if (r.labels.length === list.length && lay(r, { kind: 'table', stem: r.name.replace(/e$/, ''), e: r.name.endsWith('e') ? 'e' : '', benzene: r.name === 'benzene', count }, true)) return out;
        if (list.every((a) => this.el(a) === 'C' && !this.m.atoms[a].aromatic) && list.length < STEMS.length) {
            const stem = STEMS[list.length], heads = list.filter((a, i) => near[i].length > 2);
            if (count === 1 && lay(cyclo(list.length), { kind: 'cyclo', stem: `cyclo${stem}`, count })) return out;
            if (count === 2 && heads.length === 1) { const [a, b] = rings.filter((r) => r.includes(heads[0])).map((r) => r.length - 1).sort((x, y) => x - y); if (lay(spiro(a, b), { kind: 'spiro', stem: `spiro[${a}.${b}]${stem}`, count })) return out; }
            if (count === 2 && heads.length === 2) for (let c = 0; c <= list.length; c++) for (let b = Math.max(c, 1); b <= list.length; b++) { const a = list.length - 2 - b - c; if (a >= b && lay(bicyclo(a, b, c), { kind: 'bicyclo', stem: `bicyclo[${a}.${b}.${c}]${stem}`, count })) return out; }
        }
        return refuse('one of its ring systems has no name here');
    }

    /** Double and triple bonds of a parent: [{ order, loc }]. */
    unsaturated(p) {
        const out = [];
        for (const a of p.atoms) for (const { to, bond } of this.near[a]) if (to > a && p.labels.has(to) && bond.order > 1 && !bond.aromatic) {
            const [x, y] = [p.labels.get(a), p.labels.get(to)].map(Number).sort((u, v) => u - v);
            if (y - x === 1) out.push({ order: bond.order, loc: String(x), bond }); else if (p.kind === 'cyclo' && x === 1) out.push({ order: bond.order, loc: String(y), bond }); else refuse('a double bond of its rings has no number here');
        }
        return out;
    }

    // ---- One component: a parent with its suffix and what hangs on it ----

    /**
     * The best of some parents, written. `cls` is the class its suffix names, `at` the atom by which it hangs on `from`.
     * Gives { name, complex, words } with the names of an ester's groups.
     */
    component(parents, { cls = null, at, from, order = 1 }) {
        if ((this.budget -= 1) < 0) refuse('this molecule is too large to be named here');
        const info = cls && CLASSES[cls], mine = cls ? this.groups.filter((g) => g.cls === cls) : [];
        let list = parents.map((p) => {
            const ends = info && info.chain && p.kind === 'chain' && !p.outer, groups = mine.flatMap((g) => { const host = ends ? (p.labels.has(g.c) ? g.c : undefined) : g.hosts.find((x) => p.labels.has(x)); return host === undefined || (g.c !== undefined && !ends && info.chain && p.labels.has(g.c)) ? [] : [{ g, host }]; });
            return { p, ends, groups, unsat: this.unsaturated(p) };
        });
        const elements = (p) => p.atoms.map((i) => this.el(i)), rank = ({ p }) => (p.kind === 'chain' ? [1, 0, 0, 0] : [0, elements(p).includes('N') ? 0 : 1, elements(p).some((e) => e !== 'C') ? 0 : 1, -p.count]);
        list = lowest(list, (x) => [-x.groups.length, ...rank(x), -x.p.n, ...(at === undefined ? [-x.unsat.length, -x.unsat.filter((u) => u.order === 2).length] : [])]);
        if (cls && !list[0].groups.length) refuse('its chief group is on nothing that can be named here');
        const num = (l) => sorted(l).map(locant);
        list = lowest(list, (x) => num(at === undefined ? x.groups.map((k) => x.p.labels.get(k.host)) : [x.p.labels.get(at)]));
        list = lowest(list, (x) => num(x.unsat.map((u) => u.loc)));
        list = lowest(list, (x) => num(x.unsat.filter((u) => u.order === 2).map((u) => u.loc)));
        for (const x of list) {
            const taken = new Set(x.groups.flatMap(({ g }) => (g.c !== undefined && !x.ends ? [g.c, ...g.take] : g.take)));
            x.hung = x.p.atoms.flatMap((a) => this.near[a].filter((n) => !x.p.labels.has(n.to) && n.to !== from && !taken.has(n.to)).map((n) => ({ loc: x.p.labels.get(a), to: n.to, on: a })));
        }
        list = lowest(list, (x) => [-x.hung.length]);
        list = lowest(list, (x) => num(x.hung.map((k) => k.loc)));
        // What is still equal is settled by the numbers in the order they are written, and then by the alphabet.
        const said = new Map(), sub = (k) => { const key = `${k.on},${k.to}`; if (!said.has(key)) said.set(key, this.prefix(k.to, k.on)); return said.get(key); };
        for (const x of list) x.subs = x.hung.map((k) => ({ loc: k.loc, ...sub(k) })).sort((a, b) => (letters(a.name) < letters(b.name) ? -1 : letters(a.name) > letters(b.name) ? 1 : locant(a.loc) - locant(b.loc)));
        list = lowest(list, (x) => x.subs.map((s) => locant(s.loc)));
        return list.slice(0, 40).map((x) => this.text(x, { cls, info, at, order })).sort((a, b) => (a.name < b.name ? -1 : 1))[0];
    }

    text({ p, ends, groups, unsat, subs }, { cls, info, at, order }) {
        const words = [], n = groups.length, extra = [];
        for (const { g } of groups) {
            if (g.o !== undefined) { const [r] = this.others(g.o, g.c); words.push(this.prefix(r.to, g.o)); }
            if (g.n === undefined) continue;
            const kids = this.others(g.n, g.root === g.n ? groups.find((k) => k.g === g).host : g.root ?? g.c);
            if (kids.length && n > 1) refuse('groups on several nitrogens are not named here');
            for (const k of kids) extra.push({ loc: 'N', ...this.prefix(k.to, g.n) });
        }
        const hands = [], add = (loc, mark) => hands.push({ loc, mark });
        for (const [a, loc] of p.labels) { const hand = this.m.atoms[a].turn ? handOf(this.m, a) : null; if (hand) add(loc, hand); }
        for (const u of unsat) { const s = this.sides.find((x) => x.bond === u.bond), side = s && sideOf(this.m, s); if (side) add(u.loc, side); }

        const labels = groups.map((k) => p.labels.get(k.host)), here = at === undefined ? '' : p.labels.get(at), hetero = p.kind === 'table' && !p.benzene, nitrogen = groups.some(({ g }) => g.n !== undefined);
        const benzeneOne = p.benzene && n === 1 && info.one, short = p.kind === 'chain' && ends && n === 1 && !unsat.length && (p.n === 2 ? info.two : p.n === 1 ? info.first : '');
        // Where one place is as good as another, or only one is left, no number is written.
        const all = p.benzene && subs.length === 6 && subs.every((s) => s.name === subs[0].name) && !cls;
        const alone = subs.length + (ends ? 0 : n) + (at === undefined ? 0 : 1) <= 1;
        let cite = hetero || p.kind === 'bicyclo' || p.kind === 'spiro' || !alone, citeUn = true;
        if (p.kind === 'chain' && p.n === 1) cite = extra.length > 0 && subs.length > 0; else if (p.kind === 'chain' && p.n === 2) { citeUn = false; if (ends) cite = nitrogen; if (hands.length) cite = true; } else if (p.kind === 'chain') cite = true; else if (p.kind === 'cyclo') { citeUn = unsat.length > 1 || !alone || n > 0 || at !== undefined; if (unsat.length && (n || at !== undefined || subs.length)) cite = true; } else if (benzeneOne || (p.benzene && at !== undefined)) cite = true;
        if (all) cite = false;
        if (hands.length) citeUn = p.n > 2;
        const shown = [...subs.map((s) => ({ ...s, loc: cite ? s.loc : '' })), ...extra];

        let core;
        const unText = () => {
            if (!unsat.length) return `${p.stem}${p.kind === 'table' ? '' : 'an'}`;
            const by = (o) => unsat.filter((u) => u.order === o).map((u) => u.loc), part = (l, word) => (l.length ? `${citeUn ? `-${sorted(l).join()}-` : ''}${MULT[l.length]}${word}` : ''), [d, t] = [by(2), by(3)];
            return `${p.stem}${(d.length || t.length) > 1 ? 'a' : ''}${part(d, 'en')}${part(t, 'yn')}`;
        };
        const e = p.kind === 'table' ? p.e : 'e', withSuffix = (word, k, locs) => { const w = `${elide(MULT[k], word)}${word}`; return `${unText()}${/^[aeiouy]/.test(w) ? '' : e}${locs.length ? `-${sorted(locs).join()}-` : ''}${w}`; };
        if (at !== undefined) {
            const yl = order === 2 ? 'ylidene' : 'yl', plain = p.kind === 'chain' || p.kind === 'cyclo';
            if (p.benzene) core = order === 1 ? 'phenyl' : refuse('this ring hangs by a double bond'); else if (plain && here === '1' && !unsat.length) core = `${p.stem}${yl}`; else core = withSuffix(yl, 1, p.n <= 2 && !shown.length && !hands.length ? [] : [here]);
        } else if (!cls) core = `${unText()}${e}`; else if (benzeneOne) core = info.one; else if (short) core = short;
        else if (ends) core = withSuffix(info.chain, n, []); else core = withSuffix(info.ring || info.suffix, n, (cite && !(p.kind === 'chain' && p.n === 1)) || n > 1 || (p.kind === 'chain' && p.n > 2) || (unsat.length && p.n > 2) ? labels : []);
        const list = hands.length ? `(${hands.sort((a, b) => locant(a.loc) - locant(b.loc)).map((k) => (p.n === 1 || (p.n === 2 && 'EZ'.includes(k.mark)) ? '' : k.loc) + k.mark).join()})-` : '', before = prefixText(shown);
        const name = `${list}${before}${before && /^\d/.test(core) ? '-' : ''}${core}`;
        return { name, words, complex: !!before || /[\d()[\]-]/.test(name), halide: groups[0] && groups[0].g.x };
    }

    // ---- What hangs on a parent ----

    /** The atom q, with all behind it, as a prefix on atom p: { name, complex }. */
    prefix(q, p) {
        const { m } = this, a = m.atoms[q], bond = m.bond(q, p), rest = this.others(q, p), simple = (name) => ({ name, complex: false }), complex = (name) => ({ name, complex: true });
        const within = (s) => (s.complex ? bracket(s.name) : s.name);
        if (this.ring.has(q)) return bond.order > 2 ? refuse('this cannot be named here') : this.component(this.ringParents(q), { at: q, from: p, order: bond.order });
        if (HALO[a.el] && !rest.length && !a.charge) return simple(HALO[a.el]);
        if (a.el === 'O' && !a.charge) {
            if (bond.order === 2) return simple('oxo');
            if (!rest.length) return simple('hydroxy');
            if (this.el(rest[0].to) !== 'C') return refuse('a chain of oxygens or of oxygen with another element has no name here');
            const r = this.prefix(rest[0].to, q), short = { methyl: 'methoxy', ethyl: 'ethoxy', propyl: 'propoxy', butyl: 'butoxy', phenyl: 'phenoxy' }[r.name];
            return short ? simple(short) : complex(`${within(r)}oxy`);
        }
        if (a.el === 'S' && !a.charge) {
            const o = rest.filter((n) => n.bond.order === 2 && this.el(n.to) === 'O').length, r = rest.filter((n) => n.bond.order === 1);
            if (bond.order === 2) return rest.length ? refuse('this sulfur has no name here') : simple('thioxo');
            if (o + r.length !== rest.length || r.length > 1 || (!r.length && o)) return refuse('this sulfur has no name here');
            if (!r.length) return simple('sulfanyl');
            const [{ to }] = r, e = this.el(to);
            if (e === 'O' && o === 2 && this.h(to)) return simple('sulfo');
            if (e === 'N' && o === 2 && !this.ring.has(to)) { const l = this.others(to, q).map((n) => ({ loc: '', ...this.prefix(n.to, to) })); return l.length ? complex(`${prefixText(l)}sulfamoyl`) : simple('sulfamoyl'); }
            if (e !== 'C' && !this.ring.has(to)) return refuse('this sulfur has no name here');
            return complex(`${within(this.prefix(to, q))}${['sulfanyl', 'sulfinyl', 'sulfonyl'][o]}`);
        }
        if (a.el === 'N') {
            const o = rest.filter((n) => this.el(n.to) === 'O'), n = rest.filter((x) => this.el(x.to) === 'N');
            if (a.charge === 1 && bond.order === 1 && o.length === 2 && rest.length === 2 && o.some((x) => m.atoms[x.to].charge === -1) && o.some((x) => x.bond.order === 2)) return simple('nitro');
            if (a.charge) return refuse('charged atoms are not named here');
            if (rest.length === 1 && n.length && n[0].bond.order === 2) { const far = this.others(n[0].to, q); if (far.length === 1 && this.el(far[0].to) === 'N' && this.near[far[0].to].length === 1) return simple('azido'); }
            if (rest.length === 1 && o.length && o[0].bond.order === 2) return simple('nitroso');
            if (bond.order === 2) return rest.length ? refuse('this C=N has no name here') : simple('imino');
            if (rest.some((x) => x.bond.order > 1 || this.el(x.to) !== 'C')) return refuse('this nitrogen has no name here');
            if (!rest.length) return simple('amino');
            const l = rest.map((x) => ({ loc: '', ...this.prefix(x.to, q) }));
            // An acid's group on NH: acetamido.
            if (l.length === 1 && l[0].acyl) return { name: l[0].name.replace(/(acet|form|benz)yl$|benzoyl$/, (w) => ({ acetyl: 'acetamido', formyl: 'formamido', benzoyl: 'benzamido' }[w])).replace(/oyl$/, 'amido').replace(/carbonyl$/, 'carboxamido'), complex: l[0].complex };
            return complex(`${prefixText(l)}amino`);
        }
        if (a.el !== 'C' || a.charge) return refuse(a.charge ? 'charged atoms are not named here' : `${a.el} in such a place is not named here`);
        const group = this.groups.find((g) => g.c === q);
        if (group && group.cls === 'nitrile') return simple('cyano');
        if (group && group.cls === 'acid' && bond.order === 1) return simple('carboxy');
        if (group && bond.order === 1) {
            const [x] = rest.filter((n) => n.bond.order === 1);
            if (!x) return simple('formyl');
            // As an ester's or an amide's own carbon it may be reached from its oxygen or nitrogen, and is an acyl group then.
            const e = this.el(x.to), inRing = this.ring.has(x.to);
            if (e === 'O' && !inRing) return complex(`${within(this.prefix(x.to, q))}carbonyl`);
            if (e === 'N' && !inRing) { const l = this.others(x.to, q).map((n) => ({ loc: '', ...this.prefix(n.to, x.to) })); return l.length ? complex(`${prefixText(l)}carbamoyl`) : simple('carbamoyl'); }
            if (HALIDE[e]) return refuse('an acyl halide beside a higher group has no name here');
            if (inRing) {
                const r = this.component(this.ringParents(x.to), { at: x.to, from: q, order: 1 });
                return { name: /phenyl$/.test(r.name) ? r.name.replace(/phenyl$/, 'benzoyl') : /(\D|^)yl$/.test(r.name) && !/\d-yl$/.test(r.name) ? r.name.replace(/yl$/, 'anecarbonyl') : r.name.replace(/(e?)-(\d+[a-c]?)-yl$/, (w, z, l) => `e-${l}-carbonyl`).replace(/furane-/, 'furan-'), complex: r.complex, acyl: true };
            }
        }
        const part = new Set([q]), beside = [q];
        for (const v of beside) for (const { to } of this.near[v]) if (to !== p && !part.has(to)) { part.add(to); beside.push(to); }
        const paths = this.chains((i) => part.has(i) && (i === q || !this.outside.has(i)), q);
        if (group && bond.order === 1) return this.acyl(q, p, paths);
        const c = rest.map((n) => n.to), methyl = (i) => this.el(i) === 'C' && this.near[i].length === 1 && this.h(i) === 3;
        if (bond.order === 1 && c.length === 3 && c.every(methyl)) return simple('tert-butyl');
        if (bond.order === 1 && c.length === 1 && this.h(q) === 2 && this.ring.has(c[0])) { const r = this.component(this.ringParents(c[0]), { at: c[0], from: q, order: 1 }); if (r.name === 'phenyl') return simple('benzyl'); }
        return this.component(paths.map((l) => this.chainParent(l)), { at: q, from: p, order: bond.order });
    }
    /** propanoyl and its like, on a chain that begins at its carbon. */
    acyl(q, p, paths) {
        const o = this.oxygen(q), was = this.near[q];
        // Without its oxygen the carbon is the chain's first, and its name ends in -yl, or -1-yl after a double bond.
        this.near[q] = was.filter((n) => !o.includes(n.to));
        try {
            const r = this.component(paths.filter((l) => l[0] === q).map((l) => this.chainParent(l)), { at: q, from: p, order: 1 }), n = r.name;
            const name = /ethyl$/.test(n) && !/methyl$/.test(n) ? n.replace(/ethyl$/, 'acetyl') : /-1-yl$/.test(n) ? n.replace(/-1-yl$/, 'oyl') : n.replace(/yl$/, 'anoyl');
            return { name, complex: r.complex, acyl: true };
        } finally { this.near[q] = was; }
    }

    // ---- The whole ----

    name() {
        const { m, chief } = this;
        if (chief === 'ester') {
            // An anhydride is an ester whose alcohol is an acid.
            const g = this.groups.find((x) => x.cls === 'ester' && this.groups.some((y) => y !== x && y.cls === 'ester' && y.o === x.o));
            if (g) {
                const acids = this.near[g.o].map(({ to }) => { const r = this.prefix(to, g.o).name; return /acetyl$/.test(r) ? r.replace(/yl$/, 'ic') : /formyl$/.test(r) ? r.replace(/yl$/, 'ic') : /oyl$/.test(r) ? r.replace(/yl$/, 'ic') : r.replace(/carbonyl$/, 'carboxylic'); }).sort();
                return `${[...new Set(acids)].join(' ')} anhydride`;
            }
        }
        const info = chief && CLASSES[chief], mine = this.groups.filter((g) => g.cls === chief), parents = [], done = new Set();
        for (const a of this.ring) if (!done.has(a)) { const l = this.ringParents(a); l[0].atoms.forEach((i) => done.add(i)); parents.push(...l); }
        const inner = info && info.chain ? new Set(mine.map((g) => g.c)) : new Set();
        parents.push(...this.chains((i) => !this.outside.has(i) || inner.has(i)).map((l) => this.chainParent(l)));
        // Three such groups and more on one chain: propane-1,2,3-tricarboxylic acid.
        if (inner.size > 2) parents.push(...this.chains((i) => !this.outside.has(i) && !inner.has(i)).map((l) => ({ ...this.chainParent(l), outer: true })));
        if (!parents.length) refuse('there is no carbon skeleton to name it by');
        const r = this.component(parents, { cls: chief });
        if (chief === 'halide') { const n = mine.length; if (n > 1) refuse('several acyl halides are not named here'); return `${r.name} ${HALIDE[r.halide]}`; }
        if (!r.words.length) return r.name;
        const same = new Map();
        for (const w of r.words) same.set(w.name, { ...w, k: (same.get(w.name) ? same.get(w.name).k : 0) + 1 });
        return `${[...same.values()].sort((a, b) => (letters(a.name) < letters(b.name) ? -1 : 1)).map((w) => (w.k === 1 ? w.name : w.complex ? `${TIMES[w.k]}${bracket(w.name)}` : `${MULT[w.k]}${/^(tert|sec)-/.test(w.name) ? '-' : ''}${w.name}`)).join(' ')} ${r.name}`;
    }
}

/**
 * The systematic name of a molecule: { name, check }. A ChemError says why there is none: ions and salts, isotopes, elements beyond
 * the usual ones, ring systems outside of the table in nomen.js, hands that neighbours of the same build would have to tell.
 */
export function nameOf(molecule) {
    const m = aromatized(typeof molecule === 'string' ? smiles(molecule) : molecule), proved = { status: 'proved', how: 'the name, read again, gives the same molecule' };
    for (const { name, smiles: s } of KEPT) if (sameMolecule(m, smiles(s))) return { name, check: proved };
    if (m.pieces.length > 1) refuse('several molecules have no name together');
    if (m.atoms.some((a) => a.iso)) refuse('isotopes are not named here');
    if (m.atoms.length > 80) refuse('this molecule is too large to be named here');
    // A mark on an atom that is no centre says nothing, unless others could make it one.
    for (const a of m.atoms) if (a.turn && !handOf(m, a.i)) { if (m.atoms.some((b) => b !== a && b.turn)) refuse('one of its centres is told apart only by the hands of others'); a.turn = ''; }
    for (const s of sideMarks(m)) if (!sideOf(m, s)) { delete s.bond.sides; for (const i of [s.a, s.b]) for (const n of m.near[i]) if (!sideMarks(m).some((t) => t.bond !== s.bond && [t.a, t.b].some((x) => x === n.to))) n.bond.mark = ''; }
    const name = new Namer(m).name();
    let back = null;
    try { back = moleculeOf(name); } catch (e) { if (!(e instanceof ChemError)) throw e; }
    if (!back || !sameMolecule(m, back)) refuse('no name can be given to this with certainty');
    return { name, check: proved };
}
