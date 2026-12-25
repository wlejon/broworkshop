// picture.js — a cue for a picture and a page of words.
//
//   const cue = scoreFor(pictureOf(film), words);
//   cue.score;             // a bro.score.Score, its bar lines on the cuts
//   console.log(told(cue));
//   const m = await mixed(cue);      // played by lib/perform, mixed by lib/mixdown
//
// The bars and tempos come first (clock.js), then a theme for each subject (themes.js), and
// then each scene: its harmony, the tune over it, and as many others as its energy asks for.

import { Sheet, ZERO, joined } from '/lib/compose/core.js';
import { rekey } from '/lib/compose/develop.js';
import { drums } from '/lib/compose/drums.js';
import { hands, lead, progress } from '/lib/compose/harmony.js';
import { figure, sing, strike } from '/lib/compose/melody.js';
import { breathe, doubled, placed } from '/lib/compose/orchestra.js';
import { awayFrom } from '/lib/compose/plan.js';
import { mixScore } from '/lib/mixdown/index.js';
import { perform } from '/lib/perform/index.js';
import { LEFT, bassRange, castOf, handRange, middle, tuneRange, voiceRange } from './cast.js';
import { solve } from './clock.js';
import { BUSY, W, apart, byBar, either, putIn, restrike, settle, skeleton, stretches, stroke } from './lines.js';
import { brief, moodOf, pictureFrom, whenIs } from './spot.js';
import { grouped, ideasFor, inMetre, makeTheme, writtenTheme } from './themes.js';

const S = bro.score, LEVELS = ['pp', 'p', 'mp', 'mf', 'f', 'ff'], SPOKEN = 0.3;
const clamp = (x) => Math.max(0, Math.min(1, x));
const overlap = (list, a, b) => list.reduce((t, s) => t + Math.max(0, Math.min(b, s.to) - Math.max(a, s.from)), 0);
const relative = (key, mode) => { const k = S.key(key); return S.keyName({ fifths: k.fifths, mode }); };

/** What each scene wants, from the picture and the page: the names on the page have to be scenes of the picture. */
function wantsOf(picture, words) {
    const { scenes } = picture, last = scenes.length - 1, known = new Set(scenes.flatMap((s) => [s, ...s.inside]).map((s) => s.name.toLowerCase())), subjects = [], first = moodOf(words.mood), visits = new Map();
    for (const name of Object.keys(words.scenes)) if (!known.has(name)) throw new RangeError(`lib/score-for: the picture has no scene '${name}': ${scenes.map((s) => s.name).join(', ')}`);
    const home = words.key ? S.keyName(S.key(words.key)) : first.mode === 'minor' ? 'D minor' : 'D major', list = scenes.map((s, i) => {
        const own = words.scenes[s.name.toLowerCase()] || {}, mood = own.mood ? moodOf(own.mood) : first, subject = (own.subject || 'main').toLowerCase();
        if (!subjects.includes(subject)) subjects.push(subject);
        const visit = visits.get(subject) || 0;
        visits.set(subject, visit + 1);
        // With nothing said about it, it rises to about two thirds of the way and comes back.
        const x = last ? i / last : 0.5, arch = x < 0.67 ? x / 0.67 : (1 - x) / 0.33;
        return { name: s.name, from: s.at, to: s.to, inside: s.inside, subject, visit, mood, energy: clamp(own.energy === undefined ? mood.energy + 0.2 * (arch - 0.5) : own.energy), tempo: own.tempo || (own.mood ? 0 : words.tempo) || mood.tempo, metre: own.metre, key: own.key, instrument: own.instrument, slows: !!own.slows || i === last, held: !!own.held, silent: !!own.silent, closes: !!own.closes || i === last, hits: [] };
    });
    const keys = new Map(subjects.map((name, i) => [name, i ? awayFrom(home, i - 1) : home]));
    list.forEach((s, i) => {
        if (s.key) { s.key = S.keyName(S.key(s.key)); return; }
        s.key = i === last ? home : keys.get(s.subject);
        // A scene in the other mode is in the relative key.
        if (words.scenes[s.name.toLowerCase()] && words.scenes[s.name.toLowerCase()].mood && S.key(s.key).mode !== s.mood.mode && i !== last) s.key = relative(s.key, s.mood.mode);
    });
    for (const h of words.hits) {
        const at = whenIs(h.when, picture), s = list.find((x) => at >= x.from - 1e-6 && at < x.to - 1e-6);
        if (!s) throw new RangeError(`lib/score-for: '${h.text || h.when}' at ${at} s is not in the picture`);
        s.hits.push({ at: Math.max(at, s.from), text: h.text || String(h.when), weight: 1 });
    }
    for (const s of list) { for (const c of s.inside) if (!s.hits.some((h) => Math.abs(h.at - c.at) < 0.05)) s.hits.push({ at: c.at, text: c.name, weight: 0.5, cut: true }); s.hits.sort((a, b) => a.at - b.at); }
    return { home, subjects, scenes: list };
}

/** Two places in a long slow bar, else one: where chords may change. */
const slots = (bars, seconds) => bars.flatMap((b) => (b.quarters === 4 && seconds(b) > 3.3 ? [{ at: b.at, length: W(2) }, { at: b.at.add(W(2)), length: W(2) }] : [{ at: b.at, length: b.length }]));

/** One scene's lines, all from its own beginning: {parts: Map(name -> [{line, staff, voice}]), harmony, tune}. */
function writeScene(s, next, cast, theme, seed, clock) {
    const { bars, key, mood, energy } = s, end = bars[bars.length - 1], span = end.at.add(end.length), out = new Map(), beat = end.beat === 1.5 ? '3/8' : '1/4', seconds = (b) => clock.at(b.start + b.quarters) - clock.at(b.start);
    const put = (name, line, more) => { if (line.notes.length) { if (!out.has(name)) out.set(name, []); out.get(name).push(Object.assign({ line }, more)); } };
    const spoken = stretches(bars, (b) => b.spoken > SPOKEN), clear = spoken.map((x) => Object.assign({}, x, { on: !x.on })), much = bars.filter((b) => b.spoken > SPOKEN).length > bars.length / 2;

    // ---- the tune's ideas, chords that suit them, and the tune laid over the chords
    const idea = inMetre(theme, s.metre), size = Math.max(1, Math.round(idea.span.div(W(s.barQuarters)).valueOf())), broad = much && !s.silent && bars.length >= size * 2;
    let from = 0;
    const groups = grouped(bars.length, broad ? size * 2 : size).map((n) => { const g = bars.slice(from, from + n).map((b) => b.length); from += n; return g; });
    const ideas = ideasFor(theme.key === key ? idea : rekey(idea, theme.key, key), groups, { key, bar: W(s.barQuarters), visit: s.visit, seed: seed + s.visit, closes: s.closes && bars.length > 1, broad, lively: mood.lively });
    const places = slots(bars, seconds), cadence = s.closes ? (energy < 0.3 && places.length > 2 ? 'plagal' : 'perfect') : places.length < 3 || next && next.subject === s.subject ? 'open' : 'half';
    const found = progress({ key, count: places.length, length: W(s.barQuarters).mul(places.length > bars.length ? W(2) : W(4)), cadence, colour: mood.colour, seed: seed * 7 + s.index, melody: ideas[0].then(...ideas.slice(1)) });
    const harmony = places.map((p, i) => Object.assign({}, found[i], p));
    // Into another key by its own dominant.
    if (next && next.key !== key && harmony.length > 1 && !s.closes) { const l = harmony[harmony.length - 1]; l.roman = 'V7'; l.chord = S.chordOfRoman('V7', next.key); }
    const marks = s.marks.map((m) => Object.assign({ at: W(m.q - bars[0].start) }, m)), silence = either([{ from: ZERO, to: span, on: false }], null, null), ringing = (at) => { const bar = bars.reduce((a, b) => (b.at.cmp(at) <= 0 ? b : a)); return { bar, length: bar.at.add(bar.length).sub(at) }; };
    if (s.silent) {
        const striker = cast.strikes[0] || cast.drums || cast.tunes[0];
        put(striker, marks.filter((m) => !m.hit.cut).reduce((l, m) => putIn(l, stroke(harmony, m.at, ringing(m.at).length, striker)), silence));
        return { parts: out, harmony, tune: null, span };
    }

    const singer = singerOf(s, cast), range = tuneRange(cast.info(singer), energy);
    let tune = sing({ ideas, harmony, key, energy: bars.map((b) => b.energy), bar: W(s.barQuarters), beat, low: range[0], high: range[1], cadence: s.closes ? 'perfect' : 'open' });
    // Under a voice it is thinned to what carries it.
    if (!broad && spoken.some((x) => x.on)) tune = either(spoken, skeleton(tune, bars), tune);
    // In long notes it may still be varied into short ones.
    else if (broad) {
        const full = stretches(bars, (b) => { const to = b.at.add(b.length); return b.spoken > SPOKEN && tune.notes.filter((n) => n.at.cmp(b.at) >= 0 && n.at.cmp(to) < 0).length / seconds(b) > BUSY * 0.9; });
        if (full.some((x) => x.on)) tune = either(full, skeleton(tune, bars), tune);
    }

    // ---- the others: as many as the energy asks for
    const inner = cast.sustain.filter((n) => n !== singer), count = Math.min(inner.length, energy < 0.2 ? 1 : energy < 0.55 ? 2 : 3), first = s.visit % Math.max(1, inner.length - count + 1), players = inner.slice(first, first + count), ranges = players.map((n, i) => voiceRange(cast.info(n), i + (count < 3 ? 1 : 0))), low = cast.bass && cast.bass !== singer ? cast.bass : null;
    if (low) ranges.push(bassRange(cast.info(low)));
    if (ranges.length) {
        const voices = lead(harmony, { melody: tune, ranges, key, place: ranges.filter((r, i) => i < players.length && middle(r) > middle(range)).length }), pulse = beat === '3/8' ? 'x - -' : energy > 0.8 && mood.lively > 0.5 ? 'x' : 'x -';
        players.forEach((name, i) => {
            const held = voices[i], moving = energy > 0.6 && i > 0 && ['strings', 'brass'].includes(cast.info(name).family) ? byBar(held, bars, (l) => strike(l, pulse)) : held;
            // One voice stays under speech, and the rest give way.
            put(name, i === Math.min(1, players.length - 1) ? either(spoken, held, moving) : either(clear, moving, null));
        });
        if (low) {
            const held = voices[voices.length - 1], step = end.beat === 1.5 ? 'x - - x - -' : energy > 0.65 ? 'x - x -' : 'x - - -';
            put(low, energy < 0.4 ? held : either(clear, byBar(held, bars, (l) => strike(l, step)), held));
        }
    }
    const player = cast.figures.length && energy >= 0.15 ? cast.figures[s.visit % cast.figures.length] : null;
    // A piano alone has the tune in one hand and this in the other.
    let figured = null, h = null;
    if (player && (player !== singer || cast.info(player).clefs.length > 1)) {
        h = hands(harmony, player === singer ? LEFT : handRange(cast.info(player)));
        const sparse = beat === '3/8' ? '0 - - 2 - -' : '0 - 2 - 1 - 3 -';
        figured = energy < 0.3 ? figure(h, sparse, { unit: '1/8' }) : either(clear, figure(h, mood.figure, { unit: '1/8' }), figure(h, sparse, { unit: '1/8' }));
    }
    if (energy >= 0.8 && inner.length > count) { const other = inner.find((n) => !players.includes(n) && ['woodwind', 'strings'].includes(cast.info(n).family)); if (other) put(other, either(clear, placed(tune, cast.info(other).name), null)); else if (['violin', 'viola', 'strings'].includes(cast.info(singer).name)) tune = either(clear, doubled(tune, '-P8'), tune); }
    if (cast.drums && energy >= 0.6) put(cast.drums, either(clear, byBar(tune, bars, (l, b) => beaten(b, energy)), null));

    // ---- what is marked: all of them strike together, and somebody bright
    const striker = cast.strikes.find((n) => n !== singer || figured && n === player) || cast.drums;
    let bright = null;
    for (const m of marks) {
        const { bar, length } = ringing(m.at), loud = bar.spoken <= SPOKEN;
        if (figured) figured = restrike(figured, m.at, 'accent');
        for (const [name, list] of out) if (loud || name === low) for (const x of list) x.line = restrike(x.line, m.at, loud && name !== cast.drums ? 'accent' : null);
        if (m.hit.cut || !striker) continue;
        const note = stroke(harmony, m.at, length, striker);
        if (striker === player && figured) figured = putIn(figured, note);
        else if (out.has(striker)) out.get(striker)[0].line = putIn(out.get(striker)[0].line, note);
        else bright = putIn(bright || silence, note);
    }
    if (bright) put(striker, bright);

    // ---- its end: all on one note where it closes or is held, and breath for who needs it
    const bpm = 60 * bars[0].quarters / seconds(bars[0]), finish = (l) => (s.final || s.end === 'hold' ? settle(l, end, s.end === 'hold') : l);
    tune = finish(tune);
    for (const [name, list] of out) if (name !== cast.drums) for (const x of list) x.line = breathe(finish(x.line), cast.info(name).name, bpm);
    put(singer, breathe(tune, cast.info(singer).name, bpm));
    if (figured) {
        // The whole chord, broken upwards.
        if (s.final || s.end === 'hold') { const c = h.reduce((a, b) => (b.at.cmp(end.at) <= 0 ? b : a)); figured = putIn(figured, Object.assign({ at: end.at, length: end.length, notes: [c.bass, ...c.upper].map(({ step, alter, octave }) => ({ step, alter, octave })).sort((a, b) => S.midiOf(a) - S.midiOf(b)).filter((p, i, all) => !i || S.midiOf(p) !== S.midiOf(all[i - 1])), arpeggio: true }, s.end === 'hold' ? { fermata: true } : null)); }
        if (player === singer) put(player, figured, { staff: 1 });
        else if (cast.info(player).clefs.length > 1) apart(figured).forEach((l, staff) => put(player, l, { staff })); else put(player, figured);
    }
    return { parts: out, harmony, tune, span, singer, player: figured && player };
}
/** Who has the tune: whom the page names, else each subject its own player, and another when it is back. */
function singerOf(s, cast) {
    if (s.instrument) { const n = cast.all.find((x) => x.toLowerCase() === s.instrument.toLowerCase()); if (!n || cast.info(n).family === 'drums') throw new RangeError(`lib/score-for: '${s.instrument}' has no part that could sing: ${cast.all.join(', ')}`); return n; }
    return cast.tunes[(s.subjectIndex + s.visit) % cast.tunes.length];
}
function beaten(bar, energy) {
    const n = Math.round(bar.quarters * 2), row = (fn) => Array.from({ length: n }, (_, i) => fn(i)).join(' '), three = bar.beat === 1.5;
    return drums({ kick: row((i) => (i === 0 ? 'X' : (three ? i % 6 === 3 : i % 4 === 3) && energy > 0.75 ? 'x' : '.')), stick: row((i) => ((three ? i % 6 === 3 : i % 4 === 2) ? 'x' : '.')), hat: row((i) => (energy > 0.75 || i % 2 === 0 ? 'x' : '.')) }, { unit: '1/8' });
}

/**
 * A cue: `picture` as `pictureOf` or `pictureFrom` gives it, `words` a page or what `brief`
 * made of it. {title, score, scenes, themes, picture, fit, meets, play}: `scenes` with
 * their bars as printed, `meets` how near each cut and hit is, in milliseconds as the score
 * is played, `play` the options with which lib/perform keeps to the picture.
 */
export function scoreFor(picture, words, options) {
    const p = picture.scenes && picture.speech && picture.scenes.every((s) => s.inside && s.to > s.at) ? picture : pictureFrom(picture), w = brief(words), o = Object.assign({ seed: w.seed || 1 }, options), cast = castOf(w.instruments.length ? w.instruments : ['Flute', 'Harp', 'Violin', 'Viola', 'Cello']), want = wantsOf(p, w), { scenes } = want;
    const written = Object.keys(w.themes), metres = w.metre ? [w.metre] : written.length ? ['4/4'] : ['4/4', '3/4'];
    for (const name of written) if (!want.subjects.includes(name)) throw new RangeError(`lib/score-for: no scene is about '${name}': ${want.subjects.join(', ')}`);
    const fit = solve(scenes, { metres });
    scenes.forEach((s, index) => {
        s.metre = s.metre || fit.metre;
        const own = fit.bars.filter((b) => b.scene === index), beat = s.metre === '6/8' ? 1.5 : 1;
        Object.assign(s, { index, subjectIndex: want.subjects.indexOf(s.subject), first: fit.bars.indexOf(own[0]) + 1, final: index === scenes.length - 1, end: fit.ends[index], barQuarters: { '4/4': 4, '3/4': 3, '2/4': 2, '6/8': 3 }[s.metre], marks: fit.met.filter((m) => m.scene === index) });
        s.bars = own.map((b, i) => { const a = fit.clock.at(b.start), z = fit.clock.at(b.start + b.quarters); return Object.assign({}, b, { at: W(b.start - own[0].start), length: W(b.quarters), beat, number: s.first + i, spoken: overlap(p.speech, a, z) / (z - a) }); });
    });
    scenes.forEach((s, i) => { const next = scenes[i + 1]; s.bars.forEach((b, k) => { const x = (k + 1) / s.bars.length; b.energy = clamp(s.energy + 0.1 * Math.sin(Math.PI * x) - 0.05 + (next && x > 0.6 ? (next.energy - s.energy) * (x - 0.6) * 0.6 : 0)); }); });

    // ---- a theme for each subject
    const themes = {}, made = [];
    want.subjects.forEach((name, i) => {
        const s = scenes.find((x) => x.subject === name);
        themes[name] = w.themes[name] ? writtenTheme(w.themes[name], w.metre || '4/4', want.home) : makeTheme({ metre: s.metre, key: s.key, mood: s.mood, seed: o.seed * 31 + i, others: made });
        made.push(themes[name].line);
    });

    // ---- the scenes, one after another on the sheet
    const sheet = new Sheet({ title: w.title || o.title || 'Cue', key: scenes[0].key, time: fit.bars[0].time, tempo: 100, bars: fit.bars.length, parts: cast.all });
    fit.bars.forEach((b, i) => { if (i && b.time !== fit.bars[i - 1].time) sheet.about(i + 1, { time: b.time }); });
    scenes.forEach((s, i) => { sheet.about(s.first, Object.assign({ rehearsal: String.fromCharCode(65 + i % 26) }, i && s.key !== scenes[i - 1].key ? { key: s.key } : null)); if (i) sheet.about(s.first - 1, { double: true }); });
    const parts = scenes.map((s, i) => Object.assign(s, writeScene(s, scenes[i + 1], cast, themes[s.subject], o.seed, fit.clock)).parts);
    parts.forEach((lines, i) => { for (const [name, list] of lines) for (const { line, staff = 0, voice = 0 } of list) sheet.put(name, line, { bar: scenes[i].first, staff, voice }); });
    levels(sheet, cast, scenes, parts);
    for (const s of scenes) if (s.end === 'rit') sheet.words(cast.all[0], s.first + s.bars.length - 1, 'rit.');
    for (const s of scenes) if (s.player && ['piano', 'electric piano', 'vibraphone'].includes(cast.info(s.player).name)) sheet.pedal(s.player, s.harmony, s.first);
    const score = sheet.score();
    for (const t of fit.tempos) score.setTempo(t.bar, { bpm: t.beat, unit: t.quarter === 1.5 ? '3/8' : '1/4' }, W(t.at));

    const cue = { title: score.title, score, picture: p, scenes, themes, fit, harmony: joined(...scenes.map((s) => s.harmony)), play: { style: { from: 'ensemble', rubato: 0, pause: 0, linger: 0, final: 0 } } };
    cue.meets = meets(cue);
    return cue;
}

/** Loudness as the energy has it: the tune over the others, all softer under a voice, hairpins into what comes. */
function levels(sheet, cast, scenes, parts) {
    for (const name of cast.all) {
        let was = null;
        scenes.forEach((s, i) => {
            if (!parts[i].has(name)) { was = null; return; }
            const next = scenes[i + 1], base = Math.round(s.energy * 4.4) + (name === s.singer ? 1 : 0), under = (b) => b.spoken > SPOKEN;
            s.bars.forEach((b, k) => {
                if (k && under(b) === under(s.bars[k - 1])) return;
                const now = LEVELS[Math.max(0, Math.min(5, under(b) ? Math.min(base - 1, name === s.singer ? 2 : 1) : base))];
                if (now !== was) sheet.dynamics(name, `${b.number} ${now}`);
                was = now;
            });
            const last = s.bars[s.bars.length - 1], step = next && parts[i + 1].has(name) ? next.energy - s.energy : 0;
            if (Math.abs(step) >= 0.15 && s.bars.length > 1 && !under(last)) sheet.dynamics(name, `${last.number} ${step > 0 ? '<' : '>'} ${last.number + 1}`);
        });
    }
}

/** How the score as it is played meets the picture: [{what, name, at, bar, beat, on, off, met}], `off` in milliseconds, late above 0. */
export function meets(cue) {
    const played = cue.score.perform({ human: 0, phrasing: 0 }), { bars } = cue.fit, frame = 1000 / cue.picture.fps, out = [];
    const say = (what, name, at, q) => {
        let i = bars.length - 1;
        while (i > 0 && bars[i].start > q + 1e-6) i--;
        const beat = (q - bars[i].start) / (cue.scenes[bars[i].scene].metre === '6/8' ? 1.5 : 1) + 1, off = (played.timeAt(q) - at) * 1000;
        out.push({ what, name, at, bar: i, beat, on: beat === 1 ? 'bar' : Number.isInteger(beat) ? 'beat' : 'half', off: Math.round(off * 10) / 10, met: Math.abs(off) <= Math.max(20, frame / 2) });
    };
    for (const s of cue.scenes) { say('scene', s.name, s.from, s.bars[0].start); for (const m of s.marks) say(m.hit.cut ? 'cut' : 'hit', m.hit.text, m.hit.at, m.q); }
    out.push({ what: 'end', name: 'the end', at: cue.picture.seconds, bar: bars.length - 1, beat: 1, on: 'bar', off: Math.round((played.timeAt(cue.fit.clock.quarters) - cue.picture.seconds) * 10000) / 10, met: Math.abs(played.timeAt(cue.fit.clock.quarters) - cue.picture.seconds) * 1000 <= Math.max(20, frame / 2) });
    return out;
}

/** The cue as somebody plays it, in the time of the picture. */
export const performed = (cue, options) => perform(cue.score, Object.assign({}, cue.play, options));
/** And mixed: lib/mixdown's options. */
export const mixed = (cue, options) => mixScore(cue.score, Object.assign({ performance: performed(cue) }, options));

/** What was done, to read: the scenes with their bars, tempos and keys, and what each cut and hit falls on. */
export function told(cue) {
    const round = (v) => Math.round(v * 10) / 10, out = [`${cue.title}: ${cue.fit.bars.length} bars in ${round(cue.picture.seconds)} s.`];
    for (const s of cue.scenes) {
        const speeds = cue.fit.tempos.filter((t) => cue.fit.bars[t.bar].scene === s.index).map((t) => round(t.beat)), odd = s.bars.filter((b) => b.quarters !== s.barQuarters), spoken = s.bars.filter((b) => b.spoken > SPOKEN).length;
        out.push(`${s.name}, ${round(s.from)} to ${round(s.to)} s: bars ${s.first} to ${s.first + s.bars.length - 1} in ${s.key}, ${s.metre}${odd.length ? ` with ${odd.map((b) => b.time).join(' and ')} in bar ${odd.map((b) => b.number).join(', ')}` : ''}, ${speeds.join(' then ')} a minute${s.end === 'rit' ? ', slowing in its last bar' : s.end === 'hold' ? ', its last bar held' : ''}; ${s.silent ? 'silent' : `the theme of ${s.subject}${s.visit ? `, the ${s.visit + 1}${['', 'st', 'nd', 'rd'][s.visit + 1] || 'th'} time` : ''}, by ${s.singer}`}${spoken ? `; ${spoken === s.bars.length ? 'thin throughout' : `thin in ${spoken} bars`}, under a voice` : ''}.`);
    }
    for (const m of cue.meets) out.push(`${m.met ? 'meets' : 'MISSES'} ${m.what} '${m.name}' at ${m.at.toFixed(2)} s: bar ${m.bar + 1}, beat ${m.beat}, ${m.off} ms off.`);
    return out.join('\n');
}
