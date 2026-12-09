// Headless integration & visual verification for Arkship Hyperion (8.4 km Orbital City-Vessel):
// 1. Scale & Milestone 4 per-LOD .bk shader specialization (city, hull, props; decreasing SPIR-V)
// 2. Orbital precision (> 7,000 m/s, > 300 km alt), 0 awake sleeping deck props, 0 shadow-page redraws
// 3. 4 spatial GravityZones (Deck 1g, Inverted -1g, Spin Ring, Zero-G Hangar) & capsule walking
// 4. Non-inertial 1.8g burn waking deck props + cross-world transferBody hangar pod ejection
// 5. bro.eye.audit() DOM/UI pass + multi-station luminance & visual capture

import { check, test, done, frames, waitFor, shot } from "/lib/kit/test.js";

waitFor(() => Boolean(globalThis.__arkship), 'arkship booted', 30000);
const ark = globalThis.__arkship;

// Let planet tiles, exposure, bounce GI, and cached shadow pages settle.
frames(40);

test('scale and Milestone 4 per-LOD .bk shader specialization', () => {
    check(ark.SHIP_LENGTH >= 8000, `ship length ${ark.SHIP_LENGTH} m >= 8,000 m`);
    check(ark.ship.cityNode.lodCount === 3, `cityNode.lodCount === 3 (got ${ark.ship.cityNode.lodCount})`);
    check(ark.ship.hullNode.lodCount === 3, `hullNode.lodCount === 3 (got ${ark.ship.hullNode.lodCount})`);
    check(ark.ship.propsNode.lodCount === 3, `propsNode.lodCount === 3 (got ${ark.ship.propsNode.lodCount})`);

    const cs = ark.ship.cityNode.shaderStats();
    check(cs && Array.isArray(cs.lods) && cs.lods.length === 3, 'cityNode.shaderStats().lods has 3 LODs');
    const i0 = cs.lods[0].fragment.instructions;
    const i1 = cs.lods[1].fragment.instructions;
    const i2 = cs.lods[2].fragment.instructions;
    check(i0 > i1 && i1 > i2,
        `cityNode LOD SPIR-V instructions decrease: lod0=${i0} > lod1=${i1} > lod2=${i2}`);

    const hs = ark.ship.hullNode.shaderStats();
    check(hs && Array.isArray(hs.lods) && hs.lods.length === 3, 'hullNode.shaderStats().lods has 3 LODs');
    check(hs.lods[0].fragment.instructions > hs.lods[2].fragment.instructions,
        `hullNode LOD0 (${hs.lods[0].fragment.instructions}) > LOD2 (${hs.lods[2].fragment.instructions})`);
});

test('orbital precision, 6-DOF bounce anchor, sleeping props, and warm shadow pages at 7.6+ km/s', () => {
    ark.setStation('bridge');
    frames(40);
    const st = ark.stats();
    check(st.altitude > 300000, `orbital altitude ${(st.altitude / 1000).toFixed(1)} km > 300 km`);
    check(st.speed > 7000, `orbital speed ${st.speed.toFixed(0)} m/s > 7,000 m/s`);
    check(ark.scene.bounceFrame === ark.ship.shipRoot, 'scene.bounceFrame anchored to shipRoot');
    check(st.awakeDeck === 0, `resting deck props asleep in 7.6 km/s orbit (${st.awakeDeck}/${st.totalDeck} awake)`);
    check(st.cull.shadowMoving.length === 0,
        `static 8.4 km vessel has 0 moving shadow casters (got [${st.cull.shadowMoving}])`);
    check(st.cull.shadowPagesDrawn === 0,
        `settled cached shadow pages redraw 0 pages/frame (got ${st.cull.shadowPagesDrawn})`);
    check(ark.planets.cache.drawCount > 0, `Aurelia cube-sphere tiles drawing (${ark.planets.cache.drawCount})`);
});

test('spatial GravityZones and human-scale capsule walking on Bridge, Promenade, and Inverted Deck', () => {
    const w = ark.physics.shipWorld;
    const gBridge = w.sampleGravity([0, 211, -2850]);
    const gInverted = w.sampleGravity([0, 318, -1000]);
    const gSpin = w.sampleGravity([840, 0, 1900]);
    const gHangar = w.sampleGravity([20, 10, 2550]);

    check(gBridge[1] < -9.0, `Bridge gravity is -Y (${gBridge[1].toFixed(2)})`);
    check(gInverted[1] > 9.0, `Inverted Dorsal gravity is +Y (${gInverted[1].toFixed(2)})`);
    check(gSpin[0] > 7.5, `Spin Ring gravity pulls radially outward (${gSpin[0].toFixed(2)})`);
    check(Math.hypot(gHangar[0], gHangar[1], gHangar[2]) < 0.05,
        `Zero-G Hangar has ~0 gravity (${Math.hypot(gHangar[0], gHangar[1], gHangar[2]).toFixed(3)})`);

    // Inverted dorsal crate must stay resting upside-down near ceiling y = 320!
    const invPose = w.pose(ark.physics.invertedBodies[0]);
    check(invPose[1] > 318.8 && invPose[1] < 320.1,
        `inverted dorsal crate rests against ceiling y=320 (got y=${invPose[1].toFixed(2)})`);

    // Walk forward on the Bridge deck using moveCapsule and verify horizontal travel + floor support.
    ark.setStation('bridge');
    frames(6);
    const p0 = [...ark.controller.getLocalPos()];
    ark.setOverrideMove({ fwd: 1, strafe: 0, vert: 0 });
    frames(24);
    ark.setOverrideMove(null);
    const p1 = [...ark.controller.getLocalPos()];
    const walkDist = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
    check(walkDist > 0.8 && Math.abs(p1[1] - 210.0) < 0.6,
        `crew walked ${walkDist.toFixed(2)} m on Bridge deck (y=${p1[1].toFixed(2)})`);

    // Walk on the Promenade plaza
    ark.setStation('promenade');
    frames(6);
    const pr0 = [...ark.controller.getLocalPos()];
    ark.setOverrideMove({ fwd: 1, strafe: 0, vert: 0 });
    frames(24);
    ark.setOverrideMove(null);
    const pr1 = [...ark.controller.getLocalPos()];
    const promDist = Math.hypot(pr1[0] - pr0[0], pr1[2] - pr0[2]);
    check(promDist > 0.8 && pr1[1] >= -0.2 && pr1[1] < 1.0,
        `crew walked ${promDist.toFixed(2)} m on Promenade deck (y=${pr1[1].toFixed(2)})`);
});

test('bro.eye DOM audit and multi-station visual verification', () => {
    ark.setStation('bridge');
    ark.setOrbitPreset('day');
    frames(16);
    const audit = bro.eye.audit();
    check(audit.ok, `bro.eye.audit() passed (${JSON.stringify(audit.issues || [])})`);
    const mBridge = bro.eye.measure();
    check(mBridge.lumaMean > 0.04 && mBridge.lumaMean < 0.92 && mBridge.lumaStd > 0.04,
        `Bridge frame healthy exposure/detail (mean=${mBridge.lumaMean.toFixed(3)}, std=${mBridge.lumaStd.toFixed(3)})`);
    shot('arkship_bridge');

    ark.setStation('promenade');
    frames(16);
    const mProm = bro.eye.measure();
    check(mProm.lumaMean > 0.04 && mProm.lumaStd > 0.04,
        `Promenade frame healthy (mean=${mProm.lumaMean.toFixed(3)}, std=${mProm.lumaStd.toFixed(3)})`);
    shot('arkship_promenade');

    ark.setStation('hangar');
    frames(20);
    const mHangar = bro.eye.measure();
    check(mHangar.lumaMean > 0.04 && mHangar.lumaStd > 0.04,
        `Hangar 0G frame healthy exposure/detail (mean=${mHangar.lumaMean.toFixed(3)}, std=${mHangar.lumaStd.toFixed(3)})`);
    shot('arkship_hangar');

    ark.setStation('inverted');
    frames(16);
    shot('arkship_inverted');

    ark.setStation('helm');
    ark.setOrbitPreset('terminator');
    frames(20);
    const mHelm = bro.eye.measure();
    check(mHelm.lumaMean > 0.02 && mHelm.lumaStd > 0.03,
        `Orbital Helm terminator frame healthy (mean=${mHelm.lumaMean.toFixed(3)}, std=${mHelm.lumaStd.toFixed(3)})`);
    shot('arkship_helm_sunset');

    ark.setOrbitPreset('night');
    frames(20);
    shot('arkship_helm_night');
});

test('1.8G main-drive burn non-inertial coupling and Hangar transferBody ejection', () => {
    ark.setStation('bridge');
    ark.setOrbitPreset('day');
    frames(8);
    const w = ark.physics.shipWorld;
    const bridgeCrate = ark.physics.deckBodies[0];
    const zBefore = w.pose(bridgeCrate)[2];
    ark.triggerBurn(18.0, 1.2);
    frames(28);
    const zAfter = w.pose(bridgeCrate)[2];
    check(zAfter > zBefore + 0.25,
        `1.8G main-drive burn accelerated bridge crate aft (+Z): ${zBefore.toFixed(2)} -> ${zAfter.toFixed(2)}`);

    // Eject a cargo pod out the Zero-G Hangar Bay into exterior spaceWorld via transferBody!
    const podId = ark.ejectPod();
    check(podId >= 0 && ark.stats().ejectedCount >= 1, `ejectPod transferred body ${podId} into spaceWorld`);
    const sp0 = ark.physics.spaceWorld.poseD(podId);
    const x0 = sp0[0];
    frames(24);
    const sp1 = ark.physics.spaceWorld.poseD(podId);
    check(sp1[0] > x0 + 6.0, `ejected pod drifted outward in spaceWorld (${x0.toFixed(1)} -> ${sp1[0].toFixed(1)})`);
});

done();
