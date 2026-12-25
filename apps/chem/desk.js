// apps/chem/desk.js: the drawing and the reaction, as states one can go back through, and what can be said of them.
//
// A state is { sketch, reaction: null or { text, given: { name: amount }, at }, said }. Whatever takes long, the systematic name and
// the model in space, comes from a Worker a moment later.

import { heard, Lost } from '/lib/kit/plainly.js';
import { about, carbonNMR, commonName, densityOf, digits, formula, groupNames, infrared, massSpectrum, molecule, molesOf, nameOf, prepare, protonNMR, sameMolecule, smiles, Sketch } from '/lib/chem/index.js';
import { COMMON, KEPT } from '/lib/chem/nomen.js';
import { boiling, dissolves, everyday, factsOf, HOUSEHOLD, melting, withFormula } from './everyday.js';
import { byElement, saying } from './sayings.js';
import { GROUPS, understand } from './words.js';

/** The words a spelling is mended by. */
const KNOWN = [...KEPT.map((k) => k.name), ...Object.keys(COMMON), ...HOUSEHOLD, ...Object.keys(GROUPS), 'spectrum soluble solubility dissolve formula molecule reaction weigh boiling melting point carbon hydrogen nitrogen oxygen balance mirror undo redo atom bond remove replace'];

const KINDS = { '1H': protonNMR, '13C': carbonNMR, IR: infrared, MS: massSpectrum };
export const KIND_NAMES = { '1H': 'proton NMR', '13C': 'carbon NMR', IR: 'infrared', MS: 'mass' };
/** What the numbers of each spectrum rest on, said beside it. */
export const UNSURE = {
    '1H': 'Estimated from tables of increments, in CDCl\u2083. The \u00b1 is how far off is common; crowded or strained molecules are farther off, and protons on O and N come anywhere in a wide range.',
    '13C': 'Estimated from tables of increments, in CDCl\u2083. The \u00b1 is how far off is common; crowded or strained molecules are farther off. Heights say little about the number of carbons.',
    IR: 'The ranges in which bands of these groups are looked for, not a calculation. The many weaker bands below 1500 cm\u207b\u00b9 are left out.',
    MS: 'Isotope patterns are calculated. Which fragments appear follows common rules, and their heights are guesses.',
};
const upper = (t) => t[0].toUpperCase() + t.slice(1), plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const why = (e) => e.reason || e.message;

export class Desk {
    /** `tell(what)` is called with 'state', 'light', 'kind' or 'worked'. */
    constructor(tell = () => {}) { Object.assign(this, { tell, states: [{ sketch: new Sketch(), reaction: null, said: 'an empty sheet' }], at: 0, kind: 'draw', docs: 0, lit: new Set(), worked: new WeakMap(), facts_: new WeakMap(), prep_: new WeakMap(), worker: null, waits: null, id: 0 }); }
    get now() { return this.states[this.at]; }
    get sketch() { return this.now.sketch; }

    push(change, said) { this.states.splice(this.at + 1); this.states.push({ ...this.now, ...change, said }); this.at = this.states.length - 1; this.changed(); }
    /** Another sheet, which has a file of its own. */
    begin(state, said) { this.push({ sketch: new Sketch(), reaction: null, ...state, doc: ++this.docs }, said); }
    draw(sketch, said) { this.push({ sketch }, said); }
    get canUndo() { return this.at > 0; }
    get canRedo() { return this.at < this.states.length - 1; }
    step(by) { const to = this.at + by; if (to < 0 || to >= this.states.length) return false; this.at = to; this.changed(); return true; }
    changed() { this.lit = new Set(); this.tell('state'); this.work(); }
    /** Sets atoms off everywhere: in the drawing, the model and the spectrum. */
    light(atoms = []) { const next = new Set(atoms); if (next.size === this.lit.size && [...next].every((i) => this.lit.has(i))) return; this.lit = next; this.tell('light'); }
    show(kind) { if (this.kind === kind) return; this.kind = kind; this.tell('kind'); }

    // ---- What it is ----

    /** { faults, wrong, about, spectrum(kind) } of the drawing; `wrong` where atoms have more bonds than they can. */
    get facts() {
        const s = this.sketch;
        if (!this.facts_.has(s)) {
            const { m, faults } = s.read(), spectra = {}, wrong = faults.some((f) => !f.mild), of = (kind) => { if (!s.size) return { error: 'Draw a molecule, and its spectrum is estimated.' }; if (wrong) return { error: 'No spectrum: an atom in the drawing has more bonds than it can have.' }; if (!spectra[kind]) try { const r = KINDS[kind](m); spectra[kind] = r.peaks.length ? { spectrum: r } : { error: `Nothing is to be seen of it in a ${KIND_NAMES[kind]} spectrum.` }; } catch (e) { spectra[kind] = { error: `No spectrum: ${why(e)}.` }; } return spectra[kind]; };
            this.facts_.set(s, { faults, wrong, about: s.size ? about(m) : null, spectrum: of });
        }
        return this.facts_.get(s);
    }
    /** The systematic name and the model: { name, nameWhy, model, modelWhy }, or null while they are worked out. */
    get slow() { return this.worked.get(this.sketch) || null; }
    get busy() { return !!this.waits; }
    /** Sends the drawing to the Worker unless it is busy; what was drawn meanwhile goes when it answers. */
    work() {
        const { sketch } = this;
        if (!sketch.size || this.worked.has(sketch) || (this.waits && !this.facts.wrong)) return;
        if (this.facts.wrong) { this.worked.set(sketch, { name: null, nameWhy: 'an atom has more bonds than it can have', model: null, modelWhy: 'an atom has more bonds than it can have' }); this.tell('worked'); return; }
        if (!this.worker) {
            this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
            this.worker.onmessage = ({ data }) => this.heard(data);
            this.worker.onerror = (e) => { const w = e.message || 'the Worker failed'; if (this.waits) this.heard({ id: this.waits.id, name: null, nameWhy: w, model: null, modelWhy: w }); };
        }
        const { atoms, bonds } = sketch.molecule;
        this.waits = { id: ++this.id, sketch };
        this.worker.postMessage({ id: this.id, atoms, bonds });
    }
    heard({ id, ...out }) {
        if (!this.waits || this.waits.id !== id) return;
        const { sketch } = this.waits;
        this.waits = null; this.worked.set(sketch, out);
        if (sketch === this.sketch) this.tell('worked');
        this.work();
    }

    // ---- The reaction ----

    /** The reaction worked out: { result } or { error }, null where there is none. */
    get prep() {
        const r = this.now.reaction;
        if (!r) return null;
        if (!this.prep_.has(r)) { let out; try { out = { result: prepare(r.text, r.given, { at: r.at }) }; } catch (e) { out = { error: upper(why(e)) }; try { out.result = prepare(r.text); } catch { out.unread = true; } } this.prep_.set(r, out); }
        return this.prep_.get(r);
    }
    /** Writes a reaction down; throws where it cannot be read or balanced. */
    react(text, given = {}, at = 1) { const r = prepare(text, given, { at }); this.push({ reaction: { text, given, at } }, 'the reaction was written'); this.show('react'); return r; }
    /** The amount of one of the parts given, or taken away with ''. One that cannot be read stays as it was written, and is said to be wrong. */
    amount({ name, said }, amount) {
        const { reaction } = this.now, own = [name, said || name].map((n) => n.toLowerCase()), given = Object.fromEntries(Object.entries(reaction.given).filter(([k]) => !own.includes(k.toLowerCase())));
        if (amount.trim()) given[name] = amount.trim();
        this.push({ reaction: { ...reaction, given } }, `the amount of ${name} was changed`);
    }
    outcome() {
        const { result: r, error } = this.prep;
        if (error) return error;
        const out = [`${r.reaction}`];
        if (r.limiting.length === 1) out.push(`${upper(r.limiting[0])} runs out first.`); else if (r.limiting.length) out.push('Everything is used up together.');
        const made = r.parts.filter((p) => p.side > 0 && p.grams !== null && !p.added), needs = r.parts.filter((p) => p.side < 0 && p.grams !== null && p.before === null);
        if (needs.length) out.push(`It takes ${needs.map((p) => `${digits(p.grams, 3)} g ${p.name}`).join(', ')}.`);
        if (made.length) out.push(`${r.parts.some((p) => p.before !== null) ? 'At most' : 'It gives'} ${made.map((p) => `${digits(p.grams, 3)} g ${p.name}`).join(', ')}.`);
        if (r.yield) out.push(`The yield of ${r.yield.name} is ${digits(100 * r.yield.part, 3)} %.`);
        if (r.yield && r.yield.part > 1) out.push('More was got than can be made: it is not pure, not dry, or an amount is wrong.');
        return [...out, ...r.notes].join(' ');
    }

    // ---- What is said ----

    /** Does what a sentence says: { text, tries, took }, `tries` sentences to go on with, `took` what was taken for granted. Throws what is refused. */
    say(sentence) {
        const said = (text) => { const r = saying(this, text); return r && { answers: !r.took, ...r }; };
        const { got, took } = heard(sentence, (text) => said(text) || this.do(understand(byElement(this.sketch, text), this.facts.about ? this.facts.about.groups.map((g) => g.name) : [])), { known: KNOWN });
        return { tries: [], ...got, took: [took, got.took].filter(Boolean).join(' ') };
    }
    /** Does one task as `understand` gives it. */
    do(task) {
        const s = this.sketch, reply = (text, tries = [], took = '') => ({ text, tries, took });
        const atom = (n) => { if (!(n >= 1 && n <= s.size)) throw new Error(s.size ? `There is no atom ${n}; they are numbered 1 to ${s.size}` : 'Nothing is drawn yet'); return n - 1; }, some = () => { if (!s.size) throw new Error('Nothing is drawn yet'); };
        const edited = (next, said) => { this.draw(next, said); return reply(`${upper(said)}. ${this.brief()}`); };
        switch (task.do) {
            case 'undo': { const { said } = this.now; if (!this.step(-1)) throw new Error('There is nothing to undo'); return reply(`Undone: ${said}.`); }
            case 'redo': if (!this.step(1)) throw new Error('There is nothing to do again'); return reply(`Done again: ${this.now.said}.`);
            case 'react': this.react(task.text, task.given, task.at); return reply(this.outcome());
            case 'amounts': { const { reaction } = this.now; if (!reaction) throw new Error('Write a reaction first, as in: ethanol + acetic acid -> ethyl acetate + water'); this.react(reaction.text, task.given, task.at); return reply(this.outcome()); }
            case 'clean': some(); return edited(s.clean(), 'the drawing was laid out anew');
            case 'mirror': some(); return edited(s.mirror(), 'the drawing was turned over');
            case 'clear': this.draw(new Sketch(), 'a new sheet'); return reply('A new sheet.');
            case 'atom': return edited(s.setAtom(atom(task.at), task.change), task.change.el ? `atom ${task.at} is ${task.change.el} now` : `atom ${task.at} has the charge ${task.change.charge > 0 ? '+' : '\u2212'}${Math.abs(task.change.charge)} now`);
            case 'attach': return edited(s.attach(atom(task.at), smiles(task.smiles)), `${task.name} was put on atom ${task.at}`);
            case 'remove': return edited(s.remove({ atoms: [atom(task.at)] }), `atom ${task.at} was taken away`);
            case 'bond': { const a = atom(task.a), b = atom(task.b), k = s.bondOf(a, b); return edited(k < 0 ? s.join(a, b, task.change) : s.setBond(k, { ...task.change, turn: !!task.change.wedge && s.bonds[k].a !== a }), `the bond ${task.a}-${task.b} was changed`); }
            case 'spectrum': { const note = task.of ? this.take(task.of) : ''; some(); this.show(task.kind); const f = this.facts.spectrum(task.kind); if (f.error) throw new Error(f.error); return reply(`${note ? `${note} ` : ''}The ${KIND_NAMES[task.kind]} spectrum to expect, ${plural(f.spectrum.peaks.filter((p) => p.letter).length, 'signal')}: an estimate. Point at a peak, and the atoms it comes from light up.`); }
            case 'convert': { some(); const f = this.facts.about.formula, n = molesOf(f, task.amount).n; return reply(`${task.amount} is ${digits(n)} mol, or ${digits(n.mul(f.weight))} g, of ${f}.`); }
            case 'light': { const list = this.facts.about.groups.filter((g) => g.name === task.group), atoms = list.flatMap((g) => g.atoms); this.light(atoms); return reply(`${upper(plural(list.length, task.group, `${task.group}s`))}: ${atoms.length === 1 ? 'atom' : 'atoms'} ${atoms.map((i) => i + 1).join(', ')}.`); }
            case 'ask': return reply(this.answer(task.question));
            case 'formula': return this.byFormula(formula(task.text));
            default: {
                let f = null;
                try { const own = everyday(task.text); return reply(this.take(task.text), [], own ? own.says : ''); } catch (e) { if (e.name !== 'ChemError') throw e; try { f = formula(task.text); } catch { throw new Lost(task.text, /[\d=#()[\]]|yl/.test(task.text) ? `It is no name, SMILES or formula: ${e.reason}` : 'No substance is known here by that name. Give another name or a formula, or draw it'); } }
                return this.byFormula(f);
            }
        }
    }
    /** Draws what a name or a SMILES stands for, and says what it is. */
    take(text, m = everyday(text)?.molecule || molecule(text)) {
        this.draw(Sketch.of(m), `${text} was drawn`);
        let other = null;
        // CO is methanol as a SMILES, and carbon monoxide to most who write it.
        const two = /^(?:([CNOSFPBI]|Cl|Br)([CNOSFPBI]|Cl|Br))$/.exec(text);
        if (two && two[1] !== two[2]) try { const f = formula(text); if (!f.same(m.formula)) other = f; } catch { other = null; }
        return `${upper(text)}: ${this.brief()}${other ? ` That was read as SMILES; "formula ${text}" takes it as a formula.` : ''}`;
    }
    /** A formula does not say how the atoms are joined: what is known with it is offered. */
    byFormula(f) {
        const known = withFormula(f), said = `${f} weighs ${digits(f.weight, 6)} g/mol.`;
        if (!known.length) return { text: `${said} A formula does not say how the atoms are joined, and nothing with this one is known here by a common name. Draw it, or give a name or a SMILES.`, tries: [] };
        if (known.length > 1) return { text: `${said} A formula does not say how the atoms are joined. With this one there are, among others:`, tries: known.map((k) => k.name) };
        this.draw(Sketch.of(known[0].molecule), `${known[0].name} was drawn`);
        return { text: `${said} ${f.elements.length < 2 || f.weight.toNumber() < 19 ? `That is ${known[0].name}.` : `Drawn is ${known[0].name}, the only one with this formula that is known here by a common name; there can be others.`}`, tries: [] };
    }
    /** One line on the drawing. */
    brief() {
        const { about: a, wrong, faults } = this.facts;
        if (!a) return 'Nothing is drawn.';
        if (wrong) return `${faults.find((f) => !f.mild).says}.`;
        const open = a.centres.filter((c) => !c.hand).length, sides = a.sides.filter((x) => !x.side).length;
        return `${a.formula}, ${digits(a.mass, 6)} g/mol.${open ? ` How ${open === 1 ? 'one centre' : `${open} centres`} of it ${open === 1 ? 'is' : 'are'} arranged is not said.` : ''}${sides ? ` ${sides === 1 ? 'A double bond is' : `${sides} double bonds are`} neither E nor Z as drawn.` : ''}`;
    }
    systematic() { if (this.slow) return this.slow; const common = commonName(this.sketch.molecule) || withFormula(this.sketch.molecule.formula).find((k) => sameMolecule(k.molecule, this.sketch.molecule))?.name || null; try { return { common, name: nameOf(this.sketch.molecule).name, nameWhy: '' }; } catch (e) { return { common, name: null, nameWhy: why(e) }; } }
    answer(question) {
        const q = question.toLowerCase(), { about: a, wrong } = this.facts, { reaction } = this.now;
        if (reaction && /run(?:s)? out|limit|left|yield|balance|reaction/.test(q)) return this.outcome();
        if (!a) throw new Error('Nothing is drawn yet; draw something, or give a name');
        if (wrong) return this.brief();
        const m = this.sketch.molecule, unknown = (what) => { throw new Error(`Its ${what} is not in the table here, and it is not calculated`); };
        if (/solub|dissol|\bmix(?:es)? with water/.test(q)) return dissolves(m, a);
        if (/melt|freez/.test(q)) return melting(m) || unknown('melting point');
        if (/boil/.test(q)) return boiling(m) || unknown('boiling point');
        if (/\bsolid|\bliquid|\bgas\b/.test(q)) { const f = factsOf(m); if (!f || f.melts === null) unknown('state at room temperature'); return f.melts > 20 ? `A solid: it melts at ${f.melts} °C.` : f.boils !== null && f.boils < 20 ? `A gas: it boils at \u2212${Math.abs(f.boils)} °C.` : `A liquid at room temperature.${f.boils ? ` It boils at ${f.boils} °C.` : ''}`; }
        if (/density|dense/.test(q)) { const d = densityOf(m); if (!d) unknown('density'); return `About ${d.toFixed(2)} g/mL at room temperature.`; }
        if (/percent|composition|by mass|made (?:up )?of/.test(q)) return `By mass ${Object.entries(a.formula.composition).map(([e, v]) => `${e} ${(100 * v).toFixed(1)} %`).join(', ')}.`;
        if (/called|name/.test(q)) { const n = this.systematic(), common = n.common && n.common !== n.name ? `${upper(n.common)}. ` : ''; return n.name ? `${common}${common ? 'Systematic name: ' : ''}${common ? n.name : upper(n.name)}.` : common || `No name is given here: ${n.nameWhy}.`; }
        if (/smiles/.test(q)) return this.sketch.molecule.source;
        if (/mass|weigh|heavy|molar/.test(q)) return `${digits(a.mass, 6)} g/mol; one molecule of the commonest isotopes ${a.exact === null ? 'is not worked out for these elements' : `${a.exact.toFixed(4)} u`}.`;
        if (/formula/.test(q)) return `${a.formula}.`;
        if (/group/.test(q)) return a.groups.length ? `${upper(groupNames(this.sketch.molecule))}.` : 'It has no functional groups.';
        if (/centre|center|chiral|stereo|hand|\br\b|\be\b/.test(q)) return this.space();
        if (/acid|base|basic|pka/.test(q)) return a.acidity.length ? `${a.acidity.map((x) => `${upper(x.what)}: pKa ${x.kind === 'base' ? 'of its protonated form ' : ''}commonly ${x.from} to ${x.to}`).join('. ')}. These are ranges for such groups, not a value for this molecule.` : 'It has no group whose pKa in water is in the table here.';
        if (/donor|acceptor|hydrogen bond|rotat/.test(q)) return `${plural(a.donors, 'hydrogen')} on N and O, ${plural(a.acceptors, 'atom')} of N and O, ${plural(a.turning, 'bond')} that turn freely.`;
        if (/ring|unsaturat/.test(q)) return a.unsaturation === null ? 'That is not counted for this.' : `${plural(this.sketch.molecule.rings.length, 'ring')}, and ${a.unsaturation} rings and double bonds together by its formula.`;
        if (/smiles/.test(q)) return m.source;
        if (/^(?:tell me about |describe|what(?:'s| is| are| have i) )(?: ?(?:it|this|that|drawn|the (?:drawing|molecule)|here|is|i have))*$|^(?:structure|what|describe|tell)\??$/.test(q.replace(/\?$/, ''))) { const n = this.systematic(); return `${n.common || n.name ? `${upper(n.common || n.name)}. ` : ''}${this.brief()}${a.groups.length ? ` In it: ${groupNames(this.sketch.molecule)}.` : ''}`; }
        throw new Lost(question, 'There is no answer to that here; ask what it is called, what it weighs, or whether it dissolves in water');
    }
    space() {
        const { centres, sides } = this.facts.about;
        if (!centres.length && !sides.length) return 'It has no centres and no double bonds with two arrangements.';
        return [...centres.map((c) => `atom ${c.atom + 1} is ${c.hand === '?' ? 'given, but not named R or S here' : c.hand || 'not said'}`), ...sides.map((x) => `the double bond ${x.atoms.map((i) => i + 1).join('=')} is ${x.side === '?' ? 'given, but not named E or Z here' : x.side || 'not said'}`)].map(upper).join('. ').concat('.');
    }
    describe() { const r = this.now.reaction; return [this.sketch.size ? this.answer('describe') : 'Nothing is drawn.', this.sketch.size ? `SMILES: ${this.sketch.molecule.source}` : '', r ? `Reaction: ${this.outcome()}` : ''].filter(Boolean).join('\n'); }
    /** Whether the drawing is this molecule, given by name or SMILES. */
    is(text) { return sameMolecule(this.sketch.molecule, molecule(text)); }
}
