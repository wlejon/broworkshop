// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { createState, aimAt, forecast, worn, onBench, handOf, shut, heldBy, whyNotUp, thanks, forces, HABITS, ROUNDS, QUIET, SWEEP, OVER, DOORS, BENCHES, OPS, HOME, TRADES, WIDE, DEEP } from "./rules.js";
import { GIFTS, ROOMS, early, needOf, kept as keeps } from "./locks.js";
import { HOUSES, MARKS, marksOf, lastOpen, askOf, turned } from "./houses.js";
import { KIND_NAMES, DRILL, kindOf, numberOf, isCircuit, sorted } from "./sets.js";
import { laidOut, parts } from "./plans.js";
import { signs, lackSigns } from "./signs.js";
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
import { tally, CHANCE } from "/lib/together/votes.js";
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
export const page = { ui, view, running: true, begin, step, /** As for somebody who has never played, for tests. */ forget() { kept.told = {}; kept.rung = 0; }, get state() { return room && room.state && here(); }, get room() { return room; } };

function sort(ids) { return [...ids].sort((a, b) => (ui.byNumber ? numberOf(a) - numberOf(b) || kindOf(a) - kindOf(b) : kindOf(a) - kindOf(b) || numberOf(a) - numberOf(b)) || a - b); }
/** The night this person plays in; and whether whoever sits in seat i does too. */
const here = () => nightOf(room.state, ui.me), housemate = (i) => room.state.at[i] === room.state.at[ui.me];
const me = () => here().players[ui.me];
const tell = (...bytes) => room.say(bytes);
/** `text`: with signs in it (signs.js). */
const tile = (kind, n, end = '') => `{${n}${'dblc'[kind]}${end}}`, said = () => $('say').dataset.signs || '';
function say(text, frames = 260, there = '') { $('say').classList.remove('high'); signs($('say'), text); quiet = text ? frames : 0; if (there) ui.refused = { text: there, x: ui.x, y: ui.y }; }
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
const OF_BENCH = ['Look here', 'I take this one', 'Let this one be struck', 'Take this back'], BENCH_SIGNS = ['{eye}', '{hand} {tick}', '{hammer} {tick}', '{back}'];
/** Somebody points at a bench, and says one of those: all see it for a while. */
function pointed(by, b, say = 0) { if (b >= 0 && b < 10) { ui.points = ui.points.filter((o) => o.by !== by); ui.points.push({ by, b, text: OF_BENCH[say] || OF_BENCH[0], sign: BENCH_SIGNS[say] || BENCH_SIGNS[0], at: performance.now() }); } }
/** "Take that back" means what whoever says it has just pointed at, or else what somebody else has laid, moved or taken up last. */
function backWhat(seat, word, at) {
    const state = room && here(); if (word !== 'back' || !state || state.phase !== QUIET || !housemate(seat)) return;
    const e = at && at.bench >= 0 ? null : state.events.findLast((o) => (o.what === 'landed' || o.what === 'up') && o.p !== seat && !state.players[o.p].computer);
    if (!e && !(at && at.bench >= 0)) return;
    pointed(seat, e ? e.b ?? e.benches[0] : at.bench, 3);
    if (e) say(`${nameOf(state, seat)} {to} ${nameOf(state, e.p)} {back} ?`, 420);
}
const nameOf = (state, i) => (i === ui.me ? 'You' : state.players[i].name);
/** A few things to say to the others, beside the pointer: a click on one says it. */
function offer(x, y, wishes) {
    const box = $('wish');
    box.replaceChildren(...wishes.map(([text, what]) => { const b = document.createElement('button'); signs(b, text, '', 17); b.addEventListener('click', () => { box.hidden = true; if (typeof what === 'function') { what(); return; } if (talk) talk.point(what); heard(ui.me, what); if (what.kind !== undefined) tell(OPS.WANT, turned(here(), what.beat), what.kind); }); return b; }));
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
const GOES_ON = 'The table is gone. The night goes on here';
async function sit() {
    if (room && room.where !== 'here') { hush(); room.close(); room = null; $('resume').hidden = true; menu('You have left the table'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Which computer?'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('doors').hidden = true; $('start').hidden = false; menu(why); } });
        // Whoever comes to an empty table begins a night there; to others one goes along.
        alone = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
function menu(text) { $('table-says').textContent = text; const there = room && room.where !== 'here'; $('join').textContent = there ? 'Leave the table' : 'Sit down'; const all = there && room.seated ? everybody(room.state) : [], first = all.length > 1 && firstOf(room.state, all);
    // (With nobody else at the table there is nobody to ask; and to agree is another thing than to ask.)
    const going = !!room && (!there || room.seated) && here().phase !== OVER; $('resume').classList.toggle('first', going);
    $('go').textContent = all.length < 2 ? (going ? 'New' : 'Start') : me().next && here().phase !== OVER ? 'Not a new night' : first && first !== me() ? `A new night, with ${first.name}` : 'Ask for a new night'; $('resume').textContent = room && here() && here().phase === OVER ? 'Back' : 'Go on'; }

/** Somebody asks for something at a beat, or shows a piece they hold: it stands beside them for a while. */
function asked(by, { beat, have, kind, fall, bank }) {
    if (bank) { ui.asks.set(by, { beat: 0, text: 'Shall we bank?', sign: '{bank} ?', at: performance.now() }); if (by !== ui.me && by >= 0) say(`${here().players[by].name}  {bank} ?   {tick} / {no}`, 480); return; }
    const state = here(), s = beat >= 1 && beat <= 9 && state.strikes.find((q) => q.beat === beat), held = have >= 0 && state.where[have] === 100 + by, n = beat >= 1 && beat <= 9 && turned(state, beat);
    if (!s && !held && !n) return;
    const want = kind >= 0 && kind < 4 ? kind : s ? (s.bare ? 2 : 1) : DRILL, lie = (o) => o.where.reduce((a, w, id) => a + (w >= 0 && w < 10 && numberOf(id) === n && kindOf(id) === want), 0), had = lie(state);
    const met = held ? (o) => o.where[have] !== 100 + by : fall ? null : (o) => lie(o) > had, shown = held ? `{hand}${tile(kindOf(have), numberOf(have))}` : fall && s ? `{hammer}${n} {tick}` : `${tile(want, n, '?')} ?`;
    ui.asks.set(by, { met, sign: shown, beat: n ? beat : 0, text: held ? `I have ${KIND_NAMES[kindOf(have)]} ${numberOf(have)}` : fall && s ? `Let the ${n} fall` : `${KIND_NAMES[kind] || (s ? (s.bare ? 'Lure' : 'Brace') : 'Drill')} ${n}, please`, at: performance.now() });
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
    const by = `{bell} \u2212${was.coins - now.coins}    `;
    for (const f of now.falls) {
        const o = was.falls.find((q) => q.beat === f.beat);
        if (!o) continue;
        if (o.held && !f.held) return by + `{hammer}${f.n}  {b}{no}`;
        if (!f.held && o.target !== f.target) return by + `{hammer}${f.n} {to} {_}{_}{_}`;
    }
    return by + '{d}';
}
/** The very first move is shown as often as it takes: which pieces of the hand would go where. Once one has laid something it is Done that beckons, until a bell has rung. */
function lesson(state) {
    const p = me(), learns = state.phase === QUIET && !kept.told?.lay && !p.plan.length && !p.done && !ui.drag && $('start').hidden;
    $('done').classList.toggle('next', state.phase === QUIET && !!kept.told?.lay && !kept.rung && !p.done);
    ui.runs = state.phase === QUIET && !!kept.told?.lay && !kept.rung && !ui.drag && $('start').hidden;
    if (!learns) { ui.lesson = null; return; }
    if (ui.lesson?.moves.length && ui.lesson.moves.every(([id]) => state.where[id] === 100 + ui.me) && ui.lesson.where === state.where.join()) return;
    if (state.t < 40 || state.t % 30) return;
    let moves = null; for (let k = 0; k < 4 && !moves; k++) { moves = choose({ ...state, where: [...state.where] }, p, 1, Math.random); if (moves && !moves.every(([id]) => state.where[id] === 100 + ui.me)) moves = null; }
    ui.lesson = { moves: moves || [], where: state.where.join() };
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
        const g = room.state, by = g.led >= 0 ? seatOf(g, g.led) : null, begun = room.where !== 'here' && by && by.i !== ui.me && by.on && !by.computer ? `${by.name} {to} {bell}    ` : '', against = other(g, g.at[ui.me]), led = begun + (against ? `You : ${list(against.names)}   {bank} {to} {cup}    ` : ''), rule = `${HOUSES[state.house].name}   ${HOUSES[state.house].sign}`;
        // Whoever comes in the middle reads how far the others are, and what there is to do now.
        if (late) {
            const with_ = list(state.players.filter((p) => p.on && !p.computer && p.i !== ui.me).map((p) => p.name)), bells = ROUNDS - state.round + 1;
            tip(`${with_ ? `${with_} + You` : 'You'}    {lock} ${state.room} / ${ROOMS}    {bell} ${bells} {to} {dawn}${state.house ? `    ${rule}` : ''}`);
        } else if (state.house) say(led + rule, 900);
        else if (led) say(led, 600);
        // Whoever was away when the last one ended has not seen how.
        if (missed) { quiet = 0; tips.unshift(`{dawn} {bank} ${state.last}    ${by && by.i !== ui.me ? by.name : ''} {to} {bell}`); }
    }
    missed = me().away;
    for (const e of state.events) {
        if (e.id <= seen) continue;
        seen = e.id; sound.hear(e, state, ui.me);
        const mine = e.p === ui.me;
        if (e.what === 'open' && mine) {
            // Which benches, and what each lacks.
            ui.wrong = new Map(parts(state, me()).flatMap((part) => [...part.benches]).flatMap(([b, ids]) => (ids.length && !isCircuit(ids) ? [[b, lackSigns(ids)]] : []))); ui.wrongAt = performance.now();
            say(`${[...ui.wrong.values()].join('    ')}    {back} Esc`, 420);
        }
        if (e.what === 'landed' && e.with.length && (mine || e.with.includes(ui.me))) say(`${[...new Set([e.p, ...e.with])].map((i) => nameOf(state, i)).join(' + ')}  {tick}`);
        if (e.what === 'up') say(`${nameOf(state, e.p)}  {up}${e.many} {to} {hand}`, 320);
        // (Banking is everybody's matter: the lock hears it.)
        if (e.what === 'banks' && !mine && e.v) say(e.on ? `${state.players[e.p].name}  {bank}+${e.v}` : `${state.players[e.p].name}  {bank}{no}`, 320);
        // (What was free as one clicked and was not any more when the table heard of it.)
        if (e.what === 'stays' && mine) say(whyNotUp(state, me(), e.b) || '{up}{no}', 360);
        if ((e.what === 'hands' || e.what === 'theirs') && mine) say(`${state.players[e.by].name}  {busy}`, 300, `${state.players[e.by].name} {busy}`);
        if (e.what === 'taken' && mine) say(`${state.players[e.by].name}  {hand} {to} {_}`);
        // (What a partner played by the computer answers when asked for a piece it cannot give.)
        if (e.what === 'cannot') say(`${state.players[e.p].name}  ${e.has ? `{hand}${tile(e.kind, e.n)} {to} {no}` : `${tile(e.kind, e.n, '?')} {no}${e.other.length ? `    {hand}${e.other.map((k) => tile(k, e.n)).join('')}` : ''}`}`, 420);
        if (e.what === 'quiet') {
            ui.hint = null; brings = null; if (state.round > 1) say('');
            if (state.room === ROOMS && state.round < ROUNDS && me().haul) tip(`{openvault} {to} {bank} ${me().haul} ${times(me().times)}`, 'last');
            if (state.room === 1 && state.round > 1) tip(`{p${ui.me}} {to} {coin} {to} {lock}`, 'pick');
            if (state.round === ROUNDS - 1) tip('{bell}{bell} {to} {dawn}', 'dawn');
            if (state.round === ROUNDS) tip(`{bell} {to} {dawn}    ${state.room < ROOMS ? '' : `{openvault} {to} {coin} ${times(me().times)}    `}{shut} {to} {bank} 100 %   {p${ui.me}}{coin} ${Math.floor(100 * keeps(state))} %`);
            const bare = state.strikes.filter((s) => s.bare).length;
            if (bare) { if (!kept.told?.bare) tips.length = 0; tip('{hammer}{b}  {hammer}{b}  {to}  {boom} {b}{no}  {l}{tick}', 'bare'); }
            if (state.round > 1) {
                // (The same row at two bells: the second time half. One piece more, and it is a new one.)
                if (state.where.some((w, id) => w >= 0 && w < 10 && kindOf(id) === DRILL && worn(state, onBench(state, w)))) tip('{3d}{4d}{5d} {bell}    {3d}{4d}{5d} {bell} {to} {half}     {3d}{4d}{5d}{6d?} {bell} {to} {coin}', 'half');
                if (me().haul) tip(`{coin} ${me().haul} ${times(me().times)} {to} ${times(Math.min(8, me().times + 1))}  /  {bank} ${Math.floor(me().haul * me().times / 2)}`, 'bank');
                { const { lock } = state, lacks = lock.need - lock.got - forecast(state).coins, on = state.players.filter((o) => o.on && !o.banking), all = on.reduce((a, o) => a + forces(state, o), 0); if (lacks > 0 && all >= lacks && me().haul) tip(`${on.map((o) => `{p${o.i}}`).join('')} {bank} {to} {hammer}{lock} +${all}  {tick}`, 'force' + state.room); }
                { const all = BENCHES.map((_, b) => b).filter((b) => !shut(state, b)), old = all.filter((b) => { const ids = onBench(state, b); return ids.length && worn(state, ids); }); if (old.length > 5 && all.filter((b) => !onBench(state, b).length).length < 3) tip('{half} {rclick} {to} {hand}', 'up'); }
            }
        }
        if (e.what === 'swept' && e.thrown > e.got) { tip(`{coin} ${e.got} / ${e.thrown}${e.crushed ? `    {hammer} \u2212${e.crushed}` : ''}`); }
        // (A mark of the house, said when it is earned: it counts for all people in the night, however that ends.)
        if (e.what === 'landed' && mine && !kept.told?.lay) { kept.told = { ...kept.told, lay: 1 }; keep(); }
        if (e.what === 'landed' && e.moved >= 5 && !state.players[e.p].computer && stroke !== state.nights) { stroke = state.nights; if (!((me().book?.marks?.[state.house] || 0) >> 2 & 1)) say(`{star} ${MARKS[2].name}   ${nameOf(state, e.p)} {swap}${e.moved}`, 480); }
        else if (e.what === 'landed' && mine && brings) { const now = forecast(state); if (now.coins < brings.coins) say(less(brings, now)); }
        if (e.what === 'hit' && mine) say(`{boom}${e.drops ? `  {coin} \u2212${e.drops}` : ''}${e.times > 2 && e.haul ? `    ${times(e.times)} {to} ${times(e.now)}` : ''}`, 200);
        if (e.what === 'gift') { const gift = GIFTS.find((o) => o.id === e.gift); tips.length = 0; tip(`${e.tie ? '{dice}  ' : ''}${gift.name}   ${gift.sign}`); if (state.room === ROOMS) tip(`{goldvault} 0 / ${state.lock.need}`); }
        if (e.what === 'unlocked' && !e.last && said().startsWith('{pointer}')) say('');
        if (e.what === 'unlocked' && e.last) say('{openvault}  {coins} !', 480);
        if (e.what === 'pours') say('{hammer}{no}  {coins} !', 480);
        if (e.what === 'bell') { about = ''; $('wish').hidden = true; tips.length = 0; if (!kept.rung) { kept.rung = 1; keep(); } ui.hint = null; ui.drag = null; ui.picked.clear(); if (state.round < 3) say(`{pointer} / {keys} {to} {coin}    {boom}{no}`, 420); else say(''); }
    }
    if (state.phase === QUIET) brings = forecast(state);
    lesson(state);
    // Who wants another night, and whom that waits for.
    const g = room.state, people = everybody(g), first = firstOf(g, people), what = (next) => `a new night in ${HOUSES[next.house].name}${next.mode ? `, ${MODES[next.mode].name}` : ''}`;
    wants?.look(g, people, me(), state.phase === OVER, what, (p) => nightOf(g, p.i).phase === OVER);
    const wish = state.phase !== OVER ? '' : wishes(first, me(), list(people.filter((p) => !p.next && !p.away).map((p) => p.name)), first && what(first.next));
    if (wish !== wished) { wished = wish; $('waits').textContent = wish; }
    // (Nobody waits for the other vault while the night is on.)
    if (room.where !== 'here') { comings.look(g.at.map((_, i) => seatOf(g, i)), ui.me, state.phase !== SWEEP, (p) => (state.phase === OVER ? !!p.next : !housemate(p.i) || ready(g, p.i))); talk.among(comings.others); }
    rivals(other(g, g.at[ui.me]));
    if (quiet && !--quiet) say('');
    if (!quiet && tips.length && state.phase === QUIET) { const text = tips.shift(); say(text, 330); }
    const p = me(), open = state.phase === QUIET, now = [open, p.done, p.banking, p.haul, p.times, state.phase, state.players.map((o) => o.door), state.phase === OVER && $('against').dataset.signs].join();
    if (now === shown) return;
    shown = now;
    $('done').disabled = !open; $('bank').disabled = !open || !p.haul;
    signs($('done'), p.done ? '{back} {tick}' : 'Done', '', 22);
    $('done').classList.toggle('on', p.done); $('bank').classList.toggle('on', p.banking);
    signs($('bank'), `{bank}${p.haul ? Math.floor(p.haul * p.times / 2) + (p.times > 2 ? ` {lock}+${forces(state, p)}` : '') : ''}`, '', 13);
    $('doors').hidden = state.phase !== DOORS;
    if (state.phase === DOORS) doors(state);
    if (state.phase === OVER) finish();
}
/** The other vault, as far as this person has come themselves; and at the end, who has won. */
function rivals(they) {
    $('rivals').hidden = !they; $('against').hidden = !they;
    if (!they) return;
    const { names, round, over, then, mine } = they, who = list(names), put = (id, text, says) => signs($(id), text, says);
    put('rival-names', who); put('rival-at', over ? `{bank} ${they.sum}` : `{bell} ${round}`); if (here().phase === OVER) put('than', '');
    $('rivals').style.top = `${Math.max(250, ui.low || 0)}px`;
    $('rival-sums').hidden = !then;
    if (then) for (const [id, v] of [['rival-bell', `{bell} ${mine.round}`], ['their-locks', then.opened], ['my-locks', mine.opened], ['their-gold', then.gold], ['my-gold', mine.gold], ['their-thrown', then.thrown], ['my-thrown', mine.thrown], ['their-hits', then.hit], ['my-hits', mine.hit]]) put(id, String(v));
    const duels = me().book?.duels, { sum } = here();
    put('against', !they.ended ? `You ${sum} : ${they.sum} ${who}   {wait} {bell}${round}` : `${sum > they.sum ? '{cup} ' : ''}You ${sum} ${sum === they.sum ? '=' : ':'} ${they.sum} ${who}${sum < they.sum ? ' {cup}' : ''}${duels ? `     {cup} ${duels.won} / ${duels.nights}` : ''}`);
}
const asks = (state, bold) => { const many = state.players.filter((p) => p.on).length; return needOf(state.room + 1, many, bold, askOf(state.house, many)); };
function doors(state) {
    const over = state.lock.got - state.lock.need;
    const vault = state.room + 1 === ROOMS;
    signs($('unlocked'), `{open} +${state.lock.pays}    {to}    ${vault ? '{goldvault} 0' : `{lock} ${Math.max(0, over)}`} / ${asks(state)}`, vault ? 'The vault begins empty' : 'What is over goes into the next lock');
    const all = state.players.filter((p) => p.on && !p.computer), there = all.filter((p) => !p.away), slow = there.filter((p) => p.door < 0 && p.i !== ui.me).map((p) => p.name), vote = tally(there.map((p) => p.door));
    signs($('vote'), all.length > 1 && me().door >= 0 && slow.length ? `{wait} ${list(slow)}` : ''); $('toss').hidden = !vote?.tied;
    // (The cards stay the same ones while people point: a new one would lose the click that is on its way.)
    const cards = $('door-list'), key = JSON.stringify([state.nights, state.room, state.doors]);
    if (cards.dataset.key !== key) {
        cards.dataset.key = key;
        cards.replaceChildren(...state.doors.map((_, k) => { const b = document.createElement('button'); b.className = 'door'; b.innerHTML = '<span></span><strong></strong><em></em><small></small>'; b.addEventListener('click', () => tell(OPS.DOOR, k)); return b; }));
    }
    state.doors.forEach((d, k) => {
        const b = cards.children[k], gift = GIFTS.find((o) => o.id === d.gift), who = state.players.filter((p) => p.on && !p.computer && p.door === k).map((p) => (p.i === ui.me ? 'You' : p.name));
        signs(b.children[0], gift.sign, '', 44); signs(b.children[1], gift.name); signs(b.children[2], d.bold ? `{lock} ${asks(state)} {to} ${asks(state, true)}\n{open} {coin}\u00d73` : '', '', 19); signs(b.children[3], who.join(', '));
        b.dataset.says = gift.says + (d.bold ? '. The next lock asks more, and pays three times as much' : '');
        b.classList.toggle('on', me().door === k);
    });
}
$('toss').addEventListener('click', () => tell(OPS.DOOR, CHANCE));

// --- the hands ----------------------------------------------------------------------------

function stage(ids, b) { ui.hint = null; if (b < 10 && shut(here(), b)) return say('{shut}', 300, '{shut}'); for (const id of ids) tell(OPS.STAGE, id, b); }
function takeBack(ids) {
    const p = me(), own = ids.filter((id) => p.fresh.includes(id) || p.plan.some((m) => m[0] === id));
    stage(own, HOME);
    if (own.length < ids.length) say('{hand}{no}   {_} {swap} {_}', 300, '{hand}{no}');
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
    say(`${tile(kindOf(id), numberOf(id))} {to} {no}   {swap} ?`);
}

/** What the computer would do in one's place: the pieces that would move, and where to. */
function hint() {
    const state = here();
    if (me().plan.length) { say('{_}{_}    {back} Esc'); return; }
    let moves = null;
    // (Never one after which the bell would bring less: that is what one reads beside it.)
    const { coins } = forecast(state), after = (list) => { const where = [...state.where]; for (const [id, b] of list) where[id] = b; return forecast(state, where).coins; };
    for (let k = 0; k < 6 && !moves; k++) { moves = choose({ ...state, where: [...state.where] }, me(), 1, Math.random); if (moves && after(moves) < coins) moves = null; }
    if (!moves) { say('Nothing to add    {swap} ?', 420); return; }
    ui.hint = { moves: new Map(moves), ids: new Set(moves.map((m) => m[0])), benches: new Set(moves.map((m) => m[1])) };
}

canvas.addEventListener('pointermove', (e) => {
    ui.x = e.clientX; ui.y = e.clientY; ui.keys = false;
    if (!room || here().phase !== QUIET) return;
    ui.at = -1;
    if (ui.down && !ui.drag && ui.down.id !== undefined && Math.hypot(e.clientX - ui.down.x, e.clientY - ui.down.y) > 5) {
        const { id, ids } = ui.down;
        // With Shift a piece of a bench brings those after it.
        ui.drag = { id, ids: ui.picked.has(id) ? sorted([...ui.picked]) : e.shiftKey && ids ? ids.slice(ids.indexOf(id)) : [id] };
    }
    const to = view.under(here(), me(), e.clientX, e.clientY);
    // (What one takes from a bench, or holds over one, or has laid out there and not finished.)
    if (ui.drag) busy(to.place === 'bench' ? to.b : here().where[ui.drag.id]); else if (to.place === 'bench' && me().plan.some((m) => m[1] === to.b || m[2] === to.b)) busy(to.b);
    if (to.place === 'bench') ui.at = to.b;
    if (!ui.drag) explain(aboutBeat(view.rowAt(e.clientX, e.clientY)) || (to.place === 'bench' ? aboutWorn(to.b) : view.tellAt(e.clientX, e.clientY)), to.place === 'bench' && e.clientY > innerHeight / 2);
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
            if (!some.length && !traded.length) say('{hand} {to} {swap}');
            if (some.length + p.trade.length > TRADES) say(`{swap} ${TRADES} / ${TRADES}`);
            for (const id of some) tell(OPS.TRADE, id);
            return;
        }
        for (const id of traded) tell(OPS.TRADE, id);
        const rest = drag.ids.filter((id) => !traded.includes(id) && !(state.where[id] === 100 + ui.me && !p.plan.some((m) => m[0] === id)));
        // (Dropped on the floor it goes back to where it lay.)
        if (to.place !== 'hand' && !traded.length && !drag.ids.some((id) => p.plan.some((m) => m[0] === id))) say('', 0, '{no}');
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
        offer(e.clientX, e.clientY, [...KIND_NAMES.map((name, kind) => [`${tile(kind, n)} ${name} ?`, { beat, kind }]), ...(s ? [[`{hammer}${n} Let it fall`, { beat, fall: 1 }]] : [])]);
    } else if (to.id !== undefined && here().where[to.id] === 100 + ui.me) { if (others) { talk.point({ have: to.id }); asked(ui.me, { have: to.id }); } } else if (to.b !== undefined) {
        // (A row that pays half may be taken up; why not, if not, is said when one tries.)
        const ids = onBench(here(), to.b), up = ids.length && worn(here(), ids) ? [['{up} Take it up', () => { const why = whyNotUp(here(), me(), to.b); if (why) say(why, 360); else tell(OPS.UP, to.b); }]] : [], all = [...up, ...(others ? OF_BENCH.map((text, say) => [`${BENCH_SIGNS[say]}  ${text}`, { bench: to.b, say }]) : [])];
        if (all.length) offer(e.clientX, e.clientY, all); else if (ids.length) say('{up} only {half}', 300);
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
function explain(text, high = false) { if (text === about) return; if (text) { say(text, 1e9); $('say').classList.toggle('high', high); } else if (said() === about) say(''); about = text; }
const times = (v) => `\u00d7${v / 2}`;
$('bank').addEventListener('pointerenter', () => {
    const p = me();
    ui.onBank = true;
    explain(p.haul ? `{bank} ${Math.floor(p.haul * p.times / 2)} safe${p.times > 2 ? `, {hammer}{lock} +${forces(here(), p)}` : ''}, then \u00d71     or  {coin} ${times(p.times)} {to} ${times(Math.min(8, p.times + 1))},  {boom} {to} ${times(2 + Math.floor((p.times - 2) / 2))}${talk && talk.voice.with ? '     {rclick} all {bank} ?' : ''}` : '{coin} 0');
});
$('done').addEventListener('pointerenter', () => explain('all {tick} {to} {bell}     key D'));
$('hint').addEventListener('pointerenter', () => explain('{robot} shows a move     key H'));
for (const id of ['bank', 'done', 'hint']) $(id).addEventListener('pointerleave', () => { ui.onBank = false; explain(''); });
/** Of a circuit that pays half: why, and what would change it. */
function aboutWorn(b) {
    const state = here(), ids = onBench(state, b);
    return !ids.some((id) => kindOf(id) === DRILL) || !worn(state, ids) ? '' : `{half} lay like this at the last {bell}     ${ids.length === 9 ? '' : '+{_} {to} {coin}     '}{rclick} {to} {hand}`;
}
/** Of a row of the beats: what the warden is after on it, and what can be done about it. */
function aboutBeat(row) {
    const state = here(), s = row && state.strikes.find((q) => q.beat === row);
    if (!s) return '';
    const { sign, says } = HABITS[s.habit], lure = `${tile(2, s.n)} draws it there`;
    if (s.bare) return `{boom}${s.n} {to} ${sign} ${says}     {b}{no}     ${lure}`;
    return `{hammer}${s.n} {to} ${sign} ${says}     ${tile(1, s.n).repeat(s.need)} holds it, +${thanks(state, s)}{coin}     ${lure}`;
}
addEventListener('resize', () => view?.size());

// --- before and after ------------------------------------------------------------------------

function finish() {
    const state = here(), on = state.players.filter((p) => p.on), before = me().before;
    kept.book = me().book; keep();
    const won = marksOf(state), had = me().had || 0, next = state.house + 1;
    $('marks').replaceChildren(...MARKS.map((m, k) => {
        const li = document.createElement('li'), got = won >> k & 1;
        li.className = got ? 'won' : ''; signs(li, `${got || had >> k & 1 ? '{star}' : '{nostar}'} ${m.sign}${got && !(had >> k & 1) ? ' !' : ''}`, `${m.name}: ${m.says}`, 24);
        return li;
    }));
    // The way on: to the house that is open now.
    $('on').hidden = next >= HOUSES.length || lastOpen(kept.book) < next; signs($('on'), `{to} ${HOUSES[next]?.name}`);
    $('again').textContent = 'Again';
    town();
    const spare = ROUNDS - state.round, share = Math.floor(100 * keeps(state));
    $('house').textContent = HOUSES[state.house].name;
    // The four locks as they stand; then the bells left over and what each brought, or how full the next one was.
    signs($('locks'), Array.from({ length: ROOMS }, (_, k) => (k < state.opened ? (k === ROOMS - 1 ? '{openvault}' : '{open}') : k === ROOMS - 1 ? '{vault}' : '{shut}')).join(' ') + (state.opened < ROOMS ? `   ${state.opened} / ${ROOMS}` : ' {tick}') + (state.opened < ROOMS ? `   {dawn}${state.lock.open ? '' : ` ${share} %`}` : spare ? `   ${'{bell}'.repeat(spare)} +${spare * early(state)}` : ''), state.opened < ROOMS ? `${state.opened} of ${ROOMS} locks open${state.lock.open ? '' : `; the next was ${share} % full, so you kept that much of what you carried`}` : spare ? `${spare === 1 ? 'one bell' : `${spare} bells`} to spare, ${early(state)} for each` : '', 34);
    $('sum').textContent = state.sum;
    signs($('than'), !before ? '' : state.sum > before ? `{cup} ! ${before} {to} ${state.sum}` : `{cup} ${before}`, `Your best here, ${on.length > 1 ? `with ${on.length} playing` : 'alone'}`, 22);
    story(state);
    const rows = [['{bank}', 'Banked', (p) => p.bank], ...(on.some((p) => p.did.left) ? [['{dawn}{coin}', 'Left behind at dawn', (p) => p.did.left || 0]] : []), ['{hand}{to}', 'Pieces laid', (p) => p.did.laid], ['{swap}', 'Pieces remade', (p) => p.did.moved], ['{swap} {star}', 'Most remade at one go', (p) => p.did.best], ['{hammer}', 'Times hit', (p) => p.did.hit]];
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + rows.map(([, , f]) => `<tr><th class="row"></th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`).join('');
    document.querySelectorAll('.row').forEach((th, k) => signs(th, rows[k][0], rows[k][1], 20));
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
        div.children[2].textContent = o.round; signs(div.children[3], [opened && (o.opened === ROOMS ? '{openvault}' : '{open}'), hit && '{boom}'].filter(Boolean).join(''), '', 18);
        return div;
    }));
}
/** The houses of the town, with the marks this person's book has in each. */
function town() {
    const last = lastOpen(kept.book), has = (k, m) => (kept.book?.marks?.[k] || 0) >> m & 1, says = (k) => {
        signs($('house-says'), k > last ? `{openvault} ${HOUSES[k - 1].name} {to} {open}` : HOUSES[k].sign, k > last ? '' : HOUSES[k].says, 26);
        $('to-win').replaceChildren(...(k > last ? [] : MARKS.map((m, i) => { const li = document.createElement('li'); li.className = has(k, i) ? 'won' : ''; signs(li, `${has(k, i) ? '{star}' : '{nostar}'} ${m.sign}${i === 2 ? '5' : ''}`, `${m.name}: ${m.says}`, 20); return li; })));
    };
    kept.house = Math.min(kept.house, last);
    $('town').replaceChildren(...HOUSES.map((h, k) => {
        const b = document.createElement('button'), dots = document.createElement('span');
        b.className = 'house'; b.textContent = h.name; b.setAttribute('aria-disabled', k > last); dots.className = 'dots';
        signs(dots, k > last ? '{shut}' : [0, 1, 2].map((m) => (has(k, m) ? '{star}' : '{nostar}')).join(''), '', 15);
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
const shows = [], MODE_SIGNS = ['{p0}{p1}{p2}', '{p0} : {p1}', '{p0}{p0} : {p1}{p1}', '{p0}{p0} : {robot}{robot}'], WITS = ['easygoing', 'steady', 'sharp'];
document.querySelectorAll('[data-set^="mode="]').forEach((b, k) => signs(b, MODE_SIGNS[k], `${MODES[k].name}. ${MODES[k].says}`, 20));
document.querySelectorAll('[data-set^="wit="]').forEach((b, k) => signs(b, `{wit${k + 1}}`, `Computer players are ${WITS[k]}`, 20));
for (const el of document.querySelectorAll('[data-line]')) signs(el, el.dataset.line, el.dataset.tells || '', Number(el.dataset.px) || 0);
/** The words behind a sign of the page, beside the pointer that rests on it. */
addEventListener('pointerover', (e) => {
    const on = e.target.closest?.('[data-says]'), box = $('tip'); box.hidden = !on || !on.dataset.says; if (box.hidden) return;
    box.textContent = on.dataset.says; const r = on.getBoundingClientRect(), { width, height } = box.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, r.left + r.width / 2 - width / 2))}px`; box.style.top = `${r.top > height + 14 && !on.matches('input') ? r.top - height - 8 : r.bottom + 8}px`;
});
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); if (name === 'mode') $('mates').hidden = kept.mode > 0; };
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where; menu('');
$('join').addEventListener('click', sit);
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
// Out to the first page and in again: the night waits, as long as nobody presses Start.
const seated = () => menu(room && room.where !== 'here' ? (here().phase === OVER ? '' : 'The others wait for you') : '');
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
else { $('join').disabled = true; menu('This computer cannot draw the room (Vulkan 1.3).'); }
