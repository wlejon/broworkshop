// lib/sky/coords.js: directions in the sky, and how one frame turns into another. Angles are degrees, vectors [x, y, z].
//
// Of the date: the equator and equinox where they are at the moment, with nutation ("true"). A direction is written as
// { ra, dec }, { lon, lat } or { az, alt }, az from north by east.

import { DEG, instant, meanSidereal, turn, wrap } from './time.js';

const { sin, cos, tan, atan2, sqrt, hypot } = Math;
export const AU = 149597870.7, LIGHT_DAY = 173.1446327;    // km; au that light goes in a day
export const EARTH_RADIUS = 6378.137, FLATTENING = 1 / 298.257223563;
const SECOND = DEG / 3600;

// ---- vectors --------------------------------------------------------------------------------------------------------

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a, b) => add(a, b, -1);
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const norm = (a) => hypot(a[0], a[1], a[2]);
export const unit = (a) => mul(a, 1 / norm(a));
/** The angle between two directions, exact for small ones too. */
export const angleBetween = (a, b) => atan2(norm(cross(a, b)), dot(a, b)) / DEG;

/** A vector in axes that are turned by an angle in radians about x or z. */
export const rotX = ([x, y, z], a) => { const c = cos(a), s = sin(a); return [x, c * y + s * z, c * z - s * y]; };
export const rotY = ([x, y, z], a) => { const c = cos(a), s = sin(a); return [c * x - s * z, y, s * x + c * z]; };
export const rotZ = ([x, y, z], a) => { const c = cos(a), s = sin(a); return [c * x + s * y, c * y - s * x, z]; };

export const fromAngles = (long, lat, r = 1) => [r * cos(lat * DEG) * cos(long * DEG), r * cos(lat * DEG) * sin(long * DEG), r * sin(lat * DEG)];
/** [longitude 0 to 360, latitude, length]. */
export const toAngles = ([x, y, z]) => [wrap(atan2(y, x) / DEG), atan2(z, hypot(x, y)) / DEG, hypot(x, y, z)];
/** How far apart two places in the sky are, given as { ra, dec }, { lon, lat } or { az, alt }. */
export function separation(a, b) {
    const pair = (p) => (p.ra !== undefined ? [p.ra, p.dec] : p.az !== undefined ? [p.az, p.alt] : [p.lon, p.lat]);
    if ((a.ra === undefined) !== (b.ra === undefined)) throw new TypeError('sky: separation of two directions in different frames');
    return angleBetween(fromAngles(...pair(a)), fromAngles(...pair(b)));
}

// ---- the Earth's axis -------------------------------------------------------------------------------------------------

/** The tilt of the axis without nutation, in degrees (IAU 2006). */
export const meanObliquity = (T) => (84381.406 - 46.836769 * T - 0.0001831 * T * T + 0.0020034 * T ** 3) / 3600;

// Multiples of D, M, M', F and the node; the sine for longitude and its change in a century, the cosine for the tilt and its
// change, in 0.0001". The larger terms of the IAU theory of 1980: together within 0.02".
const NUTATION = [
    [0, 0, 0, 0, 1, -171996, -174.2, 92025, 8.9], [-2, 0, 0, 2, 2, -13187, -1.6, 5736, -3.1], [0, 0, 0, 2, 2, -2274, -0.2, 977, -0.5], [0, 0, 0, 0, 2, 2062, 0.2, -895, 0.5], [0, 1, 0, 0, 0, 1426, -3.4, 54, -0.1],
    [0, 0, 1, 0, 0, 712, 0.1, -7, 0], [-2, 1, 0, 2, 2, -517, 1.2, 224, -0.6], [0, 0, 0, 2, 1, -386, -0.4, 200, 0], [0, 0, 1, 2, 2, -301, 0, 129, -0.1], [-2, -1, 0, 2, 2, 217, -0.5, -95, 0.3], [-2, 0, 1, 0, 0, -158, 0, 0, 0],
    [-2, 0, 0, 2, 1, 129, 0.1, -70, 0], [0, 0, -1, 2, 2, 123, 0, -53, 0], [2, 0, 0, 0, 0, 63, 0, 0, 0], [0, 0, 1, 0, 1, 63, 0.1, -33, 0], [2, 0, -1, 2, 2, -59, 0, 26, 0], [0, 0, -1, 0, 1, -58, -0.1, 32, 0], [0, 0, 1, 2, 1, -51, 0, 27, 0],
    [-2, 0, 2, 0, 0, 48, 0, 0, 0], [0, 0, -2, 2, 1, 46, 0, -24, 0], [2, 0, 0, 2, 2, -38, 0, 16, 0], [0, 0, 2, 2, 2, -31, 0, 13, 0],
];

const axes = new Map();
/** The axis at a moment: { eps, dpsi, deps, mean } in degrees; `eps` is the true tilt. */
export function axis(T) {
    let a = axes.get(T);
    if (a) return a;
    const D = 297.85036 + 445267.11148 * T - 0.0019142 * T * T, M = 357.52772 + 35999.05034 * T - 0.0001603 * T * T, N = 134.96298 + 477198.867398 * T + 0.0086972 * T * T;
    const F = 93.27191 + 483202.017538 * T - 0.0036825 * T * T, O = 125.04452 - 1934.136261 * T + 0.0020708 * T * T;
    let dpsi = 0, deps = 0;
    for (const [d, m, n, f, o, s, s1, c, c1] of NUTATION) { const a = (d * D + m * M + n * N + f * F + o * O) * DEG; dpsi += (s + s1 * T) * sin(a); deps += (c + c1 * T) * cos(a); }
    const mean = meanObliquity(T);
    a = { dpsi: dpsi / 3.6e7, deps: deps / 3.6e7, mean, eps: mean + deps / 3.6e7 };
    if (axes.size > 400) axes.clear();
    axes.set(T, a);
    return a;
}

/** From the mean equator of 2000 to that of a moment (IAU 2006), and back. For some thirty centuries either way. */
export function precess(v, T) {
    const [zeta, z, theta] = precession(T);
    return rotZ(rotY(rotZ(v, -zeta), theta), -z);
}
export function unprecess(v, T) {
    const [zeta, z, theta] = precession(T);
    return rotZ(rotY(rotZ(v, z), -theta), zeta);
}
const precession = (T) => [2.650545 + T * (2306.083227 + T * (0.2988499 + 0.01801828 * T)), -2.650545 + T * (2306.077181 + T * (1.0927348 + 0.01826837 * T)), T * (2004.191903 + T * (-0.4294934 - 0.04182264 * T))].map((s) => s * SECOND);

/** From the mean equator of the date to the true one, and back. */
export const nutate = (v, T) => { const { mean, dpsi, eps } = axis(T); return rotX(rotZ(rotX(v, mean * DEG), -dpsi * DEG), -eps * DEG); };
export const unnutate = (v, T) => { const { mean, dpsi, eps } = axis(T); return rotX(rotZ(rotX(v, eps * DEG), dpsi * DEG), -mean * DEG); };

/** From the ecliptic to the equator by a tilt in degrees, and back. */
export const eclToEq = (v, eps) => rotX(v, -eps * DEG);
export const eqToEcl = (v, eps) => rotX(v, eps * DEG);
/** The true equator of the date to the catalogues' equator of 2000. */
export const toJ2000 = (v, T) => unprecess(unnutate(v, T), T);
export const fromJ2000 = (v, T) => nutate(precess(v, T), T);

// The galactic pole and the longitude of the celestial one, on the equator of 2000.
const POLE = [192.85948, 27.12825], NORTH = 122.93192;
export function galactic({ ra, dec }) {
    const v = rotX(rotZ(fromAngles(ra, dec), (POLE[0] + 90) * DEG), (90 - POLE[1]) * DEG), [l, b] = toAngles(rotZ(v, (90 - NORTH) * DEG));
    return { l, b };
}
export function fromGalactic(l, b) {
    const v = rotZ(fromAngles(l, b), -(90 - NORTH) * DEG), [ra, dec] = toAngles(rotZ(rotX(v, -(90 - POLE[1]) * DEG), -(POLE[0] + 90) * DEG));
    return { ra, dec };
}

// ---- a place on the Earth ---------------------------------------------------------------------------------------------

/** { lat, lon, height, zone, name }, looked at: latitude north and longitude east in degrees, height in metres. */
export function placeOf(p) {
    if (!p || !(Math.abs(p.lat) <= 90) || !(Math.abs(p.lon) <= 360)) throw new RangeError('sky: a place is { lat, lon }, north and east in degrees, with name, height (m) and zone (\'Europe/Oslo\' or hours)');
    return p.height === undefined ? { ...p, height: 0 } : p;
}
/** The apparent sidereal time at a place in degrees. */
export const sidereal = (place, t) => { const { T } = instant(t), { dpsi, eps } = axis(T); return wrap(meanSidereal(t) + dpsi * cos(eps * DEG) + place.lon); };

/** From the Earth's centre to a place, in km on the true equator of the date (or, with `turning` false, on the Earth's own axes). */
export function observer(place, t, { turning = true } = {}) {
    const { lat, lon, height = 0 } = place, f = lat * DEG, e2 = FLATTENING * (2 - FLATTENING), n = EARTH_RADIUS / sqrt(1 - e2 * sin(f) ** 2), h = height / 1000;
    const s = (turning ? sidereal(place, t) : lon) * DEG;
    return [(n + h) * cos(f) * cos(s), (n + h) * cos(f) * sin(s), (n * (1 - e2) + h) * sin(f)];
}
/** Latitude, longitude and height (m) of a point on the Earth's own axes, in km. */
export function geodetic([x, y, z]) {
    const e2 = FLATTENING * (2 - FLATTENING), p = hypot(x, y);
    let lat = atan2(z, p * (1 - e2)), n = EARTH_RADIUS;
    for (let i = 0; i < 6; i++) { n = EARTH_RADIUS / sqrt(1 - e2 * sin(lat) ** 2); lat = atan2(z + e2 * n * sin(lat), p); }
    const height = p * cos(lat) + z * sin(lat) - EARTH_RADIUS ** 2 / n;
    return { lat: lat / DEG, lon: turn(atan2(y, x) / DEG), height: height * 1000 };
}

/** A direction on the true equator of the date, seen from a place: { az, alt }, alt without the bending of the air. */
export function horizontal(v, place, t) {
    const [x, y, z] = rotZ(v, sidereal(place, t) * DEG), s = sin(place.lat * DEG), c = cos(place.lat * DEG);
    // x to the meridian's south side, y east, z to the pole.
    const south = x * s - z * c, up = x * c + z * s;
    return { az: wrap(atan2(y, -south) / DEG), alt: atan2(up, hypot(south, y)) / DEG };
}
/** The reverse: a unit vector on the true equator of the date. */
export function fromHorizontal({ az, alt }, place, t) {
    const [north, east, up] = fromAngles(az, alt), s = sin(place.lat * DEG), c = cos(place.lat * DEG);
    return rotZ([up * c - north * s, east, north * c + up * s], -sidereal(place, t) * DEG);
}

/**
 * How far the air lifts something, in degrees, by its altitude without air (Saemundsson). 0.1' from 15 degrees up; at the horizon
 * the weather makes it 0.1 degrees more or less. Below -1 degree it fades out, for there is nothing to be seen.
 */
export function refraction(alt, { pressure = 1010, temperature = 10 } = {}) {
    const h = Math.max(alt, -1), r = 1.02 / tan((h + 10.3 / (h + 5.11)) * DEG) / 60 * (pressure / 1010) * (283 / (273 + temperature));
    return Math.max(0, r) * (alt < -1 ? Math.max(0, 1 + (alt + 1) / 2) : 1);
}

// ---- in words -----------------------------------------------------------------------------------------------------------

const two = (n) => String(n).padStart(2, '0');
/** 13.4198 h as '13h 25m 11s'; `ra` in degrees. */
export function raText(ra, { seconds = true } = {}) {
    const whole = Math.round(wrap(ra) / 15 * (seconds ? 3600 : 60)) % (seconds ? 86400 : 1440), s = seconds ? whole % 60 : 0, m = seconds ? (whole - s) / 60 : whole;
    return `${two(Math.floor(m / 60))}h ${two(m % 60)}m${seconds ? ` ${two(s)}s` : ''}`;
}
/** -7.7838 as '−7° 47′ 02″'. */
export function degText(d, { seconds = true } = {}) {
    const whole = Math.round(Math.abs(d) * (seconds ? 3600 : 60)), s = seconds ? whole % 60 : 0, m = seconds ? (whole - s) / 60 : whole;
    return `${d < 0 && whole ? '\u2212' : ''}${Math.floor(m / 60)}° ${two(m % 60)}′${seconds ? ` ${two(s)}″` : ''}`;
}
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], FINE = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
/** Where an azimuth points: 'south-west', or 'WSW' when `short`. */
export const compass = (az, { short = false } = {}) => (short ? FINE[Math.round(wrap(az) / 22.5) % 16] : POINTS[Math.round(wrap(az) / 45) % 8]);
