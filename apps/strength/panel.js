// apps/strength/panel.js: the column at the right: whether it holds, what was found as rows that lead to their pictures, and
// the part's measures, material, supports and loads as fields. It draws the Desk's state; what is done goes to `act`.

import { clear, h } from '/lib/kit/dom.js';
import { found } from '/lib/kit/ui.js';
import { G, MATERIAL_NAMES, SHAPES } from './shapes.js';
import * as say from './tell.js';

/** What the measures of a part in words are called on the page. */
export const MEASURE = { deep: 'Depth', high: 'Height', wide: 'Width', thick: 'Thickness', rib: 'Rib', long: 'Length', wall: 'Wall', eye: 'Eye', across: 'Diameter' };
/** What 0 means where a measure may be left out. */
export const NONE = { rib: 'no rib', wall: 'solid' };
/** A steel's number alone says little to most. */
export const sayMaterial = (n) => (/^(?:S\d|C\d|\d+Cr)/.test(n) ? `Steel ${n}` : say.cap(n));
const over = (v) => (v === null || v === undefined ? '?' : `${say.times(v)}×`);
const table = (head, rows, kind = () => '') => h('table', null, h('tr', null, ...head.map((t) => h('th', null, t))), ...rows.map((r, i) => h('tr', { class: kind(i) }, ...r.map((t) => h('td', null, t)))));
const field = (name, control) => h('label', null, h('span', null, name), control);

/** The first thing one sees: a number, a word, and what would make it hold. */
function result(s, f, act) {
    const least = Math.min(f.safety ?? Infinity, f.buckling ?? Infinity), known = Number.isFinite(least), tone = !known ? '' : least < 1 ? 'bad' : least < f.target ? 'short' : 'ok';
    const word = !known ? 'Not known' : least < 1 ? 'Too weak' : least < f.target ? 'Not enough margin' : 'Holds';
    const [fix] = f.waits || f.ok ? [] : say.fixes(f, s.source);
    return [
        h('div.result', { class: tone, title: say.verdict(f) }, h('b', { id: 'times' }, known ? over(least) : '?'), h('div', null, h('strong', { id: 'verdict' }, word), h('small', null, f.waits ? 'Checking buckling…' : `${say.three(f.target)}× its load is wanted`))),
        f.waits || f.ok || !known ? null : h('div.fix', { id: 'mending', title: say.mending(f, s.source) }, fix ? h('span', null, fix.text) : null, h('button.main', { type: 'button', id: 'stronger', onclick: act.stronger }, 'Make it hold')),
    ];
}

export function drawPanel(box, desk, look, act) {
    const s = desk.now, f = s.study, put = (...kids) => box.append(...kids.flat().filter(Boolean));
    clear(box);
    if (f) {
        put(result(s, f, act));
        const [w] = f.spots, own = s.ring && s.ring.modes.find((m) => !m.rigid), sure = s.settle ? s.settle.settled : f.settled && f.settled.ok;
        put(h('div.finds', null,
            w && found({ what: 'Weakest spot', detail: say.spotOf(w), value: `${say.three(w.stress)} N/mm²`, why: say.weakest(f), go: () => act.look('stress') }),
            found({ what: 'Bends', value: say.sayMove(f.displacement.max), detail: f.material.creep ? `${say.sayMove(say.inYears(f))} after years` : undefined, why: say.movement(f), go: () => act.look('movement') }),
            found({ what: 'Buckles', value: f.waits ? '…' : f.buckling === null ? 'not known' : f.buckling > 100 ? 'no' : `at ${over(f.buckling)} its load`, why: say.buckling(f), go: () => act.look('buckle') }),
            found({ what: 'Vibrates', value: own ? `at ${say.sayHz(own.frequency)}` : 'Find', why: 'The slowest vibration of its own. Motors and steps should not shake it that often.', go: () => act.look('ring') }),
            !f.waits && found({ what: 'Accuracy', ...(s.settle || f.settled ? { badge: sure ? 'good' : 'not certain', tone: sure ? 'ok' : 'warn' } : {}), value: s.settle ? '' : 'Check', why: say.certainty(f, s.settle), go: () => act.sure() })));
    } else put(h('p.next', null, desk.busy ? 'Working it out…' : !s.holds.length ? 'Click a face where it is fixed.' : 'Click a face and add a load.'));
    // The frequencies to choose from, while they are looked at.
    if (s.ring && look.mode === 'ring') put(h('div.modes', null, ...s.ring.modes.map((m, i) => h('button', { type: 'button', class: look.which === i ? 'active' : '', onclick: () => act.which(i) }, m.rigid ? 'loose' : say.sayHz(m.frequency)))));
    if (s.settle) put(h('div', { id: 'sure' }, table(['Pieces of', 'How many', 'Holds', 'Bends, mm'], s.settle.rows.map((r) => [`${say.three(r.size)} mm`, say.three(r.elements), r.safety === null ? '' : over(r.safety), say.three(r.move)]), (i) => (s.settle.settled && i === s.settle.rows.length - 1 ? 'best' : ''))));

    const { tries } = s;
    if (tries) {
        const row = (w, name) => [name, say.sayMass(w.mass), over(Math.min(w.safety ?? Infinity, w.buckling ?? Infinity)), say.three(w.move)], head = ['', 'Weight', 'Holds', 'Bends, mm'];
        if (tries.kind === 'hold' && tries.ways.length) put(h('h2', { id: 'tries' }, tries.best < 0 ? 'None of these is enough' : 'Tried'), table(head, [row(tries.now, 'Before'), ...tries.ways.map((w) => row(w, w.material ? sayMaterial(w.material) : say.cap(w.say)))], (i) => (i && i - 1 === tries.best ? 'best' : i && tries.ways[i - 1].ok ? '' : 'no')));
        else if (tries.kind === 'lighter') put(h('h2', { id: 'tries' }, tries.changes.length ? 'Cut away' : 'Nothing can be cut away'), tries.changes.length ? table(head, [row(tries.before, 'Before'), row(f && !f.waits ? { mass: f.mass, safety: f.safety, buckling: f.buckling, move: f.displacement.max } : tries.after, 'After')], (i) => (i ? 'best' : '')) : null, ...tries.changes.map((c) => found({ ...say.sayCut(c), value: say.sayMass(c.grams / 1000), why: say.cap(c.text) })));
    }

    // ---- How it is held and loaded ----
    put(h('h2', null, 'Supports and loads'));
    const gone = (name, list, i, text) => h('button', { type: 'button', title: 'Remove', 'aria-label': `Remove: ${text}`, onclick: () => act.remove(name, list.filter((_, k) => k !== i), text) }, '×');
    s.holds.forEach((e, i) => { const text = say.sayHold(e); put(h('div.entry', { title: say.cap(text) }, h('i'), h('span', null, `${e.slide ? 'Slides on' : e.along ? 'Rests at' : 'Fixed at'} ${say.briefly(e)}`), gone('holds', s.holds, i, text))); });
    s.loads.forEach((e, i) => {
        const text = say.sayLoad(e), size = e.force ? Math.hypot(...e.force) : e.torque;
        if (!size) return put(h('div.entry.load', { title: say.cap(text) }, h('i'), h('span', null, say.cap(text)), gone('loads', s.loads, i, text)));
        const by = e.force ? G : 1000, box = h('input', { type: 'text', inputMode: 'decimal', value: String(+(Math.abs(size) / by).toPrecision(4)), 'aria-label': `Load, ${e.force ? 'kg' : 'Nm'}`, onchange: () => act.amount(i, box.value, by) });
        return put(h('div.entry.load', { title: say.cap(text) }, h('i'), box, h('span', null, `${e.force ? 'kg' : 'Nm'} ${e.force ? say.sayWay(e.force) : ''} on ${say.briefly(e)}`), gone('loads', s.loads, i, text)));
    });
    put(h('p.quiet', null, 'Click a face to add one'));

    // ---- What it is ----
    const { source } = s, shape = source.kind === 'shape' ? SHAPES[source.shape] : null;
    put(h('h2', null, 'Part'));
    const material = h('select', { id: 'material', onchange: (e) => act.material(e.target.value) }, ...[...(typeof s.material === 'string' ? [] : [s.material.name]), ...MATERIAL_NAMES].map((n) => h('option', { value: n }, sayMaterial(n))));
    material.value = typeof s.material === 'string' ? s.material : s.material.name;
    const target = h('select', { id: 'target', onchange: (e) => act.target(Number(e.target.value)) }, ...[...new Set([1, 1.5, 2, 3, 4, 5, s.target])].sort((a, b) => a - b).map((n) => h('option', { value: String(n) }, `${n}× its load`)));
    target.value = String(s.target);
    put(h('div.fields', null,
        ...(shape ? Object.entries(source.params).map(([k, v]) => {
            const box = h('input', { type: 'text', inputMode: 'decimal', value: v ? String(v) : '', placeholder: NONE[k] || '', dataset: { measure: k }, onchange: () => act.measure(k, box.value) });
            return field(`${MEASURE[k] || k}, mm`, box);
        }) : [h('p', null, desk.size())]),
        field('Material', material), field('Must hold', target)));
    if (f && s.view.cuttable) put(h('button', { type: 'button', id: 'lighter', onclick: act.lighter, title: 'Cuts away what bears little, as long as it still holds' }, 'Make it lighter'));
}
