// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { createState, aimAt, forecast, worn, onBench, handOf, shut, heldBy, whyNotUp, thanks, forces, HABITS, ROUNDS, QUIET, SWEEP, OVER, DOORS, BENCHES, OPS, HOME, TRADES, DRAW, WIDE, DEEP } from "./rules.js";
import { GIFTS, ROOMS, early, needOf, kept as keeps } from "./locks.js";
import { HOUSES, MARKS, marksOf, lastOpen, askOf, turned } from "./houses.js";
import { KIND_NAMES, DRILL, kindOf, numberOf, isCircuit, sorted } from "./sets.js";
import { laidOut, parts, lacks } from "./plans.js";
import { game, NIGHT, WITHOUT, ANSWER, MODES, ready, nightOf, seatOf, everybody, others as other } from "./game.js";
import { choose } from "./partner.js";
import { createView } from "./view.js";
import { createSound } from "./sound.js";
import { slider } from "/lib/together/sound.js";
import { Room, join } from "/lib/together/room.js";
import { Talk, WORDS } from "/lib/together/talk.js";
import { Comings, list } from "/lib/together/comings.js";
import { watchMoves } from "/lib/together/still.js";
import { wishes, firstOf, Asking } from "/lib/together/again.js";
import { tally, asking, CHANCE } from "/lib/together/votes.js";
import { PORT } from "./port.js";

const $ = (id) => document.getElementById(id), canvas = $('room'), view = await createView(canvas, $('hall'));
const kept = { partners: 1, wit: 50, house: 0, mode: 0, loud: 0.7, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('vault') || '{}') };
const keep = () => localStorage.setItem('vault', JSON.stringify(kept));
const sound = createSound(kept.loud); for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => sound.begin(), true);
$('table-says').after(slider(kept.loud, (v) => { kept.loud = v; sound.loud(v); keep(); }, () => sound.touch(4)));

/** What only this person's screen knows. */
const ui = { me: 0, x: 0, y: 0, drag: null, down: null, over: -1, overChute: false, picked: new Set(), no: -1, hint: null, byNumber: false, sort, points: [], asks: new Map(), wrong: new Map(), wrongAt: -1e9, word: (i) => (talk && housemate(i) && WORDS[talk.word(i)]) || '', speaks: (i) => !!talk && housemate(i) && talk.voice.speaks(i), held: (i) => talk && housemate(i) && talk.held(i) };
/** The others see the piece one drags, on its way over the room. */
function show() {
    const { drag } = ui, [x, y] = drag ? view.toRoom(ui.x, ui.y).map((v) => Math.round(v * 20) / 20) : [];
    if (talk) talk.hold(drag && here().phase === QUIET && y < DEEP ? { ids: drag.ids, x, y } : null);
}
let talk = null, comings = null, wants = null, room = null, seen = 0, shown = '', quiet = 0, night = -1, alone = false, brings = null, wished = '', missed = false, /* The last night in which that mark was told. */ stroke = -1;
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state && here(); }, get room() { return room; } };

function sort(ids) { return [...ids].sort((a, b) => (ui.byNumber ? numberOf(a) - numberOf(b) || kindOf(a) - kindOf(b) : kindOf(a) - kindOf(b) || numberOf(a) - numberOf(b)) || a - b); }
/** The night this person plays in; and whether whoever sits in seat i does too. */
const here = () => nightOf(room.state, ui.me), housemate = (i) => room.state.at[i] === room.state.at[ui.me];
const me = () => here().players[ui.me];
const tell = (...bytes) => room.say(bytes);
function say(text, frames = 260, there = '') { $('say').classList.remove('high'); $('say').textContent = text; quiet = text ? frames : 0; if (there) ui.refused = { text: there, x: ui.x, y: ui.y }; }
/** What there is to tell between two bells, one after the other, each for as long as it takes to read. `once`: only the first time ever. */
const tips = [];
function tip(text, once) {
    if (once) { kept.told ??= {}; if (kept.told[once]) return; kept.told[once] = 1; keep(); }
    tips.push(text);
}

export function begin({ partners = kept.partners, wit = kept.wit, house = kept.house, mode = kept.mode, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(NIGHT, partners, wit, house, mode);
    enter();
}
/** What one can say of a bench. */
const OF_BENCH = ['Look here', 'I take this one', 'Let this one be struck', 'Take this back'];
/** Somebody points at a bench, and says one of those: all see it for a while. */
function pointed(by, b, say = 0) { if (b >= 0 && b < 10) { ui.points = ui.points.filter((o) => o.by !== by); ui.points.push({ by, b, text: OF_BENCH[say] || OF_BENCH[0], at: performance.now() }); } }
/** "Take that back" means what whoever says it has just pointed at, or else what somebody else has laid, moved or taken up last. */
function backWhat(seat, word, at) {
    const state = room && here(); if (word !== 'back' || !state || state.phase !== QUIET || !housemate(seat)) return;
    const e = at && at.bench >= 0 ? null : state.events.findLast((o) => (o.what === 'landed' || o.what === 'up') && o.p !== seat && !state.players[o.p].computer);
    if (!e && !(at && at.bench >= 0)) return;
    pointed(seat, e ? e.b ?? e.benches[0] : at.bench, 3);
    if (e) say(`${seat === ui.me ? 'You ask' : `${state.players[seat].name} asks`} ${e.p === ui.me ? 'you' : state.players[e.p].name} to take back what ${e.p === ui.me ? 'you' : 'they'} did last`, 420);
}
/** A few things to say to the others, beside the pointer: a click on one says it. */
function offer(x, y, wishes) {
    const box = $('wish');
    box.replaceChildren(...wishes.map(([text, what]) => { const b = document.createElement('button'); b.textContent = text; b.addEventListener('click', () => { box.hidden = true; if (typeof what === 'function') { what(); return; } if (talk) talk.point(what); heard(ui.me, what); if (what.kind !== undefined) tell(OPS.WANT, turned(here(), what.beat), what.kind); }); return b; }));
    box.hidden = false;
    const { width, height } = box.getBoundingClientRect();
    box.style.left = `${Math.min(x + 6, innerWidth - width - 8)}px`; box.style.top = `${Math.max(8, Math.min(y - 12, innerHeight - height - 8))}px`;
}
/** The bench one has a hand on is one's own meanwhile: said as often as it needs to stay so. */
let told = { b: -1, at: 0 };
function busy(b) {
    if (!here().players.some((p) => p.on && !p.computer && p.i !== ui.me) || !(b >= 0 && b < 10) || (told.b === b && performance.now() - told.at < 1500)) return;
    told = { b, at: performance.now() };
    tell(OPS.HANDS, b);
}
/** Whether this person has moved within the last second: whoever does not for long can be gone on without. */
const stirs = watchMoves();
function hush() { if (talk) talk.close(); talk = comings = wants = null; $('talk').replaceChildren(); ui.points = []; ui.asks.clear(); }
/** The room is there to be played in. */
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { answers: true, onpoint: heard, note: say, onsaid: backWhat, how: 'Right click a bench to say something about it, a beat at the right to ask for a piece, a piece you hold to show it' }); comings = new Comings({ goesOn: true, without: (seat) => tell(WITHOUT, seat) }); wants = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(wants.box, comings.box, talk.bar); }
    ui.me = room.seat; ui.drag = ui.down = ui.hint = null; ui.picked.clear(); night = -1; say('');
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
/** To a table that another computer holds; or up from it. */
const GOES_ON = 'The table is gone. The night goes on here, with the computer for the others';
async function sit() {
    if (room && room.where !== 'here') { hush(); room.close(); room = null; $('resume').hidden = true; menu('You have left the table. The computer goes on for you'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where? Give the name or address of the computer that holds the table.'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('doors').hidden = true; $('start').hidden = false; menu(why); } });
        // Whoever comes to an empty table begins a night there; to others one goes along.
        alone = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
const WHERE = `Friends at another computer? Give its name or address, such as 10.1.0.8. A port, if you were told one, goes behind it: 10.1.0.8:${PORT}`;
function menu(text) { $('table-says').textContent = text || WHERE; const there = room && room.where !== 'here'; $('join').textContent = there ? 'Leave the table' : 'Sit down'; const all = there && room.seated ? everybody(room.state) : [], first = all.length > 1 && firstOf(room.state, all);
    // (With nobody else at the table there is nobody to ask; and to agree is another thing than to ask.)
    $('go').textContent = all.length < 2 ? 'Start' : me().next && here().phase !== OVER ? 'Take back the wish for a new night' : first && first !== me() ? `A new night, as ${first.name} asks` : 'Ask for a new night'; $('resume').textContent = room && here() && here().phase === OVER ? 'Back to the last night' : 'Go on with the night'; }

/** Somebody asks for something at a beat, or shows a piece they hold: it stands beside them for a while. */
function asked(by, { beat, have, kind, fall, bank }) {
    if (bank) { ui.asks.set(by, { beat: 0, text: 'Shall we bank?', at: performance.now() }); if (by !== ui.me && by >= 0) say(`${here().players[by].name} asks whether you all bank. Answer with \u201cYes\u201d or \u201cNo\u201d`, 480); return; }
    const state = here(), s = beat >= 1 && beat <= 9 && state.strikes.find((q) => q.beat === beat), held = have >= 0 && state.where[have] === 100 + by, n = beat >= 1 && beat <= 9 && turned(state, beat);
    if (!s && !held && !n) return;
    ui.asks.set(by, { beat: n ? beat : 0, text: held ? `I have ${KIND_NAMES[kindOf(have)]} ${numberOf(have)}` : fall && s ? `Let the ${n} fall` : `${KIND_NAMES[kind] || (s ? (s.bare ? 'Lure' : 'Brace') : 'Drill')} ${n}, please`, at: performance.now() });
}
const heard = (seat, to) => !housemate(seat) || (to.beat || to.bank || to.have !== undefined ? asked(seat, to) : pointed(seat, to.bench, to.say));
/** The keys that steer, held now; and whether they do, or the pointer: whichever was used last. */
const WAY = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] }, down = new Set();
/** Where the runner is to go in the sweep: to the pointer, or where the keys say. */
function held() {
    if (here().phase !== SWEEP) return stirs() ? 1 : 0;
    // (The others have gone on without this person: they stand by the bank until they move.)
    if (me().away && !stirs()) return 0;
    const inside = (x, y) => aimAt(Math.max(0.3, Math.min(WIDE - 0.3, x)), Math.max(0.3, Math.min(DEEP - 0.3, y)));
    if (ui.keys) {
        const p = me();
        let x = p.x, y = p.y;
        for (const k of down) { x += WAY[k][0] * 2; y += WAY[k][1] * 2; }
        return inside(x, y);
    }
    // (Off the floor, as on the buttons, it says nothing. On a bench one goes to where its gold falls, not among the pieces.)
    const [x, y] = view.toRoom(ui.x, ui.y);
    if (y > DEEP + 0.2 || y < -0.4 || x < -0.4 || x > WIDE + 0.4) return 0;
    const on = BENCHES.find(([bx, by]) => Math.abs(x - bx) < 1.75 && Math.abs(y - by) < 0.72);
    return on ? inside(x, on[1] + (on[1] < 4 || (on[1] < 5 && y > on[1]) ? 1.35 : -1.05)) : inside(x, y);
}
/** Why the bell would bring less than before, in a few words. */
function less(was, now) {
    const by = `${was.coins - now.coins} less: `;
    for (const f of now.falls) {
        const o = was.falls.find((q) => q.beat === f.beat);
        if (!o) continue;
        if (o.held && !f.held) return by + `the strike on ${f.n} is not held any more`;
        if (!f.held && o.target !== f.target) return by + `the strike on ${f.n} goes for another circuit now`;
    }
    return by + 'the drills pay less as they lie now';
}
/** One frame of the game, whatever the time is: for tests. */
function step() { room.once(held()); news(); }

/** What has happened that this person is to be told in words. */
function news() {
    const state = here();
    if (room.where !== 'here' && !room.seated) return;
    if (alone && room.where !== 'here') { alone = false; if (room.who.filter(Boolean).length === 1) tell(NIGHT, kept.partners, kept.wit, kept.house, kept.mode); }
    document.body.classList.toggle('ended', state.phase === OVER);
    if (state.nights !== night) { const late = night < 0 && room.where !== 'here' && (state.round > 1 || state.phase !== QUIET) && state.phase !== OVER; seen = night < 0 && room.where !== 'here' ? state.events.at(-1)?.id || 0 : 0; night = state.nights; tips.length = 0; brings = null; shown = ''; view.fresh(seen); if (!$('over').hidden) { $('over').hidden = true; $('acts').hidden = false; }
        // (One of them has begun it for all: they read who.)
        const g = room.state, by = g.led >= 0 ? seatOf(g, g.led) : null, begun = room.where !== 'here' && by && by.i !== ui.me && by.on && !by.computer ? `${by.name} has begun a night. ` : '', against = other(g, g.at[ui.me]), led = begun + (against ? `Against ${list(against.names)}, who ${against.names.length > 1 ? 'have' : 'has'} the same house and the same warden: more gold banked at the end wins. ` : '');
        // Whoever comes in the middle reads how far the others are, and what there is to do now.
        if (late) {
            const with_ = list(state.players.filter((p) => p.on && !p.computer && p.i !== ui.me).map((p) => p.name)), bells = ROUNDS - state.round + 1;
            tip(`${with_ ? `You join ${with_}` : 'You join'} at lock ${state.room} of ${ROOMS}, with ${bells} ${bells === 1 ? 'bell' : 'bells'} left. ${state.house ? `${HOUSES[state.house].name}: ${HOUSES[state.house].says}. ` : ''}Drag a piece of your hand to where it fits, or press Hint; then Done`);
            tip('At the bell you run to where your pointer is, or by the arrow keys: to the gold, and out of the red');
        } else if (state.house) say(`${led}${HOUSES[state.house].name}: ${HOUSES[state.house].says}`, 900);
        else if (led) say(led + HOUSES[0].name, 600);
        else say('Lay what you like, then press Done. At the bell you run for the gold: you go where your pointer is, or by the arrow keys', 900);
        // Whoever was away when the last one ended has not seen how.
        if (missed) { quiet = 0; tips.unshift(`While you were away the last night ended, with ${state.last} gold banked together, and ${by && by.i !== ui.me ? by.name : 'somebody'} began a new one`); }
    }
    missed = me().away;
    for (const e of state.events) {
        if (e.id <= seen) continue;
        seen = e.id; sound.hear(e, state, ui.me);
        const mine = e.p === ui.me;
        if (e.what === 'open' && mine) {
            // Which benches, and what each lacks.
            ui.wrong = new Map(parts(state, me()).flatMap((part) => [...part.benches]).flatMap(([b, ids]) => (ids.length && !isCircuit(ids) ? [[b, lacks(ids)]] : []))); ui.wrongAt = performance.now();
            const why = [...ui.wrong.values()];
            say(`Not done yet. Framed in orange: ${why.join('; ')}. Finish it, or press Esc to take it back`, 420);
        }
        if (e.what === 'landed' && e.with.length && (mine || e.with.includes(ui.me))) say(`${list([e.p, ...e.with].filter((i) => i !== ui.me).map((i) => state.players[i].name))} and you have made a circuit together`);
        if (e.what === 'up') say(mine ? `${e.many} pieces are in your hand again: lay them otherwise, and they pay all` : `${state.players[e.p].name} took a row of ${e.many} up, to build with it anew`, 320);
        // (Banking is everybody's matter: the lock hears it.)
        if (e.what === 'banks' && !mine && e.v) say(e.on ? `${state.players[e.p].name} banks ${e.v} at this bell` : `${state.players[e.p].name} carries on after all`, 320);
        // (What was free as one clicked and was not any more when the table heard of it.)
        if (e.what === 'stays' && mine) say(whyNotUp(state, me(), e.b) || 'That row stays where it is: try again', 360);
        if (e.what === 'hands' && mine) say(`${state.players[e.by].name} is at work on that bench: it is free again in a moment`, 300, `${state.players[e.by].name} is at work there`);
        if (e.what === 'theirs' && mine) say(`${state.players[e.by].name} is still at work with that one: only they can move it`, 300, `${state.players[e.by].name} is at work with it`);
        if (e.what === 'taken' && mine) say(`${state.players[e.by].name} was quicker: a piece you had laid out is in another circuit now`);
        // (What a partner played by the computer answers when asked for a piece it cannot give.)
        if (e.what === 'cannot') say(`${state.players[e.p].name}: ${e.has ? `I have ${KIND_NAMES[e.kind]} ${e.n}, but it fits nowhere yet` : `none of us has ${KIND_NAMES[e.kind]} ${e.n}${e.other.length ? `. I do have ${list(e.other.map((k) => `${KIND_NAMES[k]} ${e.n}`))}` : ''}`}`, 420);
        if (e.what === 'quiet') {
            ui.hint = null; brings = null; if (state.round > 1) say('');
            if (state.room === ROOMS && state.round < ROUNDS && me().haul) tip(`If the vault opens at this bell, the ${me().haul} you carry and all you gather then is banked for you, ${times(me().times)} as it counts: Bank only makes sure of it before`, 'last');
            if (state.room === 1) tip('Only gold that is picked up opens the lock. What the bell throws lies on the floor for a while, and no longer', 'pick');
            if (state.room === ROOMS - 1) tip('The vault behind this lock begins empty: what this lock gets too much helps nobody open it. You keep it all the same', 'spill');
            if (state.round === ROUNDS - 1) tip('One bell more after this. If dawn comes and the vault is shut, you keep only as much of what you carry as the lock is full. What is banked is all yours', 'dawn');
            if (state.round === ROUNDS) tip(state.room < ROOMS ? 'The last bell, and the vault is out of reach. Bank what you carry; of what you pick up in the run you keep as much as this lock is full, so gather all you can' : `The last bell. If the vault opens, all you carry counts${me().haul ? ` ${times(me().times)}` : ''}; if not, you keep as much of it as the vault is full${me().haul ? '. Bank makes sure of it' : ''}. So every coin counts twice`);
            const bare = state.strikes.filter((s) => s.bare).length;
            if (bare) { if (!kept.told?.bare) tips.length = 0; tip(`You held ${state.held} blows, and the warden has learned: ${bare === 1 ? 'one comes' : bare + ' come'} now that no brace holds, marked in yellow. A Lure of its number still draws it where you like. Keep out of its way`, 'bare'); }
            if (state.round > 1) {
                tip('A row pays half if the same numbers of the same kinds stood together at the last bell, on any bench. With one that was not among them it pays all', 'worn');
                { const n = DRAW[state.players.filter((o) => o.on).length]; tip(`At every bell you get ${n} new pieces, one more for each row the hammer broke, up to three, and as many as you gave back`, 'draw'); }
                if (me().haul) tip(`You carry ${me().haul}, and it counts ${times(me().times)}. Bank puts that away at the bell, and the multiplier you give up strikes the lock. Carried on it counts for more after each run without a hit, and for less after one`, 'bank');
                { const { lock } = state, lacks = lock.need - lock.got - forecast(state).coins, on = state.players.filter((o) => o.on && !o.banking), all = on.reduce((a, o) => a + forces(state, o), 0); if (lacks > 0 && all >= lacks && me().haul) tip(on.length > 1 ? `The lock lacks about ${lacks} at this bell. If you bank together, that strikes it for ${all}` : `The lock lacks about ${lacks} at this bell. Banking would strike it for ${all}`, 'force' + state.room); }
                { const all = BENCHES.map((_, b) => b).filter((b) => !shut(state, b)), old = all.filter((b) => { const ids = onBench(state, b); return ids.length && worn(state, ids); }); if (old.length > 5 && all.filter((b) => !onBench(state, b).length).length < 3) tip('The benches fill up with rows that pay half. Right click one to take it up into your hand, one at each bell: laid otherwise its pieces pay all again', 'up'); }
                tip('Rest the pointer on a red row at the right: it says what the warden is after, and what stops it', 'rows');
            }
        }
        if (e.what === 'swept' && e.thrown > e.got) { const lay = e.thrown - e.got - e.crushed; tip(`Of ${e.thrown} gold you picked up ${e.got} together. ${[e.crushed && `${e.crushed} lay under the hammer`, lay > 0 && `${lay} was left lying`].filter(Boolean).join(', ')}`); }
        // (A mark of the house, said when it is earned: it counts for all people in the night, however that ends.)
        if (e.what === 'landed' && e.moved >= 5 && !state.players[e.p].computer && stroke !== state.nights) { stroke = state.nights; if (!((me().book?.marks?.[state.house] || 0) >> 2 & 1)) say(`One stroke: ${mine ? 'you have' : state.players[e.p].name + ' has'} remade ${e.moved} pieces at once. That is a mark of this house, for each of you`, 480); }
        else if (e.what === 'landed' && mine && brings) { const now = forecast(state); if (now.coins < brings.coins) say(less(brings, now)); }
        if (e.what === 'shut') tip(`The lock keeps what it has: ${e.lacks} more ${e.lacks === 1 ? 'opens' : 'open'} it`);
        if (e.what === 'hit' && mine) say((e.drops ? `Hit: ${e.drops} of your gold falls down about you` : 'Hit: you stand still for a moment') + (e.times > 2 && e.haul ? `, and the rest counts ${times(e.now)}, not ${times(e.times)}` : ''), 200);
        if (e.what === 'gift') { const gift = GIFTS.find((o) => o.id === e.gift); tips.length = 0; tip(`${e.tie ? 'You pointed at different ones, and chance took ' : ''}${gift.name}: ${gift.says}`); if (state.room === ROOMS - 1) tip('Behind this lock comes the vault itself, and that begins empty: what you gather over what this lock asks is not carried on to it'); if (state.room === ROOMS) tip('The last lock is the vault itself. It begins empty. When it opens the night is won, and what you carry is banked for you, as many times as it counts'); }
        if (e.what === 'banked' && mine && state.phase === SWEEP) tip('The lock counts all gold you pick up, banked or not', 'counts');
        if (e.what === 'unlocked') say(e.last ? 'The vault is open! Gather on: when the last beat is over it pours out' : `The lock is open: ${e.pays} for each of you`, e.last ? 480 : 260);
        if (e.what === 'pours') say('Nothing strikes any more: gather what you can', 480);
        if (e.what === 'bell') { about = ''; $('wish').hidden = true; tips.length = 0; if (!kept.rung) { kept.rung = 1; keep(); } ui.hint = null; ui.drag = null; ui.picked.clear(); say(state.round < 3 ? 'Run! You go where the pointer is, or by the arrow keys: to the gold, and out of the red' : 'Run to the gold, and out of the red', state.round < 3 ? 420 : 150); }
    }
    if (state.phase === QUIET) brings = forecast(state);
    // Who wants another night, and whom that waits for.
    const g = room.state, people = everybody(g), first = firstOf(g, people), what = (next) => `a new night in ${HOUSES[next.house].name}${next.mode ? `, ${MODES[next.mode].name}` : ''}`;
    wants?.look(g, people, me(), state.phase === OVER, what, (p) => nightOf(g, p.i).phase === OVER);
    const wish = state.phase !== OVER ? '' : wishes(first, me(), list(people.filter((p) => !p.next && !p.away).map((p) => p.name)), first && what(first.next));
    if (wish !== wished) { wished = wish; $('waits').textContent = wish; }
    // (Nobody waits for the other vault while the night is on.)
    if (room.where !== 'here') comings.look(g.at.map((_, i) => seatOf(g, i)), ui.me, state.phase !== SWEEP, (p) => (state.phase === OVER ? !!p.next : !housemate(p.i) || ready(g, p.i)));
    rivals(other(g, g.at[ui.me]));
    if (quiet && !--quiet) $('say').textContent = '';
    if (!quiet && tips.length && state.phase === QUIET) { const text = tips.shift(); say(text, 120 + 4 * text.length); }
    const p = me(), open = state.phase === QUIET, now = [open, p.done, p.banking, p.haul, p.times, state.phase, state.players.map((o) => o.door), state.phase === OVER && $('against').textContent].join();
    if (now === shown) return;
    shown = now;
    $('done').disabled = !open; $('bank').disabled = !open || !p.haul;
    $('done').textContent = p.done ? 'I\u2019m not done' : 'Done';
    $('done').classList.toggle('on', p.done); $('bank').classList.toggle('on', p.banking);
    $('bank').textContent = p.haul ? (p.banking ? 'Banking ' : 'Bank ') + Math.floor(p.haul * p.times / 2) + (p.times > 2 ? `\nlock +${forces(state, p)}` : '') : 'Bank';
    $('doors').hidden = state.phase !== DOORS;
    if (state.phase === DOORS) doors(state);
    if (state.phase === OVER) finish();
}
/** The other vault, as far as this person has come themselves; and at the end, who has won. */
function rivals(they) {
    $('rivals').hidden = !they; $('against').hidden = !they;
    if (!they) return;
    const { names, round, over, then, mine } = they, verb = names.length > 1, who = list(names), put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
    put('rival-names', who); put('rival-at', over ? `at the end, with ${they.sum}` : `now at bell ${round}`); if (here().phase === OVER) put('than', '');
    $('rival-sums').hidden = !then;
    if (then) for (const [id, v] of [['rival-bell', `after bell ${mine.round}`], ['their-locks', then.opened], ['my-locks', mine.opened], ['their-gold', then.gold], ['my-gold', mine.gold], ['their-thrown', then.thrown], ['my-thrown', mine.thrown], ['their-hits', then.hit], ['my-hits', mine.hit]]) put(id, String(v));
    const duels = me().book?.duels, { sum } = here();
    put('against', !they.ended ? `${who} ${verb ? 'are' : 'is'} still at bell ${round}` : (sum > they.sum ? `You win, ${sum} against ${they.sum}` : sum < they.sum ? `${who} ${verb ? 'win' : 'wins'}, ${they.sum} against ${sum}` : 'Even') + (duels ? `. You have won ${duels.won} of ${duels.nights}` : ''));
}
const asks = (state, bold) => { const many = state.players.filter((p) => p.on).length; return needOf(state.room + 1, many, bold, askOf(state.house, many)); };
function doors(state) {
    const over = state.lock.got - state.lock.need;
    $('unlocked').textContent = `The lock is open: ${state.lock.pays} for each of you${over <= 0 ? '' : state.room + 1 < ROOMS ? `. The ${over} gold it had too much is in the next lock already` : '. The next is the vault itself, and begins empty'}`;
    const all = state.players.filter((p) => p.on && !p.computer), there = all.filter((p) => !p.away), slow = there.filter((p) => p.door < 0 && p.i !== ui.me).map((p) => p.name), vote = tally(there.map((p) => p.door));
    $('vote').textContent = asking(all.length, vote, me().door, list(slow)); $('toss').hidden = !vote?.tied;
    // (The cards stay the same ones while people point: a new one would lose the click that is on its way.)
    const cards = $('door-list'), key = JSON.stringify([state.nights, state.room, state.doors]);
    if (cards.dataset.key !== key) {
        cards.dataset.key = key;
        cards.replaceChildren(...state.doors.map((_, k) => { const b = document.createElement('button'); b.className = 'door'; b.innerHTML = '<strong></strong><span></span><em></em><small></small>'; b.addEventListener('click', () => tell(OPS.DOOR, k)); return b; }));
    }
    state.doors.forEach((d, k) => {
        const b = cards.children[k], gift = GIFTS.find((o) => o.id === d.gift), who = state.players.filter((p) => p.on && !p.computer && p.door === k).map((p) => (p.i === ui.me ? 'You' : p.name));
        [gift.name, gift.says, d.bold ? `The next lock asks ${asks(state, true)} gold, not ${asks(state)}, and pays three times as much` : '', who.join(', ')].forEach((t, i) => { b.children[i].textContent = t; });
        b.classList.toggle('on', me().door === k);
    });
}
$('toss').addEventListener('click', () => tell(OPS.DOOR, CHANCE));

// --- the hands ----------------------------------------------------------------------------

function stage(ids, b) { ui.hint = null; if (b < 10 && shut(here(), b)) return say('That bench is shut in this house', 300, 'Shut in this house'); for (const id of ids) tell(OPS.STAGE, id, b); }
function takeBack(ids) {
    const p = me(), own = ids.filter((id) => p.fresh.includes(id) || p.plan.some((m) => m[0] === id));
    stage(own, HOME);
    if (own.length < ids.length) say('That one was on the table before: it stays there, in any circuit you like', 300, 'It stays on the table');
}

/** A piece of the hand goes by itself where it fits, alone or with two others of the hand. */
function fit(id) {
    const state = here(), p = me(), now = laidOut(state, p), read = (b) => now.get(b) || onBench(state, b), hand = handOf(state, ui.me).filter((x) => !p.plan.some((m) => m[0] === x));
    // (Where the hint would have it, if it has said so.)
    const hinted = ui.hint && ui.hint.moves.get(id);
    if (hinted !== undefined && hinted !== null) { const { hint } = ui; stage([id], hinted); hint.moves.delete(id); hint.ids.delete(id); if (hint.ids.size) ui.hint = hint; return; }
    // Of several benches the one where it brings most at the bell.
    const all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((b) => heldBy(state, p, b) < 0), brings_ = (b) => { const where = [...state.where]; where[id] = b; return forecast(state, where).coins; };
    const at = all.filter((b) => read(b).length && isCircuit([...read(b), id])).map((b) => [brings_(b), b]).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0];
    if (at) return stage([id], at[1]);
    const free = all.find((b) => !read(b).length && !shut(state, b));
    if (free !== undefined) for (const a of hand) for (const c of hand) if (a < c && a !== id && c !== id && isCircuit([id, a, c])) return stage(sorted([id, a, c]), free);
    ui.no = id; setTimeout(() => { ui.no = -1; }, 450);
    say('It fits nowhere as things lie: a circuit would have to be remade');
}

/** What the computer would do in one's place: the pieces that would move, and where to. */
function hint() {
    const state = here();
    if (me().plan.length) { say('First finish what you have laid out, or take it back with Esc: the hint goes by what lies there'); return; }
    let moves = null;
    // (Never one after which the bell would bring less: that is what one reads beside it.)
    const { coins } = forecast(state), after = (list) => { const where = [...state.where]; for (const [id, b] of list) where[id] = b; return forecast(state, where).coins; };
    for (let k = 0; k < 6 && !moves; k++) { moves = choose({ ...state, where: [...state.where] }, me(), 1, Math.random); if (moves && after(moves) < coins) moves = null; }
    if (!moves) { say('The computer finds no single move that brings more. What it cannot see is a remaking of many rows at once: that is where people are better', 420); return; }
    ui.hint = { moves: new Map(moves), ids: new Set(moves.map((m) => m[0])), benches: new Set(moves.map((m) => m[1])) };
}

canvas.addEventListener('pointermove', (e) => {
    ui.x = e.clientX; ui.y = e.clientY; ui.keys = false;
    if (!room || here().phase !== QUIET) return;
    if (ui.down && !ui.drag && ui.down.id !== undefined && Math.hypot(e.clientX - ui.down.x, e.clientY - ui.down.y) > 5) {
        const { id, ids } = ui.down;
        // With Shift a piece of a bench brings those after it.
        ui.drag = { id, ids: ui.picked.has(id) ? sorted([...ui.picked]) : e.shiftKey && ids ? ids.slice(ids.indexOf(id)) : [id] };
    }
    const to = view.under(here(), me(), e.clientX, e.clientY);
    // (What one takes from a bench, or holds over one, or has laid out there and not finished.)
    if (ui.drag) busy(to.place === 'bench' ? to.b : here().where[ui.drag.id]); else if (to.place === 'bench' && me().plan.some((m) => m[1] === to.b || m[2] === to.b)) busy(to.b);
    if (!ui.drag) explain(aboutBeat(view.rowAt(e.clientX, e.clientY)) || (to.place === 'bench' ? aboutWorn(to.b) : ''), to.place === 'bench' && e.clientY > innerHeight / 2);
    ui.over = ui.drag && to.place === 'bench' ? to.b : -1;
    ui.overChute = !!ui.drag && to.place === 'chute';
});
canvas.addEventListener('pointerdown', (e) => {
    ui.x = e.clientX; ui.y = e.clientY;
    if (!room || here().phase !== QUIET || e.button) return;
    const to = view.under(here(), me(), e.clientX, e.clientY);
    ui.down = { ...to, x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', (e) => {
    const { down, drag } = ui;
    ui.down = ui.drag = null; ui.over = -1; ui.overChute = false;
    if (!down || !room || here().phase !== QUIET) return;
    const p = me(), state = here();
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
        if (to.place !== 'hand' && !traded.length && !drag.ids.some((id) => p.plan.some((m) => m[0] === id))) say('That was beside the bench: let go of it over one', 300, 'Beside the bench');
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
canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const others = room && talk && talk.voice.with, to = room && here().phase === QUIET ? view.under(here(), me(), e.clientX, e.clientY) : {}, beat = room && here().phase === QUIET && (others || here().players.some((p) => p.on && p.computer)) ? view.rowAt(e.clientX, e.clientY) : 0;
    $('wish').hidden = true;
    if (beat) {
        const n = turned(here(), beat), s = here().strikes.find((q) => q.beat === beat);
        offer(e.clientX, e.clientY, [...KIND_NAMES.map((name, kind) => [`${name} ${n}, please`, { beat, kind }]), ...(s ? [[`Let the ${n} fall`, { beat, fall: 1 }]] : [])]);
    } else if (to.id !== undefined && here().where[to.id] === 100 + ui.me) { if (others) { talk.point({ have: to.id }); asked(ui.me, { have: to.id }); } } else if (to.b !== undefined) {
        // (A row that pays half may be taken up; why not, if not, is said when one tries.)
        const ids = onBench(here(), to.b), up = ids.length && worn(here(), ids) ? [['Take this row up into my hand', () => { const why = whyNotUp(here(), me(), to.b); if (why) say(why, 360); else tell(OPS.UP, to.b); }]] : [], all = [...up, ...(others ? OF_BENCH.map((text, say) => [text, { bench: to.b, say }]) : [])];
        if (all.length) offer(e.clientX, e.clientY, all); else if (ids.length) say('Only a row that lay together like this at the last bell can be taken up into the hand', 300);
    }
});
addEventListener('pointerdown', (e) => { if (!$('wish').hidden && !$('wish').contains(e.target)) $('wish').hidden = true; }, true);
const done = () => tell(OPS.DONE), bank = () => { if (me().haul) tell(OPS.BANK); };
addEventListener('keyup', (e) => down.delete(e.key.toLowerCase()));
addEventListener('blur', () => down.clear());
addEventListener('keydown', (e) => {
    if (room && here().phase === SWEEP && WAY[e.key.toLowerCase()]) { down.add(e.key.toLowerCase()); ui.keys = true; e.preventDefault(); return; }
    if (!room || here().phase !== QUIET || !$('start').hidden || e.repeat) return;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape' && !$('wish').hidden) { $('wish').hidden = true; return; }
    if (e.key === 'Escape') { tell(OPS.CLEAR); ui.picked.clear(); ui.drag = ui.down = ui.hint = null; }
    // (Only on, never off: whoever holds D already to run as the bell rings would take it back.)
    if (key === 'd' && !me().done) done();
    if (key === 'b') bank();
    if (key === 's') ui.byNumber = !ui.byNumber;
    if (key === 'h') hint();
});
$('done').addEventListener('click', done);
$('bank').addEventListener('click', bank);
$('hint').addEventListener('click', hint);
$('bank').addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (room && here().phase === QUIET && talk && talk.voice.with) { talk.point({ bank: 1 }); asked(ui.me, { bank: 1 }); } });

/** What the pointer rests on, in words; gone when it moves on. */
let about = '';
function explain(text, high = false) { if (text === about) return; if (text) { say(text, 1e9); $('say').classList.toggle('high', high); } else if ($('say').textContent === about) say(''); about = text; }
const times = (v) => `\u00d7${v / 2}`;
$('bank').addEventListener('pointerenter', () => {
    const p = me();
    explain(p.haul ? `Bank at the bell: ${p.haul} ${times(p.times)} is ${Math.floor(p.haul * p.times / 2)}, safe. ${p.times > 2 ? `The multiplier you give up strikes the lock: ${forces(here(), p)} of the ${here().lock.need} it asks for` : 'With a higher multiplier it would strike the lock as well'}; then you begin again at \u00d71. Carried on, a run without a hit makes it ${times(Math.min(8, p.times + 1))}${p.times >= 8 ? ', which is the most' : ''}; a hit, ${times(2 + Math.floor((p.times - 2) / 2))} and a quarter less. If the vault is shut at dawn, you keep only as much of what you carry as the lock is full${talk && talk.voice.with ? '. A right click asks the others whether you all bank' : ''}` : 'Nothing to bank yet: first run for some gold');
});
$('done').addEventListener('pointerenter', () => explain('The bell rings when everybody is done'));
$('hint').addEventListener('pointerenter', () => explain('Shows a move the computer would make: which pieces, and to which bench'));
for (const id of ['bank', 'done', 'hint']) $(id).addEventListener('pointerleave', () => explain(''));
/** Of a circuit that pays half: why, and what would change it. */
function aboutWorn(b) {
    const state = here(), ids = onBench(state, b);
    return !ids.some((id) => kindOf(id) === DRILL) || !worn(state, ids) ? '' : `Pays half: these numbers of these kinds lay together at the last bell. ${ids.length === 9 ? 'Taken apart, and its drills laid with other kinds, they pay all again' : 'With a number or kind that was not among them it pays all'}. A right click takes the row up into your hand, one at each bell`;
}
/** Of a row of the beats: what the warden is after on it, and what can be done about it. */
function aboutBeat(row) {
    const state = here(), s = row && state.strikes.find((q) => q.beat === row);
    if (!s) return '';
    if (s.bare) return `The warden strikes on ${s.n}, at ${HABITS[s.habit].says}. No brace holds this one, for you held many at the last bell. A Lure ${s.n} draws it to its own bench: choose what it may have`;
    const what = s.need === 2 ? `Both Braces ${s.n}, on any bench, hold it and throw` : `A Brace ${s.n} on any bench holds it and throws`;
    return `The warden strikes on ${s.n}, at ${HABITS[s.habit].says}${HABITS[s.habit].name === 'Newest' ? ' (a piece laid there or taken away; out and back again is no change)' : ''}. ${what} out ${thanks(state, s)}. A Lure ${s.n} draws it to its own bench, and of two the one on the bench changed last. Of benches that are equal it takes the first, from the top left`;
}
addEventListener('resize', () => view?.size());

// --- before and after ------------------------------------------------------------------------

function finish() {
    const state = here(), on = state.players.filter((p) => p.on), before = me().before;
    kept.book = me().book; keep();
    const won = marksOf(state), had = me().had || 0, next = state.house + 1;
    $('marks').replaceChildren(...MARKS.map((m, k) => {
        const li = document.createElement('li'), got = won >> k & 1;
        li.className = got ? 'won' : ''; li.innerHTML = '<b></b><span></span>';
        li.children[0].textContent = `${got || had >> k & 1 ?'\u25cf' : '\u25cb'} ${m.name}`;
        li.children[1].textContent = got && !(had >> k & 1) ? 'new in your book' : got ? 'again' : had >> k & 1 ? 'in your book already' : m.says;
        return li;
    }));
    // The way on: to the house that is open now.
    $('on').hidden = next >= HOUSES.length || lastOpen(kept.book) < next; $('on').textContent = `On to ${HOUSES[next]?.name}`;
    $('again').textContent = $('on').hidden ? 'Again' : 'Here again';
    town();
    const spare = ROUNDS - state.round;
    $('locks').textContent = `${HOUSES[state.house].name}. ` + (state.opened < ROOMS ? `Dawn. ${state.opened} of ${ROOMS} locks are open` + (state.lock.got < state.lock.need ? `, and the next lacked ${state.lock.need - state.lock.got}` : '') : 'The vault is open' + (spare ? `, with ${spare === 1 ? 'one bell' : spare + ' bells'} to spare: ${spare * early(state)} more for each` : ' at the last bell'));
    $('sum').textContent = state.sum;
    const many = on.length > 1 ? `with ${on.length} playing` : 'alone';
    $('than').textContent = !before ? `Your first night here ${many}` : state.sum > before ? `The best yet ${many}: before it was ${before}` : state.sum === before ? `As much as the best yet ${many}` : `The best ${many} is ${before}`;
    story(state);
    $('locks').textContent += on.some((p) => p.did.kept) ? `. It was ${Math.floor(100 * keeps(state))} % full, so you kept that much of what you carried` : '';
    const row = (label, f) => `<tr><th>${label}</th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + row('Banked', (p) => p.bank) + (on.some((p) => p.did.left) ? row('Left behind at dawn', (p) => p.did.left || 0) : '') +row('Most at one time', (p) => p.did.banked) + row('Pieces laid', (p) => p.did.laid) + row('Pieces remade', (p) => p.did.moved) + row('Most remade at once', (p) => p.did.best) + row('Times hit', (p) => p.did.hit);
    document.querySelectorAll('.who').forEach((td, k) => { td.textContent = [...(on[k].past || []), on[k].i === ui.me ? 'you' : on[k].name].join(', then ').replace(/^you$/, 'You'); });
    $('up').hidden = room.where === 'here';
    $('over').hidden = false; $('acts').hidden = true; say('');
}
/** The night, bell by bell: the gold thrown out at each, where a lock opened, and where somebody was hit. */
function story(state) {
    const all = state.sums, most = Math.max(1, ...all.map((o) => o.thrown)), best = all.findIndex((o) => o.thrown === most);
    $('story').replaceChildren(...all.map((o, k) => {
        const div = document.createElement('div'), before = all[k - 1] || { opened: 0, hit: 0 }, opened = o.opened > before.opened, hit = o.hit > before.hit;
        div.innerHTML = '<span></span><i></i><b></b><small></small>';
        div.className = [k === best && 'best', opened && 'opened'].filter(Boolean).join(' ');
        div.children[0].textContent = o.thrown; div.children[1].style.height = `${Math.max(2, Math.round(44 * o.thrown / most))}px`;
        div.children[2].textContent = `bell ${o.round}`; div.children[3].textContent = [opened && (o.opened === ROOMS ? 'the vault' : `lock ${o.opened}`), hit && 'a hit'].filter(Boolean).join(', ');
        return div;
    }));
}
/** The houses of the town, with the marks this person's book has in each. */
function town() {
    const last = lastOpen(kept.book), has = (k, m) => (kept.book?.marks?.[k] || 0) >> m & 1, says = (k) => {
        $('house-says').textContent = k > last ? `Opens once you have had the vault of ${HOUSES[k - 1].name} open` : HOUSES[k].says;
        $('to-win').replaceChildren(...(k > last ? [] : MARKS.map((m, i) => { const li = document.createElement('li'); li.className = has(k, i) ? 'won' : ''; li.textContent = `${has(k, i) ? '\u25cf' : '\u25cb'} ${m.name}: ${m.says}`; return li; })));
    };
    kept.house = Math.min(kept.house, last);
    $('town').replaceChildren(...HOUSES.map((h, k) => {
        const b = document.createElement('button'), dots = document.createElement('span');
        b.className = 'house'; b.textContent = h.name; b.setAttribute('aria-disabled', k > last); dots.className = 'dots';
        if (k > last) dots.textContent = 'locked'; else for (let m = 0; m < 3; m++) { const i = document.createElement('i'); if (has(k, m)) i.className = 'won'; dots.append(i); }
        b.append(dots); b.classList.toggle('on', kept.house === k);
        // (One that is locked says how it opens.)
        b.addEventListener('click', () => { if (k > last) { says(k); return; } kept.house = k; keep(); town(); });
        b.addEventListener('pointerenter', () => says(k)); b.addEventListener('pointerleave', () => says(kept.house));
        return b;
    }));
    says(kept.house);
    // Who has not rung a bell yet reads how it goes; the others have the town, and the rules one click away.
    $('rules').hidden = !!kept.rung; $('places').hidden = !kept.rung;
}
$('how').addEventListener('click', () => { $('rules').hidden = false; $('places').hidden = true; });
$('known').addEventListener('click', () => { $('rules').hidden = true; $('places').hidden = false; });
town();
/** What brings the buttons of the first page up to date. */
const shows = [];
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); if (name === 'mode') { $('mode-says').textContent = MODES[kept.mode].says; $('mates').hidden = kept.mode > 0; } };
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where; menu('');
$('join').addEventListener('click', sit);
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
// Out to the first page and in again: the night waits, as long as nobody presses Start.
const seated = () => menu(room && room.where !== 'here' ? (here().phase === OVER ? 'You are still at the table, and the night is over. A new one begins when all of you have asked for one' : 'You are still at the table, and the others wait for you. A new night begins only when all of you ask for one. If you leave it, the computer goes on for you') : '');
$('up').addEventListener('click', () => { $('over').hidden = true; $('start').hidden = false; town(); sit(); });
$('out').addEventListener('click', () => { kept.mode = room.state.mode; for (const f of shows) f(); town(); seated(); $('start').hidden = false; $('acts').hidden = true; $('resume').hidden = false; });
$('resume').addEventListener('click', () => { const over = here().phase === OVER; $('start').hidden = true; $('acts').hidden = over; $('over').hidden = !over; });
$('again').addEventListener('click', () => begin({ house: here().house }));
$('on').addEventListener('click', () => { kept.house = here().house + 1; keep(); town(); begin(); });
$('back').addEventListener('click', () => { seated(); $('resume').hidden = false; $('acts').hidden = true; $('over').hidden = true; $('start').hidden = false; });

/** What stands behind the first page. */
const waiting = createState(12, [{ name: '' }, { name: '' }, { name: '' }]);
function frame() {
    requestAnimationFrame(frame);
    if (!room) { view.still(waiting); return; }
    if (page.running) { room.frame(held()); news(); }
    if (room && (room.where === 'here' || room.seated)) show();
    if (room && (room.where === 'here' || room.seated)) view.draw(here(), ui);
}
// (Until all is there the first page shows nothing that could be clicked or typed into in vain.)
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
if (view) { $('go').disabled = false; $('go').textContent = 'Start'; globalThis.vault = page; requestAnimationFrame(frame); }
else { $('join').disabled = true; menu('The room is drawn in 3D, and this computer has nothing to draw it with (Vulkan 1.3).'); }
