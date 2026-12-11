// neural_stack.js — 3-Level Cooperating GPU Neural Architecture over bro.tensor:
//   L1 Spatial Cortex      (ConvUNet2D 16->4 over 48x32 continental grid)
//   L2 Institutional Alloc (MLP 48->96->64->20 + exact conservation simplex)
//   L3 Tactical Policy     (MLP 32->96->64->1 batched across 26x8 = 208 moves
//                           + Autonomous Outcome Critic + live GPU Adam training)

import { ensureTensorReady, ConvUNet2D, MLP, loadModelSafetensors, saveModelSafetensors } from '/lib/bro-nn.js';
import { HALF_W, HALF_H, FRONTS, BRIDGES, SITES, clamp } from '/app/topology.js';
import { ROLE, MANEUVER, NUM_FORMATIONS } from '/app/world.js';

export const FW = 48;
export const FH = 32;
export const FC = FW * FH;
export const L1_IN = 16;
export const L1_OUT = 4;
export const L2_IN = 48;
export const L2_OUT = 20;
export const L3_IN = 32;
export const NUM_MANEUVERS = 8;

export function createNeuralStack() {
    const g = ensureTensorReady();
    const l1 = new ConvUNet2D(L1_IN, L1_OUT, { base: 12, levels: 2, seed: 101 });
    const l2 = new MLP([L2_IN, 96, 64, L2_OUT], { act: 'silu', outAct: 'none', seed: 202 });
    const l3 = new MLP([L3_IN, 96, 64, 1], { act: 'silu', outAct: 'tanh', seed: 303 });

    return {
        g,
        l1,
        l2,
        l3,
        // Pre-allocated GPU tensors for zero-alloc inference
        tL1In: g.createTensor(1, L1_IN * FC, 'fp32'),
        tL2In: g.createTensor(1, L2_IN, 'fp32'),
        tL3In: g.createTensor(NUM_FORMATIONS * NUM_MANEUVERS, L3_IN, 'fp32'),
        // Pre-allocated host staging buffers
        hL2In: new Float32Array(L2_IN),
        hL3In: new Float32Array(NUM_FORMATIONS * NUM_MANEUVERS * L3_IN),
        // Online GPU plasticity replay ring buffer & Adam step counter
        replayX: [],
        replayY: [],
        adamStep: 0,
        adaptations: 0,
        lastAdaptLoss: 0,
        loaded: false,
    };
}

export function saveNeuralStack(stack, modelsDir) {
    const dir = modelsDir.replace(/\/+$/, '');
    saveModelSafetensors(dir + '/l1_spatial_cortex.safetensors', stack.l1, 'l1');
    saveModelSafetensors(dir + '/l2_institution_alloc.safetensors', stack.l2, 'l2');
    saveModelSafetensors(dir + '/l3_company_policy.safetensors', stack.l3, 'l3');
}

export function loadNeuralStack(stack, modelsDir) {
    const dir = modelsDir.replace(/\/+$/, '');
    loadModelSafetensors(dir + '/l1_spatial_cortex.safetensors', stack.l1, 'l1');
    loadModelSafetensors(dir + '/l2_institution_alloc.safetensors', stack.l2, 'l2');
    loadModelSafetensors(dir + '/l3_company_policy.safetensors', stack.l3, 'l3');
    stack.loaded = true;
    return true;
}

function worldToGrid(wx, wz) {
    const gx = clamp(Math.floor(((wx + HALF_W) / (HALF_W * 2)) * FW), 0, FW - 1);
    const gz = clamp(Math.floor(((wz + HALF_H) / (HALF_H * 2)) * FH), 0, FH - 1);
    return [gx, gz];
}

function sampleCortexPatch(cortex, wx, wz, radius = 2) {
    const [cx, cz] = worldToGrid(wx, wz);
    let p0 = 0, p1 = 0, p2 = 0, p3 = 0, cnt = 0;
    for (let dz = -radius; dz <= radius; dz++) {
        const gz = cz + dz;
        if (gz < 0 || gz >= FH) continue;
        for (let dx = -radius; dx <= radius; dx++) {
            const gx = cx + dx;
            if (gx < 0 || gx >= FW) continue;
            const c = gz * FW + gx;
            p0 += cortex[0 * FC + c];
            p1 += cortex[1 * FC + c];
            p2 += cortex[2 * FC + c];
            p3 += cortex[3 * FC + c];
            cnt++;
        }
    }
    const inv = 1 / Math.max(1, cnt);
    return [p0 * inv, p1 * inv, p2 * inv, p3 * inv];
}

function sampleFieldEnemy(field, wx, wz, radius = 3) {
    const [cx, cz] = worldToGrid(wx, wz);
    let raiders = 0, mortars = 0, convoys = 0;
    for (let dz = -radius; dz <= radius; dz++) {
        const gz = cz + dz;
        if (gz < 0 || gz >= FH) continue;
        for (let dx = -radius; dx <= radius; dx++) {
            const gx = cx + dx;
            if (gx < 0 || gx >= FW) continue;
            const c = gz * FW + gx;
            raiders += field[6 * FC + c];
            mortars += field[7 * FC + c];
            convoys += field[3 * FC + c];
        }
    }
    return [clamp(raiders * 0.18, 0, 1.5), clamp(mortars * 0.25, 0, 1.5), clamp(convoys * 0.14, 0, 1.5)];
}

function softmaxSlice(arr, start, len, temp = 1.0) {
    let mx = -1e9;
    const t = Math.max(0.05, temp);
    for (let i = 0; i < len; i++) {
        const v = arr[start + i] / t;
        if (v > mx) mx = v;
    }
    const out = new Float32Array(len);
    let sum = 0;
    for (let i = 0; i < len; i++) {
        const e = Math.exp(clamp(arr[start + i] / t - mx, -18, 18));
        out[i] = e;
        sum += e;
    }
    const inv = 1 / Math.max(1e-6, sum);
    for (let i = 0; i < len; i++) out[i] *= inv;
    return out;
}

function sigmoid(x) {
    return 1 / (1 + Math.exp(-clamp(x, -16, 16)));
}

// Pack 48-float Level 2 Institutional Allocator input from L1 Spatial Cortex + world economy
export function packL2Input(cortex, snap, out) {
    out.fill(0);
    let o = 0;
    for (let f = 0; f < 6; f++) {
        const fr = FRONTS[f];
        const cp = sampleCortexPatch(cortex, fr.x, fr.z, 3);
        const en = sampleFieldEnemy(snap.field, fr.x, fr.z, 4);
        out[o++] = cp[0];
        out[o++] = cp[1];
        out[o++] = cp[2];
        out[o++] = cp[3];
        out[o++] = en[0];
        out[o++] = en[1];
    }
    for (let b = 0; b < 5; b++) out[o++] = snap.bridges[b] ?? 1.0;
    out[o++] = snap.foundries[0].iron;
    out[o++] = snap.foundries[0].fuel;
    out[o++] = snap.foundries[0].shells;
    out[o++] = snap.foundries[1].iron;
    out[o++] = snap.foundries[1].fuel;
    out[o++] = snap.foundries[1].shells;
    out[o++] = clamp(snap.formations.length / 26, 0, 1);
    return out;
}

export function decodeL2Output(raw20) {
    const frontQuotas = Array.from(softmaxSlice(raw20, 0, 6, 0.85));
    const bridgeRepairPrio = Array.from(softmaxSlice(raw20, 6, 5, 0.85));
    const bridgeRisks = [];
    for (let i = 0; i < 5; i++) bridgeRisks.push(sigmoid(raw20[11 + i]));
    const buildMix = Array.from(softmaxSlice(raw20, 16, 4, 1.0));
    return { frontQuotas, bridgeRepairPrio, bridgeRisks, buildMix };
}

function maneuverDest(frontId, maneuver) {
    const fr = FRONTS[frontId];
    const br = BRIDGES[fr.bridgeId];
    const ridge = SITES[fr.ridgeId];
    const depot = SITES[fr.depotId];
    const mine = SITES[fr.mineId];
    const inwardX = br.x < 0 ? 5.2 : -5.2;
    switch (maneuver) {
        case MANEUVER.RIDGE_LURE:      return [ridge.x, ridge.z, 1];
        case MANEUVER.PINCER_LEFT:     return [br.x - inwardX * 0.4, br.z - 10.5, 0];
        case MANEUVER.PINCER_RIGHT:    return [br.x - inwardX * 0.4, br.z + 10.5, 0];
        case MANEUVER.ESCORT_ARTERY:   return [(depot.x + mine.x) * 0.5, (depot.z + mine.z) * 0.5, 0];
        case MANEUVER.COUNTER_BATTERY: return [ridge.x + inwardX * 0.45, ridge.z, 1];
        case MANEUVER.HIGHWAY_SPRINT:  return [depot.x, depot.z, 0];
        case MANEUVER.BASIN_SCREEN:    return [mine.x + (mine.x < 0 ? 5.5 : -5.5), mine.z, 0];
        default:                       return [br.x + inwardX * 0.45, br.z, 0];
    }
}

// Pack 32-float Level 3 Tactical Policy candidate feature vector
export function packL3Candidate(fm, targetFrontId, maneuver, cortex, snap, l2Plan, frontLoadRatio, out, off) {
    for (let i = 0; i < L3_IN; i++) out[off + i] = 0;
    out[off + maneuver] = 1.0; // 0..7 maneuver one-hot
    out[off + 8 + clamp(fm.role, 0, 2)] = 1.0; // 8..10 role one-hot
    const [dx, dz, isHigh] = maneuverDest(targetFrontId, maneuver);
    const distNorm = clamp(Math.hypot(dx - fm.cx, dz - fm.cz) / 70, 0, 1.5);
    out[off + 11] = clamp(fm.aliveCount / Math.max(1, fm.maxSize), 0, 1);
    out[off + 12] = clamp(fm.avgHp, 0, 1);
    out[off + 13] = clamp(fm.avgAmmo, 0, 1);
    out[off + 14] = distNorm;

    const curC = sampleCortexPatch(cortex, fm.cx, fm.cz, 2);
    const dstC = sampleCortexPatch(cortex, dx, dz, 2);
    out[off + 15] = curC[0]; out[off + 16] = curC[1]; out[off + 17] = curC[2]; out[off + 18] = curC[3];
    out[off + 19] = dstC[0]; out[off + 20] = dstC[1]; out[off + 21] = dstC[2]; out[off + 22] = dstC[3];

    const fr = FRONTS[targetFrontId];
    const br = BRIDGES[fr.bridgeId];
    const en = sampleFieldEnemy(snap.field, br.x, br.z, 4);
    out[off + 23] = en[0]; // local raider pressure
    out[off + 24] = en[1]; // local mortar/sapper pressure
    out[off + 25] = en[2]; // local convoy traffic density
    out[off + 26] = 1.0 - (snap.bridges[fr.bridgeId] ?? 1.0); // bridge damage

    out[off + 27] = l2Plan.frontQuotas[targetFrontId] || 0.16;
    out[off + 28] = frontLoadRatio;
    out[off + 29] = l2Plan.bridgeRisks[fr.bridgeId] || 0;
    out[off + 30] = (snap.foundries[0].shells + snap.foundries[1].shells) * 0.5;
    out[off + 31] = isHigh;
}

// Compute true counterfactual tactical payoff of a maneuver given local battlefield physics
export function counterfactualManeuverValue(feat32, maneuver, includeAdvancedCounters = true) {
    const isTank = feat32[8], isSkimmer = feat32[9], isArty = feat32[10];
    const hp = feat32[12], ammo = feat32[13], dist = feat32[14];
    const dstThreat = feat32[19], dstCrossfire = feat32[20], dstSupplyExp = feat32[21], dstFlank = feat32[22];
    const raiders = feat32[23], mortars = feat32[24], convoys = feat32[25], brDmg = feat32[26];
    const brRisk = feat32[29];

    let v = -0.18 * dist;
    if (ammo < 0.25 && maneuver === MANEUVER.HIGHWAY_SPRINT) v += 0.65;

    if (maneuver === MANEUVER.HOLD_CROSSING) {
        v += 0.35 * isTank + 0.22 * raiders - 0.15 * isArty;
        if (includeAdvancedCounters) {
            // Mortars severely punish holding exposed bridge choke!
            v -= 1.25 * mortars + 0.45 * brDmg;
        }
    } else if (maneuver === MANEUVER.RIDGE_LURE) {
        v += 0.28 * dstCrossfire + 0.20 * isTank;
        if (includeAdvancedCounters) {
            // High-ground crescent crushes mortar+raider bridge pushes!
            v += 1.15 * mortars + 0.45 * raiders * (mortars > 0.18 ? 1 : 0.2) + 0.30 * (1 - hp);
        }
    } else if (maneuver === MANEUVER.COUNTER_BATTERY) {
        v += 0.72 * isArty + 0.35 * dstCrossfire + 0.45 * mortars * isArty - 0.25 * isSkimmer;
    } else if (maneuver === MANEUVER.ESCORT_ARTERY) {
        v += 0.25 * isSkimmer + 0.20 * convoys;
        if (includeAdvancedCounters) {
            v += 0.95 * dstSupplyExp + 0.65 * convoys * (raiders + brRisk);
        }
    } else if (maneuver === MANEUVER.PINCER_LEFT || maneuver === MANEUVER.PINCER_RIGHT) {
        v += 0.32 * isTank + 0.42 * isSkimmer + 0.55 * dstFlank + 0.28 * raiders - 0.30 * isArty;
        if (includeAdvancedCounters) v += 0.35 * mortars * isSkimmer;
    } else if (maneuver === MANEUVER.BASIN_SCREEN) {
        v += 0.35 * dstSupplyExp + 0.35 * (isSkimmer + isTank * 0.6) * raiders;
    } else if (maneuver === MANEUVER.HIGHWAY_SPRINT) {
        v += 0.30 * (dist > 0.45 ? 1 : -0.3) - 0.35 * dstThreat;
    }
    return clamp(Math.tanh(v), -0.95, 0.95);
}

// Run all 3 GPU neural tiers in sequence (L1 ConvUNet2D -> L2 Allocator MLP -> L3 208-Candidate Policy MLP)
export function runThreeTierInference(stack, snap) {
    const t0 = performance.now();

    // Level 1: Spatial Cortex ConvUNet2D (48x32, 16 -> 4)
    stack.tL1In.upload(snap.field);
    const tL1Out = stack.l1.forward(stack.tL1In, 1, FH, FW, false);
    const cortex = tL1Out.download();
    const msL1 = performance.now() - t0;

    // Level 2: Institutional Allocator MLP (48 -> 20 + conservation projection)
    const t1 = performance.now();
    packL2Input(cortex, snap, stack.hL2In);
    stack.tL2In.upload(stack.hL2In);
    const tL2Out = stack.l2.forward(stack.tL2In, 1, false);
    const l2Plan = decodeL2Output(tL2Out.download());
    const msL2 = performance.now() - t1;

    // Assign each of the 26 formations to a regional front respecting L2's conserved force quotas!
    const t2 = performance.now();
    const frontTargets = new Int8Array(NUM_FORMATIONS);
    const frontCounts = new Int32Array(6);
    const desired = l2Plan.frontQuotas.map((q) => Math.max(2, Math.round(q * NUM_FORMATIONS)));

    // Sort fronts by strongest need; assign nearest available formations to match L2 quotas
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        const fm = snap.formations[f];
        let bestFr = fm.targetFrontId, bestScore = -1e9;
        for (let frId = 0; frId < 6; frId++) {
            const need = desired[frId] - frontCounts[frId];
            const d = Math.hypot(FRONTS[frId].x - fm.cx, FRONTS[frId].z - fm.cz);
            const sc = need * 18 - d * 0.25 + (frId === fm.targetFrontId ? 5.0 : 0);
            if (sc > bestScore) { bestScore = sc; bestFr = frId; }
        }
        frontTargets[f] = bestFr;
        frontCounts[bestFr]++;
    }

    // Level 3: Batched 26 x 8 = 208 Tactical Policy Evaluation in 1 GPU forward pass!
    const buf = stack.hL3In;
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        const fm = snap.formations[f];
        const frId = frontTargets[f];
        const loadRatio = clamp(frontCounts[frId] / Math.max(1, desired[frId]), 0, 2);
        for (let m = 0; m < NUM_MANEUVERS; m++) {
            packL3Candidate(fm, frId, m, cortex, snap, l2Plan, loadRatio, buf, (f * NUM_MANEUVERS + m) * L3_IN);
        }
    }
    stack.tL3In.upload(buf);
    const tL3Out = stack.l3.forward(stack.tL3In, NUM_FORMATIONS * NUM_MANEUVERS, false);
    const vals = tL3Out.download();
    const msL3 = performance.now() - t2;

    const companyOrders = [];
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        let bestM = 0, bestV = -1e9;
        for (let m = 0; m < NUM_MANEUVERS; m++) {
            const v = vals[f * NUM_MANEUVERS + m];
            if (v > bestV) { bestV = v; bestM = m; }
        }
        const featCopy = new Float32Array(L3_IN);
        const off = (f * NUM_MANEUVERS + bestM) * L3_IN;
        for (let k = 0; k < L3_IN; k++) featCopy[k] = buf[off + k];
        companyOrders.push({ frontId: frontTargets[f], maneuver: bestM, value: bestV, features: featCopy });
    }

    return { cortex, l2Plan, companyOrders, timings: { l1: msL1, l2: msL2, l3: msL3 } };
}

// Autonomous Outcome Critic + Live Online GPU Adam Backpropagation on L3!
export function runAutonomousCriticAndAdapt(stack, snap) {
    let added = 0;
    for (let f = 0; f < snap.formations.length; f++) {
        const fm = snap.formations[f];
        if (!fm.lastFeatures) continue;
        // Detect poor tactical exchange (e.g. mortar bridge trap or unescorted convoy ambush)
        const pain = fm.dmgTaken * 1.45 + fm.convoyLostNear * 55;
        if (pain > fm.dmgDealt + 14) {
            for (let m = 0; m < NUM_MANEUVERS; m++) {
                const xRow = new Float32Array(fm.lastFeatures);
                for (let k = 0; k < NUM_MANEUVERS; k++) xRow[k] = k === m ? 1.0 : 0.0;
                const yVal = counterfactualManeuverValue(xRow, m, true);
                stack.replayX.push(xRow);
                stack.replayY.push(yVal);
                if (stack.replayX.length > 256) {
                    stack.replayX.shift();
                    stack.replayY.shift();
                }
            }
            added++;
        }
    }
    if (added === 0 || stack.replayX.length < 16) {
        return { adapted: false, added, loss: stack.lastAdaptLoss };
    }

    const B = Math.min(64, stack.replayX.length);
    const g = stack.g;
    const xFlat = new Float32Array(B * L3_IN);
    const yFlat = new Float32Array(B);
    const gradFlat = new Float32Array(B);
    const tX = g.createTensor(B, L3_IN, 'fp32');
    const tGrad = g.createTensor(B, 1, 'fp32');

    let lastLoss = 0;
    const steps = 10;
    for (let s = 0; s < steps; s++) {
        const base = (stack.replayX.length - B + s * 7) % stack.replayX.length;
        for (let b = 0; b < B; b++) {
            const idx = (base + b) % stack.replayX.length;
            xFlat.set(stack.replayX[idx], b * L3_IN);
            yFlat[b] = stack.replayY[idx];
        }
        tX.upload(xFlat);
        const pred = stack.l3.forward(tX, B, true).download();
        let mse = 0;
        const invB = 2.0 / B;
        for (let b = 0; b < B; b++) {
            const diff = pred[b] - yFlat[b];
            mse += diff * diff;
            gradFlat[b] = diff * invB;
        }
        lastLoss = mse / B;
        tGrad.upload(gradFlat);
        stack.l3.backward(tGrad);
        stack.adamStep++;
        stack.l3.stepAdam(2.2e-3, stack.adamStep);
    }

    stack.adaptations++;
    stack.lastAdaptLoss = lastLoss;
    return { adapted: true, added, adaptations: stack.adaptations, loss: lastLoss };
}
