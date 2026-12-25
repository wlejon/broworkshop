// lib/place/examples/town.js: a town that does not exist, made in code: a main road with a
// bypass, a hill whose upper houses are only reached by steps, a valley with a hollow, a park,
// an avenue, flats, a school and shops. Tests and make.js go by it.
//
//            West Street   Church Street   East Street   Hill Street
//    500          |              |              |             |= Hill Steps = Upper Row
//    250          +---------- North Street -----+------(hill)-+
//    125          +--- park path-+              |             |
//      0  --------+-------- Main Road ----------+-------------+-----------  metres north
//   -300          +---(hollow)-- South Street --+-------------+
//   -600  ------------------ Bypass ------------+-------------------------

const MIDDLE = [10, 50], DEGREE = 111195, ACROSS = DEGREE * Math.cos(MIDDLE[1] * Math.PI / 180);
/** Metres east and north of the middle, as a place. */
export const by = (e, n) => [MIDDLE[0] + e / ACROSS, MIDDLE[1] + n / DEGREE];

/** The ground's height in metres: down to the west and to a valley, a hill in the north-east and a hollow by South Street. */
export const heightAt = (e, n) => 100 + 0.015 * e + 0.01 * Math.abs(n + 250) + 25 * Math.exp(-((e - 500) ** 2 + (n - 350) ** 2) / 28800) - 3.5 * Math.exp(-((e + 330) ** 2 + (n + 330) ** 2) / 3200);

export function heights({ step = 10 } = {}) {
    const width = 1800 / step, height = 1400 / step, values = new Float32Array(width * height), [w, s] = by(-900, -700), [e, n] = by(900, 700);
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) values[j * width + i] = heightAt(-900 + (i + 0.5) * step, 700 - (j + 0.5) * step);
    return bro.geo.raster({ width, height, bounds: [w, s, e, n], crs: 4326, values });
}

/** A layer of shapes in metres: [{ kind (0 point, 1 line, 2 area), points, tags }]. */
export function layerOf(shapes) {
    const xy = [], parts = [0], keys = new Set(shapes.flatMap((s) => Object.keys(s.tags)));
    for (const { points } of shapes) {
        for (const [e, n] of points) xy.push(...by(e, n));
        parts.push(xy.length / 2);
    }
    const l = bro.geo.fromArrays({ xy: Float64Array.from(xy), parts: Uint32Array.from(parts), kinds: Uint8Array.from(shapes, (s) => s.kind), features: Uint32Array.from({ length: shapes.length + 1 }, (_, i) => i), crs: 4326 });
    for (const k of keys) l.setColumn(k, shapes.map((s) => (s.tags[k] === undefined ? null : s.tags[k])));
    return l;
}
export const block = (e, n, wide, tall) => [[e - wide / 2, n - tall / 2], [e + wide / 2, n - tall / 2], [e + wide / 2, n + tall / 2], [e - wide / 2, n + tall / 2]];

const quiet = { highway: 'residential', maxspeed: '30', sidewalk: 'both', surface: 'asphalt' };
const STREETS = [
    { points: [[-800, 0], [-500, 0], [-150, 0], [200, 0], [500, 0], [800, 0]], tags: { highway: 'primary', name: 'Main Road', maxspeed: '50', sidewalk: 'both', surface: 'asphalt', traffic: 14000 } },
    { points: [[-800, -600], [200, -600], [800, -600]], tags: { highway: 'trunk', name: 'Bypass', maxspeed: '80', sidewalk: 'no', surface: 'asphalt', traffic: 20000 } },
    { points: [[200, -600], [200, -300]], tags: { highway: 'tertiary', name: 'Station Road', maxspeed: '70', surface: 'asphalt' } },
    { points: [[-500, 250], [-150, 250], [200, 250], [500, 250]], tags: { ...quiet, name: 'North Street' } },
    { points: [[-500, -300], [-150, -300], [200, -300], [500, -300]], tags: { ...quiet, name: 'South Street' } },
    { points: [[-500, -300], [-500, 0], [-500, 125], [-500, 250], [-500, 500]], tags: { ...quiet, name: 'West Street' } },
    { points: [[-150, -300], [-150, 0]], tags: { ...quiet, name: 'Church Street', surface: 'sett' } },
    { points: [[-150, 0], [-150, 125], [-150, 250], [-150, 500]], tags: { ...quiet, name: 'Church Street' } },
    { points: [[200, -300], [200, 0], [200, 250], [200, 500]], tags: { ...quiet, name: 'East Street' } },
    { points: [[500, -300], [500, 0], [500, 250], [500, 500]], tags: { ...quiet, name: 'Hill Street' } },
    { points: [[500, 500], [650, 500]], tags: { highway: 'steps', name: 'Hill Steps', step_count: 60 } },
    { points: [[650, 500], [780, 500]], tags: { ...quiet, name: 'Upper Row' } },
    { points: [[-500, 125], [-150, 125]], tags: { highway: 'footway', surface: 'asphalt' } },
];
export const streets = () => layerOf(STREETS.map((s) => ({ kind: 1, ...s })));

// Where no house stands: the park, and around what is put there by hand.
const TAKEN = [[-420, 50, -200, 215], [-120, -52, -20, 0], [-245, -62, -185, 0], [285, 0, 375, 72], [-142, 18, -92, 78]];
export function buildings() {
    const out = [
        { kind: 2, points: block(-70, -35, 80, 14), tags: { building: 'apartments', 'building:levels': 8, height: 24, name: 'The Long House' } },
        { kind: 2, points: block(-215, -40, 34, 22), tags: { building: 'retail', height: 6, name: 'Market Hall' } },
        { kind: 2, points: block(330, 45, 66, 16), tags: { building: 'school', 'building:levels': 3, name: 'Hill School' } },
        { kind: 2, points: block(-118, 48, 12, 28), tags: { building: 'church', height: 40, name: 'Saint Anne\'s Church' } },
    ];
    const near = (e, n) => STREETS.some(({ points }) => points.some(([x1, y1], i) => {
        if (!i) return false;
        const [x0, y0] = points[i - 1], dx = Math.max(Math.min(x0, x1) - e, 0, e - Math.max(x0, x1)), dy = Math.max(Math.min(y0, y1) - n, 0, n - Math.max(y0, y1));
        return Math.hypot(dx, dy) < 12;
    }));
    for (const { points, tags } of STREETS) {
        if (!['residential', 'primary'].includes(tags.highway)) continue;
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1], [x1, y1] = points[i], long = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / long, dy = (y1 - y0) / long;
            for (let d = 15; d < long; d += 30) for (const side of [-14, 14]) {
                const e = x0 + dx * d - dy * side, n = y0 + dy * d + dx * side;
                if (near(e, n) || TAKEN.some(([a, b, c, f]) => e > a && e < c && n > b && n < f)) continue;
                out.push({ kind: 2, points: block(e, n, dx ? 10 : 8, dx ? 8 : 10), tags: { building: 'house', 'building:levels': 2 } });
            }
        }
    }
    return layerOf(out);
}

export function things() {
    const at = (e, n, tags) => ({ kind: 0, points: [[e, n]], tags });
    return layerOf([
        { kind: 2, points: block(-310, 135, 180, 130), tags: { leisure: 'park', name: 'Town Green' } },
        { kind: 2, points: block(-335, 170, 30, 24), tags: { natural: 'water', name: 'Duck Pond' } },
        at(-215, -40, { shop: 'supermarket', name: 'Market Hall' }), at(330, 45, { amenity: 'school', name: 'Hill School' }), at(232, -30, { amenity: 'doctors', name: 'Doctor Lind' }),
        at(770, -16, { amenity: 'pharmacy', name: 'East Pharmacy' }), at(-480, 20, { amenity: 'cafe', name: 'Corner Café' }), at(-240, 90, { leisure: 'playground', name: 'the playground' }),
        at(-506, -6, { highway: 'bus_stop', name: 'West End' }), at(-490, 0, { highway: 'crossing' }), at(-300, 128, { amenity: 'bench' }),
        // The avenue, on both sides of Church Street.
        ...Array.from({ length: 44 }, (_, i) => at(-150 + (i % 2 ? 5 : -5), 20 + Math.floor(i / 2) * 10, { natural: 'tree', height: 10, diameter_crown: 8 })),
    ]);
}

/** All of it, as `new Place()` takes it. */
export const town = () => ({ name: 'Middleham', zone: 'Europe/Berlin', source: 'A town made in code', streets: streets(), buildings: buildings(), things: things(), heights: heights() });
/** Three plots to build on: by the main road, on quiet ground, and in the hollow. */
export const plots = () => layerOf([[-640, 40, 60, 40, 'The road plot'], [-300, 320, 50, 50, 'The north plot'], [-333, -333, 30, 20, 'The low plot']].map(([e, n, w, h, name]) => ({ kind: 2, points: block(e, n, w, h), tags: { name } })));
