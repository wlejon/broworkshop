// apps/chem/outcome.js: a reaction: its scheme, the table of amounts that can be written into, and what comes of them.

import { clear, h } from '/lib/kit/dom.js';
import { texToMathML } from '/lib/algebra/index.js';
import { digits, moleculeCanvas, scheme } from '/lib/chem/index.js';

const n = (x, k = 3) => (x === null || x === undefined ? '' : digits(x, k));

const EXAMPLES = ['ethanol + acetic acid -> ethyl acetate + water', 'salicylic acid + acetic anhydride -> aspirin + acetic acid', 'Fe2O3 + CO -> Fe + CO2'];

export class Outcome {
    /** `hooks`: amount(part, text), take(part) to draw a substance, example(text) to write one. */
    constructor(box, hooks) { Object.assign(this, { box, hooks, drawing: null }); }
    show(reaction, prep) {
        const { box } = this;
        clear(box); this.drawing = null;
        if (!prep) { box.append(h('div.blank', null, h('p', null, 'Write what reacts, an arrow -> and what it gives'), ...EXAMPLES.map((t) => h('button', { type: 'button', onclick: () => this.hooks.example(t) }, t)))); return; }
        const { result: r, error } = prep;
        if (error) box.append(h('p.bad', null, error));
        if (!r) return;
        this.drawing = scheme(r.steps, { width: Math.max(360, (box.clientWidth || 800) - 30), bond: 24, size: 12 });
        const c = moleculeCanvas(this.drawing, window.devicePixelRatio || 1);
        c.id = 'scheme'; c.setAttribute('aria-label', String(r.reaction)); c.style.width = `${this.drawing.width}px`; c.style.height = `${this.drawing.height}px`;
        box.append(c);
        const given = new Map(Object.entries(reaction.given).map(([k, v]) => [k.toLowerCase(), v])), said = (p) => given.get(p.name.toLowerCase()) ?? given.get(String(p.said || '').toLowerCase()) ?? '', filled = r.parts.some((p) => p.mol !== null);
        const row = (p) => h(`tr${r.limiting.length === 1 && r.limiting[0] === p.name ? '.first' : ''}${p.side > 0 ? '.made' : ''}`, null,
            h('td', null, `${p.n > 1 ? `${p.n} ` : ''}`, p.what.atoms ? h('button.try', { type: 'button', title: 'Draw it', onclick: () => this.hooks.take(p) }, p.name) : p.name),
            h('td', null, digits(p.formula.weight, 5)),
            h('td', null, h('input', { type: 'text', value: said(p), placeholder: p.side < 0 ? 'as needed' : 'what was got', 'aria-label': `Amount of ${p.name}`, onchange: (e) => this.hooks.amount(p, e.target.value) })),
            h('td', null, n(p.mol)), h('td', null, n(p.grams)), h('td', null, n(p.mL)), h('td', null, p.left ? `${n(p.leftGrams)} g` : p.left === 0 ? 'none' : ''));
        box.append(h('table#amounts', null, h('tr', null, ...['', 'g/mol', 'Given', 'mol', 'g', 'mL', 'Left over'].map((t) => h('th', null, t))), ...r.parts.map(row)));
        const say = (t, kind = 'soft') => box.append(h(`p.${kind}`, null, t));
        if (!filled) say('Write an amount in any row: 5 g, 0.1 mol, 8 mL, 25 mL of 0.1 mol/L');
        if (r.limiting.length === 1) say(`${r.limiting[0][0].toUpperCase()}${r.limiting[0].slice(1)} runs out first.`, 'limits'); else if (r.limiting.length) say('Everything is used up together.', 'limits');
        if (r.yield) say(`The yield of ${r.yield.name} is ${digits(100 * r.yield.part, 3)} %.${r.yield.part > 1 ? ' That is more than can be made: it is not pure, not dry, or an amount is wrong.' : ''}`, r.yield.part > 1 ? 'bad' : 'limits');
        for (const t of r.notes) say(t);
        say('Balanced on paper. Whether it goes, and how far, is not known here.');
        const work = h('div.work'), more = h('button#how', { type: 'button', 'aria-expanded': 'false' }, 'How it was worked out');
        work.hidden = true;
        more.onclick = () => {
            work.hidden = !work.hidden; more.setAttribute('aria-expanded', String(!work.hidden));
            if (!work.firstChild) for (const s of r.work()) { const d = h('div'); d.innerHTML = texToMathML(s.tex, { display: true, recover: true }).mathml; work.append(h('p.soft', null, s.why), d); }
        };
        box.append(more, work);
    }
}
