// edit.js — the edits. Each takes a film and gives a new one; the old one is as it was,
// and what did not change is shared, so undo is keeping the film before.
//
// Every edit leaves the film whole (film.js says what that means). One that is asked to
// go further than it can, past the end of a file or into the next clip, goes as far as it
// can. `edge` is 'head' or 'tail'; amounts are whole frames, later being more.

import { isKeyed, shiftKeys, valueAt, withKey, withoutKey } from './ease.js';
import { DEFAULTS, clipAt, endOf, findClip, isTimed, joinedTo, mediaLength, room, sourceRange, sourceTime, taken, trackIndexOf, trackOf, TRACK_KINDS } from './film.js';
import { clamp, rateOf } from './time.js';

// ── A film being changed ────────────────────────────────────────────────────

class Draft {
    constructor(film) {
        this.old = film;
        this.film = { ...film, tracks: film.tracks.map((t) => ({ ...t, clips: t.clips.slice() })) };
    }

    id(prefix = 'c') {
        const { film } = this;
        let n = film.next || 1;
        while (findClip(film, prefix + n) || trackIndexOf(film, prefix + n) >= 0 || (film.media[prefix + n])) n++;
        film.next = n + 1;
        return prefix + n;
    }

    find(id) {
        const f = findClip(this.film, id);
        if (!f) throw new Error(`film: there is no clip ${id}`);
        return f;
    }

    put(id, clip) {
        const { track, index } = this.find(id);
        track.clips[index] = clip;
        return clip;
    }

    /** Put a clip in where it belongs; the place has to be free. */
    add(track, clip) {
        let i = track.clips.length;
        while (i > 0 && track.clips[i - 1].at > clip.at) i--;
        track.clips.splice(i, 0, clip);
        return clip;
    }

    /** Move all clips of a track that begin at `from` or later. */
    shift(track, from, by, but = null) {
        if (!by) return;
        track.clips = track.clips.map((c) => (c.at >= from && c !== but ? { ...c, at: c.at + by } : c));
    }

    /** Two clips of the one that goes over a frame of a track, if there is one. */
    split(track, frame) {
        const i = clipAt(track.clips, frame);
        if (i < 0 || track.clips[i].at === frame) return null;
        const [a, b] = cut(this.film, track.clips[i], frame - track.clips[i].at, this.id());
        track.clips.splice(i, 1, a, b);
        return b;
    }

    /** Take out all there is of a track between two frames. */
    clear(track, from, to) {
        if (to <= from) return [];
        this.split(track, from);
        this.split(track, to);
        const gone = track.clips.filter((c) => c.at >= from && c.at < to);
        track.clips = track.clips.filter((c) => !gone.includes(c));
        return gone;
    }

    done() {
        const { film, old } = this;
        film.tracks = film.tracks.map((t) => {
            t.clips.sort((a, b) => a.at - b.at);
            fitTransitions(t);
            const was = old.tracks.find((o) => o.id === t.id);
            if (!was) return t;
            if (was.clips.length === t.clips.length && was.clips.every((c, i) => c === t.clips[i])) t.clips = was.clips;
            const names = new Set([...Object.keys(t), ...Object.keys(was)]);
            return [...names].every((k) => t[k] === was[k]) ? was : t;
        });
        // An edit that changed nothing is no step to undo.
        const same = film.markers === old.markers && film.media === old.media && film.tracks.length === old.tracks.length && film.tracks.every((t, i) => t === old.tracks[i]);
        return same ? old : film;
    }
}

// Transitions no longer than the clips they are in.
function fitTransitions(track) {
    const { clips } = track;
    for (let i = 0; i < clips.length; i++) {
        let guard = 0;
        for (;;) {
            const [head, tail] = taken(clips, i);
            let over = head + tail - clips[i].len;
            if (over <= 0 || guard++ > 200) break;
            // The one at the tail gives way first: the next clip's, or the leaving.
            const n = clips[i + 1], joined = n && endOf(clips[i]) === n.at;
            const shorter = (spec) => { const len = spec.len - Math.max(1, Math.ceil(over)); return len > 0 ? { ...spec, len } : undefined; };
            const set = (at, key) => { const c = { ...clips[at], [key]: shorter(clips[at][key]) }; if (!c[key]) delete c[key]; clips[at] = c; };
            if (tail > 0 && joined) set(i + 1, 'enter');
            else if (tail > 0) set(i, 'leave');
            else set(i, 'enter');
        }
        for (const k of ['fadeIn', 'fadeOut']) if (clips[i][k] > clips[i].len) clips[i] = { ...clips[i], [k]: clips[i].len };
    }
}

/** One clip as two at `local` frames after its first: together they show and sound just as it did. */
function cut(film, clip, local, id) {
    const a = { ...clip, len: local }, b = { ...shiftKeys(clip, -local), id, at: clip.at + local, len: clip.len - local };
    if (isTimed(film, clip)) b.from = sourceTime(film, clip, local);
    delete a.leave;
    delete a.fadeOut;
    delete b.enter;
    delete b.fadeIn;
    // What a title does as it comes and goes is done once.
    if (clip.animate) {
        a.animate = { ...clip.animate, out: undefined };
        b.animate = { ...clip.animate, in: undefined };
    }
    return [a, b];
}

// A clip with its head moved, its content staying where it is in the film.
function headed(film, clip, by) {
    if (!by) return clip;
    const c = { ...shiftKeys(clip, -by), at: clip.at + by, len: clip.len - by };
    if (isTimed(film, clip)) c.from = Math.max(0, sourceTime(film, clip, by));
    return c;
}

const tailed = (clip, by) => (by ? { ...clip, len: clip.len + by } : clip);

const whole = (n) => { if (!Number.isFinite(n)) throw new Error('film: an amount must be a number of frames'); return Math.round(n); };

// How far an edge may go as far as the clip itself allows.
const headBy = (film, clip, by) => clamp(by, -room(film, clip, 'head', Math.max(0, -by)), clip.len - 1);
const tailBy = (film, clip, by) => clamp(by, 1 - clip.len, room(film, clip, 'tail', Math.max(0, by)));

// The room before the clips of the other tracks from a frame on: how far they may all go back.
function roomBack(film, trackIndex, from) {
    let least = Infinity;
    film.tracks.forEach((t, i) => {
        if (i === trackIndex || t.locked) return;
        const first = t.clips.findIndex((c) => c.at >= from);
        if (first >= 0) least = Math.min(least, t.clips[first].at - (first ? endOf(t.clips[first - 1]) : 0));
    });
    return least;
}

// Everything after an edit goes along: the track's own clips, with `all` the other tracks' and the markers too.
function ripple(d, trackIndex, from, by, all, but = null) {
    d.film.tracks.forEach((t, i) => { if (i === trackIndex || (all && !t.locked)) d.shift(t, from, by, but); });
    if (all) d.film.markers = d.film.markers.map((m) => (m.at >= from ? { ...m, at: m.at + by } : m));
}

// ── Media and tracks ────────────────────────────────────────────────────────

/** With a file or a named source to take clips from: [film, id]. One that is there already is found again. */
export function addMedia(film, media) {
    for (const [id, m] of Object.entries(film.media)) if (m.kind === media.kind && (media.path ? m.path === media.path : media.name && m.name === media.name)) return [film, id];
    const d = new Draft(film), id = d.id('m');
    d.film.media = { ...film.media, [id]: media };
    return [d.done(), id];
}

/** With one more track, on top or at `index`: [film, id]. */
export function addTrack(film, kind, options = {}, index = film.tracks.length) {
    if (!TRACK_KINDS[kind]) throw new Error(`film: a track cannot be of kind ${kind}`);
    const d = new Draft(film), id = options.id || d.id('t');
    d.film.tracks.splice(index, 0, { clips: [], ...options, id, kind });
    return [d.done(), id];
}

export const removeTrack = (film, id) => ({ ...film, tracks: film.tracks.filter((t) => t.id !== id) });

/** With a track's properties changed; one set to undefined is taken away. */
export function setTrack(film, id, change) {
    trackOf(film, id);
    return { ...film, tracks: film.tracks.map((t) => (t.id === id ? patched(t, change) : t)) };
}

// ── Putting clips in, taking them out ───────────────────────────────────────

/**
 * Put a clip on a track at a frame. `mode` 'overwrite' takes the place of what is there;
 * 'insert' pushes it, and all after, later (with `all`, on every track). Without `len`
 * it is all that its file has from `from` on, or four seconds. Gives [film, id].
 */
export function place(film, trackId, clip, { at, mode = 'overwrite', all = false } = {}) {
    const d = new Draft(film), index = typeof trackId === 'number' ? trackId : trackIndexOf(film, trackId), track = d.film.tracks[index];
    if (!track) throw new Error(`film: there is no track ${trackId}`);
    const last = track.clips[track.clips.length - 1];
    const c = { ...clip, id: clip.id && !findClip(film, clip.id) ? clip.id : d.id(), at: Math.max(0, whole(at === undefined ? (clip.at === undefined ? (last ? endOf(last) : 0) : clip.at) : at)) };
    if (c.media !== undefined && !film.media[c.media]) throw new Error(`film: there is no media ${c.media}`);
    const kind = track.kind === 'captions' ? 'caption' : c.media !== undefined ? film.media[c.media].kind : c.kind;
    if (!TRACK_KINDS[track.kind].has(kind)) throw new Error(`film: a ${track.kind} track cannot hold ${kind}`);
    if (c.len === undefined) {
        const all1 = isTimed(film, c) && mediaLength(film, c) < Infinity;
        c.len = all1 ? 1 + room(film, { ...c, len: 1 }, 'tail') : Math.round(4 * rateOf(film));
    }
    c.len = Math.max(1, whole(c.len));
    if (isTimed(film, c)) {
        const total = mediaLength(film, c);
        c.from = clamp(c.from || 0, 0, total < Infinity ? Math.max(0, total - 1 / rateOf(film)) : Infinity);
        // No longer than its file has.
        if (!isKeyed(c.speed)) c.len = Math.min(c.len, 1 + room(film, { ...c, len: 1 }, 'tail', c.len));
        else while (c.len > 1 && sourceRange(film, c)[1] > total + 0.002) c.len--;
        // Even its one frame may go over the end when it is fast, or before the start when it goes back.
        const [lo, hi] = sourceRange(film, c);
        if (hi > total) c.from = Math.max(0, c.from - (hi - total));
        else if (lo < 0) c.from -= lo;
    }
    if (mode === 'insert') {
        for (const [i, t] of d.film.tracks.entries()) if (i === index || (all && !t.locked)) d.split(t, c.at);
        ripple(d, index, c.at, c.len, all);
    } else d.clear(track, c.at, c.at + c.len);
    d.add(track, c);
    return [d.done(), c.id];
}

/** Clips one after another at the end of a track: [film, ids]. */
export function append(film, trackId, ...clips) {
    const ids = [];
    for (const c of clips) {
        const t = trackOf(film, trackId), last = t.clips[t.clips.length - 1];
        const [next, id] = place(film, trackId, c, { at: last ? endOf(last) : 0 });
        film = next;
        ids.push(id);
    }
    return [film, ids];
}

/** Take clips out, leaving their place empty. */
export function lift(film, ids) {
    const gone = new Set([].concat(ids)), d = new Draft(film);
    for (const t of d.film.tracks) t.clips = t.clips.filter((c) => !gone.has(c.id));
    return d.done();
}

/** Take clips out and close the place up: what comes after moves earlier, with `all` on every track as far as it can. */
export function extract(film, ids, { all = false } = {}) {
    const list = [].concat(ids).map((id) => findClip(film, id)).filter(Boolean).sort((a, b) => b.clip.at - a.clip.at).map((f) => f.clip.id);
    for (const id of list) {
        // Looked up again: one that lay under another is gone with it.
        const found = findClip(film, id);
        if (!found) continue;
        const { clip, track, trackIndex } = found, d = new Draft(film), t = d.film.tracks[trackIndex];
        t.clips = t.clips.filter((c) => c.id !== id);
        let by = clip.len;
        // The other tracks open up as much as they have to: what lay under the clip goes with it.
        if (all) for (const [i, o] of d.film.tracks.entries()) if (i !== trackIndex && !o.locked && track.kind === 'picture') d.clear(o, clip.at, endOf(clip));
        if (all) by = Math.min(by, roomBack(d.film, trackIndex, endOf(clip)));
        ripple(d, trackIndex, endOf(clip), -by, all);
        film = d.done();
    }
    return film;
}

/** Take a stretch out of the whole film and close it up. */
export function cutOut(film, from, to) {
    const d = new Draft(film);
    from = Math.max(0, whole(from));
    to = whole(to);
    if (to <= from) return film;
    for (const t of d.film.tracks) {
        if (t.locked) continue;
        d.clear(t, from, to);
        d.shift(t, to, from - to);
    }
    d.film.markers = film.markers.filter((m) => m.at < from || m.at >= to).map((m) => (m.at >= to ? { ...m, at: m.at - (to - from) } : m));
    return d.done();
}

/** Only a stretch of the film, beginning at 0. */
export function crop(film, from, to) {
    const end = film.tracks.reduce((n, t) => Math.max(n, ...t.clips.map(endOf)), 0);
    const open = { ...film, tracks: film.tracks.map((t) => ({ ...t, locked: false })) };
    const kept = cutOut(cutOut(open, to, end), 0, from);
    return { ...kept, tracks: kept.tracks.map((t, i) => (film.tracks[i].locked ? { ...t, locked: true } : t)) };
}

/** Close the gap at a frame of a track. */
export function closeGap(film, trackId, frame, { all = false } = {}) {
    const index = trackIndexOf(film, trackId), t = trackOf(film, trackId);
    if (clipAt(t.clips, frame) >= 0) return film;
    const i = clipAt(t.clips, frame, true), next = t.clips[i];
    if (!next) return film;
    const d = new Draft(film);
    let by = next.at - (i ? endOf(t.clips[i - 1]) : 0);
    if (all) by = Math.min(by, roomBack(film, index, next.at));
    ripple(d, index, next.at, -by, all);
    return d.done();
}

// ── Cuts ────────────────────────────────────────────────────────────────────

/** Cut at a frame: every track that is not locked, or only the clips of `ids`. */
export function split(film, frame, ids = null) {
    const d = new Draft(film), only = ids && new Set([].concat(ids));
    frame = whole(frame);
    for (const t of d.film.tracks) {
        if (t.locked) continue;
        const i = clipAt(t.clips, frame);
        if (i >= 0 && (!only || only.has(t.clips[i].id))) d.split(t, frame);
    }
    return d.done();
}

/** Move one edge of a clip; its neighbours stay, so a gap is left, or stops it. */
export function trim(film, id, edge, by) {
    const d = new Draft(film), { track, index, clip } = d.find(id);
    by = whole(by);
    if (edge === 'head') {
        const before = track.clips[index - 1];
        by = Math.max(headBy(film, clip, by), (before ? endOf(before) : 0) - clip.at);
        d.put(id, headed(film, clip, by));
    } else {
        const next = track.clips[index + 1];
        by = Math.min(tailBy(film, clip, by), next ? next.at - endOf(clip) : Infinity);
        d.put(id, tailed(clip, by));
    }
    return d.done();
}

/**
 * Move one edge of a clip, and all after it along with it, so that no gap comes or
 * goes. Moving the head later takes frames off the clip's beginning; it stays where it
 * begins in the film.
 */
export function rippleTrim(film, id, edge, by, { all = false } = {}) {
    const d = new Draft(film), { trackIndex, clip } = d.find(id);
    by = edge === 'head' ? headBy(film, clip, whole(by)) : tailBy(film, clip, whole(by));
    let grows = edge === 'head' ? -by : by;
    if (all && grows < 0) {
        const back = roomBack(film, trackIndex, endOf(clip));
        if (-grows > back) { grows = -back; by = edge === 'head' ? back : -back; }
    }
    const old = endOf(clip);
    const c = edge === 'head' ? { ...headed(film, clip, by), at: clip.at } : tailed(clip, by);
    d.put(id, c);
    ripple(d, trackIndex, old, grows, all, c);
    return d.done();
}

/** Move the cut between a clip and the one before it: one gets what the other gives. Where they do not touch, only the head. */
export function roll(film, id, by) {
    const { track, index, clip } = new Draft(film).find(id), before = joinedTo(track.clips, index);
    if (!before) return trim(film, id, 'head', by);
    by = tailBy(film, before, headBy(film, clip, whole(by)));
    const d = new Draft(film);
    d.put(before.id, tailed(before, by));
    d.put(id, headed(film, clip, by));
    return d.done();
}

/** Show an earlier or later part of its file, the clip staying where it is. `by` is in frames of the film. */
export function slip(film, id, by) {
    const d = new Draft(film), { clip } = d.find(id);
    if (!isTimed(film, clip)) return film;
    const [lo, hi] = sourceRange(film, clip), total = mediaLength(film, clip);
    // The most it can go back is to the file's first frame, and on, to its last.
    const add = clamp(by / rateOf(film), -lo, Math.max(-lo, total - hi));
    d.put(id, { ...clip, from: (clip.from || 0) + add });
    return d.done();
}

/** Move a clip between its neighbours, which give and get what it needs. */
export function slide(film, id, by) {
    const d = new Draft(film), { track, index, clip } = d.find(id);
    by = whole(by);
    const a = joinedTo(track.clips, index), b = track.clips[index + 1], joined = b && endOf(clip) === b.at ? b : null;
    if (a) by = tailBy(film, a, by);
    else by = Math.max(by, (track.clips[index - 1] ? endOf(track.clips[index - 1]) : 0) - clip.at);
    if (joined) by = headBy(film, joined, by);
    else if (b) by = Math.min(by, b.at - endOf(clip));
    if (a) d.put(a.id, tailed(a, by));
    if (joined) d.put(joined.id, headed(film, joined, by));
    d.put(id, { ...clip, at: clip.at + by });
    return d.done();
}

/**
 * Move clips by so many frames and tracks, over whatever is there (or, with
 * `mode: 'insert'`, pushing it later). They keep their places to one another; a track
 * that cannot hold them, or is locked, keeps them on their own.
 */
export function move(film, ids, { by = 0, tracks = 0, mode = 'overwrite' } = {}) {
    const chosen = [].concat(ids).map((id) => findClip(film, id)).filter(Boolean);
    if (!chosen.length) return film;
    by = Math.max(whole(by), -Math.min(...chosen.map((c) => c.clip.at)));
    const fits = (n) => chosen.every(({ clip, trackIndex }) => {
        const t = film.tracks[trackIndex + n];
        if (!t || t.locked) return false;
        const own = film.tracks[trackIndex].kind, kind = clip.media !== undefined ? film.media[clip.media].kind : clip.kind;
        return own === 'captions' || t.kind === 'captions' ? own === t.kind : TRACK_KINDS[t.kind].has(kind) && (own === t.kind);
    });
    while (tracks && !fits(tracks)) tracks -= Math.sign(tracks);
    if (!by && !tracks) return film;
    const d = new Draft(film), gone = new Set(chosen.map((c) => c.clip.id));
    for (const t of d.film.tracks) t.clips = t.clips.filter((c) => !gone.has(c.id));
    const to = chosen.map(({ clip, trackIndex }) => ({ track: d.film.tracks[trackIndex + tracks], clip: { ...clip, at: clip.at + by } }));
    if (mode === 'insert') {
        for (const track of new Set(to.map((x) => x.track))) {
            const own = to.filter((x) => x.track === track).map((x) => x.clip), from = Math.min(...own.map((c) => c.at)), until = Math.max(...own.map(endOf));
            d.split(track, from);
            if (track.clips.some((c) => c.at < until && endOf(c) > from)) d.shift(track, from, until - from);
        }
    } else for (const { track, clip } of to) d.clear(track, clip.at, endOf(clip));
    for (const { track, clip } of to) d.add(track, clip);
    return d.done();
}

/** Copies of clips, their first at a frame, over what is there: [film, ids]. */
export function duplicate(film, ids, at) {
    const chosen = [].concat(ids).map((id) => findClip(film, id)).filter(Boolean).sort((a, b) => a.clip.at - b.clip.at);
    if (!chosen.length) return [film, []];
    const by = whole(at === undefined ? Math.max(...chosen.map((c) => endOf(c.clip))) : at) - chosen[0].clip.at, out = [];
    for (const { clip, track } of chosen) {
        const [next, id] = place(film, track.id, { ...clip, id: undefined }, { at: clip.at + by });
        film = next;
        out.push(id);
    }
    return [film, out];
}

// ── A clip's properties ─────────────────────────────────────────────────────

const plain = (v) => v && typeof v === 'object' && !Array.isArray(v) && !isKeyed(v);

// Objects are gone into; undefined takes away.
function patched(old, change) {
    const out = { ...old };
    for (const [k, v] of Object.entries(change)) {
        if (v === undefined) delete out[k];
        else out[k] = plain(v) && plain(old[k]) ? patched(old[k], v) : v;
    }
    return out;
}

/** With properties changed; those of an object in it one by one. One set to undefined is taken away. Its place and length have edits of their own. */
export function setClip(film, id, change) {
    for (const k of ['id', 'at', 'len', 'from', 'speed', 'media']) if (k in change) throw new Error(`film: setClip does not change ${k}`);
    const d = new Draft(film), { clip } = d.find(id);
    d.put(id, patched(clip, change));
    return d.done();
}

/** What is at a path such as 'scale' or 'grade.exposure'; the default when it does not say. */
export function getAt(clip, path) {
    let v = clip;
    for (const k of path.split('.')) v = v == null ? undefined : v[k];
    return v === undefined ? DEFAULTS[path] : v;
}

const changeAt = (path, v) => path.split('.').reverse().reduce((inner, k) => ({ [k]: inner }), v);

/** Set a value at a path; where it is keyed, a key at the frame `local` of the clip is set instead. */
export function setAt(film, id, path, value, { local = 0, e } = {}) {
    const old = getAt(new Draft(film).find(id).clip, path);
    if (path === 'speed') return retime(film, id, isKeyed(old) ? withKey(old, local, value, e) : value);
    return setClip(film, id, changeAt(path, isKeyed(old) ? withKey(old, local, value, e) : value));
}

/** Put a key at a frame of the clip, of the value there now or of the one given; `value: null` takes the key away. */
export function key(film, id, path, local, { value, e } = {}) {
    const old = getAt(new Draft(film).find(id).clip, path);
    const v = value === null ? withoutKey(old, local) : withKey(old, local, value === undefined ? valueAt(old, local) : value, e);
    return path === 'speed' ? retime(film, id, v) : setClip(film, id, changeAt(path, v));
}

/**
 * Give a clip a speed: a number, keys, or a negative one to go backwards. It then takes
 * as long as the same part of its file does at that speed, and what follows moves along;
 * with `keep: 'length'` it stays as long as it is, and shows more or less of its file.
 */
export function retime(film, id, speed, { keep = 'source', all = false } = {}) {
    const { trackIndex, clip } = new Draft(film).find(id), rate = rateOf(film);
    if (!isTimed(film, clip)) return film;
    const values = isKeyed(speed) ? speed.keys.map((k) => k.v) : [speed];
    if (!values.every((v) => Number.isFinite(v) && Math.abs(v) <= 100)) throw new Error('film: a speed is a number, at most 100');
    const [lo, hi] = sourceRange(film, clip), total = mediaLength(film, clip), next = { ...clip, speed };
    if (speed === 1) delete next.speed;
    // Backwards, it begins where it ended.
    const back = (isKeyed(speed) ? speed.keys[0].v : speed) < 0;
    next.from = back ? hi : lo;
    if (keep === 'source' && hi > lo) {
        if (!isKeyed(speed)) next.len = speed ? Math.max(1, Math.round((hi - lo) * rate / Math.abs(speed))) : clip.len;
        else {
            // As many frames as it takes to have gone over the same part.
            const most = Math.min(clip.len * 100 + 1000, 500000);
            next.len = 1;
            while (next.len < most && Math.abs(sourceTime(film, next, next.len) - next.from) < hi - lo - 0.5 / rate) next.len++;
            if (next.len === most) next.len = clip.len;
        }
    }
    // Rounding, or a longer clip, may ask for more than the file has.
    const over = (c) => { const [a, b] = sourceRange(film, c); return a < -1e-6 || b > total + 0.002; };
    if (over(next) && Number.isFinite(total)) {
        const [a, b] = sourceRange(film, next);
        if (b - a <= total) next.from += a < 0 ? -a : total - b;
        else { let n = next.len; while (n > 1 && over({ ...next, len: n })) n = n > 200 ? Math.floor(n * 0.99) : n - 1; next.len = n; }
    }
    const d = new Draft(film);
    d.put(id, next);
    let by = next.len - clip.len;
    if (by < 0 && all) by = Math.max(by, -roomBack(film, trackIndex, endOf(clip)));
    if (keep === 'length') by = 0;
    ripple(d, trackIndex, endOf(clip), by, all, next);
    return d.done();
}

/** How a clip comes in: { kind, len, align }, or null for a plain cut. It is as long as the clips and their files allow. */
export function setEnter(film, id, enter) {
    const d = new Draft(film), { clip } = d.find(id), { enter: old, ...rest } = clip;
    d.put(id, enter && enter.len > 0 ? { ...rest, enter: { kind: 'dissolve', ...enter, len: whole(enter.len) } } : rest);
    return d.done();
}

/** How a clip goes when none follows it. */
export function setLeave(film, id, leave) {
    const d = new Draft(film), { clip } = d.find(id), { leave: old, ...rest } = clip;
    d.put(id, leave && leave.len > 0 ? { ...rest, leave: { kind: 'dissolve', ...leave, len: whole(leave.len) } } : rest);
    return d.done();
}

/** Put a video's sound on a track of its own, as a clip to be cut apart from the picture: [film, id]. */
export function detachSound(film, id, trackId = null) {
    const { clip } = new Draft(film).find(id), m = film.media[clip.media];
    if (!m || m.kind !== 'video' || m.sound === false) return [film, null];
    if (!trackId) {
        const free = film.tracks.find((t) => t.kind === 'sound' && !t.locked && !t.clips.some((c) => c.at < endOf(clip) && endOf(c) > clip.at));
        if (free) trackId = free.id;
        else [film, trackId] = addTrack(film, 'sound', {}, 0);
    }
    const sound = { media: clip.media, len: clip.len, from: clip.from || 0 };
    for (const k of ['speed', 'gain', 'pan', 'fadeIn', 'fadeOut']) if (clip[k] !== undefined && clip[k] !== null) sound[k] = clip[k];
    const [next, made] = place(film, trackId, sound, { at: clip.at });
    return [setClip(next, id, { gain: null }), made];
}

/** The clip on a sound track that is a picture clip's own sound, in step with it, or null: wherever its ends have been moved to. */
export function soundOf(film, id) {
    const found = findClip(film, id);
    if (!found || found.clip.media === undefined) return null;
    const { clip } = found, rate = rateOf(film);
    let best = null, most = 0;
    for (const t of film.tracks) {
        if (t.kind !== 'sound') continue;
        for (const s of t.clips) {
            const over = Math.min(endOf(s), endOf(clip)) - Math.max(s.at, clip.at);
            if (s.media !== clip.media || over <= most) continue;
            // At one frame of the film both are at one time of the file.
            const f = Math.max(s.at, clip.at);
            if (Math.abs(sourceTime(film, s, f - s.at) - sourceTime(film, clip, f - clip.at)) < 0.5 / rate) { best = s; most = over; }
        }
    }
    return best;
}

/**
 * Cut the sound at another place than the picture, where a clip joins the one before it: `by`
 * frames later (an L cut: what is left goes on being heard over what comes), or earlier with
 * less than 0 (a J cut: what comes is heard first). `by` is from the picture's cut, however the
 * sound was cut before. The sounds go on tracks of their own and cross over `fade` frames, as
 * long as the pictures do when it is not given. Gives [film, how many frames it came to].
 */
export function splitCut(film, id, by, { fade } = {}) {
    const start = new Draft(film).find(id), { clip } = start, before = joinedTo(start.track.clips, start.index);
    if (!before) throw new Error('film: a cut in two needs a clip that ends where this one begins');
    const heard = (c) => { const m = film.media[c.media]; return !!m && m.kind === 'video' && m.sound !== false && c.gain !== null; };
    const rate = rateOf(film), free = (t, from, to) => !t.clips.some((c) => c.at < to && endOf(c) > from);
    let a = soundOf(film, before.id), b = soundOf(film, id);
    // Beside the other's sound where there is room for it, so that the two can cross.
    const beside = (other, c) => {
        const t = other && findClip(film, other.id).track;
        return t && !t.locked && free(t, c.at, endOf(c)) ? t.id : null;
    };
    const apart = (c, other) => {
        let to = beside(other, c), made;
        if (!to) {
            const t = film.tracks.find((x) => x.kind === 'sound' && !x.locked && free(x, before.at, endOf(clip)));
            if (t) to = t.id; else [film, to] = addTrack(film, 'sound', { name: 'Sound of the picture' }, 0);
        }
        [film, made] = detachSound(film, c.id, to);
        return findClip(film, made).clip;
    };
    if (!a && heard(before)) a = apart(before, b);
    if (!b && heard(clip)) b = apart(clip, a);
    if (!a && !b) return [film, 0];
    const target = clip.at + whole(by), now = (s) => findClip(film, s.id), joined = a && b && now(a).track === now(b).track && endOf(now(a).clip) === now(b).clip.at;
    if (joined) {
        film = roll(film, b.id, target - now(b).clip.at);
        const len = fade === undefined ? (clip.enter ? clip.enter.len : Math.round(rate * 0.08)) : fade;
        film = setEnter(film, b.id, len > 0 ? { kind: 'dissolve', len } : null);
    } else {
        // The one that gives way goes first.
        const tail = () => { if (a) film = trim(film, a.id, 'tail', target - endOf(now(a).clip)); }, head = () => { if (b) film = trim(film, b.id, 'head', target - now(b).clip.at); };
        if (b && target > now(b).clip.at) { head(); tail(); } else { tail(); head(); }
    }
    return [film, (b ? now(b).clip.at : endOf(now(a).clip)) - clip.at];
}

// ── Cutting to times ────────────────────────────────────────────────────────

/** Roll each cut of a track to the nearest of some frames (beats), if one is within so many frames. */
export function snapCuts(film, trackId, frames, { within = 6 } = {}) {
    const at = frames.map(whole).sort((a, b) => a - b), used = new Set();
    for (const { id } of trackOf(film, trackId).clips.slice()) {
        const { track, index, clip } = findClip(film, id);
        if (!joinedTo(track.clips, index)) continue;
        let best = null;
        for (const f of at) if (!used.has(f) && Math.abs(f - clip.at) <= within && (best === null || Math.abs(f - clip.at) < Math.abs(best - clip.at))) best = f;
        if (best === null) continue;
        used.add(best);
        film = roll(film, id, best - clip.at);
    }
    return film;
}

/**
 * Lay shots on a track one after another, each from one of `frames` (beats, or any
 * places) to the next, or every `every`th: [film, ids]. `shots` are clips without `at`
 * and `len`, gone round again when there are more places than shots. One whose file is
 * too short is slowed down to last.
 */
export function montage(film, trackId, shots, frames, { every = 1 } = {}) {
    const at = [...new Set(frames.map(whole))].sort((a, b) => a - b).filter((_, i) => i % every === 0), ids = [];
    for (let i = 0; i + 1 < at.length && shots.length; i++) {
        const shot = { ...shots[i % shots.length], id: undefined, len: at[i + 1] - at[i] };
        let [next, id] = place(film, trackId, shot, { at: at[i] });
        const { clip } = findClip(next, id);
        if (clip.len < shot.len) {
            next = retime(next, id, (isKeyed(clip.speed) || !clip.speed ? 1 : clip.speed) * clip.len / shot.len, { keep: 'source' });
            // To the frame: what rounding left.
            const made = findClip(next, id).clip;
            next = trim(next, id, 'tail', shot.len - made.len);
        }
        film = next;
        ids.push(id);
    }
    return [film, ids];
}

// ── Markers ─────────────────────────────────────────────────────────────────

/** With markers at frames (beats, cuts); `name` tells sets apart, and one of the same name goes first. */
export function setMarkers(film, name, frames) {
    const markers = film.markers.filter((m) => m.name !== name).concat(frames.map((at) => ({ at: whole(at), name })));
    return { ...film, markers: markers.sort((a, b) => a.at - b.at) };
}

/** Put an unnamed marker at a frame, or take the one there away. */
export function toggleMarker(film, at) {
    const there = film.markers.some((m) => m.at === at && !m.name);
    const markers = there ? film.markers.filter((m) => m.at !== at || m.name) : film.markers.concat({ at });
    return { ...film, markers: markers.sort((a, b) => a.at - b.at) };
}
