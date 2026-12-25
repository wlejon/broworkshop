// explaining.js — what the films of lib/film/explain have in common here: the board, the voice, the pencil and a tune.
//
//   makeExplainer('hashmap', { source, path, board, music, voice, claims });
//
// `music({ seconds, marks })` gives a buffer, `marks` being the seconds of the cues; `claims()` throws when a number that is said is wrong.
// What comes out, and what the words after -- do, is said in making.js.

import { addMedia, addTrack, duckUnder, filmLength, place, probeMedia, setLeave } from '/lib/film/index.js';
import { explain, readExplainer } from '/lib/film/explain/index.js';
import { kept, make } from './making.js';
import { pencil } from './pencil/music.js';

export function makeExplainer(name, { source, path, board, music, voice, claims }) {
    const text = readExplainer(source);
    make(name, {
        script: text.script, voice,
        async build(takes, out) {
            if (claims) claims();
            let { film, said, late, small, sounds, tracks } = explain(text, takes, { path, board }), song, heard, songs, effects;
            for (const l of late) console.log(`late: ${l}`);
            for (const l of small) console.log(`small: ${l}`);
            const total = filmLength(film), seconds = total / film.fps, marks = Object.fromEntries(Object.entries(said.cues).map(([k, f]) => [k, f / film.fps]));
            const tune = await kept(out, 'music', music, { seconds, marks }, [name, 'lean']), drawn = await kept(out, 'pencil', pencil, { seconds, list: sounds }, ['pencil', 'lean']);
            [film, songs] = addTrack(film, 'sound', { name: 'Music', gain: -9 });
            [film, effects] = addTrack(film, 'sound', { name: 'Pencil', gain: -13 });
            [film, song] = addMedia(film, { ...probeMedia(tune), title: 'Music' });
            [film, heard] = addMedia(film, { ...probeMedia(drawn), title: 'Pencil' });
            [film] = place(film, songs, { media: song, len: total, fadeOut: 20 }, { at: 0 });
            [film] = place(film, effects, { media: heard, len: total }, { at: 0 });
            film = duckUnder(film, songs, tracks.voice, { by: 9 });
            const clips = film.tracks.find((t) => t.id === tracks.board).clips;
            return setLeave(film, clips[clips.length - 1].id, { kind: 'dissolve', len: 18 });
        },
    });
}
