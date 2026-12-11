// test_theater.js — Fast non-ML test for Iron Doctrine frontier physics,
// destructible bridge logistics, convoy interdiction, OOV callsign renaming,
// override capture, and HUD telemetry.
import { check, eq, test, done, frames, q, text, clickOn } from '/lib/kit/test.js';

const I = window.IRON;
I.noModels();
frames(4);

test('boot: 3D/2D theater, 4 sectors, 3 squads, 3 convoys initialized', () => {
    check(!!I.world, 'world exists');
    eq(I.world.squads.length, 3, '3 friendly squads');
    eq(I.world.convoys.length, 3, '3 physical convoys');
    check(I.world.spanPct > 80, 'river bridge starts intact (' + I.world.spanPct + ')');
    check(q('#theater-canvas').width >= 320, 'theater canvas sized');
    check(q('#radar-canvas').width >= 200, 'radar canvas sized');
});

test('oov: renaming callsigns updates world and HUD without breaking dispatch', () => {
    const res = I.randomizeOovCallsigns();
    eq(res.names.north, 'Bastion Kestrel', 'OOV north callsign');
    eq(res.names.span, 'Span Helios', 'OOV span callsign');
    eq(res.squads.a, 'Squad Talos', 'OOV squad A callsign');
    frames(2);
    check(text('#callsign-summary').includes('Span Helios'), 'HUD reflects OOV callsign');
});

test('physics: sabotage blocks bridge crossing until engineers repair it', () => {
    I.triggerCrisis('sabotage_span');
    check(I.world.spanPct < 35, 'bridge sabotaged below passable threshold');
    const ep = I.stepCognitiveNow();
    check(ep.woke, 'L0 gate woke on bridge sabotage');
    eq(ep.qm.task, 'repair_span', 'Quartermaster assigned repair_span');
    check(I.world.engineer.repairing, 'engineer detachment moving to repair bridge');

    // Advance simulation until engineers repair the bridge above passable threshold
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

test('plasticity studio: override capture & heuristic compile updates HUD', () => {
    const n0 = I.cog.overrides.length;
    clickOn('#btn-record-ov');
    frames(2);
    eq(I.cog.overrides.length, n0 + 1, 'override recorded');
    const res = I.compileDoctrine('bridge_lure');
    check(res.compiledCount >= 1, 'compile counter incremented');
    check(res.lossHistory.length >= 4, 'loss history populated');
    frames(2);
    check(text('#plasticity-stat').includes('Bridge Lure'), 'HUD shows compiled doctrine');
});

done();
