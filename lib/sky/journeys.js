// lib/sky/journeys.js: ways between the planets by patched conics (launch windows, swings past a planet, tours), and many bodies
// that pull on each other.
//
// Patched: near a planet only the planet pulls, between them only the sun, and a planet is a point on its mean orbit. That is
// how a journey is first laid out; burns come out right to some per cent, dates to some days.

import { DAY, DEG, instant } from './time.js';
import { add, angleBetween, cross, dot, mul, norm, sub } from './coords.js';
import { MU, SIZE, bodyOrbit, burnToEscape, hohmann, lambert, muOf, propagate } from './orbits.js';
import { meanOrbit } from './series.js';

const { sqrt, asin } = Math, AU_KM = 149597870.7, G = 9.80665e-3;

/** One leg from a planet at one time to another at another: { t1, t2, days, v1, v2 (about the sun), out, into (km/s against the planet, as vectors), c3 (km²/s²), arrive (km/s) }. */
export function leg(from, to, t1, t2) {
    const a = bodyOrbit(from, t1), b = bodyOrbit(to, t2), days = (instant(t2).ms - instant(t1).ms) / DAY, { v1, v2, angle } = lambert(a.r, b.r, days * 86400, 'sun'), out = sub(v1, a.v), into = sub(v2, b.v);
    return { from, to, t1: instant(t1).ms, t2: instant(t2).ms, days, angle, r1: a.r, r2: b.r, v1, v2, out, into, c3: dot(out, out), arrive: norm(into) };
}
// The burns at both ends, from a low round orbit and into one (or `arrival`: 'pass' none, 'land' none but the air's).
function priced(l, { park = 300, orbit = 300, arrival = 'orbit' }) {
    const leave = burnToEscape(norm(l.out), SIZE[l.from] + park, l.from), stop = arrival === 'orbit' ? burnToEscape(l.arrive, SIZE[l.to] + orbit, l.to) : 0;
    return { ...l, leave, stop, total: leave + stop };
}
/** What each kilogram grows to at the launch: the mass before a burn over that after it, for an engine's specific impulse in seconds. */
export const massRatio = (burn, impulse = 320) => Math.exp(burn / (impulse * G));

const synodic = (a, b) => { const P = (n) => 365.25 * meanOrbit(n, 0).a ** 1.5; return 1 / Math.abs(1 / P(a) - 1 / P(b)); };
const flightDays = (a, b) => hohmann(meanOrbit(a, 0).a * AU_KM, meanOrbit(b, 0).a * AU_KM, 'sun').seconds / 86400;

/** The burns over all days of departure and lengths of flight: { departs (ms), flights (days), values (km/s, row by row by flight; NaN where there is no way), at(i, j) }. */
export function transferMap(from, to, { start, end, shortest, longest, columns = 60, rows = 50, ...options }) {
    const t0 = instant(start).ms, t1 = end === undefined ? t0 + synodic(from, to) * DAY : instant(end).ms, typical = flightDays(from, to), lo = shortest ?? typical * 0.4, hi = longest ?? typical * 1.7;
    const departs = Array.from({ length: columns }, (_, i) => t0 + (t1 - t0) * i / (columns - 1)), flights = Array.from({ length: rows }, (_, j) => lo + (hi - lo) * j / (rows - 1)), values = new Float64Array(columns * rows);
    const price = (t, days) => { try { return priced(leg(from, to, t, t + days * DAY), options).total; } catch (e) { if (e instanceof RangeError) return NaN; throw e; } };
    flights.forEach((d, j) => departs.forEach((t, i) => { values[j * columns + i] = price(t, d); }));
    return { from, to, departs, flights, values, columns, rows, price, at: (i, j) => values[j * columns + i] };
}

/**
 * The good times to leave from one planet for another between two moments: [{ t1, t2, days, c3, leave, stop, total, ... }] by date, the best of each window. `park` and `orbit` are the heights (km) of
 * the round orbits at both ends, `arrival` 'pass' when nothing is spent there.
 */
export function launchWindows(from, to, start, end, options = {}) {
    const t0 = instant(start).ms, t1 = instant(end).ms, columns = Math.max(20, Math.ceil((t1 - t0) / DAY / Math.max(5, synodic(from, to) / 90))), map = transferMap(from, to, { start: t0, end: t1, columns, rows: 44, ...options }), found = [];
    for (let j = 1; j < map.rows - 1; j++) {
        for (let i = 1; i < columns - 1; i++) {
            const v = map.at(i, j);
            let low = Number.isFinite(v);
            for (let k = 0; low && k < 9; k++) if (k !== 4 && map.at(i + k % 3 - 1, j + Math.floor(k / 3) - 1) < v) low = false;
            if (low) found.push(settle((x) => map.price(x[0], x[1]), [map.departs[i], map.flights[j]], [map.departs[1] - map.departs[0], map.flights[1] - map.flights[0]], [0.05 * DAY, 0.05]));
        }
    }
    // Of the lows that belong to one window, the lowest.
    found.sort((a, b) => a.value - b.value);
    const kept = [];
    for (const f of found) if (f.x[0] >= t0 && f.x[0] <= t1 && kept.every((k) => Math.abs(k.x[0] - f.x[0]) > 0.35 * synodic(from, to) * DAY)) kept.push(f);
    return kept.sort((a, b) => a.x[0] - b.x[0]).map(({ x }) => priced(leg(from, to, x[0], x[0] + x[1] * DAY), options));
}
/** Downhill by steps along each axis and the diagonals between two, halved when none helps. */
function settle(f, x, step, tol) {
    let value = f(x);
    for (let k = 0; k < 2000 && step.some((s, i) => s > tol[i]); k++) {
        let best = null;
        for (let i = 0; i < x.length; i++) {
            for (const s of [1, -1]) {
                for (const [j, u] of [[-1, 0], ...x.flatMap((_, n) => (n > i ? [[n, 1], [n, -1]] : []))]) { const y = x.slice(); y[i] += s * step[i]; if (j >= 0) y[j] += u * step[j]; const v = f(y); if (v < (best ? best.value : value)) best = { x: y, value: v }; }
            }
        }
        if (best) ({ x, value } = best); else step = step.map((s) => s / 2);
    }
    return { x, value };
}

/**
 * Past a planet: coming with one speed against it and to leave with another (vectors, km/s): { turn (degrees), periapsis, altitude (km), burn (km/s at the nearest point),
 * ok (above `lowest` km) }. The burn makes up for a difference in speed; without one the turn alone is the planet's gift.
 */
export function flyby(into, out, body, { lowest = 200 } = {}) {
    const m = muOf(body), a = norm(into), b = norm(out), turned = angleBetween(into, out), half = (v, q) => asin(1 / (1 + q * v * v / m)) / DEG;
    // The nearer it goes the more it is turned.
    let lo = 1e-3, hi = 1e10;
    for (let i = 0; i < 200 && hi / lo > 1 + 1e-13; i++) { const q = sqrt(lo * hi); if (half(a, q) + half(b, q) > turned) lo = q; else hi = q; }
    const q = sqrt(lo * hi), speed = (v) => sqrt(v * v + 2 * m / q);
    return { body, turn: turned, periapsis: q, altitude: q - SIZE[body], burn: Math.abs(speed(a) - speed(b)), ok: q >= SIZE[body] + lowest };
}
/** The most a planet can turn something that passes at a height (km) with a speed far out (km/s), in degrees, and what that changes of its speed about the sun at the most. */
export function mostTurn(vinf, body, height = 200) { const s = 1 / (1 + (SIZE[body] + height) * vinf * vinf / muOf(body)); return { turn: 2 * asin(s) / DEG, change: 2 * vinf * s }; }

/**
 * A tour: planets by name and when each is passed: { legs, flybys, leave, stop, total (km/s), days, ok, problems }. With `search` (days) the times are moved, starting with steps so large, to where the burns
 * are least; the first may be held with `hold: true`. `penalty` is km/s for each planet radius that a flyby would be too low.
 */
export function tour(planets, times, { search = 0, hold = false, lowest = 200, penalty = 20, ...options } = {}) {
    if (planets.length !== times.length || planets.length < 2) throw new RangeError('sky: a tour has as many times as planets');
    const make = (ts) => {
        const legs = planets.slice(1).map((p, k) => leg(planets[k], p, ts[k], ts[k + 1])), flybys = legs.slice(1).map((l, k) => flyby(legs[k].into, l.out, planets[k + 1], { lowest }));
        const { leave } = priced(legs[0], options), { stop } = priced(legs[legs.length - 1], options), burns = flybys.reduce((s, f) => s + f.burn, 0);
        return { planets, legs, flybys, leave, stop, total: leave + stop + burns, days: (ts[ts.length - 1] - ts[0]) / DAY };
    };
    const cost = (ts) => { try { const r = make(ts); return r.total + r.flybys.reduce((s, f) => s + (f.ok ? 0 : penalty * Math.max(0, SIZE[f.body] + lowest - f.periapsis) / SIZE[f.body]), 0); } catch (e) { if (e instanceof RangeError) return Infinity; throw e; } };
    let ts = times.map((t) => instant(t).ms);
    if (search > 0) {
        const first = hold ? ts[0] : null, full = (x) => (hold ? [first, ...x] : x), x = hold ? ts.slice(1) : ts;
        ts = full(settle((y) => cost(full(y)), x, x.map(() => search * DAY), x.map(() => 0.02 * DAY)).x);
    }
    const r = make(ts), problems = r.flybys.filter((f) => !f.ok).map((f) => `The way past ${f.body} would go ${Math.round(f.altitude)} km from its surface, below ${lowest} km`);
    return { ...r, times: ts, ok: !problems.length, problems };
}

// ---- many bodies ---------------------------------------------------------------------------------------------------------------------------

/**
 * Bodies that pull on each other: [{ name, mu, r, v }], km and km/s; `mu` 0 for a craft. { bodies, time, step(n), run(seconds, { every }), energy, momentum, spin }.
 * Forest and Ruth's step of the fourth order, which keeps the energy from running away over any number of rounds; `dt` in seconds is best below a fiftieth of the shortest round.
 */
export function nbody(bodies, { dt }) {
    if (!(dt > 0)) throw new RangeError('sky: nbody needs a step in seconds');
    const list = bodies.map((b) => ({ ...b, mu: muOrZero(b.mu ?? b.name) })), n = list.length, r = Float64Array.from(list.flatMap((b) => b.r)), v = Float64Array.from(list.flatMap((b) => b.v)), mus = list.map((b) => b.mu);
    const th = 1 / (2 - Math.cbrt(2)), C = [th / 2, (1 - th) / 2, (1 - th) / 2, th / 2], D = [th, 1 - 2 * th, th];
    const drift = (h) => { for (let i = 0; i < 3 * n; i++) r[i] += h * v[i]; };
    const kick = (h) => {
        for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
                if (!mus[i] && !mus[j]) continue;
                const x = r[3 * j] - r[3 * i], y = r[3 * j + 1] - r[3 * i + 1], z = r[3 * j + 2] - r[3 * i + 2], d2 = x * x + y * y + z * z, k = h / (d2 * sqrt(d2)), a = k * mus[j], b = k * mus[i];
                v[3 * i] += a * x; v[3 * i + 1] += a * y; v[3 * i + 2] += a * z; v[3 * j] -= b * x; v[3 * j + 1] -= b * y; v[3 * j + 2] -= b * z;
            }
        }
    };
    const at = (i) => ({ name: list[i].name, mu: mus[i], r: [r[3 * i], r[3 * i + 1], r[3 * i + 2]], v: [v[3 * i], v[3 * i + 1], v[3 * i + 2]] });
    const sim = {
        time: 0,
        get bodies() { return list.map((_, i) => at(i)); },
        body: (name) => at(list.findIndex((b) => b.name === name)),
        step(count = 1, h = dt) { for (let k = 0; k < count; k++) { for (let s = 0; s < 4; s++) { drift(C[s] * h); if (s < 3) kick(D[s] * h); } sim.time += h; } return sim; },
        /** On by so many seconds; with `every`, the states each so many seconds: [{ time, bodies }]. */
        run(seconds, { every = 0 } = {}) {
            const out = every ? [{ time: sim.time, bodies: sim.bodies }] : [], parts = every ? Math.max(1, Math.round(seconds / every)) : 1;
            for (let p = 0; p < parts; p++) { const steps = Math.max(1, Math.ceil(Math.abs(seconds / parts) / dt - 1e-9)); sim.step(steps, seconds / parts / steps); if (every) out.push({ time: sim.time, bodies: sim.bodies }); }
            return every ? out : sim;
        },
        // Each by mu in place of mass: the same but for the constant of gravitation.
        get energy() {
            let e = 0;
            for (let i = 0; i < n; i++) { e += mus[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2) / 2; for (let j = i + 1; j < n; j++) e -= mus[i] * mus[j] / Math.hypot(r[3 * j] - r[3 * i], r[3 * j + 1] - r[3 * i + 1], r[3 * j + 2] - r[3 * i + 2]); }
            return e;
        },
        get momentum() { return sim.bodies.reduce((s, b) => add(s, b.v, b.mu), [0, 0, 0]); },
        get spin() { return sim.bodies.reduce((s, b) => add(s, cross(b.r, b.v), b.mu), [0, 0, 0]); },
    };
    return sim;
}
const muOrZero = (m) => (typeof m === 'number' ? m : m in MU ? MU[m] : 0);

/** The sun and planets at a moment for `nbody`, about their common centre, on the ecliptic of 2000. The Earth is taken with the Moon. */
export function solarSystem(t, names = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']) {
    const all = [{ name: 'sun', mu: MU.sun, r: [0, 0, 0], v: [0, 0, 0] }, ...names.map((name) => ({ name, mu: name === 'earth' ? MU.earth + MU.moon : MU[name], ...bodyOrbit(name, t) }))], mass = all.reduce((s, b) => s + b.mu, 0);
    const mean = (k) => mul(all.reduce((s, b) => add(s, b[k], b.mu), [0, 0, 0]), 1 / mass), r = mean('r'), v = mean('v');
    return all.map((b) => ({ ...b, r: sub(b.r, r), v: sub(b.v, v) }));
}

/** The way of a leg between its two planets: `count` places in km on the ecliptic of 2000. */
export const wayOf = (l, count = 60) => Array.from({ length: count }, (_, i) => propagate({ r: l.r1, v: l.v1 }, l.days * 86400 * i / (count - 1), 'sun').r);
