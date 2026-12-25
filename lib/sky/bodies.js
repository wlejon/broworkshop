// lib/sky/bodies.js: where the sun, the Moon, planets and stars are, as seen from the Earth's centre or from a place, and how
// they look. A body is a name ('sun', 'moon', 'mars', 'Vega') or a place in the catalogues' frame: { ra, dec } in degrees for 2000.

import { CENTURY, DEG, instant, turn, wrap } from './time.js';
import { AU, LIGHT_DAY, add, angleBetween, axis, dot, eclToEq, eqToEcl, fromAngles, horizontal, mul, norm, nutate, observer, placeOf, precess, refraction, sub, toAngles, toJ2000, unit } from './coords.js';
import { PLANETS, SERIES, byElements, bySeries, moonSeries } from './series.js';
import { findStar } from './stars.js';

const { sin, cos, atan2, acos, abs, log10, sqrt } = Math, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const MOON_RADIUS = 1737.4, SUN_RADIUS = 696000;
/** The bodies that move, with the angular radius in arcseconds at a distance of 1 au (at the equator). */
export const RADII = { sun: 959.63, moon: MOON_RADIUS / AU / DEG * 3600, mercury: 3.36, venus: 8.34, mars: 4.68, jupiter: 98.44, saturn: 82.73, uranus: 35.02, neptune: 33.5, pluto: 1.64 };
export const MOVING = ['sun', 'moon', ...PLANETS];
/** 'mars' as 'Mars', and the Moon with its article. */
export const titled = (name) => (name === 'moon' ? 'the Moon' : name === 'sun' ? 'the Sun' : name[0].toUpperCase() + name.slice(1));

const kept = new Map();
/** A planet about the sun, in au on the mean ecliptic of the date. */
export function heliocentric(name, T) {
    const key = `${name} ${T}`;
    let v = kept.get(key);
    if (v) return v;
    if (SERIES.includes(name)) { const { lon, lat, r } = bySeries(name, T); v = fromAngles(lon, lat, r); } else { const start = axis(0).mean; v = eqToEcl(precess(eclToEq(byElements(name, T), start), T), axis(T).mean); }
    if (kept.size > 600) kept.clear();
    kept.set(key, v);
    return v;
}
/** The Earth's way in au a day, on the same axes. */
export const earthVelocity = (T) => { const h = 0.25; return mul(sub(heliocentric('earth', T + h / CENTURY), heliocentric('earth', T - h / CENTURY)), 1 / (2 * h)); };

/** A body as an object: { kind: 'sun' | 'moon' | 'planet' | 'star', name, ... }. */
export function bodyOf(what) {
    if (what && what.kind) return what;
    if (what && what.ra !== undefined) return { kind: 'star', name: what.name || 'a place in the sky', ...what };
    const name = String(what).trim(), low = name.toLowerCase().replace(/^the /, '');
    if (low === 'sun' || low === 'moon') return { kind: low, name: low };
    if (low !== 'earth' && RADII[low]) return { kind: 'planet', name: low };
    const star = findStar(name);
    if (!star) throw new RangeError(`sky: '${what}' is not known; there are the sun, the moon, ${PLANETS.join(', ')}, pluto, and stars by name ('Vega') or letter ('α Lyr')`);
    return { kind: 'star', ...star };
}

/**
 * Where a body appears from the Earth's centre, light's travel, aberration and nutation counted: { name, kind, ra, dec (true equator
 * of the date), lon, lat (true ecliptic of the date), distance (au; Infinity for stars), v }. `v` is the vector, a star's of length 1.
 */
export function apparent(what, t) {
    const now = instant(t), { T, tt } = now, body = bodyOf(what), { mean, eps } = axis(T);
    let v, distance = Infinity;
    if (body.kind === 'star') {
        const years = T * 100, [ra, dec] = [body.ra + (body.pmRa || 0) * years / 3.6e6 / cos(body.dec * DEG), body.dec + (body.pmDec || 0) * years / 3.6e6];
        v = precess(fromAngles(ra, dec), T);
        v = unit(add(v, eclToEq(earthVelocity(T), mean), 1 / LIGHT_DAY));
        v = nutate(v, T);
    } else {
        if (body.kind === 'moon') { const { lon, lat, r } = moonSeries(T); v = fromAngles(lon, lat, r / AU); } else {
            // Both where they were when the light left: this holds light time and aberration at once.
            let way = body.kind === 'sun' ? 1 : norm(sub(heliocentric(body.name, T), heliocentric('earth', T)));
            for (let i = 0; i < 2; i++) { const then = (tt - way / LIGHT_DAY - 2451545) / CENTURY, e = heliocentric('earth', then); v = body.kind === 'sun' ? mul(e, -1) : sub(heliocentric(body.name, then), e); way = norm(v); }
        }
        distance = norm(v);
        v = nutate(eclToEq(v, mean), T);
    }
    const [ra, dec] = toAngles(v), [lon, lat] = toAngles(eqToEcl(v, eps));
    return { name: body.name, kind: body.kind, ra, dec, lon, lat, distance, v, body };
}

/**
 * The same from a place: ra, dec and distance as seen there, with { az, alt, seen, hour }. `alt` is without air, `seen` with what the air
 * lifts, `hour` the hour angle in degrees, before the meridian below 0.
 */
export function observe(what, where, t, air) {
    const place = placeOf(where), a = apparent(what, t), now = instant(t);
    let { v, distance } = a;
    if (a.kind !== 'star') { v = sub(v, mul(observer(place, now), 1 / AU)); distance = norm(v); }
    const [ra, dec] = toAngles(v), { az, alt } = horizontal(v, place, now), up = observerUp(place, now);
    return { ...a, v, ra, dec, distance, az, alt, seen: alt + refraction(alt, air), hour: turn(up - ra) };
}
const observerUp = (place, now) => { const p = observer(place, now); return atan2(p[1], p[0]) / DEG; };

/** The sun's altitude at a place, quickly. */
export const altitude = (what, place, t) => observe(what, place, t).alt;

/**
 * How a body looks: { magnitude, lit (0 to 1), phaseAngle, elongation (from the sun, west below 0), diameter (arcseconds), limb }. `limb` is the
 * middle of the bright edge from north by east. Saturn has { rings: { tilt, share } } as well.
 */
export function look(what, t, place) {
    const a = place ? observe(what, place, t) : apparent(what, t), sun = place ? observe('sun', place, t) : apparent('sun', t), { T } = instant(t);
    if (a.kind === 'star') return { magnitude: a.body.mag, lit: 1, phaseAngle: 0, elongation: elongationOf(a, sun), diameter: 0, limb: 0 };
    const diameter = 2 * RADII[a.name] / a.distance;
    if (a.kind === 'sun') return { magnitude: -26.74 + 5 * log10(a.distance), lit: 1, phaseAngle: 0, elongation: 0, diameter, limb: 0 };
    // At the body, between the sun and us.
    const toSun = sub(sun.v, a.v), r = norm(toSun), d = a.distance, i = acos(clamp(-dot(toSun, a.v) / (r * d), -1, 1)) / DEG, da = (sun.ra - a.ra) * DEG;
    const limb = wrap(atan2(cos(sun.dec * DEG) * sin(da), sin(sun.dec * DEG) * cos(a.dec * DEG) - cos(sun.dec * DEG) * sin(a.dec * DEG) * cos(da)) / DEG);
    const out = { magnitude: 0, lit: (1 + cos(i * DEG)) / 2, phaseAngle: i, elongation: elongationOf(a, sun), diameter, limb }, far = 5 * log10(r * d);
    if (a.name === 'moon') out.magnitude = -12.73 + 0.026 * i + 4e-9 * i ** 4 + 5 * log10(d * AU / 384400);
    else if (a.name === 'saturn') {
        const tilt = ringTilt(a, T), s = abs(sin(tilt * DEG));
        out.rings = { tilt, share: s };
        out.magnitude = -8.88 + far + 0.044 * i - 2.6 * s + 1.25 * s * s;
    } else out.magnitude = far + { mercury: () => -0.42 + i * (0.038 + i * (-0.000273 + i * 0.000002)), venus: () => -4.4 + i * (0.0009 + i * (0.000239 - i * 0.00000065)), mars: () => -1.52 + 0.016 * i, jupiter: () => -9.4 + 0.005 * i, uranus: () => -7.19, neptune: () => -6.87, pluto: () => -1 }[a.name]();
    return out;
}
const elongationOf = (a, sun) => angleBetween(a.v, sun.v) * (turn(a.lon - sun.lon) < 0 ? -1 : 1);
/** How far the rings are opened to us: positive when we look on their north side. */
function ringTilt(a, T) { const i = (28.075216 - 0.012998 * T) * DEG, node = 169.50847 + 1.394681 * T, b = a.lat * DEG, l = (a.lon - node) * DEG; return Math.asin(sin(i) * cos(b) * sin(l) - cos(i) * sin(b)) / DEG; }

/** The light of several magnitudes together. */
export const together = (...mags) => -2.5 * log10(mags.reduce((s, m) => s + 10 ** (-0.4 * m), 0));

// ---- constellations of the zodiac --------------------------------------------------------------------------------------

// Where the ecliptic crosses the borders of the constellations, in ecliptic longitude for 2000.
export const ZODIAC = [[29, 'Aries'], [53.4, 'Taurus'], [90.4, 'Gemini'], [118, 'Cancer'], [138, 'Leo'], [173.9, 'Virgo'], [217.8, 'Libra'], [241.1, 'Scorpius'], [247.7, 'Ophiuchus'], [266.6, 'Sagittarius'], [299.7, 'Capricornus'], [327.5, 'Aquarius'], [351.6, 'Pisces']];
/** The constellation of the zodiac that something near the ecliptic stands in. */
export function zodiac(a, t) {
    const [lon] = toAngles(eqToEcl(toJ2000(a.v, instant(t).T), axis(0).mean));
    let name = 'Pisces';
    for (const [from, called] of ZODIAC) if (lon >= from) name = called;
    return name;
}

// ---- Jupiter's four moons -------------------------------------------------------------------------------------------------

export const GALILEAN = ['Io', 'Europa', 'Ganymede', 'Callisto'];
/**
 * Where the four moons stand beside Jupiter: [{ name, x, y, front, hidden, dark, transit }], x to the west and y to the north in Jupiter's radii
 * along its equator (Meeus, chapter 44, the shorter way: about 0.05 radii). `hidden` is behind Jupiter, `dark` in its shadow, `transit` before it.
 */
export function galilean(t) {
    const d = instant(t).tt - 2451545, s = (x) => sin(x * DEG), c = (x) => cos(x * DEG);
    const V = 172.74 + 0.00111588 * d, M = 357.529 + 0.9856003 * d, N = 20.02 + 0.0830853 * d + 0.329 * s(V), J = 66.115 + 0.9025179 * d - 0.329 * s(V), A = 1.915 * s(M) + 0.02 * s(2 * M), B = 5.555 * s(N) + 0.168 * s(2 * N), K = J + A - B;
    const R = 1.00014 - 0.01671 * c(M) - 0.00014 * c(2 * M), r = 5.20872 - 0.25208 * c(N) - 0.00611 * c(2 * N), D = sqrt(r * r + R * R - 2 * r * R * c(K)), psi = Math.asin(R / D * s(K)) / DEG, e = d - D / 173;
    const u = [163.8069 + 203.4058646 * e, 358.414 + 101.2916335 * e, 5.7176 + 50.234518 * e, 224.8092 + 21.48798 * e].map((x) => x + psi - B), G = 331.18 + 50.310482 * e, H = 87.45 + 21.569231 * e;
    const at = [u[0] + 0.473 * s(2 * (u[0] - u[1])), u[1] + 1.065 * s(2 * (u[1] - u[2])), u[2] + 0.165 * s(G), u[3] + 0.843 * s(H)];
    const away = [5.9057 - 0.0244 * c(2 * (u[0] - u[1])), 9.3966 - 0.0882 * c(2 * (u[1] - u[2])), 14.9883 - 0.0216 * c(G), 26.3627 - 0.1939 * c(H)];
    const l = 34.35 + 0.083091 * d + 0.329 * s(V) + B, Ds = 3.12 * s(l + 42.8), De = Ds - 2.22 * s(psi) * c(l + 22) - 1.3 * (r - D) / D * s(l - 100.5);
    // Jupiter is flattened by a fifteenth: y counts for more there.
    const beside = (x, y) => Math.hypot(x, y * 1.069);
    return at.map((a, k) => {
        const x = away[k] * s(a), y = -away[k] * c(a) * s(De), front = c(a) > 0;
        // As the sun sees it, for the shadow.
        const xs = away[k] * s(a - psi), ys = -away[k] * c(a - psi) * s(Ds);
        return { name: GALILEAN[k], x, y, front, hidden: !front && beside(x, y) < 1, dark: c(a - psi) < 0 && beside(xs, ys) < 1, transit: front && beside(x, y) < 1 };
    });
}
