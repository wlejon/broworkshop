// acoustics_net.js — Scene-Agnostic 3D Ray-Stencil Wave & Reverb Neural Operator (v2).
//
// ZERO hardcoded room coordinates or scene-specific portal landmarks:
//   - Listener 10-ray room stencil (computed once per frame -> enclosure, mean free path, reflectivity, sky openness, volume scale)
//   - Fused native @cpu SIMD-JIT brokernel (`k_acoustics_solve`) running per-source 6-ray enclosure stencil +
//     hit-blocker 6-face knife-edge Fresnel aperture probe + 64-wide AcousticsOrganMLP (28 -> 64 -> 64 -> 4 + skip,
//     6,392 params) in a single zero-allocation native pass (< 0.10 ms for 11 voices, > 50x faster than 128-ray oracle).

import {
    ensureTensorReady, LinearLayer, loadModelSafetensors, saveModelSafetensors,
} from "/lib/bro-nn.js";
import {
    DEFAULT_WORLD, rayHitT, maekawaTransmission,
} from "/app/acoustics_oracle.js";

export const ACOUSTICS_DIN = 28;
export const ACOUSTICS_DOUT = 4; // [diffGain, cutoffNorm, occMuffle, wetSend]
export const ACOUSTICS_HIDDEN = 64;

const SQRT3 = 0.57735027;
const DIAG_DIRS = [
    [ SQRT3, SQRT3,  SQRT3], [-SQRT3, SQRT3,  SQRT3],
    [ SQRT3, SQRT3, -SQRT3], [-SQRT3, SQRT3, -SQRT3],
];

// Pack world AABBs once into a flat Float32Array (stride 7: min[0..2], max[0..2], refl).
// Indices 0..nOcc-1 are occluders (`world.boxes`), 0..nAll-1 are all reflectors (`boxes + floors`).
export function packWorldBoxes(world = DEFAULT_WORLD) {
    if (world._packedBoxes) return world._packedBoxes;
    const occ = world.boxes;
    const flr = world.floors || [];
    const nOcc = occ.length;
    const nAll = nOcc + flr.length;
    const buf = new Float32Array(nAll * 7);
    const writeBox = (b, idx) => {
        const o = idx * 7;
        buf[o + 0] = b.min[0]; buf[o + 1] = b.min[1]; buf[o + 2] = b.min[2];
        buf[o + 3] = b.max[0]; buf[o + 4] = b.max[1]; buf[o + 5] = b.max[2];
        buf[o + 6] = b.refl ?? 0.85;
    };
    for (let i = 0; i < nOcc; i++) writeBox(occ[i], i);
    for (let i = 0; i < flr.length; i++) writeBox(flr[i], nOcc + i);
    world._packedBoxes = buf;
    world._nOcc = nOcc;
    world._nAll = nAll;
    return buf;
}

function castAxis6(px, py, pz, boxes, maxR, outDist, outRefl) {
    outDist[0] = maxR; outDist[1] = maxR; outDist[2] = maxR;
    outDist[3] = maxR; outDist[4] = maxR; outDist[5] = maxR;
    outRefl[0] = 0; outRefl[1] = 0; outRefl[2] = 0;
    outRefl[3] = 0; outRefl[4] = 0; outRefl[5] = 0;

    for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        const mn = b.min, mx = b.max;
        const inX = px >= mn[0] && px <= mx[0];
        const inY = py >= mn[1] && py <= mx[1];
        const inZ = pz >= mn[2] && pz <= mx[2];
        const r = b.refl ?? 0.85;

        if (inY && inZ) {
            if (mn[0] >= px + 0.03 && mn[0] - px < outDist[0]) { outDist[0] = mn[0] - px; outRefl[0] = r; }
            else if (inX && mx[0] >= px + 0.03 && mx[0] - px < outDist[0]) { outDist[0] = 0.03; outRefl[0] = r; }
            if (mx[0] <= px - 0.03 && px - mx[0] < outDist[1]) { outDist[1] = px - mx[0]; outRefl[1] = r; }
            else if (inX && mn[0] <= px - 0.03 && px - mn[0] < outDist[1]) { outDist[1] = 0.03; outRefl[1] = r; }
        }
        if (inX && inZ) {
            if (mn[1] >= py + 0.03 && mn[1] - py < outDist[2]) { outDist[2] = mn[1] - py; outRefl[2] = r; }
            else if (inY && mx[1] >= py + 0.03 && mx[1] - py < outDist[2]) { outDist[2] = 0.03; outRefl[2] = r; }
            if (mx[1] <= py - 0.03 && py - mx[1] < outDist[3]) { outDist[3] = py - mx[1]; outRefl[3] = r; }
            else if (inY && mn[1] <= py - 0.03 && py - mn[1] < outDist[3]) { outDist[3] = 0.03; outRefl[3] = r; }
        }
        if (inX && inY) {
            if (mn[2] >= pz + 0.03 && mn[2] - pz < outDist[4]) { outDist[4] = mn[2] - pz; outRefl[4] = r; }
            else if (inZ && mx[2] >= pz + 0.03 && mx[2] - pz < outDist[4]) { outDist[4] = 0.03; outRefl[4] = r; }
            if (mx[2] <= pz - 0.03 && pz - mx[2] < outDist[5]) { outDist[5] = pz - mx[2]; outRefl[5] = r; }
            else if (inZ && mn[2] <= pz - 0.03 && pz - mn[2] < outDist[5]) { outDist[5] = 0.03; outRefl[5] = r; }
        }
    }
}

const _tmpDist = new Float32Array(6);
const _tmpRefl = new Float32Array(6);

// Scene-agnostic 10-ray room enclosure stencil (returns invariants + 6 axis distances for radar).
export function computeListenerStencil(L, world = DEFAULT_WORLD, dstAxis = null, dstObj = null) {
    const boxes = world.allReflectors;
    const maxR = 32.0;
    const axisDist = dstAxis || new Float32Array(6);
    castAxis6(L[0], L[1], L[2], boxes, maxR, axisDist, _tmpRefl);

    let hits = 0, distSum = 0, reflSum = 0, skyOpen = 0, minDist = maxR;
    for (let i = 0; i < 6; i++) {
        const t = axisDist[i];
        distSum += t;
        if (_tmpRefl[i] > 0) {
            hits++; reflSum += _tmpRefl[i];
            if (t < minDist) minDist = t;
        } else if (i === 2) {
            skyOpen++;
        }
    }
    for (let d = 0; d < 4; d++) {
        const dir = DIAG_DIRS[d];
        let bestT = maxR, bestR = 0;
        for (let i = 0; i < boxes.length; i++) {
            const t = rayHitT(L[0], L[1], L[2], dir[0], dir[1], dir[2], boxes[i], 0.03, bestT);
            if (t >= 0) { bestT = t; bestR = boxes[i].refl ?? 0.85; }
        }
        distSum += bestT;
        if (bestR > 0) {
            hits++; reflSum += bestR;
            if (bestT < minDist) minDist = bestT;
        } else {
            skyOpen++;
        }
    }
    const spanX = Math.min(maxR, axisDist[0] + axisDist[1]);
    const spanY = Math.min(maxR, axisDist[2] + axisDist[3]);
    const spanZ = Math.min(maxR, axisDist[4] + axisDist[5]);
    const volScale = Math.cbrt(Math.max(0.1, spanX * spanY * spanZ));
    const res = dstObj || {};
    res.hitFrac = hits * 0.1;
    res.meanFree = Math.log1p(distSum * 0.1) * 0.28;
    res.meanRefl = hits > 0 ? reflSum / hits : 0.0;
    res.skyOpen = skyOpen * 0.2;
    res.minWall = 1.0 / (1.0 + minDist);
    res.volProxy = Math.log1p(volScale) * 0.28;
    res.axisDist = axisDist;
    return res;
}

function countSegHitsJs(x0, y0, z0, x1, y1, z1, boxes) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-3) return 0;
    const inv = 1.0 / dist, ux = dx * inv, uy = dy * inv, uz = dz * inv, lim = dist - 0.02;
    let hits = 0;
    for (let i = 0; i < boxes.length; i++) {
        if (rayHitT(x0, y0, z0, ux, uy, uz, boxes[i], 0.02, lim) >= 0) hits++;
    }
    return hits;
}

const _candBuf = new Float32Array(18);

// Reference JS organ extractor (used by offline trainer & parity check against native @cpu .bk).
export function extractAcousticOrgans(L, S, hitsOverride, freqHz, out, rowOff = 0, world = DEFAULT_WORLD, lStencil = null) {
    const ls = lStencil || computeListenerStencil(L, world);
    const dx = S[0] - L[0], dy = S[1] - L[1], dz = S[2] - L[2];
    const dist = Math.hypot(dx, dy, dz);
    const invD = 1.0 / Math.max(0.1, dist);

    const o = rowOff * ACOUSTICS_DIN;
    out[o + 0] = ls.hitFrac;
    out[o + 1] = ls.meanFree;
    out[o + 2] = ls.meanRefl;
    out[o + 3] = ls.skyOpen;
    out[o + 4] = ls.minWall;
    out[o + 5] = ls.volProxy;

    const allBoxes = world.allReflectors;
    castAxis6(S[0], S[1], S[2], allBoxes, 28.0, _tmpDist, _tmpRefl);
    let sHits = 0, sDistSum = 0, sReflSum = 0, sMinDist = 28.0;
    for (let i = 0; i < 6; i++) {
        const t = _tmpDist[i];
        sDistSum += t;
        if (_tmpRefl[i] > 0) { sHits++; sReflSum += _tmpRefl[i]; if (t < sMinDist) sMinDist = t; }
    }
    out[o + 6] = sHits / 6.0;
    out[o + 7] = Math.log1p(sDistSum / 6.0) * 0.28;
    out[o + 8] = sHits > 0 ? sReflSum / sHits : 0.0;
    out[o + 9] = _tmpRefl[2] > 0 ? 0.0 : 1.0;
    out[o + 10] = 1.0 / (1.0 + sMinDist);

    const occBoxes = world.boxes;
    let dHits = 0, firstT = dist, firstBox = null;
    if (dist >= 1e-3) {
        const inv = 1.0 / dist, ux = dx * inv, uy = dy * inv, uz = dz * inv, lim = dist - 0.02;
        for (let i = 0; i < occBoxes.length; i++) {
            const t = rayHitT(L[0], L[1], L[2], ux, uy, uz, occBoxes[i], 0.02, lim);
            if (t >= 0) { dHits++; if (t < firstT) { firstT = t; firstBox = occBoxes[i]; } }
        }
    }
    let firstHitFrac = 1.0, detour = 0.0, clearFrac = 1.0;
    if (dHits > 0 && firstBox) {
        const inv = 1.0 / dist;
        const hx = L[0] + dx * inv * firstT, hy = L[1] + dy * inv * firstT, hz = L[2] + dz * inv * firstT;
        const mn = firstBox.min, mx = firstBox.max, m = 0.28;
        _candBuf[0] = hx; _candBuf[1] = mx[1] + m; _candBuf[2] = hz;
        _candBuf[3] = mn[0] - m; _candBuf[4] = hy; _candBuf[5] = hz;
        _candBuf[6] = mx[0] + m; _candBuf[7] = hy; _candBuf[8] = hz;
        _candBuf[9] = hx; _candBuf[10] = hy; _candBuf[11] = mn[2] - m;
        _candBuf[12] = hx; _candBuf[13] = hy; _candBuf[14] = mx[2] + m;
        _candBuf[15] = 0.5 * (mn[0] + mx[0]); _candBuf[16] = mx[1] + m; _candBuf[17] = 0.5 * (mn[2] + mx[2]);
        detour = 12.0 + 4.0 * dHits;
        let clearCount = 0;
        for (let i = 0; i < 6; i++) {
            const ex = _candBuf[i * 3 + 0], ey = _candBuf[i * 3 + 1], ez = _candBuf[i * 3 + 2];
            const h1 = countSegHitsJs(L[0], L[1], L[2], ex, ey, ez, occBoxes);
            const h2 = countSegHitsJs(ex, ey, ez, S[0], S[1], S[2], occBoxes);
            if (h1 === 0 && h2 === 0) clearCount++;
            const d1 = Math.hypot(ex - L[0], ey - L[1], ez - L[2]);
            const d2 = Math.hypot(S[0] - ex, S[1] - ey, S[2] - ez);
            const delta = Math.max(0.02, (d1 + d2 - dist) + (h1 + h2) * 3.5);
            if (delta < detour) detour = delta;
        }
        firstHitFrac = firstT * inv;
        clearFrac = clearCount / 6.0;
    }

    const hits = hitsOverride != null && hitsOverride >= 0 ? Math.max(hitsOverride, dHits) : dHits;
    const det = hits > 0 ? Math.max(0.02, detour) : 0.0;
    const t125 = hits > 0 ? maekawaTransmission(det, 125) : 1.0;
    const t500 = hits > 0 ? maekawaTransmission(det, 500) : 1.0;
    const t2k  = hits > 0 ? maekawaTransmission(det, 2000) : 1.0;
    const t8k  = hits > 0 ? maekawaTransmission(det, 8000) : 1.0;

    out[o + 11] = dist / 45.0;
    out[o + 12] = 1.0 / (1.0 + 0.25 * dist);
    out[o + 13] = dy * invD;
    out[o + 14] = ls.hitFrac * out[o + 6];
    out[o + 15] = Math.min(3.0, hits) / 3.0;
    out[o + 16] = hits > 0 ? 1.0 : 0.0;
    out[o + 17] = firstHitFrac;
    out[o + 18] = clearFrac;
    out[o + 19] = Math.log1p(det) * 0.35;
    out[o + 20] = t125;
    out[o + 21] = t500;
    out[o + 22] = t2k;
    out[o + 23] = t8k;
    out[o + 24] = Math.log(Math.max(40, freqHz) / 440.0) * 0.35;
    out[o + 25] = 0.5 * (ls.meanRefl + out[o + 8]);
    out[o + 26] = Math.min(ls.meanFree, out[o + 7]);
    out[o + 27] = Math.abs(ls.hitFrac - out[o + 6]);
}

export class AcousticsOrganMLP {
    constructor({ hidden = ACOUSTICS_HIDDEN, seed = 701 } = {}) {
        const g = ensureTensorReady();
        this.dIn = ACOUSTICS_DIN;
        this.dOut = ACOUSTICS_DOUT;
        this.hidden = hidden;
        this.fc1 = new LinearLayer(ACOUSTICS_DIN, hidden, { act: 'silu', seed: seed + 1, scale: 0.75 });
        this.fc2 = new LinearLayer(hidden, hidden, { act: 'silu', seed: seed + 19, scale: 0.75 });
        this.fc3 = new LinearLayer(hidden, ACOUSTICS_DOUT, { act: 'none', seed: seed + 37, scale: 0.06 });
        this.skip = new LinearLayer(ACOUSTICS_DIN, ACOUSTICS_DOUT, { act: 'none', seed: seed + 61, scale: 0.04 });

        const w = new Float32Array(ACOUSTICS_DOUT * ACOUSTICS_DIN);
        w[0 * ACOUSTICS_DIN + 20] = 0.35; w[0 * ACOUSTICS_DIN + 21] = 0.35; w[0 * ACOUSTICS_DIN + 22] = 0.20; w[0 * ACOUSTICS_DIN + 23] = 0.10;
        w[1 * ACOUSTICS_DIN + 22] = 0.60; w[1 * ACOUSTICS_DIN + 23] = 0.40;
        w[2 * ACOUSTICS_DIN + 22] = -0.60; w[2 * ACOUSTICS_DIN + 23] = -0.40;
        w[3 * ACOUSTICS_DIN + 6]  = 0.30; w[3 * ACOUSTICS_DIN + 14] = 0.25;
        this.skip.W.upload(w);
        this.skip.b.upload(new Float32Array([0.0, 0.0, 0.95, 0.08]));

        this._out = g.createTensor(1, ACOUSTICS_DOUT, 'fp32');
        this._dX = g.createTensor(1, ACOUSTICS_DIN, 'fp32');
    }

    forward(X, B, train = false) {
        const g = bro.tensor;
        const h1 = this.fc1.forward(X, B, train);
        const h2 = this.fc2.forward(h1, B, train);
        const yMlp = this.fc3.forward(h2, B, train);
        const ySkip = this.skip.forward(X, B, train);
        this._out.resize(B, ACOUSTICS_DOUT, 'fp32');
        g.copyD2D(yMlp, 0, this._out, 0, B * ACOUSTICS_DOUT);
        g.addInplace(this._out, ySkip);
        return this._out;
    }

    backward(dY) {
        const g = bro.tensor;
        const dH2 = this.fc3.backward(dY);
        const dH1 = this.fc2.backward(dH2);
        const dX1 = this.fc1.backward(dH1);
        const dX2 = this.skip.backward(dY);
        this._dX.resize(dX1.rows, ACOUSTICS_DIN, 'fp32');
        g.copyD2D(dX1, 0, this._dX, 0, dX1.size);
        g.addInplace(this._dX, dX2);
        return this._dX;
    }

    stepAdam(lr, step, opts) {
        this.fc1.stepAdam(lr, step, opts);
        this.fc2.stepAdam(lr, step, opts);
        this.fc3.stepAdam(lr, step, opts);
        this.skip.stepAdam(lr, step, opts);
    }

    namedTensors(prefix = 'acoustics') {
        return {
            ...this.fc1.namedTensors(`${prefix}.fc1`),
            ...this.fc2.namedTensors(`${prefix}.fc2`),
            ...this.fc3.namedTensors(`${prefix}.fc3`),
            ...this.skip.namedTensors(`${prefix}.skip`),
        };
    }

    paramCount() {
        return (this.fc1.W.size + this.fc1.b.size)
             + (this.fc2.W.size + this.fc2.b.size)
             + (this.fc3.W.size + this.fc3.b.size)
             + (this.skip.W.size + this.skip.b.size);
    }
}

const ACOUSTICS_WEIGHT_FLOATS = 6392;

// Fused native @cpu SIMD-JIT brokernel: 3D AABB source stencil + hit-blocker knife-edge Fresnel
// aperture probe + 64-wide AcousticsOrganMLP (28 -> 64 -> 64 -> 4 + skip) in one zero-alloc call.
const ACOUSTICS_CPU_BK = /* brokernel */ `
const DIN: i32 = 28;
const H: i32 = 64;

fn silu(x: f32) -> f32 { return x / (1.0 + exp(-clamp(x, -20.0, 20.0))); }
fn silu4(v: vec4<f32>) -> vec4<f32> { return vec4<f32>(silu(v.x), silu(v.y), silu(v.z), silu(v.w)); }

fn maekawa_bk(deltaD: f32, freqHz: f32) -> f32 {
    let nF = (2.0 * deltaD * freqHz) / 343.0;
    if nF <= -0.1 { return 1.0; }
    return sqrt(min(1.0, 1.0 / (3.0 + 20.0 * max(0.0, nF))));
}

fn ray_hit_t(ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32,
             boxes: read_store<f32, 1>, bi: i32, tMin: f32, tMax: f32) -> f32 {
    let b = bi * 7;
    var t0 = tMin;
    var t1 = tMax;
    if abs(dx) > 1e-8 {
        let inv = 1.0 / dx;
        var tn = (boxes[b + 0] - ox) * inv;
        var tf = (boxes[b + 3] - ox) * inv;
        if tn > tf { let tmp = tn; tn = tf; tf = tmp; }
        t0 = max(t0, tn); t1 = min(t1, tf);
        if t0 > t1 { return -1.0; }
    } else if ox < boxes[b + 0] || ox > boxes[b + 3] { return -1.0; }

    if abs(dy) > 1e-8 {
        let inv = 1.0 / dy;
        var tn = (boxes[b + 1] - oy) * inv;
        var tf = (boxes[b + 4] - oy) * inv;
        if tn > tf { let tmp = tn; tn = tf; tf = tmp; }
        t0 = max(t0, tn); t1 = min(t1, tf);
        if t0 > t1 { return -1.0; }
    } else if oy < boxes[b + 1] || oy > boxes[b + 4] { return -1.0; }

    if abs(dz) > 1e-8 {
        let inv = 1.0 / dz;
        var tn = (boxes[b + 2] - oz) * inv;
        var tf = (boxes[b + 5] - oz) * inv;
        if tn > tf { let tmp = tn; tn = tf; tf = tmp; }
        t0 = max(t0, tn); t1 = min(t1, tf);
        if t0 > t1 { return -1.0; }
    } else if oz < boxes[b + 2] || oz > boxes[b + 5] { return -1.0; }

    return t0;
}

fn cast_dir(ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32,
            boxes: read_store<f32, 1>, nAll: i32, maxR: f32) -> vec2<f32> {
    var bestT = maxR;
    var bestRefl = -1.0;
    for (var bi = 0; bi < nAll; bi = bi + 1) {
        let t = ray_hit_t(ox, oy, oz, dx, dy, dz, boxes, bi, 0.03, bestT);
        if t >= 0.0 {
            bestT = t;
            bestRefl = boxes[bi * 7 + 6];
        }
    }
    return vec2<f32>(bestT, bestRefl);
}

fn count_seg_hits(x0: f32, y0: f32, z0: f32, x1: f32, y1: f32, z1: f32,
                  boxes: read_store<f32, 1>, nOcc: i32) -> i32 {
    let dx = x1 - x0; let dy = y1 - y0; let dz = z1 - z0;
    let dist = sqrt(dx * dx + dy * dy + dz * dz);
    if dist < 1e-3 { return 0; }
    let inv = 1.0 / dist;
    let ux = dx * inv; let uy = dy * inv; let uz = dz * inv;
    let lim = dist - 0.02;
    var hits = 0;
    for (var bi = 0; bi < nOcc; bi = bi + 1) {
        if ray_hit_t(x0, y0, z0, ux, uy, uz, boxes, bi, 0.02, lim) >= 0.0 { hits = hits + 1; }
    }
    return hits;
}

fn eval_cand(lx: f32, ly: f32, lz: f32, sx: f32, sy: f32, sz: f32, dist: f32,
             ex: f32, ey: f32, ez: f32, boxes: read_store<f32, 1>, nOcc: i32) -> vec2<f32> {
    let h1 = count_seg_hits(lx, ly, lz, ex, ey, ez, boxes, nOcc);
    let h2 = count_seg_hits(ex, ey, ez, sx, sy, sz, boxes, nOcc);
    var clr = 0.0;
    if h1 == 0 && h2 == 0 { clr = 1.0; }
    let d1 = sqrt((ex - lx) * (ex - lx) + (ey - ly) * (ey - ly) + (ez - lz) * (ez - lz));
    let d2 = sqrt((sx - ex) * (sx - ex) + (sy - ey) * (sy - ey) + (sz - ez) * (sz - ez));
    let delta = max(0.02, (d1 + d2 - dist) + ((h1 + h2) as f32) * 3.5);
    return vec2<f32>(delta, clr);
}

fn dot_f28(f: rw_store<f32, 1>, fBase: i32, w: read_store<f32, 1>, wBase: i32) -> f32 {
    var s = 0.0;
    for (var k = 0; k < DIN; k = k + 1) { s += f[fBase + k] * w[wBase + k]; }
    return s;
}

fn l1_v4(f: rw_store<f32, 1>, fBase: i32, w: read_store<f32, 1>, j: i32) -> vec4<f32> {
    let b1 = 1792;
    let x0 = dot_f28(f, fBase, w, (j + 0) * DIN) + w[b1 + j + 0];
    let x1 = dot_f28(f, fBase, w, (j + 1) * DIN) + w[b1 + j + 1];
    let x2 = dot_f28(f, fBase, w, (j + 2) * DIN) + w[b1 + j + 2];
    let x3 = dot_f28(f, fBase, w, (j + 3) * DIN) + w[b1 + j + 3];
    return silu4(vec4<f32>(x0, x1, x2, x3));
}

fn dot_64(a0: vec4<f32>, a1: vec4<f32>, a2: vec4<f32>, a3: vec4<f32>,
          a4: vec4<f32>, a5: vec4<f32>, a6: vec4<f32>, a7: vec4<f32>,
          a8: vec4<f32>, a9: vec4<f32>, a10: vec4<f32>, a11: vec4<f32>,
          a12: vec4<f32>, a13: vec4<f32>, a14: vec4<f32>, a15: vec4<f32>,
          w: read_store<f32, 1>, o: i32) -> f32 {
    var s = dot(a0,  vec4<f32>(w[o + 0],  w[o + 1],  w[o + 2],  w[o + 3]));
    s +=    dot(a1,  vec4<f32>(w[o + 4],  w[o + 5],  w[o + 6],  w[o + 7]));
    s +=    dot(a2,  vec4<f32>(w[o + 8],  w[o + 9],  w[o + 10], w[o + 11]));
    s +=    dot(a3,  vec4<f32>(w[o + 12], w[o + 13], w[o + 14], w[o + 15]));
    s +=    dot(a4,  vec4<f32>(w[o + 16], w[o + 17], w[o + 18], w[o + 19]));
    s +=    dot(a5,  vec4<f32>(w[o + 20], w[o + 21], w[o + 22], w[o + 23]));
    s +=    dot(a6,  vec4<f32>(w[o + 24], w[o + 25], w[o + 26], w[o + 27]));
    s +=    dot(a7,  vec4<f32>(w[o + 28], w[o + 29], w[o + 30], w[o + 31]));
    s +=    dot(a8,  vec4<f32>(w[o + 32], w[o + 33], w[o + 34], w[o + 35]));
    s +=    dot(a9,  vec4<f32>(w[o + 36], w[o + 37], w[o + 38], w[o + 39]));
    s +=    dot(a10, vec4<f32>(w[o + 40], w[o + 41], w[o + 42], w[o + 43]));
    s +=    dot(a11, vec4<f32>(w[o + 44], w[o + 45], w[o + 46], w[o + 47]));
    s +=    dot(a12, vec4<f32>(w[o + 48], w[o + 49], w[o + 50], w[o + 51]));
    s +=    dot(a13, vec4<f32>(w[o + 52], w[o + 53], w[o + 54], w[o + 55]));
    s +=    dot(a14, vec4<f32>(w[o + 56], w[o + 57], w[o + 58], w[o + 59]));
    s +=    dot(a15, vec4<f32>(w[o + 60], w[o + 61], w[o + 62], w[o + 63]));
    return s;
}

fn l2_v4(a0: vec4<f32>, a1: vec4<f32>, a2: vec4<f32>, a3: vec4<f32>,
         a4: vec4<f32>, a5: vec4<f32>, a6: vec4<f32>, a7: vec4<f32>,
         a8: vec4<f32>, a9: vec4<f32>, a10: vec4<f32>, a11: vec4<f32>,
         a12: vec4<f32>, a13: vec4<f32>, a14: vec4<f32>, a15: vec4<f32>,
         w: read_store<f32, 1>, j: i32) -> vec4<f32> {
    let w2 = 1856;
    let b2 = 5952;
    let x0 = dot_64(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, w2 + (j + 0) * H) + w[b2 + j + 0];
    let x1 = dot_64(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, w2 + (j + 1) * H) + w[b2 + j + 1];
    let x2 = dot_64(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, w2 + (j + 2) * H) + w[b2 + j + 2];
    let x3 = dot_64(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, w2 + (j + 3) * H) + w[b2 + j + 3];
    return silu4(vec4<f32>(x0, x1, x2, x3));
}

@kernel @cpu @grid(1)
fn k_acoustics_solve(g: grid<1>, lPack: read_store<f32, 1>, srcPack: read_store<f32, 1>,
                     boxes: read_store<f32, 1>, w: read_store<f32, 1>,
                     f: rw_store<f32, 1>, out: write_store<f32, 1>,
                     nOcc: i32, nAll: i32, n: i32) {
    let i = g.x() as i32;
    if i >= n { return; }

    let lx = lPack[0]; let ly = lPack[1]; let lz = lPack[2];
    let lHitFrac = lPack[3]; let lMeanFree = lPack[4]; let lMeanRefl = lPack[5];
    let lSkyOpen = lPack[6]; let lMinWall = lPack[7]; let lVolProxy = lPack[8];

    let sb = i * 5;
    let sx = srcPack[sb + 0]; let sy = srcPack[sb + 1]; let sz = srcPack[sb + 2];
    let freqHz = srcPack[sb + 3]; let hitsOv = srcPack[sb + 4];

    let dx = sx - lx; let dy = sy - ly; let dz = sz - lz;
    let dist = sqrt(dx * dx + dy * dy + dz * dz);
    let invD = 1.0 / max(0.1, dist);

    // 6-ray source enclosure stencil (single pass over nAll boxes, zero divisions)
    var d0 = 28.0; var d1 = 28.0; var d2 = 28.0; var d3 = 28.0; var d4 = 28.0; var d5 = 28.0;
    var r0 = -1.0; var r1 = -1.0; var r2 = -1.0; var r3 = -1.0; var r4 = -1.0; var r5 = -1.0;
    for (var bi = 0; bi < nAll; bi = bi + 1) {
        let bb = bi * 7;
        let mnx = boxes[bb + 0]; let mny = boxes[bb + 1]; let mnz = boxes[bb + 2];
        let mxx = boxes[bb + 3]; let mxy = boxes[bb + 4]; let mxz = boxes[bb + 5];
        let rf = boxes[bb + 6];
        let inX = sx >= mnx && sx <= mxx;
        let inY = sy >= mny && sy <= mxy;
        let inZ = sz >= mnz && sz <= mxz;
        if inY && inZ {
            if mnx >= sx + 0.03 && mnx - sx < d0 { d0 = mnx - sx; r0 = rf; }
            else if inX && mxx >= sx + 0.03 && mxx - sx < d0 { d0 = 0.03; r0 = rf; }
            if mxx <= sx - 0.03 && sx - mxx < d1 { d1 = sx - mxx; r1 = rf; }
            else if inX && mnx <= sx - 0.03 && sx - mnx < d1 { d1 = 0.03; r1 = rf; }
        }
        if inX && inZ {
            if mny >= sy + 0.03 && mny - sy < d2 { d2 = mny - sy; r2 = rf; }
            else if inY && mxy >= sy + 0.03 && mxy - sy < d2 { d2 = 0.03; r2 = rf; }
            if mxy <= sy - 0.03 && sy - mxy < d3 { d3 = sy - mxy; r3 = rf; }
            else if inY && mny <= sy - 0.03 && sy - mny < d3 { d3 = 0.03; r3 = rf; }
        }
        if inX && inY {
            if mnz >= sz + 0.03 && mnz - sz < d4 { d4 = mnz - sz; r4 = rf; }
            else if inZ && mxz >= sz + 0.03 && mxz - sz < d4 { d4 = 0.03; r4 = rf; }
            if mxz <= sz - 0.03 && sz - mxz < d5 { d5 = sz - mxz; r5 = rf; }
            else if inZ && mnz <= sz - 0.03 && sz - mnz < d5 { d5 = 0.03; r5 = rf; }
        }
    }

    var sHits = 0.0; var sReflSum = 0.0; var sMinD = 28.0;
    let sDistSum = d0 + d1 + d2 + d3 + d4 + d5;
    if r0 >= 0.0 { sHits += 1.0; sReflSum += r0; sMinD = min(sMinD, d0); }
    if r1 >= 0.0 { sHits += 1.0; sReflSum += r1; sMinD = min(sMinD, d1); }
    if r2 >= 0.0 { sHits += 1.0; sReflSum += r2; sMinD = min(sMinD, d2); }
    if r3 >= 0.0 { sHits += 1.0; sReflSum += r3; sMinD = min(sMinD, d3); }
    if r4 >= 0.0 { sHits += 1.0; sReflSum += r4; sMinD = min(sMinD, d4); }
    if r5 >= 0.0 { sHits += 1.0; sReflSum += r5; sMinD = min(sMinD, d5); }
    let sHitFrac = sHits / 6.0;
    let sMeanFree = log(1.0 + sDistSum / 6.0) * 0.28;
    var sMeanRefl = 0.0;
    if sHits > 0.0 { sMeanRefl = sReflSum / sHits; }
    var sSkyOpen = 1.0;
    if r2 >= 0.0 { sSkyOpen = 0.0; }
    let sMinWall = 1.0 / (1.0 + sMinD);

    // Direct occlusion & blocker-edge 6-face knife-edge Fresnel aperture probe
    var dHits = 0;
    var firstT = dist;
    var firstIdx = -1;
    if dist >= 1e-3 {
        let inv = 1.0 / dist;
        let ux = dx * inv; let uy = dy * inv; let uz = dz * inv;
        let lim = dist - 0.02;
        for (var bi = 0; bi < nOcc; bi = bi + 1) {
            let t = ray_hit_t(lx, ly, lz, ux, uy, uz, boxes, bi, 0.02, lim);
            if t >= 0.0 {
                dHits = dHits + 1;
                if t < firstT { firstT = t; firstIdx = bi; }
            }
        }
    }

    var firstHitFrac = 1.0;
    var detour = 0.0;
    var clearFrac = 1.0;
    if dHits > 0 && firstIdx >= 0 {
        let inv = 1.0 / dist;
        let hx = lx + dx * inv * firstT;
        let hy = ly + dy * inv * firstT;
        let hz = lz + dz * inv * firstT;
        let bb = firstIdx * 7;
        let mnx = boxes[bb + 0]; let mny = boxes[bb + 1]; let mnz = boxes[bb + 2];
        let mxx = boxes[bb + 3]; let mxy = boxes[bb + 4]; let mxz = boxes[bb + 5];
        let m = 0.28;
        let c0 = eval_cand(lx, ly, lz, sx, sy, sz, dist, hx, mxy + m, hz, boxes, nOcc);
        let c1 = eval_cand(lx, ly, lz, sx, sy, sz, dist, mnx - m, hy, hz, boxes, nOcc);
        let c2 = eval_cand(lx, ly, lz, sx, sy, sz, dist, mxx + m, hy, hz, boxes, nOcc);
        let c3 = eval_cand(lx, ly, lz, sx, sy, sz, dist, hx, hy, mnz - m, boxes, nOcc);
        let c4 = eval_cand(lx, ly, lz, sx, sy, sz, dist, hx, hy, mxz + m, boxes, nOcc);
        let c5 = eval_cand(lx, ly, lz, sx, sy, sz, dist, 0.5 * (mnx + mxx), mxy + m, 0.5 * (mnz + mxz), boxes, nOcc);
        detour = 12.0 + 4.0 * (dHits as f32);
        detour = min(detour, min(min(c0.x, c1.x), min(c2.x, c3.x)));
        detour = min(detour, min(c4.x, c5.x));
        clearFrac = (c0.y + c1.y + c2.y + c3.y + c4.y + c5.y) / 6.0;
        firstHitFrac = firstT * inv;
    }

    var hits = dHits as f32;
    if hitsOv >= 0.0 { hits = max(hits, hitsOv); }
    var det = 0.0;
    var t125 = 1.0; var t500 = 1.0; var t2k = 1.0; var t8k = 1.0;
    var hasHit = 0.0;
    if hits > 0.0 {
        hasHit = 1.0;
        det = max(0.02, detour);
        t125 = maekawa_bk(det, 125.0);
        t500 = maekawa_bk(det, 500.0);
        t2k  = maekawa_bk(det, 2000.0);
        t8k  = maekawa_bk(det, 8000.0);
    }

    let fBase = i * DIN;
    f[fBase + 0]  = lHitFrac;  f[fBase + 1]  = lMeanFree; f[fBase + 2]  = lMeanRefl;
    f[fBase + 3]  = lSkyOpen;  f[fBase + 4]  = lMinWall;  f[fBase + 5]  = lVolProxy;
    f[fBase + 6]  = sHitFrac;  f[fBase + 7]  = sMeanFree; f[fBase + 8]  = sMeanRefl;
    f[fBase + 9]  = sSkyOpen;  f[fBase + 10] = sMinWall;
    f[fBase + 11] = dist / 45.0;
    f[fBase + 12] = 1.0 / (1.0 + 0.25 * dist);
    f[fBase + 13] = dy * invD;
    f[fBase + 14] = lHitFrac * sHitFrac;
    f[fBase + 15] = min(3.0, hits) / 3.0;
    f[fBase + 16] = hasHit;
    f[fBase + 17] = firstHitFrac;
    f[fBase + 18] = clearFrac;
    f[fBase + 19] = log(1.0 + det) * 0.35;
    f[fBase + 20] = t125; f[fBase + 21] = t500; f[fBase + 22] = t2k; f[fBase + 23] = t8k;
    f[fBase + 24] = log(max(40.0, freqHz) / 440.0) * 0.35;
    f[fBase + 25] = 0.5 * (lMeanRefl + sMeanRefl);
    f[fBase + 26] = min(lMeanFree, sMeanFree);
    f[fBase + 27] = abs(lHitFrac - sHitFrac);

    let a0  = l1_v4(f, fBase, w, 0);  let a1  = l1_v4(f, fBase, w, 4);
    let a2  = l1_v4(f, fBase, w, 8);  let a3  = l1_v4(f, fBase, w, 12);
    let a4  = l1_v4(f, fBase, w, 16); let a5  = l1_v4(f, fBase, w, 20);
    let a6  = l1_v4(f, fBase, w, 24); let a7  = l1_v4(f, fBase, w, 28);
    let a8  = l1_v4(f, fBase, w, 32); let a9  = l1_v4(f, fBase, w, 36);
    let a10 = l1_v4(f, fBase, w, 40); let a11 = l1_v4(f, fBase, w, 44);
    let a12 = l1_v4(f, fBase, w, 48); let a13 = l1_v4(f, fBase, w, 52);
    let a14 = l1_v4(f, fBase, w, 56); let a15 = l1_v4(f, fBase, w, 60);

    let b0  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 0);
    let b1  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 4);
    let b2  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 8);
    let b3  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 12);
    let b4  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 16);
    let b5  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 20);
    let b6  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 24);
    let b7  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 28);
    let b8  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 32);
    let b9  = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 36);
    let b10 = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 40);
    let b11 = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 44);
    let b12 = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 48);
    let b13 = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 52);
    let b14 = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 56);
    let b15 = l2_v4(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, w, 60);

    let o = i * 4;
    for (var c = 0; c < 4; c = c + 1) {
        let v = dot_64(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14, b15, w, 6016 + c * H)
              + w[6272 + c] + dot_f28(f, fBase, w, 6276 + c * DIN) + w[6388 + c];
        out[o + c] = v;
    }
}
`;

export class SceneAcousticsOrganNet {
    constructor() {
        ensureTensorReady();
        this.model = new AcousticsOrganMLP();
        this.loaded = false;
        this.lastInferMs = 0;
        this.lastStencil = null;
        this._wPacked = new Float32Array(ACOUSTICS_WEIGHT_FLOATS);
        this._wReady = false;
        this._lPack = new Float32Array(9);
        this._lsAxis = new Float32Array(6);
        this._lsCache = {};
        this._srcPack = new Float32Array(32 * 5);
        this._featBuf = new Float32Array(32 * ACOUSTICS_DIN);
        this._outBuf = new Float32Array(32 * ACOUSTICS_DOUT);
        this._resPool = [];
        this._kSolve = bro.kernel
            ? bro.kernel.compile(ACOUSTICS_CPU_BK, { file: 'acoustics_fused_v2.bk' }).kernel('k_acoustics_solve')
            : null;
    }

    syncHostCache() {
        const m = this.model;
        let p = 0;
        for (const t of [m.fc1.W, m.fc1.b, m.fc2.W, m.fc2.b, m.fc3.W, m.fc3.b, m.skip.W, m.skip.b]) {
            t.download(this._wPacked.subarray(p, p + t.size));
            p += t.size;
        }
        this._wReady = true;
    }

    load(filePath) {
        loadModelSafetensors(filePath, this.model, 'acoustics');
        this.syncHostCache();
        this.loaded = true;
    }

    save(filePath) {
        saveModelSafetensors(filePath, this.model, 'acoustics');
        this.syncHostCache();
        this.loaded = true;
    }

    // Fused zero-allocation native @cpu SIMD evaluation for all voices in any 3D world.
    predictBatch(listener, sources, hitsArr = null, world = DEFAULT_WORLD) {
        if (!this._wReady) this.syncHostCache();
        const N = sources.length;
        if (this._featBuf.length < N * ACOUSTICS_DIN) {
            this._srcPack = new Float32Array(N * 5);
            this._featBuf = new Float32Array(N * ACOUSTICS_DIN);
            this._outBuf = new Float32Array(N * ACOUSTICS_DOUT);
        }
        const ls = computeListenerStencil(listener, world, this._lsAxis, this._lsCache);
        this.lastStencil = ls;
        const lp = this._lPack;
        lp[0] = listener[0]; lp[1] = listener[1]; lp[2] = listener[2];
        lp[3] = ls.hitFrac; lp[4] = ls.meanFree; lp[5] = ls.meanRefl;
        lp[6] = ls.skyOpen; lp[7] = ls.minWall; lp[8] = ls.volProxy;

        const sp = this._srcPack;
        for (let i = 0; i < N; i++) {
            const s = sources[i];
            const b = i * 5;
            sp[b + 0] = s.pos[0]; sp[b + 1] = s.pos[1]; sp[b + 2] = s.pos[2];
            sp[b + 3] = s.freq || 440;
            sp[b + 4] = hitsArr ? hitsArr[i] : -1;
        }
        const boxesPacked = packWorldBoxes(world);
        this._kSolve.run([N], lp, sp, boxesPacked, this._wPacked, this._featBuf, this._outBuf, world._nOcc, world._nAll, N);

        const out = this._outBuf;
        const results = new Array(N);
        for (let n = 0; n < N; n++) {
            const o = n * 4;
            const diffGain = out[o + 0] < 0.05 ? 0.05 : (out[o + 0] > 1.0 ? 1.0 : out[o + 0]);
            const cutoffNorm = out[o + 1] < 0.0 ? 0.0 : (out[o + 1] > 1.0 ? 1.0 : out[o + 1]);
            const occMuffle = out[o + 2] < 0.0 ? 0.0 : (out[o + 2] > 0.95 ? 0.95 : out[o + 2]);
            const wetSend = out[o + 3] < 0.0 ? 0.0 : (out[o + 3] > 0.85 ? 0.85 : out[o + 3]);
            results[n] = {
                diffGain, cutoffNorm,
                cutoffHz: 200.0 * Math.exp(cutoffNorm * 4.605170186),
                occMuffle, wetSend,
            };
        }
        return results;
    }

    // Reference bro.tensor batched forward (for training & parity check).
    predictTensor(featHost, N) {
        const g = bro.tensor;
        const xT = g.createTensor(N, ACOUSTICS_DIN, 'fp32');
        xT.upload(featHost.subarray(0, N * ACOUSTICS_DIN));
        const yT = this.model.forward(xT, N, false);
        const out = new Float32Array(N * ACOUSTICS_DOUT);
        yT.download(out);
        return out;
    }
}
