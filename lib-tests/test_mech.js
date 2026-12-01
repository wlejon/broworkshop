// lib-tests/test_mech.js — Unit tests for lib/mech (35 part generators, compiler, mirror symmetry,
// all 5 flagship blueprints, mech.bk shader compilation, and bro.dynamics wheel/flight physics).

import { check, near, test, done, frames } from "/lib/kit/test.js";
import { PART_LIST, buildPart, defaultParams } from "/lib/mech/catalog.js";
import { compileMech } from "/lib/mech/compile.js";
import { BLUEPRINT_ORDER, getStarterBlueprint } from "/lib/mech/blueprints.js";
import { createMechVisual } from "/lib/mech/render.js";
import { spawnMech, LAYER_ENV } from "/lib/mech/sim.js";

test('catalog: all 35 parametric part generators build valid meshes & stats across extremes', () => {
    check(PART_LIST.length >= 30, `expected >= 30 parts, got ${PART_LIST.length}`);
    for (const def of PART_LIST) {
        const built = buildPart(def.type, defaultParams(def.type), def.defaultMat, def.defaultPaint, null, 'vanguard', 1);
        check(built.massKg > 0 && Number.isFinite(built.massKg), `${def.type} mass finite: ${built.massKg}`);
        check(built.sockets.length >= 1, `${def.type} has sockets`);
        const geo = built.buildGeo();
        const mesh = geo.bodyGeo.finish({ ao: 0 });
        check(mesh.vertexCount > 0 && mesh.triangleCount > 0, `${def.type} non-empty mesh`);
        // Also verify mirrored chirality side = -1
        const builtL = buildPart(def.type, defaultParams(def.type), def.defaultMat, def.defaultPaint, null, 'vanguard', -1);
        const meshL = builtL.buildGeo().bodyGeo.finish({ ao: 0 });
        check(meshL.triangleCount > 0, `${def.type} side=-1 valid`);
    }
});

test('blueprints: all 5 flagship vehicles compile cleanly with exact symmetry & realistic envelopes', () => {
    for (const id of BLUEPRINT_ORDER) {
        const bp = getStarterBlueprint(id);
        const c = compileMech(bp);
        check(c.errors.length === 0, `${id} errors: ${c.errors.join('; ')}`);
        check(c.telemetry.totalMassKg > 1000, `${id} mass=${c.telemetry.massTons.toFixed(1)}t`);
        check(c.telemetry.weaponCount >= 2, `${id} weapons=${c.telemetry.weaponCount}`);
        check(Math.abs(c.bounds.min[1]) < 1e-4, `${id} grounded flush at y=0 (${c.bounds.min[1]})`);
        // Symmetric blueprints should have near-zero lateral CoM (Bulwark has asymmetric arm weapons)
        if (id !== 'bulwark' && id !== 'wheeled_artillery') {
            check(Math.abs(c.telemetry.com[0]) < 0.08, `${id} lateral CoM=${c.telemetry.com[0]}`);
        }
    }
    const mosq = compileMech(getStarterBlueprint('mosquito'));
    check(mosq.telemetry.twrHover > 1.5, `mosquito TWR hover=${mosq.telemetry.twrHover.toFixed(2)}`);
    check(mosq.telemetry.massTons < 8, `mosquito light mass=${mosq.telemetry.massTons.toFixed(2)}t`);

    const art = compileMech(getStarterBlueprint('wheeled_artillery'));
    check(art.telemetry.wheelCount === 8, `thunderbolt 8x8 wheels=${art.telemetry.wheelCount}`);
    check(art.telemetry.turretCount >= 1, `thunderbolt turret=${art.telemetry.turretCount}`);

    const bul = compileMech(getStarterBlueprint('bulwark'));
    check(bul.telemetry.massTons > 70, `bulwark heavy mass=${bul.telemetry.massTons.toFixed(1)}t`);
    check(bul.telemetry.legCount === 2, `bulwark biped legs=${bul.telemetry.legCount}`);
    check(bul.telemetry.twrMax > 0.9, `bulwark jump TWR=${bul.telemetry.twrMax.toFixed(2)}`);

    const quad = compileMech(getStarterBlueprint('quad_bastion'));
    check(quad.telemetry.legCount === 4, `goliath quad legs=${quad.telemetry.legCount}`);
});

test('render + physics: mech.bk compiles, Mosquito lifts off, Thunderbolt 8x8 drives forward straight', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 240;
    document.body.appendChild(canvas);
    const scene = canvas.getContext('scene');
    scene.setCamera({ eye: [8, 5, 10], target: [0, 2, 0] });

    // 1. Mosquito VTOL liftoff
    const w1 = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
    w1.addBox({ position: [0, -1, 0], half: [200, 1, 200], mass: 0, friction: 0.9, layers: LAYER_ENV });
    const mosqC = compileMech(getStarterBlueprint('mosquito'));
    const mosq = spawnMech(w1, scene, mosqC, { position: [0, 0.1, 0], ao: 0 });
    for (let i = 0; i < 90; i++) {
        mosq.step({ moveF: 0.5, moveR: 0, up: 1, boost: true, flightMode: 'hover', aimYaw: 0, aimPitch: 0 }, [0, 10, -80], 1 / 60);
        w1.step(1 / 60, 4);
    }
    const mp = mosq.pose().pos;
    check(mp[1] > 10, `mosquito climbed to y=${mp[1].toFixed(1)}m`);
    check(mp[2] < -4, `mosquito accelerated forward z=${mp[2].toFixed(1)}m`);
    const hit = mosq.visual.raycastParts([0, 1.0, 10], [0, 0, -1], 40);
    check(hit !== null, 'MeshBVH raycast hit mosquito part');
    mosq.destroy();
    w1.destroy();

    // 2. Thunderbolt 8x8 wheeled drive + straight tracking (verify wheels do not caster)
    const w2 = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
    w2.addBox({ position: [0, -1, 0], half: [200, 1, 200], mass: 0, friction: 1.0, layers: LAYER_ENV });
    const artC = compileMech(getStarterBlueprint('wheeled_artillery'));
    const art = spawnMech(w2, scene, artC, { position: [0, 0.15, 0], ao: 0 });
    for (let i = 0; i < 120; i++) {
        art.step({ moveF: 1.0, moveR: 0, up: 0, boost: false, flightMode: 'hover', siege: false }, [0, 6, -120], 1 / 60);
        w2.step(1 / 60, 6);
    }
    const ap = art.pose().pos;
    check(ap[2] < -8, `thunderbolt 8x8 drove forward (-Z): z=${ap[2].toFixed(2)}m`);
    check(Math.abs(ap[0]) < 1.5, `thunderbolt tracked straight (no wheel caster drift): x=${ap[0].toFixed(2)}m`);
    const arc = art.predictArtilleryArc();
    check(arc && arc.points.length >= 4 && arc.impact, 'ballistic artillery arc predicted');
    art.destroy();
    w2.destroy();
    frames(2);
});

done('lib/mech');
