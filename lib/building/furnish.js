// furnish.js: furniture that fits: each piece against a wall or free in the room, clear of doors and their
// swing, tall ones not before windows, with the room in front of it that its use takes.
//
//     furnish(building, { people: 4 })   // -> what found no place: [{ room, what, worth }]
//
// A piece is { id, kind, room, at, angle, size: [width, depth], height }: `at` is its middle, `angle` the
// direction of its width, and it faces to the left of that.

import { USES } from './brief.js';
import { add, boxOf, dist, dot, edgesOf, inside, left, mid, offRing, overlap, RAD, rectAt, sub, turned, unit, within } from './plane.js';
import { passageOf } from './ways.js';

const p = (what, sizes, { height = 0.8, front = 0.6, sides = 0, worth = 3, like = 'corner', tall = false, free = false } = {}) => ({ kind: what, sizes, height, front, sides, worth, like, tall, free });
const BED = (sizes, worth = 8) => p('bed', sizes, { height: 0.5, front: 0.6, sides: 0.6, worth, like: 'middle' });
const WARDROBE = (sizes) => p('wardrobe', sizes, { height: 2.1, front: 0.7, tall: true, worth: 4 });
const DESK = (sizes, worth = 4) => p('desk', sizes, { height: 0.74, front: 0.9, like: 'window', worth });
const TABLES = [[2, 0.8, 0.8], [4, 1.4, 0.85], [6, 1.8, 0.9], [8, 2.2, 1], [Infinity, 2.6, 1]];
const tableFor = (people, worth = 5) => { const [, w, d] = TABLES.find(([n]) => people <= n), smaller = TABLES.filter(([, x]) => x < w).slice(-1).map(([, x, y]) => [x, y]); return p('table', [[w, d], ...smaller], { height: 0.75, free: true, front: 0.75, worth }); };

/** What a room of a use is furnished with, the most important first. */
function wanted(room, plan, { people, wheelchair }) {
    const { use, area } = room, has = (u) => plan.rooms.some((r) => r.use === u), side = wheelchair ? 0.9 : undefined;
    const bath = [p('toilet', [[0.38, 0.62]], { height: 0.42, front: side || 0.55, sides: 0.18, worth: 6 }), p('basin', [[0.8, 0.48], [0.6, 0.46], [0.5, 0.4]], { height: 0.85, front: side || 0.6, worth: 5 })];
    switch (use) {
        case 'main bedroom': return [BED([[1.8, 2.05], [1.6, 2.05], [1.4, 2.05]]), WARDROBE([[2.5, 0.6], [2, 0.6], [1.5, 0.6], [1, 0.6]]), p('drawers', [[1.1, 0.45], [0.8, 0.45]], { front: 0.6, worth: 0 })];
        case 'bedroom': return /guest/i.test(room.name) ? [BED([[1.6, 2.05], [1.4, 2.05]]), WARDROBE([[1.2, 0.6], [0.8, 0.6]])] : [p('bed', [[0.95, 2.05]], { height: 0.45, front: 0.3, worth: 8, like: 'corner' }), DESK([[1.4, 0.7], [1.2, 0.6], [1, 0.6]]), WARDROBE([[1.5, 0.6], [1, 0.6], [0.8, 0.6]]), p('shelf', [[0.8, 0.32]], { height: 1.8, tall: true, front: 0.5, worth: 0 })];
        case 'living': return [p('sofa', [[2.6, 0.95], [2.2, 0.92], [1.8, 0.9]], { height: 0.75, front: 1.4, worth: 7, like: 'middle' }), ...(has('dining') ? [] : [tableFor(area < 20 ? Math.min(people, 4) : people)]), p('sideboard', [[1.8, 0.42], [1.4, 0.4]], { height: 0.5, front: 0.7, worth: 2, like: 'across' }), p('shelf', [[1.6, 0.35], [0.9, 0.35]], { height: 2, tall: true, front: 0.6, worth: 1 }), p('armchair', [[0.8, 0.85]], { height: 0.75, front: 0.5, worth: 0 })];
        case 'dining': return [tableFor(people, 8), p('sideboard', [[1.6, 0.45], [1.2, 0.42]], { height: 0.85, front: 0.7, worth: 1 })];
        case 'kitchen': return [p('kitchen', [4.2, 3.9, 3.6, 3.3, 3, 2.7, 2.4, 2.1].map((w) => [w, 0.62]), { height: 0.92, front: wheelchair ? 1.4 : 1.05, worth: 9, like: 'corner' }), p('fridge', [[0.62, 0.64]], { height: 2, tall: true, front: 0.9, worth: 4 }), ...(area > 11.5 && !has('dining') ? [tableFor(Math.min(people, 4), 0)] : [])];
        case 'study': return [DESK([[1.6, 0.75], [1.4, 0.7], [1.2, 0.65]], 7), p('shelf', [[1.8, 0.35], [1.2, 0.35], [0.8, 0.35]], { height: 2, tall: true, front: 0.6, worth: 2 })];
        case 'bath': return [p('tub', [[1.7, 0.75], [1.6, 0.7]], { height: 0.56, front: 0.6, worth: wheelchair ? 0 : 5 }), ...bath, p('shower', [[1.2, 0.9], [0.9, 0.9], [0.8, 0.8]], { height: 2, front: 0.6, worth: wheelchair ? 6 : 1 })];
        case 'ensuite': return [p('shower', [[1.2, 0.9], [0.9, 0.9], [0.8, 0.8]], { height: 2, front: 0.55, worth: 5 }), ...bath];
        case 'wc': return [p('toilet', [[0.38, 0.62]], { height: 0.42, front: side || 0.5, sides: 0.16, worth: 6, like: 'far' }), p('basin', [[0.45, 0.32], [0.36, 0.24]], { height: 0.85, front: 0.45, worth: 3 })];
        case 'utility': return [p('washer', [[0.6, 0.62]], { height: 0.85, front: 0.8, worth: 4 }), p('dryer', [[0.6, 0.62]], { height: 0.85, front: 0.8, worth: 2 }), p('basin', [[0.6, 0.5]], { height: 0.9, front: 0.6, worth: 0 }), p('shelf', [[1.2, 0.4], [0.8, 0.4]], { height: 2, tall: true, front: 0.5, worth: 1 })];
        case 'store': return [p('shelf', [[1.6, 0.4], [1.2, 0.4], [0.8, 0.35]], { height: 2, tall: true, front: 0.5, worth: 1 })];
        case 'garage': return [p('car', [[1.85, 4.4]], { height: 1.45, free: true, front: 0.3, worth: 5 })];
        case 'hall': return [p('coats', [[1.2, 0.35], [0.8, 0.35]], { height: 1.9, tall: true, front: wheelchair ? 1.2 : 0.95, worth: 0, like: 'door' })];
        default: return [];
    }
}

/** The ground a piece stands on. */
export const placeOf = (piece) => rectAt(piece.at, turned(piece.angle), piece.size[0], piece.size[1]);

/** All that belongs to a piece as it is drawn: with a table's chairs, a sofa's low table, a desk's chair. */
export function groundOf(piece) {
    const [w, d] = piece.size, u = turned(piece.angle), n = left(u), box = (x, y, a, b) => rectAt(add(add(piece.at, u, x), n, y), u, a, b);
    if (piece.kind === 'table') return [placeOf(piece), ...chairsOf(piece.size).map(([x, y]) => box(x, y, 0.42, 0.46))];
    if (piece.kind === 'sofa') return [placeOf(piece), box(0, d / 2 + 0.655, Math.min(1.1, w), 0.55)];
    if (piece.kind === 'desk') return [placeOf(piece), box(0, d / 2 + 0.22, 0.46, 0.46)];
    return [placeOf(piece)];
}

// What must stay free: { ring, tall } with `tall` only for tall pieces (in front of a window).
function keepClear(room, plan) {
    const out = [];
    for (const o of room.openings) {
        const { edge } = o, into = edge.left === room ? edge.normal : [-edge.normal[0], -edge.normal[1]], face = add(o.middle, into, edge.half), zone = (width, deep, tall = false) => out.push({ ring: rectAt(add(face, into, deep / 2), edge.dir, width, deep), tall });
        if (o.kind === 'window') { zone(o.width, 0.5, true); continue; }
        const swings = o.leaf && (o.side === 'left') === (edge.left === room);
        zone(o.width, o.kind === 'french' ? (o.width <= 2.05 ? Math.max(0.9, o.width / 2 + 0.05) : 0.8) : swings ? Math.max(0.9, o.width + 0.05) : 0.8);
    }
    for (const s of [...plan.stairs.flatMap((t) => t.stands), ...plan.voids.map((v) => v.ring)]) out.push({ ring: s, tall: false });
    // Room to set foot on a stair and to leave it.
    const lands = (at, way) => out.push({ ring: rectAt(add(at, way, 0.45), left(way), 0.9, 0.9), tall: false });
    for (const s of plan.stairs) lands(s.foot, [-s.out[0], -s.out[1]]);
    for (const v of plan.voids) lands(v.stair.top, v.stair.head);
    return out;
}

const fits = (ring, room) => {
    const lies = (q) => within(q, room.ring, room.holes) || offRing(q, room.ring) < 2e-3, juts = (r) => r.some((q) => inside(q, ring) && offRing(q, ring) > 2e-3);
    for (let i = 0; i < ring.length; i++) if (!lies(ring[i]) || !lies(mid(ring[i], ring[(i + 1) % ring.length]))) return false;
    return !juts(room.ring) && !room.holes.some(juts);
};

// Every place of a piece in a room, each with how little it is liked.
function placesFor(want, size, room, state) {
    const [w, d] = size, out = [], { clear, pieces } = state;
    const windows = room.openings.filter((o) => o.glass), doors = room.openings.filter((o) => o.way && !o.glass);
    const attempt = (at, dir, dislike) => {
        const n = left(dir), ring = rectAt(at, dir, w, d);
        if (!fits(ring, room)) return;
        if (clear.some((c) => (!c.tall || want.tall) && overlap(c.ring, ring))) return;
        if (pieces.some((o) => overlap(o.ring, ring) || o.zones.some((z) => overlap(z, ring)))) return;
        const zones = want.free ? [rectAt(at, dir, w + 2 * want.front, d + 2 * want.front)] : [rectAt(add(at, n, (d + want.front) / 2), dir, w, want.front)];
        if (want.sides) zones.push(...[-1, 1].map((s) => rectAt(add(at, dir, s * (w + want.sides) / 2), dir, want.sides, d)));
        // A bed for two may be got into from one side alone, if it must.
        const lost = zones.filter((z) => !fits(z, room) || pieces.some((o) => overlap(o.ring, z)));
        if (lost.length && !(want.kind === 'bed' && lost.length === 1 && lost[0] !== zones[0])) return;
        out.push({ at, dir, ring, zones: zones.filter((z) => !lost.includes(z)), size, dislike: dislike + lost.length * 4 });
    };
    if (want.free) {
        const { lo, hi, middle } = boxOf(room.ring);
        for (const dir of [[1, 0], [0, 1]]) for (let x = lo[0] + 0.4; x < hi[0]; x += 0.2) for (let y = lo[1] + 0.4; y < hi[1]; y += 0.2) {
            const near = windows.length ? Math.min(...windows.map((o) => dist(o.middle, [x, y]))) : 0;
            attempt([x, y], dir, dist([x, y], middle) * 0.6 + near * 0.3);
        }
        return out;
    }
    for (const [a, b] of edgesOf(room.ring)) {
        const l = dist(a, b), dir = unit(sub(b, a)), n = left(dir);
        if (l < w + 0.02) continue;
        const lit = windows.filter((o) => Math.abs(dot(sub(o.middle, a), n)) < 0.6);
        for (let s = w / 2 + 0.01; s <= l - w / 2; s += Math.min(0.1, Math.max(0.02, l - w / 2 - s) || 0.1)) {
            const at = add(add(a, dir, s), n, d / 2 + 0.01), corner = Math.min(s - w / 2, l - s - w / 2);
            let dislike = corner;
            if (want.like === 'middle') dislike = Math.abs(s - l / 2) + (lit.length ? 0.8 : 0) + (doors.some((o) => Math.abs(dot(sub(o.middle, a), n)) < 0.6) ? 0.5 : 0);
            else if (want.like === 'window') dislike = lit.length ? Math.min(...lit.map((o) => dist(o.middle, at))) * 0.5 : 1.5 + corner * 0.5;
            else if (want.like === 'door' && doors.length) dislike = Math.min(...doors.map((o) => dist(o.middle, at)));
            else if (want.like === 'far' && doors.length) dislike = -Math.min(...doors.map((o) => dist(o.middle, at)));
            else if (want.like === 'across') { const sofa = pieces.find((o) => o.kind === 'sofa'); if (sofa) { const to = sub(at, sofa.at), f = left(sofa.dir); dislike = Math.abs(dot(to, sofa.dir)) + (dot(to, f) > 1.8 && dot(n, f) < -0.9 ? 0 : 6); } }
            attempt(at, dir, dislike);
            if (l - w / 2 - s < 0.021) break;
        }
    }
    return out;
}

/** Furnishes one room: { pieces, missing }. */
export function furnishRoom(room, plan, options = {}) {
    const wants = wanted(room, plan, { people: 4, ...options }), clear = keepClear(room, plan);
    // The first pieces are tried in several places, for those after them to fit as well.
    const go = (i, pieces) => {
        if (i === wants.length) return { pieces, lost: 0, missing: [], dislike: 0 };
        const want = wants[i], choices = [];
        for (const [k, size] of want.sizes.entries()) {
            const found = placesFor(want, size, room, { clear, pieces }).sort((a, b) => a.dislike - b.dislike), taken = [];
            for (const f of found) if (taken.length < (i < 2 ? 3 : 1) && taken.every((t) => dist(t.at, f.at) > 0.7 || Math.abs(dot(t.dir, f.dir)) < 0.5)) taken.push(f);
            choices.push(...taken.map((t) => ({ ...t, kind: want.kind, height: want.height, worth: want.worth, smaller: k })));
            if (choices.length >= (i < 2 ? 3 : 1)) break;
        }
        let best = null;
        for (const c of choices) {
            const rest = go(i + 1, [...pieces, c]), lost = rest.lost + c.smaller * 0.4;
            if (!best || lost + rest.dislike * 0.1 + c.dislike * 0.1 < best.lost + best.dislike * 0.1) best = { ...rest, lost, dislike: rest.dislike + c.dislike };
        }
        if (best && best.lost <= want.worth) return best;
        const without = go(i + 1, pieces), left_ = { ...without, lost: without.lost + want.worth, missing: want.worth ? [{ room: room.name, what: NAMES[want.kind] || `a ${want.kind}`, worth: want.worth }, ...without.missing] : without.missing };
        return !best || left_.lost < best.lost ? left_ : best;
    };
    return go(0, []);
}
const NAMES = { kitchen: 'a run of kitchen units', coats: 'a wardrobe for coats', table: 'a dining table', tub: 'a bath tub', shelf: 'shelves', drawers: 'a chest of drawers' };

const FREE = 0.9;
// A hall is there to be walked through: its coats hang where one still passes from door to door, or not at all.
function furnishHall(building, room, plan, options, put) {
    const wide = options.wheelchair ? 1.2 : FREE, clear = keepClear(room, plan), bare = passageOf(building, room, [wide]);
    if (bare !== null && bare < wide) return;
    for (const want of wanted(room, plan, options)) for (const size of want.sizes) {
        const spots = [];
        for (const f of placesFor(want, size, room, { clear, pieces: [] }).sort((a, b) => a.dislike - b.dislike)) if (spots.length < 6 && spots.every((t) => dist(t.at, f.at) > 0.6)) spots.push(f);
        for (const spot of spots) {
            // Furniture changes nothing of the plan, so it need not be worked out again.
            put({ ...spot, kind: want.kind, height: want.height });
            const free = passageOf(building, room, [wide]);
            if (free === null || free >= wide) return;
            plan.storey.furniture.pop();
        }
    }
}

/** Furnishes a building's rooms anew, all or those with these ids, and gives what found no place. */
export function furnish(building, { people = 4, wheelchair = false, rooms = null } = {}) {
    const missing = [];
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n), mine = plan.rooms.filter((r) => r.label && (!rooms || rooms.includes(r.id)) && USES[r.use]);
        storey.furniture = storey.furniture.filter((f) => !mine.some((r) => r.id === f.room));
        for (const room of mine) {
            const put = (q) => { const id = building.id('p'); storey.furniture.push({ id, kind: q.kind, room: room.id, at: q.at.map((v) => Math.round(v * 1000) / 1000), angle: Math.round(Math.atan2(q.dir[1], q.dir[0]) / RAD * 100) / 100, size: q.size, height: q.height }); return id; };
            if (room.use === 'hall') { furnishHall(building, room, plan, { people, wheelchair }, put); continue; }
            const done = furnishRoom(room, plan, { people, wheelchair });
            missing.push(...done.missing);
            done.pieces.forEach(put);
        }
    });
    return missing;
}

/** The chairs about a table, as [x, y, angle] in the table's own axes: they face it. */
export function chairsOf([w, d]) {
    const n = Math.max(1, Math.floor((w + 0.05) / 0.6)), out = [];
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; out.push([x, -d / 2 - 0.12, 0], [x, d / 2 + 0.12, 180]); }
    return out;
}
