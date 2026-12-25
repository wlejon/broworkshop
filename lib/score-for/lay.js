// lay.js — a cue put into its film.

import { addMedia, addTrack, place } from '/lib/film/edit.js';
import { filmLength } from '/lib/film/film.js';
import { probeMedia } from '/lib/film/media.js';
import { duckUnder } from '/lib/film/narration.js';
import { rateOf } from '/lib/film/time.js';

/**
 * A mixed cue on a sound track of its own, from the film's first frame: [film, trackId].
 * `sound` is the path of its file, or media as `probeMedia` gives it. `voices` are the
 * names or ids of tracks it gives way to, by `by` decibels: less than for music that was
 * not written to be spoken over.
 */
export function layCue(film, sound, options) {
    const o = Object.assign({ name: 'Music', gain: 0, voices: [], by: 5, fadeOut: 0 }, options), media = typeof sound === 'string' ? probeMedia(sound) : sound;
    if (!media || media.kind !== 'sound') throw new TypeError(`lib/score-for: '${typeof sound === 'string' ? sound : media && media.path}' is no sound`);
    const voices = [].concat(o.voices).map((v) => { const t = film.tracks.find((x) => x.id === v || x.name === v); if (!t) throw new RangeError(`lib/score-for: the film has no track '${v}'`); return t.id; });
    let out, track, id;
    [out, track] = addTrack(film, 'sound', { name: o.name, gain: o.gain });
    [out, id] = addMedia(out, Object.assign({ title: o.name }, media));
    [out] = place(out, track, { media: id, len: Math.min(filmLength(film), Math.floor(media.duration * rateOf(film) + 1e-6)), fadeOut: o.fadeOut }, { at: 0 });
    return [voices.length ? duckUnder(out, track, voices, { by: o.by }) : out, track];
}
