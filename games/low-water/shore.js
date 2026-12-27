// shore.js — the ground and the tide: how high every place lies, and how high the water stands at any moment.
//
// The same on every computer: whole-number chance, and only + - * / and square roots (sines differ between machines).
export const W = 1600, H = 900, CELL = 25, COLS = W / CELL, ROWS = H / CELL, WALL = 820, FPS = 60;
export const HIGH = 0.86, DEEP = 0.075;                     // where the water stands at rest; how deep one can still stand

/** Chance as a function of a number: 0 to 1. */
export function chance(n) { let t = (n + 0x6D2B79F5) | 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
/** The next of a row of chances kept in `s.rng`. */
export const roll = (s) => { s.rng = (s.rng + 0x6D2B79F5) | 0; return chance(s.rng); };
const soft = (t) => t * t * (3 - 2 * t);

const grounds = new Map();
/** The ground of a night: heights at the cells' middles, 1 at the wall to 0 far out, cut by three runnels and raised by bars. */
export function groundOf(seed) {
    if (grounds.has(seed)) return grounds.get(seed);
    const g = new Float64Array(COLS * ROWS), at = (n) => chance(Math.imul(seed, 7919) + n * 104729);
    const noise = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), u = soft(x - i), v = soft(y - j), c = (a, b) => at(k + a * 57 + b * 911); return (c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - v) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * v; };
    const runnels = [0, 1, 2].map((r) => ({ from: (r + 0.25 + at(r) * 0.5) * W / 3, r }));
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL; let h = 0.04 + 0.92 * y / WALL + (noise(x / 210, y / 150, 1000) - 0.5) * 0.2;
        for (const { from, r } of runnels) { const mid = from + (noise(y / 190, r * 5, 5000) - 0.5) * 420, d = Math.abs(x - mid); if (d < 62) h -= 0.13 * soft(1 - d / 62) * (y < WALL - 90 ? 1 : Math.max(0, (WALL - y) / 90)); }
        g[j * COLS + i] = y >= WALL ? 1.2 : Math.min(0.97, Math.max(0, h));
    }
    grounds.set(seed, g); if (grounds.size > 4) grounds.delete(grounds.keys().next().value); return g;
}
export const cellOf = (x, y) => Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL))) * COLS + Math.min(COLS - 1, Math.max(0, Math.floor(x / CELL)));
/** The height of a place, even between the cells. */
export function heightAt(g, x, y) {
    if (y >= WALL) return 1.2; const u = Math.min(COLS - 1.001, Math.max(0, x / CELL - 0.5)), v = Math.min(ROWS - 1.001, Math.max(0, y / CELL - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * COLS + i;
    const lo = Math.min(1, g[k]), l1 = Math.min(1, g[k + 1]), l2 = Math.min(1, g[k + COLS]), l3 = Math.min(1, g[k + COLS + 1]); return (lo * (1 - a) + l1 * a) * (1 - b) + (l2 * (1 - a) + l3 * a) * b;
}

/** A tide's lengths, in frames, and how low it falls. Each goes farther out than the last, and comes home faster. */
export function tideOf(n) { const k = Math.min(1, (n - 1) / 6); return { low: 0.5 - 0.42 * k, ebb: Math.round((9 + 3 * k) * FPS), slack: Math.round((13 + 9 * k) * FPS), back: Math.round((17 - 3 * k) * FPS), rest: 7 * FPS }; }
export const lengthOf = (n) => { const t = tideOf(n); return t.ebb + t.slack + t.back + t.rest; };
export const SURGES = 4;
/** The return's rhythm: four surges, each taking the same bite, after breaths of different lengths. No two tides alike, and all of it shown beforehand. [begins, ends] as shares of the return. */
const BEATS = [[1, 1, 1, 1], [2, 1, 1, 0.6], [0.6, 1, 1, 2], [0.6, 2, 0.6, 1.4], [1.4, 0.5, 2, 0.5], [2.2, 0.5, 0.5, 1], [0.5, 0.5, 2.4, 0.6]];
export const surgesOf = (n) => { const b = BEATS[(n - 1) % BEATS.length], all = b.reduce((s, v) => s + v, 0); let at = 0; return b.map((v) => { const end = at + v / all, r = [Math.max(at, end - 0.11), end]; at = end; return r; }); };
/** Which surge is under way or next, 0 to 3, `f` frames into the return. */
export const surgeAt = (n, f) => { const q = f / tideOf(n).back, s = surgesOf(n); for (let i = 0; i < SURGES; i++) if (q < s[i][1]) return i; return SURGES - 1; };
/** The water `f` frames into tide `n`. */
export function levelAt(n, f) {
    const t = tideOf(n), drop = HIGH - t.low; if (f < 0) return HIGH;
    if (f < t.ebb) return HIGH - drop * soft(f / t.ebb);
    f -= t.ebb; if (f < t.slack) return t.low; f -= t.slack; if (f >= t.back) return HIGH;
    const q = f / t.back; let up = 0; for (const [a, b] of surgesOf(n)) up += soft(Math.min(1, Math.max(0, (q - a) / (b - a)))); return t.low + drop * up / SURGES;
}
export const partOf = (n, f) => { const t = tideOf(n); return f < t.ebb ? 'ebb' : f < t.ebb + t.slack ? 'slack' : f < t.ebb + t.slack + t.back ? 'back' : 'rest'; };
/** The first frame of the tide at which the water, once it has turned, stands above `h`. */
export function floodsAt(n, h) { const t = tideOf(n); let a = t.ebb + t.slack, b = a + t.back; if (h >= HIGH) return Infinity; while (b - a > 1) { const m = (a + b) >> 1; if (levelAt(n, m) > h) b = m; else a = m; } return b; }
