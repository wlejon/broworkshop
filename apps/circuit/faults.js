// apps/circuit/faults.js: what is wrong as rows at the right: what, where, and a button that mends it where that needs no
// decision. The whole sentence is there when one points at it, and when one clicks.

import { clear, h } from '/lib/kit/dom.js';

const WORDS = {
    ground: 'No ground', unwired: 'Ground has no wire', floating: 'Loose end', unfed: 'No power', open: 'Pin not used', names: 'Two names alike', bypassed: 'Does nothing', short: 'Short circuit', rating: 'Beyond its limits', driven: 'Outputs against each other',
    pull: 'Nothing holds it up', decoupling: 'Capacitor missing', crystal: 'Capacitor missing', led: 'LED current', value: 'Not sold like that', polarity: 'Wrong way round', plug: 'No plug',
};

/** `on` has mend(k), mendAll(), mark(refs) and say(fault). */
export function drawFaults(box, list, on) {
    clear(box);
    if (!list.length) return;
    const bad = list.filter((f) => f.level === 'wrong').length;
    box.append(h('h2', null, h('span', null, bad ? 'To mend' : 'Worth a look'), list.filter((f) => f.mend).length > 1 && h('button', { type: 'button', id: 'mendall', onclick: on.mendAll }, 'Mend all')));
    list.forEach((f, k) => {
        const where = [...f.refs, ...(f.refs.length ? [] : f.nets)].join(', ');
        const row = h(`div.fault${f.level === 'wrong' ? '.bad' : ''}`, { title: `${f.says}.` }, h('button.what', { type: 'button', onclick: () => on.say(f) }, h('b', null, WORDS[f.kind] || 'Look at this'), where && h('small', null, where)), f.mend && h('button', { type: 'button', title: `${f.mend.says}.`, onclick: () => on.mend(k) }, 'Mend'));
        row.addEventListener('mouseenter', () => on.mark(f.refs));
        row.addEventListener('mouseleave', () => on.mark([]));
        box.append(row);
    });
}
