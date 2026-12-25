// lane.js — one voice in one bar, as a list of events that always fills the bar.
// Everything the editor does to notes comes down to `write`: put these events
// over this stretch, shorten what ran into it, and fill what is left with rests.

const S = bro.score;
export const F = S.fraction;
export const ZERO = F(0);

const some = (list) => !!(list && list.length);

/** A rest that says nothing but that there is silence. */
export const isPlainRest = (e) => !e.notes.length && !e.grace && !e.hidden && !e.fermata && !some(e.lyrics) && !some(e.slurStart) && !some(e.slurEnd);

export const barRest = (bar, staff) => S.event([], 1, 0, { length: bar.length, wholeBar: true, staff: staff || 0 });
export const rests = (at, length, time, staff) => S.values(at, length, time).map((v) => S.event([], v.base, v.dots, { staff: staff || 0 }));

/** What an event has beside its notes and its value. */
export function extras(e) {
    const more = Object.assign({}, e);
    for (const k of ['notes', 'base', 'dots', 'length', 'tuplet', 'grace', 'wholeBar']) delete more[k];
    return more;
}

/** The length of a value, in a tuplet or not. */
export const lengthOf = (base, dots, tuplet) => S.event([], base, dots || 0, tuplet ? { tuplet: { n: tuplet.n, of: tuplet.of } } : {}).length;

/** The sum of a voice. */
export const sumOf = (voice) => voice.reduce((a, e) => (e.grace ? a : a.add(e.length)), ZERO);

/** The voice as pieces that hold together: an event with the grace notes before it, or a tuplet. */
export function segments(voice) {
    const out = [];
    let at = ZERO, before = [], group = null;
    for (const e of voice) {
        if (e.grace) { before.push(e); continue; }
        const end = at.add(e.length);
        if (e.tuplet) {
            if (!group || e.tuplet.start) { group = { at, end, events: [], tuplet: { n: e.tuplet.n, of: e.tuplet.of } }; out.push(group); }
            group.events.push(...before, e);
            group.end = end;
            if (e.tuplet.stop) group = null;
        } else {
            group = null;
            out.push({ at, end, events: [...before, e], tuplet: null });
        }
        before = [];
        at = end;
    }
    if (before.length && out.length) out[out.length - 1].events.push(...before);
    return out;
}

/** The beginning of a piece that something is put over. */
function shortened(seg, length, time, staff) {
    const e = seg.events.find((x) => !x.grace);
    if (seg.tuplet || !e.notes.length) return rests(seg.at, length, time, staff);
    const notes = e.notes.map((n) => Object.assign({}, n, { tie: false }));
    return [...seg.events.filter((x) => x.grace), ...S.events(notes, seg.at, length, time, extras(e))];
}

/**
 * The voice with `fresh` in the place of what was between `from` and `to`. A note
 * that ran into it ends there; what stuck out behind it is a rest; a tuplet it
 * touches goes as a whole.
 */
export function write(voice, bar, from, to, fresh, staff) {
    const out = [], list = voice.length ? segments(voice) : [{ at: ZERO, end: bar.length, events: [barRest(bar, staff)], tuplet: null }];
    let done = false;
    const add = () => { if (!done) out.push(...fresh); done = true; };
    for (const s of list) {
        if (s.end.cmp(from) <= 0) { out.push(...s.events); continue; }
        if (s.at.cmp(to) >= 0) { add(); out.push(...s.events); continue; }
        if (s.at.cmp(from) < 0) out.push(...shortened(s, from.sub(s.at), bar.time, staff));
        add();
        if (s.end.cmp(to) > 0) out.push(...rests(to, s.end.sub(to), bar.time, staff));
    }
    add();
    return tidy(out, bar, staff);
}

/** Rests that follow each other as the fewest that show the beat. With `collapse`, a tuplet of rests is a rest too. */
export function tidy(voice, bar, staff, collapse) {
    const out = [];
    let run = null;
    const flush = () => { if (run) out.push(...rests(run.at, run.end.sub(run.at), bar.time, staff)); run = null; };
    for (const s of segments(voice)) {
        if (s.events.every(isPlainRest) && (!s.tuplet || collapse)) {
            if (run) run.end = s.end; else run = { at: s.at, end: s.end };
        } else {
            flush();
            out.push(...s.events);
        }
    }
    if (run && !out.length && run.at.n === 0 && run.end.eq(bar.length)) return [barRest(bar, staff)];
    flush();
    return out;
}

/** Rests up to the end of the bar. */
export function filled(voice, bar, staff) {
    const sum = sumOf(voice);
    if (sum.n === 0) return [barRest(bar, staff)];
    return sum.cmp(bar.length) < 0 ? [...voice, ...rests(sum, bar.length.sub(sum), bar.time, staff)] : voice;
}

const spanning = (events) => { const l = events.filter((e) => !e.grace); l.forEach((e, i) => { e.tuplet = { n: e.tuplet.n, of: e.tuplet.of }; if (i === 0) e.tuplet.start = true; if (i === l.length - 1) e.tuplet.stop = true; }); return events; };

/** A voice with an event put inside one of its tuplets, at the start of one of its notes. */
export function writeInTuplet(voice, seg, at, event) {
    const end = at.add(event.length), { n, of } = seg.tuplet, fresh = [];
    if (end.cmp(seg.end) > 0) throw new RangeError('That is longer than what is left of the tuplet');
    let t = seg.at, done = false, before = [];
    for (const e of seg.events) {
        if (e.grace) { before.push(e); continue; }
        const stop = t.add(e.length);
        if (t.cmp(at) < 0 || t.cmp(end) >= 0) fresh.push(...before, e);
        else {
            if (!done) { fresh.push(...before, event); done = true; }
            // What is left of a longer one, as rests of the same tuplet.
            if (stop.cmp(end) > 0) for (const v of S.values(0, stop.sub(end).mul(F(n, of)), '4/4')) fresh.push(S.event([], v.base, v.dots, { tuplet: { n, of }, staff: event.staff }));
        }
        before = [];
        t = stop;
    }
    fresh.push(...before);
    spanning(fresh);
    return segments(voice).flatMap((s) => (s.at.eq(seg.at) ? fresh : s.events));
}

/** A tuplet of `n` in the time of `of`, over a length; the first of them has the notes. */
export function tupletOf(notes, length, n, of, more) {
    const one = length.div(F(of)), v = S.values(0, one, '4/4');
    if (v.length !== 1) throw new RangeError(`${n} in the time of ${of} does not go into that value`);
    const out = [];
    for (let i = 0; i < n; i++) out.push(S.event(i ? [] : notes, v[0].base, v[0].dots, Object.assign({}, i ? { staff: more && more.staff || 0 } : more, { tuplet: { n, of } })));
    return spanning(out);
}
