// main.js — the page: one person's hands on the game (game.js, in a room of
// lib/together), seen through view.js.
import { WIDE, BOONS, ROLES, MASKS, PUSH, TURN, SWAP, PULL, reach, approach, ring, can, copy, walk, stands, free } from "./court.js";
import { mayRun, PLAY, DOORS, OVER, OPS, TIRED, STRAY_PAYS, LOOT, THROUGH, greatOf, createState, present, without } from "./rules.js";
import { carryOut, sentence, whyNot, signOf } from "./intent.js";
import { put, explains, FACES, ROLE } from "./marks.js";
import { createTale } from "./tale.js";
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
import { tally, CHANCE } from "/lib/together/votes.js";

const $ = (id) => document.getElementById(id), canvas = $('court'), view = await createView(canvas, $('night'));
const kept = { partners: 1, wit: 60, role: 0, mode: TOGETHER, courts: 3, loud: 0.7, name: '', where: '', book: null, ...JSON.parse(localStorage.getItem('bellcourt') || '{}') };
const keep = () => localStorage.setItem('bellcourt', JSON.stringify(kept));
const sound = createSound(kept.loud); for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => sound.begin(), true);
$('table-says').after(slider(kept.loud, (v) => { kept.loud = v; sound.loud(v); keep(); }, () => sound.play('bell', SOUNDS.bell, { g: 0.5, wet: 0.5 })));
const boonOf = (id) => BOONS.find((b) => b.id === id);
const ui = { me: 0, x: 0, y: 0, square: -1, chosen: -1, hint: null, boon: (id, long) => boonOf(id)[long ? 'says' : 'name'], points: [], asks: [], /* The first deed there is, for the hand that shows it: { id, sign }. */ lesson: null, /* Mask -> what somebody else has done to it since the bell. */ lately: new Map(), says: false, /* What is to be told of the other court. */ they: null, word, speaks: (i) => !!talk && housemate(i) && talk.voice.speaks(i) };
/** The run this person plays in; and whether the person in seat i plays in it too. */
const court = () => runOf(room.state, ui.me), housemate = (i) => room.state.at[i] === room.state.at[ui.me];
let heardOf = { run: -1, n: 0 };
/** The word somebody has just said; to "I can't" the reason, when one can be seen. */
function word(i) {
    const w = talk && housemate(i) && talk.word(i), s = room && court(), p = s && s.players[i];
    if (w !== 'cannot' || !p || s.phase !== PLAY) return WORDS[w] || '';
    const far = ui.asks.some((o) => o.by !== i && !approach(s, p, o.deed, s.masks.find((m) => m.id === o.id), o.f));
    return WORDS[w] + (!p.deeds ? ' {hand}0' : far ? ' {foot}' : '');
}
let talk = null, comings = null, wants = null, room = null, run = -1, seen = 0, shown = '', quiet = 0, arrived = false, struck = false, many = 0, wished = '';
export const page = { ui, view, running: true, begin, step, get state() { return room && room.state && court(); }, get room() { return room; } };

const me = () => court().players[ui.me], tell = (...bytes) => room.say(bytes), live = () => room && (room.where === 'here' || room.seated);
/** A line at the top for a while; {names} in it are signs (marks.js). */
function say(text, frames = 300) { put($('say'), text); quiet = frames; }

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
    if (at && at.square >= 0 && word === 'back' && court()?.phase === PLAY && housemate(seat)) { pointed(seat, at); say(`${seat === ui.me ? 'You' : court().players[seat].name}: {ccw}?`); return; }
    const s = court(), e = word === 'back' && s && s.phase === PLAY && housemate(seat) && s.events.findLast((o) => o.what === 'deed' && o.p !== seat && s.players[o.p] && !s.players[o.p].computer), m = e && s.masks.find((o) => o.id === e.mask); if (!e) return;
    if (m) pointed(seat, { square: m.y * WIDE + m.x });
    say(`${seat === ui.me ? 'You' : s.players[seat].name}{to}${e.p === ui.me ? 'You' : s.players[e.p].name}: {ccw}?`);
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
        if (who || !by) { ui.chosen = -1; say(`${who ? who.name : ''} ${m ? '{swap}{mask}' : '{broken}'}`); } else if (!m) ui.chosen = -1;
    }
    about = ui.chosen >= 0 ? { id: ui.chosen, now } : null;
    // What was asked for is no more to be done once the mask stands another way.
    ui.asks = s.asks.flatMap((ask, by) => (ask && s.players[by].on && s.masks.some((q) => q.id === ask[1] && stands(q) === ask[3]) ? [{ by, deed: ask[0], id: ask[1], turn: ask[2], f: ask[4] }] : []));
    ui.says = !!$('say').textContent;
}
function hush() { if (talk) talk.close(); talk = comings = wants = null; $('talk').replaceChildren(); ui.points = []; }
function enter() {
    if (!talk || talk.room !== room) { hush(); talk = new Talk(room, { onpoint: pointed, note: say, onsaid: backWhat, how: '' }); comings = new Comings({ goesOn: true, plays: true, without: (seat) => tell(WITHOUT, seat) }); wants = new Asking((how) => tell(ANSWER, how)); $('talk').replaceChildren(wants.box, comings.box, talk.bar); }
    ui.me = room.seat; ui.chosen = -1; run = -1; say('');
    many = 0; watch_(false);
    $('start').hidden = $('over').hidden = $('resume').hidden = true; $('acts').hidden = false;
}
const GOES_ON = 'The table is gone. {pc} plays the others';
async function sit() {
    if (room && room.where !== 'here') { hush(); room.close(); room = null; $('resume').hidden = true; labels(); menu('You have left the table. {pc} plays for you'); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    if (!kept.where) { menu('Where?'); $('where').focus(); return; }
    const [host, port] = kept.where.split(':');
    menu(`Going to ${host}\u2026`);
    try {
        room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', kept: kept.book, onclose: (why, left) => { hush(); if (left) { room = left; if ($('start').hidden) say(GOES_ON, 900); else menu(GOES_ON); return; } room = null; $('over').hidden = $('acts').hidden = $('doors').hidden = true; $('start').hidden = false; menu(why); } });
        arrived = true; menu(''); enter();
    } catch (e) { menu(e.message + '.'); }
}
function menu(text) { put($('table-says'), text); $('join').textContent = room && room.where !== 'here' ? 'Leave' : 'Join'; }
/** Whether this person has moved: whoever does not for long can be gone on without. */
const stirs = watchMoves(), held = () => (stirs() ? 1 : 0);
function step() { room.once(held()); news(); }

/** What has happened that this person is to be told in words, and what the page's own parts show. */
function news() {
    if (!live()) return;
    const g = room.state, s = court();
    // Whoever comes to an empty table begins a run there; to others one goes along.
    if (arrived) { arrived = false; if (room.who.filter(Boolean).length === 1) tell(OPS.RUN, kept.partners, kept.wit, kept.mode, kept.courts); else { const by = (r) => present(r).map((p) => `{p${p.i}}${p.i === ui.me ? 'You' : p.name}`).join(' '); say(g.runsOf.length > 1 ? `${by(s)}  :  ${by(g.runsOf[1 - g.at[ui.me]])}` : by(s) + (s.phase !== PLAY ? '   You: {slow}{bell}' : ''), 1200); } tell(OPS.ROLE, kept.role); }
    if (s.runs !== run) { ui.sending = false; theirs = null; seen = run < 0 && room.where !== 'here' ? s.events.at(-1)?.id || 0 : 0; run = s.runs; shown = ''; ui.chosen = -1; watch_(false); view.fresh(seen); $('over').hidden = true; $('acts').hidden = false; }
    ui.they = others(g, g.at[ui.me]);
    // A great strike of theirs is told, once both have come to that bell.
    if (ui.they?.then) {
        const { then } = ui.they, at = `${then.court} ${then.bell}`, more = theirs && theirs.at !== at ? then.points - theirs.points : 0;
        if (!theirs || theirs.at !== at) theirs = { at, points: then.points };
        if (more > 149 && s.phase !== OVER) say(`${list(ui.they.names)}: {broken}${then.fell} +${more}`, 700);
    }
    // What a mask that ran from here has done over there.
    if (heardOf.run !== s.runs) heardOf = { run: s.runs, n: ui.they?.told.length || 0 };
    while (ui.they && heardOf.n < ui.they.told.length) { const o = ui.they.told[heardOf.n++], name = `${FACES[o.kind]}{to} ${list(ui.they.names)}:`; say(`${name} ${{ came: '{hits}', out: `{out} +${LOOT}`, fell: `{broken} \u2212${o.got}`, stays: `{ok} +${THROUGH}` }[o.what]}`, 900);
        if (o.what === 'out' || o.what === 'stays') { put($('gain'), `+${o.what === 'out' ? LOOT : THROUGH} ${FACES[o.kind]}{to}${o.what === 'out' ? '{out}' : '{ok}'} ${list(ui.they.names)}`); gains = 480; } }
    if (gains && !--gains) put($('gain'), '');
    document.body.classList.toggle('ended', s.phase === OVER);
    // Who wants another run, and whom that waits for.
    const people = everybody(g), first = firstOf(g, people), what = (next) => `a new run, ${MODES[next[2]].name.toLowerCase()}, ${next[3]} courts`;
    wants?.look(g, people, me(), s.phase === OVER, what, (p) => runOf(g, p.i).phase === OVER);
    const wish = s.phase !== OVER ? '' : wishes(first, me(), list(people.filter((p) => !p.next && !p.away).map((p) => p.name)), first && what(first.next));
    if (wish !== wished) { const lapsed = !wish && s.phase === OVER && wished.startsWith('You: '); wished = wish; $('waits').textContent = lapsed ? 'Somebody left: \u201cAgain\u201d once more' : wish; }
    for (const e of s.events) {
        if (e.id <= seen) continue;
        seen = e.id; sound.hear(e, s, ui.me);
        if (e.what === 'again' && e.p === ui.me) say(e.fewer ? `Look again: {out}${e.fewer}` : `Look again: {broken}${e.fell}{to}${e.falls || 0}`, 900);
        if (e.what === 'moved' && e.p === ui.me) say('{swap}{mask} {no}');
        if (e.what === 'together') say(`${e.name === me().name ? 'You are' : `${e.name} is`} here: both from {bell}1`, 900);
        if (e.what === 'late' && e.p === ui.me) say(`{ccw}{no} ${s.players[e.by].name}`);
        if (e.what === 'reel' && e.p === ui.me && !struck) { struck = true; say(s.boons.includes('feet') ? '{hits}You   {hand}{ok}' : '{hits}You   \u22121{hand}', 600); }
        if (e.what === 'has' && e.p === ui.me) say(`${s.players[e.by].name} is ${ROLES[e.role].name}. You: ${ROLE[me().role]}${ROLES[me().role].name}`, 900);
        if (e.what === 'turn') {
            const now = s.players.filter((p) => p.on).length, p = me();
            if (many && now !== many) say(`${s.players.filter((o) => o.on).map((o) => `{p${o.i}}`).join('')}   You {hand}${p.deeds}`, 600);
            many = now;
            if (s.bell === TIRED) say('{bell}{to}{mask}\u22121{heart}', 900);
            if (!s.masks.length) say('{mask}0{to}{bell}');
            if (s.bell === 1 && s.boons.includes('third')) say(`Third hand {hand}${p.deeds}`, 500);
            // (The first bell of a run is played with a hand that shows a first deed, until one has done something.)
            ui.lesson = s.bell === 1 && s.court === 1 && p.on ? firstDeed(s, p) : null;
            ui.lately.clear();
        }
        if (e.what === 'deed' && e.p === ui.me) ui.lesson = null;
        if (e.what === 'rears') say('{held}{to}{bell}', 700);
        if (e.what === 'send' && ui.they) { const m = s.masks.find((o) => o.id === e.mask); say(m ? prize(m.kind) : '{run}{no}', 1000); }
        if (e.what === 'flees' && e.over && ui.they) say(prize(e.over - 1), 900);
        // What somebody else has just done to a mask is written beside it, before one does the same.
        if (e.what === 'deed') { if (e.p === ui.me) ui.lately.delete(e.mask); else ui.lately.set(e.mask, { by: e.p, deed: e.deed, at: performance.now(), sure: false }); }
        if (e.what === 'deed' && s.phase === PLAY && !s.masks.length) say('{mask}0{to}{bell}');
        if (e.what === 'undone') for (const [id, o] of ui.lately) if (o.by === e.p) ui.lately.delete(id);
        if (e.what === 'turn' && s.bell === 1 && (s.court === s.courts || s.court % 3 === 0)) say([s.court === s.courts && `{court}${s.court}: {lantern}+100`, s.great && `${FACES[s.great]}{broken}{to}{run}{run}`].filter(Boolean).join('     '), 900);
        if (e.what === 'door') say(`${e.tie ? '{die} ' : ''}${boonOf(e.boon).name}`, 500);
        if (e.what === 'turn' && s.bell === 2 && s.court === 1 && s.players.some((p) => p.on && p.computer)) say(`Right click {cw}{to} {p${s.players.find((p) => p.on && p.computer).i}}`, 900);
        if (e.what === 'turn') { const n = s.coming.find((o) => o.stray); if (n) say(`${list(ui.they?.names || [])}{to}${FACES[n.kind]}   {broken} +${STRAY_PAYS}   {out} \u2212${LOOT}`, 900); }
        if (e.what === 'bell') { ui.chosen = -1; ui.hint = ui.again = null; }
    }
    watch(s); sending(s);
    // (Of the people in the other court only those are waited for who are wanted for a new run.)
    if (room.where !== 'here') { comings.look(g.at.map((h, i) => ({ ...seatOf(g, i), done: s.phase === OVER ? !!seatOf(g, i).next : !housemate(i) || ready(g, i) })), ui.me, s.phase === PLAY || s.phase === DOORS || s.phase === OVER); talk.among(comings.others); }
    if (watching && !ui.they) watch_(false);
    // (What the last bell there brought is seen for a while before the last page comes back.)
    if (watching) { put($('watched'), `{eye} ${list(ui.they.names)}   ${ui.they.over ? `{ok} ${ui.they.points}${ui.they.more ? '+' : ''}` : `{court}${ui.they.court}  {bell}${ui.they.bell}`}`); if (!ui.they.over) lingers = LINGERS; else if (!--lingers) { watch_(false); shown = ''; } }
    if (quiet && !--quiet) put($('say'), '');
    // (How the court ended is seen first; then the doors stand before it.)
    const p = me(), mine = s.phase === PLAY && !!without(s, p), now = JSON.stringify([s.phase, s.phase === DOORS && s.t > 80, p.done, mine, s.court, s.players.map((o) => o.door), s.phase === OVER && s.t > LINGER, s.phase === OVER && ui.they && [ui.they.court, ui.they.over, g.counted, s.points]]);
    if (now === shown) return;
    shown = now;
    const play = s.phase === PLAY;
    $('done').disabled = $('hint').disabled = !play; $('undo').disabled = !mine;
    $('done').classList.toggle('on', p.done); put($('done'), !play ? '{bell}' : p.done ? 'Not yet' : '{bell_dark} Ring');
    $('doors').hidden = s.phase !== DOORS || s.t <= 80;
    if (s.phase === DOORS) doors(s);
    if (s.phase === OVER && s.t > LINGER) finish(s);
}
function doors(s) {
    const { lit, got, again } = s.ended;
    const all = s.players.filter((p) => p.on && !p.computer), there = all.filter((p) => !p.away), vote = tally(there.map((p) => p.door));
    $('vote').hidden = all.length < 2; $('toss').hidden = !vote?.tied;
    { const slow = there.filter((p) => p.door < 0 && p.i !== ui.me).map((p) => p.name); put($('vote'), vote?.tied ? 'Even: change, or {die}' : me().door >= 0 && slow.length ? `{slow} ${list(slow)}` : ''); }
    put($('ended'), `{court}${s.court}{ok}`);
    put($('lit'), `{lantern}${lit} +${got}${again ? '     {dark}{to}{lantern}' : ''}`); $('lit').dataset.says = again ? 'Each lantern that burns brings points. One more is lit again' : 'Each lantern that burns brings points';
    // (What waits behind every one of them: the next court, whether it is the last, and its great mask.)
    const next = greatOf(s.court + 1), last = s.courts - s.court === 1, great = MASKS[next];
    put($('next'), `{to} {court}${s.court + 1}/${s.courts}${last ? '     {lantern}+100' : ''}${next ? `     ${FACES[next]} ${great.name}` : ''}`); $('next').dataset.says = [last && 'The last court: each lantern that burns at its end brings 100', great && `A great mask: it ${great.says}`].filter(Boolean).join('. ') || 'The next court';
    // (The cards stay the same ones while people point: a new one would lose the click that is on its way.)
    const cards = $('door-list'), key = JSON.stringify([s.runs, s.court, s.doors]);
    if (cards.dataset.key !== key) {
        cards.dataset.key = key; say('');
        cards.replaceChildren(...s.doors.map((_, k) => { const b = document.createElement('button'); b.innerHTML = '<div></div><strong></strong><i></i><em></em><small></small>'; b.className = 'door'; b.addEventListener('click', () => tell(OPS.DOOR, k)); return b; }));
        s.doors.forEach((d, k) => { cards.children[k].children[0].innerHTML = SIGNS[d.boon]; });
    }
    s.doors.forEach((d, k) => {
        const b = cards.children[k], boon = boonOf(d.boon), who = s.players.filter((p) => p.on && !p.computer && p.door === k).map((p) => (p.i === ui.me ? 'You' : p.name)), thorn = [d.more && 'more {mask}', d.tough && '+1{heart}'].filter(Boolean).join('   ');
        ['', boon.name, `${d.boon === 'purse' ? '+100 points' : `Points \u00d7${d.worth}`}`, thorn, who.join(', ')].forEach((t, i) => { if (i) put(b.children[i], t); });
        b.dataset.says = `${boon.says[0].toUpperCase()}${boon.says.slice(1)}. ${[d.more && 'More masks', d.tough && `${d.more ? 'each' : 'Each'} with a heart more`].filter(Boolean).join(', ') || 'No more masks than usual'}. ${d.worth > 1 ? `Points count ${d.worth} times` : 'Points as they are'}`;
        b.classList.toggle('mild', !thorn); b.classList.toggle('worth', d.worth > 1);
        b.classList.toggle('on', s.players[ui.me].door === k);
    });
}
$('toss').addEventListener('click', () => tell(OPS.DOOR, CHANCE));
function finish(s) {
    const on = s.players.filter((p) => p.on), { before } = me();
    kept.book = me().book; keep();
    put($('won'), s.won ? `{court}${s.courts}{ok}` : `{court}${s.court}/${s.courts} {out}`); $('won').dataset.says = s.won ? 'Every court is clear' : 'Here the last lantern went out';
    $('sum').textContent = s.points;
    put($('than'), !before ? '' : s.points > before ? `{best}{ok} ${before}` : `{best} ${before}`); $('than').dataset.says = !before ? '' : s.points > before ? 'Your best yet. Before it was this' : 'Your best with as many people and courts';
    const row = (sign, says, f) => `<tr><th data-put="${sign}" data-says="${says}"></th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${on.map(() => '<td class="who"></td>').join('')}</tr><tr><th></th>${on.map((p) => `<td data-put="${ROLE[p.role]}" data-says="${ROLES[p.role].name}"></td>`).join('')}</tr>` + row('{hand}', 'Deeds', (p) => p.did.deeds) + row('{broken}', 'Felled by hand', (p) => p.did.felled) + row('{hits}\u22121{hand}', 'Times struck', (p) => p.did.reeled);
    $('table').querySelectorAll('.who').forEach((td, k) => { td.textContent = [...(on[k].past || []), on[k].i === ui.me ? 'You' : on[k].name].join(', '); });
    for (const el of $('table').querySelectorAll('[data-put]')) put(el, el.dataset.put, 20);
    put($('most'), `{bell}{to}{broken}${s.best}`);
    // Against another court: who has more, once both have come to the end.
    const { they } = ui, duels = me().book?.duels;
    $('against').hidden = !they; $('look').hidden = !they || they.over;
    if (they) put($('against'), !they.ended ? `{slow} ${list(they.names)} {court}${they.court}` : `${s.points > they.points ? `{cup}You  ${s.points} : ${they.points}` : s.points < they.points ? `{cup}${list(they.names)}  ${they.points} : ${s.points}` : `${s.points} = ${they.points}`}${duels?.runs > 1 ? `     {cup}${duels.won}/${duels.runs}` : ''}`); $('against').dataset.says = duels?.runs > 1 ? 'And how many runs against others you have won' : '';
    // (Where the points of both came from, court by court.)
    if (!they || they.by) {
        const sides = they ? they.by : [byCourt(s)], n = sides[0].length;
        $('courts').innerHTML = (they ? '<tr><th></th><td class="who"></td><td class="who"></td></tr>' : '') + sides[0].map((_, k) => (sides.every((a) => a[k] === '-') ? '' : `<tr><th data-put="${k === n - 1 ? '{lantern}\u00d7100' : `{court}${k + 1}`}" data-says="${k === n - 1 ? 'Lanterns that burn at the end' : `Points in court ${k + 1}`}"></th>${sides.map((a) => `<td>${a[k]}</td>`).join('')}</tr>`)).join('');
        // (Which door each took, and what the masks did that ran from one to the other: that is where a run is won.)
        if (they) {
            const { taken } = s, card = (list_, k) => (list_[k] ? boonOf(list_[k].boon).name + (list_[k].worth > 1 ? ` \u00d7${list_[k].worth}` : '') : '');
            [...$('courts').querySelectorAll('tr')].slice(2).forEach((tr, k) => { if (k + 1 < n - 1) [they.taken, taken].forEach((l, i) => { if (card(l, k)) { const em = document.createElement('small'); em.textContent = card(l, k) + ' '; tr.children[i + 1].prepend(em); } }); });
            const back = sentOf(room.state, 1 - room.state.at[ui.me]), told = [[list(they.names), they.sent, 'You', list(they.names)], ['You', back, list(they.names), 'You']].filter(([, o]) => o.length).map(([where, all, from, to]) => { const sum = (k) => all.reduce((a, o) => a + o[k], 0); return `{run}${all.length}{to}${where}   {out}${sum('out')}   ${from} +${sum('brought')}   ${to} +${sum('cost')}`; });
            $('ran').replaceChildren(...told.map((t) => { const row_ = document.createElement('div'); $('ran').append(row_); put(row_, t, 16); return row_; }));
        }
        $('ran').hidden = !they || !$('ran').textContent;
        for (const el of $('courts').querySelectorAll('[data-put]')) put(el, el.dataset.put, 18);
        $('courts').querySelectorAll('.who').forEach((td, k) => { td.textContent = k ? 'You' : list(they.names); });
    }
    $('courts').hidden = they && !they.by; if (!they || !they.by) $('ran').hidden = true; if (they) put($('than'), '');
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
    // (Asked "Again?", the button goes on saying so.)
    if (b) { ui.still = deal(b.deed, b.id, b.turn, b.f, b.to) !== false; return; }
    if (gone && performance.now() - gone.at < 1200 && gone.spots.some((o) => Math.hypot(e.clientX - o.x, e.clientY - o.y) < o.r + 12)) { say('{swap}{mask} {no}'); return; }
    // (Just beside one of the buttons one meant the button.)
    if (!other && view.buttons().some((o) => Math.hypot(e.clientX - o.x, e.clientY - o.y) < o.r + 12)) return;
    // On what somebody asks for: the buttons come up about that mask, and the one it is about is marked.
    const ask = view.askAt(e.clientX, e.clientY);
    if (ask) {
        const m = s.masks.find((o) => o.id === ask.id);
        ui.chosen = ask.id; opened = performance.now(); ui.hint = { walk: null, ...ask };
        const to = approach(s, p, ask.deed, m, ask.f);
        say(`${ask.by === ui.me ? 'You' : s.players[ask.by].name}: ${signOf(ask.deed, ask.turn, ask.f)}${FACES[m.kind]}?${ask.by === ui.me || to ? '' : `   You ${whyNot(s, p, ask.deed, m, ask.f)}`}`);
        return;
    }
    ui.hint = null;
    const x = ui.square % WIDE, y = (ui.square - x) / WIDE, m = s.masks.find((o) => o.x === x && o.y === y);
    if (ui.sending) {
        ui.sending = false;
        if (mayRun(s, m)) tell(OPS.SEND, m.id); else say(m ? `${FACES[m.kind]}{run}{no}` : '');
        return;
    }
    if (m) {
        // (With nothing left to do, and nobody to ask for it, no buttons come up that would only be in the way.)
        if (!p.deeds && !s.players.some((o) => o.on && o !== p)) { ui.chosen = -1; say('{hand}0{to}{bell}'); return; }
        ui.chosen = ui.chosen === m.id ? -1 : m.id; opened = performance.now();
        const by = s.takes.findIndex((id, i) => id === m.id && i !== ui.me);
        if (ui.chosen >= 0 && by >= 0) say(`{hand}${s.players[by].name}`);
        return;
    }
    ui.chosen = -1;
    if (left.some((o) => o.square === ui.square)) { say('{swap}{mask} {no}'); return; }
    if (ui.square >= 0 && (x !== p.x || y !== p.y)) { if (reach(s, p).has(ui.square)) tell(OPS.WALK, x, y); else say(`{no}{foot}${p.steps}`); }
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
    if (ask) { if (ask.by === ui.me) { tell(OPS.ASK, ask.deed, ask.id, ask.turn, stands(s.masks.find((o) => o.id === ask.id)), ask.f + 1); } else say(`${s.players[ask.by].name}: ${signOf(ask.deed, ask.turn, ask.f)}?`); return; }
    // On a mask: "I'll take this one".
    if (m && company) { tell(OPS.TAKE, m.id); return; }
    if (square >= 0 && talk && talk.voice.with) { talk.point({ square }); pointed(ui.me, { square }); }
});
const done = () => { ui.chosen = -1; tell(OPS.DONE); }, undo = () => tell(OPS.UNDO);
/** What a mask that runs to the other court brings: each lantern it puts out there, or that nobody fells it; and what they get who fell it. */
const prize = (kind) => `${FACES[kind]}{to}${list(ui.they.names)}   You {out} +${LOOT} {ok} +${THROUGH}   ${list(ui.they.names)} {broken} +${STRAY_PAYS}`;
/** A good first deed, for the hand that shows it. */
function firstDeed(s, p) {
    const { words } = search(s, p, 4), at = words.findIndex((w) => w[0] === OPS.DEED); if (at < 0) return null;
    const there = copy(s), did = carryOut(there, there.players[p.i], words).find((o) => o.says);
    return did ? { id: did.id, sign: signOf(did.deed, did.turn, did.f).slice(1, -1) } : null;
}
/** The first thing the computer would do in one's place, shown on the court: where to stand, and which button. */
function hint() {
    const s = court(), best = search(s, me(), 5), first = best.words.find((w) => w[0] === OPS.DEED), step = best.words[0]?.[0] === OPS.WALK ? best.words[0].slice(1) : null;
    ui.hint = null;
    if (!first) { ui.chosen = -1; if (step) ui.hint = { walk: step }; const n = view.outs(); say(`{hint} ${step ? '{foot}' : ''}{to}{bell}${n ? `   {out}${n}   Nothing better` : ''}`, n ? 900 : 500); return; }
    const [, deed, id, turn] = first, there = copy(s), p = there.players[ui.me];
    if (step) walk(there, p, ...step);
    const f = deed === PUSH ? can(there, p, PUSH, there.masks.find((m) => m.id === id)).f : -1;
    ui.chosen = id; ui.hint = { walk: step, deed, id, turn, f };
    // The whole of it as signs; on the court, its beginning. (Of several of a kind, the number it strikes at tells which.)
    const all = copy(s), which = (o) => { const k = s.masks.findIndex((m) => m.id === o.id); return s.masks.filter((m) => m.kind === s.masks[k]?.kind).length > 1 ? `${k + 1}` : ''; };
    // (Whatever the pointer happens to lie on is not shown as done until it moves.)
    ui.still = true;
    say(`{hint} ${sentence(carryOut(all, all.players[ui.me], best.words).map((o) => (o.says ? { ...o, says: o.says + which(o) } : o)))}`, 900);
}
let idled = '';
/** The mask that is chosen runs to the other court after this bell, or stays after all. */
function send() {
    const s = court(), m = s.masks.find((o) => o.id === (ui.chosen >= 0 ? ui.chosen : s.send));
    if (!s.beside) { say(`{slow} ${list(ui.they.names)}{to}{run}`, 800); return; }
    // (With none chosen yet the next click on a mask says which: also when one has no deeds left.)
    if (!mayRun(s, m)) { ui.sending = !ui.sending; ui.chosen = -1; if (ui.sending) say(`{mask}?{to}${list(ui.they.names)}   You {out} +${LOOT} {ok} +${THROUGH}   ${list(ui.they.names)} {broken} +${STRAY_PAYS}`, 1500); else say(''); return; }
    tell(OPS.SEND, m.id); ui.chosen = -1; ui.sending = false;
}

/** How the other court stood when it was last looked at: { at, points }. */
let theirs = null, /* For how long it still says what a mask of one's own has brought. */ gains = 0;
/** What that button says: which mask it would be, and why none can be sent just now. */
function sending(s) {
    const b = $('send'), they = ui.they; b.hidden = !they || they.over; if (b.hidden) return;
    const m = s.masks.find((o) => o.id === ui.chosen), now = s.masks.find((o) => o.id === s.send), text = ui.sending ? '{mask}?' : !s.beside ? '{slow} {run}' : m && m !== now && mayRun(s, m) ? `Send ${FACES[m.kind]}` : now ? `Keep ${FACES[now.kind]}` : 'Send {run}';
    if (s.phase !== PLAY || !s.beside) ui.sending = false;
    b.disabled = s.phase !== PLAY; b.classList.toggle('not', !s.beside); b.classList.toggle('wait', !!ui.sending); b.classList.toggle('on', !!now && !b.disabled); put(b, text);
    b.dataset.says = s.beside ? `A mask you do not fell can run to ${list(they.names)} after the bell. It has a heart more there` : 'Masks run by turns: the next is theirs';
}
/** Does something to a mask; whoever stands too far for it walks there first. */
function deal(deed, id, turn, f = -1, from = null) {
    const s = court(), p = me(), m = s.masks.find((o) => o.id === id), to = m && (from && reach(s, p).get(from.y * WIDE + from.x) === from.steps ? from : approach(s, p, deed, m, f));
    ui.hint = null;
    // (Before a deed is spent on nothing it is said once.)
    const idle = to && deed === PUSH && f >= 0 && ((m.rears && m.hp === m.rears && '{held}{to}{bell}') || (m.bumped && !free(s, m.x + [0, 1, 0, -1][f], m.y + [-1, 0, 1, 0][f]) && !s.masks.some((o) => o.x === m.x + [0, 1, 0, -1][f] && o.y === m.y + [-1, 0, 1, 0][f]) && '{wall} \u22120{heart}'));
    if (idle && idled !== `${s.court} ${s.bell} ${id} ${f}`) { idled = `${s.court} ${s.bell} ${id} ${f}`; ui.again = { id, f }; say(`${idle}   Again?`, 700); return false; }
    ui.again = null;
    if (!to) { if (m) say(`${signOf(deed, turn, Math.max(0, f))} ${whyNot(s, p, deed, m, f)}`, 600); return false; }
    // (Two people with the same thought, one a moment behind: one is asked before it is done twice.)
    const o = ui.lately.get(id);
    if (o && !o.sure && performance.now() - o.at < 4000) { o.sure = true; say(`${s.players[o.by].name}: ${['{e}', '{cw}', '{swap}', '{call}'][o.deed]}{ok}   Again?`); return; }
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
    const going = !!room && !over; $('resume').textContent = over ? 'Back' : 'Go on'; $('resume').classList.toggle('first', going); put($('go'), !there || all.length < 2 ? (going ? 'New' : 'Start') : !over && me().next ? 'Start {no}' : first && first !== me() ? `Start, as ${first.name} asks` : 'Ask to start');
    $('go').dataset.says = !there || all.length < 2 ? '' : 'A new run needs a yes from the others';
}
$('back').addEventListener('click', () => { labels(); const there = room && room.where !== 'here'; menu(there ? STILL : ''); $('resume').hidden = !there; $('over').hidden = true; $('start').hidden = false; });
// Out to the first page, where one gets up from a table, and in again: the run waits.
const shows = [], STILL = 'You are still at the table';
$('out').addEventListener('click', () => { kept.mode = room.state.mode; for (const f of shows) f(); labels(); menu(room.where !== 'here' ? STILL : ''); $('start').hidden = false; $('acts').hidden = true; $('resume').hidden = false; });
$('resume').addEventListener('click', () => { $('start').hidden = true; $('acts').hidden = false; });
addEventListener('resize', () => view?.size());
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); if (name === 'mode') $('mates').hidden = kept.mode !== TOGETHER; for (const el of document.querySelectorAll(`[data-set^="${name}="][data-put]`)) put(el, el.dataset.put); };
    if (name === 'mode') b.dataset.says = MODES[v].says; if (name === 'role') { b.dataset.put = `${ROLE[v]} ${ROLES[v].name}`; b.dataset.says = ROLES[v].says[0].toUpperCase() + ROLES[v].says.slice(1); } if (name === 'courts') b.dataset.says = `${v} courts, a great mask in every third`;
    shows.push(show); b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
for (const el of document.querySelectorAll('[data-put]')) put(el, el.dataset.put);
$('name').value = kept.name; $('where').value = kept.where; menu('');
const tale = createTale($('tale')), points_at = explains($('tip'), (x, y) => (live() && view && $('start').hidden && $('doors').hidden && $('over').hidden ? view.saysAt(x, y) : ''));

if (!view) { $('go').disabled = $('join').disabled = true; menu('This computer cannot draw in 3D (Vulkan 1.3)'); }
/** What stands behind the first page. */
const waiting = Object.assign(createState(7, [{ name: '' }, { name: '' }]), { court: 4 });
function frame() {
    requestAnimationFrame(frame);
    points_at(); if (!$('start').hidden) tale();
    canvas.style.visibility = $('start').hidden ? '' : 'hidden';
    if (!room) { view.still(waiting); return; }
    if (page.running) { room.frame(held()); news(); }
    if (live()) { if (watching) view.draw(room.state.runsOf[1 - room.state.at[ui.me]], onlooker); else view.draw(court(), ui); }
}
// (Until all is there the first page shows nothing that could be clicked or typed into in vain.)
$('start').classList.remove('opening');
if (globalThis.bro && bro.menu) bro.menu.hide();
if (view) { globalThis.bellcourt = page; requestAnimationFrame(frame); }
