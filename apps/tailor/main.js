// apps/tailor: a garment said in words or taken from the list, worn by a figure of the measures given; its pattern dragged,
// its cloth chosen and laid, its steps in order. The garment and its history are the Desk's (desk.js); this file shows them.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { BLOCKS, MEASURES } from '/lib/tailor/index.js';
import { cm } from '/lib/tailor/curve.js';
import { CLOTHES } from '/lib/tailor/examples/clothes.js';
import { hours } from '/lib/tailor/guide.js';
import { agentOf } from './agent.js';
import { ClothView } from './cloth.js';
import { Desk, garmentOf, plainOf } from './desk.js';
import { PatternView, plain } from './pattern.js';
import { clothOf, CLOTHS, COLOURS, lookOf, PRINTS, tileOf } from './prints.js';
import { Space } from './space.js';
import { EXAMPLES } from './words.js';

const app = boot({ title: 'Tailor' }), fs = require('fs');
const el = ids('open', 'samples', 'undo', 'redo', 'paper', 'pdf', 'svg', 'dxf', 'save', 'say', 'words', 'log', 'measures', 'tabs', 'lays', 'amount', 'cloths', 'prints', 'colours', 'colour', 'whole', 'pattern', 'cloth', 'sewing', 'strain', 'scale', 'turning', 'space', 'wait', 'found', 'point');
let tab = 'pattern', all = false;

const desk = new Desk((what) => { if (what === 'state') show(); else if (what === 'hung') { dress(); waits(); } else waits(); });
const pattern = new PatternView(el.pattern, {
    commit: (garment, said) => attempt(() => told(desk.take(garment, said))),
    follow: (garment) => desk.hang(garment || desk.garment, !!garment),
    note: (text) => { el.point.textContent = text; },
});
const cloth = new ClothView(el.cloth), space = new Space(el.space);

// ---- What is said, and what comes back ----

function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
function attempt(fn, box) {
    const bad = (e) => { const text = plain(e); line('bad', text, box); app.status.error(text); if (desk.garment) show(); };
    try { const r = fn(); return r && r.then ? r.catch(bad) : r; } catch (e) { bad(e); return undefined; }
}
function told({ said, more }) { const text = [`${said[0].toUpperCase()}${said.slice(1)}.`, ...more].join('\n'); line('reply', text); app.status.ok(text.split('\n')[0]); return text; }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be. */
function tell(sentence, box = talk()) { line('me', sentence, box); const reply = desk.say(sentence); line('reply', reply, box); app.status.ok(reply.split('\n')[0]); return reply; }
const say = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
el.say.onsubmit = (e) => { e.preventDefault(); const s = el.words.value.trim(); if (!s) return; el.words.value = ''; say(s); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });
el.words.placeholder = 'Say what it is to be, with waist / hip: "a half-circle skirt for 68 / 96"; or a change: "5 cm longer"';

// ---- Showing ----

function show() {
    const g = desk.garment;
    if (!g) return;
    pattern.show(g);
    cloth.show(g);
    el.undo.disabled = !desk.canUndo;
    el.redo.disabled = !desk.canRedo;
    el.undo.title = desk.canUndo ? `Undo: ${desk.now.said}` : '';
    el.amount.textContent = `${(g.lay.buy / 100).toFixed(1)} m of ${g.pattern.fabric.name}, ${cm(g.lay.fabric.width)} cm wide`;
    const list = g.problems;
    clear(el.whole).append(...list.map((s) => h('p', null, `${s}.`)));
    el.whole.hidden = !list.length;
    looks(); measures(); turnTo(tab); waits();
    // Another print is worn at once; another cut when it has been hung.
    if (desk.hung && desk.hung.garment.plan.block === g.plan.block) dress();
}
/** Shows one of the three: 'pattern', 'cloth' or 'sewing'. */
function turnTo(name) {
    tab = name;
    for (const b of el.tabs.querySelectorAll('button')) b.classList.toggle('active', b.dataset.tab === tab);
    for (const n of ['pattern', 'cloth', 'sewing']) el[n].hidden = n !== tab;
    const g = desk.garment, names = g ? Object.keys(g.lays) : [];
    el.lays.hidden = tab !== 'cloth' || names.length < 2;
    clear(el.lays).append(...names.map((n) => h('button', { type: 'button', class: n === cloth.which ? 'active' : '', onclick: () => { cloth.show(g, n); turnTo('cloth'); } }, n === 'main' ? g.pattern.fabric.name : n)));
    if (!g) return;
    if (tab === 'pattern') pattern.draw(); else if (tab === 'cloth') cloth.draw(); else sewing(g);
}
el.tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) turnTo(b.dataset.tab); });
function sewing(g) {
    if (sewing.of === g) return;
    sewing.of = g;
    const { cutting, sewing: long } = g.time, box = clear(el.sewing);
    box.scrollTop = 0;
    box.append(h('h2', null, 'To buy'), h('ul', null, ...g.shopping.map((s) => h('li', null, s))), h('h2', null, `Sewing, about ${hours(long)} after ${hours(cutting)} of cutting out`));
    g.pattern.steps.forEach((s, i) => { const d = h('div.drawing'); d.innerHTML = g.step(i + 1); box.append(h('div.step', null, h('b', null, `${i + 1}. ${s.id[0].toUpperCase()}${s.id.slice(1)}`, h('span', null, hours(s.minutes))), h('p', null, s.text), d)); });
    if (g.pattern.notes.length) box.append(h('h2', null, 'Good to know'), h('ul', null, ...g.pattern.notes.map((s) => h('li', null, s))));
}

// ---- Cloth and print ----

for (const n of CLOTHS) el.cloths.append(h('option', { value: n }, n));
el.cloths.onchange = () => attempt(() => told(desk.look({ cloth: el.cloths.value })));
for (const n of Object.keys(PRINTS)) el.prints.append(h('button', { type: 'button', title: n, 'aria-label': n, dataset: { print: n }, onclick: () => attempt(() => told(desk.look({ print: n }))) }, h('canvas', { width: 48, height: 48 })));
for (const [n, c] of Object.entries(COLOURS)) el.colours.append(h('button', { type: 'button', title: n, 'aria-label': n, dataset: { colour: c }, style: { background: c }, onclick: () => attempt(() => told(desk.look({ color: c }))) }));
el.colour.onchange = () => attempt(() => told(desk.look({ color: el.colour.value })));
function looks() {
    const f = lookOf(desk.garment.plan.fabric);
    el.cloths.value = f.name;
    el.colour.value = f.color;
    for (const b of el.prints.querySelectorAll('button')) {
        const c = b.firstChild.getContext('2d'), t = tileOf(clothOf('linen', { color: f.color, print: b.dataset.print }));
        b.classList.toggle('active', b.dataset.print === f.print);
        c.fillStyle = f.color;
        c.fillRect(0, 0, 48, 48);
        // One and a half repeats of it, whatever its size.
        if (t) for (const x of [-24, 8, 40]) for (const y of [-24, 8, 40]) c.drawImage(t.canvas, x, y, 32, 32);
    }
    for (const b of el.colours.querySelectorAll('button')) b.classList.toggle('active', b.dataset.colour === f.color);
}

// ---- Measures ----

const NAMES = { upperArm: 'upper arm', hipDepth: 'waist to hip', scye: 'nape to armpit', back: 'nape to waist', across: 'across the back', outseam: 'waist to floor', inseam: 'inside leg', kneeHeight: 'floor to knee' };
const SIZES = { woman: [34, 36, 38, 40, 42, 44, 46, 48, 50], man: [44, 46, 48, 50, 52, 54, 56, 58, 60], child: [68, 80, 92, 104, 116, 128, 140, 152] };
function measures() {
    const g = desk.garment, b = g.body, box = clear(el.measures), o = g.plan.options;
    const field = (name, value, { guess = '', title = '', clearing = false, step = 1 }, take) => h('label', { class: guess ? 'guess' : '', title: guess ? `${title}; ${guess}` : title }, h('span', null, name), h('input', { type: 'number', step: String(step), value: cm(value), 'aria-label': name, onchange: (e) => { const s = e.target.value.trim(), v = Number(s); if (s === '' && clearing) take(null); else if (s !== '' && v >= 0) take(v); else e.target.value = cm(value); } }));
    if (b) {
        const main = ['height', 'chest', 'waist', 'hip'], shown = all ? Object.keys(MEASURES) : Object.keys(MEASURES).filter((n) => main.includes(n) || b.from[n] === 'given' || g.pattern.girths.some((k) => k.what === n));
        const kind = h('select', { 'aria-label': 'For whom', onchange: (e) => attempt(() => { const k = e.target.value; told(desk.wear(k === 'child' ? { kind: k, height: 116, name: 'size 116' } : { kind: k, name: '', ...(k === 'man' ? { height: 178, chest: 100, waist: 88 } : { height: 168, chest: 92, waist: 76, hip: 100 }) })); }) }, ...['woman', 'man', 'child'].map((k) => h('option', { value: k }, k)));
        const size = h('select', { 'aria-label': 'A size', onchange: (e) => { if (e.target.value) attempt(() => tell(`size ${e.target.value}`)); } }, h('option', { value: '' }, 'size'), ...SIZES[b.kind].map((n) => h('option', { value: String(n) }, String(n))));
        kind.value = b.kind;
        size.value = (/^size (\d+)$/.exec(b.name) || [])[1] || '';
        box.append(h('div.head', null, h('b', null, 'Measures, cm'), kind, size), h('div.fields', null, ...shown.map((n) => field(NAMES[n] || n, b[n], { title: MEASURES[n], guess: b.from[n] === 'given' ? '' : `worked out ${b.from[n]}`, clearing: true }, (v) => attempt(() => told(desk.measure({ [n]: v })))))), h('button', { type: 'button', onclick: () => { all = !all; measures(); } }, all ? 'Fewer' : 'All measures'));
    }
    const fits = b ? h('select', { 'aria-label': 'How it sits', onchange: (e) => attempt(() => told(desk.set({ fit: e.target.value }))) }, ...['close', 'easy', 'loose'].map((k) => h('option', { value: k }, k))) : null;
    if (fits) fits.value = g.plan.fit;
    box.append(h('div.head', null, h('b', null, `The ${g.plan.block}, cm`), ...(fits ? [fits] : [])), h('div.fields', null, ...Object.entries(o).filter(([, v]) => typeof v === 'number').map(([n, v]) => field(n, v, { step: n === 'fullness' ? 0.5 : 1 }, (x) => attempt(() => told(desk.set({ [n]: x })))))));
}

// ---- On the figure ----

function dress() { const { hung } = desk; if (hung) space.show(hung.solid, desk.garment.plan.fabric, `${hung.garment.plan.block} ${hung.garment.plan.options.shape || ''} ${hung.garment.body ? hung.garment.body.kind : ''}`); }
function waits() {
    const { hung, garment: g } = desk, there = hung && hung.garment.plan.block === g?.plan.block, box = clear(el.found);
    el.wait.hidden = !desk.busy || (there && desk.running?.quick);
    el.wait.textContent = there ? 'Hanging it anew...' : 'Sewing it together...';
    if (desk.trouble) box.append(h('p.bad', null, `It could not be hung: ${plain(desk.trouble)}`));
    if (!there || !hung.report || !g.body) return;
    const room = g.pattern.girths.map((k) => `${NAMES[k.where] || k.where} ${cm(k.garment - k.body)}`).join(', ');
    for (const s of hung.report.words) box.append(h('p.bad', null, `${s}.`));
    if (!hung.report.words.length) box.append(h('p', null, 'It neither pulls nor sags.'));
    if (room) box.append(h('p.dim', null, `Room in cm: ${room}`));
}
el.strain.onchange = () => { space.setStrain(el.strain.checked); el.scale.hidden = !el.strain.checked; };
el.turning.onchange = () => { space.turning = el.turning.checked; };

// ---- Controls and files ----

function step(by) { if (pattern.pulling) return false; const said = by < 0 ? desk.now.said : '', done = desk.step(by); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    // Fields have an undo of their own.
    if (!(e.ctrlKey || e.metaKey) || /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
/** A garment of the list: a pattern as it is when nothing is said, or an example with its own body. */
function pick(name) {
    if (BLOCKS[name]) return told(desk.make(name));
    const g = Object.values(CLOTHES).map((f) => f()).find((k) => k.name === name);
    if (!g) throw new Error(`There is no garment "${name}"; there are ${Object.keys(BLOCKS).join(', ')}`);
    return told(desk.take(garmentOf(plainOf(g)), g.name));
}
{
    const group = (label, names) => h('optgroup', { label }, ...names.map((n) => h('option', { value: n }, n)));
    el.samples.append(group('Patterns', Object.keys(BLOCKS)), group('Examples', ['Kitchen apron', 'Circle skirt', 'Climbing trousers', 'Striped shirt', 'Chinos', 'Lined jacket', 'Summer dress']));
}
el.samples.onchange = () => { const name = el.samples.value; el.samples.value = ''; if (name) attempt(() => pick(name)); };

function load(path) {
    let json;
    try { json = JSON.parse(fs.readFileSync(path, 'utf8')); } catch (e) { throw new Error(`${path} cannot be read: ${e.message}`); }
    desk.take(garmentOf(json.garment), `opened ${path.split(/[\\/]/).pop()}`);
    app.status.ok(`Opened ${path}`);
}
/** Writes the pattern (.pdf in its true size on `paper`, .svg, .dxf), the booklet (.html) or the garment (.json). */
function store(path, { paper = el.paper.value } = {}) {
    const g = desk.need(), ending = path.split('.').pop().toLowerCase(), text = { json: () => JSON.stringify({ garment: plainOf(g) }, null, 1), svg: () => g.svg(), dxf: () => g.dxf(), html: () => `<!DOCTYPE html><meta charset="utf-8"><title>${g.name}</title>${g.booklet()}` };
    if (ending === 'pdf') g.pdf({ paper, path }); else if (text[ending]) fs.writeFileSync(path, text[ending]()); else throw new Error(`A garment is written as .pdf, .svg, .dxf, .html or .json, not .${ending}`);
    app.status.ok(`Saved ${path}`);
    return path;
}
el.open.onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Garment|json')) || []); if (path) load(path); });
const fileName = () => desk.garment.name.replace(/[^\w -]+/g, '').trim().replace(/ +/g, '-').toLowerCase() || 'garment';
const ask = (what, ending, kinds = ending) => attempt(async () => { desk.need(); const [path] = [].concat((await showSaveFileDialogAsync(`${what}|${kinds}`, `${fileName()}.${ending}`)) || []); if (path) store(/\.\w+$/.test(path) ? path : `${path}.${ending}`); });
el.pdf.onclick = () => ask('Pattern', 'pdf');
el.svg.onclick = () => ask('Pattern', 'svg');
el.dxf.onclick = () => ask('Pattern', 'dxf');
el.save.onclick = () => ask('Garment, pattern or booklet', 'json', 'json;pdf;svg;dxf;html');

globalThis.tailor = agentOf({ desk, space, pattern, tell, told, pick, step, load, store, turnTo, el, EXAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__tailor = { desk, pattern, cloth, space, pick, load, store, turnTo };

attempt(() => desk.say(EXAMPLES.make[0]));
const first = line('reply', 'This is an example. Say what you want to make and for whom, choose a garment above, or drag the seams of this one.').parentNode;
line('hint', 'For example:', first);
for (const t of [EXAMPLES.make[1], EXAMPLES.change[0], EXAMPLES.change[3], EXAMPLES.ask[1]]) first.append(h('button.try', { type: 'button', onclick: () => say(t) }, t));
app.status.ok('Ready');
