// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { TILES, HOLES, CARRY, SHIFT, SMASH, MIRROR, GUARDS, act, copy, reach, near, growth, force, ground, WAGERS } from "./floor.js";
import { createSound, SOUNDS } from "./sound.js";
import { slider } from "/lib/together/sound.js";
import { PLAY, MATES, RINGS, STEP, GIFTS, OVER, OPS, GIFT, BELLS, ON_FLOOR, MARKS, reached, COMES, TURN, createState, follow, lies, without } from "./rules.js";
import { game, shutters, mayRaise, RAISE, MORE, MODES, TOGETHER, WITHOUT, ANSWER, houseOf, seatOf, everybody, others, ready } from "./game.js";
import { createView } from "./view.js";
import { portrait, course } from "./cards.js";
import { PORT } from "./port.js";
import { Room, join } from "/lib/together/room.js";
import { Talk, WORDS } from "/lib/together/talk.js";
import { Comings, list } from "/lib/together/comings.js";
import { played, watchMoves } from "/lib/together/still.js";
import { wishes, firstOf, Asking } from "/lib/together/again.js";
import { tally, asking, CHANCE } from "/lib/together/votes.js";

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
export const page = { ui, view, running: true, begin, step, get state() { return room && house(); }, get room() { return room; } };

/** The night of one's own house, and whether person i is in it. */
const house = () => houseOf(room.state, ui.me), housemate = (i) => room.state.at[i] === room.state.at[ui.me] && !seatOf(room.state, i).computer;
const me = () => house().players[ui.me], tell = (...bytes) => room.say(bytes), live = () => room && (room.where === 'here' || room.seated), mayAct = () => live() && house().phase === PLAY && me().on;
const FIRST = 'Click a pile of gold or a guard, then where it is to go';
function say(text, frames = 420) { $('say').textContent = text; quiet = frames; }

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
    if (!me().hands) { say('Nothing left for you to do before this bell. Undo gives something back'); return; }
    // Pressed once it only points: the next press on the same floor says what the computer would do. What follows is what it had thought of then, and not something new, so that what it says comes true.
    const lie = same_(s.floor);
    const at = (o) => o && o.lie === lie && o.hands === me().hands && o.bell === s.bell && o.words.length;
    if (at(hinting?.was)) hinting = hinting.was;
    if (at(hinting)) { if (hinting.pointed) shows(); else points(); return; }
    const key = keyOf(s, s.floor), say1 = { key, s: plain(s), floor: copy(s.floor), hint: me().hands };
    say('Looking\u2026'); wants = () => ahead.postMessage(say1); if (!busy) next();
}
const same_ = (f) => JSON.stringify([f.gold, f.cracks, f.guards]);
/** What the hint has thought of: `words`, still to be done from where the floor lies as `lie` says, with so many hands left. */
let hinting = null;
function hinted({ key, hint: words, then, now }) {
    if (!mayAct() || key !== keyOf(house(), house().floor)) return;
    const [first] = words, s = house(), f = s.floor;
    ui.from = -1;
    hinting = first ? { lie: same_(f), hands: me().hands, bell: s.bell, words, then, now } : null;
    if (first) { points(); return; }
    ui.hint = null; ui.nudge = -1; say(ui.look && ui.look.mates.some((m) => m.words.length) ? 'The hint sees nothing better than what your partners will do. Ring the bell' : 'The hint sees nothing better to do. Ring the bell');
}
/** Only what to think about: which pile or guard, and what is wrong with it. */
function points() {
    const [first] = hinting.words, f = house().floor;
    hinting.pointed = true;
    const [deed, from, to] = first, n = f.gold[from], o = f.guards.find((g) => g.at === (deed === SHIFT ? from : to)), after = ui.look?.after, coins = `this pile of ${n}`;
    ui.from = -1; ui.hint = null; ui.nudge = from;
    say(`${deed === SHIFT ? `Think about the ${GUARDS[o.kind].name}: it may stand better elsewhere` : deed === SMASH ? `Think about ${coins}: it may be worth more to a guard` : `Think about ${coins}${after && after.cracks[from] >= HOLES ? ': its tile breaks at this bell' : after && after.gold[from] < n ? ': it does not stay whole as it lies' : ''}`}. Hint once more shows the move`, 900);
}
/** The next of the moves the hint has thought of. */
function shows() {
    const { words, then, now } = hinting, [first] = words, f = house().floor;
    ui.from = -1; ui.nudge = -1; ui.hint = first;
    { const g = copy(f); act(g, ...first); hinting = { lie: same_(g), hands: me().hands - 1, bell: hinting.bell, words: words.slice(1), then, now, was: hinting }; }
    const [deed, from, to, half] = first, o = f.guards.find((g) => g.at === (deed === SHIFT ? from : to));
    const why = then > now ? `${then} gold after the bell, not ${now}` : words.some((w) => w[0] === SMASH) ? `${then < now ? `${now - then} gold less after this bell` : 'as much gold after this bell'}, and a guard that hits harder at all the others` : 'better placed for the bells to come';
    say(`The hint would ${deed === CARRY ? `carry ${half ? 'half of' : ''} the ${f.gold[from]} coins there`.replace('  ', ' ') : deed === SHIFT ? `send the ${GUARDS[o.kind].name} there` : `smash the ${f.gold[from]} coins into the ${GUARDS[o.kind].name}`}${words.length > 1 ? `, and ${words.length === 2 ? 'one thing' : `${words.length - 1} things`} more after it` : ''}: ${why}`, 900);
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
    if (at && word === 'back' && live() && house().phase === PLAY && housemate(seat)) { pointed(seat, at); say(`${seat === ui.me ? 'You ask' : `${house().players[seat].name} asks`} to take back what was done where ${seat === ui.me ? 'you point' : 'they point'}`, 700); return; }
    const s = live() && house(), e = word === 'back' && s && s.phase === PLAY && housemate(seat) && s.back.findLast((o) => o.by !== seat && !s.players[o.by].computer); if (!e) return;
    const [deed, from, to] = e.words; pointed(seat, { tile: to, from });
    say(`${seat === ui.me ? 'You ask' : `${s.players[seat].name} asks`} ${e.by === ui.me ? 'you' : s.players[e.by].name} to take back ${deed === SMASH ? 'the blow' : 'the last move'} there`, 700);
}
/** Each shows the others what they have picked up and where they would put it. */
function hands(s) {
    if (!talk) { ui.hands = []; return; }
    talk.hold(s.phase === PLAY && ui.from >= 0 ? { from: ui.from, to: ui.trial ? trying.words[2] : -1 } : null);
    ui.hands = s.phase !== PLAY ? [] : s.players.flatMap((p) => { const o = p.on && p.i !== ui.me && housemate(p.i) && talk.held(p.i); return o && isTile(o.from) ? [{ by: p.i, from: o.from, to: isTile(o.to) ? o.to : -1 }] : []; });
}
function hush() { if (talk) talk.close(); talk = comings = asks = null; ui.hands = []; $('talk').replaceChildren(); ui.points = []; ui.they = ui.look = ui.trial = ui.hint = null; ui.nudge = -1; watch_(false); }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { onpoint: pointed, note: say, onsaid: backWhat, how: 'Right click a tile to point at it, or drag with the right button from one to another: all see it' }); comings = new Comings({ goesOn: true, plays: true, without: (seat) => tell(WITHOUT, seat) }); asks = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(asks.box, comings.box, talk.bar); }
    ui.me = room.seat; ui.from = -1; run = -1; say('');
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
const GOES_ON = 'The table is gone. The night goes on here, with the computer for the others';
async function sit() {
    if (room && room.where !== 'here') { const over = room.seated && house().phase === OVER; hush(); room.close(); room = null; $('resume').hidden = $('gifts').hidden = true; menu(over ? 'You have left the table' : 'You have left the table. The computer goes on for you'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where? Give the name or address of the computer that holds the table.'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('gifts').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
const WHERE = `Friends at another computer? Give its name or address, such as 10.1.0.8. A port, if you were told one, goes behind it: 10.1.0.8:${PORT}`;
function menu(text) { $('table-says').textContent = text || WHERE; $('join').textContent = room && room.where !== 'here' ? 'Leave the table' : 'Sit down'; const all = room && room.where !== 'here' && room.seated ? everybody(room.state) : [], first = all.length > 1 && firstOf(room.state, all);
    // (With nobody else at the table there is nobody to ask; and to agree is another thing than to ask.)
    $('go').textContent = all.length < 2 ? 'Start' : me().next && house().phase !== OVER ? 'Take back the wish for a new night' : first && first !== me() ? `A new night, as ${first.name} asks` : 'Ask for a new night'; }
/** Whether this person has moved: whoever does not for long can be gone on without. */
const stirs = watchMoves(), held = () => (stirs() ? 1 : 0);
function step() { room.once(held()); news(); }

/** Against whom one plays and what for, or '' when all are in one house. */
const duel = (g, at) => (g.houses.length < 2 ? '' : `You play against ${list(g.houses[1 - at].players.filter((o) => o.on).map((o) => o.name))}, each side in a house of its own with the same thieves. The richer house at dawn wins`);
/** What this person is to be told in words, and what the page's own parts show. */
function news() {
    if (!live()) return;
    const g = room.state, s = house(), p = me(), at = g.at[ui.me];
    // Whoever comes to an empty table begins a night there; with others one goes along.
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) tell(OPS.RUN, kept.partners, kept.wit, kept.mode); else say(`${s.phase === PLAY ? 'You have sat down, and can act at once' : 'You have sat down. You act before the next bell'}. ${duel(g, at)}`, 900); }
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
        if (e.what === 'deed' && e.p === ui.me && $('say').textContent === FIRST) say('');
        if (e.what === 'deed') { ui.points = ui.points.filter((o) => ![e.from, e.to].some((t) => t === o.tile || t === o.from)); if (e.p !== ui.me) touched = { by: e.p, tiles: [e.from, e.to], at: performance.now() }; }
        // (What one had chosen, as somebody else has just changed it, is to be looked at again.)
        if (e.what === 'deed' && e.p !== ui.me && ui.from >= 0 && [e.from, e.to].includes(ui.from)) { const was = s.back.at(-1); lost = { floor: was && was.by === e.p ? was.floor : s.floor, from: ui.from, half: ui.half, at: performance.now(), by: e.p }; ui.from = -1; say(`${s.players[e.p].name} has just moved something there: look at it again`); }
        if (e.what === 'again' && e.p === ui.me) say(`After the bell it would be ${e.now} gold now, and was ${e.then} when you rang. Look again, then ring`, 900);
        if (e.what === 'moved' && e.p === ui.me) say(`${s.players[touched.by]?.name || 'Somebody'} was quicker there: nothing is done, and nothing used up`);
        if (e.what === 'late' && e.p === ui.me) say(`${s.players[e.by].name} has built on it since: it cannot be taken back`);
        if (e.what === 'together') say(`${e.name === p.name ? 'You have come in time' : `${e.name} has come`}: both houses begin together, at the first bell. ${duel(g, at)}`, 1100);
        if (e.what === 'quiet') {
            ui.from = -1; ui.hint = null; ui.nudge = -1;
            // (A night all had asked for says so; what fell through the floor at the last bell, and where it went.)
            const others_ = all.filter((o) => o !== p).map((o) => o.name), n = s.bell > 1 && s.last ? s.last.lost : 0, rolled = ui.they ? Math.floor(n / 2) : 0;
            const told = [s.bell === 1 && room.where !== 'here' && others_.length && `A new night, as you and ${list(others_)} all wished: ${MODES[g.mode].name.toLowerCase()}`, s.bell === 1 && duel(g, at), s.bell === 1 && FIRST,
                n > 0 && `${n} ${n === 1 ? 'coin' : 'coins'} fell through your floor${rolled ? `. Half of what falls rolls into the other house: ${rolled} to ${list(ui.they.names)}` : ''}`, s.bell % ON_FLOOR === 0 && 'The Toll comes, and takes a whole pile at once'].filter(Boolean).join('. ');
            if (told) say(told, 900);
        }
        if (e.what === 'bell') { ui.from = -1; ui.hint = null; ui.nudge = -1; ui.points = []; say(''); }
        if (e.what === 'rolls' && ui.they) say(`The floor of ${list(ui.they.names)} broke: ${e.n} of the coins that fell ${e.late ? 'are counted with yours' : 'roll into your house at the next bell'}`, 600);
        if (e.what === 'rolled') say(`${e.n} coins from the other house have rolled in`, 600);
        if (e.what === 'gift') { const { name, heavy, most } = ground(s.floor); say(`${GIFT[e.k].name}: ${GIFT[e.k].says}. The new floor is whole, and of ${name}: ${heavy} coins lie safe on a tile, and only more than ${most} break it. But stronger thieves come`, 900); }
        if (e.what === 'raised') say(`${e.own ? (e.p === ui.me ? 'You raise' : `${s.players[e.p].name} raises`) : `${list(ui.they ? ui.they.names : [])} ${ui.they && ui.they.names.length > 1 ? 'raise' : 'raises'}`} the wager of floor ${e.ground + 1}: ${e.prize} gold for the better house`, 700);
        if (e.what === 'theirs' && ui.they) say(`${list(ui.they.names)} took ${GIFT[e.k].name}`, 500);
    }
    if (s.phase === RINGS) sound.bell(s, s.t / STEP);
    if (s.phase === PLAY || s.phase === MATES) { trying(s); lookAhead(s); }
    hands(s); holding(s);
    // (Of the people in the other house only those are waited for who are wanted for a new night.)
    if (room.where !== 'here') comings.look(g.at.map((h, i) => ({ ...seatOf(g, i), done: s.phase === OVER ? !!seatOf(g, i).next : (h !== at ? s.phase !== GIFTS || !s.waits || (houseOf(g, i).phase === GIFTS && !!houseOf(g, i).waits) : ready(g, i)) })), ui.me, s.phase === PLAY || s.phase === GIFTS || s.phase === OVER);
    if (quiet && !--quiet) $('say').textContent = '';
    // (What would fall at this very bell is said on the button that rings it.)
    document.body.classList.toggle('ended', s.phase === OVER);
    const falls = s.phase === PLAY && !p.done && ui.look ? ui.look.after.lost : 0;
    const mine = s.phase === PLAY && !!without(s, p), now = JSON.stringify([falls, s.phase, p.done, mine, p.hands, s.bell, s.waits, s.gifts, s.phase === GIFTS && ui.they && ui.they.bell, s.players.map((o) => o.gift), s.phase === OVER && ui.they && [ui.they.bell, ui.they.over, g.counted, s.sum, ui.they.sum]]);
    peeks(s);
    // (Whoever looks on when both nights end reads there who has won, and is taken back by it.)
    if (watching) { const text = s.phase === OVER && ui.they.ended && !ended ? `${s.sum > ui.they.sum ? 'You win' : s.sum < ui.they.sum ? `${list(ui.they.names)} ${ui.they.names.length > 1 ? 'win' : 'wins'}` : 'Even'}, ${Math.max(s.sum, ui.they.sum)} against ${Math.min(s.sum, ui.they.sum)}: to the end` : 'Back'; if (s.phase === OVER && ui.they.ended && !ended) { watch_(false); return; } if ($('enough').textContent !== text) $('enough').textContent = text; if (shutters(g, at)) watch_(false); }
    if (watching && (s.phase === RINGS || (s.phase === GIFTS && s.waits !== COMES))) watch_(false);
    // (A new night, wanted by all, begins on the floor and not behind the menu.)
    if (night !== s.runs) { if (night >= 0 && room.where !== 'here' && !$('start').hidden) $('resume').click(); night = s.runs; }
    if (now === shown) return;
    shown = now;
    const play = s.phase === PLAY;
    const rings = s.phase === RINGS, waits = rings && p.done && s.players.some((o) => o.on && !o.computer && !o.away && !o.done);
    $('done').disabled = !play && !rings; $('hint').disabled = !play; $('undo').disabled = !mine;
    $('done').textContent = s.phase === MATES ? (s.players.some((o) => o.on && played(o)) ? 'Partners act\u2026' : 'The bell') : rings ? (waits ? 'If all want' : 'Quicker') : !play ? 'The bell' : p.done ? 'I\u2019m not done' : falls ? `Ring: ${falls} gold falls` : 'Ring the bell'; $('done').classList.toggle('on', p.done); $('done').classList.toggle('falls', falls > 0);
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
    const they = ui.they && s.meets ? list(ui.they.names) : '', are = ui.they?.names.length > 1 ? ['are', 'have', 'take'] : ['is', 'has', 'takes'], gold = they && [room.state.houses[1 - room.state.at[ui.me]].last?.sum ?? 0, s.last.sum];
    $('what').textContent = s.waits === COMES ? `${they} ${are[0]} still at bell ${ui.they.bell}` : s.waits === TURN ? `${they} ${are[2]} first` : 'Who or what comes along?';
    $('turn').hidden = !they; $('turn').textContent = !they ? '' : s.waits === COMES ? 'You meet here, before the same four gifts. Whoever has less gold takes first' : s.waits === TURN ? `They have ${gold[0]} gold, you ${gold[1]}: the poorer house takes first, then you` : s.taken >= 0 ? `${they} took ${GIFT[s.taken].name}` : s.gifts.length > 3 ? `You have ${gold[1]} gold, ${they} ${gold[0]}: the poorer house takes first. What will you leave them?` : '';
    $('see').hidden = !they || s.waits !== COMES;
    // How the wager of this floor went: known once both have come here.
    const w = s.wagered; $('bet').hidden = !they || !w || w.theirs === null;
    if (w) $('bet').textContent = `The wager, ${WAGERS[w.kind].name}: you ${w.mine}, ${they} ${w.theirs}. ${w.prize ? `${w.prize} gold for you${w.mine === w.theirs ? ', and as much for them' : ''}` : `The prize goes to ${they}`}`;
    $('vote').hidden = many < 2 || !!s.waits; $('toss').hidden = !vote?.tied || !!s.waits;
    $('vote').textContent = asking(many, vote, me().gift, list(there.filter((p) => p.gift < 0 && p.i !== ui.me).map((p) => p.name)));
    $('gone').textContent = `Floor ${Math.floor(s.bell / ON_FLOOR)} is behind you`;
    $('left').textContent = `${s.last.sum} gold so far. All of it, and every guard, comes along to a floor without a crack`;
    $('have').textContent = `With you: ${s.floor.guards.map((o) => (o.kind === MIRROR ? `Mirror +${1 + o.grown}` : `${GUARDS[o.kind].name} ${force(s.floor, o)}`)).join(', ') || 'no guard'}`;
    // (The cards stay the same ones while people point: a new one would lose the click that is on its way.)
    const cards = $('gift-list'), key = JSON.stringify([s.runs, s.bell, s.gifts]);
    if (cards.dataset.key !== key) {
        cards.dataset.key = key;
        cards.replaceChildren(...s.gifts.map((k, n) => {
            const b = document.createElement('button'), o = GIFT[k];
            b.className = 'gift'; b.innerHTML = '<canvas></canvas><strong></strong><span></span><em></em><small></small>';
            portrait(b.children[0], o);
            [o.name, o.says, o.kind === undefined ? '' : `It ${GUARDS[o.kind].says}`.replace('It thieves', 'Thieves').replace('It guards', 'Guards')].forEach((t, i) => { b.children[i + 1].textContent = t; });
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
    const on = s.players.filter((p) => p.on), { before } = me(), many = on.length > 1 ? `with ${on.length} playing` : 'alone';
    kept.book = me().book; keep(); say('');
    $('won').textContent = s.won ? `Dawn, after ${BELLS} bells. The gold that is left:` : `All the gold was gone at bell ${s.bell}`;
    $('sum').textContent = s.sum;
    const marks = MARKS[on.length], got = reached(on.length, s.sum);
    $('marks').textContent = marks.map((n, k) => `${k < got ? '\u25CF' : '\u25CB'} ${n}`).join('     ') + (got === 3 ? '     All three marks a night can have' : `     ${marks[got] - s.sum} more for the ${['first', 'second', 'third'][got]} of three marks`);
    $('than').textContent = !before ? `Your first night ${many}` : s.sum > before ? `The best yet ${many}: before it was ${before}` : `The best ${many} is ${before}`;
    // (Of the other house only once both have ended.)
    const { they } = ui, duels = me().book?.duels, other = they?.ended ? room.state.houses[1 - room.state.at[ui.me]] : null, all = other ? [...on, ...other.players.filter((p) => p.on)] : on;
    const row = (label, f) => `<tr><th>${label}</th>${all.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${all.map((_, k) => `<td class="who${k < on.length ? '' : ' them'}"></td>`).join('')}</tr>` + row('Things done', (p) => p.did.deeds) + row('Gold smashed into guards', (p) => p.did.smashed) + row('Most at one blow', (p) => p.did.most);
    document.querySelectorAll('.who').forEach((td, k) => { td.textContent = [...(all[k].past || []), all[k] === me() ? 'you' : all[k].name].filter(Boolean).join(', then ').replace(/^you$/, 'You'); });
    course($('course'), s.sums, { marks, they: other && other.sums, names: ui.they ? list(ui.they.names) : '', bells: BELLS, floor: ON_FLOOR, wide: Math.min(640, view.aside() - 48) });
    // Against another house: who has more, once both have come to the end.
    // (The curve ends before it: the last wager is paid after the last bell.)
    const bet = other && s.won && s.wagered?.prize || 0, more = [s.late && `${s.late} that fell through the other floor and rolled in here`, bet && `${bet} from the last wager`].filter(Boolean);
    if (more.length) $('won').textContent += s.won ? ` ${s.sum - s.late - bet}, ${s.late && bet ? '' : 'and '}${more.join(', and ')}` : `. But ${s.late} that fell through the other floor rolled in here`;
    // What went from one house to the other is the story of such a night.
    const went = (got) => got.length < 2 ? `${got[0][1]} at bell ${got[0][0]}` : `${got.reduce((a, [, n]) => a + n, 0)} (${got.map(([bell, n]) => `${n} at bell ${bell}`).join(', ')})`;
    $('against').hidden = !they; if (they) $('than').textContent = !other ? '' : [other.got.length && `Fallen through your floor and rolled to ${list(they.names)}: ${went(other.got)}`, s.got.length && `Rolled from their floor to ${on.length > 1 ? 'yours' : 'you'}: ${went(s.got)}`].filter(Boolean).join('. ') || 'No gold rolled from one house to the other';
    if (they) $('against').textContent = !they.ended ? `${list(they.names)} ${they.names.length > 1 ? 'are' : 'is'} still at bell ${they.bell}` : `${s.sum > they.sum ? 'You win' : s.sum < they.sum ? `${list(they.names)} ${they.names.length > 1 ? 'win' : 'wins'}` : 'Even'}: ${Math.max(s.sum, they.sum)} against ${Math.min(s.sum, they.sum)}${duels?.nights > 1 && duels.won ? `. You have won ${duels.won} of ${duels.nights}` : ''}`;
    $('wagers').hidden = !other || !s.wagers.length;
    if (other) $('wagers').textContent = `The wagers, you and ${list(they.names)}: ${s.wagers.map((w, k) => { const o = other.wagers[k]?.prize; return `${WAGERS[w.kind].name.replace('the ', '')} ${w.mine} : ${w.theirs}${w.prize ? `, ${w.prize} gold for ${o ? 'each' : 'you'}` : o ? `, ${o} gold for ${list(they.names)}` : ''}`; }).join('; ')}`;
    $('look').hidden = !they; if (they) $('look').textContent = they.over ? 'See how their house ended' : 'Look at the other house';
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
    const r = $('raise'), may = !watching && live() && mayRaise(room.state, room.state.at[ui.me]); r.hidden = !may; if (may && r.textContent !== `Raise it by ${MORE}`) r.textContent = `Raise it by ${MORE}`;
    const { they } = ui, b = $('peek'), ahead = they && !they.over && they.bell > s.bell || they?.over;
    b.hidden = !they || watching || s.phase !== PLAY; if (b.hidden) return;
    const shut = !ahead && shutters(room.state, room.state.at[ui.me]);
    b.disabled = !!ahead || shut; const text = ahead ? they.over ? 'Theirs is over' : 'They are a bell further on' : shut ? 'Shutters down until you ring' : 'Look in'; if (b.textContent !== text) b.textContent = text;
}
$('raise').addEventListener('click', () => tell(RAISE));
$('raise').addEventListener('pointerenter', () => say(`If you are sure of the wager on this floor: the better house gets ${MORE} more. Once for each house, and the other hears of it`, 500));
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
    if (near_ && ui.from === to) say('That pile does not reach this one: it goes three tiles, not across a corner, and round guards and holes. Now this one is chosen');
});
// Dragging does the same as two clicks.
canvas.addEventListener('pointerup', (e) => { where(e); if (e.button === 2) { aimed(e); return; } if (drag >= 0 && ui.from === drag && ui.tile !== drag && mayAct()) { const f = house().floor, from = drag; if (!send(ui.tile) && ui.tile >= 0 && !f.guards.some((o) => o.at === ui.tile) && f.cracks[ui.tile] < HOLES) { ui.from = -1; say(near(from, ui.tile) > 3 ? 'Too far: three tiles at a time, not across a corner' : 'No way there: round guards and holes, three tiles at most'); } } drag = -1; });
function choose(t) {
    const f = house().floor, had = ui.from, was = lost; lost = null;
    if (was && had < 0 && performance.now() - was.at < 8000 && meantBy(was.floor, t, was)) { say(`${house().players[was.by].name} has just moved what you had chosen: nothing is done. Choose again`); return; }
    ui.from = -1; ui.half = false;
    if (t < 0 || !(f.gold[t] || f.guards.some((o) => o.at === t))) { const who = lately(t, 5000); if (who) say(`${who} was quicker: what was there has just been moved`); else if (had >= 0) say(t >= 0 && f.cracks[t] >= HOLES ? 'There is a hole' : 'Too far, or no way there'); return; }
    if (!me().hands) { say('Nothing left for you to do before this bell. Undo gives something back'); return; }
    ui.from = t;
}
function send(t) {
    const f = house().floor, w = meantBy(f, t), who = w && lately(t, 900);
    // (Gold on its way to a free tile is not smashed because a guard has come to stand there in that moment.)
    if (who) { say(`${who} has just changed that place: look at it again`); return true; }
    if (w) { tell(OPS.DEED, ...w, lies(f, w[1])); ui.from = -1; ui.trial = null; ui.still = true; return true; }
    if (t >= 0 && f.gold[ui.from] && near(ui.from, t) === 1 && f.guards.some((o) => o.at === t)) { say(ui.half ? 'Only the whole pile can be smashed' : 'Fewer than four coins do nothing for a guard'); return true; }
    if (t >= 0 && f.gold[ui.from] && f.guards.some((o) => o.at === t)) { say('To smash a pile into a guard, bring it onto a tile beside the guard first'); return true; }
    if (t >= 0 && f.gold[t] && !f.gold[ui.from]) say('A guard cannot stand on gold');
    else if (f.thieves.some((q) => q.door === t)) { say('Thieves come in there'); return true; }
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
    const b = $('hold'), is = s.held.includes(ui.from), text = is ? 'Partners may move it' : 'Partners: leave it';
    b.hidden = !s.players.some((p) => p.on && p.computer); b.disabled = s.phase !== PLAY || ui.from < 0;
    if (b.textContent !== text) b.textContent = text;
}
/** Partners leave alone what is chosen, or may move it again. */
function hold() {
    const s = house(), is = s.held.includes(ui.from);
    tell(OPS.HOLD, ui.from); ui.from = -1;
    say(is ? 'Your partners may move it again' : 'Your partners leave it where it is, until you say otherwise');
}
/** (At the first two bells whoever rings without having done a thing is asked once whether they mean it.) */
let sure = '';
/** Rings, or is done with looking. A click that was meant for "Quicker" as the bell came to its end does not ring the next one; and whoever has done nothing at all at a bell is asked once. */
const done = () => { const s = house(), p = me(), key = `${s.runs} ${s.bell}`; if (s.phase === PLAY && s.t < 45 && s.bell > 1) return; ui.from = -1; if (mayAct() && !p.done && !s.back.some((o) => o.by === p.i) && p.hands && sure !== key) { sure = key; say(`You may still do ${p.hands} things before this bell. Ring once more if you want none of them`, 700); return; } tell(OPS.DONE); }, undo = () => { ui.from = -1; tell(OPS.UNDO); };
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
const STILL = 'You are still at the table, and the others wait for you. If you leave it, the computer goes on for you';
$('back').addEventListener('click', () => { const there = room && room.where !== 'here'; menu(there ? 'You are still at the table. The night is over, and nobody waits for you' : ''); $('resume').hidden = !there; $('over').hidden = true; $('start').hidden = false; });
const shows = [];
$('out').addEventListener('click', () => { kept.mode = room.state.mode; for (const f of shows) f(); menu(room.where !== 'here' ? STILL : ''); $('start').hidden = false; $('acts').hidden = true; $('resume').hidden = false; });
$('resume').addEventListener('click', () => { $('start').hidden = true; if (house().phase === OVER) $('over').hidden = false; else $('acts').hidden = false; });
addEventListener('resize', () => view.size());
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); $('mode-says').textContent = MODES[kept.mode].says; $('mates').hidden = kept.mode !== TOGETHER; };
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where; menu('');

/** What stands behind the first page. */
const waiting = createState(7, [{ name: '' }, { name: '' }]);
function frame() {
    requestAnimationFrame(frame);
    if (!room) { view.draw(waiting, { ...ui, me: -1, tile: -1, from: -1, still: true }); return; }
    if (page.running) { room.frame(held()); news(); }
    if (live()) { if (watching) view.draw(room.state.houses[1 - room.state.at[ui.me]], onlooker); else view.draw(house(), ui); }
}
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.shatterbank = page; requestAnimationFrame(frame);
