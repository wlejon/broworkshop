// test_theater.js — Fast non-ML test for Iron Doctrine sculpted 3D theater,
// autonomous campaign wave boot, 3D map picking, inline custom renaming,
// mortar-vs-crossfire tactical asymmetry, bridge repair, convoy ambush, and HUD.
import { check, eq, test, done, frames, q, text, clickOn } from '/lib/kit/test.js';

const I = window.IRON;
I.noModels();
frames(4);

test('boot: full-bleed 3D sculpted theater, 4 sectors, 3 squads, 3 convoys initialized', () => {
    check(!!I.world, 'world exists');
    eq(I.world.squads.length, 3, '3 friendly squads');
    eq(I.world.convoys.length, 3, '3 physical convoys');
    check(I.world.spanPct > 80, 'river bridge starts intact (' + I.world.spanPct + ')');
    check(q('#stage').clientWidth >= 320, 'full-bleed stage canvas sized');
    if (I.renderer.scene && typeof I.renderer.scene.cullStats === 'function') {
        const cs = I.renderer.scene.cullStats();
        eq(cs.shadowMoving ? cs.shadowMoving.length : 0, 0, 'zero shadow-moving thrash on dynamic units');
    }
});

test('campaign: autonomous frontier Wave 1 starts automatically within 2.5s', () => {
    eq(I.camp.auto, true, 'auto campaign enabled by default');
    for (let k = 0; k < 25; k++) I.stepSim(0.1);
    check(I.camp.waveNum >= 1, 'Wave 1 launched automatically (waveNum=' + I.camp.waveNum + ')');
    check(I.world.raiders.length > 0, 'Wave 1 spawned siege raiders + mortars');
    I.setAutoCampaign(false);
    I.world.raiders.length = 0;
});

test('3d-pick & inline rename: picking Vanguard in 3D and renaming bridge updates pins', () => {
    const p = I.project(I.world.squads[0].x, I.world.squads[0].y, 0.5);
    check(!!p, 'Vanguard projected onto 2D viewport');
    const hit = I.pickAt(p.x, p.y);
    check(hit && hit.type === 'squad' && hit.key === 'a', '3D ray pick hit Squad Vanguard');

    const ok = I.renameEntity('sector', 'river_span', 'Bridge Arcadia');
    check(ok, 'inline rename succeeded');
    eq(I.world.names.span, 'Bridge Arcadia', 'world span name updated');
    frames(2);
    check(text('#pins-layer').includes('Bridge Arcadia'), '3D pin reflects custom name');

    const res = I.randomizeOovCallsigns();
    eq(res.names.north, 'Bastion Kestrel', 'OOV north callsign');
    eq(res.names.span, 'Span Helios', 'OOV span callsign');
    eq(res.squads.a, 'Squad Talos', 'OOV squad A callsign');
    frames(2);
    check(text('#pins-layer').includes('Span Helios'), '3D pin reflects randomized OOV callsign');
});

test('tactical asymmetry: Ridge Lure outperforms Hold Choke under Bridge Siege mortars', () => {
    I.setDoctrine('BULWARK');
    I.runDoctrineShowdown();
    I.world.squads[0].order = 'hold_choke';
    I.world.squads[0].tx = 29.0; I.world.squads[0].ty = 22.0;
    let minHold = 100;
    for (let k = 0; k < 140; k++) {
        I.stepSim(0.1);
        minHold = Math.min(minHold, I.world.squads[0].hp);
        if (I.world.raiders.length === 0) break;
    }

    I.setDoctrine('ELASTIC_AMBUSH');
    I.runDoctrineShowdown();
    let minLure = 100;
    for (let k = 0; k < 140; k++) {
        I.stepSim(0.1);
        minLure = Math.min(minLure, I.world.squads[0].hp);
        if (I.world.raiders.length === 0) break;
    }
    I.setDoctrine('BULWARK');
    check(minLure - minHold >= 25, 'Lure crossfire (' + Math.round(minLure) + '% HP) beats Hold Choke (' + Math.round(minHold) + '% HP) by >= 25%');
});

test('physics: sabotage collapses bridge until engineers repair it', () => {
    I.world.raiders.length = 0;
    I.triggerCrisis('sabotage_span');
    check(I.world.spanPct < 35, 'bridge sabotaged below passable threshold');
    const ep = I.stepCognitiveNow();
    check(ep.woke, 'L0 gate woke on bridge sabotage');
    eq(ep.qm.task, 'repair_span', 'Quartermaster assigned repair_span');
    check(I.world.engineer.repairing, 'engineer detachment moving to repair bridge');

    for (let k = 0; k < 220; k++) I.stepSim(0.1);
    check(I.world.spanPct >= 60, 'engineers restored bridge integrity (' + Math.round(I.world.spanPct) + '%)');
});

test('faults: convoy ambush detected by critic and self-healed', () => {
    const heals0 = I.cog.metrics.d3_critic.selfHeals;
    I.triggerCrisis('convoy_ambush');
    check(I.world.convoyHitFlag, 'convoyHitFlag set');
    I.stepCognitiveNow();
    const crit = I.runCriticCheckNow();
    eq(crit.fault, 'convoy_ambushed', 'critic diagnosed convoy_ambushed');
    eq(crit.verdict, 'replan_escort', 'critic triggered replan_escort');
    check(I.cog.metrics.d3_critic.selfHeals > heals0, 'self-heal counter incremented');
});

test('plasticity studio: map command records override & compile updates dock', () => {
    const n0 = I.cog.overrides.length;
    I.selectEntity('squad', 'a');
    frames(1);
    clickOn('#squad-orders button[data-ord="fall_back_lure"]');
    frames(2);
    eq(I.cog.overrides.length, n0 + 1, 'manual map order recorded as training override');
    const res = I.compileDoctrine('bridge_lure');
    check(res.compiledCount >= 1, 'compile counter incremented');
    check(res.lossHistory.length >= 4, 'loss history populated');
    frames(2);
    check(text('#btn-compile').includes('Trained'), 'HUD button reflects trained state');
});

done();
