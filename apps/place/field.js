// field.js: a field to type a place in, by the names that are on the map.

import { nameField } from '/lib/kit/names.js';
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
export function placeField(app, { take, ...field }) {
    // What is typed can also be a spot in words that is on no list.
    const go = (words) => {
        const { here, marks } = app.desk;
        let at;
        try { ({ at } = placeIn(words, { here, marks })); } catch { return app.note(`Nothing here is called “${words}”`, 'bad'); }
        take(at);
    };
    return nameField({ ...field, find: (text) => namesIn(app.desk.here, text).map((n) => ({ name: capital(n.name), kind: n.kind, words: n.name })), take: (f) => go(f.words), none: go });
}
