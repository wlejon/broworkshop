// extend.js: a room built onto a house of one storey: where it takes least away, with its walls, a window or a garage door.
//
//     const { room, beside, shut } = extend(building, { use: 'garage' });      // the building itself is changed

import { compassName } from './model.js';
import { USES } from './brief.js';
import { add, areaOf, clamp, dist, dot, inside, sub, unit } from './plane.js';

const WALL = 0.37, STEP = 0.25, snap = (v) => Math.round(v * 100) / 100;
/** Which rooms a new one is best reached from, the best first. */
const FROM = { default: ['hall', 'living', 'dining', 'kitchen'], bath: ['hall', 'main bedroom', 'bedroom'], ensuite: ['main bedroom', 'bedroom', 'hall'], garage: ['utility', 'hall', 'kitchen', 'store'], utility: ['kitchen', 'hall', 'garage'], store: ['kitchen', 'hall', 'garage'], dining: ['kitchen', 'living', 'hall'] };

/** The outer walls of a storey: { wall, a, d (along), out, long, edges, holes }. */
function outer(b) {
    const plan = b.plan(0), walls = new Map();
    for (const e of plan.net.edges) if (e.exterior) { if (!walls.has(e.wall.id)) walls.set(e.wall.id, []); walls.get(e.wall.id).push(e); }
    return [...walls.values()].map((edges) => { const { wall } = edges[0]; return { wall, a: wall.a, d: unit(sub(wall.b, wall.a)), out: b.outward(edges[0]), long: dist(wall.a, wall.b), edges, holes: plan.openings.filter((o) => o.wall === wall) }; });
}

/**
 * Builds a room of a `use` onto the house, `area` m2 within its walls, `side` the compass side it has to lie on. Gives { room (its id),
 * beside (the room it can be reached from, or null), shut (openings that had to go) }. Throws where there is no place for it, or where
 * the house has a storey above: what is built on would have no roof.
 */
export function extend(b, { use = 'room', name = USES[use]?.name, area = USES[use]?.good, side = null } = {}) {
    if (!USES[use]) throw new RangeError(`building: '${use}' is not a use of a room: ${Object.keys(USES).join(', ')}`);
    if (b.storeys.length !== 1) throw new RangeError('building: a room is built onto a house of one storey only');
    const walls = outer(b), front = walls.flatMap((w) => w.holes.map((o) => ({ o, w }))).find(({ o }) => o.kind === 'front door')?.w.out || [0, 1], from = FROM[use] || FROM.default, { rooms } = b.plan(0);
    // Within its walls; the walls themselves come round it.
    const garage = use === 'garage', wide = garage ? 3.05 : clamp(Math.sqrt(area * 1.15), USES[use].width, 6), deep = garage ? Math.max(6.4, area / wide) : area / wide;
    let best = null;
    for (const w of walls) {
        const face = dot(w.out, front), sizes = garage ? [Math.abs(face) > 0.7 ? [wide, deep] : [deep, wide]] : [[wide, deep], [deep, wide]];
        if (side && compassName(b.bearing(w.out)) !== side) continue;
        for (const [along, off] of sizes) {
            const long = snap(along + WALL), depth = snap(off + WALL), starts = [0, w.long - long];
            for (let s = STEP; s < w.long - long; s += STEP) if (s > 0.6 && w.long - long - s > 0.6) starts.push(s);
            for (const s of starts) {
                const lo = Math.max(0, s), hi = Math.min(w.long, s + long);
                if (hi - lo < 1.5) continue;
                const at = (x, y) => add(add(w.a, w.d, x), w.out, y);
                let free = true;
                for (let i = 0; free && i <= 8; i++) for (let j = 1; free && j <= 8; j++) { const p = at(s + (long * i) / 8, (depth * j) / 8 + (j === 8 ? WALL : 0)); if (rooms.some((r) => inside(p, r.ring))) free = false; }
                if (!free) continue;
                const shut = w.holes.filter((o) => o.s1 > lo - 0.1 && o.s0 < hi + 0.1);
                // No door is walled up, and no room is left without a window.
                if (shut.some((o) => o.way) || rooms.some((r) => shut.some((o) => o.left === r || o.right === r) && !r.openings.some((o) => o.glass && o.exterior && !shut.includes(o)) && USES[r.use]?.light)) continue;
                const near = w.edges.flatMap((e) => { const r = e.left || e.right, free_ = Math.min(e.s1, hi) - Math.max(e.s0, lo); return r && free_ > 1.25 ? [{ r, rank: from.indexOf(r.use) }] : []; }).filter((x) => x.rank >= 0).sort((p, q) => p.rank - q.rank)[0];
                if (!near && !garage) continue;
                const flush = s === 0 || s === w.long - long, ahead = dot(at(s + long / 2, 0), front);
                const cost = (near ? near.rank * 1.5 : 5) + shut.length * 4 + (flush ? 0 : 1.5) + (s < 0 || s + long > w.long ? 2 : 0) + (garage ? (face < -0.7 ? 20 : face > 0.7 ? 4 : 0) - ahead * 0.2 : face < -0.7 ? 1.5 : face > 0.7 ? 3 : 0);
                if (!best || cost < best.cost - 1e-9) best = { cost, w, s, long, depth, at, shut, near: near && near.r.id };
            }
        }
    }
    if (!best) throw new RangeError(`building: there is no outer wall${side ? ` to the ${side}` : ''} where a ${USES[use].name.toLowerCase()} could be built on without closing a door or the only window of a room`);
    const { w, s, long, depth, at, shut } = best, type = w.wall.type;
    for (const o of shut) b.remove(o.id);
    const corners = [at(s, 0), at(s, depth), at(s + long, depth), at(s + long, 0)].map((p) => p.map(snap)), sides = [[0, 1], [1, 2], [2, 3]].map(([i, j]) => b.wall(0, corners[i], corners[j], { type }));
    // Where it stands out beyond the end of the wall, it needs one there.
    if (s < -1e-6) b.wall(0, corners[0], w.a, { type });
    if (s + long > w.long + 1e-6) b.wall(0, w.wall.b, corners[3], { type });
    const room = b.room(0, at(s + long / 2, depth / 2), { name, use });
    // The garage opens to the street, a window looks away from it.
    const outs = [w.d.map((v) => -v), w.out, w.d], lit = (d) => dot(d, garage ? front : front.map((v) => -v));
    const order = [0, 1, 2].sort((i, j) => lit(outs[j]) - lit(outs[i]) || Math.abs(i - 1) - Math.abs(j - 1));
    if (garage) b.open(sides[order[0]], { kind: 'garage door', width: Math.min(2.5, wide) });
    else if (USES[use].glass) {
        const { small } = USES[use], [i] = order, l = i === 1 ? long : depth, width = small ? 0.8 : clamp(Math.round(USES[use].glass * area * 10 / 1.1) / 10, 0.9, l - 1);
        b.open(sides[i], { kind: 'window', width, ...(small ? { sill: 1.2, height: 1 } : {}) });
    }
    b.touch();
    return { room, beside: best.near || null, shut: shut.length, area: areaOf(b.plan(0).rooms.find((r) => r.id === room).ring) };
}
