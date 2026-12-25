// design.js: from a brief to buildings: the search's best plans made of walls, doors, windows, a stair
// and a roof, furnished, and told with their reasons.
//
//     const { options } = design('a house for four on two floors, 120 m2, kitchen to the garden, a study');
//     options[0].building;      // a Building
//     options[0].reasons;       // what speaks for it, and .faults against

import { mendAll } from './adapt.js';
import { briefOf, programOf, USES } from './brief.js';
import { furnish } from './furnish.js';
import { choose, climb, planOf, rate, shared, specOf, startsOf, UNDER } from './layout.js';
import { Building, compassName, swings } from './model.js';
import { add, clamp, joined, overlap, rectAt } from './plane.js';
import { sizeOfStair, stepsFor } from './stairs.js';

const HEIGHT = 2.8;
const decimal = (v) => Math.round(v * 10) / 10;

/**
 * The steps from a brief to plans. design() takes them one after another, designAsync gives them to several
 * Workers: each climb, each house and each finish stands alone, and gives the same wherever it is done.
 */
export class Designing {
    constructor(given, { furnished = true } = {}) {
        const brief = briefOf(given), program = programOf(brief), height = brief.height || HEIGHT;
        Object.assign(this, { brief, program, height, furnished, spec: specOf(brief, program, sizeOfStair(height)[0]), who: { people: brief.people, wheelchair: brief.wheelchair } });
    }
    /** The search from one of its starts, { seed, effort, start }. */
    climb(options) { return climb(this.spec, options); }
    /** Of what the climbs found, those to make houses of. */
    choose(found, count) { return choose(this.spec, found, count * 3); }
    furnish(building, which) { return this.furnished ? furnish(building, { ...this.who, rooms: building.rooms.filter(which).map((r) => r.id) }) : []; }
    /** One that was chosen, as a house: { building, plan, points, reasons, faults, missing }. */
    house(chosen) {
        const plan = planOf(this.spec, chosen), say = { good: [], bad: [] }, points = rate(plan, this.spec, say), building = raise(plan, this.spec, this.height), missing = this.furnish(building, (r) => r.use !== 'hall');
        const faults = say.bad.sort((a, b) => b[0] - a[0]).map(([, words]) => words);
        for (const m of missing) faults.push(`The ${m.room} has no place for ${m.what}.`);
        return { building, plan, points: points + missing.reduce((n, m) => n + m.worth, 0), reasons: [...say.good, ...blind(building)], faults: [...new Set(faults)], missing };
    }
    best(houses, count) { return houses.sort((a, b) => a.points - b.points).slice(0, count); }
    /** Coats in a hall speak for no plan, so they wait till now; and what is a few centimetres short of the rules is mended before it is offered. */
    finish(building) { this.furnish(building, (r) => r.use === 'hall'); return this.furnished ? mendAll(building, this.who).building : building; }
    /** What is given in the end. */
    told(options, looked) {
        const { brief } = this, notes = [...brief.assumed, ...this.program.notes];
        options.forEach((o, i) => { o.building.name = `${brief.name || 'House'}, plan ${'ABCDEFGH'[i] || i + 1}`; });
        const text = [...notes, ...options.map((o) => [`${o.building.name} (${o.points.toFixed(1)} points against it)`, ...o.reasons.map((r) => `  + ${r}`), ...o.faults.map((f) => `  - ${f}`)].join('\n'))].join('\n');
        return { brief, notes, looked, options, text };
    }
}

/**
 * The best `count` plans for a brief: { brief, notes, looked, options: [{ building, plan, points, reasons,
 * faults, missing }], text }. `effort` 4 looks four times as long, `seed` gives other plans.
 */
export function design(given, { seed = 1, effort = 1, count = 3, furnished = true } = {}) {
    const d = new Designing(given, { furnished }), climbs = Array.from({ length: startsOf(effort) }, (_, start) => d.climb({ seed, effort, start }));
    const options = d.best(d.choose(climbs, count).map((c) => d.house(c)), count);
    for (const o of options) o.building = d.finish(o.building);
    return d.told(options, climbs.reduce((n, c) => n + c.looked, 0));
}

// ---- Rectangles to walls ----

/** A plan of the search as a Building. */
export function raise(plan, spec, height = HEIGHT) {
    const { brief } = spec, { W, D } = plan;
    const b = new Building({ name: brief.name || 'House', about: brief.text || '', site: { place: brief.place || [10, 51], north: (brief.gardenBearing + 180) % 360 }, roof: brief.roof });
    const below = { s: [], e: [], n: [], w: [] };
    const front = plan.entry && frontOf(plan);
    plan.halls.forEach((halls, floor) => {
        b.addStorey({ height });
        const rooms = plan.rooms.filter((r) => r.floor === floor), [s, e, n, w] = b.box(floor, [0, 0], [W, D]), sides = { s, e, n, w };
        const cells = [...rooms.map((r) => ({ rect: r.rect, under: r.under })), ...halls.map((rect) => ({ rect, hall: true }))], lines = new Map(), walls = [];
        cells.forEach((p, i) => cells.slice(0, i).forEach((q) => {
            const c = !(p.hall && q.hall) && shared(p.rect, q.rect, 1e-6);
            if (!c) return;
            if ((p.under || q.under) && c.along === plan.under.along && Math.abs(c.at - plan.under.at) < 1e-6) {
                // This one stands under the steps, and goes up to them.
                const s = stepsFor(height), top = Math.round((Math.floor((spec.stair.long - UNDER - 0.06) / s.going) - 0.7) * s.rise * 100) / 100;
                b.wall(floor, c.along === 'x' ? [c.from, c.at] : [c.at, c.from], c.along === 'x' ? [c.to, c.at] : [c.at, c.to], { height: top });
                return;
            }
            const key = `${c.along}${c.at.toFixed(3)}`;
            if (!lines.has(key)) lines.set(key, { along: c.along, at: c.at, list: [] });
            lines.get(key).list.push([c.from, c.to]);
        }));
        for (const { along, at, list } of lines.values()) for (const [from, to] of joined(list, 0.005)) walls.push({ along, at, from, to, id: b.wall(floor, along === 'x' ? [from, at] : [at, from], along === 'x' ? [to, at] : [at, to]) });
        const inWall = ({ along, at }, c, options) => { const o = walls.find((k) => k.along === along && Math.abs(k.at - at) < 1e-3 && c > k.from && c < k.to); return o && b.open(o.id, { ...options, at: c - o.from }); };
        const outside = (side, c, options) => b.open(sides[side], { ...options, side: 'left', at: side === 's' ? c : side === 'e' ? c : side === 'n' ? W - c : D - c });

        halls.forEach((rect, i) => { if (!i) b.room(floor, [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2], { name: floor ? 'Landing' : 'Hall', use: 'hall' }); });
        for (const r of rooms) b.room(floor, [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2], { name: r.room.id, use: r.room.use });

        doors(rooms, spec, front, inWall);
        if (!floor && front) outside(front.side, front.at, { kind: 'front door' });
        // Light for the hall, where it has an outer wall of its own.
        for (const rect of halls) for (const [side, from, to] of outerOf(rect, plan)) {
            const taken = !floor && front && front.side === side && front.at > from && front.at < to;
            const free = taken ? [[from, front.at - 0.75], [front.at + 0.75, to]].sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0] : [from, to];
            if (free[1] - free[0] > 1.3) outside(side, (free[0] + free[1]) / 2, { kind: 'window', width: clamp(decimal(free[1] - free[0] - 0.7), 0.6, 1.2) });
        }
        for (const r of rooms) windows(r, plan, spec, below, outside);
    });
    if (plan.stair) {
        const [x0, y0, x1, y1] = plan.stair, flat = !plan.across, door = front ? front.point : [0, 0];
        const near = plan.under ? plan.under.up : flat ? Math.abs(door[0] - x0) <= Math.abs(door[0] - x1) : Math.abs(door[1] - y0) <= Math.abs(door[1] - y1);
        const at = flat ? (near ? [x0, y0] : [x1, y1]) : near ? [x1, y0] : [x0, y1], angle = flat ? (near ? 0 : 180) : near ? 90 : 270;
        for (let f = 0; f + 1 < plan.halls.length; f++) b.stair(f, { at, angle, width: spec.stair.wide, ...(plan.under && !f ? { under: UNDER } : {}) });
    }
    untangle(b);
    return b;
}

/**
 * Doors that would hit each other are hung at their other side, moved to the other end of their wall (not
 * without `move`), or open the other way; a garden door that is still hit then slides.
 */
export function untangle(b, { move = true } = {}) {
    b.storeys.forEach((_, n) => {
        const tried = new Set();
        for (;;) {
            const plan = b.plan(n), doors = plan.openings.filter((o) => swings(o).length), stairs = [...plan.stairs.flatMap((s) => s.stands), ...plan.voids.map((v) => v.ring)];
            const hits = (o) => { const own = swings(o); return doors.filter((d) => d.data !== o.data && swings(d).some((q) => own.some((p) => overlap(p, q, 0.02)))).length; };
            const o = doors.filter((d) => d.leaf && !tried.has(d.id) && hits(d)).sort((p, q) => p.exterior - q.exterior)[0];
            if (!o) {
                // Where no way of hanging the others helped, the garden door slides.
                for (const d of doors) if (d.kind === 'french' && hits(d)) b.set(d.id, { slides: true });
                return;
            }
            tried.add(o.id);
            const { edge, width } = o, ends = [o.at, edge.s0 + width / 2 + 0.18, edge.s1 - width / 2 - 0.18].filter((at) => at - width / 2 > edge.s0 + 0.1 && at + width / 2 < edge.s1 - 0.1);
            let best = null;
            for (const at of o.exterior || !move || !ends.length ? [o.at] : ends) for (const hinge of ['a', 'b']) for (const side of o.exterior ? [o.side] : ['left', 'right']) {
                const v = { ...o, at, hinge, side, s0: at - width / 2, s1: at + width / 2 }, front = rectAt(add(edge.wall.a, edge.dir, at), edge.dir, width, 2 * edge.half + 1.4);
                const shut = stairs.some((r) => overlap(r, front, 0.02)) || plan.openings.some((q) => q.wall === o.wall && q.data !== o.data && Math.abs(q.at - at) < (q.width + width) / 2 + 0.1);
                const cost = hits(v) * 10 + (shut ? 50 : 0) + (side === o.side ? 0 : 3) + (at === o.at ? 0 : 1) + (hinge === o.hinge ? 0 : 0.5);
                if (!best || cost < best.cost) best = { cost, at, hinge, side };
            }
            if (best) b.set(o.id, { at: best.at, hinge: best.hinge, side: best.side });
        }
    });
}

// Sides of the house that nothing looks out of.
function blind(b) {
    const seen = new Map();
    b.storeys.forEach((_, n) => { const plan = b.plan(n); for (const e of plan.net.edges) if (e.exterior) { const name = compassName(b.bearing(b.outward(e))); seen.set(name, seen.get(name) || plan.openings.some((o) => o.edge === e && o.glass)); } });
    return [...seen].filter(([, looks]) => !looks).map(([name]) => `No window looks ${name}: a neighbour may stand close there, and that wall keeps its heat.`);
}

const outerOf = ([x0, y0, x1, y1], { W, D }) => [['s', y0 < 1e-6, x0, x1], ['n', y1 > D - 1e-6, x0, x1], ['w', x0 < 1e-6, y0, y1], ['e', x1 > W - 1e-6, y0, y1]].filter((s) => s[1]).map(([side, , from, to]) => [side, from + (from < 1e-6 ? 0.19 : 0.06), to - (to > (side === 's' || side === 'n' ? W : D) - 1e-6 ? 0.19 : 0.06)]);

function frontOf(plan) {
    const { side, from, to } = plan.entry, flat = side === 's' || side === 'n';
    let at = (from + to) / 2;
    if (plan.stair && plan.band.includes(plan.entry.rect)) {
        const [a, b] = flat ? [plan.stair[0], plan.stair[2]] : [plan.stair[1], plan.stair[3]];
        if (at > a - 0.6 && at < b + 0.6) at = a - from > to - b ? (from + a) / 2 : (b + to) / 2;
    }
    at = clamp(at, from + 0.72, to - 0.72);
    return { side, at, point: side === 's' ? [at, 0] : side === 'n' ? [at, plan.D] : side === 'w' ? [0, at] : [plan.W, at] };
}

// ---- Doors ----

const PUBLIC = ['living', 'kitchen', 'dining'];

function doors(rooms, spec, front, inWall) {
    const { brief } = spec, joinedBy = new Set(), key = (a, b) => [a.room.id, b.room.id].sort().join('|');
    const wide = (s, a, b) => { joinedBy.add(key(a, b)); inWall(s, (s.from + s.to) / 2, { kind: 'opening', width: decimal(clamp(s.to - s.from - 0.7, 0.9, 2.6)) }); };
    for (const r of rooms) {
        const s = r.door;
        if (!s) continue;
        if (r.via && brief.open && PUBLIC.includes(r.room.use) && PUBLIC.includes(r.via.room.use)) { wide(s, r, r.via); continue; }
        const { use } = r.room, width = brief.wheelchair ? 0.9 : ['wc', 'store', 'utility', 'ensuite'].includes(use) ? 0.75 : use === 'bath' ? 0.8 : 0.85;
        const k = s.along === 'x' ? 0 : 1, lo = r.rect[k], hi = r.rect[k + 2], edge = 0.17 + width / 2, ends = [];
        // In a corner of the room, so that a wall is left for the furniture and the leaf opens against one.
        ends.push({ at: s.from + edge, hinge: 'a', corner: Math.abs(s.from - lo) < 0.03 }, { at: s.to - edge, hinge: 'b', corner: Math.abs(s.to - hi) < 0.03 });
        const way = (e) => (front ? Math.abs(e.at - front.point[k]) * 0.05 : 0) + (e.corner ? 0 : 1);
        const at = ends.sort((p, q) => way(p) - way(q))[0], middle = (r.rect[1 - k] + r.rect[3 - k]) / 2;
        const inward = (s.along === 'x') === (middle > s.at) ? 'left' : 'right', out = r.under || r.area < 2.3 || (brief.wheelchair && r.room.wet && r.room.small);
        inWall(s, at.at, { kind: 'door', width, hinge: at.hinge, side: out ? (inward === 'left' ? 'right' : 'left') : inward });
        if (r.via) joinedBy.add(key(r, r.via));
    }
    // Cooking, eating and living go into each other, or have a door between them.
    for (const [i, p] of rooms.entries()) for (const q of rooms.slice(i + 1)) {
        if (!PUBLIC.includes(p.room.use) || !PUBLIC.includes(q.room.use) || joinedBy.has(key(p, q))) continue;
        const s = shared(p.rect, q.rect);
        if (!s || s.to - s.from < 1.5) continue;
        if (brief.open) wide(s, p, q);
        else if ([p, q].some((r) => r.room.use === 'kitchen')) inWall(s, (s.from + s.to) / 2, { kind: 'sliding door' });
    }
}

// ---- Windows ----

function windows(r, plan, spec, below, outside) {
    const { use } = r.room, { brief } = spec, { glass, small } = USES[use];
    const sides = outerOf(r.rect, plan).map(([side, from, to]) => ({ side, from: from + 0.3, to: to - 0.3 })).filter((s) => s.to - s.from >= (small ? 0.45 : 0.8));
    if (use === 'garage') {
        const s = sides.sort((a, b) => (b.side === 'n') - (a.side === 'n') || (b.to - b.from) - (a.to - a.from))[0];
        if (s) outside(s.side, (s.from + s.to) / 2, { kind: 'garage door', width: decimal(Math.min(2.5, s.to - s.from)) });
        return;
    }
    if (!glass) return;
    const to = brief.to[use] === 'garden' ? 's' : brief.to[use] === 'street' ? 'n' : '', like = (s) => (s.side === to ? 5 : 0) + (s.side === 's' ? 1 : 0) + Math.min(3, s.to - s.from) - (s.side === 'n' && !small ? 0.5 : 0);
    sides.sort((a, b) => like(b) - like(a));
    let need = glass * r.area, french = false;
    // A window over one below stands in line with it.
    const lined = (side, c, w, from, to_) => { const o = below[side].find((x) => Math.abs(x - c) < 0.8 && x - w / 2 >= from && x + w / 2 <= to_); if (o === undefined) below[side].push(c); return o === undefined ? c : o; };
    for (const s of sides.slice(0, small ? 1 : 3)) {
        if (need < 0.15) break;
        const long = s.to - s.from, middle = (s.from + s.to) / 2;
        if (!r.floor && s.side === 's' && !french && long >= 1.8 && (use === 'living' || use === 'dining' || (use === 'kitchen' && brief.to.kitchen === 'garden'))) {
            const width = decimal(clamp(need / 2, 1.6, Math.min(3, long)));
            outside(s.side, lined(s.side, middle, width, s.from, s.to), { kind: 'french', width });
            french = true;
            need -= width * 2;
            continue;
        }
        const [sill, height] = small ? [1.2, 1] : use === 'kitchen' ? [1.05, 1.15] : [0.9, 1.3], wide = need / (height * 0.85);
        if (wide > 2.1 && long > 4) {
            const w = decimal(clamp(wide / 2, 1, 1.6));
            for (const c of [s.from + long * 0.25, s.from + long * 0.75]) outside(s.side, c, { width: w, sill, height });
            need -= w * 2 * height * 0.85;
            continue;
        }
        const w = decimal(small ? Math.min(long, use === 'wc' ? 0.5 : 0.9) : clamp(wide, 0.9, Math.min(2.2, long)) - (long < 0.9 ? 0.1 : 0));
        outside(s.side, lined(s.side, middle, w, s.from, s.to), { width: w, sill, height });
        need -= w * height * 0.85;
    }
}
