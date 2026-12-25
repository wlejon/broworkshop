// keys.js — how a key is written for the person who is to press it.

export const MAC = /mac/i.test(navigator.platform || '');

/** "Ctrl+Shift+S" as it stands on this computer's keys: on a Mac Ctrl is Command, and signs stand for the words. */
export function keyText(key, mac = MAC) {
    return mac ? key.replace('Ctrl', '\u2318').replace('Shift', '\u21e7').replace('Alt', '\u2325').replace(/\+(?=.)/g, '') : key;
}
