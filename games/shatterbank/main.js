// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { TILES, HOLES, CARRY, SHIFT, SMASH, MIRROR, GUARDS, act, copy, reach, near, growth, gain, force, ground, WAGERS } from "./floor.js";
import { createSound, SOUNDS } from "./sound.js";
import { slider } from "/lib/together/sound.js";
import { PLAY, MATES, RINGS, STEP, GIFTS, OVER, OPS, GIFT, BELLS, ON_FLOOR, MARKS, reached, COMES, TURN, createState, follow, lies, without } from "./rules.js";
import { game, shutters, mayRaise, RAISE, MORE, MODES, TOGETHER, WITHOUT, ANSWER, houseOf, seatOf, everybody, others, ready } from "./game.js";
import { createView } from "./view.js";
import { portrait, reachOf, course } from "./cards.js";
import { put, explains, FLOORS, GUARD, WAGER } from "./signs.js";
import { createTale } from "./tale.js";
import { PORT } from "./port.js";
import { Room, join } from "/lib/together/room.js";
import { Talk, WORDS } from "/lib/together/talk.js";
import { Comings, list } from "/lib/together/comings.js";
import { played, watchMoves } from "/lib/together/still.js";
import { wishes, firstOf, Asking } from "/lib/together/again.js";
import { tally, CHANCE } from "/lib/together/votes.js";

const $ = (id) => document.getElementById(id), canvas = $('floor'), view = createView(canvas);
const kept = { partners: 1, wit: 60, mode: TOGETHER, loud: 0.7, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('shatterbank') || '{}') };
const keep = () => localStorage.setItem('shatterbank', JSON.stringify(kept));
const sound = createSound(kept.loud); for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => sound.begin(), true);
$('table-says').after(slider(kept.loud, (v) => { kept.loud = v; sound.loud(v); keep(); }, () => sound.play('pile', SOUNDS.pile, { g: 0.4 })));
const ui = { me: 0, tile: -1, from: -1, half: false, x: undefined, y: undefined, still: true, look: null, trial: null, hint: null, points: [], /* What the others in this house have picked up, [{ by, from, to }]. */ hands: [], they: null, word: (i) => (talk && housemate(i) && WORDS[talk.word(i)]) || '' };
let talk = null, comings = null, asks = null, room = null, run = -1, seen = 0, shown = '', quiet = 0, arrived = false, wished = '', drag = -1;
/** What somebody else has done last: who, on which tiles, and when. */
let touched = { by: -1, tiles: [], at: -1e9 };
/** What one had in hand when somebody else took it: a click that was still meant for it is not to pick up something else. */
let lost = null;
const lately = (t, ms) => touched.tiles.includes(t) && performance.now() - touched.at < ms && house().players[touched.by].name;
export const page = { ui, view, running: true, begin, step, /** As for somebody who has never smashed a pile, for tests. */ forget() { kept.smashed = 0; }, get state() { return room && house(); }, get room() { return room; } };

/** The night of one's own house, and whether person i is in it. */
const house = () => houseOf(room.state, ui.me), housemate = (i) => room.state.at[i] === room.state.at[ui.me] && !seatOf(room.state, i).computer;
const me = () => house().players[ui.me], tell = (...bytes) => room.say(bytes), live = () => room && (room.where === 'here' || room.seated), mayAct = () => live() && house().phase === PLAY && me().on;
function say(text, frames = 420) { put($('say'), text); quiet = frames; }
/** The first move, shown by a hand: a pile that can be laid onto another, or else as far off as it goes. */
function firstMove(s) {
    const f = s.floor, all = f.gold.flatMap((n, from) => (n ? reach(f, CARRY, from).map((to) => ({ from, to, good: (f.gold[to] ? 100 : 0) + near(from, to) * 10 + n })) : []));
    return all.sort((a, b) => b.good - a.good)[0] || null;
}

/** And once, at a later bell, for somebody who has never done it: a pile smashed into the guard beside it. */
function firstSmash(s) {
    if (kept.smashed || s.bell > 4 || me().hands < 1) return null;
    const f = s.floor, all = f.guards.flatMap((o) => f.gold.flatMap((n, from) => (growth(n) && near(from, o.at) === 1 ? [{ from, to: o.at, n, smash: gain(o.kind, n) }] : [])));
    return all.sort((a, b) => a.n - b.n)[0] || null;
}

// --- looking ahead -------------------------------------------------------------------------------
// One question at a time is with the worker, and only the newest waits behind it.

const ahead = new Worker('/app/ahead_worker.js');
let asked = '', known = '', busy = false, after = null, wants = null;
const next = () => { const f = wants || after; if (f === wants) wants = null; else after = null; busy = !!f; if (f) f(); };
const keyOf = (s, f) => JSON.stringify([s.runs, s.bell, s.luck, s.players.map((p) => p.on && played(p) && !p.done && p.hands), f.gold, f.cracks, f.guards, f.aim, s.held]);
const plain = (s, held = s.held) => ({ held: [...held], bell: s.bell, luck: s.luck, wit: s.wit, players: s.players.map(({ i, on, computer, away, done, hands }) => ({ i, on, computer, away, done, hands })) });
function lookAhead(s) {
    const f = ui.trial || s.floor, key = keyOf(s, f);
    if (key === asked) return;
    asked = key; if (known !== key) ui.look = null;
    const held = ui.trial ? follow(s.held, trying.words) : s.held;
    after = () => ahead.postMessage({ key, s: plain(s, held), floor: copy(f) });
    if (!busy) next();
}
ahead.onmessage = ({ data }) => {
    busy = false;
    if (data.hint) hinted(data); else if (data.key === asked) { known = data.key; ui.look = data; }
    next();
};
function hint() {
    if (!mayAct()) return;
    const s = house();
    if (!me().hands) { say(SPENT); return; }
    // Pressed once it only points: the next press on the same floor says what the computer would do. What follows is what it had thought of then, and not something new, so that what it says comes true.
    const lie = same_(s.floor);
    const at = (o) => o && o.lie === lie && o.hands === me().hands && o.bell === s.bell && o.words.length;
    if (at(hinting?.was)) hinting = hinting.was;
    if (at(hinting)) { if (hinting.pointed) shows(); else points(); return; }
    const key = keyOf(s, s.floor), say1 = { key, s: plain(s), floor: copy(s.floor), hint: me().hands };
    say('Looking\u2026'); wants = () => ahead.postMessage(say1); if (!busy) next();
}
const SPENT = '{hand} 0   {undo}?';
const same_ = (f) => JSON.stringify([f.gold, f.cracks, f.guards]);
/** What the hint has thought of: `words`, still to be done from where the floor lies as `lie` says, with so many hands left. */
let hinting = null;
function hinted({ key, hint: words, then, now }) {
    if (!mayAct() || key !== keyOf(house(), house().floor)) return;
    const [first] = words, s = house(), f = s.floor;
    ui.from = -1;
    hinting = first ? { lie: same_(f), hands: me().hands, bell: s.bell, words, then, now } : null;
    if (first) { points(); return; }
    ui.hint = null; ui.nudge = -1; say('{hint} {ok} {ring}');
}
/** Only what to think about: which pile or guard, and what is wrong with it. */
function points() {
    const [first] = hinting.words, f = house().floor;
    hinting.pointed = true;
    const [deed, from, to] = first, n = f.gold[from], o = f.guards.find((g) => g.at === (deed === SHIFT ? from : to)), after = ui.look?.after;
    // (What a partner is about to move is not there afterwards either, and nobody has stolen it.)
    const theirs = ui.look?.mates?.some((m) => m.words.some((w) => w.from === from));
    ui.from = -1; ui.hint = null; ui.nudge = from;
    say(`{hint} ${deed === SHIFT ? `{${GUARD[o.kind]}} {to} ?` : deed === SMASH ? `{pile}${n} {to} {hits} ?` : `{pile}${n}${after && after.cracks[from] >= HOLES ? ' {to} {hole}' : after && !theirs && after.gold[from] < n ? ' {to} {stolen}' : ' {to} ?'}`}`, 900);
}
/** The next of the moves the hint has thought of. */
function shows() {
    const { words, then, now } = hinting, [first] = words, f = house().floor;
    ui.from = -1; ui.nudge = -1; ui.hint = first;
    { const g = copy(f); act(g, ...first); hinting = { lie: same_(g), hands: me().hands - 1, bell: hinting.bell, words: words.slice(1), then, now, was: hinting }; }
    // All of it, one thing after the other, and what each is for: gold that goes into a guard is gone, and the guard is stronger from then on.
    const g = copy(f), steps = words.map(([deed, from, to, half]) => {
        const o = g.guards.find((q) => q.at === (deed === SHIFT ? from : to)), n = half ? g.gold[from] >> 1 : g.gold[from], on = g.gold[to];
        act(g, deed, from, to, half);
        return deed === CARRY ? `${half ? '\u00BD ' : ''}{pile}${n}${on ? ` {to} {pile}${on}` : ' {to}'}` : deed === SHIFT ? `{${GUARD[o.kind]}} {to}` : `{pile}${n} {smash} {${GUARD[o.kind]}} {hits}+${gain(o.kind, n)}`;
    });
    ui.then = words.slice(1).filter((w) => w[0] === SMASH);
    const why = then > now || words.some((w) => w[0] === SMASH) ? `{ring} ${now} {to} ${then}` : 'for later';
    say(`{hint} ${steps.slice(0, 3).join('     ')}${steps.length > 3 ? '  \u2026' : ''}    ${why}`, 900);
}

// --- the table -----------------------------------------------------------------------------------

export function begin({ partners = kept.partners, wit = kept.wit, mode = kept.mode, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(OPS.RUN, partners, wit, mode);
    enter();
}
const isTile = (t) => Number.isInteger(t) && t >= 0 && t < TILES;
/** Somebody points at a tile, or from one to another. It stays until something is done there, or the bell. */
function pointed(by, { tile = -1, from = -1 } = {}) {
    if (!isTile(tile) || !housemate(by)) return;
    ui.points = ui.points.filter((o) => o.by !== by); ui.points.push({ by, tile, from: isTile(from) ? from : -1, at: performance.now() });
}
/** "Take that back" means what whoever says it has just pointed at, or else the last thing somebody else in the house did: it is ringed for all, and named. */
function backWhat(seat, word, at) {
    if (at && word === 'back' && live() && house().phase === PLAY && housemate(seat)) { pointed(seat, at); say(`${seat === ui.me ? 'You' : house().players[seat].name}: {undo}?`, 700); return; }
    const s = live() && house(), e = word === 'back' && s && s.phase === PLAY && housemate(seat) && s.back.findLast((o) => o.by !== seat && !s.players[o.by].computer); if (!e) return;
    const [deed, from, to] = e.words; pointed(seat, { tile: to, from });
    say(`${seat === ui.me ? 'You' : s.players[seat].name} {to} ${e.by === ui.me ? 'you' : s.players[e.by].name}: {undo}${deed === SMASH ? ' {smash}' : ''}?`, 700);
}
/** Each shows the others what they have picked up and where they would put it. */
function hands(s) {
    if (!talk) { ui.hands = []; return; }
    talk.hold(s.phase === PLAY && ui.from >= 0 ? { from: ui.from, to: ui.trial ? trying.words[2] : -1 } : null);
    ui.hands = s.phase !== PLAY ? [] : s.players.flatMap((p) => { const o = p.on && p.i !== ui.me && housemate(p.i) && talk.held(p.i); return o && isTile(o.from) ? [{ by: p.i, from: o.from, to: isTile(o.to) ? o.to : -1 }] : []; });
}
function hush() { if (talk) talk.close(); talk = comings = asks = null; ui.hands = []; $('talk').replaceChildren(); ui.points = []; ui.they = ui.look = ui.trial = ui.hint = null; ui.nudge = -1; watch_(false); }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { onpoint: pointed, note: say, onsaid: backWhat, how: '' }); comings = new Comings({ goesOn: true, plays: true, without: (seat) => tell(WITHOUT, seat) }); asks = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(asks.box, comings.box, talk.bar); }
    ui.me = room.seat; ui.from = -1; run = -1; say('');
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
const GOES_ON = 'The table is gone. {pc} plays the others';
async function sit() {
    if (room && room.where !== 'here') { const over = room.seated && house().phase === OVER; hush(); room.close(); room = null; $('resume').hidden = $('gifts').hidden = true; menu(over ? 'You have left the table' : 'You have left the table. {pc} plays for you'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where?'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('gifts').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
$('where').dataset.says += `. Another port than ${PORT} goes behind it: 10.1.0.8:${PORT + 1}`;
function menu(text) { put($('table-says'), text); $('join').textContent = room && room.where !== 'here' ? 'Leave' : 'Join'; const all = room && room.where !== 'here' && room.seated ? everybody(room.state) : [], first = all.length > 1 && firstOf(room.state, all);
    // (With nobody else at the table there is nobody to ask; and to agree is another thing than to ask.)
    const over = live() && house().phase === OVER, going = live() && !over; $('resume').textContent = over ? 'Back' : 'Go on'; $('resume').classList.toggle('first', going);
    $('go').textContent = all.length < 2 ? (going ? 'New' : 'Start') : me().next && house().phase !== OVER ? 'Not a new night' : first && first !== me() ? `${first.name}: new night?` : 'New night?'; }
/** Whether this person has moved: whoever does not for long can be gone on without. */
const stirs = watchMoves(), held = () => (stirs() ? 1 : 0);
function step() { room.once(held()); news(); }

/** Against whom one plays and what for, or '' when all are in one house. */
const duel = (g, at) => (g.houses.length < 2 ? '' : `You against ${list(g.houses[1 - at].players.filter((o) => o.on).map((o) => o.name))}   {dawn} most {coin} wins`);
/** What this person is to be told in words, and what the page's own parts show. */
function news() {
    if (!live()) return;
    const g = room.state, s = house(), p = me(), at = g.at[ui.me];
    // Whoever comes to an empty table begins a night there; with others one goes along.
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) tell(OPS.RUN, kept.partners, kept.wit, kept.mode); else say([`You ${s.phase === PLAY ? `{hand}${p.hands}` : '{slow} {ring}'}`, duel(g, at)].filter(Boolean).join('   '), 900); }
    if (s.runs !== run) { seen = run < 0 && room.where !== 'here' ? s.events.at(-1)?.id || 0 : 0; run = s.runs; shown = ''; ui.from = -1; ui.hint = null; ui.nudge = -1; watch_(false); view.fresh(seen); $('over').hidden = true; $('acts').hidden = false; }
    ui.they = others(g, at);
    const all = everybody(g), first = firstOf(g, all), what = (next) => `a new night, ${MODES[next[2]].name.toLowerCase()}`;
    asks?.look(g, all, p, s.phase === OVER, what, (o) => houseOf(g, o.i).phase === OVER);
    const wish = s.phase !== OVER ? '' : wishes(first, p, list(all.filter((o) => !o.next && !o.away).map((o) => o.name)), first && what(first.next));
    if (wish !== wished) { wished = wish; $('waits').textContent = wish; }
    for (const e of s.events) {
        if (e.id <= seen) continue;
        seen = e.id; sound.hear(e, s, ui.me);
        if (e.what === 'deed' || e.what === 'undo') { ui.hint = null; ui.nudge = -1; if ((e.what === 'undo' || e.p === ui.me) && ui.from >= 0 && !s.floor.gold[ui.from] && !s.floor.guards.some((g) => g.at === ui.from)) ui.from = -1; }
        if (e.what === 'deed' && e.p === ui.me) { ui.lesson = null; if (e.deed === SMASH && !kept.smashed) { kept.smashed = 1; keep(); } }
        // (Who has moved the pile that is shown may have been a partner.)
        if (e.what === 'deed' && ui.lesson && [e.from, e.to].some((t) => t === ui.lesson.from || t === ui.lesson.to)) ui.lesson = null;
        if (e.what === 'deed') { ui.points = ui.points.filter((o) => ![e.from, e.to].some((t) => t === o.tile || t === o.from)); if (e.p !== ui.me) touched = { by: e.p, tiles: [e.from, e.to], at: performance.now() }; }
        // (What one had chosen, as somebody else has just changed it, is to be looked at again.)
        if (e.what === 'deed' && e.p !== ui.me && ui.from >= 0 && [e.from, e.to].includes(ui.from)) { const was = s.back.at(-1); lost = { floor: was && was.by === e.p ? was.floor : s.floor, from: ui.from, half: ui.half, at: performance.now(), by: e.p }; ui.from = -1; say(`${s.players[e.p].name} moved it`); }
        if (e.what === 'again' && e.p === ui.me) say(`{ring} {coin} ${e.then} {to} ${e.now}   Ring again?`, 900);
        if (e.what === 'moved' && e.p === ui.me) say(`${s.players[touched.by]?.name || 'Somebody'} was quicker`);
        if (e.what === 'late' && e.p === ui.me) say(`{undo} {no} ${s.players[e.by].name} built on it`);
        if (e.what === 'together') say(`Both from {ring}1   ${duel(g, at)}`, 1100);
        if (e.what === 'quiet') {
            ui.from = -1; ui.hint = null; ui.nudge = -1;
            // (What fell through the floor at the last bell, and where it went; and the Toll.)
            const n = s.bell > 1 && s.last ? s.last.lost : 0, rolled = ui.they ? Math.floor(n / 2) : 0;
            ui.lesson = !p.on ? null : s.bell === 1 ? firstMove(s) : firstSmash(s);
            const told = [s.bell === 1 && duel(g, at), n > 0 && `{coin}${n} {to} {hole}${rolled ? `  {roll}${rolled} {to} ${list(ui.they.names)}` : ''}`, s.bell % ON_FLOOR === 0 && '{toll} {to} whole {pile}'].filter(Boolean).join('     ');
            if (told) say(told, 900);
        }
        if (e.what === 'bell') { ui.from = -1; ui.hint = null; ui.nudge = -1; ui.points = []; say(''); }
        if (e.what === 'rolls' && ui.they) say(`${list(ui.they.names)} {hole}  {roll} +${e.n} {to} you${e.late ? '' : ' {ring}'}`, 600);
        if (e.what === 'rolled') say(`{roll} +${e.n}`, 600);
        if (e.what === 'gift') { const { heavy, most } = ground(s.floor); say(`${GIFT[e.k].name} {ok}     {${FLOORS[s.floor.ground || 0]}}  >${heavy} {crack}  >${most} {hole}`, 900); }
        if (e.what === 'raised') say(`${e.own ? (e.p === ui.me ? 'You' : s.players[e.p].name) : list(ui.they ? ui.they.names : [])}: {cup}${e.prize - MORE} {to} ${e.prize}  {${FLOORS[e.ground]}}`, 700);
        if (e.what === 'theirs' && ui.they) say(`${list(ui.they.names)}: ${GIFT[e.k].name}`, 500);
    }
    if (s.phase === RINGS) sound.bell(s, s.t / STEP);
    if (s.phase === PLAY || s.phase === MATES) { trying(s); lookAhead(s); }
    hands(s); holding(s);
    // (Of the people in the other house only those are waited for who are wanted for a new night.)
    if (room.where !== 'here') { comings.look(g.at.map((h, i) => ({ ...seatOf(g, i), done: s.phase === OVER ? !!seatOf(g, i).next : (h !== at ? s.phase !== GIFTS || !s.waits || (houseOf(g, i).phase === GIFTS && !!houseOf(g, i).waits) : ready(g, i)) })), ui.me, s.phase === PLAY || s.phase === GIFTS || s.phase === OVER); talk.among(comings.others); }
    if (quiet && !--quiet) put($('say'), '');
    // (What would fall at this very bell is said on the button that rings it.)
    document.body.classList.toggle('ended', s.phase === OVER);
    const falls = s.phase === PLAY && !p.done && ui.look ? ui.look.after.lost : 0;
    const mine = s.phase === PLAY && !!without(s, p), now = JSON.stringify([falls, s.phase, p.done, mine, p.hands, s.bell, s.waits, s.gifts, s.phase === GIFTS && ui.they && ui.they.bell, s.players.map((o) => o.gift), s.phase === OVER && ui.they && [ui.they.bell, ui.they.over, g.counted, s.sum, ui.they.sum]]);
    peeks(s);
    // (Whoever looks on when both nights end reads there who has won, and is taken back by it.)
    if (watching) { const text = 'Back'; if (s.phase === OVER && ui.they.ended && !ended) { watch_(false); return; } put($('enough'), text); if (shutters(g, at)) watch_(false); }
    if (watching && (s.phase === RINGS || (s.phase === GIFTS && s.waits !== COMES))) watch_(false);
    // (A new night, wanted by all, begins on the floor and not behind the menu.)
    if (night !== s.runs) { if (night >= 0 && room.where !== 'here' && !$('start').hidden) $('resume').click(); night = s.runs; }
    if (now === shown) return;
    shown = now;
    const play = s.phase === PLAY;
    const rings = s.phase === RINGS, waits = rings && p.done && s.players.some((o) => o.on && !o.computer && !o.away && !o.done);
    $('done').disabled = !play && !rings; $('hint').disabled = !play; $('undo').disabled = !mine;
    put($('done'), s.phase === MATES ? '{pc} \u2026' : rings ? (waits ? '{fast} ?' : '{fast}') : !play ? '{ring_dark}' : p.done ? 'Wait' : falls ? `{ring_dark} Ring  {hole} ${falls}` : '{ring_dark} Ring'); $('done').dataset.says = rings ? (waits ? 'Quicker, if all press it' : 'Quicker') : p.done ? 'You are not done after all' : falls ? `${falls} gold will fall through the floor` : ''; $('done').classList.toggle('on', p.done); $('done').classList.toggle('falls', falls > 0);
    $('gifts').hidden = s.phase !== GIFTS || watching;
    if (s.phase === GIFTS) gifts(s, all.filter((o) => g.at[o.i] === at).length);
    if (s.phase === OVER) finish(s);
}
/** What the floor would be if one clicked now, so that one sees what comes of it. */
function trying(s) {
    const f = s.floor, on = !ui.still && view.buttonAt(ui.x, ui.y), w = mayAct() && me().hands && ui.from >= 0 && !ui.still && !(on && on.to === undefined) ? meantBy(f, on ? on.to : ui.tile) : null, key = w && w.join() + keyOf(s, f);
    if (!w) { ui.trial = null; trying.key = ''; return; }
    if (key === trying.key) return;
    trying.key = key; trying.words = w; const g = copy(f); ui.trial = act(g, ...w) ? g : null;
}
/** What a click on tile t would do with what is chosen: [deed, from, to, half], or null. */
function meantBy(f, t, { from, half } = ui) {
    if (t < 0 || t === from) return null;
    if (f.gold[from]) {
        if (near(from, t) === 1 && f.guards.some((o) => o.at === t) && growth(f.gold[from]) && !half) return [SMASH, from, t, 0];
        return reach(f, CARRY, from).includes(t) ? [CARRY, from, t, half ? 1 : 0] : null;
    }
    return f.guards.some((o) => o.at === from) && reach(f, SHIFT, from).includes(t) ? [SHIFT, from, t, 0] : null;
}
function gifts(s, many) {
    const there = s.players.filter((p) => p.on && !p.computer && !p.away), vote = tally(there.map((p) => p.gift));
    // (Against another house one meets it here: whoever has less gold takes first, the other of what is left.)
    const they = ui.they && s.meets ? list(ui.they.names) : '', gold = they && [room.state.houses[1 - room.state.at[ui.me]].last?.sum ?? 0, s.last.sum];
    put($('what'), s.waits === COMES ? `{slow} ${they} {ring}${ui.they.bell}` : s.waits === TURN ? `{slow} ${they}` : 'Choose one');
    // (Whose turn it is: the poorer house first.)
    $('turn').dataset.says = 'The poorer house takes first, the other one of what is left';
    $('turn').hidden = !they || s.waits === COMES; if (they) put($('turn'), s.waits !== TURN && s.taken >= 0 ? `${they}: ${GIFT[s.taken].name} {ok}` : gold[0] < gold[1] || s.waits === TURN ? `1. ${they} {coin}${gold[0]}     2. You {coin}${gold[1]}` : `1. You {coin}${gold[1]}     2. ${they} {coin}${gold[0]}`);
    $('see').hidden = !they || s.waits !== COMES; put($('see'), `{eye} ${they}`); $('see').dataset.says = 'Look in on them';
    // How the wager of this floor went: known once both have come here.
    const w = s.wagered; $('bet').hidden = !they || !w || w.theirs === null;
    if (w) { put($('bet'), `{${WAGER[w.kind]}}  You ${w.mine} : ${w.theirs} ${they}   {cup} {to} ${w.prize ? `${w.mine === w.theirs ? 'each' : 'You'} +${w.prize}` : they}`); $('bet').dataset.says = `The wager: ${WAGERS[w.kind].name}`; }
    $('vote').hidden = many < 2 || !!s.waits; $('toss').hidden = !vote?.tied || !!s.waits;
    put($('toss'), '{die}');
    const slow = list(there.filter((p) => p.gift < 0 && p.i !== ui.me).map((p) => p.name));
    put($('vote'), vote?.tied ? 'Even: change, or {die}' : me().gift >= 0 && slow ? `{slow} ${slow}` : '');
    const floor = Math.floor(s.bell / ON_FLOOR);
    put($('gone'), `{${FLOORS[floor - 1]}} {to} {${FLOORS[Math.min(2, floor)]}}`); $('gone').dataset.says = 'To a floor without a crack: all gold and guards come along';
    put($('left'), `{coin} ${s.last.sum}`);
    put($('have'), s.floor.guards.map((o) => `{${GUARD[o.kind]}} ${o.kind === MIRROR ? `+${1 + o.grown}` : force(s.floor, o)}`).join('     ')); $('have').dataset.says = 'Your guards, and how hard they hit';
    // (The cards stay the same ones while people point: a new one would lose the click that is on its way.)
    const cards = $('gift-list'), key = JSON.stringify([s.runs, s.bell, s.gifts]);
    if (cards.dataset.key !== key) {
        cards.dataset.key = key;
        cards.replaceChildren(...s.gifts.map((k, n) => {
            const b = document.createElement('button'), o = GIFT[k];
            b.className = 'gift'; b.innerHTML = '<canvas></canvas><strong></strong><span></span><em></em><small></small>';
            portrait(b.children[0], o); b.children[1].textContent = o.name.replace(/^An? /, '').replace(/^./, (c) => c.toUpperCase());
            put(b.children[2], o.kind === undefined ? (o.id === 'gold' ? '{coin} +15' : 'all {hits} +1') : ['1 {sneak} {hits}1', 'all {sneak} {hits}2', 'all {sneak} {slow}', '{hits} +1'][o.kind]);
            if (o.kind !== undefined) { const c = document.createElement('canvas'); c.className = 'reach'; reachOf(c, o.kind); b.children[3].append(c); }
            b.dataset.says = o.kind === undefined ? o.says[0].toUpperCase() + o.says.slice(1) : `It ${GUARDS[o.kind].says}`.replace('It thieves', 'Thieves').replace('It guards', 'Guards');
            b.addEventListener('click', () => tell(OPS.GIFT, n));
            return b;
        }));
    }
    s.gifts.forEach((_, n) => {
        cards.children[n].children[4].textContent = s.players.filter((p) => p.on && !p.computer && p.gift === n).map((p) => (p.i === ui.me ? 'You' : p.name)).join(', ');
        cards.children[n].classList.toggle('on', s.players[ui.me].gift === n); cards.children[n].disabled = !!s.waits;
    });
}
$('toss').addEventListener('click', () => tell(OPS.GIFT, CHANCE));
function finish(s) {
    const on = s.players.filter((p) => p.on), { before } = me();
    kept.book = me().book; keep(); say('');

    $('sum').textContent = s.sum;
    const marks = MARKS[on.length], got = reached(on.length, s.sum);
    put($('marks'), marks.map((n, k) => `${k < got ? '{marked}' : '{mark}'} ${n}`).join('     ')); $('marks').dataset.says = got === 3 ? 'All three marks of a night' : `${marks[got] - s.sum} more gold to the next mark`;
    put($('than'), !before ? '' : s.sum > before ? `{best} ${before} {to} ${s.sum}` : `{best} ${before}`); $('than').dataset.says = 'The best night with as many players';
    // (Of the other house only once both have ended.)
    const { they } = ui, duels = me().book?.duels, other = they?.ended ? room.state.houses[1 - room.state.at[ui.me]] : null, all = other ? [...on, ...other.players.filter((p) => p.on)] : on;
    const row = (label, f) => `<tr><th data-put="${label[0]}" data-says="${label[1]}"></th>${all.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${all.map((_, k) => `<td class="who${k < on.length ? '' : ' them'}"></td>`).join('')}</tr>` + row(['{hand}', 'Things done'], (p) => p.did.deeds) + row(['{coin}{to}{hits}', 'Gold smashed into guards'], (p) => p.did.smashed) + row(['{smash}', 'Most gold at one blow'], (p) => p.did.most);
    for (const th of $('table').querySelectorAll('[data-put]')) put(th, th.dataset.put, 20);
    document.querySelectorAll('.who').forEach((td, k) => { td.textContent = [...(all[k].past || []), all[k] === me() ? 'you' : all[k].name].filter(Boolean).join(', then ').replace(/^you$/, 'You'); });
    course($('course'), s.sums, { marks, they: other && other.sums, names: ui.they ? list(ui.they.names) : '', bells: BELLS, floor: ON_FLOOR, wide: Math.min(640, view.aside() - 48) });
    // Against another house: who has more, once both have come to the end.
    // (The curve ends before it: the last wager is paid after the last bell.)
    const bet = other && s.won && s.wagered?.prize || 0, more = [s.late && `{roll}+${s.late}`, bet && `{cup}+${bet}`].filter(Boolean);
    put($('won'), (s.won ? '{dawn}' : `{ring}${s.bell}  {coin}0`) + (more.length ? `  ${s.won ? `{coin}${s.sum - s.late - bet}  ` : ''}${more.join('  ')}` : '')); $('won').dataset.says = s.won ? `Dawn, after ${BELLS} bells${more.length ? ': with what rolled in and the last wager' : ''}` : `All the gold was gone at bell ${s.bell}`;
    // What went from one house to the other is the story of such a night.
    const went = (got) => got.map(([bell, n]) => `${n} {ring}${bell}`).join('   ');
    $('against').hidden = !they; if (they) { put($('than'), !other ? '' : [other.got.length && `{roll} {to} ${list(they.names)}  ${went(other.got)}`, s.got.length && `{roll} {to} You  ${went(s.got)}`].filter(Boolean).join('\n')); $('than').dataset.says = 'Gold that rolled from one house to the other, and at which bell'; }
    if (they) put($('against'), !they.ended ? `{slow} ${list(they.names)} {ring}${they.bell}` : (s.sum >= they.sum ? `${s.sum > they.sum ? '{cup} ' : ''}You ${s.sum} : ${they.sum} ${list(they.names)}` : `{cup} ${list(they.names)} ${they.sum} : ${s.sum} You`) + (duels?.nights > 1 && duels.won ? `     {best} ${duels.won} / ${duels.nights}` : ''));
    if (they?.ended && duels?.nights > 1) $('against').dataset.says = `You have won ${duels.won} of ${duels.nights} nights`;
    $('wagers').hidden = !other || !s.wagers.length;
    if (other) { put($('wagers'), s.wagers.map((w, k) => { const o = other.wagers[k]?.prize; return `{${WAGER[w.kind]}} ${w.mine} : ${w.theirs}${w.prize ? `  {cup}${w.prize} ${o ? 'each' : 'You'}` : o ? `  {cup}${o} ${list(they.names)}` : ''}`; }).join('\n')); $('wagers').dataset.says = 'The wagers, one for each floor: yours, theirs, and who got the prize'; }
    $('look').hidden = !they; if (they) { put($('look'), `{eye} ${list(they.names)}`); $('look').dataset.says = they.over ? 'How their house ended' : 'Look at the other house'; }
    $('over').hidden = watching; $('acts').hidden = true;
}
/** Whoever is done with their night may look at the other house: it plays on, or stands as it ended. */
let watching = false, night = -1, /* Whether both nights were over as one began to look on. */ ended = false;
function watch_(on) {
    if (on === watching) return;
    watching = on; ended = !!ui.they?.ended; say('');
    const g = room && room.state, s = g && g.houses[on ? 1 - g.at[ui.me] : g.at[ui.me]];
    view.fresh(s ? s.events.at(-1)?.id || 0 : 0);
    if (on) { $('watched').textContent = list(ui.they.names); $('enough').textContent = 'Back'; }
    $('watching').hidden = !on; $('peek').hidden = true; if (s) { if (house().phase === OVER) $('over').hidden = on; else $('acts').hidden = on; $('gifts').hidden = house().phase !== GIFTS || on; }
}
/** One may look in on the other house while one plays, too, as soon as one has come as far as they have: the same thieves come to both. */
function peeks(s) {
    const r = $('raise'), may = !watching && live() && mayRaise(room.state, room.state.at[ui.me]); r.hidden = !may; if (may) put(r, `{cup} +${MORE}`);
    const { they } = ui, b = $('peek'), ahead = they && !they.over && they.bell > s.bell || they?.over;
    b.hidden = !they || watching || s.phase !== PLAY; if (b.hidden) return;
    const shut = !ahead && shutters(room.state, room.state.at[ui.me]);
    b.disabled = !!ahead || shut; put(b, ahead ? they.over ? '{eye} {dawn}' : `{eye} {ring}${they.bell}` : shut ? '{shut}' : '{eye}'); b.dataset.says = ahead ? they.over ? 'Theirs is over' : 'They are a bell further on' : shut ? 'Shutters down until you ring' : 'Look in on them';
}
$('raise').addEventListener('click', () => tell(RAISE));

for (const id of ['peek', 'see']) $(id).addEventListener('click', () => watch_(true));
const onlooker = { ...ui, me: -1, tile: -1, from: -1, points: [], hands: [], hint: null, look: null, trial: null, they: null, still: true, word: () => '' };
$('look').addEventListener('click', () => watch_(true)); $('enough').addEventListener('click', () => watch_(false));

// --- the hands -----------------------------------------------------------------------------------

function where(e) {
    ui.still = false; ui.x = e.clientX; ui.y = e.clientY;
    if (live()) ui.tile = under(e);
}
/** What the pointer is on. While a place is looked for the floor counts and not what stands before it, but coins are always the pile they lie on. */
function under(e) {
    const f = house().floor, t = view.tileOf(e.clientX, e.clientY, f, true);
    return ui.from < 0 || (t >= 0 && f.gold[t] && (t === ui.from || meantBy(f, t))) ? t : view.tileOf(e.clientX, e.clientY, f, false);
}
canvas.addEventListener('pointermove', where);
canvas.addEventListener('pointerleave', () => { ui.still = true; ui.tile = -1; });
canvas.addEventListener('pointerdown', (e) => {
    where(e); drag = -1;
    if (e.button === 2) aim = ui.from < 0 && live() ? view.tileOf(e.clientX, e.clientY, house().floor, true) : -1;
    if (e.button || watching || !mayAct()) return;
    const f = house().floor, b =view.buttonAt(e.clientX, e.clientY);
    ui.hint = null; ui.nudge = -1;
    if (b) { if (b.to === undefined) ui.half = b.half; else send(b.to); return; }
    if (ui.from >= 0) { if (send(ui.tile)) return; if (ui.tile === ui.from) { ui.from = -1; return; } ui.tile = view.tileOf(ui.x, ui.y, f, true); }
    const had = ui.from, to = ui.tile, near_ = had >= 0 && to >= 0 && to !== had && f.gold[had] && f.gold[to] && near(had, to) < 4 && !meantBy(f, to);
    choose(ui.tile); drag = ui.from;
    // (A pile that would have been near enough on a bare floor: why it did not go there.)
    if (near_ && ui.from === to) say('{pile} {no} too far');
});
// Dragging does the same as two clicks.
canvas.addEventListener('pointerup', (e) => { where(e); if (e.button === 2) { aimed(e); return; } if (drag >= 0 && ui.from === drag && ui.tile !== drag && mayAct()) { const f = house().floor, from = drag; if (!send(ui.tile) && ui.tile >= 0 && !f.guards.some((o) => o.at === ui.tile) && f.cracks[ui.tile] < HOLES) { ui.from = -1; say(near(from, ui.tile) > 3 ? '{no} too far' : '{no} no way'); } } drag = -1; });
function choose(t) {
    const f = house().floor, had = ui.from, was = lost; lost = null;
    if (was && had < 0 && performance.now() - was.at < 8000 && meantBy(was.floor, t, was)) { say(`${house().players[was.by].name} moved it`); return; }
    ui.from = -1; ui.half = false;
    if (t < 0 || !(f.gold[t] || f.guards.some((o) => o.at === t))) { const who = lately(t, 5000); if (who) say(`${who} was quicker`); else if (had >= 0) say(t >= 0 && f.cracks[t] >= HOLES ? '{no} {hole}' : '{no} too far'); return; }
    if (!me().hands) { say(SPENT); return; }
    ui.from = t;
}
function send(t) {
    const f = house().floor, w = meantBy(f, t), who = w && lately(t, 900);
    // (Gold on its way to a free tile is not smashed because a guard has come to stand there in that moment.)
    if (who) { say(`${who} was quicker`); return true; }
    if (w) { tell(OPS.DEED, ...w, lies(f, w[1])); ui.from = -1; ui.trial = null; ui.still = true; return true; }
    if (t >= 0 && f.gold[ui.from] && near(ui.from, t) === 1 && f.guards.some((o) => o.at === t)) { say(ui.half ? '{smash} {no} \u00BD' : '{smash} from {pile}4'); return true; }
    if (t >= 0 && f.gold[ui.from] && f.guards.some((o) => o.at === t)) { say(`{smash} only beside the {${GUARD[f.guards.find((o) => o.at === t).kind]}}`); return true; }
    if (t >= 0 && f.gold[t] && !f.gold[ui.from]) say(`{${GUARD[f.guards.find((o) => o.at === ui.from)?.kind ?? 0]}} {no} {pile}`);
    else if (f.thieves.some((q) => q.door === t)) { say('{no} {sneak} {to}'); return true; }
    return false;
}
canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (ui.from >= 0) { ui.from = -1; return; }
    // (Some systems say so when the button goes down, others when it comes up again, after an arrow has been drawn.)
    if (performance.now() - aimedAt > 300) pointAt(view.tileOf(e.clientX, e.clientY, live() ? house().floor : waiting.floor, true));
});
/** Where the right button went down, and when an arrow was last drawn with it. */
let aim = -1, aimedAt = -1e9;
function pointAt(tile, from = -1) { if (tile >= 0 && live() && talk && talk.voice.with) { talk.point({ tile, from }); pointed(ui.me, { tile, from }); } }
function aimed(e) {
    const tile = view.tileOf(e.clientX, e.clientY, live() ? house().floor : waiting.floor, false);
    if (aim >= 0 && tile >= 0 && tile !== aim) { aimedAt = performance.now(); pointAt(tile, aim); }
    aim = -1;
}
/** The button for it, which stands with the others so that it covers nothing. */
function holding(s) {
    const b = $('hold'), is = s.held.includes(ui.from);
    b.hidden = !s.players.some((p) => p.on && p.computer); b.disabled = s.phase !== PLAY || ui.from < 0;
    put(b, is ? '{lock} {no}' : '{lock}'); b.dataset.says = is ? 'Partners may move it again' : 'Partners leave the chosen pile or guard alone';
}
/** Partners leave alone what is chosen, or may move it again. */
function hold() {
    const s = house(), is = s.held.includes(ui.from);
    tell(OPS.HOLD, ui.from); ui.from = -1;
    say(is ? '{lock} {no}' : '{lock} {ok}');
}
/** (At the first two bells whoever rings without having done a thing is asked once whether they mean it.) */
let sure = '';
/** Rings, or is done with looking. A click that was meant for "Quicker" as the bell came to its end does not ring the next one; and whoever has done nothing at all at a bell is asked once. */
const done = () => { const s = house(), p = me(), key = `${s.runs} ${s.bell}`; if (s.phase === PLAY && s.t < 45 && s.bell > 1) return; ui.from = -1; if (mayAct() && !p.done && !s.back.some((o) => o.by === p.i) && p.hands && sure !== key) { sure = key; say(`${'{hand}'.repeat(p.hands)}  Ring anyway?`, 700); return; } tell(OPS.DONE); }, undo = () => { ui.from = -1; tell(OPS.UNDO); };
addEventListener('keydown', (e) => {
    if (watching && e.key === 'Escape') { watch_(false); return; }
    if (!mayAct() || !$('start').hidden || e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === 'enter' || key === ' ') { e.preventDefault(); done(); }
    if (key === 'z' || key === 'backspace') undo();
    if (key === 'h') hint();
    if (key === 'f' && ui.from >= 0) ui.half = !ui.half;
    if (key === 'l' && ui.from >= 0) hold();
    if (key === 'escape') ui.from = -1;
});
for (const [id, f] of [['done', done], ['undo', undo], ['hint', hint], ['hold', () => { if (ui.from >= 0) hold(); }], ['join', sit], ['again', () => begin()]]) $(id).addEventListener('click', f);
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
const STILL = 'The others wait for you';
$('back').addEventListener('click', () => { const there = room && room.where !== 'here'; menu(''); $('resume').hidden = !there; $('over').hidden = true; $('start').hidden = false; });
const settings = [];
$('out').addEventListener('click', () => { kept.mode = room.state.mode; for (const f of settings) f(); menu(room.where !== 'here' ? STILL : ''); $('start').hidden = false; $('acts').hidden = true; $('resume').hidden = false; });
$('resume').addEventListener('click', () => { $('start').hidden = true; if (house().phase === OVER) $('over').hidden = false; else $('acts').hidden = false; });
addEventListener('resize', () => view.size());
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); $('mates').hidden = kept.mode !== TOGETHER; };
    settings.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
// How one may play: who is in which house.
['{p0}{p1}', '{p0} : {p1}', '{p0}{p2} : {p1}{p3}', '{p0}{p1} : {pc}{pc}'].forEach((t, k) => { const b = document.querySelector(`[data-set="mode=${k}"]`); put(b, t); b.dataset.says = ['Together, in one house', 'One against one: the same thieves come to both houses, and more gold at dawn wins', 'Two against two', 'People in one house, computers in the other'][k]; });
for (const el of document.querySelectorAll('[data-put]')) put(el, el.dataset.put);
const tale = createTale($('tale')), points_at = explains($('tip'), (x, y) => (live() && $('start').hidden && $('gifts').hidden && $('over').hidden ? view.saysAt(x, y) : ''));
$('name').value = kept.name; $('where').value = kept.where; menu('');

/** What stands behind the first page. */
const waiting = createState(7, [{ name: '' }, { name: '' }]);
function frame() {
    requestAnimationFrame(frame);
    if (!$('start').hidden) tale();
    points_at();
    if (!room) { view.draw(waiting, { ...ui, me: -1, tile: -1, from: -1, still: true, bare: true }); return; }
    if (page.running) { room.frame(held()); news(); }
    if (live()) { if (watching) view.draw(room.state.houses[1 - room.state.at[ui.me]], onlooker); else view.draw(house(), ui); }
}
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.shatterbank = page; requestAnimationFrame(frame);
