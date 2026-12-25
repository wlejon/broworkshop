// fingers.js — which finger plays what on a keyboard: the way through a hand's notes that
// stretches and crosses least, thumbs under fingers in runs, no thumb on a black key
// where there is a choice.

import { cheapest } from '/lib/compose/core.js';
import { partNumber, strokesOf } from './strokes.js';

/** Semitones between fingers of an easy hand, and as far as they go. */
const EASY = { 12: 2, 13: 4, 14: 5, 15: 7, 23: 2, 24: 3.5, 25: 5, 34: 1.5, 35: 3.5, 45: 2 }, MOST = { 12: 7, 13: 9, 14: 10, 15: 14, 23: 4, 24: 6, 25: 9, 34: 3, 35: 6, 45: 4 };
const black = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

/** Cost of finger b after finger a, d semitones towards the little finger. */
function move(a, b, d) {
    if (a === b) return d ? 3.5 + Math.abs(d) * 0.15 : 0;
    if (!d) return 1.2;
    if ((b - a) * d > 0) { const id = Math.min(a, b) * 10 + Math.max(a, b), far = Math.abs(d); return Math.abs(far - EASY[id]) * 0.4 + Math.max(0, far - MOST[id]) * 2; }
    // Across: the thumb under a finger, or a finger over it.
    const thumb = a === 1 ? b : b === 1 ? a : 0, onwards = b === 1 ? d > 0 : d < 0;
    return thumb && thumb < 5 && onwards && Math.abs(d) <= 5 ? 1 + Math.max(0, Math.abs(d) - 2) * 0.8 + (thumb === 4 ? 0.3 : 0) : 9;
}
const HANDS = [];
for (let bits = 1; bits < 32; bits++) { const f = [1, 2, 3, 4, 5].filter((x) => bits & (1 << (x - 1))); (HANDS[f.length] || (HANDS[f.length] = [])).push(f); }

/** Fingers for a hand's strokes, each [{notes: [{midi}], from, to}]: for every stroke those of its notes from the lowest up. */
export function fingersFor(strokes, hand) {
    if (!strokes.length) return [];
    // The left hand is the right one in a mirror.
    const left = hand === 'left', list = strokes.map((s) => { const m = s.notes.map((n) => n.midi).sort((a, b) => a - b).slice(0, 5); return left ? m.map((x) => -x).reverse() : m; });
    const own = (f, i) => {
        const m = list[i];
        let cost = 0;
        for (let k = 0; k < m.length; k++) { if (black(m[k])) cost += f[k] === 1 ? 1 : f[k] === 5 ? 0.4 : 0; if (f[k] === 4) cost += 0.12; if (k) { const id = f[k - 1] * 10 + f[k], d = m[k] - m[k - 1]; cost += Math.abs(d - EASY[id]) * 0.35 + Math.max(0, d - MOST[id]) * 3; } }
        return cost;
    };
    const way = cheapest(list.map((m) => HANDS[m.length]), own, (a, b, i) => {
        const p = list[i - 1], q = list[i], rest = strokes[i].from - strokes[i - 1].to > 0.24, low = q[0] - p[0], high = q[q.length - 1] - p[p.length - 1];
        // With time, or too far to reach, the whole hand is put down anew.
        if (rest || Math.min(Math.abs(low), Math.abs(high)) > 9) return 0.3;
        return (move(a[0], b[0], low) + move(a[a.length - 1], b[b.length - 1], high)) / 2;
    });
    return way.map((f) => (left ? f.slice().reverse() : f));
}

/** The score, copied, with fingers written at a keyboard part's notes; `sparse` only where the hand moves. */
export function handed(score, part, options) {
    const o = Object.assign({ sparse: false }, options), s = score.clone(), pi = partNumber(s, part);
    for (const staff of [0, 1]) {
        const list = strokesOf(s, pi).filter((x) => x.staff === staff && x.voice % 4 === 0), found = fingersFor(list, staff ? 'left' : 'right');
        let before = null;
        list.forEach((x, i) => {
            const f = found[i], at = x.notes.map((n) => n.midi).sort((a, b) => a - b), base = at[0] - (staff ? -1 : 1) * f[0] * 2, moved = !before || Math.abs(base - before.base) > 4 || x.bar !== before.bar && x.at.n === 0;
            before = { base, bar: x.bar };
            if (x.event.fingering || o.sparse && !moved) return;
            // Notes held over from before have their finger already.
            if (x.notes.length === x.event.notes.length && x.notes.length <= 5) { x.event.notes.sort((a, b) => bro.score.midiOf(a) - bro.score.midiOf(b)); x.event.fingering = f.slice(); }
        });
    }
    return s;
}
