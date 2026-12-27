// forms.js — shapes given as how far a place is from them, melted together,
// painted, and made into meshes.
export const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Smooth union: `k` is how wide the seam is. */
export const melt = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); };
/** `a` without `b`, its edge as soft as `k`. */
export const carve = (a, b, k = 0.001) => -melt(-a, b, k);

export const ball = (x, y, z, c, r) => len(x - c[0], y - c[1], z - c[2]) - r;
/** An egg of radii `r`. */
export function egg(x, y, z, c, r) {
    const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = len(a, b, d), g = len(a / r[0], b / r[1], d / r[2]);
    return g < 1e-9 ? -Math.min(...r) : k * (k - 1) / g;
}
/** From `a`, `ra` thick, to `b`, `rb` thick. */
export function limb(x, y, z, a, b, ra, rb) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
    return len(px - bx * t, py - by * t, pz - bz * t) - mix(ra, rb, t);
}
/** A block, its edges rounded by `r`. */
export function block(x, y, z, c, h, r) {
    const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r;
    return len(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
}

/** Smooth noise about 0, about -1 to 1. */
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 2147483648 - 1; };
export function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w);
    const r = (jj, kk) => mix(hash(i, jj, kk), hash(i + 1, jj, kk), a);
    return mix(mix(r(j, k), r(j + 1, k), b), mix(r(j, k + 1), r(j + 1, k + 1), b), c);
}
export const rough = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.17;

/**
 * A mesh of where `f(x, y, z)` is below 0.
 * @param {(x: number, y: number, z: number) => number} f
 * @param {{ from: number[], to: number[], cell: number, paint?: (p: number[], n: number[]) => number[] }} o `paint`: linear colour of a place
 */
export function shape(f, { from, to, cell, paint = null }) {
    const n = [0, 1, 2].map((a) => Math.ceil((to[a] - from[a]) / cell) + 1), values = new Float32Array(n[0] * n[1] * n[2]);
    // Coarse first: where a block of 4 is far from the surface, it is not looked into.
    const B = 4, far = cell * B * 1.8;
    for (let k = 0; k < n[2]; k += B) for (let j = 0; j < n[1]; j += B) for (let i = 0; i < n[0]; i += B) {
        const mid = f(from[0] + (i + 1.5) * cell, from[1] + (j + 1.5) * cell, from[2] + (k + 1.5) * cell), skip = Math.abs(mid) > far;
        for (let c = k; c < Math.min(k + B, n[2]); c++) for (let b = j; b < Math.min(j + B, n[1]); b++) for (let a = i, q = (c * n[1] + b) * n[0] + i; a < Math.min(i + B, n[0]); a++, q++)
            values[q] = skip ? mid : f(from[0] + a * cell, from[1] + b * cell, from[2] + c * cell);
    }
    const mesh = Mesh.surfaceNets(values, n[0], n[1], n[2], 0), p = new Float32Array(mesh.positions), normals = new Float32Array(p.length), colors = new Float32Array(p.length / 3 * 4), e = cell * 0.6;
    for (let i = 0, c = 0; i < p.length; i += 3, c += 4) {
        const x = p[i] = from[0] + p[i] * cell, y = p[i + 1] = from[1] + p[i + 1] * cell, z = p[i + 2] = from[2] + p[i + 2] * cell;
        const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = len(...g) || 1;
        for (let a = 0; a < 3; a++) normals[i + a] = g[a] / l;
        const col = paint ? paint([x, y, z], [g[0] / l, g[1] / l, g[2] / l]) : [1, 1, 1];
        colors[c] = col[0]; colors[c + 1] = col[1]; colors[c + 2] = col[2]; colors[c + 3] = 1;
    }
    return new Mesh({ positions: p, normals, colors, indices: mesh.indices });
}
