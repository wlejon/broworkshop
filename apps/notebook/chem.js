// chem.js: cells of chemistry. A line is a question:
//
//     KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2          an equation, balanced
//     Cr2O7^2- + SO3^2- -> Cr^3+ + SO4^2- in acid     water and H+ (or OH-, in base) come in where they are needed
//     CuSO4.5H2O                                      a formula: its molar mass
//     react Al + Fe2O3 -> Al2O3 + Fe with 10 g Al, 30 g Fe2O3
//     pH 0.1 mol/L CH3COOH, 0.05 mol/L NaCH3COO       also: ... where C9H8O4 has pKa 3.49
//     titrate 25 mL of 0.1 mol/L CH3COOH with 0.1 mol/L NaOH
//     buffer acetic acid at pH 5, 0.1 mol/L
//     molecule CC(=O)Oc1ccccc1C(=O)O mark ester -- aspirin         also by name: molecule 2-(acetyloxy)benzoic acid
//     name CC(C)Cc1ccc(cc1)C(C)C(=O)O
//     scheme ethanol ->[CrO3][H2SO4, acetone] acetic acid (92%)
//     analysis C 40.0, H 6.7, O 53.3 at 180.16 g/mol
//     spectrum 1H ethyl acetate                       also 13C, IR, MS
//     which 1H 4.12 (q, 2H), 2.05 (s, 3H), 1.26 (t, 3H) of ethyl acetate; butanoic acid; 1,4-dioxane
//
// `name := ` before a line keeps what it gives, `steps` shows the way, {name} takes a number from elsewhere, and
// what stands after ` -- ` is a caption.

import { Expr, toNumber } from '/lib/algebra/index.js';
import { balance, buffer, carbonNMR, digits, drawMolecule, drawSpectrum, empirical, formula, functionalGroups, groupNames, infrared, massSpectrum, molecule, moleculeCanvas, nameOf, paintMolecule, peakText, protonNMR, react, scheme, solution, titration, whichOf } from '/lib/chem/index.js';
import { figure, marks } from '/lib/figure/index.js';
import { CellError } from './cells.js';
import { canvasPiece, tablePiece } from './pieces.js';

const ARROW = /<=+>|<-+>|=+>|-+>|\u2192|\u21cc|\u21c4|\s=\s/, NUMBER = '\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?|\\.\\d+', NAMES = /\{([A-Za-z_]\w*)\}/g;

function readLine(raw, line) {
    let text = raw.trim(), name = '', steps = false, caption = '';
    const cut = /\s--\s+(.*)$/.exec(text);
    if (cut) { caption = cut[1].trim(); text = text.slice(0, cut.index).trim(); }
    const way = () => { if (/^steps\s+/.test(text)) { steps = true; text = text.replace(/^steps\s+/, ''); } };
    way();
    const said = /^([A-Za-z_]\w*)\s*:=\s*(.*)$/.exec(text);
    if (said) { [, name, text] = said; }
    way();
    return { text, name, steps, caption, line };
}
const statements = (source) => source.split('\n').map((raw, i) => readLine(raw, i + 1)).filter((s) => s.text || s.name);

export function chemNames(source) {
    const defines = [], uses = new Set();
    for (const s of statements(source)) {
        for (const [, n] of s.text.matchAll(NAMES)) if (!defines.includes(n)) uses.add(n);
        if (s.name) { if (defines.includes(s.name)) throw new CellError(`${s.name} is given a value twice`, s.line); defines.push(s.name); }
    }
    return { defines, uses: [...uses].filter((n) => !defines.includes(n)) };
}

/** '0.1 mol/L CH3COOH, ...' or '25 mL of 0.1 mol/L HCl, ...' as { formula: amount }. */
function amounts(text, how) {
    const out = {}, one = new RegExp(`^((?:(?:${NUMBER})\\s*\\S+\\s+of\\s+)?(?:${NUMBER})\\s*[^\\s\\d]\\S*)\\s+(\\S.*)$`);
    for (const part of text.split(',')) {
        const m = one.exec(part.trim());
        if (!m) throw new CellError(`"${part.trim()}" is no amount of something: ${how}`);
        if (out[m[2]] !== undefined) throw new CellError(`${m[2]} is named twice`);
        out[m[2]] = m[1];
    }
    return out;
}
/** '... where C9H8O4 has pKa 3.49' taken off the end: [the rest, { acids }]. */
function ownAcids(text) {
    const [rest, given] = text.split(/\s+where\s+/), acids = {};
    if (given) for (const part of given.split(',')) {
        const m = /^\s*(.+?)\s+has\s+pKa\s+([-\d.\s]+)$/.exec(part);
        if (!m) throw new CellError('written: where C9H8O4 has pKa 3.49');
        acids[m[1]] = m[2].trim().split(/\s+/).map(Number);
    }
    return [rest, { acids }];
}
const math = (tex, check = null, note = '') => ({ type: 'math', tex, check, note, steps: null });
const unit = (u) => `\\,\\mathrm{${u}}`;
const four = (q) => Number(q.toNumber().toPrecision(4));

/** A molecule's systematic name, or '' where it has none that is certain. */
function systematic(mol) { try { return nameOf(mol).name; } catch (e) { if (e.name !== 'ChemError') throw e; return ''; } }
/** A drawing of lib/chem as a piece that is sharp on this screen. */
function drawn(drawing, alt) {
    const canvas = moleculeCanvas(drawing, Math.max(1, globalThis.devicePixelRatio || 1));
    canvas.style.width = `${drawing.width}px`; canvas.style.height = `${drawing.height}px`;
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', alt);
    return { ...canvasPiece(canvas, drawing.width, drawing.height, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, drawing.width, drawing.height); paintMolecule(g, drawing); }), alt };
}

const SPECTRA = { '1H': protonNMR, '13C': carbonNMR, IR: infrared, MS: massSpectrum };
const lineOf = (kind, p) => (kind === 'IR' ? `${Math.round(p.at)} (${p.name})` : kind === 'MS' ? `${p.mz} (${p.name})` : peakText(kind, p));

// Each gives { value, pieces, steps }, the steps going before the first formula.
const COMMANDS = {
    react(text) {
        const m = /^(.*?)\s+with\s+(.*?)(?:\s+at\s+(\S+\s*\S*)\s*,\s*(\S+\s*\S*))?$/.exec(text), how = 'react Al + Fe2O3 -> Al2O3 + Fe with 10 g Al, 30 g Fe2O3';
        if (!m) throw new CellError(`written: ${how}`);
        const r = react(m[1], amounts(m[2], how), m[3] ? { T: m[3], p: m[4] } : {});
        const some = r.rows.some((x) => x.left), rows = r.rows.map((x) => ({ substance: String(x.formula), '': x.side < 0 ? 'used' : 'made', mol: four(x.n), g: four(x.grams), ...(some ? { 'left (g)': x.left ? four(x.leftGrams) : null } : {}) }));
        const note = [r.limiting.length < r.rows.filter((x) => x.before).length ? `${r.limiting.join(' and ')} runs out first` : '', ...r.yield.map((y) => `yield of ${y.formula}: ${digits(100 * y.part.toNumber())}%`)].filter(Boolean).join('; ');
        return { value: r.rows.map((x) => ({ formula: x.formula.toText(), made: x.side > 0, mol: x.n.toNumber(), g: x.grams.toNumber(), left: x.leftGrams ? x.leftGrams.toNumber() : 0 })), pieces: [math(r.reaction.toTex(), r.check, note), tablePiece(rows)], steps: r.steps };
    },
    pH(text) {
        const [list, options] = ownAcids(text), r = solution(amounts(list, 'pH 0.1 mol/L CH3COOH'), options);
        return { value: r.pH, pieces: [math(`\\mathrm{pH} = ${r.pH.toFixed(2)}`, r.check, r.ionicStrength > 0.1 ? 'by concentrations; a measured one differs somewhat in a solution as strong as this' : '')], steps: r.steps };
    },
    titrate(text) {
        const [list, options] = ownAcids(text), m = /^((?:\d|\.\d)\S*\s*\S+)\s+of\s+(.*?)\s+with\s+(.*)$/.exec(list), how = 'titrate 25 mL of 0.1 mol/L CH3COOH with 0.1 mol/L NaOH';
        if (!m) throw new CellError(`written: ${how}`);
        const titrant = amounts(m[3], how), r = titration(amounts(m[2], how), m[1], titrant, options), points = r.points.map((p) => ({ V: 1000 * p.V, pH: p.pH })), name = String(formula(Object.keys(titrant)[0]));
        const picture = figure(points, {
            size: 'page', theme: 'light', height: 320, title: `Titration with ${name}`, marks: [marks.line({ x: 'V', y: 'pH' }), ...r.equivalence.map((e) => marks.rule({ x: 1000 * e.V, label: `${digits(1000 * e.V, 4)} mL` }))],
            x: { label: `${name} added (mL)` }, y: { label: 'pH' },
        });
        return { value: points, pieces: [{ type: 'figure', figure: picture }, ...r.equivalence.map((e) => math(`V = ${digits(1000 * e.V, 4)}${unit('mL')}, \\quad \\mathrm{pH} = ${e.pH.toFixed(2)}`, null, `equivalence: ${e.of} is used up`))] };
    },
    buffer(text) {
        const [list, options] = ownAcids(text), m = /^(.+?)\s+at\s+pH\s+([\d.]+)\s*,\s*(.+)$/.exec(list);
        if (!m) throw new CellError('written: buffer acetic acid at pH 5, 0.1 mol/L');
        const r = buffer(m[1], { pH: Number(m[2]), total: m[3], ...options }), one = (x) => `[${x.formula.toTex()}] = ${digits(x.c)}${unit('mol/L')}`;
        return { value: { acid: r.acid.c, base: r.base.c }, pieces: [math(`${one(r.acid)}, \\quad ${one(r.base)}`, r.check, `${digits(r.ratio, 3)} of the base to 1 of the acid`)], steps: r.steps };
    },
    molecule(text, caption) {
        const m = /^(\S.*?)(?:\s+mark\s+(.+))?$/.exec(text);
        if (!m) throw new CellError('written: molecule CC(=O)O, or molecule acetic acid mark carboxylic acid');
        const mol = molecule(m[1]), named = systematic(mol), f = mol.formula, groups = groupNames(mol), mark = m[2] || [];
        if (m[2] && !functionalGroups(mol).some((g) => g.name === m[2])) throw new CellError(`there is no ${m[2]} in it: ${groups || 'no group that has a name here'}`);
        const piece = drawn(drawMolecule(mol, { width: 640, height: 420, mark }), `${caption || named || 'a molecule'}, ${f}: ${groups || 'no functional groups'}`);
        return { value: { smiles: String(mol), name: named, formula: f.toText(), mass: f.weight.toNumber(), groups: functionalGroups(mol).map((g) => g.name) }, pieces: [piece, math(`${f.toTex()}, \\quad M = ${digits(f.weight, 6)}${unit('g/mol')}`, null, [named, groups].filter(Boolean).join('; '))] };
    },
    name(text) {
        const r = nameOf(molecule(text));
        return { value: r.name, pieces: [math(`\\text{${r.name}}`, r.check)] };
    },
    scheme(text, caption) {
        const d = scheme(text, { width: 760 }), said = d.steps.map(({ arrow, parts }) => `${arrow ? 'gives ' : ''}${parts.map((p) => p.label || p.what.text || String(p.what)).join(' and ')}`).join(', ');
        return { value: text, pieces: [drawn(d, caption ? `${caption}: ${said}` : said)] };
    },
    spectrum(text, caption) {
        const m = /^(1H|13C|IR|MS)\s+(.+)$/.exec(text);
        if (!m) throw new CellError('written: spectrum 1H ethyl acetate, with 1H, 13C, IR or MS');
        const [, kind, what] = m, s = SPECTRA[kind](molecule(what)), peaks = s.peaks.filter((p) => p.letter);
        if (!peaks.length) throw new CellError(`${what} shows nothing in a ${kind} spectrum`);
        const value = peaks.map((p) => ({ peak: p.letter, ...(kind === 'IR' ? { at: p.at, name: p.name } : kind === 'MS' ? { mz: p.mz, height: Number(p.height.toFixed(1)), formula: p.formula.toText(), name: p.name } : { shift: p.shift, n: p.n, name: p.name }) }));
        return { value, pieces: [drawn(drawSpectrum(s, { width: 740 }), `${caption || `${kind} spectrum of ${what}, estimated`}: ${peaks.map((p) => lineOf(kind, p)).join('; ')}`)] };
    },
    which(text) {
        const m = /^(1H|13C|IR|MS)\s+(.+?)\s+of\s+(.+)$/.exec(text);
        if (!m) throw new CellError('written: which 1H 2.05 (s, 3H), 4.12 (q, 2H), 1.26 (t, 3H) of ethyl acetate; butanoic acid');
        const r = whichOf({ [m[1]]: m[2] }, m[3].split(';').map((s) => s.trim()).filter(Boolean));
        return { value: r.best.candidate, pieces: [tablePiece(r.ranking.map((x) => ({ candidate: x.candidate, misfit: Number(x.misfit.toFixed(1)), '': x === r.best ? (r.clear ? 'fits best of these' : 'fits best, but not clearly') : '' })))] };
    },
    analysis(text) {
        const [list, whole] = text.split(/\s+at\s+/), parts = {};
        for (const p of list.split(',')) { const m = new RegExp(`^\\s*([A-Z][a-z]?)\\s+(${NUMBER})\\s*%?\\s*$`).exec(p); if (!m) throw new CellError('written: analysis C 40.0, H 6.7, O 53.3 at 180.16 g/mol'); parts[m[1]] = m[2]; }
        const r = empirical(parts, whole || null), f = r.molecular || r.value;
        return { value: f.toText(), pieces: [math(r.molecular && !r.molecular.same(r.value) ? `${r.value.toTex()} \\;\\Rightarrow\\; ${f.toTex()}` : f.toTex(), r.check)], steps: r.steps };
    },
};

function equation(text) {
    const m = /^(.*?)(?:\s+in\s+(acid|base))?$/.exec(text), r = balance(m[1], { medium: m[2] || '' });
    if (!r.value) return { value: r.ways.map((w) => w.toText()), pieces: r.ways.map((w) => math(w.toTex(), w.check, 'one of several reactions that run side by side')), steps: null };
    const redox = r.value.redox || [], many = (n) => `${digits(Math.abs(n))} electron${Math.abs(n) === 1 ? '' : 's'}`;
    return { value: r.value.toText(), pieces: [math(r.value.toTex(), r.check, redox.map((x) => `${x.element} ${x.lost > 0 ? 'gives' : 'takes'} ${many(x.lost)}`).join(', '))], steps: r.steps };
}
function plainFormula(text) {
    const f = formula(text), parts = Object.entries(f.composition);
    return { value: f.weight.toNumber(), pieces: [math(`M(${f.toTex()}) = ${digits(f.weight, 6)}${unit('g/mol')}`, null, [parts.length > 1 ? parts.map(([e, p]) => `${e} ${digits(100 * p, 3)}%`).join(', ') : '', f.rough ? 'with a mass number for want of an atomic weight' : ''].filter(Boolean).join('; '))] };
}

/** Runs a cell: { values, outputs }. A line that fails is a CellError, with what came before it as `items`. */
export function runChem(source, scope) {
    const known = new Map(scope), values = new Map(), outputs = [];
    try {
        for (const s of statements(source)) {
            try {
                const text = s.text.replace(NAMES, (_, n) => { const v = known.get(n), x = typeof v === 'number' ? v : v instanceof Expr ? toNumber(v) : v && v.expr instanceof Expr ? toNumber(v.expr) : NaN; if (!Number.isFinite(x)) throw new CellError(`${n} is no number`); return String(x); });
                if (!text) throw new CellError(`${s.name} is given no value`);
                const word = /^([A-Za-z]+)\s+(.*)$/.exec(text), command = word && Object.hasOwn(COMMANDS, word[1]) ? COMMANDS[word[1]] : null;
                const r = command ? command(word[2].trim(), s.caption) : ARROW.test(text) ? equation(text) : plainFormula(text);
                if (s.steps) { if (!r.steps) throw new CellError('there are no steps for this'); const first = r.pieces.find((p) => p.type === 'math'); first.steps = r.steps(); }
                if (s.caption) { const last = r.pieces.findLast((p) => p.type === 'math'); if (last) last.note = [s.caption, last.note].filter(Boolean).join(': '); }
                if (s.name) { known.set(s.name, r.value); values.set(s.name, r.value); }
                outputs.push(...r.pieces);
            } catch (error) {
                if (error instanceof CellError) { if (!error.line) error.line = s.line; throw error; }
                throw new CellError(error.name === 'ChemError' ? error.reason : error.message, s.line);
            }
        }
    } catch (error) { error.items = outputs; throw error; }
    return { values, outputs };
}
