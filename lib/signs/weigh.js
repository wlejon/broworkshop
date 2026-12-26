// weigh.js — do the signs of a set belong together? Measured on the pixels somebody will see.
//
//   import { weigh } from '/lib/signs/weigh.js';
//   const r = weigh([{ name: 'undo', line, ink }, ...], { size: 16 });       // paths as `hand.draw()` gives them
//   r.signs.undo;     // { ink, reach, off: [x, y], soft }
//   r.odd;            // [{ name, what: 'light' | 'heavy' | 'small' | 'aside' | 'soft', by }], the oddest first
//   r.alike;          // [{ a, b, like }], pairs somebody could take for one another, the likest first
//
// `ink` is the part of its square a sign covers; `reach` how wide or high it is, as part of the square; `off` how far the middle
// of its ink is from the middle of the square; `soft` how much of it is neither ink nor paper. A sign is odd against the
// middle of its own set, not against a rule. `like` is 1 for the same picture; both are seen a little blurred, as at a glance.

const middle = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };

/** How much of each pixel of a square `size` wide (times `density`) the paths cover: 0 to 1. */
export function cover(paths, { size, density = 1 }) {
    const n = Math.round(size * density), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(density, density); g.fillStyle = '#000'; for (const p of paths) if (p) g.fill(new Path2D(p));
    const d = g.getImageData(0, 0, n, n).data; return { n, a: Float32Array.from({ length: n * n }, (_, i) => d[i * 4 + 3] / 255) };
}
function glance({ n, a }) {
    const r = Math.max(1, Math.round(n / 16)), pass = (src, dx, dy) => { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -r; k <= r; k++) { const u = x + k * dx, v = y + k * dy; if (u >= 0 && v >= 0 && u < n && v < n) s += src[v * n + u] * (r + 1 - Math.abs(k)); } o[y * n + x] = s / (r + 1) ** 2; } return o; };
    const b = pass(pass(a, 1, 0), 0, 1), l = Math.sqrt(b.reduce((s, v) => s + v * v, 0)) || 1; return b.map((v) => v / l);
}

export function weigh(list, { size = 24, density = 1, light = 0.55, heavy = 1.9, small = 0.72, aside = 0.09, soft = 1.9, like = 0.93 } = {}) {
    const signs = {}, seen = [];
    for (const { name, line, ink } of list) {
        const c = cover([line, ink], { size, density }), { n, a } = c; let s = 0, x = 0, y = 0, half = 0, x0 = n, y0 = n, x1 = 0, y1 = 0;
        for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const q = a[v * n + u]; if (q < 0.02) continue; s += q; x += q * (u + 0.5); y += q * (v + 0.5); half += 2 * Math.min(q, 1 - q); if (q > 0.3) { x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u + 1); y1 = Math.max(y1, v + 1); } }
        signs[name] = { ink: s / (n * n), reach: Math.max(0, x1 - x0, y1 - y0) / n, off: s ? [x / s / n - 0.5, y / s / n - 0.5] : [0, 0], soft: s ? half / s : 0 }; seen.push([name, glance(c)]);
    }
    const all = Object.entries(signs), of = (k) => middle(all.map(([, v]) => v[k])), mid = { ink: of('ink'), reach: of('reach'), soft: of('soft') }, odd = [], say = (name, what, by) => odd.push({ name, what, by: +by.toFixed(2) });
    for (const [name, v] of all) { const w = v.ink / mid.ink; if (w < light) say(name, 'light', light / w); if (w > heavy) say(name, 'heavy', w / heavy); if (v.reach < small * mid.reach) say(name, 'small', small * mid.reach / (v.reach || 0.01)); const o = Math.hypot(...v.off); if (o > aside) say(name, 'aside', o / aside); if (v.soft > soft * mid.soft && v.soft > 0.25) say(name, 'soft', v.soft / soft / mid.soft); }
    const alike = []; for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) { let d = 0; const [a, b] = [seen[i][1], seen[j][1]]; for (let k = 0; k < a.length; k++) d += a[k] * b[k]; if (d > like) alike.push({ a: seen[i][0], b: seen[j][0], like: +d.toFixed(3) }); }
    return { signs, middle: mid, odd: odd.sort((a, b) => b.by - a.by), alike: alike.sort((a, b) => b.like - a.like) };
}
