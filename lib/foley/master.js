// master.js — a mix made fit to be heard: `press` brings loud and soft nearer, `ceiling` keeps it whole.
//
//   press([l, r], { from: -30, by: 2 });  ceiling([l, r], 0.89);     // both in place, both ears alike
//
// Both ears always move by the same amount, so nothing changes sides when it gets loud.
import { RATE } from '/lib/sing/voice.js';

const dB = (v) => 20 * Math.log10(Math.max(v, 1e-7)), times = (d) => 10 ** (d / 20);

/**
 * What is louder than `from` dB (of a 1) is let grow only a `by`th as fast. `quick` and `slow` are s
 * to give way and to come back: a clap keeps its front, and what rolls after it comes up behind.
 * `lift` true brings the whole up again by what the loudest lost.
 */
export function press(ears, { from = -24, by = 2, quick = 0.012, slow = 0.5, lift = true } = {}) {
    const n = ears[0].length, up = 1 - Math.exp(-1 / (quick * RATE)), down = 1 - Math.exp(-1 / (slow * RATE)), cut = (d) => d > from ? (from - d) * (1 - 1 / by) : 0;
    let e = 0, loudest = 0; for (const x of ears) for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > loudest) loudest = v; }
    const back = lift ? times(-cut(dB(loudest))) : 1; let g = 1;
    for (let i = 0; i < n; i++) {
        let v = 0; for (const x of ears) v = Math.max(v, Math.abs(x[i])); e += (v - e) * (v > e ? up : down);
        if (i % 16 === 0) g = times(cut(dB(e * 1.4))) * back; for (const x of ears) x[i] *= g;
    }
    return ears;
}

/** Nothing over `most`: turned down just before it comes, and up again slowly. */
export function ceiling(ears, most = 0.89, { ahead = 0.004, slow = 0.25 } = {}) {
    const n = ears[0].length, w = Math.max(1, Math.round(ahead * RATE)), want = new Float32Array(n + w).fill(1), back = 1 - Math.exp(-1 / (slow * RATE));
    for (let i = 0; i < n; i++) { let v = 0; for (const x of ears) v = Math.max(v, Math.abs(x[i])); if (v > most) want[i] = most / v; }
    // The least wanted over the next `w`, then the mean of the last `w` of that: it is there in time, without a step.
    const least = new Float32Array(n), line = []; let head = 0;
    for (let i = n + w - 1; i >= 0; i--) { while (line.length > head && want[line[line.length - 1]] >= want[i]) line.pop(); line.push(i); while (line[head] >= i + w) head++; if (i < n) least[i] = want[line[head]]; }
    let g = 1, sum = w; const past = new Float32Array(w).fill(1);
    for (let i = 0; i < n; i++) { g = least[i] < g ? least[i] : g + (least[i] - g) * back; sum += g - past[i % w]; past[i % w] = g; const m = Math.min(1, sum / w); for (const x of ears) x[i] = Math.max(-most, Math.min(most, x[i] * m)); }
    return ears;
}
