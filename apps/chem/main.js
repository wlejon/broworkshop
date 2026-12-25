// apps/chem: a molecule drawn by hand or named in words, beside its model in space, with its properties and the spectra to expect of
// it; and reactions balanced, drawn and counted. What is there is the Desk's (desk.js); this file shows it.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { told } from '/lib/kit/plainly.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { wordsBox } from '/lib/kit/words.js';
import { Sketch, drawSpectrum } from '/lib/chem/index.js';
import { agentOf } from './agent.js';
import { Desk, KIND_NAMES, UNSURE } from './desk.js';
import { called, Facts } from './facts.js';
import { readMolecule, writeDrawing, writeModel, writeMolecule } from './files.js';
import { Outcome } from './outcome.js';
import { Paper, toolButtons } from './paper.js';
import { Plot } from './plot.js';
import { Space } from './space.js';
import { EXAMPLES } from './words.js';

const app = boot({ title: 'Chem' }), fs = require('fs');
const el = ids('file', 'title', 'undo', 'redo', 'views', 'words', 'export', 'fresh', 'start', 'body', 'tools', 'upper', 'sheet', 'model', 'turning', 'modelsays', 'spectrum', 'plot', 'lines', 'peaks', 'unsure', 'reaction', 'equation', 'reacts', 'outcome', 'note', 'answer', 'tries', 'side', 'point');
/** What was open, for the next time, and the files; each sheet's own file by its number. */
const prefs = prefStore('chem.v1', { open: '', file: '' }), recent = recentFiles('chem'), docs = new Map(), filed = () => docs.get(desk.now.doc) || { file: null, saved: '' };
const upper = (t) => t[0].toUpperCase() + t.slice(1), note = (text) => { el.point.textContent = text; }, tabs = Array.from(document.querySelectorAll('.tabs [data-kind]')), views = Array.from(el.views.children);
/** The spectrum that was looked at last. */
let looked = '1H';

const desk = new Desk((what) => { if (what === 'state') state(); else if (what === 'worked') { model(); facts(); } else if (what === 'kind') lower(); else if (what === 'light') lights(); });
const light = (atoms) => desk.light(atoms), lit = () => desk.lit;
const paper = new Paper(el.sheet, { sketch: () => desk.sketch, lit, light, note, draw: (sketch, said) => { byHand = true; desk.draw(sketch, said); byHand = false; app.status.ok(upper(said)); }, tool: (name) => { const group = document.querySelector('#group'), on = !el.tools.querySelector(`[data-tool="${name}"]`); group.textContent = on ? upper(name) : 'Group ▾'; group.classList.toggle('active', on); for (const b of el.tools.querySelectorAll('[data-tool]')) b.classList.toggle('active', b.dataset.tool === name); } });
const space = new Space(el.model, { light }), plot = new Plot({ box: el.plot, canvas: el.lines, peaks: el.peaks, unsure: el.unsure }, { light, lit }), side = new Facts(el.side, { light, lit, copy: (text) => { navigator.clipboard.writeText(text); app.status.ok('SMILES copied'); } });
const outcome = new Outcome(el.outcome, { amount: (part, text) => desk.amount(part, text), take: (part) => attempt(() => { desk.draw(Sketch.of(part.what), `${part.name} was drawn`); desk.show('draw'); }), example: (text) => attempt(() => desk.react(text)) });
let byHand = false;

// ---- What is said, and what comes back ----

/** What came of the last sentence, the whole of it. */
let reply = '';
/** An answer or what went wrong, over the page or the start screen until something else is done, with sentences to go on with. */
const main = el.note.parentNode;
function tellNote(text, { bad = false, tries = [] } = {}) { if (text) reply = text; (el.start.hidden ? main : el.start).append(el.note); el.note.hidden = !text; el.note.classList.toggle('bad', bad); el.answer.textContent = text; clear(el.tries).append(...tries.map((t) => h('button', { type: 'button', onclick: () => speak(t) }, t))); }
el.note.querySelector(':scope > button').onclick = () => tellNote('');
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { tellNote(upper(String(e.reason || e.message || e)), { bad: true }); return undefined; } }
/** Does what a sentence says and gives the reply; throws what is refused. */
function tell(sentence) {
    tellNote('');
    const { now, kind } = desk, said = desk.say(sentence);
    if (desk.now.sketch !== now.sketch && desk.kind === 'react') desk.show('draw');
    reply = said.text;
    // What was drawn or shown is seen; only an answer has to be told, and a formula that may mean another molecule.
    if (said.tries.length || said.answers || (desk.now === now && desk.kind === kind) || /formula/.test(said.text)) tellNote(told(said.took, said.text), { tries: said.tries }); else { app.status.ok(said.text.split('. ')[0]); tellNote(said.took); }
    return said;
}
const speak = (sentence) => attempt(() => tell(sentence));
wordsBox(el.words, { suggest: [['Draw', 'caffeine'], ['Draw', 'formula C3H8O'], ['Change', 'put nitro on atom 4'], ['Spectrum', 'carbon nmr of ethyl acetate'], ['Reaction', 'ethanol + acetic acid -> ethyl acetate + water'], ['Reaction', 'vinegar and baking soda'], ['Ask', 'is it soluble in water?'],['Ask', 'where is the ester?']], run: (sentence) => speak(sentence).then((done) => { if (!done) throw new Error('not done'); }) });

// ---- Showing ----

let keeping = 0;
const written = () => JSON.stringify({ chem: 1, sketch: desk.sketch.toJSON(), reaction: desk.now.reaction });
function remember() { prefs.set({ open: written(), file: filed().file || '' }); }
function title() { const { file, saved } = filed(); el.title.textContent = file ? `${file.split(/[\\/]/).pop().replace(/\.\w+$/, '')}${written() !== saved ? ' •' : ''}` : desk.sketch.size ? titleOf().slice(0, 34) : 'New'; }
/** The page, or the start screen in its place. */
function showing(on) { if (el.body.hidden !== on) return; el.body.hidden = !on; el.start.hidden = on; document.body.classList.toggle('empty', !on); }
function state() {
    el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo; el.undo.title = `Undo${desk.canUndo ? `: ${desk.now.said}` : ''} (Ctrl+Z)`;
    const { sketch, reaction, said } = desk.now;
    app.status.ok(upper(said)); showing(true); title();
    clearTimeout(keeping); keeping = setTimeout(remember, 500);
    if (state.sketch !== sketch) { state.sketch = sketch; paper.hover = null; if (byHand) paper.keep(); else paper.fit(); model(); facts(); note(''); paper.refresh(); } else paper.paint();
    if (state.reaction !== reaction) { state.reaction = reaction; el.reacts.value = reaction ? reaction.text : ''; outcome.show(reaction, desk.prep); }
    lower(); lights();
}
/** The model; while a new one is worked out the old one stays, unless the sheet is empty. */
function model() {
    const s = desk.slow, empty = !desk.sketch.size;
    if (empty || s) space.show(empty ? null : s.model);
    if (space.model) space.light(desk.lit);
    el.turning.parentNode.hidden = !space.model;
    el.modelsays.textContent = empty ? '' : !s ? 'Working out its shape…' : !s.model ? 'No model' : s.model.fair ? 'One possible shape' : 'This shape could not be made well';
    el.modelsays.title = !s ? '' : !s.model ? upper(s.modelWhy) : s.model.fair ? 'By usual lengths and angles, not calculated: single bonds may stand turned otherwise' : upper(s.model.why);
}
function facts() { title(); side.show(desk.facts, desk.slow, desk.sketch.size ? desk.sketch.molecule.source : ''); }
/** The tab that is open, and what it holds. */
function lower() {
    const { kind } = desk, react = kind === 'react', spectra = !react && kind !== 'draw';
    if (spectra) looked = kind;
    for (const b of tabs) { b.classList.toggle('active', b.dataset.kind === kind); b.setAttribute('aria-pressed', String(b.dataset.kind === kind)); }
    for (const b of views) b.classList.toggle('active', b.dataset.view === (spectra ? 'spectra' : kind));
    el.reaction.hidden = !react; el.spectrum.hidden = !spectra; el.upper.hidden = el.tools.hidden = el.side.hidden = react;
    // Laid out only now that it is seen, the scheme takes the width there is.
    if (react) { if (lower.kind !== kind) outcome.show(desk.now.reaction, desk.prep); } else if (spectra && (lower.kind !== kind || lower.sketch !== desk.sketch)) { plot.show(desk.facts.spectrum(kind), UNSURE[kind]); lower.sketch = desk.sketch; }
    lower.kind = kind;
}
function lights() { paper.paint(); space.light(desk.lit); plot.paint(); side.light(desk.lit); }

// ---- Controls ----

for (const b of tabs) b.onclick = () => desk.show(b.dataset.kind);
for (const b of views) b.onclick = () => { tellNote(''); desk.show(b.dataset.view === 'spectra' ? looked : b.dataset.view); };
toolButtons(el.tools, paper, { clean: () => { if (desk.sketch.size) attempt(() => desk.draw(desk.sketch.clean(), 'the drawing was laid out anew')); }, mirror: () => { if (desk.sketch.size) desk.draw(desk.sketch.mirror(), 'the drawing was turned over'); }, numbers: (on) => { paper.numbers = on; paper.paint(); } });
paper.choose('single');
el.turning.onchange = () => { space.turning = el.turning.checked; };
const fresh = () => { tellNote(''); desk.begin({}, 'a new sheet'); desk.show('draw'); };
el.fresh.onclick = fresh;
function step(by) { const { said } = desk.now, done = desk.step(by); if (done) tellNote(''); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
el.equation.onsubmit = (e) => { e.preventDefault(); const text = el.reacts.value.trim(); if (text) attempt(() => { const r = desk.now.reaction; desk.react(text, r && r.text === text ? r.given : {}, r && r.text === text ? r.at : 1); tellNote(''); }); };
document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && /^[so]$/i.test(e.key)) { e.preventDefault(); if (/o/i.test(e.key)) choosing(); else if (!el.body.hidden) save(); return; }
    // Fields have keys of their own.
    const at = document.activeElement;
    if (at && (at.tagName === 'TEXTAREA' || (at.tagName === 'INPUT' && at.type === 'text'))) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) { const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0; if (by) { e.preventDefault(); step(by); } return; }
    if (!e.altKey && !el.body.hidden && desk.kind !== 'react' && !document.querySelector('#menu') && paper.key(e)) e.preventDefault();
});

// ---- Files ----

const titleOf = () => { const s = desk.slow; return s && (s.common || s.name) ? called(s.common || s.name) : desk.sketch.size ? desk.sketch.molecule.formula.hill : 'molecule'; };
function load(path) {
    const name = path.split(/[\\/]/).pop();
    tellNote('');
    if (/\.chem$/i.test(path)) opened(fs.readFileSync(path, 'utf8'), name); else desk.begin({ sketch: readMolecule(path) }, `${name} was opened`);
    docs.set(desk.now.doc, { file: path, saved: written() }); recent.add(path); title();
    desk.show(desk.now.reaction && !desk.sketch.size ? 'react' : 'draw');
    return desk.brief();
}
/** A sheet from the text of a .chem file: the drawing and the reaction. */
function opened(text, name) { const o = JSON.parse(text); if (!o || o.chem !== 1) throw new Error(`${name} was not saved here`); desk.begin({ sketch: Sketch.from(o.sketch), reaction: o.reaction }, `${name} was opened`); }
/** Writes the 'molecule', its 'model', the 'spectrum' that is chosen or the 'scheme', in the form its ending says. */
function store(path, what = 'molecule') {
    if (/\.chem$/i.test(path)) fs.writeFileSync(path, written()); else    if (what === 'molecule') writeMolecule(path, desk.sketch, titleOf()); else if (what === 'model') writeModel(path, desk.slow && desk.slow.model, desk.sketch, space, titleOf()); else if (what === 'scheme') { const r = desk.prep && desk.prep.result; if (!r) throw new Error('There is no reaction to save'); if (!outcome.drawing) outcome.show(desk.now.reaction, desk.prep); writeDrawing(path, outcome.drawing, String(r.reaction)); } else if (what === 'spectrum') {
        const kind = looked, r = desk.facts.spectrum(kind);
        if (r.error) throw new Error(r.error);
        writeDrawing(path, drawSpectrum(r.spectrum), `${upper(KIND_NAMES[kind])} spectrum expected of ${titleOf()}, an estimate`);
    } else throw new Error(`What can be saved: 'molecule', 'model', 'spectrum' or 'scheme', not '${what}'`);
    app.status.ok(`Saved ${path}`);
    return path;
}
const saveTo = (kind, ending, name, what) => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync(`${kind}|${ending}`, `${name}.${ending}`)) || []); if (path) store(path.toLowerCase().endsWith(`.${ending}`) ? path : `${path}.${ending}`, what); return path; });
/** Keeps the sheet in a file of its own; a reaction is only held by a .chem file. */
function keep(path) { store(path); docs.set(desk.now.doc, { file: path, saved: written() }); recent.add(path); title(); remember(); }
const fileName = () => titleOf().replace(/[^\w-]+/g, '-').slice(0, 40), saveAs = () => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync('Drawing|chem;mol', `${fileName()}.chem`)) || []); if (path) keep(/\.(?:chem|mol)$/i.test(path) ? path : `${path}.chem`); });
const save = () => { const { file } = filed(); return file && (/\.chem$/i.test(file) || (/\.(?:mol|smi)$/i.test(file) && !desk.now.reaction)) ? attempt(() => keep(file)) : saveAs(); };
const choosing = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Molecule|chem;mol;sdf;smi')) || []); if (path) load(path); });
el.file.onclick = () => {
    const none = el.body.hidden, before = recent.files.filter((f) => none || f !== filed().file).slice(0, 5);
    menu(el.file, [{ title: 'New', run: fresh }, { title: 'Open…', key: 'Ctrl+O', run: choosing }, { title: 'Save', key: 'Ctrl+S', off: none, run: save }, { title: 'Save as…', off: none, run: saveAs }, null, ...samples.map(([title, run]) => ({ title: `Example: ${title}`, run })),
        ...(before.length ? [null] : []), ...before.map((f) => ({ title: f.split(/[\\/]/).pop(), run: () => attempt(() => load(f)) }))]);
};
el.export.onclick = () => {
    const drawn = desk.sketch.size > 0, bad = desk.facts.wrong, name = fileName(), pictures = (what, kind, off, file) => ['PNG', 'SVG', 'PDF'].map((t) => ({ title: `${what} (${t})…`, off, run: () => saveTo(what, t.toLowerCase(), file, kind) }));
    if (desk.kind === 'react') { menu(el.export, pictures('Reaction', 'scheme', !(desk.prep && desk.prep.result), 'reaction')); return; }
    menu(el.export, [...pictures('Drawing', 'molecule', !drawn, name), { title: 'Molfile (MOL)…', off: !drawn, run: () => saveTo('Molfile', 'mol', name) }, { title: 'SMILES (SMI)…', off: !drawn || bad, run: () => saveTo('SMILES', 'smi', name) }, null,
        { title: 'Model picture (PNG)…', off: !(desk.slow && desk.slow.model), run: () => saveTo('Model', 'png', `${name}-model`, 'model') }, { title: 'Model (MOL)…', off: !(desk.slow && desk.slow.model), run: () => saveTo('Model', 'mol', `${name}-model`, 'model') },
        ...(desk.kind === 'draw' ? [] : [null, ...pictures('Spectrum', 'spectrum', !drawn || bad, `${name}-spectrum`)])]);
};

globalThis.chem = agentOf({ desk, tell, load, store, step, light, EXAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__chem = { desk, paper, space, plot, prefs, get reply() { return reply; } };

const sample = (name) => () => { tellNote(''); desk.begin({}, 'a new sheet'); tell(name); desk.show('draw'); };
const samples = [['Aspirin', sample('aspirin')], ['Caffeine', sample('caffeine')], ['Vanillin', sample('vanillin')], ['Making an ester', () => { desk.begin({}, 'a new sheet'); tell('ethanol + acetic acid -> ethyl acetate + water with 10 g ethanol and 10 g acetic acid'); }]];
lower();
// What was there the last time, else where to begin.
try {
    if (!prefs.data.open) throw null;
    const { open, file } = prefs.data;
    opened(open, 'the last drawing');
    if (!desk.sketch.size && !desk.now.reaction) throw null;
    if (file && fs.existsSync(file)) { docs.set(desk.now.doc, { file, saved: /\.chem$/i.test(file) ? fs.readFileSync(file, 'utf8') : written() }); title(); }
    if (!desk.sketch.size) desk.show('react');
} catch {
    showing(false); document.body.classList.add('empty'); el.start.hidden = false;
    startScreen(el.start, { begin: [['Empty sheet', fresh], ['Open…', choosing]], recent: recent.files, open: (path) => attempt(() => load(path)), examples: samples });
}
