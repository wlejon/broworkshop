// flesh.js — an animal's body from tapered volumes: each a cone with round
// ends laid along a bone, run together where they meet, skinned over as one
// surface that its bones bend.

/**
 * parts: [{ a, b, ra, rb, flat, bone }], a cone from a to b, its radii, how
 * wide it is for its height (flat, 1 round), and which bone carries it.
 * `cell` is the surface's grain and `melt` how softly parts run together
 * (m); `share` how far from a bone's own flesh it still has a hold. Gives
 * { positions, normals, indices, weights, bones } by arrays, four bones a
 * vertex.
 */
export function flesh(parts, cell, melt, share = 0.026) {
    const off = (s, x, y, z) => {
        const [ax, ay, az] = s.a, bx = s.b[0] - ax, by = s.b[1] - ay, bz = s.b[2] - az, l = bx * bx + by * by + bz * bz;
        const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / l)) : 0;
        const dx = (x - ax - bx * t) / (s.flat ?? 1), dy = y - ay - by * t, dz = z - az - bz * t;
        return Math.sqrt(dx * dx + dy * dy + dz * dz) - (s.ra + (s.rb - s.ra) * t);
    };
    const room = 5 * melt + 2 * cell, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const box = parts.map((s) => [0, 1, 2].map((j) => [Math.min(s.a[j] - s.ra, s.b[j] - s.rb) - room, Math.max(s.a[j] + s.ra, s.b[j] + s.rb) + room]));
    for (const b of box) for (const j of [0, 1, 2]) { lo[j] = Math.min(lo[j], b[j][0]); hi[j] = Math.max(hi[j], b[j][1]); }
    const [nx, ny, nz] = lo.map((v, j) => Math.ceil((hi[j] - v) / cell) + 1), at = (i, j, k) => (k * ny + j) * nx + i;
    // What every part adds at each corner of the grid: over 1 is inside.
    const full = new Float32Array(nx * ny * nz);
    for (const [n, s] of parts.entries()) {
        const [r0, r1] = [0, 1].map((e) => box[n].map((b, j) => Math.max(0, Math.min([nx, ny, nz][j] - 1, Math.round((b[e] - lo[j]) / cell)))));
        for (let k = r0[2]; k <= r1[2]; k++) for (let j = r0[1]; j <= r1[1]; j++) for (let i = r0[0]; i <= r1[0]; i++) {
            full[at(i, j, k)] += Math.exp(-Math.max(-0.2, off(s, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell)) / melt);
        }
    }
    const depth = (q) => -Math.log(full[q] + 1e-9);
    // A vertex in each cell the surface passes through, at the mean of where it crosses the cell's edges.
    const of = new Int32Array(nx * ny * nz).fill(-1), positions = [], indices = [];
    const CORNERS = Array.from({ length: 8 }, (_, c) => [c & 1, (c >> 1) & 1, c >> 2]), EDGES = [];
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) if (!(c & bit)) EDGES.push([c, c | bit]);
    const v = new Float64Array(8);
    for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) { const f = full[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; v[c] = f; if (f > 1) inside++; }
        if (inside === 0 || inside === 8) continue;
        let x = 0, y = 0, z = 0, n = 0;
        for (const [a, b] of EDGES) {
            if ((v[a] > 1) === (v[b] > 1)) continue;
            const da = -Math.log(v[a] + 1e-9), db = -Math.log(v[b] + 1e-9), t = da / (da - db), [p, q] = [CORNERS[a], CORNERS[b]];
            x += p[0] + (q[0] - p[0]) * t; y += p[1] + (q[1] - p[1]) * t; z += p[2] + (q[2] - p[2]) * t; n++;
        }
        of[at(i, j, k)] = positions.length / 3;
        positions.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell);
    }
    for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
        const q = at(i, j, k), here = depth(q) < 0;
        for (const [step, u, w] of [[1, nx, nx * ny], [nx, nx * ny, 1], [nx * ny, 1, nx]]) {
            if (here === depth(q + step) < 0) continue;
            const [a, b, c, d] = [of[q - u - w], of[q - w], of[q], of[q - u]];
            indices.push(...(here ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
        }
    }
    // Each vertex faces away from the flesh, and goes with the bones nearest it.
    const count = positions.length / 3, normals = new Float32Array(3 * count), weights = new Float32Array(4 * count), bones = new Uint32Array(4 * count);
    const sum = (x, y, z) => { let f = 0; for (const s of parts) { const d = off(s, x, y, z); if (d < room) f += Math.exp(-d / melt); } return -Math.log(f + 1e-9); };
    for (let q = 0; q < count; q++) {
        const [x, y, z] = positions.slice(3 * q, 3 * q + 3), e = cell * 0.5;
        const g = [sum(x + e, y, z) - sum(x - e, y, z), sum(x, y + e, z) - sum(x, y - e, z), sum(x, y, z + e) - sum(x, y, z - e)], l = Math.hypot(...g) || 1;
        for (const j of [0, 1, 2]) normals[3 * q + j] = g[j] / l;
        const held = new Map();
        for (const s of parts) { const w = Math.exp(-Math.max(-4 * share, off(s, x, y, z)) / share); if (w > 1e-4) held.set(s.bone, (held.get(s.bone) ?? 0) + w); }
        const most = [...held].sort((a, b) => b[1] - a[1]).slice(0, 4), all = most.reduce((a, [, w]) => a + w, 0);
        for (const [i, [bone, w]] of most.entries()) { bones[4 * q + i] = bone; weights[4 * q + i] = w / all; }
    }
    return { positions, normals, indices, weights, bones };
}
