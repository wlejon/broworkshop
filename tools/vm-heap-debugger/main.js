// Memory: what a program keeps in memory, what there is more of after using it,
// and what keeps it. It starts a bro app and looks into it as often as asked,
// or opens snapshots (.heapsnapshot: bro's, Chrome's or Node's).
//
// lib/program.js  the app that is looked at
// lib/analyze.js  a snapshot worked out (in lib/worker.js)
// lib/heap.js     one look, and what is asked of it
// lib/map.js      what holds the memory, as a map

import { $, boot, clear, fmtBytes, h, segmented } from '/lib/kit/index.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { baseName, pickFile, pickFolder, pickSaveFile } from '/lib/kit/ml.js';
import { readHeap } from './lib/heap.js';
import { HeapMap, LEGEND } from './lib/map.js';
import { Program, isApp } from './lib/program.js';

const fs = require('fs');

export const state = { program: null, looks: [], at: -1, base: null, view: 'kinds', sort: '', kind: '', chosen: -1, into: -1, busy: false };

const { status } = boot(), recent = recentFiles('memory');
const map = new HeapMap($('#map'), { pick: (i) => choose(i), into: (i) => { state.into = i; render(); } });
const views = segmented('#views', { kinds: 'Kinds', map: 'Map' }, { small: false, onChange: (v) => { state.view = v; render(); } });
const now = () => state.looks[state.at];
const signed = (n, text) => (n > 0 ? '+' : n < 0 ? '−' : '') + text(Math.abs(n));

// ── looking ──────────────────────────────────────────────────────────────────

async function busy(words, run) {
    if (state.busy) return;
    state.busy = true;
    status.busy(words);
    render();
    try { status.set((await run()) || ''); } catch (e) { status.error(e.message); }
    state.busy = false;
    render();
}

function take(heap) {
    state.looks.push(heap);
    show(state.looks.length - 1);
}

/** Show a look, against the one before it. */
function show(k) {
    Object.assign(state, { at: k, base: state.looks[k - 1] || null, into: -1, sort: '' });
    choose(-1, state.kind && now().places.has(state.kind) ? state.kind : '');
}

function forget() {
    if (state.program) state.program.stop();
    Object.assign(state, { program: null, looks: [], at: -1, base: null, kind: '', chosen: -1, into: -1 });
}

export function openApp(dir) {
    if (!isApp(dir)) { status.error(`There is no app in ${baseName(dir)}`); return Promise.resolve(); }
    return busy('Starting it…', async () => {
        forget();
        const program = await Program.start(dir, () => {
            if (state.program !== program) return;
            state.program = null;
            status.set(`${program.title} has been closed`);
            render();
        });
        state.program = program;
        recent.add(dir);
        render();
        status.busy('Looking…');
        take(await readHeap(await program.look(), { title: program.title }));
        return `Use ${program.title}, then look again`;
    });
}

export function look() {
    return busy('Looking…', async () => {
        const before = now(), heap = await readHeap(await state.program.look(), { title: state.program.title });
        take(heap);
        const more = heap.total - before.total;
        return more > 0 ? `${fmtBytes(more)} more than before` : 'No more than before';
    });
}

export function openSnapshot(path) {
    return busy('Reading it…', async () => {
        if (fs.statSync(path).size > 500e6) throw new Error('It is too big: over 500 MB');
        const heap = await readHeap(fs.readFileSync(path, 'utf8'), { title: baseName(path), at: fs.statSync(path).mtime });
        if (state.program) forget();
        recent.add(path);
        take(heap);
    });
}

const open = (path) => (fs.statSync(path).isDirectory() ? openApp(path) : openSnapshot(path));

// ── the page ─────────────────────────────────────────────────────────────────

export function choose(i, kind = i < 0 ? '' : now().kinds[now().kind[i]].name) {
    if (kind && i < 0) { const [most] = now().ways(kind, state.base); i = most ? most.i : -1; }
    Object.assign(state, { chosen: i, kind });
    render();
}

function renderLooks() {
    const most = Math.max(...state.looks.map((l) => l.total));
    clear($('#looks')).append(...state.looks.map((l, k) => h('button.look', { class: k === state.at ? 'on' : '', title: l.title, onclick: () => show(k) },
        h('b', null, fmtBytes(l.total)), h('i', { style: { width: `${Math.max(3, (100 * l.total) / most)}%` } }),
        h('span', null, state.program || !/\./.test(l.title) ? l.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : l.title))));
    $('#base-row').hidden = state.looks.length < 2;
    clear($('#base')).append(h('option', { value: '-1' }, 'Nothing'), ...state.looks.map((l, k) => (k === state.at ? '' : h('option', { value: String(k) }, `Look ${k + 1}, ${fmtBytes(l.total)}`))));
    $('#base').value = String(state.looks.indexOf(state.base));
}

const COLUMNS = [['name', ''], ['count', 'How many'], ['more', 'More'], ['size', 'Size'], ['holds', 'With what they hold'], ['bigger', 'More held']];
// What there is more of comes first, then what holds more without being more.
const grown = (r) => (r.more > 0 ? 1 : 0);

function renderTable() {
    const { base } = state, columns = COLUMNS.filter(([k]) => base || (k !== 'more' && k !== 'bigger')), find = $('#find').value.trim().toLowerCase();
    const sort = columns.some(([k]) => k === state.sort) ? state.sort : base ? '' : 'holds';
    const rows = now().list(base).filter((r) => !find || r.name.toLowerCase().includes(find));
    rows.sort((a, b) => (!sort ? grown(b) - grown(a) || b.bigger - a.bigger || b.holds - a.holds : sort === 'name' ? a.name.localeCompare(b.name) : b[sort] - a[sort] || b.size - a.size));
    const delta = (n, text) => h('td', { class: n > 0 ? 'up' : n < 0 ? 'down' : '' }, n ? signed(n, text) : '');
    clear($('#table thead')).append(h('tr', null, ...columns.map(([k, name]) => h('th', { class: k === sort ? 'on' : '', dataset: { sort: k }, onclick: () => { state.sort = k; render(); } }, name))));
    clear($('#table tbody')).append(...rows.slice(0, 300).map((r) => h('tr', { class: r.name === state.kind ? 'on' : '', dataset: { kind: r.name }, onclick: () => choose(-1, r.name) },
        ...columns.map(([k]) => (k === 'name' ? h('td', { title: r.name }, r.name) : k === 'count' ? h('td', null, String(r.count)) : k === 'more' ? delta(r.more, String) : k === 'bigger' ? delta(r.bigger, fmtBytes) : h('td', null, fmtBytes(r[k])))))));
}

function renderMap() {
    const heap = now(), at = state.into < 0 ? heap.top : state.into, trail = [];
    for (let i = at; i !== heap.top && i !== 0xffffffff; i = heap.above[i]) trail.unshift(i);
    clear($('#crumbs')).append(...(trail.length ? [heap.top, ...trail] : []).map((i, k, all) => h('button.small', { disabled: k === all.length - 1, onclick: () => { state.into = i === heap.top ? -1 : i; render(); } }, heap.label(i))));
    map.show(heap, at, state.chosen);
}

function renderDetail() {
    const box = clear($('#detail')), heap = now(), i = state.chosen;
    box.hidden = i < 0;
    if (i < 0) return;
    const one = (k, fresh, on) => h('button', { class: on ? 'on' : '', onclick: () => choose(k) }, h('span', null, heap.label(k, true)), fresh ? h('span.new', null, 'new') : '', h('span', null, fmtBytes(heap.holds[k])));
    const which = heap.members(state.kind, state.base), way = heap.way(i), held = heap.held(i, 30);
    const ways = which.length > 1 ? heap.ways(state.kind, state.base) : [], all = ways.reduce((a, w) => a + w.count, 0), at = ways.findIndex((w) => w.i === i);
    const inside = state.view === 'map' && held.length && i !== state.into;
    box.append(h('div.k-panel', null, h('h2', null, heap.nameOf(i)), h('span.dim', null, `${fmtBytes(heap.holds[i])} would go with it`),
        inside ? h('button#inside', { onclick: () => { state.into = i; render(); } }, 'Look inside') : ''),
        h('div.k-panel', null, h('h3', null, 'Kept by', at >= 0 && ways.length > 1 ? h('span#so', null, `${ways[at].count} of ${all} like this`) : '',
            at >= 0 && ways.length > 1 ? h('button.small#another', { onclick: () => choose(ways[(at + 1) % ways.length].i) }, 'Another way') : ''), h('div.way', null, ...way.map((w) => h('button', { onclick: () => choose(w.i) },
            h('span.via', null, w.root ? w.root : w.via), h('span.what', null, w.name))))),
        held.length ? h('div.k-panel', null, h('h3', null, 'What it holds'), h('div.list', null, ...held.map((k) => one(k, heap.isNew(k, state.base), false)))) : '',
        which.length > 1 ? h('div.k-panel', null, h('h3', null, `All ${heap.kinds[heap.places.get(state.kind)].count} of them`), h('div.list#which', null, ...which.map((m) => one(m.i, m.fresh, m.i === i)))) : '');
}

function render() {
    const any = state.looks.length > 0, { program } = state;
    $('#title').textContent = any ? now().title : program ? program.title : 'Memory';
    $('#look').hidden = $('#stop').hidden = !program;
    $('#save').hidden = !any;
    for (const id of ['#look', '#stop', '#open-app', '#open-file', '#save']) $(id).disabled = state.busy;
    $('#open-app').hidden = $('#open-file').hidden = !any && !program;
    $('#start').hidden = any || !!program;
    $('#desk').hidden = !any;
    if (!any) {
        $('#detail').hidden = true;
        startScreen('#start', { begin: [['Open an app…', pickApp], ['Open a snapshot…', pickSnapshot]], recent: recent.files, open });
        for (const b of $('#start').querySelectorAll('button')) b.disabled = state.busy;
        return;
    }
    const kinds = state.view === 'kinds';
    views.value = state.view;
    $('#table').hidden = $('#find').hidden = !kinds;
    $('#map').hidden = $('#legend').hidden = $('#crumbs').hidden = kinds;
    renderLooks();
    renderDetail();
    if (kinds) renderTable(); else renderMap();
}

function pickApp() { const dir = pickFolder(''); if (dir) openApp(dir); }
function pickSnapshot() { const f = pickFile('Heap snapshot|heapsnapshot;json'); if (f) openSnapshot(f); }

$('#legend').append(...LEGEND.map(([name, colour]) => h('span', null, h('i', { style: { background: colour } }), name)));
$('#open-app').addEventListener('click', pickApp);
$('#open-file').addEventListener('click', pickSnapshot);
$('#look').addEventListener('click', look);
$('#stop').addEventListener('click', () => state.program.stop());
$('#find').addEventListener('input', () => renderTable());
$('#base').addEventListener('change', () => { state.base = state.looks[Number($('#base').value)] || null; state.sort = ''; render(); });
$('#save').addEventListener('click', () => {
    const to = pickSaveFile('Heap snapshot|heapsnapshot', `${now().title.replace(/[\\/:*?"<>|]/g, '')}.heapsnapshot`);
    if (!to) return;
    try { fs.writeFileSync(to, now().text); status.ok(`Saved ${baseName(to)}`); } catch { status.error('It could not be saved there'); }
});
document.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f && f.path) { e.preventDefault(); open(f.path); } });
addEventListener('beforeunload', () => { if (state.program) state.program.stop(); });
render();
