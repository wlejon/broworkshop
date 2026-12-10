// The months and weekdays of a date field: derived, drawn in order, and said
// to be whole or not. No model.
// Run: bro-headless tools/data-lens tools/data-lens/tests/test_dates.js

import { test, eq, check, shot, done } from '/lib/kit/test.js';
import { drawnText, pointAtAnswer, profileText } from '/app/ask.js';
import { spansIn } from '/app/spans.js';

const L = window.__LENS;
const day = (i) => new Date(Date.UTC(2026, 2, 28 + i)).toISOString().slice(0, 10);
// 28 March to 9 December: two rows a day, three from September.
const DAYS = Array.from({ length: 257 }, (_, i) => day(i));
const ROWS = DAYS.flatMap((d) => Array.from({ length: d >= '2026-09-01' ? 3 : 2 }, (_, k) => `${d},${k ? 'a' : 'b'},${10 + k}`));
const load = () => L.load('date,team,size\n' + ROWS.join('\n'), { format: 'csv', name: 'work' });
const prof = () => L.state.data.prof;
const threw = (f) => { try { f(); return ''; } catch (e) { return e.message; } };

test('a date gives its month and its weekday', () => {
    load();
    const by = prof().byName;
    eq(by['date.month'].distinct, 10, 'March to December');
    eq(by['date.weekday'].distinct, 7, 'every weekday');
    check(/date\.month \(category, 10 distinct: .*the month of date\)/.test(profileText(prof())), 'the companion is told: ' + profileText(prof()));
    L.load('date,weekday,n\n' + DAYS.map((d) => `${d},${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d).getUTCDay()]},1`).join('\n'), { format: 'csv', name: 'own' });
    check(prof().byName['date.month'] && !prof().byName['date.weekday'], 'not a second weekday where the data has one');
    L.load('date,n\n' + DAYS.slice(0, 12).map((d) => d + ',1').join('\n'), { format: 'csv', name: 'short' });
    eq(prof().fields.map((f) => f.name).join(), 'date,n', 'nothing from twelve days');
});

test('months are drawn in order, and a part of one is said to be', () => {
    load();
    L.apply({ view: 'bar', x: 'date.month', agg: 'count', title: 'Rows per month' });
    const r = L.report(), m = r.manifest;
    eq(m.series.map(([k]) => k.slice(5)).join(), '03,04,05,06,07,08,09,10,11,12', 'in their order');
    eq(JSON.stringify(m.partMonths), '[["2026-03",4,31],["2026-12",9,31]]', 'both ends are cut');
    eq(r.findings.map((f) => f.kind).join(), '', 'nothing wrong');
    check(/2026-12 has only 9 of its 31 days/.test(document.querySelector('#view').textContent), 'the page says so');
    check(/covers only 9 of the 31 days of 2026-12, so a low total there is no fall/.test(drawnText(m)), 'and the companion is told');
    shot('months');
    L.apply({ view: 'bar', x: 'date.month', y: 'size', agg: 'avg' });
    check(!L.report().manifest.partMonths, 'an average is whole');
    L.apply({ view: 'bar', x: 'date.month', agg: 'count', where: [{ field: 'date', op: '>=', value: '2026-04-01' }, { field: 'date', op: '<', value: '2026-12-01' }] });
    eq(L.report().manifest.partMonths.length, 0, 'the whole months alone');
});

test('a line by month, and no line across labels', () => {
    L.apply({ view: 'line', x: 'date.month', agg: 'count' });
    const m = L.report().manifest;
    eq(m.lines[0].first.join() + ' ' + m.lines[0].last.join(), '2026-03,8 2026-12,27', 'from March to December');
    eq(m.gaps.length, 0, 'months of 28 to 31 days are no gaps');
    check(/not whole/.test(drawnText(m)), 'its ends are not whole either');
    L.apply({ view: 'line', x: 'date.month', agg: 'count', smooth: 3 });
    eq(L.report().manifest.smoothed, 'the last 3 months', 'averaged over months');
    check(/needs a time or a number for x, and team is a set of labels: use bars/.test(threw(() => L.apply({ view: 'line', x: 'team', agg: 'count' }))), 'labels have no line');
});

test('months are named in words', () => {
    load();
    const keys = prof().byName['date.month'].distinct && ['2026-03', '2026-04', '2026-05', '2026-09', '2026-10', '2026-11'];
    const said = (t) => spansIn(t, keys).map((s) => s.keys.map((k) => k.slice(5)).join(' ')).join(' | ');
    eq(said('October leads, then Sep 2026 and 2026-04.'), '10 | 09 | 04', 'each way');
    eq(said('September to November is busiest.'), '09 10 11', 'a run');
    eq(said('It may march on; October 23 was one day.'), '', 'verbs, and a day');
    eq(spansIn('May', ['2025-05', '2025-06', '2026-05']).length, 0, 'two Mays');
    L.apply({ view: 'bar', x: 'date.month', agg: 'count' });
    const lens = { pins: () => [], apply: L.apply, heal: () => ({ spec: L.report().spec }) };
    eq(pointAtAnswer(lens, L.report(), 'October is the busiest, with 93 rows.').names.join(), '2026-10', 'and lit');
});

test('a day with no rows is a count of 0, and an unknown amount', () => {
    // Four rows a day, and none from 11 to 20 April.
    const quiet = (d) => d >= '2026-04-11' && d <= '2026-04-20';
    L.load('date,team,size\n' + DAYS.slice(0, 60).filter((d) => !quiet(d)).flatMap((d) => [1, 2, 3, 4].map((k) => `${d},${k % 2 ? 'a' : 'b'},${k}`)).join('\n'), { format: 'csv', name: 'quiet' });
    const line = (s) => { L.apply(Object.assign({ view: 'line', x: 'date', agg: 'count' }, s)); return L.report().manifest; };
    let m = line({});
    eq(JSON.stringify(m.lines[0].none), '{"n":10,"unit":"day","longest":["2026-04-11","2026-04-20",10]}', 'ten days of none');
    eq(m.lines[0].lowest[0][1], 0, 'drawn at 0');
    eq(m.gaps.length, 0, 'and not as missing');
    check(/10 days with no rows counted as 0/.test(document.querySelector('#view').textContent), 'the page says so');
    check(/10 days have no rows at all and count as 0, the longest run of them 2026-04-11 to 2026-04-20/.test(drawnText(m)), 'and the companion is told');
    // The week to 13 April has three empty days: 16 rows in 7.
    m = line({ smooth: 7, highlight: ['2026-04-13'] });
    eq(+m.pointsMarked[0][1].toFixed(2), 2.29, 'a week\'s average counts them');
    m = line({ split: 'team' });
    eq(m.lines.map((l) => l.none.n).join(), '10,10', 'for each line');
    m = line({ y: 'size', agg: 'sum' });
    check(m.gaps.length === 1 && !m.lines[0].none, 'a sum of sizes is unknown there, not 0');
    L.load('week,n\n' + Array.from({ length: 30 }, (_, i) => `${day(7 * i)},1`).join('\n'), { format: 'csv', name: 'weekly' });
    check(!line({ x: 'week' }).lines[0].none, 'weekly dates have no days missing');
});

test('a trend is told by thirds of the time', () => {
    // High, low, high: the ends alone say it is steady.
    L.load('date,size\n' + DAYS.slice(0, 90).map((d, i) => `${d},${i < 30 ? 30 : i < 60 ? 5 : 31}`).join('\n'), { format: 'csv', name: 'dip' });
    L.apply({ view: 'line', x: 'date', y: 'size', agg: 'sum' });
    const m = L.report().manifest;
    eq(m.lines[0].thirds.map((t) => t[2]).join(), '30,5,31', 'high, low, high');
    check(/the average over each third of the time: 30 \(2026-03-28 to 2026-04-26\), then 5/.test(drawnText(m)), 'the companion is told: ' + drawnText(m));
});

test('weekdays are not what a row is far above the rest of', () => {
    const rows = DAYS.map((d, i) => `${d},${i % 2 ? 'a' : 'b'},${i === 100 ? 9000 : 10 + (i % 5)}`);
    L.load('date,team,size\n' + rows.join('\n'), { format: 'csv', name: 'odd' });
    const n = prof().notes.filter((x) => x.kind === 'outlier');
    eq(n.length, 1, 'one');
    check(/^one b row has size 9000/.test(n[0].text), 'of its team: ' + n[0].text);
    L.load('date,weekday,size\n' + DAYS.map((d, i) => `${d},${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d).getUTCDay()]},${i === 100 ? 9000 : 10 + (i % 5)}`).join('\n'), { format: 'csv', name: 'days' });
    check(/^one row has size 9000 .*; the other 256 rows have a typical 12/.test(prof().notes[0].text), 'of all the rows, not its weekday: ' + prof().notes[0].text);
});

done();
