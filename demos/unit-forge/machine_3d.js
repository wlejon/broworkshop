// machine_3d.js — Multi-node articulated 3D Combat Machine renderer in bro.scene.
// Builds distinct chassis silhouettes, animated locomotion rigs (walker legs,
// armored treads, vector thrusters, hover gyros, deployable siege anchors),
// independently yawing weapon turrets with recoil, heat-reactive thermal vents,
// Fresnel shield domes, and arena combat FX. Zero placeholder cylinders.

import { CHASSIS, LOCOMOTION } from './parts_catalog.js';
import { ARENA_BOUNDS, ARENA_PILLARS } from './arena_sim.js';

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function lerpColor(c0, c1, t) {
    const k = t < 0 ? 0 : (t > 1 ? 1 : t);
    return [lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k), lerp(c0[2], c1[2], k)];
}

function addPart(scene, parent, opts) {
    const node = scene.createMesh(opts);
    parent.add(node);
    return node;
}

function buildLocomotion(scene, root, style, baseColor, accentColor) {
    const darkMetal = [0.14, 0.16, 0.20];
    const steel = [0.28, 0.31, 0.36];
    const anim = { style, leftLeg: null, rightLeg: null, plumes: [], hoverRings: [], anchorLegs: [] };

    if (style === 'legs') {
        for (const side of [-1, 1]) {
            const hip = scene.createNode({ position: [side * 0.34, 0.66, 0] });
            root.add(hip);
            addPart(scene, hip, { mesh: 'box', halfW: 0.11, halfH: 0.22, halfD: 0.13, position: [0, -0.18, 0.04], rotation: [0.22, 0, 0], color: baseColor, metallic: 0.55, roughness: 0.42 });
            addPart(scene, hip, { mesh: 'box', halfW: 0.09, halfH: 0.24, halfD: 0.10, position: [0, -0.44, -0.05], rotation: [-0.25, 0, 0], color: steel, metallic: 0.72, roughness: 0.34 });
            addPart(scene, hip, { mesh: 'box', halfW: 0.15, halfH: 0.06, halfD: 0.24, position: [0, -0.62, -0.06], color: darkMetal, metallic: 0.65, roughness: 0.45 });
            if (side < 0) anim.leftLeg = hip;
            else anim.rightLeg = hip;
        }
    } else if (style === 'treads') {
        for (const side of [-1, 1]) {
            const pod = scene.createNode({ position: [side * 0.52, 0.28, 0] });
            root.add(pod);
            addPart(scene, pod, { mesh: 'box', halfW: 0.18, halfH: 0.22, halfD: 0.68, color: darkMetal, metallic: 0.5, roughness: 0.65 });
            addPart(scene, pod, { mesh: 'box', halfW: 0.21, halfH: 0.11, halfD: 0.62, position: [0, 0.14, 0], color: baseColor, metallic: 0.6, roughness: 0.38 });
            for (const zOff of [-0.42, 0, 0.42]) {
                addPart(scene, pod, { mesh: 'box', halfW: 0.20, halfH: 0.11, halfD: 0.11, position: [0, -0.10, zOff], color: steel, metallic: 0.75, roughness: 0.32 });
            }
        }
        addPart(scene, root, { mesh: 'box', halfW: 0.36, halfH: 0.14, halfD: 0.54, position: [0, 0.36, 0], color: darkMetal, metallic: 0.6, roughness: 0.45 });
    } else if (style === 'thrusters') {
        for (const side of [-1, 1]) {
            const leg = scene.createNode({ position: [side * 0.44, 0.48, 0.18] });
            root.add(leg);
            addPart(scene, leg, { mesh: 'box', halfW: 0.13, halfH: 0.16, halfD: 0.32, rotation: [0.35, 0, side * 0.2], color: steel, metallic: 0.72, roughness: 0.30 });
            const plume = addPart(scene, leg, {
                mesh: 'capsule', radius: 0.08, halfHeight: 0.16, position: [0, -0.12, 0.28], rotation: [1.2, 0, 0],
                color: accentColor, emissive: 2.4, emissiveColor: accentColor, unlit: true,
            });
            anim.plumes.push(plume);
        }
        addPart(scene, root, { mesh: 'box', halfW: 0.28, halfH: 0.10, halfD: 0.42, position: [0, 0.44, -0.05], color: darkMetal, metallic: 0.65, roughness: 0.4 });
    } else if (style === 'hover') {
        const ring1 = addPart(scene, root, {
            mesh: 'torus', majorRadius: 0.46, minorRadius: 0.07, position: [0, 0.34, 0],
            color: steel, metallic: 0.75, roughness: 0.28,
        });
        const ring2 = addPart(scene, root, {
            mesh: 'torus', majorRadius: 0.34, minorRadius: 0.04, position: [0, 0.24, 0],
            color: accentColor, emissive: 1.9, emissiveColor: accentColor,
        });
        anim.hoverRings.push(ring1, ring2);
    } else {
        // siege_anchors: 4 articulated hydraulic outrigger claws
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const piv = scene.createNode({ position: [sx * 0.42, 0.48, sz * 0.42], rotation: [0, Math.atan2(sx, sz), 0] });
            root.add(piv);
            addPart(scene, piv, { mesh: 'box', halfW: 0.09, halfH: 0.09, halfD: 0.34, position: [0, -0.10, 0.24], rotation: [0.48, 0, 0], color: steel, metallic: 0.72, roughness: 0.34 });
            addPart(scene, piv, { mesh: 'box', halfW: 0.14, halfH: 0.06, halfD: 0.14, position: [0, -0.34, 0.46], color: accentColor, metallic: 0.6, roughness: 0.35 });
            anim.anchorLegs.push(piv);
        }
        addPart(scene, root, { mesh: 'box', halfW: 0.44, halfH: 0.18, halfD: 0.44, position: [0, 0.40, 0], color: darkMetal, metallic: 0.6, roughness: 0.5 });
    }
    return anim;
}

function buildChassisHull(scene, torso, hullClass, col, accent) {
    const dark = [col[0] * 0.42, col[1] * 0.42, col[2] * 0.42];
    const trim = [0.22, 0.25, 0.30];

    if (hullClass === 'heavy' || hullClass === 'control') {
        addPart(scene, torso, { mesh: 'box', halfW: 0.56, halfH: 0.34, halfD: 0.58, position: [0, 0.22, 0], color: col, metallic: 0.58, roughness: 0.36 });
        addPart(scene, torso, { mesh: 'box', halfW: 0.42, halfH: 0.20, halfD: 0.28, position: [0, 0.20, -0.52], rotation: [-0.35, 0, 0], color: dark, metallic: 0.62, roughness: 0.32 });
        // Twin armored shoulder pauldrons
        for (const s of [-1, 1]) {
            addPart(scene, torso, { mesh: 'box', halfW: 0.22, halfH: 0.26, halfD: 0.42, position: [s * 0.66, 0.38, -0.02], rotation: [0, 0, s * -0.18], color: col, metallic: 0.62, roughness: 0.34 });
            addPart(scene, torso, { mesh: 'box', halfW: 0.06, halfH: 0.18, halfD: 0.36, position: [s * 0.80, 0.38, -0.02], color: accent, emissive: 0.9, emissiveColor: accent });
        }
        // Optic visor crest
        addPart(scene, torso, { mesh: 'box', halfW: 0.28, halfH: 0.07, halfD: 0.08, position: [0, 0.44, -0.54], color: accent, emissive: 2.0, emissiveColor: accent });
    } else if (hullClass === 'light' || hullClass === 'assassin') {
        addPart(scene, torso, { mesh: 'box', halfW: 0.34, halfH: 0.22, halfD: 0.64, position: [0, 0.18, -0.05], color: col, metallic: 0.65, roughness: 0.28 });
        addPart(scene, torso, { mesh: 'box', halfW: 0.20, halfH: 0.12, halfD: 0.38, position: [0, 0.16, -0.68], rotation: [0.16, 0, 0], color: dark, metallic: 0.70, roughness: 0.25 });
        for (const s of [-1, 1]) {
            addPart(scene, torso, { mesh: 'box', halfW: 0.28, halfH: 0.05, halfD: 0.42, position: [s * 0.44, 0.22, 0.12], rotation: [0, s * 0.32, s * 0.22], color: trim, metallic: 0.68, roughness: 0.30 });
        }
        addPart(scene, torso, { mesh: 'box', halfW: 0.22, halfH: 0.06, halfD: 0.07, position: [0, 0.26, -0.78], color: accent, emissive: 2.4, emissiveColor: accent });
    } else if (hullClass === 'siege' || hullClass === 'carrier') {
        addPart(scene, torso, { mesh: 'box', halfW: 0.64, halfH: 0.26, halfD: 0.62, position: [0, 0.20, 0.02], color: col, metallic: 0.56, roughness: 0.40 });
        for (const s of [-1, 1]) {
            addPart(scene, torso, { mesh: 'box', halfW: 0.24, halfH: 0.22, halfD: 0.54, position: [s * 0.72, 0.22, 0.05], color: dark, metallic: 0.62, roughness: 0.38 });
            addPart(scene, torso, { mesh: 'box', halfW: 0.14, halfH: 0.05, halfD: 0.36, position: [s * 0.72, 0.46, 0.05], color: accent, emissive: 1.2, emissiveColor: accent });
        }
        addPart(scene, torso, { mesh: 'box', halfW: 0.22, halfH: 0.16, halfD: 0.22, position: [0, 0.50, 0.24], color: trim, metallic: 0.7, roughness: 0.3 });
    } else {
        // caster / bruiser
        addPart(scene, torso, { mesh: 'box', halfW: 0.46, halfH: 0.34, halfD: 0.46, position: [0, 0.24, 0], color: col, metallic: 0.60, roughness: 0.34 });
        addPart(scene, torso, { mesh: 'sphere', radius: 0.18, position: [0, 0.26, -0.40], color: accent, emissive: 2.2, emissiveColor: accent });
        for (const s of [-1, 1]) {
            addPart(scene, torso, { mesh: 'box', halfW: 0.14, halfH: 0.36, halfD: 0.18, position: [s * 0.52, 0.48, 0.08], rotation: [0, 0, s * -0.25], color: trim, metallic: 0.68, roughness: 0.30 });
        }
    }

    // Rear thermal radiator vent slats (driven dynamically by Heat pool)
    const vents = [];
    for (const s of [-1, 1]) {
        const vent = addPart(scene, torso, {
            mesh: 'box', halfW: 0.13, halfH: 0.18, halfD: 0.08,
            position: [s * 0.22, 0.28, 0.58],
            color: [0.15, 0.72, 0.85], emissive: 1.4, emissiveColor: [0.15, 0.72, 0.85],
        });
        vents.push(vent);
    }
    return vents;
}

function buildWeaponTurret(scene, turretRoot, weaponId, accent) {
    const gunmetal = [0.22, 0.25, 0.30];
    const steel = [0.42, 0.46, 0.52];
    const slide = scene.createNode({ position: [0, 0, 0] });
    turretRoot.add(slide);

    // Turret breech housing
    addPart(scene, turretRoot, { mesh: 'box', halfW: 0.28, halfH: 0.18, halfD: 0.34, position: [0, 0.14, 0.02], color: gunmetal, metallic: 0.72, roughness: 0.32 });

    if (weaponId === 'rail_lance') {
        for (const s of [-1, 1]) {
            addPart(scene, slide, { mesh: 'box', halfW: 0.05, halfH: 0.07, halfD: 0.92, position: [s * 0.10, 0.18, -0.86], color: steel, metallic: 0.82, roughness: 0.22 });
        }
        addPart(scene, slide, { mesh: 'box', halfW: 0.03, halfH: 0.04, halfD: 0.84, position: [0, 0.18, -0.84], color: accent, emissive: 2.6, emissiveColor: accent });
    } else if (weaponId === 'plasma_mortar') {
        addPart(scene, slide, { mesh: 'cylinder', radius: 0.17, halfHeight: 0.56, position: [0, 0.42, -0.44], rotation: [0.92, 0, 0], color: gunmetal, metallic: 0.75, roughness: 0.34 });
        addPart(scene, slide, { mesh: 'torus', majorRadius: 0.19, minorRadius: 0.04, position: [0, 0.56, -0.66], rotation: [0.92, 0, 0], color: accent, emissive: 1.9, emissiveColor: accent });
    } else if (weaponId === 'grav_hammer') {
        addPart(scene, slide, { mesh: 'box', halfW: 0.07, halfH: 0.07, halfD: 0.68, position: [0.34, 0.14, -0.58], color: steel, metallic: 0.78, roughness: 0.28 });
        addPart(scene, slide, { mesh: 'box', halfW: 0.28, halfH: 0.22, halfD: 0.22, position: [0.34, 0.14, -1.24], color: gunmetal, metallic: 0.75, roughness: 0.32 });
        addPart(scene, slide, { mesh: 'box', halfW: 0.30, halfH: 0.14, halfD: 0.06, position: [0.34, 0.14, -1.36], color: accent, emissive: 2.2, emissiveColor: accent });
    } else if (weaponId === 'scatter_flak') {
        addPart(scene, slide, { mesh: 'box', halfW: 0.30, halfH: 0.18, halfD: 0.22, position: [0, 0.16, -0.44], color: steel, metallic: 0.72, roughness: 0.34 });
        for (const [bx, by] of [[-0.14, 0.22], [0.14, 0.22], [-0.14, 0.10], [0.14, 0.10]]) {
            addPart(scene, slide, { mesh: 'box', halfW: 0.05, halfH: 0.05, halfD: 0.38, position: [bx, by, -0.78], color: gunmetal, metallic: 0.80, roughness: 0.28 });
        }
    } else if (weaponId === 'arc_whip') {
        for (const s of [-1, 1]) {
            addPart(scene, slide, { mesh: 'box', halfW: 0.04, halfH: 0.06, halfD: 0.62, position: [s * 0.16, 0.18, -0.62], rotation: [0, s * -0.14, 0], color: steel, metallic: 0.82, roughness: 0.22 });
        }
        addPart(scene, slide, { mesh: 'sphere', radius: 0.12, position: [0, 0.18, -0.84], color: accent, emissive: 3.0, emissiveColor: accent });
    } else if (weaponId === 'needle_repeater') {
        for (const [bx, by] of [[0, 0.24], [-0.08, 0.13], [0.08, 0.13]]) {
            addPart(scene, slide, { mesh: 'box', halfW: 0.03, halfH: 0.03, halfD: 0.68, position: [bx, by, -0.72], color: steel, metallic: 0.82, roughness: 0.24 });
        }
        addPart(scene, slide, { mesh: 'box', halfW: 0.12, halfH: 0.12, halfD: 0.22, position: [0.22, 0.14, -0.20], color: accent, metallic: 0.6, roughness: 0.35 });
    } else if (weaponId === 'siphon_beam') {
        addPart(scene, slide, { mesh: 'torus', majorRadius: 0.20, minorRadius: 0.04, position: [0, 0.18, -0.62], color: steel, metallic: 0.8, roughness: 0.25 });
        addPart(scene, slide, { mesh: 'sphere', radius: 0.12, position: [0, 0.18, -0.62], color: accent, emissive: 2.8, emissiveColor: accent });
    } else {
        // cryo_projector
        addPart(scene, slide, { mesh: 'box', halfW: 0.08, halfH: 0.09, halfD: 0.68, position: [0, 0.18, -0.70], color: steel, metallic: 0.78, roughness: 0.26 });
        for (const s of [-1, 1]) {
            addPart(scene, slide, { mesh: 'capsule', radius: 0.07, halfHeight: 0.18, position: [s * 0.18, 0.16, -0.36], rotation: [Math.PI / 2, 0, 0], color: [0.42, 0.88, 1.0], emissive: 1.6, emissiveColor: [0.42, 0.88, 1.0] });
        }
    }

    return slide;
}

export function createArenaRenderer3D(stage) {
    const scene = stage.scene;
    const staticNodes = [];
    const actorRigs = new Map();
    const dynNodes = [];

    // Lighting & atmosphere
    scene.setAmbient([0.22, 0.25, 0.32], 0.85);
    const keyLight = scene.createLight({
        type: 'directional', direction: [-0.45, -1.0, -0.35],
        color: [0.95, 0.97, 1.0], intensity: 2.4, castsShadow: true,
    });
    const rimLight = scene.createLight({
        type: 'directional', direction: [0.6, -0.5, 0.7],
        color: [0.35, 0.65, 1.0], intensity: 1.1,
    });
    staticNodes.push(keyLight, rimLight);

    // Arena floor slab + grid strips + perimeter curbs
    const floor = scene.createMesh({
        mesh: 'box', halfW: 22.0, halfH: 0.25, halfD: 16.0,
        position: [0, -0.25, 0], color: [0.10, 0.12, 0.16], metallic: 0.25, roughness: 0.72, receivesShadow: true,
    });
    staticNodes.push(floor);

    for (let x = -20; x <= 20; x += 4) {
        staticNodes.push(scene.createMesh({
            mesh: 'box', halfW: 0.03, halfH: 0.01, halfD: 14.0,
            position: [x, 0.01, 0], color: [0.18, 0.24, 0.34], unlit: true,
        }));
    }
    for (let z = -12; z <= 12; z += 4) {
        staticNodes.push(scene.createMesh({
            mesh: 'box', halfW: 20.0, halfH: 0.01, halfD: 0.03,
            position: [0, 0.01, z], color: [0.18, 0.24, 0.34], unlit: true,
        }));
    }

    // Team spawn pads (flat on XZ arena floor)
    staticNodes.push(scene.createMesh({
        mesh: 'torus', majorRadius: 1.8, minorRadius: 0.05,
        position: [-13.5, 0.04, 0],
        color: [0.24, 0.82, 1.0], emissive: 1.4, emissiveColor: [0.24, 0.82, 1.0],
    }));
    staticNodes.push(scene.createMesh({
        mesh: 'torus', majorRadius: 1.8, minorRadius: 0.05,
        position: [13.5, 0.04, 0],
        color: [1.0, 0.36, 0.24], emissive: 1.4, emissiveColor: [1.0, 0.36, 0.24],
    }));

    // Perimeter rails
    const railDefs = [
        [0, 0.24, ARENA_BOUNDS.minZ - 0.3, 20.4, 0.24, 0.3],
        [0, 0.24, ARENA_BOUNDS.maxZ + 0.3, 20.4, 0.24, 0.3],
        [ARENA_BOUNDS.minX - 0.3, 0.24, 0, 0.3, 0.24, 14.4],
        [ARENA_BOUNDS.maxX + 0.3, 0.24, 0, 0.3, 0.24, 14.4],
    ];
    for (const [x, y, z, hw, hh, hd] of railDefs) {
        staticNodes.push(scene.createMesh({
            mesh: 'box', halfW: hw, halfH: hh, halfD: hd,
            position: [x, y, z], color: [0.18, 0.21, 0.27], metallic: 0.65, roughness: 0.42,
        }));
    }

    // 4 Tactical cover pillars matching ARENA_PILLARS (sleek 1.85m tactical height so units read clearly)
    for (const p of ARENA_PILLARS) {
        const ph = 1.85;
        const base = scene.createMesh({
            mesh: 'box', halfW: p.hw, halfH: ph * 0.5, halfD: p.hd,
            position: [p.x, ph * 0.5, p.z], color: [0.16, 0.19, 0.25], metallic: 0.52, roughness: 0.48,
            castsShadow: true, receivesShadow: true,
        });
        const cap = scene.createMesh({
            mesh: 'box', halfW: p.hw + 0.08, halfH: 0.10, halfD: p.hd + 0.08,
            position: [p.x, ph + 0.05, p.z], color: [0.24, 0.29, 0.38], metallic: 0.65, roughness: 0.35,
        });
        const strip = scene.createMesh({
            mesh: 'box', halfW: p.hw + 0.04, halfH: 0.06, halfD: p.hd + 0.04,
            position: [p.x, 0.22, p.z], color: [0.22, 0.72, 0.92], emissive: 1.2, emissiveColor: [0.22, 0.72, 0.92],
        });
        staticNodes.push(base, cap, strip);
    }

    function createRig(actor) {
        const spec = actor.compiled.spec;
        const ch = CHASSIS[spec.chassis];
        const lo = LOCOMOTION[spec.locomotion];
        const teamTint = actor.team === 0 ? [0.24, 0.84, 1.0] : [1.0, 0.38, 0.22];
        const accent = lerpColor(ch.accent, teamTint, 0.55);
        const bodyCol = lerpColor(ch.color, actor.team === 0 ? [0.24, 0.54, 0.74] : [0.72, 0.32, 0.26], 0.40);

        const root = scene.createNode({ position: [actor.x, 0, actor.z] });
        const scale = 1.32 + (ch.radius - 0.5) * 0.85;
        root.scale = [scale, scale, scale];

        const locoAnim = buildLocomotion(scene, root, lo.style, bodyCol, accent);

        const torsoY = lo.style === 'legs' ? 0.70 : (lo.style === 'hover' ? 0.58 : 0.52);
        const torso = scene.createNode({ position: [0, torsoY, 0] });
        root.add(torso);
        const vents = buildChassisHull(scene, torso, ch.hullClass, bodyCol, accent);

        const turretRoot = scene.createNode({ position: [0, 0.52, 0] });
        torso.add(turretRoot);
        const weaponSlide = buildWeaponTurret(scene, turretRoot, spec.weapon, accent);

        // Team ground ring indicator (flat on XZ)
        const ring = addPart(scene, root, {
            mesh: 'torus', majorRadius: ch.radius * 1.15, minorRadius: 0.03,
            position: [0, 0.05, 0],
            color: teamTint, emissive: 1.5, emissiveColor: teamTint,
        });

        // Dynamic Fresnel shield dome
        const shieldDome = addPart(scene, root, {
            mesh: 'sphere', radius: ch.radius * 1.75, position: [0, 0.9, 0],
            color: [0.30, 0.82, 1.0, 0.24], roughness: 0.08, metallic: 0.05,
            emissive: 0.7, emissiveColor: [0.30, 0.85, 1.0], visible: false,
        });

        return {
            root, torso, torsoY, turretRoot, weaponSlide, vents, locoAnim, ring, shieldDome,
            walkPhase: 0,
        };
    }

    function clearDynamic() {
        for (let i = 0; i < dynNodes.length; i++) dynNodes[i].destroy();
        dynNodes.length = 0;
    }

    function resetActors() {
        for (const rig of actorRigs.values()) rig.root.destroy();
        actorRigs.clear();
        clearDynamic();
    }

    function sync(state, dt = 1 / 60) {
        const seen = new Set();
        for (let i = 0; i < state.actors.length; i++) {
            const a = state.actors[i];
            seen.add(a.id);
            let rig = actorRigs.get(a.id);
            if (!rig) {
                rig = createRig(a);
                actorRigs.set(a.id, rig);
            }
            rig.root.visible = a.alive;
            if (!a.alive) continue;

            const speed = Math.hypot(a.vx, a.vz);
            rig.walkPhase += dt * (2.5 + speed * 1.9);

            const hoverBob = rig.locoAnim.style === 'hover' ? Math.sin(rig.walkPhase * 0.9) * 0.08 : 0;
            rig.root.position = [a.x, hoverBob, a.z];
            rig.root.rotation = [0, -a.yaw, 0];

            // Animate locomotion
            if (rig.locoAnim.style === 'legs' && rig.locoAnim.leftLeg && rig.locoAnim.rightLeg) {
                const swing = Math.min(1, speed / 4.5) * 0.55;
                rig.locoAnim.leftLeg.rotation = [Math.sin(rig.walkPhase) * swing, 0, 0];
                rig.locoAnim.rightLeg.rotation = [-Math.sin(rig.walkPhase) * swing, 0, 0];
            } else if (rig.locoAnim.style === 'thrusters') {
                const jetScale = 0.65 + Math.min(1.2, speed / 4.5);
                for (const pl of rig.locoAnim.plumes) pl.scale = [1, jetScale, 1];
            } else if (rig.locoAnim.style === 'anchors') {
                const pitch = a.isPlanted ? 0.35 : -0.18;
                for (const al of rig.locoAnim.anchorLegs) {
                    const rot = al.rotation;
                    al.rotation = [pitch, rot[1], 0];
                }
            }

            // Independent turret yaw + recoil kick
            const relTurretYaw = -(a.turretYaw - a.yaw);
            rig.turretRoot.rotation = [0, relTurretYaw, 0];
            rig.weaponSlide.position = [0, 0, a.recoil * 0.22];

            // Heat-reactive thermal vents
            const heatRatio = Math.min(1, a.heat / Math.max(1, a.cfg.heatMax));
            const ventCol = a.overheated
                ? [1.0, 0.18, 0.06]
                : (heatRatio < 0.55
                    ? lerpColor([0.12, 0.72, 0.85], [1.0, 0.58, 0.12], heatRatio / 0.55)
                    : lerpColor([1.0, 0.58, 0.12], [1.0, 0.20, 0.08], (heatRatio - 0.55) / 0.45));
            for (const v of rig.vents) {
                v.color = ventCol;
                v.emissiveColor = ventCol;
                v.emissive = 1.2 + heatRatio * 2.4;
            }

            // Fresnel shield dome
            rig.shieldDome.visible = a.shield > 1;
        }

        // Clean up removed actors
        for (const [id, rig] of actorRigs.entries()) {
            if (!seen.has(id)) {
                rig.root.destroy();
                actorRigs.delete(id);
            }
        }

        // Rebuild lightweight dynamic combat visuals (projectiles, zones, turrets, FX)
        clearDynamic();
        for (let i = 0; i < state.projectiles.length; i++) {
            const p = state.projectiles[i];
            const col = p.team === 0 ? [0.35, 0.92, 1.0] : [1.0, 0.42, 0.22];
            dynNodes.push(scene.createMesh({
                mesh: 'sphere', radius: Math.max(0.14, p.radius * 0.45),
                position: [p.x, 1.15, p.z], color: col, emissive: 2.8, emissiveColor: col, unlit: true,
            }));
        }
        for (let i = 0; i < state.zones.length; i++) {
            const z = state.zones[i];
            const col = z.team === 0 ? [0.28, 0.78, 1.0, 0.26] : [1.0, 0.45, 0.18, 0.26];
            dynNodes.push(scene.createMesh({
                mesh: 'cylinder', radius: z.radius, halfHeight: 0.05,
                position: [z.x, 0.06, z.z], color: col, emissive: 1.0, emissiveColor: col.slice(0, 3),
            }));
        }
        for (let i = 0; i < state.turrets.length; i++) {
            const tr = state.turrets[i];
            const col = tr.team === 0 ? [0.25, 0.88, 0.96] : [1.0, 0.42, 0.24];
            dynNodes.push(scene.createMesh({
                mesh: 'box', halfW: 0.26, halfH: 0.34, halfD: 0.26,
                position: [tr.x, 0.34, tr.z], color: col, metallic: 0.65, roughness: 0.32,
            }));
        }
        for (let i = 0; i < state.fxEvents.length; i++) {
            const fx = state.fxEvents[i];
            if (fx.kind === 'beam' || fx.kind === 'chain') {
                const mx = 0.5 * (fx.x0 + fx.x1);
                const mz = 0.5 * (fx.z0 + fx.z1);
                const len = Math.max(0.2, Math.hypot(fx.x1 - fx.x0, fx.z1 - fx.z0));
                const yaw = Math.atan2(fx.x1 - fx.x0, fx.z1 - fx.z0);
                dynNodes.push(scene.createMesh({
                    mesh: 'box', halfW: 0.06, halfH: 0.06, halfD: len * 0.5,
                    position: [mx, 1.15, mz], rotation: [0, yaw, 0],
                    color: fx.color, emissive: 3.0, emissiveColor: fx.color, unlit: true,
                }));
            } else {
                dynNodes.push(scene.createMesh({
                    mesh: 'torus', majorRadius: Math.max(0.5, fx.radius), minorRadius: 0.06,
                    position: [fx.x0, 0.35, fx.z0],
                    color: fx.color, emissive: 2.5, emissiveColor: fx.color, unlit: true,
                }));
            }
        }
    }

    function destroy() {
        resetActors();
        for (let i = 0; i < staticNodes.length; i++) staticNodes[i].destroy();
        staticNodes.length = 0;
    }

    return { sync, resetActors, destroy };
}
