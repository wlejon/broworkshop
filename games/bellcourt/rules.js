// rules.js — Bellcourt, all of it but the page: a run is nine courts, a court is
// as many bells as it takes, and between two bells people do as they like for as
// long as they like.
//
// The phases: PLAY (people act, undo, say done), MATES (the computer's partners
// act after them), BELL (the masks strike one after another), MOVE (those left
// take new places and new ones come), DOORS (which court next), OVER.
import { WIDE, DEEP, MASKS, BOONS, PIKE, FAN, SLING, RAM, RINGER, DRUM, TWICE, WHEEL, TIDE, free, strike, advance, act, walk, copy, ring, stands } from "./court.js";
import { choose } from "./partner.js";

export const PLAY = 0, MATES = 1, BELL = 2, MOVE = 3, DOORS = 4, OVER = 5;
export const COURTS = 9, SEATS = 4, STEPS = 3, DEEDS = 2, TIRED = 8, STRIKE_LONG = 42, MATE_LONG = 34, GREAT_PAYS = 100;
export const OPS = { WALK: 1, DEED: 2, UNDO: 3, DONE: 4, DOOR: 5, ROLE: 6, RUN: 7 };
/** Where people begin, and the lanterns stand. */
const PLACES = [[3, 3], [5, 3], [4, 2], [4, 4]], LAMPS = [[2, 1], [6, 1], [2, 5], [6, 5]];
/** Masks known in each court. */
const KNOWN = [[PIKE, FAN], [PIKE, FAN, SLING], [PIKE, SLING, FAN], [PIKE, FAN, RAM], [RAM, SLING, RINGER, PIKE], [FAN, RINGER, SLING, RAM], [PIKE, DRUM, RAM, FAN], [RINGER, DRUM, SLING, RAM, PIKE], [PIKE, FAN, SLING, RAM, RINGER, DRUM]];
const GREAT = { 3: TWICE, 6: WHEEL, 9: TIDE };
/** By how many play: what each has more to do with, and what hearts a great mask has more. */
const EXTRA = [0, 2, 1, 0, 0], GRAND = [0, -2, 2, 4, 6];
const NAMES = ['Ilse', 'Corin', 'Maud', 'Piet'];

/** An even chance from the state's own seed: 0 to n - 1. */
function chance(s, n) {
    let x = s.seed;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    s.seed = x;
    return x % n;
}
const say = (s, what, more) => { s.events.push({ ...more, what, id: s.nextId++ }); if (s.events.length > 60) s.events.shift(); };
export const present = (s) => s.players.filter((p) => p.on);
export const people = (s) => s.players.filter((p) => p.on && !p.computer);

export function createState(seed, seats = [], { partners = 0, wit = 60, runs = 0 } = {}) {
    const s = {
        seed: seed >>> 0 || 1, frame: 0, t: 0, phase: PLAY, runs, partners, wit,
        court: 0, bell: 0, masks: [], lamps: LAMPS.map(([x, y]) => ({ x, y, lit: true })), boons: [], fell: 0,
        /** Masks still to come, and where the next ones will stand: [{ kind, x, y }]. */
        reserve: [], coming: [], worth: 1, thorn: null,
        points: 0, best: 0, doors: [], back: [], queue: [], nextMask: 1, nextId: 1, events: [], log: [],
        players: Array.from({ length: SEATS }, (_, i) => player(i, seats[i])),
    };
    openCourt(s);
    return s;
}
function player(i, seat) {
    return { i, on: !!seat, name: seat?.name || '', computer: !!seat?.computer, role: seat?.role ?? i, x: -1, y: -1, steps: 0, deeds: 0, reels: false, done: false, saw: 0, door: -1, fresh: false, wants: -1, book: seat?.book || null, did: { deeds: 0, felled: 0, reeled: 0 } };
}
function place(s, p) {
    const far = ([x, y]) => (x - PLACES[p.i][0]) ** 2 + (y - PLACES[p.i][1]) ** 2, all = [];
    for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) all.push([x, y]);
    p.x = p.y = -1;
    [p.x, p.y] = all.filter(([x, y]) => free(s, x, y)).sort((a, b) => far(a) - far(b))[0];
}

// --- courts ------------------------------------------------------------------------------------

function openCourt(s) {
    const n = Math.max(1, present(s).length), door = s.thorn || {}, known = KNOWN[Math.min(s.court, COURTS - 1)];
    s.court++; s.bell = 0; s.masks = []; s.coming = []; s.fell = 0;
    const first = 2 + Math.floor((n * 3 - 2 + s.court) / 4) + (door.more ? 1 : 0), later = Math.floor((n * 2 - 1 + s.court) / 2) + (door.more ? 1 : 0);
    s.reserve = Array.from({ length: later }, () => known[chance(s, known.length)]);
    for (const p of s.players) if (p.on) { p.x = p.y = -1; }
    for (const p of present(s)) place(s, p);
    const start = Array.from({ length: first }, () => known[chance(s, known.length)]);
    /** The kind of the great mask that stands here still, or 0. */
    s.great = GREAT[s.court] || 0;
    if (s.great) start[0] = s.great;
    for (const kind of start) { const at = edge(s); if (at) arrive(s, { kind, ...at }); }
    settle(s);
    begin(s, true);
}
/** A free square at the edge of the court. */
function edge(s) {
    const all = [];
    for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) if ((!x || !y || x === WIDE - 1 || y === DEEP - 1) && free(s, x, y) && !s.coming.some((c) => c.x === x && c.y === y)) all.push([x, y]);
    if (!all.length) return null;
    const [x, y] = all[chance(s, all.length)];
    return { x, y };
}
function arrive(s, { kind, x, y }) {
    const hp = MASKS[kind].hp + (s.thorn?.tough ? 1 : 0) + (MASKS[kind].great ? GRAND[present(s).length] : 0);
    s.masks.push({ id: s.nextMask++, kind, x, y, face: 0, hp, most: hp });
}
/** Every mask takes its place, in the order in which it will strike. */
function settle(s) {
    const aimed = new Set();
    for (const m of s.masks) advance(s, m, aimed);
}
function begin(s, first = false) {
    s.phase = PLAY; s.t = 0; s.bell++; s.back = []; s.fell = 0;
    s.luck = chance(s, 1 << 30);
    for (const p of present(s)) {
        // (Fewer people have more to do each: alone one has twice as much.)
        p.steps = STEPS + (s.boons.includes('legs') ? 1 : 0) + EXTRA[present(s).length];
        p.deeds = DEEDS + EXTRA[present(s).length] +(first && s.boons.includes('third') ? 1 : 0) - (p.reels ? 1 : 0);
        p.reels = false; p.done = false;
        if (p.wants >= 0) take(s, p, p.wants);
        p.fresh = false;
    }
    // Where the next ones will stand is shown a bell before.
    const many = Math.min(s.reserve.length, Math.max(1, Math.ceil(present(s).length / 2)));
    s.coming = [];
    for (let k = 0; k < many; k++) { const at = edge(s); if (at) s.coming.push({ kind: s.reserve[k], ...at }); }
    say(s, 'turn');
}

// --- what people say -----------------------------------------------------------------------------

const picture = (s) => ({ masks: s.masks.map((m) => ({ ...m })), players: s.players.map((p) => [p.x, p.y, p.steps, p.deeds]), fell: s.fell });
export function order(s, p, [op, a = 0, b = 0, c = 1, d = 0]) {
    if (op === OPS.ROLE) {
        // At the first bell of a court, or by whoever has just come; else it waits for the next bell.
        if (a > 3) return;
        if (s.phase === PLAY && (s.bell === 1 || p.fresh) && !s.back.some((o) => o.by === p.i)) take(s, p, a); else if (p.fresh) p.wants = a;
        return;
    }
    if (op === OPS.DOOR) { if (s.phase === DOORS && a < s.doors.length) p.door = p.door === a ? -1 : a; return; }
    if (s.phase !== PLAY) return;
    if (op === OPS.DONE) {
        p.done = !p.done;
        const all = people(s);
        if (!p.done || all.length < 2) return;
        // Whoever rang when more lanterns would have held is asked again: they have agreed to something else.
        p.saw = outlook(s);
        if (all.every((o) => o.done)) for (const o of all) if (o !== p && o.saw > p.saw) { o.done = false; say(s, 'again', { p: o.i, fewer: o.saw - p.saw }); }
        return;
    }
    if (op === OPS.UNDO) {
        // One takes back one's own last thing, as long as nobody has done anything since.
        const last = s.back.at(-1);
        if (!last) return;
        if (last.by !== p.i) { if (!stepBack(s, p)) say(s, 'late', { p: p.i, by: last.by }); return; }
        s.back.pop();
        s.masks = last.was.masks; s.fell = last.was.fell;
        last.was.players.forEach(([x, y, steps, deeds], i) => { if (s.players[i].on) Object.assign(s.players[i], { x, y, steps, deeds }); });
        p.done = false; say(s, 'undone', { p: p.i });
        return;
    }
    // Said of a mask as one saw it: if somebody has moved it meanwhile nothing is done, and nothing is used up.
    // (With a walk goes the mask one walks to.)
    const [id, saw] = op === OPS.WALK ? [c, d] : [b, d];
    if (saw && !s.masks.some((m) => m.id === id && stands(m) === saw)) { if (op === OPS.DEED) say(s, 'moved', { p: p.i, mask: id }); return; }
    const was = picture(s);
    if (doIt(s, p, [op, a, b, c])) { s.back.push({ by: p.i, was, walk: op === OPS.WALK }); p.done = false; }
}
/** A walk can be taken back although others have done something since, as long as nothing has come to where one stood. */
export function stepBack(s, p, only = false) {
    const k = s.back.findLastIndex((o) => o.by === p.i), last = s.back[k];
    if (!last || !last.walk) return false;
    const [x, y, steps, deeds] = last.was.players[p.i], since = s.back.slice(k + 1);
    if (!free(s, x, y) || since.some(({ was }) => was.masks.some((m) => m.x === x && m.y === y) || was.players.some((q, i) => i !== p.i && q[0] === x && q[1] === y))) return false;
    if (only) return true;
    s.back.splice(k, 1);
    for (const { was } of since) was.players[p.i] = [x, y, steps, deeds];
    Object.assign(p, { x, y, steps, deeds, done: false });
    say(s, 'undone', { p: p.i });
    return true;
}
/** p takes on role r, if no other person has it. A partner who had it gets p's. */
function take(s, p, r) {
    const other = present(s).find((o) => o !== p && o.role === r);
    p.wants = -1;
    if (other && !other.computer) { say(s, 'has', { p: p.i, by: other.i, role: r }); return; }
    if (other) other.role = p.role;
    p.role = r;
}
function doIt(s, p, [op, a, b, c]) {
    const log = [], before = s.fell;
    if (op === OPS.WALK) return walk(s, p, a, b);
    if (op !== OPS.DEED || !act(s, p, a, b, c, log)) return false;
    p.did.deeds++; p.did.felled += s.fell - before;
    say(s, 'deed', { p: p.i, deed: a, mask: b });
    for (const e of log) say(s, e.what, { ...e, id: undefined, mask: e.id });
    return true;
}

// --- a frame ----------------------------------------------------------------------------------------

export function tick(s) {
    s.frame++; s.t++;
    if (s.phase === PLAY && s.t > 10 && people(s).length && people(s).every((p) => p.done)) { s.phase = MATES; s.t = 0; s.back = []; }
    // Before an empty court nobody has to say so: there is nothing to be done.
    if (s.phase === PLAY && !s.masks.length && s.t > 90) { s.phase = MATES; s.t = 0; s.back = []; }
    // (With nobody but the computer at the table, for tests, it plays on.)
    if (s.phase === PLAY && !people(s).length && present(s).length) { s.phase = MATES; s.t = 0; }
    if (s.phase === MATES) mates(s);
    else if (s.phase === BELL) bell(s);
    else if (s.phase === MOVE) { if (s.t >= 40) after(s); } else if (s.phase === DOORS) doors(s);
}
/**
 * What partner p would do as court c stands. What it overlooks at this bell is
 * settled when the bell begins (`luck`), so the same court gives the same answer:
 * what a page shows of it beforehand is what will happen.
 */
export const plan = (c, p, wit, luck) => { const own = { seed: (luck ^ (p.i + 1) * 2654435761) >>> 0 || 1 }; return choose(c, p, wit / 100, (n) => chance(own, n)); };
/** How many lanterns will be lit after the bell as things stand, once the partners have done what they will do. */
function outlook(s) {
    const c = copy(s);
    for (const { i } of s.players.filter((o) => o.on && o.computer)) for (const [op, a, b, turn] of plan(c, c.players[i], s.wit, s.luck)) { if (op === OPS.WALK) walk(c, c.players[i], a, b); else act(c, c.players[i], a, b, turn); }
    return ring(c).court.lamps.filter((l) => l.lit).length;
}
/** One after another the partners do what they have thought of. */
function mates(s) {
    if (s.t % MATE_LONG !== 1) return;
    if (s.queue.length) { const { i, say: words } = s.queue.shift(); if (s.players[i].on) doIt(s, s.players[i], words); return; }
    const p = s.players.find((o) => o.on && o.computer && !o.done);
    if (p) { p.done = true; s.queue = plan(s, p, s.wit, s.luck).map((words) => ({ i: p.i, say: words })); return; }
    s.phase = BELL; s.t = 0; s.log = [];
    s.queue = s.masks.map((m) => m.id);
    say(s, 'bell');
}
function bell(s) {
    if (s.t % STRIKE_LONG !== 20) return;
    let m = null;
    while (s.queue.length && !m) { const id = s.queue.shift(); m = s.masks.find((o) => o.id === id && o.kind !== DRUM); }
    if (m) { for (const e of strike(s, m)) say(s, e.what, { ...e, id: undefined, mask: e.id }); return; }
    // The bell has rung out. Many felled at once are worth far more than one by one, and a great one a hundred more.
    const n = s.fell, great = s.great && !s.masks.some((o) => MASKS[o.kind].great) ? GREAT_PAYS * s.worth : 0, got = n * n * 10 * s.worth;
    s.points += got + great; s.best = Math.max(s.best, n);
    if (n) say(s, 'sum', { n, got: got + great, great: great ? s.great : 0 });
    // With the great one down the others run, and the court is won.
    if (great) { if (s.masks.length) say(s, 'flees', { x: s.masks[0].x, y: s.masks[0].y, mask: s.masks[0].id, all: true }); s.great = 0; s.masks = []; s.reserve = []; s.coming = []; }
    for (const p of present(s)) if (p.reels) p.did.reeled++;
    if (!s.lamps.some((l) => l.lit)) { end(s, false); return; }
    // From the eighth bell on the masks tire, a heart at every bell. (Nobody has felled those.)
    if (s.bell >= TIRED) { for (const m of s.masks) m.hp--; const gone = s.masks.filter((m) => m.hp <= 0); s.masks = s.masks.filter((m) => m.hp > 0); say(s, 'tire', { masks: gone.map((m) => m.id) }); }
    // A great mask calls others for as long as it stands, against one or two people only at every second bell.
    // A last one that is not great runs: nobody is left to strike it.
    if (s.masks.some((m) => MASKS[m.kind].great)) { if (!s.coming.length && (present(s).length > 2 || s.bell % 2 === 0)) { const at = edge(s); if (at) s.coming.push({ kind: KNOWN[s.court - 1][0], ...at }); } } else if (!s.reserve.length && s.masks.length === 1) { say(s, 'flees', { mask: s.masks[0].id, x: s.masks[0].x, y: s.masks[0].y }); s.masks = []; }
    // New ones come in, and all take their places.
    const come = s.coming.map((c) => ({ ...c }));
    s.reserve.splice(0, come.length); s.coming = [];
    for (const c of come) { const at = free(s, c.x, c.y) ? c : edge(s); if (at) arrive(s, { kind: c.kind, x: at.x, y: at.y }); }
    settle(s);
    s.phase = MOVE; s.t = 0;
}
function after(s) {
    if (s.masks.length || s.reserve.length) { begin(s); return; }
    // The court is clear: what is lit counts, and one lantern is lit again.
    const lit = s.lamps.filter((l) => l.lit).length, got = lit * 25 * s.worth;
    s.points += got;
    say(s, 'clear', { lit, got });
    if (s.court >= COURTS) { end(s, true); return; }
    /** How the court ended, for the page before the doors. */
    s.ended = { lit, got, again: lit < s.lamps.length };
    light(s, 1);
    s.phase = DOORS; s.t = 0;
    const left = BOONS.filter((b) => b.id !== 'oil' && !s.boons.includes(b.id)).map((b) => b.id), draw = () => (left.length ? left.splice(chance(s, left.length), 1)[0] : 'oil');
    // A quiet door, one that pays double, and one that pays treble.
    s.doors = [{ boon: 'oil', worth: 1 }, { boon: draw(), worth: 2, more: true }, { boon: draw(), worth: 3, more: true, tough: true }];
    for (const p of s.players) p.door = -1;
}
function light(s, n) { for (const l of s.lamps) if (!l.lit && n > 0) { l.lit = true; n--; } }
/** Everybody points at a door; when all people do, the one most point at opens. */
function doors(s) {
    const who = people(s);
    if (s.t < 30 || (who.length && who.some((p) => p.door < 0))) return;
    const votes = s.doors.map((_, k) => who.filter((p) => p.door === k).length), most = Math.max(...votes), tied = votes.map((v, k) => (v === most ? k : -1)).filter((k) => k >= 0);
    // (Of doors with as many, chance takes one. The computer alone: the quiet one when lanterns are out.)
    const lit = s.lamps.filter((l) => l.lit).length, k = who.length ? tied[chance(s, tied.length)] : lit < 3 ? 0 : 1, door = s.doors[k];
    if (door.boon === 'oil') light(s, 2); else s.boons.push(door.boon);
    s.thorn = door; s.worth = door.worth;
    say(s, 'door', { k });
    openCourt(s);
}
function end(s, won) {
    s.phase = OVER; s.won = won;
    if (won) s.points += 100 * s.lamps.filter((l) => l.lit).length;
    const n = present(s).length;
    for (const p of people(s)) {
        const b = p.book ??= { runs: 0, won: 0, best: {}, chain: 0, courts: 0, felled: 0 };
        p.before = b.best[n] || 0;
        b.runs++; b.won += won ? 1 : 0; b.best[n] = Math.max(p.before, s.points); b.chain = Math.max(b.chain, s.best); b.courts = Math.max(b.courts, won ? COURTS : s.court - 1);
    }
    say(s, 'over', { won });
}

// --- coming and going -------------------------------------------------------------------------------

export function sit(s, i, { name = '', computer = false, book = null, role } = {}) {
    const was = s.players[i];
    if (was.on) { Object.assign(was, { name, computer, book, done: false, fresh: !computer, next: null }); return; }
    // (A role nobody has yet, if there is one.)
    const held = present(s).map((o) => o.role), open = role ?? [i, 0, 1, 2, 3].find((r) => !held.includes(r)) ?? i;
    const p = s.players[i] = player(i, { name, computer, book, role: open });
    p.fresh = !computer;
    p.x = p.y = -1; place(s, p);
    // (What was done before they came cannot be taken back: they were not there then.)
    s.back = [];
    if (s.phase === PLAY) { p.steps = STEPS + EXTRA[present(s).length]; p.deeds = DEEDS + EXTRA[present(s).length]; }
}
export function leave(s, i) { s.back = []; s.players[i].on = false; s.players[i].x = s.players[i].y = -1; }
/** A new run with the same people and as many partners as they want. */
export function newRun(s, partners, wit) {
    const seats = s.players.map((p) => (p.on && !p.computer ? { name: p.name, role: p.role, book: p.book } : null)), taken = new Set(seats.filter(Boolean).map((p) => p.role));
    let left = Math.min(partners, SEATS - seats.filter(Boolean).length);
    for (let i = 0; i < SEATS && left > 0; i++) if (!seats[i]) { const role = [0, 1, 2, 3].find((r) => !taken.has(r)) ?? i; taken.add(role); seats[i] = { name: NAMES[i], computer: true, role }; left--; }
    Object.assign(s, createState(s.seed ^ (s.frame + 1) * 2654435761, seats, { partners, wit, runs: s.runs + 1 }));
}
export const NAME_OF = (i) => NAMES[i];

/** What is wrong with a state, in words; '' when nothing is. */
export function faults(s) {
    const seen = new Set();
    for (const o of [...s.masks, ...s.lamps, ...present(s)]) { const k = o.y * WIDE + o.x; if (o.x < 0 || o.y < 0 || o.x >= WIDE || o.y >= DEEP) return 'something is off the court'; if (seen.has(k)) return `two things at ${o.x},${o.y}`; seen.add(k); }
    if (s.masks.some((m) => m.hp <= 0)) return 'a mask without hearts';
    if (present(s).some((p) => p.steps < 0 || p.deeds < 0)) return 'somebody did more than they could';
    return '';
}
export { copy };
