// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { WIDE, BOONS, ROLES, PUSH, TURN, SWAP, PULL, reach } from "./court.js";
import { PLAY, DOORS, OVER, COURTS, OPS } from "./rules.js";
import { game } from "./game.js";
import { search } from "./partner.js";
import { createView } from "./view.js";
import { PORT } from "./port.js";
import { Room, join } from "/lib/together/room.js";

const $ = (id) => document.getElementById(id), canvas = $('court'), view = createView(canvas);
const kept = { partners: 1, wit: 60, role: 0, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('bellcourt') || '{}') };
const keep = () => localStorage.setItem('bellcourt', JSON.stringify(kept));
const boonOf = (id) => BOONS.find((b) => b.id === id);
const ui = { me: 0, x: 0, y: 0, square: -1, chosen: -1, boon: (id) => boonOf(id).name };
let room = null, run = -1, seen = 0, shown = '', quiet = 0, arrived = false;
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state; }, get room() { return room; } };

const me = () => room.state.players[ui.me], tell = (...bytes) => room.say(bytes), live = () => room && (room.where === 'here' || room.seated);
function say(text, frames = 300) { $('say').textContent = text; quiet = frames; }

export function begin({ partners = kept.partners, wit = kept.wit, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(OPS.RUN, partners, wit); tell(OPS.ROLE, kept.role);
    enter();
}
function enter() {
    ui.me = room.seat; ui.chosen = -1; run = -1; say('');
    $('start').hidden = $('over').hidden = true; $('acts').hidden = false;
}
async function sit() {
    if (room && room.where !== 'here') { room.close(); room = null; menu(''); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where? Give the name or address of the computer that holds the table.'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', onclose: (why) => { room = null; $('over').hidden = $('acts').hidden = $('doors').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
function menu(text) { $('table-says').textContent = text; $('join').textContent = room && room.where !== 'here' ? 'Get up' : 'Sit down'; }
function step() { room.once(0); news(); }

/** What has happened that this person is to be told in words, and what the page's own parts show. */
function news() {
    if (!live()) return;
    const { state: s } = room;
    // Whoever comes to an empty table begins a run there; to others one goes along.
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) { tell(OPS.RUN, kept.partners, kept.wit); tell(OPS.ROLE, kept.role); } }
    if (s.runs !== run) { run = s.runs; seen = 0; shown = ''; ui.chosen = -1; view.fresh(); $('over').hidden = true; $('acts').hidden = false; }
    for (const e of s.events) {
        if (e.id <= seen) continue;
        seen = e.id;
        if (e.what === 'late' && e.p === ui.me) say(`${s.players[e.by].name} has done something since: only the last thing can be taken back`);
        if (e.what === 'clear') say(`The court is clear: ${e.lit} ${e.lit === 1 ? 'lantern' : 'lanterns'} lit, +${e.got}`);
        if (e.what === 'turn' && s.bell === 1 && s.court % 3 === 0) say('A great mask. It calls others for as long as it stands');
        if (e.what === 'bell') ui.chosen = -1;
    }
    if (quiet && !--quiet) $('say').textContent = '';
    const p = me(), now = JSON.stringify([s.phase, p.done, s.back.length, s.back.at(-1)?.by, s.court, s.players.map((o) => o.door)]);
    if (now === shown) return;
    shown = now;
    const play = s.phase === PLAY;
    $('done').disabled = $('hint').disabled = !play; $('undo').disabled = !play || s.back.at(-1)?.by !== ui.me;
    $('done').textContent = !play ? 'The bell' : p.done ? 'Not yet' : 'Ring the bell'; $('done').classList.toggle('on', p.done);
    $('doors').hidden = s.phase !== DOORS;
    if (s.phase === DOORS) doors(s);
    if (s.phase === OVER) finish(s);
}
function doors(s) {
    const list = s.doors.map((d, k) => {
        const b = document.createElement('button'), boon = boonOf(d.boon), who = s.players.filter((p) => p.on && !p.computer && p.door === k).map((p) => (p.i === ui.me ? 'You' : p.name)), thorn = [d.more && 'more masks', d.tough && 'each with a heart more'].filter(Boolean).join(', ');
        b.className = 'door'; b.innerHTML = '<strong></strong><span></span><em></em><i></i><small></small>';
        [boon.name, boon.says, thorn ? 'But ' + thorn : 'A quiet court', d.worth > 1 ? `Points times ${d.worth}` : 'Points as they are', who.join(', ')].forEach((t, i) => { b.children[i].textContent = t; });
        b.classList.toggle('on', s.players[ui.me].door === k);
        b.addEventListener('click', () => tell(OPS.DOOR, k));
        return b;
    });
    $('door-list').replaceChildren(...list);
}
function finish(s) {
    const on = s.players.filter((p) => p.on), { before } = me();
    kept.book = me().book; keep();
    $('won').textContent = s.won ? 'All nine courts' : `The last lantern went out in court ${s.court}`;
    $('sum').textContent = s.points;
    $('than').textContent = !before ? `Your first run with ${on.length} playing` : s.points > before ? `The best yet with ${on.length} playing: before it was ${before}` : `The best with ${on.length} playing is ${before}`;
    const row = (label, f) => `<tr><th>${label}</th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + row('Role', (p) => ROLES[p.role].name) + row('Deeds', (p) => p.did.deeds) + row('Felled by hand', (p) => p.did.felled) + row('Times struck', (p) => p.did.reeled);
    document.querySelectorAll('.who').forEach((td, k) => { td.textContent = on[k].i === ui.me ? 'You' : on[k].name; });
    $('most').textContent = `Most felled at one bell: ${s.best}`;
    $('over').hidden = false; $('acts').hidden = true;
}

// --- the hands -----------------------------------------------------------------------------------

canvas.addEventListener('pointermove', (e) => { ui.x = e.clientX; ui.y = e.clientY; ui.square = view.squareAt(e.clientX, e.clientY); });
canvas.addEventListener('pointerdown', (e) => {
    ui.x = e.clientX; ui.y = e.clientY; ui.square = view.squareAt(e.clientX, e.clientY);
    if (!live() || room.state.phase !== PLAY || e.button) return;
    const { state: s } = room, b = view.buttonAt(e.clientX, e.clientY), p = me();
    if (b) {
        if (b.ok) { tell(OPS.DEED, b.deed, b.id, b.turn); return; }
        say(!p.deeds ? 'No deeds left before the bell' : b.deed === PULL ? 'You can call a mask in a straight line, two to four squares away' : 'Too far: stand beside it, in a straight line');
        return;
    }
    const x = ui.square % WIDE, y = (ui.square - x) / WIDE, m = s.masks.find((o) => o.x === x && o.y === y);
    if (m) { ui.chosen = ui.chosen === m.id ? -1 : m.id; return; }
    if (ui.chosen >= 0) { ui.chosen = -1; return; }
    if (ui.square >= 0 && (x !== p.x || y !== p.y)) { if (reach(s, p).has(ui.square)) tell(OPS.WALK, x, y); else say(p.steps ? 'Too far to walk before the bell' : 'No steps left before the bell'); }
});
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); ui.chosen = -1; });
const done = () => { ui.chosen = -1; tell(OPS.DONE); }, undo = () => tell(OPS.UNDO);
/** Does the first thing the computer would do in one's place, and one can take it back. */
function hint() {
    const s = room.state, best = search(s, me(), 5), first = best.words.find((w) => w[0] === 2);
    if (!first) { say(best.words.length ? 'It would only step aside, and ring' : 'It would ring now'); return; }
    ui.chosen = first[2];
    say(`It would ${['push', 'turn', 'change places with', 'call'][first[1]]} this one${best.words[0][0] === 1 ? ', after a walk' : ''}`);
}
addEventListener('keydown', (e) => {
    if (!live() || room.state.phase !== PLAY || !$('start').hidden || e.repeat) return;
    const s = room.state, p = me(), key = e.key.toLowerCase(), way = ['arrowup', 'arrowright', 'arrowdown', 'arrowleft'].indexOf(key);
    if (way >= 0) { const x = p.x + [0, 1, 0, -1][way], y = p.y + [-1, 0, 1, 0][way]; tell(OPS.WALK, Math.max(0, x), Math.max(0, y)); }
    if (key === 'enter' || key === ' ') { e.preventDefault(); done(); }
    if (key === 'z' || key === 'backspace') undo();
    if (key === 'h') hint();
    if (key === 'escape') ui.chosen = -1;
    const m = s.masks.find((o) => o.id === ui.chosen) || s.masks.find((o) => o.y * WIDE + o.x === ui.square), deed = { f: [PUSH, 1], q: [TURN, 3], e: [TURN, 1], r: [TURN, 2], x: [SWAP, 1], c: [PULL, 1] }[key];
    if (m && deed) tell(OPS.DEED, deed[0], m.id, deed[1]);
});
for (const [id, f] of [['done', done], ['undo', undo], ['hint', hint], ['join', sit], ['again', () => begin()]]) $(id).addEventListener('click', f);
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
$('back').addEventListener('click', () => { $('over').hidden = true; $('start').hidden = false; });
addEventListener('resize', () => view.size());
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); if (name === 'role') $('does').textContent = `${ROLES[kept.role].name} ${ROLES[kept.role].says}.`; };
    b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where;

function frame() {
    requestAnimationFrame(frame);
    if (!room) return;
    if (page.running) { room.frame(0); news(); }
    if (live()) view.draw(room.state, ui);
}
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.bellcourt = page;
requestAnimationFrame(frame);
export { COURTS };
