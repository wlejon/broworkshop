// rules.js — the Vault: all of the game, and nothing of the page.
//
// `tick(state, inputs)` runs one frame (60 a second). It has no clock, no
// chance but the state's own seed, and no arithmetic two computers could do
// differently, so everybody who has the same inputs has the same game.
//
// A night is ROUNDS rounds. In the QUIET everyone remakes the circuits on the
// benches; at the bell comes the SWEEP, nine beats, and on beat n every piece
// numbered n goes off, while the warden strikes on the beats it has shown.
import { PIECES, DRILL, BRACE, LURE, COIL, kindOf, numberOf, pieceOf, sorted, isCircuit } from "./sets.js";
import { inbox, take } from "/lib/together/commands.js";

export const FPS = 60, ROUNDS = 8, SEATS = 4;
/** The room in its own units; the benches' places; the way out. */
export const WIDE = 16, DEEP = 9;
export const BENCHES = [[2.6, 1.7], [6.2, 1.5], [9.8, 1.5], [13.4, 1.7], [4.2, 4.5], [11.8, 4.5], [2.6, 7.3], [6.2, 7.5], [9.8, 7.5], [13.4, 7.3]];
export const EXIT = [8, 4.5], EXIT_R = 1.05;
export const QUIET = 0, SWEEP = 1, OVER = 2;
export const QUIET_LONG = 38 * FPS, FIRST_LONG = 55 * FPS, BEAT = 66, LEAD = 90, TAIL = 100;
export const SWEEP_LONG = LEAD + 9 * BEAT + TAIL;
export const SPEED = 5.4 / FPS, REACH = 0.9, BLAST = 2.3, GRAB = 0.75, STUN = 80, HAND = 14, TRADES = 3;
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
    { name: 'Greedy', says: 'whoever carries the most, wherever they run' },
];
/** Strikes in each round, by how many play; and how many of the habits it draws them from. */
const STRIKES = [[], [1, 1, 2, 2, 2, 3, 3, 4], [1, 2, 2, 2, 3, 3, 4, 5], [1, 2, 3, 3, 4, 4, 5, 6], [1, 2, 3, 4, 4, 5, 6, 7]], KNOWS = [1, 2, 2, 3, 3, 4, 4, 4];

export const OPS = { NONE: 0, STAGE: 1, LAND: 2, CLEAR: 3, READY: 4, TRADE: 5 };
const playing = (state) => state.players.filter((p) => p.on).length;

// --- the state ------------------------------------------------------------------------

/** `seats`: for each of up to four, null or { team }. */
export function createState(seed, seats) {
    const state = {
        seed: (seed >>> 0) || 1, frame: 0, phase: QUIET, t: 0, long: FIRST_LONG, round: 1,
        /** Of every piece: -1 in the bag, 0-9 on that bench, 100 + p in p's hand. */
        where: new Array(PIECES).fill(-1),
        /** Of every bench: the frame it was last changed; and whether it still holds this sweep. */
        touched: BENCHES.map(() => 0),
        strikes: [], coins: [], alarm: 0, nextId: 1, events: [],
        warden: { x: 8, y: 0.4 },
        players: Array.from({ length: SEATS }, (_, i) => player(i, seats[i])),
    };
    // (One of drills, so that the first bell brings something.)
    for (let i = 0; i < LEAST[playing(state) || 1]; i++) layFresh(state, i === 0);
    for (const p of state.players) if (p.on) deal(state, p, DEAL[playing(state)]);
    announce(state);
    return state;
}

function player(i, seat) {
    return {
        i, on: !!seat, team: seat ? seat.team : 0, x: 7 + (i % 2) * 2, y: 3.8 + (i >> 1) * 1.4, tx: -1, ty: -1, aim: 0,
        /** The plan: [piece, from, to] of each; and the benches still to be run to while it is being landed. */
        plan: [], route: [], going: false, box: inbox(),
        /** Pieces of the hand to be given back at the end of the sweep for as many others. */
        trade: [],
        haul: 0, times: 2, bank: 0, stun: 0, ready: false, clean: true,
        did: { landed: 0, laid: 0, moved: 0, best: 0, blocked: 0, grabbed: 0, hit: 0, banked: 0, let: 0 },
    };
}

/** An even chance from the state's own seed: 0 to n - 1. */
function chance(state, n) {
    let x = state.seed;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    state.seed = x;
    return x % n;
}

export const onBench = (state, b) => { const ids = []; for (let id = 0; id < PIECES; id++) if (state.where[id] === b) ids.push(id); return sorted(ids); };
export const handOf = (state, p) => { const ids = []; for (let id = 0; id < PIECES; id++) if (state.where[id] === 100 + p) ids.push(id); return ids; };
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
    const empty = BENCHES.map((_, b) => b).filter((b) => !state.where.includes(b));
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

/** What a drill in a circuit of these pieces gives on its beat, before coils. */
export const worth = (ids) => ids.length;
const drills = (ids) => ids.filter((id) => kindOf(id) === DRILL).length * worth(ids);

/** The bench a habit goes for now, or -1 when there is nothing on any. */
export function targetOf(state, habit) {
    let best = -1, most = -1;
    if (habit === HUNTER) return -1;
    for (let b = 0; b < BENCHES.length; b++) {
        const ids = onBench(state, b);
        if (!ids.length) continue;
        const v = habit === LONGEST ? ids.length : habit === RICHEST ? drills(ids) : state.touched[b];
        if (v > most) { most = v; best = b; }
    }
    return best;
}
const richest = (state) => state.players.reduce((a, p) => (p.on && (!a || p.haul > a.haul) ? p : a), null);

/**
 * The strikes of the round that begins: each a beat and a habit, shown to all
 * from now on. The warden has read the benches: it comes on beats that no brace
 * holds as long as there are any, so what held it last time has to be remade.
 */
function announce(state) {
    const many = Math.min(7, STRIKES[playing(state) || 1][state.round - 1] + Math.floor(state.alarm / 3)), beats = [2, 3, 4, 5, 6, 7, 8, 9];
    const braced = new Set();
    for (let id = 0; id < PIECES; id++) if (kindOf(id) === BRACE && state.where[id] >= 0 && state.where[id] < 10) braced.add(numberOf(id));
    state.strikes = [];
    for (let i = 0; i < many; i++) {
        const open = beats.filter((n) => !braced.has(n)), from = open.length ? open : beats, beat = from[chance(state, from.length)];
        beats.splice(beats.indexOf(beat), 1);
        // (A heavy one, `need` 2, is held only by both braces of its number: the later and the more play, the more of them.)
        const heavy = chance(state, 9) < state.round + playing(state) - 3;
        state.strikes.push({ beat, need: heavy ? 2 : 1, habit: chance(state, KNOWS[state.round - 1]), target: -1, x: 0, y: 0, locked: false, braced: false, lured: false, done: false });
    }
    state.strikes.sort((a, b) => a.beat - b.beat);
}

/**
 * Where strike `s` falls, `x`, `y` and the bench there (-1: it is after a
 * runner), and whether it is held, by what lies on the benches now. Lures on its beat draw it to themselves, a brace on its beat holds it.
 */
export function foresee(state, s) {
    let target = targetOf(state, s.habit), lured = false, braces = 0;
    for (let id = 0; id < PIECES; id++) {
        const b = state.where[id];
        if (b < 0 || b > 9 || numberOf(id) !== s.beat) continue;
        if (kindOf(id) === LURE && !lured) { target = b; lured = true; }
        if (kindOf(id) === BRACE) braces++;
    }
    const braced = braces >= s.need;
    const after = target < 0 && s.habit === HUNTER ? richest(state) : null, [x, y] = target >= 0 ? BENCHES[target] : after ? [after.x, after.y] : [-9, -9];
    return { target, x, y, lured, braced };
}

/** What a held strike throws out. */
const thanks = (state, s) => (6 + 2 * state.round) * s.need;

/**
 * What the coming sweep brings if nothing is changed any more: { coins, by:
 * [of each beat], falls: [{ beat, target, held, lost }] }. `where` may be another
 * than the state's, for a plan that is not landed.
 */
export function forecast(state, where = state.where) {
    const now = { ...state, where: [...where] }, by = new Array(10).fill(0), falls = [];
    let coins = 0;
    for (let n = 1; n <= 9; n++) {
        const live = [];
        for (let id = 0; id < PIECES; id++) { const b = now.where[id]; if (b >= 0 && b < 10 && numberOf(id) === n) live.push(id); }
        const coils = live.filter((id) => kindOf(id) === COIL).length;
        for (const id of live) if (kindOf(id) === DRILL) by[n] += worth(onBench(now, now.where[id])) * (1 + coils);
        for (const s of state.strikes) if (s.beat === n) {
            const { target, braced: held } = foresee(now, s);
            let lost = 0;
            if (held) by[n] += thanks(state, s);
            else if (target >= 0) for (const id of onBench(now, target)) { now.where[id] = -1; lost++; }
            falls.push({ beat: n, target, held, lost });
        }
        coins += by[n];
    }
    return { coins, by, falls, left: now.where };
}

// --- plans ----------------------------------------------------------------------------------

/** What the benches would hold once p's plan is landed: { benches: Map(b -> ids), missing: [piece], ok }. */
export function preview(state, p) {
    const touched = new Map(), missing = [], read = (b) => { if (!touched.has(b)) touched.set(b, onBench(state, b)); return touched.get(b); };
    for (const [id, from, to] of p.plan) {
        if (state.where[id] !== from) { missing.push(id); continue; }
        if (from < 100) touched.set(from, read(from).filter((x) => x !== id));
        read(to).push(id);
    }
    let ok = p.plan.length > 0 && !missing.length;
    for (const [b, ids] of touched) { touched.set(b, sorted(ids)); if (ids.length && !isCircuit(ids)) ok = false; }
    return { benches: touched, missing, ok };
}

function stage(state, p, id, to) {
    if (id >= PIECES) return;
    const at = p.plan.findIndex((m) => m[0] === id), from = at >= 0 && p.plan[at][1] === state.where[id] ? p.plan[at][1] : state.where[id];
    if (at >= 0) p.plan.splice(at, 1);
    p.going = false; p.route = [];
    p.trade = p.trade.filter((x) => x !== id);
    // (A piece goes from one's own hand or from any bench; put back where it is, it is out of the plan.)
    if (to >= BENCHES.length || from === to || (from !== 100 + p.i && (from < 0 || from >= BENCHES.length))) return;
    p.plan.push([id, from, to]);
}

/** The benches the plan touches, the nearest first and from each the next. */
function routeOf(p) {
    const left = new Set(p.plan.flatMap(([, from, to]) => (from < 100 ? [from, to] : [to]))), route = [];
    let { x, y } = p;
    while (left.size) {
        let best = -1, d = 1e9;
        for (const b of left) { const e = (BENCHES[b][0] - x) ** 2 + (BENCHES[b][1] - y) ** 2; if (e < d) { d = e; best = b; } }
        left.delete(best); route.push(best); [x, y] = BENCHES[best];
    }
    return route;
}

function land(state, p) {
    const { ok, benches } = preview(state, p);
    p.going = false; p.route = [];
    if (!ok) { say(state, 'refused', { p: p.i }); return; }
    let laid = 0, moved = 0;
    for (const [id, from, to] of p.plan) { state.where[id] = to; if (from >= 100) laid++; else moved++; }
    for (const b of benches.keys()) state.touched[b] = state.frame;
    p.did.landed++; p.did.laid += laid; p.did.moved += moved; p.did.best = Math.max(p.did.best, moved);
    say(state, 'landed', { p: p.i, benches: [...benches.keys()], laid, moved });
    p.plan = [];
    for (const o of state.players) if (o !== p) o.plan = o.plan.filter(([id, from]) => from < 100 || state.where[id] === from);
}

// --- a frame ------------------------------------------------------------------------------------

/**
 * An input is lib/together's commands.js's: in its held bits where the runner is
 * to go, in 32nds of the room across and 31sts down (0 is "as before"), and
 * commands of [op, piece, bench].
 */
export const aimAt = (x, y) => 1 + Math.max(0, Math.min(31, Math.floor(x / WIDE * 32))) + 32 * Math.max(0, Math.min(30, Math.floor(y / DEEP * 31)));
const aimX = (aim) => (((aim - 1) & 31) + 0.5) * WIDE / 32, aimY = (aim) => (((aim - 1) >> 5) + 0.5) * DEEP / 31;

export function tick(state, inputs) {
    if (state.phase === OVER) return;
    state.frame++; state.t++;
    for (const p of state.players) if (p.on) act(state, p, inputs[p.i] | 0);
    if (state.phase === SWEEP) sweep(state);
    else {
        const people = state.players.filter((p) => p.on);
        // (Whoever is ready says so; when all are, the bell is near.)
        if (people.every((p) => p.ready) && state.long - state.t > 3 * FPS) state.long = state.t + 3 * FPS;
        walkWarden(state, state.strikes[0]);
        if (state.t >= state.long) ring(state);
    }
}

function act(state, p, input) {
    const { held: aim, command } = take(p.box, input);
    if (command) {
        const [op, piece = 0, bench = 0] = command;
        if (op === OPS.STAGE) stage(state, p, piece, bench);
        if (op === OPS.CLEAR) { p.plan = []; p.going = false; p.route = []; }
        if (op === OPS.READY) p.ready = !p.ready;
        if (op === OPS.TRADE && state.where[piece] === 100 + p.i) {
            if (p.trade.includes(piece)) p.trade = p.trade.filter((id) => id !== piece);
            else if (p.trade.length < TRADES) { p.trade.push(piece); p.plan = p.plan.filter((m) => m[0] !== piece); }
        }
        if (op === OPS.LAND && preview(state, p).ok) { p.route = routeOf(p); p.going = true; p.tx = -1; }
    }
    // A new place to go to comes before a plan that is being landed: one can always run.
    if (aim && aim !== p.aim) { p.tx = aimX(aim); p.ty = aimY(aim); p.going = false; p.route = []; }
    p.aim = aim;
    if (p.stun > 0) { p.stun--; return; }
    if (p.going) {
        const [x, y] = BENCHES[p.route[0]];
        if (!toward(p, x, y, REACH)) return;
        p.route.shift();
        if (!p.route.length) land(state, p);
    } else if (p.tx >= 0 && toward(p, p.tx, p.ty, 0.05)) p.tx = -1;
}

/** One step towards (x, y); true once within `near`. */
function toward(o, x, y, near, speed = SPEED) {
    const dx = x - o.x, dy = y - o.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d <= near) return true;
    const k = Math.min(1, speed / d);
    o.x += dx * k; o.y += dy * k;
    return false;
}

const wardenPlace = ([x, y]) => [x, y + (y < 4 ? -1.1 : 1.1)];
function walkWarden(state, s) {
    if (!s) return;
    const { x, y } = s.locked ? s : foresee(state, s);
    if (x >= 0) toward(state.warden, ...wardenPlace([x, y]), 0.1, state.phase === SWEEP ? 0.14 : 0.03);
}

/** The bell. Whoever stands at the way out has what they carry put away, as many times over as they have dared. */
function ring(state) {
    state.phase = SWEEP; state.t = 0;
    for (const p of state.players) {
        if (!p.on) continue;
        p.ready = false; p.clean = true;
        if ((p.x - EXIT[0]) ** 2 + (p.y - EXIT[1]) ** 2 < EXIT_R ** 2) bank(state, p);
    }
    say(state, 'bell');
}

/** `times` counts halves: 2 is once, 3 is one and a half times. */
function bank(state, p) {
    if (!p.haul) return;
    const v = Math.floor(p.haul * p.times / 2);
    p.bank += v; p.did.banked = Math.max(p.did.banked, v);
    say(state, 'banked', { p: p.i, v });
    p.haul = 0; p.times = 2;
}

function sweep(state) {
    const at = state.t - LEAD, beat = Math.floor(at / BEAT) + 1;
    // A strike is settled a beat before it falls, so that one sees where.
    for (const s of state.strikes) if (!s.locked && state.t >= LEAD + (s.beat - 2) * BEAT) { Object.assign(s, foresee(state, s)); s.locked = true; say(state, 'aims', { b: s.target, x: s.x, y: s.y, beat: s.beat }); }
    walkWarden(state, state.strikes.find((s) => !s.done));
    if (at >= 0 && at % BEAT === 0 && beat <= 9) onBeat(state, beat);
    for (const c of state.coins) c.left--;
    state.coins = state.coins.filter((c) => c.left > 0);
    for (const p of state.players) {
        if (!p.on || p.stun) continue;
        for (const c of state.coins) if (c.left && (c.x - p.x) ** 2 + (c.y - p.y) ** 2 < GRAB ** 2) { p.haul += c.v; p.did.grabbed += c.v; c.left = 0; say(state, 'grab', { p: p.i, v: c.v, x: c.x, y: c.y }); }
    }
    state.coins = state.coins.filter((c) => c.left > 0);
    if (state.t >= SWEEP_LONG) endRound(state);
}

function onBeat(state, n) {
    const live = [];
    let coils = 0;
    for (let id = 0; id < PIECES; id++) { const b = state.where[id]; if (b >= 0 && b < 10 && numberOf(id) === n) { live.push([id, b]); if (kindOf(id) === COIL) coils++; } }
    if (live.length) say(state, 'fire', { n, ids: live.map(([id]) => id) });
    for (const [id, b] of live) if (kindOf(id) === DRILL) throwCoins(state, b, worth(onBench(state, b)) * (1 + coils));
    // (What goes off on the very beat of the strike has gone off.)
    for (const s of state.strikes) if (s.beat === n && !s.done) strike(state, s, live);
}

function throwCoins(state, b, v) {
    const [x, y] = BENCHES[b], many = Math.min(4, 1 + Math.floor(v / 5));
    for (let i = 0; i < many; i++) {
        const dx = (chance(state, 41) - 20) / 10, dy = (y < 4 ? 1 : y > 5 ? -1 : chance(state, 2) ? 1 : -1) * (0.9 + chance(state, 9) / 10);
        state.coins.push({ id: state.nextId++, x: Math.max(0.5, Math.min(WIDE - 0.5, x + dx)), y: Math.max(0.5, Math.min(DEEP - 0.5, y + dy)), v: Math.floor(v / many) + (i < v % many ? 1 : 0), left: 4 * FPS });
    }
}

function strike(state, s, live) {
    s.done = true;
    if (s.x < 0) return;
    if (live.filter(([id]) => kindOf(id) === BRACE).length >= s.need) {
        const [, b] = live.find(([id]) => kindOf(id) === BRACE), v = thanks(state, s);
        throwCoins(state, b, v);
        for (const p of state.players) if (p.on) p.did.blocked++;
        say(state, 'held', { b: s.target, x: s.x, y: s.y, by: b, beat: s.beat });
        return;
    }
    const ids = s.target >= 0 ? onBench(state, s.target) : [], { x, y } = s, spent = ids.filter((id) => numberOf(id) <= s.beat).length;
    for (const id of ids) state.where[id] = -1;
    // Gold that lies under the blow is crushed.
    let crushed = 0;
    for (const c of state.coins) if ((c.x - x) ** 2 + (c.y - y) ** 2 < BLAST ** 2) { crushed += c.v; c.left = 0; }
    say(state, 'struck', { b: s.target, x, y, ids, spent, crushed });
    for (const p of state.players) {
        if (!p.on || (p.x - x) ** 2 + (p.y - y) ** 2 > BLAST ** 2) continue;
        p.stun = STUN; p.clean = false; p.times = 2; p.did.hit++; p.going = false; p.route = []; p.tx = -1;
        state.alarm++;
        say(state, 'hit', { p: p.i });
    }
}

function endRound(state) {
    for (const p of state.players) if (p.on && p.clean && p.haul) p.times = Math.min(8, p.times + 1);
    if (state.round >= ROUNDS) {
        for (const p of state.players) if (p.on) bank(state, p);
        state.phase = OVER; say(state, 'over');
        return;
    }
    state.round++; state.phase = QUIET; state.t = 0; state.long = QUIET_LONG; state.coins = [];
    while (new Set(state.where.filter((w) => w >= 0 && w < 10)).size < LEAST[playing(state) || 1]) { const was = state.seed; layFresh(state); if (state.seed === was) break; }
    for (const p of state.players) if (p.on) {
        const back = p.trade.filter((id) => state.where[id] === 100 + p.i);
        // (What is given back goes into the bag after the new ones are out of it.)
        for (const id of back) state.where[id] = -2;
        deal(state, p, back.length + DRAW[playing(state)]);
        for (const id of back) state.where[id] = -1;
        p.trade = [];
    }
    announce(state);
    say(state, 'quiet');
}

/** Somebody comes: as strong as the rest from now on. Between ticks, by the host. */
export function join(state, i, team = 0) {
    const others = state.players.filter((p) => p.on), p = state.players[i] = { ...player(i, { team }), box: state.players[i].box };
    p.times = others.length ? Math.min(...others.map((o) => o.times)) : 2;
    deal(state, p, DEAL[playing(state)]);
}

/** Somebody goes: what they carry is put away for them, and their pieces go back into the bag. */
export function leave(state, i) {
    const p = state.players[i];
    bank(state, p);
    for (const id of handOf(state, i)) state.where[id] = -1;
    p.on = false; p.plan = []; p.route = []; p.going = false;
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
