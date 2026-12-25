// Tables, expressions and queries, checked against answers worked out by hand
// and, for the large ones, against a plain loop.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { col, frame, interpretLoops, Random } from '/lib/frame/index.js';

const small = () => frame({ city: ['Oslo', 'Bergen', 'Oslo', null, 'Oslo'], qty: [1, 2, 3, 4, null], price: [10, 20, 30, 40, 50] });
const day = (s) => new Date(s + 'T00:00:00Z');

test('types and missing values', () => {
    const t = frame({ a: [1, 2, null], b: [1.5, null, 2], c: ['x', null, 'y'], d: [true, false, null], e: [day('2024-01-01'), null, day('2024-01-03')] });
    eq(t.schema.map((c) => c.type), ['i32', 'f64', 'string', 'bool', 'date']);
    eq([...t.columns.values()].map((c) => c.nullCount), [1, 1, 1, 1, 1]);
    eq(t.row(2), { a: null, b: 2, c: 'y', d: null, e: '2024-01-03T00:00:00.000Z' });
    check(t.columnArray('b') instanceof Float64Array, 'numbers as typed arrays');
});
test('a comparison with a missing value is neither true nor false', () => {
    eq(small().filter('qty > 1').rowCount, 3);
    eq(small().filter('not (qty > 1)').rowCount, 1);
    eq(small().filter('city != "Oslo"').rowCount, 1);
    eq(small().filter('city is null or city == "Bergen"').rowCount, 2);
    eq(small().filter('city in ("Bergen", "Oslo") and price between 20 and 30').rowCount, 2);
});
test('derive, precedence and functions', () => {
    const t = small().derive({ total: 'price * qty + 1', half: 'round(price / 4, 1)', name: 'upper(city) + "!"', big: 'price >= 30 ? "big" : "small"', p: '2 ** 3 ** 2 / -4' });
    eq([...t.column('total').toArray()], [11, 41, 91, 161, null]);
    eq(t.column('half').toArray(), [2.5, 5, 7.5, 10, 12.5]);
    eq(t.column('name').toArray(), ['OSLO!', 'BERGEN!', 'OSLO!', null, 'OSLO!']);
    eq(t.column('big').toArray(), ['small', 'small', 'big', 'big', 'big']);
    eq(t.get(0, 'p'), -128);
    eq(small().filter(col('price').gt(20).and(col('city').isIn(['Oslo']))).rowCount, 2);
    eq(small().derive({ q: 'coalesce(qty, 0)' }).column('q').toArray(), [1, 2, 3, 4, 0]);
});
test('dates in expressions', () => {
    const t = frame({ d: ['2024-02-29', '2024-12-30', '2023-01-01'].map(day) }).derive({ y: 'year(d)', w: 'week(d)', wd: 'weekday(d)', m: 'date_trunc(d, "1mo")', n: 'date_add(d, "1y")' });
    eq(t.column('w').toArray(), [9, 1, 52]);
    eq(t.column('wd').toArray(), [4, 1, 7]);
    eq(t.column('m').toArray().map((x) => x.toISOString().slice(0, 10)), ['2024-02-01', '2024-12-01', '2023-01-01']);
    eq(t.column('n').toArray()[0].toISOString().slice(0, 10), '2025-02-28');
    eq(t.filter('d >= "2024-06-01"').rowCount, 1);
});
test('errors name what was meant', () => {
    throws(() => small().filter('prise > 1'), /is it "price"/);
    throws(() => small().filter('city > 3').rowCount, /text/);
    throws(() => small().derive({ x: 'price +' }), /ends too soon/);
    throws(() => small().groupBy('city').agg({ x: 'price' }).rowCount, /many values/);
});
test('groups', () => {
    const t = small().groupBy('city').agg({ n: 'count()', q: 'sum(qty)', m: 'mean(qty)', mid: 'median(price)', per: 'sum(price) / count(qty)', kinds: 'nunique(price)', f: (g) => g.rowCount * 10 });
    eq(t.rows(), [{ city: 'Oslo', n: 3, q: 4, m: 2, mid: 30, per: 45, kinds: 3, f: 30 }, { city: 'Bergen', n: 1, q: 2, m: 2, mid: 20, per: 20, kinds: 1, f: 10 }, { city: null, n: 1, q: 4, m: 4, mid: 40, per: 40, kinds: 1, f: 10 }]);
    const all = small().filter('price > 1000').agg({ n: 'count()', s: 'sum(price)' });
    eq(all.rows(), [{ n: 0, s: null }]);
    near(small().agg({ s: 'sd(price)' }).get(0, 's'), Math.sqrt(250), 1e-12);
    eq(small().countBy('city').rows()[0], { city: 'Oslo', n: 3 });
});
test('several aggregates of one column', () => {
    eq(small().groupBy('city').agg({ s: 'sum(price)', m: 'mean(price)', lo: 'min(price)', hi: 'max(price)', sd: 'sd(qty)', n: 'count(qty)', f: 'first(price)', l: 'last(price)' }).rows()[0],
        { city: 'Oslo', s: 90, m: 30, lo: 10, hi: 50, sd: Math.SQRT2, n: 2, f: 10, l: 50 });
});
test('interpreted loops give what compiled ones give', () => {
    const t = frame({ a: [1, 2, null, 4, 5], b: [0.5, null, 2.5, -3, 1e-9], s: ['Ab', 'cd', null, 'Ab', 'x-y'], q: [true, false, null, true, false], d: ['2024-02-29', '2024-12-30', '2023-01-01', '2023-05-06', '2022-07-08'].map(day) });
    const ask = [
        () => t.derive({ u: 'a * 2 - -b', v: 'a / b', w: 'a ** 2 % 3', x: 'round(b, 1)', y: 'clamp(a, 2, 4)', z: 'hypot(a, b)' }),
        () => t.derive({ u: 'upper(s) + "!"', v: 's + text(a)', w: 'concat(s, text(d), text(q))', x: 'length(s)', y: 'split_part(s, "-", 1)', z: 'substr(s, 1)' }),
        () => t.derive({ u: 'year(d)', v: 'date_trunc(d, "1mo")', w: 'date_add(d, "1mo", a)', x: 'd + days(1)', y: 'days_between(d, "2024-01-01")', z: 'd > "2024-01-01"' }),
        () => t.derive({ u: 'coalesce(a, b, 0)', v: 'q ? a : b', w: 'not q', x: 'a in (1, 4)', y: 's in ("Ab")', z: 'upper(s) + s == "ABAb"', i: 'row_index()' }),
        () => t.filter('(a > 1 or b > 1) and not (s == "cd")').derive({ e: 'extract(s, "(.)$")', c: 'contains(s + "q", "bq")', l: 's like "a%"' }),
        () => t.filter('a is null or q').select('s', 'a'),
        () => t.derive({ k: 'a * 2' }).groupBy('s', 'q').agg({ n: 'count()', m: 'count(b)', sum: 'sum(k)', mean: 'mean(k)', sd: 'sd(k)', lo: 'min(b)', hi: 'max(b)', f: 'first(b)', l: 'last(s)' }),
        () => t.groupBy('a').agg({ d: 'max(d)', med: 'median(b)' }),
        () => t.window({ c: 'cumsum(a)', m: 'a - mean(a)' }, { by: 's' }),
    ];
    const compiled = ask.map((f) => f().rows());
    interpretLoops();
    try { ask.forEach((f, i) => eq(f().rows(), compiled[i], 'query ' + i)); } finally { interpretLoops(false); }
});
test('sort, top, distinct, slice', () => {
    eq(small().sort('qty desc').column('qty').toArray(), [4, 3, 2, 1, null]);
    eq(small().sort('city', '-price').column('price').toArray(), [20, 50, 30, 10, 40]);
    eq(small().sort('price desc').head(2).column('price').toArray(), [50, 40]);
    // Many texts, with beginnings in common, one the beginning of another, and characters past the first plane.
    const words = ['', 'a', 'ab', 'abc', 'abcd', 'é', '😀', '\uffff', ...Array.from({ length: 900 }, (_, i) => `id ${(i * 547) % 900}`), ...Array.from({ length: 60 }, (_, i) => 'x'.repeat(i + 1))], plain = [...words].sort((a, b) => (a < b ? -1 : 1));
    eq(frame({ w: words }).sort('w').column('w').toArray(), plain, 'texts by their characters');
    eq(small().distinct('city').column('price').toArray(), [10, 20, 40]);
    eq(small().tail(2).column('price').toArray(), [40, 50]);
    eq(small().slice(1, 3).column('price').toArray(), [20, 30]);
});
test('windows', () => {
    const t = frame({ g: ['a', 'b', 'a', 'a', 'b'], x: [3, 1, 1, 2, 5] }).window({ before: 'lag(x)', run: 'cumsum(x)', r: 'rank()', share: 'x / sum(x)', two: 'rolling_mean(x, 2)' }, { by: 'g', order: 'x' });
    eq(t.column('before').toArray(), [2, null, null, 1, 1]);
    eq(t.column('run').toArray(), [6, 1, 1, 3, 6]);
    eq(t.column('r').toArray(), [3, 1, 1, 2, 2]);
    eq(t.column('share').toArray(), [0.5, 1 / 6, 1 / 6, 2 / 6, 5 / 6]);
    eq(t.column('two').toArray(), [2.5, null, null, 1.5, 3]);
    const s = frame({ d: ['2024-01-01', '2024-01-02', '2024-01-09'].map(day), x: [1, 2, 4] }).window({ w: "rolling_sum(x, '7d')" }, { order: 'd' });
    eq(s.column('w').toArray(), [1, 3, 4]);
});
test('joins of every kind', () => {
    const a = frame({ id: [1, 2, 2, 4], x: ['a', 'b', 'c', 'd'] }), b = frame({ id: [2, 1, 5, 2], y: [20, 10, 50, 21] });
    const n = (how) => a.join(b, { on: 'id', how }).rowCount;
    eq([n('inner'), n('left'), n('right'), n('outer'), n('semi'), n('anti')], [5, 6, 6, 7, 3, 1]);
    const outer = a.join(b, { on: 'id', how: 'outer' });
    eq(outer.rows()[6], { id: 5, x: null, y: 50 });
    eq(outer.notes.joins[0], { how: 'outer', kind: 'many-to-many', matched: 3, leftOnly: 1, rightOnly: 1 });
    throws(() => a.join(b, { on: 'id', validate: 'many-to-one' }).rowCount, /repeated on the right/);
    eq(a.join(b, { how: 'cross' }).rowCount, 16);
    eq(a.join(b, 'id').filter('y > 15').rowCount, 4);
});
test('asof join', () => {
    const trades = frame({ t: [5, 1, 12], s: ['x', 'x', 'y'] }), quotes = frame({ t: [4, 2, 10, 6], s: ['x', 'x', 'y', 'x'], bid: [40, 20, 100, 60] });
    const get = (o) => trades.join(quotes, { on: 't', by: 's', how: 'asof', ...o }).column('bid').toArray();
    eq(get({}), [40, null, 100]);
    eq(get({ direction: 'forward' }), [60, 20, null]);
    eq(get({ direction: 'nearest', tolerance: 1 }), [40, 20, null]);
});
test('pivot and unpivot', () => {
    const long = frame([{ c: 'a', y: 2020, v: 1 }, { c: 'a', y: 2021, v: 2 }, { c: 'b', y: 2020, v: 3 }, { c: 'b', y: 2020, v: 4 }]);
    const wide = long.pivot({ index: 'c', columns: 'y', values: 'v', fill: 0 });
    eq(wide.rows(), [{ 2020: 1, 2021: 2, c: 'a' }, { 2020: 7, 2021: 0, c: 'b' }].map((r) => ({ c: r.c, 2020: r[2020], 2021: r[2021] })));
    eq(wide.unpivot({ keep: 'c', names: 'y', values: 'v' }).rowCount, 4);
});
test('resampling in time', () => {
    const t = frame({ d: ['2024-01-31', '2024-01-02', '2024-03-05'].map(day), v: [1, 2, 4] });
    eq(t.resample({ time: 'd', every: '1mo', agg: { v: 'sum(v)' }, fill: 0 }).rows().map((r) => [r.d.toISOString().slice(0, 10), r.v]), [['2024-01-01', 3], ['2024-02-01', 0], ['2024-03-01', 4]]);
    eq(t.resample({ time: 'd', every: '1mo', agg: { v: 'sum(v)' }, fill: 'interpolate' }).rowCount, 3);
});
test('concat, fill, drop, sample', () => {
    const t = small().concat({ city: ['Bodo'], extra: [1] });
    eq([t.rowCount, t.column('extra').nullCount, t.column('price').nullCount], [6, 5, 1]);
    eq(small().dropMissing().rowCount, 3);
    eq(small().fillMissing({ city: 'none' }).column('city').toArray()[3], 'none');
    const s = frame({ x: Array.from({ length: 1000 }, (_, i) => i) }).sample({ n: 100, seed: 4 });
    eq(s.rowCount, 100); eq(new Set(s.column('x').toArray()).size, 100);
});
test('the plan fuses steps and reads only what is used', () => {
    const q = small().derive({ a: 'price * 2', b: 'upper(city)' }).filter('a > 20').sort('price').groupBy('city').agg({ s: 'sum(a)' }), text = q.explain();
    check(!/upper/.test(text), 'a column nobody needs is not made: ' + text);
    check(/columns/.test(text), text);
    eq(q.rowCount, 3);
});
test('a million rows give what a plain loop gives', () => {
    const n = 1e6, r = new Random(3), x = new Float64Array(n), k = new Int32Array(n), words = ['red', 'green', 'blue', 'grey'], c = new Array(n), want = new Map();
    for (let i = 0; i < n; i++) { x[i] = r.uniform() * 100; k[i] = r.int(1000); c[i] = words[r.int(4)]; if (x[i] > 30 && c[i] !== 'grey') { const key = c[i] + k[i]; const w = want.get(key) || want.set(key, [0, 0]).get(key); w[0]++; w[1] += x[i] * 2; } }
    const t = frame({ x, k, c });
    const t0 = performance.now(), out = t.filter('x > 30 and c != "grey"').derive({ y: 'x * 2' }).groupBy('c', 'k').agg({ n: 'count()', s: 'sum(y)' }).table(), ms = performance.now() - t0;
    eq(out.rowCount, want.size);
    for (const row of out.rows()) { const w = want.get(row.c + row.k); eq(row.n, w[0]); near(row.s, w[1], 1e-6); }
    const t1 = performance.now(), s = t.sort('x').column('x').data, ms2 = performance.now() - t1;
    for (let i = 1; i < n; i++) if (s[i] < s[i - 1]) throw new Error('not in order at ' + i);
    console.log(`  filter + derive + group ${ms.toFixed(0)} ms, sort ${ms2.toFixed(0)} ms, of a million rows`);
});
test('text() lays rows out', () => { check(/5 rows, 3 columns/.test(small().text()), small().text()); });
done('frame/query');
