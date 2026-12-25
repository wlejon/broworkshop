// lib/kit/start.js: what an app shows before anything is open: what to begin, the files opened
// last, and examples to look at. Style: float.css.
//
//   const recent = recentFiles('books');               // recent.add(path) when one is opened or saved
//   startScreen('#start', {
//       begin: [['New books', fresh], ['Open…', open]],   // the first is the main one
//       recent: recent.files, open: (path) => load(path),
//       examples: [['Rowing club', () => sample('club')]],
//   });

import { clear, h } from './dom.js';
import { prefStore } from './prefs.js';

/** The files an app opened last, newest first; one that is gone is not listed. */
export function recentFiles(app, most = 6) {
    const fs = require('fs'), path = require('path'), prefs = prefStore(`${app}.recent`, { files: [] });
    return {
        get files() { return prefs.data.files.filter((f) => fs.existsSync(f)).slice(0, most); },
        add(file) { const f = path.resolve(file); prefs.set({ files: [f, ...prefs.data.files.filter((x) => x !== f)].slice(0, 12) }); },
        prefs,
    };
}

export function startScreen(target, { begin = [], recent = [], open = null, examples = [] }) {
    const box = typeof target === 'string' ? document.querySelector(target) : target, { basename, dirname } = require('path');
    const button = (name, text, run, title) => h(`button${name}`, { type: 'button', onclick: () => run(), title }, text);
    // Two files of one name are told apart by their folders.
    const names = recent.map((f) => basename(f)), called = (f, i) => (names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : `${names[i]} (${basename(dirname(f))})`);
    clear(box).append(
        h('div.begin', null, ...begin.map(([text, run], i) => button(i ? '' : '.main', text, run))),
        ...(recent.length ? [h('h3', null, 'Recent'), h('div.recent', null, ...recent.map((f, i) => button('', called(f, i), () => open(f), f)))] : []),
        ...(examples.length ? [h('h3', null, 'Examples'), h('div.examples', null, ...examples.map(([text, run]) => button('', text, run)))] : []),
    );
    box.classList.add('k-start');
    return box;
}
