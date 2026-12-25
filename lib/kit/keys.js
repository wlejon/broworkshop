// keys.js — how a key is written for the person who is to press it.
//
//     keyText('Ctrl+Shift+S')      // as it stands on this computer's keys
//
// Pages write "Undo (Ctrl+Z)" in their tips; with dom.js on the page a Mac shows those its own way too.

export const MAC = /mac/i.test(navigator.platform || '');

const SIGNS = { Ctrl: '\u2318', Shift: '\u21e7', Alt: '\u2325' };

/** A key, or a text with keys in it: on a Mac Ctrl is Command, and signs stand for the words. */
export function keyText(text, mac = MAC) {
    return mac ? text.replace(/(?:\b(?:Ctrl|Shift|Alt)\+)+(?=\S)/g, (keys) => keys.replace(/(\w+)\+/g, (_, k) => SIGNS[k])) : text;
}

/** Has the tips under `root` say the keys of a Mac, each as the pointer comes to it, so that one written later is right too. */
export function keyTips(root, mac = MAC) {
    if (!mac) return;
    root.addEventListener('mouseover', (e) => {
        const el = e.target.closest?.('[title]');
        if (!el) return;
        const was = el.getAttribute('title'), now = keyText(was, mac);
        if (now !== was) el.setAttribute('title', now);
    }, true);
}
if (globalThis.document) keyTips(document);
