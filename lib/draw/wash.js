// wash.js — clothes painted, not filled: a colour as a wash of itself, for figure.js to paint with.
//
//   import { createWashes } from '/lib/draw/wash.js';
//   const paint = createWashes(ctx, painted, { keep: ['#33262c', '#fff'] });
//   figure.draw(ctx, pose, { x, y, scale, seed, paint });
//
// `painted` is anything painted unevenly, all one colour (a page of lib/paint/paper.js, dry), three
// squares wide: its light and dark become the colour's. The pools are the same in
// all three squares and the grain is not, so a colour holds still from drawing to drawing
// while its paper does not. The wash goes along with the part it is on.
// Its edges run into each other, so that it repeats without a seam.
const SQUARE = 512, CELL = 32, LAP = 64, TILE = SQUARE - LAP;

/** `grain` and `pool` how uneven; `keep` colours left flat; `gentle` { color: share } those that are less so, as skin is. */
export function createWashes(ctx, painted, { grain = 0.42, pool = 0.28, keep = [], gentle = {} } = {}) {
    const c = document.createElement('canvas'); c.width = 3 * SQUARE; c.height = SQUARE;
    const g = c.getContext('2d'); g.drawImage(painted, 0, 0, 3 * SQUARE, SQUARE);
    const data = g.getImageData(0, 0, 3 * SQUARE, SQUARE).data, light = (u, v, k) => data[(v * 3 * SQUARE + u + k * SQUARE) * 4 + 1], n = SQUARE / CELL + 1;
    // The pools: what is left when the grain is smoothed away.
    const pools = [0, 1, 2].map((k) => {
        const m = Float32Array.from({ length: n * n }, (_, at) => { const i = at % n, j = (at - i) / n; let a = 0, count = 0; for (let v = Math.max(0, (j - 1) * CELL); v < Math.min(SQUARE, (j + 1) * CELL); v += 2) for (let u = Math.max(0, (i - 1) * CELL); u < Math.min(SQUARE, (i + 1) * CELL); u += 2) { a += light(u, v, k); count++; } return a / count; });
        return (u, v) => { const x = u / CELL, y = v / CELL, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, at = j * n + i; return (m[at] * (1 - p) + m[at + 1] * p) * (1 - q) + (m[at + n] * (1 - p) + m[at + n + 1] * p) * q; };
    });
    let mean = 0; for (let v = 0; v < SQUARE; v += 8) for (let u = 0; u < SQUARE; u += 8) mean += pools[0](u, v) / (SQUARE / 8) ** 2;
    const made = {};
    return (color, [x, y], seed) => {
        if (keep.includes(color)) return color;
        const k = ((seed % 3) + 3) % 3, key = color + k;
        if (!made[key]) {
            const w = document.createElement('canvas'); w.width = w.height = TILE;
            const q = w.getContext('2d'), im = q.createImageData(TILE, TILE), share = gentle[color] ?? 1;
            q.fillStyle = color; q.fillRect(0, 0, 1, 1);
            const rgb = q.getImageData(0, 0, 1, 1).data;
            const own = (u, v) => (light(u, v, k) / pools[k](u, v) - 1) * grain + (pools[0](u, v) / mean - 1) * pool;
            const along = (u, v) => (u < LAP ? own(u + TILE, v) + (own(u, v) - own(u + TILE, v)) * u / LAP : own(u, v));
            for (let v = 0; v < TILE; v++) for (let u = 0; u < TILE; u++) {
                const f = 1 + share * (v < LAP ? along(u, v + TILE) + (along(u, v) - along(u, v + TILE)) * v / LAP : along(u, v)), i = (v * TILE + u) * 4;
                for (let e = 0; e < 3; e++) im.data[i + e] = Math.max(0, Math.min(255, rgb[e] * f));
                im.data[i + 3] = 255;
            }
            q.putImageData(im, 0, 0);
            made[key] = ctx.createPattern(w, 'repeat');
        }
        made[key].setTransform({ a: 1, b: 0, c: 0, d: 1, e: x - TILE / 2, f: y - TILE / 2 });
        return made[key];
    };
}
