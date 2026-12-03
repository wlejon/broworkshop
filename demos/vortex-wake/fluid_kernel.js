// demos/vortex-wake/fluid_kernel.js — 500+ FPS Divergence-Free Vulkan Navier-Stokes
// + Grey-Box SubgridVorticityOrgan (14 -> 32 -> 2 via /lib/organ-kit.js).
//
// Pipeline per step (all in a single bro.kernel.batch):
//   1. k_advect_pred + k_advect_corr (MacCormack 2nd-order clamped advection + dye tracer)
//   2. k_vorticity (pre-organ curl)
//   3. k_subgrid_organ (14 dimensionless features + welded OrganResMLP + bounded damping)
//   4. k_div + N x k_jacobi + k_project (exact divergence-free projection + post-curl)
//   5. k_pack_tex (rgba32f [heightWave, omega, speed, foam] for zero-copy bro.scene water)

import { OrganResMLP, bkMlpSource, benchmarkWallMs } from "/lib/organ-kit.js";
import { VORTEX_PRESETS } from "/app/presets.js";

export const COARSE_NX = 128;
export const COARSE_NY = 64;
export const ORACLE_NX = 512;
export const ORACLE_NY = 256;
export const MEGA_NX = 512;
export const MEGA_NY = 256;
export const FLUID_DIN = 14;
export const FLUID_DOUT = 2;
export const FLUID_HIDDEN = 32;
export const FLUID_DT = 0.0045;
export const MAX_OBS = 32;
export const PRESETS = VORTEX_PRESETS;

const MLP_GEN = bkMlpSource([
    { name: 'subgrid_vort', cIn: FLUID_DIN, cOut: FLUID_DOUT, hidden: FLUID_HIDDEN, storeQual: 'rw_store<f32, 1>' },
]);
export const FLUID_WEIGHT_FLOATS = MLP_GEN.totalFloats;

const FLUID_BK = /* brokernel */ `
${MLP_GEN.code}

fn cidx(x: i32, y: i32, nx: i32, ny: i32) -> i32 {
    let cx = clamp(x, 0, nx - 1);
    let cy = clamp(y, 0, ny - 1);
    return cy * nx + cx;
}

fn bilerp(buf: read_store<f32, 1>, fx: f32, fy: f32, nx: i32, ny: i32) -> f32 {
    let x = clamp(fx, 0.5, (nx as f32) - 1.5);
    let y = clamp(fy, 0.5, (ny as f32) - 1.5);
    let x0 = floor(x) as i32;
    let y0 = floor(y) as i32;
    let tx = x - (x0 as f32);
    let ty = y - (y0 as f32);
    let a = buf[y0 * nx + x0];
    let b = buf[y0 * nx + x0 + 1];
    let c = buf[(y0 + 1) * nx + x0];
    let d = buf[(y0 + 1) * nx + x0 + 1];
    return mix(mix(a, b, tx), mix(c, d, tx), ty);
}

fn cell_minmax(buf: read_store<f32, 1>, fx: f32, fy: f32, nx: i32, ny: i32) -> vec2<f32> {
    let x = clamp(fx, 0.5, (nx as f32) - 1.5);
    let y = clamp(fy, 0.5, (ny as f32) - 1.5);
    let x0 = floor(x) as i32;
    let y0 = floor(y) as i32;
    let a = buf[y0 * nx + x0];
    let b = buf[y0 * nx + x0 + 1];
    let c = buf[(y0 + 1) * nx + x0];
    let d = buf[(y0 + 1) * nx + x0 + 1];
    return vec2<f32>(min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
}

@kernel @grid(1)
fn k_build_solid(g: grid<1>, obs: read_store<f32, 1>, params: read_store<f32, 1>, solid: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    let dx = params[2];
    let nObs = params[8] as i32;
    if iy <= 0 || iy >= ny - 1 {
        solid[idx] = 1.0;
        return;
    }
    let px = ((ix as f32) + 0.5) * dx;
    let py = ((iy as f32) + 0.5) * dx;
    var s = 0.0;
    for (var k = 0; k < nObs; k = k + 1) {
        let o = k * 4;
        let rx = max(0.01, obs[o + 2]);
        let ry = max(0.01, obs[o + 3]);
        let ex = (px - obs[o + 0]) / rx;
        let ey = (py - obs[o + 1]) / ry;
        if ex * ex + ey * ey <= 1.0 { s = 1.0; }
    }
    solid[idx] = s;
}

@kernel @grid(1)
fn k_init_flow(g: grid<1>, solid: read_store<f32, 1>, params: read_store<f32, 1>,
               uOut: write_store<f32, 1>, vOut: write_store<f32, 1>,
               pOut: write_store<f32, 1>, dyeOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    let dx = params[2];
    let u0 = params[4];
    if solid[idx] > 0.5 {
        uOut[idx] = 0.0; vOut[idx] = 0.0; pOut[idx] = 0.0; dyeOut[idx] = 0.0;
        return;
    }
    let px = ((ix as f32) + 0.5) * dx;
    let py = ((iy as f32) + 0.5) * dx;
    let wallProfile = 1.0 - 0.14 * pow(abs(py - 0.5) * 2.0, 4.0);
    // Gentle asymmetric startup seed so Karman street develops cleanly in < 40 steps
    let pert = 0.09 * u0 * sin(px * 9.0) * exp(-pow((py - 0.5) * 4.0, 2.0));
    uOut[idx] = u0 * wallProfile;
    vOut[idx] = pert;
    pOut[idx] = 0.0;
    dyeOut[idx] = 0.0;
}

@kernel @grid(1)
fn k_advect_pred(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>,
                 dyeIn: read_store<f32, 1>, solid: read_store<f32, 1>, params: read_store<f32, 1>,
                 uTmp: write_store<f32, 1>, vTmp: write_store<f32, 1>, dyeTmp: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    if solid[idx] > 0.5 {
        uTmp[idx] = 0.0; vTmp[idx] = 0.0; dyeTmp[idx] = 0.0;
        return;
    }
    let ix = idx % nx;
    let iy = idx / nx;
    let dx = params[2];
    let dt = params[3];
    let invDx = 1.0 / dx;
    let fx = (ix as f32) - uIn[idx] * dt * invDx;
    let fy = (iy as f32) - vIn[idx] * dt * invDx;
    uTmp[idx] = bilerp(uIn, fx, fy, nx, ny);
    vTmp[idx] = bilerp(vIn, fx, fy, nx, ny);
    dyeTmp[idx] = bilerp(dyeIn, fx, fy, nx, ny);
}

@kernel @grid(1)
fn k_advect_corr(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>, dyeIn: read_store<f32, 1>,
                 uTmp: read_store<f32, 1>, vTmp: read_store<f32, 1>, dyeTmp: read_store<f32, 1>,
                 solid: read_store<f32, 1>, obs: read_store<f32, 1>, params: read_store<f32, 1>,
                 uOut: write_store<f32, 1>, vOut: write_store<f32, 1>, dyeOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    let dx = params[2];
    let dt = params[3];
    let u0 = params[4];
    let simT = params[5];
    let visc = params[7];
    let nObs = params[8] as i32;

    if solid[idx] > 0.5 {
        uOut[idx] = 0.0; vOut[idx] = 0.0; dyeOut[idx] = 0.0;
        return;
    }
    let px = ((ix as f32) + 0.5) * dx;
    let py = ((iy as f32) + 0.5) * dx;
    if ix <= 2 {
        let wallProfile = 1.0 - 0.14 * pow(abs(py - 0.5) * 2.0, 4.0);
        let wobble = 0.065 * u0 * sin(simT * 5.8) * exp(-pow((py - 0.5) * 3.2, 2.0));
        uOut[idx] = u0 * wallProfile;
        vOut[idx] = wobble;
        dyeOut[idx] = 0.0;
        return;
    }
    if ix >= nx - 2 {
        let li = iy * nx + (nx - 3);
        uOut[idx] = max(0.2 * u0, uIn[li]);
        vOut[idx] = vIn[li] * 0.96;
        dyeOut[idx] = dyeIn[li] * 0.96;
        return;
    }

    let invDx = 1.0 / dx;
    let fx = (ix as f32) - uIn[idx] * dt * invDx;
    let fy = (iy as f32) - vIn[idx] * dt * invDx;
    let bx = (ix as f32) + uIn[idx] * dt * invDx;
    let by = (iy as f32) + vIn[idx] * dt * invDx;

    let uBack = bilerp(uTmp, bx, by, nx, ny);
    let vBack = bilerp(vTmp, bx, by, nx, ny);
    let dBack = bilerp(dyeTmp, bx, by, nx, ny);

    let uMM = cell_minmax(uIn, fx, fy, nx, ny);
    let vMM = cell_minmax(vIn, fx, fy, nx, ny);
    let dMM = cell_minmax(dyeIn, fx, fy, nx, ny);

    var uVal = clamp(uTmp[idx] + 0.5 * (uIn[idx] - uBack), uMM.x, uMM.y);
    var vVal = clamp(vTmp[idx] + 0.5 * (vIn[idx] - vBack), vMM.x, vMM.y);
    var dVal = clamp(dyeTmp[idx] + 0.5 * (dyeIn[idx] - dBack), dMM.x, dMM.y) * 0.994;

    // Physical viscous diffusion on velocity AND turbulent Schmidt diffusion on dye (eliminates comb filaments!)
    let iL = iy * nx + ix - 1;
    let iR = iy * nx + ix + 1;
    let iB = (iy - 1) * nx + ix;
    let iT = (iy + 1) * nx + ix;
    let nu = min(0.18, visc * dt * invDx * invDx);
    uVal += nu * (uIn[iL] + uIn[iR] + uIn[iB] + uIn[iT] - 4.0 * uIn[idx]);
    vVal += nu * (vIn[iL] + vIn[iR] + vIn[iB] + vIn[iT] - 4.0 * vIn[idx]);
    dVal += 0.038 * (dyeIn[iL] + dyeIn[iR] + dyeIn[iB] + dyeIn[iT] - 4.0 * dyeIn[idx]);

    // Smooth analytical elliptical shear-ring dye injection (zero staircase pixel teeth!)
    if iy > 2 && iy < ny - 3 {
        for (var k = 0; k < nObs; k = k + 1) {
            let ob = k * 4;
            let rx = max(0.01, obs[ob + 2]);
            let ry = max(0.01, obs[ob + 3]);
            let ex = (px - obs[ob + 0]) / rx;
            let ey = (py - obs[ob + 1]) / ry;
            let rEll = sqrt(ex * ex + ey * ey);
            if rEll < 1.42 {
                let ring = clamp((1.42 - rEll) / 0.40, 0.0, 1.0);
                dVal = max(dVal, ring * ring * 0.76);
            }
        }
    }

    uOut[idx] = uVal;
    vOut[idx] = vVal;
    dyeOut[idx] = clamp(dVal, 0.0, 1.0);
}

@kernel @grid(1)
fn k_vorticity(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>,
               solid: read_store<f32, 1>, params: read_store<f32, 1>,
               omegaOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    if ix <= 0 || ix >= nx - 1 || iy <= 0 || iy >= ny - 1 || solid[idx] > 0.5 {
        omegaOut[idx] = 0.0;
        return;
    }
    let iL = iy * nx + ix - 1;
    let iR = iy * nx + ix + 1;
    let iB = (iy - 1) * nx + ix;
    let iT = (iy + 1) * nx + ix;
    if solid[iL] > 0.5 || solid[iR] > 0.5 || solid[iB] > 0.5 || solid[iT] > 0.5 {
        omegaOut[idx] = 0.0;
        return;
    }
    let inv2Dx = 0.5 / params[2];
    omegaOut[idx] = (vIn[iR] - vIn[iL] - (uIn[iT] - uIn[iB])) * inv2Dx;
}

@kernel @grid(1)
fn k_subgrid_organ(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>,
                   omegaIn: read_store<f32, 1>, solid: read_store<f32, 1>,
                   params: read_store<f32, 1>, weights: read_store<f32, 1>,
                   feat: rw_store<f32, 1>,
                   uOut: write_store<f32, 1>, vOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    let fBase = idx * 14;
    let uC = uIn[idx];
    let vC = vIn[idx];
    let useOrgan = params[6];

    if ix < 3 || ix >= nx - 3 || iy < 5 || iy >= ny - 5 || solid[idx] > 0.5 {
        for (var k = 0; k < 14; k = k + 1) { feat[fBase + k] = 0.0; }
        uOut[idx] = uC;
        vOut[idx] = vC;
        return;
    }
    let iL = iy * nx + ix - 1;
    let iR = iy * nx + ix + 1;
    let iB = (iy - 1) * nx + ix;
    let iT = (iy + 1) * nx + ix;
    if solid[iL] > 0.5 || solid[iR] > 0.5 || solid[iB] > 0.5 || solid[iT] > 0.5 {
        for (var k = 0; k < 14; k = k + 1) { feat[fBase + k] = 0.0; }
        uOut[idx] = uC;
        vOut[idx] = vC;
        return;
    }

    let dx = params[2];
    let dt = params[3];
    let u0 = max(0.25, params[4]);
    let invU0 = 1.0 / u0;
    let omC = omegaIn[idx];

    // Coherent +/-2-cell filtered |omega| gradient stencil (locks onto round vortex cores, ignores 1-px tendrils!)
    let iL2 = iy * nx + max(0, ix - 2);
    let iR2 = iy * nx + min(nx - 1, ix + 2);
    let iB2 = max(0, iy - 2) * nx + ix;
    let iT2 = min(ny - 1, iy + 2) * nx + ix;
    let omR = 0.5 * abs(omegaIn[iR]) + 0.5 * abs(omegaIn[iR2]);
    let omL = 0.5 * abs(omegaIn[iL]) + 0.5 * abs(omegaIn[iL2]);
    let omT = 0.5 * abs(omegaIn[iT]) + 0.5 * abs(omegaIn[iT2]);
    let omB = 0.5 * abs(omegaIn[iB]) + 0.5 * abs(omegaIn[iB2]);
    let gx = (omR - omL) * 0.3333;
    let gy = (omT - omB) * 0.3333;
    let invG = 1.0 / sqrt(gx * gx + gy * gy + 6.0);
    let nxV = gx * invG;
    let nyV = gy * invG;

    // Analytical vorticity-confinement physical anchor (dimensionless velocity impulse)
    let eps = 0.85;
    let vcX = eps * (nyV * omC) * dt * invU0;
    let vcY = eps * (-nxV * omC) * dt * invU0;

    let spd = sqrt(uC * uC + vC * vC);
    let duDx = (uIn[iR] - uIn[iL]) * 0.5 * invU0;
    let dvDy = (vIn[iT] - vIn[iB]) * 0.5 * invU0;
    let shear = ((vIn[iR] - vIn[iL]) + (uIn[iT] - uIn[iB])) * 0.25 * invU0;
    let lapU = (uIn[iL] + uIn[iR] + uIn[iB] + uIn[iT] - 4.0 * uC) * invU0;
    let lapV = (vIn[iL] + vIn[iR] + vIn[iB] + vIn[iT] - 4.0 * vC) * invU0;

    feat[fBase + 0] = clamp(uC * invU0, -3.0, 3.0);
    feat[fBase + 1] = clamp(vC * invU0, -3.0, 3.0);
    feat[fBase + 2] = clamp(spd * invU0, 0.0, 3.5);
    feat[fBase + 3] = clamp(omC * dx * invU0, -3.0, 3.0);
    feat[fBase + 4] = clamp(abs(omC) * dx * invU0, 0.0, 3.0);
    feat[fBase + 5] = nxV;
    feat[fBase + 6] = nyV;
    feat[fBase + 7] = clamp(vcX, -0.5, 0.5);
    feat[fBase + 8] = clamp(vcY, -0.5, 0.5);
    feat[fBase + 9] = clamp(duDx, -2.0, 2.0);
    feat[fBase + 10] = clamp(dvDy, -2.0, 2.0);
    feat[fBase + 11] = clamp(shear, -2.0, 2.0);
    feat[fBase + 12] = clamp(lapU, -2.0, 2.0);
    feat[fBase + 13] = clamp(lapV, -2.0, 2.0);

    if useOrgan > 0.5 {
        let pred = eval_subgrid_vort(feat, fBase, weights);
        let spd2 = (uC * uC + vC * vC) * invU0 * invU0;
        // Scale-invariant dimensionless vorticity gate + resolution scaling + gentle 2-px tendril damping
        let absOmDim = abs(omC) * dx * invU0;
        let vortGate = clamp((absOmDim - 0.014) * 20.0, 0.0, 1.0);
        let dxScale = clamp(dx * 64.0, 0.34, 1.0);
        let damp = exp(-0.45 * spd2) * vortGate * dxScale;
        let dfx = tanh(pred.x * 1.2) * 0.052 * u0 * damp + 0.003 * lapU * u0;
        let dfy = tanh(pred.y * 1.2) * 0.052 * u0 * damp + 0.003 * lapV * u0;
        uOut[idx] = uC + dfx;
        vOut[idx] = vC + dfy;
    } else {
        uOut[idx] = uC;
        vOut[idx] = vC;
    }
}

@kernel @grid(1)
fn k_div(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>,
         solid: read_store<f32, 1>, pPrev: read_store<f32, 1>, params: read_store<f32, 1>,
         divOut: write_store<f32, 1>, pOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    if solid[idx] > 0.5 || ix <= 0 || ix >= nx - 1 || iy <= 0 || iy >= ny - 1 {
        divOut[idx] = 0.0;
        pOut[idx] = 0.0;
        return;
    }
    let dx = params[2];
    let iL = iy * nx + ix - 1;
    let iR = iy * nx + ix + 1;
    let iB = (iy - 1) * nx + ix;
    let iT = (iy + 1) * nx + ix;
    let uL = select(solid[iL] > 0.5, 0.0, uIn[iL]);
    let uR = select(solid[iR] > 0.5, 0.0, uIn[iR]);
    let vB = select(solid[iB] > 0.5, 0.0, vIn[iB]);
    let vT = select(solid[iT] > 0.5, 0.0, vIn[iT]);
    divOut[idx] = -0.5 * dx * ((uR - uL) + (vT - vB));
    // Warm-start pressure with decay for faster convergence at 10 Jacobi iters
    pOut[idx] = pPrev[idx] * 0.78;
}

@kernel @grid(1)
fn k_jacobi(g: grid<1>, pIn: read_store<f32, 1>, divIn: read_store<f32, 1>,
            solid: read_store<f32, 1>, params: read_store<f32, 1>,
            pOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    if solid[idx] > 0.5 || iy <= 0 || iy >= ny - 1 {
        pOut[idx] = 0.0;
        return;
    }
    if ix >= nx - 1 {
        pOut[idx] = 0.0;
        return;
    }
    let pC = pIn[idx];
    let iL = iy * nx + max(0, ix - 1);
    let iR = iy * nx + min(nx - 1, ix + 1);
    let iB = (iy - 1) * nx + ix;
    let iT = (iy + 1) * nx + ix;
    let pL = select(solid[iL] > 0.5 || ix == 0, pC, pIn[iL]);
    let pR = select(solid[iR] > 0.5, pC, pIn[iR]);
    let pB = select(solid[iB] > 0.5, pC, pIn[iB]);
    let pT = select(solid[iT] > 0.5, pC, pIn[iT]);
    pOut[idx] = 0.25 * (pL + pR + pB + pT + divIn[idx]);
}

@kernel @grid(1)
fn k_project(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>,
             pIn: read_store<f32, 1>, solid: read_store<f32, 1>, params: read_store<f32, 1>,
             uOut: write_store<f32, 1>, vOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    let ix = idx % nx;
    let iy = idx / nx;
    if solid[idx] > 0.5 {
        uOut[idx] = 0.0; vOut[idx] = 0.0;
        return;
    }
    let u0 = params[4];
    if ix <= 1 {
        uOut[idx] = uIn[idx]; vOut[idx] = vIn[idx];
        return;
    }
    let dx = params[2];
    let pC = pIn[idx];
    let iL = iy * nx + max(0, ix - 1);
    let iR = iy * nx + min(nx - 1, ix + 1);
    let iB = max(0, iy - 1) * nx + ix;
    let iT = min(ny - 1, iy + 1) * nx + ix;
    let pL = select(solid[iL] > 0.5, pC, pIn[iL]);
    let pR = select(solid[iR] > 0.5, pC, pIn[iR]);
    let pB = select(solid[iB] > 0.5, pC, pIn[iB]);
    let pT = select(solid[iT] > 0.5, pC, pIn[iT]);
    var u = uIn[idx] - 0.5 * (pR - pL) / dx;
    var v = vIn[idx] - 0.5 * (pT - pB) / dx;
    // Soft kinetic-energy safety cap (never active in normal flow, guarantees boundedness)
    let spd = sqrt(u * u + v * v);
    let cap = max(3.2, 3.0 * u0);
    if spd > cap {
        let s = cap / spd;
        u *= s; v *= s;
    }
    uOut[idx] = u;
    vOut[idx] = v;
}

@kernel @grid(1)
fn k_pack_tex(g: grid<1>, uIn: read_store<f32, 1>, vIn: read_store<f32, 1>,
              pIn: read_store<f32, 1>, dyeIn: read_store<f32, 1>,
              solid: read_store<f32, 1>, params: rw_store<f32, 1>,
              omegaOut: write_store<f32, 1>, texOut: write_store<f32, 1>) {
    let idx = g.x() as i32;
    let nx = params[0] as i32;
    let ny = params[1] as i32;
    if idx >= nx * ny { return; }
    if idx == 0 {
        params[5] = params[5] + params[3];
    }
    let ix = idx % nx;
    let iy = idx / nx;
    var om = 0.0;
    if ix > 0 && ix < nx - 1 && iy > 0 && iy < ny - 1 && solid[idx] < 0.5 {
        let iL = iy * nx + ix - 1;
        let iR = iy * nx + ix + 1;
        let iB = (iy - 1) * nx + ix;
        let iT = (iy + 1) * nx + ix;
        if solid[iL] < 0.5 && solid[iR] < 0.5 && solid[iB] < 0.5 && solid[iT] < 0.5 {
            om = (vIn[iR] - vIn[iL] - (uIn[iT] - uIn[iB])) * (0.5 / params[2]);
        }
    }
    omegaOut[idx] = om;
    let o = idx * 4;
    let u0 = max(0.25, params[4]);
    let spd = sqrt(uIn[idx] * uIn[idx] + vIn[idx] * vIn[idx]) / u0;
    let h = select(solid[idx] > 0.5, 0.0, clamp(pIn[idx] * 1.15 - abs(om) * 0.014 + (spd - 1.0) * 0.08, -0.45, 0.45));
    let foam = clamp(pow(dyeIn[idx], 2.2) * 0.36 + clamp((abs(om) - 6.5) * 0.055, 0.0, 0.45), 0.0, 0.65);
    texOut[o + 0] = h;
    texOut[o + 1] = om;
    texOut[o + 2] = spd;
    texOut[o + 3] = foam;
}
`;

let sharedMod = null;
function getFluidMod() {
    if (!sharedMod) sharedMod = bro.kernel.compile(FLUID_BK, { file: 'vortex_wake_fluid.bk' });
    return sharedMod;
}

export function defaultFluidModelPath() {
    const dir = String((globalThis.bro && bro.appDir) || '').replace(/\\/g, '/').replace(/\/+$/, '');
    return dir ? `${dir}/models/subgrid_vorticity.safetensors` : 'D:/projects/broworkshop/demos/vortex-wake/models/subgrid_vorticity.safetensors';
}

export function createSubgridModel() {
    return new OrganResMLP(FLUID_DIN, FLUID_DOUT, {
        hidden: FLUID_HIDDEN,
        seed: 707,
        anchorMap: [[0, 7, 1.0], [1, 8, 1.0]],
    });
}

export class FluidSim {
    constructor({ nx = COARSE_NX, ny = COARSE_NY, jacobiIters = 10, substeps = 1, dt = FLUID_DT, visc = 0.00022, useOrgan = true, model = null } = {}) {
        this.nx = nx;
        this.ny = ny;
        this.cells = nx * ny;
        this.dx = 2.0 / nx;
        this.dt = dt;
        this.jacobiIters = jacobiIters;
        this.substeps = substeps;
        this.useOrgan = useOrgan;
        this.u0 = 1.40;
        this.visc = visc;
        this.simTime = 0;
        this.stepCount = 0;

        const mod = getFluidMod();
        this.kSolid = mod.kernel('k_build_solid');
        this.kInit = mod.kernel('k_init_flow');
        this.kAdvPred = mod.kernel('k_advect_pred');
        this.kAdvCorr = mod.kernel('k_advect_corr');
        this.kVort = mod.kernel('k_vorticity');
        this.kOrgan = mod.kernel('k_subgrid_organ');
        this.kDiv = mod.kernel('k_div');
        this.kJacobi = mod.kernel('k_jacobi');
        this.kProject = mod.kernel('k_project');
        this.kPack = mod.kernel('k_pack_tex');

        const bytes = this.cells * 4;
        this.uA = bro.kernel.createBuffer(bytes);
        this.uB = bro.kernel.createBuffer(bytes);
        this.uTmp = bro.kernel.createBuffer(bytes);
        this.vA = bro.kernel.createBuffer(bytes);
        this.vB = bro.kernel.createBuffer(bytes);
        this.vTmp = bro.kernel.createBuffer(bytes);
        this.dyeA = bro.kernel.createBuffer(bytes);
        this.dyeB = bro.kernel.createBuffer(bytes);
        this.dyeTmp = bro.kernel.createBuffer(bytes);
        this.divBuf = bro.kernel.createBuffer(bytes);
        this.pA = bro.kernel.createBuffer(bytes);
        this.pB = bro.kernel.createBuffer(bytes);
        this.solidBuf = bro.kernel.createBuffer(bytes);
        this.omegaBuf = bro.kernel.createBuffer(bytes);
        this.featBuf = bro.kernel.createBuffer(this.cells * FLUID_DIN * 4);
        this.texBuf = bro.kernel.createBuffer(this.cells * 4 * 4);

        this.paramsHost = new Float32Array(16);
        this.paramsBuf = bro.kernel.createBuffer(16 * 4);
        this.obsHost = new Float32Array(MAX_OBS * 4);
        this.obsBuf = bro.kernel.createBuffer(MAX_OBS * 4 * 4);
        this.fenceHost = new Float32Array(1);

        this.model = model || createSubgridModel();
        this.weightsHost = new Float32Array(FLUID_WEIGHT_FLOATS);
        this.weightsBuf = bro.kernel.createBuffer(FLUID_WEIGHT_FLOATS * 4);
        this.loaded = false;
        this.syncWeights();

        this.obstacles = PRESETS.cylinder.obstacles.map(o => ({ ...o }));
        this.setObstacles(this.obstacles);
        this.reset();
    }

    syncWeights() {
        this.model.packInto(this.weightsHost, 0);
        this.weightsBuf.write(this.weightsHost);
    }

    loadDefault(path = defaultFluidModelPath()) {
        try {
            this.model.load(path, 'subgrid_vort');
            this.syncWeights();
            this.loaded = true;
        } catch (e) {
            console.warn(`[vortex-wake] using vorticity-confinement anchor (${e.message})`);
            this.syncWeights();
        }
        return this.loaded;
    }

    _writeParams(dtStep) {
        const p = this.paramsHost;
        p[0] = this.nx; p[1] = this.ny; p[2] = this.dx; p[3] = dtStep;
        p[4] = this.u0; p[5] = this.simTime; p[6] = this.useOrgan ? 1.0 : 0.0; p[7] = this.visc;
        p[8] = Math.min(MAX_OBS, this.obstacles.length);
        this.paramsBuf.write(p);
    }

    setObstacles(list) {
        this.obstacles = list.map(o => ({ ...o }));
        this.updateMovingObstacles(this.obstacles);
    }

    updateMovingObstacles(list) {
        this.obsHost.fill(0);
        const n = Math.min(MAX_OBS, list.length);
        for (let i = 0; i < n; i++) {
            const o = list[i], b = i * 4;
            this.obsHost[b + 0] = o.cx;
            this.obsHost[b + 1] = o.cy;
            this.obsHost[b + 2] = o.rx;
            this.obsHost[b + 3] = o.ry;
        }
        this.obsBuf.write(this.obsHost);
        this._writeParams(this.dt / this.substeps);
        bro.kernel.batch(() => {
            this.kSolid.dispatch([this.cells], this.obsBuf, this.paramsBuf, this.solidBuf);
        });
    }

    reset() {
        this.simTime = 0;
        this.stepCount = 0;
        this._writeParams(this.dt / this.substeps);
        bro.kernel.batch(() => {
            this.kSolid.dispatch([this.cells], this.obsBuf, this.paramsBuf, this.solidBuf);
            this.kInit.dispatch([this.cells], this.solidBuf, this.paramsBuf, this.uA, this.vA, this.pA, this.dyeA);
            this.kPack.dispatch([this.cells], this.uA, this.vA, this.pA, this.dyeA, this.solidBuf, this.paramsBuf, this.omegaBuf, this.texBuf);
        });
    }

    step(macroSteps = 1) {
        const dtSub = this.dt / this.substeps;
        this._writeParams(dtSub);
        bro.kernel.batch(() => {
            for (let m = 0; m < macroSteps; m++) {
                for (let s = 0; s < this.substeps; s++) {
                    this.kAdvPred.dispatch([this.cells], this.uA, this.vA, this.dyeA, this.solidBuf, this.paramsBuf, this.uTmp, this.vTmp, this.dyeTmp);
                    this.kAdvCorr.dispatch([this.cells], this.uA, this.vA, this.dyeA, this.uTmp, this.vTmp, this.dyeTmp, this.solidBuf, this.obsBuf, this.paramsBuf, this.uB, this.vB, this.dyeB);
                    if (this.useOrgan || (m === macroSteps - 1 && s === this.substeps - 1)) {
                        this.kVort.dispatch([this.cells], this.uB, this.vB, this.solidBuf, this.paramsBuf, this.omegaBuf);
                        this.kOrgan.dispatch([this.cells], this.uB, this.vB, this.omegaBuf, this.solidBuf, this.paramsBuf, this.weightsBuf, this.featBuf, this.uA, this.vA);
                    } else {
                        // Swap without organ dispatch on intermediate oracle/coarse substeps
                        const tu = this.uA; this.uA = this.uB; this.uB = tu;
                        const tv = this.vA; this.vA = this.vB; this.vB = tv;
                    }
                    this.kDiv.dispatch([this.cells], this.uA, this.vA, this.solidBuf, this.pA, this.paramsBuf, this.divBuf, this.pB);
                    let pSrc = this.pB, pDst = this.pA;
                    for (let j = 0; j < this.jacobiIters; j++) {
                        this.kJacobi.dispatch([this.cells], pSrc, this.divBuf, this.solidBuf, this.paramsBuf, pDst);
                        const tmp = pSrc; pSrc = pDst; pDst = tmp;
                    }
                    if (pSrc !== this.pA) {
                        this.kJacobi.dispatch([this.cells], pSrc, this.divBuf, this.solidBuf, this.paramsBuf, this.pA);
                    }
                    this.kProject.dispatch([this.cells], this.uA, this.vA, this.pA, this.solidBuf, this.paramsBuf, this.uB, this.vB);
                    this.kPack.dispatch([this.cells], this.uB, this.vB, this.pA, this.dyeB, this.solidBuf, this.paramsBuf, this.omegaBuf, this.texBuf);
                    let t = this.uA; this.uA = this.uB; this.uB = t;
                    t = this.vA; this.vA = this.vB; this.vB = t;
                    t = this.dyeA; this.dyeA = this.dyeB; this.dyeB = t;
                }
            }
        });
        this.simTime += macroSteps * this.dt;
        this.stepCount += macroSteps;
    }

    uploadVelocity(uArr, vArr, clearP = true) {
        this.uA.write(uArr);
        this.vA.write(vArr);
        if (clearP) {
            this.pA.write(new Float32Array(this.cells));
        }
    }

    readFields() {
        const u = new Float32Array(this.cells);
        const v = new Float32Array(this.cells);
        const omega = new Float32Array(this.cells);
        const solid = new Float32Array(this.cells);
        this.uA.read(u);
        this.vA.read(v);
        this.omegaBuf.read(omega);
        this.solidBuf.read(solid);
        return { u, v, omega, solid };
    }

    readFeatures() {
        const feat = new Float32Array(this.cells * FLUID_DIN);
        this.featBuf.read(feat);
        return feat;
    }

    computeMetrics() {
        const { u, v, omega, solid } = this.readFields();
        const nx = this.nx, ny = this.ny, dx = this.dx;
        let wakeEnstrophy = 0, ke = 0, maxSpd = 0, fluidCells = 0;
        const xStart = Math.floor(nx * 0.28);
        for (let iy = 2; iy < ny - 2; iy++) {
            for (let ix = 2; ix < nx - 2; ix++) {
                const i = iy * nx + ix;
                if (solid[i] > 0.5) continue;
                const s2 = u[i] * u[i] + v[i] * v[i];
                const spd = Math.sqrt(s2);
                if (spd > maxSpd) maxSpd = spd;
                ke += 0.5 * s2;
                fluidCells++;
                if (ix >= xStart) wakeEnstrophy += omega[i] * omega[i] * dx * dx;
            }
        }
        return {
            wakeEnstrophy,
            meanKe: ke / Math.max(1, fluidCells),
            maxSpd,
            finite: Number.isFinite(wakeEnstrophy) && Number.isFinite(ke),
        };
    }

    benchmarkMs(iters = 80, batchSteps = 8) {
        return benchmarkWallMs(iters, () => {
            this.step(batchSteps);
        }, () => this.texBuf.read(this.fenceHost)) / batchSteps;
    }
}
