// acoustics_oracle.js — Scene-agnostic 3D geometric Fresnel-Kirchhoff diffraction + 128-ray
// 4-bounce stochastic room impulse & early-reflection oracle over arbitrary 3D AABB worlds.
//
// Exports both spatial-audio's default 3D world (`DEFAULT_WORLD`) and `makeProceduralWorld(rng)`
// for multi-world training and zero-shot unseen-world generalization testing.

const SPEED_OF_SOUND = 343.0;

// Exact AABB occluders matching demos/spatial-audio/world.js (with acoustic reflectivity `refl`).
export const ACOUSTIC_BOXES = [
    // Cave walls + ceiling (stone: high reflection 0.92)
    { name: 'caveBack',    min: [-30, 0, -10.25], max: [-12, 6, -9.75],  refl: 0.92, room: 'cave' },
    { name: 'caveFront',   min: [-30, 0,  9.75],  max: [-12, 6, 10.25],  refl: 0.92, room: 'cave' },
    { name: 'caveWest',    min: [-30.25, 0, -10], max: [-29.75, 6, 10],  refl: 0.92, room: 'cave' },
    { name: 'caveEast',    min: [-12.25, 0, -10], max: [-11.75, 6, 10],  refl: 0.92, room: 'cave' },
    { name: 'caveCeiling', min: [-30, 5.95, -10], max: [-12, 6.05, 10],  refl: 0.92, room: 'cave' },

    // Metal Hall walls + ceiling (polished metal: very bright reflection 0.96)
    { name: 'metalBack',    min: [12, 0, -10.15], max: [30, 8, -9.85],  refl: 0.96, room: 'metal' },
    { name: 'metalFront',   min: [12, 0,  9.85],  max: [30, 8, 10.15],  refl: 0.96, room: 'metal' },
    { name: 'metalEast',    min: [29.85, 0, -10], max: [30.15, 8, 10],  refl: 0.96, room: 'metal' },
    { name: 'metalCeiling', min: [12, 7.95, -10], max: [30, 8.05, 10],  refl: 0.96, room: 'metal' },

    // Sky Platform over forest
    { name: 'skyPlatform', min: [-4, 7.85, -4], max: [4, 8.15, 4], refl: 0.85, room: 'sky' },

    // Underground pool walls
    { name: 'poolNorth', min: [-7, -4, -7.15], max: [7, 0, -6.85], refl: 0.90, room: 'pool' },
    { name: 'poolSouth', min: [-7, -4,  6.85], max: [7, 0,  7.15], refl: 0.90, room: 'pool' },
    { name: 'poolWest',  min: [-7.15, -4, -7], max: [-6.85, 0, 7], refl: 0.90, room: 'pool' },
    { name: 'poolEast',  min: [ 6.85, -4, -7], max: [ 7.15, 0, 7], refl: 0.90, room: 'pool' },
];

// Ground / floor reflectors for multi-bounce ray tracing (non-occluding horizontally above y=0).
export const FLOOR_BOXES = [
    { name: 'ground',    min: [-32, -0.2, -12], max: [32, 0.0, 12],   refl: 0.62 },
    { name: 'poolFloor', min: [-7, -4.2, -7],   max: [7, -4.0, 7],    refl: 0.86 },
];

// Dynamically build 3D diffraction edge/corner probe points around any list of AABB occluders.
export function buildDiffractionProbes(boxes) {
    const pts = [];
    const seen = new Set();
    const push = (x, y, z) => {
        const key = `${Math.round(x * 2)},${Math.round(y * 2)},${Math.round(z * 2)}`;
        if (seen.has(key)) return;
        seen.add(key);
        pts.push([x, y, z]);
    };
    const m = 0.28;
    for (const b of boxes) {
        const [x0, y0, z0] = b.min;
        const [x1, y1, z1] = b.max;
        const xm = 0.5 * (x0 + x1), ym = 0.5 * (y0 + y1), zm = 0.5 * (z0 + z1);
        // Top & mid-height perimeter edge midpoints + corners (aperture knife-edges).
        push(xm, y1 + m, zm);
        push(x0 - m, ym, z0 - m); push(x0 - m, ym, z1 + m);
        push(x1 + m, ym, z0 - m); push(x1 + m, ym, z1 + m);
        push(x0 - m, y1 + m, zm); push(x1 + m, y1 + m, zm);
        push(xm, y1 + m, z0 - m); push(xm, y1 + m, z1 + m);
    }
    return pts;
}

export function makeWorldSpec(boxes, floors = FLOOR_BOXES) {
    return {
        boxes,
        floors,
        allReflectors: [...boxes, ...floors],
        probes: buildDiffractionProbes(boxes),
    };
}

export const DEFAULT_WORLD = makeWorldSpec(ACOUSTIC_BOXES, FLOOR_BOXES);

// Procedural 3D multi-room architectural generator (random rooms, corridors, doorways, pillars,
// balconies, and surface reflectivities) for scene-agnostic training & unseen-world validation.
export function makeProceduralWorld(rng) {
    const boxes = [];
    const roomSpecs = [];
    const nRooms = 2 + Math.floor(rng() * 3); // 2..4 distinct chambers/obstacles
    const t = 0.35;

    for (let r = 0; r < nRooms; r++) {
        const cx = -22 + r * (44 / Math.max(1, nRooms - 1)) + (rng() - 0.5) * 6;
        const cz = (rng() - 0.5) * 10;
        const sx = 5 + rng() * 10;
        const sz = 5 + rng() * 10;
        const h = 3.5 + rng() * 5.5;
        const refl = 0.68 + rng() * 0.29; // wood/plaster -> stone/metal
        const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5;
        const z0 = cz - sz * 0.5, z1 = cz + sz * 0.5;
        const openSide = Math.floor(rng() * 5); // 0..3 open wall, 4 fully enclosed w/ roof

        if (openSide !== 0) boxes.push({ min: [x0, 0, z0 - t * 0.5], max: [x1, h, z0 + t * 0.5], refl });
        if (openSide !== 1) boxes.push({ min: [x0, 0, z1 - t * 0.5], max: [x1, h, z1 + t * 0.5], refl });
        if (openSide !== 2) boxes.push({ min: [x0 - t * 0.5, 0, z0], max: [x0 + t * 0.5, h, z1], refl });
        if (openSide !== 3) boxes.push({ min: [x1 - t * 0.5, 0, z0], max: [x1 + t * 0.5, h, z1], refl });
        if (rng() < 0.8) boxes.push({ min: [x0, h - 0.1, z0], max: [x1, h + 0.1, z1], refl });

        roomSpecs.push({ x0, x1, y0: 0, y1: h, z0, z1 });
    }

    // Add 1..2 interior/courtyard baffle walls or raised platforms.
    const nBaffles = 1 + Math.floor(rng() * 2);
    for (let k = 0; k < nBaffles; k++) {
        const bx = (rng() - 0.5) * 28;
        const bz = (rng() - 0.5) * 14;
        const refl = 0.72 + rng() * 0.24;
        if (rng() < 0.5) {
            const w = 3 + rng() * 6, bh = 2.5 + rng() * 4;
            boxes.push({ min: [bx - w * 0.5, 0, bz - 0.25], max: [bx + w * 0.5, bh, bz + 0.25], refl });
        } else {
            const w = 4 + rng() * 5, d = 4 + rng() * 5, py = 4 + rng() * 4;
            boxes.push({ min: [bx - w * 0.5, py - 0.15, bz - d * 0.5], max: [bx + w * 0.5, py + 0.15, bz + d * 0.5], refl });
        }
    }

    const floors = [{ min: [-36, -0.2, -20], max: [36, 0.0, 20], refl: 0.55 + rng() * 0.30 }];
    const world = makeWorldSpec(boxes, floors);
    world.samplePoint = (r) => {
        if (r() < 0.65 && roomSpecs.length > 0) {
            const rm = roomSpecs[Math.floor(r() * roomSpecs.length)];
            return [
                rm.x0 + 0.7 + r() * Math.max(0.5, rm.x1 - rm.x0 - 1.4),
                0.8 + r() * Math.max(0.5, rm.y1 - 1.5),
                rm.z0 + 0.7 + r() * Math.max(0.5, rm.z1 - rm.z0 - 1.4),
            ];
        }
        return [-26 + r() * 52, 0.8 + r() * 7.5, -14 + r() * 28];
    };
    return world;
}

// Precomputed 128 Fibonacci sphere unit ray directions for deterministic multi-bounce tracing.
const FIB_RAYS = (() => {
    const N = 128;
    const dirs = new Float32Array(N * 3);
    const phi = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
        const y = 1 - (i / (N - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = phi * i;
        dirs[i * 3 + 0] = Math.cos(theta) * r;
        dirs[i * 3 + 1] = y;
        dirs[i * 3 + 2] = Math.sin(theta) * r;
    }
    return dirs;
})();

// Slab ray-AABB intersection; returns { t, nx, ny, nz } in (tMin, tMax) or null.
export function intersectBox(ox, oy, oz, dx, dy, dz, b, tMin, tMax) {
    let t0 = tMin, t1 = tMax;
    let nx = 0, ny = 0, nz = 0;

    for (let axis = 0; axis < 3; axis++) {
        const o = axis === 0 ? ox : (axis === 1 ? oy : oz);
        const d = axis === 0 ? dx : (axis === 1 ? dy : dz);
        const bMin = b.min[axis], bMax = b.max[axis];
        if (Math.abs(d) < 1e-8) {
            if (o < bMin || o > bMax) return null;
            continue;
        }
        const invD = 1.0 / d;
        let tn = (bMin - o) * invD;
        let tf = (bMax - o) * invD;
        let sgn = -1;
        if (tn > tf) { const tmp = tn; tn = tf; tf = tmp; sgn = 1; }
        if (tn > t0) {
            t0 = tn;
            nx = axis === 0 ? sgn : 0;
            ny = axis === 1 ? sgn : 0;
            nz = axis === 2 ? sgn : 0;
        }
        if (tf < t1) t1 = tf;
        if (t0 > t1) return null;
    }
    return { t: t0, nx, ny, nz };
}

// Allocation-free unrolled slab ray-AABB test returning hit distance t in (tMin, tMax), or -1 on miss.
export function rayHitT(ox, oy, oz, dx, dy, dz, b, tMin, tMax) {
    let t0 = tMin, t1 = tMax;
    const mn = b.min, mx = b.max;
    if (dx > 1e-8 || dx < -1e-8) {
        const inv = 1.0 / dx;
        let tn = (mn[0] - ox) * inv, tf = (mx[0] - ox) * inv;
        if (tn > tf) { const tmp = tn; tn = tf; tf = tmp; }
        if (tn > t0) t0 = tn;
        if (tf < t1) t1 = tf;
        if (t0 > t1) return -1;
    } else if (ox < mn[0] || ox > mx[0]) return -1;

    if (dy > 1e-8 || dy < -1e-8) {
        const inv = 1.0 / dy;
        let tn = (mn[1] - oy) * inv, tf = (mx[1] - oy) * inv;
        if (tn > tf) { const tmp = tn; tn = tf; tf = tmp; }
        if (tn > t0) t0 = tn;
        if (tf < t1) t1 = tf;
        if (t0 > t1) return -1;
    } else if (oy < mn[1] || oy > mx[1]) return -1;

    if (dz > 1e-8 || dz < -1e-8) {
        const inv = 1.0 / dz;
        let tn = (mn[2] - oz) * inv, tf = (mx[2] - oz) * inv;
        if (tn > tf) { const tmp = tn; tn = tf; tf = tmp; }
        if (tn > t0) t0 = tn;
        if (tf < t1) t1 = tf;
        if (t0 > t1) return -1;
    } else if (oz < mn[2] || oz > mx[2]) return -1;

    return t0;
}

export function raycastClosest(ox, oy, oz, dx, dy, dz, boxes, maxT = 40.0) {
    let bestT = maxT;
    let bestBox = null;
    for (let i = 0; i < boxes.length; i++) {
        const t = rayHitT(ox, oy, oz, dx, dy, dz, boxes[i], 0.03, bestT);
        if (t >= 0) {
            bestT = t;
            bestBox = boxes[i];
        }
    }
    return bestBox ? { t: bestT, box: bestBox, refl: bestBox.refl ?? 0.85 } : null;
}

export function countOracleOccluders(from, to, boxes = ACOUSTIC_BOXES) {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-3) return 0;
    const inv = 1.0 / dist;
    const ux = dx * inv, uy = dy * inv, uz = dz * inv;
    const lim = dist - 0.02;
    let hits = 0;
    for (let i = 0; i < boxes.length; i++) {
        if (rayHitT(from[0], from[1], from[2], ux, uy, uz, boxes[i], 0.02, lim) >= 0) {
            hits++;
        }
    }
    return hits;
}

// Maekawa-Fresnel knife-edge transmission at frequency f (Hz) for path detour deltaD (m).
export function maekawaTransmission(deltaD, freqHz) {
    const nF = (2.0 * deltaD * freqHz) / SPEED_OF_SOUND;
    if (nF <= -0.1) return 1.0;
    const attenEnergy = 1.0 / (3.0 + 20.0 * Math.max(0.0, nF));
    return Math.sqrt(Math.min(1.0, attenEnergy));
}

// Shortest 1-edge diffracted detour deltaD = min_e (|L - e| + |e - S| - |L - S|) over world probes.
function shortestDiffractionDetour(L, S, directHits, world) {
    const dDirect = Math.hypot(S[0] - L[0], S[1] - L[1], S[2] - L[2]);
    if (directHits === 0) return 0.0;

    let bestDelta = 12.0 + 4.0 * directHits;
    const probes = world.probes;
    const boxes = world.boxes;
    for (let i = 0; i < probes.length; i++) {
        const e = probes[i];
        const h1 = countOracleOccluders(L, e, boxes);
        const h2 = countOracleOccluders(e, S, boxes);
        const pen = (h1 + h2) * 3.5;
        const d1 = Math.hypot(e[0] - L[0], e[1] - L[1], e[2] - L[2]);
        const d2 = Math.hypot(S[0] - e[0], S[1] - e[1], S[2] - e[2]);
        const delta = Math.max(0.02, (d1 + d2 - dDirect) + pen);
        if (delta < bestDelta) bestDelta = delta;
    }
    return bestDelta;
}

// 128-ray x 4-bounce stochastic room impulse & early-reflection energy tracer.
function traceMultiBounceReflections(L, S, world) {
    const N = 128;
    const MAX_BOUNCES = 4;
    const CAP_R2 = 6.25;
    const reflBoxes = world.allReflectors;
    let captureEnergy = 0;
    let trappedEnergy = 0;

    for (let r = 0; r < N; r++) {
        let ox = S[0], oy = S[1], oz = S[2];
        let dx = FIB_RAYS[r * 3 + 0], dy = FIB_RAYS[r * 3 + 1], dz = FIB_RAYS[r * 3 + 2];
        let energy = 1.0;

        for (let b = 0; b < MAX_BOUNCES; b++) {
            let bestT = 80.0;
            let bestHit = null;
            let bestRefl = 0.0;
            for (let j = 0; j < reflBoxes.length; j++) {
                const box = reflBoxes[j];
                const hit = intersectBox(ox, oy, oz, dx, dy, dz, box, 0.03, bestT);
                if (hit) {
                    bestT = hit.t;
                    bestHit = hit;
                    bestRefl = box.refl;
                }
            }
            if (!bestHit) break;

            if (b >= 1) {
                const lx = L[0] - ox, ly = L[1] - oy, lz = L[2] - oz;
                const proj = Math.max(0, Math.min(bestT, lx * dx + ly * dy + lz * dz));
                const px = ox + dx * proj - L[0];
                const py = oy + dy * proj - L[1];
                const pz = oz + dz * proj - L[2];
                const d2 = px * px + py * py + pz * pz;
                if (d2 < CAP_R2) {
                    captureEnergy += energy * (1.0 - d2 / CAP_R2);
                }
            }

            ox += dx * bestT + bestHit.nx * 0.02;
            oy += dy * bestT + bestHit.ny * 0.02;
            oz += dz * bestT + bestHit.nz * 0.02;
            const dotN = dx * bestHit.nx + dy * bestHit.ny + dz * bestHit.nz;
            dx -= 2.0 * dotN * bestHit.nx;
            dy -= 2.0 * dotN * bestHit.ny;
            dz -= 2.0 * dotN * bestHit.nz;
            energy *= bestRefl;
            trappedEnergy += energy * 0.25;
        }
    }
    const directProx = 1.0 / (1.0 + 0.06 * Math.hypot(S[0] - L[0], S[1] - L[1], S[2] - L[2]));
    const earlyDensity = (captureEnergy / N) * 1.4 + (trappedEnergy / N) * 0.35 * directProx;
    return Math.max(0.0, Math.min(0.85, earlyDensity));
}

// Full ground-truth 3D wave acoustics solve for one (listener, source, freqHz, world) query.
export function solveWaveOracle(listener, source, freqHz = 500, world = DEFAULT_WORLD) {
    const hits = countOracleOccluders(listener, source, world.boxes);
    const deltaD = shortestDiffractionDetour(listener, source, hits, world);

    const t125 = hits === 0 ? 1.0 : maekawaTransmission(deltaD, 125);
    const t500 = hits === 0 ? 1.0 : maekawaTransmission(deltaD, 500);
    const t2k  = hits === 0 ? 1.0 : maekawaTransmission(deltaD, 2000);
    const t8k  = hits === 0 ? 1.0 : maekawaTransmission(deltaD, 8000);

    const diffGain = hits === 0 ? 1.0 : Math.min(1.0, 0.35 * t125 + 0.35 * t500 + 0.20 * t2k + 0.10 * t8k);
    const cutoffHz = hits === 0 ? 18000.0 : Math.max(220.0, Math.min(18000.0, (0.225 * SPEED_OF_SOUND) / Math.max(0.004, deltaD) + 180.0 * t500));
    const cutoffNorm = Math.max(0.0, Math.min(1.0, Math.log(cutoffHz / 200.0) / Math.log(20000.0 / 200.0)));
    const occMuffle = Math.max(0.0, Math.min(0.95, 1.0 - cutoffNorm));
    const wetSend = traceMultiBounceReflections(listener, source, world);

    return { hits, deltaD, diffGain, cutoffHz, cutoffNorm, occMuffle, wetSend, bands: [t125, t500, t2k, t8k] };
}
