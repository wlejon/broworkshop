// rules.js — Bellcourt, all of it but the page: a run is nine courts, a court is
// as many bells as it takes, and between two bells people do as they like for as
// long as they like.
//
// The phases: PLAY (people act, undo, say done), MATES (the computer's partners
// act after them), BELL (the masks strike one after another), MOVE (those left
// take new places and new ones come), DOORS (which court next), OVER.
import { WIDE, DEEP, MASKS, BOONS, PIKE, FAN, SLING, RAM, RINGER, DRUM, TWICE, WHEEL, TIDE, PULL, free, strike, advance, act, walk, copy, ring, stands, half } from "./court.js";
import { choose, search } from "./partner.js";
import { played } from "/lib/together/still.js";
import { tally, CHANCE } from "/lib/together/votes.js";

export const PLAY = 0, MATES = 1, BELL = 2, MOVE = 3, DOORS = 4, OVER = 5;
export const COURTS = 9, SEATS = 4, STEPS = 3, DEEDS = 2, STRIKE_LONG = 42, MATE_LONG = 34, GREAT_PAYS = 100, /* Whoever fells a mask that ran from the other court, and the others for each lantern it puts out. */ STRAY_PAYS = 20, LOOT = 50, /* And when nobody there has felled it by the end. */ THROUGH = 25, PURSE = 100, /* A lantern that burns when a court is clear, and one at the end of the last. */ LIT_PAYS = 25, LAST_PAYS = 100;
/** What n felled at one bell bring, `struck` of them by other masks and not by hand: that is the art of it, and pays for itself. */
export const STRUCK_PAYS = 20, pays = (n, struck) => n * n * 10 + struck * STRUCK_PAYS;
/** Gifts that are for once: they are not carried through the run. */
const ONCE = ['oil', 'purse'];
export const OPS = { WALK: 1, DEED: 2, UNDO: 3, DONE: 4, DOOR: 5, ROLE: 6, RUN: 7, TAKE: 8, ASK: 9, SEND: 10 };
/** Where people begin, and the lanterns stand. */
const PLACES = [[3, 3], [5, 3], [4, 2], [4, 4]], LAMPS = [[2, 1], [6, 1], [2, 5], [6, 5]];
/** Masks known in each court. */
const KNOWN = [[PIKE, FAN], [PIKE, FAN, SLING], [PIKE, SLING, FAN], [PIKE, FAN, RAM], [RAM, SLING, RINGER, PIKE], [FAN, RINGER, SLING, RAM], [PIKE, DRUM, RAM, FAN], [RINGER, DRUM, SLING, RAM, PIKE], [PIKE, FAN, SLING, RAM, RINGER, DRUM]];
const GREAT = { 3: TWICE, 6: WHEEL, 9: TIDE };
/** The great mask of a court, or 0. */
export const greatOf = (court) => GREAT[court] || 0;
/** From which bell on the masks of a court tire. */
export const TIRED = 6;
/** So many run at this bell when they are the last. */
export const runners = (s) => (s.bell >= TIRED ? 2 : 1);
/** By how many play: what each has more to do with, and what hearts a great mask has more. */
const EXTRA = [0, 2, 1, 0, 0], GRAND = [0, -3, 2, 4, 6];
export const NAMES = ['Ilse', 'Corin', 'Maud', 'Piet'];

/** From here on chance is what it is at this bell of this court, whatever came before: so two runs side by side meet the same masks. */
function deal(s) { let x = s.base; for (const n of [s.court, s.bell]) x = Math.imul(x ^ (x >>> 15) ^ (n + 1) * 2654435761, 2246822519) >>> 0; s.seed = (x ^ (x >>> 13)) >>> 0 || 1; }

/** An even chance from the state's own seed: 0 to n - 1. */
function chance(s, n) {
    let x = s.seed;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    s.seed = x;
    return x % n;
}
export const say = (s, what, more) => { s.events.push({ ...more, what, id: s.nextId++ }); if (s.events.length > 60) s.events.shift(); };
export const present = (s) => s.players.filter((p) => p.on);
export const people = (s) => s.players.filter((p) => p.on && !p.computer);
/** Those of them who are waited for: for whoever is away the computer plays (lib/together/still.js). */
export const awaited = (s) => people(s).filter((p) => !p.away);

export function createState(seed, seats = [], { partners = 0, wit = 60, runs = 0, courts = COURTS } = {}) {
    const s = {
        seed: seed >>> 0 || 1, base: seed >>> 0 || 1, courts, /* After each bell: { court, bell, points, lit }. */ sums: [], frame: 0, t: 0, phase: PLAY, runs, partners, wit,
        court: 0, bell: 0, masks: [], lamps: LAMPS.map(([x, y]) => ({ x, y, lit: true })), boons: [], /* Felled at this bell, and how many of them by other masks. */ fell: 0, struck: 0, /* What the lanterns at the end of a won run have brought. */ last: 0,
        /** Whether the first lantern struck in this court stays lit. */
        shut: false,
        /** By seat: the mask somebody has said they will see to, or 0; and what they ask others to do: [deed, mask, turn, how it stood, way of a push] or null. */
        takes: [0, 0, 0, 0], asks: [null, null, null, null],
        /** Masks still to come, and where the next ones will stand: [{ kind, x, y }]. */
        reserve: [], coming: [], worth: 1, thorn: null,
        /** Of two courts: whether a mask that runs from here gets to the other; those that have, until game.js takes them there; those that came from there and wait; and how many of these stand here at this bell. */
        beside: false, /* The mask that is to run there after this bell if it still stands, or 0. */ send: 0, ran: [], ranKind: 0, guests: [], strays: 0, /* What those are that stood here from the other court as the bell began. */ strayKinds: [], /* The doors taken so far: { boon, worth }. */ taken: [], /* What masks from the other court have done here, for those they ran from; and how much of it has been paid. */ told: [], paid: 0,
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
    // (By how many are before them, not by their seat: so that of two alone in two courts each begins at the same place.)
    const [px, py] = PLACES[present(s).indexOf(p)] || PLACES[0], far = ([x, y]) => (x - px) ** 2 + (y - py) ** 2, all = [];
    for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) all.push([x, y]);
    p.x = p.y = -1;
    [p.x, p.y] = all.filter(([x, y]) => free(s, x, y)).sort((a, b) => far(a) - far(b))[0];
}

// --- courts ------------------------------------------------------------------------------------

function openCourt(s) {
    const n = Math.max(1, present(s).length), door = s.thorn || {}, known = KNOWN[Math.min(s.court, COURTS - 1)];
    s.court++; s.bell = 0; deal(s); s.masks = []; s.coming = []; s.fell = 0; s.shut = s.boons.includes('shutters');
    const first = 2 + Math.floor((n * 3 - 2 + s.court) / 4) + (door.more ? 1 : 0), later = Math.floor((n * 2 - 1 + s.court) / 2) + (door.more ? 1 : 0);
    // (Somebody alone meets one fewer from the fourth court on: a wall is no help to them more than once a bell.)
    s.reserve = Array.from({ length: later - (n < 2 && s.court > 3 ? 1 : 0) }, () => known[chance(s, known.length)]);
    for (const p of s.players) if (p.on) { p.x = p.y = -1; }
    for (const p of present(s)) place(s, p);
    const start = Array.from({ length: first }, () => known[chance(s, known.length)]);
    /** The kind of the great mask that stands here still, or 0. */
    s.great = GREAT[s.court] || 0;
    if (s.great) start[0] = s.great;
    for (let tries = 0; tries < 8; tries++) {
        s.masks = [];
        for (const kind of start) { const at = edge(s); if (at) arrive(s, { kind, ...at }); }
        settle(s);
        if (s.court > 1 || n > 1 || gentle(s)) break;
    }
    begin(s, true);
}
/** Whether somebody alone can keep every lantern at their very first bell, if they see how. (Whatever their role: two against each other are to meet the same masks.) */
function gentle(s) {
    const p = present(s)[0], c = copy(s);
    if (!p) return true;
    Object.assign(c.players[p.i], { role: 0, steps: STEPS + EXTRA[1], deeds: DEEDS + EXTRA[1] });
    return ring(search(c, c.players[p.i], 5).c).court.lamps.every((l) => l.lit);
}
/** A free square at the edge of the court. */
function edge(s) {
    const all = [];
    for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) if ((!x || !y || x === WIDE - 1 || y === DEEP - 1) && free(s, x, y) && !s.coming.some((c) => c.x === x && c.y === y)) all.push([x, y]);
    if (!all.length) return null;
    const [x, y] = all[chance(s, all.length)];
    return { x, y };
}
/** How many masks from the other court stand among these. */
export const strays = (masks) => masks.filter((m) => m.stray).length;
/** One of those that run gets to the other court, if there is one. (Not a great one, and none that has run before.) */
function run(s) {
    const m = s.beside && s.masks.find((o) => !o.stray && !MASKS[o.kind].great);
    if (m) { s.ran.push(m.kind); s.ranKind = m.kind; }
    return m ? m.kind + 1 : 0;
}
/** Whether mask m may be let run to the other court after this bell. */
export const mayRun = (s, m) => !!s.beside && !!m && !m.stray && !MASKS[m.kind].great;
/** Of these from the other court nobody here has felled one: those they ran from hear so, and are paid for it. */
const unfelled = (s, kinds) => s.told.push(...kinds.map((kind) => ({ what: 'stays', kind })));
const strayKinds = (list) => list.filter((m) => m.stray).map((m) => m.kind);
function arrive(s, { kind, x, y, stray = false }) {
    // (Heavy hands would fell a great mask in two bells: it has more hearts against them.)
    // (One from the other court has a heart more: it is sent to be trouble, not as a present.)
    const hp = MASKS[kind].hp + (s.thorn?.tough ? 1 : 0) + (stray ? 1 : 0) + (MASKS[kind].great ? GRAND[present(s).length] + (s.boons.includes('heavy') ? 4 : 0) : 0);
    s.masks.push({ id: s.nextMask++, kind, x, y, face: 0, hp, most: hp, rears: 0, stray });
    if (stray) s.told.push({ what: 'came', kind });
}
/** Every mask takes its place, in the order in which it will strike. */
function settle(s) {
    const aimed = new Set();
    for (const m of s.masks) advance(s, m, aimed);
}
function begin(s, first = false) {
    s.phase = PLAY; s.t = 0; s.bell++; deal(s); s.back = []; s.theirs = []; s.fell = s.struck = 0; s.send = 0; s.takes = [0, 0, 0, 0]; s.asks = [null, null, null, null];
    s.luck = chance(s, 1 << 30);
    for (const p of present(s)) {
        // (Fewer people have more to do each: alone one has twice as much.)
        p.steps = STEPS + (s.boons.includes('legs') ? 1 : 0) + EXTRA[present(s).length];
        p.deeds = DEEDS + EXTRA[present(s).length] + (first && s.boons.includes('third') ? 1 : 0) - (p.reels && !s.boons.includes('feet') ? 1 : 0);
        p.reels = false; p.done = false;
        if (p.wants >= 0) take(s, p, p.wants);
        p.fresh = false;
    }
    // A great one rears up at half its hearts, once: it does not fall at the bell at which it comes down to that.
    for (const m of s.masks) m.bumped = false;
    for (const m of s.masks) if (MASKS[m.kind].great) m.rears = m.hp > half(m) ? half(m) : 0;
    // Where the next ones will stand is shown a bell before.
    const many = Math.min(s.reserve.length, Math.max(1, Math.ceil(present(s).length / 2)));
    s.coming = [];
    for (let k = 0; k < many; k++) { const at = edge(s); if (at) s.coming.push({ kind: s.reserve[k], ...at }); }
    // One from the other court is seen a bell before as well.
    s.strays = strays(s.masks); s.strayKinds = strayKinds(s.masks);
    // (Where it stands uses up no chance: whatever else comes is to stay the same for both courts.)
    if (s.guests.length) { const { seed } = s, at = edge(s); s.seed = seed; if (at) s.coming.push({ kind: s.guests.shift(), ...at, stray: true }); }
    say(s, 'turn');
}

// --- what people say -----------------------------------------------------------------------------

const picture = (s) => ({ masks: s.masks.map((m) => ({ ...m })), players: s.players.map((p) => [p.x, p.y, p.steps, p.deeds]), fell: s.fell });
export function order(s, p, [op, a = 0, b = 0, c = 1, d = 0, e = 0], again = false) {
    if (op === OPS.ROLE) {
        // At the first bell of a court, or by whoever has just come; else it waits for the next bell.
        if (a > 3) return;
        if (s.phase === PLAY && (s.bell === 1 || p.fresh) && !s.back.some((o) => o.by === p.i)) take(s, p, a); else if (p.fresh) p.wants = a;
        return;
    }
    if (op === OPS.DOOR && a === CHANCE) { if (s.phase === DOORS) s.toss = !!tally(awaited(s).map((o) => o.door))?.tied; return; }
    if (op === OPS.DOOR) { if (s.phase === DOORS && a < s.doors.length) p.door = p.door === a ? -1 : a; return; }
    if (s.phase !== PLAY) return;
    // "I'll see to this one", and "would somebody do that to it?"; the same once more takes it back.
    if (op === OPS.TAKE) { if (s.masks.some((m) => m.id === a)) s.takes[p.i] = s.takes[p.i] === a ? 0 : a; return; }
    // Which mask is to run to the other court, if it still stands after the bell; the same once more keeps it here.
    if (op === OPS.SEND) { if (mayRun(s, s.masks.find((m) => m.id === a))) { s.send = s.send === a ? 0 : a; say(s, 'send', { p: p.i, mask: s.send }); } return; }
    if (op === OPS.ASK) {
        const ask = [a, b, c, d, e - 1], was = s.asks[p.i];
        if (a <= PULL && s.masks.some((m) => m.id === b && stands(m) === d)) s.asks[p.i] = was && ask.every((v, k) => v === was[k]) ? null : ask;
        return;
    }
    if (op === OPS.DONE) {
        p.done = !p.done;
        const all = awaited(s);
        if (!p.done || all.length < 2) return;
        // Whoever rang when more lanterns would have held, or as many and more masks have fallen, is asked again: they have agreed to something else.
        p.saw = outlook(s);
        if (all.every((o) => o.done)) for (const o of all) if (o !== p && o.saw > p.saw) { o.done = false; say(s, 'again', { p: o.i, fewer: Math.max(0, Math.floor(o.saw / 100) - Math.floor(p.saw / 100)), fell: o.saw % 100, falls: p.saw % 100 }); }
        return;
    }
    if (op === OPS.UNDO) {
        // One takes back one's own last thing, as long as nothing that others have done since rests on it.
        // (What one click did goes back with one: also the walk to where the deed was done from.)
        const last = s.back.findLast((o) => o.by === p.i), before = s.back.filter((o) => o.by === p.i).at(-2), then = without(s, p);
        if (then && !again && last.words[0] === OPS.DEED && before && before.to && before.to === last.words[2]) { undo(s, p, then); order(s, p, [OPS.UNDO], true); return; }
        if (!then) { if (s.back.some((o) => o.by === p.i)) say(s, 'late', { p: p.i, by: s.back.at(-1).by }); return; }
        undo(s, p, then); say(s, 'undone', { p: p.i });
        return;
    }
    // Said of a mask as one saw it: if somebody has moved it meanwhile nothing is done, and nothing is used up.
    // (With a walk goes the mask one walks to.)
    const [id, saw] = op === OPS.WALK ? [c, d] : [b, d];
    if (saw && !s.masks.some((m) => m.id === id && stands(m) === saw)) { if (op === OPS.DEED) say(s, 'moved', { p: p.i, mask: id }); return; }
    const was = picture(s), did = { ...p.did };
    if (doIt(s, p, [op, a, b, c])) { s.back.push({ by: p.i, words: [op, a, b, c], to: op === OPS.WALK && saw ? id : 0, was, did, fell: s.fell - was.fell }); p.done = false; }
}
function undo(s, p, then) {
    s.masks = then.c.masks; s.fell = then.c.fell; s.back = then.back;
    for (const o of present(s)) { const { x, y, steps, deeds } = then.c.players[o.i]; Object.assign(o, { x, y, steps, deeds }); }
    p.did = then.did; p.done = false;
}
/**
 * The court as it would be had p not done their last thing: what others have done
 * since is done again without it. null if one of those things could not be done then,
 * or would have been another: with a mask that stood otherwise, or one that falls.
 */
export function without(s, p) {
    const k = s.back.findLastIndex((o) => o.by === p.i), last = s.back[k];
    if (!last) return null;
    const c = copy(s), back = s.back.slice(0, k), since = s.back.slice(k + 1), how = (masks, id) => { const m = masks.find((o) => o.id === id); return m ? stands(m) : 0; };
    c.masks = last.was.masks.map((m) => ({ ...m })); c.fell = last.was.fell;
    last.was.players.forEach(([x, y, steps, deeds], i) => Object.assign(c.players[i], { x, y, steps, deeds }));
    for (const o of since) {
        const q = c.players[o.by], [op, a, b, turn] = o.words, was = picture(c);
        if (op === OPS.DEED && how(c.masks, b) !== how(o.was.masks, b)) return null;
        if (!(op === OPS.WALK ? walk(c, q, a, b) : act(c, q, a, b, turn)) || c.fell - was.fell !== o.fell) return null;
        back.push({ ...o, was });
    }
    for (const { by } of since) for (const what of ['x', 'y', 'steps', 'deeds']) if (c.players[by][what] !== s.players[by][what]) return null;
    return { c, back, did: { ...last.did } };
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
    if (s.phase === PLAY && s.t > 10 && awaited(s).length && awaited(s).every((p) => p.done)) { s.phase = MATES; s.t = 0; s.theirs = touched(s); s.back = []; }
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
/** The masks people have done something to since the bell: partners leave those as they are. */
export const touched = (s) => [...new Set(s.back.filter((o) => o.words[0] === OPS.DEED).map((o) => o.words[2]))];
/** What the bell brings as things stand, once the partners have done what they will do: a hundred for each lantern still lit, and one for each mask that falls. */
function outlook(s) {
    const c = copy(s); c.theirs = touched(s);
    for (const { i } of s.players.filter((o) => o.on && played(o))) for (const [op, a, b, turn] of plan(c, c.players[i], s.wit, s.luck)) { if (op === OPS.WALK) walk(c, c.players[i], a, b); else act(c, c.players[i], a, b, turn); }
    const { court } = ring(c);
    return 100 * court.lamps.filter((l) => l.lit).length + court.fell;
}
/** One after another the partners do what they have thought of. */
function mates(s) {
    if (s.t % MATE_LONG !== 1) return;
    if (s.queue.length) { const { i, say: words } = s.queue.shift(); if (s.players[i].on) doIt(s, s.players[i], words); return; }
    const p = s.players.find((o) => o.on && played(o) && !o.done);
    if (p) { p.done = true; s.queue = plan(s, p, s.wit, s.luck).map((words) => ({ i: p.i, say: words })); return; }
    s.phase = BELL; s.t = 0; s.log = [];
    // (A court of computers alone lets run what will stand longest, unless it is the last one, which runs by itself.)
    if (s.beside && !s.send && !people(s).length) { const all = ring(s).court.masks, may = all.filter((m) => mayRun(s, m)).sort((a, b) => b.hp - a.hp || a.id - b.id); if (all.length > 1 && may.length) s.send = may[0].id; }
    s.queue = s.masks.map((m) => m.id);
    say(s, 'bell');
}
function bell(s) {
    if (s.t % STRIKE_LONG !== 20) return;
    let m = null;
    while (s.queue.length && !m) { const id = s.queue.shift(); m = s.masks.find((o) => o.id === id && o.kind !== DRUM); }
    if (m) { for (const e of strike(s, m)) { say(s, e.what, { ...e, id: undefined, mask: e.id }); if (m.stray && e.what === 'out') s.told.push({ what: 'out', kind: m.kind }); } return; }
    // The bell has rung out. Many felled at once are worth far more than one by one, and a great one a hundred more.
    // So does one that had run here from the other court.
    const n = s.fell, great = s.great && !s.masks.some((o) => MASKS[o.kind].great) ? GREAT_PAYS * s.worth : 0, stray = s.strays - strays(s.masks), got = pays(n, s.struck) * s.worth + stray * STRAY_PAYS;
    { const still = strayKinds(s.masks); for (const kind of s.strayKinds) { const k = still.indexOf(kind); if (k < 0) s.told.push({ what: 'fell', kind, got: STRAY_PAYS }); else still.splice(k, 1); } }
    s.points += got + great; s.best = Math.max(s.best, n);
    if (n) say(s, 'sum', { n, got: got + great, great: great ? s.great : 0, stray });
    // With the great one down the others run, and the court is won.
    if (great) { if (s.masks.length) say(s, 'flees', { x: s.masks[0].x, y: s.masks[0].y, mask: s.masks[0].id, all: true, over: run(s) }); unfelled(s, strayKinds(s.masks)); s.guests.unshift(...s.coming.filter((c) => c.stray).map((c) => c.kind)); s.great = 0; s.masks = []; s.reserve = []; s.coming = []; }
    for (const p of present(s)) if (p.reels) p.did.reeled++;
    if (!s.lamps.some((l) => l.lit)) { end(s, false); return; }
    // From the sixth bell on the masks tire, a heart at every bell, and a great one two but never the last. (Nobody has felled those.)
    if (s.bell >= TIRED) { for (const m of s.masks) m.hp = MASKS[m.kind].great ? Math.min(m.hp, Math.max(1, m.hp - 2)) : m.hp - 1; const gone = s.masks.filter((m) => m.hp <= 0); unfelled(s, strayKinds(gone)); s.masks = s.masks.filter((m) => m.hp > 0); say(s, 'tire', { masks: gone.map((m) => m.id) }); }
    // The one that was let run does so now.
    { const m = s.masks.find((o) => o.id === s.send); if (mayRun(s, m)) { s.ran.push(m.kind); s.ranKind = m.kind; s.beside = false; s.send = 0; s.masks = s.masks.filter((o) => o !== m); say(s, 'flees', { mask: m.id, x: m.x, y: m.y, all: false, over: m.kind + 1 }); } }
    // A great mask calls others for as long as it stands, against one or two people only at every second bell.
    // A last one that is not great runs: nobody is left to strike it. Once they tire the last two do, for by then all is decided.
    if (s.masks.some((m) => MASKS[m.kind].great)) { if (!s.coming.some((c) => !c.stray) && (present(s).length > 2 || s.bell % 2 === 0)) { const at = edge(s); if (at) s.coming.push({ kind: KNOWN[s.court - 1][0], ...at }); } } else if (!s.reserve.length && s.masks.length && s.masks.length <= runners(s)) { say(s, 'flees', { mask: s.masks[0].id, x: s.masks[0].x, y: s.masks[0].y, all: s.masks.length > 1, over: run(s) }); unfelled(s, strayKinds(s.masks)); s.masks = []; }
    // New ones come in, and all take their places.
    // (One from the other court alone does not hold up a court that is clear: it waits for the next.)
    const own = s.coming.filter((c) => !c.stray), alone = !s.masks.length && !own.length && !s.reserve.length, come = alone ? own : s.coming;
    if (alone) s.guests.unshift(...s.coming.map((c) => c.kind));
    s.reserve.splice(0, own.length); s.coming = [];
    for (const c of come) { const at = free(s, c.x, c.y) ? c : edge(s); if (at) arrive(s, { kind: c.kind, x: at.x, y: at.y, stray: c.stray }); }
    settle(s);
    s.phase = MOVE; s.t = 0;
}
/** How things stand after this bell. */
function mark(s) {
    const now = { court: s.court, bell: s.bell, points: s.points, lit: s.lamps.filter((l) => l.lit).length, fell: s.fell }, last = s.sums.at(-1);
    if (last && last.court === now.court && last.bell === now.bell) s.sums.pop();
    s.sums.push(now);
}
function after(s) {
    if (s.masks.length || s.reserve.length) { mark(s); begin(s); return; }
    // The court is clear: what is lit counts, and one lantern is lit again.
    const lit = s.lamps.filter((l) => l.lit).length, got = lit * LIT_PAYS * s.worth;
    s.points += got;
    say(s, 'clear', { lit, got });
    mark(s);
    if (s.court >= s.courts) { end(s, true); return; }
    /** How the court ended, for the page before the doors. */
    s.ended = { lit, got, again: lit < s.lamps.length };
    light(s, 1);
    s.phase = DOORS; s.t = 0; s.toss = false;
    const left = BOONS.filter((b) => !ONCE.includes(b.id) && !s.boons.includes(b.id)).map((b) => b.id), draw = () => left.splice(chance(s, left.length), 1)[0];
    // A quiet door, one that pays double, and one that pays treble. (Oil only where a lantern is out.)
    s.doors = [{ boon: s.lamps.every((l) => l.lit) ? 'purse' : 'oil', worth: 1 }, { boon: draw(), worth: 2, more: true }, { boon: draw(), worth: 3, more: true, tough: true }];
    for (const p of s.players) p.door = -1;
}
function light(s, n) { for (const l of s.lamps) if (!l.lit && n > 0) { l.lit = true; n--; } }
/** Everybody points at a door; when all people do, the one most point at opens. Of doors with as many, chance takes one if somebody asks for that. */
function doors(s) {
    const who = awaited(s), vote = tally(who.map((p) => p.door));
    if (s.t < 30 || (who.length && (!vote || (vote.tied && !s.toss)))) return;
    // (The computer alone: the quiet one when lanterns are out.)
    const lit = s.lamps.filter((l) => l.lit).length, k = !who.length ? (lit < 3 ? 0 : 1) : vote.tied ? vote.tied[chance(s, vote.tied.length)] : vote.k, door = s.doors[k];
    if (door.boon === 'oil') light(s, 2); else if (door.boon === 'purse') s.points += PURSE; else s.boons.push(door.boon);
    s.thorn = door; s.worth = door.worth; s.taken.push({ boon: door.boon, worth: door.worth });
    say(s, 'door', { k, boon: door.boon, tie: !!vote?.tied });
    openCourt(s);
}
function end(s, won) {
    s.phase = OVER; s.won = won; s.t = 0;
    unfelled(s, [...strayKinds(s.masks), ...strayKinds(s.coming), ...s.guests]); s.guests = [];
    // (Told apart on the last page from what the last court brought.)
    s.last = won ? LAST_PAYS * s.lamps.filter((l) => l.lit).length : 0;
    s.points += s.last;
    mark(s);
    // (Short runs have a best of their own.)
    const n = present(s).length + (s.courts < COURTS ? `/${s.courts}` : '');
    for (const p of people(s)) {
        const b = p.book ??= { runs: 0, won: 0, best: {}, chain: 0, courts: 0, felled: 0 };
        p.before = b.best[n] || 0;
        b.runs++; b.won += won ? 1 : 0; b.best[n] = Math.max(p.before, s.points); b.chain = Math.max(b.chain, s.best); b.courts = Math.max(b.courts, won ? s.courts : s.court - 1);
    }
    say(s, 'over', { won });
}

// --- coming and going -------------------------------------------------------------------------------

export function sit(s, i, { name = '', computer = false, book = null, role } = {}) {
    const was = s.players[i];
    s.takes[i] = 0; s.asks[i] = null;
    // (Whoever did something at this seat before is on the last page too.)
    if (was.on && was.name !== name && was.did.deeds > (was.since || 0)) { was.past = [...(was.past || []), was.name]; was.since = was.did.deeds; }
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
export function leave(s, i) { s.back = []; s.takes[i] = 0; s.asks[i] = null; s.players[i].on = false; s.players[i].x = s.players[i].y = -1; }
/** Whoever stands at seat `from` goes on at seat `to`, which nobody has. */
export function moveSeat(s, from, to) {
    if (from === to) return;
    s.players[to] = { ...s.players[from], i: to }; s.players[from] = player(from, null);
    s.queue = s.queue.map((o) => (o && o.i === from ? { ...o, i: to } : o)); s.back = [];
    for (const list of [s.takes, s.asks]) { list[to] = list[from]; list[from] = list === s.takes ? 0 : null; }
}

/** What is wrong with a state, in words; '' when nothing is. */
export function faults(s) {
    const seen = new Set();
    for (const o of [...s.masks, ...s.lamps, ...present(s)]) { const k = o.y * WIDE + o.x; if (o.x < 0 || o.y < 0 || o.x >= WIDE || o.y >= DEEP) return 'something is off the court'; if (seen.has(k)) return `two things at ${o.x},${o.y}`; seen.add(k); }
    if (s.masks.some((m) => m.hp <= 0)) return 'a mask without hearts';
    if (present(s).some((p) => p.steps < 0 || p.deeds < 0)) return 'somebody did more than they could';
    return '';
}
export { copy };
