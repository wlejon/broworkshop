// lib/chem/amounts.js: how much of each: amounts by the equation, what runs out first, yields, and formulas from analyses.
//
// Everything is counted in exact fractions of a mole; an amount is given as '10 g', '0.5 mol', '25 mL of 0.1 mol/L', or,
// for a gas, '2.4 L' with the temperature and pressure in the options.

import { CONSTANTS, quantity } from '/lib/algebra/index.js';
import { Q, gcd } from '/lib/algebra/num.js';
import { ELEMENTS, weightOf } from './elements.js';
import { Reaction, balance } from './equation.js';
import { ChemError, formula, fromCounts } from './formula.js';

const Q0 = Q.of(0n);
const exact = (q, unit) => { const e = q.to(unit).number; if (e.k !== 'num') throw new ChemError(`${q} is no plain number`); return e.v; };
const is = (q, unit) => { try { q.to(unit); return true; } catch { return false; } };
/** A quantity from text; M stands for mol/L after a number. */
const read = (text) => { try { return quantity(String(text).trim().replace(/([\d.])\s*([mun\u00b5]?)M$/, '$1 $2mol/L')); } catch (error) { throw new ChemError(`"${text}" is no amount: ${error.message}`); } };
const kelvin = (text) => { const m = /^\s*(-?[\d.]+)\s*(?:deg|\u00b0)C\s*$/.exec(String(text)); return m ? quantity(`${Q.from(m[1]).add(Q.from('273.15'))} K`) : read(text); };
/** A concentration in mol/L, a fraction: '0.1 mol/L', '20 mM', '5 g/L' of a formula, or a number of mol/L. */
export function concentration(f, amount) {
    if (typeof amount === 'number') return Q.from(amount);
    if (/^\s*[\d.eE+-]+\s*$/.test(amount)) return Q.from(amount);
    const q = read(amount);
    if (is(q, 'mol/L')) return exact(q, 'mol/L');
    if (is(q, 'g/L')) return exact(q, 'g/L').div(formula(f).weight);
    throw new ChemError(`${amount} is no concentration`);
}
/** A volume in litres, a fraction; a number is litres. */
export const litres = (v) => { if (typeof v === 'number') return Q.from(v); const q = read(v); if (!is(q, 'L')) throw new ChemError(`${v} is no volume`); return exact(q, 'L'); };
/** A number as it is read, to so many digits. */
export const digits = (q, n = 4) => { const x = typeof q === 'number' ? q : q.toNumber(); if (!x) return '0'; const s = Number(x.toPrecision(n)); return Math.abs(s) >= 1e-3 && Math.abs(s) < 1e6 ? String(s) : s.toExponential().replace('e+', 'e'); };
export const texNumber = (q, n = 4) => digits(q, n).replace(/e(-?\d+)$/, ' \\cdot 10^{$1}');
export const texUnit = (u) => `\\,\\mathrm{${u}}`;

/** { n: moles (Q), tex: how it was worked out }. `T` and `p` (for gases) as '298.15 K' and '1 bar'. */
export function molesOf(f, amount, { T = null, p = null } = {}) {
    f = formula(f);
    const parts = String(amount).split(/\s+(?:of|at|x)\s+/), q = read(parts[0]), M = f.weight, name = f.toTex();
    if (exactSign(q) < 0) throw new ChemError(`${amount} of ${f} is below 0`);
    if (parts.length === 2) {
        const c = read(parts[1]);
        if (!is(q, 'L') || !is(c, 'mol/L')) throw new ChemError('a solution is given as a volume and a concentration: 25 mL of 0.1 mol/L');
        const V = exact(q, 'L'), k = exact(c, 'mol/L');
        return { n: V.mul(k), tex: `n(${name}) = c\\,V = ${texNumber(k)}${texUnit('mol/L')} \\cdot ${texNumber(V)}${texUnit('L')} = ${texNumber(V.mul(k))}${texUnit('mol')}` };
    }
    if (is(q, 'mol')) return { n: exact(q, 'mol'), tex: `n(${name}) = ${texNumber(exact(q, 'mol'))}${texUnit('mol')}` };
    if (is(q, 'g')) {
        const m = exact(q, 'g'), n = m.div(M);
        return { n, tex: `n(${name}) = \\frac{m}{M} = \\frac{${texNumber(m)}${texUnit('g')}}{${texNumber(M, 6)}${texUnit('g/mol')}} = ${texNumber(n)}${texUnit('mol')}` };
    }
    if (is(q, 'L')) {
        if (T === null || p === null) throw new ChemError(`a volume of ${f} needs a concentration (25 mL of 0.1 mol/L), or for a gas its temperature and pressure`);
        const n = q.mul(read(p)).div(CONSTANTS.R.mul(kelvin(T))), k = exact(n, 'mol');
        return { n: k, tex: `n(${name}) = \\frac{p\\,V}{R\\,T} = ${texNumber(k)}${texUnit('mol')}` };
    }
    throw new ChemError(`${amount} is neither a mass, an amount nor a volume`);
}
const exactSign = (q) => { const e = q.number; return e.k === 'num' ? e.v.sign() : 0; };

/**
 * What comes of given amounts: react('Al + Fe2O3 -> Al2O3 + Fe', { Al: '10 g', Fe2O3: '30 g' }). What is not named is there in
 * plenty. One amount of a product alone asks how much has to be used; given beside reactants it is what was got, and gives the yield.
 *
 *     { reaction, limiting: [Formula], extent, rows: [{ formula, side, n, grams, before, left }], yield, check, steps() }
 *
 * `n` is what is used up or made, in moles (exact fractions; `grams` too); `left` what stays of a reactant whose amount was given.
 */
export function react(equation, given, options = {}) {
    const reaction = equation instanceof Reaction ? equation : balance(equation, options).value;
    if (!reaction) throw new ChemError('several reactions run side by side in this equation: their proportion is open');
    const entries = Object.entries(given).map(([k, amount]) => {
        const f = formula(k), t = reaction.terms.find((x) => x.formula.same(f));
        if (!t) throw new ChemError(`${f} is not in the equation`);
        return { formula: t.formula, side: t.side, nu: Q.of(t.n), ...molesOf(f, amount, options) };
    });
    if (!entries.length) throw new ChemError('an amount of something is needed');
    const inn = entries.filter((e) => e.side < 0), made = entries.filter((e) => e.side > 0), from = inn.length ? inn : made;
    if (!inn.length && made.length > 1) throw new ChemError('the amount of one product says all: name one, or reactants');
    const runs = from.map((e) => e.n.div(e.nu)), extent = runs.reduce((a, b) => (b.cmp(a) < 0 ? b : a)), limiting = from.filter((_, i) => runs[i].eq(extent)).map((e) => e.formula);
    const rows = reaction.terms.map((t) => {
        const n = extent.mul(Q.of(t.n)), e = inn.find((x) => x.formula === t.formula), left = t.side < 0 && e ? e.n.sub(n) : null;
        return { formula: t.formula, side: t.side, n, grams: n.mul(t.formula.weight), before: e ? e.n : null, left, leftGrams: left && left.mul(t.formula.weight) };
    });
    const got = inn.length ? made.map((e) => ({ formula: e.formula, part: extent.isZero() ? Q0 : e.n.div(extent.mul(e.nu)) })) : [], balanceOf = rows.reduce((s, r) => s.add(r.side < 0 ? r.grams.neg() : r.grams), Q0);
    const steps = () => {
        const out = [{ tex: reaction.toTex(), why: 'The equation, balanced', check: reaction.check }];
        for (const e of entries) out.push({ tex: e.tex, why: `The amount of ${e.formula}`, check: null });
        for (const [i, e] of from.entries()) if (inn.length > 1 || e.nu.n !== 1n) out.push({ tex: `\\frac{n(${e.formula.toTex()})}{${e.nu}} = ${texNumber(runs[i])}${texUnit('mol')}`, why: `How often the reaction can run on ${e.formula}`, check: null });
        if (inn.length > 1) out.push({ tex: `\\xi = ${texNumber(extent)}${texUnit('mol')}`, why: limiting.length === inn.length ? 'All of it is used up together' : `The least of them: ${limiting.join(' and ')} runs out first`, check: null });
        for (const r of rows) if (!entries.some((e) => e.formula === r.formula) || (r.side > 0 && inn.length)) out.push({ tex: `m(${r.formula.toTex()}) = ${texNumber(r.n)}${texUnit('mol')} \\cdot ${texNumber(r.formula.weight, 6)}${texUnit('g/mol')} = ${texNumber(r.grams)}${texUnit('g')}`, why: r.side < 0 ? `${r.formula} that is needed` : `${r.formula} that can be made`, check: null });
        for (const r of rows) if (r.left && !r.left.isZero()) out.push({ tex: `${texNumber(r.before)} - ${texNumber(r.n)} = ${texNumber(r.left)}${texUnit('mol')} = ${texNumber(r.leftGrams)}${texUnit('g')}`, why: `${r.formula} that is left over`, check: null });
        for (const y of got) out.push({ tex: `${texNumber(y.part.mul(Q.of(100n)))}\\,\\%`, why: `The yield of ${y.formula}: what was got of what could be`, check: null });
        return out;
    };
    return { reaction, limiting, extent, rows, yield: got, steps, check: balanceOf.isZero() ? { status: 'proved', how: 'what is used up and what is made have the same mass, exactly' } : { status: 'refuted', how: `the masses differ by ${digits(balanceOf)} g` } };
}

/**
 * The simplest formula of an analysis, { C: 40.0, H: 6.7, O: 53.3 } in per cent or grams, and the molecule's where its molar mass is
 * given. { value, molecular, off, check, steps() }: `off` is by how much the parts miss, at most, per cent of the whole.
 */
export function empirical(parts, molarMass = null) {
    const names = Object.keys(parts), given = names.map((k) => Q.from(parts[k])), sum = given.reduce((a, b) => a.add(b), Q0);
    for (const k of names) if (!ELEMENTS.has(k)) throw new ChemError(`there is no element ${k}`);
    if (!names.length || given.some((q) => q.sign() <= 0)) throw new ChemError('each element needs a part above 0');
    const moles = given.map((q, i) => q.div(weightOf(names[i]).weight).toNumber()), least = Math.min(...moles), ratio = moles.map((m) => m / least), whole = sum.toNumber();
    let best = null;
    for (let k = 1; k <= 12 && !(best && best.off < 0.15); k++) {
        const n = ratio.map((r) => Math.max(1, Math.round(r * k))), f = fromCounts(Object.fromEntries(names.map((e, i) => [e, n[i]]))), c = f.composition, off = Math.max(...names.map((e, i) => Math.abs(100 * c[e] - 100 * given[i].toNumber() / whole)));
        if (!best || off < 0.6 * best.off) best = { f, n, k, off };
    }
    const g = best.n.reduce((a, b) => Number(gcd(BigInt(a), BigInt(b)))), value = fromCounts(Object.fromEntries(names.map((e, i) => [e, best.n[i] / g])));
    let molecular = null, times = 0;
    if (molarMass !== null) {
        const M = typeof molarMass === 'number' ? molarMass : exact(read(molarMass), 'g/mol').toNumber();
        times = Math.round(M / value.weight.toNumber());
        if (times < 1 || Math.abs(M / value.weight.toNumber() - times) > 0.1 * times) throw new ChemError(`${molarMass} is no multiple of ${digits(value.weight)} g/mol, the mass of ${value}`);
        molecular = fromCounts(Object.fromEntries(names.map((e, i) => [e, times * best.n[i] / g])));
    }
    const steps = () => [
        ...names.map((e, i) => ({ tex: `n(\\mathrm{${e}}) = \\frac{${texNumber(given[i])}}{${texNumber(weightOf(e).weight, 6)}} = ${texNumber(moles[i])}`, why: `Moles of ${e} in ${digits(sum)} parts`, check: null })),
        { tex: names.map((e, i) => `\\mathrm{${e}} : ${texNumber(ratio[i], 3)}`).join(', \\; '), why: 'Each by the least of them', check: null },
        { tex: value.toTex(), why: best.k > 1 ? `Times ${best.k / g} these are close to whole numbers` : 'These are close to whole numbers', check: null },
        ...(molecular ? [{ tex: `${times} \\cdot ${texNumber(value.weight, 6)}${texUnit('g/mol')} \\Rightarrow ${molecular.toTex()}`, why: 'As many of it as the molar mass asks for', check: null }] : []),
    ];
    return { value, molecular, off: best.off, steps, check: best.off < 0.5 ? { status: 'sampled', how: `its parts are within ${digits(best.off, 2)} per cent of those given` } : { status: 'unchecked', how: `no formula with small numbers comes nearer than ${digits(best.off, 2)} per cent` } };
}
