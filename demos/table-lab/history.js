// history.js — the History tab: a timeline over the edges table.
//
// Every COMMIT_EVERY syncs the live edges table is committed to a
// bro.table timeline (commitSnapshot: the cells that changed since the last
// tick, with a full copy-on-write keyframe every KEYFRAME ticks); the newest
// MAX_TICKS are kept. The slider scrubs it: the map draws the roads from
// snapshotAt(tick) while the city keeps running underneath, and diff(tick,
// now) lists the roads whose load changed most since then.

import { $, h, clear } from "/lib/kit/index.js";
import { ratioColor } from "/app/map.js";

const COMMIT_EVERY = 4, KEYFRAME = 32, MAX_TICKS = 180;

export function initHistory(lab, setStep) {
    const { edges } = lab.city;
    const { map, sim } = lab;
    const tl = bro.table.createTimeline(edges, { keyframeInterval: KEYFRAME, maxTicks: MAX_TICKS });
    const colNames = Object.keys(edges.query().limit(1).toArray()[0]);
    const LOAD = colNames.indexOf('load'), RATIO = colNames.indexOf('ratio');
    const simTimeAt = new Map();
    let tick = 0, viewing = null, commitMs = 0;

    const scrub = $('#scrub');
    const statsBox = $('#tlStats');
    const clock = (s) => {
        const t = Math.floor(s) + 7 * 3600;
        const p = (n) => String(n).padStart(2, '0');
        return `${p(Math.floor(t / 3600) % 24)}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`;
    };

    function commit() {
        if (sim.syncs % COMMIT_EVERY !== 0) return;
        const t0 = performance.now();
        tl.commitSnapshot(++tick);
        commitMs = performance.now() - t0;
        simTimeAt.set(tick, sim.simTime);
        for (const k of simTimeAt.keys()) if (k < tl.minTick) simTimeAt.delete(k);
        scrub.min = String(tl.minTick);
        scrub.max = String(tl.maxTick);
        if (viewing == null) scrub.value = String(tl.maxTick);
        setStep('timeline', 'timeline', `tick ${tick} · ${tl.tickCount} kept · commit ${commitMs.toFixed(1)} ms`);
        renderStats();
        if (viewing != null) renderDiff();
    }

    function renderStats() {
        clear(statsBox);
        const row = (k, v) => statsBox.append(h('div', null, h('span', null, k), h('b', null, v)));
        row('ticks kept', `${tl.tickCount} (${clock(simTimeAt.get(tl.minTick) || 0)} – ${clock(simTimeAt.get(tl.maxTick) || 0)})`);
        row('viewing', viewing == null ? 'live' : `tick ${viewing}, ${clock(simTimeAt.get(viewing) || 0)}`);
        row('last commit', `${commitMs.toFixed(2)} ms`);
    }

    function view(t) {
        if (t >= tl.maxTick) return goLive();
        viewing = t;
        const t0 = performance.now();
        map.history = tl.snapshotAt(t);
        const ms = performance.now() - t0;
        map.roadsDirty = true;
        const banner = $('#historyBanner');
        banner.hidden = false;
        const ago = (sim.simTime - (simTimeAt.get(t) || 0)) / 60;
        banner.textContent = `history · ${clock(simTimeAt.get(t) || 0)}, ${ago.toFixed(1)} simulated min ago · snapshotAt ${ms.toFixed(2)} ms · vehicles hidden`;
        renderStats();
        renderDiff();
    }

    function goLive() {
        viewing = null;
        map.history = null;
        map.roadsDirty = true;
        scrub.value = String(tl.maxTick);
        $('#historyBanner').hidden = true;
        clear($('#diff'));
        $('#diff').append(h('p.k-note', null, 'Drag the slider back to compare.'));
        renderStats();
    }

    function renderDiff() {
        const box = $('#diff');
        clear(box);
        const t0 = performance.now();
        const d = tl.diff(viewing, tl.maxTick);
        const ms = performance.now() - t0;
        const loads = d.modified.filter((m) => m.colIdx === LOAD);
        const rising = loads.slice().sort((a, b) => (b.newValue - b.oldValue) - (a.newValue - a.oldValue)).slice(0, 6);
        box.append(h('div.k-kv', null,
            h('div', null, h('span', null, 'cells changed'), h('b', null, d.modified.length.toLocaleString())),
            h('div', null, h('span', null, 'roads whose load changed'), h('b', null, loads.length.toLocaleString())),
            h('div', null, h('span', null, 'diff'), h('b', null, `${ms.toFixed(2)} ms`))));
        const live = edges.columnArray('ratio');
        const t = h('table.grid.clickable');
        t.append(h('tr', null, h('th', null, 'filling fastest'), h('th.num', null, 'then'), h('th.num', null, 'now'), h('th.num', null, 'full now')));
        for (const m of rising) {
            const id = m.loc.chunkIdx * bro.table.CHUNK_ROWS + m.loc.rowIdx;
            t.append(h('tr', { onclick: () => lab.focusRoad(id) },
                h('td', null, h('i.swatch', { style: { background: ratioColor(live[id]) } }), `road ${id}`),
                h('td.num', null, String(m.oldValue)), h('td.num', null, String(m.newValue)),
                h('td.num', null, `${(live[id] * 100).toFixed(0)}%`)));
        }
        box.append(t);
    }

    scrub.addEventListener('input', () => view(+scrub.value));
    $('#goLive').addEventListener('click', goLive);
    lab.onSync.push(commit);
    renderStats();
    return { timeline: tl, view, goLive, get tick() { return tick; }, RATIO };
}
