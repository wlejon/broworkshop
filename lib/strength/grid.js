// lib/strength/grid.js — a solid as bricks: a grid whose planes lie in the part's flat
// faces, each brick with 27 nodes and with how much of it, place by place, is material.
//
// A brick that the surface cuts through keeps all its nodes, and only what is inside the
// part counts in it. So there is no mesh to fail on a part, and a box, a rib or a step
// that lies along the axes is exact.

/** Gauss's four places on 0 to 1, what each stands for, and where one's share ends. */
export const AT = [0.06943184420297371, 0.33000947820757187, 0.6699905217924281, 0.9305681557970263];
export const SHARE = [0.17392742256872692, 0.32607257743127307, 0.32607257743127307, 0.17392742256872692];
const EDGE = [0, SHARE[0], 0.5, 1 - SHARE[0], 1];

/** The three curves of a side of a brick at t, and their slopes. */
export const curves = (t) => [2 * t * t - 3 * t + 1, 4 * t * (1 - t), t * (2 * t - 1)];
export const slopes = (t) => [4 * t - 3, 4 - 8 * t, 4 * t - 1];

// Lines along an axis: through what must be met, and no further apart than h between.
function lines(must, lo, hi, h) {
    const sorted = [lo, hi, ...must.filter((v) => v > lo && v < hi)].sort((a, b) => a - b), keep = [lo];
    // Two planes all but in one take one line; the surface cuts the bricks at the other.
    for (const v of sorted) if (v - keep[keep.length - 1] > 0.12 * h) keep.push(v);
    if (hi - keep[keep.length - 1] > 1e-9 * (hi - lo)) { if (keep.length > 1) keep[keep.length - 1] = hi; else keep.push(hi); }
    const out = [lo];
    for (let i = 1; i < keep.length; i++) {
        const a = keep[i - 1], b = keep[i], n = Math.max(1, Math.ceil((b - a) / h - 1e-6));
        for (let k = 1; k <= n; k++) out.push(k === n ? b : a + (b - a) * k / n);
    }
    return Float64Array.from(out);
}

/** Which stretch of the lines a place is in. */
export function stretch(g, v) {
    let a = 0, b = g.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (g[m] <= v) a = m; else b = m; }
    return a;
}

// The heights at which upright lines pass through the surface, column by column.
function crossings(mesh, X, Y) {
    const { positions: P, indices: I } = mesh, nx = X.length, count = new Uint32Array(nx * Y.length + 1), low = (g, v) => { let a = 0, b = g.length; while (a < b) { const m = (a + b) >> 1; if (g[m] < v) a = m + 1; else b = m; } return a; };
    let Z = null, S = null, next = null;
    // Counted first, then written.
    for (const write of [false, true]) {
        if (write) {
            for (let i = 0; i < count.length - 1; i++) count[i + 1] += count[i];
            Z = new Float64Array(count[count.length - 1]);
            S = new Int8Array(Z.length);
            next = count.slice();
        }
        for (let t = 0; t < I.length; t += 3) {
            const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
            const twice = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            if (twice === 0) continue;
            const j1 = low(Y, Math.max(ay, by, cy)), i0 = low(X, Math.min(ax, bx, cx)), i1 = low(X, Math.max(ax, bx, cx));
            for (let j = low(Y, Math.min(ay, by, cy)); j < j1; j++) {
                for (let i = i0; i < i1; i++) {
                    const u = side(bx, by, cx, cy, X[i], Y[j]), v = side(cx, cy, ax, ay, X[i], Y[j]), w = side(ax, ay, bx, by, X[i], Y[j]);
                    if (twice > 0 ? u < 0 || v < 0 || w < 0 : u > 0 || v > 0 || w > 0) continue;
                    const k = j * nx + i;
                    if (!write) { count[k + 1]++; continue; }
                    const s = u + v + w, at = next[k]++;
                    Z[at] = (u * az + v * bz + w * cz) / s;
                    S[at] = twice > 0 ? -1 : 1;     // the way in looks down
                }
            }
        }
    }
    return { from: count, Z, S };
}
// The same number for an edge from both of its triangles, but for its sign.
function side(ax, ay, bx, by, x, y) {
    return ax < bx || (ax === bx && ay < by) ? (bx - ax) * (y - ay) - (by - ay) * (x - ax) : -((ax - bx) * (y - by) - (ay - by) * (x - bx));
}

/**
 * Bricks no larger than h:
 *   lines [x, y, z]   the grid's planes
 *   cells             how many bricks have material, `ijk` where each is, `at` which one is at a place, or -1
 *   fill              64 shares a brick, 0 to 1, of its Gauss places that are material
 *   conn, nodes, xyz  27 nodes a brick, how many there are, and where
 */
export function gridOf(solid, h, { planes = [[], [], []], mesh = solid.mesh({ chord: h / 60 }) } = {}) {
    const { min, max } = solid.bounds, must = planes.map((p) => p.slice());
    for (const f of solid.faces((k) => k.type === 'plane')) for (let a = 0; a < 3; a++) if (Math.abs(f.normal[a]) > 1 - 1e-9) must[a].push(f.center[a]);
    const G = [0, 1, 2].map((a) => lines(must[a], min[a], max[a], h)), n = G.map((g) => g.length - 1), dense = n[0] * n[1] * n[2];
    if (dense > 3e7) throw new RangeError(`strength: bricks of ${h} mm make a grid of ${n.join(' x ')}; take larger ones with size`);
    // Sixteen upright lines to a brick each way, four for each Gauss place, a hair off centre so that they miss edges.
    const fine = (g) => { const out = []; for (let i = 0; i + 1 < g.length; i++) for (let q = 0; q < 4; q++) for (const s of [0.125, 0.375, 0.625, 0.875]) out.push(g[i] + (g[i + 1] - g[i]) * (EDGE[q] + SHARE[q] * s + 1.7e-7)); return Float64Array.from(out); };
    const X = fine(G[0]), Y = fine(G[1]), { from, Z, S } = crossings(mesh, X, Y), z = G[2];
    const at = new Int32Array(dense).fill(-1), order = [];
    // Each stretch of material on each line.
    const walk = (f) => {
        for (let j = 0; j < Y.length; j++) for (let i = 0; i < X.length; i++) {
            const k = j * X.length + i, a = from[k], b = from[k + 1];
            if (b - a < 2) continue;
            for (let p = a + 1; p < b; p++) for (let q = p; q > a && (Z[q] < Z[q - 1] || (Z[q] === Z[q - 1] && S[q] > S[q - 1])); q--) { const t = Z[q], s = S[q]; Z[q] = Z[q - 1]; S[q] = S[q - 1]; Z[q - 1] = t; S[q - 1] = s; }
            let deep = 0;
            for (let p = a; p + 1 < b; p++) { deep += S[p]; if (deep > 0 && Z[p + 1] > Z[p]) f(i, j, Z[p], Z[p + 1]); }
        }
    };
    const cell = (i, j, k) => ((k * n[1]) + (j >> 4)) * n[0] + (i >> 4);
    walk((i, j, z0, z1) => { for (let k = stretch(z, z0); k < n[2] && z[k] < z1; k++) { const c = cell(i, j, k); if (at[c] < 0) { at[c] = order.length; order.push(c); } } });
    let fill = new Float32Array(order.length * 64);
    walk((i, j, z0, z1) => {
        const q = ((i >> 2) & 3) + 4 * ((j >> 2) & 3);
        for (let k = stretch(z, z0); k < n[2] && z[k] < z1; k++) {
            const o = 64 * at[cell(i, j, k)] + q, d = z[k + 1] - z[k];
            for (let s = 0; s < 4; s++) { const lo = Math.max(z0, z[k] + d * EDGE[s]), hi = Math.min(z1, z[k] + d * EDGE[s + 1]); if (hi > lo) fill[o + 16 * s] += (hi - lo) / (d * SHARE[s]) / 16; }
        }
    });
    // Bricks with next to nothing in them are left out.
    const some = (c) => { let v = 0; for (let q = 0; q < 64; q++) v += fill[64 * c + q] * SHARE[q & 3] * SHARE[(q >> 2) & 3] * SHARE[q >> 4]; return v; };
    const kept = [];
    let volume = 0;
    order.forEach((c, i) => {
        const s = some(i), I = c % n[0], J = Math.floor(c / n[0]) % n[1], K = Math.floor(c / (n[0] * n[1]));
        if (s < 0.01) { at[c] = -1; return; }
        volume += s * (G[0][I + 1] - G[0][I]) * (G[1][J + 1] - G[1][J]) * (G[2][K + 1] - G[2][K]);
        at[c] = kept.length;
        kept.push([i, I, J, K]);
    });
    const cells = kept.length, packed = new Float32Array(cells * 64), ijk = new Int32Array(cells * 3);
    kept.forEach(([i, I, J, K], e) => { packed.set(fill.subarray(64 * i, 64 * i + 64), 64 * e); ijk[3 * e] = I; ijk[3 * e + 1] = J; ijk[3 * e + 2] = K; });
    fill = packed;
    // Nodes stand at the corners, the middles of sides and faces, and in the middle.
    const m = n.map((v) => 2 * v + 1), number = new Map(), conn = new Int32Array(cells * 27), xyz = [], half = G.map((g) => { const o = new Float64Array(2 * g.length - 1); for (let i = 0; i < o.length; i++) o[i] = i & 1 ? (g[i >> 1] + g[(i >> 1) + 1]) / 2 : g[i >> 1]; return o; });
    for (let e = 0; e < cells; e++) for (let a = 0; a < 27; a++) {
        const i = 2 * ijk[3 * e] + a % 3, j = 2 * ijk[3 * e + 1] + Math.floor(a / 3) % 3, k = 2 * ijk[3 * e + 2] + Math.floor(a / 9), id = (k * m[1] + j) * m[0] + i;
        let o = number.get(id);
        if (o === undefined) { number.set(id, o = number.size); xyz.push(half[0][i], half[1][j], half[2][k]); }
        conn[27 * e + a] = o;
    }
    if (!cells) throw new Error('strength: there is no material in the grid; take smaller bricks with size');
    return { solid, mesh, h, lines: G, n, at, cells, ijk, fill, volume, conn, nodes: number.size, xyz: Float64Array.from(xyz) };
}

/** The brick that a place belongs to, and where in it (0 to 1 each way, a little outside where the nearest one is beside it); `inward` tells which side of a plane is meant. */
export function find(grid, p, inward = null) {
    const { lines: G, n, at, h } = grid, c = [0, 1, 2].map((a) => stretch(G[a], p[a] + (inward ? inward[a] * h * 1e-6 : 0)));
    let e = at[(c[2] * n[1] + c[1]) * n[0] + c[0]];
    if (e < 0) {
        // Half a brick away at most: further off there is nothing of the part.
        let best = 0.25 * h * h, to = null;
        for (let k = Math.max(0, c[2] - 1); k <= Math.min(n[2] - 1, c[2] + 1); k++) for (let j = Math.max(0, c[1] - 1); j <= Math.min(n[1] - 1, c[1] + 1); j++) for (let i = Math.max(0, c[0] - 1); i <= Math.min(n[0] - 1, c[0] + 1); i++) {
            const f = at[(k * n[1] + j) * n[0] + i];
            if (f < 0) continue;
            const d = [i, j, k].reduce((s, v, a) => s + Math.max(0, G[a][v] - p[a], p[a] - G[a][v + 1]) ** 2, 0);
            if (d < best) { best = d; e = f; to = [i, j, k]; }
        }
        if (!to) return null;
        c.splice(0, 3, ...to);
    }
    return { e, t: c.map((v, a) => (p[a] - G[a][v]) / (G[a][v + 1] - G[a][v])) };
}

// A flat piece cut to one stretch along an axis.
function clip(poly, a, lo, hi) {
    for (const [v, k] of [[lo, 1], [hi, -1]]) {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
            const p = poly[i], q = poly[(i + 1) % poly.length], d = k * (p[a] - v), f = k * (q[a] - v);
            if (d >= 0) out.push(p);
            if ((d > 0 && f < 0) || (d < 0 && f > 0)) { const t = d / (d - f); out.push(p.map((c, m) => (m === a ? v : c + (q[m] - c) * t))); }
        }
        poly = out;
        if (poly.length < 3) return null;
    }
    return poly;
}
const SIX = [[0.445948490915965, 0.223381589678011], [0.091576213509771, 0.109951743655322]];

/**
 * Places over some faces, as far as brick by brick a quadratic squared asks for:
 * f(e, t, p, n, area, face), the brick, where in it, the place, the way out, what it stands
 * for, and the face it is on.
 */
export function overFaces(grid, faces, f) {
    const { mesh, lines: G, h } = grid, { positions: P, normals: N, indices: I, faces: F } = mesh, want = new Set(faces);
    for (let t = 0; t < F.length; t++) {
        if (!want.has(F[t])) continue;
        const v = [0, 1, 2].map((k) => { const i = 3 * I[3 * t + k]; return [P[i], P[i + 1], P[i + 2]]; }), m = [0, 1, 2].map((a) => [0, 1, 2].reduce((s, k) => s + N[3 * I[3 * t + k] + a], 0)), l = Math.hypot(...m) || 1, out = m.map((c) => c / l);
        let pieces = [v];
        for (let a = 0; a < 3; a++) pieces = pieces.flatMap((poly) => {
            const lo = Math.min(...poly.map((p) => p[a])), hi = Math.max(...poly.map((p) => p[a]));
            const i0 = stretch(G[a], lo + 1e-9 * h), i1 = stretch(G[a], hi - 1e-9 * h);
            if (i1 <= i0) return [poly];
            return Array.from({ length: i1 - i0 + 1 }, (_, k) => clip(poly, a, k ? G[a][i0 + k] : -Infinity, k === i1 - i0 ? Infinity : G[a][i0 + k + 1])).filter(Boolean);
        });
        for (const poly of pieces) for (let k = 1; k + 1 < poly.length; k++) {
            const [a, b, c] = [poly[0], poly[k], poly[k + 1]], u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]);
            const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
            if (!(area > 1e-14 * h * h)) continue;
            for (const [s, share] of SIX) for (let r = 0; r < 3; r++) {
                const x = r === 0 ? 1 - 2 * s : s, y = r === 1 ? 1 - 2 * s : s, z = 1 - x - y, p = a.map((q, i) => x * q + y * b[i] + z * c[i]), at = find(grid, p, [-out[0], -out[1], -out[2]]);
                if (at) f(at.e, at.t, p, out, area * share, F[t]);
            }
        }
    }
}

/** The 27 weights of a brick's nodes at a place in it. */
export function weights(t, out = new Float64Array(27)) {
    const x = curves(t[0]), y = curves(t[1]), z = curves(t[2]);
    for (let a = 0; a < 27; a++) out[a] = x[a % 3] * y[Math.floor(a / 3) % 3] * z[Math.floor(a / 9)];
    return out;
}

/** The surface with no side longer than `size`: { positions, normals, indices, faces }. */
export function finer(mesh, size) {
    let P = Array.from(mesh.positions), N = Array.from(mesh.normals), I = Array.from(mesh.indices), F = Array.from(mesh.faces);
    for (let round = 0; round < 12; round++) {
        const mid = new Map(), J = [], E = [], half = (a, b) => {
            const d = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
            if (d <= size) return -1;
            const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
            let m = mid.get(key);
            if (m === undefined) {
                mid.set(key, m = P.length / 3);
                const v = [0, 1, 2].map((i) => N[3 * a + i] + N[3 * b + i]), l = Math.hypot(...v) || 1;
                for (let i = 0; i < 3; i++) { P.push((P[3 * a + i] + P[3 * b + i]) / 2); N.push(v[i] / l); }
            }
            return m;
        };
        for (let t = 0; t < F.length; t++) {
            const v = [I[3 * t], I[3 * t + 1], I[3 * t + 2]], m = [half(v[0], v[1]), half(v[1], v[2]), half(v[2], v[0])], n = m.filter((k) => k >= 0).length;
            const put = (...k) => { J.push(...k); for (let i = 0; i < k.length; i += 3) E.push(F[t]); };
            if (!n) { put(...v); continue; }
            if (n === 3) { put(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue; }
            // Turned so that the first side is cut and, of two, the third is not.
            const s = n === 1 ? m.findIndex((k) => k >= 0) : (m.findIndex((k) => k < 0) + 1) % 3, [a, b, c] = [v[s], v[(s + 1) % 3], v[(s + 2) % 3]], p = m[s], q = m[(s + 1) % 3];
            if (n === 1) put(a, p, c, p, b, c); else put(p, b, q, a, p, q, a, q, c);
        }
        I = J;
        F = E;
        if (!mid.size) break;
    }
    return { positions: Float32Array.from(P), normals: Float32Array.from(N), indices: Uint32Array.from(I), faces: Uint32Array.from(F) };
}
