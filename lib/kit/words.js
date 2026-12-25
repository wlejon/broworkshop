// words.js — a box that takes a sentence, as a quick way beside the page's own
// controls. While it has the focus it shows what can be said, which goes on
// narrowing as one types; the page itself needs no list of examples.
//
//     const box = wordsBox('#words', { suggest: ['make it hold 40 kg', ['A new part', 'a shelf bracket for 20 kg']], run: (text) => ... });
//     box.suggest = [...];        // others, when something else is open
//     box.text = '';              // what is in it
//
// A suggestion is a sentence that is done at once, or [what it does, sentence],
// or [what it does, an example, how it begins]: its beginning is put in the box
// to be finished.
// `run` may give a promise; the box is emptied when it did not throw. A sentence
// that is refused stays, chosen whole: typing replaces it.
// Styles: float.css.

import { $, h } from './dom.js';
import { placeNear } from './float.js';

export function wordsBox(input, { suggest = [], run, most = 7 }) {
    input = $(input);
    let list = suggest, shown = [], at = -1, box = null, was = [];
    const plain = (s) => s.toLowerCase();
    const close = () => { box?.remove(); box = null; at = -1; };
    const mark = (i) => {
        at = i < 0 ? -1 : i % shown.length;
        shown.forEach((s, k) => { s.el.classList.toggle('on', k === at); s.el.setAttribute('aria-selected', String(k === at)); });
    };
    const open = () => {
        close();
        const typed = plain(input.value.trim()), words = typed.split(/\s+/).filter(Boolean);
        const all = [...was.map((s) => ['', s]), ...list.map((s) => (Array.isArray(s) ? s : ['', s]))];
        shown = all.filter(([what, s], i) => all.findIndex((o) => o[1] === s) === i && plain(s) !== typed && words.every((w) => plain(`${what} ${s}`).includes(w))).slice(0, most).map(([what, text, begins]) => ({ text, what, begins }));
        if (!shown.length) return;
        box = h('div.k-words', { role: 'listbox' }, shown.map((s) => (s.el = h('div.row', { role: 'option', onclick: () => pick(s) }, h('span', null, s.text), s.what && h('small', null, s.what)))));
        box.addEventListener('mousedown', (e) => e.preventDefault());
        document.body.append(box);
        const r = input.getBoundingClientRect();
        box.style.minWidth = `${Math.round(r.width)}px`;
        placeNear(box, r, { below: true, gap: 4, top: 4 });
    };
    const pick = (s) => { if (s.begins === undefined) return take(s.text); input.value = s.begins; input.focus(); open(); };
    async function take(text) {
        close();
        input.value = text;
        whole();
        // What is written meanwhile is the next sentence, and stays.
        try {
            await run(text);
            was = [text, ...was.filter((s) => s !== text)].slice(0, 2);
            if (input.value === text) input.value = '';
        } catch (_) { if (input.value === text) whole(); }   // told of by whoever ran it
    }
    // A sentence that was sent is chosen whole, so that the next one replaces it. A click would put the caret into
    // it: the first one does not, the second does, for who wants to mend it.
    let sent = false;
    const whole = () => { sent = true; input.select(); };
    input.addEventListener('mouseup', () => { if (sent && input.selectionStart === input.selectionEnd) input.select(); sent = false; });
    input.addEventListener('keydown', () => { sent = false; });
    input.setAttribute('autocomplete', 'off');
    input.addEventListener('focus', open);
    input.addEventListener('click', () => { if (!box) open(); });
    input.addEventListener('input', open);
    input.addEventListener('blur', close);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && box) mark(at + 1);
        else if (e.key === 'ArrowUp' && box) mark(at <= 0 ? shown.length - 1 : at - 1);
        else if (e.key === 'Escape') { if (box) close(); else input.blur(); }
        else if (e.key === 'Enter' && !e.shiftKey) { if (at >= 0) pick(shown[at]); else if (input.value.trim()) take(input.value.trim()); }
        else return;
        e.preventDefault();
        e.stopPropagation();
    });
    return {
        get text() { return input.value; }, set text(v) { input.value = v; },
        get suggest() { return list; }, set suggest(v) { list = v; if (box) open(); },
        take, close,
    };
}
