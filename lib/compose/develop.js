// develop.js — what becomes of an idea. `Line` itself moves, mirrors, turns back and
// stretches; here is what takes it apart, and what finds it again in a score.
//
//   develop(motif, 'E minor', 'a up:1 inv head:3.seq:-1x3 liq:3')

import { F, Line, ZERO, lineOf, midi, onLine } from './core.js';

const S = bro.score;

/** Some of its notes, from the one numbered `from`, as a line that begins at once. */
export function fragment(l, from, count) {
    const list = l.notes.slice(from, count === undefined ? undefined : from + count), next = l.notes[from + list.length];
    if (!list.length) throw new RangeError(`lib/compose: there is no note ${from} in a line of ${l.notes.length}`);
    const start = list[0].at, stop = next ? next.at : l.span;
    // A slur that is cut has no end, and goes.
    const whole = list.reduce((a, n) => a + (n.open || 0) - (n.close || 0), 0) === 0;
    return new Line(list.map((n) => Object.assign({}, n, { at: n.at.sub(start) }, whole ? null : { open: 0, close: 0 })), stop.sub(start));
}
export const head = (l, count) => fragment(l, 0, count);
export const tail = (l, count) => fragment(l, Math.max(0, l.notes.length - count));

/** Again and again, each time `steps` further along the key. */
export function sequence(l, key, steps, times) {
    let out = l;
    for (let i = 1; i < times; i++) out = out.then(l.along(key, steps * i));
    return out;
}

/**
 * An idea let go: said `times` over, each time with fewer notes and smaller steps,
 * until only its first note is left. What a tune does before it makes room.
 */
export function liquidate(l, key, times) {
    const all = l.notes, first = lineOf(all[0].notes[0]);
    let out = new Line([], ZERO);
    for (let i = 0; i < times; i++) {
        const left = 1 - i / Math.max(1, times - 1), keep = Math.max(1, Math.round(all.length * (0.25 + 0.75 * left)));
        const notes = all.slice(0, keep).map((n, k) => {
            const p = n.notes[0], far = Math.round((lineOf(p) - first) * left), q = onLine(first + far, key);
            if (far === lineOf(p) - first) q.alter = p.alter;
            return Object.assign({}, n, { notes: i ? [q] : n.notes.slice() }, i ? { open: 0, close: 0 } : null, k === keep - 1 && i ? { length: l.span.sub(n.at) } : null);
        });
        out = out.then(new Line(notes, l.span));
    }
    return out;
}

/** A tune in running notes, each a `unit` long: every note is still struck in its place, and the way to the next is filled by steps. The last one is held. */
export function divide(l, key, unit) {
    const u = F(unit || '1/8'), notes = [];
    l.notes.forEach((n, i) => {
        const next = l.notes[i + 1], goal = lineOf((next || n).notes[0]), count = next ? Math.max(1, Math.floor(n.length.div(u).valueOf() + 1e-9)) : 1;
        let at = lineOf(n.notes[0]), side = 1;
        for (let k = 0; k < count; k++) {
            if (k) {
                const far = goal - at, left = count - k;
                // One step short of the goal it turns away, so that the goal is new when it comes.
                if (!far) { at += side; side = -side; } else if (Math.abs(far) === 1) at -= Math.sign(far); else at += Math.sign(far) * (Math.abs(far) > left + 1 ? 2 : 1);
            }
            notes.push({ at: n.at.add(u.mul(F(k))), length: k === count - 1 ? n.length.sub(u.mul(F(k))) : u, notes: [k ? onLine(at, key) : Object.assign({}, n.notes[0])], open: k ? 0 : n.open, close: k === count - 1 ? n.close : 0 });
        }
    });
    return new Line(notes, l.span);
}

/** In another key, on the same degrees: minor to major and back, with the leading note where it belongs. `octaves` moves it further. */
export function rekey(l, from, to, octaves) {
    const a = S.key(from), z = S.key(to), tonic = (k) => S.pitch(S.keyName(k).split(' ')[0]), low = lineOf(tonic(a));
    let steps = lineOf(tonic(z)) - low;
    if (steps > 3) steps -= 7;
    if (steps < -3) steps += 7;
    steps += 7 * (octaves || 0);
    return l.map((n) => ({
        notes: n.notes.map((p) => {
            const degree = (((lineOf(p) - low) % 7) + 7) % 7, q = onLine(lineOf(p) + steps, z);
            let off = p.alter - S.keyAlter(a, p.step);
            if (a.mode === 'minor' && z.mode === 'major' && degree >= 5 && off === 1) off = 0;
            if (a.mode === 'major' && z.mode === 'minor' && degree === 6 && off === 0) off = 1;
            q.alter += off;
            return q;
        }),
    }));
}

/** What a recipe can say: each takes the line, the key and what stood after the colon. */
export const OPERATIONS = {
    a: (l) => l,
    up: (l, key, n) => l.along(key, Number(n)),
    inv: (l, key) => l.mirror(key),
    back: (l) => l.backwards(),
    aug: (l) => l.stretch(2),
    dim: (l) => l.stretch('1/2'),
    head: (l, key, n) => head(l, Number(n || 3)),
    tail: (l, key, n) => tail(l, Number(n || 3)),
    seq: (l, key, n) => { const [steps, times] = n.split('x').map(Number); return sequence(l, key, steps, times || 3); },
    liq: (l, key, n) => liquidate(l, key, Number(n || 3)),
};

/**
 * An idea worked out by a recipe: words one after another in time, each made of
 * operations joined by points, done from left to right.
 */
export function develop(l, key, recipe) {
    let out = new Line([], ZERO);
    for (const word of recipe.trim().split(/\s+/)) {
        let now = l;
        for (const step of word.split('.')) {
            const [name, n] = step.split(':');
            if (!OPERATIONS[name]) throw new SyntaxError(`lib/compose: '${name}' is none of ${Object.keys(OPERATIONS).join(', ')}`);
            now = OPERATIONS[name](now, key, n);
        }
        out = out.then(now);
    }
    return out;
}

/** The voices of a score as lines from its beginning, the top note where there are several: [{part, voice, line}]. */
export function voicesOf(score) {
    const found = new Map();
    for (const x of score.events()) {
        if (x.event.grace || score.parts[x.part].percussion || !x.event.notes.length) continue;
        const id = `${x.part}/${x.voice}`;
        if (!found.has(id)) found.set(id, { part: x.part, voice: x.voice, notes: [], tied: false });
        const v = found.get(id), n = x.event.notes[x.event.notes.length - 1], last = v.notes[v.notes.length - 1];
        if (v.tied && last && midi(last.notes[0]) === midi(n) && last.at.add(last.length).eq(x.time)) last.length = last.length.add(x.event.length);
        else v.notes.push({ at: x.time, length: x.event.length, notes: [{ step: n.step, alter: n.alter, octave: n.octave }], bar: x.bar, place: x.at });
        v.tied = !!n.tie;
    }
    return [...found.values()].map((v) => ({ part: v.part, voice: v.voice, line: new Line(v.notes, score.length) }));
}

/**
 * Where an idea is in a score, by its steps and its rhythm: [{part, voice, bar, at,
 * time, steps, inverted, factor, bent}]. `steps` is how far along the key it stands
 * from the idea as given, `factor` 2 for twice as slow, `bent` how many of its
 * steps are one off, of which `loose` are let pass (a tonal answer has one or two).
 */
export function occurrences(score, idea, options) {
    const o = Object.assign({ loose: 1, factors: [1, 2, 0.5], inverted: true }, options), want = idea.notes.map((n) => lineOf(n.notes[n.notes.length - 1])), times = idea.notes.map((n) => n.at.sub(idea.notes[0].at).valueOf()), out = [];
    if (want.length < 3) throw new RangeError('lib/compose: an idea to look for has three notes or more');
    for (const v of voicesOf(score)) {
        const { notes } = v.line, lines = notes.map((n) => lineOf(n.notes[0])), at = notes.map((n) => n.at.valueOf());
        for (let i = 0; i + want.length <= notes.length; i++) for (const factor of o.factors) {
            if (!times.every((t, k) => Math.abs(at[i + k] - at[i] - t * factor) < 1e-6)) continue;
            for (const sign of o.inverted ? [1, -1] : [1]) {
                let bent = 0;
                for (let k = 1; k < want.length && bent <= o.loose; k++) { const off = Math.abs((lines[i + k] - lines[i + k - 1]) - sign * (want[k] - want[k - 1])); bent += off > 1 ? 99 : off; }
                if (bent > o.loose) continue;
                out.push({ part: v.part, voice: v.voice, bar: notes[i].bar, at: notes[i].place, time: notes[i].at, steps: lines[i] - want[0], inverted: sign < 0, factor, bent });
                break;
            }
        }
    }
    return out.sort((a, b) => a.time.cmp(b.time) || a.part - b.part || a.voice - b.voice);
}
