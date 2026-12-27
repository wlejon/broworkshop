// pine.js — an old pine the wind has bent: a trunk and its boughs, and on their ends
// flat pads of needles.
import { Soup, unit } from "/lib/nature/build.js";

/** `lean` is the side it has been blown to, -1 or 1; about `tall` high. */
export function pine(seed, tall, lean) {
    let k = seed * 7919 + 13; const rnd = () => { k = Math.imul(k, 48271) >>> 0; return k / 4294967296; };
    const wood = new Soup(), green = new Soup(), bark = () => [0, 0, 0, 1];
    const line = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [lean * tall * (0.10 * Math.sin(t * 5.2) + 0.52 * t ** 1.8), tall * (t - 0.16 * t * t), tall * 0.10 * Math.sin(t * 3.7 + seed)]; });
    wood.tube(line, line.map((_, i) => tall * 0.050 * (1 - 0.80 * i / 14) * (1 + 0.7 * Math.exp(-i))), 9, 0.4, bark);
    const pad = (c, r) => {
        for (let i = 0, n = Math.round(2600 * r * r / 0.3); i < n; i++) {
            const a = rnd() * 6.283, q = Math.sqrt(rnd()), x = Math.cos(a) * q * r * 1.35, z = Math.sin(a) * q * r, y = (0.30 * (1 - q * q) * rnd() - 0.03) * r;
            const d = unit([Math.cos(a) * q * 0.9 + (rnd() - 0.5) * 1.1 + lean * 0.25, 0.75 + rnd() * 0.5, Math.sin(a) * q * 0.9 + (rnd() - 0.5) * 1.1]), len = 0.085 + 0.055 * rnd(), w = 0.0075;
            const s = unit([-d[2], 0.2 * (rnd() - 0.5), d[0]]), p = [c[0] + x, c[1] + y, c[2] + z], up = unit([x * 0.6, r, z * 0.6]), shade = 0.35 + 0.65 * Math.min(1, (y / r + 0.05) * 4) * (0.6 + 0.4 * rnd()), col = [1, shade, 0, 1];
            const v = green.vertex(p.map((o, m) => o - s[m] * w), up, col); green.vertex(p.map((o, m) => o + s[m] * w), up, col); green.vertex(p.map((o, m) => o + d[m] * len), up, col);
            green.i.push(v, v + 1, v + 2);
        }
    };
    for (let b = 0; b < 8; b++) {
        const t = 0.36 + 0.62 * b / 7, i = Math.min(13, Math.floor(t * 14)), root = line[i], side = b % 3 === 1 ? -lean * 0.55 : lean, long = tall * (0.40 - 0.24 * t) * (0.8 + 0.5 * rnd()), z = (rnd() - 0.5) * 0.9;
        const twig = Array.from({ length: 7 }, (_, j) => { const u = j / 6; return [root[0] + side * long * u, root[1] + long * (0.10 * Math.sin(u * 4) + 0.10 * u), root[2] + long * z * u]; });
        wood.tube(twig, twig.map((_, j) => tall * 0.017 * (1 - 0.75 * j / 6)), 6, 0.3, bark);
        pad(twig[6], long * 0.55 + 0.10); pad(twig[4].map((o, m) => o + [0, 0.05, 0.12][m]), long * 0.42);
    }
    pad(line[14], tall * 0.15);
    return { wood: wood.mesh(), green: green.mesh() };
}
