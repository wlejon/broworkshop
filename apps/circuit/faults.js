// apps/circuit/faults.js: what is wrong as rows at the right: what, where, and a button that mends it where that needs no
// decision. The whole sentence is there when one points at it, and when one clicks.

import { clear, h } from '/lib/kit/dom.js';

const WORDS = {
    ground: 'No ground', unwired: 'Ground has no wire', floating: 'Loose end', unfed: 'No power', open: 'Pin not used', names: 'Two names alike', bypassed: 'Does nothing', short: 'Short circuit', rating: 'Beyond its limits', driven: 'Outputs against each other',
    pull: 'Nothing holds it up', decoupling: 'Capacitor missing', crystal: 'Capacitor missing', led: 'LED current', value: 'Not sold like that', polarity: 'Wrong way round', plug: 'No plug',
};

/** The faults as rows. Loose ends are ringed on the sheet and share one row; a supply that is nowhere on the sheet has none. */
function rowsOf(list) {
    const rows = list.map((f, k) => ({ f, k })).filter(({ f }) => f.kind !== 'floating' || f.refs.length), loose = rows.filter(({ f }) => f.kind === 'floating');
    if (loose.length < 2) return rows;
    const refs = [...new Set(loose.flatMap(({ f }) => f.refs))], says = loose.map(({ f }) => f.says).join('. ');
    return rows.filter((r) => r === loose[0] || !loose.includes(r)).map((r) => (r === loose[0] ? { f: { ...r.f, says, refs, mend: null }, k: r.k, name: 'Loose ends' } : r));
}

/** `on` has mend(k), mendAll(), mark(refs) and say(fault). */
export function drawFaults(box, list, on) {
    clear(box);
    const rows = rowsOf(list);
    if (!rows.length) return;
    const bad = rows.some(({ f }) => f.level === 'wrong');
    box.append(h('h2', null, h('span', null, bad ? 'To mend' : 'Worth a look'), rows.filter(({ f }) => f.mend).length > 1 && h('button', { type: 'button', id: 'mendall', onclick: on.mendAll }, 'Mend all')));
    rows.forEach(({ f, k, name }) => {
        const where = [...f.refs, ...(f.refs.length ? [] : f.nets)].join(', ');
        const row = h(`div.fault${f.level === 'wrong' ? '.bad' : ''}`, { title: `${f.says}.` }, h('button.what', { type: 'button', onclick: () => on.say(f) }, h('b', null, name || WORDS[f.kind] || 'Look at this'), where && h('small', null, where)), f.mend && h('button', { type: 'button', title: `${f.mend.says}.`, onclick: () => on.mend(k) }, 'Mend'));
        row.addEventListener('mouseenter', () => on.mark(f.refs));
        row.addEventListener('mouseleave', () => on.mark([]));
        box.append(row);
    });
}
