// apps/circuit: a circuit said in words or drawn by hand, that runs while it is changed: its schematic with probes and
// their curves, its board, its program and its parts. What is there and what was done is the Desk's (desk.js); this file
// shows it.

import { partsFile, partsList, show } from '/lib/circuit/index.js';
import { boot } from '/lib/kit/app.js';
import { clear, h, ids, trackDrag } from '/lib/kit/dom.js';
import { agentOf } from './agent.js';
import { BoardView } from './boardview.js';
import { Desk, sentence as plain } from './desk.js';
import { Scope } from './scope.js';
import { Sheet } from './sheet.js';
import { Side } from './side.js';
import { EXAMPLES, respond } from './words.js';

const app = boot({ title: 'Circuit' }), fs = require('fs');
const el = ids('title', 'undo', 'redo', 'tabs', 'empty', 'open', 'save', 'say', 'words', 'wrong', 'wrongtitle', 'mendall', 'faults', 'log', 'palette', 'sheet', 'over', 'wide', 'high', 'holes', 'gerber', 'flat', 'round', 'boardsays', 'asm', 'runasm', 'cfile', 'savecode', 'compile', 'ctext', 'codesays', 'count', 'saveparts', 'parts', 'under', 'run', 'rate', 'clock', 'fit', 'tidy', 'scope', 'screens', 'controls', 'part', 'point');
const VIEWS = ['sheet', 'board', 'code', 'parts'], note = (text) => { el.point.textContent = text; };
let view = 'sheet', last = null;

const desk = new Desk((what) => {
    if (what === 'state') state(); else if (what === 'live') { side.pressed(); } else if (what === 'board') boards();
    if (what === 'run' || what === 'state') running();
});
const press = (ref, down) => attempt(() => { if (desk.run) desk.press(ref, down); else note('Run it first; then the button does something'); });
const sheet = new Sheet(el.sheet, desk, {
    move: (name, to) => desk.move(name, to), join: (a, b) => { note(`Joined on ${desk.join(a, b, { byHand: true })}`); }, unjoin: (end) => desk.unjoin(end.ref, end.pin, { byHand: true }),
    probe: (net) => desk.probe(net), pick: (ref) => side.part(ref), press, attempt: (fn) => attempt(fn), note,
});
const scope = new Scope(el.scope, desk), board = new BoardView(el.flat, el.round, note);
const side = new Side({ screens: el.screens, controls: el.controls, part: el.part }, desk, { attempt: (fn) => attempt(fn), sheet: () => sheet, press });

// ---- What is said, and what comes back ----

function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn, box) { try { return await fn(); } catch (e) { const text = plain(e); const p = line('bad', text, box); p.parentNode.classList.add('refused'); app.status.error(text); return undefined; } }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be done. */
async function tell(sentence, box = talk()) {
    line('me', sentence, box);
    const { said } = desk.now, reply = await respond(desk, sentence, { view: open });
    for (const old of Array.from(el.log.querySelectorAll('.refused'))) old.remove();
    line('reply', reply, box);
    app.status.ok(desk.now.said !== said ? desk.now.said : 'Ready');
    return reply;
}
const speak = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
el.say.onsubmit = (e) => { e.preventDefault(); const s = el.words.value.trim(); if (!s) return; el.words.value = ''; speak(s); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });
{
    const box = h('div.examples');
    line('hint', 'For example:', box);
    for (const t of [EXAMPLES.make[0], EXAMPLES.make[2], EXAMPLES.make[5], EXAMPLES.make[7], EXAMPLES.make[10]]) box.append(h('button.try', { type: 'button', onclick: () => speak(t) }, t));
    el.log.append(box);
}

// ---- Showing ----

/** Brings the schematic, the board, the program or the parts to the front. */
function open(name) {
    if (!VIEWS.includes(name)) throw new Error(`There is no "${name}"; there are ${VIEWS.join(', ')}`);
    view = name;
    for (const v of VIEWS) document.getElementById(`view-${v}`).hidden = v !== name;
    for (const b of Array.from(el.tabs.children)) b.classList.toggle('active', b.dataset.view === name);
    el.under.hidden = name === 'board' || name === 'parts';
    middle();
}
/** What the middle shows, as it is now. */
function middle() {
    if (view === 'sheet') { if (sheet.fresh) { sheet.fresh = false; sheet.fit(); } else sheet.draw(); }
    if (view === 'board') { desk.lay().catch(() => {}); boards(); }
    if (view === 'code') codes();
    if (view === 'parts') parts();
}
function state() {
    const s = desk.now;
    // Another circuit, or one that is laid out anew, is shown whole.
    const joined = (d) => [...d.nets()].map(([n, on]) => `${n}: ${on.map((o) => `${o.part.ref}.${o.pin.n}`).join()}`).join() + [...d.parts.keys()].join();
    if (!last || last.d.title !== s.d.title || (!s.places && (last.places || joined(last.d) !== joined(s.d)))) sheet.fresh = true;
    if (!last || last.probes.join() !== s.probes.join()) scope.reset();
    last = s;
    // The curves take what they need, and the schematic the rest.
    el.under.style.height = `${62 + Math.min(228, Math.max(84, 62 * s.probes.length))}px`;
    el.title.textContent = s.d.title || 'Circuit';
    el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo; el.undo.title = desk.canUndo ? `Undo: ${s.said}` : '';
    if (sheet.picked && !s.d.parts.has(sheet.picked)) sheet.picked = null;
    side.picked = sheet.picked;
    faults(); side.show(); middle();
}
function faults() {
    const list = desk.now.d.parts.size ? desk.faults : [], bad = list.filter((f) => f.level === 'wrong').length;
    clear(el.faults); sheet.marked = [];
    el.wrong.hidden = !list.length;
    el.wrongtitle.textContent = bad ? `${bad === 1 ? 'One thing is' : `${bad} things are`} wrong` : `${list.length === 1 ? 'One doubt' : `${list.length} doubts`}`;
    el.mendall.hidden = list.filter((f) => f.mend).length < 2;
    list.forEach((f, k) => {
        const row = h(`div.fault${f.level === 'wrong' ? '.bad' : ''}`, null, h('p', null, `${f.says}.`), f.mend ? h('button', { type: 'button', onclick: () => attempt(() => { desk.mend(k); app.status.ok(desk.now.said); }) }, f.mend.says) : h('span', null, `${f.remedy}.`));
        row.addEventListener('mouseenter', () => { sheet.marked = f.refs; sheet.draw(); });
        row.addEventListener('mouseleave', () => { sheet.marked = []; sheet.draw(); });
        el.faults.append(row);
    });
}
function running() { const on = desk.wish && !!desk.run && !desk.run.fault; el.run.textContent = on ? 'Stop' : 'Run'; clock(); scope.draw(); if (view === 'sheet') sheet.draw(); side.pressed(); side.draw(); }
function clock() { const { run } = desk; el.clock.textContent = run ? run.fault || `${run.t < 1 ? show(run.t, 's') : `${run.t.toFixed(1)} s`}${slow > 1.5 && desk.wish ? `, ${Math.round(slow)} times slower than asked: it is worked out as fast as it can be` : ''}` : desk.trouble; }

function boards() {
    if (view !== 'board') return;
    const b = desk.board, { boards: { busy, error }, now } = desk, [w, high] = now.board.size || ['', ''];
    if (document.activeElement !== el.wide) el.wide.value = String(w);
    if (document.activeElement !== el.high) el.high.value = String(high);
    el.holes.checked = !!now.board.holes; el.gerber.disabled = !b;
    el.boardsays.textContent = b ? b.says : busy ? 'The parts are placed and joined. That takes some seconds.' : error || (now.d.parts.size ? '' : 'There is nothing to put on a board yet.');
    el.boardsays.classList.toggle('bad', b ? !b.ok : !!error);
    el.over.textContent = board.below ? 'Seen from above' : 'Seen from below';
    if (busy) app.status.busy('Laying out the board'); else app.status.ok('Ready');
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
    el.codesays.textContent = code ? code.says : 'There is no chip in this circuit that a program runs in: an ATtiny85 or an ATmega328P.';
}
function parts() {
    const list = partsList(desk.now.d);
    el.count.textContent = `${list.reduce((s, r) => s + r.count, 0)} parts, ${list.length} kinds`;
    clear(el.parts); el.parts.append(h('tr', null, ...['How many', 'Value', 'What', 'Case', 'In the schematic', 'Note'].map((t) => h('th', null, t))));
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

function step(by) { const said = desk.now.said, done = desk.step(by); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
el.empty.onclick = () => { desk.clear(); open('sheet'); };
el.mendall.onclick = () => attempt(() => { line('reply', desk.mendAll()); });
for (const b of Array.from(el.tabs.children)) b.onclick = () => open(b.dataset.view);
el.run.onclick = () => { if (desk.wish && desk.run && !desk.run.fault) desk.stop(); else if (desk.run && !desk.run.fault) { desk.wish = true; running(); } else desk.start(); };
el.rate.onchange = () => rate(Number(el.rate.value));
function rate(v) { desk.rate = v; scope.span = 4 * v; el.rate.value = String(v); slow = 1; asked = came = 0; scope.draw(); }
el.fit.onclick = () => { open('sheet'); sheet.fit(); };
el.tidy.onclick = () => { desk.tidy(); open('sheet'); };
document.addEventListener('keydown', (e) => {
    // Fields have an undo of their own.
    const { activeElement: at } = document;
    if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(at?.tagName || '') && at.type !== 'range') return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) { const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0; if (by) { e.preventDefault(); step(by); } return; }
    if (view !== 'sheet' || !sheet.picked) return;
    if (key === 'r') sheet.turn(); else if (key === 'm') sheet.turn(true); else if (key === 'delete' || key === 'backspace') { e.preventDefault(); const ref = sheet.picked; attempt(() => desk.remove(ref, { byHand: true })); } else if (key === 'escape') sheet.pick(null);
});
window.addEventListener('resize', () => { middle(); scope.draw(); });

/** The parts that are dragged onto the sheet; GND and VCC are dropped on a pin. */
const PALETTE = [['Resistor', 'R'], ['Capacitor', 'C'], ['LED', 'LED-red'], ['Button', 'button'], ['Knob', 'pot'], ['Light sensor', 'LDR'], ['Diode', '1N4148'], ['Transistor', '2N3904'], ['MOSFET', 'AO3400'], ['Timer', 'NE555'], ['Coil', 'L'], ['USB plug', 'USB-5V'], ['VCC', null], ['GND', null]];
function drop(what, name, place) {
    if (what) { const ref = desk.add(what, { at: place.at }); sheet.pick(ref); app.status.ok(`${ref} was added`); return; }
    const end = place.end.pin || place.end.wire;
    if (!end) throw new Error(`Drop ${name} on a pin or on a wire`);
    const supply = [...desk.now.d.supplies].find(([, v]) => v > 0), net = name === 'GND' ? 'GND' : supply ? supply[0] : 'VCC';
    desk.join(end.pin ? end : { net: end.net }, { net }, { byHand: true });
    if (name === 'VCC' && !supply) desk.supply('VCC', '5V');
}
for (const [name, what] of PALETTE) {
    const b = h('button', { type: 'button', title: what ? 'Drag it onto the sheet' : 'Drag it onto a pin' }, name);
    b.addEventListener('mousedown', (e) => {
        const from = [e.clientX, e.clientY];
        let ghost = null;
        trackDrag((m) => { if (!ghost && Math.hypot(m.clientX - from[0], m.clientY - from[1]) > 4) { ghost = h('div.ghost', null, name); document.body.append(ghost); } if (ghost) { ghost.style.left = `${m.clientX + 10}px`; ghost.style.top = `${m.clientY + 10}px`; } }, (m) => {
            if (ghost) ghost.remove();
            // A click puts a part into the middle.
            const place = ghost ? sheet.drop(m) : what ? { at: sheet.middle(), end: {} } : null;
            if (place) attempt(() => drop(what, name, place)); else if (!ghost) note(`Drag ${name} onto a pin`);
        });
    });
    el.palette.append(b);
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
el.runasm.onclick = () => attempt(() => { desk.wish = true; desk.program(el.asm.value); app.status.ok('It runs'); });
el.cfile.onchange = codes;
el.compile.onclick = () => attempt(() => { desk.wish = true; desk.build(fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-circuit-')), el.cfile.value === 'main.c' ? el.ctext.value : null); line('reply', 'The C was compiled and runs.'); });

// ---- Files ----

/** The state as a file has it, and read again. */
const keep = () => { const { text, places, probes, program, main, uses, board: b } = desk.now; return JSON.stringify({ circuit: 1, text, places, probes, program, main, uses, board: b }, null, 1); };
function load(path) {
    const text = fs.readFileSync(path, 'utf8'), name = path.split(/[\\/]/).pop();
    if (/\.json$/i.test(path)) { const o = JSON.parse(text); if (!o.circuit || typeof o.text !== 'string') throw new Error(`${name} is no circuit that was saved here`); desk.make({ text: o.text, places: o.places || null, probes: o.probes || [], program: o.program || null, main: o.main || null, uses: o.uses || {}, board: o.board || {} }, `opened ${name}`); } else desk.make({ text }, `opened ${name}`);
    app.status.ok(`Opened ${name}`);
    return desk.describe();
}
/** Writes the circuit (.json, or .txt as lib/circuit reads it), its schematic (.svg, .png), its order list (.csv) or, from the board, the maker's files (.zip): a promise of the path. */
async function store(path) {
    const ending = path.split('.').pop().toLowerCase(), { d, text } = desk.now;
    if (ending === 'json') fs.writeFileSync(path, keep()); else if (ending === 'txt') fs.writeFileSync(path, text); else if (ending === 'csv') fs.writeFileSync(path, partsFile(d)); else if (ending === 'svg' || ending === 'png') desk.draw().picture.save(path); else if (ending === 'zip') {
        const b = await desk.lay();
        if (!b.ok) throw new Error(`The board is not right, so its files are not written. ${b.problems.slice(0, 3).join(' ')}`);
        fs.writeFileSync(path, bro.zip.pack(b.files));
    } else throw new Error('What can be saved: the circuit as .json or .txt, the schematic as .svg or .png, the parts as .csv, the Gerber files as .zip');
    app.status.ok(`Saved ${path}`);
    return path;
}
const choose = async (kinds, name) => { const [path] = [].concat((await showSaveFileDialogAsync(kinds, name)) || []); if (path) await store(path); };
el.open.onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Circuit|json;txt')) || []); if (path) { load(path); open('sheet'); } });
el.save.onclick = () => attempt(() => choose('Circuit, schematic, parts or Gerber files|json;txt;svg;png;csv;zip', `${desk.fileName}.json`));
el.gerber.onclick = () => attempt(() => choose('Gerber files|zip', `${desk.fileName}.zip`));
el.saveparts.onclick = () => attempt(() => choose('Parts|csv', `${desk.fileName}-parts.csv`));
el.savecode.onclick = () => attempt(async () => { const [folder] = [].concat((await showOpenFolderDialogAsync()) || []); if (folder) { desk.code.made.write(folder); app.status.ok(`Saved to ${folder}`); } });

globalThis.circuit = agentOf({ desk, sheet, side, tell, load, store, open, step, rate, EXAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__circuit = { desk, sheet, scope, board, side };

desk.wish = true;
respond(desk, EXAMPLES.make[0], { view: open });
app.status.ok('Ready');
line('reply', `${desk.now.about} It runs: turn the light down at the right.`);
