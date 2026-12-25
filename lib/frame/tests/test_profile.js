// Each fault is planted once; profile() must find it, and find none in clean data.
import { check, eq, test, done } from '/lib/kit/test.js';
import { frame, Random } from '/lib/frame/index.js';
import { oneWay } from '/lib/frame/oneway.js';

const n = 400, r = new Random(2), now = Date.UTC(2025, 0, 1), list = (f) => Array.from({ length: n }, (_, i) => f(i));
const clean = () => ({ id: list((i) => i + 1), x: list(() => r.normal() * 5 + 50), city: list((i) => ['Oslo', 'Bergen', 'Bodo'][i % 3]), when: list((i) => new Date(Date.UTC(2023, 0, 1 + i))) });
const kinds = (columns, name) => frame(columns).profile({ now }).warnings.filter((w) => w.column === name).map((w) => w.kind);
const has = (columns, name, kind) => { const k = kinds(columns, name); check(k.includes(kind), `${name}: wanted "${kind}", got ${k.join(', ') || 'nothing'}`); };

test('clean data give nothing of weight', () => {
    const p = frame(clean()).profile({ now });
    eq(p.warnings.filter((w) => w.level === 'high'), []);
    eq(p.columns.id.id, true); eq(p.rows, n); eq(p.columns.city.distinct, 3);
    check(/400 rows, 4 columns/.test(p.text), p.text);
});
test('numbers: outliers, sentinels, constants, zeros', () => {
    const c = clean(), x = [...c.x]; x[7] = 5000;
    has({ ...c, x }, 'x', 'outliers');
    check(frame({ ...c, x }).profile({ now }).warnings.find((w) => w.kind === 'outliers').rows.includes(7), 'and where');
    const y = [...c.x]; y[3] = y[90] = y[200] = -999;
    has({ ...c, x: y }, 'x', 'sentinel');
    has({ ...c, k: list(() => 4) }, 'k', 'constant');
    has({ ...c, x: list((i) => (i % 2 ? 0 : r.normal())) }, 'x', 'piled up');
    has({ ...c, x: list((i) => (i % 3 ? i * 1.5 : null)) }, 'x', 'missing');
});
test('texts: numbers, mixed, spellings, sentinels, encoding', () => {
    const c = clean();
    has({ ...c, s: list((i) => String(i * 3)) }, 's', 'numbers as text');
    has({ ...c, s: list((i) => (i === 50 ? 'about 5' : String(i))) }, 's', 'mixed types');
    has({ ...c, s: list((i) => `2024-01-${String(1 + (i % 28)).padStart(2, '0')}`) }, 's', 'dates as text');
    has({ ...c, s: list((i) => ['Oslo', 'oslo ', 'Bergen'][i % 3]) }, 's', 'spelling');
    has({ ...c, s: list((i) => (i % 9 ? 'a' + (i % 4) : 'unknown')) }, 's', 'sentinel');
    has({ ...c, s: list((i) => (i % 9 ? 'a' + (i % 4) : 'cafÃ©')) }, 's', 'encoding');
});
test('one way of writing: words, and dates only where one reading is possible', () => {
    const { table, changed } = oneWay(frame({ s: ['Oslo', 'oslo ', 'Oslo', 'Bergen', null] }));
    eq([0, 1, 2, 3, 4].map((i) => table.column('s').get(i)), ['Oslo', 'Oslo', 'Oslo', 'Bergen', null]); eq(changed, [{ column: 's', from: 'oslo ', to: 'Oslo', rows: 1 }]);
    const day = (...d) => { const c = oneWay(frame({ d })).table.column('d'); return c.type === 'date' ? new Date(+c.get(d.length - 1)).toISOString().slice(0, 10) : 'text'; };
    eq(day('2026-07-01', '2026-07-03', '02/07/2026'), '2026-07-02'); eq(day('2026-02-01', '2026-02-09', '02/07/2026'), '2026-02-07'); eq(day('2026-07-01', '2026-07-03', '25/07/2026'), '2026-07-25');
    eq(day('2026-01-01', '2026-12-30', '02/07/2026'), 'text', 'either could be meant'); eq(day('2026-07-01', '2026-07-03', 'soon'), 'text');
});
test('dates: future, the epoch, spreadsheets, gaps', () => {
    const c = clean(), put = (d) => { const w = [...c.when]; w[5] = new Date(d); return { ...c, when: w }; };
    has(put(Date.UTC(2091, 0, 1)), 'when', 'suspicious dates');
    has(put(0), 'when', 'suspicious dates');
    has(put(Date.UTC(1900, 0, 1)), 'when', 'suspicious dates');
    has({ ...c, when: list((i) => new Date(Date.UTC(2023, 0, 1 + i + (i > 200 ? 40 : 0)))) }, 'when', 'gap in time');
});
test('the table: repeated rows, columns that say the same', () => {
    const c = clean(), t = frame(c).concat(frame(c).head(3)), p = t.profile({ now });
    eq(p.duplicates.rows, 3);
    const q = frame({ ...c, code: c.city.map((s) => s[0] + s[1]), x2: c.x.map((v) => v * 2 + 1) }).profile({ now });
    check(q.related.some((k) => k.kind === 'same groups' && k.a === 'city' && k.b === 'code'), 'city and code');
    check(q.related.some((k) => k.kind === 'correlation' && k.a === 'x' && k.b === 'x2'), 'x and x2');
});
done('frame/profile');
