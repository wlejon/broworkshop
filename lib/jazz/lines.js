// lines.js — lines made up over chords: a bass that walks, and somebody who has something to say.
//
//   import { walk, solo } from '/lib/jazz/lines.js';
//   walk(c, { from: 0, to: 128, two: (beat) => beat < 64 })      // [{ at, long, key, loud, dead?, from? }], beats
//   solo(c, { from: 128, plan: [{ at: 0, say: figure, like: null }, ...] })
//
// Both look for the whole line at once, the best way through all its notes, and not one note after the
// other: a line knows where it is going. A little chance in what each note costs makes another evening.
import { dice } from './changes.js';

/** The cheapest way through: `n` places, each a key from `low` to `high`; `own(i, key)`, and `go(i, key, was, before)` with the two behind it. */
export function best(n, low, high, own, go) {
    const K = high - low + 1, INF = 1e9; let cost = new Float64Array(K * K).fill(INF); const back = [];
    if (n === 1) { let k = 0; for (let a = 1; a < K; a++) if (own(0, a + low) < own(0, k + low)) k = a; return [k + low]; }
    for (let a = 0; a < K; a++) { const ca = own(0, a + low); for (let b = 0; b < K; b++) cost[a * K + b] = ca + own(1, b + low) + go(1, b + low, a + low, null); }
    for (let i = 2; i < n; i++) {
        const next = new Float64Array(K * K).fill(INF), from = new Uint8Array(K * K);
        for (let c = 0; c < K; c++) { const cc = own(i, c + low); if (cc > 40) continue; for (let b = 0; b < K; b++) { if (Math.abs(b - c) > 16) continue; let m = INF, w = 0; for (let a = 0; a < K; a++) { const so = cost[a * K + b]; if (so >= m) continue; const v = so + go(i, c + low, b + low, a + low); if (v < m) { m = v; w = a; } } next[b * K + c] = m + cc; from[b * K + c] = w; } }
        back.push(from); cost = next;
    }
    let m = 0; for (let i = 1; i < cost.length; i++) if (cost[i] < cost[m]) m = i; const out = [m % K, Math.floor(m / K)];
    for (let i = back.length - 1; i >= 0; i--) out.push(back[i][out.at(-1) * K + out.at(-2)]); return out.reverse().map((k) => k + low);
}
const pc = (k) => k % 12, TURN = 2 * Math.PI;

/**
 * A bass line over a chart from one beat to another. In four: the root where a chord begins, a step or a
 * half step into the next, a line that goes somewhere between; now and then a dead note before a beat. Where `two`
 * says so it goes in two, root and fifth, and lets the notes ring. `heat(beat)` 0 to 1: higher up, and more of it.
 */
export function walk(c, { from = 0, to = c.beats, two = () => false, heat = () => 0.4, seed = 1 } = {}) {
    const rnd = dice(seed), places = []; for (let b = from; b < to; b += two(b) ? 2 : 1) places.push(b);
    const n = places.length, noise = Array.from({ length: n * 32 }, rnd), low = 28, high = 57;
    const at = places.map((b) => c.at(b)), first = places.map((b, i) => i === 0 || at[i] !== at[i - 1]), last = places.map((b, i) => i < n - 1 && at[i] !== at[i + 1]);
    const line = best(n, low, high, (i, k) => {
        const q = at[i], p = pc(k), home = 38 + 8 * heat(places[i]) + 4 * Math.sin(places[i] / 9 + seed), v = 0.9 * noise[i * 32 + k - low] + 0.012 * (k - home) ** 2;
        if (first[i]) return v + (p === q.root ? 0 : p === q.third ? 2.4 : p === q.tones[2] ? 2.8 : 30);
        if (two(places[i])) return v + (p === q.tones[2] ? 0 : p === q.root ? 0.8 : p === q.third ? 0.9 : last[i] ? 2 : 9);
        return v + (q.tones.includes(p) ? 0.2 : q.scale.includes(p) ? 0.6 : last[i] ? 0.9 : 2.6);
    }, (i, k, was, before) => {
        const d = Math.abs(k - was), up = Math.sign(k - was); let v = d === 0 ? 5 : d <= 2 ? 0 : d <= 4 ? 0.7 : d === 5 || d === 7 ? 1.1 : d === 12 ? 1.8 : d === 6 ? 2.5 : 3.5 + d * 0.2;
        if (two(places[i])) v *= 0.4; else if (first[i]) v += d === 1 ? -1 : d === 2 ? -0.5 : d === 5 || d === 7 ? 0 : 1.2;
        if (before !== null) { if (k === before) v += 1.6; const d0 = was - before; if (Math.abs(d0) > 5 && Math.sign(d0) === up && d > 2) v += 1.5; if (Math.sign(d0) === up && d <= 2) v -= 0.25; }
        return v;
    });
    const out = [];
    line.forEach((key, i) => {
        const b = places[i], next = places[i + 1] ?? to, back = b % 4 === 1 || b % 4 === 3, h = heat(b), slow = two(b); out.push({ at: b, long: (next - b) * 0.96, key, loud: 0.5 + 0.18 * h + (back && !slow ? 0.05 : 0) + 0.08 * (rnd() - 0.5) });
        // Before a beat: a dead note, or in two a step that leads on.
        if (slow && next - b === 2 && rnd() < 0.4) { const to2 = line[i + 1] ?? key, k = to2 + (rnd() < 0.6 ? -1 : 2); out.at(-1).long = 1.4; out.push({ at: b + 1.5, long: 0.45, key: Math.max(low, k), loud: 0.42 }); }
        else if (!slow && rnd() < 0.07 + 0.12 * h) { out.at(-1).long = 0.62; out.push({ at: b + 0.5 + (rnd() < 0.25 ? 1 / 6 : 0), long: 0.25, key: rnd() < 0.5 ? key : 33, loud: 0.34, dead: true }); }
    });
    return out;
}

/** The figure of some notes: when each comes and how far it is from the first, to be said again elsewhere. */
export const figure = (notes) => notes.map((q) => ({ at: q.at - notes[0].at, long: q.long, up: q.key - notes[0].key }));
/** A run of eighths as a figure: `beats` long, beginning on or off the beat, now and then a triplet turned in it. */
export function run(beats, { seed = 1, turns = 0.15, off = 0 } = {}) {
    const rnd = dice(seed), out = []; let t = off; while (t < beats - 1e-6) { if (t % 1 === 0 && t > 0 && t < beats - 1.5 && rnd() < turns) { for (const f of [0, 1 / 3, 2 / 3]) out.push({ at: t + f, long: 1 / 3 }); t += 1; } else { out.push({ at: t, long: 0.5 }); t += 0.5; } }
    return out;
}

/**
 * Something said over the chords. `plan`: phrases, each `{ at, say, high, heat }`: a figure said from beat `at` on; what in it has
 * an `up` keeps to that shape as the chords allow, what has none finds its way. `high` the key it moves about,
 * a number or [from, top, to]; `heat` 0 to 1. Beats are strong places: there a line has a note of the chord, off them
 * it may pass by anything that leads a half step on. Into a new chord it likes the note that tells it.
 */
export function solo(c, { plan, low = 57, high = 91, seed = 1 }) {
    const rnd = dice(seed), all = [];
    plan.forEach((ph, w) => ph.say.forEach((q, j) => all.push({ ...q, at: ph.at + q.at, j, w, last: j === ph.say.length - 1, end: Math.max(...ph.say.map((r) => r.at + r.long)), ph })));
    all.forEach((q, i) => { const early = Math.abs(q.at % 1 - 0.5) < 0.01 && (q.long > 0.6 || q.last) ; q.over = c.at(early ? q.at + 0.5 : q.at); q.gap = i ? q.at - all[i - 1].at - all[i - 1].long : 9; q.strong = Math.abs(q.at % 1) < 0.01 || q.long >= 0.9; q.fresh = i === 0 || q.over !== all[i - 1].over; });
    const noise = Array.from({ length: all.length * 48 }, rnd), aim = all.map((q) => { const h = q.ph.high ?? 72; if (typeof h === 'number') return h; const u = q.at - q.ph.at, f = u / q.end; return (f < 0.5 ? h[0] + (h[1] - h[0]) * f * 2 : h[1] + (h[2] - h[1]) * (f * 2 - 1)) + (q.end > 5 ? 4.5 * Math.sin(TURN * (u / (3.6 + q.w % 3 * 0.7) + q.w * 0.37)) : 0); });
    // Going round in the same few notes is not saying anything: where it does, that way is made dear, and it looks again.
    const dear = new Float32Array(all.length * 48); let keys; for (let again = 0; again < 8; again++) {
        keys = way(); let round = 0; for (let i = 5; i < keys.length; i++) for (const m of [3, 4]) if (all[i].up === undefined && all[i].j > m && keys[i] === keys[i - m] && keys[i - 1] === keys[i - m - 1]) { dear[i * 48 + keys[i] - low] += 2.5; round++; } if (!round) break;
    }
    function way() { return best(all.length, low, high, (i, k) => {
        const q = all[i], p = pc(k), a = q.over, tone = a.tones.includes(p), root = p === a.root; let v = 0.8 * noise[i * 48 + k - low] + dear[i * 48 + k - low] + 0.034 * (k - aim[i]) ** 2 * (q.up !== undefined ? 0.4 : 1);
        v += q.strong ? (tone ? (root ? 0.5 : 0) : a.colors.includes(p) ? 0.35 : a.scale.includes(p) ? 2 : 8) : tone ? 0.1 : a.scale.includes(p) ? 0.15 : 1.1;
        if (q.fresh && (p === a.third || p === a.seventh)) v -= 0.9; if (q.last) v += tone ? (root ? 0.4 : 0) : a.colors.includes(p) ? 0.2 : 6; return v;
    }, (i, k, was, before) => {
        const q = all[i], o = all[i - 1], d = k - was, m = Math.abs(d); if (q.j === 0) return m > 12 ? 2 : 0;
        let v = m === 0 ? 3.2 : m <= 2 ? 0.1 : m <= 4 ? 0.45 : m <= 7 ? 1.3 : m <= 9 ? 2.2 : m === 12 ? 2.6 : 6;
        if (q.up !== undefined && o.up !== undefined) { const want = q.up - o.up; v = Math.abs(d - want) * 0.8 + (Math.sign(d) !== Math.sign(want) ? 1.5 : 0); }
        // What does not belong has to lead on, a half step.
        const foreign = !o.over.scale.includes(pc(was)) && !o.over.tones.includes(pc(was)); if (foreign && m !== 1) v += 7; if (foreign && m === 1 && q.strong) v -= 0.5;
        if (q.fresh && pc(k) === q.over.third && d === -1) v -= 0.8;
        if (before !== null && q.j > 1 && q.up === undefined) { const d0 = was - before; if (k === before) v += 1.2; if (Math.abs(d0) > 4 && m > 4) v += 1.8; if (Math.abs(d0) > 4 && m <= 2 && Math.sign(d) !== Math.sign(d0)) v -= 0.6; if (m <= 2 && Math.abs(d0) <= 2 && Math.sign(d) === Math.sign(d0)) v -= 0.05; }
        return v;
    }); }
    const top = (i) => keys[i] > (keys[i - 1] ?? 0) && keys[i] >= (keys[i + 1] ?? 0);
    return all.map((q, i) => {
        const off = Math.abs(q.at % 1 - 0.5) < 0.01, h = q.ph.heat ?? 0.5, next = all[i + 1], joined = next && next.w === q.w && next.at - q.at - q.long < 0.05, ghost = joined && q.long <= 0.5 && !top(i) && !off && rnd() < 0.3;
        const out = { at: q.at, key: keys[i], long: q.last && q.long <= 0.5 ? 0.3 : q.long * (joined ? 1.02 : 0.92), loud: 0.40 + 0.24 * h + (top(i) ? 0.08 : 0) + (off ? 0.04 : 0) - (ghost ? 0.14 : 0) + 0.05 * (rnd() - 0.5), first: q.j === 0, last: q.last };
        // A finger that slides off the key beneath: on what is leant on, not often.
        if (q.strong && q.over.tones.includes(pc(keys[i])) && (q.long >= 0.9 || rnd() < 0.12) && rnd() < 0.55) out.crush = keys[i] - 1; return out;
    });
}
