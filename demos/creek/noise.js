// noise.js — the numbers all else is drawn from: noise, chance and a smooth step.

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
