// tools/mech-builder/arena.js — the proving ground: a city block of
// bro.dynamics structures (they dent where struck, and break only past what a
// dent takes), avenues and a ramp, the player's mech driven by controls.js,
// rival mechs from the starter designs (by name, or one in the player's cost
// class), projectiles that strike as bodies (their punch dents the buildings),
// a hitscan laser, and the chase / overview / close / cockpit cameras handed
// to the viewport through vp.onView.

import { skyEnvironment } from "/lib/kit/sky.js";
import { structureView } from "/lib/kit/dynamics3d.js";
import { compileMech, qRot } from "/lib/mech/compile.js";
import { getDesign, DESIGN_ORDER } from "/lib/mech/designs.js";
import { spawnMech, LAYER_ENV, LAYER_MECH_AI } from "/lib/mech/sim.js";
import { hexToLin, srgbToLin } from "/lib/mech/materials.js";
import { createArenaFX } from "./effects.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// A shot body's mass over the round's: what it strikes a building with, so a
// cannon dents a wall and a gatling scuffs it.
const PUNCH = { cannon: 18, missiles: 20, gatling: 3 };
const SHOT_LIFE = { cannon: 5, missiles: 7, gatling: 3 };
const SHOT_COLOR = { cannon: '#ffd254', missiles: '#ff9d2e', gatling: '#ffe07a' };

/** A building of `floors` storeys: a footing, four columns, a core and four walls a storey, and a slab on each. */
function buildingSpec(cx, cz, w, h, d, floors) {
    const hw = w * 0.5, hd = d * 0.5, fh = h / floors;
    const slabH = 0.44;
    const colH = Math.max(1.2, fh - slabH);
    const members = [], ties = [];
    const add = (center, half, extra = {}) => {
        members.push({ center: [cx + center[0], center[1], cz + center[2]], half, ...extra });
        return members.length - 1;
    };
    let below = add([0, -0.5, 0], [hw + 0.6, 0.5, hd + 0.6], { anchored: true });
    for (let f = 0; f < floors; f++) {
        const ym = f * fh + colH * 0.5;
        const col = { sigma: 3.4e6, crush: 4.5e7, give: 0.08 };
        const wall = { sigma: 1.8e6, crush: 3.0e7, give: 0.12 };
        const uprights = [
            add([-hw + 0.7, ym, -hd + 0.7], [0.65, colH * 0.5, 0.65], col),
            add([hw - 0.7, ym, -hd + 0.7], [0.65, colH * 0.5, 0.65], col),
            add([-hw + 0.7, ym, hd - 0.7], [0.65, colH * 0.5, 0.65], col),
            add([hw - 0.7, ym, hd - 0.7], [0.65, colH * 0.5, 0.65], col),
            add([0, ym, 0], [1.4, colH * 0.5, 1.4], { sigma: 4.2e6, crush: 5.5e7, give: 0.08 }),
            add([0, ym, hd - 0.35], [hw - 1.4, colH * 0.5, 0.32], wall),
            add([0, ym, -hd + 0.35], [hw - 1.4, colH * 0.5, 0.32], wall),
            add([hw - 0.35, ym, 0], [0.32, colH * 0.5, hd - 1.4], wall),
            add([-hw + 0.35, ym, 0], [0.32, colH * 0.5, hd - 1.4], wall),
        ];
        const slab = add([0, f * fh + colH + slabH * 0.5, 0], [hw, slabH * 0.5, hd], { sigma: 3.0e6, crush: 4.0e7, give: 0.1 });
        for (const u of uprights) ties.push([below, u], [u, slab]);
        below = slab;
    }
    return { members, ties };
}

const BUILDING_LAYOUT = [
    { cx: -21, cz: -46, w: 14, h: 32, d: 14, floors: 6, tint: [0.58, 0.63, 0.70] },
    { cx: 21, cz: -46, w: 15, h: 26, d: 14, floors: 5, tint: [0.74, 0.60, 0.52] },
    { cx: 0, cz: -86, w: 16, h: 30, d: 14, floors: 6, tint: [0.70, 0.66, 0.60] },
    { cx: -26, cz: -88, w: 16, h: 42, d: 16, floors: 8, tint: [0.55, 0.60, 0.68] },
    { cx: 26, cz: -88, w: 15, h: 34, d: 15, floors: 7, tint: [0.68, 0.64, 0.58] },
    { cx: 0, cz: -126, w: 22, h: 52, d: 16, floors: 9, tint: [0.60, 0.64, 0.70] },
];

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
    let sun = null;
    let fx = null;
    let player = null;
    let rivals = [];
    let buildings = [];
    let projectiles = [];
    let pendingShots = [];

    const keys = new Set();
    const mouseBtns = new Set();
    let aimYaw = 0, aimPitch = -0.05;
    let camMode = 'chase'; // 'chase' | 'artillery' | 'close' | 'cockpit'
    let cameraShake = 0;
    let camPos = [0, 8, 22];
    let camPosShaken = [0, 8, 22];
    let camTarget = [0, 3, -20];
    let camFov = 56;
    let aimWorld = [0, 4, -80];
    let simStats = { dents: 0, loose: 0, hitsLanded: 0, shotsFired: 0, groundSlams: 0 };

    function applyArenaLighting() {
        skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.62, rotation: 1.0 });
        scene.setEnvironment({ background: true });
        scene.setAmbient([0.11, 0.13, 0.17]);
        scene.setToneMap({ mode: 'aces' });
        scene.setExposure({ mode: 'fixed', ev: -0.56 });
        scene.setFog({ enabled: true, color: [0.28, 0.34, 0.42], density: 0.0018, start: 130, heightFalloff: 0.014 });
        scene.setBloom({ threshold: 1.35, intensity: 0.32, radius: 0.52, iterations: 4 });
        if (!sun) sun = scene.createLight({ type: 'directional', direction: [-0.42, -0.74, -0.52], color: [1.0, 0.94, 0.84], intensity: 2.8, castsShadow: true });
        sun.visible = true;
    }

    // (Colours go to the scene linear: it takes a '#rrggbb' string's values as they are.)
    function flat(mesh, color, position, extra = {}) {
        arenaRoot.add(scene.createMesh({ mesh, color: hexToLin(color), roughness: 0.93, position, castsShadow: false, receivesShadow: true, ...extra }));
    }

    function buildUrbanEnvironment() {
        world.addBox({ position: [0, -1, 0], half: [420, 1, 420], mass: 0, friction: 0.95, layers: LAYER_ENV });
        flat(Mesh.plane(380, 380, 4, 4), '#20242a', [0, 0, 0], { metallic: 0.04 });
        flat(Mesh.box(13, 0.02, 180), '#16191e', [0, 0.015, -75]);
        for (let z = 12; z >= -155; z -= 8) flat(Mesh.box(0.22, 0.025, 2.2), '#c4962c', [0, 0.02, z], { roughness: 0.8 });
        for (const rz of [-40, -80, -120]) flat(Mesh.box(32, 0.03, 0.42), '#d49a2a', [0, 0.025, rz], { emissive: 0.3 });
        for (const cz of [-34, -78]) flat(Mesh.box(120, 0.018, 11), '#171a20', [0, 0.014, cz]);

        // A ramp up and over on the left, to climb.
        for (const rs of [
            { pos: [-17, 0.65, -16], tilt: 0.18, half: [4.4, 0.4, 7.6] },
            { pos: [-17, 1.98, -29], tilt: 0, half: [4.4, 0.4, 6.2] },
            { pos: [-17, 0.65, -42], tilt: -0.18, half: [4.4, 0.4, 7.6] },
        ]) {
            const q = [Math.sin(rs.tilt * 0.5), 0, 0, Math.cos(rs.tilt * 0.5)];
            world.addBox({ position: rs.pos, rotation: q, half: rs.half, mass: 0, friction: 1.0, layers: LAYER_ENV });
            const rm = scene.createMesh({ mesh: Mesh.box(rs.half[0], rs.half[1], rs.half[2]), color: hexToLin('#464b54'), roughness: 0.88, position: rs.pos, castsShadow: true, receivesShadow: true });
            rm.quaternion = q;
            arenaRoot.add(rm);
        }

        buildings = [];
        for (const cfg of BUILDING_LAYOUT) {
            flat(Mesh.box(cfg.w * 0.5 + 2.4, 0.14, cfg.d * 0.5 + 2.4), '#343a44', [cfg.cx, 0.07, cfg.cz], { roughness: 0.9 });
            const spec = buildingSpec(cfg.cx, cfg.cz, cfg.w, cfg.h, cfg.d, cfg.floors);
            const structure = world.addStructure({ members: spec.members, ties: spec.ties, chunk: 2.4, safety: 3.0, layers: LAYER_ENV, maxPieces: 36 });
            const view = structureView(scene, structure, {
                color(member, cell) {
                    const k = 0.88 + 0.16 * (((cell * 2654435761) >>> 0) / 4294967296);
                    return srgbToLin(cfg.tint.map((c) => c * 0.82)).map((c) => c * k);
                },
            });
            buildings.push({ cfg, structure, view });
        }
    }

    /**
     * The nearest thing along a ray: a body (World.raycast) or a standing
     * building cell (which has no body). { point, normal, body, building, distance } or null.
     */
    function raycastAll(origin, dir, maxDist, mask) {
        let best = null;
        const h = world.raycast(origin, dir, maxDist, mask);
        if (h) best = { point: h.point, normal: h.normal, body: h.body, building: null, distance: Math.hypot(h.point[0] - origin[0], h.point[1] - origin[1], h.point[2] - origin[2]) };
        if (mask & LAYER_ENV) {
            for (const b of buildings) {
                const s = b.structure.raycast(origin, dir, best ? best.distance : maxDist);
                if (s && (!best || s.distance < best.distance)) best = { point: s.point, normal: s.normal, body: null, building: b, distance: s.distance };
            }
        }
        return best;
    }

    function findBuildingAt(pt, pad = 3.2) {
        for (const b of buildings) {
            const c = b.cfg;
            if (Math.abs(pt[0] - c.cx) <= c.w * 0.5 + pad && pt[1] <= c.h + pad && Math.abs(pt[2] - c.cz) <= c.d * 0.5 + pad) return b;
        }
        return null;
    }

    /** Damage and shove whichever mech owns body `bodyId`. */
    function damageMechByBody(bodyId, dmg, pt, dir) {
        for (const m of [player, ...rivals]) {
            if (!m || bodyId == null) continue;
            if (m.chassis === bodyId || m.wheels.some((w) => w.body === bodyId)) {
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
        projectiles.push({ body, node, kind: shot.kind, life: SHOT_LIFE[shot.kind] || 5, blastRadius: shot.blastRadius, impactScale: shot.impactScale, owner: shot.mech, hit: false });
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
            if (player && (bA === player.chassis || bB === player.chassis) && speed > 4.5 && findBuildingAt(pt, 4.2)) {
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
                const vl = Math.hypot(v[0], v[1], v[2]) || 1;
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

        let eye, target;
        if (camMode === 'cockpit') {
            eye = [pivot[0] + lookDir[0] * (sz * 0.22), pivot[1] + 0.55, pivot[2] + lookDir[2] * (sz * 0.22)];
            target = [eye[0] + lookDir[0] * 60, eye[1] + lookDir[1] * 60, eye[2] + lookDir[2] * 60];
        } else if (camMode === 'artillery') {
            // High and off the shoulder: the mech and where its shots land.
            const back = sz * 1.45 + 9, side = sz * 0.72 + 4.5;
            const rx = Math.cos(aimYaw), rz = -Math.sin(aimYaw);
            eye = [pivot[0] + Math.sin(aimYaw) * back + rx * side, Math.max(3.4, pivot[1] + sz * 0.45 + 2.8), pivot[2] + Math.cos(aimYaw) * back + rz * side];
            target = [pivot[0] + lookDir[0] * 26, pivot[1] + lookDir[1] * 14 + 1.5, pivot[2] + lookDir[2] * 26];
        } else {
            const back = camMode === 'close' ? sz * 1.25 + 4.5 : sz * 1.55 + 6.5;
            const elev = clamp(-aimPitch + 0.14, -0.28, 0.62);
            eye = [pivot[0] + Math.sin(aimYaw) * Math.cos(elev) * back, Math.max(1.8, pivot[1] + Math.sin(elev) * back + sz * 0.20), pivot[2] + Math.cos(aimYaw) * Math.cos(elev) * back];
            target = [pivot[0] + lookDir[0] * 34, pivot[1] + lookDir[1] * 34 + sz * 0.16, pivot[2] + lookDir[2] * 34];
        }

        const smooth = dt >= 0.5 ? 1 : (1 - Math.exp(-dt * 16));
        camPos = camPos.map((c, i) => c + (eye[i] - c) * smooth);
        const aimHit = raycastAll(camPos, lookDir, 340, LAYER_ENV | LAYER_MECH_AI);
        aimWorld = aimHit ? aimHit.point.slice() : [camPos[0] + lookDir[0] * 180, Math.max(1, camPos[1] + lookDir[1] * 180), camPos[2] + lookDir[2] * 180];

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
    const onMouseDown = (e) => {
        if (!active || controls.listeningAction) return;
        mouseBtns.add('mouse' + e.button);
        if (e.button === 0 && controls.presetId === 'tactical_mouse' && document.pointerLockElement !== canvas && canvas.requestPointerLock) {
            try { canvas.requestPointerLock(); } catch (_) {}
        }
    };
    const onMouseUp = (e) => { mouseBtns.delete('mouse' + e.button); };
    const onMouseMove = (e) => {
        if (!active || controls.listeningAction) return;
        if (document.pointerLockElement === canvas || mouseBtns.has('mouse1')) {
            aimYaw -= (e.movementX || 0) * 0.0034;
            aimPitch = clamp(aimPitch - (e.movementY || 0) * 0.0028, -0.78, 0.85);
        }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    function teardownWorld() {
        for (const p of projectiles) if (p.node) p.node.destroy();
        projectiles = []; pendingShots = [];
        for (const r of rivals) r.destroy();
        rivals = [];
        if (player) { player.destroy(); player = null; }
        for (const b of buildings) { b.view.destroy(); b.structure.destroy(); }
        buildings = [];
        if (fx) { fx.destroy(); fx = null; }
        if (arenaRoot) { arenaRoot.destroy(); arenaRoot = null; }
        if (world) { world.destroy(); world = null; }
    }

    return {
        get active() { return active; },
        get player() { return player; },
        get rivals() { return rivals; },
        get buildings() { return buildings; },
        get stats() { return simStats; },
        get camMode() { return camMode; },

        /** The camera vp.onView hands the viewport each frame. */
        getCameraOpts() {
            return { position: camPosShaken, target: camTarget, up: [0, 1, 0], fov: camFov, near: 0.25, far: 950 };
        },

        enter(compiled) {
            teardownWorld();
            active = true;
            keys.clear(); mouseBtns.clear();
            aimYaw = 0; aimPitch = -0.04;
            camMode = 'chase';
            simStats = { dents: 0, loose: 0, hitsLanded: 0, shotsFired: 0, groundSlams: 0 };
            applyArenaLighting();
            world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
            world.hitSpeed = 3.0;
            arenaRoot = scene.createNode({ name: 'proving_ground' });
            fx = createArenaFX(scene);
            buildUrbanEnvironment();
            player = spawnMech(world, scene, compiled, { position: [0, 0, 10], yaw: 0, team: 'player', ao: 16 });
            camPos = [0, Math.max(5, compiled.size[1] * 1.4), 26];
            updateCamera(1);
        },

        exit() {
            if (!active) return;
            active = false;
            keys.clear(); mouseBtns.clear();
            if (document.pointerLockElement === canvas) document.exitPointerLock();
            if (sun) sun.visible = false;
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
            const r = spawnMech(world, scene, c, { position: [x, y, z], yaw: Math.PI, team: 'ai', ao: 10 });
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

            world.step(dt, 6);
            stepProjectiles(dt);

            let dents = 0, loose = 0;
            for (const b of buildings) {
                b.view.update();
                const c = b.structure.counts;
                dents += c.dents;
                loose += c.cells - c.standing;
            }
            simStats.dents = dents;
            simStats.loose = loose;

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
                    const conv = player.weaponConvergence(g);
                    if (conv && vp.toScreen) {
                        const sc = vp.toScreen(conv.point);
                        if (sc && !sc.behind) pippers[g] = { x: sc.x, y: sc.y, ready: conv.ready };
                    }
                }
                const pFwd = qRot(player.pose().quat, [0, 0, -1]);
                const hullYaw = Math.atan2(-pFwd[0], -pFwd[2]);
                let deltaDeg = Math.round(((aimYaw - hullYaw) * 180) / Math.PI);
                while (deltaDeg > 180) deltaDeg -= 360;
                while (deltaDeg < -180) deltaDeg += 360;
                callbacks.onHudUpdate({
                    player: player.state, tel: player.compiled.telemetry, arc, pippers, hullDeltaDeg: deltaDeg,
                    rivalsAlive: rivals.filter((r) => r.state.hp > 0).length, stats: simStats, camMode,
                });
            }
        },

        destroy() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            canvas.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('mousemove', onMouseMove);
            teardownWorld();
            if (sun) { sun.destroy(); sun = null; }
        },
    };
}
