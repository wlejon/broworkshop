// apps/chem/everyday.js: substances by the names they have in a kitchen, what is known of the commonest ones, and what a few
// of them do with each other. Everything here is common knowledge written down; what is not here is not guessed.

import { ChemError, commonWith, formula, molecule, moleculeOf, sameMolecule } from '/lib/chem/index.js';
import { metric, numbered } from '/lib/kit/plainly.js';

const SALT = (cation, anion) => `[${cation}].${anion}`;
/** Names people use: what is drawn for it, its name in chemistry, and what of it is taken for granted. */
const NAMES = {
    alcohol: ['CCO', 'ethanol', 'Alcohol here is ethanol, the one in drinks.'], 'drinking alcohol': ['CCO', 'ethanol'], spirit: ['CCO', 'ethanol'], 'rubbing alcohol': ['CC(C)O', 'isopropanol', 'Rubbing alcohol is isopropanol in water; it can be ethanol too.'], 'wood alcohol': ['CO', 'methanol'],
    vinegar: ['CC(=O)O', 'acetic acid', 'Vinegar is acetic acid in water, about 5 %.'], 'lemon juice': ['OC(=O)CC(O)(CC(=O)O)C(=O)O', 'citric acid', 'What is sour in lemon juice is citric acid.'], 'vitamin c': ['OCC(O)C1OC(=O)C(O)=C1O', 'ascorbic acid'], 'ascorbic acid': ['OCC(O)C1OC(=O)C(O)=C1O', 'ascorbic acid'],
    'baking soda': [SALT('Na+', 'OC(=O)[O-]'), 'sodium hydrogencarbonate'], bicarb: [SALT('Na+', 'OC(=O)[O-]'), 'sodium hydrogencarbonate'], 'bicarbonate of soda': [SALT('Na+', 'OC(=O)[O-]'), 'sodium hydrogencarbonate'], 'sodium bicarbonate': [SALT('Na+', 'OC(=O)[O-]'), 'sodium hydrogencarbonate'], 'sodium hydrogencarbonate': [SALT('Na+', 'OC(=O)[O-]'), 'sodium hydrogencarbonate'],
    'washing soda': ['[Na+].[Na+].[O-]C(=O)[O-]', 'sodium carbonate'], 'sodium carbonate': ['[Na+].[Na+].[O-]C(=O)[O-]', 'sodium carbonate'], chalk: [SALT('Ca+2', '[O-]C(=O)[O-]'), 'calcium carbonate'], limestone: [SALT('Ca+2', '[O-]C(=O)[O-]'), 'calcium carbonate'], limescale: [SALT('Ca+2', '[O-]C(=O)[O-]'), 'calcium carbonate'], 'calcium carbonate': [SALT('Ca+2', '[O-]C(=O)[O-]'), 'calcium carbonate'],
    salt: ['[Na+].[Cl-]', 'sodium chloride', 'Salt here is table salt, sodium chloride.'], 'table salt': ['[Na+].[Cl-]', 'sodium chloride'], 'sodium chloride': ['[Na+].[Cl-]', 'sodium chloride'], sugar: ['OCC1OC(OC2(CO)OC(CO)C(O)C2O)C(O)C(O)C1O', 'sucrose', 'Sugar here is table sugar, sucrose.'], 'table sugar': ['OCC1OC(OC2(CO)OC(CO)C(O)C2O)C(O)C(O)C1O', 'sucrose'], sucrose: ['OCC1OC(OC2(CO)OC(CO)C(O)C2O)C(O)C(O)C1O', 'sucrose'],
    bleach: [SALT('Na+', '[O-]Cl'), 'sodium hypochlorite', 'Bleach is sodium hypochlorite in water.'], 'sodium hypochlorite': [SALT('Na+', '[O-]Cl'), 'sodium hypochlorite'], 'hydrogen peroxide': ['OO', 'hydrogen peroxide'], peroxide: ['OO', 'hydrogen peroxide', 'Peroxide here is hydrogen peroxide.'],
    lye: ['[Na+].[OH-]', 'sodium hydroxide'], 'caustic soda': ['[Na+].[OH-]', 'sodium hydroxide'], 'sodium hydroxide': ['[Na+].[OH-]', 'sodium hydroxide'], 'potassium hydroxide': ['[K+].[OH-]', 'potassium hydroxide'], 'slaked lime': ['[Ca+2].[OH-].[OH-]', 'calcium hydroxide'], 'calcium hydroxide': ['[Ca+2].[OH-].[OH-]', 'calcium hydroxide'], 'milk of magnesia': ['[Mg+2].[OH-].[OH-]', 'magnesium hydroxide'], 'magnesium hydroxide': ['[Mg+2].[OH-].[OH-]', 'magnesium hydroxide'],
    'hydrochloric acid': ['Cl', 'hydrogen chloride', 'Hydrochloric acid is hydrogen chloride in water.'], 'stomach acid': ['Cl', 'hydrogen chloride', 'Stomach acid is hydrochloric acid.'], 'hydrogen chloride': ['Cl', 'hydrogen chloride'], 'sulfuric acid': ['OS(=O)(=O)O', 'sulfuric acid'], 'sulphuric acid': ['OS(=O)(=O)O', 'sulfuric acid'], 'battery acid': ['OS(=O)(=O)O', 'sulfuric acid', 'Battery acid is sulfuric acid in water.'], 'nitric acid': ['O[N+](=O)[O-]', 'nitric acid'], 'phosphoric acid': ['OP(=O)(O)O', 'phosphoric acid'],
    'nail polish remover': ['CC(C)=O', 'acetone', 'Nail polish remover is mostly acetone, or ethyl acetate.'], antifreeze: ['OCCO', 'ethylene glycol', 'Antifreeze is mostly ethylene glycol.'], 'natural gas': ['C', 'methane', 'Natural gas is mostly methane.'], 'dry ice': ['O=C=O', 'carbon dioxide'], 'laughing gas': ['[N-]=[N+]=O', 'nitrous oxide'], 'nitrous oxide': ['[N-]=[N+]=O', 'nitrous oxide'], mothballs: ['c1ccc2ccccc2c1', 'naphthalene', 'Mothballs are naphthalene, or 1,4-dichlorobenzene.'], tylenol: ['CC(=O)Nc1ccc(O)cc1', 'paracetamol'],
    oxygen: ['O=O', 'oxygen'], hydrogen: ['[H][H]', 'hydrogen'], nitrogen: ['N#N', 'nitrogen'], chlorine: ['ClCl', 'chlorine'], 'carbon monoxide': ['[C-]#[O+]', 'carbon monoxide'], lactose: ['OCC1OC(OC2C(CO)OC(O)C(O)C2O)C(O)C(O)C1O', 'lactose'], fructose: ['OCC1(O)OCC(O)C(O)C1O', 'fructose'],
};
export const HOUSEHOLD = Object.keys(NAMES);
const bare = (t) => t.trim().toLowerCase().replace(/^(?:an?|the|some|pure) /, '').replace(/ (?:molecules?|solution)$/, '').replace(/\s+/g, ' ');
/** { name, molecule, says } of a substance by a household name, or null. */
export function everyday(text) {
    const n = NAMES[bare(text)];
    return n ? { name: n[1], molecule: molecule(n[0]), says: n[2] || (bare(text) === n[1] ? '' : `${bare(text)[0].toUpperCase()}${bare(text).slice(1)} is ${n[1]}.`) } : null;
}
/** The substance that a name, a SMILES or a formula with one meaning stands for: { name, molecule, says }, or null. */
export function substance(text) {
    const t = text.trim().replace(/^(?:an?|the|some) /i, '').replace(/^(?:molecule|structure) of /i, '').replace(/ molecule$/i, ''), own = everyday(t);
    if (own) return own;
    if (!t || /^(?:it|this|that|them|mine|on|no|so|in)$/i.test(t)) return null;
    for (const read of [() => moleculeOf(t), () => (/[A-Z]/.test(t) && !/\s/.test(t) ? molecule(t) : null)]) try { const m = read(); if (m) return { name: t, molecule: m, says: '' }; } catch (e) { if (!(e instanceof ChemError)) throw e; }
    try { const all = withFormula(formula(t)); if (all.length === 1) return { ...all[0], says: '' }; } catch (e) { if (!(e instanceof ChemError)) throw e; }
    return null;
}
/** The substances known here by name that have a formula: lib/chem's, and these. */
export function withFormula(f) {
    const out = commonWith(f);
    for (const [draw, name] of Object.values(NAMES)) { const m = molecule(draw); if (m.formula.same(f) && !out.some((o) => sameMolecule(o.molecule, m, { hands: false }))) out.push({ name, molecule: m }); }
    return out;
}

// ---- What is known of them ----

/** Name | g that a litre of water takes at 20 to 25 degrees, or any | melts | boils (degrees C, at usual pressure); rounded, from the usual tables. */
const FACTS = `water|any|0|100
ethanol|any|-114|78
methanol|any|-98|65
isopropanol|any|-89|82
acetone|any|-95|56
acetic acid|any|17|118
ethylene glycol|any|-13|197
glycerol|any|18|290
nicotine|any|-79|247
ethyl acetate|83|-84|77
ether|60|-116|35
benzene|1.8|5.5|80
toluene|0.5|-95|111
hexane|0.01|-95|69
methane|0.02|-182|-161
propane|0.06|-188|-42
butane|0.06|-138|-1
chloroform|8|-64|61
dichloromethane|17|-97|40
phenol|83|41|182
aniline|36|-6|184
benzoic acid|3.4|122|249
salicylic acid|2.2|159|
aspirin|3|135|
caffeine|20|235|
paracetamol|14|169|
ibuprofen|0.02|76|
citric acid|590|153|
ascorbic acid|330|190|
glucose|900|146|
sucrose|2000|186|
urea|1080|133|
ammonia|500|-78|-33
vanillin|10|81|285
naphthalene|0.03|80|218
menthol|0.4|42|212
camphor|1.6|176|209
sodium chloride|360|801|1465
sodium hydrogencarbonate|96||
sodium carbonate|215|851|
sodium hydroxide|1000|323|1388
calcium carbonate|0.01||
oxygen|0.04|-218|-183
nitrogen|0.02|-210|-196
hydrogen|0.002|-259|-253`.split('\n').map((l) => { const [name, water, melts, boils] = l.split('|'); return { name, water: water === 'any' ? Infinity : Number(water), melts: melts === '' ? null : Number(melts), boils: boils === '' ? null : Number(boils) }; });
/** What the table has on a molecule, or null. */
export function factsOf(m) {
    for (const f of FACTS) { f.molecule = f.molecule || substance(f.name).molecule; if (f.molecule.formula.same(m.formula) && sameMolecule(f.molecule, m, { hands: false })) return f; }
    return null;
}
const at = (c) => `${c < 0 ? '\u2212' : ''}${Math.abs(c)} °C`;
/** Whether water dissolves it: from the table, else by a rule of thumb that says it is one. */
export function dissolves(m, about) {
    const f = factsOf(m);
    if (f) return f.water === Infinity ? 'Yes: it mixes with water in any proportion.' : `${f.water >= 30 ? 'Yes' : f.water >= 1 ? 'A little' : 'Hardly'}: a litre of water takes about ${f.water} g at room temperature.`;
    const count = (el) => m.atoms.filter((a) => a.el === el).length, carbons = count('C'), polar = count('O') + count('N');
    if (m.atoms.some((a) => a.charge) && String(m.source).includes('.')) return 'It is a salt; most such salts dissolve, but it is not in the table here.';
    if (!carbons || !about) return 'That is not in the table here.';
    const per = polar ? carbons / polar : Infinity;
    return `${per <= 3 ? 'Probably well' : per <= 6 ? 'Probably a little' : 'Probably hardly'}. That is a rule of thumb, not a value: ${polar ? `it has ${carbons} carbon${carbons > 1 ? 's' : ''} to ${polar} oxygen or nitrogen, and few carbons to each dissolve well` : 'it has no oxygen or nitrogen for water to hold on to'}.`;
}
export function melting(m) { const f = factsOf(m); return !f || f.melts === null ? null : `It melts at about ${at(f.melts)}.`; }
export function boiling(m) {
    if (m.formula.same(formula('CO2'))) return `It does not boil at usual pressure: at about ${at(-78)} the solid turns into gas.`;
    const f = factsOf(m); return !f || f.boils === null ? null : `It boils at about ${at(f.boils)}.`;
}

// ---- Amounts from the kitchen ----

/** g/mL of what is poured from a spoon. */
const POURED = { 'sodium hydrogencarbonate': 0.95, 'sodium chloride': 1.2, sucrose: 0.85, 'citric acid': 0.95, 'sodium carbonate': 0.9 };
/** Spoons and cups as mL. */
export const poured = (text) => metric(numbered(text).replace(/\b(?:an?|one) (?=(?:cup|tablespoon|teaspoon|tbsp|tsp|pint|litre|liter)\b)/gi, '1 ').replace(/(\d) ?(?:litres?|liters?)\b/gi, '$1 L').replace(/(\d) ?(?:grams?|gr)\b/gi, '$1 g').replace(/(\d) ?(?:kilos?|kilograms?)\b/gi, '$1 kg').replace(/(\d) ?(?:millilit(?:er|re)s?)\b/gi, '$1 mL'), { of: ['volume', 'mass'] });
/** { given, says }: amounts by household names, as amounts of what is in them. */
export function given(amounts) {
    const out = {}, says = [];
    for (const [key, amount] of Object.entries(amounts)) {
        const own = everyday(key), mL = /^([\d.]+)\s*(mL|L)$/.exec(amount), k = own ? own.molecule.formula.toText() : key;
        if (!own || !mL) { out[k] = amount; continue; }
        const v = Number(mL[1]) * (mL[2] === 'L' ? 1000 : 1);
        if (bare(key) === 'vinegar') { out[k] = `${v} mL of 0.87 mol/L`; says.push('Vinegar was taken with 5 % acid.'); } else if (POURED[own.name]) { const g = Number((v * POURED[own.name]).toPrecision(3)); out[k] = `${g} g`; says.push(`${Number(v.toPrecision(3))} mL of ${bare(key)} was taken as ${g} g.`); } else out[k] = amount;
    }
    return { given: out, says: says.join(' ') };
}

// ---- What they do with each other ----

const F = (text) => formula(text), is = (s, text) => s.molecule.formula.same(F(text));
/** Acids: how many protons they give, what is left of them, its name. */
const ACIDS = [['C2H4O2', 1, 'CH3COO', 'acetate'], ['C6H8O7', 3, 'C6H5O7', 'citrate'], ['HCl', 1, 'Cl', 'chloride'], ['H2SO4', 2, 'SO4', 'sulfate'], ['C3H6O3', 1, 'C3H5O3', 'lactate']];
/** Bases: their metal, its charge, and whether they fizz. */
const BASES = [['NaHCO3', 'Na', 1, 'sodium', true], ['Na2CO3', 'Na', 1, 'sodium', true], ['CaCO3', 'Ca', 2, 'calcium', true], ['NaOH', 'Na', 1, 'sodium', false], ['KOH', 'K', 1, 'potassium', false], ['CaO2H2', 'Ca', 2, 'calcium', false], ['MgO2H2', 'Mg', 2, 'magnesium', false]];
const both = (a, b, x, y) => (is(a, x) && is(b, y)) || (is(a, y) && is(b, x));
const gcd = (a, b) => (b ? gcd(b, a % b) : a), up = (t) => t[0].toUpperCase() + t.slice(1);

/** What two substances give: { text (the equation), says }, or a { never } or { nothing } that says why there is none; null where it is not known here. */
export function between(a, b) {
    const acid = [a, b].map((s) => ACIDS.find(([f]) => is(s, f))), base = [a, b].map((s) => BASES.find(([f]) => is(s, f))), bleach = [a, b].some((s) => is(s, 'NaClO'));
    if (bleach) return acid.some(Boolean) || [a, b].some((s) => is(s, 'NH3') || is(s, 'C2H6O') || is(s, 'C3H8O') || is(s, 'C3H6O') || is(s, 'H2O2') || is(s, 'HNO3') || is(s, 'H3PO4')) ? { never: 'Never mix those: bleach gives off poisonous gas or worse with acids, ammonia, alcohol and other cleaners. It is not worked out here' } : null;
    if (both(a, b, 'H2O2', 'C2H4O2')) return { never: 'Never mix those: a strongly corrosive acid comes of it. It is not worked out here' };
    const i = acid.findIndex(Boolean);
    if (i >= 0 && base[1 - i]) {
        const [f, n, rest, name] = acid[i], [g, metal, z, word, fizz] = base[1 - i], d = gcd(n, z), count = (k) => (k > 1 ? k : ''), hold = z / d > 1 && rest.length > 2 ? `(${rest})${z / d}` : `${rest}${count(z / d)}`;
        const first = [a, b][i].name;
        return { text: `${f === 'C2H4O2' ? 'CH3COOH' : f} + ${g === 'CaO2H2' ? 'Ca(OH)2' : g === 'MgO2H2' ? 'Mg(OH)2' : g} -> ${metal}${count(n / d)}${hold} + H2O${fizz ? ' + CO2' : ''}`, says: fizz ? `It fizzes: carbon dioxide comes off, and ${word} ${name} and water stay.` : `The acid and the base cancel out: ${word} ${name} and water. It gets hot.`, first };
    }
    if (both(a, b, 'C2H4O2', 'C2H6O')) return { text: 'ethanol + acetic acid -> ethyl acetate + water', says: 'Slowly, and only in part, they give ethyl acetate and water.' };
    if (both(a, b, 'H2', 'O2')) return { text: 'H2 + O2 -> H2O', says: 'They burn to water.' };
    if (both(a, b, 'CO2', 'H2O')) return { text: 'CO2 + H2O -> H2CO3', says: 'A little of it becomes carbonic acid; that is what is sour in soda water.' };
    if ([a, b].some((s) => is(s, 'H2O'))) { const other = is(a, 'H2O') ? b : a, f = factsOf(other.molecule); if (f) return { nothing: f.water >= 1 ? `${up(other.name)} dissolves in water and does not react with it.` : `${up(other.name)} and water leave each other alone.` }; }
    if (acid[0] && acid[1]) return { nothing: 'Two acids: they mix and do not react with each other.' };
    if (base[0] && base[1]) return { nothing: 'Two bases: nothing comes of them here.' };
    return null;
}
/** How a substance burns, as { text, says }; null for what is not made of C, H and O alone. */
export function burning(s) {
    const f = s.molecule.formula, els = Object.keys(f.composition);
    if (els.some((e) => !['C', 'H', 'O'].includes(e)) || !els.some((e) => e !== 'O') || is(s, 'CO2') || is(s, 'H2O') || s.molecule.atoms.some((a) => a.charge && !is(s, 'CO'))) return null;
    const carbon = els.includes('C'), water = els.includes('H');
    return { text: `${f.toText()} + O2 -> ${[carbon && 'CO2', water && 'H2O'].filter(Boolean).join(' + ')}`, says: `With enough air ${s.name} burns to ${[carbon && 'carbon dioxide', water && 'water'].filter(Boolean).join(' and ')}.` };
}
/** Reactions that have a name. */
export const NAMED = {
    photosynthesis: { text: 'CO2 + H2O -> C6H12O6 + O2', says: 'Plants make sugar and oxygen of carbon dioxide and water, with light.' }, respiration: { text: 'C6H12O6 + O2 -> CO2 + H2O', says: 'Sugar and oxygen become carbon dioxide and water.' }, rusting: { text: 'Fe + O2 -> Fe2O3', says: 'Iron and oxygen become rust; water has to be there, and stays in it.' },
    rust: { text: 'Fe + O2 -> Fe2O3', says: 'Iron and oxygen become rust; water has to be there, and stays in it.' }, fermentation: { text: 'C6H12O6 -> C2H6O + CO2', says: 'Yeast makes ethanol and carbon dioxide of sugar.' },
};
