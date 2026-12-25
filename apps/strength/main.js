// apps/strength: a part opened or said in words, held and loaded by a click or a sentence, and whether it holds. The part and
// what was found of it are the Desk's (desk.js); this file shows them and hands on what is done.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { colour } from '/lib/strength/study.js';
import { agentOf } from './agent.js';
import { Desk } from './desk.js';
import { report } from './report.js';
import { G, MATERIAL_NAMES } from './shapes.js';
import * as say from './tell.js';
import { View } from './view.js';
import { EXAMPLES } from './words.js';

const app = boot({ title: 'Strength' }), fs = require('fs');
const el = ids('open', 'samples', 'parts', 'undo', 'redo', 'lighter', 'stronger', 'report', 'save', 'say', 'words', 'log', 'modes', 'sides', 'space', 'ask', 'which', 'hold', 'rest', 'free', 'amount', 'unit', 'way', 'working', 'under', 'stretchbox', 'stretch', 'bent', 'true', 'scale', 'side', 'about');
const SAMPLES = { lid: 'The lid of a sensor case', gear: 'A gear, one tooth pushed', wall: 'A wall of a bungalow, in concrete' };
const WAYS = { down: [0, 0, -1], up: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], front: [0, -1, 0], back: [0, 1, 0] };
/** What is looked at: `stretch` null for as much bending as is well seen, `which` a natural frequency. */
const look = { mode: 'part', stretch: null, which: 0 };

const desk = new Desk((what) => { if (what === 'state') state(); else if (what === 'found') { if (look.mode === 'part' && desk.now.study && desk.now.study.waits) turn('stress'); else show(); facts(); } else busy(); });
const view = new View(el.space, { pick: picked, moved: () => { el.ask.hidden = true; }, plain: () => turn('part') });

// ---- What is said, and what comes back ----

function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn, box) {
    try { return await fn(); } catch (e) {
        const text = say.cap(String(e.message || e).replace(/^(?:strength|building|bro\.cad): /, ''));
        // One thing given up for another needs no words of its own.
        if (e.given) { app.status.ok('Given up'); if (box) line('hint', 'Given up.', box); return undefined; }
        line('bad', text, box); app.status.error(text); show();
        return undefined;
    }
}
async function tell(sentence, box = talk()) {
    line('me', sentence, box);
    const { text, see } = await desk.say(sentence);
    line('reply', text, box);
    app.status.ok(text.split('\n')[0]);
    if (see === 'ring') { look.which = Math.max(0, desk.now.ring.modes.findIndex((m) => !m.rigid)); turn('ring'); } else if (see === 'part' || see === 'movement' || see === 'buckle') turn(see); else if (see && desk.now.study) turn('stress');
    if (see === 'tries' || see === 'sure') { const at = document.getElementById(see); if (at) at.scrollIntoView({ block: 'nearest' }); }
    return text;
}
const speak = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
el.say.onsubmit = (e) => { e.preventDefault(); const sentence = el.words.value.trim(); if (!sentence) return; el.words.value = ''; speak(sentence); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });
el.words.placeholder = 'A part: "a shelf bracket for 20 kg, 3 mm steel". A change: "make it hold 40 kg". A question: "how sure is that?"';
function hints(list, box) { line('hint', 'For example:', box); for (const t of list) box.append(h('button.try', { type: 'button', onclick: () => speak(t) }, t)); }
/** Studies what stands there after something was done by hand. */
const study = () => (desk.ready ? attempt(async () => { const f = await desk.study(); turn('stress'); app.status.ok(say.verdict(f)); return f; }) : Promise.resolve(null));

// ---- Showing ----

let shownKey = null;
function state() {
    const s = desk.now;
    el.ask.hidden = true;
    el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo;
    el.undo.title = desk.canUndo ? `Undo: ${s.said}` : '';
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
    el.about.textContent = `${s.name}, ${desk.size()}`;
}
const labelled = (s) => s.loads.map((l) => ({ ...l, label: l.gravity ? '' : l.force ? say.sayForce(Math.hypot(...l.force)).split(',')[0] : l.torque !== undefined ? `${say.three(l.torque / 1000)} Nm` : `${say.three(Math.abs(l.pressure))} N/mm2` }));
function busy() {
    const [words, some] = el.working.children;
    el.working.hidden = !desk.busy;
    words.textContent = desk.doing ? `${desk.doing}...` : '';
    some.textContent = desk.some.length ? desk.some[desk.some.length - 1] : '';
    if (desk.busy) app.status.busy(`${desk.doing}...`);
}
el.working.querySelector('button').onclick = () => desk.giveUp();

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
        el.bent.textContent = m ? `${m.rigid ? 'It moves as a whole' : `${say.sayHz(m.frequency)}, shown slowly`}; how far it goes depends on what shakes it` : `The way it gives at ${say.times(f.buckling)} times its load; the size is only drawn`;
        scale('still', '', 'moves the most');
        return;
    }
    const by = stretch(s), { surface } = f, moves = mode === 'movement', [w] = f.spots;
    view.spot = moves ? { point: f.displacement.at, text: say.sayMove(f.displacement.max) } : w ? { point: w.point, text: `${say.three(w.stress)} N/mm2`, normal: normalAt(surface, w.point) } : null;
    view.paint(surface, { by, values: moves ? far(surface.move) : surface.asked, top: moves ? f.displacement.max || 1 : f.top });
    el.stretchbox.hidden = el.true.hidden = false;
    if (document.activeElement !== el.stretch) el.stretch.value = String(Math.log(by) / Math.log(most(s)));
    el.bent.textContent = by === 1 ? 'Drawn bent as far as it bends' : `Drawn bent ${say.three(by)} times as far as it bends`;
    if (moves) scale('0', '', say.sayMove(f.displacement.max)); else scale('0', say.three(f.top / 2), `${say.three(f.top)} N/mm2${f.top === f.material.yield ? (f.material.brittle ? ', breaks' : ', bends for good') : ''}`);
}
const far = (move) => { const out = new Float32Array(move.length / 3); for (let i = 0; i < out.length; i++) out[i] = Math.hypot(move[3 * i], move[3 * i + 1], move[3 * i + 2]); return out; };
const usual = (s) => Math.max(1, (0.06 * s.view.span) / (s.study.displacement.max || 1)), most = (s) => Math.max(10, 4 * usual(s)), stretch = (s) => look.stretch || usual(s);
function normalAt({ positions: P, normals: N }, p) { let best = Infinity, at = 0; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - p[0], P[i + 1] - p[1], P[i + 2] - p[2]); if (d < best) { best = d; at = i; } } return [N[at], N[at + 1], N[at + 2]]; }
const RAMP = `linear-gradient(90deg, ${Array.from({ length: 11 }, (_, i) => `rgb(${colour(i / 10).map((v) => Math.round(255 * v)).join(', ')})`).join(', ')})`;
function scale(...texts) { clear(el.scale).append(h('i', { style: { background: RAMP } }), ...texts.map((t) => h('span', null, t))); }

el.modes.addEventListener('click', (e) => {
    const b = e.target.closest('button'), mode = b && b.dataset.mode;
    if (!mode || !desk.now) return;
    if (mode === 'ring' && !desk.now.ring) speak('how does it swing?');
    else if (mode === 'buckle' && !(desk.now.study && desk.now.study.buckle)) speak('does it buckle?');
    else if (mode !== 'part' && !desk.now.study) attempt(async () => { desk.need(); await desk.study(); turn(mode); });
    else turn(mode);
});
el.sides.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && desk.now) { el.ask.hidden = true; view.look(b.dataset.side); } });
el.stretch.oninput = () => { look.stretch = Math.max(1, most(desk.now) ** Number(el.stretch.value)); show(); };
el.true.onclick = () => { look.stretch = 1; el.stretch.value = '0'; show(); };

// ---- A face that was clicked ----

function picked(faces, at) {
    el.ask.hidden = !faces.length || !at;
    if (el.ask.hidden) return;
    const s = desk.now, on = new Set(faces.map((f) => f.id)), known = [...s.holds, ...s.loads].some((e) => (e.faces || []).some((f) => on.has(f.id))), flat = faces.every((f) => f.kind === 'flat' && f.normal.some((v) => Math.abs(v) > 0.999));
    el.which.textContent = say.cap(say.facesOf({ faces }));
    el.free.hidden = !known; el.rest.hidden = !flat;
    el.ask.style.left = `${Math.max(8, Math.min(view.width - 348, at[0] + 16))}px`;
    el.ask.style.top = `${Math.max(8, Math.min(view.height - 150, at[1] + 12))}px`;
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
    if (!(n > 0)) throw new Error('Say how much, as 20');
    if (unit === 'N/mm2') return { pressure: way === 'out' ? -n : n };
    if (unit === 'Nm') { const f = faces.find((k) => k.axis); return { torque: 1000 * n, axis: f ? { origin: f.origin, axis: f.axis } : { origin: faces[0].center, axis: faces[0].normal } }; }
    const size = n * { kg: G, N: 1, kN: 1000 }[unit];
    if (way !== 'in' && way !== 'out') return { force: WAYS[way].map((v) => v * size) };
    if (faces.some((f) => f.kind !== 'flat')) throw new Error('Into or out of a round face goes no one way; choose down, up or a side');
    return { force: faces[0].normal.map((v) => (way === 'in' ? -v : v) * size) };
}

// ---- What was found ----

const HOLDS = { ok: '', short: 'short', bad: 'bad' };
function facts() {
    const s = desk.now, f = s.study, box = clear(el.side), put = (...kids) => box.append(...kids.filter(Boolean)), rows = (head, list, kind = () => '') => h('table', null, h('tr', null, ...head.map((t) => h('th', null, t))), ...list.map((r, i) => h('tr', { class: kind(i) }, ...r.map((t) => h('td', null, t)))));
    if (f) {
        const least = Math.min(f.safety ?? Infinity, f.buckling ?? Infinity);
        put(h('p.verdict', { class: HOLDS[least < 1 ? 'bad' : least < f.target ? 'short' : 'ok'] }, say.verdict(f)), h('p#weakest', null, say.weakest(f)), h('p', null, say.movement(f)), h('p', null, say.buckling(f)), !f.waits && !f.ok && say.mending(f, s.source) ? h('p#mending', null, say.mending(f, s.source)) : null);
    } else put(h('p.quiet', { style: { marginTop: '12px' } }, desk.missing() || (desk.busy ? 'It is being loaded.' : 'It was not looked at yet.')));

    put(h('h2', null, 'Held and loaded'));
    for (const [list, name, text] of [[s.holds, 'holds', say.sayHold], [s.loads, 'loads', say.sayLoad]]) list.forEach((e, i) => put(h(name === 'loads' ? 'div.entry.load' : 'div.entry', null, h('i'), h('span', null, say.cap(text(e))), h('button', { type: 'button', onclick: () => attempt(() => { desk.change({ [name]: list.filter((_, k) => k !== i) }, `${text(e)}: taken away`); return study(); }) }, 'Remove'))));
    const material = h('select', { id: 'material', onchange: (e) => attempt(() => { desk.change({ material: e.target.value }, `it is made of ${e.target.value}`); return study(); }) }, ...[...(typeof s.material === 'string' ? [] : [s.material.name]), ...MATERIAL_NAMES].map((n) => h('option', { value: n }, n))), target = h('select', { id: 'target', onchange: (e) => attempt(() => { desk.change({ target: Number(e.target.value) }, `it is to hold ${e.target.value} times over`); return study(); }) }, ...[...new Set([1, 1.5, 2, 3, 4, 5, s.target])].sort((a, b) => a - b).map((n) => h('option', { value: String(n) }, `${n} times over`)));
    material.value = typeof s.material === 'string' ? s.material : s.material.name; target.value = String(s.target);
    put(h('div.choose', null, h('label', null, 'Made of', material), h('label', null, 'It is to hold', target)));

    const { tries } = s;
    if (tries && tries.kind === 'hold' && tries.ways.length) {
        const row = (w, name) => [name, say.sayMass(w.mass), say.times(Math.min(w.safety ?? Infinity, w.buckling ?? Infinity)), say.three(w.move)];
        put(h('h2#tries', null, tries.amount ? `Ways to hold ${tries.amount}` : 'Ways to make it hold'), rows(['', 'Mass', 'Times over', 'Moves, mm'], [row(tries.now, 'As it was'), ...tries.ways.map((w) => row(w, say.kindOf(w)))], (i) => (i && i - 1 === tries.best ? 'best' : i && tries.ways[i - 1].ok ? '' : 'no')), h('p.quiet', null, tries.best < 0 ? 'None of them does it.' : 'The green one was taken, the lightest that holds.'));
    } else if (tries && tries.kind === 'lighter') {
        const row = (w, name) => [name, say.sayMass(w.mass), say.times(Math.min(w.safety ?? Infinity, w.buckling ?? Infinity)), say.three(w.move)];
        put(h('h2#tries', null, 'What was left out'), rows(['', 'Mass', 'Times over', 'Moves, mm'], [row(tries.before, 'Before'), ...(tries.changes.length ? [row(tries.after, 'After')] : [])], (i) => (i ? 'best' : '')), ...tries.changes.map((c) => h('p', null, `${say.cap(c.text)}. ${say.three(c.grams)} g.`)), h('p.quiet', null, tries.changes.length ? `${tries.tried.length} cuts were tried.` : tries.text.split('\n')[0]));
    }
    if (f && !f.waits) {
        put(h('h2#sure', null, 'How sure it is'));
        if (s.settle) put(rows(['Elements', 'How many', 'Times over', 'Moves, mm'], s.settle.rows.map((r) => [`${say.three(r.size)} mm`, say.three(r.elements), r.safety === null ? '' : say.three(r.safety), say.three(r.move)]), (i) => (s.settle.settled && i === s.settle.rows.length - 1 ? 'best' : '')));
        put(h('p', null, say.certainty(f, s.settle)));
        if (!s.settle) put(h('button#refine', { type: 'button', onclick: () => speak('how sure is that?') }, 'Refine until it settles'));
    }
    put(h('h2', null, 'How it swings'));
    if (s.ring) put(h('div.modes', null, ...s.ring.modes.map((m, i) => h('button', { type: 'button', class: look.mode === 'ring' && look.which === i ? 'active' : '', onclick: () => { look.which = i; look.mode = 'ring'; show(); facts(); } }, m.rigid ? 'free' : say.sayHz(m.frequency)))), h('p.quiet', null, s.ring.change === null ? 'How sure the first one is could not be told.' : `Larger elements put the first one ${(100 * s.ring.change).toFixed(1)} % off.`));
    else put(h('button#swing', { type: 'button', onclick: () => speak('how does it swing?') }, 'Find its natural frequencies'));
}

// ---- Controls and files ----

function step(by) { const said = by < 0 && desk.now ? desk.now.said : '', done = desk.step(by); if (done) { app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); if (!desk.now.study || desk.now.study.waits) study(); } return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { el.ask.hidden = true; if (view.picked.length) view.pick([]); return; }
    if (!(e.ctrlKey || e.metaKey) || /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
el.lighter.onclick = () => speak('make it lighter');
el.stronger.onclick = () => speak('make it hold');

const first = (f) => { if (desk.ready) return study(); line('reply', `${say.cap(f)}: ${desk.size()}. ${desk.missing()}`); app.status.ok(desk.missing()); return null; };
/** Opens a .step or .stl file, or a house's .json for its walls. */
async function load(path) {
    const name = path.split(/[\\/]/).pop(), ending = name.split('.').pop().toLowerCase(), parts = await desk.openFile(new Uint8Array(fs.readFileSync(path)), ending, name);
    if (parts.length > 1) line('hint', `${name} holds ${parts.length} parts; choose another one at the top.`);
    await first(desk.now.name);
    return parts.map((p) => p.name);
}
async function sample(id) { desk.choices = null; await desk.open({ kind: 'sample', id }, { said: `${SAMPLES[id][0].toLowerCase()}${SAMPLES[id].slice(1)} was opened` }); await first(desk.now.name); return desk.now.name; }
for (const [id, name] of Object.entries(SAMPLES)) el.samples.append(h('option', { value: id }, name));
for (const t of EXAMPLES.parts) el.samples.append(h('option', { value: t }, say.cap(t)));
el.samples.onchange = () => { const v = el.samples.value; el.samples.value = ''; if (SAMPLES[v]) attempt(() => sample(v)); else if (v) speak(v); };
el.parts.onchange = () => attempt(async () => { await desk.choose(Number(el.parts.value)); await first(desk.now.name); });

const need = () => { if (!desk.now) throw new Error('There is no part yet'); return desk.now; };
/** Writes the report (.pdf) or the part (.step, .stl, .3mf, .obj). */
async function store(path) {
    const s = need(), ending = path.split('.').pop().toLowerCase();
    if (ending === 'pdf') { desk.need(); await desk.study(); report(s, { path, ...(look.stretch ? { by: look.stretch } : {}) }); } else if (['step', 'stl', '3mf', 'obj'].includes(ending)) fs.writeFileSync(path, (await desk.ask('encode', { part: desk.part, format: ending }, 'The part is being written')).contents); else throw new Error(`A .${ending} file is not written here; .pdf, .step, .stl, .3mf and .obj are`);
    app.status.ok(`Saved ${path}`);
    return path;
}
const fileName = () => need().name.split(',')[0].replace(/[^\p{L}\p{N} -]+/gu, '').trim().replace(/ +/g, '-').toLowerCase() || 'part';
el.open.onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Part or house|step;stp;stl;json')) || []); if (path) await load(path); });
el.save.onclick = () => attempt(async () => { need(); const [path] = [].concat((await showSaveFileDialogAsync('Part|step;stl;3mf;obj', `${fileName()}.step`)) || []); if (path) await store(path); });
el.report.onclick = () => attempt(async () => { need(); const [path] = [].concat((await showSaveFileDialogAsync('Report|pdf', `${fileName()}.pdf`)) || []); if (path) await store(/\.pdf$/i.test(path) ? path : `${path}.pdf`); });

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

const opening = line('hint', 'Open a STEP or STL file, or say what part you mean.').parentNode;
hints([EXAMPLES.parts[2], EXAMPLES.parts[3], EXAMPLES.change[0], EXAMPLES.change[1], EXAMPLES.ask[2]], opening);
speak(EXAMPLES.parts[0]);
