// rules.js — Low Water, all of it that counts: tick(state, inputs) and nothing else changes a night. No clock, no page, no chance but the state's own.
//
// The sea draws back. What it leaves lies the better the farther out. When it turns, a bell rings and the posts can be lit: each of the three rows makes
// what you carry worth more, the farthest is the first to drown, and home is past the others. Be over the wall before the water. The wall needs so much salvage by the end of each tide, from everybody together; what is short puts out lamps.
//
// Creatures have habits, and each habit is of use:
//   heron   head down it sees nothing; head up it strikes where a mover will be. Its beak opens chests. It stands where people walked most the tide before.
//   seal    woken, it makes for the water by the straight way; when the water comes back, for the shore. What is before it goes along: chests, and people.
//   the grey one   swims behind the edge of the water when it comes back, after the heaviest load. It lifts its head, and throws itself up the sand at where
//           that load is. Then it lies there a while, and nothing goes on under it.
//   lure    looks like salvage. Salvage winks twice, a lure three times. It holds a foot for a while.
import { layOut, spare } from './hand.js';
import { DEEP, FPS, H, W, WALL, groundOf, heightAt, lengthOf, levelAt, partOf, roll, tideOf } from './shore.js';

export const KEYS = { left: 1, right: 2, up: 4, down: 8, act: 16, power: 32, here: 64 }, ROLE = 7;      // an input: the keys, and the role from bit 7
export const ROLES = [
    { id: 'runner', name: 'Runner', power: 'Dash', does: 'a burst of speed, however much you carry' },
    { id: 'hauler', name: 'Hauler', power: 'Heave', does: 'carries nine; throws the load ten steps shorewards, where anyone may pick it up' },
    { id: 'whistler', name: 'Whistler', power: 'Whistle', does: 'herons strike at you and seals wake, wherever they are looking' },
    { id: 'planker', name: 'Planker', power: 'Plank', does: 'lays a way over water that carries everybody, three a tide' },
];
export const TIDES = 7, LAMPS = 10, POSTS = [0.63, 0.43, 0.23], TIMES = [1, 1.5, 2, 3], BELL = 3 * FPS, REACH = 30, HERON = 175, SPEED = 3.1;
const COOL = [4 * FPS, 7 * FPS, 8 * FPS, 2 * FPS], clamp = (v, a, b) => Math.min(b, Math.max(a, v)), far = (a, b) => { const x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); };
export const holds = (p) => (p.role === 1 ? 9 : 6);
/** What a load is worth: by how many rows of posts its carrier has lit on this way home. */
export const worthOf = (p) => { return Math.round(layOut(p.load).points * TIMES[p.posts.length]); };

/** A night. `seats` up to four; who is not here holds nobody up. `teams`: which side each is on (all on one: together). */
export function createNight({ seed = 1, seats = 4, teams = [0, 0, 0, 0], sea = 1, here = [] } = {}) {
    const s = { seed, sea, rng: Math.imul(seed, 48271) | 0, frame: 0, tide: 0, f: 0, over: 0, lamps: [LAMPS, LAMPS], bank: [0, 0], need: 0, next: 1, players: [], items: [], herons: [], seals: [], planks: [], posts: [], grey: null, tracks: new Array(32).fill(0), moments: [], sums: [] };
    for (let i = 0; i < seats; i++) s.players.push({ here: here[i] ?? 0, team: teams[i] ?? 0, role: i, x: W / 2 + (i - 1.5) * 90, y: WALL + 40, dx: 0, dy: -1, load: [], posts: [], busy: 0, held: 0, cool: 0, dash: 0, loud: 0, planks: 3, was: 0, bank: 0, got: 0, wet: 0, best: 0, rode: 0 });
    turn(s); return s;
}
const hereOf = (s, team = -1) => s.players.filter((p) => p.here && (team < 0 || p.team === team)).length;
const tell = (s, kind, player, x, y, n = 0) => { s.moments.push({ f: s.frame, kind, player, x: Math.round(x), y: Math.round(y), n }); if (s.moments.length > 24) s.moments.shift(); };

/** What a tide has to bring in, for as many as are here at its start; `sea` is how strong a sea was chosen. */
export const SEAS = [0.4, 1, 1.4], needOf = (tide, here, sea = 1) => Math.round(SEAS[sea] * (24 + 22 * tide) * (0.3 + 0.7 * Math.max(1, here)));

/** A place the tide will lay bare between two heights, away from others. */
function place(s, g, lo, hi, room, others, side = -1) {
    let best = null;
    for (let k = 0; k < 40; k++) { const o = { x: side < 0 ? 60 + roll(s) * (W - 120) : W * (0.08 + side * 0.46 + roll(s) * 0.38), y: 90 + roll(s) * (WALL - 160) }, h = heightAt(g, o.x, o.y); if (h < lo || h > hi) continue; best = o; if (others.every((q) => far(q, o) > room)) return o; }
    return best;
}
function put(s, o, num, fake = 0, chest = 0) { if (o) s.items.push({ id: s.next++, x: Math.round(o.x), y: Math.round(o.y), kind: Math.floor(roll(s) * 4), num, fake, chest, ask: 0 }); }

/** A new tide: what lies out there, and who stands about. */
function turn(s) {
    s.tide++; s.f = 0; const g = groundOf(s.seed), t = tideOf(s.tide), here = Math.max(1, hereOf(s)), low = t.low + 0.03, all = [];
    s.need = needOf(s.tide, Math.max(1, hereOf(s, 0)), s.sea); s.items = s.items.filter((i) => !i.fake).slice(-14); s.planks = [];
    const add = (lo, hi, num, fake, chest) => { const o = place(s, g, lo, hi, 44, all); if (o) { all.push(o); put(s, o, num, fake, chest); } };
    // Far more than anybody can bring in: near the wall ones and twos, and the nines where the water turns.
    for (let k = 0; k < 26 + here * 8; k++) { const u = roll(s), h = 0.8 - (0.8 - low) * u; add(h - 0.05, h + 0.05, clamp(Math.round(0.6 + (0.84 - h) / (0.84 - low) * (3.5 + s.tide * 0.8) + roll(s) * 1.2), 1, 9), 0, 0); }
    for (let k = 0; k < 1 + (here + s.tide) / 3; k++) add(low, low + 0.25, 0, 0, 1);
    for (let k = 0; k < Math.min(7, s.tide - 1); k++) add(low, 0.75, 9, 1, 0);
    // Herons stand where most went the tide before, seals where they like.
    const warm = s.tracks.map((v, i) => [v, i]).filter(([v]) => v > 40).sort((a, b) => b[0] - a[0] || a[1] - b[1]); s.herons = []; s.seals = [];
    for (let k = 0; k < Math.min(5, Math.floor((s.tide + 1) / 2) + (here > 2 ? 1 : 0)); k++) { const c = warm[k]?.[1], o = c === undefined ? place(s, g, low, 0.68, 260, s.herons) : { x: (c % 8 + 0.3 + roll(s) * 0.4) * W / 8, y: (Math.floor(c / 8) + 0.3 + roll(s) * 0.4) * WALL / 4 }; if (o) s.herons.push({ x: Math.round(o.x), y: Math.round(clamp(o.y, 40, WALL - 150)), t: Math.floor(roll(s) * 200), up: 0, aim: null }); }
    for (let k = 0; k < Math.min(4, Math.floor(s.tide / 2) + (here > 2 ? 1 : 0)); k++) { const o = place(s, g, low + 0.05, 0.7, 260, s.seals); if (o) s.seals.push({ x: Math.round(o.x), y: Math.round(o.y), wake: 0, run: 0, dir: -1, drift: 0 }); }
    s.tracks = s.tracks.map(() => 0);
    // Two posts to a row, left and right; a row the sea does not lay bare is not there.
    s.posts = []; POSTS.forEach((h, row) => { if (h < low) return; for (const side of [0, 1]) { const o = place(s, g, h - 0.03, h + 0.03, 0, s.posts, side); if (o) s.posts.push({ x: Math.round(o.x), y: Math.round(o.y), row }); } });
    s.grey = s.tide >= 3 ? { x: W / 2, y: -80, up: 0, lie: 0, wait: 240, by: -1, tx: 0, ty: 0 } : null;
    for (const p of s.players) { p.got = 0; p.planks = 3; }
    tell(s, 'tide', -1, W / 2, WALL, s.tide);
}

/** A tide is over: what the wall lacks puts out lamps. */
function settle(s) {
    const got = [0, 0]; for (const p of s.players) got[p.team] += p.got;
    const teams = s.players.some((p) => p.here && p.team) ? [0, 1] : [0], sum = { tide: s.tide, need: s.need, got, out: [0, 0], by: s.players.map((p) => p.got) };
    for (const t of teams) { const need = needOf(s.tide, Math.max(1, hereOf(s, t)), s.sea), out = Math.min(4, Math.ceil(Math.max(0, need - got[t]) / need * 5)); sum.out[t] = out; s.lamps[t] = Math.max(0, s.lamps[t] - out); if (!out && got[t] >= need * 1.5) { s.lamps[t] = Math.min(LAMPS, s.lamps[t] + 1); tell(s, 'relit', -1, W / 2, WALL, 1); } if (out) tell(s, 'dark', -1, W / 2, WALL, out); }
    s.sums.push(sum); if (s.tide >= TIDES || teams.every((t) => !s.lamps[t])) s.over = s.frame;
}

function drop(s, p, i, at) { s.items.push({ id: s.next++, x: Math.round(clamp(at.x, 20, W - 20)), y: Math.round(clamp(at.y, 20, WALL - 12)), kind: i.kind, num: i.num, fake: 0, chest: 0, ask: 0 }); }
function store(s, p, n) {
    if (!p.load.length) { p.posts = []; return; } const v = worthOf(p); p.got += v; p.bank += v; s.bank[p.team] += v; p.best = Math.max(p.best, v); tell(s, p.load.length >= 5 || p.posts.length === 3 ? 'haul' : 'home', n, p.x, p.y, v); p.load = []; p.posts = [];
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
    if (depth > DEEP) { for (const i of p.load) drop(s, p, i, { x: p.x + (roll(s) - 0.5) * 120, y: p.y + (roll(s) - 0.3) * 90 }); if (p.load.length || p.y < WALL - 60) { p.wet++; tell(s, 'swept', n, p.x, p.y, p.load.length); } p.load = []; p.posts = []; p.held = 50; p.dash = 0; p.y = WALL + 30; return; }
    p.moving = x || y ? 1 : 0; if (p.moving) { p.dx = x; p.dy = y; }
    const v = SPEED * (p.dash ? 2.3 : 1 - p.load.length * (p.role === 1 ? 0.045 : 0.075)) * (1 - depth / DEEP * 0.45);
    p.x = clamp(p.x + x * v, 16, W - 16); p.y = clamp(p.y + y * v, 16, H - 20);
    if (p.y > WALL) store(s, p, n);
    else if (part !== 'rest' && s.frame % 10 === 0) s.tracks[Math.min(3, Math.floor(p.y / (WALL / 4))) * 8 + Math.min(7, Math.floor(p.x / (W / 8)))]++;
    if (input & KEYS.act) {
        // Held down it goes on: one thing after another, a chest little by little.
        const near = s.items.filter((i) => far(i, p) < REACH + (i.chest ? 14 : 0)).sort((a, b) => far(a, p) - far(b, p) || a.id - b.id)[0];
        if (near?.chest) { near.ask++; if (near.ask >= 3 * FPS) open(s, near, n); } else if (near && ++p.busy >= 12) { p.busy = 0; if (near.fake) { p.held = 130; s.items.splice(s.items.indexOf(near), 1); tell(s, 'lure', n, p.x, p.y); } else { // Full, it takes what makes a better hand, and lays down what helps least.
            const next = [...p.load, { kind: near.kind, num: near.num }], out = next.length > holds(p) ? spare(next).which : -1;
            if (out < next.length - 1) { p.load = next.filter((_, k) => k !== out); s.items.splice(s.items.indexOf(near), 1); if (out >= 0) drop(s, p, next[out], { x: p.x - p.dx * 46, y: p.y - p.dy * 46 }); tell(s, out < 0 ? 'take' : 'swap', n, p.x, p.y, near.num); } } }
    } else p.busy = 0;
    if (litAt(s)) for (const o of s.posts) if (!p.posts.includes(o.row) && far(o, p) < 42) { p.posts.push(o.row); tell(s, 'post', n, o.x, o.y, p.posts.length); }
    if (pressed & KEYS.power && !p.cool) power(s, p, n);
}
function power(s, p, n) {
    if (p.role === 0) p.dash = 26;
    else if (p.role === 1) { if (!p.load.length) return; p.load.forEach((i, k) => { const o = { x: p.x + (k % 3 - 1) * 26, y: p.y + 250 + Math.floor(k / 3) * 26 }; if (o.y >= WALL - 12) { p.got += i.num; p.bank += i.num; s.bank[p.team] += i.num; } else drop(s, p, i, o); }); p.load = []; }
    else if (p.role === 2) p.loud = 80;
    else { if (!p.planks) return; p.planks--; s.planks.push({ x: Math.round(p.x + p.dx * 30), y: Math.round(p.y + p.dy * 50) }); }
    p.cool = COOL[p.role]; tell(s, ROLES[p.role].power.toLowerCase(), n, p.x, p.y);
}
function open(s, c, n) { s.items.splice(s.items.indexOf(c), 1); for (let k = 0; k < 3; k++) put(s, { x: c.x + (k - 1) * 40, y: c.y + (k % 2) * 34 }, 6 + Math.floor(roll(s) * 4)); tell(s, 'open', n, c.x, c.y); }

/** Head down for 1.7 s, up for 2; what moves near it then is struck at, where it is going, half a second later. */
export const headUp = (h) => h.t % 222 >= 102;
function heron(s, h, level, g) {
    h.t++; if (level - heightAt(g, h.x, h.y) > 0.1) { h.aim = null; return; }           // it stands no deeper, and is off
    if (h.aim) {
        if (--h.up > 0) return; const a = h.aim; h.aim = null; h.t = 0; tell(s, 'strike', -1, a.x, a.y);
        for (const c of s.items.filter((i) => i.chest && far(i, a) < 56)) { open(s, c, a.by); tell(s, 'beak', a.by, c.x, c.y); }
        s.players.forEach((p, n) => { if (p.here && p.y < WALL && far(p, a) < 34) { p.held = 70; p.dash = 0; const i = p.load.pop(); if (i) drop(s, p, i, { x: p.x + 40, y: p.y + 20 }); tell(s, 'struck', n, p.x, p.y); } }); return;
    }
    let who = -1, best = 1e9; s.players.forEach((p, n) => { if (!p.here || p.y > WALL || p.held) return; const d = far(p, h); if (p.loud ? d < 420 : headUp(h) && p.moving && d < HERON) { const w = d - (p.loud ? 1000 : 0); if (w < best) { best = w; who = n; } } });
    if (who >= 0) { const p = s.players[who], lead = p.moving ? 34 * SPEED * 0.8 : 0; h.aim = { x: Math.round(p.x + p.dx * lead), y: Math.round(p.y + p.dy * lead), by: who }; h.up = 34; }
}
function seal(s, k, part, level, g) {
    if (k.run) {
        k.run--; k.y += k.dir * 5.2; k.x = clamp(k.x + k.drift, 30, W - 30);
        for (const i of s.items) if (i.chest && far(i, k) < 46) { i.y = Math.round(k.y + k.dir * 40); i.x = Math.round(k.x); i.by = k.by; }
        s.players.forEach((p, n) => { if (p.here && !p.held && far(p, k) < 34) { p.y = clamp(p.y + k.dir * 5.2, 16, H - 20); p.rode++; if (p.rode === 45 && k.dir > 0) tell(s, 'rode', n, p.x, p.y); if (p.y > WALL) store(s, p, n); } });
        for (const c of s.items.filter((i) => i.chest && i.y > WALL - 40)) { const p = s.players[c.by ?? 0]; s.items.splice(s.items.indexOf(c), 1); p.got += 24; p.bank += 24; s.bank[p.team] += 24; tell(s, 'shoved', c.by ?? 0, c.x, c.y, 24); }
        if (k.y < 30 || k.y > WALL - 40 || level - heightAt(g, k.x, k.y) > 0.16) k.run = 0; if (!k.run) for (const p of s.players) p.rode = 0; return;
    }
    if (k.wake) { if (!--k.wake) k.run = 110; return; }
    if (k.tired) { k.tired--; return; }
    s.players.forEach((p, n) => { if (k.wake || !p.here || p.y > WALL) return; if (far(p, k) < (p.loud ? 420 : 78)) { k.wake = 48; k.by = n; k.dir = part === 'back' ? 1 : -1; k.drift = clamp((k.x - p.x) * 0.02, -1.2, 1.2); k.tired = 200; tell(s, 'wake', n, k.x, k.y); } });
}

/** Along the water's edge after the heaviest load; it rises for 0.9 s, throws itself 190 up the sand, and lies there for 3. */
function grey(s, q, part, level, g) {
    if (part !== 'back') { q.y = -80; return; }
    if (q.lie) { q.lie--; if (level - heightAt(g, q.x, q.y) > DEEP * 1.5) q.lie = Math.min(q.lie, 20); if (!q.lie) { q.wait = 100; q.by = -1; } return; }
    if (q.up) {
        if (--q.up) return; const x0 = q.x, y0 = q.y; q.x = q.tx; q.y = q.ty; q.lie = 180; tell(s, 'lunge', -1, q.x, q.y);
        const on = (o) => { const a = q.tx - x0, b = q.ty - y0, l = a * a + b * b || 1, u = clamp(((o.x - x0) * a + (o.y - y0) * b) / l, 0, 1); return far(o, { x: x0 + a * u, y: y0 + b * u }) < 42; };
        for (const c of s.items.filter((i) => i.chest && on(i))) open(s, c, q.by); let hit = 0; s.players.forEach((p, n) => { if (!p.here || p.y > WALL || !on(p)) return; hit = 1; p.held = 60; p.dash = 0; for (let k = 0; k < 2; k++) { const i = p.load.pop(); if (i) drop(s, p, i, { x: p.x + 60 - k * 120, y: p.y + 60 }); } tell(s, 'struck', n, p.x, p.y); });
        if (!hit) tell(s, 'missed', q.by, s.players[q.by].x, s.players[q.by].y); return;
    }
    // Its place is where the water is just deep enough, on the line of whom it is after.
    let by = -1, best = 0; s.players.forEach((p, n) => { if (!p.here || p.y > WALL) return; let v = 1 + (p.loud ? 100 : 0); for (const i of p.load) v += i.num; if (v > best) { best = v; by = n; } }); if (by < 0) return;
    const p = s.players[by]; q.by = by; q.x += clamp(p.x - q.x, -3.4, 3.4); let y = 0; while (y < WALL - 40 && level - heightAt(g, q.x, y) > 0.05) y += 12; y -= 30; if (q.y < -60) q.y = y - 60; q.y += clamp(y - q.y, -4, 4);
    if (q.wait) { q.wait--; return; } const d = far(p, q); if (d < 250 && p.y > q.y) { const l = Math.min(1, 210 / d); q.up = 54; const on = p.moving ? 54 * SPEED * (1 - p.load.length * 0.06) * 0.9 : 0; q.tx = Math.round(q.x + (p.x + p.dx * on - q.x) * l); q.ty = Math.round(q.y + (p.y + p.dy * on - q.y) * l); tell(s, 'rise', by, q.x, q.y); }
}

/** Who goes keeps what was carried. */
export function away(s, n) { const p = s.players[n]; if (!p.here) return; p.here = 0; const v = worthOf(p); p.got += v; p.bank += v; s.bank[p.team] += v; p.load = []; p.posts = []; }

export function tick(s, inputs) {
    s.frame++; if (s.over) return;
    const g = groundOf(s.seed), level = levelAt(s.tide, s.f), part = partOf(s.tide, s.f);
    s.players.forEach((p, n) => {
        const input = inputs[n] | 0;
        if (!(input & KEYS.here)) { away(s, n); return; }
        if (!p.here) { p.here = 1; p.y = WALL + 40; p.held = 0; p.was = input; }
        move(s, p, n, input, g, level, part);
    });
    for (const h of s.herons) heron(s, h, level, g); for (const k of s.seals) seal(s, k, part, level, g); if (s.grey) grey(s, s.grey, part, level, g);
    if (s.f === tideOf(s.tide).ebb + tideOf(s.tide).slack - BELL + 1) tell(s, 'bell', -1, W / 2, WALL);
    s.f++; if (s.f === lengthOf(s.tide) - tideOf(s.tide).rest) settle(s); if (!s.over && s.f >= lengthOf(s.tide)) turn(s);
}
