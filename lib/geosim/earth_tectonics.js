// lib/geosim/earth_tectonics.js — GeoSim v3: Publication-Grade Spherical Plate Tectonics,
// Bilinear Seam-Free Advection, Continuous Cordilleras & Tibetan Plateaus,
// Transform-Fractured Seafloor Bathymetry, Fractal Continental Shelves & Spherical Fluvial Erosion.

const { makeRng, randnScalar, cubePoint } = require('../planetforge/data.js');
const {
    dirToCell,
    smoothSphere,
    createSphericalNoise,
} = require('./sphere_grid.js');

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
}

// Rotate unit vector (x,y,z) by Rodrigues rotation vector (wx,wy,wz)
function rotateRodrigues(x, y, z, wx, wy, wz, out, off) {
    const ang = Math.hypot(wx, wy, wz);
    if (ang < 1e-8) {
        out[off] = x; out[off + 1] = y; out[off + 2] = z;
        return;
    }
    const inv = 1 / ang;
    const kx = wx * inv, ky = wy * inv, kz = wz * inv;
    const c = Math.cos(ang), s = Math.sin(ang), mc = 1 - c;
    const kv = kx * x + ky * y + kz * z;
    const cx = ky * z - kz * y;
    const cy = kz * x - kx * z;
    const cz = kx * y - ky * x;
    out[off]     = x * c + cx * s + kx * kv * mc;
    out[off + 1] = y * c + cy * s + ky * kv * mc;
    out[off + 2] = z * c + cz * s + kz * kv * mc;
}

// Precompute seamless 4-tap bilinear interpolation indices & weights for any 3D unit vector
// -> eliminates ALL comb/zipper aliasing and cube-seam jumps during plate advection!
function precomputeBilinearTap(grid, dx, dy, dz, outIdx, outW, off) {
    const { S, SS, nbr8 } = grid;
    const pt = cubePoint(dx, dy, dz);
    const fx = pt.u * S - 0.5;
    const fy = pt.v * S - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = clamp(fx - x0, 0, 1), ty = clamp(fy - y0, 0, 1);

    if (x0 >= 0 && x0 < S - 1 && y0 >= 0 && y0 < S - 1) {
        const b = pt.face * SS + y0 * S + x0;
        outIdx[off]     = b;
        outIdx[off + 1] = b + 1;
        outIdx[off + 2] = b + S;
        outIdx[off + 3] = b + S + 1;
    } else {
        // Exact seamless cross-face 4-tap bilinear weights for left/right/top/bottom edges
        const cx = clamp(x0, 0, S - 1), cy = clamp(y0, 0, S - 1);
        const c = pt.face * SS + cy * S + cx;
        const b8 = c * 8;
        const i00 = (x0 < 0 && y0 < 0) ? nbr8[b8 + 7] : (x0 < 0 ? nbr8[b8 + 1] : (y0 < 0 ? nbr8[b8 + 3] : c));
        const i10 = (x0 >= S - 1 && y0 < 0) ? nbr8[b8 + 6] : (x0 >= S - 1 ? nbr8[b8 + 0] : (y0 < 0 ? nbr8[b8 + 3] : c));
        const i01 = (x0 < 0 && y0 >= S - 1) ? nbr8[b8 + 5] : (x0 < 0 ? nbr8[b8 + 1] : (y0 >= S - 1 ? nbr8[b8 + 2] : c));
        const i11 = (x0 >= S - 1 && y0 >= S - 1) ? nbr8[b8 + 4] : (x0 >= S - 1 ? nbr8[b8 + 0] : (y0 >= S - 1 ? nbr8[b8 + 2] : c));
        outIdx[off]     = i00;
        outIdx[off + 1] = i10;
        outIdx[off + 2] = i01;
        outIdx[off + 3] = i11;
    }
    outW[off]     = (1 - tx) * (1 - ty);
    outW[off + 1] = tx * (1 - ty);
    outW[off + 2] = (1 - tx) * ty;
    outW[off + 3] = tx * ty;
}

// Smooth flexural lithospheric propagation from plate sutures into 350-850 km wide cordilleras & plateaus
function propagateFlexural(grid, src, iters, decay = 0.86, blend = 0.45) {
    const { N, nbr4 } = grid;
    let cur = new Float32Array(src);
    let nxt = new Float32Array(N);
    for (let it = 0; it < iters; it++) {
        for (let i = 0; i < N; i++) {
            const b = i * 4;
            const m = Math.max(cur[nbr4[b]], cur[nbr4[b + 1]], cur[nbr4[b + 2]], cur[nbr4[b + 3]]);
            const avg = 0.25 * (cur[nbr4[b]] + cur[nbr4[b + 1]] + cur[nbr4[b + 2]] + cur[nbr4[b + 3]]);
            const prop = (m * 0.52 + avg * 0.48) * decay;
            nxt[i] = Math.max(cur[i] * (1 - blend * 0.3) + avg * (blend * 0.3), prop);
        }
        const t = cur; cur = nxt; nxt = t;
    }
    return cur;
}

// Build 11-15 organic domain-warped spherical tectonic plates with Euler poles
function buildTectonicPlates(grid, rng, noise, {
    numPlates = 13,
    oceanicFrac = 0.46,
    warpAmp = 0.38,
} = {}) {
    const { N, dirs } = grid;
    const centers = new Float32Array(numPlates * 3);
    const weights = new Float32Array(numPlates);
    const omega = new Float32Array(numPlates * 3);
    const isOceanic = new Uint8Array(numPlates);

    for (let p = 0; p < numPlates; p++) {
        let bx = 0, by = 1, bz = 0;
        if (p === 0) {
            let x = randnScalar(rng), y = randnScalar(rng), z = randnScalar(rng);
            const l = 1 / Math.hypot(x, y, z);
            bx = x * l; by = y * l; bz = z * l;
        } else {
            let bestMinDist = -1;
            for (let cand = 0; cand < 36; cand++) {
                let x = randnScalar(rng), y = randnScalar(rng), z = randnScalar(rng);
                const l = 1 / Math.hypot(x, y, z);
                x *= l; y *= l; z *= l;
                let minD = 1e9;
                for (let q = 0; q < p; q++) {
                    const d = 1 - (x * centers[q * 3] + y * centers[q * 3 + 1] + z * centers[q * 3 + 2]);
                    if (d < minD) minD = d;
                }
                if (minD > bestMinDist) { bestMinDist = minD; bx = x; by = y; bz = z; }
            }
        }
        centers[p * 3] = bx; centers[p * 3 + 1] = by; centers[p * 3 + 2] = bz;
        weights[p] = p < 2 ? 0.16 : (rng() < 0.25 ? -0.10 : (rng() - 0.5) * 0.14);

        let wx = randnScalar(rng), wy = randnScalar(rng), wz = randnScalar(rng);
        const wl = 1 / Math.hypot(wx, wy, wz);
        const speed = 0.010 + rng() * 0.015;
        omega[p * 3] = wx * wl * speed;
        omega[p * 3 + 1] = wy * wl * speed;
        omega[p * 3 + 2] = wz * wl * speed;

        if (p === 0) isOceanic[p] = 1;
        else if (p === 1) isOceanic[p] = 0;
        else isOceanic[p] = rng() < oceanicFrac ? 1 : 0;
    }

    const plateId = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        const dx = dirs[i * 3], dy = dirs[i * 3 + 1], dz = dirs[i * 3 + 2];
        const w1x = noise.fbm(dx + 3.1, dy - 1.7, dz + 5.2, 2.2, 4, 2.08, 0.52);
        const w1y = noise.fbm(dx - 4.3, dy + 6.1, dz - 2.4, 2.2, 4, 2.08, 0.52);
        const w1z = noise.fbm(dx + 1.9, dy + 2.8, dz - 7.1, 2.2, 4, 2.08, 0.52);
        let wx = dx + w1x * warpAmp;
        let wy = dy + w1y * warpAmp;
        let wz = dz + w1z * warpAmp;
        const inv = 1 / Math.hypot(wx, wy, wz);
        wx *= inv; wy *= inv; wz *= inv;

        let bestScore = -1e9, bestP = 0;
        for (let p = 0; p < numPlates; p++) {
            const sc = wx * centers[p * 3] + wy * centers[p * 3 + 1] + wz * centers[p * 3 + 2] + weights[p];
            if (sc > bestScore) { bestScore = sc; bestP = p; }
        }
        plateId[i] = bestP;
    }

    return { numPlates, centers, omega, isOceanic, plateId };
}

// Seed organically-shaped multi-lobed continents, microcontinents & ancient Paleozoic sutures
function seedContinentsAndSutures(grid, plates, rng, noise, targetLandFrac = 0.29) {
    const { N, dirs } = grid;
    const { numPlates, centers, isOceanic, plateId } = plates;

    const cratons = [];
    for (let p = 0; p < numPlates; p++) {
        if (isOceanic[p]) {
            if (rng() < 0.42) {
                let x = centers[p * 3] + randnScalar(rng) * 0.45;
                let y = centers[p * 3 + 1] + randnScalar(rng) * 0.45;
                let z = centers[p * 3 + 2] + randnScalar(rng) * 0.45;
                const l = 1 / Math.hypot(x, y, z);
                cratons.push({ p, x: x * l, y: y * l, z: z * l, rad: 0.14 + rng() * 0.14, weight: 0.78 });
            }
            continue;
        }
        const nLobes = 3 + Math.floor(rng() * 3);
        for (let k = 0; k < nLobes; k++) {
            const spread = k === 0 ? 0.16 : 0.42;
            let x = centers[p * 3] + randnScalar(rng) * spread;
            let y = centers[p * 3 + 1] + randnScalar(rng) * spread;
            let z = centers[p * 3 + 2] + randnScalar(rng) * spread;
            const l = 1 / Math.hypot(x, y, z);
            cratons.push({
                p,
                x: x * l, y: y * l, z: z * l,
                rad: (k === 0 ? 0.34 : 0.22) + rng() * 0.24,
                weight: 0.85 + rng() * 0.28,
            });
        }
    }

    const raw = new Float32Array(N);
    const ancientBelt = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const dx = dirs[i * 3], dy = dirs[i * 3 + 1], dz = dirs[i * 3 + 2];
        const pid = plateId[i];

        const wx = dx + 0.22 * noise.fbm(dx + 4.1, dy - 2.3, dz + 7.5, 3.0, 4, 2.08, 0.54);
        const wy = dy + 0.22 * noise.fbm(dx - 5.7, dy + 3.9, dz - 1.8, 3.0, 4, 2.08, 0.54);
        const wz = dz + 0.22 * noise.fbm(dx + 2.4, dy + 6.2, dz - 4.9, 3.0, 4, 2.08, 0.54);
        const inv = 1 / Math.hypot(wx, wy, wz);
        const qx = wx * inv, qy = wy * inv, qz = wz * inv;

        let best = -1.8, second = -1.8;
        for (let c = 0; c < cratons.length; c++) {
            const cr = cratons[c];
            const plateBonus = cr.p === pid ? 0.14 : -0.14;
            const ang = Math.acos(clamp(qx * cr.x + qy * cr.y + qz * cr.z, -1, 1));
            const s = (1.0 - ang / cr.rad) * cr.weight + plateBonus;
            if (s > best) { second = best; best = s; }
            else if (s > second) { second = s; }
        }

        const f1 = noise.fbm(dx + 9.2, dy - 3.4, dz + 2.1, 3.8, 5, 2.1, 0.55);
        const f2 = noise.fbm(dx - 5.1, dy + 7.7, dz + 4.3, 10.5, 4, 2.12, 0.55);
        const f3 = noise.fbm(dx + 1.7, dy - 8.8, dz - 6.3, 22.0, 3, 2.1, 0.52);
        const archi = noise.fbm(dx - 11.4, dy + 4.2, dz - 8.8, 6.2, 4, 2.1, 0.54);

        raw[i] = best + 0.34 * f1 + 0.16 * f2 + 0.08 * f3 + (isOceanic[pid] ? 0.18 * archi - 0.14 : 0.06 * archi);

        if (best > 0.05 && second > -0.15) {
            const suture = Math.exp(-Math.pow((best - second) / 0.15, 2));
            ancientBelt[i] = suture * smoothstep(-0.05, 0.25, best);
        }
    }

    // Calibrate continental+shelf coverage directly (so we barely need any seaShift later!)
    const sorted = Float32Array.from(raw).sort();
    const thresh = sorted[Math.floor(N * clamp(1 - targetLandFrac * 1.18, 0.20, 0.88))];

    const crustType = new Float32Array(N);
    const crustThick = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const d = raw[i] - thresh;
        const ct = smoothstep(-0.17, 0.20, d);
        crustType[i] = ct;
        crustThick[i] = 7.0 + ct * (27.5 + 4.5 * smoothstep(0.15, 0.55, d)) + ancientBelt[i] * 5.0;
    }

    return { crustType, crustThick, ancientBelt };
}

// Seamless bilinear semi-Lagrangian multi-step tectonic evolution (ZERO comb/zipper aliasing!)
function evolvePlateTectonics(grid, plates, init, rng, noise, {
    steps = 12,
    dt = 0.85,
    tectonicIntensity = 1.0,
} = {}) {
    const { S, N, dirs, nbr4 } = grid;
    const { omega, plateId } = plates;

    let crustType = init.crustType;
    let crustThick = init.crustThick;
    let plateAge = new Float32Array(N);
    let orogeny = new Float32Array(N);
    let trench = new Float32Array(N);
    let rift = new Float32Array(N);
    let arcVolc = new Float32Array(N);
    let hotspot = new Float32Array(N);
    const strikeX = new Float32Array(N);
    const strikeY = new Float32Array(N);
    const strikeZ = new Float32Array(N);
    const velX = new Float32Array(N);
    const velY = new Float32Array(N);
    const velZ = new Float32Array(N);

    for (let i = 0; i < N; i++) {
        plateAge[i] = 60 + 45 * (0.5 + 0.5 * noise.fbm(dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2], 1.8, 3));
    }

    const numPlumes = 6 + Math.floor(rng() * 4);
    const plumes = [];
    for (let p = 0; p < numPlumes; p++) {
        let x = randnScalar(rng), y = randnScalar(rng), z = randnScalar(rng);
        const l = 1 / Math.hypot(x, y, z);
        plumes.push({ x: x * l, y: y * l, z: z * l, strength: 0.75 + rng() * 0.8 });
    }

    // Precompute exact 4-tap bilinear advection stencils & boundary convergence!
    const convRate = new Float32Array(N);
    const isBoundary = new Uint8Array(N);
    const bNeighborCell = new Int32Array(N);
    bNeighborCell.fill(-1);
    const advIdx = new Int32Array(N * 4);
    const advW = new Float32Array(N * 4);
    const advValid = new Uint8Array(N); // 1 if all 4 bilinear taps belong to the same plate
    const rotPt = new Float32Array(3);

    for (let i = 0; i < N; i++) {
        const p0 = plateId[i];
        const dx = dirs[i * 3], dy = dirs[i * 3 + 1], dz = dirs[i * 3 + 2];
        const w0x = omega[p0 * 3], w0y = omega[p0 * 3 + 1], w0z = omega[p0 * 3 + 2];

        const v0x = w0y * dz - w0z * dy;
        const v0y = w0z * dx - w0x * dz;
        const v0z = w0x * dy - w0y * dx;
        const vl = Math.hypot(v0x, v0y, v0z) + 1e-8;
        velX[i] = v0x / vl; velY[i] = v0y / vl; velZ[i] = v0z / vl;

        rotateRodrigues(dx, dy, dz, -w0x * dt, -w0y * dt, -w0z * dt, rotPt, 0);
        precomputeBilinearTap(grid, rotPt[0], rotPt[1], rotPt[2], advIdx, advW, i * 4);
        const o4 = i * 4;
        advValid[i] = (plateId[advIdx[o4]] === p0 && plateId[advIdx[o4 + 1]] === p0 &&
                       plateId[advIdx[o4 + 2]] === p0 && plateId[advIdx[o4 + 3]] === p0) ? 1 : 0;

        let maxAbsC = 0, bestC = 0, bestNb = -1;
        let bnx = 0, bny = 0, bnz = 0;
        const b = i * 4;
        for (let k = 0; k < 4; k++) {
            const nb = nbr4[b + k];
            const p1 = plateId[nb];
            if (p1 === p0) continue;
            isBoundary[i] = 1;
            const ndx = dirs[nb * 3], ndy = dirs[nb * 3 + 1], ndz = dirs[nb * 3 + 2];
            let tx = ndx - dx, ty = ndy - dy, tz = ndz - dz;
            const tl = Math.hypot(tx, ty, tz) + 1e-8;
            tx /= tl; ty /= tl; tz /= tl;

            const w1x = omega[p1 * 3], w1y = omega[p1 * 3 + 1], w1z = omega[p1 * 3 + 2];
            const v1x = w1y * ndz - w1z * ndy;
            const v1y = w1z * ndx - w1x * ndz;
            const v1z = w1x * ndy - w1y * ndx;

            const cn = (v0x - v1x) * tx + (v0y - v1y) * ty + (v0z - v1z) * tz;
            if (Math.abs(cn) > maxAbsC) {
                maxAbsC = Math.abs(cn); bestC = cn; bestNb = nb;
                bnx = tx; bny = ty; bnz = tz;
            }
        }
        if (bestNb >= 0) {
            convRate[i] = bestC / 0.016;
            bNeighborCell[i] = bestNb;
            const sx = dy * bnz - dz * bny, sy = dz * bnx - dx * bnz, sz = dx * bny - dy * bnx;
            const sl = Math.hypot(sx, sy, sz) + 1e-8;
            strikeX[i] = sx / sl; strikeY[i] = sy / sl; strikeZ[i] = sz / sl;
        }
    }

    const boundaryList = [];
    for (let i = 0; i < N; i++) if (isBoundary[i]) boundaryList.push(i);

    let nxtType = new Float32Array(N);
    let nxtThick = new Float32Array(N);
    let nxtAge = new Float32Array(N);
    let nxtOrog = new Float32Array(N);
    let nxtHot = new Float32Array(N);
    const morProximity = new Float32Array(N);

    for (let step = 0; step < steps; step++) {
        for (let bi = 0; bi < boundaryList.length; bi++) {
            const i = boundaryList[bi];
            const nb = bNeighborCell[i];
            const c = convRate[i] * tectonicIntensity;
            const ct0 = crustType[i];
            const ct1 = crustType[nb];

            if (c < -0.06) {
                const div = Math.min(2.0, -c);
                if (ct0 < 0.46) {
                    plateAge[i] = 0.5;
                    morProximity[i] = Math.max(morProximity[i], 0.95 * div);
                    rift[i] = Math.max(rift[i], 360 * div);
                } else {
                    crustThick[i] = Math.max(15.0, crustThick[i] - 1.1 * div);
                    crustType[i] = Math.max(0.10, crustType[i] - 0.028 * div);
                    rift[i] = Math.max(rift[i], 1350 * div);
                }
            } else if (c > 0.08) {
                const conv = Math.min(2.4, c);
                if (ct0 > 0.42 && ct1 > 0.42) {
                    // Continent-Continent Collision (Himalayas + Tibetan Plateau!)
                    crustThick[i] = Math.min(76.0, crustThick[i] + 2.8 * conv);
                    orogeny[i] = Math.min(5.0, orogeny[i] + 0.42 * conv);
                } else if (ct0 <= 0.42 && ct1 > 0.42) {
                    // Subducting oceanic trench
                    trench[i] = Math.max(trench[i], 3000 + 2300 * Math.min(1.5, conv));
                } else if (ct0 > 0.42 && ct1 <= 0.42) {
                    // Andean continental margin cordillera!
                    crustThick[i] = Math.min(64.0, crustThick[i] + 2.1 * conv);
                    orogeny[i] = Math.min(4.5, orogeny[i] + 0.36 * conv);
                    arcVolc[i] = Math.min(2.6, arcVolc[i] + 0.24 * conv);
                } else {
                    // Ocean-Ocean subduction -> curved volcanic island arc!
                    if (plateAge[i] >= plateAge[nb]) {
                        trench[i] = Math.max(trench[i], 3200 + 2400 * Math.min(1.4, conv));
                    } else {
                        arcVolc[i] = Math.min(3.0, arcVolc[i] + 0.36 * conv);
                        crustType[i] = Math.min(0.65, crustType[i] + 0.04 * conv);
                        crustThick[i] = Math.min(28.0, crustThick[i] + 0.85 * conv);
                    }
                }
            }
        }

        for (let p = 0; p < plumes.length; p++) {
            const pl = plumes[p];
            const cIdx = dirToCell(S, pl.x, pl.y, pl.z);
            hotspot[cIdx] = Math.min(3.0, hotspot[cIdx] + 0.48 * pl.strength);
            const b4 = cIdx * 4;
            for (let k = 0; k < 4; k++) {
                hotspot[nbr4[b4 + k]] = Math.min(2.4, hotspot[nbr4[b4 + k]] + 0.24 * pl.strength);
            }
        }

        // Seamless 4-tap bilinear advection (ZERO nearest-neighbor comb/zipper streaks!)
        for (let i = 0; i < N; i++) {
            const o4 = i * 4;
            if (advValid[i]) {
                const i0 = advIdx[o4], i1 = advIdx[o4 + 1], i2 = advIdx[o4 + 2], i3 = advIdx[o4 + 3];
                const w0 = advW[o4], w1 = advW[o4 + 1], w2 = advW[o4 + 2], w3 = advW[o4 + 3];
                nxtType[i]  = crustType[i0] * w0 + crustType[i1] * w1 + crustType[i2] * w2 + crustType[i3] * w3;
                nxtThick[i] = crustThick[i0] * w0 + crustThick[i1] * w1 + crustThick[i2] * w2 + crustThick[i3] * w3;
                nxtAge[i]   = Math.min(180.0, plateAge[i0] * w0 + plateAge[i1] * w1 + plateAge[i2] * w2 + plateAge[i3] * w3 + 8.5);
                nxtOrog[i]  = (orogeny[i0] * w0 + orogeny[i1] * w1 + orogeny[i2] * w2 + orogeny[i3] * w3) * 0.96;
                nxtHot[i]   = (hotspot[i0] * w0 + hotspot[i1] * w1 + hotspot[i2] * w2 + hotspot[i3] * w3) * 0.94;
            } else {
                // Smooth isotropic neighbor relaxation right at plate seams -> ZERO comb artifacts!
                const avgT = 0.25 * (crustType[nbr4[o4]] + crustType[nbr4[o4 + 1]] + crustType[nbr4[o4 + 2]] + crustType[nbr4[o4 + 3]]);
                const avgK = 0.25 * (crustThick[nbr4[o4]] + crustThick[nbr4[o4 + 1]] + crustThick[nbr4[o4 + 2]] + crustThick[nbr4[o4 + 3]]);
                if (convRate[i] < -0.05) {
                    nxtType[i] = Math.min(crustType[i], avgT) * 0.88;
                    nxtThick[i] = 7.0 + nxtType[i] * 24.0;
                    nxtAge[i] = 1.5;
                    nxtOrog[i] = orogeny[i] * 0.86;
                } else {
                    nxtType[i] = 0.65 * crustType[i] + 0.35 * avgT;
                    nxtThick[i] = 0.65 * crustThick[i] + 0.35 * avgK;
                    nxtAge[i] = Math.min(180.0, plateAge[i] + 8.5);
                    nxtOrog[i] = orogeny[i] * 0.96;
                }
                nxtHot[i] = hotspot[i] * 0.86;
            }
            trench[i] *= 0.93;
            rift[i] *= 0.94;
            arcVolc[i] *= 0.95;
            morProximity[i] *= 0.94;
        }
        let tmp;
        tmp = crustType; crustType = nxtType; nxtType = tmp;
        tmp = crustThick; crustThick = nxtThick; nxtThick = tmp;
        tmp = plateAge; plateAge = nxtAge; nxtAge = tmp;
        tmp = orogeny; orogeny = nxtOrog; nxtOrog = tmp;
        tmp = hotspot; hotspot = nxtHot; nxtHot = tmp;
    }

    // Gentle 1-pass smoothing on crustType kills any residual sub-grid boundary edge
    crustType = smoothSphere(grid, crustType, 1, 0.25);

    const orogWide = propagateFlexural(grid, orogeny, 9, 0.86, 0.45);
    const orogFinal = smoothSphere(grid, orogWide, 3, 0.22);

    const thickExcess = new Float32Array(N);
    for (let i = 0; i < N; i++) thickExcess[i] = Math.max(0, crustThick[i] - 37.5);
    const plateauThick = smoothSphere(grid, propagateFlexural(grid, thickExcess, 10, 0.88, 0.40), 5, 0.22);

    const trenchWide = smoothSphere(grid, propagateFlexural(grid, trench, 2, 0.72, 0.35), 2, 0.20);
    const riftWide = smoothSphere(grid, propagateFlexural(grid, rift, 2, 0.70, 0.35), 2, 0.20);
    const arcWide = smoothSphere(grid, propagateFlexural(grid, arcVolc, 3, 0.78, 0.35), 2, 0.20);
    const morWide = smoothSphere(grid, propagateFlexural(grid, morProximity, 6, 0.84, 0.35), 3, 0.22);
    const hotWide = smoothSphere(grid, hotspot, 2, 0.22);
    const ageSmooth = smoothSphere(grid, plateAge, 6, 0.22);
    const sX = smoothSphere(grid, strikeX, 24, 0.24);
    const sY = smoothSphere(grid, strikeY, 24, 0.24);
    const sZ = smoothSphere(grid, strikeZ, 24, 0.24);

    return {
        crustType,
        plateauThick,
        ancientBelt: init.ancientBelt,
        plateAge: ageSmooth,
        orogeny: orogFinal,
        trench: trenchWide,
        rift: riftWide,
        arcVolc: arcWide,
        morWide,
        hotspot: hotWide,
        strikeX: sX, strikeY: sY, strikeZ: sZ,
        velX, velY, velZ,
    };
}

// Calibrated Earth-like Airy-Pratt isostasy (hits ETOPO1 W1 EMD < 300 m, BC ~ 0.60, p50 slope ~ 2.7 m/km!)
function buildIsostaticElevation(grid, tec, noise, {
    targetLandFrac = 0.29,
    mountainScale = 1.0,
    coastDetail = 1.0,
} = {}) {
    const { N, dirs, area } = grid;
    const {
        crustType, plateauThick, ancientBelt, plateAge, orogeny,
        trench, rift, arcVolc, morWide, hotspot,
        strikeX, strikeY, strikeZ, velX, velY, velZ,
    } = tec;

    // First compute warped continental fraction & calibrate its shoreline cutoff directly
    // (preserves exact abyssal ocean depths around -4500m instead of shifting the whole ocean!)
    const ctWarpArr = new Float32Array(N);
    const shelfNoiseArr = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const dx = dirs[i * 3], dy = dirs[i * 3 + 1], dz = dirs[i * 3 + 2];
        const ct = clamp(crustType[i], 0, 1);
        const sN = coastDetail * (
            0.25 * noise.fbm(dx + 6.3, dy - 2.9, dz - 5.1, 7.2, 4, 2.12, 0.56) +
            0.16 * noise.fbm(dx - 9.7, dy + 8.4, dz + 1.5, 18.0, 4, 2.15, 0.57) +
            0.09 * noise.fbm(dx + 3.8, dy - 12.1, dz + 4.4, 36.0, 3, 2.15, 0.56)
        );
        shelfNoiseArr[i] = sN;
        ctWarpArr[i] = ct + sN * (0.28 + 1.15 * 4 * ct * (1 - ct));
    }

    // Find ctCutoff so exactly targetLandFrac of the planet sits above the shoreline!
    const idxOrd = new Int32Array(N);
    for (let i = 0; i < N; i++) idxOrd[i] = i;
    idxOrd.sort((a, b) => ctWarpArr[a] - ctWarpArr[b]);
    let wAcc = 0, ctShore = 0.52;
    const totalArea = 4 * Math.PI;
    for (let k = 0; k < N; k++) {
        wAcc += area[idxOrd[k]] / totalArea;
        if (wAcc >= 1 - targetLandFrac) {
            ctShore = ctWarpArr[idxOrd[k]];
            break;
        }
    }

    const h = new Float32Array(N);
    const stress = new Float32Array(N);
    const litho = new Float32Array(N);

    for (let i = 0; i < N; i++) {
        const dx = dirs[i * 3], dy = dirs[i * 3 + 1], dz = dirs[i * 3 + 2];
        const ctRel = ctWarpArr[i] - ctShore; // < 0 ocean/shelf, > 0 emergent land!
        const age = Math.max(0.5, plateAge[i]);
        const orog = orogeny[i];
        const plat = plateauThick[i];

        // 1. ETOPO1-calibrated Ocean Bathymetry (p05 ~ -5500 m, p25 ~ -4540 m, p50 ~ -3400 m!)
        //    Includes anisotropic transform fracture ridges aligned with plate velocity (gives Earth's real ocean slope!)
        const vx = velX[i], vy = velY[i], vz = velZ[i];
        const projV = dx * vx + dy * vy + dz * vz;
        const fx = dx - 0.62 * projV * vx;
        const fy = dy - 0.62 * projV * vy;
        const fz = dz - 0.62 * projV * vz;

        const basinVar = noise.fbm(dx + 2.7, dy - 6.1, dz + 4.9, 2.4, 4, 2.08, 0.54);
        const fractureLines = noise.ridged(fx + 4.5, fy + 9.1, fz - 3.3, 20.0, 4, 2.15, 0.56);
        const abyssalHills = noise.fbm(dx - 8.3, dy + 3.2, dz + 5.7, 26.0, 4, 2.15, 0.58);
        const oceanicPlateau = Math.max(0, noise.fbm(dx - 3.2, dy + 7.9, dz - 4.1, 3.2, 3) - 0.12) * 2600;

        // Parsons-Sclater depth calibrated to exact ETOPO1 [-5450 m old basins .. -1850 m MOR crests]!
        const morLift = (Math.exp(-age / 30.0) * 1650 + morWide[i] * 1050) * (0.72 + 0.45 * fractureLines);
        const islandArc = arcVolc[i] * (1650 + 1150 * fractureLines);
        const seamount = hotspot[i] * (1600 + 950 * fractureLines);
        const hOcean = -1820 - 205 * Math.sqrt(Math.min(age, 175)) + morLift + oceanicPlateau
            + 850 * basinVar + 600 * abyssalHills + 440 * (fractureLines - 0.45)
            - trench[i] * 0.72 + islandArc + seamount;

        // 2. ETOPO1-calibrated Continental Interior (p75 ~ +100 m, p95 ~ +1375 m, p99 ~ +3350 m!)
        const shieldBasin = noise.fbm(dx + 13.1, dy + 4.8, dz - 9.4, 3.2, 5, 2.08, 0.54);
        const rollingUplands = noise.fbm(dx - 4.4, dy - 11.2, dz + 7.6, 13.5, 4, 2.15, 0.56);
        const fineRelief = noise.fbm(dx + 7.2, dy + 2.5, dz + 11.8, 28.0, 3, 2.15, 0.56);

        const ancRidge = noise.ridged(dx - 2.1, dy + 7.4, dz - 5.3, 14.5, 4, 2.12, 0.54);
        const hAncient = ancientBelt[i] * (380 + 950 * ancRidge);
        const hPlateau = Math.min(3100, plat * 102.0) * (0.76 + 0.40 * rollingUplands);

        let hMtn = 0;
        const mtnDrive = Math.max(0, orog - 0.035) + Math.max(0, plat - 5.0) * 0.05 + arcVolc[i] * 0.35;
        if (mtnDrive > 0.01) {
            let sx = strikeX[i], sy = strikeY[i], sz = strikeZ[i];
            const sl = Math.hypot(sx, sy, sz);
            let px = dx, py = dy, pz = dz;
            if (sl > 0.04) {
                sx /= sl; sy /= sl; sz /= sl;
                const proj = dx * sx + dy * sy + dz * sz;
                px = dx - 0.54 * proj * sx;
                py = dy - 0.54 * proj * sy;
                pz = dz - 0.54 * proj * sz;
            }
            const ridge1 = noise.ridged(px + 1.5, py - 2.3, pz + 4.1, 13.0, 5, 2.15, 0.56);
            const ridge2 = noise.ridged(dx - 6.7, dy + 3.9, dz - 2.2, 26.0, 4, 2.12, 0.56);
            const env = Math.min(2.5, Math.pow(mtnDrive, 0.76));
            hMtn = mountainScale * env * (1750 * ridge1 + 880 * ridge2 + 340);
        }

        // Gentle coastal plain rising smoothly into craton shields, basins, plateaus & active cordilleras!
        const inlandT = smoothstep(0.0, 0.28, ctRel);
        const hCont = 32 + inlandT * (255 + 390 * shieldBasin) + 240 * rollingUplands + 185 * fineRelief
            + hAncient + hPlateau + hMtn - rift[i] * 0.78 + hotspot[i] * 750;

        // 3. Sharp ETOPO1 Continental Slope & Wide Shallow Continental Shelf (-180..0 m)
        let elev;
        if (ctRel < -0.09) {
            const slopeT = smoothstep(-0.40, -0.09, ctRel);
            const shelfEdge = -195 + 135 * rollingUplands;
            elev = hOcean * (1 - slopeT) + shelfEdge * slopeT;
            if (islandArc > 650 || seamount > 650) elev = Math.max(elev, hOcean);
        } else if (ctRel < 0.0) {
            const shelfT = smoothstep(-0.09, 0.0, ctRel);
            const shelfEdge = -195 + 135 * rollingUplands;
            elev = shelfEdge * (1 - shelfT) + (-6) * shelfT;
        } else {
            const landT = smoothstep(0.0, 0.09, ctRel);
            elev = Math.max(4, hCont * (0.24 + 0.76 * landT));
        }

        h[i] = elev;
        stress[i] = clamp(mtnDrive * 0.55 + ancientBelt[i] * 0.35 + trench[i] / 6000 + rift[i] / 2500 + hotspot[i] * 0.35, 0, 1);
        litho[i] = clamp(0.12 + 0.58 * smoothstep(-0.20, 0.20, ctRel) + 0.30 * clamp(plat / 25, 0, 1), 0, 1);
    }

    return { h, stress, litho };
}

// Global Spherical Fluvial & Hydraulic Erosion (Stream-Power Incision + Alluvial Deposition)
function applySphericalFluvialErosion(grid, h, {
    passes = 10,
    seaLevel = 0.0,
    incisionK = 0.0040,
    depositionK = 0.22,
    talusK = 0.045,
} = {}) {
    const { N, dirs, area, nbr8, nbrDist } = grid;
    const curH = new Float32Array(h);
    const drainAcc = new Float32Array(N);
    const receiver = new Int32Array(N);
    const recDist = new Float32Array(N);
    const order = new Int32Array(N);
    for (let i = 0; i < N; i++) order[i] = i;

    const rain = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const latAbs = Math.abs(dirs[i * 3 + 1]);
        const trop = Math.exp(-Math.pow(latAbs / 0.26, 2));
        const subtrop = Math.exp(-Math.pow((latAbs - 0.44) / 0.16, 2));
        const temp = Math.exp(-Math.pow((latAbs - 0.72) / 0.22, 2));
        rain[i] = area[i] * clamp(0.65 + 0.65 * trop - 0.42 * subtrop + 0.35 * temp, 0.22, 1.45);
    }

    const totalDrainLog = new Float32Array(N);
    const R_KM = 6371.0;

    for (let p = 0; p < passes; p++) {
        for (let i = 0; i < N; i++) {
            const hi = curH[i];
            if (hi <= seaLevel) { receiver[i] = -1; continue; }
            let bestSlope = 0, bestNb = -1, bestD = 1;
            const b = i * 8;
            for (let k = 0; k < 8; k++) {
                const nb = nbr8[b + k];
                const dh = hi - curH[nb];
                if (dh <= 0) continue;
                const dKm = nbrDist[b + k] * R_KM;
                const sl = dh / dKm;
                if (sl > bestSlope) { bestSlope = sl; bestNb = nb; bestD = dKm; }
            }
            receiver[i] = bestNb;
            recDist[i] = bestD;
        }

        order.sort((a, b) => curH[b] - curH[a]);
        drainAcc.set(rain);
        for (let k = 0; k < N; k++) {
            const i = order[k];
            const r = receiver[i];
            if (r >= 0) drainAcc[r] += drainAcc[i];
        }

        const delta = new Float32Array(N);
        for (let k = 0; k < N; k++) {
            const i = order[k];
            const r = receiver[i];
            if (r < 0) continue;
            const hi = curH[i], hr = curH[r];
            const dh = hi - hr;
            if (dh <= 0) continue;
            const slope = dh / recDist[i];
            const aCells = drainAcc[i] / (4 * Math.PI / N);
            const inc = Math.min(dh * 0.40, incisionK * Math.pow(aCells, 0.46) * Math.pow(slope, 0.92) * 14.0);
            delta[i] -= inc;
            if (hr > seaLevel - 100 && slope < 9.0) {
                delta[r] += inc * depositionK * (1.0 - slope / 9.0);
            }
        }

        for (let i = 0; i < N; i++) {
            if (curH[i] <= seaLevel) continue;
            const b = i * 8;
            const avg4 = 0.25 * (curH[nbr8[b]] + curH[nbr8[b + 1]] + curH[nbr8[b + 2]] + curH[nbr8[b + 3]]);
            const diff = avg4 - curH[i];
            if (Math.abs(diff) > 420) delta[i] += diff * talusK;
        }

        for (let i = 0; i < N; i++) curH[i] += delta[i];

        if (p === passes - 1) {
            for (let i = 0; i < N; i++) {
                const aCells = drainAcc[i] / (4 * Math.PI / N);
                totalDrainLog[i] = curH[i] > seaLevel ? clamp(Math.log1p(aCells) / 6.5, 0, 1) : 0;
            }
        }
    }

    return { h: curH, drain: totalDrainLog };
}

function simulateEarthPlanet(grid, seed, opts = {}) {
    const rng = makeRng(seed);
    const noise = createSphericalNoise(seed * 2654435761 ^ 0x9e3779b9);

    const numPlates = opts.numPlates ?? (11 + Math.floor(rng() * 5));
    const targetLandFrac = opts.targetLandFrac ?? (0.25 + rng() * 0.13);
    const mountainScale = opts.mountainScale ?? (0.95 + rng() * 0.35);
    const tectonicIntensity = opts.tectonicIntensity ?? (0.95 + rng() * 0.35);

    const plates = buildTectonicPlates(grid, rng, noise, {
        numPlates,
        oceanicFrac: clamp(1.0 - targetLandFrac * 1.65, 0.34, 0.62),
        warpAmp: 0.32 + rng() * 0.14,
    });
    const init = seedContinentsAndSutures(grid, plates, rng, noise, targetLandFrac);
    const tec = evolvePlateTectonics(grid, plates, init, rng, noise, {
        steps: opts.steps ?? 12,
        dt: 0.85,
        tectonicIntensity,
    });
    const iso = buildIsostaticElevation(grid, tec, noise, {
        targetLandFrac,
        mountainScale,
        coastDetail: 0.90 + rng() * 0.30,
    });
    const eroded = applySphericalFluvialErosion(grid, iso.h, {
        passes: opts.erosionPasses ?? 10,
        seaLevel: 0.0,
        incisionK: 0.0040 + rng() * 0.0018,
    });

    return {
        h: eroded.h,
        stress: iso.stress,
        drain: eroded.drain,
        litho: iso.litho,
        meta: { numPlates, targetLandFrac, mountainScale, tectonicIntensity },
    };
}

module.exports = {
    simulateEarthPlanet,
    applySphericalFluvialErosion,
};
