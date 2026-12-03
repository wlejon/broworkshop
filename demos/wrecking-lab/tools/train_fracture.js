// tools/train_fracture.js — unbiased calibrated welding for Wrecking Lab v3's directional
// 4-hop structural mechanics organ (powered by /lib/organ-kit.js) across tower, block, wall,
// bridge, and procedural frames against exact 75-step bro.dynamics rollouts (~15s).
//   bro-headless --grant files demos/wrecking-lab demos/wrecking-lab/tools/train_fracture.js

import { ensureTensorReady } from "/lib/bro-nn.js";
import { makeRng, computeAuroc, cosineLr } from "/lib/organ-kit.js";
import { BUILDS, frame } from "/app/buildings.js";
import { SHOTS } from "/app/lab.js";
import { StructuralFracturePredictor, FRACTURE_DIN, FRACTURE_DOUT } from "/app/fracture_net.js";

const N_TRAIN_SHOTS = +(globalThis.FRACTURE_TRAIN_SHOTS ?? 220);
const N_VAL_SHOTS = +(globalThis.FRACTURE_VAL_SHOTS ?? 32);
const ROLLOUT_STEPS = 75;
const STEPS = +(globalThis.FRACTURE_STEPS ?? 2000);
const BATCH_ROLLOUTS = 8;

const SHOT_KEYS = Object.keys(SHOTS);
const SPEEDS = [10, 20, 30, 40, 60, 80];

function makeBuilding(rng, idx) {
    const r = idx % 8;
    if (r === 0) return { name: 'tower', spec: BUILDS.tower() };
    if (r === 1) return { name: 'block', spec: BUILDS.block() };
    if (r === 2) return { name: 'wall', spec: BUILDS.wall() };
    if (r === 3 || r === 7) return { name: 'bridge', spec: BUILDS.bridge() };
    if (r === 4) return { name: 'slender', spec: frame({ bays: [2 + Math.floor(rng() * 2), 2 + Math.floor(rng() * 2)], storeys: 8 + Math.floor(rng() * 6) }) };
    if (r === 5) return { name: 'podium', spec: frame({ bays: [4 + Math.floor(rng() * 3), 2 + Math.floor(rng() * 2)], storeys: 3 + Math.floor(rng() * 4) }) };
    return { name: 'midrise', spec: frame({ bays: [3 + Math.floor(rng() * 2), 3], storeys: 5 + Math.floor(rng() * 5) }) };
}

function simulateImpact(rng, predictor, buildIdx) {
    const { name, spec } = makeBuilding(rng, buildIdx);
    const world = bro.dynamics.createWorld();
    world.addBox({ shape: 'box', half: [700, 1, 700], position: [0, -1.8, 0], mass: 0 });
    const structure = world.addStructure({ members: spec.members, ties: spec.ties });
    predictor.analyzeStructure(structure, spec);

    const cells0 = new Float32Array(structure.cells);
    const n = (cells0.length / 12) | 0;

    let hit = null, origin = null, dir = null;
    for (let attempt = 0; attempt < 20 && !hit; attempt++) {
        let ang = rng() * Math.PI * 2;
        const maxY = name === 'wall' ? 9.0 : (name === 'bridge' ? 16.5 : (name === 'block' || name === 'podium' ? 17.0 : 42.0));
        let tx = (rng() * 2 - 1) * (name === 'bridge' ? 20.0 : 7.0);
        let ty = 1.5 + rng() * (maxY - 2.0);
        let tz = (rng() * 2 - 1) * (name === 'bridge' ? 1.0 : 7.0);
        if (name === 'bridge') {
            ang = (rng() < 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rng() - 0.5) * 0.45;
            if (rng() < 0.55) { tx = (rng() < 0.5 ? -11 : 11) + (rng() - 0.5) * 1.2; ty = 1.5 + rng() * 5.5; }
            else { tx = (rng() - 0.5) * 16.0; ty = 12.6 + rng() * 1.2; }
        }
        const dist = 55;
        origin = [tx + Math.cos(ang) * dist, ty + (rng() * 2 - 1) * 3.0, tz + Math.sin(ang) * dist];
        const dx = tx - origin[0], dy = ty - origin[1], dz = tz - origin[2];
        const len = Math.hypot(dx, dy, dz) || 1;
        dir = [dx / len, dy / len, dz / len];
        hit = structure.raycast(origin, dir, 200);
    }
    if (!hit) { world.destroy(); return null; }

    let shotKey = SHOT_KEYS[Math.floor(rng() * SHOT_KEYS.length)];
    let speed = SPEEDS[Math.floor(rng() * SPEEDS.length)] * (0.85 + 0.3 * rng());
    if (name === 'bridge' && rng() < 0.72) {
        shotKey = rng() < 0.65 ? 'truck' : 'mech';
        speed = (30 + rng() * 50);
    }
    const shotSpec = SHOTS[shotKey].spec;

    const entry = predictor.resolveImpactPoint(hit.point, dir, shotSpec);
    const entryDist = Math.hypot(entry[0] - origin[0], entry[1] - origin[1], entry[2] - origin[2]);

    const feat = new Float32Array(n * FRACTURE_DIN);
    predictor.extractImpactOrgansGpu(entry, dir, shotSpec, speed, feat);

    const reach = Math.max(0, entryDist - 12);
    const from = [origin[0] + dir[0] * reach, origin[1] + dir[1] * reach, origin[2] + dir[2] * reach];
    const vel = [dir[0] * speed, dir[1] * speed, dir[2] * speed];
    if (shotSpec.shape === 'sphere') world.addSphere({ ...shotSpec, position: from, velocity: vel, friction: 0.6 });
    else world.addBox({ ...shotSpec, position: from, velocity: vel, friction: 0.6 });

    const disp = new Float32Array(n);
    const tSim = Date.now();
    for (let s = 0; s < ROLLOUT_STEPS; s++) {
        world.step(1 / 60, 4);
        const m = structure.moved();
        for (let k = 0; k < m.length; k += 8) {
            const ci = m[k] | 0;
            const c = ci * 12;
            const d = Math.hypot(m[k + 1] - cells0[c + 1], m[k + 2] - cells0[c + 2], m[k + 3] - cells0[c + 3]);
            if (d > disp[ci]) disp[ci] = d;
        }
    }
    const simMs = Date.now() - tSim;
    const st = structure.state();
    const label = new Uint8Array(n);
    const logDisp = new Float32Array(n);
    let posCount = 0;
    for (let i = 0; i < n; i++) {
        const broken = st[i] !== -1;
        const d = broken ? Math.max(disp[i], 0.8) : disp[i];
        const affected = (broken || d > 0.08) ? 1 : 0;
        label[i] = affected;
        logDisp[i] = Math.log1p(Math.min(8.0, d));
        posCount += affected;
    }
    world.destroy();
    return { name, shotKey, speed, n, feat, label, logDisp, posCount, simMs };
}

ensureTensorReady();
const g = bro.tensor;
const predictor = new StructuralFracturePredictor();
const rng = makeRng(20261215);

console.log(`[fracture-v3] generating ${N_TRAIN_SHOTS} train + ${N_VAL_SHOTS} val exact bro.dynamics rollouts...`);
const tGen = Date.now();
const trainRollouts = [];
const valRollouts = [];
let totalTrainCells = 0, totalPosCells = 0;

for (let i = 0; i < N_TRAIN_SHOTS; i++) {
    const r = simulateImpact(rng, predictor, i);
    if (!r) continue;
    trainRollouts.push(r);
    totalTrainCells += r.n;
    totalPosCells += r.posCount;
}
for (let i = 0; i < N_VAL_SHOTS; i++) {
    const r = simulateImpact(rng, predictor, i + 1000);
    if (r) valRollouts.push(r);
}
console.log(`[fracture-v3] ${trainRollouts.length} train (${totalTrainCells} cells, ${(100 * totalPosCells / Math.max(1, totalTrainCells)).toFixed(1)}% affected) + ${valRollouts.length} val in ${((Date.now() - tGen) / 1000).toFixed(1)} s`);

function xrayEvaluate(tag) {
    const scoresAll = [], labelsAll = [];
    let mseDisp = 0, nAll = 0, fracMae = 0;
    for (const r of valRollouts) {
        const xT = g.createTensor(r.n, FRACTURE_DIN, 'fp32');
        xT.upload(r.feat);
        const yT = predictor.model.forward(xT, r.n, false);
        const out = new Float32Array(r.n * FRACTURE_DOUT);
        yT.download(out);
        let predSum = 0;
        for (let i = 0; i < r.n; i++) {
            const p = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, out[i * 2]))));
            const ld = Math.max(0, out[i * 2 + 1]);
            scoresAll.push(p);
            labelsAll.push(r.label[i]);
            const dd = ld - r.logDisp[i];
            mseDisp += dd * dd;
            predSum += p;
            nAll++;
        }
        fracMae += Math.abs(predSum / r.n - r.posCount / r.n) / valRollouts.length;
    }
    const auroc = computeAuroc(scoresAll, labelsAll);
    const rmseDisp = Math.sqrt(mseDisp / Math.max(1, nAll));
    console.log(`[xray:${tag}] val AUROC=${auroc.toFixed(4)} | logDisp RMSE=${rmseDisp.toFixed(4)} | affected-frac MAE=${fracMae.toFixed(4)}`);
}

xrayEvaluate('pre-weld-organ');

let maxCells = 0;
for (const r of trainRollouts) if (r.n > maxCells) maxCells = r.n;
const maxBatch = maxCells * BATCH_ROLLOUTS;
const xBatchHost = new Float32Array(maxBatch * FRACTURE_DIN);
const yPredHost = new Float32Array(maxBatch * FRACTURE_DOUT);
const dYHost = new Float32Array(maxBatch * FRACTURE_DOUT);
const xT = g.createTensor(maxBatch, FRACTURE_DIN, 'fp32');
const dYT = g.createTensor(maxBatch, FRACTURE_DOUT, 'fp32');

const tTrain = Date.now();
let emaLoss = 0;

const heavyIdx = [];
for (let i = 0; i < trainRollouts.length; i++) {
    if (trainRollouts[i].posCount / trainRollouts[i].n > 0.12) heavyIdx.push(i);
}
const batchRefs = new Array(BATCH_ROLLOUTS);
const batchOffs = new Int32Array(BATCH_ROLLOUTS);

for (let step = 1; step <= STEPS; step++) {
    let totalN = 0;
    for (let k = 0; k < BATCH_ROLLOUTS; k++) {
        const r = (k < 3 && heavyIdx.length > 0)
            ? trainRollouts[heavyIdx[Math.floor(rng() * heavyIdx.length)]]
            : trainRollouts[Math.floor(rng() * trainRollouts.length)];
        batchRefs[k] = r;
        batchOffs[k] = totalN;
        xBatchHost.set(r.feat, totalN * FRACTURE_DIN);
        totalN += r.n;
    }

    xT.resize(totalN, FRACTURE_DIN, 'fp32');
    dYT.resize(totalN, FRACTURE_DOUT, 'fp32');
    xT.upload(xBatchHost.subarray(0, totalN * FRACTURE_DIN));

    const predT = predictor.model.forward(xT, totalN, true);
    const predView = yPredHost.subarray(0, totalN * 2);
    const dYView = dYHost.subarray(0, totalN * 2);
    predT.download(predView);

    let batchLoss = 0;
    const invK = 1.0 / BATCH_ROLLOUTS;
    for (let k = 0; k < BATCH_ROLLOUTS; k++) {
        const r = batchRefs[k];
        const off = batchOffs[k];
        const n = r.n;
        let meanP = 0;
        const meanY = r.posCount / n;
        for (let i = 0; i < n; i++) {
            const logit = Math.max(-18, Math.min(18, predView[(off + i) * 2]));
            meanP += 1.0 / (1.0 + Math.exp(-logit));
        }
        meanP /= n;
        const calCoeff = 12.0 * (meanP - meanY);
        const wCell = invK / n;
        let rLoss = 0;
        for (let i = 0; i < n; i++) {
            const idx2 = (off + i) * 2;
            const logit = Math.max(-18, Math.min(18, predView[idx2 + 0]));
            const p = 1.0 / (1.0 + Math.exp(-logit));
            const y = r.label[i];
            rLoss += -(y * Math.log(p + 1e-7) + (1 - y) * Math.log(1 - p + 1e-7));
            dYView[idx2 + 0] = ((p - y) + calCoeff * p * (1 - p)) * wCell;

            const dp = predView[idx2 + 1] - r.logDisp[i];
            rLoss += 0.8 * dp * dp;
            dYView[idx2 + 1] = 1.6 * dp * wCell;
        }
        batchLoss += (rLoss / n + 6.0 * (meanP - meanY) * (meanP - meanY)) * invK;
    }
    emaLoss = emaLoss === 0 ? batchLoss : emaLoss * 0.94 + batchLoss * 0.06;

    dYT.upload(dYView);
    predictor.model.backward(dYT);
    const lr = cosineLr(step, STEPS, 2.4e-3, 2e-5, 100);
    predictor.model.stepAdam(lr, step);

    if (step % 400 === 0 || step === STEPS) {
        console.log(`[train] step ${step}/${STEPS} lr=${lr.toExponential(2)} loss=${emaLoss.toFixed(4)} (${((Date.now() - tTrain) / 1000).toFixed(1)} s)`);
    }
}
g.sync();

const outPath = `${bro.resolvePath('models').replace(/\\/g, '/')}/fracture_organ.safetensors`;
predictor.save(outPath);
console.log(`[fracture-v3] saved fracture_organ.safetensors (${predictor.model.paramCount()} params)`);
xrayEvaluate('post-weld-calibrated');
