// When things happen: seasons, phases, rising and setting, oppositions, transits and eclipses that are well known.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { separation } from '/lib/sky/coords.js';
import { DAY, clock, fromTT, instant, julianDay } from '/lib/sky/time.js';
import { apparent, look, observe } from '/lib/sky/bodies.js';
import { alignments, configurations, crossings, dayAt, equationOfTime, lowest, meetings, moonDistances, moonNodes, moonPhase, moonPhases, risings, root, seasons, transits, turns } from '/lib/sky/events.js';
import { below, centralLine, lunarAt, lunarEclipses, obscurationMap, shadowOutline, solarAt, solarEclipses } from '/lib/sky/eclipses.js';

const MIN = 60000, ms = (s) => Date.parse(s), iso = (t) => new Date(t).toISOString();
const at = (t, when, minutes, what = '') => check(Math.abs(t - ms(when)) <= minutes * MIN, `${what} at ${iso(t)}, not ${when}`);

test('searching', () => {
    near(root(Math.cos, 1, 2, 1e-12), Math.PI / 2, 1e-9);
    near(lowest((x) => (x - 3) ** 2, 0, 10, 1e-6), 3, 1e-5);
    eq(crossings(Math.sin, 0.5, 10, 0.4, 1e-9).map((c) => [Math.round(c.t / Math.PI), c.up]), [[1, false], [2, true], [3, false]]);
    eq(crossings((x) => (x - 2.1) * (x - 2.2), 0, 5, 1, 1e-9).map((c) => c.t.toFixed(2)), ['2.10', '2.20'], 'two in one step');
    eq(turns(Math.cos, 0, 12, 0.5, { tol: 1e-6 }).map((x) => x.t.toFixed(2)), ['3.14', '9.42']);
    throws(() => root(Math.exp, 0, 1), /no crossing/);
});
test('the seasons', () => {
    // Meeus 27.b: 21 June 1962, 21:24:42 TT.
    near(instant(seasons(1962)[1].t).tt, julianDay(1962, 6, 21) + (21 + 24 / 60 + 42 / 3600) / 24, 60 / 86400);
    const known = { 2000: ['03-20T07:35', '06-21T01:48', '09-22T17:28', '12-21T13:37'], 2024: ['03-20T03:06', '06-20T20:51', '09-22T12:44', '12-21T09:21'], 2026: ['03-20T14:46', '06-21T08:25', '09-23T00:05', '12-21T20:50'] };
    for (const [year, all] of Object.entries(known)) seasons(Number(year)).forEach((s, k) => at(s.t, `${year}-${all[k]}Z`, 2, `${s.name} ${year}`));
});
test('phases of the Moon', () => {
    // Meeus 49.a: new moon on 18 February 1977, 3:37:42 TT.
    near(instant(moonPhases('1977-02-10T00:00Z', '1977-02-25T00:00Z', 'new moon')[0].t).tt, julianDay(1977, 2, 18) + (3 + 37 / 60 + 42 / 3600) / 24, 60 / 86400);
    const y = moonPhases('2024-01-01T00:00Z', '2025-01-01T00:00Z');
    eq([y.filter((p) => p.phase === 0).length, y.filter((p) => p.phase === 2).length], [13, 12]);
    at(moonPhases('2000-01-01T00:00Z', '2000-01-20T00:00Z', 'new moon')[0].t, '2000-01-06T18:14Z', 1.5);
    at(y.find((p) => p.name === 'full moon').t, '2024-01-25T17:54Z', 1.5);
    y.slice(1).forEach((p, i) => { check(p.phase === (y[i].phase + 1) % 4, 'in turn'); check(p.t - y[i].t > 6.4 * DAY && p.t - y[i].t < 8.4 * DAY, 'a week apart'); });
    eq([moonPhase('2024-01-25T17:54Z').name, moonPhase('2024-01-14T00:00Z').name, moonPhase('2024-01-30T00:00Z').name], ['full', 'waxing crescent', 'waning gibbous']);
    throws(() => moonPhases(0, DAY, 'blue moon'), /no phase/);
});
test('the Moon near and far, and its nodes', () => {
    // The nearest full moon in decades: 14 November 2016, 356,509 km.
    const near16 = moonDistances('2016-11-05T00:00Z', '2016-11-25T00:00Z').find((x) => x.name === 'perigee');
    at(near16.t, '2016-11-14T11:23Z', 6);
    near(near16.distance, 356509, 15);
    const nodes = moonNodes('2026-01-01T00:00Z', '2027-01-01T00:00Z');
    near(nodes.length, 27, 1);
    for (const n of nodes.filter((x) => x.up)) check(Math.abs(((n.lon - n.mean + 540) % 360) - 180) < 2.2, 'by the mean node');
});
test('the equation of time', () => {
    near(equationOfTime('2026-02-11T12:00Z'), -14.2, 0.15);
    near(equationOfTime('2026-11-03T12:00Z'), 16.4, 0.15);
    for (const d of ['2026-04-15', '2026-06-13', '2026-09-01', '2026-12-25']) near(equationOfTime(`${d}T12:00Z`), 0, 0.5, d);
    // Meeus 28.b: 13 October 1992, 13m 42.6s.
    near(equationOfTime(fromTT(julianDay(1992, 10, 13))), 13.71, 0.03);
});
test('rising and setting', () => {
    const london = { lat: 51.5, lon: -0.13, zone: 'Europe/London' }, york = { lat: 40.7128, lon: -74.006, zone: 'America/New_York' };
    const june = dayAt(london, '2024-06-20'), december = dayAt(york, '2024-12-21');
    at(june.sunrise, '2024-06-20T03:43Z', 1.6, 'London'); at(june.sunset, '2024-06-20T20:21Z', 1.6, 'London');
    at(december.sunrise, '2024-12-21T12:17Z', 1.6, 'New York'); at(december.sunset, '2024-12-21T21:32Z', 1.6, 'New York');
    eq(june.dawn.astronomical, null, 'no full night in London in June');
    check(december.dawn.astronomical < december.dawn.nautical && december.dawn.nautical < december.dawn.civil && december.dawn.civil < december.sunrise, 'dawn in order');
    check(december.dusk.astronomical > december.dusk.nautical && december.dusk.nautical > december.dusk.civil && december.dusk.civil > december.sunset, 'dusk in order');
    near(december.light, 9.25, 0.05);
    near(december.height, 90 - 40.7128 - 23.44, 0.05);
    near((december.noon - december.sunrise) / (december.sunset - december.noon), 1, 0.01);
    // Meeus 15.a: Venus over Boston on 20 March 1988.
    const venus = risings('venus', { lat: 42.3333, lon: -71.0833 }, '1988-03-20T00:00Z', '1988-03-21T00:00Z');
    at(venus.rise[0], '1988-03-20T12:25Z', 1, 'Venus rises'); at(venus.transit[0].t, '1988-03-20T19:41Z', 1, 'Venus highest'); at(venus.set[0], '1988-03-20T02:55Z', 1, 'Venus sets');
    const north = { lat: 69.65, lon: 18.96, zone: 'Europe/Oslo' };
    eq([dayAt(north, '2026-06-21').always, dayAt(north, '2026-12-21').always, dayAt(north, '2026-06-21').light], ['up', 'down', 24]);
    eq(risings('Polaris', london, '2026-01-01T00:00Z', '2026-01-02T00:00Z').up, true);
    check(clock(york, december.sunrise) === '07:17' || clock(york, december.sunrise) === '07:16', clock(york, december.sunrise));
    // From a hill the sun is seen earlier.
    check(dayAt(london, '2024-06-20', { eye: 100 }).sunrise < june.sunrise - 1.5 * MIN, 'from a hill');
});
test('oppositions, elongations, meetings', () => {
    at(configurations('mars', '2003-06-01T00:00Z', '2003-12-01T00:00Z').find((c) => c.name === 'opposition').t, '2003-08-28T17:58Z', 6, 'Mars');
    const [close] = turns((t) => apparent('mars', t).distance, ms('2003-07-01T00:00Z'), ms('2003-11-01T00:00Z'), 5 * DAY);
    at(close.t, '2003-08-27T09:51Z', 40, 'Mars nearest');
    near(close.value, 0.372719, 2e-5);
    at(configurations('jupiter', '2022-06-01T00:00Z', '2022-12-30T00:00Z')[0].t, '2022-09-26T19:33Z', 20, 'Jupiter');
    at(configurations('saturn', '2024-06-01T00:00Z', '2024-12-01T00:00Z')[0].t, '2024-09-08T04:35Z', 25, 'Saturn');
    const venus = configurations('venus', '2020-01-01T00:00Z', '2020-12-31T00:00Z');
    eq(venus.map((c) => c.name), ['greatest elongation east', 'inferior conjunction', 'greatest elongation west']);
    near(venus[0].elongation, 46.1, 0.05);
    // The great conjunction: 21 December 2020, a tenth of a degree.
    const [great] = meetings('jupiter', 'saturn', '2020-11-01T00:00Z', '2021-02-01T00:00Z', { within: 1 });
    at(great.t, '2020-12-21T18:20Z', 60, 'Jupiter and Saturn');
    near(great.separation * 60, 6.1, 0.2);
});
test('Jupiter and Saturn by dated events', () => {
    // At opposition the sun gains a degree a day on them: 25 minutes are about an arcminute of the planet's longitude. Times from memory of almanacs.
    for (const [name, all] of Object.entries({ saturn: ['2020-07-20T22:28Z', '2021-08-02T06:14Z', '2022-08-14T17:10Z', '2023-08-27T08:28Z', '2024-09-08T04:35Z'], jupiter: ['2020-07-14T07:58Z', '2021-08-20T00:28Z', '2022-09-26T19:33Z', '2023-11-03T05:02Z', '2024-12-07T20:58Z'] })) {
        for (const when of all) {
            const [c] = configurations(name, ms(when) - 20 * DAY, ms(when) + 20 * DAY), off = (c.t - ms(when)) / MIN;
            console.log(`    ${name} at opposition ${when}: ${off.toFixed(0)} minutes off`);
            check(Math.abs(off) < 25, `${name} at ${iso(c.t)}, not ${when}`);
        }
    }
    // The Earth went through the plane of Saturn's rings on these days, over thirty years.
    for (const day of ['1995-08-10T21:00Z', '2009-09-04T11:00Z', '2025-03-23T16:00Z']) near(look('saturn', day).rings.tilt, 0, 0.06, `rings on ${day}`);
    // Three meetings in one winter: 1980-81; and in May 2000.
    const met = alignments('jupiter', 'saturn', '1980-06-01T00:00Z', '1981-12-01T00:00Z');
    eq(met.length, 3);
    ['1980-12-31T12:00Z', '1981-03-04T12:00Z', '1981-07-24T12:00Z'].forEach((d, k) => at(met[k], d, 2 * 1440, 'Jupiter with Saturn'));
    at(alignments('jupiter', 'saturn', '2000-03-01T00:00Z', '2000-08-01T00:00Z')[0], '2000-05-28T16:00Z', 1440, 'Jupiter with Saturn');
});
test('transits', () => {
    const v = [...transits('venus', '2004-01-01T00:00Z', '2013-01-01T00:00Z'), ...transits('venus', '1874-01-01T00:00Z', '1883-01-01T00:00Z')];
    eq(v.map((x) => iso(x.t).slice(0, 10)), ['2004-06-08', '2012-06-06', '1874-12-09', '1882-12-06']);
    at(v[0].t, '2004-06-08T08:20Z', 3); near(v[0].separation, 626.9, 4);
    at(v[1].t, '2012-06-06T01:30Z', 3); near(v[1].separation, 554.4, 4);
    near(v[1].duration, 6.67, 0.06);
    const m = transits('mercury', '2016-01-01T00:00Z', '2020-01-01T00:00Z');
    eq(m.length, 2);
    at(m[0].t, '2016-05-09T14:57Z', 3); near(m[0].separation, 318.5, 5);
    at(m[1].t, '2019-11-11T15:20Z', 3); near(m[1].separation, 75.9, 5);
    throws(() => transits('mars', 0, DAY), /only Mercury/);
});
// Greatest eclipse in UT, kind, gamma, size, place, seconds, as published by NASA (Espenak), from memory.
const SUNS = [
    ['1999-08-11T11:03:05Z', 'total', 0.5062, 1.0286, [45.1, 24.3], 143, 145], ['2017-08-21T18:25:32Z', 'total', 0.4367, 1.0306, [37.0, -87.7], 160, 145], ['2023-04-20T04:16:45Z', 'hybrid', -0.3952, 1.0132, [-9.6, 125.8], 76, 129],
    ['2023-10-14T17:59:28Z', 'annular', 0.3753, 0.952, [11.4, -83.1], 317, 134], ['2024-04-08T18:17:16Z', 'total', 0.3431, 1.0566, [25.3, -104.1], 268, 139], ['2026-08-12T17:45:51Z', 'total', 0.8977, 1.0386, [65.2, -25.2], 138, 126], ['2027-08-02T10:06:36Z', 'total', 0.1421, 1.079, [25.5, 33.2], 383, 136],
];
test('eclipses of the sun', () => {
    for (const [when, type, gamma, size, [lat, lon], seconds, saros] of SUNS) {
        const all = solarEclipses(ms(when) - 3 * DAY, ms(when) + 3 * DAY), [e] = all;
        eq([all.length, e.type, e.saros], [1, type, saros], when);
        at(e.t, when, 1, 'greatest');
        near(e.gamma, gamma, 0.0025, `gamma ${when}`);
        near(e.magnitude, size, 0.0015, `size ${when}`);
        check(separation({ lat: e.at.lat, lon: e.at.lon }, { lat, lon }) < 0.6, `${when} at ${e.at.lat}, ${e.at.lon}`);
        near(e.duration, seconds, 4, `duration ${when}`);
    }
    eq(solarEclipses('2025-01-01T00:00Z', '2026-01-01T00:00Z').map((e) => [iso(e.t).slice(0, 10), e.type]), [['2025-03-29', 'partial'], ['2025-09-21', 'partial']]);
    near(solarEclipses('2025-03-20T00:00Z', '2025-04-05T00:00Z')[0].magnitude, 0.938, 0.004);
    // Between 2001 and 2100 there are 224 eclipses of the sun; five years of them hold the right share.
    const some = solarEclipses('2001-01-01T00:00Z', '2006-01-01T00:00Z');
    check(some.length >= 10 && some.length <= 12, `${some.length} in five years`);
});
test('what a place sees of them', () => {
    const [e] = solarEclipses('2024-04-01T00:00Z', '2024-04-20T00:00Z'), dallas = solarAt(e, { lat: 32.7767, lon: -96.797 });
    eq(dallas.type, 'total');
    at(dallas.innerStart, '2024-04-08T18:40:43Z', 0.6, 'Dallas'); at(dallas.innerEnd, '2024-04-08T18:44:33Z', 0.6, 'Dallas');
    at(dallas.start, '2024-04-08T17:23:20Z', 0.8, 'Dallas');
    const york = solarAt(e, { lat: 40.7128, lon: -74.006 });
    eq(york.type, 'partial');
    near(york.obscuration, 0.90, 0.01);
    at(york.max, '2024-04-08T19:25:30Z', 1);
    // In Galway the sun set during it, before the greatest: what is seen ends at sunset and is less.
    const galway = solarAt(e, { lat: 53.27, lon: -9.05 });
    check(galway.visible && galway.visible.from === galway.start && galway.visible.to < galway.max && galway.visible.best === galway.visible.to, 'ends at sunset');
    check(galway.visible.magnitude > 0.05 && galway.visible.magnitude < galway.magnitude - 0.2, `${galway.visible.magnitude} of ${galway.magnitude}`);
    // The path left the Earth at sunset, south-west of Ireland.
    const last = centralLine(e, { step: 10 }).pop();
    check(separation(last, { lat: 47.6, lon: -19.8 }) < 1, `the path ends at ${last.lat}, ${last.lon}`);
    eq(solarAt(e, { lat: -33.9, lon: 18.4 }).type, 'none');
    // On the middle of the path it is total, as long as the path says; past its edge it is not.
    const path = centralLine(e, { step: 10 }), p = path[Math.floor(path.length / 2)], mid = solarAt(e, p);
    near(mid.duration, p.duration, 1.5);
    near(p.width, 197.5, 6);
    const [a, b] = p.sides, out = (k) => ({ lat: p.lat + (a.lat - p.lat) * k, lon: p.lon + (a.lon - p.lon) * k });
    eq([solarAt(e, out(0.9)).type, solarAt(e, out(1.1)).type], ['total', 'partial']);
    near(separation(a, b) * 111.2, p.width, 4);
    check(path.every((x, i) => !i || x.t > path[i - 1].t) && path[0].alt < 3 && path[path.length - 1].alt < 3, 'from sunrise to sunset');
    // The map agrees with the places.
    const map = obscurationMap(e, { step: 10 }), value = (lat, lon) => map.values[map.lats.indexOf(lat) * map.lons.length + map.lons.indexOf(lon)];
    near(value(40, -90), solarAt(e, { lat: 40, lon: -90 }).magnitude, 0.02);
    eq(value(-30, 20), 0);
    check(shadowOutline(e.t).filter(Boolean).length > 30 && shadowOutline(e.t, { inner: true }).every(Boolean), 'the shadow on the ground');
});
// Greatest eclipse in UT, magnitude, minutes of totality, row.
const MOONS = [['2015-09-28T02:47:07Z', 1.2764, 72, 137], ['2018-07-27T20:21:44Z', 1.6087, 103, 129], ['2019-01-21T05:12:14Z', 1.1953, 62, 134], ['2022-11-08T10:59:11Z', 1.3589, 85, 136], ['2025-03-14T06:58:43Z', 1.1784, 65, 123], ['2025-09-07T18:11:43Z', 1.3619, 82, 128]];
test('eclipses of the Moon', () => {
    for (const [when, magnitude, minutes, saros] of MOONS) {
        const [e] = lunarEclipses(ms(when) - 3 * DAY, ms(when) + 3 * DAY);
        eq([e.type, e.saros], ['total', saros], when);
        at(e.t, when, 1);
        near(e.magnitude, magnitude, 0.006, when);
        near((e.total[1] - e.total[0]) / MIN, minutes, 1.2, when);
        check(e.start < e.partial[0] && e.partial[0] < e.total[0] && e.total[1] < e.partial[1] && e.partial[1] < e.end, 'in order');
    }
    eq(lunarEclipses('2020-01-01T00:00Z', '2021-01-01T00:00Z').map((e) => e.type), ['penumbral', 'penumbral', 'penumbral', 'penumbral']);
    const [e] = lunarEclipses('2025-03-10T00:00Z', '2025-03-20T00:00Z');
    eq([lunarAt(e, { lat: 40, lon: -100 }).visible, lunarAt(e, { lat: 20, lon: 80 }).visible], ['all', 'none']);
    const under = below('moon', e.t);
    check(observe('moon', under, e.t).alt > 89.5 && lunarAt(e, under).visible === 'all', 'overhead below the Moon');
});
test('old eclipses fall on their days', () => {
    // The eclipse of Thales, 28 May 585 BC.
    const t = fromTT(julianDay(-584, 5, 28.6)).ms, [e] = solarEclipses(t - 2 * DAY, t + 2 * DAY);
    eq(e.type, 'total');
    near(instant(e.t).ut1, julianDay(-584, 5, 28.6), 0.1);
    check(solarAt(e, { lat: 39, lon: 34 }).magnitude > 0.9, 'large over Asia Minor');
});
done('sky events');
