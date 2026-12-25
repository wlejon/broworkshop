// compose.js — a film of what recordTour recorded: the window with keys on its size and place, what is drawn over it, the voice,
// the captions and the app's own sound, each on a track of its own, to be changed in the editor as any film.

import { captionNarration, duckUnder } from '../narration.js';
import { addMedia, addTrack, place } from '../edit.js';
import { newFilm } from '../film.js';
import { timecode } from '../time.js';
import { clipOf, stageOf } from './view.js';

export const THEME = { ground: '#ece6da', ink: '#22262e', edge: 'rgba(34,38,46,0.35)', accent: '#d8482a', onAccent: '#ffffff' };

/**
 * A film from a tour's text, its takes and the recorder's log: { film, said, late, tracks }. `theme` changes THEME, `opening` is as
 * it was for recordTour, `loudness` as a film's. `late` says in words which cues came more than a second after their word.
 */
export function tourFilm(text, takes, log, { theme = {}, opening = 1.9, loudness = { target: -16, peak: -1 }, captions = {} } = {}) {
    const { fps, film: [width, height], size, frames } = log, look = { ...THEME, ...theme }, stage = stageOf(size, [width, height]), tracks = {}, said = { clips: [], words: [], cues: {}, end: 0 };
    let film = newFilm({ title: text.title || 'A tour', width, height, fps, background: look.ground, loudness }), media, id;
    [film, tracks.window] = addTrack(film, 'picture', { name: 'The app' });
    [film, media] = addMedia(film, { kind: 'video', path: log.picture, duration: frames / fps, width: log.width, height: log.height, fps, sound: false, title: 'The app\'s window' });
    [film] = place(film, tracks.window, { media, len: frames, ...clipOf(stage, log.turns) }, { at: 0 });

    [film, tracks.pointer] = addTrack(film, 'picture', { name: 'Pointer' });
    [film, media] = addMedia(film, { kind: 'canvas', path: '/lib/film/tour/overlay.js', width, height, title: 'Pointer and marks', alpha: true });
    const { start, moves, shapes, presses, turns, marks, keyed, waits } = log;
    [film] = place(film, tracks.pointer, { media, len: frames, params: { stage, theme: look, title: text.title, opening: Math.round(opening * fps), frames, fps, start, moves, shapes, presses, turns, marks, keyed, waits } }, { at: 0 });

    [film, tracks.voice] = addTrack(film, 'sound', { name: 'Narrator' });
    takes.forEach((take, line) => {
        const at = log.lines[line];
        [film, media] = addMedia(film, { kind: 'sound', path: take.path, duration: take.duration, title: take.text.slice(0, 60) });
        [film, id] = place(film, tracks.voice, { media }, { at });
        said.clips.push(id);
        for (const w of take.words) said.words.push({ from: at / fps + w.from, to: at / fps + w.to, text: w.text, line });
        for (const [name, s] of Object.entries(take.cues)) said.cues[name] = at + Math.round(s * fps);
        said.end = at + Math.ceil(take.duration * fps);
    });
    if (log.sound) {
        [film, tracks.app] = addTrack(film, 'sound', { name: 'The app\'s sound' });
        [film, media] = addMedia(film, { kind: 'sound', path: log.sound, duration: frames / fps, title: 'The app\'s sound' });
        [film] = place(film, tracks.app, { media, len: frames }, { at: 0 });
        // Heard as it is, and lower while someone speaks.
        film = duckUnder(film, tracks.app, tracks.voice, { by: 7 });
    }
    [film, tracks.captions] = captionNarration(film, said, { style: { colour: look.ink, weight: 600, size: 0.034, lineHeight: 1.25, box: null, margin: 0.018 }, ...captions });
    film = { ...film, markers: text.acts.filter((a) => a.cue[0] !== '~').map((a) => ({ at: said.cues[a.cue], name: a.cue })) };
    return { film, said, tracks, late: log.late.map((l) => `${timecode(film, said.cues[l.cue])} line ${l.source}: [${l.cue}] comes ${l.by.toFixed(1)} s after its word, for what was done before it took longer`) };
}
