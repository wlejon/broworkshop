// changes.js — the chords of a tune, as those who play over them know them.
//
//   import { chord, chart } from '/lib/jazz/changes.js';
//   chord('D7b9')    // { root: 2, tones: [2, 6, 9, 0], third: 6, seventh: 0, scale: [...], colors: [...] }
//   const c = chart({ form: 'AABA', chords: { A: 'Gm7 | C7 | F6 D7b9 | ...', B: ... }, tune: { A: [[beat, long, 'D5'], ...], B: ... } });
//   c.at(5.5)        // the chord on that beat of the form; c.beats how many; c.tune all its notes, from the form's start
//
// Four beats to a bar; chords in a bar share it evenly.
export const dice = (seed) => { let s = (seed * 69621 + 11) | 1; for (let i = 0; i < 4; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; } return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, mod = (v) => ((v % 12) + 12) % 12;
/** A note's key: 'Eb4' is 63. */
export function keyOf(name) { const m = /^([A-G])([#b]?)(-?\d)$/.exec(name); if (!m) throw new Error(`jazz: '${name}' is no note, as Eb4 is`); return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); }

// Above the root: the chord, what may be leant on besides, and all that belongs.
const KINDS = {
    maj7: [[0, 4, 7, 11], [2, 9], [0, 2, 4, 6, 7, 9, 11]], 6: [[0, 4, 7, 9], [2, 11], [0, 2, 4, 5, 7, 9, 11]], 7: [[0, 4, 7, 10], [2, 9], [0, 2, 4, 5, 7, 9, 10]],
    '7b9': [[0, 4, 7, 10], [1, 8], [0, 1, 3, 4, 5, 7, 8, 10]], '7alt': [[0, 4, 8, 10], [1, 3, 6], [0, 1, 3, 4, 6, 8, 10]], '7#11': [[0, 4, 7, 10], [2, 6, 9], [0, 2, 4, 6, 7, 9, 10]],
    m7: [[0, 3, 7, 10], [2, 5], [0, 2, 3, 5, 7, 9, 10]], m6: [[0, 3, 7, 9], [2, 11], [0, 2, 3, 5, 7, 9, 11]], m7b5: [[0, 3, 6, 10], [5, 8], [0, 1, 3, 5, 6, 8, 10]], dim7: [[0, 3, 6, 9], [2, 5], [0, 2, 3, 5, 6, 8, 9, 11]],
};
export function chord(name) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(name), kind = m && KINDS[m[3]]; if (!kind) throw new Error(`jazz: no chord '${name}'; after its root a chord is one of ${Object.keys(KINDS).join(' ')}`);
    const root = mod(STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)), up = (a) => a.map((v) => mod(root + v)), [tones, colors, scale] = kind;
    return { name, root, tones: up(tones), colors: up(colors), scale: up(scale), third: mod(root + tones[1]), seventh: mod(root + tones[3]), pulls: tones[1] === 4 && tones[3] === 10 };
}
export function chart({ form, chords, tune = {} }) {
    const spans = [], notes = [], sections = []; let beat = 0;
    for (const s of form) {
        if (!chords[s]) throw new Error(`jazz: the form has a part '${s}' that no chords are given for`); const from = beat;
        for (const bar of chords[s].split('|')) { const names = bar.trim().split(/\s+/), long = 4 / names.length; for (const n of names) { spans.push({ at: beat, long, ...chord(n) }); beat += long; } }
        for (const [at, long, key] of tune[s] ?? []) notes.push({ at: from + at, long, key: typeof key === 'string' ? keyOf(key) : key }); sections.push({ name: s, at: from, long: beat - from });
    }
    notes.sort((a, b) => a.at - b.at); const at = (b) => { const t = ((b % beat) + beat) % beat; let i = spans.length - 1; while (i > 0 && spans[i].at > t + 1e-6) i--; return spans[i]; };
    return { beats: beat, spans, sections, tune: notes, at };
}
