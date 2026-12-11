// fish.js — the shapes of fish, a length of 1, nose at z = 0.5 and the fork of
// the tail near z = -0.5, +Y up. A vertex's colour is fish.bk's: x what part
// it is (0 the body, 1 a fin, 0.5 a fin that rows), y how far back it is, z
// how high on the body (0 belly, 1 back), w how far out on its fin.
import { Soup, unit } from "/lib/nature/build.js";
import { smooth } from "/lib/nature/noise.js";

/** A line through points [t, value] that goes no higher or lower than they do; level at the highest. */
const along = (points) => {
    const n = points.length - 1, rise = points.slice(1).map((p, i) => (p[1] - points[i][1]) / (p[0] - points[i][0]));
    const lean = points.map((_, i) => { const [a, b] = [rise[Math.max(0, i - 1)], rise[Math.min(n - 1, i)]]; return a * b <= 0 ? 0 : 2 * a * b / (a + b); });
    return (t) => {
        let i = 0;
        while (i < n - 1 && t > points[i + 1][0]) i++;
        const [a, b] = [points[i], points[i + 1]], w = b[0] - a[0], u = Math.max(0, Math.min(1, (t - a[0]) / w)), v = 1 - u;
        return a[1] * v * v * (1 + 2 * u) + b[1] * u * u * (3 - 2 * u) + w * (lean[i] * u * v * v - lean[i + 1] * u * u * v);
    };
};

/**
 * deep: half its height along it, [t (0 the nose, 1 the tail's root), m];
 * wide: how broad it is of its height; hump: how much more of it is over its
 * middle line; dorsal and anal: [from, to, height at the front, at the back];
 * tail: [length, half its spread, how far it is forked]; pec: how long its
 * breast fins are. `level` 0 to 2, the plainer the higher.
 */
export function fish({ deep, wide = 0.42, hump = 0, dorsal = [0.28, 0.9, 0.06, 0.05], anal = [0.6, 0.9, 0.06, 0.04], tail = [0.2, 0.15, 0.5], pec = 0.13, stem = 0.8 }, level = 0) {
    const soup = new Soup(), rings = [22, 11, 6][level], sides = [14, 8, 5][level], high = along(deep), Z = (t) => 0.5 - t * stem;
    const mid = (t) => hump * high(t) * Math.sin(Math.PI * Math.min(1, t * 1.15)), up = (t) => mid(t) + high(t), low = (t) => mid(t) - high(t);
    const told = (t, h, part = 0, out = 0) => [part, t * stem, h, out];
    let before = -1;
    for (let k = 0; k <= rings; k++) {
        // (Closer rings at the head, which is what is looked at.)
        const t = Math.pow(k / rings, 1.35), h = Math.max(high(t) * Math.sqrt(1 - Math.max(0, 1 - t / 0.05) ** 2), 0.002), w = h * (wide * (1 - 0.25 * t) + 0.25 * smooth(0.12, 0, t) + 0.1 * smooth(0.85, 1, t));
        let ring = -1;
        for (let s = 0; s <= sides; s++) {
            const a = s / sides * 2 * Math.PI, c = Math.cos(a), x = w * Math.sin(a) * (1 - 0.12 * c * c), y = mid(t) + h * c;
            const slope = (high(Math.min(1, t + 0.03)) - high(Math.max(0, t - 0.03))) / (0.06 * stem);
            const v = soup.vertex([x, y, Z(t)], unit([Math.sin(a) / Math.max(wide, 0.15), c, slope * 0.8]), told(t, 0.5 + 0.5 * c), s / sides, t);
            if (s === 0) ring = v;
        }
        if (k) for (let s = 0; s < sides; s++) soup.i.push(before + s, ring + s, before + s + 1, before + s + 1, ring + s, ring + s + 1);
        before = ring;
    }
    // A fin: a sheet between two lines, its root sunk in the body.
    const sheet = (n, m, at, part) => {
        const first = soup.p.length / 3;
        for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
            const { p, t, h, normal = [1, 0, 0] } = at(i / n, j / m);
            soup.vertex(p, normal, told(t, h, part, j / m), i / n, j / m);
        }
        for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = first + j * (n + 1) + i, c = a + n + 1; soup.i.push(a, c, a + 1, a + 1, c, c + 1); }
    };
    const cuts = [9, 5, 2][level], across = level ? 1 : 2;
    const edge = ([from, to, front, back], root, sign) => sheet(cuts, across, (u, v) => {
        const t = from + (to - from) * u, tall = (front * (1 - u) + back * u) * smooth(0, 0.16, u) * (0.55 + 0.45 * smooth(1.05, 0.8, u));
        // (Swept back.)
        return { p: [0, root(t) + sign * (v * tall - 0.012 * (1 - v)), Z(t) - 0.55 * v * tall], t, h: 0.5 + 0.5 * sign };
    }, 1);
    if (dorsal) edge(dorsal, up, 1);
    if (anal) edge(anal, low, -1);
    const [long, spread, fork] = tail, root = high(1);
    sheet([10, 6, 4][level], [4, 2, 1][level], (u, v) => {
        const s = 2 * u - 1, y = mid(1) + s * (root + (spread - root) * Math.pow(v, 0.75)), back = long * (1 - fork * (1 - Math.abs(s) ** 1.3));
        return { p: [0, y, Z(1) + 0.015 - v * back], t: 1 + v * back / stem, h: 0.5 + 0.5 * s };
    }, 1);
    if (level < 2) for (const side of [-1, 1]) {
        const t = 0.3, w = high(t) * wide * 0.95;
        sheet(4, 2, (u, v) => {
            const s = u - 0.35, n = unit([side * 0.75, 0.2, 0.5]), o = pec * v;
            return { p: [side * (w * 0.93 + 0.42 * o), mid(t) - 0.22 * high(t) + s * pec * (0.25 + 0.6 * v) - 0.2 * o, Z(t) - o * 0.9], t: t + o, h: 0.4, normal: n };
        }, 0.5);
    }
    return soup.mesh();
}
