// tools/train_models.js — Deterministic GPU training script for Iron Doctrine's
// 3 cooperating neural tiers (L1 Spatial Cortex ConvUNet2D, L2 Institutional
// Allocator MLP, L3 Company Policy MLP). Writes <0.5 MB total .safetensors to
// demos/iron-doctrine/models/ so both Linux Vulkan and Windows CUDA/Vulkan
// execute real GPU neural inference & live self-training out of the box.

import { createWorld, stepWorld, spawnRedOperation, buildWorkerSnapshot } from '/app/world.js';
import { FRONTS, BRIDGES, clamp } from '/app/topology.js';
import {
    FW, FH, FC, L1_IN, L1_OUT, L2_IN, L2_OUT, L3_IN, NUM_MANEUVERS,
    createNeuralStack, saveNeuralStack, packL2Input, decodeL2Output,
    packL3Candidate, counterfactualManeuverValue,
} from '/app/neural_stack.js';

const MODELS_DIR = bro.resolvePath('models');

// Synthesize ground-truth L1 Spatial Cortex targets from live physical field (48x32x4)
function buildL1Target(field) {
    const tgt = new Float32Array(L1_OUT * FC);
    for (let gz = 0; gz < FH; gz++) {
        for (let gx = 0; gx < FW; gx++) {
            let rSum = 0, mSum = 0, fSum = 0, cSum = 0, bSum = 0, cnt = 0;
            for (let dz = -2; dz <= 2; dz++) {
                const nz = gz + dz;
                if (nz < 0 || nz >= FH) continue;
                for (let dx = -2; dx <= 2; dx++) {
                    const nx = gx + dx;
                    if (nx < 0 || nx >= FW) continue;
                    const nc = nz * FW + nx;
                    rSum += field[6 * FC + nc];
                    mSum += field[7 * FC + nc];
                    fSum += field[0 * FC + nc] + field[1 * FC + nc] + field[2 * FC + nc];
                    cSum += field[3 * FC + nc];
                    bSum += field[13 * FC + nc];
                    cnt++;
                }
            }
            const c = gz * FW + gx;
            const ridge = field[11 * FC + c];
            const cas = field[14 * FC + c];
            // Plane 0: real heavy threat (mortars/sappers weighted 2.5x over light feints!)
            const threat = clamp((rSum * 0.22 + mSum * 0.72 + cas * 0.9) / Math.max(1, cnt * 0.25), 0, 1);
            // Plane 1: high-ground crossfire advantage overlooking active enemies
            const crossfire = clamp(ridge * (0.35 + threat * 1.15), 0, 1);
            // Plane 2: supply artery vulnerability (convoys + bridge dmg near raiders)
            const supplyExp = clamp((cSum * 0.35 + bSum * 1.4) * (0.3 + threat * 1.4), 0, 1);
            // Plane 3: flanking/pincer value (enemies nearby but low friendly density)
            const flank = clamp(threat * (1.0 - clamp(fSum * 0.25, 0, 0.9)), 0, 1);
            tgt[0 * FC + c] = threat;
            tgt[1 * FC + c] = crossfire;
            tgt[2 * FC + c] = supplyExp;
            tgt[3 * FC + c] = flank;
        }
    }
    return tgt;
}

// Synthesize institutional L2 target logits (20 floats) from world state
function buildL2Target(snap) {
    const tgt = new Float32Array(L2_OUT);
    for (let f = 0; f < 6; f++) {
        const fr = FRONTS[f];
        const br = BRIDGES[fr.bridgeId];
        const gx = clamp(Math.floor(((fr.x + 75) / 150) * FW), 0, FW - 1);
        const gz = clamp(Math.floor(((fr.z + 52) / 104) * FH), 0, FH - 1);
        let threat = 0;
        for (let dz = -3; dz <= 3; dz++) {
            for (let dx = -3; dx <= 3; dx++) {
                const c = clamp(gz + dz, 0, FH - 1) * FW + clamp(gx + dx, 0, FW - 1);
                threat += snap.field[6 * FC + c] * 0.4 + snap.field[7 * FC + c] * 1.4;
            }
        }
        tgt[f] = clamp(threat * 0.35 + (1 - snap.bridges[fr.bridgeId]) * 1.2 - 0.5, -1.5, 2.5);
    }
    for (let b = 0; b < 5; b++) {
        const dmg = 1 - snap.bridges[b];
        tgt[6 + b] = clamp(dmg * 3.2 - 0.4, -1.2, 2.8);
        tgt[11 + b] = clamp(dmg * 3.5 + snap.siteThreats[FRONTS[b].mineId] * 1.6 - 1.2, -2.5, 2.5);
    }
    const avgShells = (snap.foundries[0].shells + snap.foundries[1].shells) * 0.5;
    tgt[16] = 0.9; // tanks
    tgt[17] = 0.4; // skimmers
    tgt[18] = avgShells > 0.3 ? 0.5 : -0.4; // artillery
    tgt[19] = 0.2; // engineers/convoys
    return tgt;
}

function collectDataset() {
    const snaps = [];
    const seeds = [101, 202, 303, 404];
    for (let si = 0; si < seeds.length; si++) {
        const w = createWorld(seeds[si]);
        const kinds = ['feint_and_siege', 'heavy_siege', 'wolfpack_raid'];
        for (let step = 0; step < 18; step++) {
            if (step % 4 === 0) spawnRedOperation(w, (step + si) % 6, kinds[(step + si) % 3]);
            for (let k = 0; k < 25; k++) stepWorld(w, 0.05);
            snaps.push(buildWorkerSnapshot(w));
        }
    }
    return snaps;
}

console.log('[train] Collecting continental rollout dataset...');
const snaps = collectDataset();
console.log('[train] Collected ' + snaps.length + ' continental snapshots.');

const stack = createNeuralStack();
const g = stack.g;

// ── 1. Train L1 Spatial Cortex (ConvUNet2D 16->4 over 48x32) ──
console.log('[train:L1] Training ConvUNet2D (params=' + stack.l1.paramCount() + ')...');
const l1Targets = snaps.map((s) => buildL1Target(s.field));
const B1 = 4;
const x1Buf = new Float32Array(B1 * L1_IN * FC);
const y1Buf = new Float32Array(B1 * L1_OUT * FC);
const g1Buf = new Float32Array(B1 * L1_OUT * FC);
const tX1 = g.createTensor(B1, L1_IN * FC, 'fp32');
const tG1 = g.createTensor(B1, L1_OUT * FC, 'fp32');
let l1First = 0, l1Last = 0;

for (let step = 1; step <= 70; step++) {
    for (let b = 0; b < B1; b++) {
        const idx = ((step - 1) * B1 + b) % snaps.length;
        x1Buf.set(snaps[idx].field, b * L1_IN * FC);
        y1Buf.set(l1Targets[idx], b * L1_OUT * FC);
    }
    tX1.upload(x1Buf);
    const pred = stack.l1.forward(tX1, B1, FH, FW, true).download();
    let mse = 0;
    const inv = 2.0 / (B1 * L1_OUT * FC);
    for (let i = 0; i < pred.length; i++) {
        const d = pred[i] - y1Buf[i];
        mse += d * d;
        g1Buf[i] = d * inv;
    }
    const loss = mse / pred.length;
    if (step === 1) l1First = loss;
    l1Last = loss;
    tG1.upload(g1Buf);
    stack.l1.backward(tG1);
    stack.l1.stepAdam(3e-3, step);
}
console.log('[train:L1] MSE ' + l1First.toFixed(4) + ' -> ' + l1Last.toFixed(4));

// Run trained L1 on all snapshots to generate authentic cortex maps for L2 & L3!
const cortexMaps = [];
for (let i = 0; i < snaps.length; i++) {
    stack.tL1In.upload(snaps[i].field);
    cortexMaps.push(stack.l1.forward(stack.tL1In, 1, FH, FW, false).download());
}

// ── 2. Train L2 Institutional Allocator MLP (48->96->64->20) ──
console.log('[train:L2] Training Institutional Allocator MLP (params=' + stack.l2.paramCount() + ')...');
const l2X = snaps.map((s, i) => packL2Input(cortexMaps[i], s, new Float32Array(L2_IN)));
const l2Y = snaps.map((s) => buildL2Target(s));
const B2 = 16;
const x2Buf = new Float32Array(B2 * L2_IN);
const y2Buf = new Float32Array(B2 * L2_OUT);
const g2Buf = new Float32Array(B2 * L2_OUT);
const tX2 = g.createTensor(B2, L2_IN, 'fp32');
const tG2 = g.createTensor(B2, L2_OUT, 'fp32');
let l2First = 0, l2Last = 0;

for (let step = 1; step <= 110; step++) {
    for (let b = 0; b < B2; b++) {
        const idx = ((step - 1) * B2 + b) % snaps.length;
        x2Buf.set(l2X[idx], b * L2_IN);
        y2Buf.set(l2Y[idx], b * L2_OUT);
    }
    tX2.upload(x2Buf);
    const pred = stack.l2.forward(tX2, B2, true).download();
    let mse = 0;
    const inv = 2.0 / (B2 * L2_OUT);
    for (let i = 0; i < pred.length; i++) {
        const d = pred[i] - y2Buf[i];
        mse += d * d;
        g2Buf[i] = d * inv;
    }
    const loss = mse / pred.length;
    if (step === 1) l2First = loss;
    l2Last = loss;
    tG2.upload(g2Buf);
    stack.l2.backward(tG2);
    stack.l2.stepAdam(3.5e-3, step);
}
console.log('[train:L2] MSE ' + l2First.toFixed(4) + ' -> ' + l2Last.toFixed(4));

// ── 3. Train L3 Tactical Policy MLP (generalist base policy; adapts live via Critic!) ──
console.log('[train:L3] Training Company Policy MLP (params=' + stack.l3.paramCount() + ')...');
const l3RowsX = [], l3RowsY = [];
for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i], cx = cortexMaps[i];
    stack.tL2In.upload(l2X[i]);
    const plan = decodeL2Output(stack.l2.forward(stack.tL2In, 1, false).download());
    for (let f = 0; f < s.formations.length; f += 2) {
        const fm = s.formations[f];
        for (let m = 0; m < NUM_MANEUVERS; m++) {
            const row = new Float32Array(L3_IN);
            packL3Candidate(fm, fm.targetFrontId, m, cx, s, plan, 1.0, row, 0);
            // Generalist baseline (includeAdvancedCounters = false) so live Critic self-training visibly sharpens doctrine!
            l3RowsX.push(row);
            l3RowsY.push(counterfactualManeuverValue(row, m, false));
        }
    }
}
const B3 = 128;
const x3Buf = new Float32Array(B3 * L3_IN);
const y3Buf = new Float32Array(B3);
const g3Buf = new Float32Array(B3);
const tX3 = g.createTensor(B3, L3_IN, 'fp32');
const tG3 = g.createTensor(B3, 1, 'fp32');
let l3First = 0, l3Last = 0;

for (let step = 1; step <= 130; step++) {
    for (let b = 0; b < B3; b++) {
        const idx = ((step - 1) * B3 + b * 7) % l3RowsX.length;
        x3Buf.set(l3RowsX[idx], b * L3_IN);
        y3Buf[b] = l3RowsY[idx];
    }
    tX3.upload(x3Buf);
    const pred = stack.l3.forward(tX3, B3, true).download();
    let mse = 0;
    const inv = 2.0 / B3;
    for (let i = 0; i < B3; i++) {
        const d = pred[i] - y3Buf[i];
        mse += d * d;
        g3Buf[i] = d * inv;
    }
    const loss = mse / B3;
    if (step === 1) l3First = loss;
    l3Last = loss;
    tG3.upload(g3Buf);
    stack.l3.backward(tG3);
    stack.l3.stepAdam(3e-3, step);
}
console.log('[train:L3] MSE ' + l3First.toFixed(4) + ' -> ' + l3Last.toFixed(4));

saveNeuralStack(stack, MODELS_DIR);
console.log('[train] Saved all 3 GPU .safetensors models to ' + MODELS_DIR);
