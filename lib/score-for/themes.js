// themes.js — a theme for each subject: two bars that can be known again, made from a mood
// or written on the page, and what becomes of it each time its subject is back.

import { Line, ZERO, dice, line, lineOf, onLine } from '/lib/compose/core.js';
import { divide } from '/lib/compose/develop.js';
import { vary } from '/lib/compose/melody.js';
import { W, fill } from './lines.js';

const S = bro.score;

// Bars as lengths in quarters, from still to lively.
const RHYTHMS = {
    '4/4': [[3, 1], [2, 2], [2, 1, 1], [1.5, 0.5, 2], [1, 1, 2], [1.5, 0.5, 1, 1], [0.5, 0.5, 1, 2], [1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 2], [0.5, 1, 0.5, 1, 1]],
    '3/4': [[2, 1], [1, 2], [1.5, 0.5, 1], [1, 0.5, 0.5, 1], [0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 1]],
    '2/4': [[1.5, 0.5], [1, 1], [0.5, 0.5, 1], [1, 0.5, 0.5]],
    '6/8': [[1.5, 1.5], [1.5, 1, 0.5], [1, 0.5, 1.5], [1, 0.5, 1, 0.5], [0.5, 0.5, 0.5, 1.5]],
};
const LONG = { '4/4': [1, 3], '3/4': [1, 2], '2/4': [1, 1], '6/8': [1, 0.5, 1.5] };

function inRhythm(bars, pitches) {
    const notes = [];
    let at = ZERO;
    for (const q of bars.flat()) { const length = W(q); notes.push({ at, length, notes: [Object.assign({}, pitches[notes.length % pitches.length])] }); at = at.add(length); }
    return new Line(notes, at);
}
const pick = (random, list, x) => list[Math.max(0, Math.min(list.length - 1, Math.round(x * (list.length - 1) + (random() - 0.5) * 3)))];

/**
 * A theme of two bars: {line, metre, key}. It is the best of a number tried: a range
 * of a fifth or so, one summit that is not its first note, a leap or two, a turn back after
 * each, two bars that are not alike, and a head like none of `others`.
 */
export function makeTheme(options) {
    const { metre, key, mood, seed = 1, others = [] } = options, random = dice(seed), k = S.key(key), tonic = lineOf(Object.assign(S.pitch(S.keyName(k).split(' ')[0]), { octave: 4 }));
    let best = null;
    for (let turn = 0; turn < 60; turn++) {
        const first = pick(random, RHYTHMS[metre], mood.lively), second = random() < 0.45 ? LONG[metre] : pick(random, RHYTHMS[metre], mood.lively * 0.6), count = first.length + second.length, at = [[0, 2, 4][Math.floor(random() * 3)]], bars = [first, second];
        let back = 0;
        while (at.length < count) {
            const last = at[at.length - 1];
            if (back) { at.push(last + back); back = 0; continue; }
            const way = random() < 0.5 ? -1 : 1, leap = random() < 0.12 + mood.leap * 0.35;
            at.push(last + way * (leap ? 2 + Math.floor(random() * 3) : 1));
            if (leap) back = -way;
        }
        const top = Math.max(...at), range = top - Math.min(...at), summits = at.filter((x) => x === top).length, leaps = at.slice(1).filter((x, i) => Math.abs(x - at[i]) > 1).length, home = (x) => [0, 2, 4].includes(((x % 7) + 7) % 7);
        let cost = Math.abs(range - 4 - mood.leap * 2) * 0.6 + (summits - 1) * 1.2 + (at[0] === top ? 1.5 : 0) + (at[count - 1] === top ? 0.8 : 0) + Math.abs(leaps - 1 - mood.leap) * 0.7 + (home(at[count - 1]) ? 0 : 0.8) + (home(at[first.length]) ? 0 : 0.4) + (first.join() === second.join() ? 0.8 : 0) + (count < 4 ? 2 : 0) + random() * 0.4;
        const l = inRhythm(bars, at.map((x) => onLine(tonic + x, k)));
        for (const o of others) if (alike(l, o)) cost += 5;
        if (!best || cost < best.cost) best = { cost, l };
    }
    return { line: best.l, metre, key: S.keyName(k), made: true };
}
/** Whether two themes begin alike: the same rhythm, or the same ups and downs, over four notes. */
function alike(a, b) {
    const about = (l) => { const n = l.notes.slice(0, 4); return [n.map((x) => String(x.length)).join(), n.slice(1).map((x, i) => Math.sign(lineOf(x.notes[0]) - lineOf(n[i].notes[0]))).join()]; };
    const [r, c] = about(a), [s, d] = about(b);
    return r === s || c === d;
}

/** A theme as it is written on a page, in the piece's metre and key. */
export const writtenTheme = (text, metre, key) => ({ line: line(text, { time: metre }), metre, key: S.keyName(S.key(key)), made: false });

/** A theme in another metre: the same steps in a rhythm of that metre. */
export function inMetre(theme, metre) {
    if (theme.metre === metre) return theme.line;
    const n = theme.line.notes.length, list = RHYTHMS[metre], pairs = list.flatMap((a) => [LONG[metre], ...list].map((b) => [a, b])).sort((a, b) => Math.abs(a[0].length + a[1].length - n) - Math.abs(b[0].length + b[1].length - n));
    return inRhythm(pairs[0], theme.line.notes.map((x) => x.notes[0]));
}

/** `vary`, but nothing shorter or odder than sixteenths. */
function varied(l, key, seed) {
    for (let i = 0; i < 8; i++) { const v = vary(l, key, seed + i * 13); if (v.notes.every((n) => n.length.d <= 16 && n.at.d <= 16)) return v; }
    return l;
}

/**
 * What a scene says with a theme, an idea for each group of bars (as lengths): first the
 * theme itself, then what this visit does with it, last a close. `bar` is how long a bar
 * mostly is, `visit` counts from 0; `broad` has it in notes twice as long, for under a voice.
 */
export function ideasFor(theme, groups, options) {
    const { key, bar, visit = 0, seed = 1, closes = false, broad = false, lively = 0.5 } = options, base = broad ? theme.stretch(2) : theme;
    // Its first bar, and that again a step away.
    const steps = (by) => { const one = theme.cut(ZERO, bar); return one.then(one.along(key, by)); };
    const ways = [
        (j) => (j % 3 === 2 ? steps(-1) : base), (j) => (j % 2 ? varied(base, key, seed + j) : steps(1)),
        (j) => (j % 2 ? base.mirror(key) : varied(base, key, seed + j)), (j) => (j % 2 && lively > 0.5 ? divide(base, key) : base.mirror(key)),
    ];
    return groups.map((bars, j) => {
        const span = bars.reduce((a, b) => a.add(b), ZERO), last = bars[bars.length - 1], ending = closes && j === groups.length - 1, own = !j ? base : broad ? (j % 2 ? varied(base, key, seed + j) : base) : ways[visit % ways.length](j);
        if (!ending) return fill(own, span);
        // To its last bar in what it was saying, and that bar on one note.
        const before = span.sub(last), closing = new Line([{ at: ZERO, length: last, notes: [Object.assign({}, theme.notes[0].notes[0])] }], last);
        return before.n ? fill(own, before).then(closing) : closing;
    });
}

/** Bars in groups as long as an idea, the last taking what is left when that is short: numbers of bars. */
export function grouped(count, size) {
    const out = [];
    for (let left = count; left > 0;) { const n = left < size * 1.5 ? left : size; out.push(n); left -= n; }
    return out;
}
