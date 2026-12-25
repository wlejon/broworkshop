// weave.js — one more voice among several. The others are lines from the beginning of
// the piece, the harmony too; a stretch of one voice is found in a given rhythm so
// that it moves mostly by step, takes notes outside the chord only in passing, keeps
// its place among the voices, and goes in parallel with none of them.

import { F, Line, ZERO, chordAt, cheapest, dice, lineOf, midi, min, onLine, pc } from './core.js';

const S = bro.score;
const HAIR = F(1, 1024);
const pitchAt = (l, t) => { const n = l && l.at(t); return n ? midi(n.notes[n.notes.length - 1]) : null; };
const perfect = (d) => { const s = ((d % 12) + 12) % 12; return s === 0 || s === 7 ? s + 1 : 0; };

/** '4. 8 r4 2' as places from one time to another, over and over; `|` may stand anywhere. */
function placesOf(rhythm, from, to) {
    const words = rhythm.trim().split(/\s+/).filter((w) => w !== '|').map((w) => { const m = /^(r?)(\d+)(\.*)$/.exec(w); if (!m) throw new SyntaxError(`lib/compose: '${w}' is no length like 4, 8. or r4`); return { rest: !!m[1], length: F(1, Number(m[2])).mul(F(2 ** (m[3].length + 1) - 1, 2 ** m[3].length)) }; });
    const out = [];
    for (let at = from, i = 0; at.cmp(to) < 0; i++) { const w = words[i % words.length], length = min(w.length, to.sub(at)); if (!w.rest) out.push({ at, length }); at = at.add(length); }
    return out;
}

/**
 * Gives `lines[voice]` with the stretch filled. `lines` are the voices from the top
 * down (null for one that has nothing yet); `harmony` comes from `chords` with a
 * key, so that every chord knows its scale. `seed` finds others; `rise` leans the
 * line up (1) or down (-1) from its beginning to its end. The last voice is the bass,
 * or the one with `bass: true` while that one rests.
 */
export function weave(lines, harmony, options) {
    const o = Object.assign({ rhythm: '4', seed: 1, rise: 0 }, options), { voice } = o, from = F(o.from), to = F(o.to), own = lines[voice] || new Line([], ZERO), others = lines.map((l, i) => (i === voice ? null : l)), random = dice(o.seed), bass = o.bass === undefined ? voice === lines.length - 1 : o.bass;
    const low = midi(S.pitch(o.low)), high = midi(S.pitch(o.high)), places = placesOf(o.rhythm, from, to);
    if (!places.length) return own;
    const about = [], layers = places.map(({ at, length }) => {
        const h = chordAt(harmony, at);
        if (!h.key) throw new TypeError('lib/compose: weave needs chords made with a key');
        const tones = S.chordNotes(h.chord), out = [];
        for (let l = lineOf(S.pitch(o.low)) - 1; l <= lineOf(S.pitch(o.high)) + 1; l++) {
            const p = onLine(l, h.key), tone = tones.find((t) => t.step === p.step);
            if (tone) p.alter = tone.alter;
            const m = midi(p);
            if (m >= low && m <= high) out.push({ p, m, l, tone: tone ? tone.degree : 0, luck: random() * 0.5 });
        }
        if (!out.length) throw new RangeError(`lib/compose: there is no room between ${o.low} and ${o.high}`);
        const strong = at.mul(F(4)).d === 1 || length.cmp(F(1, 4)) >= 0, third = tones.find((t) => t.degree === 3), low1 = h.chord.bass || h.chord.root, tonic = pc(S.pitch(S.keyName(h.key).split(' ')[0]));
        // What the others do while this note sounds, and just before it.
        const now = others.map((l) => pitchAt(l, at)), before = others.map((l) => pitchAt(l, at.sub(at.n ? HAIR : ZERO))), later = [];
        for (let t = F(Math.floor(at.valueOf() * 4 + 1e-9) + 1, 4); t.cmp(at.add(length)) < 0; t = t.add(F(1, 4))) later.push({ chord: S.chordNotes(chordAt(harmony, t).chord).map((x) => pc(x)), now: others.map((l) => pitchAt(l, t)) });
        about.push({ strong, now, before, later, third: third && !now.some((m) => m !== null && m % 12 === pc(third)), root: pc(low1), leading: (tonic + 11) % 12 });
        return out;
    });
    const clash = (m, x) => { const d = Math.abs(m - x) % 12; return d === 1 || d === 11 ? 2 : d === 2 || d === 10 || d === 6 ? 1 : 0; };
    const cost = (c, i) => {
        const w = about[i];
        let sum = c.luck + Math.max(0, Math.abs(c.m - (low + high) / 2) - (high - low) * 0.3) * 0.25;
        if (o.rise) sum += Math.abs(c.m - (low + (high - low) * (0.5 + o.rise * 0.35 * (2 * i / Math.max(1, layers.length - 1) - 1)))) * 0.12;
        if (!c.tone) sum += w.strong ? 7 : 0.7;
        else if (w.third && w.strong && c.tone !== 3) sum += 1.3;
        if (bass && w.strong) sum += c.m % 12 === w.root ? 0 : c.tone === 5 ? 3 : 1;
        w.now.forEach((m, k) => {
            if (m === null) return;
            if (m === c.m) sum += 4;
            else if (k < voice ? c.m > m : c.m < m) sum += 8;
            else if (k === voice - 1 && !bass && m - c.m > 12) sum += (m - c.m - 12) * 0.5;
            sum += clash(c.m, m) * (w.strong ? 2 : 0.5);
            if (c.m % 12 === w.leading && m % 12 === w.leading) sum += 6;
        });
        // Held over a change of chord it may become strange to it; that is better let go by step, or not begun.
        for (const x of w.later) { if (!x.chord.includes(c.m % 12)) sum += 3; for (const m of x.now) if (m !== null) sum += clash(c.m, m); }
        return sum;
    };
    const move = (a, b, i) => {
        const w = about[i], d = b.m - a.m, size = Math.abs(d), steps = Math.abs(b.l - a.l);
        let sum = size === 0 ? 1.8 : steps <= 1 ? (size > 2 ? 7 : 0) : size <= 4 ? 0.6 : size === 6 ? 5 : size <= 7 ? 1.4 : size <= 9 ? 2.6 : size === 12 ? 2.6 : 10;
        if (!a.tone && steps !== 1) sum += 8;
        if (!b.tone && steps > 1) sum += 8;
        if (d) w.now.forEach((m, k) => {
            const was = w.before[k];
            if (m === null || was === null || m === was) return;
            // From the lower voice up: the other way about a fifth would be a fourth.
            const sign = k < voice ? -1 : 1, x = perfect(sign * (a.m - was));
            if (x && x === perfect(sign * (b.m - m))) sum += d * (m - was) > 0 ? 60 : 12;
        });
        return sum;
    };
    // The voice's own notes on either side are minded too.
    const near = (n) => { const p = n.notes[n.notes.length - 1]; return { p, m: midi(p), l: lineOf(p), tone: 1 }; };
    const before = own.at(places[0].at.sub(places[0].at.n ? HAIR : ZERO)), last = places[places.length - 1], end = last.at.add(last.length), after = own.at(end), z = places.length;
    if (after) { layers.push([near(after)]); about.push({ now: others.map((l) => pitchAt(l, end)), before: others.map((l) => pitchAt(l, end.sub(HAIR))) }); }
    const adjoins = (i) => i === z || places[i - 1].at.add(places[i - 1].length).eq(places[i].at);
    const path = cheapest(layers, (c, i) => (i === z ? 0 : cost(c, i) + (i === 0 && before && places[0].at.n ? move(near(before), c, 0) : 0)), (a, b, i) => (adjoins(i) ? move(a, b, i) : 0));
    const fresh = places.map((x, i) => ({ at: x.at, length: x.length, notes: [{ step: path[i].p.step, alter: path[i].p.alter, octave: path[i].p.octave }] }));
    // What was there before gives way.
    const kept = own.notes.filter((n) => n.at.add(n.length).cmp(from) <= 0 || n.at.cmp(to) >= 0), notes = [...kept, ...fresh].sort((a, b) => a.at.cmp(b.at));
    return new Line(notes, own.span.cmp(to) > 0 ? own.span : to);
}

/** A line set down in a voice at a time, over what is there. */
export function laid(own, l, time) {
    const at = F(time), end = at.add(l.span), kept = own ? own.notes.filter((n) => n.at.add(n.length).cmp(at) <= 0 || n.at.cmp(end) >= 0) : [];
    return new Line([...kept, ...l.notes.map((n) => Object.assign({}, n, { at: n.at.add(at) }))].sort((a, b) => a.at.cmp(b.at)), own && own.span.cmp(end) > 0 ? own.span : end);
}
