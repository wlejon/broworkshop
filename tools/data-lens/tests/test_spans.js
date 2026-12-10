// Runs of bars named in words, and the sums read off them; and the multiples
// and pairs that go with them. No model.
// Run: bro-headless tools/data-lens tools/data-lens/tests/test_spans.js

import { test, eq, check, done } from '/lib/kit/test.js';
import { spansIn } from '/app/spans.js';
import { groundAnswer, faultsOf } from '/app/evidence.js';
import { drawnText, pointAtAnswer } from '/app/ask.js';

const L = window.__LENS;
const HOURS = { 0: 290, 1: 231, 2: 280, 3: 277, 4: 230, 5: 220, 6: 201, 7: 150, 8: 109, 9: 81, 10: 82, 11: 95, 12: 117, 13: 146, 14: 120, 15: 174, 16: 148, 17: 174, 18: 205, 19: 207, 20: 211, 21: 210, 22: 218, 23: 278 };
const keys = Object.keys(HOURS);
const total = keys.reduce((t, k) => t + HOURS[k], 0);
const byHour = [{ manifest: { view: 'bar', inOrder: true, measure: 'number of rows', series: keys.map((k) => [k, HOURS[k]]) } }];

test('hours are read as hours', () => {
    const said = (t) => spansIn(t, keys).map((s) => s.keys.join(' ')).join(' | ');
    eq(said('23:00–04:00 is busy'), '23 0 1 2 3 4', 'round past midnight');
    eq(said('Midnight leads; 9am is quiet and 2 pm is not.'), '0 | 9 | 14', 'one at a time');
    eq(said('from 11pm to 2am'), '23 0 1 2', 'am and pm');
    eq(said('quietest at 9–10am'), '9 10', 'one am for both');
    eq(said('hours 22–5 lead, then hour 20'), '22 23 0 1 2 3 4 5 | 20', 'plain hours');
    eq(said('3.5 times the 81 of 4,454, in 1,356 rows'), '', 'no hour is meant');
});

test('weekdays and years run too', () => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    eq(spansIn('Mon–Fri against Sat', days).map((s) => s.keys.length).join(), '5,1', 'the working week');
    eq(spansIn('from 2019 to 2021', ['2018', '2019', '2020', '2021']).map((s) => s.keys.join(' ')).join(), '2019 2020 2021', 'years');
});

test('the sum of a run is read off the chart', () => {
    const missing = (t) => groundAnswer(t, byHour, drawnText).flatMap((s) => s.missing).join();
    eq(missing(`Midnight leads with 290, and 23:00–04:00 totals 1,356, about 30% of all ${total.toLocaleString('en-US')}.`), '', 'up to four');
    eq(missing('23:00–04:00 totals 1,586.'), '', 'four and all');
    eq(missing('23:00–04:00 totals 1,816.'), '1,816', 'neither');
    check(/the bars 23 to 4 add up to 1586 \(35\.6%\), or without 4 1356 \(30\.4%\)/.test(faultsOf(groundAnswer('23:00–04:00 totals 1,816.', byHour, drawnText))[0].why), 'and the right sum is told: ' + faultsOf(groundAnswer('23:00–04:00 totals 1,816.', byHour, drawnText))[0].why);
});

test('the bars an answer names by the clock are lit, and no others', () => {
    const rows = keys.flatMap((k) => Array.from({ length: Math.round(HOURS[k] / 10) }, () => `${k},x`));
    L.load('hour,what\n' + rows.join('\n'), { format: 'csv', name: 'log' });
    const at = (answer) => {
        L.apply({ view: 'bar', x: 'hour', agg: 'count' });
        const p = pointAtAnswer(L.agentLens, L.agentLens.heal(), answer);
        return p ? p.names.join(' ') : null;
    };
    eq(at('Midnight leads, and 23:00–04:00 is 3.5 times the quiet of the day.'), '0 1 2 3 23', 'midnight and the run');
    eq(at('Some hours are 3.5 times others, 9 of 24 are quiet.'), null, 'no hour is named');
});

test('"times the next" is of the two numbers it stands between', () => {
    const views = [{ manifest: { view: 'table', series: [['wordspire', 38224, 17], ['render', 37648, 80]] } }, { text: 'webgl 1.7x' }];
    const missing = (t) => groundAnswer(t, views, drawnText).flatMap((s) => s.missing).join();
    eq(missing('The biggest added 38,224 lines, about 1.7 times the next, the render commit (37,648).'), '1.7 times', 'they are nearly equal');
    eq(missing('The biggest added 38,224 lines, about 1.02 times the next, the render commit (37,648).'), '', 'right');
});

test('"about 200" may be 203, and a second comparison has its own number', () => {
    const days = [{ manifest: { view: 'bar', inOrder: true, measure: 'number of rows', series: [['Mon', 543], ['Tue', 561], ['Sun', 746]] } }];
    const missing = (t) => groundAnswer(t, days, drawnText).flatMap((s) => s.missing).join();
    eq(missing('Sun has 746 and Mon 543, a spread of about 200.'), '', '203 is about 200');
    eq(missing('Sun has 746 and Mon 543, a spread of 200.'), '200', 'but is not 200');
    eq(missing('Sun has 746 and Mon 543, a spread of about 300.'), '300', 'nor about 300');
    const line = [{ text: 'starts 31.4 ends 28.4 typical 16.1 -10%' }];
    const back = (t) => groundAnswer(t, line, drawnText).flatMap((s) => s.backwards.map((w) => w.text)).join();
    eq(back('It ends at 28.4, about 10% below the start, but well above the typical 16.1.'), '', 'below the start, above 16.1');
    eq(back('It ends at 28.4, well below the typical 16.1.'), 'below', 'still caught');
    const types = [{ manifest: { view: 'bar', series: [['js', 472.5], ['cpp', 347], ['h', 120.4]] } }];
    eq(groundAnswer('Headers are a third of cpp files (347.0) and a quarter of js (472.5).', types, drawnText)[0].mispaired.length, 0, 'js in front of its bracket');
});

test('text is found in either case, and the controls say what is drawn', () => {
    L.load('hour,subject\n0,Fix the pen\n1,prefix it\n1,FIXED\n2,feature', { format: 'csv', name: 'log' });
    L.apply({ view: 'bar', x: 'hour', agg: 'count', where: [{ field: 'subject', op: 'contains', value: 'fix' }] });
    eq(L.report().manifest.rowsMatched, 3, 'fix, Fix and FIX');
    eq(document.querySelector('#x-field').value, 'hour', 'a number may be a bar\'s x');
});

test('a dash with a break is no range', () => {
    const mugs = [{ manifest: { view: 'table', series: [['mug', 950, 17100], ['mug', 9.5, 180]] } }];
    const missing = (t) => groundAnswer(t, mugs, drawnText, [{ text: 'its max 950 is over 5x the next highest value, 48' }]).flatMap((s) => s.missing).join();
    eq(missing('One mug is priced 950 — 19.8x the next highest, 48.'), '', 'a price, and a multiple');
    eq(missing('One mug is priced 950 — 30x the next highest, 48.'), '30x', 'a wrong one');
});

test('"8.75 versus 10.2 in css-grid" is css-grid\'s', () => {
    const libs = [{ manifest: { view: 'table', series: [['floatingui', 3.25, 3.25], ['css-grid', 8.75, 10.2]] } }];
    eq(groundAnswer('It trails from 3.25 versus 3.25 in floatingui to 8.75 versus 10.2 in css-grid.', libs, drawnText)[0].mispaired.length, 0, 'the name comes after its pair');
});

done();
