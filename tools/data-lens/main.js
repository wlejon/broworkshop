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
import { ingest, tableOf } from './ingest.js';
import { deriveFields, derivedText } from './derive.js';
import { profile } from './profile.js';
import { notesOf } from './notes.js';
import { tableView } from './views/table.js';
import { chartView } from './views/chart.js';
import { aggOf } from './views/agg.js';
import { versusOf, REST } from './views/versus.js';
import { autoSpec, withAxes, findings, applyFix, heal as healLoop } from './heal.js';
import { applyWhere, describeWhere } from './filter.js';
import { initAsk, askNow, exploreNow, currentCompanion, markAnswerStale } from './ask-ui.js';
import { watchFile } from './watch.js';
import { shopNdjson } from './samples/shop.js';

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
    state.spec = withAxes(applyFix(state.spec, patch), state.data.prof);
    render();
}

/** Draw `spec` into any element (the main view, or an explore card); returns the manifest. */
function renderInto(host, spec) {
    const view = spec.view === 'table' ? tableView : chartView;
    const { table, prof } = state.data;
    const data = { table: applyWhere(table, spec.where, prof), all: table, prof, whereText: describeWhere(spec.where, prof) };
    clear(host);
    if (spec.title) host.appendChild(h('div.lens-title', null, spec.title));
    if (data.whereText) {
        const n = data.table.stats().rowCount;
        // A share's bars are of every row a group has; the filter is what is measured.
        const rows = view !== chartView ? 'rows' : aggOf(spec) === 'share' ? 'rows are the ones counted' : versusOf(spec, prof) === REST ? 'rows against the rest' : 'rows';
        host.appendChild(h('div.lens-filter', null, `${n.toLocaleString('en-US')} of ${prof.rows.toLocaleString('en-US')} ${rows}, ${data.whereText}`));
    }
    const body = h('div.lens-body');
    host.appendChild(body);
    const m = view.render(body, data, spec);
    m.filtered = !!data.whereText;
    m.where = data.whereText;
    m.filterStated = !data.whereText || (host.textContent || '').includes(data.whereText);
    m.rowsMatched = data.whereText ? data.table.stats().rowCount : prof.rows;
    m.rowsAll = prof.rows;
    return m;
}

function renderOnly(spec) {
    state.drawnAt = viewBox();
    return renderInto($('#view'), spec);
}

// A chart is drawn to the size of its box, and what shares the page with it
// (the answer, the controls, a change note) moves that box.
function viewBox() {
    const r = $('#view').getBoundingClientRect();
    return `${Math.round(r.width)}x${Math.round(r.height)}`;
}

function fitsItsBox() {
    return $('#view').hidden || state.drawnAt === viewBox();
}

function checkIn(root, manifest, spec, pins) {
    return findings(manifest, state.data, spec, pins || state.pins, root);
}

function check(manifest, spec) {
    return checkIn('#view', manifest, spec);
}

/**
 * When a pinned choice blocks a fix, the fixed view goes beside the person's,
 * small, with what theirs hides; only if it passes every check itself.
 * Returns whether the strip is showing.
 */
function showAlt() {
    const el = $('#alt');
    const blocked = state.findings.filter((f) => f.fix && f.blockedBy);
    const hide = () => { el.hidden = true; clear(el); return false; };
    if (!blocked.length) return hide();
    let alt = state.spec;
    for (const f of blocked) alt = applyFix(alt, f.fix);
    const keys = Array.from(new Set(blocked.flatMap((f) => f.blockedBy.map((b) => b.slice(4)))));
    clear(el);
    el.hidden = false;
    const view = h('div.lens-alt-view', { id: 'lens-alt-view' });
    el.appendChild(h('div.lens-alt-text', null,
        h('span.k-cap', null, 'your choice hides something'),
        h('div', null, blocked.map((f) => f.message).join(' ')),
        h('div.k-sub', null, 'the same view with ' + keys.map((k) => `${k} ${JSON.stringify(alt[k])}`).join(', ') + ':'),
        h('button.small', { id: 'alt-use', onclick: () => { for (const k of keys) state.pins.delete(k); set(Object.fromEntries(keys.map((k) => [k, alt[k]]))); } }, 'use this')));
    el.appendChild(view);
    // Healed in its own strip like any view (its own size has its own needs),
    // the person's other choices and the changed keys held.
    const pins = new Set(state.pins);
    const r = healLoop(alt, (s) => renderInto(view, s), (m, s) => checkIn('#lens-alt-view', m, s, pins));
    alt = r.spec;
    const wrong = r.findings.filter((f) => f.severity === 'error');
    if (wrong.length) {
        state.altRejected = { spec: alt, findings: wrong.map((f) => f.kind + ': ' + f.message) };
        return hide();
    }
    state.altRejected = null;
    state.alt = { spec: alt, keys, hides: blocked.map((f) => f.kind) };
    return true;
}

function render() {
    if (!state.data) return;
    state.alt = null;
    const altBefore = !$('#alt').hidden;
    state.manifest = renderOnly(state.spec);
    state.findings = check(state.manifest, state.spec);
    // The strip takes height from the main view: draw that again at its new size.
    if (showAlt() !== altBefore) {
        state.manifest = renderOnly(state.spec);
        state.findings = check(state.manifest, state.spec);
    }
    syncControls();
    if (!fitsItsBox()) {
        state.manifest = renderOnly(state.spec);
        state.findings = check(state.manifest, state.spec);
    }
    showFindings();
    const n = state.findings.length;
    app.status.ok(`${state.name}: ` + (n ? `${n} finding${n > 1 ? 's' : ''}` : 'nothing wrong found'));
}

function fieldOptions(sel, kinds, value, allowNone) {
    clear(sel);
    if (allowNone) sel.appendChild(h('option', { value: '' }, `(${allowNone === true ? 'count' : allowNone})`));
    for (const f of state.data.prof.fields) {
        // What is drawn is always listed, or the control would show another.
        if (kinds && !kinds.includes(f.kind) && f.name !== value) continue;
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
        const ofRows = s.agg === 'count' || s.agg === 'share';
        fieldOptions($('#x-field'), xKinds, s.x, s.view === 'bar' && s.agg !== 'share' && (s.where || []).length ? 'just the two sides' : false);
        fieldOptions($('#y-field'), ['number', 'id'], ofRows ? '' : s.y, s.view !== 'scatter');
        const filtered = (s.where || []).length > 0;
        $('#versus-label').hidden = s.view !== 'bar' || s.agg === 'share' || ((!s.y || ofRows) && !filtered);
        fieldOptions($('#versus-field'), !s.y || ofRows ? [] : ['number'], '', 'nothing');
        if (filtered) $('#versus-field').appendChild(h('option', { value: REST }, 'the rest of the rows'));
        $('#versus-field').value = s.versus || '';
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

// Categories found inside path-like text (derive.js), kept for the profile.
let derivedFields = [];
function withDerived(r) {
    const d = deriveFields(r.table, tableOf);
    derivedFields = d.derived;
    return Object.assign({}, r, { table: d.table });
}
function profileOf(table) {
    const prof = profile(table);
    for (const d of derivedFields) if (prof.byName[d.name]) prof.byName[d.name].derivedFrom = d.unit ? { field: d.from, unit: d.unit } : { field: d.from, part: d.part };
    prof.notes = notesOf(table, prof);
    return prof;
}

/**
 * The same source again, changed: the person's spec and pins stay; returns
 * what the view drew before and after, and the findings that are new.
 */
function reload(input, opts) {
    const before = { manifest: state.manifest, kinds: new Set(state.findings.map((f) => f.kind)), rows: state.data.prof.rows };
    const { table } = withDerived(ingest(input, opts));
    const prof = profileOf(table);
    state.data = { table, prof };
    $('#source').textContent = `${state.name} · ${state.format} · ${prof.rows.toLocaleString('en-US')} rows × ${prof.fields.length} fields · watching`;
    showProfile(prof);
    render();
    const fresh = state.findings.filter((f) => !before.kinds.has(f.kind));
    log(`reloaded: ${before.rows} → ${prof.rows} rows` + (fresh.length ? `, new findings: ${fresh.map((f) => f.kind).join(', ')}` : ''));
    return { before: before.manifest, after: state.manifest, rowsBefore: before.rows, rowsAfter: prof.rows, fresh };
}

function load(input, opts) {
    const t0 = Date.now();
    stopWatch();
    $('#watch').checked = false;
    $('#lens-change').hidden = true;
    const { table, format, name } = withDerived(ingest(input, opts));
    const prof = profileOf(table);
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
    const notes = $('#notes');
    clear(notes);
    $('#notes-cap').hidden = !prof.notes.length;
    for (const n of prof.notes) notes.appendChild(h('button.lens-note', { title: 'show it', dataset: { kind: n.kind }, onclick: () => apply(n.spec) }, n.text));
    for (const f of prof.fields) {
        const range = f.min != null && f.kind !== 'time' ? `${+f.min.toPrecision(4)} … ${+f.max.toPrecision(4)}`
            : f.kind === 'time' ? `${new Date(f.min).toISOString().slice(0, 10)} … ${new Date(f.max).toISOString().slice(0, 10)}`
            : `${f.distinct} distinct`;
        el.appendChild(h('div.lens-field', { title: f.derivedFrom ? derivedText(f.derivedFrom) : '' },
            h('span.lens-field-name', null, f.name), h('span.lens-th-kind', null, f.derivedFrom ? f.kind + ' · from ' + f.derivedFrom.field : f.kind),
            h('span.k-spacer'), h('span.lens-field-range', null, range + (f.nulls ? ` · ${f.nulls} empty` : ''))));
    }
}

function report() {
    return {
        name: state.name, format: state.format, spec: state.spec, pins: Array.from(state.pins),
        manifest: state.manifest, findings: state.findings.map((f) => Object.assign({}, f)), alt: state.alt, altRejected: state.altRejected || null,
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
$('#x-field').addEventListener('change', (e) => userSet(e.target.value ? { x: e.target.value } : { x: '', versus: REST }));
$('#y-field').addEventListener('change', (e) => userSet(e.target.value ? { y: e.target.value, agg: ['count', 'share'].includes(state.spec.agg) ? 'sum' : state.spec.agg } : { agg: 'count' }));
$('#versus-field').addEventListener('change', (e) => userSet({ versus: e.target.value || undefined }));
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
let watcher = null;
function stopWatch() { if (watcher) { watcher.stop(); watcher = null; } }
function startWatch(path) {
    stopWatch();
    watcher = watchFile(path, {
        reload: (input) => reload(input),
        companion: currentCompanion,
        onError: (e) => app.status.error('watch: ' + e.message),
        onChange: (ev) => {
            const el = $('#lens-change');
            const fresh = ev.diff.fresh.length ? ` · the view now has ${ev.diff.fresh.map((f) => f.kind).join(', ')}` : '';
            el.textContent = (ev.change || `${path} changed: ${ev.diff.rowsBefore} → ${ev.diff.rowsAfter} rows`) + fresh;
            el.classList.toggle('quiet', ev.notable === false && !ev.diff.fresh.length);
            el.hidden = false;
            state.lastChange = ev;
            ev.answerStale = markAnswerStale();
            render();
        },
    });
    return watcher;
}
$('#watch').addEventListener('change', (e) => {
    const p = $('#path').value.trim();
    if (e.target.checked && p) startWatch(p); else stopWatch();
});

function loadSample(name) {
    if (name === 'shop') return load(shopNdjson(), { format: 'ndjson', name: 'shop sales 2025 (generated)' });
    return load({ path: require('path').join(bro.app.dir, 'samples', 'cities.csv') });
}
for (const b of document.querySelectorAll('[data-sample]')) {
    b.addEventListener('click', () => { try { loadSample(b.dataset.sample); } catch (e) { app.status.error(e.message); } });
}
new ResizeObserver(() => { if (state.data && !fitsItsBox()) render(); }).observe($('#view'));

/** Replace the spec as an agent would: keys the person pinned keep their values. */
function apply(spec) {
    const next = Object.assign({}, spec);
    for (const k of state.pins) {
        if (state.spec[k] === undefined) delete next[k]; else next[k] = state.spec[k];
    }
    state.spec = next;
    render();
}

// The surface ask.js drives: it sees the view only through these.
const lensForAgent = {
    prof: () => state.data.prof,
    name: () => state.name,
    pins: () => Array.from(state.pins).map((k) => [k, state.spec[k]]),
    apply,
    heal: () => { const r = heal(); return { spec: state.spec, manifest: state.manifest, findings: state.findings, steps: r.steps }; },
    // Off the main view: draw and heal a spec inside another element (an explore card).
    healIn: (host, spec) => {
        const id = host.id || (host.id = 'lens-card-' + Math.random().toString(36).slice(2, 8));
        const none = new Set();
        const r = healLoop(spec, (s) => renderInto(host, s), (m, s) => checkIn('#' + id, m, s, none), 6);
        const manifest = renderInto(host, r.spec);
        return { spec: r.spec, manifest, findings: checkIn('#' + id, manifest, r.spec, none) };
    },
    show: (spec) => { state.pins.clear(); apply(spec); },
};
initAsk(lensForAgent, { log, status: app.status });

window.__LENS = {
    load: (input, opts) => load(input, opts),
    apply: (spec) => { apply(spec); return report(); },
    ask: (question, opts) => askNow(question, opts),
    explore: (opts) => exploreNow(opts),
    sample: (name) => loadSample(name),
    // Load a file and keep watching it; returns the watcher ({ check(), stop() }).
    watch: (path) => { $('#path').value = path; load({ path }); $('#watch').checked = true; return startWatch(path); },
    report,
    set: (patch, opts) => { (opts && opts.pin ? userSet : set)(patch); return report(); },
    fix: (id) => { const f = state.findings.find((x) => x.id === id); if (f && f.fix && !f.blockedBy) set(f.fix); return report(); },
    heal,
    unpin: () => { state.pins.clear(); render(); return report(); },
    get state() { return state; },
    // What the companion's code works through: tests drive it with a scripted companion.
    agentLens: lensForAgent,
};

try {
    const sample = require('path').join(bro.app.dir, 'samples', 'cities.csv');
    $('#path').value = sample;
    load({ path: sample });
} catch (e) {
    app.status.warn('paste data or give a path to start (' + e.message + ')');
}
