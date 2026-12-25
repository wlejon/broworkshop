// lib/chem/acids.js: pH, by the whole equilibrium.
//
// What is dissolved falls into ions that do nothing further (Na+, Cl-) and systems of forms that differ by a proton. For a
// given [H+] all concentrations follow, and the sum of the charges only rises with [H+]: one [H+] makes it 0. That one is
// found by halving, and settled with exact fractions: the sum is below 0 a millionth under it and above 0 a millionth over it.
//
// Constants are for 25 degrees C and dilute solutions; concentrations stand for activities.

import { Q } from '/lib/algebra/num.js';
import { ChemError, Formula, formula, fromCounts } from './formula.js';
import { concentration, digits, litres, texNumber, texUnit } from './amounts.js';

const Q0 = Q.of(0n);
const TABLE = `acetic acid | CH3COOH CH3COO^- | 4.756
formic acid | HCOOH HCOO^- | 3.75
propanoic acid | C2H5COOH C2H5COO^- | 4.87
lactic acid | C3H6O3 C3H5O3^- | 3.86
benzoic acid | C6H5COOH C6H5COO^- | 4.204
chloroacetic acid | ClCH2COOH ClCH2COO^- | 2.87
trichloroacetic acid | CCl3COOH CCl3COO^- | 0.66
acetylsalicylic acid | C9H8O4 C9H7O4^- | 3.49
phenol | C6H5OH C6H5O^- | 9.99
hydrofluoric acid | HF F^- | 3.20
hydrocyanic acid | HCN CN^- | 9.21
hypochlorous acid | HClO ClO^- | 7.40
hypobromous acid | HBrO BrO^- | 8.55
nitrous acid | HNO2 NO2^- | 3.25
iodic acid | HIO3 IO3^- | 0.78
hydrogen peroxide | H2O2 HO2^- | 11.62
boric acid | H3BO3 B(OH)4^- | 9.27
carbonic acid | H2CO3 HCO3^- CO3^2- | 6.35 10.33
phosphoric acid | H3PO4 H2PO4^- HPO4^2- PO4^3- | 2.16 7.21 12.32
arsenic acid | H3AsO4 H2AsO4^- HAsO4^2- AsO4^3- | 2.26 6.76 11.29
sulfuric acid | H2SO4 HSO4^- SO4^2- | -3 1.99
sulfurous acid | H2SO3 HSO3^- SO3^2- | 1.85 7.2
hydrogen sulfide | H2S HS^- S^2- | 7.05 19
oxalic acid | H2C2O4 HC2O4^- C2O4^2- | 1.25 3.81
malonic acid | C3H4O4 C3H3O4^- C3H2O4^2- | 2.85 5.70
succinic acid | C4H6O4 C4H5O4^- C4H4O4^2- | 4.21 5.64
tartaric acid | C4H6O6 C4H5O6^- C4H4O6^2- | 2.98 4.34
phthalic acid | C8H6O4 C8H5O4^- C8H4O4^2- | 2.94 5.43
citric acid | C6H8O7 C6H7O7^- C6H6O7^2- C6H5O7^3- | 3.13 4.76 6.40
ascorbic acid | C6H8O6 C6H7O6^- C6H6O6^2- | 4.04 11.7
ammonia | NH4^+ NH3 | 9.25
methylamine | CH3NH3^+ CH3NH2 | 10.66
dimethylamine | (CH3)2NH2^+ (CH3)2NH | 10.73
trimethylamine | (CH3)3NH^+ (CH3)3N | 9.80
triethylamine | (C2H5)3NH^+ (C2H5)3N | 10.75
aniline | C6H5NH3^+ C6H5NH2 | 4.87
pyridine | C5H5NH^+ C5H5N | 5.23
imidazole | C3H5N2^+ C3H4N2 | 6.95
hydroxylamine | NH3OH^+ NH2OH | 5.94
hydrazine | N2H5^+ N2H4 | 8.1
tris | C4H12NO3^+ C4H11NO3 | 8.07
glycine | C2H6NO2^+ C2H5NO2 C2H4NO2^- | 2.35 9.78`;

/** Ka as a fraction, to five digits: what the exact arithmetic takes. */
const kOf = (pKa) => Q.from((10 ** -pKa).toExponential(4));
const system = (name, forms, pKa) => ({ name, forms: forms.map(formula), pKa, K: pKa.map(kOf), k: pKa.map((p) => kOf(p).toNumber()) });
/** The acids known here: { name, forms (each a proton poorer than the one before), pKa, K }. */
export const ACIDS = TABLE.split('\n').map((l) => { const [name, forms, pKa] = l.split(' | '); return system(name, forms.split(' '), pKa.split(' ').map(Number)); });

const HPLUS = formula('H^+'), OH = formula('OH^-'), H3O = formula('H3O^+'), WATER = formula('H2O');
const STILL = 'Li^+ Na^+ K^+ Rb^+ Cs^+ Mg^2+ Ca^2+ Sr^2+ Ba^2+ Cl^- Br^- I^- NO3^- ClO4^- ClO3^-'.split(' ').map(formula);
/** Atoms and charge of so many of each, as one formula. */
const sum = (...list) => { const c = {}; let z = 0; for (const [f, n] of list) { z += n * f.charge; for (const [k, v] of f.counts) c[k] = (c[k] || 0) + n * v.toNumber(); } return fromCounts(c, z); };

/** An acid (or the acid of a base) that is not in the table: its pKa, one for each proton it can give. */
function ownAcid(text, pKa) {
    const known = ACIDS.find((s) => s.name === text), list = [pKa].flat();
    if (known) return system(known.name, known.forms.slice(0, list.length + 1), list.slice(0, known.forms.length - 1));
    const f = formula(text), forms = [f];
    if (list.some((p, i) => !Number.isFinite(p) || (i && p <= list[i - 1]))) throw new ChemError(`the pKa of ${f} are to be numbers that rise`);
    for (let i = 1; i <= list.length; i++) {
        const c = Object.fromEntries([...f.counts].map(([k, n]) => [k, n.toNumber()]));
        if (!(c.H >= i)) throw new ChemError(`${f} has no ${i} protons to give`);
        c.H -= i;
        forms.push(fromCounts(c, f.charge - i));
    }
    return system(String(f), forms, list);
}

// The systems to look in, for the pKa that are given: one list for each such set, with what was found in it.
const sets = new Map();
function systemsFor(acids) {
    const key = JSON.stringify(acids);
    if (!sets.has(key)) { if (sets.size > 40) sets.clear(); sets.set(key, Object.assign([...Object.entries(acids).map(([k, p]) => ownAcid(k, p)), ...ACIDS], { found: new Map() })); }
    return sets.get(key);
}
/** What a solute falls into: [{ n, ion } | { n, system, form }], `ion` one that does nothing further, or H+ or OH-. */
function dissolve(text, systems) {
    const key = String(text);
    if (!systems.found.has(key)) systems.found.set(key, fallApart(key, systems));
    return systems.found.get(key);
}
function fallApart(text, systems) {
    const named = systems.find((s) => s.name === String(text).toLowerCase());
    if (named) return { parts: [{ n: 1, system: named, form: named.forms.findIndex((f) => !f.charge) }], formula: named.forms.find((f) => !f.charge) };
    let f = formula(text);
    const whole = f, dry = f.parts.filter((p) => !new Formula([{ times: Q.of(1n), items: p.items }]).same(WATER));
    if (dry.length && dry.length < f.parts.length) f = new Formula(dry, f.charge);
    const answer = (...parts) => ({ parts, formula: whole });
    const as = (x, n) => { for (const s of systems) { const form = s.forms.findIndex((y) => y.same(x)); if (form >= 0) return { n, system: s, form }; } return null; };
    if (f.same(WATER)) return answer();
    const own = as(f, 1);
    if (own) return answer(own);
    if (f.same(H3O) || f.same(HPLUS)) return answer({ n: 1, ion: HPLUS });
    const still = [...STILL, OH].find((x) => x.same(f));
    if (still) return answer({ n: 1, ion: still });
    const ions = systems.flatMap((s) => s.forms), cations = [HPLUS, ...STILL, ...ions].filter((x) => x.charge > 0), anions = [OH, ...STILL, ...ions].filter((x) => x.charge < 0);
    if (!f.charge) for (const a of cations) for (const b of anions) {
        if (a === HPLUS && (b === OH || !STILL.includes(b))) continue;
        const g = a.charge === -b.charge ? a.charge : 1, na = -b.charge / g, nb = a.charge / g;
        // A formula may hold several of the smallest unit, as Hg2Cl2 does.
        if (sum([a, na], [b, nb]).same(f)) return answer(...[[a, na], [b, nb]].map(([x, n]) => (x === OH || STILL.includes(x) || x === HPLUS ? { n, ion: x } : as(x, n))));
    }
    throw new ChemError(`${whole} is not known here as an acid, a base or a salt of them; its pKa can be given: acids: { '${whole.toText()}': 4.2 }`);
}

/** The shares of the forms at [H+] = h, and their mean charge. */
function shares(s, h) {
    const t = s.forms.map((_, j) => s.k.slice(0, j).reduce((a, k) => a * k / h, 1)), all = t.reduce((a, b) => a + b);
    return { parts: t.map((x) => x / all), charge: t.reduce((a, x, j) => a + x * s.forms[j].charge, 0) / all };
}
function chargeExact(s, h) {
    let t = Q.of(1n), all = t, z = t.mul(Q.of(BigInt(s.forms[0].charge)));
    s.K.forEach((K, j) => { t = t.mul(K).div(h); all = all.add(t); z = z.add(t.mul(Q.of(BigInt(s.forms[j + 1].charge)))); });
    return z.div(all);
}

/**
 * The equilibrium of a solution: solution({ CH3COOH: '0.1 mol/L', NaCH3COO: '0.05 mol/L' }).
 *
 *     { pH, h, oh, species: [{ formula, c }], ionicStrength, solutes, check, steps() }
 *
 * `acids` gives the pKa of what the table does not have, by the acid's formula ({ C9H8O4: 3.49 }, { 'C5H5NH+': 5.2 }), and goes
 * before the table; `Kw` is 1e-14. An ion alone, 'NH4+', has with it a partner that does nothing.
 */
export function solution(solutes, { acids = {}, Kw = 1e-14 } = {}) {
    const systems = systemsFor(acids), kw = Q.from(Kw), kwN = kw.toNumber();
    const ions = new Map(), held = new Map(), said = [];
    let partner = Q0;
    for (const [text, amount] of Object.entries(solutes)) {
        const { parts, formula: f } = dissolve(text, systems), c = concentration(f, amount);
        if (c.sign() < 0) throw new ChemError(`the concentration of ${f} is below 0`);
        said.push({ formula: f, c, parts });
        partner = partner.sub(c.mul(Q.of(BigInt(f.charge))));
        for (const p of parts) { const n = c.mul(Q.of(BigInt(p.n))); if (p.ion) ions.set(p.ion, (ions.get(p.ion) || Q0).add(n)); else { const e = held.get(p.system) || { total: Q0 }; e.total = e.total.add(n); held.set(p.system, e); } }
    }
    // H+ and OH- that were put in are charge that the partners left behind.
    let fixed = partner;
    for (const [f, c] of ions) if (f !== HPLUS && f !== OH) fixed = fixed.add(c.mul(Q.of(BigInt(f.charge))));
    const fixedN = fixed.toNumber(), list = [...held].map(([s, e]) => ({ s, total: e.total, c: e.total.toNumber() }));
    const at = (h) => fixedN + h - kwN / h + list.reduce((a, e) => a + e.c * shares(e.s, h).charge, 0);
    let lo = -18, hi = 3;
    for (let i = 0; i < 200 && hi - lo > 1e-15; i++) { const m = (lo + hi) / 2; if (at(10 ** m) < 0) lo = m; else hi = m; }
    const h = 10 ** ((lo + hi) / 2), pH = -Math.log10(h);
    const exact = (x) => list.reduce((a, e) => a.add(e.total.mul(chargeExact(e.s, x))), fixed.add(x).sub(kw.div(x))).sign();
    const near = Q.from(h.toExponential(12)), bit = Q.of(1n, 1000000n), one = Q.of(1n);
    const settled = exact(near.mul(one.sub(bit))) < 0 && exact(near.mul(one.add(bit))) > 0;
    const species = [{ formula: HPLUS, c: h }, { formula: OH, c: kwN / h }, ...[...ions].filter(([f]) => f !== HPLUS && f !== OH).map(([f, c]) => ({ formula: f, c: c.toNumber() })), ...list.flatMap((e) => shares(e.s, h).parts.map((x, j) => ({ formula: e.s.forms[j], c: e.c * x })))];
    const result = { pH, h, oh: kwN / h, species, solutes: said, ionicStrength: 0.5 * (species.reduce((a, x) => a + x.c * x.formula.charge ** 2, 0) + Math.abs(partner.toNumber())), check: settled ? { status: 'proved', how: 'the sum of the charges only rises with [H+], and in exact fractions it is below 0 a millionth under this value and above 0 a millionth over it' } : { status: 'sampled', how: 'the charges add up to 0 as nearly as doubles tell' } };
    result.steps = () => stepsOf(result, list, ions, partner, kwN);
    return result;
}

function stepsOf(r, list, ions, partner, kw) {
    const out = [], br = (f) => `[${f.toTex()}]`, M = texUnit('mol/L');
    for (const x of r.solutes) if (x.parts.length > 1) out.push({ tex: `${x.formula.toTex()} \\rightarrow ${x.parts.map((p) => `${p.n > 1 ? `${p.n}\\,` : ''}${(p.ion || p.system.forms[p.form]).toTex()}`).join(' + ')}`, why: `${x.formula} falls apart wholly`, check: null });
    for (const { s, c } of list) {
        s.pKa.forEach((p, j) => out.push({ tex: `K_{${s.pKa.length > 1 ? `a${j + 1}` : 'a'}} = \\frac{${br(HPLUS)}\\,${br(s.forms[j + 1])}}{${br(s.forms[j])}} = ${texNumber(s.k[j])}`, why: `${s.name}: pKa ${p}`, check: null }));
        out.push({ tex: `${s.forms.map(br).join(' + ')} = ${texNumber(c)}${M}`, why: 'All its forms together', check: null });
    }
    out.push({ tex: `K_w = ${br(HPLUS)}\\,${br(OH)} = ${texNumber(kw)}`, why: 'Water', check: null });
    const some = r.species.filter((x) => x.formula.charge), side = (sign) => [...some.filter((x) => Math.sign(x.formula.charge) === sign).map((x) => `${Math.abs(x.formula.charge) > 1 ? `${Math.abs(x.formula.charge)}\\,` : ''}${br(x.formula)}`), ...(partner.sign() === sign ? [`${texNumber(partner.abs())}`] : [])].join(' + ');
    out.push({ tex: `${side(1)} = ${side(-1)}`, why: 'As much charge above as below 0. Every term follows from [H+], so this is one equation in one unknown', check: null });
    out.push({ tex: `${br(HPLUS)} = ${texNumber(r.h)}${M}, \\quad \\mathrm{pH} = ${r.pH.toFixed(2)}`, why: 'Solved as it stands, nothing left out', check: r.check });
    const most = r.species.filter((x) => x.formula !== HPLUS && x.formula !== OH && !ions.has(x.formula) && x.c > 0).sort((a, b) => b.c - a.c).slice(0, 4);
    if (most.length) out.push({ tex: most.map((x) => `${br(x.formula)} = ${texNumber(x.c, 3)}${M}`).join(', \\; '), why: 'What there is then', check: null });
    return out;
}

const mix = (a, va, b, vb) => { const V = va.add(vb), out = {}; for (const [list, v] of [[a, va], [b, vb]]) for (const [k, c] of Object.entries(list)) out[k] = (out[k] || Q0).add(concentration(k, c).mul(v).div(V)); return Object.fromEntries(Object.entries(out).map(([k, q]) => [k, `${q} mol/L`])); };

/**
 * A titration: titration({ CH3COOH: '0.1 mol/L' }, '25 mL', { NaOH: '0.1 mol/L' }).
 *
 *     { points: [{ V, pH }], equivalence: [{ V, pH, of }], at(V), acid }
 *
 * Volumes in litres. The equivalence points are where the titrant has met the strong acid (or base) in the sample, and each proton
 * after it in the order of the pKa, as far as water lets it be seen (pKa up to 12 with a base, down to 2 with an acid).
 */
export function titration(sample, volume, titrant, { upTo = null, count = 120, ...options } = {}) {
    const V0 = litres(volume), systems = systemsFor(options.acids || {}), names = Object.entries(titrant);
    if (names.length !== 1) throw new ChemError('one titrant at a time');
    const [name, amount] = names[0], t = dissolve(name, systems), strong = (list, ion) => list.filter((p) => p.ion === ion).reduce((a, p) => a + p.n, 0);
    const base = strong(t.parts, OH), acid = strong(t.parts, HPLUS), strength = concentration(t.formula, amount).toNumber() * (base || acid);
    if (!base && !acid) throw new ChemError(`${t.formula} is no strong acid or base, so it cannot stand as the titrant`);
    if (V0.sign() <= 0 || !(strength > 0)) throw new ChemError('a titration needs a volume and a titrant of some strength');
    // Moles that the titrant meets, in their order.
    const met = [];
    let first = 0;
    for (const [k, c] of Object.entries(sample)) {
        const { parts, formula: f } = dissolve(k, systems), n = concentration(f, c).mul(V0).toNumber();
        first += n * (strong(parts, base ? HPLUS : OH) - strong(parts, base ? OH : HPLUS));
        for (const p of parts) if (p.system) p.system.pKa.forEach((pKa, j) => { if (base ? j >= p.form && pKa <= 12 : j < p.form && pKa >= 2) met.push({ n: n * p.n, pKa, of: p.system.forms[base ? j : j + 1] }); });
    }
    met.sort((a, b) => (base ? a.pKa - b.pKa : b.pKa - a.pKa));
    // Water makes all strong acids alike, and all strong bases.
    for (const m of met) m.pKa = Math.min(14, Math.max(0, m.pKa));
    const list = [...(first > 0 ? [{ n: first, of: base ? HPLUS : OH, pKa: base ? 0 : 14 }] : []), ...met], equivalence = [], at = (V) => solution(mix(sample, V0, titrant, Q.from(V)), options);
    let n = 0;
    list.forEach((m, i) => {
        n += m.n;
        // Protons that go together (pKa closer than 3) have one point, after the last of them.
        const next = list[i + 1];
        if (next && Math.abs(next.pKa - m.pKa) < 3) return;
        const V = n / strength;
        equivalence.push({ V, pH: at(V).pH, of: m.of });
    });
    const last = equivalence.length ? equivalence[equivalence.length - 1].V : V0.toNumber(), end = upTo === null ? 1.6 * last : litres(upTo).toNumber();
    // Closer together near the equivalence points, where the curve is steep.
    const where = new Set(Array.from({ length: count + 1 }, (_, i) => end * i / count));
    for (const e of equivalence) for (const d of [0.1, 0.03, 0.01, 0.003, 0.001, 0.0003, 0]) for (const s of [-1, 1]) { const V = e.V * (1 + s * d); if (V <= end) where.add(V); }
    return { points: [...where].sort((a, b) => a - b).map((V) => ({ V, pH: at(V).pH })), equivalence, at, acid: !base };
}

/**
 * How to make a buffer: buffer('acetic acid', { pH: 5, total: '0.1 mol/L' }). The acid is a name or formula of its system.
 * { acid, base: { formula, c } of each, ratio, check, steps() }; the base goes in as a salt whose partner does nothing.
 */
export function buffer(name, { pH, total, acids = {}, Kw = 1e-14 }) {
    const systems = systemsFor(acids), p = dissolve(name, systems).parts.find((x) => x.system), h = 10 ** -pH;
    if (!p) throw new ChemError(`${name} is no weak acid or base`);
    if (!Number.isFinite(pH)) throw new ChemError('a buffer is made for a pH');
    const s = p.system, j = s.pKa.reduce((b, k, i) => (Math.abs(k - pH) < Math.abs(s.pKa[b] - pH) ? i : b), 0), a = s.forms[j], b = s.forms[j + 1], c = concentration(a, total).toNumber();
    const x = c * (a.charge - shares(s, h).charge) - h + Kw / h;
    if (!(x > 0 && x < c)) throw new ChemError(`${a} and ${b} cannot hold a pH of ${pH} at ${digits(c)} mol/L: the pKa is ${s.pKa[j]}`);
    const back = solution({ [a.toText()]: c - x, [b.toText()]: x }, { acids, Kw }), check = Math.abs(back.pH - pH) < 1e-4 ? { status: 'proved', how: `the equilibrium of this mixture was solved again: pH ${back.pH.toFixed(4)}` } : { status: 'refuted', how: `this mixture has a pH of ${back.pH.toFixed(3)}` };
    const M = texUnit('mol/L');
    return {
        acid: { formula: a, c: c - x }, base: { formula: b, c: x }, ratio: x / (c - x), solution: back, check,
        steps: () => [
            { tex: `${a.toTex()} \\rightleftharpoons ${b.toTex()} + ${HPLUS.toTex()}, \\quad \\mathrm{p}K_a = ${s.pKa[j]}`, why: `The pair of ${s.name} nearest to pH ${pH}`, check: null },
            { tex: `[${b.toTex()}]_0 = c\\,(z_a - \\bar{z}) - [${HPLUS.toTex()}] + [${OH.toTex()}] = ${texNumber(x)}${M}`, why: `The charges add up to 0 at this pH; the mean charge of the forms is ${digits(shares(s, h).charge)}`, check: null },
            { tex: `[${a.toTex()}]_0 = ${texNumber(c)} - ${texNumber(x)} = ${texNumber(c - x)}${M}`, why: 'The rest is the acid', check },
        ],
    };
}
