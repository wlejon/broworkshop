// edit.js — changes to a score, each leaving its bars full.
//
//   import { put, remove, change, toneAt } from '/lib/score/edit.js';
//   const next = put(score, { b: 2, v: 'rh', t: 0 }, { base: 4, dots: 0, notes: [{ p: 36, alter: 0 }] });
//   next;                                   // { b, v, t }: just after it, over the bar's line if need be
//   change(score, { b: 2, v: 'rh', t: 0 }, (e) => { e.marks = ['staccato']; });
//
// A place is { b, v, t }: a bar, a voice, ticks into the bar. They change the score they are given; undo is
// a copy kept from before (lib/kit/history.js snapshot).
import { QUARTER, STAFF, VOICES, barTicks, emptyBar, keyAlter, restsFor, settle, ticksOf } from './score.js';

const rests = (from, to, bar) => restsFor(from, to, bar).map((r) => ({ base: r.base, dots: r.dots, notes: [], rest: true }));
/** A voice's events in a bar; one that has none is given its rests first. */
export function eventsOf(score, { b, v }) { const bar = score.bars[b]; if (!bar.voices[v]?.length) { bar.voices[v] = rests(0, barTicks(bar), bar); settle(bar, v); } return bar.voices[v]; }
/** The event sounding at a place, and where it is in its bar's list: { e, i }. */
export function at(score, place) { const es = score.bars[place.b]?.voices[place.v] ?? [], i = es.findIndex((e) => place.t >= e.t - 0.5 && place.t < e.t + e.ticks - 0.5); return i < 0 ? null : { e: es[i], i }; }
/** The place of the event after, or before; null at the piece's ends. */
export function step(score, place, by) {
    let { b, v, t } = place; const here = at(score, place);
    if (by > 0) { t = here ? here.e.t + here.e.ticks : barTicks(score.bars[b]); if (t >= barTicks(score.bars[b]) - 0.5) { if (++b >= score.bars.length) return null; t = 0; } return { b, v, t }; }
    if (t > 0.5) { const es = score.bars[b].voices[v] ?? [], before = es.filter((e) => e.t < t - 0.5).at(-1); return { b, v, t: before?.t ?? 0 }; }
    if (--b < 0) return null; return { b, v, t: score.bars[b].voices[v]?.at(-1)?.t ?? 0 };
}

/** What a page's line or space is in a key: its letter and the key's sharp or flat, with one already met in the bar kept. */
export function toneAt(score, { b, v, t }, p) {
    let alter = keyAlter(score.bars[b].key, ((p % 7) + 7) % 7), when = -1;
    for (const w of VOICES) if (STAFF[w] === STAFF[v]) for (const e of score.bars[b].voices[w] ?? []) if (e.t < t - 0.5 && e.t >= when) for (const n of e.notes) if (n.p === p) { alter = n.alter; when = e.t; }
    return { p, alter };
}

/** Puts a note, chord or rest at a place, over what is there; what it cuts short is filled with rests, and what goes over the bar is tied on. */
export function put(score, place, { base, dots = 0, notes = [], rest = !notes.length, ...more }) {
    let { b, v, t } = place, left = ticksOf(base, dots), first = true; const here = at(score, place);
    // In the middle of a triplet, one of its own length takes one's place there.
    if (here?.e.tuplet && Math.abs(here.e.t - t) < 1 && here.e.base === base && here.e.dots === dots) { const e = { base, dots, notes: notes.map((n) => ({ ...n })), tuplet: here.e.tuplet, ...(rest ? { rest: true } : {}), ...more }; score.bars[b].voices[v][here.i] = e; settle(score.bars[b], v); return step(score, place, 1) ?? place; }
    // Any other goes over the triplet, from its beginning.
    if (here?.e.tuplet) t = score.bars[b].voices[v].find((e) => e.tuplet?.id === here.e.tuplet.id).t;
    while (left > 0.5) {
        if (b >= score.bars.length) addBar(score);
        const bar = score.bars[b], whole = barTicks(bar), take = Math.min(left, whole - t), es = eventsOf(score, { b, v }), end = t + take, out = [];
        // A triplet cut into goes as a whole.
        let to = end; for (const e of es) if (e.tuplet && e.t < end - 0.5) { const l = es.filter((q) => q.tuplet?.id === e.tuplet.id).at(-1); if (l.t + l.ticks > t + 0.5) to = Math.max(to, l.t + l.ticks); }
        const head = es.filter((e) => e.t + e.ticks <= t + 0.5), tail = es.filter((e) => e.t >= to - 0.5), cut = es.find((e) => e.t < t - 0.5 && e.t + e.ticks > t + 0.5);
        const start = head.length ? head.at(-1).t + head.at(-1).ticks : 0, stop = tail[0]?.t ?? whole;
        if (t > start + 0.5) out.push(...(cut && !cut.rest ? pieces(start, t, bar, cut) : rests(start, t, bar)));
        const mine = first && Math.abs(take - left) < 0.5 ? [{ base, dots, notes: notes.map((n) => ({ ...n })), ...(rest ? { rest: true } : {}) }] : rest ? rests(t, end, bar) : pieces(t, end, bar, { notes });
        if (first) Object.assign(mine[0], more); if (!rest && left - take > 0.5) for (const n of mine.at(-1).notes) n.tie = true;
        out.push(...mine); if (stop > end + 0.5) out.push(...rests(end, stop, bar));
        bar.voices[v] = [...head, ...out, ...tail]; settle(bar, v); left -= take; t = end; first = false; if (t >= whole - 0.5) { b++; t = 0; }
    }
    loose(score, v); if (b >= score.bars.length) addBar(score); return { b, v, t };
}
// One sound over a stretch of a bar, in as many tied notes as that takes to write.
const pieces = (from, to, bar, e) => { const ls = rests(from, to, bar); return ls.map((r, i) => ({ ...(i ? {} : e), base: r.base, dots: r.dots, rest: undefined, tuplet: undefined, notes: e.notes.map((n) => ({ ...n, tie: i < ls.length - 1 || undefined })) })); };
// A tie to a note that is no longer there goes.
function loose(score, v) {
    const es = score.bars.flatMap((bar) => bar.voices[v]?.length ? bar.voices[v] : [null]);
    es.forEach((e, i) => { for (const n of e?.notes ?? []) if (n.tie && !es[i + 1]?.notes.some((m) => m.p === n.p && m.alter === n.alter)) delete n.tie; });
}

/** Lets a function change the event at a place (its notes, marks, ...), and tidies up after it. False where there is none. */
export function change(score, place, fn) { const here = at(score, place); if (!here) return false; fn(here.e); if (!here.e.notes.length) { here.e.rest = true; for (const k of ['marks', 'slur', 'grace']) delete here.e[k]; } settle(score.bars[place.b], place.v); loose(score, place.v); return true; }
/** A note more in a chord, or, where it has it, one less. A rest becomes the note. */
export function toggleNote(score, place, note) { return change(score, place, (e) => { const i = e.notes.findIndex((n) => n.p === note.p); if (i >= 0) e.notes.splice(i, 1); else { e.notes.push({ ...note }); e.notes.sort((a, b) => a.p - b.p); delete e.rest; delete e.hidden; } }); }
/** A rest for what is there, joined to the rests beside it; a chord's one note when `p` is given. */
export function remove(score, place, p = null) {
    const here = at(score, place); if (!here) return false; if (p !== null && here.e.notes.length > 1) return change(score, place, (e) => { e.notes = e.notes.filter((n) => n.p !== p); });
    const bar = score.bars[place.b], es = bar.voices[place.v], [open, shut] = here.e.slur ?? [0, 0]; let { i } = here;
    // A slur that began or ended on it does so on its neighbour.
    const passOn = (from, by, k) => { for (let j = from; es[j]; j += by) if (es[j].notes.length) { es[j].slur ??= [0, 0]; es[j].slur[k]++; return; } }; if (open && !shut) passOn(i + 1, 1, 0); if (shut && !open) passOn(i - 1, -1, 1);
    if (here.e.tuplet) { const g = es.filter((e) => e.tuplet?.id === here.e.tuplet.id); if (g.some((e) => e !== here.e && e.notes.length)) { es[i] = { base: here.e.base, dots: here.e.dots, notes: [], rest: true, tuplet: here.e.tuplet }; settle(bar, place.v); loose(score, place.v); return true; } }
    let j = i + 1; const same = here.e.tuplet?.id; if (same) { while (es[i - 1]?.tuplet?.id === same) i--; while (es[j]?.tuplet?.id === same) j++; }
    while (es[i - 1]?.rest && !es[i - 1].tuplet) i--; while (es[j]?.rest && !es[j].tuplet) j++;
    es.splice(i, j - i, ...rests(es[i].t, es[j - 1].t + es[j - 1].ticks, bar)); settle(bar, place.v); loose(score, place.v);
    // Only rests, in a second voice: the voice goes.
    if (place.v.endsWith('2') && es.every((e) => e.rest)) delete bar.voices[place.v]; return true;
}
/** Another length for what is there; longer takes from what follows, shorter leaves a rest. */
export function setLength(score, place, base, dots = 0) { const here = at(score, place); if (!here) return false; const { notes, rest, marks, slur, loud, hair, hairEnd, words, grace, pedal, stem, clef } = here.e, more = Object.fromEntries(Object.entries({ marks, slur, loud, hair, hairEnd, words, grace, pedal, stem, clef }).filter(([, x]) => x !== undefined)); put(score, { ...place, t: here.e.t }, { base, dots, notes, rest, ...more }); return true; }

/** Three in the time of two, from a place, `base` each: rests to be filled, those notes that were there kept in order. */
export function tuplet(score, place, base, count = 3, into = 2) {
    const bar = score.bars[place.b], span = ticksOf(base) * into, es = eventsOf(score, place), here = at(score, place), t = here?.e.t ?? place.t; if (here?.e.tuplet || t + span > barTicks(bar) + 0.5) return false;
    const had = es.filter((e) => e.t >= t - 0.5 && e.t < t + span - 0.5 && e.notes.length).slice(0, count), id = Math.random(); for (const r of restsFor(t, t + span, bar)) put(score, { ...place, t: r.t }, { base: r.base, dots: r.dots });
    const now = bar.voices[place.v], i = now.findIndex((e) => Math.abs(e.t - t) < 0.5), j = now.findIndex((e) => e.t >= t + span - 0.5);
    now.splice(i, (j < 0 ? now.length : j) - i, ...Array.from({ length: count }, (_, k) => ({ base, dots: 0, notes: had[k]?.notes ?? [], ...(had[k] ? {} : { rest: true }), tuplet: { count, in: into, id } }))); settle(bar, place.v); loose(score, place.v); return true;
}

/** The events from one place to another in a voice, in order, notes and rests. */
export function between(score, a, z) { const [p, q] = a.b < z.b || a.b === z.b && a.t <= z.t ? [a, z] : [z, a], out = []; for (let b = p.b; b <= q.b; b++) for (const e of score.bars[b].voices[p.v] ?? []) if ((b > p.b || e.t >= p.t - 0.5) && (b < q.b || e.t <= q.t + 0.5)) out.push(e); return out; }
/** A slur over a stretch, or away with the one that is just that. */
export function slur(score, a, z) { const es = between(score, a, z).filter((e) => e.notes.length); if (es.length < 2) return false; const f = es[0], l = es.at(-1); f.slur ??= [0, 0]; l.slur ??= [0, 0]; const by = f.slur[0] && l.slur[1] ? -1 : 1; f.slur[0] += by; l.slur[1] += by; for (const e of [f, l]) if (!e.slur[0] && !e.slur[1]) delete e.slur; return true; }
/** Louder or softer over a stretch, or away with it. */
export function hairpin(score, a, z, sign) { const es = between(score, a, z); if (es.length < 2) return false; const f = es[0], l = es.at(-1), off = f.hair === sign; for (const e of es) { delete e.hair; if (e !== f) delete e.hairEnd; } if (off) delete l.hairEnd; else { f.hair = sign; if (!l.loud) l.hairEnd = true; } return true; }

/** A bar more: after bar `b`, or at the end. */
export function addBar(score, b = score.bars.length - 1) { const like = score.bars[b], bar = emptyBar(like); if (b === score.bars.length - 1 && like) { bar.end = like.end; like.end = '|'; } for (const v of ['rh', 'lh']) { bar.voices[v] = rests(0, barTicks(bar), bar); settle(bar, v); } score.bars.splice(b + 1, 0, bar); return b + 1; }
export function removeBar(score, b) { if (score.bars.length < 2) return false; const [gone] = score.bars.splice(b, 1); if (gone.end !== '|' && b === score.bars.length) score.bars.at(-1).end = gone.end; for (const v of VOICES) loose(score, v); return true; }
/** The key from a bar to the next change of it; the notes sound as they did unless `move` is given, which lets them follow it. */
export function setKey(score, b, key, move = false) { const was = score.bars[b].key; for (let i = b; i < score.bars.length && score.bars[i].key === was; i++) { score.bars[i].key = key; if (move) for (const v of VOICES) for (const e of score.bars[i].voices[v] ?? []) for (const n of e.notes) { const s = ((n.p % 7) + 7) % 7; if (n.alter === keyAlter(was, s)) n.alter = keyAlter(key, s); } } }
/** An empty piece for two hands. */
export function blank({ key = 0, time = [4, 4], bars = 8, title = '' } = {}) { const s = { title, subtitle: '', by: '', tempo: { words: '', beat: QUARTER, bpm: 96, shown: false }, bars: [{ ...emptyBar({ key, time }), end: '|]' }] }; for (const v of ['rh', 'lh']) { s.bars[0].voices[v] = rests(0, barTicks(s.bars[0]), s.bars[0]); settle(s.bars[0], v); } while (s.bars.length < bars) addBar(s); return s; }
