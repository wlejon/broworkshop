// cognitive.js — 5-Sliver Neural Institution Hierarchy (L0 Gate -> L2 Command
// -> L1 Quartermaster [live SMT] + L1 Vanguard [scoreCandidates + pointer-copy]
// -> L3 Critic self-heal) + Live In-App GPU ReflexTrainer Plasticity.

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

// Replay bank for online ReflexTrainer plasticity (multi-subword names matching training distribution)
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
        title: 'Bridge Lure Counter-Trap',
        desc: 'On intact river-span raids under BULWARK, pull Vanguard back to North ridge (fall_back_lure) instead of holding the choke.',
        sector: 'river_span',
        event: 'ambush',
        posture: 'fortify',
        order: 'fall_back_lure',
        squadSlot: 'a',
        anchorSlot: 'north',
    },
    convoy_shield: {
        id: 'convoy_shield',
        title: 'Convoy Iron Shield',
        desc: 'On quarry flank feints, deploy Rangers to screen_convoy at the Quarry approach instead of flank_raid.',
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

        // Live telemetry per institution
        metrics: {
            d0_gate: { ms: 0, calls: 0, wakes: 0, suppressed: 0, prefixHit: 0, last: null },
            d2_command: { ms: 0, calls: 0, prefixHit: 0, last: null },
            d1_quartermaster: { ms: 0, calls: 0, smtPass: 0, smtFail: 0, prefixHit: 0, last: null, lastBudget: null },
            d1_scorer: { ms: 0, calls: 0, prefixHit: 0, last: null },
            d1_vanguard: { ms: 0, calls: 0, scoreMs: 0, prefixHit: 0, last: null },
            d3_critic: { ms: 0, calls: 0, selfHeals: 0, prefixHit: 0, last: null },
        },

        // Candidate scoring table & plasticity state
        lastScores: [],
        lastSmtCheck: { valid: true, violations: [], summary: 'Standby' },
        pendingCritic: null,
        gateClock: 0,
        criticClock: 0,
        criticFault: 'none',

        // Player-recorded overrides & GPU plasticity history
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

export function loadNeuralHierarchy(cog) {
    if (cog.disabled) return false;
    if (typeof bro === 'undefined' || !bro.lm || bro.lm.available === false || typeof bro.lm.loadReflex !== 'function') {
        cog.mode = 'heuristic';
        return false;
    }
    const dir = findWeights(WEIGHT_CANDIDATES, { probe: 'd0_gate/config.json' });
    if (!dir) {
        cog.mode = 'heuristic';
        addLog(cog.world, 'NEURAL', 'Iron Doctrine weights not found — running Tier-0 heuristic fallback.', 'warn');
        return false;
    }
    try {
        const t0 = nowMs();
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
        const ms = nowMs() - t0;
        addLog(cog.world, 'NEURAL', '6 micro-reflex institutions online on Vulkan in ' + ms.toFixed(0) + ' ms (cacheSlots=6).', 'ok');
        return true;
    } catch (e) {
        cog.mode = 'heuristic';
        addLog(cog.world, 'NEURAL', 'Neural load fallback: ' + (e && e.message ? e.message : String(e)), 'warn');
        return false;
    }
}

function runSliver(cog, name, prompt, grammar, maxTok, extra) {
    const m = cog.models[name];
    const tok = cog.toks[name];
    const opts = { maxNewTokens: maxTok || 64, grammar, sampling: { temperature: 0 }, ...(extra || {}) };
    const t0 = nowMs();
    const ids = m.generate(tok.encode(prompt), opts);
    const ms = nowMs() - t0;
    const text = tok.decode(ids);
    const st = cog.metrics[name];
    st.ms = ms;
    st.calls++;
    st.prefixHit = m.lastPrefixHit || 0;
    const obj = JSON.parse(text);
    st.last = obj;
    return { obj, ms, raw: text };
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

// Heuristic fallback when weights aren't loaded (keeps --smoke and non-ML tests fast & exact)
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
    const ord = {
        squad: w.convoyHitFlag ? w.squadNames.b : w.squadNames.a,
        order: w.convoyHitFlag ? 'screen_convoy' : (posture === 'elastic_lure' ? 'fall_back_lure' : 'hold_choke'),
        anchor: posture === 'elastic_lure' ? w.names.north : focus,
    };
    cog.metrics.d2_command.calls++; cog.metrics.d2_command.last = cmd;
    cog.metrics.d1_quartermaster.calls++; cog.metrics.d1_quartermaster.smtPass++; cog.metrics.d1_quartermaster.last = qm;
    cog.metrics.d1_quartermaster.lastBudget = { maxSpend, freeConvoys: freeC };
    cog.metrics.d1_vanguard.calls++; cog.metrics.d1_vanguard.last = ord;
    cog.lastScores = buildCandidates(w, focus).map((c, idx) => ({ ...c, prob: idx === 0 ? 0.88 : 0.22, margin: idx === 0 ? 2.0 : -1.2 }));
    cog.lastSmtCheck = { valid: true, violations: [], summary: 'Spend ' + (ammo + fuel + steel) + '/' + maxSpend + ' · Convoys ' + qm.convoys + '/' + freeC };
    return { cmd, qm, ord };
}

export function stepCognitiveNow(cog) {
    const w = cog.world;
    const digest = buildGateDigest(w);
    let gate;
    if (cog.mode === 'neural') {
        const gKey = JSON.stringify([w.names, w.squadNames]);
        if (gKey !== cog.grammarKey) {
            cog.grammars = buildGrammars(bro.lm, { names: w.names, squads: w.squadNames });
            cog.grammarKey = gKey;
        }
        gate = runSliver(cog, 'd0_gate', formatGatePrompt(digest), cog.grammars.gate, 36).obj;
    } else {
        const t0 = nowMs();
        gate = heuristicGate(digest);
        cog.metrics.d0_gate.ms = nowMs() - t0;
        cog.metrics.d0_gate.calls++;
        cog.metrics.d0_gate.last = gate;
    }

    if (!gate.wake) {
        cog.metrics.d0_gate.suppressed++;
        acknowledgeGateDelta(w);
        return { woke: false, gate };
    }
    cog.metrics.d0_gate.wakes++;
    addLog(w, 'SCOUT', 'Alert: ' + gate.event + ' @ ' + callsignOfSector(w, gate.sector) + ' (' + cog.metrics.d0_gate.ms.toFixed(1) + ' ms)', 'accent');

    let cmd, qm, ord;
    if (cog.mode === 'neural') {
        const cmdState = {
            doctrine: w.doctrine,
            event: gate.event,
            sector: gate.sector,
            urgency: gate.urgency,
            names: w.names,
            depot: Math.round(w.depotPool),
            spanPct: Math.round(w.spanPct),
            frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)),
            freeConvoys: freeConvoyCount(w),
            history: w.history.slice(-2).join(' -> '),
            criticFault: cog.criticFault,
        };
        cmd = runSliver(cog, 'd2_command', formatCommandPrompt(cmdState), cog.grammars.command, 48).obj;
        w.reserveMin = cmd.reserveMin;
        addLog(w, 'COMMAND', cmd.posture + ' @ "' + cmd.focus + '" (reserve>=' + cmd.reserveMin + 't, ' + cog.metrics.d2_command.ms.toFixed(1) + ' ms)', 'info');

        // L1 Quartermaster with LIVE mid-generation VerifiedValidator SMT masking
        const maxSpend = Math.max(20, Math.min(80, Math.floor(Math.max(20, w.depotPool - cmd.reserveMin) / 5) * 5));
        const freeConvoys = freeConvoyCount(w);
        const needRepair = w.spanPct < 55 && cmd.posture !== 'bridge_denial';
        const budget = {
            maxSpend,
            freeConvoys,
            minAmmo: gate.event === 'ammo_starve' ? 15 : 5,
            minSteel: needRepair && maxSpend >= 25 ? 15 : 0,
        };
        const smtVal = createQuartermasterValidator(bro.lm, budget);
        const qmPrompt = formatQuartermasterPrompt({
            posture: cmd.posture,
            priority: cmd.priority,
            focus: cmd.focus,
            names: w.names,
            maxSpend,
            freeConvoys,
            spanPct: Math.round(w.spanPct),
            frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)),
            criticFault: cog.criticFault,
        });
        qm = runSliver(cog, 'd1_quartermaster', qmPrompt, cog.grammars.quartermaster, 56, { validator: smtVal }).obj;
        const vr = smtVal.validate(qm);
        cog.metrics.d1_quartermaster.lastBudget = budget;
        if (vr.valid) cog.metrics.d1_quartermaster.smtPass++;
        else cog.metrics.d1_quartermaster.smtFail++;
        const spend = qm.ammo + qm.fuel + qm.steel;
        cog.lastSmtCheck = {
            valid: vr.valid,
            violations: vr.violations || [],
            summary: 'Spend ' + spend + '/' + maxSpend + ' (A:' + qm.ammo + ' F:' + qm.fuel + ' S:' + qm.steel + ') · Convoys ' + qm.convoys + '/' + freeConvoys,
        };
        addLog(w, 'LOGISTICS', qm.task + ' -> "' + qm.target + '" (' + spend + '/' + maxSpend + 't, Proof ' + (vr.valid ? '✔' : '✗') + ') ' + cog.metrics.d1_quartermaster.ms.toFixed(1) + ' ms', vr.valid ? 'ok' : 'err');

        // L1 Vanguard: BOTH single-pass scoreCandidates AND direct pointer-copy order synthesis
        const vgState = {
            doctrine: w.doctrine,
            posture: cmd.posture,
            event: gate.event,
            sector: gate.sector,
            focus: cmd.focus,
            squads: w.squadNames,
            names: w.names,
            spanPct: Math.round(w.spanPct),
            frontAmmo: Math.round(Math.min(w.northAmmo, w.quarryAmmo)),
            convoyHit: w.convoyHitFlag,
        };
        const cands = buildCandidates(w, cmd.focus);
        const tSc = nowMs();
        const scRes = scoreVanguardCandidates(cog.models.d1_scorer, cog.toks.d1_scorer, vgState, cands);
        const scMs = nowMs() - tSc;
        cog.metrics.d1_scorer.ms = scMs;
        cog.metrics.d1_scorer.calls++;
        cog.metrics.d1_vanguard.scoreMs = scMs;
        cog.lastScores = cands.map((c, idx) => ({
            ...c,
            prob: scRes.scores[idx],
            margin: scRes.margins[idx],
        })).sort((a, b) => b.margin - a.margin);
        cog.metrics.d1_scorer.last = cog.lastScores[0] || null;

        ord = runSliver(cog, 'd1_vanguard', formatVanguardOrderPrompt(vgState), cog.grammars.vanguardOrder, 48).obj;
        addLog(w, 'VANGUARD', ord.squad + ' -> ' + ord.order + ' @ "' + ord.anchor + '" (6 moves ranked in ' + scMs.toFixed(1) + ' ms)', 'accent');
    } else {
        const res = heuristicEpisode(cog, gate);
        cmd = res.cmd; qm = res.qm; ord = res.ord;
    }

    applyQuartermasterOrder(w, qm);
    applyVanguardOrder(w, ord, cog.plasticity.compiledCount > 0 && ord.order === 'fall_back_lure');
    acknowledgeGateDelta(w);
    cog.criticFault = 'none';
    cog.pendingCritic = { posture: cmd.posture, order: ord.order, task: qm.task, convoys: qm.convoys };
    cog.criticClock = 0;

    return { woke: true, gate, cmd, qm, ord, scores: cog.lastScores, smt: cog.lastSmtCheck };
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

    let crit;
    if (cog.mode === 'neural') {
        crit = runSliver(cog, 'd3_critic', formatCriticPrompt(delta), cog.grammars.critic, 36).obj;
    } else {
        crit = delta.convoyHit ? { verdict: 'replan_escort', fault: 'convoy_ambushed' }
            : (delta.spanPctAfter < BRIDGE_MIN_PASSABLE ? { verdict: 'replan_repair', fault: 'span_collapsed' }
                : (delta.frontAmmoAfter < 25 ? { verdict: 'escalate_reserve', fault: 'ammo_critical' }
                    : { verdict: 'verified', fault: 'none' }));
        cog.metrics.d3_critic.calls++;
        cog.metrics.d3_critic.last = crit;
    }
    cog.pendingCritic = null;

    if (crit.verdict !== 'verified') {
        cog.metrics.d3_critic.selfHeals++;
        cog.criticFault = crit.fault;
        addLog(w, 'INSPECTOR', 'Detected ' + crit.fault + ' -> self-healing with ' + crit.verdict + '!', 'err');
        // Execute immediate self-healing adjustment
        if (crit.verdict === 'replan_escort') {
            addCallout(w, ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y, 'Inspector Self-Heal: Dispatching Escort!', 'ok');
            applyVanguardOrder(w, { squad: w.squadNames.b, order: 'screen_convoy', anchor: w.names.quarry });
            applyQuartermasterOrder(w, { ammo: 15, fuel: 10, steel: 5, convoys: 1, target: w.names.quarry, task: 'escort_haul' });
        } else if (crit.verdict === 'replan_repair') {
            addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, 'Inspector Self-Heal: Emergency Steel!', 'ok');
            applyQuartermasterOrder(w, { ammo: 5, fuel: 5, steel: 20, convoys: 1, target: w.names.span, task: 'repair_span' });
        }
    } else {
        addLog(w, 'INSPECTOR', 'Battlefield check passed (Bridge ' + delta.spanPctAfter + '%, Ammo ' + delta.frontAmmoAfter + '%).', 'ok');
    }
    return crit;
}

export function stepCognitiveLoop(cog, dt) {
    const w = cog.world;
    if (w.paused) return;
    const h = dt * w.speed;
    cog.gateClock += h;
    if (cog.gateClock >= 0.45) {
        cog.gateClock = 0;
        stepCognitiveNow(cog);
    }
    if (cog.pendingCritic) {
        cog.criticClock += h;
        if (cog.criticClock >= 2.2) {
            cog.criticClock = 0;
            runCriticCheckNow(cog);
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
    addLog(cog.world, 'OVERRIDE', 'Recorded: ' + entry.sector + ' -> ' + entry.order + ' @ ' + entry.anchorSlot, 'accent');
    return entry;
}

// Live in-app GPU institutional plasticity via bro.lm.loadReflexTrainer
export function compileDoctrineOnGpu(cog, lessonIdOrOverrides) {
    const lesson = typeof lessonIdOrOverrides === 'string'
        ? DOCTRINE_LESSONS[lessonIdOrOverrides]
        : (Array.isArray(lessonIdOrOverrides) && lessonIdOrOverrides.length ? lessonIdOrOverrides[lessonIdOrOverrides.length - 1] : DOCTRINE_LESSONS.bridge_lure);

    const targetLesson = lesson || DOCTRINE_LESSONS.bridge_lure;
    const t0 = nowMs();

    if (cog.mode !== 'neural' || !cog.weightsDir || typeof bro.lm.loadReflexTrainer !== 'function') {
        const fakeLoss = [3.4, 2.2, 1.4, 0.85, 0.45, 0.22];
        cog.plasticity.compiledCount++;
        cog.plasticity.activeLesson = targetLesson.title || targetLesson.order;
        cog.plasticity.firstLoss = fakeLoss[0];
        cog.plasticity.lastLoss = fakeLoss[fakeLoss.length - 1];
        cog.plasticity.lossHistory = fakeLoss;
        cog.plasticity.lastTrainMs = 12;
        addLog(cog.world, 'PLASTICITY', 'Simulated lesson "' + cog.plasticity.activeLesson + '" (heuristic mode).', 'accent');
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
            const st = {
                doctrine: cog.world.doctrine,
                posture: targetLesson.posture || 'fortify',
                event: targetLesson.event || 'ambush',
                sector: targetLesson.sector || 'river_span',
                focus,
                squads: sq,
                names: nm,
                spanPct: 72 + k * 8,
                frontAmmo: 56 + k * 10,
                convoyHit: false,
            };
            batch.push({
                prompt: formatVanguardOrderPrompt(st),
                target: JSON.stringify({ order: targetLesson.order, anchor, squad: sq[targetLesson.squadSlot || 'a'] }),
            });

            // Non-conflicting replay anchor (2:1 lesson:replay ratio for fast, clean convergence)
            if (k < 2) {
                const rep = replayScenarios[(s + k) % replayScenarios.length];
                const repFocus = rep.sector === 'citadel' ? nm.citadel : (rep.sector === 'iron_quarry' ? nm.quarry : nm.north);
                const repSt = {
                    doctrine: cog.world.doctrine,
                    posture: rep.posture,
                    event: rep.event,
                    sector: rep.sector,
                    focus: repFocus,
                    squads: sq,
                    names: nm,
                    spanPct: 86,
                    frontAmmo: 76,
                    convoyHit: false,
                };
                batch.push({
                    prompt: formatVanguardOrderPrompt(repSt),
                    target: JSON.stringify({ order: rep.order, anchor: nm[rep.anchorSlot], squad: sq[rep.squadSlot] }),
                });
            }
        }
        const m = tr.trainStep(batch);
        lossHistory.push(m.loss);
    }

    // Zero-downtime hot-swap into the live running faction!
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

    addLog(
        cog.world,
        'GPU TRAIN',
        'Rewired Field Commander for "' + cog.plasticity.activeLesson + '" in ' +
        (trainMs / 1000).toFixed(2) + 's (loss ' + cog.plasticity.firstLoss.toFixed(2) + ' -> ' + cog.plasticity.lastLoss.toFixed(2) + ')!',
        'ok'
    );
    return { ...cog.plasticity };
}
