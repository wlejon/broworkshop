// main.js — the app: a program on the left, what it makes on the right. The text is
// the part: a dimension that is dragged changes its number there, and the program runs.

import { $, clear, h, trackDrag } from '/lib/kit/dom.js';
import { prefStore } from '/lib/kit/prefs.js';
import { codeEditor } from '/lib/code/editor.js';
import { dimsOf } from './dims.js';
import { explodedView, Machine } from '/lib/mechanism/index.js';
import { EXAMPLES } from './examples.js';
import { Live } from './live.js';
import { between, describe, mm } from './measure.js';
import { sheetOf } from './sheet.js';
import { meshOf, Run, samples } from './trace.js';
import { View } from './view.js';

const el = Object.fromEntries(['example', 'open', 'save', 'file', 'views', 'all', 'cuts', 'sheet', 'exports', 'left', 'editor', 'problem', 'grip', 'right', 'view', 'chip', 'cut', 'cut-at', 'cut-mm', 'paper', 'facts', 'note', 'run', 'strain', 'fold', 'print', 'motion', 'motion-at', 'motion-says', 'play', 'said'].map((id) => [id, $('#' + id)]));
const prefs = prefStore('cad.v1', { text: EXAMPLES[0].code, file: '', wide: 0 });
const nameOf = (file) => file.split(/[\\/]/).pop();

class App {
    constructor() {
        this.run = null;        // the last run that made a part
        this.dims = [];
        this.all = false;
        this.file = prefs.data.file;
        this.axis = -1;
        this.live = false;      // a dimension is being dragged
        this.editor = codeEditor(el.editor, { value: prefs.data.text, language: 'javascript', minimap: false });
        this.view = new View(el.view);
        this.editor.addLineStyle((line) => (line === this.madeBy ? { bar: 'accent' } : null));
        this.machine = new Live(this, el);
        this.wire();
        this.colours();
        this.go();
    }

    // ── Running ─────────────────────────────────────────────────────────────

    later() {
        clearTimeout(this.timer);
        if (!this.live) { this.timer = setTimeout(() => this.go(), 350); return; }
        if (this.queued) return;
        this.queued = true;
        requestAnimationFrame(() => { this.queued = false; this.go(); });
    }

    /** Run the program. When it fails the last part stays, and the line that failed is marked. */
    go() {
        clearTimeout(this.timer);
        const run = new Run(this.editor.value), { doc } = this.editor;
        this.error = run.error || '';
        el.problem.hidden = !run.error;
        el.problem.textContent = run.error || '';
        this.editor.setMarks('problems', run.error && run.errorLine >= 0 ? [{ from: doc.lineStart(run.errorLine), to: doc.lineEnd(run.errorLine), underline: 'error', message: run.error }] : []);
        if (run.error) return;
        this.machine.take(run.value);
        for (const b of el.exports.children) b.hidden = b.dataset.as === 'dxf' ? !this.machine.sheet : b.dataset.as === 'gcode' && !!this.machine.sheet;
        this.run = run;
        this.dims = dimsOf(run);
        this.view.show(run.parts);
        this.showDims();
        this.settle();
    }

    // What takes longer and can wait until the hand is still.
    settle() {
        clearTimeout(this.rest);
        this.rest = setTimeout(() => {
            this.facts();
            this.point();
            if (!el.paper.hidden) this.paper();
        }, this.live ? 400 : 60);
    }

    facts() {
        const { parts } = this.run, lo = [0, 1, 2].map((k) => Math.min(...parts.map((p) => p.solid.bounds.min[k]))), hi = [0, 1, 2].map((k) => Math.max(...parts.map((p) => p.solid.bounds.max[k])));
        const volume = parts.reduce((n, p) => n + p.solid.volume, 0) / 1000, wrong = parts.flatMap((p) => p.solid.check().problems.map((t) => (parts.length > 1 ? `${p.name}: ${t}` : t)));
        el.facts.textContent = `${hi.map((v, k) => mm(+(v - lo[k]).toFixed(2))).join(' × ')} mm, ${+volume.toFixed(2)} cm³${wrong.length ? `. ${wrong.join('. ')}` : ''}`;
        el.facts.className = wrong.length ? 'warning' : '';
    }

    get line() { const { editor } = this; return editor.doc.lineOf(editor.main.head); }

    // The dimensions of the line with the caret, those that its number makes, or all.
    showDims() {
        if (this.machine.busy) return;   // they belong to the machine at rest
        const { run, line } = this, lineAt = (pos) => { let n = 0; for (let i = run.code.indexOf('\n'); i >= 0 && i < pos; i = run.code.indexOf('\n', i + 1)) n++; return n; };
        this.view.setDims(!run ? [] : this.dims.filter((d) => this.all || d.key === this.view.dragging || (d.call >= 0 && run.calls[d.call].line === line) || (d.lever && lineAt(d.lever.from) === line)));
    }

    // ── Which line made which face ──────────────────────────────────────────

    /** The line, from 0, that made a face of what is shown, or -1. */
    lineOfFace(part, face) {
        const { run } = this, asRun = run.parts.find((p) => p.name === part.name) || part;
        if (part.cuts.has(face)) return -1;
        const lines = part.lines || (part.lines = new Map());
        if (!lines.has(face)) {
            const call = part.drawn === asRun.solid ? run.maker(asRun.solid, face) : run.trace(asRun.solid, samples(part.drawn, face), meshOf(part.drawn).chord);
            lines.set(face, call >= 0 ? run.calls[call].line : run.lines.has(part.name) ? run.lines.get(part.name) : -1);
        }
        return lines.get(face);
    }

    // The faces of the line with the caret, found a little at a time.
    point() {
        clearTimeout(this.pointing);
        if (this.machine.busy) { this.view.point([]); return; }
        const { line, view } = this, todo = view.shown.flatMap((part) => meshOf(part.drawn).of.map((_, face) => ({ part, face }))), found = [];
        const step = () => {
            const until = performance.now() + 8;
            while (todo.length && performance.now() < until) { const k = todo.pop(); if (this.lineOfFace(k.part, k.face) === line) found.push(k); }
            if (todo.length) this.pointing = setTimeout(step, 0);
            else if (found.length || (view.pointed && view.pointed.length)) view.point(found);
        };
        step();
    }

    picked(list) {
        const { view, editor } = this;
        view.gap = list.length === 2 ? between(...list) : null;
        this.madeBy = -1;
        clear(el.chip);
        el.chip.hidden = !list.length;
        if (list.length === 1) {
            const [p] = list, tags = p.kind === 'face' ? p.data.tags.filter((t) => !t.startsWith(':')) : [];
            const line = p.kind === 'face' ? this.lineOfFace(p.part, p.data.id) : -1;
            const cut = p.kind === 'face' && p.part.cuts.has(p.data.id);
            el.chip.append(h('div', null, cut ? 'Cut by the section' : describe(p)));
            if (tags.length || line >= 0) el.chip.append(h('div.tags', null, [...tags, ...(line >= 0 ? [`line ${line + 1}`] : [])].join(', ')));
            this.madeBy = line;
            if (line >= 0 && line !== this.line && !this.live && !this.keepCaret) editor.select(editor.doc.pos(line, 0), { reveal: true });
        } else if (list.length === 2) el.chip.append(h('div.value', null, view.gap.text), ...list.map((p) => h('div.tags', null, describe(p))));
        editor.view.invalidate();
        view.later();
    }

    // Beside what it is about, and inside the view.
    placeChip() {
        const { view } = this, list = view.picked;
        if (!list.length) return;
        const { gap } = view, at = gap && gap.a ? gap.a.map((v, k) => (v + gap.b[k]) / 2) : list[list.length - 1].point, p = view.place(at);
        el.chip.style.left = `${Math.max(6, Math.min(view.width - el.chip.offsetWidth - 6, p.x + 16))}px`;
        el.chip.style.top = `${Math.max(6, Math.min(view.height - el.chip.offsetHeight - 6, p.y + 16))}px`;
    }

    // ── Numbers from the view ───────────────────────────────────────────────

    /** Put a number where a dimension's is. Steps of one drag are one step to undo. */
    setNumber(range, text, join) {
        this.editor.edit([{ from: range.from, to: range.to, text }], { join, reveal: false });
        range.to = range.from + text.length;
    }

    // ── Around it ───────────────────────────────────────────────────────────

    wire() {
        const { editor, view } = this;
        editor.on('change', () => {
            this.later();
            clearTimeout(this.keeping);
            this.keeping = setTimeout(() => this.keep(), 800);
            this.title();
        });
        editor.on('select', () => {
            const { line } = this;
            if (!this.run || line === this.at) return;
            this.at = line;
            this.showDims();
            clearTimeout(this.idle);
            this.idle = setTimeout(() => this.point(), 200);
        });
        editor.on('options', (o) => { if ('theme' in o) this.colours(); });
        view.on('pick', (list) => this.picked(list));
        view.on('repick', (list) => { this.keepCaret = true; if (this.run) this.picked(list); this.keepCaret = false; });
        view.on('drawn', () => this.placeChip());
        view.on('dragstart', (dim) => {
            // Where the number is, is known only for the text that ran.
            this.range = this.run && this.run.code === editor.value ? { from: dim.lever.from, to: dim.lever.to } : null;
            this.live = !!this.range;
            this.dragged = false;
            if (!this.range) this.note('Not while the program does not run', 'warning');
        });
        view.on('drag', ({ text }) => {
            if (!this.range || text === editor.doc.slice(this.range.from, this.range.to)) return;
            if (!this.dragged) editor.doc.seal();
            this.setNumber(this.range, text, this.dragged);
            this.dragged = true;
        });
        view.on('dragend', () => { this.live = false; if (this.dragged) { editor.doc.seal(); this.later(); } });
        view.on('typed', ({ dim, text }) => { if (this.run.code === editor.value) { this.setNumber({ ...dim.lever }, text, false); this.go(); } });

        el.example.append(h('option', { value: '' }, 'Examples'), ...EXAMPLES.map((e) => h('option', { value: e.id }, e.title)));
        el.example.addEventListener('change', () => { const e = EXAMPLES.find((k) => k.id === el.example.value); el.example.value = ''; if (e) this.start(e.code); });
        el.open.addEventListener('click', () => this.open());
        el.save.addEventListener('click', () => this.save());
        for (const b of el.views.children) b.addEventListener('click', () => view.look(b.dataset.view));
        el.all.addEventListener('click', () => { this.all = !this.all; el.all.classList.toggle('on', this.all); this.showDims(); });
        for (const b of el.cuts.querySelectorAll('button')) b.addEventListener('click', () => this.section(Number(b.dataset.axis) === this.axis ? -1 : Number(b.dataset.axis)));
        el['cut-at'].addEventListener('input', () => { if (!this.cutting) { this.cutting = true; requestAnimationFrame(() => { this.cutting = false; this.cut(); }); } });
        el.sheet.addEventListener('click', () => { el.paper.hidden = !el.paper.hidden; el.sheet.classList.toggle('on', !el.paper.hidden); if (!el.paper.hidden) this.paper(); });
        for (const b of el.exports.children) b.addEventListener('click', () => this.export(b.dataset.as));
        if (prefs.data.wide) el.left.style.width = prefs.data.wide + 'px';
        el.grip.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const x = e.clientX, wide = el.left.offsetWidth;
            trackDrag((m) => { el.left.style.width = Math.max(220, Math.min(innerWidth - 320, wide + m.clientX - x)) + 'px'; }, () => prefs.set({ wide: el.left.offsetWidth }));
        });
        window.addEventListener('keydown', (e) => {
            const key = e.key.toLowerCase();
            if (e.ctrlKey && key === 's') { e.preventDefault(); this.save(); } else if (e.ctrlKey && key === 'o') { e.preventDefault(); this.open(); } else if (key === 'escape' && !e.defaultPrevented) view.pick([]);
        });
        window.addEventListener('beforeunload', () => this.keep());
        this.title();
    }

    keep() { prefs.set({ text: this.editor.value, file: this.file }); }
    title() {
        el.file.textContent = this.file ? nameOf(this.file) + (this.editor.doc.dirty ? ' (changed)' : '') : '';
        document.title = this.file ? `${nameOf(this.file)} - CAD` : 'CAD';
    }
    note(text, kind = '') {
        el.note.textContent = text;
        el.note.className = kind;
        clearTimeout(this.noted);
        this.noted = setTimeout(() => { el.note.textContent = ''; }, kind === 'error' ? 12000 : 5000);
    }

    /** Another program in the place of this one; undo gives this one back. */
    start(code, file = '') {
        this.file = file;
        this.view.pick([]);
        this.view.parts = null;     // the next part is shown whole
        this.editor.value = code;
        this.editor.doc.markSaved();
        this.title();
        this.go();
    }

    async open() {
        const [file] = [].concat(await showOpenFileDialogAsync('Programs|js', false) || []);
        if (!file) return;
        try { this.start(require('fs').readFileSync(file, 'utf8'), file); } catch (e) { this.note(`Not opened: ${e.message}`, 'error'); }
    }

    async save() {
        const file = this.file || [].concat(await showSaveFileDialogAsync('Programs|js', 'part.js') || [])[0];
        if (!file) return;
        try { require('fs').writeFileSync(file, this.editor.doc.fileText()); } catch (e) { this.note(`Not saved: ${e.message}`, 'error'); return; }
        this.file = file;
        this.editor.doc.markSaved();
        this.keep();
        this.title();
        this.note(`Saved ${nameOf(file)}`);
    }

    // ── Section, drawing, files ─────────────────────────────────────────────

    /** Cut across x, y or z (0 to 2), or -1 for the whole part. */
    section(axis) {
        if (axis >= 0) this.machine.stop();
        this.axis = axis;
        for (const b of el.cuts.querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.axis) === axis);
        el.cut.hidden = axis < 0;
        el['cut-at'].value = '0.5';
        this.cut();
    }

    cut() {
        const { axis, view } = this;
        if (axis < 0 || !view.lo) { view.cut(null); this.settle(); return; }
        const at = view.lo[axis] + (view.hi[axis] - view.lo[axis]) * Number(el['cut-at'].value), origin = [0, 0, 0], normal = [0, 0, 0];
        origin[axis] = at;
        normal[axis] = axis === 1 ? -1 : 1;   // the half nearer to the eye goes
        el['cut-mm'].textContent = `${'xyz'[axis]} = ${at.toFixed(1)} mm`;
        try { view.cut({ origin, normal }); } catch (e) { this.note(e.message, 'error'); }
        this.settle();
    }

    // A machine is drawn taken apart, with its list of parts, and what is folded laid flat, with its bends.
    drawing() { return this.run.value instanceof Machine ? explodedView(this.run.value) : this.machine.sheet ? this.machine.sheet.drawing() : sheetOf(this.run.parts, { name: this.file ? nameOf(this.file).replace(/\.js$/, '') : 'Part' }); }

    paper() {
        try { el.paper.innerHTML = this.drawing().svg().replace(/^<\?xml[^>]*>\s*/, ''); } catch (e) { el.paper.textContent = e.message; }
    }

    async export(as) {
        if (!this.run) return;
        const name = (this.file ? nameOf(this.file).replace(/\.js$/, '') : 'part') + '.' + as;
        const [file] = [].concat(await showSaveFileDialogAsync(`${as.toUpperCase()}|${as}`, name) || []);
        if (file) this.exportTo(file, as);
    }

    /** Write what is shown as 'step', 'stl', '3mf', 'pdf' (the drawing), 'dxf' (a flat pattern) or 'gcode' (one part). */
    exportTo(file, as) {
        try {
            if (as === 'pdf') this.drawing().pdf(file);
            else if (as === 'dxf') this.machine.sheet.write(file, { format: as });
            else if (as === 'gcode') (this.machine.printed || this.machine.sliced().made).write(file, { format: as });
            else bro.cad.write(file, typeof this.run.value.placed === 'function' ? this.run.value : this.run.parts, { format: as });
            this.note(`${this.error ? 'The last part that ran: s' : 'S'}aved ${nameOf(file)}`);
        } catch (e) { this.note(`Not saved: ${e.message}`, 'error'); }
    }

    colours() {
        const { theme } = this.editor, s = document.documentElement.style;
        const from = { bg: 'background', text: 'text', muted: 'popupMuted', panel: 'popup', popup: 'popup', border: 'popupBorder', selected: 'popupSelected', input: 'input', accent: 'accent', error: 'error', warning: 'warning', hover: 'selectionIdle' };
        for (const [name, key] of Object.entries(from)) s.setProperty('--' + name, theme[key]);
        s.colorScheme = theme.dark ? 'dark' : 'light';
        this.view.colors = { accent: theme.accent, text: theme.text, muted: theme.popupMuted, back: theme.background };
        this.view.later();
    }
}

export const app = new App();
/** For the tests, which drive the page as a reader does. */
globalThis.__cad = app;
