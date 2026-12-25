// film.js — what a film is: plain data, and what can be read off it.
//
//   { title, width, height, fps, background, next,
//     media:  { m1: { kind: 'video', path: 'take3.mp4', duration: 12.4, width, height, fps, sound: true } },
//     tracks: [{ id: 't1', kind: 'picture', clips: [{ id: 'c1', media: 'm1', at: 0, len: 48, from: 2.5 }] }],
//     markers: [{ at, name }], grade, loudness: { target: -14, peak: -1 } }
//
// `at` and `len` are whole frames; `from` is where in its file a clip begins, in seconds.
// Tracks are painted in their order, the last on top. Nothing here changes a film: the
// edits (edit.js) each give a new one, sharing all that did not change.
//
// What always holds, and validate() checks: clips of a track are in order and never
// overlap; every length is at least a frame; no clip uses more of its file than there is;
// transitions fit in the clips they join; ids are found once.

import { integral, isKeyed, valueAt } from './ease.js';
import { clamp, rateOf } from './time.js';

/** Kinds of media that go on in time, and so have a `from` and a `speed`. */
export const TIMED = new Set(['video', 'sound', 'html', 'scene', 'canvas']);

/** What a track may hold. */
export const TRACK_KINDS = {
    picture: new Set(['video', 'image', 'html', 'scene', 'canvas', 'text', 'colour']),
    sound: new Set(['sound', 'video']),
    captions: new Set(['caption']),
};

/** What a clip's properties are when it does not say. Lengths on the picture are parts of its width or height. */
export const DEFAULTS = {
    from: 0, speed: 1,
    x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0, fit: 'contain', blend: 'normal',
    gain: 0, pan: 0, fadeIn: 0, fadeOut: 0,
};

/** How far a file's stated length may be off, in seconds: containers round to a millisecond. */
const SLACK = 0.002;

export function newFilm(options = {}) {
    return { title: 'Untitled', width: 1920, height: 1080, fps: 30, background: '#000000', next: 1, media: {}, tracks: [], markers: [], loudness: { target: -14, peak: -1 }, ...options };
}

export const endOf = (clip) => clip.at + clip.len;

/** The film's length in frames. */
export const filmLength = (film) => film.tracks.reduce((n, t) => (t.clips.length ? Math.max(n, endOf(t.clips[t.clips.length - 1])) : n), 0);

/** Where a clip is: { track, trackIndex, clip, index }, or null. */
export function findClip(film, id) {
    for (let trackIndex = 0; trackIndex < film.tracks.length; trackIndex++) {
        const track = film.tracks[trackIndex], index = track.clips.findIndex((c) => c.id === id);
        if (index >= 0) return { track, trackIndex, clip: track.clips[index], index };
    }
    return null;
}

export const trackIndexOf = (film, id) => film.tracks.findIndex((t) => t.id === id);

/** A track by its id or its place; throws when there is none. */
export function trackOf(film, which) {
    const t = typeof which === 'number' ? film.tracks[which] : film.tracks.find((x) => x.id === which);
    if (!t) throw new Error(`film: there is no track ${which}`);
    return t;
}

/** The index of the clip at a frame of a track, or -1; of the first clip that ends after it, with `next`. */
export function clipAt(clips, frame, next = false) {
    let lo = 0, hi = clips.length;
    while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (endOf(clips[m]) <= frame) lo = m + 1; else hi = m;
    }
    return next ? lo : lo < clips.length && clips[lo].at <= frame ? lo : -1;
}

/** What a clip is: 'video', 'text', 'sound', 'caption'... */
export function kindOf(film, track, clip) {
    if (track.kind === 'captions') return 'caption';
    if (track.kind === 'sound') return 'sound';
    if (clip.media === undefined) return clip.kind;
    const m = film.media[clip.media];
    return m ? m.kind : 'missing';
}

/** What to call a clip. */
export function nameOf(film, clip) {
    if (clip.name) return clip.name;
    if (clip.text !== undefined) return String(isKeyed(clip.text) ? valueAt(clip.text, 0) : clip.text).replace(/\s+/g, ' ').slice(0, 60);
    const m = clip.media !== undefined && film.media[clip.media];
    if (m) return m.title || (m.path ? m.path.split(/[\\/]/).pop() : m.name || clip.media);
    return clip.kind || clip.id;
}

export const isTimed = (film, clip) => clip.media !== undefined && !!film.media[clip.media] && TIMED.has(film.media[clip.media].kind);

/** The time in its file that a clip shows `local` frames after its first, in seconds. */
export function sourceTime(film, clip, local) {
    return (clip.from || 0) + integral(clip.speed, 0, local) / rateOf(film);
}

/** How long a clip's file is, in seconds; Infinity for what has no end. */
export function mediaLength(film, clip) {
    const m = clip.media !== undefined ? film.media[clip.media] : null;
    return m && m.duration > 0 && TIMED.has(m.kind) ? m.duration : Infinity;
}

/** The least and the most of its file's time that a clip uses, from its first frame to its end. */
export function sourceRange(film, clip) {
    if (!isKeyed(clip.speed)) {
        const a = clip.from || 0, b = sourceTime(film, clip, clip.len);
        return a < b ? [a, b] : [b, a];
    }
    let lo = clip.from || 0, hi = lo;
    // It turns round only where the speed goes through nothing: looked at closely enough.
    const steps = Math.min(4000, clip.len * 2);
    for (let i = 1; i <= steps; i++) {
        const s = sourceTime(film, clip, clip.len * i / steps);
        if (s < lo) lo = s;
        if (s > hi) hi = s;
    }
    return [lo, hi];
}

/** How many frames more its file has before a clip's first (`'head'`) or after its last (`'tail'`). */
export function room(film, clip, edge, most = 1e6) {
    if (!isTimed(film, clip)) return most;
    const total = mediaLength(film, clip), at = edge === 'head' ? 0 : clip.len, way = edge === 'head' ? -1 : 1;
    const inside = (n) => { const s = sourceTime(film, clip, at + way * n); return s >= -1e-9 && s <= total + SLACK; };
    if (!isKeyed(clip.speed)) {
        const v = (clip.speed === undefined ? 1 : clip.speed) * way;
        if (!v) return most;
        const s = sourceTime(film, clip, at), left = v > 0 ? total + SLACK - s : s + 1e-9;
        return clamp(Math.floor(left * rateOf(film) / Math.abs(v) + 1e-9), 0, most);
    }
    let n = 0;
    while (n < most && n < 200000 && inside(n + 1)) n++;
    return n;
}

// ── Transitions ─────────────────────────────────────────────────────────────
//
// `enter: { kind, len, align }` on a clip is how it takes over from the clip that ends
// where it begins. It lies about the cut (`align: 'center'`, or `'start'` / `'end'`: all
// of it after, or before, the cut), and there each clip goes on past its own end, into
// what more its file has. With no clip before it, the clip enters from nothing, and
// `leave: { kind, len }` is how one goes with none after it.

/** How a transition of `len` frames lies about its cut: { before, after }. */
export function spread(enter, joined) {
    if (!joined || enter.align === 'start') return { before: 0, after: enter.len };
    if (enter.align === 'end') return { before: enter.len, after: 0 };
    return { before: enter.len >> 1, after: enter.len - (enter.len >> 1) };
}

/** The clip before a clip on its track, if it ends where this one begins. */
export function joinedTo(clips, i) {
    const a = clips[i - 1], b = clips[i];
    return a && b && endOf(a) === b.at ? a : null;
}

/** A track's transitions: { from, to, kind, a, b, spec }, a or b null where there is no clip. In order. */
export function transitionsOf(track) {
    const out = [], { clips } = track;
    clips.forEach((b, i) => {
        const a = joinedTo(clips, i);
        if (b.enter && b.enter.len > 0) {
            const { before, after } = spread(b.enter, a);
            out.push({ from: b.at - before, to: b.at + after, kind: b.enter.kind, a, b, spec: b.enter });
        }
        if (b.leave && b.leave.len > 0 && !joinedTo(clips, i + 1)) out.push({ from: endOf(b) - b.leave.len, to: endOf(b), kind: b.leave.kind, a: b, b: null, spec: b.leave });
    });
    return out;
}

/** How much of a clip the transitions at its two ends take up: [head, tail] frames. */
export function taken(clips, i) {
    const c = clips[i], n = clips[i + 1];
    const head = c.enter ? spread(c.enter, joinedTo(clips, i)).after : 0;
    const next = n && endOf(c) === n.at;
    const tail = next ? (n.enter ? spread(n.enter, c).before : 0) : c.leave ? c.leave.len : 0;
    return [head, tail];
}

// ── What is in a film, over time ────────────────────────────────────────────

/** Stretches with one clip on top: { from, to, clip, track }. Titles and see-through things do not cut a shot. */
export function shots(film) {
    const marks = new Set([0, filmLength(film)]), pictures = film.tracks.filter((t) => t.kind === 'picture' && !t.hidden);
    for (const t of pictures) for (const c of t.clips) marks.add(c.at).add(endOf(c));
    const at = [...marks].sort((a, b) => a - b), out = [];
    for (let i = 0; i + 1 < at.length; i++) {
        let clip = null, track = null;
        for (const t of pictures) {
            const c = t.clips[clipAt(t.clips, at[i])];
            if (!c) continue;
            if (clip && !covers(film, c)) continue;
            clip = c;
            track = t;
        }
        const last = out[out.length - 1];
        if (last && last.clip === clip) last.to = at[i + 1];
        else out.push({ from: at[i], to: at[i + 1], clip, track });
    }
    return out;
}

// Whether a clip hides what is under it, as far as its data tells.
function covers(film, clip) {
    if (clip.kind === 'text' || (clip.blend && clip.blend !== 'normal')) return false;
    if (clip.opacity !== undefined && (isKeyed(clip.opacity) || clip.opacity < 1)) return false;
    const m = film.media[clip.media];
    if (m && (m.kind === 'html' || m.alpha)) return false;
    return isKeyed(clip.scale) || clip.scale === undefined || clip.scale >= 1;
}

/** Every frame where something begins or ends, in order: what a playhead jumps between, and edges snap to. */
export function edges(film, { but = null } = {}) {
    const out = new Set([0]);
    for (const t of film.tracks) {
        for (const c of t.clips) if (!but || !but.has(c.id)) out.add(c.at).add(endOf(c));
    }
    return [...out].sort((a, b) => a - b);
}

/** Whether a clip has a sound of its own to be heard. */
export function hasSound(film, track, clip) {
    const m = clip.media !== undefined && film.media[clip.media];
    if (!m || clip.gain === null) return false;
    if (track.kind === 'sound') return m.kind === 'sound' || (m.kind === 'video' && m.sound !== false);
    return track.kind === 'picture' && m.kind === 'video' && m.sound !== false;
}

// ── What must hold ──────────────────────────────────────────────────────────

/** What is wrong with a film's data, in words: [{ clip, track, message }]. None is as it should be. */
export function validate(film) {
    const out = [], ids = new Set();
    const say = (track, clip, message) => out.push({ track: track ? track.id : null, clip: clip ? clip.id : null, message });
    if (!(film.width > 0 && film.height > 0)) say(null, null, 'the film has no size');
    if (!(rateOf(film) > 0)) say(null, null, 'the film has no frame rate');
    for (const track of film.tracks) {
        if (ids.has(track.id)) say(track, null, `the id ${track.id} is there twice`);
        ids.add(track.id);
        const kinds = TRACK_KINDS[track.kind];
        if (!kinds) { say(track, null, `a track cannot be of kind ${track.kind}`); continue; }
        track.clips.forEach((c, i) => {
            if (ids.has(c.id)) say(track, c, `the id ${c.id} is there twice`);
            ids.add(c.id);
            if (!Number.isInteger(c.at) || !Number.isInteger(c.len)) { say(track, c, 'its place and length are not whole frames'); return; }
            if (c.len < 1) say(track, c, 'it is shorter than a frame');
            if (c.at < 0) say(track, c, 'it begins before the film');
            const before = track.clips[i - 1];
            if (before && endOf(before) > c.at) say(track, c, `it lies over ${before.id}`);
            if (c.media !== undefined && !film.media[c.media]) { say(track, c, `there is no media ${c.media}`); return; }
            const kind = c.media !== undefined ? film.media[c.media].kind : track.kind === 'captions' ? 'caption' : c.kind;
            if (!kinds.has(kind)) say(track, c, `a ${track.kind} track cannot hold ${kind}`);
            if (isTimed(film, c)) {
                const [lo, hi] = sourceRange(film, c), total = mediaLength(film, c);
                if (lo < -1e-6) say(track, c, `it uses its file from ${lo.toFixed(3)} s, before its start`);
                if (hi > total + SLACK + 1e-6) say(track, c, `it uses its file to ${hi.toFixed(3)} s, and that ends at ${total.toFixed(3)} s`);
            }
            const [head, tail] = taken(track.clips, i);
            if (head + tail > c.len) say(track, c, 'its transitions are longer than it is');
        });
    }
    return out;
}

/** The film, when its data is right; throws what is wrong. */
export function mustHold(film) {
    const wrong = validate(film);
    if (wrong.length) throw new Error('film: ' + wrong.slice(0, 5).map((w) => `${w.clip || w.track || 'the film'}: ${w.message}`).join('; '));
    return film;
}

/** The film as text for a file, and back. */
export const toText = (film) => JSON.stringify(film, null, 1);
export function fromText(text) {
    const film = JSON.parse(text);
    if (!film || !Array.isArray(film.tracks)) throw new Error('this is not a film');
    return mustHold(newFilm(film));
}

/** The film with every path in it, of media and of colour tables, as `fn(path)` gives it. */
export function mapPaths(film, fn) {
    const graded = (x) => (x.grade && x.grade.lut && x.grade.lut.path ? { ...x, grade: { ...x.grade, lut: { ...x.grade.lut, path: fn(x.grade.lut.path) } } } : x);
    const media = Object.fromEntries(Object.entries(film.media).map(([id, m]) => [id, m.path ? { ...m, path: fn(m.path) } : m]));
    return { ...graded(film), media, tracks: film.tracks.map((t) => ({ ...t, clips: t.clips.map(graded) })) };
}

/** What a film's sound depends on, as text: the same text, the same sound. */
export function soundKey(film) {
    const kept = [film.fps, film.loudness, filmLength(film)];
    for (const t of film.tracks) {
        if (t.kind === 'captions') continue;
        kept.push([t.id, t.muted, t.solo, t.gain, t.pan, t.duck]);
        t.clips.forEach((c, i) => {
            if (hasSound(film, t, c)) kept.push([c.media, film.media[c.media].path, c.at, c.len, c.from, c.speed, c.gain, c.pan, c.fadeIn, c.fadeOut, c.enter && [c.enter.len, c.enter.align], c.leave && c.leave.len, !!joinedTo(t.clips, i)]);
        });
    }
    return JSON.stringify(kept);
}
