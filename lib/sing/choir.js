// choir.js — people who sing together: each a voice of their own, none quite with the others, all listening.
//
//   import { choir, rehearse, sound } from '/lib/sing/choir.js';
//   const people = choir({ S: 4, A: 4, T: 4, B: 4 });
//   const sung = rehearse({ time: (beat) => beat * 0.9, lead: 2, parts: {
//       S: [{ at: 0, for: 4, note: 'A4', sing: 'S T OW N', loud: [0.2, 0.5, 0.2] }, ...], A: [...], T: [...], B: [...],
//   } }, people);
//   const [left, right] = await sound(sung, { size: [14, 17, 42], seconds: 5, ear: [0, 1.7, 0] });
//
// A part's notes are those of voice.js. What rehearse() adds is what a choir does by itself:
// - nobody is on the beat: each has a habit of being early or late, and a little luck with every note;
// - nobody has air for ever: in a phrase longer than theirs they leave the note for a moment and slip back in, never two of a part at once;
// - everybody hears the rest, an eighth of a second late, and moves to where the chord is pure: a third comes down, a fifth goes up,
//   a unison closes. The nearer and the louder somebody is, the more they count. Where the whole choir goes then, sharp or flat, nobody decides.
//
// sung.off(i, s) is how many cents singer i is from the written pitch, sung.beating(s) how far from pure the chord is then.
import { dice, person } from './folk.js';
import { hz, RATE, sing } from './voice.js';
import { response, room, through } from '/lib/foley/space.js';

const TICK = 0.01, LATE = 12;                                // s; how many ticks old what they hear is
const bell = (rnd) => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * The four parts as they stand, `side` and `row`: who sings there, the pitch that lies easiest (Hz), what their third and fourth resonances are moved by
 * (the third by more or less, one to another: where it is, is most of what tells one voice from the next, and together they leave no gap over the vowel),
 * how firmly they sing, how much their voices carry (dB), how strong one of them is.
 */
export const PARTS = {
    S: { who: 'woman', size: [1.02, 1.10], middle: 440, ring: [[0.86, 1.03], 0.86], pressed: [0.45, 0.70], carry: [3, 7], side: -1, row: 0, level: 0.7 },
    A: { who: 'woman', size: [0.93, 1.00], middle: 294, ring: [[0.84, 1.03], 0.87], pressed: [0.50, 0.75], carry: [8, 13], side: 1, row: 0, level: 0.85 },
    T: { who: 'man', size: [0.86, 0.92], middle: 208, ring: [[0.86, 1.06], 0.88], pressed: [0.55, 0.80], carry: [9, 14], side: -1, row: 1, level: 1.05 },
    B: { who: 'man', size: [0.79, 0.85], middle: 131, ring: [[0.90, 1.10], 0.90], pressed: [0.75, 0.95], carry: [9, 14], side: 1, row: 1, level: 1.6 },
};

/** Two notes some semitones apart: how many cents over the piano's the pure one is, and how plainly it is heard when it is not. */
const PURE = [[0, 1], [11.7, 0.02], [3.9, 0.06], [15.6, 0.4], [-13.7, 0.5], [-2, 0.6], [0, 0], [2, 0.8], [13.7, 0.3], [-15.6, 0.35], [17.6, 0.06], [-11.7, 0.03]];
const pure = (a, b) => { const d = Math.round(a - b), [cents, plain] = PURE[Math.abs(d) % 12]; return [d < 0 ? -cents : cents, plain]; };

/** People for each part, standing in rows about [0, 0, 0] and facing +z. The same `seed` is the same people. */
export function choir(count = { S: 4, A: 4, T: 4, B: 4 }, { seed = 1, apart = 0.75 } = {}) {
    const people = [];
    for (const [part, n] of Object.entries(count)) {
        const p = PARTS[part]; if (!p) throw new Error(`choir: no part '${part}': ${Object.keys(PARTS).join(', ')}`);
        for (let i = 0; i < n; i++) {
            const one = person(seed * 100 + people.length, p.who), rnd = one.dice, near = (list) => list[0] + (list[1] - list[0]) * rnd();
            // One who sings is not one who talks: the third and fourth resonances are drawn together, which is what carries over others.
            const m = one.singer.mouth, singer = { ...one.singer, size: near(p.size), mouth: [m[0], m[1], m[2] * (p.ring[0][0] + (p.ring[0][1] - p.ring[0][0]) * ((i + rnd()) / n)), m[3] * p.ring[1]], breathy: 0.12 + 0.2 * rnd(), pressed: near(p.pressed), rough: 0.7 + 0.5 * rnd(), creak: 0, hiss: 0.3 + 0.2 * rnd(), bright: 0.8 + 0.4 * rnd(), middle: p.middle, carry: near(p.carry), drift: 0,
                slide: 0.085 + 0.04 * rnd(), scoop: 25 + 45 * rnd(), vibrato: { rate: 5.3 + 0.45 * bell(rnd), depth: 18 + 28 * rnd(), after: 0.25 + 0.35 * rnd(), over: 0.7 } };
            const x = p.side * apart * (i + 0.55) + 0.1 * bell(rnd), z = -p.row * 1.1 - 0.05 * x * x + 0.08 * bell(rnd);
            people.push({ part, singer, level: p.level * 10 ** (0.06 * bell(rnd)), at: [x, 1.55 + 0.08 * bell(rnd) + (p.who === 'man' ? 0.12 : 0) + 0.35 * p.row, z], habit: 0.016 * bell(rnd), air: 8.5 + 3.5 * rnd(), ear: 2.2 + 1.6 * rnd(), dice: dice(seed * 31 + people.length) });
        }
    }
    return people;
}

/** Breath taken where a phrase is longer than somebody's: the note is left at `t - 0.45` and gone on with at `t`, softly. `taken` is when others of the part did. */
function breathe(notes, air, taken, rnd) {
    const out = []; let since = notes[0]?.from ?? 0;
    for (let i = 0; i < notes.length; i++) {
        let n = notes[i]; if (!i || n.from - notes[i - 1].to > 0.12) since = n.from;
        let end = i; while (end + 1 < notes.length && notes[end + 1].from - notes[end].to <= 0.12) end++;
        for (;;) {
            // Is there air to the end? If not, where in this note, or not in this one?
            if (notes[end].to - since <= air) break;
            const ideal = since + Math.min(air * 0.85, (notes[end].to - since) * 0.6), cost = (t) => Math.abs(t - ideal) + taken.reduce((s, q) => s + Math.max(0, 1.2 - Math.abs(q - t)) * 12, 0) + 0.4 * rnd();
            let best = null, least = Infinity;
            for (let j = i; j <= end; j++) { const a = j === i ? n.from : notes[j].from, b = notes[j].to; for (let t = a + 1; t < b - 0.8; t += 0.15) if (t - since < air) { const c = cost(t); if (c < least) { least = c; best = [j, t]; } } }
            if (!best || best[0] !== i) break;
            const t = best[1], all = n.sing === '-' ? carried(notes, i) : n.sing.split(/\s+/), v = all.findIndex((s) => VOWELS.test(s)), loud = [n.loud ?? 0.4].flat(), at = (u) => { const x = clamp(u, 0, 1) * (loud.length - 1), k = Math.floor(x); return loud[k] + ((loud[k + 1] ?? loud[k]) - loud[k]) * (x - k); }, u = (t - n.from) / (n.to - n.from), part = (a, b) => [0, 0.25, 0.5, 0.75, 1].map((q) => at(a + (b - a) * q));
            const first = part(0, u), rest = part(u, 1); first[4] *= 0.3; rest[0] *= 0.25; rest[1] *= 0.8; taken.push(t);
            out.push({ ...n, sing: n.sing === '-' ? '-' : all.slice(0, v + 1).join(' '), to: t - 0.42, loud: first });
            n = { ...n, from: t, sing: all.slice(v).join(' '), loud: rest, again: true }; since = t;
        }
        out.push(n);
    }
    return out;
}
const VOWELS = /^(IY|IH|EY|EH|AE|AA|AO|AH|AX|UH|UW|ER|OW|AY|AW|OY)$/;
const carried = (notes, i) => { while (i && notes[i].sing === '-') i--; return notes[i].sing.split(/\s+/).filter((s) => VOWELS.test(s)); };

/**
 * A score sung through by `people`. `together` 1 is a good choir, 0 one with one clock, 2 a village on a Sunday; `listen` false has everybody keep
 * the piano's pitches as well as they can. Gives { songs: [{ notes, bend }] for sing(), people, seconds, off(i, s), beating(s) }.
 */
export function rehearse(score, people, { together = 1, listen = true } = {}) {
    const beat = 60 / (score.bpm ?? 60), time = score.time ?? ((b) => b * beat), lead = score.lead ?? 1.5, taken = {};
    for (const p of people) if (!score.parts[p.part]) throw new Error(`rehearse: nothing is written for part '${p.part}'`);
    const sung = people.map((p) => {
        const written = score.parts[p.part].map((n) => ({ ...n, from: lead + time(n.at), to: lead + time(n.at + n.for) })).sort((a, b) => a.from - b.from);
        // Late by habit and by luck; where two notes touch they go on touching.
        const slip = written.map(() => together * (p.habit + 0.013 * bell(p.dice))), off = written.map(() => together * (p.habit + 0.02 * bell(p.dice)));
        written.forEach((n, i) => { const next = written[i + 1], touch = next && next.from - n.to < 0.02; n.from += slip[i]; n.to += touch ? slip[i + 1] : off[i]; });
        return breathe(written, p.air, taken[p.part] ??= [], p.dice).map((n) => ({ ...n, at: n.from, for: n.to - n.from, midi: 69 + 12 * Math.log2(hz(n.note) / 440) }));
    });
    const seconds = Math.max(...sung.flat().map((n) => n.to)), T = Math.ceil((seconds + 1) / TICK), N = people.length, off = people.map(() => new Float32Array(T)), beats = new Float32Array(T);
    const near = people.map((p, i) => people.map((q, j) => i === j ? 0 : 1 / (0.6 + Math.hypot(...p.at.map((v, k) => v - q.at[k])))));
    const now = new Int32Array(N).fill(-1), x = new Float64Array(N), sway = people.map((p) => [0, 0]), frame = new Float64Array(N), midi = (i, t) => { const n = sung[i][now[i]]; return n && t <= n.to ? n : null; };
    // Where the chord that is written lies when it is pure: they have sung it before, and aim for there.
    const known = (i, n, t) => { let a = 0, b = 0; for (const [part, notes] of Object.entries(score.parts)) { const q = notes.find((m) => lead + time(m.at) <= t + 0.05 && lead + time(m.at + m.for) > t + 0.05); if (!q || part === people[i].part) continue; const [c, w] = pure(n.midi, 69 + 12 * Math.log2(hz(q.note) / 440)); a += c * w; b += w; } return b ? a / (b + 0.6) : 0; };
    for (let k = 0; k < T; k++) {
        const t = k * TICK, was = Math.max(0, k - LATE); let sum = 0, count = 0;
        for (let i = 0; i < N; i++) {
            const p = people[i], list = sung[i], from = now[i]; while (now[i] + 1 < list.length && list[now[i] + 1].from - 0.07 <= t) now[i]++;
            const n = midi(i, t); if (now[i] !== from && list[now[i]]) { const m = list[now[i]]; if (!m.again) x[i] = frame[i] + (listen ? known(i, m, m.from) : 0) + 14 * bell(p.dice); }
            // Nobody holds a pitch: it wanders, and is brought back.
            const s = sway[i]; s[0] += (bell(p.dice) * 85 - s[0]) * 0.03; s[1] += (s[0] - s[1]) * 0.05;
            if (listen && n) {
                let pull = 0, w = 0, all = 0, m = 0;
                for (let j = 0; j < N; j++) { const q = j === i ? null : midi(j, t - LATE * TICK); if (!q) continue; const [c, plain] = pure(n.midi, q.midi), g = plain * near[i][j] * people[j].level; pull += g * (off[j][was] + c); w += g; all += off[j][was]; m++; }
                if (w) { x[i] += (pull / w - x[i] - s[1]) * p.ear * TICK * Math.min(1, w); frame[i] += (all / m - frame[i]) * 0.25 * TICK; }
                x[i] -= x[i] * 0.12 * TICK;                 // (and each has some notion where the note was at first)
            }
            off[i][k] = x[i] + s[1];
        }
        for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) { const a = midi(i, t), b = midi(j, t); if (!a || !b) continue; const [c, plain] = pure(a.midi, b.midi); if (plain < 0.2) continue; sum += (off[i][k] - off[j][k] - c) ** 2; count++; }
        beats[k] = count ? Math.sqrt(sum / count) : 0;
    }
    // A pitch does not jump, not even by a few cents.
    for (const o of off) { let y = o[0]; for (let k = 0; k < T; k++) { y += (o[k] - y) * 0.25; o[k] = y; } }
    const at = (track, s) => { const u = clamp(s / TICK, 0, T - 1.001), k = Math.floor(u); return track[k] + (track[k + 1] - track[k]) * (u - k); };
    return { people, seconds, songs: sung.map((notes, i) => ({ notes, lead: 0, time: (b) => b, bend: (s) => at(off[i], s) })), off: (i, s) => at(off[i], s), beating: (s) => at(beats, s) };
}

/**
 * What is heard of it: [left, right] at RATE, for headphones. The place is a room() of lib/foley/space.js; `from` is where the choir stands in it,
 * turned to `ear`. `each(i, samples)`, if given, gets everybody's own sound before the room has it; `only` some parts ('SA').
 */
export async function sound(sung, { size = [14, 17, 42], seconds = 5, dull = 0.3, from = [0, 0, -9], ear = [0, 1.7, -2.5], mirrored = 3, only = null, each = null, seed = 1 } = {}) {
    let out = null;
    for (const [i, p] of sung.people.entries()) {
        if (only && !only.includes(p.part)) continue;
        const x = sing(sung.songs[i], p.singer); for (let k = 0; k < x.length; k++) x[k] *= p.level; each?.(i, x);
        const at = p.at.map((v, k) => v + from[k]), faces = [ear[0] - at[0] * 0.8, -0.1, ear[2] - at[2]];
        const heard = through(x, await response(room({ size, from: at, ear, seconds, dull, faces, mirrored, seed: seed + i }), { seed: seed + i }));
        out ??= heard.map((h) => new Float32Array(Math.ceil((sung.seconds + 1 + seconds * 1.4) * RATE)));
        heard.forEach((h, c) => { for (let k = 0; k < h.length && k < out[c].length; k++) out[c][k] += h[k]; });
    }
    if (!out) throw new Error('sound: nobody sang');
    return out;
}
