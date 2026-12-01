// tools/mech-builder/effects.js — Pooled HDR 3D particles, dynamic flashes, laser beams,
// and live 3D ballistic artillery trajectory sight & target ring for the Proving Ground.

import { qFromTo } from "/lib/mech/compile.js";

export function createArenaFX(scene) {
    // Additive HDR plasma/fire/spark pool (pushes past bloom threshold for crisp glow)
    const plasma = scene.createParticles3D({
        maxParticles: 1200,
        rate: 0,
        autoplay: true,
        blend: 'additive',
        space: 'world',
        lifetime: { min: 0.12, max: 0.42 },
        size: { start: 0.55, end: 0.08 },
        color: { start: [2.8, 1.4, 0.35, 1.0], end: [0.8, 0.2, 0.02, 0.0] },
        velocity: { direction: [0, 1, 0], spread: 25, speed: 8, speedSpread: 3 },
        gravity: [0, -2, 0],
        drag: 0.94,
        softness: 0.4,
    });

    // Normal-blended concrete dust & rocket smoke pool
    const dust = scene.createParticles3D({
        maxParticles: 900,
        rate: 0,
        autoplay: true,
        blend: 'normal',
        space: 'world',
        lifetime: { min: 0.5, max: 1.9 },
        size: { start: 0.75, end: 3.4 },
        color: { start: [0.52, 0.50, 0.46, 0.72], end: [0.42, 0.41, 0.39, 0.0] },
        velocity: { direction: [0, 1, 0], spread: 110, speed: 6, speedSpread: 4 },
        gravity: [0, 0.8, 0],
        drag: 0.90,
        softness: 0.8,
    });

    // Pooled transient point-light flashes (muzzle blasts & explosions)
    const flashes = [];
    for (let i = 0; i < 6; i++) {
        const l = scene.createLight({ type: 'point', color: [1.0, 0.72, 0.35], intensity: 0, range: 24, position: [0, -100, 0] });
        flashes.push({ light: l, life: 0, maxLife: 0.12, peak: 12 });
    }
    let flashIdx = 0;

    // Transient laser / railgun beam rods
    const beams = [];
    const beamGeom = scene.createGeometry(Mesh.cylinder(0.08, 0.5, 8));

    // Ballistic artillery sight: pooled arc beads + glowing impact ring
    const arcBeads = [];
    const beadGeom = scene.createGeometry(Mesh.sphere(0.22, 8, 6));
    for (let i = 0; i < 36; i++) {
        const b = scene.createMesh({
            geometry: beadGeom, color: '#ffae38', emissive: 2.2, emissiveColor: '#ff9626',
            unlit: true, castsShadow: false, visible: false,
        });
        arcBeads.push(b);
    }
    const impactRing = scene.createMesh({
        mesh: Mesh.torus(1.0, 0.06, 32, 8),
        color: '#ff6622', emissive: 2.4, emissiveColor: '#ff5518',
        unlit: true, castsShadow: false, visible: false,
    });

    function spawnFlash(pos, color, peak = 18, dur = 0.14) {
        const f = flashes[flashIdx++ % flashes.length];
        f.light.position = [pos[0], pos[1], pos[2]];
        f.light.color = color;
        f.peak = peak;
        f.maxLife = dur;
        f.life = dur;
        f.light.intensity = peak;
    }

    return {
        emitThruster(pos, exhaustDir, radius, thrustFrac, boost) {
            if (thrustFrac < 0.05) return;
            const tint = boost ? [1.2, 2.2, 3.6, 1.0] : [2.8, 1.35, 0.32, 1.0];
            plasma.emit({
                count: boost ? 4 : 2,
                position: pos,
                direction: exhaustDir,
                spread: 14,
                speed: 14 + thrustFrac * 18,
                speedSpread: 4,
                sizeScale: Math.max(0.45, radius * 1.65),
                lifeScale: boost ? 0.65 : 0.45,
                tint,
            });
        },

        emitMuzzle(pos, dir, kind) {
            const big = kind === 'howitzer_artillery' || kind === 'heavy_cannon';
            const isRail = kind === 'railgun';
            const tint = isRail ? [0.6, 2.4, 4.2, 1.0] : kind === 'pulse_laser' ? [0.4, 3.0, 2.6, 1.0] : [3.2, 1.7, 0.4, 1.0];
            plasma.emit({
                count: big ? 18 : 6,
                position: pos,
                direction: dir,
                spread: big ? 48 : 22,
                speed: big ? 18 : 10,
                speedSpread: 6,
                sizeScale: big ? 2.4 : 0.85,
                lifeScale: big ? 0.85 : 0.35,
                tint,
            });
            if (big) {
                dust.emit({
                    count: 14,
                    position: pos,
                    direction: dir,
                    spread: 75,
                    speed: 9,
                    speedSpread: 4,
                    sizeScale: 1.8,
                    lifeScale: 1.0,
                    tint: [0.68, 0.65, 0.60, 0.7],
                });
            }
            spawnFlash(pos, isRail ? [0.35, 0.85, 1.0] : [1.0, 0.68, 0.25], big ? 38 : 14, big ? 0.18 : 0.09);
        },

        emitMissileTrail(pos, velDir) {
            dust.emit({
                count: 2,
                position: pos,
                direction: [-velDir[0], -velDir[1], -velDir[2]],
                spread: 20,
                speed: 3,
                speedSpread: 1.5,
                sizeScale: 0.65,
                lifeScale: 0.75,
                tint: [0.72, 0.72, 0.74, 0.55],
            });
            plasma.emit({
                count: 2,
                position: pos,
                direction: [-velDir[0], -velDir[1], -velDir[2]],
                spread: 15,
                speed: 6,
                speedSpread: 2,
                sizeScale: 0.6,
                lifeScale: 0.25,
                tint: [3.2, 1.6, 0.35, 1.0],
            });
        },

        emitImpact(pos, normal, scale = 1, isBuilding = true) {
            const s = Math.max(0.4, Math.min(3.2, scale));
            plasma.emit({
                count: Math.round(10 + s * 14),
                position: pos,
                direction: normal || [0, 1, 0],
                spread: 120,
                speed: 8 + s * 10,
                speedSpread: 6,
                sizeScale: 0.7 + s * 0.9,
                lifeScale: 0.5 + s * 0.35,
                tint: [3.4, 1.45, 0.28, 1.0],
            });
            dust.emit({
                count: Math.round(8 + s * 12),
                position: pos,
                direction: normal || [0, 1, 0],
                spread: 140,
                speed: 4 + s * 5,
                speedSpread: 3,
                sizeScale: 0.8 + s * 1.1,
                lifeScale: 0.8 + s * 0.45,
                tint: isBuilding ? [0.58, 0.55, 0.50, 0.8] : [0.25, 0.25, 0.26, 0.75],
            });
            spawnFlash(pos, [1.0, 0.58, 0.18], 18 * s, 0.14 + s * 0.05);
        },

        spawnBeam(a, b, color = '#4ef2ff', radius = 0.14, duration = 0.14) {
            const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
            const len = Math.hypot(dx, dy, dz);
            if (len < 0.05) return;
            const node = scene.createMesh({
                geometry: beamGeom,
                color,
                emissive: 4.5,
                emissiveColor: color,
                unlit: true,
                castsShadow: false,
            });
            node.position = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
            node.quaternion = qFromTo([0, 1, 0], [dx / len, dy / len, dz / len]);
            node.scale = [radius / 0.08, len, radius / 0.08];
            beams.push({ node, life: duration, maxLife: duration, baseR: radius / 0.08, len });
        },

        updateArtillerySight(arc) {
            if (!arc || !arc.points || arc.points.length < 2) {
                for (const b of arcBeads) b.visible = false;
                impactRing.visible = false;
                return;
            }
            const pts = arc.points;
            for (let i = 0; i < arcBeads.length; i++) {
                const idx = Math.floor((i / Math.max(1, arcBeads.length - 1)) * (pts.length - 1));
                const p = pts[idx];
                if (p && i < pts.length) {
                    arcBeads[i].visible = true;
                    arcBeads[i].position = [p[0], p[1], p[2]];
                } else {
                    arcBeads[i].visible = false;
                }
            }
            if (arc.impact) {
                impactRing.visible = true;
                impactRing.position = [arc.impact[0], arc.impact[1] + 0.12, arc.impact[2]];
                const r = Math.max(2.0, arc.blastRadius * 0.65);
                impactRing.scale = [r, 1, r];
            } else {
                impactRing.visible = false;
            }
        },

        step(dt) {
            for (const f of flashes) {
                if (f.life > 0) {
                    f.life = Math.max(0, f.life - dt);
                    f.light.intensity = f.peak * (f.life / f.maxLife);
                }
            }
            for (let i = beams.length - 1; i >= 0; i--) {
                const b = beams[i];
                b.life -= dt;
                if (b.life <= 0) {
                    b.node.destroy();
                    beams.splice(i, 1);
                } else {
                    const s = b.baseR * (b.life / b.maxLife);
                    b.node.scale = [s, b.len, s];
                }
            }
        },

        destroy() {
            plasma.destroy();
            dust.destroy();
            for (const f of flashes) f.light.destroy();
            for (const b of beams) b.node.destroy();
            for (const b of arcBeads) b.destroy();
            impactRing.destroy();
        },
    };
}
