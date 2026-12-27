// main.js — the page: one person's hands on the festival (game.js, in a room of
// lib/together), seen through view.js.
import { STALLS, GUESTS, TASTES, CHARMS, ABBOT, BRIDE, JUDGE, COLS, POWER, TABLE, worth } from "./stalls.js";
import { DAY, NIGHT, CHARM, OVER, NIGHTS, OPS, BENCH, ON_STREET, FRESH, PLACE, LANTERNS, PARTY_PAYS, PARTY_POINTS, takesIn, STROKES, SHARED, strokes, most, returns, lies, owned, placed, copies, price, whyNot, streetOf, mates, people, income, crowded, marks, score, createState, tick, queueOf } from "./rules.js";
import { hunger, behind, reckon, CALLED, rehearse, walk } from "./street.js";
import { game, MODES, LEVELS, TOGETHER, WITHOUT, ANSWER, ready } from "./game.js";
import { createView } from "./view.js";
import { signs, sign } from "./signs.js";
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
function say(text, frames = 480, holds = false, words = '') {
    if (!quiet) firm = '';
    if (holds) { firm = firm && firm !== text ? `${firm.split('\n').at(-1)}\n${text}` : text; text = firm; } else if (firm && quiet && !text) return; else if (text) firm = '';
    signs($('say'), text, words, 28); quiet = frames; asked = false;
}
/** Whether what is said now is how many stalls may still be set up. */
let asked = false;
/** The same sign so many times. */
const row = (t, n) => t.repeat(Math.max(0, n));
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
    const asks = (whom, what) => say(`${seat === ui.me ? 'You' : st().players[seat].name} {arrow} ${whom} {back} ${what}`, 900, true);
    if (at) { if (st().players[seat]?.street !== me().street) return; pointed(seat, at); asks(at.of === ui.me ? 'you' : st().players[at.of]?.name || '', '{plot}'); return; }
    const e = lately.findLast((o) => o.p !== seat && !st().players[o.p]?.computer && st().players[o.p]?.street === st().players[seat]?.street); if (!e) return;
    const whom = e.p === ui.me ? 'you' : st().players[e.p].name;
    if (e.at >= ON_STREET) pointed(seat, { of: e.p, at: e.at });
    if (e.what === 'gave' && e.to === ui.me) { const at = me().bench.findIndex((o) => o && o.kind === e.kind && o.level === e.level); if (at >= 0) pointed(seat, { of: ui.me, at }); }
    asks(whom, e.what === 'gong' ? '{gong}' : e.what === 'gave' ? `{gift}{s${e.kind}}` : e.what === 'sold' ? `{s${e.kind}}{coin}` : '{plot}');
}
function hush() { if (talk) talk.close(); talk = comings = asks = null; $('talk').replaceChildren(); ui.points = []; }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { onpoint: pointed, note: say, onsaid: backWhat, }); comings = new Comings({ goesOn: true, plays: true, without: (seat) => tell(WITHOUT, seat) }); asks = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(asks.box, comings.box, talk.bar); }
    ui.me = room.seat; choose(-1); run = -1; say('');
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
const GOES_ON = 'The table is gone. You go on here';
async function sit() {
    if (room && room.where !== 'here') { hush(); room.close(); room = null; $('resume').hidden = $('charms').hidden = $('acts').hidden = $('chosen').hidden = true; $('night').textContent = $('need').textContent = ''; say(''); shown = ''; menu('You have left the table'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Whose computer?'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('charms').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
const WHERE = '';
function menu(text) {
    $('table-says').textContent = text || WHERE; $('join').textContent = room && room.where !== 'here' ? 'Leave' : 'Join';
    // (With nobody else at the table there is nobody to ask; and to agree to what somebody else has asked for is another thing than to ask.)
    const there = room && room.where !== 'here' && room.seated, all = there ? people(st()) : [], first = there && firstOf(room.state, all);
    const over = live() && st().phase === OVER, going = live() && !over; $('resume').textContent = over ? 'Back' : 'Go on'; $('resume').classList.toggle('first', going);
    $('go').textContent = !there || all.length < 2 ? (going ? 'New' : 'Start') : me().next && st().phase !== OVER ? 'Rather not' : first && first !== me() ? `Start with ${first.name}` : 'Ask to start';
}
const stirs = watchMoves(), held = () => (stirs() ? 1 : 0);
function step() { room.once(held()); news(); }

// --- what happens, in words ----------------------------------------------------------------------

/** One thing worth knowing for each of the first days, while it is not known yet. */
function lesson(s, p, o) {
    const mate = mates(s, o.k).find((q) => q !== p), table = o.stalls.some((a) => worth(o.stalls, a).table), some = p.bench.find(Boolean) || placed(s, p)[0] || { kind: 0 };
    const all = { 2: mate ? `{s${some.kind}} {arrow} {gift} ${mate.name}` : '{t0}{t0} {arrow} +20 %', 3: table ? '' : `{four} {arrow} \u00D7${TABLE}`, 4: `{s${some.kind}}{s${some.kind}}{s${some.kind}} {arrow} {s${some.kind}}{star}{star}`, 6: '10 {coin} {arrow} {moon} +1 {coin}' };
    return all[s.night] ? `\n${all[s.night]}` : '';
}
/** What decided the night, in one line: who went home full, who went on hungry and what they craved, what it cost and what it brought. */
function morning(s, k, shared) {
    const o = s.streets[k], { full, hungry, out, left } = o.last, crave = [0, 1, 2, 3].map((t) => [t, left.filter((g) => g.craves === t).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]), great = left.find((g) => GUESTS[g.kind].great);
    return [full && `{full} ${full}`, hungry && `${great ? `{h${great.kind}} ${great.part} %` : `{hungry} ${hungry}`}  ${crave.map(([t, n]) => `{t${t}}${n}`).join(' ')}`, hungry && `{dark} \u2212${out}`, !hungry && crowded(s.night - 1) && out < 0 && '{lantern} +1', o.gongs && (o.won ? `{gong} {yes} +${o.pays} {coin}` : '{gong} {no}'), shared && `{coin} +${shared}`].filter(Boolean).join('     ');
}
const toldMorning = (s, k) => { const { full, hungry, out } = s.streets[k].last; return `${full} went home full${hungry ? `, ${hungry} hungry: ${plural(out, 'lantern')} out` : ''}`; };
function news() {
    if (!live()) return;
    const g = room.state, s = g.s, p = me(), o = streetOf(s, p);
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) tell(OPS.RUN, ...wanted()); else if (p.late) say(`{moon} {arrow} {place}`, 900, false, 'Your stretch of the street is ready tomorrow'); }
    if (s.runs !== run) { seen = run < 0 && room.where !== 'here' ? s.events.at(-1)?.id || 0 : 0; run = s.runs; shown = ''; choose(-1); ui.points = []; view.fresh(); $('over').hidden = $('charms').hidden = true; $('acts').hidden = !$('start').hidden; if (seen && s.runs && s.night === 1) say(`{new} ${MODES[g.s.mode].name}, ${LEVELS[s.level]}`, 600); }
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
        const goods = `{s${e.kind}}`, level = (n) => row('{star}', n), name = STALLS[e.kind]?.name;
        if (e.what === 'joined') { if (mine) { say(`${row(goods, 3)} {arrow} ${goods}${level(e.level)}  \u00D7${POWER[e.level]}`, 420, !!firm && quiet > 0, `Three alike: ${name}, level ${e.level}`); choose(-1); } else if (e.level > 2) say(`${who} ${goods}${level(3)}`); }
        // (What one has just bought is in hand, as long as there is a place for it.)
        if (e.what === 'bought' && mine) {
            const at = p.bench.findLastIndex((q) => q && q.kind === e.kind && q.level === 1), b = brought; brought = null;
            // (Dragged out of the market: it stands where it was let go, or stays in the dragging hand.)
            if (b?.to >= 0 && at >= 0) tell(OPS.MOVE, at, b.to);
            else if (mayAct() && at >= 0 && (placed(s, p).length < p.places || (b && b.to === undefined))) { choose(at); if (b && b.to === undefined) down = { at, x: b.x, y: b.y, held: false }; }
        }
        if (e.what === 'full-street' && mine) { say(`${row('{place}', p.places)}  +{plot} ${PLACE[p.places] ? `${PLACE[p.places]} {coin}` : '{no}'}`, 480, false, 'All your places are taken'); ui.short = performance.now(); }
        if (e.what === 'gong') { const n = e.woke?.includes(ui.me), woke = mine && e.woke?.length ? `     ${list(e.woke.map((i) => s.players[i].name))} {back}` : ''; say(`${mine ? '' : `${who} `}{gong} ${e.on ? `+3 {hungry}${e.n > 1 ? ` \u00D7${f1(STROKES[e.n - 1])}` : ''}` : '{back}'}${n ? '     {back} ?' : ''}${woke}`, 1200, !mine); }
        // (The first stalls: how many more, and what for.)
        if (e.what === 'moved' && mine && s.night < 3 && s.phase === DAY && ui.from < 0) { const more = p.places - placed(s, p).length, n = [0, 1, 2, 3].map((t) => s.tonight.filter((g) => g.craves === t).length), t = n.indexOf(Math.max(...n)); if (more > 0) { say(`${row('{plot}', more)}     {t${t}} {arrow} {t${t}} \u00D72`, 900, false, `You may set up ${more} more. A dish of what they crave fills twice`); asked = true; } else if (asked) say(''); }
        if (e.what === 'gave') say(`${mine ? 'You' : who} {arrow} ${e.back ? '{back} ' : '{gift}'}${goods} ${e.to === ui.me ? 'you' : s.players[e.to].name}${e.woke && !e.back ? '     {back} ?' : ''}`, 1200, !mine);
        if (e.what === 'day') { choose(-1); ui.points = []; if (e.night > 1) say(morning(s, o.k, p.got?.shared) + lesson(s, p, o), 2400, false, toldMorning(s, o.k)); else if (!quiet) say(''); }
        if (e.what === 'night') { choose(-1); ui.points = []; say(p.buns ? `${row('{bun}', p.buns)} {arrow} {hungry}` : '', 500, false, 'Click a ghost to throw it a bun'); }
        if (e.what === 'charms') { choose(-1); say(''); }
        if (e.what === 'turns' && e.street === o.k) say(`{g${e.kind}} {back} \u00BD`, 400);
        if (e.what === 'lit' && e.street === o.k && e.n > 1) say('{lantern}{lantern} +2', 700);
    }
    if (room.where !== 'here') { comings.look(s.players.map((q) => ({ ...q, done: ready(s, q) })), ui.me, s.phase === DAY || s.phase === CHARM || s.phase === OVER); talk.among(comings.others); }
    if (quiet && !--quiet) $('say').textContent = '';
    sound.street(s, ui.me); outlook(s, p, o); tonight(s, p, o);
    parts(s, p, o); tip(s, p);
}
/** What stroke n (from 0) of the gong brings: coins for each, but none on the last night, and points. */
const pays = (s, n) => (s.night >= NIGHTS ? `${PARTY_POINTS} points` : `${PARTY_PAYS[Math.max(0, n)]} coins each, ${PARTY_POINTS} points`);
/** Fills a box at the left: a line of signs, how full its bar is (0 to 1, or -1 for none), and the same in words. */
function box(el, text, bar, words) { signs(el.children[0], text, '', 30); el.children[1].hidden = bar < 0; el.children[1].style.setProperty('--full', `${Math.round(100 * Math.max(0, Math.min(1, bar)))}%`); el.dataset.says = words; }
/** Who comes next of the great guests, days before, and how full the street as it stands would send such a one home, behind guests like tonight's: what there is to build for. One of the four cravings after another is walked through, a piece a frame. */
let glance = { key: '', sums: [], t: null };
function outlook(s, p, o) {
    const at = $('outlook'), n = Math.ceil(s.night / 5), kind = [ABBOT, BRIDE, JUDGE][n - 1], when = 5 * n - s.night; at.hidden = s.phase !== DAY || s.night < 3 || p.late || !$('start').hidden;
    if (at.hidden) return;
    const key = JSON.stringify([s.runs, s.night, s.level, o.parts, o.stalls.map((q) => [q.kind, q.level, q.col, q.side, q.grown])]), sure = s.tonight.find((g) => g.kind === kind), who = `{g${kind}} ${row('{moon}', when)}`;
    // (What was said of another night does not stay while this one is walked through.)
    if (glance.key !== key) { if (at.dataset.night !== `${s.runs} ${s.night}`) { at.dataset.night = `${s.runs} ${s.night}`; at.classList.remove('short'); box(at, who, 0, GUESTS[kind].says); } glance = { key, sums: [], t: null }; }
    if (glance.sums.length === 4) return;
    glance.t ??= behind(o, 5 * n, queueOf(s, o).filter((q) => !q.party && !GUESTS[q.kind].great), kind, sure ? sure.craves : glance.sums.length, (i) => s.players[i].charms, s.level);
    const got = reckon(glance.t, 160); if (got < 0) return;
    glance.t = null; glance.sums.push(got);
    if (glance.sums.length < 4) return;
    const full = Math.round(100 * glance.sums.reduce((a, b) => a + b, 0) / 4); at.classList.toggle('short', full < 100);
    box(at, `${who} ${Math.min(full, 250)}${full > 250 ? '+' : ''} %`, full / 100, `${GUESTS[kind].name}: ${GUESTS[kind].says}`);
}
/** The night to come as the street stands, gong and all, but without a bun: walked through as it will be, and once more with guests a quarter hungrier, to tell plenty from only just. */
let guess = { key: '', walks: [], told: false };
function tonight(s, p, o) {
    const at = $('tonight'); at.hidden = s.phase !== DAY || p.late || !$('start').hidden || !o.stalls.length;
    if (at.hidden) return;
    const key = JSON.stringify([s.runs, s.night, s.level, strokes(s, o.k), o.parts, o.stalls.map((q) => [q.kind, q.level, q.col, q.side, q.grown])]), charms = (i) => s.players[i].charms;
    if (guess.key !== key && at.dataset.night !== `${s.runs} ${s.night}`) { at.dataset.night = `${s.runs} ${s.night}`; at.classList.remove('short', 'well'); box(at, '{full} \u2026', 0, ''); }
    if (guess.key !== key) guess = { key, walks: [1, 1.25].map((more) => rehearse(o, s.night, queueOf(s, o), charms, s.level, more)), told: false };
    if (guess.told) return;
    for (let k = 0, w; k < 160 && (w = guess.walks.find((q) => !q.closed)); k++) walk(w, () => {});
    if (guess.walks.some((q) => !q.closed)) return;
    const [as, more] = guess.walks, all = as.queue.length, left = as.left, out = left.reduce((a, g) => a + GUESTS[g.kind].out, 0), great = left.find((g) => GUESTS[g.kind].great), close = !left.length && more.left.length;
    guess.told = true; at.classList.toggle('short', left.length > 0); at.classList.toggle('well', !more.left.length);
    box(at, left.length ? `{full} ${all - left.length}  ${great ? `{h${great.kind}}` : '{hungry}'} ${left.length}  {dark}\u2212${Math.min(out, o.lanterns)}` : `{full} ${all} {yes}${close ? '' : '{yes}'}`, (all - left.length) / all, left.length ? 'Tonight as the street stands, without a bun' : close ? 'Tonight only just enough for all' : 'Tonight enough for all, and to spare');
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
    $('night').textContent = `${s.night} / ${NIGHTS}${s.level ? `  ${LEVELS[s.level]}` : ''}`;
    // All the nights in a row: where a crowd comes, and where the great guests.
    signs($('need'), Array.from({ length: NIGHTS }, (_, k) => (crowded(k + 1) ? '{crowd}' : (k + 1) % 5 ? '{moon}' : `{g${ABBOT + (k + 1) / 5 - 1}}`)).join(''), '', 26);
    [...$('need').children].forEach((c, k) => { c.classList.toggle('past', k + 1 < s.night); c.classList.toggle('now', k + 1 === s.night); });
    { const n = s.night + (crowded(s.night) || s.night % 5 === 0 ? 0 : s.night % 5 < 3 ? 3 - s.night % 5 : 5 - s.night % 5), g = GUESTS[ABBOT + n / 5 - 1]; $('need').dataset.says = `${n === s.night ? 'Tonight' : `Night ${n}`}: ${crowded(n) ? 'a crowd. If all go home full, a lantern is lit again' : `${g.name}. ${g.says}`}`; }
    signs($('coins'), `{coin} ${p.coins}${s.night >= NIGHTS ? '' : s.phase === NIGHT ? '' : `     {moon} +${c.base + c.saved + c.streak + c.patron}`}`, `Tomorrow ${c.base + c.saved + c.streak + c.patron} more: ${c.saved} for savings (ten bring one), ${c.streak} for nights with nobody hungry`, 30);
    signs($('income'), s.phase === NIGHT ? row('{bun}', p.buns) || '{bun} 0' : '', '', 30); $('income').hidden = s.phase !== NIGHT;
    signs($('fresh'), `{new} ${p.free ? 0 : FRESH} {coin}`, 'Five other stalls to choose from'); $('fresh').disabled = !day || (!p.free && p.coins < FRESH);
    signs($('hold'), p.hold ? 'Kept {yes}' : 'Keep', 'The same offers tomorrow'); $('hold').classList.toggle('on', p.hold); $('hold').disabled = !day || s.night >= NIGHTS;
    const cost = PLACE[p.places]; signs($('place'), cost ? `+{plot}  ${cost} {coin}` : row('{place}', 8), `Room for one stall more: ${p.places} now, eight at most`, cost ? 24 : 18); $('place').disabled = !day || !cost || p.coins < cost;
    { const n = strokes(s, p.street), full = n >= most(s, p.street), k = Math.min(n, most(s, p.street) - 1); signs($('gong'), full || s.phase === NIGHT ? `{gong} ${n} / ${most(s, p.street)}` : `{gong}+3${n ? ` \u00D7${f1(STROKES[k])}` : ''}  {full}{full}{full}{arrow}${s.night >= NIGHTS ? `${PARTY_POINTS} points` : `${PARTY_PAYS[k]}{coin}`}`, `Three guests more; what they crave nobody knows. All three full: ${pays(s, k)}`, 20); $('gong').classList.toggle('on', n > 0); $('gong').disabled = !day || full; signs($('ungong'), '{back}', 'Takes back your last stroke of the gong'); $('ungong').disabled = !p.gong || !day; }
    const others = mates(s, o.k).filter((q) => !q.done && q !== p);
    { const more = again_ === `${s.runs} ${s.night}`, asks = day && !p.done && (more || $('done').dataset.warned === `${s.runs} ${s.night}`); signs($('done'), s.phase === NIGHT ? '{moon}' : p.done ? (others.length || people(s).some((q) => !q.done) ? 'Open {yes}' : '{moon}') : asks ? `Open?${more ? '' : `  ${row('{plot}', Math.max(0, p.places - placed(s, p).length))}`}` : 'Open', p.done ? 'Press to wait after all' : 'Open the street for the night'); $('done').classList.toggle('on', p.done && s.phase === DAY); $('done').classList.toggle('asked', asks); $('done').disabled = !day; }
    const x = ui.from >= 0 && lies(s, p, ui.from); $('chosen').hidden = !x || !day;
    // To whom one may give it: marked if they have two of it.
    if (x) {
        const no = (text, says) => { const b = document.createElement('button'); signs(b, text, says); b.disabled = true; return b; }, full = mates(s, o.k).filter((q) => q !== p && !q.late && !takesIn(s, q, x) && p.gave !== s.night);
        const to = mates(s, o.k).filter((q) => q !== p && !q.late && takesIn(s, q, x) && (p.gave !== s.night || returns(s, p, q.i, x))), two = (q) => owned(s, q).filter((y) => y.o.kind === x.kind && y.o.level === x.level).length === 2 && x.level < 3;
        $('give').replaceChildren(...(p.gave === s.night && !to.length && mates(s, o.k).length > 1 ? [no('{gift}{yes}', 'One present a day')] : []), ...full.map((q) => no(`{gift} ${q.name} {no}`, `${q.name} has no room on the bench`)), ...to.map((q) => { const b = document.createElement('button'); signs(b, `${returns(s, p, q.i, x) ? '{back}' : '{gift}'} ${q.name}${two(q) ? ' {star}{star}' : ''}`, `Give it to ${q.name}${two(q) ? ': it makes three' : ''}`); b.classList.toggle('on', two(q)); b.addEventListener('click', () => { if (mayAct() && ui.from >= 0) { tell(OPS.GIVE, q.i, ui.from); choose(-1); } }); return b; }));
    }
    if (x) { $('order').hidden = s.night >= NIGHTS; signs($('sell'), `Sell +${price(x)} {coin}`); signs($('order'), p.order === x.kind ? 'Tomorrow {yes}' : `Tomorrow {s${x.kind}}`, 'One like it is offered to you tomorrow'); $('order').classList.toggle('on', p.order === x.kind); beside(); }
    $('charms').hidden = s.phase !== CHARM || !p.choice.length;
    if (s.phase === CHARM) charms(s, p, o);
    if (s.phase === OVER) finish(s, p, o); else $('over').hidden = true;
}
/** What a charm does, in signs. */
const SIGNS = { long: '{arrow} +\u00BD {plot}', rows: '{t0}{t0} +40 %', purse: '{moon} +2 {coin}', fresh: '{new} 0 {coin}', place: '+1 {place}', buns: '+3 {bun} \u00D72', twins: '+2 {gift}', brisk: '{place} +12 %', saver: '{coin} {moon} +8', tables: '{four} +25 %', crave: '{t0}{t1}{t2}{t3}\n\u00D72\u00BD', lamp: '+2 {lantern}' };
function charms(s, p, o) {
    const kind = [ABBOT, BRIDE, JUDGE][s.night / 5 - 1], left = o.left.find((g) => g.kind === kind); signs($('gone'), `${left ? `{h${kind}} ${left.part} %` : `{f${kind}} {yes}`}     {lantern} ${o.lanterns}${o.relit ? ` (+${o.relit})` : ''}`, `${GUESTS[kind].name} ${left ? 'left hungry' : 'went home full'}`, 44);
    const box = $('charm-list'), key = JSON.stringify([s.runs, s.night, p.choice]);
    if (box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren(...p.choice.map((k, n) => { const b = document.createElement('button'); b.className = 'charm'; b.innerHTML = '<i></i><strong></strong>'; signs(b.children[0], SIGNS[CHARMS[k].id], '', 40); b.children[1].textContent = CHARMS[k].name; b.dataset.says = CHARMS[k].says[0].toUpperCase() + CHARMS[k].says.slice(1); b.addEventListener('click', () => tell(OPS.CHARM, n)); return b; })); }
    p.choice.forEach((_, n) => box.children[n].classList.toggle('on', p.pick === n));
}
/** The lanterns night by night as bars, the great guests over their nights, and where lanterns went out in red. */
function chart(o) {
    const c = $('chart'), d = Math.max(2, globalThis.devicePixelRatio || 1), W = 600, H = 150, w = W / NIGHTS, g = c.getContext('2d'); c.width = W * d; c.height = H * d; c.style.width = W + 'px'; c.style.height = H + 'px'; g.scale(d, d);
    for (let k = 0; k < NIGHTS; k++) {
        const v = o.sums[k], was = k ? o.sums[k - 1] : LANTERNS, x = k * w + 5, y = (n) => H - 22 - 88 * n / LANTERNS; g.fillStyle = '#ffffff12'; g.fillRect(x, y(LANTERNS), w - 10, 88);
        if (v !== undefined) { if (v < was) { g.fillStyle = '#d9553f'; g.fillRect(x, y(was), w - 10, y(v) - y(was)); } g.fillStyle = '#ffc65c'; g.fillRect(x, y(v), w - 10, y(0) - y(v)); }
        if ((k + 1) % 5 === 0) { const kind = ABBOT + (k + 1) / 5 - 1; if (v !== undefined) sign(g, `${o.greats.some((q) => q.kind === kind) ? 'f' : 'h'}${kind}`, x - 2, 2, 34); }
        g.fillStyle = '#b5adc4'; g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(k + 1, x + w / 2 - 5, H - 5);
    }
}
function finish(s, p, o) {
    kept.book = p.book; keep(); say(''); choose(-1);
    const two = s.streets.length > 1, on = mates(s, o.k), got = marks(o, s.won), it = score(o);
    signs($('won'), `${o.lanterns ? '{lantern}' : '{dark}'} ${o.lanterns}     {moon} ${s.night}${s.level ? `     ${LEVELS[s.level]}` : ''}`, '', 34);
    $('sum').textContent = `${it} points`;
    signs($('marks'), two ? '' : [`{moon}${NIGHTS}`, `{lantern}${LANTERNS / 2}`, `{lantern}${LANTERNS}`].map((t, k) => `${t} ${k < got ? '{yes}' : '{no}'}`).join('          '), 'To the end; with half of the lanterns; with all', 28);
    const gongs = PARTY_POINTS * o.rung.won; signs($('than'), `{full} +${o.points - gongs}     ${o.rung.n ? `{gong} ${o.rung.won}/${o.rung.n}  +${gongs}     ` : ''}{lantern} +${5 * o.lanterns}     ${p.before ? `{star} ${Math.max(it, p.before)}` : ''}`, 'A guest 1, a Glutton 2, a great one 10; a stroke of the gong; 5 a lantern; your best', 28);
    $('against').hidden = !two;
    if (two) { const them = s.streets[1 - o.k], names = list(mates(s, 1 - o.k).map((q) => q.name)); $('against').textContent = `${s.first < 0 ? '=' : s.first === o.k ? 'You win' : `${names} win${mates(s, 1 - o.k).length > 1 ? '' : 's'}`}  ${it} : ${score(them)}     (${p.book.duels.won} / ${p.book.duels.played})`; }
    const line = (label, f) => `<tr><th><span data-sign="${label}"></span></th>${on.map((q) => `<td>${f(q)}</td>`).join('')}</tr>`, best = (q) => { const x = placed(s, q).sort((a, b) => price(b) - price(a))[0]; return x ? `<span data-sign="{s${x.kind}} ${row('{star}', x.level)}"></span>` : ''; };
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + line('{star}', best) + line('{bun}', (q) => q.did.buns) + (on.length > 1 ? line('{gift}', (q) => q.did.gave) : '');
    for (const q of document.querySelectorAll('#table [data-sign]')) signs(q, q.dataset.sign, '', 26);
    chart(o);
    // (Lost: what those who left hungry craved, and how many stalls served that.)
    const left = o.last.left, lost = !two && !s.won; $('why').hidden = !lost;
    if (lost) signs($('why'), [0, 1, 2, 3].map((t) => [t, left.filter((q) => q.craves === t).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t, n]) => `{hungry}{t${t}} ${n}  {arrow}  ${row(`{s${STALLS.findIndex((q) => q.taste === t)}}`, o.stalls.filter((q) => STALLS[q.kind].taste === t).length) || '{no}'}`).join('          '), 'What they craved, and how many stalls served it', 28);
    $('harder').hidden = two || !s.won || s.level > 2; { const next = LEVELS[Math.min(3, s.level + 1)]; signs($('harder'), `${next[0].toUpperCase()}${next.slice(1)} {arrow}`); }
    degrees();
    $('table').querySelectorAll('.who').forEach((td, k) => { td.textContent = on[k] === p ? 'You' : on[k].name; });
    $('over').hidden = false; $('acts').hidden = true;
}

// --- what one looks at ---------------------------------------------------------------------------

const el = (text, cls) => { const d = document.createElement(cls === 'b' ? 'b' : 'div'); signs(d, text, '', 22); if (cls && cls !== 'b') d.className = cls; return d; };
const f1 = (n) => (Math.round(n * 10) / 10).toString();
/** A stall explained: `o` as it stands on the street (then with what its neighbours do), or as it lies on a bench or is offered. */
function about(s, o, stands) {
    const k = STALLS[o.kind], p = s.players[o.owner ?? ui.me], w = stands ? worth(streetOf(s, p).stalls, o, p.charms) : worth([], { ...o, col: 0, side: 0 }, p.charms), rate = Math.round(w.food * 60 / w.every), more = [];
    const a = [el(`${k.name} ${row('{star}', o.level)}`, 'b'), el(`{hungry} +${rate}/s     {t${k.taste}} +${Math.round(rate * w.crave)}/s`), el(k.says[0].toUpperCase() + k.says.slice(1))];
    if (stands) { if (w.row) more.push(`{t${k.taste}}{t${k.taste}} +${20 * w.row * (p.charms.includes('rows') ? 2 : 1)} %`); if (w.helped) more.push(`{t3} +${Math.round(100 * w.helped)} %`); if (w.table) more.push(`{four} \u00D7${TABLE}`); }
    if (more.length) a.push(el(more.join('     '), 'good'));
    if (o.grown) a.push(el(`{arrow} +${Math.round(100 * o.grown)} %`, 'gold'));
    if (stands && o.fed) a.push(el(`{moon} {full} ${o.filled}`, 'gold'));
    if (o.level < 3 && p.i === ui.me) { const have = Math.min(3, owned(s, p).filter((x) => x.o.kind === o.kind && x.o.level === o.level).length); a.push(el(`${row('{have}', have)}${row('{want}', 3 - have)} {arrow} ${row('{star}', o.level + 1)}`)); }
    return a;
}
/** What the pointer rests on, if that has something to say: a few words for what a sign means. */
let hinted = null;
document.addEventListener('pointerover', (e) => { hinted = e.target.closest?.('[data-says]') || null; });
/** The box for it; whether there is one. */
function hint() {
    const at = hinted?.isConnected && hinted.dataset.says ? hinted : null, box = $('tip');
    if (!at) { if (tipped.startsWith('hint ')) { tipped = ''; box.hidden = true; } return false; }
    if (tipped !== `hint ${at.dataset.says}`) { tipped = `hint ${at.dataset.says}`; box.replaceChildren(el(at.dataset.says)); }
    box.hidden = false; const b = at.getBoundingClientRect(), h = box.offsetHeight; box.style.left = Math.max(8, Math.min(innerWidth - 298, b.left)) + 'px'; box.style.top = (b.top - h - 8 > 0 ? b.top - h - 8 : b.bottom + 8) + 'px';
    return true;
}
/** The box beside the pointer: what it is on. */
function tip(s, p) {
    if (!$('start').hidden || hint()) return;
    const box = $('tip'), h = !ui.still && !ui.drags && $('start').hidden && $('charms').hidden && $('over').hidden ? view.what(ui.x, ui.y) : null;
    ui.offer = h && h.offer !== undefined ? h.offer : -1; ui.look = h && h.stall !== undefined ? { by: h.by, at: h.stall } : null;
    canvas.style.cursor = s.phase === NIGHT ? (h && h.ghost !== undefined && p.buns ? 'pointer' : 'default') : h && (h.offer >= 0 || (h.bench >= 0 && p.bench[h.bench]) || (h.stall !== undefined && h.by === ui.me)) ? 'pointer' : 'default';
    const o = h && (h.offer !== undefined ? p.offers[h.offer] >= 0 && { kind: p.offers[h.offer], level: 1 } : h.bench !== undefined ? p.bench[h.bench] : h.stall !== undefined ? lies(s, s.players[h.by], h.stall) : null), guest = h && (h.guest || (h.ghost !== undefined && s.phase === NIGHT ? streetOf(s, p).guests.find((q) => q.id === h.ghost) : null));
    // (What is chosen has its buttons there.)
    if ((!o && !guest) || (ui.from >= 0 && (h.bench === ui.from || (h.stall === ui.from && h.by === ui.me)))) { box.hidden = true; tipped = ''; return; }
    const key = JSON.stringify([h.offer, h.bench, h.stall, h.by, guest && [guest.kind, guest.craves, guest.stranger], o, s.night, s.phase]) + streetOf(s, p).stalls.length;
    if (key !== tipped) {
        tipped = key;
        if (guest) { const k = GUESTS[guest.kind]; box.replaceChildren(el(k.name, 'b'), el(`{t${guest.craves}} \u00D72     ${Math.round(k.need * hunger(s.night, s.level))} {arrow} {full}     {dark} \u2212${k.out}`.replace('{t-1} \u00D72', '?')), el(k.says[0].toUpperCase() + k.says.slice(1)), ...(guest.stranger ? [el('{full} {arrow} +1 {coin}', 'gold')] : []), ...(guest.party ? [el(`{gong} \u00D7${f1(STROKES[guest.party - 1])}     {full}{full}{full} {arrow} ${s.night >= NIGHTS ? `+${PARTY_POINTS}` : `+${PARTY_PAYS[guest.party - 1]} {coin}`}`, 'gold')] : [])); }
        else box.replaceChildren(...about(s, o, h.stall !== undefined));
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
        if (me().gave === s.night && !returns(s, me(), q.i, lies(s, me(), from))) say('{gift} 1 / {moon} {no}', 480, false, 'One present a day'); else if (!takesIn(s, q, lies(s, me(), from))) say(`{gift} ${q.name} {no}`, 480, false, `${q.name} has no room on the bench`); else tell(OPS.GIVE, there.by, from);
        choose(-1); return true;
    }
    return false;
}
canvas.addEventListener('pointerdown', (e) => {
    where(e);
    if (e.button || !live()) return;
    const s = st(), p = me(), h = view.what(ui.x, ui.y);
    if (s.phase === NIGHT) { const q = h && h.ghost !== undefined ? h : view.nearest(ui.x, ui.y); if (q) { if (p.buns) tell(OPS.BUN, q.ghost); else say('{bun} 0'); } return; }
    if (!mayAct()) return;
    if (h && h.offer !== undefined) { choose(-1); brought = { x: e.clientX, y: e.clientY }; buy(h.offer); return; }
    const mine = ui.over >= 0 && lies(s, p, ui.over);
    // (What is in hand already can be dragged as well; a mere click on it puts it down.)
    const held = ui.from >= 0 && ui.over === ui.from;
    // (On another of one's own: a click changes the two over, but one may also drag that one away.)
    if (ui.from >= 0 && !held && !mine) { if (!drop()) choose(-1); return; }
    if (mine) down = { at: ui.over, x: e.clientX, y: e.clientY, held, swaps: ui.from >= 0 && !held };
});
canvas.addEventListener('pointerup', (e) => {
    where(e); const was = down; down = null;
    // (Let go before the table has answered that it is bought.)
    if (brought) { if (Math.hypot(e.clientX - brought.x, e.clientY - brought.y) > 9) brought.to = ui.over; else brought.to = -1; return; }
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
/** What is being bought: where the pointer took it, and `to`: where it was let go, or -1 if it was a mere click. */
let brought = null;
function buy(k) {
    const s = st(), p = me(), kind = p.offers[k];
    if (kind === undefined || kind < 0) return;
    const why = whyNot(s, p, kind); if (why) { say(p.coins < STALLS[kind].cost ? `{s${kind}} ${STALLS[kind].cost} {coin}     ${p.coins} {coin} {no}` : `${p.bench.filter(Boolean).map((o) => `{s${o.kind}}`).join('')} {no}`, 480, false, why); brought = null; return; }
    tell(OPS.BUY, k);
}
const press = { fresh: () => tell(OPS.FRESH), hold: () => tell(OPS.HOLD), place: () => tell(OPS.PLACE), gong: () => tell(OPS.GONG, 0, strokes(st(), me().street) + 1), ungong: () => tell(OPS.GONG, 1), done: () => { const s = st(), p = me(), free = p.places - placed(s, p).length, waits = p.bench.filter(Boolean).length, could = waits || p.offers.some((k) => k >= 0 && !whyNot(s, p, k)); if (!p.done && could && free > 0 && $('done').dataset.warned !== `${s.runs} ${s.night}`) { $('done').dataset.warned = `${s.runs} ${s.night}`; shown = ''; say(`${row('{plot}', free)}  ?  ${waits ? p.bench.filter(Boolean).map((o) => `{s${o.kind}}`).join('') : `${p.coins} {coin}`}`, 700, false, `Room for ${plural(free, 'stall')} more. Press again to open anyway`); return; } choose(-1); tell(OPS.DONE); }, sell: () => { tell(OPS.SELL, ui.from); choose(-1); }, order: () => { const o = lies(st(), me(), ui.from), was = me().order; if (!o) return; tell(OPS.ORDER, o.kind); choose(-1); say(was === o.kind ? 'The order is taken back' : `${STALLS[o.kind].name} will be in your market tomorrow${was >= 0 ? `, and ${STALLS[was].name} not: one order a day` : ''}. You pay for it then`); } };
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
const STILL = 'You are still at the table';
const shows = [];
$('out').addEventListener('click', () => { if (room) { kept.mode = st().mode; kept.level = st().level; for (const f of shows) f(); } menu(room && room.where !== 'here' ? STILL : ''); $('start').hidden = false; $('resume').hidden = !room; });
$('back').addEventListener('click', () => { const there = room && room.where !== 'here'; menu(there ? STILL : ''); $('resume').hidden = !there; $('over').hidden = true; $('start').hidden = false; });
$('resume').addEventListener('click', () => { $('start').hidden = true; if (st().phase === OVER) $('over').hidden = false; else $('acts').hidden = false; });
addEventListener('resize', () => { view.size(); choose(-1); });
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); $('mates').hidden = kept.mode !== TOGETHER; };
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where; menu('');

/** How hungry the guests are to be, with the marks one has for each: to the end, with half of the lanterns, with all. */
function degrees() {
    const got = kept.book?.marks || [0, 0, 0, 0];
    document.querySelectorAll('[data-set^="level="]').forEach((b, k) => { signs(b, `${LEVELS[k][0].toUpperCase()}${LEVELS[k].slice(1)}${got[k] ? ` ${row('{star}', got[k])}` : ''}`, got[k] ? ['To the end', 'With half of the lanterns', 'With every lantern'][got[k] - 1] : ''); });
}
degrees();
/** Behind the first page two computers hold a festival. */
const show = () => createState(1 + Math.floor(Math.random() * 1e9), [null, { computer: true, name: 'Ama' }, null, { computer: true, name: 'Oren' }]);
let waiting = show();
function frame() {
    requestAnimationFrame(frame);
    if (!live() || !$('start').hidden) hint();
    if (!room) { if (page.running) { tick(waiting); if (waiting.phase === OVER) waiting = show(); } view.draw(waiting, { ...ui, me: -1, points: [] }); return; }
    if (page.running) { room.frame(held()); news(); }
    if (live()) view.draw(st(), ui);
}
for (const q of document.querySelectorAll('#start [data-sign]')) signs(q, q.dataset.sign, q.dataset.says, 30);
signs($('how'), '{t3} {g0} {arrow} {s9} {arrow} {f0} {coin}          {h0} {arrow} {dark}', 'Feed the ghosts before they reach the other gate. A hungry one blows out a lantern', 54);
document.querySelectorAll('[data-set^="mode="]').forEach((b, k) => { b.dataset.says = ['One street for all', 'A street each, the same guests', 'Two streets, two on each', 'People on one street, computers on the other'][k]; });
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.supper = page; requestAnimationFrame(frame);
export { SHARED, copies };
