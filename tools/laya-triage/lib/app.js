// app.js — Triage's page: messages come in by paste, file or drop, the model
// puts each on a pile with its marks, a person moves those that are wrong or
// that it was unsure of, and the lot is saved as a table. The piles and the
// marks are the user's own to change. main.js calls start().

import { boot, $, h, clear, bindControl } from "/lib/kit/index.js";
import { ask } from "/lib/kit/float.js";
import { baseName, pickFile, pickFolder, pickSaveFile } from "/lib/kit/ml.js";
import { prefStore } from "/lib/kit/prefs.js";
import { levelMeter } from "/lib/kit/gauges.js";
import { canRun, loaded, modelFor, modelsHere } from "./model.js";
import { readMessages, tableOf } from "./messages.js";
import { MARKS, PILES, UNSURE, answerOf, marksOf, pileOf, questionsFor, readerOf, stateFor } from "./sorting.js";
import { SAMPLES } from "./samples.js";

const fs = require('fs');

export const prefs = prefStore('laya-triage.v2', { folder: '', sure: 0.5, piles: PILES, marks: MARKS });

/** What is on the page: items are { id, subject, body, answer, put } (put: the pile a person chose). */
export const desk = { items: [], chosen: null, busy: false, changed: false, error: '' };

let status, nextId = 1;
const pct = (x) => Math.round(100 * x) + '%';
const placeOf = (item) => pileOf(item, prefs.data.sure);
const sorted = () => desk.items.filter((i) => i.answer);

// ── sorting ──────────────────────────────────────────────────────────────────

/** Ask the model about `items`, all at once: it packs what waits into shared passes. */
async function sort(items) {
    if (!items.length || desk.busy) return;
    desk.busy = true;
    desk.error = '';
    render();
    try {
        const here = modelsHere(prefs.data.folder), { piles, marks } = prefs.data, has = Object.keys(here);
        if (!has.length) throw new Error('The model for this is not on the computer');
        const readers = new Map(items.map((i) => [i, has.length > 1 ? readerOf(i.subject + ' ' + i.body) : has[0]]));
        for (const reads of new Set(readers.values())) {
            if (!loaded[reads]) status.busy('Getting ready…');
            await modelFor(reads, here[reads]);
        }
        status.busy(`Sorting ${items.length}…`);
        await Promise.all(items.map(async (i) => {
            const reads = readers.get(i);
            const res = await loaded[reads].predictAsync(stateFor(i, reads), questionsFor(piles, marks, reads), { deadlineMs: 2000 });
            i.answer = answerOf(res, piles, marks, reads);
        }));
        const waiting = items.filter((i) => placeOf(i) === UNSURE).length;
        status.ok((items.length === 1 ? 'Sorted' : items.length + ' sorted') + (waiting ? `, ${waiting} for you to decide` : ''));
    } catch (e) {
        desk.error = e.message;
        desk.items = sorted();
        status.error(e.message);
    }
    desk.busy = false;
    render();
}

/** Put messages on the desk and sort them. */
export function add(messages) {
    if (desk.busy) return Promise.resolve();
    const items = messages.map((m) => ({ id: nextId++, subject: m.subject, body: m.body, answer: null, put: null }));
    desk.items.push(...items);
    desk.changed = items.length > 0 || desk.changed;
    return sort(items);
}

function addText() {
    const body = $('#text').value.trim();
    if (!body || desk.busy) return;
    $('#text').value = '';
    const before = desk.items.length;
    add([{ subject: '', body }]).then(() => {
        if (desk.error) $('#text').value = body;
        else choose(desk.items[before]);
    });
}

export function openFile(path) {
    let found;
    try { found = readMessages(fs.readFileSync(path, 'utf8'), path); } catch (_) { status.error(`${baseName(path)} could not be read`); return; }
    if (!found.length) { status.error(`There are no messages in ${baseName(path)}`); return; }
    add(found);
}

/** After the piles or the marks changed: everything again, what a person put stays where that pile is. */
function again(changes) {
    prefs.set(changes);
    for (const i of desk.items) if (i.put && !prefs.data.piles.some((p) => p.name === i.put)) i.put = null;
    if (desk.items.length) sort(desk.items);
    else render();
}

function saveTable() {
    const path = pickSaveFile('Table|csv', 'sorted.csv');
    if (!path) return;
    const { marks } = prefs.data, order = [UNSURE, ...prefs.data.piles.map((p) => p.name)];
    const rows = sorted().map((i) => ({ pile: placeOf(i), subject: i.subject, body: i.body, marks: marksOf(i, marks) }));
    rows.sort((a, b) => order.indexOf(a.pile) - order.indexOf(b.pile));
    try {
        fs.writeFileSync(path, tableOf(rows, marks.map((m) => m.name)));
        desk.changed = false;
        status.ok('Saved ' + baseName(path));
    } catch (_) { status.error('It could not be saved there'); }
}

// ── the piles and the marks ──────────────────────────────────────────────────

/** Ask for a name and its meaning; `i` is the one changed, or -1 for a new one. */
async function edit(kind, i) {
    const isPile = kind === 'piles', list = prefs.data[kind], old = list[i], key = isPile ? 'what' : 'ask';
    const fields = [
        { name: 'name', label: 'Name', kind: 'text', value: old ? old.name : '' },
        { name: key, label: isPile ? 'What belongs in it' : 'Mark a message when the answer is yes', kind: 'text', value: old ? old[key] : '' },
    ];
    if (old && list.length > (isPile ? 2 : 0)) fields.push({ name: 'gone', label: isPile ? 'Take this pile away' : 'Take this mark away', kind: 'check', value: false });
    const v = await ask(isPile ? 'Pile' : 'Mark', fields, 'OK', (x) => {
        const name = x.name.trim();
        if (x.gone) return '';
        if (!name) return 'It needs a name';
        if (name === UNSURE || list.some((o, j) => j !== i && o.name.toLowerCase() === name.toLowerCase())) return 'There is one of that name';
        return !isPile && !x.ask.trim() ? 'It needs a question' : '';
    });
    if (!v || desk.busy) return;
    const made = { name: v.name.trim(), [key]: v[key].trim() };
    if (old && !v.gone && made.name === old.name && made[key] === old[key]) return;
    if (isPile && old && !v.gone) for (const x of desk.items) if (x.put === old.name) x.put = made.name;
    const next = v.gone ? list.filter((_, j) => j !== i) : old ? list.map((o, j) => (j === i ? made : o)) : [...list, made];
    again({ [kind]: next });
}

// ── the page ─────────────────────────────────────────────────────────────────

export function move(item, pile) {
    item.put = pile;
    desk.changed = true;
    render();
}

function choose(item) { desk.chosen = item || null; render(); }

function card(item) {
    const place = placeOf(item), marks = marksOf(item, prefs.data.marks);
    return h('button.card', {
        class: item === desk.chosen ? 'on' : '', draggable: 'true', dataset: { id: String(item.id) },
        onclick: () => choose(item === desk.chosen ? null : item),
        ondragstart: (e) => e.dataTransfer.setData('text/x-message', String(item.id)),
    },
    item.subject ? h('b', null, item.subject) : null,
    h('span.words', null, item.body),
    marks.length || place === UNSURE ? h('span.marks', null,
        place === UNSURE ? h('span.mark.guess', null, item.answer.guess + '?') : null, ...marks.map((m) => h('span.mark', null, m))) : null);
}

function column(name, title, items) {
    const box = h('section.pile', { class: name === UNSURE ? 'unsure' : '', dataset: { pile: name } },
        h('header', null, title, h('span.count', null, items.length ? String(items.length) : '')),
        h('div.cards', null, ...items.map(card)));
    const over = (on) => box.classList.toggle('over', on);
    const ours = (e) => name !== UNSURE && e.dataTransfer.types.includes('text/x-message');
    box.addEventListener('dragover', (e) => { if (ours(e)) { e.preventDefault(); over(true); } });
    box.addEventListener('dragleave', () => over(false));
    box.addEventListener('drop', (e) => {
        over(false);
        const item = ours(e) && desk.items.find((i) => String(i.id) === e.dataTransfer.getData('text/x-message'));
        if (item) { e.preventDefault(); e.stopPropagation(); move(item, name); }
    });
    return box;
}

function bar(name, p, on) {
    const track = h('span.k-meter');
    levelMeter(track).set(p);
    return h('div.bar', { class: on ? 'on' : '' }, h('span', null, name), track, h('span', null, pct(p)));
}

function renderDetail() {
    const box = clear($('#detail')), item = desk.chosen;
    box.hidden = !item;
    if (!item) return;
    const { piles, marks } = prefs.data, place = placeOf(item);
    const to = h('select#move', { onchange: () => move(item, to.value) },
        place === UNSURE ? h('option', { value: '' }, UNSURE) : null,
        ...piles.map((p) => h('option', { value: p.name, selected: p.name === place }, p.name)));
    box.append(
        h('div.k-panel', null, item.subject ? h('h2', null, item.subject) : null, h('p', null, item.body)),
        h('div.k-panel', null, h('label.k-field', null, h('span', null, 'Pile'), to),
            ...piles.map((p) => bar(p.name, item.answer.piles[p.name], p.name === item.answer.guess))),
        marks.length ? h('div.k-panel', null, ...marks.map((m, i) => bar(m.name, item.answer.marks[i], item.answer.marks[i] >= 0.5))) : '',
        h('div.k-row', null, h('button', { onclick: () => { desk.items = desk.items.filter((i) => i !== item); choose(null); } }, 'Remove')));
}

function render() {
    if (desk.chosen && !desk.items.includes(desk.chosen)) desk.chosen = null;
    const { piles, marks } = prefs.data, items = sorted(), box = $('#piles'), scroll = box.scrollLeft;
    const first = (i) => (i.answer.marks[0] >= 0.5 ? 0 : 1);
    const on = (name) => items.filter((i) => placeOf(i) === name).sort((a, b) => first(a) - first(b) || a.id - b.id);
    clear(box).append(column(UNSURE, h('h2', null, UNSURE), on(UNSURE)),
        ...piles.map((p, i) => column(p.name, h('button', { title: p.what, disabled: desk.busy, onclick: () => edit('piles', i) }, p.name), on(p.name))),
        h('button#add-pile', { title: 'Another pile', disabled: desk.busy, onclick: () => edit('piles', -1) }, '+'));
    box.scrollLeft = scroll;
    clear($('#tags')).append(...marks.map((m, i) => h('button.small', { title: m.ask, disabled: desk.busy, onclick: () => edit('marks', i) }, m.name)),
        h('button.small#add-mark', { title: 'Another mark', disabled: desk.busy, onclick: () => edit('marks', -1) }, '+'));
    for (const id of ['#sort', '#open', '#samples'])$(id).disabled = desk.busy;
    for (const id of ['#save', '#empty']) $(id).disabled = desk.busy || !items.length;
    $('#start').hidden = desk.items.length > 0;
    renderDetail();
}

/** Say that the model is missing, with the way to point at it. */
function checkModel() {
    if (!canRun()) status.error('This needs a graphics card, or a build with the language models in it');
    else if (Object.keys(modelsHere(prefs.data.folder)).length) status.set('');
    else {
        status.warn('The Laya model is not on this computer. ');
        status.el.append(h('button.small#find', { onclick: () => {
            const dir = pickFolder('');
            if (!dir) return;
            prefs.set({ folder: dir });
            checkModel();
        } }, 'Choose its folder…'));
    }
}

export function start() {
    status = boot().status;
    const on = (id, fn) => $(id).addEventListener('click', fn);
    on('#sort', addText);
    on('#samples', () => add(SAMPLES));
    on('#open', () => { const p = pickFile('Messages|csv;tsv;txt'); if (p) openFile(p); });
    on('#save', saveTable);
    on('#empty', () => {
        if (desk.changed && !confirm('Clear the desk without saving the table?')) return;
        Object.assign(desk, { items: [], chosen: null, changed: false });
        status.set('');
        render();
    });
    $('#text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addText(); } });
    $('#sure').value = String(prefs.data.sure);
    bindControl('#sure', { out: '#sure-val', fmt: pct, onChange: (v) => { prefs.set({ sure: v }); render(); } });
    const main = $('.tr-main');
    document.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); main.classList.add('drop'); } });
    document.addEventListener('dragleave', () => main.classList.remove('drop'));
    document.addEventListener('drop', (e) => {
        main.classList.remove('drop');
        const f = e.dataTransfer.files[0];
        if (f && f.path) { e.preventDefault(); openFile(f.path); }
    });
    checkModel();
    render();
}
