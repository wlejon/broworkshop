// harmony.js — chords that go somewhere, chords for a melody, and the voices that
// carry them. bro.score's own `voiceProgression` sets block chords; `lead` here sets
// voices under a melody that has a rhythm of its own.

import { F, Line, bassIn, chordAt, cheapest, dice, midi, pc, tonesIn } from './core.js';

const S = bro.score;

// [numeral, what it does, what it costs to use, more colour makes it cheaper].
const WORDS = {
    major: [['I', 'I', 0], ['I6', 'I', 0.3], ['ii', 'ii', 0.1], ['ii6', 'ii', 0.1], ['ii7', 'ii', 0.5, 1], ['ii65', 'ii', 0.5, 1], ['iii', 'iii', 0.6], ['IV', 'IV', 0], ['IV6', 'IV', 0.6], ['V', 'V', 0.1], ['V6', 'V', 0.3], ['V7', 'V', 0.1], ['V65', 'V', 0.3], ['V43', 'V', 0.6],
        ['vi', 'vi', 0.1], ['vi7', 'vi', 0.8, 1], ['viio6', 'V', 0.6], ['iv6', 'IV', 2, 1.4], ['bVI', 'IV', 2.4, 1.6], ['V7/V', '>V', 1.4, 1], ['V65/V', '>V', 1.4, 1], ['V7/vi', '>vi', 1.6, 1.1], ['V65/ii', '>ii', 1.7, 1.1], ['V7/IV', '>IV', 1.7, 1]],
    minor: [['i', 'I', 0], ['i6', 'I', 0.3], ['iio6', 'ii', 0.1], ['iiø65', 'ii', 0.4, 1], ['III', 'iii', 0.3], ['iv', 'IV', 0], ['iv6', 'IV', 0.4], ['V', 'V', 0.1], ['V6', 'V', 0.3], ['V7', 'V', 0.1], ['V65', 'V', 0.3], ['V43', 'V', 0.6],
        ['VI', 'vi', 0.1], ['VII', 'VII', 0.5], ['viio7', 'V', 0.8, 1], ['bII6', 'ii', 1.8, 1.4], ['V7/iv', '>IV', 1.5, 1], ['V7/V', '>V', 1.6, 1], ['V7/III', '>iii', 1.2, 0.8]],
};
// What likes to follow what; anything not here costs `STRANGE`.
const NEXT = {
    I: { I: 0.9, ii: 0.3, iii: 0.7, IV: 0, V: 0.1, vi: 0.2, VII: 0.5 }, ii: { ii: 0.6, V: 0, vi: 1.6 }, iii: { IV: 0.2, vi: 0, ii: 0.9, VII: 0.9 }, IV: { IV: 0.8, I: 0.6, ii: 0.3, V: 0, VII: 0.7 },
    V: { V: 0.5, I: 0, vi: 0.7 }, vi: { ii: 0.1, IV: 0, V: 0.6, iii: 0.7, VII: 0.7 }, VII: { iii: 0, I: 0.9, vi: 0.8 },
};
const STRANGE = 3.2;
const ENDS = { perfect: [['V', 'V7'], ['I', 'i']], imperfect: [['V65', 'V43', 'viio6', 'viio7'], ['I', 'i']], half: [['V']], plagal: [['IV', 'iv', 'iv6'], ['I', 'i']], deceptive: [['V', 'V7'], ['vi', 'VI']] };
const bassOf = (c) => pc(c.bass || c.root);

/**
 * Chords over `count` places of equal `length`, from the tonic to a cadence:
 * 'perfect', 'imperfect', 'half', 'plagal', 'deceptive' or 'open'. `colour` 0 to 1 lets
 * in sevenths, borrowed chords and dominants of other steps; `seed` gives others;
 * `melody` is fitted, its long and struck notes most of all. As `chords` gives.
 */
export function progress(options) {
    const o = Object.assign({ key: 'C', count: 8, length: '1/1', cadence: 'perfect', colour: 0.3, seed: 1, start: null }, options), key = S.key(o.key);
    const words = WORDS[key.mode === 'minor' ? 'minor' : 'major'].map(([name, does, cost, gain]) => { const chord = S.chordOfRoman(name, key); return { name, does, cost: cost - (gain || 0) * o.colour, chord, tones: new Set(S.chordNotes(chord).map((n) => pc(n))), bass: bassOf(chord) }; });
    const length = F(o.length), end = o.cadence === 'open' ? [] : ENDS[o.cadence], random = dice(o.seed);
    if (!end) throw new RangeError(`lib/compose: a cadence is ${Object.keys(ENDS).join(', ')} or open, not '${o.cadence}'`);
    const layers = Array.from({ length: o.count }, (_, i) => {
        const left = o.count - end.length, only = i >= left ? end[i - left] : i === 0 ? (o.start ? [o.start] : ['I', 'i']) : null;
        const list = words.filter((w) => !only || only.includes(w.name)).map((w) => Object.assign({}, w, { luck: random() * 0.7 }));
        if (!list.length) throw new RangeError(`lib/compose: '${o.start}' is not among the chords ${words.map((w) => w.name).join(' ')}`);
        return list;
    });
    const misfit = (w, i) => {
        if (!o.melody) return 0;
        const a = length.mul(F(i)), z = a.add(length);
        let sum = 0;
        for (const n of o.melody.notes) {
            const from = n.at.cmp(a) > 0 ? n.at : a, to = n.at.add(n.length).cmp(z) < 0 ? n.at.add(n.length) : z, long = to.sub(from).valueOf();
            if (long > 0) for (const p of n.notes) if (!w.tones.has(pc(p))) sum += long * (n.at.mul(F(4)).d === 1 ? 9 : 3);
        }
        return sum / length.valueOf();
    };
    const path = cheapest(layers, (w, i) => w.cost + w.luck + misfit(w, i), (a, b) => {
        if (a.name === b.name) return 1.7;
        const step = Math.abs(a.bass - b.bass), d = Math.min(step, 12 - step), bass = d === 0 ? 0.8 : d <= 2 ? 0 : d === 5 ? 0.1 : d === 6 ? 1.1 : 0.35;
        if (a.does[0] === '>') return (a.does.slice(1) === b.does ? 0 : 6) + bass;
        if (b.does[0] === '>') return 0.3 + bass;
        const like = NEXT[a.does][b.does];
        return (like === undefined ? STRANGE : like) + bass;
    });
    return path.map((w, i) => ({ at: length.mul(F(i)), length, chord: w.chord, roman: w.name }));
}

/** Chords for a melody, one to each `length`. */
export const harmonise = (melody, options) => { const length = F((options && options.length) || '1/1'); return progress(Object.assign({ count: Math.ceil(melody.span.div(length).valueOf() - 1e-9) }, options, { melody })); };

const perfectly = (d) => { const s = ((d % 12) + 12) % 12; return s === 0 || s === 7 ? s + 1 : 0; };

/**
 * Voices for chords, each a line, from the top down: `ranges` are [low, high] for
 * each, the last the bass. A `melody` stands over them, or under the first `place`
 * of them, and is minded. With `rhythm`, a melody too, every voice moves with its
 * notes; without, notes that stay are held. Leaps, crossing and a doubled leading
 * note cost, parallels cost more, and between the outer voices they are not taken
 * while there is any other way. What is found is heard through note by note, and
 * looked for again without the steps that made parallels; `check(lines)` may find
 * more, giving the times (from the start of the harmony) that must not be so.
 */
export function lead(harmony, options) {
    const o = Object.assign({ ranges: [['F3', 'D5'], ['C3', 'A4'], ['F2', 'D4']], key: null, place: 0 }, options), n = o.ranges.length, place = o.place;
    const list = o.rhythm ? o.rhythm.notes.map((x) => ({ at: x.at, length: x.length, chord: chordAt(harmony, x.at).chord, model: x })) : harmony;
    const tonic = o.key ? pc(S.pitch(S.keyName(S.key(o.key)).split(' ')[0])) : null, over = o.melody || o.rhythm;
    const centre = o.ranges.map(([a, b]) => (midi(S.pitch(a)) + midi(S.pitch(b))) / 2);
    // The voices with the melody, or null while it rests, in its place among them.
    const among = (voices, m) => (over ? [...voices.slice(0, place), m, ...voices.slice(place)] : voices);
    const layers = list.map((h) => {
        const top = over && over.at(h.at), sung = top ? midi(top.notes[0]) : null, notes = S.chordNotes(h.chord), out = [];
        // Where the melody has gone by the time the chord changes.
        const later = over && over.at(h.at.add(h.length).sub(F(1, 256))), gone = later ? midi(later.notes[0]) : null;
        const need = notes.map((t) => ({ p: pc(t), cost: { 1: 3, 3: 7, 5: 0.8, 7: 4, 4: 5 }[t.degree] || 1 }));
        const ways = o.ranges.map(([a, b], v) => (v === n - 1 ? bassIn(h.chord, a, b) : tonesIn(h.chord, a, b)));
        ways.forEach((w, v) => { if (!w.length) throw new RangeError(`lib/compose: voice ${v + 1} has no note of ${h.chord.text} between ${o.ranges[v].join(' and ')}`); });
        const go = (v, below, chosen, free) => {
            if (v < 0) {
                const own = chosen.map(midi), all = among(own, sung), here = all.filter((m) => m !== null), have = new Set(here.map((m) => m % 12));
                let cost = free ? 20 : 0;
                for (const t of need) if (!have.has(t.p)) cost += t.cost;
                if (tonic !== null && here.filter((m) => m % 12 === (tonic + 11) % 12).length > 1) cost += 8;
                own.forEach((m, i) => { cost += Math.max(0, Math.abs(m - centre[i]) - 5) * 0.15; });
                here.forEach((m, i) => { if (i && i < here.length - 1 && here[i - 1] - m > 12) cost += 2.5; if (i && here[i - 1] === m) cost += 1.2; });
                out.push({ chosen, all, leave: among(own, gone), chord: h.chord, cost });
                return;
            }
            for (const p of ways[v]) {
                const m = midi(p);
                if (!free && (m < below || sung !== null && (v < place ? m < sung : m > sung))) continue;
                go(v - 1, m, [p, ...chosen], free);
            }
        };
        go(n - 1, -1, [], false);
        // A melody lower than the voices can go is crossed rather than lost.
        if (!out.length) go(n - 1, -1, [], true);
        return out.sort((a, b) => a.cost - b.cost).slice(0, 260).map((c, id) => Object.assign(c, { id }));
    });
    const step = (a, b, i) => (i * 260 + a.id) * 260 + b.id, never = new Set();
    let much = 36;
    const way = (width) => cheapest(layers.map((l) => l.slice(0, width)), (c) => c.cost, (a, b, at) => {
        if (never.has(step(a, b, at))) return 1e5;
        const same = a.chord === b.chord, was = a.leave, now = b.all, k = now.length;
        let cost = 0;
        for (let i = 0; i < k; i++) {
            if (was[i] === null || now[i] === null) continue;
            const d = now[i] - was[i], size = Math.abs(d);
            if (!(over && i === place)) {
                cost += i === k - 1 ? size * 0.1 : size * 0.4 + Math.max(0, size - 4) * 0.7;
                if (size === 6 || size === 10 || size === 11 || size > 12) cost += 5;
                if (same && size && i === k - 1) cost += 1.5;
                if (tonic !== null && !same && was[i] % 12 === (tonic + 11) % 12 && pc(b.chord.root) === tonic && d !== 1) cost += 4;
            }
            for (let j = i + 1; j < k; j++) {
                if (was[j] === null || now[j] === null) continue;
                const e = now[j] - was[j], before = perfectly(was[i] - was[j]);
                if (d && e && before && before === perfectly(now[i] - now[j])) cost += d * e < 0 ? 9 : i === 0 && j === k - 1 ? 1e4 : much;
                if (j === i + 1 && (now[j] > was[i] || now[i] < was[j])) cost += 3;
            }
        }
        return cost;
    });
    const linesOf = (path) => o.ranges.map((_, v) => {
        const notes = [];
        list.forEach((h, i) => {
            const p = path[i].chosen[v], last = notes[notes.length - 1];
            if (!o.rhythm && last && midi(last.notes[0]) === midi(p) && last.at.add(last.length).eq(h.at) && last.length.cmp(F(2)) < 0) { last.length = last.length.add(h.length); return; }
            const note = { at: h.at, length: h.length, notes: [{ step: p.step, alter: p.alter, octave: p.octave }] };
            if (h.model) for (const k of ['lyrics', 'fermata', 'open', 'close', 'articulations', 'ornaments']) if (h.model[k]) note[k] = h.model[k];
            notes.push(note);
        });
        return new Line(notes, o.rhythm ? o.rhythm.span : undefined);
    });
    let best = null, fewest = Infinity;
    for (let turn = 0; turn < 14; turn++) {
        const path = way(turn < 5 ? 90 : 260), lines = linesOf(path), times = parallels(over ? among(lines, over) : lines).map((x) => x.time).concat((o.check && o.check(lines)) || []);
        if (times.length < fewest) { best = lines; fewest = times.length; }
        if (!times.length) break;
        for (const t of times) { let i = 0; while (i + 1 < list.length && list[i + 1].at.cmp(t) <= 0) i++; if (i) never.add(step(path[i - 1], path[i], i)); }
        much *= 1.5;
    }
    return best;
}

/** Where lines sounding together go in parallel fifths, octaves or unisons: [{time, voices: [i, j], interval}]. Rests between take it away. */
export function parallels(lines) {
    const out = [], hair = F(1, 1024), top = (l, t) => { const n = l.at(t); return n ? midi(n.notes[n.notes.length - 1]) : null; };
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
        const starts = new Set(lines[j].notes.map((n) => String(n.at)));
        for (const n of lines[i].notes) {
            // Both have to move at once.
            if (!n.at.n || !starts.has(String(n.at))) continue;
            const before = n.at.sub(hair), a = top(lines[i], before), b = top(lines[j], before), c = top(lines[i], n.at), d = top(lines[j], n.at);
            if (a === null || b === null || c === a || d === b || (c - a) * (d - b) < 0) continue;
            const was = perfectly(a - b);
            if (was && was === perfectly(c - d)) out.push({ time: n.at, voices: [i, j], interval: was === 8 ? 'fifth' : 'octave' });
        }
    }
    return out;
}

/** Holds a note over the next chord before it steps down, where the next is long enough: suspensions, at one place in `every`. */
export function suspend(l, options) {
    const { by = '1/4', least = '1/2', every = 1 } = options || {}, hold = F(by), long = F(least), notes = l.notes.map((n) => Object.assign({}, n));
    let found = 0;
    for (let i = 0; i + 1 < notes.length; i++) {
        const a = notes[i], b = notes[i + 1], down = midi(a.notes[0]) - midi(b.notes[0]);
        if (down < 1 || down > 2 || !a.at.add(a.length).eq(b.at) || b.length.cmp(long) < 0 || found++ % every) continue;
        a.length = a.length.add(hold);
        b.at = b.at.add(hold);
        b.length = b.length.sub(hold);
    }
    return new Line(notes, l.span);
}

/** Chords as a hand takes them: a bass note and `count` notes close together above, moving as little as they can. For `figure`. */
export function hands(harmony, options) {
    const o = Object.assign({ count: 3, low: 'G3', high: 'E5', bass: ['E2', 'D3'] }, options);
    const upper = cheapest(harmony.map((h) => {
        const all = S.chordNotes(h.chord).map((t) => t.degree);
        // Too many for the hand: the fifth goes first, then the root, which the bass has.
        for (const d of [5, 1, 9]) if (all.length > o.count && all.includes(d)) all.splice(all.indexOf(d), 1);
        const tones = tonesIn(h.chord, o.low, o.high, all), out = [];
        for (let i = 0; i + o.count <= tones.length; i++) out.push(tones.slice(i, i + o.count));
        if (!out.length) throw new RangeError(`lib/compose: ${o.count} notes of ${h.chord.text} do not lie between ${o.low} and ${o.high}`);
        return out;
    }), (c) => Math.abs(midi(c[0]) + midi(c[c.length - 1]) - midi(S.pitch(o.low)) - midi(S.pitch(o.high))) * 0.06, (a, b) => a.reduce((sum, p, i) => sum + Math.abs(midi(p) - midi(b[i])), 0));
    const low = cheapest(harmony.map((h) => {
        const out = bassIn(h.chord, o.bass[0], o.bass[1]);
        if (!out.length) throw new RangeError(`lib/compose: the bass of ${h.chord.text} does not lie between ${o.bass.join(' and ')}`);
        return out;
    }), () => 0, (a, b) => Math.abs(midi(a) - midi(b)));
    return harmony.map((h, i) => ({ at: h.at, length: h.length, chord: h.chord, bass: low[i], upper: upper[i] }));
}
