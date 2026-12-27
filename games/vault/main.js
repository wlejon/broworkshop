// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { createState, aimAt, forecast, onBench, handOf, QUIET, SWEEP, OVER, DOORS, OPS, HOME, TRADES, WIDE, DEEP } from "./rules.js";
import { GIFTS, ROOMS } from "./locks.js";
import { kindOf, numberOf, isCircuit, sorted } from "./sets.js";
import { laidOut } from "./plans.js";
import { game, NIGHT } from "./game.js";
import { choose } from "./partner.js";
import { createView } from "./view.js";
import { Room, join } from "/lib/together/room.js";
import { PORT } from "./port.js";

const $ = (id) => document.getElementById(id), canvas = $('room'), view = await createView(canvas, $('hall'));
const kept = { partners: 1, wit: 50, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('vault') || '{}') };
const keep = () => localStorage.setItem('vault', JSON.stringify(kept));

/** What only this person's screen knows. */
const ui = { me: 0, x: 0, y: 0, drag: null, down: null, over: -1, overChute: false, picked: new Set(), no: -1, hint: null, byNumber: false, sort };
let room = null, seen = 0, shown = '', quiet = 0, night = -1, alone = false, told = false, brings = null;
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state; }, get room() { return room; } };

function sort(ids) { return [...ids].sort((a, b) => (ui.byNumber ? numberOf(a) - numberOf(b) || kindOf(a) - kindOf(b) : kindOf(a) - kindOf(b) || numberOf(a) - numberOf(b)) || a - b); }
const me = () => room.state.players[ui.me];
const tell = (...bytes) => room.say(bytes);
function say(text, frames = 260) { $('say').textContent = text; quiet = frames; }

export function begin({ partners = kept.partners, wit = kept.wit, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(NIGHT, partners, wit);
    enter();
}
/** The room is there to be played in. */
function enter() {
    ui.me = room.seat; ui.drag = ui.down = ui.hint = null; ui.picked.clear(); night = -1; say('');
    $('start').hidden = $('over').hidden = true; $('acts').hidden = false;
}
/** To a table that another computer holds; or up from it. */
async function sit() {
    if (room && room.where !== 'here') { room.close(); room = null; menu(''); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where? Give the name or address of the computer that holds the table.'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', onclose: (why) => { room = null; $('over').hidden = $('acts').hidden = $('doors').hidden = true; $('start').hidden = false; menu(why); } });
        // Whoever comes to an empty table begins a night there; to others one goes along.
        alone = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
function menu(text) { $('table-says').textContent = text; $('join').textContent = room && room.where !== 'here' ? 'Get up' : 'Sit down'; }

/** The keys that steer, held now; and whether they do, or the pointer: whichever was used last. */
const WAY = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] }, down = new Set();
/** Where the runner is to go in the sweep: to the pointer, or where the keys say. */
function held() {
    if (room.state.phase !== SWEEP) return 0;
    const inside = (x, y) => aimAt(Math.max(0.3, Math.min(WIDE - 0.3, x)), Math.max(0.3, Math.min(DEEP - 0.3, y)));
    if (ui.keys) {
        const p = me();
        let x = p.x, y = p.y;
        for (const k of down) { x += WAY[k][0] * 2; y += WAY[k][1] * 2; }
        return inside(x, y);
    }
    const [x, y] = view.toRoom(ui.x, ui.y);
    return y < DEEP + 0.4 && y > -0.4 ? inside(x, y) : 0;
}
/** Why the bell would bring less than before, in a few words. */
function less(was, now) {
    const by = `${was.coins - now.coins} less: `;
    for (const f of now.falls) {
        const o = was.falls.find((q) => q.beat === f.beat);
        if (!o) continue;
        if (o.held && !f.held) return by + `the strike on ${f.beat} is not held any more`;
        if (!f.held && o.target !== f.target) return by + `the strike on ${f.beat} goes for another circuit now`;
    }
    return by + 'the drills pay less as they lie now';
}
/** One frame of the game, whatever the time is: for tests. */
function step() { room.once(held()); news(); }

/** What has happened that this person is to be told in words. */
function news() {
    const { state } = room;
    if (room.where !== 'here' && !room.seated) return;
    if (alone && room.where !== 'here') { alone = false; if (room.who.filter(Boolean).length === 1) tell(NIGHT, kept.partners, kept.wit); }
    if (state.nights !== night) { night = state.nights; seen = 0; told = false; brings = null; shown = ''; view.fresh(); if (!$('over').hidden) { $('over').hidden = true; $('acts').hidden = false; } }
    const late = [];
    for (const e of state.events) {
        if (e.id <= seen) continue;
        seen = e.id;
        const mine = e.p === ui.me;
        if (e.what === 'open' && mine) say('Something is laid out that is no circuit yet: finish it, or press Esc to take it back');
        if (e.what === 'taken' && mine) say(`${state.players[e.by].name} was quicker: a piece you had laid out is in another circuit now`);
        if (e.what === 'quiet') {
            ui.hint = null; brings = null;
            if (!told && me().haul) { told = true; say(`You carry ${me().haul}. Bank puts it away at the bell; carried on, it is worth more after every run without a hit`, 700); }
            else say(state.round === 2 ? 'New pieces. A circuit that stays as it was pays half' : '', 500);
        }
        if (e.what === 'landed' && mine && brings) { const now = forecast(state); if (now.coins < brings.coins) say(less(brings, now)); }
        // (Said last, over whatever the new round says.)
        if (e.what === 'shut') late.push('The lock has held. The warden comes once more at every bell');
        if (e.what === 'gift') { const gift = GIFTS.find((o) => o.id === e.gift); late.push(`${gift.name}: ${gift.says}`); }
        if (e.what === 'unlocked') late.push(`${e.last ? 'The vault is open' : 'The lock is open'}: ${e.pays} for each of you`);
        if (e.what === 'bell') { ui.hint = null; ui.drag = null; ui.picked.clear(); say(state.round < 3 ? 'Run! You go where the pointer is, or by the arrow keys: to the gold, and out of the red' : 'Run to the gold, and out of the red', state.round < 3 ? 420 : 150); }
    }
    if (state.phase === QUIET) brings = forecast(state);
    for (const e of late) say(e);
    if (quiet && !--quiet) $('say').textContent = '';
    const p = me(), open = state.phase === QUIET, now = [open, p.done, p.banking, p.haul, p.times, state.phase, state.players.map((o) => o.door)].join();
    if (now === shown) return;
    shown = now;
    $('done').disabled = !open; $('bank').disabled = !open || !p.haul;
    $('done').textContent = p.done ? 'Not yet' : 'Done';
    $('done').classList.toggle('on', p.done); $('bank').classList.toggle('on', p.banking);
    $('bank').textContent = p.haul ? (p.banking ? 'Banking ' : 'Bank ') + Math.floor(p.haul * p.times / 2) : 'Bank';
    $('doors').hidden = state.phase !== DOORS;
    if (state.phase === DOORS) doors(state);
    if (state.phase === OVER) finish();
}
function doors(state) {
    $('unlocked').textContent = `The lock is open: ${state.lock.pays} for each of you`;
    $('door-list').replaceChildren(...state.doors.map((d, k) => {
        const b = document.createElement('button'), gift = GIFTS.find((o) => o.id === d.gift), who = state.players.filter((p) => p.on && !p.computer && p.door === k).map((p) => (p.i === ui.me ? 'You' : p.name));
        b.className = 'door'; b.innerHTML = '<strong></strong><span></span><em></em><small></small>';
        [gift.name, gift.says, d.bold ? 'The next lock is harder, and pays three times as much' : '', who.join(', ')].forEach((t, i) => { b.children[i].textContent = t; });
        b.classList.toggle('on', me().door === k);
        b.addEventListener('click', () => tell(OPS.DOOR, k));
        return b;
    }));
}

// --- the hands ----------------------------------------------------------------------------

function stage(ids, b) { ui.hint = null; for (const id of ids) tell(OPS.STAGE, id, b); }
function takeBack(ids) {
    const p = me(), own = ids.filter((id) => p.fresh.includes(id) || p.plan.some((m) => m[0] === id));
    stage(own, HOME);
    if (own.length < ids.length) say('That one was on the table before: it stays there, in any circuit you like');
}

/** A piece of the hand goes by itself where it fits, alone or with two others of the hand. */
function fit(id) {
    const { state } = room, p = me(), now = laidOut(state, p), read = (b) => now.get(b) || onBench(state, b), hand = handOf(state, ui.me).filter((x) => !p.plan.some((m) => m[0] === x));
    for (let b = 0; b < 10; b++) if (read(b).length && isCircuit([...read(b), id])) return stage([id], b);
    const free = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((b) => !read(b).length);
    if (free !== undefined) for (const a of hand) for (const c of hand) if (a < c && a !== id && c !== id && isCircuit([id, a, c])) return stage(sorted([id, a, c]), free);
    ui.no = id; setTimeout(() => { ui.no = -1; }, 450);
    say('It fits nowhere as things lie: a circuit would have to be remade');
}

/** What the computer would do in one's place: the pieces that would move, and where to. */
function hint() {
    const { state } = room, moves = choose({ ...state, where: [...state.where] }, me(), 0.98, Math.random);
    if (!moves) { say('Nothing better comes to mind'); return; }
    ui.hint = { ids: new Set(moves.map((m) => m[0])), benches: new Set(moves.map((m) => m[1])) };
}

canvas.addEventListener('pointermove', (e) => {
    ui.x = e.clientX; ui.y = e.clientY; ui.keys = false;
    if (!room || room.state.phase !== QUIET) return;
    if (ui.down && !ui.drag && ui.down.id !== undefined && Math.hypot(e.clientX - ui.down.x, e.clientY - ui.down.y) > 5) {
        const { id, ids } = ui.down;
        // With Shift a piece of a bench brings those after it.
        ui.drag = { id, ids: ui.picked.has(id) ? sorted([...ui.picked]) : e.shiftKey && ids ? ids.slice(ids.indexOf(id)) : [id] };
    }
    const to = view.under(room.state, me(), e.clientX, e.clientY);
    ui.over = ui.drag && to.place === 'bench' ? to.b : -1;
    ui.overChute = !!ui.drag && to.place === 'chute';
});
canvas.addEventListener('pointerdown', (e) => {
    ui.x = e.clientX; ui.y = e.clientY;
    if (!room || room.state.phase !== QUIET || e.button) return;
    const to = view.under(room.state, me(), e.clientX, e.clientY);
    ui.down = { ...to, x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', (e) => {
    const { down, drag } = ui;
    ui.down = ui.drag = null; ui.over = -1; ui.overChute = false;
    if (!down || !room || room.state.phase !== QUIET) return;
    const p = me(), { state } = room;
    if (drag) {
        const to = view.under(state, p, e.clientX, e.clientY), traded = drag.ids.filter((id) => p.trade.includes(id));
        ui.picked.clear();
        if (to.place === 'bench') return stage(drag.ids, to.b);
        if (to.place === 'chute') {
            const some = drag.ids.filter((id) => state.where[id] === 100 + ui.me && !p.trade.includes(id));
            if (!some.length && !traded.length) say('Only a piece of your hand can be swapped');
            if (some.length + p.trade.length > TRADES) say('Three at each bell, no more');
            for (const id of some) tell(OPS.TRADE, id);
            return;
        }
        for (const id of traded) tell(OPS.TRADE, id);
        const rest = drag.ids.filter((id) => !traded.includes(id) && !(state.where[id] === 100 + ui.me && !p.plan.some((m) => m[0] === id)));
        // (Dropped on the floor it goes back to where it lay.)
        if (to.place === 'hand') { if (rest.length) takeBack(rest); } else for (const id of rest) if (p.plan.some((m) => m[0] === id)) tell(OPS.STAGE, id, state.where[id] < 100 ? state.where[id] : HOME);
        return;
    }
    if (down.id === undefined) return;
    if (e.shiftKey) { if (!ui.picked.delete(down.id)) ui.picked.add(down.id); return; }
    if (p.trade.includes(down.id)) return tell(OPS.TRADE, down.id);
    if (p.plan.some((m) => m[0] === down.id)) return tell(OPS.STAGE, down.id, state.where[down.id] < 100 ? state.where[down.id] : HOME);
    if (state.where[down.id] === 100 + ui.me) return fit(down.id);
    // A click on what one has laid since the bell takes it back.
    if (p.fresh.includes(down.id)) takeBack([down.id]);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const done = () => tell(OPS.DONE), bank = () => { if (me().haul) tell(OPS.BANK); };
addEventListener('keyup', (e) => down.delete(e.key.toLowerCase()));
addEventListener('blur', () => down.clear());
addEventListener('keydown', (e) => {
    if (room && room.state.phase === SWEEP && WAY[e.key.toLowerCase()]) { down.add(e.key.toLowerCase()); ui.keys = true; e.preventDefault(); return; }
    if (!room || room.state.phase !== QUIET || !$('start').hidden || e.repeat) return;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape') { tell(OPS.CLEAR); ui.picked.clear(); ui.drag = ui.down = ui.hint = null; }
    if (key === 'd') done();
    if (key === 'b') bank();
    if (key === 's') ui.byNumber = !ui.byNumber;
    if (key === 'h') hint();
});
$('done').addEventListener('click', done);
$('bank').addEventListener('click', bank);
$('hint').addEventListener('click', hint);
addEventListener('resize', () => view?.size());

// --- before and after ------------------------------------------------------------------------

function finish() {
    const { state } = room, on = state.players.filter((p) => p.on), before = me().before;
    kept.book = me().book; keep();
    $('locks').textContent = state.lock.open ? `The vault is open: ${state.opened} of ${ROOMS} locks` : `The vault stayed shut: ${state.opened} of ${ROOMS} locks`;
    $('sum').textContent = state.sum;
    $('than').textContent = !before ? `Your first night with ${on.length} playing` : state.sum > before ? `The best yet with ${on.length} playing: before it was ${before}` : `The best with ${on.length} playing is ${before}`;
    const row = (label, f) => `<tr><th>${label}</th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + row('Banked', (p) => p.bank) + row('Most at one time', (p) => p.did.banked) + row('Pieces laid', (p) => p.did.laid) + row('Pieces remade', (p) => p.did.moved) + row('Most remade at once', (p) => p.did.best) + row('Times hit', (p) => p.did.hit);
    document.querySelectorAll('.who').forEach((td, k) => { td.textContent = on[k].i === ui.me ? 'You' : on[k].name; });
    $('over').hidden = false; $('acts').hidden = true;
}
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); };
    b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where;
$('join').addEventListener('click', sit);
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
$('again').addEventListener('click', () => begin());
$('back').addEventListener('click', () => { $('over').hidden = true; $('start').hidden = false; });

/** What stands behind the first page. */
const waiting = createState(12, [{ name: '' }, { name: '' }, { name: '' }]);
function frame() {
    requestAnimationFrame(frame);
    if (!room) { view.still(waiting); return; }
    if (page.running) { room.frame(held()); news(); }
    if (room && (room.where === 'here' || room.seated)) view.draw(room.state, ui);
}
if (globalThis.bro && bro.menu) bro.menu.hide();
if (view) { $('go').disabled = false; $('go').textContent = 'Start'; globalThis.vault = page; requestAnimationFrame(frame); }
else { $('join').disabled = true; menu('The room is drawn in 3D, and this computer has nothing to draw it with (Vulkan 1.3).'); }
