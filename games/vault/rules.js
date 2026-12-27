// rules.js — the Vault: all of the game, and nothing of the page.
//
// `tick(state, inputs)` runs one frame (60 a second). It has no clock, no
// chance but the state's own seed, and no arithmetic two computers could do
// differently, so everybody who has the same inputs has the same game.
//
// A night is at most ROUNDS rounds. In the QUIET everyone remakes the circuits on
// the benches for as long as they like. When all are done the bell rings, and in
// the SWEEP nine beats go by: on beat n every piece numbered n goes off, while the
// warden strikes on the beats it has shown. In the sweep nothing is remade. When
// the gold has opened a lock (locks.js), everybody points at one of three doors
// (DOORS); behind the last lock the night is won.
import { PIECES, DRILL, BRACE, LURE, COIL, kindOf, numberOf, pieceOf, isCircuit, isGroup } from "./sets.js";
import { onBench, handOf, shut, stage, settle, heldBy, helps } from "./plans.js";
import { BELLS, ROOMS, level, has, openRoom, early, kept, offer, chosen } from "./locks.js";
import { houseOf, askOf, turned } from "./houses.js";
import { tally, CHANCE } from "/lib/together/votes.js";
export { onBench, handOf, shut, heldBy };

export const FPS = 60, ROUNDS = BELLS, SEATS = 4;
/** The room in its own units; the benches' places; the way out. */
export const WIDE = 16, DEEP = 9;
export const BENCHES = [[2.6, 1.7], [6.2, 1.5], [9.8, 1.5], [13.4, 1.7], [4.2, 4.5], [11.8, 4.5], [2.6, 7.3], [6.2, 7.5], [9.8, 7.5], [13.4, 7.3]];
export const EXIT = [8, 4.5], EXIT_R = 1.05;
export const QUIET = 0, SWEEP = 1, OVER = 2, DOORS = 3;
export const BEAT = 66, LEAD = 90, TAIL = 100;
/** So many frames before it falls the Hunter's blow is settled; others a beat before. */
export const SNAP = 44;
export const SWEEP_LONG =LEAD + 9 * BEAT + TAIL;
export const SPEED = 5.4 / FPS, BLAST = 2.3, GRAB = 0.85, STUN = 80, HAND = 14, TRADES = 3, /* What part of a lock each half a multiplier is worth that is given up by banking. */ FORCE = 0.06;
/** For so many frames gold pours out of the vault once it is open. */
export const FLOOD = 8 * FPS;
/** Pieces dealt at the start and at every bell, by how many play: the fewer, the more each has to build with. */
export const DEAL = [0, 11, 9, 8, 7], DRAW = [0, 6, 4, 3, 3];
/** With fewer circuits than this left after a sweep, the vault lays new ones of its own, by how many play: enough to remake. */
const LEAST = [0, 6, 5, 4, 4];

/** What a strike goes for. It is worked out anew whenever a circuit changes, until a beat before it falls. */
export const LONGEST = 0, RICHEST = 1, NEWEST = 2, HUNTER = 3;
export const HABITS = [
    { name: 'Longest', says: 'the circuit with the most pieces' },
    { name: 'Richest', says: 'the circuit that drills the most' },
    { name: 'Newest', says: 'the circuit that was changed last' },
    { name: 'Hunter', says: 'whoever carries the most, wherever they run' },
];
/** Strikes at each level of the night (locks.js), by how many play; and how many of the habits it draws them from. */
const STRIKES = [[], [1, 1, 2, 2, 2, 3, 3, 4], [1, 2, 2, 2, 3, 3, 4, 5], [1, 2, 3, 3, 4, 4, 5, 6], [1, 2, 3, 4, 4, 5, 6, 7]], KNOWS = [1, 2, 2, 3, 3, 4, 4, 4];

/** STAGE [piece, bench or HOME], CLEAR, DONE, TRADE [piece], BANK, DOOR [which], HANDS [bench]: one has a hand on it, WANT [number, kind]: asks the partners played by the computer for a piece. */
export const OPS = { STAGE: 1, CLEAR: 3, DONE: 4, TRADE: 5, BANK: 6, DOOR: 7, HANDS: 8, WANT: 9, UP: 10 };
/** So long a bench stays with a person: after their hand was seen on it, after they laid something that is not whole yet, and after something that is. */
const HANDS = 4 * FPS, OPENED = 12 * FPS, LANDED = 2.5 * FPS;
/** As a bench: back to one's own hand. */
export const HOME = 15;
const playing = (state) => state.players.filter((p) => p.on).length;

// --- the state ------------------------------------------------------------------------

/** `seats`: for each of up to four, null or { name, computer }; `house`: which of HOUSES (houses.js). */
export function createState(seed, seats, house = 0) {
    const state = {
        seed: (seed >>> 0) || 1, base: (seed >>> 0) || 1, frame: 0, phase: QUIET, t: 0, round: 1, house,
        /** After each bell: { round, opened, gold }, the gold banked or carried by all, as many times as it counts. */
        sums: [],
        /** Which of the locks they are at, and how many bells it has held already. */
        room: 1, tries: 0,
        /** Of every piece: -1 in the bag, 0-9 on that bench, 100 + p in p's hand. */
        where: new Array(PIECES).fill(-1),
        /** Of every piece: the bench it lay on when the last sweep was over, or -1. */
        old: new Array(PIECES).fill(-1),
        /** Of every bench: the frame it was last changed; and whether it still holds this sweep. */
        touched: BENCHES.map(() => 0),
        /** Of every bench: null, or [who is at work on it, until which frame, whether all of theirs there is whole]. */
        holds: BENCHES.map(() => null),
        /** How often people have laid something since the bell, and in which frame last; and for how long all of them have been done. */
        turns: 0, laid: -999, wait: 0,
        strikes: [], coins: [], alarm: 0,
        /** Of the last sweep: the blows held, and the circuits lost. And the benches people have changed since the bell. */
        held: 0, broken: 0, theirs: [], nextId: 1, events: [],
        /** Of this sweep's gold: thrown out, picked up, crushed. And how long the open vault still pours. */
        tally: { thrown: 0, got: 0, crushed: 0 }, flood: 0,
        /** What the room's lock asks for and has; how many have opened; what everybody has been given; the doors to choose from. */
        lock: null, opened: 0, gifts: [], doors: [],
        warden: { x: 8, y: 0.4 },
        players: Array.from({ length: SEATS }, (_, i) => player(i, seats[i])),
    };
    // (One of drills, so that the first bell brings something.)
    for (let i = 0; i < LEAST[playing(state) || 1]; i++) layFresh(state, i === 0);
    for (const p of state.players) if (p.on) deal(state, p, DEAL[playing(state)]);
    openRoom(state, playing(state), false, askOf(state.house, playing(state)));
    announce(state);
    return state;
}

const homeOf = (i) => [EXIT[0] + (i % 2 ? 0.9 : -0.9), EXIT[1] + (i > 1 ? 1.05 : -1.05)];
function player(i, seat) {
    return {
        i, on: !!seat, name: (seat && seat.name) || '', computer: !!(seat && seat.computer), x: homeOf(i)[0], y: homeOf(i)[1], tx: -1, ty: -1,
        /** What is laid out and stands in no circuit yet: [piece, from, to] of each. */
        plan: [],
        /** What came down from the hand since the last bell: it may be taken back. */
        fresh: [],
        /** The computer's: how often it has laid something since the bell, and what it has in mind (partner.js). */
        turns: 0, mind: null,
        /** The bell before which they last took a row up into the hand. */
        up: 0,
        /** Pieces of the hand to be given back at the end of the sweep for as many others. */
        trade: [],
        /** For how long everybody has waited for them without a movement, and whether the others go on without them (lib/together/still.js). */
        still: 0, away: false,
        haul: 0, times: 2, bank: 0, stun: 0, done: false, banking: false, clean: true, door: -1,
        did: { landed: 0, laid: 0, moved: 0, best: 0, blocked: 0, grabbed: 0, hit: 0, banked: 0, let: 0 },
    };
}

/** From here on chance is what it is at this bell, whatever came before: so two nights side by side meet the same warden. */
function again(state, what) { let x = state.base; for (const n of [state.round, what]) x = Math.imul(x ^ (x >>> 15) ^ (n + 1) * 2654435761, 2246822519) >>> 0; state.seed = (x ^ (x >>> 13)) >>> 0 || 1; }

/** An even chance from the state's own seed: 0 to n - 1. */
function chance(state, n) {
    let x = state.seed;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    state.seed = x;
    return x % n;
}

const say = (state, what, more) => { state.events.push({ id: state.nextId++, at: state.frame, what, ...more }); if (state.events.length > 40) state.events.shift(); };

function deal(state, p, many) {
    const bag = [];
    for (let id = 0; id < PIECES; id++) if (state.where[id] === -1) bag.push(id);
    let held = handOf(state, p.i).length;
    for (; many > 0 && bag.length && held < HAND; many--, held++) {
        const [id] = bag.splice(chance(state, bag.length), 1);
        state.where[id] = 100 + p.i;
    }
}

/** A circuit of three out of the bag onto an empty bench: what lies there when a night begins. */
function layFresh(state, drill = false) {
    const empty = BENCHES.map((_, b) => b).filter((b) => !state.where.includes(b) && !shut(state, b));
    for (let tries = 0; tries < 40; tries++) {
        const kind = drill ? DRILL : chance(state, 4), n = 1 + chance(state, 7), run = drill || chance(state, 2) === 0;
        const want = run ? [0, 1, 2].map((k) => [kind, n + k]) : [0, 1, 2, 3].filter((k) => k !== kind).map((k) => [k, n + 1]);
        const ids = want.map(([k, m]) => [0, 1].map((c) => pieceOf(k, m, c)).find((id) => state.where[id] === -1));
        if (ids.includes(undefined)) continue;
        const b = empty[chance(state, empty.length)];
        for (const id of ids) state.where[id] = b;
        return;
    }
}

// --- the warden ------------------------------------------------------------------------

/** Of the benches after a sweep: what each circuit was made of. (Kept beside the state, as it follows from it.) */
const before = new WeakMap();
/** Whether nothing has come to a circuit since the last bell: all its pieces were together in one, on whatever bench, of whichever copies. */
export function worn(state, ids) {
    let kept = before.get(state.old);
    if (!kept) {
        kept = BENCHES.map((_, b) => new Set(state.old.flatMap((w, id) => (w === b ? [id % (PIECES / 2)] : []))));
        before.set(state.old, kept);
    }
    return ids.length > 0 && kept.some((was) => was.size >= ids.length && ids.every((id) => was.has(id % (PIECES / 2))));
}
/** What a drill in a circuit of these pieces gives on its beat, before coils. A worn circuit gives half. */
const worth = (state, ids) => { const v = (ids.length + (has(state, 'sharp') ? 2 : 0)) * times(state, ids); return worn(state, ids) ? Math.ceil(v / 2) : v; };
const times = (state, ids) => (isGroup(ids) && houseOf(state).groups) || 1;
const drills = (state, ids) => ids.filter((id) => kindOf(id) === DRILL).length * ids.length * times(state, ids);
/** How far a blow reaches. */
export const blastOf = (state) => BLAST * (has(state, 'small') ? 0.75 : 1);

/** The bench a habit goes for now, or -1 when there is nothing on any. */
export function targetOf(state, habit) {
    let best = -1, most = -1;
    if (habit === HUNTER) return -1;
    for (let b = 0; b < BENCHES.length; b++) {
        const ids = onBench(state, b);
        if (!ids.length) continue;
        const v = habit === LONGEST ? ids.length : habit === RICHEST ? drills(state, ids) : state.touched[b];
        if (v > most) { most = v; best = b; }
    }
    return best;
}
const richest = (state) => state.players.reduce((a, p) => (p.on && !p.away && (!a || p.haul > a.haul) ? p : a), null);

/**
 * The strikes of the round that begins: each a beat and a habit, shown to all
 * from now on. The warden has read the benches: it comes on beats that no brace
 * holds as long as there are any, so what held it last time has to be remade.
 */
function announce(state) {
    const many = Math.min(7, STRIKES[playing(state) || 1][level(state)] + Math.floor(state.alarm / 3)), beats = [2, 3, 4, 5, 6, 7, 8, 9];
    const braced = new Set();
    for (let id = 0; id < PIECES; id++) if (kindOf(id) === BRACE && state.where[id] >= 0 && state.where[id] < 10) braced.add(numberOf(id));
    state.strikes = [];
    for (let i = 0; i < many; i++) {
        const open = beats.filter((n) => !braced.has(turned(state, n))), from = open.length ? open : beats, beat = from[chance(state, from.length)];
        beats.splice(beats.indexOf(beat), 1);
        // (A heavy one, `need` 2, is held only by both braces of its number: the later and the more play, the more of them.)
        const house = houseOf(state), heavy = (chance(state, 9) < level(state) + playing(state) - 2 || !!house.heavy), habit = chance(state, KNOWS[level(state)]);
        // (`n`: the number that goes off on its beat, which is what holds or lures it.)
        state.strikes.push({ beat, n: turned(state, beat), need: heavy ? 2 : 1, habit: house.newest ? NEWEST : habit, target: -1, x: 0, y: 0, locked: false, braced: false, lured: false, done: false });
    }
    // From the third lock on one of several is always after whoever carries the most.
    if (state.room > 2 && many > 1 && !houseOf(state).newest && !state.strikes.some((s) => s.habit === HUNTER)) state.strikes.at(-1).habit = HUNTER;
    state.strikes.sort((a, b) => a.beat - b.beat);
    // The warden learns: for every two blows held at the last bell one comes that no brace holds (`bare`). Only a lure tells it where to.
    const left = state.strikes.map((_, i) => i);
    for (let k = Math.floor(state.held / 2); k > 0 && left.length; k--) state.strikes[left.splice(chance(state, left.length), 1)[0]].bare = true;
}

/**
 * Where strike `s` falls, `x`, `y` and the bench there (-1: it is after a
 * runner), and whether it is held, by what lies on the benches now. Lures on its beat draw it to themselves, a brace on its beat holds it.
 */
export function foresee(state, s) {
    let target = targetOf(state, s.habit), lured = false, braces = 0;
    for (let id = 0; id < PIECES; id++) {
        const b = state.where[id];
        if (b < 0 || b > 9 || numberOf(id) !== s.n) continue;
        // (Of two lures the one on the bench that was changed last.)
        if (kindOf(id) === LURE && (!lured || state.touched[b] > state.touched[target])) { target = b; lured = true; }
        if (kindOf(id) === BRACE) braces++;
    }
    const braced = !s.bare && braces >= s.need;
    const after = target < 0 && s.habit === HUNTER ? richest(state) : null, [x, y] = target >= 0 ? BENCHES[target] : after ? [after.x, after.y] : [-9, -9];
    return { target, x, y, lured, braced };
}

/** What a held strike throws out. */
export const thanks = (state, s) => (8 + 2 * level(state)) * (houseOf(state).heavy || s.need) * (has(state, 'braces') ? 2 : 1);

/**
 * What the coming sweep brings if nothing is changed any more: { coins, by:
 * [of each number], falls: [{ beat, n, target, held, lost }] }. `where` may be another
 * than the state's, for a plan that is not landed.
 */
export function forecast(state, where = state.where) {
    const now = { ...state, where: [...where] }, by = new Array(10).fill(0), falls = [];
    let coins = 0;
    for (let beat = 1; beat <= 9; beat++) {
        const live = [], n = turned(state, beat);
        for (let id = 0; id < PIECES; id++) { const b = now.where[id]; if (b >= 0 && b < 10 && numberOf(id) === n) live.push(id); }
        const coils = live.filter((id) => kindOf(id) === COIL).length;
        for (const id of live) if (kindOf(id) === DRILL) by[n] += worth(state, onBench(now, now.where[id])) * (1 + coils);
        for (const s of state.strikes) if (s.beat === beat) {
            const { target, braced: held } = foresee(now, s);
            let lost = 0;
            if (held) by[n] += thanks(state, s);
            else if (target >= 0) for (const id of onBench(now, target)) { now.where[id] = -1; lost++; }
            falls.push({ beat, n, target, held, lost });
        }
        coins += by[n];
    }
    return { coins, by, falls, left: now.where };
}

// --- plans ----------------------------------------------------------------------------------

/** What p says, as bytes: [op, ...]. Only in the quiet, or before the doors; in the sweep there is nothing to think about but running. */
export function order(state, p, [op, piece = 0, bench = 0]) {
    if (state.phase === DOORS && op === OPS.DOOR && piece === CHANCE) state.toss = !!tally(state.players.filter((o) => o.on && !o.computer && !o.away).map((o) => o.door))?.tied;
    if (state.phase === DOORS && op === OPS.DOOR && piece < state.doors.length) p.door = p.door === piece ? -1 : piece;
    if (state.phase !== QUIET) return;
    if (op === OPS.DONE) {
        // Nothing laid out is ever undone behind somebody's back: first it is finished or taken back.
        if (p.plan.length) say(state, 'open', { p: p.i }); else p.done = !p.done;
        return;
    }
    if (op === OPS.WANT) { if (piece >= 1 && piece <= 9 && bench <= COIL) wanted(state, piece, bench); return; }
    if (op === OPS.BANK) { p.banking = !p.banking; say(state, 'banks', { p: p.i, on: p.banking, v: Math.floor(p.haul * p.times / 2) }); return; }
    if (op === OPS.UP) { if (piece < 10 && !whyNotUp(state, p, piece)) takeUp(state, p, piece); else if (piece < 10) say(state, 'stays', { p: p.i, b: piece }); return; }
    if (op === OPS.HANDS) { if (piece < 10 && heldBy(state, p, piece) < 0) hold(state, p, piece, HANDS); return; }
    if (op === OPS.STAGE) {
        // (A bench on which somebody is at work is theirs for as long as they are.)
        // (To take back one's own is no hindrance: it leaves only once what stays is whole.)
        const from = state.where[piece], b = [from, bench].find((o) => heldBy(state, p, o) >= 0 && !(bench === HOME && p.fresh.includes(piece)) && !(from >= 100 && helps(state, state.players[heldBy(state, p, o)], o, piece)));
        if (b !== undefined) { say(state, 'hands', { p: p.i, by: heldBy(state, p, b), b }); return; }
        // (Nor does the computer lay anything where a person has something open, however long they take.)
        if (p.computer && state.players.some((o) => o.on && !o.computer && !o.away && o.plan.some((m) => [m[1], m[2]].some((w) => w < 10 && (w === from || w === bench))))) return;
        if (!p.computer) for (const o of [from, bench]) hold(state, p, o, OPENED);
    }
    // (What somebody else has laid out and not finished is still theirs.)
    if (op === OPS.STAGE && state.where[piece] >= 100 && state.where[piece] !== 100 + p.i) { say(state, 'theirs', { p: p.i, by: state.where[piece] - 100 }); return; }
    p.done = false;
    if (op === OPS.CLEAR) p.plan = [];
    if (op === OPS.TRADE && state.where[piece] === 100 + p.i) {
        if (p.trade.includes(piece)) p.trade = p.trade.filter((id) => id !== piece);
        else if (p.trade.length < TRADES) { p.trade.push(piece); p.plan = p.plan.filter((m) => m[0] !== piece); }
    }
    if (op === OPS.STAGE) stage(state, p, piece, bench);
    if (!land(state, p)) return;
    // What others have laid out may have become whole by it, and stands then too.
    while (state.players.some((o) => o !== p && o.on && o.plan.length && land(state, o)));
}
/** Why p cannot take the row on bench b up into the hand, in words; '' when they can. */
export function whyNotUp(state, p, b) {
    const ids = onBench(state, b);
    if (!ids.length || !worn(state, ids)) return 'Only a row that lay together like this at the last bell can be taken up';
    if (p.up === state.round) return 'One row at each bell can be taken up, and you have taken yours';
    if (heldBy(state, p, b) >= 0 || state.players.some((o) => o.on && o.plan.some((m) => m[1] === b || m[2] === b))) return 'Somebody is at work on that bench';
    return handOf(state, p.i).length + ids.length > HAND ? `Your hand holds ${HAND} pieces, and this row does not fit in any more` : '';
}
/** A row that has gone off as it lies comes into p's hand, to be built with anew. */
function takeUp(state, p, b) {
    const ids = onBench(state, b);
    for (const id of ids) state.where[id] = 100 + p.i;
    p.up = state.round; p.done = false; state.touched[b] = state.frame;
    if (!p.computer) { state.turns++; state.laid = state.frame; hold(state, p, b, OPENED); }
    say(state, 'up', { p: p.i, b, many: ids.length });
}
/** A person has asked for a piece: a partner played by the computer who holds it lays it where it fits, or one of them says why not. */
function wanted(state, n, kind) {
    const mates = state.players.filter((q) => q.on && q.computer), of = (q) => handOf(state, q.i), is = (id) => numberOf(id) === n && kindOf(id) === kind, has = mates.find((q) => of(q).some(is));
    for (const q of mates) {
        const id = of(q).find(is), free = BENCHES.map((_, b) => b).filter((b) => !shut(state, b) && heldBy(state, q, b) < 0 && !state.players.some((o) => o.plan.some((m) => m[1] === b || m[2] === b)));
        if (id === undefined) continue;
        const rest = of(q).filter((x) => x !== id), at = free.find((b) => onBench(state, b).length && isCircuit([...onBench(state, b), id])), empty = free.find((b) => !onBench(state, b).length);
        let laid = at !== undefined ? [id] : null;
        if (!laid && empty !== undefined) for (const a of rest) for (const c of rest) if (!laid && a < c && isCircuit([id, a, c])) laid = [id, a, c];
        if (laid) { const { done } = q; for (const x of laid) order(state, q, [OPS.STAGE, x, at ?? empty]); q.done = done; return; }
    }
    // (Without it, one who has another piece of that number says which.)
    const same = (q) => [...new Set(of(q).filter((id) => numberOf(id) === n).map(kindOf))], who = has || mates.find((q) => same(q).length) || mates[0];
    if (who) say(state, 'cannot', { p: who.i, n, kind, has: !!has, other: has ? [] : same(who) });
}
/** p is at work on bench b, for so many frames from now at least. */
function hold(state, p, b, long) { if (b >= 0 && b < 10 && !p.computer && heldBy(state, p, b) < 0) state.holds[b] = [p.i, state.frame + long, false]; }
/** What is whole of what p has laid out stands, and all hear of it. False when nothing is. */
function land(state, p) {
    // (By itself; or with what one of the others has laid out on the same benches; or with what all have.)
    const others = p.plan.length ? state.players.filter((o) => o !== p && o.on && o.plan.length) : [];
    let got = settle(state, [p]);
    for (const o of others) got ??= settle(state, [p, o]);
    if (others.length > 1) got ??= settle(state, [p, ...others]);
    if (!got) return false;
    // (Nobody takes it from under their hand the moment it lies.)
    // (But where several have built together any of them may go on at once.)
    if (got.by.length > 1) for (const b of got.benches) state.holds[b] = null;
    else if (!p.computer) for (const b of got.benches) if (heldBy(state, p, b) < 0) state.holds[b] = [p.i, state.frame + LANDED, true];
    if (got.laid || got.moved) {
        if (!p.computer) { state.turns++; state.laid = state.frame; for (const b of got.benches) if (!state.theirs.includes(b)) state.theirs.push(b); }
        p.did.landed++; p.did.moved += got.moved; p.did.best = Math.max(p.did.best, got.moved);
        say(state, 'landed', { p: p.i, benches: got.benches, laid: got.laid, moved: got.moved, with: got.by.filter((o) => o !== p).map((o) => o.i) });
    }
    for (const [i, id] of got.lost) say(state, 'taken', { p: i, id, by: p.i });
    return true;
}

// --- a frame ------------------------------------------------------------------------------------

/**
 * What a player holds is where the runner is to go, in 32nds of the room across
 * and 31sts down; 0 is "as before".
 */
export const aimAt = (x, y) => 1 + Math.max(0, Math.min(31, Math.floor(x / WIDE * 32))) + 32 * Math.max(0, Math.min(30, Math.floor(y / DEEP * 31)));
const aimX = (aim) => (((aim - 1) & 31) + 0.5) * WIDE / 32, aimY = (aim) => (((aim - 1) >> 5) + 0.5) * DEEP / 31;

/** One frame. `held[i]` is what player i holds. What they say goes through order(). */
export function tick(state, held) {
    if (state.phase === OVER) return;
    state.frame++; state.t++;
    if (state.phase === DOORS) { doors(state); return; }
    if (state.phase === SWEEP) {
        for (const p of state.players) if (p.on) run(p, held[p.i], SPEED * (has(state, 'boots') ? 1.25 : 1));
        sweep(state);
        return;
    }
    walkWarden(state, state.strikes[0]);
    // Between sweeps everybody comes back to their own place by the bank.
    for (const p of state.players) if (p.on) { p.stun = 0; toward(p, ...homeOf(p.i), 0.05); }
    // The bell rings when everybody is done. No person waits long for the computer.
    const on = state.players.filter((p) => p.on && !p.away), people = on.filter((p) => !p.computer);
    state.wait = people.length && people.every((p) => p.done) ? state.wait + 1 : 0;
    if (on.length && (on.every((p) => p.done) ? !people.length || state.wait > 30 : state.wait > 3 * FPS)) ring(state);
}
/** Whether the computer may lay something now: no more often than people do, and not while one of them is at it, until they are done. */
export const mayLay = (state, p) => !state.players.some((o) => o.on && !o.computer) || state.wait > 0 || (p.turns <= state.turns && state.frame - state.laid > 2 * FPS);

function run(p, aim, speed) {
    if (aim) { p.tx = aimX(aim); p.ty = aimY(aim); }
    if (p.stun > 0) p.stun--;
    else if (p.tx >= 0 && toward(p, p.tx, p.ty, 0.05, speed)) p.tx = -1;
}

/** One step towards (x, y); true once within `near`. */
function toward(o, x, y, near, speed = SPEED) {
    const dx = x - o.x, dy = y - o.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d <= near) return true;
    const k = Math.min(1, speed / d);
    o.x += dx * k; o.y += dy * k;
    return false;
}

// (Behind a bench, never before it: what lies there can be read.)
const wardenPlace = ([x, y]) => [x, y - 1.1];
function walkWarden(state, s) {
    if (!s) return;
    const { x, y } = s.locked ? s : foresee(state, s);
    // (While people think it keeps to the wall behind the benches, before what it is after, and covers no piece.)
    if (x >= 0) { if (state.phase === SWEEP) toward(state.warden, ...wardenPlace([x, y]), 0.1, 0.14); else toward(state.warden, x, 0.3, 0.1, 0.05); }
}

/** The bell. Whoever has said so has what they carry put away, as many times over as they have dared. */
function ring(state) {
    // (The first time there is longer until the first beat: to find out how one runs.)
    state.phase = SWEEP; state.t = state.round === 1 ? -LEAD : 0; state.wait = 0; state.turns = 0;
    state.tally = { thrown: 0, got: 0, crushed: 0 }; state.held = state.broken = 0;
    for (const p of state.players) {
        if (!p.on) continue;
        if (p.banking && p.haul) {
            const v = forces(state, p), { lock } = state;
            bank(state, p); lock.got += v; say(state, 'forced', { p: p.i, v });
            if (!lock.open && lock.got >= lock.need) unlock(state);
        }
        p.done = p.banking = false; p.clean = true; p.plan = []; p.fresh = []; p.turns = 0; p.tx = -1;
    }
    say(state, 'bell');
}

/** Whoever banks strikes the lock with the multiplier they give up: how much of it that is worth. All together strike as hard as somebody alone. */
export const forces = (state, p) => (p.haul ? Math.ceil(state.lock.need * (p.times - 2) * FORCE / playing(state)) : 0);
/** `times` counts halves: 2 is once, 3 is one and a half times. */
export function bank(state, p) {
    if (!p.haul) return;
    const v = Math.floor(p.haul * p.times / 2);
    p.bank += v; p.did.banked = Math.max(p.did.banked, v);
    say(state, 'banked', { p: p.i, v });
    p.haul = 0; p.times = 2;
}

/** The vault is open and the last beat is over: nothing strikes any more, and its gold lies wherever one looks. */
function pour(state) {
    state.t--; state.flood--;
    if (state.flood > 70 && state.flood % 8 === 0) state.coins.push({ id: state.nextId++, x: 0.8 + chance(state, 145) / 10, y: (chance(state, 2) ? 2.8 : 5.5) + chance(state, 8) / 10, v: 2 + Math.floor(state.lock.need / 100), left: 4 * FPS });
    gather(state);
    if (!state.flood) endRound(state);
}

function sweep(state) {
    if (state.flood) { pour(state); return; }
    const at = state.t - LEAD, beat = Math.floor(at / BEAT) + 1;
    // A strike is settled a beat before it falls, so that one sees where.
    // (The Hunter keeps after its runner longer: one has to be on the move when it stops.)
    for (const s of state.strikes) if (!s.locked && state.t >= LEAD + (s.beat - 1) * BEAT - (s.habit === HUNTER && foresee(state, s).target < 0 ? SNAP : BEAT)) { Object.assign(s, foresee(state, s)); s.locked = true; say(state, 'aims', { b: s.target, x: s.x, y: s.y, beat: s.beat }); }
    walkWarden(state, state.strikes.find((s) => !s.done));
    if (at >= 0 && at % BEAT === 0 && beat <= 9) onBeat(state, beat);
    gather(state);
    // Once nothing can happen any more nobody waits for the empty beats.
    if (at >= 0 && !state.coins.length && !state.strikes.some((s) => !s.done) && !state.where.some((w, id) => w >= 0 && w < 10 && turned(state, numberOf(id)) > beat)) state.t = Math.max(state.t, SWEEP_LONG - 45);
    if (state.t < SWEEP_LONG) return;
    // (What was laid out for the last bell goes off to its end; then the vault pours out.)
    if (state.lock.open && state.room === ROOMS) { state.flood = FLOOD; say(state, 'pours'); } else endRound(state);
}

/** Whoever is near enough to gold has it, and so has the lock. (`again`: somebody dropped it; the lock has had it.) */
function gather(state) {
    for (const c of state.coins) c.left--;
    state.coins = state.coins.filter((c) => c.left > 0);
    const reach = GRAB * (has(state, 'arms') ? 1.7 : 1), { lock } = state;
    for (const p of state.players) {
        if (!p.on || p.stun) continue;
        for (const c of state.coins) if (c.left && (c.x - p.x) ** 2 + (c.y - p.y) ** 2 < reach ** 2) {
            p.haul += c.v; c.left = 0;
            if (!c.again) { p.did.grabbed += c.v; lock.got += c.v; state.tally.got += c.v; }
            if (!lock.open && lock.got >= lock.need) unlock(state);
            say(state, 'grab', { p: p.i, v: c.v, x: c.x, y: c.y });
        }
    }
    state.coins = state.coins.filter((c) => c.left > 0);
}
function unlock(state) {
    const { lock } = state, last = state.room === ROOMS;
    lock.open = true; state.opened++;
    for (const o of state.players) if (o.on) o.bank += lock.pays;
    say(state, 'unlocked', { pays: lock.pays, last });
}

function onBeat(state, beat) {
    const live = [], n = turned(state, beat);
    let coils = 0;
    for (let id = 0; id < PIECES; id++) { const b = state.where[id]; if (b >= 0 && b < 10 && numberOf(id) === n) { live.push([id, b]); if (kindOf(id) === COIL) coils++; } }
    if (live.length) say(state, 'fire', { n, ids: live.map(([id]) => id) });
    for (const [id, b] of live) if (kindOf(id) === DRILL) throwCoins(state, b, worth(state, onBench(state, b)) * (1 + coils));
    // (What goes off on the very beat of the strike has gone off.)
    for (const s of state.strikes) if (s.beat === beat && !s.done) strike(state, s, live);
}

function throwCoins(state, b, v) {
    // (It flies further than one can reach from one place: whoever stands still has a part of it, whoever runs has all.)
    const [x, y] = BENCHES[b], many = Math.min(5, 1 + Math.floor(v / 5));
    state.tally.thrown += v;
    for (let i = 0; i < many; i++) {
        const dx = (chance(state, 53) - 26) / 10, dy = (y < 4 ? 1 : y > 5 ? -1 : chance(state, 2) ? 1 : -1) * (0.9 + chance(state, 16) / 10);
        state.coins.push({ id: state.nextId++, x: Math.max(0.5, Math.min(WIDE - 0.5, x + dx)), y: Math.max(0.5, Math.min(DEEP - 0.5, y + dy)), v: Math.floor(v / many) + (i < v % many ? 1 : 0), left: 4 * FPS });
    }
}

function strike(state, s, live) {
    s.done = true;
    if (s.x < 0) return;
    if (!s.bare && live.filter(([id]) => kindOf(id) === BRACE).length >= s.need) {
        state.held++;
        const [, b] = live.find(([id]) => kindOf(id) === BRACE), v = thanks(state, s);
        throwCoins(state, b, v);
        for (const p of state.players) if (p.on) p.did.blocked++;
        say(state, 'held', { b: s.target, x: s.x, y: s.y, by: b, beat: s.beat });
        return;
    }
    const far = blastOf(state), ids = s.target >= 0 ? onBench(state, s.target) : [], { x, y } = s, spent = ids.filter((id) => turned(state, numberOf(id)) <= s.beat).length;
    for (const id of ids) state.where[id] = -1;
    if (ids.length) state.broken++;
    // Gold that lies under the blow is crushed.
    let crushed = 0;
    for (const c of state.coins) if ((c.x - x) ** 2 + (c.y - y) ** 2 < far ** 2) { if (!c.again) crushed += c.v; c.left = 0; }
    state.tally.crushed += crushed;
    say(state, 'struck', { b: s.target, x, y, ids, spent, crushed });
    for (const p of state.players) {
        // (Who is away stands by the bank, and nothing happens to them.)
        if (!p.on || p.away || (p.x - x) ** 2 + (p.y - y) ** 2 > far ** 2) continue;
        // A quarter of what one carries falls down about one, for whoever picks it up.
        const drops = Math.floor(p.haul / 4), many = Math.min(3, drops);
        p.haul -= drops;

        for (let i = 0; i < many; i++) state.coins.push({ id: state.nextId++, x: Math.max(0.5, Math.min(WIDE - 0.5, p.x + (chance(state, 31) - 15) / 10)), y: Math.max(0.5, Math.min(DEEP - 0.5, p.y + (chance(state, 21) - 10) / 10)), v: Math.floor(drops / many) + (i < drops % many ? 1 : 0), left: 4 * FPS, again: true });
        // (Half of what the multiplier had grown is gone: all of it, near the end, left a night with nothing more to play for.)
        const now = 2 + Math.floor((p.times - 2) / 2);
        say(state, 'hit', { p: p.i, times: p.times, now, haul: p.haul, drops });
        p.stun = STUN; p.clean = false; p.times = now; p.did.hit++; p.tx = -1;
        state.alarm++;
    }
}

const count = (state) => { state.sums.push({ round: state.round, opened: state.opened, thrown: state.tally.thrown, hit: state.players.reduce((a, p) => a + (p.on ? p.did.hit : 0), 0), gold: state.players.reduce((a, p) => a + (p.on ? p.bank + Math.floor(p.haul * p.times / 2) : 0), 0) }); };
function endRound(state) {
    for (const p of state.players) if (p.on && p.clean && p.haul) p.times = Math.min(8, p.times + 1);
    const { lock } = state, won = lock.open && state.room === ROOMS;
    if (won || state.round >= ROUNDS) {
        // At dawn, with the vault shut, one keeps of what is not banked as much as the lock is full: also the last bell brings something.
        for (const p of state.players) if (p.on) { if (!won) { const all = Math.floor(p.haul * p.times / 2), own = Math.floor(all * kept(state)); p.did.left = all - own; p.did.kept = own; p.bank += own; p.haul = 0; } bank(state, p); if (won) p.bank += (ROUNDS - state.round) * early(state); }
        count(state); state.phase = OVER; say(state, 'over');
        return;
    }
    state.coins = [];
    count(state);
    say(state, 'swept', state.tally);
    // A lock that has held keeps what it has, and is no harder at the next bell.
    if (!lock.open) { state.tries++; say(state, 'shut', { lacks: lock.need - lock.got }); nextRound(state); return; }
    state.phase = DOORS; state.t = 0; state.toss = false;
    // (By the lock, not by the bell: whoever opens it sooner is offered the same.)
    state.seed = (state.base ^ Math.imul(state.room + 1, 2246822519)) >>> 0 || 1;
    offer(state, (n) => chance(state, n));
    for (const p of state.players) p.door = -1;
}
/** Everybody points at a door; when all people have, the one most point at is gone through. */
function doors(state) {
    if (state.t < 40) return;
    const vote = chosen(state, state.players.filter((p) => p.on && !p.computer && !p.away), (n) => chance(state, n));
    if (!vote) return;
    const { door, tie } = vote;
    state.gifts.push(door.gift);
    say(state, 'gift', { gift: door.gift, tie });
    nextRound(state, door.bold);
}
function nextRound(state, bold = false) {
    state.round++; state.phase = QUIET; state.t = 0; state.theirs = []; state.holds = BENCHES.map(() => null);
    state.old = state.where.map((w) => (w >= 0 && w < 10 ? w : -1)); again(state, 1);
    if (state.lock.open) { state.room++; state.tries = 0; openRoom(state, playing(state), bold, askOf(state.house, playing(state))); }
    while (new Set(state.where.filter((w) => w >= 0 && w < 10)).size < LEAST[playing(state) || 1]) { const was = state.seed; layFresh(state); if (state.seed === was) break; }
    for (const p of state.players) if (p.on) {
        const back = p.trade.filter((id) => state.where[id] === 100 + p.i);
        // (What is given back goes into the bag after the new ones are out of it.)
        for (const id of back) state.where[id] = -2;
        // (After a bad bell there is more to build with: one piece for each circuit lost, up to three.)
        deal(state, p, back.length + DRAW[playing(state)] + (has(state, 'pockets') ? 1 : 0) + Math.min(3, state.broken));
        for (const id of back) state.where[id] = -1;
        p.trade = [];
    }
    again(state, 2);
    announce(state);
    say(state, 'quiet');
}

/** Somebody comes: as strong as the rest from now on. Whoever sits down where the computer played goes on with what it held. */
export function join(state, i, seat = {}) {
    const was = state.players[i];
    // (Whoever did something at this seat before is on the last page too.)
    if (was.on && was.name !== (seat.name || '') && was.did.laid + was.did.grabbed > (was.since || 0) && !(was.computer && state.round === 1)) { was.past = [...(was.past || []), was.name]; was.since = was.did.laid + was.did.grabbed; }
    if (was.on) { was.computer = !!seat.computer; was.name = seat.name || ''; was.done = false; return; }
    const others = state.players.filter((p) => p.on), p = state.players[i] = player(i, seat);
    p.times = others.length ? Math.min(...others.map((o) => o.times)) : 2;
    deal(state, p, DEAL[playing(state)]);
}

/** Whoever plays in seat `from` goes on with everything of theirs in seat `to`, which is free. */
export function moveSeat(state, from, to) {
    if (from === to) return;
    const p = state.players[from], old = 100 + from, now = 100 + to, turn = (w) => (w === old ? now : w);
    state.players[from] = { ...state.players[to], i: from }; state.players[to] = Object.assign(p, { i: to, plan: p.plan.map(([id, a, b]) => [id, turn(a), turn(b)]) });
    state.where = state.where.map(turn);
    state.holds = state.holds.map((h) => (h && h[0] === from ? [to, ...h.slice(1)] : h));
}

/** Somebody goes: what they carry is put away for them, and their pieces go back into the bag. */
export function leave(state, i) {
    const p = state.players[i];
    bank(state, p);
    for (const id of handOf(state, i)) state.where[id] = -1;
    p.on = false; p.plan = []; p.trade = []; p.done = p.banking = false;
}

/** What is wrong with a state, in words; '' when nothing is. For tests and for players' games gone over. */
export function faults(state) {
    for (let b = 0; b < BENCHES.length; b++) { const ids = onBench(state, b); if (ids.length && !isCircuit(ids)) return `bench ${b} holds ${ids} which is no circuit`; }
    for (const p of state.players) {
        if (p.x < 0 || p.x > WIDE || p.y < 0 || p.y > DEEP) return `player ${p.i} is out of the room`;
        if (!p.on && handOf(state, p.i).length) return `player ${p.i} is away and holds pieces`;
    }
    for (const w of state.where) if (!(w === -1 || (w >= 0 && w < 10) || (w >= 100 && w < 104))) return `a piece is at ${w}`;
    return '';
}
