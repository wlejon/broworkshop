// The film as data, and what can be done to it. Times are in frames.
//
//   film  { title, fps, width, height, media: [...], tracks: [...] }
//   media { id, name, path, kind: 'v' | 'a', length (frames) }
//   track { id, kind: 'v' | 'a', name, hue, mute, solo, gain, clips: [...] }   video: later ones lie on top
//   clip  { id, media, start, in, len, gain, fadeIn, fadeOut,
//           box: [x, y, w, h] of the picture, from: a box it comes from in `ease` frames,
//           look: [x, y, zoom] what is seen of the source, 0.5 0.5 1 the middle, whole }
//
// Every change makes a new film and leaves the old one as it was, so an undo is the film before.

let last = 0;
export const newId = () => `c${Date.now().toString(36)}${(last++).toString(36)}`;
export const end = (c) => c.start + c.len;
export const lengthOf = (film) => Math.max(0, ...film.tracks.flatMap((t) => t.clips.map(end)));
export const mediaOf = (film, c) => film.media.find((m) => m.id === c.media);
export const trackOf = (film, id) => film.tracks.find((t) => t.clips.some((c) => c.id === id));
export const clipOf = (film, id) => trackOf(film, id)?.clips.find((c) => c.id === id);
/** The clip of a track at a frame. */
export const at = (track, f) => track.clips.find((c) => c.start <= f && f < end(c));

const sorted = (clips) => clips.sort((a, b) => a.start - b.start);
const withTracks = (film, fn) => ({ ...film, tracks: film.tracks.map((t) => { const clips = fn(t.clips, t); return clips === t.clips ? t : { ...t, clips: sorted(clips) }; }) });
export const setTrack = (film, id, v) => ({ ...film, tracks: film.tracks.map((t) => t.id === id ? { ...t, ...v } : t) });
export const setClips = (film, ids, v) => withTracks(film, (clips) => clips.some((c) => ids.has(c.id)) ? clips.map((c) => ids.has(c.id) ? { ...c, ...(typeof v === 'function' ? v(c) : v) } : c) : clips);

const cut = (c, from, to) => ({ ...c, id: from === c.start ? c.id : newId(), start: from, in: c.in + from - c.start, len: to - from,
    fadeIn: from === c.start ? Math.min(c.fadeIn ?? 0, to - from) : 0, fadeOut: to === end(c) ? Math.min(c.fadeOut ?? 0, to - from) : 0,
    ...(from === c.start ? {} : { from: undefined }) });

/** Room made on a track for [from, to): what lies there is trimmed, cut in two or gone. */
function clear(clips, from, to, keep) {
    return clips.flatMap((c) => {
        if (keep?.has(c.id) || end(c) <= from || c.start >= to) return [c];
        const out = []; if (c.start < from) out.push(cut(c, c.start, from)); if (end(c) > to) out.push(cut(c, to, end(c)));
        return out;
    });
}

/** Lays clips on tracks: [{ track, clip }], over what was there. */
export function lay(film, put) {
    const ids = new Set(put.map((p) => p.clip.id));
    return withTracks(film, (clips, t) => {
        const mine = put.filter((p) => p.track === t.id).map((p) => p.clip);
        if (!mine.length && !clips.some((c) => ids.has(c.id))) return clips;
        let rest = clips.filter((c) => !ids.has(c.id));
        for (const c of mine) rest = clear(rest, c.start, end(c));
        return [...rest, ...mine];
    });
}

/** Moves clips by frames and, of one kind, by tracks. Stays on the film's tracks and after its start. */
export function move(film, ids, frames, down = 0) {
    const held = film.tracks.flatMap((t, i) => t.clips.filter((c) => ids.has(c.id)).map((c) => ({ c, i, kind: t.kind })));
    if (!held.length) return film;
    frames = Math.max(frames, -Math.min(...held.map((h) => h.c.start)));
    if (held.some((h) => film.tracks[h.i + down]?.kind !== h.kind)) down = 0;
    if (!frames && !down) return film;
    return lay(film, held.map((h) => ({ track: film.tracks[h.i + down].id, clip: { ...h.c, start: h.c.start + frames } })));
}

/** Moves a clip's beginning or end, as far as its source and one frame allow, over its neighbours. */
export function trim(film, id, side, frames) {
    const t = trackOf(film, id), c = clipOf(film, id), m = mediaOf(film, c);
    if (side === 'start') {
        const by = Math.min(c.len - 1, Math.max(frames, -c.in, -c.start));
        return by ? lay(film, [{ track: t.id, clip: { ...c, start: c.start + by, in: c.in + by, len: c.len - by } }]) : film;
    }
    const len = Math.max(1, Math.min(c.len + frames, m.length - c.in));
    return len === c.len ? film : lay(film, [{ track: t.id, clip: { ...c, len } }]);
}

/** Cuts clips in two at a frame: those named, or with none named all there. */
export const split = (film, f, ids) => withTracks(film, (clips) => clips.some((c) => c.start < f && f < end(c) && (!ids?.size || ids.has(c.id)))
    ? clips.flatMap((c) => c.start < f && f < end(c) && (!ids?.size || ids.has(c.id)) ? [cut(c, c.start, f), cut(c, f, end(c))] : [c]) : clips);

/** Takes clips out; with `close`, what comes after on every track moves up by the time they took. */
export function remove(film, ids, close) {
    const gone = film.tracks.flatMap((t) => t.clips.filter((c) => ids.has(c.id)));
    if (!gone.length) return film;
    const out = withTracks(film, (clips) => clips.some((c) => ids.has(c.id)) ? clips.filter((c) => !ids.has(c.id)) : clips);
    if (!close) return out;
    const from = Math.min(...gone.map((c) => c.start)), to = Math.max(...gone.map(end));
    return withTracks(out, (clips) => clear(clips, from, to).map((c) => c.start >= to ? { ...c, start: c.start - (to - from) } : c));
}

/** The nearest frame to `f` within `reach` where something begins or ends, or null. */
export function snap(film, f, reach, except, more = []) {
    let best = null, near = reach + 1;
    const tryIt = (g) => { const d = Math.abs(g - f); if (d < near) { near = d; best = g; } };
    for (const g of more) tryIt(g);
    for (const t of film.tracks) for (const c of t.clips) if (!except?.has(c.id)) { tryIt(c.start); tryIt(end(c)); }
    return best;
}

/** The next cut after `f`, or before it with way -1. */
export function nextCut(film, f, way) {
    const all = [0, ...film.tracks.flatMap((t) => t.clips.flatMap((c) => [c.start, end(c)]))];
    return way > 0 ? Math.min(...all.filter((g) => g > f), lengthOf(film)) : Math.max(0, ...all.filter((g) => g < f));
}

const ease = (x) => x * x * (3 - 2 * x);
/** How strong a clip is at a frame, 0 to 1, by its fades. */
export const fade = (c, f) => Math.min(1, c.fadeIn ? Math.max(0, (f - c.start) / c.fadeIn) : 1, c.fadeOut ? Math.max(0, (end(c) - f) / c.fadeOut) : 1);
/** Where its picture lies at a frame. */
export function boxAt(c, f) {
    if (!c.from || f >= c.start + c.ease) return c.box;
    const k = ease(Math.max(0, (f - c.start) / c.ease));
    return c.box.map((v, i) => c.from[i] + (v - c.from[i]) * k);
}

const two = (n) => String(n).padStart(2, '0');
export const timecode = (f, fps) => { f = Math.round(f); const s = Math.floor(f / fps); return `${two(Math.floor(s / 60))}:${two(s % 60)}:${two(f % fps)}`; };
