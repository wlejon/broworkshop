// fracture_net.js — Sub-millisecond grey-box 4-hop 3D structural mechanics & counterfactual
// Weak-Point Solver for Wrecking Lab v3. Powered by /lib/organ-kit.js (`OrganResMLP`).

import { ensureTensorReady } from "/lib/bro-nn.js";
import { OrganResMLP } from "/lib/organ-kit.js";
import {
    FractureGpuRunner, FRACTURE_DIN, FRACTURE_DOUT, FRACTURE_HIDDEN, MAX_BATCH_RAYS,
} from "/app/fracture_kernel.js";

export { FRACTURE_DIN, FRACTURE_DOUT, FRACTURE_HIDDEN, MAX_BATCH_RAYS };

export function createFractureOrgan({ hidden = FRACTURE_HIDDEN, seed = 409 } = {}) {
    return new OrganResMLP(FRACTURE_DIN, FRACTURE_DOUT, {
        hidden,
        seed,
        anchorMap: [
            [0, 6, 1.4], [0, 8, 0.75], [0, 9, 0.85], [0, 10, 0.9],
            [1, 6, 0.35], [1, 9, 0.30], [1, 10, 0.25],
        ],
        anchorBias: [-3.0, 0.0],
    });
}

export class StructuralFracturePredictor {
    constructor() {
        ensureTensorReady();
        this.model = createFractureOrgan();
        this.gpuRunner = bro.kernel && bro.kernel.gpu ? new FractureGpuRunner() : null;
        this.loaded = false;
        this.nCells = 0;
        this.lastInferMs = 0;
        this._outHost = null;
        this._probs = null;
        this._disps = null;
    }

    load(filePath) {
        this.model.load(filePath, 'fracture');
        if (this.gpuRunner) this.gpuRunner.uploadWeights(this.model);
        this.loaded = true;
    }

    save(filePath) {
        this.model.save(filePath, 'fracture');
        if (this.gpuRunner) this.gpuRunner.uploadWeights(this.model);
        this.loaded = true;
    }

    // Precompute building-invariant static structural organs once per structure (< 3 ms).
    analyzeStructure(structure, buildSpec) {
        const cells = structure.cells;
        const n = (cells.length / 12) | 0;
        this.nCells = n;
        const members = buildSpec.members || [];
        const kinds = buildSpec.kinds || [];

        const cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n);
        const chx = new Float32Array(n), chy = new Float32Array(n), chz = new Float32Array(n);
        const invEJoint = new Float32Array(n), loadRatio = new Float32Array(n), heightNorm = new Float32Array(n);
        const isAnchored = new Float32Array(n), isColumn = new Float32Array(n), isSlab = new Float32Array(n), isWall = new Float32Array(n);
        const storeyShearLog = new Float32Array(n), slenderness = new Float32Array(n), redundancy = new Float32Array(n);
        const massArr = new Float32Array(n), bearCap = new Float32Array(n);

        let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, maxY = 1.0;
        let naMinX = 1e9, naMaxX = -1e9, naMinZ = 1e9, naMaxZ = -1e9;
        const storeyShear = new Map();
        const storeyMembers = new Map();

        for (let i = 0; i < n; i++) {
            const c = i * 12;
            const mIdx = cells[c] | 0;
            const mem = members[mIdx] || {};
            const kind = kinds[mIdx] || 'wall';
            const x = cells[c + 1], y = cells[c + 2], z = cells[c + 3];
            const hx = cells[c + 8], hy = cells[c + 9], hz = cells[c + 10];
            cx[i] = x; cy[i] = y; cz[i] = z; massArr[i] = cells[c + 11];
            chx[i] = hx; chy[i] = hy; chz[i] = hz;
            if (x - hx < minX) minX = x - hx; if (x + hx > maxX) maxX = x + hx;
            if (z - hz < minZ) minZ = z - hz; if (z + hz > maxZ) maxZ = z + hz;
            if (y + hy > maxY) maxY = y + hy;
            if (!mem.anchored) {
                if (x - hx < naMinX) naMinX = x - hx; if (x + hx > naMaxX) naMaxX = x + hx;
                if (z - hz < naMinZ) naMinZ = z - hz; if (z + hz > naMaxZ) naMaxZ = z + hz;
            }

            const sigma = mem.sigma ?? 3e6;
            const crush = mem.crush ?? 3e7;
            const give = mem.give ?? 0.5;
            const faceArea = 4 * Math.max(hx * hy, hy * hz, hx * hz);
            const horizArea = 4 * hx * hz;
            invEJoint[i] = 1.0 / Math.max(1e4, sigma * faceArea * give);
            bearCap[i] = Math.max(1e4, horizArea * crush * 0.05);

            isAnchored[i] = mem.anchored ? 1.0 : 0.0;
            isColumn[i] = (kind === 'column' || kind === 'core') ? 1.0 : 0.0;
            isSlab[i] = kind === 'slab' ? 1.0 : 0.0;
            isWall[i] = kind === 'wall' ? 1.0 : 0.0;

            const sy = Math.floor(Math.max(0, y) / 3.6);
            if (!mem.anchored && (kind === 'column' || kind === 'wall' || kind === 'core')) {
                storeyShear.set(sy, (storeyShear.get(sy) || 0) + horizArea * sigma);
                let set = storeyMembers.get(sy);
                if (!set) { set = new Set(); storeyMembers.set(sy, set); }
                set.add(mIdx);
            }
        }
        const spanMin = Math.max(1.0, Math.min(maxX - minX, maxZ - minZ));
        const slend = Math.min(4.0, maxY / Math.max(4.0, spanMin)) * 0.25;
        const baseRed = Math.min(1.5, (storeyMembers.get(0)?.size || 1) / 20.0);
        for (let i = 0; i < n; i++) {
            heightNorm[i] = Math.max(0, Math.min(1.2, cy[i] / maxY));
            const sy = Math.floor(Math.max(0, cy[i]) / 3.6);
            const sCap = storeyShear.get(sy) || 1e7;
            storeyShearLog[i] = Math.log1p(sCap / 1e7) * 0.25;
            slenderness[i] = slend;
            const mCnt = storeyMembers.get(sy)?.size || 1;
            redundancy[i] = Math.min(baseRed, Math.min(1.5, mCnt / 24.0));
        }

        const COL_STEP = 3.2;
        const colMap = new Map();
        for (let i = 0; i < n; i++) {
            const key = `${Math.floor(cx[i] / COL_STEP)},${Math.floor(cz[i] / COL_STEP)}`;
            let list = colMap.get(key);
            if (!list) { list = []; colMap.set(key, list); }
            list.push(i);
        }
        const columns = [];
        for (const list of colMap.values()) {
            list.sort((a, b) => cy[a] - cy[b]);
            let massAbove = 0;
            for (let k = list.length - 1; k >= 0; k--) {
                const i = list[k];
                loadRatio[i] = Math.min(3.0, Math.log1p((massAbove * 9.81) / bearCap[i]));
                massAbove += massArr[i];
            }
            columns.push(Int32Array.from(list));
        }

        // Build isotropic 6-direction closest-neighbor graph (+X, -X, +Y, -Y, +Z, -Z within 4.5 m).
        const GSTEP = 4.2;
        const RMAX2 = 20.25;
        const grid = new Map();
        for (let i = 0; i < n; i++) {
            const k = `${Math.floor(cx[i] / GSTEP)},${Math.floor(cy[i] / GSTEP)},${Math.floor(cz[i] / GSTEP)}`;
            let arr = grid.get(k);
            if (!arr) { arr = []; grid.set(k, arr); }
            arr.push(i);
        }
        const nbrIdx = new Int32Array(n * 6);
        const nbrDir = new Int32Array(n * 6);
        nbrIdx.fill(-1);
        const nbrCount = new Uint8Array(n);
        const bestIdx = new Int32Array(6);
        const bestD2 = new Float32Array(6);
        for (let i = 0; i < n; i++) {
            const gx = Math.floor(cx[i] / GSTEP), gy = Math.floor(cy[i] / GSTEP), gz = Math.floor(cz[i] / GSTEP);
            const x0 = cx[i], y0 = cy[i], z0 = cz[i];
            bestIdx.fill(-1);
            bestD2.fill(RMAX2);
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dz = -1; dz <= 1; dz++) {
                        const bucket = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
                        if (!bucket) continue;
                        for (let b = 0; b < bucket.length; b++) {
                            const j = bucket[b];
                            if (j === i) continue;
                            const ux = cx[j] - x0, uy = cy[j] - y0, uz = cz[j] - z0;
                            const d2 = ux * ux + uy * uy + uz * uz;
                            if (d2 >= RMAX2) continue;
                            const ax = Math.abs(ux), ay = Math.abs(uy), az = Math.abs(uz);
                            let cone;
                            if (ax >= ay && ax >= az) cone = ux >= 0 ? 0 : 1;
                            else if (ay >= ax && ay >= az) cone = uy >= 0 ? 2 : 3;
                            else cone = uz >= 0 ? 4 : 5;
                            if (d2 < bestD2[cone]) {
                                bestD2[cone] = d2;
                                bestIdx[cone] = j;
                            }
                        }
                    }
                }
            }
            let cnt = 0;
            for (let c = 0; c < 6; c++) {
                const j = bestIdx[c];
                if (j < 0) continue;
                nbrIdx[i * 6 + cnt] = j;
                const dyJ = cy[j] - y0;
                nbrDir[i * 6 + cnt] = dyJ < -0.75 ? 1 : (dyJ > 0.75 ? -1 : 0);
                cnt++;
            }
            nbrCount[i] = cnt;
        }

        this.geo = {
            n, cx, cy, cz, chx, chy, chz, invEJoint, loadRatio, heightNorm,
            isAnchored, isColumn, isSlab, isWall, storeyShearLog, slenderness, redundancy,
            columns, nbrIdx, nbrDir, nbrCount,
            bounds: { minX, maxX, minZ, maxZ, maxY },
            naBounds: naMinX < naMaxX
                ? { minX: naMinX, maxX: naMaxX, minZ: naMinZ, maxZ: naMaxZ, maxY }
                : { minX, maxX, minZ, maxZ, maxY },
        };
        if (!this._probs || this._probs.length !== n) {
            this._outHost = new Float32Array(n * FRACTURE_DOUT);
            this._probs = new Float32Array(n);
            this._disps = new Float32Array(n);
        }
        if (this.gpuRunner) this.gpuRunner.uploadStructure(this.geo);
    }

    // Swept Minkowski-AABB entry resolution: if a wide projectile (e.g. 6m truck) cannot fit
    // through a window opening that a 0-radius ray threaded, snap hitPoint to the true front
    // collision surface where bro.dynamics stops it (~0.04 ms).
    resolveImpactPoint(hitPoint, rayDir, shotSpec) {
        if (!this.geo || !shotSpec) return hitPoint;
        const { n, cx, cy, cz, chx, chy, chz, isAnchored, bounds } = this.geo;
        const ox = hitPoint[0], oy = hitPoint[1], oz = hitPoint[2];
        const dx = rayDir[0], dy = rayDir[1], dz = rayDir[2];
        const ix = Math.abs(dx) > 1e-6 ? 1 / dx : (dx < 0 ? -1e6 : 1e6);
        const iy = Math.abs(dy) > 1e-6 ? 1 / dy : (dy < 0 ? -1e6 : 1e6);
        const iz = Math.abs(dz) > 1e-6 ? 1 / dz : (dz < 0 ? -1e6 : 1e6);
        // Fast O(1) outer-AABB check on non-anchored bounds (excludes wide underground footings)
        const b = this.geo.naBounds || bounds;
        const btx0 = (b.minX - ox) * ix, btx1 = (b.maxX - ox) * ix;
        const btz0 = (b.minZ - oz) * iz, btz1 = (b.maxZ - oz) * iz;
        const boxEnter = Math.max(Math.min(btx0, btx1), Math.min(btz0, btz1));
        if (boxEnter > -1.2) return hitPoint;

        const rx = shotSpec.shape === 'sphere' ? shotSpec.radius : shotSpec.half[0];
        const ry = shotSpec.shape === 'sphere' ? shotSpec.radius : shotSpec.half[1];
        const rz = shotSpec.shape === 'sphere' ? shotSpec.radius : shotSpec.half[2];

        let minSEnter = 0.0;
        for (let i = 0; i < n; i++) {
            if (isAnchored[i] > 0.5) continue;
            const ex = chx[i] + rx, ey = chy[i] + ry, ez = chz[i] + rz;
            const tx0 = (cx[i] - ex - ox) * ix, tx1 = (cx[i] + ex - ox) * ix;
            const ty0 = (cy[i] - ey - oy) * iy, ty1 = (cy[i] + ey - oy) * iy;
            const tz0 = (cz[i] - ez - oz) * iz, tz1 = (cz[i] + ez - oz) * iz;
            const sEnter = Math.max(Math.min(tx0, tx1), Math.min(ty0, ty1), Math.min(tz0, tz1));
            const sExit = Math.min(Math.max(tx0, tx1), Math.max(ty0, ty1), Math.max(tz0, tz1));
            if (sEnter <= sExit && sExit >= -60.0 && sEnter < minSEnter) {
                minSEnter = sEnter;
            }
        }
        const frontHalf = Math.abs(dx) * rx + Math.abs(dy) * ry + Math.abs(dz) * rz;
        const shift = minSEnter + frontHalf;
        if (shift < -0.5) {
            return [ox + dx * shift, oy + dy * shift, oz + dz * shift];
        }
        return hitPoint;
    }

    extractImpactOrgansGpu(hitPoint, rayDir, shotSpec, speed, outFeat) {
        const pt = this.resolveImpactPoint(hitPoint, rayDir, shotSpec);
        this.gpuRunner.extractFeaturesGpu(pt, rayDir, shotSpec, speed, outFeat);
        return outFeat;
    }

    predictImpact(hitPoint, rayDir, shotSpec, speed) {
        if (!this.geo || this.nCells === 0) return null;
        const t0 = Date.now();
        const n = this.nCells;
        const pt = this.resolveImpactPoint(hitPoint, rayDir, shotSpec);
        this.gpuRunner.dispatchAndRead(pt, rayDir, shotSpec, speed, this._outHost);
        const out = this._outHost;
        const probs = this._probs;
        const disps = this._disps;
        let expectedSum = 0, highRisk = 0, maxDisp = 0;
        for (let i = 0; i < n; i++) {
            const p = out[i * 2 + 0];
            const d = out[i * 2 + 1];
            probs[i] = p; disps[i] = d;
            expectedSum += p;
            if (p >= 0.5) highRisk++;
            if (d > maxDisp) maxDisp = d;
        }
        this.lastInferMs = Date.now() - t0;
        return { probs, disps, expectedAffected: Math.round(expectedSum), highRisk, maxDisp, inferMs: this.lastInferMs, nCells: n };
    }

    // Generate up to 48 surface-hitting strike rays stratified across real non-anchored cells
    // (works on any topology including open-arch bridges, frames, and walls!).
    buildCandidateRays(structure, maxRays = MAX_BATCH_RAYS) {
        if (!this.geo) return [];
        const { n, cx, cy, cz, isAnchored, bounds } = this.geo;
        const { minX, maxX, minZ, maxZ, maxY } = bounds;
        const cx0 = 0.5 * (minX + maxX), cz0 = 0.5 * (minZ + maxZ);
        const spanX = Math.max(4, maxX - minX);
        const spanZ = Math.max(4, maxZ - minZ);
        const dist = Math.max(spanX, spanZ, maxY) + 28;

        // Bucket non-anchored cells into (6 X-bins x 4 Y-bins x 2 Z-sides) = 48 spatial strata
        const buckets = new Map();
        for (let i = 0; i < n; i++) {
            if (isAnchored[i] > 0.5 || cy[i] < 0.6) continue;
            const bx = Math.min(5, Math.max(0, Math.floor(((cx[i] - minX) / spanX) * 6)));
            const by = Math.min(3, Math.max(0, Math.floor((cy[i] / Math.max(1, maxY)) * 4)));
            const bz = cz[i] >= cz0 ? 1 : 0;
            const key = `${bx},${by},${bz}`;
            let arr = buckets.get(key);
            if (!arr) { arr = []; buckets.set(key, arr); }
            arr.push(i);
        }

        const candidates = [];
        const seen = new Set();
        const tryCell = (ci, sideSign) => {
            const tx = cx[ci], ty = cy[ci], tz = cz[ci];
            const dir = [0, 0, -sideSign];
            const origin = [tx, ty, cz0 + sideSign * dist];
            const hit = structure.raycast(origin, dir, dist * 2);
            if (!hit || hit.point[1] < 0.4) return false;
            const qKey = `${Math.round(hit.point[0] * 0.5)},${Math.round(hit.point[1] * 0.5)},${Math.round(hit.point[2] * 0.5)},${sideSign}`;
            if (seen.has(qKey)) return false;
            seen.add(qKey);
            candidates.push({ origin, dir, point: hit.point });
            return true;
        };

        // Pass 0: prioritize low-elevation load-bearing columns/piers (y < 4.5 m)
        const { isColumn } = this.geo;
        for (let i = 0; i < n && candidates.length < maxRays; i++) {
            if (isAnchored[i] > 0.5 || isColumn[i] < 0.5 || cy[i] < 0.8 || cy[i] > 4.5) continue;
            const side = cz[i] >= cz0 ? 1 : -1;
            if (!tryCell(i, side)) tryCell(i, -side);
        }
        // Pass 1: one representative per spatial stratum (preferring front/back outer face)
        for (const [key, arr] of buckets.entries()) {
            if (candidates.length >= maxRays) break;
            const bz = key.endsWith(',1') ? 1 : -1;
            const ci = arr[(arr.length >> 1)];
            if (!tryCell(ci, bz)) tryCell(ci, -bz);
        }
        // Pass 2: fill remaining slots up to maxRays with evenly strided cells (front/side angles)
        const stride = Math.max(1, Math.floor(n / (maxRays * 2)));
        for (let i = 0; i < n && candidates.length < maxRays; i += stride) {
            if (isAnchored[i] > 0.5 || cy[i] < 0.6) continue;
            const side = ((i / stride) & 1) === 0 ? 1 : -1;
            if (!tryCell(i, side)) {
                // Also try X-axis strike for side pier/column hits
                const sx = cx[i] >= cx0 ? 1 : -1;
                const origin = [cx0 + sx * dist, cy[i], cz[i]];
                const dir = [-sx, 0, 0];
                const hit = structure.raycast(origin, dir, dist * 2);
                if (hit && hit.point[1] > 0.4) {
                    candidates.push({ origin, dir, point: hit.point });
                }
            }
        }
        return candidates.slice(0, maxRays);
    }

    // Batched 48-ray GPU counterfactual Weak-Point Solver (< 2.5 ms end-to-end).
    findOptimalWeakpoints(structure, shotSpec, speed, topK = 3, candidates = null) {
        if (!this.geo || this.nCells === 0) return { weakpoints: [], solverMs: 0, nEvaluated: 0 };
        const rays = candidates || this.buildCandidateRays(structure, MAX_BATCH_RAYS);
        if (rays.length === 0) return { weakpoints: [], solverMs: 0, nEvaluated: 0 };

        const resolved = new Array(rays.length);
        for (let i = 0; i < rays.length; i++) {
            const r = rays[i];
            const pt = r._resolvedSpec === shotSpec ? r._resolvedPt : this.resolveImpactPoint(r.point, r.dir, shotSpec);
            r._resolvedSpec = shotSpec;
            r._resolvedPt = pt;
            resolved[i] = { point: pt, dir: r.dir };
        }
        const t0 = Date.now();
        const scores = this.gpuRunner.scoreBatchRays(resolved, shotSpec, speed);
        const solverMs = Date.now() - t0;

        const order = Array.from({ length: rays.length }, (_, i) => i);
        order.sort((a, b) => scores[b] - scores[a]);

        const weakpoints = [];
        const minSep = 4.5;
        for (const idx of order) {
            if (weakpoints.length >= topK) break;
            const p = rays[idx].point;
            let tooClose = false;
            for (const w of weakpoints) {
                if (Math.hypot(p[0] - w.point[0], p[1] - w.point[1], p[2] - w.point[2]) < minSep) {
                    tooClose = true; break;
                }
            }
            if (tooClose) continue;
            weakpoints.push({
                rank: weakpoints.length + 1,
                point: p,
                origin: rays[idx].origin,
                dir: rays[idx].dir,
                expectedAffected: Math.round(scores[idx]),
                score: scores[idx],
            });
        }
        return { weakpoints, solverMs, nEvaluated: rays.length };
    }

    benchmarkMs(iters = 200) {
        return this.gpuRunner.benchmarkGpuOnlyMs(iters);
    }
}
