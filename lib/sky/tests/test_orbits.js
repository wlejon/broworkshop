// Orbits: elements and vectors, Lambert, burns, launch windows, planets passed, many bodies, satellites and their passes.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { AU, add, angleBetween, cross, dot, mul, norm, sub } from '/lib/sky/coords.js';
import { DAY, instant } from '/lib/sky/time.js';
import { MU, SIZE, biElliptic, bodyOrbit, burnToEscape, circularSpeed, elementsOf, escapeSpeed, hohmann, lambert, meanAnomaly, periodOf, planeChange, propagate, statesOf, trueAnomaly } from '/lib/sky/orbits.js';
import { flyby, launchWindows, leg, massRatio, mostTurn, nbody, solarSystem, tour, transferMap, wayOf } from '/lib/sky/journeys.js';
import { J2, groundTrack, passes, readTle, satellite, satelliteAt, satelliteState, sunSynchronous } from '/lib/sky/satellites.js';

const same = (a, b, eps, what) => check(norm(sub(a, b)) <= eps * Math.max(1, norm(b)), `${what}: ${a} and ${b}`), iso = (t) => new Date(t).toISOString().slice(0, 10);
const SHAPES = [{ a: 7000, e: 0.01, i: 51.6, node: 40, peri: 80, nu: 200 }, { a: 26600, e: 0.74, i: 63.4, node: 300, peri: 270, nu: 100 }, { p: 14000, e: 1, i: 20, node: 10, peri: 30, nu: 60 }, { a: -20000, e: 1.6, i: 120, node: 200, peri: 10, nu: -70 }, { a: 42164, e: 0.2, i: 0, node: 0, peri: 50, nu: 10 }];

test('elements to vectors and back, any shape', () => {
    for (const s of SHAPES) {
        const v = statesOf(s), e = elementsOf(v);
        for (const k of ['e', 'i', 'node', 'peri']) near(e[k], s[k], 1e-6, `${k} of e = ${s.e}`);
        near(e.nu, (s.nu + 360) % 360, 1e-6);
        same(statesOf(e).r, v.r, 1e-9, 'there and back');
        near(e.energy, dot(v.v, v.v) / 2 - MU.earth / norm(v.r), 1e-12);
    }
    // Curtis, example 4.3.
    const c = elementsOf({ r: [-6045, -3490, 2500], v: [-3.457, 6.618, 2.533] }, 398600);
    near(c.i, 153.2, 0.06); near(c.node, 255.3, 0.06); near(c.e, 0.1712, 1e-4); near(c.peri, 20.07, 0.02); near(c.nu, 28.45, 0.02);
    throws(() => elementsOf({ r: [7000, 0, 0], v: [1, 0, 0] }), /straight down/);
    throws(() => statesOf({ e: 0.1 }), /needs a/);
});
test('anomalies there and back', () => {
    for (const e of [0, 0.1, 0.5, 0.9, 0.99, 1.2, 3]) for (const nu of [-100, -20, 5, 90]) if (1 + e * Math.cos(nu * Math.PI / 180) > 0.05) near(((trueAnomaly(meanAnomaly(nu, e), e) - nu + 540) % 360) - 180, 0, 1e-7, `e ${e}, nu ${nu}`);
});
test('an orbit in time keeps what it should', () => {
    for (const s of SHAPES) {
        const a = statesOf(s), h = cross(a.r, a.v);
        for (const dt of [60, 3000, -5000, 20000]) {
            const b = propagate(a, dt);
            same(cross(b.r, b.v), h, 1e-9, `spin, e = ${s.e}, ${dt} s`);
            near(dot(b.v, b.v) / 2 - MU.earth / norm(b.r), dot(a.v, a.v) / 2 - MU.earth / norm(a.r), 1e-8, 'energy');
            same(propagate(b, -dt).r, a.r, 1e-7, 'and back');
            // Kepler's equation says the same.
            if (s.e < 1) { const e0 = elementsOf(a), M = e0.M + dt / e0.period * 360; same(statesOf({ ...s, nu: undefined, M }).r, b.r, 1e-7, `Kepler, ${dt} s`); }
        }
    }
    const round = statesOf(SHAPES[1]), T = elementsOf(round).period;
    same(propagate(round, T).r, round.r, 1e-7, 'one round');
    same(propagate(round, 1000 * T + 60).r, propagate(round, 60).r, 1e-5, 'a thousand rounds');
    near(T / 3600, 11.99, 0.02);
});
test('Lambert finds the orbit that is there', () => {
    // Curtis, example 5.2.
    const l = lambert([5000, 10000, 2100], [-14600, 2500, 7000], 3600, 398600);
    same(l.v1, [-5.9925, 1.9254, 3.2456], 2e-4, 'v1'); same(l.v2, [-3.3125, -4.1966, -0.38529], 2e-4, 'v2');
    for (const s of SHAPES) {
        const a = statesOf(s);
        for (const dt of [900, 4000]) {
            const b = propagate(a, dt);
            if (s.e < 1 && dt > elementsOf(a).period) continue;
            const w = lambert(a.r, b.r, dt, 'earth', { normal: cross(a.r, a.v) });
            same(w.v1, a.v, 1e-6, `e = ${s.e}, ${dt} s`); same(w.v2, b.v, 1e-6, `e = ${s.e}, ${dt} s`);
        }
    }
    throws(() => lambert([7000, 0, 0], [-8000, 0, 0], 3000), /in line/);
});
test('burns', () => {
    // From 300 km to where satellites stand still: 2.42 and 1.47 km/s, 5.3 hours.
    const h = hohmann(6678.137, 42164);
    near(h.burns[0], 2.426, 0.005); near(h.burns[1], 1.467, 0.005); near(h.seconds / 3600, 5.27, 0.02);
    // The two agree with vis viva at its ends, and going back costs the same.
    near(hohmann(42164, 6678.137).total, h.total, 1e-9);
    check(!biElliptic(7000, 42000, 300000).better && biElliptic(7000, 7000 * 16, 7000 * 200).better, 'three burns pay only far out');
    near(circularSpeed(6678.137), 7.726, 1e-3); near(escapeSpeed(6378.137), 11.18, 0.005); near(burnToEscape(0, 6678.137), 7.726 * (Math.SQRT2 - 1), 1e-3);
    near(planeChange(7.7, 60), 7.7, 1e-9);
    near(periodOf(42164.17) / 3600, 23.934, 1e-3); near(massRatio(0), 1, 1e-12);
    near(hohmann(AU, 1.523679 * AU, 'sun').seconds / 86400, 258.9, 0.3);
});
test('launch windows to Mars and Venus', () => {
    // Those that were used: autumn 2022 to early 2027.
    const w = launchWindows('earth', 'mars', '2020-04-01T00:00Z', '2025-03-01T00:00Z');
    check(w.length === 3, `${w.length} windows: ${w.map((x) => iso(x.t1))}`);
    for (const [k, [a, b]] of [['2020-07-01', '2020-08-15'], ['2022-08-01', '2022-10-15'], ['2024-09-05', '2024-11-01']].entries()) check(iso(w[k].t1) >= a && iso(w[k].t1) <= b, `leaves on ${iso(w[k].t1)}`);
    for (const x of w) check(x.c3 > 7 && x.c3 < 22 && x.days > 150 && x.days < 420 && x.leave > 3.5 && x.leave < 4.2, `c3 ${x.c3}, ${x.days} days`);
    const one = w[0], better = transferMap('earth', 'mars', { start: one.t1 - 30 * DAY, end: one.t1 + 30 * DAY, columns: 13, rows: 13, shortest: one.days - 40, longest: one.days + 40 });
    check(better.values.every((v) => !(v < one.total - 1e-3)), 'nothing better near it');
    // The way begins and ends at the planets.
    const way = wayOf(one, 20);
    same(way[0], bodyOrbit('earth', one.t1).r, 1e-9, 'from the Earth'); same(way[19], bodyOrbit('mars', one.t2).r, 1e-6, 'to Mars');
});
test('past a planet', () => {
    // Made from a passage that is known: turned by 2 asin(1 / e).
    const vinf = 8, q = 9000, e = 1 + q * vinf * vinf / MU.venus, turnBy = 2 * Math.asin(1 / e), f = flyby([vinf, 0, 0], [vinf * Math.cos(turnBy), vinf * Math.sin(turnBy), 0], 'venus');
    near(f.periapsis, q, 0.1); near(f.burn, 0, 1e-9); check(f.ok, 'above the ground');
    check(!flyby([8, 0, 0], [-8, 0.1, 0], 'mars').ok, 'Mars cannot turn it back');
    check(mostTurn(10, 'jupiter').turn > 130 && mostTurn(10, 'mars').turn < 25, 'Jupiter turns more than Mars');
    // Voyager 2's planets on the days it passed them: free swings, but for the coarseness of the planets' places.
    const v = tour(['earth', 'jupiter', 'saturn'], ['1977-08-20T00:00Z', '1979-07-09T00:00Z', '1981-08-26T00:00Z'], { arrival: 'pass' });
    check(v.flybys[0].burn < 0.6 && v.flybys[0].ok && v.flybys[0].altitude > 3e5, `burn ${v.flybys[0].burn}, ${v.flybys[0].altitude} km`);
    const found = tour(['earth', 'jupiter', 'saturn'], ['1977-08-20T00:00Z', '1979-07-09T00:00Z', '1981-08-26T00:00Z'], { arrival: 'pass', search: 20 });
    check(found.total <= v.total + 1e-9 && found.flybys[0].burn < 0.3, `burn ${found.flybys[0].burn} after the search`);
    throws(() => tour(['earth', 'mars'], ['2020-01-01T00:00Z']), /as many times/);
    check(leg('earth', 'venus', '2023-06-01T00:00Z', '2023-11-01T00:00Z').c3 > 0, 'a leg');
});
test('many bodies keep their energy', () => {
    // Two bodies go as Kepler has it.
    const s = statesOf({ a: 10000, e: 0.3, i: 30, nu: 0 }), two = nbody([{ name: 'earth', r: [0, 0, 0], v: [0, 0, 0] }, { name: 'craft', mu: 0, ...s }], { dt: 20 });
    two.run(30000);
    same(two.body('craft').r, propagate(s, 30000).r, 1e-5, 'craft');
    // The sun and its planets for forty years.
    const sim = nbody(solarSystem('2000-01-01T12:00Z', ['earth', 'mars', 'jupiter', 'saturn']), { dt: 3 * 86400 }), e0 = sim.energy, spin = sim.spin, about = (n) => { const b = sim.body(n), sun = sim.body('sun'); return sub(b.r, sun.r); };
    near(norm(sim.momentum) / (MU.sun * 0.01), 0, 1e-6);
    sim.run(40 * 365.25 * 86400);
    near(sim.energy / e0, 1, 1e-8); same(mul(sim.spin, 1 / norm(spin)), mul(spin, 1 / norm(spin)), 1e-9, 'spin');
    // Started from a mean orbit, without what Saturn has done to it by then, it is some tenths of a degree off after so long.
    const off = angleBetween(about('jupiter'), bodyOrbit('jupiter', instant('2000-01-01T12:00Z').ms + 40 * 365.25 * DAY).r);
    check(off < 1.5, `Jupiter is ${off} degrees from where its elements say`);
    // Backwards it comes home.
    const home = nbody(solarSystem('2000-01-01T12:00Z', ['earth', 'jupiter']), { dt: 86400 * 2 }), r0 = home.body('earth').r;
    home.run(86400 * 800); home.run(-86400 * 800);
    same(home.body('earth').r, r0, 1e-9, 'back again');
    eq(sim.run(86400 * 10, { every: 86400 }).length, 11);
});
test('a satellite drifts as its bulge pulls', () => {
    // The even drift against the pull itself, added up step by step over twenty rounds.
    const s = satellite({ altitude: 700, i: 50, epoch: '2026-01-01T00:00Z' }), { a } = s, R = SIZE.earth, start = statesOf({ a, i: 50 });
    const pull = (r) => { const d = norm(r), k = 1.5 * J2 * MU.earth * R * R / d ** 5, z = 5 * r[2] * r[2] / (d * d); return add(mul(r, -MU.earth / d ** 3), [k * r[0] * (z - 1), k * r[1] * (z - 1), k * r[2] * (z - 3)]); };
    let { r, v } = start, seconds = 0;
    const dt = 5, end = 20 * elementsOf(start).period;
    for (; seconds < end; seconds += dt) { v = add(v, pull(r), dt / 2); r = add(r, v, dt); v = add(v, pull(r), dt / 2); }
    const h = cross(r, v), node = Math.atan2(h[0], -h[1]) * 180 / Math.PI;
    near(node, s.rates.node * seconds / 86400, 0.02 * Math.abs(s.rates.node * seconds / 86400) + 0.01, 'the node');
    near(satellite({ altitude: 420, i: 51.6 }).rates.node, -5, 0.1);
    near(satellite({ perigee: 500, apogee: 39800, i: 63.435 }).rates.peri, 0, 1e-3, 'held at 63.4 degrees');
    near(sunSynchronous(800).i, 98.6, 0.05); near(sunSynchronous(800).period, 100.9, 0.1);
    near(satellite({ altitude: 800, i: sunSynchronous(800).i }).rates.node, 360 / 365.2422, 1e-9);
    throws(() => sunSynchronous(7000), /too high/);
    throws(() => satellite({ perigee: -50, apogee: 300 }), /into the Earth/);
});
const ISS = `ISS (ZARYA)
1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927
2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537`;
test('elements as they are given out, and passes', () => {
    const s = readTle(ISS), at = satelliteAt(s, s.epoch);
    eq([s.name, iso(s.epoch)], ['ISS (ZARYA)', '2008-09-20']);
    near(s.a - 6378.137, 347, 8); near(s.rates.M / 360, 15.72125391, 1e-7);
    check(at.height > 335 && at.height < 375 && at.speed > 7.6 && at.speed < 7.75, `${at.height} km, ${at.speed} km/s`);
    throws(() => readTle(ISS.replace('51.6416', '51.6417')), /does not add up/);
    const place = { lat: 48.2, lon: 16.4 }, all = passes(s, place, s.epoch, s.epoch + 3 * DAY, { above: 10 });
    check(all.length >= 9 && all.length <= 16, `${all.length} passes in three days`);
    for (const p of all) { check(p.rise < p.top && p.top < p.set && p.set - p.rise < 12 * 60000 && p.alt >= 10 && p.alt <= 90, 'a pass'); if (p.seen) check(p.seen[0] >= p.rise && p.seen[1] <= p.set, 'seen within it'); }
    check(groundTrack(s, s.epoch, s.epoch + DAY).every((p) => Math.abs(p.lat) < 51.9), 'no further north than its tilt');
    // Started over a place it is over it, and passes through the zenith.
    const o = satellite({ altitude: 500, i: 70, over: { lat: 48, lon: 16 }, epoch: '2026-06-01T00:00Z' }), here = satelliteAt(o, '2026-06-01T00:00Z');
    near(here.lat, 48, 0.25); near(here.lon, 16, 0.01);
    check(satelliteAt(o, '2026-06-01T00:01Z').lat > here.lat && passes(o, { lat: here.lat, lon: 16 }, '2026-05-31T23:45Z', '2026-06-01T00:15Z')[0].alt > 88, 'overhead');
    // One that stands still.
    const g = satellite({ a: 42166.2, i: 0, over: { lat: 0, lon: 19 }, epoch: '2026-06-01T00:00Z' });
    near(satelliteAt(g, '2026-06-03T07:00Z').lon, 19, 0.1);
    check(norm(satelliteState(g, '2026-06-02T00:00Z').r) > 42000, 'far out');
    eq(passes(g, place, '2026-06-01T00:00Z', '2026-06-02T00:00Z'), []);
});
done('sky orbits');
