// corners.js — which cards of a fanned hand are taken for one another in one look.
//
//   import { mistaken } from '/lib/cards/corners.js';
//   const { pairs, worst } = await mistaken(cards, { from: 0.45, away: 0.05 });     // pairs: [{ a: '6 of spades', b: '8 of spades', apart: 0.08 }], the nearest first
//
// Each card's strip is looked at from `from` metres while the eye rests `away` metres beside it, as glance.js does, and set against every other's. `apart` is how much of the ink one has the other has not: 0 the same, 1 nothing in common.
import { sharpness } from '/lib/glance.js';
import { H, RANKS, SUITS, W } from '/lib/cards/card.js';

export async function mistaken(cards, { from = 0.45, away = 0.05, eye = 1, scale = 0.5, limit = 0.12 } = {}) {
    const w = Math.round(cards.strip * scale), h = Math.round(222 * scale), seen = []; const gap = sharpness({ wide: W / 10000, from, px: W * scale, away: away / (W / 10000) * W * scale, eye }), s = gap / 2;
    for (const suit of SUITS) for (const rank of RANKS) { const c = await cards.canvas(cards.face({ rank, suit }), { scale, round: false }), d = c.getContext('2d').getImageData(0, 0, w, h).data, p = Array.from({ length: 3 }, (_, e) => { const v = new Float32Array(w * h); for (let i = 0; i < w * h; i++) v[i] = d[i * 4 + e] / 255; return soft(v, w, h, s); }); seen.push({ name: `${rank} of ${suit}`, p }); }
    const plain = seen[0].p.map((v) => v[0]), ink = (q) => { let t = 0; for (let e = 0; e < 3; e++) for (const v of q.p[e]) t += Math.abs(v - plain[e]); return t; }; for (const q of seen) q.ink = ink(q);
    const pairs = []; for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) { let t = 0; for (let e = 0; e < 3; e++) for (let k = 0; k < w * h; k++) t += Math.abs(seen[i].p[e][k] - seen[j].p[e][k]); pairs.push({ a: seen[i].name, b: seen[j].name, apart: t / (seen[i].ink + seen[j].ink) }); }
    pairs.sort((a, b) => a.apart - b.apart); return { pairs: pairs.filter((p) => p.apart < limit), worst: pairs.slice(0, 5), blur: s / scale / 10 };
}
function soft(v, w, h, s) { if (s < 0.3) return v; const r = Math.ceil(s * 3), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / 2 / s / s)), sum = k.reduce((a, b) => a + b), out = new Float32Array(w * h), mid = new Float32Array(w * h); const pass = (from, to, dx, dy) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0; for (let i = -r; i <= r; i++) t += k[i + r] * from[Math.min(h - 1, Math.max(0, y + i * dy)) * w + Math.min(w - 1, Math.max(0, x + i * dx))]; to[y * w + x] = t / sum; } }; pass(v, mid, 1, 0); pass(mid, out, 0, 1); return out; }
export { H };
