// checks.js: whether a building is one to live in: each rule with a sentence on what was found, what it
// should be and what would mend it; and what it is made of, counted.
//
// The limits are those usual in European building codes and handbooks, not one country's law: give your
// own as `rules`.

import { USES } from './brief.js';
import { heatDemand } from './heat.js';
import { insulationFor, materialOf, thicknessOf, uValue } from './materials.js';
import { placeOf } from './furnish.js';
import { swings } from './model.js';
import { areaOf, dist, overlap } from './plane.js';
import { escape, escapeLengths, passageOf, reached } from './ways.js';

export const RULES = {
    height: 2.4,                                                  // clear, of rooms people stay in
    daylight: 0.125,                                              // of windows to the floor, 1 : 8
    door: 0.8, smallDoor: 0.7, frontDoor: 0.9,                    // clear widths
    corridor: 0.9,                                                // past everything that stands in it
    pace: [0.59, 0.65], riser: 0.2, going: 0.23, stair: 0.8,      // two risers and a going; the most, the least, the least
    escape: 35,                                                   // metres to a way out
    turning: 1.5, wheelDoor: 0.85,                                // for a wheelchair
    u: { wall: 0.24, ceiling: 0.2, roof: 0.2, ground: 0.3 },      // W/(m2 K), the most
    heat: 75,                                                     // kWh/m2 a year, the most
};
const f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);

/**
 * Holds a building to rules: { ok, faults, passed, all, heat }. Each is { rule, ok, room, id, value, limit, says, remedy }.
 * With `wheelchair` the ground floor is tried in one.
 */
export function check(building, { rules = {}, wheelchair = false, climate, heat = {} } = {}) {
    const R = { ...RULES, ...rules, u: { ...RULES.u, ...(rules.u || {}) } }, all = [];
    const put = (rule, ok, says, remedy = '', more = {}) => all.push({ rule, ok: !!ok, says, remedy: ok ? '' : remedy, ...more });
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n);
        if (!plan.rooms.length) { put('rooms', false, `${storey.name} encloses no room.`, 'Close its walls: every end has to meet another wall.'); return; }
        for (const label of plan.unnamed) put('rooms', false, `'${label.name}' names a room that is not there, or that has a name already.`, `Move its point into the room it is of, or take it away: remove('${label.id}').`, { id: label.id });
        for (const r of plan.rooms) {
            const use = USES[r.use], name = r.name || 'A room without a name', about = { room: r.name, id: r.id };
            if (!r.label) put('rooms', false, `On the ${storey.name.toLowerCase()} a room of ${f1(r.area)} m2 has no name.`, `Name it: room(${n}, [${r.middle.map(f2).join(', ')}], { name, use }).`, about);
            if (!use) continue;
            put('area', r.area >= use.least - 0.05, `${name} has ${f1(r.area)} m2; ${f1(use.least)} is the least for ${r.use === 'hall' ? 'a hall' : 'such a room'}.`, `Move one of its walls by ${f2(Math.max(0.05, (use.least - r.area) / Math.max(1, r.length)))} m.`, { ...about, value: r.area, limit: use.least });
            if (r.use !== 'hall') put('width', r.width >= use.width - 0.02, `${name} is ${f2(r.width)} m wide at its narrower side; it wants ${f2(use.width)}.`, `Move a long wall of it by ${f2(use.width - r.width)} m.`, { ...about, value: r.width, limit: use.width });
            if (use.light) {
                const glass = r.openings.filter((o) => o.glass && o.exterior).reduce((s, o) => s + o.width * o.height, 0), want = r.area * R.daylight;
                put('daylight', glass >= want - 0.01, glass ? `${name} has ${f1(glass)} m2 of windows to ${f1(r.area)} m2 of floor, ${share(glass / r.area)}; ${share(R.daylight)} is asked.` : `${name} has no window.`, glass ? `Make its windows ${f1(want - glass)} m2 larger, by ${f2((want - glass) / 1.3)} m of width.` : `Open an outer wall: a window of ${f1(want)} m2, or change it with a room that needs none.`, { ...about, value: glass / r.area, limit: R.daylight });
                put('height', plan.clear >= R.height - 0.005, `${name} is ${f2(plan.clear)} m high; ${f2(R.height)} is asked.`, `Make ${storey.name.toLowerCase()} ${f2(R.height - plan.clear)} m higher.`, { ...about, value: plan.clear, limit: R.height });
            }
            if (r.use === 'hall') {
                const w = passageOf(building, r);
                if (w !== null) put('corridor', w >= R.corridor - 0.001, `In the ${r.name.toLowerCase()} ${f2(w)} m stay free from door to door; ${f2(R.corridor)} is asked.`, 'Take away what stands in it, or move the wall across from the stair.', { ...about, value: w, limit: R.corridor });
            }
        }
        for (const o of plan.openings) {
            const between = [o.left, o.right].filter(Boolean), names = between.map((r) => r.name || 'a room').join(' and ');
            if (o.at - o.width / 2 < o.edge.s0 + o.edge.half * 0.2 || o.at + o.width / 2 > o.edge.s1 - o.edge.half * 0.2) put('opening', false, `The ${o.kind} '${o.id}' (${names}) runs into another wall.`, `Move it along: set('${o.id}', { at }) between ${f2(o.edge.s0 + o.width / 2 + 0.15)} and ${f2(o.edge.s1 - o.width / 2 - 0.15)}.`, { id: o.id });
            if (!o.way || o.glass || o.kind === 'garage door') continue;
            const small = between.some((r) => USES[r.use]?.small), least = o.exterior ? R.frontDoor : small ? R.smallDoor : R.door;
            put('door', o.width >= least - 0.001, `The ${o.kind} ${o.exterior ? 'of the house' : `between ${names}`} is ${f2(o.width)} m wide; ${f2(least)} is asked.`, `Make it wider: set('${o.id}', { width: ${least} }).`, { id: o.id, value: o.width, limit: least });
        }
        // Doors that hit each other, and what stands in their way.
        const doors = plan.openings.map((o) => ({ o, rings: swings(o) })).filter((d) => d.rings.length), hit = (a, b) => a.some((p) => b.some((q) => overlap(p, q, 0.02)));
        const called = ({ o }) => `the ${o.kind === 'french' ? 'garden door' : o.kind} ${o.exterior ? `of ${(o.left || o.right).name || 'a room'}` : `between ${o.left.name || 'a room'} and ${o.right.name || 'a room'}`}`;
        doors.forEach((a, i) => {
            for (const b of doors.slice(0, i)) if (hit(a.rings, b.rings)) { const it = a.o.leaf ? a.o : b.o; put('swing', false, `${called(b).replace('t', 'T')} and ${called(a)} hit each other as they open.`, `Hang one the other way: set('${it.id}', { ${it.hinge ? `hinge: '${it.hinge === 'a' ? 'b' : 'a'}'` : 'slides: true'} }), or let it open to the other side${[a.o, b.o].some((o) => o.kind === 'french') ? ', or the garden door slide (slides: true)' : ''}.`, { id: it.id }); }
            for (const f of storey.furniture) if (hit(a.rings, [placeOf(f)])) put('swing', false, `${called(a).replace('t', 'T')} hits the ${f.kind} as it opens.`, `Move '${f.id}', or hang the door the other way.`, { id: a.o.id });
        });
        // An opening whose wall has been moved away from under it.
        for (const w of storey.walls) for (const o of w.openings) if (o.at - o.width / 2 < -1e-6 || o.at + o.width / 2 > dist(w.a, w.b) + 1e-6) put('opening', false, `The ${o.kind} '${o.id}' lies beyond the end of its wall '${w.id}'.`, `Move it: set('${o.id}', { at: ${f2(dist(w.a, w.b) / 2)} }).`, { id: o.id });
        for (const s of plan.stairs) {
            const words = `${s.risers} steps of ${Math.round(s.rise * 1000)} by ${Math.round(s.going * 1000)} mm`;
            put('stair', s.pace >= R.pace[0] - 1e-9 && s.pace <= R.pace[1] + 1e-9 && s.rise <= R.riser + 1e-9 && s.going >= R.going - 1e-9, `The stair has ${words}: two risers and a going are ${Math.round(s.pace * 1000)} mm; ${R.pace[0] * 1000} to ${R.pace[1] * 1000} walk well.`, `Give it goings of ${f2(0.63 - 2 * s.rise)} m, or a step ${s.rise > R.riser ? 'more' : 'less'}.`, { id: s.id, value: s.pace, limit: R.pace[1] });
            put('stair', s.width >= R.stair - 0.001, `The stair is ${f2(s.width)} m wide; ${f2(R.stair)} is asked.`, `Make it wider: set('${s.id}', { width: ${R.stair} }).`, { id: s.id, value: s.width, limit: R.stair });
        }
        if (n + 1 < building.storeys.length && !plan.stairs.length) put('stair', false, `No stair leads up from the ${storey.name.toLowerCase()}.`, `Lay one: stair(${n}, { at, angle }).`);
    });

    if (building.storeys.length && building.plan(0).outline) {
        for (const [r, far] of escapeLengths(building)) put('escape', far <= R.escape, far === Infinity ? `There is no way out of ${r.name || 'a room'}.` : `From ${r.name || 'a room'} it is at most ${f1(far)} m to a way out; ${R.escape} are allowed.`, far === Infinity ? 'Give it a door, or move the furniture that stands before it.' : 'Give the house another door, or that floor another stair.', { room: r.name, id: r.id, value: far, limit: R.escape });
        if (wheelchair) wheels(building, R, put);
    }
    for (const [type, w] of Object.entries(building.wallTypes)) {
        if (w.inner || !building.storeys.some((s) => s.walls.some((o) => o.type === type))) continue;
        const u = uValue(w);
        put('insulation', u <= R.u.wall + 0.0005, `${w.name}: a U-value of ${f2(u)} W/(m2 K), ${Math.round(thicknessOf(w) * 1000)} mm thick; ${f2(R.u.wall)} is the most.`, `Add ${Math.round(insulationFor(w, R.u.wall) * 100)} cm of insulation.`, { value: u, limit: R.u.wall });
    }
    const flat = building.roof && building.roof.kind === 'flat';
    for (const [slab, as, key] of [['ground', 'ground', 'ground'], flat ? ['flat roof', 'roof', 'roof'] : ['ceiling', 'ceiling', 'ceiling']]) {
        const s = building.slabTypes[slab], u = uValue(s, as);
        put('insulation', u <= R.u[key] + 0.0005, `${s.name}: a U-value of ${f2(u)} W/(m2 K); ${f2(R.u[key])} is the most.`, `Add ${Math.round(insulationFor(s, R.u[key], as) * 100)} cm of insulation.`, { value: u, limit: R.u[key] });
    }
    let need = null;
    if (building.area > 0) {
        need = heatDemand(building, { ...heat, ...(climate ? { climate } : {}) });
        const worst = need.rows.slice().sort((a, b) => b.loss - a.loss)[0];
        put('heat', need.perArea <= R.heat, `Heating takes about ${Math.round(need.demand)} kWh a year, ${Math.round(need.perArea)} to a square metre (${need.climate}); ${R.heat} are the most. The sun gives ${Math.round(need.sun)} kWh of what is lost.`, `Most is lost by ${worst.part.toLowerCase()}, ${Math.round(worst.loss)} W/K: begin there.`, { value: need.perArea, limit: R.heat });
    }
    const faults = all.filter((c) => !c.ok);
    return { ok: !faults.length, faults, passed: all.filter((c) => c.ok), all, heat: need };
}
const share = (v) => `1 : ${(1 / v).toFixed(1).replace(/\.0$/, '')}`;

// The ground floor in a wheelchair: through the doors and past the furniture, with room to turn in every room.
function wheels(building, R, put) {
    const clear = 0.36, [{ ground, ways }] = escape(building, { clear, cell: 0.05, stairs: false }), { plan } = ground;
    plan.rooms.forEach((r, i) => {
        if (USES[r.use]?.small && r.use === 'store') return;
        let there = false, turn = 0;
        for (let c = 0; c < ground.room.length; c++) if (ground.room[c] === i && reached(ways.length[c])) { there = true; turn = Math.max(turn, ground.off[c]); }
        const narrow = r.openings.filter((o) => o.way && !o.glass && o.width < R.wheelDoor - 0.001), about = { room: r.name, id: r.id };
        put('wheelchair', there, there ? `${r.name} is reached in a wheelchair.` : `${r.name} is not reached in a wheelchair.`, narrow.length ? `Its door is ${f2(narrow[0].width)} m wide: ${f2(R.wheelDoor)} is needed.` : 'Clear 0.80 m from the front door to it: furniture or a corner is in the way.', about);
        if (there) put('wheelchair', turn * 2 >= R.turning - 0.06, `In ${r.name} there is a free circle of ${f2(turn * 2)} m to turn in; ${f2(R.turning)} is asked.`, `Take furniture out or move a wall by ${f2(Math.max(0.05, R.turning - turn * 2))} m.`, { ...about, value: turn * 2, limit: R.turning });
    });
}

// ---- Counted ----

/**
 * What a building is made of: { rooms, walls, openings, slabs, materials, tables }. `tables` are the same as
 * texts, each { title, head, rows }.
 */
export function quantities(building) {
    const rooms = [], walls = new Map(), openings = new Map(), slabs = [], materials = new Map(), use = (type, area) => { for (const l of type.layers) if (l.material !== 'air') { const m = materials.get(l.material) || { material: l.material, volume: 0 }; m.volume += l.thickness * area; materials.set(l.material, m); } };
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n);
        for (const r of plan.rooms) rooms.push({ storey: storey.name, room: r.name, area: r.area, perimeter: r.perimeter, volume: r.area * plan.clear, glass: r.openings.filter((o) => o.glass && o.exterior).reduce((s, o) => s + o.width * o.height, 0) });
        for (const e of plan.net.edges) {
            const w = walls.get(e.wall.type) || { type: e.wall.type, name: building.wallTypes[e.wall.type].name, thickness: thicknessOf(building.wallTypes[e.wall.type]), length: 0, gross: 0, net: 0 };
            const crown = e.exterior ? building.crown(n, e) : [[e.s0, building.topOf(plan, e)], [e.s1, building.topOf(plan, e)]], gross = crown.slice(1).reduce((s, [x, z], i) => s + (x - crown[i][0]) * (z + crown[i][1]) / 2, 0), holes = plan.openings.filter((o) => o.edge === e).reduce((s, o) => s + o.width * o.height, 0);
            w.length += e.length; w.gross += gross; w.net += gross - holes;
            use(building.wallTypes[e.wall.type], gross - holes);
            walls.set(e.wall.type, w);
        }
        for (const o of plan.openings) { const key = `${o.kind} ${f2(o.width)} × ${f2(o.height)}`, k = openings.get(key) || { kind: o.kind, width: o.width, height: o.height, count: 0, area: 0 }; k.count++; k.area += o.width * o.height; openings.set(key, k); }
        const ring = building.slabRing(n), hole = plan.voids.reduce((s, v) => s + areaOf(v.ring), 0);
        if (ring) { const type = building.slabUnder(n), area = areaOf(n ? ring : plan.outline) - hole; slabs.push({ name: `${type.name}${n ? ` of the ${storey.name.toLowerCase()}` : ''}`, area }); use(type, area); if (plan.over && n === building.storeys.length - 1) { slabs.push({ name: plan.over.name, area: areaOf(ring) }); use(plan.over, areaOf(ring)); } }
    });
    if (building.cover) { const type = building.roof.kind === 'flat' ? building.slabTypes['flat roof'] : building.slabTypes.tiles; slabs.push({ name: type.name, area: building.cover.area }); use(type, building.cover.area); }
    for (const m of materials.values()) m.tonnes = m.volume * materialOf(m.material).density / 1000;
    const total = (list, k) => list.reduce((s, r) => s + r[k], 0), w = [...walls.values()], o = [...openings.values()].sort((a, b) => a.kind.localeCompare(b.kind) || b.width - a.width), m = [...materials.values()].sort((a, b) => b.volume - a.volume);
    const tables = [
        { title: 'Rooms', head: ['Room', 'Area m²', 'Edge m', 'Windows m²'], rows: [...rooms.map((r) => [r.room || '?', f1(r.area), f1(r.perimeter), r.glass ? f1(r.glass) : '–']), ['In all', f1(total(rooms, 'area')), '', f1(total(rooms, 'glass'))]] },
        { title: 'Walls', head: ['Wall', 'mm', 'Length m', 'Net m²'], rows: w.map((r) => [r.name, String(Math.round(r.thickness * 1000)), f1(r.length), f1(r.net)]) },
        { title: 'Windows and doors', head: ['Kind', 'Size m', 'Number', 'Area m²'], rows: o.map((r) => [r.kind[0].toUpperCase() + r.kind.slice(1), `${f2(r.width)} × ${f2(r.height)}`, String(r.count), f1(r.area)]) },
        { title: 'Floors and roof', head: ['Part', 'Area m²'], rows: slabs.map((r) => [r.name, f1(r.area)]) },
        { title: 'Materials', head: ['Material', 'Volume m³', 'Tonnes'], rows: m.map((r) => [r.material[0].toUpperCase() + r.material.slice(1), f1(r.volume), f1(r.tonnes)]) },
    ];
    return { rooms, walls: w, openings: o, slabs, materials: m, tables };
}
