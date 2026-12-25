// get.js: the dialog that gets a place from OpenStreetMap: by a name, which one of its servers
// finds, or by coordinates or a map's address, which need no asking. Nothing is sent before
// a button is pressed, and the dialog says what goes where.

import { clear, h } from '/lib/kit/dom.js';
import { addressFor, found, placeFrom } from './open.js';

let last = { text: '', metres: '1600' };     // so that it can be tried again

/** Gives { at, metres, name } or null. */
export function askWhere() {
    return new Promise((resolve) => {
        const back = document.activeElement, where = h('input', { id: 'where', placeholder: 'Town, street or 59.913, 10.739', 'aria-label': 'Town, street or coordinates', spellcheck: 'false', autocomplete: 'off' });
        const wide = h('select', { id: 'wide', 'aria-label': 'How wide' }, [[1000, '1 km'], [1600, '1.6 km'], [2600, '2.6 km']].map(([v, words]) => h('option', { value: String(v) }, words)));
        const goes = h('p.goes'), says = h('span.says', { role: 'alert' }), list = h('div.places'), go = h('button.main', { type: 'submit' }, 'Find');
        wide.value = last.metres;
        where.value = last.text;
        const el = h('form.get', { autocomplete: 'off' }, h('h2', null, 'Get a place from OpenStreetMap'), h('label', { for: 'where' }, 'Where'), where, h('label', { for: 'wide' }, 'How wide'), wide, list, goes, h('div.acts', null, says, h('button', { type: 'button', onclick: () => end(null) }, 'Cancel'), go));
        const box = h('div#dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Get a place from OpenStreetMap' }, el);
        function end(v) { box.remove(); if (back && back.focus) back.focus(); resolve(v); }
        const at = () => { try { return placeFrom(where.value); } catch { return null; } };
        const say = () => {
            const p = at();
            go.textContent = p ? 'Get it' : 'Find';
            goes.textContent = p ? `Asks ${new URL(addressFor(p, Number(wide.value))).host} for the map there.` : 'Asks nominatim.openstreetmap.org where that is.';
        };
        where.addEventListener('input', () => { clear(list); says.textContent = ''; say(); });
        wide.addEventListener('change', say);
        el.addEventListener('submit', async (e) => {
            e.preventDefault();
            const text = where.value.trim(), p = at();
            if (!text) return;
            last = { text, metres: wide.value };
            if (p) return end({ at: p, metres: Number(wide.value), name: '' });
            says.textContent = '';
            go.disabled = true;
            go.textContent = 'Asking…';
            try {
                const some = await found(text);
                clear(list).append(...some.map((f) => h('button', { type: 'button', title: f.all, onclick: () => end({ at: f.at, metres: Number(wide.value), name: f.name }) }, f.name, h('small', null, f.rest))));
                if (some.length) goes.textContent = 'The one you choose is then asked of overpass-api.de.';
                else says.textContent = `Nothing is called “${text}”`;
            } catch (x) { says.textContent = x.message; }
            go.disabled = false;
            go.textContent = 'Find';
        });
        box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(null); } });
        document.body.append(box);
        say();
        where.focus();
        where.select();
    });
}
