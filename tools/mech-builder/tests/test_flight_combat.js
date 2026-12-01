// tools/mech-builder/tests/test_flight_combat.js — the proving ground: a
// walker walks and fights, the wheeled carrier drives and its cannon dents a
// building, the gunship climbs and flies, rivals in the player's cost class
// spar, and the HUD passes a bro.eye audit.

import { check, eq, test, done, frames, shot, pumpUntil } from "/lib/kit/test.js";

frames(12);
const mb = globalThis.mechBuilder;
/** Into the proving ground, once its city's buildings stand. */
function launch() {
    mb.enterArena(true);
    pumpUntil(() => mb.arena.cityReady, 30000, 30);
    check(mb.arena.cityReady, 'the city stood');
    frames(4);
}
const run = (n, input) => { for (let i = 0; i < n; i++) mb.arena.stepFixed(1 / 60, typeof input === 'function' ? input(i) : input); };

test('warden: walks down the avenue upright and fires both groups', () => {
    mb.loadPreset('warden');
    launch();
    const a = mb.arena;
    check(a.active && !!a.player, 'arena running with the Warden');
    run(240, (i) => ({ moveF: 1, moveR: 0, up: 0, boost: false, aimYaw: 0, fireGroup: i % 40 === 20 ? 1 : i % 60 === 30 ? 2 : 0 }));
    frames(4);
    const p = a.player.pose();
    check(p.pos[2] < 0, `walked forward from z=10 to z=${p.pos[2].toFixed(1)}`);
    const up = 1 - 2 * (p.quat[0] * p.quat[0] + p.quat[2] * p.quat[2]);
    check(up > 0.9, `stayed upright (up.y=${up.toFixed(2)})`);
    check(a.stats.shotsFired >= 4, `fired (${a.stats.shotsFired} shots)`);
    shot('arena_warden');
    mb.enterHangar();
    frames(2);
});

test('thunderbolt: drives straight, and its cannon dents the tower ahead', () => {
    mb.loadPreset('thunderbolt');
    launch();
    const a = mb.arena;
    eq(a.stats.loose, 0, 'every building stands whole at first');
    run(150, { moveF: 1, moveR: 0, steer: 0, up: 0, boost: false, aimYaw: 0 });
    const mid = a.player.pose().pos;
    check(mid[2] < 0, `drove forward from z=10 to z=${mid[2].toFixed(1)}`);
    check(Math.abs(mid[0]) < 2, `and straight (x=${mid[0].toFixed(2)})`);
    a.setControls({ aimYaw: 0, aimPitch: 0.02 });
    run(300, { moveF: 0, moveR: 0, steer: 0, up: 0, boost: false, fireGroup: 1 });
    frames(4);
    check(a.stats.shotsFired >= 2, `cannon fired (${a.stats.shotsFired})`);
    check(a.stats.dents > 0, `a building took dents (${a.stats.dents}, ${a.stats.loose} cells loose)`);
    shot('arena_thunderbolt');
    mb.enterHangar();
    frames(2);
});

test('mosquito: lifts off, climbs and flies forward', () => {
    mb.loadPreset('mosquito');
    launch();
    const a = mb.arena;
    run(180, (i) => ({ moveF: i > 60 ? 1 : 0, moveR: 0, up: i < 120 ? 1 : 0, boost: i > 60, aimYaw: 0, fireGroup: i > 90 && i % 6 === 0 ? 1 : 0 }));
    frames(4);
    const p = a.player.pose().pos;
    check(p[1] > 8, `climbed to ${p[1].toFixed(1)} m`);
    check(p[2] < 4, `flew forward to z=${p[2].toFixed(1)}`);
    check(a.stats.shotsFired >= 4, `nose gun fired (${a.stats.shotsFired})`);
    shot('arena_mosquito');
    mb.enterHangar();
    frames(2);
});

test('rivals: one of the player\'s cost class and two named ones spar; the HUD audits clean', () => {
    mb.loadPreset('bastion');
    launch();
    const a = mb.arena;
    const id = a.spawnRivalInClass(mb.compiled.telemetry.costClass);
    a.spawnRival('skitter');
    a.spawnRival('mosquito');
    eq(a.rivals.length, 3, `three rivals (class match: ${id})`);
    run(240, (i) => ({ moveF: 0.6, moveR: 0, up: 0, boost: false, aimYaw: 0, fireGroup: i % 50 === 25 ? 1 : 0 }));
    frames(4);
    for (const m of [a.player, ...a.rivals]) {
        const q = m.pose().pos;
        check(q.every(Number.isFinite), `${m.compiled.blueprint.name} pose finite`);
    }
    shot('arena_bastion_rivals');
    if (globalThis.bro && bro.eye && bro.eye.audit) {
        const audit = bro.eye.audit({ minContrast: 4.0 });
        for (const it of (audit.issues || []).filter((x) => x.severity === 'error').slice(0, 6)) console.log(`  [${it.severity}] ${it.rule} ${it.selector}: ${it.message}`);
        eq(audit.errorCount, 0, 'arena HUD audit errors');
    }
    mb.enterHangar();
    frames(4);
    eq(mb.mode, 'hangar', 'back in the hangar');
});

done('mech-builder:flight_combat');
