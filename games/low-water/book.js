// book.js — one's own book of things done (feats.js), kept on this computer: how often each, the note when one is new, and the page to look through.
import { FEATS, PAGES } from './feats.js';

/** @param {Record<string, number>} kept how often each was done, by number @param {() => void} save */
export function createBook(kept, save) {
    const page = document.getElementById('book'), note = document.getElementById('note'), queue = []; let noted = new Set(), fresh = [], until = 0;
    const make = (tag, text, cls = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
    return {
        get count() { return Object.keys(kept).length; },
        of: FEATS.length,
        /** Tonight's, so far: { name, fresh }. */
        get tonight() { return [...noted].map((i) => ({ name: FEATS[i][1], how: FEATS[i][2], fresh: fresh.includes(i) })); },
        begin() { noted = new Set(); fresh = []; },
        /** The night is over: its page says the rest. */
        hush() { queue.length = 0; note.hidden = true; },
        /** `done`: what the night has of this seat. */
        follow(done, now, onnew) {
            let any = false; for (const i of done) if (!noted.has(i)) { noted.add(i); if (!kept[i]) { fresh.push(i); queue.push(i); } kept[i] = (kept[i] ?? 0) + 1; any = true; } if (any) save();
            if (now > until && !note.hidden) note.hidden = true; if (now > until && queue.length) { note.textContent = `★ ${FEATS[queue.shift()][1]}: new in your book`; note.hidden = false; until = now + 4000; onnew(); }
        },
        open() {
            page.querySelector('div').replaceChildren(...PAGES.map((name, p) => { const part = make('section'); part.append(make('h3', name), ...FEATS.map((f, i) => [f, i]).filter(([f]) => f[0] === p).map(([f, i]) => { const e = make('p', '', kept[i] ? 'done' : ''), times = kept[i] > 1 ? `  ×${kept[i]}` : ''; e.append(make('b', `${kept[i] ? '★' : '☆'} ${f[1]}${times}`), make('span', f[2])); return e; })); return part; }));
            page.querySelector('h2').textContent = `Your book: ${Object.keys(kept).length} of ${FEATS.length}`; page.hidden = false; page.querySelector('button').focus();
        },
    };
}
