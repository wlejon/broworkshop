// model.js: a building as data, and what follows from it: storeys of walls with openings, the rooms
// they enclose, stairs, slabs and a roof. All of it is plain JSON; what is derived is worked out when asked for.
//
//     const b = new Building({ name: 'Hut' });
//     b.addStorey({ height: 2.7 });
//     b.box(0, [0, 0], [6, 4]);                       // four exterior walls, by their middle lines
//     const w = b.wall(0, [4, 0], [4, 4]);
//     b.room(0, [2, 2], { name: 'Room', use: 'living' });
//     b.open(w, { kind: 'door', at: 1 });
//     b.moveWall(w, 0.5);                             // to its left; the rooms follow
//
// Metres. The plan's x runs to the right and y up the sheet; `site.north` is the compass bearing of y.

import { SLABS, thicknessOf, WALLS } from './materials.js';
import { add, areaOf, dist, dot, forward, inside, left, len, meet, offRing, offSegment, offsetRing, RAD, sub, unit, within } from './plane.js';
import { roofOver } from './roof.js';
import { layStair } from './stairs.js';
import { network, spanOf } from './walls.js';

/** What a wall may be opened by; `width` is what one gets through, `height` from the sill. */
export const OPENINGS = {
    'door': { width: 0.85, height: 2.1, sill: 0, way: true, leaf: true },
    'front door': { width: 1, height: 2.2, sill: 0, way: true, leaf: true },
    'sliding door': { width: 0.9, height: 2.1, sill: 0, way: true },
    'opening': { width: 1.6, height: 2.2, sill: 0, way: true },
    'garage door': { width: 2.4, height: 2.2, sill: 0, way: true },
    'french': { width: 1.8, height: 2.2, sill: 0, way: true, glass: true },
    'window': { width: 1.2, height: 1.3, sill: 0.9, glass: true },
};
/** The ground that the leaves of a plan's opening sweep as they open, a ring for each. */
export function swings(o) {
    const two = o.kind === 'french' && o.width <= 2.05 && !o.slides, e = o.edge;
    if (!o.leaf && !two) return [];
    const side = two ? (o.exterior ? -e.outside : 1) : o.side === 'left' ? 1 : -1, w = two ? o.width / 2 : o.width, n = [e.normal[0] * side, e.normal[1] * side];
    return (two ? ['a', 'b'] : [o.hinge]).map((hinge) => {
        const k = hinge === 'a' ? 1 : -1, d = [e.dir[0] * k, e.dir[1] * k], root = add(add(e.wall.a, e.dir, k > 0 ? o.s0 : o.s1), n, e.half);
        return forward([root, ...Array.from({ length: 9 }, (_, i) => add(add(root, d, w * Math.sin(i * Math.PI / 16)), n, w * Math.cos(i * Math.PI / 16)))]);
    });
}
/** The compass by name. */
export const COMPASS = { 'north': 0, 'north-east': 45, 'east': 90, 'south-east': 135, 'south': 180, 'south-west': 225, 'west': 270, 'north-west': 315 };
export const compassName = (bearing) => Object.keys(COMPASS)[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];

const cm = (v) => Math.round(v * 1000) / 1000;
const point = (p) => [cm(p[0]), cm(p[1])];

export class Building {
    constructor({ name = 'House', site = {}, roof = { kind: 'gable', pitch: 35 }, walls = {}, slabs = {}, storeys = [], about = '', grounds = null, recovery = 0 } = {}) {
        /** The share of its heat that used air gives to the fresh: 0 where one opens windows, some 0.8 with a ventilation unit. */
        this.recovery = recovery;
        this.name = name;
        /** What is round it, for garden/grounds.js: the plot, its fall and what stands on it. */
        this.grounds = grounds;
        this.about = about;
        this.site = { place: [10, 51], north: 0, ...site };
        this.roof = roof;
        this.wallTypes = { ...WALLS, ...walls };
        this.slabTypes = { ...SLABS, ...slabs };
        this.storeys = [];
        this.count = 0;
        this.touch();
        for (const s of storeys) this.take(s);
    }

    /** Forgets what was worked out: to be called by who changes the data by hand. */
    touch() { this.plans = new Map(); this.over = null; return this; }

    take(s) {
        const storey = { name: s.name, height: s.height, walls: (s.walls || []).map((w) => ({ ...w, openings: w.openings || [] })), rooms: s.rooms || [], stairs: s.stairs || [], furniture: s.furniture || [] };
        for (const list of [storey.walls, storey.stairs, storey.rooms, storey.furniture, ...storey.walls.map((w) => w.openings)]) for (const o of list) this.count = Math.max(this.count, Number(/\d+$/.exec(o.id || '')?.[0] || 0));
        this.storeys.push(storey);
    }
    id(letter) { return `${letter}${++this.count}`; }

    // ---- Making ----

    /** A storey on top of those there are; `height` is from floor to floor. Gives its number. */
    addStorey({ name, height = 2.8 } = {}) {
        const n = this.storeys.length;
        this.storeys.push({ name: name || ['Ground floor', 'First floor', 'Second floor', 'Third floor'][n] || `Floor ${n}`, height, walls: [], rooms: [], stairs: [], furniture: [] });
        this.touch();
        return n;
    }
    /** A wall by its middle line; one inside goes up to the ceiling, or as far as its `height`. Gives its id. */
    wall(storey, a, b, { type = 'interior', height, id = this.id('w') } = {}) {
        if (!this.wallTypes[type]) throw new RangeError(`building: there is no wall '${type}': ${Object.keys(this.wallTypes).join(', ')}`);
        if (dist(a, b) < 0.01) throw new RangeError('building: a wall is longer than a centimetre');
        this.storey(storey).walls.push({ id, type, a: point(a), b: point(b), ...(height ? { height } : {}), openings: [] });
        this.touch();
        return id;
    }
    /** Walls along points, closed to a ring unless `open`. Gives their ids. */
    ring(storey, points, { type = 'exterior', open = false } = {}) {
        return points.slice(0, open ? -1 : undefined).map((p, i) => this.wall(storey, p, points[(i + 1) % points.length], { type }));
    }
    box(storey, [x0, y0], [x1, y1], options) { return this.ring(storey, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], options); }
    /** Names the room that a point is in. */
    room(storey, at, { name, use = 'room', id = this.id('r') } = {}) {
        this.storey(storey).rooms.push({ id, name: name || use[0].toUpperCase() + use.slice(1), use, at: point(at) });
        this.touch();
        return id;
    }
    /**
     * An opening in a wall, its middle `at` metres from the wall's a. A door hangs on the side
     * of `hinge` ('a' or 'b') and opens to the `side` ('left' or 'right' of the wall from a to b).
     * A french window over 2.05 m slides, a narrower one where `slides` says so.
     */
    open(wallId, { kind = 'window', at, width, height, sill, slides = false, hinge = 'a', side = 'left', id = this.id(kind === 'window' ? 'f' : 'd') } = {}) {
        const { item: wall } = this.need(wallId, 'wall'), k = OPENINGS[kind], l = dist(wall.a, wall.b);
        if (!k) throw new RangeError(`building: '${kind}' is not an opening: ${Object.keys(OPENINGS).join(', ')}`);
        const o = { id, kind, at: cm(at === undefined ? l / 2 : at), width: cm(width || k.width), height: height || k.height, sill: sill === undefined ? k.sill : sill };
        if (k.leaf) Object.assign(o, { hinge, side });
        if (slides) o.slides = true;
        if (!(o.at - o.width / 2 > -1e-6 && o.at + o.width / 2 < l + 1e-6)) throw new RangeError(`building: the ${kind} is ${o.width} m wide and does not fit at ${o.at} m of '${wallId}', which is ${cm(l)} m long`);
        const other = wall.openings.find((p) => Math.abs(p.at - o.at) < (p.width + o.width) / 2 && p.sill < o.sill + o.height && o.sill < p.sill + p.height);
        if (other) throw new RangeError(`building: the ${kind} at ${o.at} m of '${wallId}' lies over '${other.id}'`);
        wall.openings.push(o);
        this.touch();
        return id;
    }
    /** A stair up from a storey: `at` the corner of its first step, `angle` where it sets out to, `kind` straight, l or u. Under the last `under` metres of a straight one there may be a room. */
    stair(storey, { id = this.id('s'), ...rest }) {
        this.storey(storey).stairs.push({ id, kind: 'straight', width: 0.95, angle: 0, turn: 'left', ...rest, at: point(rest.at) });
        this.touch();
        return id;
    }

    // ---- Finding ----

    storey(n) { const s = this.storeys[n]; if (!s) throw new RangeError(`building: there is no storey ${n} of ${this.storeys.length}`); return s; }
    /** What has an id: { kind, storey, index, list, item, wall }, or null. */
    find(id) {
        for (const [index, storey] of this.storeys.entries()) {
            for (const [kind, list] of [['wall', storey.walls], ['room', storey.rooms], ['stair', storey.stairs], ['furniture', storey.furniture]]) { const item = list.find((o) => o.id === id); if (item) return { kind, storey, index, list, item }; }
            for (const wall of storey.walls) { const item = wall.openings.find((o) => o.id === id); if (item) return { kind: 'opening', storey, index, list: wall.openings, item, wall }; }
        }
        return null;
    }
    need(id, kind) {
        const f = this.find(id);
        if (!f || (kind && f.kind !== kind)) throw new RangeError(`building: there is no ${kind || 'thing'} '${id}'`);
        return f;
    }
    /** The height of a storey's floor over the ground floor's. */
    level(n) { return this.storeys.slice(0, n).reduce((h, s) => h + s.height, 0); }
    /** What lies over a storey: a floor, the top ceiling, or nothing under a flat roof, whose slab is the roof. */
    slabOver(n) { return n + 1 < this.storeys.length ? this.slabTypes.floor : this.roof && this.roof.kind === 'flat' ? null : this.slabTypes.ceiling; }
    slabUnder(n) { return n ? this.slabTypes.floor : this.slabTypes.ground; }
    halfOf(wall) { return thicknessOf(this.wallTypes[wall.type]) / 2; }
    /** The compass bearing of a direction of the plan. */
    bearing(d) { return ((Math.atan2(d[0], d[1]) / RAD + this.site.north) % 360 + 360) % 360; }

    /**
     * What follows from a storey's walls: { rooms, net, outline, outlines, openings, stairs, voids, z, height, clear }.
     * A room has ring, holes, area, perimeter, middle, width, length, name, use, id, openings.
     */
    plan(n) {
        const had = this.plans.get(n);
        if (had) return had;
        const storey = this.storey(n), net = network(storey.walls, (w) => this.halfOf(w)), over = this.slabOver(n);
        const plan = { index: n, storey, net, outlines: net.outlines, outline: net.outlines[0] || null, z: this.level(n), height: storey.height, clear: storey.height - (over ? thicknessOf(over) : 0), over, unnamed: [] };
        plan.rooms = net.rooms;
        plan.rooms.forEach((r) => { const [w, l] = spanOf(r.ring); Object.assign(r, { name: '', use: '', id: '', width: w, length: l, openings: [], storey: n, label: null }); });
        for (const label of storey.rooms) {
            const r = plan.rooms.find((o) => within(label.at, o.ring, o.holes));
            if (r && !r.label) Object.assign(r, { label, name: label.name, use: label.use, id: label.id }); else plan.unnamed.push(label);
        }
        // A name whose point a wall has come to stand on goes to the room beside it.
        plan.unnamed = plan.unnamed.filter((label) => {
            if (plan.rooms.some((o) => within(label.at, o.ring, o.holes))) return true;
            const [near] = plan.rooms.filter((o) => !o.label).map((r) => ({ r, off: offRing(label.at, r.ring) })).filter((o) => o.off < 0.3).sort((a, b) => a.off - b.off);
            if (near) Object.assign(near.r, { label, name: label.name, use: label.use, id: label.id });
            return !near;
        });
        plan.openings = [];
        for (const e of net.edges) for (const o of e.wall.openings) {
            if (o.at < e.s0 - 1e-9 || o.at > e.s1 + 1e-9 || plan.openings.some((p) => p.data === o)) continue;
            const k = OPENINGS[o.kind], found = { ...k, ...o, data: o, edge: e, wall: e.wall, middle: add(e.wall.a, e.dir, o.at), s0: o.at - o.width / 2, s1: o.at + o.width / 2, left: e.left, right: e.right, exterior: e.exterior };
            plan.openings.push(found);
            for (const r of new Set([e.left, e.right])) if (r) r.openings.push(found);
        }
        plan.stairs = storey.stairs.map((s) => ({ ...layStair(s, storey.height), id: s.id, data: s }));
        plan.voids = n ? this.storeys[n - 1].stairs.flatMap((s) => { const l = layStair(s, this.storeys[n - 1].height); return l.rings.map((ring) => ({ ring, stair: l, id: s.id })); }) : [];
        this.plans.set(n, plan);
        return plan;
    }
    /** All rooms, from the ground up. */
    get rooms() { return this.storeys.flatMap((_, n) => this.plan(n).rooms); }
    /** The roof over the top storey, or null when there is none to go over. */
    get cover() {
        if (this.over) return this.over;
        const top = this.storeys.length - 1, outline = top >= 0 && this.plan(top).outline;
        return outline && this.roof ? this.over = roofOver(this.roof, outline) : null;
    }
    /** How thick the roof is, straight up. */
    get roofDepth() { return this.roof.kind === 'flat' ? thicknessOf(this.slabTypes['flat roof']) : thicknessOf(this.slabTypes.tiles) / Math.cos((this.roof.pitch || 35) * RAD); }
    /** How high an edge of a plan stands over the floor, a gable not counted. */
    topOf(plan, edge) { return edge.exterior ? plan.height : Math.min(plan.clear, edge.wall.height || Infinity); }
    /** The outer face of an exterior edge, from corner to corner: metres along its wall. */
    faceOf(edge) {
        const k = edge.outside > 0 ? 'l' : 'r';
        return [edge.start, edge.end].map((end) => dot(sub(end[k], edge.wall.a), edge.dir));
    }
    /** How far it is up to the top of a storey's exterior walls along an edge's outer face, from its floor: [[metres along the wall, height], ...]. */
    crown(n, edge) {
        const { height } = this.storeys[n], [s0, s1] = this.faceOf(edge);
        if (n + 1 < this.storeys.length || !this.cover) return [[s0, height], [s1, height]];
        const face = add(edge.wall.a, edge.normal, edge.outside * edge.half);
        return this.cover.along(add(face, edge.dir, s0), add(face, edge.dir, s1)).map(([s, z]) => [s0 + s, height + Math.max(0, z)]);
    }
    /** The outline a slab has: over the walls' bearing layer, within what is in front of it. */
    slabRing(n) {
        const plan = this.plan(n), e = plan.net.edges.find((o) => o.exterior);
        if (!plan.outline || !e) return null;
        const layers = this.wallTypes[e.wall.type].layers, k = layers.findIndex((s) => !['render', 'insulation', 'air', 'timber'].includes(s.material) && s.thickness > 0.1);
        const before = layers.slice(0, k < 0 ? 0 : k).reduce((d, s) => d + s.thickness, 0);
        return offsetRing(plan.outline, -before);
    }

    // ---- Changing ----

    /** Takes a wall, opening, room name, stair or piece of furniture away. */
    remove(id) {
        const f = this.need(id), tied = f.kind === 'wall' ? this.ties(f.index) : null;
        f.list.splice(f.list.indexOf(f.item), 1);
        this.touch();
        if (tied) this.tie(f.index, tied);
        return this;
    }
    /** Changes what has an id: an opening's width, a wall's type, a room's name. */
    set(id, change) { Object.assign(this.need(id).item, change); return this.touch(); }

    // Which walls are about each named room, to know it again when they have moved.
    ties(n) { return this.plan(n).rooms.filter((r) => r.label).map((r) => ({ label: r.label, walls: new Set(r.sides.map((s) => s.edge.wall.id)) })); }
    tie(n, ties) {
        const { rooms } = this.plan(n), storey = this.storeys[n], pairs = [], had = new Set(), given = new Map();
        for (const t of ties) for (const r of rooms) {
            const ids = new Set(r.sides.map((s) => s.edge.wall.id)), both = [...ids].filter((w) => t.walls.has(w)).length;
            if (both) pairs.push({ t, r, like: both / (ids.size + t.walls.size - both) + (inside(t.label.at, r.ring) ? 0.2 : 0) });
        }
        pairs.sort((a, b) => b.like - a.like);
        for (const { t, r } of pairs) if (!had.has(r) && !given.has(t.label)) { had.add(r); given.set(t.label, r); }
        for (const [label, r] of given) if (!within(label.at, r.ring, r.holes)) label.at = point(r.middle);
        // Two rooms made one keep one name.
        const lost = new Set(ties.map((t) => t.label).filter((l) => !given.has(l)));
        if (lost.size) storey.rooms = storey.rooms.filter((l) => !lost.has(l));
        this.touch();
    }

    /**
     * Moves a wall by metres to its left, or by [x, y]. What is in line with it goes along, walls that end
     * at it grow or shrink, openings stay where they are in the plan, rooms keep their names. With
     * `through` the walls over and under it move as well.
     */
    moveWall(id, by, { through = false } = {}) {
        const { item: wall, index } = this.need(id, 'wall'), d = Array.isArray(by) ? by : add([0, 0], left(unit(sub(wall.b, wall.a))), by), a = wall.a.slice(), b = wall.b.slice();
        this.storeys.forEach((storey, n) => {
            if (n !== index && !through) return;
            const u = unit(sub(b, a)), seeds = n === index ? [wall] : storey.walls.filter((o) => this.inLine(o, a, u) && Math.max(...[o.a, o.b].map((p) => dot(sub(p, a), u))) > 0.01 && Math.min(...[o.a, o.b].map((p) => dot(sub(p, a), u))) < dist(a, b) - 0.01);
            if (seeds.length) this.shift(n, seeds, d);
        });
        return this;
    }
    inLine(o, p, u) { const n = left(u); return Math.abs(dot(sub(o.a, p), n)) < 2e-3 && Math.abs(dot(sub(o.b, p), n)) < 2e-3; }
    shift(n, seeds, d) {
        const { walls } = this.storeys[n], tied = this.ties(n), moving = new Set(seeds), across = Math.abs(dot(d, left(unit(sub(seeds[0].b, seeds[0].a))))) > 1e-6;
        for (let more = across; more;) {
            more = false;
            for (const o of walls) for (const m of moving) {
                if (moving.has(o) || !this.inLine(o, m.a, unit(sub(m.b, m.a))) || ![o.a, o.b].some((p) => offSegment(p, m.a, m.b) < 2e-3)) continue;
                moving.add(o);
                more = true;
            }
        }
        const follow = [];
        for (const o of walls) if (!moving.has(o)) for (const end of ['a', 'b']) {
            const m = [...moving].find((w) => offSegment(o[end], w.a, w.b) < 2e-3);
            if (!m) continue;
            // It keeps its own direction and ends on the moved wall's line.
            const e = unit(sub(o.b, o.a)), t = meet(o[end], e, add(m.a, d), sub(m.b, m.a));
            follow.push([o, end, t === null ? add(o[end], d) : add(o[end], e, t)]);
        }
        for (const [o, end, to] of follow) {
            if (end === 'a') { const by = dot(sub(to, o.a), unit(sub(o.b, o.a))); for (const w of o.openings) w.at = cm(w.at - by); }
            o[end] = point(to);
            if (len(sub(o.b, o.a)) < 0.01) throw new RangeError(`building: '${o.id}' would have no length left`);
        }
        for (const m of moving) { m.a = point(add(m.a, d)); m.b = point(add(m.b, d)); }
        this.touch();
        this.tie(n, tied);
    }

    // ---- In and out ----

    toJSON() {
        const own = (all, base) => Object.fromEntries(Object.entries(all).filter(([k, v]) => base[k] !== v));
        return JSON.parse(JSON.stringify({ name: this.name, about: this.about || undefined, site: this.site, roof: this.roof, walls: own(this.wallTypes, WALLS), slabs: own(this.slabTypes, SLABS), grounds: this.grounds || undefined, recovery: this.recovery || undefined, storeys: this.storeys }));
    }
    static from(json) { return new Building(typeof json === 'string' ? JSON.parse(json) : JSON.parse(JSON.stringify(json))); }
    clone() { return Building.from(this.toJSON()); }

    /** m2 of room, and of all that is within the outer faces of the walls. */
    get area() { return this.rooms.reduce((n, r) => n + r.area, 0); }
    get gross() { return this.storeys.reduce((n, _, i) => n + this.plan(i).outlines.reduce((s, r) => s + areaOf(r), 0), 0); }

    /** The building in words, a line for each room: for who cannot see the drawing. */
    describe() {
        const n = (v) => v.toFixed(1), out = [`${this.name}: ${this.storeys.length === 1 ? 'one storey' : `${this.storeys.length} storeys`}, ${n(this.area)} m2 of rooms, ${n(this.gross)} m2 over all.`];
        this.storeys.forEach((s, i) => {
            const plan = this.plan(i);
            out.push(`${s.name}, ${s.height} m from floor to floor:`);
            for (const r of plan.rooms) {
                const to = [...new Set(r.openings.filter((o) => o.way).map((o) => { const other = o.left === r ? o.right : o.left; return other ? other.name || 'a room without a name' : `outside, by a ${o.kind === 'french' ? 'french window' : o.kind} to the ${compassName(this.bearing(this.outward(o.edge)))}`; }))];
                const light = r.openings.filter((o) => o.kind === 'window').map((o) => compassName(this.bearing(this.outward(o.edge))));
                out.push(`  ${r.name || 'a room without a name'}: ${n(r.area)} m2, ${n(r.width)} by ${n(r.length)} m; ${to.length ? `leads to ${to.join(', ')}` : 'no way in'}${light.length ? `; windows to the ${[...new Set(light)].join(' and ')}` : ''}.`);
            }
        });
        if (this.cover) out.push(`A ${this.roof.kind} roof${this.cover.pitch ? ` of ${this.cover.pitch} degrees` : ''}, ${n(this.cover.area)} m2.`);
        return out.join('\n');
    }
    /** The way out of an exterior edge. */
    outward(edge) { return edge.outside > 0 ? edge.normal : [-edge.normal[0], -edge.normal[1]]; }
}
