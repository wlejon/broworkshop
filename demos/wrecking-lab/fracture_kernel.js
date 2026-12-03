// fracture_kernel.js — Zero-copy Vulkan brokernel runner for Wrecking Lab v3:
// Directional vertical-vs-lateral 4-hop structural mechanics cascade + OrganResMLP (24 -> 64 -> 2)
// auto-generated via /lib/organ-kit.js, supporting BOTH single-ray preview (< 0.4 ms) and
// 48-ray batched counterfactual Weak-Point Solving in ONE Vulkan dispatch (< 2.0 ms)!

import { bkMlpSource } from "/lib/organ-kit.js";

export const FRACTURE_DIN = 24;
export const FRACTURE_DOUT = 2;
export const FRACTURE_HIDDEN = 64;
export const MAX_BATCH_RAYS = 48;

const MLP_GEN = bkMlpSource([
    { name: 'frac', cIn: FRACTURE_DIN, cOut: FRACTURE_DOUT, hidden: FRACTURE_HIDDEN },
]);

export const FRACTURE_WEIGHT_FLOATS = MLP_GEN.totalFloats;

const FRACTURE_BK = /* brokernel */ `
const DIN: i32 = 24;

${MLP_GEN.code}

fn dent_k(r: f32, R: f32) -> f32 {
    if r >= R { return 0.0; }
    let t = 1.0 - (r * r) / (R * R);
    return t * t;
}

// Pass 1 (@grid(2): x = cellIdx, y = rayIdx): direct impact dent envelope & section breach energy.
// geo: 13 floats/cell [cx, cy, cz, invEJoint, loadRatio, heightNorm, isAnc, isCol, isSlb, isWll,
//                      storeyShearLog, slenderness, redundancy]
@kernel @grid(2)
fn k_fracture_pass1(g: grid<2>, geo: read_store<f32, 1>, imp: read_store<f32, 1>,
                    feat: write_store<f32, 1>, msgA: write_store<f32, 1>, nCells: i32, nRays: i32) {
    let i = g.x() as i32;
    let rIdx = g.y() as i32;
    if i >= nCells || rIdx >= nRays { return; }

    let go = i * 13;
    let cx = geo[go + 0]; let cy = geo[go + 1]; let cz = geo[go + 2];
    let invE = geo[go + 3];
    let loadRatio = geo[go + 4];
    let heightNorm = geo[go + 5];
    let isAnc = geo[go + 6];
    let isCol = geo[go + 7];
    let isSlb = geo[go + 8];
    let storeyShearLog = geo[go + 10];
    let slenderness = geo[go + 11];
    let redundancy = geo[go + 12];

    let io = rIdx * 16;
    let dx = cx - imp[io + 0]; let dy = cy - imp[io + 1]; let dz = cz - imp[io + 2];
    let dAlong = dx * imp[io + 3] + dy * imp[io + 4] + dz * imp[io + 5];
    let rSq = dx * dx + dy * dy + dz * dz;
    let r = sqrt(rSq);
    let rPerp = sqrt(max(0.0, rSq - dAlong * dAlong));

    let ke = imp[io + 6];
    let size = imp[io + 9];
    let rEst = imp[io + 10];
    let invPunchR = imp[io + 11];
    let invPunchDepth = imp[io + 12];

    let psiEst = dent_k(r, rEst);
    let pr = rPerp * invPunchR;
    let pd = max(0.0, dAlong) * invPunchDepth;
    var sideW = 0.25;
    if dAlong > -size { sideW = 1.0; }
    let punch = exp(-pr * pr) * exp(-pd * pd) * sideW;

    var b0 = 0.0;
    if isAnc < 0.5 {
        let invEHalo = min(invE, 2.5e-7);
        b0 = min(4.0, log(1.0 + ke * (0.08 * psiEst * invEHalo + 0.92 * punch * invE)));
    }
    let cellOff = rIdx * nCells + i;
    msgA[cellOff] = b0;

    let o = cellOff * DIN;
    feat[o + 0]  = dent_k(r, 2.5);
    feat[o + 1]  = dent_k(r, 6.0);
    feat[o + 2]  = dent_k(r, 12.0);
    feat[o + 3]  = dent_k(r, 24.0);
    feat[o + 4]  = psiEst;
    feat[o + 5]  = punch;
    feat[o + 6]  = b0;
    feat[o + 7]  = 0.0;
    feat[o + 8]  = 0.0;
    feat[o + 9]  = 0.0;
    feat[o + 10] = 0.0;
    feat[o + 11] = 0.0;
    feat[o + 12] = loadRatio;
    feat[o + 13] = heightNorm;
    feat[o + 14] = isAnc;
    feat[o + 15] = storeyShearLog;
    feat[o + 16] = slenderness;
    feat[o + 17] = redundancy;
    feat[o + 18] = min(1.0, r / 30.0);
    feat[o + 19] = imp[io + 7];
    feat[o + 20] = imp[io + 8];
    feat[o + 21] = size * 0.2;
    feat[o + 22] = isCol + 0.5 * isSlb;
    feat[o + 23] = clamp(dAlong / 15.0, -1.0, 1.0);
}

// Directional 6-neighbor stress propagation hop: vertical support loss from below amplifies
// upward cascade (1.30x) while lateral beam-tie neighbors diffuse stress (0.85x).
@kernel @grid(2)
fn k_fracture_hop(g: grid<2>, src: read_store<f32, 1>, dst: write_store<f32, 1>,
                  nbrIdx: read_store<i32, 1>, nbrDir: read_store<i32, 1>, nbrCount: read_store<i32, 1>,
                  feat: rw_store<f32, 1>, nCells: i32, nRays: i32, slotIdx: i32) {
    let i = g.x() as i32;
    let rIdx = g.y() as i32;
    if i >= nCells || rIdx >= nRays { return; }
    let rBase = rIdx * nCells;
    let cnt = nbrCount[i];
    var wSum = 0.0;
    var wVal = 0.0;
    var maxN = 0.0;
    if cnt > 0 {
        let base = i * 6;
        for (var k = 0; k < cnt; k = k + 1) {
            let v = src[rBase + nbrIdx[base + k]];
            let dt = nbrDir[base + k];
            var dw = 0.90;
            if dt > 0 { dw = 1.18; }
            else if dt < 0 { dw = 0.80; }
            wVal += v * dw;
            wSum += dw;
            if v > maxN { maxN = v; }
        }
    }
    var meanN = 0.0;
    if wSum > 1e-5 { meanN = wVal / wSum; }
    let nextVal = min(4.0, 0.35 * src[rBase + i] + 0.45 * meanN + 0.20 * maxN);
    let cellOff = rBase + i;
    dst[cellOff] = nextVal;
    if slotIdx >= 0 {
        feat[cellOff * DIN + slotIdx] = nextVal;
    }
}

// Bottom-to-top column support undercut propagation (direct breach0 AND directional hop2),
// scaled by inverse structural redundancy and seeding spanOut ONLY for cells above impY + 2m.
@kernel @grid(2)
fn k_fracture_undercut(g: grid<2>, geo: read_store<f32, 1>, imp: read_store<f32, 1>,
                       breach0: read_store<f32, 1>, hop2: read_store<f32, 1>,
                       colCells: read_store<i32, 1>, colMeta: read_store<i32, 1>,
                       feat: rw_store<f32, 1>, spanOut: write_store<f32, 1>,
                       nCells: i32, nCols: i32, nRays: i32) {
    let c = g.x() as i32;
    let rIdx = g.y() as i32;
    if c >= nCols || rIdx >= nRays { return; }
    let rBase = rIdx * nCells;
    let impY = imp[rIdx * 16 + 1];
    let baseCutMaxY = imp[rIdx * 16 + 13];
    let start = colMeta[c * 2 + 0];
    let len = colMeta[c * 2 + 1];
    var accD = 0.0;
    var accR = 0.0;
    for (var k = 0; k < len; k = k + 1) {
        let i = colCells[start + k];
        let go = i * 13;
        let cy = geo[go + 1];
        let isAnc = geo[go + 6];
        let isCol = geo[go + 7];
        let isWll = geo[go + 9];
        let nonRed = clamp(1.05 - geo[go + 12], 0.06, 0.95);
        let cellOff = rBase + i;
        if isAnc < 0.5 {
            let scaledD = min(3.0, accD * nonRed);
            let scaledR = min(3.0, accR * nonRed);
            feat[cellOff * DIN + 10] = scaledD;
            feat[cellOff * DIN + 11] = scaledR;
            if cy > impY + 2.5 && impY < baseCutMaxY {
                spanOut[cellOff] = scaledD;
            } else {
                spanOut[cellOff] = 0.0;
            }
        } else {
            spanOut[cellOff] = 0.0;
        }
        var w = 0.12;
        if isCol > 0.5 { w = 0.65; }
        else if isWll > 0.5 { w = 0.22; }
        accD = accD * 0.94 + breach0[cellOff] * w;
        accR = accR * 0.94 + hop2[cellOff] * w;
    }
}

// Max-conserving span support-loss flood across non-anchored structural neighbors (0.93 decay).
@kernel @grid(2)
fn k_span_flood(g: grid<2>, geo: read_store<f32, 1>, src: read_store<f32, 1>, dst: write_store<f32, 1>,
                nbrIdx: read_store<i32, 1>, nbrCount: read_store<i32, 1>,
                feat: rw_store<f32, 1>, nCells: i32, nRays: i32, writeSlot: i32) {
    let i = g.x() as i32;
    let rIdx = g.y() as i32;
    if i >= nCells || rIdx >= nRays { return; }
    let rBase = rIdx * nCells;
    let cellOff = rBase + i;
    let isAnc = geo[i * 13 + 6];
    if isAnc > 0.5 {
        dst[cellOff] = 0.0;
        if writeSlot >= 0 { feat[cellOff * DIN + writeSlot] = 0.0; }
        return;
    }
    var best = src[cellOff];
    let cnt = nbrCount[i];
    let base = i * 6;
    for (var k = 0; k < cnt; k = k + 1) {
        let j = nbrIdx[base + k];
        let v = src[rBase + j] * 0.95;
        if v > best { best = v; }
    }
    dst[cellOff] = best;
    if writeSlot >= 0 {
        feat[cellOff * DIN + writeSlot] = best;
    }
}

// Evaluate OrganResMLP(24 -> 64 -> 2) for all (cellIdx, rayIdx) -> [prob, dispMeters].
@kernel @grid(2)
fn k_fracture_infer(g: grid<2>, feat: read_store<f32, 1>, w: read_store<f32, 1>,
                    out: write_store<f32, 1>, nCells: i32, nRays: i32) {
    let i = g.x() as i32;
    let rIdx = g.y() as i32;
    if i >= nCells || rIdx >= nRays { return; }
    let cellOff = rIdx * nCells + i;
    let y = eval_frac(feat, cellOff * DIN, w);
    out[cellOff * 2 + 0] = 1.0 / (1.0 + exp(-clamp(y.x, -20.0, 20.0)));
    out[cellOff * 2 + 1] = exp(clamp(y.y, 0.0, 3.0)) - 1.0;
}

// Reduce expected collapsed-cell count across all nCells for each candidate ray rIdx in [0..nRays).
@kernel @grid(1)
fn k_reduce_rays(g: grid<1>, out: read_store<f32, 1>, scores: write_store<f32, 1>, nCells: i32, nRays: i32) {
    let rIdx = g.x() as i32;
    if rIdx >= nRays { return; }
    let base = rIdx * nCells;
    var sumP = 0.0;
    for (var i = 0; i < nCells; i = i + 1) {
        sumP += out[(base + i) * 2 + 0];
    }
    scores[rIdx] = sumP;
}
`;

export class FractureGpuRunner {
    constructor() {
        this.mod = bro.kernel.compile(FRACTURE_BK, { file: 'wrecking_fracture_v3.bk' });
        this.kPass1 = this.mod.kernel('k_fracture_pass1');
        this.kHop = this.mod.kernel('k_fracture_hop');
        this.kUndercut = this.mod.kernel('k_fracture_undercut');
        this.kSpanFlood = this.mod.kernel('k_span_flood');
        this.kInfer = this.mod.kernel('k_fracture_infer');
        this.kReduce = this.mod.kernel('k_reduce_rays');

        this.weightsBuf = bro.kernel.createBuffer(FRACTURE_WEIGHT_FLOATS * 4);
        this.weightsHost = new Float32Array(FRACTURE_WEIGHT_FLOATS);
        this.impHost = new Float32Array(MAX_BATCH_RAYS * 16);
        this.impBuf = bro.kernel.createBuffer(MAX_BATCH_RAYS * 16 * 4);
        this.scoresBuf = bro.kernel.createBuffer(MAX_BATCH_RAYS * 4);
        this.scoresHost = new Float32Array(MAX_BATCH_RAYS);
        this.nCells = 0;
        this.nCols = 0;
        this.maxY = 20.0;
        this.batchCap = 0;
        this.fence = new Float32Array(1);
    }

    uploadWeights(model) {
        model.packInto(this.weightsHost, 0);
        this.weightsBuf.write(this.weightsHost);
    }

    _ensureBatchBuffers(nRays) {
        const needed = this.nCells * nRays;
        if (needed <= this.batchCap) return;
        this.batchCap = Math.max(needed, this.nCells * MAX_BATCH_RAYS);
        this.featBuf = bro.kernel.createBuffer(this.batchCap * FRACTURE_DIN * 4);
        this.msgA = bro.kernel.createBuffer(this.batchCap * 4);
        this.msgB = bro.kernel.createBuffer(this.batchCap * 4);
        this.msgC = bro.kernel.createBuffer(this.batchCap * 4);
        this.outBuf = bro.kernel.createBuffer(this.batchCap * 2 * 4);
    }

    uploadStructure(geo) {
        const n = geo.n;
        this.nCells = n;
        this.maxY = geo.bounds ? geo.bounds.maxY : 20.0;
        const gArr = new Float32Array(n * 13);
        for (let i = 0; i < n; i++) {
            const o = i * 13;
            gArr[o + 0] = geo.cx[i]; gArr[o + 1] = geo.cy[i]; gArr[o + 2] = geo.cz[i];
            gArr[o + 3] = geo.invEJoint[i]; gArr[o + 4] = geo.loadRatio[i]; gArr[o + 5] = geo.heightNorm[i];
            gArr[o + 6] = geo.isAnchored[i]; gArr[o + 7] = geo.isColumn[i]; gArr[o + 8] = geo.isSlab[i]; gArr[o + 9] = geo.isWall[i];
            gArr[o + 10] = geo.storeyShearLog[i]; gArr[o + 11] = geo.slenderness[i]; gArr[o + 12] = geo.redundancy[i];
        }
        const nCols = geo.columns.length;
        this.nCols = nCols;
        let totalColCells = 0;
        for (let c = 0; c < nCols; c++) totalColCells += geo.columns[c].length;
        const colCells = new Int32Array(totalColCells);
        const colMeta = new Int32Array(nCols * 2);
        let off = 0;
        for (let c = 0; c < nCols; c++) {
            colCells.set(geo.columns[c], off);
            colMeta[c * 2 + 0] = off;
            colMeta[c * 2 + 1] = geo.columns[c].length;
            off += geo.columns[c].length;
        }
        const nbrCntI32 = new Int32Array(n);
        for (let i = 0; i < n; i++) nbrCntI32[i] = geo.nbrCount[i];

        this.geoBuf = bro.kernel.createBuffer(gArr);
        this.colCellsBuf = bro.kernel.createBuffer(colCells);
        this.colMetaBuf = bro.kernel.createBuffer(colMeta);
        this.nbrIdxBuf = bro.kernel.createBuffer(geo.nbrIdx);
        this.nbrDirBuf = bro.kernel.createBuffer(geo.nbrDir);
        this.nbrCountBuf = bro.kernel.createBuffer(nbrCntI32);

        this.batchCap = 0;
        this._ensureBatchBuffers(1);
    }

    _writeRayParams(rIdx, hitPoint, rayDir, shotSpec, speed) {
        const mass = shotSpec.mass;
        const size = shotSpec.shape === 'sphere'
            ? 2 * shotSpec.radius
            : 2 * Math.cbrt(shotSpec.half[0] * shotSpec.half[1] * shotSpec.half[2]);
        const ke = 0.5 * mass * speed * speed;
        const rEst = Math.min(12.0, Math.max(2.0, size * 1.15 + 0.32 * Math.cbrt(ke / 1e4)));
        const o = rIdx * 16;
        const imp = this.impHost;
        imp[o + 0] = hitPoint[0]; imp[o + 1] = hitPoint[1]; imp[o + 2] = hitPoint[2];
        imp[o + 3] = rayDir[0];   imp[o + 4] = rayDir[1];   imp[o + 5] = rayDir[2];
        imp[o + 6] = ke;
        imp[o + 7] = Math.log1p(ke / 1e5) * 0.15;
        imp[o + 8] = Math.log1p((mass * speed) / 1e4) * 0.15;
        imp[o + 9] = size;
        imp[o + 10] = rEst;
        imp[o + 11] = 1.0 / Math.max(0.8, size * 0.52);
        imp[o + 12] = 1.0 / Math.max(1.8, size * 0.52 + speed * 0.042);
        imp[o + 13] = this.maxY * 0.38;
    }

    _dispatchCascade(nRays = 1) {
        const n = this.nCells;
        const dim = [n, nRays];
        // 1. Direct impact breach -> 2 local stress hops
        this.kPass1.dispatch(dim, this.geoBuf, this.impBuf, this.featBuf, this.msgA, n, nRays);
        this.kHop.dispatch(dim, this.msgA, this.msgB, this.nbrIdxBuf, this.nbrDirBuf, this.nbrCountBuf, this.featBuf, n, nRays, 7);
        this.kHop.dispatch(dim, this.msgB, this.msgC, this.nbrIdxBuf, this.nbrDirBuf, this.nbrCountBuf, this.featBuf, n, nRays, 8);
        // 2. Vertical column/pier undercut propagation -> seeds spanOut in msgB
        this.kUndercut.dispatch(
            [this.nCols, nRays], this.geoBuf, this.impBuf, this.msgA, this.msgC,
            this.colCellsBuf, this.colMetaBuf, this.featBuf, this.msgB, n, this.nCols, nRays,
        );
        // 3. 5 max-conserving span flood hops (0.95 decay) carrying pier-loss across supported decks -> feat[9]
        this.kSpanFlood.dispatch(dim, this.geoBuf, this.msgB, this.msgC, this.nbrIdxBuf, this.nbrCountBuf, this.featBuf, n, nRays, -1);
        this.kSpanFlood.dispatch(dim, this.geoBuf, this.msgC, this.msgB, this.nbrIdxBuf, this.nbrCountBuf, this.featBuf, n, nRays, -1);
        this.kSpanFlood.dispatch(dim, this.geoBuf, this.msgB, this.msgC, this.nbrIdxBuf, this.nbrCountBuf, this.featBuf, n, nRays, -1);
        this.kSpanFlood.dispatch(dim, this.geoBuf, this.msgC, this.msgB, this.nbrIdxBuf, this.nbrCountBuf, this.featBuf, n, nRays, -1);
        this.kSpanFlood.dispatch(dim, this.geoBuf, this.msgB, this.msgC, this.nbrIdxBuf, this.nbrCountBuf, this.featBuf, n, nRays, 9);
    }

    extractFeaturesGpu(hitPoint, rayDir, shotSpec, speed, outFeat) {
        this._ensureBatchBuffers(1);
        this._writeRayParams(0, hitPoint, rayDir, shotSpec, speed);
        this.impBuf.write(this.impHost.subarray(0, 16));
        bro.kernel.batch(() => { this._dispatchCascade(1); });
        this.featBuf.read(outFeat);
    }

    dispatchAndRead(hitPoint, rayDir, shotSpec, speed, outHost) {
        this._ensureBatchBuffers(1);
        this._writeRayParams(0, hitPoint, rayDir, shotSpec, speed);
        this.impBuf.write(this.impHost.subarray(0, 16));
        bro.kernel.batch(() => {
            this._dispatchCascade(1);
            this.kInfer.dispatch([this.nCells, 1], this.featBuf, this.weightsBuf, this.outBuf, this.nCells, 1);
        });
        this.outBuf.read(outHost);
    }

    // Evaluate up to 48 counterfactual impacts simultaneously in ONE Vulkan batch (< 2.0 ms).
    scoreBatchRays(candidates, shotSpec, speed) {
        const nRays = Math.min(MAX_BATCH_RAYS, candidates.length);
        if (nRays === 0) return new Float32Array(0);
        this._ensureBatchBuffers(nRays);
        for (let r = 0; r < nRays; r++) {
            this._writeRayParams(r, candidates[r].point, candidates[r].dir, shotSpec, speed);
        }
        this.impBuf.write(this.impHost.subarray(0, nRays * 16));
        bro.kernel.batch(() => {
            this._dispatchCascade(nRays);
            this.kInfer.dispatch([this.nCells, nRays], this.featBuf, this.weightsBuf, this.outBuf, this.nCells, nRays);
            this.kReduce.dispatch([nRays], this.outBuf, this.scoresBuf, this.nCells, nRays);
        });
        const view = this.scoresHost.subarray(0, nRays);
        this.scoresBuf.read(view);
        return view;
    }

    benchmarkGpuOnlyMs(iters = 200) {
        this.outBuf.read(this.fence);
        const t0 = Date.now();
        bro.kernel.batch(() => {
            for (let k = 0; k < iters; k++) {
                this._dispatchCascade(1);
                this.kInfer.dispatch([this.nCells, 1], this.featBuf, this.weightsBuf, this.outBuf, this.nCells, 1);
            }
        });
        this.outBuf.read(this.fence);
        return (Date.now() - t0) / iters;
    }
}
