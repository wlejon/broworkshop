// The country: where its ground is pushed up, and where the sea is. Distances in km, north up.
import { land, noiseOf } from '/lib/atlas/land.js';
const near = (line, x, y) => { let best = 1e9, at = 0, run = 0, all = 0; for (let i = 1; i < line.length; i++) all += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l))), d = Math.hypot(x - ax - t * dx, y - ay - t * dy); if (d < best) { best = d; at = (run + t * l) / all; } run += l; } return [best, at]; };
export const WIDE = 240, HIGH = 170;
export function country(o = {}) {
    const n = noiseOf(11), w = noiseOf(23);
    // Two ranges and an old worn upland, a low plain between, the sea west and south.
    const main = [[232, 8], [205, 26], [186, 50], [176, 76], [182, 104], [200, 128], [226, 146]], spur = [[186, 50], [158, 40], [132, 22], [108, 12]], old = [[62, 104], [84, 118], [104, 134], [116, 150]];
    // The shore from the north-west round to the south-east: more than 0 inland.
    const shore = [[70, -10], [62, 14], [40, 30], [48, 52], [34, 70], [26, 92], [44, 104], [38, 122], [58, 140], [88, 150], [108, 160], [128, 148], [142, 134], [158, 146], [178, 158], [200, 176]];
    const isles = [[17, 58, 6], [12, 71, 4], [22, 48, 3], [30, 136, 5], [140, 160, 4.2], [20, 118, 2.4]];
    const inside = (x, y) => { let hit = false; const P = [...shore, [260, 180], [260, -10]]; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) hit = !hit; return hit; };
    const ground = (x, y) => {
        const u = x + 7 * w(x / 24, y / 24, 4), v = y + 7 * w(x / 24 + 40, y / 24, 4), d = near(shore, u, v)[0] * (inside(u, v) ? 1 : -1);
        let g = d + 1.6 * n(x / 5, y / 5, 3);
        for (const [a, b, r] of isles) g = Math.max(g, r * (1 + 0.7 * n(x / 5 + a, y / 5, 3)) - Math.hypot(x - a, (y - b) * 0.7));
        return g;
    };
    const ridge = (line, x, y, wide, top) => { const u = x + 9 * w(x / 30 + 7, y / 30, 3), v = y + 9 * w(x / 30, y / 30 + 7, 3), [d, t] = near(line, u, v); return top(t) * Math.exp(-((d / wide) ** 2)); };
    const rise = (x, y) => 0.035 + 0.05 * Math.max(0, n(x / 26, y / 26, 3) + 0.25)
        + ridge(main, x, y, 21, t => 0.8 + 0.25 * Math.sin(t * 9 + 1)) + ridge(spur, x, y, 13, t => 0.55 - 0.3 * t) + ridge(old, x, y, 12, t => 0.2 + 0.06 * Math.sin(t * 14));
    return land({ wide: WIDE, high: HIGH, cell: 0.4, seed: 5, peak: 2870, levels: 2, steps: 60, ground, rise, hard: (x, y) => 1 + 0.8 * Math.max(0, n(x / 9 + 70, y / 9, 2)), ...o });
}
