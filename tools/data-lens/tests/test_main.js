// Data Lens — the heal loop end to end: findings name what a view gets wrong
// against the data, fixes clear them, and a choice the person made is never
// undone by a fix.

import { check, eq, frames, clickOn, test, done, shot, waitFor } from '/lib/kit/test.js';
import { groundAnswer } from '/app/evidence.js';
import { drawnText } from '/app/ask.js';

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
