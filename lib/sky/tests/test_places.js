// Clocks, frames, and where things are: against worked examples (Meeus, "Astronomical Algorithms") and against each other.
//
// Run: bash scripts/validate.sh --tests lib/sky
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { AU, add, angleBetween, axis, compass, cross, degText, dot, fromAngles, fromGalactic, fromHorizontal, fromJ2000, galactic, geodetic, horizontal, meanObliquity, norm, observer, precess, raText, refraction, separation, toAngles, toJ2000, unit } from '/lib/sky/coords.js';
import { DAY, calendarDate, clock, dayStart, deltaT, fromTT, instant, julianDay, leapSeconds, meanSidereal, turn, zoneOffset } from '/lib/sky/time.js';
import { PLANETS, SERIES, byElements, bySeries, moonSeries } from '/lib/sky/series.js';
import { apparent, galilean, heliocentric, look, observe, zodiac } from '/lib/sky/bodies.js';
import { CONSTELLATIONS, STARS, findConstellation, findStar, milkiness, milkyWay, starColor, starTitle } from '/lib/sky/stars.js';

const century = (y, m, d) => (julianDay(y, m, d) - 2451545) / 36525, tdb = (y, m, d) => fromTT(julianDay(y, m, d));

test('Julian days and calendars', () => {
    near(julianDay(1957, 10, 4.81), 2436116.31, 1e-6);
    near(julianDay(333, 1, 27.5), 1842713, 1e-6);
    near(julianDay(-4712, 1, 1.5), 0, 1e-6);
    near(julianDay(2000, 1, 1.5), 2451545, 1e-9);
    for (const [y, m, d] of [[1957, 10, 4.81], [333, 1, 27.5], [-584, 5, 28.63], [1582, 10, 15], [1582, 10, 4], [2100, 2, 28]]) { const [a, b, c] = calendarDate(julianDay(y, m, d)); eq([a, b], [y, m]); near(c, d, 1e-5); }
});
test('clocks: leap seconds, delta T, and back again', () => {
    eq([leapSeconds(Date.UTC(1999, 5, 1)), leapSeconds(Date.UTC(2020, 0, 1)), leapSeconds(Date.UTC(1960, 0, 1))], [32, 37, null]);
    // The pieces of the model meet, and its known values.
    for (const y of [-500, 500, 1600, 1700, 1800, 1860, 1900, 1920, 1941, 1961, 1986, 2005, 2025, 2050, 2150]) check(Math.abs(deltaT(y + 1e-6) - deltaT(y - 1e-6)) < Math.max(1.1, 0.002 * deltaT(y)), `a step at ${y}`);
    near(deltaT(0), 10583.6, 0.1);
    near(deltaT(1900), -2.8, 0.3);
    near(deltaT(2000), 63.86, 0.1);
    for (const t of ['0100-03-01T00:00Z', '1650-01-01T00:00Z', '1990-06-01T12:00Z', '2026-08-12T17:45Z', '2060-01-01T00:00Z']) { const a = instant(t); near(fromTT(a.tt).ms, a.ms, 300, t); }
    // UT1 is kept within a second of civil time.
    for (let y = 1972; y < 2028; y += 1.3) { const ms = Date.UTC(2000, 0, 1) + (y - 2000) * 365.25 * DAY, a = instant(ms); check(Math.abs(a.ut1 - (ms / DAY + 2440587.5)) * 86400 < 1.1, `UT1 in ${y}`); }
    throws(() => instant('yesterday'), /no moment/);
});
test('sidereal time and the axis', () => {
    // Meeus 12.a and 22.a: 10 April 1987.
    near(meanSidereal('1987-04-10T00:00:00Z') / 15, 13 + 10 / 60 + 46.3668 / 3600, 0.6 / 3600);
    const { dpsi, deps, eps } = axis(century(1987, 4, 10));
    near(dpsi * 3600, -3.788, 0.03);
    near(deps * 3600, 9.443, 0.03);
    near(eps, 23 + 26 / 60 + 36.85 / 3600, 0.05 / 3600);
    near(meanObliquity(0), 23.439279, 1e-6);
});
test('precession, there and back', () => {
    // Meeus 21.b: theta Persei carried to 13 November 2028, its motion counted.
    const [ra, dec] = toAngles(precess(fromAngles(41.054063, 49.22775), 0.2886705));
    near(ra, 41.547214, 3e-4);
    near(dec, 49.348483, 3e-4);
    const v = fromAngles(123, -45);
    for (const T of [-10, -1, 0.3, 5]) near(angleBetween(toJ2000(fromJ2000(v, T), T), v), 0, 1e-9);
    // The pole of today is near Polaris, and of 2700 BC near Thuban.
    const thuban = findStar('Thuban');
    check(toAngles(precess(fromAngles(thuban.ra, thuban.dec), -47))[1] > 89, 'Thuban by the pole');
});
test('frames keep angles and give back what they took', () => {
    const place = { lat: 59.9, lon: 10.7 }, t = '2026-03-03T19:00Z', a = fromAngles(80, 20), b = fromAngles(95, -5);
    const A = horizontal(a, place, t), B = horizontal(b, place, t);
    near(separation(A, B), angleBetween(a, b), 1e-9);
    near(angleBetween(fromHorizontal(A, place, t), a), 0, 1e-9);
    // The pole stands as high as the latitude, in the north.
    const pole = horizontal([0, 0, 1], place, t);
    near(pole.alt, 59.9, 1e-9);
    near(turn(pole.az), 0, 1e-6);
    for (const [ra, dec] of [[10, 41], [266.4, -28.9], [200, 60]]) { const { l, b: lat } = galactic({ ra, dec }), back = fromGalactic(l, lat); near(separation(back, { ra, dec }), 0, 1e-9); }
    const centre = galactic({ ra: 266.405, dec: -28.936 });
    near(turn(centre.l), 0, 0.01);
    near(centre.b, 0, 0.01);
    eq([compass(0), compass(100), compass(350, { short: true }), compass(225)], ['north', 'east', 'N', 'south-west']);
    eq([raText(198.378121), degText(-7.783817), degText(12.5, { seconds: false })], ['13h 13m 31s', '\u22127° 47′ 02″', '12° 30′']);
});
test('a place on the Earth, and the air', () => {
    for (const [lat, lon, height] of [[0, 0, 0], [59.9, 10.7, 120], [-45, 170, 2500], [89, -30, 0]]) { const g = geodetic(observer({ lat, lon, height }, 0, { turning: false })); near(g.lat, lat, 1e-8); near(g.lon, lon, 1e-8); near(g.height, height, 0.01); }
    near(norm(observer({ lat: 90, lon: 0 }, 0)), 6356.752, 1e-3);
    near(refraction(0) * 60, 29, 1);
    near(refraction(45) * 60, 1.01, 0.03);
    check(refraction(90) < 0.001 && refraction(-5) === 0, 'none overhead or far below');
});
test('the sun and the Moon by worked examples', () => {
    // Meeus 25.b: 13 October 1992.
    const sun = apparent('sun', tdb(1992, 10, 13));
    near(sun.lon, 199.906061, 4e-4);
    near(sun.ra, 198.378121, 4e-4);
    near(sun.dec, -7.783817, 4e-4);
    near(sun.distance, 0.99760775, 3e-6);
    // Meeus 47.a: 12 April 1992.
    const m = moonSeries(century(1992, 4, 12));
    near(m.lon, 133.162655, 2e-5);
    near(m.lat, -3.229126, 2e-5);
    near(m.r, 368409.7, 0.2);
    const seen = apparent('moon', tdb(1992, 4, 12));
    near(seen.ra, 134.68847, 3e-4);
    near(seen.dec, 13.768368, 3e-4);
    // Meeus 32.a: Venus on 20 December 1992.
    const v = bySeries('venus', century(1992, 12, 20));
    near(v.lon, 26.11428, 3e-4);
    near(v.lat, -2.6207, 3e-4);
    near(v.r, 0.724603, 3e-6);
    const venus = apparent('venus', tdb(1992, 12, 20));
    near(venus.ra, 316.17291, 6e-4);
    near(venus.dec, -18.88801, 6e-4);
});
const byEq = ([x, y, z]) => { const e = axis(0).mean * Math.PI / 180; return [x, y * Math.cos(e) - z * Math.sin(e), y * Math.sin(e) + z * Math.cos(e)]; };
test('two theories of the planets agree', () => {
    // The elements are fits to 1800-2050 whose own error is given (from memory) as 15" to 40" for the inner planets, and 400" for Jupiter and 600" for Saturn in
    // longitude alone, as they leave out what these two do to each other. So this only catches coarse slips of the outer two; what holds their series to an arcminute is
    // test_events, 'Jupiter and Saturn by dated events'. The Earth is here against the middle of Earth and Moon, 6" more.
    const most = { mercury: 35, venus: 35, earth: 30, mars: 50, jupiter: 450, saturn: 800 };
    for (const name of SERIES) {
        let worst = 0, when = 0;
        for (let y = 1905; y < 2050; y += 3.7) {
            const T = (y - 2000) / 100, a = heliocentric(name, T), e = axis(T).mean, eq0 = precess(byEq(byElements(name, T)), T), b = [eq0[0], eq0[1] * Math.cos(e * Math.PI / 180) + eq0[2] * Math.sin(e * Math.PI / 180), eq0[2] * Math.cos(e * Math.PI / 180) - eq0[1] * Math.sin(e * Math.PI / 180)];
            const off = angleBetween(a, b) * 3600;
            if (off > worst) { worst = off; when = y; }
            check(Math.abs(norm(a) / norm(b) - 1) < 0.004, `${name} in ${y}: ${norm(a)} au and ${norm(b)} au`);
        }
        check(worst < most[name], `${name}: ${worst.toFixed(0)}" apart`);
        console.log(`    ${name}: at most ${worst.toFixed(0)}" apart, in ${when.toFixed(0)}`);
    }
});
test('planets go by Kepler: equal areas, about the sun', () => {
    for (const name of [...SERIES, 'uranus', 'neptune']) {
        const area = (T) => { const h = 1e-5; return norm(cross(heliocentric(name, T), add(heliocentric(name, T + h), heliocentric(name, T - h), -1))); }, a = area(0.1), b = area(0.13);
        near(a / b, 1, name === 'earth' ? 3e-3 : 6e-3, name);
    }
});
test('from a place: the Moon near enough to shift', () => {
    const t = '2026-05-10T04:00Z', far = apparent('moon', t), here = observe('moon', { lat: 40, lon: -75 }, t);
    check(separation(far, here) > 0.2 && separation(far, here) < 1.05, 'parallax');
    near(here.distance * AU, norm(here.v) * AU, 1e-6);
    check(here.seen >= here.alt, 'the air lifts');
    // Overhead at the point below it, it is nearer by the Earth's radius.
    const day = instant(t), up = { lat: far.dec, lon: turn(far.ra - observe('moon', { lat: 0, lon: 0 }, day).ra - observe('moon', { lat: 0, lon: 0 }, day).hour) }, over = observe('moon', up, t);
    check(over.alt > 89.5, `the Moon stands at ${over.alt}`);
    near((far.distance - over.distance) * AU, 6370, 15);
});
test('how they look', () => {
    // Known to almanacs: Venus at its brightest, Jupiter and Mars at opposition, a full and a new Moon.
    const venus = look('venus', '2023-07-07T00:00Z').magnitude;
    check(venus < -4.3 && venus > -4.8, `Venus ${venus}`);
    near(look('jupiter', '2022-09-26T20:00Z').magnitude, -2.9, 0.15);
    near(look('mars', '2003-08-28T18:00Z').magnitude, -2.9, 0.15);
    near(look('mars', '2003-08-28T18:00Z').diameter, 25.1, 0.2);
    near(look('sun', '2026-01-03T17:00Z').diameter / 60, 32.53, 0.03);
    check(look('moon', '2024-01-25T17:54Z').lit > 0.995 && look('moon', '2024-04-08T18:21Z').lit < 0.001, 'full and new');
    // Saturn's rings were seen edge on in March 2025 and opened widest in October 2017.
    check(Math.abs(look('saturn', '2025-03-23T16:00Z').rings.tilt) < 0.4, `rings ${look('saturn', '2025-03-23T16:00Z').rings.tilt}`);
    near(look('saturn', '2017-10-16T00:00Z').rings.tilt, 27, 0.3);
    eq([zodiac(apparent('sun', '2026-12-10T00:00Z'), '2026-12-10T00:00Z'), zodiac(apparent('sun', '2026-04-05T00:00Z'), '2026-04-05T00:00Z')], ['Ophiuchus', 'Pisces']);
});
test('Jupiter\'s moons by the worked example', () => {
    // Meeus 44.a: 16 December 1992.
    const m = galilean(tdb(1992, 12, 16));
    [[-3.44, 0.21], [7.44, 0.25], [1.24, 0.65], [7.08, 1.10]].forEach(([x, y], k) => { near(m[k].x, x, 0.03, m[k].name); near(m[k].y, y, 0.03, m[k].name); });
    // Laplace: Io, Europa and Ganymede never line up on one side; Io goes round in 1.769 days.
    const t0 = Date.UTC(2026, 0, 1);
    let passes = 0;
    for (let i = 0, last = galilean(t0)[0].x; i < 177; i++) { const x = galilean(t0 + (i + 1) * 0.1 * DAY)[0].x; if (last < 0 && x >= 0) passes++; last = x; }
    near(passes, 10, 1);
});
test('stars from memory hold together', () => {
    check(STARS.length > 300, `${STARS.length} stars`);
    eq(new Set(STARS.map((s) => s.id)).size, STARS.length, 'no letter twice');
    for (const s of STARS) check(s.ra >= 0 && s.ra < 360 && Math.abs(s.dec) < 90 && s.mag > -2 && s.mag < 6.1 && s.bv > -0.5 && s.bv < 2.6, `${s.id} ${JSON.stringify(s)}`);
    // The stars of a figure are neighbours: a wrong hour or sign would show.
    for (const c of CONSTELLATIONS) for (const [a, b] of c.lines) { const d = separation(a, b); check(d > 0.05 && d < 27, `${a.id} to ${b.id}: ${d.toFixed(1)} degrees`); }
    for (const c of CONSTELLATIONS) for (const s of c.stars) check(separation(s, c.at) < 55, `${s.id} is far from its own`);
    // Distances that everybody knows from the sky.
    for (const [a, b, d] of [['Dubhe', 'Merak', 5.4], ['Betelgeuse', 'Rigel', 18.6], ['Castor', 'Pollux', 4.5], ['Vega', 'Altair', 34.2], ['Vega', 'Deneb', 23.8], ['Acrux', 'Gacrux', 6.0], ['Rigil Kentaurus', 'Hadar', 4.4], ['Mintaka', 'Alnitak', 2.7], ['Sirius', 'Procyon', 25.7], ['Alkaid', 'Dubhe', 25.7]]) near(separation(findStar(a), findStar(b)), d, 0.25, `${a} to ${b}`);
    eq(STARS.slice(0, 5).map((s) => s.name), ['Sirius', 'Canopus', 'Rigil Kentaurus', 'Arcturus', 'Vega']);
    eq([findStar('Alpha Lyrae').name, findStar('β Per').name, findStar('no such'), starTitle(findStar('γ Cas')), findConstellation('orion').code], ['Vega', 'Algol', undefined, 'γ Cassiopeiae', 'Ori']);
    // Stars near the ecliptic have the longitudes that mark the zodiac.
    for (const [name, lon] of [['Regulus', 149.8], ['Spica', 203.8], ['Antares', 249.8], ['Aldebaran', 69.8]]) near(apparent(name, '2000-01-01T12:00Z').lon, lon, 0.1, name);
    check(/^rgb/.test(starColor(1.5)), 'a colour');
});
test('the Milky Way lies where it should', () => {
    const at = (name) => { const { l, b } = galactic(findStar(name)); return milkiness(l, b); };
    check(at('Deneb') > 0.2 && at('Shaula') > 0.2 && at('Acrux') > 0.2, 'through Cygnus, Scorpius and Crux');
    check(at('Regulus') === 0 && at('Fomalhaut') === 0 && at('Arcturus') === 0, 'and not through Leo');
    eq(milkyWay().levels.length, 3);
});
test('clocks at a place', () => {
    const oslo = { lat: 59.9, lon: 10.7, zone: 'Europe/Oslo' };
    eq([zoneOffset(oslo, '2026-07-01T00:00Z'), zoneOffset(oslo, '2026-01-01T00:00Z'), zoneOffset({ lon: -74 }, 0), zoneOffset({ lon: 0, zone: 5.5 }, 0)], [2, 1, -5, 5.5]);
    eq(new Date(dayStart(oslo, '2026-07-01')).toISOString(), '2026-06-30T22:00:00.000Z');
    eq(new Date(dayStart(oslo, '2026-03-30')).toISOString(), '2026-03-29T22:00:00.000Z');
    eq(clock(oslo, '2026-07-01T10:29:40Z'), '12:30');
    near(dot(unit([3, 4, 0]), [1, 0, 0]), 0.6, 1e-15);
    eq(PLANETS.length, 7);
});
done('sky places');
