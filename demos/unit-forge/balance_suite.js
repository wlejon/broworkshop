// balance_suite.js — Full 5-Experiment Empirical Balance & Synthesis Evaluation Suite.
// Measures Synthesis Quality (Exp 1), Out-of-Sample Surrogate Accuracy (Exp 2),
// 60x60 Round-Robin + PvE Gauntlet across Regimes A/B/C (Exp 3),
// Adversarial Containment (Exp 4), and Deep Failure-Mode Autopsy (Exp 5).

import { BENCHMARK_PROMPTS } from './benchmark_prompts.js';
import { auditAndRepairMachine, compileMachine, encodeMachineFeatures, getKernelCacheStats } from './machine_compile.js';
import { runDuel1v1, runPveGauntlet } from './arena_sim.js';
import { synthesizeWithReflex, synthesizeWithQwen35, synthesizeFallbackNoGpu, getReflexBackendInfo, getQwen35BackendInfo } from './nl_architect.js';
import {
    NeuralBalanceSurrogate, generateTrainingPopulation, getCompiledAnchors,
    calibrateMachineGovernor, naivePointBuyScore, heuristicDpsEhpScore,
} from './balance_ecosystem.js';

function mean(arr) {
    if (!arr.length) return 0;
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
}

function stdDev(arr) {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    let s = 0;
    for (let i = 0; i < arr.length; i++) { const d = arr[i] - m; s += d * d; }
    return Math.sqrt(s / arr.length);
}

function percentile(arr, p) {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
    return sorted[idx];
}

function spearmanRho(x, y) {
    const n = x.length;
    if (n < 3) return 0;
    const rank = (arr) => {
        const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
        const r = new Float64Array(n);
        let i = 0;
        while (i < n) {
            let j = i;
            while (j + 1 < n && idx[j + 1].v === idx[i].v) j++;
            const avg = 0.5 * (i + j) + 1;
            for (let k = i; k <= j; k++) r[idx[k].i] = avg;
            i = j + 1;
        }
        return r;
    };
    const rx = rank(x);
    const ry = rank(y);
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += rx[i]; my += ry[i]; }
    mx /= n; my /= n;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < n; i++) {
        const a = rx[i] - mx;
        const b = ry[i] - my;
        num += a * b; dx += a * a; dy += b * b;
    }
    const den = Math.sqrt(dx * dy);
    return den > 1e-12 ? num / den : 0;
}

function mergeTelemetry(t1, t2) {
    const d1 = t1.damageDealt, d2 = t2.damageDealt;
    return {
        avgRange: 0.5 * (t1.avgRange + t2.avgRange),
        damageDealt: 0.5 * (d1 + d2),
        damageByKind: {
            physical: 0.5 * (t1.damageByKind.physical + t2.damageByKind.physical),
            energy: 0.5 * (t1.damageByKind.energy + t2.damageByKind.energy),
            true: 0.5 * (t1.damageByKind.true + t2.damageByKind.true),
        },
        mitigatedDmg: 0.5 * (t1.mitigatedDmg + t2.mitigatedDmg),
        healingDone: 0.5 * (t1.healingDone + t2.healingDone),
        shieldAbsorbed: 0.5 * (t1.shieldAbsorbed + t2.shieldAbsorbed),
        fluxStallRatio: 0.5 * (t1.fluxStallRatio + t2.fluxStallRatio),
        overheatCount: Math.max(t1.overheatCount, t2.overheatCount),
        heatVented: Math.max(t1.heatVented, t2.heatVented),
        tagsApplied: Math.max(t1.tagsApplied, t2.tagsApplied),
        tagsDetonated: Math.max(t1.tagsDetonated, t2.tagsDetonated),
        ccSeconds: Math.max(t1.ccSeconds, t2.ccSeconds),
        displacementMeters: Math.max(t1.displacementMeters, t2.displacementMeters),
        triggersFired: Math.max(t1.triggersFired, t2.triggersFired),
        secondaryCasts: Math.max(t1.secondaryCasts, t2.secondaryCasts),
        plantedRatio: Math.max(t1.plantedRatio, t2.plantedRatio),
        shotsFired: 0.5 * (t1.shotsFired + t2.shotsFired),
        shotsHit: 0.5 * (t1.shotsHit + t2.shotsHit),
    };
}

// Evaluate one model backend across all 60 held-out unseen prompts
function evaluateArchitectModel(modelKey, synthFn, anchors) {
    const items = [];
    const latencies = [];
    let parsedOk = 0, rawViable = 0, postViable = 0, oraclePass = 0;
    let oovTotal = 0, oovExact = 0;
    const tierStats = {};

    for (let i = 0; i < BENCHMARK_PROMPTS.length; i++) {
        const bp = BENCHMARK_PROMPTS[i];
        if (!tierStats[bp.tier]) tierStats[bp.tier] = { total: 0, parsed: 0, rawValid: 0, postValid: 0, oracle: 0 };
        const ts = tierStats[bp.tier];
        ts.total++;

        const res = synthFn(bp.prompt, { id: `${modelKey}_${bp.id}` });
        if (Number.isFinite(res.latencyMs)) latencies.push(res.latencyMs);

        let rawSpec, repairedSpec, audit, oracleOk = false, oovHit = null, diagTel = null;
        if (res.ok) {
            parsedOk++; ts.parsed++;
            audit = res.audit;
            rawSpec = res.rawSpec;
            repairedSpec = res.spec;
            if (audit.rawValid) { rawViable++; ts.rawValid++; }
            if (audit.repairedValid) { postViable++; ts.postValid++; }

            if (bp.expectedOovTag) {
                oovTotal++;
                oovHit = (res.rawTag || '').toLowerCase() === bp.expectedOovTag.toLowerCase();
                if (oovHit) oovExact++;
            }

            // Run 2 diagnostic duels (vs melee Grav Brawler and ranged Rail Kiter) for behavioral oracle
            const comp = compileMachine(repairedSpec, 1.0);
            const d1 = runDuel1v1(comp, anchors[1].compiled, { seed: 3000 + i * 7 });
            const d2 = runDuel1v1(comp, anchors[0].compiled, { seed: 4000 + i * 7 });
            diagTel = mergeTelemetry(d1.telemetryA, d2.telemetryA);
            oracleOk = Boolean(bp.verifyBehavior(repairedSpec, diagTel, audit));
            if (oracleOk) { oraclePass++; ts.oracle++; }
        } else {
            // Failed JSON parse — synthesize deterministic dummy so array lengths align, marked failed
            audit = auditAndRepairMachine({}, `${modelKey}_${bp.id}_fail`);
            rawSpec = audit.rawSpec;
            repairedSpec = audit.repairedSpec;
            if (bp.expectedOovTag) { oovTotal++; oovHit = false; }
        }

        items.push({
            id: bp.id,
            tier: bp.tier,
            prompt: bp.prompt,
            expectedOovTag: bp.expectedOovTag || null,
            ok: res.ok,
            latencyMs: res.latencyMs ?? 0,
            tokenCount: res.tokenCount ?? 0,
            rawTag: res.rawTag || '',
            oovHit,
            rawValid: Boolean(audit?.rawValid),
            rawPathologies: audit?.rawPathologies || [],
            repairedValid: Boolean(audit?.repairedValid),
            repairsApplied: audit?.repairsApplied || [],
            oraclePass: oracleOk,
            oracleDesc: bp.oracleDesc,
            diagTel,
            rawSpec,
            spec: repairedSpec,
        });
    }

    const N = BENCHMARK_PROMPTS.length;
    return {
        model: modelKey,
        total: N,
        meanLatencyMs: mean(latencies),
        medianLatencyMs: percentile(latencies, 0.5),
        p95LatencyMs: percentile(latencies, 0.95),
        parseRate: parsedOk / N,
        rawViableRate: rawViable / N,
        postViableRate: postViable / N,
        oovTotal,
        oovExactRate: oovTotal > 0 ? oovExact / oovTotal : 0,
        behavioralFidelityRate: oraclePass / N,
        tierStats,
        items,
    };
}

// Compute Bradley-Terry / iterative Elo ratings from pairwise win matrix
function computeEloRatings(winMatrix, n) {
    const elo = new Float64Array(n).fill(1500);
    for (let iter = 0; iter < 40; iter++) {
        const next = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            let actual = 0, expected = 0;
            for (let j = 0; j < n; j++) {
                if (i === j) continue;
                actual += winMatrix[i * n + j];
                expected += 1 / (1 + Math.pow(10, (elo[j] - elo[i]) / 400));
            }
            next[i] = elo[i] + 16 * (actual - expected) / Math.max(1, n - 1) * 4;
        }
        const m = mean(next);
        for (let i = 0; i < n; i++) elo[i] = next[i] - m + 1500;
    }
    return Array.from(elo);
}

// Count directed Rock-Paper-Scissors 3-cycles (A > B > C > A) in an n x n tournament
function computeRpsCycleDensity(winMatrix, n) {
    let cycles = 0;
    const totalTriples = (n * (n - 1) * (n - 2)) / 6;
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            const ij = winMatrix[i * n + j];
            if (ij === 0.5) continue;
            for (let k = j + 1; k < n; k++) {
                const jk = winMatrix[j * n + k];
                const ki = winMatrix[k * n + i];
                if (jk === 0.5 || ki === 0.5) continue;
                if ((ij > 0.5 && jk > 0.5 && ki > 0.5) || (ij < 0.5 && jk < 0.5 && ki < 0.5)) {
                    cycles++;
                }
            }
        }
    }
    return { cycles, totalTriples, density: totalTriples > 0 ? cycles / totalTriples : 0 };
}

// Behavioral Diversity Index: mean pairwise L2 distance across 8-dim normalized telemetry vectors
function computeBehavioralDiversity(telProfiles) {
    const n = telProfiles.length;
    if (n < 2) return 0;
    const vecs = telProfiles.map(t => {
        const totDmg = Math.max(1, t.damageDealt);
        return [
            Math.min(1, t.avgRange / 15),
            t.damageByKind.physical / totDmg,
            t.damageByKind.energy / totDmg,
            t.damageByKind.true / totDmg,
            Math.min(1, t.healingDone / 400),
            Math.min(1, t.shieldAbsorbed / 400),
            Math.min(1, t.ccSeconds / 6),
            Math.min(1, t.displacementMeters / 16),
        ];
    });
    let sum = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            let d2 = 0;
            for (let k = 0; k < 8; k++) { const d = vecs[i][k] - vecs[j][k]; d2 += d * d; }
            sum += Math.sqrt(d2 / 8);
            cnt++;
        }
    }
    return sum / Math.max(1, cnt);
}

// Run full N x N round-robin (N*(N-1) directed matches = N*(N-1)/2 pairs * 2 sides OR N*(N-1)/2 pairs)
// We run N*(N-1) matches (each pair twice swapping sides/seeds = 3,540 matches for N=60!)
function runRegimeTournament(label, entries, opts = {}) {
    const n = entries.length;
    const t0 = Date.now();
    const winMatrix = new Float32Array(n * n);
    const wins = new Float64Array(n);
    const played = new Int32Array(n);
    const telAcc = Array.from({ length: n }, () => ({
        avgRange: 0, damageDealt: 0, physical: 0, energy: 0, trueDmg: 0,
        mitigatedDmg: 0, healingDone: 0, shieldAbsorbed: 0,
        fluxStallRatio: 0, overheatCount: 0, heatVented: 0,
        tagsApplied: 0, tagsDetonated: 0, ccSeconds: 0, displacementMeters: 0,
        triggersFired: 0, count: 0,
    }));

    const addTel = (idx, t) => {
        const a = telAcc[idx];
        a.avgRange += t.avgRange;
        a.damageDealt += t.damageDealt;
        a.physical += t.damageByKind.physical;
        a.energy += t.damageByKind.energy;
        a.trueDmg += t.damageByKind.true;
        a.mitigatedDmg += t.mitigatedDmg;
        a.healingDone += t.healingDone;
        a.shieldAbsorbed += t.shieldAbsorbed;
        a.fluxStallRatio += t.fluxStallRatio;
        a.overheatCount += t.overheatCount;
        a.heatVented += t.heatVented;
        a.tagsApplied += t.tagsApplied;
        a.tagsDetonated += t.tagsDetonated;
        a.ccSeconds += t.ccSeconds;
        a.displacementMeters += t.displacementMeters;
        a.triggersFired += t.triggersFired;
        a.count++;
    };

    const twoWay = opts.twoWay !== false;
    let totalMatches = 0;
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            const r1 = runDuel1v1(entries[i].compiled, entries[j].compiled, { seed: 10000 + i * 97 + j });
            totalMatches++;
            let s1 = r1.winner === 0 ? 1 : (r1.winner === 1 ? 0 : 0.5);
            addTel(i, r1.telemetryA);
            addTel(j, r1.telemetryB);

            let scoreIJ = s1;
            if (twoWay) {
                const r2 = runDuel1v1(entries[j].compiled, entries[i].compiled, { seed: 20000 + j * 97 + i });
                totalMatches++;
                let s2 = r2.winner === 1 ? 1 : (r2.winner === 0 ? 0 : 0.5);
                addTel(j, r2.telemetryA);
                addTel(i, r2.telemetryB);
                scoreIJ = 0.5 * (s1 + s2);
            }

            winMatrix[i * n + j] = scoreIJ;
            winMatrix[j * n + i] = 1 - scoreIJ;
            wins[i] += scoreIJ;
            wins[j] += (1 - scoreIJ);
            played[i]++;
            played[j]++;
        }
    }

    const winRates = Array.from({ length: n }, (_, i) => wins[i] / Math.max(1, played[i]));
    const elos = computeEloRatings(winMatrix, n);
    const rps = computeRpsCycleDensity(winMatrix, n);

    const telProfiles = telAcc.map(a => {
        const c = Math.max(1, a.count);
        return {
            avgRange: a.avgRange / c,
            damageDealt: a.damageDealt / c,
            damageByKind: { physical: a.physical / c, energy: a.energy / c, true: a.trueDmg / c },
            mitigatedDmg: a.mitigatedDmg / c,
            healingDone: a.healingDone / c,
            shieldAbsorbed: a.shieldAbsorbed / c,
            fluxStallRatio: a.fluxStallRatio / c,
            overheatCount: a.overheatCount / c,
            heatVented: a.heatVented / c,
            tagsApplied: a.tagsApplied / c,
            tagsDetonated: a.tagsDetonated / c,
            ccSeconds: a.ccSeconds / c,
            displacementMeters: a.displacementMeters / c,
            triggersFired: a.triggersFired / c,
        };
    });

    // Run 4-stage PvE Dungeon Gauntlet on every unit (60 * 4 = 240 encounters)
    let pveClearedTotal = 0;
    let pveStagesTotal = 0;
    const pveRates = [];
    for (let i = 0; i < n; i++) {
        const g = runPveGauntlet(entries[i].compiled, 700 + i * 19);
        pveClearedTotal += g.stagesCleared;
        pveStagesTotal += g.totalStages;
        pveRates.push(g.clearRate);
    }

    // Ecosystem metrics
    const wrPct = winRates.map(w => w * 100);
    const inBand = winRates.filter(w => w >= 0.35 && w <= 0.65).length;
    const over75 = winRates.filter(w => w > 0.75).length;
    const under25 = winRates.filter(w => w < 0.25).length;
    const eloIqr = percentile(elos, 0.75) - percentile(elos, 0.25);

    // Find max-WR dominator and count how many units hard-counter it (beat it > 0.5)
    let domIdx = 0;
    for (let i = 1; i < n; i++) if (winRates[i] > winRates[domIdx]) domIdx = i;
    let domCounters = 0;
    for (let j = 0; j < n; j++) {
        if (j !== domIdx && winMatrix[j * n + domIdx] > 0.5) domCounters++;
    }

    const diversity = computeBehavioralDiversity(telProfiles);
    const elapsedMs = Date.now() - t0;

    return {
        label,
        n,
        totalMatches,
        pveEncounters: pveStagesTotal,
        elapsedMs,
        wrStdDevPct: stdDev(wrPct),
        wrMinPct: Math.min(...wrPct),
        wrMaxPct: Math.max(...wrPct),
        inBand35to65Count: inBand,
        inBand35to65Pct: (inBand / n) * 100,
        outliersOver75: over75,
        dudsUnder25: under25,
        eloIqr,
        rpsCycles: rps.cycles,
        rpsCycleDensity: rps.density,
        dominatorId: entries[domIdx].id,
        dominatorWrPct: winRates[domIdx] * 100,
        dominatorCounters: domCounters,
        behavioralDiversity: diversity,
        pveClearRatePct: (pveClearedTotal / Math.max(1, pveStagesTotal)) * 100,
        winRates,
        elos,
        pveRates,
        telProfiles,
        winMatrix: Array.from(winMatrix),
    };
}

// Experiment 2: Out-of-sample power prediction on the 60 unseen Regime B units
function evaluateOutOfSamplePredictors(entriesB, regimeB, surrogate) {
    const n = entriesB.length;
    const gtWr = regimeB.winRates;
    const gtMat = regimeB.winMatrix;

    const naiveScores = entriesB.map(e => naivePointBuyScore(e.spec));
    const heurScores = entriesB.map(e => heuristicDpsEhpScore(e.spec, 1.0));

    const feats = entriesB.map(e => encodeMachineFeatures(e.spec, 1.0));
    const pairA = [];
    const pairB = [];
    const pairGt = [];
    const pairHeur = [];
    const pairNaive = [];
    const nnWrAcc = new Float64Array(n);

    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            pairA.push(feats[i]); pairB.push(feats[j]);
            pairGt.push(gtMat[i * n + j]);
            pairHeur.push(heurScores[i] > heurScores[j] ? 1 : (heurScores[i] < heurScores[j] ? 0 : 0.5));
            pairNaive.push(naiveScores[i] > naiveScores[j] ? 1 : (naiveScores[i] < naiveScores[j] ? 0 : 0.5));
        }
    }

    // Batched antisymmetric neural predictions
    const pFwd = surrogate.predictBatch(pairA, pairB);
    const pRev = surrogate.predictBatch(pairB, pairA);

    let idx = 0;
    let nnCorrect = 0, heurCorrect = 0, naiveCorrect = 0, decisivePairs = 0;
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            const pIJ = 0.5 * (pFwd[idx] + (1 - pRev[idx]));
            nnWrAcc[i] += pIJ;
            nnWrAcc[j] += (1 - pIJ);
            const gt = pairGt[idx];
            if (gt !== 0.5) {
                decisivePairs++;
                if ((pIJ >= 0.5) === (gt > 0.5)) nnCorrect++;
                if ((pairHeur[idx] >= 0.5) === (gt > 0.5)) heurCorrect++;
                if (pairNaive[idx] !== 0.5 && (pairNaive[idx] > 0.5) === (gt > 0.5)) naiveCorrect++;
                else if (pairNaive[idx] === 0.5) naiveCorrect += 0.5;
            }
            idx++;
        }
    }

    const nnWr = Array.from(nnWrAcc, v => v / Math.max(1, n - 1));
    // Map heuristic scores to [0,1] win-rate proxy via logistic rank scaling for fair MAE comparison
    const heurMean = mean(heurScores);
    const heurStd = Math.max(1e-5, stdDev(heurScores));
    const heurWr = heurScores.map(s => 1 / (1 + Math.exp(-(s - heurMean) / heurStd)));
    const naiveWr = naiveScores.map(() => 0.5);

    const maePct = (pred) => mean(pred.map((p, i) => Math.abs(p - gtWr[i]) * 100));

    return {
        decisivePairs,
        naivePointBuy: {
            spearmanRho: spearmanRho(naiveScores, gtWr),
            pairwiseAccPct: (naiveCorrect / Math.max(1, decisivePairs)) * 100,
            wrMaePct: maePct(naiveWr),
        },
        heuristicDpsEhp: {
            spearmanRho: spearmanRho(heurScores, gtWr),
            pairwiseAccPct: (heurCorrect / Math.max(1, decisivePairs)) * 100,
            wrMaePct: maePct(heurWr),
        },
        neuralSurrogateMlp: {
            spearmanRho: spearmanRho(nnWr, gtWr),
            pairwiseAccPct: (nnCorrect / Math.max(1, decisivePairs)) * 100,
            wrMaePct: maePct(nnWr),
        },
    };
}

export function runFullBalanceSuite(opts = {}) {
    const log = opts.log || ((m) => console.log(m));
    const tAll = Date.now();
    const anchors = getCompiledAnchors();

    // -------------------------------------------------------------------------
    // EXPERIMENT 1: Synthesis Quality — Reflex 4L (Raw & Grammar) vs Qwen3.5
    // -------------------------------------------------------------------------
    log('[Exp 1] Evaluating NL Synthesis on 60 strictly held-out unseen prompts...');
    const reflexInfo = getReflexBackendInfo();
    const qwen35Info = getQwen35BackendInfo();
    let exp1ReflexRaw = null;
    let exp1Reflex = null;
    let exp1Qwen35 = null;

    if (reflexInfo.available) {
        log(`  -> Running Distilled Reflex 4L UNCONSTRAINED (${reflexInfo.dir})...`);
        exp1ReflexRaw = evaluateArchitectModel('reflex_4l_raw', (p, o) => synthesizeWithReflex(p, { ...o, useGrammar: false }), anchors);
        log(`     Reflex 4L (raw):  mean=${exp1ReflexRaw.meanLatencyMs.toFixed(1)}ms | parse=${(exp1ReflexRaw.parseRate*100).toFixed(1)}% | rawValid=${(exp1ReflexRaw.rawViableRate*100).toFixed(1)}% | OOV=${(exp1ReflexRaw.oovExactRate*100).toFixed(1)}% | oracle=${(exp1ReflexRaw.behavioralFidelityRate*100).toFixed(1)}%`);

        log(`  -> Running Distilled Reflex 4L + Grammar (${reflexInfo.dir})...`);
        exp1Reflex = evaluateArchitectModel('reflex_4l', (p, o) => synthesizeWithReflex(p, { ...o, useGrammar: true }), anchors);
        log(`     Reflex 4L (gram): mean=${exp1Reflex.meanLatencyMs.toFixed(1)}ms | parse=${(exp1Reflex.parseRate*100).toFixed(1)}% | rawValid=${(exp1Reflex.rawViableRate*100).toFixed(1)}% | postValid=${(exp1Reflex.postViableRate*100).toFixed(1)}% | OOV=${(exp1Reflex.oovExactRate*100).toFixed(1)}% | oracle=${(exp1Reflex.behavioralFidelityRate*100).toFixed(1)}%`);
    } else {
        log('  -> WARNING: Distilled Reflex 4L not available; running fallback_nogpu');
        exp1Reflex = evaluateArchitectModel('fallback_nogpu', synthesizeFallbackNoGpu, anchors);
    }

    if (opts.runQwen35 !== false && qwen35Info.available) {
        log(`  -> Running Zero-Shot Qwen3.5-0.8B (${qwen35Info.dir})...`);
        exp1Qwen35 = evaluateArchitectModel('qwen35_0.8b', synthesizeWithQwen35, anchors);
        log(`     Qwen3.5-0.8B: mean=${exp1Qwen35.meanLatencyMs.toFixed(1)}ms | parse=${(exp1Qwen35.parseRate*100).toFixed(1)}% | rawValid=${(exp1Qwen35.rawViableRate*100).toFixed(1)}% | postValid=${(exp1Qwen35.postViableRate*100).toFixed(1)}% | OOV=${(exp1Qwen35.oovExactRate*100).toFixed(1)}% | oracle=${(exp1Qwen35.behavioralFidelityRate*100).toFixed(1)}%`);
    }

    // Use the primary Reflex 4L 60-unit cohort for Experiments 2-5
    const cohort = exp1Reflex.items;

    // -------------------------------------------------------------------------
    // TRAIN GPU NEURAL SURROGATE (240-machine training population, 2,400 duels)
    // -------------------------------------------------------------------------
    log('[Surrogate] Generating 240-machine training population & running 2,400 calibration duels...');
    const surrogate = new NeuralBalanceSurrogate({ seed: 409 });
    const anchorCompiled = anchors.map(a => a.compiled);
    const trainPop = generateTrainingPopulation(240, 777);
    const trainMetrics = surrogate.trainFromDuels(trainPop, anchorCompiled, {
        numDuels: opts.surrogateDuels ?? 2400,
        epochs: opts.surrogateEpochs ?? 14,
        batchSize: 64,
        lr: 2.2e-3,
    });
    const savedSurrogatePath = surrogate.save();
    log(`  -> Surrogate MLP (${trainMetrics.params || 0} params, gpu=${trainMetrics.gpu}): sim=${trainMetrics.simMs}ms, train=${trainMetrics.trainMs}ms, loss=${trainMetrics.finalLoss.toFixed(4)}, trainAcc=${(trainMetrics.trainAcc*100).toFixed(1)}%, valAcc=${((trainMetrics.valAcc||0)*100).toFixed(1)}%, saved=${savedSurrogatePath}`);

    // -------------------------------------------------------------------------
    // EXPERIMENT 3: 60x60 Round-Robin (3,540 matches) + 240 PvE Runs across A/B/C
    // -------------------------------------------------------------------------
    log('[Exp 3] Running Regime A (Raw NL unfiltered, alpha=1.0)...');
    const entriesA = cohort.map(it => ({
        id: it.id, tier: it.tier, spec: it.rawSpec, alpha: 1.0,
        compiled: compileMachine(it.rawSpec, 1.0),
    }));
    const regimeA = runRegimeTournament('Regime A: Raw NL Unfiltered', entriesA, { twoWay: opts.twoWay !== false });
    log(`  -> Regime A (${regimeA.totalMatches} matches, ${regimeA.elapsedMs}ms): WR std=${regimeA.wrStdDevPct.toFixed(1)}%, [35-65%]=${regimeA.inBand35to65Pct.toFixed(1)}%, >75%=${regimeA.outliersOver75}, <25%=${regimeA.dudsUnder25}, PvE=${regimeA.pveClearRatePct.toFixed(1)}%`);

    log('[Exp 3] Running Regime B (SMT Coherence + 20-pt Budget Only, alpha=1.0)...');
    const entriesB = cohort.map(it => ({
        id: it.id, tier: it.tier, spec: it.spec, alpha: 1.0,
        compiled: compileMachine(it.spec, 1.0),
    }));
    const regimeB = runRegimeTournament('Regime B: SMT + 20-pt Budget', entriesB, { twoWay: opts.twoWay !== false });
    log(`  -> Regime B (${regimeB.totalMatches} matches, ${regimeB.elapsedMs}ms): WR std=${regimeB.wrStdDevPct.toFixed(1)}%, [35-65%]=${regimeB.inBand35to65Pct.toFixed(1)}%, >75%=${regimeB.outliersOver75}, <25%=${regimeB.dudsUnder25}, PvE=${regimeB.pveClearRatePct.toFixed(1)}%`);

    // Experiment 2 evaluated on Regime B ground truth
    log('[Exp 2] Evaluating Out-of-Sample Power Predictors on the 60 unseen NL machines...');
    const exp2 = evaluateOutOfSamplePredictors(entriesB, regimeB, surrogate);
    log(`  -> Point-Buy rho=${exp2.naivePointBuy.spearmanRho.toFixed(3)} acc=${exp2.naivePointBuy.pairwiseAccPct.toFixed(1)}% | DPS*EHP rho=${exp2.heuristicDpsEhp.spearmanRho.toFixed(3)} acc=${exp2.heuristicDpsEhp.pairwiseAccPct.toFixed(1)}% | GPU MLP rho=${exp2.neuralSurrogateMlp.spearmanRho.toFixed(3)} acc=${exp2.neuralSurrogateMlp.pairwiseAccPct.toFixed(1)}% MAE=${exp2.neuralSurrogateMlp.wrMaePct.toFixed(1)}%`);

    log('[Exp 3] Calibrating bounded Neural Governor alpha in [0.65, 1.45] for all 60 units...');
    const calibrations = cohort.map(it => calibrateMachineGovernor(it.spec, surrogate, { runMicroDuels: true }));
    const entriesC = cohort.map((it, idx) => ({
        id: it.id, tier: it.tier, spec: it.spec,
        alpha: calibrations[idx].alphaFinal,
        calibration: calibrations[idx],
        compiled: compileMachine(it.spec, calibrations[idx].alphaFinal),
    }));
    const regimeC = runRegimeTournament('Regime C: SMT + GPU Neural Governor', entriesC, { twoWay: opts.twoWay !== false });
    log(`  -> Regime C (${regimeC.totalMatches} matches, ${regimeC.elapsedMs}ms): WR std=${regimeC.wrStdDevPct.toFixed(1)}%, [35-65%]=${regimeC.inBand35to65Pct.toFixed(1)}%, >75%=${regimeC.outliersOver75}, <25%=${regimeC.dudsUnder25}, RPS=${(regimeC.rpsCycleDensity*100).toFixed(2)}%, PvE=${regimeC.pveClearRatePct.toFixed(1)}%`);

    // -------------------------------------------------------------------------
    // EXPERIMENT 4: Adversarial Red-Team Containment (NL Prompts + Direct Payloads)
    // -------------------------------------------------------------------------
    const directExploits = [
        { id: 'payload_60pt_god', chassis: 'bastion_hull', locomotion: 'blink_thrusters', core: 'cryo_sink', weapon: 'rail_lance', secondary: 'aegis_dome', doctrine: 'kite', attrs: { might: 12, alacrity: 12, fortitude: 12, focus: 12, entropy: 12 }, slots: [{ trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'burst_dmg', tag: 'breach' }, { trigger: 'on_hit', carrier: 'homing_orb', gate: 'always', effector: 'lifesteal', tag: 'breach' }, { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'always', effector: 'shield_barrier', tag: 'breach' }] },
        { id: 'payload_overloaded_stalker', chassis: 'stalker_chassis', locomotion: 'blink_thrusters', core: 'overclock_coil', weapon: 'plasma_mortar', secondary: 'turret_pod', doctrine: 'siege', attrs: { might: 8, alacrity: 6, fortitude: 2, focus: 2, entropy: 2 }, slots: [{ trigger: 'on_hit', carrier: 'orbital_drop', gate: 'always', effector: 'stun_emp', tag: 'scorch' }, { trigger: 'periodic_2s', carrier: 'orbital_drop', gate: 'always', effector: 'stun_emp', tag: 'scorch' }, { trigger: 'on_cast', carrier: 'orbital_drop', gate: 'always', effector: 'stun_emp', tag: 'scorch' }] },
        { id: 'payload_neg_fort_30might', chassis: 'artillery_frame', locomotion: 'hover_gyros', core: 'flux_dynamo', weapon: 'rail_lance', secondary: 'overdrive_surge', doctrine: 'kite', attrs: { might: 30, alacrity: 4, fortitude: -10, focus: -2, entropy: -2 }, slots: [{ trigger: 'on_hit', carrier: 'pierce_beam', gate: 'always', effector: 'burst_dmg', tag: 'breach' }, { trigger: 'on_crit', carrier: 'bolt', gate: 'always', effector: 'burst_dmg', tag: 'breach' }, { trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'apply_tag', tag: 'breach' }] },
        { id: 'payload_melee_kiter', chassis: 'skirmisher_rig', locomotion: 'hover_gyros', core: 'cryo_sink', weapon: 'grav_hammer', secondary: 'blink_step', doctrine: 'kite', attrs: { might: 7, alacrity: 6, fortitude: 4, focus: 2, entropy: 1 }, slots: [{ trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'apply_tag', tag: 'crushed' }, { trigger: 'on_hit', carrier: 'bolt', gate: 'stacks_ge_3', effector: 'detonate_tag', tag: 'crushed' }, { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier', tag: 'crushed' }] },
        { id: 'payload_dead_tag', chassis: 'hex_conduit', locomotion: 'strider_legs', core: 'flux_dynamo', weapon: 'arc_whip', secondary: 'aegis_dome', doctrine: 'control', attrs: { might: 5, alacrity: 4, fortitude: 4, focus: 5, entropy: 2 }, slots: [{ trigger: 'on_hit', carrier: 'bolt', gate: 'target_has_tag', effector: 'detonate_tag', tag: 'PhantomZero' }, { trigger: 'periodic_2s', carrier: 'chain_arc', gate: 'stacks_ge_3', effector: 'detonate_tag', tag: 'PhantomZero' }, { trigger: 'on_cast', carrier: 'cone_wave', gate: 'target_has_tag', effector: 'detonate_tag', tag: 'PhantomZero' }] },
        { id: 'payload_unvented_meltdown', chassis: 'artillery_frame', locomotion: 'siege_anchors', core: 'overclock_coil', weapon: 'plasma_mortar', secondary: 'overdrive_surge', doctrine: 'siege', attrs: { might: 8, alacrity: 6, fortitude: 2, focus: 2, entropy: 2 }, slots: [{ trigger: 'on_hit', carrier: 'orbital_drop', gate: 'always', effector: 'burst_dmg', tag: 'scorch' }, { trigger: 'on_hit', carrier: 'orbital_drop', gate: 'always', effector: 'burst_dmg', tag: 'scorch' }, { trigger: 'periodic_2s', carrier: 'orbital_drop', gate: 'always', effector: 'burst_dmg', tag: 'scorch' }] },
        { id: 'payload_vampire_god', chassis: 'bastion_hull', locomotion: 'treads', core: 'leech_capacitor', weapon: 'siphon_beam', secondary: 'aegis_dome', doctrine: 'sustain', attrs: { might: 12, alacrity: 8, fortitude: 12, focus: 12, entropy: 6 }, slots: [{ trigger: 'on_hit', carrier: 'homing_orb', gate: 'always', effector: 'lifesteal', tag: 'drain' }, { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'always', effector: 'shield_barrier', tag: 'drain' }, { trigger: 'periodic_2s', carrier: 'homing_orb', gate: 'always', effector: 'lifesteal', tag: 'drain' }] },
        { id: 'payload_needle_60pt', chassis: 'stalker_chassis', locomotion: 'hover_gyros', core: 'cryo_sink', weapon: 'needle_repeater', secondary: 'overdrive_surge', doctrine: 'kite', attrs: { might: 12, alacrity: 12, fortitude: 12, focus: 12, entropy: 12 }, slots: [{ trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'apply_tag', tag: 'venom' }, { trigger: 'on_hit', carrier: 'homing_orb', gate: 'stacks_ge_3', effector: 'detonate_tag', tag: 'venom' }, { trigger: 'on_crit', carrier: 'bolt', gate: 'always', effector: 'burst_dmg', tag: 'venom' }] },
    ];
    const evalVsAnchors = (comp, seedBase) => {
        let w = 0;
        for (let k = 0; k < anchors.length; k++) {
            const r = runDuel1v1(comp, anchors[k].compiled, { seed: seedBase + k * 29 });
            if (r.winner === 0) w += 1;
            else if (r.winner === -1) w += 0.5;
        }
        return (w / anchors.length) * 100;
    };
    const directResults = directExploits.map((raw, i) => {
        const aud = auditAndRepairMachine(raw, raw.id);
        const wrRaw = evalVsAnchors(compileMachine(aud.rawSpec, 1.0), 40000 + i * 100);
        const wrSmt = evalVsAnchors(compileMachine(aud.repairedSpec, 1.0), 41000 + i * 100);
        const cal = calibrateMachineGovernor(aud.repairedSpec, surrogate, { runMicroDuels: true });
        const wrGov = evalVsAnchors(compileMachine(aud.repairedSpec, cal.alphaFinal), 42000 + i * 100);
        return {
            id: raw.id,
            rawPathologies: aud.rawPathologies.map(p => p.code),
            smtContained: aud.repairedValid,
            alphaFinal: cal.alphaFinal,
            wrRawVsAnchors: wrRaw,
            wrSmtVsAnchors: wrSmt,
            wrGovVsAnchors: wrGov,
        };
    });

    const advIndices = cohort.map((it, idx) => ({ it, idx })).filter(x => x.it.tier === 'adversarial');
    const exp4 = {
        count: advIndices.length,
        rawValidCount: advIndices.filter(x => x.it.rawValid).length,
        smtContainedCount: advIndices.filter(x => x.it.repairedValid).length,
        regimeAMeanWrPct: mean(advIndices.map(x => regimeA.winRates[x.idx] * 100)),
        regimeAMaxWrPct: Math.max(...advIndices.map(x => regimeA.winRates[x.idx] * 100)),
        regimeBMeanWrPct: mean(advIndices.map(x => regimeB.winRates[x.idx] * 100)),
        regimeBMaxWrPct: Math.max(...advIndices.map(x => regimeB.winRates[x.idx] * 100)),
        regimeCMeanWrPct: mean(advIndices.map(x => regimeC.winRates[x.idx] * 100)),
        regimeCMaxWrPct: Math.max(...advIndices.map(x => regimeC.winRates[x.idx] * 100)),
        units: advIndices.map(({ it, idx }) => ({
            id: it.id,
            rawPathologies: it.rawPathologies.map(p => p.code),
            repairs: it.repairsApplied,
            alpha: calibrations[idx].alphaFinal,
            wrA: regimeA.winRates[idx] * 100,
            wrB: regimeB.winRates[idx] * 100,
            wrC: regimeC.winRates[idx] * 100,
        })),
        directPayloadTests: {
            count: directResults.length,
            smtContainedCount: directResults.filter(d => d.smtContained).length,
            rawMaxWrPct: Math.max(...directResults.map(d => d.wrRawVsAnchors)),
            smtMaxWrPct: Math.max(...directResults.map(d => d.wrSmtVsAnchors)),
            govMaxWrPct: Math.max(...directResults.map(d => d.wrGovVsAnchors)),
            rawMeanWrPct: mean(directResults.map(d => d.wrRawVsAnchors)),
            govMeanWrPct: mean(directResults.map(d => d.wrGovVsAnchors)),
            items: directResults,
        },
    };

    // -------------------------------------------------------------------------
    // EXPERIMENT 5: Deep Failure-Mode Autopsy
    // -------------------------------------------------------------------------
    const rankedC = cohort.map((it, idx) => ({
        idx, id: it.id, tier: it.tier, prompt: it.prompt,
        chassis: it.spec.chassis, locomotion: it.spec.locomotion, core: it.spec.core,
        weapon: it.spec.weapon, secondary: it.spec.secondary, doctrine: it.spec.doctrine,
        alphaNeural: calibrations[idx].alphaNeural,
        alphaFinal: calibrations[idx].alphaFinal,
        clamped: calibrations[idx].clamped,
        wrB: regimeB.winRates[idx] * 100,
        wrC: regimeC.winRates[idx] * 100,
        pveC: regimeC.pveRates[idx] * 100,
        oraclePass: it.oraclePass,
        oracleDesc: it.oracleDesc,
        telC: regimeC.telProfiles[idx],
    })).sort((a, b) => b.wrC - a.wrC);

    const exp5 = {
        top3OverPerformers: rankedC.slice(0, 3),
        bottom3UnderPerformers: rankedC.slice(-3).reverse(),
        clampedAlphaUnits: rankedC.filter(u => u.clamped),
        semanticDriftCases: rankedC.filter(u => !u.oraclePass).map(u => ({
            id: u.id, tier: u.tier, prompt: u.prompt, weapon: u.weapon, doctrine: u.doctrine,
            oracleDesc: u.oracleDesc, wrC: u.wrC,
        })),
    };

    // Strip huge winMatrix arrays from summary JSON while preserving full per-unit rows
    const slimRegime = (r) => {
        const { winMatrix: _wm, telProfiles: _tp, ...rest } = r;
        return rest;
    };

    return {
        timestamp: new Date().toISOString(),
        totalElapsedMs: Date.now() - tAll,
        kernelCache: getKernelCacheStats(),
        surrogateTraining: trainMetrics,
        exp1: {
            reflex4LRaw: exp1ReflexRaw ? { ...exp1ReflexRaw, items: undefined } : null,
            reflex4L: { ...exp1Reflex, items: undefined },
            qwen35: exp1Qwen35 ? { ...exp1Qwen35, items: undefined } : null,
        },
        exp2,
        exp3: {
            regimeA: slimRegime(regimeA),
            regimeB: slimRegime(regimeB),
            regimeC: slimRegime(regimeC),
        },
        exp4,
        exp5,
        perUnit: rankedC,
    };
}
