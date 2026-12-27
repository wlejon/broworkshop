// rules.js — a run of Loose Gold: three rooms, one after the other. Everybody
// gathers coins into a bag. The fuller it is, the slower one runs, and the wardens
// go for the fullest. A bag that is thrown and caught by hands that have not held it
// is worth as much again as lies in it. What reaches the hatch is safe. When all
// coins are gone a jewel comes up, as heavy as a full bag, and is carried the same way.
import { U, ROOMS, go, way, far, fits, solidAt, WAYS, DIRS } from "./rooms.js";
import { think } from "./partner.js";

export const PLAY = 0, CLEAR = 1, OVER = 2;
export const SEATS = 4, FULL = 16, JEWEL = 14, JEWELS = [20, 30, 50], LEVELS = 3, NAMES = ['Mirre', 'Tavi', 'Brann', 'Corin'];
/** How wide people and wardens are, from their middle; how near a warden has to come. */
export const BODY = 330, WARDEN = 400, GRASP = 0.8 * U, REACH = 0.62 * U, DOOR = 1.05 * U;
/** The farthest and the least throw: a bag handed over from too near is worth no more than before. */
export const THROW = 8.5 * U, LEAST = 2.5 * U, FLIES = 215;
/** So little in a bag no warden goes for; how long whoever was caught is left alone, and for how long of it they gather nothing. */
export const LITTLE = 3, ALONE = 270, EMPTY = 60;
/** So near the hatch a catch brings nothing: whoever only stands there would have the best of it. */
export const NEAR = 5 * U;
/** How fast one is with so much in the bag, and a warden in room k, a frame. */
export const pace = (n) => 92 - Math.floor(n * 2.9);
export const chase = (room, level) => Math.floor([56, 61, 66][room] * [0.88, 1, 1.1][level]);
/** What three marks ask for, by how many play. */
export const MARKS = [null, null, [320, 430, 520], [480, 640, 760], [600, 780, 920]];

const roll = (s, n) => { let k = s.luck; k ^= k << 13; k >>>= 0; k ^= k >>> 17; k ^= k << 5; s.luck = k >>> 0 || 1; return s.luck % n; };
export const say = (s, what, more = {}) => { s.events.push({ id: ++s.told, what, ...more }); if (s.events.length > 40) s.events.shift(); };
export const present = (s) => s.players.filter((p) => p.on), people = (s) => s.players.filter((p) => p.on && !p.computer);
export const heldBy = (hands) => (hands & 1) + (hands >> 1 & 1) + (hands >> 2 & 1) + (hands >> 3 & 1);

const player = (i) => ({ i, on: false, computer: false, name: '', x: 0, y: 0, face: 0, moves: false, press: false, bag: 0, worth: 0, hands: 0, jewel: false, dazed: 0, safe: 0, since: 0, idle: 0, did: { brought: 0, thrown: 0, caught: 0, struck: 0 }, book: null, next: null, after: false, still: 0, away: false });
export function createState(seed, who = [], level = 0) {
    const s = { seed, luck: seed >>> 0 || 1, frame: 0, t: 0, runs: 0, level, phase: PLAY, room: 0, sum: 0, lost: 0, brought: [0, 0, 0], coins: [], flying: [], jewel: null, up: false, wardens: [], events: [], told: 0, best: 0, players: Array.from({ length: SEATS }, (_, i) => player(i)) };
    who.forEach((p, i) => { if (p) Object.assign(s.players[i], { on: true, computer: !!p.computer, name: p.name, book: p.book || null }); });
    enter(s, 0);
    return s;
}
/** Everybody stands in room k, and its coins lie there. */
function enter(s, k) {
    const { free, people: places, wardens } = ROOMS[k], n = present(s).length;
    Object.assign(s, { room: k, phase: PLAY, t: 0, coins: [], flying: [], jewel: null, up: false, strikes: 0 });
    for (const p of s.players) place(s, p, places[p.i]);
    // The coins lie in heaps: some near, some far.
    const heaps = 12 + 3 * Math.max(2, n), left = [...free];
    for (let h = 0; h < heaps && left.length; h++) {
        const at = left.splice(roll(s, left.length), 1)[0], many = 3 + roll(s, 4);
        for (let c = 0; c < many; c++) { const [dx, dy] = WAYS[(c * 23 + h * 7) % DIRS], r = c ? 0.33 : 0; s.coins.push({ x: Math.round(at.x + dx * r), y: Math.round(at.y + dy * r), wait: 0 }); }
    }
    s.wardens = Array.from({ length: (k > 1 && n > 2 ? 2 : 1) + (n > 3 ? 1 : 0) }, (_, i) => warden(wardens[i % wardens.length], i));
    s.half = s.coins.length >> 1;
    say(s, 'room', { room: k });
}
const warden = ({ x, y }, i) => ({ x: x + (i > 1 ? (x > U ? -U : U) : 0), y, home: { x, y }, face: 32, after: -1, busy: 0 });
const place = (s, p, at) => Object.assign(p, { x: at.x, y: at.y, bag: 0, worth: 0, hands: 0, jewel: false, dazed: 0, safe: 0, since: 0, moves: false });

export function sit(s, i, { name, computer = false, book = null }) {
    const p = s.players[i], was = p.on;
    Object.assign(p, { on: true, computer, name, idle: 0, away: false, still: 0, next: null, after: false }); if (book || !computer) p.book = book;
    if (!was) { p.did = { brought: 0, thrown: 0, caught: 0, struck: 0 }; place(s, p, ROOMS[s.room].people[i]); }
}
export function leave(s, i) { const p = s.players[i]; if (p.bag) spill(s, p, false); p.on = false; }

/** What lies in p's bag falls to the floor round about; of coins that are struck away a third is lost. */
function spill(s, p, struck) {
    if (p.jewel && struck) s.strikes++;
    if (p.jewel) s.jewel = { x: p.x, y: p.y, worth: struck ? Math.max(JEWELS[s.room] >> 1, Math.floor(p.worth * 2 / 3)) : p.worth };
    else scatter(s, p, struck ? p.bag - Math.floor(p.bag / 3) : p.bag, struck ? Math.floor(p.bag / 3) : 0);
    Object.assign(p, { bag: 0, worth: 0, hands: 0, jewel: false });
}
function scatter(s, at, n, gone) {
    s.lost += gone;
    for (let k = 0; k < n; k++) {
        const [dx, dy] = WAYS[Math.floor(k * DIRS / n) % DIRS];
        let x = at.x, y = at.y;
        for (const r of [k % 2 ? 1.9 : 1.2, 0.7, 0.3]) { const nx = Math.round(at.x + dx * r), ny = Math.round(at.y + dy * r); if (fits(s.room, nx, ny, 200)) { x = nx; y = ny; break; } }
        s.coins.push({ x, y, wait: 36 });
    }
}
/** To whom a throw by p would go: whoever stands best in the way p looks; or null. */
export function catcher(s, p) {
    let best = null, most = -Infinity;
    for (const o of s.players) {
        if (!o.on || o === p || o.dazed || (p.jewel && o.bag)) continue;
        const d = far(p, o); if (d > THROW) continue;
        const [dx, dy] = WAYS[p.face], v = d ? ((o.x - p.x) * dx + (o.y - p.y) * dy) / (d * U) - d / THROW * 0.15 : 0;
        if (v > most) { most = v; best = o; }
    }
    return best;
}
/** What the bag would be worth more if o caught it from p now. */
export const gains = (s, p, o) => (p.hands >> o.i & 1 || far(p, o) < LEAST || far(o, ROOMS[s.room].hatch) < NEAR ? 0 : p.jewel ? JEWELS_OF(p) : p.bag);
const JEWELS_OF = (p) => p.base;
/** A warden that stands in the way of a throw from a to b, or null. */
export const between = (s, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1;
    return s.wardens.find((w) => { const f = ((w.x - a.x) * dx + (w.y - a.y) * dy) / l; return f > 0.12 && f < 0.9 && far(w, { x: a.x + dx * f, y: a.y + dy * f }) < 0.7 * U; }) || null;
};
function toss(s, p) {
    const o = catcher(s, p); if (!o) { say(s, 'nobody', { p: p.i }); return; }
    const more = gains(s, p, o);
    s.flying.push({ from: p.i, to: o.i, x: p.x, y: p.y, sx: p.x, sy: p.y, bag: p.bag, worth: p.worth, hands: p.hands, jewel: p.jewel, base: p.base, more, t: 0, long: Math.max(12, Math.ceil(far(p, o) / FLIES)) });
    Object.assign(p, { bag: 0, worth: 0, hands: 0, jewel: false, since: 0 });
    p.did.thrown++; say(s, 'throw', { p: p.i, to: o.i });
}
function fly(s) {
    s.flying = s.flying.filter((b) => {
        const o = s.players[b.to]; b.t++;
        const f = b.t / b.long; b.x = Math.round(b.sx + (o.x - b.sx) * f); b.y = Math.round(b.sy + (o.y - b.sy) * f);
        const w = f > 0.12 && f < 0.9 && s.wardens.find((q) => far(q, b) < 0.62 * U);
        if (w || (f >= 1 && (!o.on || o.dazed))) {
            // Struck down on its way, or nobody there to catch it.
            const at = { x: b.x, y: b.y }; if (solidAt(s.room, at.x, at.y)) Object.assign(at, { x: b.sx, y: b.sy });
            if (b.jewel) s.jewel = { ...at, worth: w ? Math.max(JEWELS[s.room] >> 1, Math.floor(b.worth * 2 / 3)) : b.worth }; else scatter(s, at, w ? b.bag - Math.floor(b.bag / 3) : b.bag, w ? Math.floor(b.bag / 3) : 0);
            if (w) { w.busy = 45; say(s, 'struck', { x: b.x, y: b.y, p: b.from }); }
            return false;
        }
        if (f < 1) return true;
        o.bag += b.bag; o.worth += b.worth + b.more; o.hands |= b.hands | 1 << o.i; o.jewel = o.jewel || b.jewel; o.base = b.base; o.since = 0; o.did.caught++;
        say(s, 'catch', { p: o.i, from: b.from, more: b.more, worth: o.worth });
        return false;
    });
}
/** Whom each warden is after: the fullest bags, one each, and the fullest for those who are left over. */
function hunt(s) {
    const load = s.players.map((p) => (p.on ? p.bag : 0)); for (const b of s.flying) load[b.to] += b.bag;
    const by = s.players.filter((p) => load[p.i] > LITTLE && p.safe < 60).sort((a, b) => load[b.i] - load[a.i] || a.i - b.i);
    s.wardens.forEach((w, k) => {
        const p = by[k] || by[0]; if (w.after !== (p ? p.i : -1)) { w.after = p ? p.i : -1; w.busy = Math.max(w.busy, 10); }
        if (w.busy) { w.busy--; return; }
        const to = p || w.home, crowd = s.wardens.some((o, i) => i < k && far(o, w) < 1.1 * U); if (!p && far(w, to) < 0.3 * U) return;
        w.face = way(s.room, w, to, WARDEN); go(s.room, w, w.face, Math.floor(chase(s.room, s.level) * (p ? (crowd ? 0.75 : 1) : 0.6)), WARDEN);
        const got = s.players.find((q) => q.on && q.bag > LITTLE && !q.safe && far(q, w) < GRASP); if (!got) return;
        say(s, 'caught', { p: got.i, x: got.x, y: got.y, worth: got.worth, jewel: got.jewel }); spill(s, got, true);
        got.dazed = 66; got.safe = ALONE; got.did.struck++; w.busy = 90;
    });
}
/** One frame. `held[i]`: which way (0-63), + 64 to go, + 128 to throw. */
export function tick(s, held) {
    s.frame++; s.t++;
    if (s.phase === OVER) return;
    if (s.phase === CLEAR) { if (s.t > 190) { if (s.room === 2) end(s); else enter(s, s.room + 1); } return; }
    for (const p of s.players) {
        if (!p.on) continue;
        p.since++; if (p.safe) p.safe--;
        const h = p.computer || p.away ? think(s, p) : held[p.i] || 0, press = !!(h & 128);
        if (p.dazed) { p.dazed--; p.moves = false; p.press = press; continue; }
        p.face = h & 63; p.moves = !!(h & 64);
        if (p.moves) go(s.room, p, p.face, pace(p.bag), BODY);
        if (press && !p.press && p.bag) toss(s, p);
        p.press = press;
    }
    // (A little for each in turn, so that no seat is always the first at a coin.)
    for (let k = 0; k < SEATS; k++) gather(s, s.players[(k + s.frame) % SEATS]);
    fly(s); hunt(s);
    for (const c of s.coins) if (c.wait) c.wait--;
    const { hatch, jewel, wardens } = ROOMS[s.room];
    for (const p of s.players) if (p.on && p.bag && far(p, hatch) < DOOR) {
        s.sum += p.worth; s.brought[s.room] += p.worth; p.did.brought += p.worth; s.best = Math.max(s.best, p.worth); const won = p.jewel;
        say(s, 'safe', { p: p.i, worth: p.worth, jewel: won, by: heldBy(p.hands) }); Object.assign(p, { bag: 0, worth: 0, hands: 0, jewel: false });
        if (won) { s.phase = CLEAR; s.t = 0; say(s, 'clear', { room: s.room, sum: s.brought[s.room] }); return; }
    }
    // With half of it gone one warden more comes, and another for the jewel.
    if (s.half && s.coins.length <= s.half) { s.half = 0; s.wardens.push(warden(wardens[0], 0)); say(s, 'warden', wardens[0]); }
    if (!s.up && !s.coins.length && !s.flying.length && !s.players.some((p) => p.on && p.bag)) { s.up = true; s.jewel = { x: jewel.x, y: jewel.y, worth: JEWELS[s.room] }; s.wardens.push(warden(wardens[0], 0)); say(s, 'jewel', { x: jewel.x, y: jewel.y }); }
}
function gather(s, p) {
    if (!p.on || p.dazed || p.safe > ALONE - EMPTY) return;
    if (s.jewel && !p.bag && far(p, s.jewel) < REACH) { Object.assign(p, { bag: /* (Lighter each time it is struck from somebody's hands, so that it always gets there in the end.) */ Math.max(5, JEWEL - 2 * s.strikes), worth: s.jewel.worth, hands: 1 << p.i, jewel: true, base: JEWELS[s.room], since: 0 }); s.jewel = null; say(s, 'lifts', { p: p.i }); return; }
    if (p.jewel || p.bag >= FULL) return;
    const k = s.coins.findIndex((c) => !c.wait && far(p, c) < REACH); if (k < 0) return;
    s.coins.splice(k, 1); p.bag++; p.worth++; p.hands |= 1 << p.i; say(s, 'coin', { p: p.i, n: p.bag });
}
function end(s) {
    s.phase = OVER; s.t = 0; const n = present(s).length;
    for (const p of people(s)) { const b = p.book ??= { runs: 0, best: {} }, key = `${n}-${s.level}`; b.runs++; p.record = s.sum > (b.best[key] || 0) && b.runs > 1; b.best[key] = Math.max(b.best[key] || 0, s.sum); }
    say(s, 'over', { sum: s.sum });
}
