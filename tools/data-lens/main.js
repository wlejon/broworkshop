// main.js — Data Lens: load any table-shaped data, look at it the way the
// person asks, and keep a list of what the view gets wrong.
//
// The spec (which view, which fields, scale, rounding, wrapping...) is the
// whole state of the picture. A control the person touches pins that key;
// heal fixes only keys nobody pinned. Agents drive the same loop through
// window.__LENS (bro-ctl eval, or a headless test):
//   __LENS.load(text | { path })   ingest, profile, auto-pick a view
//   __LENS.report()                { spec, pins, manifest, findings }
//   __LENS.set(patch, { pin })     change the spec (pin: as the person would)
//   __LENS.fix(id)                 apply one finding's fix
//   __LENS.heal()                  apply fixes until none apply; the steps

import { boot, $, h, clear, segmented } from '/lib/kit/index.js';
import { ingest } from './ingest.js';
import { profile } from './profile.js';
import { tableView } from './views/table.js';
import { chartView } from './views/chart.js';
import { autoSpec, findings, applyFix, heal as healLoop } from './heal.js';

const app = boot({ menu: false });
const state = { data: null, name: '', format: '', spec: { view: 'table' }, pins: new Set(), manifest: null, findings: [], history: [] };

const viewSeg = segmented('#view-seg', [['table', 'table'], ['bar', 'bars'], ['line', 'lines'], ['scatter', 'scatter']], {
    onChange: (v) => userSet({ view: v }),
});

function userSet(patch) {
    for (const k of Object.keys(patch)) state.pins.add(k);
    set(patch);
}

function set(patch) {
    state.spec = applyFix(state.spec, patch);
    render();
}

function renderOnly(spec) {
    const host = $('#view');
    const view = spec.view === 'table' ? tableView : chartView;
    return view.render(host, state.data, spec);
}

function check(manifest, spec) {
    return findings(manifest, state.data, spec, state.pins, '#view');
}

function render() {
    if (!state.data) return;
    state.manifest = renderOnly(state.spec);
    state.findings = check(state.manifest, state.spec);
    syncControls();
    showFindings();
    const n = state.findings.length;
    app.status.ok(`${state.name}: ` + (n ? `${n} finding${n > 1 ? 's' : ''}` : 'nothing wrong found'));
}

function fieldOptions(sel, kinds, value, allowNone) {
    clear(sel);
    if (allowNone) sel.appendChild(h('option', { value: '' }, '(count)'));
    for (const f of state.data.prof.fields) {
        if (kinds && !kinds.includes(f.kind)) continue;
        sel.appendChild(h('option', { value: f.name }, `${f.name} · ${f.kind}`));
    }
    sel.value = value || '';
}

function syncControls() {
    const s = state.spec;
    viewSeg.value = s.view;
    const chart = s.view !== 'table';
    $('#chart-controls').hidden = !chart;
    if (chart) {
        const xKinds = s.view === 'scatter' ? ['number', 'id'] : s.view === 'line' ? ['time', 'number', 'id'] : ['category', 'bool', 'text'];
        fieldOptions($('#x-field'), xKinds, s.x);
        fieldOptions($('#y-field'), ['number', 'id'], s.agg === 'count' ? '' : s.y, s.view !== 'scatter');
        $('#agg').value = s.agg || 'sum';
        $('#agg').hidden = s.view === 'scatter';
        $('#scale').value = s.scale || 'linear';
        $('#top-n').value = s.topN || '';
    }
    for (const el of document.querySelectorAll('[data-pin]')) el.classList.toggle('pinned', state.pins.has(el.dataset.pin));
    $('#pins').textContent = state.pins.size ? 'your choices: ' + Array.from(state.pins).join(', ') : '';
}

function showFindings() {
    const list = $('#findings');
    clear(list);
    const n = state.findings.length;
    $('#find-count').textContent = n ? `${n} finding${n > 1 ? 's' : ''}` : 'nothing wrong found';
    $('#find-count').className = 'k-badge ' + (n ? (state.findings.some((f) => f.severity === 'error') ? 'err' : 'warn') : 'ok');
    $('#heal').disabled = !state.findings.some((f) => f.fix && !f.blockedBy);
    for (const f of state.findings) {
        const action = f.fix && !f.blockedBy
            ? h('button.small', { id: 'fix-' + f.id, onclick: () => { set(f.fix); log(`fixed ${f.kind}`, f.fix); } }, 'fix')
            : f.blockedBy ? h('span.lens-blocked', null, 'kept: ' + f.blockedBy.map((b) => b.slice(4)).join(', ')) : null;
        list.appendChild(h('li.lens-finding.' + f.severity, { dataset: { kind: f.kind } },
            h('div.lens-f-head', null, h('span.lens-f-kind', null, f.kind), h('span.lens-f-check', null, f.check),
                f.count > 1 ? h('span.lens-f-check', null, '×' + f.count) : null, h('span.k-spacer'), action),
            h('div.lens-f-msg', null, f.message),
            f.fix ? h('div.lens-f-fix', null, 'fix: ' + JSON.stringify(f.fix)) : null));
    }
}

function log(what, patch) {
    state.history.push({ what, patch });
    const el = $('#history');
    el.appendChild(h('div', null, what + (patch ? ' ' + JSON.stringify(patch) : '')));
    el.scrollTop = el.scrollHeight;
}

function load(input, opts) {
    const t0 = Date.now();
    const { table, format, name } = ingest(input, opts);
    const prof = profile(table);
    state.data = { table, prof };
    state.name = name;
    state.format = format;
    state.pins = new Set();
    state.spec = autoSpec(prof);
    clear($('#history'));
    state.history = [];
    $('#source').textContent = `${name} · ${format} · ${prof.rows.toLocaleString('en-US')} rows × ${prof.fields.length} fields`;
    showProfile(prof);
    log(`loaded in ${Date.now() - t0} ms, picked ${state.spec.view}`);
    render();
    return report();
}

function showProfile(prof) {
    const el = $('#profile');
    clear(el);
    for (const f of prof.fields) {
        const range = f.min != null && f.kind !== 'time' ? `${+f.min.toPrecision(4)} … ${+f.max.toPrecision(4)}`
            : f.kind === 'time' ? `${new Date(f.min).toISOString().slice(0, 10)} … ${new Date(f.max).toISOString().slice(0, 10)}`
            : `${f.distinct} distinct`;
        el.appendChild(h('div.lens-field', null, h('span.lens-field-name', null, f.name), h('span.lens-th-kind', null, f.kind),
            h('span.k-spacer'), h('span.lens-field-range', null, range + (f.nulls ? ` · ${f.nulls} empty` : ''))));
    }
}

function report() {
    return {
        name: state.name, format: state.format, spec: state.spec, pins: Array.from(state.pins),
        manifest: state.manifest, findings: state.findings.map((f) => Object.assign({}, f)),
    };
}

function heal() {
    const r = healLoop(state.spec, renderOnly, check, 8);
    state.spec = r.spec;
    for (const s of r.steps) log('healed ' + s.applied.map((a) => a.kind).join(', '));
    render();
    return { steps: r.steps, findings: state.findings.length, spec: state.spec };
}

// ---- controls --------------------------------------------------------------
$('#x-field').addEventListener('change', (e) => userSet({ x: e.target.value }));
$('#y-field').addEventListener('change', (e) => userSet(e.target.value ? { y: e.target.value, agg: state.spec.agg === 'count' ? 'sum' : state.spec.agg } : { agg: 'count' }));
$('#agg').addEventListener('change', (e) => userSet({ agg: e.target.value }));
$('#scale').addEventListener('change', (e) => userSet({ scale: e.target.value }));
$('#top-n').addEventListener('change', (e) => userSet({ topN: Number(e.target.value) || 0 }));
$('#heal').addEventListener('click', () => heal());
$('#unpin').addEventListener('click', () => { state.pins.clear(); render(); });
$('#load-path').addEventListener('click', () => {
    const p = $('#path').value.trim();
    if (!p) return;
    try { load({ path: p }); } catch (e) { app.status.error(e.message); }
});
$('#load-paste').addEventListener('click', () => {
    const t = $('#paste').value;
    if (!t.trim()) return;
    try { load(t); } catch (e) { app.status.error(e.message); }
});
window.addEventListener('resize', () => render());

window.__LENS = {
    load: (input, opts) => load(input, opts),
    report,
    set: (patch, opts) => { (opts && opts.pin ? userSet : set)(patch); return report(); },
    fix: (id) => { const f = state.findings.find((x) => x.id === id); if (f && f.fix && !f.blockedBy) set(f.fix); return report(); },
    heal,
    unpin: () => { state.pins.clear(); render(); return report(); },
    get state() { return state; },
};

try {
    const sample = require('path').join(bro.app.dir, 'samples', 'cities.csv');
    $('#path').value = sample;
    load({ path: sample });
} catch (e) {
    app.status.warn('paste data or give a path to start (' + e.message + ')');
}
