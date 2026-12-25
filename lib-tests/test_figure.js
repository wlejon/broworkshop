// What lib/figure promises: numbers that are right, scales with good ticks,
// layout without overlap, check() that finds the faults it names, describe()
// that says what was drawn, outputs that can be read back, and a million
// points in reasonable time.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_figure.js
import { check, done, eq, frames, near, test, throws } from "/lib/kit/test.js";
import * as F from "/lib/figure/index.js";
import { colorScale, closest, formatter, positionScale, say } from "/lib/figure/scales.js";
import { CATEGORICAL, VISIONS, contrast, parse, toHex, toLab, fromLab } from "/lib/figure/color.js";
import { kde, polyfit, quantile, toTable } from "/lib/figure/data.js";
import { timeTicks, writeTime } from "/lib/figure/time.js";
import { overlapDepth, spread, textCorners, textWidth, wrap } from "/lib/figure/text.js";
import { Path, walk } from "/lib/figure/list.js";
import { find, lines } from "/lib/figure/view.js";

const { figure, transform: T } = F;
let s = 7;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd());
const rows = Array.from({ length: 200 }, (_, i) => { const a = gauss(); return { a, b: 2 * a + 1 + 0.2 * gauss(), k: 'xyz'[i % 3], n: i }; });
const rowsOf = (t) => T.rows(T.sort(t, t.names[0])).map((r) => ({ ...r }));
const has = (faults, name) => faults.some((f) => f.fault === name), texts = (out) => { const t = []; walk(out.items, (it, dx, dy) => { if (it.k === 'text') t.push({ ...it, c: textCorners(it, dx, dy) }); }); return t; };

// --- data and numbers ---
test('tables read rows, columns, lists and typed arrays', () => {
    eq(Array.from(toTable([{ a: 1 }, { a: 2 }]).column('a')), [1, 2]);
    eq(toTable({ a: [1, 2, 3], b: [4, 5, 6] }).n, 3);
    eq(toTable(Float32Array.of(3, 4)).names, ['value', 'index']);
    throws(() => toTable({ a: [1], b: [1, 2] }), /has 2 values/);
    const t = bro.table.create({ a: 'f64', k: 'dict' });
    t.insertMany([{ a: 1, k: 'p' }, { a: 2, k: 'q' }, { a: 4, k: 'q' }]);
    eq(Array.from(toTable(t).column('a')), [1, 2, 4]);
    eq(rowsOf(T.group(t, 'k', { n: 'count', m: ['mean', 'a'] })), [{ k: 'p', n: 1, m: 1 }, { k: 'q', n: 2, m: 3 }], 'grouped by the table itself');
});
test('bins, groups, windows and stacks', () => {
    const b = T.bin([1, 2, 2, 3, 9], { x: 'value', bins: [0, 5, 10] });
    eq(Array.from(b.column('count')), [4, 1]);
    const all = T.bin(rows, { x: 'a' });
    eq(Array.from(all.column('count')).reduce((p, q) => p + q, 0), 200, 'every row is in a bin');
    eq(T.group(rows, 'k').n, 3);
    eq(Array.from(T.window([{ v: 1 }, { v: 3 }, { v: 5 }], { m: ['mean', 'v'] }, { size: 2 }).column('m')).slice(1), [2, 4]);
    const st = T.stack([{ x: 1, s: 'a', y: 2 }, { x: 1, s: 'b', y: 3 }], { x: 'x', y: 'y', by: 's' });
    eq([st.row(1).y1, st.row(1).y2], [2, 5]);
    const n = T.stack([{ x: 1, s: 'a', y: 2 }, { x: 1, s: 'b', y: 6 }], { x: 'x', y: 'y', by: 's', offset: 'normalize' });
    eq([n.row(0).y2, n.row(1).y2], [0.25, 1]);
    eq(Array.from(T.sort(rows, '-n').column('n')).slice(0, 2), [199, 198]);
    eq(T.fold([{ d: 1, p: 2, q: 3 }], ['p', 'q']).row(1), { d: 1, key: 'q', value: 3 });
    near(T.normalize([{ v: 4 }, { v: 8 }], 'v').row(1).v, 2);
});
test('quantiles, densities and fits', () => {
    eq(quantile(Float64Array.of(1, 2, 3, 4), 0.5), 2.5);
    const d = kde(rows.map((r) => r.a)), dx = d.x[1] - d.x[0];
    near(d.y.reduce((p, q) => p + q, 0) * dx, 1, 0.01, 'a density has area 1');
    const f = polyfit(rows.map((r) => r.a), rows.map((r) => r.b));
    near(f.slope, 2, 0.05); near(f.intercept, 1, 0.05); check(f.r2 > 0.97, f.r2);
});

// --- scales ---
const lin = (lo, hi, o = {}) => positionScale([{ kind: 'number', values: [lo, hi] }], o, {}).setRange(0, 100);
test('several columns on one axis are series', () => {
    const wide = [{ d: 'a', p: 2, q: 3 }, { d: 'b', p: 4, q: 1 }], P = figure(wide, { x: 'd', y: ['p', 'q'], mark: 'bar' }).prepared;
    eq([P.several, P.table.n, P.source.n, P.spec.color.value, P.table.row(1)], ['y', 4, 2, 'series', { d: 'a', series: 'q', value: 3 }]);
    eq(figure([1, 2, 3], { y: ['x', 'y', 'z'], x: [1, 2, 3], mark: 'dot' }).prepared.several, undefined, 'a list of values is one');
    eq(figure([{ value: 1, a: 2, b: 3, t: 5 }], { x: 't', y: ['a', 'b'], mark: 'dot' }).prepared.table.row(0).value, 1, 'a column of that name stays');
});
test('scales go there and back, and their ticks are round', () => {
    for (const type of ['linear', 'log', 'symlog', 'power', 'sqrt']) { const q = lin(1, 900, { type }); near(q.invert(q.map(37)), 37, 1e-6, type); }
    eq(lin(0, 97).ticks(5).labels, ['0', '20', '40', '60', '80', '100']);
    eq(lin(0, 0.3).ticks(3).labels, ['0', '0.1', '0.2', '0.3']);
    eq(lin(1, 1000, { type: 'log' }).ticks(4).ticks, [1, 10, 100, 1000]);
    eq(lin(0, 10, { reverse: true }).map(0), 100);
    throws(() => lin(1, 2, { type: 'loge' }), /no scale type/);
});
test('numbers are written as a reader would', () => {
    eq([say(12345), say(0.12345), say(-3.5), say(2500000), say(0)], ['12,345', '0.123', '\u22123.5', '2.5M', '0']);
    eq([formatter('.1%')(0.123), formatter('$,.0f')(12345), formatter('s')(1200), formatter('{} km')(3)], ['12.3%', '$12,345', '1.2k', '3 km']);
});
test('a midnight tick is midnight in its zone, over a change of the clocks', () => {
    const lo = Date.UTC(2025, 2, 28), hi = Date.UTC(2025, 3, 2), t = timeTicks(lo, hi, 5, 'Europe/Berlin').ticks;
    check(t.length >= 4, t.length);
    for (const ms of t) eq(writeTime(ms, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'Europe/Berlin'), '00:00');
    eq(timeTicks(Date.UTC(2020, 0, 1), Date.UTC(2024, 0, 1), 4, 'UTC').unit, 'year');
    eq(timeTicks(Date.UTC(2026, 6, 1), Date.UTC(2026, 6, 3), 9, 'UTC', true).ticks.length, 3, 'days have no hours');
});

// --- colour ---
test('the default colours hold for colour-blind readers and on their ground', () => {
    for (const [side, bg] of [['light', '#ffffff'], ['dark', '#14161b']]) {
        const c = CATEGORICAL[side], a = closest(c, ['normal']), b = closest(c, VISIONS);
        check(a.d >= 0.07, `${side}: ${c[a.i]} and ${c[a.j]} are ${a.d} apart`);
        check(b.d >= 0.045, `${side}, ${b.vision}: ${c[b.i]} and ${c[b.j]} are ${b.d} apart`);
        for (const q of c) check(contrast(q, bg) >= 3, `${q} on ${bg} has ${contrast(q, bg)}`);
    }
});
test('colours are read and mixed', () => {
    eq(parse('#f80'), [255, 136, 0, 1]); eq(parse('nonsense'), null); check(parse('rebeccapurple'), 'a named colour');
    eq(toHex(fromLab(toLab('#3a7bd5'))), '#3a7bd5');
    const h = colorScale([{ kind: 'number', values: [-1, 3] }], { type: 'diverging' }, { dark: false, unknown: '#ccc', sequential: 'blues' });
    eq(h.domain, [-3, 3]); eq(h.map(NaN), '#ccc');
});

// --- text and paths ---
test('labels are moved apart, wrapped, and overlap is measured', () => {
    const at = spread([10, 11, 50], 10, 0, 100);
    check(at[1] - at[0] >= 9.999 && at[2] === 50, at);
    eq(spread([1, 2, 3], 10, 0, 20), null);
    check(wrap('one two three four', textWidth('one two ', 12), 12).includes('\n'), 'wraps');
    const box = (x, a) => textCorners({ text: 'label', size: 12, x, y: 0, rotate: a });
    check(overlapDepth(box(0), box(5)) > 5 && overlapDepth(box(0), box(100)) <= 0, 'overlap');
    check(overlapDepth(box(0, -45), box(25, -45)) <= 0, 'turned labels side by side do not overlap');
    check(new Path().sector(0, 0, 5, 10, 0, Math.PI).contains(7, 0) && !new Path().sector(0, 0, 5, 10, 0, Math.PI).contains(-7, 0), 'a sector from the top, clockwise');
    check(!new Path().sector(0, 0, 5, 10, 0, 2 * Math.PI).contains(1, 1), 'a ring has a hole');
});

// --- figures ---
test('a mark is chosen for the data', () => {
    const type = (d, o) => figure(d, o).prepared.layers[0].type;
    eq(type(rows, { x: 'a', y: 'b' }), 'dot'); eq(type(rows, { x: 'a' }), 'histogram'); eq(type(rows, { x: 'k' }), 'bar');
    eq(type(rows, { x: 'k', y: 'b' }), 'box'); eq(type([3, 1, 2]), 'line');
    eq(type([{ d: '2025-01-01', v: 1 }, { d: '2025-01-02', v: 2 }]), 'line');
    throws(() => figure(rows, { x: 'nope', y: 'b' }), /no column "nope".*a, b, k, n/);
    throws(() => figure(rows, { x: 'a', colour: 'k' }), /no option "colour"/);
});
test('a point of a line with gaps on both sides is a dot', () => {
    const dots = (y) => (F.figure({ x: y.map((_, i) => i), y }, { x: 'x', y: 'y', mark: 'line' }).svg().match(/<circle/g) || []).length;
    eq([dots([45, null, 61, 70]), dots([1, 2, 3]), dots([5, null, 7])], [1, 0, 2]);
    eq((F.figure({ x: [1, 2, 3, 3], y: [4, null, 6, 6] }, { x: 'x', y: 'y', mark: 'line' }).svg().match(/<circle/g) || []).length, 2, 'two on one spot are one');
});
test('dots lie where the scales say', () => {
    const p = figure([{ x: 0, y: 0 }, { x: 10, y: 10 }], { x: 'x', y: 'y' }).drawn.panels[0], t = p.targets[0];
    near(t.x[0], p.x.map(0), 1e-9); near(t.y[1], p.y.map(10), 1e-9); check(t.y[1] < t.y[0], 'y goes up');
    const hit = find([p], t.x[1] + 2, t.y[1] + 2);
    eq(hit.i, 1); eq(lines(hit).map((l) => l[1]), ['10', '10']);
});
test('no text overlaps, at any size', () => {
    const long = ['A rather long name', 'Another quite long one', 'Short', 'Middling name', 'The longest name of them all here', 'Six', 'Seventh name', 'Number eight'].map((name, i) => ({ name, v: i + 1 }));
    for (const size of ['column', 'page', 'screen', 'slide']) for (const spec of [{ x: 'name', y: 'v' }, { x: 'v', y: 'name' }]) {
        const f = figure(long, { ...spec, size, title: 'Names of every length' }).check();
        check(!has(f, 'text-overlap') && !has(f, 'text-outside') && !has(f, 'text-small'), `${size}: ${f.text}`);
    }
    const f = figure(rows, { x: 'a', y: 'b', facet: 'k', size: 'page', title: 'Three' }).check();
    check(!has(f, 'text-overlap') && !has(f, 'text-outside'), f.text);
});
test('lines are named at their ends, or by a legend when they do not fit', () => {
    const d = ['one', 'two', 'three'].flatMap((k, j) => Array.from({ length: 10 }, (_, i) => ({ i, v: i * (j + 1), k })));
    const near1 = figure(d, { x: 'i', y: 'v', color: 'k', marks: [F.line()] }).drawn;
    check(near1.direct && ['one', 'two', 'three'].every((k) => texts(near1).some((t) => t.text === k)), 'named at the ends');
    const d2 = d.filter((r) => r.k !== 'one' || r.i < 4), far = figure(d2, { x: 'i', y: 'v', color: 'k', marks: [F.line()] }).drawn;
    check(!far.direct && texts(far).some((t) => t.role === 'legend' && t.text === 'one'), 'a legend');
});

// --- check ---
test('check finds what it says it finds', () => {
    const v = [{ k: 'a', v: 50 }, { k: 'b', v: 52 }];
    check(has(figure(v, { x: 'k', y: { value: 'v', domain: [48, 53] }, mark: 'bar' }).check(), 'truncated-axis'), 'a bar axis cut');
    check(!has(figure(v, { x: 'k', y: 'v', mark: 'bar' }).check(), 'truncated-axis'), 'a whole bar axis');
    check(has(figure(v, { x: 'k', y: { value: 'v', type: 'log', domain: [1, 100] }, mark: 'bar' }).check(), 'log-bars'), 'bars on a log axis');
    check(has(figure(rows, { x: { value: 'a', domain: [0, 1] }, y: 'b' }).check(), 'clipped'), 'marks outside');
    check(has(figure(Array.from({ length: 3000 }, (_, i) => ({ x: i % 5, y: i % 4 })), { x: 'x', y: 'y', marks: [F.dot()] }).check(), 'hidden-points'), 'points under points');
    check(!has(figure(rows, { x: 'a', y: 'b' }).check(), 'hidden-points'), 'points that show');
    check(has(figure(Array.from({ length: 28 }, (_, i) => ({ x: i, y: i, k: 'k' + (i % 14) })), { x: 'x', y: 'y', color: 'k', marks: [F.dot()] }).check(), 'too-many-colours'), 'fourteen colours');
    check(has(figure(rows, { x: 'a', y: 'b', color: { value: 'k', scheme: ['#ff0000', '#fe0402', '#00ff00'] } }).check(), 'colours-alike'), 'two reds');
    check(has(figure(rows, { x: 'a', y: 'b', marks: [F.dot(), F.text({ x: 0, y: 0, text: 'pale', color: '#eeeeee', halo: false })] }).check(), 'contrast'), 'pale text');
    const over = figure(rows, { x: 'a', y: 'b', marks: [F.dot(), F.text({ x: 0, y: 0, text: 'one label', free: true }), F.text({ x: 0.05, y: 0, text: 'on another', free: true })] }).check(), o = over.find((f) => f.fault === 'text-overlap');
    check(o && o.where.w > 0 && o.remedy, 'labels on labels, with where and what to do');
    check(has(figure([{ x: 0, y: 1 }, { x: 5, y: 2 }, { x: 50, y: 3 }], { x: { value: 'x', type: 'log' }, y: 'y' }).check(), 'values-dropped'), 'zero on a log axis');
});

// --- describe ---
test('describe says the numbers that are drawn', () => {
    const d = figure(rows, { x: 'a', y: 'b', title: 'Both rise' }).describe();
    check(/200 points/.test(d.text) && /strong rising relation/.test(d.text) && d.text.startsWith('Both rise'), d.text);
    const l = figure([{ t: 0, v: 10 }, { t: 1, v: 40 }, { t: 2, v: 20 }], { x: 't', y: 'v', mark: 'line' }).describe().panels[0].marks[0].series[0];
    eq([l.first, l.last, l.max], [[0, 10], [2, 20], [1, 40]]);
    const b = figure([{ k: 'a', v: 1 }, { k: 'a', v: 2 }, { k: 'b', v: 5 }], { x: 'k', y: 'v', mark: 'bar' }).describe();
    check(/a 3/.test(b.text) && /b 5/.test(b.text) && /sum of its rows/.test(b.text), b.text);
});

// --- output ---
test('SVG, PNG and PDF', () => {
    const fig = figure(rows, { x: 'a', y: 'b', color: 'k', title: 'Out < in', size: 'column' }), svg = fig.svg();
    check(svg.startsWith('<svg') && svg.includes('Out &lt; in') && (svg.match(/<circle/g) || []).length >= 200 && !/NaN|undefined/.test(svg), svg.slice(0, 300));
    const png = fig.png({ dpi: 300 }), v = new DataView(png.buffer);
    eq([v.getUint32(16), String.fromCharCode(...png.subarray(37, 41)), v.getUint32(41)], [Math.round((322 * 300) / 96), 'pHYs', 11811]);
    const pdf = bro.pdf.open(fig.pdf());
    eq(pdf.pageCount, 1);
    check(pdf.page(1).text().includes('Out < in'), 'the title is text in the PDF');
});
test('a million points', () => {
    const n = 1000000, x = new Float32Array(n), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { x[i] = (i * 0.61803) % 1; y[i] = (i * 0.75487) % 1; }
    const t0 = Date.now(), fig = figure({ x, y }, { x: 'x', y: 'y' });
    fig.canvas(2); const took = Date.now() - t0;
    console.log(`       ${took} ms`);
    check(took < 5000, `${took} ms`);
    const walked = Float64Array.from({ length: n }, (_, i) => Math.sin(i / 5e4));
    walked[500000] = 9;
    const l = figure({ i: Float64Array.from(walked, (_, i) => i), walked }, { x: 'i', y: 'walked', mark: 'line' }).drawn, line = []; walk(l.items, (it) => { if (it.k === 'line' && it.layer) line.push(it); });
    check(line[0].pts.length < 20000, 'a long line is thinned');
    near(Math.min(...line[0].pts.filter((_, i) => i % 2)), l.panels[0].y.map(9), 0.01, 'its one spike is kept');
});

// --- on the page ---
test('hover, brush, links and zoom', () => {
    const a = figure(rows, { x: 'a', y: 'b' }), b = figure(rows, { x: 'n', y: 'b', marks: [F.dot()] });
    document.body.append(a.element, b.element); F.link([a, b]); frames(2);
    let seen = null, brushed = null;
    a.on('hover', (e) => { seen = e; }); b.on('brush', (e) => { brushed = e; });
    const r = a.element.getBoundingClientRect(), t = a.view.out.panels[0].targets[0];
    mouseMove(r.left + t.x[5], r.top + t.y[5]); flush();
    check(seen && seen.row >= 0 && seen.values.a != null, seen);
    check(b.view.pointed && b.view.pointed.has(seen.row), 'the other figure points at the same row');
    const q = a.view.out.panels[0].box;
    mouseMove(r.left + q.x + 5, r.top + q.y + 5); mouseDown(r.left + q.x + 5, r.top + q.y + 5, 0); mouseMove(r.left + q.x + q.w / 2, r.top + q.y + q.h - 5); mouseUp(r.left + q.x + q.w / 2, r.top + q.y + q.h - 5, 0); flush();
    check(a.chosen && a.chosen.size > 0 && a.chosen.size < 200, a.chosen && a.chosen.size);
    eq(b.chosen.size, a.chosen.size, 'the brush is shared'); eq(brushed, null, 'a linked figure does not answer back');
    a.view.reset();
    eq(b.chosen, null);
    const was = a.view.out.panels[0].x.domain.slice();
    a.view.zoom(0.5, q.x + q.w / 2, q.y + q.h / 2); frames(3);
    const now = a.view.out.panels[0].x.domain;
    near(now[1] - now[0], (was[1] - was[0]) / 2, 1e-6, 'zoomed to half');
    eq(a.drawn.panels[0].x.domain, was, 'what is saved stays whole');
});

done('figure');
