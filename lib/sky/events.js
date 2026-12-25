// lib/sky/events.js: when things happen: rising and setting, twilight, phases, seasons, meetings, oppositions.
// Moments are milliseconds as Date has them; every search is of a smooth function whose crossings and turns are looked for.

import { CENTURY, DAY, DEG, J2000, dayStart, fromTT, instant, julianDay, meanSidereal, turn, wrap } from './time.js';
import { angleBetween, axis, placeOf } from './coords.js';
import { RADII, apparent, bodyOf, look, observe } from './bodies.js';
import { moonAngles } from './series.js';

const HOUR = DAY / 24, MINUTE = HOUR / 60;

// ---- searching --------------------------------------------------------------------------------------------------------------

/** Where f crosses 0 between a and b, which it does with different signs there (regula falsi, Illinois). */
export function root(f, a, b, tol = 50, fa = f(a), fb = f(b)) {
    if (fa === 0) return a;
    if (fb === 0) return b;
    if (fa * fb > 0) throw new RangeError('sky: no crossing between the two');
    for (let i = 0; i < 80 && Math.abs(b - a) > tol; i++) {
        const c = i % 8 === 7 ? (a + b) / 2 : b - fb * (b - a) / (fb - fa), fc = f(c);
        if (fc === 0) return c;
        if (fc * fb < 0) { a = b; fa = fb; } else fa /= 2;
        const near = Math.abs(c - b) < tol / 4;
        b = c; fb = fc;
        if (near && i > 3) break;
    }
    return b;
}
/** Where f is lowest between a and b, in which it goes down and then up. */
export function lowest(f, a, b, tol = 1000) {
    const g = (Math.sqrt(5) - 1) / 2;
    let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    while (b - a > tol) { if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } }
    return (a + b) / 2;
}
/** All crossings of 0 between two moments, f looked at every `step`: [{ t, up }]. Two within one step are found where f turns between. */
export function crossings(f, from, to, step, tol = 50) {
    const out = [], n = Math.max(1, Math.ceil((to - from) / step)), at = (i) => from + (to - from) * i / n, v = Array.from({ length: n + 1 }, (_, i) => f(at(i)));
    const cross = (a, b, fa, fb) => { if (fa * fb < 0 || (fa === 0 && fb !== 0)) out.push({ t: root(f, a, b, tol, fa, fb), up: fb > fa }); };
    for (let i = 0; i < n; i++) {
        const [fa, fb] = [v[i], v[i + 1]];
        // A turn towards 0 in this step that both ends are on one side of.
        if (fa * fb > 0 && i > 0 && i < n - 1) {
            const s = Math.sign(fa);
            if ((v[i - 1] - fa) * s > 0 && (v[i + 2] - fb) * s > 0 && Math.min(Math.abs(fa), Math.abs(fb)) < 2 * Math.max(Math.abs(v[i - 1] - fa), Math.abs(v[i + 2] - fb))) { const m = lowest((t) => f(t) * s, at(i), at(i + 1), tol), fm = f(m); if (fm * s < 0) { cross(at(i), m, fa, fm); cross(m, at(i + 1), fm, fb); continue; } }
        }
        cross(at(i), at(i + 1), fa, fb);
    }
    return out;
}
/** All places between two moments where f is lowest (or with `high` highest) among its neighbours: [{ t, value }]. */
export function turns(f, from, to, step, { high = false, tol = 1000 } = {}) {
    const s = high ? -1 : 1, g = (t) => s * f(t), n = Math.max(2, Math.ceil((to - from) / step)), at = (i) => from + (to - from) * i / n, v = Array.from({ length: n + 1 }, (_, i) => g(at(i))), out = [];
    for (let i = 1; i < n; i++) if (v[i] <= v[i - 1] && v[i] < v[i + 1]) { const t = lowest(g, at(i - 1), at(i + 1), tol); out.push({ t, value: f(t) }); }
    return out;
}
const span = (from, to) => { const a = instant(from).ms, b = instant(to).ms; if (!(b > a)) throw new RangeError('sky: the end is before the start'); return [a, b]; };

// ---- days at a place ------------------------------------------------------------------------------------------------------------

/** How far below the horizon the horizon seems to be from `height` metres above what is round about, in degrees. */
export const dip = (height) => 1.76 * Math.sqrt(Math.max(0, height)) / 60;

/** The altitude (without air) at which a body's upper edge comes up to the horizon. `eye`: metres above the land round about. */
export function horizonFor(what, t, eye = 0) {
    const { kind } = bodyOf(what), edge = kind === 'sun' || kind === 'moon' ? RADII[kind] / apparent(what, t).distance / 3600 : 0;
    return -34 / 60 - edge - dip(eye);
}

/**
 * When a body rises, stands highest and sets between two moments: { rise: [ms], set: [ms], transit: [{ t, alt }], up }. `up` says whether it was up at the
 * start. Rising is of the upper edge, with 34' of bending by the air; mountains are not known here.
 */
export function risings(what, where, from, to, { eye = 0, level } = {}) {
    const place = placeOf(where), [a, b] = span(from, to), body = bodyOf(what), h0 = level ?? horizonFor(body, (a + b) / 2, eye), f = (t) => observe(body, place, t).alt - h0;
    const all = crossings(f, a, b, 20 * MINUTE), hour = (t) => observe(body, place, t).hour;
    const transit = [];
    const n = Math.ceil((b - a) / (2 * HOUR));
    let last = hour(a);
    for (let i = 1; i <= n; i++) { const t0 = a + (b - a) * (i - 1) / n, t1 = a + (b - a) * i / n, h = hour(t1); if (last < 0 && h >= 0 && h - last < 90) { const t = root(hour, t0, t1, 50, last, h); transit.push({ t, alt: observe(body, place, t).alt }); } last = h; }
    return { rise: all.filter((c) => c.up).map((c) => c.t), set: all.filter((c) => !c.up).map((c) => c.t), transit, up: f(a) > 0 };
}

export const TWILIGHT = { civil: -6, nautical: -12, astronomical: -18 };
/**
 * A day at a place, '2026-08-12' or any moment of it: { from, to, sunrise, noon, sunset, dawn: { civil, nautical, astronomical }, dusk: { ... }, light (hours of sun),
 * moonrise, moonset, moon }. What does not happen that day is null, and `always` is 'up' or 'down' when the sun does not cross the horizon.
 */
export function dayAt(where, day, { eye = 0 } = {}) {
    const place = placeOf(where), from = dayStart(place, day), to = dayStart(place, from + 1.5 * DAY), sun = risings('sun', place, from, to, { eye }), moon = risings('moon', place, from, to, { eye }), first = (a) => (a.length ? a[0] : null);
    const alt = (t) => observe('sun', place, t).alt, dawn = {}, dusk = {};
    for (const [name, h] of Object.entries(TWILIGHT)) { const c = crossings((t) => alt(t) - h, from, to, 20 * MINUTE); dawn[name] = first(c.filter((x) => x.up).map((x) => x.t)); dusk[name] = first(c.filter((x) => !x.up).map((x) => x.t).reverse()); }
    let light = 0, up = sun.up, since = from;
    for (const c of [...sun.rise.map((t) => ({ t, up: true })), ...sun.set.map((t) => ({ t, up: false }))].sort((x, y) => x.t - y.t)) { if (!c.up && up) light += c.t - since; since = c.t; up = c.up; }
    if (up) light += to - since;
    const noon = sun.transit[0] || null, never = !sun.rise.length && !sun.set.length;
    return { from, to, sunrise: first(sun.rise), noon: noon && noon.t, height: noon && noon.alt, sunset: sun.set.length ? sun.set[sun.set.length - 1] : null, dawn, dusk, light: light / HOUR, always: never ? (sun.up ? 'up' : 'down') : null, moonrise: first(moon.rise), moonset: first(moon.set), moon: look('moon', (from + to) / 2) };
}

/** Clock time by the sun less that by an even clock, in minutes: +16 in early November, -14 in February. */
export function equationOfTime(t) {
    // The mean sun runs along the equator, a day's turn in a day.
    const now = instant(t), { ra } = apparent('sun', now), { dpsi, eps } = axis(now.T), greenwich = meanSidereal(now) + dpsi * Math.cos(eps * DEG), sundial = wrap(greenwich - ra + 180), even = wrap((now.ut1 - 0.5) * 360);
    return turn(sundial - even) * 4;
}

// ---- the year and the month ----------------------------------------------------------------------------------------------------

export const SEASONS = ['march equinox', 'june solstice', 'september equinox', 'december solstice'];
/** The four turns of a year: [{ name, t }]. */
export function seasons(year) {
    return SEASONS.map((name, k) => {
        const guess = fromTT(julianDay(year, 3 * k + 3, 21, { julian: false })).ms, f = (t) => turn(apparent('sun', t).lon - 90 * k);
        // Long ago the calendar's date is far off: a first step by the sun's own place.
        const near = guess - f(guess) / 360 * 365.2422 * DAY;
        return { name, t: root(f, near - 4 * DAY, near + 4 * DAY) };
    });
}

export const PHASES = ['new moon', 'first quarter', 'full moon', 'last quarter'];
const ahead = (t) => { const now = instant(t); return wrap(apparent('moon', now).lon - apparent('sun', now).lon); };
/** The Moon's principal phases between two moments: [{ name, phase (0 to 3), t }]; `only` one of PHASES. */
export function moonPhases(from, to, only) {
    const [a, b] = span(from, to), out = [], rate = 445267.1114034 / CENTURY;
    if (only !== undefined && !PHASES.includes(only)) throw new RangeError(`sky: '${only}' is no phase; there are ${PHASES.join(', ')}`);
    const start = instant(a).T, first = Math.floor((445267.1114034 * start + 297.8501921) / 90) - 1;
    for (let k = first; ; k++) {
        const phase = wrap(k, 4), mean = (k * 90 - 297.8501921) / rate + J2000, guess = fromTT(mean).ms;
        if (guess > b + 2 * DAY) break;
        if (only && PHASES[phase] !== only) continue;
        const t = root((x) => turn(ahead(x) - 90 * phase), guess - 1.5 * DAY, guess + 1.5 * DAY);
        if (t >= a && t <= b) out.push({ name: PHASES[phase], phase, t });
    }
    return out;
}
const SHAPES = ['new', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full', 'waning gibbous', 'last quarter', 'waning crescent'];
/** The Moon at a moment: { angle (0 new, 180 full), lit, name, age (days since the mean new moon) }. */
export function moonPhase(t) {
    const angle = ahead(t), quarter = Math.round(angle / 90), exact = Math.abs(angle - 90 * quarter) < 6.5, k = exact ? (quarter % 4) * 2 : Math.floor(angle / 90) * 2 + 1;
    return { angle, lit: look('moon', t).lit, name: SHAPES[k], age: angle / 360 * 29.530588 };
}
/** When the Moon is nearest and furthest: [{ name: 'perigee' | 'apogee', t, distance (km) }]. */
export function moonDistances(from, to) {
    const [a, b] = span(from, to), f = (t) => apparent('moon', t).distance * 149597870.7;
    return [...turns(f, a, b, 2 * DAY).map((x) => ({ name: 'perigee', t: x.t, distance: x.value })), ...turns(f, a, b, 2 * DAY, { high: true }).map((x) => ({ name: 'apogee', t: x.t, distance: x.value }))].sort((x, y) => x.t - y.t);
}

// ---- meetings -----------------------------------------------------------------------------------------------------------------------

const stepFor = (...bodies) => (bodies.includes('moon') ? 0.4 : bodies.some((b) => b === 'mercury' || b === 'venus') ? 2 : 4) * DAY;
/** When two bodies stand nearest together, no further than `within` degrees: [{ t, separation }]. Seen from the Earth's centre, or from `place`. */
export function meetings(a, b, from, to, { within = 5, place } = {}) {
    const [t0, t1] = span(from, to), A = bodyOf(a), B = bodyOf(b), see = (x, t) => (place ? observe(x, place, t) : apparent(x, t)).v, f = (t) => { const now = instant(t); return angleBetween(see(A, now), see(B, now)); };
    return turns(f, t0, t1, stepFor(A.name, B.name)).filter((x) => x.value <= within).map(({ t, value }) => ({ t, separation: value }));
}
/** When two bodies have the same longitude along the ecliptic (conjunction), or one `apart` degrees ahead of the other. */
export function alignments(a, b, from, to, apart = 0) {
    const [t0, t1] = span(from, to), A = bodyOf(a), B = bodyOf(b), f = (t) => { const now = instant(t); return turn(apparent(A, now).lon - apparent(B, now).lon - apart); };
    return crossings((t) => { const x = f(t); return Math.sin(x * DEG / 2) * 100; }, t0, t1, stepFor(A.name, B.name)).map(({ t }) => t).filter((t) => Math.abs(f(t)) < 1);
}
/** A planet's appearances: [{ name: 'opposition' | 'conjunction' | 'greatest elongation east' | ..., t, elongation }] between two moments. */
export function configurations(planet, from, to) {
    const body = bodyOf(planet), [t0, t1] = span(from, to), out = [];
    if (body.name === 'mercury' || body.name === 'venus') {
        const f = (t) => look(body, t).elongation;
        for (const { t, value } of turns((x) => Math.abs(f(x)), t0, t1, 2 * DAY, { high: true })) if (Math.abs(value) > 15) out.push({ name: `greatest elongation ${f(t) > 0 ? 'east' : 'west'}`, t, elongation: Math.abs(value) });
        for (const t of alignments(body, 'sun', t0, t1)) out.push({ name: apparent(body, t).distance < apparent('sun', t).distance ? 'inferior conjunction' : 'superior conjunction', t, elongation: Math.abs(f(t)) });
    } else {
        for (const t of alignments(body, 'sun', t0, t1)) out.push({ name: 'conjunction', t, elongation: Math.abs(look(body, t).elongation) });
        for (const t of alignments(body, 'sun', t0, t1, 180)) out.push({ name: 'opposition', t, elongation: Math.abs(look(body, t).elongation) });
    }
    return out.sort((x, y) => x.t - y.t);
}

/**
 * Mercury or Venus going across the sun: [{ t (greatest), separation (arcseconds, from the sun's centre), start, end, duration (hours) }], from the Earth's centre;
 * `start` and `end` are when the planet's disc touches the sun's from outside.
 */
export function transits(planet, from, to) {
    const body = bodyOf(planet);
    if (body.name !== 'mercury' && body.name !== 'venus') throw new RangeError('sky: only Mercury and Venus pass before the sun');
    const out = [];
    for (const { name, t } of configurations(body, from, to)) {
        if (name !== 'inferior conjunction') continue;
        const f = (x) => angleBetween(apparent(body, x).v, apparent('sun', x).v) * 3600, best = lowest(f, t - 0.6 * DAY, t + 0.6 * DAY), separation = f(best);
        const touch = (x) => f(x) - RADII.sun / apparent('sun', x).distance - RADII[body.name] / apparent(body, x).distance;
        if (touch(best) >= 0) continue;
        const start = root(touch, best - 0.5 * DAY, best), end = root(touch, best, best + 0.5 * DAY);
        out.push({ t: best, separation, start, end, duration: (end - start) / HOUR });
    }
    return out;
}

/** When the Moon crosses the ecliptic: [{ t, up (to the north), lon, mean }], `mean` the longitude of its mean ascending node. */
export const moonNodes = (from, to) => { const [a, b] = span(from, to); return crossings((t) => apparent('moon', t).lat, a, b, 2 * DAY).map(({ t, up }) => ({ t, up, lon: apparent('moon', t).lon, mean: moonAngles(instant(t).T).node })); };
