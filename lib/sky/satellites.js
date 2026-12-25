// lib/sky/satellites.js: satellites of the Earth, their orbits slowly turned by its bulge, and when they pass over a place.
//
// An orbit's node, periapsis and place along it drift evenly by J2, the bulge's largest part. The small swings within a round
// (some 10 km), the air's drag beyond what an element set gives, the Moon and the sun are left out: for a day or two after the
// elements a pass of a low satellite is right to about ten seconds, after a week to minutes. This is not SGP4.

import { DAY, DEG, J2000, instant, wrap } from './time.js';
import { AU, EARTH_RADIUS, dot, geodetic, horizontal, mul, norm, observer, placeOf, rotZ, sidereal, sub, toAngles, unit } from './coords.js';
import { MU, statesOf } from './orbits.js';
import { apparent, observe } from './bodies.js';
import { root, turns } from './events.js';

const { sqrt, cos, sin, acos, abs } = Math, MU_E = MU.earth, J2 = 1.08262668e-3, YEAR_TURN = 360 / 365.2422;
export { J2 };

/** How an orbit drifts, in degrees a day: { node, peri, M }. */
function drifts({ a, e, i }) {
    const n = sqrt(MU_E / a ** 3) / DEG * 86400, k = 1.5 * J2 * (EARTH_RADIUS / (a * (1 - e * e))) ** 2 * n, c = cos(i * DEG), s2 = 1 - c * c;
    return { node: -k * c, peri: k * (2 - 2.5 * s2), M: n + k * sqrt(1 - e * e) * (1 - 1.5 * s2) };
}

/**
 * A satellite from its orbit at `epoch`: `altitude` (km, of a round orbit) or `a`, or `perigee` and `apogee` (heights); `e`, `i`, `node`, `peri`, `M` in degrees; `size` its magnitude at 1000 km,
 * half lit. `over: { lat, lon }` in place of `node` and `M` starts a round orbit above that place, going north, or south with `down`.
 */
export function satellite({ name = 'satellite', altitude, a, perigee, apogee, e = 0, i = 0, node = 0, peri = 0, M = 0, epoch = J2000, over, down = false, size = null, decay = 0 }) {
    if (perigee !== undefined) { a = EARTH_RADIUS + (perigee + (apogee ?? perigee)) / 2; e = ((apogee ?? perigee) - perigee) / (2 * a); } else if (altitude !== undefined) a = EARTH_RADIUS + altitude;
    if (!(a * (1 - e) > EARTH_RADIUS)) throw new RangeError(`sky: '${name}' would run into the Earth: its lowest point is ${Math.round(a * (1 - e) - EARTH_RADIUS)} km up`);
    const start = epoch === J2000 ? Date.UTC(2000, 0, 1, 12) : instant(epoch).ms;
    if (over) {
        if (abs(over.lat) > Math.min(i, 180 - i)) throw new RangeError(`sky: an orbit tilted by ${i} degrees does not come over latitude ${over.lat}`);
        // Along the orbit from its node to that latitude, and the node so far back.
        const u = over.lat === 0 ? 0 : Math.asin(Math.max(-1, Math.min(1, sin(over.lat * DEG) / sin(i * DEG)))) / DEG, arg = down ? 180 - u : u, along = Math.atan2(cos(i * DEG) * sin(arg * DEG), cos(arg * DEG)) / DEG;
        M = wrap(arg - peri);
        node = wrap(sidereal({ lon: over.lon }, start) - along);
    }
    return { name, a, e, i, node, peri, M, epoch: start, size, decay, rates: drifts({ a, e, i }) };
}

/** A satellite from two lines of elements (or three, with its name), as they are given out. */
export function readTle(text, { size = null } = {}) {
    const lines = String(text).split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean), k = lines.findIndex((l) => /^1 /.test(l)), [one, two] = [lines[k], lines[k + 1]];
    if (k < 0 || !two || !/^2 /.test(two)) throw new SyntaxError('sky: two lines of elements begin with 1 and 2');
    for (const l of [one, two]) { let s = 0; for (const c of l.slice(0, 68)) s += c === '-' ? 1 : c >= '0' && c <= '9' ? Number(c) : 0; if (l.length < 69 || s % 10 !== Number(l[68])) throw new SyntaxError(`sky: line ${l[0]} of the elements does not add up: a character is wrong or missing`); }
    const yy = Number(one.slice(18, 20)), epoch = Date.UTC(yy < 57 ? 2000 + yy : 1900 + yy, 0, 1) + (Number(one.slice(20, 32)) - 1) * DAY, num = (a, b) => Number(two.slice(a, b)), n = num(52, 63), e = Number(`0.${two.slice(26, 33).trim()}`), i = num(8, 16);
    // The motion that is given has the bulge's part in it already: the size of the orbit that goes with it.
    let a = (MU_E / (n * 2 * Math.PI / 86400) ** 2) ** (1 / 3);
    for (let q = 0; q < 20; q++) a *= (drifts({ a, e, i }).M / (n * 360)) ** (2 / 3);
    return satellite({ name: k > 0 ? lines[k - 1].replace(/^0 /, '').trim() : one.slice(2, 7).trim(), a, e, i, node: num(17, 25), peri: num(34, 42), M: num(43, 51), epoch, size, decay: Number(one.slice(33, 43)) * 360 });
}

/** Its state at a moment: { r, v } in km and km/s on the true equator of the date. */
export function satelliteState(s, t) {
    const d = (instant(t).ms - s.epoch) / DAY;
    return statesOf({ a: s.a, e: s.e, i: s.i, node: wrap(s.node + s.rates.node * d), peri: wrap(s.peri + s.rates.peri * d), M: wrap(s.M + s.rates.M * d + s.decay * d * d) }, 'earth');
}
// Whether the Earth keeps the sun off a point (km, on the equator of the date): 1 lit, 0 in the dark, between in the half shade.
function sunOn(r, sun) {
    const way = sub(sun, r), d = norm(way), R = norm(r), off = acos(Math.max(-1, Math.min(1, -dot(way, r) / (d * R)))), earth = Math.asin(Math.min(1, EARTH_RADIUS / R)), disc = 696000 / d;
    return Math.max(0, Math.min(1, (off - earth + disc) / (2 * disc)));
}
/** Where it is: { lat, lon, height (km), r, v, lit (0 to 1), speed }. */
export function satelliteAt(s, t) {
    const now = instant(t), { r, v } = satelliteState(s, now), { lat, lon, height } = geodetic(rotZ(r, sidereal({ lon: 0 }, now) * DEG));
    return { lat, lon, height: height / 1000, r, v, lit: sunOn(r, mul(apparent('sun', now).v, AU)), speed: norm(v) };
}
/** As seen from a place: { az, alt, range (km), ra, dec, lit, magnitude (null when its size is not known) }. */
export function satelliteFrom(s, where, t) {
    const place = placeOf(where), now = instant(t), { r } = satelliteState(s, now), to = sub(r, observer(place, now)), sun = mul(apparent('sun', now).v, AU), range = norm(to), [ra, dec] = toAngles(to), lit = sunOn(r, sun);
    // Like a dull ball: brighter the more of its day side is turned here.
    const phase = acos(Math.max(-1, Math.min(1, -dot(unit(to), unit(sub(sun, r)))))), share = sin(phase) + (Math.PI - phase) * cos(phase);
    return { ...horizontal(to, place, now), range, ra, dec, lit, magnitude: s.size === null || lit < 0.05 ? null : s.size + 5 * Math.log10(range / 1000) - 2.5 * Math.log10(Math.max(1e-3, share)) };
}

/**
 * When it passes over a place: [{ rise, top, set (ms), alt (highest), az: [at rise, top, set], range (km, at the top), seen }]. `above`: only passes that come up so high, and `rise` and `set` are at
 * `horizon` degrees. `seen` is [from, to] while the satellite is in the sun and the sky here dark (the sun below `dark`), or null; `visible` keeps only those.
 */
export function passes(s, where, from, to, { above = 10, horizon = 0, dark = -6, visible = false } = {}) {
    const place = placeOf(where), a = instant(from).ms, b = instant(to).ms, period = 360 / s.rates.M * DAY, alt = (t) => { const now = instant(t); return horizontal(sub(satelliteState(s, now).r, observer(place, now)), place, now).alt - horizon; }, out = [];
    for (const { t: top, value } of turns(alt, a, b, period / 30, { high: true, tol: 200 })) {
        if (value + horizon < Math.max(above, horizon + 1e-6)) continue;
        const edge = (way) => { let t = top; for (let k = 0; k < 60; k++) { const next = t + way * period / 60; if (alt(next) < 0) return way < 0 ? root(alt, next, t) : root(alt, t, next); t = next; } return null; }, rise = edge(-1), set = edge(1);
        // What never sets does not pass.
        if (rise === null || set === null) continue;
        let first = null, last = null;
        const n = Math.max(8, Math.round((set - rise) / 10000));
        for (let k = 0; k <= n; k++) { const t = rise + (set - rise) * k / n; if (satelliteFrom(s, place, t).lit > 0.5 && observe('sun', place, t).alt < dark) { first ??= t; last = t; } }
        const at = [rise, top, set].map((t) => satelliteFrom(s, place, t)), seen = first !== null && last > first ? [first, last] : null;
        if (visible && !seen) continue;
        out.push({ rise, top, set, alt: at[1].alt, az: at.map((x) => x.az), range: at[1].range, seen, magnitude: at[1].magnitude });
    }
    return out;
}

/** The tilt at which an orbit's plane keeps up with the sun, for a height in km: { i, a, e, period (min) }. Throws above the height where there is none. */
export function sunSynchronous(altitude, e = 0) {
    const a = (EARTH_RADIUS + altitude) / (1 - e), n = sqrt(MU_E / a ** 3) / DEG * 86400, c = -YEAR_TURN / (1.5 * J2 * (EARTH_RADIUS / (a * (1 - e * e))) ** 2 * n);
    if (c < -1) throw new RangeError(`sky: ${altitude} km is too high for an orbit that keeps up with the sun`);
    return { i: acos(c) / DEG, a, e, period: 1440 * 360 / n };
}
/** The track on the ground: [{ t, lat, lon, height, lit }]. */
export const groundTrack = (s, from, to, count = 200) => Array.from({ length: count }, (_, k) => { const t = instant(from).ms + (instant(to).ms - instant(from).ms) * k / (count - 1), { lat, lon, height, lit } = satelliteAt(s, t); return { t, lat, lon, height, lit }; });