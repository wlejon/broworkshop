// adapt.js: a building changed by hand and still a building: a wall or a door pulled goes as far as the rules
// let it, what stands in changed rooms is set anew, and what is wrong is mended.
//
//     const pull = pullWall(building, 'w5');
//     pull.to(0.6).building;            // the wall 0.6 m to its left, or as far as it goes: .by, .stopped
//     mend(building, check(building).faults[0]);

import { USES } from './brief.js';
import { check, RULES } from './checks.js';
import { untangle } from './design.js';
import { furnish, placeOf } from './furnish.js';
import { insulationFor, uValue } from './materials.js';
import { swings } from './model.js';
import { add, dist, dot, forward, left, offRing, overlap, sub, unit, within } from './plane.js';
import { footprint } from './walls.js';

const STEP = 0.05;
const f2 = (v) => v.toFixed(2);

// ---- What must hold while something is pulled ----

/** The rules that a pull may not break, quickly: Map of what is wrong to { by, says }, `by` how much. */
export function wrongs(building) {
    const out = new Map(), put = (key, by, says) => { if (by > 1e-6) out.set(key, { by, says }); };
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n);
        for (const label of storey.rooms) if (plan.unnamed.includes(label)) put(`lost ${label.id}`, 1, `${label.name} would be gone`);
        put(`nameless ${n}`, plan.rooms.filter((r) => !r.label).length, 'a room without a name would come about');
        for (const r of plan.rooms) {
            const use = USES[r.use];
            if (!use) continue;
            put(`area ${r.id}`, use.least - r.area, `${r.name} needs ${use.least} m²`);
            put(`width ${r.id}`, (r.use === 'hall' ? RULES.corridor : use.width) - r.width, `${r.name} must stay ${f2(r.use === 'hall' ? RULES.corridor : use.width)} m wide`);
        }
        for (const w of storey.walls) {
            const l = dist(w.a, w.b);
            w.openings.forEach((o, i) => {
                const found = plan.openings.find((p) => p.data === o), half = o.width / 2, [from, to] = found ? [found.edge.s0 + found.edge.half * 0.4, found.edge.s1 - found.edge.half * 0.4] : [0, l];
                put(`opening ${o.id}`, Math.max(from - o.at + half, o.at + half - to), `the ${o.kind} would run into a wall`);
                for (const p of w.openings.slice(0, i)) put(`pair ${p.id} ${o.id}`, half + p.width / 2 + 0.06 - Math.abs(o.at - p.at), `the ${o.kind} would run into the ${p.kind} beside it`);
            });
        }
        const stairs = [...plan.stairs.flatMap((s) => s.stands.map((ring) => ({ ring, id: s.id }))), ...plan.voids.map((v) => ({ ring: v.ring, id: v.id }))];
        for (const e of plan.net.edges) if (!e.wall.height) for (const s of stairs) if (overlap(forward(s.ring), forward(footprint(e)), 0.025)) put(`stair ${s.id} ${n} ${e.wall.id}`, 1, 'the stair is in the way');
        for (const o of plan.openings) if (o.way && !o.exterior) for (const s of stairs) if (offRing(o.middle, s.ring) < 0.02 || within(o.middle, s.ring)) put(`door ${o.id} ${s.id}`, 1, `the ${o.kind} would open onto the stair`);
    });
    return out;
}
/** The first thing that is worse in one than in the other, or null. */
export function worse(before, after) { for (const [key, v] of after) if (v.by > (before.get(key)?.by || 0) + 1e-3) return v; return null; }

/** Something pulled along by metres: `make(building, by)` changes a copy. It goes step by step and stays where the next step would break a rule. */
export class Pull {
    constructor(building, make) { Object.assign(this, { building, make, base: wrongs(building), by: 0, now: building, stopped: '' }); }
    /** As near to `by` as it goes: { building, by, stopped }, `stopped` saying by what. */
    to(by) {
        const goal = Math.round(by / STEP), way = Math.sign(goal - Math.round(this.by / STEP));
        this.stopped = '';
        for (let k = Math.round(this.by / STEP); k !== goal;) {
            k += way;
            const v = Math.round(k * STEP * 1000) / 1000, next = v ? this.building.clone() : this.building;
            try { if (v) this.make(next, v); } catch (e) { this.stopped = e.message.replace(/^building: /, ''); break; }
            const bad = v ? worse(this.base, wrongs(next)) : null;
            if (bad) { this.stopped = bad.says; break; }
            this.by = v;
            this.now = next;
        }
        return { building: this.now, by: this.by, stopped: this.stopped };
    }
}
const isOuter = (building, id) => { const { index } = building.need(id, 'wall'); return building.plan(index).net.edges.some((e) => e.wall.id === id && e.exterior); };
/** Pulls a wall to its left (or, below nothing, to its right); an outer one on every floor. */
export function pullWall(building, id) { const through = isOuter(building, id); return new Pull(building, (b, by) => b.moveWall(id, by, { through })); }
/** Pulls a door or a window along its wall. */
export function pullOpening(building, id) { const { at } = building.need(id, 'opening').item; return new Pull(building, (b, by) => b.set(id, { at: at + by })); }

/** Whether a piece of furniture may stand where it does: in its room, off others, stairs and the swing of doors. */
export function stands(building, id) {
    const { item, storey, index } = building.need(id, 'furniture'), plan = building.plan(index), room = plan.rooms.find((r) => r.id === item.room), ring = placeOf(item);
    if (!room || !ring.every((p) => within(p, room.ring, room.holes) || offRing(p, room.ring) < 2e-3)) return false;
    const others = [...storey.furniture.filter((f) => f !== item).map(placeOf), ...plan.openings.flatMap(swings), ...plan.stairs.flatMap((s) => s.stands), ...plan.voids.map((v) => v.ring)];
    return !others.some((r) => overlap(forward(r), ring, 0.005));
}

// ---- After a change ----

const markOf = (r) => JSON.stringify([r.use, r.ring.map((p) => p.map((v) => Math.round(v * 200))), r.openings.map((o) => [o.kind, Math.round(o.width * 100), o.middle.map((v) => Math.round(v * 200)), o.hinge, o.side, !!o.slides]).sort()]);
/**
 * Sets the furniture anew in the rooms that differ from those of `before`, and hangs doors that hit each other
 * the other way. A room where a piece was put by hand (`held`) keeps what it has while all of it still fits.
 * Gives what found no place.
 */
export function refit(building, before, options = {}) {
    untangle(building, { move: false });
    const had = new Map((before ? before.rooms : []).filter((r) => r.id).map((r) => [r.id, markOf(r)])), changed = building.rooms.filter((r) => r.id && had.get(r.id) !== markOf(r)), named = new Set(building.rooms.map((r) => r.id));
    for (const storey of building.storeys) storey.furniture = storey.furniture.filter((f) => named.has(f.room));
    const keeps = (r) => { const own = building.storeys[r.storey].furniture.filter((f) => f.room === r.id); return own.some((f) => f.held) && own.every((f) => stands(building, f.id)); };
    const anew = changed.filter((r) => !keeps(r)).map((r) => r.id);
    return anew.length ? furnish(building, { people: 4, ...options, rooms: anew }) : [];
}

/** Makes the stretch of a wall between two joints a wall of its own, which keeps the id. */
export function carve(building, edge) {
    const { wall, s0, s1 } = edge, storey = building.storeys.find((s) => s.walls.includes(wall)), l = dist(wall.a, wall.b), dir = unit(sub(wall.b, wall.a)), at = (s) => add(wall.a, dir, s).map((v) => Math.round(v * 1000) / 1000);
    const parts = [[0, s0], [s0, s1], [s1, l]].filter(([a, b]) => b - a > 0.01).map(([a, b]) => ({ ...wall, id: a === s0 && b === s1 ? wall.id : building.id('w'), a: at(a), b: at(b), openings: wall.openings.filter((o) => o.at >= a && o.at < b).map((o) => ({ ...o, at: Math.round((o.at - a) * 1000) / 1000 })) }));
    storey.walls.splice(storey.walls.indexOf(wall), 1, ...parts);
    building.touch();
    return wall.id;
}

/** The edges between two rooms of a floor, the longest first. */
export const between = (building, a, b) => building.plan(a.storey).net.edges.filter((e) => (e.left === a && e.right === b) || (e.left === b && e.right === a)).sort((p, q) => q.length - p.length);

/** A room made as large as `area` m2 by moving the one of its walls that costs the others least: { building, area, by, wall, stopped }. */
export function resize(building, id, area) {
    const room = building.rooms.find((r) => r.id === id);
    if (!room) throw new RangeError(`building: there is no room '${id}'`);
    const grow = area > room.area, walls = new Map(), found = [];
    for (const { edge, left: on } of room.sides) if (!walls.has(edge.wall.id)) walls.set(edge.wall.id, { edge, out: (on ? -1 : 1) * (grow ? 1 : -1) });
    for (const [wall, { edge, out }] of walls) {
        const pull = pullWall(building, wall);
        let last = { building, by: 0, stopped: '' }, size = room.area;
        for (let v = STEP; v < 6; v += STEP) {
            const next = pull.to(out * v), now = next.building.rooms.find((r) => r.id === id);
            if (!now || next.stopped) { last = { ...last, stopped: next.stopped }; break; }
            // The nearer one of the two steps about the size.
            if (last.by && Math.abs(now.area - area) > Math.abs(size - area)) break;
            last = next;
            size = now.area;
            if (grow ? size >= area : size <= area) break;
        }
        if (Math.abs(size - room.area) < 0.05) { found.push({ building, wall, area: size, by: 0, stopped: last.stopped, cost: Infinity }); continue; }
        const others = last.building.rooms.reduce((n, r) => { const old = building.rooms.find((o) => o.id === r.id); return r.id === id || !old ? n : n + Math.max(0, old.area - r.area) / Math.max(2, r.area); }, 0);
        found.push({ building: last.building, wall, area: size, by: last.by, stopped: last.stopped, cost: Math.abs(size - area) * 3 + others * 4 + (edge.exterior ? 3 : 0) });
    }
    const best = found.sort((a, b) => a.cost - b.cost)[0];
    if (!best || best.cost === Infinity) throw new RangeError(`building: ${room.name} cannot be made ${grow ? 'larger' : 'smaller'}: ${[...new Set(found.map((f) => f.stopped).filter(Boolean))].slice(0, 2).join('; ') || 'no wall of it moves'}`);
    return best;
}

// ---- Mending ----

const thicker = (type, by) => { const layers = type.layers.map((l) => ({ ...l })), i = layers.findIndex((l) => l.material === 'insulation'); if (i >= 0) layers[i].thickness = Math.round((layers[i].thickness + by) * 100) / 100; else layers.splice(1, 0, { material: 'insulation', thickness: by }); return { ...type, layers }; };

// What may mend a fault, as [what is said of it, what does it].
function* remedies(building, fault, options) {
    const f = fault.id ? building.find(fault.id) : null, room = building.rooms.find((r) => r.id && r.id === fault.id), door = f && f.kind === 'opening' ? f.item : null, short = Math.abs((fault.limit || 0) - (fault.value || 0));
    const walls = room ? [...new Map(room.sides.map((s) => [s.edge.wall.id, s])).values()] : [];
    const pulled = function* (metres) { for (const s of walls.sort((a, b) => a.edge.exterior - b.edge.exterior)) yield [`a wall of ${room.name} is moved`, (b) => { const p = pullWall(b, s.edge.wall.id).to((s.left ? -1 : 1) * Math.ceil(metres / STEP) * STEP); if (!p.by) throw new RangeError('building: it does not move'); return p.building; }]; };
    switch (fault.rule) {
        case 'swing':
            if (!door) return;
            if (door.hinge) { yield ['the door hangs on its other side', (b) => b.set(door.id, { hinge: door.hinge === 'a' ? 'b' : 'a' })]; yield ['the door opens the other way', (b) => b.set(door.id, { side: door.side === 'left' ? 'right' : 'left' })]; yield ['the door is hung the other way round', (b) => b.set(door.id, { hinge: door.hinge === 'a' ? 'b' : 'a', side: door.side === 'left' ? 'right' : 'left' })]; }
            if (door.kind === 'french') yield ['the garden door slides', (b) => b.set(door.id, { slides: true })];
            yield ['the rooms are furnished anew', (b) => { furnish(b, options); }];
            return;
        case 'door': if (door) yield [`the door is ${f2(fault.limit)} m wide`, (b) => b.set(door.id, { width: fault.limit })]; return;
        case 'opening': {
            if (!door) return;
            for (const e of building.plan(f.index).net.edges) if (e.wall === f.wall && e.length > door.width + 0.3) yield [`the ${door.kind} is moved clear of the walls`, (b) => b.set(door.id, { at: Math.max(e.s0 + door.width / 2 + 0.17, Math.min(e.s1 - door.width / 2 - 0.17, door.at)) })];
            return;
        }
        case 'daylight': {
            const glass = room.openings.filter((o) => o.glass && o.exterior), lacks = short * room.area;
            for (const o of glass.sort((a, b) => b.width - a.width)) yield [`a window of ${room.name} is wider`, (b) => b.set(o.id, { width: Math.ceil((o.width + lacks / o.height + 0.02) * 20) / 20 })];
            for (const { edge } of room.sides) if (edge.exterior) for (const k of [0.5, 0.25, 0.75]) yield [`${room.name} has another window`, (b) => { b.open(edge.wall.id, { kind: 'window', width: Math.max(0.6, Math.min(2.2, Math.ceil(lacks / 1.3 * 10 + 0.5) / 10)), at: edge.s0 + edge.length * k }); }];
            return;
        }
        case 'area': yield* pulled(short / Math.max(1, room.length)); return;
        case 'width': yield* pulled(short); return;
        case 'height': yield [`the floor is ${f2(short)} m higher`, (b) => { b.storeys[room.storey].height = Math.round((b.storeys[room.storey].height + short) * 100 + 0.4) / 100; b.touch(); }]; return;
        case 'corridor': {
            const own = building.storeys[room.storey].furniture.filter((p) => p.room === room.id);
            if (own.length) yield [`nothing stands in the ${room.name.toLowerCase()}`, (b) => { for (const p of own) b.remove(p.id); }];
            yield* pulled(short);
            return;
        }
        case 'escape': yield ['the rooms are furnished anew', (b) => { furnish(b, options); }]; return;
        case 'wheelchair': yield ['the doors of the ground floor are 0.90 m wide', (b) => { for (const o of b.plan(0).openings) if (o.leaf && o.width < 0.9) b.set(o.id, { width: 0.9 }); }]; yield* pulled(Math.max(0.1, short)); return;
        case 'insulation': case 'heat': {
            const put = (list, name, as, limit) => [`${list[name].name} is better insulated`, (b) => { const own = list === building.wallTypes ? b.wallTypes : b.slabTypes, by = fault.rule === 'heat' ? 0.06 : insulationFor(own[name], limit, as); own[name] = thicker(own[name], Math.max(0.01, by)); b.touch(); }];
            for (const [k, t] of Object.entries(building.wallTypes)) if (fault.says.startsWith(t.name) && Math.abs(uValue(t) - fault.value) < 1e-9) yield put(building.wallTypes, k, 'wall', fault.limit);
            for (const [k, as] of [['ground', 'ground'], ['ceiling', 'ceiling'], ['flat roof', 'roof']]) if (fault.says.startsWith(building.slabTypes[k].name)) yield put(building.slabTypes, k, as, fault.limit);
            if (fault.rule !== 'heat') return;
            // A little insulation, or else the used air's heat is kept; both for a small house in the cold.
            for (const [more, keep] of [[0.06, false], [0, true], [0.06, true], [0.14, true]]) if (!keep || !building.recovery) yield [[more && `walls, floor and roof have ${Math.round(more * 100)} cm more insulation`, keep && 'a ventilation unit keeps the heat of the used air'].filter(Boolean).join(', and '), (b) => {
                if (keep) b.recovery = 0.8;
                if (!more) return;
                for (const [k, t] of Object.entries(b.wallTypes)) if (!t.inner && b.storeys.some((s) => s.walls.some((w) => w.type === k))) b.wallTypes[k] = thicker(t, more);
                for (const k of ['ground', building.roof.kind === 'flat' ? 'flat roof' : 'ceiling']) b.slabTypes[k] = thicker(b.slabTypes[k], more);
                b.touch();
            }];
            return;
        }
        case 'stair': if (f && f.kind === 'stair' && /wide/.test(fault.says)) yield ['the stair is wider', (b) => b.set(f.item.id, { width: fault.limit })]; return;
        case 'rooms': for (const r of building.rooms) if (!r.label) { yield ['the room has a name', (b) => { b.room(r.storey, r.middle, { name: 'Room', use: 'room' }); }]; return; } return;
        default:
    }
}

/**
 * Tries what may mend a fault of check() and gives what leaves the fewest: { building, said, left }, or null
 * when nothing makes fewer. `options` are check's and furnish's: people, wheelchair, rules, climate.
 */
export function mend(building, fault, options = {}) {
    const many = check(building, options).faults.length, base = wrongs(building);
    let best = null, tried = 0;
    for (const [said, act] of remedies(building, fault, options)) {
        if (++tried > 9) break;
        let b = building.clone();
        try {
            const other = act(b);
            if (other && other.storeys) b = other;
            if (worse(base, wrongs(b))) continue;
            refit(b, building, options);
        } catch (_) { continue; }
        const left_ = check(b, options).faults;
        if (left_.length < many && (!best || left_.length < best.left)) best = { building: b, said, left: left_.length };
        if (best && best.left === many - 1 && tried > 3) break;
    }
    return best;
}

/** Mends all that can be: { building, said: [what was done], left: the faults that stay }. */
export function mendAll(building, options = {}, most = 12) {
    const said = [];
    let { faults } = check(building, options);
    for (let i = 0; i < faults.length && said.length < most;) {
        const done = mend(building, faults[i], options);
        if (!done) { i++; continue; }
        ({ building } = done);
        said.push(done.said);
        // Those tried before may go now, but each is tried once.
        const tried = faults.slice(0, i);
        faults = check(building, options).faults.filter((f) => !tried.some((g) => g.rule === f.rule && g.id === f.id));
        i = 0;
    }
    return { building, said, left: said.length ? check(building, options).faults : faults };
}

/** How far a point is along a wall, and how far to its left. */
export const alongWall = (wall, p) => { const d = unit(sub(wall.b, wall.a)), v = sub(p, wall.a); return [dot(v, d), dot(v, left(d))]; };
