// index.js — moving drawings that a film has as data: each is a module with draw(), painted from
// the clip's time and `params` alone, on nothing (`params.ground` gives it a colour behind).
//
//   let count;
//   [film, count] = addMotion(film, 'counter');
//   [film] = place(film, track, { media: count, len: 90, params: { value: { keys: [{ t: 0, v: 0, e: 'outCubic' }, { t: 60, v: 253 }] } } });
//
// What each takes is said at the head of its file. All have `box`, [x, y, width, height] in parts of the picture.

import { addMedia } from '../edit.js';

export const MOTIONS = {
    type: 'Moving type', counter: 'Counter', equation: 'Equation', code: 'Code', diagram: 'Diagram', map: 'Map',
};

/** With one of MOTIONS as media, as large as the film: [film, id]. */
export function addMotion(film, kind) {
    if (!MOTIONS[kind]) throw new Error(`film: there is no moving ${kind}; there are ${Object.keys(MOTIONS).join(', ')}`);
    return addMedia(film, { kind: 'canvas', path: `/lib/film/motion/${kind}.js`, title: MOTIONS[kind], width: film.width, height: film.height, alpha: true });
}

/**
 * The words of a narration's lines (layNarration's `said`) for moving type: [{ text, at }], `at` in
 * seconds from frame `from` of the film, where the clip begins. `rate` is the film's frames a second.
 */
export function wordsSaid(said, lines, { from, rate }) {
    const want = new Set([].concat(lines));
    return said.words.filter((w) => want.has(w.line)).map((w) => ({ text: w.text, at: w.from - from / rate }));
}
