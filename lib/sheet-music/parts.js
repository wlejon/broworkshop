// parts.js — one player's music out of a score: for the instrument they have, in its clefs, with
// what is written for all, and bars of rest counted instead of drawn.
//
//   const mine = partFor(piece, 'Oboe', { for: 'Clarinet' });
//   mine.score;        // a score of one part, at sounding pitch; it is drawn and exported as written for a clarinet

import { cheapest, lineOf } from '/lib/compose/core.js';
import { playable } from './playable.js';
import { partNumber } from './strokes.js';

const S = bro.score;
const TEMPO = /\b(rit|rall|ritard|accel|allarg|string|smorz|calando|a tempo|tempo primo)/i;
/** Clefs a player of each reads, the first the usual one; and the lowest line of each, C0 being 0. */
const CLEFS = { cello: ['bass', 'tenor', 'treble'], viola: ['alto', 'treble'], bassoon: ['bass', 'tenor'], trombone: ['bass', 'tenor'], 'bass trombone': ['bass'] }, FOOT = { treble: 30, bass: 18, alto: 24, tenor: 22 };

/**
 * A part for a player: {score (of it alone), instrument, changes, findings}. `for` names another
 * instrument that is to play it. The other options are those of `playable`.
 */
export function partFor(score, part, options) {
    const o = options || {}, i = partNumber(score, part), s = score.clone(), from = s.parts[i];
    // What is said about the tempo over another part holds for all.
    s.parts.forEach((q, k) => { if (k !== i) q.bars.forEach((b, n) => { for (const m of b.marks) if (m.kind === 'words' && TEMPO.test(m.text) && !from.bars[n].marks.some((x) => x.kind === 'words' && TEMPO.test(x.text))) from.bars[n].marks.push(Object.assign({}, m, { staff: 0 })); }); });
    let p = from;
    if (o.for) {
        const info = S.instrumentInfo(o.for);
        if (!info) throw new RangeError(`lib/sheet-music: there is no instrument '${o.for}'`);
        p = new S.Part({ name: o.for, instrument: info.name, volume: from.volume });
        if (p.percussion !== from.percussion) throw new RangeError(`lib/sheet-music: ${from.name} and ${o.for} do not play from the same music`);
        if (p.staves < from.staves) throw new RangeError(`lib/sheet-music: ${from.name} is written on ${from.staves} staves and ${o.for} reads ${p.staves}: take one of its hands, or \`pianoReduction\``);
        p.bars = from.bars;
        for (const b of p.bars) { b.clefs = []; while (b.voices.length < (p.staves - 1) * 4 + 1) b.voices.push([]); }
        p.bars.forEach((b, n) => { for (let v = 0; v < p.staves; v++) if (!b.voices[v * 4].length) b.voices[v * 4] = [S.event([], 1, 0, { length: s.bars[n].length, wholeBar: true, staff: v })]; });
    }
    s.parts = [p];
    const made = playable(s, 0, o);
    clefsFor(made.score.parts[0]);
    return { score: made.score, name: p.name, instrument: p.instrument, changes: made.changes, findings: made.findings };
}
/** Every part of a score, each for its player. */
export const partsOf = (score, options) => score.parts.map((p, i) => partFor(score, i, options));

/** Clefs that keep notes on the staff, bar by bar, changed only when it is worth it. What is written there already stays. */
export function clefsFor(part) {
    if (part.percussion || part.bars.some((b) => b.clefs.length)) return;
    for (let staff = 0; staff < part.staves; staff++) {
        const reads = part.staves > 1 ? (part.clefs[staff] === 'bass' ? ['bass', 'treble'] : part.clefs[staff] === 'treble' ? ['treble', 'bass'] : null) : CLEFS[part.instrument];
        if (!reads || reads.length < 2) continue;
        const back = part.transpose ? part.transpose.steps : 0, lines = part.bars.map((b) => b.voices.slice(staff * 4, staff * 4 + 4).flat().flatMap((e) => e.notes.map((n) => lineOf(n) - back)));
        const off = (clef, l) => Math.max(0, Math.floor((FOOT[clef] - l) / 2), Math.floor((l - FOOT[clef] - 8) / 2));
        const way = cheapest(lines.map(() => reads), (c, b) => (lines[b].length ? lines[b].reduce((a, l) => a + off(c, l), 0) / lines[b].length + (c === reads[0] ? 0 : 0.35) : 0), (a, b) => (a === b ? 0 : 2.2));
        way.forEach((c, b) => { if (!b) part.clefs[staff] = c; else if (c !== way[b - 1]) part.bars[b].clefs.push({ at: S.fraction(0), staff, clef: c }); });
    }
}

const quiet = (list) => list.every((v) => v.every((e) => !e.notes.length && !e.fermata));
/**
 * A part for the page, runs of empty bars as one: {score, rests: [{bar, count}], first}, `first`
 * having for each bar the number it had. Nothing is run over that a player has to see: a change
 * of key, time or tempo, a letter, a repeat.
 */
export function gathered(score) {
    const s = score.clone(), p = s.parts[0], keep = [], count = [];
    score.bars.forEach((_, i) => {
        const b = s.bars[i], own = p.bars[i], before = s.bars[i - 1], last = keep[keep.length - 1];
        const joins = i && quiet(own.voices) && quiet(p.bars[i - 1].voices) && !b.tempos.length && !b.marks.length && !b.repeatStart && !b.ending && !before.ending && !own.marks.length && !own.clefs.length && !own.chords.length
            && !before.barline && !before.repeatEnd && b.length.eq(before.length) && b.time.unit === before.time.unit && b.time.beats.join() === before.time.beats.join() && b.key.fifths === before.key.fifths;
        if (!joins) { keep.push(i); count.push(1); return; }
        count[count.length - 1]++;
        // The line after the last of them.
        Object.assign(s.bars[last], { barline: b.barline, repeatEnd: b.repeatEnd });
    });
    const placeOf = (old) => { let k = keep.length - 1; while (k && keep[k] > old) k--; return k; }, numbers = keep.map((i) => score.bars[i].number), rests = [];
    for (const b of p.bars) for (const m of b.marks) if (m.end) m.end.bar = placeOf(m.end.bar);
    s.bars = keep.map((i) => s.bars[i]);
    p.bars = keep.map((i) => p.bars[i]);
    count.forEach((n, bar) => { if (n > 1) { rests.push({ bar, count: n }); p.bars[bar].voices = p.bars[bar].voices.map((v, k) => (k % 4 ? [] : [S.event([], 1, 0, { length: s.bars[bar].length, wholeBar: true, hidden: true, staff: k >> 2 })])); } });
    s.retime();
    s.bars.forEach((b, i) => { b.number = numbers[i]; });
    return { score: s, rests, first: keep };
}
