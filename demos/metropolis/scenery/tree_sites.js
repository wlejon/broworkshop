// Where the trees stand: every tree of a CHUNK-metre square of the world,
// made when the square is first wanted (scenery/trees.js streams them about
// the eye), the same each time it is made.
//
//   street  along the sidewalks, a street's trees of one kind and age, in the
//           gaps between its lamps (ground_mesh.bk's lamp_lux: every 26 m
//           on an arterial, 32 m on a street, staggered on the two sides, at
//           its carriageway's half width + 0.6 m), so ~8 m or more from any
//           lamp; a metre off the curb; none within 14 m of a junction;
//           denser on residential streets, sparser downtown, few by
//           industry; some streets bare. A crown near a facade leans off it
//           and is kept narrower.
//   park    groves (a low-frequency field over the parks, ~70 m patches),
//           specimens scattered over the lawns between, open lawn the rest;
//           a grove of one or two kinds
//   yard    a tree in a share of the house and rowhouse yards' ground, kept
//           off the houses
//   woods   the open country's woods (country.js, the twin of
//           shaders/country.bk): a tree on each crown country::land paints,
//           (cell + its jitter) x 5.5 m, standing where woods() is, on
//           0.65 of them as woods() is dense (the canopy painted under them
//           shows between); conifers where land()'s conifer mask is
//
// A tree is REC floats (TREE): x, y, z (its foot on the graded ground),
// height, crown radius, crown base (m above the foot), form (0 broad,
// 1 conifer), species, yaw, the crown's lean x, z (m), kind (KIND), a hash in
// [0, 1).

import { gradedHeight } from "/lib/city/ground.js";
import { createMassIndex } from "/lib/city/mass_index.js";
import { woods, hash22, vnoise2 } from "/app/scenery/country.js";

export const CHUNK = 320;
export const REC = 13;
export const TREE = { x: 0, y: 1, z: 2, h: 3, crownR: 4, crownBase: 5, form: 6, species: 7, yaw: 8, leanX: 9, leanZ: 10, kind: 11, hash: 12 };
export const KIND = { street: 0, park: 1, yard: 2, woods: 3 };

// The kinds of tree: their height range (m), the crown's base as a share of the height, its
// radius as a share (the trunk is a share of that: tree_meshes.js TRUNK_R), their leaves' and
// bark's colour (linear albedo: a crown's mean, sprays and gaps). A pine's crown sits on a
// pole, as a conifer's does.
export const SPECIES = [
    { name: 'plane',   form: 0, h: [10, 15], base: 0.28, r: 0.32, leaf: [0.043, 0.068, 0.026], bark: [0.17, 0.16, 0.13] },
    { name: 'linden',  form: 0, h: [9, 13],  base: 0.24, r: 0.27, leaf: [0.042, 0.073, 0.023], bark: [0.09, 0.08, 0.07] },
    { name: 'maple',   form: 0, h: [8, 12],  base: 0.22, r: 0.36, leaf: [0.048, 0.069, 0.022], bark: [0.10, 0.09, 0.08] },
    { name: 'birch',   form: 0, h: [11, 16], base: 0.26, r: 0.19, leaf: [0.055, 0.079, 0.027], bark: [0.42, 0.41, 0.38] },
    { name: 'oak',     form: 0, h: [14, 21], base: 0.22, r: 0.42, leaf: [0.035, 0.056, 0.021], bark: [0.08, 0.07, 0.06] },
    { name: 'cherry',  form: 0, h: [5, 7.5], base: 0.28, r: 0.46, leaf: [0.046, 0.059, 0.023], bark: [0.10, 0.07, 0.06] },
    { name: 'copper',  form: 0, h: [9, 14],  base: 0.22, r: 0.36, leaf: [0.046, 0.026, 0.022], bark: [0.14, 0.13, 0.12] },
    { name: 'spruce',  form: 1, h: [14, 24], base: 0.06, r: 0.17, leaf: [0.020, 0.036, 0.022], bark: [0.09, 0.07, 0.06] },
    { name: 'pine',    form: 0, h: [15, 23], base: 0.58, r: 0.17, leaf: [0.024, 0.040, 0.022], bark: [0.11, 0.07, 0.05], pole: true },
    { name: 'woodoak', form: 0, h: [16, 25], base: 0.32, r: 0.27, leaf: [0.035, 0.059, 0.022], bark: [0.08, 0.07, 0.06] },
    { name: 'yew',     form: 1, h: [7, 12],  base: 0.05, r: 0.24, leaf: [0.019, 0.032, 0.019], bark: [0.12, 0.08, 0.06] },
];
const SP = Object.fromEntries(SPECIES.map((s, i) => [s.name, i]));
const STREET_KINDS = ['plane', 'linden', 'maple', 'linden', 'plane', 'birch', 'cherry'];
const PARK_KINDS = ['oak', 'plane', 'linden', 'maple', 'birch', 'copper', 'spruce', 'oak', 'pine'];
const YARD_KINDS = ['maple', 'cherry', 'birch', 'yew', 'maple', 'linden', 'cherry', 'spruce', 'copper', 'oak'];

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** One value in [0, 1) for an integer pair and a salt. */
const h1 = (a, b, salt = 0) => hash22((a | 0) + salt * 7919, (b | 0) - salt * 104729)[0];

export function createTreeSites(city, terrainHeight) {
    const G = city.ground, gi = G.info, S = G.segs;
    const ground = (x, z) => gradedHeight(G, terrainHeight, x, z);
    const D = city.masses.data;
    const masses = createMassIndex(D, city.masses.buildings);
    const sn = gi.surfCells, sc = gi.surfCell, half = gi.half;
    const surfAt = (x, z) => {
        const i = Math.floor((x + half) / sc), j = Math.floor((z + half) / sc);
        if (i < 0 || j < 0 || i >= sn || j >= sn) return 0;
        const ci = j * sn + i;
        return (G.surf[ci >> 2] >>> ((ci & 3) * 8)) & 255;
    };
    // The nearest road's carriageway edge from (x, z) (m; negative on it) and its sidewalk's
    // width, from the grading lists (every road within 14 m past its sidewalk of a 32 m cell).
    const road = { gap: 1e9, walk: 0, seg: -1 };
    function roadAt(x, z) {
        road.gap = 1e9; road.walk = 0; road.seg = -1;
        const ci = Math.floor((x + half) / gi.cell), cj = Math.floor((z + half) / gi.cell);
        if (ci < 0 || cj < 0 || ci >= gi.cells || cj >= gi.cells) return road;
        const c = cj * gi.cells + ci;
        for (let k = G.cellStart[c]; k < G.cellStart[c + 1]; k++) {
            const si = G.cellSegs[k], o = si * 12;
            const ax = S[o], az = S[o + 1], dx = S[o + 2] - ax, dz = S[o + 3] - az;
            const l2 = dx * dx + dz * dz || 1e-9;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
            const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - S[o + 6];
            if (d < road.gap) { road.gap = d; road.walk = S[o + 7]; road.seg = si; }
        }
        return road;
    }
    // How far (m) the nearest building's walls are from (x, z), out to `r` (r if none nearer).
    function wallDist(x, z, r) {
        const y = ground(x, z) + 4;
        let d = r;
        for (const g of masses.near(x, y, z, r)) d = Math.min(d, masses.nearest(g, x, y, z));
        return d;
    }
    // Toward the open from (x, z): the way away from the nearest wall within `r`, or null.
    function awayFromWall(x, z, r) {
        const e = 0.7, y = ground(x, z) + 4;
        const f = (px, pz) => wallDist(px, pz, r);
        const gx = f(x + e, z) - f(x - e, z), gz = f(x, z + e) - f(x, z - e);
        const l = Math.hypot(gx, gz);
        return l > 1e-3 ? [gx / l, gz / l] : null;
    }

    // The roads by chunk (each edge in every chunk its box, 14 m wider, reaches).
    const degree = city.graph.nodes.map((n) => n.edges.length);
    const edgesIn = new Map();
    const ck = (i, j) => i * 65536 + j;
    city.graph.edges.forEach((e, ei) => {
        if (e.kind === 'bridge') return;
        const p = e.pts;
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); }
        const pad = e.halfW + e.walkW + 2;
        for (let i = Math.floor((x0 - pad) / CHUNK); i <= Math.floor((x1 + pad) / CHUNK); i++) {
            for (let j = Math.floor((z0 - pad) / CHUNK); j <= Math.floor((z1 + pad) / CHUNK); j++) {
                const k = ck(i, j);
                if (!edgesIn.has(k)) edgesIn.set(k, []);
                edgesIn.get(k).push(ei);
            }
        }
    });

    function push(out, x, z, sp, kind, hash, size = 1, lean = null, crownMax = Infinity) {
        const s = SPECIES[sp];
        const h = (s.h[0] + (s.h[1] - s.h[0]) * hash22(Math.floor(hash * 1e6), 17)[0]) * size;
        let cr = h * s.r * (0.85 + 0.3 * hash22(Math.floor(hash * 1e6), 31)[0]);
        if (cr > crownMax) cr = crownMax;
        const y = ground(x, z);
        out.push(x, y, z, h, cr, h * s.base, s.form, sp,
            hash * 6.2832 * 7, lean ? lean[0] : 0, lean ? lean[1] : 0, kind, hash);
    }

    // A street's trees: in the gaps between each side's lamps.
    function streetTrees(out, ci, cj, x0, z0, size) {
        for (const ei of edgesIn.get(ck(ci, cj)) ?? []) {
            const e = city.graph.edges[ei], p = e.pts, m = p.length / 2;
            const major = e.level === 0, sp = major ? 26 : 32;
            const lined = h1(ei, 3, 1);
            const kindPick = STREET_KINDS[Math.floor(h1(ei, 5, 2) * STREET_KINDS.length)];
            const age = 0.75 + 0.4 * h1(ei, 9, 3);
            const ja = degree[e.a] > 2, jb = degree[e.b] > 2;
            let s = 0;
            for (let k = 0; k + 1 < m; k++) {
                const ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * k + 2], bz = p[2 * k + 3];
                const l = Math.hypot(bx - ax, bz - az);
                const pad = e.halfW + e.walkW;
                if (l < 1e-6 || Math.max(ax, bx) + pad < x0 || Math.min(ax, bx) - pad >= x0 + size ||
                    Math.max(az, bz) + pad < z0 || Math.min(az, bz) - pad >= z0 + size) { s += l; continue; }
                const dx = (bx - ax) / l, dz = (bz - az) / l;
                for (const side of [1, -1]) {
                    // This side's lamps at s = n sp (+ side) or n sp + sp/2 (- side): the gaps'
                    // middles at n sp + sp/2 and n sp.
                    const off = side > 0 ? sp / 2 : 0;
                    for (let n = Math.floor((s - off) / sp) - 1; n * sp + off < s + l + sp; n++) {
                        const mid = n * sp + off;
                        const zoneU = e.halfW + e.walkW + 5;
                        const zx = ax + dx * (mid - s) - dz * zoneU * side, zz = az + dz * (mid - s) + dx * zoneU * side;
                        const zone = surfAt(zx, zz);
                        // Residential (yards), parks: two a gap; downtown and mixed: one; industry: few.
                        const want = zone === 2 || zone === 3 ? 0.9 : zone === 1 ? 0.55 : zone === 4 ? 0.15 : 0.0;
                        if (lined >= want) continue;
                        const pair = zone === 2 || zone === 3 || (major && zone === 1);
                        const offs = pair ? [-sp * 0.17, sp * 0.17] : [0];
                        for (const o of offs) {
                            const st = mid + o;
                            if (st < s || st >= s + l) continue;
                            if ((ja && st < 14) || (jb && e.len - st < 14)) continue;
                            const th = h1(ei * 64 + Math.round(st), side, 4);
                            if (th < 0.08) continue;   // (a gap: one died, one was felled)
                            const u = e.halfW + Math.min(1.1, e.walkW * 0.4);
                            const x = ax + dx * (st - s) - dz * u * side, z = az + dz * (st - s) + dx * u * side;
                            if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
                            // On its own road's sidewalk, not in another's carriageway at a crossing.
                            const r = roadAt(x, z);
                            if (r.gap < u - e.halfW - 0.05) continue;
                            const wd = wallDist(x, z, 8);
                            if (wd < 1.2) continue;
                            const lean = wd < 6 ? awayFromWall(x, z, 8) : null;
                            const shift = lean ? Math.min(1.6, Math.max(0, 4 - wd) * 0.6) : 0;
                            push(out, x, z, SP[kindPick], KIND.street, th, age, lean && [lean[0] * shift, lean[1] * shift], wd + shift + 0.9);
                        }
                    }
                }
                s += l;
            }
        }
    }

    // A park's groves and specimens, a yard's trees: on a jittered grid of `step` m.
    function openTrees(out, x0, z0, size) {
        const step = 5;
        for (let gz = Math.floor(z0 / step); gz * step < z0 + size; gz++) {
            for (let gx = Math.floor(x0 / step); gx * step < x0 + size; gx++) {
                const jt = hash22(gx * 3 + 11, gz * 5 + 7);
                const x = (gx + jt[0]) * step, z = (gz + jt[1]) * step;
                if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
                const code = surfAt(x, z);
                if (code !== 2 && code !== 3) continue;
                const q = h1(gx, gz, 6);
                let p = 0, sp = 0, kind = 0, scale = 1;
                if (code === 3) {
                    // Groves where the field is high, specimens over the lawns, open lawn where low.
                    const f = vnoise2(x / 70 + 3.7, z / 70 + 9.1);
                    p = f > 0.6 ? 0.55 * sstep(0.6, 0.7, f) : (f > 0.32 ? 0.035 : 0);
                    const gcell = h1(Math.floor(x / 90), Math.floor(z / 90), 7);
                    const pickA = PARK_KINDS[Math.floor(gcell * PARK_KINDS.length)];
                    const pickB = PARK_KINDS[Math.floor(h1(gx, gz, 8) * PARK_KINDS.length)];
                    sp = SP[f > 0.6 && h1(gx, gz, 9) < 0.75 ? pickA : pickB];
                    kind = KIND.park;
                    scale = f > 0.6 ? 1 : 1.12;
                } else {
                    p = 0.12;
                    sp = SP[YARD_KINDS[Math.floor(h1(gx, gz, 10) * YARD_KINDS.length)]];
                    kind = KIND.yard;
                    scale = 0.8 + 0.25 * h1(gx, gz, 11);
                }
                if (q >= p) continue;
                const r = roadAt(x, z);
                if (r.gap < r.walk + 1.5) continue;
                const wd = wallDist(x, z, 10);
                if (wd < 2.2) continue;
                push(out, x, z, sp, kind, h1(gx, gz, 12), scale, null, wd + 0.6);
            }
        }
    }

    // The woods: a tree on each of country::land's crowns, as densely as woods() is.
    function woodTrees(out, x0, z0, size) {
        const C = 5.5;
        for (let cz = Math.ceil(z0 / C) - 1; cz * C < z0 + size; cz++) {
            for (let cx = Math.ceil(x0 / C) - 1; cx * C < x0 + size; cx++) {
                const o = hash22(cx, cz);
                const x = (cx + o[0]) * C, z = (cz + o[1]) * C;
                if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
                const w = woods(x, z);
                if (w <= 0 || h1(cx, cz, 13) >= w * 0.65) continue;
                if (surfAt(x, z) !== 0) continue;
                const r = roadAt(x, z);
                if (r.gap < r.walk + 2.5) continue;
                const conifer = sstep(0.55, 0.75, vnoise2(x * 0.006 + 40, z * 0.006 + 2));
                const pick = h1(cx, cz, 14) < conifer ? (h1(cx, cz, 15) < 0.7 ? 'spruce' : 'pine') : (h1(cx, cz, 16) < 0.82 ? 'woodoak' : 'birch');
                push(out, x, z, SP[pick], KIND.woods, h1(cx, cz, 17), 0.9 + 0.2 * w);
            }
        }
    }

    /** The trees of the `size`-metre square at (x0, z0), inside chunk (ci, cj): a Float32Array of
     *  REC floats each. A chunk's tiles together are its trees, each once. */
    function tile(ci, cj, x0, z0, size) {
        const out = [];
        streetTrees(out, ci, cj, x0, z0, size);
        openTrees(out, x0, z0, size);
        woodTrees(out, x0, z0, size);
        return new Float32Array(out);
    }
    return { tile, ground };
}
