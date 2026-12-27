// main.js — the page of Loose Gold: one runs where the pointer is and throws with a click
// (or arrows and the space bar); the first page, a table with others, and the end.
import { Room, join } from "/lib/together/room.js";
import { Talk, WORDS } from "/lib/together/talk.js";
import { Comings } from "/lib/together/comings.js";
import { Asking, firstOf, wishes } from "/lib/together/again.js";
import { slider } from "/lib/together/sound.js";
import { game, everybody, RUN, ANSWER } from "./game.js";
import { createState, OVER, MARKS, present } from "./rules.js";
import { towards, far, U } from "./rooms.js";
import { createView, createTale } from "./view.js";
import { put, PEOPLE } from "./figures.js";
import { createSound } from "./sound.js";
import { PORT } from "./port.js";

const $ = (id) => document.getElementById(id), view = createView($('floor'));
const kept = { many: 3, level: 1, loud: 0.7, name: '', where: '', book: null, thrown: 0, ...JSON.parse(localStorage.getItem('loose-gold') || '{}') };
const keep = () => localStorage.setItem('loose-gold', JSON.stringify(kept));
const sound = createSound(kept.loud); for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => sound.begin(), true);
$('table-says').after(slider(kept.loud, (v) => { kept.loud = v; sound.loud(v); keep(); }, () => sound.play('safe', { g: 0.4 })));
const ui = { me: 0, lesson: false, word: (i) => (talk && room && !room.state.s.players[i].computer && WORDS[talk.word(i)]) || '' };
let talk = null, comings = null, asks = null, room = null, run = -1, seen = 0, arrived = false, quiet = 0, ended = '';
const state = () => room.state.s, me = () => state().players[ui.me], live = () => !!room && (room.where === 'here' || room.seated), playing = () => live() && $('start').hidden && state().phase !== OVER;
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state && state(); }, get room() { return room; } };
function say(text, frames = 300) { put($('say'), text); quiet = frames; }

// --- running and throwing ------------------------------------------------------------------------

const keys = new Set(), KEYS = { arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd', arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r' };
let pointer = null, byKeys = false, face = 0, toss = 0;
$('floor').addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; byKeys = false; });
$('floor').addEventListener('pointerdown', (e) => { pointer = { x: e.clientX, y: e.clientY }; byKeys = false; if (playing()) toss = 6; });
addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(); if (e.target.tagName === 'INPUT' || !playing()) return;
    if (KEYS[k]) { keys.add(KEYS[k]); byKeys = true; e.preventDefault(); }
    if ((k === ' ' || k === 'enter') && !e.repeat) { toss = 6; e.preventDefault(); }
    if (k === 'escape') menuNow();
});
addEventListener('keyup', (e) => { keys.delete(KEYS[e.key.toLowerCase()]); });
addEventListener('blur', () => keys.clear());
/** What this person holds: which way, whether they go, whether they throw. (A throw is held for some frames, so that it is not lost on its way.) */
function held() {
    if (!playing() || !me().on) return 0;
    let go = false;
    if (byKeys) { const dx = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), dy = (keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0); go = !!(dx || dy); if (go) face = towards(dx, dy); }
    else if (pointer) { const p = me(), to = view.spot(pointer.x, pointer.y); if (far(p, to) > 0.12 * U) face = towards(to.x - p.x, to.y - p.y); go = far(p, to) > 0.3 * U; }
    return face | (go ? 64 : 0) | (toss && toss-- ? 128 : 0);
}

// --- the table -----------------------------------------------------------------------------------

const tell = (...bytes) => room.say(bytes);
export function begin({ many = kept.many, level = kept.level, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(RUN, many, level); enter();
}
function hush() { if (talk) talk.close(); talk = comings = asks = null; $('talk').replaceChildren(); }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { note: say }); comings = new Comings({ goesOn: true, plays: true }); asks = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(asks.box, comings.box, talk.bar); }
    ui.me = room.seat; run = -1; toss = 0; say(''); $('start').hidden = $('over').hidden = true; $('out').hidden = false;
}
const atTable = () => !!room && room.where !== 'here';
async function sit() {
    if (atTable()) { hush(); room.close(); room = null; $('over').hidden = $('out').hidden = $('resume').hidden = true; menu('You have left the table'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where?'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':'); menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); room = left || null; if (left) { say('The table is gone. {pc} plays the others', 600); return; } $('over').hidden = $('out').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; enter(); menu('');
    } catch (e) { menu(e.message + '.'); }
}
$('where').dataset.says += `. Another port than ${PORT} goes behind it: 10.1.0.8:${PORT + 1}`;
function menu(text) {
    const all = atTable() && room.seated ? everybody(room.state) : [], over = live() && state().phase === OVER, going = live() && !over, first = all.length > 1 && firstOf(room.state, all);
    put($('table-says'), text); $('join').textContent = atTable() ? 'Leave' : 'Join'; $('resume').hidden = !room; $('resume').textContent = over ? 'Back' : 'Go on'; $('resume').classList.toggle('first', going);
    $('go').textContent = all.length < 2 ? (going ? 'New' : 'Start') : me().next && !over ? 'Not a new run' : first && first !== me() ? `${first.name}: new run?` : 'New run?';
}
function menuNow() { menu(''); $('start').hidden = false; $('over').hidden = $('out').hidden = true; }
for (const id of ['out', 'back']) $(id).addEventListener('click', menuNow);
$('resume').addEventListener('click', () => { $('start').hidden = true; if (state().phase === OVER) $('over').hidden = false; else $('out').hidden = false; });
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
$('again').addEventListener('click', () => begin()); $('join').addEventListener('click', sit);
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('='), show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); };
    put(b, name === 'many' ? ['{p0}{p1}', '{p0}{p1}{p2}', '{p0}{p1}{p2}{p3}'][v - 2] : '{warden}'.repeat(Number(v) + 1), 22); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); }); show();
}
{ let over = null; const tip = $('tip'); addEventListener('pointermove', (e) => { const o = e.target?.closest?.('[data-says]'); if (o !== over) { over = o; tip.textContent = o ? o.dataset.says : ''; tip.hidden = !o; } if (o) { tip.style.left = `${Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX - tip.offsetWidth / 2))}px`; tip.style.top = `${Math.max(8, e.clientY - tip.offsetHeight - 18)}px`; } }); addEventListener('pointerdown', () => { over = null; tip.hidden = true; }, true); }

// --- what happens --------------------------------------------------------------------------------

function step() { room.once(held()); news(); }
function news() {
    if (!live()) return;
    const g = room.state, s = state(), all = everybody(g);
    if (arrived) { arrived = false; if (all.length === 1) tell(RUN, kept.many, kept.level); }
    if (s.runs !== run) { seen = run < 0 && atTable() ? s.told : 0; run = s.runs; ended = ''; view.fresh(); $('over').hidden = true; if ($('start').hidden || atTable()) { $('start').hidden = true; $('out').hidden = false; } }
    for (const e of s.events) if (e.id > seen) { seen = e.id; sound.hear(e, s, ui.me); if (e.what === 'throw' && e.p === ui.me) { kept.thrown++; keep(); } }
    ui.lesson = kept.thrown < 3 && playing();
    if (atTable()) { comings.look(s.players.map((p) => ({ ...p, done: !!p.next })), ui.me, s.phase === OVER); talk.among(comings.others); }
    asks.look(g, all, me(), s.phase === OVER, () => 'a new run', () => false);
    if (quiet && !--quiet) put($('say'), '');
    if (s.phase === OVER) finish(g, s, all);
}
function finish(g, s, all) {
    const now = JSON.stringify([s.runs, all.map((p) => [p.i, !!p.next])]); if (now === ended) return;
    if (!ended) { kept.book = me().book; keep(); $('out').hidden = true; if ($('start').hidden) $('over').hidden = false; }
    ended = now; const marks = MARKS[Math.max(2, present(s).length)];
    put($('sum'), String(s.sum));
    $('marks').replaceChildren(...marks.map((m) => { const e = document.createElement('span'); $('marks').append(e); put(e, `${s.sum >= m ? '{star}' : '{hollow}'} ${m}`); return e; }), ...(me().record ? [Object.assign(document.createElement('span'), { textContent: 'Your best yet' })] : []));
    const rows = [['', (p) => (p.i === ui.me ? 'You' : p.name)], ['{hatch}', (p) => p.did.brought], ['{catch}', (p) => p.did.caught], ['{caught}', (p) => p.did.struck]], says = ['', 'Gold brought to the hatch', 'Bags caught', 'Times caught by a warden'];
    $('table').replaceChildren(...rows.map(([sign, f], k) => { const tr = document.createElement('tr'), td = document.createElement('td'); tr.append(td, ...present(s).map((p) => { const c = document.createElement('td'); c.textContent = f(p); if (!k) c.style.color = PEOPLE[p.i]; return c; })); if (says[k]) td.dataset.says = says[k]; td.style.fontSize = '24px'; put(td, sign, 24); return tr; }));
    $('waits').textContent = wishes(firstOf(g, all), me(), all.filter((p) => !p.next).map((p) => p.name).join(', '), 'a new run');
}

$('name').value = kept.name; $('where').value = kept.where; menu(''); addEventListener('resize', () => view.size());
const tale = createTale($('tale')), waiting = createState(5, [{ name: '' }, { name: '' }, { name: '' }]);
function frame() {
    requestAnimationFrame(frame);
    if (!$('start').hidden) tale();
    if (!room) { view.draw(waiting, { me: -1 }); return; }
    // (Alone, the run waits behind the menu.)
    if (page.running) { if (room.where !== 'here' || $('start').hidden) room.frame(held()); news(); }
    if (live()) view.draw(state(), ui);
}
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.loose = page; requestAnimationFrame(frame);
