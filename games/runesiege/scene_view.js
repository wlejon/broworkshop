// scene_view.js — 3D Vulkan PBR MOBA Siege Dungeon Stage for RuneSiege.
//
// Renders the twin-lane siege map, central Jungle Rune Pit, obstacle ridges,
// Sanctuary & Citadel Cores, Bastion Towers, custom Hero chassis + Aegis halo,
// lane waves, Jungle Rune Guardians, deployed Sentinel Turrets, parabolic
// Mortar shells, persistent Rune Zones, chain conduits, and pulse rings.

import { createStage } from '/lib/arcade/scene3d.js';
import { orbitRotation } from '/lib/kit/viewport3d.js';
import { ARENA_HALF_X, ARENA_HALF_Z, MAP_OBSTACLES, TEAM_ALLY, TEAM_JUNGLE } from '/app/sim.js';

function makeHeroMesh() {
    const M = Mesh;
    return M.merge([
        M.cylinder(0.46, 0.14, 14).translate(0, 0.14, 0),
        M.capsule(0.28, 0.42, 12, 8).translate(0, 0.66, 0),
        M.sphere(0.21, 12, 10).translate(0, 1.22, 0),
        M.box(0.10, 0.10, 0.42).translate(0.34, 0.78, 0.14),
    ]);
}

function makeMinionMesh(heavy) {
    const M = Mesh;
    if (heavy) {
        return M.merge([
            M.box(0.42, 0.48, 0.38).translate(0, 0.52, 0),
            M.sphere(0.24, 10, 8).translate(0, 1.12, 0.06),
            M.box(0.16, 0.38, 0.16).translate(-0.52, 0.52, 0),
            M.box(0.16, 0.38, 0.16).translate(0.52, 0.52, 0),
        ]);
    }
    return M.merge([
        M.capsule(0.24, 0.32, 10, 6).translate(0, 0.48, 0),
        M.sphere(0.17, 10, 8).translate(0, 0.92, 0),
    ]);
}

function makeTowerMesh(isCore) {
    const M = Mesh;
    const r = isCore ? 1.55 : 0.92;
    const h = isCore ? 2.6 : 1.9;
    return M.merge([
        M.cylinder(r * 1.12, 0.25, 12).translate(0, 0.25, 0),
        M.cylinder(r * 0.76, h * 0.5, 10).translate(0, 0.25 + h * 0.5, 0),
        M.torus(r * 0.82, 0.11, 14, 8).rotate(1, 0, 0, Math.PI / 2).translate(0, 0.3 + h * 0.82, 0),
        M.sphere(r * 0.42, 12, 10).translate(0, 0.45 + h, 0),
    ]);
}

function makeTurretMesh() {
    const M = Mesh;
    return M.merge([
        M.cylinder(0.44, 0.14, 10).translate(0, 0.14, 0),
        M.cylinder(0.16, 0.42, 8).translate(0, 0.52, 0),
        M.box(0.22, 0.18, 0.48).translate(0, 0.92, 0.12),
    ]);
}

export function createDungeonSceneView() {
    const stage = createStage({
        canvas: '#view',
        orbit: {
            target: [-10, 0.4, 0],
            dist: 24.5,
            fov: 46,
            rot: orbitRotation(0, -0.86),
        },
        controls: {
            minDist: 13,
            maxDist: 44,
            pointerLock: false,
        },
    });

    const scene = stage.scene;
    const entityNodes = new Map(); // id -> { root, hpFill, tagRing }
    const projPool = [];
    const zonePool = [];
    const turretPool = [];
    const beamPool = [];
    const pulsePool = [];

    let geometries = null;
    let heroShieldRing = null;
    let cameraFollow = true;
    const camPivot = [-10, 0.4, 0];

    function buildStaticArena() {
        scene.clear();
        entityNodes.clear();
        projPool.length = 0;
        zonePool.length = 0;
        turretPool.length = 0;
        beamPool.length = 0;
        pulsePool.length = 0;

        scene.setAmbient([0.09, 0.12, 0.19]);
        scene.setToneMap({ mode: 'aces' });
        scene.setExposure({ compensation: -0.04 });
        scene.setFog({ start: 44, end: 118, color: [0.04, 0.06, 0.11] });

        scene.createLight({
            type: 'directional',
            direction: [-0.28, -0.92, -0.32],
            color: [1.0, 0.97, 0.92],
            intensity: 2.35,
            name: 'sun',
        });
        scene.createLight({
            type: 'directional',
            direction: [0.42, -0.65, 0.55],
            color: [0.55, 0.76, 1.0],
            intensity: 0.72,
            name: 'sky-fill',
        });
        scene.createLight({
            type: 'point',
            position: [-22, 6.5, 0],
            color: [0.22, 0.86, 1.0],
            intensity: 52,
            range: 28,
            name: 'sanctuary-light',
        });
        scene.createLight({
            type: 'point',
            position: [22, 6.5, 0],
            color: [1.0, 0.32, 0.24],
            intensity: 56,
            range: 28,
            name: 'citadel-light',
        });
        scene.createLight({
            type: 'point',
            position: [0, 5.5, 0],
            color: [0.38, 1.0, 0.68],
            intensity: 34,
            range: 20,
            name: 'jungle-pit-light',
        });

        geometries = {
            hero: scene.createGeometry(makeHeroMesh()),
            minion: scene.createGeometry(makeMinionMesh(false)),
            heavy: scene.createGeometry(makeMinionMesh(true)),
            tower: scene.createGeometry(makeTowerMesh(false)),
            core: scene.createGeometry(makeTowerMesh(true)),
            turret: scene.createGeometry(makeTurretMesh()),
        };

        // Main arena stone floor
        scene.createMesh({
            mesh: 'box',
            halfW: ARENA_HALF_X,
            halfH: 0.35,
            halfD: ARENA_HALF_Z,
            position: [0, -0.35, 0],
            color: [0.05, 0.07, 0.11],
            roughness: 0.85,
            metallic: 0.18,
        });

        // Top & Bottom Siege Lane causeways
        for (const zLane of [-11.4, 11.4]) {
            scene.createMesh({
                mesh: 'box',
                halfW: 22.5,
                halfH: 0.03,
                halfD: 2.3,
                position: [0, 0.015, zLane],
                color: [0.09, 0.13, 0.20],
                roughness: 0.74,
                metallic: 0.24,
            });
            // Allied vs Citadel lane trim strips
            scene.createMesh({
                mesh: 'box', halfW: 10.5, halfH: 0.04, halfD: 0.12,
                position: [-11.2, 0.03, zLane],
                color: [0.15, 0.65, 0.88], emissive: 1.1, emissiveColor: [0.15, 0.75, 1.0],
            });
            scene.createMesh({
                mesh: 'box', halfW: 10.5, halfH: 0.04, halfD: 0.12,
                position: [11.2, 0.03, zLane],
                color: [0.88, 0.25, 0.22], emissive: 1.1, emissiveColor: [1.0, 0.30, 0.20],
            });
        }

        // Sanctuary & Citadel pads + Jungle Rune Altar pads
        scene.createMesh({
            mesh: 'cylinder', radius: 4.5, halfHeight: 0.05, segments: 24,
            position: [-23.5, 0.04, 0],
            color: [0.12, 0.42, 0.58], emissive: 0.7, emissiveColor: [0.15, 0.78, 1.0],
        });
        scene.createMesh({
            mesh: 'cylinder', radius: 4.6, halfHeight: 0.05, segments: 24,
            position: [23.5, 0.04, 0],
            color: [0.52, 0.14, 0.14], emissive: 0.75, emissiveColor: [1.0, 0.25, 0.18],
        });
        for (const gz of [-3.1, 3.1]) {
            scene.createMesh({
                mesh: 'torus', majorRadius: 1.85, minorRadius: 0.07, majorSegments: 24, minorSegments: 8,
                position: [0, 0.06, gz],
                rotation: [0.70710678, 0, 0, 0.70710678],
                color: [0.24, 0.92, 0.62], emissive: 1.4, emissiveColor: [0.24, 1.0, 0.68],
            });
        }

        // Solid obstacle divider ridges matching `MAP_OBSTACLES`
        for (const ob of MAP_OBSTACLES) {
            scene.createMesh({
                mesh: 'box',
                halfW: ob.hw,
                halfH: 0.95,
                halfD: ob.hd,
                position: [ob.x, 0.95, ob.z],
                color: [0.18, 0.22, 0.30],
                roughness: 0.68,
                metallic: 0.32,
            });
            scene.createMesh({
                mesh: 'box',
                halfW: ob.hw * 0.92,
                halfH: 0.06,
                halfD: ob.hd * 0.85,
                position: [ob.x, 1.93, ob.z],
                color: [0.26, 0.34, 0.48],
                roughness: 0.5,
                metallic: 0.45,
            });
        }

        // Arena outer boundary frame
        const borderMat = { color: [0.20, 0.26, 0.38], roughness: 0.6, metallic: 0.4 };
        scene.createMesh(Object.assign({ mesh: 'box', halfW: ARENA_HALF_X + 0.4, halfH: 0.6, halfD: 0.4, position: [0, 0.6, -ARENA_HALF_Z - 0.4] }, borderMat));
        scene.createMesh(Object.assign({ mesh: 'box', halfW: ARENA_HALF_X + 0.4, halfH: 0.6, halfD: 0.4, position: [0, 0.6,  ARENA_HALF_Z + 0.4] }, borderMat));
        scene.createMesh(Object.assign({ mesh: 'box', halfW: 0.4, halfH: 0.6, halfD: ARENA_HALF_Z, position: [-ARENA_HALF_X - 0.4, 0.6, 0] }, borderMat));
        scene.createMesh(Object.assign({ mesh: 'box', halfW: 0.4, halfH: 0.6, halfD: ARENA_HALF_Z, position: [ ARENA_HALF_X + 0.4, 0.6, 0] }, borderMat));

        heroShieldRing = scene.createMesh({
            mesh: 'torus', majorRadius: 0.92, minorRadius: 0.055, majorSegments: 22, minorSegments: 8,
            rotation: [0.70710678, 0, 0, 0.70710678],
            color: [0.35, 0.95, 1.0], emissive: 2.0, emissiveColor: [0.35, 0.95, 1.0],
            visible: false,
        });
    }

    function colorForEntity(e, heroTint) {
        if (e.role === 'hero') return heroTint || [0.26, 0.78, 0.98];
        if (e.teamId === TEAM_ALLY) {
            return e.isStructure ? [0.20, 0.78, 0.98] : [0.28, 0.85, 0.96];
        }
        if (e.teamId === TEAM_JUNGLE) return [0.30, 0.96, 0.62];
        if (e.affix === 'Armored') return [0.95, 0.66, 0.24];
        if (e.affix === 'SpellWard') return [0.82, 0.36, 0.98];
        if (e.affix === 'Colossus') return [1.0, 0.24, 0.34];
        return e.isStructure ? [0.96, 0.28, 0.24] : [0.94, 0.36, 0.28];
    }

    function ensureEntityNode(e, heroTint) {
        let rec = entityNodes.get(e.id);
        if (rec) return rec;

        let geo = geometries.minion;
        if (e.role === 'hero') geo = geometries.hero;
        else if (e.role === 'core') geo = geometries.core;
        else if (e.role === 'tower') geo = geometries.tower;
        else if (e.role === 'boss' || e.kind === 'enemy_juggernaut') geo = geometries.heavy;

        const col = colorForEntity(e, heroTint);
        const body = scene.createMesh({
            geometry: geo,
            color: col,
            roughness: e.isStructure ? 0.35 : 0.45,
            metallic: e.isStructure ? 0.65 : 0.4,
            emissive: e.role === 'hero' || e.isStructure ? 0.65 : 0.22,
            emissiveColor: col,
        });

        // Overhead floating 3D HP bar + status tag indicator ring
        const hpBar = scene.createMesh({
            mesh: 'box', halfW: 0.55, halfH: 0.055, halfD: 0.055,
            color: e.teamId === TEAM_ALLY ? [0.22, 0.96, 0.62] : [1.0, 0.34, 0.30],
            unlit: true,
        });
        const tagRing = scene.createMesh({
            mesh: 'torus', majorRadius: e.radius * 1.15, minorRadius: 0.05, majorSegments: 16, minorSegments: 6,
            rotation: [0.70710678, 0, 0, 0.70710678],
            color: [1.0, 0.74, 0.22], emissive: 2.2, emissiveColor: [1.0, 0.70, 0.18],
            visible: false,
        });

        rec = { body, hpBar, tagRing, baseColor: col };
        entityNodes.set(e.id, rec);
        return rec;
    }

    function quatFromYaw(yaw) {
        // Our forward mesh orientation faces +Z at yaw = PI/2, adjust cleanly
        const half = (-yaw + Math.PI * 0.5) * 0.5;
        return [0, Math.sin(half), 0, Math.cos(half)];
    }

    function ensurePoolMesh(pool, idx, factory) {
        while (pool.length <= idx) pool.push(factory());
        return pool[idx];
    }

    function sync(simState) {
        if (!geometries) buildStaticArena();
        const hero = simState.hero;
        const heroTint = simState.compiled ? simState.compiled.stats.tint : [0.26, 0.78, 0.98];

        // Smooth tactical camera tracking hero along the lanes
        if (cameraFollow && hero) {
            camPivot[0] += (hero.x * 0.72 - camPivot[0]) * 0.14;
            camPivot[1] = 0.4;
            camPivot[2] += (hero.z * 0.55 - camPivot[2]) * 0.14;
            stage.reframe(camPivot);
        }
        stage.applyCamera();

        const aliveIds = new Set();
        for (const e of simState.entityList) {
            if (!e.alive) continue;
            if (e.role === 'hero' && e.respawnTimer > 0) continue;
            aliveIds.add(e.id);
            const rec = ensureEntityNode(e, heroTint);

            const s = e.scale || 1;
            const bob = e.isStructure ? 0 : Math.sin(simState.time * 5.5 + e.id) * 0.04;
            rec.body.visible = true;
            rec.body.position = [e.x, bob, e.z];
            rec.body.scale = [s, s, s];
            if (!e.isStructure) rec.body.rotation = quatFromYaw(e.yaw);

            const col = e.hitFlash > 0 ? [1.0, 0.96, 0.88] : colorForEntity(e, heroTint);
            rec.body.color = col;

            const hpPct = Math.max(0.04, Math.min(1, e.hp / Math.max(1, e.maxHp)));
            const barY = e.isStructure ? 2.6 * s : 1.65 * s;
            rec.hpBar.visible = true;
            rec.hpBar.position = [e.x, barY, e.z];
            rec.hpBar.scale = [hpPct * (e.isStructure ? 1.65 : 1.0), 1, 1];

            const hasTags = e.tags && e.tags.size > 0;
            rec.tagRing.visible = hasTags;
            if (hasTags) {
                let totalStacks = 0;
                for (const t of e.tags.values()) totalStacks += t.stacks;
                const ringS = 1 + Math.min(0.45, totalStacks * 0.05);
                rec.tagRing.position = [e.x, 0.12, e.z];
                rec.tagRing.scale = [ringS, ringS, 1];
            }
        }

        // Destroy dead entity nodes cleanly
        for (const [id, rec] of entityNodes) {
            if (!aliveIds.has(id)) {
                rec.body.destroy();
                rec.hpBar.destroy();
                rec.tagRing.destroy();
                entityNodes.delete(id);
            }
        }

        // Hero Aegis Shield Halo
        if (heroShieldRing && hero) {
            const showShield = hero.alive && hero.respawnTimer <= 0 && hero.shield > 2;
            heroShieldRing.visible = showShield;
            if (showShield) {
                heroShieldRing.position = [hero.x, 0.65, hero.z];
            }
        }

        // Sync Projectiles & Parabolic Mortars
        for (let i = 0; i < simState.projectiles.length; i++) {
            const p = simState.projectiles[i];
            const node = ensurePoolMesh(projPool, i, () => scene.createMesh({
                mesh: 'sphere', radius: 0.24, segments: 10, rings: 8,
                color: [0.45, 0.92, 1.0], emissive: 2.5, emissiveColor: [0.45, 0.92, 1.0],
            }));
            node.visible = true;
            const prog = 1 - Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
            const arcY = p.isMortar ? 0.6 + Math.sin(prog * Math.PI) * 3.8 : 0.72;
            const sc = p.isMortar ? 1.45 : 1.0;
            node.position = [p.x, arcY, p.z];
            node.scale = [sc, sc, sc];
            node.color = p.isMortar ? [1.0, 0.62, 0.24] : [0.42, 0.94, 1.0];
            node.emissiveColor = node.color;
        }
        for (let i = simState.projectiles.length; i < projPool.length; i++) projPool[i].visible = false;

        // Sync Persistent Ground Rune Zones
        for (let i = 0; i < simState.zones.length; i++) {
            const z = simState.zones[i];
            const node = ensurePoolMesh(zonePool, i, () => scene.createMesh({
                mesh: 'torus', majorRadius: 1.0, minorRadius: 0.05, majorSegments: 28, minorSegments: 8,
                rotation: [0.70710678, 0, 0, 0.70710678],
                color: [0.68, 0.46, 1.0], emissive: 2.2, emissiveColor: [0.68, 0.46, 1.0],
            }));
            node.visible = true;
            node.position = [z.x, 0.08, z.z];
            node.scale = [z.radius, z.radius, 1];
        }
        for (let i = simState.zones.length; i < zonePool.length; i++) zonePool[i].visible = false;

        // Sync Deployed Autonomous Sentinel Turrets
        for (let i = 0; i < simState.turrets.length; i++) {
            const t = simState.turrets[i];
            const node = ensurePoolMesh(turretPool, i, () => scene.createMesh({
                geometry: geometries.turret,
                color: [0.35, 0.95, 0.85], roughness: 0.35, metallic: 0.65,
                emissive: 0.9, emissiveColor: [0.28, 0.92, 0.82],
            }));
            node.visible = true;
            node.position = [t.x, 0, t.z];
            node.rotation = quatFromYaw(t.yaw);
        }
        for (let i = simState.turrets.length; i < turretPool.length; i++) turretPool[i].visible = false;

        // Sync Chain / Tower / Dash Beams
        for (let i = 0; i < simState.beams.length; i++) {
            const b = simState.beams[i];
            const node = ensurePoolMesh(beamPool, i, () => scene.createMesh({
                mesh: 'box', halfW: 0.06, halfH: 0.06, halfD: 0.5,
                color: [0.55, 0.92, 1.0], emissive: 2.8, emissiveColor: [0.55, 0.92, 1.0], unlit: true,
            }));
            const dx = b.x1 - b.x0;
            const dz = b.z1 - b.z0;
            const len = Math.max(0.2, Math.hypot(dx, dz));
            const yaw = Math.atan2(dz, dx);
            node.visible = true;
            node.position = [(b.x0 + b.x1) * 0.5, 0.85, (b.z0 + b.z1) * 0.5];
            node.rotation = quatFromYaw(yaw);
            node.scale = [1, 1, len];
            const col = b.kind === 'enemy_tower' || b.kind === 'enemy_shot'
                ? [1.0, 0.36, 0.28]
                : b.kind === 'chain'
                    ? [0.78, 0.52, 1.0]
                    : [0.36, 0.96, 1.0];
            node.color = col;
            node.emissiveColor = col;
        }
        for (let i = simState.beams.length; i < beamPool.length; i++) beamPool[i].visible = false;

        // Sync Impact & Detonation Pulse Rings
        for (let i = 0; i < simState.pulses.length; i++) {
            const p = simState.pulses[i];
            const node = ensurePoolMesh(pulsePool, i, () => scene.createMesh({
                mesh: 'torus', majorRadius: 1.0, minorRadius: 0.045, majorSegments: 22, minorSegments: 6,
                rotation: [0.70710678, 0, 0, 0.70710678],
                color: [1.0, 0.72, 0.28], emissive: 2.4, emissiveColor: [1.0, 0.72, 0.28],
            }));
            const prog = 1 - Math.max(0, p.life / Math.max(0.01, p.maxLife));
            const r = Math.max(0.35, p.radius * (0.35 + prog * 0.7));
            node.visible = true;
            node.position = [p.x, 0.11, p.z];
            node.scale = [r, r, 1];
            const col = p.kind === 'detonate' || p.kind === 'mortar'
                ? [1.0, 0.56, 0.22]
                : p.kind === 'aegis'
                    ? [0.32, 1.0, 0.74]
                    : [0.38, 0.90, 1.0];
            node.color = col;
            node.emissiveColor = col;
        }
        for (let i = simState.pulses.length; i < pulsePool.length; i++) pulsePool[i].visible = false;
    }

    function worldPointAtCursor(clientX, clientY) {
        return stage.planeHit(stage.rayAt(clientX, clientY), 0);
    }

    function setCameraFollow(on) {
        cameraFollow = !!on;
    }

    return {
        stage,
        buildStaticArena,
        sync,
        worldPointAtCursor,
        setCameraFollow,
        get cameraFollow() { return cameraFollow; },
    };
}
