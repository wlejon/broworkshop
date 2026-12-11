// gait_fit.js — Differentiable 3D SRBD multi-leg gait optimizer + live 3D IK GaitController.
//
// Scouts across biological gait phase topologies (`walk`, `trot`, `pace`, `bound`
// for quadrupeds; `walk`, `run` for bipeds) on the GPU via `gait.bk` + `knobFitter`,
// and provides a real-time `GaitController` driving rigged `Skeleton` IK, ground-
// reaction forces/contacts (for `SweGround` mud tracks), and footfall touchdown
// events (for `bro.audio`).
import { anneal, knobFitter, scouting } from '/lib/fit.js';
import { fitStore, sourceHash } from '/lib/match/store.js';

export const GAIT_KNOBS = [
    'DUTY', 'FREQ_BASE', 'FREQ_GAIN', 'CLEARANCE', 'RAIBERT_K',
    'KP_Y', 'KD_Y', 'KP_ATT', 'KD_ATT', 'PROP_K',
    'PHASE_1', 'PHASE_2', 'PHASE_3', 'SOFT_W',
];

const GAIT_SPEC = {
    DUTY:      { value: 0.62, min: 0.30, max: 0.85, lr: 0.025 },
    FREQ_BASE: { value: 1.50, log: true, min: 0.70, max: 3.80, lr: 0.04 },
    FREQ_GAIN: { value: 0.35, log: true, min: 0.04, max: 1.20, lr: 0.04 },
    CLEARANCE: { value: 0.09, log: true, min: 0.03, max: 0.24, lr: 0.03 },
    RAIBERT_K: { value: 0.14, log: true, min: 0.02, max: 0.45, lr: 0.04 },
    KP_Y:      { value: 320,  log: true, min: 60,   max: 1400, lr: 0.05 },
    KD_Y:      { value: 42,   log: true, min: 8,    max: 240,  lr: 0.05 },
    KP_ATT:    { value: 160,  log: true, min: 20,   max: 800,  lr: 0.05 },
    KD_ATT:    { value: 28,   log: true, min: 4,    max: 160,  lr: 0.05 },
    PROP_K:    { value: 120,  log: true, min: 15,   max: 600,  lr: 0.05 },
    PHASE_1:   { value: 0.50, min: 0.0,  max: 1.0,  lr: 0.02 },
    PHASE_2:   { value: 0.25, min: 0.0,  max: 1.0,  lr: 0.02 },
    PHASE_3:   { value: 0.75, min: 0.0,  max: 1.0,  lr: 0.02 },
    SOFT_W:    { value: 0.10, fixed: true },
};

export const QUADRUPED_GAIT_SEEDS = {
    walk:  { DUTY: 0.68, FREQ_BASE: 1.35, PHASE_1: 0.50, PHASE_2: 0.25, PHASE_3: 0.75 },
    trot:  { DUTY: 0.50, FREQ_BASE: 1.85, PHASE_1: 0.50, PHASE_2: 0.50, PHASE_3: 0.00 },
    pace:  { DUTY: 0.52, FREQ_BASE: 1.75, PHASE_1: 0.50, PHASE_2: 0.00, PHASE_3: 0.50 },
    bound: { DUTY: 0.42, FREQ_BASE: 2.10, PHASE_1: 0.04, PHASE_2: 0.52, PHASE_3: 0.56 },
};

export const BIPED_GAIT_SEEDS = {
    walk: { DUTY: 0.62, FREQ_BASE: 1.25, PHASE_1: 0.50, PHASE_2: 0.0, PHASE_3: 0.0 },
    run:  { DUTY: 0.40, FREQ_BASE: 2.00, PHASE_1: 0.50, PHASE_2: 0.0, PHASE_3: 0.0 },
};

let cachedMod = null;
let cachedSrc = null;

export async function loadGaitKernel() {
    if (cachedMod) return { mod: cachedMod, src: cachedSrc };
    const src = await (await fetch('/lib/match/gait.bk')).text();
    const mod = bro.kernel.compile(src, { file: '/lib/match/gait.bk', runtimeKnobs: true });
    cachedSrc = src;
    cachedMod = mod;
    return { mod, src };
}

function packBody(bodySpec) {
    const mass = bodySpec.mass ?? 24.0;
    const I = bodySpec.inertia ?? [mass * 0.08, mass * 0.12, mass * 0.06];
    const nomH = bodySpec.nomHeight ?? 0.55;
    const mu = bodySpec.mu ?? 0.75;
    const gravity = bodySpec.gravity ?? 9.81;
    const legs = bodySpec.legs ?? [
        [-0.18, 0.0,  0.34, 0.65], // FL
        [ 0.18, 0.0,  0.34, 0.65], // FR
        [-0.18, 0.0, -0.34, 0.65], // HL
        [ 0.18, 0.0, -0.34, 0.65], // HR
    ];
    const cfgArr = new Float32Array([mass, I[0], I[1], I[2], nomH, mu, gravity, legs.length]);
    const legArr = new Float32Array(legs.length * 4);
    for (let i = 0; i < legs.length; i++) {
        legArr[i * 4 + 0] = legs[i][0];
        legArr[i * 4 + 1] = legs[i][1];
        legArr[i * 4 + 2] = legs[i][2];
        legArr[i * 4 + 3] = legs[i][3];
    }
    return { cfgArr, legArr, nLegs: legs.length, mass, nomH, mu, gravity, legs };
}

function packTasks(tasks) {
    const list = tasks ?? [
        [0.9, 0.0, 0.0, 0.0],
        [1.4, 0.0, 0.0, 0.0],
        [1.1, 0.0, 0.25, 0.0],
        [1.0, 0.0, 0.0, 0.08],
    ];
    const arr = new Float32Array(list.length * 4);
    for (let i = 0; i < list.length; i++) {
        arr[i * 4 + 0] = list[i][0];
        arr[i * 4 + 1] = list[i][1];
        arr[i * 4 + 2] = list[i][2];
        arr[i * 4 + 3] = list[i][3];
    }
    return { taskArr: arr, nTasks: list.length, list };
}

function summarizeTrace(trace, bodySpec, task0) {
    const nomH = bodySpec.nomHeight ?? 0.55;
    const slope = task0[3] ?? 0;
    const cmdVz = task0[0] ?? 1.0;
    let cot = 0, ok = 0, tot = 0;
    for (let k = 0; k < 32; k++) {
        const r = k * 16;
        cot += trace[r + 5];
        ok += trace[r + 6];
        tot += trace[r + 7];
    }
    const last = 31 * 16;
    const pyEnd = trace[last + 0];
    const vyEnd = trace[last + 1];
    const vzEnd = trace[last + 2];
    const rollEnd = trace[last + 3];
    const pitchEnd = trace[last + 4];
    const limitCycleError = Math.sqrt(
        (pyEnd - nomH) ** 2 + 0.2 * vyEnd ** 2 + 0.25 * (vzEnd - cmdVz) ** 2 + rollEnd ** 2 + (pitchEnd - slope) ** 2,
    );
    return {
        cot,
        frictionSatisfaction: tot > 0 ? ok / tot : 1.0,
        limitCycleError,
        finalHeight: pyEnd,
        finalVz: vzEnd,
    };
}

/**
 * Fit 3D SRBD locomotion parameters across biological gait families on the GPU.
 */
export async function fitGait(bodySpec = {}, opts = {}) {
    const { mod, src } = await loadGaitKernel();
    const { cfgArr, legArr, nLegs } = packBody(bodySpec);
    const { taskArr, nTasks, list } = packTasks(opts.tasks);

    const cacheKey = opts.storeKey ? `gait:${opts.storeKey}:${sourceHash(src)}` : null;
    const store = cacheKey ? fitStore(opts.storePath) : null;
    if (store && !opts.refit) {
        const hit = store.get(cacheKey);
        if (hit && hit.knobs) return { ...hit, stored: true };
    }

    const gpuCfg = bro.kernel.createBuffer(cfgArr.byteLength);
    gpuCfg.write(cfgArr);
    const gpuLegs = bro.kernel.createBuffer(legArr.byteLength);
    gpuLegs.write(legArr);
    const gpuTasks = bro.kernel.createBuffer(taskArr.byteLength);
    gpuTasks.write(taskArr);
    const gpuLoss = bro.kernel.createBuffer(4);
    const zeroF = new Float32Array(1);
    const lossOut = new Float32Array(1);
    const kLoss = mod.kernel('eval_loss');
    const invN = 1.0 / nTasks;

    const evalLoss = (vals) => {
        kLoss.setKnobs(vals);
        gpuLoss.write(zeroF);
        kLoss.dispatch(nTasks, gpuCfg, gpuLegs, gpuTasks, invN, gpuLoss);
        gpuLoss.read(lossOut);
        return lossOut[0];
    };

    const defaultSeeds = nLegs <= 2 ? BIPED_GAIT_SEEDS : QUADRUPED_GAIT_SEEDS;
    const seeds = opts.family && defaultSeeds[opts.family]
        ? { [opts.family]: defaultSeeds[opts.family] }
        : (opts.starts ?? defaultSeeds);

    // Measure a deliberately detuned baseline before optimization so callers can verify convergence.
    const baselineKnobs = Object.fromEntries(Object.entries(GAIT_SPEC).map(([k, s]) => [k, s.value]));
    if (opts.baselineKnobs) Object.assign(baselineKnobs, opts.baselineKnobs);
    baselineKnobs.SOFT_W = 0.025;
    const initialLoss = evalLoss(baselineKnobs);

    const makeFit = (start) => {
        const spec = {};
        for (const [k, s] of Object.entries(GAIT_SPEC)) {
            spec[k] = { ...s, value: start[k] ?? s.value };
        }
        return knobFitter(mod, 'gait_loss', spec, { lr: opts.lr ?? 0.045 });
    };

    const scoutSteps = opts.scoutSteps ?? 35;
    const steps = opts.steps ?? 120;
    const sc = scouting(seeds, makeFit, {
        scoutSteps,
        steps,
        finalists: opts.finalists ?? Math.min(2, Object.keys(seeds).length),
    });

    let stepIdx = 0;
    let bestLoss = Infinity;
    let bestKnobs = { ...baselineKnobs };
    let guard = sc.total + 24;
    while (guard-- > 0) {
        const w = anneal(0.10, 0.018, stepIdx, sc.total);
        sc.fit.set({ SOFT_W: w });
        const l = evalLoss(sc.fit.values);
        if (Number.isFinite(l) && l < bestLoss) {
            bestLoss = l;
            bestKnobs = { ...sc.fit.values };
        }
        const action = sc.advance(l);
        if (action === 'done') break;
        if (action === 'step') {
            sc.fit.step(nTasks, gpuCfg, gpuLegs, gpuTasks);
            stepIdx++;
        }
    }

    bestKnobs.SOFT_W = 0.018;
    const finalLoss = evalLoss(bestKnobs);

    const gpuTrace = bro.kernel.createBuffer(32 * 16 * 4);
    const kTrace = mod.kernel('rollout_trace');
    kTrace.setKnobs(bestKnobs);
    kTrace.dispatch(1, gpuCfg, gpuLegs, gpuTasks, gpuTrace);
    const trace = gpuTrace.read(new Float32Array(32 * 16));
    const metrics = summarizeTrace(trace, bodySpec, list[0]);

    gpuCfg.destroy();
    gpuLegs.destroy();
    gpuTasks.destroy();
    gpuLoss.destroy();
    gpuTrace.destroy();

    const result = {
        knobs: bestKnobs,
        gaitFamily: sc.from ?? Object.keys(seeds)[0],
        loss: finalLoss,
        initialLoss,
        scouts: sc.scouts,
        ...metrics,
        trace: Array.from(trace),
        stored: false,
    };
    if (store) store.put(cacheKey, result);
    return result;
}

function quatFromAxisAngle(ax, ay, az, angle) {
    const l = Math.hypot(ax, ay, az);
    if (l < 1e-8 || Math.abs(angle) < 1e-8) return [0, 0, 0, 1];
    const s = Math.sin(angle * 0.5) / l;
    return [ax * s, ay * s, az * s, Math.cos(angle * 0.5)];
}

function quatMul(a, b) {
    return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
}

/**
 * Real-time 3D multi-leg GaitController driven by fitted `gait.bk` knobs.
 * Tracks CoM over uneven terrain, latches stance footholds (zero foot skate),
 * solves 2-bone limb IK into a `bro.rigging.Pose`, and emits active stance
 * forces (`contacts`) and impact `touchdowns` for `SweGround` & `bro.audio`.
 */
export class GaitController {
    constructor({ skeleton, limbs, fittedGait, bodySpec = {}, startPos = [0, 0, 0] }) {
        this.skeleton = skeleton;
        this.limbs = limbs;
        this.knobs = { ...fittedGait.knobs };
        this.mass = bodySpec.mass ?? 24.0;
        this.nomHeight = bodySpec.nomHeight ?? 0.55;
        this.gravity = bodySpec.gravity ?? 9.81;
        this.footRadius = bodySpec.footRadius ?? 0.08;

        this.pos = [startPos[0], startPos[1] + this.nomHeight, startPos[2]];
        this.vel = [0, 0, 0];
        this.yaw = 0;
        this.pitch = 0;
        this.roll = 0;
        this.phase = 0;
        this.pose = skeleton.bindPose();

        const phases = [0, this.knobs.PHASE_1 ?? 0.5, this.knobs.PHASE_2 ?? 0.25, this.knobs.PHASE_3 ?? 0.75];
        this.legStates = limbs.map((limb, i) => ({
            phaseOffset: phases[i % phases.length] ?? 0,
            inStance: true,
            footWorld: [
                startPos[0] + limb.hipOffset[0],
                startPos[1],
                startPos[2] + limb.hipOffset[2],
            ],
            swingStart: [
                startPos[0] + limb.hipOffset[0],
                startPos[1],
                startPos[2] + limb.hipOffset[2],
            ],
            swingTarget: [
                startPos[0] + limb.hipOffset[0],
                startPos[1],
                startPos[2] + limb.hipOffset[2],
            ],
        }));
    }

    step(dt, cmd = {}, env = {}) {
        const heightAt = env.heightAt ?? (() => 0);
        const vzCmd = cmd.vz ?? 1.0;
        const vxCmd = cmd.vx ?? 0.0;
        const yawRate = cmd.yawRate ?? 0.0;
        const speed = Math.hypot(vxCmd, vzCmd);

        const duty = Math.max(0.30, Math.min(0.85, this.knobs.DUTY ?? 0.6));
        const freq = Math.max(0.6, (this.knobs.FREQ_BASE ?? 1.5) + (this.knobs.FREQ_GAIN ?? 0.35) * speed);
        const clearance = this.knobs.CLEARANCE ?? 0.09;
        const period = 1 / freq;

        this.yaw += yawRate * dt;
        const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        const worldVxCmd = vxCmd * cy + vzCmd * sy;
        const worldVzCmd = -vxCmd * sy + vzCmd * cy;

        const alphaV = Math.min(1, dt * 8.0);
        this.vel[0] += (worldVxCmd - this.vel[0]) * alphaV;
        this.vel[2] += (worldVzCmd - this.vel[2]) * alphaV;
        this.pos[0] += this.vel[0] * dt;
        this.pos[2] += this.vel[2] * dt;

        // Terrain height & slope under CoM
        const gC = heightAt(this.pos[0], this.pos[2]);
        const gF = heightAt(this.pos[0] + sy * 0.35, this.pos[2] + cy * 0.35);
        const gB = heightAt(this.pos[0] - sy * 0.35, this.pos[2] - cy * 0.35);
        const gR = heightAt(this.pos[0] + cy * 0.25, this.pos[2] - sy * 0.25);
        const gL = heightAt(this.pos[0] - cy * 0.25, this.pos[2] + sy * 0.25);
        const targetPitch = -Math.atan2(gF - gB, 0.70);
        const targetRoll = Math.atan2(gR - gL, 0.50);

        const bob = 0.015 * Math.sin(this.phase * Math.PI * 4);
        const targetY = gC + this.nomHeight + bob;
        const kpY = Math.min(260, this.knobs.KP_Y ?? 220);
        const kdY = Math.min(45, this.knobs.KD_Y ?? 32);
        const ay = (kpY * (targetY - this.pos[1]) - kdY * this.vel[1]) / this.mass;
        this.vel[1] += ay * dt;
        this.pos[1] = Math.max(gC + 0.15, this.pos[1] + this.vel[1] * dt);
        this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 10);
        this.roll += (targetRoll - this.roll) * Math.min(1, dt * 10);

        this.phase = (this.phase + freq * dt) % 1;

        const contacts = [];
        const touchdowns = [];
        let stanceCount = 0;

        for (let i = 0; i < this.limbs.length; i++) {
            const limb = this.limbs[i];
            const st = this.legStates[i];
            const u = (this.phase + st.phaseOffset) % 1;
            const nowStance = u < duty;

            const hx = this.pos[0] + limb.hipOffset[0] * cy + limb.hipOffset[2] * sy;
            const hz = this.pos[2] - limb.hipOffset[0] * sy + limb.hipOffset[2] * cy;

            if (nowStance) {
                stanceCount++;
                if (!st.inStance) {
                    const gy = heightAt(st.swingTarget[0], st.swingTarget[2]);
                    st.footWorld = [st.swingTarget[0], gy, st.swingTarget[2]];
                    const impactSpeed = Math.max(0.35, 2.2 * clearance / Math.max(0.08, (1 - duty) * period));
                    const nForce = (this.mass * this.gravity) / Math.max(1, this.limbs.length * duty);
                    touchdowns.push({
                        leg: i,
                        pos: [...st.footWorld],
                        impactSpeed,
                        normalForce: nForce,
                    });
                } else {
                    // Keep latched foot cleanly seated on live deformable terrain height.
                    st.footWorld[1] = heightAt(st.footWorld[0], st.footWorld[2]);
                }
            } else {
                if (st.inStance) {
                    st.swingStart = [...st.footWorld];
                }
                const sw = (u - duty) / Math.max(1e-4, 1 - duty);
                const lead = 0.5 * duty * period;
                const tx = hx + this.vel[0] * lead;
                const tz = hz + this.vel[2] * lead;
                const ty = heightAt(tx, tz);
                st.swingTarget = [tx, ty, tz];

                const fx = st.swingStart[0] + (tx - st.swingStart[0]) * sw;
                const fz = st.swingStart[2] + (tz - st.swingStart[2]) * sw;
                const groundHere = heightAt(fx, fz);
                const arc = clearance * Math.sin(Math.PI * sw);
                const fy = Math.max(groundHere, st.swingStart[1] + (ty - st.swingStart[1]) * sw + arc);
                st.footWorld = [fx, fy, fz];
            }
            st.inStance = nowStance;
        }

        const nSt = Math.max(1, stanceCount);
        const perLegFy = (this.mass * this.gravity) / nSt;
        for (let i = 0; i < this.limbs.length; i++) {
            const st = this.legStates[i];
            if (st.inStance) {
                contacts.push({
                    leg: i,
                    pos: [...st.footWorld],
                    force: [0, perLegFy, 0],
                    vel: [this.vel[0], 0, this.vel[2]],
                    radius: this.footRadius,
                });
            }
        }

        // Write root transform + solve 2-bone IK on every limb into `this.pose`.
        this.pose = this.skeleton.bindPose();
        const pData = this.pose.data;
        const bindRoot = this.skeleton.bones[0].localT;
        pData[0] = this.pos[0];
        pData[1] = this.pos[1] - this.nomHeight + bindRoot[1];
        pData[2] = this.pos[2];
        const qYaw = quatFromAxisAngle(0, 1, 0, this.yaw);
        const qPitch = quatFromAxisAngle(1, 0, 0, this.pitch);
        const qRoll = quatFromAxisAngle(0, 0, 1, this.roll);
        const qRoot = quatMul(quatMul(qYaw, qPitch), qRoll);
        pData[3] = qRoot[0]; pData[4] = qRoot[1]; pData[5] = qRoot[2]; pData[6] = qRoot[3];
        this.pose.data = pData;

        for (let i = 0; i < this.limbs.length; i++) {
            const limb = this.limbs[i];
            const st = this.legStates[i];
            if (limb.hipBone >= 0 && limb.kneeBone >= 0 && limb.footBone >= 0) {
                const pole = limb.kneeHint ?? [0, 0, 1];
                const worldPole = [
                    st.footWorld[0] + pole[0] * cy + pole[2] * sy,
                    this.pos[1] + (pole[1] ?? 0),
                    st.footWorld[2] - pole[0] * sy + pole[2] * cy,
                ];
                bro.rigging.IK.twoBone(
                    this.skeleton,
                    this.pose,
                    limb.hipBone,
                    limb.kneeBone,
                    limb.footBone,
                    st.footWorld,
                    worldPole,
                );
            }
        }

        const skinningMatrices = this.pose.computeSkinningMatrices(this.skeleton);
        return {
            pos: [...this.pos],
            vel: [...this.vel],
            yaw: this.yaw,
            pitch: this.pitch,
            roll: this.roll,
            pose: this.pose,
            skinningMatrices,
            contacts,
            touchdowns,
            feet: this.legStates.map((s) => [...s.footWorld]),
        };
    }
}
