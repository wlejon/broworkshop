// rules.js — a night of Shatterbank: twelve bells on three floors. Before each bell
// everybody does what they like, as many things as they have hands for, and sees
// what the bell would bring; when all are done it rings. The gold that is left at
// the end is what the night was worth. `tick(state)` runs one frame.
import { WIDE, DEEP, TILES, HOLES, THROWER, HAMMER, BELL, MIRROR, CARRY, SMASH, SNEAK, SWIFT, BRUTE, MAGPIE, TOLL, THIEVES, tileAt, xOf, yOf, copy, ring, act, sum, near, force, WAGERS } from "./floor.js";
import { ahead, meant } from "./partner.js";
import { played } from "/lib/together/still.js";
import { tally, CHANCE } from "/lib/together/votes.js";

export const BELLS = 12, ON_FLOOR = 4, SEATS = 4, PLAY = 0, RINGS = 1, GIFTS = 2, OVER = 3, MATES = 4;
export const NAMES =['Osk', 'Mirre', 'Tavi', 'Brann'];
export const OPS = { DEED: 1, DONE: 2, UNDO: 3, GIFT: 4, RUN: 5, HOLD: 6 };
/** Things each may do before a bell, by how many play; a computer partner does fewer, and at the first two bells one less again, so that it helps and does not play the night by itself. */
const HANDS = [0, 4, 3, 3, 2], FEWER = [0, 4, 2, 1, 1], handsOf = (s, p) => (p.computer && (people(s).length || s.players.filter((o) => o.on && o.i > p.i).length < s.fewer) ? FEWER[playing(s)] - (playing(s) > 1 && s.bell < 3 ? 1 : 0) : HANDS[playing(s)]);
/** What a night is measured by: three marks, by how many play. */
export const MARKS = [0, [120, 180, 240], [160, 245, 330], [200, 300, 400], [230, 345, 460]], reached = (many, sum) => MARKS[many].filter((n) => sum >= n).length;
/** How slowly thieves grow from bell to bell; and so many times as much on each floor, for piles stand taller there. (An object, so that tests can try others.) */
const HARD = 4;
export const HARDER = [1, 1.35, 2.2];
/** Frames each step of the bell takes to be seen. */
export const STEP = 16;

const chance = (s, n) => { let x = s.seed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; s.seed = x; return x % n; };
const say = (s, e) => { s.events.push({ id: s.nextId++, ...e }); if (s.events.length > 90) s.events.shift(); };
export const playing = (s) => Math.max(1, s.players.filter((p) => p.on).length);

/** `fewer`: how many of a house of computers alone do as few things as a person's partner does, so that two houses are even. */
export function createState(seed, seats = [], wit = 0.6, fewer = 0) {
    const s = {
        /** `luck`: what computer players draw from at this bell; `runs`: which night it is at this table. */
        seed: (seed >>> 0) || 1, night: (seed >>> 0) || 1, luck: 1, wit, fewer, runs: 0, frame: 0, phase: PLAY, t: 0, bell: 1, floor: { ground: 0, gold: new Array(TILES).fill(0), cracks: new Array(TILES).fill(0), guards: [], thieves: [], lost: 0, stolen: 0, felled: 0, bears: 0 },
        players: Array.from({ length: SEATS }, (_, i) => ({ i, on: !!seats[i], name: seats[i]?.name || '', computer: !!seats[i]?.computer, hands: 0, done: false, saw: 0, gift: -1, next: null, book: seats[i]?.book || null, before: 0, did: { deeds: 0, smashed: 0, most: 0 } })),
        /** What was done since the bell: the floor before each deed, and by whom. */
        back: [], /* Tiles whose pile or guard computer partners leave alone. */ held: [], gifts: [], /* Against another house: whether they choose together, what for one waits, the gift the other has taken, and the last of one's own: [bell, which]. */ meets: false, waits: 0, taken: -1, took: [0, -1], show: [], last: null, /* The gold there was after each bell, and how hard all guards hit together. */ sums: [], /* What the piles bore at each bell. */ earned: [], grown: [], /* How the floor's wager stood after each bell; what this house has won by the last one; and how that went: { kind, mine, theirs, prize }. */ marks: [], prize: 0, wagered: null, /* And how each of them went, floor by floor. */ wagers: [], /* Gold on its way here from the other house, and what came after the night was over. */ coming: 0, late: 0, /* All that came from there: [the bell it fell at, how much]. */ got: [], best: 0, events: [], nextId: 1, wait: 0,
    };
    const { floor } = s, many = playing(s);
    // Every night begins another way: the same gold in piles of other sizes, and everything elsewhere in the middle of the floor.
    const inner = []; for (let y = 1; y < DEEP - 1; y++) for (let x = 2; x < WIDE - 2; x++) inner.push(tileAt(x, y));
    const spot = (far) => { const free = inner.filter((t) => !something(floor, t) && !inner.some((o) => something(floor, o) && near(o, t) < far)); return free[chance(s, free.length)]; }, piles = 2 + (many > 2);
    const sizes = new Array(piles).fill(8); for (let k = 0; k + 1 < piles; k++) { const n = chance(s, 5); sizes[k] += n; sizes[k + 1] -= n; }
    for (const n of sizes) floor.gold[spot(2)] = n;
    // Two guards at least; the more people, the more.
    [THROWER, HAMMER, THROWER, BELL].slice(0, Math.max(2, many)).forEach((kind) => floor.guards.push({ kind, at: spot(1), grown: 0 }));
    begin(s);
    return s;
}

const something = (f, t) => f.gold[t] > 0 || f.guards.some((g) => g.at === t);
/** The free tile nearest to the middle that is not broken. */
function free(f) { const mid = tileAt(4, 3); return Array.from({ length: TILES }, (_, t) => t).filter((t) => f.cracks[t] < HOLES && !something(f, t)).sort((a, b) => near(a, mid) - near(b, mid) || a - b)[0]; }
/** Gold from the other house: it is there at the next bell, or, when the night is over here, counted with the rest. */
export function roll(s, n, bell = s.bell) {
    s.got.push([bell, n]);
    if (s.phase === OVER) { s.sum += n; s.late += n; } else s.coming += n;
    say(s, { what: 'rolls', n, late: s.phase === OVER });
}
/** What partners are to leave alone, after a deed: the mark goes along with what is moved. */
export const follow = (held, [deed, from, to, half]) => (!held.includes(from) || (deed === CARRY && half) ? held : [...held.filter((t) => t !== from && t !== to), ...(deed === SMASH ? [] : [to])]);

/** The thieves of a bell, each with its door, shown to all from now on. */
function begin(s) {
    // (The luck of a bell follows from the night and the bell alone: the same thieves come to two houses, whatever else was drawn in either.)
    s.seed = Math.imul(s.night ^ Math.imul(s.bell, 2654435761), 1540483477) >>> 0 || 1; chance(s, 2);
    const { floor, bell } = s, many = playing(s), great = bell % ON_FLOOR === 0, doors = [];
    for (let t = 0; t < TILES; t++) if ((!xOf(t) || !yOf(t) || xOf(t) === WIDE - 1 || yOf(t) === DEEP - 1) && floor.cracks[t] < HOLES && !floor.gold[t] && !floor.guards.some((g) => g.at === t)) doors.push(t);
    const kinds = [SNEAK, SNEAK, ...(bell > 1 ? [MAGPIE] : []), ...(bell > 2 ? [SWIFT] : []), ...(bell > 4 ? [BRUTE, SWIFT] : []), ...(bell > 8 ? [BRUTE] : [])];
    const count = Math.min(9, 1 + Math.floor((Math.max(3, bell) + 1) / 2) + Math.floor((many - 1) * (1 + bell / 6))), more = Math.floor((bell - 1) * (bell + 4) * (0.8 + 0.2 * many) / HARD * HARDER[Math.floor((bell - 1) / ON_FLOOR)]);
    floor.thieves = [];
    // What fell through the other house's floor lies in the middle of this one, once there is a place.
    const place = s.coming ? free(floor) : undefined;
    if (place !== undefined) { floor.gold[place] = s.coming; say(s, { what: 'rolled', at: place, n: s.coming }); s.coming = 0; }
    // (They share two or three doors, so that they can be met.)
    const open = []; for (let k = 0; k < 2 + (bell > 4) && doors.length; k++) open.push(doors.splice(chance(s, doors.length), 1)[0]);
    for (let i = 0; i < count - (great ? 1 : 0); i++) { const kind = kinds[chance(s, kinds.length)]; floor.thieves.push({ kind, door: open[chance(s, open.length)], at: -1, late: Math.floor(i * 1.5), hearts: THIEVES[kind].hearts + more }); }
    if (great) floor.thieves.unshift({ kind: TOLL, door: open[0], at: -1, late: 3, hearts: Math.floor(THIEVES[TOLL].hearts * (1 + (bell / 4 - 1) * 2.6) * (0.7 + 0.3 * many)) });
    for (const p of s.players) Object.assign(p, { hands: handsOf(s, p), done: false });
    s.held = s.held.filter((t) => something(floor, t));
    s.luck = 1 + chance(s, 1e9); s.back = []; s.phase = PLAY; s.t = 0; s.wait = 0;
    say(s, { what: 'quiet' });
}

/** What the bell would bring as things lie. */
export const forecast = (floor, tell) => ring(copy(floor), tell);
export const people = (s) => s.players.filter((p) => p.on && !p.computer);

/** Somebody takes seat i: in place of the computer with what it had left to do, or as one more. */
export function sit(s, i, { name = '', computer = false, book = null } = {}) {
    const p = s.players[i], was = p.on;
    // (Whoever did something at this seat before is on the last page too.)
    if (was && p.name !== name && p.did.deeds > (p.since || 0)) { p.past = [...(p.past || []), p.name]; p.since = p.did.deeds; }
    if (!was) Object.assign(p, { past: [], since: 0 });
    Object.assign(p, { on: true, name, computer, book, done: false, gift: -1, next: null });
    // (What was done before they came cannot be taken back.)
    if (!was) Object.assign(p, { hands: s.phase === PLAY ? handsOf(s, p) : 0, did: { deeds: 0, smashed: 0, most: 0 } });
    s.back = [];
}
export function leave(s, i) { s.players[i].on = false; s.back = []; }
/** What p says: [op, ...]. */
export function order(s, p, [op, a = 0, b = 0, c = 0, d = 0, saw = 0]) {
    if (s.phase === GIFTS && s.waits) return;
    if (s.phase === GIFTS && op === OPS.GIFT && a === CHANCE) s.toss = !!tally(people(s).filter((o) => !o.away).map((o) => o.gift))?.tied;
    if (s.phase === GIFTS && op === OPS.GIFT && a < s.gifts.length) p.gift = p.gift === a ? -1 : a;
    // (Whoever has seen enough of the bell says so; when all people have, it goes by quickly.)
    if (s.phase === RINGS && op === OPS.DONE) p.done = !p.done;
    if (s.phase !== PLAY || !p.on) return;
    if (op === OPS.DONE) {
        p.done = !p.done;
        const all = people(s).filter((o) => !o.away);
        if (!p.done || all.length < 2) return;
        // Whoever said so when clearly more gold would have been left is asked again: they have agreed to something else.
        p.saw = sum(ahead(s, s.floor).after);
        if (all.every((o) => o.done)) for (const o of all) if (o !== p && o.saw > p.saw + 2) { o.done = false; say(s, { what: 'again', p: o.i, then: o.saw, now: p.saw }); }
        return;
    }
    if (op === OPS.UNDO) {
        // One takes back one's own last thing, as long as nothing that others have done since rests on it.
        const then = without(s, p);
        if (then) { Object.assign(s, { floor: then.floor, held: then.held, back: then.back }); p.did = then.did; p.hands++; p.done = false; say(s, { what: 'undo', p: p.i }); }
        else if (s.back.some((o) => o.by === p.i)) say(s, { what: 'late', p: p.i, by: s.back.at(-1).by });
        return;
    }
    if (op === OPS.HOLD && something(s.floor, a)) s.held = s.held.includes(a) ? s.held.filter((t) => t !== a) : [...s.held, a];
    if (op === OPS.DEED) deed(s, p, [a, b, c, d], saw);
}
/** What lies or stands on a tile, as one number from 0 to 250: what people say about it they say about it as they saw it. */
export const lies = (f, t) => (f.gold[t] ? 10 + Math.min(240, f.gold[t]) : 1 + (f.guards.find((g) => g.at === t)?.kind ?? -1));
/**
 * The floor as it would be had p not done their last thing: what others have done
 * since is done again without it. null if one of those things could not be done
 * then, or would have been done to another pile or guard.
 */
export function without(s, p) {
    const k = s.back.findLastIndex((o) => o.by === p.i), last = s.back[k];
    if (!last) return null;
    const floor = copy(last.floor), back = s.back.slice(0, k), [deed_, from, to] = last.words;
    for (const o of s.back.slice(k + 1)) {
        const [a, b, c, half] = o.words;
        // (Nor if somebody else has put anything there, or taken it: it would come back onto what they have made.)
        if (o.by !== p.i && [b, c].some((t) => t === from || t === to)) return null;
        if (lies(floor, b) !== lies(o.floor, b) || (a === SMASH && lies(floor, c) !== lies(o.floor, c))) return null;
        back.push({ ...o, floor: copy(floor) });
        if (!act(floor, a, b, c, half)) return null;
    }
    // (A mark that went along with what was moved goes back with it.)
    const goes = last.held.includes(from) && !last.held.includes(to) && deed_ !== SMASH, held = s.held.map((t) => (goes && t === to ? from : t));
    if (deed_ === SMASH && last.held.includes(from)) held.push(from);
    return { floor, back, held: [...new Set(held)].filter((t) => something(floor, t)), did: { ...last.did } };
}
/** One deed. `saw`: what the person saw there; if somebody has changed it meanwhile nothing is done, and nothing is used up. */
function deed(s, p, [a, b, c, d], saw = 0) {
    if (!p.hands) return;
    if (saw && lies(s.floor, b) !== saw) { say(s, { what: 'moved', p: p.i }); return; }
    const was = copy(s.floor), n = s.floor.gold[b];
    if (!act(s.floor, a, b, c, !!d)) { if (p.computer) p.hands--; else say(s, { what: 'moved', p: p.i }); return; }
    s.back.push({ by: p.i, words: [a, b, c, !!d], floor: was, held: [...s.held], did: { ...p.did } });
    s.held = follow(s.held, [a, b, c, d]);
    p.hands--; p.done = false; p.did.deeds++;
    if (a === SMASH) { p.did.smashed += n; p.did.most = Math.max(p.did.most, n); }
    say(s, { what: 'deed', p: p.i, deed: a, from: b, to: c, n });
}

export function tick(s) {
    s.frame++; s.t++;
    // (For whoever is away the computer plays; where all people of a house are, it waits.)
    const on = s.players.filter((p) => p.on), people = on.filter((p) => !played(p));
    if (!people.length && on.some((p) => p.away)) return;
    if (s.phase === PLAY) {
        s.wait = people.every((p) => p.done) ? s.wait + 1 : 0;
        if (on.length && s.wait > 20) { s.phase = MATES; s.t = 0; }
    } else if (s.phase === MATES) {
        // The computer players do what was seen to be coming, one thing after another.
        if (s.t % 28) return;
        const p = on.find((o) => played(o) && !o.done);
        if (!p) { bell(s); return; }
        // (One thing is thought of at a time, so that no picture has to wait for all of them.)
        const w = p.hands && meant(s, s.floor, p, p.hands);
        if (!w) { p.done = true; s.t = 27; return; }
        deed(s, p, w);
    } else if (s.phase === RINGS) {
        if (people.length && people.every((p) => p.done)) s.t += 5;
        if (s.t > (s.steps + 3) * STEP) after(s);
    }
    else if (s.phase === GIFTS && !s.waits && s.t > 20) {
        const vote = tally(people.map((p) => p.gift));
        if (people.length && (!vote || (vote.tied && !s.toss))) return;
        take(s, s.gifts[!vote ? chance(s, s.gifts.length) : vote.tied ? vote.tied[chance(s, vote.tied.length)] : vote.k]);
    }
}
function bell(s) {
    // It is all settled at once; the page shows it step by step.
    s.show = []; s.before = copy(s.floor);
    ring(s.floor, (e) => s.show.push(e));
    s.steps = s.show.reduce((a, e) => (e.step < 99 ? Math.max(a, e.step) : a), 0) + 1;
    s.phase = RINGS; s.t = 0; s.back = []; for (const p of s.players) p.done = false;
    const { stolen, lost, bears, felled } = s.floor;
    s.last = { stolen, lost, bears, felled, sum: sum(s.floor) }; s.best = Math.max(s.best, s.last.sum); s.sums.push(s.last.sum); s.earned.push(bears); s.grown.push(s.floor.guards.reduce((a, g) => a + force(s.floor, g), 0)); s.marks.push(s.floor.aim ? WAGERS[s.floor.aim.kind].of(s.floor) : 0);
    say(s, { what: 'bell', ...s.last });
}
/** What can be had when a floor is behind them: a guard more, or something for those there are. */
export const GIFT = [
    { id: 'guard', kind: THROWER, name: 'A Thrower', says: 'joins you' }, { id: 'guard', kind: HAMMER, name: 'A Hammer', says: 'joins you' },
    { id: 'guard', kind: BELL, name: 'A Bell', says: 'joins you' }, { id: 'guard', kind: MIRROR, name: 'A Mirror', says: 'joins you' },
    { id: 'gold', name: 'A chest', says: 'fifteen gold in one pile' }, { id: 'grow', name: 'A whetstone', says: 'every guard grows by one' },
];
function after(s) {
    // (What is still on its way from the other house counts too, and keeps a night going that would be over without it.)
    const all = sum(s.floor) + s.coming;
    if (!all || s.bell >= BELLS) {
        s.phase = OVER; s.won = all > 0; s.sum = all; say(s, { what: 'over' });
        const many = playing(s);
        for (const p of s.players) if (p.on && !p.computer) { const b = p.book ??= { nights: 0, best: {} }; b.nights++; p.before = b.best[many] || 0; b.best[many] = Math.max(p.before, all); }
        return;
    }
    if (s.bell % ON_FLOOR) { s.bell++; begin(s); return; }
    s.phase = GIFTS; s.t = 0; s.toss = false; s.taken = -1;
    for (const p of s.players) p.gift = -1;
    // (Two houses meet here, and choose from the same gifts, one after the other: game.js.)
    s.wagered = null; if (s.meets) { s.gifts = []; s.waits = COMES; } else deal(s);
}
/** What a house waits for before its gifts: that the other comes to this bell too, or that it has chosen. */
export const COMES = 1, TURN = 2;
/** So many gifts, drawn from the house's own luck. */
export function deal(s, many = 3) { const left = GIFT.map((_, k) => k); s.gifts = Array.from({ length: many }, () => left.splice(chance(s, left.length), 1)[0]); s.waits = 0; s.t = 0; }
export { say };
/** What the wager of each floor brings. That of the last is counted with the gold at dawn. */
export const PRIZES = [10, 20, 30];
/** Two houses wager on every floor: on what, follows from the night. `rival`: how the other house stands. */
export function wager(s) { const { ground } = s.floor; s.floor.blow = 0; s.floor.aim = s.meets ? { kind: (s.night % 3 + ground) % 3, prize: PRIZES[ground], rival: null } : null; }
/** A new floor: whole, with everybody and all the gold where they were. */
function take(s, k) {
    const { floor } = s, gift = GIFT[k]; s.took = [s.bell, k];
    floor.cracks.fill(0); floor.ground = Math.min(2, s.bell / ON_FLOOR);
    if (gift.id === 'guard') floor.guards.push({ kind: gift.kind, at: free(floor), grown: 0 });
    if (gift.id === 'gold') floor.gold[free(floor)] = 15;
    if (gift.id === 'grow') for (const g of floor.guards) g.grown++;
    if (s.prize) { floor.gold[free(floor)] = s.prize; s.prize = 0; }
    wager(s); s.bell++; say(s, { what: 'gift', k }); begin(s);
}
