// keys.js — how a key is written for the person who is to press it.
//
//     keyText('Ctrl+Shift+S')      // as it stands on this computer's keys
//
// Pages write "Undo (Ctrl+Z)" in their tips; with dom.js on the page a Mac shows those its own way too.

export const MAC = /mac/i.test(navigator.platform || '');

/** In the order a Mac writes them. */
const SIGNS = [['Alt', '\u2325'], ['Shift', '\u21e7'], ['Ctrl', '\u2318']];

/**
 * A key, or a text with keys in it: on a Mac Ctrl is Command, and signs stand for the words.
 * Command and ` is the system's own there (an app's next window), so that one stays on Control.
 */
export function keyText(text, mac = MAC) {
    if (!mac) return text;
    return text.replace(/\bCtrl\+`/g, '\u2303`').replace(/(?:\b(?:Ctrl|Shift|Alt)\+)+(?=\S)/g, (keys) => SIGNS.filter(([k]) => keys.includes(k)).map(([, sign]) => sign).join(''));
}

/** Has the tips in `root` say the keys of a Mac: those there now, and any written later. */
export function keyTips(root, mac = MAC) {
    if (!mac) return;
    const say = (el) => { const was = el.getAttribute('title'), now = was && keyText(was, mac); if (now !== was) el.setAttribute('title', now); };
    const all = (el) => { if (el.hasAttribute?.('title')) say(el); el.querySelectorAll?.('[title]').forEach(say); };
    all(root);
    new MutationObserver((list) => { for (const m of list) if (m.type === 'attributes') say(m.target); else m.addedNodes.forEach(all); })
        .observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
}
if (globalThis.document) keyTips(document);
