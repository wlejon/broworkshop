// lib/chem/prepare.js: a reaction said by names, balanced, and how much of each it takes.
//
//     prepare('salicylic acid + acetic anhydride -> aspirin + acetic acid', { 'salicylic acid': '5 g', 'acetic anhydride': '8 mL' }).limiting   // ['salicylic acid']
//
// It counts: nothing here knows whether a reaction goes, how, or what it does to whoever runs it.

import { Q } from '/lib/algebra/num.js';
import { molesOf, react } from './amounts.js';
import { balance, readEquation } from './equation.js';
import { ChemError, formula } from './formula.js';
import { molecule } from './names.js';
import { sameMolecule } from './same.js';
import { readScheme } from './scheme.js';
import { Molecule, smiles } from './smiles.js';

/** Densities of common liquids at 20 to 25 degrees, g/mL, rounded: for turning millilitres into grams. */
const DENSITY = [['O', 1.00], ['CO', 0.79], ['CCO', 0.79], ['CC(C)O', 0.79], ['CCCCO', 0.81], ['CC(C)CCO', 0.81], ['CC(C)=O', 0.79], ['CCC(C)=O', 0.81], ['CC(=O)O', 1.05], ['CC(=O)OC(C)=O', 1.08], ['CCOC(C)=O', 0.90], ['CCOCC', 0.71], ['C1CCOC1', 0.89], ['c1ccccc1', 0.88], ['Cc1ccccc1', 0.87], ['CCCCCC', 0.66], ['C1CCCCC1', 0.78], ['ClCCl', 1.33], ['ClC(Cl)Cl', 1.49], ['Nc1ccccc1', 1.02], ['O=Cc1ccccc1', 1.04], ['OCc1ccccc1', 1.04], ['OC1CCCCC1', 0.96], ['O=C1CCCCC1', 0.95], ['c1ccncc1', 0.98], ['CCN(CC)CC', 0.73], ['CC#N', 0.79], ['CC(=O)Cl', 1.10], ['Brc1ccccc1', 1.50], ['CCCCBr', 1.27], ['OC(=O)CCC', 0.96], ['COC(=O)c1ccccc1O', 1.17]].map(([s, d]) => ({ s, d }));
export function densityOf(m) { for (const x of DENSITY) { x.m = x.m || smiles(x.s); if (sameMolecule(m, x.m, { hands: false })) return x.d; } return null; }

const FORMULA_ONLY = /^(?:CC|[CNO]{3,})$/;   // these are chains in SMILES, though they can be read as formulas
/** The two sides as parts { what, name, formula, times }; a text of formulas alone is an equation, any other a scheme. */
function sidesOf(text) {
    try {
        const e = readEquation(text), part = ({ formula: f }) => ({ what: { text: f.toText() }, name: String(f), said: f.toText(), formula: f });
        const words = String(text).split(/\s+/).filter((w) => FORMULA_ONLY.test(w));
        if (!words.length && !/(?:->|<=>)\[/.test(text)) return { left: e.left.map(part), right: e.right.map(part), arrow: { kind: e.arrow === '\u21cc' ? '<=>' : '->', over: '', under: '' } };
    } catch (e) { if (!(e instanceof ChemError)) throw e; }
    const steps = readScheme(text);
    if (steps.length > 2) throw new ChemError('amounts are worked out for one step at a time; this scheme has several arrows');
    const part = (p) => ({ ...p, name: p.label || p.said, formula: p.what instanceof Molecule ? p.what.formula : formula(p.what.text) });
    return { left: steps[0].parts.map(part), right: steps[1].parts.map(part), arrow: steps[1].arrow };
}
const FILLERS = [['right', 'O', 'water'], ['right', 'Cl', 'hydrogen chloride'], ['right', 'Br', 'hydrogen bromide'], ['right', 'O=C=O', 'carbon dioxide'], ['right', '[H][H]', 'hydrogen'], ['right', 'N', 'ammonia'], ['left', 'O', 'water'], ['left', '[H][H]', 'hydrogen'], ['left', 'O=O', 'oxygen']];

/** Balances what was said. What is missing is looked for among a few small molecules, and `notes` says so. */
function balanced(sides, notes) {
    const go = ({ left, right, arrow }) => balance({ left: left.map((p) => ({ formula: p.formula })), right: right.map((p) => ({ formula: p.formula })), arrow: arrow.kind === '<=>' ? '\u21cc' : '\u2192' });
    try { return { sides, result: go(sides) }; } catch (e) {
        if (!(e instanceof ChemError)) throw e;
        for (const [side, s, name] of FILLERS) {
            const what = smiles(s), more = { ...sides, [side]: [...sides[side], { what, name, said: name, formula: what.formula, added: true }] };
            if (sides[side].some((p) => p.formula.same(what.formula))) continue;
            try { const result = go(more); if (result.value) { notes.push(`${name[0].toUpperCase()}${name.slice(1)} was added, so that the atoms come out; say so if something else ${side === 'right' ? 'comes off' : 'takes part'}.`); return { sides: more, result }; } } catch (x) { if (!(x instanceof ChemError)) throw x; }
        }
        throw new ChemError(`It does not balance: ${e.reason}. Name everything that takes part and comes off, not only what is on the arrow`);
    }
}
function find(parts, key) {
    const k = key.trim().toLowerCase();
    let i = parts.findIndex((p) => [p.name, p.said, p.label].some((s) => s && s.toLowerCase() === k));
    if (i >= 0) return parts[i];
    try { const m = molecule(key); i = parts.findIndex((p) => p.what instanceof Molecule && sameMolecule(p.what, m, { hands: false })); } catch (e) { if (!(e instanceof ChemError)) throw e; }
    if (i < 0) try { const f = formula(key); i = parts.findIndex((p) => p.formula.same(f)); } catch (e) { if (!(e instanceof ChemError)) throw e; }
    if (i < 0) throw new ChemError(`${key} is not in the reaction; there are ${parts.map((p) => p.name).join(', ')}`);
    return parts[i];
}

/**
 * { reaction, check, steps (a scheme's, with its numbers), parts, notes, limiting, yield, work() }. Each part has { name, formula, side,
 * n (its number in the equation), mol, grams, mL (of a liquid whose density is known), before, left, leftGrams, added }; the
 * amounts are null where none were given. `given` maps names to amounts: '5 g', '0.1 mol', '8 mL' (of a liquid in the table), '8 mL at
 * 1.08 g/mL', '25 mL of 0.1 mol/L', a gas with `T` and `p`. One product alone asks what it takes; `at` is the yield to count on, 0.8 for 80 %.
 */
export function prepare(text, given = {}, { at = 1, ...options } = {}) {
    const notes = [], { sides, result } = balanced(sidesOf(text), notes);
    if (!result.value) throw new ChemError(`Several reactions run side by side here, in any proportion: ${result.ways.map(String).join('; ')}`);
    if (result.ways.length) notes.push('Other proportions would balance the atoms too; these are the smallest numbers in which everything takes part.');
    const reaction = result.value, all = [...sides.left.map((p) => ({ ...p, side: -1 })), ...sides.right.map((p) => ({ ...p, side: 1 }))], parts = reaction.terms.map((t, i) => ({ ...all[i], n: Number(t.n), mol: null, grams: null, mL: null, before: null, left: null, leftGrams: null }));
    const scheme = [{ arrow: null, parts: [] }, { arrow: sides.arrow, parts: [] }];
    for (const p of parts) scheme[p.side < 0 ? 0 : 1].parts.push({ what: p.what, times: p.n > 1 ? String(p.n) : '', label: p.label || (p.what instanceof Molecule && p.said && !/[=#()[\]]/.test(p.said) && /[a-z]{3}/.test(p.said) ? p.said : ''), yields: p.yields || '' });
    const out = { reaction, check: result.check, steps: scheme, parts, notes, limiting: [], yield: null, work: () => result.steps() }, keys = Object.keys(given);
    if (!(at > 0 && at <= 1)) throw new ChemError('a yield is above 0 and at most 100 %');
    if (!keys.length) return out;
    const amounts = {}, sizes = new Map();
    for (const key of keys) {
        const p = find(parts, key);
        if (parts.some((q) => q !== p && q.formula.same(p.formula))) throw new ChemError(`Two substances here are ${p.formula}; amounts cannot be told apart`);
        let amount = String(given[key]);
        const said = /^\s*([\d.]+)\s*(mL|L)\s+(?:of|at|x)\s+([\d.]+)\s*g\/mL\s*$/i.exec(amount), plain = /^\s*([\d.]+)\s*(mL|L)\s*$/i.exec(amount);
        if (said || (plain && !options.p)) {
            const rho = said ? Number(said[3]) : p.what instanceof Molecule ? densityOf(p.what) : null, mL = Number((said || plain)[1]) * (/^l$/i.test((said || plain)[2]) ? 1000 : 1);
            if (rho === null) throw new ChemError(`The density of ${p.name} is not in the table; say it: "${amount.trim()} at 1.05 g/mL", or give a mass`);
            if (!said) notes.push(`${p.name}: ${rho.toFixed(2)} g/mL from a small table of rounded densities at 20 to 25 \u00b0C.`);
            sizes.set(p, rho); amount = `${Number((mL * rho).toPrecision(8))} g`;
        }
        if (amounts[p.formula.toText()]) throw new ChemError(`${p.name} is given twice`);
        amounts[p.formula.toText()] = p.side > 0 && at < 1 && keys.length === 1 ? `${molesOf(p.formula, amount, options).n.div(Q.from(String(at)))} mol` : amount;
    }
    const r = react(reaction, amounts, options);
    r.rows.forEach((row, i) => {
        const p = parts[i], num = (q) => (q ? q.toNumber() : null), rho = sizes.get(p) || (p.what instanceof Molecule ? densityOf(p.what) : null);
        Object.assign(p, { mol: num(row.n), grams: num(row.grams), before: num(row.before), left: num(row.left), leftGrams: num(row.leftGrams), mL: rho ? num(row.grams) / rho : null });
    });
    if (at < 1) notes.push(`A yield of ${Math.round(100 * at)} % is counted on${keys.length === 1 && find(parts, keys[0]).side > 0 ? ': the amounts are for as much more' : '; the table shows what all of it would give'}.`);
    const names = r.limiting.map((f) => parts.find((p) => p.formula.same(f)).name), [got] = r.yield;
    return Object.assign(out, { limiting: parts.filter((p) => p.side < 0 && p.before !== null).length > 1 ? names : [], yield: got ? { name: parts.find((p) => p.formula.same(got.formula)).name, part: got.part.toNumber() } : null, amountsCheck: r.check, work: () => r.steps() });
}
