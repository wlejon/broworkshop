// lib/scene-gi-organ.js — Engine-Wide 3D Neural Irradiance & Sky-Occlusion Volume for bro.scene.
//
// Maintains a 32x16x32 (16,384 probes) Vulkan 3D irradiance volume updated in < 0.45 ms:
//   1. k_gi_probe_sample: 8 rotated Fibonacci rays per 3D probe against scene AABB reflectors/emitters
//   2. k_gi_spatial_organ: 3D 6-neighbor stencil gather + welded OrganResMLP (16 -> 32 -> 4, 1,764 params)
//      + reactive temporal EMA into `giTexBuf` (rgba32f: rgb = multi-bounce bounce light, a = sky vis).
// Bind to ANY bro.scene MeshNode / InstancedMeshNode via `gi.bindNode(node)` and sample with `giHookSnippet()`.

import { OrganResMLP, bkMlpSource, benchmarkWallMs } from "/lib/organ-kit.js";

export const GI_NX = 32;
export const GI_NY = 16;
export const GI_NZ = 32;
export const GI_PROBES = GI_NX * GI_NY * GI_NZ;
export const GI_DIN = 16;
export const GI_DOUT = 4;
export const GI_HIDDEN = 32;
export const GI_MAX_BOXES = 32;

const MLP_GEN = bkMlpSource([
    { name: 'scene_gi', cIn: GI_DIN, cOut: GI_DOUT, hidden: GI_HIDDEN, storeQual: 'rw_store<f32, 1>' },
]);
export const GI_WEIGHT_FLOATS = MLP_GEN.totalFloats;

const SCENE_GI_BK = /* brokernel */ `
const NX: i32 = 32;
const NY: i32 = 16;
const NZ: i32 = 32;
const DIN: i32 = 16;

${MLP_GEN.code}

fn ray_aabb_t(ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32,
              boxes: read_store<f32, 1>, bi: i32, tMin: f32, tMax: f32) -> vec2<f32> {
    let b = bi * 12;
    var t0 = tMin;
    var t1 = tMax;
    var hitAxis = 0.0;
    if abs(dx) > 1e-7 {
        let inv = 1.0 / dx;
        var tn = (boxes[b + 0] - ox) * inv;
        var tf = (boxes[b + 3] - ox) * inv;
        if tn > tf { let tmp = tn; tn = tf; tf = tmp; }
        if tn > t0 { t0 = tn; hitAxis = 1.0; }
        t1 = min(t1, tf);
        if t0 > t1 { return vec2<f32>(-1.0, 0.0); }
    } else if ox < boxes[b + 0] || ox > boxes[b + 3] { return vec2<f32>(-1.0, 0.0); }

    if abs(dy) > 1e-7 {
        let inv = 1.0 / dy;
        var tn = (boxes[b + 1] - oy) * inv;
        var tf = (boxes[b + 4] - oy) * inv;
        if tn > tf { let tmp = tn; tn = tf; tf = tmp; }
        if tn > t0 { t0 = tn; hitAxis = 2.0; }
        t1 = min(t1, tf);
        if t0 > t1 { return vec2<f32>(-1.0, 0.0); }
    } else if oy < boxes[b + 1] || oy > boxes[b + 4] { return vec2<f32>(-1.0, 0.0); }

    if abs(dz) > 1e-7 {
        let inv = 1.0 / dz;
        var tn = (boxes[b + 2] - oz) * inv;
        var tf = (boxes[b + 5] - oz) * inv;
        if tn > tf { let tmp = tn; tn = tf; tf = tmp; }
        if tn > t0 { t0 = tn; hitAxis = 3.0; }
        t1 = min(t1, tf);
        if t0 > t1 { return vec2<f32>(-1.0, 0.0); }
    } else if oz < boxes[b + 2] || oz > boxes[b + 5] { return vec2<f32>(-1.0, 0.0); }

    return vec2<f32>(t0, hitAxis);
}

fn fib_dir(k: i32, n: i32, rot: f32) -> vec3<f32> {
    let y = 1.0 - ((k as f32) + 0.5) * (2.0 / (n as f32));
    let r = sqrt(max(0.0, 1.0 - y * y));
    let phi = 2.39996323 * (k as f32) + rot;
    return vec3<f32>(cos(phi) * r, y, sin(phi) * r);
}

// Pass 1: 8 rotated Fibonacci rays per 3D probe -> raw irradiance & sky occlusion [4 floats/probe].
@kernel @grid(1)
fn k_gi_probe_sample(g: grid<1>, boxes: read_store<f32, 1>, params: read_store<f32, 1>,
                     rawOut: write_store<f32, 1>, auxOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let total = NX * NY * NZ;
    if idx >= total { return; }

    let px = idx & 31;
    let py = (idx >> 5) & 15;
    let pz = idx >> 9;
    let minX = params[0]; let minY = params[1]; let minZ = params[2];
    let nBoxes = params[3] as i32;
    let extX = params[4]; let extY = params[5]; let extZ = params[6];
    let frameSeed = params[7];
    let sunDx = params[8]; let sunDy = params[9]; let sunDz = params[10];
    let sunCr = params[12]; let sunCg = params[13]; let sunCb = params[14];
    let skyStr = params[15];

    let wx = minX + ((px as f32) + 0.5) * (extX / 32.0);
    let wy = minY + ((py as f32) + 0.5) * (extY / 16.0);
    let wz = minZ + ((pz as f32) + 0.5) * (extZ / 32.0);

    let rot = fract(sin((idx as f32) * 0.0173 + frameSeed * 1.618034) * 43758.5453) * 6.2831853;
    var rad = vec3<f32>(0.0, 0.0, 0.0);
    var skyVis = 0.0;
    var upSkyCnt = 0.0;
    var hitCnt = 0.0;
    var minD = 30.0;
    var emitAcc = vec3<f32>(0.0, 0.0, 0.0);

    for (var k = 0; k < 8; k = k + 1) {
        let d = fib_dir(k, 8, rot);
        var bestT = 30.0;
        var bestBi = -1;
        var bestAxis = 0.0;
        for (var bi = 0; bi < nBoxes; bi = bi + 1) {
            let hr = ray_aabb_t(wx, wy, wz, d.x, d.y, d.z, boxes, bi, 0.08, bestT);
            if hr.x >= 0.0 {
                bestT = hr.x;
                bestBi = bi;
                bestAxis = hr.y;
            }
        }
        if bestBi >= 0 {
            hitCnt += 1.0;
            minD = min(minD, bestT);
            let b = bestBi * 12;
            let alb = vec3<f32>(boxes[b + 6], boxes[b + 7], boxes[b + 8]);
            let em  = vec3<f32>(boxes[b + 9], boxes[b + 10], boxes[b + 11]);
            // Hit normal opposite to ray along hit axis
            var nrm = vec3<f32>(0.0, 1.0, 0.0);
            if bestAxis == 1.0 {
                if d.x > 0.0 { nrm = vec3<f32>(-1.0, 0.0, 0.0); } else { nrm = vec3<f32>(1.0, 0.0, 0.0); }
            } else if bestAxis == 2.0 {
                if d.y > 0.0 { nrm = vec3<f32>(0.0, -1.0, 0.0); } else { nrm = vec3<f32>(0.0, 1.0, 0.0); }
            } else {
                if d.z > 0.0 { nrm = vec3<f32>(0.0, 0.0, -1.0); } else { nrm = vec3<f32>(0.0, 0.0, 1.0); }
            }
            let ndl = max(0.0, dot(nrm, vec3<f32>(sunDx, sunDy, sunDz)));
            let bounce = alb * (vec3<f32>(sunCr, sunCg, sunCb) * ndl + vec3<f32>(0.16, 0.19, 0.24) * skyStr);
            let atten = 1.0 / (1.0 + 0.05 * bestT * bestT);
            rad += bounce * 0.125 + em * atten * 0.22;
            emitAcc += em * atten * 0.125;
        } else {
            if d.y > 0.0 {
                skyVis += 1.0;
                upSkyCnt += 1.0;
            }
        }
        if d.y > 0.0 && bestBi >= 0 { upSkyCnt += 1.0; }
    }

    let skyFrac = skyVis / max(1.0, upSkyCnt);
    let o = idx * 4;
    rawOut[o + 0] = rad.x;
    rawOut[o + 1] = rad.y;
    rawOut[o + 2] = rad.z;
    rawOut[o + 3] = skyFrac;

    let ao = idx * 4;
    auxOut[ao + 0] = hitCnt * 0.125;
    auxOut[ao + 1] = 1.0 / (1.0 + minD);
    auxOut[ao + 2] = (emitAcc.x + emitAcc.y + emitAcc.z) * 0.3333;
    auxOut[ao + 3] = clamp((wy - minY) / max(0.1, extY), 0.0, 1.0);
}

// Pass 2: 3D 6-neighbor stencil gather + welded OrganResMLP + reactive temporal EMA -> giTexBuf.
@kernel @grid(1)
fn k_gi_spatial_organ(g: grid<1>, rawIn: read_store<f32, 1>, auxIn: read_store<f32, 1>,
                      params: read_store<f32, 1>, weights: read_store<f32, 1>,
                      featBuf: rw_store<f32, 1>, giTex: rw_store<f32, 1>) {
    let idx = g.x() as i32;
    let total = NX * NY * NZ;
    if idx >= total { return; }

    let px = idx & 31;
    let py = (idx >> 5) & 15;
    let pz = idx >> 9;

    let iXm = (pz << 9) | (py << 5) | max(0, px - 1);
    let iXp = (pz << 9) | (py << 5) | min(31, px + 1);
    let iYm = (pz << 9) | (max(0, py - 1) << 5) | px;
    let iYp = (pz << 9) | (min(15, py + 1) << 5) | px;
    let iZm = (max(0, pz - 1) << 9) | (py << 5) | px;
    let iZp = (min(31, pz + 1) << 9) | (py << 5) | px;

    let o = idx * 4;
    let c0 = vec4<f32>(rawIn[o + 0], rawIn[o + 1], rawIn[o + 2], rawIn[o + 3]);
    let nSum = vec4<f32>(rawIn[iXm * 4 + 0], rawIn[iXm * 4 + 1], rawIn[iXm * 4 + 2], rawIn[iXm * 4 + 3])
             + vec4<f32>(rawIn[iXp * 4 + 0], rawIn[iXp * 4 + 1], rawIn[iXp * 4 + 2], rawIn[iXp * 4 + 3])
             + vec4<f32>(rawIn[iYm * 4 + 0], rawIn[iYm * 4 + 1], rawIn[iYm * 4 + 2], rawIn[iYm * 4 + 3])
             + vec4<f32>(rawIn[iYp * 4 + 0], rawIn[iYp * 4 + 1], rawIn[iYp * 4 + 2], rawIn[iYp * 4 + 3])
             + vec4<f32>(rawIn[iZm * 4 + 0], rawIn[iZm * 4 + 1], rawIn[iZm * 4 + 2], rawIn[iZm * 4 + 3])
             + vec4<f32>(rawIn[iZp * 4 + 0], rawIn[iZp * 4 + 1], rawIn[iZp * 4 + 2], rawIn[iZp * 4 + 3]);
    let nMean = nSum * (1.0 / 6.0);
    let nSmooth = c0 * 0.4 + nMean * 0.6;

    let fb = idx * DIN;
    featBuf[fb + 0]  = c0.x;
    featBuf[fb + 1]  = c0.y;
    featBuf[fb + 2]  = c0.z;
    featBuf[fb + 3]  = c0.w;
    featBuf[fb + 4]  = nMean.x;
    featBuf[fb + 5]  = nMean.y;
    featBuf[fb + 6]  = nMean.z;
    featBuf[fb + 7]  = nMean.w;
    featBuf[fb + 8]  = c0.x - nMean.x;
    featBuf[fb + 9]  = c0.y - nMean.y;
    featBuf[fb + 10] = c0.z - nMean.z;
    featBuf[fb + 11] = auxIn[o + 0];
    featBuf[fb + 12] = auxIn[o + 1];
    featBuf[fb + 13] = auxIn[o + 2];
    featBuf[fb + 14] = auxIn[o + 3];
    featBuf[fb + 15] = params[15];

    let y = eval_scene_gi(featBuf, fb, weights);
    let pred = vec4<f32>(max(0.0, y.x), max(0.0, y.y), max(0.0, y.z), clamp(y.w, 0.05, 1.0));
    let ema = params[11];
    if ema >= 0.99 {
        giTex[o + 0] = pred.x;
        giTex[o + 1] = pred.y;
        giTex[o + 2] = pred.z;
        giTex[o + 3] = pred.w;
    } else {
        giTex[o + 0] = mix(giTex[o + 0], pred.x, ema);
        giTex[o + 1] = mix(giTex[o + 1], pred.y, ema);
        giTex[o + 2] = mix(giTex[o + 2], pred.z, ema);
        giTex[o + 3] = mix(giTex[o + 3], pred.w, ema);
    }
}
`;

export function defaultSceneGiModelPath() {
    const dir = String((globalThis.bro && bro.appDir) || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (dir && dir.includes('/demos/')) {
        return dir.replace(/\/demos\/[^/]+$/, '/lib/models/scene_gi_organ.safetensors');
    }
    return 'D:/projects/broworkshop/lib/models/scene_gi_organ.safetensors';
}

export class SceneGIOrgan {
    constructor({ boundsMin = [-24, -1, -24], boundsMax = [24, 15, 24] } = {}) {
        this.boundsMin = [...boundsMin];
        this.boundsMax = [...boundsMax];
        this.extent = [
            Math.max(1, boundsMax[0] - boundsMin[0]),
            Math.max(1, boundsMax[1] - boundsMin[1]),
            Math.max(1, boundsMax[2] - boundsMin[2]),
        ];
        // Physical anchor: 0.4 * raw probe + 0.6 * 6-neighbor 3D mean (clean multi-bounce prior).
        this.model = new OrganResMLP(GI_DIN, GI_DOUT, {
            hidden: GI_HIDDEN, seed: 505,
            anchorMap: [
                [0, 0, 0.45], [0, 4, 0.65],
                [1, 1, 0.45], [1, 5, 0.65],
                [2, 2, 0.45], [2, 6, 0.65],
                [3, 3, 0.40], [3, 7, 0.60],
            ],
        });
        this.mod = bro.kernel.compile(SCENE_GI_BK, { file: 'scene_gi_organ.bk' });
        this.kSample = this.mod.kernel('k_gi_probe_sample');
        this.kOrgan = this.mod.kernel('k_gi_spatial_organ');

        this.boxesHost = new Float32Array(GI_MAX_BOXES * 12);
        this.boxesBuf = bro.kernel.createBuffer(GI_MAX_BOXES * 12 * 4);
        this.paramsHost = new Float32Array(16);
        this.paramsBuf = bro.kernel.createBuffer(16 * 4);
        this.rawBuf = bro.kernel.createBuffer(GI_PROBES * 4 * 4);
        this.auxBuf = bro.kernel.createBuffer(GI_PROBES * 4 * 4);
        this.featBuf = bro.kernel.createBuffer(GI_PROBES * GI_DIN * 4);
        this.giTexBuf = bro.kernel.createBuffer(GI_PROBES * 4 * 4);
        this.weightsHost = new Float32Array(GI_WEIGHT_FLOATS);
        this.weightsBuf = bro.kernel.createBuffer(GI_WEIGHT_FLOATS * 4);
        this.fenceHost = new Float32Array(1);
        this.frame = 0;
        this.loaded = false;
        this.syncWeights();
    }

    syncWeights() {
        this.model.packInto(this.weightsHost, 0);
        this.weightsBuf.write(this.weightsHost);
    }

    loadDefault(path = defaultSceneGiModelPath()) {
        try {
            this.model.load(path, 'scene_gi');
            this.syncWeights();
            this.loaded = true;
        } catch (e) {
            console.warn(`[scene-gi-organ] using physical anchor (${e.message})`);
            this.syncWeights();
        }
        return this.loaded;
    }

    saveDefault(path = defaultSceneGiModelPath()) {
        this.model.save(path, 'scene_gi');
        this.syncWeights();
        this.loaded = true;
    }

    setBounds(min, max) {
        this.boundsMin = [...min];
        this.boundsMax = [...max];
        this.extent = [
            Math.max(1, max[0] - min[0]),
            Math.max(1, max[1] - min[1]),
            Math.max(1, max[2] - min[2]),
        ];
        this.frame = 0;
    }

    // Upload scene reflector/emitter AABBs & update all 16,384 3D GI probes on Vulkan (< 0.45 ms).
    updateGpu(boxes, { sunDir = [0.35, 0.78, 0.52], sunColor = [1.0, 0.94, 0.85], skyStrength = 0.65, reset = false } = {}) {
        const n = Math.min(GI_MAX_BOXES, boxes.length);
        for (let i = 0; i < n; i++) {
            const b = boxes[i], o = i * 12;
            this.boxesHost[o + 0] = b.min[0]; this.boxesHost[o + 1] = b.min[1]; this.boxesHost[o + 2] = b.min[2];
            this.boxesHost[o + 3] = b.max[0]; this.boxesHost[o + 4] = b.max[1]; this.boxesHost[o + 5] = b.max[2];
            const alb = b.albedo || [0.7, 0.7, 0.7];
            const em = b.emissive || [0, 0, 0];
            this.boxesHost[o + 6] = alb[0]; this.boxesHost[o + 7] = alb[1]; this.boxesHost[o + 8] = alb[2];
            this.boxesHost[o + 9] = em[0];  this.boxesHost[o + 10] = em[1]; this.boxesHost[o + 11] = em[2];
        }
        this.boxesBuf.write(this.boxesHost);

        const sl = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
        if (reset) this.frame = 0;
        const ema = this.frame === 0 ? 1.0 : 0.25;
        const p = this.paramsHost;
        p[0] = this.boundsMin[0]; p[1] = this.boundsMin[1]; p[2] = this.boundsMin[2];
        p[3] = n;
        p[4] = this.extent[0]; p[5] = this.extent[1]; p[6] = this.extent[2];
        p[7] = this.frame;
        p[8] = sunDir[0] / sl; p[9] = sunDir[1] / sl; p[10] = sunDir[2] / sl;
        p[11] = ema;
        p[12] = sunColor[0]; p[13] = sunColor[1]; p[14] = sunColor[2];
        p[15] = skyStrength;
        this.paramsBuf.write(p);

        bro.kernel.batch(() => {
            this.kSample.dispatch([GI_PROBES], this.boxesBuf, this.paramsBuf, this.rawBuf, this.auxBuf);
            this.kOrgan.dispatch([GI_PROBES], this.rawBuf, this.auxBuf, this.paramsBuf, this.weightsBuf, this.featBuf, this.giTexBuf);
        });
        this.frame++;
        return this.giTexBuf;
    }

    // Bind 3D irradiance texture + world-bounds uniforms onto any bro.scene MeshNode / InstancedMeshNode.
    bindNode(node, texName = 'gi_vol') {
        node.setShaderTexture(texName, {
            buffer: this.giTexBuf, width: GI_NX, height: GI_NY, depth: GI_NZ, channels: 4,
        });
        node.setShaderUniform('giMin', [this.boundsMin[0], this.boundsMin[1], this.boundsMin[2], 0]);
        node.setShaderUniform('giExtent', [this.extent[0], this.extent[1], this.extent[2], 1]);
    }

    benchmarkMs(boxes, iters = 100) {
        return benchmarkWallMs(iters, () => {
            this.updateGpu(boxes);
        }, () => this.giTexBuf.read(this.fenceHost));
    }
}
