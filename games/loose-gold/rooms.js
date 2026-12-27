// rooms.js — the three rooms of Loose Gold, and how one gets about in them. Whole
// numbers only (a tile is U wide), so that every computer comes to the same end.
export const U = 1024, WIDE = 20, DEEP = 11;
/** '#' a pillar, 'H' the hatch, 'P' where people begin, 'W' where wardens do, 'G' where the jewel comes up; 'o' a floor without coins. */
const PLANS = [[
    '....................',
    '..G.............W...',
    '....................',
    '....##........##....',
    '....##........##....',
    '.........##.........',
    '.........##.........',
    '....##........##oo..',
    '....##........##oooo',
    '.............PPooooo',
    '.............PPooHoo',
], [
    'W..................G',
    '....................',
    '..####....####......',
    '..#..........#......',
    '..#..........#..##..',
    '.......##.......##..',
    '..#....##....#......',
    '..#ooooo.....#......',
    '..####oo..####......',
    '....PPooooo.........',
    '....PPooHoo........W',
], [
    'oHoo...............W',
    'oooo##........##....',
    'PPoo##........##....',
    'PPoo....####........',
    '........#..#........',
    '..##..........##....',
    '..##....#..#..##....',
    '........####........',
    '....##........##....',
    'W...##........##..G.',
    '....................',
]];
const spots = (plan, c) => plan.flatMap((row, y) => [...row].flatMap((o, x) => (o === c ? [{ x: x * U + U / 2, y: y * U + U / 2 }] : [])));
export const ROOMS = PLANS.map((plan) => ({
    solid: plan.flatMap((row) => [...row].map((c) => c === '#')), hatch: spots(plan, 'H')[0], jewel: spots(plan, 'G')[0], people: spots(plan, 'P'), wardens: spots(plan, 'W'),
    /** Tiles on which coins may lie. */
    free: spots(plan, '.'),
}));

/** The 64 ways one can go, clockwise from the right, each U long. */
export const DIRS = 64, WAYS = Array.from({ length: DIRS }, (_, k) => [Math.round(Math.cos(k * Math.PI / 32) * U), Math.round(Math.sin(k * Math.PI / 32) * U)]);
export function towards(dx, dy) { let best = 0, most = -Infinity; for (let k = 0; k < DIRS; k++) { const d = WAYS[k][0] * dx + WAYS[k][1] * dy; if (d > most) { most = d; best = k; } } return best; }
export const far = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

export const solidAt = (room, x, y) => x < 0 || y < 0 || x >= WIDE * U || y >= DEEP * U || ROOMS[room].solid[Math.floor(y / U) * WIDE + Math.floor(x / U)];
const free = (room, x, y, r) => !solidAt(room, x - r, y - r) && !solidAt(room, x + r, y - r) && !solidAt(room, x - r, y + r) && !solidAt(room, x + r, y + r);
export const fits = free;
/** Goes `v` along way k; along a wall one slides. */
export function go(room, o, k, v, r) {
    const dx = Math.trunc(WAYS[k][0] * v / U), dy = Math.trunc(WAYS[k][1] * v / U);
    if (free(room, o.x + dx, o.y, r)) o.x += dx;
    if (free(room, o.x, o.y + dy, r)) o.y += dy;
}
/** Whether one can go straight from a to b, and not by a hair: there are only 64 ways. */
export function clear(room, a, b, wide) {
    const r = wide + 45, n = Math.ceil(far(a, b) / (U / 4));
    for (let i = 1; i < n; i++) if (!free(room, a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, r)) return false;
    return true;
}
/** How many tiles it is from everywhere to one tile; found once for each. (The rooms never change, so it is no part of the state.) */
const found = new Map();
export function field(room, x, y) {
    const to = Math.floor(y / U) * WIDE + Math.floor(x / U), key = room * 1000 + to;
    if (found.has(key)) return found.get(key);
    const d = new Array(WIDE * DEEP).fill(99), next = [to], { solid } = ROOMS[room]; d[to] = 0;
    for (let i = 0; i < next.length; i++) { const t = next[i], tx = t % WIDE; for (const n of [t - WIDE, tx < WIDE - 1 ? t + 1 : -1, t + WIDE, tx ? t - 1 : -1]) if (n >= 0 && n < d.length && !solid[n] && d[n] === 99) { d[n] = d[t] + 1; next.push(n); } }
    found.set(key, d); return d;
}
export const steps = (room, from, to) => field(room, to.x, to.y)[Math.floor(from.y / U) * WIDE + Math.floor(from.x / U)];
/** Which way leads from a to b, round the pillars. */
export function way(room, a, b, r) {
    if (clear(room, a, b, r)) return towards(b.x - a.x, b.y - a.y);
    const d = field(room, b.x, b.y), tx = Math.floor(a.x / U), ty = Math.floor(a.y / U);
    // (Along the shortest way, and straight to the farthest of its tiles that can be seen from here. Too near a corner to see any: to the middle of one's own tile first.)
    let t = ty * WIDE + tx, best = { x: tx * U + U / 2, y: ty * U + U / 2 };
    for (let k = 0; k < 7 && d[t] > 0; k++) {
        const x = t % WIDE, n = [t - WIDE, x < WIDE - 1 ? t + 1 : -1, t + WIDE, x ? t - 1 : -1].find((o) => o >= 0 && o < d.length && d[o] < d[t]); if (n === undefined) break;
        t = n; const to = { x: (t % WIDE) * U + U / 2, y: Math.floor(t / WIDE) * U + U / 2 };
        if (clear(room, a, to, r)) best = to; else break;
    }
    return towards(best.x - a.x, best.y - a.y);
}
