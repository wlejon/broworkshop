// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { WIDE, BOONS, ROLES, MASKS, PUSH, TURN, SWAP, PULL, reach, approach, whyNot, ring, can, copy, walk, stands, free } from "./court.js";
import { mayRun, PLAY, DOORS, OVER, OPS, TIRED, STRAY_PAYS, LOOT, THROUGH, greatOf, createState, present, without } from "./rules.js";
import { carryOut, sentence } from "./intent.js";
import { game, ready, runOf, seatOf, everybody, others, sentOf, byCourt, MODES, WITHOUT, ANSWER } from "./game.js";
import { TOGETHER } from "/lib/together/sides.js";
import { search } from "./partner.js";
import { SIGNS } from "./signs.js";
import { createView, LINGER } from "./view.js";
import { createSound, SOUNDS } from "./sound.js";
import { slider } from "/lib/together/sound.js";
import { PORT } from "./port.js";
import { Room, join } from "/lib/together/room.js";
import { Talk, WORDS } from "/lib/together/talk.js";
import { Comings, list } from "/lib/together/comings.js";
import { watchMoves } from "/lib/together/still.js";
import { wishes, firstOf, Asking } from "/lib/together/again.js";
import { tally, asking, CHANCE } from "/lib/together/votes.js";

const $ = (id) => document.getElementById(id), canvas = $('court'), view = await createView(canvas, $('night'));
const kept = { partners: 1, wit: 60, role: 0, mode: TOGETHER, courts: 3, loud: 0.7, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('bellcourt') || '{}') };
const keep = () => localStorage.setItem('bellcourt', JSON.stringify(kept));
const sound = createSound(kept.loud); for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => sound.begin(), true);
$('table-says').after(slider(kept.loud, (v) => { kept.loud = v; sound.loud(v); keep(); }, () => sound.play('bell', SOUNDS.bell, { g: 0.5, wet: 0.5 })));
const boonOf = (id) => BOONS.find((b) => b.id === id);
const ui = { me: 0, x: 0, y: 0, square: -1, chosen: -1, hint: null, boon: (id, long) => boonOf(id)[long ? 'says' : 'name'], points: [], asks: [], /* Mask -> what somebody else has done to it since the bell. */ lately: new Map(), says: false, /* What is to be told of the other court. */ they: null, word, speaks: (i) => !!talk && housemate(i) && talk.voice.speaks(i) };
/** The run this person plays in; and whether the person in seat i plays in it too. */
const court = () => runOf(room.state, ui.me), housemate = (i) => room.state.at[i] === room.state.at[ui.me];
let heardOf = { run: -1, n: 0 };
/** The word somebody has just said; to "I can't" the reason, when one can be seen. */
function word(i) {
    const w = talk && housemate(i) && talk.word(i), s = room && court(), p = s && s.players[i];
    if (w !== 'cannot' || !p || s.phase !== PLAY) return WORDS[w] || '';
    const far = ui.asks.some((o) => o.by !== i && !approach(s, p, o.deed, s.masks.find((m) => m.id === o.id), o.f));
    return WORDS[w] + (!p.deeds ? ': no deeds left' : far ? ': too far' : '');
}
let talk = null, comings = null, wants = null, room = null, run = -1, seen = 0, shown = '', quiet = 0, arrived = false, struck = false, many = 0, wished = '';
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state && court(); }, get room() { return room; } };

const me = () => court().players[ui.me], tell = (...bytes) => room.say(bytes), live = () => room && (room.where === 'here' || room.seated);
function say(text, frames = 300) { $('say').textContent = text; quiet = frames; }

export function begin({ partners = kept.partners, wit = kept.wit, mode = kept.mode, courts = kept.courts, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    if (!room || room.where === 'here') room = new Room(game, { seed, name: kept.name || 'You', kept: kept.book });
    tell(OPS.RUN, partners, wit, mode, courts); tell(OPS.ROLE, kept.role);
    enter();
}
/** Once more what has just been played, whoever of those at the table had wished for it. */
function again() { const { partners, wit, courts } = court(); begin({ partners, wit, courts, mode: room.state.mode }); }
/** Somebody points at a stone:all see it for a while. */
function pointed(by, { square = -1 } = {}) {
    if (!(square >= 0 && square < WIDE * 7) || !housemate(by)) return;
    ui.points = ui.points.filter((o) => o.by !== by); ui.points.push({ by, square, at: performance.now() });
}
/** "Take that back" means what whoever says it has just pointed at, or else the last thing somebody else in the court did: it is ringed for all, and named. */
function backWhat(seat, word, at) {
    if (at && at.square >= 0 && word === 'back' && court()?.phase === PLAY && housemate(seat)) { pointed(seat, at); say(`${seat === ui.me ? 'You ask' : `${court().players[seat].name} asks`} to take back what was done where ${seat === ui.me ? 'you point' : 'they point'}`); return; }
    const s = court(), e = word === 'back' && s && s.phase === PLAY && housemate(seat) && s.events.findLast((o) => o.what === 'deed' && o.p !== seat && s.players[o.p] && !s.players[o.p].computer), m = e && s.masks.find((o) => o.id === e.mask); if (!e) return;
    if (m) pointed(seat, { square: m.y * WIDE + m.x });
    say(`${seat === ui.me ? 'You ask' : `${s.players[seat].name} asks`} ${e.p === ui.me ? 'you' : s.players[e.p].name} to take back the last thing done${m ? ' there' : ''}`);
}
/**
 * The buttons stand about a mask as it was when they came up. When somebody else
 * moves it they go, and a click that was on its way to one of them does nothing.
 */
let about = null, gone = null, were = new Map(), left = [];
function watch(s) {
    // Where a mask stood a moment ago until somebody else moved or felled it: a click there was meant for it.
    const now_ = performance.now(), places = new Map(s.masks.map((m) => [m.id, m.y * WIDE + m.x]));
    if (s.phase === PLAY) for (const [id, square] of were) if (places.get(id) !== square) { const by = s.events.findLast((e) => (e.what === 'deed' && e.mask === id) || e.what === 'undone'); if (by && by.p !== ui.me) left.push({ square, at: now_ }); }
    were = places; left = left.filter((o) => now_ - o.at < 1200);
    const m = s.masks.find((o) => o.id === ui.chosen), now = m ? stands(m) : 0;
    if (ui.chosen >= 0 && about && about.id === ui.chosen && about.now !== now) {
        const by = s.events.findLast((e) => (e.what === 'deed' && e.mask === ui.chosen) || e.what === 'undone'), who = by && by.p !== ui.me && s.players[by.p];
        gone = { at: performance.now(), spots: view.buttons().map(({ x, y, r }) => ({ x, y, r })) };
        // (What one has taken back oneself is no news.)
        if (who || !by) { ui.chosen = -1; say(`${who ? who.name : 'Somebody'} has ${m ? 'just moved it: look at it again' : 'just felled it'}`); } else if (!m) ui.chosen = -1;
    }
    about = ui.chosen >= 0 ? { id: ui.chosen, now } : null;
    // What was asked for is no more to be done once the mask stands another way.
    ui.asks = s.asks.flatMap((ask, by) => (ask && s.players[by].on && s.masks.some((q) => q.id === ask[1] && stands(q) === ask[3]) ? [{ by, deed: ask[0], id: ask[1], turn: ask[2], f: ask[4] }] : []));
    ui.says = !!$('say').textContent;
}
function hush() { if (talk) talk.close(); talk = comings = wants = null; $('talk').replaceChildren(); ui.points = []; }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { onpoint: pointed, note: say, onsaid: backWhat, how: 'Right click a stone to point at it, a mask to say you take it, a button about it to ask for that' }); comings = new Comings({ goesOn: true, plays: true, without: (seat) => tell(WITHOUT, seat) }); wants = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(wants.box, comings.box, talk.bar); }
    ui.me = room.seat; ui.chosen = -1; run = -1; say('');
    many = 0; watch_(false);
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
const GOES_ON = 'The table is gone. The run goes on here, with the computer for the others';
async function sit() {
    if (room && room.where !== 'here') { hush(); room.close(); room = null; $('resume').hidden = true; labels(); menu('You have left the table. The computer goes on for you.'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where? Give the name or address of the computer that holds the table.'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('doors').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
const WHERE = `Friends at another computer? Give its name or address, such as 10.1.0.8. A port, if you were told one, goes behind it: 10.1.0.8:${PORT}`;
function menu(text) { $('table-says').textContent = text || WHERE; $('join').textContent = room && room.where !== 'here' ? 'Leave the table' : 'Sit down'; }
/** Whether this person has moved: whoever does not for long can be gone on without. */
const stirs = watchMoves(), held = () => (stirs() ? 1 : 0);
function step() { room.once(held()); news(); }

/** What has happened that this person is to be told in words, and what the page's own parts show. */
function news() {
    if (!live()) return;
    const g = room.state, s = court();
    // Whoever comes to an empty table begins a run there; to others one goes along.
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) tell(OPS.RUN, kept.partners, kept.wit, kept.mode, kept.courts); else { const with_ = everybody(g).filter((p) => p.i !== ui.me), there = list(with_.map((p) => p.name)); say(`${g.runsOf.length > 1 ? `You play against ${list(present(g.runsOf[1 - g.at[ui.me]]).map((p) => p.name))}, each side in a court of its own: more points at the end win` : `You play together with ${there}, in one court`}. ${s.phase !== PLAY ? 'You play from the next bell on' : `It is court ${s.court} of ${s.courts}, bell ${s.bell}`}. For another run, or for playing ${g.runsOf.length > 1 ? 'together' : 'against each other'}: Menu, choose, then \u201cAsk for a new run\u201d`, 1200); } tell(OPS.ROLE, kept.role); }
    if (s.runs !== run) { ui.sending = false; theirs = null; seen = run < 0 && room.where !== 'here' ? s.events.at(-1)?.id || 0 : 0; run = s.runs; shown = ''; ui.chosen = -1; watch_(false); view.fresh(seen); $('over').hidden = true; $('acts').hidden = false; }
    ui.they = others(g, g.at[ui.me]);
    // A great strike of theirs is told, once both have come to that bell.
    if (ui.they?.then) {
        const { then } = ui.they, at = `${then.court} ${then.bell}`, more = theirs && theirs.at !== at ? then.points - theirs.points : 0;
        if (!theirs || theirs.at !== at) theirs = { at, points: then.points };
        if (more > 149 && s.phase !== OVER) say(`${list(ui.they.names)}: ${then.fell > 1 ? `${then.fell} fell at one bell, ` : ''}+${more} at bell ${then.bell} of court ${then.court}`, 700);
    }
    // What a mask that ran from here has done over there.
    if (heardOf.run !== s.runs) heardOf = { run: s.runs, n: ui.they?.told.length || 0 };
    while (ui.they && heardOf.n < ui.they.told.length) { const o = ui.they.told[heardOf.n++], name = `The ${MASKS[o.kind].name} that ran from you`, where = `${list(ui.they.names)}\u2019s court`; say({ came: `${name} stands in ${where} now, and strikes at the next bell`, out: `${name} has put out a lantern in ${where}: ${LOOT} points for you`, fell: `${name} has fallen in ${where}: ${o.got} points for them`, stays: `${name} was never felled in ${where}: ${THROUGH} points for you` }[o.what], 900);
        if (o.what === 'out' || o.what === 'stays') { $('gain').textContent = `+${o.what === 'out' ? LOOT : THROUGH}: your ${MASKS[o.kind].name} ${o.what === 'out' ? 'has put out a lantern of' : 'was never felled by'} ${list(ui.they.names)}`; gains = 480; } }
    if (gains && !--gains) $('gain').textContent = '';
    document.body.classList.toggle('ended', s.phase === OVER);
    // Who wants another run, and whom that waits for.
    const people = everybody(g), first = firstOf(g, people), what = (next) => `a new run, ${MODES[next[2]].name.toLowerCase()}, over ${next[3]} courts`;
    wants?.look(g, people, me(), s.phase === OVER, what, (p) => runOf(g, p.i).phase === OVER);
    const wish = s.phase !== OVER ? '' : wishes(first, me(), list(people.filter((p) => !p.next && !p.away).map((p) => p.name)), first && what(first.next));
    if (wish !== wished) { const lapsed = !wish && s.phase === OVER && wished.startsWith('You want'); wished = wish; $('waits').textContent = lapsed ? 'Somebody has come or gone meanwhile. Press \u201cAgain\u201d once more' : wish; }
    for (const e of s.events) {
        if (e.id <= seen) continue;
        seen = e.id; sound.hear(e, s, ui.me);
        if (e.what === 'again' && e.p === ui.me) say(`${e.fewer ? `${e.fewer === 1 ? 'A lantern goes' : e.fewer + ' lanterns go'} out now that held when you rang` : `When you rang ${e.fell} would have fallen, and now ${e.falls || 'none'}`}. Look again, then ring`, 900);
        if (e.what === 'moved' && e.p === ui.me) say('Somebody has just moved it: nothing is done');
        if (e.what === 'together') say(e.name === me().name ? 'You have come in time: both courts begin together, at the first bell' : `${e.name} has come: both courts begin again together, at the first bell`, 900);
        if (e.what === 'late' && e.p === ui.me) say(`${s.players[e.by].name} has built on it since: it cannot be taken back`);
        if (e.what === 'reel' && e.p === ui.me && !struck) { struck = true; say(s.boons.includes('feet') ? 'You were struck, and stand on Sure feet: no deed is lost' : 'You were struck: one deed fewer at the next bell', 600); }
        if (e.what === 'has' && e.p === ui.me) say(`${s.players[e.by].name} is the ${ROLES[e.role].name} already: you are the ${ROLES[me().role].name}, who ${ROLES[me().role].says}`, 900);
        if (e.what === 'turn') {
            const now = s.players.filter((p) => p.on).length, p = me();
            if (many && now !== many) say(`${now === 1 ? 'You are alone now' : now + ' of you now'}: ${now > many ? 'each has less to do' : 'each has more to do'}, ${p.deeds} deeds at a bell`, 600);
            many = now;
            if (s.bell === TIRED) say(`The masks tire: after every bell each loses a heart now, and what falls by that brings no points${s.great ? '. The great one loses two, but never its last: that is yours to take' : '. The last two run'}`, 900);
            if (!s.masks.length) say('Nobody stands here. The bell rings by itself');
            if (s.bell === 1 && s.boons.includes('third')) say(`Third hand: ${p.deeds} deeds at this first bell`, 500);
            ui.lately.clear();
        }
        if (e.what === 'rears') say('It has lost half its hearts and rears up: nothing hurts it more before the next bell', 700);
        if (e.what === 'send' && ui.they) { const m = s.masks.find((o) => o.id === e.mask), who = e.p === ui.me ? 'You let' : `${s.players[e.p].name} lets`; say(m ? `${who} the ${MASKS[m.kind].name} run to ${list(ui.they.names)} after this bell, if it still stands. You: ${LOOT} for each lantern it puts out there, ${THROUGH} if nobody fells it. They: ${STRAY_PAYS} for felling it, and it has a heart more there` : 'No mask is sent over: what stands stays', 1000); }
        if (e.what === 'flees' && e.over && ui.they) say(`The ${MASKS[e.over - 1].name} runs to ${list(ui.they.names)}. Each lantern it puts out there brings you ${LOOT} points, and ${THROUGH} if nobody fells it`, 900);
        // What somebody else has just done to a mask is written beside it, before one does the same.
        if (e.what === 'deed') { if (e.p === ui.me) ui.lately.delete(e.mask); else ui.lately.set(e.mask, { by: e.p, deed: e.deed, at: performance.now(), sure: false }); }
        if (e.what === 'deed' && s.phase === PLAY && !s.masks.length) say('All of them have fallen: the bell rings by itself');
        if (e.what === 'undone') for (const [id, o] of ui.lately) if (o.by === e.p) ui.lately.delete(id);
        if (e.what === 'turn' && s.bell === 1 && s.court === s.courts && s.court % 3) say(LAST, 900);
        if (e.what === 'turn' && s.bell === 1 && s.court % 3 === 0) say((s.court === s.courts ? LAST + '. ' : '') +'A great mask. It calls others for as long as it stands. Fell it, and once the bell has rung out the others run. At half its hearts it rears up, and nothing hurts it more before the next bell', 1100);
        if (e.what === 'door') { const b = boonOf(e.boon); say(`${e.tie ? 'You pointed at different ones, and chance took ' : ''}${b.name}: ${b.says}`, 600); }
        if (e.what === 'turn' && s.bell === 2 && s.court === 1 && s.players.some((p) => p.on && p.computer)) say('Right click one of the buttons about a mask, and a partner does that. Right click a mask to say you take it', 900);
        if (e.what === 'turn' && s.bell === 1 && s.court === 1) say('Click a mask for what you can do to it. You walk there by yourself', 900);
        if (e.what === 'turn') { const n = s.coming.find((o) => o.stray); if (n) say(`A ${MASKS[n.kind].name} has run from ${list(ui.they?.names || [])} and comes here next. It has a heart more than others. Fell it for ${STRAY_PAYS} points more: each lantern it puts out brings them ${LOOT}`, 900); }
        if (e.what === 'bell') { ui.chosen = -1; ui.hint = null; }
    }
    watch(s); sending(s);
    // (Of the people in the other court only those are waited for who are wanted for a new run.)
    if (room.where !== 'here') comings.look(g.at.map((h, i) => ({ ...seatOf(g, i), done: s.phase === OVER ? !!seatOf(g, i).next : !housemate(i) || ready(g, i) })), ui.me, s.phase === PLAY || s.phase === DOORS || s.phase === OVER);
    if (watching && !ui.they) watch_(false);
    // (What the last bell there brought is seen for a while before the last page comes back.)
    if (watching) { $('watched').textContent = ui.they.over ? `${list(ui.they.names)}: at the end, with ${ui.they.points}${ui.they.more ? ' up to now' : ''}` : `${list(ui.they.names)}, court ${ui.they.court}, bell ${ui.they.bell}`; if (!ui.they.over) lingers = LINGERS; else if (!--lingers) { watch_(false); shown = ''; } }
    if (quiet && !--quiet) $('say').textContent = '';
    // (How the court ended is seen first; then the doors stand before it.)
    const p = me(), mine = s.phase === PLAY && !!without(s, p), now = JSON.stringify([s.phase, s.phase === DOORS && s.t > 80, p.done, mine, s.court, s.players.map((o) => o.door), s.phase === OVER && s.t > LINGER, s.phase === OVER && ui.they && [ui.they.court, ui.they.over, g.counted, s.points]]);
    if (now === shown) return;
    shown = now;
    const play = s.phase === PLAY;
    $('done').disabled = $('hint').disabled = !play; $('undo').disabled = !mine;
    $('done').textContent = !play ? 'The bell' : p.done ? 'I\u2019m not done' : 'Ring the bell'; $('done').classList.toggle('on', p.done);
    $('doors').hidden = s.phase !== DOORS || s.t <= 80;
    if (s.phase === DOORS) doors(s);
    if (s.phase === OVER && s.t > LINGER) finish(s);
}
function doors(s) {
    const { lit, got, again } = s.ended;
    const all = s.players.filter((p) => p.on && !p.computer), there = all.filter((p) => !p.away), vote = tally(there.map((p) => p.door));
    $('vote').hidden = all.length < 2; $('toss').hidden = !vote?.tied;
    $('vote').textContent = asking(all.length, vote, me().door, list(there.filter((p) => p.door < 0 && p.i !== ui.me).map((p) => p.name)));
    $('ended').textContent = `Court ${s.court} is clear`;
    $('lit').textContent = `${lit} ${lit === 1 ? 'lantern' : 'lanterns'} lit: +${got}.${again ? ' One more is lit again.' : ''} ${s.courts - s.court === 1 ? 'One court' : s.courts - s.court + ' courts'} to go${s.courts - s.court === 1 ? ', the last: every lantern that burns at its end brings 100 more' : ''}`;
    const great = MASKS[greatOf(s.court + 1)]; $('great').hidden = !great;
    if (great) $('great').textContent = `Behind each of them stands ${great.name}, a great mask: it ${great.says}`;
    // (The cards stay the same ones while people point: a new one would lose the click that is on its way.)
    const cards = $('door-list'), key = JSON.stringify([s.runs, s.court, s.doors]);
    if (cards.dataset.key !== key) {
        cards.dataset.key = key;
        cards.replaceChildren(...s.doors.map((_, k) => { const b = document.createElement('button'); b.innerHTML = '<div></div><strong></strong><span></span><em></em><i></i><small></small>'; b.className = 'door'; b.addEventListener('click', () => tell(OPS.DOOR, k)); return b; }));
        s.doors.forEach((d, k) => { cards.children[k].children[0].innerHTML = SIGNS[d.boon]; });
    }
    s.doors.forEach((d, k) => {
        const b = cards.children[k], boon = boonOf(d.boon), who = s.players.filter((p) => p.on && !p.computer && p.door === k).map((p) => (p.i === ui.me ? 'You' : p.name)), thorn = [d.more && 'more masks', d.tough && 'each with a heart more'].filter(Boolean).join(', ');
        ['', boon.name, boon.says, thorn ? 'But ' + thorn : 'No more masks than usual', d.worth > 1 ? `Points times ${d.worth}` : 'Points as they are', who.join(', ')].forEach((t, i) => { if (i) b.children[i].textContent = t; });
        b.classList.toggle('mild', !thorn);
        b.classList.toggle('on', s.players[ui.me].door === k);
    });
}
$('toss').addEventListener('click', () => tell(OPS.DOOR, CHANCE));
function finish(s) {
    const on = s.players.filter((p) => p.on), { before } = me();
    kept.book = me().book; keep();
    $('won').textContent = s.won ? `All ${{ 3: 'three', 6: 'six', 9: 'nine' }[s.courts] || s.courts} courts` : `The last lantern went out in court ${s.court}`;
    $('sum').textContent = s.points;
    const many = on.length > 1 ? `with ${on.length} playing` : 'alone';
    $('than').textContent = !before ? `Your first run ${many}` : s.points > before ? `The best yet ${many}: before it was ${before}` : `The best ${many} is ${before}`;
    const row = (label, f) => `<tr><th>${label}</th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr>` + row('Role', (p) => ROLES[p.role].name) + row('Deeds', (p) => p.did.deeds) + row('Felled by hand', (p) => p.did.felled) + row('Times struck', (p) => p.did.reeled);
    $('table').querySelectorAll('.who').forEach((td, k) => { td.textContent = [...(on[k].past || []), on[k].i === ui.me ? 'you' : on[k].name].join(', then ').replace(/^you$/, 'You'); });
    $('most').textContent = `Most felled at one bell: ${s.best}`;
    // Against another court: who has more, once both have come to the end.
    const { they } = ui, duels = me().book?.duels, verb = they && they.names.length > 1;
    $('against').hidden = !they; $('look').hidden = !they || they.over;
    if (they) $('against').textContent = !they.ended ? `${list(they.names)} ${verb ? 'are' : 'is'} still in court ${they.court}` : `${s.points > they.points ? `You win, ${s.points} against ${they.points}` : s.points < they.points ? `${list(they.names)} ${verb ? 'win' : 'wins'}, ${they.points} against ${s.points}` : `A dead heat, ${s.points} each`}${duels?.runs > 1 ? `. You have won ${duels.won} of ${duels.runs}` : ''}`;
    // (Where the points of both came from, court by court.)
    if (!they || they.by) {
        const sides = they ? they.by : [byCourt(s)], n = sides[0].length;
        $('courts').innerHTML = (they ? '<tr><th></th><td class="who"></td><td class="who"></td></tr>' : '') + sides[0].map((_, k) => (sides.every((a) => a[k] === '-') ? '' : `<tr><th>${k === n - 1 ? 'Lanterns at the end, 100 each' : 'Court ' + (k + 1)}</th>${sides.map((a) => `<td>${a[k]}</td>`).join('')}</tr>`)).join('');
        // (Which door each took, and what the masks did that ran from one to the other: that is where a run is won.)
        if (they) {
            const { taken } = s, card = (list_, k) => (list_[k] ? boonOf(list_[k].boon).name + (list_[k].worth > 1 ? ` \u00d7${list_[k].worth}` : '') : '');
            [...$('courts').querySelectorAll('tr')].slice(2).forEach((tr, k) => { if (k + 1 < n - 1) [they.taken, taken].forEach((l, i) => { if (card(l, k)) { const em = document.createElement('small'); em.textContent = card(l, k) + ' '; tr.children[i + 1].prepend(em); } }); });
            const back = sentOf(room.state, 1 - room.state.at[ui.me]), told = [[`Sent to ${list(they.names)}`, they.sent, 'you', 'them'], ['Sent to you', back, 'them', 'you']].filter(([, o]) => o.length).map(([label, all, from, to]) => { const sum = (k) => all.reduce((a, o) => a + o[k], 0); return `${label}: ${all.length} ${all.length === 1 ? 'mask' : 'masks'}, ${sum('out')} ${sum('out') === 1 ? 'lantern' : 'lanterns'} put out. +${sum('brought')} for ${from}, +${sum('cost')} for ${to}`; });
            $('ran').replaceChildren(...told.map((t) => { const line = document.createElement('div'); line.textContent = t; return line; }));
        }
        $('ran').hidden = !they || !$('ran').textContent;
        $('courts').querySelectorAll('.who').forEach((td, k) => { td.textContent = k ? 'You' : list(they.names); });
    }
    $('courts').hidden = they && !they.by; if (!they || !they.by) $('ran').hidden = true; if (they) $('than').textContent = '';
    $('over').hidden = watching; $('acts').hidden = true; if (!watching) say('');
}
/** Whoever is done with their run may watch the other court until that is done too. */
const LINGERS = 240;
let watching = false, lingers = LINGERS;
function watch_(on) {
    if (on === watching) return;
    watching = on; say('');
    const s = room && room.state && (on ? room.state.runsOf[1 - room.state.at[ui.me]] : court());
    view.fresh(s ? s.events.at(-1)?.id || 0 : 0);
    $('watching').hidden = !on; if (s && court().phase === OVER) $('over').hidden = on;
}
const onlooker = { ...ui, me: -1, asks: [], points: [], lately: new Map(), chosen: -1, hint: null, they: null, still: true, word: () => '', speaks: () => false };
$('look').addEventListener('click', () => watch_(true)); $('enough').addEventListener('click', () => watch_(false));

// --- the hands -----------------------------------------------------------------------------------

canvas.addEventListener('pointermove', (e) => { ui.still = false; ui.x = e.clientX; ui.y = e.clientY; ui.square = squareAt(e); });
const squareAt = (e) => view.squareAt(e.clientX, e.clientY, live() && court());
let opened = -1e9;
canvas.addEventListener('pointerdown', (e) => {
    ui.x = e.clientX; ui.y = e.clientY; ui.square = squareAt(e);
    if (!live() || court().phase !== PLAY || e.button) return;
    // (Under a button that can do nothing, or beside one, another mask is what one means.)
    const s = court(), p = me(), at = view.buttonAt(e.clientX, e.clientY), other = s.masks.some((o) => o.id !== ui.chosen && o.y * WIDE + o.x === ui.square), b = other && at && !at.ok ? null : at;
    // (A second click right after the one that brought the buttons up was not meant for them.)
    if (b && performance.now() - opened < 250) return;
    if (b) { deal(b.deed, b.id, b.turn, b.f); ui.still = true; return; }
    if (gone && performance.now() - gone.at < 1200 && gone.spots.some((o) => Math.hypot(e.clientX - o.x, e.clientY - o.y) < o.r + 12)) { say('It has just been moved by somebody else: nothing is done'); return; }
    // (Just beside one of the buttons one meant the button.)
    if (!other && view.buttons().some((o) => Math.hypot(e.clientX - o.x, e.clientY - o.y) < o.r + 12)) { say('Just beside the button: nothing is done'); return; }
    // On what somebody asks for: the buttons come up about that mask, and the one it is about is marked.
    const ask = view.askAt(e.clientX, e.clientY);
    if (ask) {
        const m = s.masks.find((o) => o.id === ask.id);
        ui.chosen = ask.id; opened = performance.now(); ui.hint = { walk: null, ...ask };
        const to = approach(s, p, ask.deed, m, ask.f);
        say(ask.by === ui.me ? 'This is what you have asked the others to do' : to ? `${s.players[ask.by].name} asks for the marked button: click it to do it` : `${s.players[ask.by].name} asks for this, and you cannot do it: ${p.done ? 'you have rung already' : whyNot(s, p, ask.deed, m, ask.f)}`);
        return;
    }
    ui.hint = null;
    const x = ui.square % WIDE, y = (ui.square - x) / WIDE, m = s.masks.find((o) => o.x === x && o.y === y);
    if (ui.sending) {
        ui.sending = false;
        if (mayRun(s, m)) tell(OPS.SEND, m.id); else say(!m ? 'None is sent' : m.stray ? 'That one came from the other court: it does not run back' : 'A great mask does not run');
        return;
    }
    if (m) {
        // (With nothing left to do, and nobody to ask for it, no buttons come up that would only be in the way.)
        if (!p.deeds && !s.players.some((o) => o.on && o !== p)) { ui.chosen = -1; say('You have no deeds left before this bell. Ring it, or take something back'); return; }
        ui.chosen = ui.chosen === m.id ? -1 : m.id; opened = performance.now();
        const by = s.takes.findIndex((id, i) => id === m.id && i !== ui.me);
        if (ui.chosen >= 0 && by >= 0) say(`${s.players[by].name} has said they take this one`);
        return;
    }
    ui.chosen = -1;
    if (left.some((o) => o.square === ui.square)) { say('A mask stood there a moment ago: you stay where you are'); return; }
    if (ui.square >= 0 && (x !== p.x || y !== p.y)) { if (reach(s, p).has(ui.square)) tell(OPS.WALK, x, y); else say(p.steps ? 'Too far to walk before the bell' : 'No steps left before the bell'); }
});
canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!live()) return;
    const s = court(), b = ui.chosen >= 0 && view.buttonAt(e.clientX, e.clientY), company = s.phase === PLAY && s.players.some((p) => p.on && p.i !== ui.me), square = squareAt(e), m = s.masks.find((o) => o.y * WIDE + o.x === square);
    // On a button about a mask: this is what one asks for, of whoever can; a partner played by the computer does it.
    if (b && company) { tell(OPS.ASK, b.deed, b.id, b.turn, stands(s.masks.find((o) => o.id === b.id)), b.f + 1); ui.chosen = -1; return; }
    if (ui.chosen >= 0) { ui.chosen = -1; return; }
    // On the sign of what one has asked for: this takes it back.
    const ask = company && view.askAt(e.clientX, e.clientY);
    if (ask) { if (ask.by === ui.me) { tell(OPS.ASK, ask.deed, ask.id, ask.turn, stands(s.masks.find((o) => o.id === ask.id)), ask.f + 1); say('You ask for it no longer'); } else say(`${s.players[ask.by].name} asks for this. Click it to see what`); return; }
    // On a mask: "I'll take this one".
    if (m && company) { tell(OPS.TAKE, m.id); return; }
    if (square >= 0 && talk && talk.voice.with) { talk.point({ square }); pointed(ui.me, { square }); }
});
const done = () => { ui.chosen = -1; tell(OPS.DONE); }, undo = () => tell(OPS.UNDO);
/** The first thing the computer would do in one's place, shown on the court: where to stand, and which button. */
function hint() {
    const s = court(), best = search(s, me(), 5), first = best.words.find((w) => w[0] === OPS.DEED), step = best.words[0]?.[0] === OPS.WALK ? best.words[0].slice(1) : null;
    ui.hint = null;
    if (!first) { ui.chosen = -1; if (step) ui.hint = { walk: step }; const out = ring(s).court.lamps.filter((l, i) => s.lamps[i].lit && !l.lit).length; say((step ? 'The hint would only go there, and ring' : 'The hint sees nothing better to do') + (out && !s.players.some((o) => o.on && o !== me() && o.deeds) ? `, although ${out === 1 ? 'a lantern goes' : out + ' lanterns go'} out` : ''), 500); return; }
    const [, deed, id, turn] = first, there = copy(s), p = there.players[ui.me];
    if (step) walk(there, p, ...step);
    const f = deed === PUSH ? can(there, p, PUSH, there.masks.find((m) => m.id === id)).f : -1;
    ui.chosen = id; ui.hint = { walk: step, deed, id, turn, f };
    // The whole of it in words; on the court, its beginning.
    const all = copy(s);
    say(`The hint would ${sentence(carryOut(all, all.players[ui.me], best.words))}${step ? '. It begins on the green stone' : ''}`, 900);
}
let idled = '';
/** The mask that is chosen runs to the other court after this bell, or stays after all. */
function send() {
    const s = court(), m = s.masks.find((o) => o.id === (ui.chosen >= 0 ? ui.chosen : s.send));
    if (!s.beside) { say('Masks run by turns: one from here, then one from there. Yours has run, so the next is theirs, and then you may send one again', 800); return; }
    // (With none chosen yet the next click on a mask says which: also when one has no deeds left.)
    if (!mayRun(s, m)) { ui.sending = !ui.sending; ui.chosen = -1; if (ui.sending) say(`Now click the mask that is to run to ${list(ui.they.names)} after this bell, if it still stands. There it has a heart more. ${LOOT} points for you for each lantern it puts out, ${THROUGH} if nobody fells it; ${STRAY_PAYS} for them if they do`, 1500); else say(''); return; }
    tell(OPS.SEND, m.id); ui.chosen = -1; ui.sending = false;
}
const LAST = 'The last court: every lantern that burns at its end brings 100 points more';
/** How the other court stood when it was last looked at: { at, points }. */
let theirs = null, /* For how long it still says what a mask of one's own has brought. */ gains = 0;
/** What that button says: which mask it would be, and why none can be sent just now. */
function sending(s) {
    const b = $('send'), they = ui.they; b.hidden = !they || they.over; if (b.hidden) return;
    const m = s.masks.find((o) => o.id === ui.chosen), now = s.masks.find((o) => o.id === s.send), name = (o) => MASKS[o.kind].name, text = ui.sending ? 'Which one? Click it' : !s.beside ? 'The next to run is theirs' : m && m !== now && mayRun(s, m) ? `Let the ${name(m)} run over` : now ? `Keep the ${name(now)} here` : 'Let one run over';
    if (s.phase !== PLAY || !s.beside) ui.sending = false;
    b.disabled = s.phase !== PLAY; b.classList.toggle('not', !s.beside); b.classList.toggle('wait', !!ui.sending); b.classList.toggle('on', !!now && !b.disabled); if (b.textContent !== text) b.textContent = text;
}
const DONE = ['pushed', 'turned', 'changed places with', 'called'];
/** Does something to a mask; whoever stands too far for it walks there first. */
function deal(deed, id, turn, f = -1) {
    const s = court(), p = me(), m =s.masks.find((o) => o.id === id), to = m && approach(s, p, deed, m, f);
    ui.hint = null;
    // (Before a deed is spent on nothing it is said once.)
    const idle = to && deed === PUSH && f >= 0 && ((m.rears && m.hp === m.rears && 'It has reared up: nothing takes a heart from it before the next bell') || (m.bumped && !free(s, m.x + [0, 1, 0, -1][f], m.y + [-1, 0, 1, 0][f]) && !s.masks.some((o) => o.x === m.x + [0, 1, 0, -1][f] && o.y === m.y + [-1, 0, 1, 0][f]) && 'A wall or a lantern hurts a mask once a bell, and has hurt this one: it would lose nothing'));
    if (idle && idled !== `${s.court} ${s.bell} ${id} ${f}`) { idled = `${s.court} ${s.bell} ${id} ${f}`; say(`${idle}. Once more, if you still want to`, 700); return; }
    if (!to) { if (m) { const why = p.done ? 'you have rung already' : whyNot(s, p, deed, m, f); say(why[0].toUpperCase() + why.slice(1), 600); } return; }
    // (Two people with the same thought, one a moment behind: one is asked before it is done twice.)
    const o = ui.lately.get(id);
    if (o && !o.sure && performance.now() - o.at < 4000) { o.sure = true; say(`${s.players[o.by].name} has just ${DONE[o.deed]} it. Once more, if you still want to`); return; }
    if (to.steps) tell(OPS.WALK, to.x, to.y, id, stands(m));
    tell(OPS.DEED, deed, id, turn, stands(m));
    // (The buttons give the court free again.)
    ui.chosen = -1;
}
addEventListener('keydown', (e) => {
    if (!live() || court().phase !== PLAY || !$('start').hidden || e.repeat) return;
    const s = court(), p = me(), key = e.key.toLowerCase(), way = ['arrowup', 'arrowright', 'arrowdown', 'arrowleft'].indexOf(key);
    if (way >= 0) { const x = p.x + [0, 1, 0, -1][way], y = p.y + [-1, 0, 1, 0][way]; tell(OPS.WALK, Math.max(0, x), Math.max(0, y)); }
    if (key === 'enter' || key === ' ') { e.preventDefault(); done(); }
    if (key === 'z' || key === 'backspace') undo();
    if (key === 'h') hint();
    if (key === 'escape') ui.chosen = -1;
    const m = s.masks.find((o) => o.id === ui.chosen) || s.masks.find((o) => o.y * WIDE + o.x === ui.square), deed = { f: [PUSH, 1], q: [TURN, 3], e: [TURN, 1], r: [TURN, 2], x: [SWAP, 1], c: [PULL, 1] }[key];
    if (m && deed && (deed[0] !== PULL || p.role === 3)) deal(deed[0], m.id, deed[1]);
});
for (const [id, f] of [['done', done], ['undo', undo], ['hint', hint], ['send', send], ['join', sit], ['again', again]]) $(id).addEventListener('click', f);
$('go').addEventListener('click', () => { kept.name = $('name').value.trim(); keep(); begin(); });
/** What the first page's buttons do while one has a run or sits at a table. */
function labels() {
    const there = room && room.where !== 'here', over = room && room.state && court().phase === OVER, all = there ? everybody(room.state) : [], first = there && firstOf(room.state, all);
    // (With nobody else at the table there is nobody to ask; and to agree is another thing than to ask.)
    $('resume').textContent = over ? 'Back to the table' : 'Go on with the run'; $('go').textContent = !there || all.length < 2 ? 'Start' : !over && me().next ? 'Take back the wish for a new run' : first && first !== me() ? `A new run, as ${first.name} asks` : 'Ask for a new run';
}
$('back').addEventListener('click', () => { labels(); const there = room && room.where !== 'here'; menu(there ? 'You are still at the table, and the others wait for you. If you leave it, the computer goes on for you' : ''); $('resume').hidden = !there; $('over').hidden = true; $('start').hidden = false; });
// Out to the first page, where one gets up from a table, and in again: the run waits.
const shows = [];
$('out').addEventListener('click', () => { kept.mode = room.state.mode; for (const f of shows) f(); labels(); menu(room.where !== 'here' ? 'You are still at the table. If you leave it, the computer goes on for you' : ''); $('start').hidden = false; $('acts').hidden = true; $('resume').hidden = false; });
$('resume').addEventListener('click', () => { $('start').hidden = true; $('acts').hidden = false; });
addEventListener('resize', () => view?.size());
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); if (name === 'mode') { $('mode-says').textContent = MODES[kept.mode].says; $('mates').hidden = kept.mode !== TOGETHER; } if (name === 'role') $('does').textContent = `${ROLES[kept.role].name} ${ROLES[kept.role].says}.`; };
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('name').value = kept.name; $('where').value = kept.where; menu('');

if (!view) { $('go').disabled = $('join').disabled = true; menu('The court is drawn in 3D, and this computer has nothing to draw it with (Vulkan 1.3).'); }
/** What stands behind the first page. */
const waiting = Object.assign(createState(7, [{ name: '' }, { name: '' }]), { court: 4 });
function frame() {
    requestAnimationFrame(frame);
    if (!room) { view.still(waiting); return; }
    if (page.running) { room.frame(held()); news(); }
    if (live()) { if (watching) view.draw(room.state.runsOf[1 - room.state.at[ui.me]], onlooker); else view.draw(court(), ui); }
}
// (Until all is there the first page shows nothing that could be clicked or typed into in vain.)
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
if (view) { globalThis.bellcourt = page; requestAnimationFrame(frame); }
