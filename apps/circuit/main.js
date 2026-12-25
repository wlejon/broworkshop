// apps/circuit: a circuit said in words or drawn by hand, that runs while it is changed: its schematic with probes and
// their curves, its board, its program and its parts. What is there and what was done is the Desk's (desk.js); this file
// shows it.

import { isGround, partsFile, partsList, show } from '/lib/circuit/index.js';
import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { ask, menu, pointAt } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { wordsBox } from '/lib/kit/words.js';
import { agentOf } from './agent.js';
import { BoardView } from './boardview.js';
import { Desk, sentence as plain } from './desk.js';
import { drawFaults } from './faults.js';
import { palette } from './palette.js';
import { Scope } from './scope.js';
import { Sheet } from './sheet.js';
import { Side } from './side.js';
import { EXAMPLES, respond } from './words.js';

const app = boot({ title: 'Circuit' }), fs = require('fs');
const el = ids('file', 'title', 'undo', 'redo', 'tabs', 'words', 'export', 'new', 'body', 'palette', 'sheet', 'fit', 'tidy', 'over', 'wide', 'high', 'holes', 'gerber', 'flat', 'round', 'boardsays', 'problems', 'langs', 'asm', 'runasm', 'cfile', 'savecode', 'compile', 'ctext', 'count', 'saveparts', 'parts', 'under', 'run', 'rate', 'clock', 'scope', 'note', 'answer', 'working', 'wrong', 'part', 'screens', 'controls', 'start', 'point');
const VIEWS = ['sheet', 'board', 'code', 'parts'], note = (text) => { el.point.textContent = text; };
/** What was open, for the next time, and the files. */
const prefs = prefStore('circuit.v1', { open: '', file: '' }), recent = recentFiles('circuit');
let view = 'sheet', lang = 'asm', last = null;
/** Each circuit's file and what is in it, by the number of the circuit: undoing leads back to another one with its own. */
const docs = new Map(), filed = () => docs.get(desk.now?.doc) || { file: null, saved: '' };

const desk = new Desk((what) => {
    if (what === 'state') state(); else if (what === 'live') { side.pressed(); } else if (what === 'board') boards();
    if (what === 'run' || what === 'state') running();
});
const press = (ref, down) => attempt(() => { if (desk.run) desk.press(ref, down); else note('Run it first, then press the button'); });
const sheet = new Sheet(el.sheet, desk, {
    move: (name, to) => desk.touching(() => desk.move(name, to), (s) => (typeof name === 'object' ? s.unit.shape === 'flag' && s.free && s.wire === name.link : s.unit.shape !== 'flag' && s.name === name)), join: (a, b) => { desk.join(a, b, { byHand: true }); note(''); }, unjoin: (end) => desk.unjoin(end.ref, end.pin, { byHand: true }),
    probe: (net) => desk.probe(net), pick: (ref) => side.part(ref), press, attempt: (fn) => attempt(fn), note, menu: (e, u) => wireMenu(e, u),
});
const scope = new Scope(el.scope, desk), board = new BoardView(el.flat, el.round, note);
const side = new Side({ screens: el.screens, controls: el.controls, part: el.part }, desk, { attempt: (fn) => attempt(fn), sheet: () => sheet, press });

// ---- What is said, and what comes back ----

/** An answer or what went wrong, over the sheet or the start screen until something else is done. */
const main = el.note.parentNode;
function tellNote(text, bad = false) { (el.start.hidden ? main : el.start).append(el.note); el.note.hidden = !text; el.note.classList.toggle('bad', bad); el.answer.textContent = text; }
el.note.querySelector('button').onclick = () => tellNote('');
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { tellNote(plain(e), true); app.status.ok(''); return undefined; } }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be done. */
async function tell(sentence) {
    tellNote('');
    const { now: was } = desk, reply = await respond(desk, sentence, { view: open });
    // Another circuit is seen; what was changed or asked is said.
    if (desk.now?.about && desk.now.doc !== was?.doc) { begun(null); tellNote(desk.took); } else tellNote(reply);
    app.status.ok(desk.now !== was ? cap(desk.now.said) : '');
    return reply;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const words = wordsBox(el.words, { suggest: EXAMPLES.make.slice(1, 7), run: (sentence) => attempt(() => tell(sentence)).then((text) => { if (text === undefined) throw new Error('not done'); }) });
/** What can be said of the circuit that is there. */
function suggestions() {
    const { d } = desk.now, parts = [...d.parts.values()], first = parts.find((p) => p.kind === 'R'), lamp = parts.find((p) => p.def.led), net = desk.now.probes[0] || [...d.nets().keys()].find((n) => !d.volts().has(n));
    return [
        ...(lamp && first ? [['Change', 'make it brighter']] : []), ...(first ? [['Another value', `${first.ref} is 4k7`]] : []), ['Add a part', 'add a 10k resistor'],
        ...(net ? [['Ask', `what is the voltage on ${net}?`]] : []), ...(lamp ? [['Ask', `how much current goes through ${lamp.ref}?`]] : []), ['Ask', 'how much does it take?'],
        ...EXAMPLES.make.slice(0, 3).map((s) => ['Another circuit', s]),
    ];
}

// ---- Showing ----

/** Brings the schematic, the board, the program or the parts to the front. */
function open(name) {
    if (!VIEWS.includes(name)) throw new Error(`There is no "${name}"; there are ${VIEWS.join(', ')}`);
    view = name;
    for (const v of VIEWS) document.getElementById(`view-${v}`).hidden = v !== name;
    for (const b of Array.from(el.tabs.children)) b.classList.toggle('active', b.dataset.view === name);
    el.under.hidden = name === 'board' || name === 'parts'; el.palette.hidden = name !== 'sheet';
    middle();
}
/** What the middle shows, as it is now. */
function middle() {
    if (view === 'sheet') { tiles.draw(); if (sheet.fresh) { sheet.fresh = false; sheet.fit(); } else sheet.refit(); }
    if (view !== 'board') el.working.hidden = true;
    if (view === 'board') { desk.lay().catch(() => {}); boards(); }
    if (view === 'code') codes();
    if (view === 'parts') parts();
}
let keeping = 0;
function remember() { if (desk.now) prefs.set({ open: keep(), file: filed().file || '' }); }
function title() { const { file, saved } = filed(); el.title.textContent = `${file ? file.split(/[\\/]/).pop().replace(/\.json$/i, '') : desk.now.d.title || 'New circuit'}${file && keep() !== saved ? ' •' : ''}`; }
function state() {
    const s = desk.now;
    // Another circuit, or one that is laid out anew, is shown whole.
    const joined = (d) => [...d.nets()].map(([n, on]) => `${n}: ${on.map((o) => `${o.part.ref}.${o.pin.n}`).join()}`).join() + [...d.parts.keys()].join();
    if (!last || last.d.title !== s.d.title || (!s.places && (last.places || joined(last.d) !== joined(s.d)))) sheet.fresh = true;
    if (!last || last.probes.join() !== s.probes.join()) scope.reset();
    if (sheet.picked && (!s.d.parts.has(sheet.picked) || !last || last.doc !== s.doc)) sheet.picked = null;
    last = s;
    // The curves take what they need, and the schematic the rest.
    el.under.style.height = `${62 + Math.min(228, Math.max(84, 62 * s.probes.length))}px`;
    if (!el.start.hidden) begun(null);
    title(); words.suggest = suggestions(); app.status.ok(cap(s.said));
    el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo; el.undo.title = `Undo${desk.canUndo ? `: ${s.said}` : ''} (Ctrl+Z)`;
    // Without a chip there is no program.
    el.tabs.querySelector('[data-view="code"]').hidden = !desk.chip;
    if (view === 'code' && !desk.chip) { open('sheet'); }
    clearTimeout(keeping); keeping = setTimeout(remember, 400);
    side.picked = sheet.picked;
    faults(); side.show(); middle();
}
function faults() {
    drawFaults(el.wrong, desk.now.d.parts.size ? desk.faults : [], {
        mend: (k) => attempt(() => { desk.mend(k); tellNote(''); app.status.ok(cap(desk.now.said)); }), mendAll: () => attempt(() => tellNote(desk.mendAll())),
        mark: (refs) => { sheet.marked = refs; sheet.draw(); }, say: (f) => { tellNote(`${f.says}.\n${f.remedy}.`); if (f.refs[0]) { open('sheet'); sheet.pick(f.refs[0]); } },
    });
    sheet.marked = [];
}
function running() { const on = desk.wish && !!desk.run && !desk.run.fault; el.run.textContent = on ? 'Stop' : 'Run'; el.run.disabled = !on && !desk.now.d.parts.size; clock(); scope.draw(); if (view === 'sheet') sheet.draw(); side.pressed(); side.draw(); }
function clock() { const { run } = desk; el.clock.textContent = run ? run.fault || `${run.t < 1 ? show(run.t, 's') : `${run.t.toFixed(1)} s`}${slow > 1.5 && desk.wish ? `, ${Math.round(slow)} times slower than real` : ''}` : ''; }

function boards() {
    if (view !== 'board') return;
    const b = desk.board, { boards: { busy, error }, now } = desk, [w, high] = now.board.size || ['', ''];
    if (document.activeElement !== el.wide) el.wide.value = String(w);
    if (document.activeElement !== el.high) el.high.value = String(high);
    el.holes.checked = !!now.board.holes; el.gerber.disabled = !b;
    el.working.hidden = !busy;
    el.boardsays.className = b ? (b.ok ? 'good' : 'bad') : error ? 'bad' : '';
    el.boardsays.textContent = b ? `${b.size.map((x) => Math.round(x)).join(' × ')} mm, ${b.ok ? 'can be made' : `${b.problems.length === 1 ? 'one problem' : `${b.problems.length} problems`}`}` : busy ? '' : error || (now.d.parts.size ? '' : 'There is nothing to put on a board yet');
    el.boardsays.title = b ? b.says : '';
    clear(el.problems); el.problems.hidden = !b || b.ok;
    if (b && !b.ok) for (const p of b.problems) el.problems.append(h('p', null, p));
    attempt(() => board.show(b));
}
function codes() {
    const { program } = desk.now, { code, chip } = desk;
    if (document.activeElement !== el.asm) el.asm.value = program || '';
    el.asm.disabled = el.runasm.disabled = !chip;
    const names = code ? Object.keys(code.files) : [], was = el.cfile.value;
    if (Array.from(el.cfile.children).map((o) => o.value).join() !== names.join()) { clear(el.cfile); for (const n of names) el.cfile.append(h('option', { value: n }, n)); el.cfile.value = names.includes(was) ? was : names.includes('main.c') ? 'main.c' : names[0] || ''; }
    if (document.activeElement !== el.ctext) el.ctext.value = code ? code.files[el.cfile.value] || '' : '';
    // The others are written from the design, and would be written over.
    el.ctext.readOnly = el.cfile.value !== 'main.c'; el.compile.disabled = el.savecode.disabled = !(code && code.made);
    for (const b of el.langs.children) b.classList.toggle('active', b.dataset.lang === lang);
    const c = lang === 'c'; el.asm.hidden = el.runasm.hidden = c; el.ctext.hidden = el.cfile.hidden = el.savecode.hidden = el.compile.hidden = !c;
    el.ctext.title = el.ctext.readOnly ? 'This one is written from the circuit; main.c is yours to change' : '';
}
function parts() {
    const list = partsList(desk.now.d);
    el.count.textContent = `${list.reduce((s, r) => s + r.count, 0)} parts, ${list.length} kinds`;
    clear(el.parts); el.parts.append(h('tr', null, ...['Count', 'Value', 'Part', 'Size', 'In the circuit', 'Note'].map((t) => h('th', null, t))));
    for (const r of list) el.parts.append(h('tr', null, ...[r.count, r.value, r.what, r.fp, r.refs.join(', '), [r.maker, r.note].filter(Boolean).join(', ')].map((t) => h('td', null, String(t)))));
}

// ---- As time goes on ----

let before = null, slow = 1, asked = 0, came = 0;
function frame(t) {
    const dt = before === null ? 0 : Math.min(0.05, (t - before) / 1000);
    before = t;
    if (desk.wish && desk.run && !desk.run.fault && dt > 0) {
        came += desk.go(dt); asked += dt * desk.rate;
        // How far it falls behind, over some half a second.
        if (asked > 0.5 * desk.rate) { slow = came > 0 ? asked / came : 1; asked = came = 0; }
        if (desk.run.fault) { app.status.error(desk.run.fault); running(); }
        clock(); side.draw(); if (view === 'sheet') sheet.draw();
        if (!el.under.hidden) scope.draw();
    }
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- Buttons ----

function step(by) { const said = desk.now.said, done = desk.step(by); if (done) { tellNote(''); app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); } return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
for (const b of el.langs.children) b.onclick = () => { lang = b.dataset.lang; tellNote(''); codes(); };
for (const b of Array.from(el.tabs.children)) b.onclick = () => open(b.dataset.view);
el.run.onclick = () => { if (desk.wish && desk.run && !desk.run.fault) desk.stop(); else if (desk.run && !desk.run.fault) { desk.wish = true; running(); } else desk.start(); };
el.rate.onchange = () => rate(Number(el.rate.value));
function rate(v) { desk.rate = v; scope.span = 4 * v; el.rate.value = String(v); slow = 1; asked = came = 0; scope.draw(); }
el.fit.onclick = () => sheet.fit();
el.tidy.onclick = () => desk.tidy();
document.addEventListener('keydown', (e) => {
    // Fields have an undo of their own.
    const { activeElement: at } = document;
    if (document.getElementById('menu')) return;
    if ((e.ctrlKey || e.metaKey) && /^[so]$/i.test(e.key)) { e.preventDefault(); if (/o/i.test(e.key)) choosing(); else if (desk.now) save(); return; }
    if (!desk.now || !el.start.hidden) return;
    if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(at?.tagName || '') && at.type !== 'range') return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) { const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0; if (by) { e.preventDefault(); step(by); } return; }
    if (view === 'sheet' && sheet.chosen && (key === 'delete' || key === 'backspace')) { e.preventDefault(); const link = sheet.chosen; sheet.chosen = null; attempt(() => desk.unsign(link)); return; }
    if (view !== 'sheet' || !sheet.picked) return;
    if (key === 'r') sheet.turn(); else if (key === 'm') sheet.turn(true); else if (key === 'delete' || key === 'backspace') { e.preventDefault(); const ref = sheet.picked; attempt(() => desk.remove(ref, { byHand: true })); } else if (key === 'escape') sheet.pick(null);
});
window.addEventListener('resize', () => { if (!desk.now) return; middle(); scope.draw(); });

function drop(what, name, place) {
    note('');
    if (what) { let ref; desk.touching(() => { ref = desk.add(what, { at: place.at }); }, (s) => s.unit.shape !== 'flag' && s.part.ref === ref); sheet.pick(ref); return; }
    const { end } = place, supply = [...desk.now.d.supplies].find(([, v]) => v > 0), net = name === 'Ground' ? 'GND' : supply ? supply[0] : 'VCC';
    // On a pin or a wire it joins that at once, else it stands where it was dropped and waits for a wire.
    if (!end) { sheet.pickSign(desk.sign(net, name === 'Ground' ? 0 : supply ? supply[1] : 5, place.at)); return; }
    desk.join(end.pin ? end : { net: end.net }, { net }, { byHand: true });
    if (name === 'Plus' && !supply) desk.supply('VCC', '5V');
}
const tiles = palette(el.palette, { sheet, note, drop: (what, name, place) => attempt(() => drop(what, name, place)) });

/** What can be done with a wire, a pin or a part, at the pointer. */
function wireMenu(e, { pin, wire, sign }) {
    const at = pointAt(e.clientX, e.clientY), net = pin ? pin.net : wire ? wire.net : null, does = (title, fn, more = {}) => ({ title, run: () => attempt(fn), ...more });
    if (sign && sign.unit.shape !== 'flag') {
        const { ref } = sign.part;
        sheet.pick(ref);
        menu(at, [does('Turn', () => sheet.turn(), { key: 'R' }), does('Mirror', () => sheet.turn(true), { key: 'M' }), null, does('Remove', () => desk.remove(ref, { byHand: true }), { key: 'Delete' })]);
        return;
    }
    // A sign that was put there by hand can be taken away again.
    const free = sign?.free ? sign.wire : wire?.tip ? wire.link : null;
    if (free) { sheet.pickSign(free); menu(at, [does('Remove', () => desk.unsign(free), { key: 'Delete' })]); return; }
    const { d } = desk.now, feeds = [...d.supplies.keys()].filter((n) => !isGround(n) && n !== net), end = pin || { net }, held = net && (isGround(net) || d.supplies.has(net));
    if (!pin && !net) return;
    menu(at, [
        net && does(desk.now.probes.includes(net) ? 'Hide its voltage' : 'Show its voltage', () => desk.probe(net)),
        ...(held ? [] : [does('Join to ground', () => desk.join(end, { net: 'GND' }, { byHand: true })), ...feeds.map((n) => does(`Join to ${n}`, () => desk.join(end, { net: n }, { byHand: true })))]),
        net && !isGround(net) && does('Rename…', async () => { const v = await ask('Rename the wire', [{ name: 'name', label: 'Name', value: net }], 'Rename'); if (v && v.name.trim() && v.name.trim() !== net) desk.name(net, v.name.trim()); }),
        net && !isGround(net) && does(d.supplies.has(net) ? 'Change its supply…' : 'Feed it from outside…', async () => { const v = await ask(`Supply of ${net}`, [{ name: 'volts', label: 'Volts', value: String(d.supplies.get(net) ?? 5) }], 'Set'); if (v) desk.supply(net, /v$/i.test(v.volts.trim()) ? v.volts.trim() : `${v.volts.trim()}V`); }),
        pin && net && null, pin && net && does('Take the pin off', () => desk.unjoin(pin.ref, pin.pin, { byHand: true })),
    ].filter((x) => x === null || x));
}

el.over.onclick = () => { board.turnOver(); boards(); };
el.wide.onchange = el.high.onchange = () => attempt(() => {
    const [w, high] = [el.wide, el.high].map((f) => Number(f.value));
    if (!w && !high) { const { size, ...rest } = desk.now.board; if (size) desk.push({ board: rest }, 'the smallest board', { same: true }); return; }
    if (!w || !high) return;
    if (!(w >= 8 && high >= 8 && w <= 400 && high <= 400)) throw new Error('A board has sides of 8 to 400 mm');
    desk.push({ board: { ...desk.now.board, size: [w, high] } }, `the board is ${w} by ${high} mm`, { same: true });
});
el.holes.onchange = () => { const { holes, ...rest } = desk.now.board; desk.push({ board: el.holes.checked ? { ...rest, holes: true } : rest }, el.holes.checked ? 'mounting holes' : 'no mounting holes', { same: true }); };
el.runasm.onclick = () => attempt(() => {
    desk.wish = true;
    try { desk.program(el.asm.value); } catch (e) { if (e.line) toLine(el.asm, e.line); throw e; }
    tellNote(''); app.status.ok('It runs');
});
/** Marks a line of a text and brings it into sight, some lines below the top. */
function toLine(area, line) {
    const lines = area.value.split('\n'), from = lines.slice(0, line - 1).reduce((s, l) => s + l.length + 1, 0);
    area.focus();
    area.setSelectionRange(from, from + (lines[line - 1] || '').length);
    area.scrollTop = Math.max(0, area.scrollHeight * (line - 6) / lines.length);
}
// What was wrong with it is being mended.
el.asm.oninput = () => { if (el.note.classList.contains('bad')) tellNote(''); };
el.cfile.onchange = codes;
el.compile.onclick = () => attempt(() => { desk.wish = true; desk.build(fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-circuit-')), el.cfile.value === 'main.c' ? el.ctext.value : null); tellNote('The C was compiled and runs.'); });

// ---- Files ----

/** The state as a file has it, and read again. */
const keep = () => { const { text, places, probes, program, main, uses, board: b } = desk.now; return JSON.stringify({ circuit: 1, text, places, probes, program, main, uses, board: b }, null, 1); };
/** Makes a circuit of what a file has. */
function restore(text, name) { const o = JSON.parse(text); if (!o.circuit || typeof o.text !== 'string') throw new Error(`${name} is no circuit that was saved here`); desk.make({ text: o.text, places: o.places || null, probes: o.probes || [], program: o.program || null, main: o.main || null, uses: o.uses || {}, board: o.board || {} }, `opened ${name}`); }
function load(path) {
    const text = fs.readFileSync(path, 'utf8'), name = path.split(/[\\/]/).pop();
    const own = /\.json$/i.test(path);
    if (own) restore(text, name); else desk.make({ text }, `opened ${name}`);
    begun(own ? path : null); recent.add(path);
    app.status.ok(`Opened ${name}`);
    return desk.describe();
}
/** Writes the circuit (.json, or .txt as lib/circuit reads it), its schematic (.svg, .png), its order list (.csv) or, from the board, the maker's files (.zip): a promise of the path. */
async function store(path) {
    const ending = path.split('.').pop().toLowerCase(), { d, text } = desk.now;
    if (ending === 'json') { const saved = keep(); fs.writeFileSync(path, saved); docs.set(desk.now.doc, { file: path, saved }); recent.add(path); title(); remember(); } else if (ending === 'txt') fs.writeFileSync(path, text); else if (ending === 'csv') fs.writeFileSync(path, partsFile(d)); else if (ending === 'svg' || ending === 'png') desk.draw().picture.save(path); else if (ending === 'zip') {
        const b = await desk.lay();
        if (!b.ok) throw new Error(`The board cannot be made yet. ${b.problems.slice(0, 3).join(' ')}`);
        fs.writeFileSync(path, bro.zip.pack(b.files));
    } else throw new Error('What can be saved: the circuit as .json or .txt, the schematic as .svg or .png, the parts as .csv, the Gerber files as .zip');
    app.status.ok(`Saved ${path}`);
    return path;
}
/** Asks where to, and writes it there with the ending that was asked for. */
const choose = (kinds, name) => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync(kinds, name)) || []), ending = name.split('.').pop(); if (path) await store(path.toLowerCase().endsWith(`.${ending}`) ? path : `${path}.${ending}`); });
const saveAs = () => choose('Circuit|json', `${desk.fileName}.json`), save = () => { const { file } = filed(); return file ? attempt(() => store(file)) : saveAs(); };
const choosing = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Circuit|json;txt')) || []); if (path) { load(path); open('sheet'); } });
/** A circuit is there: from a file, or a new one. */
function begun(from) { docs.set(desk.now.doc, { file: from, saved: from ? keep() : '' }); el.start.hidden = true; el.body.hidden = false; document.body.classList.remove('empty'); title(); sheet.fresh = true; middle(); }
function empty() { tellNote(''); desk.wish = true; desk.clear(); open('sheet'); begun(null); }
/** The circuits to begin with, as the menus call them. */
const READY = { 'Lamp for the dark': 0, 'Blinking light': 2, 'Lamp with a button': 3, Dimmer: 4, Thermometer: 5, Counter: 6, 'Servo with a knob': 7, '3.3 V supply': 8, 'Headphone amplifier': 9 };
const examples = Object.entries(READY).map(([name, k]) => [name, () => attempt(() => tell(EXAMPLES.make[k]))]);
function starting() { el.start.hidden = false; el.body.hidden = true; document.body.classList.add('empty'); startScreen(el.start, { begin: [['Empty sheet', empty], ['Open…', choosing]], recent: recent.files, open: (path) => attempt(() => { load(path); open('sheet'); }), examples }); }
el.new.onclick = () => menu(el.new, [{ title: 'Empty sheet', run: empty }, null, ...examples.map(([title, run]) => ({ title, run }))]);
el.file.onclick = () => {
    const none = !desk.now, before = recent.files.filter((f) => none || f !== filed().file).slice(0, 5);
    menu(el.file, [{ title: 'Open…', key: 'Ctrl+O', run: choosing }, { title: 'Save', key: 'Ctrl+S', off: none, run: save }, { title: 'Save as…', off: none, run: saveAs }, { title: 'How it works', off: none, run: () => tellNote(desk.describe()) }, ...(before.length ? [null] : []), ...before.map((f) => ({ title: f.split(/[\\/]/).pop(), run: () => attempt(() => { load(f); open('sheet'); }) }))]);
};
el.export.onclick = () => menu(el.export, [
    { title: 'Drawing (PNG)…', run: () => choose('Picture|png', `${desk.fileName}.png`) }, { title: 'Drawing (SVG)…', run: () => choose('Drawing|svg', `${desk.fileName}.svg`) }, null,
    { title: 'Parts list (CSV)…', run: () => choose('Table|csv', `${desk.fileName}-parts.csv`) }, { title: 'Board files for ordering (ZIP)…', run: () => choose('Board files|zip', `${desk.fileName}.zip`) }, { title: 'Net list (TXT)…', run: () => choose('Net list|txt', `${desk.fileName}.txt`) },
]);
el.gerber.onclick = () => choose('Board files|zip', `${desk.fileName}.zip`);
el.saveparts.onclick = () => choose('Table|csv', `${desk.fileName}-parts.csv`);
el.savecode.onclick = () => attempt(async () => { const [folder] = [].concat((await showOpenFolderDialogAsync()) || []); if (folder) { desk.code.made.write(folder); app.status.ok(`Saved to ${folder}`); } });

globalThis.circuit = agentOf({ desk, sheet, side, tell, load, store, open, step, rate, EXAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__circuit = { desk, sheet, scope, board, side, starting };

desk.wish = true;
// What was open the last time, else what to begin with.
if (prefs.data.open) {
    try {
        const { open: was, file } = prefs.data;
        restore(was, 'the last one');
        begun(null);
        if (file && fs.existsSync(file)) docs.set(desk.now.doc, { file, saved: fs.readFileSync(file, 'utf8') });
        title();
    } catch { starting(); }
} else starting();
app.status.ok('');
