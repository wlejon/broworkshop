// lib/perform — a score as somebody plays it, with a reason for every decision.
//
//   import { perform, explain, overrule } from '/lib/perform/index.js';
//   const p = perform(score, { style: 'romantic piano' });
//   score.play({ performance: p });
//   console.log(explain(p, { bar: 12 }));
//   overrule(score, p.decisions[3], 'off');      // a mark in the score, and it is played so
//
// `Score.perform` gives the written time and loudness; everything a player adds is here.

import { bowsOf, breathsOf } from './air.js';
import { pedalsOf, touchOf } from './hands.js';
import { Ledger } from './ledger.js';
import { loudnessOf, swellsOf } from './loud.js';
import { ornamented } from './ornaments.js';
import { read } from './read.js';
import { styleFor, styleNamed } from './styles.js';
import { clockOf, swingOf } from './time.js';
import { togetherOf } from './together.js';

export { automation, measured, toMidi, writeMidi } from './midi.js';
export { Ledger, POINTS, RULES, marksOf, overrule } from './ledger.js';
export { STYLES, styleFor, styleNamed, swingAt } from './styles.js';

/**
 * A performance, for `Score.play` and `render`. Options: `style`, a name of STYLES or
 * numbers over one ({from, rubato, ...}), or none for the one that suits the players;
 * `override`, {rule: value} with 'rule/Part', 'rule/12' or 'rule/Part/12' for less than
 * all; `seed`, `tempo` and `repeats` as for `Score.perform`. Besides what that gives it has
 * `style`, `phrases`, `melody` (for each bar as played, the part that has it) and
 * `decisions`: [{id, rule, part, bar, beat, from, to, value, own, by, text, why}].
 */
export function perform(score, options) {
    const o = Object.assign({ seed: 1, tempo: 1, repeats: true }, options), suits = o.style === undefined || o.style === null ? styleFor(score) : null, style = styleNamed(suits ? suits.name : o.style);
    // Whose melody it is may be marked, and has to be known before anything else.
    const bars = score.perform({ human: 0, phrasing: 0, repeats: o.repeats }).bars, ledger = new Ledger(score, bars, o.override);
    const solo = (part, q) => { const m = ledger.marked('lead', part, q + 0.02), g = ledger.given('lead', part, q); return g !== undefined ? g && g !== 'off' && g !== 'auto' : !!m && m.value !== 'auto' && m.value !== 'off'; };
    const r = read(score, o, solo), clock = clockOf(r, style, ledger), swing = swingOf(score, r, style, ledger, clock), together = togetherOf(score, r, style, ledger, o.seed), louder = loudnessOf(score, r, style, ledger);
    const early = ledger.stretch({ rule: 'melody-early', q: 0, value: style.melodyEarly, on: 20, text: (x) => `the melody is struck about ${Math.round(x)} ms before what goes with it`, why: 'it is louder, so its hammer comes sooner, and the ear finds it' }, r.total);
    const behind = ledger.stretch({ rule: 'behind', q: 0, value: style.behind, on: 25, text: (x) => `the soloist plays about ${Math.round(x)} ms after the beat, and with it off the beat`, why: 'the bass and drums hold the time, and leaning back on it is what swings' }, r.total);
    const rhythm = (part) => ['drums', 'double bass', 'bass guitar'].includes(score.parts[part].instrument);

    const notes = [], spans = [], endOf = (s) => clock.until(swing(s.end));
    r.lanes.forEach((lane, li) => {
        const touch = touchOf(score, r, lane, style, ledger), list = lane.strokes.map((s) => ({ s, from: clock.at(swing(s.quarter)), to: endOf(s) })), bows = bowsOf(score, r, lane, list, ledger), breaths = breathsOf(score, r, lane, list, ledger), last = new Set(lane.phrases.map((p) => p.last));
        spans.push({ lane, list });
        list.forEach(({ s, from }, i) => {
            const leads = r.leads[s.order] === li, onBeat = Math.abs(s.quarter - Math.round(s.quarter)) < 0.01, bow = bows.get(s), breath = breaths.get(s) || 0, more = louder[li](s) + (bow ? bow.force : 0);
            const lay = leads && !rhythm(s.part) ? behind(s.quarter) / 1000 * (onBeat ? 1 : 0.3) : 0, late = together.late(s.part, s.quarter) + lay, share = touch(s), chordTop = s.top;
            const ahead = leads && r.lanes.length > 1 ? early(s.quarter) / 1000 : 0;
            const chord = s.notes.map((n) => {
                const a = clock.at(swing(n.quarter)), z = clock.until(swing(n.quarter + n.quarters)), full = z - a;
                let duration = share >= 1 ? full * share : Math.max(full * share, share > 0.85 ? full - 0.1 : 0);
                if (breath) duration = Math.min(duration, full - breath); else if (last.has(i) && share > 0.85 && share < 1) duration = Math.min(duration, full * 0.88);
                // A slur on strings and winds is one stroke: the next note is there when this one stops.
                const top = n.midi === chordTop, small = s.notes.length > 1 ? (top ? style.chord * 0.4 : -style.chord * 0.6) : 0;
                return { midi: n.midi, time: Math.max(0, a + late + together.hand(s.part, n.quarter, n.midi) - (top || leads && s.notes.length === 1 ? ahead : 0)), duration: Math.max(0.03, duration), velocity: n.velocity + more + small + together.force(s.part, n.quarter, n.midi) };
            });
            const next = list[i + 1], span = { from: from + late, next: clock.until(swing(s.end)) + late }, sounding = ornamented(score, s, next && next.s, span, chord, style, ledger), length = Math.max(1e-3, span.next - span.from);
            for (const n of sounding) notes.push({
                time: Math.max(0, n.time), duration: n.duration, part: s.part, midi: n.midi, velocity: Math.max(1, Math.min(127, n.velocity)), quarter: Math.max(0, s.quarter + (n.time - span.from) / length * s.quarters), quarters: n.duration / length * s.quarters, written: s.quarter,
                bar: s.bar, order: s.order, at: s.at, event: s.event, voice: s.voice, legato: s.joins, touch: (s.event.articulations || [])[0] || '', leads, bow: bow ? bow.bow : '', breath, grace: !!n.grace,
            });
        });
    });
    notes.sort((a, b) => a.time - b.time || a.part - b.part || a.midi - b.midi);
    // The same key again before it is let go: the first is cut.
    const down = new Map();
    for (const n of notes) { const id = n.part * 128 + n.midi, was = down.get(id); if (was && was.time + was.duration > n.time - 0.004) was.duration = Math.max(0.02, n.time - was.time - 0.004); down.set(id, n); }

    const controls = [...pedalsOf(score, r, style, ledger, clock), ...swellsOf(score, r, style, ledger, spans)].sort((a, b) => a.time - b.time), timeAt = (q) => clock.at(swing(q)), duration = notes.reduce((m, n) => Math.max(m, n.time + n.duration), clock.until(r.total));
    const tempos = [];
    for (let q = 0; q < r.total; q++) tempos.push({ quarter: q, time: clock.at(q), bpm: 60 / Math.max(1e-3, clock.at(q + 1) - clock.at(q)) });
    const decisions = ledger.list.sort((a, b) => a.from - b.from || (a.part === null ? -1 : a.part) - (b.part === null ? -1 : b.part));
    return {
        duration, notes, controls, tempos, timeAt, quarters: r.total, lyrics: r.base.lyrics.map((l) => Object.assign({}, l, { time: timeAt(l.quarter) })), bars: r.bars.map((b) => Object.assign({}, b, { time: timeAt(b.quarter) })),
        style: { name: suits ? suits.name : typeof o.style === 'string' ? o.style : 'its own', title: style.title, why: suits ? suits.why : 'it was asked for' }, phrases: r.phrases.map(({ from, to, peak, strength, why }) => ({ from, to, peak, strength, why })), melody: r.leads.map((l) => (l < 0 ? -1 : r.lanes[l].part)), pauses: clock.pauses, decisions,
    };
}

/** The decisions as lines to read: of all, or of a bar as printed, a part (its number) or a rule. */
export function explain(performance, about) {
    const { bar, part, rule } = about || {}, list = performance.decisions.filter((d) => (rule === undefined || d.rule === rule) && (part === undefined || d.part === part || d.part === null) && (bar === undefined || Number(d.id.split('/').pop()) === bar));
    return [`${performance.style.title}: ${performance.style.why}.`, ...list.map((d) => `${d.id}: ${d.text}; ${d.why}.`)].join('\n');
}
