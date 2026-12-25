// widgets.js — what the menus have besides rows: a grid for a new table, and a
// dialog to find one of many things in.

import { h } from '/lib/kit/dom.js';

/** A grid to choose how many rows and columns a table has. */
export function tablePicker(pick) {
    const says = h('span', null, 'Table'), cells = h('div.cells');
    for (let y = 1; y <= 6; y++) for (let x = 1; x <= 8; x++) cells.append(h('i', { dataset: { pick: '', x, y } }));
    const at = (e) => (e.target.dataset.x ? [Number(e.target.dataset.y), Number(e.target.dataset.x)] : null);
    cells.addEventListener('mousemove', (e) => {
        const to = at(e);
        if (!to) return;
        for (const c of cells.children) c.classList.toggle('on', Number(c.dataset.y) <= to[0] && Number(c.dataset.x) <= to[1]);
        says.textContent = `${to[1]} by ${to[0]}`;
    });
    cells.addEventListener('click', (e) => { if (at(e)) pick(...at(e)); });
    return h('div.grid', null, says, cells);
}

const MOST = 200;       // rows shown at once; more words find the rest

/**
 * A dialog to find one thing in. `find(query)` gives `[{ value, title, sub }]`,
 * `none` is said when that is empty, and `extra` are buttons, `{ value, title }`.
 * Resolves to the value chosen, or null.
 */
export function choose(title, { find, extra = [], hint = 'Find', none = 'Nothing has these words' }) {
    return new Promise((resolve) => {
        const back = document.activeElement, field = h('input', { type: 'text', placeholder: hint, 'aria-label': hint }), list = h('div.list', { role: 'listbox' });
        let found = [], at = 0;
        const end = (value) => {
            box.remove();
            back?.focus?.();
            resolve(value);
        };
        const mark = (i) => {
            if (!found.length) return;
            at = Math.max(0, Math.min(found.length - 1, i));
            [...list.children].forEach((r, k) => r.classList.toggle('on', k === at));
            const row = list.children[at];
            if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
            else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
        };
        const look = () => {
            found = find(field.value).slice(0, MOST);
            list.replaceChildren(...(found.length ? found.map((f) => h('div.item', { role: 'option', onclick: () => end(f.value) }, h('span', null, f.title), h('span.sub', null, f.sub || ''))) : [h('div.none', null, none)]));
            mark(0);
        };
        const box = h('div#dialog', null, h('form.choose', { onsubmit: (e) => e.preventDefault() }, h('h2', null, title), field, list,
            h('div.acts', null, extra.map((x) => h('button', { type: 'button', onclick: () => end(x.value) }, x.title)), h('span.room'), h('button', { type: 'button', onclick: () => end(null) }, 'Cancel'))));
        field.addEventListener('input', look);
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') end(null);
            else if (e.key === 'ArrowDown') mark(at + 1);
            else if (e.key === 'ArrowUp') mark(at - 1);
            else if (e.key === 'Enter' && e.target === field) { if (found.length) end(found[at].value); } else return;
            e.preventDefault();
            e.stopPropagation();
        });
        document.body.append(box);
        look();
        field.focus();
    });
}
