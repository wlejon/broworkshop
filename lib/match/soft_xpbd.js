// soft_xpbd.js — Graph-colored parallel GPU XPBD deformable cloth/soft-tissue
// solver coupled two-way to `bro.dynamics` (`box3d`), plus differentiable drape
// compliance calibration (`fitSoftMaterial`).
import { knobFitter } from '/lib/fit.js';

let cachedMod = null;
let cachedSrc = null;

export async function loadSoftXpbdKernel() {
    if (cachedMod) return { mod: cachedMod, src: cachedSrc };
    const src = await (await fetch('/lib/match/soft_xpbd.bk')).text();
    const mod = bro.kernel.compile(src, { file: '/lib/match/soft_xpbd.bk', runtimeKnobs: true });
    cachedSrc = src;
    cachedMod = mod;
    return { mod, src };
}

/**
 * Extract unique triangle-edge stretch constraints and cross-edge bending
 * constraints from any indexed `bro.mesh.Mesh`.
 */
export function extractMeshConstraints(mesh) {
    const pos = mesh.positions;
    const idx = mesh.indices;
    const edgeMap = new Map();
    const stretch = [];
    const bend = [];

    const edgeKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
    const dist = (a, b) => {
        const dx = pos[a * 3] - pos[b * 3];
        const dy = pos[a * 3 + 1] - pos[b * 3 + 1];
        const dz = pos[a * 3 + 2] - pos[b * 3 + 2];
        return Math.hypot(dx, dy, dz);
    };

    for (let t = 0; t + 2 < idx.length; t += 3) {
        const tri = [idx[t], idx[t + 1], idx[t + 2]];
        for (let e = 0; e < 3; e++) {
            const a = tri[e];
            const b = tri[(e + 1) % 3];
            const opp = tri[(e + 2) % 3];
            const key = edgeKey(a, b);
            const prevOpp = edgeMap.get(key);
            if (prevOpp === undefined) {
                edgeMap.set(key, opp);
                const len = dist(a, b);
                if (len > 1e-6) stretch.push([a, b, len]);
            } else if (prevOpp !== opp) {
                const blen = dist(prevOpp, opp);
                if (blen > 1e-6) bend.push([prevOpp, opp, blen]);
            }
        }
    }
    return { stretch, bend };
}

/**
 * Degree-ordered greedy graph coloring of vertex-pair constraints.
 * Every color bucket is guaranteed vertex-disjoint (0 shared vertices),
 * enabling 100% race-free parallel Gauss-Seidel XPBD on the GPU.
 */
export function colorConstraints(constraints, nVerts) {
    const degree = new Int32Array(nVerts);
    for (let c = 0; c < constraints.length; c++) {
        degree[constraints[c][0]]++;
        degree[constraints[c][1]]++;
    }
    const order = Array.from({ length: constraints.length }, (_, i) => i);
    order.sort((a, b) => {
        const da = degree[constraints[a][0]] + degree[constraints[a][1]];
        const db = degree[constraints[b][0]] + degree[constraints[b][1]];
        return db - da;
    });

    const colorUsedByVert = [];
    const buckets = [];
    for (const ci of order) {
        const [u, v] = constraints[ci];
        let assigned = -1;
        for (let col = 0; col < buckets.length; col++) {
            const used = colorUsedByVert[col];
            if (!used[u] && !used[v]) {
                used[u] = 1;
                used[v] = 1;
                buckets[col].push(constraints[ci]);
                assigned = col;
                break;
            }
        }
        if (assigned < 0) {
            const used = new Uint8Array(nVerts);
            used[u] = 1;
            used[v] = 1;
            colorUsedByVert.push(used);
            buckets.push([constraints[ci]]);
        }
    }
    return buckets;
}

/** Verify 0 intra-color vertex conflicts across all color buckets. */
export function verifyColoring(colorBuckets) {
    let conflicts = 0;
    let totalConstraints = 0;
    for (const bucket of colorBuckets) {
        const seen = new Set();
        for (const [u, v] of bucket) {
            totalConstraints++;
            if (seen.has(u)) conflicts++;
            if (seen.has(v)) conflicts++;
            seen.add(u);
            seen.add(v);
        }
    }
    return { conflicts, colorCount: colorBuckets.length, totalConstraints };
}

/**
 * Parallel GPU XPBD cloth & soft-tissue simulation coupled two-way to `box3d`.
 */
export class SoftXpbd {
    constructor(mod, mesh, opts = {}) {
        this.mod = mod;
        this.mesh = mesh;
        this.nVerts = mesh.vertexCount;
        this.gravity = opts.gravity ?? [0, -9.81, 0];
        this.groundY = opts.groundY ?? -1e6;
        this.thickness = opts.thickness ?? 0.015;
        this.substeps = opts.substeps ?? 8;
        this.iterations = opts.iterations ?? 2;
        this.totalMass = opts.totalMass ?? 2.5;
        this.knobs = {
            COMPLIANCE_STRETCH: opts.complianceStretch ?? 1e-5,
            COMPLIANCE_BEND: opts.complianceBend ?? 4e-3,
            DAMPING: opts.damping ?? 0.02,
            FRICTION: opts.friction ?? 0.35,
        };

        const initPos = new Float32Array(mesh.positions);
        const initVel = new Float32Array(this.nVerts * 3);
        const vertMass = this.totalMass / Math.max(1, this.nVerts);
        this.invMassHost = new Float32Array(this.nVerts).fill(1.0 / vertMass);
        if (opts.pinned) {
            for (const vi of opts.pinned) {
                if (vi >= 0 && vi < this.nVerts) this.invMassHost[vi] = 0.0;
            }
        }
        if (opts.invMass) {
            this.invMassHost.set(opts.invMass);
        }

        const { stretch, bend } = extractMeshConstraints(mesh);
        this.stretchRaw = stretch;
        const stretchBuckets = colorConstraints(stretch, this.nVerts);
        const bendBuckets = colorConstraints(bend, this.nVerts);
        this.stretchBuckets = stretchBuckets;
        this.bendBuckets = bendBuckets;

        // Pack all color buckets contiguously into GPU buffers
        const allGroups = [];
        let totalC = 0;
        for (const b of stretchBuckets) {
            allGroups.push({ offset: totalC, count: b.length, isBend: 0 });
            totalC += b.length;
        }
        for (const b of bendBuckets) {
            allGroups.push({ offset: totalC, count: b.length, isBend: 1 });
            totalC += b.length;
        }
        this.groups = allGroups;
        this.nConstraints = Math.max(1, totalC);

        const pairsArr = new Float32Array(this.nConstraints * 2);
        const restArr = new Float32Array(this.nConstraints);
        let cursor = 0;
        for (const bucket of [...stretchBuckets, ...bendBuckets]) {
            for (const [u, v, rest] of bucket) {
                pairsArr[cursor * 2 + 0] = u;
                pairsArr[cursor * 2 + 1] = v;
                restArr[cursor] = rest;
                cursor++;
            }
        }

        this.bufPos = bro.kernel.createBuffer(initPos.byteLength);
        this.bufPos.write(initPos);
        this.bufPred = bro.kernel.createBuffer(initPos.byteLength);
        this.bufPred.write(initPos);
        this.bufVel = bro.kernel.createBuffer(initVel.byteLength);
        this.bufVel.write(initVel);
        this.bufInvMass = bro.kernel.createBuffer(this.invMassHost.byteLength);
        this.bufInvMass.write(this.invMassHost);
        this.bufPairs = bro.kernel.createBuffer(pairsArr.byteLength);
        this.bufPairs.write(pairsArr);
        this.bufRest = bro.kernel.createBuffer(restArr.byteLength);
        this.bufRest.write(restArr);
        this.bufLambdas = bro.kernel.createBuffer(this.nConstraints * 4);
        this.bufDeltaP = bro.kernel.createBuffer(this.nVerts * 4 * 4);

        this.maxColliders = 32;
        this.colliderHost = new Float32Array(this.maxColliders * 8);
        this.bufColliders = bro.kernel.createBuffer(this.colliderHost.byteLength);
        this.posOut = new Float32Array(this.nVerts * 3);
        this.deltaOut = new Float32Array(this.nVerts * 4);

        this.kPredict = mod.kernel('xpbd_predict');
        this.kZeroLam = mod.kernel('xpbd_zero_lambdas');
        this.kSolve = mod.kernel('xpbd_solve_color');
        this.kCollide = mod.kernel('xpbd_collide_bodies');
        this.kFinalize = mod.kernel('xpbd_finalize');
        this.setKnobs(this.knobs);

        this.coupledBodies = [];
    }

    static async create(mesh, opts = {}) {
        const { mod } = await loadSoftXpbdKernel();
        return new SoftXpbd(mod, mesh, opts);
    }

    setKnobs(vals) {
        Object.assign(this.knobs, vals);
        this.kPredict.setKnobs(this.knobs);
        this.kSolve.setKnobs(this.knobs);
        this.kCollide.setKnobs(this.knobs);
    }

    verifyColoring() {
        const s = verifyColoring(this.stretchBuckets);
        const b = verifyColoring(this.bendBuckets);
        return {
            conflicts: s.conflicts + b.conflicts,
            stretchColors: s.colorCount,
            bendColors: b.colorCount,
            totalColors: s.colorCount + b.colorCount,
            totalConstraints: s.totalConstraints + b.totalConstraints,
        };
    }

    /** Register a dynamic or kinematic `bro.dynamics` sphere body for two-way impulse coupling. */
    attachSphereBody(world, bodyId, radius, opts = {}) {
        this.coupledBodies.push({
            world,
            bodyId,
            radius,
            twoWay: opts.twoWay ?? true,
            impulseGain: opts.impulseGain ?? 1.0,
        });
    }

    step(dt, opts = {}) {
        const substeps = opts.substeps ?? this.substeps;
        const subDt = dt / Math.max(1, substeps);
        const invDt = 1.0 / subDt;
        const invDt2 = invDt * invDt;
        const nColl = Math.min(this.coupledBodies.length, this.maxColliders);

        const rxImp = new Float64Array(nColl * 3);
        const rxPos = new Float64Array(nColl * 3);
        const rxCnt = new Int32Array(nColl);

        for (let s = 0; s < substeps; s++) {
            for (let c = 0; c < nColl; c++) {
                const b = this.coupledBodies[c];
                const pose = b.world.pose(b.bodyId);
                const vel = b.world.velocity(b.bodyId);
                const o = c * 8;
                this.colliderHost[o + 0] = pose[0];
                this.colliderHost[o + 1] = pose[1];
                this.colliderHost[o + 2] = pose[2];
                this.colliderHost[o + 3] = b.radius;
                this.colliderHost[o + 4] = vel[0];
                this.colliderHost[o + 5] = vel[1];
                this.colliderHost[o + 6] = vel[2];
                this.colliderHost[o + 7] = c;
            }
            if (nColl > 0) this.bufColliders.write(this.colliderHost);

            this.kPredict.dispatch(
                this.nVerts,
                this.bufPos, this.bufVel, this.bufInvMass,
                subDt, this.gravity[0], this.gravity[1], this.gravity[2],
                this.bufPred,
            );
            this.kZeroLam.dispatch(this.nConstraints, this.bufLambdas);

            const iters = opts.iterations ?? this.iterations;
            for (let it = 0; it < iters; it++) {
                for (const grp of this.groups) {
                    if (grp.count <= 0) continue;
                    this.kSolve.dispatch(
                        grp.count,
                        this.bufPairs, this.bufRest, this.bufInvMass,
                        this.bufLambdas, this.bufPred,
                        invDt2, grp.isBend, grp.offset,
                    );
                }
            }

            this.kCollide.dispatch(
                this.nVerts,
                this.bufColliders, nColl,
                this.groundY, this.thickness, subDt,
                this.bufInvMass, this.bufPos, this.bufPred, this.bufDeltaP,
            );

            this.kFinalize.dispatch(
                this.nVerts,
                this.bufPred, this.bufInvMass, invDt,
                this.bufPos, this.bufVel,
            );

            if (nColl > 0) {
                this.bufDeltaP.read(this.deltaOut);
                this.bufPos.read(this.posOut);
                for (let i = 0; i < this.nVerts; i++) {
                    const slot1 = this.deltaOut[i * 4 + 3];
                    if (slot1 >= 0.5) {
                        const c = Math.round(slot1) - 1;
                        if (c >= 0 && c < nColl && this.invMassHost[i] > 0) {
                            const m = 1.0 / this.invMassHost[i];
                            const g = this.coupledBodies[c].impulseGain;
                            // Equal and opposite reaction impulse on rigid collider: J = -m * dp / subDt
                            rxImp[c * 3 + 0] -= m * this.deltaOut[i * 4 + 0] * invDt * g;
                            rxImp[c * 3 + 1] -= m * this.deltaOut[i * 4 + 1] * invDt * g;
                            rxImp[c * 3 + 2] -= m * this.deltaOut[i * 4 + 2] * invDt * g;
                            rxPos[c * 3 + 0] += this.posOut[i * 3 + 0];
                            rxPos[c * 3 + 1] += this.posOut[i * 3 + 1];
                            rxPos[c * 3 + 2] += this.posOut[i * 3 + 2];
                            rxCnt[c]++;
                        }
                    }
                }
            }
        }

        // Apply accumulated reaction impulses back onto dynamic box3d bodies
        let totalReactionImpulse = 0;
        for (let c = 0; c < nColl; c++) {
            const b = this.coupledBodies[c];
            if (!b.twoWay || rxCnt[c] === 0) continue;
            const ix = rxImp[c * 3 + 0], iy = rxImp[c * 3 + 1], iz = rxImp[c * 3 + 2];
            const invC = 1 / rxCnt[c];
            b.world.applyImpulse(
                b.bodyId,
                [ix, iy, iz],
                [rxPos[c * 3 + 0] * invC, rxPos[c * 3 + 1] * invC, rxPos[c * 3 + 2] * invC],
            );
            totalReactionImpulse += Math.hypot(ix, iy, iz);
        }

        this.bufPos.read(this.posOut);
        this.mesh.positions = this.posOut;
        this.mesh.computeNormals();
        return { totalReactionImpulse };
    }

    maxStretchRatio() {
        const p = this.posOut;
        let maxR = 1.0;
        for (const [u, v, rest] of this.stretchRaw) {
            const d = Math.hypot(p[u * 3] - p[v * 3], p[u * 3 + 1] - p[v * 3 + 1], p[u * 3 + 2] - p[v * 3 + 2]);
            const r = d / Math.max(1e-6, rest);
            if (r > maxR) maxR = r;
        }
        return maxR;
    }

    destroy() {
        this.bufPos.destroy();
        this.bufPred.destroy();
        this.bufVel.destroy();
        this.bufInvMass.destroy();
        this.bufPairs.destroy();
        this.bufRest.destroy();
        this.bufLambdas.destroy();
        this.bufDeltaP.destroy();
        this.bufColliders.destroy();
    }
}

/**
 * Differentiably fit `COMPLIANCE_STRETCH` & `COMPLIANCE_BEND` to match a target
 * drape sag profile via `knobFitter(mod, 'drape_loss', ...)`.
 */
export async function fitSoftMaterial(targetMidSag, opts = {}) {
    const { mod } = await loadSoftXpbdKernel();
    const span = opts.span ?? 1.0;
    const grav = opts.gravity ?? 9.81;
    const targetQtrSag = opts.targetQtrSag ?? targetMidSag * 0.58;
    const specsHost = new Float32Array([span, grav, targetMidSag, targetQtrSag]);
    const gpuSpecs = bro.kernel.createBuffer(specsHost.byteLength);
    gpuSpecs.write(specsHost);
    const gpuLoss = bro.kernel.createBuffer(4);
    const zeroF = new Float32Array(1);
    const outF = new Float32Array(1);
    const kLoss = mod.kernel('eval_drape_loss');

    const evalLoss = (vals) => {
        kLoss.setKnobs(vals);
        gpuLoss.write(zeroF);
        kLoss.dispatch(1, gpuSpecs, 1.0, gpuLoss);
        gpuLoss.read(outF);
        return outF[0];
    };

    const fit = knobFitter(mod, 'drape_loss', {
        COMPLIANCE_STRETCH: { value: opts.initStretch ?? 0.008, log: true, min: 1e-6, max: 0.25, lr: 0.14 },
        COMPLIANCE_BEND:    { value: opts.initBend ?? 0.05,     log: true, min: 1e-5, max: 0.50, lr: 0.14 },
    }, { lr: opts.lr ?? 0.14 });

    const initialLoss = evalLoss(fit.values);
    let bestLoss = initialLoss;
    let bestKnobs = { ...fit.values };
    const steps = opts.steps ?? 90;
    for (let i = 0; i < steps; i++) {
        fit.step(1, gpuSpecs);
        const l = evalLoss(fit.values);
        if (Number.isFinite(l) && l < bestLoss) {
            bestLoss = l;
            bestKnobs = { ...fit.values };
        }
    }

    gpuSpecs.destroy();
    gpuLoss.destroy();
    return { knobs: bestKnobs, loss: bestLoss, initialLoss };
}
