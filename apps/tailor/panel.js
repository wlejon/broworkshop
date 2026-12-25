// apps/tailor/panel.js: what can be chosen of a garment, and the body it is for, as controls. They show the garment as it
// is; each change goes to `set`, `measure`, `wear` or `size` and comes back as another garment.

import { clear, h } from '/lib/kit/dom.js';
import { cm } from '/lib/tailor/curve.js';
import { MEASURES } from '/lib/tailor/index.js';

/** Measures in the words of a tape rather than of a table. */
export const NAMES = { arm: 'arm length', upperArm: 'upper arm', hipDepth: 'waist to hip', scye: 'nape to armpit', back: 'nape to waist', across: 'across the back', outseam: 'waist to floor', inseam: 'inside leg', kneeHeight: 'floor to knee' };
export const nameOf = (n) => NAMES[n] || n;
const SIZES = { woman: [34, 36, 38, 40, 42, 44, 46, 48, 50], man: [44, 46, 48, 50, 52, 54, 56, 58, 60], child: [68, 80, 92, 104, 116, 128, 140, 152] };
const LONG = [['none', 'None'], ['short', 'Short'], ['elbow', 'To the elbow'], ['long', 'Long']];
/** What an option can be. `of`: the garments it is so for; the first that fits is taken. */
const CHOICES = [
    { name: 'shape', label: 'Shape', list: [['straight', 'Straight'], ['a-line', 'A-line'], ['half circle', 'Half circle'], ['circle', 'Full circle'], ['gathered', 'Gathered']] },
    { name: 'skirt', label: 'Skirt', list: [['a-line', 'A-line'], ['gathered', 'Gathered']] },
    { name: 'leg', label: 'Legs', list: [['narrow', 'Narrow'], ['straight', 'Straight'], ['wide', 'Wide']] },
    { name: 'sleeves', of: ['jacket'], label: 'Sleeves', list: LONG.slice(1) }, { name: 'sleeves', label: 'Sleeves', list: LONG },
    { name: 'neckline', label: 'Neckline', list: [['round', 'Round'], ['v', 'V'], ['boat', 'Boat']] },
    { name: 'collar', of: ['jacket'], label: 'Collar', list: [['stand', 'Stand'], ['none', 'None']] }, { name: 'collar', label: 'Collar', list: [['pointed', 'Pointed'], ['round', 'Round']] },
    { name: 'waist', label: 'Waist', list: [['band', 'Band and zip'], ['elastic', 'Elastic']] },
    { name: 'dart', label: 'Bust darts', list: [['side', 'At the side'], ['shoulder', 'At the shoulder'], ['armhole', 'At the armhole'], ['waist', 'At the waist'], ['hem', 'Let out into the hem']] },
    { name: 'pockets', of: ['trousers'], label: 'Pockets', list: [[true, 'Side and back'], ['side', 'Side'], ['patch', 'Back'], [false, 'None']] },
];
const TICKS = { pockets: 'Pockets', bib: 'Bib', fly: 'Fly' };
const NUMBERS = { length: 'Length', flare: 'Flare', fullness: 'Fullness', hem: 'Hem', zip: 'Zip', depth: 'Neck depth', band: 'Neckband', width: 'Width', height: 'Height', handle: 'Handle', snug: 'Snugness', elastic: 'Elastic', cuff: 'Cuff', panels: 'Panels' };
const HINTS = { flare: 'How much wider the hem is at each side seam', fullness: 'How many times as wide as what it is gathered to', snug: 'How much smaller the cover is than its pad', depth: 'How much deeper than usual the neck is cut' };

/** The options that mean something as the garment is now. */
function live(block, o) {
    const gathered = o.shape === 'gathered' || o.skirt === 'gathered' || block === 'curtain';
    return (n) => !((n === 'fullness' && !gathered) || (n === 'flare' && (o.shape ? o.shape !== 'a-line' : gathered)) || (n === 'elastic' && o.waist !== 'elastic') || (['zip', 'fly'].includes(n) && o.waist === 'elastic') || (n === 'dart' && o.dart === 'none'));
}

export class Panel {
    /** `to`: { set(options), measure(what), wear(kind), size(n) }. */
    constructor(garment, measures, to) { Object.assign(this, { garment, measures, to, all: false }); }

    show(g) { this.g = g; this.options(g); this.body(g); }

    number(name, label, value, { step = 1, guess = '', title = '', unit = 'cm', clears = false }, take) {
        const input = h('input', { type: 'number', step: String(step), value: cm(value), 'aria-label': name, onchange: () => { const s = input.value.trim(), v = Number(s); if (s === '' && clears) take(null); else if (s !== '' && v >= 0) take(v); else input.value = cm(value); } });
        return h('label', { class: guess ? 'guess' : '', title: guess ? `${title}; ${guess}` : title }, h('span', null, label), input, h('i', null, unit));
    }
    choice(name, label, value, list, take) {
        const pick = h('select', { 'aria-label': name, onchange: () => take(list[pick.selectedIndex][0]) }, ...list.map(([, text], i) => h('option', { value: String(i) }, text))), at = list.findIndex(([v]) => v === value);
        // A length between those with names, as of a sleeve that was dragged.
        if (at < 0) { list = [...list, [value, typeof value === 'number' ? `${cm(value)} cm` : String(value)]]; pick.append(h('option', { value: String(list.length - 1) }, list[list.length - 1][1])); }
        pick.value = String(at < 0 ? list.length - 1 : at);
        return h('label.pick', null, h('span', null, label), pick);
    }

    options(g) {
        const { block, options: o, fit } = g.plan, is = live(block, o), rows = [], picks = [], ticks = [];
        for (const [n, v] of Object.entries(o)) {
            if (!is(n)) continue;
            const c = CHOICES.find((k) => k.name === n && (!k.of || k.of.includes(block)));
            const known = c && (n !== 'dart' || o.skirt === 'gathered' ? c : { ...c, list: c.list.filter(([k]) => k !== 'waist') });
            if (known) picks.push(this.choice(n, known.label, v, known.list, (x) => this.to.set({ [n]: x })));
            else if (typeof v === 'boolean') ticks.push(h('label.tick', null, h('input', { type: 'checkbox', checked: v, 'aria-label': n, onchange: (e) => this.to.set({ [n]: e.target.checked }) }), ` ${TICKS[n] || n}`));
            else if (typeof v === 'number') rows.push(this.number(n, (n === 'depth' && block === 'tote bag' && 'Depth') || (n === 'length' && block === 'dress' && 'Skirt length') || NUMBERS[n] || n, v, { step: n === 'fullness' ? 0.5 : 1, unit: n === 'fullness' ? '×' : n === 'panels' ? '' : 'cm', title: HINTS[n] || '' }, (x) => this.to.set({ [n]: x })));
        }
        if (g.body) picks.push(this.choice('How it sits', 'Fit', fit, [['close', 'Close'], ['easy', 'Easy'], ['loose', 'Loose']], (x) => this.to.set({ fit: x })));
        clear(this.garment).append(h('h2', null, block[0].toUpperCase() + block.slice(1)), ...picks, h('div.fields', null, ...rows), ...ticks);
    }

    body(g) {
        const b = g.body, box = clear(this.measures);
        this.measures.hidden = !b;
        if (!b) return;
        const main = ['height', 'chest', 'waist', 'hip'], shown = Object.keys(MEASURES).filter((n) => this.all || main.includes(n) || b.from[n] === 'given' || (n === 'arm' && g.plan.options.sleeves === 'long') || g.pattern.girths.some((k) => k.what === n));
        const kind = h('select', { 'aria-label': 'For whom', onchange: () => this.to.wear(kind.value) }, ...[['woman', 'Woman'], ['man', 'Man'], ['child', 'Child']].map(([v, t]) => h('option', { value: v }, t)));
        const size = h('select', { 'aria-label': 'A size', onchange: () => { if (size.value) this.to.size(size.value); } }, h('option', { value: '' }, 'Measured'), ...SIZES[b.kind].map((n) => h('option', { value: String(n) }, `Size ${n}`)));
        kind.value = b.kind;
        size.value = (/^size (\d+)$/.exec(b.name) || [])[1] || '';
        box.append(h('h2', null, 'Made for'), h('div.two', null, kind, size),
            h('div.fields', null, ...shown.map((n) => this.number(n, nameOf(n)[0].toUpperCase() + nameOf(n).slice(1), b[n], { title: MEASURES[n], guess: b.from[n] === 'given' ? '' : `estimated ${b.from[n]}`, clears: true }, (v) => this.to.measure({ [n]: v })))),
            h('button.link', { type: 'button', onclick: () => { this.all = !this.all; this.body(this.g); } }, this.all ? 'Fewer measures' : 'All measures'));
    }
}
