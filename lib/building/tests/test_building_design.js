// From a sentence to plans, and whether a house is one to live in.
//
// Run: bash scripts/validate.sh --tests lib/building
import { check, done, eq, near, test, throws, tier, waitFor } from '/lib/kit/test.js';
import { bungalow, cabin } from '/lib/building/examples/houses.js';
import { briefOf, Building, check as checkBuilding, CLIMATES, costOf, design, designAsync, escapeLengths, extend, furnish, heatDemand, quantities, readBrief, sunHours, WALLS } from '/lib/building/index.js';
import { placeOf } from '/lib/building/furnish.js';
import { areaOf, offsetRing, overlap } from '/lib/building/plane.js';
import { sunOn } from '/lib/building/heat.js';

const SENTENCE = 'a house for four on two floors, 120 m2, kitchen to the garden, a study';

test('what a sentence says', () => {
    const s = readBrief(SENTENCE);
    eq([s.people, s.floors, s.area, s.to.kitchen, s.rooms], [4, 2, 120, 'garden', [{ use: 'study' }]]);
    const t = readBrief('A bungalow for a couple with 2 bedrooms, garden to the west, wheelchair accessible, flat roof, kitchen next to the dining room');
    eq([t.people, t.floors, t.bedrooms, t.garden, t.wheelchair, t.roof.kind], [2, 1, 2, 'west', true, 'flat']);
    eq(t.touch, [['kitchen', 'dining']]);
    const b = briefOf('a house');
    check(b.assumed.length >= 3, 'what was not said is assumed, and told');
    throws(() => briefOf({ area: 10 }), /from 25 m2 up/);
});

const found = design(SENTENCE, { seed: 1, effort: tier(0.3, 1) });

test('three plans, each with its reasons', () => {
    eq(found.options.length, 3);
    for (const { building: b, reasons } of found.options) {
        eq(b.storeys.length, 2);
        near(b.storeys.reduce((n, _, i) => n + areaOf(offsetRing(b.plan(i).outline, -0.37)), 0), 120, 2.4, 'as large within its outer walls as asked, but for a wall that was moved to mend a room');
        check(reasons.length > 0, 'it says why');
        const names = b.rooms.map((r) => r.name);
        for (const n of ['Living room', 'Kitchen', 'Study', 'Main bedroom']) check(names.some((m) => m.startsWith(n)), `${n} in ${names}`);
        check(b.rooms.every((r) => r.name), 'every room has a name');
    }
    check(found.options[0].points <= found.options[2].points, 'the best first');
});

test('every room is reached, and has the light it needs', () => {
    for (const { building: b } of found.options) {
        for (const r of b.rooms) check(r.openings.some((o) => o.way) || b.plan(r.storey).stairs.length || b.plan(r.storey).voids.length, `${r.name} has a door`);
        for (const [r, far] of escapeLengths(b, { furniture: false })) check(far < 40, `${r.name}: ${far} m to a way out`);
        for (const r of b.rooms) if (['living', 'bedroom', 'main bedroom', 'study'].includes(r.use)) check(r.openings.some((o) => o.glass), `${r.name} has a window`);
    }
});

test('furniture stands in its room and not in other pieces', () => {
    for (const { building: b } of found.options) b.storeys.forEach((s) => s.furniture.forEach((f, i) => s.furniture.slice(0, i).forEach((g) => check(!overlap(placeOf(f), placeOf(g), 1e-3), `${f.kind} and ${g.kind}`))));
});

test('what is offered is sound: one passes the coats in the hall, and small houses keep their heat', () => {
    for (const { building: b } of found.options) eq(checkBuilding(b, { people: 4 }).faults.map((f) => f.says), []);
    const small = design('a house for 2 people on one floor, garden to the south', { count: 1 }).options[0].building, again = Building.from(JSON.parse(JSON.stringify(small.toJSON())));
    eq(checkBuilding(small, { people: 2 }).faults.filter((f) => ['heat', 'corridor'].includes(f.rule)).map((f) => f.says), []); eq(again.recovery, small.recovery, 'kept in its file');
    small.recovery = 0; const without = costOf(small).total; small.recovery = 0.8; check(costOf(small).total > without + 4000, 'a unit has its price');
});

test('no door hits another, nor what stands there', () => {
    for (const { building: b } of found.options) eq(checkBuilding(b).faults.filter((f) => f.rule === 'swing').map((f) => f.says), []);
    const b = new Building(), n = b.addStorey(), [s] = b.box(n, [0, 0], [4, 4]), w = b.wall(n, [2, 0], [2, 4]);
    b.open(s, { kind: 'front door', at: 1.2, hinge: 'b' });
    b.open(w, { kind: 'door', at: 0.8, side: 'left' });
    check(checkBuilding(b).faults.some((f) => f.rule === 'swing' && /hit each other/.test(f.says) && /hinge/.test(f.remedy)), 'two that do are named');
});

test('the hall takes no more than it must', () => {
    const hall = Math.min(...found.options.map(({ building: b }) => b.plan(0).rooms.filter((r) => r.use === 'hall').reduce((n, r) => n + r.area, 0) / 60));
    check(hall < 0.2, `${(hall * 100).toFixed(0)}% of the ground floor`);
});

test('the same seed, the same plan', () => {
    const again = () => design('a flat for two, 60 m2', { seed: 5, effort: 0.1, count: 1, furnished: false }).options[0].building.toJSON();
    eq(again(), again());
});

test('a house from its file is the same house: what is set in it anew has ids of its own', () => {
    const b = Building.from(found.options[0].building.toJSON()), pieces = () => b.storeys.flatMap((s) => s.furniture), had = pieces().filter((f) => f.kind !== 'coats').length;
    furnish(b, { people: 4, rooms: b.rooms.filter((r) => r.use === 'hall').map((r) => r.id) });
    eq(pieces().filter((f) => f.kind !== 'coats').length, had, 'only the halls were furnished');
    eq(new Set(pieces().map((f) => f.id)).size, pieces().length, 'no two pieces with one id');
});

let shared = null;
designAsync(SENTENCE, { seed: 1, effort: tier(0.3, 1) }).then((r) => { shared = r; }, (e) => { shared = { error: e.message }; });
test('shared out over Workers it finds the same plans', () => {
    waitFor(() => shared, 'the plans', 90000);
    eq(shared.error, undefined);
    eq([shared.looked, shared.text], [found.looked, found.text]);
    eq(shared.options.map((o) => o.building.toJSON()), found.options.map((o) => o.building.toJSON()));
});

test('checks say what is wrong and what mends it', () => {
    const b = new Building({ name: 'Box' });
    b.addStorey({ height: 2.5 });
    const [s] = b.box(0, [0, 0], [4, 3]);
    b.room(0, [2, 1], { name: 'Bedroom', use: 'bedroom' });
    let c = checkBuilding(b);
    const fault = (rule) => c.faults.find((f) => f.rule === rule);
    check(!c.ok && /no window/.test(fault('daylight').says), 'dark');
    check(/no way out/.test(fault('escape').says), 'shut');
    check(/2\.2\d m high/.test(fault('height').says), fault('height').says);
    check(c.faults.every((f) => f.says && f.remedy), 'each has a remedy');
    b.open(s, { kind: 'french', at: 2 });
    b.storey(0).height = 2.8;
    b.touch();
    c = checkBuilding(b);
    eq(['daylight', 'escape', 'height'].map((r) => !!fault(r)), [false, false, false]);
    const thin = new Building({ walls: { exterior: { name: 'Thin wall', layers: WALLS.exterior.layers.map((l) => (l.material === 'insulation' ? { ...l, thickness: 0.04 } : l)) } } });
    thin.addStorey();
    thin.box(0, [0, 0], [5, 5]);
    c = checkBuilding(thin);
    const more = Number(/Add (\d+) cm/.exec(c.faults.find((f) => /Thin wall/.test(f.says)).remedy)[1]);
    check(more >= 8 && more <= 10, `${more} cm more`);
});

test('the examples pass where they should', () => {
    for (const b of [cabin(), bungalow()]) {
        const c = checkBuilding(b), hard = c.faults.filter((f) => ['rooms', 'opening', 'door', 'escape', 'daylight', 'insulation', 'swing'].includes(f.rule));
        eq(hard.map((f) => f.says), []);
    }
});

test('a doorway too narrow for a wheelchair is found', () => {
    const b = bungalow(), c = checkBuilding(b, { wheelchair: true }), reach = (r, name) => r.all.find((f) => f.rule === 'wheelchair' && f.room === name);
    check(reach(c, 'Living room').ok, 'the living room is reached');
    const door = b.plan(0).openings.find((o) => o.left?.name === 'Main bedroom' || o.right?.name === 'Main bedroom' ? o.way : false);
    b.set(door.id, { width: 0.6 });
    check(!reach(checkBuilding(b, { wheelchair: true }), 'Main bedroom').ok, 'not through 0.6 m');
});

test('heat', () => {
    const m = CLIMATES['central europe'].months[0];
    eq([sunOn(m, 180), sunOn(m, 0), sunOn(m, 90)].map((v) => Math.round(v)), [m.south, m.north, m.side]);
    const b = bungalow(), h = heatDemand(b), north = heatDemand(b, { climate: 'northern europe' }), kept = heatDemand(b, { recovery: 0.8 });
    check(h.demand > 2000 && h.demand < 20000, h.demand);
    check(north.demand > h.demand && kept.demand < h.demand, 'colder needs more, kept air less');
    near(h.demand, h.transmission + h.ventilation - h.sun - h.people, h.demand * 0.02, 'what goes out has come in');
    eq(h.months[6].need < 5, true, 'none in July');
    throws(() => heatDemand(b, { climate: 'the moon' }), /twelve months/);
});

test('counted', () => {
    const b = cabin(), q = quantities(b);
    near(q.rooms.reduce((n, r) => n + r.area, 0), b.area, 1e-9);
    eq(q.openings.reduce((n, o) => n + o.count, 0), 6);
    check(q.tables.every((t) => t.rows.every((r) => r.length === t.head.length)), 'tables are square');
    check(q.materials.find((m) => m.material === 'concrete').tonnes > 5, 'a slab weighs');
});

test('the sun in the rooms', () => {
    const b = bungalow(), june = sunHours(b, '2026-06-21'), of = (l, name) => l.find((r) => r.room === name).hours;
    check(of(june, 'Living room') > 4, of(june, 'Living room'));
    check(of(june, 'Hall') === 0, 'a hall without windows has none');
    check(of(sunHours(b, '2026-12-21'), 'Kitchen') < of(june, 'Kitchen'), 'less in winter');
});

test('a room is built onto a house of one storey, and shuts no door and no room up', () => {
    const b = bungalow(), rooms = b.rooms.length, ways = b.rooms.flatMap((r) => r.openings.filter((o) => o.way && o.exterior)).length;
    const { room } = extend(b, { use: 'garage' }), garage = b.rooms.find((r) => r.id === room);
    eq(b.rooms.length, rooms + 1); check(garage.area > 17 && garage.openings.some((o) => o.kind === 'garage door' && o.exterior), `${garage.area} m2, with its door`);
    check(b.rooms.flatMap((r) => r.openings.filter((o) => o.way && o.exterior)).length === ways + 1 && b.cover.area > garage.area, 'all other ways out are still ways out, and a roof lies over it');
    const study = extend(b, { use: 'study', area: 10 }), r = b.rooms.find((k) => k.id === study.room); near(r.area, 10, 0.6); check(r.openings.some((o) => o.glass) && study.beside, 'it has a window, and a room it is reached from');
    throws(() => extend(found.options[0].building.clone(), { use: 'study' }), /one storey/);
});

done('lib/building design');
