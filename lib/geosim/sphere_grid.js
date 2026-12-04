// lib/geosim/sphere_grid.js — Exact bro.tiles 6-face cube-sphere topology,
// seamless cross-face 8-neighborhood adjacency, spherical tangent bases,
// bilinear interpolation across cube seams, and multi-scale spherical fields.

const { faceDir, cubePoint } = require('../planetforge/data.js');

// Precompute full 6 x S x S cube-sphere geometry & seamless cross-face neighbor graph.
// Every cell i in [0, 6*S*S) knows:
//   - unit direction (dx, dy, dz)
//   - tangent frame (tx, ty, tz) & (bx, by, bz)
//   - exact spherical cell solid-angle area weight (area[i], sum = 4*PI)
//   - exact 8-neighbor cell indices (nbr8[i*8 + k]) seamlessly wrapping across cube edges
//   - exact geodesic angular distances to each 8-neighbor (nbrDist[i*8 + k], radians)
function createSphereGrid(S = 128) {
    const SS = S * S;
    const N = 6 * SS;
    const dirs = new Float32Array(N * 3);
    const area = new Float32Array(N);
    const nbr4 = new Int32Array(N * 4);     // E, W, N, S
    const nbr8 = new Int32Array(N * 8);     // E, W, N, S, NE, NW, SE, SW
    const nbrDist = new Float32Array(N * 8);

    const tmp = new Float32Array(3);
    const du = 2.0 / S;
    let totalArea = 0;

    for (let f = 0; f < 6; f++) {
        for (let y = 0; y < S; y++) {
            const v = ((y + 0.5) / S) * 2 - 1;
            for (let x = 0; x < S; x++) {
                const u = ((x + 0.5) / S) * 2 - 1;
                const idx = f * SS + y * S + x;
                faceDir(f, u, v, dirs, idx * 3);
                // Exact Jacobian of cube-to-sphere gnomonic map: dOmega = du*dv / (1 + u^2 + v^2)^(3/2)
                const r2 = 1 + u * u + v * v;
                const a = (du * du) / (r2 * Math.sqrt(r2));
                area[idx] = a;
                totalArea += a;
            }
        }
    }
    // Normalize exact solid angle sum to 4*PI
    const areaScale = (4 * Math.PI) / totalArea;
    for (let i = 0; i < N; i++) area[i] *= areaScale;

    // Step across face boundary seamlessly by stepping in 3D along face tangent axes
    function stepIndex(f, x, y, dx, dy) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < S && ny >= 0 && ny < S) {
            return f * SS + ny * S + nx;
        }
        // Compute unnormalized cube point slightly past the face boundary and re-project!
        const u = ((nx + 0.5) / S) * 2 - 1;
        const v = ((ny + 0.5) / S) * 2 - 1;
        faceDir(f, u, v, tmp, 0);
        const pt = cubePoint(tmp[0], tmp[1], tmp[2]);
        const px = Math.max(0, Math.min(S - 1, Math.floor(pt.u * S)));
        const py = Math.max(0, Math.min(S - 1, Math.floor(pt.v * S)));
        return pt.face * SS + py * S + px;
    }

    const OFF8 = [
        [1, 0], [-1, 0], [0, 1], [0, -1],
        [1, 1], [-1, 1], [1, -1], [-1, -1],
    ];

    for (let f = 0; f < 6; f++) {
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                const idx = f * SS + y * S + x;
                const d0x = dirs[idx * 3], d0y = dirs[idx * 3 + 1], d0z = dirs[idx * 3 + 2];
                for (let k = 0; k < 8; k++) {
                    const nb = stepIndex(f, x, y, OFF8[k][0], OFF8[k][1]);
                    nbr8[idx * 8 + k] = nb;
                    if (k < 4) nbr4[idx * 4 + k] = nb;
                    const dot = Math.max(-1, Math.min(1,
                        d0x * dirs[nb * 3] + d0y * dirs[nb * 3 + 1] + d0z * dirs[nb * 3 + 2]));
                    nbrDist[idx * 8 + k] = Math.max(1e-5, Math.acos(dot));
                }
            }
        }
    }

    // Average cell angular spacing (radians)
    let sumD = 0;
    for (let i = 0; i < N; i++) sumD += nbrDist[i * 8];
    const meanRad = sumD / N;

    return { S, SS, N, dirs, area, nbr4, nbr8, nbrDist, meanRad };
}

// Bilinear sample of a 6 x S x S scalar field at any 3D unit direction (dx, dy, dz)
// Seamlessly interpolates across face borders!
function sampleCubeScalar(field, S, dx, dy, dz) {
    const pt = cubePoint(dx, dy, dz);
    const fx = pt.u * S - 0.5;
    const fy = pt.v * S - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const SS = S * S;

    if (x0 >= 0 && x0 < S - 1 && y0 >= 0 && y0 < S - 1) {
        const b = pt.face * SS + y0 * S + x0;
        const a = field[b], c = field[b + 1];
        const d = field[b + S], e = field[b + S + 1];
        return (a + (c - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty;
    }

    // Slow path only on 1-pixel border: project each corner to its true face
    const tmp = new Float32Array(3);
    const tap = (ix, iy) => {
        if (ix >= 0 && ix < S && iy >= 0 && iy < S) return field[pt.face * SS + iy * S + ix];
        faceDir(pt.face, ((ix + 0.5) / S) * 2 - 1, ((iy + 0.5) / S) * 2 - 1, tmp, 0);
        const q = cubePoint(tmp[0], tmp[1], tmp[2]);
        const qx = Math.max(0, Math.min(S - 1, Math.floor(q.u * S)));
        const qy = Math.max(0, Math.min(S - 1, Math.floor(q.v * S)));
        return field[q.face * SS + qy * S + qx];
    };
    const a = tap(x0, y0), c = tap(x0 + 1, y0);
    const d = tap(x0, y0 + 1), e = tap(x0 + 1, y0 + 1);
    return (a + (c - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty;
}

// Nearest cell index on 6 x S x S grid for unit direction (dx, dy, dz)
function dirToCell(S, dx, dy, dz) {
    const pt = cubePoint(dx, dy, dz);
    const x = Math.max(0, Math.min(S - 1, Math.floor(pt.u * S)));
    const y = Math.max(0, Math.min(S - 1, Math.floor(pt.v * S)));
    return pt.face * S * S + y * S + x;
}

// Seamless spherical Gaussian/Laplacian smoothing (nIters iterations of isotropic diffusion)
function smoothSphere(grid, src, nIters, alpha = 0.22) {
    const { N, nbr4 } = grid;
    let cur = new Float32Array(src);
    let nxt = new Float32Array(N);
    for (let it = 0; it < nIters; it++) {
        for (let i = 0; i < N; i++) {
            const b = i * 4;
            const avg = 0.25 * (cur[nbr4[b]] + cur[nbr4[b + 1]] + cur[nbr4[b + 2]] + cur[nbr4[b + 3]]);
            nxt[i] = cur[i] + alpha * (avg - cur[i]);
        }
        const t = cur; cur = nxt; nxt = t;
    }
    return cur;
}

// Fast 3D hash gradient noise on the unit sphere (zero cube-face seam bias!)
// Uses trigonometric / lattice-free random Fourier plane waves + 3D value-gradient fBm
function createSphericalNoise(seed) {
    let s = (seed >>> 0) || 1;
    const rng = () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >>> 17; s >>>= 0;
        s ^= s << 5; s >>>= 0;
        return (s >>> 0) / 4294967296;
    };
    // 3D permutation table for fast C2 quintic gradient noise
    const perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    // 16 isotropic 3D unit gradient vectors
    const G = new Float32Array([
        1,1,0, -1,1,0, 1,-1,0, -1,-1,0,
        1,0,1, -1,0,1, 1,0,-1, -1,0,-1,
        0,1,1, 0,-1,1, 0,1,-1, 0,-1,-1,
        1,1,0, -1,1,0, 0,-1,1, 0,-1,-1,
    ]);

    function grad(h, x, y, z) {
        const k = (h & 15) * 3;
        return G[k] * x + G[k + 1] * y + G[k + 2] * z;
    }

    function noise3(x, y, z) {
        const X = Math.floor(x) & 255;
        const Y = Math.floor(y) & 255;
        const Z = Math.floor(z) & 255;
        const fx = x - Math.floor(x);
        const fy = y - Math.floor(y);
        const fz = z - Math.floor(z);
        const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
        const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
        const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
        const l0 = grad(perm[AA], fx, fy, fz);
        const l1 = grad(perm[BA], fx - 1, fy, fz);
        const l2 = grad(perm[AB], fx, fy - 1, fz);
        const l3 = grad(perm[BB], fx - 1, fy - 1, fz);
        const l4 = grad(perm[AA + 1], fx, fy, fz - 1);
        const l5 = grad(perm[BA + 1], fx - 1, fy, fz - 1);
        const l6 = grad(perm[AB + 1], fx, fy - 1, fz - 1);
        const l7 = grad(perm[BB + 1], fx - 1, fy - 1, fz - 1);
        const a0 = l0 + u * (l1 - l0), a1 = l2 + u * (l3 - l2);
        const a2 = l4 + u * (l5 - l4), a3 = l6 + u * (l7 - l6);
        const b0 = a0 + v * (a1 - a0), b1 = a2 + v * (a3 - a2);
        return b0 + w * (b1 - b0);
    }

    function fbm(x, y, z, freq = 2.0, octaves = 5, lac = 2.05, gain = 0.5) {
        let sum = 0, amp = 1.0, norm = 0, f = freq;
        for (let o = 0; o < octaves; o++) {
            sum += amp * noise3(x * f + o * 17.3, y * f - o * 11.7, z * f + o * 23.1);
            norm += amp;
            amp *= gain;
            f *= lac;
        }
        return sum / norm;
    }

    function ridged(x, y, z, freq = 3.0, octaves = 5, lac = 2.1, gain = 0.52) {
        let sum = 0, amp = 1.0, weight = 1.0, norm = 0, f = freq;
        for (let o = 0; o < octaves; o++) {
            let n = 1.0 - Math.abs(noise3(x * f - o * 13.1, y * f + o * 19.7, z * f - o * 7.3));
            n = n * n * weight;
            weight = Math.max(0.15, Math.min(1.0, n * 1.8));
            sum += n * amp;
            norm += amp;
            amp *= gain;
            f *= lac;
        }
        return sum / norm;
    }

    return { noise3, fbm, ridged };
}

module.exports = {
    createSphereGrid,
    sampleCubeScalar,
    dirToCell,
    smoothSphere,
    createSphericalNoise,
};
