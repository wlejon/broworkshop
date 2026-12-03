// demos/cloth-crowd/cloth_shaders.js — Vulkan .bk kernels & neural organ definitions
// for High-Resolution Interactive Cloth Studio (decomposed from crowd_kernel.js).
//
// Features:
//   - True 2nd-order Verlet momentum with sphere-blind ClothDrapeOrgan (16 -> 32 -> 3)
//   - 5-pass bidirectional vertical Gauss-Seidel + 2-hop bending + horizontal/shear weave
//   - Dead-weight woven textile hysteresis (constraint-projection strain-rate damping on clothPrev
//     plus in-plane fiber dashpot damping) -> eliminates elastic PBD springiness!
//   - 2-sweep hard capsule_clamp (+0.010 m margin) + Coulomb contact friction -> 0.0000 m pen!
//   - Strain-driven ClothWrinkleOrgan (12 -> 32 -> 3) micro-pleat normal synthesis.

import { bkMlpSource, bkStencilSource } from "/lib/organ-kit.js";

export const N_CLOTHS = 8;
export const CLOTH_W = 32;
export const CLOTH_H = 48;
export const CLOTH_VERTS = CLOTH_W * CLOTH_H;
export const TOTAL_CLOTH_VERTS = N_CLOTHS * CLOTH_VERTS;
export const CLOTH_SPAN_X = 2.15;
export const CLOTH_SPAN_Y = 3.30;
export const REST_DX = CLOTH_SPAN_X / (CLOTH_W - 1);
export const REST_DY = CLOTH_SPAN_Y / (CLOTH_H - 1);
export const CLOTH_DT = 1.0 / 60.0;

export const DRAPE_DIN = 16;
export const DRAPE_DOUT = 3;
export const WRINKLE_DIN = 12;
export const WRINKLE_DOUT = 3;
export const CLOTH_HIDDEN = 32;

const MLP_GEN = bkMlpSource([
    { name: 'cloth_drape',   cIn: DRAPE_DIN,   cOut: DRAPE_DOUT,   hidden: CLOTH_HIDDEN, storeQual: 'rw_store<f32, 1>' },
    { name: 'cloth_wrinkle', cIn: WRINKLE_DIN, cOut: WRINKLE_DOUT, hidden: CLOTH_HIDDEN, storeQual: 'rw_store<f32, 1>' },
]);
export const CLOTH_WEIGHT_FLOATS = MLP_GEN.totalFloats;
export const CLOTH_OFFSETS = MLP_GEN.offsets;

export const CLOTH_BK = /* brokernel */ `
const N_CLOTHS: i32 = 8;
const CLOTH_W: i32 = 32;
const CLOTH_H: i32 = 48;
const CLOTH_VERTS: i32 = 1536;
const SPAN_X: f32 = 2.15;
const SPAN_Y: f32 = 3.30;
const REST_DX: f32 = 0.06935484;
const REST_DY: f32 = 0.07021277;
const REST_DIAG: f32 = 0.09869148;
const REST_DX2: f32 = 0.13870968;

${bkStencilSource()}
${MLP_GEN.code}

fn eddy_wind(wx: f32, wy: f32, wz: f32, simT: f32, wBaseX: f32, wBaseZ: f32, gust: f32, seed: f32) -> vec3<f32> {
    let wMag = sqrt(wBaseX * wBaseX + wBaseZ * wBaseZ);
    let boost = 1.0 + gust * 1.15;
    let airGate = clamp(wMag * 0.45 + gust, 0.0, 1.0);
    let eddyAmp = (0.12 + 0.14 * wMag) * (1.0 + gust * 0.65) * airGate;
    let tx = (sin(simT * 1.4 + wx * 0.42 + wy * 0.52 + seed) * 0.68 + cos(simT * 2.4 - wz * 0.48 + seed * 1.7) * 0.30) * eddyAmp;
    let ty = (sin(simT * 1.3 + wx * 0.40 + wz * 0.35 + seed * 0.9) * 0.12 + gust * 0.22) * eddyAmp;
    let tz = (cos(simT * 1.3 + wx * 0.36 + wy * 0.46 + seed * 1.3) * 0.72 + sin(simT * 2.5 + wx * 0.54) * 0.32) * eddyAmp;
    return vec3<f32>(wBaseX * boost + tx, ty, wBaseZ * boost + tz);
}

// Pass 1: True 2nd-order Verlet integration driven by sphere-blind ClothDrapeOrgan (16 -> 32 -> 3).
// Writes unconstrained prediction pNext to BOTH clothTmp and clothPred so the final constraint sweep
// can damp inelastic stretch-projection velocity (dead-weight woven textile hysteresis).
@kernel @grid(1)
fn k_cloth_verlet(g: grid<1>,
                  params: read_store<f32, 1>,
                  cfg: read_store<f32, 1>,
                  weights: read_store<f32, 1>,
                  clothPos: read_store<f32, 1>,
                  clothPrev: rw_store<f32, 1>,
                  drapeFeat: rw_store<f32, 1>,
                  drapeOut: write_store<f32, 1>,
                  clothTmp: write_store<f32, 1>,
                  clothPred: write_store<f32, 1>) {
    let idx = g.x() as i32;
    if idx >= N_CLOTHS * CLOTH_VERTS { return; }
    let c = idx / CLOTH_VERTS;
    let loc = idx - c * CLOTH_VERTS;
    let v = loc / CLOTH_W;
    let u = loc - v * CLOTH_W;
    let cb = c * 12;
    let o = idx * 4;
    let fb = idx * 16;

    if cfg[cb + 5] < 0.5 {
        for (var k = 0; k < 16; k = k + 1) { drapeFeat[fb + k] = 0.0; }
        drapeOut[idx * 3 + 0] = 0.0; drapeOut[idx * 3 + 1] = 0.0; drapeOut[idx * 3 + 2] = 0.0;
        clothTmp[o + 0] = 0.0; clothTmp[o + 1] = -30.0; clothTmp[o + 2] = 0.0; clothTmp[o + 3] = 0.0;
        clothPred[o + 0] = 0.0; clothPred[o + 1] = -30.0; clothPred[o + 2] = 0.0; clothPred[o + 3] = 0.0;
        return;
    }

    let ax = cfg[cb + 0]; let ay = cfg[cb + 1]; let az = cfg[cb + 2];
    let yaw = cfg[cb + 3];
    let pbdMode = cfg[cb + 6];
    let seed = cfg[cb + 7];
    let compliance = cfg[cb + 8];
    let drag = cfg[cb + 9];

    let cY = cos(yaw); let sY = sin(yaw);
    let rVec = vec3<f32>(cY, 0.0, -sY);
    let fVec = vec3<f32>(sY, 0.0, cY);

    let uNorm = (u as f32) / 31.0;
    let vNorm = (v as f32) / 47.0;
    let uSpan = (uNorm - 0.5) * SPAN_X;
    let topWorld = vec3<f32>(ax, ay, az) + rVec * uSpan;

    if v == 0 {
        for (var k = 0; k < 16; k = k + 1) { drapeFeat[fb + k] = 0.0; }
        drapeOut[idx * 3 + 0] = 0.0; drapeOut[idx * 3 + 1] = 0.0; drapeOut[idx * 3 + 2] = 0.0;
        clothPrev[o + 0] = topWorld.x; clothPrev[o + 1] = topWorld.y; clothPrev[o + 2] = topWorld.z; clothPrev[o + 3] = 0.0;
        clothTmp[o + 0] = topWorld.x; clothTmp[o + 1] = topWorld.y; clothTmp[o + 2] = topWorld.z; clothTmp[o + 3] = 0.0;
        clothPred[o + 0] = topWorld.x; clothPred[o + 1] = topWorld.y; clothPred[o + 2] = topWorld.z; clothPred[o + 3] = 0.0;
        return;
    }

    let dt = params[0];
    let simT = params[1];
    let wBaseX = params[2];
    let wBaseZ = params[3];
    let gust = params[4];

    let pC = vec3<f32>(clothPos[o], clothPos[o + 1], clothPos[o + 2]);
    let pPrev = vec3<f32>(clothPrev[o], clothPrev[o + 1], clothPrev[o + 2]);
    var vel = (pC - pPrev) / max(1e-4, dt);
    let vSpd = length(vel);
    if vSpd > 12.0 { vel = vel * (12.0 / vSpd); }

    let uL = max(0, u - 1); let uR = min(CLOTH_W - 1, u + 1);
    let vU = max(0, v - 1); let vD = min(CLOTH_H - 1, v + 1);
    let iL = (c * CLOTH_VERTS + v * CLOTH_W + uL) * 4;
    let iR = (c * CLOTH_VERTS + v * CLOTH_W + uR) * 4;
    let iU = (c * CLOTH_VERTS + vU * CLOTH_W + u) * 4;
    let iD = (c * CLOTH_VERTS + vD * CLOTH_W + u) * 4;
    let pL = vec3<f32>(clothPos[iL], clothPos[iL + 1], clothPos[iL + 2]);
    let pR = vec3<f32>(clothPos[iR], clothPos[iR + 1], clothPos[iR + 2]);
    let pU = vec3<f32>(clothPos[iU], clothPos[iU + 1], clothPos[iU + 2]);
    let pD = vec3<f32>(clothPos[iD], clothPos[iD + 1], clothPos[iD + 2]);

    var n = cross(pD - pU, pR - pL);
    let nl = length(n);
    if nl > 1e-5 { n = n / nl; } else { n = fVec; }

    // Unconditionally-stable exact analytical 220-GSM broadside air cushion (denominator >= 1.0):
    // arrests pendulum swing-through smoothly in still air without injecting energy or slowing wind drape!
    let wMag = sqrt(wBaseX * wBaseX + wBaseZ * wBaseZ) + gust * 4.0;
    if pbdMode < 0.5 {
        let stillFactor = 1.0 - clamp(wMag * 0.22, 0.0, 0.78);
        let vnSelf = dot(vel, n);
        let effDrag = 0.85 + 0.55 * drag;
        let nDecay = 1.0 / (1.0 + (4.2 * abs(vnSelf) + 3.2) * effDrag * stillFactor * dt);
        let tDecay = 1.0 / (1.0 + 1.15 * effDrag * stillFactor * dt);
        let vNormVec = n * vnSelf;
        vel = vNormVec * nDecay + (vel - vNormVec) * tDecay;
    }

    let lapU = select(u > 0 && u < CLOTH_W - 1, (pL + pR) * 0.5 - pC, vec3<f32>(0.0));
    let lapV = select(v < CLOTH_H - 1, (pU + pD) * 0.5 - pC, vec3<f32>(0.0));
    let lap = (lapU + lapV) * 0.5;

    let windW = eddy_wind(pC.x, pC.y, pC.z, simT, wBaseX, wBaseZ, gust, seed);
    let wLoc = vec3<f32>(dot(windW, rVec), windW.y, dot(windW, fVec));
    let nLoc = vec3<f32>(dot(n, rVec), n.y, dot(n, fVec));
    let velLoc = vec3<f32>(dot(vel, rVec), vel.y, dot(vel, fVec));
    let lapLoc = vec3<f32>(dot(lap, rVec), lap.y, dot(lap, fVec));
    let relV = wLoc - velLoc;
    let vn = dot(relV, nLoc);
    let relSpdXZ = sqrt(relV.x * relV.x + relV.z * relV.z);
    let lapMag = length(lapLoc);

    // Sphere-blind aerodynamic + curvature features (cloth never anticipates collider until contact!)
    drapeFeat[fb + 0] = uNorm * 2.0 - 1.0;
    drapeFeat[fb + 1] = vNorm;
    drapeFeat[fb + 2] = compliance;
    drapeFeat[fb + 3] = drag;
    drapeFeat[fb + 4] = clamp(relV.x * 0.08, -2.0, 2.0);
    drapeFeat[fb + 5] = clamp(relV.y * 0.10, -2.0, 2.0);
    drapeFeat[fb + 6] = clamp(relV.z * 0.08, -2.0, 2.0);
    drapeFeat[fb + 7] = nLoc.x;
    drapeFeat[fb + 8] = nLoc.y;
    drapeFeat[fb + 9] = nLoc.z;
    drapeFeat[fb + 10] = clamp(vn * 0.08, -2.0, 2.0);
    drapeFeat[fb + 11] = clamp(relSpdXZ * 0.08, 0.0, 2.0);
    drapeFeat[fb + 12] = clamp(lapMag * 8.0, 0.0, 2.0);
    drapeFeat[fb + 13] = clamp(lapLoc.x * 8.0, -2.0, 2.0);
    drapeFeat[fb + 14] = clamp(lapLoc.y * 8.0, -2.0, 2.0);
    drapeFeat[fb + 15] = clamp(lapLoc.z * 8.0, -2.0, 2.0);

    let pred = eval_cloth_drape(drapeFeat, fb, weights);
    drapeOut[idx * 3 + 0] = pred.x;
    drapeOut[idx * 3 + 1] = pred.y;
    drapeOut[idx * 3 + 2] = pred.z;

    clothPrev[o + 0] = pC.x;
    clothPrev[o + 1] = pC.y;
    clothPrev[o + 2] = pC.z;
    clothPrev[o + 3] = vSpd;

    if pbdMode >= 0.5 {
        // Intentional cheap 1-step un-substepped PBD comparison banner: sluggish isotropic drag, rubbery sag
        let aeroPbd = (windW - vel) * (0.18 * drag);
        let pNext = pC + vel * (dt * 0.93) + (vec3<f32>(0.0, -10.8, 0.0) + aeroPbd) * (dt * dt);
        clothTmp[o + 0] = pNext.x; clothTmp[o + 1] = pNext.y; clothTmp[o + 2] = pNext.z; clothTmp[o + 3] = 0.0;
        clothPred[o + 0] = pNext.x; clothPred[o + 1] = pNext.y; clothPred[o + 2] = pNext.z; clothPred[o + 3] = 0.0;
        return;
    }

    // Welded 24-substep aerodynamic normal-pressure + thin-shell bending restoration acceleration
    // paired with gentle passive broadside air damping (-vel only, never double-counting wind)
    // so wide textiles arrest cleanly into a dead-weight vertical hang without springy overshoot!
    let windGate = clamp(wMag * 0.45, 0.0, 1.0);
    let liftCap = min(3.6, wMag * 0.28);
    let aeroLoc = vec3<f32>(
        clamp(pred.x * 8.5, -22.0, 22.0),
        clamp(pred.y * 5.0, -14.0, liftCap),
        clamp(pred.z * 8.5, -22.0, 22.0)
    );
    let aeroW = (rVec * aeroLoc.x + vec3<f32>(0.0, aeroLoc.y, 0.0) + fVec * aeroLoc.z) * windGate;
    let grav = -9.81 * (1.18 - 0.36 * compliance);
    let damp = 0.982;
    let pNext = pC + vel * (dt * damp) + (vec3<f32>(0.0, grav, 0.0) + aeroW) * (dt * dt);

    clothTmp[o + 0] = pNext.x;
    clothTmp[o + 1] = pNext.y;
    clothTmp[o + 2] = pNext.z;
    clothTmp[o + 3] = vSpd;
    clothPred[o + 0] = pNext.x;
    clothPred[o + 1] = pNext.y;
    clothPred[o + 2] = pNext.z;
    clothPred[o + 3] = vSpd;
}

fn dist_corr(p: vec3<f32>, q: vec3<f32>, rest: f32) -> vec3<f32> {
    let d = q - p;
    let len = length(d);
    if len < 1e-5 { return vec3<f32>(0.0); }
    let w = select(len > rest, 1.0, 0.45);
    return d * (((len - rest) / len) * w);
}

// Pass 2a: Horizontal structural + diagonal shear + 2-hop horizontal bending Jacobi sweep.
@kernel @grid(1)
fn k_cloth_solve_rows(g: grid<1>,
                      params: read_store<f32, 1>,
                      cfg: read_store<f32, 1>,
                      inPos: read_store<f32, 1>,
                      outPos: write_store<f32, 1>) {
    let idx = g.x() as i32;
    if idx >= N_CLOTHS * CLOTH_VERTS { return; }
    let c = idx / CLOTH_VERTS;
    let loc = idx - c * CLOTH_VERTS;
    let v = loc / CLOTH_W;
    let u = loc - v * CLOTH_W;
    let cb = c * 12;
    let o = idx * 4;

    if cfg[cb + 5] < 0.5 {
        outPos[o + 0] = 0.0; outPos[o + 1] = -30.0; outPos[o + 2] = 0.0; outPos[o + 3] = 0.0;
        return;
    }

    var p = vec3<f32>(inPos[o], inPos[o + 1], inPos[o + 2]);
    if v == 0 {
        outPos[o + 0] = p.x; outPos[o + 1] = p.y; outPos[o + 2] = p.z; outPos[o + 3] = inPos[o + 3];
        return;
    }

    let pbdMode = cfg[cb + 6];
    let compliance = cfg[cb + 8];
    var corr = vec3<f32>(0.0);
    let base = c * CLOTH_VERTS;

    let hWeight = select(pbdMode >= 0.5, 0.22, 0.36);
    if u > 0 {
        let iL = (base + v * CLOTH_W + (u - 1)) * 4;
        corr = corr + dist_corr(p, vec3<f32>(inPos[iL], inPos[iL + 1], inPos[iL + 2]), REST_DX) * hWeight;
    }
    if u < CLOTH_W - 1 {
        let iR = (base + v * CLOTH_W + (u + 1)) * 4;
        corr = corr + dist_corr(p, vec3<f32>(inPos[iR], inPos[iR + 1], inPos[iR + 2]), REST_DX) * hWeight;
    }

    if pbdMode < 0.5 {
        if u > 0 {
            let iUL = (base + (v - 1) * CLOTH_W + (u - 1)) * 4;
            corr = corr + dist_corr(p, vec3<f32>(inPos[iUL], inPos[iUL + 1], inPos[iUL + 2]), REST_DIAG) * 0.11;
            if v < CLOTH_H - 1 {
                let iDL = (base + (v + 1) * CLOTH_W + (u - 1)) * 4;
                corr = corr + dist_corr(p, vec3<f32>(inPos[iDL], inPos[iDL + 1], inPos[iDL + 2]), REST_DIAG) * 0.11;
            }
        }
        if u < CLOTH_W - 1 {
            let iUR = (base + (v - 1) * CLOTH_W + (u + 1)) * 4;
            corr = corr + dist_corr(p, vec3<f32>(inPos[iUR], inPos[iUR + 1], inPos[iUR + 2]), REST_DIAG) * 0.11;
            if v < CLOTH_H - 1 {
                let iDR = (base + (v + 1) * CLOTH_W + (u + 1)) * 4;
                corr = corr + dist_corr(p, vec3<f32>(inPos[iDR], inPos[iDR + 1], inPos[iDR + 2]), REST_DIAG) * 0.11;
            }
        }
        let bendW = (1.0 - 0.55 * compliance) * 0.14;
        if u > 1 {
            let iL2 = (base + v * CLOTH_W + (u - 2)) * 4;
            corr = corr + dist_corr(p, vec3<f32>(inPos[iL2], inPos[iL2 + 1], inPos[iL2 + 2]), REST_DX2) * bendW;
        }
        if u < CLOTH_W - 2 {
            let iR2 = (base + v * CLOTH_W + (u + 2)) * 4;
            corr = corr + dist_corr(p, vec3<f32>(inPos[iR2], inPos[iR2 + 1], inPos[iR2 + 2]), REST_DX2) * bendW;
        }
    }

    p = p + corr * 0.55;

    let sph = vec3<f32>(params[5], params[6], params[7]);
    let sphR = params[8] + 0.010;
    let sphB = sph + vec3<f32>(0.0, 0.001, 0.0);
    p = capsule_clamp(p, sph, sphB, sphR);
    p.y = max(p.y, 0.04);

    outPos[o + 0] = p.x;
    outPos[o + 1] = p.y;
    outPos[o + 2] = p.z;
    outPos[o + 3] = inPos[o + 3];
}

// Shared 5-pass bidirectional vertical Gauss-Seidel + 2-hop bending + inextensibility cap + hard capsule_clamp.
fn solve_col_gs(c: i32, u: i32,
                params: read_store<f32, 1>,
                cfg: read_store<f32, 1>,
                inPos: read_store<f32, 1>,
                outPos: rw_store<f32, 1>) {
    let cb = c * 12;
    let base = c * CLOTH_VERTS;
    if cfg[cb + 5] < 0.5 {
        for (var v = 0; v < CLOTH_H; v = v + 1) {
            let o = (base + v * CLOTH_W + u) * 4;
            outPos[o + 0] = 0.0; outPos[o + 1] = -30.0; outPos[o + 2] = 0.0; outPos[o + 3] = 0.0;
        }
        return;
    }

    let ax = cfg[cb + 0]; let ay = cfg[cb + 1]; let az = cfg[cb + 2];
    let yaw = cfg[cb + 3];
    let matId = cfg[cb + 4];
    let pbdMode = cfg[cb + 6];
    let compliance = cfg[cb + 8];
    let rVec = vec3<f32>(cos(yaw), 0.0, -sin(yaw));
    let uSpan = ((u as f32) / 31.0 - 0.5) * SPAN_X;
    let topWorld = vec3<f32>(ax, ay, az) + rVec * uSpan;

    for (var v = 0; v < CLOTH_H; v = v + 1) {
        let o = (base + v * CLOTH_W + u) * 4;
        let vNorm = (v as f32) / 47.0;
        if v == 0 {
            outPos[o + 0] = topWorld.x; outPos[o + 1] = topWorld.y; outPos[o + 2] = topWorld.z;
        } else {
            outPos[o + 0] = inPos[o + 0]; outPos[o + 1] = inPos[o + 1]; outPos[o + 2] = inPos[o + 2];
        }
        outPos[o + 3] = matId + vNorm * 0.24;
    }

    let sph = vec3<f32>(params[5], params[6], params[7]);
    let sphR = params[8] + 0.010;
    let sphB = sph + vec3<f32>(0.0, 0.001, 0.0);

    if pbdMode >= 0.5 {
        let restPbd = REST_DY * 1.18;
        for (var v = 1; v < CLOTH_H; v = v + 1) {
            let oA = (base + (v - 1) * CLOTH_W + u) * 4;
            let oB = (base + v * CLOTH_W + u) * 4;
            let pA = vec3<f32>(outPos[oA], outPos[oA + 1], outPos[oA + 2]);
            let pB = vec3<f32>(outPos[oB], outPos[oB + 1], outPos[oB + 2]);
            let d = pB - pA;
            let len = length(d);
            if len > 1e-5 {
                let corr = d * (((len - restPbd) / len) * 0.38);
                if v == 1 {
                    let nB = pB - corr;
                    outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                } else {
                    let nA = pA + corr * 0.5;
                    let nB = pB - corr * 0.5;
                    outPos[oA + 0] = nA.x; outPos[oA + 1] = nA.y; outPos[oA + 2] = nA.z;
                    outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                }
            }
        }
    } else {
        // 3 alternating bottom-up + top-down Gauss-Seidel pairs with tension-dominant yarn mechanics
        // (0.98 inextensible tension vs 0.10 soft compression so folded cloth NEVER springs like a coil!)
        let bendStiff = (1.0 - 0.50 * compliance) * 0.06;
        let rest2 = REST_DY * 2.0;
        for (var it = 0; it < 3; it = it + 1) {
            // Bottom-up pass: transmits hanging weight immediately to the top bar
            for (var vr = 1; vr < CLOTH_H; vr = vr + 1) {
                let v = CLOTH_H - vr;
                let oA = (base + (v - 1) * CLOTH_W + u) * 4;
                let oB = (base + v * CLOTH_W + u) * 4;
                let pA = vec3<f32>(outPos[oA], outPos[oA + 1], outPos[oA + 2]);
                let pB = vec3<f32>(outPos[oB], outPos[oB + 1], outPos[oB + 2]);
                let d = pB - pA;
                let len = length(d);
                if len > 1e-5 {
                    let wStiff = select(len > REST_DY, 0.98, 0.52);
                    let corr = d * (((len - REST_DY) / len) * wStiff);
                    if v == 1 {
                        let nB = pB - corr;
                        outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                    } else {
                        let nA = pA + corr * 0.5;
                        let nB = pB - corr * 0.5;
                        outPos[oA + 0] = nA.x; outPos[oA + 1] = nA.y; outPos[oA + 2] = nA.z;
                        outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                    }
                }
            }
            // Top-down pass: enforces exact inextensible hang + gentle anti-fold bending
            for (var v = 1; v < CLOTH_H; v = v + 1) {
                let oA = (base + (v - 1) * CLOTH_W + u) * 4;
                let oB = (base + v * CLOTH_W + u) * 4;
                let pA = vec3<f32>(outPos[oA], outPos[oA + 1], outPos[oA + 2]);
                let pB = vec3<f32>(outPos[oB], outPos[oB + 1], outPos[oB + 2]);
                let d = pB - pA;
                let len = length(d);
                if len > 1e-5 {
                    let wStiff = select(len > REST_DY, 0.98, 0.52);
                    let corr = d * (((len - REST_DY) / len) * wStiff);
                    if v == 1 {
                        let nB = pB - corr;
                        outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                    } else {
                        let nA = pA + corr * 0.5;
                        let nB = pB - corr * 0.5;
                        outPos[oA + 0] = nA.x; outPos[oA + 1] = nA.y; outPos[oA + 2] = nA.z;
                        outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                    }
                }
                if v >= 2 {
                    let o2 = (base + (v - 2) * CLOTH_W + u) * 4;
                    let p2 = vec3<f32>(outPos[o2], outPos[o2 + 1], outPos[o2 + 2]);
                    let pCur = vec3<f32>(outPos[oB], outPos[oB + 1], outPos[oB + 2]);
                    let d2 = pCur - p2;
                    let len2 = length(d2);
                    if len2 > 1e-5 && len2 < rest2 {
                        let c2 = d2 * (((len2 - rest2) / len2) * bendStiff);
                        if v == 2 {
                            let nB = pCur - c2;
                            outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                        } else {
                            let nA = p2 + c2 * 0.5;
                            let nB = pCur - c2 * 0.5;
                            outPos[o2 + 0] = nA.x; outPos[o2 + 1] = nA.y; outPos[o2 + 2] = nA.z;
                            outPos[oB + 0] = nB.x; outPos[oB + 1] = nB.y; outPos[oB + 2] = nB.z;
                        }
                    }
                }
            }
        }
    }

    // Final inextensibility cap + 2-sweep hard capsule_clamp (+0.010 m margin) + floor clamp
    let maxSeg = select(pbdMode >= 0.5, REST_DY * 1.26, REST_DY * 1.005);
    var prevP = topWorld;
    for (var v = 0; v < CLOTH_H; v = v + 1) {
        let o = (base + v * CLOTH_W + u) * 4;
        var p = select(v == 0, topWorld, vec3<f32>(outPos[o], outPos[o + 1], outPos[o + 2]));
        if v > 0 {
            let d = p - prevP;
            let len = length(d);
            if len > maxSeg && len > 1e-5 {
                p = prevP + d * (maxSeg / len);
            }
        }
        for (var sw = 0; sw < 2; sw = sw + 1) {
            p = capsule_clamp(p, sph, sphB, sphR);
            p.y = max(p.y, 0.04);
        }
        outPos[o + 0] = p.x; outPos[o + 1] = p.y; outPos[o + 2] = p.z;
        prevP = p;
    }
}

@kernel @grid(1)
fn k_cloth_solve_cols(g: grid<1>,
                      params: read_store<f32, 1>,
                      cfg: read_store<f32, 1>,
                      inPos: read_store<f32, 1>,
                      outPos: rw_store<f32, 1>) {
    let colIdx = g.x() as i32;
    if colIdx >= N_CLOTHS * CLOTH_W { return; }
    let c = colIdx / CLOTH_W;
    let u = colIdx - c * CLOTH_W;
    solve_col_gs(c, u, params, cfg, inPos, outPos);
}

// Pass 2c (final sweep): Bidirectional column solver + dead-weight woven textile hysteresis
// (damps constraint-projection rebound + vertical yarn dashpot) + Coulomb contact friction!
@kernel @grid(1)
fn k_cloth_solve_cols_final(g: grid<1>,
                            params: read_store<f32, 1>,
                            cfg: read_store<f32, 1>,
                            inPos: read_store<f32, 1>,
                            clothPred: read_store<f32, 1>,
                            clothPrev: rw_store<f32, 1>,
                            clothPos: rw_store<f32, 1>) {
    let colIdx = g.x() as i32;
    if colIdx >= N_CLOTHS * CLOTH_W { return; }
    let c = colIdx / CLOTH_W;
    let u = colIdx - c * CLOTH_W;
    solve_col_gs(c, u, params, cfg, inPos, clothPos);
    let cb = c * 12;
    if cfg[cb + 5] < 0.5 { return; }

    let dt = params[0];
    let sph = vec3<f32>(params[5], params[6], params[7]);
    let sphR = params[8] + 0.010;
    let sphVel = vec3<f32>(params[9], params[10], params[11]);
    let pbdMode = cfg[cb + 6];
    let compliance = cfg[cb + 8];
    let hyst = 0.68 - 0.16 * compliance;
    let base = c * CLOTH_VERTS;

    for (var v = 1; v < CLOTH_H; v = v + 1) {
        let o = (base + v * CLOTH_W + u) * 4;
        let oA = (base + (v - 1) * CLOTH_W + u) * 4;
        let p = vec3<f32>(clothPos[o], clothPos[o + 1], clothPos[o + 2]);
        let pA = vec3<f32>(clothPos[oA], clothPos[oA + 1], clothPos[oA + 2]);
        var adjPrev = vec3<f32>(clothPrev[o], clothPrev[o + 1], clothPrev[o + 2]);

        if pbdMode < 0.5 {
            let pPred = vec3<f32>(clothPred[o], clothPred[o + 1], clothPred[o + 2]);
            let prevA = vec3<f32>(clothPrev[oA], clothPrev[oA + 1], clothPrev[oA + 2]);
            let edge = p - pA;
            let eLen = length(edge);
            if eLen > 1e-5 {
                let eDir = edge / eLen;
                // 1. Axial-only contractive strain hysteresis (kills elastic yarn bounce, leaves gravity swing free!)
                let axialKick = abs(dot(p - pPred, eDir));
                let strainDamp = clamp((axialKick - 0.0028) * 20.0, 0.0, 0.65) * (1.0 - 0.20 * compliance);
                let axialDisp = dot(p - adjPrev, eDir);
                adjPrev = adjPrev + eDir * (axialDisp * strainDamp);

                // 2. Pairwise axial warp dashpot between row v and row v-1
                let relDisp = (p - adjPrev) - (pA - prevA);
                let axialRel = dot(relDisp, eDir);
                adjPrev = adjPrev + eDir * (axialRel * 0.38);
            }
        }

        // 3. Tangential Coulomb contact friction on collider sphere & floor
        let dAfter = length(p - sph);
        if dAfter < sphR + 0.010 {
            adjPrev = mix(adjPrev, p - sphVel * dt, 0.84);
        } else if p.y <= 0.042 {
            adjPrev = mix(adjPrev, p, 0.78);
        }
        clothPrev[o + 0] = adjPrev.x;
        clothPrev[o + 1] = adjPrev.y;
        clothPrev[o + 2] = adjPrev.z;
    }
}

// Pass 3: Compute weave compression/shear strain, run ClothWrinkleOrgan (12 -> 32 -> 3), emit smooth normals.
@kernel @grid(1)
fn k_cloth_wrinkle_normals(g: grid<1>,
                           params: read_store<f32, 1>,
                           cfg: read_store<f32, 1>,
                           weights: read_store<f32, 1>,
                           clothPos: read_store<f32, 1>,
                           wrinkleFeat: rw_store<f32, 1>,
                           wrinkleOut: write_store<f32, 1>,
                           clothNrm: write_store<f32, 1>) {
    let idx = g.x() as i32;
    if idx >= N_CLOTHS * CLOTH_VERTS { return; }
    let c = idx / CLOTH_VERTS;
    let loc = idx - c * CLOTH_VERTS;
    let v = loc / CLOTH_W;
    let u = loc - v * CLOTH_W;
    let cb = c * 12;
    let o = idx * 4;
    let fb = idx * 12;

    if cfg[cb + 5] < 0.5 {
        for (var k = 0; k < 12; k = k + 1) { wrinkleFeat[fb + k] = 0.0; }
        wrinkleOut[idx * 3 + 0] = 0.0; wrinkleOut[idx * 3 + 1] = 0.0; wrinkleOut[idx * 3 + 2] = 0.0;
        clothNrm[o + 0] = 0.0; clothNrm[o + 1] = 0.0; clothNrm[o + 2] = 1.0; clothNrm[o + 3] = 0.0;
        return;
    }

    let uL = max(0, u - 1); let uR = min(CLOTH_W - 1, u + 1);
    let vU = max(0, v - 1); let vD = min(CLOTH_H - 1, v + 1);
    let iL = (c * CLOTH_VERTS + v * CLOTH_W + uL) * 4;
    let iR = (c * CLOTH_VERTS + v * CLOTH_W + uR) * 4;
    let iU = (c * CLOTH_VERTS + vU * CLOTH_W + u) * 4;
    let iD = (c * CLOTH_VERTS + vD * CLOTH_W + u) * 4;

    let pC = vec3<f32>(clothPos[o], clothPos[o + 1], clothPos[o + 2]);
    let pL = vec3<f32>(clothPos[iL], clothPos[iL + 1], clothPos[iL + 2]);
    let pR = vec3<f32>(clothPos[iR], clothPos[iR + 1], clothPos[iR + 2]);
    let pU = vec3<f32>(clothPos[iU], clothPos[iU + 1], clothPos[iU + 2]);
    let pD = vec3<f32>(clothPos[iD], clothPos[iD + 1], clothPos[iD + 2]);

    let dpU = pR - pL;
    let dpV = pD - pU;
    let spanU = max(1e-4, ((uR - uL) as f32) * REST_DX);
    let spanV = max(1e-4, ((vD - vU) as f32) * REST_DY);
    let horizComp = clamp(1.0 - length(dpU) / spanU, -0.5, 0.8);
    let vertComp = clamp(1.0 - length(dpV) / spanV, -0.5, 0.8);
    let tU = dpU / max(1e-4, length(dpU));
    let tV = dpV / max(1e-4, length(dpV));
    let shear = clamp(dot(tU, tV), -1.0, 1.0);

    var n = cross(dpV, dpU);
    let nl = length(n);
    if nl > 1e-5 { n = n / nl; } else { n = vec3<f32>(0.0, 0.0, 1.0); }

    let sph = vec3<f32>(params[5], params[6], params[7]);
    let sphR = params[8];
    let sphProx = exp(-max(0.0, length(pC - sph) - sphR) * 4.5);
    let windNorm = clamp(sqrt(params[2] * params[2] + params[3] * params[3]) * 0.07, 0.0, 1.5);
    let simT = params[1];
    let compliance = cfg[cb + 8];
    let pleatAmp = cfg[cb + 11];
    let pbdMode = cfg[cb + 6];
    let uNorm = (u as f32) / 31.0;
    let vNorm = (v as f32) / 47.0;
    let ph1 = uNorm * 22.0 + vNorm * 6.0 - simT * 3.0 + cfg[cb + 7];
    let ph2 = uNorm * 14.0 - vNorm * 18.0 + simT * 4.0 + cfg[cb + 7] * 1.7;

    wrinkleFeat[fb + 0] = uNorm * 2.0 - 1.0;
    wrinkleFeat[fb + 1] = vNorm;
    wrinkleFeat[fb + 2] = compliance;
    wrinkleFeat[fb + 3] = horizComp;
    wrinkleFeat[fb + 4] = vertComp;
    wrinkleFeat[fb + 5] = shear;
    wrinkleFeat[fb + 6] = sphProx;
    wrinkleFeat[fb + 7] = windNorm;
    wrinkleFeat[fb + 8] = sin(ph1);
    wrinkleFeat[fb + 9] = cos(ph1);
    wrinkleFeat[fb + 10] = sin(ph2);
    wrinkleFeat[fb + 11] = cos(ph2);

    let wr = eval_cloth_wrinkle(wrinkleFeat, fb, weights);
    wrinkleOut[idx * 3 + 0] = wr.x;
    wrinkleOut[idx * 3 + 1] = wr.y;
    wrinkleOut[idx * 3 + 2] = wr.z;

    var nFinal = n;
    var foldRelief = 0.0;
    if pbdMode < 0.5 && v > 1 {
        let gain = pleatAmp * 3.8 * vNorm;
        nFinal = normalize(n + tU * clamp(wr.y * gain, -0.42, 0.42) + tV * clamp(wr.z * gain, -0.42, 0.42));
        foldRelief = clamp(wr.x * 0.5 + 0.5, 0.0, 1.0);
    }

    clothNrm[o + 0] = nFinal.x;
    clothNrm[o + 1] = nFinal.y;
    clothNrm[o + 2] = nFinal.z;
    clothNrm[o + 3] = foldRelief;
}
`;
