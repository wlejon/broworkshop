// land.js — the creek's shape: the channel it has cut, the gravel bar on its
// inner side, the bank on its outer, the valley it runs in. Metres, +Y up,
// the water's surface at y = 0, flowing toward +Z.

const hash = (x, y, z) => {
    let a = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 873293251);
    a = Math.imul(a ^ (a >>> 13), 1274126177);
    return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
};

/** Value noise, -1..1. */
export function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    let u = x - i, v = y - j, w = z - k;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
    const e = hash(i, j, k + 1), f = hash(i + 1, j, k + 1), g = hash(i, j + 1, k + 1), h = hash(i + 1, j + 1, k + 1);
    const p = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    const q = (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
    return (p + (q - p) * w) * 2 - 1;
}

export function random(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 2246822519);
        return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
    };
}

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The channel's middle at z, and its half width. */
export const middle = (z) => 1.1 * Math.sin(z * 0.23) + 0.5 * Math.sin(z * 0.61 + 1) + 9 * Math.sin(z * 0.03) ;
export const halfWidth = (z) => 1.5 + 0.35 * noise(z * 0.4, 7.7, 0.3);

/** Signed distance (m) past the water's edge, by x: negative in the channel. */
export const pastEdge = (x, z) => Math.abs(x - middle(z)) - halfWidth(z);

/** The land's height, without the scans' relief. */
export function landAt(x, z) {
    const side = x - middle(z), e = pastEdge(x, z);
    let y;
    if (e < 0) {
        const t = 1 + e / halfWidth(z);
        y = -0.26 * (1 - t * t) - 0.05 * (1 - t) * noise(x * 1.1, 2.2, z * 1.1);
    } else {
        // The outer (+x) bank is cut steep, the inner a bar of gravel.
        const bank = 0.75 * smooth(0.1, 1.5, e) + 0.05 * e, bar = 0.07 * e + 0.25 * smooth(2.5, 5, e);
        const k = smooth(-0.6, 0.6, side);
        // The valley's sides: spurs and hollows, steepening and then easing off.
        const far = Math.max(0, e - 5), spur = 1 + 0.55 * noise(x * 0.018, 4.4, z * 0.021) + 0.25 * noise(x * 0.06, 8.1, z * 0.06);
        y = bar + (bank - bar) * k + 46 * spur * smooth(0, 150, far) * far / (far + 30);
    }
    const rough = smooth(-0.2, 2, e);
    return y + rough * (0.09 * noise(x * 0.6, 3.1, z * 0.6) + 0.035 * noise(x * 1.9, 9.2, z * 1.9)) + 0.02 * noise(x * 2.3, 5.5, z * 2.3);
}

/** How much of the ground is forest floor (1) rather than gravel (0). */
export function soilAt(x, z) {
    const e = pastEdge(x, z), side = x - middle(z);
    const from = 0.35 + (side > 0 ? 0 : 2.6);
    return smooth(from, from + 1.3, e + 0.7 * noise(x * 0.9, 1.4, z * 0.9));
}
