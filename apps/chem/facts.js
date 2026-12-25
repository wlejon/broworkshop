// apps/chem/facts.js: the right side: what the drawing is, in short rows; how sure each is stands in its title.

import { clear, h } from '/lib/kit/dom.js';
import { digits } from '/lib/chem/index.js';

const upper = (t) => t[0].toUpperCase() + t.slice(1), num = (v) => Number(v.trim().replace(',', '.'));
/** A name at the beginning of a line; o-xylene stays as it is. */
export const called = (name) => (/^(?:[omp]|tert|sec)-/.test(name) ? name : upper(name));

export class Facts {
    /** `hooks`: light(atoms), lit(), copy(text). */
    constructor(box, hooks) { Object.assign(this, { box, hooks, parts: [], grams: 5 }); }
    /** A line that lights its atoms when it is pointed at. */
    part(atoms, left, right = '', title = '') { const { light } = this.hooks, b = h('button.part', { type: 'button', title, onmouseenter: () => light(atoms), onmouseleave: () => light([]), onfocus: () => light(atoms), onblur: () => light([]) }, h('span', null, left), h('span', null, right)); this.parts.push({ b, atoms }); return b; }
    /** Grams and moles of it, each written into gives the other. */
    weigh(mass) {
        const field = (id, label) => h('label', null, h('input', { id, type: 'text', 'aria-label': label, onmouseup: (e) => { if (document.activeElement !== e.target || e.target.dataset.in) return; e.target.dataset.in = '1'; e.preventDefault(); e.target.select(); }, onblur: (e) => { delete e.target.dataset.in; } }), h('span', null, label)), g = field('grams', 'g'), mol = field('moles', 'mmol'), [a, b] = [g.firstChild, mol.firstChild];
        const show = (but) => { if (but !== a) a.value = digits(this.grams, 4); if (but !== b) b.value = digits(1000 * this.grams / mass, 4); };
        a.oninput = () => { const v = num(a.value); if (a.value.trim() && v >= 0) { this.grams = v; show(a); } };
        b.oninput = () => { const v = num(b.value); if (b.value.trim() && v >= 0) { this.grams = v * mass / 1000; show(b); } };
        show(); return h('div.weigh', null, g, h('i', null, '='), mol);
    }

    show({ faults, wrong, about: a }, slow, source) {
        const { box } = this, add = (...l) => box.append(...l), row = (k, v, why = '') => [h('dt', { title: why }, k), h('dd', { title: why }, v)];
        clear(box); this.parts = [];
        if (!a) { add(h('p.soft', null, 'An empty sheet')); return; }
        const big = h('p.big#formula'); big.innerHTML = a.formula.toHTML(); add(big);
        for (const f of faults) { const b = this.part([f.atom], f.says); b.classList.add(f.mild ? 'mild' : 'bad'); add(b); }
        if (wrong) return;
        // The name people use, where there is one, over the systematic one.
        const common = slow && slow.common && slow.common !== slow.name ? slow.common : null;
        if (common) add(h('p#common', null, called(common)));
        if (!common || slow.name) add(slow && !slow.name ? h('p.soft#name', { title: upper(slow.nameWhy) }, 'No name for this one') : h(`p${common ? '.soft' : ''}#name`, { title: 'Read back, this name gives this molecule. IUPAC may prefer another.' }, slow ? upper(slow.name) : '…'));
        const { composition } = a.formula;
        add(h('dl', null, ...row('Molar mass', `${digits(a.mass, 6)} g/mol`), ...row('Exact mass', a.exact === null ? 'not known' : a.exact.toFixed(4), 'Of one molecule of the commonest isotopes')), this.weigh(a.mass));
        if (a.groups.length) add(h('h2', null, 'Groups'), ...a.groups.map((g) => this.part(g.atoms, upper(g.name))));
        if (a.acidity.length) add(h('h2', null, 'pKa in water'), ...a.acidity.map((x) => this.part(x.atoms, `${upper(x.what)}${x.kind === 'base' ? ', protonated' : ''}`, `${x.from} to ${x.to}`, 'Usual for such a group, not a value for this molecule')));
        if (a.centres.length || a.sides.length) add(h('h2', null, 'In space'), ...a.centres.map((c) => this.part([c.atom], `Atom ${c.atom + 1}`, { '': 'not said', '?': 'given, not named' }[c.hand] ?? c.hand)), ...a.sides.map((s) => this.part([s.a, s.b], `Bond ${s.a + 1}-${s.b + 1}`, { '': 'neither E nor Z' }[s.side] ?? s.side)));
        add(h('h2', null, 'More'), h('dl', null, ...row('H-bond donors', String(a.donors), 'Hydrogens on N and O'), ...row('H-bond acceptors', String(a.acceptors), 'Atoms of N and O'), ...row('Bonds that turn', String(a.turning)), ...(a.unsaturation === null ? [] : row('Rings and double bonds', String(a.unsaturation))),
            ...Object.entries(composition).flatMap(([e, v]) => row(`${e} by mass`, `${(100 * v).toFixed(1)} %`))));
        add(h('h2', null, h('span', null, 'SMILES'), h('button', { type: 'button', id: 'copy', onclick: () => this.hooks.copy(source) }, 'Copy')), h('p#smiles', null, source));
        this.light(this.hooks.lit());
    }
    light(lit) { for (const { b, atoms } of this.parts) b.classList.toggle('lit', lit.size > 0 && atoms.some((i) => lit.has(i))); }
}
