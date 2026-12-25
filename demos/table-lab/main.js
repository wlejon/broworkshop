// main.js — Table Lab: the city, its tables, the GPU traffic, and the panels.
//
// Every frame the GPU steps the vehicles and the map splats them. Every
// SYNC_FRAMES frames the tables catch up (sim.sync: the edges table whole,
// four vehicle chunks of sixteen), and everything that reads the tables
// refreshes: the reactive monitors (only the chunks that sync rewrote), the
// worst-roads query, the inspector, the timeline. The strip under the map
// shows that path with its numbers.

import { boot, $, h, clear, segmented, tabs, frameLoop, fpsMeter, stats } from "/lib/kit/index.js";
import { rowKeys } from "/lib/kit/dom.js";
import { buildCity, KINDS, DISTRICTS } from "/app/city.js";
import { createSim } from "/app/sim.js";
import { createMap, ratioColor } from "/app/map.js";
import { initQuery } from "/app/query.js";
import { initHistory } from "/app/history.js";
import { initFiles } from "/app/files.js";
import { initWorker } from "/app/worker.js";

const { status } = boot();
const q = bro.table;
const SYNC_FRAMES = 8;
const kmh = (ms) => (ms * 3.6).toFixed(0);
/** Simulated time of day, the city waking at 07:00. */
const fmtClock = (s) => {
    const t = Math.floor(s) + 7 * 3600;
    const p = (n) => String(n).padStart(2, '0');
    return `${p(Math.floor(t / 3600) % 24)}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`;
};

status.busy('building the city…');
const city = buildCity();
const sim = createSim(city);
const { vehicles, edges, nodes } = city;
const graph = q.createGraph(edges, { srcCol: 'src', dstCol: 'dst', weightCol: 'cost', directed: true });

$('#device').textContent = bro.kernel.gpu ? 'kernels on GPU' : 'kernels on CPU';
$('#kinds').append(...KINDS.map((k) => h('span', null, h('i', { style: { background: k.color } }), k.name)));

// ── state the panels share ─────────────────────────────────────────────────
const lab = {
    city, sim, graph, tool: 'inspect',
    selection: null,          // { kind: 'vehicle', id } | { kind: 'road', id } | { kind: 'route', a, b }
    routeA: null,
    onSync: [],
};
window.lab = lab;

const map = createMap($('#map'), city, sim, { onPick: pick });
lab.map = map;

// ── toolbar ────────────────────────────────────────────────────────────────
const loop = frameLoop(frame);
const playBtn = $('#play');
function setRunning(on) {
    sim.running = on;
    playBtn.textContent = on ? 'Pause' : 'Play';
    playBtn.classList.toggle('active', !on);
}
playBtn.addEventListener('click', () => setRunning(!sim.running));
rowKeys(document.body, 'table.grid.clickable tr:not(:first-child)');
document.addEventListener('keydown', (ev) => {
    if (ev.key === ' ' && !(ev.target instanceof HTMLInputElement) && !(ev.target instanceof HTMLTextAreaElement)) {
        ev.preventDefault(); setRunning(!sim.running);
    }
});
segmented('#speed', [[1, '1×'], [6, '6×'], [20, '20×']], {
    value: sim.timeScale, onChange: (v) => { sim.timeScale = v; }, title: (v) => `${v} simulated seconds per second`,
});
const TOOL_HINT = {
    inspect: 'click a vehicle to read its row',
    route: 'click a start, then a destination: the fastest route at the current load',
    close: 'click a road to close it (again to reopen); traffic re-routes around it',
};
segmented('#tool', [['inspect', 'Inspect'], ['route', 'Route'], ['close', 'Close road']], {
    value: 'inspect', title: (v) => TOOL_HINT[v],
    onChange: (v) => { lab.tool = v; lab.routeA = null; $('#mapHint').textContent = TOOL_HINT[v]; },
});
$('#showTraffic').addEventListener('change', (ev) => {
    map.showTraffic = ev.target.checked;
    $('#trafficChip').classList.toggle('on', ev.target.checked);
});

// ── picking ────────────────────────────────────────────────────────────────
function nearestNode(x, y) {
    const r = nodes.nearest('pos', [x, y], 1, 400).query().toArray()[0];
    return r ? r.id : null;
}
function pick(x, y) {
    const reach = 40 / Math.sqrt(map.view.zoom);
    if (lab.tool === 'inspect') {
        const r = vehicles.nearest('pos', [x, y], 1, reach * 3).query().toArray()[0];
        lab.selection = r ? { kind: 'vehicle', id: r.id } : null;
        lab.routeA = null;
        map.route = null; map.marks = [];
    } else if (lab.tool === 'close') {
        const r = edges.nearest('mid', [x, y], 1, reach * 4).query().toArray()[0];
        if (r) {
            sim.setClosed(r.id, !r.closed);
            lab.selection = { kind: 'road', id: r.id };
            map.roadsDirty = true;
            status.ok(`${r.closed ? 'reopened' : 'closed'} ${r.cls} ${r.id} in ${r.district}`);
        }
    } else if (lab.tool === 'route') {
        const n = nearestNode(x, y);
        if (n == null) return;
        if (lab.routeA == null || lab.selection?.kind === 'route') {
            lab.routeA = n;
            lab.selection = null;
            map.route = null;
            map.marks = [{ x: city.gpu.nodeX[n], y: city.gpu.nodeY[n], label: 'A' }];
        } else {
            lab.selection = { kind: 'route', a: lab.routeA, b: n };
            lab.routeA = null;
        }
    }
    renderInspector();
    map.overlayDirty = true;
}

/** shortestPath over the cost column (refreshed only if the edges changed) + what it crosses. */
function route(a, b) {
    graph.refresh(edges);
    const t0 = performance.now();
    const p = graph.shortestPath(a, b, { weighted: true });
    const ms = performance.now() - t0;
    if (!p.found) return { found: false, ms };
    const ids = p.edgeLocs.map((l) => l.chunkIdx * q.CHUNK_ROWS + l.rowIdx);
    const g = city.gpu;
    let dist = 0, free = 0, bridges = 0;
    for (const e of ids) { dist += g.len[e]; free += g.len[e] / g.limit[e]; bridges += g.bridge[e]; }
    return { found: true, nodes: p.nodes, ids, secs: p.totalWeight, free, dist, bridges, ms };
}

// ── inspector ──────────────────────────────────────────────────────────────
const kv = (rows) => h('div.k-kv', null, ...rows.map(([k, v, cls]) => h('div', null, h('span', null, k), h('b', { className: cls || '' }, v))));
function roadRow(id) { return edges.query().where(q.eq('id', id)).toArray()[0]; }
function renderInspector() {
    const box = $('#inspector');
    const sel = lab.selection;
    const prev = map.selection;
    clear(box);
    map.selection = null;
    if (!sel) {
        box.append(h('p.k-note', null, lab.tool === 'route' && lab.routeA != null
            ? 'Now click the destination.'
            : TOOL_HINT[lab.tool] + '.'));
        return;
    }
    if (sel.kind === 'vehicle') {
        const v = vehicles.query().where(q.eq('id', sel.id)).toArray()[0];
        if (!v) return;
        const r = roadRow(v.edge);
        const kind = KINDS.find((k) => k.name === v.kind);
        const same = prev && prev.kind === 'vehicle' && prev.id === v.id;   // keep the followed position
        map.selection = { kind: 'vehicle', id: v.id, x: same ? prev.x : v.x, y: same ? prev.y : v.y, tx: v.tx, ty: v.ty };
        box.append(
            h('div.ins-head', null, h('i.swatch', { style: { background: kind.color } }), `${v.kind} #${v.id}`,
                h('span.dim', null, `row ${v.id % q.CHUNK_ROWS} of chunk ${Math.floor(v.id / q.CHUNK_ROWS)}`)),
            kv([
                ['speed', `${kmh(v.speed)} km/h`, v.speed < 3 ? 'err' : ''],
                ['on', `${r.cls} ${r.id}, ${r.district}`],
                ['road load', `${r.load} / ${r.cap.toFixed(0)}  (${(r.ratio * 100).toFixed(0)}%)`, r.ratio > 1 ? 'warn' : ''],
                ['trips done', String(v.trips)],
                ['stuck this trip', `${v.delay.toFixed(0)} s`, v.delay > 120 ? 'warn' : ''],
            ]),
            h('div.k-row', null, h('button.small', { onclick: () => routeVehicle(v) }, 'Route to its destination')),
        );
        return;
    }
    if (sel.kind === 'road') {
        const r = roadRow(sel.id);
        const g = city.gpu;
        map.selection = { segment: [g.nodeX[r.src], g.nodeY[r.src], g.nodeX[r.dst], g.nodeY[r.dst]] };
        box.append(
            h('div.ins-head', null, h('i.swatch', { style: { background: r.closed ? '#ff2bd6' : ratioColor(r.ratio) } }),
                `${r.cls} ${r.id}`, h('span.dim', null, r.district)),
            kv([
                ['state', r.closed ? 'closed' : 'open', r.closed ? 'err' : 'ok'],
                ['load', `${r.load} vehicles of ${r.cap.toFixed(0)}`],
                ['travel time', `${r.cost.toFixed(0)} s  (free ${(r.len / r.limit).toFixed(0)} s)`],
                ['length · lanes', `${r.len.toFixed(0)} m · ${r.lanes}`],
                ['limit', `${kmh(r.limit)} km/h`],
            ]),
            h('div.k-row', null, h('button.small', { onclick: () => { sim.setClosed(r.id, !r.closed); map.roadsDirty = true; renderInspector(); } },
                r.closed ? 'Reopen' : 'Close this road')),
        );
        return;
    }
    if (sel.kind === 'route') {
        const res = route(sel.a, sel.b);
        const g = city.gpu;
        map.marks = [{ x: g.nodeX[sel.a], y: g.nodeY[sel.a], label: 'A' }, { x: g.nodeX[sel.b], y: g.nodeY[sel.b], label: 'B' }];
        map.route = res.found ? { nodes: res.nodes } : null;
        if (!res.found) { box.append(h('p.k-note.warn', null, 'No route: every way there is closed.')); return; }
        const slow = res.secs / res.free;
        box.append(
            h('div.ins-head', null, h('i.swatch', { style: { background: '#fff' } }), 'Fastest route now',
                h('span.dim', null, `graph.shortestPath · ${res.ms.toFixed(2)} ms`)),
            kv([
                ['travel time', `${(res.secs / 60).toFixed(1)} min`, slow > 2 ? 'err' : slow > 1.3 ? 'warn' : 'ok'],
                ['empty roads', `${(res.free / 60).toFixed(1)} min  (×${slow.toFixed(2)})`],
                ['distance', `${(res.dist / 1000).toFixed(2)} km over ${res.ids.length} roads`],
                ['bridges', String(res.bridges)],
            ]),
            h('p.k-note.small', null, 'Weights are the edges table\'s cost column, re-derived every sync from the live load. Close a road on the route and it bends.'),
        );
    }
}
function routeVehicle(v) {
    const a = city.gpu.dst[v.edge], b = nearestNode(v.tx, v.ty);
    if (b == null) return;
    lab.selection = { kind: 'route', a, b };
    renderInspector();
    map.overlayDirty = true;
}

// ── reactive monitors ──────────────────────────────────────────────────────
const rqDistricts = vehicles.query().join(edges, 'edge', 'id').groupBy('right.district').agg({
    n: q.count(), speed: q.avg('left.speed'), delay: q.avg('left.delay'),
}).reactive();
const rqFleet = vehicles.query().groupBy('kind').agg({
    n: q.count(), speed: q.avg('speed'), trips: q.sum('trips'), delay: q.avg('delay'),
}).reactive();
const last = { districts: null, fleet: null };
rqDistricts.onChange((ev) => { last.districts = ev; });
rqFleet.onChange((ev) => { last.fleet = ev; });
const rqLabel = (ev) => ev ? `${ev.recomputedChunks} recomputed · ${ev.reusedChunks} reused` : '';

function renderDistricts() {
    const ev = last.districts;
    if (!ev) return;
    $('#rqDistricts').textContent = rqLabel(ev);
    const rows = ev.table.query().orderBy('speed', 'asc').toArray();
    const t = $('#districts');
    clear(t);
    t.append(h('tr', null, h('th', null, 'district'), h('th.num', null, 'vehicles'), h('th', null, 'avg speed'), h('th.num', null, 'stuck')));
    for (const r of rows) {
        const frac = Math.min(r.speed / 12, 1);
        t.append(h('tr', null,
            h('td', null, r['right.district']),
            h('td.num', null, r.n.toLocaleString()),
            h('td', null, h('div.bar', null, h('i', { style: { width: `${frac * 100}%`, background: ratioColor(1.6 - frac * 1.6) } }), h('span', null, `${kmh(r.speed)} km/h`))),
            h('td.num', null, `${r.delay.toFixed(0)} s`)));
    }
}
function renderFleet() {
    const ev = last.fleet;
    if (!ev) return;
    $('#rqFleet').textContent = rqLabel(ev);
    const rows = ev.table.query().toArray();
    const box = $('#fleet');
    clear(box);
    for (const k of KINDS) {
        const r = rows.find((x) => x.kind === k.name);
        if (!r) continue;
        box.append(h('div.fleet-card', null,
            h('div.fleet-name', null, h('i.swatch', { style: { background: k.color } }), k.name),
            h('div.fleet-big', null, r.n.toLocaleString()),
            h('div.dim', null, `${kmh(r.speed)} km/h · ${r.trips.toLocaleString()} trips`)));
    }
}
function renderHot() {
    const t0 = performance.now();
    const rows = edges.query().where(q.eq('closed', false)).orderBy('ratio', 'desc').limit(6)
        .select({ id: 'id', cls: 'cls', district: 'district', load: 'load', cap: 'cap', ratio: 'ratio' }).toArray();
    $('#hotMs').textContent = `orderBy ratio · ${(performance.now() - t0).toFixed(2)} ms`;
    const t = $('#hot');
    clear(t);
    t.append(h('tr', null, h('th', null, 'road'), h('th', null, 'district'), h('th.num', null, 'load'), h('th.num', null, 'full')));
    for (const r of rows) {
        t.append(h('tr', { onclick: () => focusRoad(r.id) },
            h('td', null, h('i.swatch', { style: { background: ratioColor(r.ratio) } }), `${r.cls} ${r.id}`),
            h('td', null, r.district),
            h('td.num', null, `${r.load}/${r.cap.toFixed(0)}`),
            h('td.num', { className: 'num ' + (r.ratio > 1.6 ? 'err' : 'warn') }, `${(r.ratio * 100).toFixed(0)}%`)));
    }
}
function focusRoad(id) {
    const r = roadRow(id);
    const v = map.view;
    v.zoom = 6;
    v.ox = r.mx - 4490 / v.zoom / 2;
    v.oy = r.my - 2830 / v.zoom / 2;
    v.ox = Math.min(Math.max(v.ox, 0), 4490 - 4490 / v.zoom);
    v.oy = Math.min(Math.max(v.oy, 0), 2830 - 2830 / v.zoom);
    lab.selection = { kind: 'road', id };
    map.roadsDirty = map.overlayDirty = true;
    renderInspector();
}
lab.focusRoad = focusRoad;

// ── the data path strip ────────────────────────────────────────────────────
const strip = $('#pipeline');
const steps = ['gpu', 'sync', 'reactive', 'timeline'].map((k) => {
    const node = h('div.step', null, h('b'), h('span'));
    strip.append(node);
    if (k !== 'timeline') strip.append(h('div.arrow', null, '→'));
    return [k, node];
});
const stepNode = Object.fromEntries(steps);
function setStep(k, title, detail) {
    stepNode[k].children[0].textContent = title;
    stepNode[k].children[1].textContent = detail;
}

// ── frame / sync ───────────────────────────────────────────────────────────
const fps = fpsMeter();
const bar = stats('#stats', { fps: 'fps', rows: 'rows', sync: 'sync' });
bar.set('rows', (sim.N + sim.E + nodes.stats().rowCount).toLocaleString());
let framesSinceSync = SYNC_FRAMES;

function sync() {
    sim.sync();
    for (const rq of [rqDistricts, rqFleet]) if (rq.dirty()) rq.refresh();
    renderDistricts();
    renderFleet();
    renderHot();
    if (lab.selection && lab.selection.kind !== 'route') renderInspector();
    for (const fn of lab.onSync) fn();
    if (!map.history) map.roadsDirty = true;
    map.overlayDirty = true;
    setStep('sync', 'sync → tables', `edges whole · vehicle chunks ${sim.lastChunks.join(', ')} · ${sim.lastSyncMs.toFixed(1)} ms`);
    setStep('reactive', 'reactive queries', last.fleet ? rqLabel(last.fleet) : '');
    bar.set('sync', `${sim.lastSyncMs.toFixed(1)} ms`);
}
lab.sync = sync;

// The selected vehicle's ring follows the GPU's copy of its position, not the
// table's (which lags by up to four syncs): two 4-byte readLater copies a
// frame, picked up when ready, never waited on.
const follow = { id: -1, pending: null, xy: new Float32Array(1) };
function followSelection() {
    const sel = lab.selection;
    if (!sel || sel.kind !== 'vehicle' || !map.selection) { follow.pending = null; return; }
    if (follow.pending && follow.id === sel.id) {
        const [rx, ry] = follow.pending;
        if (!rx.ready || !ry.ready) return;
        map.selection.x = rx.read(follow.xy)[0];
        map.selection.y = ry.read(follow.xy)[0];
        rx.release(); ry.release();
        map.overlayDirty = true;
    }
    follow.id = sel.id;
    follow.pending = [sim.col.x.readLater(sel.id * 4, 4), sim.col.y.readLater(sel.id * 4, 4)];
}

function frame(dt) {
    if (sim.running) {
        sim.step(dt);
        if (++framesSinceSync >= SYNC_FRAMES) { framesSinceSync = 0; sync(); }
    }
    followSelection();
    map.frame();
    if (lab.ready) worker.tick();
    $('#clock').textContent = fmtClock(sim.simTime);
    bar.set('fps', fps.tick().toFixed(0));
}
setStep('gpu', 'GPU step', `${sim.N.toLocaleString()} vehicle rows in KernelBuffers, one dispatch a frame`);
setStep('timeline', 'timeline', 'every sync commits the edges table');

// ── panels ─────────────────────────────────────────────────────────────────
const query = initQuery(lab);
const history = initHistory(lab, setStep);
const files = initFiles(lab, status);
const worker = initWorker(lab, status);
tabs('#tabs', { onChange: (name) => { if (name === 'query') query.open(); } });

map.fit();
sync();
status.ok(`${sim.N.toLocaleString()} vehicles on ${sim.E.toLocaleString()} roads across ${DISTRICTS.length} districts`);
lab.ready = true;
