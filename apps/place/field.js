// field.js: a field to type a place in, by the names that are on the map.

import { h } from '/lib/kit/dom.js';
import { capital } from '/lib/place/words.js';
import { placeIn } from './ask.js';

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** The names of a place that hold some words, those that begin with them first: [{ name, kind }]. */
export function namesIn(here, text, most = 7) {
    const words = plain(text.trim()), all = here.names || (here.names = [
        ...[...new Set([...here.things, ...here.buildings].map((t) => t.name).filter(Boolean))].map((name) => ({ name, kind: '' })),
        ...here.byStreet(here.ways.pieces).map((e) => ({ name: e.name, kind: 'Street' })),
    ]);
    if (!words) return all.slice(0, most);
    const rank = (n) => (plain(n.name).startsWith(words) ? 0 : ` ${plain(n.name)}`.includes(` ${words}`) ? 1 : plain(n.name).includes(words) ? 2 : 3);
    return all.map((n) => [rank(n), n]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).slice(0, most).map(([, n]) => n);
}

/** `value` is what it says now, `take(at)` is told what was chosen. `app` has the desk, and `note` for what is not there. */
export function placeField(app, { id, title, value, placeholder, take }) {
    const input = h('input', { id, 'aria-label': title, placeholder, spellcheck: 'false', autocomplete: 'off' }), list = h('div.names', { role: 'listbox', 'aria-label': `Places for ${title}`, hidden: true });
    let found = [], picked = 0, fresh = false;
    input.value = value || '';
    const choose = (name) => {
        const { here, marks } = app.desk;
        try {
            const { at } = placeIn(name, { here, marks });
            list.hidden = true;
            take(at);
        } catch { app.note(`Nothing here is called “${name}”`, 'bad'); }
    };
    const rows = () => list.replaceChildren(...found.map((f, i) => h('div', { role: 'option', class: i === picked ? 'on' : '', onmousedown: (e) => { e.preventDefault(); choose(f.name); } }, capital(f.name), h('small', null, f.kind))));
    const look = (text) => {
        found = namesIn(app.desk.here, text);
        picked = text ? 0 : -1;
        rows();
        list.hidden = !found.length;
    };
    // The first click chooses all that is in it, so that typing replaces it.
    input.addEventListener('focus', () => { fresh = true; input.select(); look(''); });
    input.addEventListener('click', () => { if (fresh && input.selectionStart === input.selectionEnd) input.select(); fresh = false; });
    input.addEventListener('input', () => look(input.value));
    input.addEventListener('blur', () => { list.hidden = true; input.value = value || ''; });
    input.addEventListener('keydown', (e) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (by && found.length) {
            picked = Math.max(0, Math.min(found.length - 1, picked + by));
            rows();
        } else if (e.key === 'Enter') {
            if (picked < 0 && input.value === (value || '')) return;
            choose(!list.hidden && found[picked] ? found[picked].name : input.value.trim());
        } else return;
        e.preventDefault();
    });
    return h('div.field', null, input, list);
}
