// test_cognitive_live.js — Live GPU test (tagged `ml` in tests/app-tags.txt):
// Loads all 6 Qwen4-distilled Vulkan micro-reflex slivers and proves:
// 1. L0 Gate 0% false wakes on steady ambient ticks
// 2. Full 6-model cooperation on unseen held-out OOV callsigns ("Bastion Kestrel", "Span Helios", "Squad Talos")
// 3. 100% first-pass live mid-generation VerifiedValidator SMT resource conservation on d1_quartermaster
// 4. Single-pass packed varlen scoreCandidates on d1_scorer
// 5. L3 Critic detection & self-healing on injected convoy ambush fault
// 6. Live in-app GPU ReflexTrainer plasticity compiling "Bridge Lure Counter-Trap" in < 10s
//    and autonomously winning the Bridge Siege Showdown on a custom user-typed bridge name!

import { check, eq, test, done, frames } from '/lib/kit/test.js';
import { findWeights, missingWeights } from '/lib/kit/weights.js';
import { formatVanguardOrderPrompt, buildGrammars } from '/app/prompts.js';

const WEIGHT_CANDS = ['brolm/weights/iron_doctrine'];
const dir = findWeights(WEIGHT_CANDS, { probe: 'd0_gate/config.json' });

if (!dir) {
    console.log('LIVE: skipped (weights missing): ' + missingWeights('iron_doctrine', WEIGHT_CANDS));
    done();
} else {
    const I = window.IRON;
    I.setAutoCampaign(false);
    frames(2);
    const loaded = I.loadModels();
    check(loaded && I.cog.mode === 'neural', 'all 6 Vulkan micro-reflex models loaded');

    test('L0 gate: 0 false wakes across 8 steady ambient ticks', () => {
        let falseWakes = 0;
        for (let i = 0; i < 8; i++) {
            I.stepSim(0.1);
            const r = I.stepCognitiveNow();
            if (r.woke) falseWakes++;
        }
        eq(falseWakes, 0, 'zero false wakes on benign ambient motion');
        check(I.cog.metrics.d0_gate.ms < 40, 'd0_gate fast (' + I.cog.metrics.d0_gate.ms.toFixed(1) + ' ms)');
    });

    test('6-model cooperation: OOV pointer-copy + live SMT conservation + packed scoreCandidates', () => {
        I.randomizeOovCallsigns();
        I.world.depotPool = 60; // with reserveMin=25 -> tight maxSpend=35
        I.triggerCrisis('sabotage_span');
        const ep = I.stepCognitiveNow();
        check(ep.woke, 'd0_gate woke on bridge sabotage');
        eq(ep.gate.sector, 'river_span', 'gate targeted river_span');
        eq(ep.gate.event, 'bridge_damage', 'gate classified bridge_damage');
        eq(ep.cmd.focus, 'Span Helios', 'd2_command copied unseen OOV callsign Span Helios');
        eq(ep.qm.target, 'Span Helios', 'd1_quartermaster copied unseen OOV callsign Span Helios');
        check(ep.smt.valid, 'd1_quartermaster passed live SMT VerifiedValidator on pass 1');
        eq(I.cog.metrics.d1_quartermaster.smtFail, 0, 'zero SMT violations');
        const spend = ep.qm.ammo + ep.qm.fuel + ep.qm.steel;
        const maxSpend = I.cog.metrics.d1_quartermaster.lastBudget.maxSpend;
        check(spend <= maxSpend, 'resource conservation: ' + spend + ' <= ' + maxSpend);
        check(ep.scores.length >= 4, 'd1_scorer batched scoreCandidates returned ' + ep.scores.length + ' ranked maneuvers');
        check(Number.isFinite(ep.scores[0].margin), 'finite log-odds margin: ' + ep.scores[0].margin.toFixed(2));
        console.log('LIVE COOP: cmd=' + JSON.stringify(ep.cmd) + ' qm=' + JSON.stringify(ep.qm) + ' ord=' + JSON.stringify(ep.ord));
    });

    test('L3 critic: detects convoy_ambushed fault and triggers self-heal', () => {
        const h0 = I.cog.metrics.d3_critic.selfHeals;
        I.triggerCrisis('convoy_ambush');
        const crit = I.runCriticCheckNow();
        eq(crit.fault, 'convoy_ambushed', 'd3_critic detected convoy_ambushed');
        eq(crit.verdict, 'replan_escort', 'd3_critic triggered replan_escort');
        check(I.cog.metrics.d3_critic.selfHeals === h0 + 1, 'self-heal count incremented');
    });

    test('GPU plasticity: ReflexTrainer compiles Bridge Lure Counter-Trap live and generalizes to OOV callsigns', () => {
        I.setDoctrine('BULWARK');
        const oovProbe = {
            doctrine: 'BULWARK',
            posture: 'fortify',
            event: 'ambush',
            sector: 'river_span',
            focus: 'Span Helios',
            squads: { a: 'Squad Talos', b: 'Squad Zephyr', c: 'Squad Orion' },
            names: { north: 'Bastion Kestrel', span: 'Span Helios', quarry: 'Quarry Obsidian', citadel: 'Citadel Vesper' },
            spanPct: 84,
            frontAmmo: 72,
            convoyHit: false,
        };
        const tok = I.cog.toks.d1_vanguard;
        const gOrd = buildGrammars(bro.lm, { names: oovProbe.names, squads: oovProbe.squads }).vanguardOrder;
        const before = JSON.parse(tok.decode(I.cog.models.d1_vanguard.generate(tok.encode(formatVanguardOrderPrompt(oovProbe)), {
            maxNewTokens: 48, grammar: gOrd, sampling: { temperature: 0 },
        })));
        console.log('LIVE PLASTICITY BEFORE:', JSON.stringify(before));
        eq(before.order, 'hold_choke', 'baseline BULWARK officer holds choke on intact span raid');

        const res = I.compileDoctrine('bridge_lure');
        console.log('LIVE PLASTICITY COMPILE:', JSON.stringify({
            ms: Math.round(res.lastTrainMs), firstLoss: Number(res.firstLoss.toFixed(3)), lastLoss: Number(res.lastLoss.toFixed(3)),
        }));
        check(res.lastTrainMs < 10000, 'GPU compile completed under 10s (' + res.lastTrainMs.toFixed(0) + ' ms)');
        check(res.lastLoss < res.firstLoss * 0.5, 'loss dropped cleanly (' + res.firstLoss.toFixed(3) + ' -> ' + res.lastLoss.toFixed(3) + ')');

        const after = JSON.parse(tok.decode(I.cog.models.d1_vanguard.generate(tok.encode(formatVanguardOrderPrompt(oovProbe)), {
            maxNewTokens: 48, grammar: gOrd, sampling: { temperature: 0 },
        })));
        console.log('LIVE PLASTICITY AFTER:', JSON.stringify(after));
        eq(after.order, 'fall_back_lure', 'adapted officer flipped to fall_back_lure');
        eq(after.squad, 'Squad Talos', 'adapted officer preserved zero-shot OOV squad copy');
        eq(after.anchor, 'Bastion Kestrel', 'adapted officer preserved zero-shot OOV anchor copy');
    });

    test('live showdown: trained officer autonomously wins Bridge Siege on custom name "Bridge Arcadia"', () => {
        I.resetDefaultCallsigns();
        I.renameEntity('sector', 'river_span', 'Bridge Arcadia');
        I.setDoctrine('BULWARK');
        I.runDoctrineShowdown();
        eq(I.cog.metrics.d2_command.last.focus, 'Bridge Arcadia', 'High Command copied custom name Bridge Arcadia');
        eq(I.cog.metrics.d1_quartermaster.last.target, 'Bridge Arcadia', 'Quartermaster copied custom name Bridge Arcadia');
        eq(I.cog.metrics.d1_vanguard.last.order, 'fall_back_lure', 'Trained Field Commander autonomously chose fall_back_lure');
        for (let k = 0; k < 220; k++) {
            I.stepSim(0.1);
            if (I.camp.comparison.trainedSurvival != null) break;
        }
        check(I.camp.comparison.trainedSurvival >= 75, 'Trained officer preserved >= 75% Vanguard HP (' + I.camp.comparison.trainedSurvival + '%)');
    });

    done();
}
