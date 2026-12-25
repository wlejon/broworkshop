// wood.js — a plank sawn from a tree: its rings as they come out at its face, its knots, its pores, and how easily it splits.
//
//   const w = plank({ wide: 240, high: 320, per: 8, off: 14, ring: 3.2, knots: [[60, 210, 9]], seed: 2 });
//   w.soft[i]       // 0 the hard winter line that stands up and takes the ink, 1 the soft summer wood that wears away beside it
//
// Lengths are mm and `per` the places to a mm; rows run down. The grain runs down the plank, or across it (`across: true`).
// A ring is a cone about the tree's middle, `off` mm behind the face and `lean` nearer for each mm down, so that it comes out as the
// long arches of a plank sawn near the middle, or as straight lines when it is far to a side (`heart` mm from the plank's own middle).

/** Smooth noise over a plane, -1 to 1: noise(x, y) for a seed. */
export function noise2(seed = 1) {
    const h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed | 0, 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
    return (x, y) => {
        const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), p = h(i, j), q = h(i + 1, j), r = h(i, j + 1), s = h(i + 1, j + 1);
        return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
    };
}

/** `ring` mm between rings, `knots` [[x, y, how wide]], `wave` mm the rings wander. */
export function plank({ wide, high, per = 8, heart = 0, off = 12, lean = 0.03, ring = 3, wave = 2.5, knots = [], across = false, seed = 1 }) {
    const W = Math.round(wide * per), H = Math.round(high * per), soft = new Float32Array(W * H), split = new Float32Array(W * H), a = noise2(seed), b = noise2(seed + 11), c = noise2(seed + 23), d = noise2(seed + 37), mid = (across ? high : wide) / 2 + heart, half = (across ? wide : high) / 2;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const X = (i + 0.5) / per, Y = (j + 0.5) / per, x = across ? Y : X, y = across ? X : Y, out = x - mid + wave * a(y / 70, x / 90) + 0.35 * wave * b(y / 21, x / 40), deep = off + lean * (y - half) + wave * a(y / 95 + 40, 3.3);
        let r = Math.sqrt(out * out + deep * deep), eye = 0;
        for (const [kx, ky, kr] of knots) { const u = (X - kx) / kr, v = (Y - ky) / kr, q = across ? (u / 2) ** 2 + v * v : u * u + (v / 2) ** 2; if (q < 12) { const e = Math.exp(-q * 0.9); r += e * kr * 1.6; eye = Math.max(eye, Math.exp(-q * q * 5)); } }
        // No two years were alike.
        const n = r / ring, year = n + 0.32 * b(n * 0.55, 9.1), f = year - Math.floor(year), pore = c(x * 5.5, y * 0.16), late = f > 0.93 ? (1 - f) / 0.07 : f ** 2.6;
        soft[j * W + i] = Math.min(1, Math.max(0, 1 - 0.86 * late - 0.75 * eye + 0.22 * pore));
        // Where it would tear beside a cut: long along the grain.
        split[j * W + i] = d(x * 1.9, y * 0.35) * 0.65 + c(x * 6 + 50, y * 1.1) * 0.35;
    }
    return { wide, high, per, W, H, soft, split, across, seed };
}
