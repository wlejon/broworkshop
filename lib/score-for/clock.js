// clock.js — bars and tempos that meet a picture. Every scene begins on a bar line, what
// happens inside it falls on a beat, and the tempo stays as near as it can to what is
// wanted and to what it was.
//
//   const fit = solve([{ from: 0, to: 8.4, tempo: 72, hits: [{ at: 3.1, weight: 1 }] }, ...], { metres: ['4/4', '3/4'] });
//   fit.bars;                 // [{ time: '4/4', start, quarters, scene }]
//   fit.clock.at(12);         // seconds of the twelfth quarter, as Score.perform has it
//
// Ways to make up a difference, from the cheapest: another tempo by a few percent, a bar of
// another length near the end of a scene, a ritardando over its last bar, a fermata on it.

import { cheapest } from '/lib/compose/core.js';

/** Beats in a bar, quarters in a beat, and what a bar of so many beats is called. */
const METRES = {
    '4/4': { beats: 4, quarter: 1, name: (n) => `${n}/4`, longer: [5], shorter: [2, 3] }, '3/4': { beats: 3, quarter: 1, name: (n) => `${n}/4`, longer: [4], shorter: [2] },
    '2/4': { beats: 2, quarter: 1, name: (n) => `${n}/4`, longer: [3], shorter: [] }, '6/8': { beats: 2, quarter: 1.5, name: (n) => `${n * 3}/8`, longer: [3], shorter: [] },
};
// Score.perform slows evenly with the beats to this share of the tempo, and so a bar of `rit.` lasts longer by LONGER.
const SLOWER = 0.68, LONGER = Math.log(SLOWER) / (SLOWER - 1) - 1;
/** What a fermata adds to a note of so many quarters, by the first tempo of the piece, as Score.perform has it. */
const heldFor = (quarters, bpm) => Math.min(3, Math.max(0.5, quarters * 0.7) * 60 / bpm);
const square = (x) => x * x;

/** Seconds of places in quarters, and back: tempos {q, bpm, to (at the next)}, holds {q, seconds}. */
export class Clock {
    constructor(points, holds, quarters) {
        let t = 0;
        this.quarters = quarters;
        this.points = points.map((p, i) => { const end = i + 1 < points.length ? points[i + 1].q : quarters, x = Object.assign({}, p, { end, time: t }); t += this.span(x, end - p.q); return x; });
        this.holds = holds;
    }
    span(p, q) {
        if (p.to === undefined || p.end <= p.q) return q * 60 / p.bpm;
        const slope = (p.to - p.bpm) / (p.end - p.q);
        return 60 / slope * Math.log((p.bpm + slope * q) / p.bpm);
    }
    at(q) {
        let p = this.points[0], t = 0;
        for (const x of this.points) { if (x.q > q + 1e-9) break; p = x; }
        for (const h of this.holds) if (h.q <= q + 1e-9) t += h.seconds;
        return t + p.time + this.span(p, q - p.q);
    }
    where(t) { let lo = 0, hi = this.quarters; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (this.at(m) <= t) lo = m; else hi = m; } return (lo + hi) / 2; }
    get seconds() { return this.at(this.quarters); }
}

/** The ways to divide so many beats into bars: [{beats: [4, 4, 2], odd}]. */
function layouts(n, metre) {
    const m = metre.beats, k = Math.floor(n / m), r = n % m, full = (c) => new Array(c).fill(m), out = [];
    if (!r) return [{ beats: full(k), odd: 0 }];
    if (!k) return metre.shorter.includes(r) ? [{ beats: [r], odd: 0.3 }] : [];
    const put = (count, size) => { for (const at of new Set([count, count - 1, Math.round(count / 2)])) if (at >= 0 && at <= count) { const beats = full(count); beats.splice(at, 0, size); out.push({ beats, odd: 0.8 + (at === count ? 0 : at === count - 1 ? 0.05 : 0.15) }); } };
    if (metre.shorter.includes(r)) put(k, r);
    if (metre.longer.includes(m + r)) put(k - 1, m + r);
    return out;
}

/** One way through a scene: its bars, and tempos bent so that what happens in it falls on beats. */
function wayThrough(scene, metre, layout, end, bpm0) {
    const { beats } = layout, n = beats.reduce((a, b) => a + b, 0), last = beats[beats.length - 1], slow = end === 'rit' ? last : 0, length = scene.to - scene.from - (end === 'hold' ? heldFor(last * metre.quarter, bpm0) : 0);
    if (length <= 0) return null;
    const lasting = (b) => b + slow * LONGER, starts = new Set(beats.map((_, i) => beats.slice(0, i).reduce((a, b) => a + b, 0))), turns = [], met = [];
    let from = 0, at = 0, v = 60 * lasting(n) / length, cost = layout.odd + 0.6 * square(Math.log(v / scene.tempo) / 0.07);
    cost += end === 'rit' ? (scene.slows ? 0 : 0.9) : scene.slows ? 0.8 : 0;
    cost += end === 'hold' ? (scene.held ? 0 : 1.6) : scene.held ? 1.2 : 0;
    const place = (b, w) => (starts.has(b) ? 0 : Number.isInteger(b) ? 0.15 : 0.5) * w;
    for (const h of scene.hits) {
        const t = h.at - scene.from, here = at + (t - from) * v / 60, near = Math.round(here * 2) / 2;
        if (here < n - slow + 0.02 && Math.abs(here - near) * 60 / v <= 0.012) { met.push({ hit: h, beat: near }); cost += place(near, h.weight); continue; }
        let best = null;
        for (const b of new Set([Math.round(here), Math.floor(here * 2) / 2, Math.ceil(here * 2) / 2])) {
            if (b - at < 1 || n - slow - b < 1) continue;
            const v1 = 60 * (b - at) / (t - from), v2 = 60 * lasting(n - b) / (length - t), off = Math.max(Math.abs(Math.log(v1 / v)), Math.abs(Math.log(v2 / v)));
            if (!(off < 0.1)) continue;
            const c = 0.4 * (square(Math.log(v1 / v) / 0.05) + square(Math.log(v2 / v1) / 0.05)) + place(b, h.weight);
            if (!best || c < best.c) best = { b, v1, v2, c };
        }
        if (!best || best.c > 2.5 * h.weight) { met.push({ hit: h, beat: Math.max(0, Math.min(n - 0.5, near)), missed: true }); cost += 2.5 * h.weight; continue; }
        turns.push({ beat: at, v: best.v1 });
        met.push({ hit: h, beat: best.b });
        cost += best.c;
        from = t; at = best.b; v = best.v2;
    }
    turns.push({ beat: at, v });
    return { metre, beats, n, end, slow, turns, met, cost, first: turns[0].v, last: v };
}

function waysThrough(scene, metre, bpm0) {
    const out = [], seconds = scene.to - scene.from;
    for (const wide of [1.38, 2.2]) {
        for (let n = Math.max(1, Math.ceil(seconds * scene.tempo / 60 / wide)); n <= Math.floor(seconds * scene.tempo / 60 * wide); n++) for (const l of layouts(n, metre)) for (const end of ['', 'rit', 'hold']) {
            // A fermata stands on one written note, and that has to be the bar; and somebody has to play it.
            if (end === 'hold' && scene.silent) continue;
            if (end === 'hold' && ![2, 3, 4].includes(l.beats[l.beats.length - 1] * (metre.quarter === 1 ? 1 : 1.5))) continue;
            const w = wayThrough(scene, metre, l, end, bpm0);
            if (w) out.push(w);
        }
        if (out.length) break;
    }
    if (!out.length) throw new RangeError(`lib/score-for: no bar fits ${seconds.toFixed(2)} s at ${Math.round(scene.tempo)} beats a minute`);
    return out.sort((a, b) => a.cost - b.cost).slice(0, 70);
}

/**
 * Bars for scenes, each {from, to, tempo (beats a minute wanted), metre?, hits: [{at, weight}],
 * slows?, held?, silent?}, one after another without gaps. Gives {metre, bars: [{time, start,
 * quarters, scene}], tempos: [{q, beat, quarter, bar, at}], ends: ['', 'rit', 'hold'],
 * met: [{hit, q, missed}], clock, cost}. `metres` are those to choose from for all that do
 * not say theirs.
 */
export function solve(scenes, options) {
    const { metres = ['4/4', '3/4'] } = options || {};
    for (const s of scenes) for (const m of [s.metre, ...metres]) if (m && !METRES[m]) throw new RangeError(`lib/score-for: '${m}' is no metre of ${Object.keys(METRES).join(', ')}`);
    let best = null;
    for (const [i, name] of metres.entries()) {
        const own = scenes.map((s) => METRES[s.metre || name]), bpm0 = scenes[0].tempo * own[0].quarter;
        const path = cheapest(scenes.map((s, k) => waysThrough(Object.assign({ hits: [] }, s), own[k], bpm0)), (w) => w.cost, (a, b, k) => 0.4 * square((Math.log(b.first / a.last) - Math.log(scenes[k].tempo / scenes[k - 1].tempo)) / 0.05));
        const cost = i * 0.1 + path.reduce((a, w, k) => a + w.cost + (k ? 0.4 * square((Math.log(w.first / path[k - 1].last) - Math.log(scenes[k].tempo / scenes[k - 1].tempo)) / 0.05) : 0), 0);
        if (!best || cost < best.cost) best = { path, cost, metre: name };
    }
    return laidOut(scenes, best);
}

/** The way chosen, with tempos that can be printed; what rounding them leaves is made good at the next turn. */
function laidOut(scenes, { path, cost, metre }) {
    const bars = [], tempos = [], points = [], holds = [], met = [];
    let q = 0, now = 0, bpm0 = 0;
    path.forEach((w, scene) => {
        const start = q, { quarter } = w.metre, last = w.beats[w.beats.length - 1] * quarter;
        for (const b of w.beats) { bars.push({ time: w.metre.name(b), start: q, quarters: b * quarter, scene }); q += b * quarter; }
        const barOf = (x) => { let i = bars.length - 1; while (bars[i].start > x + 1e-9) i--; return i; };
        w.turns.forEach((turn, i) => {
            const next = w.turns[i + 1], beats = (next ? next.beat : w.n) - turn.beat, until = next ? w.met.find((m) => !m.missed && m.beat === next.beat).hit.at : scenes[scene].to, lasting = beats + (next ? 0 : w.slow * LONGER), room = until - now;
            let v = 60 * lasting / room;
            if (!next && w.end === 'hold') for (let k = 0; k < 40; k++) v = 60 * lasting / (room - heldFor(last, bpm0 || v * quarter));
            const tenth = Math.round(v * 10) / 10;
            v = Math.abs(60 * lasting / tenth - 60 * lasting / v) < 0.004 ? tenth : Math.round(v * 100) / 100;
            bpm0 = bpm0 || v * quarter;
            const at = start + turn.beat * quarter, slowly = !next && w.slow ? q - last : null, bar = barOf(at);
            tempos.push({ q: at, beat: v, quarter, bar, at: at - bars[bar].start });
            if (slowly !== null && slowly <= at + 1e-9) points.push({ q: at, bpm: v * quarter, to: v * quarter * SLOWER });
            else { points.push({ q: at, bpm: v * quarter }); if (slowly !== null) points.push({ q: slowly, bpm: v * quarter, to: v * quarter * SLOWER }); }
            now += 60 * lasting / v;
            if (!next && w.end === 'hold') { const seconds = heldFor(last, bpm0); holds.push({ q, seconds }); now += seconds; }
        });
        for (const m of w.met) met.push({ hit: m.hit, q: start + m.beat * quarter, missed: !!m.missed, scene });
    });
    return { metre, bars, tempos, ends: path.map((w) => w.end), met, clock: new Clock(points, holds, q), cost };
}
