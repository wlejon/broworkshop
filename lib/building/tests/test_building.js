// The model: walls that join, the rooms between them, stairs, roofs, and what follows when a wall moves.
//
// Run: bash scripts/validate.sh --tests lib/building
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { bungalow, cabin } from '/lib/building/examples/houses.js';
import { Building, layStair, roofOver, stepsFor, uValue, WALLS } from '/lib/building/index.js';
import { areaOf, minus, triangulate } from '/lib/building/plane.js';
import { footprint } from '/lib/building/walls.js';

const HALF = 0.185, INNER = 0.06;
function hut() {
    const b = new Building({ name: 'Hut' });
    b.addStorey({ height: 2.8 });
    const [s, e, n, w] = b.box(0, [0, 0], [6, 4]), p = b.wall(0, [4, 0], [4, 4]);
    b.room(0, [2, 2], { name: 'Large', use: 'living' });
    b.room(0, [5, 2], { name: 'Small', use: 'study' });
    return { b, s, e, n, w, p };
}
const named = (b, name) => b.rooms.find((r) => r.name === name);
// Every wall's ground and every room's, against the outline.
function filled(b, n = 0) {
    const plan = b.plan(n), walls = plan.net.edges.reduce((s, e) => s + areaOf(footprint(e)), 0), rooms = plan.rooms.reduce((s, r) => s + r.area, 0);
    near(walls + rooms, plan.outlines.reduce((s, r) => s + areaOf(r), 0), 1e-6, 'walls and rooms fill the outline');
}

test('rooms between walls, by their faces', () => {
    const { b } = hut(), large = named(b, 'Large'), small = named(b, 'Small');
    near(large.area, (4 - HALF - INNER) * (4 - 2 * HALF), 1e-9);
    near(small.area, (2 - HALF - INNER) * (4 - 2 * HALF), 1e-9);
    near(large.perimeter, 2 * (4 - HALF - INNER + 4 - 2 * HALF), 1e-9);
    near(b.gross, (6 + 2 * HALF) * (4 + 2 * HALF), 1e-9);
    near(small.width, 2 - HALF - INNER, 1e-9);
});

test('joints are filled once: corners, T, crossing, askew', () => {
    filled(hut().b);
    filled(bungalow());
    filled(cabin());
    const x = new Building();
    x.addStorey();
    x.box(0, [0, 0], [8, 6]);
    x.wall(0, [0, 3], [8, 3]);
    x.wall(0, [4, 0], [4, 6], { type: 'bearing' });
    eq(x.rooms.length, 4);
    filled(x);
    const y = new Building();
    y.addStorey();
    y.ring(0, [[0, 0], [9, 0], [7, 5], [1, 6]]);
    y.wall(0, [4, 0], [5, 5.3333]);
    eq(y.rooms.length, 2);
    filled(y);
});

test('a wall moves and the rooms follow', () => {
    const { b, p } = hut();
    b.open(p, { kind: 'door', at: 1 });
    b.moveWall(p, 0.5);
    near(named(b, 'Large').area, (3.5 - HALF - INNER) * (4 - 2 * HALF), 1e-9);
    near(named(b, 'Small').area, (2.5 - HALF - INNER) * (4 - 2 * HALF), 1e-9);
    b.moveWall(p, [-2.4, 0]);
    eq(b.rooms.map((r) => r.name).sort(), ['Large', 'Small'], 'names stay where the walls are');
    near(named(b, 'Small').width, 4 - 2 * HALF, 1e-9);
    const { b: c, n } = hut();
    c.moveWall(n, -1);
    near(c.plan(0).outline.reduce((m, q) => Math.max(m, q[1]), 0), 5 + HALF, 1e-9, 'an outer wall takes the others along');
    filled(c);
});

test('two rooms become one, and one two', () => {
    const { b, p } = hut();
    b.remove(p);
    eq(b.rooms.length, 1);
    eq(b.plan(0).unnamed.length, 0, 'one name is left');
    b.wall(0, [0, 2], [6, 2]);
    eq(b.rooms.length, 2);
    eq(b.rooms.filter((r) => r.name).length, 1);
});

test('openings go where there is wall for them', () => {
    const { b, s } = hut(), f = b.open(s, { at: 2 });
    eq(b.plan(0).openings[0].exterior, true);
    eq(named(b, 'Large').openings.map((o) => o.id), [f]);
    throws(() => b.open(s, { at: 2.5 }), /lies over/);
    throws(() => b.open(s, { at: 5.8 }), /does not fit/);
    throws(() => b.open(s, { kind: 'hatch' }), /not an opening/);
    throws(() => b.wall(0, [0, 0], [1, 1], { type: 'straw' }), /there is no wall/);
});

test('it is JSON, there and back', () => {
    for (const b of [hut().b, bungalow(), cabin()]) {
        const c = Building.from(JSON.stringify(b));
        eq(c.toJSON(), b.toJSON());
        near(c.area, b.area, 1e-9);
        const before = new Set(b.storeys.flatMap((s) => s.walls.map((w) => w.id)));
        check(!before.has(c.wall(0, [1, 1], [2, 1])), 'a new wall has a new id');
    }
    check(/Hut: one storey/.test(hut().b.describe()), hut().b.describe());
});

test('a stair from the height it climbs', () => {
    const s = stepsFor(2.8);
    eq(s.risers, 15);
    near(s.rise * 15, 2.8, 1e-12);
    near(s.going, 0.26, 1e-9);
    check(s.pace > 0.59 && s.pace < 0.65, s.pace);
    for (const kind of ['straight', 'l', 'u']) for (const turn of ['left', 'right']) {
        const l = layStair({ at: [1, 1], angle: 90, kind, turn }, 2.8);
        eq(l.treads.length, 14, `${kind}: a tread less than risers`);
        near(l.line[l.line.length - 1][2], 2.8, 1e-9);
        check(l.treads.every((t) => areaOf(t.ring) > 0), 'its steps run counter-clockwise');
        const steps = l.treads.reduce((n, t) => n + areaOf(t.ring), 0), ground = l.rings.reduce((n, r) => n + areaOf(r), 0);
        check(steps <= ground + 1e-9, `${kind}: its steps lie on its ground`);
    }
});

test('roofs over a rectangle', () => {
    const ring = [[0, 0], [8, 0], [8, 6], [0, 6]], gable = roofOver({ kind: 'gable', pitch: 45, overhang: 0.5 }, ring), hip = roofOver({ kind: 'hip', pitch: 45, overhang: 0.5 }, ring);
    near(gable.top, 3, 1e-9);
    near(gable.low, -0.5, 1e-9);
    near(gable.area, 63 * Math.SQRT2, 1e-6);
    near(hip.area, 63 * Math.SQRT2, 1e-6, 'one pitch, one area');
    eq([gable.facets.length, hip.facets.length], [2, 4]);
    near(gable.heightAt([4, 0]), 0, 1e-9, 'it comes down on the wall');
    near(gable.along([0, 0], [0, 6]).reduce((n, [, z]) => Math.max(n, z), 0), 3, 1e-9, 'the gable wall goes up to the ridge');
    const shed = roofOver({ kind: 'shed', pitch: 45, overhang: 0.5 }, ring);
    near(shed.top, 6.5, 1e-9);
    eq(roofOver({ kind: 'flat' }, ring).facets.length, 1);
    throws(() => roofOver({ kind: 'dome' }, ring), /is not a roof/);
});

test('roofs over an L lie on all of it, once', () => {
    const l = [[0, 0], [10, 0], [10, 6], [5, 6], [5, 11], [0, 11]];
    for (const kind of ['gable', 'hip']) {
        const r = roofOver({ kind, pitch: 30, overhang: 0.4 }, l);
        near(r.facets.reduce((n, f) => n + areaOf(f.ring), 0), r.covers, 1e-3, kind);
        check(r.lines.some((q) => q.kind === 'ridge'), 'it has a ridge');
    }
});

test('triangles, and what is left of a ring', () => {
    const ring = [[0, 0], [6, 0], [6, 5], [0, 5]], holes = [[[1, 1], [2, 1], [2, 2], [1, 2]], [[3, 2], [5, 2], [5, 4], [3, 4]]], { points, triangles } = triangulate(ring, holes);
    near(triangles.reduce((n, t) => n + areaOf(t.map((i) => points[i])), 0), 30 - 1 - 4, 1e-9);
    near(minus(ring, holes[1]).reduce((n, r) => n + areaOf(r), 0), 26, 1e-9);
});

test('what a wall lets through', () => {
    near(uValue(WALLS.exterior), 1 / (0.17 + 0.02 / 0.87 + 0.16 / 0.035 + 0.175 / 0.39 + 0.015 / 0.51), 1e-9);
});

done('lib/building');
