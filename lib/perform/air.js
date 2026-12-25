// air.js — bows and breath: what a player's arm and lungs ask of a line. A bow goes down
// on the strong beat, once for a slur, and lasts only so long; a breath is taken where
// a phrase ends, or before the air is gone at the place that harms least.

import { breathOf } from '/lib/compose/orchestra.js';
import { weightOf } from './loud.js';

const BOWED = ['violin', 'viola', 'cello', 'double bass'];
/** Seconds one bow lasts at a loudness: soft notes need little of it. */
export const bowOf = (velocity) => 8.5 - 5.5 * Math.max(0, Math.min(1, (velocity - 30) / 85));

/** Bows of a lane: a Map from stroke to {bow: 'down'|'up', first, force}. `spans` are its strokes as {s, from, to}. */
export function bowsOf(score, r, lane, spans, ledger) {
    const out = new Map(), part = score.parts[lane.part];
    if (!BOWED.includes(part.instrument)) return out;
    const starts = new Set(lane.phrases.map((p) => p.first));
    let dir = 'up', until = -9, began = 0;
    spans.forEach(({ s, from, to }, i) => {
        if (s.plucked) return;
        const before = spans[i - 1], joined = before && before.s.joins, signs = s.event.ornaments || [];
        if (joined && to - began <= bowOf(s.velocity) * 1.15) { out.set(s, { bow: dir, first: false, force: 0 }); until = s.end; return; }
        const strong = weightOf(score.bars[s.bar], s.at) >= 0.5, rested = s.quarter - until > 0.24, other = dir === 'down' ? 'up' : 'down';
        let want = signs.includes('downbow') ? 'down' : signs.includes('upbow') ? 'up' : other, why = 'the bow turns with each stroke';
        // After a rest, or at a phrase, the bow is set anew: down on a strong beat, up before one.
        if (signs.includes('downbow') || signs.includes('upbow')) why = 'the sign stands over the note';
        else if (rested || starts.has(i) || !before) { want = strong ? 'down' : 'up'; why = strong ? 'a phrase begins on a strong beat, where the arm is heavy' : 'an upbeat, which leads into the bar'; }
        const turned = joined ? 'the slur is longer than a bow, which turns inside it' : '';
        if (starts.has(i) || turned || want === dir || signs.length && want !== other) want = ledger.decide({ rule: 'bow', part: lane.part, q: s.quarter, to: s.end, value: want, on: 'down', text: (x) => `${x} bow${turned ? ', turned unheard' : want === dir ? ', taken again' : ''}`, why: turned || why });
        if (want !== 'up' && want !== 'down') want = other;
        dir = want;
        began = from;
        until = s.end;
        out.set(s, { bow: dir, first: !joined, force: turned ? -2 : dir === 'down' ? (strong ? 2.5 : 1) : -1 });
    });
    return out;
}

/** Breaths of a lane: a Map from the stroke before each to the seconds taken from it. */
export function breathsOf(score, r, lane, spans, ledger) {
    const out = new Map(), part = score.parts[lane.part], own = part.percussion || lane.voice % 4 ? 0 : breathOf(part.instrument);
    if (!own || !spans.length) return out;
    const choir = part.instrument === 'choir', ends = new Map(lane.phrases.map((p) => [p.last, p])), marked = ledger.asked('breath', lane.part).map((m) => m.q);
    const take = (i, value, why) => {
        const { s, from, to } = spans[i], next = spans[i + 1];
        if (!next) return;
        const v = ledger.decide({ rule: 'breath', part: lane.part, q: s.end, about: s.quarter, value: Math.min(value, (to - from) * 0.45), on: 0.25, text: (x) => `a breath of ${x.toFixed(2)} s, off the end of the note`, why });
        if (v > 0) out.set(s, Math.min(v, (to - from) * 0.6));
    };
    let start = 0;
    for (let i = 0; i < spans.length; i++) {
        const { s, to } = spans[i], next = spans[i + 1], most = own * (1.15 - 0.4 * Math.max(0, Math.min(1, (s.velocity - 40) / 70)));
        if (!next) break;
        // A rest is a breath.
        if (next.from - to > 0.25) { start = i + 1; continue; }
        const p = ends.get(i), sign = (s.event.ornaments || []).includes('breath'), asked = marked.some((q) => Math.abs(q - s.quarter) < 0.02 || Math.abs(q - s.end) < 0.02);
        if (sign || asked) { take(i, 0.28, 'it is marked'); start = i + 1; continue; }
        if (p && p.strength >= 0.8 && !s.joins) { take(i, 0.2 + 0.05 * Math.min(2, p.strength), `the phrase ends, by ${p.why}`); start = i + 1; continue; }
        // A choir breathes one by one, and nobody hears it.
        if (choir || next.to - spans[start].from <= most) continue;
        let best = -1, worth = -1e9;
        for (let k = start; k <= i; k++) {
            const x = spans[k], used = x.to - spans[start].from;
            if (used < most * 0.35) continue;
            const w = (x.to - x.from) * 0.8 - (x.s.joins ? 1.6 : 0) + (x.s.closes ? 0.5 : 0) + (spans[k + 1].s.at.n === 0 ? 0.25 : 0) + 0.6 * used / most + Math.min(5, Math.abs(spans[k + 1].s.top - x.s.top)) * 0.06;
            if (w > worth) { worth = w; best = k; }
        }
        if (best < 0) best = i;
        const long = next.to - spans[start].from;
        take(best, 0.22, `${long.toFixed(1)} s without a rest, and a ${part.instrument} has air for about ${Math.round(most)}`);
        start = best + 1;
        i = Math.max(best, start - 1);
    }
    return out;
}
