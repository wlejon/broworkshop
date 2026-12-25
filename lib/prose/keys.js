// keys.js — which keys run which command. A key is written "Ctrl+Shift+7"; Ctrl
// is Command on a Mac. An entry is the command's name and its arguments.

const MAC = /mac/i.test(navigator.platform || '');

export const KEYS = {
    'Ctrl+B': ['strong'],
    'Ctrl+I': ['em'],
    'Ctrl+U': ['underline'],
    'Ctrl+Shift+X': ['strike'],
    'Ctrl+E': ['code'],
    'Ctrl+.': ['sup'],
    'Ctrl+Shift+.': ['sub'],
    'Ctrl+Shift+H': ['highlight'],
    'Ctrl+\\': ['clearMarks'],
    'Ctrl+Alt+0': ['paragraph'],
    'Ctrl+Alt+1': ['heading', 1],
    'Ctrl+Alt+2': ['heading', 2],
    'Ctrl+Alt+3': ['heading', 3],
    'Ctrl+Alt+4': ['heading', 4],
    'Ctrl+Shift+7': ['numbers'],
    'Ctrl+Shift+8': ['bullets'],
    'Ctrl+Shift+9': ['tasks'],
    'Ctrl+Shift+Q': ['quote'],
    'Ctrl+Shift+L': ['align', 'left'],
    'Ctrl+Shift+E': ['align', 'center'],
    'Ctrl+Shift+R': ['align', 'right'],
    'Ctrl+Shift+J': ['align', 'justify'],
    'Ctrl+]': ['indent'],
    'Ctrl+[': ['outdent'],
    'Alt+ArrowUp': ['moveUp'],
    'Alt+ArrowDown': ['moveDown'],
    'Ctrl+Enter': ['pageBreak'],
    'Ctrl+Shift+ArrowUp': ['selectParent'],
};

/** The name of the key pressed: by what it says, or by where it is when Shift or Alt change that. */
export function keyName(e) {
    let { key } = e;
    const place = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '') || /^Key([A-Z])$/.exec(e.code || '');
    if (key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta') return '';
    // AltGr writes letters, though it looks like Ctrl+Alt.
    if (e.getModifierState && e.getModifierState('AltGraph')) return key;
    if (place && (e.altKey || e.shiftKey || !/^[a-z\d]$/i.test(key))) [, key] = place;
    else if (e.shiftKey && { '>': 1, ':': 1 }[key]) key = '.';
    else if (key.length === 1) key = key.toUpperCase();
    const ctrl = MAC ? e.metaKey : e.ctrlKey;
    return `${ctrl ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${key}`;
}

/** The key for a command as people write it, or ''. */
export function keyFor(command, ...args) {
    for (const k in KEYS) if (KEYS[k][0] === command && KEYS[k].slice(1).every((a, i) => a === args[i]) && KEYS[k].length - 1 === args.length) return MAC ? k.replace('Ctrl', '\u2318').replace('Shift', '\u21e7').replace('Alt', '\u2325').replace(/\+(?=.)/g, '') : k;
    return '';
}

/** Whether the word key (Ctrl, or Option on a Mac) is down, and whether the command key is. */
export const byWord = (e) => (MAC ? e.altKey : e.ctrlKey);
export const byCommand = (e) => (MAC ? e.metaKey : e.ctrlKey);
