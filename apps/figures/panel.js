// apps/figures/panel.js — the controls beside a figure. Each reads the figure's
// code (call.js) and writes a change into it; nothing is kept here.

import { clear, h } from '/lib/kit/dom.js';
import { Call, getIn, setIn, written } from './call.js';
import { KINDS, columnsOf, fit, kindOf } from './kinds.js';

const $ = (s) => document.querySelector(s);
const FIELDS = [['x', 'Horizontal'], ['y', 'Vertical'], ['color', 'Colour'], ['r', 'Size'], ['facet', 'One panel for each']];
const TEXTS = [[['title'], 'Title'], [['subtitle'], 'Subtitle'], [['x', 'label'], 'Horizontal axis'], [['y', 'label'], 'Vertical axis'], [['color', 'label'], 'Legend'], [['caption'], 'Note below']];

export class Panel {
    /** `change(code, what)` takes the new code; `what` names the control, so that typing in one is one step to undo. */
    constructor(change) {
        this.code = ''; this.columns = []; this.change = change;
        for (const k of KINDS) $('#kinds').append(h('button', { dataset: { kind: k.id }, title: k.name, onclick: () => this.kind(k.id) }, Object.assign(h('span.pic'), { innerHTML: `<svg viewBox="0 0 24 24" width="26" height="26">${k.d}</svg>` }), h('small', null, k.name)));
        for (const [key, name] of FIELDS) {
            const pick = h('select', { id: `field-${key}`, onchange: () => this.field(key, pick.value) }), log = key === 'x' || key === 'y' ? h('label.k-field', { title: 'Equal steps are equal factors' }, h('input', { type: 'checkbox', id: `log-${key}`, onchange: (e) => this.put([key, 'type'], e.target.checked ? 'log' : null) }), ' Log') : null;
            $('#fields').append(h('label', { for: pick.id }, name), h('div.pair', { dataset: { field: key } }, pick, log));
        }
        for (const [path, name] of TEXTS) {
            const id = `text-${path.join('-')}`, box = h('input', { type: 'text', id, dataset: { path: path.join('.') }, oninput: () => this.put(path, box.value === '' && path.length === 1 ? null : box.value, id) });
            $('#texts').append(h('label', { for: id }, name), box);
        }
        $('#size').onchange = () => { let c = this.code; for (const k of ['width', 'height']) c = new Call(c).set(k, null); this.change(new Call(c).set('size', written($('#size').value)), 'size'); };
        $('#theme').onchange = () => this.put(['theme'], $('#theme').value === 'light' ? null : 'dark');
    }

    get call() { return new Call(this.code); }
    put(path, value, what = path.join('.')) { this.change(this.call.set(path, value === null ? null : written(value)), what); }

    /** The columns on the axes and in colour now. */
    get encoded() { const c = this.call, of = (k) => c.plain([k, 'value']); return { x: of('x'), y: of('y'), color: of('color') }; }

    /** Another kind of figure from the same columns, as far as they suit it. */
    kind(id) {
        const now = this.encoded, want = fit(id, now, this.columns);
        let code = this.code;
        const set = (path, text) => { code = new Call(code).set(path, text); };
        for (const k of ['x', 'y', 'color']) if (want[k] !== now[k]) set(k, want[k] === undefined ? null : written(want[k]));
        for (const k of ['x', 'y']) if (new Call(code).plain([k, 'type']) === 'log' && id !== 'dot' && id !== 'line') set([k, 'type'], null);
        // The largest bar first says more than the order of the rows.
        const cat = id === 'bar' ? ['x', 'y'].find((k) => this.columns.some((c) => c.name === want[k] && c.type === 'text')) : null;
        for (const k of ['x', 'y']) if (new Call(code).plain([k, 'order']) === 'value') set([k, 'order'], null);
        if (cat && !want.color) set([cat, 'order'], written('value'));
        if (id !== 'dot') set('r', null);
        set('mark', null);
        this.change(new Call(code).setMarks([{ name: id, opts: '{}' }]), 'kind');
    }

    field(key, name) {
        const c = this.call, had = c.get(key), path = had && had[0] === '{' ? [key, 'value'] : [key];
        let code = name ? c.set(path, written(name)) : c.set(key, null);
        // What an axis said of the column before is not true of this one.
        if (name && path.length === 2) for (const k of ['label', 'type', 'format', 'domain', 'order', 'scheme', 'zone']) code = new Call(code).set([key, k], null);
        this.change(code, `field ${key}`);
    }

    option(name, text) {
        const list = this.call.marks, i = this.at(list);
        list[i] = { ...list[i], opts: setIn(list[i].opts, [name], text) };
        this.change(this.call.setMarks(list), name);
    }
    at(list = this.call.marks) { return list.findIndex((m) => m.opts !== null && kindOf(m.name)); }

    /** Shows what the code says. `fig` is what it made. */
    show(code, fig) {
        this.code = code;
        const c = this.call, P = fig.prepared, list = c.marks, i = this.at(list), kind = P.parts ? null : i >= 0 ? kindOf(list[i].name) : !list.length ? kindOf(P.marks[0].type) : null;
        this.columns = P.table ? columnsOf(P.table) : [];
        const simple = c.ok && !!kind && this.columns.length > 0;
        $('#by-hand').hidden = simple;
        for (const el of document.querySelectorAll('.simple')) el.hidden = !simple;
        for (const b of $('#kinds').children) b.classList.toggle('active', b.dataset.kind === kind?.id);
        if (simple) this.fields(c, kind);
        clear($('#options'));
        if (simple && i >= 0) $('#options').append(...this.options(c, kind, list, i));
        for (const box of $('#texts').querySelectorAll('input')) {
            const path = box.dataset.path.split('.'), said = c.plain(path), is = c.get(path);
            if (box !== document.activeElement) box.value = said ?? '';
            // What an axis says when nothing is written.
            const col = path.length > 1 ? c.plain([path[0], 'value']) : null;
            box.placeholder = is === null && col ? col : '';
            const off = path.length > 1 && (!c.ok || !simple || c.get(path[0]) === null);
            box.hidden = off; box.previousElementSibling.hidden = off; box.disabled = !c.ok || (is !== null && said === undefined);
        }
        const size = c.plain('size') ?? 'screen';
        $('#size').value = size; $('#theme').value = c.plain('theme') ?? 'light';
        $('#size').disabled = $('#theme').disabled = !c.ok;
    }

    fields(c, kind) {
        for (const [key] of FIELDS) {
            const pick = $(`#field-${key}`), now = c.get(key) === null ? '' : c.plain([key, 'value']), own = c.get(key) !== null && !this.columns.some((q) => q.name === now);
            const off = (key === 'r' && !kind.size) || (key === 'y' && kind.needs[1] === '') || (key === 'color' && kind.id === 'pie') || (key === 'facet' && kind.own);
            pick.parentNode.hidden = off; pick.parentNode.previousElementSibling.hidden = off;
            const must = (key === 'x' || key === 'y') && !(kind.id === 'bar');
            clear(pick).append(...(must && now ? [] : [h('option', { value: '' }, '—')]), ...this.columns.map((q) => h('option', { value: q.name }, q.name)), ...(own ? [h('option', { value: '\u0000' }, 'From the code')] : []));
            pick.value = own ? '\u0000' : now || '';
            const log = $(`#log-${key}`);
            if (log) { log.checked = c.plain([key, 'type']) === 'log'; log.parentNode.hidden = !log.checked && (!this.columns.some((q) => q.name === now && q.type === 'number') || ['bar', 'area', 'cell'].includes(kind.id) || !!kind.own); }
        }
    }

    options(c, kind, list, i) {
        const opts = list[i].opts, plain = (k) => { const t = getIn(opts, [k]); return t === null ? undefined : t.replace(/^'|'$/g, ''); }, out = [];
        const tick = (name, on, change, title = '') => out.push(h('label.k-field.wide', { title }, h('input', { type: 'checkbox', checked: on, onchange: (e) => change(e.target.checked) }), ` ${name}`));
        const choice = (name, key, given, choices) => { const el = h('select', { id: `option-${key}`, onchange: () => this.option(key, el.value === given ? null : written(el.value)) }, choices.map(([v, t]) => h('option', { value: v }, t))); el.value = plain(key) ?? given; out.push(h('label', { for: el.id }, name), el); };
        const coloured = c.get('color') !== null;
        if (kind.id === 'bar') {
            if (coloured) choice('Colours', 'layout', 'stack', [['stack', 'On each other'], ['dodge', 'Side by side'], ['normalize', 'As shares of 100%']]);
            choice('Rows with one name', 'reduce', 'sum', [['sum', 'Added up'], ['mean', 'Mean'], ['median', 'Median'], ['max', 'Largest'], ['count', 'Counted']]);
            tick('Write the values', plain('labels') === 'true', (on) => this.option('labels', on ? 'true' : null));
            const cat = ['x', 'y'].find((k) => this.columns.some((q) => q.name === c.plain([k, 'value']) && q.type !== 'number'));
            if (cat) tick('Largest first', c.plain([cat, 'order']) === 'value', (on) => this.put([cat, 'order'], on ? 'value' : null));
        }
        if (kind.id === 'area' && coloured) choice('Colours', 'layout', 'stack', [['stack', 'On each other'], ['normalize', 'As shares of 100%'], ['overlay', 'Over each other']]);
        if (kind.id === 'dot') {
            const trend = list.findIndex((m) => m.name === 'regression');
            if (this.columns.some((q) => q.name === c.plain(['x', 'value']) && q.type === 'number')) tick('Trend line', trend >= 0, (on) => this.change(c.setMarks(on ? [...list, { name: 'regression', opts: '{}' }] : list.filter((_, k) => k !== trend)), 'trend'));
        }
        if (kind.id === 'line') {
            tick('One line of means, with its 95% band', plain('reduce') === 'mean', (on) => { list[i] = { ...list[i], opts: setIn(setIn(opts, ['reduce'], on ? "'mean'" : null), ['band'], on ? "'ci'" : null) }; this.change(c.setMarks(list), 'mean'); });
            tick('Smooth', plain('curve') === 'smooth', (on) => this.option('curve', on ? "'smooth'" : null));
        }
        if (kind.id === 'histogram') { const n = h('input', { type: 'number', min: 2, max: 200, id: 'option-bins', value: plain('bins') ?? '', placeholder: 'automatic', onchange: () => this.option('bins', n.value ? String(Math.max(2, Math.min(200, Math.round(+n.value)))) : null) }); out.push(h('label', { for: 'option-bins' }, 'Bars'), n); }
        if (kind.id === 'cell') tick('Write the values', plain('labels') === 'true', (on) => this.option('labels', on ? 'true' : null));
        return out;
    }
}
