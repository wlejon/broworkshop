// apps/chem/facts.js: the right side: what the drawing is, and how sure each thing is.

import { clear, h } from '/lib/kit/dom.js';
import { digits } from '/lib/chem/index.js';

const upper = (t) => t[0].toUpperCase() + t.slice(1);

export class Facts {
    /** `hooks`: light(atoms), lit(). */
    constructor(box, hooks) { Object.assign(this, { box, hooks, parts: [] }); }
    /** A line that lights its atoms when it is pointed at. */
    part(atoms, left, right = '') { const { light } = this.hooks, b = h('button.part', { type: 'button', onmouseenter: () => light(atoms), onmouseleave: () => light([]), onfocus: () => light(atoms), onblur: () => light([]) }, h('span', null, left), h('span', null, right)); this.parts.push({ b, atoms }); return b; }

    show({ faults, wrong, about: a }, slow, source) {
        const { box } = this, add = (...l) => box.append(...l);
        clear(box); this.parts = [];
        if (!a) { add(h('p.big', null, 'Nothing is drawn'), h('p.soft', null, 'Draw on the white sheet, or say a name.')); return; }
        const big = h('p.big#formula'); big.innerHTML = a.formula.toHTML(); add(big);
        for (const f of faults) { const b = this.part([f.atom], f.says); b.classList.add(f.mild ? 'mild' : 'bad'); b.firstChild.style.color = f.mild ? 'var(--k-warn)' : 'var(--k-err)'; add(b); }
        if (wrong) { add(h('p.soft', null, 'Until that is put right, the rest is not worked out.')); return; }
        add(h('p#name', null, slow ? (slow.name ? upper(slow.name) : '') : '...'));
        if (slow) add(h('p.soft', null, slow.name ? 'This name, read back, gives this molecule. IUPAC may prefer another.' : `No name is given: ${slow.nameWhy}.`));
        const rows = [['Molar mass', `${digits(a.mass, 6)} g/mol`], ['Commonest isotopes', a.exact === null ? 'not in the table' : `${a.exact.toFixed(4)} u`]];
        if (a.unsaturation !== null) rows.push(['Rings and double bonds', String(a.unsaturation)]);
        rows.push(['Hydrogens on N, O', String(a.donors)], ['N and O', String(a.acceptors)], ['Bonds that turn', String(a.turning)]);
        const mass = a.formula.composition;
        rows.push(['By mass', Object.entries(mass).map(([e, v]) => `${e}\u00a0${(100 * v).toFixed(1)}\u00a0%`).join(', ')]);
        add(h('dl', null, ...rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])));
        if (a.centres.length || a.sides.length) add(h('h2', null, 'In space'), ...a.centres.map((c) => this.part([c.atom], `Atom ${c.atom + 1}`, { '': 'not said', '?': 'given, not named' }[c.hand] ?? c.hand)), ...a.sides.map((s) => this.part(s.atoms, `Double bond ${s.atoms.map((i) => i + 1).join('=')}`, { '': 'not said', '?': 'given, not named' }[s.side] ?? s.side)));
        if (a.groups.length) add(h('h2', null, 'Groups'), ...a.groups.map((g) => this.part(g.atoms, upper(g.name))));
        if (a.acidity.length) add(h('h2', null, 'pKa in water'), ...a.acidity.map((x) => this.part(x.atoms, `${upper(x.what)}${x.kind === 'base' ? ', protonated' : ''}`, `${x.from} to ${x.to}`)), h('p.soft', null, 'Ranges common for such groups, not values for this molecule.'));
        add(h('h2', null, 'SMILES'), h('p#smiles', null, source));
        this.light(this.hooks.lit());
    }
    light(lit) { for (const { b, atoms } of this.parts) b.classList.toggle('lit', lit.size > 0 && atoms.some((i) => lit.has(i))); }
}
