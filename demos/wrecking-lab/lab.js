// lab.js — the wrecking lab: one bro.dynamics world, one structure standing in
// it, and whatever gets thrown at it. main.js wires the DOM; tests import this.

import { sceneViewport, orbitRotation, localPoint } from "/lib/kit/viewport3d.js";
import { fixedStep } from "/lib/kit/ui.js";
import { addStatic, addBody, applyMoved, structureView, pickRay } from "/lib/kit/dynamics3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { BUILDS } from "/app/buildings.js";

export const lab = {
    vp: null, scene: null, world: null, structure: null, view: null, build: 'tower',
    nodes: new Map(), thrown: [], frames: 0, slow: false, stepMs: 0,
    table: null, timeline: null, trackedBodies: new Set(), simTick: 0, scrubbing: false,
    ghostNode: null, ghostBuf: null, audioCtx: null,
};

/** What can be thrown: a body spec without its place and speed, and its look. */
export const SHOTS = {
    ball: { spec: { shape: 'sphere', radius: 0.5, mass: 400 }, material: 'steel', look: { color: '#d8dde2', metallic: 0.9, roughness: 0.3 } },
    wrecker: { spec: { shape: 'sphere', radius: 1.1, mass: 5000 }, material: 'steel', look: { color: '#3b3f45', metallic: 0.8, roughness: 0.45 } },
    mech: { spec: { shape: 'box', half: [1.6, 2.4, 1.6], mass: 20000 }, material: 'sheet_metal', look: { color: '#c7772c', metallic: 0.5, roughness: 0.5 } },
    truck: { spec: { shape: 'box', half: [3, 1.5, 3], mass: 60000 }, material: 'concrete', look: { color: '#8a2f2a', metallic: 0.4, roughness: 0.6 } },
};

// Linear albedos: weathered concrete, brick-warm infill walls.
const TINT = {
    footing: [0.22, 0.22, 0.23], column: [0.42, 0.41, 0.38], slab: [0.34, 0.34, 0.35],
    wall: [0.46, 0.34, 0.25], core: [0.3, 0.3, 0.32],
};

const listeners = [];
export function onTick(fn) { listeners.push(fn); }

export function startLab(canvas) {
    const vp = sceneViewport(canvas, {
        orbit: { target: [0, 20, 0], dist: 80, fov: 50, near: 0.5, far: 1500, rot: orbitRotation(0.6, -0.22) },
        controls: { minDist: 6 },
    });
    Object.assign(lab, { vp, scene: vp.scene });
    const scene = vp.scene;
    // An open sky over a cleared site: the panorama lights the shadow side,
    // the haze sets the tower against distance.
    scene.setToneMap({ mode: 'aces', gamma: 2.2 });
    scene.setExposure({ compensation: -1.0 });
    scene.setSSR?.({ enabled: true, maxDistance: 120, steps: 48, thickness: 0.5 });
    skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.55, rotation: 1.2 });
    scene.setFog({ color: [0.2, 0.23, 0.29], density: 0.008, start: 90, heightFalloff: 0.02 });
    const sun = scene.createLight({ type: 'directional', direction: [-0.3, -0.55, -0.78], color: [1.0, 0.94, 0.84], intensity: 3.2 });
    sun.castsShadow = true;

    if (typeof AudioContext !== 'undefined') {
        try { lab.audioCtx = new AudioContext(); } catch (_) { lab.audioCtx = null; }
    }
    bro.audio?.bindScene?.(scene);
    scene.bindAudioListenerToCamera?.(true);

    rebuild('tower');
    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        lab.scrubbing = false;
        if (lab.ghostNode) lab.ghostNode.visible = false;
        const p = localPoint(canvas, e);
        const select = (id, d) => (document.getElementById(id) || {}).value || d;
        throwAt(pickRay(vp, p.x, p.y), select('shot', 'wrecker'), +select('speed', 30));
    });
    const step = fixedStep(1 / 60, 4);
    vp.onFrame((dt) => {
        if (!lab.scrubbing) step(lab.slow ? dt / 4 : dt, tick);
        if (++lab.frames % 10 === 0) for (const fn of listeners) fn();
    });
    return lab;
}

/** One step of the world, and the scene brought up to it. */
export function tick(h) {
    lab.world.step(h, 4);
    lab.stepMs = lab.world.counts.stepMs;
    applyMoved(lab.world, lab.nodes);
    lab.view.update();
    lab.simTick++;
    if (lab.table && lab.timeline && lab.trackedBodies.size > 0 && typeof lab.world.syncToTable === 'function') {
        lab.world.syncToTable(lab.table);
        lab.timeline.commitSnapshot(lab.simTick);
    }
}

/** Time-travels dynamic bodies and the GPU ghost instanced mesh to a recorded Timeline tick. */
export function scrubToTick(targetTick) {
    if (!lab.timeline || lab.timeline.tickCount === 0 || typeof lab.world?.scrubTimeline !== 'function') return 0;
    const t = Math.max(lab.timeline.minTick, Math.min(lab.timeline.maxTick, Math.round(targetTick)));
    const restored = lab.world.scrubTimeline(lab.timeline, t, { wake: true, syncLiveTable: true });
    for (const [bid, node] of lab.nodes.entries()) {
        const p = lab.world.pose(bid);
        if (!p) continue;
        node.x = p[0]; node.y = p[1]; node.z = p[2];
        node.quaternion = [p[3], p[4], p[5], p[6]];
    }
    if (lab.ghostNode && typeof lab.timeline.syncToInstancedMeshAt === 'function') {
        const res = lab.timeline.syncToInstancedMeshAt(t, lab.ghostNode, { buffer: lab.ghostBuf, scale: 0.65 });
        if (res && res.buffer) lab.ghostBuf = res.buffer;
        lab.ghostNode.visible = true;
    }
    return restored;
}

/** Clears the world and stands `name` (a key of BUILDS) in it. */
export function rebuild(name) {
    const scene = lab.scene;
    if (lab.world) {
        bro.audio?.unbindWorld?.(lab.world);
        for (const node of lab.nodes.values()) node.destroy();
        lab.nodes.clear();
        lab.view.destroy();
        lab.ground.destroy();
        if (lab.ghostNode) { lab.ghostNode.destroy(); lab.ghostNode = null; }
        if (lab.ghostBuf?.destroy) { lab.ghostBuf.destroy(); lab.ghostBuf = null; }
        lab.world.destroy();
    }
    lab.build = name || lab.build;
    lab.thrown = [];
    lab.trackedBodies = new Set();
    lab.simTick = 0;
    lab.scrubbing = false;
    const world = lab.world = bro.dynamics.createWorld();
    const ground = addStatic(world, scene, { shape: 'box', half: [700, 1, 700], position: [0, -1.8, 0], material: 'concrete' }, { color: '#3a3630', roughness: 0.95 });
    lab.ground = ground.mesh;
    const b = BUILDS[lab.build]();
    lab.kinds = b.kinds;
    lab.structure = world.addStructure({ members: b.members, ties: b.ties });
    bro.audio?.bindWorld?.(world);
    bro.audio?.setBodyMaterial?.(world, ground.body, 'concrete');
    bro.audio?.setStructureMaterial?.(lab.structure, 'concrete');

    if (bro.table?.create && bro.table?.createTimeline) {
        lab.table = bro.table.create({
            body: 'i32',
            px: 'f32', py: 'f32', pz: 'f32',
            qx: 'f32', qy: 'f32', qz: 'f32', qw: 'f32',
            vx: 'f32', vy: 'f32', vz: 'f32',
            wx: 'f32', wy: 'f32', wz: 'f32',
            r: 'f32', g: 'f32', b: 'f32', a: 'f32',
            awake: 'bool',
        });
        lab.timeline = bro.table.createTimeline(lab.table, { keyframeInterval: 32, maxTicks: 1800 });
        lab.ghostNode = scene.createInstancedMesh({
            mesh: bro.mesh.Mesh.sphere(1, 14, 10),
            color: [1.0, 0.72, 0.25, 0.75],
            roughness: 0.35,
            castsShadow: false,
        });
        lab.ghostNode.visible = false;
    } else {
        lab.table = null;
        lab.timeline = null;
    }

    lab.view = structureView(scene, lab.structure, {
        color(member, cell) {
            const t = TINT[b.kinds[member]] || TINT.wall;
            const k = 0.94 + 0.12 * (((cell * 2654435761) >>> 0) / 4294967296);
            return [t[0] * k, t[1] * k, t[2] * k];
        },
    });
    lab.vp.reframe(b.focus, b.dist);
    return lab.structure;
}

/**
 * Throws a SHOTS body along a ray ({ origin, dir }) at `speed` m/s, from 12 m
 * short of whatever the ray meets (or 40 m out when it meets nothing).
 */
export function throwAt(ray, kind, speed) {
    if (!ray) return null;
    // What stands has no bodies: the structure answers for it, the world for the rest.
    const standing = lab.structure.raycast(ray.origin, ray.dir, 2000);
    const body = lab.world.raycast(ray.origin, ray.dir, 2000);
    const near = Math.min(standing ? standing.distance : Infinity, body ? body.distance : Infinity);
    const reach = Math.max(0, (near < Infinity ? near : 60) - 14);
    const from = [ray.origin[0] + ray.dir[0] * reach, ray.origin[1] + ray.dir[1] * reach, ray.origin[2] + ray.dir[2] * reach];
    return launch(kind, from, [ray.dir[0] * speed, ray.dir[1] * speed, ray.dir[2] * speed]);
}

/** A SHOTS body at `position` with `velocity`. Returns its body. */
export function launch(kind, position, velocity) {
    const shot = SHOTS[kind] || SHOTS.wrecker;
    const made = addBody(lab.world, lab.scene, { ...shot.spec, position, velocity, friction: 0.6, material: shot.material }, shot.look);
    bro.audio?.setBodyMaterial?.(lab.world, made.body, shot.material);
    lab.nodes.set(made.body, made.node);
    lab.thrown.push(made.body);
    if (lab.timeline && !lab.trackedBodies.has(made.body)) {
        lab.trackedBodies.add(made.body);
        lab.timeline.appendRow({
            body: made.body,
            px: position[0], py: position[1], pz: position[2],
            qx: 0, qy: 0, qz: 0, qw: 1,
            vx: velocity[0], vy: velocity[1], vz: velocity[2],
            wx: 0, wy: 0, wz: 0,
            r: 0.95, g: 0.55, b: 0.2, a: 0.85,
            awake: true,
        });
        lab.timeline.commit(lab.simTick);
    }
    return made.body;
}
