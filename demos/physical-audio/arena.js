// arena.js — 3D Vulkan PBR foundry stage, material test pedestals, switchable
// acoustic enclosures (open / street_canyon / interior), and sliding corner
// diffraction barrier.

import { addStatic } from "/lib/kit/dynamics3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";

export const MATERIAL_LOOKS = {
    steel:       { color: '#c4cdd8', metallic: 0.92, roughness: 0.24 },
    sheet_metal: { color: '#c88c58', metallic: 0.88, roughness: 0.30 },
    glass:       { color: '#7dd3fc', metallic: 0.12, roughness: 0.08 },
    concrete:    { color: '#787b80', metallic: 0.04, roughness: 0.88 },
    stone:       { color: '#645f59', metallic: 0.05, roughness: 0.90 },
    wood:        { color: '#9c683d', metallic: 0.02, roughness: 0.72 },
    plastic:     { color: '#e2554d', metallic: 0.02, roughness: 0.42 },
};

export const PEDESTALS = [
    { name: 'steel',    x: -5.4, z: -5.0, mat: 'steel',    look: MATERIAL_LOOKS.steel },
    { name: 'sheet',    x: -1.8, z: -5.0, mat: 'sheet_metal', look: MATERIAL_LOOKS.sheet_metal },
    { name: 'glass',    x:  1.8, z: -5.0, mat: 'glass',    look: MATERIAL_LOOKS.glass },
    { name: 'concrete', x:  5.4, z: -5.0, mat: 'concrete', look: MATERIAL_LOOKS.concrete },
];

export function setupLighting(scene) {
    scene.setToneMap({ mode: 'aces', gamma: 2.2 });
    scene.setExposure({ compensation: -0.75 });
    skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.62, rotation: 0.9 });
    scene.setFog({ color: [0.14, 0.17, 0.22], density: 0.0045, start: 45, heightFalloff: 0.02 });

    const sun = scene.createLight({
        type: 'directional',
        direction: [-0.38, -0.72, -0.58],
        color: [1.0, 0.95, 0.87],
        intensity: 3.1,
    });
    sun.castsShadow = true;

    scene.createLight({
        type: 'directional',
        direction: [0.55, -0.35, 0.75],
        color: [0.62, 0.78, 1.0],
        intensity: 0.85,
    });
}

export function createArena(world, scene) {
    const statics = [];
    const addBox = (spec, look) => {
        const entry = addStatic(world, scene, { shape: 'box', ...spec }, look);
        statics.push(entry);
        return entry;
    };

    // Main architectural concrete floor
    addBox(
        { position: [0, -0.5, -4], half: [42, 0.5, 42], material: 'concrete', friction: 0.75 },
        { color: '#2b303a', roughness: 0.92, metallic: 0.04 }
    );

    // Subtle test-stage plinth
    addBox(
        { position: [0, 0.08, -5.0], half: [8.2, 0.08, 3.2], material: 'concrete', friction: 0.7 },
        { color: '#39414f', roughness: 0.85, metallic: 0.08 }
    );

    // 4 material test pedestals
    const pedestalBodies = {};
    for (const p of PEDESTALS) {
        pedestalBodies[p.name] = addBox(
            { position: [p.x, 0.55, p.z], half: [1.35, 0.40, 1.35], material: p.mat, friction: 0.55 },
            p.look
        ).body;
    }

    // Visual reference gong hanging at center [0, 2.2, -5.0] for diffraction & acoustics probing
    const gongFrameL = scene.createMesh({
        mesh: 'cylinder', radius: 0.06, halfHeight: 1.6, segments: 12,
        color: '#475569', metallic: 0.8, roughness: 0.35,
    });
    gongFrameL.x = -0.85; gongFrameL.y = 1.7; gongFrameL.z = -5.0;
    const gongFrameR = scene.createMesh({
        mesh: 'cylinder', radius: 0.06, halfHeight: 1.6, segments: 12,
        color: '#475569', metallic: 0.8, roughness: 0.35,
    });
    gongFrameR.x = 0.85; gongFrameR.y = 1.7; gongFrameR.z = -5.0;
    const gongDisc = scene.createMesh({
        mesh: 'cylinder', radius: 0.62, halfHeight: 0.04, segments: 28,
        color: '#e0b35a', metallic: 0.94, roughness: 0.22,
    });
    gongDisc.x = 0; gongDisc.y = 2.2; gongDisc.z = -5.0;
    gongDisc.quaternion = [0.70710678, 0, 0, 0.70710678];

    // Stepped chute ramp in the background for the 1,500-boulder GPU avalanche
    const ramp = scene.createMesh({
        mesh: 'box', halfW: 9.0, halfH: 0.25, halfD: 7.5,
        color: '#433d37', roughness: 0.92, metallic: 0.05,
    });
    ramp.x = 0; ramp.y = 4.6; ramp.z = -18.5;
    // Pitch down toward viewer (+Z) by ~28 degrees
    ramp.quaternion = [0.2419, 0, 0, 0.9703];

    let envItems = [];
    let envMode = 'open';
    let barrierItem = null;
    let barrierMode = 'off';

    function clearList(list) {
        for (const it of list) {
            if (it.body != null) world.removeBody(it.body);
            if (it.mesh) it.mesh.destroy();
        }
        list.length = 0;
    }

    function setEnvironment(mode) {
        envMode = mode === 'street_canyon' || mode === 'interior' ? mode : 'open';
        clearList(envItems);
        const wallLook = { color: '#4d5564', roughness: 0.88, metallic: 0.06 };
        const addEnv = (spec, look = wallLook) => {
            envItems.push(addStatic(world, scene, { shape: 'box', material: 'concrete', ...spec }, look));
        };

        if (envMode === 'street_canyon') {
            // Parallel high canyon walls at x = ±9.5 m, open sky
            addEnv({ position: [-9.5, 9.0, -4.0], half: [0.55, 9.5, 24.0] }, { color: '#5b5650', roughness: 0.90 });
            addEnv({ position: [ 9.5, 9.0, -4.0], half: [0.55, 9.5, 24.0] }, { color: '#5b5650', roughness: 0.90 });
        } else if (envMode === 'interior') {
            // Enclosed vaulted chamber around both stage and camera (camera sits at [0, 3.2, 6.2])
            addEnv({ position: [-8.8, 3.8, -2.0], half: [0.45, 4.2, 13.5] }, { color: '#4c5463', roughness: 0.86 });
            addEnv({ position: [ 8.8, 3.8, -2.0], half: [0.45, 4.2, 13.5] }, { color: '#4c5463', roughness: 0.86 });
            addEnv({ position: [ 0.0, 3.8, -15.0], half: [9.2, 4.2, 0.45] }, { color: '#464e5c', roughness: 0.86 });
            addEnv({ position: [ 0.0, 3.8,  10.8], half: [9.2, 4.2, 0.45] }, { color: '#464e5c', roughness: 0.86 });
            addEnv({ position: [ 0.0, 7.9, -2.0], half: [9.2, 0.35, 13.5] }, { color: '#39404d', roughness: 0.90 });
        }
        return envMode;
    }

    function setBarrier(mode) {
        barrierMode = mode === 'corner' || mode === 'full' ? mode : 'off';
        if (barrierItem) {
            world.removeBody(barrierItem.body);
            barrierItem.mesh.destroy();
            barrierItem = null;
        }
        if (barrierMode === 'corner') {
            // Left edge sits at x = -1.0 m: blocks all 4 direct rays to [0, 2.2, -5],
            // while leaving a clear Kurze-Anderson bypass around the left corner.
            barrierItem = addStatic(
                world, scene,
                { shape: 'box', position: [3.2, 3.6, 0.4], half: [4.2, 3.6, 0.28], material: 'concrete' },
                { color: '#b4693a', roughness: 0.78, metallic: 0.08 }
            );
        } else if (barrierMode === 'full') {
            // Wide solid wall spanning x in [-4.5, +4.5], y in [0, 7.2] -> deep occlusion, no bypass.
            barrierItem = addStatic(
                world, scene,
                { shape: 'box', position: [0.0, 3.6, 0.4], half: [4.5, 3.6, 0.28], material: 'concrete' },
                { color: '#9f4438', roughness: 0.80, metallic: 0.08 }
            );
        }
        return barrierMode;
    }

    return {
        get environment() { return envMode; },
        get barrier() { return barrierMode; },
        gongPos: [0, 2.2, -5.0],
        pedestalBodies,  // pedestal name -> static body id
        setEnvironment,
        setBarrier,
        destroy() {
            clearList(envItems);
            if (barrierItem) { world.removeBody(barrierItem.body); barrierItem.mesh.destroy(); barrierItem = null; }
            clearList(statics);
            gongFrameL.destroy();
            gongFrameR.destroy();
            gongDisc.destroy();
            ramp.destroy();
        },
    };
}
