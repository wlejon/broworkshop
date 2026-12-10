// Two bars and no more: the rows a filter keeps beside the rest, with no x to
// split them by. No model.
// Run: bro-headless tools/data-lens tools/data-lens/tests/test_sides.js

import { test, eq, check, shot, done } from '/lib/kit/test.js';
import { drawnText, specFrom, specSchema, pointAtAnswer } from '/app/ask.js';
import { groundAnswer } from '/app/evidence.js';

const L = window.__LENS;
const ROWS = [['scene', 'vk', 300, 4], ['scene', 'vk', 500, 8], ['scene', 'js', 100, 2], ['render', 'vk', 200, 6], ['render', '', 100, 1], ['render', 'js', 300, 3], ['dom', 'js', 50, 2], ['boot', 'vk', 70, 2]];
const load = () => L.load('module,kind,lines,price\n' + ROWS.map((r) => r.join(',')).join('\n'), { format: 'csv', name: 'files' });
const where = [{ field: 'kind', op: '=', value: 'vk' }];
const page = () => document.querySelector('#view').textContent;
const pick = (id, value) => { const el = document.querySelector(id); el.value = value; el.dispatchEvent(new Event('change')); };
const threw = (f) => { try { f(); return ''; } catch (e) { return e.message; } };

test('the two sides, named and measured', () => {
    load();
    L.apply({ view: 'bar', y: 'lines', agg: 'avg', where, versus: 'the rest', title: 'Are the vk files longer?' });
    const r = L.report(), m = r.manifest;
    eq(JSON.stringify(m.versus.rows), '[["kind = \\"vk\\"",267.5,137.5,1.95]]', 'an empty kind is of the rest');
    eq(JSON.stringify(m.sides), '["kind = \\"vk\\"","the rest"]', 'both are named');
    eq(r.findings.map((f) => f.kind).join(), '', 'and nothing is wrong');
    eq(m.drawn.filter((d) => d.kind === 'label').length, 2, 'a label each');
    eq(m.drawn.filter((d) => d.kind !== 'label').length, 2, 'a bar each');
    check(m.seen.missing === 0 && m.seen.invisible === 0, 'bro.eye finds them all: ' + JSON.stringify(m.seen));
    check(/4 of 8 rows against the rest/.test(page()) && /the first is 1\.95x the second/.test(page()), 'the page says so: ' + page());
    const said = drawnText(m);
    check(/two bars: average lines of the 4 rows where kind = "vk": 267\.5; of the other 4 rows: 137\.5 \(the first is 1\.95x the second\)/.test(said) && /price 5 against 2/.test(said), 'and the companion: ' + said);
    shot('sides');
});

test('an answer read off two bars', () => {
    const views = [{ manifest: L.report().manifest }];
    const marks = (t) => groundAnswer(t, views, drawnText).flatMap((s) => s.missing.concat(s.mispaired.map((p) => p.text), s.notExtreme.map((p) => p.text))).join();
    eq(marks('Yes: the vk files average 267.5 lines against 137.5 for the rest, nearly double.'), '', 'right');
    eq(marks('Yes: the vk files average 267.5 lines against 150 for the rest.'), '150', 'wrong');
});

test('counts, totals and what can\'t be drawn', () => {
    L.apply({ view: 'bar', agg: 'count', where: [{ field: 'lines', op: '>', value: '100' }], versus: 'the rest' });
    eq(JSON.stringify(L.report().manifest.versus.rows[0].slice(1)), '[4,4,1]', 'rows of each side');
    L.apply({ view: 'bar', y: 'price', agg: 'sum', where, versus: 'the rest' });
    check(L.report().findings.some((f) => f.kind === 'sum-means-nothing'), 'a total price, two bars or many');
    check(/needs an x field; without one, bars are the two sides of a filter/.test(threw(() => L.apply({ view: 'bar', y: 'lines', agg: 'avg' }))), 'bars of nothing');
    check(/a line view needs an x field/.test(threw(() => L.apply({ view: 'line', y: 'lines', agg: 'avg' }))), 'a line of nothing');
    L.apply({ view: 'bar', y: 'lines', agg: 'avg', where: [{ field: 'lines', op: '>', value: '0' }], versus: 'the rest' });
    check(L.report().findings.some((f) => f.kind === 'nothing-drawn' && /one side has nothing to compare/.test(f.message)), 'every row kept: no other side');
});

test('what the model writes for it', () => {
    load();
    check(specSchema({ fields: [{ name: 'lines', kind: 'number' }] }).properties.x.enum.includes(''), 'x may be empty');
    const spec = specFrom({ view: 'bar', x: '', y: 'lines', agg: 'avg', versus: 'the rest', where, highlight: ['the rest'], scale: 'linear' });
    eq(JSON.stringify(spec), JSON.stringify({ view: 'bar', y: 'lines', agg: 'avg', versus: 'the rest', where }), 'two bars, neither dimmed');
    const other = specFrom({ view: 'bar', x: '', y: 'lines', agg: 'avg', versus: 'price', where });
    eq(other.versus, 'the rest', 'no x means the two sides, whatever it set beside them');
    const lens = { pins: () => [], apply: () => { throw new Error('redrawn'); }, heal: () => null };
    L.apply(spec);
    eq(pointAtAnswer(lens, { manifest: L.report().manifest, spec }, 'The vk files are longer than the rest.'), null, 'nothing to point at');
});

test('the controls offer it, and leave it whole', () => {
    load();
    L.apply({ view: 'bar', x: 'module', y: 'lines', agg: 'avg', where });
    pick('#x-field', '');
    eq(JSON.stringify(L.report().manifest.sides), '["kind = \\"vk\\"","the rest"]', 'from the x menu');
    eq(document.querySelector('#x-field').value, '', 'which says so');
    eq(document.querySelector('#versus-field').value, 'the rest', 'and so does beside');
    pick('#versus-field', '');
    const s = L.report();
    check(s.spec.x === 'module' && !s.manifest.sides, 'bars of one side need an x: ' + s.spec.x);
    L.apply({ view: 'table' });
    for (const v of ['line', 'scatter', 'bar']) {
        Array.from(document.querySelectorAll('#view-seg button')).find((b) => b.textContent === { line: 'lines', scatter: 'scatter', bar: 'bars' }[v]).click();
        check(L.report().manifest.view === v && !L.report().manifest.empty, v + ' from a table picks its fields');
    }
});

test('a filter that keeps nothing says where its word is', () => {
    L.load('module,file,lines\nscene,scene/vulkan/a.cpp,10\nscene,scene/vulkan/b.cpp,20\nwebgl,webgl/Vulkan_x.cpp,30\ndom,dom/c.cpp,40', { format: 'csv', name: 'files' });
    const empty = (w) => { L.apply({ view: 'table', where: w }); const f = L.report().findings.find((x) => x.kind === 'filter-empty'); return f ? f.message : ''; };
    const said = empty([{ field: 'module', op: '=', value: 'vulkan' }]);
    check(/but file contains "vulkan" in 3 rows: filter on that instead; module holds "scene"/.test(said), said);
    check(!/instead/.test(empty([{ field: 'module', op: '=', value: 'audio' }])), 'in no field');
    check(!/instead/.test(empty([{ field: 'module', op: '=', value: 'dom' }, { field: 'lines', op: '>', value: '100' }])), 'the word is there, and the number is what fails');
});

test('an average over days starts again after a closure, and says it is one', () => {
    const days = Array.from({ length: 30 }, (_, i) => [new Date(Date.UTC(2025, 8, 1 + i)).toISOString().slice(0, 10), i < 10 ? 100 : 40]).filter((_, i) => i < 10 || i >= 20);
    L.load('date,revenue\n' + days.map((r) => r.join(',')).join('\n'), { format: 'csv', name: 'shop' });
    L.apply({ view: 'line', x: 'date', y: 'revenue', agg: 'sum', smooth: 7 });
    const m = L.report().manifest, l = m.lines[0];
    eq(JSON.stringify(l.first), '["2025-09-07",100]', 'a week of days before the first');
    eq(JSON.stringify(l.gapEdges), '[[["2025-09-10",100],["2025-09-21",40]]]', 'the first day back is its own');
    check(/every value below is the average of the last 7 days up to it/.test(drawnText(m)), 'the companion is told');
    L.apply({ view: 'line', x: 'date', y: 'revenue', agg: 'sum' });
    check(!/every value below is the average/.test(drawnText(L.report().manifest)), 'and only then');
});

test('a title names the longer field, and short names may follow their number', () => {
    L.load('kind,lines,comment_lines\ncpp,300,20\ncpp,394,30\njs,472,10\nmm,142,5', { format: 'csv', name: 'files' });
    const kinds = (title) => { L.apply({ view: 'bar', x: 'kind', y: 'comment_lines', agg: 'avg', title }); return L.report().findings.map((f) => f.kind).join(); };
    eq(kinds('Average comment lines per kind'), '', 'comment_lines, as drawn');
    eq(kinds('Average lines per kind'), 'title-mismatch', 'lines is another field');
    L.apply({ view: 'bar', x: 'kind', y: 'lines', agg: 'avg' });
    const views = [{ manifest: L.report().manifest }];
    const marks = (t) => groundAnswer(t, views, drawnText).flatMap((s) => s.mispaired.map((w) => w.text)).join();
    eq(marks('Files average 347 for cpp files, 472 for js, and 142 for mm.'), '', 'each is its own');
    eq(marks('Files average 347 for cpp files, 142 for js.'), '142', 'that is mm\'s');
});

test('a marked point\'s label stands clear of the point', () => {
    const day = (i) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    L.load('date,price\n' + Array.from({ length: 120 }, (_, i) => `${day(i)},${i === 60 ? 950 : i === 62 ? 900 : 9.5}`).join('\n'), { format: 'csv', name: 'prices' });
    const shown = (spec) => { L.apply(Object.assign({ view: 'line', x: 'date', y: 'price', agg: 'max' }, spec)); return L.report(); };
    const clash = (r) => r.findings.filter((f) => f.kind === 'labels-collide').map((f) => f.message).join();
    for (const scale of ['log', 'linear']) {
        const r = shown({ scale, highlight: [day(60), day(62)] });
        eq(clash(r), '', scale + ': at the top of the plot, two days apart');
        const over = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        const d = r.manifest.drawn;
        eq(d.length, 4, 'two points and two labels');
        check(!d.some((a, i) => d.some((b, j) => j > i && over(a, b))), 'none on another: ' + JSON.stringify(d.map((k) => [k.id, Math.round(k.x), Math.round(k.y)])));
        if (scale === 'log') shot('marked-points');
    }
    check(/highlight fewer/.test(clash(shown({ highlight: Array.from({ length: 24 }, (_, i) => day(50 + i)) }))), 'too many to keep apart is said');
});

test('rows missing are not days missing', () => {
    const notes = [{ text: 'store Harbour has no rows on the 14 days 2025-09-08 to 2025-09-21; at its usual 5 a day that is about 70 rows missing' }];
    const wrong = (t) => groundAnswer(t, [], drawnText, notes).flatMap((s) => s.wrongUnit.map((w) => w.text)).join();
    eq(wrong('Harbour has no rows for 14 days, about 70 missing days.'), '70 missing days', 'those are rows');
    eq(wrong('Harbour has no rows for 14 days, about 70 rows missing.'), '', 'right');
});

done();
