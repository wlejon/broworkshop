// view.js: the notebook as a page. A cell shows what it says; its source is there
// for code and data, and for all else only while it is written in. One cell at a time
// has an editor, and what it gives follows the typing.

import { codeEditor } from '/lib/code/index.js';
import { GeometryView, withNumbers } from '/lib/geometry/index.js';
import { menu } from '/lib/kit/float.js';
import { clear, h } from '/lib/kit/dom.js';
import { KINDS, makeCell, onStep, readSliders, setSlider } from './cells.js';
import { draw, numberText, sourceElement } from './pieces.js';

const WAIT = 300;   // ms after the last key before a cell runs on what is typed
const LANGUAGE = { prose: 'markdown', js: 'javascript' };
/** What an empty cell of each kind says of how to write in it. */
const HINTS = {
    prose: 'Write: # heading, **bold**, - list, $x^2$, and values as {=name}',
    math: 'f(x) := x^2 e^(-x)    or TeX    or  steps integrate(f(x), x)',
    geometry: 'A = point(0, 0)   k = circle(A, 3)   claim |A B| = |A C|   a line for each step',
    chem: 'Fe + O2 -> Fe2O3   pH 0.1 mol/L CH3COOH   molecule CC(=O)O   a line for each question',
    js: 'JavaScript: the last expression is the result; figure(rows, { x, y }), canvas, sound',
    data: 'day, cases        or  file cases.csv        or  from cases',
    slider: 'angle = 60 from 0 to 180 -- what it is',
};
const always = (cell) => cell.kind === 'js' || cell.kind === 'data' || cell.kind === 'geometry';   // whose source stands on the page

class CellView {
    constructor(page, cell) {
        this.page = page; this.cell = cell; this.editor = null; this.shown = null; this.seen = '';
        this.source = h('div.code'); this.result = h('div.result'); this.why = h('div.why', { role: 'status', hidden: true });
        this.handle = h('button.handle', { type: 'button', 'aria-label': 'This cell', onclick: () => this.menu() }, '\u22ee');
        this.chart = h('button', { type: 'button', onclick: () => this.follow('js', this.piece.chart) }, '+ Chart');
        this.tidy = h('button', { type: 'button', title: 'One spelling for each name, and dates that are written another way read', onclick: () => this.follow('data', `from ${cell.name}\ntidy`, { name: page.freeName(`${cell.name}_tidy`) }) }, '+ Tidy up');
        this.more = h('div.more', { hidden: true }, this.chart, this.tidy);
        this.body = h('div.body', null, this.source, this.result, this.more, this.why);
        this.element = h('section.cell', { tabindex: '-1', dataset: { id: cell.id } }, this.handle, this.body, page.between(() => page.nb.cells.indexOf(this.cell) + 1));
        this.source.addEventListener('mousedown', (e) => { if (!this.editor && e.button === 0) this.pressed = [e.clientX, e.clientY]; });
        this.source.addEventListener('click', (e) => { if (!this.editor && this.pressed && Math.hypot(e.clientX - this.pressed[0], e.clientY - this.pressed[1]) < 4) this.edit(this.placeOf(e)); });
        this.result.addEventListener('dblclick', (e) => { if (!always(cell) && cell.kind !== 'slider' && !e.target.closest('.figure, button, audio')) { e.preventDefault(); this.edit(); } });
        this.element.addEventListener('mousedown', () => page.select(this, false));
    }

    /** Line and column of the source under a point, near enough. */
    placeOf(e) {
        const line = e.target.closest && e.target.closest('.line'), pre = this.source.querySelector('pre');
        if (!line || !pre) return null;
        const r = line.getBoundingClientRect(), wide = 0.5 * parseFloat(getComputedStyle(pre).fontSize) * 1.17;
        return [[...pre.children].indexOf(line) + 1, Math.max(1, Math.round((e.clientX - r.left) / wide) + 1)];
    }

    // ---- What it shows ----

    update() {
        const { cell, element } = this, s = this.page.nb.of(cell), empty = !cell.source.trim();
        element.className = ['cell', cell.kind, s.state, this.editor ? 'editing' : '', this.page.on === this ? 'on' : '', cell.folded ? 'folded' : '', empty ? 'empty' : ''].filter(Boolean).join(' ');
        this.handle.title = [KINDS[cell.kind], s.defines.length ? `gives ${s.defines.join(', ')}` : '', s.needs.length ? `needs ${s.needs.join(', ')}` : ''].filter(Boolean).join('\n');
        this.showSource(s);
        if (cell.kind === 'slider') this.showSliders(s);
        else if (cell.kind === 'geometry' && s.outputs[0] && s.outputs[0].type === 'geometry') this.showGeometry(s);
        else if (this.shown !== s.outputs && !(s.state === 'running' && !s.outputs.length)) {
            this.shown = s.outputs; this.controls = '';
            this.quiet();
            clear(this.result);
            for (const p of s.outputs) {
                // One piece that cannot be drawn does not take the others with it.
                try { this.result.append(draw(p)); } catch (error) { this.result.append(draw({ type: 'text', text: `this could not be shown: ${error.message}`, error: true })); }
            }
        }
        this.piece = s.state === 'done' && cell.kind === 'data' ? s.outputs[0] : null;
        this.chart.hidden = !this.piece?.chart; this.tidy.hidden = !this.piece?.untidy; this.more.hidden = this.chart.hidden && this.tidy.hidden;
        const line = s.error && s.error.line ? s.error.line : s.problem ? s.line : 0;
        this.why.hidden = !(s.state === 'error' || s.state === 'waiting') || empty;
        this.why.textContent = `${line && cell.source.includes('\n') ? `line ${line}: ` : ''}${s.why}`;
        if (this.editor) this.mark(line, s.why);
    }

    showSource(s) {
        const { cell } = this;
        if (this.editor) return;
        const failed = s.state === 'error' && cell.kind !== 'slider', shown = !cell.folded && always(cell) || !cell.source.trim() || (failed && cell.kind !== 'prose') || ((s.state === 'error' || s.state === 'waiting') && !s.outputs.length);
        const line = s.state === 'error' ? (s.error && s.error.line) || s.line || 0 : 0, key = `${shown}\n${cell.kind}\n${cell.name}\n${line}\n${cell.source}`;
        if (key === this.seen) return;
        this.seen = key;
        clear(this.source);
        this.source.hidden = !shown;
        if (!shown) return;
        if (cell.kind === 'data') this.source.append(h('span.name', null, cell.name || 'no name'));
        this.source.append(cell.source.trim() ? sourceElement(cell.kind, cell.source, line) : h('pre.source.hint', null, HINTS[cell.kind]));
    }

    /** Sounds and drawings of what is about to go. */
    quiet() { if (this.figure) { this.figure.dispose(); this.figure = null; } for (const el of this.result.querySelectorAll('.sound')) if (el.stopSound) el.stopSound(); }

    // ---- Geometry ----

    /** The figure stays the same element while its points are dragged; each move is written into the source. */
    showGeometry(s) {
        if (this.shown === s.outputs) return;
        this.shown = s.outputs; this.controls = '';
        const [piece] = s.outputs;
        if (this.figure && this.figure.element.parentNode === this.result) { this.figure.put({ g: piece.g }); return; }
        this.quiet();
        clear(this.result);
        this.figure = new GeometryView({ g: piece.g, onMove: (name, g) => {
            if (this.editor) this.finish();
            this.page.turned(this.cell, name);
            this.page.nb.edit(this.cell, { source: withNumbers(this.cell.source, g, this.figure.places) });
        } });
        this.result.append(this.figure.element);
    }

    /** What goes on from this table, in a cell of its own, to be changed there. */
    follow(kind, source, options) {
        const { page, cell } = this, { nb } = page, made = makeCell(kind, source, options);
        page.finish(); page.remember();
        nb.insert(nb.cells.indexOf(cell) + 1, made);
        page.select(page.views.get(made));
    }

    // ---- Sliders ----

    showSliders() {
        let list;
        try { list = readSliders(this.cell.source); } catch { return; }
        const key = JSON.stringify(list.map((s) => ({ ...s, value: 0 })));
        if (key !== this.controls) {
            this.controls = key; this.shown = null;
            clear(this.result);
            this.knobs = list.map((s) => this.control(s));
            this.result.append(...this.knobs.map((k) => k.element));
        }
        list.forEach((s, i) => this.knobs[i].put(s));
    }
    turn(name, value) { this.page.turned(this.cell, name); this.page.nb.edit(this.cell, { source: setSlider(this.cell.source, name, value) }); }
    control(first) {
        let s = first;
        const { name } = s, label = h('label', { title: name }, s.label || name);
        if (s.type === 'switch') {
            const box = h('input', { type: 'checkbox', 'aria-label': s.label || name });
            box.addEventListener('change', () => this.turn(name, box.checked));
            label.prepend(box);
            return { element: h('div.knob.switch', { dataset: { name } }, label), put: (now) => { s = now; box.checked = s.value; } };
        }
        if (s.type === 'choice') {
            const pick = h('select', { 'aria-label': s.label || name }, s.choices.map((c) => h('option', { value: c, text: c })));
            pick.addEventListener('change', () => this.turn(name, pick.value));
            return { element: h('div.knob', { dataset: { name } }, label, pick), put: (now) => { s = now; pick.value = s.value; } };
        }
        const fine = s.log ? 1000 : Math.max(1, Math.round((s.hi - s.lo) / s.step)), to = (v) => (s.log ? Math.log(v / s.lo) / Math.log(s.hi / s.lo) : (v - s.lo) / (s.hi - s.lo)) * fine, back = (k) => onStep(s, s.log ? s.lo * (s.hi / s.lo) ** (k / fine) : s.lo + (k / fine) * (s.hi - s.lo));
        const range = h('input', { type: 'range', min: '0', max: String(fine), step: '1', 'aria-label': s.label || name }), box = h('input.value', { type: 'text', 'aria-label': `${s.label || name}, as a number` });
        range.addEventListener('input', () => this.turn(name, back(Number(range.value))));
        box.addEventListener('change', () => { const v = Number(box.value.replace(',', '.')); if (box.value.trim() && Number.isFinite(v)) this.turn(name, onStep(s, v)); box.value = numberText(readSliders(this.cell.source).find((q) => q.name === name).value); });
        return {
            element: h('div.knob', { dataset: { name } }, label, range, box, h('span.unit', null, s.unit)),
            put: (now) => { s = now; const k = Math.round(to(s.value)); if (Number(range.value) !== k) range.value = String(k); if (document.activeElement !== box) box.value = numberText(s.value); },
        };
    }

    // ---- Writing in it ----

    edit(place = null) {
        const { page, cell } = this;
        if (this.editor) { this.editor.focus(); return; }
        page.finish();
        page.select(this, false);
        page.remember();
        this.before = cell.source;
        clear(this.source);
        this.source.hidden = false; this.seen = '';
        if (cell.kind === 'data') {
            const name = h('input.name', { type: 'text', value: cell.name, placeholder: 'name', 'aria-label': 'The name of this table' });
            name.addEventListener('change', () => page.nb.edit(cell, { name: name.value.trim() }));
            const open = h('button.open', { type: 'button', hidden: !!cell.source.trim(), onclick: () => page.onTable(this) }, 'Open a file…');
            this.source.append(h('div.row', null, name, open));
            this.opener = open;
        }
        const host = h('div.editor');
        this.source.append(host);
        const code = cell.kind === 'js', ed = this.editor = codeEditor(host, {
            value: cell.source, language: LANGUAGE[cell.kind] || 'text', theme: 'light', wrap: cell.kind !== 'data', minimap: false, lineNumbers: code, gutter: code, folding: false, scrollBeyond: false,
            highlightLine: false, indentGuides: false, fontSize: 13, suggest: code, autoClose: code, label: KINDS[cell.kind],
        });
        const hint = h('span.hint', { 'aria-hidden': 'true', hidden: !!cell.source }, HINTS[cell.kind]);
        host.append(hint);
        const size = () => { const px = `${Math.ceil(Math.max(1, ed.view.layout.totalRows) * ed.view.lineHeight) + 8}px`; if (host.style.height !== px) host.style.height = px; };
        size();
        requestAnimationFrame(() => { if (host.isConnected && this.editor === ed) size(); });
        ed.on('change', () => { size(); hint.hidden = !!ed.value; if (this.opener) this.opener.hidden = !!ed.value; page.onSteps(); clearTimeout(this.typing); this.typing = setTimeout(() => this.take(), WAIT); });
        ed.on('blur', () => setTimeout(() => { if (this.editor === ed && !this.element.contains(document.activeElement) && document.hasFocus()) this.finish(); }, 0));
        if (place && place[0] <= ed.doc.lines) ed.goTo(place[0], Math.min(place[1], ed.doc.line(place[0] - 1).length + 1)); else ed.select(ed.doc.length);
        ed.focus();
        this.update();
        page.onSteps();
    }
    /** What is typed becomes the cell's source. */
    take() {
        clearTimeout(this.typing);
        if (this.editor && this.editor.value !== this.cell.source) this.page.nb.edit(this.cell, { source: this.editor.value });
    }
    finish() {
        if (!this.editor) return;
        this.take();
        const ed = this.editor;
        this.editor = null;
        ed.dispose();
        if (this.before === this.cell.source) this.page.forgetLast();
        this.seen = '';
        this.update();
    }
    mark(line, why) {
        const { doc } = this.editor;
        this.editor.setMarks('problems', line && line <= doc.lines ? [{ from: doc.pos(line - 1, 0), to: doc.pos(line - 1, doc.line(line - 1).length), underline: 'error', message: why }] : []);
        this.editor.view.invalidate();
    }

    menu() {
        const { page, cell } = this, { nb } = page, at = nb.cells.indexOf(cell);
        page.select(this, false);
        const change = (f) => () => { page.finish(); page.remember(); f(); };
        menu(this.handle, [
            { title: 'Write in it', key: 'Enter', run: () => this.edit() },
            { title: cell.folded ? 'Show its source' : 'Fold its source away', off: !always(cell), run: change(() => nb.edit(cell, { folded: !cell.folded })) },
            { title: 'Name...', off: cell.kind !== 'data', run: () => { this.edit(); this.source.querySelector('input.name').focus(); } },
            null,
            { title: 'Up', key: 'Alt+Up', off: at === 0, run: change(() => nb.move(cell, at - 1)) },
            { title: 'Down', key: 'Alt+Down', off: at === nb.cells.length - 1, run: change(() => nb.move(cell, at + 1)) },
            { title: 'Duplicate', run: change(() => nb.insert(at + 1, makeCell(cell.kind, cell.source, cell))) },
            { title: 'Delete', key: 'Delete', run: () => page.removeCell(this) },
            null,
            ...Object.entries(KINDS).filter(([k]) => k !== cell.kind).map(([kind, title]) => ({ title: `As ${title[0].toLowerCase()}${title.slice(1)}`.replace('javaScript', 'JavaScript'), run: change(() => nb.edit(cell, { kind })) })),
        ]);
    }
    dispose() { clearTimeout(this.typing); this.quiet(); if (this.editor) { this.editor.dispose(); this.editor = null; } this.element.remove(); }
}

export class Page {
    /** `onChange` hears of every change to what would be saved; `onSteps` when there is more or less to undo; `onTable` when a cell is to have a file. */
    constructor(host, { onChange, onSteps = () => {}, onTable = () => {} }) {
        this.host = host; this.onChange = onChange; this.onSteps = onSteps; this.onTable = onTable; this.views = new Map(); this.on = null; this.nb = null; this.past = []; this.future = [];
        this.top = this.between(() => 0);
        this.top.classList.add('top');
        this.end = h('div.end', null, h('span.dim', null, 'Add'), this.kinds(() => this.nb.cells.length));
    }

    show(nb) {
        this.close();
        this.nb = nb; this.past = []; this.future = []; this.turning = null;
        nb.on('cell', (cell) => { const v = this.views.get(cell); if (v) v.update(); });
        nb.on('cells', () => { this.lay(); this.onChange(); });
        nb.on('edit', (cell) => { const v = this.views.get(cell); if (v) v.update(); this.onChange(); });
        clear(this.host);
        this.host.append(this.top, this.end);
        this.lay();
        this.onSteps();
        return nb.run();
    }
    close() {
        for (const v of this.views.values()) v.dispose();
        this.views.clear(); this.on = null;
        if (this.nb) this.nb.close();
    }

    /** Puts the cells in their order, moving as few as it can. */
    lay() {
        const { nb } = this, kept = new Set(nb.cells);
        for (const [cell, v] of [...this.views]) if (!kept.has(cell)) { if (this.on === v) this.on = null; v.dispose(); this.views.delete(cell); }
        let at = this.top;
        for (const cell of nb.cells) {
            let v = this.views.get(cell);
            if (!v) this.views.set(cell, v = new CellView(this, cell));
            if (at.nextSibling !== v.element) at.after(v.element);
            at = v.element;
            v.update();
        }
        this.host.classList.toggle('blank', !nb.cells.length);
    }

    kinds(at) { return h('span.kinds', null, Object.entries(KINDS).map(([kind, title]) => h('button', { type: 'button', dataset: { add: kind }, onclick: () => this.add(kind, at()) }, title))); }
    between(at) { return h('div.between', null, this.kinds(at)); }
    add(kind, at = this.on ? this.nb.cells.indexOf(this.on.cell) + 1 : this.nb.cells.length) {
        this.finish();
        this.remember();
        const cell = makeCell(kind, '', kind === 'data' ? { name: this.freeName('data') } : {});
        this.nb.insert(at, cell);
        const v = this.views.get(cell);
        v.edit();
        v.element.scrollIntoView({ block: 'nearest' });
        return cell;
    }
    freeName(base) { const used = new Set(this.nb.cells.flatMap((c) => [c.name, ...this.nb.of(c).defines])); let n = base; for (let i = 2; used.has(n); i++) n = `${base}${i}`; return n; }
    removeCell(view) {
        const at = this.nb.cells.indexOf(view.cell);
        this.finish();
        this.remember();
        this.nb.remove(view.cell);
        const next = this.nb.cells[Math.min(at, this.nb.cells.length - 1)];
        if (next) this.select(this.views.get(next));
    }

    // ---- Which cell ----

    select(view, focus = true) {
        const was = this.on;
        this.on = view;
        if (was && was !== view) { if (was.editor) was.finish(); was.update(); }
        if (view && was !== view) view.update();
        if (view && focus) { view.element.focus({ preventScroll: true }); view.element.scrollIntoView({ block: 'nearest' }); }
    }
    step(by) {
        const { cells } = this.nb, at = this.on ? cells.indexOf(this.on.cell) + by : by > 0 ? 0 : cells.length - 1;
        if (cells[at]) this.select(this.views.get(cells[at]));
    }
    finish() { if (this.on && this.on.editor) this.on.finish(); }
    get editing() { return !!(this.on && this.on.editor); }
    /** Ends the writing in this cell, and goes to the next where `on` is set. */
    run(on = false) {
        const v = this.on;
        if (!v) return;
        if (v.editor) v.finish(); else { this.nb.touch(v.cell); this.nb.run(); }
        if (on) this.step(1); else this.select(v);
    }

    // ---- Undoing ----

    state() { return this.nb.cells.map((cell) => ({ cell, kind: cell.kind, source: cell.source, name: cell.name, folded: cell.folded })); }
    /** Keeps how things are, before a change to them. */
    remember() { this.past.push(this.state()); if (this.past.length > 200) this.past.shift(); this.future = []; this.turning = null; this.onSteps(); }
    /** Whether there is something to undo: a cell that was only opened is not. */
    get undoable() { const { on } = this; return this.past.length > (on && on.editor && on.editor.value === on.before ? 1 : 0); }
    forgetLast() { this.past.pop(); this.onSteps(); }
    /** One step back for a whole drag of a slider. */
    turned(cell, name) {
        const key = `${cell.id}.${name}`, now = Date.now();
        if (!this.turning || this.turning.key !== key || now - this.turning.at > 1500) this.remember();
        this.turning = { key, at: now };
    }
    back(from = this.past, to = this.future) {
        this.finish();
        const state = from.pop();
        if (!state) return false;
        to.push(this.state());
        this.turning = null;
        const { nb } = this;
        for (const s of state) if (['kind', 'source', 'name'].some((k) => s[k] !== s.cell[k]) || !nb.states.has(s.cell.id)) { Object.assign(s.cell, { kind: s.kind, source: s.source, name: s.name }); nb.touch(s.cell); }
        for (const s of state) s.cell.folded = s.folded;
        nb.replace(state.map((s) => s.cell));
        this.onSteps();
        return true;
    }
    forth() { return this.back(this.future, this.past); }
}
