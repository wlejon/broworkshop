// scene_view.js — Bright, centered 3D PBR octagonal arena, vivid Cyan/Coral
// hover-strikers, dynamic crates, glowing octagonal boundary rails, shockwave
// rings, and tactile collision/dash impact spark bursts.

import { createStage } from '/lib/arcade/scene3d.js';
import { orbitRotation } from '/lib/kit/viewport3d.js';
import { ARENA_RADIUS, CRATE_COUNT } from '/app/sim.js';

const SPARK_POOL_SIZE = 12;

export function createArenaSceneView() {
    const stage = createStage({
        canvas: '#view',
        orbit: {
            target: [0, 0.15, 0],
            dist: 19.6,
            fov: 46,
            rot: orbitRotation(0, -0.74),
        },
        controls: {
            minDist: 10,
            maxDist: 34,
            pointerLock: false,
        },
    });

    const scene = stage.scene;
    let nodes = null;
    let shake = 0;
    let lastImpactSeq = 0;
    let sparkCursor = 0;
    const sparks = [];

    function buildArena() {
        scene.clear();
        sparks.length = 0;
        sparkCursor = 0;

        // Bright, high-contrast cyber-stadium PBR lighting
        scene.setAmbient([0.24, 0.30, 0.42]);
        scene.setToneMap({ mode: 'aces' });
        scene.setExposure({ compensation: 0.44 });
        scene.setFog({ start: 32, end: 95, color: [0.06, 0.09, 0.16] });

        scene.createLight({
            type: 'directional',
            direction: [-0.32, -0.94, -0.35],
            color: [1.0, 0.99, 0.96],
            intensity: 4.4,
            name: 'sun',
        });
        scene.createLight({
            type: 'directional',
            direction: [0.45, -0.65, 0.55],
            color: [0.65, 0.84, 1.0],
            intensity: 1.6,
            name: 'sky-fill',
        });
        scene.createLight({
            type: 'point',
            position: [-9.5, 7.0, 4.5],
            color: [0.24, 0.92, 1.0],
            intensity: 42,
            range: 28,
            name: 'cyan-rim',
        });
        scene.createLight({
            type: 'point',
            position: [9.5, 7.0, -4.5],
            color: [1.0, 0.38, 0.48],
            intensity: 42,
            range: 28,
            name: 'coral-rim',
        });

        // Suspended octagonal arena deck (matches Box3D addCylinder segments: 8)
        scene.createMesh({
            mesh: 'cylinder',
            radius: ARENA_RADIUS,
            halfHeight: 0.5,
            segments: 8,
            x: 0, y: -0.5, z: 0,
            color: '#253654',
            metallic: 0.35,
            roughness: 0.42,
            name: 'arena-deck',
        });

        // Glowing lower chamfer collar tucked cleanly beneath the deck edge
        scene.createMesh({
            mesh: 'cylinder',
            radius: ARENA_RADIUS + 0.26,
            halfHeight: 0.16,
            segments: 8,
            x: 0, y: -0.24, z: 0,
            color: '#24ddff',
            emissive: 1.9,
            emissiveColor: [0.18, 0.88, 1.0],
            metallic: 0.2,
            roughness: 0.25,
            name: 'arena-rim',
        });

        // 8 bright emissive octagonal boundary edge rails right along the perimeter
        const sideHalfLen = ARENA_RADIUS * Math.sin(Math.PI / 8);
        const apothem = ARENA_RADIUS * Math.cos(Math.PI / 8) - 0.08;
        for (let i = 0; i < 8; i++) {
            const ang = (i + 0.5) * (Math.PI / 4);
            const ex = Math.cos(ang) * apothem;
            const ez = Math.sin(ang) * apothem;
            const halfYaw = (-ang + Math.PI * 0.5) * 0.5;
            const rail = scene.createMesh({
                mesh: 'box',
                halfW: sideHalfLen * 0.96,
                halfH: 0.036,
                halfD: 0.085,
                x: ex,
                y: 0.036,
                z: ez,
                color: '#52f0ff',
                emissive: 2.2,
                emissiveColor: [0.28, 0.92, 1.0],
                metallic: 0.1,
                roughness: 0.2,
                name: 'rim-rail-' + i,
            });
            rail.quaternion = [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)];
        }

        // Inner tactical combat zone disc
        scene.createMesh({
            mesh: 'cylinder',
            radius: 3.6,
            halfHeight: 0.012,
            segments: 24,
            x: 0, y: 0.012, z: 0,
            color: '#2c446b',
            emissive: 0.34,
            emissiveColor: [0.24, 0.62, 1.0],
            metallic: 0.42,
            roughness: 0.34,
            name: 'center-ring',
        });

        // Crisp tactical floor grid lines
        const gridOffsets = [-4.2, 0, 4.2];
        for (let g = 0; g < gridOffsets.length; g++) {
            const o = gridOffsets[g];
            const span = o === 0 ? ARENA_RADIUS * 0.80 : ARENA_RADIUS * 0.56;
            const thick = o === 0 ? 0.055 : 0.032;
            const em = o === 0 ? 0.72 : 0.36;
            scene.createMesh({
                mesh: 'box',
                halfW: span, halfH: 0.009, halfD: thick,
                x: 0, y: 0.019, z: o,
                color: '#4ea8e8',
                emissive: em,
                emissiveColor: [0.28, 0.78, 1.0],
                name: 'grid-x-' + g,
            });
            scene.createMesh({
                mesh: 'box',
                halfW: thick, halfH: 0.009, halfD: span,
                x: o, y: 0.019, z: 0,
                color: '#4ea8e8',
                emissive: em,
                emissiveColor: [0.28, 0.78, 1.0],
                name: 'grid-z-' + g,
            });
        }

        // Under-deck reactor pylon
        scene.createMesh({
            mesh: 'cylinder',
            radius: 4.0,
            halfHeight: 1.5,
            segments: 8,
            x: 0, y: -2.4, z: 0,
            color: '#131d30',
            metallic: 0.6,
            roughness: 0.5,
            name: 'arena-pylon',
        });

        // Vivid Hover-Strikers: P1 (Cyan) and P2 (Coral)
        const strikers = [
            createStrikerVisual('p1', '#38f4ff', [0.18, 0.96, 1.0], '#12304a'),
            createStrikerVisual('p2', '#ff5a76', [1.0, 0.34, 0.48], '#451628'),
        ];

        // 6 Dynamic Physics Crates / Bumpers
        const crates = [];
        for (let i = 0; i < CRATE_COUNT; i++) {
            const warm = i % 2 === 0;
            const crate = scene.createMesh({
                mesh: 'box',
                halfW: 0.55, halfH: 0.55, halfD: 0.55,
                color: warm ? '#4a5c78' : '#3a4f70',
                metallic: 0.42,
                roughness: 0.34,
                emissive: 0.36,
                emissiveColor: warm ? [1.0, 0.72, 0.28] : [0.34, 0.80, 1.0],
                name: 'crate-' + i,
            });
            crates.push(crate);
        }

        // 2 Expanding Shockwave Rings
        const waveRings = [
            scene.createMesh({
                mesh: 'cylinder',
                radius: 1.0,
                halfHeight: 0.075,
                segments: 24,
                x: 0, y: -20, z: 0,
                color: '#4cf6ff',
                emissive: 3.2,
                emissiveColor: [0.24, 0.95, 1.0],
                metallic: 0.1,
                roughness: 0.2,
                visible: false,
                name: 'wave-p1',
            }),
            scene.createMesh({
                mesh: 'cylinder',
                radius: 1.0,
                halfHeight: 0.075,
                segments: 24,
                x: 0, y: -20, z: 0,
                color: '#ff6680',
                emissive: 3.2,
                emissiveColor: [1.0, 0.36, 0.50],
                metallic: 0.1,
                roughness: 0.2,
                visible: false,
                name: 'wave-p2',
            }),
        ];

        // Impact Spark / Burst VFX Pool
        for (let i = 0; i < SPARK_POOL_SIZE; i++) {
            const mesh = scene.createMesh({
                mesh: 'sphere',
                radius: 0.22,
                x: 0, y: -20, z: 0,
                color: '#fff2a6',
                emissive: 3.4,
                emissiveColor: [1.0, 0.88, 0.45],
                visible: false,
                name: 'spark-' + i,
            });
            sparks.push({ mesh, x: 0, y: -20, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.32 });
        }

        nodes = { strikers, crates, waveRings };
        shake = 0;
        lastImpactSeq = 0;
    }

    function createStrikerVisual(prefix, glowHex, emissiveRgb, bodyHex) {
        const hull = scene.createMesh({
            mesh: 'cylinder',
            radius: 0.85,
            halfHeight: 0.34,
            segments: 16,
            color: bodyHex,
            metallic: 0.56,
            roughness: 0.26,
            name: prefix + '-hull',
        });
        const core = scene.createMesh({
            mesh: 'sphere',
            radius: 0.48,
            color: glowHex,
            emissive: 2.6,
            emissiveColor: emissiveRgb,
            metallic: 0.1,
            roughness: 0.18,
            name: prefix + '-core',
        });
        const bumper = scene.createMesh({
            mesh: 'cylinder',
            radius: 0.98,
            halfHeight: 0.11,
            segments: 20,
            color: glowHex,
            emissive: 2.0,
            emissiveColor: emissiveRgb,
            metallic: 0.2,
            roughness: 0.22,
            name: prefix + '-bumper',
        });
        const aura = scene.createMesh({
            mesh: 'cylinder',
            radius: 1.18,
            halfHeight: 0.02,
            segments: 20,
            color: glowHex,
            emissive: 1.6,
            emissiveColor: emissiveRgb,
            metallic: 0.1,
            roughness: 0.2,
            name: prefix + '-aura',
        });
        const nose = scene.createMesh({
            mesh: 'box',
            halfW: 0.22, halfH: 0.16, halfD: 0.42,
            color: '#ffffff',
            emissive: 2.2,
            emissiveColor: emissiveRgb,
            metallic: 0.2,
            roughness: 0.18,
            name: prefix + '-nose',
        });
        return { hull, core, bumper, aura, nose };
    }

    function spawnBurst(x, y, z, count, spread) {
        for (let i = 0; i < count; i++) {
            const s = sparks[sparkCursor % SPARK_POOL_SIZE];
            sparkCursor = (sparkCursor + 1) % SPARK_POOL_SIZE;
            const ang = (i / Math.max(1, count)) * Math.PI * 2 + (sparkCursor * 0.37);
            s.x = x;
            s.y = y + 0.35;
            s.z = z;
            s.vx = Math.cos(ang) * spread;
            s.vy = 2.6 + (i % 3) * 1.1;
            s.vz = Math.sin(ang) * spread;
            s.maxLife = 0.28 + (i % 3) * 0.06;
            s.life = s.maxLife;
            s.mesh.visible = true;
        }
    }

    function applyPose(node, pose) {
        node.position = [pose[0], pose[1], pose[2]];
        node.quaternion = [pose[3], pose[4], pose[5], pose[6]];
    }

    function sync(sim, dtSec, titleAttract) {
        if (!nodes || !sim || !sim.world) return;
        const w = sim.world;

        // Detect impact events (ram, shockwave, KO) and Box3D high-speed collisions
        if (sim.impactSeq !== lastImpactSeq) {
            lastImpactSeq = sim.impactSeq;
            shake = Math.min(0.45, shake + (sim.lastEventCode === 3 ? 0.36 : 0.20));
            const p0 = w.pose(sim.players[0]);
            const p1 = w.pose(sim.players[1]);
            const src = sim.ramFx1 > 10 || sim.waveFx1 > 15 ? p1 : p0;
            spawnBurst(src[0], Math.max(0.1, src[1]), src[2], sim.lastEventCode === 2 ? 6 : 4, 6.2);
        }

        // Check live Box3D collision hits for spark bursts
        try {
            const hits = w.hits();
            if (hits && hits.length >= 9) {
                const closing = hits[8];
                if (closing > 4.0) {
                    spawnBurst(hits[2], hits[3], hits[4], 3, Math.min(7.5, closing * 0.6));
                }
            }
        } catch (_) {}

        shake = Math.max(0, shake - dtSec * 1.45);

        // Animate active impact sparks
        for (let i = 0; i < sparks.length; i++) {
            const s = sparks[i];
            if (s.life <= 0) continue;
            s.life -= dtSec;
            if (s.life <= 0) {
                s.mesh.visible = false;
                continue;
            }
            s.x += s.vx * dtSec;
            s.y += s.vy * dtSec;
            s.z += s.vz * dtSec;
            s.vy -= 14 * dtSec;
            const frac = s.life / Math.max(0.01, s.maxLife);
            s.mesh.position = [s.x, s.y, s.z];
            const sc = 0.35 + frac * 0.95;
            s.mesh.scale = [sc, sc, sc];
        }

        // Sync both hover-strikers
        for (let p = 0; p < 2; p++) {
            const pose = w.pose(sim.players[p]);
            const vis = nodes.strikers[p];
            applyPose(vis.hull, pose);
            vis.core.position = [pose[0], pose[1] + 0.34, pose[2]];
            vis.bumper.position = [pose[0], pose[1] - 0.04, pose[2]];
            vis.bumper.quaternion = [pose[3], pose[4], pose[5], pose[6]];

            const fx = p === 0 ? sim.facing0X : sim.facing1X;
            const fz = p === 0 ? sim.facing0Z : sim.facing1Z;
            const ramFx = p === 0 ? sim.ramFx0 : sim.ramFx1;
            const ramCd = p === 0 ? sim.ramCd0 : sim.ramCd1;
            const boost = ramFx > 0 ? 1.28 : 1.0;
            vis.bumper.scale = [boost, 1.0, boost];

            // Glowing base aura ring indicates dash readiness & flares during dash
            const auraScale = ramFx > 0 ? 1.38 : (ramCd <= 0 ? (1.02 + 0.06 * Math.sin(sim.frame * 0.14)) : 0.72);
            vis.aura.position = [pose[0], Math.max(0.03, pose[1] - 0.34), pose[2]];
            vis.aura.scale = [auraScale, 1.0, auraScale];

            // Directional nose chevron oriented along facing vector
            const yaw = Math.atan2(fx, fz);
            vis.nose.position = [pose[0] + fx * 0.78, pose[1] + 0.22, pose[2] + fz * 0.78];
            vis.nose.quaternion = [0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5)];

            // Shockwave ring VFX
            const waveFx = p === 0 ? sim.waveFx0 : sim.waveFx1;
            const ring = nodes.waveRings[p];
            if (waveFx > 0) {
                const progress = 1.0 - waveFx / 22;
                const rad = 1.05 + progress * 4.4;
                ring.visible = true;
                ring.position = [pose[0], Math.max(0.10, pose[1]), pose[2]];
                ring.scale = [rad, Math.max(0.18, 1.0 - progress * 0.78), rad];
            } else {
                ring.visible = false;
            }
        }

        // Sync 6 dynamic crates
        for (let i = 0; i < CRATE_COUNT; i++) {
            const pose = w.pose(sim.crates[i]);
            applyPose(nodes.crates[i], pose);
        }

        // Keep arena cleanly centered in both title attract and live combat
        if (titleAttract) {
            const swayYaw = Math.sin(sim.frame * 0.008) * 0.32;
            stage.cam.target = [0, 0.0, 0.0];
            stage.cam.dist = 22.0;
            stage.cam.rot = orbitRotation(swayYaw, -0.74);
        } else {
            stage.cam.dist = 22.8;
            stage.cam.rot = orbitRotation(0, -0.76);
            if (shake > 0.002) {
                const sx = Math.sin(sim.frame * 1.7) * shake * 0.42;
                const sz = Math.cos(sim.frame * 2.3) * shake * 0.42;
                stage.cam.target = [sx, -0.35, 0.6 + sz];
            } else {
                stage.cam.target = [0, -0.35, 0.6];
            }
        }

        stage.applyCamera();
    }

    buildArena();

    return {
        stage,
        scene,
        buildArena,
        sync,
    };
}
