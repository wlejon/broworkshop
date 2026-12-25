// Comets against the days they were nearest, ways among the stars, and a year's events as a calendar.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { DAY, FAINT, KINDS, STARS, almanac, calendarText, cometAt, darkness, findComet, findStar, readComet, separation, townNamed, wayAmong } from '/lib/sky/index.js';

const OSLO = townNamed('Oslo'), days = (t, when) => (t - Date.parse(when)) / DAY;
/** The day on which a comet was nearest to the Earth, and how near. */
function nearest(c, around) { let best = null; for (let t = Date.parse(around) - 40 * DAY; t < Date.parse(around) + 40 * DAY; t += DAY / 8) { const { distance } = cometAt(c, t); if (!best || distance < best.distance) best = { t, distance }; } return best; }

test('comets were nearest when they were', () => {
    for (const [name, day, au] of [['Halley', '1986-04-11T00:00Z', 0.42], ['Hale-Bopp', '1997-03-22T12:00Z', 1.315], ['NEOWISE', '2020-07-23T00:00Z', 0.692], ['Tsuchinshan-ATLAS', '2024-10-12T15:00Z', 0.472]]) {
        const c = findComet(name, day), n = nearest(c, day);
        check(Math.abs(days(n.t, day)) < 1, `${name} on ${new Date(n.t).toISOString()}`); near(n.distance, au, 0.012, name);
        const p = cometAt(c, day); check(p.magnitude > -2 && p.magnitude < 6, `${name}: ${p.magnitude}`);
        // The tail is further from the sun than the head.
        const sunward = cometAt(c, Date.parse(day)); check(separation(sunward, sunward.tail) > 0.2, 'a tail');
    }
    eq(findComet('comet Halley', '2060-01-01T00:00Z').at[0], 2061); eq(findComet("Halley's comet", '1990-01-01T00:00Z').at[0], 1986); eq(findComet('Vega'), undefined);
    const line = '0001P         1986 02  9.4590  0.587104  0.967277  111.8657   58.8601  162.2422  19860219   5.5  4.0  1P/Halley                                               MPC 10634', r = readComet(line);
    eq([r.name, r.q, r.e, r.i, r.node, r.peri, r.at, r.H], ['1P/Halley', 0.587104, 0.967277, 162.2422, 58.8601, 111.8657, [1986, 2, 9.459], 5.5]);
    throws(() => readComet('a bright one'), /no line/);
});
test('Mars goes back among the stars about its opposition', () => {
    // On 2027-02-19: its right ascension falls there, and grows before and after.
    const way = wayAmong('mars', '2026-11-01T00:00Z', '2027-06-01T00:00Z'), by = (when) => { const i = way.findIndex((p) => p.t >= Date.parse(when)); return way[i + 1].ra - way[i].ra; };
    check(by('2026-11-20T00:00Z') > 0 && by('2027-02-19T00:00Z') < 0 && by('2027-05-01T00:00Z') > 0, 'forth, back and forth');
    check(wayAmong('NEOWISE', '2020-07-01T00:00Z', '2020-08-01T00:00Z').every((p) => p.magnitude !== undefined), 'a comet');
    throws(() => wayAmong('mars', '2027-01-01T00:00Z', '2026-01-01T00:00Z'), /before the start/);
});
test('the dark lane', () => { check(darkness(24, 4) > 0.95 && darkness(354, 1.5) > 0.95, 'in the Eagle and in Scorpius'); eq([darkness(180, 0), darkness(24, -10)], [0, 0]); });
test('fainter stars stand among their own', () => {
    // Each within its figure's reach, none on top of a brighter one of the list but the close pairs that are known.
    for (const s of FAINT) { const near = Math.min(...STARS.filter((x) => x.con === s.con).map((x) => separation(x, s))); check(near < 16 && s.mag > 3.4 && s.mag < 6, `${s.id}: ${near.toFixed(1)} degrees from the next, ${s.mag}`); }
    eq(findStar('Alcor').id, '80UMa'); check(separation(findStar('Alcor'), findStar('Mizar')) < 0.25, 'the rider beside Mizar');
    for (const n of ['Celaeno', 'Taygeta', 'Sterope', 'Pleione']) check(separation(findStar(n), findStar('Alcyone')) < 1, `${n} in the Pleiades`);
});
test('a year over Oslo', () => {
    const year = almanac(OSLO, '2026-01-01T00:00Z', '2027-01-01T00:00Z'), of = (k) => year.filter((e) => e.kind === k);
    eq(KINDS.filter((k) => !of(k).length), []);
    check(of('moon').length >= 49 && of('moon').length <= 50, `${of('moon').length} phases`); eq(of('season').length, 4); eq(of('meteors').length, 9);
    check(year.every((e, i) => !i || e.t >= year[i - 1].t) && year.every((e) => !/NaN|undefined|null/.test(e.title + e.text)), 'by time, and whole');
    const suns = of('eclipse').filter((e) => e.what === 'sun'); eq(suns.length, 1); check(/^Partial/.test(suns[0].title) && Math.abs(days(suns[0].t, '2026-08-12T17:55Z')) < 0.03, suns[0].text);
    check(of('planet').some((e) => e.what === 'jupiter' && Math.abs(days(e.t, '2026-01-10T08:40Z')) < 0.1), 'Jupiter opposite the Sun');
    // Venus and Jupiter in June.
    check(of('meeting').some((e) => e.what.join() === 'venus,jupiter' && Math.abs(days(e.t, '2026-06-09T20:00Z')) < 1.5), of('meeting').map((e) => e.title).join('; '));
    // In parts it is the same.
    const parts = ['2026-01-01', '2026-05-07', '2026-09-20', '2027-01-01'].map((d) => `${d}T00:00Z`), pieces = [0, 1, 2].flatMap((i) => almanac(OSLO, parts[i], parts[i + 1]));
    eq(pieces.map((e) => e.title), year.map((e) => e.title));
    const ics = calendarText(year, OSLO, { remind: 60 }), read = bro.calendar.open(ics);
    eq(read.events.length, year.length); eq(new Set(read.events.map((e) => e.uid)).size, year.length, 'each its own name');
    throws(() => almanac(OSLO, 0, DAY, { kinds: ['storms'] }), /no events/);
});
done('sky almanac');
