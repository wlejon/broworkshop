// lib/chem/names.js: molecules from their names.
//
//     moleculeOf('2-(acetyloxy)benzoic acid')     moleculeOf('ethyl (2E)-but-2-enoate')     moleculeOf('tert-butyl alcohol')
//
// A name is read in every way its words allow, and every way is built. Numbers that are left out are tried at every place.
// All that can be built must be one molecule, else the name is refused: dichlorobenzene is, dichloromethane is not.

import { setHand, setSide } from './cip.js';
import { ChemError } from './formula.js';
import { COMMON, KEPT, MULT, RINGS, RING_ALIASES, STEMS, TIMES, bicyclo, chain, cyclo, spiro } from './nomen.js';
import { sameMolecule } from './same.js';
import { Molecule, smiles } from './smiles.js';
import { toSMILES } from './write.js';

// Groups by the SMILES that begins at the atom they hang by, with a hydrogen where the bond to the rest goes.
const SIMPLE = {
    fluoro: 'F', chloro: 'Cl', bromo: 'Br', iodo: 'I', hydroxy: 'O', amino: 'N', sulfanyl: 'S', mercapto: 'S', nitro: '[NH+](=O)[O-]', nitroso: 'N=O', azido: 'N=[N+]=[N-]', cyano: 'C#N', formyl: 'C=O', carboxy: 'C(=O)O', carbamoyl: 'C(=O)N', sulfo: 'S(=O)(=O)O', sulfamoyl: 'S(=O)(=O)N',
    phenoxy: 'Oc1ccccc1', acetoxy: 'OC(C)=O', vinyl: 'C=C', allyl: 'CC=C', propargyl: 'CC#C', isopropyl: 'C(C)C', isobutyl: 'CC(C)C', 'sec-butyl': 'C(C)CC', 'tert-butyl': 'C(C)(C)C', isopentyl: 'CCC(C)C', neopentyl: 'CC(C)(C)C', isopropoxy: 'OC(C)C', 'tert-butoxy': 'OC(C)(C)C',
};
const DOUBLE = { oxo: 'O', thioxo: 'S', imino: 'N' };
const HEADS = { oxy: 'O', amino: 'N', sulfanyl: 'S', thio: 'S', sulfinyl: '[SH2]=O', sulfonyl: '[SH2](=O)=O', carbonyl: 'C=O', carbamoyl: 'C(=O)N', sulfamoyl: 'S(=O)(=O)N' };
// What a suffix adds: `parts` on the atom it stands for, `self` the bond by which that atom itself hangs on something, `end` for
// those that are the end of a chain. `N`, `acid` and `at` point into a part: its nitrogen, an ester's oxygen, the atom it hangs by.
const O2 = { frag: 'O', order: 2 };
const SUFFIX = {
    ol: { parts: [{ frag: 'O' }] }, thiol: { parts: [{ frag: 'S' }] }, amine: { parts: [{ frag: 'N', N: 0 }] }, one: { parts: [O2] },
    'oic#': { end: 1, parts: [O2, { frag: 'O' }] }, al: { end: 1, parts: [O2] }, oate: { end: 1, parts: [O2, { frag: 'O', acid: 0 }] }, amide: { end: 1, parts: [O2, { frag: 'N', N: 0 }] }, nitrile: { end: 1, parts: [{ frag: 'N', order: 3 }] },
    'carboxylic#': { parts: [{ frag: 'C(=O)O' }] }, carboxylate: { parts: [{ frag: 'C(=O)O', acid: 2 }] }, carboxamide: { parts: [{ frag: 'C(=O)N', N: 2 }] }, carbaldehyde: { parts: [{ frag: 'C=O' }] }, carbonitrile: { parts: [{ frag: 'C#N' }] }, 'sulfonic#': { parts: [{ frag: 'S(=O)(=O)O' }] }, sulfonamide: { parts: [{ frag: 'S(=O)(=O)N', N: 3 }] },
    yl: { sub: 1, self: 1, parts: [] }, ylidene: { sub: 1, self: 2, parts: [] }, oyl: { sub: 1, end: 1, self: 1, parts: [O2] }, amido: { sub: 1, end: 1, parts: [O2, { frag: 'N', N: 0, at: 0 }] },
    carbonyl: { sub: 1, parts: [{ frag: 'C=O', at: 0 }] }, carboxamido: { sub: 1, parts: [{ frag: 'C(=O)N', N: 2, at: 2 }] }, sulfonyl: { sub: 1, parts: [{ frag: '[SH2](=O)=O', at: 0 }] },
};
const BENZENE = { smiles: 'c1ccccc1', labels: ['1', '2', '3', '4', '5', '6'] }, RING6 = BENZENE.labels;
/** Parents that hold their chief group already. */
const PARENTS = { phenol: { smiles: 'Oc1ccccc1', labels: ['', ...RING6] }, aniline: { smiles: 'Nc1ccccc1', labels: ['', ...RING6], N: [0] }, toluene: { smiles: 'Cc1ccccc1', labels: ['', ...RING6] }, anisole: { smiles: 'COc1ccccc1', labels: ['', '', ...RING6] }, styrene: { smiles: 'C=Cc1ccccc1', labels: ['', '', ...RING6] }, amine: { smiles: 'N', labels: [''], all: true } };
/** Acids by the roots of their old names: [root, skeleton, places of the acid groups, double bonds]. */
const ROOTS = [['form', chain(1), 1], ['acet', chain(2), 1], ['propion', chain(3), 1], ['butyr', chain(4), 1], ['valer', chain(5), 1], ['acryl', chain(3), 1, [{ order: 2, n: 1, locs: ['2'] }]], ['oxal', chain(2), 2], ['malon', chain(3), 2], ['succin', chain(4), 2], ['glutar', chain(5), 2], ['adip', chain(6), 2], ['benz', BENZENE, ['1']], ['phthal', BENZENE, ['1', '2']], ['isophthal', BENZENE, ['1', '3']], ['terephthal', BENZENE, ['1', '4']]];
const ENDINGS = [['ic#', 'oic#', 'carboxylic#'], ['oic#', 'oic#', 'carboxylic#'], ['ate', 'oate', 'carboxylate'], ['oate', 'oate', 'carboxylate'], ['amide', 'amide', 'carboxamide'], ['onitrile', 'nitrile', 'carbonitrile'], ['aldehyde', 'al', 'carbaldehyde'], ['yl', 'oyl', 'carbonyl'], ['oyl', 'oyl', 'carbonyl'], ['amido', 'amido', 'carboxamido']];
const RING_WORDS = [...RINGS.map((r) => [r.name.toLowerCase().replace(/^1h-/, ''), r]), ...Object.entries(RING_ALIASES).map(([word, name]) => [word, RINGS.find((r) => r.name === name)])].map(([word, r]) => ({ word: word.replace(/e$/, ''), e: word.endsWith('e'), parent: { smiles: r.smiles, labels: r.labels } }));

// ---- Reading: a word in all the ways it can be taken apart ----

const head = (smi, prefixes) => ({ parent: { smiles: smi, labels: [], all: true }, unsat: [], suffix: { key: 'at', n: 1 }, prefixes });

/** `body(at, role)` gives [{ v: node, at: where it ends }]; `far` is how far anything could be read. */
function reader(s) {
    const memo = new Map(), state = { far: 0 };
    const once = (tag, f) => (at, role = '') => { const key = `${tag}${role}${at}`; if (!memo.has(key)) { memo.set(key, []); const r = f(at, role); for (const x of r) state.far = Math.max(state.far, x.at); memo.set(key, r); } return memo.get(key); };
    const is = (word, at) => s.startsWith(word, at);
    const locants = (at) => { const m = /^((?:\d+[a-c]?|N'?)(?:,(?:\d+[a-c]?|N'?))*)-/.exec(s.slice(at)); return m && { v: m[1].split(','), at: at + m[0].length }; };
    const times = (at, last) => {
        const out = [[1, at]];
        for (let n = 2; n < MULT.length; n++) {
            if (is(MULT[n], at)) { const q = at + MULT[n].length; out.push([n, q]); if (/^-(tert|sec)-/.test(s.slice(q))) out.push([n, q + 1]); }
            if (TIMES[n] && is(TIMES[n], at)) out.push([n, at + TIMES[n].length]);
            if (last && MULT[n].endsWith('a') && is(MULT[n].slice(0, -1), at) && /[ao]/.test(s[at + MULT[n].length - 1] || '')) out.push([n, at + MULT[n].length - 1]);
        }
        return out;
    };
    /** What may follow a skeleton: nothing (its 'e', or `bare`), or a suffix with its numbers. */
    const ending = (at, role, ends, bare) => {
        const out = [];
        for (const e of s[at] === 'e' ? [at, at + 1] : [at]) {
            if (role === 'whole' && (e > at || bare)) out.push({ suffix: null, at: e });
            const l = s[e] === '-' ? locants(e + 1) : null;
            for (const [n, q] of times(l ? l.at : e, true)) for (const [key, x] of Object.entries(SUFFIX)) if (is(key, q) && !!x.sub === (role === 'sub') && (ends || !x.end) && !(l && l.v.length !== n)) out.push({ suffix: { key, n, locs: l ? l.v : null }, at: q + key.length });
        }
        return out;
    };
    /** After a stem: an, en, yn and what follows. */
    const tail = (at, role, parent, ends) => {
        const out = [], add = (unsat, list) => { for (const e of list) out.push({ v: { parent, unsat, suffix: e.suffix }, at: e.at }); };
        if (role === 'sub') for (const key of ['ylidene', 'yl']) if (is(key, at)) out.push({ v: { parent, unsat: [], suffix: { key, n: 1, locs: ['1'], given: true } }, at: at + key.length });
        if (is('an', at)) add([], ending(at + 2, role, ends, false));
        const more = (from, unsat) => {
            for (const a of s[from] === 'a' ? [from, from + 1] : [from]) {
                const l = s[a] === '-' ? locants(a + 1) : null;
                for (const [n, q] of times(l ? l.at : a)) for (const [word, order] of [['en', 2], ['yn', 3]]) {
                    if (!is(word, q) || (l && l.v.length !== n) || unsat.some((u) => u.order === order)) continue;
                    const list = [...unsat, { order, n, locs: l ? l.v : null }];
                    add(list, ending(q + 2, role, ends, false));
                    more(q + 2, list);
                }
            }
        };
        more(at, []);
        return out;
    };
    const stems = (at, make) => { const out = []; for (let n = 1; n < STEMS.length; n++) if (is(STEMS[n], at)) out.push(...make(n, at + STEMS[n].length)); if (is('eicos', at)) out.push(...make(20, at + 5)); return out; };
    /** A skeleton with its double bonds and its suffix, without prefixes. */
    const hydride = once('h', (at, role) => {
        const out = [];
        if (role === 'sub') {
            if (is('phenyl', at)) out.push({ v: { parent: BENZENE, unsat: [], suffix: { key: 'yl', n: 1, locs: ['1'], given: true } }, at: at + 6 });
            if (is('benzyl', at)) out.push({ v: { parent: PARENTS.toluene, unsat: [], suffix: { key: 'at', n: 1 } }, at: at + 6 });
        } else for (const [word, parent] of Object.entries(PARENTS)) if (is(word, at)) out.push({ v: { parent, unsat: [], suffix: null }, at: at + word.length });
        for (const [root, parent, places, unsat = []] of ROOTS) if (is(root, at)) for (const [word, onChain, onRing] of ENDINGS) {
            const ring = parent === BENZENE, key = ring ? onRing : onChain;
            if (ring && word === 'yl') continue;   // benzyl is not benzoyl
            if (is(word, at + root.length) && !!SUFFIX[key].sub === (role === 'sub')) out.push({ v: { parent, unsat, suffix: { key, n: ring ? places.length : places, locs: ring ? places : null, given: true } }, at: at + root.length + word.length });
        }
        for (const from of is('1h-', at) ? [at, at + 3] : [at]) for (const { word, e, parent } of RING_WORDS) if (is(word, from)) for (const x of ending(from + word.length, role, false, !e)) out.push({ v: { parent, unsat: [], suffix: x.suffix }, at: x.at });
        out.push(...stems(at, (n, q) => {
            const parent = chain(n), l = tail(q, role, parent, true);
            if (role === 'sub' && is('oxy', q)) l.push({ v: head('O', [{ locs: null, n: 1, sub: { parent, unsat: [], suffix: { key: 'yl', n: 1, locs: ['1'] }, prefixes: [] } }]), at: q + 3 });
            return l;
        }));
        if (is('cyclo', at)) out.push(...stems(at + 5, (n, q) => (n < 3 ? [] : tail(q, role, cyclo(n), false))));
        const two = /^(?:bicyclo\[(\d+)\.(\d+)\.(\d+)\]|spiro\[(\d+)\.(\d+)\])/.exec(s.slice(at));
        if (two) {
            const [a, b, c, d, e] = two.slice(1).map(Number), size = two[1] ? a + b + c + 2 : d + e + 1;
            if (size < STEMS.length && (two[1] ? a >= b && b >= c && b > 0 : d <= e && d > 1)) out.push(...stems(at + two[0].length, (n, q) => (n === size ? tail(q, role, two[1] ? bicyclo(a, b, c) : spiro(d, e), false) : [])));
        }
        return out;
    });
    /** What may stand as a prefix: a simple group, one in brackets, or a skeleton, with -oxy and the like behind it. */
    const sub = once('s', (at) => {
        const out = [], close = { '(': ')', '[': ']', '{': '}' }[s[at]];
        if (close) for (const r of body(at + 1, 'sub')) if (s[r.at] === close) out.push({ v: r.v, at: r.at + 1 });
        for (const [word, frag] of Object.entries(SIMPLE)) if (is(word, at)) out.push({ v: { frag, order: 1 }, at: at + word.length });
        for (const [word, frag] of Object.entries(DOUBLE)) if (is(word, at)) out.push({ v: { frag, order: 2 }, at: at + word.length });
        for (const r of hydride(at, 'sub')) out.push({ v: { prefixes: [], ...r.v }, at: r.at });
        for (let i = 0; i < out.length && i < 60; i++) if (out[i].v.order !== 2 && !(out[i].v.suffix && out[i].v.suffix.key === 'ylidene')) for (const [word, frag] of Object.entries(HEADS)) if (is(word, out[i].at)) out.push({ v: head(frag, [{ locs: null, n: 1, sub: out[i].v }]), at: out[i].at + word.length });
        return out;
    });
    const prefix = once('p', (at) => {
        const out = [], l = locants(at);
        for (const [n, q] of times(l ? l.at : at)) if (!l || l.v.length === n) for (const r of sub(q)) { const v = { locs: l ? l.v : null, n, sub: r.v }; out.push({ v, at: r.at }); if (s[r.at] === '-') out.push({ v, at: r.at + 1 }); }
        return out;
    });
    const rest = once('r', (at, role) => {
        const out = [], l = locants(at);
        for (const r of hydride(at, role)) out.push({ v: { prefixes: [], ...r.v }, at: r.at });
        if (l) for (const r of hydride(l.at, role)) if (!r.v.prefixes) out.push({ v: { prefixes: [], ...r.v, front: l.v }, at: r.at });
        if (role === 'sub') for (const [word, frag] of Object.entries(HEADS)) if (is(word, at)) out.push({ v: head(frag, []), at: at + word.length });
        for (const p of prefix(at)) for (const r of rest(p.at, role)) if (out.length < 400) out.push({ v: { ...r.v, prefixes: [p.v, ...r.v.prefixes] }, at: r.at });
        return out;
    });
    const body = (at, role) => {
        const m = /^(?:\(((?:\d*[rsez])(?:,\d*[rsez])*)\)|(cis|trans))-/.exec(s.slice(at));
        if (!m) return [...rest(at, role), ...(role === 'sub' ? sub(at) : [])];
        const stereo = m[2] ? [{ loc: '', mark: m[2] }] : m[1].split(',').map((x) => ({ loc: x.slice(0, -1), mark: x.slice(-1).toUpperCase() }));
        return rest(at + m[0].length, role).map((r) => ({ v: { ...r.v, stereo }, at: r.at }));
    };
    return { state, times, whole: (role, end = s.length) => body(0, role).filter((r) => r.at === end).map((r) => r.v), counted: () => times(0).flatMap(([n, q]) => body(q, 'sub').filter((r) => r.at === s.length).map((r) => ({ n, node: r.v }))) };
}

// ---- Building ----

class Fail extends Error {}
const known = new Map(), fragment = (s) => { if (!known.has(s)) known.set(s, smiles(s)); return known.get(s); };

class Builder {
    constructor(pick) { this.pick = pick; this.atoms = []; this.bonds = []; this.stereo = []; }
    /** Adds a fragment and gives the number of its first atom. */
    add(text) {
        const f = fragment(text), off = this.atoms.length;
        for (const a of f.atoms) this.atoms.push({ i: off + a.i, el: a.el, charge: a.charge, iso: 0, h: a.h, aromatic: a.aromatic, order: [], turn: '' });
        for (const b of f.bonds) this.bonds.push({ i: this.bonds.length, a: off + b.a, b: off + b.b, order: b.order, aromatic: b.aromatic, mark: '' });
        return off;
    }
    /** Hydrogens given up for bonds. */
    take(i, n) { if (this.atoms[i].h < n) throw new Fail('an atom would have too many bonds'); this.atoms[i].h -= n; }
    bond(a, b, order) { this.bonds.push({ i: this.bonds.length, a, b, order, aromatic: false, mark: '' }); }
    /** Hangs `part` ({ at, order }, its hydrogens given up already) on atom i. */
    hang(i, { at, order }) { this.take(i, order); this.bond(i, at, order); }
    raise(i, j, by) {
        const b = this.bonds.find((x) => (x.a === i && x.b === j) || (x.a === j && x.b === i));
        if (!b || b.aromatic) throw new Fail('a double bond has no place there');
        this.take(i, by); this.take(j, by); b.order += by;
    }
    finish() {
        for (const b of this.bonds) { this.atoms[b.a].order.push(b.b); this.atoms[b.b].order.push(b.a); }
        const m = new Molecule(this.atoms, this.bonds);
        for (const { i, j, mark } of this.stereo) {
            const hand = mark === 'R' || mark === 'S', works = (f) => { try { f(); return true; } catch (e) { if (e instanceof ChemError) return false; throw e; } };
            if (hand && i !== undefined) { setHand(m, i, mark); continue; }
            if (hand) { const l = m.atoms.filter((a) => { const was = [a.order, a.turn], ok = works(() => setHand(m, a.i, mark)); if (ok) [a.order, a.turn] = was; return ok; }); if (l.length !== 1) throw new Fail(`${mark} needs a number here`); setHand(m, l[0].i, mark); continue; }
            const l = m.bonds.filter((b) => b.order === 2 && !b.aromatic && !m.inRing(b) && (i === undefined || (b.a === i && (b.b === j || j === undefined)) || (b.b === i && (b.a === j || j === undefined)))).filter((b) => { const ok = works(() => setSide(m, b, mark)); delete b.sides; return ok; });
            if (l.length !== 1) throw new Fail(l.length ? `${mark} needs a number here` : `there is no double bond that is ${mark}`);
            setSide(m, l[0], mark);
        }
        m.source = toSMILES(m);
        return m;
    }
    /** Builds a node of a name: { at, order } by which it hangs on something, and `acids`, the oxygens an ester's names belong to. */
    grow(node) {
        if (node.frag) { const at = this.add(node.frag); this.take(at, node.order); return { at, order: node.order, acids: [] }; }
        const { parent } = node, off = this.add(parent.smiles), size = this.atoms.length - off, place = new Map(), Ns = (parent.N || []).map((i) => off + i), acids = [];
        parent.labels.forEach((l, i) => { if (l) place.set(l, off + i); });
        const at = (l) => { if (!place.has(l)) throw new Fail(`there is no position ${l}`); return place.get(l); };
        let suffix = node.suffix && { ...node.suffix }, hang = null;
        const unsat = node.unsat.map((u) => ({ ...u })), rule = suffix && SUFFIX[suffix.key];
        if (node.front) {
            const open = suffix && rule && !rule.end && !suffix.locs ? suffix : unsat.find((u) => !u.locs);
            if (!open || open.n !== node.front.length) throw new Fail('its numbers belong to nothing');
            open.locs = node.front;
        }
        // Where some numbers are written, a missing one is 1; where none are, any place might be meant.
        const counted = [...node.prefixes, ...unsat, ...(suffix ? [suffix] : [])].some((x) => x.locs && !x.given && x.locs.some((l) => /\d/.test(l)));
        for (const u of unsat) for (let k = 0; k < u.n; k++) {
            const next = (l) => (place.has(String(Number(l) + 1)) ? at(String(Number(l) + 1)) : at('1')), free = [...place.keys()].filter((l) => /^\d+$/.test(l) && this.atoms[at(l)].h >= u.order - 1 && this.atoms[next(l)].h >= u.order - 1);
            const l = u.locs ? u.locs[k] : counted && u.n === 1 ? '1' : free[this.pick(free.length)];
            if (!/^\d+$/.test(l)) throw new Fail(`there is no double bond at ${l}`);
            this.raise(at(l), next(l), u.order - 1);
        }
        if (suffix && suffix.key === 'at') { this.take(off, 1); hang = { at: off, order: 1 }; } else if (suffix) {
            let locs = suffix.locs;
            if (rule.end) {
                const ends = suffix.n === 1 ? ['1'] : suffix.n === 2 && place.size > 1 ? ['1', String(place.size)] : null;
                if (!ends || (locs && locs.join() !== ends.join())) throw new Fail('this group stands at the end of a chain');
                locs = ends;
            }
            if (!locs && counted) { if (suffix.n > 1) throw new Fail('the suffix needs numbers'); locs = ['1']; }
            const seen = new Set();
            for (let k = 0; k < suffix.n; k++) {
                const need = rule.self || rule.parts[0].order || 1, free = locs ? null : [...place.values()].filter((i) => !(suffix.key === 'one' && seen.has(i)) && this.atoms[i].h >= need && (suffix.key !== 'one' || size === 1 || this.atoms[i].h <= 2));
                const c = locs ? at(locs[k]) : free[this.pick(free.length)];
                seen.add(c);
                for (const p of rule.parts) {
                    const f = this.add(p.frag), order = p.order || 1;
                    this.take(f, order); this.hang(c, { at: f, order });
                    if (p.N !== undefined) Ns.push(f + p.N);
                    if (p.acid !== undefined) acids.push(f + p.acid);
                    if (p.at !== undefined) { if (hang) throw new Fail('it hangs on two places'); this.take(f + p.at, 1); hang = { at: f + p.at, order: 1 }; }
                }
                if (rule.self) { if (hang) throw new Fail('it hangs on two places'); this.take(c, rule.self); hang = { at: c, order: rule.self }; }
            }
        }
        const two = node.prefixes.some((p) => p.locs && p.locs.includes("N'"));
        for (const p of node.prefixes) {
            // Halogens and the like without a number are on carbon, and so is all that has none before methanamine.
            const order = p.sub.order || (p.sub.suffix && p.sub.suffix.key === 'ylidene' ? 2 : 1), onCarbon = (p.sub.frag && /^(F|Cl|Br|I|O|\[NH\+\].*)$/.test(p.sub.frag)) || (size === 1 && !parent.all);
            const open = parent.all ? Array.from({ length: size }, (_, i) => off + i) : [...place.values(), ...(onCarbon ? [] : Ns)];
            if (!p.locs && counted && !parent.all && size > 1) throw new Fail('one of its groups needs a number');
            let from = 0;
            for (let k = 0; k < p.n; k++) {
                let i;
                if (p.locs) {
                    const l = p.locs[k];
                    if (l[0] !== 'N') i = at(l); else { if (!Ns.length) throw new Fail('there is no nitrogen for N'); i = l === "N'" ? Ns[1] : two ? Ns[0] : Ns[this.pick(Ns.length)]; }
                    if (i === undefined) throw new Fail(`there is no ${l}`);
                } else { const free = open.map((x, j) => j).filter((j) => j >= from && this.atoms[open[j]].h >= order), j = free[this.pick(free.length)]; from = j; i = open[j]; }
                this.hang(i, this.grow(p.sub));
            }
        }
        for (const { loc, mark } of node.stereo || []) { const i = loc ? at(loc) : undefined, j = loc ? place.get(String(Number(loc) + 1)) : undefined; this.stereo.push({ i, j: mark === 'E' || mark === 'Z' ? (this.bonds.some((b) => b.order === 2 && ((b.a === i && b.b === j) || (b.b === i && b.a === j))) ? j : undefined) : j, mark }); }
        return { ...(hang || {}), acids };
    }
}

const TOO_MANY = 600;
/** All molecules that the ways of reading (functions of a Builder) come to; more than one is one too many. */
function build(ways, name) {
    const found = [];
    let why = '', runs = 0;
    for (const way of ways) {
        const script = [];
        for (;;) {
            const widths = [];
            let at = 0;
            const pick = (n) => { if (!n) throw new Fail('there is no place left for one of its groups'); if (at === script.length) script.push(0); widths[at] = n; return script[at++]; };
            try {
                const b = new Builder(pick);
                way(b);
                const m = b.finish();
                if (!found.some((f) => sameMolecule(f, m))) found.push(m);
            } catch (e) { if (!(e instanceof Fail) && !(e instanceof ChemError)) throw e; why = why || e.reason || e.message; }
            script.length = at;
            while (script.length && script[script.length - 1] + 1 >= widths[script.length - 1]) script.pop();
            if (++runs > TOO_MANY) throw new ChemError('this name leaves too much open: it needs numbers', name);
            if (found.length > 1) throw new ChemError(`this name fits more than one molecule, such as ${found[0]} and ${found[1]}: it needs numbers`, name);
            if (!script.length) break;
            script[script.length - 1]++;
        }
    }
    if (!found.length) throw new ChemError(why || 'this name cannot be read', name);
    return found[0];
}

// ---- Names of several words ----

const HALIDES = { fluoride: 'F', chloride: 'Cl', bromide: 'Br', iodide: 'I', cyanide: 'C#N', azide: 'N=[N+]=[N-]', alcohol: 'O' }, BETWEEN = { ether: 'O', ketone: 'C=O', sulfide: 'S', sulfoxide: '[SH2]=O', sulfone: '[SH2](=O)=O' }, METALS = { lithium: 'Li', sodium: 'Na', potassium: 'K' };
const TO_ACYL = { 'oic#': 'oyl', 'carboxylic#': 'carbonyl' };

/** Letters small but for the N of a nitrogen's place, and 'acid' joined to the word before it. */
function normal(text) {
    const t = text.trim().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2032\u2019]/g, "'").replace(/\s+/g, ' ');
    return [...t].map((c, i) => (c === 'N' && /^N'?[,-]/.test(t.slice(i)) && !/[A-Za-z]/.test(t[i - 1] || '') ? c : c.toLowerCase())).join('').replace(/ic acid\b/g, 'ic#').replace(/(^|[-\s([])n-(?=[a-z]+yl)/g, '$1');
}

/** The ways to read a name, as functions of a Builder. */
function waysOf(s, name) {
    const words = s.split(' '), last = words[words.length - 1], before = words.slice(0, -1);
    const lost = (r, word) => { const shown = word.slice(r.state.far).replace(/#/g, ' acid'); throw new ChemError(shown && r.state.far ? `"${shown}" cannot be read here` : `"${word.replace(/#/g, ' acid')}" is no name that is known here`, name); };
    /** Groups that words name, as many as needed: every way as a list of nodes. */
    const groups = (list, need) => {
        let all = [[]];
        for (const w of list) { const r = reader(w), l = r.counted(); if (!l.length) lost(r, w); all = all.flatMap((sofar) => l.map(({ n, node }) => [...sofar, ...new Array(n).fill(node)])); }
        const fit = all.filter((l) => l.length === need);
        // One group named alone may stand for both: ethyl ether.
        return fit.length ? fit : need === 2 && list.length === 1 ? all.filter((l) => l.length === 1).map((l) => [l[0], l[0]]) : [];
    };
    if (before.length && Object.hasOwn(HALIDES, last)) return groups([before.join(' ')], 1).map(([g]) => (b) => { const x = b.grow(g); if (x.at === undefined) throw new Fail('this is no group'); b.hang(b.add(HALIDES[last]), x); });
    if (before.length && Object.hasOwn(BETWEEN, last)) return groups(before, 2).map((l) => (b) => { const mid = b.add(BETWEEN[last]); for (const g of l) b.hang(mid, b.grow(g)); });
    if (before.length && last === 'anhydride') {
        const acids = before.map((w) => { const word = `${w.replace(/#$/, '')}#`, r = reader(word), l = r.whole('whole').filter((n) => n.suffix && n.suffix.n === 1 && TO_ACYL[n.suffix.key]); if (!l.length) lost(r, word); return l.map((n) => ({ ...n, suffix: { ...n.suffix, key: TO_ACYL[n.suffix.key] } })); });
        if (acids.length > 2) return [];
        const [p, q = p] = acids;
        return p.flatMap((x) => q.map((y) => (b) => { const o = b.add('O'); b.hang(o, b.grow(x)); b.hang(o, b.grow(y)); }));
    }
    if (last.endsWith('ate')) {
        const r = reader(last), acids = r.whole('whole').filter((n) => n.suffix && /ate$/.test(n.suffix.key));
        if (!acids.length) lost(r, last);
        const metals = before.map((w) => [1, 2, 3].flatMap((n) => { const el = METALS[w.slice(MULT[n].length)]; return el && w.startsWith(MULT[n]) ? [[n, el]] : []; })[0]).filter(Boolean), names = before.filter((w) => !Object.keys(METALS).some((k) => w.endsWith(k)));
        return acids.flatMap((acid) => {
            const n = acid.suffix.n, salts = metals.flatMap(([k, el]) => new Array(k).fill(el)), need = n - salts.length;
            if (need < 0 || (need && !names.length) || (!need && names.length)) return [];
            return (need ? groups(names, need) : [[]]).map((l) => (b) => {
                const open = b.grow(acid).acids;
                for (const g of l) b.hang(open.splice(b.pick(open.length), 1)[0], b.grow(g));
                open.forEach((o, i) => { b.take(o, 1); b.atoms[o].charge = -1; b.add(`[${salts[i]}+]`); });
            });
        });
    }
    if (before.length) throw new ChemError(`"${last.replace(/#/g, ' acid')}" cannot follow another word here`, name);
    const r = reader(s), plain = r.whole('whole').map((node) => (b) => { if (b.grow(node).acids.length) throw new Fail('an ester names what stands on its oxygen'); });
    // 2-phenylethylamine: a group with all it carries, on NH2.
    const amine = s.endsWith('amine') ? r.whole('sub', s.length - 5).map((g) => (b) => b.hang(b.add('N'), b.grow(g))) : [];
    if (!plain.length && !amine.length) lost(r, s);
    return [...plain, ...amine];
}

/** The molecule a name stands for, its `source` a SMILES. A ChemError says what cannot be read, or that the name fits several. */
export function moleculeOf(name) {
    const text = String(name).trim(), low = text.toLowerCase(), key = [text, low].find((k) => Object.hasOwn(COMMON, k)), kept = KEPT.find((k) => k.name === low);
    if (!text) throw new ChemError('there is no name');
    if (kept) return smiles(kept.smiles);
    if (key) return COMMON[key][0] === ':' ? smiles(COMMON[key].slice(1)) : moleculeOf(COMMON[key]);
    const s = normal(text);
    if (/#./.test(s.replace(/# /g, ' '))) throw new ChemError('"acid" ends a name', text);
    return build(waysOf(s, text), text);
}

let kept = null;
/** The molecules with a common name here that have a formula: [{ name, molecule }]. There can be any number of others. */
export function commonWith(f) {
    if (!kept) kept = [...KEPT.map((k) => k.name), ...Object.keys(COMMON)].flatMap((name) => { try { const m = moleculeOf(name); return [{ name, molecule: m, formula: m.formula }]; } catch (e) { if (e instanceof ChemError) return []; throw e; } });
    const out = [];
    for (const k of kept) if (k.formula.same(f) && !out.some((o) => sameMolecule(o.molecule, k.molecule, { hands: false }))) out.push({ name: k.name, molecule: k.molecule });
    return out;
}

const SHORT = ['thf', 'mtbe', 'dmf', 'dmso', 'tnt'];
/** The common name of a molecule, hands and sides included, or null where none is known here. */
export function commonName(m) {
    commonWith(m.formula);
    const found = kept.find((k) => k.formula.same(m.formula) && sameMolecule(k.molecule, m));
    return found ? (SHORT.includes(found.name) ? found.name.toUpperCase() : found.name) : null;
}

/** A molecule from a SMILES or from a name. */
export function molecule(text) {
    const t = String(text).trim();
    let said;
    try { return smiles(t); } catch (e) { if (!(e instanceof ChemError)) throw e; said = e; }
    // No SMILES has these letters outside of brackets.
    if (/[adefghjkmqtuvwxyz]/.test(t.replace(/\[[^\]]*\]/g, '')) || /\s/.test(t)) return moleculeOf(t);
    throw said;
}
