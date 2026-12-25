// Joins, pivots and the like here and by bro.table, on 200,000 rows: how long
// each takes by itself, and bro.table's with the way there and back that a
// lib/frame table would have to go.
//
// Run: bro-headless lib-tests lib/frame/tests/bench_native.js
import { Column, frame, Random, toBroTable } from '/lib/frame/index.js';

const n = 200000, half = n / 2, r = new Random(2), city = Array.from({ length: 200 }, (_, i) => `city ${i}`), start = 1.7e12;
const left = frame({ id: Int32Array.from({ length: n }, () => r.int(half)), city: new Column('string', Int32Array.from({ length: n }, () => r.int(200)), { dict: city }), day: Float64Array.from({ length: n }, () => start + r.int(1e8)), x: Float64Array.from({ length: n }, () => r.normal()), y: Float64Array.from({ length: n }, () => r.normal()) }).cast({ day: 'date' });
const byId = frame({ id: Int32Array.from({ length: half }, (_, i) => i), v: Float64Array.from({ length: half }, () => r.uniform()) }), byCity = frame({ city, people: Int32Array.from({ length: 200 }, (_, i) => i) }), quotes = left.head(60000).select('city', 'day', { bid: 'x' }).table();

const time = (f) => { let best = Infinity, out; for (let i = 0; i < 3; i++) { const t = performance.now(); out = f(); best = Math.min(best, performance.now() - t); } return [best, out]; };
const cases = [
    ['join by a number', [left, byId], (a, b) => a.join(b, { on: 'id', how: 'left' }), (a, b) => a.join(b, { on: 'id', how: 'left' })],
    ['join by a text', [left, byCity], (a, b) => a.join(b, { on: 'city', how: 'left' }), (a, b) => a.join(b, { on: 'city', how: 'left' })],
    ['asof join', [left, quotes], (a, b) => a.join(b, { on: 'day', by: 'city', how: 'asof' }), (a, b) => a.joinAsof(b, { on: 'day', by: 'city' })],
    ['sort', [left], (a) => a.sort('x'), (a) => a.query().orderBy('x').run()],
    ['pivot', [left.derive({ k: 'id % 1000' }).table()], (a) => a.pivot({ index: 'k', columns: 'city', values: 'x' }), (a) => a.pivot({ index: 'k', columns: 'city', values: 'x', reduce: 'sum' })],
    ['unpivot', [left], (a) => a.unpivot({ keep: 'id', columns: ['x', 'y'] }), (a) => a.unpivot({ index: 'id', columns: ['x', 'y'] })],
    ['resample', [left], (a) => a.resample({ time: 'day', every: '1h', by: 'city', agg: { x: 'mean(x)' } }), (a) => a.resample({ on: 'day', every: '1h', by: 'city', columns: { x: 'mean' } })],
];
const ms = (v) => v.toFixed(0).padStart(7);
console.log('ms, best of three');
for (const [name, tables, here, native] of cases) {
    // Each number is said as it is known, so that a slow one is seen to be so.
    const said = (what, [t, out]) => { console.log(`${name.padEnd(18)}${what.padEnd(10)}${ms(t)}`); return out; };
    const mine = said('here', time(() => here(...tables).table())), given = said('there', time(() => tables.map(toBroTable))), theirs = said('bro.table', time(() => native(...given)));
    said('back', time(() => frame(theirs)));
    if (mine.rowCount !== theirs.rowCount) console.log(`${name.padEnd(18)}ROWS DIFFER: ${mine.rowCount} and ${theirs.rowCount}`);
}
