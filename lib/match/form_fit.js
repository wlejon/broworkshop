// form_fit.js — Differentiable 3D skeletal-graph SDF fitting + geodesic bone-heat rigging.
//
// Fits `flesh.bk`'s morphological @knobs mesh-free on the GPU against surface +
// narrow-band + free-space samples of any target 3D Mesh, extracts a watertight
// world-space Mesh via `Mesh.surfaceNets(..., { min, max })`, and binds it to
// the skeleton with surface-geodesic `bro.rigging.computeWeights(..., { method: 'boneHeat' })`.
import { knobFitter, scouting } from '/lib/fit.js';
import { fitStore, sourceHash } from '/lib/match/store.js';

export const FORM_KNOBS = [
    'R_TORSO', 'R_HEAD', 'R_UPPER', 'R_LOWER', 'R_TAIL',
    'TAPER_TORSO', 'TAPER_LIMB', 'ASPECT_TORSO_Y', 'ASPECT_LIMB_Z',
    'BULGE_TORSO', 'BULGE_UPPER', 'BULGE_LOWER', 'SPINE_ARCH', 'MELT',
];

const FORM_SPEC = {
    R_TORSO:        { value: 1.0,  log: true, min: 0.25, max: 3.0,  lr: 0.06 },
    R_HEAD:         { value: 1.0,  log: true, min: 0.25, max: 3.0,  lr: 0.06 },
    R_UPPER:        { value: 1.0,  log: true, min: 0.25, max: 3.0,  lr: 0.06 },
    R_LOWER:        { value: 1.0,  log: true, min: 0.25, max: 3.0,  lr: 0.06 },
    R_TAIL:         { value: 1.0,  log: true, min: 0.20, max: 3.0,  lr: 0.06 },
    TAPER_TORSO:    { value: 1.0,  log: true, min: 0.35, max: 2.2,  lr: 0.05 },
    TAPER_LIMB:     { value: 1.0,  log: true, min: 0.35, max: 2.2,  lr: 0.05 },
    ASPECT_TORSO_Y: { value: 1.0,  log: true, min: 0.45, max: 2.4,  lr: 0.05 },
    ASPECT_LIMB_Z:  { value: 1.0,  log: true, min: 0.50, max: 2.0,  lr: 0.05 },
    BULGE_TORSO:    { value: 0.12, min: -0.35, max: 0.75, lr: 0.04 },
    BULGE_UPPER:    { value: 0.12, min: -0.35, max: 0.75, lr: 0.04 },
    BULGE_LOWER:    { value: 0.08, min: -0.35, max: 0.75, lr: 0.04 },
    SPINE_ARCH:     { value: 0.0,  min: -0.25, max: 0.25, lr: 0.03 },
    MELT:           { value: 0.06, log: true, min: 0.01, max: 0.30, lr: 0.04 },
};

const FORM_SCOUTS = {
    neutral: { R_TORSO: 1.0,  R_HEAD: 1.0,  R_UPPER: 1.0,  R_LOWER: 1.0,  MELT: 0.06 },
    stocky:  { R_TORSO: 1.35, R_HEAD: 1.25, R_UPPER: 1.30, R_LOWER: 1.20, ASPECT_TORSO_Y: 1.25, MELT: 0.09 },
    slender: { R_TORSO: 0.72, R_HEAD: 0.78, R_UPPER: 0.72, R_LOWER: 0.68, ASPECT_TORSO_Y: 0.85, MELT: 0.04 },
};

let cachedMod = null;
let cachedSrc = null;

export async function loadFleshKernel() {
    if (cachedMod) return { mod: cachedMod, src: cachedSrc };
    const src = await (await fetch('/lib/match/flesh.bk')).text();
    const mod = bro.kernel.compile(src, { file: '/lib/match/flesh.bk', runtimeKnobs: true });
    cachedSrc = src;
    cachedMod = mod;
    return { mod, src };
}

/**
 * Pack a bone-segment descriptor array into:
 *   - `boneData` (Float32Array, stride 10 per segment for `flesh.bk`)
 *   - `skeleton` (`bro.rigging.Skeleton` with explicit leaf tip joints so
 *     `boneHeatWeights` maps every segment head->tail accurately)
 *   - `bounds` (`{ min, max }` padded world AABB)
 *
 * Each descriptor in `segments`:
 *   `{ name, parent, head: [x,y,z], tail: [x,y,z], group?: 0..4, r0?: number, r1?: number, aspect?: number }`
 */
export function packBoneSegments(segments, pad = 0.22) {
    const nBones = segments.length;
    const boneData = new Float32Array(nBones * 10);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];

    const hasChild = new Uint8Array(nBones);
    for (let i = 0; i < nBones; i++) {
        const s = segments[i];
        if (s.parent >= 0 && s.parent < nBones) hasChild[s.parent] = 1;
        const r0 = s.r0 ?? 0.12;
        const r1 = s.r1 ?? r0;
        const rPad = Math.max(r0, r1) * 1.8 + pad;
        boneData[i * 10 + 0] = s.head[0];
        boneData[i * 10 + 1] = s.head[1];
        boneData[i * 10 + 2] = s.head[2];
        boneData[i * 10 + 3] = s.tail[0];
        boneData[i * 10 + 4] = s.tail[1];
        boneData[i * 10 + 5] = s.tail[2];
        boneData[i * 10 + 6] = s.group ?? 0;
        boneData[i * 10 + 7] = r0;
        boneData[i * 10 + 8] = r1;
        boneData[i * 10 + 9] = s.aspect ?? 1.0;

        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], s.head[k] - rPad, s.tail[k] - rPad);
            max[k] = Math.max(max[k], s.head[k] + rPad, s.tail[k] + rPad);
        }
    }

    // Build Skeleton in parent-before-child order, adding explicit tip bones
    // for every leaf segment so bone_heat's head->firstChild matches tail.
    const skelBones = [];
    for (let i = 0; i < nBones; i++) {
        const s = segments[i];
        const p = s.parent ?? -1;
        const pHead = p >= 0 ? segments[p].head : [0, 0, 0];
        skelBones.push({
            name: s.name || `bone_${i}`,
            parent: p,
            localT: [s.head[0] - pHead[0], s.head[1] - pHead[1], s.head[2] - pHead[2]],
        });
    }
    for (let i = 0; i < nBones; i++) {
        if (!hasChild[i]) {
            const s = segments[i];
            skelBones.push({
                name: `${s.name || `bone_${i}`}_tip`,
                parent: i,
                localT: [s.tail[0] - s.head[0], s.tail[1] - s.head[1], s.tail[2] - s.head[2]],
            });
        }
    }
    const skeleton = bro.rigging.Skeleton.fromBones(skelBones);
    return { boneData, nBones, skeleton, bounds: { min, max } };
}

function makeRng(seed = 1337) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return (s >>> 8) / 16777216;
    };
}

/**
 * Sample surface, narrow-band (+/- eps along outward normal), and free-space
 * signed-distance points from a target closed 3D Mesh.
 * Returns `{ samples: Float32Array (stride 8), nSamples, bounds }`.
 */
export function sampleTargetMesh(targetMesh, opts = {}) {
    const nSurface = opts.nSurface ?? 900;
    const nBand = opts.nBand ?? 900;
    const nFree = opts.nFree ?? 450;
    const bandEps = opts.bandEps ?? 0.035;
    const rand = makeRng(opts.seed ?? 42);

    const pos = targetMesh.positions;
    const idx = targetMesh.indices;
    const nTris = (idx.length / 3) | 0;
    const bvh = new bro.mesh.MeshBVH(targetMesh);
    const bb = bvh.bounds();

    // Area-weighted triangle CDF for uniform surface sampling.
    const cdf = new Float64Array(nTris);
    let totalArea = 0;
    for (let t = 0; t < nTris; t++) {
        const i0 = idx[t * 3] * 3, i1 = idx[t * 3 + 1] * 3, i2 = idx[t * 3 + 2] * 3;
        const e1x = pos[i1] - pos[i0], e1y = pos[i1 + 1] - pos[i0 + 1], e1z = pos[i1 + 2] - pos[i0 + 2];
        const e2x = pos[i2] - pos[i0], e2y = pos[i2 + 1] - pos[i0 + 1], e2z = pos[i2 + 2] - pos[i0 + 2];
        const cx = e1y * e2z - e1z * e2y;
        const cy = e1z * e2x - e1x * e2z;
        const cz = e1x * e2y - e1y * e2x;
        totalArea += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
        cdf[t] = totalArea;
    }

    const pickTri = () => {
        const u = rand() * totalArea;
        let lo = 0, hi = nTris - 1;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (cdf[mid] < u) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    };

    const sampleTri = (t) => {
        const i0 = idx[t * 3] * 3, i1 = idx[t * 3 + 1] * 3, i2 = idx[t * 3 + 2] * 3;
        let u = rand(), v = rand();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const w = 1 - u - v;
        const px = w * pos[i0] + u * pos[i1] + v * pos[i2];
        const py = w * pos[i0 + 1] + u * pos[i1 + 1] + v * pos[i2 + 1];
        const pz = w * pos[i0 + 2] + u * pos[i1 + 2] + v * pos[i2 + 2];
        const e1x = pos[i1] - pos[i0], e1y = pos[i1 + 1] - pos[i0 + 1], e1z = pos[i1 + 2] - pos[i0 + 2];
        const e2x = pos[i2] - pos[i0], e2y = pos[i2 + 1] - pos[i0 + 1], e2z = pos[i2 + 2] - pos[i0 + 2];
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        return [px, py, pz, nx / nl, ny / nl, nz / nl];
    };

    const nSamples = nSurface + nBand + nFree;
    const samples = new Float32Array(nSamples * 8);
    let cursor = 0;
    const push = (px, py, pz, d, nx, ny, nz, weight) => {
        const o = cursor++ * 8;
        samples[o + 0] = px; samples[o + 1] = py; samples[o + 2] = pz;
        samples[o + 3] = d;
        samples[o + 4] = nx; samples[o + 5] = ny; samples[o + 6] = nz;
        samples[o + 7] = weight;
    };

    for (let i = 0; i < nSurface; i++) {
        const [px, py, pz, nx, ny, nz] = sampleTri(pickTri());
        push(px, py, pz, 0.0, nx, ny, nz, 1.5);
    }

    for (let i = 0; i < nBand; i++) {
        const [px, py, pz, nx, ny, nz] = sampleTri(pickTri());
        const sign = (i & 1) ? 1.0 : -1.0;
        const eps = bandEps * (0.4 + 0.8 * rand());
        const qx = px + sign * eps * nx;
        const qy = py + sign * eps * ny;
        const qz = pz + sign * eps * nz;
        // Verify exact closest distance via BVH so concave crevices don't overestimate.
        const hit = bvh.closestPoint(qx, qy, qz);
        if (hit && hit.hit) {
            const dx = qx - hit.point[0], dy = qy - hit.point[1], dz = qz - hit.point[2];
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            const dot = dx * hit.normal[0] + dy * hit.normal[1] + dz * hit.normal[2];
            push(qx, qy, qz, dot >= 0 ? dist : -dist, 0, 0, 0, 1.0);
        } else {
            push(qx, qy, qz, sign * eps, 0, 0, 0, 1.0);
        }
    }

    const padX = Math.max(0.18, bb.extentX * 0.25);
    const padY = Math.max(0.18, bb.extentY * 0.25);
    const padZ = Math.max(0.18, bb.extentZ * 0.25);
    for (let i = 0; i < nFree; i++) {
        const qx = (bb.minX - padX) + rand() * (bb.extentX + 2 * padX);
        const qy = (bb.minY - padY) + rand() * (bb.extentY + 2 * padY);
        const qz = (bb.minZ - padZ) + rand() * (bb.extentZ + 2 * padZ);
        const hit = bvh.closestPoint(qx, qy, qz);
        if (hit && hit.hit) {
            const dx = qx - hit.point[0], dy = qy - hit.point[1], dz = qz - hit.point[2];
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            const dot = dx * hit.normal[0] + dy * hit.normal[1] + dz * hit.normal[2];
            push(qx, qy, qz, dot >= 0 ? dist : -dist, 0, 0, 0, 0.5);
        } else {
            push(qx, qy, qz, 0.5, 0, 0, 0, 0.2);
        }
    }

    return {
        samples,
        nSamples: cursor,
        bounds: {
            min: [bb.minX - padX, bb.minY - padY, bb.minZ - padZ],
            max: [bb.maxX + padX, bb.maxY + padY, bb.maxZ + padZ],
        },
    };
}

/**
 * Evaluate `flesh.bk` on a 3D GPU grid, extract a world-space watertight Mesh
 * via `Mesh.surfaceNets(..., bounds)`, and bind geodesic weights via
 * `bro.rigging.computeWeights(..., { method: 'boneHeat' })`.
 */
export async function buildFleshMesh(knobs, skeletonSegments, opts = {}) {
    const { mod } = await loadFleshKernel();
    const { boneData, nBones, skeleton, bounds: segBounds } = packBoneSegments(skeletonSegments, opts.pad ?? 0.22);
    const bounds = opts.bounds ?? segBounds;
    const res = opts.resolution ?? [48, 44, 48];
    const gx = Array.isArray(res) ? res[0] : res;
    const gy = Array.isArray(res) ? res[1] : res;
    const gz = Array.isArray(res) ? res[2] : res;
    const nCells = gx * gy * gz;

    const dx = (bounds.max[0] - bounds.min[0]) / Math.max(1, gx - 1);
    const dy = (bounds.max[1] - bounds.min[1]) / Math.max(1, gy - 1);
    const dz = (bounds.max[2] - bounds.min[2]) / Math.max(1, gz - 1);

    const kEval = mod.kernel('eval_grid');
    kEval.setKnobs(knobs);

    const gpuBones = bro.kernel.createBuffer(boneData.byteLength);
    gpuBones.write(boneData);
    const gpuSdf = bro.kernel.createBuffer(nCells * 4);
    kEval.dispatch(
        nCells,
        gpuBones, nBones,
        gx, gy, gz,
        bounds.min[0], bounds.min[1], bounds.min[2],
        dx, dy, dz,
        gpuSdf,
    );
    const sdf = gpuSdf.read(new Float32Array(nCells));
    gpuBones.destroy();
    gpuSdf.destroy();

    const mesh = bro.mesh.Mesh.surfaceNets(sdf, gx, gy, gz, 0.0, bounds);
    mesh.computeNormals();

    const rigRes = bro.rigging.computeWeights(mesh, skeleton, {
        method: opts.weightMethod ?? 'boneHeat',
        smoothIterations: opts.smoothIterations ?? 2,
    });
    return {
        mesh,
        skeleton,
        skin: rigRes.skin,
        methodUsed: rigRes.methodUsed,
        warnings: rigRes.warnings,
        bounds,
        knobs: { ...knobs },
    };
}

/**
 * Fit `flesh.bk`'s morphological @knobs to a target 3D Mesh on the GPU using
 * `knobFitter` + `scouting`, then synthesize and geodesically bone-heat rig
 * the resulting watertight mesh.
 */
export async function fitForm(targetMesh, skeletonSegments, opts = {}) {
    const { mod, src } = await loadFleshKernel();
    const { boneData, nBones, bounds: segBounds } = packBoneSegments(skeletonSegments, opts.pad ?? 0.22);
    const { samples, nSamples, bounds: sampleBounds } = sampleTargetMesh(targetMesh, opts);
    const bounds = opts.bounds ?? {
        min: [0, 1, 2].map((k) => Math.min(segBounds.min[k], sampleBounds.min[k])),
        max: [0, 1, 2].map((k) => Math.max(segBounds.max[k], sampleBounds.max[k])),
    };

    const cacheKey = opts.storeKey ? `form:${opts.storeKey}:${sourceHash(src)}` : null;
    const store = cacheKey ? fitStore(opts.storePath) : null;
    if (store && !opts.refit) {
        const hit = store.get(cacheKey);
        if (hit && hit.knobs) {
            const built = await buildFleshMesh(hit.knobs, skeletonSegments, { ...opts, bounds });
            return { ...built, loss: hit.loss, initialLoss: hit.initialLoss, from: hit.from, stored: true };
        }
    }

    const gpuBones = bro.kernel.createBuffer(boneData.byteLength);
    gpuBones.write(boneData);
    const gpuSamples = bro.kernel.createBuffer(samples.byteLength);
    gpuSamples.write(samples);
    const gpuLoss = bro.kernel.createBuffer(4);
    const zeroF = new Float32Array(1);
    const lossOut = new Float32Array(1);
    const kLoss = mod.kernel('eval_loss');
    const invN = 1.0 / nSamples;

    const evalLoss = (vals) => {
        kLoss.setKnobs(vals);
        gpuLoss.write(zeroF);
        kLoss.dispatch(nSamples, gpuBones, nBones, gpuSamples, invN, gpuLoss);
        gpuLoss.read(lossOut);
        return lossOut[0];
    };

    const initialKnobs = Object.fromEntries(Object.entries(FORM_SPEC).map(([k, s]) => [k, s.value]));
    const initialLoss = evalLoss(initialKnobs);

    const makeFit = (start) => {
        const spec = {};
        for (const [k, s] of Object.entries(FORM_SPEC)) {
            spec[k] = { ...s, value: start[k] ?? s.value };
        }
        return knobFitter(mod, 'sample_loss', spec, { lr: opts.lr ?? 0.05 });
    };

    const sc = scouting(opts.starts ?? FORM_SCOUTS, makeFit, {
        scoutSteps: opts.scoutSteps ?? 35,
        steps: opts.steps ?? 110,
        finalists: opts.finalists ?? 2,
    });

    let bestLoss = Infinity;
    let bestKnobs = { ...initialKnobs };
    let guard = sc.total + 20;
    while (guard-- > 0) {
        const l = evalLoss(sc.fit.values);
        if (Number.isFinite(l) && l < bestLoss) {
            bestLoss = l;
            bestKnobs = { ...sc.fit.values };
        }
        const action = sc.advance(l);
        if (action === 'done') break;
        if (action === 'step') sc.fit.step(nSamples, gpuBones, nBones, gpuSamples);
    }

    gpuBones.destroy();
    gpuSamples.destroy();
    gpuLoss.destroy();

    if (store) {
        store.put(cacheKey, { knobs: bestKnobs, loss: bestLoss, initialLoss, from: sc.from });
    }

    const built = await buildFleshMesh(bestKnobs, skeletonSegments, { ...opts, bounds });
    return {
        ...built,
        loss: bestLoss,
        initialLoss,
        from: sc.from,
        scouts: sc.scouts,
        stored: false,
    };
}
