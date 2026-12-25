// lines.js — cutting and joining lines of lib/compose at bar lines and at moments.

import { F, Line, ZERO, bassIn, chordAt, midi, min, tonesIn } from '/lib/compose/core.js';

/** Quarters as an exact length in whole notes. */
export const W = (quarters) => F(Math.round(quarters * 8), 32);

/** A line repeated or cut to last just so long. */
export function fill(l, span) {
    if (!l.span.n) return new Line([], span);
    let out = l;
    while (out.span.cmp(span) < 0) out = out.then(l);
    return out.span.eq(span) ? out : out.cut(ZERO, span);
}
/** One line in some stretches and another in the rest: `spans` are [{from, to, on}] one after another; null is silence. */
export function either(spans, on, off) {
    return new Line([], ZERO).then(...spans.map((s) => { const l = s.on ? on : off; return l ? l.cut(s.from, s.to) : new Line([], s.to.sub(s.from)); }));
}
/** Bars (each with `at` and `length`) as stretches where a test holds or not. */
export function stretches(bars, test) {
    const out = [];
    bars.forEach((b, i) => { const on = !!test(b, i), last = out[out.length - 1], to = b.at.add(b.length); if (last && last.on === on) last.to = to; else out.push({ from: b.at, to, on }); });
    return out;
}
/** Each bar of a line on its own, changed by `fn(line, bar, index)`, and joined again. */
export const byBar = (l, bars, fn) => new Line([], ZERO).then(...bars.map((b, i) => fn(l.cut(b.at, b.at.add(b.length)), b, i)));

/** Notes a second past which a tune is a second thing to follow beside a voice. */
export const BUSY = 1.6;

/** What is struck in a bar thinned to its first note and the one at its half, held. */
export function skeleton(l, bars) {
    const strong = bars.flatMap((b) => [b.at, b.at.add(b.length.div(F(2)))]), last = bars[bars.length - 1], end = last.at.add(last.length), out = [];
    for (let i = 0; i < strong.length; i++) {
        const to = strong[i + 1] || end, here = l.notes.filter((n) => n.at.cmp(strong[i]) >= 0 && n.at.cmp(to) < 0), before = out[out.length - 1];
        // The longest speaks for the others.
        const n = here.reduce((a, b) => (!a || b.length.cmp(a.length) > 0 ? b : a), null);
        if (!n) { if (before && l.at(strong[i])) before.length = to.sub(before.at); continue; }
        if (before && midi(before.notes[0]) === midi(n.notes[0]) && before.at.add(before.length).eq(strong[i]) && before.length.cmp(F(1, 2)) <= 0) { before.length = to.sub(before.at); continue; }
        out.push({ at: strong[i], length: to.sub(strong[i]), notes: n.notes.map((p) => Object.assign({}, p)) });
    }
    return new Line(out, l.span);
}

/** What sounds at a moment struck there, with an accent: a note held over it is struck again. */
export function restrike(l, at, touch) {
    const out = [];
    for (const n of l.notes) {
        const end = n.at.add(n.length);
        if (n.at.cmp(at) > 0 || end.cmp(at) <= 0) { out.push(n); continue; }
        const struck = Object.assign({}, n, { at, length: end.sub(at) }, touch ? { articulations: [touch] } : null);
        if (n.at.cmp(at) < 0) { out.push(Object.assign({}, n, { length: at.sub(n.at), close: 0, open: 0 })); struck.open = struck.close = 0; }
        out.push(struck);
    }
    return new Line(out, l.span);
}
/** A note or chord put in at a moment, for which the line stops. */
export function putIn(l, note) {
    const end = note.at.add(note.length), out = [];
    for (const n of l.notes) {
        if (n.at.cmp(note.at) >= 0 && n.at.cmp(end) < 0) continue;
        out.push(n.at.cmp(note.at) < 0 && n.at.add(n.length).cmp(note.at) > 0 ? Object.assign({}, n, { length: note.at.sub(n.at), close: 0, open: 0 }) : n);
    }
    out.push(Object.assign({}, note, { length: min(end, l.span).sub(note.at) }));
    return new Line(out.sort((a, b) => a.at.cmp(b.at)), l.span);
}
/** The last bar as one held note: what the line is on there. With `fermata` for as long as the hand is up. */
export function settle(l, bar, fermata) {
    const n = l.at(bar.at) || l.notes.find((x) => x.at.cmp(bar.at) >= 0);
    if (!n) return l;
    const out = l.notes.filter((x) => x.at.cmp(bar.at) < 0).map((x) => (x.at.add(x.length).cmp(bar.at) > 0 ? Object.assign({}, x, { length: bar.at.sub(x.at), close: 0, open: 0 }) : x));
    out.push(Object.assign({ at: bar.at, length: bar.length, notes: n.notes.map((p) => Object.assign({}, p)) }, fermata ? { fermata: true } : null));
    return new Line(out, l.span);
}

/** A line for two staves: what lies from C4 up, and what lies below. */
export const apart = (l) => [(p) => midi(p) >= 60, (p) => midi(p) < 60].map((side) => new Line(l.notes.map((n) => Object.assign({}, n, { notes: n.notes.filter(side) })).filter((n) => n.notes.length), l.span));

const PLAIN = (p) => ({ step: p.step, alter: p.alter, octave: p.octave });
/** What a bell, a harp or a drum strikes at a moment: the chord there, open and bright, as far as it goes for the instrument. */
export function stroke(harmony, at, length, instrument) {
    const info = bro.score.instrumentInfo(instrument), { chord } = chordAt(harmony, at), [low, high] = info.easy;
    let notes;
    if (info.family === 'drums') notes = [bro.score.spell(49, 0)];
    else if (info.name === 'timpani') notes = bassIn(chord, 41, 57).slice(0, 1);
    else if (['glockenspiel', 'tubular bells'].includes(info.name)) notes = tonesIn(chord, low, low + 12, [1]).slice(0, 1);
    else {
        const from = Math.max(low, Math.min(60, high - 26)), all = tonesIn(chord, from, from + 26, [1, 3, 5]), roots = all.filter((p) => p.degree === 1), third = all.filter((p) => p.degree === 3);
        notes = [roots[0], third[third.length - 1], roots[roots.length - 1]].filter(Boolean);
    }
    notes = notes.map(PLAIN).sort((a, b) => midi(a) - midi(b)).filter((p, i, all) => !i || midi(p) !== midi(all[i - 1]));
    return { at, length, notes, articulations: ['accent'] };
}
