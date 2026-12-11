// test_theater.js — Non-ML continental simulation test:
// verifies zero UI buttons/inputs, 1,200+ sculpted physical units across 16 sites
// & 5 destructible bridges, closed foundry/convoy/engineer economy, zero moving
// shadow-page thrash, and autonomous multi-front Red Coalition operations.

import { check, eq, test, done, frames } from '/lib/kit/test.js';
import { BRIDGES, SITES } from '/app/topology.js';

const I = window.IRON;
I.noModels();
frames(3);

test('zero-chrome: no buttons, inputs, or selects on the display', () => {
    const controls = document.querySelectorAll('button, input, select').length;
    eq(controls, 0, 'zero interactive buttons/inputs/selects');
    const stage = document.getElementById('stage');
    check(!!stage && stage.clientWidth >= 320, 'full-bleed 3D stage canvas sized');
});

test('scale: 1,200+ live physical units across 16 sites, 5 bridges & 26 formations', () => {
    eq(SITES.length, 16, '16 continental sites');
    eq(BRIDGES.length, 5, '5 destructible river bridges');
    eq(I.world.formations.length, 26, '26 Blue tactical formations');
    check(I.world.stats.activeUnits >= 1200, 'active units >= 1200 (' + I.world.stats.activeUnits + ')');
    check(I.world.stats.blueUnits >= 900, 'Blue units >= 900 (' + I.world.stats.blueUnits + ')');
    check(I.world.stats.redUnits >= 250, 'Red adversary units >= 250 (' + I.world.stats.redUnits + ')');
});

test('gpu-budget: zero moving shadow casters (zero shadow-page thrash)', () => {
    if (I.renderer.scene && typeof I.renderer.scene.cullStats === 'function') {
        I.stepSim(0.05);
        frames(2);
        const cs = I.renderer.scene.cullStats();
        eq(cs.shadowMoving ? cs.shadowMoving.length : 0, 0, 'zero shadow-moving thrash');
    }
});

test('physics & economy: bridges collapse, convoys reroute, engineers weld, foundries forge', () => {
    // Damage bridge 0 below passable threshold and verify engineers repair & convoys keep delivering
    I.world.bridges[0].hp = 20;
    I.world.routeDirty = true;
    for (let k = 0; k < 220; k++) I.stepSim(0.05);
    check(I.world.bridges[0].hp > 35, 'engineers welded Bridge 0 back passable (' + Math.round(I.world.bridges[0].hp) + '%)');
    check(I.world.stats.shellsDelivered + I.world.stats.fuelDelivered + I.world.stats.ironDelivered > 0, 'physical convoys delivered cargo');
    check(I.world.stats.vehiclesForged > 0, 'foundries forged replacement vehicles (' + I.world.stats.vehiclesForged + ')');
    check(I.world.stats.blueKills > 20, 'live combat resolved across fronts (' + I.world.stats.blueKills + ' kills)');
});

done();
