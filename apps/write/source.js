// source.js — the text a chart or a diagram is made of, beside it (figures.js).
// The figure is drawn anew as it is written.

import { h } from '/lib/kit/dom.js';
import { placeNear } from '/lib/kit/float.js';
import { drawing, rowsOf } from './figures.js';
import { textWidth } from './paper.js';

const fs = require('fs').promises;
const MARKS = [['', 'As it fits'], ['line', 'Line'], ['bar', 'Bars'], ['dot', 'Dots'], ['area', 'Area']];
const SOON = 300;       // ms after the last key

let open = null;

export function closeSource() { open?.(); }

/** Open the source of the figure that is picked. */
export function openSource(app) {
    closeSource();
    const { session, view } = app.ed;
    const picked = () => {
        const { selection: sel, doc } = session, node = sel.type === 'node' ? sel.node(doc) : null;
        return node?.attrs.source ? { node, pos: sel.from } : null;
    };
    const first = picked();
    if (!first) return;
    const { source } = first.node.attrs, chart = source.kind === 'chart', { spec = {} } = source, group = `source ${Date.now()}`;
    let { file } = source, timer = 0;

    const wrong = h('div.wrong', { role: 'alert' }), read = {}, names = [], fields = h('div.fields');
    const area = h('textarea', { value: chart ? source.data : source.text, spellcheck: false, 'aria-label': chart ? 'Data' : 'The diagram as text', placeholder: chart ? 'Year,Sales\n2024,12\n2025,17' : 'title: What leads where\nask -> look: first\nlook -> tell' });
    const row = (name, label, el, get, wide) => {
        read[name] = get;
        if (wide) el.className = 'wide';
        fields.append(h('label', null, label), el);
    };
    const columns = () => {
        try { return Object.keys(rowsOf(area.value)[0] || {}); } catch { return []; }
    };
    const choice = (list, value) => {
        const el = h('select', null, list.map(([v, t]) => h('option', { value: v, text: t })));
        el.value = value ?? '';
        return el;
    };
    if (chart) {
        const title = h('input', { type: 'text', value: spec.title || '', placeholder: 'What it shows' });
        row('title', 'Title', title, () => title.value.trim() || undefined, true);
        if (spec.layers || Object.values(spec).some((v) => v && typeof v === 'object')) {
            // More than the fields have names for is written as it is.
            const { title: _, ...rest } = spec, all = h('textarea', { value: JSON.stringify(rest, null, 1), style: 'height: 110px', spellcheck: false, 'aria-label': 'Chart' });
            row('', 'Chart', all, () => JSON.parse(all.value), true);
        } else {
            const kinds = choice(MARKS, spec.mark);
            row('mark', 'As', kinds, () => kinds.value || undefined);
            for (const [name, label] of [['x', 'Across'], ['y', 'Up'], ['color', 'Colour by']]) {
                const el = choice([['', '-'], ...columns().map((c) => [c, c])], spec[name]);
                names.push(el);
                row(name, label, el, () => el.value || undefined);
            }
        }
    }
    const take = () => {
        const now = picked();
        if (!now) return;
        wrong.textContent = '';
        let made;
        try {
            if (chart) {
                made = { kind: 'chart', data: area.value, ...(file ? { file } : {}), spec: {} };
                for (const name in read) Object.assign(made.spec, name ? { [name]: read[name]() } : read[name]());
                for (const k in made.spec) if (made.spec[k] === undefined) delete made.spec[k];
            } else made = { kind: 'diagram', text: area.value };
        } catch (e) {
            wrong.textContent = e.message;
            return;
        }
        if (JSON.stringify(made) !== JSON.stringify(now.node.attrs.source)) session.dispatch(session.tr.setAttrs(now.pos, { source: made }).set('group', group));
        const after = picked();
        wrong.textContent = (after && drawing(after.node, textWidth(app.settings)).wrong) || '';
    };
    const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(take, SOON);
    };
    // A column that came or went is to be chosen.
    const others = () => {
        const list = ['', ...columns()];
        for (const el of names) {
            if ([...el.options].map((o) => o.value).join('\n') === list.join('\n')) continue;
            const { value } = el;
            el.replaceChildren(...list.map((c) => h('option', { value: c, text: c || '-' })));
            el.value = list.includes(value) ? value : '';
        }
    };
    area.addEventListener('input', () => {
        // What is written here is no longer what the file has.
        file = undefined;
        again.hidden = true;
        others();
        soon();
    });
    fields.addEventListener('input', soon);

    const fill = async (from) => {
        try { area.value = (await fs.readFile(from, 'utf8')).replace(/^\uFEFF/, ''); } catch (e) {
            wrong.textContent = `${from} could not be read: ${e.message}`;
            return;
        }
        file = from;
        again.hidden = false;
        again.title = from;
        others();
        take();
    };
    const again = h('button', { type: 'button', hidden: !file, title: file || '', onclick: () => fill(file) }, 'Read the file again');
    const from = h('button', { type: 'button', onclick: async () => {
        const [path] = await showOpenFileDialogAsync('Data|csv;tsv;txt', false) || [];
        if (path) await fill(path);
    } }, 'From a file...');

    const panel = h('div#source', null, chart && fields, area, chart && h('div.acts', null, from, again), wrong);
    const outside = (e) => { if (!panel.contains(e.target)) close(); };
    const close = () => {
        clearTimeout(timer);
        take();
        panel.remove();
        document.removeEventListener('mousedown', outside, true);
        open = null;
    };
    panel.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close();
        app.ed.focus();
    });
    document.addEventListener('mousedown', outside, true);
    document.body.append(panel);
    open = close;
    const el = view.elementAt(first.pos);
    if (el) placeNear(panel, el.getBoundingClientRect(), { below: true });
    area.focus();
    take();
}
