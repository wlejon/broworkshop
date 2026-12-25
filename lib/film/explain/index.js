// index.js — films that explain: a text says what is said and what happens on the board at which word, and the voice drives the pictures.
//
//   const text = readExplainer(source);                            // read.js has the language
//   const takes = await recordScript(text.script, voice, { dir });
//   const { film, said, late, sounds, tracks } = explain(text, takes, { path: '/app/my/board.js', board });
//
// What comes is a film of lib/film with one drawing over its whole length, a voice and captions; music and sounds go in as in any
// film. `late` says which cues could not be kept because something was still moving, for the text to be loosened there.

import { addMedia, addTrack, place } from '../edit.js';
import { newFilm } from '../film.js';
import { captionNarration, layNarration } from '../narration.js';
import { timecode } from '../time.js';
import { boardOf } from './board.js';
import { readExplainer } from './read.js';

export { SHAPES, TONES, parseCommand, readExplainer } from './read.js';
export { BOARDS, boardOf, valuesOf } from './board.js';
export { apply, empty } from './state.js';
export { ROOM } from './place.js';
export { TIME, planOf } from './plan.js';

const DEFAULT = '/lib/film/explain/board.js', LEAD = 0.1, LEAST = 28, round = (x) => Math.round(x * 1000) / 1000;

/** What a clip of the board is given: { title, begins, acts, words }, times in seconds. `cues` and `words` are layNarration's. */
export function paramsOf({ title, acts }, { cues, words }, rate) {
    // A picture a little ahead of its word looks right.
    const timed = acts.map(({ cue, line, source, commands }) => ({ t: round(Math.max(0, cues[cue] / rate - LEAD)), line, source, commands }));
    return { title, begins: timed.length ? Math.min(...timed.map((a) => a.t)) : Infinity, acts: timed, words: words.map((w) => ({ t: round(w.from), text: w.text, line: w.line })) };
}

/**
 * A film from an explainer's text (or what readExplainer made of it) and its takes. `path` is the module that draws the board and `board`
 * what boardOf() made in it, when it has drawings or figures. Gives { film, said, plan, late, small, sounds, tracks: { board, voice, captions } }:
 * `sounds` are what is heard of the drawing (plan.js); `late` and `small`, lines of text, what comes after its word and what is
 * written smaller than 28 px of a picture 1080 high, on things and in figures.
 */
export function explain(text, takes, { path = DEFAULT, board = null, width = 1920, height = 1080, fps = 30, gap = 0.4, tail = 1.6, loudness = { target: -16, peak: -1 }, captions = {} } = {}) {
    if (typeof text === 'string') text = readExplainer(text);
    if (path !== DEFAULT && !board) throw new Error('explain: a board of your own is needed itself, and not only its path');
    const drawn = board || boardOf(), tracks = {};
    let film = newFilm({ title: text.title || 'Explained', width, height, fps, background: drawn.theme.ground, loudness }), media, said;
    [film, media] = addMedia(film, { kind: 'canvas', path, title: 'Board', width, height });
    [film, tracks.board] = addTrack(film, 'picture', { name: 'Board' });
    [film, tracks.voice] = addTrack(film, 'sound', { name: 'Narrator' });
    [film, said] = layNarration(film, tracks.voice, takes, { gap });
    const params = paramsOf(text, said, fps);
    // Without anything on the board the title stays; it is said so in JSON too.
    if (!Number.isFinite(params.begins)) params.begins = 1e6;
    const plan = drawn.plan(params), len = Math.max(said.end, Math.ceil(plan.ends * fps)) + Math.round(tail * fps);
    [film] = place(film, tracks.board, { media, name: text.title || 'Board', len, params }, { at: 0 });
    [film, tracks.captions] = captionNarration(film, said, { style: { colour: drawn.theme.ground, weight: 600, box: { colour: drawn.theme.ink, pad: 0.3, radius: 0.12 } }, ...captions });
    film = { ...film, markers: text.acts.filter((a) => a.cue[0] !== '~').map((a) => ({ at: said.cues[a.cue], name: a.cue })) };
    const late = plan.late.map((l) => `${timecode(film, Math.round(l.at * fps))} line ${l.source}: "${l.what.do}" begins ${l.by.toFixed(1)} s after its word`);
    const small = drawn.small(params, LEAST).map((q) => `${timecode(film, Math.round(q.at * fps))} "${q.text.replace(/\n/g, ' ')}" is ${Math.round(q.px)} px high, of ${LEAST}`);
    return { film, said, plan, late, small, sounds: plan.sounds, tracks };
}
