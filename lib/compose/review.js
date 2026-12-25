// review.js — what is dull or wrong in a score, as data.
//
//   review(score) -> [{ rule, severity, bar, at, voices, text, why, try }]
//
// 'error' is a fault, 'warning' most likely one, 'hint' something that may well be
// meant. `bar` counts from 0 as in `score.bars`; the text has the printed number.
// Nothing found does not make it good: it says what a listener would trip over.

import { Sheet, ZERO } from './core.js';
import { occurrences } from './develop.js';
import { leading } from './express.js';
import { fugueFaults } from './fugue.js';
import { fretting } from './guitar.js';
import { balance, breathOf } from './orchestra.js';

const S = bro.score;
const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const POLYPHONIC = ['keyboard', 'plucked', 'mallets', 'synth'];

/** Numbers about a score: what sounds in each bar, its bass, chords and cadences. `review` is made from these. */
export function measure(score, options) {
    const o = options || {}, analysis = score.analyse(o.key ? { key: o.key } : {}), lead = leading(score, o.lead), bars = score.bars.map(() => ({ strokes: 0, sounding: 0, notes: [], bass: null, parts: new Set() })), melody = [];
    for (const x of score.events()) {
        const part = score.parts[x.part], e = x.event;
        if (e.grace || part.percussion) continue;
        const b = bars[x.bar];
        if (x.part === lead && x.voice === 0) {
            const last = melody[melody.length - 1], top = e.notes.length ? S.midiOf(e.notes[e.notes.length - 1]) : null;
            if (last && last.tied && last.midi === top) { last.length += e.length.valueOf(); last.tied = e.notes.some((n) => n.tie); } else if (top !== null) melody.push({ midi: top, length: e.length.valueOf(), from: x.time.valueOf(), bar: x.bar, at: x.at, tied: e.notes.some((n) => n.tie), breath: (e.ornaments || []).includes('breath') });
        }
        if (!e.notes.length) continue;
        b.strokes++;
        b.sounding += e.length.valueOf() * e.notes.length;
        b.parts.add(x.part);
        for (const n of e.notes) { const m = S.midiOf(n); b.notes.push({ midi: m, from: x.at.valueOf(), to: x.at.add(e.length).valueOf() }); if (b.bass === null || m < b.bass) b.bass = m; }
    }
    return {
        key: analysis.name, chords: analysis.chords, cadences: analysis.cadences, lead, melody,
        bars: bars.map((b, i) => ({ bar: i, strokes: b.strokes, thickness: b.sounding / score.bars[i].length.valueOf(), bass: b.bass, parts: [...b.parts], notes: b.notes })),
    };
}

/** Text that is the same for bars that are the same: of all parts, or of one. */
function printOf(score, bar, part) {
    return score.parts.map((p, i) => (part !== undefined && part !== i ? '' : p.bars[bar].voices.map((v) => v.map((e) => `${e.grace ? 'g' : ''}${e.notes.map((n) => S.midiOf(n)).join('+')}:${e.length}`).join(' ')).join('/'))).join('|');
}
function rhythmOf(score, bar, part) {
    const v = score.parts[part].bars[bar].voices[0] || [];
    return v.some((e) => e.notes.length) ? v.filter((e) => !e.grace).map((e) => (e.notes.length ? '' : 'r') + e.length).join(' ') : '';
}
/** Stretches of a list where `same(a, b)` holds from each to the next: [from, count]. */
function runs(list, same) {
    const out = [];
    let from = 0;
    for (let i = 1; i <= list.length; i++) if (i === list.length || !same(list[i - 1], list[i])) { out.push([from, i - from]); from = i; }
    return out;
}

/**
 * The findings, in the order of the bars, what is about the whole piece first.
 * Options: `style` 'loose' or 'chorale' for the voices, `lead` the part with the
 * tune, `key`, and `allow`, rules that are not wanted (['static-bass']). What the
 * piece is meant to be brings more: `motif`, a line it is made of; `sonata: { plan,
 * second }`, the plan and its second theme; `fugue: { subject, key }`.
 */
export function review(score, options) {
    const o = Object.assign({ style: 'loose', allow: [] }, options), out = [], count = score.bars.length;
    const say = (rule, severity, bar, text, why, more, extra) => out.push(Object.assign({ rule, severity, bar, at: ZERO, voices: [], text: bar === null ? text : `bar ${score.bars[bar].number}: ${text}`, why, try: more }, extra));
    const nr = (b) => score.bars[b].number, span = (from, n) => (n > 1 ? `bars ${nr(from)} to ${nr(from + n - 1)}` : `bar ${nr(from)}`);
    for (const w of score.check()) say('does-not-add-up', 'error', w.bar, w.text, 'the bar cannot be played as written', 'write the bar again');
    if (![...score.events()].some((x) => x.event.notes.length)) { say('empty', 'error', null, 'there are no notes', 'nothing sounds', 'write some'); return out; }
    const m = measure(score, o), leadPart = score.parts[m.lead], long = count >= 8;

    // ---- voices and hands
    const familyOf = (name) => { const p = score.parts.filter((x) => name === x.name || name.startsWith(`${x.name} `)).sort((a, b) => b.name.length - a.name.length)[0]; return p ? (S.instrumentInfo(p.instrument) || {}).family : ''; };
    const together = new Map();
    for (const f of score.checkVoices({ style: o.style, key: o.key, range: false })) {
        const hands = f.voices.some((v) => POLYPHONIC.includes(familyOf(v))), parallel = f.rule.startsWith('parallel');
        // In an orchestra octaves are how it is scored, and a fifth is one among many voices.
        const crowd = score.parts.length > 6 && parallel, x = Object.assign({}, f, { severity: hands || crowd && !f.rule.includes('fifth') ? 'hint' : crowd ? 'warning' : f.severity, try: parallel ? 'hold one of the two, or take it the other way' : 'give one of the voices another note of the chord' });
        const id = `${f.rule}/${f.voices.join('/')}`, all = together.get(id);
        if (all) all.push(x); else together.set(id, [x]);
    }
    for (const list of together.values()) {
        // Octaves over and over are a doubling, and a doubling is meant.
        const doubling = /^parallel-(octave|unison)s$/.test(list[0].rule) && list.length >= 6 && list.length > (list[list.length - 1].bar - list[0].bar + 1) * 1.5;
        if (doubling) out.push(Object.assign({}, list[0], { rule: 'doubling', severity: 'hint', text: `${list[0].voices.join(' and ')} move in octaves from bar ${nr(list[0].bar)} to ${nr(list[list.length - 1].bar)}`, why: 'two parts sound as one there', try: 'fine for weight; give one of them its own line where the texture is thin' }));
        else if (list[0].severity === 'hint' && list.length > 3) out.push(Object.assign({}, list[0], { text: `${list[0].text}, and ${list.length - 1} times more`, count: list.length }));
        else out.push(...list);
    }
    const reach = new Map();
    for (const f of score.checkRange()) { const id = `${f.severity}/${f.voices.join()}/${f.text.replace(/^bar -?\d+: /, '')}`; if (reach.has(id)) reach.get(id).count++; else reach.set(id, Object.assign({ count: 1 }, f, { try: f.severity === 'error' ? 'move the line by an octave, or give it to another' : 'fine for colour; not where it must be soft or quick' })); }
    for (const f of reach.values()) out.push(f.count > 1 ? Object.assign(f, { text: `${f.text} (${f.count} times)` }) : f);

    score.parts.forEach((p, i) => { if (/guitar|banjo/.test(p.instrument)) out.push(...fretting(score, i, { tuning: o.tuning }).findings); });

    // ---- harmony
    const last = m.chords[m.chords.length - 1], final = m.cadences[m.cadences.length - 1];
    if (last && long) {
        if (!/^[Ii](?![IiVv])/.test(last.roman)) say('open-end', 'hint', last.bar, `it ends on ${last.chord} (${last.roman} in ${last.key}), not on the tonic`, 'the piece stops rather than closes', 'end on the tonic, unless the question is the point');
        else if (!final || final.bar < last.bar - 1) say('no-final-cadence', 'warning', last.bar, 'nothing leads to the last chord as a cadence does', 'an end is heard as one when a dominant or subdominant falls to it', 'put V or IV in the bar before');
        if (!m.cadences.length) say('no-cadence', 'warning', null, 'there is no cadence in the whole piece', 'without points of rest the phrases run into one', 'close each phrase of four or eight bars: half, then full');
        else {
            const at = [0, ...m.cadences.map((c) => c.bar), count - 1];
            for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > 16) say('no-cadence', 'warning', at[i - 1], `no cadence for ${at[i] - at[i - 1]} bars`, 'the ear loses its place', 'a half close half-way');
        }
    }
    const bass = m.bars.map((b) => (b.bass === null ? null : b.bass % 12));
    if (score.parts.length > 1 || leadPart.staves > 1 || m.bars.some((b) => b.thickness > 1.5)) for (const [from, n] of runs(bass, (a, b) => a !== null && a === b)) if (n >= 5) say('static-bass', 'warning', from, `the bass stays on one note for ${n} bars`, 'the bass is the second tune, and a still one takes the drive out of any harmony over it', 'use inversions, or walk between the roots; keep it if it is a pedal point', { count: n });
    for (let i = 0; i < m.chords.length; i++) {
        const c = m.chords[i], next = m.chords[i + 1], held = (next ? next.bar : count) - c.bar;
        if (held >= 5) say('static-harmony', 'warning', c.bar, `${c.chord} is all there is for ${held} bars`, 'nothing is waited for', 'change the chord, or put a dominant of it in between', { count: held });
    }
    if (long && new Set(m.chords.map((c) => c.roman.replace(/\d+$/, ''))).size < 4) say('few-chords', 'hint', null, `only ${[...new Set(m.chords.map((c) => c.chord))].join(', ')} are used`, 'after two rounds the ear knows them', 'a chord on another step, a borrowed one, or an inversion');

    // ---- the tune
    const tune = m.melody, name = leadPart.name;
    if (tune.length >= 12) {
        const heights = tune.map((n) => n.midi), low = Math.min(...heights), high = Math.max(...heights), moves = heights.slice(1).map((h, i) => h - heights[i]), leaps = moves.filter((d) => Math.abs(d) > 4).length / moves.length, still = moves.filter((d) => !d).length / moves.length;
        if (high - low < 7) say('narrow-melody', 'warning', null, `the tune of ${name} spans ${high - low} semitones`, 'it circles and gets nowhere', 'let one phrase climb past the rest', { voices: [name] });
        if (leaps > 0.45) say('leaping-melody', 'warning', null, `${Math.round(leaps * 100)} in 100 moves of ${name} are leaps`, 'a line is remembered by its steps, and leaps count when they are few', 'fill some of the leaps, and turn back after the others', { voices: [name] });
        if (still > 0.4) say('repeated-notes', 'hint', null, `${Math.round(still * 100)} in 100 notes of ${name} repeat the one before`, 'the rhythm has to carry it all', 'move by a step on some of them', { voices: [name] });
        const summit = tune.filter((n) => n.midi === high), where = summit[0].from / score.length.valueOf(), apart = summit.filter((n, i) => !i || n.bar - summit[i - 1].bar > 2);
        if (long && apart.length > 3) say('many-summits', 'hint', apart[0].bar, `the highest note of ${name} is reached ${apart.length} times`, 'a summit that comes again and again is a ceiling', 'keep it for one place, about two thirds in', { voices: [name], at: summit[0].at });
        else if (long && apart.length === 1 && where < 0.2) say('early-summit', 'hint', summit[0].bar, `the highest note of ${name} is over in bar ${nr(summit[0].bar)}`, 'the rest goes downhill', 'let the second half rise past it', { voices: [name], at: summit[0].at });
        const values = new Set(tune.map((n) => Math.round(n.length * 960)));
        if (values.size === 1) say('even-rhythm', 'warning', null, `every note of ${name} is as long as the next`, 'without long and short there is no phrase', 'dot one, hold one, leave one out', { voices: [name] });
    }
    const rhythms = score.bars.map((_, b) => rhythmOf(score, b, m.lead)), bars = score.bars.map((_, b) => printOf(score, b)), own = score.bars.map((_, b) => printOf(score, b, m.lead)), sounding = (b) => m.bars[b].strokes > 0;
    for (const [from, n] of runs(rhythms, (a, b) => a && a === b)) if (n >= 5 && tune.length > n) say('same-rhythm', 'warning', from, `${name} has the same rhythm for ${n} bars`, 'by the third time it is expected, by the fifth no one listens', 'change the third or fourth: hold, hurry or rest', { voices: [name], count: n });

    // ---- repetition
    for (const [from, n] of runs(bars, (a, b) => a === b)) if (n >= 3 && sounding(from)) say('same-bar', 'warning', from, `${n} bars running are the same`, 'nothing new is said', 'change the bass, the top or the end of the last one', { count: n });
    for (const size of [8, 4, 2]) {
        const seen = new Map();
        for (let b = 0; b + size <= count; b += size) {
            const id = own.slice(b, b + size).join('\n');
            if (!m.bars.slice(b, b + size).every((x) => x.parts.includes(m.lead))) continue;
            if (seen.has(id)) seen.get(id).push(b); else seen.set(id, [b]);
        }
        const often = [...seen.values()].filter((l) => l.length >= (size === 8 ? 3 : 4));
        for (const l of often) say('repetition', 'warning', l[2], `the ${size} bars from ${nr(l[0])} come ${l.length} times without a change`, 'a return pleases when something has happened to it', 'vary the ending, the register, the harmony under it or who plays', { voices: [name], count: l.length });
        if (often.length) break;
    }

    // ---- what it is meant to be
    if (o.motif) {
        const found = occurrences(score, o.motif, { loose: 1 }), at = [0, ...found.map((x) => x.bar), count];
        if (!found.length) say('no-motif', 'warning', null, 'the idea it is to be made of is nowhere in it', 'nothing holds the parts together', 'begin with it, and come back to a piece of it in every section');
        else for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > Math.max(12, count / 5)) say('motif-lost', 'hint', at[i - 1], `the idea is not heard for ${at[i] - at[i - 1]} bars`, 'what follows could belong to another piece', 'its rhythm alone, or its first three notes, in an inner voice', { count: found.length });
    }
    if (o.sonata) {
        const { plan, second } = o.sonata, again = plan.at('second again'), away = plan.at('second'), inside = (s) => occurrences(score, second, { loose: 1, factors: [1], inverted: false }).filter((x) => x.bar >= s.from - 1 && x.bar < s.from - 1 + s.bars), one = inside(away)[0], two = inside(again)[0];
        if (!one || !two) say('second-theme', 'warning', (one ? again : away).from - 1, `the second theme is not heard in its place${one ? ' the second time' : ''}`, 'the piece is about two themes and two keys', 'state it whole, by who can sing it');
        else if ((((two.steps - one.steps) % 7) + 7) % 7 === 0) say('second-theme-away', 'warning', two.bar, 'the second theme comes back in the key it was in', 'what was left open at first is left open still', 'bring it home to the tonic');
    }
    if (o.fugue) out.push(...fugueFaults(score, o.fugue));

    // ---- texture
    const strokes = m.bars.map((b) => b.strokes), groups = [];
    for (let b = 0; b < count; b += 4) groups.push(mean(strokes.slice(b, b + 4)));
    if (count >= 16) {
        const middle = mean(groups), spread = Math.sqrt(mean(groups.map((g) => (g - middle) ** 2))) / (middle || 1);
        if (spread < 0.08) say('even-density', 'warning', null, `each four bars have as many notes as the next, about ${Math.round(middle)} a bar`, 'the piece neither gathers nor lets go', 'thin it out before the summit and fill it there');
        if (score.parts.length >= 4 && m.bars.every((b) => b.parts.length === score.parts.length)) say('always-all', 'warning', null, `all ${score.parts.length} parts play in every bar`, 'when everyone plays always, no entry is an event', 'let one or two rest for a phrase');
    }
    const muddy = m.bars.filter((b) => b.notes.some((x, i) => b.notes.some((y, j) => j > i && x.midi < 48 && y.midi < 48 && Math.min(x.to, y.to) - Math.max(x.from, y.from) > 0.12 && Math.abs(x.midi - y.midi) > 0 && Math.abs(x.midi - y.midi) < 5)));
    if (muddy.length) say('low-and-close', 'warning', muddy[0].bar, `notes less than a fourth apart lie below C3${muddy.length > 1 ? `, in ${muddy.length} bars` : ''}`, 'down there close notes beat against each other and blur', 'open them to a fifth or an octave', { count: muddy.length });
    runs(m.bars, (a, b) => a.strokes === 0 && b.strokes === 0).forEach(([from, n]) => { if (n >= 2 && !sounding(from)) say('silence', 'warning', from, `nothing sounds in ${span(from, n)}`, 'it is taken for the end', 'one bar of silence says more'); });
    if (score.parts.filter((p) => !p.percussion).length > 1) {
        const levels = balance(score, { lead: o.lead });
        for (const [from, n] of runs(levels, (a, b) => a.covered > 0 && b.covered > 0 && a.lead === b.lead)) {
            const now = levels[from];
            if (n < 2 || !now.covered) continue;
            const tuneName = score.parts[now.lead].name;
            say('covered', 'hint', from, `${tuneName} is covered for ${n} bars, by about ${now.covered} dB in the first`, 'the tune is there on paper only', 'mark the others softer, thin them out, or move the tune to where it carries', { voices: [tuneName], count: n });
        }
    }

    // ---- how it is played
    const loud = score.parts.flatMap((p) => p.bars.flatMap((b) => b.marks.filter((x) => x.kind === 'dynamic' || x.kind === 'wedge')));
    if (long && !loud.length) say('no-dynamics', 'warning', null, 'nothing says how loud it is', 'it is played at one level from end to end', 'write them, or `mark(score)`');
    else if (long && new Set(loud.map((x) => x.value || x.type)).size === 1) say('one-level', 'hint', null, 'one loudness is marked for the whole piece', 'there is no far and near', 'a softer return, or a hairpin to the summit');
    const performed = score.perform({ human: 0, seed: 1, repeats: false });
    score.parts.forEach((p, i) => {
        const most = p.percussion ? 0 : breathOf(p.instrument);
        if (!most || (S.instrumentInfo(p.instrument) || {}).name === 'choir') return;
        const notes = performed.notes.filter((n) => n.part === i && n.voice === 0 && !n.grace), written = (n) => performed.bars[n.order].quarter + n.at.valueOf() * 4;
        let from = null, first = null, before = null, said = false;
        for (const n of notes) {
            const q = written(n);
            if (before && (q - before.to > 0.2 || before.breath) || from === null) { from = n.time; first = n; said = false; }
            const time = n.time + n.duration - from;
            if (!said && time > most * 1.25) { said = true; say('no-breath', 'warning', first.bar, `${p.name} has no place to breathe for ${Math.round(time)} seconds or more`, `a breath lasts about ${most}`, 'a rest, a shorter note, or a breath mark: `breathe(line, instrument, tempo)`', { voices: [p.name] }); }
            before = { to: q + n.quarters, breath: (n.event.ornaments || []).includes('breath') };
        }
    });

    const rank = { error: 0, warning: 1, hint: 2 };
    return out.filter((f) => !o.allow.includes(f.rule)).sort((a, b) => (a.bar === null ? -1 : a.bar) - (b.bar === null ? -1 : b.bar) || rank[a.severity] - rank[b.severity]);
}

/** Lines as they would be reviewed in a score, for `lead`'s `check`: the times where two of them go in parallel. `options` as for a Sheet, a part for each line. */
export function parallelsOf(lines, options) {
    const sheet = new Sheet(options);
    lines.forEach((l, i) => sheet.put(i, l));
    const score = sheet.score();
    return score.checkVoices({ style: 'loose', range: false }).filter((f) => f.rule.startsWith('parallel')).map((f) => score.bars[f.bar].start.add(f.at));
}

/** The findings as lines to read. */
export const report = (findings) => findings.map((f) => `${f.severity} ${f.rule}: ${f.text}. ${f.why}; ${f.try || ''}`.replace(/; $/, '')).join('\n');
