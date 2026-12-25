// tonight() and when(): what they say of nights and questions whose answers are known.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import * as sky from '/lib/sky/index.js';
import { QUESTIONS, townNamed } from '/lib/sky/when.js';
import { visibleFrom } from '/lib/sky/tonight.js';

const { DAY, observe, tonight, when } = sky, OSLO = townNamed('Oslo'), LONDON = townNamed('London'), REYKJAVIK = townNamed('Reykjavik');
const at = (a, when, minutes, what) => { check(a.t !== null, `${what}: ${a}`); near((a.t - Date.parse(when)) / 60000, 0, minutes, `${what}: ${a}`); }, kinds = (n) => n.items.map((i) => i.kind);
const whole = (s) => check(!/NaN|undefined|null|Infinity|\s\s|\.\./.test(s), s);

test('everything the index names is there', () => {
    for (const [name, x] of Object.entries(sky)) check(x !== undefined, name);
});
test('nights with something in them', () => {
    // Jupiter and Saturn a tenth of a degree apart, low after sunset.
    const great = tonight(LONDON, '2020-12-21'), [meet] = great.items.filter((i) => i.kind === 'meeting');
    whole(great.text);
    eq([...meet.what].sort(), ['jupiter', 'saturn']);
    check(meet.separation < 0.13 && /only 0\.1/.test(meet.sentence) && /south-west/.test(meet.sentence), meet.sentence);
    // The Moon came up in the shadow in September 2025, and went down in it in March.
    const up = tonight(OSLO, '2025-09-07'), down = tonight(OSLO, '2025-03-13');
    eq([up.items[0].kind, down.items[0].kind], ['eclipse', 'eclipse']);
    check(/total eclipse of the Moon.*rises within it/.test(up.items[0].sentence) && /sets within it/.test(down.items[0].sentence), `${up.items[0].sentence} ${down.items[0].sentence}`);
    const ice = tonight(REYKJAVIK, '2026-08-12');
    check(ice.items[0].kind === 'eclipse' && /total for/.test(ice.items[0].sentence) && /glasses/.test(ice.items[0].sentence), ice.items[0].sentence);
    check(tonight(OSLO, '2026-12-14').items.some((i) => i.what === 'Geminids' && /at their most/.test(i.sentence)), 'Geminids');
    check(!tonight(OSLO, '2026-11-01').items.some((i) => i.what === 'Geminids'), 'and not in November');
});
test('any night anywhere is whole, and what is named is up', () => {
    for (const place of [OSLO, townNamed('Sydney'), townNamed('Singapore'), { name: 'Longyearbyen', lat: 78.2, lon: 15.6, zone: 1 }, { lat: -90, lon: 0, zone: 0 }]) {
        for (const day of ['2026-01-03', '2026-04-20', '2026-06-21', '2026-12-24']) {
            const n = tonight(place, day);
            whole(n.text);
            check(n.items.every((x, i, a) => !i || a[i - 1].score >= x.score), 'the best first');
            for (const i of n.items) if (i.kind === 'planet') { check(observe(i.what, place, i.best).alt > 2.9, `${i.what} is up`); check(observe('sun', place, i.best).alt < 0, `${i.what} in the dark`); }
        }
    }
    // At midsummer the sun goes 6.7 degrees below Oslo's horizon, in the middle of May eleven.
    const summer = tonight(OSLO, '2026-06-21'), may = tonight(OSLO, '2026-05-15');
    near(summer.deepest, -6.7, 0.3);
    check(summer.darkFrom === null && !kinds(summer).includes('milky way') && /twilight lasts all night/.test(summer.text), summer.text);
    check(may.darkFrom === null && /not get fully dark, the darkest hours are/.test(may.text), may.text);
    check(/does not set/.test(tonight({ lat: 78.2, lon: 15.6, zone: 1 }, '2026-06-21').text) && /does not rise/.test(tonight({ lat: 78.2, lon: 15.6, zone: 1 }, '2026-12-24').text), 'midnight sun and polar night');
    check(visibleFrom('sirius', OSLO, Date.parse('2026-01-10T12:00Z'), Date.parse('2026-01-11T12:00Z')).length === 1 && !visibleFrom('canopus', OSLO, Date.parse('2026-01-10T12:00Z'), Date.parse('2026-01-11T12:00Z')).length, 'Sirius, but not Canopus');
});
test('questions with known answers', () => {
    const now = '2026-09-01T00:00Z', ask = (q, o) => { const a = when(q, { now, ...o }); whole(String(a)); return a; };
    at(ask('next full moon', { now: '2026-12-23T00:00Z' }), '2026-12-24T01:28Z', 3, 'full moon');
    at(ask('When is the next supermoon?', { now: '2026-12-10T00:00Z' }), '2026-12-24T01:28Z', 3, 'supermoon');
    at(ask('next total eclipse of the sun'), '2027-08-02T10:06:40Z', 2, 'sun');
    at(ask('next total eclipse of the moon'), '2028-12-31T16:52Z', 3, 'moon');
    at(ask('next eclipse of the moon', { now: '2026-04-01T00:00Z' }), '2026-08-28T04:13Z', 3, 'partial one');
    const luxor = ask('next total eclipse seen from Luxor'), ice = ask('next total eclipse seen from Reykjavik', { now: '2026-01-01T00:00Z' });
    at(luxor, '2027-08-02T10:02Z', 5, 'Luxor'); near(luxor.here.duration, 380, 15);
    at(ice, '2026-08-12T17:48:40Z', 2, 'Reykjavik'); near(ice.here.duration, 62, 12);
    at(ask('next eclipse of the sun seen from here', { place: LONDON, now: '2026-05-01T00:00Z' }), '2026-08-12T18:13Z', 3, 'London');
    at(ask('when do Jupiter and Saturn meet', { now: '2020-06-01T00:00Z' }), '2020-12-21T18:20Z', 15, 'the great conjunction');
    at(ask('next transit of Mercury'), '2032-11-13T08:54Z', 5, 'Mercury');
    at(ask('next transit of Venus'), '2117-12-11T02:48Z', 10, 'Venus');
    at(ask('opposition of Mars'), '2027-02-19T16:00Z', 600, 'Mars');
    at(ask('greatest elongation of Venus'), '2027-01-03T12:00Z', 2000, 'Venus in the morning');
    at(ask('when is Venus brightest', { now: '2026-06-01T00:00Z' }), '2026-09-20T00:00Z', 5 * 1440, 'Venus at its brightest');
    at(ask('next solstice', { now: '2026-05-01T00:00Z' }), '2026-06-21T08:24Z', 3, 'solstice');
    at(ask('next equinox'), '2026-09-23T00:05Z', 3, 'equinox');
    at(ask('when are the Perseids', { now: '2026-05-01T00:00Z' }), '2026-08-13T00:00Z', 1440, 'Perseids');
    at(ask('sunset on 2026-06-21 in Oslo'), '2026-06-21T20:44Z', 3, 'sunset');
});
test('seasons, places and what cannot be answered', () => {
    const now = '2026-12-24T12:00Z', v = when('when is Venus highest this winter', { place: OSLO, now }), s = when('when is the sun highest this summer', { place: townNamed('Sydney'), now });
    check(v.t >= Date.parse(now) && v.t < Date.parse('2027-03-21T12:00Z') && v.alt > 8 && /before sunrise/.test(v.sentence), String(v));
    // No other morning of that winter has it higher in as dark a sky.
    for (let t = Date.parse('2026-12-25T12:00Z'); t < Date.parse('2027-03-19T12:00Z'); t += 9 * DAY) for (const x of visibleFrom('venus', OSLO, t, t + DAY)) check(x.alt < v.alt + 0.3, `higher on ${new Date(x.best).toISOString()}`);
    check(s.t < Date.parse('2027-01-03T00:00Z') && s.alt > 79, String(s));
    eq(when('when does the sun rise tomorrow', { place: { lat: 78.2, lon: 15.6, zone: 1 }, now }).t, null);
    eq(when('opposition of Venus', { now }).t, null);
    check(when('when does it get dark', { place: OSLO, now }).t > Date.parse(now), 'dark');
    throws(() => when('when does Mars rise', { now }), /depends on the place/);
    throws(() => when('next total eclipse seen from Atlantis', { now }), /not among the towns/);
    throws(() => when('what is love', { now }), /not understood/);
    for (const q of QUESTIONS) { const a = when(q.replace(/ \(.*\)/, ''), { place: OSLO, now: '2026-03-01T00:00Z' }); check(a.sentence.length > 15, q); whole(a.sentence); }
});
done('sky in words');
