// context.js — what comes up near what is picked: a small bar with only what that
// kind of thing has, and the source of a chart or a diagram beside it.

import { cells, columnsIn } from '/lib/kit/cells.js';
import { clear, h } from '/lib/kit/dom.js';
import { ask, menu, placeNear, pointAt, swatches } from '/lib/kit/float.js';
import { keyText } from '/lib/kit/keys.js';
import { BUILDS, SHAPES, boundsOf, color, partCount, rowsOf } from '/lib/deck/index.js';
import { languageNames } from '/lib/code/index.js';
import { gridAt } from '/lib/prose/index.js';
import { insertEntries } from './actions.js';

const INKS = ['#b3261e', '#c2410c', '#a16207', '#11734b', '#0a66c2', '#6a3fb5'];
const NAMES = { ink: 'Text', dim: 'Quiet', accent: 'Accent', second: 'Second', soft: 'Soft', ground: 'Ground' };
const MARKS = [['', 'As it fits'], ['line', 'Line'], ['bar', 'Bars'], ['dot', 'Dots'], ['area', 'Area']];
const WIDTHS = [1, 2, 3, 5, 8];

export class Context {
    constructor(app) {
        this.app = app;
        this.bar = h('div#context.float', { hidden: true });
        // Its buttons leave the focus, and what is chosen in a text, where they are.
        this.bar.addEventListener('mousedown', (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
        this.panel = null;
        document.body.append(this.bar);
    }

    hide() { this.bar.hidden = true; }

    /** Close the source of a chart or a diagram; false when none was open. */
    close() {
        if (!this.panel) return false;
        const { panel } = this;
        this.panel = null;
        clearTimeout(this.reading);
        this.read?.();
        this.read = null;
        panel.remove();
        this.app.stage.focus();
        this.update();
        return true;
    }

    update() {
        const { app, bar } = this, { items } = app;
        if (!items.length || this.panel || app.speaker?.on) return void this.hide();
        // A size that is typed is not taken away under the hands.
        if (bar.contains(document.activeElement) && this.of === items.map((i) => i.id).join()) return;
        this.of = items.map((i) => i.id).join();
        clear(bar).append(...this.parts(items).filter(Boolean));
        bar.hidden = false;
        // Above, unless that hides something else of the slide and below does not.
        const box = app.stage.rectOf(app.stage.around(items)), { width, height } = bar.getBoundingClientRect();
        const hides = (top) => app.slide.items.some((i) => {
            if (app.picked.includes(i.id)) return false;
            const o = app.stage.rectOf(boundsOf(app.stage.placedOf(i.id)));
            return o.left < box.left + width && o.right > box.left && o.top < top + height && o.bottom > top;
        });
        placeNear(bar, box, { gap: 12, below: hides(box.top - 12 - height) && !hides(box.bottom + 12) });
    }

    // ── The bar ──

    parts(items) {
        const { app } = this, [i] = items, line = () => h('span.line');
        const button = (says, title, run, on = false) => h('button', { title, class: on ? 'on' : '', onclick: (e) => run(e.currentTarget) }, says);
        const more = button('\u22ef', 'Order, copy, delete', (el) => menu(el, this.arrange()));
        const { ed } = app.stage.editing || {};
        if (ed) return this.writing(ed, button, line);
        const alike = items.every((o) => o.kind === i.kind), texts = items.every((o) => o.kind === 'text' || o.kind === 'shape'), one = items.length === 1;
        const build = !app.layout && one && button('Build', 'Let it come with a click', (el) => menu(el, this.builds(i)), app.slide.builds.some((b) => b.id === i.id));
        const ink = (key, title, value, pick, none) => h('button.ink', { title, onclick: (e) => menu(e.currentTarget, this.colors(pick, none)) }, h('i', { style: `background: ${color(app.deck, value) || 'transparent'}` }));
        const l = i.look || {};
        if (texts) {
            return [
                this.size(items), button(h('b', null, 'B'), 'Bold', () => app.look({ bold: !l.bold }), l.bold), button(h('i', null, 'I'), 'Italic', () => app.look({ italic: !l.italic }), l.italic),
                ink('color', 'Colour of the text', l.color || 'ink', (c) => app.look({ color: c || undefined })), button('Align', 'Where the text is in its box', (el) => menu(el, this.aligns(l, i.kind))),
                line(), ink('fill', 'Fill', i.fill, (c) => app.set({ fill: c || undefined }), true), button('Outline', 'The line round it', (el) => menu(el, this.outline(i))),
                alike && i.kind === 'shape' && button('Shape', 'Another shape', (el) => menu(el, Object.entries(SHAPES).map(([name, [title]]) => ({ title, on: i.shape === name, run: () => app.set({ shape: name }) })))),
                line(), build, more,
            ];
        }
        if (!alike) return [button('Align', 'Bring them in line', (el) => menu(el, this.inLine())), more];
        switch (i.kind) {
            case 'line': return [
                ink('color', 'Colour', i.color || 'ink', (c) => app.set({ color: c || undefined })), button('Line', 'How thick, dashes', (el) => menu(el, this.lines(i.width || 3, i.dash, (p) => app.set(p)))),
                button('\u2190', 'A head at its start', () => app.set({ start: !i.start || undefined }), i.start), button('\u2192', 'A head at its end', () => app.set({ end: !i.end || undefined }), i.end), line(), build, more,
            ];
            case 'image': return [
                one && button('Replace', 'Another picture in its place', () => app.picture(null, i.id)), button('Fill the box', 'Cut the picture to its box', () => app.set({ fit: i.fit === 'cover' ? undefined : 'cover' }), i.fit === 'cover'),
                one && button('Describe', 'What it shows, in words', () => this.describe(), !!i.alt), line(), build, more,
            ];
            case 'figure': case 'diagram': return [one && button(i.kind === 'figure' ? 'Data' : 'Text', 'What it is made of', () => this.source(i)), i.kind === 'figure' && this.size(items), one && button('Describe', 'What it shows, in words', () => this.describe(), !!i.alt), line(), build, more];
            case 'code': return [
                one && button('Edit', 'Change the code (Enter)', () => app.stage.edit(i.id)), this.size(items), button(i.language || 'text', 'The language', (el) => menu(el, languageNames().map((name) => ({ title: name, on: name === i.language, run: () => app.set({ language: name }) })))),
                one && !app.layout && button('Step through', 'Which lines are spoken of, click by click', () => this.focusLines(i), !!i.focus?.length), line(), build, more,
            ];
        }
        return [more];
    }

    /** What is there while a text is written in: it is for the words that are chosen. */
    writing(ed, button, line) {
        const { app } = this, on = ed.session.activeMarks, run = (...args) => { ed.run(...args); ed.focus(); this.update(); };
        const mark = (type, attrs) => run(attrs ? 'setMark' : 'unsetMark', type, attrs), base = app.item?.look?.size || 18, pt = on.size?.pt || base;
        return [
            button('\u2212', 'Smaller', () => mark('size', { pt: Math.max(8, pt - 2) })), button('+', 'Larger', () => mark('size', { pt: pt + 2 })),
            button(h('b', null, 'B'), `Bold (${keyText('Ctrl+B')})`, () => run('strong'), 'strong' in on), button(h('i', null, 'I'), `Italic (${keyText('Ctrl+I')})`, () => run('em'), 'em' in on), button(h('u', null, 'U'), `Underline (${keyText('Ctrl+U')})`, () => run('underline'), 'underline' in on),
            // A text has the colour itself, not the name the master has for it.
            h('button.ink', { title: 'Colour', onclick: (e) => menu(e.currentTarget, this.colors((c) => mark('color', c && { color: color(app.deck, c) }))) }, h('i', { style: `background: ${on.color?.color || color(app.deck, app.item?.look?.color || 'ink')}` })),
            line(), button('List', 'Points and numbers', (el) => menu(el, [
                { title: 'Points', key: 'Ctrl+Shift+8', run: () => run('bullets') }, { title: 'Numbers', key: 'Ctrl+Shift+7', run: () => run('numbers') },
                { title: 'Further in', key: 'Tab', off: !ed.can('indent'), run: () => run('indent') }, { title: 'Further out', key: 'Shift+Tab', off: !ed.can('outdent'), run: () => run('outdent') },
            ])),
            gridAt(ed.doc, ed.selection.head) && button('Table', 'Its rows and columns', (el) => menu(el, [
                { title: 'Row above', run: () => run('addRow', -1) }, { title: 'Row below', run: () => run('addRow', 1) }, { title: 'Delete row', run: () => run('deleteRows') }, null,
                { title: 'Column before', run: () => run('addColumn', -1) }, { title: 'Column after', run: () => run('addColumn', 1) }, { title: 'Delete column', run: () => run('deleteColumns') }, null,
                { title: 'First row is a header', run: () => run('toggleHeader', 'row') },
            ])),
            button('Formula', 'A formula in the line, as LaTeX', async () => {
                const got = await ask('Formula', [{ name: 'latex', label: 'LaTeX', value: '', hint: 'I \\propto \\lambda^{-4}' }]);
                if (got?.latex.trim()) run('math', got.latex.trim());
            }),
        ];
    }

    size(items) {
        const { app } = this, now = items[0].look?.size || { code: 16, figure: 15 }[items[0].kind] || 18, group = `size ${this.of}`;
        const set = (v) => { if (v >= 4 && v <= 400) app.look({ size: v }, group); };
        const field = h('input.num', { value: String(now), title: 'Size of the text, points', 'aria-label': 'Size of the text', onchange: () => set(Number(field.value)), onkeydown: (e) => {
            if (e.key !== 'Enter') return;
            field.blur();
            app.stage.focus();
        } });
        const by = (d) => { const next = Number(field.value) + d; field.value = String(next); set(next); };
        return h('span', { style: 'display: flex' }, h('button', { title: 'Smaller', onclick: () => by(-2) }, '\u2212'), field, h('button', { title: 'Larger', onclick: () => by(2) }, '+'));
    }

    colors(pick, none = false) {
        const { colors } = this.app.deck.master;
        return [swatches([null, ...Object.keys(NAMES).filter((k) => none || (k !== 'soft' && k !== 'ground')).map((k) => [k, colors[k], NAMES[k]])], pick), swatches(INKS, pick)];
    }

    aligns(l, kind) {
        const { app } = this, side = l.align || (kind === 'shape' ? 'center' : 'left'), up = l.valign || (kind === 'shape' ? 'middle' : 'top');
        return [
            ...[['left', 'Left'], ['center', 'Middle'], ['right', 'Right']].map(([v, title]) => ({ title, on: side === v, run: () => app.look({ align: v }) })), null,
            ...[['top', 'At the top'], ['middle', 'Halfway down'], ['bottom', 'At the bottom']].map(([v, title]) => ({ title, on: up === v, run: () => app.look({ valign: v }) })),
        ];
    }

    lines(width, dash, set) {
        return [...WIDTHS.map((w) => ({ title: `${w} px`, on: w === width, run: () => set({ width: w }) })), null, ...[[undefined, 'Whole'], ['dash', 'Dashes'], ['dot', 'Dots']].map(([v, title]) => ({ title, on: dash === v, run: () => set({ dash: v }) }))];
    }

    outline(i) {
        const { app } = this, line = i.line || null, set = (patch) => app.set({ line: { color: 'ink', width: 2, ...line, ...patch } });
        return [swatches([null, ...['ink', 'dim', 'accent', 'second'].map((k) => [k, app.deck.master.colors[k], NAMES[k]])], (c) => (c ? set({ color: c }) : app.set({ line: undefined }))), null, ...this.lines(line?.width || (line ? 2 : 0), line?.dash, set)];
    }

    builds(i) {
        const { app } = this, { id } = i, { builds } = app.slide, at = builds.findIndex((b) => b.id === id), b = builds[at] || null;
        const put = (list) => app.changeSlide((s) => ({ ...s, builds: list })), set = (patch) => put(at < 0 ? [...builds, { id, how: 'appear', ...patch }] : builds.map((o) => (o === b ? { ...o, ...patch } : o)));
        const swap = (to) => { const list = [...builds]; [list[at], list[to]] = [list[to], list[at]]; put(list); };
        return [
            { title: 'There from the start', on: !b, run: () => put(builds.filter((o) => o !== b)) }, ...Object.entries(BUILDS).map(([how, title]) => ({ title, on: b?.how === how, run: () => set({ how }) })),
            ...(b ? [
                null, { title: i.kind === 'code' ? 'Go through its lines' : 'Line by line', off: partCount(i) < (i.kind === 'code' ? 1 : 2), on: b.by === 'part', run: () => set({ by: b.by === 'part' ? undefined : 'part' }) },
                { title: 'With the one before', off: at < 1, on: !!b.with, run: () => set({ with: !b.with || undefined }) }, { title: 'Earlier', off: at < 1, run: () => swap(at - 1) }, { title: 'Later', off: at === builds.length - 1, run: () => swap(at + 1) },
            ] : []),
        ];
    }

    /** Order, copies, and back to the layout. */
    arrange() {
        const { app } = this, { items } = app, spots = app.deck.layouts[app.slide.layout]?.items || [];
        const own = app.slide.items.filter((i) => app.picked.includes(i.id) && i.role && 'x' in i && spots.some((s) => s.role === i.role)).map((i) => i.id);
        return [
            ...(items.length > 1 ? [...this.inLine(), null] : []),
            { title: 'To the front', key: 'Ctrl+Shift+]', run: () => app.arrange(1, true) }, { title: 'Forward', key: 'Ctrl+]', run: () => app.arrange(1) }, { title: 'Back', key: 'Ctrl+[', run: () => app.arrange(-1) }, { title: 'To the back', key: 'Ctrl+Shift+[', run: () => app.arrange(-1, true) }, null,
            { title: 'Where the layout has it', off: !own.length, run: () => app.set({ x: undefined, y: undefined, w: undefined, h: undefined }, null, false, own) },
            { title: 'Copy beside it', key: 'Ctrl+D', run: () => app.double() }, { title: 'Delete', key: 'Delete', run: () => app.remove() },
        ];
    }

    inLine() {
        const { app } = this, { items } = app, b = app.stage.around(items);
        const to = (title, fn) => ({ title, run: () => {
            const by = new Map(items.map((i) => [i.id, fn(app.stage.around([i]))]));
            app.set((i) => {
                const p = items.find((o) => o.id === i.id), [dx, dy] = by.get(i.id);
                return { x: Math.round(p.x + dx), y: Math.round(p.y + dy), ...(p.kind === 'line' ? { x2: Math.round(p.x2 + dx), y2: Math.round(p.y2 + dy) } : { w: p.w, h: p.h }) };
            });
        } });
        const spread = (key, size, title) => ({ title, off: items.length < 3, run: () => {
            const list = items.map((i) => ({ i, o: app.stage.around([i]) })).sort((p, q) => p.o[key] - q.o[key]), free = b[size] - list.reduce((sum, { o }) => sum + o[size], 0), by = new Map();
            let at = b[key];
            for (const { i, o } of list) {
                by.set(i.id, Math.round(at - o[key]));
                at += o[size] + free / (list.length - 1);
            }
            app.set((i) => {
                const p = items.find((o) => o.id === i.id), d = by.get(i.id), end = `${key}2`;
                return { x: p.x, y: p.y, ...(p.kind === 'line' ? { [end]: p[end] + d } : { w: p.w, h: p.h }), [key]: p[key] + d };
            });
        } });
        return [
            to('Left edges', (o) => [b.x - o.x, 0]), to('Middles, across', (o) => [b.x + b.w / 2 - o.x - o.w / 2, 0]), to('Right edges', (o) => [b.x + b.w - o.x - o.w, 0]),
            to('Top edges', (o) => [0, b.y - o.y]), to('Middles, down', (o) => [0, b.y + b.h / 2 - o.y - o.h / 2]), to('Bottom edges', (o) => [0, b.y + b.h - o.y - o.h]),
            spread('x', 'w', 'The same space across'), spread('y', 'h', 'The same space down'),
        ];
    }

    arrangeMenu(x, y) { if (this.app.picked.length) menu(pointAt(x, y), this.arrange()); else menu(pointAt(x, y), insertEntries(this.app)); }
    objectMenu(x, y) { menu(pointAt(x, y), insertEntries(this.app, true)); }

    // ── What is asked ──

    async describe() {
        const { app } = this, { item } = app;
        if (!item) return;
        const got = await ask('What it shows', [{ name: 'alt', label: 'In words', kind: 'area', rows: 4, value: item.alt || '', hint: 'For who cannot see it, and for the file' }]);
        if (got) app.set({ alt: got.alt.trim() || undefined }, null, false, [item.id]);
    }

    async focusLines(item) {
        const { app } = this, count = (item.text || '').split('\n').length;
        const got = await ask('Step through the code', [{ name: 'lines', label: 'Lines for each click', value: (item.focus || []).join('; '), hint: '1-3; 5; 7-9' }], 'OK', ({ lines }) => {
            const wrong = lines.split(';').map((s) => s.trim()).filter(Boolean).find((s) => !/^\d+(-\d+)?(\s*,\s*\d+(-\d+)?)*$/.test(s) || s.split(/\D+/).some((n) => Number(n) > count || Number(n) < 1));
            return wrong ? `"${wrong}" is not among its ${count} lines` : null;
        });
        if (!got) return;
        const focus = got.lines.split(';').map((s) => s.trim()).filter(Boolean);
        app.changeSlide((s) => ({
            ...s, items: s.items.map((i) => (i.id === item.id ? { ...i, focus } : i)),
            builds: [...s.builds.filter((b) => b.id !== item.id || b.by !== 'part'), ...(focus.length ? [{ id: item.id, how: 'appear', by: 'part' }] : [])],
        }));
    }

    /** The text a chart or a diagram is made of, beside it. It is drawn anew as it is written. */
    source(item) {
        this.close();
        this.hide();
        const { app } = this, { id } = item, figure = item.kind === 'figure', group = `source ${id} ${Date.now()}`, wrong = h('div.wrong', { role: 'alert' });
        const spec = item.spec || {}, data = typeof item.data === 'string' ? item.data : csvOf(item.data);
        const area = figure ? cells({ value: data, label: 'Data' }) : h('textarea', { value: item.text || '', spellcheck: false, 'aria-label': 'The diagram as text', placeholder: 'title: What leads where\nask -> look: first\nlook -> tell' });
        const read = {}, fields = h('div.fields');
        const row = (name, label, el, get, wide) => { read[name] = get; fields.append(h('label', null, label), wide ? Object.assign(el, { className: 'wide' }) : el); };
        const columns = () => Object.keys(rowsOf(area.value)[0] || {});
        const choice = (list, value) => { const el = h('select', null, list.map(([v, t]) => h('option', { value: v, text: t }))); el.value = value ?? ''; return el; };
        const names = [];
        if (figure) {
            const title = h('input', { value: spec.title || '', placeholder: 'What it shows' });
            row('title', 'Title', title, () => title.value.trim() || undefined, true);
            if (spec.layers || Object.values(spec).some((v) => v && typeof v === 'object')) {
                // More than the fields have names for is written as it is.
                const { title: _, ...rest } = spec, all = h('textarea', { value: JSON.stringify(rest, null, 1), style: 'height: 110px', spellcheck: false });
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
            let made;
            wrong.textContent = '';
            try {
                made = figure ? { data: area.value, spec: {} } : { text: area.value };
                for (const name in read) Object.assign(made.spec, name ? { [name]: read[name]() } : read[name]());
            } catch (e) {
                wrong.textContent = e.message;
                return;
            }
            for (const k in made.spec) if (made.spec[k] === undefined) delete made.spec[k];
            const now = app.slide.items.find((i) => i.id === id);
            if (!now || (figure ? made.data === (typeof now.data === 'string' ? now.data : csvOf(now.data)) && alike(made.spec, now.spec || {}) : made.text === now.text)) return;
            app.set(made, group, false, [id]);
            wrong.textContent = app.stage.itemEl(id)?.querySelector('.wrong')?.textContent || '';
        };
        const soon = () => {
            clearTimeout(this.reading);
            this.reading = setTimeout(take, 300);
        };
        area.addEventListener('input', () => {
            const list = names.length ? columns() : [];
            for (const el of names) columnsIn(el, list);
            soon();
        });
        fields.addEventListener('input', soon);
        this.read = take;
        this.panel = h('div#source', null, figure && fields, area, wrong);
        document.body.append(this.panel);
        placeNear(this.panel, app.stage.rectOf(app.stage.around([item])), { below: true, beside: true });
        area.focus();
    }
}

/** Rows as a comma-separated text. */
export function csvOf(rows) {
    if (!rows?.length) return '';
    const names = Object.keys(rows[0]), cell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    return [names, ...rows.map((r) => names.map((n) => r[n]))].map((r) => r.map(cell).join(',')).join('\n');
}

/** Whether two specs say the same, whatever the order of what they say. */
const alike = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
