// apps/figures — figures from a table: open or paste one, choose the kind and the
// columns. A figure is its code; the controls (panel.js) and the editor write the
// same text, and undo goes back over both and over the table.
import { boot } from '/lib/kit/app.js';
import { clear, h } from '/lib/kit/dom.js';
import { ask, menu } from '/lib/kit/float.js';
import { found, tabs as makeTabs } from '/lib/kit/ui.js';
import { codeEditor } from '/lib/code/index.js';
import { figure, marks, transform } from '/lib/figure/index.js';
import { toTable } from '/lib/figure/data.js';
import { parseTable } from '/lib/frame/index.js';
import { KINDS as FILES, baseName, openSource } from '/lib/frame/open.js';
import { Call, written } from './call.js';
import { EXAMPLES, GROUPS } from './examples.js';
import { columnsOf, suits } from './kinds.js';
import { Panel } from './panel.js';
import { TableView } from './table.js';
import { data } from './data.js';

const app = boot({ title: 'Figures' }), $ = (s) => document.querySelector(s), fs = require('fs');
/** `rows` is the table, a Map of columns by name in their order, or null for an example, whose data its code names. */
const state = { name: '', path: null, rows: null, code: '', fig: null, saved: null, past: [], future: [], last: '', timer: 0 };
const attempt = async (fn) => { try { await fn(); } catch (e) { app.status.error(e.message || String(e)); } };

const editor = codeEditor('#code', { value: '', language: 'javascript', theme: 'dark', minimap: false, wrap: true });
const tabs = makeTabs('#tabs', { onChange: (id) => { if (id === 'data') table.show(state.rows, state.fig); } });
const panel = new Panel((code, what) => change({ code }, what));
const table = new TableView({ change: (rows, what, code = state.code) => change({ rows, code }, what), turn: (rows) => change({ rows, code: titled(begin(rows)) }, ''), undo: () => undo(), redo: () => redo(), status: app.status });

/** Runs code that returns a figure; `rows` is the opened table in it, `data` the examples' data. */
export function run(code, rows = state.rows) {
    const scope = { ...marks, transform, data, rows: rows && filled(rows), figure };
    const made = new Function(...Object.keys(scope), code)(...Object.values(scope));
    if (!made || !made.drawn) throw new Error('The code has to return a figure: return figure(rows, { ... })');
    return made;
}

/** Draws what the code says. While it does not run, the last good figure stays. */
function draw() {
    clearTimeout(state.timer);
    let fig, faults;
    try { fig = run(state.code); faults = fig.check(); } catch (e) {
        $('#wrong').textContent = e.message || String(e); $('#wrong').hidden = false;
        app.status.error(e.message || String(e));
        return false;
    }
    $('#wrong').hidden = true;
    state.fig = fig;
    clear($('#on')).append(fig.element); fill();
    const bad = faults.filter((f) => f.severity !== 'note').length;
    $('#check-tab').textContent = bad ? `Check · ${bad}` : 'Check ✓'; $('#check-tab').classList.toggle('warn', bad > 0);
    clear($('#faults')).append(...(faults.length ? faults.map(fault) : [h('p', null, 'Nothing to mend.')]));
    $('#describe').textContent = fig.describe().text;
    panel.show(state.code, fig);
    app.status.ok('');
    return true;
}

/** The whole figure, as large as there is room for. */
function fill() {
    const room = $('.sheet'), { fig } = state;
    if (!fig || !room.clientWidth) return;
    const { w, h: high } = fig.mount(), pad = 2 * parseFloat(getComputedStyle(room).paddingLeft);
    for (const el of document.querySelectorAll('.at')) el.remove();
    fig.mount().enlarge(Math.min(2.5, Math.max(0.4, Math.min((room.clientWidth - pad) / w, (room.clientHeight - pad) / high))));
}
new ResizeObserver(fill).observe($('.sheet'));

/** A fault as a row; a click shows where it is. */
function fault(f) {
    const row = found({ what: f.what, detail: f.remedy.replace(/`/g, ''), badge: f.severity, tone: { error: 'err', warning: 'warn' }[f.severity] || '', go: () => {
        const was = row.classList.contains('on');
        for (const el of document.querySelectorAll('.at')) el.remove();
        for (const el of $('#faults').children) el.classList.remove('on');
        if (was || !f.where) return;
        row.classList.add('on');
        const t = state.fig.mount().times, { x, y, w, h: high } = f.where;
        $('#on').append(h('div.at', { style: { left: `${x * t - 4}px`, top: `${y * t - 4}px`, width: `${w * t + 4}px`, height: `${high * t + 4}px` } }));
    } });
    return row;
}

// --- changes -----------------------------------------------------------------------------------

const now = () => ({ code: state.code, rows: state.rows });
/** A step. Changes by one control within a second and a half are one step. */
function change(next, what) {
    const at = Date.now();
    if ((next.code ?? state.code) === state.code && (next.rows === undefined || next.rows === state.rows)) return;
    if (!(what && what === state.last && at - state.when < 1500)) { state.past.push(now()); if (state.past.length > 300) state.past.shift(); }
    state.last = what; state.when = at; state.future.length = 0;
    put({ ...now(), ...next });
}
function put(next) {
    const rows = next.rows !== state.rows;
    state.code = next.code; state.rows = next.rows;
    if (editor.value !== state.code) editor.value = state.code;
    draw(); buttons();
    if (rows && tabs.current === 'data') table.show(state.rows, state.fig);
}
function undo() { if (!state.past.length) return; state.future.push(now()); state.last = ''; put(state.past.pop()); }
function redo() { if (!state.future.length) return; state.past.push(now()); state.last = ''; put(state.future.pop()); }
function buttons() {
    $('#undo').disabled = !state.past.length; $('#redo').disabled = !state.future.length;
    $('#name').textContent = `${state.name}${changed() ? ' •' : ''}`; $('#file').title = state.path || '';
}
const changed = () => state.saved !== null && (state.saved.code !== state.code || state.saved.rows !== state.rows);
const mayGo = () => !changed() || confirm(`Leave “${state.name}” without saving it?`);

editor.on('change', () => {
    if (editor.value === state.code) return;
    clearTimeout(state.timer);
    state.timer = setTimeout(() => change({ code: editor.value }, 'code'), 350);
});

// --- figures to work on ------------------------------------------------------------------------

/** Takes up a figure: its name, its code and its table. */
function take({ name, code, rows = null, path = null }) {
    Object.assign(state, { name, code, rows, path, past: [], future: [], last: '', fig: null });
    state.saved = now();
    document.body.classList.remove('at-wall');
    editor.value = code;
    clear($('#on'));
    draw(); buttons(); table.show(rows, state.fig);
}

export function show(id) { const e = EXAMPLES.find((q) => q.id === id); tabs.select('chart'); take({ name: e.title, code: e.code }); }

/** The code of the figure that suits these columns best. */
function begin(rows) {
    const cols = columnsOf(toTable(rows)), s = suits(cols), lines = [], lying = s.kind === 'bar' && cols.some((c) => c.name === s.y && c.type !== 'number');
    for (const k of ['x', 'y', 'color']) if (s[k] !== undefined) lines.push(`  ${k}: ${lying && k === 'y' ? `{ value: ${written(s[k])}, order: 'value' }` : written(s[k])},`);
    return `return figure(rows, {\n${lines.join('\n')}\n  marks: [${s.kind}(${s.kind === 'bar' && Array.isArray(s.y) ? "{ layout: 'dodge' }" : ''})],\n});`;
}

/** Other code, with the words of the figure there is. */
function titled(code) {
    const old = new Call(state.code);
    for (const k of ['title', 'subtitle', 'caption', 'size', 'theme']) if (old.get(k) !== null) code = new Call(code).set(k, old.get(k));
    return code;
}

/** Columns out of a table of lib/frame. */
const columns = (t) => {
    const f = toTable(t);
    if (!f.n) throw new Error('There are no rows in this');
    // A day is written as one, so that it is the same day in every time zone.
    return new Map(f.names.map((k) => [k, f.days?.has(k) ? Array.from(f.column(k), (v) => (v instanceof Date && !isNaN(v) ? v.toISOString().slice(0, 10) : null)) : f.column(k)]));
};
/** The rows in which there is anything: one just added is not yet part of the figure. */
function filled(rows) {
    const lists = [...rows.values()], last = lists[0].length - 1, empty = (i) => lists.every((v) => v[i] === null || v[i] === undefined || v[i] === '');
    if (last > 20000 || !Array.from({ length: last + 1 }, (_, i) => i).some(empty)) return rows;
    return new Map([...rows].map(([k, v]) => [k, Array.from(v).filter((_, i) => !empty(i))]));
}

function start(rows, name) { tabs.select('chart'); take({ name, code: begin(rows), rows }); app.status.ok(`${toTable(rows).n.toLocaleString('en-US')} rows`); }

function openPath(path) {
    if (!/\.figure$/i.test(path)) {
        const t = openSource(path), left = [t.notes.above?.length && 'the lines above the table', t.notes.total && 'its last row, a total'].filter(Boolean);
        start(columns(t), baseName(path).replace(/\.[^.]+$/, ''));
        if (left.length) app.status.ok(`${t.rowCount.toLocaleString('en-US')} rows, without ${left.join(' and ')}`);
        return;
    }
    const f = JSON.parse(fs.readFileSync(path, 'utf8'));
    if (f.figure !== 1) throw new Error('This is no figure saved here');
    const rows = f.rows && new Map(f.rows);
    if (rows) for (const k of f.dates || []) rows.set(k, rows.get(k).map((v) => (v === null ? null : new Date(v))));
    tabs.select('chart');
    take({ name: baseName(path).replace(/\.figure$/i, ''), code: f.code, rows, path });
}
async function open() {
    if (!mayGo()) return;
    const [path] = [].concat(await showOpenFileDialogAsync(`Tables and figures|figure;${FILES}`, false) || []);
    if (path) { app.status.busy('Opening…'); setTimeout(() => attempt(() => openPath(path)), 30); }
}
async function save(as = false) {
    let path = state.path;
    if (!path || as) [path] = [].concat(await showSaveFileDialogAsync('Figure|figure', path || `${state.name}.figure`) || []);
    if (!path) return;
    const dates = [...(state.rows || [])].filter(([, v]) => Array.from(v).some((q) => q instanceof Date)).map(([k]) => k);
    fs.writeFileSync(path, JSON.stringify({ figure: 1, code: state.code, rows: state.rows && [...state.rows].map(([k, v]) => [k, Array.from(v)]), dates }));
    state.path = path; state.name = baseName(path).replace(/\.figure$/i, ''); state.saved = now();
    buttons(); app.status.ok(`Saved ${path}`);
}
async function exportAs(kind, title) {
    const [path] = [].concat(await showSaveFileDialogAsync(`${title}|${kind}`, `${(state.fig.spec.title || state.name).replace(/[\\/:*?"<>|]/g, '')}.${kind}`) || []);
    if (!path) return;
    state.fig.save(path, kind === 'png' ? { dpi: 300 } : {}); app.status.ok(`Saved ${path}`);
}
async function copyPicture() { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([state.fig.png({ dpi: 192 })], { type: 'image/png' }) })]); app.status.ok('Copied'); }

// --- the page ----------------------------------------------------------------------------------

for (const [group, list] of GROUPS) $('#wall').append(h('h2', null, group), h('div.row', null, list.map(([id, title]) => h('button', { dataset: { id }, onclick: () => attempt(() => show(id)) }, h('img', { src: `/app/small/${id}.png`, alt: '' }), h('span', null, title)))));

$('#wall-button').onclick = () => { if (!mayGo()) return; state.saved = null; document.body.classList.add('at-wall'); };
$('#new').onclick = () => attempt(() => { if (!mayGo()) return; start(new Map([['Name', ['First', 'Second', 'Third', 'Fourth']], ['Value', [4, 7, 3, 5]]]), 'New figure'); tabs.select('data'); table.show(state.rows, state.fig); });
$('#open').onclick = () => attempt(open);
$('#undo').onclick = undo; $('#redo').onclick = redo;
$('#by-hand').onclick = () => tabs.select('code');
$('#file').onclick = () => menu($('#file'), [
    { title: 'Open…', key: 'Ctrl+O', run: () => attempt(open) },
    { title: 'Save', key: 'Ctrl+S', run: () => attempt(save) },
    { title: 'Save as…', run: () => attempt(() => save(true)) },
]);
$('#export').onclick = () => menu($('#export'), [
    { title: 'Picture', key: 'PNG', run: () => attempt(() => exportAs('png', 'Picture')) },
    { title: 'Drawing', key: 'SVG', run: () => attempt(() => exportAs('svg', 'Drawing')) },
    { title: 'Document', key: 'PDF', run: () => attempt(() => exportAs('pdf', 'PDF')) },
    null,
    { title: 'Copy as picture', run: () => attempt(copyPicture) },
]);

document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase(), typing = !!e.target.closest?.('#code, #dialog'), here = !document.body.classList.contains('at-wall');
    const act = key === 'o' ? () => attempt(open) : !here ? null : key === 's' ? () => attempt(() => save(e.shiftKey)) : typing ? null : key === 'z' && !e.shiftKey ? undo : key === 'y' || key === 'z' ? redo : null;
    if (act) { e.preventDefault(); act(); }
});
// Cells copied from a spreadsheet become a figure.
const isTable = (text) => /[\t,;].*\n|\n.*[\t,;]/.test(text);
const pasted = (text) => { if (mayGo()) attempt(() => start(columns(parseTable(text, { format: text.includes('\t') ? 'tsv' : 'csv' })), 'Pasted table')); };
document.addEventListener('paste', (e) => {
    if (e.target.closest?.('input, textarea, #code, #grid, #dialog')) return;
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!isTable(text)) return;
    e.preventDefault();
    pasted(text);
});
$('#paste').onclick = () => attempt(async () => {
    const text = await navigator.clipboard.readText();
    if (!isTable(text)) throw new Error('Copy some cells of a spreadsheet first, with their headings');
    pasted(text);
});

/** For the tests, which drive the page as a person does. */
globalThis.__figures = { run, show, state, editor, panel, table, openPath, ask };
