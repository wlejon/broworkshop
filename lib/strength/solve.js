// lib/strength/solve.js — how far the nodes go under their loads, by conjugate gradients.
//
// The steps run on the GPU (bro.kernel) in 32 bits, on what is left over; what is left over
// is worked out here in 64. A few rounds of that give what 64 bits throughout would. There
// is no matrix: a brick's forces come from its strains, place by place.

import { AT, curves, SHARE, slopes } from './grid.js';

const N1 = AT.map(curves), D1 = AT.map(slopes), WIDE = 4096, CHUNK = 256;
/** In what a brick has no material this share of the stiffness stays, so that its nodes hang on something. */
const REST = 1e-3;

/** What the bricks need for their forces: sizes, weights, stiffnesses, the held faces' blocks. */
export function system(grid, { E, nu }, holds) {
    const { cells, conn, ijk, lines: G, nodes, fill } = grid, over = new Float64Array(3 * cells), W = new Float64Array(64 * cells);
    for (let e = 0; e < cells; e++) {
        const d = [0, 1, 2].map((a) => G[a][ijk[3 * e + a] + 1] - G[a][ijk[3 * e + a]]), v = d[0] * d[1] * d[2];
        for (let a = 0; a < 3; a++) over[3 * e + a] = 1 / d[a];
        for (let q = 0; q < 64; q++) W[64 * e + q] = v * SHARE[q & 3] * SHARE[(q >> 2) & 3] * SHARE[q >> 4] * Math.max(REST, Math.min(1, fill[64 * e + q]));
    }
    const s = { grid, cells, conn, nodes, over, W, lam: E * nu / ((1 + nu) * (1 - 2 * nu)), mu: E / (2 * (1 + nu)), holds };
    s.diagonal = diagonal(s);
    return s;
}

function diagonal(s) {
    const { cells, conn, over, W, lam, mu, holds } = s, d = new Float64Array(3 * s.nodes), more = lam + mu;
    // The curves and slopes squared, by curve and place; summed one way after another.
    const S = new Float64Array(12), D = new Float64Array(12), n = new Float64Array(48), g = new Float64Array(48), nn = new Float64Array(36), gn = new Float64Array(36), ng = new Float64Array(36);
    for (let i = 0; i < 3; i++) for (let p = 0; p < 4; p++) { S[4 * i + p] = N1[p][i] ** 2; D[4 * i + p] = D1[p][i] ** 2; }
    for (let e = 0; e < cells; e++) {
        const hx = over[3 * e] ** 2, hy = over[3 * e + 1] ** 2, hz = over[3 * e + 2] ** 2;
        for (let i = 0; i < 3; i++) for (let m = 0; m < 16; m++) {
            const w = 64 * e + 4 * m, c = 4 * i, a = W[w], b = W[w + 1], u = W[w + 2], v = W[w + 3];
            n[16 * i + m] = a * S[c] + b * S[c + 1] + u * S[c + 2] + v * S[c + 3];
            g[16 * i + m] = a * D[c] + b * D[c + 1] + u * D[c + 2] + v * D[c + 3];
        }
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let t = 0; t < 4; t++) {
            let a = 0, b = 0, u = 0;
            for (let r = 0; r < 4; r++) { const k = 16 * i + 4 * t + r; a += n[k] * S[4 * j + r]; b += g[k] * S[4 * j + r]; u += n[k] * D[4 * j + r]; }
            const o = 4 * (3 * j + i) + t;
            nn[o] = a; gn[o] = b; ng[o] = u;
        }
        for (let k = 0; k < 3; k++) for (let m = 0; m < 9; m++) {
            let x = 0, y = 0, z = 0;
            for (let t = 0; t < 4; t++) { x += gn[4 * m + t] * S[4 * k + t]; y += ng[4 * m + t] * S[4 * k + t]; z += nn[4 * m + t] * D[4 * k + t]; }
            x *= hx; y *= hy; z *= hz;
            const o = 3 * conn[27 * e + 9 * k + m], all = mu * (x + y + z);
            d[o] += all + more * x;
            d[o + 1] += all + more * y;
            d[o + 2] += all + more * z;
        }
    }
    for (const [e, M] of holds) for (let c = 0; c < 3; c++) for (let a = 0; a < 27; a++) d[3 * conn[27 * e + a] + c] += M[729 * c + 28 * a];
    return d;
}

// How each of the three movements changes along x, y and z at a brick's 64 places.
const A = new Float64Array(36), Ax = new Float64Array(36), B = new Float64Array(48), Bx = new Float64Array(48), By = new Float64Array(48);
function changes(u, o, hx, hy, hz, g, c) {
    for (let m = 0; m < 9; m++) for (let p = 0; p < 4; p++) {
        const a = u[o + 9 * m], b = u[o + 9 * m + 3], d = u[o + 9 * m + 6], n = N1[p], s = D1[p];
        A[4 * m + p] = n[0] * a + n[1] * b + n[2] * d;
        Ax[4 * m + p] = s[0] * a + s[1] * b + s[2] * d;
    }
    for (let k = 0; k < 3; k++) for (let r = 0; r < 4; r++) for (let p = 0; p < 4; p++) {
        const n = N1[r], s = D1[r], i = 12 * k + p, w = 16 * k + 4 * r + p;
        B[w] = n[0] * A[i] + n[1] * A[i + 4] + n[2] * A[i + 8];
        By[w] = s[0] * A[i] + s[1] * A[i + 4] + s[2] * A[i + 8];
        Bx[w] = n[0] * Ax[i] + n[1] * Ax[i + 4] + n[2] * Ax[i + 8];
    }
    for (let t = 0; t < 4; t++) for (let m = 0; m < 16; m++) {
        const n = N1[t], s = D1[t], w = 9 * (16 * t + m) + 3 * c;
        g[w] = hx * (n[0] * Bx[m] + n[1] * Bx[m + 16] + n[2] * Bx[m + 32]);
        g[w + 1] = hy * (n[0] * By[m] + n[1] * By[m + 16] + n[2] * By[m + 32]);
        g[w + 2] = hz * (s[0] * B[m] + s[1] * B[m + 16] + s[2] * B[m + 32]);
    }
}
// The same the other way: pulls along x, y and z at the places, as forces on the nodes.
function gather(g, c, hx, hy, hz, f, o) {
    B.fill(0); Bx.fill(0); By.fill(0);
    for (let t = 0; t < 4; t++) for (let m = 0; m < 16; m++) {
        const n = N1[t], s = D1[t], w = 9 * (16 * t + m) + 3 * c, x = hx * g[w], y = hy * g[w + 1], z = hz * g[w + 2];
        for (let k = 0; k < 3; k++) { Bx[m + 16 * k] += n[k] * x; By[m + 16 * k] += n[k] * y; B[m + 16 * k] += s[k] * z; }
    }
    A.fill(0); Ax.fill(0);
    for (let k = 0; k < 3; k++) for (let r = 0; r < 4; r++) for (let p = 0; p < 4; p++) {
        const n = N1[r], s = D1[r], w = 16 * k + 4 * r + p;
        for (let j = 0; j < 3; j++) { A[12 * k + 4 * j + p] += n[j] * B[w] + s[j] * By[w]; Ax[12 * k + 4 * j + p] += n[j] * Bx[w]; }
    }
    for (let m = 0; m < 9; m++) for (let p = 0; p < 4; p++) for (let i = 0; i < 3; i++) f[o + 9 * m + 3 * i] += N1[p][i] * A[4 * m + p] + D1[p][i] * Ax[4 * m + p];
}

/** The forces that hold the nodes at u, in 64 bits. */
export function forces(s, u, out = new Float64Array(u.length)) {
    const { cells, conn, over, W, lam, mu, holds } = s, v = new Float64Array(81), f = new Float64Array(81), g = new Float64Array(576);
    out.fill(0);
    for (let e = 0; e < cells; e++) {
        for (let a = 0; a < 27; a++) { const n = 3 * conn[27 * e + a]; v[3 * a] = u[n]; v[3 * a + 1] = u[n + 1]; v[3 * a + 2] = u[n + 2]; }
        const hx = over[3 * e], hy = over[3 * e + 1], hz = over[3 * e + 2];
        for (let c = 0; c < 3; c++) changes(v, c, hx, hy, hz, g, c);
        for (let q = 0; q < 64; q++) {
            const o = 9 * q, w = W[64 * e + q], tr = lam * (g[o] + g[o + 4] + g[o + 8]), xy = w * mu * (g[o + 1] + g[o + 3]), xz = w * mu * (g[o + 2] + g[o + 6]), yz = w * mu * (g[o + 5] + g[o + 7]);
            g[o] = w * (tr + 2 * mu * g[o]);
            g[o + 4] = w * (tr + 2 * mu * g[o + 4]);
            g[o + 8] = w * (tr + 2 * mu * g[o + 8]);
            g[o + 1] = g[o + 3] = xy;
            g[o + 2] = g[o + 6] = xz;
            g[o + 5] = g[o + 7] = yz;
        }
        f.fill(0);
        for (let c = 0; c < 3; c++) gather(g, c, hx, hy, hz, f, c);
        const M = holds.get(e);
        if (M) for (let c = 0; c < 3; c++) for (let a = 0; a < 27; a++) { let t = 0; const o = 729 * c + 27 * a; for (let b = 0; b < 27; b++) t += M[o + b] * v[3 * b + c]; f[3 * a + c] += t; }
        for (let a = 0; a < 27; a++) { const n = 3 * conn[27 * e + a]; out[n] += f[3 * a]; out[n + 1] += f[3 * a + 1]; out[n + 2] += f[3 * a + 2]; }
    }
    return out;
}

/** Stress at the 64 places of every brick: xx, yy, zz, xy, yz, zx. */
export function stresses(s, u) {
    const { cells, conn, over, lam, mu } = s, out = new Float32Array(cells * 384), v = new Float64Array(81), g = new Float64Array(576);
    for (let e = 0; e < cells; e++) {
        for (let a = 0; a < 27; a++) { const n = 3 * conn[27 * e + a]; v[3 * a] = u[n]; v[3 * a + 1] = u[n + 1]; v[3 * a + 2] = u[n + 2]; }
        for (let c = 0; c < 3; c++) changes(v, c, over[3 * e], over[3 * e + 1], over[3 * e + 2], g, c);
        for (let q = 0; q < 64; q++) {
            const o = 9 * q, p = 6 * (64 * e + q), tr = lam * (g[o] + g[o + 4] + g[o + 8]);
            out[p] = tr + 2 * mu * g[o]; out[p + 1] = tr + 2 * mu * g[o + 4]; out[p + 2] = tr + 2 * mu * g[o + 8];
            out[p + 3] = mu * (g[o + 1] + g[o + 3]); out[p + 4] = mu * (g[o + 5] + g[o + 7]); out[p + 5] = mu * (g[o + 2] + g[o + 6]);
        }
    }
    return out;
}

// ── On the GPU ──────────────────────────────────────────────────────────────

const SOURCE = `
const WIDE: i32 = ${WIDE};
const CHUNK: i32 = ${CHUNK};

// The stress at one of a brick's places, by what the place stands for.
@kernel @grid(2)
fn k_stress(g: grid<2>, T: read_store<f32, 1>, CONN: read_store<i32, 1>, H: read_store<f32, 1>, W: read_store<f32, 1>, U: read_store<f32, 1>, S: write_store<f32, 1>, lam: f32, mu: f32) {
    let q = g.x();
    let e = g.y();
    var dx = vec3<f32>(0.0, 0.0, 0.0);
    var dy = vec3<f32>(0.0, 0.0, 0.0);
    var dz = vec3<f32>(0.0, 0.0, 0.0);
    for (var a: i32 = 0; a < 27; a += 1) {
        let n = CONN[e * 27 + a] * 3;
        let u = vec3<f32>(U[n], U[n + 1], U[n + 2]);
        let t = (q * 27 + a) * 3;
        dx = dx + u * T[t];
        dy = dy + u * T[t + 1];
        dz = dz + u * T[t + 2];
    }
    dx = dx * H[e * 3];
    dy = dy * H[e * 3 + 1];
    dz = dz * H[e * 3 + 2];
    let w = W[e * 64 + q];
    let tr = lam * (dx.x + dy.y + dz.z);
    let o = (e * 64 + q) * 6;
    S[o] = w * (tr + 2.0 * mu * dx.x);
    S[o + 1] = w * (tr + 2.0 * mu * dy.y);
    S[o + 2] = w * (tr + 2.0 * mu * dz.z);
    S[o + 3] = w * mu * (dx.y + dy.x);
    S[o + 4] = w * mu * (dy.z + dz.y);
    S[o + 5] = w * mu * (dx.z + dz.x);
}

// The force on a node: from the places of the up to eight bricks about it, and what holds them.
@kernel @grid(2)
fn k_force(g: grid<2>, T: read_store<f32, 1>, CONN: read_store<i32, 1>, ADJ: read_store<i32, 1>, H: read_store<f32, 1>, S: read_store<f32, 1>, HOLD: read_store<i32, 1>, M: read_store<f32, 1>, U: read_store<f32, 1>, Q: write_store<f32, 1>, nodes: i32) {
    let n = g.y() * WIDE + g.x();
    if (n >= nodes) { return; }
    var fx = 0.0;
    var fy = 0.0;
    var fz = 0.0;
    for (var s: i32 = 0; s < 8; s += 1) {
        let c = ADJ[n * 8 + s];
        if (c >= 0) {
            let e = c / 27;
            let a = c - e * 27;
            let hx = H[e * 3];
            let hy = H[e * 3 + 1];
            let hz = H[e * 3 + 2];
            for (var q: i32 = 0; q < 64; q += 1) {
                let t = (q * 27 + a) * 3;
                let o = (e * 64 + q) * 6;
                let x = T[t] * hx;
                let y = T[t + 1] * hy;
                let z = T[t + 2] * hz;
                fx = fx + S[o] * x + S[o + 3] * y + S[o + 5] * z;
                fy = fy + S[o + 3] * x + S[o + 1] * y + S[o + 4] * z;
                fz = fz + S[o + 5] * x + S[o + 4] * y + S[o + 2] * z;
            }
            let h = HOLD[e];
            if (h >= 0) {
                let m = h * 2187 + a * 27;
                for (var b: i32 = 0; b < 27; b += 1) {
                    let k = CONN[e * 27 + b] * 3;
                    fx = fx + M[m + b] * U[k];
                    fy = fy + M[m + 729 + b] * U[k + 1];
                    fz = fz + M[m + 1458 + b] * U[k + 2];
                }
            }
        }
    }
    Q[n * 3] = fx;
    Q[n * 3 + 1] = fy;
    Q[n * 3 + 2] = fz;
}

@kernel @grid(1)
fn k_dot(g: grid<1>, A: read_store<f32, 1>, B: read_store<f32, 1>, O: write_store<f32, 1>, n: i32) {
    var s = 0.0;
    for (var i: i32 = g.x() * CHUNK; i < min(n, (g.x() + 1) * CHUNK); i += 1) { s = s + A[i] * B[i]; }
    O[g.x()] = s;
}

@kernel @grid(1)
fn k_sum(g: grid<1>, A: read_store<f32, 1>, O: write_store<f32, 1>, n: i32, to: i32) {
    var s = 0.0;
    for (var i: i32 = g.x() * CHUNK; i < min(n, (g.x() + 1) * CHUNK); i += 1) { s = s + A[i]; }
    O[to + g.x()] = s;
}

// C holds: 0 what is left, 1 the way against its force, 2 what is left after the step.
@kernel @grid(2)
fn k_step(g: grid<2>, X: rw_store<f32, 1>, R: rw_store<f32, 1>, Z: write_store<f32, 1>, P: read_store<f32, 1>, Q: read_store<f32, 1>, V: read_store<f32, 1>, C: read_store<f32, 1>, n: i32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    var a = 0.0;
    if (C[1] > 0.0) { a = C[0] / C[1]; }
    X[i] = X[i] + a * P[i];
    let r = R[i] - a * Q[i];
    R[i] = r;
    Z[i] = r * V[i];
}

@kernel @grid(2)
fn k_turn(g: grid<2>, P: rw_store<f32, 1>, Z: read_store<f32, 1>, C: read_store<f32, 1>, n: i32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    var b = 0.0;
    if (C[0] > 0.0) { b = C[2] / C[0]; }
    P[i] = Z[i] + b * P[i];
}

@kernel @grid(1)
fn k_next(g: grid<1>, C: rw_store<f32, 1>) { C[0] = C[2]; }
`;
let built = null;
const module = () => (built ||= bro.kernel.compile(SOURCE, { file: 'lib/strength/solve.js' }));
const area = (n) => [WIDE, Math.ceil(n / WIDE)];

// Conjugate gradients on the GPU for one system: solve(r) gives the way to go, in 32 bits.
function onGpu(s) {
    const { cells, conn, nodes, holds } = s, n = 3 * nodes, mine = [], make = (v) => { const b = bro.kernel.createBuffer(v); mine.push(b); return b; }, k = (name) => module().kernel(name);
    const table = new Float32Array(64 * 27 * 3), adj = new Int32Array(8 * nodes).fill(-1), room = new Uint8Array(nodes), hold = new Int32Array(cells).fill(-1), blocks = new Float32Array(Math.max(1, holds.size) * 2187);
    for (let q = 0; q < 64; q++) for (let a = 0; a < 27; a++) {
        const p = q & 3, r = (q >> 2) & 3, t = q >> 4, i = a % 3, j = Math.floor(a / 3) % 3, m = Math.floor(a / 9), o = 3 * (27 * q + a);
        table[o] = D1[p][i] * N1[r][j] * N1[t][m];
        table[o + 1] = N1[p][i] * D1[r][j] * N1[t][m];
        table[o + 2] = N1[p][i] * N1[r][j] * D1[t][m];
    }
    for (let c = 0; c < conn.length; c++) adj[8 * conn[c] + room[conn[c]]++] = c;
    [...holds].forEach(([e, M], i) => { hold[e] = i; blocks.set(M, 2187 * i); });
    // Everything by the stiffness, so that the numbers stay near one another.
    const by = 1 / s.mu, scaled = (v) => Float32Array.from(v, (x) => x * by);
    const T = make(table), CONN = make(conn), ADJ = make(adj), H = make(Float32Array.from(s.over)), W = make(Float32Array.from(s.W)), HOLD = make(hold), M = make(scaled(blocks)), V = make(Float32Array.from(s.diagonal, (x) => 1 / (x * by)));
    const S = make(4 * 384 * cells), X = make(4 * n), R = make(4 * n), Z = make(4 * n), P = make(4 * n), Q = make(4 * n), C = make(16), n1 = Math.ceil(n / CHUNK), n2 = Math.ceil(n1 / CHUNK), O1 = make(4 * n1), O2 = make(4 * n2);
    if (n2 > CHUNK) throw new RangeError('strength: too many bricks for one solve; take larger ones with size');
    const dot = (A, B, to) => { k('k_dot').dispatch([n1], { A, B, O: O1, n }); k('k_sum').dispatch([n2], { A: O1, O: O2, n: n1, to: 0 }); k('k_sum').dispatch([1], { A: O2, O: C, n: n2, to }); };
    const AT_ONCE = 20, graph = bro.kernel.record(() => {
        for (let i = 0; i < AT_ONCE; i++) {
            k('k_stress').dispatch([64, cells], { T, CONN, H, W, U: P, S, lam: s.lam * by, mu: 1 });
            k('k_force').dispatch(area(nodes), { T, CONN, ADJ, H, S, HOLD, M, U: P, Q, nodes });
            dot(P, Q, 1);
            k('k_step').dispatch(area(n), { X, R, Z, P, Q, V, C, n });
            dot(R, Z, 2);
            k('k_turn').dispatch(area(n), { P, Z, C, n });
            k('k_next').dispatch([1], { C });
        }
    });
    const zero = new Float32Array(n), c = new Float32Array(4);
    return {
        solve(r, tolerance, most) {
            const z = new Float32Array(n);
            let first = 0;
            for (let i = 0; i < n; i++) { z[i] = r[i] * by / (s.diagonal[i] * by); first += r[i] * by * z[i]; }
            X.write(zero);
            R.write(scaled(r));
            Z.write(z);
            P.write(z);
            C.write(Float32Array.from([first, 0, first, 0]));
            let steps = 0;
            while (steps < most) {
                graph.run();
                steps += AT_ONCE;
                C.read(c);
                if (!(c[0] > tolerance * tolerance * first)) break;
            }
            return { x: X.read(new Float32Array(n)), steps };
        },
        done() { graph.destroy(); for (const b of mine) b.destroy(); },
    };
}
// The same here, for a machine without a GPU.
function onCpu(s) {
    const n = 3 * s.nodes, d = s.diagonal;
    return {
        solve(b, tolerance, most) {
            const x = new Float64Array(n), r = Float64Array.from(b), p = new Float64Array(n), q = new Float64Array(n);
            let rz = 0, steps = 0;
            for (let i = 0; i < n; i++) { p[i] = r[i] / d[i]; rz += r[i] * p[i]; }
            const first = rz;
            while (steps < most && rz > tolerance * tolerance * first) {
                forces(s, p, q);
                let pq = 0, next = 0;
                for (let i = 0; i < n; i++) pq += p[i] * q[i];
                const a = rz / pq;
                for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * q[i]; next += r[i] * r[i] / d[i]; }
                for (let i = 0; i < n; i++) p[i] = r[i] / d[i] + p[i] * next / rz;
                rz = next;
                steps++;
            }
            return { x, steps };
        },
        done() {},
    };
}

/**
 * The movements u for the loads f: { u, steps, residual, rounds }, `residual` what is left of
 * the loads, as a share of them.
 */
export function solve(s, f, { tolerance = 1e-8, gpu = !!bro.kernel.gpu, most = 6000 } = {}) {
    const n = f.length, u = new Float64Array(n), r = Float64Array.from(f), d = s.diagonal, size = (v) => { let t = 0; for (let i = 0; i < n; i++) t += v[i] * v[i] / d[i]; return Math.sqrt(t); };
    const whole = size(f);
    if (!(whole > 0)) return { u, steps: 0, residual: 0, rounds: 0 };
    const at = gpu ? onGpu(s) : onCpu(s), a = new Float64Array(n);
    let left = 1, steps = 0, rounds = 0;
    try {
        while (left > tolerance && rounds < 12) {
            const g = at.solve(r, gpu ? Math.max(1e-3, tolerance / left / 2) : tolerance / left / 2, most);
            for (let i = 0; i < n; i++) a[i] = u[i] + g.x[i];
            const back = forces(s, a);
            let next = 0;
            for (let i = 0; i < n; i++) { back[i] = f[i] - back[i]; }
            next = size(back) / whole;
            steps += g.steps;
            rounds++;
            // No nearer than this in 32 bits, or never to be.
            if (!(next < 0.7 * left)) { if (next < left) { u.set(a); left = next; } break; }
            u.set(a);
            r.set(back);
            left = next;
        }
    } finally { at.done(); }
    return { u, steps, residual: left, rounds };
}
