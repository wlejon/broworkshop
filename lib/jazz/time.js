// time.js — the time of a few people playing together: one pulse nobody owns, and where each sits in it.
//
//   import { feel } from '/lib/jazz/time.js';
//   const t = feel({ beats: 320, bpm: 160, players: { drums: { ahead: 0 }, bass: { ahead: 0.008 }, piano: { late: 0.028 } } });
//   t.at('piano', 17.5)      // seconds: the off-beat of the 18th beat, where that player puts it
//
// What makes it swing, as it has been measured of those who do: the off-beat comes late in its beat (about two to
// one at a middle tempo, more even the faster), and all share it; but who has the tune comes a little after
// the others on the beat (`late`, s) and is with them again off it. A bass goes a hair before (`ahead`).
// Everybody strays, and mends a part of it each beat towards those they hear.
import { dice } from './changes.js';

/** How far through its beat an off-beat comes at a tempo: 0.667 is two to one. */
export const swingAt = (bpm) => { const ratio = Math.max(1, Math.min(3, 3.9 - bpm / 84)); return ratio / (1 + ratio); };
/** A beat as written, straight, to a beat as it is swung. Triplets are where they are already. */
export function swung(beat, off) { const n = Math.floor(beat + 1e-6), f = beat - n; if (Math.abs(f - 1 / 3) < 0.02 || Math.abs(f - 2 / 3) < 0.02 || Math.abs(f - 1 / 6) < 0.02 || Math.abs(f - 5 / 6) < 0.02) return beat; return n + (f <= 0.5 ? f * 2 * off : off + (f - 0.5) * 2 * (1 - off)); }

/** `lift(beat)` how much faster than `bpm` it goes there, 1 as it is: for a ritard, or a chorus that pushes. `before` beats may be asked for ahead of 0. */
export function feel({ beats, bpm, players, swing = swingAt(bpm), seed = 1, lift = () => 1, before = 2, start = 0 }) {
    const rnd = dice(seed), bell = () => (rnd() + rnd() + rnd() - 1.5) / 0.75, names = Object.keys(players), n = Math.ceil(beats) + before + 4, pulse = new Float64Array(n), where = {}, strays = {}; let t = 0, drift = 0;
    for (const p of names) { where[p] = new Float64Array(n); strays[p] = -(players[p].ahead ?? 0); }
    for (let i = 0; i < n; i++) {
        pulse[i] = t; drift = drift * 0.93 + bell() * 0.0016; t += 60 / bpm / lift(i - before) * (1 + drift);
        const mean = names.reduce((s, p) => s + strays[p] + (players[p].ahead ?? 0), 0) / names.length;
        for (const p of names) { const home = mean * 0.6 - (players[p].ahead ?? 0); where[p][i] = strays[p]; strays[p] += (home - strays[p]) * 0.45 + bell() * (players[p].loose ?? 0.003); }
    }
    const shift = start - pulse[before], read = (a, x) => { const i = Math.max(0, Math.min(n - 2, Math.floor(x))), f = x - i; return a[i] + (a[i + 1] - a[i]) * f; };
    return {
        swing, bpm,
        at(player, beat, { late = players[player]?.late ?? 0 } = {}) {
            if (!where[player]) throw new Error(`jazz: nobody here is '${player}'; there are ${names.join(', ')}`); const f = beat - Math.floor(beat + 1e-6), x = swung(beat, swing) + before;
            return read(pulse, x) + read(where[player], x) + shift + late * Math.max(0, 1 - f / 0.5);
        },
        beat: (b) => read(pulse, b + before) + shift,
    };
}
