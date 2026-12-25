// evaluate.js — what there is to see at a frame, as plain data.
//
//   evaluate(film, 120) → { frame, background, grade, layers: [...], captions: [...] }
//
// Every keyed value is by then a value, every clip's file a time in it, so that drawing
// (stage.js) knows nothing of time. A layer is a clip, or two in a transition:
//
//   { clip, track, kind, media, source, local, x, y, scale, rotate, opacity, ... }
//   { mix: 'dissolve', u: 0.4, a: layer | null, b: layer | null, spec }
//
// `u` goes from just above 0 to just below 1: a transition of n frames has n frames that
// are a mixture. The same film and frame give the same data always.

import { resolve } from './ease.js';
import { DEFAULTS, clipAt, endOf, isTimed, kindOf, mediaLength, sourceTime, transitionsOf } from './film.js';
import { clamp, rateOf } from './time.js';

// What evaluating a clip does not hand on, being of no use at one moment.
const DROPPED = new Set(['id', 'at', 'len', 'from', 'speed', 'enter', 'leave', 'gain', 'pan', 'fadeIn', 'fadeOut', 'name', 'media']);

/** A clip as it is `local` frames after its first: before 0 and after its end too, for transitions. */
export function layerAt(film, track, clip, local) {
    const layer = { clip: clip.id, track: track.id, kind: kindOf(film, track, clip), local, seconds: local / rateOf(film), len: clip.len / rateOf(film) };
    for (const k of ['x', 'y', 'scale', 'rotate', 'opacity', 'blur', 'fit', 'blend']) layer[k] = DEFAULTS[k];
    for (const k of Object.keys(clip)) if (!DROPPED.has(k) && clip[k] !== undefined) layer[k] = resolve(clip[k], local);
    if (clip.media !== undefined) layer.media = clip.media;
    if (isTimed(film, clip)) {
        // The middle of the frame: a file of the same rate then never shows a frame twice for rounding.
        const m = film.media[clip.media], half = m.kind === 'video' ? 0.5 / Math.max(rateOf(film), m.fps || 0) : 0, total = mediaLength(film, clip);
        layer.source = clamp(sourceTime(film, clip, local) + half, 0, total < Infinity ? Math.max(0, total - (half || 0)) : Infinity);
    }
    return layer;
}

/** Everything to be seen at a frame. */
export function evaluate(film, frame) {
    const out = { frame, seconds: frame / rateOf(film), background: film.background, grade: film.grade ? resolve(film.grade, frame) : null, layers: [], captions: [] };
    for (const track of film.tracks) {
        if (track.hidden) continue;
        if (track.kind === 'captions') {
            const c = track.clips[clipAt(track.clips, frame)];
            if (c) out.captions.push({ clip: c.id, track: track.id, text: resolve(c.text, frame - c.at), style: { ...track.style, ...c.style } });
            continue;
        }
        if (track.kind !== 'picture') continue;
        const t = transitionsNear(track, frame);
        if (t) {
            out.layers.push({
                mix: t.kind || 'dissolve', u: (frame - t.from + 1) / (t.to - t.from + 1), spec: t.spec,
                a: t.a && layerAt(film, track, t.a, frame - t.a.at), b: t.b && layerAt(film, track, t.b, frame - t.b.at),
            });
            continue;
        }
        const c = track.clips[clipAt(track.clips, frame)];
        if (c) out.layers.push(layerAt(film, track, c, frame - c.at));
    }
    return out;
}

const known = new WeakMap();

function transitionsNear(track, frame) {
    let list = known.get(track.clips);
    if (!list) known.set(track.clips, list = transitionsOf(track));
    let lo = 0, hi = list.length;
    while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (list[m].to <= frame) lo = m + 1; else hi = m;
    }
    return list[lo] && list[lo].from <= frame ? list[lo] : null;
}

/** Every clip there is something of to be seen or heard between two frames, handles of transitions included. */
export function clipsNear(film, from, to) {
    const out = [];
    for (const track of film.tracks) {
        const joins = new Map();
        for (const t of transitionsOf(track)) for (const c of [t.a, t.b]) if (c) {
            const r = joins.get(c.id) || [Infinity, -Infinity];
            joins.set(c.id, [Math.min(r[0], t.from), Math.max(r[1], t.to)]);
        }
        for (const clip of track.clips) {
            const [a, b] = joins.get(clip.id) || [Infinity, -Infinity];
            if (Math.min(a, clip.at) < to && Math.max(b, endOf(clip)) > from) out.push({ track, clip });
        }
    }
    return out;
}
