// main.js — the page: one person's hands on the festival (game.js, in a room of
// lib/together), seen through view.js.
import { STALLS, GUESTS, TASTES, CHARMS, ABBOT, BRIDE, JUDGE, COLS, POWER, TABLE, worth } from "./stalls.js";
import { DAY, NIGHT, CHARM, OVER, NIGHTS, OPS, BENCH, ON_STREET, FRESH, PLACE, LANTERNS, PARTY_PAYS, PARTY_POINTS, takesIn, STROKES, SHARED, strokes, most, returns, lies, owned, placed, copies, price, whyNot, streetOf, mates, people, income, crowded, marks, score, createState, tick, queueOf } from "./rules.js";
import { hunger, behind, reckon, CALLED, rehearse, walk } from "./street.js";
import { game, MODES, LEVELS, TOGETHER, WITHOUT, ANSWER, ready } from "./game.js";
import { createView } from "./view.js";
import { createSound, SOUNDS } from "./sound.js";
import { slider } from "/lib/together/sound.js";
import { PORT } from "./port.js";
import { Room, join } from "/lib/together/room.js";
import { Talk, WORDS } from "/lib/together/talk.js";
import { Comings, list } from "/lib/together/comings.js";
import { watchMoves } from "/lib/together/still.js";
import { wishes, firstOf, Asking } from "/lib/together/again.js";

const $ = (id) => document.getElementById(id), canvas = $('street'), view = createView(canvas);
const kept = { partners: 1, wit: 60, mode: TOGETHER, level: 0, loud: 0.7, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('ghost-supper') || '{}') };
const keep = () => localStorage.setItem('ghost-supper', JSON.stringify(kept));
/** `from`: which of one's stalls is chosen, or -1; `over`: which of one's places the pointer is on; `look`: the stall looked at, { by, at }. */
const ui = { me: 0, from: -1, over: -1, offer: -1, look: null, drags: false, x: 0, y: 0, points: [], word: (i) => (talk && WORDS[talk.word(i)]) || '' };
const sound = createSound(kept.loud); for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => sound.begin(), true);
$('table-says').after(slider(kept.loud, (v) => { kept.loud = v; sound.loud(v); keep(); }, () => sound.play('note4', SOUNDS.note4, { g: 0.4, tuned: true })));
let talk = null, comings = null, asks = null, room = null, run = -1, seen = 0, shown = '', quiet = 0, arrived = false, wished = '', down = null, tipped = '';
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state.s; }, get room() { return room; } };

/** So many frames into a new day clicks do nothing: they were meant for the ghosts of the night. */
const HELD = 50;
const st = () => room.state.s, me = () => st().players[ui.me], tell = (...bytes) => room.say(bytes), live = () => !!room && (room.where === 'here' || room.seated), mayAct = () => live() && st().phase === DAY && (st().t > HELD || st().night < 2) && me().on && !me().late;
/** One line for what has just happened. `firm`: what others did to one's own things is not wiped away by the next; it stands beside it. */
let firm = '';
function say(text, frames = 480, holds = false) {
    if (!quiet) firm = '';
    if (holds) { firm = firm && firm !== text ? `${firm.split('\n').at(-1)}\n${text}` : text; text = firm; } else if (firm && quiet && !text) return; else if (text) firm = '';
    $('say').textContent = text; quiet = frames;
}
const plural = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;

// --- the table -----------------------------------------------------------------------------------

const wanted = () => [kept.partners, kept.wit, kept.mode + 4 * kept.level];
export function begin({ partners = kept.partners, wit = kept.wit, mode = kept.mode, level = kept.level, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(OPS.RUN, partners, wit, mode + 4 * level);
    enter();
}
/** Somebody points at a stall or a plot: { of: whose, at }. */
function pointed(by, o) {
    if (!o || !Number.isInteger(o.of) || !Number.isInteger(o.at) || !st().players[o.of]?.on || o.at < 0 || o.at >= ON_STREET + 2 * COLS || st().players[o.of].street !== st().players[by].street) return;
    ui.points = ui.points.filter((q) => q.by !== by); ui.points.push({ by, of: o.of, at: o.at, when: performance.now() });
}
/** "Take that back" means what whoever says it has just pointed at, or else the last thing somebody else did: it is ringed for all, and named. */
let lately = [];
function backWhat(seat, word, at) {
    if (word !== 'back' || !live() || st().phase !== DAY) return;
    if (at) { if (st().players[seat]?.street !== me().street) return; pointed(seat, at); say(`${seat === ui.me ? 'You ask' : `${st().players[seat].name} asks`} to take back what was done where ${seat === ui.me ? 'you point' : 'they point'}`, 900, true); return; }
    const e = lately.findLast((o) => o.p !== seat && !st().players[o.p]?.computer && st().players[o.p]?.street === st().players[seat]?.street); if (!e) return;
    const who = seat === ui.me ? 'You ask' : `${st().players[seat].name} asks`, whom = e.p === ui.me ? 'you' : st().players[e.p].name;
    if (e.at >= ON_STREET) pointed(seat, { of: e.p, at: e.at });
    if (e.what === 'gave' && e.to === ui.me) { const at = me().bench.findIndex((o) => o && o.kind === e.kind && o.level === e.level); if (at >= 0) pointed(seat, { of: ui.me, at }); }
    say(`${who} ${whom} to take back ${e.what === 'gong' ? 'a stroke of the gong' : e.what === 'gave' ? `the present, ${STALLS[e.kind].name}` : e.what === 'sold' ? `the sale of ${STALLS[e.kind].name}` : 'the last move'}`, 900, true);
}
function hush() { if (talk) talk.close(); talk = comings = asks = null; $('talk').replaceChildren(); ui.points = []; }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { onpoint: pointed, note: say, onsaid: backWhat, how: 'Right click a stall or a plot to point at it: all on your street see it' }); comings = new Comings({ goesOn: true, plays: true, without: (seat) => tell(WITHOUT, seat) }); asks = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(asks.box, comings.box, talk.bar); }
    ui.me = room.seat; choose(-1); run = -1; say('');
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
const GOES_ON = 'The table is gone. The festival goes on here, with the computer for the others';
async function sit() {
    if (room && room.where !== 'here') { hush(); room.close(); room = null; $('resume').hidden = $('charms').hidden = $('acts').hidden = $('chosen').hidden = true; $('night').textContent = $('need').textContent = ''; say(''); shown = ''; menu('You have left the table. The computer goes on for you.'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where? Give the name or address of the computer that holds the table.'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('charms').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
const WHERE = `Friends at another computer? Give its name or address, such as 10.1.0.8. A port, if you were told one, goes behind it: 10.1.0.8:${PORT}`;
function menu(text) {
    $('table-says').textContent = text || WHERE; $('join').textContent = room && room.where !== 'here' ? 'Leave the table' : 'Sit down';
    // (With nobody else at the table there is nobody to ask; and to agree to what somebody else has asked for is another thing than to ask.)
    const there = room && room.where !== 'here' && room.seated, all = there ? people(st()) : [], first = there && firstOf(room.state, all);
    $('go').textContent = !there || all.length < 2 ? 'Start' : me().next && st().phase !== OVER ? 'Take back the wish for a new festival' : first && first !== me() ? `A new festival, as ${first.name} asks` : 'Ask for a new festival';
}
const stirs = watchMoves(), held = () => (stirs() ? 1 : 0);
function step() { room.once(held()); news(); }

// --- what happens, in words ----------------------------------------------------------------------

/** One thing worth knowing for each of the first days, while it is not known yet. */
function lesson(s, p, o) {
    const mate = mates(s, o.k).find((q) => q !== p), table = o.stalls.some((a) => worth(o.stalls, a).table);
    const all = { 2: mate ? `You can give ${mate.name} a stall, one a day: take it in hand, and press \u201CGive\u201D or click ${mate.name}` : 'Two stalls of one taste side by side, or across the street, make each other better', 3: table ? '' : 'Four stalls of four different tastes on four plots in a square make a full table: its dishes please everybody', 4: 'Three alike make a better one. Take a stall in hand to order another like it for tomorrow', 6: 'Ten coins saved bring one more every morning, up to fifty' };
    return all[s.night] ? `\n${all[s.night]}` : '';
}
const party = (o) => (!o.gongs ? '' : o.won === o.gongs ? ` All whom the gong called went home full: ${plural(o.pays, 'coin')} for each of you.` : o.won ? ` Of ${o.gongs} strokes of the gong ${o.won} paid: ${plural(o.pays, 'coin')} for each of you.` : ' Not all whom the gong called went home full.');
/** What decided the night, in one line. */
const morning = (s, k) => { const n = s.streets[k].last.full; return (n === 1 && !s.streets[k].last.hungry ? 'The one guest went home full.' : how(s, k)) + party(s.streets[k]); };
function how(s, k) {
    const o = s.streets[k], { full, hungry, out, left } = o.last;
    if (!hungry) return `All ${full} went home full${o.streak > 1 ? `, for ${o.streak} nights running` : ''}.${crowded(s.night - 1) && out < 0 ? ' For that a lantern is lit again.' : ''}`;
    const crave = TASTES.map((t, i) => [t, left.filter((g) => g.craves === i).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]), kinds = [...new Set(left.map((g) => g.kind))].map((i) => (GUESTS[i].great ? GUESTS[i].name : `${left.filter((g) => g.kind === i).length} ${GUESTS[i].name}`));
    const part = Math.round(left.reduce((a, g) => a + g.part, 0) / left.length);
    if (hungry === 1) return `${GUESTS[left[0].kind].great ? '' : 'One '}${GUESTS[left[0].kind].name} went on hungry, ${part} % full, and craved ${TASTES[left[0].craves]}. ${plural(out, 'lantern')} went out.`;
    return `${hungry} went on hungry (${kinds.join(', ')}), on average ${part} % full. They craved ${list(crave.map(([t, n]) => `${t}${crave.length > 1 ? ` ${n}` : ''}`))}. ${plural(out, 'lantern')} went out.`;
}
function news() {
    if (!live()) return;
    const g = room.state, s = g.s, p = me(), o = streetOf(s, p);
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) tell(OPS.RUN, ...wanted()); else say(p.late ? 'You have sat down. Your stretch of the street is ready tomorrow' : 'You have sat down, and take over a stretch as it is. Move and sell as you like', 900); }
    if (s.runs !== run) { seen = run < 0 && room.where !== 'here' ? s.events.at(-1)?.id || 0 : 0; run = s.runs; shown = ''; choose(-1); ui.points = []; view.fresh(); $('over').hidden = $('charms').hidden = true; $('acts').hidden = !$('start').hidden; if (s.runs && s.night === 1 && !placed(s, p).length) { const o_ = people(s).filter((q) => q !== p).map((q) => q.name); say(`${seen && o_.length ? `A new festival, as you and ${list(o_)} all wished: ${MODES[g.s.mode].name.toLowerCase()}, with ${LEVELS[s.level]} guests. ` : ''}Click a stall in the market to buy it, then the plot by the road where it is to stand`, 1500); } }
    const all = people(s), first = firstOf(g, all), what = (next) => `a new festival, ${MODES[next[2]].name.toLowerCase()}, with ${LEVELS[next[3] || 0]} guests`;
    asks?.look(g, all, p, s.phase === OVER, what);
    const wish = s.phase !== OVER ? '' : wishes(first, p, list(all.filter((q) => !q.next && !q.away).map((q) => q.name)), first && what(first.next));
    if (wish !== wished) { wished = wish; $('waits').textContent = wish; }
    for (const e of s.events) {
        if (e.id <= seen) continue;
        seen = e.id; view.hear(e, s); sound.hear(e, s, ui.me);
        const mine = e.p === ui.me, who = s.players[e.p]?.name;
        // (Whoever was ready, and is asked once more, sees it on the button that has to be pressed again.)
        if ((e.what === 'gong' && e.woke?.includes(ui.me)) || (e.what === 'gave' && e.woke && e.to === ui.me)) again_ = `${s.runs} ${s.night}`;
        if (['moved', 'gave', 'gong', 'sold'].includes(e.what)) { lately.push(e); if (lately.length > 12) lately.shift(); } else if (e.what === 'day') lately = [];
        if (e.what === 'joined') { if (mine) { say(`Three alike: ${STALLS[e.kind].name}, level ${e.level}. It serves ${POWER[e.level]} times as much as one of the first`, 420, !!firm && quiet > 0); choose(-1); } else if (e.level > 2) say(`${who} has ${STALLS[e.kind].name} of level 3`); }
        // (What one has just bought is in hand, as long as there is a place for it.)
        if (e.what === 'bought' && mine && mayAct() && placed(s, p).length < p.places) { choose(p.bench.findLastIndex((q) => q && q.kind === e.kind && q.level === 1)); if (s.night === 1 && ui.from >= 0 && !placed(s, p).length) say('It is in your hand. Click one of your plots by the road, and it stands there', 900); }
        if (e.what === 'full-street' && mine) say(`You have ${placed(s, p).length} stalls out, and as many places. Buy one more place, or drop it onto a stall to change them over`);
        if (e.what === 'gong') { const again = e.woke?.includes(ui.me) ? '. So you are asked once more: open when you are ready' : ''; say((e.on ? `${mine ? 'You strike' : `${who} strikes`} the gong${e.n > 1 ? `, stroke ${e.n}` : ''}: three guests more${e.n > 1 ? `, ${f1(STROKES[e.n - 1])} times as hungry` : ''}, and nobody knows what they crave${again}` : `${mine ? 'You take' : `${who} takes`} back a stroke of the gong${again}`) + (mine && e.woke?.length ? `. ${list(e.woke.map((i) => s.players[i].name))} had been ready, and ${e.woke.length > 1 ? 'are' : 'is'} asked once more` : ''), 1200, !mine); }
        // (The first stalls: how many more, and what for.)
        if (e.what === 'moved' && mine && s.night < 3 && s.phase === DAY && ui.from < 0) { const more = p.places - placed(s, p).length, n = [0, 1, 2, 3].map((t) => s.tonight.filter((g) => g.craves === t).length); if (more > 0) say(`You may set up ${more} more. Most guests tonight crave ${TASTES[n.indexOf(Math.max(...n))]}, and a dish of what they crave fills twice`, 900); else if ($('say').textContent.startsWith('You may set up')) say(''); }
        if (e.what === 'gave') say(e.back ? (mine ? `You give ${STALLS[e.kind].name} back to ${s.players[e.to].name}` : `${who} gives ${STALLS[e.kind].name} back`) : mine ? `You have given ${s.players[e.to].name} ${STALLS[e.kind].name}${e.woke ? `. ${s.players[e.to].name} had been ready, and is asked once more` : ''}` : e.to === ui.me ? `${who} gives you ${STALLS[e.kind].name}: it is on your bench${e.woke ? '. So you are asked once more: open when you are ready' : ''}` : `${who} gives ${s.players[e.to].name} ${STALLS[e.kind].name}`, 1200, !mine);
        if (e.what === 'day') { choose(-1); ui.points = []; if (e.night > 1) say(morning(s, o.k) + (p.got?.shared ? ` ${plural(p.got.shared, 'coin')} for you from guests you filled together.` : '') + lesson(s, p, o), 2400); else if (!quiet) say(''); }
        if (e.what === 'night') { choose(-1); ui.points = []; say(p.buns ? `Click a ghost to throw it a bun: for ${CALLED / 60} seconds all stalls near it serve it first, and the bun itself fills a little too. You have ${p.buns}` : '', 500); }
        if (e.what === 'charms') { choose(-1); say(''); }
        if (e.what === 'turns' && e.street === o.k) say(`${GUESTS[e.kind].name} turns round, half as full as before, and walks back up the street`, 400);
        if (e.what === 'lit' && e.street === o.k && e.n > 1) say('The great guest went home full: two lanterns are lit again', 700);
    }
    if (room.where !== 'here') comings.look(s.players.map((q) => ({ ...q, done: ready(s, q) })), ui.me, s.phase === DAY || s.phase === CHARM || s.phase === OVER);
    if (quiet && !--quiet) $('say').textContent = '';
    sound.street(s, ui.me); outlook(s, p, o); tonight(s, p, o);
    parts(s, p, o); tip(s, p);
}
/** What stroke n (from 0) of the gong brings: coins, but none on the last night, and points. */
const pays = (s, k, n) => (s.night >= NIGHTS ? `the street gets ${PARTY_POINTS} points` : `${mates(s, k).length > 1 ? 'each of you gets' : 'you get'} ${PARTY_PAYS[Math.max(0, n)]} coins, and the street ${PARTY_POINTS} points`);
/** Who comes next of the great guests, days before, and how full the street as it stands would send such a one home, behind guests like tonight's: what there is to build for. One of the four cravings after another is walked through, a piece a frame. */
let glance = { key: '', sums: [], t: null };
function outlook(s, p, o) {
    const box = $('outlook'), n = Math.ceil(s.night / 5), kind = [ABBOT, BRIDE, JUDGE][n - 1], when = 5 * n - s.night; box.hidden = s.phase !== DAY || s.night < 3 || p.late || !$('start').hidden;
    if (box.hidden) return;
    const key = JSON.stringify([s.runs, s.night, s.level, o.parts, o.stalls.map((q) => [q.kind, q.level, q.col, q.side, q.grown])]), sure = s.tonight.find((g) => g.kind === kind);
    // (What was said of another night does not stay while this one is walked through.)
    if (glance.key !== key) { if (box.dataset.night !== `${s.runs} ${s.night}`) { box.dataset.night = `${s.runs} ${s.night}`; box.children[0].textContent = `${GUESTS[kind].name} comes ${when === 0 ? 'tonight' : when === 1 ? 'tomorrow' : `in ${when} nights`}`; box.children[1].textContent = '\u2026'; } glance = { key, sums: [], t: null }; }
    if (glance.sums.length === 4) return;
    glance.t ??= behind(o, 5 * n, queueOf(s, o).filter((q) => !q.party && !GUESTS[q.kind].great), kind, sure ? sure.craves : glance.sums.length, (i) => s.players[i].charms, s.level);
    const got = reckon(glance.t, 160); if (got < 0) return;
    glance.t = null; glance.sums.push(got);
    if (glance.sums.length < 4) return;
    const full = Math.round(100 * glance.sums.reduce((a, b) => a + b, 0) / 4); box.classList.toggle('short', full < 100);
    box.children[0].textContent = `${GUESTS[kind].name} comes ${when === 0 ? 'tonight' : when === 1 ? 'tomorrow' : `in ${when} nights`}`;
    box.children[1].textContent = `${full > 250 ? 'More than twice as' : `${full} %`} full at the end of the street as it stands, behind ${when ? 'as many guests as tonight\u2019s' : 'tonight\u2019s guests'}${when ? '' : ', the gong\u2019s not counted'}. ${GUESTS[kind].says[0].toUpperCase()}${GUESTS[kind].says.slice(1)}`;
}
/** The night to come as the street stands, gong and all, but without a bun: walked through as it will be, and once more with guests a quarter hungrier, to tell plenty from only just. */
let guess = { key: '', walks: [], told: false };
function tonight(s, p, o) {
    const box = $('tonight'); box.hidden = s.phase !== DAY || p.late || !$('start').hidden || !o.stalls.length;
    if (box.hidden) return;
    const key = JSON.stringify([s.runs, s.night, s.level, strokes(s, o.k), o.parts, o.stalls.map((q) => [q.kind, q.level, q.col, q.side, q.grown])]), charms = (i) => s.players[i].charms;
    if (guess.key !== key && box.dataset.night !== `${s.runs} ${s.night}`) { box.dataset.night = `${s.runs} ${s.night}`; box.children[0].textContent = 'Tonight\u2026'; box.children[1].textContent = ''; }
    if (guess.key !== key) guess = { key, walks: [1, 1.25].map((more) => rehearse(o, s.night, queueOf(s, o), charms, s.level, more)), told: false };
    if (guess.told) return;
    for (let k = 0, w; k < 160 && (w = guess.walks.find((q) => !q.closed)); k++) walk(w, () => {});
    if (guess.walks.some((q) => !q.closed)) return;
    const [as, more] = guess.walks, all = as.queue.length, left = as.left, out = left.reduce((a, g) => a + GUESTS[g.kind].out, 0), called = left.filter((g) => g.called).length, great = left.find((g) => GUESTS[g.kind].great);
    const secret = as.queue.some((g) => g.craves < 0);
    guess.told = true; box.classList.toggle('short', left.length > 0); box.classList.toggle('well', !more.left.length);
    box.children[0].textContent = !left.length ? (more.left.length ? 'Tonight: only just enough' : 'Tonight: enough for all') : left.length === all ? 'Tonight: nobody would be full' : `Tonight: ${left.length} of ${all} ${left.length === 1 ? 'stays' : 'stay'} hungry`;
    box.children[1].textContent = !left.length ? `As the street stands all ${all} should go home full${more.left.length ? ', but it is close' : ', with something to spare'}${secret ? ', even if the gong\u2019s guests crave nothing you serve. A bun calls stalls away from others, though' : ''}` : `As the street stands, and without a bun, that blows out ${out >= o.lanterns ? 'every lantern' : plural(out, 'lantern')}${great ? `. ${GUESTS[great.kind].name} is one of them` : called ? `. ${called === left.length ? (called === 1 ? 'It is one' : 'All are') : `${called} are`} of those the gong calls, if they crave nothing you serve. Nobody knows what they crave` : ''}`;
}
/** The page's own parts, when something about them has changed. */
let again_ = '';
function parts(s, p, o) {
    // (What was in hand may have become part of another one.)
    if (ui.from >= 0 && !lies(s, p, ui.from)) choose(-1);
    const away = o.last && s.phase === DAY ? 1 : 0, now = JSON.stringify([s.phase, s.night, again_, s.players.map((q) => q.bench.includes(null)), p.coins, p.places, p.done, p.hold, p.gong, p.buns, p.order, p.free, p.pick, p.late, ui.from, s.players.map((q) => [q.pick, q.done, q.gong, q.gave]), away, placed(s, p).length, p.bench.filter(Boolean).length]);
    if (now === shown) return;
    shown = now;
    const day = s.phase === DAY && !p.late, c = income({ ...s, night: s.night + 1 }, p);
    $('night').textContent = `Night ${s.night} of ${NIGHTS}${s.level ? `, ${LEVELS[s.level]} guests` : ''}`;
    const favour = TASTES.map((t, i) => [t, s.tonight.filter((g) => g.craves === i).length]).sort((a, b) => b[1] - a[1]), great = s.tonight.find((g) => GUESTS[g.kind].great), next = 5 - s.night % 5;
    $('need').textContent = `Most crave ${favour[0][0]} (${favour[0][1]}), then ${favour[1][0]} (${favour[1][1]}). ${great ? `${GUESTS[great.kind].name} comes last: ${GUESTS[great.kind].says}` : crowded(s.night) ? `A crowd comes tonight, close together: if all go home full, a lantern is lit again` : `A ${next > 2 ? 'crowd' : 'great guest'} comes ${next === 1 || next === 3 ? 'tomorrow' : `in ${next > 2 ? next - 2 : next} nights`}`}`;
    $('coins').textContent = plural(p.coins, 'coin');
    $('income').textContent = s.phase === NIGHT ? `${plural(p.buns, 'bun')} left to throw` : s.night >= NIGHTS ? 'The last night: what is saved now is of no more use' : `Tomorrow ${c.base + c.saved + c.streak + c.patron} more${c.saved ? `, ${c.saved} of it for what you save` : ''}${c.streak ? `, ${c.streak} for nights with nobody hungry` : ''}. Ten saved bring one`;
    $('fresh').textContent = p.free ? 'New offers: free' : `New offers: ${FRESH}`; $('fresh').disabled = !day || (!p.free && p.coins < FRESH);
    $('hold').textContent = p.hold ? 'Kept' : 'Keep these'; $('hold').classList.toggle('on', p.hold); $('hold').disabled = !day || s.night >= NIGHTS;
    const cost = PLACE[p.places]; $('place').textContent = cost ? `Place ${p.places + 1} for a stall: ${cost}` : 'All eight places are yours'; $('place').disabled = !day || !cost || p.coins < cost;
    { const n = strokes(s, p.street), full = n >= most(s, p.street); $('gong').textContent = !n ? 'Ring the gong: 3 guests more' : full ? `The gong: ${n} strokes, no more` : s.phase === NIGHT ? `The gong: ${plural(n, 'stroke')}` : `Again: 3 hungrier (${n})`; $('gong').classList.toggle('on', n > 0); $('gong').disabled = !day || full; $('ungong').disabled = !p.gong || !day; }
    const others = mates(s, o.k).filter((q) => !q.done && q !== p);
    $('done').textContent = s.phase === NIGHT ? 'Night\u2026' : p.done ? (others.length || people(s).some((q) => !q.done) ? 'Not yet after all' : '\u2026') : again_ === `${s.runs} ${s.night}` ? 'Asked again: open?' : 'Open for the night'; $('done').classList.toggle('on', p.done && s.phase === DAY); $('done').classList.toggle('asked', day && !p.done && again_ === `${s.runs} ${s.night}`); $('done').disabled = !day;
    const x = ui.from >= 0 && lies(s, p, ui.from); $('chosen').hidden = !x || !day;
    // To whom one may give it: marked if they have two of it.
    if (x) {
        const no = (text) => { const b = document.createElement('button'); b.textContent = text; b.disabled = true; return b; }, full = mates(s, o.k).filter((q) => q !== p && !q.late && !takesIn(s, q, x) && p.gave !== s.night);
        const to = mates(s, o.k).filter((q) => q !== p && !q.late && takesIn(s, q, x) && (p.gave !== s.night || returns(s, p, q.i, x))), two = (q) => owned(s, q).filter((y) => y.o.kind === x.kind && y.o.level === x.level).length === 2 && x.level < 3;
        $('give').replaceChildren(...(p.gave === s.night && !to.length && mates(s, o.k).length > 1 ? [no('Today\u2019s present is given')] : []), ...full.map((q) => no(`${q.name}: no room on the bench`)), ...to.map((q) => { const b = document.createElement('button'); b.textContent = returns(s, p, q.i, x) ? `Give back to ${q.name}` : two(q) ? `Give to ${q.name}: makes three` : `Give to ${q.name}`; b.classList.toggle('on', two(q)); b.addEventListener('click', () => { if (mayAct() && ui.from >= 0) { tell(OPS.GIVE, q.i, ui.from); choose(-1); } }); return b; }));
    }
    if (x) { $('order').hidden = s.night >= NIGHTS; $('sell').textContent = `Sell for ${price(x)}`; $('order').textContent = p.order === x.kind ? 'Ordered for tomorrow' : 'Order one for tomorrow'; $('order').classList.toggle('on', p.order === x.kind); beside(); }
    $('charms').hidden = s.phase !== CHARM || !p.choice.length;
    if (s.phase === CHARM) charms(s, p, o);
    if (s.phase === OVER) finish(s, p, o); else $('over').hidden = true;
}
/** The sign on a charm's paper. */
const SIGNS = { long: '\u2194', rows: '\u2016', purse: '\u25CF', fresh: '\u21BB', place: '+', buns: 'o', twins: '2', brisk: '\u00BB', saver: '\u25A3', tables: '\u2756', crave: '\u2665', lamp: '\u2600' };
function charms(s, p, o) {
    $('gone').textContent = `${GUESTS[[5, 6, 7][s.night / 5 - 1]].name} ${o.left.some((g) => GUESTS[g.kind].great) ? `has left hungry, ${o.left.find((g) => GUESTS[g.kind].great).part} % full${o.last.gongs ? ': the gong\u2019s guests ate at the same stalls' : ''}` : `went home full${o.relit ? `, and ${plural(o.relit, 'lantern')} ${o.relit > 1 ? 'are' : 'is'} lit again` : ''}`}. ${plural(o.lanterns, 'lantern')} burn${o.lanterns === 1 ? 's' : ''}`;
    const box = $('charm-list'), key = JSON.stringify([s.runs, s.night, p.choice]);
    if (box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren(...p.choice.map((k, n) => { const b = document.createElement('button'); b.className = 'charm'; b.innerHTML = '<i></i><strong></strong><span></span>'; b.children[0].textContent = SIGNS[CHARMS[k].id]; b.children[1].textContent = CHARMS[k].name; b.children[2].textContent = CHARMS[k].says[0].toUpperCase() + CHARMS[k].says.slice(1); b.addEventListener('click', () => tell(OPS.CHARM, n)); return b; })); }
    p.choice.forEach((_, n) => box.children[n].classList.toggle('on', p.pick === n));
    const slow = people(s).filter((q) => q !== p && q.pick < 0 && q.choice.length && !q.away); $('charm-waits').textContent = p.pick >= 0 && slow.length ? `Waiting for ${list(slow.map((q) => q.name))}` : '';
}
/** Why the last lantern went out: who left hungry, what they craved and how much of it there was, and which nights cost the most. */
function why(s, o) {
    const left = o.last.left, n = [0, 1, 2, 3].map((t) => left.filter((g) => g.craves === t).length), t = n.indexOf(Math.max(...n)), of = o.stalls.filter((q) => STALLS[q.kind].taste === t).length, called = left.filter((g) => g.called).length;
    const more = hunger(s.night, s.level) / hunger(Math.max(1, s.night - 1), s.level), cost = o.sums.map((v, k) => [k + 1, (k ? o.sums[k - 1] : LANTERNS) - v]).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).sort((a, b) => a[0] - b[0]);
    return [how(s, o.k), left.length > 1 && `What they craved most was ${TASTES[t]}, and ${of ? `${of} of the ${o.stalls.length} stalls` : 'no stall'} served it.`, called && `${called} of them had been called by the gong.`, more > 1.3 && `Guests of night ${s.night} needed ${f1(more)} times as much as those of the night before.`, cost.length > 1 && `What it cost: ${list(cost.map(([k, c]) => `${plural(c, 'lantern')} on night ${k}`))}.`].filter(Boolean).join(' ');
}
/** On which nights lanterns went out. */
function cost(o) {
    const all = o.sums.map((v, k) => [k + 1, (k ? o.sums[k - 1] : LANTERNS) - v]).filter(([, c]) => c > 0);
    return all.length ? `Lanterns went out on ${all.length > 1 ? 'nights' : 'night'} ${list(all.map(([k, c]) => (c > 1 ? `${k} (${c})` : `${k}`)))}.` : '';
}
function finish(s, p, o) {
    kept.book = p.book; keep(); say(''); choose(-1);
    const two = s.streets.length > 1, on = mates(s, o.k), got = marks(o, s.won), it = score(o);
    $('won').textContent = !two && !s.won ? `The last lantern went out on night ${s.night}` : o.lanterns ? `Fifteen nights, and ${plural(o.lanterns, 'lantern')} still burn${o.lanterns === 1 ? 's' : ''}` : 'Fifteen nights, but no lantern burns any more';
    $('sum').textContent = `${it} points`;
    $('marks').textContent = two ? '' : ['to the end', `with ${LANTERNS / 2} lanterns`, 'with all lanterns'].map((t, k) => `${k < got ? '\u25CF' : '\u25CB'} ${t}`).join('     ');
    $('than').textContent = `${s.level ? `With ${LEVELS[s.level]} guests. ` : ''}${o.points - PARTY_POINTS * o.rung.won} for guests sent home full: 1 each, 2 for a Glutton, 10 for a great one. ${o.rung.won ? `${PARTY_POINTS * o.rung.won} for the gong. ` : ''}${5 * o.lanterns} for lanterns, 5 each. ${!p.before ? 'Your first festival this way' : it > p.before ? `The best yet: before it was ${p.before}` : `The best this way is ${p.before}`}`;
    $('against').hidden = !two;
    if (two) { const them = s.streets[1 - o.k], names = list(mates(s, 1 - o.k).map((q) => q.name)); $('against').textContent = s.first < 0 ? `As many as ${names}` : `${s.first === o.k ? 'You win' : `${names} win${mates(s, 1 - o.k).length > 1 ? '' : 's'}`}: ${Math.max(it, score(them))} against ${Math.min(it, score(them))}. You have won ${p.book.duels.won} of ${p.book.duels.played}`; }
    const row = (label, f) => `<tr><th>${label}</th>${on.map((q) => `<td>${f(q)}</td>`).join('')}</tr>`, best = (q) => { const x = placed(s, q).sort((a, b) => price(b) - price(a))[0]; return x ? `${STALLS[x.kind].name} ${x.level}` : ''; };
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + row('Dearest stall', best) + row('Buns thrown', (q) => q.did.buns) + (on.length > 1 ? row('Presents given', (q) => q.did.gave) : '');
    // What there is to tell: the great guests, and when it was closest.
    const name = (i) => (i === p.i ? 'you' : s.players[i].name), least = Math.min(...o.sums), told = [ABBOT, BRIDE, JUDGE].filter((k, n) => s.night >= 5 * (n + 1)).map((k) => { const x = o.greats.find((q) => q.kind === k); return x ? `${GUESTS[k].name} went home full${x.all.length ? `, fed by ${list(x.all.map(name))}` : ''}${x.bun ? ', and it was a bun that did it' : x.all.length > 1 ? `; the last dish was ${x.by === p.i ? 'yours' : `${s.players[x.by].name}\u2019s`}` : ''}.` : `${GUESTS[k].name} left hungry${o.missed.some((q) => q.kind === k) ? `, ${o.missed.find((q) => q.kind === k).part} % full` : ''}.`; });
    $('story').textContent = [...told, o.clean > 1 ? `On ${o.clean} of ${s.night} nights nobody stayed hungry.` : '', least < LANTERNS && s.won ? `It was closest on night ${o.sums.indexOf(least) + 1}, with ${plural(least, 'lantern')}.` : '', s.won || two ? cost(o) : '', o.rung.n ? `The gong was struck ${o.rung.n === 1 ? 'once' : `${o.rung.n} times`}, and ${o.rung.won === o.rung.n ? 'every stroke' : o.rung.won || 'none'} paid${o.rung.coins ? `: ${o.rung.coins} coins${on.length > 1 ? ' for each of you' : ''}` : ''}.` : ''].filter(Boolean).join('\n');
    $('why').hidden = two || s.won; if (!two && !s.won) $('why').textContent = why(s, o);
    // The next thing to try.
    $('next').textContent = two || !s.won ? '' : got < 3 ? `Still to do with ${LEVELS[s.level]} guests: ${got < 2 ? 'keep half of the lanterns' : 'keep every lantern'}${s.level < 3 ? `. Or try ${LEVELS[s.level + 1]} ones` : ''}` : s.level < 3 ? `Every lantern burns. Now try ${LEVELS[s.level + 1]} guests` : 'Every lantern burns before bottomless guests: there is nothing harder on this street';
    $('harder').hidden = two || !s.won || s.level > 2; $('harder').textContent = `Again, with ${LEVELS[Math.min(3, s.level + 1)]} guests`;
    degrees();
    $('table').querySelectorAll('.who').forEach((td, k) => { td.textContent = on[k] === p ? 'You' : on[k].name; });
    $('over').hidden = false; $('acts').hidden = true;
}

// --- what one looks at ---------------------------------------------------------------------------

const el = (text, cls) => { const d = document.createElement(cls === 'b' ? 'b' : 'div'); d.textContent = text; if (cls && cls !== 'b') d.className = cls; return d; };
const f1 = (n) => (Math.round(n * 10) / 10).toString();
/** A stall explained: `o` as it stands on the street (then with what its neighbours do), or as it lies on a bench or is offered. */
function about(s, o, stands) {
    const k = STALLS[o.kind], p = s.players[o.owner ?? ui.me], w = stands ? worth(streetOf(s, p).stalls, o, p.charms) : worth([], { ...o, col: 0, side: 0 }, p.charms), a = [el(`${k.name}${o.level > 1 ? `, level ${o.level}` : ''}`, 'b'), el(`${TASTES[k.taste]}. ${k.says[0].toUpperCase()}${k.says.slice(1)}`)];
    a.push(el(`A dish of ${f1(w.food)} every ${f1(w.every / 60)} s, ${Math.round(w.food * 60 / w.every)} a second${k.all ? ', to all in reach' : ''}. ${w.crave === 2 ? 'Twice' : `${f1(w.crave)} times`} as much if it is craved`));
    if (stands) { if (w.row) a.push(el(`${plural(w.row, 'neighbour')} of its taste: ${20 * w.row * (p.charms.includes('rows') ? 2 : 1)} % more`, 'good')); if (w.helped) a.push(el(`Tea beside it: ${Math.round(100 * w.helped)} % faster`, 'good')); if (w.table) a.push(el(`Part of a full table: ${TABLE} times as much for whoever does not crave it, picky ones too`, 'good')); if (o.fed) a.push(el(`Last night: served ${Math.round(o.fed)}, sent ${o.filled} home full`, 'gold')); }
    if (o.grown) a.push(el(`${Math.round(100 * o.grown)} % better by its guests so far`, 'gold'));
    if (o.level < 3) { const have = owned(s, p).filter((x) => x.o.kind === o.kind && x.o.level === o.level).length; if (p.i === ui.me) a.push(el(`${plural(have, 'one', 'of these')} yours: three make level ${o.level + 1}`.replace('1 one yours', 'One is yours').replace(/^(\d) of these yours/, '$1 are yours'))); }
    return a;
}
/** What the buttons do, for whoever rests the pointer on one. */
const HELP = {
    fresh: () => 'Five other stalls to choose from. What you have not bought of these is gone',
    hold: () => 'The market shows the same stalls tomorrow',
    place: (s, p) => `As many stalls may stand by the road as you have places: ${p.places} now, eight at most. Another place is yours until the end`,
    gong: (s, p) => { const n = Math.min(strokes(s, p.street), most(s, p.street) - 1); return `Three guests more come tonight, last of all${n ? `, ${f1(STROKES[n])} times as hungry as others` : ''}. What they crave nobody knows before the street opens. If these three go home full ${pays(s, p.street, n)}. If not, they blow out lanterns like any other. Every stroke is a bet by itself, up to ${most(s, p.street)} a night`; },
    ungong: () => 'Takes back your last stroke of the gong',
    order: () => 'One like it is in your market tomorrow, whatever else is offered. You pay for it then',
};
for (const id of Object.keys(HELP)) { $(id).addEventListener('pointerenter', () => { ui.help = id; }); $(id).addEventListener('pointerleave', () => { ui.help = ''; tipped = ''; $('tip').hidden = true; }); }
/** The box beside the pointer: what it is on. */
function tip(s, p) {
    if (HELP[ui.help] && $('start').hidden) {
        const box = $('tip'), b = $(ui.help).getBoundingClientRect(), said = HELP[ui.help](s, p); if (tipped !== said) { tipped = said; box.replaceChildren(el(said)); }
        box.hidden = false; box.style.left = Math.min(innerWidth - 300, b.left) + 'px'; box.style.top = b.top - box.offsetHeight - 8 + 'px'; return;
    }
    const box = $('tip'), h = !ui.still && !ui.drags && $('start').hidden && $('charms').hidden && $('over').hidden ? view.what(ui.x, ui.y) : null;
    ui.offer = h && h.offer !== undefined ? h.offer : -1; ui.look = h && h.stall !== undefined ? { by: h.by, at: h.stall } : null;
    canvas.style.cursor = s.phase === NIGHT ? (h && h.ghost !== undefined && p.buns ? 'pointer' : 'default') : h && (h.offer >= 0 || (h.bench >= 0 && p.bench[h.bench]) || (h.stall !== undefined && h.by === ui.me)) ? 'pointer' : 'default';
    const o = h && (h.offer !== undefined ? p.offers[h.offer] >= 0 && { kind: p.offers[h.offer], level: 1 } : h.bench !== undefined ? p.bench[h.bench] : h.stall !== undefined ? lies(s, s.players[h.by], h.stall) : null), guest = h && (h.guest || (h.ghost !== undefined && s.phase === NIGHT ? streetOf(s, p).guests.find((q) => q.id === h.ghost) : null));
    // (What is chosen has its buttons there.)
    if ((!o && !guest) || (ui.from >= 0 && (h.bench === ui.from || (h.stall === ui.from && h.by === ui.me)))) { box.hidden = true; tipped = ''; return; }
    const key = JSON.stringify([h.offer, h.bench, h.stall, h.by, guest && [guest.kind, guest.craves, guest.stranger], o, s.night, s.phase]) + streetOf(s, p).stalls.length;
    if (key !== tipped) {
        tipped = key;
        if (guest) { const k = GUESTS[guest.kind]; box.replaceChildren(el(k.name, 'b'), el(`${k.says[0].toUpperCase()}${k.says.slice(1)}`), el(`${guest.craves < 0 ? 'Nobody knows yet what it craves' : `Craves ${TASTES[guest.craves]}`}. Needs about ${Math.round(k.need * hunger(s.night, s.level))}${streetOf(s, p).parts > 1 ? ', and more on a long street' : ''}. Hungry it blows out ${plural(k.out, 'lantern')}`), ...(guest.stranger ? [el('Left hungry on the other street last night: a coin for each of you if you fill it', 'gold')] : []), ...(guest.party ? [el(`Called by the gong, ${f1(STROKES[guest.party - 1])} times as hungry. If all three of stroke ${guest.party} go home full, ${pays(s, p.street, guest.party - 1)}`, 'gold')] : [])); }
        else { const why = h.offer !== undefined ? whyNot(s, p, o.kind) : ''; box.replaceChildren(...about(s, o, h.stall !== undefined), ...(why && s.phase === DAY ? [el(why, 'gold')] : [])); }
    }
    box.hidden = false;
    // (By night it has a place of its own, at the left below: beside the pointer it would cover the ghosts one looks at.)
    if (s.phase === NIGHT) { box.style.left = '24px'; box.style.top = innerHeight - (box.offsetHeight || 130) - Math.max(16, $('left').offsetHeight + 28) + 'px'; return; }
    const w = 290, hh = box.offsetHeight || 130, x = ui.x + 24 + w > innerWidth ? ui.x - w - 20 : ui.x + 24, y = Math.max(8, Math.min(innerHeight - hh - 8, h.offer !== undefined || h.bench !== undefined ? view.slots().offers - 42 - hh : ui.y + 18));
    box.style.left = x + 'px'; box.style.top = y + 'px';
}

// --- the hands -----------------------------------------------------------------------------------

function choose(at) {
    ui.from = at; ui.drags = false; if (at < 0) down = null;
    if (at < 0 || !live()) return;
    shown = '';
}
/** What can be done with what is in hand stands beside it: at the right of the bench for what lies there, where nothing else is. */
function beside() {
    const at = ui.from, q = view.spot(st(), me(), at), box = $('chosen'), L = view.slots(), x = L.left + L.bw * BENCH + 8; box.classList.toggle('bench', at < BENCH);
    if (at < BENCH) { box.style.left = x + 'px'; box.style.top = L.bench - 4 + 'px'; box.style.width = L.right - x + 6 + 'px'; return; }
    box.style.width = ''; const w = box.offsetWidth; box.style.left = Math.max(10, Math.min(innerWidth - w - 10, q.x - w / 2)) + 'px'; box.style.top = Math.max(150, Math.min(innerHeight - 44, q.y + 14)) + 'px';
}
/** Which of one's own places is at the pointer, or -1. */
function spotAt() { const h = view.what(ui.x, ui.y); if (h && h.bench !== undefined) return h.bench; const q = view.plot(st(), ui.me, ui.x, ui.y); return q && q.by === ui.me ? q.at : -1; }
function where(e) {
    ui.x = e.clientX; ui.y = e.clientY; ui.still = false;
    if (!live()) return;
    ui.over = spotAt(); { const h = view.what(ui.x, ui.y), q = view.plot(st(), ui.me, ui.x, ui.y); ui.gift = h?.keeper ?? (q && q.by !== ui.me ? q.by : -1); }
    if (down && !ui.drags && mayAct() && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) { ui.from = down.at; ui.drags = true; }
}
canvas.addEventListener('pointermove', where);
canvas.addEventListener('pointerleave', () => { ui.still = true; ui.over = -1; });
/** Puts what is in hand where the pointer is. Returns whether that was a place for it. */
function drop() {
    const s = st(), from = ui.from, who = view.what(ui.x, ui.y)?.keeper, there = who !== undefined ? { by: who } : view.plot(s, ui.me, ui.x, ui.y);
    if (ui.over >= 0) { if (ui.over === from) return false; tell(OPS.MOVE, from, ui.over); choose(-1); return true; }
    if (there) {
        const q = s.players[there.by];
        if (me().gave === s.night && !returns(s, me(), q.i, lies(s, me(), from))) say('One present a day'); else if (!takesIn(s, q, lies(s, me(), from))) say(`${q.name} has no room on the bench`); else tell(OPS.GIVE, there.by, from);
        choose(-1); return true;
    }
    return false;
}
canvas.addEventListener('pointerdown', (e) => {
    where(e);
    if (e.button || !live()) return;
    const s = st(), p = me(), h = view.what(ui.x, ui.y);
    if (s.phase === NIGHT) { const q = h && h.ghost !== undefined ? h : view.nearest(ui.x, ui.y); if (q) { if (p.buns) tell(OPS.BUN, q.ghost); else say('No buns left tonight'); } return; }
    if (!mayAct()) return;
    if (h && h.offer !== undefined) { choose(-1); buy(h.offer); return; }
    const mine = ui.over >= 0 && lies(s, p, ui.over);
    // (What is in hand already can be dragged as well; a mere click on it puts it down.)
    const held = ui.from >= 0 && ui.over === ui.from;
    // (On another of one's own: a click changes the two over, but one may also drag that one away.)
    if (ui.from >= 0 && !held && !mine) { if (!drop()) choose(-1); return; }
    if (mine) down = { at: ui.over, x: e.clientX, y: e.clientY, held, swaps: ui.from >= 0 && !held };
});
canvas.addEventListener('pointerup', (e) => {
    where(e); const was = down; down = null;
    if (e.button || !was || !mayAct()) return;
    if (!ui.drags && was.swaps) { if (!drop()) choose(-1); return; }
    if (!ui.drags) { choose(was.held ? -1 : was.at); return; }
    if (view.selling(ui.x, ui.y)) { tell(OPS.SELL, ui.from); choose(-1); } else if (!drop()) choose(-1);
});
canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault(); where(e);
    if (ui.from >= 0) { choose(-1); return; }
    if (!live() || !talk || !talk.voice.with) return;
    const q = view.plot(st(), ui.me, ui.x, ui.y); if (!q) return;
    const o = { of: q.by, at: q.at }; talk.point(o); pointed(ui.me, o);
});
function buy(k) {
    const s = st(), p = me(), kind = p.offers[k];
    if (kind === undefined || kind < 0) return;
    const why = whyNot(s, p, kind); if (why) { say(why); return; }
    tell(OPS.BUY, k);}
const press = { fresh: () => tell(OPS.FRESH), hold: () => tell(OPS.HOLD), place: () => tell(OPS.PLACE), gong: () => tell(OPS.GONG, 0, strokes(st(), me().street) + 1), ungong: () => tell(OPS.GONG, 1), done: () => { const s = st(), p = me(), free = p.places - placed(s, p).length, waits = p.bench.filter(Boolean).length, could = waits || p.offers.some((k) => k >= 0 && !whyNot(s, p, k)); if (!p.done && could && free > 0 && $('done').dataset.warned !== `${s.runs} ${s.night}`) { $('done').dataset.warned = `${s.runs} ${s.night}`; say(`You may set up ${plural(free, 'stall')} more, and ${waits ? `${waits} wait${waits === 1 ? 's' : ''} on your bench` : `have ${plural(p.coins, 'coin')} to buy one`}. Press once more to open anyway`, 700); return; } choose(-1); tell(OPS.DONE); }, sell: () => { tell(OPS.SELL, ui.from); choose(-1); }, order: () => { const o = lies(st(), me(), ui.from), was = me().order; if (!o) return; tell(OPS.ORDER, o.kind); choose(-1); say(was === o.kind ? 'The order is taken back' : `${STALLS[o.kind].name} will be in your market tomorrow${was >= 0 ? `, and ${STALLS[was].name} not: one order a day` : ''}. You pay for it then`); } };
for (const [id, f] of Object.entries(press)) $(id).addEventListener('click', () => { if (mayAct()) f(); });
addEventListener('keydown', (e) => {
    if (!live() || !$('start').hidden || e.repeat || e.target.tagName === 'INPUT') return;
    const key = e.key.toLowerCase();
    if (key === 'escape') choose(-1);
    if (!mayAct()) return;
    if (key === 'enter') { e.preventDefault(); press.done(); }
    if (key === 'r' && !$('fresh').disabled) press.fresh();
    if (key === 'x' && ui.from >= 0) press.sell();
    if (key >= '1' && key <= '5') buy(+key - 1);
});
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
$('join').addEventListener('click', sit); $('again').addEventListener('click', () => { kept.level = st().level; again(); });
$('harder').addEventListener('click', () => { kept.level = Math.min(3, st().level + 1); again(); });
function again() { keep(); document.querySelector(`[data-set="level=${kept.level}"]`).click(); begin(); }
const STILL = 'You are still at the table, and the others wait for you. If you leave it, the computer goes on for you';
const shows = [];
$('out').addEventListener('click', () => { if (room) { kept.mode = st().mode; kept.level = st().level; for (const f of shows) f(); } menu(room && room.where !== 'here' ? STILL : ''); $('start').hidden = false; $('resume').hidden = !room; });
$('back').addEventListener('click', () => { const there = room && room.where !== 'here'; menu(there ? STILL : ''); $('resume').hidden = !there; $('over').hidden = true; $('start').hidden = false; });
$('resume').addEventListener('click', () => { $('start').hidden = true; if (st().phase === OVER) $('over').hidden = false; else $('acts').hidden = false; });
addEventListener('resize', () => { view.size(); choose(-1); });
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); $('mode-says').textContent = MODES[kept.mode].says; $('mates').hidden = kept.mode !== TOGETHER; };
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where; menu('');

/** How hungry the guests are to be, with the marks one has for each: to the end, with half of the lanterns, with all. */
function degrees() {
    const got = kept.book?.marks || [0, 0, 0, 0];
    document.querySelectorAll('[data-set^="level="]').forEach((b, k) => { b.textContent = `${LEVELS[k][0].toUpperCase()}${LEVELS[k].slice(1)}  ${'\u25CF'.repeat(got[k])}${'\u25CB'.repeat(3 - got[k])}`; });
}
degrees();
/** Behind the first page two computers hold a festival. */
const show = () => createState(1 + Math.floor(Math.random() * 1e9), [null, { computer: true, name: 'Ama' }, null, { computer: true, name: 'Oren' }]);
let waiting = show();
function frame() {
    requestAnimationFrame(frame);
    if (!room) { if (page.running) { tick(waiting); if (waiting.phase === OVER) waiting = show(); } view.draw(waiting, { ...ui, me: -1, points: [] }); return; }
    if (page.running) { room.frame(held()); news(); }
    if (live()) view.draw(st(), ui);
}
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.supper = page; requestAnimationFrame(frame);
export { SHARED, copies };
