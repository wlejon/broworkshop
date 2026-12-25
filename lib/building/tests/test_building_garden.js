// The ground round a house: levels, what finds a place, growth and shade, beds, rain, words, sheets and meshes.
//
// Run: bash scripts/validate.sh --tests lib/building
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { askGarden, Building, checkGarden, countPlants, flowering, gardenSheet, gardenSolids, Grounds, layGarden, lightAt, plantSheet, rainGardenFor, sayGarden, shopping, sizeAt, TREES, windowShade } from '/lib/building/index.js';
import { bungalow, cabin } from '/lib/building/examples/houses.js';
import { areaOf, centroidOf, dist, inside, offRing } from '/lib/building/plane.js';

const says = (b, s) => { const r = sayGarden(b, s); check(r, `not about the garden: ${s}`); return r; };
/** The first corner of a mesh that is no number. */
const bad = ({ mesh }) => [...mesh.positions, ...mesh.normals].findIndex((v) => !Number.isFinite(v));

test('a terrace lies against the house on the side that was said, as large as was said', () => {
    const b = bungalow(), g = new Grounds(b), t = g.terrace({ area: 20, side: 'south' });
    near(areaOf(t.ring), 20, 0.3); check(Math.min(...t.ring.map((p) => offRing(p, g.houses[0]))) < 0.02, 'at the wall'); check(!inside(centroidOf(t.ring), g.houses[0]), 'outside');
    check(g.towards('south')[0] * t.front[0] + g.towards('south')[1] * t.front[1] > 0.9, `it looks ${t.front}`); eq(g.clash(t.id), '');
});
test('the land falls, and is level where it has to be', () => {
    const g = new Grounds(bungalow()); g.slope(0.05, 'garden'); const [a, , c] = g.plot; check(g.heightAt(a) < g.heightAt(c) - 0.5, `${g.heightAt(a)} and ${g.heightAt(c)}`);
    near(g.heightAt(centroidOf(g.houses[0])), -0.15, 1e-6); const t = g.terrace({ area: 16 }); near(g.heightAt(centroidOf(t.ring)), t.level - 0.1, 1e-6); const { cut, fill } = g.earth; check(cut > 1 && fill > 1, `${cut} cut, ${fill} put`);
    g.slope(0); near(g.natural(a), -0.15, 1e-9);
});
test('a path goes round the house and through a hedge', () => {
    const g = new Grounds(bungalow()); g.hedge({ side: 'street' }); eq(g.runs(g.of('hedge')[0]).length, 1);
    const p = g.path(); eq(g.runs(g.of('hedge')[0]).length, 2); check(offRing(p.line[p.line.length - 1], g.plot) < 0.02, 'it ends at the street');
    const q = g.path({ from: 'front door', to: 'garden' });
    for (let i = 1; i < q.line.length; i++) for (let k = 0; k <= 20; k++) { const at = q.line[i - 1].map((v, j) => v + (q.line[i][j] - v) * k / 20); check(!inside(at, g.houses[0]), `through the house at ${at}`); }
});
test('trees grow, stand where they have room, and take the sun as they grow', () => {
    const { apple, birch } = TREES; eq(sizeAt(apple, 1), apple.sizes[0]); eq(sizeAt(apple, 20), apple.sizes[2]); check(sizeAt(birch, 10)[0] > birch.sizes[1][0] && sizeAt(birch, 10)[0] < birch.sizes[2][0], 'between');
    const g = new Grounds(bungalow()), t = g.tree({ plant: 'apple' }); check(offRing(t.at, g.houses[0]) >= 3.2, 'clear of the house'); eq(checkGarden(g).filter((f) => f.rule === 'garden tree'), []);
    // One right before the garden door, to the sun.
    const door = g.doors.find((d) => d.glass && g.towards('south')[1] * d.out[1] > 0.5); g.tree({ plant: 'pine', at: door.face.map((v, i) => v + door.out[i] * 5) });
    const of = (year) => windowShade(g, { year, month: 4 }).find((w) => w.id === door.id), [young, old] = [of(1), of(20)]; check(young.clear > 3 && old.left < young.left - 0.5, JSON.stringify([young, old])); eq(old.by, 'the pine');
});
test('a bed has plants for its light, counted, in flower over the year', () => {
    const g = new Grounds(bungalow()); g.terrace({}); const t = g.bed({ along: 'terrace', area: 8 }); check(t.plants.length >= 4, t.plants.join()); eq(checkGarden(g).filter((f) => f.rule === 'garden light'), []);
    const spots = g.spots(t); check(spots.every((s) => inside(s.at, t.ring)), 'all within it'); const n = countPlants(g); eq([...n.values()].reduce((a, b) => a + b, 0), spots.length); check(flowering(g).bare.length <= 4, JSON.stringify(flowering(g).bare));
    t.plants = t.plants.concat(lightAt(g, t.ring).light === 'sun' ? 'foxglove' : 'sage'); check(checkGarden(g).some((f) => f.rule === 'garden light'), 'a plant in the wrong light is found');
});
test('a rain garden is as large as the roof and the soil want', () => {
    const loam = rainGardenFor(100), sand = rainGardenFor(100, { soil: 'sand' }), clay = rainGardenFor(100, { soil: 'clay' }); check(sand.area < loam.area && loam.area < clay.area && loam.area > 8 && loam.area < 25, JSON.stringify([sand, loam, clay])); check(clay.hours > 48, 'clay is slow');
    const g = new Grounds(cabin()), t = g.rainGarden(); check(areaOf(t.ring) >= rainGardenFor(g.roof).area - 0.2, 'large enough'); check(t.ring.every((p) => offRing(p, g.houses[0]) >= 3), 'off the house');
});
test('sentences put, change and take away; what is not known is refused', () => {
    const b = bungalow();
    says(b, 'a terrace of 20 m2 to the south, a hedge along the street'); const g = () => Grounds.of(b); eq(g().things.map((t) => t.kind), ['terrace', 'hedge']); eq(g().of('hedge')[0].side, g().data.street);
    says(b, 'an apple tree and a bed along the terrace with lavender'); check(g().of('bed')[0].plants.includes('lavender'), 'lavender'); eq(g().of('tree')[0].plant, 'apple');
    const was = areaOf(g().of('terrace')[0].ring); says(b, 'make the terrace smaller'); check(areaOf(g().of('terrace')[0].ring) < was - 1, 'smaller');
    says(b, 'a path from the front door to the street'); says(b, 'a wire fence 1.2 m high along the garden'); eq([g().of('fence')[0].make, g().of('fence')[0].height], ['wire', 1.2]); says(b, 'the hedge higher'); check(g().of('hedge')[0].height > 1.2, 'higher');
    says(b, 'the ground falls 3 % to the south'); near(g().data.fall.by, 0.03, 1e-9); says(b, 'clay soil'); eq(g().data.soil, 'clay'); says(b, 'the plot is 22 by 34 m'); near(areaOf(g().plot), 748, 0.5); says(b, 'take out the hedge'); eq(g().of('hedge').length, 0);
    for (const s of ['make the kitchen bigger', 'garden to the west', 'a wider window in the kitchen', 'hip roof', 'the bedroom 14 m2', 'open the kitchen to the living room']) eq(sayGarden(b, s), null, s);
    throws(() => sayGarden(b, 'a hedge along the moon'), /moon/); throws(() => sayGarden(b, 'move the fountain tree'), /tree|fountain|Say where/);
    check(/apple/i.test(askGarden(b, 'what is there to buy for the garden?')), 'to buy'); check(askGarden(b, 'how big is the kitchen?') === null, 'not of the garden');
});
test('a whole garden, kept with the house, on its sheets and in space at every season', () => {
    const b = bungalow(), { lost } = layGarden(b), g = Grounds.of(b); check(g.things.length >= 7, `${g.describe()} ${lost}`); eq(checkGarden(g).filter((f) => f.rule === 'garden place').map((f) => f.says), []);
    eq(Building.from(b.toJSON()).grounds, b.grounds); const { rows, total } = shopping(g); check(rows.length > 8 && total > 1000, String(total));
    check(gardenSheet(b).shapes.length > 60 && plantSheet(b).shapes.length > 60, 'sheets');
    for (const month of [1, 5, 10]) { const list = gardenSolids(g, { year: 20, month }), size = list.reduce((n, m) => n + m.mesh.indices.length / 3, 0); for (const m of list) { eq(bad(m), -1, m.name); check(m.mesh.indices.every((i) => i < m.mesh.positions.length / 3), m.name); } check(size > 5000 && size < 900000, `${size} triangles`); }
    check(dist(g.plot[0], g.plot[1]) > 10, 'a plot');
});
done('garden');
