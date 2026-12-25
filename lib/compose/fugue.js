// fugue.js — a fugue laid out: who has the subject when and in which key, what goes
// with it, where it rests from it, and where the entries crowd.

import { F, Line, ZERO, barLength, midi, pc } from './core.js';
import { occurrences, rekey } from './develop.js';
import { laid } from './weave.js';

const S = bro.score;
const other = (key, by, mode) => S.keyName({ fifths: S.key(key).fifths + by, mode: mode || S.key(key).mode });

/**
 * The answer to a subject, at the fifth above (`octave` moves it). A tonal one: where
 * the subject begins on its dominant, the answer says the tonic, so that the key
 * is not left at once; `tonal: false` moves it as it is.
 */
export function answer(subject, key, options) {
    const o = Object.assign({ tonal: true, octave: 0 }, options), tonic = pc(S.pitch(S.keyName(S.key(key)).split(' ')[0]));
    let first = o.tonal;
    const l = subject.map((n) => {
        const degree = (pc(n.notes[0]) - tonic + 12) % 12;
        // Only as long as nothing but tonic and dominant was heard.
        if (degree !== 0 && degree !== 7) first = false;
        return { notes: n.notes.map((p) => S.shift(p, first && degree === 7 ? 'P4' : 'P5')) };
    });
    return o.octave ? l.up(`${o.octave < 0 ? '-' : ''}P${Math.abs(o.octave) * 7 + 1}`) : l;
}

/**
 * Whether two lines may change places, the upper below: [{time, interval, text}] of
 * what goes wrong then. A fifth struck on a beat turns to a fourth; seconds, sevenths
 * and tritones on a beat are named as they are.
 */
export function invertible(upper, lower) {
    const out = [], times = new Map([...upper.notes, ...lower.notes].map((n) => [String(n.at), n.at]));
    for (const t of [...times.values()].sort((a, b) => a.cmp(b))) {
        const a = upper.at(t), b = lower.at(t);
        if (!a || !b || t.mul(F(4)).d !== 1) continue;
        const d = midi(a.notes[0]) - midi(b.notes[0]), s = ((d % 12) + 12) % 12, name = S.intervalName(b.notes[0], a.notes[0]);
        if (s === 7) out.push({ time: t, interval: name, text: `the fifth ${S.pitchName(b.notes[0])}-${S.pitchName(a.notes[0])} becomes a fourth` });
        else if ([1, 2, 5, 6, 10, 11].includes(s)) out.push({ time: t, interval: name, text: `${S.pitchName(b.notes[0])}-${S.pitchName(a.notes[0])} is a dissonance on the beat` });
    }
    return out;
}

/** After how long the subject may enter against itself, an octave up: [{after, clashes}] with no more than `most` dissonances on beats. */
export function strettos(subject, options) {
    const o = Object.assign({ most: 0, beat: '1/4' }, options), beat = F(o.beat), out = [];
    for (let d = beat; d.cmp(subject.span) < 0; d = d.add(beat)) {
        const second = laid(null, subject.up('P8'), d), both = invertible(second, subject).filter((x) => !/becomes/.test(x.text));
        if (both.length <= o.most) out.push({ after: d, clashes: both.length });
    }
    return out;
}

/**
 * A plan for a fugue: `voices` from the top down, `order` in which they enter,
 * `subject` its length in bars, `episode` that of the rests from it, `stretto` after
 * how many bars an entry follows another there. Gives { bars, entries: [{voice, bar,
 * key, kind, with, part}], episodes: [{bar, bars, from, to}], sections }.
 */
export function fugue(options) {
    const o = Object.assign({ key: 'C', voices: 4, subject: 2, episode: 4, stretto: 1, link: 2, coda: 4 }, options), n = o.voices, key = S.keyName(S.key(o.key)), minor = S.key(key).mode === 'minor', five = other(key, 1);
    const order = o.order || [1, 0, 2, 3, 4].filter((v) => v < n), entries = [], episodes = [], sections = [];
    let bar = 1;
    const enter = (part, voice, where, kind, companion) => { entries.push({ part, voice, bar, key: where, kind, with: companion === undefined ? -1 : companion }); bar += o.subject; };
    const rest = (bars, from, to) => { if (bars) episodes.push({ bar, bars, from, to }); bar += bars; };
    const section = (name, fn) => { const from = bar; fn(); sections.push({ name, from, bars: bar - from }); };
    section('exposition', () => order.forEach((v, i) => {
        enter('exposition', v, i % 2 ? five : key, i % 2 ? 'answer' : 'subject', i ? order[i - 1] : undefined);
        if (i === 1 && n > 2) rest(o.link, five, key);
    }));
    const third = other(key, 0, minor ? 'major' : 'minor');
    section('middle', () => {
        rest(o.episode, five, third);
        enter('middle', order[1], third, 'subject', order[n - 1]);
        enter('middle', order[0], other(third, 1), 'answer', order[1]);
        rest(o.episode, other(third, 1), other(key, -1));
        enter('middle', order[2 % n], other(key, -1), 'subject', order[0]);
        rest(o.episode, other(key, -1), key);
    });
    section('stretto', () => {
        // From the lowest that can to the bass, which comes last and is the ground.
        const crowd = [...order.slice().sort((a, b) => b - a).slice(1), n - 1];
        for (const v of crowd) { entries.push({ part: 'stretto', voice: v, bar, key, kind: 'subject', with: -1 }); bar += o.stretto; }
        bar += o.subject - o.stretto;
    });
    section('close', () => { bar += o.coda; });
    return { key, voices: n, bars: bar - 1, subject: o.subject, entries, episodes, sections };
}

/**
 * The entries of a plan as lines from the beginning, one for each voice, subject and
 * countersubject set in the octave that lies best in `ranges`; and `free`, the
 * stretches in bars where a voice that has entered has nothing yet: for `weave`.
 */
export function entered(plan, { subject, counter, ranges, time }) {
    const bar = barLength(time), lines = ranges.map(() => new Line([], ZERO)), at = (b) => bar.mul(F(b - 1)), busy = ranges.map(() => new Set());
    const fitted = (l, key, voice) => {
        const [low, high] = ranges[voice].map((p) => midi(S.pitch(p)));
        let best = null, cost = Infinity;
        for (let octave = -4; octave <= 4; octave++) {
            const x = rekey(l, plan.key, key, octave), m = x.notes.map((n) => midi(n.notes[0])), off = Math.max(0, low - Math.min(...m)) + Math.max(0, Math.max(...m) - high), c = off * 10 + Math.abs(Math.min(...m) + Math.max(...m) - low - high) / 2;
            if (c < cost) { cost = c; best = x; }
        }
        return best;
    };
    for (const e of plan.entries) {
        const put = (l, v) => { lines[v] = laid(lines[v], fitted(l, e.key, v), at(e.bar)); for (let b = 0; b < plan.subject; b++) busy[v].add(e.bar + b); };
        put(subject, e.voice);
        if (counter && e.with >= 0) put(counter, e.with);
    }
    const free = [];
    ranges.forEach((_, v) => {
        const first = Math.min(...busy[v]);
        for (let b = first; b <= plan.bars; b++) if (!busy[v].has(b)) { const last = free[free.length - 1]; if (last && last.voice === v && last.bar + last.bars === b) last.bars++; else free.push({ voice: v, bar: b, bars: 1 }); }
    });
    return { lines, free: free.sort((a, b) => a.bar - b.bar || a.voice - b.voice) };
}

/** What is not as a fugue is: findings for `review(score, { fugue: { subject, key } })`. */
export function fugueFaults(score, about) {
    const key = S.key(about.key), { subject } = about, found = occurrences(score, subject, { loose: 2, factors: [1, 2, 0.5] }), out = [], voices = new Map(), number = (b) => score.bars[b].number;
    const say = (rule, severity, bar, text, why, more, names) => out.push({ rule, severity, bar, at: ZERO, voices: names || [], text: bar === null ? text : `bar ${number(bar)}: ${text}`, why, try: more });
    const lanes = new Map();
    for (const x of score.events()) if (x.event.notes.length && !score.parts[x.part].percussion) lanes.set(`${x.part}/${x.voice}`, `${score.parts[x.part].name}, voice ${x.voice + 1}`);
    for (const e of found) { const id = `${e.part}/${e.voice}`; if (!voices.has(id)) voices.set(id, e); }
    for (const [id, name] of lanes) if (!voices.has(id)) say('no-entry', 'warning', null, `${name} never has the subject`, 'in a fugue every voice is a speaker', 'give it an entry', [name]);
    if (!found.length) return out;
    const plain = found.filter((e) => !e.inverted && e.factor === 1), [one, two] = [...voices.values()].sort((a, b) => a.time.cmp(b.time));
    if (two) { const d = (((two.steps - one.steps) % 7) + 7) % 7; if (d !== 4) say('answer', 'warning', two.bar, `the second voice answers ${d ? `${d} steps up` : 'in the same place'}, not at the fifth`, 'the pull between tonic and dominant is what the opening lives on', '`answer(subject, key)`'); }
    if (new Set(plain.map((e) => ((e.steps % 7) + 7) % 7)).size < 3 && score.bars.length > 24) say('one-key', 'hint', null, 'the subject is heard on tonic and dominant only', 'the middle has nowhere to have been', 'an entry in the relative key, and one on the subdominant');
    const ends = (e) => e.time.add(subject.span.mul(F(e.factor))), close = found.some((e, i) => found.some((x, j) => j > i && x.time.cmp(e.time) > 0 && x.time.cmp(ends(e)) < 0));
    if (!close && score.bars.length > 24) say('no-stretto', 'hint', null, 'no entry comes before another is done', 'the end has no more to say than the beginning', '`strettos(subject)` tells after how many beats it can');
    for (let i = 1; i < found.length; i++) if (found[i].bar - found[i - 1].bar > 12) say('subject-away', 'warning', found[i - 1].bar, `the subject is not heard for ${found[i].bar - found[i - 1].bar} bars`, 'an episode leads from one entry to another; this one leads away', 'an entry on the way, or a shorter episode');
    const sharp = subject.notes.map((n) => n.notes[0].alter - S.keyAlter(key, n.notes[0].step)).filter(Boolean).length;
    if (!sharp && subject.notes.length < 5) say('plain-subject', 'hint', null, `the subject has ${subject.notes.length} notes, all of the scale`, 'it is hard to know again in the middle of three others', 'a leap, a rest or a note from outside gives it a face');
    return out;
}
