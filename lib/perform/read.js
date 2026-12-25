// read.js — a score as its player first reads it: what is struck and for how long, in
// lanes (a part's voice each), who has the melody, where its phrases end, and where
// the harmony pulls. Places are in quarters as played, repeats and all.

import { cheapest } from '/lib/compose/core.js';

const S = bro.score;
/** Signs that are worked out in ornaments.js. */
const SIGNS = ['trill', 'mordent', 'prall', 'turn', 'invertedturn'];

/** The score without its small notes and signs, and which event of it stands for which. */
function bare(score) {
    const s = score.clone(), from = new Map();
    s.parts.forEach((p, part) => p.bars.forEach((b, bar) => {
        // Marks for lib/perform say nothing to Score.perform.
        b.marks = b.marks.filter((m) => m.kind !== 'words' || !/^\s*=/.test(m.text));
        b.voices = b.voices.map((voice, v) => {
            let graces = [];
            const out = [];
            voice.forEach((e, index) => {
                const own = score.parts[part].bars[bar].voices[v][index];
                if (e.grace) { graces.push(own); return; }
                from.set(e, { event: own, graces: e.notes.length ? graces : [] });
                if (e.notes.length) graces = [];
                if (e.ornaments) e.ornaments = e.ornaments.filter((o) => !SIGNS.includes(o));
                e.arpeggio = false;
                out.push(e);
            });
            return out;
        });
    }));
    return { s, from };
}

const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** Whether a part plucks at a place, by its words. */
function pluckedIn(part) {
    const turns = part.bars.flatMap((b, bar) => b.marks.filter((m) => m.kind === 'words' && /\b(pizz|arco\b)/i.test(m.text)).map((m) => ({ bar, at: m.at, on: /\bpizz/i.test(m.text) })));
    return (s) => { let on = false; for (const t of turns) if (t.bar < s.bar || t.bar === s.bar && t.at.cmp(s.at) <= 0) ({ on } = t); return on; };
}

/** Strokes of each lane: {lane, part, voice, quarter, quarters, notes, top, event, graces, bar, order, at, joins, closes, plucked}. */
function lanesOf(score, base, from) {
    const lanes = new Map();
    for (const n of base.notes) {
        const key = `${n.part}/${n.voice}`, id = `${n.order}/`, source = from.get(n.event);
        if (!lanes.has(key)) lanes.set(key, { key, part: n.part, voice: n.voice, strokes: [], byEvent: new Map() });
        const lane = lanes.get(key), events = lane.byEvent.get(n.event) || new Map();
        lane.byEvent.set(n.event, events);
        let s = events.get(id);
        if (!s) { s = { lane: key, part: n.part, voice: n.voice, quarter: n.quarter, end: 0, notes: [], event: source.event, graces: source.graces, bar: n.bar, order: n.order, at: n.at }; events.set(id, s); lane.strokes.push(s); }
        s.quarter = Math.min(s.quarter, n.quarter);
        s.end = Math.max(s.end, n.quarter + n.quarters);
        s.notes.push({ midi: n.midi, velocity: n.velocity, quarter: n.quarter, quarters: n.quarters });
    }
    for (const lane of lanes.values()) {
        delete lane.byEvent;
        lane.strokes.sort((a, b) => a.quarter - b.quarter);
        const plucked = pluckedIn(score.parts[lane.part]);
        let open = 0;
        lane.strokes.forEach((s, i) => {
            s.plucked = plucked(s);
            const next = lane.strokes[i + 1], starts = (s.event.slurStart || []).length, ends = (s.event.slurEnd || []).length;
            s.index = i;
            s.quarters = s.end - s.quarter;
            s.top = Math.max(...s.notes.map((n) => n.midi));
            s.low = Math.min(...s.notes.map((n) => n.midi));
            s.velocity = s.notes.reduce((a, n) => a + n.velocity, 0) / s.notes.length;
            open += starts;
            const slurred = open > ends;
            open = Math.max(0, open - ends);
            s.joins = slurred && !!next && next.quarter - s.end < 0.02;
            s.closes = ends > 0 && !slurred;
        });
    }
    return [...lanes.values()].filter((l) => l.strokes.length);
}

/** Who has the melody in each bar as played: numbers of lanes. */
function leadsOf(score, bars, lanes, solo) {
    const tuned = lanes.map((l, i) => i).filter((i) => !score.parts[lanes[i].part].percussion);
    if (!tuned.length) return bars.map(() => -1);
    const inBar = lanes.map((l) => { const out = bars.map(() => []); for (const s of l.strokes) out[s.order].push(s); return out; });
    const mean = (list, f) => list.reduce((a, x) => a + f(x), 0) / (list.length || 1);
    const layers = bars.map((b) => {
        const here = tuned.map((i) => { const list = inBar[i][b.order]; return { i, list, height: list.length ? mean(list, (s) => s.top) : -1, loud: mean(list, (s) => s.velocity) }; }), playing = here.filter((x) => x.list.length), top = Math.max(...playing.map((x) => x.height), 0), loud = mean(playing, (x) => x.loud);
        return here.map(({ i, list, height, loud: own }) => {
            if (solo(lanes[i].part, b.quarter)) return { i, cost: -9 };
            if (!list.length) return { i, cost: 1.4 };
            const tops = list.map((s) => s.top), moves = tops.slice(1).map((v, k) => Math.abs(v - tops[k])), n = list.length;
            let worth = height === top ? 0.75 : Math.max(0, 0.5 - (top - height) / 24);
            worth += 0.5 * Math.min(1, new Set(tops).size / Math.min(n, 5)) + (new Set(list.map((s) => Math.round(s.quarters * 24))).size > 1 ? 0.35 : 0) + (own - loud) / 40;
            if (n > 2) worth -= 0.7 * moves.filter((d) => d > 5).length / moves.length + 0.6 * moves.filter((d) => d === 0).length / moves.length;
            if (n === 1) worth -= 0.25;
            worth -= Math.max(0, mean(list, (s) => s.notes.length) - 2) * 0.2;
            return { i, cost: 1 - worth };
        });
    });
    return cheapest(layers, (c) => c.cost, (a, b) => (a.i === b.i ? 0 : 0.8)).map((c) => c.i);
}

/**
 * A line's phrases, from its rests, long notes, slurs, breaths, cadences and the marks of
 * the form, about four bars each: [{from, to, first, last, peak, strength, why}],
 * `first` and `last` numbers of strokes, `strength` that of the ending, 0 to about 3.
 */
export function phrasesOf(strokes, about) {
    const n = strokes.length, { bar, cadences, turns } = about;
    if (!n) return [];
    const half = strokes.map((s, i) => { const near = strokes.slice(Math.max(0, i - 6), i + 7).map((x) => x.quarters); return median(near); });
    const ends = strokes.map((s, i) => {
        const next = strokes[i + 1], reasons = [];
        let w = 0;
        const add = (v, text) => { if (v > 0) { w += v; if (v >= 0.3) reasons.push(text); } };
        if (!next) return { w: 3, reasons: ['the end'] };
        const gap = next.quarter - s.end;
        if (gap < -0.02) return { w: -9, reasons };
        add(gap > 0.05 ? 0.5 + Math.min(2, gap) * 0.5 : 0, 'a rest');
        if (s.joins) w -= 1.2;
        add(Math.min(1, (s.quarters / (half[i] || 1) - 1) * 0.35), 'a long note');
        add(s.closes ? 0.45 : 0, 'the end of a slur');
        add((s.event.ornaments || []).includes('breath') ? 2 : 0, 'a breath mark');
        add(s.event.fermata ? 1.5 : 0, 'a fermata');
        add(Math.abs(next.top - s.top) > 7 ? 0.2 : 0, 'a leap');
        if (next.at.n === 0) add(0.25, 'a bar line');
        add(cadences.has(s.bar) && next.bar !== s.bar ? 0.7 : 0, 'a cadence');
        add(turns.has(next.bar) && next.at.n === 0 && next.bar !== s.bar ? 1.6 : 0, 'a new section');
        return { w, reasons };
    });
    // The best way to cut it: endings that are plain to hear, lengths near four bars.
    const best = new Float64Array(n + 1).fill(-1e9), back = new Int32Array(n + 1);
    best[0] = 0;
    for (let i = 0; i < n; i++) {
        if (best[i] < -1e8) continue;
        for (let j = i; j < n; j++) {
            const bars = (strokes[j].end - strokes[i].quarter) / bar;
            if (bars > 12 && j > i) break;
            const off = Math.log2(Math.max(0.12, bars) / 4), v = best[i] + ends[j].w - 0.75 - 0.55 * off * off;
            if (v > best[j + 1]) { best[j + 1] = v; back[j + 1] = i; }
        }
    }
    const out = [];
    for (let j = n; j > 0; j = back[j]) out.unshift([back[j], j - 1]);
    return out.map(([first, last]) => {
        let peak = first;
        for (let i = first; i <= last; i++) { const a = strokes[i], b = strokes[peak]; if (a.top > b.top || a.top === b.top && i - first < (last - first) * 0.75 && a.quarters >= b.quarters) peak = i; }
        return { from: strokes[first].quarter, to: strokes[last].end, first, last, peak: strokes[peak].quarter, top: strokes[peak].top, strength: Math.max(0, ends[last].w), why: ends[last].reasons.join(' and ') || 'its length' };
    });
}

const FIFTHS = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
/** How far each chord stands from rest, 0 to 1. */
function tensionsOf(chords) {
    return chords.map((c) => {
        const chord = S.chord(c.chord), key = S.key(c.key), home = key.fifths + (key.mode === 'minor' ? 3 : 0), root = FIFTHS[chord.root.step] + 7 * chord.root.alter, far = Math.min(6, Math.abs(root - home));
        const sharp = chord.tones.some((t) => t[0] === 7) ? 0.25 : 0, foreign = c.roman.includes('/') || /^[b#]/.test(c.roman) ? 0.3 : 0, dim = chord.tones.some((t) => t[1] === 6) ? 0.15 : 0;
        return { bar: c.bar, at: c.at.valueOf() * 4, value: Math.min(1, far * 0.09 + sharp + foreign + dim), chord: c.chord, roman: c.roman };
    });
}

/**
 * The reading: {base, bars, total, lanes, leads, melody, phrases, tension(q), hasLevels,
 * hasPedal, barQuarters}. `base` is bro.score's performance of the bare score, exact.
 */
export function read(score, options, solo) {
    solo = solo || (() => false);
    const o = options || {}, { s, from } = bare(score), base = s.perform({ human: 0, phrasing: 0, swing: 0.5, pedal: 'marked', tempo: o.tempo || 1, repeats: o.repeats !== false }), { bars } = base, total = base.quarters;
    const lanes = lanesOf(score, base, from), leads = leadsOf(score, bars, lanes, solo);
    const melody = lanes.flatMap((l, i) => l.strokes.filter((x) => leads[x.order] === i)).sort((a, b) => a.quarter - b.quarter).filter((x, i, all) => !i || x.quarter >= all[i - 1].quarter + 0.01);
    const sounds = lanes.some((l) => !score.parts[l.part].percussion), analysis = sounds ? s.analyse() : { chords: [], cadences: [] };
    const cadences = new Set(analysis.cadences.map((c) => c.bar)), turns = new Set();
    score.bars.forEach((b, i) => { if (i && (b.repeatStart || b.tempos.some((t) => t.at.n === 0) || b.marks.some((m) => ['rehearsal', 'segno', 'coda'].includes(m.kind)) || b.key.fifths !== score.bars[i - 1].key.fifths || ['double', 'final'].includes(score.bars[i - 1].barline) || score.bars[i - 1].repeatEnd)) turns.add(i); });
    const about = { bar: median(score.bars.map((b) => b.length.valueOf() * 4)) || 4, cadences, turns };
    for (const l of lanes) l.phrases = phrasesOf(l.strokes, about);
    const pulls = tensionsOf(analysis.chords), byBar = new Map();
    for (const t of pulls) { if (!byBar.has(t.bar)) byBar.set(t.bar, []); byBar.get(t.bar).push(t); }
    let last = null;
    const held = score.bars.map((_, i) => { const before = last, list = byBar.get(i) || []; if (list.length) last = list[list.length - 1]; return { before, list }; });
    const pullAt = (order, q) => { const b = bars[order], { before, list } = held[b.bar]; let now = before; for (const t of list) { if (b.quarter + t.at > q + 0.01) break; now = t; } return now; };
    return {
        base, bars, total, lanes, leads, melody, solo, phrases: phrasesOf(melody, about), barQuarters: about.bar,
        /** The chord there and how it pulls: {value, chord, roman}, or null. */
        pullAt, hasLevels: score.parts.map((p) => p.bars.some((b) => b.marks.some((m) => m.kind === 'dynamic' || m.kind === 'wedge'))), hasPedal: score.parts.map((p) => p.bars.some((b) => b.marks.some((m) => m.kind === 'pedal'))),
    };
}
