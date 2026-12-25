// apps/data — tables opened, looked through and worked on in steps. The program
// under the grid is the truth: buttons write into it, and all that is shown is
// what it makes.
import { boot } from '/lib/kit/app.js';
import { ask as askFor, menu } from '/lib/kit/float.js';
import { tabs as makeTabs } from '/lib/kit/ui.js';
import { codeEditor } from '/lib/code/index.js';
import { grid as makeGrid } from '/lib/grid/index.js';
import { hasProfile, plural, profileOf, say } from './about.js';
import { agentOf } from './agent.js';
import { isOpen } from './checks.js';
import { brief } from './effect.js';
import { cellForm, oddForm, stepForm, STEPS } from './forms.js';
import { Heads } from './head.js';
import { button, el, Panels } from './panels.js';
import { WRITES } from './provenance.js';
import { figureOf, figureText, freeTitle, gridStep, mended, questionOf, questionText, joinStep, statement, withRemedy } from './remedies.js';
import { SAMPLES, sampleFiles } from './samples.js';
import { append, fresh, nameFor, namesIn, quote, scan } from './scan.js';
import { Data } from './session.js';
import { baseName, KINDS } from '/lib/frame/open.js';

const app = boot({ title: 'Data' }), $ = (id) => document.getElementById(id), LOOK = { theme: 'dark', size: { width: 560, height: 350, text: 12 } };
const data = new Data({ files: sampleFiles(), look: LOOK }), tabs = makeTabs('#tabs');
const editor = codeEditor('#code', { value: '', language: 'javascript', theme: 'dark', minimap: false, wrap: true });

/** What is chosen, and what the panels' buttons do. `held` is a program from a file that has not been run yet. */
const desk = {
    data, item: null, column: null, found: null, busy: false, held: false, sample: null, path: null, saved: '',
    choose, goTo, show, remedy, correct, accept, join, remove, save: saveFigure, drawColumn: (k) => addFigure([k]), ask,
};
const panels = new Panels(desk), heads = new Heads(() => later('profile'));
let grid = null, timer = 0, laterTimer = 0, quiet = 0;
const wanted = new Set();

/** Runs something; what goes wrong is said, not thrown. */
function attempt(fn) { try { const r = fn(); return r && typeof r.then === 'function' ? r.catch((e) => app.status.error(e)) : r; } catch (e) { app.status.error(e); return undefined; } }

// --- running ------------------------------------------------------------------------------------------
/** Runs the program in the editor and shows what it makes; `name` is the table to go to, else the one that was shown. */
async function run(name) {
    clearTimeout(timer);
    desk.held = false; desk.busy = true;
    const t0 = performance.now(), code = editor.value;
    if (!await data.play(code, (what) => app.status.ok(`Working on ${what}…`))) return;
    desk.busy = false;
    shown(name, performance.now() - t0);
}
/** The same at once, for programs that ask through agent.js. */
function runNow(name) { clearTimeout(timer); desk.held = false; const t0 = performance.now(); data.run(editor.value); desk.busy = false; shown(name, performance.now() - t0); }

function shown(name, ms) {
    desk.ms = ms; desk.found = null;
    const had = name || (desk.item && desk.item.name), item = data.items.find((i) => i.name === had) || data.items[data.items.length - 1] || null;
    mark(); put(item); later('checks');
    if (data.error) app.status.error(`${data.error.line ? `Line ${data.error.line}: ` : ''}${data.error.message}`); else app.status.ok('');
}
/** Work that may take a moment, done when the page has been drawn. */
function later(what) {
    wanted.add(what);
    if (laterTimer) return;
    laterTimer = setTimeout(() => {
        laterTimer = 0;
        const now = [...wanted]; wanted.clear();
        if (now.includes('profile') && desk.item) { profileOf(desk.item.table); if (!now.includes('checks')) { heads.show(desk.item, data.keys, desk.found || []); grid.refresh(); panels.column(); } }
        if (now.includes('checks')) { attempt(() => { desk.found = data.check(); }); if (!desk.found) desk.found = []; if (desk.item) { heads.show(desk.item, data.keys, desk.found); profileOf(desk.item.table); if (grid) grid.refresh(); } panels.column(); panels.step(); panels.checks(); flow(); }
    }, 30);
}
const settled = () => !desk.busy && !laterTimer && !wanted.size && (!data.items.length || !!desk.found);

/** Each step's effect beside its code, and the fault where it is. */
function mark() {
    const { calls } = data.program, length = editor.value.length;
    editor.setInlays('effect', data.items.filter((i) => i.call >= 0).filter((i, k, all) => all.findIndex((x) => x.call === i.call) === k).map((i) => ({ pos: Math.min(length, calls[i.call].to), text: `   ${i.kind === 'source' ? `${plural(i.table.rowCount, 'row')}, ${plural(i.table.names.length, 'column')}` : brief(i.effect)}`, kind: 'hint' })));
    const c = data.error && calls[data.error.call];
    editor.setMarks('problems', c ? [{ from: c.at, to: c.end, underline: 'error', ruler: 'error', message: data.error.message }] : []);
}

// --- the tables at the left ------------------------------------------------------------------------------
function flow() {
    const box = $('flow'); box.textContent = '';
    for (const i of data.items) {
        const b = button('', () => choose(i.name), `${i.kind}${i === desk.item ? ' on' : ''}`), grave = (desk.found || []).filter((f) => f.where === i.name && f.level === 'high' && isOpen(f)).length;
        b.dataset.name = i.name; b.title = i.note || i.name; if (i === desk.item) b.setAttribute('aria-current', 'true');
        b.append(el('b', '', i.name), el('small', '', i.kind === 'source' ? `${plural(i.table.rowCount, 'row')}, ${plural(i.table.names.length, 'column')}` : brief(i.effect)));
        if (grave) b.append(el('small', 'grave', `${grave} ${grave === 1 ? 'problem' : 'problems'}`));
        box.append(b);
    }
    if (data.error) box.append(button(data.error.message, () => goTo(data.error.line || 1), 'stop'));
    const none = !data.items.length && !data.error && !desk.held;
    document.body.classList.toggle('none', none); $('start').hidden = !none; $('file-name').textContent = desk.path ? baseName(desk.path) : desk.sample ? desk.sample.title : 'Untitled';
    for (const id of ['verb', 'draw', 'ask']) $(id).disabled = !desk.item;
}

/** Shows an item's table; `column` is chosen in it. */
function choose(name, column) {
    const item = data.items.find((i) => i.name === name);
    if (!item) return;
    if (item !== desk.item) put(item);
    if (column && item.table.columns.has(column)) { grid.select(Math.min(grid.selection.row, Math.max(0, grid.rowCount - 1)), column); tabs.select('column'); }
    light(true);
}
/** Puts an item into the grid. */
function put(item) {
    const same = item && desk.item && item.name === desk.item.name && item.table.columns.has(desk.column), column = same ? desk.column : item ? item.table.names[0] : null;
    const kept = same && item.table === desk.item.table;
    desk.item = item; desk.column = column;
    heads.show(item, item ? data.keys : [], desk.found || []);
    $('grid').style.visibility = item ? 'visible' : 'hidden';
    if (item && !kept) {
        // Columns are called what the code has to call them.
        const columns = Object.fromEntries(item.table.names.map((k) => [k, { label: k }]));
        if (!grid) { grid = makeGrid($('grid'), item.table, { columns, headDetail: heads, columnWidth: 146, label: 'Rows of the table' }); listen(); } else grid.setData(item.table, { columns });
        grid.source.columns.forEach((c, i) => { if (i < 40 && item.table.rowCount) { grid.autoWidth(c.key); const w = grid.X.get(i); if (w < 132 || w > 300) grid.setWidth(c.key, Math.min(300, Math.max(132, w))); } });
        if (column && item.table.rowCount) grid.select(0, column);
        grid.options.label = item.name;
    }
    if (item && !hasProfile(item.table)) later('profile');
    title(); flow(); light(false); panels.renew();
}
function title() {
    const { item } = desk;
    $('name').textContent = item ? item.name : ''; if (!item) { $('shape').textContent = ''; $('keep').hidden = true; return; }
    const n = item.table.rowCount, seen = grid ? grid.source.order.length : n, k = item.table.names.length;
    $('shape').textContent = seen < n ? `${say(seen)} of ${plural(n, 'row')} seen, ${plural(k, 'column')}` : `${plural(n, 'row')}, ${plural(k, 'column')}`;
    $('keep').hidden = !grid || !(grid.filters.size || grid.sorts.length) || !item.variable;
}
function listen() {
    const said = () => { const s = grid.selection.count > 1 ? grid.summary() : null; $('chosen').textContent = s && s.numbers ? `Sum ${say(s.sum)}   Average ${say(s.mean)}   Count ${say(s.numbers)}` : ''; };
    grid.on('select', () => { const c = grid.cols[grid.selection.col]; said(); if (c && c.key !== desk.column) { desk.column = c.key; panels.column(); } });
    for (const what of ['filter', 'sort']) grid.on(what, title);
    grid.on('refused', (e) => { if (!e.reason) correctCell(e); });
}

// --- the program ----------------------------------------------------------------------------------------------
/** The lines of the shown table's code stand out; `reveal` goes there. */
function light(reveal) {
    const { item } = desk, c = item && item.call >= 0 ? data.program.calls[item.call] : null, code = data.code;
    lit = c ? [lineAt(code, c.from), lineAt(code, c.to)] : null;
    editor.view.invalidate();
    if (reveal && c && !editor.focused && editor.value === code) { quiet++; editor.select(c.at, { center: true }); quiet--; }
}
let lit = null;
const lineAt = (code, at) => code.slice(0, at).split('\n').length - 1;
editor.addLineStyle((line) => (lit && line >= lit[0] && line <= lit[1] ? { bar: '#5c9dff' } : null));
/** The program is there when it is asked for. */
function program(on = !document.body.classList.contains('coding')) { document.body.classList.toggle('coding', on); $('program').classList.toggle('on', on); $('program').setAttribute('aria-pressed', String(on)); editor.view.invalidate(); if (on) light(true); }
function goTo(line) { program(true); editor.goTo(line); editor.focus(); }

editor.on('change', () => {
    lit = null; editor.setMarks('problems', []);
    if (quiet) return;
    clearTimeout(timer);
    // A program that is slow is run when it is asked for.
    if ($('auto').checked && !desk.held && !(desk.ms > 3000)) timer = setTimeout(() => run(), 450);
});
// Going into a step's code shows its table.
editor.on('select', () => {
    if (quiet || !editor.focused || editor.value !== data.code) return;
    const at = editor.main.head, k = data.program.calls.findIndex((c) => at >= c.from && at <= c.to), item = k >= 0 && data.items.find((i) => i.call === k);
    if (item && item !== desk.item) put(item);
});

/** New text for the program, as one step that can be undone, run at once; `at` is where it was changed. */
function write(code, { at, name, now = false } = {}) {
    quiet++; editor.value = code; if (at !== undefined) editor.select(at, { center: true }); quiet--;
    return now ? runNow(name) : run(name);
}
const taken = () => data.items.map((i) => i.name);
/** Adds a statement for a step on the shown table to the end of the program. */
function addStep(step) {
    const { item } = desk;
    if (!step) return;
    if (!item.variable) { app.status.error(`"${item.name}" needs a name in the program: const name = …`); return; }
    const code = editor.value, name = freeTitle(step.title, taken()), s = statement(scan(code), name, item.variable, step), text = s.text(s.variable), next = append(code, text);
    write(next, { at: next.lastIndexOf(text) + text.indexOf('=>') + 3, name }); tabs.select('step');
}
function join(k) { choose(k.from.name); addStep(joinStep(desk.item, data.items, k)); }
/** Takes a step or a table that nothing else uses out of the program. */
function remove(item) {
    const c = data.program.calls[item.call], code = editor.value;
    if (!c || code !== data.code) return;
    const figures = data.figures.find((f) => f.of === item);
    if (figures) { app.status.error(`"${figures.title}" uses it`); return; }
    write(`${code.slice(0, c.from)}${code.slice(c.to)}`.replace(/\n{3,}/g, '\n\n').trimStart(), { name: item.inputs[0] && item.inputs[0].name });
}
function remedy(f, r) {
    const item = mended(data.items.find((i) => i.name === f.where), data.items, f.column), next = withRemedy(editor.value, item, r, taken());
    if (!next || editor.value !== data.code) { app.status.error('The program has changed; run it first'); return; }
    write(next.code, { at: next.at, name: next.name }); tabs.select('step');
}
/** The odd values of a column put right, by a form. */
function correct(f) { attempt(async () => { const step = await oddForm(data.items.find((i) => i.name === f.where).table, f.column); if (step) remedy(f, step); }); }
/** One value put right: a cell that is double-clicked or typed on. */
const correctCell = ({ row, col }) => attempt(async () => {
    const { item } = desk, at = grid.source.idOf(row), k = grid.cols[col]?.key;
    if (document.getElementById('dialog') || at < 0 || !k || !item) return;
    const step = await cellForm(item.table, k, at); if (step) addStep(step);
});
/** Writes that a finding may stand, and why. */
async function accept(f) {
    const got = await askFor('This is fine', [{ name: 'why', label: 'Reason', value: '' }], 'Save', (v) => (v.why.trim() ? '' : 'Give a reason'));
    if (got) write(append(editor.value, `data.accept(${quote(f.where + (f.column ? `.${f.column}` : ''))}, ${quote(f.kind)}, ${quote(got.why.trim())});`), { name: desk.item && desk.item.name });
}
/** Goes to a row that a finding speaks of, whatever the grid is filtered to. */
function show(f, id) {
    choose(f.where, f.column || undefined);
    if (grid.source.rowOf(id) < 0) grid.clearFilters();
    const at = grid.source.rowOf(id);
    if (at >= 0) grid.select(at, f.column && desk.item.table.columns.has(f.column) ? f.column : grid.selection.col);
}

// --- figures ----------------------------------------------------------------------------------------------------
function addFigure(columns) {
    const { item } = desk;
    if (!item || !item.variable) return;
    const f = figureOf(item, columns);
    if (f) addResult(figureText(f, item.variable, freeResult(f.title)));
}
const freeResult = (t) => freeTitle(t, data.figures.map((x) => x.title));
/** A statement whose result stands in the last tab, at its end. */
function addResult(text) {
    const next = append(editor.value, text);
    return write(next, { at: next.lastIndexOf(text) }).then(() => { tabs.select('figures'); const all = $('figures').children; if (all.length) all[all.length - 1].scrollIntoView({ block: 'nearest' }); });
}
/** Asks something of the shown table (remedies.js's questionOf). */
function ask(kind, columns) {
    const { item } = desk;
    if (!item) return;
    if (!item.variable) { app.status.error(`"${item.name}" needs a name in the program: const name = …`); return; }
    const q = questionOf(kind, item, columns);
    if (q.why) app.status.error(q.why); else addResult(questionText(q, item.variable, freeResult(q.title)));
}
const chosenColumns = () => (grid ? [...new Set(grid.selection.ranges.flatMap((r) => Array.from({ length: r.c1 - r.c0 + 1 }, (_, k) => grid.cols[r.c0 + k].key)))] : []);
async function saveFigure(f, kind) {
    const [path] = [].concat((await showSaveFileDialogAsync(`${kind.toUpperCase()}|${kind}`, `${f.title}.${kind}`)) || []);
    if (path) attempt(() => { f.fig.save(path, kind === 'png' ? { dpi: 300 } : {}); app.status.ok(`Saved ${path}`); });
}
$('draw').onclick = () => { if (grid && desk.item) attempt(() => addFigure(chosenColumns().slice(0, 4))); };
$('ask').onclick = () => { const cols = chosenColumns(), one = desk.column; menu($('ask'), [{ title: cols.length > 1 ? `Compare ${cols.slice(0, 3).join(', ')}` : 'Compare selected columns', run: () => attempt(() => ask('compare', cols)) }, { title: `What goes with ${one}?`, run: () => attempt(() => ask('related', [one])) }, { title: 'What goes together?', run: () => attempt(() => ask('together', cols)) }]); };
$('keep').onclick = () => attempt(() => addStep(gridStep(grid, desk.item)));
$('verb').onclick = () => menu($('verb'), STEPS.map((kind) => ({ title: kind, run: () => attempt(async () => { const step = await stepForm(kind, desk.item, data.items, data.keys); if (step) addStep(step); }) })));
$('program').onclick = () => program();
$('undo').onclick = () => editor.undo(); $('redo').onclick = () => editor.redo();
const steps = () => { $('undo').disabled = !editor.doc.undos.length; $('redo').disabled = !editor.doc.redos.length; };
editor.on('change', steps); steps();

// --- files ---------------------------------------------------------------------------------------------------------
const slashes = (p) => p.replace(/\\/g, '/');
/** Statements that open files. Several that differ in a number alone are one table. */
function openPaths(paths) {
    paths = paths.map(slashes).map((p) => (data.root && p.startsWith(`${data.root}/`) ? p.slice(data.root.length + 1) : p));
    // An example that nobody has changed makes room for one's own tables.
    let code = desk.sample && editor.value === desk.sample.code ? '' : editor.value, name = null;
    const alike = paths.length > 1 && new Set(paths.map((p) => p.replace(/\d+/g, '#'))).size === 1, groups = alike ? [paths] : paths.map((p) => [p]), names = code ? taken() : [];
    for (const g of groups) {
        const plain = baseName(g[0]).replace(/\.gz$/i, '').replace(/\.[^.]+$/, ''), title = freeTitle(g.length > 1 ? plain.replace(/[\d_ -]+$/, '').replace(/^[\d_ -]+/, '') || 'files' : plain, names), v = nameFor(title, namesIn(scan(code)));
        names.push(title); name = title;
        code = append(code, `const ${v} = data.open(${g.length > 1 ? `[\n${g.map((p) => `    ${quote(p)},\n`).join('')}]` : quote(g[0])}${g.length > 1 || title !== plain ? `, { name: ${quote(title)} }` : ''});`);
    }
    desk.sample = null; tabs.select('column');
    return write(code, { name });
}
const open = () => attempt(async () => { const paths = [].concat((await showOpenFileDialogAsync(`Tables|${KINDS}`, true)) || []); if (paths.length) await openPaths(paths); });
$('open').onclick = $('begin').onclick = open;
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : []; if (files.length) { e.preventDefault(); attempt(() => openPaths(files)); } });

const mayLeave = () => editor.value === desk.saved || !editor.value.trim() || (desk.sample && editor.value === desk.sample.code) || confirm('The program has changes that are not saved. Leave them?');
function sample(id) { const s = SAMPLES.find((x) => x.id === id); desk.sample = s; desk.path = null; desk.saved = s.code; data.root = ''; desk.item = null; return write(s.code, { at: 0, name: null }); }
const trySample = (s) => { if (mayLeave()) attempt(() => sample(s.id)); };
for (const s of SAMPLES) $('samples').append(button(s.title, () => trySample(s)));
function blank() { if (!mayLeave()) return; desk.sample = null; desk.path = null; desk.saved = ''; data.root = ''; write('', { at: 0 }); }

/** A program from a file is shown and not run: it is code, and someone else may have written it. */
function load(path) {
    const text = require('fs').readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    clearTimeout(timer); data.turn++; desk.busy = false; desk.held = true; desk.sample = null; desk.path = path; desk.saved = text; data.root = slashes(path).replace(/\/[^/]*$/, '');
    quiet++; editor.value = text; editor.select(0); quiet--;
    put(null); program(true); app.status.ok('Read the program, then press Run');
}
const openProgram = () => attempt(async () => { if (!mayLeave()) return; const [path] = [].concat((await showOpenFileDialogAsync('Programs|js')) || []); if (path) load(path); });
function store(path) { require('fs').writeFileSync(path, editor.value); desk.path = path; desk.saved = editor.value; app.status.ok(`Saved ${path}`); }
const save = (ask) => attempt(async () => { const path = (!ask && desk.path) || [].concat((await showSaveFileDialogAsync('Programs|js', 'data.js')) || [])[0]; if (path) { store(path); flow(); } });
const exportTable = () => attempt(async () => {
    const { item } = desk;
    if (!item) return;
    const [path] = [].concat((await showSaveFileDialogAsync(`Tables|${WRITES}`, `${item.name.replace(/[^\p{L}\p{N} _-]+/gu, '')}.xlsx`)) || []);
    if (path) { const r = data.export(item.name, path); app.status.ok(`Saved ${r.path}`); }
});
$('file').onclick = () => menu($('file'), [
    { title: 'New', run: blank }, { title: 'Add tables…', key: 'Ctrl+O', run: open }, { title: 'Export this table…', run: exportTable, off: !desk.item }, null,
    { title: 'Open program…', run: openProgram }, { title: 'Save program', key: 'Ctrl+S', run: () => save(false) }, { title: 'Save program as…', run: () => save(true) }, null,
    ...SAMPLES.map((s) => ({ title: `Example: ${s.title}`, run: () => trySample(s) })),
]);
$('run').onclick = () => attempt(() => run());
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const does = { Enter: () => $('run').click(), s: () => save(e.shiftKey), S: () => save(true), o: open, ...(editor.focused ? {} : { z: () => editor.undo(), y: () => editor.redo() }) }[e.key];
    if (does && !document.getElementById('dialog')) { e.preventDefault(); e.stopPropagation(); does(); }
}, true);

// The program's height is dragged by the bar above it.
$('divide').addEventListener('mousedown', (e) => {
    if (e.target.closest('button, label')) return;
    e.preventDefault();
    const box = $('code'), y = e.clientY, h = box.clientHeight, move = (m) => { box.style.height = `${Math.max(80, Math.min(document.body.clientHeight - 380, h + y - m.clientY))}px`; }, up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
});

/** The page's own data, for programs and agents that drive it (agent.js). */
globalThis.data = agentOf(desk, { write, code: () => editor.value, scan, append, fresh, nameFor, namesIn, quote });
/** For the tests, which drive the page as a person does. */
globalThis.__data = { desk, data, editor, panels, heads, tabs, get grid() { return grid; }, choose, sample, openPaths, load, store, run, write, settled };
put(null);
