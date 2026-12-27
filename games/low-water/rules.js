// rules.js — Low Water, all of it that counts: tick(state, inputs) and nothing else changes a night. No clock, no page, no chance but the state's own.
//
// Seventy-two pieces, numbers in four colours; what does not stand in the wall lies on the sea's floor, the higher the farther out. The sea draws back:
// run, take what makes sets, light the posts on the way home if you dare (each row is a clamp for the wall), and be over the wall before the water.
// Then the wall is built, in peace, and the wave breaks on it when the players say so (wall.js). Strikes that get through put out lamps.
//
// Creatures have habits, and each habit is of use:
//   heron   head down it sees nothing; head up it strikes where a mover will be. Its beak opens chests. It stands where people walked most the tide before.
//   seal    woken, it makes for the water by the straight way; when the water comes back, for the shore. What is before it goes along: chests, and people.
//   the grey one   swims behind the edge of the water when it comes back, after the heaviest load. It lifts its head, and throws itself up the sand at where
//           that load is. Then it lies there a while, and nothing goes on under it.
//   lure    looks like salvage. A thin line runs from it towards the sea. It holds a foot for a while.
import { heaviest } from './mason.js';
import { BLOWS, DRY, STRETCHES, blow, costOf, blowsOf, createWall, ebb, lean, makeWave, sight, storm, strike } from './wall.js';
import { joins, spare } from './hand.js';
import { colourOf, kindOf, numberOf, PIECES } from '/lib/together/table.js';
import { DEEP, FPS, H, W, WALL, groundOf, heightAt, lengthOf, levelAt, partOf, roll, tideOf } from './shore.js';

export const KEYS = { left: 1, right: 2, up: 4, down: 8, act: 16, power: 32, here: 64 }, ROLE = 7;      // an input: the keys, and the role from bit 7
export const ROLES = [
    { id: 'runner', name: 'Runner', power: 'Dash', does: 'a burst of speed, however much you carry' },
    { id: 'hauler', name: 'Hauler', power: 'Heave', does: 'carries five instead of four; throws the load ten steps shorewards, where anyone may pick it up' },
    { id: 'whistler', name: 'Whistler', power: 'Whistle', does: 'herons strike at you and seals wake, wherever they are looking' },
    { id: 'planker', name: 'Planker', power: 'Plank', does: 'lays a way over water that carries everybody, three a tide' },
];
export const LEAST = 8, TIDES = 7, LAMPS = 10, POSTS = [0.63, 0.43, 0.23], BELL = 3 * FPS, REACH = 30, HERON = 175, SPEED = 3.1;
const COOL = [4 * FPS, 7 * FPS, 8 * FPS, 2 * FPS], clamp = (v, a, b) => Math.min(b, Math.max(a, v)), far = (a, b) => { const x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); };
/** By how much the sea grows for each tide in a row in which all five held. */
export const SWELL = 0.15, EASE = 4;
export const holds = (p) => (p.role === 1 ? 5 : 4);
/** How high the ground is where a number lies. */
export const bedOf = (num) => 0.8 - 0.072 * (num - 1);
const piece = (id, x, y) => ({ id, x: Math.round(x), y: Math.round(y), kind: colourOf(id), num: numberOf(id), fake: 0, chest: 0, ask: 0 });

/** A night. `seats` up to four; who is not here holds nobody up. */
export function createNight({ seed = 1, seats = 4, sea = 1, here = [], walls = 0, mates = [] } = {}) {
    const s = { seed, sea, swell: 0, high: 0, rng: Math.imul(seed, 48271) | 0, frame: 0, stay: 0, tide: 0, offer: -1, taken: 0, taker: -1, event: -1, wreck: null, f: 0, phase: 'run', rest: 0, over: 0, lamps: LAMPS, done: 0, out: 0, next: 1, walls, wall: createWall(), other: walls ? { wall: createWall(), lamps: LAMPS, rest: 0, done: 0, out: 0 } : null, ready: [0, 0, 0, 0], players: [], items: [], herons: [], seals: [], planks: [], posts: [], grey: null, tracks: new Array(32).fill(0), moments: [], sums: [] };
    for (let i = 0; i < seats; i++) s.players.push({ here: 0, mate: mates[i] ? 1 : 0, side: 0, role: i, x: W / 2 + (i - 1.5) * 90, y: WALL + 40, dx: 0, dy: -1, moving: 0, load: [], posts: [], busy: 0, held: 0, enough: 0, cool: 0, dash: 0, loud: 0, planks: 3, was: 0, bank: 0, got: 0, laid: 0, wet: 0, best: 0, rode: 0 });
    for (const mate of [0, 1]) s.players.forEach((p, i) => { if (here[i] && p.mate === mate) { choose(s, p); p.here = 1; } }); turn(s); return s;
}
// Two walls on one shore: the night itself is the first one's (wall, lamps, rest, done), `s.other` the same four for the second. One sea for both, one beach;
// each wall is built and struck at its own pace, and the next tide comes when both are through.
const partsOf = (s) => (s.other ? [s, s.other] : [s]), mine = (s, p) => (p.side ? s.other : s), sideOf = (s, o) => (o === s ? 0 : 1);
/** The night as one side sees it. */
export const seenBy = (s, side) => (s.other ? { ...s, ...(side ? s.other : {}), side, moments: s.moments.filter((m) => m.side < 0 || m.side === side), theirs: side ? { wall: s.wall, lamps: s.lamps, done: s.done } : s.other } : s);
/** Who comes goes where fewer are: people where fewer people are, unless they want to stand together against the mates. */
function choose(s, p) {
    if (!s.other) return; if (s.walls === 2 && !p.mate) { p.side = 0; return; } const count = (side, ok) => s.players.filter((q) => q !== p && q.here && q.side === side && ok(q)).length, by = (ok) => count(0, ok) - count(1, ok);
    p.side = (p.mate ? by(() => true) : by((q) => !q.mate) || by(() => true)) > 0 ? 1 : 0;
}
/** Two walls live on one beach: the wave is lighter for each. */
const share = (s) => (s.other ? 0.6 : 1 + SWELL * s.swell);
/** Mates even the two sides out; people stay where they are. */
function even(s) { if (!s.other) return; const all = s.players.filter((p) => p.here && p.mate); for (const p of all) p.here = 0; for (const p of all) { choose(s, p); p.here = 1; } }
/** Who came into a running night weighs nothing, or what the mate weighed whose place they had to take. For how many a wall's wave is made: a mate beside people counts half, mates by themselves count in full. */
function weightOf(s, side = 0) { const all = s.players.filter((p) => p.here && p.side === side), half = s.other && all.every((p) => p.mate) ? 1 : 0.5; return all.reduce((v, p) => v + (p.mate ? half : p.late ? (p.late - 1) / 2 : 1), 0); }
const hereOf = (s) => s.players.filter((p) => p.here).length;
export const tell = (s, kind, player, x, y, n = 0, side = -1) => { s.moments.push({ f: s.frame, kind, player, side, x: Math.round(x), y: Math.round(y), n }); if (s.moments.length > 24) s.moments.shift(); };

/** The open bet between two tides: something special out there, which the people go for or let lie. Each comes up at most once a night. `heavy`: how much
 * heavier the wave after it is. */
export const EVENTS = [
    { name: 'The wreck', says: '+3 chests    +herons', heavy: 1 },
    { name: 'The roost', says: '+4 herons    +4 chests', heavy: 1 },
    { name: 'The seals', says: 'seals push pieces home, no herons    sea +15%', heavy: 1.15 },
    { name: 'The gleam', says: '+6 high    +8 lures', heavy: 1 },
    { name: 'The hush', says: 'no danger    sea +25%', heavy: 1.25 },
];
const offerOf = (s) => (s.other || s.tide < 1 || s.tide > TIDES - 2 ? -1 : (s.seed + s.tide * (1 + Math.floor(s.seed / 5) % 4)) % EVENTS.length);
/** Going for it, or letting it lie after all, once the wave is over. */
export function take(s, on, by) { if (s.phase !== 'wall' || s.offer < 0 || s.wall.at < STRETCHES || s.wall.storm || s.rest || !!on === !!s.taken) return false; s.taken = on ? 1 : 0; s.taker = by; return true; }

/** A place the tide will lay bare between two heights, away from others. */
function place(s, g, lo, hi, room, others, side = -1) {
    let best = null;
    for (let k = 0; k < 40; k++) { const o = { x: side < 0 ? 60 + roll(s) * (W - 120) : W * (0.08 + side * 0.46 + roll(s) * 0.38), y: 90 + roll(s) * (WALL - 160) }, h = heightAt(g, o.x, o.y); if (h < lo || h > hi || o.x < 225 && o.y < 180 || o.x > 1050 && o.y < 135) continue; // clear of what is written in the corners
        best = o; if (others.every((q) => far(q, o) > room)) return o; }
    return best;
}
/** What a chest holds, taken out of `sea`: of three high ones that make a set two, and one that does not go with them; and the third, that lies somewhere else. */
function chestOf(s, sea) { for (let k = 0; k < 60; k++) { const c = Math.floor(roll(s) * 4), n = 4 + Math.floor(roll(s) * 4) + (k < 30 ? 2 : 0), same = roll(s) < 0.5, want = [0, 1, 2].map((i) => sea.find((id) => (same ? numberOf(id) === n && colourOf(id) === (c + i) % 4 : numberOf(id) === n - i && colourOf(id) === c))); if (want.every((id) => id !== undefined) && kindOf(want)) { for (const id of want) sea.splice(sea.indexOf(id), 1); const third = want.splice(Math.floor(roll(s) * 3), 1)[0], odd = [...sea].sort((a, b) => numberOf(b) - numberOf(a) || a - b).find((id) => !kindOf([...want, id])); if (odd === undefined) { sea.push(third); return null; } sea.splice(sea.indexOf(odd), 1); return { holds: [...want, odd], third }; } } return null; }
/** A new tide: what lies out there, and who stands about. */
function turn(s) {
    even(s); s.event = s.taken ? s.offer : -1; s.tide++; s.offer = offerOf(s); s.taken = 0; s.taker = -1; s.wreck = null; const ev = s.event; s.f = 0; s.phase = 'run'; const g = groundOf(s.seed), t = tideOf(s.tide), here = Math.max(1, hereOf(s)), low = t.low + 0.03, all = [];
    // The sea answers: a tide in which all held makes the next heavier by a step, and again, until something breaks: then it falls back at once. What is held back counts by its weight, so a high sea pays. The calm sea begins with it late.
    // The calm sea also eases, a step for each stretch that broke, down to EASE steps, and comes back a step a tide in which all held.
    if (!s.other && !s.sea && s.tide > 1 && (s.out || s.swell < 0)) s.swell = s.out ? Math.max(-EASE, Math.min(0, s.swell) - s.out) : s.swell + 1;
    else if (!s.other && s.tide > (s.sea ? 1 : 3)) { s.swell = s.out ? 0 : s.swell + 1; s.high = Math.max(s.high, s.swell); }
    const from = s.rng; partsOf(s).forEach((o, side) => { s.rng = from; o.done = o.rest = 0; o.wall.by = {}; o.wall.masons = {}; o.wall.came = o.wall.surf = 0; sight(o.wall, makeWave(() => roll(s), s.tide, weightOf(s, side), s.sea, o.wall.spots, share(s) * (EVENTS[ev]?.heavy ?? 1), Math.min(...partsOf(s).map((_, i) => weightOf(s, i))))); });
    s.planks = []; s.items = []; const away = new Set(partsOf(s).flatMap(({ wall }) => [...wall.foot, ...wall.spots.flatMap((o) => o.ids)])), sea = [];
    for (let id = 0; id < PIECES; id++) if (!away.has(id)) sea.push(id);
    // A chest holds three that make a set, from deeper than the sea goes back.
    for (let k = 0; k < 1 + (here + s.tide) / 3; k++) { const o = place(s, g, low, low + 0.25, 70, all); if (!o) continue; const c = chestOf(s, sea); if (!c) break; all.push(o); s.items.push({ id: 100 + s.next++, x: Math.round(o.x), y: Math.round(o.y), kind: 0, num: 0, fake: 0, chest: 1, ask: 0, holds: c.holds });
        // The third lies as deep, but a good way off.
        let q = null; for (let n = 0; n < 12 && !(q && Math.abs(q.x - o.x) > 380); n++) q = place(s, g, low, low + 0.25, 60, all); q ??= o; all.push(q); s.items.push(piece(c.third, q.x, q.y)); }
    const chest = (x, y) => { if (heightAt(g, x, y) < low - 0.02 || x < 50 || x > W - 50 || y < 60 || y > WALL - 70) return; const c = chestOf(s, sea); if (!c) return; all.push({ x, y }); s.items.push({ id: 100 + s.next++, x: Math.round(x), y: Math.round(y), kind: 0, num: 0, fake: 0, chest: 1, ask: 0, holds: c.holds }); const q = place(s, g, low, low + 0.25, 60, all) ?? { x, y: y + 60 }; all.push(q); s.items.push(piece(c.third, q.x, q.y)); }, guards = [];
    if (ev === 0) { const o = place(s, g, low + 0.04, low + 0.2, 150, all); if (o) { s.wreck = { x: Math.round(o.x), y: Math.round(o.y) }; for (const [x, y] of [[-75, 10], [70, -5], [0, 62]]) chest(o.x + x, o.y + y); guards.push({ x: o.x - 190, y: o.y + 40 }, { x: o.x + 190, y: o.y + 40 }); } }
    if (ev === 1) for (let k = 0; k < 4; k++) { const o = place(s, g, low + 0.04, 0.6, 290, guards); if (o) { chest(o.x, o.y); guards.push({ x: o.x + (o.x < W / 2 ? 95 : -95), y: o.y - 10 }); } }
    if (ev === 3) for (const id of sea.filter((id) => bedOf(numberOf(id)) < low).sort((a, b) => numberOf(b) - numberOf(a) || a - b).slice(s.tide < 3 ? 0 : 2, s.tide < 3 ? 6 : 8)) { const o = place(s, g, low, low + 0.35, 44, all); if (o) { sea.splice(sea.indexOf(id), 1); all.push(o); s.items.push(piece(id, o.x, o.y)); } }
    // On its back the grey one carries the two highest, from where nobody gets to this time.
    const back = s.tide < 3 ? [] : sea.filter((id) => bedOf(numberOf(id)) < low).sort((a, b) => numberOf(b) - numberOf(a) || a - b).slice(0, 2); for (const id of back) sea.splice(sea.indexOf(id), 1);
    for (const id of sea) { const h = bedOf(numberOf(id)); if (h < low) continue; const o = place(s, g, h - 0.05, h + 0.05, 44, all); if (o) { all.push(o); s.items.push(piece(id, o.x, o.y)); } }
    // By a calm sea fewer lures, herons and seals: one has longer there, and would only meet them more often.
    const more = s.sea && here > 2 ? 1 : 0; for (let k = 0; k < (ev === 4 ? 0 : (s.sea ? Math.min(7, s.tide - 1) : Math.floor(s.tide / 2)) + (ev === 3 ? 8 : 0)); k++) { const o = place(s, g, low, 0.75, 70, all); if (o) { all.push(o); s.items.push({ id: 100 + s.next++, x: Math.round(o.x), y: Math.round(o.y), kind: Math.floor(roll(s) * 4), num: 9, fake: 1, chest: 0, ask: 0 }); } }
    // Herons stand where most went the tide before, seals where they like.
    const warm = s.tracks.map((v, i) => [v, i]).filter(([v]) => v > 40).sort((a, b) => b[0] - a[0] || a[1] - b[1]); s.herons = []; s.seals = [];
    for (let k = 0; k < (ev === 2 || ev === 4 ? 0 : Math.min(s.sea ? 5 : 2, Math.floor((s.tide + 1) / 2) + more)); k++) { const c = warm[k]?.[1], o = c === undefined ? place(s, g, low, 0.68, 260, s.herons) : { x: (c % 8 + 0.3 + roll(s) * 0.4) * W / 8, y: (Math.floor(c / 8) + 0.3 + roll(s) * 0.4) * WALL / 4 }; if (o) s.herons.push({ x: Math.round(o.x), y: Math.round(clamp(o.y, 40, WALL - 250)), t: Math.floor(roll(s) * 200), up: 0, aim: null }); }
    for (let k = 0; k < (ev === 4 ? 0 : Math.min(s.sea ? 4 : 2, Math.floor(s.tide / 2) + more) + (ev === 2 ? 4 : 0)); k++) { const o = place(s, g, low + 0.05, 0.7, 260, s.seals); if (o) s.seals.push({ x: Math.round(o.x), y: Math.round(o.y), wake: 0, run: 0, dir: -1, drift: 0 }); }
    for (const o of guards) s.herons.push({ x: Math.round(clamp(o.x, 40, W - 40)), y: Math.round(clamp(o.y, 40, WALL - 150)), t: Math.floor(roll(s) * 200), up: 0, aim: null });
    s.tracks = s.tracks.map(() => 0);
    // Two posts to a row, left and right; a row the sea does not lay bare is not there.
    s.posts = []; POSTS.forEach((h, row) => { if (h < low) return; for (const side of [0, 1]) { const o = place(s, g, h - 0.03, h + 0.03, 0, s.posts, side); if (o) s.posts.push({ x: Math.round(o.x), y: Math.round(o.y), row }); } });
    s.grey = s.tide >= 3 && ev !== 4 ? { x: W / 2, y: -80, up: 0, lie: 0, wait: 120, by: -1, tx: 0, ty: 0, holds: back } : null;
    for (const p of s.players) { p.got = 0; p.planks = 3; }
    tell(s, 'tide', -1, W / 2, WALL, s.tide);
}

/** The sea is home again: now the wall. The next tide comes when the wave is over and everybody has said so. */
function settle(s) {
    // A bad beach does not decide the night: up to LEAST pieces the surf itself washes to the wall, those that lay nearest.
    const near = s.items.filter((i) => !i.chest && !i.fake).sort((a, b) => b.y - a.y || a.id - b.id); for (const { wall } of partsOf(s)) for (; wall.came + wall.surf < LEAST && near.length; wall.surf++) wall.foot.push(near.shift().id);
    s.phase = 'wall'; s.ready = [0, 0, 0, 0]; s.herons = []; s.seals = []; s.grey = null; s.items = []; s.players.forEach((p) => { p.load = []; p.posts = []; p.y = WALL + 40; p.held = p.enough = 0; }); }
/** What the wave does next at one wall, once all behind it are ready: strike by strike, and then the ebb. */
function wave(s, o) {
    const side = sideOf(s, o), w = o.wall, say = (kind, n) => tell(s, kind, -1, W / 2, WALL, n, side), hit = (r) => { o.rest = 1.5 * FPS; const cost = r.held ? 0 : Math.min(o.lamps, w.storm > BLOWS ? Math.ceil(o.lamps / 2) : w.storm ? 1 : costOf(r.strength, r.weight)); o.lamps -= cost; say(r.held ? 'held' : 'dark', cost); }; s.players.forEach((p, n) => { if (p.side === side) s.ready[n] = 0; });
    if (w.storm) { if (w.storm <= BLOWS) { hit(blow(w)); if (w.storm === BLOWS) lean(w, heaviest([...w.foot, ...w.spots.flatMap((q) => q.ids)])); if (o.lamps > 0 && w.storm <= BLOWS) return; } through(s, o); return; }
    if (w.at < w.strikes.length) { hit(strike(w)); if (o.lamps > 0) return; }
    o.out = 5 - w.strikes.filter((_, i) => w.hits[i]).length; if (!o.out && o.lamps < LAMPS) { o.lamps++; w.lit = 1; say('relit', 1); }
    if (o.lamps > 0 && s.tide >= TIDES) { storm(w, s.tide, weightOf(s, side), s.sea, share(s)); w.found = o.lamps; say('storm', 0); return; } through(s, o);
}
/** How hard the grey one will come after the last tide, called as it is now. It is told while that can still be built for. */
export const stormAhead = (s) => blowsOf(TIDES, weightOf(s, s.side ?? 0), s.sea, share(s), s.wall.dare);
/** One wall is through with this tide. When all are, the sea draws back again, or the night is over. */
function through(s, o) {
    o.done = 1; const all = partsOf(s); if (!all.every((q) => q.done)) return; s.sums.push({ tide: s.tide, out: all.reduce((v, q) => v + q.out, 0), by: s.players.map((p) => p.got) });
    if (s.tide >= TIDES || all.some((q) => q.lamps <= 0)) { s.over = s.frame; return; } for (const q of all) ebb(q.wall, DRY / all.length); turn(s);
}
/** Of two walls the one with more lamps has won, and with as many the one that held back more: 0, 1, or -1 for neither. */
export const winner = (s) => { const d = s.lamps - s.other.lamps || s.wall.held - s.other.wall.held; return d > 0 ? 0 : d < 0 ? 1 : -1; };

function drop(s, p, i, at) { s.items.push(piece(i.id, clamp(at.x, 20, W - 20), clamp(at.y, 20, WALL - 12))); }
function store(s, p, n) {
    if (!p.load.length) { p.posts = []; return; } let v = 0; for (const i of p.load) v += i.num; const clamps = p.load.length >= 3 ? p.posts.length : 0;
    const { wall } = mine(s, p); wall.foot.push(...p.load.map((i) => i.id)); for (const i of p.load) wall.by[i.id] = n; wall.came += p.load.length; wall.clamps += clamps; p.got += v; p.bank += v; p.best = Math.max(p.best, v); tell(s, p.load.length >= 4 || clamps > 1 ? 'haul' : 'home', n, p.x, p.y, v); if (clamps) tell(s, 'clamp', n, p.x, p.y - 34, clamps); else if (p.posts.length) tell(s, 'loose', n, p.x, p.y - 34); p.load = []; p.posts = [];
}

/** Whether the bell has rung: the posts can be lit from a little before the sea turns until it is home. */
export const litAt = (s) => { const t = tideOf(s.tide), f = s.f - t.ebb - t.slack; return f > -BELL && f < t.back; };

function move(s, p, n, input, g, level, part) {
    const pressed = input & ~p.was; p.was = input; if (p.cool) p.cool--; if (p.loud) p.loud--; if (p.dash) p.dash--;
    const role = (input >> ROLE) & 3; if (p.y > WALL && role !== p.role && !p.load.length) p.role = role;
    if (p.held) { p.held--; return; }
    let x = (input & 2 ? 1 : 0) - (input & 1 ? 1 : 0), y = (input & 8 ? 1 : 0) - (input & 4 ? 1 : 0); if (x && y) { x *= 0.70710678; y *= 0.70710678; }
    const h = heightAt(g, p.x, p.y), plank = s.planks.some((k) => Math.abs(k.x - p.x) < 34 && Math.abs(k.y - p.y) < 60), depth = plank ? 0 : Math.max(0, level - h);
    // Too deep to stand: it carries one home, and the load is left for the next ebb.
    if (depth > DEEP) { for (const i of p.load) drop(s, p, i, { x: p.x + (roll(s) - 0.5) * 120, y: p.y + (roll(s) - 0.3) * 90 }); if (p.load.length || p.y < WALL - 60) { p.wet++; tell(s, 'swept', n, p.x, WALL - 30, p.load.length + 100 * p.posts.length); } p.load = []; p.posts = []; p.held = 50; p.dash = 0; p.y = WALL + 30; return; }
    p.moving = x || y ? 1 : 0; if (p.moving) { p.dx = x; p.dy = y; }
    const v = SPEED * (p.dash ? 2.3 : 1 - p.load.length * 0.1) * (1 - depth / DEEP * 0.45);
    p.x = clamp(p.x + x * v, 16, W - 16); p.y = clamp(p.y + y * v, 16, H - 20);
    if (p.y > WALL) { store(s, p, n); if (!p.moving) for (const q of s.players) if (q !== p && q.here && q.y > WALL && far(p, q) < 44) p.x = clamp(p.x + (p.x > q.x || p.x === q.x && p.role > q.role ? 1 : -1) * 1.5, 16, W - 16); }
    else if (part !== 'rest' && s.frame % 10 === 0) s.tracks[Math.min(3, Math.floor(p.y / (WALL / 4))) * 8 + Math.min(7, Math.floor(p.x / (W / 8)))]++;
    if (input & KEYS.act) {
        // Held down it goes on: one thing after another, a chest little by little.
        const near = under(s, p);
        if (near?.chest) { near.ask++; if (near.ask >= 3 * FPS) open(s, near, n); } else if (near && ++p.busy >= 7) { p.busy = 0; if (near.fake) { p.held = 130; s.items.splice(s.items.indexOf(near), 1); tell(s, 'lure', n, p.x, p.y); } else { // Full, it takes what makes a better hand, and lays down what helps least.
            const next = [...p.load, { id: near.id, kind: near.kind, num: near.num }], out = next.length > holds(p) ? spare(next).which : -1;
            if (out < next.length - 1) { p.load = next.filter((_, k) => k !== out); s.items.splice(s.items.indexOf(near), 1); if (out >= 0) drop(s, p, next[out], { x: p.x - p.dx * 46, y: p.y - p.dy * 46 }); tell(s, out < 0 ? 'take' : 'swap', n, p.x, p.y, near.num); } } }
    } else p.busy = 0;
    if (litAt(s)) for (const o of s.posts) if (!p.posts.includes(o.row) && far(o, p) < 42) { p.posts.push(o.row); tell(s, 'post', n, o.x, o.y, p.posts.length); }
    if (pressed & KEYS.power && !p.cool) power(s, p, n);
}
function power(s, p, n) {
    if (p.role === 0) p.dash = 26;
    else if (p.role === 1) { if (!p.load.length) return; const at = (k) => ({ x: p.x + (k % 3 - 1) * 26, y: p.y + 250 + Math.floor(k / 3) * 26 }), load = p.load; p.load = load.filter((_, k) => at(k).y >= WALL - 12); load.forEach((i, k) => { if (!p.load.includes(i)) drop(s, p, i, at(k)); });
        // What flies over the wall is brought home, with the clamps that go with it.
        if (p.load.length) { const lit = p.load.length < 3 ? p.posts : []; if (lit.length) p.posts = []; store(s, p, n); p.posts = lit; } }
    else if (p.role === 2) p.loud = 80;
    else { if (!p.planks) return; p.planks--; s.planks.push({ x: Math.round(p.x + p.dx * 30), y: Math.round(p.y + p.dy * 50) }); }
    p.cool = COOL[p.role]; tell(s, ROLES[p.role].power.toLowerCase(), n, p.x, p.y);
}
function open(s, c, n) { s.items.splice(s.items.indexOf(c), 1); c.holds.forEach((id, k) => s.items.push(piece(id, clamp(c.x + (k - 1) * 40, 20, W - 20), Math.min(WALL - 12, c.y + (k % 2) * 34)))); tell(s, 'open', n, c.x, c.y); }

/** Head down for 1.7 s, up for 2; what moves near it then is struck at, where it is going, half a second later. */
export const headUp = (h) => h.t % 222 >= 102;
function heron(s, h, level, g) {
    h.t++; if (level - heightAt(g, h.x, h.y) > 0.1) { h.aim = null; return; }           // it stands no deeper, and is off
    if (h.aim) {
        if (--h.up > 0) return; const a = h.aim; h.aim = null; h.t = 0; tell(s, 'strike', -1, a.x, a.y);
        for (const c of s.items.filter((i) => i.chest && far(i, a) < 56)) { open(s, c, a.by); tell(s, 'beak', a.by, c.x, c.y); }
        s.players.forEach((p, n) => { if (p.here && p.y < WALL && far(p, a) < 34) { p.held = 70; p.dash = 0; const i = p.load.pop(); if (i) drop(s, p, i, { x: p.x + 40, y: p.y + 20 }); tell(s, 'struck', n, p.x, p.y, i ? 1 : 0); } }); return;
    }
    let who = -1, best = 1e9; s.players.forEach((p, n) => { if (!p.here || p.y > WALL || p.held) return; const d = far(p, h); if (p.loud ? d < 420 : headUp(h) && p.moving && d < HERON) { const w = d - (p.loud ? 1000 : 0); if (w < best) { best = w; who = n; } } });
    if (who >= 0) { const p = s.players[who], lead = p.moving ? 34 * SPEED * 0.8 : 0; h.aim = { x: Math.round(p.x + p.dx * lead), y: Math.round(p.y + p.dy * lead), by: who }; h.up = 34; }
}
function seal(s, k, part, level, g) {
    if (k.run) {
        k.run--; k.y += k.dir * 5.2; k.x = clamp(k.x + k.drift, 30, W - 30);
        for (const i of s.items) if (i.chest && far(i, k) < 46) { i.y = Math.round(k.y + k.dir * 40); i.x = Math.round(k.x); i.by = k.by; }
        s.players.forEach((p, n) => { if (p.here && !p.held && far(p, k) < 34) { p.y = clamp(p.y + k.dir * 5.2, 16, H - 20); p.rode++; if (p.rode === 45 && k.dir > 0) tell(s, 'rode', n, p.x, p.y); if (p.y > WALL) store(s, p, n); } });
        for (const c of s.items.filter((i) => i.chest && i.y > WALL - 40)) { const p = s.players[c.by ?? 0]; s.items.splice(s.items.indexOf(c), 1); const v = c.holds.reduce((a, id) => a + numberOf(id), 0); mine(s, p).wall.foot.push(...c.holds); for (const id of c.holds) mine(s, p).wall.by[id] = c.by ?? 0; mine(s, p).wall.came += c.holds.length; p.got += v; p.bank += v; tell(s, 'shoved', c.by ?? 0, c.x, c.y, v); }
        if (k.y < 30 || k.y > WALL - 40 || level - heightAt(g, k.x, k.y) > 0.16) k.run = 0; if (!k.run) for (const p of s.players) p.rode = 0; return;
    }
    if (k.wake) { if (!--k.wake) k.run = 110; return; }
    if (k.tired) { k.tired--; return; }
    s.players.forEach((p, n) => { if (k.wake || !p.here || p.y > WALL) return; if (far(p, k) < (p.loud ? 420 : 78)) { k.wake = 48; k.by = n; k.dir = part === 'back' ? 1 : -1; k.drift = clamp((k.x - p.x) * 0.02, -1.2, 1.2); k.tired = 200; tell(s, 'wake', n, k.x, k.y); } });
}

/** What the hand takes: of all within reach the nearest that makes a set with what is carried, or else the nearest. A lure is looked at like any other. */
export function under(s, p) {
    const all = s.items.filter((i) => far(i, p) < REACH + (i.chest ? 28 : 0)).sort((a, b) => far(a, p) - far(b, p) || a.id - b.id);
    return p.load.length > 1 && all.length > 1 && all.find((i) => !i.chest && joins(p.load, i)) || all[0];
}

/** What it carries, and where. */
export const onBack = (q) => (q?.holds ?? []).map((id, k) => piece(id, q.x + (k ? 19 : -19), q.y));

/** Along the water's edge after the heaviest load; it rises for 0.9 s, throws itself 190 up the sand, and lies there for 3. */
function grey(s, q, part, level, g) {
    if (part !== 'back') { q.y = -80; return; }
    if (q.lie) { q.lie--; if (level - heightAt(g, q.x, q.y) > DEEP * 1.5) q.lie = Math.min(q.lie, 20); if (!q.lie) { q.wait = 100; q.by = -1; } return; }
    if (q.up) {
        if (--q.up) return; const x0 = q.x, y0 = q.y; q.x = q.tx; q.y = q.ty; q.lie = 180; tell(s, 'lunge', -1, q.x, q.y);
        const on = (o) => { const a = q.tx - x0, b = q.ty - y0, l = a * a + b * b || 1, u = clamp(((o.x - x0) * a + (o.y - y0) * b) / l, 0, 1); return far(o, { x: x0 + a * u, y: y0 + b * u }) < 42; };
        for (const c of s.items.filter((i) => i.chest && on(i))) open(s, c, q.by); let hit = 0; s.players.forEach((p, n) => { if (!p.here || p.y > WALL || !on(p)) return; const had = p.load.length; hit = 1; p.held = 60; p.dash = 0; for (let k = 0; k < 2; k++) { const i = p.load.pop(); if (i) drop(s, p, i, { x: p.x + 60 - k * 120, y: p.y + 60 }); } tell(s, 'struck', n, p.x, p.y, 10 + had - p.load.length); });
        if (hit) return; tell(s, 'missed', q.by, s.players[q.by].x, s.players[q.by].y);
        // It met nobody: what it carried slides off, and lies on both sides of it.
        onBack(q).forEach((i, k) => drop(s, null, i, { x: q.x + (k ? 72 : -72), y: q.y + 96 })); q.holds = []; return;
    }
    // Its place is where the water is just deep enough, on the line of whom it is after.
    let by = -1, best = 0; s.players.forEach((p, n) => { if (!p.here || p.y > WALL) return; let v = 1 + (p.loud ? 100 : 0); for (const i of p.load) v += i.num; if (v > best) { best = v; by = n; } }); if (by < 0) return;
    const p = s.players[by]; q.by = by; q.x += clamp(p.x - q.x, -3.4, 3.4); let y = 0; while (y < WALL - 40 && level - heightAt(g, q.x, y) > 0.05) y += 12; y -= 30; if (q.y < -60) q.y = y - 60; q.y += clamp(y - q.y, -4, 4);
    if (q.wait) { q.wait--; return; } const d = far(p, q); if (d < 320 && p.y > q.y) { const l = Math.min(1, 210 / d); q.up = 54; const on = p.moving ? 54 * SPEED * (1 - p.load.length * 0.06) * 0.9 : 0; q.tx = Math.round(q.x + (p.x + p.dx * on - q.x) * l); q.ty = Math.round(q.y + (p.y + p.dy * on - q.y) * l); tell(s, 'rise', by, q.x, q.y); }
}

/** Who goes keeps what was carried. */
export function away(s, n) { const p = s.players[n]; if (!p.here) return; p.here = 0; s.ready[n] = 0; store(s, p, n); }

/** Whether all people have had enough of this tide; the mates then come home too. */
const STAY = 90 * FPS;
export const ENOUGH = 30, enough = (s) => s.players.some((p) => p.here && !p.mate) && s.players.every((p) => !p.here || p.mate || p.enough >= ENOUGH);
export function tick(s, inputs) {
    s.frame++; if (s.over) { for (const o of partsOf(s)) if (o.rest) o.rest--; return; }
    if (s.phase === 'wall') {
        s.players.forEach((p, n) => { if (!(inputs[n] & KEYS.here)) away(s, n); else if (!p.here) { choose(s, p); p.here = 1; } });
        if (hereOf(s)) partsOf(s).forEach((o, side) => { const who = s.players.map((p, n) => (p.here && p.side === side ? n : -1)).filter((n) => n >= 0); if (o.rest) o.rest--; else if (!o.done && s.phase === 'wall' && who.every((n) => s.ready[n])) wave(s, o); }); return;
    }
    const g = groundOf(s.seed), level = levelAt(s.tide, s.f), part = partOf(s.tide, s.f);
    s.players.forEach((p, n) => {
        const input = inputs[n] | 0;
        if (!(input & KEYS.here)) { away(s, n); return; }
        if (!p.here) { choose(s, p); p.here = 1; p.y = WALL + 40; p.held = 0; p.was = input; }
        move(s, p, n, input, g, level, part);
    });
    for (const h of s.herons) heron(s, h, level, g); for (const k of s.seals) seal(s, k, part, level, g); if (s.grey) grey(s, s.grey, part, level, g);
    // Who is home and holds the take key there has had enough of this tide. When all people have, and everybody is home, it need not be waited out.
    s.players.forEach((p) => { p.enough = !p.here || p.mate || part === 'ebb' || p.y <= WALL || p.load.length ? 0 : p.enough >= ENOUGH ? ENOUGH : p.was & KEYS.act ? p.enough + 1 : 0; });
    if (enough(s) && s.players.every((p) => !p.here || p.y > WALL && !p.load.length)) { s.f = lengthOf(s.tide) - tideOf(s.tide).rest + FPS; settle(s); return; }
    // On a calm sea nobody's first tide runs away while they still find out what to do: the sea waits at its lowest until everybody has taken a first piece.
    if (!s.sea && s.tide === 1 && s.f === tideOf(1).ebb && s.stay < STAY && s.players.some((p) => p.here && !p.mate && !p.got && !p.load.length)) { s.stay++; return; }
    // A calm sea takes its time: half as long again for the same way. Whoever runs is as quick as ever.
    if (!s.sea && s.frame % 3 === 0) return;
    if (s.f === tideOf(s.tide).ebb + tideOf(s.tide).slack - BELL + 1) tell(s, 'bell', -1, W / 2, WALL);
    s.f++; if (s.f === lengthOf(s.tide) - tideOf(s.tide).rest + FPS) settle(s);
}
