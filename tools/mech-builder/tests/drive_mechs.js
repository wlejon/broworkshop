// tools/mech-builder/tests/drive_mechs.js — every starter mech played as a
// player plays it: picked from the preset list, launched with the button,
// driven with held keys, turned by right-dragging the camera, fired with the
// left button, Q and E, jumped or climbed with Space, the camera zoomed with
// the wheel. It reports what each did (how far, which way, upright, hurt,
// shots, dents) and shoots the moments to look at; it fails where a player
// would be stuck: no motion, toppled, hurt by its own fire, through the floor.
//
//   bro-headless --width 1600 --height 900 . tests/drive_mechs.js [-- warden mosquito ...]

import { check, test, done, frames, shot, setValue, clickOn, pumpUntil } from "/lib/kit/test.js";

const mb = globalThis.mechBuilder;
frames(12);

const only = (bro.app?.argv ?? []).filter((a) => !a.startsWith('-'));
const DESIGNS = only.length ? only : ['warden', 'bastion', 'thunderbolt', 'mosquito', 'skitter'];

// The canvas's middle, in viewport coordinates.
function mid() {
    const r = mb.vp.canvas.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
}
const KEY = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', q: 'KeyQ', e: 'KeyE', ' ': 'Space', shift: 'ShiftLeft', b: 'KeyB', c: 'KeyC' };
const BTN = { left: 0, right: 2 };   // DOM buttons

function hold(keys, n, each) {
    for (const k of keys) keyDown(KEY[k]);
    for (let i = 0; i < n; i++) { if (each) each(i); frames(1); }
    for (const k of keys) keyUp(KEY[k]);
    frames(1);
}
/** Right-drag across the canvas by (dx, dy) in `n` moves. */
function look(dx, dy, n = 12) {
    const [x, y] = mid();
    mouseMove(x, y);
    mouseDown(x, y, BTN.right);
    for (let i = 1; i <= n; i++) { mouseMove(x + dx * i / n, y + dy * i / n); frames(1); }
    mouseUp(x + dx, y + dy, BTN.right);
    frames(1);
}
function report(tag) {
    const p = mb.arena.player, pos = p.pose().pos, q = p.pose().quat;
    const up = 1 - 2 * (q[0] * q[0] + q[2] * q[2]);
    const fwd = [-2 * (q[0] * q[2] + q[3] * q[1]), 0, -(1 - 2 * (q[0] * q[0] + q[1] * q[1]))];
    const st = p.state, s = mb.arena.stats;
    const r = {
        pos: pos.map((v) => +v.toFixed(2)), heading: +(Math.atan2(-fwd[0], -fwd[2]) * 180 / Math.PI).toFixed(0), up: +up.toFixed(2),
        hp: Math.round(st.hp), energy: +st.energy.toFixed(2), power: +st.power.toFixed(2), state: st.flightState,
        shots: s.shotsFired, hits: s.hitsLanded, dents: s.dents, loose: s.loose, aimYaw: +(mb.arena.aim.yaw * 180 / Math.PI).toFixed(0),
    };
    console.log(`  ${tag}: ${JSON.stringify(r)}`);
    return r;
}

for (const id of DESIGNS) {
    test(`drive ${id}`, () => {
        if (mb.mode === 'arena') { clickOn('#btn-launch'); frames(2); }
        setValue('#preset-select', `starter:${id}`);
        frames(2);
        clickOn('#btn-launch');
        check(mb.mode === 'arena', 'Launch took it to the proving ground');
        pumpUntil(() => mb.arena.cityReady, 30000, 30);
        check(mb.arena.cityReady, 'the city stood');
        frames(30);
        const caps = mb.compiled.telemetry.capabilities;
        console.log(`${id}: ${mb.compiled.telemetry.archetype}, ${caps.join(' ')}, ${mb.compiled.telemetry.massTons.toFixed(1)} t`);
        for (const w of mb.compiled.warnings) console.log(`  warning: ${w}`);
        check(!mb.compiled.warnings.some((w) => / fires /.test(w)), 'every weapon faces forward');
        const r0 = report('start');
        shot(`drive_${id}_0start`);

        // Look up the avenue at the tower closing it, high on its face, and fire every group:
        // each shot strikes where the crosshair was.
        look(0, -110);
        frames(40);
        const aimAt = mb.arena.aim.point, range = mb.arena.aim.point.map((v, k) => v - r0.pos[k]);
        console.log(`  aim at ${aimAt.map((v) => v.toFixed(1))} (${Math.hypot(...range).toFixed(0)} m off)`);
        shot(`drive_${id}_0aim`);
        const [cx, cy] = mid();
        mouseMove(cx, cy);
        // (A second apart: a shot striking the dust and pieces of the one before is not a miss.)
        mouseDown(cx, cy, BTN.left); frames(6); mouseUp(cx, cy, BTN.left);
        frames(60);
        hold(['q'], 6);
        frames(60);
        hold(['e'], 6);
        frames(150);
        shot(`drive_${id}_0struck`);
        const mine = mb.arena.impacts.filter((h) => h.player);
        const byKind = new Map();
        // The miss across the line of fire (a shot going on into the hole the one before it
        // punched strikes deeper along the same line: that is a hit).
        const u = range.map((v) => v / Math.hypot(...range));
        for (const h of mine) {
            const dv = h.point.map((v, k) => v - aimAt[k]), along = dv.reduce((s, v, k) => s + v * u[k], 0);
            const d = Math.hypot(...dv.map((v, k) => v - along * u[k]));
            byKind.set(h.kind, [...(byKind.get(h.kind) ?? []), d]);
        }
        for (const [kind, ds] of byKind) {
            const worst = Math.max(...ds), mean = ds.reduce((s, v) => s + v, 0) / ds.length;
            console.log(`  ${kind}: ${ds.length} struck, mean ${mean.toFixed(2)} m, worst ${worst.toFixed(2)} m from the crosshair`);
            if (mean > 1) for (const h of mine.filter((x) => x.kind === kind).slice(0, 4)) console.log(`    at ${h.point.map((v, k) => (v - aimAt[k]).toFixed(1))} from it`);
            check(mean < (kind === 'missiles' ? 4 : 1.5), `${kind} struck at the crosshair (mean ${mean.toFixed(2)} m off)`);
        }
        check(mine.length > 0, `its shots struck something (${mine.length})`);
        look(0, 110);
        frames(20);

        // Forward three seconds: up to speed at once.
        // (A walker in a quarter second; a flyer, pushing air, in half; a car, whose top speed
        // takes a straight to reach, pulls away at 1 g or better.)
        const flyer = mb.compiled.telemetry.twr > 1.05, car = mb.compiled.groups.wheels.length >= 2;
        const at = flyer ? 30 : car ? 24 : 15;
        let early = 0;
        hold(['w'], 180, (i) => { if (i === at) early = mb.arena.player.state.speed; });
        const top = mb.arena.player.state.speed;
        console.log(`  speed at ${at / 60} s ${early.toFixed(1)} of ${top.toFixed(1)} m/s`);
        if (car) check(early > 9.81 * at / 60, `snappy: pulled away at ${(early / (at / 60) / 9.81).toFixed(1)} g`);
        else check(early > top * 0.7, `snappy: ${Math.round(early / top * 100)}% of its speed in ${at / 60} s`);
        const r1 = report('W 3 s');
        check(r1.pos[2] < r0.pos[2] - 3, `forward moved it (dz ${(r1.pos[2] - r0.pos[2]).toFixed(1)})`);
        check(r1.up > 0.85, `upright after W (${r1.up})`);
        check(r1.pos[1] > -0.5, `above the ground (${r1.pos[1]})`);
        shot(`drive_${id}_1forward`);

        // Look 90° right by dragging (the open side of the avenue), then go forward again: a
        // walker turns to the look, a car steers with D.
        look(460, 0);
        const rl = report('right-drag right');
        check(Math.abs(rl.aimYaw - r1.aimYaw) > 45, `the drag turned the look (${r1.aimYaw}° → ${rl.aimYaw}°)`);
        if (caps.includes('drive') || caps.includes('skid')) hold(['w', 'd'], 150);
        else hold(['w'], 150);
        const r2 = report('turned + W 2.5 s');
        const v = mb.arena.player.state.speed;
        frames(60);
        const rs = report('let go 1 s');
        const coast = Math.hypot(rs.pos[0] - r2.pos[0], rs.pos[2] - r2.pos[2]);
        // (Stopping at 0.8 g or better, and a metre's give.)
        check(coast < v * v / (2 * 0.8 * 9.81) + 1, `it stopped when let go (${coast.toFixed(1)} m on from ${v.toFixed(1)} m/s)`);
        shot(`drive_${id}_2turned`);
        const turned = Math.abs(((r2.heading - r1.heading + 540) % 360) - 180);
        check(turned > 30, `it turned (${r1.heading}° → ${r2.heading}°)`);

        // Wheel out, then back in.
        const [mx, my] = mid();
        for (let i = 0; i < 4; i++) { wheel(mx, my, 1); frames(1); }
        check(mb.arena.camZoom > 1.2, `the wheel pulled the camera out (${mb.arena.camZoom.toFixed(2)})`);
        frames(20);
        shot(`drive_${id}_3zoomed`);
        for (let i = 0; i < 4; i++) { wheel(mx, my, -1); frames(1); }

        // Turn back toward the towers and fire each group.
        look(-460, 60);
        frames(90);
        // Each group's guns bear on the crosshair (their shots solve onto it), as its tick says.
        const aimPt = mb.arena.aim.point;
        for (const g of [1, 2, 3]) {
            const c = mb.arena.player.weaponConvergence(g, aimPt);
            if (!c) continue;
            const to = aimPt.map((v, k) => v - c.pos[k]), tl = Math.hypot(...to);
            const off = Math.acos(Math.max(-1, Math.min(1, to.reduce((s, v, k) => s + v * c.dir[k], 0) / tl))) * 180 / Math.PI;
            const tick = document.getElementById(`tick-${g}`);
            console.log(`  G${g} barrel ${off.toFixed(1)}° off the crosshair ${tl.toFixed(0)} m off: ${c.onTarget ? 'bears' : 'cannot bear'}, tick ${tick.className}`);
            // (Judged only where the aim is far enough off that the guns' parallax from the camera does not dominate.)
            if (tl > 8) check(c.onTarget, `G${g} bears on the crosshair (${off.toFixed(1)}° off)`);
        }
        const hp0 = mb.arena.player.state.hp, shots0 = mb.arena.stats.shotsFired;
        mouseMove(mx, my);
        mouseDown(mx, my, BTN.left);
        frames(90);
        mouseUp(mx, my, BTN.left);
        frames(10);
        const rf1 = report('LMB 1.5 s');
        hold(['q'], 90);
        const rf2 = report('Q 1.5 s');
        hold(['e'], 90);
        frames(120);
        const rf3 = report('E 1.5 s + 2 s');
        shot(`drive_${id}_4fired`);
        check(rf3.shots > shots0, `it fired (${rf3.shots - shots0} shots)`);
        check(rf3.hp >= hp0 - 1, `its own fire did not hurt it (hp ${hp0} → ${rf3.hp})`);
        check(rf3.up > 0.8, `upright after firing (${rf3.up})`);
        void rf1; void rf2;

        // Space: a walker jumps and lands on its feet; a flyer climbs.
        const y0 = mb.arena.player.pose().pos[1];
        let peak = y0, minY = y0;
        hold([' '], 40, () => { const y = mb.arena.player.pose().pos[1]; peak = Math.max(peak, y); minY = Math.min(minY, y); });
        for (let i = 0; i < 150; i++) { frames(1); const y = mb.arena.player.pose().pos[1]; peak = Math.max(peak, y); minY = Math.min(minY, y); if (i === 10) shot(`drive_${id}_5space`); }
        const rj = report(`Space (peak +${(peak - y0).toFixed(2)} m, low ${(minY - y0).toFixed(2)} m)`);
        check(minY > y0 - 0.6, `Space did not drop it (lowest ${(minY - y0).toFixed(2)} m)`);
        if (caps.includes('walk') || caps.includes('hover') || caps.includes('jump')) check(peak > y0 + 0.5, `Space lifted it (+${(peak - y0).toFixed(2)} m)`);
        check(rj.up > 0.8, `upright after Space (${rj.up})`);
        shot(`drive_${id}_6after`);
    });
}

// Every walker climbs: walked at the rowhouse beside the avenue (its roof 9 m up), it goes up
// the face, digging footholds, and out onto the roof, upright the whole way; let go of halfway
// up a face, it hangs there; walked away from it, it drops back to the street on its feet.
function launchDesign(id) {
    if (mb.mode === 'arena') { clickOn('#btn-launch'); frames(2); }
    setValue('#preset-select', `starter:${id}`);
    frames(2);
    clickOn('#btn-launch');
    pumpUntil(() => mb.arena.cityReady, 30000, 30);
    frames(30);
}
const upOf = () => { const q = mb.arena.player.pose().quat; return 1 - 2 * (q[0] * q[0] + q[2] * q[2]); };
for (const id of DESIGNS) {
    test(`climb ${id}`, () => {
        launchDesign(id);
        if (!mb.compiled.telemetry.capabilities.includes('walk') || mb.compiled.telemetry.twr > 1.05) { console.log(`  ${id}: no legs to climb with`); return; }
        const P = () => mb.arena.player;
        // Up the avenue to beside the rowhouse, then a look left at it.
        keyDown(KEY.w);
        for (let i = 0; i < 600 && P().pose().pos[2] > -9; i++) frames(1);
        keyUp(KEY.w);
        frames(40);
        look(-460, 0);
        frames(40);
        const roof = mb.arena.city.raycast([-17, 60, -9], [0, -1, 0], 100).point[1];
        const d0 = mb.arena.stats.dents;
        let top = 0, least = 1, leastAt = '';
        hold(['w'], 540, (i) => {
            top = Math.max(top, P().pose().pos[1]);
            if (upOf() < least) { least = upOf(); leastAt = `${(i / 60).toFixed(2)} s at ${P().pose().pos.map((v) => v.toFixed(1))}${P().state.climbY != null ? ' climbing' : ''}`; }
            if (i === 150) shot(`climb_${id}_face`);
        });
        console.log(`  climbed to ${top.toFixed(1)} m (roof ${roof.toFixed(1)} m), upright at least ${least.toFixed(2)} (${leastAt}), dents +${mb.arena.stats.dents - d0}`);
        check(top > roof - 1, `it climbed onto the roof (${top.toFixed(1)} of ${roof.toFixed(1)} m)`);
        check(least > 0.8, `upright as it climbed (${least.toFixed(2)})`);
        frames(90);
        check(upOf() > 0.9, `on its feet after (${upOf().toFixed(2)})`);

        // Afresh, at the face again, let go halfway up: it hangs on.
        launchDesign(id);
        keyDown(KEY.w);
        for (let i = 0; i < 600 && P().pose().pos[2] > -9; i++) frames(1);
        keyUp(KEY.w);
        frames(40);
        look(-460, 0);
        frames(40);
        keyDown(KEY.w);
        for (let i = 0; i < 400 && P().pose().pos[1] < 4; i++) frames(1);
        keyUp(KEY.w);
        const yHang = P().pose().pos[1];
        frames(90);
        const yAfter = P().pose().pos[1];
        shot(`climb_${id}_hang`);
        console.log(`  let go at ${yHang.toFixed(1)} m: ${yAfter.toFixed(1)} m 1.5 s on`);
        if (yHang > 3) check(yAfter > yHang - 1, `it hung on the face (${yHang.toFixed(1)} → ${yAfter.toFixed(1)} m)`);
        hold(['s'], 60);
        frames(120);
        check(P().pose().pos[1] < 1.5 && upOf() > 0.9, `walked away from the face, it is back on the street on its feet (y ${P().pose().pos[1].toFixed(1)}, up ${upOf().toFixed(2)})`);
    });
}

done('drive_mechs');
