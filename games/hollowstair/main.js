// main.js — the page: whoever plays here sees the stair, moves creatures and says when to strike.
import { PIECES, numberOf, colourOf, kindOf, withPlan, sorted, find } from '/lib/together/table.js';
import { planToBytes } from '/lib/together/commands.js';
import { Draft } from '/lib/together/draft.js';
import { Room, join } from '/lib/together/room.js';
import { Talk, WORDS } from '/lib/together/talk.js';
import { CHARMS, HABITS, KINDS, PUSH_COST, sunk, muster, intent, rearsAt, REARED_MIGHT } from '/app/beats.js';
import { begins, waits, STRAIGHT, game as rules, forecast, habitsOf, room as roomFor, carries, neededBy, completes, SHOW, GIVE, UNDO, undoable, BUSY, AWAKE, WITHOUT, isStill, away, LAY, READY, PICK, BACK, MATES, AGAIN, SEND, SWAP, SWAPS, REST, handsOf, above as above_, wakeful, placesFor, DARE, wokenMight, wokenLife, PLACES_MOST, FIRST_CHARMS, shelf, OUT, lone, asleep, strengthLeft, takeBack, undo as undone, awaited, ROUSED_MIGHT, ASK, fearsOf, BEAT } from '/app/rules.js';
import { Places } from '/app/places.js';
import { PORT } from '/app/port.js';
import { TIPS, ABOUT, SLEEP } from '/app/tips.js';
import { Comings } from '/lib/together/comings.js';
import { STORIES, storyOf } from '/app/stories.js';
import { createSound } from '/app/sound.js';
import { placeOf, glow, PLACES } from '/app/album.js';
import { nameOf } from '/app/names.js';
import { createHome } from '/app/home.js';
import { createStage, onScreen, onFloor, cellAt, rowOf, setRows, HAND_Z, LANES } from '/app/stage.js';

const $ = (q) => document.querySelector(q);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const SHAPES = ['▲', '●', '■', '◆'];
const kept = { loud: 0.7, name: '', where: '', mates: 0, bank: 0, best: 0, album: [], from: 1, tired: 0, tip: 0, laid: 0, turns: 0, runs: [], ...JSON.parse(localStorage.getItem('hollowstair') || '{}') };
const keep = () => localStorage.setItem('hollowstair', JSON.stringify(kept));
/** What one takes along to a table, one's own or somebody else's. */
const mineToo = () => ({ bank: kept.bank, best: kept.best, album: kept.album, from: kept.from, tired: kept.tired });

/** For whom a partner of the computer's plays on. */
const gone = new Map();
let comings = null, at = new Map(), phase = '', picked = -1, freed = '', offered = '', spread = 0, beat = 0, before = 0, room = null, s = null, me = 0, box = null, hold = null, sent = [], drawn = '', told = '', heard = 0, talk = null, pointed = new Map(), spaced = 0, drop = -1, seated = [], asked = '';
const sound = createSound(kept.loud);
addEventListener('pointerdown', () => sound.begin(), { capture: true }); addEventListener('keydown', () => sound.begin(), { capture: true });
const draft = new Draft({ remake: true }), places = new Places(), hint = new Set();

const pieces = Array.from({ length: PIECES }, (_, id) => {
    const e = el('div', 'piece c' + colourOf(id));
    e.innerHTML = '<b>' + numberOf(id) + '<i>' + SHAPES[colourOf(id)] + '</i></b>';
    e.dataset.id = id;
    e.hidden = true;
    document.body.appendChild(e);
    return e;
});
const cols = Array.from({ length: 9 }, (_, i) => { const far = el('div', 'far'), near = el('div', 'near'); near.innerHTML = '<div class="n">' + (i + 1) + '</div><div class="theirs"></div><div class="ours"></div>'; $('#beats').append(far, near); return { far, near }; });
const stage = await createStage($('#view')), whys = el('div');
document.body.appendChild(whys);

// --- where things are ------------------------------------------------------------------------
function measure() {
    setRows(places.rows);
    stage.resize(innerWidth, innerHeight);
    const scale = onScreen(0, 0.5, -1)[2];
    box = { p: scale * 1.25, row: scale * 0.95, col: scale * LANES.width, scale };
    document.documentElement.style.setProperty('--p', box.p.toFixed(1) + 'px');
    cols.forEach(({ far, near }, i) => {
        const x = (i - 4) * LANES.width, a = onScreen(x, 1.62, LANES.back), b = onScreen(x, -0.3, LANES.front);
        Object.assign(far.style, { left: a[0] + 'px', top: a[1] + 'px', width: a[2] * LANES.width + 'px' });
        Object.assign(near.style, { left: b[0] + 'px', top: b[1] + 'px', width: b[2] * LANES.width + 'px' });
    });
}
/** Where on the floor a creature of a set stands; those of a group stand close. */
const stand = (cell) => { const [x, , z] = cellAt({ col: cell.col, row: cell.row - (cell.down || 0) * 0.06 }); return { x, y: 0, z, close: !Number.isInteger(cell.col) }; };
/** The same on the screen: the left and top of what one can take hold of. */
const spot = (cell) => { const p = stand(cell), [x, y] = onScreen(p.x, 0.6, p.z); return [x - box.p / 2, y - box.p / 2]; };

/** The places of the hand: whoever leaves keeps theirs free until the turn is over, and whoever comes takes a free one, so that nothing shifts under the pointer. */
let row = [], rowOfTurn = '';
function rowOfHand(hand) {
    const turn = s.floor + ':' + s.keeper.turn + ':' + s.runs + ':' + me;
    if (s.phase !== 'act' && (turn !== rowOfTurn || s.phase !== 'plan')) { rowOfTurn = s.phase === 'plan' ? turn : ''; row = [...hand].sort((a, b) => colourOf(a) - colourOf(b) || numberOf(a) - numberOf(b)); }
    const there = new Set([...hand, ...s.table.flat()]);
    for (const id of hand) if (!row.includes(id)) { const free = row.findIndex((o) => !there.has(o)), left = free < 0 ? row.findIndex((o) => !hand.includes(o)) : free; if (left < 0) row.push(id); else row[left] = id; }
    return row;
}
const plans = () => [...draft.sets, ...sent.flatMap((o) => o.plan)];
function why(ids) {
    const numbers = new Set(ids.map(numberOf)), colours = new Set(ids.map(colourOf));
    const nobody = ids.length > 1 && s.seats.some((p, i) => i !== me && p.in) && !s.seats.some((p, i) => p.in && p.hand.some((id) => completes(ids, id)));
    const there = nobody && s.table.some((t) => t.some((id) => completes(ids, id))), sent_ = nobody && !there && s.seats.find((p) => p.in && p.out >= 0 && completes(ids, p.out));
    if (ids.length < 3) return 'needs ' + (3 - ids.length) + ' more' + (there ? ', only on the stair' : sent_ ? ', ' + (sent_ === s.seats[me] ? 'you' : sent_.name) + ' sent it alone' : nobody ? ', nobody has it' : '');
    if (numbers.size === 1) return 'one kind twice';
    if (colours.size === 1) return numbers.size < ids.length ? 'one number twice' : 'not in a row';
    return numbers.size < colours.size ? 'numbers differ' : 'kinds differ';
}

/** Where the number of one who stands at `to` is on the screen: [left, top, right, bottom]. */
function numberAt(id, to, side) {
    const b = pieces[id].firstChild, [x, y, k] = onScreen(to.x, (to.y || 0) + 0.6, to.z), r = k / box.scale, w = (b.offsetWidth || box.p * 0.5) * r, h = (b.offsetHeight || box.p * 0.33) * r, cx = x + side * 0.46 * w, low = y + (box.p / 2 + 13) * r - (side ? 0.45 * h : 0);
    return [cx - w / 2, low - h, cx + w / 2, low];
}
/** What is said beneath a set moves aside until it covers no number and nothing else that is said. */
function settleSigns(signs, taken) {
    for (const [l, x, y, , up] of signs) {
        const w = l.offsetWidth / 2 + 2, h = l.offsetHeight, top = up ? y - h : y, covers = (dx) => taken.reduce((n, o) => n + Math.max(0, Math.min(x + dx + w, o[2]) - Math.max(x + dx - w, o[0])) * Math.max(0, Math.min(top + h, o[3]) - Math.max(top, o[1])), 0);
        let best = 0, least = covers(0);
        for (let d = 6; d <= 90 && least > 0; d += 6) for (const dx of [d, -d]) { const n = covers(dx); if (n < least) { least = n; best = dx; } }
        l.style.transform = `translate(${x + best}px, ${top}px) translate(-50%, 0)`;
        taken.push([x + best - w, top, x + best + w, top + h]);
    }
}
function draw(wish = null) {
    // On every floor those who climbed on spread out again.
    if (s.floor !== spread) { if (!spread || storyOf(spread) !== storyOf(s.floor)) { document.querySelector('.arrive')?.remove(); const e = el('div', 'arrive', STORIES[storyOf(s.floor)].name); if (!spread) e.prepend(el('b', '', 'Hollowstair')); document.body.appendChild(e); setTimeout(() => e.remove(), 5200); } spread = s.floor; places.at = []; picked = -1; drop = -1; }
    const sets = withPlan(s.table, plans()), was = places.rows, now_ = s.floor * 100 + s.keeper.turn, loose = s.phase === 'plan' && now_ !== spaced && !hold;
    if (loose) spaced = now_;
    const spots = places.settle([...sets.map((o) => o.ids), ...lone(s).map((id) => [id])], wish, loose), alones = lone(s);
    if (places.rows !== was || !box) measure();
    const out = new Map(), mine = s.seats[me], acting = s.phase === 'act' && s.beat >= 1 && s.beat <= 9 ? s.beat : 0, lights = [], ids_ = sets.map((o) => o.ids), naps = new Set(s.phase === 'plan' || s.phase === 'act' ? asleep(s, ids_) : []);
    const wakes = new Set(s.phase === 'plan' ? wakeful(s, ids_) : []);
    const signs = [], taken = [];
    let told = 0;
    whys.textContent = '';
    for (const o of spots) {
        const single = alones.includes(o.ids[0]), open = !kindOf(o.ids) && !single, at = o.cells.map((c) => stand(c)), xs = at.map((p) => p.x), zs = at.map((p) => p.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
        const last = z1 + 0.9 > LANES.front;
        lights.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, half: [(x1 - x0) / 2 + 0.66, (z1 - z0) / 2 + 0.58], open });
        const going = s.phase === 'spoils' && !s.keeper.great ? s.carry.includes(s.table.findIndex((t) => t.includes(o.ids[0]))) : null;
        const naps_ = naps.has(o.ids[0]);
        Object.assign(lights.at(-1), { warm: going, asleep: naps_ });
        const over = !single && !open && s.phase === 'plan' && sets.length > roomFor(s) && draft.sets.some((d) => d.length === o.ids.length && d.every((id) => o.ids.includes(id)));
        const [text, kind] = single ? ['this turn only', 'on'] : open ? [why(o.ids), ''] : going ? ['climbs', 'on'] : going === false ? [mine.album.includes(placeOf(o.ids)) ? 'home' : 'home ★', 'home'] : over ? ['no room for this one', ''] : wakes.has(o.ids[0]) ? ['Wakeful', 'on'] : naps_ ? [s.phase !== 'plan' || s.started.some((t) => t.length === o.ids.length && t.every((id) => o.ids.includes(id))) ? (s.phase === 'plan' && !told++ ? 'asleep: add to it or remake it' : '') : 'asleep: just like before', 'naps'] : ['', ''];
        if (text) { const l = el('div', 'why ' + kind, text); if (going !== null) { const id = o.ids[0]; l.classList.add('picks'); l.onclick = () => sends(id); } whys.appendChild(l); signs.push([l, ...onScreen(last ? x0 : (x0 + x1) / 2, last ? 0.9 : 0, last ? z0 - 0.3 : z1 + 0.62), last]); }
        o.cells.forEach((c, i) => { out.set(c.id, naps_ ? { ...at[i], asleep: true } : at[i]); const side = o.high > 1 && !c.down ? Math.sign(c.col - Math.round(c.col)) : 0; mark(c.id, { open, naps: naps_, fresh: mine.fresh.includes(c.id) || mine.out === c.id, acts: acting === numberOf(c.id), side }); taken.push(numberAt(c.id, at[i], side)); });
    }
    settleSigns(signs, taken);
    const hand = rowOfHand(mine.hand), step = Math.min(1.3, 10.6 / Math.max(1, hand.length));
    hand.forEach((id, k) => { if (out.has(id) || !mine.hand.includes(id)) return; out.set(id, { x: (k - (hand.length - 1) / 2) * step, y: -0.32, z: HAND_Z }); mark(id, {}); });
    at = out;
    stage.place(at);
    stage.rugs(lights);
    pieces.forEach((e, id) => { e.hidden = !out.has(id); });
    tell();
}
/** Somebody whose begun sets have not changed for half a minute is not building there any more. */
const works = [];
function rests(p, i) {
    const now = JSON.stringify(p.show), was = works[i];
    if (!was || was.now !== now) { works[i] = { now, f: s.frame }; return false; }
    return s.frame - was.f > 30 * 60 || s.frame < was.f;
}
/** The seat of whoever is dragging that one over the stair just now, or -1. */
const dragging = (id) => s.seats.findIndex((p, i) => i !== me && p.in && (talk.held(i) || {}).id === id);
function mark(id, how) {
    const e = pieces[id];
    e.classList.toggle('open', !!how.open); e.classList.toggle('fresh', !!how.fresh); e.classList.toggle('naps', !!how.naps); e.classList.toggle('acts', !!how.acts); e.classList.toggle('shown', hint.has(id));
    // The two behind in a group wear their numbers outside, so that those before them are seen.
    e.classList.toggle('left', how.side < 0); e.classList.toggle('right', how.side > 0);
    const to = s.phase === 'plan' && s.seats[me].hand.includes(id) ? neededBy(s, me, id) : -1;
    if (to >= 0) e.dataset.wants = s.seats[to].name + ' needs it: click to give'; else delete e.dataset.wants;
    // Who is building with it just now: the first of a set somebody has begun bears their name.
    const busy = s.phase === 'plan' ? s.seats.findIndex((p, i) => i !== me && p.in && !rests(p, i) && p.show.some((o) => o.includes(id))) : -1;
    const by = s.phase === 'plan' ? dragging(id) : -1;
    e.classList.toggle('busy', busy >= 0 || by >= 0);
    if (by >= 0) e.dataset.busy = s.seats[by].name + ' has this';
    else if (busy >= 0 && s.seats[busy].show.some((o) => o.find((x) => at.has(x) && !s.seats[me].hand.includes(x)) === id)) e.dataset.busy = s.seats[busy].name + ' builds here'; else delete e.dataset.busy;
    e.classList.toggle('can', s.phase === 'spoils' && !!s.table.find((t) => t.includes(id)));
}

const bar = (q, now, then, full) => { $(q + ' i').style.transform = `scaleX(${Math.max(0, Math.min(now, then)) / full})`; $(q + ' u').style.transform = `scaleX(${Math.max(0, now) / full})`; };
/** Where it will strike on the next turn, as things lie now: what one builds today can stand there tomorrow. */
function soon(k, t) {
    const plan = intent({ ...k, might: k.might * (t.reared ? REARED_MIGHT : 1), reared: t.reared ? k.turn + 1 : k.reared, roll: k.then, turn: k.turn + 1, sore: t.sore }, t.beats[0] ? muster(withPlan(s.table, plans()).map((o) => o.ids).filter(kindOf), s.charms, lone(s), handsOf(s)) : []), by = new Map();
    plan.forEach((o, b) => { if (o.strike) by.set(o.strike, [...(by.get(o.strike) || []), b]); });
    return by.size ? 'If it still stands then, next turn: ' + [...by].map(([n, l]) => '⚔' + n + ' on ' + (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' : '') + l.at(-1)).join(', ') : '';
}
/** What is known of the turn: shown while one thinks, and as it happens. */
function tell() {
    const k = s.keeper, acting = s.phase === 'act', t = acting ? s.turn : forecast(s), b = acting ? t.beats[Math.min(s.beat, t.beats.length) - 1] : null;
    const life = acting ? (b ? b.life : k.life) : k.life, light = acting ? (b ? b.light : s.us.light) : s.us.light;
    const done = s.phase === 'spoils' || s.phase === 'fallen';
    bar('#keeper', done ? k.life : life, acting || done ? life : t.life, k.full);
    bar('#us', light, acting || done ? light : t.light, s.us.full);
    $('#light').textContent = acting || done || t.light === light ? light : light + ' → ' + t.light;
    $('#keeper b').textContent = nameOf(k.who); $('#keeper .bar').classList.toggle('rears', !!rearsAt(k));
    $('#keeper span').textContent = acting || done || t.life === life ? life : life + ' → ' + t.life;
    const chosen = s.log.findLast((o) => o.t === 'charm'), first_ = !k.turn && s.phase === 'plan', people_ = s.seats.filter((p) => p.in && !p.mate).length > 1;
    const rules_ = [first_ && people_ && s.spared && s.spared.length ? 'It was not woken: ' + s.spared.join(' and ') + ' did not want to' : '', first_ && people_ && chosen && s.floor > 1 && chosen.floor === s.floor ? CHARMS[chosen.c].name + ' came along: chosen by ' + chosen.by.map((i) => (i === me ? 'you' : s.seats[i].name)).join(' and ') : '', k.fears ? 'Fears ' + SHAPES[k.fears] + ' ' + KINDS[k.fears].toLowerCase() + 's: they strike it, ▲ embers half as hard' : '', k.woken ? 'Woken by you: life +' + Math.round(wokenLife(s.floor) * 100) + '%, strikes +' + Math.round(wokenMight(s.floor) * 100) + '%. Win: two charms' : '', rearsAt(k) ? 'At half its life it rears up and shrugs off the rest. Your sets wake; it strikes harder, and armours the beats that hurt it most' : k.reared && k.reared === k.turn ? 'Reared up: all of yours are awake, and ' + ((l) => (l.length > 1 ? 'beats ' + l.slice(0, -1).join(', ') + ' and ' + l.at(-1) + ' are' : 'beat ' + l[0] + ' is'))(k.hides || [k.sore]) + ' armoured' : '', ...k.habits.map((h) => HABITS[h].says), sunk(k) ? 'The stair sinks: strikes +' + sunk(k) * 20 + '%' : '', k.roused ? 'Roused by your quick wins: tougher, strikes +' + Math.round(k.roused * ROUSED_MIGHT * 100) + '%, but one more charm to choose from' : '', !acting && !done && !t.won && t.light > 0 ? soon(k, t) : ''].filter(Boolean), habits = $('#habits');
    if (habits.dataset.now !== rules_.join()) { habits.dataset.now = rules_.join(); habits.textContent = ''; for (const o of rules_) habits.appendChild(el('span', '', o)); }
    $('#who').textContent = room.where === 'here' ? 'Play together' : 'Table · Leave';
    $('#where').textContent = 'Floor ' + s.floor + '  ·  Home ' + s.seats[me].album.length;
    // The beat on which the light goes out, if it does: nobody acts on those after it.
    const out_ = !done && !t.won && t.light <= 0 ? t.beats.findLastIndex((r) => r) : -1;
    cols.forEach(({ far: d, near }, i) => {
        for (const e of [d, near]) e.classList.toggle('after', out_ >= 0 && i > out_);
        const does = t.plan[i + 1], r = t.beats[i];
        near.classList.toggle('now', acting && s.beat === i + 1);
        const sign = (cls, text, says) => { const e = el('span', cls, text); e.dataset.says = says; d.appendChild(e); const low = near.children[1].appendChild(e.cloneNode(true)); low.dataset.says = says; if (text === '⛨' && !does.strike) low.textContent += ' armour'; };
        d.textContent = near.children[1].textContent = '';
        if (done) { near.children[1].textContent = near.children[2].textContent = ''; return; }
        if (does.strike && r) sign(r.strike ? 'strike' : 'held', '⚔' + does.strike + (r.strike && r.strike !== does.strike ? '→' + r.strike : ''), r.strike ? 'It strikes: ' + r.strike + ' light lost. Stones on this beat guard' : 'It strikes, and your stones hold');
        else if (does.strike && out_ >= 0) sign('strike', '⚔' + does.strike, 'It would strike here too, but the light goes out before');
        else if (does.strike) sign('shell', '–', 'It is beaten before it can strike');
        if (does.shell) sign('shell', '⛨', 'Armoured: nothing hurts it on this beat');
        if (does.open) sign('open', '×2', 'Open: all strikes hurt it twice as much');
        if (does.mend) sign(r && r.hit ? 'held' : 'strike', '+' + does.mend, r && r.hit ? 'Struck here, it cannot mend' : 'It mends ' + does.mend + ', unless struck here');
        if (does.snatch) sign(r && r.guard ? 'held' : 'strike', '↩', r && r.guard ? 'Guarded: it cannot snatch' : 'It snatches one from your longest set, unless guarded');
        if (i === out_) {
            const dark = 'Here the light goes out. Guard on this beat, or have more light before it';
            for (const e of [d.firstChild, near.children[1].firstChild]) if (e) { e.classList.add('out'); e.dataset.says = dark; }
            near.children[1].appendChild(el('span', 'strike out', 'light out')).dataset.says = dark;
        }
        near.children[2].innerHTML = r ? [r.hit ? '<b class="c0" data-says="All that strikes on this beat: ' + r.hit + ' off the keeper">' + (k.fears ? '−' : '▲') + r.hit + '</b>' : '', r.guard ? '<b class="c2" data-says="Stones keep off up to ' + r.guard + ' of a strike on this beat">■' + r.guard + '</b>' : '', r.heal ? '<b class="c1" data-says="Tide gives back ' + r.heal + ' light">●' + r.heal + '</b>' : '', r.mark ? '<b class="c3" data-says="Every 4 ◆ up to a beat make each Ember of it strike 1 harder, up to twice as hard">◆' + r.mark + '</b>' : ''].join('') : '';
        // All of it on one line, as large as the beat is wide.
        const n = near.children[2].children.length, long = near.children[2].textContent.length;
        near.children[2].style.fontSize = long ? Math.max(11, Math.min(21, (parseFloat(near.style.width) - 8 * n) / (0.62 * long))) + 'px' : '';
    });
    who();
    const charms = $('#charms'), seatsNow = ':' + s.seats.filter((p) => p.in).length + ':' + innerHeight;
    if (charms.dataset.now !== s.charms.join() + seatsNow) { charms.dataset.now = s.charms.join() + seatsNow; charms.classList.remove('names'); charms.textContent = ''; for (const c of shelf(s)) { const d = el('div', CHARMS[c].rare ? 'rare' : ''); charms.classList.toggle('many', shelf(s).length > 7); d.append(el('b', '', CHARMS[c].name + (s.charms.filter((o) => o === c).length > 1 ? '  twice' : '')), el('span', '', says(c, s.charms.filter((o) => o === c).length))); charms.appendChild(d); } if (charms.getBoundingClientRect().bottom > $('#room').getBoundingClientRect().top - 44) charms.classList.add('names'); }
    const n = s.table.length, most = roomFor(s), mine = s.seats[me], falls = !t.won && t.light <= 0;
    const push = t.pushed && s.phase === 'plan', turn_ = s.phase === 'plan' ? s.floor + ':' + s.keeper.turn : '';
    if (mine.ready) wasReady = turn_;
    $('#room').textContent = wasReady && wasReady === turn_ && !mine.ready ? 'Somebody has changed it since you were ready' : push ? `Only ${t.pushed} would be left: you push it over, for ${t.pushed * PUSH_COST} light` : falls && out_ >= 0 && draft.empty && !mine.ready && s.phase === 'plan' ? darkness(t, k, out_) : n >= most ? 'Full: ' + n + ' sets' : n + ' of ' + most + ' sets';
    $('#room').classList.toggle('push', !!push);
    $('#room').classList.toggle('full', n >= most);
    $('#room').classList.toggle('dark', falls && s.phase === 'plan');
    $('#ready').textContent = mine.ready ? waiting('ready') : !draft.empty && s.phase === 'plan' ? (withPlan(s.table, plans()).every((o) => kindOf(o.ids)) ? 'One set too many' : 'A set is not whole') : t.won ? (t.light <= 0 ? 'Win with your last light' : 'Strike and win') : falls ? 'Strike and fall' : 'Strike';
    $('#ready').classList.toggle('falls', falls && s.phase === 'plan');
    $('#ready').classList.toggle('waits', mine.ready);
    // (The numbers at the top are those of the whole sets; they are faint while one is not.)
    document.body.classList.toggle('half', !draft.empty && s.phase === 'plan');
    $('#ready').classList.toggle('unwhole', !mine.ready && !draft.empty && s.phase === 'plan');
    $('#bag').classList.toggle('used', mine.swapped >= SWAPS || !s.bag.length);
    $('#out').classList.toggle('used', mine.out >= 0);
    $('#bag span').textContent = '●'.repeat(Math.max(0, SWAPS - mine.swapped)) + '○'.repeat(Math.min(SWAPS, mine.swapped));
    const free = s.phase === 'plan' && s.keeper.turn > 0 && !mine.moves && t.won && !mine.ready;
    if (free && freed !== s.floor + ':' + s.keeper.turn) { freed = s.floor + ':' + s.keeper.turn; note(s.keeper.great ? 'It falls this turn already. All that stand here go home: build what lights new huts' : 'It falls this turn already: build what you want to take along'); }
    $('#undo').disabled = s.phase !== 'plan' || (draft.empty && !undoable(s, me));
    $('#ready').disabled = s.phase !== 'plan';
    without($('#without'), s.phase === 'plan' ? mine.ready : s.phase === 'spoils' ? !!mine.took : s.phase === 'fallen' && !!mine.again);
    tip();
    over();
}
/** Whom one waits for. */
/** Who has not stirred for long, for whoever is done to go on without: a button for each, in `box`. */
function without(box, done) {
    const idle = done ? s.seats.map((p, i) => i).filter((i) => i !== me && isStill(s, s.seats[i])) : [];
    if (box.dataset.now === idle.join()) return;
    box.dataset.now = idle.join();
    box.textContent = '';
    for (const i of idle) { const b = el('button', '', 'Go on without ' + s.seats[i].name + ' until they are back'); b.onclick = () => room.say([WITHOUT, i]); box.appendChild(b); }
}
function waiting(what) { const slow = s.seats.filter((p, i) => p.in && i !== me && (what === 'took' ? awaited(s, p) : what === 'again' ? !p.mate && !p.again && !away(s, p) : !p[what] && !away(s, p))).map((p) => p.name); return slow.length ? 'Waiting for ' + slow.join(' and ') : 'Waiting'; }
/** Who sits here, what they have, and what they say. */
function who() {
    const seats = $('#seats');
    seats.textContent = '';
    s.seats.forEach((p, i) => {
        if (!p.in) return;
        const d = el('div', (p.ready || (s.phase === 'spoils' && p.took) ? 'ready' : '') + (talk.voice.speaks(i) ? ' speaks' : '')), word = talk.word(i);
        d.append(el('b', p.mate ? 'mate' : '', i === me ? 'You' : p.name + (p.mate && gone.has(i) ? ', for ' + gone.get(i) : '')), word ? el('i', '', WORDS[word]) : el('span', '', away(s, p) ? 'away' : s.phase === 'plan' ? (p.ready ? 'ready' : p.hand.length - (i === me ? draft.sets.flat().filter((id) => p.hand.includes(id)).length : 0) + (p.mate && p.moves >= s.seats.reduce((n, o) => n + (o.in && !o.mate ? o.moves : 0), 0) ? ', after you' : ' in hand')) : s.phase === 'spoils' && p.took ? '✓' : ''));
        d.dataset.seat = i;
        seats.appendChild(d);
    });
}
/** What a charm does, with the figures it has when it is there twice. */
const says = (c, times = 1) => CHARMS[c].says.replace(/\+(\d+)/g, (_, n) => '+' + n * (CHARMS[c].at ? Math.max(1, times) : 1));
/** The next thing somebody new does not know yet. */
function tip() {
    if (!s.keeper) return;
    while (kept.tip < TIPS.length && TIPS[kept.tip].done(s, s.seats[me], kept)) { kept.tip++; keep(); }
    // What is new on the stair just now goes before what is next in the row.
    const t = asleep(s).length && (kept.slept || 0) < 3 && kept.tip > 1 ? { says: SLEEP } : TIPS[kept.tip], e = $('#tip');
    e.hidden = !t || s.phase !== 'plan' || !$('#party').hidden;
    if (e.hidden) return;
    e.textContent = t.says;
}

/** Why the light goes out, in a line: the beat, what strikes there and what stands against it. */
function darkness(t, k, i) {
    const r = t.beats[i], b = i + 1, came = t.plan[b].strike, empty = !r.who.length;
    return 'Out on beat ' + b + ': it strikes ' + came + (r.guard ? ', only ' + r.guard + ' guarded' : empty && k.habits.includes('gaps') ? ', because nobody acts there' : ', and no ■ stands there');
}
// Between press and click the page stays as it is, whatever the others choose meanwhile.
let pressing = false;
$('#over').addEventListener('pointerdown', () => { pressing = true; }, { capture: true });
for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, () => { setTimeout(() => { pressing = false; if (s) over(); }); }, { capture: true });
/** The end of a story has a page of its own, before anything is asked: who was there, how close it was, and the island. */
let read = -1;
function feast() {
    const f = $('#feast'), now = s.phase === 'spoils' && s.keeper.great && !s.skip && !s.seats[me].late && !s.seats[me].took && read !== s.floor;
    if (s.phase === 'plan') read = -1;
    if (!now) { f.hidden = true; return false; }
    if (!f.hidden) return true;
    const who = s.seats.filter((p) => p.in), close = tale.beaten.filter((o) => o.floor > s.floor - 10 && o.floor < s.floor).sort((a, b) => a.light - b.light)[0], left = Math.round(s.us.light), last = tale.beaten.at(-1);
    const isle_ = el('button', 'go', 'See who came home'), on = el('button', '', 'Climb on'), row = el('div', 'offer'), done = () => { read = s.floor; f.hidden = true; told = ''; over(); };
    f.textContent = ''; f.hidden = false;
    isle_.onclick = () => { done(); home(true); }; on.onclick = done;
    row.append(isle_, on);
    const names = el('div', 'fallen');
    for (const p of who) { const e = el('span', p.mate ? 'mate' : '', p.name); e.append(el('i', '', p.laid + ' laid')); names.append(e); }
    f.append(el('p', '', nameOf(s.keeper.who) + ' has gone down'), el('h2', '', 'Its story is done'), names,
        el('p', 'ask', last && last.floor === s.floor && left <= 0 ? 'You won with your last light' : 'You won with ' + left + ' light left'),
        ...(close ? [el('p', '', 'Closest before: ' + nameOf(close.who) + ' on floor ' + close.floor + ', ' + close.light + ' light left')] : []), row);
    return true;
}
function over() {
    if (pressing && !$('#over').hidden) return;
    if (feast()) { $('#over').hidden = true; told = ''; return; }
    // (What was chosen for another floor, or for the first of two charms, is forgotten first.)
    const asks = s.floor + ':' + s.twice + ':' + s.skip;
    if (asks !== offered) { offered = asks; picked = drop = -1; }
    const o = $('#over'), key = s.phase + s.floor + s.seats.map((p) => p.took) + s.runs + picked + ':' + drop + s.seats[me].late + s.carry + s.skip + ':' + s.twice + s.seats.map((p) => [p.again, away(s, p)]) + carries(s) + s.seats.map((p) => p.dares);
    if (key === told) return;
    told = key;
    const rolled = o.querySelector('.scrolls') && offered === o.dataset.asks ? o.querySelector('.scrolls').scrollTop : 0;
    o.dataset.asks = offered;
    o.textContent = '';
    const fresh = o.hidden;
    o.hidden = s.phase !== 'spoils' && s.phase !== 'fallen';
    o.classList.toggle('beside', s.phase === 'spoils');
    document.body.classList.toggle('spoils', s.phase === 'spoils');
    document.body.classList.toggle('straight', s.phase === 'spoils' && s.skip > 0);
    // The keeper goes down first, then one is asked.
    o.classList.toggle('late', s.phase === 'spoils' && stage.sinking && (fresh || o.classList.contains('late')));
    if (s.phase === 'spoils') {
        if (s.seats[me].late) o.append(el('h2', '', 'You are in, with ' + s.seats.filter((p, j) => p.in && j !== me).map((p) => p.name).join(' and ')), el('p', 'ask', 'The others have just beaten floor ' + s.floor + '. They choose what helps all of you from here on. Choose too if you like: nobody waits for you, and the next floor brings you a hand of your own'));
        else o.append(el('h2', s.keeper.great ? 'feast' : '', s.skip ? 'Straight to floor ' + s.floor : nameOf(s.keeper.who) + ' gives way'));
        if (s.keeper.great) { const news = s.seats[me].news.length; o.append(el('p', 'ask', 'Its story is done. Every creature on the stair has gone home' + (news ? ', and ' + news + ' hut' + (news > 1 ? 's are' : ' is') + ' lit there' : '')), el('p', '', 'Next comes ' + STORIES[storyOf(s.floor + 1)].name + ': a fresh stair, new hands, full light')); }
        if (s.keeper.woken && !s.skip) o.append(el('p', 'ask', s.twice ? 'You woke it: two charms come along. This is the first' : 'And the second charm for waking it'));
        const above = waits(s, s.skip ? s.floor : Math.min(100, s.floor + 1)), fear = fearsOf(above);
        if (s.skip) o.append(el('p', 'ask', 'Three charms come along. This is number ' + (FIRST_CHARMS + 1 - s.skip)));
        // Who waits above is told whole: what one takes along, chooses and dares hangs on it.
        const next_ = el('div', 'above');
        next_.append(el('b', '', 'Above waits ' + nameOf(above)), ...(fear ? [el('p', 'fear c' + fear, 'Fears ' + SHAPES[fear] + ' ' + KINDS[fear].toLowerCase() + 's: take some along')] : []), ...habitsOf(above).map((h) => el('p', '', HABITS[h].says)));
        // What it will have, as things are chosen now: with it one can tell what waking it costs.
        const chosen_ = picked >= 0 ? s.offer[picked] : '', calm = s.skip > 1 ? null : above_(s, false, chosen_), wild = s.skip > 1 ? null : above_(s, true, chosen_);
        if (calm) next_.append(el('p', '', 'Life ' + calm.life + (calm.least ? ' or more' : '') + ', strikes of about ' + calm.might + (calm.sets ? '. ' + calm.sets + ' of its life ' + (calm.sets > 1 ? 'are' : 'is') + ' there because your sets and charms hit so hard' : s.roused && !s.skip ? '. Roused by your quick wins' : '')));
        o.append(next_);
        const row = el('div', 'offer'), lifeWith = (c) => above_(s, !!s.seats[me].dares, c).life, bare = s.skip > 1 ? 0 : lifeWith('');
        s.offer.forEach((c, i) => { const b = el('button', (picked === i ? 'on' : '') + (c !== 'keep' && CHARMS[c].rare ? ' rare' : '')), again = s.charms.includes(c); b.append(el('b', '', c === 'keep' ? 'None of them' : CHARMS[c].name + (again ? ', a second time' : '')), c === 'keep' ? 'Your charms stay, and ' + REST + ' more light comes back' : CHARMS[c].says + (again ? ' more, and takes no place' : '')); const dear = bare && c !== 'keep' ? lifeWith(c) - bare : 0; if (dear > 0) b.append(el('u', '', 'The next keeper: +' + dear + ' life')); const who = s.seats.filter((p, j) => p.in && !p.mate && j !== me && p.took === c).map((p) => p.name).join(', '); if (who || s.seats.filter((p) => p.in && !p.mate).length > 1) b.append(el('i', '', who || '\u00a0')); b.onclick = () => { picked = i; pressing = false; over(); }; row.appendChild(b); });
        const full = shelf(s).length >= placesFor(s) && picked >= 0 && s.offer[picked] !== 'keep' && !s.charms.includes(s.offer[picked]), gives = el('div', 'offer gives');
        // (The list comes below all the rest, so that nothing moves away under the pointer.)
        if (full) { gives.append(el('span', '', 'Which one goes for it?')); shelf(s).forEach((c, i) => { const b = el('button', drop === i ? 'on' : '', CHARMS[c].name); b.title = CHARMS[c].says; b.onclick = () => { drop = i; pressing = false; over(); }; gives.appendChild(b); }); }
        const up = el('button', 'go', s.seats[me].took ? waiting('took') : picked < 0 ? 'Choose one' : full && drop < 0 ? 'Choose which one goes' : 'Climb on');
        up.disabled = picked < 0 || (full && drop < 0) || !!s.seats[me].took;
        up.onclick = () => room.say([PICK, picked, Math.max(0, drop)]);
        if (!s.keeper.great && !s.skip && s.table.length > carries(s)) o.append(el('p', 'ask', 'Up to ' + carries(s) + ' sets climb on with you, ' + s.carry.length + ' chosen: click them on the stair' + (s.seats.filter((p) => p.in && !p.mate).length > 1 ? '. You all choose the same ones together' : '') + (s.seats.filter((p) => p.in).length > 1 ? '. They arrive asleep: add to them, or remake them' : '') + '. The others go home'));
        const back = Math.round((s.us.full - s.us.light) * 0.5), lights = s.table.some((t) => !s.seats[me].album.includes(placeOf(t)));
        if (s.seats[me].late) o.append(el('p', '', '▲ strikes the keeper, ■ guards, ● gives light, ◆ makes every ▲ after it stronger. What lies on the stair belongs to all of you'));
        else if (!s.skip && lights && s.seats[me].album.length < 12) o.append(el('p', 'small', '★ The first of its sort to go home lights a hut there. Huts give you more light on every climb to come'));
        if (back && !s.keeper.great && !s.skip) o.append(el('p', '', '+' + back + ' light: half of what is missing comes back'));
        const home_ = el('button', '', s.seats[me].news.length ? 'See the ' + (s.seats[me].news.length > 1 ? s.seats[me].news.length + ' new huts' : 'new hut') : 'See home'), rest = el('div', 'rest');
        home_.onclick = () => home(true);
        rest.append(home_);
        if (room.where !== 'here') { const l = el('button', '', 'Leave the table'); l.onclick = leave; rest.append(l); }
        const dare = el('button', 'dare' + (s.seats[me].dares ? ' on' : '')), others = s.seats.filter((p, j) => p.in && !p.mate && !p.late && j !== me);
        dare.append(el('b', '', 'Wake the next one'), (wild ? 'Life ' + wild.life + (wild.least ? ' or more' : '') + ' instead of ' + calm.life + ', strikes of about ' + wild.might + ' instead of ' + calm.might : '') + '. Win, and two charms come along' + (placesFor(s) < PLACES_MOST ? ', with room for one more' : ''), el('i', '', others.length ? (others.some((p) => p.dares) ? others.filter((p) => p.dares).map((p) => p.name).join(', ') + (others.filter((p) => p.dares).length > 1 ? ' want to' : ' wants to') : 'Only if all of you want to') : ''));
        dare.onclick = () => { pressing = false; room.say([DARE, s.seats[me].dares ? 0 : 1]); };
        o.append(row, ...(s.seats[me].late || s.skip > 1 ? [] : [dare]), ...(full ? [gives] : []));
        // The way on stays where it is, however much there is to tell; with too much for the window
        // things move closer, and then it can be rolled.
        const rolls = el('div', 'scrolls');
        rolls.append(...o.children);
        o.append(rolls, ...(dare.parentNode ? [dare] : []), up, rest);
        o.classList.remove('many', 'more');
        for (const c of ['many', 'more']) if (rolls.scrollHeight > rolls.clientHeight + 1) o.classList.add(c);
        rolls.scrollTop = full && drop < 0 ? rolls.scrollHeight : rolled;
    }
    if (s.phase === 'fallen') {
        const e = s.ended;
        if (kept.last !== e.at + s.home.length) { kept.last = e.at + s.home.length; kept.runs.push({ when: Date.now(), floor: e.floor, home: e.home }); keep(); }
        const mine = s.seats[me], many = s.seats.filter((p) => p.in && !p.mate).length > 1, where = el('div', 'offer begins'), see = el('button', '', 'See home');
        see.onclick = () => home(true);
        for (const f of begins(s)) {
            const b = el('button', mine.again === f ? 'on' : ''), who_ = s.seats.filter((p, j) => p.in && !p.mate && j !== me && p.again === f).map((p) => p.name).join(', ');
            b.append(el('b', '', f === 1 ? 'Climb again' : 'Climb from floor ' + f), f === 1 ? 'From the foot of the stair' : (f === STRAIGHT ? '' : STORIES[storyOf(f)].name + ': ') + 'choose three charms first');
            if (many) b.append(el('i', '', who_ || '\u00a0'));
            b.onclick = () => { pressing = false; room.say([AGAIN, f]); };
            where.append(b);
        }
        o.append(el('h2', '', 'The light went out on floor ' + e.floor), el('p', 'ask', nameOf(e.who) + ' had ' + e.left + ' left. ' + (e.came ? 'On beat ' + e.beat + ' it struck ' + e.came + ', and ' + (e.held ? 'only ' + e.held + ' was' : 'nothing was') + ' held off' : '')), el('p', '', s.home.reduce((n, t) => n + t.length, 0) + ' creatures came home, ' + e.lost + ' stayed on the stair  ·  most floors beaten: ' + s.seats[me].best + (s.seats[me].news.length ? '  ·  ' + s.seats[me].news.length + ' new places lit' : '')), el('p', '', 'The keepers here are tired: ' + Math.round(100 - strengthLeft(s) * 100) + '% weaker next time'), where, ...(many && mine.again ? [el('p', '', waiting('again'))] : []), see, mates());
    }
}
function mates() {
    const d = el('div', 'offer mates'), most = 4 - s.seats.filter((p) => p.in && !p.mate).length;
    for (const n of [0, 1, 2, 3].slice(0, most + 1)) { const b = el('button', (s.keeper ? s.seats.filter((p) => p.in && p.mate).length : kept.mates) === n ? 'on' : '', n ? 'With ' + n : 'Alone'); b.onclick = () => { kept.mates = n; keep(); room.say([MATES, n]); for (const o of d.children) o.classList.toggle('on', o === b); }; d.appendChild(b); }
    return d;
}

// --- what one does ---------------------------------------------------------------------------
function note(text) { $('#note').textContent = text; $('#note').classList.toggle('kind', text.startsWith('Those that shine')); clearTimeout(note.t); note.t = setTimeout(() => { $('#note').textContent = ''; }, 2200 + text.length * 45); }
/** Whether the stair has room for a part of the plan. */
function holds(part) { const after = withPlan(s.table, [...part, ...sent.flatMap((o) => o.plan)]).length; return after <= roomFor(s) || after <= s.table.length; }
/** What of the plan can be laid now: a part of it, or, where that is a set too many, all that is whole together, or another part that makes room. */
function next() {
    const hand = s.seats[me].hand, part = draft.part(s.table, hand);
    if (!part || holds(part)) return part;
    const whole = draft.sets.filter(kindOf);
    return [whole, ...whole.map((o) => [o])].find((p) => draft.look(s.table, hand, p).ready && holds(p)) || part;
}
const steps = [];
/** The turn one has said ready in, until one takes it back oneself or changes something. */
let wasReady = '';
let stepBack = null;
function changed(wish) {
    wasReady = '';
    for (let part; (part = next());) {
        if (!holds(part)) { note('The stair holds ' + roomFor(s) + ' sets: make two into one'); break; }
        room.say([LAY, ...planToBytes(part)]);
        kept.laid++;
        sound.whole(part.reduce((a, b) => (b.length > a.length ? b : a)).map((id) => [colourOf(id), numberOf(id)]).sort((a, b) => a[1] - b[1]));
        sent.push({ plan: part, until: s.frame + 90 });
        // What stood there before the last move: one step back leads there, not to the hand at once.
        const own = part.flat().filter((id) => s.seats[me].hand.includes(id));
        if (own.length > 1 && draft.past.length) steps.push({ key: [...own].sort((a, b) => a - b).join(), turn: s.floor + ':' + s.keeper.turn, sets: draft.past.at(-1).map((o) => [...o]), past: draft.past.slice(0, -1) });
        draft.sets = draft.sets.filter((o) => !part.includes(o));
        draft.past = [];
    }
    draw(wish);
}
/** Whom one means: the field of one in front reaches over the one behind it, so a number under the pointer goes first, then the body whose middle is nearest. */
function meant(ev) {
    const e = ev.target.closest && ev.target.closest('.piece');
    if (!e) return null;
    let best = e, least = Infinity;
    for (const id of at.keys()) {
        const far = (r) => (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom ? Math.hypot(ev.clientX - (r.left + r.right) / 2, ev.clientY - (r.top + r.bottom) / 2) : Infinity);
        const d = Math.min(far(pieces[id].firstChild.getBoundingClientRect()) - 1000, far(pieces[id].getBoundingClientRect()));
        if (d < least) { least = d; best = pieces[id]; }
    }
    return best;
}
/** The one whose words “click to give” are under the pointer. */
const wanted = (ev) => pieces.find((e) => { if (e.hidden || !e.dataset.wants) return false; const r = e.getBoundingClientRect(); return Math.abs(ev.clientX - (r.left + r.right) / 2) < 110 && ev.clientY > r.top - 24 && ev.clientY <= r.top; }) || null;
addEventListener('pointerdown', (ev) => {
    const e = meant(ev) || (s && s.phase === 'plan' && wanted(ev));
    if (e && s && ev.button === 2) { show(+e.dataset.id); return; }
    if (s && ev.button === 2 && s.phase === 'plan') { const n = beatAt(ev.clientX, ev.clientY); if (n) askOn(n); return; }
    if (!e || !s || ev.button) return;
    const id = +e.dataset.id, r = e.getBoundingClientRect();
    if (s.phase === 'spoils') { sends(id); return; }
    if (s.phase !== 'plan') { if (s.phase === 'act') note('The strike is running: move them when it is over'); return; }
    if (hint.size) { hint.clear(); draw(); }
    hold = { id, x: ev.clientX, y: ev.clientY, dx: ev.clientX - r.left, dy: ev.clientY - r.top, moved: false };
    sound.touch(colourOf(id), numberOf(id));
    ev.preventDefault();
});
/** After a win: the set of this creature climbs on, or goes home after all. */
function sends(id) { const k = s.table.findIndex((t) => t.includes(id)); if (k >= 0) room.say([SEND, id, s.carry.includes(k) ? 2 : 1]); }
/** What a creature does, beside it, while the pointer rests on it. */
function beside(t, r) { const half = t.offsetWidth / 2 + 8; Object.assign(t.style, { left: Math.max(half, Math.min(innerWidth - half, r.left + r.width / 2)) + 'px', top: r.top - 6 + 'px' }); }
let aimed = null;
function about(ev) {
    const at = !hold && ev.target.closest, e = at && ev.target.closest('.piece'), sign = at && ev.target.closest('.far span, .theirs span, .ours b, #out, #bag'), t = $('#about');
    t.hidden = !e && !sign;
    if (sign) { const r = sign.getBoundingClientRect(); t.textContent = sign.dataset.says; beside(t, r); return; }
    if (!e || !s) return;
    const id = +e.dataset.id, c = muster(withPlan(s.table, plans()).map((o) => o.ids).filter(kindOf), s.charms, lone(s), handsOf(s)).flat().find((o) => o.id === id), k = colourOf(id), r = e.getBoundingClientRect();
    const q = c && [c.q, Math.ceil(c.q / 2), c.q * 2, c.q][k], naps = pieces[id].classList.contains('naps'), f = s.keeper.fears;
    t.textContent = SHAPES[k] + ' ' + ABOUT[k][0] + (naps && !k ? ' would strike for' : ' ' + ABOUT[k][1]) + (c ? ' ' + (k || !f ? q : Math.ceil(q / 2)) : k === 1 || k === 2 ? '' : ' 3 or more') + (k && !naps ? ' and strikes for ' + (k === f && c ? c.q : 1) : '') + ', on beat ' + numberOf(id) + (naps ? '. Asleep: it strikes again when its set is added to or remade' : '');
    // (Of one in the hand it stands above the row of figures, not on it.)
    const row = cols[0].near.getBoundingClientRect().top;
    beside(t, r.top > row ? { left: r.left, width: r.width, top: row } : r);
}
addEventListener('pointermove', (ev) => {
    about(ev);
    // The one a press would take is lit, also where several lie over each other.
    const aim = !hold && s && s.phase === 'plan' ? meant(ev) : null;
    if (aim !== aimed) { if (aimed) aimed.classList.remove('aim'); if (aim) aim.classList.add('aim'); aimed = aim; }
    if (!hold) return;
    if (!hold.moved && Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) < 5) return;
    hold.moved = true;
    pieces[hold.id].classList.add('held');
    hold.at = [ev.clientX - hold.dx + box.p / 2, ev.clientY - hold.dy + box.p / 2];
    const to = below(hold.at[1]) || lone(s).includes(hold.id) ? null : target(...hold.at, hold.id);
    joins(to ? to.ids : []);
});
addEventListener('pointerup', (ev) => {
    const h = hold;
    hold = null;
    if (!h) return;
    pieces[h.id].classList.remove('held');
    joins([]);
    if (s.phase !== 'plan') { draw(); return; }
    const mine = s.seats[me], inPlan = draft.sets.some((o) => o.includes(h.id)), inHand = mine.hand.includes(h.id);
    if (!h.moved && !inHand && s.frame - (wished.get(me) ?? -1e9) < JUST) { talk.point({ id: h.id }); showed.set(me, { id: h.id, f: s.frame }); backWhat(me); return; }
    if (!h.moved) { if (inHand && !inPlan && !give(h.id)) fits(h.id); return; }
    const cx = ev.clientX - h.dx + box.p / 2, cy = ev.clientY - h.dy + box.p / 2;
    // One of your own that lies on the stair since this turn goes there too, by way of the hand.
    const own = inHand || mine.fresh.includes(h.id), lift = () => { if (inPlan) draft.back([h.id], s.table); if (!inHand) room.say([BACK, h.id]); };
    // (Over a field is where the pointer is; beside it, where the creature is.)
    const to_ = inHand && !inPlan ? [...$('#seats').children].find((e) => { const r = e.getBoundingClientRect(); return ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom; }) : null;
    if (to_) { const j = +to_.dataset.seat; if (j !== me) { room.say([GIVE, h.id, j]); note('Given to ' + s.seats[j].name); } draw(); return; }
    const bag = $('#bag').getBoundingClientRect(), field = $('#out').getBoundingClientRect();
    const on = (r) => ev.clientX < r.right && ev.clientX > r.left && ev.clientY > r.top && ev.clientY < r.bottom;
    if (own && !on(field) && (on(bag) || (cx < bag.right + 12 && cy > bag.top - 12))) {
        if (mine.swapped >= SWAPS) note('Two swaps a turn'); else { lift(); room.say([SWAP, h.id]); sound.swap(); }
        draw();
        return;
    }
    const slot = field;
    if (own && (on(slot) || cx < slot.right + 12 && cy > slot.top - 12)) {
        if (mine.out >= 0) note('One a turn stands alone'); else { lift(); room.say([OUT, h.id]); }
        draw();
        return;
    }
    if (below(cy)) {
        if (inPlan && !mine.fresh.includes(h.id)) { draft.back([h.id], s.table); if (!inHand && !withPlan(s.table, plans()).some((o) => o.ids.includes(h.id) && kindOf(o.ids))) rejoin(h.id); }
        else if (mine.fresh.includes(h.id) || mine.out === h.id) backToHand(h.id);
        else if (!inHand) note('Only what you laid this turn goes back to your hand');
        draw();
        return;
    }
    const [fx, , fz] = onFloor(cx, cy, 0.6);
    if ((inHand || inPlan) && !target(cx, cy, h.id) && lone(s).some((o) => o !== h.id && at.has(o) && Math.hypot(at.get(o).x - fx, at.get(o).z - fz) < 0.7)) { note('That one stands alone this turn: nothing goes with it'); draw(); return; }
    if (lone(s).includes(h.id)) { note(mine.out === h.id ? 'It stands alone this turn: drag it back to your hand first' : (s.seats.find((p) => p.out === h.id) || { name: 'Another' }).name + ' sent it out alone: only they can take it back'); draw(); return; }
    if (!inHand && !inPlan && (on(bag) || on(slot) || (cx < Math.max(bag.right, slot.right) + 12 && cy > slot.top - 12)) && !mine.fresh.includes(h.id) && mine.out !== h.id) { note('Only creatures of your hand can go there'); draw(); return; }
    const to = target(cx, cy, h.id), own_ = !inHand && !inPlan && withPlan(s.table, plans()).find((o) => o.ids.includes(h.id));
    if (own_ && to && to.ids.every((id) => own_.ids.includes(id))) note('It is back in its set');
    draft.put([h.id], to && to.ids[0], s.table);
    if (!to) laidAt = { x: fx, z: fz, id: h.id, turn: s.floor + ':' + s.keeper.turn };
    changed(Math.max(0, Math.round(rowOf(onFloor(cx, cy, 0.6)[2]))));
});
/** What the plan has taken out of the set that `id` lies in on the stair goes back into it. */
function rejoin(id) {
    const t = s.table.find((o) => o.includes(id)), away = t ? draft.sets.flat().filter((x) => t.includes(x)) : [];
    if (away.length) draft.back(away, s.table);
    return away.length > 0;
}
/** One laid this turn goes back to the hand, or one reads why it cannot. */
function backToHand(id) {
    rejoin(id);
    const then = structuredClone(s);
    if (takeBack(structuredClone(s), me, id)) room.say([BACK, id]);
    // Laid with others from the stair: they go back to where they were, and it to the hand.
    else if (undone(then, me) && then.seats[me].hand.includes(id)) room.say([UNDO]);
    else note('Its set falls apart without it: take the others out of it first');
}
const below = (y) => y > below.line();
below.line = () => onScreen(0, 0, LANES.front + 0.35)[1];
/** Where one was last laid down by itself. */
let laidAt = null;
/** The set that one would join, dropped here: on or beside it as things lie on the floor, and one it could belong to. One it makes whole reaches further, one it is taken from less far. */
let finger = null;
for (const kind of ['pointermove', 'pointerup']) addEventListener(kind, (ev) => { finger = [ev.clientX, ev.clientY]; }, { capture: true });
/** The set of the creature the pointer is over, if the held one could go there: held by its number, its feet are elsewhere. */
function under(id) {
    let best = null, least = Infinity;
    if (finger) for (const o of places.at) {
        const ids = o.cells.map((c) => c.id).filter((c) => c !== id);
        if (ids.length < o.cells.length || lone(s).includes(ids[0]) || !goes(ids, id)) continue;
        for (const c of ids) {
            const r = pieces[c].getBoundingClientRect(), dx = Math.abs(finger[0] - (r.left + r.right) / 2) / (r.width / 2), dy = Math.abs(finger[1] - (r.top + r.bottom) / 2) / (r.height / 2);
            if (dx < 1 && dy < 1 && dx + dy < least) { least = dx + dy; best = { ids }; }
        }
    }
    return best;
}
function target(cx, cy, id) {
    const [fx, , fz] = onFloor(cx, cy, 0.6), from = at.get(id), away = from && Math.hypot(from.x - fx, from.z - fz) > 0.5;
    let near = null, least = 1, whole = null, best = 1;
    for (const o of places.at) {
        const others = o.cells.filter((c) => c.id !== id), ids = others.map((c) => c.id);
        if (!others.length || lone(s).includes(ids[0]) || !goes(ids, id)) continue;
        const spots = others.map(stand), x0 = Math.min(...spots.map((p) => p.x)), x1 = Math.max(...spots.map((p) => p.x)), z0 = Math.min(...spots.map((p) => p.z)), z1 = Math.max(...spots.map((p) => p.z));
        const reach = others.length < o.cells.length ? 0.8 : kindOf([...ids, id]) ? 1.6 : 1, d = Math.max(Math.max(x0 - fx, fx - x1, 0) / (LANES.width * 1.35), Math.max(z0 - fz, fz - z1, 0) / (LANES.row * 0.62)) / reach;
        if (d < least) { least = d; near = { ids }; }
        if (away && others.length === o.cells.length && d < best && kindOf([...ids, id])) { best = d; whole = { ids }; }
    }
    // One that was laid just here and has moved aside for a neighbour is still meant.
    if (!near && !whole && laidAt && laidAt.turn === s.floor + ':' + s.keeper.turn && Math.hypot(laidAt.x - fx, laidAt.z - fz) < 0.9) { const o = places.at.find((q) => q.ids.includes(laidAt.id)), ids = o ? o.ids.filter((x) => x !== id) : []; if (ids.length && goes(ids, id)) near = { ids }; }
    // Pulled out of its set, it goes to one it completes, though its own is nearer.
    return whole || (near && near.ids.length && kindOf([...near.ids, id]) ? near : under(id) || near);
}
/** Shows which set the held one would join. */
function joins(ids) { const on = new Set(ids); pieces.forEach((e, id) => e.classList.toggle('joins', on.has(id))); }
/** Whether one could ever stand in a set with these, whatever is still missing. */
function goes(ids, id) { const n = numberOf(id), c = colourOf(id); return ids.every((o) => numberOf(o) === n && colourOf(o) !== c) || ids.every((o) => colourOf(o) === c && numberOf(o) !== n); }
addEventListener('pointercancel', () => { joins([]); if (hold) pieces[hold.id].classList.remove('held'); hold = null; draw(); });
/** A click on one in the hand: it goes where it fits, best for the turn. */
function fits(id) {
    const begun = draft.sets.find((o) => completes(o, id));
    if (begun) { draft.put([id], begun[0], s.table); changed(); return; }
    let best = null, most = -Infinity;
    for (const t of withPlan(s.table, plans())) if (kindOf(t.ids) && kindOf([...t.ids, id])) {
        const f = forecast(s, s.table.map((o) => (o.includes(t.ids[0]) ? sorted([...t.ids, id]) : o))), v = f.dealt * 2 - f.taken * 3 + (f.won ? 999 : 0);
        if (v > most) { most = v; best = t.ids[0]; }
    }
    if (best === null) { note('It fits no set as they stand'); return; }
    draft.put([id], best, s.table);
    changed();
}
/** Shows creatures of the hand and the stair that make sets together. */
function help() {
    if (s.phase !== 'plan') return;
    const got = find(s.table, s.seats[me].hand, { deep: 3, tries: 4000 });
    hint.clear();
    if (got && !holds(got.plan)) note('The stair is full: add to its sets, or make two into one');
    else if (got) { for (const id of got.plan.flat()) hint.add(id); note('Those that shine make sets together'); } else { const p = s.seats[me], more = [p.swapped < SWAPS && s.bag.length ? 'swap one' : '', p.out < 0 && p.hand.length ? 'send one out alone' : ''].filter(Boolean).join(', or '); note((p.hand.length ? 'Nothing of your hand goes down as it is' : 'All of your hand is down') + (more ? ': ' + more : ': move those on the stair, or strike')); }
    draw();
}
/** Gives one of the hand to whoever needs it for a set they have begun, if anybody does. */
function give(id) {
    const to = s.phase === 'plan' && s.seats[me].hand.includes(id) ? neededBy(s, me, id) : -1;
    if (to >= 0) room.say([GIVE, id, to]);
    return to >= 0;
}
/** Points at one, for the others to see. */
function show(id) {
    if (give(id)) return;
    if (s.table.some((t) => t.includes(id))) room.say([ASK, 0, id]);
    talk.point({ id }); showed.set(me, { id, f: s.frame }); if (talk.voice.with) { kept.shown = (kept.shown || 0) + 1; keep(); label(id, 'You'); } }
/** The beat of the column at a place on the screen, on the stair or among the figures before it; 0 for none. */
function beatAt(x, y) {
    if (y < onScreen(0, 0, LANES.back)[1] || y > below.line() + 90) return 0;
    // (Under the stair the figures say which beat it is.)
    const under = cols.findIndex(({ near }) => { const r = near.getBoundingClientRect(); return y >= r.top && x >= r.left && x < r.right; });
    if (under >= 0) return under + 1;
    const n = Math.round(onFloor(x, Math.min(y, below.line()), 0)[0] / LANES.width) + 5;
    return n >= 1 && n <= 9 ? n : 0;
}
/** One asks everybody to do something on a beat: guard it where the keeper strikes through, else more of what strikes. */
function askOn(beat) {
    const r = forecast(s).beats[beat - 1], guard = !!(r && r.strike);
    talk.point({ beat, guard });
    room.say([ASK, beat, guard ? 1 : 0]);
    if (talk.voice.with) { kept.shown = (kept.shown || 0) + 1; keep(); }
    askedOn(beat, guard, 'You');
}
function askedOn(beat, guard, name) {
    const near = cols[beat - 1].near;
    near.querySelector('.ask')?.remove();
    const e = el('div', 'ask', name + (guard ? ': ■ guard ' : ': ' + SHAPES[s.keeper.fears || 0] + ' strike ') + beat);
    near.appendChild(e);
    setTimeout(() => e.remove(), 9000);
}
function shown(seat, { id, beat, guard }) {
    if (Number.isInteger(beat) && beat >= 1 && beat <= 9 && s.seats[seat]) { askedOn(beat, !!guard, s.seats[seat].name); return; }
    if (!Number.isInteger(id) || !pieces[id] || !s.seats[seat]) return;
    showed.set(seat, { id, f: s.frame });
    if (s.frame - (wished.get(seat) ?? -1e9) < JUST) { backWhat(seat); return; }
    if (at.has(id) && !s.seats[me].hand.includes(id)) label(id, s.seats[seat].name);
    else if (s.seats[seat].hand.includes(id)) note(s.seats[seat].name + ' has ' + SHAPES[colourOf(id)] + ' ' + numberOf(id));
}
function label(id, name, ms = 9000) { clearTimeout(pointed.get(id)); pieces[id].dataset.by = name; pointed.set(id, setTimeout(() => { delete pieces[id].dataset.by; pointed.delete(id); }, ms)); }
/** Who came and who went, long enough to be read; and for whom a partner plays on. */
function goings() {
    const now = s.seats.map((p) => (p.in && !p.mate ? p.name : ''));
    now.forEach((name, i) => { if (name) gone.delete(i); else if (seated[i] && s.seats[i].mate) gone.set(i, seated[i]); });
    seated = now;
    s.seats.forEach((p, i) => { if (p.in && !p.mate && i !== me) tale.with.add(p.name); });
    if (room.where !== 'here') comings.look(s.seats.map((p) => ({ on: p.in, computer: p.mate, name: p.name, done: p.ready })), me, false);
}
/** What the others lay has their name for a moment, and whoever makes the turn worse is named. */
let worse = null;
function laid() {
    // Mended since: then it is no longer said.
    if (worse) { const now = s.phase === 'plan' && forecast(s); if (!now || (worse.light ? now.light >= worse.light[0] : now.won)) { if (/ would (be left|stand|go out)/.test($('#note').textContent)) $('#note').textContent = ''; worse = null; } }
    const news = s.log.filter((o) => o.f > heard);
    for (const o of news) {
        heard = Math.max(heard, o.f);
        const by = o.who !== me && s.frame - o.f < 60 && s.seats[o.who] ? s.seats[o.who].name : '';
        if (o.t === 'give') { if (o.to === me && s.seats[o.who] && s.frame - o.f < 60) { note(s.seats[o.who].name + ' gives you ' + SHAPES[colourOf(o.id)] + ' ' + numberOf(o.id)); setTimeout(() => label(o.id, 'from ' + s.seats[o.who].name, 15000), 50); sound.swap(); } continue; }
        if (o.t === 'charm') for (const e of pieces) delete e.dataset.by;
        if (o.t === 'charm' && s.frame - o.f < 60 && s.seats.filter((p) => p.in && !p.mate).length > 1) { note(CHARMS[o.c].name + ' comes along, chosen by ' + o.by.map((i) => (i === me ? 'you' : s.seats[i].name)).join(' and ') + (o.turn >= 0 && s.seats[o.turn] ? '. You chose differently, and between two floors one of you decides in turn' : '')); continue; }
        if (o.t === 'ends' && s.frame - o.f < 60) note('It cannot stand any longer: your sets finish it');
        if (o.t === 'theirs' && o.who === me && s.frame - o.f < 60) note(s.seats[o.whom].name + ' wants that to climb: it stays');
        if (o.t === 'worse' && s.frame - o.f < 60) { worse = o; note((by ? by + ' has changed something: ' : 'With that ') + (o.light ? 'light ' + o.light[1] + ' would be left, not ' + o.light[0] + '. Strike again if that is right' : o.won ? nameOf(s.keeper.who) + ' would stand, with ' + o.life + ' left' : 'the light would go out')); }
        else if (o.t === 'carry' && by && at.has(o.id)) label(o.id, by + (o.on ? ': climbs' : ': goes home'));
        else if (o.t === 'cannot' && s.frame - o.f < 60) { if (talk) talk.say(o.who, 'cannot'); note(s.seats[o.who].name + ' has nothing that would help there'); }
        else if (o.t === 'without' && s.frame - o.f < 60 && o.whom !== me) note((by || 'You') + (by ? ' goes' : ' go') + ' on without ' + s.seats[o.whom].name + ' until they are back');
        else if (o.t === 'lay' && by && at.has(o.laid[0])) label(o.laid[0], by, 4500);
    }
}
/** What each has pointed at last, and when. */
const showed = new Map(), JUST = 12 * 60;
/** Who has said “Take that back”, and when: what they point at right after it is what they meant. */
const wished = new Map();
function asksBack(seat) {
    wished.set(seat, s.frame);
    backWhat(seat);
    if (seat === me && s.phase === 'plan' && !(s.frame - (showed.get(me) || { f: -1e9 }).f < JUST)) $('#note').textContent += '. Or click what you mean';
}
/** “Take that back” means what the one who says it has just pointed at, else the last thing that anybody but them has laid: it is named and marked. */
function backWhat(seat) {
    if (s.phase !== 'plan') return;
    const theirs = s.log.filter((l) => l.t === 'lay' && l.who !== seat && s.seats[l.who] && s.seats[l.who].in && l.laid.some((id) => at.has(id))), to = showed.get(seat), sent_ = to && s.frame - to.f < JUST && s.seats.find((p, i) => i !== seat && p.in && p.out === to.id), set = to && s.frame - to.f < JUST ? s.table.find((t) => t.includes(to.id)) : null;
    const o = sent_ ? { who: s.seats.indexOf(sent_), laid: [to.id] } : set && theirs.findLast((l) => l.laid.some((id) => set.includes(id))) || theirs.at(-1);
    if (!o) return;
    const what = [...o.laid].sort((a, b) => numberOf(a) - numberOf(b)).map((id) => SHAPES[colourOf(id)] + numberOf(id)).join(' ');
    note((seat === me ? 'You ask ' : s.seats[seat].name + ' asks ') + (o.who === me ? 'you' : s.seats[o.who].name) + ' to take back ' + what);
    label(o.laid.find((id) => at.has(id)), seat === me ? 'take back?' : s.seats[seat].name + ': take back');
}
/** The last thing laid on the stair is taken back: first what is not whole yet, then one's own last change. */
function undo() {
    // Part of a plan may have been laid since: what is left of it then goes back as a whole.
    if (!draft.empty) { if (draft.past.length) draft.undo(); else draft.clear(); draft.follow(s.table, s.seats[me].hand); draw(); }
    else if (s.phase === 'plan' && undoable(s, me)) {
        const key = [...undoable(s, me).laid].sort((a, b) => a - b).join(), i = steps.findLastIndex((o) => o.key === key && o.turn === s.floor + ':' + s.keeper.turn);
        if (i >= 0) stepBack = { ids: key.split(',').map(Number), ...(({ sets, past }) => ({ sets, past }))(steps.splice(i, 1)[0]), until: s.frame + 90 };
        room.say([UNDO]);
    }
}
$('#undo').onclick = undo;
$('#hint').onclick = help;
$('#ready').onclick = () => { if (draft.sets.length) { note('Finish the set with the broken edge first, or drag it back to your hand'); return; } room.say([READY, s.seats[me].ready ? 0 : 1]); };
addEventListener('keydown', (ev) => {
    if (ev.target.tagName === 'INPUT') return;
    if (ev.key === 'Escape' && !$('#party').hidden) { party(false); return; }
    if (ev.key === 'Escape' && !$('#home').hidden) { home(false); return; }
    if (ev.key === 'z') undo();
    if (ev.key === 'Escape') { draft.clear(); draw(); }
    if (ev.key === 'h') help();
});
addEventListener('resize', () => { if (!$('#home').hidden) home(true); }); addEventListener('resize', () => { measure(); draw(); });

// --- who one plays with ------------------------------------------------------------------------
/** Alone and before the first floor is won, one may begin elsewhere. */
function foot() {
    if (!s || !s.keeper || room.where !== 'here' || !(s.skip || s.phase === 'plan' && !s.keeper.turn && !s.charms.length && !s.home.length) || begins(s).length < 2) return [];
    const d = el('div', 'offer mates');
    for (const f of begins(s)) { const b = el('button', s.floor === f ? 'on' : '', f > 1 ? 'Floor ' + f + ', with three charms' : 'Floor ' + f); b.onclick = () => { room.say([AGAIN, f]); party(false); }; d.append(b); }
    return [el('p', '', 'Where the climb begins'), d];
}
function party(open, says = '') {
    const p = $('#party');
    p.hidden = !open;
    if (!open) { tip(); return; }
    p.textContent = '';
    const name = el('input'), where = el('input'), sit = el('button', '', 'Sit down'), away = room.where !== 'here', back = el('button', 'go', s && s.keeper && (s.keeper.turn || s.floor > s.from || away) ? 'Back to the stair' : 'Play');
    name.value = kept.name; name.placeholder = 'Your name'; name.maxLength = 16;
    where.value = kept.where; where.placeholder = 'computer:port';
    for (const [e, label] of [[name, 'Your name'], [where, 'Which computer holds the table']]) e.setAttribute('aria-label', label);
    name.onchange = () => { kept.name = name.value.trim(); keep(); };
    where.onchange = () => { kept.where = where.value.trim(); keep(); };
    const go = async () => {
        kept.name = name.value.trim(); kept.where = where.value.trim(); keep();
        if (!kept.name || !kept.where) { party(true, kept.name ? 'Which computer?' : 'A name first'); return; }
        const [host, port] = kept.where.split(':');
        sit.disabled = true; sit.textContent = 'Going there';
        try { enter(await join(rules, { host, port: +port || PORT, name: kept.name, kept: mineToo(), onclose: (why, left) => { if (left) { enter(left); note('The table is gone. The climb goes on here, and the computer plays for the others'); return; } alone(); party(true, why); } })); bring = true; party(false); } catch (e) { party(true, e.message); }
    };
    // With a computer named, sitting down there is what one is about to do.
    const lit = () => { const there = !away && !!where.value.trim(); sit.classList.toggle('go', there); back.classList.toggle('go', !there); };
    where.oninput = lit; lit();
    sit.onclick = go; where.onkeydown = (ev) => { if (ev.key === 'Enter') go(); };
    back.onclick = () => party(false);
    const table = el('div', 'offer');
    if (away) { const l = el('button', '', 'Leave the table'); l.onclick = leave; table.append(l); if (s.seats.some((p, i) => p.in && !p.mate && i !== me)) table.append(el('p', '', 'The computer plays on with your hand, and what you laid stays: the others lose nothing')); } else table.append(where, sit);
    const ends = s && s.keeper && (s.floor > 1 || s.charms.length) && !away ? el('p', '', 'Sitting down there ends your climb here. Your huts come along') : '';
    const loud = el('input');
    loud.type = 'range'; loud.min = 0; loud.max = 1; loud.step = 0.05; loud.value = kept.loud; loud.setAttribute('aria-label', 'How loud');
    loud.oninput = () => { kept.loud = +loud.value; sound.loud(kept.loud); keep(); }; loud.onchange = () => sound.touch(1, 5);
    const heard = el('label', 'loud', 'Sound'); heard.append(loud);
    p.append(el('h2', '', 'Hollowstair'), name, heard, el('p', '', 'Partners the computer plays'), mates(), ...foot(), el('p', '', away ? 'At the table on ' + room.where : 'Or together, at a table on another computer'), table, ends, el('p', 'bad', says), back);
    tip();
}
/** The wall at home: a place for every set there can be. */
const isle = { canvas: null, home: null, coming: null };
const view_ = { canvas: $('#view'), scene: stage.scene };
/** Only what is seen is drawn: a scene whose canvas is out of the page rests until it comes back. */
function swap(gone, back) {
    if (gone) gone.remove();
    if (back.canvas.isConnected) return;
    document.body.prepend(back.canvas);
    back.scene.attachTo(back.canvas);
}
/** The island is made when somebody first goes there. */
/** Between two floors, what goes home counts for whoever gets up as well. */
function takeHome() {
    if (s.phase !== 'spoils' || s.skip) return;
    const go = s.table.filter((_, k) => !s.carry.includes(k));
    kept.album = [...new Set([...kept.album, ...s.seats[me].album, ...go.map(placeOf)])];
    kept.bank = s.seats[me].bank + go.reduce((n, t) => n + t.length * t.length, 0);
    keep();
}
/** One gets up from a table: the others play on, and what one has lit stays one's own. */
function leave() {
    takeHome();
    const mine = s.seats[me], left = { ...tale, floor: s.floor, laid: mine.laid, lit: Math.max(kept.album.length, mine.album.length), others: s.seats.some((p, i) => p.in && !p.mate && i !== me) };
    hint.clear(); room.close(); alone(); farewell(left);
}
/** What one did at a table since one sat down there: whom one saw fall, and with whom. */
let tale = { beaten: [], with: new Set(), had: [] };
/** The page for whoever gets up: what was done together, and what comes home. */
function farewell({ beaten, with: who, floor, laid, lit, others }) {
    const p = $('#party'), names = [...who], fallen = el('div', 'fallen'), on = el('button', 'go', 'Good');
    p.hidden = false; p.textContent = '';
    for (const o of beaten.slice(-20)) fallen.append(el('span', o.woken ? 'woken' : '', nameOf(o.who)));
    on.onclick = () => party(true);
    p.append(el('h2', '', 'You left on floor ' + floor), ...(names.length ? [el('p', 'ask', 'With ' + (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' : '') + names.at(-1))] : []),
        ...(beaten.length ? [el('p', '', beaten.length + (beaten.length > 1 ? ' keepers' : ' keeper') + ' brought down'), fallen] : []),
        el('p', '', (laid ? 'You laid ' + laid + ' creatures  ·  ' : '') + lit + ' huts are lit at home'),
        ...(others ? [el('p', '', 'The computer plays on with your hand: the others lose nothing')] : []), ...(kept.from > 1 ? [el('p', '', 'Your own stair begins at floor ' + kept.from)] : []), on);
    tip();
}
async function home(open) {
    const h = $('#home');
    h.hidden = !open;
    if (!open) { swap(isle.canvas, view_); return; }
    const { album, news } = s.seats[me], since = album.filter((p) => !tale.had.includes(p)), n = album.length, next = (Math.floor(n / 8) + 1) * 8, b = el('button', 'go', 'Back to the stair'), says = el('div', 'says'), title = el('div', 'title');
    b.onclick = () => home(false);
    title.append(el('h2', '', 'Home'), el('p', '', n + ' of ' + PLACES + ' huts lit' + (since.length ? ', ' + since.length + ' of them since you sat down' : '') + '  ·  every climb begins with ' + glow(album) + ' more light' + (next <= PLACES ? '  ·  2 more at ' + next : '')), el('p', 'how', 'A set that goes home for the first time lights a hut'));
    if (!isle.canvas) { isle.canvas = el('canvas'); isle.coming = createHome(isle.canvas, stage.kinds).then((o) => { isle.home = o; }); }
    view_.canvas.remove();
    h.replaceChildren(isle.canvas, title, says, b);
    says.hidden = true;
    await isle.coming;
    const o = isle.home;
    if (h.hidden) return;
    o.scene.attachTo(isle.canvas);
    o.resize(innerWidth, innerHeight); o.show(album, news);
    for (let k = 0; k < 5; k++) { const have = album.filter((p) => o.of(p).style === k).length, l = el('div', 'hill c' + k, k < 4 ? SHAPES[k] + ' ' + ABOUT[k][0] + '  ' + have + ' of 28' : 'One number, different kinds  ' + have + ' of 45'), [x, y] = o.over(k); l.style.left = x + 'px'; l.style.top = y + 'px'; h.append(l); }
    since.forEach((p, i) => { const { at } = o.of(p), [x, y] = o.onScreen(at[0], at[1] + 0.95, at[2]), e = el('div', 'new', '★'); e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.animationDelay = Math.min(2.4, i * 0.09) + 's'; h.append(e); });
    isle.canvas.onpointermove = (ev) => {
        const p = o.at(ev.clientX, ev.clientY);
        says.hidden = p < 0;
        if (p < 0) return;
        const { kinds, numbers, at } = o.of(p), [x, y] = o.onScreen(at[0], at[1] + 1.05, at[2]);
        says.textContent = (kinds.length > 1 ? kinds.map((k) => SHAPES[k] + numbers[0]).join(' ') : SHAPES[kinds[0]] + ' ' + numbers[0] + ' to ' + numbers.at(-1)) + (album.includes(p) ? (since.includes(p) ? '  ★ came today' : '') : '  still dark');
        says.style.left = x + 'px'; says.style.top = y + 'px';
    };
}
$('#where').onclick = () => home($('#home').hidden);
$('#who').onclick = () => party($('#party').hidden);

/** Begins at the table of `r`, a Room or what join() gives. */
export function enter(r) { rowOfTurn = '';
    if (talk) talk.close();
    talk = new Talk(r, { onpoint: shown, note, onsaid: (seat, word) => { if (word === 'back') asksBack(seat); }, change: () => { if (s && s.keeper) who(); } });
    $('#talk').append(talk.bar);
    heard = 0;
    seated = [];
    tale = { beaten: [], with: new Set(), had: [...kept.album] };
    gone.clear();
    comings = new Comings({ goesOn: true });
    $('#comings').replaceChildren(comings.box);
    room = r; me = r.seat; s = r.state; draft.clear(); sent = []; places.at = []; told = drawn = '';
    measure();
    if (s.keeper) draw();
}
export function alone(seed = Date.now() % 1e9, mates_ = kept.mates) {
    const r = new Room(rules, { seed, name: kept.name || 'You', kept: mineToo() });
    r.say([MATES, mates_]);
    enter(r);
}
/** A number that rises from where something was struck. */
function rise(text, cls, x, y) { const e = el('div', 'rise ' + cls, text); Object.assign(e.style, { left: x + 'px', top: y + 'px' }); document.body.appendChild(e); setTimeout(() => e.remove(), 1100); }
function happens() {
    if (s.phase === 'act' && s.beat !== beat) {
        if (beat === 0) { kept.turns++; if (asleep(s).length) kept.slept = (kept.slept || 0) + 1; keep(); }
        beat = s.beat;
        const r = s.turn.beats[beat - 1];
        if (!r) stage.rest(); else {
            stage.beat(r);
            sound.beat(r.who, r.does.strike, r.strike, r.hit + r.back);
            const [fx, fy] = stage.face;
            if (r.hit || r.back) setTimeout(() => rise('−' + (r.hit + r.back), 'hit', fx, fy), 330);
            else if (r.does.shell && r.who.length) setTimeout(() => rise('⛨', 'guard', fx, fy), 330);
            if (r.rears) setTimeout(() => { rise('It rears up!', 'hurt', fx, fy + 60); sound.rears(); }, 420);
            if (r.strike) setTimeout(() => rise('−' + r.strike, 'hurt', 250, 30), 280);
            if (r.pushed) setTimeout(() => { rise('−' + r.pushed, 'hit', fx, fy + 40); rise('−' + r.pushed * PUSH_COST, 'hurt', 250, 60); }, 560);
        }
    }
    if (s.phase !== 'act') { beat = 0; stage.rest(); }
    if (s.phase !== phase) { if (s.phase === 'spoils' && phase === 'act') { tale.beaten.push({ who: s.keeper.who, woken: s.keeper.woken, floor: s.floor, light: Math.round(s.us.light) }); if (s.keeper.great) sound.feast(); else sound.won(); } if (s.phase === 'fallen' && phase === 'act') sound.fell(); phase = s.phase; }
    if (s.phase === 'spoils' && !s.skip && stage.floor === s.keeper.who) stage.fall(s.keeper.great);
    else if (s.skip) { const w = waits(s, s.floor); stage.meet(w, habitsOf(w), false, fearsOf(w)); }
    else if (s.phase !== 'spoils' && s.phase !== 'rest') stage.meet(s.keeper.who, s.keeper.habits, s.keeper.great, s.keeper.fears);
    if (s.phase === 'plan') { const w = waits(s, s.floor + 1); stage.ask(w, habitsOf(w), w % 10 === 0, fearsOf(w)); }
}
let stirred = 0;
/** Whoever is the first at a table brings the partners chosen at home. */
let bring = false;
function bringMates() { bring = false; if (kept.mates && s.seats.filter((p) => p.in).length === 1 && (s.skip || s.phase === 'plan') && !s.keeper.turn) room.say([MATES, kept.mates]); }
for (const kind of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(kind, () => { stirred = performance.now(); }, { capture: true, passive: true });
function frame(now) {
    requestAnimationFrame(frame);
    if (!room) return;
    const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
    before = now;
    room.frame((hold || !draft.empty ? BUSY : 0) | (now - stirred < 1000 ? AWAKE : 0), now);
    s = room.state;
    // Just seated, the stair is not here yet, and what one had before is not to be touched any more.
    document.body.classList.toggle('joining', !s.keeper);
    if (!s.keeper) return;
    if (bring && room.seated && s.seats[me].in) bringMates();
    happens();
    sound.frame(now);
    look();
    ask();
    laid();
    talk.hold(hold && hold.moved && s.phase === 'plan' && !s.seats[me].hand.includes(hold.id) ? { id: hold.id } : null);
    // Whoever is held is under the pointer; the rest go where their set stands.
    if (hold && hold.moved) { const [x, , z] = onFloor(...hold.at, 1); at.set(hold.id, { x, y: 0.4, z, held: true }); }
    if (!$('#home').hidden) { if (isle.home) isle.home.draw(dt); return; }
    stage.draw(dt, s.us.light / s.us.full);
    for (const id of at.keys()) { const b = stage.beings[id], [x, y, k] = onScreen(b.x, b.y + 0.6, b.z); pieces[id].style.transform = `translate(${(x - box.p / 2).toFixed(1)}px, ${(y - box.p / 2).toFixed(1)}px) scale(${(k / box.scale).toFixed(3)})`; }
}
/** What somebody has begun and cannot finish, everybody at the table sees. */
function ask() {
    const begun = s.phase === 'plan' ? draft.sets.filter((o) => o.length > 1 && !kindOf(o)) : [], now = JSON.stringify(begun);
    if (now === asked) return;
    asked = now;
    room.say([SHOW, ...planToBytes(begun)]);
}
function look() {
    const mine = s.seats[me];
    sent = sent.filter((o) => s.frame < o.until && o.plan.some((p) => !s.table.some((t) => t.length === p.length && p.every((id) => t.includes(id)))));
    const look = JSON.stringify([s.phase, s.floor, s.beat, s.table, mine.hand, mine.took, s.carry, mine.swapped, s.seats.map((p) => [p.out, p.in, p.ready, p.took, p.dares, p.hand.length]), sent.length, s.charms.join(), s.us, s.keeper.life, s.seats.map((p, i) => [p.show, rests(p, i), i !== me && p.in ? talk.held(i) : null])]);
    if (look === drawn) return;
    // Nothing shifts while one is dragging: what the others did meanwhile is shown when one lets go.
    if (hold && hold.moved && s.phase === 'plan' && phase === 'plan') return;
    drawn = look;
    if (s.phase !== 'plan') hint.clear();
    if (s.phase !== 'plan') draft.clear();
    if (stepBack && (s.phase !== 'plan' || s.frame > stepBack.until)) stepBack = null;
    if (stepBack && stepBack.ids.every((id) => mine.hand.includes(id))) { if (draft.empty) Object.assign(draft, { sets: stepBack.sets, past: stepBack.past }); stepBack = null; }
    const had = draft.sets.flat();
    draft.follow(s.table, mine.hand);
    const lost = had.filter((id) => !draft.sets.some((o) => o.includes(id)) && !s.table.some((t) => t.includes(id)) && !mine.hand.includes(id));
    if (lost.length && s.phase === 'plan') note('Somebody else has moved ' + SHAPES[colourOf(lost[0])] + ' ' + numberOf(lost[0]));
    goings();
    if (draft.empty || s.phase !== 'plan') draw(); else changed();
    // At somebody else's table the stair may begin lower: what one had is kept.
    if (s.from > kept.from || (s.from === kept.from && s.tired > kept.tired)) { kept.from = s.from; kept.tired = s.tired; keep(); }
    if (room.seated !== false && (mine.bank !== kept.bank || mine.best !== kept.best)) { kept.bank = mine.bank; kept.album = [...new Set([...kept.album, ...mine.album])]; kept.best = mine.best; keep(); }
}
requestAnimationFrame(frame);
alone();
export const view = { leave, backWhat, asksBack, showed, get held() { return hold ? hold.id : -1; }, home, stage, party, kept, get room() { return room; }, get s() { return s; }, places, pieces, draft, spot, enter, alone, KINDS, BEAT };
