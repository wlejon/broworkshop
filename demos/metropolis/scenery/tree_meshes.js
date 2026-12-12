// The trees' shapes, made once at load: a crown and a trunk for each form,
// in unit space, every tree an instance of them scaled to its own size
// (scenery/trees.js). Crowns come in three levels of detail, wood in two.
//
//   broad    a leafy crown in a unit sphere: lumps of leaves about its shell
//            (near: 16 lumps, mid: 8, far: one ball), shaded darker inward
//            and underneath
//   conifer  a spruce's cone, its base at y 0 and its tip at 1, radius 1 at
//            the base: whorls of drooping boughs, tiered (near: 8, mid: 4,
//            far: one cone)
//   trunk    the wood, in crown radii across and 0 (its foot) to 1 (the
//            crown's middle) up: a flared trunk of radius TRUNK_R forking
//            into four limbs (near), or a bare pole (mid; a conifer's or a
//            pine's at every distance)
//
// Vertex colours carry the shading the lumps cannot (how deep in the crown
// and how far down it a point is), each level's averaging the same
// (CROWN_SHADE, TRUNK_SHADE); each tree's own colour is its instance tint,
// which they multiply. Normals lean from each lump's own toward the crown's
// centre-out direction, so the crown lights as one form with its lumps on
// it, as a tree is seen.

/** A small deterministic generator (mulberry32). */
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** An icosphere's unit vertices and faces, `sub` times subdivided. */
function icosphere(sub) {
    const t = (1 + Math.sqrt(5)) / 2;
    let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
        .map((v) => { const l = Math.hypot(...v); return v.map((c) => c / l); });
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let s = 0; s < sub; s++) {
        const mid = new Map(), F2 = [];
        const m = (a, b) => {
            const k = a < b ? a * 65536 + b : b * 65536 + a;
            if (!mid.has(k)) {
                const v = [(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2], l = Math.hypot(...v);
                V.push(v.map((c) => c / l));
                mid.set(k, V.length - 1);
            }
            return mid.get(k);
        };
        for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); F2.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
        F = F2;
    }
    return { V, F };
}

/** Streams being built: positions, normals, colours, indices. */
function builder() {
    const P = [], N = [], C = [], I = [];
    return {
        P, N, C, I,
        vert(p, n, shade) { P.push(p[0], p[1], p[2]); const l = Math.hypot(n[0], n[1], n[2]) || 1; N.push(n[0] / l, n[1] / l, n[2] / l); C.push(shade, shade, shade, 1); return P.length / 3 - 1; },
        tri(a, b, c) { I.push(a, b, c); },
        geometry() {
            return { positions: new Float32Array(P), normals: new Float32Array(N), colors: new Float32Array(C), indices: new Uint32Array(I) };
        },
    };
}

// Value noise on the sphere's directions, for the lumps' bumps.
function bump(r, x, y, z) {
    return 0.5 * Math.sin(x * 5.1 + r * 3.0) * Math.sin(y * 4.3 + r * 1.7) * Math.sin(z * 4.7 + r * 2.3) +
           0.25 * Math.sin(x * 11.3 + y * 7.1 + r) * Math.sin(z * 9.7 - y * 5.3 + r * 0.5);
}

/** How a point of a crown (unit space, `c` the crown's centre) is shaded: less light deep in and
 *  under it. */
function crownShade(p, c, rad) {
    const dx = p[0] - c[0], dy = p[1] - c[1], dz = p[2] - c[2];
    const depth = Math.min(1, Math.hypot(dx, dy, dz) / rad);
    const below = Math.max(0, -dy / rad);
    return Math.max(0.35, (0.55 + 0.45 * depth) * (1 - 0.35 * below));
}

/** A broad crown in the unit sphere: `lumps` lumps of leaves, each an icosphere of `sub`
 *  subdivisions, about the shell and a few within. */
function broadCrown(lumps, sub, seed) {
    const R = rng(seed), B = builder(), ico = icosphere(sub);
    const centres = [];
    if (lumps === 1) centres.push([[0, 0, 0], 0.98]);
    else {
        // Spread over the shell by a golden spiral, jittered; the top fuller than the bottom.
        for (let k = 0; k < lumps; k++) {
            const y = 1 - 2 * (k + 0.5) / lumps, rr = Math.sqrt(1 - y * y), th = k * 2.39996 + R() * 0.6;
            const d = 0.5 + 0.18 * R();
            const yy = y * 0.95 + 0.05;
            centres.push([[Math.cos(th) * rr * d, yy * d, Math.sin(th) * rr * d], (lumps > 12 ? 0.36 : 0.5) + 0.12 * R()]);
        }
        // (The middle filled, so the crown is not hollow through its gaps.)
        centres.push([[0, 0.05, 0], 0.62]);
    }
    for (const [c, r] of centres) {
        const base = B.P.length / 3, seedK = R() * 10;
        for (const v of ico.V) {
            const k = 1 + (lumps === 1 ? 0.16 : 0.12) * bump(seedK, v[0], v[1], v[2]);
            const p = [c[0] + v[0] * r * k, c[1] + v[1] * r * k * 0.92, c[2] + v[2] * r * k];
            const len = Math.hypot(p[0], p[1], p[2]) || 1;
            const radial = [p[0] / len, p[1] / len, p[2] / len];
            const n = [v[0] * 0.45 + radial[0] * 0.55, v[1] * 0.45 + radial[1] * 0.55 + 0.1, v[2] * 0.45 + radial[2] * 0.55];
            B.vert(p, n, crownShade(p, [0, 0, 0], 1));
        }
        for (const [a, b, d] of ico.F) B.tri(base + a, base + b, base + d);
    }
    return B.geometry();
}

/** A spruce's cone: `tiers` whorls of boughs, each a drooping skirt of `sides` jagged tips. */
function coniferCrown(tiers, sides, seed) {
    const R = rng(seed), B = builder();
    const ring = (y, r, jag, shade, droop) => {
        const out = [];
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2 + (R() - 0.5) * 0.25;
            const rr = r * (k % 2 === 0 ? 1 : 1 - jag);
            const p = [Math.cos(a) * rr, y - (k % 2 === 0 ? droop : 0), Math.sin(a) * rr];
            out.push(B.vert(p, [Math.cos(a), 0.55, Math.sin(a)], shade));
        }
        return out;
    };
    // Tier i spans [y0, y1]: its top narrow (at the tier above's skirt), its skirt wide.
    for (let i = 0; i < tiers; i++) {
        const f0 = i / tiers, f1 = (i + 1) / tiers;
        const yb = f0 * 0.92, yt = Math.min(1, f1 * 0.92 + 0.12);
        const rb = (1 - f0) * (0.92 + 0.12 * R()), rt = (1 - f1) * 0.35;
        const top = ring(yt, rt, 0.2, 0.55 + 0.35 * f1, 0);
        const skirt = ring(yb, rb, tiers > 2 ? 0.35 : 0.12, 0.42 + 0.4 * f0, rb * 0.12);
        const under = B.vert([0, yb + (yt - yb) * 0.3, 0], [0, -1, 0], 0.3);
        for (let k = 0; k < sides; k++) {
            const k1 = (k + 1) % sides;
            B.tri(top[k], top[k1], skirt[k1]);
            B.tri(top[k], skirt[k1], skirt[k]);
            B.tri(skirt[k], skirt[k1], under);
        }
    }
    // The tip.
    const tipBase = ring(0.97, 0.06, 0, 0.9, 0), tip = B.vert([0, 1.04, 0], [0, 1, 0], 1);
    for (let k = 0; k < sides; k++) B.tri(tipBase[k], tip, tipBase[(k + 1) % sides]);
    return B.geometry();
}

/** A tube of `sides` sides through `rings` ([[x, y, z, radius], ...]), shaded darker low. */
function tube(B, rings, sides) {
    const idx = rings.map(([x, y, z, r], q) => {
        // (Each ring square to its stretch of the tube.)
        const n = rings[Math.min(q + 1, rings.length - 1)], p = rings[Math.max(q - 1, 0)];
        let ax = n[0] - p[0], ay = n[1] - p[1], az = n[2] - p[2];
        const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
        // Two directions across the axis.
        let ux = 1, uy = 0, uz = 0;
        if (Math.abs(ax) > 0.9) { ux = 0; uz = 1; }
        const d = ux * ax + uy * ay + uz * az;
        ux -= d * ax; uy -= d * ay; uz -= d * az;
        const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
        const vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
        const out = [];
        for (let k = 0; k <= sides; k++) {
            const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
            const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
            out.push(B.vert([x + nx * r, y + ny * r, z + nz * r], [nx, ny + 0.1, nz], 0.6 + 0.4 * Math.min(1, y * 4)));
        }
        return out;
    });
    for (let q = 0; q + 1 < idx.length; q++) {
        for (let k = 0; k < sides; k++) {
            const a = idx[q][k], b = idx[q][k + 1], c = idx[q + 1][k], d = idx[q + 1][k + 1];
            B.tri(a, c, b); B.tri(b, c, d);
        }
    }
}

/** The wood, in the crown's measure: x and z in crown radii, y 0 at the foot to 1 at the crown's
 *  middle. A trunk TRUNK_R across a radius, flared at the foot; with `limbs`, it forks at
 *  `fork` into that many limbs reaching up and out through the crown. */
export const TRUNK_R = 0.075;
function wood(sides, limbs, fork, seed) {
    const R = rng(seed), B = builder(), r = TRUNK_R;
    const lean = limbs ? [0.02, 0, 0.015] : [0, 0, 0];
    tube(B, [[0, -0.02, 0, r * 1.5], [0, 0.03, 0, r * 1.1], [lean[0] * 0.5, fork * 0.5, lean[2] * 0.5, r * 0.95],
        [lean[0], limbs ? fork : 1.02, lean[2], limbs ? r * 0.8 : r * 0.55]], sides);
    for (let k = 0; k < limbs; k++) {
        const a = (k / limbs) * Math.PI * 2 + R() * 0.8, out = 0.45 + 0.2 * R(), up = 0.85 + 0.35 * R();
        const ca = Math.cos(a), sa = Math.sin(a);
        tube(B, [[lean[0], fork - 0.02, lean[2], r * 0.6], [ca * out * 0.45, fork + (up - fork) * 0.5, sa * out * 0.45, r * 0.42],
            [ca * out, up, sa * out, r * 0.16]], Math.max(3, sides - 2));
    }
    return B.geometry();
}

/** The forms' levels of detail: { broad, conifer, trunk }, each [near, mid, far] geometries
 *  (trunk: [near, mid]). */
export function treeForms() {
    return {
        broad: [broadCrown(16, 1, 7), broadCrown(8, 0, 11), broadCrown(1, 1, 3)].map((g) => shaded(g, CROWN_SHADE)),
        conifer: [coniferCrown(8, 14, 5), coniferCrown(4, 10, 9), coniferCrown(1, 8, 13)].map((g) => shaded(g, CROWN_SHADE)),
        trunk: [wood(7, 4, 0.55, 21), wood(4, 0, 0, 23)].map((g) => shaded(g, TRUNK_SHADE)),
    };
}

/** The mean shade of every level's vertex colours (area-weighted): a coarser level is no
 *  lighter or darker on the whole than a finer one. */
export const CROWN_SHADE = 0.74, TRUNK_SHADE = 0.8;
function shaded(g, mean) {
    const P = g.positions, C = g.colors, I = g.indices;
    let sum = 0, area = 0;
    for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        sum += ar * (C[I[t] * 4] + C[I[t + 1] * 4] + C[I[t + 2] * 4]) / 3;
        area += ar;
    }
    const k = mean / (sum / area);
    for (let i = 0; i < C.length; i += 4) { C[i] *= k; C[i + 1] *= k; C[i + 2] *= k; }
    return g;
}

/** Triangles in a geometry. */
export const triCount = (g) => g.indices.length / 3;
