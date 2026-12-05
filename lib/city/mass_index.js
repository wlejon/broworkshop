// lib/city/mass_index.js — which building a point comes near: the city's masses in 16 m
// cells, for destruction_sim.js's waking (on the page each step, and in desc_worker.js).
//
// createMassIndex(data, buildings) -> {
//   owner          Int32Array: each mass's building
//   dist(i, x, y, z)   metres from mass i's box (its plinth to its roof's top) to the point
//   near(x, y, z, r, skip?)  the buildings with a mass within r of the point (y null: at each
//                  mass's foot), ascending; skip(g) leaves g out
//   nearest(g, x, y, z) the least dist of building g's masses
// }
// (Small cells and each mass's turn kept: a query is a few masses, cheap even before the
// code is compiled, as it is at a session's first wakes.)

import { MASS_FLOATS } from "./buildings.js";

const CELL = 16;
const key = (i, j) => i * 100003 + j;

export function createMassIndex(D, blds) {
    const count = D.length / MASS_FLOATS;
    const owner = new Int32Array(count).fill(-1);
    blds.forEach((b, g) => { for (let k = 0; k < b.count; k++) owner[b.first + k] = g; });
    const cos = new Float32Array(count), sin = new Float32Array(count), reach = new Float32Array(count);
    const grid = new Map();
    for (let i = 0; i < count; i++) {
        const o = i * MASS_FLOATS, r = Math.hypot(D[o + 4], D[o + 6]);
        cos[i] = Math.cos(D[o + 3]); sin[i] = Math.sin(D[o + 3]); reach[i] = r;
        for (let ci = Math.floor((D[o] - r) / CELL); ci <= Math.floor((D[o] + r) / CELL); ci++) {
            for (let cj = Math.floor((D[o + 2] - r) / CELL); cj <= Math.floor((D[o + 2] + r) / CELL); cj++) {
                const k = key(ci, cj);
                let bucket = grid.get(k);
                if (!bucket) grid.set(k, bucket = []);
                bucket.push(i);
            }
        }
    }

    function dist(i, x, y, z) {
        const o = i * MASS_FLOATS, c = cos[i], s = sin[i];
        const dx = x - D[o], dz = z - D[o + 2];
        const lx = c * dx - s * dz, lz = s * dx + c * dz, ly = y - D[o + 1];
        const top = D[o + 5] + (D[o + 12] > 0.5 ? D[o + 13] : 0);
        const ex = Math.max(0, Math.abs(lx) - D[o + 4]), ez = Math.max(0, Math.abs(lz) - D[o + 6]);
        const ey = Math.max(0, -D[o + 9] - ly, ly - top);
        return Math.hypot(ex, ey, ez);
    }

    function near(x, y, z, r, skip) {
        const out = new Set();
        for (let ci = Math.floor((x - r) / CELL); ci <= Math.floor((x + r) / CELL); ci++) {
            for (let cj = Math.floor((z - r) / CELL); cj <= Math.floor((z + r) / CELL); cj++) {
                const bucket = grid.get(key(ci, cj));
                if (!bucket) continue;
                for (let k = 0; k < bucket.length; k++) {
                    const i = bucket[k], g = owner[i];
                    if (g < 0 || out.has(g)) continue;
                    const o = i * MASS_FLOATS, dx = x - D[o], dz = z - D[o + 2], rr = r + reach[i];
                    if (dx * dx + dz * dz > rr * rr || skip?.(g)) continue;
                    if (dist(i, x, y ?? D[o + 1] + 1, z) <= r) out.add(g);
                }
            }
        }
        return [...out].sort((a, b) => a - b);
    }

    function nearest(g, x, y, z) {
        const b = blds[g];
        let d = Infinity;
        for (let k = 0; k < b.count; k++) d = Math.min(d, dist(b.first + k, x, y ?? D[(b.first + k) * MASS_FLOATS + 1] + 1, z));
        return d;
    }

    return { owner, dist, near, nearest };
}
