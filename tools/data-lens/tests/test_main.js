// Data Lens — the heal loop end to end: findings name what a view gets wrong
// against the data, fixes clear them, and a choice the person made is never
// undone by a fix.

import { check, eq, frames, clickOn, test, done, shot, waitFor } from '/lib/kit/test.js';
import { groundAnswer, askGrounded, tidy } from '/app/evidence.js';
import { drawnText, askData, specFrom, pointAtAnswer } from '/app/ask.js';

frames(4);
const L = window.__LENS;
const kinds = () => L.report().findings.map((f) => f.kind);

test('boot: sample profiled and charted', () => {
    const r = L.report();
    eq(r.name, 'cities.csv', 'sample loaded');
    eq(L.state.data.prof.fields.length, 8, '8 fields profiled');
    eq(L.state.data.prof.byName.region.kind, 'category', 'region is a category');
    eq(L.state.data.prof.byName.population.kind, 'number', 'population is a number');
    eq(r.spec.view, 'bar', 'category + number picks bars');
    check(!kinds().includes('overflow-clip'), 'the canvas fits its view');
});

test('a bar too short to see is a finding; heal switches to a log scale', () => {
    check(kinds().includes('marks-invisible'), 'Tuvalu-sized bar reported: ' + kinds().join(','));
    const h = L.heal();
    check(h.steps.length >= 1, 'heal took a step');
    eq(L.report().spec.scale, 'log', 'scale is now log');
    check(!kinds().includes('marks-invisible'), 'no invisible bars left');
    shot('bars-healed');
});

test('a choice the person made blocks the fix that would undo it', () => {
    L.set({ scale: 'linear' }, { pin: true });
    const f = L.report().findings.find((x) => x.kind === 'marks-invisible');
    check(!!f, 'still reported under the pinned linear scale');
    check(f.blockedBy && f.blockedBy.includes('pin:scale'), 'its fix is blocked by the scale pin');
    L.heal();
    eq(L.report().spec.scale, 'linear', 'heal kept the person\'s linear scale');
    // Beside it, the honest alternative: drawn, checked, and one click away.
    const alt = L.report().alt;
    check(alt && alt.keys.includes('scale'), 'an alternative with the scale changed: ' + JSON.stringify(alt));
    eq(alt.spec.scale, 'log', 'on a log scale');
    check(!document.querySelector('#alt').hidden, 'shown beside the view');
    check(!kinds().includes('overflow-clip'), 'the main view still fits with the strip below it');
    shot('alt-beside-pin');
    clickOn('#alt-use');
    frames(1);
    eq(L.report().spec.scale, 'log', 'one click adopts it');
    check(!L.report().pins.includes('scale'), 'and the scale is no longer pinned');
    check(document.querySelector('#alt').hidden, 'the strip goes away');
    L.unpin();
});

test('too many categories: crowded labels heal without dropping data silently', () => {
    L.set({ x: 'city', topN: 0, scale: 'log' });
    frames(1);
    check(kinds().includes('labels-collide'), 'colliding city labels reported: ' + kinds().join(','));
    L.heal();
    const m = L.report().manifest;
    eq(m.seen.labelClashes, 0, 'bro.eye sees no label clashes after heal');
    eq(m.seen.invisible + m.seen.missing, 0, 'and every bar on screen');
    check(m.categoriesShown === m.categoriesTotal || m.otherBucket, 'nothing left out without an "other" bar');
    shot('cities-healed');
});

test('an axis that cuts data off is reported and fixed', () => {
    L.set({ x: 'region', scale: 'linear', yDomain: [0, 20000000] });
    check(kinds().includes('axis-cuts-data'), 'clipped regions reported');
    L.heal();
    eq(L.report().manifest.clipped, 0, 'axis covers the data after heal');
});

test('table: numbers show the precision the data has; cut-off text heals', () => {
    clickOn('#view-seg button[data-value="table"]');
    frames(2);
    const cell = (field) => document.querySelector(`td[data-field="${field}"]`).textContent;
    eq(cell('growth_pct'), '0.021', 'growth_pct at its own 3 decimals');
    eq(cell('area_km2'), '2,194.0', 'area_km2 at the 1 decimal its data carries (2.4), not 2');
    eq(cell('founded'), '1457', 'a year has no thousands separator');
    const k = kinds();
    check(!k.includes('rounded-together'), 'nothing rounded by default: ' + k.join(','));
    check(!k.includes('text-contrast'), 'the view\'s own text is legible: ' + k.join(','));
    check(k.includes('text-truncated'), 'notes are cut off: ' + k.join(','));
    eq(L.report().findings.find((f) => f.kind === 'text-truncated').field, 'note', 'truncation mapped to the note column');
    L.heal();
    frames(2);
    check(!kinds().includes('text-truncated'), 'notes wrap: ' + kinds().join(','));
    eq(L.report().spec.view, 'table', 'the person\'s table choice stands');
    shot('table-healed');
});

test('rounding the person asked for is reported but kept until they unpin', () => {
    L.set({ decimals: { growth_pct: 1 } }, { pin: true });
    const f = L.report().findings.find((x) => x.kind === 'rounded-together');
    check(!!f, 'growth_pct at 1 decimal merges values');
    check(f.blockedBy && f.blockedBy.includes('pin:decimals'), 'blocked by the decimals pin');
    L.heal();
    eq(L.report().spec.decimals.growth_pct, 1, 'heal kept 1 decimal');
    L.unpin();
    L.heal();
    check(L.report().spec.decimals.growth_pct >= 3, 'after unpin heal restores the precision');
    check(!kinds().includes('rounded-together'), 'nothing rounded together');
});

test('json with nested records loads as a flattened table', () => {
    const r = L.load(JSON.stringify({ meta: { v: 1 }, items: [
        { id: 1, name: 'a', pos: { x: 1.5, y: 2 }, tags: ['p', 'q'] },
        { id: 2, name: 'b', pos: { x: 3.25, y: 4 }, tags: [] },
        { id: 3, name: 'a', pos: { x: 0.5, y: null } },
    ] }));
    eq(r.format, 'json', 'sniffed json');
    const names = L.state.data.prof.fields.map((f) => f.name);
    check(names.includes('pos.x') && names.includes('pos.y'), 'nested fields flattened: ' + names.join(','));
    eq(names.length, 5, 'exactly the five flattened fields: ' + names.join(','));
    eq(L.state.data.prof.rows, 3, '3 records');
});

test('watching a file: new rows redraw the person\'s view and surface what it now gets wrong', () => {
    const fs = require('fs');
    const dir = bro.app.cacheDir || require('os').tmpdir();
    fs.mkdirSync(dir, { recursive: true });
    const path = dir.replace(/\\/g, '/') + '/lens-watch.csv';
    fs.writeFileSync(path, 'team,points\nred,10\nblue,14\ngreen,9\n');
    const w = L.watch(path);
    L.set({ view: 'bar', x: 'team', y: 'points', agg: 'sum', yDomain: [0, 20] }, { pin: true });
    check(!kinds().includes('axis-cuts-data'), 'fits at first');
    // An edit, the way a script would append: and the pinned axis can't hold it.
    fs.appendFileSync(path, 'blue,30\nyellow,4\n');
    const box = {};
    w.check().then((ev) => { box.ev = ev; }, (e) => { box.e = e; });
    waitFor(() => box.ev !== undefined || box.e, 'the reload', 10000);
    if (box.e) throw box.e;
    eq(box.ev.diff.rowsAfter, 5, 'five rows now');
    eq(L.report().spec.view, 'bar', 'the person\'s view kept');
    eq(L.report().spec.x, 'team', 'and its fields');
    check(L.report().pins.includes('yDomain'), 'and pins');
    check(box.ev.diff.fresh.some((f) => f.kind === 'axis-cuts-data'), 'the new rows break the pinned axis: ' + box.ev.diff.fresh.map((f) => f.kind));
    check(!document.querySelector('#lens-change').hidden, 'the change is announced');
    shot('watch');
    w.stop();
    L.sample('cities');
});

test('categories inside path-like ids become fields: the library in libraries/d3/cases/01', () => {
    const rows = [];
    const libs = ['d3', 'chartjs', 'threejs'];
    for (let i = 0; i < 24; i++) rows.push(JSON.stringify({ id: `${i % 4 ? 'libraries' : 'features'}/${libs[i % 3]}/cases/${String(i).padStart(2, '0')}-case`, ms: 100 + i }));
    L.load(rows.join('\n'), { format: 'ndjson', name: 'runs' });
    const by = L.state.data.prof.byName;
    check(by['id[1]'] && by['id[1]'].kind === 'category', 'id[1] is a category: ' + Object.keys(by).join(','));
    eq(by['id[1]'].distinct, 3, 'three libraries');
    eq(by['id[1]'].derivedFrom.field, 'id', 'from id');
    check(by['id[0]'] && by['id[0]'].distinct === 2, 'the suite too');
    check(!by['id[2]'], '"cases" is the same everywhere: not a field');
    check(!by['id[3]'], 'the case names are each row\'s own: not a field');
    L.set({ view: 'bar', x: 'id[1]', y: 'ms', agg: 'avg' });
    eq(L.report().manifest.series.length, 3, 'bars by library');
    // A grouped table: one row per library, the average of each measure beside its count.
    L.set({ view: 'table', group: 'id[1]', agg: 'avg', columns: ['id[1]', 'ms'], sort: { field: 'ms', dir: 'desc' } });
    const m = L.report().manifest;
    eq(m.groupedBy, 'id[1]', 'grouped by library');
    eq(m.rowsShown, 3, 'three rows');
    eq(JSON.stringify(m.fieldsShown), JSON.stringify(['id[1]', 'rows', 'avg ms']), 'library, count, average');
    // i%3==2 is threejs: rows 2,5,..,23 average (2+23)/2 + 100 = 112.5, the highest.
    eq(m.series[0][0], 'threejs', 'slowest first');
    eq(m.series[0][2], 112.5, 'its average');
    check(!kinds().length, 'nothing wrong: ' + kinds().join(','));
    // Highlight marks the rows it names, and says which names it found nowhere.
    L.set({ view: 'table', group: 'id[1]', agg: 'avg', columns: ['id[1]', 'ms'], highlight: ['threejs', 'vue'] });
    const m2 = L.report().manifest;
    eq(m2.rowsHighlighted, 1, 'the threejs row');
    eq(JSON.stringify(m2.highlightMissing), '["vue"]', 'vue is nowhere');
    check(kinds().includes('highlight-missing'), 'and that is a finding');
    L.sample('cities');
});

test('a table grouped by day names the days with no rows; grouping to one row is a finding', () => {
    L.sample('shop');
    const harbour = [{ field: 'store', op: '=', value: 'Harbour' }];
    L.set({ view: 'table', group: 'date', agg: 'sum', columns: ['date', 'revenue'], where: harbour });
    const m = L.report().manifest;
    eq(m.groupedBy, 'date', 'one row per day');
    // The other two stores traded through it: 14 days × 2 stores × 5 products.
    eq(JSON.stringify(m.gaps), JSON.stringify([['2025-09-07', '2025-09-22', 140, 14]]), 'Harbour closed between (as the line chart says), the rest trading');
    eq(m.series[0][0], '2025-01-01', 'in time order');
    check(!kinds().length, 'nothing wrong: ' + kinds().join(','));
    L.set({ view: 'table', group: 'store', agg: 'sum', columns: ['store', 'revenue'], where: harbour });
    check(kinds().includes('group-one-value'), 'grouping by the filtered field: ' + kinds().join(','));
    L.sample('cities');
});

test('a title that claims what the view does not compute is a finding, and heals to what it does', () => {
    L.set({ view: 'bar', x: 'country', y: 'population', agg: 'sum', title: 'Number of cities per country' });
    check(kinds().includes('title-mismatch'), 'count claimed, sum drawn: ' + kinds().join(','));
    L.set({ view: 'bar', x: 'region', y: 'population', agg: 'sum', title: 'Average growth_pct by region' });
    check(kinds().includes('title-mismatch'), 'average claimed, and a field not drawn');
    L.set({ view: 'bar', x: 'region', y: 'population', agg: 'sum', title: 'Total population by region: notable gaps' });
    check(!kinds().includes('title-mismatch'), 'an honest title passes: ' + kinds().join(','));
    L.set({ view: 'bar', x: 'country', y: 'population', agg: 'sum', title: 'Number of cities per country' });
    L.heal();
    eq(L.report().spec.title, 'total population by country', 'healed to what it draws');
});

test('each answer sentence is tied to the view that drew its numbers; a number no view drew is marked', () => {
    L.sample('cities');
    L.set({ view: 'bar', x: 'region', y: 'population', agg: 'sum' });
    const r0 = { manifest: L.report().manifest };
    L.set({ view: 'bar', x: 'city', y: 'population', agg: 'sum', topN: 5 });
    const r1 = { manifest: L.report().manifest };
    const by = L.state.data.prof;
    const top = r1.manifest.series[0];
    const answer = `East Asia has the most people, about 114.5 million across its cities. ${top[0]} leads the cities with ${Math.round(top[1]).toLocaleString('en-US')}. Mars holds 42,000 and grows 3x faster.`;
    const ev = groundAnswer(answer, [r0, r1], drawnText);
    eq(ev.length, 3, 'three sentences: ' + JSON.stringify(ev.map((s) => s.text)));
    eq(ev[0].round, 0, 'the region total is from the first view');
    eq(ev[0].missing.length, 0, '114.5 million rounds a drawn total');
    eq(ev[1].round, 1, 'the city from the second');
    eq(ev[2].round, null, 'no view drew Mars');
    eq(JSON.stringify(ev[2].missing), '["42,000"]', 'its number is not read off a view; 3x is arithmetic');
    check(by, 'profile there');
    // A table's rows are drawn as JSON: commas there separate values.
    L.set({ view: 'table', columns: ['city', 'population', 'area_km2'], sort: { field: 'population', dir: 'desc' }, rowLimit: 3 });
    const t = { manifest: L.report().manifest };
    const row = t.manifest.series[0];
    const ev2 = groundAnswer(`${row[0]} covers ${row[2]} km² with ${row[1]} people.`, [t], drawnText);
    eq(JSON.stringify(ev2[0].missing), '[]', 'both read off the table: ' + JSON.stringify(row));
});

test('a scatter names its edge points as each row\'s own pair', () => {
    L.sample('cities');
    L.set({ view: 'scatter', x: 'area_km2', y: 'population' });
    const s = L.report().manifest.series;
    eq(s.nameField, 'city', 'points named by city');
    const tokyo = s.edges.find((e) => e[1] === 'Tokyo');
    check(tokyo, 'Tokyo is an edge (highest population): ' + JSON.stringify(s.edges));
    eq(tokyo[2], 2194, 'with its own area, not the widest city\'s');
    const widest = s.edges.find((e) => e[0] === 'highest area_km2');
    check(widest && widest[1] !== 'Tokyo', 'the widest city is another row: ' + JSON.stringify(widest));
    check(/Tokyo: 2194, 37400068/.test(drawnText(L.report().manifest)), 'and the companion reads the pair');
    // On the chart: the two edges named, unless the view highlights others.
    const marked = L.report().manifest.pointsMarked.map(([n]) => n);
    check(marked.includes('Tokyo') && marked.includes(widest[1]), 'Tokyo and the widest city are labelled: ' + marked);
    check(!kinds().length, 'labels sit clear of each other: ' + kinds().join(','));
    // The pairing the companion once got wrong: Beijing's area under Tokyo's name.
    const sc = { manifest: L.report().manifest };
    const wrong = groundAnswer(`Tokyo spans ${widest[2].toLocaleString('en-US')} km² with 37.4 million people.`, [sc], drawnText);
    eq(wrong[0].missing.length, 0, 'every number was drawn');
    eq(JSON.stringify(wrong[0].mispaired.map((w) => [w.said, w.drawnFor.toLowerCase()])), JSON.stringify([['tokyo', widest[1].toLowerCase()]]), 'but the area is drawn for the widest city');
    const right = groundAnswer(`Tokyo has 37.4 million people on 2,194 km², while ${widest[1]} spans ${widest[2].toLocaleString('en-US')} km².`, [sc], drawnText);
    eq(JSON.stringify(right[0].mispaired), '[]', 'the right pairs pass');
    // A name in brackets after its number: the name before belongs to another.
    const range = groundAnswer('Area spans 2.4 km² (Funafuti) to 16,411 km² (Beijing) while population ranges 6,300 (Funafuti) to 37.4 million (Tokyo).', [sc], drawnText);
    eq(JSON.stringify([range[0].missing, range[0].mispaired]), '[[],[]]', 'each number goes with the name in brackets after it');
    const swapped = groundAnswer('Area spans 2.4 km² (Funafuti) to 16,411 km² (Tokyo).', [sc], drawnText);
    eq(swapped[0].mispaired.map((w) => w.said).join(), 'tokyo', 'and a wrong bracketed name is still caught');
    shot('scatter-named');
    L.set({ view: 'scatter', x: 'area_km2', y: 'population', highlight: ['Delhi', 'Atlantis'] });
    const m2 = L.report().manifest;
    eq(JSON.stringify(m2.pointsMarked.map(([n]) => n)), '["Delhi"]', 'a highlight names its own points');
    eq(JSON.stringify(m2.highlightMissing), '["Atlantis"]', 'and says which it could not find');
});

test('a line says what is typical, and the values either side of a gap', () => {
    L.sample('shop');
    L.set({ view: 'line', x: 'date', y: 'revenue', agg: 'sum', where: [{ field: 'product', op: '=', value: 'lamp' }] });
    const lamp = L.report().manifest.lines[0];
    eq(lamp.median, 480, 'the middle lamp day');
    eq(lamp.peakRatio, 3.9, 'the June peak, 1872, against it');
    check(/typical \(median\) 480.*3\.9x the typical/.test(drawnText(L.report().manifest)), 'and the companion reads both');
    L.set({ view: 'line', x: 'date', y: 'revenue', agg: 'sum', where: [{ field: 'store', op: '=', value: 'Harbour' }] });
    eq(JSON.stringify(L.report().manifest.lines[0].gapEdges), '[[["2025-09-07",705],["2025-09-22",654]]]', 'Harbour stops at 705 and resumes on 09-22 at 654');
    const now = { manifest: L.report().manifest };
    check(/no data on the 14 days 2025-09-08 to 2025-09-21/.test(drawnText(now.manifest)), 'the missing days themselves are named');
    // A number an earlier answer's view drew is read, though not off this one's.
    const cite = (earlier) => groundAnswer('Lamps peaked at 1,872.', [now], drawnText, earlier)[0];
    eq(JSON.stringify(cite([]).missing), '["1,872"]', 'no view of this answer drew it');
    const cited = cite([{ manifest: { view: 'line', lines: [lamp], series: [] } }]);
    eq(JSON.stringify([cited.missing, cited.round]), '[[],null]', 'the earlier answer did');
    L.sample('cities');
});

test('loading notes what is odd in the rows, and a note opens the view that shows it', () => {
    L.sample('shop');
    const notes = L.state.data.prof.notes;
    eq(JSON.stringify(notes.map((n) => n.kind)), '["outlier","gap"]', 'the mug and the closure, nothing else: ' + JSON.stringify(notes.map((n) => n.text)));
    check(/one mug row has price 950 .*typical 9\.5 and none above 9\.5/.test(notes[0].text), notes[0].text);
    check(/Harbour has no rows on the 14 days 2025-09-08 to 2025-09-21.*about 70 rows missing/.test(notes[1].text), notes[1].text);
    frames(2);
    shot('notes');
    clickOn('.lens-note[data-kind="gap"]');
    frames(2);
    const m = L.report().manifest;
    check((m.gapBands || []).some((b) => b.series === 'Harbour'), 'the closure is drawn as a band');
    check(!kinds().length, 'and the view is sound: ' + kinds().join(','));
    shot('note-gap');
    clickOn('.lens-note[data-kind="outlier"]');
    frames(2);
    check(L.report().manifest.series[0].includes(950), 'the 950 row is at the top');
    check(!kinds().length, 'and that view is sound: ' + kinds().join(','));
    L.sample('cities');
    eq(L.state.data.prof.notes.length, 0, 'nothing odd in the cities');
    check(document.querySelector('#notes-cap').hidden, 'and no heading for nothing');
});

test('a caption with a number its view never drew goes back once, then is marked', () => {
    const manifest = { view: 'bar', series: [['Market', 640], ['Harbour', 570]] };
    const run = (replies) => {
        const asked = [], box = {};
        const fake = { ask: async (req) => { asked.push(req.user); return { json: { caption: replies[asked.length - 1] } }; } };
        askGrounded(fake, { user: 'the view' }, 'caption', [{ manifest }], drawnText).then((r) => { box.r = r; }, (e) => { box.e = e; });
        waitFor(() => box.r || box.e, 'the caption', 5000, 5);
        if (box.e) throw box.e;
        return { r: box.r, asked };
    };
    const right = run(['Market leads with 640.']);
    eq(right.asked.length, 1, 'a right caption is asked for once');
    const fixed = run(['Market leads with 812.', 'Market leads with 640.']);
    eq(fixed.asked.length, 2, 'a wrong one goes back');
    check(/812 is not among/.test(fixed.asked[1]), 'told which number: ' + fixed.asked[1]);
    eq(fixed.r.json.caption, 'Market leads with 640.', 'the corrected caption is used');
    eq(fixed.r.unread.length, 0, 'with nothing left to mark');
    const swapped = run(['Harbour leads with 640.', 'Harbour leads with 640.']);
    check(/640 is drawn for market, not harbour/.test(swapped.asked[1]), 'another name\'s number: ' + swapped.asked[1]);
    eq(swapped.r.unread.join(), '640', 'still wrong: marked');
});

test('a scatter of the same measure twice counts which is higher', () => {
    const rows = [[5, 1], [6, 2], [7, 3], [2, 4], [3, 3]].map(([a, b], i) => JSON.stringify({ id: 'case-' + i, 'a.ms': a + 0.5, 'b.ms': b + 0.5 }));
    L.load(rows.join('\n'), { format: 'ndjson', name: 'two timings' });
    L.apply({ view: 'scatter', x: 'a.ms', y: 'b.ms' });
    const text = drawnText(L.report().manifest);
    check(/a\.ms is the higher in 3, b\.ms is the higher in 1 of the 5 points/.test(text), text);
    L.sample('cities');
    L.apply({ view: 'scatter', x: 'population', y: 'area_km2' });
    check(!L.report().manifest.series.higher, 'people and square km are not compared');
});

test('axis labels are exact: decades below 0.01 don\'t all read 0.00', () => {
    const rows = [0.00002, 0.0004, 0.003, 0.05, 0.4].map((v, i) => JSON.stringify({ name: 'abcde'[i], ratio: v }));
    L.load(rows.join('\n'), { format: 'ndjson', name: 'ratios' });
    L.apply({ view: 'bar', x: 'name', y: 'ratio', agg: 'sum', scale: 'log' });
    eq(L.report().manifest.axisLabels.join(' '), '0.00001 0.0001 0.001 0.01 0.1 1', 'each decade its own label');
});

test('"other" averages the rows it stands for, not their group averages', () => {
    // b: one row of 10. c: three rows of 2. Their rows average 4; their averages, 6.
    const rows = [['a', 50], ['a', 50], ['b', 10], ['c', 2], ['c', 2], ['c', 2]].map(([name, v]) => JSON.stringify({ name, v }));
    L.load(rows.join('\n'), { format: 'ndjson', name: 'averages' });
    L.apply({ view: 'bar', x: 'name', y: 'v', agg: 'avg', topN: 1, other: true });
    eq(JSON.stringify(L.report().manifest.series), '[["a",50],["other (2)",4]]', 'weighted by rows');
});

test('an explore card with many long names: bars turn sideways, the rest as one', () => {
    const rows = Array.from({ length: 32 }, (_, i) => JSON.stringify({ library: `a-long-library-name-${i}`, ms: 3200 - i * 100 }));
    L.load(rows.join('\n'), { format: 'ndjson', name: 'libraries' });
    const gallery = document.querySelector('#gallery');
    const body = document.createElement('div'), card = document.createElement('div');
    card.className = 'lens-card';
    body.className = 'lens-card-view';
    card.appendChild(body);
    gallery.appendChild(card);
    gallery.hidden = false;
    document.querySelector('#view').hidden = true;
    flush();
    const r = L.agentLens.healIn(body, { view: 'bar', x: 'library', y: 'ms', agg: 'sum', title: 'Time by library' });
    const m = r.manifest;
    check(r.spec.horizontal && m.sideways, 'turned sideways: ' + JSON.stringify(r.spec));
    eq(r.findings.length, 0, 'nothing wrong left: ' + JSON.stringify(r.findings.map((f) => f.kind)));
    check(m.otherBucket && m.categoriesShown >= 8, `${m.categoriesShown} named, the rest as other`);
    eq(r.spec.scale || 'linear', 'linear', 'no log scale just to show the "other" bar');
    const legend = body.querySelector('.lens-notice').getBoundingClientRect(), box = body.getBoundingClientRect();
    check(legend.bottom <= box.bottom + 1, `the line under the chart is whole: ${legend.bottom} in ${box.bottom}`);
    check(card.getBoundingClientRect().height < 400, 'the card is as tall as its content: ' + card.getBoundingClientRect().height);
    shot('card-sideways');
    gallery.hidden = true;
    gallery.removeChild(card);
    document.querySelector('#view').hidden = false;
});

test('an answer\'s arithmetic is checked against the numbers it starts from', () => {
    const cities = { manifest: { view: 'bar', series: [['Tokyo', 37400068], ['Delhi', 28514000], ['Sao Paulo', 21650000], ['Mexico City', 21581000]] } };
    const missing = (answer, round) => groundAnswer(answer, [round || cities], drawnText).flatMap((s) => s.missing).join();
    eq(missing('Sao Paulo is only 69,000 ahead of Mexico City.'), '', 'a difference of two it names');
    eq(missing('Sao Paulo is only 96,000 ahead of Mexico City.'), '96,000', 'a wrong one');
    eq(missing('Tokyo exceeds Mexico City by more than 15 million.'), '', '15.8 million is more than 15');
    eq(missing('Tokyo has 1.7x the people of Mexico City.'), '', 'a multiple');
    eq(missing('Tokyo has 2.4x the people of Mexico City.'), '2.4x', 'a wrong multiple');
    eq(missing('Tokyo is 31% larger than Delhi.'), '', 'a percentage');
    eq(missing('Tokyo is 45% larger than Delhi.'), '45%', 'a wrong percentage');
    // Days written in words are the days drawn.
    const year = { manifest: { view: 'bar', series: [['2025-06-15', 1872], ['2025-12-31', 253]] } };
    eq(missing('It falls to 253 by 31 December, after 1,872 on June 15th.', year), '', '31 December and June 15th were drawn');
    eq(missing('It falls to 253 by 30 December.', year), '30 December', 'the day before was not');
    // Multiples in words, a ratio said as a percentage, the "other" bar.
    const libs = { manifest: { view: 'bar', series: [['css-grid', 8.75], ['css-transforms', 7.91667], ['chartjs', 1.1875], ['katex', 0.333333]] } };
    eq(missing('css-grid leads with 8.75, nearly double css-transforms (7.92).', libs), 'double', '1.1x is not nearly double');
    const kinds3 = { manifest: { view: 'bar', series: [['CONSOLE-ERROR', 82], ['JS-BEHAVIOR', 38], ['PIXEL-DIFF', 16]] } };
    eq(missing('Console errors lead at 82, more than double JS-BEHAVIOR (38) and five times PIXEL-DIFF (16).', kinds3), '', '2.2 and 5.1');
    // A multiple relates its neighbours, not any two numbers of the sentence (19 over 8.8 is 2.2).
    eq(missing('css-grid leads with 8.8, more than double css-transforms at 7.9, while the other 19 trail.', { manifest: { view: 'bar', series: [...libs.manifest.series, ['other (19)', 0.004]] } }), 'double', 'css-grid is 1.1x css-transforms');
    // The rows a filter keeps are on the page, so they may be cited.
    eq(missing('82 of the 136 divergent cases are console errors.', { manifest: { ...kinds3.manifest, filtered: true, rowsMatched: 136, rowsAll: 320 } }), '', 'the filter kept 136');
    const ratio = { manifest: { view: 'bar', series: [['05-diverge-pixel', 0.231481], ['videojs', 0.0715542], ['other (11)', 0.00486314]] } };
    const all = (t) => groundAnswer(t, [ratio], drawnText).flatMap((s) => s.missing.concat(s.mispaired.map((w) => w.text))).join();
    eq(all('05-diverge-pixel leads at 23.1%, roughly triple videojs\'s 0.0716 and far above the 0.00486 of the other 11.'), '', 'all three read right');
    eq(tidy('It is slower. Both were timed. Both were timed. Both were ti', 60), 'It is slower. Both were timed.', 'a run-on answer loses its repeats and its cut-off end');
    eq(tidy('Kettle. It fell 62%', 700), 'Kettle. It fell 62%', 'an answer without a full stop is left alone');
    const dotted = 'Alpine.js, Chart.js and KaTeX each have 12 cases. Howler.js has 10!';
    eq(tidy(dotted, 500), dotted, 'a name with a dot in it loses nothing');
    eq(groundAnswer(dotted, [libs], drawnText).map((s) => s.text).join(''), dotted, 'nor do the sentences shown');
    // howlerjs had 10 in the question before; alpinejs has 10 in this one.
    const fails = { manifest: { view: 'table', rowsShown: 94, rowsTotal: 94, fieldsShown: ['lib'], series: [['alpinejs']], tallies: [{ field: 'lib', values: 2, counts: [['swiper', 12], ['alpinejs', 10]] }] } };
    // Said by a note of its own name, though a view drew the number for another.
    const rowsPer = { manifest: { view: 'bar', series: [['Harbour', 5], ['Market', 14]] } };
    const noted = (t) => groundAnswer(t, [rowsPer], drawnText, [{ text: '- store Harbour has no rows on the 14 days 2025-09-08 to 2025-09-21\n- something else' }]).flatMap((s) => s.mispaired.map((w) => w.drawnFor)).join();
    eq(noted('Harbour has no rows on 14 days.'), '', 'the note says so of Harbour');
    eq(groundAnswer('Harbour has 14 rows.', [rowsPer], drawnText)[0].mispaired.length, 1, 'without the note it is Market\'s');
    // A bracket after the next city is that city's; "30 cities" is no part of the sum.
    const three = [{ manifest: { view: 'table', series: [['Cairo', 'Egypt', 20076000], ['Lagos', 'Nigeria', 13463000], ['Nairobi', 'Kenya', 4735000]] } }];
    const before3 = [{ manifest: { view: 'bar', series: [['Africa', 38274000], ['30 cities', 30]] } }];
    const sum = groundAnswer('Three of the 30 cities are in Africa: Cairo (Egypt) 20,076,000, Lagos (Nigeria) 13,463,000 and Nairobi (Kenya) 4,735,000 — 38,274,000 people in total.', three, drawnText, before3)[0];
    eq(JSON.stringify([sum.missing, sum.mispaired]), '[[],[]]', 'each city has its own number');
    const prior = { manifest: { view: 'bar', series: [['alpinejs', 12], ['howlerjs', 10]] } };
    const joined = (t) => groundAnswer(t, [fails], drawnText, [prior]).flatMap((s) => s.missing.concat(s.mispaired.map((w) => w.drawnFor))).join();
    eq(joined('alpinejs alone has 10 of them.'), '', 'its own count, whatever another question drew');
    fails.manifest.tallies = [];
    eq(joined('alpinejs alone has 10 of them.'), '', 'an earlier question\'s number accuses nobody');
    // A sum of what the sentence lists, though an earlier view drew it as Africa's.
    const africa = { manifest: { view: 'table', series: [['Cairo', 'Egypt', 20076000], ['Lagos', 'Nigeria', 13463000], ['Nairobi', 'Kenya', 4735000]] } };
    const regions = { manifest: { view: 'bar', series: [['Africa', 38274000], ['Europe', 48377000]] } };
    const faults = (t) => groundAnswer(`Cairo leads with 20,076,000 people, then Lagos at 13,463,000 and Nairobi at 4,735,000, about ${t} million in total.`, [africa], drawnText, [regions])
        .flatMap((s) => s.missing.concat(s.mispaired.map((w) => w.text))).join();
    eq(faults('38.3'), '', 'the right total');
    eq(faults('48.4'), '48.4 million', 'not another region\'s');
    // The lamp spike: 4x was right, and the 2-3x it was once replaced with was not.
    const days = { manifest: { view: 'bar', series: [['2025-06-15', 1872], ['typical', 480]] } };
    eq(missing('It peaked at 1,872, roughly 4x a typical day of 480.', days), '', 'roughly 4x');
    check(/3x/.test(missing('It peaked at 1,872, 2–3x a typical day of 480.', days)), '2–3x is not what 1,872 and 480 give');
    check(/3x/.test(missing('It peaked at 1,872, 2-3x a typical day of 480.', days)), 'nor with a plain hyphen');
});

test('a long table counts its rows per name', () => {
    L.sample('shop');
    L.apply({ view: 'table', columns: ['date', 'store', 'revenue'], where: [{ field: 'product', op: '=', value: 'lamp' }] });
    const m = L.report().manifest, t = m.tallies.find((x) => x.field === 'store');
    eq(t.counts.reduce((a, [, n]) => a + n, 0), m.rowsTotal, 'every filtered row is counted once');
    check(new RegExp(`from the ${m.rowsTotal} of ${m.rowsAll} rows[^]*the first 12 rows[^]*each store: ${t.counts[0][0]}: ${t.counts[0][1]}`).test(drawnText(m)), 'and the companion is told: ' + drawnText(m).slice(-300));
});

test('a filtered count says what it is out of', () => {
    L.sample('shop');
    const where = [{ field: 'revenue', op: '>', value: 500 }];
    L.apply({ view: 'table', group: 'product', columns: ['product'], where });
    const m = L.report().manifest;
    const all = new Map(L.state.data.prof.byName.product.top.map((t) => [t.value, t.count]));
    check(m.outOf.length > 1 && m.outOf.every(([n, kept, of]) => of === all.get(n) && kept <= of), 'each against its whole group: ' + JSON.stringify(m.outOf));
    const [n, kept, of] = m.outOf[0];
    eq(document.querySelector('#view td[data-field="rows"]').textContent, `${kept.toLocaleString('en-US')} of ${of.toLocaleString('en-US')}`, 'on the page');
    check(drawnText(m).includes(`${n} ${kept} of ${of}`), 'and to the companion');
    check(!kinds().length, 'nothing wrong with it: ' + kinds().join());
    shot('out-of');
    L.apply({ view: 'bar', x: 'product', agg: 'count', where });
    eq(JSON.stringify(L.report().manifest.outOf), JSON.stringify(m.outOf), 'the bars know the same');
    L.apply({ view: 'table', group: 'product', columns: ['product'], where: [{ field: 'product', op: '=', value: 'lamp' }] });
    eq(L.report().manifest.outOf, null, 'filtered on the group itself, every row of it is there');
});

test('"every" and "all of their" are held to the counts', () => {
    const libs = [{ manifest: { view: 'bar', series: [['alpinejs', 12], ['katex', 12], ['chartjs', 12], ['lit', 11], ['d3', 1]], outOf: [['alpinejs', 12, 12], ['katex', 12, 12], ['chartjs', 12, 16], ['lit', 11, 12], ['d3', 1, 12]] } }];
    const over = (t) => groundAnswer(t, libs, drawnText).flatMap((s) => s.overclaimed.map((w) => `${w.text} ${w.kept}/${w.all}`)).join();
    eq(over('Three libraries diverge on every case they have: alpinejs, katex (12 of 12 each) and chartjs (12 of 16). Then lit 11 of 12.'), 'chartjs 12/16', 'not chartjs');
    eq(over('alpinejs, chartjs and katex each diverge on all 12 of their cases, then lit at 11.'), 'chartjs 12/16', 'names before the claim, and lit is past it');
    eq(over('alpinejs and katex diverge on every case, while chartjs has 12 of 16.'), '', 'said right');
    eq(over('Of all 45 cases, chartjs has 12.'), '', 'all of something else');
    eq(over('alpinejs, chartjs and katex each diverge in 12 of their 12 cases; lit diverges in 11 of 12.'), 'chartjs 12/16', 'chartjs has 16');
    eq(over('lit, chartjs and katex diverge in 11 of 12, 12 of 16, and 12 of 12 respectively.'), '', 'each its own');
    eq(over('lit, chartjs and katex diverge in 11 of 12, 12 of 12, and 12 of 12 respectively.'), 'chartjs 12/16', 'and the second is chartjs');
    const counts = [{ manifest: { view: 'bar', series: [['katex', 12], ['swiper', 12], ['pixijs', 11], ['chartjs', 12]], outOf: [['katex', 12, 12], ['swiper', 12, 12], ['pixijs', 11, 11], ['chartjs', 12, 16]] } }];
    const marks = (t) => groundAnswer(t, counts, drawnText).flatMap((s) => s.overclaimed.concat(s.mispaired).map((w) => w.text)).join();
    eq(marks('katex, swiper and pixijs diverge in each case (12 of 12, 11 of 11); chartjs is 12 of 16.'), '', 'a list of counts for a list of names');
    eq(marks('katex, chartjs and pixijs diverge in each case (12 of 12, 11 of 11).'), 'chartjs', 'neither is chartjs\'s');
    const rates = [{ manifest: { view: 'bar', shareOf: 1, rowsMatched: 136, rowsAll: 320, series: [['lit', 91.67], ['other (22)', 21.678]], outOf: [['lit', 11, 12]], otherOutOf: [31, 143] } }];
    const whole = (t) => groundAnswer(t, rates, drawnText).flatMap((s) => s.wrongWhole.map((w) => `${w.name} ${w.whole}`)).join();
    eq(whole('The remaining 22 libraries together account for 21.7% of divergences.'), 'the others 136', 'that is their own rate');
    eq(whole('The remaining 22 libraries together account for 22.8% of divergences.'), '', 'this is their part');
    eq(whole('The remaining 22 libraries diverge in 21.7% of their cases.'), '', 'said as a rate');
    const types = [{ manifest: { view: 'bar', series: [['js', 473], ['cpp', 347], ['bk', 263], ['h', 120]] } }];
    const pairs = (t) => JSON.stringify(groundAnswer(t, types, drawnText).flatMap((s) => s.mispaired.map((w) => w.text)));
    eq(pairs('The next are bk at 263, cpp at 347, and js at 473.'), '[]', 'js is too short to look for, but stands by its number');
    eq(pairs('The longest are cpp at 473 and then the others.'), '["473"]', 'cpp is not at 473');
    const short = groundAnswer('katex is at 12, then d3 1,850 vs 238.', [{ manifest: { view: 'table', series: [['threejs', 4858, 280], ['katex', 12, 264], ['d3', 1850, 238]] } }], drawnText);
    eq(JSON.stringify(short[0].mispaired), '[]', 'a two-character name with a digit is a name');
});

test('a comparison must go the way its numbers do', () => {
    const times = [{ manifest: { view: 'bar', series: [['bro', 5255], ['chromium', 723], ['katex', 879], ['lit', 357]] } }];
    const back = (t) => groundAnswer(t, times, drawnText).flatMap((s) => s.backwards.map((w) => w.text)).join();
    eq(back('The slowest bro run, 5255 ms, still finished faster than chromium\'s 723 ms peak.'), 'faster than', '5255 ms is slower');
    eq(back('bro\'s 5255 ms still beat chromium\'s 723 ms.'), 'beat', 'nor does it beat it');
    eq(back('katex at 879 ms is slower than lit\'s 357 ms.'), '', 'right');
    eq(back('katex at 879 is lower than lit at 357.'), 'lower than', 'lower is lower, whatever the unit');
    eq(back('CONSOLE-ERROR leads at 879, more than double lit\'s 357.'), '', 'a multiple is checked as one');
    eq(back('katex scored 879, faster than lit at 357.'), '', 'a score is not a time');
    const ties = [{ manifest: { view: 'bar', series: Array.from({ length: 14 }, (_, i) => ['lib' + String.fromCharCode(97 + i), 12]).concat([['chartjs', 16]]) } }];
    eq(groundAnswer('chartjs has 16 while 14 libraries tie at 12.', ties, drawnText)[0].missing.join(), '', '14 names were drawn at 12');
    eq(groundAnswer('chartjs has 16 while 13 libraries tie at 12.', ties, drawnText)[0].missing.join(), '13', 'not 13');
});

test('a difference is not a side, and a percent is not a ratio', () => {
    const cities = [{ manifest: { view: 'bar', measure: 'population', series: [['East Asia', 114519068], ['South Asia', 98153000], ['Dhaka', 19578000], ['Osaka', 19281000]] } }];
    const back = (t) => groundAnswer(t, cities, drawnText).flatMap((s) => s.backwards.map((w) => w.text)).join();
    eq(back('East Asia leads, with about 114.5 million people, roughly 16 million more than second-place South Asia (98.2 million).'), '', '16 million is the difference');
    eq(back('Osaka, with 19 million, sits barely above Dhaka\'s 20 million.'), 'above', '19 is below 20');
    eq(back('That is 3.9x the typical 480, and well above the usual 672.'), '', 'another clause, another subject');
    const growth = (measure) => [{ manifest: { view: 'bar', measure, series: [['Osaka', -0.091]] } }];
    eq(groundAnswer('Osaka shrinks 9.1%.', growth('growth_pct'), drawnText)[0].missing.join(), '9.1%', 'already in percent');
    eq(groundAnswer('Osaka shrinks 0.09%.', growth('growth_pct'), drawnText)[0].missing.join(), '', 'as drawn');
    eq(groundAnswer('Osaka is at 9.1%.', growth('mismatchRatio'), drawnText)[0].missing.join(), '', 'a ratio may be said in percent');
});

test('a count before a list is the list\'s, and a range has two ends', () => {
    const libs = [{ manifest: { view: 'bar', series: [['alpinejs', 12], ['animejs', 12], ['katex', 12], ['pixijs', 11], ['preact', 11], ['d3', 1]] } }];
    const cities = [{ manifest: { view: 'table', series: [['Cairo', 'Egypt', 20076000], ['Lagos', 'Nigeria', 13463000], ['Nairobi', 'Kenya', 4735000]] } }];
    const count = (t, v) => groundAnswer(t, v || libs, drawnText).flatMap((s) => s.miscounted.map((w) => `${w.said}/${w.listed}`)).join();
    eq(count('Six libraries diverge in every case tested — alpinejs, animejs, katex, pixijs and preact — while d3 has 1.'), '6/5', 'six, and five named');
    eq(count('Five libraries diverge in every case tested — alpinejs, animejs, katex, pixijs and preact — while d3 has 1.'), '', 'right');
    eq(count('Three of the 30 cities are in Africa: Cairo (Egypt) 20,076,000, Lagos (Nigeria) 13,463,000 and Nairobi (Kenya) 4,735,000.', cities), '', 'numbers and brackets are not items');
    eq(count('Six libraries diverge, including: alpinejs, animejs and katex.'), '', 'only some are named');
    eq(count('Two things: alpinejs diverges in 12, and the rest is fine.'), '', 'not a list of names');
    const pairs = (t, v) => groundAnswer(t, v, drawnText).flatMap((s) => s.mispaired.map((w) => w.text)).join();
    eq(pairs('katex, pixijs and preact diverge throughout (11–12 each).', libs), '', 'preact is the 11');
    eq(pairs('From 799 ms (pixijs) to 4858 ms.', [{ manifest: { view: 'bar', series: [['pixijs', 799], ['threejs', 4858]] } }]), '', 'the far end is another\'s');
    eq(tidy('By rate, katex leads at 100%. The rest are self-tests, so libraries with few (', 85), 'By rate, katex leads at 100%.', 'cut off near the limit');
});

test('each number is tied to the view that showed it', () => {
    const views = [{ manifest: { view: 'bar', series: [['mug', 950], ['lamp', 48], ['Market', 300]] } }, { manifest: { view: 'bar', series: [['mug', 17100], ['lamp', 912]] } }];
    const [s] = groundAnswer('The mug row (2025, Market) has price 950 and revenue 17,100, against 912 for lamp.', views, drawnText);
    eq(s.round, 1, 'most of it is in the second view');
    eq(JSON.stringify(s.elsewhere), '[{"text":"950","at":37,"round":0}]', 'the price is in the first');
    eq(JSON.stringify(s.mispaired), '[]', 'and Market, in brackets, is an aside');
    const cases = [{ manifest: { view: 'bar', series: [['11-material-color-management', 5255], ['threejs', 4858]] } }];
    eq(groundAnswer('The slowest is threejs material-color-management (5255 ms).', cases, drawnText)[0].mispaired.length, 0, 'a name said without its number');
    const libs = [{ manifest: { view: 'bar', series: [['katex', 12], ['swiper', 12], ['pixijs', 11], ['preact', 11]] } }];
    eq(groundAnswer('Ten libraries diverge on every case: katex, swiper (12 of 12 each), plus pixijs and preact (11 of 11).', libs, drawnText)[0].miscounted[0].listed, 4, 'a list that goes on with plus');
});

test('claims about the others, and arithmetic a sentence back', () => {
    const kindsOf = { manifest: { view: 'bar', series: [['CONSOLE-ERROR', 80], ['JS-BEHAVIOR', 31], ['PIXEL-DIFF', 15]], filtered: true, rowsMatched: 126, rowsAll: 320 } };
    const missing = (t) => groundAnswer(t, [kindsOf], drawnText).flatMap((s) => s.missing).join();
    eq(missing('Console errors dominate at 80. So that is roughly 2.6× JS-behavior.'), '', 'the 80 is a sentence back');
    eq(missing('Console errors dominate at 80. So that is roughly 4.6× JS-behavior.'), '4.6×', 'but not 4.6');
    eq(missing('The filter leaves out 194 rows.'), '', '320 less 126');
    const rates = [{ manifest: { view: 'bar', series: [['katex', 100], ['swiper', 100], ['lit', 92], ['dayjs', 0], ['gsap', 0]] } }];
    const faults = (t, v) => groundAnswer(t, v || rates, drawnText).flatMap((s) => s.miscounted.map((w) => w.drawn || w.listed).concat(s.notAllOthers.map((w) => w.name))).join();
    eq(faults('katex leads. Nine libraries never diverge.'), '2', 'two are at 0');
    eq(faults('katex leads. Two libraries never diverge.'), '', 'right');
    eq(faults('Ten of the bars sit at 100% — katex, swiper and lit among them.'), '', 'among them is not all of them');
    const px = [{ manifest: { view: 'bar', series: [['05-diverge-pixel', 0.23], ['videojs', 0.072], ['chartjs', 0.045]] } }];
    eq(faults('05-diverge-pixel is at 0.23, far above every other library, which all sit at 0.045 or below.', px), 'videojs', 'videojs is above it');
    eq(faults('05-diverge-pixel is at 0.23, far above every other library, which all sit at 0.072 or below.', px), '', 'right');
    L.sample('cities');
    L.apply({ view: 'bar', x: 'city', y: 'growth_pct', agg: 'sum', topN: 10, other: true });
    const m = L.report().manifest, rest = m.series[m.series.length - 1];
    check(/^other/.test(rest[0]) && rest[1] < m.series[9][1], 'the rest of a rate is its average, not its sum: ' + rest);
    check(/the rest as other \(their average\)/.test(document.querySelector('#view .lens-notice').textContent) && /"other" is their average/.test(drawnText(m)), 'and says so');
});

test('names inside names, a filter\'s own number, and the next two together', () => {
    const src = [];
    for (let i = 0; i < 12; i++) src.push({ file: `dom/f${i}.cpp`, module: 'dom', lines: 100 + i });
    src.push({ file: 'host/host_dom_events.cpp', module: 'host', lines: 1006 });
    L.load(src.map((r) => JSON.stringify(r)).join('\n'), { format: 'ndjson', name: 'sources' });
    L.apply({ view: 'table', where: [{ field: 'lines', op: '>', value: '1000' }], columns: ['file', 'module', 'lines'] });
    const modules = { manifest: { view: 'bar', series: [['host', 102339], ['scene', 60050], ['dom', 52431], ['net', 900]] } };
    const [s] = groundAnswer('Only one file exceeds 1,000 lines: host/host_dom_events.cpp with 1,006 lines.', [{ manifest: L.report().manifest }], drawnText, [modules]);
    eq(JSON.stringify([s.missing, s.mispaired]), '[[],[]]', 'the file holds the name of a module, and 1,000 is the filter\'s');
    const next = (t) => groundAnswer(t, [modules], drawnText).flatMap((x) => x.backwards.map((w) => w.b)).join();
    eq(next('host has 102,339 lines, more than the next two modules combined.'), '112481 for the next two together', 'it is less');
    eq(next('scene has 60,050 lines, more than the next two modules combined.'), '', 'it is more');
    const rest = [{ manifest: { view: 'bar', series: [['init', 40], ['other (300)', 796]] } }, { manifest: { view: 'bar', series: [['ms', 300]] } }];
    eq(groundAnswer('init is at 40. The remaining 300 cases average 796.', rest, drawnText).flatMap((x) => x.mispaired).length, 0, 'the 300 of other (300)');
});

test('the most and the least are the ones drawn so', () => {
    const libs = { view: 'bar', series: [['swiper', 12], ['videojs', 4], ['fabricjs', 3], ['d3', 1], ['other (7)', 0.5]] };
    const wrong = (t, m) => groundAnswer(t, [{ manifest: m || libs }], drawnText).flatMap((s) => s.notExtreme.map((w) => w.is)).join();
    eq(wrong('videojs (4) and fabricjs (3) diverge least of the big ones.'), 'd3 at 1', 'd3 is lower');
    eq(wrong('d3 has the fewest, while swiper has the most.'), '', 'right');
    eq(wrong('videojs has the most.'), 'swiper at 12', 'not the most');
    eq(wrong('fabricjs has at least 3.'), '', 'at least is no claim of it');
    eq(wrong('videojs is the second highest.'), '', 'nor is second');
    eq(wrong('videojs is the largest in Africa.'), '', 'nor of a part');
    eq(wrong('d3 is the lowest.', Object.assign({ categoriesShown: 4, categoriesTotal: 11 }, libs)), 'one the view does not name', 'the rest are no higher');
    eq(wrong('videojs is the lowest.', { view: 'table', fieldsShown: ['lib', 'n'], series: [['videojs', 4], ['d3', 1]] }), '', 'a table is left alone');
});

test('an empty answer, or a wrong one on the last view, is asked for in words', () => {
    L.sample('cities');
    const spec = { view: 'bar', x: 'region', y: 'population', versus: '', agg: 'sum', scale: 'linear', where: [], highlight: [], columns: [], sort: { field: '', dir: 'desc' }, limit: 0, smooth: 0, split: '', group: '', title: 'population by region' };
    const run = (answers, maxRounds, history) => {
        const asked = [], box = {};
        const fake = { ask: (req) => {
            asked.push(req);
            const a = answers[asked.length - 1];
            return Promise.resolve({ json: req.schema.properties.spec ? { thought: 't', spec, done: true, answer: a } : { answer: a }, ms: 1, tokens: 1, promptTokens: 1 });
        } };
        askData(fake, L.agentLens, 'Which region is largest?', { maxRounds, history }).then((r) => { box.r = r; }, (e) => { box.e = e; });
        waitFor(() => box.r || box.e, 'scripted answer', 20000, 10);
        if (box.e) throw box.e;
        return { r: box.r, asked };
    };
    const good = 'East Asia is the largest region.';
    const empty = run(['', good], 5);
    eq(empty.r.answer, good, 'asked again for the words');
    eq(empty.r.rounds.length, 1, 'without another view');
    const last = run(['East Asia has 987,654,321 people.', good], 1);
    eq(last.r.answer, good, 'put right on the last view too');
    check(/987,654,321 is not among the numbers shown/.test(last.asked[1].user), 'told what was wrong');
    // The question before was about Japan; this one isn't, and the filter stayed.
    spec.where = [{ field: 'country', op: '=', value: 'Japan' }];
    const turn = { question: 'How big are Japan\'s cities?', answer: 'Big.', spec: { view: 'bar', x: 'region', where: spec.where }, rounds: [] };
    const left = run([good, 'In Japan alone, East Asia is the only region.'], 1, [turn]);
    eq(left.r.rounds[0].challenged.join(), 'country = Japan', 'a filter left over and not said');
    eq(left.r.answer, 'In Japan alone, East Asia is the only region.', 'is said');
    eq(run(['Within Japan, East Asia is the only region.'], 1, [turn]).asked.length, 1, 'said at once, nothing to ask');
    eq(run([good], 1, []).asked.length, 1, 'a filter of this question\'s own is its own');
});

test('a view drawn a third time ends the looking', () => {
    L.sample('cities');
    const spec = { view: 'bar', x: 'region', y: 'population', versus: '', agg: 'sum', scale: 'linear', where: [], highlight: [], columns: [], sort: { field: '', dir: 'desc' }, limit: 0, smooth: 0, split: '', group: '', title: 'population by region' };
    const box = {};
    let asked = 0;
    const answer = 'East Asia is the largest region. Every other, such as South Asia, is smaller.';
    const fake = { ask: (req) => { asked++; return Promise.resolve({ json: req.schema.properties.spec ? { thought: 't', spec, done: false, answer: '' } : { answer }, ms: 1, tokens: 1, promptTokens: 1 }); } };
    askData(fake, L.agentLens, 'Which region is largest?', { maxRounds: 5 }).then((r) => { box.r = r; }, (e) => { box.e = e; });
    waitFor(() => box.r || box.e, 'scripted answer', 20000, 10);
    if (box.e) throw box.e;
    eq(JSON.stringify([asked, box.r.stuck, box.r.outOfViews, box.r.answer]), JSON.stringify([4, true, false, answer]), 'three views, then the words');
    // Those words are checked like any others.
    const words = ['East Asia has 987,654,321 people.', answer], box2 = {};
    let told = '';
    const wrong = { ask: (req) => { if (req.schema.properties.spec) return fake.ask(req); told = req.user; return Promise.resolve({ json: { answer: words.shift() }, ms: 1, tokens: 1, promptTokens: 1 }); } };
    askData(wrong, L.agentLens, 'Which region is largest?', { maxRounds: 5 }).then((r) => { box2.r = r; }, (e) => { box2.e = e; });
    waitFor(() => box2.r || box2.e, 'scripted answer', 20000, 10);
    if (box2.e) throw box2.e;
    eq(box2.r.answer, answer, 'a number no view drew is put right');
    check(/987,654,321 is not among the numbers shown/.test(told), 'told what was wrong');
});

test('hours and weekdays are drawn in their own order', () => {
    const rows = [];
    [[0, 'Sun', 9], [2, 'Wed', 7], [9, 'Mon', 1], [14, 'Fri', 4], [23, 'Tue', 8]].forEach(([hour, day, n]) => { for (let i = 0; i < n; i++) rows.push(`${hour},${day},${day}-team`); });
    L.load('hour,day,team\n' + rows.join('\n'), { format: 'csv', name: 'log' });
    const drawn = (x, more) => { L.apply(Object.assign({ view: 'bar', x, agg: 'count' }, more)); return L.report().manifest.series.map(([k]) => k).join(); };
    eq(drawn('hour'), '0,2,9,14,23', 'hours count up');
    check(/not ranked; the highest are 0 \(9\), 23 \(8\)/.test(drawnText(L.report().manifest)) && /the lowest 9 \(1\)/.test(drawnText(L.report().manifest)), 'the companion is told which is highest: ' + drawnText(L.report().manifest));
    eq(drawn('day'), 'Mon,Tue,Wed,Fri,Sun', 'the week goes round');
    shot('own-order');
    eq(drawn('team'), 'Sun-team,Tue-team,Wed-team,Fri-team,Mon-team', 'names are ranked');
    eq(drawn('day', { topN: 3, other: true }), 'Sun,Tue,Wed,other (2)', 'the highest three are a ranking');
});

test('numbers of the rest and of a whole side are not a name\'s', () => {
    const areas = [{ manifest: { view: 'bar', series: [['(none)', 691000], ['scene', 174000], ['docs', 223.5], ['fix', 12], ['other (495)', 415000]] } }];
    const marks = (t, r) => groundAnswer(t, r, drawnText).flatMap((s) => s.mispaired.map((w) => w.text)).join();
    eq(marks('It is about four times scene\'s 174k; the 495 unnamed areas total 415k.', areas), '', 'after the semicolon it is the others\'');
    const side = [areas[0], { manifest: { view: 'bar', series: [['Sun', 358]], versus: { field: 'the rest', measure: 'average', rows: [['Sun', 358, 362, 0.99]], overall: [223.9, 363.7, 0.62], others: [['files', 7.15, 7.57]], oneSided: 0, higher: 0, lower: 1, of: 1, most: [], least: [] } } }];
    eq(marks('fix commits average 223.9 lines against 363.7 for the rest.', side), '', 'the whole side\'s average');
});

test('an answer that names every bar points at the ones it opens with', () => {
    L.load('store,rows\nHarbour,351\nMarket,365\nStation,364', { format: 'csv', name: 'stores' });
    const at = (answer) => {
        L.apply({ view: 'bar', x: 'store', y: 'rows', agg: 'sum' });
        const p = pointAtAnswer(L.agentLens, L.agentLens.heal(), answer);
        return p ? p.names.join() : null;
    };
    eq(at('Yes: Harbour has no data for 14 days. Market and Station show no gaps.'), 'Harbour', 'the one it is about');
    eq(at('Harbour, Market and Station are all open.'), null, 'all of them alike');
});

test('the view is drawn to the room the page leaves it', () => {
    L.sample('cities');
    L.apply({ view: 'bar', x: 'region', y: 'population', agg: 'sum' });
    const inside = () => {
        const v = document.querySelector('#view').getBoundingClientRect();
        return L.report().manifest.drawn.every((k) => k.y + k.h <= v.bottom + 1) && document.querySelector('#view .lens-notice').getBoundingClientRect().bottom <= v.bottom + 1;
    };
    check(inside(), 'labels and legend sit inside, the controls row included');
    const a = document.querySelector('#lens-answer');
    a.textContent = 'An answer long enough to wrap. '.repeat(14);
    a.hidden = false;
    frames(3);
    check(inside(), 'an answer above it takes room and the chart is redrawn to fit');
    shot('beside-answer');
    a.hidden = true;
    a.textContent = '';
    frames(3);
    check(inside(), 'and given back');
});

test('two measures side by side, with the ratio between them', () => {
    const rows = [['threejs', 4858, 280], ['threejs', 4862, 276], ['d3', 1850, 238], ['katex', 1245, 264], ['howlerjs', 651, 364], ['dayjs', 520, 530]];
    L.load('lib,a.ms,b.ms\n' + rows.map((r) => r.join(',')).join('\n'), { format: 'csv', name: 'timings' });
    L.apply({ view: 'bar', x: 'lib', y: 'a.ms', versus: 'b.ms', agg: 'avg', title: 'Is a slower than b.ms, and where most?' });
    L.heal();
    const m = L.report().manifest, v = m.versus;
    eq(JSON.stringify(v.rows[0]), '["threejs",4860,278,17.5]', 'averages of each, and their ratio');
    eq(JSON.stringify([v.higher, v.lower, v.of]), '[4,1,5]', 'higher in all but dayjs');
    eq(JSON.stringify([v.most[0], v.least[0]]), '[["threejs",17.5],["dayjs",0.981]]', 'the widest ratio and the narrowest');
    eq(m.drawn.filter((k) => k.kind !== 'label').length, 10, 'two bars each');
    check(!kinds().length, 'nothing wrong: ' + kinds().join());
    const text = document.querySelector('#view .lens-notice').textContent;
    check(/average a\.ms/.test(text) && /average b\.ms/.test(text) && /widest ratio: threejs, 17\.5x/.test(text), 'the page says which is which: ' + text);
    shot('versus');
    const ev = groundAnswer('a is slower on 4 of 5, most on threejs: 4,860 ms against 278, or 17.5x, then 1,850 ms on d3 (238 ms).', [{ manifest: m }], drawnText);
    eq(JSON.stringify([ev[0].missing, ev[0].mispaired]), '[[],[]]', 'an answer read off it');
    L.apply({ view: 'bar', x: 'lib', y: 'a.ms', versus: 'b.ms', agg: 'avg', horizontal: true, topN: 3, other: true });
    const s = L.report().manifest;
    eq(s.versus.rows[3][0], 'other (2)', 'sideways too, the rest as one pair');
    check(!kinds().length, 'nothing wrong: ' + kinds().join());
    shot('versus-sideways');
    eq(specFrom({ view: 'line', x: 'lib', y: 'a.ms', versus: 'b.ms', agg: 'avg' }).versus, undefined, 'bars only');
});

test('the share of each group a filter keeps', () => {
    // chartjs has the most failures of any, and not the highest rate.
    const libs = [['katex', 12, 12], ['chartjs', 13, 16], ['lit', 6, 12], ['d3', 1, 12], ['vue', 0, 12], ['selftest', 1, 1]];
    const rows = libs.flatMap(([lib, bad, n]) => Array.from({ length: n }, (_, i) => `${lib},${lib === 'selftest' ? 'self' : 'lib'},${i < bad ? 'diverge' : 'match'}`));
    L.load('name,kind,verdict\n' + rows.join('\n'), { format: 'csv', name: 'verdicts' });
    const bad = { field: 'verdict', op: '=', value: 'diverge' };
    const shown = () => JSON.stringify(L.report().manifest.series);
    L.apply({ view: 'bar', x: 'name', agg: 'share', where: [bad], title: 'Which diverge most often?' });
    eq(shown(), '[["katex",100],["selftest",100],["chartjs",81.25],["lit",50],["d3",8.33333],["vue",0]]', 'each against its own rows, none kept as 0');
    check(!kinds().length, 'nothing wrong: ' + kinds().join());
    check(/percent of each name's rows where verdict = "diverge"/.test(document.querySelector('#view .lens-notice').textContent), 'the page says of what');
    eq(L.report().manifest.countsOnBars, true, 'each bar says what it is out of');
    check(L.report().manifest.axisLabels.includes('50%'), 'the axis is in percent');
    shot('share');
    L.apply({ view: 'bar', x: 'name', agg: 'share', where: [{ field: 'kind', op: '=', value: 'lib' }, bad] });
    eq(L.report().manifest.series.map(([n]) => n).join(), 'katex,chartjs,lit,d3,vue', 'a filter that picks whole groups says which bars');
    const m = L.report().manifest;
    check(/out of all the rows its label has.*chartjs: 81\.3% \(13 of 16\).*vue: 0% \(0 of 12\)/.test(drawnText(m)) && !/^from the/.test(drawnText(m)), 'the companion is told what each is of: ' + drawnText(m));
    check(/^32 of 65 rows are the ones counted, where/.test(document.querySelector('#view .lens-filter').textContent), 'and so is the person');
    const say = (t) => { const s = groundAnswer(t, [{ manifest: m }], drawnText)[0]; return JSON.stringify([s.missing, s.mispaired, s.overclaimed, s.notExtreme]); };
    eq(say('katex has the highest rate at 100% (12 of 12), then chartjs at 81% (13 of 16), while d3 is at 8%.'), '[[],[],[],[]]', 'an answer read off it');
    L.apply({ view: 'bar', x: 'name', agg: 'share', topN: 2, other: true, horizontal: true, where: [{ field: 'kind', op: '=', value: 'lib' }, bad] });
    eq(shown(), '[["katex",100],["chartjs",81.25],["other (3)",19.4444]]', 'the rest pooled: 7 of 36');
    shot('share-sideways');
    L.apply({ view: 'bar', x: 'name', agg: 'share' });
    check(kinds().includes('share-of-all'), 'a share of everything is a finding: ' + kinds().join());
    L.heal();
    eq(L.report().spec.agg, 'count', 'healed to a count');
    eq(specFrom({ view: 'line', x: 'name', y: '', agg: 'share' }).agg, 'count', 'bars only');
});

test('the rows a filter keeps beside the rest', () => {
    const rows = [['scene', 'vk', 300], ['scene', 'vk', 500], ['scene', 'js', 100], ['render', 'vk', 200], ['render', '', 100], ['render', 'js', 300], ['dom', 'js', 50], ['boot', 'vk', 70]];
    L.load('module,kind,lines\n' + rows.map((r) => r.join(',')).join('\n'), { format: 'csv', name: 'files' });
    const where = [{ field: 'kind', op: '=', value: 'vk' }];
    L.apply({ view: 'bar', x: 'module', y: 'lines', agg: 'avg', where, versus: 'the rest', title: 'Are the vk files longer?' });
    const m = L.report().manifest, v = m.versus;
    eq(JSON.stringify(v.rows), '[["scene",400,100,4],["render",200,200,1]]', 'an empty kind is of the rest');
    eq(JSON.stringify([v.overall, v.oneSided]), '[[267.5,137.5,1.95],2]', 'each side over all its rows; dom and boot have one side');
    L.apply({ view: 'bar', x: 'module', y: 'lines', agg: 'sum', where: [{ field: 'lines', op: '>', value: '250' }], versus: 'the rest' });
    check(kinds().includes('sides-differ-in-size'), 'totals of 3 rows against 5: ' + kinds().join());
    L.apply({ view: 'bar', x: 'module', y: 'lines', agg: 'avg', where, versus: 'the rest', title: 'Are the vk files longer?' });
    check(!kinds().length, 'nothing wrong: ' + kinds().join());
    const page = document.querySelector('#view').textContent;
    check(/4 of 8 rows against the rest, where kind = "vk"/.test(page) && /average lines of the rest/.test(page) && /over all rows: 267\.5 against 137\.5/.test(page) && /2 with rows on one side only/.test(page), 'the page says so: ' + page);
    check(/of the 4 rows where kind = "vk" against average lines of the rest, the other 4 rows/.test(drawnText(m)) && /over all rows, whatever the label: 267\.5 against 137\.5/.test(drawnText(m)), 'and the companion: ' + drawnText(m));
    shot('versus-rest');
    eq(JSON.stringify(groundAnswer('The vk files average 267.5 lines against 137.5, or 1.95x; in scene it is 4x.', [{ manifest: m }], drawnText)[0].missing), '[]', 'an answer read off it');
    L.apply({ view: 'bar', x: 'module', y: 'lines', agg: 'avg', scale: 'log', where, versus: 'the rest' });
    check(kinds().includes('log-unneeded'), '400 is four times 100: ' + kinds().join());
    eq(L.heal().spec.scale, 'linear', 'healed to a straight scale');
    L.apply({ view: 'bar', x: 'module', agg: 'count', where, versus: 'the rest' });
    eq(JSON.stringify(L.report().manifest.versus.rows), '[["scene",2,1,2],["render",1,2,0.5]]', 'counts too');
    const raw = { view: 'bar', x: 'module', y: '', agg: 'count', versus: 'the rest', where };
    eq(specFrom(raw).versus, 'the rest', 'kept for a count');
    eq(specFrom(Object.assign({}, raw, { where: [] })).versus, undefined, 'nothing is left out without a filter');
});

test('a filter may compare two fields of a row', () => {
    const rows = [['Mon', 5, 9, '2026-01-02', '2026-01-03'], ['Mon', 7, 2, '2026-01-05', '2026-01-04'], ['Tue', 3, 4.5, '2026-01-06', '2026-01-06'], ['Tue', 1, '', '2026-01-07', '2026-01-09'], ['Tue', 2, 2, '2026-02-01', '2026-01-31']];
    L.load('day,added,removed,due,done\n' + rows.map((r) => r.join(',')).join('\n'), { format: 'csv', name: 'commits' });
    const where = [{ field: 'removed', op: '>', value: 'added' }];
    L.apply({ view: 'bar', x: 'day', agg: 'share', where });
    const m = L.report().manifest;
    eq(JSON.stringify(m.outOf), '[["Mon",1,2],["Tue",1,3]]', 'the empty one is not more');
    check(/where removed > added/.test(m.shareWhere) && /where removed > added/.test(document.querySelector('#view').textContent), 'the field is said as a field: ' + m.shareWhere);
    L.apply({ view: 'bar', x: 'day', agg: 'count', where, versus: 'the rest' });
    eq(JSON.stringify(L.report().manifest.versus.rows), '[["Mon",1,1,1],["Tue",1,2,0.5]]', 'the empty one is of the rest');
    L.apply({ view: 'table', where: [{ field: 'done', op: '>', value: 'due' }], columns: ['day', 'due', 'done'] });
    eq(L.report().manifest.rowsMatched, 2, 'dates with dates');
    L.apply({ view: 'table', where: [{ field: 'day', op: '=', value: 'added' }] });
    eq(L.report().manifest.rowsMatched, 0, 'a text field is compared with the word');
    const fri = [{ manifest: { view: 'table', series: [['Fri', 252, 401], ['Sun', 186, 362]] } }];
    eq(groundAnswer('252 removed vs 401 added on Fri, 186 vs 362 on Sun.', fri, drawnText)[0].mispaired.length, 0, '186 is Sunday\'s');
});

test('max and min per group; a summed price is a finding', () => {
    L.sample('shop');
    L.apply({ view: 'bar', x: 'product', y: 'price', agg: 'max', title: 'Maximum price by product' });
    const m = L.report().manifest;
    eq(JSON.stringify(m.series[0]), '["mug",950]', 'the mistyped mug is the tallest bar');
    check(/drawn \(label, highest price\)/.test(drawnText(m)), 'the companion reads what the bars are: ' + drawnText(m));
    check(!kinds().includes('title-mismatch'), 'and the title agrees');
    L.apply({ view: 'bar', x: 'product', y: 'price', agg: 'min' });
    eq(L.report().manifest.series.find(([k]) => k === 'mug')[1], 9.5, 'the lowest mug price');
    L.apply({ view: 'table', group: 'product', agg: 'max', columns: ['product', 'price'] });
    check(L.report().manifest.series.some((r) => r.includes('mug') && r.includes(950)), 'a grouped table takes max too');
    L.apply({ view: 'bar', x: 'product', y: 'price', agg: 'sum' });
    check(kinds().includes('sum-means-nothing'), 'a total of prices is reported: ' + kinds().join(','));
    L.heal();
    eq(L.report().spec.agg, 'avg', 'and healed to an average');
    L.apply({ view: 'bar', x: 'product', y: 'revenue', agg: 'sum' });
    check(!kinds().includes('sum-means-nothing'), 'revenue does add up');
});

test('a companion that redraws a view it has seen is told so', () => {
    L.sample('shop');
    const spec = (agg) => ({ view: 'bar', x: 'product', y: 'price', agg, scale: 'linear', where: [], highlight: [], columns: [], sort: { field: '', dir: 'desc' }, limit: 0, smooth: 0, split: '', group: '', title: 'Prices' });
    const replies = [['avg', false], ['max', false], ['avg', false], ['max', true]];
    const prompts = [], box = {};
    const fake = { ask: async (r) => {
        const [agg, done] = replies[prompts.length];
        prompts.push(r.user);
        return { json: { thought: 't', spec: spec(agg), done, answer: done ? 'The highest mug price is 950.' : '' }, ms: 1 };
    } };
    askData(fake, L.agentLens, 'Is any price odd?').then((r) => { box.r = r; }, (e) => { box.e = e; });
    waitFor(() => box.r || box.e, 'the answer', 10000, 5);
    if (box.e) throw box.e;
    const saw = box.r.rounds.map((x) => x.findings.some((f) => f.kind === 'view-repeated'));
    eq(JSON.stringify(saw), '[false,false,true,false]', 'only the third view is a repeat; the last one is the answer');
    check(/this is view 1 again/.test(prompts[3]), 'and it is told which');
});

test('filters on true/false fields match the booleans; a filter matching nothing says what the data holds', () => {
    const rows = [];
    for (let i = 0; i < 12; i++) rows.push(JSON.stringify({ id: 'case-' + i, bro: { pass: i % 3 !== 0 }, chromium: { pass: i % 4 !== 0 }, kind: i % 2 ? 'pixel' : 'error' }));
    L.load(rows.join('\n'), { format: 'ndjson', name: 'runs' });
    L.set({ view: 'table', where: [{ field: 'bro.pass', op: '=', value: 'false' }, { field: 'chromium.pass', op: '=', value: 'true' }] });
    // bro fails on 0,3,6,9; chromium passes on all but 0,4,8: so 3, 6, 9.
    eq(L.report().manifest.rowsTotal, 3, 'bro fails and chromium passes on three');
    check(!kinds().includes('filter-empty'), 'not empty');
    L.set({ where: [{ field: 'kind', op: '=', value: 'PIXEL' }] });
    const f = L.report().findings.find((x) => x.kind === 'filter-empty');
    check(f && /"pixel"/.test(f.message) && /"error"/.test(f.message), 'an empty filter names the values kind holds: ' + (f && f.message));
    let refused = '';
    try { L.set({ where: [{ field: 'bro.pass', op: '=', value: 'maybe' }] }); } catch (e) { refused = e.message; }
    check(/true or false/.test(refused), 'a non-boolean value is refused, saying why: ' + refused);
    L.sample('cities');
});

test('a year of shop sales (5,405 NDJSON rows) loads fast, as a line over time', () => {
    const t0 = Date.now();
    L.sample('shop');
    const ms = Date.now() - t0;
    check(ms < 3000, `loaded in ${ms} ms`);
    eq(L.state.data.prof.rows, 5405, 'every row');
    eq(L.state.data.prof.byName.date.kind, 'time', 'date is time');
    eq(L.report().spec.view, 'line', 'time + measure picks a line');
    shot('shop');
});

test('split lines: one per store, and the closed store\'s gap is declared on its own line', () => {
    L.set({ view: 'line', x: 'date', y: 'revenue', agg: 'sum', split: 'store', smooth: 1 });
    const m = L.report().manifest;
    eq(m.lines.length, 3, 'three stores, three lines');
    const harbour = m.lines.find((l) => l.name === 'Harbour');
    check(harbour && harbour.gaps.some(([a, b]) => a.startsWith('2025-09') && b.startsWith('2025-09')), 'Harbour stops in September: ' + JSON.stringify(harbour && harbour.gaps));
    check(m.lines.filter((l) => l !== harbour).every((l) => !l.gaps.length), 'the others never stop');
    eq(document.querySelectorAll('.lens-key').length, 3, 'a legend key per line');
    // The typo (a mug at 100x its price) flattens every line: named, not hidden.
    const f = L.report().findings.find((x) => x.kind === 'scale-set-by-outliers');
    check(f && /Market 2025-11-05/.test(f.message), 'the mistyped day is named: ' + (f && f.message));
    eq(kinds().length, 1, 'and nothing else: ' + kinds().join(','));
    shot('shop-split');
    // Point at the answer: Harbour bright, the others dimmed, its closure a shaded band.
    L.set({ highlight: ['Harbour'], scale: 'log' });
    const m2 = L.report().manifest;
    check(m2.lines.find((l) => l.name === 'Harbour').highlighted, 'Harbour highlighted');
    eq(m2.gapBands.length, 1, 'one gap band');
    check(m2.gapBands[0].series === 'Harbour' && m2.gapBands[0].px > 30, 'Harbour\'s closure is a visible band: ' + JSON.stringify(m2.gapBands));
    check(!kinds().includes('highlight-missing'), 'the highlight names a real line');
    shot('shop-harbour');
    L.set({ highlight: ['Harbor'] });
    check(kinds().includes('highlight-missing'), 'a misspelt line name is reported');
    L.set({ highlight: [], scale: 'linear' });
    // One line: highlighted dates become marked, labelled points; a date not drawn is reported.
    L.set({ split: '', where: [{ field: 'product', op: '=', value: 'lamp' }], highlight: ['2025-06-15', '2025-13-01'] });
    const m3 = L.report().manifest;
    eq((m3.pointsMarked || []).length, 1, 'the peak is marked: ' + JSON.stringify(m3.pointsMarked));
    check(kinds().includes('highlight-missing'), 'the date that isn\'t there is reported: ' + kinds().join(','));
    check(!kinds().includes('labels-collide'), 'the point label clashes with nothing');
    shot('shop-lamp-peak');
    L.set({ highlight: [], where: [] });
    L.set({ view: 'line', x: 'date', y: 'units', split: 'product', smooth: 14 });
    const kettle = L.report().manifest.lines.find((l) => l.name === 'kettle');
    check(kettle.last[1] < kettle.first[1] * 0.6, 'kettle falls through the year: ' + JSON.stringify([kettle.first, kettle.last]));
    shot('shop-products');
});

done();
