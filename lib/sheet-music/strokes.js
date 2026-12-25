// strokes.js — a part as its player has it: what is struck, ties taken together, by hand;
// and lines written back into a score's bars whatever their times and keys.

import { F, Sheet, ZERO } from '/lib/compose/core.js';

const S = bro.score;

/** The number of a part, by its number or name. */
export function partNumber(score, part) {
    const i = typeof part === 'number' ? part : score.parts.findIndex((p) => p.name === part);
    if (!score.parts[i]) throw new RangeError(`lib/sheet-music: there is no part '${part}': ${score.parts.map((p) => p.name).join(', ')}`);
    return i;
}

/**
 * What a part strikes, in the order of time: [{time, length (whole notes, exact), from, to
 * (quarters), bar, at, voice, staff, event, notes: [{midi, pitch, length}]}], notes tied over
 * being one.
 */
export function strokesOf(score, part) {
    const held = new Map(), out = [];
    for (const x of score.events(partNumber(score, part))) {
        if (x.event.grace || !x.event.notes.length) continue;
        const end = x.time.add(x.event.length), s = { time: x.time, bar: x.bar, at: x.at, voice: x.voice, staff: x.voice >> 2, event: x.event, notes: [] };
        for (const n of x.event.notes) {
            const midi = S.midiOf(n), id = `${x.voice}/${midi}`, was = held.get(id);
            if (was && was.end.eq(x.time)) { was.end = end; was.length = end.sub(was.from); if (!n.tie) held.delete(id); continue; }
            const note = { midi, pitch: { step: n.step, alter: n.alter, octave: n.octave }, from: x.time, end, length: x.event.length };
            s.notes.push(note);
            if (n.tie) held.set(id, note); else held.delete(id);
        }
        if (s.notes.length) out.push(s);
    }
    for (const s of out) { s.length = s.notes.reduce((a, n) => (n.length.cmp(a) > 0 ? n.length : a), ZERO); s.from = s.time.valueOf() * 4; s.to = s.time.add(s.length).valueOf() * 4; }
    return out.sort((a, b) => a.time.cmp(b.time) || a.voice - b.voice);
}

const pen = new Sheet({ parts: ['Piano'] });
/** Lines put into a part's bars, as {voice: notes}, each note {at, length, notes: [pitch]} from the score's beginning. Every bar is full after it. */
export function writeLanes(score, part, lanes) {
    for (const b of part.bars) b.voices = Array.from({ length: (part.staves - 1) * 4 + 1 }, () => []);
    for (let v = 0; v < part.staves * 4; v++) if (lanes[v] || v % 4 === 0) pen.lay(score, part, v, (lanes[v] || []).map((n) => Object.assign({ slurStart: [], slurEnd: [] }, n)));
}

/** Ties that lead to nothing are taken off. */
export function tidyTies(score) {
    const last = new Map();
    const loose = (e, next) => { for (const n of e.notes) if (n.tie && !(next && next.notes.some((m) => S.midiOf(m) === S.midiOf(n)))) n.tie = false; };
    for (const x of score.events()) { if (x.event.grace) continue; const id = `${x.part}/${x.voice}`; if (last.has(id)) loose(last.get(id), x.event); last.set(id, x.event); }
    for (const e of last.values()) loose(e, null);
}

/** Where the beats of a bar are, in whole notes: threes of eighths in 6/8. */
export function beatsOf(bar) {
    const { beats, unit } = bar.time, count = beats.reduce((a, b) => a + b, 0), step = unit >= 8 && count % 3 === 0 ? F(3, unit) : F(1, unit), out = [];
    for (let at = ZERO; at.cmp(bar.length) < 0; at = at.add(step)) out.push(at);
    return out;
}
