// rules.js — a climb: floors, hands, the common table, spoils, going home or on.
// Plain data and whole numbers, for lib/together/room.js.
import { PIECES, numberOf, colourOf, kindOf, sorted, land, find, arrange, moved } from '/lib/together/table.js';
import { planFromBytes } from '/lib/together/commands.js';
import { placeOf, glow } from './album.js';
import { CHARMS, HABITS, EMBER, STONE, REARED_MIGHT, muster, turn, value } from './beats.js';

export const SEATS = 4, LIGHT = 50, BEAT = 34, HAND_MOST = 10, CHARMS_MOST = 6, SWAPS = 2;
/** The first byte of a command. */
export const LAY = 1, READY = 2, PICK = 3, BACK = 5, SHOW = 6, MATES = 7, AGAIN = 8, POINT = 9, SEND = 10, SWAP = 11, OUT = 12, GIVE = 13, UNDO = 14, WITHOUT = 15, ASK = 16, DARE = 17;
/** Held while somebody moves a creature or has a set half made. */
export const BUSY = 1;
/** Held while somebody has just moved the mouse or pressed a key. */
export const AWAKE = 2;

export function chance(s, n) {
    s.rng = (s.rng + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s.rng ^ (s.rng >>> 15), s.rng | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) % n;
}
function shuffle(s, list) { for (let i = list.length - 1; i > 0; i--) { const j = chance(s, i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; }

/** The habits met on a floor: they come one after another, then two together, and a great keeper on every tenth. */
const FIRST = [['pound'], ['swarm'], ['crowd'], ['pound', 'learn'], ['weigh'], ['shell'], ['twin', 'gaps'], ['crowd', 'mend'], ['weigh', 'swarm']];
const GREAT = [['pound', 'learn', 'rage'], ['twin', 'learn', 'snatch'], ['shell', 'crowd', 'rage'], ['gaps', 'weigh', 'learn'], ['swarm', 'learn', 'mend'],
    ['crowd', 'twin', 'learn'], ['shell', 'gaps', 'snatch'], ['pound', 'weigh', 'learn', 'mend'], ['twin', 'crowd', 'rage', 'learn'], ['shell', 'learn', 'weigh', 'rage', 'mend']];
export function habitsOf(floor) {
    if (floor % 10 === 0) return GREAT[floor / 10 - 1];
    if (floor < 10) return FIRST[floor - 1];
    const all = Object.keys(HABITS), a = all[(floor * 7) % all.length], b = all[(floor * 5 + Math.floor(floor / 10) * 3 + 1) % all.length];
    return a === b ? [a, 'learn'] : [a, b];
}

/** Every second keeper fears another kind than embers: that kind strikes it, and embers half as hard. 0 (embers), or the kind. */
export const fearsOf = (floor) => (floor > 2 && floor % 2 === 0 && floor % 10 ? 1 + (floor / 2 + 1) % 3 : 0);

/** How many sets the stair holds: to bring more creatures, sets have to be made into others. */
export const room = (s) => 5 + Math.max(1, people(s));
const people = (s) => s.seats.filter((p) => p.in).length;
const round = Math.round;
/** What is left of a story's keepers after each fall there: a tenth less every time, down to half. */
export const strengthLeft = (s) => 1 - 0.1 * Math.min(5, s.tired);

/** One that all of them wanted woken: so much tougher, and it strikes so much harder. Beaten, it leaves two charms instead of one, and a place for one more. */
export const PLACES_MOST = 10;
export const wokenMight = (floor) => (floor > 11 ? 0.4 : 0.25);
export const wokenLife = (floor) => (floor % 10 === 0 ? 0.45 : floor > 4 && floor < 10 ? 0.8 : 0.6);
/** How many charms there is room for. */
export const placesFor = (s) => CHARMS_MOST + (s.extra || 0);
/** Whoever climbs once more finds the keepers of two neighbouring floors changed about, and whoever begins on the fourth floor meets another first than the last time: which of the ten waits on a floor. */
export const waits = (s, f) => (s.turned && f >= STRAIGHT && f < 10 ? STRAIGHT + (f - STRAIGHT + s.turned) % (10 - STRAIGHT) : f > 1 && f < 10 && (s.mixed >> (f >> 1)) & 1 ? f ^ 1 : f);
/** Where a climb may begin after a fall: at the foot, on the fourth floor, or at the last story reached: anywhere but at the foot with three charms, chosen first. */
export const STRAIGHT = 4, STRAIGHT_FROM = 5, MIXED_FROM = 4, FIRST_CHARMS = 3;
export const begins = (s) => [1, ...(s.seats.some((p) => p.in && !p.mate && p.best >= STRAIGHT_FROM) ? [STRAIGHT] : []), ...(s.from > 1 ? [s.from] : [])];

const dice = (s) => [chance(s, 99), chance(s, 99), chance(s, 99)];
function meet(s, roll = dice(s), fresh = false) {
    const f = s.floor, within = (f - 1) % 10, story = Math.floor((f - 1) / 10), n = Math.max(1, people(s)), great = f % 10 === 0;
    // Fitted to what tables of that floor do in a turn, so that a keeper lasts two or three.
    const w = waits(s, f), habits = habitsOf(w), many = [1, 1, 1.5, 2.1, 2.5][n] * (f > 11 && n > 1 ? 1.3 : 1), hard = [1, 1, 1.12, 1.35, 1.5][n] * (f > 11 && n > 1 ? 1.25 : 1);
    // Whoever comes up from the story below brings its charms along, and whoever wakes keepers has more than others: floors are fitted to that,
    // by less than a charm is worth. The first floor of a story, on a fresh stair, is gentler.
    const kit = s.charms.length, more = story ? Math.min(12, kit) * (great || !within ? 0.5 : 0.75 * (1 - within / 16)) : Math.max(0, kit - within), up = within + more;
    const full = round((f === 1 ? (n > 2 ? 30 : 18) : n > 2 ? 46 + up * 5 : 28 + up * 7) * 0.7 * many * (1 + story * 0.2) * (great ? 1.3 : 1) * (habits.includes('shell') ? 0.45 : 1) * strengthLeft(s) * (1 + ROUSED_LIFE * s.roused) * (s.dared ? 1 + wokenLife(f) : story && !within ? 1.4 : fresh ? 1.6 : 1));
    s.keeper = { floor: f, who: w, few: n === 1, roused: s.roused, woken: !!s.dared, drowsy: n > 1 && within > 0, great, habits, fears: fearsOf(w), life: full, full, might: round((f === 1 ? 5 : 10 + up * 0.9 + story * (within ? 6 : 2.5)) * hard * (great ? 1.1 : 1) * strengthLeft(s) * (1 + ROUSED_MIGHT * s.roused) * (s.dared ? 1 + wokenMight(f) : 1)), roll, then: dice(s), turn: 0, sore: 0 };
    s.phase = 'plan';
    s.started = s.table.map((t) => [...t]);
    s.past = [];
    for (const p of s.seats) { p.ready = false; p.fresh = []; p.show = []; p.swapped = 0; p.moves = 0; p.asked = null; }
    // Nothing gives way to what was carried up alone: untouched, it does two thirds at the most.
    const k = s.keeper;
    k.life = k.full = 9999;
    // (What it armours moves from turn to turn: the best of those turns counts.)
    const naps = asleep(s), dream = wakeful(s), alone = Math.max(...[0, 1, 2, 3, 4, 5, 6].map((n) => turn(s.table, { ...k, roll: [n, n, n] }, { light: 9999, full: 9999 }, s.charms, 0, [], naps, dream).dealt));
    k.life = k.full = Math.max(full, round(alone * (k.drowsy ? 3 : 1.5) * (s.dared ? 1 + wokenLife(f) : 1)));
}

/** At the foot of a story: all creatures back in the bag, new hands, a table to begin with. */
function gather(s) {
    s.bag = shuffle(s, Array.from({ length: PIECES }, (_, i) => i));
    s.table = [];
    while (s.table.length < 3) {
        const ids = [0, 1, 2].map(() => s.bag[chance(s, s.bag.length)]);
        if (new Set(ids).size === 3 && kindOf(ids) && (s.table.length || ids.some((id) => colourOf(id) === 0))) { s.table.push(sorted(ids)); s.bag = s.bag.filter((id) => !ids.includes(id)); }
    }
    for (const p of s.seats) { p.hand = []; if (p.in) deal(s, p); }
}
/** A first hand, of which something can be laid. */
function deal(s, p) {
    for (let n = 0; n < 12; n++) {
        s.bag.push(...p.hand);
        p.hand = shuffle(s, s.bag).splice(0, firstHand(s));
        if (find(s.table, p.hand, { deep: 1, tries: 200 })) return;
    }
}
const firstHand = (s) => [9, 9, 7, 6, 5][people(s)] + (s.charms.includes('pockets') ? 1 : 0);
function draw(s, p, n) { while (n-- > 0 && s.bag.length && p.hand.length < HAND_MOST) p.hand.push(s.bag.pop()); }

const seat = () => ({ in: false, name: '', mate: false, hand: [], fresh: [], ready: false, show: [], at: [0, 0], bank: 0, best: 0, album: [], news: [], took: '', swapped: 0, moves: 0, out: -1, drop: 0, late: false, laid: 0, remade: 0, finest: 0, wait: 0, tries: 0, still: 0, off: false, asked: null, dares: false, again: 0 });

/** Whether somebody the others wait for has not stirred for so long that they may go on without them. It is only offered, and no clock is shown. */
export const STILL = 75 * 60;
export const isStill = (s, p) => p.in && !p.mate && !p.off && p.still >= STILL && (s.phase === 'plan' ? !p.ready : s.phase === 'spoils' ? awaited(s, p) : s.phase === 'fallen' && !p.again);
/** Gone on without, until they stir. When nobody else is left, they are waited for again. */
export const away = (s, p) => p.in && p.off && s.seats.some((o) => o.in && !o.mate && !o.off);

/** All that is somebody's own, with the one they sent out. */
const handOf = (p) => (p.out < 0 ? p.hand : [...p.hand, p.out]);
/** Who stands alone on the stair this turn. */
export const lone = (s) => s.seats.flatMap((p) => (p.in && p.out >= 0 ? [p.out] : []));

export const game = {
    id: 'hollowstair', version: 33, seats: SEATS, fps: 60,

    begin(seed) {
        return { rng: seed >>> 0, frame: 0, phase: 'rest', floor: 1, from: 1, runs: 0, tired: 0, table: [], bag: [], started: [], home: [], carry: [], whose: [], extra: 0, skip: 0, twice: 0, mixed: 0, dared: false, past: [], roused: 0, charms: [], offer: [], us: { light: LIGHT, full: LIGHT }, mates: 0,
            keeper: null, turn: null, beat: 0, at: 0, seats: Array.from({ length: SEATS }, seat), log: [], ended: null, says: 0, quiet: 0 };
    },

    sit(s, i, name, kept) {
        const p = s.seats[i], was = p.in;
        const hand = was ? handOf(p) : [];
        Object.assign(p, seat(), { in: true, name, hand, bank: kept ? kept.bank : 0, best: kept ? kept.best : 0, album: (kept && kept.album || []).slice() });
        const opens = s.phase === 'rest';
        if (opens) {
            // Whoever comes first opens the stair as far as they have been.
            if (kept && kept.from > 1) s.from = Math.min(91, Math.floor((kept.from - 1) / 10) * 10 + 1);
            if (kept) s.tired = Math.min(5, kept.tired || 0);
            climb(s, s.from);
        }
        else if (!was) deal(s, p);
        // Who sits down between two floors may choose a charm too, but nobody waits for them.
        p.late = !opens && s.phase === 'spoils';
    },

    leave(s, i) {
        const p = s.seats[i];
        if (s.seats.some((o) => o.in && !o.mate && o !== p)) seatMate(s, i);
        else { for (const o of s.seats) if (o.mate) Object.assign(o, seat()); Object.assign(p, { in: false, hand: [] }); s.phase = 'rest'; s.from = 1; s.tired = 0; s.charms = []; }
    },

    keep: (s, i) => ({ bank: s.seats[i].bank, best: s.seats[i].best, album: s.seats[i].album, from: s.from, tired: s.tired }),
    result: (s) => s.ended,

    step(s, held, commands) {
        s.frame++;
        if (s.log.length > 40) s.log.splice(0, 20);
        if (s.phase === 'rest') return;
        commands.forEach((c, i) => { if (c && s.seats[i].in && !s.seats[i].mate) obey(s, i, c); });
        const person = (i) => s.seats[i].in && !s.seats[i].mate;
        s.seats.forEach((p, i) => { if (!person(i)) return; if (held[i] || commands[i]) { p.still = 0; p.off = false; } else p.still++; });
        s.quiet = commands.some((c, i) => c && c[0] !== SHOW && person(i)) || held.some((h, i) => h & BUSY && person(i)) ? 0 : s.quiet + 1;
        for (let i = 0; i < SEATS; i++) if (s.seats[i].in && s.seats[i].mate) mate(s, i);
        if (s.phase === 'plan') { if (s.seats.every((p) => !p.in || p.ready || away(s, p))) act(s); }
        else if (s.phase === 'act') { if (--s.at <= 0) { s.beat++; s.at = BEAT; if (s.beat > s.turn.beats.length + 1) after(s); } }
        else if (s.phase === 'spoils') { if (!s.seats.some((p) => awaited(s, p))) onward(s); }
        // Everybody sees how it ended, for as long as they like; then most say where the next climb begins.
        else if (s.phase === 'fallen') {
            const all = s.seats.filter((p) => p.in && !p.mate), said = all.filter((p) => p.again);
            if (said.length && all.every((p) => p.again || away(s, p))) { const votes = (f) => said.filter((p) => p.again === f).length; climb(s, begins(s).sort((a, b) => votes(b) - votes(a) || a - b)[0]); }
        }
    },
};

function seatMate(s, i) {
    const p = s.seats[i], hand = p.in ? handOf(p) : [], names = ['Moth', 'Bracken', 'Pip', 'Sorrel'];
    Object.assign(p, seat(), { in: true, mate: true, name: names[i], hand });
    if (!hand.length && s.phase !== 'rest') deal(s, p);
}

function climb(s, floor) {
    const straight = floor > 1;
    s.floor = floor;
    s.twice = 0;
    s.skip = straight ? FIRST_CHARMS : 0;
    // The first climbs meet the keepers one after another, as they are learnt.
    s.mixed = s.seats.some((p) => p.in && p.best >= MIXED_FROM) ? chance(s, 16) * 2 : 0;
    s.turned = floor === STRAIGHT ? ((s.last || 0) + 1 + chance(s, 9 - STRAIGHT)) % (10 - STRAIGHT) : 0;
    if (floor === STRAIGHT) s.last = s.turned;
    s.charms = [];
    s.extra = 0;
    s.dared = false;
    s.roused = 0;
    // A home with much in it sends more light along, and one is enough for all.
    const full = LIGHT + Math.max(0, ...s.seats.map((p) => (p.in ? glow(p.album) : 0)));
    s.us = { light: full, full };
    for (const p of s.seats) { p.news = []; p.again = 0; p.took = ''; p.dares = false; p.late = false; p.drop = 0; }
    s.ended = null;
    s.home = [];
    gather(s);
    meet(s);
    // (Until the charms are chosen nobody stands on the stair yet.)
    if (straight) { offer(s); s.table = []; for (const p of s.seats) p.hand = []; s.carry = []; s.whose = []; s.phase = 'spoils'; }
}

function obey(s, i, c) {
    const p = s.seats[i];
    if (c[0] === SHOW) p.show = planFromBytes(c.slice(1)) || [];
    if (c[0] === POINT) p.at = [c[1], c[2]];
    if (c[0] === MATES) {
        const want = Math.min(3, c[1]);
        while (s.seats.filter((o) => o.mate).length > want) { const j = s.seats.findLastIndex((o) => o.mate); s.bag.push(...handOf(s.seats[j])); Object.assign(s.seats[j], seat()); }
        while (s.seats.filter((o) => o.mate).length < want && s.seats.some((o) => !o.in)) seatMate(s, s.seats.findIndex((o) => !o.in));
        if (s.phase === 'plan' && s.keeper.turn === 0) meet(s, s.keeper.roll);
    }
    if (s.phase === 'plan') {
        if (c[0] === LAY) { const plan = planFromBytes(c.slice(1)); if (plan) lay(s, i, plan); }
        if (c[0] === BACK) takeBack(s, i, c[1]);
        if (c[0] === OUT) sendOut(s, i, c[1]);
        if (c[0] === SWAP) swap(s, i, c[1]);
        if (c[0] === UNDO) undo(s, i);
        if (c[0] === GIVE) give(s, i, c[1], c[2]);
        if (c[0] === READY) p.ready = !!c[1];
        // Asked for a beat, or (beat 0) to add to the set that a creature stands in.
        if (c[0] === ASK && !c[1]) for (const o of s.seats) if (o.in && o.mate) o.asked = { beat: 0, id: c[2] };
        if (c[0] === ASK && c[1] >= 1 && c[1] <= 9) for (const o of s.seats) if (o.in && o.mate) o.asked = { beat: c[1], guard: !!c[2] };
    }
    if (c[0] === WITHOUT && (p.ready || p.took || p.again) && c[1] !== i && s.seats[c[1]] && isStill(s, s.seats[c[1]])) { s.seats[c[1]].off = true; s.log.push({ t: 'without', who: i, whom: c[1], f: s.frame }); }
    if (s.phase === 'spoils' && c[0] === DARE && !p.late) p.dares = !!c[1];
    if (s.phase === 'spoils' && c[0] === SEND) send(s, i, c[1], c[2]);
    if (s.phase === 'spoils' && c[0] === PICK && s.offer[c[1]]) { p.took = s.offer[c[1]]; p.drop = c[2] || 0; }
    if (c[0] === AGAIN && begins(s).includes(c[1])) {
        if (s.phase === 'fallen') p.again = c[1];
        // Whoever sits alone and has not won a floor yet may begin elsewhere.
        else if (s.keeper && !s.keeper.turn && !s.home.length && (s.skip || !s.charms.length) && s.seats.filter((o) => o.in && !o.mate).length === 1) climb(s, c[1]);
    }
}

/** How a turn would end: 2 the keeper falls, 1 it goes on, 0 the light goes out. */
const ending = (t) => (t.won ? 2 : t.light > 0 ? 1 : 0);
/** Whoever changed something is not ready. The others stay so, unless the turn would now end worse, or with a tenth of the light less: then they are asked again, and told by whom. */
export function changedBy(s, i, was) {
    s.seats[i].ready = false;
    const now = forecast(s);
    const worse = ending(now) < ending(was), dimmer = ending(now) === ending(was) && (was.light - now.light) * 10 >= s.us.full && s.seats.some((o) => o.in && !o.mate && o.ready);
    if (!worse && !dimmer) return;
    for (const o of s.seats) if (!o.mate) o.ready = false;
    s.log.push({ t: 'worse', who: i, won: was.won, life: now.life, light: dimmer ? [Math.round(was.light), Math.round(now.light)] : null, f: s.frame });
}

export function lay(s, i, plan) {
    const p = s.seats[i], r = land(s.table, p.hand, plan), was = forecast(s);
    // A set made of the table's creatures alone is a remake too: nothing of the hand is needed.
    const got = r.ok ? r : r.why === 'nothing' ? remake(s.table, plan) : null;
    if (!got) return r;
    if (got.table.length > room(s) && got.table.length > s.table.length) return { ok: false, why: 'room' };
    p.fresh.push(...got.laid);
    p.moves++;
    remember(s, i, got.table, got.laid, []);
    s.table = got.table;
    if (r.ok) p.hand = r.hand;
    p.laid += got.laid.length;
    p.remade += got.moved;
    p.finest = Math.max(p.finest, got.moved);
    p.show = [];
    s.log.push({ t: 'lay', who: i, laid: got.laid.length ? got.laid : plan[0], moved: got.moved, f: s.frame });
    changedBy(s, i, was);
    return got;
}
function remake(table, plan) {
    const used = plan.flat(), there = new Set(table.flat());
    if (!used.length || new Set(used).size !== used.length || used.some((id) => !there.has(id))) return null;
    // land() asks for a creature of the hand; one is lent, and is not among what it gives back.
    const claimed = new Set(used), after = plan.map(sorted);
    for (const t of table) {
        const left = t.filter((id) => !claimed.has(id));
        if (!left.length) continue;
        if (left.length === t.length) { after.push(t); continue; }
        let part = [];
        const parts = [];
        for (const id of left) { if (part.length && kindOf(t) === 'run' && numberOf(part.at(-1)) + 1 !== numberOf(id)) { parts.push(part); part = []; } part.push(id); }
        parts.push(part);
        after.push(...parts);
    }
    if (!after.every((t) => kindOf(t))) return null;
    const n = moved(table, after);
    return n ? { ok: true, table: after, laid: [], moved: n } : null;
}

/** A creature laid this turn goes back to its hand, with the others laid with it when the set does not hold without. */
export function takeBack(s, i, id) {
    const p = s.seats[i], k = s.table.findIndex((t) => t.includes(id));
    const was = forecast(s);
    if (id === p.out) { p.hand.push(id); p.out = -1; s.past = s.past.filter((e) => !(e.out && e.who === i)); changedBy(s, i, was); return true; }
    if (k < 0 || !p.fresh.includes(id)) return false;
    const t = s.table[k];
    for (const gone of [[id], t.filter((x) => p.fresh.includes(x))]) {
        const left = t.filter((x) => !gone.includes(x));
        if (left.length && !kindOf(left)) continue;
        const after = s.table.flatMap((o, j) => (j !== k ? [o] : left.length ? [left] : []));
        remember(s, i, after, [], gone);
        s.table = after;
        p.hand.push(...gone);
        p.fresh = p.fresh.filter((x) => !gone.includes(x));
        p.laid -= gone.length;
        changedBy(s, i, was);
        return true;
    }
    return false;
}

/** What somebody did to the stair this turn, so that it can be undone: the sets it took and those it made. */
function remember(s, i, after, laid, took) {
    if (s.seats[i].mate) return;
    const key = (t) => t.join(), before = new Set(s.table.map(key)), now = new Set(after.map(key));
    s.past.push({ who: i, gone: s.table.filter((t) => !now.has(key(t))), made: after.filter((t) => !before.has(key(t))), laid, took });
}
/** The last thing one did oneself that can still be undone: what it made has to stand as it was left. */
export function undoable(s, i) {
    const o = s.past.findLast((e) => e.who === i), there = new Set(s.table.map((t) => t.join()));
    return o && o.made.every((t) => there.has(t.join())) && o.took.every((id) => s.seats[i].hand.includes(id)) ? o : null;
}
export function undo(s, i) {
    const o = undoable(s, i), p = s.seats[i];
    if (!o) return false;
    const was = forecast(s), made = new Set(o.made.map((t) => t.join()));
    s.table = [...s.table.filter((t) => !made.has(t.join())), ...o.gone];
    p.hand = [...p.hand.filter((id) => !o.took.includes(id)), ...o.laid];
    p.fresh = [...p.fresh.filter((id) => !o.laid.includes(id)), ...o.took];
    if (o.out) p.out = -1; else p.laid += o.took.length - o.laid.length;
    s.past.splice(s.past.lastIndexOf(o), 1);
    changedBy(s, i, was);
    return true;
}

/** How many sets climb on to the next floor; the others go home. */
export const carries = (s) => (people(s) > 2 ? 3 : 2);
/** After a floor: a set is to climb on, or not after all. A full party leaves its first behind. */
export function send(s, i, id, want = 0) {
    const k = s.table.findIndex((t) => t.includes(id));
    if (k < 0 || s.keeper.great) return false;
    // `want` 1: it climbs, 2: it goes home. Two who click the same one mean the same.
    if (want && s.carry.includes(k) === (want === 1)) return false;
    // What somebody else has chosen stays; what nobody chose, or who has gone, gives way.
    const owner = (n) => { const o = s.whose[n] ?? -1; return o >= 0 && s.seats[o].in && !s.seats[o].mate ? o : -1; }, own = s.carry.filter((_, n) => owner(n) === i).length;
    let out = s.carry.indexOf(k);
    const on = out < 0;
    if (!on && owner(out) >= 0 && owner(out) !== i) { s.log.push({ t: 'theirs', who: i, whom: owner(out), f: s.frame }); return false; }
    if (on && s.carry.length >= carries(s)) {
        out = s.carry.findIndex((_, n) => owner(n) < 0);
        if (out < 0 && own) out = s.carry.findIndex((_, n) => owner(n) === i);
        // Whoever has two places leaves one to whoever has none.
        if (out < 0) out = s.carry.findLastIndex((_, n) => s.carry.filter((_, m) => owner(m) === owner(n)).length > 1);
        if (out < 0) { s.log.push({ t: 'theirs', who: i, whom: owner(0), f: s.frame }); return false; }
    }
    s.log.push({ t: 'carry', who: i, id, on, f: s.frame });
    if (out >= 0) { s.carry = s.carry.filter((_, n) => n !== out); s.whose = s.whose.filter((_, n) => n !== out); }
    if (on) { s.carry = [...s.carry, k]; s.whose = [...s.whose, i]; }
    return true;
}
/** Those with most Embers in the longest sets, unless somebody says otherwise. */
const likely = (s) => s.table.map((t, k) => [muster([t], s.charms).flat().reduce((n, c) => n + c.q * (c.colour === 0 ? 1.5 : 1), 0), k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, carries(s)).map((o) => o[1]);
function home(s, sets) {
    s.home.push(...sets);
    const worth = sets.reduce((n, t) => n + value(t), 0);
    for (const p of s.seats) if (p.in) {
        p.bank += worth;
        for (const t of sets) { const at = placeOf(t); if (!p.album.includes(at)) { p.album.push(at); p.news.push(at); } }
    }
}

/** Whether `id` makes a set of what somebody has begun. */
export const completes = (begun, id) => !begun.includes(id) && !!kindOf([...begun, id]);
/** For whom of the others a creature is just what they need: a seat, or -1. */
export const neededBy = (s, i, id) => s.seats.findIndex((o, j) => j !== i && o.in && !o.ready && o.show.some((begun) => completes(begun, id)));
/** A creature goes from one hand into another's. */
export function give(s, i, id, to) {
    const p = s.seats[i], o = s.seats[to];
    if (!o || !o.in || to === i || !p.hand.includes(id)) return false;
    p.hand = p.hand.filter((x) => x !== id);
    o.hand.push(id);
    s.log.push({ t: 'give', who: i, to, id, f: s.frame });
    return true;
}

/** Twice a turn a creature of the hand goes into the bag, and another comes. */
export function swap(s, i, id) {
    const p = s.seats[i];
    if (p.swapped >= SWAPS || !s.bag.length || !p.hand.includes(id)) return false;
    p.hand = p.hand.filter((x) => x !== id);
    // Never one just like it.
    const other = s.bag.findLastIndex((x) => x % 36 !== id % 36);
    p.hand.push(...s.bag.splice(other < 0 ? s.bag.length - 1 : other, 1));
    s.bag.unshift(id);
    p.swapped++;
    return true;
}

/** Once a turn a creature of the hand stands alone: it acts like one of a set of three, and is in the bag after. */
export function sendOut(s, i, id) {
    const p = s.seats[i];
    if (p.out >= 0 || !p.hand.includes(id)) return false;
    const was = forecast(s);
    p.hand = p.hand.filter((x) => x !== id);
    p.out = id;
    if (!p.mate) s.past.push({ who: i, gone: [], made: [], laid: [id], took: [], out: true });
    changedBy(s, i, was);
    return true;
}

export const changedNow = (s) => (s.table.length ? changed(s.started, s.table) : 0);
// Two of one kind and number are the same creature here: trading them for each other changes nothing.
const FACES = 36, same = (ids) => ids.map((id) => id % FACES).sort((a, b) => a - b).join();
/** How many changed their set, with twins that only traded places put back. */
function changed(before, after) {
    let best = moved(before, after), now = after;
    const all = new Set(after.flat());
    for (const id of all) if (best && id < FACES && all.has(id + FACES)) {
        const traded = now.map((o) => o.map((c) => (c === id ? id + FACES : c === id + FACES ? id : c))), n = moved(before, traded);
        if (n < best) { best = n; now = traded; }
    }
    return best;
}
/** Who sleeps: a set strikes once, and again, on this floor or the next, only when somebody has added to it or made it into another. */
export function asleep(s, table = s.table) {
    // (What climbs on with two or more arrives asleep; with somebody alone it is awake.)
    if (!s.keeper.turn && !s.keeper.drowsy) return [];
    if (s.keeper.reared && s.keeper.reared === s.keeper.turn) return [];
    const struck = s.started.map(same), whole = new Set(s.started.map((t) => [...t].sort().join()));
    // (One of twin sets that struck, one that is new: the one that stood there sleeps.)
    const naps = [...table].sort((a, b) => whole.has([...b].sort().join()) - whole.has([...a].sort().join())).filter((t) => { const i = struck.indexOf(same(t)); if (i >= 0) struck.splice(i, 1); return i >= 0; });
    const up = s.charms.includes('wakeful') ? longest(s, table, naps) : null;
    return naps.filter((t) => t !== up).flat();
}
/** The longest; of several as long, the one with most of those that strike. Null where the longest of all is awake anyway. */
function longest(s, table, naps) {
    const most = Math.max(0, ...table.map((t) => t.length)), bites = (t) => t.filter((id) => colourOf(id) === (s.keeper.fears || EMBER)).length;
    return naps.filter((t) => t.length === most).sort((a, b) => bites(b) - bites(a))[0] || null;
}
/** Who would sleep, but strikes on half as hard: the set that Wakeful keeps. */
export function wakeful(s, table = s.table) {
    if (!s.charms.includes('wakeful')) return [];
    const still = new Set(asleep(s, table));
    return asleep({ ...s, charms: [] }, table).filter((id) => !still.has(id));
}
/** What each at the table has laid this turn. */
export const handsOf = (s) => s.seats.filter((p) => p.in).map((p) => p.fresh);
export const forecast = (s, table = s.table) => turn(table, s.keeper, s.us, s.charms, table.length && s.charms.includes('restless') ? changed(s.started, table) : 0, lone(s), asleep(s, table), wakeful(s, table), handsOf(s));

function act(s) {
    s.turn = forecast(s);
    s.phase = 'act';
    s.beat = 0;
    s.at = BEAT;
}

function after(s) {
    const t = s.turn, k = s.keeper;
    k.life = t.life;
    for (const p of s.seats) if (p.out >= 0) { s.bag.unshift(p.out); p.out = -1; }
    s.us.light = t.light;
    k.sore = t.sore;
    if (t.reared) { k.reared = k.turn + 1; k.might = round(k.might * REARED_MIGHT); }
    if (t.snatched) snatch(s);
    if (t.won) {
        for (const p of s.seats) if (p.in) { p.best = Math.max(p.best, s.floor); p.took = ''; p.dares = false; p.late = false; p.drop = 0; p.wait = 40 + chance(s, 40); }
        offer(s);
        s.twice = k.woken ? 1 : 0;
        if (k.woken) { s.extra = Math.min(PLACES_MOST - CHARMS_MOST, (s.extra || 0) + 1); }
        s.roused = rouses(s) ? Math.min(ROUSED_MOST, s.roused + 1) : Math.max(0, s.roused - 1);
        s.carry = k.great ? [] : likely(s);
        s.whose = s.carry.map(() => -1);
        // A great keeper's story is done: everything that stands comes home.
        if (k.great) { s.log.push({ t: 'all', sets: s.table.length }); home(s, s.table); s.table = []; }
        s.phase = 'spoils';
        s.log.push({ t: 'won', floor: s.floor, turns: k.turn + 1 });
    } else if (t.light <= 0) {
        s.runs++;
        s.tired++;
        const b = t.beats.at(-1);
        s.ended = { at: s.runs + ':' + s.frame, who: k.who, left: Math.max(0, k.life), beat: b.beat, came: b.does.strike, held: Math.min(b.guard, b.does.strike), floor: s.floor, from: s.from, home: s.home.length, lost: s.table.reduce((n, t) => n + t.length, 0), charms: s.charms, seats: s.seats.map((p) => p.in && { name: p.name, mate: p.mate, laid: p.laid, remade: p.remade, finest: p.finest }) };
        s.phase = 'fallen';
    } else {
        k.turn++;
        k.roll = k.then; k.then = dice(s);
        s.phase = 'plan';
        s.started = s.table.map((o) => [...o]);
        s.past = [];
        if (k.reared === k.turn) k.hides = hides(s);
        for (const p of s.seats) if (p.in) { p.ready = false; p.fresh = []; p.swapped = 0; p.moves = 0; p.show = []; draw(s, p, p.hand.length && s.seats.filter((o) => o.in).length > 1 ? 2 : 3); }
        // (One more goes round the table, so that few have as much to do as many.)
        const in_ = s.seats.filter((p) => p.in);
        draw(s, in_[k.turn % in_.length], 1);
        // Nothing is left to decide where it falls as things stand and no light is lost: then it falls. (The last blow at a great one is theirs.)
        const f = forecast(s);
        if (!k.great && f.won && f.light >= s.us.light) { s.log.push({ t: 'ends', f: s.frame }); act(s); }
    }
}

/** The beats a keeper that has reared up armours: the one that hurt it most, and more of them until what stands there would not do for the rest of its life. */
const HIDES_MOST = 5;
function hides(s) {
    const k = { ...s.keeper, life: 9999, full: 9999, hides: [s.keeper.sore] };
    for (;;) {
        const t = turn(s.table, k, { light: 9999, full: 9999 }, s.charms), worst = t.beats.reduce((a, b) => (b.hit > a.hit ? b : a));
        if (t.dealt < s.keeper.life * 0.8 || k.hides.length >= HIDES_MOST || !worst.hit) return k.hides.filter(Boolean).sort((a, b) => a - b);
        k.hides.push(worst.beat);
    }
}

/** Whoever brings a keeper down in its first turn, with half of the light left, rouses the next: it is stronger, and leaves one charm more to choose from. */
export const ROUSED_MOST = 5, ROUSED_LIFE = 0.35, ROUSED_MIGHT = 0.15;
const rouses = (s) => !s.keeper.turn && s.us.light * 2 >= s.us.full && s.floor % 10 !== 1;

function snatch(s) {
    let best = -1;
    s.table.forEach((t, i) => { if (t.length > 3 && (best < 0 || t.length > s.table[best].length)) best = i; });
    if (best < 0) return;
    const id = s.table[best].at(-1);
    s.table[best] = s.table[best].slice(0, -1);
    s.bag.unshift(id);
    s.log.push({ t: 'snatched', id });
}

/** So much light comes back to those who take none of the charms. */
export const REST = 10;
/** What stands on the shelf; one that is there twice takes one place. */
export const shelf = (s) => [...new Set(s.charms)];
const had = (s, c) => s.charms.filter((o) => o === c).length;
/** Three charms to choose from, new ones or a second of what is there; after a great keeper, or one that was woken, rare ones first. With a full shelf one may keep what is there. */
function offer(s) {
    const several = s.seats.filter((p) => p.in).length > 1, all = Object.keys(CHARMS).filter((c) => several || !CHARMS[c].two), rare = (s.skip ? s.floor > 10 : s.keeper.great || s.keeper.woken) ? shuffle(s, all.filter((c) => CHARMS[c].rare && !had(s, c))) : [];
    const more = shuffle(s, all.filter((c) => !CHARMS[c].rare && !had(s, c))), twice = shuffle(s, all.filter((c) => CHARMS[c].at && had(s, c) === 1));
    const full = shelf(s).length >= placesFor(s);
    // What only works together is there to be found early by those who play together.
    const pair = !s.skip && s.floor > 1 && s.floor < 4 && !had(s, 'hands') && s.seats.filter((p) => p.in && !p.mate).length > 1 ? ['hands'] : [];
    s.offer = [...pair, ...rare, ...twice.slice(0, full ? 2 : s.charms.length > 2 ? 1 : 0), ...more, ...twice].filter((c, i, l) => l.indexOf(c) === i).slice(0, s.keeper.roused || s.keeper.woken ? 4 : 3);
    if (full) s.offer.push('keep');
}
/** What most wanted comes; between equals, whoever's floor it is. A full shelf gives up what one of those said. */
function choose(s) {
    const in_ = s.seats.filter((p) => p.in), chose = in_.filter((p) => p.took), first = chose.length ? chose[(s.floor + s.skip) % chose.length].took : '', votes = (c) => in_.filter((p) => p.took === c).length + (c === first ? 0.5 : 0), turn_ = chose.length ? s.seats.indexOf(chose[(s.floor + s.skip) % chose.length]) : -1;
    const c = [...s.offer].sort((a, b) => votes(b) - votes(a))[0];
    s.offer = [];
    if (c === 'keep') s.rests = (s.rests || 0) + 1;
    if (!c || c === 'keep') return;
    const says = in_.find((p) => p.took === c && !p.mate) || in_.find((p) => p.took === c);
    const there = shelf(s);
    if (there.length >= placesFor(s) && !there.includes(c)) { const gone = there[Math.min(says.drop, there.length - 1)]; s.charms = s.charms.filter((o) => o !== gone); if (gone === 'lantern') { s.us.full -= 12; s.us.light = Math.min(s.us.light, s.us.full); } }
    s.charms.push(c);
    s.log.push({ t: 'charm', c, floor: s.floor + 1, by: s.seats.flatMap((p, i) => (p.in && !p.mate && p.took === c ? [i] : [])), turn: chose.some((p) => !p.mate && p.took !== c && Math.floor(votes(p.took)) === Math.floor(votes(c))) ? turn_ : -1, f: s.frame });
    if (c === 'lantern') { s.us.full += 12; s.us.light += 12; }
}

/** Whether the others wait for somebody's choice of a charm. */
export const awaited = (s, p) => p.in && !p.took && !away(s, p) && !(p.late && s.seats.some((o) => o.in && !o.mate && !o.late && !away(s, o)));
/** Whether all who climb want the next one woken. */
export const daring = (s) => { const who = s.seats.filter((p) => p.in && !p.mate && !p.late && !away(s, p)); return who.length > 0 && who.every((p) => p.dares); };
/** The life and the strikes of whoever waits above, woken or not, if one climbs on with charm `c`: reckoned on a copy, just as it will be. */
export function above(s, dared, c = '') {
    const t = structuredClone(s), straight = s.skip > 0;
    t.dared = dared; t.skip = 0;
    if (c && c !== 'keep') t.charms.push(c);
    if (!straight) t.floor = Math.min(100, t.floor + 1);
    t.table = straight || t.floor % 10 === 1 ? [] : t.table.filter((_, k) => t.carry.includes(k));
    if (s.floor % 10 === 0) t.tired = 0;
    meet(t, [0, 0, 0], straight);
    // (What lies on a new stair is drawn only up there, and a keeper is never too weak for it.)
    const plain = structuredClone(t); plain.table = []; meet(plain, [0, 0, 0], straight);
    return { life: t.keeper.life, might: t.keeper.might, sets: Math.max(0, t.keeper.life - plain.keeper.life), least: straight || t.floor % 10 === 1 };
}
function onward(s) {
    s.dared = daring(s);
    // Who wanted the next one woken and who did not: said above, when it stands there asleep all the same.
    const asked = s.seats.map((p, i) => (p.in && !p.mate && !p.late && !away(s, p) ? i : -1)).filter((i) => i >= 0);
    s.spared = !s.dared && asked.some((i) => s.seats[i].dares) ? asked.filter((i) => !s.seats[i].dares).map((i) => s.seats[i].name) : [];
    choose(s);
    if (s.twice) { s.twice = 0; for (const p of s.seats) { p.took = ''; p.drop = 0; p.wait = 40; } offer(s); return; }
    if (s.skip > 0) {
        if (--s.skip) { for (const p of s.seats) { p.took = ''; p.drop = 0; p.late = false; p.wait = 40; } offer(s); }
        else { gather(s); meet(s, dice(s), true); }
        return;
    }
    s.us.light = Math.min(s.us.full, s.us.light + round((s.us.full - s.us.light) * 0.5) + REST * (s.rests || 0));
    s.rests = 0;
    if (s.floor % 10 === 0) { s.from = Math.max(s.from, s.floor + 1); s.tired = 0; s.us.light = s.us.full; }
    s.floor++;
    if (s.floor > 100) { s.floor = 100; s.from = 91; }
    if (s.floor % 10 === 1) gather(s);
    else {
        const go = s.table.filter((_, k) => !s.carry.includes(k));
        s.table = s.table.filter((_, k) => s.carry.includes(k));
        // Whoever goes home is counted there and rests; they come out of the bag again later.
        home(s, go);
        s.bag.push(...go.flat());
        // Every floor deals new hands, so that nobody is left holding what fits nowhere.
        for (const p of s.seats) { s.bag.push(...p.hand); p.hand = []; }
        for (const p of s.seats) if (p.in) deal(s, p);
    }
    meet(s);
}

// --- computer partners ---------------------------------------------------------------------
const worth = (t) => (t.won ? 4000 - t.beats.length * 5 : t.light <= 0 ? -4000 : 0) + t.dealt * 2 - t.taken * 3 + t.light;

/** One thought, every so many frames: lay what goes down, then try to make the turn better. */
function mate(s, i) {
    const p = s.seats[i];
    if (p.wait-- > 0) return;
    if (s.phase === 'spoils') { const who = s.seats.filter((o) => o.in && !o.mate && (o.took || awaited(s, o))); if (!p.took && who.every((o) => o.took)) p.took = who.length ? who[0].took : s.offer[chance(s, 3)]; return; }
    if (s.phase !== 'plan') return;
    const who = s.seats.filter((o) => o.in && !o.mate);
    if (who.length) { along(s, i, who); return; }
    if (p.ready) return;
    p.wait = 30 + chance(s, 25);
    const got = find(s.table, p.hand, { deep: 2, tries: 160 });
    if (got && lay(s, i, got.plan).ok) { p.tries = 0; return; }
    if (improve(s, i)) { p.tries = 0; return; }
    if (p.hand.length > 5 && swap(s, i, p.hand[chance(s, p.hand.length)])) return;
    if (p.tries === 2 && !p.fresh.length && p.out < 0 && p.hand.length) {
        let best = -1, most = -Infinity;
        for (const id of p.hand) { p.out = id; const v = worth(forecast(s)); if (v > most) { most = v; best = id; } }
        p.out = -1;
        sendOut(s, i, best);
    }
    if (++p.tries >= 4) { p.ready = true; p.tries = 0; }
}
/** So long nobody touches anything before a partner goes on by itself. */
const QUIET = 25 * 60;
/**
 * A partner beside people. The turn is theirs: it gives what somebody's begun set needs, does
 * what it is asked to or says that it cannot, adds to the stair out of its own hand as often as
 * they do, when they rest or while the light would go out, and leaves every set as it was made.
 * After the strike is called it changes nothing, but to save the light, and that only where somebody
 * has done something this turn: it helps those who play, it does not play for them.
 */
function along(s, i, who) {
    const p = s.seats[i];
    p.wait = 24 + chance(s, 16);
    for (const id of p.hand) { const to = neededBy(s, i, id); if (to >= 0 && !s.seats[to].mate && !again(s, to, id)) { give(s, i, id, to); return; } }
    if (p.asked && s.quiet >= 30) {
        const { beat, guard, id: by } = p.asked, kind = guard ? STONE : s.keeper.fears || EMBER, set = beat ? null : s.table.find((t) => t.includes(by));
        p.asked = null;
        if (!beat && !set) return;
        // (Pointing at a set may be meant for the people there: then it does not say that it cannot.)
        if (!oblige(s, i, set ? p.hand : p.hand.filter((id) => numberOf(id) === beat && colourOf(id) === kind), set) && (beat || who.length === 1)) s.log.push({ t: 'cannot', who: i, f: s.frame });
        return;
    }
    if (p.ready) return;
    const dark = ending(forecast(s)) === 0, did = who.reduce((n, o) => n + o.moves + (o.out >= 0) + o.swapped, 0), most = did ? 6 : 0;
    if (who.every((o) => o.ready || away(s, o))) {
        if (dark && p.tries++ < most) { rescue(s, i); return; }
        if (!dark || p.tries >= most) { if (dark) s.log.push({ t: 'cannot', who: i, f: s.frame }); p.ready = true; p.tries = 0; }
        return;
    }
    if (s.quiet < 30 || p.moves >= did + (s.quiet >= QUIET || dark && did > 0)) return;
    if (!add(s, i) && p.hand.length > 5) swap(s, i, p.hand[chance(s, p.hand.length)]);
}
/** Whether that one would only make a set of somebody's whole again as it was, and so asleep: they took one out to wake it. */
const again = (s, to, id) => (s.keeper.turn > 0 || s.keeper.drowsy) && s.seats[to].show.some((begun) => completes(begun, id) && s.started.some((t) => same(t) === same([...begun, id])));
/** Tries on a copy what would keep the light: a sum that goes out all the same leaves everybody's sets as they were. */
function rescue(s, i) {
    const then = structuredClone(s);
    for (let n = 0; n < 3 && ending(forecast(then)) === 0; n++) if (!add(then, i) && !improve(then, i, 8) && !oblige(then, i, then.seats[i].hand)) break;
    if (ending(forecast(then)) > 0) Object.assign(s, then); else s.rng = then.rng;
}
/** Brings one of these from its hand, to a set (to that one `only`) or alone, if the turn is no worse for it. */
function oblige(s, i, ids, only = null) {
    const p = s.seats[i], now = worth(forecast(s));
    let best = null, most = now - 1;
    for (const id of ids) {
        for (const t of only ? [only] : s.table) if (kindOf([...t, id])) { const v = worth(forecast(s, s.table.map((o) => (o === t ? [...t, id] : o)))) + 1; if (v > most) { most = v; best = { id, t }; } }
        if (!only && p.out < 0) { p.out = id; const v = worth(forecast(s)); p.out = -1; if (v > most) { most = v; best = { id }; } }
    }
    return !!best && (best.t ? lay(s, i, [[...best.t, best.id]]).ok : sendOut(s, i, best.id));
}
/** Lays a set out of its own hand or adds to one that stands, whichever helps most. */
function add(s, i) {
    const p = s.seats[i], own = s.table.length < room(s) ? find([], p.hand, { deep: 0 }) : null, plans = own ? [own.plan] : [];
    for (const id of p.hand) for (const t of s.table) if (kindOf([...t, id])) plans.push([[...t, id]]);
    let best = null, most = worth(forecast(s));
    for (const plan of plans) {
        const used = new Set(plan.flat()), v = worth(forecast(s, [...s.table.filter((t) => !t.some((id) => used.has(id))), ...plan]));
        if (v > most) { most = v; best = plan; }
    }
    return !!best && lay(s, i, best).ok;
}
export function improve(s, i, looks = 4) {
    const now = worth(forecast(s));
    for (let n = 0; n < looks; n++) {
        const pickN = Math.min(s.table.length, 2 + chance(s, 2)), some = new Set();
        while (some.size < pickN) some.add(chance(s, s.table.length));
        const rest = s.table.filter((_, j) => !some.has(j)), ids = s.table.filter((_, j) => some.has(j)).flat(), hand = s.seats[i].hand;
        const more = hand.length ? 1 + chance(s, 2) : 0, own = shuffle(s, [...hand]).slice(0, more);
        ids.push(...own);
        if (ids.length > 15) continue;
        const made = arrange(ids, { most: 12, score: (sets) => (rest.length + sets.length > room(s) ? -1e6 : worth(forecast(s, [...rest, ...sets]))) });
        if (made && worth(forecast(s, [...rest, ...made])) + own.length * 3 > now + 2 && lay(s, i, made)) return true;
    }
    return false;
}
