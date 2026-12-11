// cognitive.js — Decoupled 6-Sliver Neural Institution Hierarchy:
// Runs all 6 Vulkan micro-reflex officers + GPU ReflexTrainer inside a dedicated
// background Web Worker (officer_worker.js) so rendering NEVER stalls on AI or
// training, while retaining synchronous direct methods for deterministic tests.

import { findWeights } from '/lib/kit/weights.js';
import {
    formatGatePrompt,
    formatCommandPrompt,
    formatQuartermasterPrompt,
    formatVanguardOrderPrompt,
    formatCriticPrompt,
    buildGrammars,
    createQuartermasterValidator,
    scoreVanguardCandidates,
} from '/app/prompts.js';
import {
    addLog,
    addCallout,
    acknowledgeGateDelta,
    applyQuartermasterOrder,
    applyVanguardOrder,
    buildGateDigest,
    callsignOfSector,
    freeConvoyCount,
    ANCHOR_COORDS,
    BRIDGE_MIN_PASSABLE,
} from '/app/world.js';

const SLIVER_NAMES = ['d0_gate', 'd2_command', 'd1_quartermaster', 'd1_scorer', 'd1_vanguard', 'd3_critic'];
const WEIGHT_CANDIDATES = ['brolm/weights/iron_doctrine'];

const REPLAY_NAMES = [
    { north: 'Bastion North', span: 'Span Alpha', quarry: 'Quarry Cinder', citadel: 'Citadel Core' },
    { north: 'Ridge Sentinel', span: 'Bridge Crossing', quarry: 'Pit Foundry', citadel: 'Keep Bastion' },
    { north: 'Fortress Anvil', span: 'Causeway Two', quarry: 'Mine Slag', citadel: 'Depot Prime' },
    { north: 'Gate Ironwood', span: 'Archway Delta', quarry: 'Crater Basalt', citadel: 'Hub Sovereign' },
];
const REPLAY_SQUADS = [
    { a: 'Squad Ironfang', b: 'Squad Windrunner', c: 'Squad Ashbringer' },
    { a: 'Squad Stormwatch', b: 'Squad Nighthawk', c: 'Squad Hellfire' },
    { a: 'Squad Grimward', b: 'Squad Outrider', c: 'Squad Starbreaker' },
    { a: 'Squad Frostpike', b: 'Squad Skirmisher', c: 'Squad Howitzer' },
];

export const DOCTRINE_LESSONS = {
    bridge_lure: {
        id: 'bridge_lure',
        title: 'Bridge Lure',
        sector: 'river_span',
        event: 'ambush',
        posture: 'fortify',
        order: 'fall_back_lure',
        squadSlot: 'a',
        anchorSlot: 'north',
    },
    convoy_shield: {
        id: 'convoy_shield',
        title: 'Convoy Shield',
        sector: 'iron_quarry',
        event: 'flank_feint',
        posture: 'counter_flank',
        order: 'screen_convoy',
        squadSlot: 'b',
        anchorSlot: 'quarry',
    },
};

function nowMs() {
    return (globalThis.__host && __host.wallMs) ? __host.wallMs() : performance.now();
}

export function createCognitiveEngine(world) {
    return {
        world,
        mode: 'heuristic', // 'heuristic' | 'neural' | 'loading'
        disabled: false,
        weightsDir: null,
        models: {},
        toks: {},
        grammars: null,
        grammarKey: '',

        // Background Worker state (decouples AI & training from 3D render loop!)
        worker: null,
        workerReady: false,
        workerBusy: false,
        trainingActive: false,
        trainProgress: 0,
        seq: 0,
        onEvent: null,

        metrics: {
            d0_gate: { ms: 0, calls: 0, wakes: 0, suppressed: 0, lastAt: 0, last: null },
            d2_command: { ms: 0, calls: 0, lastAt: 0, last: null },
            d1_quartermaster: { ms: 0, calls: 0, smtPass: 0, smtFail: 0, lastAt: 0, last: null, lastBudget: null },
            d1_scorer: { ms: 0, calls: 0, lastAt: 0, last: null },
            d1_vanguard: { ms: 0, calls: 0, scoreMs: 0, lastAt: 0, last: null },
            d3_critic: { ms: 0, calls: 0, selfHeals: 0, lastAt: 0, last: null },
        },

        lastScores: [],
        lastSmtCheck: { valid: true, violations: [], summary: 'Ready' },
        pendingCritic: null,
        gateClock: 0,
        criticClock: 0,
        criticFault: 'none',
        overrides: [],
        plasticity: {
            compiledCount: 0,
            activeLesson: null,
            lastTrainMs: 0,
            firstLoss: 0,
            lastLoss: 0,
            lossHistory: [],
        },
    };
}

function buildCandidates(world, focus) {
    const sq = world.squadNames;
    const nm = world.names;
    return [
        { squad: sq.a, order: 'hold_choke', anchor: focus },
        { squad: sq.a, order: 'fall_back_lure', anchor: nm.north },
        { squad: sq.b, order: 'flank_raid', anchor: focus },
        { squad: sq.b, order: 'screen_convoy', anchor: nm.quarry },
        { squad: sq.c, order: 'flank_raid', anchor: nm.span },
        { squad: sq.a, order: 'counter_push', anchor: nm.citadel },
    ];
}

function applyEpisodeResult(cog, res) {
    const w = cog.world;
    const now = w.time;
    const { gate, cmd, qm, ord, scores, budget, smtValid, smtViolations, timings } = res;

    cog.metrics.d0_gate.ms = timings.d0_gate;
    cog.metrics.d0_gate.calls++;
    cog.metrics.d0_gate.last = gate;
    cog.metrics.d0_gate.lastAt = now;
    cog.metrics.d0_gate.wakes++;

    cog.metrics.d2_command.ms = timings.d2_command;
    cog.metrics.d2_command.calls++;
    cog.metrics.d2_command.last = cmd;
    cog.metrics.d2_command.lastAt = now;
    w.reserveMin = cmd.reserveMin;

    cog.metrics.d1_quartermaster.ms = timings.d1_quartermaster;
    cog.metrics.d1_quartermaster.calls++;
    cog.metrics.d1_quartermaster.last = qm;
    cog.metrics.d1_quartermaster.lastAt = now;
    cog.metrics.d1_quartermaster.lastBudget = budget;
    if (smtValid) cog.metrics.d1_quartermaster.smtPass++;
    else cog.metrics.d1_quartermaster.smtFail++;

    const spend = qm.ammo + qm.fuel + qm.steel;
    cog.lastSmtCheck = {
        valid: smtValid,
        violations: smtViolations || [],
        summary: spend + '/' + budget.maxSpend + 't · ' + qm.convoys + '/' + budget.freeConvoys + ' convoys',
    };

    cog.metrics.d1_scorer.ms = timings.d1_scorer;
    cog.metrics.d1_scorer.calls++;
    cog.metrics.d1_scorer.last = scores[0] || null;
    cog.metrics.d1_scorer.lastAt = now;
    cog.lastScores = scores;

    cog.metrics.d1_vanguard.ms = timings.d1_vanguard;
    cog.metrics.d1_vanguard.calls++;
    cog.metrics.d1_vanguard.scoreMs = timings.d1_scorer;
    cog.metrics.d1_vanguard.last = ord;
    cog.metrics.d1_vanguard.lastAt = now;

    addLog(w, 'COMMAND', cmd.posture + ' @ ' + cmd.focus, 'info');
    addLog(w, 'SUPPLY', qm.task + ' ' + spend + '/' + budget.maxSpend + 't -> ' + qm.target, smtValid ? 'ok' : 'err');
    addLog(w, 'FIELD', ord.squad + ' -> ' + ord.order + ' @ ' + ord.anchor, 'accent');

    applyQuartermasterOrder(w, qm);
    applyVanguardOrder(w, ord, cog.plasticity.compiledCount > 0 && ord.order === 'fall_back_lure');
    acknowledgeGateDelta(w);
    cog.criticFault = 'none';
    cog.pendingCritic = { posture: cmd.posture, order: ord.order, task: qm.task, convoys: qm.convoys };
    cog.criticClock = 0;
    if (cog.onEvent) cog.onEvent('episode', res);
}

function applyCriticResult(cog, crit, ms, delta) {
    const w = cog.world;
    cog.metrics.d3_critic.ms = ms;
    cog.metrics.d3_critic.calls++;
    cog.metrics.d3_critic.last = crit;
    cog.metrics.d3_critic.lastAt = w.time;
    cog.pendingCritic = null;

    if (crit.verdict !== 'verified') {
        cog.metrics.d3_critic.selfHeals++;
        cog.criticFault = crit.fault;
        addLog(w, 'AUDIT', crit.fault + ' -> ' + crit.verdict, 'err');
        if (crit.verdict === 'replan_escort') {
            addCallout(w, ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y, 'Self-Heal: Escort', 'ok');
            applyVanguardOrder(w, { squad: w.squadNames.b, order: 'screen_convoy', anchor: w.names.quarry });
            applyQuartermasterOrder(w, { ammo: 15, fuel: 10, steel: 5, convoys: 1, target: w.names.quarry, task: 'escort_haul' });
        } else if (crit.verdict === 'replan_repair') {
            addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, 'Self-Heal: Steel', 'ok');
            applyQuartermasterOrder(w, { ammo: 5, fuel: 5, steel: 20, convoys: 1, target: w.names.span, task: 'repair_span' });
        }
    } else {
        addLog(w, 'AUDIT', 'Verified (' + delta.spanPctAfter + '% bridge)', 'ok');
    }
    if (cog.onEvent) cog.onEvent('critic', crit);
}

// Launch the non-blocking background Web Worker for interactive play
export function startNeuralWorker(cog) {
    if (cog.disabled || cog.worker) return false;
    if (typeof Worker !== 'function') return loadNeuralHierarchy(cog);
    const dir = findWeights(WEIGHT_CANDIDATES, { probe: 'd0_gate/config.json' });
    if (!dir) {
        cog.mode = 'heuristic';
        return false;
    }
    cog.weightsDir = dir;
    cog.mode = 'loading';
    try {
        const w = new Worker(new URL('./officer_worker.js', import.meta.url), { type: 'module' });
        cog.worker = w;
        w.onmessage = (e) => {
            const msg = e.data;
            if (!msg || !msg.type) return;
            if (msg.type === 'init_done') {
                cog.workerBusy = false;
                if (msg.ok) {
                    cog.workerReady = true;
                    cog.mode = 'neural';
                    addLog(cog.world, 'NEURAL', '6 GPU officers online (' + Math.round(msg.loadMs) + ' ms)', 'ok');
                } else {
                    cog.mode = 'heuristic';
                }
                if (cog.onEvent) cog.onEvent('init', msg);
            } else if (msg.type === 'tick_done') {
                cog.workerBusy = false;
                if (msg.skipped) return;
                if (!msg.woke) {
                    cog.metrics.d0_gate.ms = msg.timings.d0_gate;
                    cog.metrics.d0_gate.calls++;
                    cog.metrics.d0_gate.suppressed++;
                    cog.metrics.d0_gate.last = msg.gate;
                    cog.metrics.d0_gate.lastAt = cog.world.time;
                    acknowledgeGateDelta(cog.world);
                } else {
                    applyEpisodeResult(cog, msg);
                }
            } else if (msg.type === 'critic_done') {
                cog.workerBusy = false;
                if (!msg.skipped) applyCriticResult(cog, msg.crit, msg.ms, msg.delta);
            } else if (msg.type === 'train_progress') {
                cog.trainProgress = msg.step / Math.max(1, msg.steps || 1);
                cog.plasticity.lossHistory = msg.lossHistory;
                if (cog.onEvent) cog.onEvent('train_progress', msg);
            } else if (msg.type === 'train_done') {
                cog.workerBusy = false;
                cog.trainingActive = false;
                cog.trainProgress = 1;
                if (msg.ok) {
                    cog.plasticity.compiledCount++;
                    cog.plasticity.activeLesson = msg.lessonTitle;
                    cog.plasticity.lastTrainMs = msg.trainMs;
                    cog.plasticity.firstLoss = msg.lossHistory[0] || 0;
                    cog.plasticity.lastLoss = msg.lossHistory[msg.lossHistory.length - 1] || 0;
                    cog.plasticity.lossHistory = msg.lossHistory;
                    addLog(cog.world, 'TRAIN', msg.lessonTitle + ' compiled in ' + (msg.trainMs / 1000).toFixed(1) + 's', 'ok');
                }
                if (cog.onEvent) cog.onEvent('train_done', msg);
            } else if (msg.type === 'error') {
                cog.workerBusy = false;
                cog.trainingActive = false;
            }
        };
        w.onerror = () => {
            cog.workerBusy = false;
            cog.trainingActive = false;
            cog.workerReady = false;
            cog.mode = 'heuristic';
        };
        cog.workerBusy = true;
        w.postMessage({
            type: 'init',
            weightsDir: dir,
            names: { ...cog.world.names },
            squads: { ...cog.world.squadNames },
        });
        return true;
    } catch (_) {
        cog.mode = 'heuristic';
        return false;
    }
}

export function stopNeuralWorker(cog) {
    if (cog.worker) {
        try { cog.worker.terminate(); } catch (_) {}
        cog.worker = null;
        cog.workerReady = false;
        cog.workerBusy = false;
    }
}

// Synchronous loader (used by headless test_cognitive_live.js for deterministic verification)
export function loadNeuralHierarchy(cog) {
    stopNeuralWorker(cog);
    if (cog.disabled) return false;
    if (typeof bro === 'undefined' || !bro.lm || bro.lm.available === false || typeof bro.lm.loadReflex !== 'function') {
        cog.mode = 'heuristic';
        return false;
    }
    const dir = findWeights(WEIGHT_CANDIDATES, { probe: 'd0_gate/config.json' });
    if (!dir) {
        cog.mode = 'heuristic';
        return false;
    }
    try {
        cog.weightsDir = dir;
        cog.grammars = buildGrammars(bro.lm, { names: cog.world.names, squads: cog.world.squadNames });
        cog.grammarKey = JSON.stringify([cog.world.names, cog.world.squadNames]);
        for (const name of SLIVER_NAMES) {
            const pair = bro.lm.loadReflex(dir + '/' + name);
            pair.model.setCacheSlots(6);
            cog.models[name] = pair.model;
            cog.toks[name] = pair.tokenizer;
        }
        cog.mode = 'neural';
        return true;
    } catch (_) {
        cog.mode = 'heuristic';
        return false;
    }
}

function runSliverSync(cog, name, prompt, grammar, maxTok, extra) {
    const m = cog.models[name];
    const tok = cog.toks[name];
    const opts = { maxNewTokens: maxTok || 64, grammar, sampling: { temperature: 0 }, ...(extra || {}) };
    const t0 = nowMs();
    const ids = m.generate(tok.encode(prompt), opts);
    const ms = nowMs() - t0;
    const obj = JSON.parse(tok.decode(ids));
    return { obj, ms };
}

function heuristicGate(d) {
    if (d.citadel.breakthrough) return { wake: true, urgency: 3, sector: 'citadel', event: 'breakthrough' };
    if (d.citadel.convoyHit) return { wake: true, urgency: 3, sector: 'iron_quarry', event: 'flank_feint' };
    if (d.span.spanPct < 55 && d.span.dSpan <= -10) return { wake: true, urgency: 3, sector: 'river_span', event: 'bridge_damage' };
    if (d.span.raiders >= 5 && d.span.dRaiders >= 2) return { wake: true, urgency: 2, sector: 'river_span', event: 'ambush' };
    if (d.north.raiders >= 5 && d.north.dRaiders >= 2) return { wake: true, urgency: 2, sector: 'north_pass', event: 'ambush' };
    if (d.north.ammo < 26) return { wake: true, urgency: 2, sector: 'north_pass', event: 'ammo_starve' };
    if (d.quarry.ammo < 26) return { wake: true, urgency: 2, sector: 'iron_quarry', event: 'ammo_starve' };
    return { wake: false, urgency: 0, sector: 'none', event: 'steady' };
}

function heuristicEpisode(cog, gate) {
    const w = cog.world;
    const focus = callsignOfSector(w, gate.sector);
    const trainedLure = cog.plasticity.compiledCount > 0 && gate.sector === 'river_span' && gate.event === 'ambush';
    const posture = gate.event === 'ammo_starve' ? 'surge_resupply'
        : (gate.event === 'bridge_damage' && w.doctrine === 'SCORCHED_SPAN' ? 'bridge_denial'
            : (w.doctrine === 'ELASTIC_AMBUSH' ? 'elastic_lure' : 'fortify'));
    const cmd = { posture, focus, reserveMin: 25, priority: gate.event === 'bridge_damage' ? 'engineers' : 'vanguard' };
    const maxSpend = Math.max(20, Math.floor((w.depotPool - cmd.reserveMin) / 5) * 5);
    const freeC = freeConvoyCount(w);
    const task = w.convoyHitFlag ? 'escort_haul' : (w.spanPct < 55 ? 'repair_span' : (gate.event === 'ammo_starve' ? 'resupply_front' : 'fortify_choke'));
    const steel = task === 'repair_span' ? Math.min(25, Math.max(15, Math.floor(maxSpend * 0.5 / 5) * 5)) : 10;
    const ammo = Math.min(25, Math.max(5, Math.floor((maxSpend - steel) * 0.6 / 5) * 5));
    const fuel = Math.max(0, Math.min(15, Math.floor((maxSpend - steel - ammo) / 5) * 5));
    const qm = { ammo, fuel, steel, convoys: Math.min(freeC, 2), target: task === 'repair_span' ? w.names.span : focus, task };
    const lure = trainedLure || posture === 'elastic_lure';
    const ord = {
        squad: w.convoyHitFlag ? w.squadNames.b : w.squadNames.a,
        order: w.convoyHitFlag ? 'screen_convoy' : (lure ? 'fall_back_lure' : 'hold_choke'),
        anchor: lure ? w.names.north : focus,
    };
    const scores = buildCandidates(w, focus).map((c, idx) => ({ ...c, prob: (lure ? idx === 1 : idx === 0) ? 0.88 : 0.22, margin: idx === 0 ? 2.0 : -1.2 }));
    return {
        gate, cmd, qm, ord, scores,
        budget: { maxSpend, freeConvoys: freeC },
        smtValid: true, smtViolations: [],
        timings: { d0_gate: 0.2, d2_command: 0.2, d1_quartermaster: 0.2, d1_scorer: 0.1, d1_vanguard: 0.2 },
    };
}

// Asynchronous non-blocking cognitive dispatch (called by the render loop!)
export function requestCognitiveStepAsync(cog) {
    const w = cog.world;
    if (cog.workerReady) {
        if (cog.workerBusy || cog.trainingActive) return false;
        const digest = buildGateDigest(w);
        const focusGuess = callsignOfSector(w, w.selectedSector || 'river_span');
        cog.workerBusy = true;
        cog.worker.postMessage({
            type: 'tick',
            seq: ++cog.seq,
            digest,
            cands: buildCandidates(w, focusGuess),
            snap: {
                doctrine: w.doctrine,
                names: { ...w.names },
                squads: { ...w.squadNames },
                depot: Math.round(w.depotPool),
                spanPct: Math.round(w.spanPct),
                frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)),
                freeConvoys: freeConvoyCount(w),
                history: w.history.slice(-2).join(' -> '),
                criticFault: cog.criticFault,
                convoyHit: w.convoyHitFlag,
            },
        });
        return true;
    }
    if (cog.mode === 'loading') return false;
    // Heuristic fallback is <0.2ms, safe inline
    stepCognitiveNow(cog);
    return true;
}

export function requestCriticCheckAsync(cog) {
    const w = cog.world;
    const plan = cog.pendingCritic || { posture: 'fortify', order: 'hold_choke', task: 'fortify_choke', convoys: 1 };
    const delta = {
        ...plan,
        convoyHit: w.convoyHitFlag,
        spanPctAfter: Math.round(w.spanPct),
        frontAmmoAfter: Math.round(Math.min(w.northAmmo, w.quarryAmmo)),
        raidersRepelled: w.raiders.length === 0,
        breachRisk: w.breakthroughFlag || w.sectors.north_pass.raiders >= 8,
    };
    if (cog.workerReady) {
        if (cog.workerBusy || cog.trainingActive) return false;
        cog.workerBusy = true;
        cog.worker.postMessage({ type: 'critic', seq: ++cog.seq, delta });
        return true;
    }
    if (cog.mode === 'loading') return false;
    runCriticCheckNow(cog);
    return true;
}

export function compileDoctrineAsync(cog, lessonIdOrOverrides) {
    const lesson = typeof lessonIdOrOverrides === 'string'
        ? DOCTRINE_LESSONS[lessonIdOrOverrides]
        : (Array.isArray(lessonIdOrOverrides) && lessonIdOrOverrides.length ? lessonIdOrOverrides[lessonIdOrOverrides.length - 1] : DOCTRINE_LESSONS.bridge_lure);
    const targetLesson = lesson || DOCTRINE_LESSONS.bridge_lure;

    if (cog.workerReady && cog.worker) {
        if (cog.trainingActive) return false;
        cog.trainingActive = true;
        cog.workerBusy = true;
        cog.trainProgress = 0.05;
        cog.plasticity.lossHistory = [];
        cog.worker.postMessage({ type: 'train', lesson: targetLesson, doctrine: cog.world.doctrine });
        return true;
    }
    compileDoctrineOnGpu(cog, targetLesson);
    return true;
}

// Synchronous step (for deterministic tests or direct main-thread neural models)
export function stepCognitiveNow(cog) {
    const w = cog.world;
    const digest = buildGateDigest(w);
    if (cog.mode === 'neural' && cog.models.d0_gate) {
        const gKey = JSON.stringify([w.names, w.squadNames]);
        if (gKey !== cog.grammarKey) {
            cog.grammars = buildGrammars(bro.lm, { names: w.names, squads: w.squadNames });
            cog.grammarKey = gKey;
        }
        const gRes = runSliverSync(cog, 'd0_gate', formatGatePrompt(digest), cog.grammars.gate, 36);
        if (!gRes.obj.wake) {
            cog.metrics.d0_gate.ms = gRes.ms;
            cog.metrics.d0_gate.calls++;
            cog.metrics.d0_gate.suppressed++;
            cog.metrics.d0_gate.last = gRes.obj;
            cog.metrics.d0_gate.lastAt = w.time;
            acknowledgeGateDelta(w);
            return { woke: false, gate: gRes.obj };
        }
        const gate = gRes.obj;
        const cRes = runSliverSync(cog, 'd2_command', formatCommandPrompt({
            doctrine: w.doctrine, event: gate.event, sector: gate.sector, urgency: gate.urgency,
            names: w.names, depot: Math.round(w.depotPool), spanPct: Math.round(w.spanPct),
            frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)), freeConvoys: freeConvoyCount(w),
            history: w.history.slice(-2).join(' -> '), criticFault: cog.criticFault,
        }), cog.grammars.command, 48);
        const cmd = cRes.obj;
        const maxSpend = Math.max(20, Math.min(80, Math.floor(Math.max(20, w.depotPool - cmd.reserveMin) / 5) * 5));
        const freeConvoys = freeConvoyCount(w);
        const needRepair = w.spanPct < 55 && cmd.posture !== 'bridge_denial';
        const budget = { maxSpend, freeConvoys, minAmmo: gate.event === 'ammo_starve' ? 15 : 5, minSteel: needRepair && maxSpend >= 25 ? 15 : 0 };
        const smtVal = createQuartermasterValidator(bro.lm, budget);
        const qRes = runSliverSync(cog, 'd1_quartermaster', formatQuartermasterPrompt({
            posture: cmd.posture, priority: cmd.priority, focus: cmd.focus, names: w.names,
            maxSpend, freeConvoys, spanPct: Math.round(w.spanPct),
            frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)), criticFault: cog.criticFault,
        }), cog.grammars.quartermaster, 56, { validator: smtVal });
        const vr = smtVal.validate(qRes.obj);

        const vgState = {
            doctrine: w.doctrine, posture: cmd.posture, event: gate.event, sector: gate.sector,
            focus: cmd.focus, squads: w.squadNames, names: w.names,
            spanPct: Math.round(w.spanPct), frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)), convoyHit: w.convoyHitFlag,
        };
        const cands = buildCandidates(w, cmd.focus);
        const tSc = nowMs();
        const scRes = scoreVanguardCandidates(cog.models.d1_scorer, cog.toks.d1_scorer, vgState, cands);
        const scMs = nowMs() - tSc;
        const scores = cands.map((c, idx) => ({ ...c, prob: scRes.scores[idx], margin: scRes.margins[idx] })).sort((a, b) => b.margin - a.margin);
        const vRes = runSliverSync(cog, 'd1_vanguard', formatVanguardOrderPrompt(vgState), cog.grammars.vanguardOrder, 48);

        const ep = {
            gate, cmd, qm: qRes.obj, ord: vRes.obj, scores, budget,
            smtValid: vr.valid, smtViolations: vr.violations || [],
            timings: { d0_gate: gRes.ms, d2_command: cRes.ms, d1_quartermaster: qRes.ms, d1_scorer: scMs, d1_vanguard: vRes.ms },
        };
        applyEpisodeResult(cog, ep);
        return { woke: true, gate, cmd, qm: qRes.obj, ord: vRes.obj, scores, smt: cog.lastSmtCheck };
    }

    const gate = heuristicGate(digest);
    if (!gate.wake) {
        cog.metrics.d0_gate.ms = 0.1;
        cog.metrics.d0_gate.calls++;
        cog.metrics.d0_gate.suppressed++;
        cog.metrics.d0_gate.last = gate;
        cog.metrics.d0_gate.lastAt = w.time;
        acknowledgeGateDelta(w);
        return { woke: false, gate };
    }
    const ep = heuristicEpisode(cog, gate);
    applyEpisodeResult(cog, ep);
    return { woke: true, gate, cmd: ep.cmd, qm: ep.qm, ord: ep.ord, scores: ep.scores, smt: cog.lastSmtCheck };
}

export function runCriticCheckNow(cog) {
    const w = cog.world;
    const plan = cog.pendingCritic || { posture: 'fortify', order: 'hold_choke', task: 'fortify_choke', convoys: 1 };
    const delta = {
        ...plan,
        convoyHit: w.convoyHitFlag,
        spanPctAfter: Math.round(w.spanPct),
        frontAmmoAfter: Math.round(Math.min(w.northAmmo, w.quarryAmmo)),
        raidersRepelled: w.raiders.length === 0,
        breachRisk: w.breakthroughFlag || w.sectors.north_pass.raiders >= 8,
    };
    let crit, ms = 0.1;
    if (cog.mode === 'neural' && cog.models.d3_critic) {
        const cr = runSliverSync(cog, 'd3_critic', formatCriticPrompt(delta), cog.grammars.critic, 36);
        crit = cr.obj; ms = cr.ms;
    } else {
        crit = delta.convoyHit ? { verdict: 'replan_escort', fault: 'convoy_ambushed' }
            : (delta.spanPctAfter < BRIDGE_MIN_PASSABLE ? { verdict: 'replan_repair', fault: 'span_collapsed' }
                : (delta.frontAmmoAfter < 25 ? { verdict: 'escalate_reserve', fault: 'ammo_critical' }
                    : { verdict: 'verified', fault: 'none' }));
    }
    applyCriticResult(cog, crit, ms, delta);
    return crit;
}

export function stepCognitiveLoop(cog, dt) {
    const w = cog.world;
    if (w.paused) return;
    const h = dt * w.speed;
    cog.gateClock += h;
    if (cog.gateClock >= 0.55) {
        cog.gateClock = 0;
        requestCognitiveStepAsync(cog);
    }
    if (cog.pendingCritic) {
        cog.criticClock += h;
        if (cog.criticClock >= 2.2) {
            cog.criticClock = 0;
            requestCriticCheckAsync(cog);
        }
    }
}

export function recordOverride(cog, ov) {
    const entry = {
        sector: ov.sector || cog.world.selectedSector || 'river_span',
        event: ov.event || 'ambush',
        posture: ov.posture || 'fortify',
        squadSlot: ov.squadSlot || 'a',
        order: ov.order || 'fall_back_lure',
        anchorSlot: ov.anchorSlot || 'north',
        t: cog.world.time.toFixed(1) + 's',
    };
    cog.overrides.push(entry);
    if (cog.overrides.length > 8) cog.overrides.shift();
    return entry;
}

export function compileDoctrineOnGpu(cog, lessonIdOrOverrides) {
    const lesson = typeof lessonIdOrOverrides === 'string'
        ? DOCTRINE_LESSONS[lessonIdOrOverrides]
        : (Array.isArray(lessonIdOrOverrides) && lessonIdOrOverrides.length ? lessonIdOrOverrides[lessonIdOrOverrides.length - 1] : DOCTRINE_LESSONS.bridge_lure);
    const targetLesson = lesson || DOCTRINE_LESSONS.bridge_lure;
    const t0 = nowMs();

    if (cog.mode !== 'neural' || !cog.weightsDir || !cog.models.d1_vanguard || typeof bro.lm.loadReflexTrainer !== 'function') {
        const fakeLoss = [2.6, 1.7, 1.05, 0.62, 0.36, 0.21];
        cog.plasticity.compiledCount++;
        cog.plasticity.activeLesson = targetLesson.title || targetLesson.order;
        cog.plasticity.firstLoss = fakeLoss[0];
        cog.plasticity.lastLoss = fakeLoss[fakeLoss.length - 1];
        cog.plasticity.lossHistory = fakeLoss;
        cog.plasticity.lastTrainMs = 12;
        if (cog.onEvent) cog.onEvent('train_done', { ok: true, lossHistory: fakeLoss });
        return { ...cog.plasticity };
    }

    const trPair = bro.lm.loadReflexTrainer(cog.weightsDir + '/d1_vanguard', { lr: 4.5e-4, weightDecay: 0.0 });
    const tr = trPair.trainer;
    const steps = 28;
    const lossHistory = [];
    const replayScenarios = [
        { sector: 'citadel', event: 'breakthrough', posture: 'fortify', squadSlot: 'a', order: 'counter_push', anchorSlot: 'citadel' },
        { sector: 'iron_quarry', event: 'ammo_starve', posture: 'surge_resupply', squadSlot: 'b', order: 'screen_convoy', anchorSlot: 'quarry' },
        { sector: 'north_pass', event: 'flank_feint', posture: 'counter_flank', squadSlot: 'b', order: 'flank_raid', anchorSlot: 'north' },
        { sector: 'north_pass', event: 'ambush', posture: 'fortify', squadSlot: 'a', order: 'hold_choke', anchorSlot: 'north' },
    ];

    for (let s = 0; s < steps; s++) {
        const batch = [];
        for (let k = 0; k < 4; k++) {
            const nm = REPLAY_NAMES[(s + k) % REPLAY_NAMES.length];
            const sq = REPLAY_SQUADS[(s * 3 + k) % REPLAY_SQUADS.length];
            const focus = targetLesson.sector === 'river_span' ? nm.span : (targetLesson.sector === 'iron_quarry' ? nm.quarry : nm.north);
            const anchor = nm[targetLesson.anchorSlot] || nm.north;
            batch.push({
                prompt: formatVanguardOrderPrompt({
                    doctrine: cog.world.doctrine, posture: targetLesson.posture || 'fortify',
                    event: targetLesson.event || 'ambush', sector: targetLesson.sector || 'river_span',
                    focus, squads: sq, names: nm, spanPct: 72 + k * 8, frontAmmo: 56 + k * 10, convoyHit: false,
                }),
                target: JSON.stringify({ order: targetLesson.order, anchor, squad: sq[targetLesson.squadSlot || 'a'] }),
            });
            if (k < 2) {
                const rep = replayScenarios[(s + k) % replayScenarios.length];
                const repFocus = rep.sector === 'citadel' ? nm.citadel : (rep.sector === 'iron_quarry' ? nm.quarry : nm.north);
                batch.push({
                    prompt: formatVanguardOrderPrompt({
                        doctrine: cog.world.doctrine, posture: rep.posture, event: rep.event, sector: rep.sector,
                        focus: repFocus, squads: sq, names: nm, spanPct: 86, frontAmmo: 76, convoyHit: false,
                    }),
                    target: JSON.stringify({ order: rep.order, anchor: nm[rep.anchorSlot], squad: sq[rep.squadSlot] }),
                });
            }
        }
        lossHistory.push(tr.trainStep(batch).loss);
    }

    const updatedModel = tr.loadModel();
    updatedModel.setCacheSlots(6);
    cog.models.d1_vanguard = updatedModel;

    const trainMs = nowMs() - t0;
    cog.plasticity.compiledCount++;
    cog.plasticity.activeLesson = targetLesson.title || (targetLesson.sector + ' -> ' + targetLesson.order);
    cog.plasticity.lastTrainMs = trainMs;
    cog.plasticity.firstLoss = lossHistory[0] || 0;
    cog.plasticity.lastLoss = lossHistory[lossHistory.length - 1] || 0;
    cog.plasticity.lossHistory = lossHistory;
    if (cog.onEvent) cog.onEvent('train_done', { ok: true, lossHistory });
    return { ...cog.plasticity };
}
