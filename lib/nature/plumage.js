// plumage.js — the shapes of birds, flying and standing, from what is told of
// each kind: rings along its body, the edges of its wings, its colours.
import { smooth } from "/lib/nature/noise.js";

export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Vertices and triangles as they are added, two-sided things as two skins. */
export class Shape {
    constructor() { this.p = []; this.uv = []; this.c = []; this.i = []; }
    vertex(p, color, wing = 0, uv = [0, 0]) {
        this.p.push(...p); this.uv.push(...uv); this.c.push(...color, wing);
        return this.p.length / 3 - 1;
    }
    /** Rows of vertices joined into a sheet; `flip` turns its face over. */
    sheet(rows, flip = false) {
        for (let j = 0; j + 1 < rows.length; j++) {
            for (let i = 0; i + 1 < rows[j].length; i++) {
                const [a, b, c, d] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]];
                this.i.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
            }
        }
    }
    /** `seamless`: vertices in one place share their normals, so a sheet closed on itself shows no seam. */
    mesh(seamless = false) {
        const parts = { positions: new Float32Array(this.p), uvs: new Float32Array(this.uv), colors: new Float32Array(this.c), indices: new Uint32Array(this.i) };
        const mesh = new Mesh(parts);
        mesh.computeNormals();
        if (!seamless) return mesh;
        const n = new Float32Array(mesh.normals), at = new Map();
        for (let i = 0; i < n.length / 3; i++) {
            const k = [0, 1, 2].map((j) => Math.round(this.p[3 * i + j] * 1e6)).join();
            at.set(k, [...(at.get(k) ?? []), i]);
        }
        for (const same of at.values()) {
            const sum = [0, 1, 2].map((j) => same.reduce((a, i) => a + n[3 * i + j], 0)), l = Math.hypot(...sum);
            // (The two skins of a fin face apart: each keeps its own.)
            if (l > 0.2) for (const i of same) for (const j of [0, 1, 2]) n[3 * i + j] = sum[j] / l;
        }
        return new Mesh({ ...parts, normals: n });
    }
}

/**
 * A flier, +Z its way, +Y up, +X its left; bird.bk's. body: rings [z, half
 * width, half height, lift, back colour, belly colour]; wing: lead(s) and
 * trail(s), the edges' z at s (0 the shoulder, 1 the tip); tail: [from z, to
 * z, half width, how deep it is forked, back, belly]; eye: [out, up, along,
 * radius], m. A wing's uv is how far out and how far back on it; the rest's
 * has in x how large its feathers are (m), 0 for none.
 */
export function flier({ body, shoulder, half, lead, trail, upper, under, tail, eye = null, spans = 14 }) {
    const s = new Shape(), SIDES = 18, size = 0.024 * half;
    s.sheet(body.map(([z, w, h, y, back, belly]) => Array.from({ length: SIDES + 1 }, (_, i) => {
        // (As thin as that before, it is the bill.)
        const a = i / SIDES * 2 * Math.PI, up = Math.cos(a), bare = z > 0 && w < 0.03 * half;
        return s.vertex([w * Math.sin(a), y + h * up, z], mix(belly, back, smooth(-0.35, 0.15, up)), 0, [bare ? 0 : size, 0]);
    })), true);
    if (eye) for (const side of [-1, 1]) {
        const [out, up, along, r] = eye;
        s.sheet(Array.from({ length: 4 }, (_, j) => Array.from({ length: 9 }, (_, i) => {
            const a = j / 3 * 1.57, b = i / 8 * 2 * Math.PI;
            return s.vertex([side * (out + 0.6 * r * Math.cos(a)), up + r * Math.sin(a) * Math.cos(b), along + r * Math.sin(a) * Math.sin(b)], [0.005, 0.005, 0.006]);
        })), side < 0);
    }
    for (const side of [-1, 1]) {
        for (const top of [true, false]) {
            const rows = [];
            for (let j = 0; j <= spans; j++) {
                const t = j / spans, x = shoulder + (half - shoulder) * t, a = lead(t), b = trail(t);
                rows.push([0, 0.06, 0.14, 0.24, 0.36, 0.5, 0.64, 0.78, 0.86, 0.93, 1].map((k) => {
                    // Cambered, and as thick as an arm in front.
                    const y = (a - b) * 0.12 * Math.sin(Math.PI * Math.sqrt(k)) + (top ? 1 : -1) * half * 0.006 * (1 - k) * (1 - t);
                    return s.vertex([side * x, y, a + (b - a) * k], (top ? upper : under)(t, k), 1, [t, k]);
                }));
            }
            s.sheet(rows, (side > 0) !== top);
        }
    }
    const [z0, z1, wide, fork, back, belly] = tail;
    for (const top of [true, false]) {
        const rows = [0, 0.5, 1].map((k) => Array.from({ length: 9 }, (_, i) => {
            const u = i / 4 - 1, reach = (z1 - z0) * (1 - fork * (1 - Math.abs(u) ** 2.2));
            return s.vertex([u * wide * (0.45 + 0.55 * k), top ? 0.0015 : 0, z0 + reach * k], top ? back : belly, 0, [size, k * k]);
        }));
        s.sheet(rows, top);
    }
    return s.mesh();
}

const COAT = [0.021, 0.016, 0.013], HEAD = [0.038, 0.023, 0.015], BIB = [0.55, 0.53, 0.48], RUFOUS = [0.055, 0.023, 0.012], BILL = [0.012, 0.011, 0.011], LEG = [0.05, 0.042, 0.038];

/**
 * A small bird standing, its feet at the origin, +Z its way; standing.bk's. A
 * vertex's colour has its plumage's (w: 0 the bill, the eye and the legs, and
 * 1 to 2 the way round its body), its uv what moves it: x how much it goes
 * with the head, y 1 on a leg, and under 0 how far up its body it is (a tenth
 * a ring); on a wing x is -1 at the shoulder to -2 at the tip, y 0 to -1 down
 * it. The dipper, or what is told of another: coat(k) the [back,
 * belly] of ring k of it, tail to bill; wing(t, u) its colour at t towards
 * its tip, u down it; the bill's colour, the legs' and the tail's; how long
 * the tail is for a dipper's, and the bill; how much higher it stands, m; and
 * how slim its body is for a dipper's.
 */
export function standing({ coat, wing = (t, u) => mix(COAT, [0.032, 0.024, 0.018], 0.5 + 0.5 * Math.sin(u * 9 + t * 4)), bill = BILL, leg = LEG, tail = COAT, long = 1, beak: far = 1, tall = 0, slim = 1 } = {}) {
    const s = new Shape(), SIDES = 20;
    // Along it from tail to bill: z, y, half width, half height, back, breast.
    const line = [
        [-0.06, 0.054, 0.0002, 0.0002, COAT, COAT], [-0.05, 0.055, 0.013, 0.01, COAT, COAT], [-0.036, 0.057, 0.024, 0.021, COAT, COAT], [-0.018, 0.06, 0.0325, 0.03, COAT, COAT],
        [0.002, 0.065, 0.0365, 0.035, COAT, RUFOUS], [0.02, 0.072, 0.0355, 0.0355, COAT, BIB], [0.034, 0.081, 0.031, 0.032, COAT, BIB], [0.0425, 0.0915, 0.0245, 0.026, HEAD, BIB],
        [0.047, 0.101, 0.0205, 0.022, HEAD, BIB], [0.0535, 0.109, 0.019, 0.0195, HEAD, BIB], [0.062, 0.1135, 0.0165, 0.016, HEAD, BIB], [0.069, 0.1145, 0.0115, 0.0105, HEAD, BIB],
        [0.0735, 0.1142, 0.006, 0.0055, BILL, BILL], [0.0735 + 0.0085 * far, 0.1128, 0.0028, 0.003, BILL, BILL], [0.0735 + 0.017 * far, 0.1108, 0.0008, 0.0009, BILL, BILL],
    // (`slim` narrows and flattens its body that much, its head half as much: a starling's sleek where a robin's round.)
    ].map(([z, y, w, h, ...rest], k) => { const f = k > 7 ? 1 : k > 6 ? (1 + slim) / 2 : slim; return [z, y + tall, w * f, h * f, ...rest]; });
    const at = (k) => line[Math.max(0, Math.min(line.length - 1, k))];
    // A ring's place at angle a from over it, `out` times its size.
    const round = (k, a, out = 1) => {
        const lo = Math.floor(k), t = k - lo, [z, y, w, h] = at(lo).slice(0, 4).map((v, i) => v + (at(lo + 1)[i] - v) * t);
        const from = Math.min(lo, line.length - 2), d = [0, 1].map((i) => at(from + 1)[i] - at(from)[i]), l = Math.hypot(...d);
        const up = [-d[1] / l * 0.75, d[0] / l + 0.25], u = h * out * Math.cos(a);
        return [w * out * Math.sin(a), y + up[1] * u, z + up[0] * u];
    };
    const headward = (z, y) => smooth(0.086, 0.104, y - tall + 0.15 * (z - 0.045));
    s.sheet(line.map(([z, y, , , ...own], k) => Array.from({ length: SIDES + 1 }, (_, i) => {
        const a = i / SIDES * 2 * Math.PI, up = Math.cos(a), p = round(k, a), beak = k > 11, [back, belly] = coat ? coat(k) : own;
        return s.vertex(p, beak ? bill : mix(belly, back, smooth(-0.1, 0.2, up)), beak ? 0 : 1 + i / SIDES, [headward(z, y), -k / 10]);
    })), false);
    // Its wings folded on its sides, over the rump and short of the tail.
    for (const side of [-1, 1]) {
        const rows = [];
        for (let j = 0; j <= 18; j++) {
            const t = j / 18, k = 5.9 - 5.6 * t, wide = Math.sin(Math.PI * Math.min(1, 0.16 + 0.8 * t)) ** 0.7;
            rows.push([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((u) => {
                const a = 0.75 + 0.35 * t + (1.35 - 0.55 * t) * wide * (u - 0.1), p = round(Math.max(0.02, k), side * a, 0.985 + 0.11 * Math.sin(Math.PI * u) * smooth(0, 0.2, t) + 0.25 * smooth(0.45, 1, t));
                return s.vertex(p, wing(t, u), 1, [-1 - t, -u]);
            }));
        }
        s.sheet(rows, side > 0);
    }
    // Its tail, short and a little cocked.
    for (const top of [true, false]) {
        s.sheet([0, 0.5, 1].map((k) => [-1, -0.5, 0, 0.5, 1].map((u) => s.vertex([u * (0.011 + 0.006 * k), tall + 0.0575 + 0.009 * k - 0.003 * u * u + (top ? 0.0012 : 0), -0.032 - 0.054 * long * k * (1 - 0.07 * u * u)], tail, 1))), top);
    }
    // Eyes, and legs with three toes before and one behind.
    const rod = (a, b, r0, r1, color, uv) => {
        const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), ux = Math.abs(d[1]) > 0.7 * l ? [1, 0, 0] : [0, 1, 0];
        let e = [d[1] * ux[2] - d[2] * ux[1], d[2] * ux[0] - d[0] * ux[2], d[0] * ux[1] - d[1] * ux[0]];
        const m = Math.hypot(...e); e = e.map((v) => v / m);
        const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]].map((v) => v / l);
        s.sheet([[a, r0], [b, r1]].map(([p, r]) => Array.from({ length: 7 }, (_, i) => {
            const g = i / 6 * 2 * Math.PI;
            return s.vertex(p.map((v, j) => v + r * (e[j] * Math.cos(g) + f[j] * Math.sin(g))), color, 0, uv);
        })), false);
    };
    for (const side of [-1, 1]) {
        const c = [side * 0.0168, tall + 0.1145, 0.0575], rings = [];
        for (let j = 0; j <= 4; j++) rings.push(Array.from({ length: 9 }, (_, i) => {
            const a = j / 4 * 1.57, b = i / 8 * 2 * Math.PI, r = 0.0026;
            return s.vertex([c[0] + side * r * Math.cos(a), c[1] + r * Math.sin(a) * Math.cos(b), c[2] + r * Math.sin(a) * Math.sin(b)], [0.004, 0.004, 0.005], 0, [1, 0]);
        }));
        s.sheet(rings, side < 0);
        const hip = [side * 0.013, tall + 0.04, 0.002], foot = [side * 0.015, 0.0035, 0.004];
        rod(hip, foot, 0.0019, 0.0013, leg, [0, 1]);
        for (const a of [-0.5, 0, 0.5, Math.PI]) rod(foot, [foot[0] + 0.017 * Math.sin(a), 0.0008, foot[2] + (a > 2 ? 0.011 : 0.019) * Math.cos(a)], 0.0013, 0.0007, leg, [0, 1]);
    }
    return s.mesh(true);
}
