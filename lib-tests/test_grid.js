// lib/grid: its order, filters, groups and totals against sums done plainly, and
// the grid itself by keys and mouse.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_grid.js
import { check, done, eq, frames, near, test, throws, tier, waitFor } from "/lib/kit/test.js";
import { Random } from "/lib/frame/index.js";
import { Axis } from "/lib/grid/axis.js";
import { PagedSource, TableSource, fromTSV, grid, readNumber, readValue, toHTML, toTSV } from "/lib/grid/index.js";

const host = document.createElement('div');
host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:520px;z-index:9999;';
document.body.append(host);

const CITIES = ['Oslo', 'Rome', 'Lima', 'Bern'];
function rows(n, seed = 5) {
    const r = new Random(seed);
    return Array.from({ length: n }, (_, i) => ({ id: i, city: i % 17 === 3 ? null : CITIES[r.int(4)], price: i % 13 === 5 ? null : Math.round(r.uniform() * 10000) / 100, n: r.int(9), day: new Date(Date.UTC(2025, 0, 1 + r.int(60))), ok: r.uniform() < 0.5 }));
}
const small = () => [{ name: 'Ann', age: 31, joined: '2024-02-01' }, { name: 'Bo', age: 25, joined: '2023-07-15' }, { name: 'Cy', age: null, joined: '2025-01-09' }, { name: 'Di', age: 40, joined: '2022-11-30' }];
let g = null;
function open(data, options) { if (g) g.dispose(); g = grid(host, data, options); globalThis.g = g; frames(3); g.focus(); frames(2); return g; }
const key = (k, mods = {}) => { keyDown(k, mods); keyUp(k, mods); frames(1); };
const type = (s) => { textInput(s); frames(1); };
const middle = (row, col) => { const b = g.view.rect(row, g.colOf(col)), r = g.view.root.getBoundingClientRect(); return [r.left + b.x + b.w / 2, r.top + b.y + b.h / 2]; };
const range = () => { const { r0, c0, r1, c1 } = g.selection.range; return [r0, c0, r1, c1]; };
const values = (k, from = 0, to = g.rowCount) => Array.from({ length: to - from }, (_, i) => g.source.value(from + i, k));

// --- parts ---
test('places on an axis with sizes of their own', () => {
    const a = new Axis(1000, 20); a.set(3, 50); a.set(10, 0);
    eq([a.offset(3), a.offset(4), a.offset(10), a.offset(11), a.total], [60, 110, 230, 230, 20010]);
    eq([a.at(0), a.at(59), a.at(60), a.at(109), a.at(110), a.at(230), a.at(1e9)], [0, 2, 3, 3, 4, 11, 999]);
    eq([a.next(9, 1), a.next(11, -1), a.next(999, 1)], [11, 9, -1]);
});
test('numbers and dates are read as they are written', () => {
    eq(['1,200.50', '$12', '(3)', '45%', '\u22124', '1e3'].map(readNumber), [1200.5, 12, -3, 0.45, -4, 1000]); check(Number.isNaN(readNumber('12 apples')), 'no number');
    eq(+readValue('2025-03-31', { type: 'date', label: 'Day' }).value, Date.UTC(2025, 2, 31)); check(readValue('soon', { type: 'date', label: 'Day' }).error, 'no date');
    check(readValue('2.5', { type: 'int', label: 'Pieces' }).error, 'not whole'); eq(readValue('  ', { type: 'number' }).value, null);
});
test('cells as text and back', () => {
    const cells = [['a', 'two\nlines', 'say "hi"'], ['', 'tab\there', '3']];
    eq(fromTSV(toTSV(cells)), cells); eq(fromTSV('1\t2\r\n3\t4\r\n'), [['1', '2'], ['3', '4']]); eq(fromTSV('"open'), [['"open']]);
    check(toHTML([['a<b', { text: '5', right: true }]]).includes('<td>a&lt;b</td><td style="text-align:right">5</td>'), 'html');
});

// --- the source ---
test('sorted by several columns, missing ones last, and back', () => {
    const data = rows(500), s = new TableSource(data);
    s.sortBy([{ key: 'city', desc: false }, { key: 'price', desc: true }]);
    for (let i = 1; i < 500; i++) {
        const a = [s.value(i - 1, 'city'), s.value(i - 1, 'price')], b = [s.value(i, 'city'), s.value(i, 'price')];
        check(b[0] === null || (a[0] !== null && a[0] <= b[0]), `city at ${i}`);
        if (a[0] === b[0] && a[1] !== null && b[1] !== null) check(a[1] >= b[1], `price at ${i}`);
    }
    for (const id of [0, 77, 499]) eq(s.idOf(s.rowOf(id)), id);
    s.sortBy([]); eq([0, 1, 2].map((i) => s.idOf(i)), [0, 1, 2]);
});
test('filters by range, values, text and what is missing', () => {
    const data = rows(400), s = new TableSource(data), n = (f) => data.filter(f).length;
    s.filterBy('price', { min: 20, max: 60 }); eq(s.rowCount, n((r) => r.price !== null && r.price >= 20 && r.price <= 60));
    s.filterBy('city', { in: ['Rome', null] }); eq(s.rowCount, n((r) => r.price !== null && r.price >= 20 && r.price <= 60 && (r.city === 'Rome' || r.city === null)));
    s.filterBy('price', null); s.filterBy('city', { text: 'M' }); eq(s.rowCount, n((r) => /m/i.test(r.city || '')));
    s.filterBy('city', { empty: true }); eq(s.rowCount, n((r) => r.city === null));
    s.filterBy('city', null); s.filterBy('day', { min: new Date(Date.UTC(2025, 1, 1)) }); eq(s.rowCount, n((r) => +r.day >= Date.UTC(2025, 1, 1)));
    s.filterBy('day', null); s.filterBy('ok', { in: [true] }); eq(s.rowCount, n((r) => r.ok));
    throws(() => s.filterBy('city', { min: 3 }), /text/); throws(() => s.filterBy('town', { text: 'x' }), /no column/);
});
test('groups, their totals, and where rows are in them', () => {
    const data = rows(300), s = new TableSource(data);
    s.totalsBy({ price: 'sum', n: 'mean', id: 'count' }); s.groupsBy(['city', 'ok']);
    const heads = Array.from({ length: s.rowCount }, (_, i) => s.group(i)).filter(Boolean), rome = heads.find((h) => h.value === 'Rome');
    near(s.total(rome, 'price'), data.filter((r) => r.city === 'Rome').reduce((a, r) => a + (r.price || 0), 0), 1e-6);
    near(s.total(null, 'n'), data.reduce((a, r) => a + r.n, 0) / 300, 1e-9); eq(s.total(null, 'id'), 300);
    eq(heads.filter((h) => h.level === 0).reduce((a, h) => a + h.count, 0), 300); eq(s.rowCount, 300 + heads.length);
    for (const id of [0, 150, 299]) { const row = s.rowOf(id); eq(s.idOf(row), id); eq(s.group(row), null); }
    s.toggle(null, false); eq(s.rowCount, 5); eq(s.rowOf(0), -1);
    s.toggle(s.group(0)); check(s.rowCount > 5, 'one is open');
});
test('distributions count all rows, and those the other filters leave', () => {
    const data = rows(1000), s = new TableSource(data);
    s.filterBy('city', { in: ['Oslo'] });
    const p = s.distribution('price', 10), c = s.distribution('city'), n = s.distribution('n');
    eq(p.bins.reduce((a, b) => a + b.all, 0) + p.missing, 1000); eq(p.bins.reduce((a, b) => a + b.left, 0), data.filter((r) => r.city === 'Oslo' && r.price !== null).length);
    eq(c.values.reduce((a, v) => a + v.left, 0) + c.missing, 1000); eq(n.bins.length, 9); eq(n.bins[4].all, data.filter((r) => r.n === 4).length);
});
test('what is written in is there, and the data given is not touched', () => {
    const data = { a: [1, 2, 3], w: ['x', 'y', null] }, s = new TableSource(data);
    s.write([{ id: 1, key: 'a', value: 2.5 }, { id: 2, key: 'w', value: 'new' }, { id: 0, key: 'w', value: null }]);
    eq([0, 1, 2].map((i) => [s.value(i, 'a'), s.value(i, 'w')]), [[1, null], [2.5, 'y'], [3, 'new']]); eq(data.a[1], 2);
    eq(s.table().rowCount, 3);
});

// --- the grid ---
test('it is drawn, and says what it shows', () => {
    open(small(), { editable: true, totals: { age: 'mean' }, columns: { joined: { type: 'date' } } });
    const c = g.view.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    check(seen.size > 8, `${seen.size} colours`);
    const t = g.describe(); check(/^4 rows, 3 columns/.test(t) && t.includes('Ann | 31 | 2024-02-01'), t); eq(g.totalText(null, g.cols[1], true), 'mean 32.00');
});
test('keys move, extend and jump', () => {
    open(small(), {});
    key('ArrowDown'); key('ArrowRight'); eq([g.selection.row, g.selection.col], [1, 1]);
    key('ArrowDown', { shiftKey: true }); key('ArrowRight', { shiftKey: true }); eq(range(), [1, 1, 2, 2]); eq([g.selection.row, g.selection.col], [1, 1]);
    key('Tab'); eq([g.selection.row, g.selection.col], [1, 2]); key('Tab'); eq([g.selection.row, g.selection.col], [2, 1]);
    key('Escape'); key('Home', { ctrlKey: true }); key('ArrowRight'); key('ArrowDown', { ctrlKey: true }); eq(g.selection.row, 1, 'the end of what is filled');
    key('ArrowDown', { ctrlKey: true }); eq(g.selection.row, 3); key(' ', { ctrlKey: true }); eq(range(), [0, 1, 3, 1]);
    const s = g.summary(); eq([s.count, s.numbers, s.sum], [4, 3, 96]);
});
test('typing changes a cell, and undo takes it back', () => {
    open(small(), { editable: true });
    const heard = []; g.on('edit', (e) => heard.push(e.changes[0]));
    g.select(1, 'age'); type('26'); check(g.editor.on, 'the field is open'); key('Enter');
    eq(g.source.value(1, 'age'), 26); eq([g.selection.row, g.editor.on], [2, false]);
    type('many'); key('Enter'); check(g.editor.on && g.editor.fault, 'no number is refused'); key('Escape'); eq(g.source.value(2, 'age'), null);
    key('z', { ctrlKey: true }); eq(g.source.value(1, 'age'), 25); eq(g.selection.row, 1); key('y', { ctrlKey: true }); eq(g.source.value(1, 'age'), 26);
    key('Delete'); eq(g.source.value(1, 'age'), null); eq(heard.map((c) => [c.value, c.was]), [[26, 25], [25, 26], [26, 25], [null, 26]]);
    g.select(0, 'name'); key('F2'); eq(g.editor.text, 'Ann'); type('a'); key('Tab'); eq(g.source.value(0, 'name'), 'Anna'); eq(g.selection.col, 1);
});
test('a grid that is not to be edited is not', () => {
    open(small(), {}); let refused = 0; g.on('refused', () => refused++);
    type('x'); check(!g.editor.on && refused === 1, 'refused'); key('Delete'); eq(g.source.value(0, 'name'), 'Ann');
});
test('copy gives text and HTML, paste fills and repeats', () => {
    open(small(), { editable: true });
    g.select({ row: 0, col: 'name' }, { row: 1, col: 'age' });
    const b = g.block({ header: true }); eq(b.text, 'Name\tAge\nAnn\t31\nBo\t25'); check(b.html.includes('<th>Name</th>'), b.html);
    let sent = null; g.on('copy', (e) => { sent = e.text; }); check(g.copy(), 'copied'); frames(2); eq(sent, 'Ann\t31\nBo\t25');
    g.select(2, 'name'); g.paste('Xi\t50\nYu\t51'); eq([values('name', 2), values('age', 2)], [['Xi', 'Yu'], [50, 51]]); g.undo(); eq(values('name', 2), ['Cy', 'Di']);
    g.select({ row: 0, col: 'age' }, { row: 3, col: 'age' }); paste('7'); frames(1); eq(values('age'), [7, 7, 7, 7]);
    let bad = null; g.on('invalid', (e) => { bad = e; }); g.paste('1\nx\n3\n4'); eq(values('age'), [1, 7, 3, 4]); eq(bad.faults.length, 1);
});
test('two numbers filled down go on in their step', () => {
    open({ a: [2, 4, 0, 0, 0], w: ['u', 'v', '', '', ''] }, { editable: true });
    g.fill({ r0: 0, c0: 0, r1: 1, c1: 1 }, { r0: 0, c0: 0, r1: 4, c1: 1 }); eq(values('a'), [2, 4, 6, 8, 10]); eq(values('w'), ['u', 'v', 'u', 'v', 'u']);
});
test('the mouse chooses, sorts and resizes', () => {
    open(small(), {});
    click(...middle(1, 'name')); frames(1); eq([g.selection.row, g.selection.col], [1, 0]);
    const [x0, y0] = middle(0, 'name'), [x1, y1] = middle(2, 'age');
    mouseDown(x0, y0); mouseMove(x1, y1); frames(2); mouseUp(x1, y1); frames(1); eq(range(), [0, 0, 2, 1]);
    const hx = middle(0, 'age')[0]; sleep(500); click(hx, 14); frames(2); eq(g.sorts, [{ key: 'age', desc: false }]); eq(values('name', 0, 3), ['Bo', 'Ann', 'Di']);
    sleep(500); click(hx, 14); frames(2); eq(g.sorts, [{ key: 'age', desc: true }]);
    const edge = g.view.colX(1), was = g.X.get(0); sleep(500); mouseDown(edge, 14); mouseMove(edge + 40, 14); frames(1); mouseUp(edge + 40, 14); frames(1); eq(g.X.get(0), was + 40);
});
test('a row stays chosen when the order changes', () => {
    open(rows(2000), {}); g.select(1234, 'price'); const id = g.source.idOf(1234);
    g.sort('price desc'); eq(g.source.idOf(g.selection.row), id); check(g.view.rect(g.selection.row, g.selection.col).seen, 'and is seen');
});
test('the filter panel counts and filters', () => {
    open(rows(800), {}); g.openFilter('city'); frames(4);
    const box = document.querySelector('.gr-filter input[type=checkbox]'); check(box, 'values to tick'); box.click(); frames(2);
    check(g.filters.get('city').in.length === 1 && g.rowCount < 800, 'one city'); g.clearFilters(); eq(g.rowCount, 800);
    g.openFilter('price'); frames(4); check(document.querySelector('.gr-filter canvas'), 'a histogram');
    const lo = document.querySelector('.gr-filter input[type=text]'); lo.value = '50'; lo.dispatchEvent(new Event('change')); frames(1); eq(g.filters.get('price'), { min: 50, max: null }); g.closeFilter();
});
test('groups are opened and closed by keys', () => {
    open(rows(100), { groupBy: 'city', totals: { price: 'sum' } }); const n = g.rowCount;
    check(g.source.group(0), 'a heading first'); g.select(0, 'id'); key('ArrowLeft'); check(g.rowCount < n, 'closed'); key('ArrowRight'); eq(g.rowCount, n);
});
test('the cells in view are elements with roles', () => {
    open(small(), { label: 'People' }); g.select(1, 'age'); advanceTime(300); frames(2);
    const el = document.querySelector('[role=grid]'); eq(el.getAttribute('aria-label'), 'People'); eq(el.querySelectorAll('[role=columnheader]').length, 3); eq(el.querySelectorAll('[role=gridcell]').length, 12);
    eq(el.querySelector('[aria-selected=true]').textContent, '25'); eq(g.view.area.getAttribute('aria-label'), 'Age, row 2, 25');
});
test('more can stand under the names of the columns', () => {
    const drawn = new Set(), headDetail = { height: 40, paint: (view, c, box) => { drawn.add(`${c.key} ${box.h > 0 && box.w > 0}`); }, say: (c) => `about ${c.key}` };
    open(small(), { headDetail }); advanceTime(300); frames(2);
    eq(g.options.headerHeight, 68); eq([...drawn].sort(), ['age true', 'joined true', 'name true']); eq(document.querySelector('[role=columnheader]').getAttribute('aria-description'), 'about name');
});
await test('pages are asked for as they are seen', async () => {
    const asked = [], s = new PagedSource({ columns: ['id'], size: 50, page: async ({ from, count, sort }) => { asked.push(from); return { rowCount: 100000, rows: Array.from({ length: count }, (_, i) => ({ id: sort.length ? 100000 - from - i : from + i })) }; } });
    open(s, {}); await s.settled(); frames(2); eq(g.rowCount, 100000); eq(s.value(3, 'id'), 3);
    g.select(70000, 'id'); frames(2); await s.settled(); eq(s.value(70000, 'id'), 70000); check(asked.length < 6, `${asked.length} pages`);
    g.sort('id desc'); await s.settled(); eq(s.value(0, 'id'), 100000);
});
await test('a page that fails is said, not asked for without end', async () => {
    let asked = 0; const s = new PagedSource({ columns: ['id'], rowCount: 10, page: async () => { asked++; throw new Error('no answer'); } });
    open(s, {}); let why = null; g.on('failed', (e) => { why = e.error; }); s.reset(); frames(3);
    for (let i = 0; i < 20; i++) { await Promise.resolve(); frames(1); }
    check(why && /no answer/.test(why.message), 'said'); check(asked < 8, `${asked} times`);
});
test('a million rows: drawn, sorted and filtered in good time', () => {
    const n = tier(100000, 1000000), r = new Random(1), a = Array.from({ length: n }, () => r.uniform() * 100), b = Array.from({ length: n }, () => CITIES[r.int(4)]);
    open({ a, b }, {}); let t = performance.now();
    const times = []; for (let i = 0; i < 40; i++) { g.view.scrollTo(0, i * 50021); t = performance.now(); g.view.paint(); times.push(performance.now() - t); }
    times.sort((x, y) => x - y); console.log(`       a frame's drawing: ${times[20].toFixed(2)} ms in the middle, ${times[39].toFixed(2)} at most`); check(times[20] < 8, 'drawn in under 8 ms');
    t = performance.now(); g.sort(['b', 'a desc']); console.log(`       sorted in ${Math.round(performance.now() - t)} ms`); check(g.source.value(0, 'b') === 'Bern', 'sorted');
    t = performance.now(); g.filter('a', { min: 25, max: 50 }); console.log(`       filtered in ${Math.round(performance.now() - t)} ms`); near(g.rowCount / n, 0.25, 0.01);
});
if (g) g.dispose();
done('grid');
