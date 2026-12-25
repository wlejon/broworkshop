// sight.js: what is seen from where, reckoned as bro.geo.viewshed reckons it.

import { BEND } from './frame.js';

const EARTH = 6371008.8, RAD = Math.PI / 180;
const inOwn = (raster, place) => (raster.crs === 4326 ? place : bro.geo.transform(place, raster.crs, 4326));

/**
 * Whether one place sees another over the heights between them. `eye` and `target` are
 * metres above the ground there (1.7 and 0). Gives { seen, metres, short, blocked,
 * profile }: `short` is how much higher the target would have to be, 0 when it is seen;
 * `blocked` the place that hides it, { place, metres }; and `profile` for a drawing,
 * [metres along, height, height of the line of sight] at each step. The Earth's curve and
 * the bending of light are in it.
 */
export function sight(raster, from, to, { eye = 1.7, target = 0 } = {}) {
    const a = inOwn(raster, from), b = inOwn(raster, to), p = a && raster.pixel(a), q = b && raster.pixel(b);
    const on = (c) => c && c[0] >= 0 && c[1] >= 0 && c[0] <= raster.width && c[1] <= raster.height;
    if (!on(p) || !on(q)) throw new Error('one of the places is not on the raster of heights');
    const ground = raster.at(a), end = raster.at(b);
    if (ground === null) throw new Error('there is no height at the viewpoint');
    if (end === null) throw new Error('there is no height at the target');
    // Metres to a pixel at the eye's row, as viewshed takes them.
    const t = raster.transform, squeeze = raster.crs === 4326 ? RAD * EARTH : raster.crs === 3857 ? Math.cos(from[1] * RAD) : 1;
    const wide = Math.hypot(t[1], t[4]) * squeeze * (raster.crs === 4326 ? Math.cos(from[1] * RAD) : 1), tall = Math.hypot(t[2], t[5]) * squeeze;
    const dx = q[0] - p[0], dy = q[1] - p[1], steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    const top = ground + eye, whole = Math.hypot(dx * wide, dy * tall), profile = [[0, ground, top]];
    let most = -Infinity, at = null;
    for (let k = 1; k < steps; k++) {
        const f = k / steps, h = raster.at(raster.place(p[0] + dx * f, p[1] + dy * f)), d = whole * f;
        profile.push([d, h, NaN]);
        if (h === null) continue;
        const slope = (h - d * d * BEND - top) / d;
        if (slope > most) {
            most = slope;
            at = k;
        }
    }
    const goal = whole ? (end + target - whole * whole * BEND - top) / whole : 0, seen = !whole || goal >= most;
    profile.push([whole, end, end + target]);
    // The line as it lies over the sea, which it meets bent the other way.
    for (const row of profile) row[2] = top + goal * row[0] + BEND * row[0] * row[0];
    const spot = () => {
        const f = at / steps, r = raster.place(p[0] + dx * f, p[1] + dy * f);
        return { place: raster.crs === 4326 ? r : bro.geo.transform(r, 4326, raster.crs), metres: whole * f };
    };
    return { seen, metres: whole, short: seen ? 0 : (most - goal) * whole, blocked: seen ? null : spot(), profile };
}

/**
 * The ground that is seen from a place, as bro.geo.viewshed gives it: a raster of 1 and
 * 0, NaN beyond `reach`. Large rasters are taken as fine as `most` pixels across the
 * reach allow. `share` is how much of what is in reach is seen.
 */
export function seenFrom(heights, place, { eye = 1.7, target = 0, reach = 30000, most = 1400 } = {}) {
    const { raster } = heights, wide = 2 * reach / Math.cos(place[1] * RAD) * 1.01, fine = wide / most;
    const level = heights.levels[heights.level(Math.max(heights.step, fine))];
    const c = bro.geo.transform(place, 3857, 4326), own = raster.crs === 3857 ? [c[0] - wide / 2, c[1] - wide / 2, c[0] + wide / 2, c[1] + wide / 2] : boxAbout(raster, place, reach * 1.01);
    // Cut out along the raster's own pixels, so that its heights are not blurred.
    const t = level.transform, [x0, y0] = level.pixel([Math.max(own[0], level.bounds[0] + t[1] / 2), Math.min(own[3], level.bounds[3] + t[5] / 2)]) || [0, 0], w = Math.abs(t[1]), h = Math.abs(t[5]);
    const col = Math.max(0, Math.floor(x0)), row = Math.max(0, Math.floor(y0));
    const cols = Math.min(level.width - col, Math.ceil((own[2] - own[0]) / w) + 2), rows = Math.min(level.height - row, Math.ceil((own[3] - own[1]) / h) + 2);
    const [left, up] = level.place(col, row);
    const part = bro.geo.warp(level, { bounds: [left, up - rows * h, left + cols * w, up], width: cols, height: rows, resampling: 'nearest' });
    let shown;
    if (part.crs === 3857) {
        // Web Mercator's metres are longer than the ground's: the same grid in true ones.
        const s = Math.cos(place[1] * RAD), flat = bro.geo.raster({ width: cols, height: rows, bounds: part.bounds.map((v) => v * s), crs: 3857, values: part.band(0) });
        shown = bro.geo.raster({ like: part, values: bro.geo.viewshed(flat, c.map((v) => v * s), { eye, target, reach }).band(0) });
    } else shown = bro.geo.viewshed(part, inOwn(part, place), { eye, target, reach });
    let all = 0, yes = 0;
    for (const v of shown.band(0)) if (v === v) all++, yes += v;
    return { raster: shown, share: all ? yes / all : 0, eye, target, reach, place };
}

// A box in the raster's own system with all that is within reach.
function boxAbout(raster, [lon, lat], reach) {
    const up = reach / (EARTH * RAD), across = up / Math.cos(lat * RAD);
    if (raster.crs === 4326) return [lon - across, lat - up, lon + across, lat + up];
    const rim = Array.from({ length: 16 }, (_, k) => bro.geo.transform([lon + across * Math.cos(k * Math.PI / 8) * 1.02, lat + up * Math.sin(k * Math.PI / 8) * 1.02], raster.crs, 4326));
    return [Math.min(...rim.map((p) => p[0])), Math.min(...rim.map((p) => p[1])), Math.max(...rim.map((p) => p[0])), Math.max(...rim.map((p) => p[1]))];
}
