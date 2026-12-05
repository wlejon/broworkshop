// tools/mech-builder/arena.js — the proving ground: a city block of
// metropolis's buildings (arena_city.js: they dent where struck, and break
// only past what a dent takes), avenues and a ramp, the player's mech driven
// by controls.js, rival mechs from the starter designs (by name, or one in
// the player's cost class), projectiles that strike as bodies (their punch
// dents the buildings), a hitscan laser, and the chase / overview / close /
// cockpit cameras handed to the viewport through vp.onView: a right-button
// drag (or a locked pointer) looks and aims, the wheel pulls the camera in
// and out.

import { SKY, daylight } from "/lib/kit/sky.js";
import { compileMech, qRot } from "/lib/mech/compile.js";
import { getDesign, DESIGN_ORDER } from "/lib/mech/designs.js";
import { spawnMech, LAYER_ENV, LAYER_MECH_AI } from "/lib/mech/sim.js";
import { createArenaFX } from "./effects.js";
import { createArenaCity, ARENA_LOTS } from "./arena_city.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// A shot body's mass over the round's: what it strikes a building with, so a
// cannon dents a wall and a gatling scuffs it.
const PUNCH = { cannon: 18, missiles: 20, gatling: 3 };
const SHOT_LIFE = { cannon: 5, missiles: 7, gatling: 3 };
const SHOT_COLOR = { cannon: '#ffd254', missiles: '#ff9d2e', gatling: '#ffe07a' };

const compiledDesigns = new Map();
function compiledDesign(id) {
    if (!compiledDesigns.has(id)) compiledDesigns.set(id, compileMech(getDesign(id)));
    return compiledDesigns.get(id);
}

export function createArena(vp, audio, controls, callbacks) {
    const scene = vp.scene;
    let active = false;
    let world = null;
    let arenaRoot = null;
    let sun = null;   // the daylight rig (its light: sun.sun)
    let fx = null;
    let player = null;
    let rivals = [];
    let city = null, cityToken = 0;
    let projectiles = [];
    let pendingShots = [];

    const keys = new Set();
    const mouseBtns = new Set();
    let aimYaw = 0, aimPitch = -0.05;
    let camZoom = 1;       // the chase cameras' distance, as a share of their own (the wheel)
    let camMode = 'chase'; // 'chase' | 'artillery' | 'close' | 'cockpit'
    let cameraShake = 0;
    let camPos = [0, 8, 22];
    let camCenter = null, camDist = null;   // the orbit's centre (smoothed) and how far back it sits
    let camPosShaken = [0, 8, 22];
    let camTarget = [0, 3, -20];
    let camFov = 56;
    let aimWorld = [0, 4, -80], aimRange = 80;
    let simStats = { dents: 0, loose: 0, hitsLanded: 0, shotsFired: 0, groundSlams: 0 };

    // Metropolis's daylight: the physical sky, the real sun, exposure metered
    // by the light falling on the street (its buildings' facades are made for it).
    function applyArenaLighting() {
        if (!sun) sun = daylight(scene, { presets: { day: { ...SKY.afternoon, exposure: { mode: 'auto', meter: 'incident' } } }, pcf: 3, ground: [0.10, 0.11, 0.09] });
        sun.apply('day');
        sun.sun.visible = true;
        scene.setFog({ enabled: false });
        scene.setBloom({ threshold: 1.35, intensity: 0.32, radius: 0.52, iterations: 4 });
    }

    function flat(mesh, color, position, extra = {}) {
        arenaRoot.add(scene.createMesh({ mesh, color, roughness: 0.93, position, castsShadow: false, receivesShadow: true, ...extra }));
    }

    function buildUrbanEnvironment() {
        world.addBox({ position: [0, -1, 0], half: [420, 1, 420], mass: 0, friction: 0.95, layers: LAYER_ENV });
        flat(Mesh.plane(380, 380, 4, 4), '#20242a', [0, 0, 0], { metallic: 0.04 });
        flat(Mesh.box(13, 0.02, 180), '#16191e', [0, 0.015, -75]);
        for (let z = 12; z >= -155; z -= 8) flat(Mesh.box(0.22, 0.025, 2.2), '#c4962c', [0, 0.02, z], { roughness: 0.8 });
        for (const rz of [-40, -80, -120]) flat(Mesh.box(32, 0.03, 0.42), '#d49a2a', [0, 0.025, rz], { emissive: 0.3 });
        for (const cz of [-34, -78]) flat(Mesh.box(120, 0.018, 11), '#171a20', [0, 0.014, cz]);

        // A ramp up and over on the right, to climb.
        for (const rs of [
            { pos: [17, 0.65, -2], tilt: 0.18, half: [4.4, 0.4, 7.6] },
            { pos: [17, 1.98, -15], tilt: 0, half: [4.4, 0.4, 6.2] },
            { pos: [17, 0.65, -28], tilt: -0.18, half: [4.4, 0.4, 7.6] },
        ]) {
            const q = [Math.sin(rs.tilt * 0.5), 0, 0, Math.cos(rs.tilt * 0.5)];
            world.addBox({ position: rs.pos, rotation: q, half: rs.half, mass: 0, friction: 1.0, layers: LAYER_ENV });
            const rm = scene.createMesh({ mesh: Mesh.box(rs.half[0], rs.half[1], rs.half[2]), color: '#464b54', roughness: 0.88, position: rs.pos, castsShadow: true, receivesShadow: true });
            rm.quaternion = q;
            arenaRoot.add(rm);
        }

        // Each lot's pavement; its building comes when its shaders are built.
        for (const l of ARENA_LOTS) {
            const turned = Math.abs(Math.sin(l.yaw)) > 0.5;
            const hx = (turned ? l.d : l.w) * 0.5 + 1.6, hz = (turned ? l.w : l.d) * 0.5 + 1.6;
            flat(Mesh.box(hx, 0.07, hz), '#3a3f47', [l.x, 0.07, l.z], { roughness: 0.9 });
        }
        const token = ++cityToken;
        createArenaCity(scene, world, { layers: LAYER_ENV }).then((c) => {
            if (token === cityToken && active) city = c;
            else c.destroy();
        }).catch((e) => console.error('arena city: ' + e + '\n' + e.stack));
    }

    /**
     * The nearest thing along a ray: a body (World.raycast) or a standing
     * building cell (which has no body). { point, normal, body, building, distance } or null.
     */
    function raycastAll(origin, dir, maxDist, mask) {
        let best = null;
        const h = world.raycast(origin, dir, maxDist, mask);
        if (h) best = { point: h.point, normal: h.normal, body: h.body, building: -1, distance: Math.hypot(h.point[0] - origin[0], h.point[1] - origin[1], h.point[2] - origin[2]) };
        if ((mask & LAYER_ENV) && city) {
            const s = city.raycast(origin, dir, best ? best.distance : maxDist);
            if (s && (!best || s.distance < best.distance)) best = { point: s.point, normal: s.normal, body: null, building: s.g, distance: s.distance };
        }
        return best;
    }

    // The buildings the mechs stand on and climb, once the city stands (lib/mech/sim.js opts.env).
    const mechEnv = {
        raycast: (o, d, max) => (city ? city.env.raycast(o, d, max) : null),
        press: (hit, p, f, dt) => city?.env.press(hit, p, f, dt),
        strike: (hit, p, v, m, size) => city?.env.strike(hit, p, v, m, size),
    };

    /** Damage and shove whichever mech owns body `bodyId`. */
    function damageMechByBody(bodyId, dmg, pt, dir) {
        for (const m of [player, ...rivals]) {
            if (!m || bodyId == null) continue;
            if (m.owns(bodyId)) {
                m.state.hp = Math.max(0, m.state.hp - dmg);
                world.applyImpulse(m.chassis, [dir[0] * dmg * 40, dir[1] * dmg * 40 + dmg * 15, dir[2] * dmg * 40], pt);
            }
        }
    }

    function launchShot(shot) {
        simStats.shotsFired++;
        fx.emitMuzzle(shot.pos, shot.dir, shot.kind);
        audio.weapon(shot.kind);
        if (shot.mech === player) cameraShake = Math.min(1.0, cameraShake + (shot.kind === 'cannon' ? 0.34 : 0.06));
        if (shot.hitscan) {
            const hit = raycastAll(shot.pos, shot.dir, 320, shot.projMask);
            const end = hit ? hit.point : [shot.pos[0] + shot.dir[0] * 260, shot.pos[1] + shot.dir[1] * 260, shot.pos[2] + shot.dir[2] * 260];
            fx.spawnBeam(shot.pos, end, '#4ef2ff', 0.16, 0.14);
            if (hit) {
                simStats.hitsLanded++;
                noteImpact(hit.point, shot.kind, shot.mech);
                fx.emitImpact(hit.point, hit.normal, 1.1, true);
                audio.impact(0.5);
                damageMechByBody(hit.body, shot.impactScale * 18, hit.point, shot.dir);
            }
            return;
        }
        const col = SHOT_COLOR[shot.kind] || '#ffd254';
        const node = scene.createMesh({
            mesh: Mesh.sphere(Math.max(0.14, shot.radius * 1.1), 8, 6),
            color: col, emissive: 4.0, emissiveColor: col, unlit: true, castsShadow: false, position: shot.pos,
        });
        arenaRoot.add(node);
        const body = world.addSphere({
            position: shot.pos, radius: Math.max(0.14, shot.radius), mass: Math.max(8, shot.mass * (PUNCH[shot.kind] || 4)),
            velocity: shot.velocity, gravityScale: shot.gravityScale, bullet: true, layers: shot.projLayer, mask: shot.projMask,
        });
        projectiles.push({ body, node, kind: shot.kind, life: SHOT_LIFE[shot.kind] || 5, blastRadius: shot.blastRadius, impactScale: shot.impactScale, owner: shot.mech, hit: false, target: shot.target, age: 0 });
    }

    // Where the last shots struck (the newest last), for the HUD's hit marker and tests.
    let impacts = [];
    function noteImpact(point, kind, owner) {
        impacts.push({ point: point.slice(), kind, player: owner === player, t: performance.now() });
        if (impacts.length > 32) impacts.shift();
    }

    function stepProjectiles(dt) {
        for (let i = pendingShots.length - 1; i >= 0; i--) {
            pendingShots[i].delay -= dt;
            if (pendingShots[i].delay <= 0) launchShot(pendingShots.splice(i, 1)[0]);
        }

        const hits = world.hits();
        for (let i = 0; i < hits.length; i += 9) {
            const bA = hits[i], bB = hits[i + 1];
            const pt = [hits[i + 2], hits[i + 3], hits[i + 4]];
            const nrm = [hits[i + 5], hits[i + 6], hits[i + 7]];
            const speed = hits[i + 8];
            const pr = projectiles.find((p) => !p.hit && (p.body === bA || p.body === bB));
            if (pr) {
                pr.hit = true;
                simStats.hitsLanded++;
                noteImpact(pt, pr.kind, pr.owner);
                const vel = world.velocity(pr.body);
                const vl = Math.hypot(vel[0], vel[1], vel[2]) || 1;
                const dir = [vel[0] / vl, vel[1] / vl, vel[2] / vl];
                fx.emitImpact(pt, nrm, Math.max(0.6, pr.blastRadius * 0.28), true);
                audio.impact(Math.min(1.5, pr.blastRadius * 0.18));
                if (pr.owner === player && pr.blastRadius > 3) cameraShake = Math.min(1.0, cameraShake + 0.25);
                damageMechByBody(pr.body === bA ? bB : bA, pr.impactScale * 22, pt, dir);
                continue;
            }
            // The player's mech striking a building: dust, a thud and a shake (the dent is the structure's own).
            if (player && city && (bA === player.chassis || bB === player.chassis) && speed > 4.5 && city.buildingAt(pt, 1.5) >= 0) {
                const impulse = player.compiled.telemetry.totalMassKg * speed;
                fx.emitImpact(pt, nrm, Math.min(2.2, impulse / 200000), true);
                audio.impact(Math.min(1.4, impulse / 250000));
                cameraShake = Math.min(1.0, cameraShake + 0.45);
            }
        }

        for (let i = projectiles.length - 1; i >= 0; i--) {
            const p = projectiles[i];
            p.life -= dt;
            // A shot is taken out the step after it strikes, so its blow reaches what it hit.
            if (p.spent || p.life <= 0 || !world.hasBody(p.body)) {
                if (p.node) p.node.destroy();
                if (world.hasBody(p.body)) world.removeBody(p.body);
                projectiles.splice(i, 1);
                continue;
            }
            if (p.hit) p.spent = true;
            const pose = world.pose(p.body);
            const cur = [pose[0], pose[1], pose[2]];
            if (p.node) p.node.position = cur;
            if (p.kind === 'missiles') {
                const v = world.velocity(p.body);
                let vl = Math.hypot(v[0], v[1], v[2]) || 1;
                // Guided: after a moment's boost it turns onto the point it was fired at,
                // harder as it closes (4 rad/s far, 12 near), and speeds up to 1.6x its launch speed.
                p.age += dt;
                if (p.target && p.age > 0.1 && !p.hit) {
                    const to = [p.target[0] - cur[0], p.target[1] - cur[1], p.target[2] - cur[2]];
                    const tl = Math.hypot(...to) || 1;
                    const want = to.map((c) => c / tl), have = [v[0] / vl, v[1] / vl, v[2] / vl];
                    const cosA = clamp(want[0] * have[0] + want[1] * have[1] + want[2] * have[2], -1, 1);
                    const rate = 4 + 8 * clamp(1 - tl / 60, 0, 1);
                    const k = Math.min(1, rate * dt / Math.max(1e-3, Math.acos(cosA)));
                    const nd = have.map((c, j) => c + (want[j] - c) * k);
                    const nl = Math.hypot(...nd) || 1;
                    vl = Math.min(vl * (1 + dt * 1.5), 176);
                    world.setVelocity(p.body, nd.map((c) => c / nl * vl), [0, 0, 0]);
                }
                fx.emitMissileTrail(cur, [v[0] / vl, v[1] / vl, v[2] / vl]);
            }
        }
    }

    function stepRivals(dt) {
        if (!player) return;
        const pPose = player.pose();
        for (const r of rivals) {
            if (r.state.hp <= 0) continue;
            const rp = r.pose();
            const dx = pPose.pos[0] - rp.pos[0], dz = pPose.pos[2] - rp.pos[2];
            const dist = Math.hypot(dx, dz) || 1;
            const desiredYaw = Math.atan2(-dx, -dz);
            const isFlyer = r.compiled.telemetry.twrHover > 1.1;
            const orbitSign = (r.id.charCodeAt(r.id.length - 1) % 2) ? 1 : -1;
            const moveF = dist > 55 ? 0.85 : dist < 24 ? -0.4 : 0.25;
            const moveR = orbitSign * 0.55;
            const up = isFlyer ? (rp.pos[1] < 16 ? 0.75 : rp.pos[1] > 28 ? -0.35 : 0) : 0;
            r.step({ moveF, moveR, steer: moveR, up, boost: false, aimYaw: desiredYaw }, pPose.pos, dt);
            if (dist < 130 && Math.random() < dt * 1.1) {
                for (const s of r.fireGroup(1, [pPose.pos[0], pPose.pos[1] + 2.0, pPose.pos[2]])) pendingShots.push(s);
            }
            if (r.state.thrustFrac > 0.1) {
                for (const n of r.thrusterNozzlesWorld()) fx.emitThruster(n.pos, n.exhaustDir, n.radius, r.state.thrustFrac, false);
            }
        }
    }

    function updateCamera(dt) {
        if (!player) return;
        const p = player.pose();
        const sz = Math.max(3.6, Math.max(...player.compiled.size));
        const lookDir = [-Math.sin(aimYaw) * Math.cos(aimPitch), Math.sin(aimPitch), -Math.cos(aimYaw) * Math.cos(aimPitch)];
        const pivot = [p.pos[0], p.pos[1] + Math.max(1.8, player.compiled.size[1] * 0.62), p.pos[2]];

        // The camera looks exactly along the look (lookDir; tilted down in artillery): where
        // it sits (zoom, a wall it comes in short of, the ground it stays above, its lag)
        // never changes where the screen's centre points, so neither does the aim.
        const viewDir = camMode === 'artillery'
            ? (() => { const pt = aimPitch - 0.3; return [-Math.sin(aimYaw) * Math.cos(pt), Math.sin(pt), -Math.cos(aimYaw) * Math.cos(pt)]; })()
            : lookDir;
        // The orbit's centre: over the mech (the cockpit's at its front; artillery's high off the shoulder).
        const rx = Math.cos(aimYaw), rz = -Math.sin(aimYaw);
        let center, back;
        if (camMode === 'cockpit') {
            center = [pivot[0] + lookDir[0] * (sz * 0.22), pivot[1] + 0.55, pivot[2] + lookDir[2] * (sz * 0.22)];
            back = 0;
        } else if (camMode === 'artillery') {
            const side = (sz * 0.72 + 4.5) * camZoom;
            center = [pivot[0] + rx * side, pivot[1] + sz * 0.45 + 2.8, pivot[2] + rz * side];
            back = (sz * 1.45 + 9) * camZoom;
        } else {
            // Over its right shoulder and above it, so the mech stands below and left of the
            // crosshair rather than over what it is aimed at.
            const side = sz * 0.32 + 0.8, lift = sz * 0.3 + 0.6;
            center = [pivot[0] + rx * side, pivot[1] + lift, pivot[2] + rz * side];
            back = (camMode === 'close' ? sz * 1.25 + 4.5 : sz * 1.55 + 6.5) * camZoom;
        }
        // (A shoulder pressed to a wall: the centre comes in short of it.)
        if (camMode !== 'cockpit') {
            const off = center.map((c, i) => c - pivot[i]), ol = Math.hypot(...off);
            const hit = ol > 0.1 ? raycastAll(pivot, off.map((c) => c / ol), ol + 0.6, LAYER_ENV) : null;
            if (hit) { const k = Math.max(0, hit.distance - 0.6) / ol; center = pivot.map((c, i) => c + off[i] * k); }
        }
        // (The mech's own sway and bob stay off the camera: its centre follows smoothly.)
        const smooth = dt >= 0.5 ? 1 : (1 - Math.exp(-dt * 14));
        camCenter = camCenter && camMode !== 'cockpit' ? camCenter.map((c, i) => c + (center[i] - c) * smooth) : center;
        // Never behind a wall or under a roof: the camera comes in along the view to just
        // short of whatever stands between it and the orbit's centre; and never under the ground.
        let dist = back;
        if (back > 0) {
            const bdir = viewDir.map((c) => -c);
            const hit = raycastAll(camCenter, bdir, back + 0.8, LAYER_ENV);
            const reach = hit ? Math.max(0.8, hit.distance - 0.8) : back;
            // (Coming in at once, going back out over a few frames: no pumping on a graze.)
            camDist = Math.min(reach, camDist == null ? reach : camDist + (reach - camDist) * smooth);
            dist = camDist;
        }
        camPos = camCenter.map((c, i) => c - viewDir[i] * dist);
        if (camMode !== 'cockpit' && camPos[1] < 1.2) {
            // Looking up from low down: slide along the view to stay above the ground.
            const t = viewDir[1] < -1e-3 ? 0 : (1.2 - camPos[1]) / Math.max(0.05, viewDir[1]);
            camPos = camPos.map((c, i) => c + viewDir[i] * Math.min(t, dist));
            if (camPos[1] < 1.2) camPos[1] = 1.2;
        }
        const target = camPos.map((c, i) => c + viewDir[i] * 50);
        const aimHit = raycastAll(camPos, viewDir, 600, LAYER_ENV | LAYER_MECH_AI);
        aimWorld = aimHit ? aimHit.point.slice() : [camPos[0] + viewDir[0] * 400, camPos[1] + viewDir[1] * 400, camPos[2] + viewDir[2] * 400];
        aimRange = Math.hypot(aimWorld[0] - p.pos[0], aimWorld[1] - p.pos[1], aimWorld[2] - p.pos[2]);

        cameraShake = Math.max(0, cameraShake - dt * 2.8);
        const amp = cameraShake * cameraShake * 0.36;
        camPosShaken = camPos.map((c) => c + (Math.random() - 0.5) * amp);
        camTarget = target;
        camFov = (camMode === 'artillery' ? 50 : 56) + clamp(player.state.speed * 0.16, 0, 14);
    }

    const canvas = vp.canvas;
    const onKeyDown = (e) => {
        if (!active || controls.listeningAction) return;
        const k = (e.key || '').toLowerCase();
        // A key the mech is driven with drives it, whatever has focus (Space would otherwise
        // press the Launch button just clicked, and go back to the hangar); typing in a field
        // is the field's.
        const tag = e.target?.tagName;
        if (controls.binds(k) && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') e.preventDefault();
        keys.add(k);
        if (controls.matchesKey('camMode', k)) {
            const ord = ['chase', 'artillery', 'close', 'cockpit'];
            camMode = ord[(ord.indexOf(camMode) + 1) % ord.length];
        } else if (controls.matchesKey('mouseLock', k)) {
            if (document.pointerLockElement === canvas) document.exitPointerLock();
            else if (canvas.requestPointerLock) canvas.requestPointerLock();
        }
    };
    const onKeyUp = (e) => { keys.delete((e.key || '').toLowerCase()); };
    // The right button held looks (and so aims); with the pointer locked
    // ([M]) the mouse looks without it. Any other button is a binding.
    const LOOK = 2;
    let lastXY = null;
    const onMouseDown = (e) => {
        if (!active || controls.listeningAction) return;
        if (e.button === LOOK) { lastXY = [e.clientX, e.clientY]; e.preventDefault(); return; }
        mouseBtns.add('mouse' + e.button);
    };
    const onMouseUp = (e) => {
        if (e.button === LOOK) lastXY = null;
        mouseBtns.delete('mouse' + e.button);
    };
    const onMouseMove = (e) => {
        if (!active || controls.listeningAction) return;
        const locked = document.pointerLockElement === canvas;
        if (!locked && !lastXY) return;
        // (movementX/Y where the platform gives them, else the step from the last move.)
        let dx = e.movementX, dy = e.movementY;
        if (!locked && !dx && !dy) { dx = e.clientX - lastXY[0]; dy = e.clientY - lastXY[1]; }
        if (lastXY) lastXY = [e.clientX, e.clientY];
        aimYaw -= (dx || 0) * 0.0034;
        aimPitch = clamp(aimPitch - (dy || 0) * 0.0028, -0.78, 0.85);
    };
    const onContextMenu = (e) => { if (active) e.preventDefault(); };
    const onWheel = (e) => {
        if (!active) return;
        camZoom = clamp(camZoom * Math.exp((e.deltaY > 0 ? 1 : -1) * 0.12), 0.45, 2.6);
        e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('wheel', onWheel);

    function teardownWorld() {
        for (const p of projectiles) if (p.node) p.node.destroy();
        projectiles = []; pendingShots = []; impacts = [];
        for (const r of rivals) r.destroy();
        rivals = [];
        if (player) { player.destroy(); player = null; }
        cityToken++;
        if (city) { city.destroy(); city = null; }
        if (fx) { fx.destroy(); fx = null; }
        if (arenaRoot) { arenaRoot.destroy(); arenaRoot = null; }
        if (world) { world.destroy(); world = null; }
    }

    return {
        get active() { return active; },
        get player() { return player; },
        get rivals() { return rivals; },
        get city() { return city; },
        get impacts() { return impacts; },
        /** Whether the city's buildings stand (their shaders built and each woken, a moment after enter). */
        get cityReady() { return !!city && city.destruction.settled; },
        get camZoom() { return camZoom; },
        get looking() { return !!lastXY; },
        get aim() { return { yaw: aimYaw, pitch: aimPitch, point: aimWorld.slice() }; },
        get camPos() { return camPos.slice(); },
        get world() { return world; },
        get stats() { return simStats; },
        get camMode() { return camMode; },

        /** The camera vp.onView hands the viewport each frame. */
        getCameraOpts() {
            return { position: camPosShaken, target: camTarget, up: [0, 1, 0], fov: camFov, near: 0.25, far: 950 };
        },

        enter(compiled) {
            teardownWorld();
            active = true;
            keys.clear(); mouseBtns.clear(); lastXY = null;
            aimYaw = 0; aimPitch = -0.04; camZoom = 1;
            camMode = 'chase';
            simStats = { dents: 0, loose: 0, hitsLanded: 0, shotsFired: 0, groundSlams: 0 };
            applyArenaLighting();
            world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
            world.hitSpeed = 3.0;
            arenaRoot = scene.createNode({ name: 'proving_ground' });
            fx = createArenaFX(scene);
            buildUrbanEnvironment();
            player = spawnMech(world, scene, compiled, { position: [0, 0, 10], yaw: 0, team: 'player', ao: 16, env: mechEnv });
            camPos = [0, Math.max(5, compiled.size[1] * 1.4), 26];
            camCenter = null; camDist = null;
            updateCamera(1);
        },

        exit() {
            if (!active) return;
            active = false;
            keys.clear(); mouseBtns.clear();
            if (document.pointerLockElement === canvas) document.exitPointerLock();
            if (sun) sun.sun.visible = false;
            scene.setAtmosphere(null);
            teardownWorld();
        },

        resetBuildings() {
            if (active && player) this.enter(player.compiled);
        },

        /** A rival from the starter design `id`, ahead of the player. */
        spawnRival(id = 'mosquito') {
            if (!active || !world) return null;
            const c = compiledDesign(id);
            const idx = rivals.length;
            const x = (idx % 2 === 0 ? -1 : 1) * (16 + idx * 8);
            const z = -26 - idx * 14;
            const y = c.telemetry.twrHover > 1.1 ? 14 : 0;
            const r = spawnMech(world, scene, c, { position: [x, y, z], yaw: Math.PI, team: 'ai', ao: 10, env: mechEnv });
            rivals.push(r);
            return r;
        },

        /** A rival in cost class `classId` (the nearest class's when none is), turn about; its design's id. */
        spawnRivalInClass(classId) {
            const order = ['light', 'medium', 'heavy', 'assault'];
            const want = order.indexOf(classId);
            const ranked = DESIGN_ORDER.map((id) => ({ id, d: Math.abs(order.indexOf(compiledDesign(id).telemetry.costClass) - want) }));
            const best = Math.min(...ranked.map((r) => r.d));
            const pool = ranked.filter((r) => r.d === best);
            const id = pool[rivals.length % pool.length].id;
            this.spawnRival(id);
            return id;
        },

        setControls(override) {
            if (!override) return;
            if (override.aimYaw != null) aimYaw = override.aimYaw;
            if (override.aimPitch != null) aimPitch = override.aimPitch;
            if (override.camMode != null) camMode = override.camMode;
        },

        stepFixed(dt, testInput = null) {
            if (!active || !world || !player) return;
            if (!testInput) {
                const down = (a) => controls.isDown(a, keys, mouseBtns);
                if (down('aimLeft') || keys.has('j')) aimYaw += dt * 1.7;
                if (down('aimRight') || keys.has('l')) aimYaw -= dt * 1.7;
                if (down('aimUp') || keys.has('i')) aimPitch = clamp(aimPitch + dt * 1.1, -0.78, 0.85);
                if (down('aimDown') || keys.has('k')) aimPitch = clamp(aimPitch - dt * 1.1, -0.78, 0.85);
            }
            const axis = (a, b) => (controls.isDown(a, keys, mouseBtns) ? 1 : 0) - (controls.isDown(b, keys, mouseBtns) ? 1 : 0);
            const input = testInput ? { aimYaw, ...testInput } : {
                moveF: axis('forward', 'backward'),
                moveR: axis('right', 'left'),
                steer: axis('right', 'left'),
                up: axis('climb', 'descend'),
                boost: controls.isDown('boost', keys, mouseBtns),
                aimYaw,
            };
            player.step(input, aimWorld, dt);

            if (player.state.slamEvent) {
                simStats.groundSlams++;
                cameraShake = 1.0;
                fx.emitImpact(player.state.slamEvent.pos, [0, 1, 0], 2.8, true);
                audio.impact(1.6);
            }

            stepRivals(dt);

            for (const g of [1, 2, 3]) {
                const fireNow = testInput ? testInput.fireGroup === g : controls.isDown(`fire${g}`, keys, mouseBtns);
                if (fireNow) for (const s of player.fireGroup(g, aimWorld)) pendingShots.push(s);
            }

            // What the step begun at the end of the last frame did (waited for if it is not
            // done): the city's side of it, then the shells'.
            if (city) {
                city.afterStep();
                city.update(dt);
                const cs = city.stats;
                simStats.dents = cs.dents ?? 0;
                simStats.loose = cs.loose ?? 0;
            }
            stepProjectiles(dt);

            if (player.state.thrustFrac > 0.08) {
                for (const n of player.thrusterNozzlesWorld()) fx.emitThruster(n.pos, n.exhaustDir, n.radius, player.state.thrustFrac, player.state.boostActive);
            }
            const arc = player.predictArtilleryArc();
            fx.updateArtillerySight(arc);
            fx.step(dt);
            updateCamera(dt);

            if (callbacks.onHudUpdate) {
                const pippers = {};
                for (const g of [1, 2, 3]) {
                    const conv = player.weaponConvergence(g, aimWorld);
                    if (!conv) continue;
                    pippers[g] = { ready: conv.ready, onTarget: conv.onTarget };
                    if (!conv.onTarget && vp.toScreen) {
                        const sc = vp.toScreen(conv.point);
                        if (sc && !sc.behind) Object.assign(pippers[g], { x: sc.x, y: sc.y });
                    }
                }
                const pFwd = qRot(player.pose().quat, [0, 0, -1]);
                const hullYaw = Math.atan2(-pFwd[0], -pFwd[2]);
                let deltaDeg = Math.round(((aimYaw - hullYaw) * 180) / Math.PI);
                while (deltaDeg > 180) deltaDeg -= 360;
                while (deltaDeg < -180) deltaDeg += 360;
                callbacks.onHudUpdate({
                    player: player.state, tel: player.compiled.telemetry, arc, pippers, hullDeltaDeg: deltaDeg,
                    rivalsAlive: rivals.filter((r) => r.state.hp > 0).length, stats: simStats, camMode, aimRange,
                });
            }

            // This frame's step, with what was driven and fired in it, on the world's thread
            // while the frame is drawn.
            world.stepAsync(dt, 6);
        },

        destroy() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            canvas.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('mousemove', onMouseMove);
            canvas.removeEventListener('contextmenu', onContextMenu);
            canvas.removeEventListener('wheel', onWheel);
            teardownWorld();
            if (sun) { sun.sun.destroy(); sun = null; }
        },
    };
}
