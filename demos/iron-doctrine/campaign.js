// campaign.js — Autonomous Multi-Wave Frontier Campaign Director &
// Before-vs-After Doctrine Showdown Evaluator.
// Ensures the world comes alive within 2 seconds of opening so the player
// immediately sees the 6 neural officers detect, plan, supply, fight, and
// self-heal — and measurably compares Baseline vs GPU-Trained performance.

import { triggerCrisis, addLog, addCallout, ANCHOR_COORDS } from '/app/world.js';
import { stepCognitiveNow, requestCognitiveStepAsync } from '/app/cognitive.js';

const WAVES = [
    {
        id: 'bridge_siege',
        crisis: 'raid_span_intact',
        title: 'Wave 1: River Bridge Siege',
        brief: (w, trained) => trained
            ? 'Siege mortars shelling ' + w.names.span + ' — Trained officer luring raiders into North Ridge crossfire!'
            : 'Siege mortars shelling ' + w.names.span + ' — Baseline officer holds the exposed bridge (watch mortar damage!).',
    },
    {
        id: 'sapper_demo',
        crisis: 'sabotage_span',
        title: 'Wave 2: Sapper Bridge Demolition',
        brief: (w) => 'Sappers blew ' + w.names.span + '! Watch Quartermaster (Budget Solver) dispatch steel & Engineers to rebuild.',
    },
    {
        id: 'quarry_ambush',
        crisis: 'convoy_ambush',
        title: 'Wave 3: Quarry Supply Line Ambush',
        brief: (w) => 'Flankers ambushed Convoy #1 near ' + w.names.quarry + '! Watch Field Inspector detect & self-heal.',
    },
    {
        id: 'north_pincer',
        crisis: 'ambush_north',
        title: 'Wave 4: Northern Mountain Pincer',
        brief: (w) => 'Heavy raider push at ' + w.names.north + ' — High Command & Vanguard coordinating defense.',
    },
];

export function createCampaign() {
    return {
        auto: true,
        phase: 'intro', // 'intro' | 'active' | 'calm'
        waveNum: 0,
        waveIdx: 0,
        activeWave: null,
        timer: 0,
        nextWaveDelay: 2.0,
        bannerTitle: 'Frontier Standby — Autonomous Campaign Starting…',
        bannerDetail: '6 millisecond GPU neural officers are watching the frontier. Wave 1 arrives in 2s.',
        activeBridgeRun: null, // { trained: boolean, minHp: number }
        comparison: {
            baselineSurvival: null,
            trainedSurvival: null,
            lastOutcome: '',
        },
    };
}

export function launchNextWave(camp, world, cog, forcedIdx) {
    const idx = forcedIdx != null ? (forcedIdx % WAVES.length) : (camp.waveIdx % WAVES.length);
    const spec = WAVES[idx];
    camp.waveNum++;
    camp.waveIdx = idx + 1;
    camp.phase = 'active';
    camp.timer = 0;
    camp.activeWave = spec;
    const isTrained = cog.plasticity.compiledCount > 0;
    camp.bannerTitle = 'WAVE ' + camp.waveNum + ' — ' + spec.title.replace(/^Wave \d+:\s*/, '');
    camp.bannerDetail = spec.brief(world, isTrained);

    if (spec.id === 'bridge_siege') {
        // Ensure clean comparison conditions
        world.squads[0].hp = Math.max(world.squads[0].hp, 98);
        world.squads[0].ammo = Math.max(world.squads[0].ammo, 85);
        camp.activeBridgeRun = { trained: isTrained, minHp: world.squads[0].hp };
    } else {
        camp.activeBridgeRun = null;
    }

    triggerCrisis(world, spec.crisis);
    if (cog.workerReady) requestCognitiveStepAsync(cog);
    else stepCognitiveNow(cog);
    return spec;
}

export function runDoctrineShowdown(camp, world, cog) {
    // Clean, fair A/B battle test: clear leftover faults/ammo drain and manual overrides
    // so the neural officers decide completely autonomously from identical starting ground!
    world.raiders.length = 0;
    world.tracers.length = 0;
    world.spanPct = 94;
    world.prevSpanPct = 94;
    world.northAmmo = 84;
    world.quarryAmmo = 84;
    world.sectors.north_pass.ammo = 84;
    world.sectors.iron_quarry.ammo = 84;
    for (const sec of Object.values(world.sectors)) {
        sec.raiders = 0;
        sec.prevRaiders = 0;
        sec.threat = 0;
    }
    world.convoyHitFlag = false;
    world.breakthroughFlag = false;
    world.depotPool = Math.max(world.depotPool, 90);
    world.history = ['steady'];
    cog.criticFault = 'none';
    cog.pendingCritic = null;
    cog.criticClock = 0;
    for (const sq of world.squads) {
        sq.hp = 100;
        sq.ammo = 90;
    }
    // Reset Vanguard to west bridgehead holding choke so trained d1_vanguard genuinely proves autonomous flip
    world.squads[0].order = 'hold_choke';
    world.squads[0].x = 27.5;
    world.squads[0].y = 22.0;
    world.squads[0].tx = 29.0;
    world.squads[0].ty = 22.0;

    const trained = cog.plasticity.compiledCount > 0;
    addLog(world, 'SHOWDOWN', 'Launching ' + (trained ? 'GPU-Trained' : 'Baseline') + ' Bridge Siege Showdown!', trained ? 'ok' : 'warn');
    addCallout(world, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, trained ? 'SHOWDOWN: TRAINED OFFICER!' : 'SHOWDOWN: BASELINE OFFICER', trained ? 'ok' : 'warn');
    return launchNextWave(camp, world, cog, 0);
}

export function stepCampaign(camp, world, cog, dt) {
    if (world.paused) return;
    const h = dt * world.speed;
    camp.timer += h;

    // Track minimum Vanguard HP during an active Bridge Siege run
    if (camp.activeBridgeRun && world.raiders.length > 0) {
        camp.activeBridgeRun.minHp = Math.min(camp.activeBridgeRun.minHp, world.squads[0].hp);
    }

    if (camp.phase === 'active') {
        if (world.raiders.length === 0 || camp.timer > 22) {
            if (world.raiders.length === 0) world.stats.wavesRepelled++;
            if (camp.activeBridgeRun) {
                const surv = Math.round(Math.min(camp.activeBridgeRun.minHp, world.squads[0].hp));
                if (camp.activeBridgeRun.trained) {
                    camp.comparison.trainedSurvival = surv;
                    camp.comparison.lastOutcome = 'Trained officer held ' + surv + '% Vanguard HP via Ridge Crossfire!';
                    addLog(world, 'RESULT', 'Bridge Siege defeated with ' + surv + '% Squad HP (Trained GPU weights)!', 'ok');
                } else {
                    camp.comparison.baselineSurvival = surv;
                    camp.comparison.lastOutcome = 'Baseline officer took heavy mortar fire (' + surv + '% HP) — train Counter-Trap!';
                    addLog(world, 'RESULT', 'Bridge Siege cleared at ' + surv + '% Squad HP (Baseline took heavy mortar damage).', 'warn');
                }
                camp.activeBridgeRun = null;
            }
            camp.phase = 'calm';
            camp.timer = 0;
            camp.nextWaveDelay = 6.0;
            camp.bannerTitle = 'Frontier Calm — Scout Radar Filtering Patrol Noise';
            camp.bannerDetail = 'Notice L0 Scout Radar suppresses calm ticks in ~6 ms while High Command sleeps. Next wave in 6s.';
        }
        return;
    }

    if (!camp.auto) return;

    if (camp.phase === 'intro' && camp.timer >= camp.nextWaveDelay) {
        launchNextWave(camp, world, cog, 0);
    } else if (camp.phase === 'calm' && camp.timer >= camp.nextWaveDelay) {
        launchNextWave(camp, world, cog);
    } else if (camp.phase === 'calm') {
        const rem = Math.max(1, Math.ceil(camp.nextWaveDelay - camp.timer));
        camp.bannerDetail = 'Scout Radar filtering calm ticks (~6 ms) while convoys restock Citadel. Next wave in ' + rem + 's.';
    }
}
