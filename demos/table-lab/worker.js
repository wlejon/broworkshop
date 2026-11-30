// worker.js — the Worker tab: post snapshots of the vehicles and edges tables
// to analytics.js and show what it found, how long it took, and how the main
// thread's frames held up meanwhile.

import { $, h, clear } from "/lib/kit/index.js";
import { DISTRICTS, KINDS } from "/app/city.js";

export function initWorker(lab, status) {
    const { vehicles, edges } = lab.city;
    const worker = new Worker(new URL('./analytics.js', import.meta.url), { type: 'module' });
    const state = { busy: false, last: null, postMs: 0, sentAt: 0, frames: 0, worstFrame: 0 };

    worker.onmessage = (msg) => {
        state.busy = false;
        state.last = msg.data;
        const wall = performance.now() - state.sentAt;
        render(msg.data, wall);
        status.ok(`worker analysed ${msg.data.rowsSeen.toLocaleString()} rows in ${msg.data.ms.toFixed(1)} ms`);
    };

    function run() {
        if (state.busy) return;
        state.busy = true;
        const t0 = performance.now();
        const snap = { vehicles: vehicles.snapshot(), edges: edges.snapshot() };
        worker.postMessage({ ...snap, districts: DISTRICTS.map((d) => d.name), kinds: KINDS.map((k) => k.name) });
        state.postMs = performance.now() - t0;
        state.sentAt = performance.now();
        state.frames = 0; state.worstFrame = 0;
        $('#runWorker').textContent = 'Analysing…';
    }

    // Frame times while the worker runs (main.js calls tick every frame via onFrame).
    let lastFrame = performance.now();
    function tick() {
        const now = performance.now();
        if (state.busy) { state.frames++; state.worstFrame = Math.max(state.worstFrame, now - lastFrame); }
        lastFrame = now;
    }

    function render(d, wall) {
        $('#runWorker').textContent = 'Analyse a snapshot';
        const kv = $('#workerStats');
        clear(kv);
        const row = (k, v) => kv.append(h('div', null, h('span', null, k), h('b', null, v)));
        row('snapshot + post', `${state.postMs.toFixed(2)} ms (no copy)`);
        row('worker compute', `${d.ms.toFixed(1)} ms over ${d.rowsSeen.toLocaleString()} rows`);
        row('main thread meanwhile', `${state.frames} frames, longest ${state.worstFrame.toFixed(1)} ms`);
        const t = $('#workerResult');
        clear(t);
        t.append(h('tr', null, h('th', null, 'district'), h('th', null, 'kind'), h('th.num', null, 'n'),
            h('th.num', null, 'p10'), h('th.num', null, 'median'), h('th.num', null, 'p90')));
        const kmh = (v) => (v * 3.6).toFixed(0);
        for (const r of d.rows) {
            const k = KINDS.find((x) => x.name === r.kind);
            t.append(h('tr', null, h('td', null, r.district),
                h('td', null, h('i.swatch', { style: { background: k.color } }), r.kind),
                h('td.num', null, r.n.toLocaleString()),
                h('td.num', null, kmh(r.p10)), h('td.num', null, kmh(r.p50)), h('td.num', null, kmh(r.p90))));
        }
    }

    $('#runWorker').addEventListener('click', run);
    return { run, tick, state };
}
