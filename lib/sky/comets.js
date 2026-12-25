// lib/sky/comets.js: comets from their elements, and the way of a planet or a comet among the stars.
//
// A comet is { name, q (au), e, i, node, peri (degrees, ecliptic of 2000), at: [year, month, day] (perihelion, TT), H, n }: its light is
// H + 5 log(distance) + 2.5 n log(distance from the sun), which with comets is a guess. No planet pulls on it here, so that
// elements hold for some months to each side of their perihelion.

import { DAY, instant, julianDay } from './time.js';
import { AU, LIGHT_DAY, add, angleBetween, axis, eclToEq, mul, norm, sub, toAngles, toJ2000, unit, unprecess } from './coords.js';
import { apparent, bodyOf, heliocentric } from './bodies.js';
import { propagate, statesOf } from './orbits.js';

/** Some that were seen by many, and Halley's next return; the elements are from memory. */
export const COMETS = [
    { name: 'Halley', q: 0.587104, e: 0.967277, i: 162.2422, node: 58.8601, peri: 111.8657, at: [1986, 2, 9.459], H: 3.5, n: 4 },
    { name: 'Halley', q: 0.592783, e: 0.966279, i: 161.9617, node: 59.3966, peri: 112.0509, at: [2061, 7, 28.86], H: 3.5, n: 4 },
    { name: 'Hale-Bopp', q: 0.914142, e: 0.995086, i: 89.43, node: 282.4707, peri: 130.5887, at: [1997, 4, 1.14], H: -1, n: 4 },
    { name: 'NEOWISE', q: 0.29466, e: 0.99919, i: 128.9375, node: 61.0094, peri: 37.2788, at: [2020, 7, 3.68], H: 5.8, n: 4 },
    { name: 'Tsuchinshan-ATLAS', q: 0.391423, e: 1.000093, i: 139.1117, node: 21.5596, peri: 308.4925, at: [2024, 9, 27.74], H: 4.8, n: 4 },
];
const perihelion = (c) => julianDay(c.at[0], c.at[1], c.at[2]), plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The comet a text names, of COMETS or `more`; of one with several returns the one nearest to a moment. Undefined when there is none. */
export function findComet(text, t = Date.now(), more = []) {
    const want = plain(String(text).replace(/^comet /i, '').replace(/'s( comet)?$/i, '')), { tt } = instant(t);
    if (want.length < 4) return undefined;
    return [...more, ...COMETS].filter((c) => plain(c.name) === want || plain(c.name).split('atlas')[0] === want || (want.length > 5 && plain(c.name).includes(want))).sort((a, b) => Math.abs(perihelion(a) - tt) - Math.abs(perihelion(b) - tt))[0];
}
/** A comet from one line of elements as the Minor Planet Center gives them out (perihelion, q, e, argument, node, tilt, epoch, H, n, name). */
export function readComet(text) {
    const m = /(?:^|\s)(\d{4})\s+(\d{1,2})\s+(\d{1,2}(?:\.\d+)?)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(?:\d{8}\s+)?(?:(-?\d+\.\d+)\s+(\d+(?:\.\d+)?)\s+)?(\S.*?)(?:\s{2,}|$)/.exec(String(text).trim());
    if (!m) throw new RangeError('sky: that is no line of a comet\'s elements: year, month and day of its perihelion, q, e, argument, node, tilt, epoch, H, n, name');
    const [y, mo, d, q, e, peri, node, i] = m.slice(1, 9).map(Number);
    return { name: m[11], q, e, i, node, peri, at: [y, mo, d], H: m[9] === undefined ? 8 : Number(m[9]), n: m[10] === undefined ? 4 : Number(m[10]) };
}
const starts = new WeakMap();
// About the sun in au, on the equator of 2000.
function about(c, tt) {
    if (!starts.has(c)) starts.set(c, statesOf({ periapsis: c.q * AU, e: c.e, i: c.i, node: c.node, peri: c.peri, nu: 0 }, 'sun'));
    return eclToEq(mul(propagate(starts.get(c), (tt - perihelion(c)) * 86400, 'sun').r, 1 / AU), axis(0).mean);
}
/** A comet from the Earth's centre: { name, ra, dec (2000), distance, sun (au from it), magnitude, elongation, tail: { ra, dec } (a place on its tail, away from the sun) }. As { ra, dec } it goes into `observe`. */
export function cometAt(c, t) {
    const { T, tt } = instant(t), earth = unprecess(eclToEq(heliocentric('earth', T), axis(T).mean), T);
    let r = about(c, tt), v = sub(r, earth);
    r = about(c, tt - norm(v) / LIGHT_DAY); v = sub(r, earth);
    const [ra, dec] = toAngles(v), distance = norm(v), sun = norm(r), [tra, tdec] = toAngles(add(v, unit(r), 0.05 * distance));
    return { name: c.name, ra, dec, distance, sun, magnitude: c.H + 5 * Math.log10(distance) + 2.5 * c.n * Math.log10(sun), elongation: angleBetween(v, mul(earth, -1)), tail: { ra: tra, dec: tdec } };
}

/** The way of a planet or a comet (as an object or by its name) among the stars: [{ t, ra, dec (2000), magnitude (of comets) }], every `step` days. */
export function wayAmong(what, from, to, { step = 2 } = {}) {
    const a = instant(from).ms, b = instant(to).ms, comet = what && what.q ? what : typeof what === 'string' ? findComet(what, (a + b) / 2) : undefined, n = Math.max(1, Math.ceil((b - a) / (step * DAY)));
    if (!(b > a)) throw new RangeError('sky: the end is before the start');
    const body = comet ? null : bodyOf(what);
    return Array.from({ length: n + 1 }, (_, i) => {
        const t = a + (b - a) * i / n;
        if (comet) { const { ra, dec, magnitude } = cometAt(comet, t); return { t, ra, dec, magnitude }; }
        const now = instant(t), [ra, dec] = toAngles(toJ2000(apparent(body, now).v, now.T));
        return { t, ra, dec };
    });
}
