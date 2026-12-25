// garden.js: what a building stands in: grass out to the horizon, a path to the front door, terraces before
// the garden doors, shrubs along blank walls and a few trees: meshes as those of solids.js.

import { add, boxOf, dist, inside, offRing, rectAt, turned } from './plane.js';
import { solidOf } from './plans.js';

export const LAND = -0.15;                    // the top of the land under the ground floor
export const GRASS = [0.105, 0.135, 0.05];    // linear, and what the air has under it for its own ground
const FAR = 2400;
export const GREEN = {
    grass: { color: [1, 1, 1], roughness: 1, vertexColorTint: true },
    leaves: { color: [1, 1, 1], roughness: 0.8, vertexColorTint: true, twoSided: true },
    paving: { color: '#a8a49b', roughness: 0.9 },
    brick: { color: '#9a5a44', roughness: 0.9 },
    gravel: { color: '#b8ae9a', roughness: 1 },
    deck: { color: '#8f7252', roughness: 0.75 },
    boards: { color: '#ffffff', roughness: 0.85, vertexColorTint: true },
};

// Numbers that look thrown, the same each time.
export function dice(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const soft = (x, y) => (Math.sin(x * 0.31 + 1.7 * Math.sin(y * 0.17)) + Math.sin(y * 0.43 + 1.3 * Math.sin(x * 0.23)) + 0.6 * Math.sin(x * 1.7 + y * 1.1) * Math.sin(y * 1.9 - x * 0.7)) / 2.6;

/** Triangles gathered, their corners [x, y, z] with z up. */
export class Heap {
    constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
    vertex([x, y, z], [a, b, c], colour) { this.p.push(x, z, -y); this.n.push(a, c, -b); this.c.push(...colour, 1); return this.p.length / 3 - 1; }
    mesh() { return { positions: new Float32Array(this.p), normals: new Float32Array(this.n), colors: new Float32Array(this.c), indices: new Uint32Array(this.i) }; }
}

/** The land about a building: [{ name, material, mesh }], in the scene's axes. */
export function garden(building, { planting = true } = {}) {
    const plan = building.plan(0), { middle, size } = boxOf(plan.outline), reach = Math.hypot(...size) / 2;
    const out = [{ name: 'grass', material: 'grass', mesh: grass(middle) }], paving = [], doors = plan.openings.filter((o) => o.exterior && o.way);
    for (const o of doors) {
        const way = building.outward(o.edge), face = add(o.middle, way, o.edge.half), front = o.kind === 'front door', deep = front ? 7 : o.kind === 'garage door' ? 8 : 2.6, wide = front ? 1.3 : o.kind === 'garage door' ? o.width + 0.8 : o.width + 2.2;
        paving.push({ ring: rectAt(add(face, way, deep / 2), o.edge.dir, wide, deep), top: front ? -0.03 : o.kind === 'garage door' ? -0.02 : -0.025, step: front || o.kind === 'garage door' ? deep / Math.round(deep / 1) : 0.65 });
    }
    if (paving.length) out.push({ name: 'paving', material: 'paving', mesh: paved(paving) });
    if (!planting) return out;
    const roll = dice(7), leaves = new Heap(), free = (p, r) => !plan.outlines.some((q) => inside(p, q) || offRing(p, q) < r) && !paving.some((q) => inside(p, q.ring) || offRing(p, q.ring) < r);
    for (const e of plan.net.edges) {
        if (!e.exterior) continue;
        const way = building.outward(e);
        // Low before windows, higher where there is only wall.
        for (const [k, stretch] of [[1, solidOf(e, plan.openings)], [0.62, plan.openings.filter((o) => o.edge === e && o.sill > 0.6).map((o) => [o.s0, o.s1])]]) for (const [a, b] of stretch) for (let s = a + 0.5; s < b - 0.3; s += 0.75 + 0.5 * roll()) {
            const r = (0.34 + 0.2 * roll()) * (0.7 + 0.3 * k), p = add(add(e.wall.a, e.dir, s), way, e.half + r + 0.25 + 0.2 * roll());
            if (roll() < 0.78 && free(p, r * 0.8)) shrub(leaves, roll, p, r, r * (1.2 + 0.9 * roll()) * k);
        }
    }
    // Trees behind and to one side, out of the way of the usual look from the south-west.
    for (const [bearing, far, high] of [[25, 6, 7.5], [75, 8.5, 6], [318, 7.5, 6.8], [165, 13, 5]]) {
        const p = add(middle, turned(90 - (bearing - building.site.north)), reach + far);
        if (free(p, 2.5) && dist(p, middle) > reach + 2) tree(leaves, roll, p, high);
    }
    out.push({ name: 'planting', material: 'leaves', mesh: leaves.mesh() });
    return out;
}

// Rings that grow outward: close about the house for the colours to change, and out to where the horizon hides their end.
// `heightAt(p)` gives the land its shape, out to `near` metres in steps of `fine`; `tone` is the grass's colour.
export function grass(middle, { around = 96, fine = 0.8, near = 0, heightAt = null, tone = GRASS } = {}) {
    const h = new Heap(), radii = [0], z = (p) => (heightAt ? heightAt(p) : LAND), up = (p) => { if (!heightAt || dist(p, middle) > near) return [0, 0, 1]; const e = 0.2, a = (z([p[0] - e, p[1]]) - z([p[0] + e, p[1]])) / 2 / e, b = (z([p[0], p[1] - e]) - z([p[0], p[1] + e])) / 2 / e, l = Math.hypot(a, b, 1); return [a / l, b / l, 1 / l]; };
    for (let r = fine; r < FAR; r += r < near ? fine : Math.max(fine, r * 0.09)) radii.push(r);
    radii.push(FAR);
    radii.forEach((r, j) => {
        const fade = Math.max(0, 1 - r / 160);
        for (let i = 0; i < around; i++) {
            const a = i / around * 2 * Math.PI, x = middle[0] + r * Math.cos(a), y = middle[1] + r * Math.sin(a), v = 1 + 0.2 * fade * soft(x, y), dry = 1 + 0.16 * fade * soft(y * 0.6 + 9, x * 0.6);
            h.vertex([x, y, z([x, y])], up([x, y]), [tone[0] * v * dry, tone[1] * v, tone[2] * v / dry]);
        }
        if (j) for (let i = 0; i < around; i++) { const a = (j - 1) * around + i, b = (j - 1) * around + (i + 1) % around; h.i.push(a, a + around, b + around); if (j > 1) h.i.push(a, b + around, b); }
    });
    return h.mesh();
}

/** Slabs with a joint between them, `wide` along a rectangle's first side and `step` along its second, their sides going down to `foot`. */
export function paved(list) {
    const h = new Heap(), white = [1, 1, 1];
    for (const { ring: [a, b, , d], top, step, wide = Math.max(step, 0.6), foot = LAND - 0.02 } of list) {
        const w = dist(a, b), l = dist(a, d), nx = Math.max(1, Math.round(w / wide)), ny = Math.max(1, Math.round(l / step)), u = [(b[0] - a[0]) / w, (b[1] - a[1]) / w], v = [(d[0] - a[0]) / l, (d[1] - a[1]) / l], gap = 0.006;
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
            const at = (s, t) => add(add(a, u, w * (i + s) / nx + (s ? -gap : gap)), v, l * (j + t) / ny + (t ? -gap : gap)), q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
            const [p0, p1, p2, p3] = q.map((p) => h.vertex([...p, top], [0, 0, 1], white));
            h.i.push(p0, p1, p2, p0, p2, p3);
            q.forEach((p, k) => { const o = q[(k + 1) % 4], n = [(o[1] - p[1]) / dist(p, o), (p[0] - o[0]) / dist(p, o), 0], [x, y, z, t] = [[...p, foot], [...o, foot], [...o, top], [...p, top]].map((c) => h.vertex(c, n, white)); h.i.push(x, y, z, x, z, t); });
        }
    }
    const { colors, ...mesh } = h.mesh();
    return mesh;
}

/** Leaves on a ball: each a small quad, lit as the ball is and darker toward its inside and its foot. `tone` may be a function that gives each leaf its colour. */
export function ball(h, roll, [x, y, z], [r, high], count, leaf, tone, floor = LAND) {
    for (let i = 0; i < count; i++) {
        const c = 1 - 2 * roll(), a = roll() * 2 * Math.PI, s = Math.sqrt(1 - c * c), k = 0.72 + 0.32 * Math.cbrt(roll()), n = [s * Math.cos(a), s * Math.sin(a), c], lump = 1 + 0.12 * Math.sin(a * 3 + c * 4);
        const at = [x + n[0] * r * k * lump, y + n[1] * r * k * lump, Math.max(floor + 0.02, z + n[2] * high * k * lump)], t = roll() * 2 * Math.PI, e = [Math.cos(t), Math.sin(t), roll() - 0.5], f = [-e[1] * 0.8 + n[0] * 0.3, e[0] * 0.8 + n[1] * 0.3, 0.7 * roll()], l = leaf * (0.7 + 0.6 * roll());
        const v = (0.45 + 0.55 * (k - 0.72) / 0.32) * (0.72 + 0.28 * c) * (0.8 + 0.4 * roll()), colour = (typeof tone === 'function' ? tone() : tone).map((q) => q * v), up = [n[0], n[1], n[2] * 0.7 + 0.35], m = Math.hypot(...up), normal = up.map((q) => q / m);
        const ids = [[-1, 0], [0, -0.55], [1, 0], [0, 0.55]].map(([p, q]) => h.vertex(at.map((w, j) => w + (e[j] * p + f[j] * q) * l), normal, colour));
        h.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
}
const GREENS = [[0.075, 0.125, 0.035], [0.055, 0.105, 0.04], [0.1, 0.14, 0.04], [0.08, 0.11, 0.055]];
const shrub = (h, roll, [x, y], r, high) => ball(h, roll, [x, y, LAND + high * 0.8], [r, high], Math.round(420 * (r / 0.4) ** 2), 0.035, GREENS[Math.floor(roll() * GREENS.length)]);

/** A trunk or branch from a to b, thinner toward its end. */
export function limb(h, a, b, ra, rb, bark = [0.07, 0.055, 0.04], sides = 8) {
    const d = b.map((v, k) => v - a[k]), l = Math.hypot(...d), t = Math.abs(d[2]) / l > 0.95 ? [1, 0, 0] : [0, 0, 1], cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], e = cross(d, t), m = Math.hypot(...e), u = e.map((q) => q / m), w = cross(d, u).map((q) => q / l), first = h.p.length / 3;
    for (let i = 0; i <= sides; i++) { const c = Math.cos(i * 2 * Math.PI / sides), s = Math.sin(i * 2 * Math.PI / sides), n = u.map((q, k) => q * c + w[k] * s); h.vertex(a.map((q, k) => q + n[k] * ra), n, bark); h.vertex(b.map((q, k) => q + n[k] * rb), n, bark); }
    for (let i = 0; i < sides; i++) { const o = first + i * 2; h.i.push(o, o + 2, o + 3, o, o + 3, o + 1); }
}
function tree(h, roll, p, high) {
    const trunk = high * 0.42, top = [p[0] + 0.15, p[1] - 0.1, LAND + trunk], tone = GREENS[Math.floor(roll() * GREENS.length)];
    limb(h, [...p, LAND - 0.05], top, high * 0.022, high * 0.015);
    for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + roll(), out = high * (i < 5 ? 0.2 : 0.06), at = [top[0] + Math.cos(a) * out, top[1] + Math.sin(a) * out, LAND + high * (0.52 + 0.055 * i)], r = high * (0.17 + 0.05 * roll());
        limb(h, top, at, high * 0.011, high * 0.003);
        ball(h, roll, at, [r, r * 0.85], 950, 0.085, tone);
    }
}
