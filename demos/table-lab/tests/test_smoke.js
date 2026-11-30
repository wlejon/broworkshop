// Table Lab: the city boots into its tables, the GPU step moves vehicles and
// the sync brings four chunks of the table up to date (the reactive monitors
// recompute those and reuse the rest), the inspector reads a vehicle picked
// through the spatial index, routing goes around a closed road, every query
// preset runs, the timeline scrubs, every file format round-trips, and the
// worker answers from a posted snapshot.
// Run: scripts/validate.sh --shots demos/table-lab
import { check, eq, frames, clickOn, test, done, shot, waitFor, q as $ } from "/lib/kit/test.js";

frames(4);
const lab = window.lab;
const { vehicles, edges } = lab.city;
const tq = bro.table;

test('the tables are built', () => {
    eq(vehicles.stats().rowCount, 65536, 'vehicles');
    check(edges.stats().rowCount > 8000, 'edges ' + edges.stats().rowCount);
    eq(lab.sim.nChunks, 16, 'vehicle chunks');
});

const x0 = vehicles.columnArray('x').slice(0, 4096);
frames(120);
test('the GPU step moves vehicles and the sync lands in the table', () => {
    const x1 = vehicles.columnArray('x');
    let moved = 0;
    for (let i = 0; i < 4096; i++) if (Math.abs(x1[i] - x0[i]) > 1) moved++;
    check(moved > 2000, 'moved in chunk 0: ' + moved);
    check(edges.query().where(tq.gt('load', 0)).run().stats().rowCount > 2000, 'roads carry load');
});
test('reactive monitors recompute only the synced chunks', () => {
    const t = $('#rqFleet').textContent;
    check(/4 recomputed · 12 reused/.test(t), t);
});
test('district and fleet panels fill', () => {
    check(document.querySelectorAll('#districts tr').length === 7, 'six districts + header');
    eq(document.querySelectorAll('.fleet-card').length, 4, 'fleet cards');
    eq(document.querySelectorAll('#hot tr').length, 7, 'worst roads');
});
shot('live');
lab.focusRoad(edges.query().where(tq.eq('cls', 'bridge')).orderBy('ratio', 'desc').limit(1).toArray()[0].id);
frames(3);
shot('zoom');
lab.map.resetView();
lab.selection = null;

// Inspect: pick the vehicle under a point through the spatial index.
const v = vehicles.query().where(tq.eq('id', 1234)).toArray()[0];
lab.map.view.zoom = 1;
const pickAt = (wx, wy) => {
    const r = $('#map').getBoundingClientRect();
    const [sx, sy] = lab.map.toScreen(wx, wy);
    const s = r.width / lab.map.PW;
    // a real click; the map's handler maps it back through the view
    click(r.left + sx * s, r.top + sy * s);
    flush();
};
pickAt(v.x, v.y);
frames(2);
test('a click inspects the nearest vehicle', () => {
    check(lab.selection && lab.selection.kind === 'vehicle', 'selected ' + JSON.stringify(lab.selection));
    check(/#\d+/.test($('#inspector .ins-head').textContent), $('#inspector').textContent);
});
frames(30);
test('the selection ring follows the GPU position', () => {
    check(lab.map.selection && Number.isFinite(lab.map.selection.x), 'followed');
});

// Route across the river, then close a road on it and route again.
clickOn('#tool [data-value="route"]');
const nodes = lab.city.nodes;
const a = nodes.nearest('pos', [900, 500], 1, 400).query().toArray()[0];
const b = nodes.nearest('pos', [3600, 2400], 1, 400).query().toArray()[0];
pickAt(a.x, a.y);
pickAt(b.x, b.y);
frames(2);
let firstRoute;
test('a route crosses the river', () => {
    check(lab.map.route && lab.map.route.nodes.length > 20, 'route nodes');
    firstRoute = lab.map.route.nodes.slice();
    check(/bridges\s*[1-9]/.test($('#inspector').textContent), $('#inspector').textContent);
});
shot('route');
// close the 10th road of that route
const g = lab.city.gpu;
const n0 = firstRoute[10], n1 = firstRoute[11];
let eid = -1;
for (let e = g.rowStart[n0]; e < g.rowStart[n0 + 1]; e++) if (g.dst[e] === n1) eid = e;
lab.sim.setClosed(eid, true);
lab.selection = { kind: 'route', a: a.id, b: b.id };
clickOn('#tool [data-value="route"]');
pickAt(a.x, a.y);
pickAt(b.x, b.y);
frames(2);
test('closing a road on the route bends it', () => {
    const r = lab.map.route.nodes;
    let uses = false;
    for (let i = 0; i + 1 < r.length; i++) if (r[i] === n0 && r[i + 1] === n1) uses = true;
    check(!uses, 'route avoids the closed road');
    eq(edges.query().where(tq.eq('closed', true)).run().stats().rowCount, 2, 'both directions closed');
});
lab.sim.setClosed(eid, false);

// Every query preset.
clickOn('#tabs [data-tab="query"]');
frames(2);
const query = document.querySelectorAll('#presets button');
for (let i = 0; i < query.length; i++) {
    clickOn(query[i]);
    frames(1);
    test(`query: ${query[i].textContent}`, () => {
        check(document.querySelectorAll('#queryResult tr').length > 1, $('#queryResult').textContent.slice(0, 80));
    });
}
clickOn(query[1]);
frames(1);
test('Top-K on delay uses the range index', () => {
    check(/range index/.test([...document.querySelectorAll('#queryPlan .k-badge.ok')].map((b) => b.textContent).join(' ')),
        $('#queryPlan').textContent);
});
clickOn(query[2]);
frames(1);
test('the radius query uses the spatial index', () => {
    check(/spatial index/.test([...document.querySelectorAll('#queryPlan .k-badge.ok')].map((b) => b.textContent).join(' ')),
        $('#queryPlan').textContent);
});
shot('query');

// History: scrub back.
frames(240);
clickOn('#tabs [data-tab="history"]');
frames(1);
const scrub = $('#scrub');
test('the timeline has ticks', () => check(+scrub.max - +scrub.min >= 4, `${scrub.min}..${scrub.max}`));
scrub.value = String(+scrub.min);
scrub.dispatchEvent(new Event('input', { bubbles: true }));
frames(2);
test('scrubbing shows the past and diffs it', () => {
    check(lab.map.history != null, 'history snapshot');
    check(!$('#historyBanner').hidden, 'banner');
    check(document.querySelectorAll('#diff tr').length > 1, $('#diff').textContent.slice(0, 120));
});
shot('history');
clickOn('#goLive');
frames(1);
test('Live returns', () => check(lab.map.history == null && $('#historyBanner').hidden));

// Files.
clickOn('#tabs [data-tab="files"]');
clickOn('#runFiles');
frames(1);
test('every format round-trips', () => {
    const rows = [...document.querySelectorAll('#files tr')].slice(1);
    eq(rows.length, 6, 'formats');
    for (const r of rows) check(/✓/.test(r.textContent), r.textContent);
});
shot('files');

// Worker.
clickOn('#tabs [data-tab="worker"]');
clickOn('#runWorker');
waitFor(() => document.querySelectorAll('#workerResult tr').length > 1, 'worker result', 20000);
test('the worker answers from the snapshot', () => {
    check(document.querySelectorAll('#workerResult tr').length > 12, 'rows');
    check(/65,536/.test($('#workerStats').textContent), $('#workerStats').textContent);
});
shot('worker');

done('table-lab');
