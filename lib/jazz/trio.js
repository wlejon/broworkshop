// trio.js — piano, bass and brushes in a small room.
//
//   import { mix } from '/lib/jazz/trio.js';
//   const { ears, stems } = mix({ time, seconds, piano: { right, left }, bass: line, drums: hits });   // Float32Arrays, 48 kHz
//
// Everything is written in beats; `time` (time.js) says when that is for each of them. `right` is a line that
// may have a `crush`, or `keys` for a chord; `left` has `keys`.
import { pianist } from '/lib/score/piano.js';
import { room } from '/lib/sing/accompany.js';
import { dice } from './changes.js';
import { KIT, RATE, bass as pull } from './sounds.js';

export const LEVEL = { piano: 1, bass: 0.30, sweep: 0.36, tap: 0.62, slap: 0.62, tom: 0.62, kick: 0.40, hat: 0.55, cymbal: 0.35 };
const PAN = { bass: -0.08, sweep: 0.30, tap: 0.34, slap: 0.32, tom: 0.5, kick: 0.16, hat: 0.55, cymbal: 0.1 };

/** What a pianist's two hands do, in seconds. A chord's keys go down a hair apart, its top one leading. */
export function hands(time, { right, left }, seed = 1) {
    const rnd = dice(seed), notes = [];
    for (const [part, late] of [[right, undefined], [left, 0.004]]) for (const q of part) {
        const opts = late === undefined ? {} : { late }, at = time.at('piano', q.at, opts), end = time.at('piano', q.at + q.long, opts), keys = q.keys ?? [q.key], top = Math.max(...keys);
        for (const key of keys) notes.push({ at: at + (key === top ? 0 : 0.002 + 0.007 * rnd()), long: Math.max(0.05, end - at), key, loud: Math.min(1, q.loud * (key === top ? 1 : 0.86)) });
        if (q.crush) notes.push({ at: at - 0.045 - 0.015 * rnd(), long: 0.05, key: q.crush, loud: q.loud * 0.7 });
    }
    return notes.map((q) => ({ ...q, at: Math.max(0, q.at) })).sort((a, b) => a.at - b.at);
}
export function mix({ time, seconds, piano, bass, drums, pedal = [], seed = 1, level = {}, wet = 0.5 }) {
    const N = Math.round(seconds * RATE), G = { ...LEVEL, ...level }, stems = {}, stem = () => [new Float32Array(N), new Float32Array(N)], send = new Float32Array(N);
    const put = ([L, R], x, at, g, pan) => { const i0 = Math.round(at * RATE), a = (pan + 1) * Math.PI / 4, l = g * Math.cos(a) * 1.414, r = g * Math.sin(a) * 1.414; for (let i = Math.max(0, -i0); i < x.length && i0 + i < N; i++) { L[i0 + i] += x[i] * l; R[i0 + i] += x[i] * r; } };
    // From where the lid is open the low strings are not a mile from the high ones: its two sides are brought in.
    stems.piano = stem(); { const s = pianist({ notes: hands(time, piano, seed), pedal: pedal.map((p) => ({ at: time.at('piano', p.at), down: p.down })) }, { hall: 0, tail: 1.5 }), [L, R] = stems.piano; let at = 0; for (let q; (q = s.next(5));) { for (let i = 0; i < q[0].length && at + i < N; i++) { const m = (q[0][i] + q[1][i]) / 2, d = (q[0][i] - q[1][i]) * 0.35; L[at + i] = (m * 1.08 + d) * G.piano; R[at + i] = (m * 0.92 - d) * G.piano; } at += q[0].length; } }
    // One string sounds on until the next note of the line; nobody plays two.
    stems.bass = stem(); const low = [...bass].sort((a, b) => a.at - b.at); low.forEach((q, i) => { const at = time.at('bass', q.at), next = low[i + 1], end = Math.min(time.at('bass', q.at + q.long), next ? time.at('bass', next.at) - 0.012 : Infinity); put(stems.bass, pull({ key: q.key, loud: q.loud, long: Math.max(0.05, end - at), dead: q.dead, seed: i + seed }), at, G.bass, PAN.bass); });
    stems.drums = stem(); drums.forEach((q, i) => { const at = time.at('drums', q.at), long = q.long ? time.at('drums', q.at + q.long) - at : undefined; put(stems.drums, KIT[q.what]({ loud: q.loud, long, seed: i + 1 + seed }), at, G[q.what], PAN[q.what]); });
    for (const [name, g] of [['piano', 1], ['bass', 0.35], ['drums', 1.1]]) for (let i = 0; i < N; i++) send[i] += (stems[name][0][i] + stems[name][1][i]) * 0.5 * g;
    const [a, b] = room(send, { seconds: 0.75, size: 0.55, dark: 0.55, before: 0.008, tail: 0 }), ears = stem();
    for (let i = 0; i < N; i++) { let l = a[i] * wet, r = b[i] * wet; for (const k in stems) { l += stems[k][0][i]; r += stems[k][1][i]; } ears[0][i] = l; ears[1][i] = r; } return { ears, stems };
}
