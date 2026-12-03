// demos/cloth-crowd/crowd_kernel.js — Host controller & presets for High-Resolution Neural Cloth Studio.
// Shaders & neural organ kernel definitions live in /app/cloth_shaders.js (< 550 lines).

import { OrganResMLP, benchmarkWallMs } from "/lib/organ-kit.js";
import {
    N_CLOTHS, CLOTH_W, CLOTH_H, CLOTH_VERTS, TOTAL_CLOTH_VERTS,
    CLOTH_SPAN_X, CLOTH_SPAN_Y, REST_DX, REST_DY, CLOTH_DT,
    DRAPE_DIN, DRAPE_DOUT, WRINKLE_DIN, WRINKLE_DOUT, CLOTH_HIDDEN,
    CLOTH_WEIGHT_FLOATS, CLOTH_OFFSETS, CLOTH_BK,
} from "/app/cloth_shaders.js";

export {
    N_CLOTHS, CLOTH_W, CLOTH_H, CLOTH_VERTS, TOTAL_CLOTH_VERTS,
    CLOTH_SPAN_X, CLOTH_SPAN_Y, REST_DX, REST_DY, CLOTH_DT,
    DRAPE_DIN, DRAPE_DOUT, WRINKLE_DIN, WRINKLE_DOUT, CLOTH_HIDDEN,
    CLOTH_WEIGHT_FLOATS, CLOTH_OFFSETS,
};

// 4 physically distinct fabrics so every banner ripples, drapes, and catches light uniquely
export const FABRICS = [
    { id: 0, name: 'Crimson Silk',   compliance: 0.92, drag: 1.48, waveFreq: 1.48, pleatAmp: 0.055 },
    { id: 1, name: 'Cobalt Velvet',  compliance: 0.28, drag: 0.66, waveFreq: 0.72, pleatAmp: 0.095 },
    { id: 2, name: 'Gold Brocade',   compliance: 0.52, drag: 0.95, waveFreq: 0.98, pleatAmp: 0.078 },
    { id: 3, name: 'Emerald Satin',  compliance: 0.78, drag: 1.24, waveFreq: 1.22, pleatAmp: 0.065 },
];

export const CLOTH_PRESETS = {
    'collider-drape': {
        name: 'Interactive Drape',
        windSpeed: 3.2,
        windAngle: 0.18,
        activeCount: 4,
        sphereAuto: true,
        cloths: [
            { ax: -3.65, ay: 3.72, az: -0.25, yaw:  0.12, matId: 0, pbd: 0, seed: 0.3 },
            { ax: -1.20, ay: 3.72, az:  0.15, yaw:  0.03, matId: 1, pbd: 0, seed: 1.9 },
            { ax:  1.20, ay: 3.72, az:  0.15, yaw: -0.03, matId: 2, pbd: 0, seed: 3.4 },
            { ax:  3.65, ay: 3.72, az: -0.25, yaw: -0.12, matId: 3, pbd: 0, seed: 5.1 },
        ],
    },
    'split-solver': {
        name: 'Neural vs 1-Step PBD',
        windSpeed: 6.5,
        windAngle: 0.12,
        activeCount: 2,
        sphereAuto: true,
        cloths: [
            { ax: -1.50, ay: 3.72, az: 0.0, yaw: 0.0, matId: 0, pbd: 0, seed: 0.5 },
            { ax:  1.50, ay: 3.72, az: 0.0, yaw: 0.0, matId: 0, pbd: 1, seed: 0.5 },
        ],
    },
    'pavilion-gale': {
        name: '8-Banner Gale',
        windSpeed: 10.5,
        windAngle: 0.35,
        activeCount: 8,
        sphereAuto: true,
        cloths: [
            { ax: -4.2, ay: 3.72, az: -2.2, yaw:  0.08, matId: 0, pbd: 0, seed: 0.2 },
            { ax: -1.4, ay: 3.72, az: -2.2, yaw:  0.02, matId: 1, pbd: 0, seed: 1.5 },
            { ax:  1.4, ay: 3.72, az: -2.2, yaw: -0.02, matId: 2, pbd: 0, seed: 2.9 },
            { ax:  4.2, ay: 3.72, az: -2.2, yaw: -0.08, matId: 3, pbd: 0, seed: 4.3 },
            { ax: -4.2, ay: 3.72, az:  1.8, yaw:  0.08, matId: 3, pbd: 0, seed: 5.6 },
            { ax: -1.4, ay: 3.72, az:  1.8, yaw:  0.02, matId: 2, pbd: 0, seed: 6.8 },
            { ax:  1.4, ay: 3.72, az:  1.8, yaw: -0.02, matId: 0, pbd: 0, seed: 8.1 },
            { ax:  4.2, ay: 3.72, az:  1.8, yaw: -0.08, matId: 1, pbd: 0, seed: 9.4 },
        ],
    },
};

let sharedClothMod = null;
function getClothMod() {
    if (!sharedClothMod) sharedClothMod = bro.kernel.compile(CLOTH_BK, { file: 'cloth_studio_organs.bk' });
    return sharedClothMod;
}

export function defaultClothModelPaths() {
    const dir = String((globalThis.bro && bro.appDir) || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const base = dir ? `${dir}/models` : 'D:/projects/broworkshop/demos/cloth-crowd/models';
    return {
        drape: `${base}/cloth_drape_organ.safetensors`,
        wrinkle: `${base}/cloth_wrinkle_organ.safetensors`,
    };
}

export function createClothDrapeModel() {
    return new OrganResMLP(DRAPE_DIN, DRAPE_DOUT, {
        hidden: CLOTH_HIDDEN,
        seed: 909,
        anchorMap: [
            [0, 4, 0.25], [1, 5, 0.15], [2, 6, 0.30],
            [0, 13, 0.22], [1, 14, 0.22], [2, 15, 0.22],
        ],
    });
}

export function createClothWrinkleModel() {
    return new OrganResMLP(WRINKLE_DIN, WRINKLE_DOUT, {
        hidden: CLOTH_HIDDEN,
        seed: 919,
        anchorMap: [[0, 8, 0.18], [1, 9, 0.22], [2, 10, 0.18]],
    });
}

export class ClothStudioSim {
    constructor({ drapeModel = null, wrinkleModel = null } = {}) {
        const mod = getClothMod();
        this.kVerlet = mod.kernel('k_cloth_verlet');
        this.kSolveRows = mod.kernel('k_cloth_solve_rows');
        this.kSolveCols = mod.kernel('k_cloth_solve_cols');
        this.kSolveColsFinal = mod.kernel('k_cloth_solve_cols_final');
        this.kWrinkle = mod.kernel('k_cloth_wrinkle_normals');

        this.drapeModel = drapeModel || createClothDrapeModel();
        this.wrinkleModel = wrinkleModel || createClothWrinkleModel();
        this.weightsHost = new Float32Array(CLOTH_WEIGHT_FLOATS);
        this.weightsBuf = bro.kernel.createBuffer(CLOTH_WEIGHT_FLOATS * 4);
        this.loadedDrape = false;
        this.loadedWrinkle = false;

        this.paramsHost = new Float32Array(16);
        this.paramsBuf = bro.kernel.createBuffer(16 * 4);
        this.cfgHost = new Float32Array(N_CLOTHS * 12);
        this.cfgBuf = bro.kernel.createBuffer(N_CLOTHS * 12 * 4);

        this.drapeFeatBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * DRAPE_DIN * 4);
        this.drapeOutBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * DRAPE_DOUT * 4);
        this.wrinkleFeatBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * WRINKLE_DIN * 4);
        this.wrinkleOutBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * WRINKLE_DOUT * 4);

        this.clothPrevBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * 4 * 4);
        this.clothTmpBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * 4 * 4);
        this.clothPredBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * 4 * 4);
        this.clothPosBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * 4 * 4);
        this.clothNrmBuf = bro.kernel.createBuffer(TOTAL_CLOTH_VERTS * 4 * 4);
        this.fenceHost = new Float32Array(4);

        this.simTime = 0;
        this.presetKey = 'collider-drape';
        this.windSpeed = 3.2;
        this.windAngle = 0.18;
        this.gust = 0;
        this.spherePos = [-2.4, 1.85, 0.25];
        this.prevSpherePos = [-2.4, 1.85, 0.25];
        this.sphereVel = [0, 0, 0];
        this.sphereRad = 0.92;
        this.sphereAuto = true;
        this.sphereSweepBoost = 0;
        this.activeCount = 4;

        this.syncWeights();
        this.reset('collider-drape');
    }

    syncWeights() {
        this.drapeModel.packInto(this.weightsHost, CLOTH_OFFSETS.cloth_drape);
        this.wrinkleModel.packInto(this.weightsHost, CLOTH_OFFSETS.cloth_wrinkle);
        this.weightsBuf.write(this.weightsHost);
    }

    loadDefault(paths = defaultClothModelPaths()) {
        try {
            this.drapeModel.load(paths.drape, 'cloth_drape');
            this.loadedDrape = true;
        } catch (e) {
            console.warn(`[cloth-studio] drape using rest anchor (${e.message})`);
        }
        try {
            this.wrinkleModel.load(paths.wrinkle, 'cloth_wrinkle');
            this.loadedWrinkle = true;
        } catch (e) {
            console.warn(`[cloth-studio] wrinkle using wave anchor (${e.message})`);
        }
        this.syncWeights();
        return this.loadedDrape && this.loadedWrinkle;
    }

    reset(presetKey = this.presetKey) {
        this.presetKey = CLOTH_PRESETS[presetKey] ? presetKey : 'collider-drape';
        const pr = CLOTH_PRESETS[this.presetKey];
        this.windSpeed = pr.windSpeed;
        this.windAngle = pr.windAngle;
        this.activeCount = pr.activeCount;
        this.sphereAuto = pr.sphereAuto;
        this.simTime = 0;
        this.gust = 0;
        this.spherePos = this.presetKey === 'split-solver' ? [0.0, 1.90, 0.20] : [-2.4, 1.85, 0.28];
        this.prevSpherePos = [...this.spherePos];
        this.sphereVel = [0, 0, 0];

        this.cfgHost.fill(0);
        const initPos = new Float32Array(TOTAL_CLOTH_VERTS * 4);
        for (let c = 0; c < N_CLOTHS; c++) {
            const cl = pr.cloths[c];
            if (!cl) {
                for (let i = 0; i < CLOTH_VERTS; i++) {
                    initPos[(c * CLOTH_VERTS + i) * 4 + 1] = -30.0;
                }
                continue;
            }
            const fab = FABRICS[cl.matId] || FABRICS[0];
            const b = c * 12;
            this.cfgHost[b + 0] = cl.ax;
            this.cfgHost[b + 1] = cl.ay;
            this.cfgHost[b + 2] = cl.az;
            this.cfgHost[b + 3] = cl.yaw;
            this.cfgHost[b + 4] = cl.matId;
            this.cfgHost[b + 5] = 1.0;
            this.cfgHost[b + 6] = cl.pbd || 0;
            this.cfgHost[b + 7] = cl.seed || (c * 1.3);
            this.cfgHost[b + 8] = fab.compliance;
            this.cfgHost[b + 9] = fab.drag;
            this.cfgHost[b + 10] = fab.waveFreq;
            this.cfgHost[b + 11] = fab.pleatAmp;

            const cY = Math.cos(cl.yaw), sY = Math.sin(cl.yaw);
            for (let v = 0; v < CLOTH_H; v++) {
                const vN = v / (CLOTH_H - 1);
                for (let u = 0; u < CLOTH_W; u++) {
                    const uSpan = (u / (CLOTH_W - 1) - 0.5) * CLOTH_SPAN_X;
                    const o = (c * CLOTH_VERTS + v * CLOTH_W + u) * 4;
                    initPos[o + 0] = cl.ax + cY * uSpan;
                    initPos[o + 1] = cl.ay - vN * CLOTH_SPAN_Y;
                    initPos[o + 2] = cl.az - sY * uSpan;
                    initPos[o + 3] = cl.matId + vN * 0.24;
                }
            }
        }
        this.cfgBuf.write(this.cfgHost);
        this.clothPosBuf.write(initPos);
        this.clothPrevBuf.write(initPos);
        this.clothTmpBuf.write(initPos);
        this.clothPredBuf.write(initPos);
        this.step(2);
    }

    triggerGust(strength = 1.5) {
        this.gust = Math.max(this.gust, strength);
    }

    triggerSweep() {
        this.sphereAuto = true;
        this.sphereSweepBoost = 0.55;
    }

    teleportSphere(x, y, z) {
        const nx = Math.max(-5.2, Math.min(5.2, x));
        const ny = Math.max(this.sphereRad + 0.08, Math.min(3.15, y));
        const nz = Math.max(-3.0, Math.min(3.0, z));
        this.spherePos[0] = nx; this.spherePos[1] = ny; this.spherePos[2] = nz;
        this.prevSpherePos[0] = nx; this.prevSpherePos[1] = ny; this.prevSpherePos[2] = nz;
        this.sphereVel[0] = 0; this.sphereVel[1] = 0; this.sphereVel[2] = 0;
    }

    setSpherePos(x, y, z) {
        const nx = Math.max(-5.2, Math.min(5.2, x));
        const ny = Math.max(this.sphereRad + 0.08, Math.min(3.15, y));
        const nz = Math.max(-3.0, Math.min(3.0, z));
        this.sphereVel[0] = Math.max(-6, Math.min(6, (nx - this.spherePos[0]) / CLOTH_DT));
        this.sphereVel[1] = Math.max(-6, Math.min(6, (ny - this.spherePos[1]) / CLOTH_DT));
        this.sphereVel[2] = Math.max(-6, Math.min(6, (nz - this.spherePos[2]) / CLOTH_DT));
        this.spherePos[0] = nx;
        this.spherePos[1] = ny;
        this.spherePos[2] = nz;
        this.prevSpherePos[0] = nx;
        this.prevSpherePos[1] = ny;
        this.prevSpherePos[2] = nz;
    }

    _writeParams() {
        const p = this.paramsHost;
        p[0] = CLOTH_DT;
        p[1] = this.simTime;
        p[2] = Math.sin(this.windAngle) * this.windSpeed;
        p[3] = Math.cos(this.windAngle) * this.windSpeed;
        p[4] = this.gust;
        p[5] = this.spherePos[0];
        p[6] = this.spherePos[1];
        p[7] = this.spherePos[2];
        p[8] = this.sphereRad;
        p[9] = this.sphereVel[0];
        p[10] = this.sphereVel[1];
        p[11] = this.sphereVel[2];
        this.paramsBuf.write(p);
    }

    step(steps = 1) {
        for (let k = 0; k < steps; k++) {
            this.simTime += CLOTH_DT;
            this.gust *= 0.968;
            this.sphereSweepBoost *= 0.985;
            if (this.sphereAuto) {
                const px = this.spherePos[0], py = this.spherePos[1], pz = this.spherePos[2];
                const spd = 0.42 + this.sphereSweepBoost;
                if (this.presetKey === 'split-solver') {
                    this.spherePos[0] = Math.sin(this.simTime * spd * 1.15) * 2.15;
                    this.spherePos[1] = 1.90 + Math.cos(this.simTime * 0.65) * 0.24;
                    this.spherePos[2] = 0.16 + Math.sin(this.simTime * 0.50) * 0.32;
                } else {
                    this.spherePos[0] = Math.sin(this.simTime * spd) * 3.85;
                    this.spherePos[1] = 1.85 + Math.cos(this.simTime * 0.65) * 0.26;
                    this.spherePos[2] = 0.18 + Math.sin(this.simTime * 0.55) * 0.34;
                }
                this.sphereVel[0] = (this.spherePos[0] - px) / CLOTH_DT;
                this.sphereVel[1] = (this.spherePos[1] - py) / CLOTH_DT;
                this.sphereVel[2] = (this.spherePos[2] - pz) / CLOTH_DT;
            } else {
                this.sphereVel[0] *= 0.85;
                this.sphereVel[1] *= 0.85;
                this.sphereVel[2] *= 0.85;
            }
            this._writeParams();
            bro.kernel.batch(() => {
                // Pass 1: 2nd-order Verlet + sphere-blind ClothDrapeOrgan (clothPos -> clothTmp & clothPred)
                this.kVerlet.dispatch(
                    [TOTAL_CLOTH_VERTS], this.paramsBuf, this.cfgBuf, this.weightsBuf,
                    this.clothPosBuf, this.clothPrevBuf, this.drapeFeatBuf, this.drapeOutBuf,
                    this.clothTmpBuf, this.clothPredBuf
                );
                // Pass 2: 3 alternating column + row/shear/bend sweeps ending on hysteresis + capsule_clamp + friction
                this.kSolveCols.dispatch(
                    [N_CLOTHS * CLOTH_W], this.paramsBuf, this.cfgBuf, this.clothTmpBuf, this.clothPosBuf
                );
                this.kSolveRows.dispatch(
                    [TOTAL_CLOTH_VERTS], this.paramsBuf, this.cfgBuf, this.clothPosBuf, this.clothTmpBuf
                );
                this.kSolveCols.dispatch(
                    [N_CLOTHS * CLOTH_W], this.paramsBuf, this.cfgBuf, this.clothTmpBuf, this.clothPosBuf
                );
                this.kSolveRows.dispatch(
                    [TOTAL_CLOTH_VERTS], this.paramsBuf, this.cfgBuf, this.clothPosBuf, this.clothTmpBuf
                );
                this.kSolveColsFinal.dispatch(
                    [N_CLOTHS * CLOTH_W], this.paramsBuf, this.cfgBuf, this.clothTmpBuf,
                    this.clothPredBuf, this.clothPrevBuf, this.clothPosBuf
                );
                // Pass 3: Compression/shear strain + ClothWrinkleOrgan normals
                this.kWrinkle.dispatch(
                    [TOTAL_CLOTH_VERTS], this.paramsBuf, this.cfgBuf, this.weightsBuf,
                    this.clothPosBuf, this.wrinkleFeatBuf, this.wrinkleOutBuf, this.clothNrmBuf
                );
            });
        }
    }

    maxPenetration() {
        const pos = new Float32Array(TOTAL_CLOTH_VERTS * 4);
        this.clothPosBuf.read(pos);
        const [sx, sy, sz] = this.spherePos;
        const r = this.sphereRad;
        let maxPen = 0;
        for (let c = 0; c < this.activeCount; c++) {
            for (let v = 0; v < CLOTH_VERTS; v++) {
                const o = (c * CLOTH_VERTS + v) * 4;
                const px = pos[o], py = pos[o + 1], pz = pos[o + 2];
                if (py < 0.0) maxPen = Math.max(maxPen, -py);
                const pen = r - Math.hypot(px - sx, py - sy, pz - sz);
                if (pen > maxPen) maxPen = pen;
            }
        }
        return maxPen;
    }

    benchmarkMs(iters = 160) {
        return benchmarkWallMs(iters, () => {
            this.step(1);
        }, () => this.clothNrmBuf.read(this.fenceHost));
    }
}
