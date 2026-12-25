// lib/sky/eclipses.js: eclipses of the sun and the Moon: when, of what kind, where, and what a place sees of them.
//
// The sun's are worked out as Bessel did: the Moon's shadow falls through a plane that goes through the Earth's centre
// square to the shadow's axis. All lengths there are in the Earth's radii. The Moon's place is good to some 10", which moves
// an eclipse by up to about 20 seconds and its path by up to about 10 km.

import { DAY, DEG, instant, meanSidereal, turn, wrap } from './time.js';
import { AU, EARTH_RADIUS, FLATTENING, add, angleBetween, axis, cross, dot, geodetic, mul, norm, observer, placeOf, rotZ, sub, unit } from './coords.js';
import { SUN_RADIUS, MOON_RADIUS, apparent, observe } from './bodies.js';
import { crossings, lowest, moonPhases, root } from './events.js';

const HOUR = DAY / 24, MINUTE = HOUR / 60, { sqrt, hypot, abs, sin, cos, tan, asin, acos } = Math;
// The Moon's radius: for the outer shadow with its mountains, for the inner one down to its valleys.
const K1 = 0.272488, K2 = 0.272281, RS = SUN_RADIUS / EARTH_RADIUS, EDGE = 0.9972, SUNRISE = -0.83;

/**
 * The shadow at a moment: { t, x, y (where its axis crosses the plane, east and north), l1, l2 (radii of the outer and inner shadow there; l2 below 0 is a total eclipse),
 * t1, t2 (how fast they narrow toward the sun), i, j, k (the plane's east and north and the way to the sun, on axes that turn with the Earth) }.
 */
export function besselian(t) {
    const now = instant(t), sun = mul(apparent('sun', now).v, AU / EARTH_RADIUS), moon = mul(apparent('moon', now).v, AU / EARTH_RADIUS), way = sub(sun, moon), d = norm(way), k = mul(way, 1 / d);
    const i = unit(cross([0, 0, 1], k)), j = cross(k, i), z = dot(moon, k), s1 = (RS + K1) / d, s2 = (RS - K2) / d, t1 = tan(asin(s1)), t2 = tan(asin(s2));
    const { dpsi, eps } = axis(now.T), spin = (meanSidereal(now) + dpsi * cos(eps * DEG)) * DEG;
    return { t: now.ms, x: dot(moon, i), y: dot(moon, j), l1: (z + K1 / s1) * t1, l2: (z - K2 / s2) * t2, t1, t2, i: rotZ(i, spin), j: rotZ(j, spin), k: rotZ(k, spin) };
}

// A line's crossing with the Earth on the side of the sun, or null: from p in the direction d, on turning axes.
function ground(p, d) {
    const f = 1 / (1 - FLATTENING), P = [p[0], p[1], p[2] * f], D = [d[0], d[1], d[2] * f], a = dot(D, D), b = dot(P, D), c = dot(P, P) - 1, q = b * b - a * c;
    return q < 0 ? null : add(p, d, (-b + sqrt(q)) / a);
}
const onPlane = (b, x, y) => add(mul(b.i, x), b.j, y), placeAt = (p) => { const { lat, lon } = geodetic(mul(p, EARTH_RADIUS)); return { lat, lon }; };
const middle = (b) => ground(onPlane(b, b.x, b.y), b.k);

/** What of the shadow is at a point p (in Earth radii, on turning axes): { m, L1, L2, z }. */
function shadowAt(b, p) { const z = dot(p, b.k); return { m: hypot(b.x - dot(p, b.i), b.y - dot(p, b.j)), L1: b.l1 - z * b.t1, L2: b.l2 - z * b.t2, z }; }
const magnitudeOf = ({ m, L1, L2 }) => (L1 - m) / (L1 + L2);
/** The share of the sun's disc that is covered: r is the Moon's radius and d the distance, in radii of the sun. */
function covered(r, d) {
    if (d >= 1 + r) return 0;
    if (d <= abs(1 - r)) return Math.min(1, r * r);
    const a = acos((d * d + 1 - r * r) / (2 * d)), b = acos((d * d + r * r - 1) / (2 * d * r));
    return (a - sin(a) * cos(a) + r * r * (b - sin(b) * cos(b))) / Math.PI;
}

/** The shadow's edge on the ground at a moment, as { lat, lon }, null where it goes past the Earth. `inner` for the umbra, else the penumbra. */
export function shadowOutline(t, { inner = false, count = 72 } = {}) {
    const b = t && t.k ? t : besselian(t), l = inner ? b.l2 : b.l1, narrow = inner ? b.t2 : b.t1;
    return Array.from({ length: count }, (_, n) => {
        const a = 2 * Math.PI * n / count, e = add(mul(b.i, cos(a)), b.j, sin(a)), p = ground(add(onPlane(b, b.x, b.y), e, l), add(b.k, e, -narrow));
        return p && placeAt(p);
    });
}

// Eclipses come back in rows 223 months apart; from one row to the next it is 358 months. Counted from an eclipse of a known row.
function saros(t, from, row) { const n = Math.round((instant(t).ms - Date.parse(from)) / (29.530588861 * DAY)), s = wrap(row + 38 * n, 223); return s > 190 ? s - 223 : s; }

/**
 * Eclipses of the sun between two moments: [{ kind: 'solar', type: 'total' | 'annular' | 'hybrid' | 'partial', t (greatest), gamma, magnitude, central, at (where the axis
 * is nearest the Earth's centre, for central ones), duration (s, there), width (km), saros }].
 */
export function solarEclipses(from, to) {
    const out = [];
    for (const { t: moon } of moonPhases(instant(from).ms - DAY / 4, instant(to).ms + DAY / 4, 'new moon')) {
        // Far from a node there is none.
        if (abs(apparent('moon', moon).lat) > 1.7) continue;
        const far = (t) => { const b = besselian(t); return hypot(b.x, b.y); }, t = lowest(far, moon - 3 * HOUR, moon + 3 * HOUR, 200), b = besselian(t), gamma = hypot(b.x, b.y) * Math.sign(b.y);
        if (abs(gamma) > EDGE + b.l1 || t < instant(from).ms || t > instant(to).ms) continue;
        const e = { kind: 'solar', type: 'partial', t, gamma, magnitude: magnitudeOf({ m: Math.max(0, abs(gamma) - EDGE), L1: b.l1, L2: b.l2 }), central: false, at: null, duration: 0, width: 0, saros: saros(t, '2017-08-21T18:30Z', 145) };
        const p = middle(b);
        if (p) {
            const s = shadowAt(b, p), ends = crossings((x) => (middle(besselian(x)) ? 1 : -1), t - 3.5 * HOUR, t + 3.5 * HOUR, 10 * MINUTE, 1000).map((c) => besselian(c.t).l2);
            e.central = true;
            e.type = s.L2 >= 0 ? 'annular' : ends.some((l) => l > 0) ? 'hybrid' : 'total';
            e.magnitude = (s.L1 - s.L2) / (s.L1 + s.L2);
            const c = crossingAt(b, p);
            Object.assign(e, { at: placeAt(p), duration: c.duration, width: c.width });
        } else if (abs(gamma) < EDGE + abs(b.l2)) e.type = b.l2 < 0 ? 'total' : 'annular';
        out.push(e);
    }
    return out;
}

// The middle of the shadow at a point: how long it takes to pass, how wide its path is, and its two sides.
function crossingAt(b, p) {
    const h = 30000, before = besselian(b.t - h), after = besselian(b.t + h), rel = (c) => [c.x - dot(p, c.i), c.y - dot(p, c.j)], [r0, r1] = [rel(before), rel(after)], speed = hypot(r1[0] - r0[0], r1[1] - r0[1]) / (2 * h / 1000), { L2, z } = shadowAt(b, p);
    // The path's way over the ground: the axis moves against the ground, and slants down to it.
    const step = add(mul(b.i, r1[0] - r0[0]), b.j, r1[1] - r0[1]), up = unit([p[0], p[1], p[2] / (1 - FLATTENING) ** 2]), way = unit(sub(step, mul(b.k, dot(step, up) / dot(b.k, up)))), side = cross(up, way);
    let north = null, south = null, most = -Infinity, least = Infinity;
    for (let n = 0; n < 90; n++) {
        const a = 2 * Math.PI * n / 90, e = add(mul(b.i, cos(a)), b.j, sin(a)), q = ground(add(onPlane(b, b.x, b.y), e, b.l2), add(b.k, e, -b.t2));
        if (!q) continue;
        const s = dot(sub(q, p), side);
        if (s > most) { most = s; north = q; }
        if (s < least) { least = s; south = q; }
    }
    return { duration: 2 * abs(L2) / speed, total: L2 < 0, width: north ? (most - least) * EARTH_RADIUS : 0, sides: north && [placeAt(north), placeAt(south)], alt: asin(Math.max(-1, Math.min(1, dot(up, b.k)))) / DEG, z };
}

/** The path of the middle of the shadow: [{ t, lat, lon, alt (of the sun), duration (s), total, width (km), sides: [left, right] of the way it goes }], every `step` minutes. */
export function centralLine(eclipse, { step = 2 } = {}) {
    const t0 = eclipse.t ?? instant(eclipse).ms, out = [], here = (t) => { const b = besselian(t), p = middle(b); return p && { t, ...placeAt(p), ...crossingAt(b, p) }; };
    const ends = crossings((x) => (middle(besselian(x)) ? 1 : -1), t0 - 3.5 * HOUR, t0 + 3.5 * HOUR, 10 * MINUTE, 200).map((c) => c.t);
    if (ends.length < 2) return out;
    // At its ends the shadow slides off the Earth faster than anything: a second before that it is still 100 km away. So to some milliseconds.
    const edge = (inside, outside) => { while (abs(outside - inside) > 4) { const m = (inside + outside) / 2; if (middle(besselian(m))) inside = m; else outside = m; } return inside; };
    const a = edge(ends[0] + 1000, ends[0] - 1000), b = edge(ends[1] - 1000, ends[1] + 1000), n = Math.ceil((b - a) / (step * MINUTE));
    for (let i = 0; i <= n; i++) { const p = here(a + (b - a) * i / n); if (p) out.push(p); }
    return out;
}

/**
 * What a place sees of an eclipse of the sun: { type: 'total' | 'annular' | 'partial' | 'none', magnitude, obscuration (0 to 1), max, start, end, innerStart, innerEnd, duration (s of
 * the total or annular part), altitude and azimuth (of the sun at the greatest), visible }. With the sun below the horizon for a part of it, `visible` has { from, to, best,
 * magnitude } of what is above it, or is null.
 */
export function solarAt(eclipse, where) {
    const place = placeOf(where), t0 = eclipse.t ?? instant(eclipse).ms, p = mul(observer(place, 0, { turning: false }), 1 / EARTH_RADIUS), at = (t) => shadowAt(besselian(t), p);
    const size = (t) => -magnitudeOf(at(t));
    // The greatest at the place comes up to some hours from the greatest of all.
    let rough = t0, best = Infinity;
    for (let t = t0 - 4 * HOUR; t <= t0 + 4 * HOUR; t += 10 * MINUTE) { const s = size(t); if (s < best) { best = s; rough = t; } }
    const max = lowest(size, rough - 12 * MINUTE, rough + 12 * MINUTE, 200), s = at(max), magnitude = magnitudeOf(s), none = { type: 'none', magnitude: 0, obscuration: 0, max: null, start: null, end: null, innerStart: null, innerEnd: null, duration: 0, altitude: null, azimuth: null, visible: null };
    if (magnitude <= 0) return none;
    const outer = (t) => { const x = at(t); return x.m - x.L1; }, inner = (t) => { const x = at(t); return x.m - abs(x.L2); };
    const start = root(outer, max - 3 * HOUR, max), end = root(outer, max, max + 3 * HOUR), full = s.m < abs(s.L2), innerStart = full ? root(inner, max - 0.3 * HOUR, max) : null, innerEnd = full ? root(inner, max, max + 0.3 * HOUR) : null;
    const obscured = (x) => covered((x.L1 - x.L2) / (x.L1 + x.L2), 2 * x.m / (x.L1 + x.L2)), sun = observe('sun', place, max), alt = (t) => observe('sun', place, t).alt - SUNRISE;
    const cuts = crossings(alt, start, end, 5 * MINUTE).map((c) => c.t), edges = [start, ...cuts, end], parts = [];
    for (let i = 1; i < edges.length; i++) if (alt((edges[i - 1] + edges[i]) / 2) > 0) parts.push([edges[i - 1], edges[i]]);
    const seen = parts.map(([from, to]) => { const t = Math.max(from, Math.min(to, max)); return { from, to, best: t, magnitude: magnitudeOf(at(t)), obscuration: obscured(at(t)) }; }).sort((a, b) => b.magnitude - a.magnitude)[0] || null;
    if (!seen) return none;
    return { type: full ? (s.L2 < 0 ? 'total' : 'annular') : 'partial', magnitude: full ? (s.L1 - s.L2) / (s.L1 + s.L2) : magnitude, obscuration: obscured(s), max, start, end, innerStart, innerEnd, duration: full ? (innerEnd - innerStart) / 1000 : 0, altitude: sun.alt, azimuth: sun.az, visible: seen };
}

/** How much of the sun's diameter is covered at the most, over the Earth: { lons, lats, values } row by row from the south; 0 where the sun is down or there is no eclipse. */
export function obscurationMap(eclipse, { step = 3 } = {}) {
    const t0 = eclipse.t ?? instant(eclipse).ms, lons = [], lats = [], shadows = [];
    for (let lon = -180; lon <= 180; lon += step) lons.push(lon);
    for (let lat = -90; lat <= 90; lat += step) lats.push(lat);
    for (let t = t0 - 3.6 * HOUR; t <= t0 + 3.6 * HOUR; t += 4 * MINUTE) shadows.push(besselian(t));
    const values = new Float32Array(lons.length * lats.length);
    lats.forEach((lat, r) => lons.forEach((lon, c) => {
        const p = mul(observer({ lat, lon }, 0, { turning: false }), 1 / EARTH_RADIUS), up = unit(p), m = shadows.map((b) => (dot(up, b.k) < -0.01 ? 0 : magnitudeOf(shadowAt(b, p))));
        let k = 0;
        for (let i = 1; i < m.length; i++) if (m[i] > m[k]) k = i;
        let v = m[k];
        // Between the samples it is as high as a parabola through three of them.
        if (k > 0 && k < m.length - 1 && m[k - 1] > 0 && m[k + 1] > 0) { const d = m[k - 1] - 2 * m[k] + m[k + 1]; if (d < 0) v = m[k] - (m[k + 1] - m[k - 1]) ** 2 / (8 * d); }
        values[r * lons.length + c] = Math.max(0, v);
    }));
    return { lons, lats, values };
}

// ---- the Moon in the Earth's shadow ------------------------------------------------------------------------------------------

function lunarShadow(t) {
    const now = instant(t), sun = apparent('sun', now), moon = apparent('moon', now), pm = asin(EARTH_RADIUS / (moon.distance * AU)) / DEG, ps = asin(EARTH_RADIUS / (sun.distance * AU)) / DEG, ss = asin(SUN_RADIUS / (sun.distance * AU)) / DEG, sm = asin(MOON_RADIUS / (moon.distance * AU)) / DEG;
    // The air makes the shadow larger, by a hundredth of the Moon's parallax (Danjon).
    const wide = 1.01 * 0.99834 * pm + ps, off = angleBetween(moon.v, mul(sun.v, -1));
    return { off, umbra: wide - ss, penumbra: wide + ss, sm, pm, north: moon.lat > 0 };
}
/**
 * Eclipses of the Moon between two moments: [{ kind: 'lunar', type: 'total' | 'partial' | 'penumbral', t (greatest), gamma, magnitude (in the umbra), penumbral (magnitude in the
 * penumbra), start, end, partial: [from, to], total: [from, to], saros }]; `partial` and `total` are null when there is none.
 */
export function lunarEclipses(from, to) {
    const out = [], [a, b] = [instant(from).ms, instant(to).ms];
    for (const { t: full } of moonPhases(a - DAY / 4, b + DAY / 4, 'full moon')) {
        if (abs(apparent('moon', full).lat) > 1.8) continue;
        const t = lowest((x) => lunarShadow(x).off, full - 3 * HOUR, full + 3 * HOUR, 500), s = lunarShadow(t), magnitude = (s.umbra + s.sm - s.off) / (2 * s.sm), penumbral = (s.penumbra + s.sm - s.off) / (2 * s.sm);
        if (penumbral <= 0 || t < a || t > b) continue;
        const reach = (f) => [root(f, t - 4 * HOUR, t), root(f, t, t + 4 * HOUR)], [start, end] = reach((x) => { const l = lunarShadow(x); return l.off - l.penumbra - l.sm; });
        out.push({
            kind: 'lunar', type: magnitude >= 1 ? 'total' : magnitude > 0 ? 'partial' : 'penumbral', t, gamma: sin(s.off * DEG) / sin(s.pm * DEG) * (s.north ? 1 : -1), magnitude, penumbral, start, end,
            partial: magnitude > 0 ? reach((x) => { const l = lunarShadow(x); return l.off - l.umbra - l.sm; }) : null, total: magnitude >= 1 ? reach((x) => { const l = lunarShadow(x); return l.off - l.umbra + l.sm; }) : null, saros: saros(t, '2018-07-27T20:20Z', 129),
        });
    }
    return out;
}
/** What a place sees of an eclipse of the Moon: { visible: 'all' | 'part' | 'none', altitude, azimuth (at the greatest), rise, set (within it, or null) }. The whole counts from the partial part on, if there is one. */
export function lunarAt(eclipse, where) {
    const place = placeOf(where), [from, to] = eclipse.partial || [eclipse.start, eclipse.end], alt = (t) => observe('moon', place, t).alt + 0.83, cuts = crossings(alt, from, to, 10 * MINUTE), moon = observe('moon', place, eclipse.t);
    return { visible: cuts.length ? 'part' : alt(eclipse.t) > 0 ? 'all' : 'none', altitude: moon.alt, azimuth: moon.az, rise: cuts.filter((c) => c.up).map((c) => c.t)[0] || null, set: cuts.filter((c) => !c.up).map((c) => c.t)[0] || null };
}
/** The point the sun or the Moon stands above at a moment: { lat, lon }. */
export function below(what, t) { const a = apparent(what, t), now = instant(t), { dpsi, eps } = axis(now.T); return { lat: a.dec, lon: turn(a.ra - meanSidereal(now) - dpsi * cos(eps * DEG)) }; }
