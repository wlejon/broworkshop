// panel.js — the column at the right: what can be done with what is picked, and every size
// the program declares as a field.

import { clear, h } from '/lib/kit/dom.js';
import { deeds, sizesOf, words } from './edit.js';
import { describe } from './measure.js';

export class Panel {
    /** `app` the App, `root` the column. */
    constructor(app, root) {
        this.app = app;
        this.picked = h('section');
        this.sizes = h('section');
        root.append(this.picked, this.sizes);
        this.head = h('h2');
        this.fields = new Map();
        this.shape = '';
    }

    /** What is picked, and what to do with it. */
    pick() {
        const { app } = this, { view, run } = app, list = view.picked, out = clear(this.picked);
        const solid = run && run.value instanceof bro.cad.CadSolid ? run.value : null;
        // A machine's numbers are not all lengths.
        this.head.textContent = solid ? 'Sizes, mm' : 'Numbers';
        if (!run || app.machine.busy || app.onPaper) return;
        if (list.length === 2) out.append(h('h2', null, 'Between them'), h('p.value', null, view.gap.text), ...list.map((p) => h('p.quiet', null, describe(p))));
        else if (list.length === 1 && solid && list[0].part.drawn === solid) {
            out.append(h('h2', null, describe(list[0])), h('div.deeds', null, deeds(solid, list[0]).map((d) => h('button', { type: 'button', onclick: () => app.does(d) }, d.title))),
                h('p.quiet', null, 'Shift+click another to measure'));
        } else if (list.length === 1) out.append(h('h2', null, describe(list[0])));
        else if (solid) out.append(h('p.quiet', null, 'Click a face or an edge to work on it'));
    }

    /** The fields of the sizes; those of the same names stay, so that one can go on typing. */
    show() {
        const { app } = this, lines = sizesOf(app.editor.value), shape = JSON.stringify(lines.map((l) => l.sizes.map((s) => s.name)));
        this.now = new Map(lines.flatMap((l) => l.sizes).map((s) => [s.name, s]));
        if (shape !== this.shape) {
            this.shape = shape;
            this.fields.clear();
            clear(this.sizes).append(...(lines.length ? [this.head] : []), ...lines.map((l) => h('div.sizes', null, l.sizes.map((s) => {
                const input = h('input', { type: 'number', step: 'any', 'aria-label': words(s.name) });
                input.addEventListener('focus', () => { this.last = ''; input.select(); app.toLine(this.now.get(s.name).from); });
                // The click that gave it the focus does not take the selection away again.
                input.addEventListener('mousedown', () => { this.came = document.activeElement !== input; });
                input.addEventListener('mouseup', (e) => { if (this.came) { e.preventDefault(); input.select(); } this.came = false; });
                input.addEventListener('input', () => this.typed(s.name, input));
                input.addEventListener('blur', () => { input.value = String(this.now.get(s.name)?.value ?? ''); });
                this.fields.set(s.name, input);
                return h('label', null, h('span', null, words(s.name)), input);
            }))));
        }
        for (const [name, input] of this.fields) if (document.activeElement !== input || !this.typing) input.value = String(this.now.get(name).value);
    }

    typed(name, input) {
        const at = this.now.get(name), text = input.value.trim();
        if (!at || !text || !Number.isFinite(Number(text))) return;
        this.typing = true;
        this.app.setNumber({ from: at.from, to: at.to }, String(Number(text)), this.last === name);
        this.last = name;
        this.show();
        this.typing = false;
    }

    /** To the field of a size, ready to type in. */
    to(name) { const input = this.fields.get(name); if (input) { input.scrollIntoView({ block: 'nearest' }); input.focus(); } }
}
