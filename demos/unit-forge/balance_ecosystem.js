// balance_ecosystem.js — Real GPU neural pairwise win-rate surrogate (bro-nn.js MLP over bro.tensor),
// analytical baselines (Naive Point-Buy & DPS*EHP heuristic), and bounded active governor solver.

import { MLP, saveModelSafetensors, loadModelSafetensors, ensureTensorReady } from '/lib/bro-nn.js';
import { findWeights, weightPath } from '/lib/kit/weights.js';
import {
    ATTR_KEYS, ATTR_BUDGET, ENUM_IDS, ANCHOR_ROSTER,
    CHASSIS, LOCOMOTION, PRIMARY_WEAPONS,
} from './parts_catalog.js';
import {
    auditAndRepairMachine, compileMachine, encodeMachineFeatures, MACHINE_FEATURE_DIM,
} from './machine_compile.js';
import { runDuel1v1 } from './arena_sim.js';

export const SURROGATE_REL_PATH = 'brolm/weights/unit_forge_slivers/surrogate_mlp.safetensors';
export const PAIR_INPUT_DIM = MACHINE_FEATURE_DIM * 3; // [featA, featB, featA - featB] = 144
export const ALPHA_MIN = 0.65;
export const ALPHA_MAX = 1.45;

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function sigmoid(x) {
    if (x > 16) return 1 - 1e-7;
    if (x < -16) return 1e-7;
    return 1 / (1 + Math.exp(-x));
}

function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

// =============================================================================
// Analytical Baselines for Experiment 2 Comparison
// =============================================================================
export function naivePointBuyScore(spec) {
    let sum = 0;
    for (const k of ATTR_KEYS) sum += (spec.attrs[k] || 0);
    return sum / ATTR_BUDGET;
}

export function heuristicDpsEhpScore(spec, alpha = 1.0) {
    const comp = compileMachine(spec, alpha);
    const c = comp.cfg;
    const dps = (c.weaponDmg / Math.max(0.2, c.weaponCd)) * (1 + 0.5 * c.critChance) +
        (c.s0Power / Math.max(0.5, c.s0Cd) + c.s1Power / Math.max(0.5, c.s1Cd) + c.s2Power / Math.max(0.5, c.s2Cd)) * 0.28;
    const avgRes = 0.5 * (c.armor + c.ward);
    const ehp = c.maxHp * (1 + avgRes / 100);
    return Math.sqrt(Math.max(1, dps * ehp)) / 300;
}

// =============================================================================
// Diverse 160-Machine Training Population Generator
// =============================================================================
export function generateTrainingPopulation(count = 160, seed = 777) {
    const rng = makeRng(seed);
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    const pop = [];

    for (let i = 0; i < count; i++) {
        // Mix 50% mutated anchor hybrids + 50% fully random compositional machines
        let raw;
        if (i < count / 2) {
            const base = JSON.parse(JSON.stringify(ANCHOR_ROSTER[i % ANCHOR_ROSTER.length]));
            if (rng() < 0.65) base.chassis = pick(ENUM_IDS.chassis);
            if (rng() < 0.55) base.locomotion = pick(ENUM_IDS.locomotion);
            if (rng() < 0.55) base.core = pick(ENUM_IDS.core);
            if (rng() < 0.50) base.weapon = pick(ENUM_IDS.weapon);
            if (rng() < 0.60) base.secondary = pick(ENUM_IDS.secondary);
            if (rng() < 0.45) base.doctrine = pick(ENUM_IDS.doctrine);
            for (let s = 0; s < 3; s++) {
                if (rng() < 0.45) base.slots[s].effector = pick(ENUM_IDS.effector);
                if (rng() < 0.40) base.slots[s].carrier = pick(ENUM_IDS.carrier);
                if (rng() < 0.35) base.slots[s].gate = pick(ENUM_IDS.gate);
            }
            // Perturb attrs
            const k1 = pick(ATTR_KEYS);
            const k2 = pick(ATTR_KEYS);
            if (base.attrs[k1] >= 2 && base.attrs[k2] <= 10) {
                base.attrs[k1] -= 2;
                base.attrs[k2] += 2;
            }
            raw = base;
        } else {
            const attrs = { might: 0, alacrity: 0, fortitude: 0, focus: 0, entropy: 0 };
            for (let p = 0; p < ATTR_BUDGET; p++) {
                const k = pick(ATTR_KEYS);
                if (attrs[k] < 12) attrs[k]++;
                else p--;
            }
            const weapon = pick(ENUM_IDS.weapon);
            const tag = PRIMARY_WEAPONS[weapon].tagApplied || 'mark';
            raw = {
                chassis: pick(ENUM_IDS.chassis),
                locomotion: pick(ENUM_IDS.locomotion),
                core: pick(ENUM_IDS.core),
                weapon,
                secondary: pick(ENUM_IDS.secondary),
                doctrine: pick(ENUM_IDS.doctrine),
                attrs,
                slots: [
                    { trigger: pick(ENUM_IDS.trigger), carrier: pick(ENUM_IDS.carrier), gate: pick(ENUM_IDS.gate), effector: pick(ENUM_IDS.effector), tag },
                    { trigger: pick(ENUM_IDS.trigger), carrier: pick(ENUM_IDS.carrier), gate: pick(ENUM_IDS.gate), effector: pick(ENUM_IDS.effector), tag },
                    { trigger: pick(ENUM_IDS.trigger), carrier: pick(ENUM_IDS.carrier), gate: pick(ENUM_IDS.gate), effector: pick(ENUM_IDS.effector), tag },
                ],
            };
        }

        const aud = auditAndRepairMachine(raw, `train_${i}`);
        // Vary alpha across [0.65, 1.45] so the surrogate learns nonlinear alpha sensitivity!
        const alpha = i < 40 ? 1.0 : (ALPHA_MIN + rng() * (ALPHA_MAX - ALPHA_MIN));
        pop.push({
            id: `train_${i}`,
            spec: aud.repairedSpec,
            alpha,
            compiled: compileMachine(aud.repairedSpec, alpha),
            feat: encodeMachineFeatures(aud.repairedSpec, alpha),
        });
    }
    return pop;
}

// =============================================================================
// GPU Pairwise Win-Rate Surrogate (MLP([144, 128, 64, 1]) over bro.tensor)
// =============================================================================
export class NeuralBalanceSurrogate {
    constructor(opts = {}) {
        this.gpuAvailable = Boolean(typeof bro !== 'undefined' && bro?.tensor?.available);
        this.mlp = null;
        this._xBuf = null;
        this._dYBuf = null;
        this.trained = false;
        this.trainMetrics = null;
        if (this.gpuAvailable) {
            ensureTensorReady();
            this.mlp = new MLP([PAIR_INPUT_DIM, 64, 32, 1], { act: 'silu', outAct: 'none', seed: opts.seed ?? 409 });
        }
    }

    _packPairs(featsA, featsB) {
        const B = featsA.length;
        const arr = new Float32Array(B * PAIR_INPUT_DIM);
        for (let b = 0; b < B; b++) {
            const a = featsA[b];
            const c = featsB[b];
            const off = b * PAIR_INPUT_DIM;
            for (let i = 0; i < MACHINE_FEATURE_DIM; i++) {
                arr[off + i] = a[i];
                arr[off + MACHINE_FEATURE_DIM + i] = c[i];
                arr[off + 2 * MACHINE_FEATURE_DIM + i] = a[i] - c[i];
            }
        }
        return arr;
    }

    predictBatch(featsA, featsB) {
        const B = featsA.length;
        if (!this.mlp || B === 0) {
            return new Float32Array(B).fill(0.5);
        }
        const g = bro.tensor;
        const xArr = this._packPairs(featsA, featsB);
        if (!this._xBuf) this._xBuf = g.createTensor(B, PAIR_INPUT_DIM, 'fp32');
        else this._xBuf.resize(B, PAIR_INPUT_DIM, 'fp32');
        this._xBuf.upload(xArr);
        const logitsT = this.mlp.forward(this._xBuf, B, false);
        const logits = logitsT.download();
        const probs = new Float32Array(B);
        for (let i = 0; i < B; i++) probs[i] = sigmoid(logits[i]);
        return probs;
    }

    predictPair(featA, featB) {
        // Antisymmetrized prediction for exact P(A>B) + P(B>A) == 1
        const p = this.predictBatch([featA, featB], [featB, featA]);
        return 0.5 * (p[0] + (1 - p[1]));
    }

    trainFromDuels(pop, anchorCompiled, opts = {}) {
        const numDuels = opts.numDuels ?? 2400;
        const epochs = opts.epochs ?? 14;
        const batchSize = opts.batchSize ?? 64;
        const lrMax = opts.lr ?? 2.2e-3;
        const rng = makeRng(opts.seed ?? 909);

        const tSim0 = Date.now();
        const anchorFeats = ANCHOR_ROSTER.map(s => encodeMachineFeatures(s, 1.0));
        const pairsA = [];
        const pairsB = [];
        const labels = [];

        // 1. Anchors vs pop (~640 matches) + random pop vs pop (~1360 matches)
        const nPop = pop.length;
        const anchorMatches = Math.min(Math.floor(numDuels * 0.35), nPop * 4);
        for (let m = 0; m < anchorMatches; m++) {
            const u = pop[m % nPop];
            const aIdx = Math.floor(rng() * anchorCompiled.length);
            const res = runDuel1v1(u.compiled, anchorCompiled[aIdx], { seed: 5000 + m * 17 });
            const y = res.winner === 0 ? 1.0 : (res.winner === 1 ? 0.0 : 0.5);
            // Smooth target slightly with HP margin for richer gradient signal
            const margin = clamp((res.hpRatioA - res.hpRatioB) * 0.15, -0.15, 0.15);
            const ySoft = clamp(0.85 * y + 0.15 * (0.5 + margin), 0.02, 0.98);
            pairsA.push(u.feat); pairsB.push(anchorFeats[aIdx]); labels.push(ySoft);
            pairsA.push(anchorFeats[aIdx]); pairsB.push(u.feat); labels.push(1.0 - ySoft);
        }

        const popMatches = numDuels - anchorMatches;
        for (let m = 0; m < popMatches; m++) {
            const i = Math.floor(rng() * nPop);
            let j = Math.floor(rng() * (nPop - 1));
            if (j >= i) j++;
            const res = runDuel1v1(pop[i].compiled, pop[j].compiled, { seed: 25000 + m * 23 });
            const y = res.winner === 0 ? 1.0 : (res.winner === 1 ? 0.0 : 0.5);
            const margin = clamp((res.hpRatioA - res.hpRatioB) * 0.15, -0.15, 0.15);
            const ySoft = clamp(0.85 * y + 0.15 * (0.5 + margin), 0.02, 0.98);
            pairsA.push(pop[i].feat); pairsB.push(pop[j].feat); labels.push(ySoft);
            pairsA.push(pop[j].feat); pairsB.push(pop[i].feat); labels.push(1.0 - ySoft);
        }
        const simMs = Date.now() - tSim0;

        if (!this.mlp) {
            this.trainMetrics = { gpu: false, duels: numDuels, simMs, trainMs: 0, finalLoss: 0.693, trainAcc: 0.5 };
            return this.trainMetrics;
        }

        const g = bro.tensor;
        const N = labels.length;
        // 85% train / 15% held-out validation split (grouped by directed pair so no reverse-pair leak!)
        const numUndir = Math.floor(N / 2);
        const valUndir = Math.max(16, Math.floor(numUndir * 0.15));
        const trainUndir = numUndir - valUndir;
        const trainIdx = new Int32Array(trainUndir * 2);
        for (let i = 0; i < trainUndir * 2; i++) trainIdx[i] = i;
        const valStart = trainUndir * 2;

        const tTrain0 = Date.now();
        let step = 0;
        let lastLoss = 0;
        let lastAcc = 0;
        const totalSteps = Math.max(1, epochs * Math.floor(trainIdx.length / batchSize));

        if (!this._xBuf) this._xBuf = g.createTensor(batchSize, PAIR_INPUT_DIM, 'fp32');
        if (!this._dYBuf) this._dYBuf = g.createTensor(batchSize, 1, 'fp32');

        for (let ep = 0; ep < epochs; ep++) {
            for (let i = trainIdx.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                const tmp = trainIdx[i]; trainIdx[i] = trainIdx[j]; trainIdx[j] = tmp;
            }
            let epLoss = 0;
            let epCorrect = 0;
            let epCount = 0;

            for (let start = 0; start + batchSize <= trainIdx.length; start += batchSize) {
                const bA = new Array(batchSize);
                const bB = new Array(batchSize);
                const bY = new Float32Array(batchSize);
                for (let k = 0; k < batchSize; k++) {
                    const idx = trainIdx[start + k];
                    bA[k] = pairsA[idx];
                    bB[k] = pairsB[idx];
                    bY[k] = labels[idx];
                }

                this._xBuf.resize(batchSize, PAIR_INPUT_DIM, 'fp32');
                this._xBuf.upload(this._packPairs(bA, bB));
                const logitsT = this.mlp.forward(this._xBuf, batchSize, true);
                const logits = logitsT.download();

                const dLogits = new Float32Array(batchSize);
                for (let k = 0; k < batchSize; k++) {
                    const p = sigmoid(logits[k]);
                    const y = bY[k];
                    epLoss += -(y * Math.log(p + 1e-7) + (1 - y) * Math.log(1 - p + 1e-7));
                    if ((p >= 0.5) === (y >= 0.5)) epCorrect++;
                    epCount++;
                    dLogits[k] = (p - y) / batchSize;
                }

                this._dYBuf.resize(batchSize, 1, 'fp32');
                this._dYBuf.upload(dLogits);
                this.mlp.backward(this._dYBuf);

                step++;
                const frac = step / totalSteps;
                const lr = lrMax * (0.1 + 0.9 * 0.5 * (1 + Math.cos(Math.PI * frac)));
                this.mlp.stepAdam(lr, step, { weightDecay: 2e-3 });
            }
            lastLoss = epLoss / Math.max(1, epCount);
            lastAcc = epCorrect / Math.max(1, epCount);
        }

        // Measure internal held-out validation accuracy
        const vA = pairsA.slice(valStart);
        const vB = pairsB.slice(valStart);
        const vP = this.predictBatch(vA, vB);
        let vCorr = 0;
        for (let i = 0; i < vP.length; i++) {
            if ((vP[i] >= 0.5) === (labels[valStart + i] >= 0.5)) vCorr++;
        }
        const valAcc = vCorr / Math.max(1, vP.length);

        const trainMs = Date.now() - tTrain0;
        this.trained = true;
        this.trainMetrics = {
            gpu: true,
            params: this.mlp.paramCount(),
            duels: numDuels,
            directedSamples: N,
            simMs,
            trainMs,
            epochs,
            finalLoss: lastLoss,
            trainAcc: lastAcc,
            valAcc,
        };
        return this.trainMetrics;
    }

    save(absPath = null) {
        if (!this.mlp) return null;
        const p = absPath || weightPath(SURROGATE_REL_PATH);
        saveModelSafetensors(p, this.mlp, 'surrogate');
        return p;
    }

    load(absPath = null) {
        if (!this.mlp) return false;
        const p = absPath || findWeights([SURROGATE_REL_PATH]);
        if (!p) return false;
        try {
            loadModelSafetensors(p, this.mlp, 'surrogate');
            this.trained = true;
            return true;
        } catch (_err) {
            return false;
        }
    }
}

// =============================================================================
// Bounded Active Governor Calibration (Neural Binary Search + 6 Micro-Duels)
// =============================================================================
const MICRO_ANCHOR_INDICES = [0, 1, 2, 3, 4, 5]; // 6 distinct doctrines

let _cachedAnchors = null;
export function getCompiledAnchors() {
    if (_cachedAnchors) return _cachedAnchors;
    _cachedAnchors = ANCHOR_ROSTER.map(s => {
        const aud = auditAndRepairMachine(s, s.id);
        return {
            spec: aud.repairedSpec,
            compiled: compileMachine(aud.repairedSpec, 1.0),
            feat: encodeMachineFeatures(aud.repairedSpec, 1.0),
        };
    });
    return _cachedAnchors;
}

export function predictAnchorWinRate(spec, alpha, surrogate) {
    const anchors = getCompiledAnchors();
    const featU = encodeMachineFeatures(spec, alpha);
    const n = anchors.length;
    const fA = new Array(n * 2);
    const fB = new Array(n * 2);
    for (let i = 0; i < n; i++) {
        fA[i] = featU;           fB[i] = anchors[i].feat;
        fA[n + i] = anchors[i].feat; fB[n + i] = featU;
    }
    const probs = surrogate.predictBatch(fA, fB);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += 0.5 * (probs[i] + (1 - probs[n + i]));
    return sum / n;
}

export function calibrateMachineGovernor(spec, surrogate, opts = {}) {
    const t0 = Date.now();
    const anchors = getCompiledAnchors();
    const runMicroDuels = opts.runMicroDuels !== false;

    // 1. Neural surrogate binary search over alpha in [0.65, 1.45]
    let lo = ALPHA_MIN;
    let hi = ALPHA_MAX;
    let alphaNeural = 1.0;
    let predWrAt1 = 0.5;
    let predWrAtSolved = 0.5;

    if (surrogate && surrogate.trained) {
        predWrAt1 = predictAnchorWinRate(spec, 1.0, surrogate);
        for (let iter = 0; iter < 9; iter++) {
            const mid = 0.5 * (lo + hi);
            const p = predictAnchorWinRate(spec, mid, surrogate);
            if (p < 0.5) lo = mid;
            else hi = mid;
            alphaNeural = mid;
            predWrAtSolved = p;
        }
    }

    let alphaFinal = clamp(alphaNeural, ALPHA_MIN, ALPHA_MAX);
    let microWr = null;

    // 2. Closed-loop 2-round calibration against all 12 Anchor Roster machines
    if (runMicroDuels) {
        const gains = [0.62, 0.42];
        for (let round = 0; round < gains.length; round++) {
            const comp = compileMachine(spec, alphaFinal);
            let wins = 0;
            let marginSum = 0;
            for (let k = 0; k < anchors.length; k++) {
                const r = runDuel1v1(comp, anchors[k].compiled, { seed: 9100 + round * 997 + k * 53 });
                if (r.winner === 0) wins += 1.0;
                else if (r.winner === -1) wins += 0.5;
                marginSum += (r.hpRatioA - r.hpRatioB);
            }
            microWr = wins / anchors.length;
            const avgMargin = marginSum / anchors.length;
            if (Math.abs(0.5 - microWr) <= 0.085) break;
            const err = (0.5 - microWr) - 0.25 * avgMargin;
            alphaFinal = clamp(alphaFinal * Math.exp(gains[round] * err), ALPHA_MIN, ALPHA_MAX);
        }
    }

    const clamped = alphaFinal <= ALPHA_MIN + 1e-4 || alphaFinal >= ALPHA_MAX - 1e-4;
    return {
        alphaNeural,
        alphaFinal,
        clamped,
        predWrAt1,
        predWrAtSolved,
        microWr,
        calibrateMs: Date.now() - t0,
    };
}
