// study.js — a short piece that trains one thing, for an instrument and a level from 1 to 8.
//
//   const s = study({ instrument: 'piano', level: 3, what: 'left hand jumps' });
//   s.score; s.tip; s.trains;        // {share: 0.67, aim: 0.5, ok: true}: how many of the notes do it
//
// Sixteen bars: a question, its answer, a middle that goes elsewhere, the answer again.

import { F, Line, Sheet, ZERO, cheapest, dice, joined, line, lineOf, midi, onLine, part as within } from '/lib/compose/core.js';
import { hands, progress } from '/lib/compose/harmony.js';
import { figure, sing } from '/lib/compose/melody.js';
import { handed } from './fingers.js';
import { playable } from './playable.js';
import { STRINGS, isKeys, skillNamed } from './skills.js';
import { strokesOf } from './strokes.js';

const S = bro.score, STEPS = 'CDEFGAB';
const TEMPO = [66, 72, 80, 88, 96, 72, 80, 92], SIGNS = [0, 1, 1, 2, 3, 4, 5, 5], TOUCH = { '*': 'staccato', '>': 'accent', _: 'tenuto' };
/** The first position of who plays with a bow: the open string and the highest finger. */
const FIRST = { violin: 83, viola: 76, cello: 62, 'double bass': 50 };

/** The key: easy to read, so chosen as written and then turned to how it sounds. */
function keyFor(info, level, random, asked) {
    if (asked) return S.keyName(S.key(asked));
    const most = SIGNS[level - 1], sharp = STRINGS[info.name] || info.family === 'plucked' ? 1 : ['woodwind', 'brass'].includes(info.family) ? -1 : random() < 0.5 ? 1 : -1, fifths = sharp * Math.max(0, most - Math.floor(random() * 2));
    let turn = info.transpose ? ((info.transpose.semitones * 7) % 12 + 12) % 12 : 0;
    if (turn > 6) turn -= 12;
    let f = fifths + turn;
    if (f > 6) f -= 12; else if (f < -6) f += 12;
    return S.keyName({ fifths: f, mode: level >= 3 && random() < 0.4 ? 'minor' : 'major' });
}
function rangeFor(info, level) {
    if (STRINGS[info.name]) return [STRINGS[info.name][0], Math.min(info.easy[1], FIRST[info.name] + Math.max(0, level - 4) * 3)];
    const middle = (info.easy[0] + info.easy[1]) / 2, half = 6.5 + level * 1.4;
    return [Math.max(info.easy[0], Math.round(middle - half)), Math.min(info.easy[1], Math.round(middle + half))];
}
/** A chord to each bar: a half close, a full one, a half one from elsewhere, and the full one again. */
function harmonyFor(key, bar, level, seed) {
    const minor = S.key(key).mode === 'minor', colour = Math.min(0.6, level * 0.07), go = (count, cadence, n, start) => progress({ key, count, length: bar, cadence, colour, seed: seed * 7 + n, start }), a = go(4, 'half', 1), b = joined(within(a, ZERO, bar.mul(F(2))), go(2, 'perfect', 2)), c = go(4, 'half', 3, minor ? 'VI' : 'vi');
    return joined(a, b, c, b);
}

// ---- the line of a skill, bar by bar

function wordsOf(rhythm) {
    return rhythm.split(' ').map((w) => {
        const m = /^(\(*)(r?)(\d+)(\.?)(t?)([*>_]*)(\)*)$/.exec(w);
        let length = F(1, Number(m[3]));
        if (m[4]) length = length.mul(F(3, 2));
        if (m[5]) length = length.mul(F(2, 3));
        return { rest: !!m[2], length, touch: [...m[6]].map((c) => TOUCH[c]), open: m[1].length, close: m[7].length };
    });
}
/** The pitch on a line or space: the chord's where it is one of its notes, else the key's, the sixth of minor raised on its way up to a raised seventh. */
function pitchOn(l, c, chord, up) {
    const p = onLine(l, c.key), tones = S.chordNotes(chord), own = tones.find((t) => t.step === p.step);
    if (own) p.alter = own.alter;
    else if (up && c.minor) { const next = onLine(l + 1, c.key), t = tones.find((x) => x.step === next.step); if (t && t.alter > next.alter && midi(Object.assign(next, { alter: t.alter })) - midi(p) > 2) p.alter++; }
    return p;
}
function barWays(c, what, b, ends) {
    const { chord } = c.harmony[b], steps = new Set(S.chordNotes(chord).map((t) => t.step)), root = (chord.root || {}).step, lines = [], out = [];
    for (let l = lineOf(c.low) - 7; l <= lineOf(c.high) + 7; l++) if (steps.has(STEPS[((l % 7) + 7) % 7])) lines.push(l);
    const shapes = ends ? [what.shapes[0].slice(0, 1)] : what.shapes, words = wordsOf(ends ? (b === 15 ? '1' : '2. r4') : what.rhythm);
    shapes.forEach((shape, id) => lines.forEach((from, k) => {
        if (b === 15 && STEPS[((from % 7) + 7) % 7] !== root) return;
        const places = shape.map((x) => [].concat(x).map((v) => (what.chordal ? lines[k + v] : from + v)));
        if (places.some((x) => x.includes(undefined))) return;
        const notes = places.map((x, i) => x.map((l) => pitchOn(l, c, chord, i + 1 < places.length && places[i + 1][0] === x[0] + 1))), m = notes.flat().map((p) => midi(p)), low = Math.min(...m), high = Math.max(...m);
        out.push({ id: ends ? -1 : id, words, notes, first: places[0][0], last: places[places.length - 1][0], outside: Math.max(0, midi(c.low) - low) + Math.max(0, high - midi(c.high)), middle: (low + high) / 2 });
    }));
    return out;
}
/** Bars from a shape: each begins on a note of its chord, near where the last one ended, and the whole rises to the middle's end. */
function woven(c, what) {
    const lo = midi(c.low), hi = midi(c.high), want = (b) => lo + (hi - lo) * [0.4, 0.45, 0.55, 0.45, 0.4, 0.45, 0.5, 0.4, 0.5, 0.6, 0.7, 0.6, 0.4, 0.45, 0.5, 0.3][b];
    const solve = (from, fixed) => cheapest([0, 1, 2, 3].map((i) => (fixed && i < fixed.length ? [fixed[i]] : barWays(c, what, from + i, i === 3).map((w) => Object.assign(w, { luck: c.random() * 0.5 })))), (w, i) => w.outside * 5 + Math.abs(w.middle - want(from + i)) * 0.14 + w.luck, (x, y) => {
        const d = Math.abs(y.first - x.last);
        return (d ? (d - 1) * 0.6 : 1.4) + (x.id === y.id && what.shapes.length > 1 ? 0.7 : 0);
    });
    const a = solve(0), b = solve(4, a.slice(0, 2)), mid = solve(8), last = solve(12, b.slice(0, 3)), notes = [];
    [...a, ...b, ...mid, ...last].forEach((w, i) => {
        let at = c.bar.mul(F(i)), n = 0;
        for (const x of w.words) { if (!x.rest) notes.push(Object.assign({ at, length: x.length, notes: w.notes[n++].map((p) => ({ step: p.step, alter: p.alter, octave: p.octave })), open: x.open, close: x.close }, x.touch.length ? { articulations: x.touch } : null)); at = at.add(x.length); }
    });
    return new Line(notes, c.bar.mul(F(16)));
}

// ---- pieces for two hands

/** What the left hand has while the right one works, and the other way about. */
const support = (c, level) => (level <= 2 ? figure(hands(c.harmony, { count: 2, low: 'C3', high: 'C4', bass: ['C3', 'B3'] }), '0 - - -', { unit: '1/4' })
    : figure(hands(c.harmony, { count: 2, low: 'F3', high: 'E4', bass: ['F2', 'E3'] }), level <= 5 ? '0 - 12 -' : '0* . 12* .', { unit: '1/4' }));
const over = (c, low, high) => figure(hands(c.harmony, { count: c.level <= 3 ? 1 : 2, low, high, bass: ['C3', 'B3'] }), c.level <= 3 ? '1 - - -' : '12 - - -', { unit: '1/4' });
function tune(c, low, high) {
    const ideas = c.time === '3/4' ? [line('E5:2 F5:4 | G5:2.', { time: '3/4' }), line('A5:4 G5 F5 | E5:2.', { time: '3/4' })] : [line('E5:4. F5:8 G5:4 E5 | F5:2 D5', { time: '4/4' }), line('G5:4 F5 E5 D5 | E5:2. r:4', { time: '4/4' })];
    return sing({ ideas: Array.from({ length: 8 }, (_, i) => ideas[i % 2]), harmony: c.harmony, key: c.key, low, high, bar: c.bar, energy: [0.3, 0.4, 0.5, 0.4, 0.3, 0.4, 0.5, 0.3, 0.5, 0.7, 0.9, 0.6, 0.3, 0.4, 0.5, 0.2] });
}
const PAIRS = {
    jumps(c) {
        const l = c.level, bass = l <= 3 ? ['F2', 'E3'] : l <= 5 ? ['C2', 'B2'] : ['G1', 'F#2'], found = hands(c.harmony, { count: l <= 4 ? 2 : 3, low: 'G3', high: 'A4', bass });
        const way = l === 2 ? '0 12 .' : l <= 4 ? '0 12 12' : '0 123 V 123';
        return [tune(c, 'C5', 'C6'), figure(found, way, { unit: l === 8 ? '1/8' : '1/4' })];
    },
    alberti(c) {
        const l = c.level, found = hands(c.harmony, { count: 3, low: 'C3', high: 'D4', bass: ['C2', 'B2'] });
        return [tune(c, 'E4', 'A5'), figure(found, '1 3 2 3', { unit: l <= 5 ? '1/8' : '1/16' })];
    },
    together(c, what) { const right = woven(c, what); return [right, c.level <= 2 ? right.up('-P8') : right.along(c.key, -9)]; },
};

function make(o, info, { name, skill, hand }, seed) {
    const { level } = o, random = dice(seed), key = keyFor(info, level, random, o.key), keys = isKeys(info), time = skill.make === 'jumps' && level <= 4 ? '3/4' : '4/4', bar = time === '3/4' ? F(3, 4) : F(1);
    const [low, high] = keys ? (hand === 'left' ? [41, 60] : skill.make === 'together' ? [60, 72 + level] : level <= 2 ? [60, 76] : [65, Math.min(93, 76 + level * 2)]) : rangeFor(info, level);
    const c = { level, key, time, bar, random, minor: S.key(key).mode === 'minor', harmony: harmonyFor(key, bar, level, seed), low: S.spell(low, 0), high: S.spell(high, 0) };
    const title = `${(hand ? `${hand} hand ${name}` : name).replace(/^./, (x) => x.toUpperCase())}`, tempo = o.tempo || Math.round(TEMPO[level - 1] * (skill.slow ? 0.85 : 1)), who = info.name.replace(/^./, (x) => x.toUpperCase());
    const sheet = new Sheet({ title, subtitle: `A study for ${info.name}, level ${level}`, key, time, tempo, bars: 16, parts: [{ name: who, instrument: info.name }] });
    if (keys) {
        const what = skill.bar && skill.bar(level), [right, left] = skill.make ? PAIRS[skill.make](c, what) : hand === 'left' ? [over(c, 'C4', 'C5'), woven(c, what)] : [woven(c, what), support(c, level)];
        sheet.put(who, right).put(who, left, { staff: 1 });
    } else sheet.put(who, woven(c, skill.bar(level)));
    sheet.dynamics(who, level <= 2 ? '1 mf; 9 p; 13 mf' : '1 mp; 1 < 3; 3 mf; 3 > 4; 5 mp; 9 p; 9 < 11; 11 f; 11 > 12; 13 mp');
    const made = playable(sheet.score(), 0, { span: o.span || (level <= 4 ? 12 : 14) }), strokes = strokesOf(made.score, 0), of = (staff) => strokes.filter((s) => s.staff === staff);
    // The closes are for rest, and count for nothing.
    const working = (list) => list.filter((s) => s.bar % 4 !== 3), right = working(of(0)), left = working(of(1)), share = skill.sees({ instrument: info.name, list: hand === 'left' ? left : right, right, left });
    const errors = made.findings.filter((f) => f.severity === 'error').length + made.changes.filter((f) => f.severity !== 'hint').length;
    return { score: made.score, title, what: name, hand, level, key, tempo, seed, tip: skill.tip, trains: { share: Math.round(share * 100) / 100, aim: skill.aim, ok: share >= skill.aim }, changes: made.changes, findings: made.findings, errors };
}

/**
 * A study: {score, title, what, level, key, tempo, tip, trains, changes, findings}. `what` is one
 * of `skillsFor(instrument)`; for a keyboard also with 'left hand' before it. `key`, `tempo` and
 * `span` are chosen by the level where they are not given; another `seed` is another study.
 * Fingers are written for a keyboard, unless `fingers` is false. Of
 * a few tries it is the first that trains what it is for and can be played as it stands.
 */
export function study(options) {
    const o = Object.assign({ level: 1, seed: 1 }, options), info = S.instrumentInfo(o.instrument);
    if (!info || info.family === 'drums') throw new RangeError(`lib/sheet-music: there are no studies for '${o.instrument}'`);
    if (!o.what) throw new TypeError('lib/sheet-music: a study needs `what` it is for');
    const found = skillNamed(o.what, info), [least, most] = found.skill.levels;
    if (!Number.isInteger(o.level) || o.level < least || o.level > most) throw new RangeError(`lib/sheet-music: ${found.name} is for levels ${least} to ${most}, not ${o.level}`);
    let best = null;
    for (let i = 0; i < 5; i++) {
        const s = make(o, info, found, o.seed * 31 + i), worth = (s.trains.ok ? 0 : 100) + s.errors * 10 + s.findings.length;
        if (!best || worth < best.worth) best = Object.assign(s, { worth });
        if (s.trains.ok && !s.errors) break;
    }
    const { worth, errors, ...out } = best;
    if (!out.trains.ok) out.findings.push({ rule: 'trains', severity: 'warning', bar: 0, at: ZERO, voices: [out.score.parts[0].name], text: `${Math.round(out.trains.share * 100)} of a hundred notes are ${out.what}`, why: `a study of it wants ${Math.round(out.trains.aim * 100)}`, try: 'another seed' });
    if (info.family === 'keyboard' && o.fingers !== false) out.score = handed(out.score, 0, { sparse: o.level > 2 });
    return out;
}
