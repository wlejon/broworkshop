// The same query on this thread and on workers.
import { check, eq, near, test, done } from '/lib/kit/test.js';
import { closeWorkers, Column, frame, interpretLoops, Random } from '/lib/frame/index.js';

// A little over what workers are used for, and as many texts as go to them packed.
const n = 210000, many = 105000, r = new Random(8), x = new Float64Array(n), k = new Int32Array(n), codes = new Int32Array(n);
for (let i = 0; i < n; i++) { x[i] = r.uniform() < 0.05 ? NaN : r.normal(); k[i] = r.int(50); codes[i] = r.int(4) - 1; }
const c = new Column('string', codes, { dict: ['a', 'b', 'c'] }), t = frame({ x, k, c }), ask = { count: 'count()', n: 'count(x)', s: 'sum(y)', m: 'mean(x)', sd: 'sd(x)', lo: 'min(x)', hi: 'max(x)' };

/** On workers whatever they may compile: a thread that interprets does not keep the work to itself. */
async function shared(q) {
    interpretLoops();
    try { const b = await q.collect({ workers: 3 }); eq(b.notes.workers, undefined, 'the workers were used'); return b; } finally { interpretLoops(false); }
}
const groups = () => t.filter('k < 40').derive({ y: 'x * x' }).groupBy('c', 'k').agg(ask).sort('c', 'k');
function same(b, a) {
    eq(b.rowCount, a.rowCount);
    for (const name of ['c', 'k', 'count', 'n', 'lo', 'hi']) eq(b.column(name).toArray(), a.column(name).toArray(), name);
    for (const name of ['s', 'm', 'sd']) for (let i = 0; i < a.rowCount; i++) near(b.get(i, name), a.get(i, name), 1e-8, name);
}

await test('groups from merged states', async () => same(await shared(groups()), groups().table()));
await test('filters and derived columns', async () => {
    const q = () => t.filter('x > 1').derive({ z: 'x + k', w: 'upper(c)' }), a = q().table(), b = await shared(q());
    eq(b.rowCount, a.rowCount);
    for (const i of [0, 1, 777, a.rowCount - 1]) eq(b.row(i), a.row(i));
});
await test('collect() answers whether the workers compile or not', async () => {
    const b = await groups().collect({ workers: 3 });
    same(b, groups().table());
    if (b.notes.workers) { check(/not used/.test(b.notes.workers), b.notes.workers); console.log('  workers ' + b.notes.workers); }
});

// --- steps that go to one worker whole ---
const texts = Array.from({ length: many }, (_, i) => 'id ' + i), ids = new Column('string', Int32Array.from({ length: n }, (_, i) => (i % 97 ? (i * 7919) % many : -1)), { dict: texts }), wide = frame({ x, k, c, id: ids, day: Float64Array.from({ length: n }, (_, i) => 1.7e12 + ((i * 31) % n) * 1000) }).cast({ day: 'date' });
const few = frame({ k: Array.from({ length: 45 }, (_, i) => i), name: Array.from({ length: 45 }, (_, i) => `kind ${i % 9}`), c: Array.from({ length: 45 }, () => 'z') }), other = frame({ id: new Column('string', Int32Array.from(texts, (_, i) => i).reverse(), { dict: [...texts] }), y: Int32Array.from(texts, (_, i) => i) });
/** Every cell of two tables alike, texts by what they say. */
function alike(b, a, what) {
    eq([b.rowCount, b.schema], [a.rowCount, a.schema], what);
    for (const [name, p] of a.columns) {
        const q = b.column(name), v = p.data, w = q.data;
        for (let i = 0; i < v.length; i++) if (p.dict ? (v[i] < 0 ? w[i] >= 0 : p.dict[v[i]] !== q.dict[w[i]]) : v[i] !== w[i] && (v[i] === v[i] || w[i] === w[i])) throw new Error(`${what}: ${name}, row ${i}: ${q.get(i)} and not ${p.get(i)}`);
    }
    eq(b.notes.joins, a.notes.joins, `${what}: what matched`);
}
const steps = {
    sort: () => wide.sort('id desc', 'x'), 'first of a sort': () => wide.sort('-x').head(100), distinct: () => wide.distinct('id', 'c'), sample: () => wide.sample({ n: 1000, by: 'c' }),
    'left join': () => wide.join(few, { on: 'k', how: 'left', validate: 'many-to-one' }), 'outer join by many texts': () => wide.join(other, { on: 'id', how: 'outer' }), 'semi join': () => wide.join(other.filter('y < 1000'), { on: 'id', how: 'semi' }),
    'join with a query': () => wide.join(wide.groupBy('k').agg({ most: 'max(x)' }), 'k'), asof: () => wide.join(wide.select({ day: 'day', later: 'x' }).filter('later > 1'), { on: 'day', how: 'asof', direction: 'forward' }),
    window: () => wide.window({ before: 'lag(id)', run: 'cumsum(x)', r: 'rank()' }, { by: 'c', order: 'day' }), pivot: () => wide.pivot({ index: 'k', columns: 'c', values: 'x' }), unpivot: () => wide.unpivot({ columns: ['id', 'c'], keep: 'k' }),
    concat: () => wide.concat(few), 'a group with medians': () => wide.filter('k > 3').groupBy('c').agg({ m: 'median(x)', u: 'nunique(id)', last: 'max(id)' }), 'a grouping by many texts': () => wide.groupBy('id').agg({ n: 'count()', s: 'sum(x)' }), 'texts made of many': () => wide.derive({ up: 'upper(id)' }).filter('x > 0'),
};
for (const [name, q] of Object.entries(steps)) await test(`${name}, away and here`, async () => {
    const t0 = performance.now(), a = q().table(), t1 = performance.now(), b = await q().collect({ workers: 3 }), t2 = performance.now();
    alike(b, a, name); console.log(`  here ${(t1 - t0).toFixed(0)} ms, away ${(t2 - t1).toFixed(0)} ms`);
});
await test('a step that fails away says what it would here', async () => {
    let said = '';
    try { await other.join(wide, { on: 'id', validate: 'one-to-one' }).collect(); } catch (e) { said = e.message; }
    check(/^frame: join: expected one-to-one, and it is one-to-many/.test(said), said);
});
closeWorkers();
done('frame/workers');
