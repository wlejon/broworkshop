// tools/mech-builder/tests/test_flight_combat.js — End-to-end physics, construction-driven capabilities,
// control mapping, building deformation/collapse & AI sparring across all 6 flagship vehicles.

import { check, eq, test, done, frames, shot } from "/lib/kit/test.js";

frames(12);
const mb = globalThis.mechBuilder;

test('mosquito: VTOL liftoff, Interceptor Cruise [V], Quick-Dash [Q] & autocannon strafe', () => {
    mb.loadPreset('mosquito');
    mb.enterArena(true);
    frames(4);
    const arena = mb.arena;
    check(arena.active && !!arena.player, 'arena active with Mosquito');

    for (let i = 0; i < 120; i++) {
        arena.stepFixed(1 / 60, {
            moveF: i > 20 ? 1.0 : 0.3,
            moveR: i > 75 ? 0.35 : 0,
            up: i < 45 ? 1.0 : 0.05,
            boost: i > 30,
            dash: i === 55,
            flightMode: i > 45 ? 'cruise' : 'hover',
            siege: false,
            aimYaw: 0,
            aimPitch: -0.05,
            fireGroup: i > 50 && i % 4 === 0 ? 1 : 0,
        });
    }
    frames(4);
    const p = arena.player.pose().pos;
    check(p[1] > 14, `mosquito climbed cleanly to ${p[1].toFixed(1)} m AGL`);
    check(p[2] < -20, `mosquito cruised forward fast to z=${p[2].toFixed(1)} m`);
    check(arena.stats.shotsFired >= 8, `autocannons fired (${arena.stats.shotsFired})`);
    shot('arena_mosquito_flight');
    mb.enterHangar();
    frames(4);
});

test('wheeled_artillery: 8x8 straight tracking, Siege Lock (+35% ROF), 203mm howitzer & MLRS building bombardment', () => {
    mb.loadPreset('wheeled_artillery');
    mb.enterArena(true);
    frames(4);
    const arena = mb.arena;
    // Verify all 6 skyscrapers stand rock-solid on spawn before bombardment!
    check(arena.stats.fracturedCells === 0, `all 6 city buildings stand intact before fire (collapsed=${arena.stats.fracturedCells})`);

    // 1.5s straight drive forward down the urban avenue
    for (let i = 0; i < 90; i++) {
        arena.stepFixed(1 / 60, {
            moveF: 1.0, moveR: 0, steer: 0, up: 0, boost: false,
            flightMode: 'hover', siege: false, aimYaw: 0, aimPitch: -0.02,
        });
    }
    const midPos = arena.player.pose().pos;
    check(midPos[2] < 3, `8x8 drove briskly forward from z=10 to z=${midPos[2].toFixed(1)}`);
    check(Math.abs(midPos[0]) < 1.5, `8x8 tracked straight without wheel caster drift (x=${midPos[0].toFixed(2)})`);

    // Engage Siege Lock & bombard central target tower (0, -86) with 203mm howitzer + MLRS pods
    arena.setControls({ camMode: 'artillery', aimYaw: 0, aimPitch: 0.08, siege: true });
    for (let i = 0; i < 200; i++) {
        const fireG = (i === 25 || i === 120) ? 1 : (i === 40 ? 2 : 0);
        arena.stepFixed(1 / 60, {
            moveF: 0, moveR: 0, steer: 0, up: 0, boost: false,
            flightMode: 'hover', siege: true, aimYaw: 0, aimPitch: 0.08,
            fireGroup: fireG,
        });
    }
    frames(4);
    check(arena.player.state.siege === true, 'siege lock active');
    check(arena.stats.shotsFired >= 4, `artillery + MLRS fired (${arena.stats.shotsFired})`);
    check(arena.stats.deformedVerts > 0 || arena.stats.fracturedCells > 0,
        `artillery damaged building (dents=${arena.stats.deformedVerts}, cells=${arena.stats.fracturedCells})`);
    shot('arena_artillery_bombard');
    mb.enterHangar();
    frames(4);
});

test('bulwark: bipedal stride, jump-jet leap, seismic ground-slam, building breach & AI sparring', () => {
    mb.loadPreset('bulwark');
    mb.enterArena(true);
    frames(4);
    const arena = mb.arena;
    arena.spawnRival('mosquito');
    arena.spawnRival('wheeled_artillery');
    check(arena.rivals.length === 2, '2 AI sparring rivals spawned');

    for (let i = 0; i < 220; i++) {
        const jump = i > 40 && i < 88 ? 1 : 0;
        const fireG = i % 30 === 10 ? 1 : (i % 40 === 20 ? 2 : 0);
        arena.stepFixed(1 / 60, {
            moveF: 1.0, moveR: 0, up: jump, boost: i > 20,
            flightMode: 'hover', siege: false, aimYaw: 0, aimPitch: 0.04,
            fireGroup: fireG,
        });
    }
    frames(4);
    const bp = arena.player.pose().pos;
    check(Number.isFinite(bp[0]) && Number.isFinite(bp[1]) && Number.isFinite(bp[2]), 'bulwark pose finite');
    check(arena.stats.deformedVerts > 0 || arena.stats.fracturedCells > 0,
        `bulwark deformed/breached building (dents=${arena.stats.deformedVerts}, cells=${arena.stats.fracturedCells})`);
    shot('arena_bulwark_combat');

    if (globalThis.bro && bro.eye && bro.eye.audit) {
        const audit = bro.eye.audit({ minContrast: 4.0 });
        console.log(`bro.eye.audit arena: score=${audit.score?.toFixed?.(2)} errors=${audit.errorCount} warnings=${audit.warningCount}`);
        for (const it of (audit.issues || []).filter((x) => x.severity === 'error').slice(0, 6)) {
            console.log(`  [${it.severity}] ${it.rule} ${it.selector}: ${it.message}`);
        }
        check(audit.errorCount === 0, `expected 0 arena HUD audit errors, got ${audit.errorCount}`);
    }
    if (globalThis.bro && bro.eye && bro.eye.measure) {
        const m = bro.eye.measure();
        console.log(`bro.eye.measure arena: luma=${m.meanLuminance?.toFixed?.(3) ?? m.luma?.toFixed?.(3)} contrast=${m.contrast?.toFixed?.(3)}`);
    }
    mb.enterHangar();
    frames(4);
});

test('lynx + wraith: Jet-Skate street glide & Wraith Repulsor hover skimming + twin railguns', () => {
    // Lynx high-speed street Jet-Skate
    mb.loadPreset('lynx_striker');
    mb.enterArena(true);
    const arena = mb.arena;
    let sawJetSkate = false;
    for (let i = 0; i < 70; i++) {
        arena.stepFixed(1 / 60, { moveF: 1.0, moveR: 0, up: 0, boost: true, flightMode: 'hover', siege: false, aimYaw: 0, aimPitch: 0 });
        if (arena.player.state.jetSkating) sawJetSkate = true;
    }
    check(sawJetSkate, 'Lynx engaged street Jet-Skate mode');
    check(arena.player.pose().pos[2] < -10, `Lynx jet-skated fast to z=${arena.player.pose().pos[2].toFixed(1)}`);

    // Wraith Repulsor Tank frictionless hover skim + twin railgun burst
    mb.loadPreset('hover_lancer');
    mb.enterArena(true);
    for (let i = 0; i < 80; i++) {
        arena.stepFixed(1 / 60, {
            moveF: 1.0, moveR: 0.3, up: 0, boost: true, flightMode: 'hover', siege: false,
            aimYaw: 0, aimPitch: 0, fireGroup: i === 45 ? 1 : 0,
        });
    }
    frames(4);
    const wp = arena.player.pose().pos;
    check(wp[1] > 0.6 && wp[1] < 5.0, `Wraith hovered cleanly at y=${wp[1].toFixed(2)} m`);
    check(wp[2] < -6, `Wraith skimmed forward to z=${wp[2].toFixed(1)} m`);
    shot('arena_wraith_hover');
    mb.enterHangar();
    frames(4);
    eq(mb.mode, 'hangar', 'returned cleanly to hangar');
});

done('mech-builder:flight_combat');
