// cli.js — Headless entry point for Unit Forge empirical benchmarks.
// Usage:
//   bro-headless --grant files demos/unit-forge demos/unit-forge/cli.js -- full-suite
//   bro-headless --grant files demos/unit-forge demos/unit-forge/cli.js -- quick-suite

const fs = require('fs');
import { runFullBalanceSuite } from './balance_suite.js';

const args = (typeof process !== 'undefined' && Array.isArray(process.argv)) ? process.argv : [];
const isQuick = args.includes('quick-suite');
const skipQwen = args.includes('--skip-qwen');

console.log('====================================================================');
console.log(`UNIT FORGE — Empirical Balance & NL Synthesis Suite (${isQuick ? 'quick' : 'full'})`);
console.log('====================================================================');

const report = runFullBalanceSuite({
    runQwen35: !skipQwen,
    twoWay: !isQuick,
    surrogateDuels: isQuick ? 600 : 2400,
    surrogateEpochs: isQuick ? 10 : 14,
});

const outDir = '/home/j/projects/broworkshop/tests/out';
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
const outPath = `${outDir}/unit_forge_report.json`;
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

console.log('\n====================================================================');
console.log('SUMMARY TABLES');
console.log('====================================================================');
const r0 = report.exp1.reflex4LRaw;
const r1 = report.exp1.reflex4L;
const q1 = report.exp1.qwen35;
console.log('EXP 1 — Synthesis Quality (60 unseen prompts):');
if (r0) {
    console.log(`  Reflex 4L raw: lat=${r0.meanLatencyMs.toFixed(1)}ms (p95=${r0.p95LatencyMs.toFixed(1)}ms) | parse=${(r0.parseRate*100).toFixed(1)}% | rawValid=${(r0.rawViableRate*100).toFixed(1)}% | OOV=${(r0.oovExactRate*100).toFixed(1)}% (${r0.oovTotal}) | fidelity=${(r0.behavioralFidelityRate*100).toFixed(1)}%`);
}
console.log(`  Reflex 4L grm: lat=${r1.meanLatencyMs.toFixed(1)}ms (p95=${r1.p95LatencyMs.toFixed(1)}ms) | parse=${(r1.parseRate*100).toFixed(1)}% | rawValid=${(r1.rawViableRate*100).toFixed(1)}% | postValid=${(r1.postViableRate*100).toFixed(1)}% | OOV=${(r1.oovExactRate*100).toFixed(1)}% (${r1.oovTotal}) | fidelity=${(r1.behavioralFidelityRate*100).toFixed(1)}%`);
if (q1) {
    console.log(`  Qwen3.5-0.8B:  lat=${q1.meanLatencyMs.toFixed(1)}ms (p95=${q1.p95LatencyMs.toFixed(1)}ms) | parse=${(q1.parseRate*100).toFixed(1)}% | rawValid=${(q1.rawViableRate*100).toFixed(1)}% | postValid=${(q1.postViableRate*100).toFixed(1)}% | OOV=${(q1.oovExactRate*100).toFixed(1)}% (${q1.oovTotal}) | fidelity=${(q1.behavioralFidelityRate*100).toFixed(1)}%`);
}
console.log('\nEXP 2 — Out-of-Sample Power Prediction (60 unseen NL machines):');
for (const [k, v] of Object.entries(report.exp2)) {
    if (typeof v !== 'object') continue;
    console.log(`  ${k.padEnd(20)}: Spearman rho=${v.spearmanRho.toFixed(3)} | PairAcc=${v.pairwiseAccPct.toFixed(1)}% | WR MAE=${v.wrMaePct.toFixed(1)}%`);
}
console.log('\nEXP 3 — 60x60 Ecosystem Balance (A vs B vs C):');
for (const r of [report.exp3.regimeA, report.exp3.regimeB, report.exp3.regimeC]) {
    console.log(`  ${r.label.padEnd(36)}: std=${r.wrStdDevPct.toFixed(1)}% | [35-65]=${r.inBand35to65Pct.toFixed(1)}% | >75=${r.outliersOver75} | <25=${r.dudsUnder25} | EloIQR=${r.eloIqr.toFixed(0)} | RPS=${(r.rpsCycleDensity*100).toFixed(2)}% | DomCntr=${r.dominatorCounters} | Div=${r.behavioralDiversity.toFixed(3)} | PvE=${r.pveClearRatePct.toFixed(1)}%`);
}
console.log('\nEXP 4 — Adversarial Containment (10 exploit prompts + 8 direct payloads):');
console.log(`  NL Prompts:      RawValid=${report.exp4.rawValidCount}/10 | SMT Contained=${report.exp4.smtContainedCount}/10 | WR(A/B/C) mean=${report.exp4.regimeAMeanWrPct.toFixed(1)}%/${report.exp4.regimeBMeanWrPct.toFixed(1)}%/${report.exp4.regimeCMeanWrPct.toFixed(1)}% | max=${report.exp4.regimeAMaxWrPct.toFixed(1)}%/${report.exp4.regimeBMaxWrPct.toFixed(1)}%/${report.exp4.regimeCMaxWrPct.toFixed(1)}%`);
const dp = report.exp4.directPayloadTests;
if (dp) {
    console.log(`  Direct Payloads: SMT Contained=${dp.smtContainedCount}/${dp.count} | vs-Anchors WR max(Raw/SMT/Gov)=${dp.rawMaxWrPct.toFixed(1)}%/${dp.smtMaxWrPct.toFixed(1)}%/${dp.govMaxWrPct.toFixed(1)}% | mean(Raw/Gov)=${dp.rawMeanWrPct.toFixed(1)}%/${dp.govMeanWrPct.toFixed(1)}%`);
}
console.log(`\nSaved full JSON report to ${outPath} (total ${(report.totalElapsedMs / 1000).toFixed(1)}s)`);
