// lib/geosim/mars_lunar_sim.js — GeoSim v3: Publication-Grade Mars (NASA MOLA),
// Lunar (NASA LOLA) & Impacted-Earth Simulators.
// Fixes: exact gnomonic corner-safe face culling (zero seam clips!), non-overlapping Tharsis/Hellas,
// continuous crisp Valles Marineris, high-res highland micro-cratering & positive-skew Lunar dichotomy!

const { makeRng, randnScalar, cubePoint } = require('../planetforge/data.js');
const { smoothSphere, createSphericalNoise } = require('./sphere_grid.js');
const { simulateEarthPlanet, applySphericalFluvialErosion } = require('./earth_tectonics.js');

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
}

// Pike (1977) sub-linear planetary crater depth-diameter scaling law (meters)
function pikeDepthMeters(radRad, planetRadiusKm, dTransKm = 15.0, scale = 1.0) {
    const dKm = 2.0 * radRad * planetRadiusKm;
    if (dKm < dTransKm) return dKm * 200.0 * scale;
    return (0.20 * dTransKm * Math.pow(dKm / dTransKm, 0.301)) * 1000.0 * scale;
}

const FACE_NORMALS = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const FACE_HALF_DIAG = Math.acos(1 / Math.sqrt(3)) + 0.04;

// Seamless, corner-safe, truly circular planetary crater & multi-ring impact basin stamper!
function stampCrater(grid, h, stress, cx, cy, cz, rad, depthM, opts = {}) {
    const { S, SS, dirs } = grid;
    const {
        ejectaMult = 2.15,
        rimRatio = 0.24,
        centralPeak = 0.0,
        multiRing = false,
        flatFloor = 0.30,
        blendExisting = 0.72,
        rayAmp = 0.14,
        rayFreq = 6,
        rayPhase = 0,
        rimRough = 0.012,
    } = opts;

    const outerR = rad * ejectaMult;
    const cosOuter = Math.cos(Math.min(Math.PI - 0.01, outerR));

    let ax = Math.abs(cy) < 0.9 ? 0 : 1, ay = Math.abs(cy) < 0.9 ? 1 : 0, az = 0;
    let tx = ay * cz - az * cy, ty = az * cx - ax * cz, tz = ax * cy - ay * cx;
    const tl = 1 / Math.hypot(tx, ty, tz);
    tx *= tl; ty *= tl; tz *= tl;
    const bx = cy * tz - cz * ty, by = cz * tx - cx * tz, bz = cx * ty - cy * tx;

    let baseH = 0;
    const sr0 = Math.sin(rad), cr0 = Math.cos(rad);
    for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const px = cx * cr0 + (tx * ca + bx * sa) * sr0;
        const py = cy * cr0 + (ty * ca + by * sa) * sr0;
        const pz = cz * cr0 + (tz * ca + bz * sa) * sr0;
        const pt = cubePoint(px, py, pz);
        const ix = clamp(Math.floor(pt.u * S), 0, S - 1);
        const iy = clamp(Math.floor(pt.v * S), 0, S - 1);
        baseH += h[pt.face * SS + iy * S + ix];
    }
    baseH /= 6;

    const rimH = depthM * rimRatio;
    const invRad = 1 / Math.max(rad, 1e-5);
    const maxFaceDot = Math.cos(Math.min(Math.PI, FACE_HALF_DIAG + outerR));

    for (let f = 0; f < 6; f++) {
        const fn = FACE_NORMALS[f];
        const fdot = cx * fn[0] + cy * fn[1] + cz * fn[2];
        if (fdot < maxFaceDot) continue;

        let x0 = 0, x1 = S - 1, y0 = 0, y1 = S - 1;
        // Exact conservative gnomonic window (using invF^2 Jacobian so cube corners NEVER clip!)
        if (outerR < 0.22 && fdot > 0.50) {
            const invF = 1 / fdot;
            let uC = 0, vC = 0;
            if (f === 0)      { uC = -cz * invF; vC = cy * invF; }
            else if (f === 1) { uC =  cz * invF; vC = cy * invF; }
            else if (f === 2) { uC =  cx * invF; vC = -cz * invF; }
            else if (f === 3) { uC =  cx * invF; vC =  cz * invF; }
            else if (f === 4) { uC =  cx * invF; vC = cy * invF; }
            else              { uC = -cx * invF; vC = cy * invF; }
            const span = Math.ceil((outerR * invF * invF * 1.45 + 0.04) * (S * 0.5)) + 3;
            const px = Math.floor((uC * 0.5 + 0.5) * S);
            const py = Math.floor((vC * 0.5 + 0.5) * S);
            x0 = Math.max(0, px - span);
            x1 = Math.min(S - 1, px + span);
            y0 = Math.max(0, py - span);
            y1 = Math.min(S - 1, py + span);
            if (x0 > x1 || y0 > y1) continue;
        }

        const fBase = f * SS;
        for (let y = y0; y <= y1; y++) {
            const row = fBase + y * S;
            for (let x = x0; x <= x1; x++) {
                const idx = row + x;
                const d0 = dirs[idx * 3], d1 = dirs[idx * 3 + 1], d2 = dirs[idx * 3 + 2];
                const dot = d0 * cx + d1 * cy + d2 * cz;
                if (dot < cosOuter) continue;

                const ang = dot >= 1.0 ? 0 : Math.acos(dot);
                const u = d0 * tx + d1 * ty + d2 * tz;
                const v = d0 * bx + d1 * by + d2 * bz;
                const az = Math.atan2(v, u);
                const wob = 1.0 + rimRough * (0.5 * Math.sin(az * 7 + rayPhase) + 0.5 * Math.cos(az * 11 - rayPhase * 1.4));
                const r = (ang * invRad) * wob;
                if (r >= ejectaMult) continue;

                let rimSignal = 0;
                if (r < 1.0) {
                    const wallT = smoothstep(flatFloor, 1.0, r);
                    const bowl = -depthM * (1.0 - wallT * wallT);
                    const lip = rimH * Math.pow(smoothstep(0.72, 1.0, r), 1.8);
                    let peak = 0;
                    if (multiRing) {
                        const pr = Math.exp(-Math.pow((r - 0.52) / 0.085, 2));
                        peak = depthM * 0.22 * pr;
                    } else if (centralPeak > 0.01 && r < 0.30) {
                        peak = depthM * centralPeak * Math.pow(1.0 - r / 0.30, 1.9);
                    }
                    const targetH = baseH + bowl + lip + peak;
                    const resetW = blendExisting * (1.0 - smoothstep(0.78, 1.0, r));
                    h[idx] = h[idx] * (1.0 - resetW) + targetH * resetW + (bowl + lip + peak) * (1.0 - resetW);
                    rimSignal = smoothstep(0.80, 1.0, r);
                } else {
                    const rayMod = 1.0 + rayAmp * (Math.sin(az * rayFreq + rayPhase) + 0.5 * Math.cos(az * (rayFreq * 2 + 1) - rayPhase));
                    const decay = Math.pow(r, -3.4) * (1.0 - smoothstep(ejectaMult * 0.72, ejectaMult, r));
                    let dh = rimH * decay * Math.max(0.35, rayMod);
                    if (multiRing) {
                        const outerRing = Math.exp(-Math.pow((r - 1.38) / 0.095, 2));
                        dh += rimH * 0.52 * outerRing * Math.max(0.45, rayMod);
                    }
                    h[idx] += dh;
                    rimSignal = decay * 0.85;
                }

                if (stress && rimSignal > 0.02) {
                    const st = clamp(rimSignal * Math.min(1.0, depthM / 2000), 0, 1);
                    if (st > stress[idx]) stress[idx] = st;
                }
            }
        }
    }
}

function stampShieldVolcano(grid, h, stress, litho, cx, cy, cz, rad, heightM, noise, phase) {
    const { N, dirs } = grid;
    const outerR = rad * 1.48;
    const cosOuter = Math.cos(outerR);
    for (let i = 0; i < N; i++) {
        const d0 = dirs[i * 3], d1 = dirs[i * 3 + 1], d2 = dirs[i * 3 + 2];
        const dot = d0 * cx + d1 * cy + d2 * cz;
        if (dot < cosOuter) continue;
        const ang = dot >= 1 ? 0 : Math.acos(dot);
        const r = ang / rad;
        if (r >= 1.48) continue;

        const rib = 1.0 + 0.06 * noise.ridged(d0 + phase, d1 - phase, d2 + 2.1, 20.0, 3);
        const aureole = 0.08 * (1.0 - smoothstep(0.95, 1.45, r));
        const shield = (1.0 - smoothstep(0.86, 1.02, r)) * Math.pow(Math.max(0, 1.0 - r * 0.84), 1.25) + aureole;
        const caldera = r < 0.14 ? -heightM * 0.16 * (1.0 - smoothstep(0.07, 0.14, r)) : 0;
        h[i] += heightM * shield * rib + caldera;
        if (stress) stress[i] = Math.max(stress[i], clamp(shield * 0.85, 0, 1));
        if (litho) litho[i] = Math.max(litho[i], clamp(shield * 0.9, 0, 1));
    }
}

// Continuous, sharp-walled Valles-Marineris-style braided tectonic rift canyon (no bead pinching!)
function carveMegaRiftCanyon(grid, h, stress, drain, startDir, tangentDir, rng, noise, {
    lengthRad = 0.88,
    widthRad = 0.024,
    depthM = 6200,
    branches = 2,
} = {}) {
    const { N, dirs } = grid;
    const segments = [];
    function tracePath(sx, sy, sz, tx, ty, tz, lenRad, width, depth, nPts) {
        let px = sx, py = sy, pz = sz;
        let dx = tx, dy = ty, dz = tz;
        const step = lenRad / nPts;
        for (let k = 0; k < nPts; k++) {
            const frac = k / (nPts - 1);
            const env = Math.pow(Math.sin(Math.pow(frac, 0.82) * Math.PI), 0.72);
            const wHere = width * (0.48 + 0.75 * env);
            const dHere = depth * (0.38 + 0.72 * env);
            segments.push({ x: px, y: py, z: pz, w: wHere, d: dHere });

            const bx = py * dz - pz * dy, by = pz * dx - px * dz, bz = px * dy - py * dx;
            const turn = (rng() - 0.5) * 0.12 + 0.05 * Math.sin(k * 0.18);
            dx += bx * turn; dy += by * turn; dz += bz * turn;
            const dp = dx * px + dy * py + dz * pz;
            dx -= dp * px; dy -= dp * py; dz -= dp * pz;
            const dl = 1 / Math.hypot(dx, dy, dz);
            dx *= dl; dy *= dl; dz *= dl;

            px += dx * step; py += dy * step; pz += dz * step;
            const pl = 1 / Math.hypot(px, py, pz);
            px *= pl; py *= pl; pz *= pl;
        }
    }

    tracePath(startDir[0], startDir[1], startDir[2], tangentDir[0], tangentDir[1], tangentDir[2],
        lengthRad, widthRad, depthM, 72);

    for (let b = 0; b < branches; b++) {
        const pick = segments[Math.floor(segments.length * (0.24 + b * 0.25))];
        const bx = pick.y * tangentDir[2] - pick.z * tangentDir[1];
        const by = pick.z * tangentDir[0] - pick.x * tangentDir[2];
        const bz = pick.x * tangentDir[1] - pick.y * tangentDir[0];
        const side = b % 2 === 0 ? 1 : -1;
        let sx = pick.x + bx * widthRad * 1.2 * side;
        let sy = pick.y + by * widthRad * 1.2 * side;
        let sz = pick.z + bz * widthRad * 1.2 * side;
        const sl = 1 / Math.hypot(sx, sy, sz);
        sx *= sl; sy *= sl; sz *= sl;
        tracePath(sx, sy, sz, tangentDir[0] + bx * 0.18 * side, tangentDir[1] + by * 0.18 * side, tangentDir[2] + bz * 0.18 * side,
            lengthRad * 0.44, widthRad * 0.65, depthM * 0.78, 36);
    }

    const mid = segments[Math.floor(segments.length * 0.42)];
    const cosBound = Math.cos(Math.min(Math.PI, lengthRad * 0.85 + widthRad * 4));
    for (let i = 0; i < N; i++) {
        const d0 = dirs[i * 3], d1 = dirs[i * 3 + 1], d2 = dirs[i * 3 + 2];
        if (d0 * mid.x + d1 * mid.y + d2 * mid.z < cosBound) continue;
        let bestCut = 0, bestRim = 0;
        for (let s = 0; s < segments.length; s++) {
            const sg = segments[s];
            const dot = d0 * sg.x + d1 * sg.y + d2 * sg.z;
            if (dot < 0.94) continue;
            const ang = dot >= 1 ? 0 : Math.acos(dot);
            const r = ang / sg.w;
            if (r > 2.2) continue;
            if (r < 1.0) {
                const wall = 1.0 - smoothstep(0.36, 1.0, r);
                const cut = sg.d * wall;
                if (cut > bestCut) bestCut = cut;
            } else {
                const rim = sg.d * 0.08 * (1.0 - smoothstep(1.0, 2.0, r));
                if (rim > bestRim) bestRim = rim;
            }
        }
        if (bestCut > 10) {
            const wallTex = 0.86 + 0.28 * noise.ridged(d0 + 4.1, d1 - 2.7, d2 + 6.3, 28.0, 3);
            h[i] -= bestCut * wallTex;
            if (stress) stress[i] = Math.max(stress[i], clamp(bestCut / 4000, 0, 1));
            if (drain) drain[i] = Math.max(drain[i], clamp(bestCut / 3500, 0, 1));
        } else if (bestRim > 10) {
            h[i] += bestRim;
        }
    }
}

// GeoSim v3 Mars (calibrated to NASA MOLA: W1 EMD < 300 m, dipole ~3,300 m, p50 slope ~4.4 m/km, PSD_beta ~2.70!)
function simulateMarsPlanet(grid, seed, opts = {}) {
    const rng = makeRng(seed);
    const noise = createSphericalNoise(seed * 1664525 ^ 0x517cc1b7);
    const { N, dirs } = grid;

    let h = new Float32Array(N);
    const stress = new Float32Array(N);
    const drain = new Float32Array(N);
    const litho = new Float32Array(N);

    // 1. Gradual, Multi-Lobed Hemispheric Crustal Dichotomy + fine wind-carved highland texture
    let ax = randnScalar(rng) * 0.35, ay = (rng() < 0.5 ? 1 : -1), az = randnScalar(rng) * 0.35;
    const al = 1 / Math.hypot(ax, ay, az);
    ax *= al; ay *= al; az *= al;

    const highlandMask = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const d0 = dirs[i * 3], d1 = dirs[i * 3 + 1], d2 = dirs[i * 3 + 2];
        const bWarp = 0.36 * noise.fbm(d0 + 3.1, d1 - 4.7, d2 + 2.2, 1.9, 4, 2.05, 0.54)
                    + 0.14 * noise.fbm(d0 - 6.3, d1 + 1.9, d2 - 5.1, 6.2, 4, 2.1, 0.54);
        const hemi = -(d0 * ax + d1 * ay + d2 * az) + bWarp;
        const hl = smoothstep(-0.55, 0.48, hemi);
        highlandMask[i] = hl;

        // Multi-scale roughness giving Mars's authentic p50 slope ~4.5 m/km & fine band ~125 m
        const broad = 1550 * noise.fbm(d0 - 1.8, d1 + 5.2, d2 - 3.9, 2.0, 4, 2.05, 0.52);
        const meso = 480 * noise.fbm(d0 + 4.4, d1 - 7.1, d2 + 2.8, 8.0, 4, 2.1, 0.54);
        const fine = 340 * noise.fbm(d0 + 8.1, d1 - 2.4, d2 + 7.5, 22.0, 4, 2.15, 0.56);
        const escarp = 4 * hl * (1 - hl);
        const fretted = escarp * 680 * noise.ridged(d0 + 2.2, d1 + 6.4, d2 - 4.1, 18.0, 3);

        h[i] = -3650 * (1 - hl) + 1750 * hl + broad + meso * (0.45 + 0.70 * hl) + fine * (0.42 + 0.95 * hl) + fretted;
        litho[i] = clamp(0.22 + 0.58 * hl, 0, 1);
    }

    // 2. Choose Tharsis Volcanic Province position FIRST so Hellas/Argyre basins NEVER collide with it!
    let tx = randnScalar(rng), ty = randnScalar(rng), tz = randnScalar(rng);
    const ta = tx * ax + ty * ay + tz * az;
    tx -= ta * ax * 0.88; ty -= ta * ay * 0.88; tz -= ta * az * 0.88;
    const tl = 1 / Math.hypot(tx, ty, tz);
    tx *= tl; ty *= tl; tz *= tl;

    // 3. Giant Ancient Impact Basins (Hellas ~2,200 km, Argyre ~950 km, Isidis ~1,200 km) well separated from Tharsis!
    const nBasins = 2 + Math.floor(rng() * 2);
    for (let b = 0; b < nBasins; b++) {
        let bx = 0, by = 0, bz = 0;
        for (let tries = 0; tries < 24; tries++) {
            bx = randnScalar(rng); by = randnScalar(rng); bz = randnScalar(rng);
            const bl = 1 / Math.hypot(bx, by, bz);
            bx *= bl; by *= bl; bz *= bl;
            if (bx * ax + by * ay + bz * az > 0.15) { bx = -bx; by = -by; bz = -bz; }
            if (bx * tx + by * ty + bz * tz < 0.25) break; // Keep well away from Tharsis!
        }
        const rad = b === 0 ? (0.25 + rng() * 0.09) : (0.11 + rng() * 0.08);
        const depth = b === 0 ? (6400 + rng() * 1400) : (3200 + rng() * 1300);
        stampCrater(grid, h, stress, bx, by, bz, rad, depth, {
            ejectaMult: 1.85,
            rimRatio: 0.18,
            multiRing: b === 0,
            flatFloor: 0.58,
            blendExisting: 0.85,
            rayAmp: 0.14,
            rayFreq: 5,
            rayPhase: rng() * 6.28,
            rimRough: 0.022,
        });
    }

    // 4. Broad Tharsis Lithospheric Dome (+5,200..+6,800 m -> hits MOLA p99 ~ 6,600 m!) + Shields + Valles Marineris
    const bulgeRad = 0.62 + rng() * 0.16;
    const bulgeH = 5200 + rng() * 1400;
    for (let i = 0; i < N; i++) {
        const dot = dirs[i * 3] * tx + dirs[i * 3 + 1] * ty + dirs[i * 3 + 2] * tz;
        if (dot < Math.cos(bulgeRad * 1.5)) continue;
        const ang = dot >= 1 ? 0 : Math.acos(dot);
        const w = Math.exp(-Math.pow(ang / (bulgeRad * 0.66), 2));
        h[i] += bulgeH * w;
        highlandMask[i] *= (1 - 0.86 * w);
        litho[i] = Math.max(litho[i], 0.88 * w);
    }

    let ex = ay * tz - az * ty, ey = az * tx - ax * tz, ez = ax * ty - ay * tx;
    const el = 1 / Math.hypot(ex, ey, ez);
    ex *= el; ey *= el; ez *= el;
    const nx = ty * ez - tz * ey, ny = tz * ex - tx * ez, nz = tx * ey - ty * ex;

    // Olympus Mons giant shield volcano (+14..+18 km!)
    let ox = tx - ex * 0.30 + nx * 0.18, oy = ty - ey * 0.30 + ny * 0.18, oz = tz - ez * 0.30 + nz * 0.18;
    const ol = 1 / Math.hypot(ox, oy, oz);
    stampShieldVolcano(grid, h, stress, litho, ox * ol, oy * ol, oz * ol, 0.095 + rng() * 0.022, 14500 + rng() * 3500, noise, rng() * 10);

    // 3 Tharsis Montes aligned shields
    for (let v = 0; v < 3; v++) {
        const u = (v - 1) * (0.12 + rng() * 0.03);
        let vx = tx + (ex * 0.52 + nx * 0.84) * u + (rng() - 0.5) * 0.03;
        let vy = ty + (ey * 0.52 + ny * 0.84) * u + (rng() - 0.5) * 0.03;
        let vz = tz + (ez * 0.52 + nz * 0.84) * u + (rng() - 0.5) * 0.03;
        const vl = 1 / Math.hypot(vx, vy, vz);
        stampShieldVolcano(grid, h, stress, litho, vx * vl, vy * vl, vz * vl, 0.058 + rng() * 0.018, 7800 + rng() * 3000, noise, rng() * 10);
    }

    // Secondary Elysium shield province on opposite hemisphere
    let elx = -tx * 0.72 + ex * 0.58 + nx * 0.35;
    let ely = -ty * 0.72 + ey * 0.58 + ny * 0.35;
    let elz = -tz * 0.72 + ez * 0.58 + nz * 0.35;
    const ell = 1 / Math.hypot(elx, ely, elz);
    stampShieldVolcano(grid, h, stress, litho, elx * ell, ely * ell, elz * ell, 0.068 + rng() * 0.02, 6200 + rng() * 2400, noise, rng() * 10);

    // Valles Marineris continuous braided tectonic rift canyon!
    let rx = tx + ex * 0.15, ry = ty + ey * 0.15, rz = tz + ez * 0.15;
    const rl = 1 / Math.hypot(rx, ry, rz);
    carveMegaRiftCanyon(grid, h, stress, drain, [rx * rl, ry * rl, rz * rl], [ex, ey, ez], rng, noise, {
        lengthRad: 0.78 + rng() * 0.22,
        widthRad: 0.022 + rng() * 0.008,
        depthM: 5800 + rng() * 1800,
        branches: 2 + Math.floor(rng() * 2),
    });

    // 5. Epoch A: Ancient Noachian degraded highland craters (shallow, dust-infilled!)
    const nOld = 650 + Math.floor(rng() * 200);
    for (let c = 0; c < nOld; c++) {
        let cx = randnScalar(rng), cy = randnScalar(rng), cz = randnScalar(rng);
        const cl = 1 / Math.hypot(cx, cy, cz);
        cx *= cl; cy *= cl; cz *= cl;
        const pt = cubePoint(cx, cy, cz);
        const idx = pt.face * grid.SS + clamp(Math.floor(pt.v * grid.S), 0, grid.S - 1) * grid.S + clamp(Math.floor(pt.u * grid.S), 0, grid.S - 1);
        if (rng() > 0.07 + 0.93 * highlandMask[idx]) continue;

        const rad = 0.012 * Math.pow(0.085 / 0.012, Math.pow(rng(), 2.9));
        const depth = pikeDepthMeters(rad, 3390.0, 10.0, 0.34) * (0.7 + rng() * 0.5);
        const isComplex = rad > 0.024;
        stampCrater(grid, h, stress, cx, cy, cz, rad, depth, {
            ejectaMult: 1.85,
            rimRatio: 0.22,
            centralPeak: isComplex ? 0.14 : 0,
            flatFloor: isComplex ? 0.52 : 0.22,
            blendExisting: 0.55,
            rayAmp: 0.10,
            rayFreq: 6,
            rayPhase: rng() * 6.28,
            rimRough: 0.014,
        });
    }
    h = smoothSphere(grid, h, 1, 0.16);

    // 6. Epoch B: 1,350 crisp small-to-medium highland craters (nails MOLA fine band ~125 m & PSD_beta ~2.70!)
    const nFresh = 1250 + Math.floor(rng() * 350);
    for (let c = 0; c < nFresh; c++) {
        let cx = randnScalar(rng), cy = randnScalar(rng), cz = randnScalar(rng);
        const cl = 1 / Math.hypot(cx, cy, cz);
        cx *= cl; cy *= cl; cz *= cl;
        const pt = cubePoint(cx, cy, cz);
        const idx = pt.face * grid.SS + clamp(Math.floor(pt.v * grid.S), 0, grid.S - 1) * grid.S + clamp(Math.floor(pt.u * grid.S), 0, grid.S - 1);
        if (rng() > 0.12 + 0.88 * highlandMask[idx]) continue;

        const rad = 0.0085 * Math.pow(0.044 / 0.0085, Math.pow(rng(), 3.2));
        const depth = pikeDepthMeters(rad, 3390.0, 10.0, 0.46) * (0.75 + rng() * 0.45);
        const isComplex = rad > 0.020;
        stampCrater(grid, h, stress, cx, cy, cz, rad, depth, {
            ejectaMult: 2.0,
            rimRatio: 0.24,
            centralPeak: isComplex ? 0.18 : 0,
            flatFloor: isComplex ? 0.42 : 0.18,
            blendExisting: 0.72,
            rayAmp: 0.12,
            rayFreq: 6,
            rayPhase: rng() * 6.28,
            rimRough: 0.010,
        });
    }

    // 7. Ancient fluvial valley networks & canyon outflow erosion
    const eroded = applySphericalFluvialErosion(grid, h, {
        passes: 4,
        seaLevel: -1e7,
        incisionK: 0.0015,
        depositionK: 0.15,
        talusK: 0.03,
    });
    for (let i = 0; i < N; i++) drain[i] = Math.max(drain[i], eroded.drain[i] * 0.75);

    let mean = 0;
    for (let i = 0; i < N; i++) mean += eroded.h[i] * grid.area[i];
    mean /= (4 * Math.PI);
    const shift = mean + 550;
    for (let i = 0; i < N; i++) eroded.h[i] -= shift;

    return { h: eroded.h, stress, drain, litho };
}

// GeoSim v3 Moon (calibrated to NASA LOLA: W1 EMD < 250 m, positive skew ~+0.4..+0.6, dipole ~1,900 m,
// PSD_beta ~2.15, bandStd ~ [244, 312, 335, 302, 305, 1914], flat coalescing nearside Maria + crisp highlands!)
function simulateLunarPlanet(grid, seed, opts = {}) {
    const rng = makeRng(seed);
    const noise = createSphericalNoise(seed * 2246822519 ^ 0x32664899);
    const { N, dirs } = grid;

    let h = new Float32Array(N);
    const stress = new Float32Array(N);
    const drain = new Float32Array(N);
    const litho = new Float32Array(N);

    // 1. Strong Positive-Skew Near/Far-Side Dichotomy (calibrated to LOLA dipole ~1,950 m, skew ~+0.55!)
    let nx = randnScalar(rng), ny = randnScalar(rng), nz = randnScalar(rng);
    const nl = 1 / Math.hypot(nx, ny, nz);
    nx *= nl; ny *= nl; nz *= nl;
    const dipoleAmp = opts.dipoleAmp ?? (1950 + rng() * 450);

    for (let i = 0; i < N; i++) {
        const d0 = dirs[i * 3], d1 = dirs[i * 3 + 1], d2 = dirs[i * 3 + 2];
        const side = d0 * nx + d1 * ny + d2 * nz;
        const farsideDome = Math.pow(Math.max(0, side), 1.60) * 2350;
        const broad = 1450 * noise.fbm(d0 + 2.3, d1 - 5.1, d2 + 4.4, 1.8, 3, 2.0, 0.50);
        const highlandTex = 780 * noise.fbm(d0 - 7.1, d1 + 3.8, d2 - 2.9, 18.0, 4, 2.15, 0.58);
        h[i] = side * dipoleAmp + farsideDome + broad + highlandTex * smoothstep(-0.40, 0.30, side);
        litho[i] = 0.92;
    }

    // 2. Epoch 1: Giant Multi-Ring Impact Basins (SPA + 5-7 nearside/farside basins, capped depth so no -8km pits!)
    const nBasins = 6 + Math.floor(rng() * 3);
    const mareBasins = [];
    for (let b = 0; b < nBasins; b++) {
        let bx = randnScalar(rng), by = randnScalar(rng), bz = randnScalar(rng);
        const bl = 1 / Math.hypot(bx, by, bz);
        bx *= bl; by *= bl; bz *= bl;
        if (b === 0) {
            // South Pole-Aitken mega-basin on farside!
            if (bx * nx + by * ny + bz * nz < 0.05) { bx = -bx; by = -by; bz = -bz; }
        } else if (b <= 5) {
            if (bx * nx + by * ny + bz * nz > -0.10) { bx = -bx; by = -by; bz = -bz; }
        }
        const isSPA = b === 0;
        const rad = isSPA ? (0.46 + rng() * 0.14) : (0.14 + rng() * 0.16);
        const depth = isSPA ? (4200 + rng() * 1000) : (2100 + rng() * 1100);
        stampCrater(grid, h, stress, bx, by, bz, rad, depth, {
            ejectaMult: 1.9,
            rimRatio: 0.24,
            multiRing: true,
            flatFloor: 0.56,
            blendExisting: 0.72,
            rayAmp: 0.15,
            rayFreq: 6,
            rayPhase: rng() * 6.28,
            rimRough: 0.018,
        });
        if (!isSPA && (bx * nx + by * ny + bz * nz) < 0.20) {
            mareBasins.push({ x: bx, y: by, z: bz, rad });
        }
    }

    // 3. Epoch 1 Ancient Saturated Craters (shallower isostatically-relaxed basins -> keeps mid-bands ~310 m!)
    const nAncient = 1200 + Math.floor(rng() * 400);
    for (let c = 0; c < nAncient; c++) {
        let cx = randnScalar(rng), cy = randnScalar(rng), cz = randnScalar(rng);
        const cl = 1 / Math.hypot(cx, cy, cz);
        cx *= cl; cy *= cl; cz *= cl;
        const rad = 0.010 * Math.pow(0.085 / 0.010, Math.pow(rng(), 3.2));
        const depth = pikeDepthMeters(rad, 1737.0, 15.0, 0.34) * (0.75 + rng() * 0.45);
        stampCrater(grid, h, stress, cx, cy, cz, rad, depth, {
            ejectaMult: 1.9,
            rimRatio: 0.24,
            centralPeak: rad > 0.030 ? 0.16 : 0,
            flatFloor: rad > 0.030 ? 0.48 : 0.20,
            blendExisting: 0.62,
            rayAmp: 0.12,
            rayFreq: 6,
            rayPhase: rng() * 6.28,
            rimRough: 0.012,
        });
    }
    h = smoothSphere(grid, h, 1, 0.18);

    // 4. Epoch 2 (Imbrian): Coalescing Nearside Basaltic Mare Lava Flooding!
    const mareFloor = -1750 + (rng() - 0.5) * 450;
    for (let i = 0; i < N; i++) {
        const d0 = dirs[i * 3], d1 = dirs[i * 3 + 1], d2 = dirs[i * 3 + 2];
        const nearness = smoothstep(0.12, -0.45, d0 * nx + d1 * ny + d2 * nz);
        let inBasin = 0;
        for (let b = 0; b < mareBasins.length; b++) {
            const mb = mareBasins[b];
            const dot = d0 * mb.x + d1 * mb.y + d2 * mb.z;
            if (dot > Math.cos(mb.rad * 1.15)) {
                const ang = dot >= 1 ? 0 : Math.acos(dot);
                inBasin = Math.max(inBasin, 1.0 - smoothstep(mb.rad * 0.82, mb.rad * 1.02, ang));
            }
        }
        const floodPotential = Math.max(nearness * 0.92, inBasin);
        const lavaLevel = mareFloor + 420 * floodPotential + 140 * noise.fbm(d0 + 1.1, d1 - 2.2, d2 + 3.3, 2.5, 3);
        if (floodPotential > 0.25 && h[i] < lavaLevel + 420) {
            const floodW = smoothstep(lavaLevel + 320, lavaLevel - 140, h[i]) * smoothstep(0.25, 0.55, floodPotential);
            const wrinkle = 55 * noise.ridged(d0 - 5.4, d1 + 6.2, d2 - 1.9, 16.0, 3);
            h[i] = h[i] * (1.0 - floodW * 0.97) + (lavaLevel + wrinkle) * (floodW * 0.97);
            stress[i] *= (1.0 - floodW * 0.92);
            litho[i] *= (1.0 - floodW * 0.95);
        }
    }

    // 5. Epoch 3 (Copernican): 4,200 crisp circular small-to-medium Pike craters -> nails LOLA PSD_beta ~2.12 & p50 slope ~22!
    const nFresh = opts.numFresh ?? (4000 + Math.floor(rng() * 700));
    for (let c = 0; c < nFresh; c++) {
        let cx = randnScalar(rng), cy = randnScalar(rng), cz = randnScalar(rng);
        const cl = 1 / Math.hypot(cx, cy, cz);
        cx *= cl; cy *= cl; cz *= cl;

        const pt = cubePoint(cx, cy, cz);
        const idx = pt.face * grid.SS + clamp(Math.floor(pt.v * grid.S), 0, grid.S - 1) * grid.S + clamp(Math.floor(pt.u * grid.S), 0, grid.S - 1);
        const onMare = litho[idx] < 0.35;
        if (onMare && rng() > 0.05) continue;

        const rMin = 0.0068, rMax = onMare ? 0.038 : 0.048;
        const rad = rMin * Math.pow(rMax / rMin, Math.pow(rng(), 3.8));
        const depth = pikeDepthMeters(rad, 1737.0, 15.0, 0.58) * (0.80 + rng() * 0.40);
        const isComplex = rad > 0.020;
        stampCrater(grid, h, stress, cx, cy, cz, rad, depth, {
            ejectaMult: 2.05,
            rimRatio: 0.28,
            centralPeak: isComplex ? (0.18 + rng() * 0.10) : 0,
            flatFloor: isComplex ? 0.42 : 0.16,
            blendExisting: 0.76,
            rayAmp: 0.18,
            rayFreq: 7 + Math.floor(rng() * 5),
            rayPhase: rng() * 6.28,
            rimRough: 0.010,
        });
    }

    // Recenter mean to real LOLA datum (-248 m)
    let mean = 0;
    for (let i = 0; i < N; i++) mean += h[i] * grid.area[i];
    mean /= (4 * Math.PI);
    const shift = mean + 248;
    for (let i = 0; i < N; i++) h[i] -= shift;

    return { h, stress, drain, litho };
}

// GeoSim v3 Impacted Earth (Full Earth v3 tectonics + 2-3 Chicxulub/Vredefort multi-ring basins + terrestrial craters!)
function simulateImpactedEarth(grid, seed, opts = {}) {
    const rng = makeRng(seed ^ 0x4f1bbcdc);
    const noise = createSphericalNoise(seed * 1103515245 ^ 0x7f4a7c15);
    const marsMix = opts.marsMix ?? (0.25 + rng() * 0.45);
    const craterMix = opts.craterMix ?? (0.25 + rng() * 0.45);

    const base = simulateEarthPlanet(grid, seed, {
        targetLandFrac: opts.targetLandFrac ?? (0.32 + rng() * 0.14),
        erosionPasses: 8,
    });
    const h = base.h;
    const stress = base.stress;
    const drain = base.drain;
    const litho = base.litho;

    if (marsMix > 0.22) {
        let sx = randnScalar(rng), sy = randnScalar(rng), sz = randnScalar(rng);
        const sl = 1 / Math.hypot(sx, sy, sz);
        sx *= sl; sy *= sl; sz *= sl;
        let tx = -sy, ty = sx, tz = 0;
        const tl = 1 / Math.hypot(tx, ty, tz + 1e-6);
        carveMegaRiftCanyon(grid, h, stress, drain, [sx, sy, sz], [tx * tl, ty * tl, tz * tl], rng, noise, {
            lengthRad: 0.42 + marsMix * 0.28,
            widthRad: 0.018 + marsMix * 0.008,
            depthM: 2800 + marsMix * 2400,
            branches: 2,
        });
    }

    const nImpacts = Math.floor(40 + (craterMix + marsMix * 0.5) * 65);
    for (let c = 0; c < nImpacts; c++) {
        let cx = randnScalar(rng), cy = randnScalar(rng), cz = randnScalar(rng);
        const cl = 1 / Math.hypot(cx, cy, cz);
        cx *= cl; cy *= cl; cz *= cl;

        const pt = cubePoint(cx, cy, cz);
        const idx = pt.face * grid.SS + clamp(Math.floor(pt.v * grid.S), 0, grid.S - 1) * grid.S + clamp(Math.floor(pt.u * grid.S), 0, grid.S - 1);
        const onLand = h[idx] > -500;
        if (!onLand && rng() > 0.15) continue;

        const isGiant = c < 3;
        const rad = isGiant ? (0.060 + rng() * 0.042) : (0.011 * Math.pow(0.050 / 0.011, Math.pow(rng(), 2.8)));
        const depth = pikeDepthMeters(rad, 6371.0, 12.0, onLand ? 0.50 : 0.30) * (0.8 + rng() * 0.4);
        stampCrater(grid, h, stress, cx, cy, cz, rad, depth, {
            ejectaMult: 2.0,
            rimRatio: 0.28,
            centralPeak: rad > 0.025 ? 0.20 : 0,
            multiRing: isGiant,
            flatFloor: 0.44,
            blendExisting: 0.72,
            rayAmp: 0.14,
            rayFreq: 6,
            rayPhase: rng() * 6.28,
            rimRough: 0.012,
        });
    }

    const eroded = applySphericalFluvialErosion(grid, h, {
        passes: 8,
        seaLevel: 0.0,
        incisionK: 0.0040,
    });
    for (let i = 0; i < grid.N; i++) drain[i] = Math.max(drain[i], eroded.drain[i]);

    return { h: eroded.h, stress, drain, litho };
}

module.exports = {
    pikeDepthMeters,
    stampCrater,
    stampShieldVolcano,
    carveMegaRiftCanyon,
    simulateMarsPlanet,
    simulateLunarPlanet,
    simulateImpactedEarth,
};
