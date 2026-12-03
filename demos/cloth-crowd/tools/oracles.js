// demos/cloth-crowd/tools/oracles.js — Reference physics oracles for Cloth Studio:
//   1. 24-Substep Multi-Material XPBD Aerodynamic Normal-Pressure + Thin-Shell Bending Oracle
//      (& 1-step naive PBD baseline + closed-loop 1-step Neural Verlet rollout evaluator)
//   2. Foppl-von Karman Thin-Shell Buckling & Compression Micro-Pleat Oracle

import {
    CLOTH_SPAN_X, CLOTH_SPAN_Y, REST_DX, CLOTH_DT, DRAPE_DIN,
} from "/app/crowd_kernel.js";

export const ORACLE_W = 8;
export const ORACLE_H = 12;
export const ORACLE_VERTS = ORACLE_W * ORACLE_H;
const O_DX = CLOTH_SPAN_X / (ORACLE_W - 1);
const O_DY = CLOTH_SPAN_Y / (ORACLE_H - 1);
const O_DIAG = Math.hypot(O_DX, O_DY);
// Curvature scale matching 32x48 GPU grid Laplacian to 8x12 oracle grid Laplacian
const LAP_GRID_SCALE = (REST_DX / O_DX) * (REST_DX / O_DX);

export function createBannerState() {
    const pos = new Float32Array(ORACLE_VERTS * 3);
    const prev = new Float32Array(ORACLE_VERTS * 3);
    const vel = new Float32Array(ORACLE_VERTS * 3);
    for (let v = 0; v < ORACLE_H; v++) {
        const vN = v / (ORACLE_H - 1);
        for (let u = 0; u < ORACLE_W; u++) {
            const uN = u / (ORACLE_W - 1);
            const i = (v * ORACLE_W + u) * 3;
            pos[i + 0] = (uN - 0.5) * CLOTH_SPAN_X;
            pos[i + 1] = -vN * CLOTH_SPAN_Y;
            pos[i + 2] = 0;
        }
    }
    prev.set(pos);
    return { pos, prev, vel };
}

export function computeVertexNormalAndLap(pos, v, u) {
    const i = (v * ORACLE_W + u) * 3;
    const uL = Math.max(0, u - 1), uR = Math.min(ORACLE_W - 1, u + 1);
    const vU = Math.max(0, v - 1), vD = Math.min(ORACLE_H - 1, v + 1);
    const iL = (v * ORACLE_W + uL) * 3, iR = (v * ORACLE_W + uR) * 3;
    const iU = (vU * ORACLE_W + u) * 3, iD = (vD * ORACLE_W + u) * 3;

    const px = pos[i], py = pos[i + 1], pz = pos[i + 2];
    const ux = pos[iR] - pos[iL], uy = pos[iR + 1] - pos[iL + 1], uz = pos[iR + 2] - pos[iL + 2];
    const vx = pos[iD] - pos[iU], vy = pos[iD + 1] - pos[iU + 1], vz = pos[iD + 2] - pos[iU + 2];

    let nx = vy * uz - vz * uy;
    let ny = vz * ux - vx * uz;
    let nz = vx * uy - vy * ux;
    const nl = Math.hypot(nx, ny, nz);
    if (nl > 1e-5) { nx /= nl; ny /= nl; nz /= nl; } else { nx = 0; ny = 0; nz = 1; }

    let lx = 0, ly = 0, lz = 0;
    if (u > 0 && u < ORACLE_W - 1) {
        lx += (pos[iL] + pos[iR]) * 0.5 - px;
        ly += (pos[iL + 1] + pos[iR + 1]) * 0.5 - py;
        lz += (pos[iL + 2] + pos[iR + 2]) * 0.5 - pz;
    }
    if (v < ORACLE_H - 1) {
        lx += (pos[iU] + pos[iD]) * 0.5 - px;
        ly += (pos[iU + 1] + pos[iD + 1]) * 0.5 - py;
        lz += (pos[iU + 2] + pos[iD + 2]) * 0.5 - pz;
    }
    const s = 0.5 * LAP_GRID_SCALE;
    return { nx, ny, nz, lx: lx * s, ly: ly * s, lz: lz * s };
}

// Sphere-blind physical aerodynamic normal-pressure + skin-friction + nonlinear bending acceleration (m/s^2).
export function evalAeroBendAccel(fabric, uN, vN, windLoc, nLoc, velLoc, lapLoc) {
    const rvx = windLoc[0] - velLoc[0];
    const rvy = windLoc[1] - velLoc[1];
    const rvz = windLoc[2] - velLoc[2];
    const vn = rvx * nLoc[0] + rvy * nLoc[1] + rvz * nLoc[2];

    // Aerodynamic normal pressure (lift + quadratic drag along surface normal)
    const cn = fabric.drag * (0.30 + 0.16 * vN) * (0.45 + 0.10 * Math.abs(vn));
    const anx = nLoc[0] * vn * cn;
    const any = nLoc[1] * vn * cn;
    const anz = nLoc[2] * vn * cn;

    // Tangential skin-friction drag along the cloth plane
    const ct = fabric.drag * 0.14;
    const atx = (rvx - nLoc[0] * vn) * ct;
    const aty = (rvy - nLoc[1] * vn) * ct;
    const atz = (rvz - nLoc[2] * vn) * ct;

    // Nonlinear thin-shell curvature restoration (velvet stiffer, silk more supple)
    const lapMag = Math.hypot(lapLoc[0], lapLoc[1], lapLoc[2]);
    const kb = (14.0 + 28.0 * (1.0 - fabric.compliance)) * (1.0 + 3.0 * Math.min(0.25, lapMag));
    const abx = lapLoc[0] * kb;
    const aby = lapLoc[1] * kb;
    const abz = lapLoc[2] * kb;

    const ax = Math.max(-28, Math.min(28, anx + atx + abx));
    const ay = Math.max(-28, Math.min(28, any + aty + aby));
    const az = Math.max(-28, Math.min(28, anz + atz + abz));
    return [ax, ay, az];
}

export function fillDrapeFeatureRow(dst, off, fabric, uN, vN, windLoc, nLoc, velLoc, lapLoc) {
    const rvx = windLoc[0] - velLoc[0];
    const rvy = windLoc[1] - velLoc[1];
    const rvz = windLoc[2] - velLoc[2];
    const vn = rvx * nLoc[0] + rvy * nLoc[1] + rvz * nLoc[2];
    const relSpdXZ = Math.hypot(rvx, rvz);
    const lapMag = Math.hypot(lapLoc[0], lapLoc[1], lapLoc[2]);

    dst[off + 0] = uN * 2.0 - 1.0;
    dst[off + 1] = vN;
    dst[off + 2] = fabric.compliance;
    dst[off + 3] = fabric.drag;
    dst[off + 4] = Math.max(-2, Math.min(2, rvx * 0.08));
    dst[off + 5] = Math.max(-2, Math.min(2, rvy * 0.10));
    dst[off + 6] = Math.max(-2, Math.min(2, rvz * 0.08));
    dst[off + 7] = nLoc[0];
    dst[off + 8] = nLoc[1];
    dst[off + 9] = nLoc[2];
    dst[off + 10] = Math.max(-2, Math.min(2, vn * 0.08));
    dst[off + 11] = Math.min(2, relSpdXZ * 0.08);
    dst[off + 12] = Math.min(2, lapMag * 8.0);
    dst[off + 13] = Math.max(-2, Math.min(2, lapLoc[0] * 8.0));
    dst[off + 14] = Math.max(-2, Math.min(2, lapLoc[1] * 8.0));
    dst[off + 15] = Math.max(-2, Math.min(2, lapLoc[2] * 8.0));
}

function solveDist(pos, iA, iB, rest, stiff, pinA) {
    const a = iA * 3, b = iB * 3;
    const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return;
    const corr = (d - rest) / d * stiff;
    if (pinA) {
        pos[b] -= dx * corr; pos[b + 1] -= dy * corr; pos[b + 2] -= dz * corr;
    } else {
        const h = corr * 0.5;
        pos[a] += dx * h; pos[a + 1] += dy * h; pos[a + 2] += dz * h;
        pos[b] -= dx * h; pos[b + 1] -= dy * h; pos[b + 2] -= dz * h;
    }
}

function projectSphereAndFloor(pos, vel, idx, sphRel, sphR, sphVel) {
    const i = idx * 3;
    const dx = pos[i] - sphRel[0], dy = pos[i + 1] - sphRel[1], dz = pos[i + 2] - sphRel[2];
    const d = Math.hypot(dx, dy, dz);
    const minR = sphR + 0.010;
    if (d < minR) {
        if (d > 1e-5) {
            const s = minR / d;
            pos[i] = sphRel[0] + dx * s;
            pos[i + 1] = sphRel[1] + dy * s;
            pos[i + 2] = sphRel[2] + dz * s;
        } else {
            pos[i + 2] = sphRel[2] + minR;
        }
        if (vel && sphVel) {
            vel[i] = vel[i] * 0.25 + sphVel[0] * 0.75;
            vel[i + 1] = vel[i + 1] * 0.25 + sphVel[1] * 0.75;
            vel[i + 2] = vel[i + 2] * 0.25 + sphVel[2] * 0.75;
        }
    }
    if (pos[i + 1] < -CLOTH_SPAN_Y - 0.35) pos[i + 1] = -CLOTH_SPAN_Y - 0.35;
}

export function stepXpbdBanner(st, { fabric, windLoc, sphRel, sphR, sphVel = [0, 0, 0], substeps = 24, iters = 4 }) {
    const dtSub = CLOTH_DT / substeps;
    const prev = new Float32Array(ORACLE_VERTS * 3);
    const pos = st.pos, vel = st.vel;
    const grav = -9.81 * (1.18 - 0.36 * fabric.compliance);

    for (let sub = 0; sub < substeps; sub++) {
        prev.set(pos);
        for (let v = 1; v < ORACLE_H; v++) {
            const vN = v / (ORACLE_H - 1);
            for (let u = 0; u < ORACLE_W; u++) {
                const uN = u / (ORACLE_W - 1);
                const i = (v * ORACLE_W + u) * 3;
                let ax, ay, az;
                if (substeps > 1) {
                    const nl = computeVertexNormalAndLap(prev, v, u);
                    const acc = evalAeroBendAccel(
                        fabric, uN, vN, windLoc,
                        [nl.nx, nl.ny, nl.nz],
                        [vel[i], vel[i + 1], vel[i + 2]],
                        [nl.lx, nl.ly, nl.lz]
                    );
                    ax = acc[0]; ay = grav + acc[1]; az = acc[2];
                } else {
                    // Cheap 1-step naive PBD baseline: sluggish isotropic drag, heavier sag
                    ax = (windLoc[0] - vel[i]) * 0.22 * fabric.drag;
                    ay = -10.8 + (windLoc[1] - vel[i + 1]) * 0.22 * fabric.drag;
                    az = (windLoc[2] - vel[i + 2]) * 0.22 * fabric.drag;
                }
                const damp = substeps > 1 ? Math.pow(0.986, 1.0 / substeps) : 0.955;
                vel[i]     = (vel[i]     + ax * dtSub) * damp;
                vel[i + 1] = (vel[i + 1] + ay * dtSub) * damp;
                vel[i + 2] = (vel[i + 2] + az * dtSub) * damp;
                pos[i]     += vel[i] * dtSub;
                pos[i + 1] += vel[i + 1] * dtSub;
                pos[i + 2] += vel[i + 2] * dtSub;
            }
        }

        const stiff = substeps > 1 ? 0.96 : 0.34;
        const bendStiff = (1.0 - 0.55 * fabric.compliance) * 0.32;
        for (let it = 0; it < iters; it++) {
            for (let v = 1; v < ORACLE_H; v++) {
                for (let u = 0; u < ORACLE_W; u++) {
                    const idx = v * ORACLE_W + u;
                    solveDist(pos, (v - 1) * ORACLE_W + u, idx, O_DY, stiff, v === 1);
                    if (u + 1 < ORACLE_W) solveDist(pos, idx, idx + 1, O_DX, stiff * 0.88, false);
                    if (substeps > 1 && u + 1 < ORACLE_W) {
                        solveDist(pos, (v - 1) * ORACLE_W + u, idx + 1, O_DIAG, 0.42, v === 1);
                    }
                    if (substeps > 1 && u + 2 < ORACLE_W) {
                        solveDist(pos, idx, idx + 2, O_DX * 2.0, bendStiff, false);
                    }
                    projectSphereAndFloor(pos, null, idx, sphRel, sphR, sphVel);
                }
            }
        }
        const invDt = 1.0 / dtSub;
        for (let v = 1; v < ORACLE_H; v++) {
            for (let u = 0; u < ORACLE_W; u++) {
                const idx = v * ORACLE_W + u;
                const i = idx * 3;
                let vx = (pos[i] - prev[i]) * invDt;
                let vy = (pos[i + 1] - prev[i + 1]) * invDt;
                let vz = (pos[i + 2] - prev[i + 2]) * invDt;
                const sp = Math.hypot(vx, vy, vz);
                if (sp > 12.0) { const s = 12.0 / sp; vx *= s; vy *= s; vz *= s; }
                vel[i] = vx; vel[i + 1] = vy; vel[i + 2] = vz;
                if (substeps > 1) projectSphereAndFloor(pos, vel, idx, sphRel, sphR, sphVel);
            }
        }
    }
}

// Closed-loop 1-step Verlet integrator driven by ClothDrapeOrgan predictions (sphere-blind!).
export function stepNeuralVerletBanner(st, drapeModel, { fabric, windLoc, sphRel, sphR, sphVel = [0, 0, 0] }) {
    const nRows = (ORACLE_H - 1) * ORACLE_W;
    const xBatch = new Float32Array(nRows * DRAPE_DIN);
    const pos = st.pos, vel = st.vel;
    let row = 0;
    for (let v = 1; v < ORACLE_H; v++) {
        const vN = v / (ORACLE_H - 1);
        for (let u = 0; u < ORACLE_W; u++) {
            const uN = u / (ORACLE_W - 1);
            const i = (v * ORACLE_W + u) * 3;
            const nl = computeVertexNormalAndLap(pos, v, u);
            fillDrapeFeatureRow(
                xBatch, row * DRAPE_DIN, fabric, uN, vN, windLoc,
                [nl.nx, nl.ny, nl.nz],
                [vel[i], vel[i + 1], vel[i + 2]],
                [nl.lx, nl.ly, nl.lz]
            );
            row++;
        }
    }
    const pred = drapeModel.predictHost(xBatch, nRows);
    const prev = new Float32Array(pos);
    const grav = -9.81 * (1.18 - 0.36 * fabric.compliance);
    row = 0;
    for (let v = 1; v < ORACLE_H; v++) {
        for (let u = 0; u < ORACLE_W; u++) {
            const i = (v * ORACLE_W + u) * 3;
            const ax = Math.max(-28, Math.min(28, pred[row * 3 + 0] * 10.0));
            const ay = grav + Math.max(-28, Math.min(28, pred[row * 3 + 1] * 10.0));
            const az = Math.max(-28, Math.min(28, pred[row * 3 + 2] * 10.0));
            vel[i]     = vel[i] * 0.986 + ax * CLOTH_DT;
            vel[i + 1] = vel[i + 1] * 0.986 + ay * CLOTH_DT;
            vel[i + 2] = vel[i + 2] * 0.986 + az * CLOTH_DT;
            pos[i]     += vel[i] * CLOTH_DT;
            pos[i + 1] += vel[i + 1] * CLOTH_DT;
            pos[i + 2] += vel[i + 2] * CLOTH_DT;
            row++;
        }
    }
    const bendStiff = (1.0 - 0.55 * fabric.compliance) * 0.32;
    for (let it = 0; it < 3; it++) {
        for (let v = 1; v < ORACLE_H; v++) {
            for (let u = 0; u < ORACLE_W; u++) {
                const idx = v * ORACLE_W + u;
                solveDist(pos, (v - 1) * ORACLE_W + u, idx, O_DY, 0.96, v === 1);
                if (u + 1 < ORACLE_W) solveDist(pos, idx, idx + 1, O_DX, 0.86, false);
                if (u + 1 < ORACLE_W) solveDist(pos, (v - 1) * ORACLE_W + u, idx + 1, O_DIAG, 0.40, v === 1);
                if (u + 2 < ORACLE_W) solveDist(pos, idx, idx + 2, O_DX * 2.0, bendStiff, false);
                projectSphereAndFloor(pos, null, idx, sphRel, sphR, sphVel);
            }
        }
    }
    const invDt = 1.0 / CLOTH_DT;
    for (let v = 1; v < ORACLE_H; v++) {
        for (let u = 0; u < ORACLE_W; u++) {
            const idx = v * ORACLE_W + u;
            const i = idx * 3;
            vel[i] = (pos[i] - prev[i]) * invDt;
            vel[i + 1] = (pos[i + 1] - prev[i + 1]) * invDt;
            vel[i + 2] = (pos[i + 2] - prev[i + 2]) * invDt;
            projectSphereAndFloor(pos, vel, idx, sphRel, sphR, sphVel);
        }
    }
}

// Foppl-von Karman thin-shell buckling / compression micro-pleat oracle:
// maps 12 local weave strain & proximity features -> [foldRelief, dNrmU, dNrmV].
export function evalWrinkleOracle(feat, off = 0) {
    const u2 = feat[off + 0];
    const vN = feat[off + 1];
    const comp = feat[off + 2];
    const hComp = Math.max(0, feat[off + 3]);
    const vComp = Math.max(0, feat[off + 4]);
    const shear = feat[off + 5];
    const sphProx = feat[off + 6];
    const windN = feat[off + 7];
    const s1 = feat[off + 8], c1 = feat[off + 9];
    const s2 = feat[off + 10], c2 = feat[off + 11];

    const ampU = (0.35 + 1.15 * Math.sqrt(hComp + 0.02) + 0.85 * sphProx) * (0.45 + 0.55 * comp) * (0.25 + 0.75 * vN);
    const ampV = (0.25 + 0.95 * Math.sqrt(vComp + Math.abs(shear) * 0.4 + 0.01) + 0.55 * windN) * (0.40 + 0.60 * comp) * vN;
    const edgeTaper = 1.0 - 0.35 * u2 * u2;

    const relief = Math.tanh((ampU * s1 * 0.65 + ampV * s2 * 0.45) * edgeTaper);
    const dNrmU = Math.tanh((ampU * c1 * 0.85 + shear * 0.38 * c2) * edgeTaper);
    const dNrmV = Math.tanh((ampV * c2 * 0.72 - sphProx * 0.42 * s1 * u2) * edgeTaper);
    return [relief, dNrmU, dNrmV];
}
