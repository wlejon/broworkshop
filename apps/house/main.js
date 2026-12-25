// apps/house: a house said in words, changed in words or by hand on its plan, seen from outside and within.
// The house and its history are the Desk's (desk.js); this file shows them and hands on what is done.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { Building, drawPlan, flowering, gardenSheet, Grounds, MONTHS, planSheet, quantities, Sheet, shopping, sunHours, toIFC, View, writeDrawings } from '/lib/building/index.js';
import { bungalow, cabin } from '/lib/building/examples/houses.js';
import { boxOf } from '/lib/building/plane.js';
import { Desk } from './desk.js';
import { GardenView } from './garden.js';
import { PlanView, plainRemedy } from './plan.js';
import { Space } from './space.js';
import { EXAMPLES, roomOf } from './words.js';
import { ofGarden } from '/lib/building/garden/words.js';

const app = boot({ title: 'House' }), fs = require('fs');
const el = ids('open', 'samples', 'undo', 'redo', 'sheets', 'save', 'log', 'cards', 'say', 'words', 'floors', 'dims', 'furniture', 'whole', 'plan', 'garden', 'seasonbar', 'year', 'month', 'modes', 'rooms', 'hour', 'space', 'walkbar', 'play', 'along', 'where', 'facts', 'total', 'table', 'point');
const SAMPLES = { 'A house for four': EXAMPLES.none[0], 'A bungalow in an L': bungalow, 'A cabin': cabin, 'A bungalow for two': EXAMPLES.none[1], 'A flat': EXAMPLES.none[2] };
const euros = (v) => Math.round(v).toLocaleString('en-US');
let facts = 'cost';

const desk = new Desk((what) => { if (what === 'state') show(); else if (what === 'plans') cards(); else busy(); });
const plan = new PlanView(el.plan, {
    commit: (building, said) => attempt(() => told(desk.change(() => ({ building, said })))),
    change: (act, said) => attempt(() => told(desk.change((b) => { act(b); }, said))),
    mend: (fault) => attempt(() => told(desk.mend(fault))),
    stand: (room) => space.look({ kind: 'room', id: room.id }),
    say: (sentence) => say(sentence),
    note: (text) => { el.point.textContent = text; },
    floor: () => floors(),
});
const garden = new GardenView(el.garden, { change: plan.hooks.change, say: plan.hooks.say, note: plan.hooks.note });
const space = new Space(el.space, (what) => { if (what === 'mode') modes(); walk(); });

// ---- What is said, and what comes back ----

/** A place for a sentence and its reply, the newest at the top, next to where one writes. */
function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn, box) { try { return await fn(); } catch (e) { const text = e.message.replace(/^building: (.)/, (_, c) => c.toUpperCase()); line('bad', text, box); app.status.error(text); if (garden.root.hidden) plan.draw(); else garden.draw(); return undefined; } }
function told({ said, more }) { const text = [`${said[0].toUpperCase()}${said.slice(1)}.`, ...more].join('\n'); line('reply', text); app.status.ok(text.split('\n')[0]); return text; }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be. */
async function tell(sentence, box = talk()) {
    line('me', sentence, box);
    const before = desk.building, reply = await desk.say(sentence);
    line('reply', reply, box);
    app.status.ok(reply.split('\n')[0]);
    // What was changed is shown: the garden when it was about that.
    if (desk.building !== before && desk.building && desk.building.grounds && ofGarden(sentence)) openGarden(true);
    return reply;
}
const say = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
el.say.onsubmit = (e) => { e.preventDefault(); const sentence = el.words.value.trim(); if (!sentence) return; el.words.value = ''; say(sentence); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });
el.words.placeholder = 'Say what you want: "a house for four", "make the kitchen bigger", "what does it cost?"';
function hints(list, box) { line('hint', 'For example:', box); for (const t of list) box.append(h('button.try', { type: 'button', onclick: () => say(t) }, t)); }

// ---- Showing ----

function show() {
    const { building, checked } = desk.now;
    plan.show(building, checked.faults);
    garden.show(building, checked.faults);
    space.show(building);
    el.seasonbar.hidden = !(building && building.grounds);
    el.undo.disabled = !desk.canUndo;
    el.redo.disabled = !desk.canRedo;
    if (el.undo.disabled) el.undo.title = ''; else el.undo.title = `Undo: ${desk.now.said}`;
    floors(); whole(); rooms(); amounts();
}
function busy() { el.say.classList.toggle('busy', desk.busy); if (desk.busy) app.status.busy('Looking for plans...'); else app.status.ok('Ready'); }
function floors() {
    const { building, checked } = desk.now;
    clear(el.floors);
    if (!building) return;
    const inGarden = !el.garden.hidden, tab = (name, on, act, count) => el.floors.append(h('button', { type: 'button', class: on ? 'active' : '', onclick: act }, name, count ? h('span.count', { title: `${count} finding${count > 1 ? 's' : ''}` }, String(count)) : null));
    building.storeys.forEach((s, n) => tab(s.name, !inGarden && n === plan.floor, () => turn(n), checked.faults.filter((f) => plan.whereOf(f).floor === n).length));
    tab('Garden', inGarden, () => openGarden(true), checked.faults.filter((f) => f.garden).length);
}
/** Shows the garden in the middle, or the floor again. */
function openGarden(on) {
    el.garden.hidden = !on;
    el.plan.hidden = on;
    for (const l of document.querySelectorAll('.indoors')) l.hidden = on;
    floors();
    if (on) { garden.draw(); if (space.mode.kind !== 'outside') space.look({ kind: 'outside' }); } else plan.draw();
}
function turn(n) { if (!el.garden.hidden) openGarden(false); plan.turnTo(n); floors(); if (space.mode.kind === 'open') space.look({ kind: 'open', floor: n }); }
/** Findings that are of the whole house and so have no place on the plan. */
function whole() {
    const list = desk.now.building ? desk.now.checked.faults.filter((f) => !f.garden && !plan.whereOf(f).at) : [];
    clear(el.whole);
    el.whole.hidden = !list.length;
    for (const f of list) el.whole.append(h('div', null, h('span', null, `${f.says} ${plainRemedy(f.remedy)}`), h('button', { type: 'button', onclick: () => plan.hooks.mend(f) }, 'Mend it')));
}
/** The plans that were found for a brief, small, to choose from. */
function cards() {
    clear(el.cards);
    if (!desk.plans) return;
    desk.plans.options.forEach((o, i) => {
        const c = h('canvas', { width: 180, height: 132 }), paper = [60, 44], sheet = new Sheet({ paper }), { size, middle } = boxOf(o.building.plan(0).outline), scale = 1000 * Math.max(size[0] / 54, size[1] / 39), k = 1000 / scale;
        drawPlan(new View(sheet, [paper[0] / 2 - middle[0] * k, paper[1] / 2 + middle[1] * k], scale), o.building, 0, { dims: false, furniture: false, names: false, floors: false });
        sheet.paint(c.getContext('2d'), 3);
        el.cards.append(h('button', { type: 'button', class: i === desk.plans.chosen ? 'active' : '', title: [...o.reasons, ...o.faults].join('\n'), onclick: () => attempt(() => { desk.pick(i); app.status.ok(`Plan ${'ABCDEFGH'[i]}`); }) }, c, h('b', null, `Plan ${'ABCDEFGH'[i]}, ${o.building.area.toFixed(0)} m²`), o.faults.length ? `${o.faults.length} against it` : 'nothing against it'));
    });
}

// ---- In space ----

function rooms() {
    clear(el.rooms).append(h('option', { value: '' }, 'Stand in...'));
    if (desk.building) for (const r of desk.building.rooms) if (r.id) el.rooms.append(h('option', { value: r.id }, r.name));
    modes();
}
function modes() {
    const { mode } = space;
    for (const b of el.modes.querySelectorAll('button')) b.classList.toggle('active', b.dataset.mode === mode.kind);
    el.rooms.value = mode.kind === 'room' ? mode.id : '';
    el.walkbar.hidden = mode.kind !== 'walk';
}
function walk() {
    if (space.mode.kind === 'walk' && space.tour) {
        el.play.textContent = space.playing ? 'Stand still' : 'Walk on';
        el.along.max = String(space.tour.seconds);
        el.along.value = String(space.t);
        el.where.textContent = space.stop ? space.stop.room : 'At the door';
    }
    const { eye } = space, key = eye ? [...eye.at, ...eye.way, eye.floor].map((v) => v.toFixed(2)).join() : '';
    if (key === walk.key) return;
    walk.key = key;
    plan.setEye(eye);
}
el.modes.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) space.look(b.dataset.mode === 'open' ? { kind: 'open', floor: plan.floor } : { kind: b.dataset.mode }); });
el.rooms.onchange = () => { if (el.rooms.value) space.look({ kind: 'room', id: el.rooms.value }); };
el.hour.oninput = () => space.setTime({ hour: Number(el.hour.value) });
MONTHS.forEach((m, i) => el.month.append(h('option', { value: String(i + 1) }, `in ${m}`)));
el.month.value = '6';
function setSeason(season) { garden.setSeason(season); space.setSeason(season); el.year.value = String(garden.season.year); el.month.value = String(garden.season.month); }
el.year.onchange = () => setSeason({ year: Number(el.year.value) });
el.month.onchange = () => setSeason({ month: Number(el.month.value) });
el.play.onclick = () => space.play();
el.along.oninput = () => { space.playing = false; space.seek(Number(el.along.value)); };

// ---- What it takes ----

function amounts() {
    const { building, checked, cost } = desk.now, box = clear(el.table);
    el.total.textContent = building ? `about ${euros(Math.round(cost.total / 1000) * 1000)} EUR` : '';
    for (const b of el.facts.querySelectorAll('button')) b.classList.toggle('active', b.dataset.facts === facts);
    if (!building) return;
    const rows = (head, list, kind = () => '') => h('table', null, h('tr', null, ...head.map((t) => h('th', null, t))), ...list.map((r) => h('tr', { class: kind(r) }, ...r.map((t, i) => h('td', { class: facts === 'cost' && i === 1 ? 'what' : '' }, t)))));
    if (facts === 'cost') {
        box.append(rows(['Part', 'How much', 'EUR'], [...cost.rows.map((r) => [r.part, r.what, euros(Math.round(r.amount / 100) * 100)]), ['In all', '', euros(Math.round(cost.total / 100) * 100)]], (r) => (r[0] === 'In all' ? 'sum' : '')));
        box.append(h('p', null, `${euros(cost.perArea)} EUR a square metre of rooms. Rounded prices, good to compare plans; land and tax are not in them.`));
    } else if (facts === 'amounts') for (const t of quantitiesOf(building)) box.append(rows([t.title, ...t.head.slice(1)], t.rows));
    else if (facts === 'garden') {
        const g = Grounds.of(building);
        if (!g) { box.append(h('p', null, 'There is no garden yet. Say: a garden.')); return; }
        const { rows: list, total } = shopping(g), { list: plants, bare } = flowering(g);
        box.append(h('div.year', null, h('b', null, 'In flower'), ...MONTHS.map((m) => h('b', { title: m }, m[0])), ...plants.flatMap((p) => [h('span', null, p.plant[0].toUpperCase() + p.plant.slice(1)), ...MONTHS.map((_, i) => h('i', { style: p.months.includes(i + 1) ? { background: p.colour } : {} }))])));
        if (bare.length) box.append(h('p', null, `Nothing flowers in ${bare.map((m) => MONTHS[m - 1]).join(', ')}.`));
        box.append(rows(['To buy', 'Number', 'EUR'], [...list.map((r) => [r.what, `${r.count} ${r.unit}`.trim(), euros(r.amount)]), ['In all', '', euros(total)]], (r) => (r[0] === 'In all' ? 'sum' : '')), h('p', null, 'Rounded prices for what is bought, without work; they are not in the cost of the house.'));
    } else {
        const { heat } = checked;
        if (heat) { box.append(rows(['Heat is lost by', 'm²', 'W/K'], heat.rows.map((r) => [r.part, r.area === null ? '' : r.area.toFixed(0), r.loss.toFixed(0)]))); box.append(h('p', null, `About ${euros(heat.demand)} kWh a year to heat it, ${heat.perArea.toFixed(0)} to a square metre, in a climate of ${heat.climate}.`)); }
        const clockOf = (v) => (v === null ? '' : `${Math.floor(v)}:${String(Math.round(v % 1 * 60)).padStart(2, '0')}`);
        box.append(rows(['Sun on 21 March', 'From', 'To', 'Hours'], sunHours(building, '2026-03-21').filter((r) => r.hours).map((r) => [r.room, clockOf(r.from), clockOf(r.to), r.hours.toFixed(1)])));
    }
}
const quantitiesOf = (building) => desk.now.tables ??= quantities(building).tables;
el.facts.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { facts = b.dataset.facts; amounts(); } });

// ---- Controls and files ----

function step(by) { if (plan.pulling || garden.pulling) return false; const said = by < 0 ? desk.now.said : '', done = desk.step(by); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    // Fields have an undo of their own.
    if (!(e.ctrlKey || e.metaKey) || /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
for (const [box, name] of [[el.dims, 'dims'], [el.furniture, 'furniture']]) box.onchange = () => { plan.options[name] = box.checked; plan.draw(); };

/** Shows an example: one laid out by hand at once, one from a sentence when its plans are found. */
function sample(name) {
    const given = SAMPLES[name];
    if (typeof given === 'string') return tell(given);
    desk.giveUp();
    desk.plans = null;
    cards();
    desk.take(given(), name.toLowerCase());
    return Promise.resolve(name);
}
for (const name of Object.keys(SAMPLES)) el.samples.append(h('option', { value: name }, name));
el.samples.onchange = () => { const name = el.samples.value; el.samples.value = ''; if (name) attempt(() => sample(name)); };

const need = () => { if (!desk.building) throw new Error('There is no house yet'); return desk.building; };
function load(path) {
    const json = JSON.parse(fs.readFileSync(path, 'utf8')), building = Building.from(json);
    if (!building.storeys.length) throw new Error(`${path} holds no house`);
    desk.giveUp();
    desk.plans = null;
    cards();
    desk.take(building, `opened ${path.split(/[\\/]/).pop()}`, { people: json.people || 4, wheelchair: !!json.wheelchair });
    app.status.ok(`Opened ${path}`);
}
/** Writes the house (.json), its sheets (.pdf, .dxf, .svg, .png) or its model (.ifc). Gives the paths. */
function store(path) {
    const building = need(), ending = path.split('.').pop().toLowerCase();
    let paths = [path];
    if (ending === 'json') fs.writeFileSync(path, JSON.stringify({ ...building.toJSON(), ...desk.options }, null, 1)); else if (ending === 'ifc') fs.writeFileSync(path, toIFC(building)); else { const written = writeDrawings(building, path); if (ending !== 'pdf') paths = written; }
    app.status.ok(paths.length > 1 ? `Saved ${paths.length} files beside ${path}` : `Saved ${path}`);
    return paths;
}
el.open.onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('House|json')) || []); if (path) load(path); });
const fileName = () => (desk.building ? desk.building.name : 'house').replace(/[^\p{L}\p{N} -]+/gu, '').trim().replace(/ +/g, '-').toLowerCase() || 'house';
el.save.onclick = () => attempt(async () => { need(); const [path] = [].concat((await showSaveFileDialogAsync('House, drawings or model|json;pdf;dxf;svg;png;ifc', `${fileName()}.json`)) || []); if (path) store(path); });
el.sheets.onclick = () => attempt(async () => { need(); const [path] = [].concat((await showSaveFileDialogAsync('Drawings|pdf', `${fileName()}.pdf`)) || []); if (path) store(/\.pdf$/i.test(path) ? path : `${path}.pdf`); });

// ---- For agents ----

function writePng(path, { data, width, height }) {
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0, o = 0; o < rgb.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; }
    bro.image.encodePngFile(path, rgb, width, height, 3);
}
/** Turns the page to 'outside', 'plan', 'floor 1', 'garden', 'open 0', 'walk 12' (seconds) or a room's name; with `path` writes what is seen as a PNG. `year` and `month` are the garden's. Says what it is. */
function view(what = 'outside', { path, width = 1280, height = 800, settle, year, month } = {}) {
    const building = need(), png = (c) => writePng(path, c.getContext('2d').getImageData(0, 0, c.width, c.height));
    if (year || month) setSeason({ ...(year ? { year } : {}), ...(month ? { month } : {}) });
    if (/^garden$/i.test(what.trim())) { openGarden(true); if (path) png(gardenSheet(building, garden.season).canvas({ dpi: 150 })); return `The garden after ${garden.season.year} years in ${MONTHS[garden.season.month - 1]}${path ? `, in ${path}` : ''}`; }
    const [, word, n] = /^(plan|floor|open|walk|outside)\s*([\d.]+)?$/i.exec(what.trim()) || [], kind = (word || '').toLowerCase();
    if (kind === 'plan' || kind === 'floor') {
        const floor = n === undefined ? plan.floor : Number(n);
        if (!building.storeys[floor]) throw new Error(`There is no floor ${floor}: 0 to ${building.storeys.length - 1}`);
        turn(floor);
        if (path) png(planSheet(building, floor).canvas({ dpi: 150 }));
        return `The plan of the ${building.storeys[floor].name.toLowerCase()}${path ? `, in ${path}` : ''}`;
    }
    const room = kind ? null : roomOf(building, what.replace(/^(?:room|in) /i, ''));
    space.look(room ? { kind: 'room', id: room.id } : kind === 'open' ? { kind, floor: Number(n) || 0 } : kind === 'walk' ? { kind, t: Number(n) || 0 } : { kind });
    if (path) writePng(path, space.picture({ width, height, settle }));
    return `${room ? `In the ${room.name}` : kind === 'open' ? `Open over the ${building.storeys[space.mode.floor || 0].name.toLowerCase()}` : kind === 'walk' ? `On the walk, ${space.stop ? space.stop.room : 'at the door'}` : 'From outside'}${path ? `, in ${path}` : ''}`;
}
/**
 * The page for whoever drives it from outside: every change goes the way a person's does and can be undone.
 * `change` takes a function of a Building, or its calls as data: [['moveWall', 'w5', 0.3], ['set', 'd7', { width: 0.9 }]].
 */
globalThis.house = {
    examples: EXAMPLES,
    get building() { return desk.building; }, get faults() { return desk.now.checked.faults; }, get cost() { return desk.now.cost; }, get plans() { return desk.plans; }, get busy() { return desk.busy; },
    say: (sentence) => tell(sentence),
    /** The grounds, to be read; to change them: house.change((b) => { new house.Grounds(b).tree({ plant: 'pear' }); }). */
    get garden() { return Grounds.of(desk.building); }, Grounds,
    change: async (what, said = 'changed by an agent') => told(desk.change((b) => {
        if (typeof what === 'function') { what(b); return; }
        for (const [name, ...args] of what) { if (!['wall', 'ring', 'box', 'room', 'open', 'stair', 'addStorey', 'remove', 'set', 'moveWall'].includes(name)) throw new Error(`'${name}' is no change of a house`); b[name](...args); }
    }, said)),
    drag: (id, by) => (garden.g && garden.g.find(id) ? garden.pull(id, by) : plan.pull(id, by)),
    pick: (i) => { desk.pick(i); return desk.building.describe(); },
    ask: (question) => desk.ask(question),
    describe: () => [desk.building ? desk.building.describe() : 'There is no house yet.', ...(garden.g ? [garden.g.describe()] : []), ...desk.now.checked.faults.map((f) => `${f.says} ${f.remedy}`)].join('\n'),
    view, sheets: (path) => store(path), save: store, open: load, undo: () => step(-1), redo: () => step(1),
};
/** For the tests, which drive the page as a person does. */
globalThis.__house = { desk, plan, garden, space, sample, load, store };

attempt(async () => { await sample('A bungalow in an L'); app.status.ok('Ready'); });
const first = line('reply', 'This is an example. Say what your house is to be, and three plans are looked for; or change this one, in words or by dragging its walls, doors and furniture.').parentNode;
hints([EXAMPLES.none[0], EXAMPLES.change[0], 'a terrace of 20 m2 to the south, a hedge along the street', EXAMPLES.ask[1]], first);
