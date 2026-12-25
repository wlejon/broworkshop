// names.js: a field to choose something in by its name, with what is found listed under it.

import { h } from './dom.js';

/** All of a field's words are chosen when it is come to, by key or by click, so that typing replaces them. */
export function selectWhole(input) {
    let fresh = false;
    input.addEventListener('focus', () => { fresh = true; input.select(); });
    // A click puts the caret where it was made, after the focus.
    input.addEventListener('click', () => {
        if (fresh && input.selectionStart === input.selectionEnd) input.select();
        fresh = false;
    });
}

/**
 * Lists under `input` what `find(text)` has: [{ name, kind }], for '' what is
 * offered before anything is typed. `take(entry)` is told what was chosen by a
 * click, or by the arrows and Enter; `none(text)` what Enter was pressed on when
 * nothing has that name. `value` is what the field says again when it is left
 * without a choice; without one it keeps what was typed. The answer is the list,
 * to be put where it belongs.
 */
export function offerNames(input, { find, take, none = () => {}, value }) {
    const list = h('div.k-names', { role: 'listbox', 'aria-label': `Found for ${input.getAttribute('aria-label') || input.placeholder}`, hidden: true });
    let found = [], picked = -1;
    const choose = (entry) => { list.hidden = true; take(entry); };
    const rows = () => list.replaceChildren(...found.map((f, i) => h('div', { role: 'option', class: i === picked ? 'on' : '', onmousedown: (e) => { e.preventDefault(); choose(f); } }, h('span', null, f.name), h('small', null, f.kind || ''))));
    const look = (text) => {
        found = find(text);
        picked = text ? 0 : -1;
        rows();
        list.hidden = !found.length;
    };
    input.autocomplete = 'off';
    selectWhole(input);
    input.addEventListener('focus', () => look(''));
    input.addEventListener('input', () => look(input.value.trim()));
    input.addEventListener('blur', () => {
        list.hidden = true;
        if (value !== undefined) input.value = value;
    });
    input.addEventListener('keydown', (e) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key], text = input.value.trim();
        if (by && !list.hidden) {
            picked = Math.max(0, Math.min(found.length - 1, picked + by));
            rows();
        } else if (e.key === 'Enter') {
            if (picked < 0 && text === (value || '')) return;
            if (list.hidden) look(text);
            if (found[picked]) choose(found[picked]);
            else none(text);
        } else return;
        e.preventDefault();
    });
    return list;
}

/** Such a field, with its list. */
export function nameField({ id, title, value = '', placeholder, ...does }) {
    const input = h('input', { id, 'aria-label': title, placeholder, spellcheck: 'false' });
    input.value = value;
    return h('div.k-name', null, input, offerNames(input, { ...does, value }));
}
