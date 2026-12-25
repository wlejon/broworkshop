// apps/house: a house chosen from plans, changed by its controls, by hand on its plan or in words, seen from outside and
// within. The house and its history are the Desk's (desk.js); this file shows them and hands on what is done.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { wordsBox } from '/lib/kit/words.js';
import { Building, check, drawPlan, flowering, gardenSheet, Grounds, MONTHS, planSheet, quantities, Sheet, shopping, sunHours, toIFC, View, writeDrawings } from '/lib/building/index.js';
import { bungalow, cabin } from '/lib/building/examples/houses.js';
import { boxOf } from '/lib/building/plane.js';
import { Desk } from './desk.js';
import { GardenView } from './garden.js';
import { askHouse, findingRow, gardenControls, houseControls, roomControls } from './panel.js';
import { PlanView, plainRemedy } from './plan.js';
import { Space } from './space.js';
import { EXAMPLES, roomOf } from './words.js';
import { ofGarden } from '/lib/building/garden/words.js';

const app = boot({ title: 'House' }), fs = require('fs');
const el = ids('start', 'body', 'new', 'file', 'name', 'undo', 'redo', 'words', 'sheets', 'plans', 'house', 'sizes', 'planting', 'floors', 'dims', 'furniture', 'found', 'plan', 'garden', 'seasonbar', 'year', 'month', 'modes', 'rooms', 'hour', 'clock', 'space', 'walkbar', 'play', 'along', 'where', 'facts', 'total', 'table', 'point');
const SAMPLES = { 'A house for four': EXAMPLES.none[0], 'A bungalow in an L': bungalow, 'A cabin': cabin, 'A bungalow for two': EXAMPLES.none[1], 'A flat': EXAMPLES.none[2] };
const euros = (v) => Math.round(v).toLocaleString('en-US');
const recent = recentFiles('house');
let facts = 'cost', reply = '', path = null, saved = null;

const desk = new Desk((what) => { if (what === 'state') show(); else plans(); });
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

/** What went wrong, in a line; what else could be said is in the list under the words. The controls go back to what is so. */
function failed(e) {
    app.status.error(e.message.replace(/^building: (.)/, (_, c) => c.toUpperCase()).replace(/^Not understood\..*$/s, 'That is not understood'));
    if (garden.root.hidden) plan.draw(); else garden.draw();
    controls();
}
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { failed(e); return undefined; } }
const oneLine = (text) => text.split('\n').map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(' ');
function told({ said, more }) { const text = [`${said[0].toUpperCase()}${said.slice(1)}.`, ...more].join('\n'); app.status.ok(oneLine(text)); return text; }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be. An answer stays under the plan till something changes. */
async function tell(sentence) {
    const before = desk.building, text = await desk.say(sentence);
    reply = desk.building === before ? text : '';
    app.status.ok(reply ? '' : oneLine(text));
    findings();
    // What was changed is shown: the garden when it was about that.
    if (desk.building !== before && desk.building && desk.building.grounds && ofGarden(sentence)) openGarden(true);
    return text;
}
const say = (sentence) => attempt(() => tell(sentence));
wordsBox(el.words, {
    suggest: [...EXAMPLES.change.map((s) => ['', s]), ...EXAMPLES.ask.map((s) => ['', s[0].toUpperCase() + s.slice(1)]), ...EXAMPLES.garden.map((s) => ['Garden', s]), ...EXAMPLES.none.map((s) => ['Another house', s])],
    run: async (s) => { try { await tell(s); } catch (e) { failed(e); throw e; } },
});

// ---- Showing ----

function show() {
    const { building, checked } = desk.now;
    el.body.hidden = !building;
    el.start.hidden = !!building;
    el.sheets.disabled = !building;
    if (!building) {
        startScreen(el.start, {
            begin: [['New house', begin], ['Open…', open]], recent: recent.files, open: (f) => attempt(() => load(f)),
            examples: Object.keys(SAMPLES).map((n) => [n, () => attempt(() => sample(n))]),
        });
        return;
    }
    plan.show(building, checked.faults);
    garden.show(building, checked.faults);
    space.show(building);
    el.seasonbar.hidden = !(building && building.grounds);
    el.undo.disabled = !desk.canUndo;
    el.redo.disabled = !desk.canRedo;
    el.undo.title = desk.canUndo ? `Undo: ${desk.now.said}` : 'Undo (Ctrl+Z)';
    el.name.textContent = (path ? path.split(/[\\/]/).pop().replace(/\.json$/, '') : building ? building.name : 'House') + (saved && saved !== building ? ' •' : '');
    if (show.of !== building) { reply = ''; if (document.activeElement !== el.words) el.words.value = ''; }
    show.of = building;
    floors(); findings(); rooms(); amounts(); controls();
}
function controls() {
    const { building } = desk;
    if (!building) return;
    houseControls(el.house, building, desk.options, say);
    roomControls(el.sizes, building, say, (r) => { if (plan.floor !== r.storey) turn(r.storey); plan.picked = { kind: 'room', id: r.id }; plan.open = null; plan.mark(); plan.drawTop(); });
    gardenControls(el.planting, building, say);
}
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
    el.planting.hidden = !on;
    floors();
    if (on) { garden.draw(); if (space.mode.kind !== 'outside') space.look({ kind: 'outside' }); } else plan.draw();
}
function turn(n) { if (!el.garden.hidden) openGarden(false); plan.turnTo(n); floors(); if (space.mode.kind === 'open') space.look({ kind: 'open', floor: n }); }
/** Under the plan: an answer, and what is wrong, each a row that leads to its place. */
function findings() {
    const { building, checked } = desk.now, box = clear(el.found);
    if (reply) box.append(h('p.reply', null, reply));
    if (!building) return;
    for (const f of checked.faults) {
        const w = plan.whereOf(f), item = w.what && building.need(w.what.id).item, place = f.garden ? 'Garden' : f.room || (item && item.name) || (w.what && building.storeys[w.floor].name) || 'The house';
        const row = findingRow({ ...f, remedy: plainRemedy(f.remedy) }, place, () => { if (f.garden) openGarden(true); else if (w.at) { if (plan.floor !== w.floor || !el.garden.hidden) turn(w.floor); plan.tellFault(f); } else { reply = `${f.says} ${plainRemedy(f.remedy)}`; findings(); el.found.scrollTop = 0; } });
        box.append(h('div.finding', null, row, f.garden ? null : h('button', { type: 'button', onclick: () => plan.hooks.mend(f) }, 'Mend')));
    }
}
/** The plans that were found for a brief, small, to choose from; or that they are looked for. */
function plans() {
    el.plans.hidden = !desk.busy && !desk.plans;
    clear(el.plans);
    // The first house is waited for where it will stand.
    if (desk.busy) { app.status.busy('Looking for plans…'); if (!desk.building) { clear(el.start).append(h('p', null, 'Looking for plans…'), h('div.waiting'), h('button', { type: 'button', onclick: () => { desk.giveUp(); show(); app.status.ok('Stopped'); } }, 'Stop')); return; } el.plans.append(h('h2', null, 'Looking for plans…', h('button.link', { type: 'button', onclick: () => { desk.giveUp(); app.status.ok('Stopped'); } }, 'Stop')), h('div.waiting')); return; }
    if (!desk.building) { show(); return; }
    if (!desk.plans) return;
    const cards = h('div.cards');
    el.plans.append(h('h2', null, 'Plans', h('button.link', { type: 'button', onclick: () => say('another plan') }, 'Find others')), cards);
    desk.plans.options.forEach((o, i) => {
        const c = h('canvas', { width: 180, height: 132 }), paper = [60, 44], sheet = new Sheet({ paper }), { size, middle } = boxOf(o.building.plan(0).outline), scale = 1000 * Math.max(size[0] / 54, size[1] / 39), k = 1000 / scale;
        drawPlan(new View(sheet, [paper[0] / 2 - middle[0] * k, paper[1] / 2 + middle[1] * k], scale), o.building, 0, { dims: false, furniture: false, names: false, floors: false });
        sheet.paint(c.getContext('2d'), 3);
        // What breaks a rule is counted; what merely speaks against it is in the tip.
        const wrong = o.wrong ??= check(o.building, desk.options).faults.length;
        cards.append(h('button', { type: 'button', class: i === desk.plans.chosen ? 'active' : '', title: [...o.reasons, ...o.faults].join('\n'), onclick: () => attempt(() => { desk.pick(i); app.status.ok(`Plan ${'ABCDEFGH'[i]}`); }) }, c, h('b', null, 'ABCDEFGH'[i]), ` ${o.building.area.toFixed(0)} m²`, wrong ? h('i', { title: 'Findings' }, String(wrong)) : null));
    });
}

// ---- In space ----

function rooms() {
    clear(el.rooms).append(h('option', { value: '' }, 'Stand in a room'));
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
        el.play.textContent = space.playing ? 'Stand still' : space.t <= 0 ? 'Set off' : space.t >= space.tour.seconds ? 'Walk again' : 'Walk on';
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
el.hour.oninput = () => { const v = Number(el.hour.value); el.clock.textContent = `${Math.floor(v)}:${v % 1 ? '30' : '00'}`; space.setTime({ hour: v }); };
MONTHS.forEach((m, i) => el.month.append(h('option', { value: String(i + 1) }, `In ${m}`)));
el.month.value = '6';
function setSeason(season) { garden.setSeason(season); space.setSeason(season); el.year.value = String(garden.season.year); el.month.value = String(garden.season.month); }
el.year.onchange = () => setSeason({ year: Number(el.year.value) });
el.month.onchange = () => setSeason({ month: Number(el.month.value) });
el.play.onclick = () => space.play();
el.along.oninput = () => { space.playing = false; space.seek(Number(el.along.value)); };

// ---- What it takes ----

function amounts() {
    const { building, checked, cost } = desk.now, box = clear(el.table);
    el.total.textContent = building ? `${euros(Math.round(cost.total / 1000) * 1000)} EUR` : '';
    for (const b of el.facts.querySelectorAll('button')) b.classList.toggle('active', b.dataset.facts === facts);
    if (!building) return;
    const rows = (head, list, kind = () => '') => h('table', null, h('tr', null, ...head.map((t) => h('th', null, t))), ...list.map((r) => h('tr', { class: kind(r) }, ...r.map((t, i) => h('td', { class: facts === 'cost' && i === 1 ? 'what' : '' }, t)))));
    if (facts === 'cost') {
        box.append(rows(['Part', 'How much', 'EUR'], [...cost.rows.map((r) => [r.part, r.what, euros(Math.round(r.amount / 100) * 100)]), ['In all', '', euros(Math.round(cost.total / 100) * 100)]], (r) => (r[0] === 'In all' ? 'sum' : '')));
        box.append(h('p', null, `${euros(cost.perArea)} EUR a square metre of rooms. Rounded prices, good to compare plans; land and tax are not in them.`));
    } else if (facts === 'amounts') for (const t of quantitiesOf(building)) box.append(rows([t.title, ...t.head.slice(1)], t.rows));
    else if (facts === 'garden') {
        const g = Grounds.of(building);
        if (!g) { box.append(h('p', null, 'There is no garden yet.'), h('button.small', { type: 'button', onclick: () => say('a garden') }, 'Lay one out')); return; }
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
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase(), act = { s: () => save(e.shiftKey), o: open, n: begin }[key];
    if (act) { e.preventDefault(); act(); return; }
    // Fields have an undo of their own.
    if (/^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
for (const [box, name] of [[el.dims, 'dims'], [el.furniture, 'furniture']]) box.onchange = () => { plan.options[name] = box.checked; plan.draw(); };

/** Shows an example: one laid out by hand at once, one from a sentence when its plans are found. */
function sample(name) {
    const given = SAMPLES[name];
    path = saved = null;
    if (typeof given === 'string') return tell(given);
    desk.giveUp();
    desk.plans = null;
    plans();
    desk.take(given(), name.toLowerCase());
    return Promise.resolve(name);
}
const begin = () => attempt(async () => { const sentence = await askHouse(); if (sentence) { path = saved = null; await tell(sentence); } });
el.new.onclick = () => menu(el.new, [{ title: 'House…', key: 'Ctrl+N', run: begin }, null, ...Object.keys(SAMPLES).map((n) => ({ title: n, key: 'example', run: () => attempt(() => sample(n)) }))]);

const need = () => { if (!desk.building) throw new Error('There is no house yet'); return desk.building; };
function load(from) {
    let json;
    try { json = JSON.parse(fs.readFileSync(from, 'utf8')); } catch (e) { throw new Error(`${from} cannot be read: ${e.message}`); }
    const building = Building.from(json);
    if (!building.storeys.length) throw new Error(`${from} holds no house`);
    desk.giveUp();
    desk.plans = null;
    plans();
    path = from; saved = building;
    recent.add(from);
    desk.take(building, `opened ${from.split(/[\\/]/).pop()}`, { people: json.people || 4, wheelchair: !!json.wheelchair });
    app.status.ok(`Opened ${from}`);
}
/** Writes the house (.json), its sheets (.pdf, .dxf, .svg, .png) or its model (.ifc). Gives the paths. */
function store(path) {
    const building = need(), ending = path.split('.').pop().toLowerCase();
    let paths = [path];
    if (ending === 'json') fs.writeFileSync(path, JSON.stringify({ ...building.toJSON(), ...desk.options }, null, 1)); else if (ending === 'ifc') fs.writeFileSync(path, toIFC(building)); else { const written = writeDrawings(building, path); if (ending !== 'pdf') paths = written; }
    app.status.ok(paths.length > 1 ? `Saved ${paths.length} files beside ${path}` : `Saved ${path}`);
    return paths;
}
const open = () => attempt(async () => { const [from] = [].concat((await showOpenFileDialogAsync('House|json')) || []); if (from) load(from); });
const fileName = () => (desk.building ? desk.building.name : 'house').replace(/[^\p{L}\p{N} -]+/gu, '').trim().replace(/ +/g, '-').toLowerCase() || 'house';
const ask = async (what, ending) => { need(); const [to] = [].concat((await showSaveFileDialogAsync(`${what}|${ending}`, `${fileName()}.${ending}`)) || []); return to && (/\.\w+$/.test(to) ? to : `${to}.${ending}`); };
const save = (as = false) => attempt(async () => { const to = (!as && path) || await ask('House', 'json'); if (!to) return; store(to); path = to; saved = desk.building; recent.add(to); show(); app.status.ok(`Saved ${to}`); });
const give = (what, ending) => attempt(async () => { const to = await ask(what, ending); if (to) store(to); });
const lastOnes = () => recent.files.filter((f) => f !== path).map((f) => ({ title: f.split(/[\\/]/).pop().replace(/\.json$/, ''), run: () => attempt(() => load(f)) }));
el.file.onclick = () => menu(el.file, [{ title: 'Open…', key: 'Ctrl+O', run: open }, ...(lastOnes().length ? [{ title: 'Open recent', more: lastOnes() }] : []), null, { title: 'Save', key: 'Ctrl+S', run: () => save() }, { title: 'Save as…', run: () => save(true) }]);
el.sheets.onclick = () => menu(el.sheets, [
    { title: 'All drawings', key: 'PDF', run: () => give('Drawings', 'pdf') }, null,
    { title: 'For CAD', key: 'DXF', run: () => give('Drawings', 'dxf') }, { title: 'Building model', key: 'IFC', run: () => give('Building model', 'ifc') }, null,
    { title: 'Pictures', key: 'PNG', run: () => give('Pictures', 'png') }, { title: 'Pictures', key: 'SVG', run: () => give('Pictures', 'svg') },
]);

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

show();
app.status.ok('');
