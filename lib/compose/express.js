// express.js — how it is played. `mark` writes into the score what a player needs to
// be told: loudness that follows the piece, hairpins to each summit, breaths, an end
// that slows. `interpret` takes bro.score's own performance, which has the phrasing,
// swing, ornaments and pedal, and adds what players do together: time that gives at
// the ends of phrases, air between them, and a tune that stands out.

import { ZERO } from './core.js';
import { breathOf } from './orchestra.js';

const STEPS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff'];

const partNumber = (score, part) => {
    if (part === undefined || typeof part === 'number') return part;
    const i = score.parts.findIndex((p) => p.name === part);
    if (i < 0) throw new RangeError(`lib/compose: there is no part '${part}'`);
    return i;
};
/** The part that has the tune: the highest that moves, or the one named. */
export function leading(score, part) {
    if (part !== undefined) return partNumber(score, part);
    let best = 0, worth = -Infinity;
    score.parts.forEach((p, i) => {
        if (p.percussion) return;
        let sum = 0, count = 0;
        for (const x of score.events(i)) if (x.voice === 0 && x.event.notes.length && !x.event.grace) { sum += bro.score.midiOf(x.event.notes[x.event.notes.length - 1]); count++; }
        const w = count ? sum / count + 12 * Math.log2(1 + count / score.bars.length) : -Infinity;
        if (w > worth) { worth = w; best = i; }
    });
    return best;
}

/**
 * The phrases of a performance's part, from its rests, breaths, slurs and long
 * notes: [{from, to, peak}] in quarters as played.
 */
export function phrasesOf(performance, part) {
    const strokes = new Map();
    for (const n of performance.notes) {
        if (n.part !== part || n.voice !== 0 || n.grace) continue;
        const from = performance.bars[n.order].quarter + n.at.valueOf() * 4, k = Math.round(from * 960), was = strokes.get(k);
        // What an ornament adds is short, and the note it stands on is not.
        if (!was || n.midi > was.midi) strokes.set(k, { from, midi: n.midi, to: from + Math.max(n.quarters, n.event.length.valueOf() * 4), event: n.event });
    }
    const list = [...strokes.values()].sort((a, b) => a.from - b.from), out = [];
    let first = 0;
    list.forEach((s, i) => {
        const next = list[i + 1], gap = next ? next.from - s.to : 9, slurred = (s.event.slurEnd || []).length > 0, long = s.to - s.from >= 1.5 && next && s.to - s.from >= 2 * (next.to - next.from);
        if (next && !(gap > 0.4 || (s.event.ornaments || []).includes('breath') || (long || slurred && s.to - s.from >= 1) && s.to - list[first].from >= 6)) return;
        const group = list.slice(first, i + 1);
        first = i + 1;
        // A stroke or two alone is no phrase, but goes with the one before.
        if (out.length && group[group.length - 1].to - group[0].from < 2) { out[out.length - 1].to = group[group.length - 1].to; return; }
        out.push({ from: group[0].from, to: group[group.length - 1].to, peak: group.reduce((a, b) => (b.midi >= a.midi ? b : a)).from });
    });
    return out;
}

/**
 * Marks for a score that has none, in a copy: loudness from `energy` (0 to 1 for each
 * bar, as a plan has it; from where the tune goes if not given) between `soft` and
 * `loud`, hairpins to the summits, and a slowing at the end. A part that has marks
 * of its own keeps them.
 */
export function mark(score, options) {
    const o = Object.assign({ soft: 'p', loud: 'f', every: 4, slow: true, words: 'rit.' }, options), s = score.clone(), lead = leading(s, o.lead), low = STEPS.indexOf(o.soft), high = STEPS.indexOf(o.loud);
    if (low < 0 || high < low) throw new RangeError(`lib/compose: loudness goes up from soft to loud, of ${STEPS.join(', ')}`);
    const energy = o.energy || heights(s, lead), blocks = [];
    for (let b = 0; b < s.bars.length; b += o.every) {
        const part = energy.slice(b, b + o.every), mean = part.reduce((a, x) => a + x, 0) / (part.length || 1);
        blocks.push({ bar: b, level: Math.round(low + (high - low) * Math.max(0, Math.min(1, mean))) });
    }
    s.parts.forEach((p, i) => {
        if (p.bars.some((b) => b.marks.some((m) => m.kind === 'dynamic' || m.kind === 'wedge'))) return;
        const under = i === lead || s.parts.length === 1 ? 0 : 1;
        blocks.forEach((b, k) => {
            const now = Math.max(0, b.level - under), before = k ? Math.max(0, blocks[k - 1].level - under) : -1;
            if (now === before) return;
            p.bars[b.bar].marks.push({ at: ZERO, staff: 0, kind: 'dynamic', value: STEPS[now] });
            if (k) p.bars[Math.max(blocks[k - 1].bar, b.bar - 2)].marks.push({ at: ZERO, staff: 0, kind: 'wedge', type: now > before ? 'crescendo' : 'diminuendo', end: { bar: b.bar - 1, at: s.bars[b.bar - 1].length } });
        });
    });
    const at = s.bars.length - 2;
    if (o.slow && at > 3 && !s.parts.some((p) => p.bars.slice(at - 1).some((b) => b.marks.some((m) => m.kind === 'words')))) s.parts[lead].bars[at].marks.push({ at: ZERO, staff: 0, kind: 'words', text: o.words });
    return s;
}
function heights(score, lead) {
    const tops = score.bars.map(() => null);
    for (const x of score.events(lead)) for (const n of x.event.notes) tops[x.bar] = Math.max(tops[x.bar] === null ? -1 : tops[x.bar], bro.score.midiOf(n));
    const there = tops.filter((t) => t !== null), low = Math.min(...there), high = Math.max(...there);
    let last = 0.4;
    return tops.map((t) => { if (t !== null) last = high > low ? (t - low) / (high - low) : 0.5; return last; });
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * A performance as `Score.play` and `render` take it: {performance}. `rubato` (0 to 1
 * and more) is how much time gives at the ends of phrases and presses on inside
 * them; `air` how much of its last note a breathing player leaves; `voicing` how far
 * the tune stands out, in steps of loudness. The rest goes to `Score.perform`.
 */
export function interpret(score, options) {
    const o = Object.assign({ rubato: 0.6, air: 1, voicing: 6 }, options), p = score.perform(o), lead = leading(score, o.lead), phrases = phrasesOf(p, lead), end = p.quarters;
    const beat = (q) => p.timeAt(Math.min(end, q + 0.5)) - p.timeAt(Math.max(0, q - 0.5));
    const give = phrases.map((f) => {
        const long = Math.min(1, (f.to - f.from) / 12), amount = o.rubato * 0.42 * (0.4 + 0.6 * long) * beat(f.to);
        return { from: f.from, peak: Math.max(f.from + 0.5, f.peak), to: f.to, amount, press: Math.min(amount * 0.6, 0.05 * (f.peak - f.from) * beat(f.from)) };
    });
    // Seconds that a place comes later than written: gathered before the summit, given back by the end of the phrase, and more.
    const later = (q) => {
        let t = 0;
        for (const g of give) {
            if (q <= g.from) break;
            const wide = Math.min(2, (g.to - g.from) / 2);
            t += g.amount * ease((q - (g.to - wide)) / wide);
            if (g.press > 0 && g.to - wide > g.peak) t -= g.press * (ease((q - g.from) / (g.peak - g.from)) - ease((q - g.peak) / (g.to - wide - g.peak)));
        }
        return t;
    };
    const near = (q, list) => list.some((f) => Math.abs(f.to - q) < 0.02), own = score.parts.map((_, i) => (i === lead ? phrases : phrasesOf(p, i)));
    const notes = p.notes.map((n) => {
        const part = score.parts[n.part], from = later(n.quarter), to = later(n.quarter + n.quarters), breath = part.percussion ? 0 : breathOf(part.instrument), slot = p.bars[n.order], stops = slot ? slot.quarter + n.at.valueOf() * 4 + n.quarters : -1;
        let duration = n.duration + to - from;
        if (breath && o.air && near(stops, own[n.part])) duration = Math.max(duration * 0.6, duration - 0.14 * o.air);
        const velocity = n.velocity + (score.parts.length === 1 ? (n.voice === 0 ? o.voicing * 0.4 : -o.voicing * 0.6) : n.part === lead ? o.voicing * 0.5 : -o.voicing * 0.5);
        return Object.assign({}, n, { time: n.time + from, duration: Math.max(0.03, duration), velocity: Math.max(1, Math.min(127, velocity)) });
    }).sort((a, b) => a.time - b.time || a.part - b.part || a.midi - b.midi);
    const move = (x) => Object.assign({}, x, { time: x.time + later(x.quarter) });
    return Object.assign({}, p, {
        notes, controls: p.controls.map(move).sort((a, b) => a.time - b.time), lyrics: p.lyrics.map(move), tempos: p.tempos.map(move), bars: p.bars.map(move), phrases,
        duration: notes.reduce((m, n) => Math.max(m, n.time + n.duration), p.duration + later(end)), timeAt: (q) => p.timeAt(q) + later(q),
    });
}
