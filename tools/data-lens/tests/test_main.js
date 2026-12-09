// Data Lens — the heal loop end to end: findings name what a view gets wrong
// against the data, fixes clear them, and a choice the person made is never
// undone by a fix.

import { check, eq, frames, clickOn, test, done, shot } from '/lib/kit/test.js';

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
    L.unpin();
});

test('too many categories: crowded labels heal without dropping data silently', () => {
    L.set({ x: 'city', topN: 0, scale: 'log' });
    frames(1);
    check(kinds().includes('labels-collide'), 'colliding city labels reported: ' + kinds().join(','));
    L.heal();
    const m = L.report().manifest;
    eq(m.labelCollisions, 0, 'no label collisions after heal');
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
    eq(L.state.data.prof.rows, 3, '3 records');
});

done();
