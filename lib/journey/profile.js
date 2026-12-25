// lib/journey/profile.js: the heights along a walk, and how long it takes over them,
// by Tobler's hiking function (1993): fastest a little downhill, slower either way.

import { crow, span } from './common.js';

const FLAT = Math.exp(-3.5 * 0.05);

/** Km/h on a slope (0.1 is 10 m up in 100), for one who does `flat` km/h on the level. */
export const walkingSpeed = (slope, flat = 5) => flat * Math.exp(-3.5 * Math.abs(slope + 0.05)) / FLAT;

/**
 * The heights along a way and the time it takes on foot.
 * @param {(Object|Array)} way - a GeoRoute, or [lon, lat] places
 * @param {GeoRaster} heights - in metres
 * @param {{ speed?: number, step?: number, least?: number }} [options] -
 *   `speed` on the level in km/h (5); `step` metres between samples, no finer than the
 *   raster (a pixel of it); `least` metres that heights must change by to count as a climb (5)
 * @returns {{ points: [{ metres, height, seconds, slope, at }], metres, climb, descent, lowest, highest,
 *   steepest, seconds, back, level, assumed }} `seconds` there, `back` the other way, `level` if it were flat
 */
export function walkProfile(way, heights, { speed = 5, step, least = 5 } = {}) {
    const xy = way.xy, places = xy ? Array.from({ length: xy.length / 2 }, (_, i) => [xy[i * 2], xy[i * 2 + 1]]) : way;
    if (places.length < 2) throw new RangeError('journey: a walk needs two places or more');
    const along = [0];
    for (let i = 1; i < places.length; i++) along.push(along[i - 1] + crow(places[i - 1], places[i]));
    const metres = along[along.length - 1], b = heights.bounds, wide = heights.crs === 4326 ? Math.cos((b[1] + b[3]) / 2 * Math.PI / 180) * 111195 : 1;
    const pixel = (b[2] - b[0]) / heights.width * wide, apart = Math.max(step || 0, pixel, 1), n = Math.max(1, Math.min(20000, Math.round(metres / apart)));

    const points = [];
    let known = 0;
    for (let k = 0, i = 1; k <= n; k++) {
        const d = metres * k / n;
        while (i < places.length - 1 && along[i] < d) i++;
        const t = along[i] > along[i - 1] ? (d - along[i - 1]) / (along[i] - along[i - 1]) : 0, p = places[i - 1], q = places[i];
        const at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], there = heights.crs === 4326 ? at : bro.geo.transform(at, heights.crs);
        const up = there ? heights.at(there) : null, height = typeof up === 'number' && Number.isFinite(up) ? up : NaN;
        if (height === height) known++;
        points.push({ metres: d, height, seconds: 0, slope: 0, at });
    }
    if (!known) throw new RangeError('journey: the heights do not reach this way');
    // Where none is known, a straight line from the last to the next.
    for (let i = 0, last = -1; i <= points.length; i++) {
        if (i < points.length && points[i].height !== points[i].height) continue;
        for (let k = last + 1; k < i; k++) {
            const a = last >= 0 ? points[last].height : points[i].height, z = i < points.length ? points[i].height : a;
            points[k].height = a + (z - a) * (k - last) / (i - last);
        }
        last = i;
    }

    let seconds = 0, back = 0, steepest = 0;
    for (let i = 1; i < points.length; i++) {
        const long = points[i].metres - points[i - 1].metres, slope = long > 0 ? (points[i].height - points[i - 1].height) / long : 0;
        // The way itself is longer than on the map.
        const ground = long * Math.hypot(1, slope);
        seconds += ground * 3.6 / walkingSpeed(slope, speed);
        back += ground * 3.6 / walkingSpeed(-slope, speed);
        points[i].slope = slope;
        points[i].seconds = seconds;
        if (Math.abs(slope) > Math.abs(steepest)) steepest = slope;
    }
    // Climbs are counted from turn to turn, without the ripples.
    let climb = 0, descent = 0, turn = points[0].height, far = turn, going = 0;
    for (const { height } of points) {
        if (going >= 0 && height > far || going <= 0 && height < far) {
            if (going || Math.abs(height - turn) >= least) {
                going = going || Math.sign(height - turn);
                far = height;
            }
        } else if (going && Math.abs(height - far) >= least) {
            if (going > 0) climb += far - turn;
            else descent += turn - far;
            turn = far;
            far = height;
            going = -going;
        }
    }
    if (going > 0) climb += far - turn;
    else if (going < 0) descent += turn - far;

    const all = points.map((p) => p.height), missing = points.length - known;
    const assumed = [`Times are by slope (Tobler), for ${speed} km/h on the level and without rests, which would take ${span(metres * 3.6 / speed)}.`, `Heights are read every ${Math.round(metres / n)} m from a raster of ${Math.round(pixel)} m pixels: what is steeper but shorter is not seen, and bridges and cuttings follow the ground.`, `Rises and falls under ${least} m are not counted as climbs.`];
    if (missing) assumed.push(`${Math.round(100 * missing / points.length) || 'Under 1'}% of the way has no heights; a straight line stands in.`);
    return { points, metres, climb, descent, lowest: Math.min(...all), highest: Math.max(...all), steepest, seconds, back, level: metres * 3.6 / speed, assumed };
}
