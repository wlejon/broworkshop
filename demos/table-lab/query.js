// query.js — the Query tab: questions about the city, each shown as the
// bro.table code that answers it, run against the live tables with the plan
// the engine chose (JIT, SIMD width, which index) and the time it took.

import { $, h, clear } from "/lib/kit/index.js";
import { DISTRICTS } from "/app/city.js";

export function initQuery(lab) {
    const q = bro.table;
    const { vehicles, edges } = lab.city;
    const market = DISTRICTS.find((d) => d.name === 'Market');

    const PRESETS = [
        {
            title: 'Slowest districts',
            note: 'A hash join of every vehicle to its road, grouped by the road\'s district.',
            code: `vehicles.query()
  .join(edges, 'edge', 'id')
  .groupBy('right.district')
  .agg({ vehicles: q.count(),
         speed: q.avg('left.speed'),
         stuck: q.avg('left.delay') })
  .orderBy('speed', 'asc')`,
            build: () => vehicles.query().join(edges, 'edge', 'id').groupBy('right.district')
                .agg({ vehicles: q.count(), speed: q.avg('left.speed'), stuck: q.avg('left.delay') })
                .orderBy('speed', 'asc'),
        },
        {
            title: 'Longest stuck',
            note: 'Top-K on delay: answered from the range index without scanning.',
            code: `vehicles.query()
  .orderBy('delay', 'desc').limit(10)
  .select({ id: 'id', kind: 'kind', delay: 'delay',
            speed: 'speed', edge: 'edge' })`,
            build: () => vehicles.query().orderBy('delay', 'desc').limit(10)
                .select({ id: 'id', kind: 'kind', delay: 'delay', speed: 'speed', edge: 'edge' }),
        },
        {
            title: 'Taxis near Market',
            note: 'A radius query on the spatial index, then a dictionary filter.',
            code: `vehicles.query()
  .whereInRadius('pos', [market.x, market.y], 350)
  .where(q.eq('kind', 'taxi'))
  .select({ id: 'id', speed: 'speed', trips: 'trips' })
  .orderBy('trips', 'desc').limit(12)`,
            build: () => vehicles.query().whereInRadius('pos', [market.x, market.y], 350).where(q.eq('kind', 'taxi'))
                .select({ id: 'id', speed: 'speed', trips: 'trips' }).orderBy('trips', 'desc').limit(12),
        },
        {
            title: 'Over capacity',
            note: 'A JIT-compiled SIMD filter over the edges, grouped by road class.',
            code: `edges.query()
  .where(q.and(q.gt('ratio', 1), q.eq('closed', false)))
  .groupBy('cls')
  .agg({ roads: q.count(), vehicles: q.sum('load'),
         worst: q.max('ratio') })`,
            build: () => edges.query().where(q.and(q.gt('ratio', 1), q.eq('closed', false))).groupBy('cls')
                .agg({ roads: q.count(), vehicles: q.sum('load'), worst: q.max('ratio') }),
        },
        {
            title: 'Bridges',
            note: 'The eight river crossings: where the north and south halves of the city meet.',
            code: `edges.query()
  .where(q.eq('cls', 'bridge'))
  .select({ id: 'id', district: 'district', load: 'load',
            cap: 'cap', ratio: 'ratio', cost: 'cost' })
  .orderBy('ratio', 'desc')`,
            build: () => edges.query().where(q.eq('cls', 'bridge'))
                .select({ id: 'id', district: 'district', load: 'load', cap: 'cap', ratio: 'ratio', cost: 'cost' })
                .orderBy('ratio', 'desc'),
            roads: true,
        },
        {
            title: 'Worst road per district',
            note: 'A window function: rank roads by fullness within each district, keep rank 1.',
            code: `edges.query().where(q.gt('load', 0)).run()
  .evaluateWindows([{ op: 'rank', alias: 'rank',
      partitionBy: 'district',
      orderBy: { by: 'ratio', desc: true } }])
  .query().where(q.eq('rank', 1))
  .select({ district: 'district', id: 'id', cls: 'cls',
            load: 'load', ratio: 'ratio' })`,
            rows: () => edges.query().where(q.gt('load', 0)).run()
                .evaluateWindows([{ op: 'rank', alias: 'rank', partitionBy: 'district', orderBy: { by: 'ratio', desc: true } }])
                .query().where(q.eq('rank', 1))
                .select({ district: 'district', id: 'id', cls: 'cls', load: 'load', ratio: 'ratio' }).toArray(),
            roads: true,
        },
    ];

    let current = 0;
    const presetBox = $('#presets');
    const buttons = PRESETS.map((p, i) => {
        const b = h('button.small', { onclick: () => select(i), title: p.note }, p.title);
        presetBox.append(b);
        return b;
    });

    function select(i) {
        current = i;
        buttons.forEach((b, j) => b.classList.toggle('active', j === i));
        $('#queryCode').textContent = PRESETS[i].code;
        run();
    }

    const chip = (label, on) => h('span', { className: 'k-badge' + (on ? ' ok' : '') }, label);
    function run() {
        const p = PRESETS[current];
        const plan = $('#queryPlan');
        clear(plan);
        let rows, ms;
        if (p.build) {
            const b = p.build();
            const t0 = performance.now();
            const r = b.runWithStats();
            ms = performance.now() - t0;
            rows = r.table.query().toArray();
            plan.append(
                chip(r.usedJit ? 'JIT' : 'interpreted', r.usedJit),
                chip(r.usedSimd ? `SIMD ${r.simdWidth}` : 'scalar', r.usedSimd),
                chip('hash index', r.usedIndex), chip('range index', r.usedRangeIndex),
                chip('spatial index', r.usedSpatialIndex));
        } else {
            const t0 = performance.now();
            rows = p.rows();
            ms = performance.now() - t0;
            plan.append(chip('window', true));
        }
        $('#queryMeta').textContent = `${rows.length} rows · ${ms.toFixed(2)} ms`;
        renderRows(rows, p.roads);
    }

    function fmt(v) {
        if (typeof v !== 'number') return String(v);
        if (Number.isInteger(v)) return v.toLocaleString();
        return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2);
    }
    function renderRows(rows, roads) {
        const box = $('#queryResult');
        clear(box);
        if (!rows.length) { box.append(h('p.k-note', null, 'No rows.')); return; }
        const cols = Object.keys(rows[0]);
        const t = h('table.grid' + (roads ? '.clickable' : ''));
        t.append(h('tr', null, ...cols.map((c) => h('th', { className: typeof rows[0][c] === 'number' ? 'num' : '' }, c))));
        for (const r of rows.slice(0, 14)) {
            t.append(h('tr', { onclick: roads ? () => lab.focusRoad(r.id) : null },
                ...cols.map((c) => h('td', { className: typeof r[c] === 'number' ? 'num' : '' }, fmt(r[c])))));
        }
        box.append(t);
        if (rows.length > 14) box.append(h('p.k-note.small', null, `${rows.length - 14} more rows`));
    }

    $('#runQuery').addEventListener('click', run);
    let opened = false;
    return {
        presets: PRESETS,
        select,
        run,
        open() { if (!opened) { opened = true; select(0); } },
    };
}
