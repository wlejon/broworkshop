// melody.js — tunes from small ideas: an idea is a Line, and Line moves, turns and
// stretches it; here it is varied, fitted to chords, and strung into a melody with
// one summit. And lines against it, and figures for what accompanies.

import { F, Line, ZERO, chordAt, cheapest, dice, lineOf, midi, min, onLine, pc, tonesIn, touches } from './core.js';

const S = bro.score;

const beatLike = (t, beat) => t.div(beat).d === 1;

/**
 * A line made to agree with chords: notes that are struck on a beat or held go to
 * the nearest note of the chord, those between may pass by step; accidentals are the
 * chord's. `from` is where in the harmony the line begins, `beat` what is strong.
 */
export function fit(l, harmony, options) {
    const o = Object.assign({ key: 'C', from: ZERO, beat: '1/4', held: '1/4' }, options), key = S.key(o.key), beat = F(o.beat), held = F(o.held), start = F(o.from);
    const place = l.notes.map((n) => lineOf(n.notes[n.notes.length - 1]));
    const tones = l.notes.map((n) => S.chordNotes(chordAt(harmony, n.at.add(start)).chord));
    const inside = (at, i) => tones[i].some((t) => 'CDEFGAB'.indexOf(t.step) === ((at % 7) + 7) % 7);
    let moved = 0;
    l.notes.forEach((n, i) => {
        if (inside(place[i], i)) return;
        const strong = beatLike(n.at.add(start), beat) || n.length.cmp(held) >= 0, into = i ? Math.abs(place[i] - place[i - 1]) : 1, away = i + 1 < place.length ? Math.abs(place[i + 1] - place[i]) : 9;
        if (!strong && into <= 1 && away <= 1) return;
        // Towards where the line was going.
        const way = i && place[i] < place[i - 1] ? -1 : 1;
        for (const d of [way, -way, 2 * way, -2 * way]) if (inside(place[i] + d, i)) { place[i] += d; moved++; return; }
    });
    const out = l.map((n, i) => {
        const p = onLine(place[i], key), tone = tones[i].find((t) => t.step === p.step);
        if (tone) p.alter = tone.alter;
        else if (key.mode === 'minor' && i + 1 < place.length && place[i + 1] === place[i] + 1) {
            // On the way up to a raised leading note the sixth is raised with it.
            const next = tones[i + 1].find((t) => t.step === onLine(place[i + 1], key).step);
            if (next && next.alter > S.keyAlter(key, next.step) && p.alter === S.keyAlter(key, p.step) && midi(Object.assign(onLine(place[i + 1], key), { alter: next.alter })) - midi(p) > 2) p.alter++;
        }
        return { notes: [p] };
    });
    return Object.assign(out, { moved });
}

/** An idea a little changed: a long note divided by its neighbour, two short ones joined, or its end turned. The same seed gives the same. */
export function vary(l, key, seed) {
    const random = dice(seed || 1), notes = l.notes.map((n) => Object.assign({}, n)), way = Math.floor(random() * 3);
    if (way === 0) {
        const i = notes.reduce((best, n, k) => (n.length.cmp(notes[best].length) > 0 ? k : best), 0), n = notes[i], half = n.length.div(F(2)), p = n.notes[0];
        const turn = onLine(lineOf(p) + (random() < 0.5 ? 1 : -1), key), third = half.div(F(2));
        notes.splice(i, 1, Object.assign({}, n, { length: half, close: 0 }), { at: n.at.add(half), length: third, notes: [turn] }, { at: n.at.add(half).add(third), length: half.sub(third), notes: [Object.assign({}, p)], close: n.close });
    } else if (way === 1 && notes.length > 3) {
        const i = notes.findIndex((n, k) => k > 0 && k + 1 < notes.length && n.at.add(n.length).eq(notes[k + 1].at) && n.length.eq(notes[k + 1].length));
        if (i > 0) { const [a, b] = notes.splice(i, 2); notes.splice(i, 0, Object.assign({}, a, { length: a.length.add(b.length), close: b.close })); }
    } else {
        const n = notes[notes.length - 1], before = notes[notes.length - 2];
        if (before) n.notes = [onLine(2 * lineOf(before.notes[0]) - lineOf(n.notes[0]), key)];
    }
    return new Line(notes, l.span);
}

/**
 * A melody from ideas, one after another over the harmony. Each is moved to where
 * it fits best: near the last note, near the height that `energy` (0 to 1 for each
 * bar) asks for, inside `low` and `high`, its summit kept for the bar of most energy.
 * `cadence` says how it ends: 'perfect' on the tonic, else on a note of the last chord.
 */
export function sing(options) {
    const o = Object.assign({ key: 'C', low: 'C4', high: 'A5', bar: '1/1', beat: '1/4', cadence: 'perfect' }, options), key = S.key(o.key), lo = lineOf(S.pitch(o.low)), hi = lineOf(S.pitch(o.high)), bar = F(o.bar);
    const energy = (t) => { const e = o.energy || [0.4, 0.6, 0.8, 0.5]; return e[Math.min(e.length - 1, Math.floor(t.div(bar).valueOf() + 1e-9))]; };
    let peakAt = 0, t = ZERO;
    const starts = o.ideas.map((l) => { const at = t; t = t.add(l.span); return at; });
    starts.forEach((at, i) => { if (energy(at) > energy(starts[peakAt])) peakAt = i; });
    let out = new Line([], ZERO), last = null;
    o.ideas.forEach((idea, i) => {
        let best = null;
        const want = lo + (hi - lo) * (0.2 + 0.65 * energy(starts[i]));
        for (let steps = -14; steps <= 14; steps++) {
            const l = fit(idea.along(key, steps), o.harmony, { key, from: starts[i], beat: o.beat }), at = l.notes.map((n) => lineOf(n.notes[0]));
            if (!at.length) { best = { l, cost: 0, at }; break; }
            const top = Math.max(...at), low = Math.min(...at), leap = last === null ? 0 : Math.abs(at[0] - last);
            let cost = l.moved * 1.4 + Math.abs(top - want) * 0.5 + Math.max(0, top - hi) * 6 + Math.max(0, lo - low) * 6 + (leap > 2 ? (leap - 2) * 0.8 : 0) + (leap === 0 && last !== null ? 0.6 : 0);
            // One summit: elsewhere the top is left alone.
            if (i !== peakAt && top >= hi - 1) cost += 4;
            if (!best || cost < best.cost) best = { l, cost, at };
        }
        out = out.then(best.l);
        if (best.at.length) last = best.at[best.at.length - 1];
    });
    const n = out.notes[out.notes.length - 1];
    if (n) {
        const chord = chordAt(o.harmony, n.at).chord, list = tonesIn(chord, S.pitch(o.low), S.pitch(o.high), o.cadence === 'perfect' ? [1] : null), p = list.reduce((a, b) => (Math.abs(midi(b) - midi(n.notes[0])) < Math.abs(midi(a) - midi(n.notes[0])) ? b : a), list[0]);
        if (p) n.notes = [{ step: p.step, alter: p.alter, octave: p.octave }];
    }
    return out;
}

/**
 * A line against another: it moves where the other rests, goes the other way
 * when it can, and keeps to the chords. `step` is how often it may move.
 */
export function counter(melody, harmony, options) {
    const o = Object.assign({ low: 'C4', high: 'C5', step: '1/4', span: melody.span }, options), step = F(o.step), count = Math.round(F(o.span).div(step).valueOf());
    const times = Array.from({ length: count }, (_, i) => step.mul(F(i))), tops = times.map((t) => { const n = melody.at(t); return n ? midi(n.notes[n.notes.length - 1]) : null; });
    const path = cheapest(times.map((t) => { const l = tonesIn(chordAt(harmony, t).chord, o.low, o.high); if (!l.length) throw new RangeError(`lib/compose: no note of the chord lies between ${o.low} and ${o.high}`); return l; }), (p, i) => {
        if (tops[i] === null) return 0;
        const d = Math.abs(tops[i] - midi(p)), s = d % 12;
        return d === 0 ? 5 : s === 0 ? 1.4 : s === 7 ? 0.7 : s === 1 || s === 11 || s === 2 && d < 12 ? 1.6 : d > 19 ? 0.8 : 0;
    }, (a, b, i) => {
        const e = midi(b) - midi(a), d = tops[i] === null || tops[i - 1] === null ? 0 : tops[i] - tops[i - 1], size = Math.abs(e);
        let cost = size > 2 ? (size - 2) * 0.35 : 0;
        // Still when the other is still is dull; still when it moves is rest.
        if (!e) cost += d ? 0.35 : 0.9;
        if (d && e) { cost += d * e > 0 ? 0.6 : 0; const was = ((tops[i - 1] - midi(a)) % 12 + 12) % 12, now = ((tops[i] - midi(b)) % 12 + 12) % 12; if (was === now && (now === 0 || now === 7)) cost += d * e > 0 ? 9 : 3; }
        return cost;
    });
    const notes = [];
    path.forEach((p, i) => {
        const last = notes[notes.length - 1];
        if (last && midi(last.notes[0]) === midi(p) && last.length.cmp(F(1)) < 0) last.length = last.length.add(step);
        else notes.push({ at: times[i], length: step, notes: [{ step: p.step, alter: p.alter, octave: p.octave }] });
    });
    return new Line(notes, F(o.span));
}

/** Figures by name, for `figure`: 0 is the bass, 1 up the hand above it, V the chord's fifth over the bass, O the bass an octave up. */
export const FIGURES = {
    block: ['0123', '1/4'], alberti: ['1 3 2 3', '1/8'], broken: ['0 1 2 3', '1/8'], wave: ['0 1 2 3 2 1', '1/8'], waltz: ['0 123* 123*', '1/4'], march: ['0* 123* V* 123*', '1/8'],
    offbeat: ['. 123*', '1/8'], held: ['0123 - - -', '1/4'], pulse: ['123_', '1/8'], stride: ['0 123 O 123', '1/4'],
};

/**
 * What `hands` found, played as a figure: words of digits (several strike
 * together), `-` holds, `.` rests, with * > ^ _ ' as touches. It begins again with
 * each chord. Past the top of the hand the digits go on an octave higher.
 */
export function figure(list, pattern, options) {
    const named = FIGURES[pattern], words = (named ? named[0] : pattern).trim().split(/\s+/), unit = F((options && options.unit) || (named ? named[1] : '1/8')), notes = [];
    const pick = (h, c) => {
        if (c === '0') return h.bass;
        if (c === 'O') return S.shift(h.bass, 'P8');
        if (c === 'V') { const f = S.chordNotes(h.chord).find((t) => t.degree === 5) || h.chord.root, low = midi(h.bass), p = { step: f.step, alter: f.alter, octave: 0 }; while (midi(p) <= low) p.octave++; return p; }
        const i = Number(c) - 1, n = h.upper.length, p = h.upper[i % n];
        return { step: p.step, alter: p.alter, octave: p.octave + Math.floor(i / n) };
    };
    let span = ZERO;
    for (const h of list) {
        let last = null;
        const end = h.at.add(h.length);
        for (let at = h.at, i = 0; at.cmp(end) < 0; at = at.add(unit), i++) {
            const m = /^([0-9OV]+|-|\.)([*>^_']*)$/.exec(words[i % words.length]), length = min(unit, end.sub(at));
            if (!m) throw new SyntaxError(`lib/compose: '${words[i % words.length]}' is not part of a figure`);
            if (m[1] === '.') last = null;
            else if (m[1] === '-') { if (last) last.length = last.length.add(length); }
            else {
                last = { at, length, notes: [...m[1]].map((c) => pick(h, c)).sort((a, b) => midi(a) - midi(b)) };
                last.notes = last.notes.filter((p, k) => !k || midi(p) !== midi(last.notes[k - 1])).map((p) => ({ step: p.step, alter: p.alter, octave: p.octave }));
                if (m[2]) last.articulations = touches(m[2]);
                notes.push(last);
            }
        }
        if (end.cmp(span) > 0) span = end;
    }
    return new Line(notes, span);
}

/** The pitches of a line in a rhythm of its own: words of `x`, a stroke, `-` holds and `.` rests, each a `unit` long, over and over. 'x* . x> -' */
export function strike(l, pattern, unit) {
    const words = pattern.trim().split(/\s+/), u = F(unit || '1/8'), notes = [];
    let last = null;
    for (let at = ZERO, i = 0; at.cmp(l.span) < 0; at = at.add(u), i++) {
        const m = /^(x|-|\.)([*>^_']*)$/.exec(words[i % words.length]), length = min(u, l.span.sub(at)), n = l.at(at);
        if (!m) throw new SyntaxError(`lib/compose: '${words[i % words.length]}' is not x, - or .`);
        if (m[1] === '-' && last) { last.length = last.length.add(length); continue; }
        last = null;
        if (m[1] !== 'x' || !n) continue;
        last = { at, length, notes: n.notes.map((p) => Object.assign({}, p)) };
        if (m[2]) last.articulations = touches(m[2]);
        notes.push(last);
    }
    return new Line(notes, l.span);
}

/** What a line is like: its range, summit, how it moves and how even its rhythm is. */
export function contour(l) {
    const m = l.notes.map((n) => midi(n.notes[n.notes.length - 1])), moves = m.slice(1).map((v, i) => v - m[i]), top = Math.max(...m), values = new Map();
    for (const n of l.notes) values.set(String(n.length), (values.get(String(n.length)) || 0) + 1);
    return {
        low: Math.min(...m), high: top, range: top - Math.min(...m), summits: m.filter((v) => v === top).length, summitAt: l.notes.length ? l.notes[m.indexOf(top)].at.div(l.span).valueOf() : 0,
        steps: moves.length ? moves.filter((v) => Math.abs(v) <= 2 && v).length / moves.length : 0, repeats: moves.length ? moves.filter((v) => !v).length / moves.length : 0, evenness: l.notes.length ? Math.max(...values.values()) / l.notes.length : 0,
        classes: new Set(l.notes.map((n) => pc(n.notes[n.notes.length - 1]))).size,
    };
}
