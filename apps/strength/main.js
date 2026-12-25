// apps/strength: a part opened or made from its measures, held and loaded by a click, and whether it holds. The part and what
// was found of it are the Desk's (desk.js), the column at the right is panel.js; this file shows the part and hands on what is done.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { ask, menu } from '/lib/kit/float.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { wordsBox } from '/lib/kit/words.js';
import { materialOf } from '/lib/strength/materials.js';
import { colour } from '/lib/strength/study.js';
import { agentOf } from './agent.js';
import { Desk } from './desk.js';
import { drawPanel, MEASURE, NONE, sayMaterial } from './panel.js';
import { report } from './report.js';
import { amountIn, G, MATERIAL_NAMES, shapeIn, SHAPES } from './shapes.js';
import * as say from './tell.js';
import { View } from './view.js';
import { EXAMPLES } from './words.js';

const app = boot({ title: 'Strength' }), fs = require('fs'), files = require('path');
const el = ids('file', 'title', 'new', 'report', 'parts', 'undo', 'redo', 'words', 'note', 'answer', 'modes', 'sides', 'space', 'ask', 'which', 'hold', 'rest', 'free', 'amount', 'unit', 'way', 'working', 'under', 'stretchbox', 'stretch', 'bent', 'true', 'scale', 'side', 'about', 'start');
const SAMPLES = { lid: 'Lid of a sensor case', gear: 'Gear with one tooth pushed', wall: 'Concrete wall of a bungalow' };
/** The shapes to begin with, as the menu calls them. */
const NEW = { shelf: 'Shelf', bracket: 'Shelf bracket', beam: 'Beam', plate: 'Plate', post: 'Leg or post', lever: 'Lever', shaft: 'Shaft' };
const WAYS = { down: [0, 0, -1], up: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], front: [0, -1, 0], back: [0, 1, 0] };
/** What is looked at: `stretch` null for as much bending as is well seen, `which` a natural frequency. */
const look = { mode: 'part', stretch: null, which: 0 };

const desk = new Desk((what) => { if (what === 'state') state(); else if (what === 'found') { if (look.mode === 'part' && desk.now.study && desk.now.study.waits) turn('stress'); else show(); facts(); } else { busy(); if (what === 'busy' && desk.now) facts(); } });
const view = new View(el.space, { pick: picked, moved: () => { el.ask.hidden = true; }, plain: () => turn('part') });

// ---- What is said, and what comes back ----

/** An answer or what went wrong, over the part until something else is done. */
function note(text, bad = false) { el.note.hidden = !text; el.note.classList.toggle('bad', bad); el.answer.textContent = text; }
el.note.querySelector('button').onclick = () => note('');
/** Runs something; what goes wrong is said, not thrown, and gives undefined. */
async function attempt(fn) {
    try { return await fn(); } catch (e) {
        // One thing given up for another needs no words of its own.
        if (e.given) { app.status.ok(e.byHand ? 'Stopped' : ''); return undefined; }
        note(say.cap(String(e.message || e).replace(/^(?:strength|building|bro\.cad): /, '')), true);
        app.status.error(''); show(); facts();
        return undefined;
    }
}
async function tell(sentence) {
    note('');
    const { text, see } = await desk.say(sentence);
    if (see === 'ring') { look.which = Math.max(0, desk.now.ring.modes.findIndex((m) => !m.rigid)); turn('ring'); } else if (see === 'part' || see === 'movement' || see === 'buckle') turn(see); else if (see && desk.now.study) turn('stress');
    note(text); app.status.ok('');
    if (see === 'tries' || see === 'sure') seen(see);
    return text;
}
const seen = (id) => { const at = document.getElementById(id); if (at) at.scrollIntoView({ block: 'nearest' }); };
const words = wordsBox(el.words, { run: (sentence) => attempt(() => tell(sentence)).then((text) => { if (text === undefined) throw new Error('not done'); }) });
/** Studies what stands there after something was done by hand. */
const study = () => { note(''); return desk.ready ? attempt(async () => { const f = await desk.study(); turn('stress'); app.status.ok(''); return f; }) : Promise.resolve(null); };

// ---- Showing ----

let shownKey = null;
function state() {
    const s = desk.now;
    document.body.classList.remove('empty'); el.words.placeholder = 'Say a change or a question';
    el.ask.hidden = true;
    el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo;
    el.undo.title = `Undo${desk.canUndo ? `: ${s.said}` : ''} (Ctrl+Z)`;
    el.title.textContent = titleOf(s);
    words.suggest = suggestions(s);
    const { choices } = desk;
    el.parts.hidden = !choices;
    if (choices && el.parts.dataset.of !== choices.of) { el.parts.dataset.of = choices.of; clear(el.parts); choices.parts.forEach((p, i) => el.parts.append(h('option', { value: String(i) }, p.name))); }
    if (!choices) el.parts.dataset.of = '';
    look.stretch = null;
    // The same part held otherwise is looked at from where one stood; another one from its corner.
    const fresh = !shownKey || !view.body || Math.abs(view.body.span / s.view.span - 1) > 0.02;
    shownKey = s.key;
    view.show(s.view, { holds: s.holds, loads: labelled(s), fresh });
    turn(s.study ? 'stress' : 'part');
    facts();
    app.status.ok('');
    el.about.textContent = `${desk.size()}, ${say.sayMass(s.view.volume * materialOf(s.material).density * 1e-9)}`;
}
const titleOf = (s) => say.cap(s.name.split(', ')[0].replace(/^(?:an?|the) /, ''));
/** What may be said of the part that stands there. */
const suggestions = (s) => [...EXAMPLES.change.filter((t) => s.source.kind === 'shape' || !/thick|rib/.test(t)), ...EXAMPLES.ask, ...EXAMPLES.how, ['A new part', EXAMPLES.parts[0]], ['A new part', EXAMPLES.parts[2]]];
const sayKg = (n) => (n / G >= 1000 ? `${say.three(n / G / 1000)} t` : `${say.three(n / G)} kg`);
const labelled = (s) => s.loads.map((l) => ({ ...l, label: l.gravity ? '' : l.force ? sayKg(Math.hypot(...l.force)) : l.torque !== undefined ? `${say.three(l.torque / 1000)} Nm` : `${say.three(Math.abs(l.pressure))} N/mm²` }));
let clock = 0;
function busy() {
    const [doing, some] = el.working.children;
    el.working.hidden = !desk.busy;
    if (!desk.busy) { clearInterval(clock); clock = 0; return; }
    const last = say.named(desk.some[desk.some.length - 1] || '').replace(/ at \([^)]*\) mm/g, ''), from = performance.now();
    doing.textContent = desk.doing; some.textContent = last;
    // Work that takes long shows that it goes on.
    clearInterval(clock);
    if (!last) clock = setInterval(() => { some.textContent = `${Math.round((performance.now() - from) / 1000)} s`; }, 1000);
}
el.working.querySelector('button').onclick = () => desk.giveUp(true);

/** Turns to 'part', 'stress', 'movement', 'ring' or 'buckle'; what is not known yet is looked for first. */
function turn(mode) {
    const s = desk.now;
    if (!s) return;
    if (mode !== look.mode) { look.mode = mode; look.stretch = null; }
    show();
}
function show() {
    const s = desk.now, f = s && s.study, { mode } = look;
    if (!s) return;
    for (const b of el.modes.querySelectorAll('button')) b.classList.toggle('active', b.dataset.mode === mode);
    const nothing = mode === 'part' || (mode === 'ring' ? !s.ring : mode === 'buckle' ? !(f && f.buckle) : !f);
    el.under.hidden = nothing;
    view.spot = null;
    if (nothing) { view.plain(); return; }
    if (mode === 'ring' || mode === 'buckle') {
        const m = mode === 'ring' ? s.ring.modes[look.which] : null, surface = m ? { ...s.ring.skin, move: m.move } : { ...f.surface, move: f.buckle };
        view.paint(surface, { by: 0.08 * s.view.span, values: far(surface.move), top: 1, swing: true });
        el.stretchbox.hidden = el.true.hidden = true;
        el.bent.textContent = m ? (m.rigid ? 'Moves as a whole: nothing holds it there' : `${say.sayHz(m.frequency)}, slowed down`) : `How it would buckle, at ${say.times(f.buckling)}× its load`;
        scale('still', '', 'moves most');
        return;
    }
    const by = stretch(s), { surface } = f, moves = mode === 'movement', [w] = f.spots;
    view.spot = moves ? { point: f.displacement.at, text: say.sayMove(f.displacement.max) } : w ? { point: w.point, text: `Weakest: ${say.three(w.stress)} N/mm²`, normal: normalAt(surface, w.point) } : null;
    view.paint(surface, { by, values: moves ? far(surface.move) : surface.asked, top: moves ? f.displacement.max || 1 : f.top });
    el.stretchbox.hidden = false; el.true.hidden = by === 1;
    if (document.activeElement !== el.stretch) el.stretch.value = String(Math.log(by) / Math.log(most(s)));
    el.bent.textContent = by === 1 ? 'Bending at actual size' : `Bending shown ${say.three(by)}×`;
    if (moves) scale('0', '', say.sayMove(f.displacement.max)); else scale('0', say.three(f.top / 2), `${say.three(f.top)} N/mm²${f.top === f.material.yield ? (f.material.brittle ? ', breaks' : ', gives') : ''}`);
}
const far = (move) => { const out = new Float32Array(move.length / 3); for (let i = 0; i < out.length; i++) out[i] = Math.hypot(move[3 * i], move[3 * i + 1], move[3 * i + 2]); return out; };
const usual = (s) => Math.max(1, (0.06 * s.view.span) / (s.study.displacement.max || 1)), most = (s) => Math.max(10, 4 * usual(s)), stretch = (s) => look.stretch || usual(s);
function normalAt({ positions: P, normals: N }, p) { let best = Infinity, at = 0; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - p[0], P[i + 1] - p[1], P[i + 2] - p[2]); if (d < best) { best = d; at = i; } } return [N[at], N[at + 1], N[at + 2]]; }
const RAMP = `linear-gradient(90deg, ${Array.from({ length: 11 }, (_, i) => `rgb(${colour(i / 10).map((v) => Math.round(255 * v)).join(', ')})`).join(', ')})`;
function scale(...texts) { clear(el.scale).append(h('i', { style: { background: RAMP } }), ...texts.map((t) => h('span', null, t))); }

/** Turns to a picture, and has what it shows worked out first where it is not known. */
const seek = (mode) => attempt(async () => {
    if (!desk.now) return;
    if (mode !== 'part') {
        desk.need();
        if (mode === 'ring') { if (!desk.now.ring) { await desk.ring(); look.which = Math.max(0, desk.now.ring.modes.findIndex((m) => !m.rigid)); } } else await desk.study();
        if (mode === 'buckle' && !desk.now.study.buckle) { note(say.buckling(desk.now.study)); return; }
        note('');
    }
    turn(mode); facts();
});
el.modes.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) seek(b.dataset.mode); });
el.sides.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && desk.now) { el.ask.hidden = true; view.look(b.dataset.side); } });
el.stretch.oninput = () => { look.stretch = Math.max(1, most(desk.now) ** Number(el.stretch.value)); show(); };
el.true.onclick = () => { look.stretch = 1; el.stretch.value = '0'; show(); };

// ---- A face that was clicked ----

function picked(faces, at) {
    el.ask.hidden = !faces.length || !at;
    if (el.ask.hidden) return;
    const s = desk.now, on = new Set(faces.map((f) => f.id)), known = [...s.holds, ...s.loads].some((e) => (e.faces || []).some((f) => on.has(f.id))), flat = faces.every((f) => f.kind === 'flat' && f.normal.some((v) => Math.abs(v) > 0.999));
    el.which.textContent = say.cap(say.briefly({ faces }));
    el.free.hidden = !known; el.rest.hidden = !flat;
    el.ask.style.left = `${Math.max(8, Math.min(view.width - 400, at[0] + 16))}px`;
    el.ask.style.top = `${Math.max(8, Math.min(view.height - 160, at[1] + 12))}px`;
}
const chosen = () => view.picked.map((id) => desk.now.view.faces.find((f) => f.id === id));
/** What was said of faces before is no longer so. */
const without = (list, faces) => { const on = new Set(faces.map((f) => f.id)); return list.map((e) => (e.faces ? { ...e, faces: e.faces.filter((f) => !on.has(f.id)) } : e)).filter((e) => !e.faces || e.faces.length); };
/** Holds faces, loads them ({ force }, { pressure } or { torque }) or lets them go, and studies it. */
function put(faces, what) {
    const s = desk.now, holds = without(s.holds, faces), loads = without(s.loads, faces);
    if (!faces.length) throw new Error('No face is picked');
    if (what === 'free') desk.change({ holds, loads }, `${say.facesOf({ faces })} was let go`);
    else if (what === 'hold' || what === 'rest') { const e = { faces, ...(what === 'rest' ? { slide: true } : {}) }; desk.change({ holds: [...holds, e], loads }, say.sayHold(e)); } else { const e = { faces, ...what }; desk.change({ holds, loads: [...loads, e] }, `it bears ${say.sayLoad(e)}`); }
    return study();
}
for (const [button, what] of [[el.hold, 'hold'], [el.rest, 'rest'], [el.free, 'free']]) button.onclick = () => attempt(() => put(chosen(), what));
el.ask.onsubmit = (e) => { e.preventDefault(); attempt(() => put(chosen(), loadOf(Number(el.amount.value.replace(',', '.')), el.unit.value, el.way.value, chosen()))); };
function loadOf(n, unit, way, faces) {
    if (!(n > 0)) { el.amount.focus(); throw new Error('How much is the load? Give a number, such as 20.'); }
    if (unit === 'N/mm2') return { pressure: way === 'out' ? -n : n };
    if (unit === 'Nm') { const f = faces.find((k) => k.axis); return { torque: 1000 * n, axis: f ? { origin: f.origin, axis: f.axis } : { origin: faces[0].center, axis: faces[0].normal } }; }
    const size = n * { kg: G, N: 1, kN: 1000 }[unit];
    if (way !== 'in' && way !== 'out') return { force: WAYS[way].map((v) => v * size) };
    if (faces.some((f) => f.kind !== 'flat')) throw new Error('A round face has no single way into it. Choose down, up or a side.');
    return { force: faces[0].normal.map((v) => (way === 'in' ? -v : v) * size) };
}

// ---- The column at the right ----

const numberIn = (text) => Number(String(text).replace(',', '.').replace(/\s*(?:mm|kg|nm)$/i, '').trim() || NaN);
/** What the page's fields and buttons do. */
const act = {
    look: seek, which: (i) => { look.which = i; look.mode = 'ring'; show(); facts(); },
    sure: () => attempt(async () => { note(''); if (!desk.now.settle) await desk.settle(); seen('sure'); }),
    stronger: () => attempt(async () => { note(''); const r = await desk.hold(null); await desk.study(); turn('stress'); note(say.sayHeld(r, r.target)); seen('tries'); }),
    lighter: () => attempt(async () => { note(''); const r = await desk.lighter(), f = await desk.study(); turn('stress'); note(say.sayLighter(r, f)); seen('tries'); }),
    measure: (name, text) => attempt(async () => {
        const v = name in NONE && !text.trim() ? 0 : numberIn(text);
        if (!(v > 0 || (v === 0 && name in NONE))) throw new Error(`${MEASURE[name]} is a number of mm, such as ${desk.now.source.params[name] || 4}.`);
        if (v === desk.now.source.params[name]) { facts(); return; }
        await desk.measures({ [name]: v }); await study();
    }),
    material: (material) => attempt(() => { desk.change({ material }, `it is made of ${material}`); return study(); }),
    target: (target) => attempt(() => { desk.change({ target }, `it is to hold ${target} times over`); return study(); }),
    remove: (name, list, text) => attempt(() => { desk.change({ [name]: list }, `${text}: taken away`); return study(); }),
    amount: (i, text, by) => attempt(() => {
        const n = numberIn(text), { loads } = desk.now;
        if (!(n > 0)) throw new Error('A load is a number, such as 20. To take it away, press × beside it.');
        const next = loads.map((l, k) => { if (k !== i) return l; const f = (n * by) / (l.force ? Math.hypot(...l.force) : Math.abs(l.torque)); return l.force ? { ...l, force: l.force.map((v) => v * f) } : { ...l, torque: l.torque * f }; });
        desk.change({ loads: next, ...desk.kept(next) }, `it bears ${say.sayLoad(next[i])}`);
        return study();
    }),
};
const facts = () => { if (desk.now) drawPanel(el.side, desk, look, act); };

// ---- New parts ----

/** Asks for a shape's measures, what it is made of and what it must bear, and makes it. */
async function fresh(shape) {
    const { params, load, turns } = SHAPES[shape], names = Object.keys(params), usual = turns ? `${load / 1000} Nm` : `${Math.round(load / G)} kg`;
    const read = (got) => Object.fromEntries(names.map((k) => [k, k in NONE && !got[k].trim() ? 0 : numberIn(got[k])]));
    const amount = (text) => amountIn(/^[\d.,\s]+$/.test(text) ? `${numberIn(text)} ${turns ? 'Nm' : 'kg'}` : text);
    const got = await ask(NEW[shape], [
        ...names.map((k) => ({ name: k, label: `${MEASURE[k]}, mm`, kind: 'text', value: params[k] ? String(params[k]) : '', hint: NONE[k] })),
        { name: 'material', label: 'Material', kind: 'choice', choices: MATERIAL_NAMES.map((n) => [n, sayMaterial(n)]), value: SHAPES[shape].material || 'S235' }, { name: 'load', label: turns ? 'Turned by' : 'Load', kind: 'text', value: usual },
    ], 'Create', (v) => {
        const p = read(v), wrong = names.find((k) => !(p[k] > 0 || (p[k] === 0 && k in NONE))), a = amount(v.load);
        if (wrong) return `${MEASURE[wrong]} is a number of mm`;
        if (!a || !!a.torque !== !!turns) return `The load is an amount, such as ${usual}`;
        try { SHAPES[shape].build(p); } catch (e) { return say.cap(e.message.replace(/^bro\.cad: /, '')); }
        return null;
    });
    if (!got) return;
    const a = amount(got.load);
    await attempt(async () => { note(''); desk.choices = null; await desk.openShape({ shape, params: read(got), material: got.material, load: a.torque || a.force }, `${NEW[shape].toLowerCase()} was made`); await study(); });
}
el.new.onclick = () => menu(el.new, [...Object.entries(NEW).map(([shape, title]) => ({ title: `${title}…`, run: () => fresh(shape) })), null, { title: 'From a STEP or STL file…', key: 'Ctrl+O', run: open }]);

// ---- Controls and files ----

function step(by) { const said = by < 0 && desk.now ? desk.now.said : '', done = desk.step(by); if (done) { note(''); app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); if (!desk.now.study || desk.now.study.waits) study(); } return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { el.ask.hidden = true; if (view.picked.length) view.pick([]); return; }
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 's' || key === 'o') { e.preventDefault(); if (key === 's') save(); else open(); return; }
    // A field has an undo of its own.
    if (/^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});

/** Studies a part that was opened, or says what is still wanted of the one at the page. */
const first = () => { if (desk.ready) return study(); note(''); turn('part'); return null; };
/** Opens a saved check, a .step or .stl file, or a house's .json for its walls. */
async function load(path) {
    const name = files.basename(path), ending = name.split('.').pop().toLowerCase();
    if (ending === 'strength') { await desk.reopen(fs.readFileSync(path, 'utf8')); file = path; recent.add(path); await first(); return [desk.now.name]; }
    const parts = await desk.openFile(new Uint8Array(fs.readFileSync(path)), ending, name);
    file = null; recent.add(path);
    await first();
    if (parts.length > 1) note(`${name} has ${parts.length} parts. Choose one at the top.`);
    return parts.map((p) => p.name);
}
/** The shelf bracket that the examples begin with. */
const bracket = async () => { desk.choices = null; await desk.openShape(shapeIn(EXAMPLES.parts[0]), 'a shelf bracket was made'); file = null; await study(); };
async function sample(id) { desk.choices = null; await desk.open({ kind: 'sample', id }, { said: `${SAMPLES[id].toLowerCase()} was opened` }); file = null; await first(); return desk.now.name; }
el.parts.onchange = () => attempt(async () => { await desk.choose(Number(el.parts.value)); await first(); });

const need = () => { if (!desk.now) throw new Error('There is no part yet'); return desk.now; };
/** Where the check was opened from or saved to. */
let file = null;
const recent = recentFiles('strength');
/** Writes the report (.pdf), the check to go on with (.strength) or the part (.step, .stl, .3mf, .obj). */
async function store(path) {
    const s = need(), ending = path.split('.').pop().toLowerCase();
    if (ending === 'strength') { fs.writeFileSync(path, desk.written()); file = path; recent.add(path); } else if (ending === 'pdf') { desk.need(); await desk.study(); report(s, { path, ...(look.stretch ? { by: look.stretch } : {}) }); } else if (['step', 'stl', '3mf', 'obj'].includes(ending)) fs.writeFileSync(path, (await desk.ask('encode', { part: desk.part, format: ending }, 'Writing the part')).contents); else throw new Error(`A .${ending} file cannot be written. Choose .strength, .pdf, .step, .stl, .3mf or .obj.`);
    app.status.ok(`Saved ${path}`);
    return path;
}
const fileName = () => need().name.split(',')[0].replace(/[^\p{L}\p{N} -]+/gu, '').trim().replace(/ +/g, '-').toLowerCase() || 'part';
const chosenPath = (got) => [].concat(got || [])[0];
/** Asks where to, and writes it there. */
const saveAs = (title, endings, usual) => attempt(async () => { need(); const to = chosenPath(await showSaveFileDialogAsync(`${title}|${endings.join(';')}`, usual)); if (to) await store(endings.includes(to.split('.').pop().toLowerCase()) ? to : `${to}.${endings[0]}`); });
const save = () => (file ? attempt(() => store(file)) : saveAs('Strength check', ['strength'], `${fileName()}.strength`));
const open = () => attempt(async () => { const path = chosenPath(await showOpenFileDialogAsync('Part, check or house|strength;step;stp;stl;json')); if (path) await load(path); });
const reportAs = () => saveAs('Report', ['pdf'], `${fileName()}.pdf`);
el.report.onclick = reportAs;
const examples = [['Shelf bracket for 20 kg', () => attempt(bracket)], ...Object.entries(SAMPLES).map(([id, title]) => [title, () => attempt(() => sample(id))])];
el.file.onclick = () => menu(el.file, [
    { title: 'Open…', key: 'Ctrl+O', run: open }, null,
    { title: 'Save', key: 'Ctrl+S', run: save }, { title: 'Save as…', run: () => saveAs('Strength check', ['strength'], `${fileName()}.strength`) }, null,
    { title: 'Export the part…', run: () => saveAs('Part', ['step', 'stl', '3mf', 'obj'], `${fileName()}.step`) }, { title: 'Report as PDF…', run: reportAs }, null,
    ...examples.map(([title, run]) => ({ title: `Example: ${title.toLowerCase()}`, run })),
]);
document.addEventListener('dragover', (e) => { e.preventDefault(); el.space.classList.add('drop'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) el.space.classList.remove('drop'); });
document.addEventListener('drop', (e) => { e.preventDefault(); el.space.classList.remove('drop'); const [f] = e.dataTransfer ? [...e.dataTransfer.files] : []; if (f && f.path) attempt(() => load(f.path)); });

/** Writes what is seen as a PNG. */
function picture(path, options) {
    const { data, width, height } = view.picture(options), rgb = new Uint8Array(width * height * 3);
    for (let i = 0, o = 0; o < rgb.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; }
    bro.image.encodePngFile(path, rgb, width, height, 3);
    return path;
}

globalThis.strength = agentOf({ desk, view, look, tell, turn, show, facts, put, load, sample, store, picture, step, first, EXAMPLES, SAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__strength = { desk, view, look, sample, load, store };

words.suggest = EXAMPLES.parts.map((t) => ['A new part', t]);
startScreen(el.start, { begin: [...Object.entries(NEW).map(([shape, title]) => [title, () => fresh(shape)]), ['Open…', open]], recent: recent.files, open: (path) => attempt(() => load(path)), examples });
