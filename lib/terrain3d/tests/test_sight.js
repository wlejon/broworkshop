// What needs no picture: lines of sight against bro.geo.viewshed and against the scene's own
// shape, the sun and the year, places and heights there and back, houses and flights.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { along, facing, Flight, Frame, Heights, lens, lightAt, localTime, looking, orbit, seenFrom, sight, sunAt, yearAt } from '/lib/terrain3d/index.js';
import { raise, shapeOf } from '/lib/terrain3d/buildings.js';
import { farmed, FIELD, HEDGED, parcel } from '/lib/terrain3d/fields.js';
import { by, hills, MIDDLE } from './hills.js';

for (const crs of [4326, 3857]) {
    test(`sight and viewshed agree, in ${crs}`, () => {
        const raster = hills({ crs }), heights = new Heights(raster), reach = 6000, found = seenFrom(heights, MIDDLE, { eye: 2, target: 1, reach });
        check(found.share > 0.05 && found.share < 0.95, `${found.share} is seen`);
        let same = 0, all = 0;
        for (let k = 0; k < 900; k++) {
            const to = bro.geo.destination(MIDDLE, k * 137.5, 150 + (reach - 400) * Math.sqrt(k / 900)), p = crs === 4326 ? to : bro.geo.transform(to, crs, 4326);
            const v = found.raster.at(p, 0, 'nearest');
            if (v === null || v !== v) continue;
            all++;
            if (sight(raster, MIDDLE, to, { eye: 2, target: 1 }).seen === v > 0.5) same++;
        }
        check(all > 800, `${all} places`);
        check(same / all > 0.95, `${same} of ${all} agree`);
    });
}

test('a straight line in the scene is a line of sight', () => {
    const raster = hills(), heights = new Heights(raster);
    for (const steep of [1, 3]) {
        const frame = new Frame(MIDDLE, steep), from = by(-1500, 600), at = (p, up) => frame.at(p, heights.at(p) + up);
        let same = 0, all = 0;
        for (let k = 0; k < 200; k++) {
            const to = bro.geo.destination(from, k * 137.5, 300 + 4500 * Math.sqrt(k / 200)), a = at(from, 2), b = at(to, 1);
            let seen = true;
            for (let i = 1; i < 300 && seen; i++) {
                const f = i / 300, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f;
                seen = y >= frame.y(heights.at(frame.place(x, z)), x, z);
            }
            all++;
            if (seen === sight(raster, from, to, { eye: 2, target: 1 }).seen) same++;
        }
        check(same / all > 0.94, `heights × ${steep}: ${same} of ${all}`);
    }
});

test('what hides a place', () => {
    // A wall 100 m high, 2 km to the east of level ground.
    const n = 200, values = new Float32Array(n * n), [w, s] = by(-1000, -2500), [e, t] = by(4000, 2500);
    for (let j = 0; j < n; j++) values[j * n + 120] = values[j * n + 121] = 100;
    const raster = bro.geo.raster({ width: n, height: n, bounds: [w, s, e, t], crs: 4326, values }), got = sight(raster, MIDDLE, by(3000, 0), { eye: 2 });
    check(!got.seen, 'hidden');
    near(got.blocked.metres, 2000, 40, 'where');
    near(got.metres, 3000, 5, 'how far');
    near(got.short, 98 * 3 / 2 + 2, 6, 'by how much');
    check(sight(raster, MIDDLE, by(3000, 0), { eye: 2, target: got.short + 0.5 }).seen, 'seen when it is as much higher');
    throws(() => sight(raster, MIDDLE, by(9000, 0)), /not on the raster/);
});

test('the sun', () => {
    const noon = sunAt(new Date('2026-06-21T12:02:00Z'), [0, 51.4769]);
    near(noon.altitude, 90 - 51.4769 + 23.44, 0.05, 'midsummer at Greenwich');
    near(noon.azimuth, 180, 0.6, 'to the south');
    near(sunAt(new Date('2026-12-21T11:58:00Z'), [0, 51.4769]).altitude, 90 - 51.4769 - 23.44 + 0.06, 0.07, 'midwinter');
    check(sunAt(new Date('2026-03-20T06:30:00Z'), [0, 0]).azimuth < 91.5, 'it rises in the east');
    const south = sunAt(localTime('2026-12-21', 12, 151), [151, -33.9]);
    check(south.azimuth < 12 || south.azimuth > 348, 'to the north in Sydney');
    near(Number(localTime('2026-06-21', 12, 15)), Date.parse('2026-06-21T11:00:00Z'), 1);
});

test('the light changes without a jump', () => {
    let last = null;
    for (let a = -60; a <= 90; a += 0.1) {
        const l = lightAt(a);
        check(Number.isFinite(l.ev) && l.power > 0, `at ${a}`);
        if (last && last.moon === l.moon) check(Math.abs(l.ev - last.ev) < 0.16, `the exposure at ${a}: ${last.ev}, ${l.ev}`);
        else if (last) check(Math.abs(l.ev - last.ev) < 1.2, `where the sun takes over: ${last.ev}, ${l.ev}`);
        last = l;
    }
    check(lightAt(50).ev > lightAt(0).ev && lightAt(0).ev > lightAt(-40).ev, 'darker at night');
});

test('fields', () => {
    const own = new Set();
    let hedges = 0;
    for (let i = 0; i < 4000; i++) {
        const x = i * 37.7 - 50000, z = i * 91.3 - 120000, [n, edge, key] = parcel(x, z, FIELD, 0);
        check(n >= 0 && n <= 1 && edge >= 0 && edge < FIELD && key >= 0 && key <= 1, `${[n, edge, key]}`);
        own.add(n);
        if (edge < 3 && key > HEDGED) hedges++;
        const f = farmed(x, z);
        check(f >= 0 && f <= 1, 'a share');
    }
    check(own.size > 1000, `${own.size} fields`);
    check(hedges > 40 && hedges < 600, `${hedges} of 4000 places by a hedge`);
    // Across a field its number stays until a border comes.
    let [was, edge] = parcel(0, 0, FIELD, 0), least = edge;
    for (let x = 0.5; x < 3000; x += 0.5) {
        const [n, e] = parcel(x, 0, FIELD, 0);
        if (n !== was) check(Math.min(e, edge) < 2, `another field ${Math.min(e, edge)} m from its border`);
        [was, edge] = [n, e];
        least = Math.min(least, e);
    }
    check(least < 1, 'borders');
});

test('the year', () => {
    const july = yearAt(Date.UTC(2026, 6, 15), 47), january = yearAt(Date.UTC(2026, 0, 20), 47), october = yearAt(Date.UTC(2026, 9, 25), 47), april = yearAt(Date.UTC(2026, 3, 28), 47);
    check(july.leaf === 1 && july.snow > 2500 && july.turn < 0.05, JSON.stringify(july));
    check(january.leaf < 0.05 && january.snow < 900, JSON.stringify(january));
    check(october.turn > 0.2 && april.fresh > 0.2, `${october.turn} ${april.fresh}`);
    check(yearAt(Date.UTC(2026, 0, 20), -40).leaf === 1, 'summer in the south');
    eq(yearAt(Date.UTC(2026, 0, 20), 2).leaf, 1, 'no winter near the equator');
});

test('places and heights, there and back', () => {
    const frame = new Frame(MIDDLE, 2), p = by(3000, -4000), [x, z] = frame.xz(p);
    near(x, 3000, 5);
    near(z, 4000, 5);
    const back = frame.place(x, z);
    near(back[0], p[0], 1e-9);
    near(back[1], p[1], 1e-9);
    near(frame.metres(x, frame.y(812, x, z), z), 812, 1e-6);
    const raster = hills({ sea: true }), heights = new Heights(raster);
    check(heights.sea && heights.low === 0, 'a sea');
    check(!new Heights(hills()).sea, 'and none');
    const [mx, my] = frame.toMerc(0, 0), n = 8, wide = 2000, grid = heights.grid([mx - wide, my - wide, mx + wide, my + wide], n);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) near(grid[j * (n + 1) + i], heights.at(frame.place((i / n * 2 - 1) * wide * frame.k, (j / n * 2 - 1) * wide * frame.k)), 25, `${i}, ${j}`);
});

test('houses', () => {
    const solid = { p: [], n: [], t: [], c: [], i: [], vertex(x, y, z, a, b, c, u, v, k) { this.p.push([x, y, z]); this.n.push([a, b, c]); return this.p.length - 1; } };
    // The library's own way of making faces, on a list that can be read.
    const made = [], out = Object.assign(solid, { face(corners, dir) { made.push({ corners, dir }); } });
    check(raise(out, [[[0, 0], [10, 0], [10, 8], [0, 8]]], { building: 'house', 'building:levels': 2, 'roof:shape': 'gabled' }, 0.5, () => 100), 'made');
    eq(made.length, 8, 'four walls, two slopes, two gables');
    const top = Math.max(...made.flatMap((f) => f.corners.map((c) => c[1])));
    check(top > 108 && top < 111, `${top - 100} m high`);
    for (const { corners, dir } of made.slice(0, 4)) {
        // Walls face away from the middle, whichever way the outline runs.
        const m = [(corners[0][0] + corners[1][0]) / 2 - 5, (corners[0][2] + corners[1][2]) / 2 - 4];
        check(m[0] * dir[0] + m[1] * dir[2] > 0, 'outwards');
    }
    eq(shapeOf({ building: 'apartments', height: '30 m' }, 500, 14, 0.5, true).high, 30);
    near(shapeOf({ building: 'yes', height: "33'" }, 1000, 20, 0.5, false).high, 33 * 0.3048, 1e-9);
    eq(shapeOf({ building: 'warehouse' }, 3000, 40, 0.1, true).roof, 'flat');
});

test('flights stay over the ground and end where they should', () => {
    const heights = new Heights(hills()), frame = new Frame(MIDDLE), land = { frame, heights, ground: (x, z) => frame.y(heights.ground(frame.place(x, z)), x, z) };
    for (const keys of [orbit(MIDDLE, { radius: 3000, over: 60 }), along([by(-4000, 0), by(0, 500), by(4000, -300)], { over: 120 }), [{ t: 0, at: by(-3000, 0), over: 5, heading: 90 }, { t: 9, at: by(3000, 0), over: 5, heading: 90 }]]) {
        const flight = new Flight(land, keys, { clear: 30 });
        for (let t = 0; t <= flight.seconds; t += 0.05) {
            const { position: [x, y, z], quaternion } = flight.pose(flight.start + t);
            check(y > land.ground(x, z) + 24, `${y - land.ground(x, z)} m over the ground at ${t}`);
            near(Math.hypot(...quaternion), 1, 1e-6);
        }
    }
    const f = new Flight(land, orbit(MIDDLE, { radius: 3000, over: 1500 })), a = f.pose(0).position, b = f.pose(f.seconds).position;
    near(Math.hypot(a[0] - b[0], a[2] - b[2]), 0, 1, 'once round');
    throws(() => new Flight(land, [{ t: 1, at: MIDDLE }, { t: 1, at: MIDDLE }]), /forward in time/);
});

test('what a camera sees', () => {
    const v = lens({ position: [0, 10, 0], quaternion: looking([0, 10, 0], [0, 10, -50]), fov: 60, aspect: 1.5 });
    near(v.ahead[2], -1, 1e-6);
    near(v.right[0], 1, 1e-6);
    check(v.sees([0, 10, -100], 1) && !v.sees([0, 10, 100], 1) && !v.sees([200, 10, -100], 5), 'before it');
    const [x, y, d] = v.shows([10, 20, -100], 900);
    check(x > 0 && y < 0, 'right and up');
    near(d, 100, 1e-6);
    const east = facing(90, 0);
    near(east[0], 1, 1e-9);
});

done('lib/terrain3d');
