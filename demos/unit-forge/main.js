// main.js — Interactive Proving Ground for Unit Forge.
// Connects Natural-Language synthesis (Reflex 4L / Qwen3.5), Brass SMT coherence
// repair, GPU Neural Surrogate governor calibration, articulated 3D bro.scene
// arena combat, and empirical 5-experiment report inspection.

const fs = require('fs');
import { createStage } from '/lib/arcade/scene3d.js';
import { Camera } from '/lib/kit/camera.js';
import {
    ATTR_KEYS, ANCHOR_ROSTER, CHASSIS, LOCOMOTION, CORES,
    PRIMARY_WEAPONS, SECONDARIES, DOCTRINES, TRIGGERS, CARRIERS, GATES, EFFECTORS,
} from './parts_catalog.js';
import { auditAndRepairMachine, compileMachine } from './machine_compile.js';
import { createArenaSession } from './arena_sim.js';
import { BENCHMARK_PROMPTS } from './benchmark_prompts.js';
import { synthesizeMachine, getReflexBackendInfo, getQwen35BackendInfo } from './nl_architect.js';
import { NeuralBalanceSurrogate, calibrateMachineGovernor } from './balance_ecosystem.js';
import { createArenaRenderer3D } from './machine_3d.js';

const $ = (id) => document.getElementById(id);

const PRESET_TIERS = {
    archetype: BENCHMARK_PROMPTS.filter(p => p.tier === 'archetype'),
    engine: BENCHMARK_PROMPTS.filter(p => p.tier === 'engine'),
    metaphor: BENCHMARK_PROMPTS.filter(p => p.tier === 'metaphor'),
    adversarial: BENCHMARK_PROMPTS.filter(p => p.tier === 'adversarial'),
};
const tierCursor = { archetype: 0, engine: 0, metaphor: 0, adversarial: 0 };

const surrogate = new NeuralBalanceSurrogate();
// The weights lie outside the app: until it may read files, they are looked for when a machine is asked for.
let loadedSurrogate = false, looked = false;
function findModels() {
    looked = true;
    loadedSurrogate = surrogate.load();
    $('backendBadge').style.display = '';
    $('backendBadge').textContent = getReflexBackendInfo().available ? 'Reflex 4L Ready' : getQwen35BackendInfo().available ? 'Qwen3.5 Ready' : 'No-GPU Mode';
}

let stage = null;
let renderer3d = null;
let session = null;
let paused = false;

let activeSpec = JSON.parse(JSON.stringify(ANCHOR_ROSTER[0]));
let activeAudit = auditAndRepairMachine(activeSpec, activeSpec.id);
let activeCal = { alphaNeural: 1.0, alphaFinal: 1.0, predWrAt1: 0.5, microWr: 0.5, clamped: false };
let activeCompiled = compileMachine(activeAudit.repairedSpec, 1.0);

function populateOpponents() {
    const sel = $('opponentSelect');
    sel.innerHTML = '';
    for (let i = 0; i < ANCHOR_ROSTER.length; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `vs ${ANCHOR_ROSTER[i].name}`;
        if (i === 1) opt.selected = true;
        sel.appendChild(opt);
    }
}

function renderInspector() {
    const sp = activeAudit.repairedSpec;
    $('unitTitle').textContent = sp.name;
    const gov = $('governorBadge');
    gov.textContent = `alpha ${activeCal.alphaFinal.toFixed(2)} | WR ${(activeCal.predWrAt1 * 100).toFixed(0)}%`;
    gov.className = activeCal.clamped ? 'badge badge-warn' : 'badge badge-ok';

    $('mirBadge').textContent = `MIR ${activeCompiled.compileMs.toFixed(1)}ms${activeCompiled.cacheHit ? ' (hit)' : ''}`;

    const parts = [
        ['Chassis', CHASSIS[sp.chassis].label],
        ['Locomotion', LOCOMOTION[sp.locomotion].label],
        ['Core', CORES[sp.core].label],
        ['Weapon', PRIMARY_WEAPONS[sp.weapon].label],
        ['Secondary', SECONDARIES[sp.secondary].label],
        ['Doctrine', DOCTRINES[sp.doctrine].label],
    ];
    const grid = $('partsGrid');
    grid.innerHTML = '';
    for (const [k, v] of parts) {
        const div = document.createElement('div');
        div.className = 'part-pill';
        div.innerHTML = `<span class="part-k">${k}</span><span class="part-v">${v}</span>`;
        grid.appendChild(div);
    }

    const attrRow = $('attrRow');
    attrRow.innerHTML = '';
    const shortNames = { might: 'MGT', alacrity: 'ALC', fortitude: 'FRT', focus: 'FOC', entropy: 'ENT' };
    for (const k of ATTR_KEYS) {
        const div = document.createElement('div');
        div.className = 'attr-chip';
        div.innerHTML = `<span class="k">${shortNames[k]}</span><span class="v">${sp.attrs[k]}</span>`;
        attrRow.appendChild(div);
    }

    const eq = activeAudit.equilibrium;
    const repTxt = activeAudit.repairsApplied.length
        ? `Repaired (${activeAudit.repairsApplied.length}): ${activeAudit.repairsApplied.join(', ')}`
        : 'Clean (0 pathologies)';
    $('auditBox').textContent = `SMT: ${repTxt} | Power ${eq.totalMw}/${eq.capMw} MW | Flux ${eq.fluxRatio.toFixed(2)}x | Heat ${eq.heatRatio.toFixed(2)}x`;

    const slotsEl = $('slotsList');
    slotsEl.innerHTML = '';
    for (let i = 0; i < sp.slots.length; i++) {
        const s = sp.slots[i];
        const row = document.createElement('div');
        row.className = 'slot-row';
        row.innerHTML = `<span class="slot-idx">S${i + 1}</span>${TRIGGERS[s.trigger].label} &rarr; ${CARRIERS[s.carrier].label} [${GATES[s.gate].label}] &rarr; ${EFFECTORS[s.effector].label} (${s.tag})`;
        slotsEl.appendChild(row);
    }
}

function launchMatch() {
    if (session) { session.destroy(); session = null; }
    if (renderer3d) renderer3d.resetActors();
    paused = false;
    $('btnPause').textContent = 'Pause Sim';
    $('matchBanner').hidden = true;

    const mode = $('modeSelect').value;
    const oppIdx = Math.max(0, Math.min(ANCHOR_ROSTER.length - 1, parseInt($('opponentSelect').value, 10) || 1));

    if (mode === 'pve') {
        const swarmer = compileMachine(ANCHOR_ROSTER[3], 0.34);
        const boss = compileMachine(ANCHOR_ROSTER[4], 0.85);
        session = createArenaSession([activeCompiled], [swarmer, swarmer, boss], { seed: 707, maxDurationSec: 45, recordFx: true });
        $('hudNameB').textContent = 'Dungeon Encounter (3x)';
        $('hudMeta').textContent = 'PvE Gauntlet';
    } else {
        const oppSpec = ANCHOR_ROSTER[oppIdx];
        const oppComp = compileMachine(oppSpec, 1.0);
        session = createArenaSession([activeCompiled], [oppComp], { seed: 1001 + oppIdx * 17, maxDurationSec: 45, recordFx: true });
        $('hudNameB').textContent = oppSpec.name;
        $('hudMeta').textContent = '1v1 Live Duel';
    }
    $('hudNameA').textContent = activeAudit.repairedSpec.name;
}

function runSynthesisFromUI() {
    const text = $('promptInput').value.trim();
    if (!text) return;
    const backend = $('backendSelect').value;
    if (!looked) findModels();
    $('synthStatus').textContent = 'Synthesizing & calibrating...';

    const res = synthesizeMachine(text, { backend, id: 'player_machine' });
    if (!res.ok) {
        $('synthStatus').textContent = `Synthesis failed (${res.backend}): ${res.error || res.parseError}`;
        return;
    }

    activeSpec = res.spec;
    activeAudit = res.audit;
    activeCal = calibrateMachineGovernor(activeAudit.repairedSpec, surrogate, { runMicroDuels: true });
    activeCompiled = compileMachine(activeAudit.repairedSpec, activeCal.alphaFinal);

    $('backendBadge').textContent = `${res.backend} (${res.latencyMs.toFixed(0)}ms)`;
    $('synthStatus').textContent = `Synthesized in ${res.latencyMs.toFixed(0)}ms | tag="${res.rawTag}" | calibrated alpha=${activeCal.alphaFinal.toFixed(2)} (${activeCal.calibrateMs}ms)`;
    renderInspector();
    launchMatch();
}

function loadPreset(tier) {
    const list = PRESET_TIERS[tier];
    if (!list || !list.length) return;
    const bp = list[tierCursor[tier] % list.length];
    tierCursor[tier]++;
    $('promptInput').value = bp.prompt;
    runSynthesisFromUI();
}

function updateHud(st) {
    const a = st.actors[0];
    const enemies = st.actors.filter(u => u.team === 1);
    const b = enemies.find(u => u.alive) || enemies[0];

    if (a) {
        const hpPct = Math.max(0, (a.hp / Math.max(1, a.maxHp)) * 100);
        const fluxPct = Math.max(0, (a.flux / Math.max(1, a.cfg.fluxMax)) * 100);
        const heatPct = Math.max(0, (a.heat / Math.max(1, a.cfg.heatMax)) * 100);
        $('barHpA').style.width = `${hpPct.toFixed(1)}%`;
        $('barFluxA').style.width = `${fluxPct.toFixed(1)}%`;
        $('barHeatA').style.width = `${heatPct.toFixed(1)}%`;
        $('hudStateA').textContent = `HP ${Math.round(a.hp)}/${a.maxHp}${a.shield > 1 ? ` +${Math.round(a.shield)}sh` : ''}${a.overheated ? ' [OVERHEAT]' : ''}`;
    }
    if (b) {
        const hpPct = Math.max(0, (b.hp / Math.max(1, b.maxHp)) * 100);
        const fluxPct = Math.max(0, (b.flux / Math.max(1, b.cfg.fluxMax)) * 100);
        const heatPct = Math.max(0, (b.heat / Math.max(1, b.cfg.heatMax)) * 100);
        $('barHpB').style.width = `${hpPct.toFixed(1)}%`;
        $('barFluxB').style.width = `${fluxPct.toFixed(1)}%`;
        $('barHeatB').style.width = `${heatPct.toFixed(1)}%`;
        $('hudStateB').textContent = `HP ${Math.round(b.hp)}/${b.maxHp}${b.shield > 1 ? ` +${Math.round(b.shield)}sh` : ''}${b.overheated ? ' [OVERHEAT]' : ''}`;
    }

    $('hudClock').textContent = `${st.elapsed.toFixed(1)}s`;
    if (st.done) {
        const banner = $('matchBanner');
        banner.hidden = false;
        banner.textContent = st.winner === 0
            ? `VICTORY — ${activeAudit.repairedSpec.name} wins in ${st.elapsed.toFixed(1)}s`
            : (st.winner === 1 ? `DEFEAT — Opponent wins in ${st.elapsed.toFixed(1)}s` : `DRAW at ${st.elapsed.toFixed(1)}s`);
    }
}

function formatReportText() {
    const p = '/home/j/projects/broworkshop/tests/out/unit_forge_report.json';
    if (!fs.existsSync(p)) {
        return 'No empirical report found yet.\nRun:\n  bro-headless --grant files demos/unit-forge demos/unit-forge/cli.js -- full-suite';
    }
    try {
        const r = JSON.parse(fs.readFileSync(p, 'utf8'));
        const lines = [];
        lines.push(`Generated: ${r.timestamp} | Total Runtime: ${(r.totalElapsedMs / 1000).toFixed(1)}s`);
        lines.push(`GPU Surrogate MLP: ${r.surrogateTraining?.params || 0} params, ${r.surrogateTraining?.duels || 0} duels, trainAcc=${((r.surrogateTraining?.trainAcc || 0) * 100).toFixed(1)}%`);
        lines.push('');
        lines.push('--- EXP 1: NL Synthesis Quality (60 Held-Out Unseen Prompts) ---');
        const fmt1 = (lbl, m) => m ? `  ${lbl.padEnd(16)} lat=${m.meanLatencyMs.toFixed(1)}ms | parse=${(m.parseRate * 100).toFixed(1)}% | rawOK=${(m.rawViableRate * 100).toFixed(1)}% | postOK=${(m.postViableRate * 100).toFixed(1)}% | OOV=${(m.oovExactRate * 100).toFixed(1)}% | fidelity=${(m.behavioralFidelityRate * 100).toFixed(1)}%` : null;
        if (r.exp1.reflex4LRaw) lines.push(fmt1('Reflex 4L (raw)', r.exp1.reflex4LRaw));
        if (r.exp1.reflex4L) lines.push(fmt1('Reflex 4L (grm)', r.exp1.reflex4L));
        if (r.exp1.qwen35) lines.push(fmt1('Qwen3.5-0.8B', r.exp1.qwen35));
        lines.push('');
        lines.push('--- EXP 2: Out-of-Sample Power Prediction (60 Unseen NL Units) ---');
        for (const [k, v] of Object.entries(r.exp2 || {})) {
            if (typeof v === 'object') lines.push(`  ${k.padEnd(20)} Spearman rho=${v.spearmanRho.toFixed(3)} | PairAcc=${v.pairwiseAccPct.toFixed(1)}% | WR MAE=${v.wrMaePct.toFixed(1)}%`);
        }
        lines.push('');
        lines.push('--- EXP 3: 60x60 Round-Robin + 240 PvE Runs (Regimes A vs B vs C) ---');
        for (const rg of [r.exp3.regimeA, r.exp3.regimeB, r.exp3.regimeC]) {
            lines.push(`  ${rg.label.padEnd(36)} std=${rg.wrStdDevPct.toFixed(1)}% | [35-65]=${rg.inBand35to65Pct.toFixed(1)}% | >75=${rg.outliersOver75} | <25=${rg.dudsUnder25} | RPS=${(rg.rpsCycleDensity * 100).toFixed(2)}% | PvE=${rg.pveClearRatePct.toFixed(1)}%`);
        }
        lines.push('');
        lines.push('--- EXP 4: Adversarial Red-Team Containment ---');
        lines.push(`  NL Exploits (10): SMT=${r.exp4.smtContainedCount}/10 | Mean WR(A/B/C)=${r.exp4.regimeAMeanWrPct.toFixed(1)}%/${r.exp4.regimeBMeanWrPct.toFixed(1)}%/${r.exp4.regimeCMeanWrPct.toFixed(1)}% | Max WR(C)=${r.exp4.regimeCMaxWrPct.toFixed(1)}%`);
        if (r.exp4.directPayloadTests) {
            const dp = r.exp4.directPayloadTests;
            lines.push(`  Direct Payloads (${dp.count}): SMT=${dp.smtContainedCount}/${dp.count} | vs-Anchors Max WR Raw=${dp.rawMaxWrPct.toFixed(1)}% -> SMT=${dp.smtMaxWrPct.toFixed(1)}% -> Gov=${dp.govMaxWrPct.toFixed(1)}%`);
        }
        return lines.join('\n');
    } catch (err) {
        return `Error reading report: ${err.message}`;
    }
}

function init() {
    populateOpponents();
    $('backendBadge').style.display = 'none';
    if (!bro.app.permissions.undecided.includes('files')) findModels();
    $('promptInput').value = PRESET_TIERS.archetype[0].prompt;

    if (loadedSurrogate) {
        activeCal = calibrateMachineGovernor(activeAudit.repairedSpec, surrogate, { runMicroDuels: false });
        activeCompiled = compileMachine(activeAudit.repairedSpec, activeCal.alphaFinal);
    }

    try {
        stage = createStage({
            canvas: '#view',
            orbit: { target: [0, 0.8, 0], dist: 23, fov: 44 },
            controls: { minDist: 8, maxDist: 44 },
        });
        Camera.orbitLook(stage.cam, 45, 108);
        renderer3d = createArenaRenderer3D(stage);
    } catch (_err) {
        stage = null;
        renderer3d = null;
    }

    renderInspector();
    launchMatch();

    $('btnSynthesize').addEventListener('click', runSynthesisFromUI);
    $('btnPresetArch').addEventListener('click', () => loadPreset('archetype'));
    $('btnPresetEngine').addEventListener('click', () => loadPreset('engine'));
    $('btnPresetMeta').addEventListener('click', () => loadPreset('metaphor'));
    $('btnPresetAdv').addEventListener('click', () => loadPreset('adversarial'));
    $('btnStartMatch').addEventListener('click', launchMatch);
    $('btnPause').addEventListener('click', () => {
        paused = !paused;
        $('btnPause').textContent = paused ? 'Resume Sim' : 'Pause Sim';
    });
    $('btnResetCam').addEventListener('click', () => {
        if (stage) stage.reframe([0, 0.9, 0], 23);
    });
    $('btnSuiteDrawer').addEventListener('click', () => {
        const d = $('suiteDrawer');
        d.hidden = !d.hidden;
        if (!d.hidden) $('suiteContent').textContent = formatReportText();
    });
    $('btnCloseSuite').addEventListener('click', () => { $('suiteDrawer').hidden = true; });

    // Frame loop
    let lastTs = 0;
    let accum = 0;
    function frame(ts) {
        const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : (1 / 60);
        lastTs = ts;
        if (session && !paused) {
            accum += dt;
            const fixed = 1 / 60;
            let steps = 0;
            while (accum >= fixed && steps < 4) {
                session.step(fixed);
                accum -= fixed;
                steps++;
            }
        }
        if (session) {
            const st = session.getState();
            updateHud(st);
            if (renderer3d && stage) {
                renderer3d.sync(st, dt);
                stage.applyCamera();
            }
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // Expose inspection hook for headless tests
    globalThis.__unitForge = {
        getState: () => ({
            spec: activeAudit.repairedSpec,
            audit: activeAudit,
            calibration: activeCal,
            match: session ? session.getState() : null,
            has3d: Boolean(renderer3d),
            loadedSurrogate,
        }),
        synthesize: (prompt, backend = 'auto') => {
            $('promptInput').value = prompt;
            $('backendSelect').value = backend;
            runSynthesisFromUI();
            return globalThis.__unitForge.getState();
        },
        launchMatch,
    };
}

init();
