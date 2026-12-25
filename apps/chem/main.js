// apps/chem: a molecule drawn by hand or named in words, beside its model in space, with its properties and the spectra to expect of
// it; and reactions balanced, drawn and counted. What is there is the Desk's (desk.js); this file shows it.

import { boot } from '/lib/kit/app.js';
import { h, ids } from '/lib/kit/dom.js';
import { Sketch, drawSpectrum, molecule } from '/lib/chem/index.js';
import { agentOf } from './agent.js';
import { Desk, KIND_NAMES, UNSURE } from './desk.js';
import { Facts } from './facts.js';
import { readMolecule, writeDrawing, writeModel, writeMolecule } from './files.js';
import { Outcome } from './outcome.js';
import { Paper, toolButtons } from './paper.js';
import { Plot } from './plot.js';
import { Space } from './space.js';
import { EXAMPLES } from './words.js';

const app = boot({ title: 'Chem' });
const el = ids('open', 'undo', 'redo', 'fresh', 'save', 'say', 'words', 'log', 'tools', 'sheet', 'model', 'turning', 'savemodel', 'modelsays', 'savelower', 'spectrum', 'plot', 'lines', 'peaks', 'unsure', 'reaction', 'equation', 'reacts', 'outcome', 'side', 'point');
const upper = (t) => t[0].toUpperCase() + t.slice(1), note = (text) => { el.point.textContent = text; }, tabs = Array.from(document.querySelectorAll('.tabs [data-kind]'));

const desk = new Desk((what) => { if (what === 'state') state(); else if (what === 'worked') { model(); facts(); } else if (what === 'kind') lower(); else if (what === 'light') lights(); });
const light = (atoms) => desk.light(atoms), lit = () => desk.lit;
const paper = new Paper(el.sheet, { sketch: () => desk.sketch, lit, light, note, draw: (sketch, said) => { byHand = true; desk.draw(sketch, said); byHand = false; app.status.ok(upper(said)); }, tool: (name) => { for (const b of el.tools.querySelectorAll('[data-tool]')) b.classList.toggle('active', b.dataset.tool === name); } });
const space = new Space(el.model, { light }), plot = new Plot({ box: el.plot, canvas: el.lines, peaks: el.peaks, unsure: el.unsure }, { light, lit }), side = new Facts(el.side, { light, lit });
const outcome = new Outcome(el.outcome, { amount: (part, text) => desk.amount(part, text), take: (part) => attempt(() => { desk.draw(Sketch.of(part.what), `${part.name} was drawn`); app.status.ok(`Drawn: ${part.name}`); }) });
let byHand = false;

// ---- What is said, and what comes back ----

/** A place for a sentence and its reply, the newest at the top. */
function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn, box) { try { return await fn(); } catch (e) { const text = upper(String(e.reason || e.message || e)), p = line('bad', text, box); p.parentNode.classList.add('refused'); app.status.error(text); return undefined; } }
/** Does what a sentence says and gives the reply; throws what is refused. */
function tell(sentence, box = talk()) {
    line('me', sentence, box);
    const reply = desk.say(sentence);
    for (const old of Array.from(el.log.querySelectorAll('.refused'))) old.remove();
    line('reply', reply.text, box);
    for (const t of reply.tries) box.append(tryButton(t));
    app.status.ok(reply.text.split('. ')[0]);
    return reply;
}
const speak = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
const tryButton = (t) => h('button.try', { type: 'button', onclick: () => speak(t) }, t);
el.say.onsubmit = (e) => { e.preventDefault(); const sentence = el.words.value.trim(); if (!sentence) return; el.words.value = ''; speak(sentence); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });

// ---- Showing ----

function state() {
    el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo; el.undo.title = desk.canUndo ? `Undo: ${desk.now.said}` : '';
    const { sketch, reaction, said } = desk.now;
    app.status.ok(upper(said));
    if (state.sketch !== sketch) { state.sketch = sketch; paper.hover = null; if (byHand) paper.keep(); else paper.fit(); model(); facts(); note(''); paper.refresh(); } else paper.paint();
    if (state.reaction !== reaction) { state.reaction = reaction; el.reacts.value = reaction ? reaction.text : ''; outcome.show(reaction, desk.prep); }
    lower(); lights();
}
/** The model; while a new one is worked out the old one stays, unless the sheet is empty. */
function model() {
    const s = desk.slow, empty = !desk.sketch.size;
    if (empty || s) space.show(empty ? null : s.model);
    if (space.model) space.light(desk.lit);
    el.modelsays.textContent = empty ? '' : !s ? 'Working out its shape...' : !s.model ? `No model: ${s.modelWhy}.` : s.model.fair ? 'One shape it can have, by usual lengths and angles. Not a calculated one: single bonds may stand turned otherwise.' : `This shape could not be made well: ${s.model.why}. Do not trust it.`;
}
function facts() { side.show(desk.facts, desk.slow, desk.sketch.size ? desk.sketch.molecule.source : ''); }
/** The tab that is open, and what it holds. */
function lower() {
    const { kind } = desk, react = kind === 'react';
    for (const b of tabs) { b.classList.toggle('active', b.dataset.kind === kind); b.setAttribute('aria-selected', String(b.dataset.kind === kind)); }
    el.reaction.hidden = !react; el.spectrum.hidden = react;
    // Laid out only now that it is seen, the scheme takes the width there is.
    if (react) { if (lower.kind !== kind) outcome.show(desk.now.reaction, desk.prep); } else if (lower.kind !== kind || lower.sketch !== desk.sketch) { plot.show(desk.facts.spectrum(kind), UNSURE[kind]); lower.sketch = desk.sketch; }
    lower.kind = kind;
}
function lights() { paper.paint(); space.light(desk.lit); plot.paint(); side.light(desk.lit); }

// ---- Controls ----

for (const b of tabs) b.onclick = () => desk.show(b.dataset.kind);
toolButtons(el.tools, paper, { clean: () => { if (desk.sketch.size) attempt(() => desk.draw(desk.sketch.clean(), 'the drawing was laid out anew')); }, mirror: () => { if (desk.sketch.size) desk.draw(desk.sketch.mirror(), 'the drawing was turned over'); }, numbers: (on) => { paper.numbers = on; paper.paint(); } });
paper.choose('single');
el.turning.onchange = () => { space.turning = el.turning.checked; };
el.fresh.onclick = () => { if (desk.sketch.size) desk.draw(new Sketch(), 'a new sheet'); };
function step(by) { const { said } = desk.now, done = desk.step(by); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
el.equation.onsubmit = (e) => { e.preventDefault(); const text = el.reacts.value.trim(); if (text) attempt(() => { const r = desk.now.reaction; desk.react(text, r && r.text === text ? r.given : {}, r && r.text === text ? r.at : 1); app.status.ok('Balanced'); }); };
document.addEventListener('keydown', (e) => {
    // Fields have keys of their own.
    const at = document.activeElement;
    if (at && (at.tagName === 'TEXTAREA' || (at.tagName === 'INPUT' && at.type === 'text'))) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) { const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0; if (by) { e.preventDefault(); step(by); } return; }
    if (!e.altKey && paper.key(e)) e.preventDefault();
});

// ---- Files ----

const titleOf = () => { const s = desk.slow; return s && s.name ? s.name : desk.sketch.size ? desk.sketch.molecule.formula.hill : 'molecule'; };
function load(path) { const s = readMolecule(path), name = path.split(/[\\/]/).pop(); desk.draw(s, `${name} was opened`); app.status.ok(`Opened ${name}`); return desk.brief(); }
/** Writes the 'molecule', its 'model', the 'spectrum' that is chosen or the 'scheme', in the form its ending says. */
function store(path, what = 'molecule') {
    if (what === 'molecule') writeMolecule(path, desk.sketch, titleOf()); else if (what === 'model') writeModel(path, desk.slow && desk.slow.model, desk.sketch, space, titleOf()); else if (what === 'scheme') { const r = desk.prep && desk.prep.result; if (!r) throw new Error('There is no reaction to save'); if (!outcome.drawing) outcome.show(desk.now.reaction, desk.prep); writeDrawing(path, outcome.drawing, String(r.reaction)); } else if (what === 'spectrum') {
        const kind = desk.kind === 'react' ? '1H' : desk.kind, r = desk.facts.spectrum(kind);
        if (r.error) throw new Error(r.error);
        writeDrawing(path, drawSpectrum(r.spectrum), `${upper(KIND_NAMES[kind])} spectrum expected of ${titleOf()}, an estimate`);
    } else throw new Error(`What can be saved: 'molecule', 'model', 'spectrum' or 'scheme', not '${what}'`);
    app.status.ok(`Saved ${path}`);
    return path;
}
const ask = (label, endings, name, what) => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync(`${label}|${endings}`, name)) || []); if (path) store(path, what); });
el.save.onclick = () => ask('Molecule', 'svg;png;pdf;mol;smi', 'molecule.svg', 'molecule');
el.savemodel.onclick = () => ask('Model', 'mol;png', 'model.mol', 'model');
el.savelower.onclick = () => (desk.kind === 'react' ? ask('Scheme', 'svg;png;pdf', 'scheme.svg', 'scheme') : ask('Spectrum', 'svg;png;pdf', 'spectrum.svg', 'spectrum'));
el.open.onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Molecule|mol;sdf;smi')) || []); if (path) load(path); });

globalThis.chem = agentOf({ desk, tell, load, store, step, light, EXAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__chem = { desk, paper, space, plot };

const examples = h('div.examples'); line('hint', 'For example:', examples); for (const t of EXAMPLES) examples.append(tryButton(t));
el.log.append(examples);
desk.states[0] = { sketch: Sketch.of(molecule('aspirin')), reaction: null, said: 'aspirin was there at the beginning' };
desk.changed();
app.status.ok('Ready');
line('reply', 'Draw on the white sheet, or say what to draw. Point at a peak to see its atoms, or at an atom to see its peaks.');
