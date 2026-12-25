// Hills made in code, about [lon, lat]: a raster of heights with a sea in the west when
// asked for, and what lies on them.

export const MIDDLE = [8, 46.5];

export function hills({ side = 400, half = 0.1, sea = false, crs = 4326 } = {}) {
    const box = [MIDDLE[0] - half * 1.4, MIDDLE[1] - half, MIDDLE[0] + half * 1.4, MIDDLE[1] + half], values = new Float32Array(side * side);
    for (let j = 0; j < side; j++) {
        for (let i = 0; i < side; i++) {
            const x = i / side * 9, y = j / side * 9;
            let h = 420 + 260 * Math.sin(x * 1.3 + 0.6 * Math.sin(y)) * Math.cos(y * 1.1) + 90 * Math.sin(x * 3.1 + y * 2.3) + 35 * Math.sin(x * 7.7 - y * 5.1);
            if (sea) h -= 700 * Math.max(0, 1 - i / side * 2.2);
            values[j * side + i] = h;
        }
    }
    const r = bro.geo.raster({ width: side, height: side, bounds: box, crs: 4326, values });
    return crs === 4326 ? r : bro.geo.warp(r, { crs, width: side, height: side });
}

const layerOf = (kind, shapes) => {
    const all = shapes.map((s) => s.points), parts = [0], xy = [];
    for (const points of all) {
        for (const p of points) xy.push(p[0], p[1]);
        parts.push(xy.length / 2);
    }
    const l = bro.geo.fromArrays({ xy: Float64Array.from(xy), parts: Uint32Array.from(parts), kinds: new Uint8Array(all.length).fill(kind), features: Uint32Array.from({ length: all.length + 1 }, (_, i) => i), crs: 4326 });
    for (const k of Object.keys(shapes[0].tags || {})) l.setColumn(k, shapes.map((s) => (s.tags[k] === undefined ? null : s.tags[k])));
    return l;
};

/** Metres east and north of the middle, as a place. */
export const by = (e, n) => [MIDDLE[0] + e / (111195 * Math.cos(MIDDLE[1] * Math.PI / 180)), MIDDLE[1] + n / 111195];

const ring = (e, n, w, h) => [by(e - w, n - h), by(e + w, n - h), by(e + w, n + h), by(e - w, n + h)];
export const wood = () => layerOf(2, [{ points: ring(-900, 900, 700, 600) }, { points: ring(900, 1500, 500, 900) }]);
export const lake = () => layerOf(2, [{ points: ring(700, -200, 200, 130) }]);
export const road = () => layerOf(1, [{ points: Array.from({ length: 30 }, (_, i) => by(-3000 + i * 200, 80 * Math.sin(i / 3))) }]);
export const houses = () => layerOf(2, [
    ...Array.from({ length: 24 }, (_, i) => ({ points: ring(-240 + (i % 12) * 40, i < 12 ? 130 : 180, 6, 4.5), tags: { building: 'house', 'building:levels': 2, height: null, 'roof:shape': i % 3 ? 'gabled' : 'hipped' } })),
    { points: ring(0, 260, 30, 9), tags: { building: 'apartments', 'building:levels': 6, height: null, 'roof:shape': null } },
    { points: ring(120, 270, 6, 14), tags: { building: 'church', 'building:levels': null, height: 22, 'roof:shape': 'gabled' } },
]);
