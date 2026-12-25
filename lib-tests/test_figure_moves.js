// lib/figure in motion: transitions that depend on their time alone and match
// rows, bars and lines; brushes of marks that sum rows up; figures turned in
// three dimensions; and the marks and data that are counted or read another way.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_figure_moves.js
import { check, done, eq, frames, near, test, waitFor } from "/lib/kit/test.js";
import * as F from "/lib/figure/index.js";
import { walk } from "/lib/figure/list.js";
import { rowsOf } from "/lib/figure/rows.js";
import { frame } from "/lib/frame/table.js";

const { figure, transition, transform: T } = F;
let s = 11;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd());
const leaves = (f, ok) => { const out = []; walk(f.items, (it) => { if (ok(it)) out.push(it); }); return out; };
const people = [{ who: 'ann', a: 1, b: 9, g: 'p' }, { who: 'bo', a: 5, b: 2, g: 'q' }, { who: 'cy', a: 9, b: 5, g: 'p' }];
/** Only these figures on the page, so that the mouse can reach them. */
const page = (...figures) => { document.body.textContent = ''; document.body.append(...figures.map((f) => f.element)); frames(2); };
const drag = (fig, x0, y0, x1, y1) => {
    const { left, top } = fig.element.getBoundingClientRect();
    mouseMove(left + x0, top + y0); mouseDown(left + x0, top + y0, 0); mouseMove(left + (x0 + x1) / 2, top + (y0 + y1) / 2); mouseMove(left + x1, top + y1); mouseUp(left + x1, top + y1, 0); flush();
};
/** What an SVG says in numbers: its pictures' bytes could spell anything. */
const plain = (svg) => svg.replace(/href="[^"]*"/g, '');

// --- transitions ---
test('a transition is its two figures at the ends, and the same each time between', () => {
    const a = figure(people, { x: 'a', y: 'b', marks: [F.dot()] }), b = figure(people, { x: 'b', y: 'a', marks: [F.dot()] }), c = transition(a, b);
    check(c.at(0).items === a.drawn.items && c.at(1).items === b.drawn.items, 'the ends are the figures');
    c.at(0.8);
    eq(c.svg(0.35), transition(a, b).svg(0.35), 'time alone decides');
    check(!/NaN|undefined/.test(c.svg(0.35)), 'every number is one');
    const v = new DataView(c.png(0.5, { dpi: 96 }).buffer);
    eq([v.getUint32(16), v.getUint32(20)], [760, 470]);
});
test('rows go to where the same rows are, by a key where there is one', () => {
    const later = [people[2], { ...people[0], a: 3, b: 3 }, { who: 'di', a: 6, b: 6, g: 'q' }], spec = { x: { value: 'a', domain: [0, 10] }, y: { value: 'b', domain: [0, 10] }, marks: [F.dot()] };
    const a = figure(people, spec), b = figure(later, spec), c = transition(a, b, { key: 'who', ease: 'linear' }), [p, q] = [a.drawn.panels[0], b.drawn.panels[0]];
    const [into, out] = leaves(c.at(0.5), (it) => it.k === 'dots');
    near(into.x[1], (p.x.map(1) + q.x.map(3)) / 2, 1e-6, 'ann is half way'); near(into.y[1], (p.y.map(9) + q.y.map(3)) / 2, 1e-6);
    near(into.x[0], q.x.map(9), 1e-6, 'cy stays');
    near(into.x[2], q.x.map(6), 1e-6, 'di grows in its place'); check(into.r[2] < into.r[0], 'and is small yet');
    eq(out.x.length, 1); near(out.x[0], p.x.map(5), 1e-6, 'bo shrinks in its place');
});
test('bars are matched by category, new ones rise from zero', () => {
    const a = figure([{ k: 'a', v: 4 }, { k: 'b', v: 8 }], { x: 'k', y: { value: 'v', domain: [0, 10] }, mark: 'bar' }), b = figure([{ k: 'b', v: 2 }, { k: 'a', v: 6 }, { k: 'c', v: 10 }], { x: 'k', y: { value: 'v', domain: [0, 10] }, mark: 'bar' });
    const h = (f, i) => { const t = f.drawn.panels[0].targets[0]; return t.h[i]; }, tall = (it) => { if (it.k === 'rect') return it.h; return it.d.box()[3]; };
    const now = leaves(transition(a, b, { ease: 'linear' }).at(0.5), (it) => it.role === 'mark').map(tall);
    eq(now.length, 3);
    near(now[0], (h(a, 1) + h(b, 0)) / 2, 0.01, 'b falls'); near(now[1], (h(a, 0) + h(b, 1)) / 2, 0.01, 'a rises'); near(now[2], h(b, 2) / 2, 0.01, 'c comes up');
});
test('lines, areas, histograms, facets and marks of other kinds go into each other', () => {
    const d = ['u', 'v'].flatMap((k, j) => Array.from({ length: 20 }, (_, i) => ({ i, y: Math.sin(i / 3 + j) + j * 2 + 2, k }))), more = [...d, ...Array.from({ length: 20 }, (_, i) => ({ i: i + 20, y: 3, k: 'u' }))];
    const base = { x: 'i', y: 'y', color: 'k' }, rows = Array.from({ length: 300 }, () => ({ a: gauss(), b: gauss(), k: rnd() < 0.5 ? 'u' : 'v' }));
    const pairs = {
        longer: [figure(d, { ...base, marks: [F.line()] }), figure(more, { ...base, marks: [F.line()] })],
        smooth: [figure(d, { ...base, marks: [F.line()] }), figure(d, { ...base, marks: [F.line({ curve: 'smooth' })] })],
        stacked: [figure(d, { ...base, marks: [F.area()] }), figure(d, { ...base, marks: [F.area({ layout: 'normalize' })] })],
        bins: [figure(rows, { x: 'a', marks: [F.histogram({ bins: 10 })] }), figure(rows, { x: 'a', marks: [F.histogram({ bins: 25 })] })],
        parted: [figure(rows, { x: 'a', y: 'b' }), figure(rows, { x: 'a', y: 'b', facet: 'k' })],
        other: [figure(rows, { x: 'k', y: 'b', marks: [F.box()] }), figure(rows, { x: 'k', y: 'b', marks: [F.violin()] })],
        cloud: [figure(rows, { x: 'a', y: 'b', marks: [F.dot({ raster: 10 })] }), figure(rows, { x: 'b', y: 'a', marks: [F.dot({ raster: 10 })] })],
        dark: [figure(rows, { x: 'a', y: 'b' }), figure(rows, { x: 'a', y: 'b', theme: 'dark', title: 'By night' })],
    };
    for (const [name, [a, b]] of Object.entries(pairs)) for (const t of [0.02, 0.5, 0.98]) {
        const c = transition(a, b);
        check(c.at(t).items.length > 3 && !/NaN|undefined/.test(plain(c.svg(t))), `${name} at ${t}`);
    }
    const [a, b] = pairs.parted, dots = leaves(transition(a, b).at(0.5), (it) => it.k === 'dots');
    eq(dots.reduce((n, it) => n + it.x.length, 0), 300, 'every row moves to its panel, once');
});
test('on the page a figure moves to its next state and is it at the end', () => {
    const fig = figure(people, { x: 'a', y: 'b', marks: [F.dot()] });
    page(fig);
    let over = null;
    fig.set({ x: 'b', y: 'a' }, { over: 200 }); fig.moving.then((v) => { over = v; });
    check(fig.view.playing, 'it is on its way');
    waitFor(() => over !== null, 'the end');
    eq(over, true); check(!fig.view.playing);
    near(fig.view.out.panels[0].targets[0].x[0], fig.drawn.panels[0].x.map(9), 1e-6);
});

// --- brushes ---
const many = Array.from({ length: 400 }, (_, i) => ({ v: gauss(), w: gauss(), k: 'xyz'[i % 3], i }));
test('marks that sum rows up know them', () => {
    const marks = { bar: [F.bar(), { x: 'k' }], histogram: [F.histogram(), { x: 'v' }], box: [F.box({ outliers: false }), { x: 'k', y: 'v' }], violin: [F.violin(), { x: 'k', y: 'v' }], hexbin: [F.hexbin({ bins: 8 }), { x: 'v', y: 'w' }], heatmap: [F.heatmap({ bins: 6 }), { x: 'v', y: 'w' }], density: [F.density(), { x: 'v' }], ecdf: [F.ecdf(), { x: 'v' }], ridgeline: [F.ridgeline(), { x: 'v', y: 'k' }] };
    for (const [name, [mark, spec]] of Object.entries(marks)) {
        const out = figure(many, { ...spec, marks: [mark] }).drawn, seen = new Set();
        for (const t of out.panels[0].targets) for (let i = 0, n = t.k === 'shapes' ? t.d.length : t.x.length; i < n; i++) for (const r of rowsOf(t, i)) seen.add(r);
        eq(seen.size, 400, name);
    }
});
test('a brush over bars chooses their rows, and other figures show their part', () => {
    const a = figure(many, { x: 'k', marks: [F.bar()] }), b = figure(many, { x: 'v', marks: [F.histogram()] });
    page(a, b); F.link([a, b]);
    const p = a.view.out.panels[0], t = p.targets[0];
    drag(a, t.x[0] + 2, p.box.y + 20, t.x[0] + t.w[0] - 2, p.box.y + 60);
    const k = many[[...a.chosen][0]].k;
    eq([a.chosen.size, [...a.chosen].every((r) => many[r].k === k)], [many.filter((r) => r.k === k).length, true]);
    eq(b.chosen.size, a.chosen.size, 'the histogram has the same rows');
    const px = () => { const c = b.view.top, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };
    check(px() > 1000, 'and draws them'); a.view.reset(); eq(b.chosen, null); eq(px(), 0);
});
test('a key links figures of different data', () => {
    const a = figure(people, { x: 'a', y: 'b', marks: [F.dot()] }), b = figure([{ who: 'cy', n: 1 }, { who: 'ann', n: 2 }, { who: 'ann', n: 3 }], { x: 'n', y: 'n', marks: [F.dot()] });
    F.link([a, b], { key: 'who' });
    a.choose([0]);
    eq([...b.chosen], [1, 2]);
});

// --- three dimensions ---
test('a surface is turned by dragging and stays between its frame\'s edges', () => {
    const fig = figure([], { marks: [F.surface({ f: (x, y) => x * y, x: [-1, 1], y: [-1, 1], steps: 12, turn: 30, tilt: 30 })] });
    page(fig);
    const b = fig.view.out.panels[0].box, x = b.x + b.w / 2, y = b.y + b.h / 2;
    drag(fig, x, y, x + 50, y + 20); frames(3);
    const now = fig.view.out.panels[0].p.space;
    near(now.turn, 10, 1e-6); near(now.tilt, 36, 1e-6);
    fig.view.zoom(0.5, x, y); frames(3); near(fig.view.out.panels[0].p.space.near, 2, 1e-6);
    near(fig.drawn.panels[0].p.space.turn, 30, 1e-6, 'what is saved is as the spec says');
    check(fig.svg({ view: { turn: 80 } }) !== fig.svg(), 'or as a view does');
    fig.view.reset(); frames(3); near(fig.view.out.panels[0].p.space.turn, 30, 1e-6);
});

// --- marks and data ---
test('qq puts normal values on its line', () => {
    const out = figure(many, { y: 'v', marks: [F.qq()] }).drawn, l = out.panels[0].cell.layers, line_ = l.find((q) => q.kind === 'line'), dots = l.find((q) => q.kind === 'dot');
    const slope = (line_.y.values[60] - line_.y.values[0]) / (line_.x.values[60] - line_.x.values[0]);
    near(slope, 1, 0.15, 'the line\'s slope is the deviation');
    let far = 0;
    for (let i = 0; i < dots.n; i++) if (Math.abs(dots.y.values[i] - (line_.y.values[30] + slope * dots.x.values[i])) > 0.5) far++;
    check(far < 12, `${far} far from the line`);
    eq(many[dots.rows[0]].v, Math.min(...many.map((r) => r.v)), 'its first dot is the least row');
});
test('tables and queries of lib/frame are data as they are', () => {
    const t = frame({ day: ['2025-01-03', '2025-01-01', '2025-01-02'], n: [3, 1, 2], k: ['a', 'b', 'a'] }), q = t.filter('n > 1').sort('n');
    eq(Array.from(figure(t, { x: 'day', y: 'n' }).prepared.table.column('n')), [3, 1, 2]);
    const f = figure(q, { x: 'k', y: 'n', mark: 'bar' });
    eq(f.prepared.table.n, 2); check(/a 5/.test(f.describe().text), f.describe().text);
});
test('many rows are counted whole, on the GPU or not', () => {
    const n = 60000, x = Float64Array.from({ length: n }, gauss), y = Float64Array.from({ length: n }, gauss);
    const hex = figure({ x, y }, { x: 'x', y: 'y', marks: [F.hexbin()] }).drawn.panels[0].cell.layers[0];
    eq(Array.from(hex.color.values).reduce((p, q) => p + q, 0), n);
    const d = figure({ x }, { x: 'x', marks: [F.density()] }).drawn.panels[0].cell.layers[0], top = Math.max(...d.y2.values);
    near(top, 0.3989, 0.02, 'the height of a normal density');
});
test('bands between contours have a colour each, and equal axes a frame to fit', () => {
    const f = figure([], { x: { label: 'x' }, y: { label: 'y' }, equal: true, marks: [F.contour({ f: (a, b) => a + b, x: [-4, 4], y: [-3, 3], fill: true })] }).drawn, p = f.panels[0];
    check(new Set(leaves(f, (it) => it.role === 'mark' && it.k === 'path').map((it) => it.fill)).size > 5, 'more than one colour');
    eq(p.x.domain, [-4, 4]); near(p.box.w / 8, p.box.h / 6, 1e-6);
});

done('figure moves');
