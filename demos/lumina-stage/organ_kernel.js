// organ_kernel.js — Zero-copy Vulkan brokernel module for Lumina Stage v3:
// Fused Linear-Space Temporal Reactive Gate (k_atrous_init) -> Plane-Aware Separable B3-Spline
// Wavelet Pyramid -> 2-Stage Spatial Neural GI Operator with age-adaptive crispness.
// Zero extra temporal pass! Powered by /lib/organ-kit.js auto-generated .bk MLPs.

import { bkMlpSource, bkStencilSource } from "/lib/organ-kit.js";

export const D_SH = 20;
export const D_DF = 24;
export const D_GL = 24;
export const D_REF = 28;
export const D_TMP = 12;
export const H_DIM = 32;
export const H_TMP = 16;

const MLP_GEN = bkMlpSource([
    { name: 'sh',  cIn: D_SH,  cOut: 1, hidden: H_DIM },
    { name: 'df',  cIn: D_DF,  cOut: 3, hidden: H_DIM },
    { name: 'gl',  cIn: D_GL,  cOut: 3, hidden: H_DIM },
    { name: 'ref', cIn: D_REF, cOut: 7, hidden: H_DIM },
    { name: 'tmp', cIn: D_TMP, cOut: 2, hidden: H_TMP, storeQual: 'rw_store<f32, 1>' },
]);

export const OFF_SH  = MLP_GEN.offsets.sh;
export const OFF_DF  = MLP_GEN.offsets.df;
export const OFF_GL  = MLP_GEN.offsets.gl;
export const OFF_REF = MLP_GEN.offsets.ref;
export const OFF_TMP = MLP_GEN.offsets.tmp;
export const TOTAL_WEIGHT_FLOATS = MLP_GEN.totalFloats;

const ORGAN_BK = /* brokernel */ `
const D_SH: i32 = 20;
const D_DF: i32 = 24;
const D_GL: i32 = 24;
const D_REF: i32 = 28;
const D_TMP: i32 = 12;

${MLP_GEN.code}
${bkStencilSource()}

fn expm1v(x: vec3<f32>) -> vec3<f32> {
    return exp(max(x, vec3<f32>(0.0, 0.0, 0.0))) - vec3<f32>(1.0, 1.0, 1.0);
}

fn log1pv(x: vec3<f32>) -> vec3<f32> {
    return log(vec3<f32>(1.0, 1.0, 1.0) + max(x, vec3<f32>(0.0, 0.0, 0.0)));
}

// Fused Temporal-Before-Spatial Linear-Space Accumulation + 9-channel B3-pyramid state pack.
// Accumulates V, E_lin, G_lin, Vc, Ec_lin unbiased in linear space BEFORE spatial denoising
// (zero Jensen darkening, zero extra kernel pass, and bit-exact single-frame parity on reset).
@kernel @grid(2)
fn k_atrous_init(g: grid<2>, samp: read_store<f32, 1>, state: write_store<f32, 1>,
                 histLin: rw_store<f32, 1>, histGuide: rw_store<f32, 1>, histAge: rw_store<f32, 1>,
                 weights: read_store<f32, 1>, featTmp: rw_store<f32, 1>,
                 gw: i32, gh: i32, resetFlag: i32, sceneMoved: i32) {
    let cx = g.x() as i32;
    let cy = g.y() as i32;
    if cx >= gw || cy >= gh { return; }
    let S = gw * gh;
    let i = cy * gw + cx;

    let n0 = vec3<f32>(samp[8 * S + i], samp[9 * S + i], samp[10 * S + i]);
    let d0 = samp[11 * S + i];
    let cv = samp[0 * S + i];
    let cvc = samp[26 * S + i];
    let ceLog = vec3<f32>(samp[1 * S + i], samp[2 * S + i], samp[3 * S + i]);
    let cgLog = vec3<f32>(samp[4 * S + i], samp[5 * S + i], samp[6 * S + i]);
    let cecLog = vec3<f32>(samp[23 * S + i], samp[24 * S + i], samp[25 * S + i]);

    let ceLin = expm1v(ceLog);
    let cgLin = expm1v(cgLog);
    let cecLin = expm1v(cecLog);

    let hg = i * 4;
    let prevN = vec3<f32>(histGuide[hg + 0], histGuide[hg + 1], histGuide[hg + 2]);
    let prevD = histGuide[hg + 3];
    let age0 = histAge[i];

    var geomMatch = 0.0;
    if resetFlag == 0 && age0 > 0.5 && dot(n0, prevN) > 0.94 && abs(d0 - prevD) < (0.015 * max(0.2, d0)) {
        geomMatch = 1.0;
    }

    var ov = cv;
    var ovc = cvc;
    var oeLin = ceLin;
    var ogLin = cgLin;
    var oecLin = cecLin;
    var oeLogOut = ceLog;
    var ogLogOut = cgLog;
    var nextAge = 1.0;

    if geomMatch > 0.5 {
        let hv = histLin[0 * S + i];
        let heLin = vec3<f32>(histLin[1 * S + i], histLin[2 * S + i], histLin[3 * S + i]);
        let hgLin = vec3<f32>(histLin[4 * S + i], histLin[5 * S + i], histLin[6 * S + i]);
        let hvc = histLin[7 * S + i];
        let hecLin = vec3<f32>(histLin[8 * S + i], histLin[9 * S + i], histLin[10 * S + i]);
        let hecLog = log1pv(hecLin);
        let hgLog = log1pv(hgLin);

        let dVc = abs(cvc - hvc);
        let dEc = length(cecLog - hecLog);
        let dG = length(cgLog - hgLog);

        let fb = i * D_TMP;
        featTmp[fb + 0]  = dVc;
        featTmp[fb + 1]  = dEc;
        featTmp[fb + 2]  = dG;
        featTmp[fb + 3]  = abs(cv - hv);
        featTmp[fb + 4]  = 1.0 / (1.0 + age0);
        featTmp[fb + 5]  = 1.0;
        featTmp[fb + 6]  = sceneMoved as f32;
        featTmp[fb + 7]  = cvc;
        featTmp[fb + 8]  = hvc;
        featTmp[fb + 9]  = length(cecLog);
        featTmp[fb + 10] = samp[15 * S + i];
        featTmp[fb + 11] = samp[20 * S + i];

        let ceUse = select(sceneMoved != 0 || age0 < 4.0, min(ceLin, cecLin * 3.0 + vec3<f32>(0.35, 0.35, 0.35)), ceLin);
        let aRaw = eval_tmp(featTmp, fb, weights);
        let floorA = max(0.025, 1.0 / (1.0 + age0));
        var aV = clamp(aRaw.x, floorA, 1.0);
        var aEG = clamp(aRaw.y, floorA, 1.0);
        if sceneMoved != 0 {
            let changeV = clamp(dVc * 5.0, 0.0, 1.0);
            let changeE = clamp((dEc - 0.008) * 18.0, 0.0, 1.0);
            aV = clamp(0.22 + 0.78 * changeV, 0.22, 1.0);
            aEG = clamp(0.32 + 0.68 * changeE, 0.32, 1.0);
            nextAge = mix(min(6.0, age0), 1.0, max(changeV, changeE));
        } else {
            let staticCap = clamp(floorA + max(0.0, (dVc + dEc) - 0.35) * 2.0, floorA, 1.0);
            aV = min(aV, staticCap);
            aEG = min(aEG, staticCap);
            nextAge = min(64.0, age0 + 1.0);
        }

        ov = mix(hv, cv, aV);
        ovc = mix(hvc, cvc, aV);
        oeLin = mix(heLin, ceUse, aEG);
        ogLin = mix(hgLin, cgLin, aEG);
        oecLin = mix(hecLin, cecLin, aEG);
        oeLogOut = log1pv(oeLin);
        ogLogOut = log1pv(ogLin);
    }

    histLin[0 * S + i] = ov;
    histLin[1 * S + i] = oeLin.x; histLin[2 * S + i] = oeLin.y; histLin[3 * S + i] = oeLin.z;
    histLin[4 * S + i] = ogLin.x; histLin[5 * S + i] = ogLin.y; histLin[6 * S + i] = ogLin.z;
    histLin[7 * S + i] = ovc;
    histLin[8 * S + i] = oecLin.x; histLin[9 * S + i] = oecLin.y; histLin[10 * S + i] = oecLin.z;
    histGuide[hg + 0] = n0.x; histGuide[hg + 1] = n0.y; histGuide[hg + 2] = n0.z; histGuide[hg + 3] = d0;
    histAge[i] = nextAge;

    let o = i * 9;
    state[o + 0] = ov;
    state[o + 1] = ovc;
    state[o + 2] = samp[7 * S + i];
    state[o + 3] = oeLogOut.x;
    state[o + 4] = oeLogOut.y;
    state[o + 5] = oeLogOut.z;
    state[o + 6] = ogLogOut.x;
    state[o + 7] = ogLogOut.y;
    state[o + 8] = ogLogOut.z;
}

// Plane-aware separable 5-tap Cubic B3-Spline edge-stopping pass (axis 0 = H, axis 1 = V).
@kernel @grid(2)
fn k_b3_pass(g: grid<2>, samp: read_store<f32, 1>, src: read_store<f32, 1>, dst: write_store<f32, 1>,
             featSh: write_store<f32, 1>, featDf: write_store<f32, 1>, featGl: write_store<f32, 1>,
             gw: i32, gh: i32, step: i32, axis: i32, scaleIdx: i32) {
    let cx = g.x() as i32;
    let cy = g.y() as i32;
    if cx >= gw || cy >= gh { return; }

    let S = gw * gh;
    let i = cy * gw + cx;
    let n0 = vec3<f32>(samp[8 * S + i], samp[9 * S + i], samp[10 * S + i]);
    let d0 = samp[11 * S + i];
    let z0 = 1.0 / max(0.02, d0);
    let r0 = samp[15 * S + i];
    let refl0 = vec3<f32>(samp[16 * S + i], samp[17 * S + i], samp[18 * S + i]);

    var slopeZ = 0.0;
    if axis == 0 {
        let il = cy * gw + max(0, cx - 1);
        let ir = cy * gw + min(gw - 1, cx + 1);
        slopeZ = minmod(1.0 / max(0.02, samp[11 * S + ir]) - z0, z0 - 1.0 / max(0.02, samp[11 * S + il]));
    } else {
        let iu = max(0, cy - 1) * gw + cx;
        let id = min(gh - 1, cy + 1) * gw + cx;
        slopeZ = minmod(1.0 / max(0.02, samp[11 * S + id]) - z0, z0 - 1.0 / max(0.02, samp[11 * S + iu]));
    }

    let invRelScale = 1.0 / (0.022 * max(0.25, z0));
    let invGRelScale = 1.0 / (0.032 * max(0.25, z0));
    let mr = 1.0 - clamp(r0, 0.0, 1.0);
    let specExp = 6.0 + 56.0 * mr * mr;
    let gStep = max(1, (step * (1 + ((clamp(r0 * 4.0, 0.0, 1.0) * 3.0) as i32))) / 4);

    var sumV = 0.0; var sumVc = 0.0; var sumH = 0.0;
    var sumE = vec3<f32>(0.0, 0.0, 0.0); var sumW = 0.0;
    var sumG = vec3<f32>(0.0, 0.0, 0.0); var sumWG = 0.0;

    for (var k = -2; k <= 2; k = k + 1) {
        let dx = (1 - axis) * k;
        let dy = axis * k;
        let qx = clamp(cx + dx * step, 0, gw - 1);
        let qy = clamp(cy + dy * step, 0, gh - 1);
        let gx = clamp(cx + dx * gStep, 0, gw - 1);
        let gy = clamp(cy + dy * gStep, 0, gh - 1);
        let qi = qy * gw + qx;
        let gi = gy * gw + gx;
        let bw = b3_weight(k);

        var wnd = bw;
        var wgd = bw;
        if k != 0 {
            let dAxis = ((1 - axis) * (qx - cx) + axis * (qy - cy)) as f32;
            let zPred = z0 + slopeZ * dAxis;
            let nq = vec3<f32>(samp[8 * S + qi], samp[9 * S + qi], samp[10 * S + qi]);
            wnd = bw * plane_edge_weight(n0, zPred, nq, samp[11 * S + qi], invRelScale);

            let gAxis = ((1 - axis) * (gx - cx) + axis * (gy - cy)) as f32;
            let zgPred = z0 + slopeZ * gAxis;
            let ng = vec3<f32>(samp[8 * S + gi], samp[9 * S + gi], samp[10 * S + gi]);
            let dg = samp[11 * S + gi];
            let rg = samp[15 * S + gi];
            let reflg = vec3<f32>(samp[16 * S + gi], samp[17 * S + gi], samp[18 * S + gi]);
            let rd = max(0.0, dot(refl0, reflg));
            var rw = 0.0;
            if rd > 1e-5 { rw = pow(rd, specExp); }
            let ndg = max(0.0, dot(n0, ng));
            let gdw = exp(-abs(1.0 / max(0.02, dg) - zgPred) * invGRelScale);
            let rgw = exp(-abs(r0 - rg) * 10.0);
            wgd = bw * rw * (ndg * ndg * ndg * ndg) * gdw * rgw;
        }

        let qo = qi * 9;
        sumV  += src[qo + 0] * wnd;
        sumVc += src[qo + 1] * wnd;
        sumH  += src[qo + 2] * wnd;
        sumE  += vec3<f32>(src[qo + 3], src[qo + 4], src[qo + 5]) * wnd;
        sumW  += wnd;

        let go = gi * 9;
        sumG  += vec3<f32>(src[go + 6], src[go + 7], src[go + 8]) * wgd;
        sumWG += wgd;
    }

    let invW = 1.0 / max(1e-6, sumW);
    let invWG = 1.0 / max(1e-6, sumWG);
    let outV = sumV * invW;
    let outVc = sumVc * invW;
    let outH = sumH * invW;
    let outE = sumE * invW;
    let outG = sumG * invWG;

    let o = i * 9;
    dst[o + 0] = outV; dst[o + 1] = outVc; dst[o + 2] = outH;
    dst[o + 3] = outE.x; dst[o + 4] = outE.y; dst[o + 5] = outE.z;
    dst[o + 6] = outG.x; dst[o + 7] = outG.y; dst[o + 8] = outG.z;

    if axis == 1 && scaleIdx >= 0 {
        let sh = i * D_SH;
        featSh[sh + scaleIdx] = outV;
        if scaleIdx == 1 { featSh[sh + 4] = outVc; }
        if scaleIdx == 3 { featSh[sh + 5] = outVc; }
        if scaleIdx == 0 { featSh[sh + 6] = outH; }
        if scaleIdx == 1 { featSh[sh + 7] = outH; }
        if scaleIdx == 3 { featSh[sh + 8] = outH; }

        let df = i * D_DF + scaleIdx * 3;
        featDf[df + 0] = outE.x; featDf[df + 1] = outE.y; featDf[df + 2] = outE.z;
        let gl = i * D_GL + scaleIdx * 3;
        featGl[gl + 0] = outG.x; featGl[gl + 1] = outG.y; featGl[gl + 2] = outG.z;
    }
}

@kernel @grid(2)
fn k_organ_pack_guides(g: grid<2>, samp: read_store<f32, 1>, histLin: read_store<f32, 1>, histAge: read_store<f32, 1>,
                       featSh: rw_store<f32, 1>, featDf: rw_store<f32, 1>, featGl: rw_store<f32, 1>,
                       gw: i32, gh: i32) {
    let cx = g.x() as i32;
    let cy = g.y() as i32;
    if cx >= gw || cy >= gh { return; }

    let S = gw * gh;
    let i = cy * gw + cx;
    let il = cy * gw + max(0, cx - 1);
    let ir = cy * gw + min(gw - 1, cx + 1);
    let iu = max(0, cy - 1) * gw + cx;
    let id = min(gh - 1, cy + 1) * gw + cx;

    let d0 = samp[11 * S + i];
    let r0 = samp[15 * S + i];
    let lDist = samp[19 * S + i];
    let ndl = samp[20 * S + i];
    let ks = samp[22 * S + i];

    let ghx = samp[7 * S + ir] - samp[7 * S + il];
    let ghy = samp[7 * S + id] - samp[7 * S + iu];
    let gradHard = sqrt(ghx * ghx + ghy * ghy);

    let gvx = samp[26 * S + ir] - samp[26 * S + il];
    let gvy = samp[26 * S + id] - samp[26 * S + iu];
    let gradVc = sqrt(gvx * gvx + gvy * gvy);
    let divN = clamp((samp[8 * S + ir] - samp[8 * S + il]) + (samp[9 * S + id] - samp[9 * S + iu]), -2.0, 2.0);

    let useHist = histAge[i] > 1.01;
    var v0 = samp[0 * S + i];
    var vc0 = samp[26 * S + i];
    var ec0 = vec3<f32>(samp[23 * S + i], samp[24 * S + i], samp[25 * S + i]);
    var g0 = vec3<f32>(samp[4 * S + i], samp[5 * S + i], samp[6 * S + i]);
    if useHist {
        v0 = histLin[0 * S + i];
        vc0 = histLin[7 * S + i];
        ec0 = log1pv(vec3<f32>(histLin[8 * S + i], histLin[9 * S + i], histLin[10 * S + i]));
        g0 = log1pv(vec3<f32>(histLin[4 * S + i], histLin[5 * S + i], histLin[6 * S + i]));
    }

    let sh = i * D_SH;
    featSh[sh + 9]  = v0;
    featSh[sh + 10] = vc0;
    featSh[sh + 11] = samp[7 * S + i];
    featSh[sh + 12] = featSh[sh + 0] - featSh[sh + 3];
    featSh[sh + 13] = abs(samp[7 * S + i] - featSh[sh + 7]);
    featSh[sh + 14] = gradHard;
    featSh[sh + 15] = gradVc;
    featSh[sh + 16] = clamp(lDist / max(0.08, ndl + 0.12), 0.0, 4.0) * 0.25;
    featSh[sh + 17] = d0;
    featSh[sh + 18] = lDist;
    featSh[sh + 19] = ndl;

    let df = i * D_DF;
    featDf[df + 12] = featDf[df + 0] - featDf[df + 9];
    featDf[df + 13] = featDf[df + 1] - featDf[df + 10];
    featDf[df + 14] = featDf[df + 2] - featDf[df + 11];
    featDf[df + 15] = ec0.x;
    featDf[df + 16] = ec0.y;
    featDf[df + 17] = ec0.z;
    featDf[df + 18] = samp[12 * S + i];
    featDf[df + 19] = samp[13 * S + i];
    featDf[df + 20] = samp[14 * S + i];
    featDf[df + 21] = divN;
    featDf[df + 22] = featSh[sh + 4];
    featDf[df + 23] = ndl;

    let gl = i * D_GL;
    featGl[gl + 12] = abs(featGl[gl + 0] - featGl[gl + 6]);
    featGl[gl + 13] = abs(featGl[gl + 1] - featGl[gl + 7]);
    featGl[gl + 14] = abs(featGl[gl + 2] - featGl[gl + 8]);
    featGl[gl + 15] = g0.x;
    featGl[gl + 16] = g0.y;
    featGl[gl + 17] = g0.z;
    featGl[gl + 18] = r0;
    featGl[gl + 19] = ks;
    featGl[gl + 20] = d0;
    featGl[gl + 21] = samp[16 * S + i];
    featGl[gl + 22] = samp[17 * S + i];
    featGl[gl + 23] = samp[18 * S + i];
}

// Stage 1: evaluate the three 32-wide optical OrganResMLPs into rad1[7 * S].
@kernel @grid(2)
fn k_organ_stage1(g: grid<2>, featSh: read_store<f32, 1>, featDf: read_store<f32, 1>, featGl: read_store<f32, 1>,
                  weights: read_store<f32, 1>, rad1: write_store<f32, 1>, gw: i32, gh: i32) {
    let cx = g.x() as i32;
    let cy = g.y() as i32;
    if cx >= gw || cy >= gh { return; }
    let S = gw * gh;
    let i = cy * gw + cx;
    let v  = eval_sh(featSh, i * D_SH, weights);
    let e  = eval_df(featDf, i * D_DF, weights);
    let gl = eval_gl(featGl, i * D_GL, weights);
    rad1[0 * S + i] = clamp(v, 0.0, 2.0);
    rad1[1 * S + i] = max(0.0, e.x);
    rad1[2 * S + i] = max(0.0, e.y);
    rad1[3 * S + i] = max(0.0, e.z);
    rad1[4 * S + i] = max(0.0, gl.x);
    rad1[5 * S + i] = max(0.0, gl.y);
    rad1[6 * S + i] = max(0.0, gl.z);
}

// Stage 2a: plane-aware spatial context (step=4 and step=12 3x3 means) over Stage-1 rad1.
@kernel @grid(2)
fn k_refiner_features(g: grid<2>, samp: read_store<f32, 1>, histLin: read_store<f32, 1>, histAge: read_store<f32, 1>,
                      rad1: read_store<f32, 1>, featRef: write_store<f32, 1>, gw: i32, gh: i32) {
    let cx = g.x() as i32;
    let cy = g.y() as i32;
    if cx >= gw || cy >= gh { return; }
    let S = gw * gh;
    let i = cy * gw + cx;
    let n0 = vec3<f32>(samp[8 * S + i], samp[9 * S + i], samp[10 * S + i]);
    let d0 = samp[11 * S + i];
    let z0 = 1.0 / max(0.02, d0);
    let il = cy * gw + max(0, cx - 1);
    let ir = cy * gw + min(gw - 1, cx + 1);
    let iu = max(0, cy - 1) * gw + cx;
    let id = min(gh - 1, cy + 1) * gw + cx;
    let szx = minmod(1.0 / max(0.02, samp[11 * S + ir]) - z0, z0 - 1.0 / max(0.02, samp[11 * S + il]));
    let szy = minmod(1.0 / max(0.02, samp[11 * S + id]) - z0, z0 - 1.0 / max(0.02, samp[11 * S + iu]));
    let invRelScale = 1.0 / (0.022 * max(0.25, z0));
    let o = i * D_REF;

    featRef[o + 0] = rad1[0 * S + i] * 2.0;
    for (var c = 1; c < 7; c = c + 1) { featRef[o + c] = rad1[c * S + i]; }

    for (var pass = 0; pass < 2; pass = pass + 1) {
        var step = 4;
        if pass == 1 { step = 12; }
        var s0 = 0.0; var s1 = 0.0; var s2 = 0.0; var s3 = 0.0; var s4 = 0.0; var s5 = 0.0; var s6 = 0.0;
        var swSum = 0.0;
        for (var dy = -1; dy <= 1; dy = dy + 1) {
            let qy = clamp(cy + dy * step, 0, gh - 1);
            for (var dx = -1; dx <= 1; dx = dx + 1) {
                let qx = clamp(cx + dx * step, 0, gw - 1);
                let qi = qy * gw + qx;
                var w = 1.0;
                if dx != 0 || dy != 0 {
                    var sw = 0.25;
                    if dx == 0 || dy == 0 { sw = 0.5; }
                    let zPred = z0 + szx * ((qx - cx) as f32) + szy * ((qy - cy) as f32);
                    let nq = vec3<f32>(samp[8 * S + qi], samp[9 * S + qi], samp[10 * S + qi]);
                    w = sw * plane_edge_weight(n0, zPred, nq, samp[11 * S + qi], invRelScale);
                }
                s0 += rad1[0 * S + qi] * w; s1 += rad1[1 * S + qi] * w; s2 += rad1[2 * S + qi] * w;
                s3 += rad1[3 * S + qi] * w; s4 += rad1[4 * S + qi] * w; s5 += rad1[5 * S + qi] * w;
                s6 += rad1[6 * S + qi] * w; swSum += w;
            }
        }
        let invW = 1.0 / max(1e-6, swSum);
        let dst = o + 7 + pass * 7;
        featRef[dst + 0] = s0 * invW * 2.0;
        featRef[dst + 1] = s1 * invW; featRef[dst + 2] = s2 * invW; featRef[dst + 3] = s3 * invW;
        featRef[dst + 4] = s4 * invW; featRef[dst + 5] = s5 * invW; featRef[dst + 6] = s6 * invW;
    }

    var vc0 = samp[26 * S + i];
    if histAge[i] > 1.01 { vc0 = histLin[7 * S + i]; }
    featRef[o + 21] = samp[15 * S + i];
    featRef[o + 22] = d0;
    featRef[o + 23] = samp[20 * S + i];
    featRef[o + 24] = vc0;
    featRef[o + 25] = samp[7 * S + i];
    featRef[o + 26] = min(2.0, samp[21 * S + i]);
    featRef[o + 27] = samp[22 * S + i];
}

// Stage 2b: unified 32-wide Spatial RefinerResMLP (28 -> 32 -> 7 + skip) directly into outRad.
// On single frames (age <= 1.5), outputs pure neural refiner (exact bro.tensor parity); as linear
// temporal samples converge (age -> 16+), blends toward crisp step=1 plane-aware B3 (~400+ eff spp).
@kernel @grid(2)
fn k_organ_stage2(g: grid<2>, featRef: read_store<f32, 1>, featSh: read_store<f32, 1>,
                  featDf: read_store<f32, 1>, featGl: read_store<f32, 1>,
                  histLin: read_store<f32, 1>, histAge: read_store<f32, 1>,
                  weights: read_store<f32, 1>, outRad: rw_store<f32, 1>, gw: i32, gh: i32) {
    let cx = g.x() as i32;
    let cy = g.y() as i32;
    if cx >= gw || cy >= gh { return; }
    let S = gw * gh;
    let i = cy * gw + cx;
    eval_ref_write(featRef, i * D_REF, weights, outRad, i, S);

    var vOut = clamp(outRad[0 * S + i] * 0.5, 0.0, 2.0);
    var eOut = vec3<f32>(max(0.0, outRad[1 * S + i]), max(0.0, outRad[2 * S + i]), max(0.0, outRad[3 * S + i]));
    var gOut = vec3<f32>(max(0.0, outRad[4 * S + i]), max(0.0, outRad[5 * S + i]), max(0.0, outRad[6 * S + i]));

    let age = histAge[i];
    if age > 1.01 && age < 4.5 {
        let rf = i * D_REF;
        let wideE = vec3<f32>(featRef[rf + 15], featRef[rf + 16], featRef[rf + 17]);
        let smoothW = clamp((4.5 - age) * 0.08, 0.0, 0.28);
        eOut = max(vec3<f32>(0.0, 0.0, 0.0), mix(eOut, wideE, smoothW));
    }
    if age > 8.0 {
        let crisp = clamp((age - 8.0) / 18.0, 0.0, 0.86);
        let sh = i * D_SH;
        let df = i * D_DF;
        let gl = i * D_GL;
        let vTarget = mix(featSh[sh + 0], histLin[0 * S + i], clamp((age - 8.0) / 20.0, 0.0, 0.45));
        let eTarget = 0.55 * vec3<f32>(featDf[df + 0], featDf[df + 1], featDf[df + 2])
                    + 0.45 * vec3<f32>(featDf[df + 3], featDf[df + 4], featDf[df + 5]);
        let gTarget = 0.50 * vec3<f32>(featGl[gl + 0], featGl[gl + 1], featGl[gl + 2])
                    + 0.50 * vec3<f32>(featGl[gl + 3], featGl[gl + 4], featGl[gl + 5]);
        vOut = clamp(mix(vOut, vTarget, crisp), 0.0, 2.0);
        eOut = max(vec3<f32>(0.0, 0.0, 0.0), mix(eOut, eTarget, crisp));
        gOut = max(vec3<f32>(0.0, 0.0, 0.0), mix(gOut, gTarget, crisp * 0.80));
    }

    outRad[0 * S + i] = vOut;
    outRad[1 * S + i] = eOut.x; outRad[2 * S + i] = eOut.y; outRad[3 * S + i] = eOut.z;
    outRad[4 * S + i] = gOut.x; outRad[5 * S + i] = gOut.y; outRad[6 * S + i] = gOut.z;
}
`;

export class LuminaOrganKernel {
    constructor() {
        this.mod = bro.kernel.compile(ORGAN_BK, { file: 'lumina_organ_v3.bk' });
        this.kInit = this.mod.kernel('k_atrous_init');
        this.kB3 = this.mod.kernel('k_b3_pass');
        this.kPack = this.mod.kernel('k_organ_pack_guides');
        this.kStage1 = this.mod.kernel('k_organ_stage1');
        this.kRefFeat = this.mod.kernel('k_refiner_features');
        this.kStage2 = this.mod.kernel('k_organ_stage2');

        this.weightsBuf = bro.kernel.createBuffer(TOTAL_WEIGHT_FLOATS * 4);
        this.weightsHost = new Float32Array(TOTAL_WEIGHT_FLOATS);
        this.cells = 0;
        this.sampUploadBuf = null;
        this.sampUploadCells = 0;
        this.fenceHost = new Float32Array(1);
    }

    ensureCells(cells) {
        if (this.cells === cells) return;
        this.cells = cells;
        this.pingBuf = bro.kernel.createBuffer(cells * 9 * 4);
        this.pongBuf = bro.kernel.createBuffer(cells * 9 * 4);
        this.featShBuf = bro.kernel.createBuffer(cells * D_SH * 4);
        this.featDfBuf = bro.kernel.createBuffer(cells * D_DF * 4);
        this.featGlBuf = bro.kernel.createBuffer(cells * D_GL * 4);
        this.rad1Buf = bro.kernel.createBuffer(cells * 7 * 4);
        this.featRefBuf = bro.kernel.createBuffer(cells * D_REF * 4);
        this.histLinBuf = bro.kernel.createBuffer(cells * 11 * 4);
        this.histGuideBuf = bro.kernel.createBuffer(cells * 4 * 4);
        this.histAgeBuf = bro.kernel.createBuffer(cells * 4);
        this.featTmpBuf = bro.kernel.createBuffer(cells * D_TMP * 4);
        this.histAgeBuf.write(new Float32Array(cells));
    }

    uploadWeights(packed) {
        this.weightsHost.set(packed);
        this.weightsBuf.write(this.weightsHost);
    }

    _dispatchFeatures(sampBuf, gw, gh, { resetHistory = true, sceneMoved = false } = {}) {
        this.ensureCells(gw * gh);
        const dim = [gw, gh];
        this.kInit.dispatch(
            dim, sampBuf, this.pingBuf, this.histLinBuf, this.histGuideBuf, this.histAgeBuf,
            this.weightsBuf, this.featTmpBuf, gw, gh, resetHistory ? 1 : 0, sceneMoved ? 1 : 0,
        );
        const steps = [1, 2, 4, 8];
        for (let s = 0; s < steps.length; s++) {
            this.kB3.dispatch(dim, sampBuf, this.pingBuf, this.pongBuf, this.featShBuf, this.featDfBuf, this.featGlBuf, gw, gh, steps[s], 0, s);
            this.kB3.dispatch(dim, sampBuf, this.pongBuf, this.pingBuf, this.featShBuf, this.featDfBuf, this.featGlBuf, gw, gh, steps[s], 1, s);
        }
        this.kPack.dispatch(dim, sampBuf, this.histLinBuf, this.histAgeBuf, this.featShBuf, this.featDfBuf, this.featGlBuf, gw, gh);
    }

    // Zero-copy Vulkan dispatch: Fused Linear Temporal Gate -> B3-spline -> Stage 1 -> Stage 2 Spatial Refiner.
    dispatchGpu(sampBuf, radBuf, gw, gh, { resetHistory = false, sceneMoved = false } = {}) {
        const dim = [gw, gh];
        this._dispatchFeatures(sampBuf, gw, gh, { resetHistory, sceneMoved });
        this.kStage1.dispatch(dim, this.featShBuf, this.featDfBuf, this.featGlBuf, this.weightsBuf, this.rad1Buf, gw, gh);
        this.kRefFeat.dispatch(dim, sampBuf, this.histLinBuf, this.histAgeBuf, this.rad1Buf, this.featRefBuf, gw, gh);
        this.kStage2.dispatch(
            dim, this.featRefBuf, this.featShBuf, this.featDfBuf, this.featGlBuf,
            this.histLinBuf, this.histAgeBuf, this.weightsBuf, radBuf, gw, gh,
        );
    }

    extractFeaturesFromGpu(sampBuf, gw, gh, outSh, outDf, outGl) {
        bro.kernel.batch(() => { this._dispatchFeatures(sampBuf, gw, gh, { resetHistory: true, sceneMoved: false }); });
        this.featShBuf.read(outSh);
        this.featDfBuf.read(outDf);
        this.featGlBuf.read(outGl);
    }

    extractRefinerFeaturesFromGpu(sampBuf, gw, gh, outRef) {
        const dim = [gw, gh];
        bro.kernel.batch(() => {
            this._dispatchFeatures(sampBuf, gw, gh, { resetHistory: true, sceneMoved: false });
            this.kStage1.dispatch(dim, this.featShBuf, this.featDfBuf, this.featGlBuf, this.weightsBuf, this.rad1Buf, gw, gh);
            this.kRefFeat.dispatch(dim, sampBuf, this.histLinBuf, this.histAgeBuf, this.rad1Buf, this.featRefBuf, gw, gh);
        });
        this.featRefBuf.read(outRef);
    }

    extractRefinerFeaturesFromHost(sampHost, gw, gh, outRef) {
        const cells = gw * gh;
        if (this.sampUploadCells !== cells) {
            this.sampUploadBuf = bro.kernel.createBuffer(sampHost.length * 4);
            this.sampUploadCells = cells;
        }
        this.sampUploadBuf.write(sampHost);
        this.extractRefinerFeaturesFromGpu(this.sampUploadBuf, gw, gh, outRef);
    }

    syncGpu(radBuf) { radBuf.read(this.fenceHost); }
}
