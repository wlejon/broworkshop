// hands.js — what goes on under a tune and answers it: a left hand's chords, and a drummer with brushes.
//
//   import { comp, brushes } from '/lib/jazz/hands.js';
//   comp(c, { from, to, lead, heat })       // [{ at, long, keys, loud }]: chords in the holes that `lead` leaves
//   brushes({ from, to, lead, heat, sections })   // [{ at, what: 'sweep' | 'tap' | 'slap' | 'tom' | 'kick' | 'hat' | 'cymbal', loud, long }]
//
// Both listen: `lead` is the line on top (at, long, key, loud, in beats). A chord comes with an accent of it or
// where it rests; the brushes say its last few beats back to it, now and then, when it stops for breath.
import { dice } from './changes.js';

/** A chord for a left hand without its root (the bass has that): third and seventh, and a color or two between. */
export function voicing(a, was = null, { low = 50, high = 67 } = {}) {
    const [r, t, f, s] = a.tones, nine = a.colors.find((p) => [1, 2, 3].includes((p - r + 12) % 12)) ?? r, top = a.pulls ? a.colors.find((p) => [8, 9].includes((p - r + 12) % 12)) ?? f : f, sets = [[t, top, s, nine], [s, nine, t, top]], all = [];
    for (const set of sets) for (let k = low; k <= low + 11; k++) { if (k % 12 !== set[0]) continue; const keys = [k]; for (const p of set.slice(1)) { let x = keys.at(-1) + 1; while (x % 12 !== p) x++; keys.push(x); } if (keys.at(-1) <= high) all.push(keys); }
    if (!all.length) return voicing(a, was, { low: low - 2, high: high + 2 });
    const far = (keys) => keys.reduce((v, k, i) => v + Math.abs(k - (was?.[i] ?? 52 + i * 4)), 0); return all.sort((a, b) => far(a) - far(b))[0];
}
// Where in a bar the hand comes down, and for how long: pushes, answers, long ones, none.
const BARS = [[], [[0, 1.4], [1.5, 0.4]], [[1.5, 0.4]], [[1.5, 0.35], [3.5, 0.9]], [[0.5, 0.4], [2.5, 0.4]], [[3.5, 1.4]], [[0, 2.6]], [[1, 0.35], [2.5, 0.9]], [[2.5, 0.35], [3.5, 0.4]], [[0.5, 1.6]], [[1.5, 1.6]], [[0, 0.35], [2.5, 0.35]]];

export function comp(c, { from, to, lead, heat = () => 0.5, seed = 1 }) {
    const rnd = dice(seed), out = []; let was = null, before = null;
    const near = (b) => lead.find((q) => Math.abs(q.at - b) < 0.1), busy = (b) => lead.some((q) => q.at > b - 0.6 && q.at < b + 0.6), held = (b) => lead.find((q) => q.at < b - 0.1 && q.at + q.long > b + 0.2);
    for (let bar = from; bar < to; bar += 4) {
        const h = heat(bar), want = 0.8 + 1.1 * h, change = c.at(bar) !== c.at(bar + 2);
        const score = BARS.map((p) => p.reduce((v, [x]) => { const b = bar + x, hit = near(b); return v + (hit ? (hit.long > 0.8 || hit.last ? 0.9 : -0.35) : !busy(b) ? 1 : held(b) ? 0.6 : 0.1); }, 0) - 0.8 * Math.abs(p.length - want) - (p === before ? 1.5 : 0) - (change && p.length < 2 ? 0.5 : 0) + 1.4 * rnd());
        const p = BARS[score.indexOf(Math.max(...score))]; before = p;
        for (const [x, long] of p) { const b = bar + x; if (b < (out.at(-1)?.at ?? -9) + 0.6) continue; const a = c.at(x % 1 ? b + 0.5 : b); was = voicing(a, was); out.push({ at: b, long, keys: was, loud: 0.34 + 0.16 * h + (x % 1 ? 0.04 : 0) + 0.05 * (rnd() - 0.5) }); }
    }
    out.forEach((q, i) => { if (out[i + 1]) q.long = Math.min(q.long, out[i + 1].at - q.at - 0.08); }); return out;
}

/**
 * The left brush goes round the head without a stop, a turn to two beats; the right one has the beat, long-short-long, leaning on two and four;
 * a foot shuts the hat there, the other hardly touches the big drum. `sections` the beats where a part
 * begins: what comes just before one leads into it. `kicks` beats where all of them land.
 */
export function brushes({ from, to, lead, heat = () => 0.5, sections = [], kicks = [], breaks = [], seed = 1 }) {
    const rnd = dice(seed), out = [], put = (at, what, loud, long = 0) => out.push({ at, what, loud: Math.max(0.03, loud * (0.9 + 0.2 * rnd())), long }), inBreak = (b) => breaks.some(([x, y]) => b >= x && b < y);
    const answers = []; lead.forEach((q, i) => { const next = lead[i + 1]; if (!q.last || (next && next.at - q.at < 2.2)) return; if (rnd() > 0.35 + 0.4 * heat(q.at)) return; const said = lead.filter((r) => r.at > q.at - 2.1 && r.at <= q.at).slice(-4); const go = Math.ceil(q.at + 0.4), room = (next?.at ?? to) - 0.3; for (const r of said) { const b = go + r.at - (Math.floor(said[0].at)); if (b < room && b < to) answers.push(b); } });
    for (let b = from; b < to; b++) {
        if (inBreak(b)) continue;
        const h = heat(b), place = ((b % 4) + 4) % 4, back = place % 2 === 1; if (place % 2 === 0) put(b, 'sweep', 0.36 + 0.3 * h, 2);
        put(b, 'tap', (back ? 0.42 : 0.25) + 0.22 * h); if (back) { put(b + 0.5, 'tap', 0.20 + 0.16 * h); put(b, 'hat', 0.42 + 0.2 * h); }
        put(b, 'kick', 0.10 + 0.08 * h);
        const into = sections.find((s) => s - b === 2 || s - b === 1); if (into && h > 0.25) { for (const f of into - b === 2 ? [0.5] : [0, 1 / 3, 2 / 3]) put(b + f, h > 0.6 && f ? 'tom' : 'slap', 0.34 + 0.3 * h); }
        if (sections.includes(b) && h > 0.55) put(b, 'cymbal', 0.25 + 0.3 * h);
    }
    for (const b of answers) if (!inBreak(b)) put(b, 'slap', 0.36 + 0.3 * heat(b)); for (const b of kicks) { put(b, 'kick', 0.42); put(b, 'slap', 0.5); } return out.sort((a, b) => a.at - b.at);
}
