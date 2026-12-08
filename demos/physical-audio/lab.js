// lab.js — Physical Audio Foundry controller: 3D Vulkan scene + Box3D world +
// fracturable masonry/glass walls + GPU 1,500-boulder avalanche + WorldAcoustics
// + deterministic capture/replay & bro.ear spectrogram analyzer.

import { sceneViewport, orbitRotation, localPoint, Camera } from "/lib/kit/viewport3d.js";
import { fixedStep } from "/lib/kit/ui.js";
import { addBody, applyMoved, structureView, pickRay } from "/lib/kit/dynamics3d.js";
import { setupLighting, createArena, MATERIAL_LOOKS, PEDESTALS } from "/app/arena.js";
import { createGpuAvalanche } from "/app/gpu_avalanche.js";

export const lab = {
    ctx: null, vp: null, scene: null, world: null,
    arena: null, avalanche: null,
    nodes: new Map(), dynamicIds: [],
    wall: null, wallView: null, wallMaterial: 'concrete',
    gongEmitter: null,
    lastReplay: null, lastEar: null,
    frames: 0,
};

const listeners = [];
export function onTick(fn) { listeners.push(fn); }

// Called after every physics step with the step's length.
const stepListeners = [];
export function onStep(fn) { stepListeners.push(fn); }

const prevCamPos = [0, 3.2, 6.2];

function syncListener(cam, dt) {
    const view = Camera.orbitViewOpts(cam);
    const p = view.position;
    const t = view.target;
    let fx = t[0] - p[0], fy = t[1] - p[1], fz = t[2] - p[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    const invDt = dt > 1e-4 ? 1 / dt : 0;
    const vel = [
        (p[0] - prevCamPos[0]) * invDt,
        (p[1] - prevCamPos[1]) * invDt,
        (p[2] - prevCamPos[2]) * invDt,
    ];
    prevCamPos[0] = p[0]; prevCamPos[1] = p[1]; prevCamPos[2] = p[2];
    bro.audio.setListener(p, [fx, fy, fz], view.up, vel);
}

export function startLab(canvasOrSelector) {
    const canvas = typeof canvasOrSelector === 'string'
        ? document.querySelector(canvasOrSelector)
        : canvasOrSelector;
    const ctx = new AudioContext();
    ctx.masterGain = 0.85;
    lab.ctx = ctx;

    const vp = sceneViewport(canvas, {
        orbit: {
            target: [0, 2.0, -5.0],
            dist: 11.4,
            fov: 50,
            near: 0.2,
            far: 400,
            rot: orbitRotation(0.0, -0.10),
        },
        controls: { minDist: 2.5, maxDist: 45 },
    });
    lab.vp = vp;
    lab.scene = vp.scene;

    setupLighting(vp.scene);
    bro.audio.setSpatialMode('hrtf');
    bro.audio.setBudget({
        maxVoices: 32,
        maxClusters: 10,
        clusterCellSize: 10,
        clusterDistance: 18,
    });
    bro.audio.setAcoustics({
        enabled: true,
        rayBudget: 160,
        reflectionGain: 1.0,
        reverbGain: 1.0,
        maxReflectionDistance: 45,
    });

    initWorld();
    lab.avalanche = createGpuAvalanche(vp.scene);

    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        const pt = localPoint(canvas, e);
        const sel = document.getElementById('striker-mat');
        const mat = (sel && sel.value) || 'steel';
        throwStriker(pickRay(vp, pt.x, pt.y), mat, 22);
    });

    const stepper = fixedStep(1 / 60, 4);
    syncListener(vp.cam, 0);
    vp.onFrame((dt) => {
        syncListener(vp.cam, dt);
        stepper(dt, tickPhysics);
        if (lab.captureCountdown > 0 && --lab.captureCountdown === 0) {
            const cb = lab.onCaptureDone;
            lab.onCaptureDone = null;
            const res = finishCaptureAndAnalyze(lab.captureOpts);
            if (cb) cb(res);
        }
        if (++lab.frames % 6 === 0) {
            for (const fn of listeners) fn();
        }
    });
    return lab;
}

function initWorld() {
    if (lab.gongEmitter) { lab.gongEmitter.destroy(); lab.gongEmitter = null; }
    clearDynamics();
    destroyWall();
    if (lab.arena) { lab.arena.destroy(); lab.arena = null; }
    if (lab.world) {
        bro.audio.unbindWorld(lab.world);
        lab.world.destroy();
        lab.world = null;
    }

    const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
    world.hitSpeed = 0.22;
    lab.world = world;

    lab.arena = createArena(world, lab.scene);
    bro.audio.bindScene(lab.scene);
    bro.audio.bindWorld(world);

    // Reference gong emitter centered at [0, 2.2, -5.0] for interactive acoustics / diffraction
    lab.gongEmitter = bro.audio.createEmitter({
        material: 'steel',
        size: 1.4,
        shape: 'slab',
        position: lab.arena.gongPos,
    });

    buildWall('concrete');
}

export function tickPhysics(h) {
    if (!lab.world) return;
    lab.world.step(h, 4);
    for (const fn of stepListeners) fn(h);
    applyMoved(lab.world, lab.nodes);
    if (lab.wallView) lab.wallView.update();
    if (lab.avalanche) lab.avalanche.step(h);
}

function clearDynamics() {
    for (const id of lab.dynamicIds) {
        if (lab.world) lab.world.removeBody(id);
        const node = lab.nodes.get(id);
        if (node) node.destroy();
        lab.nodes.delete(id);
    }
    lab.dynamicIds = [];
}

function spawnDynamic(spec, look) {
    // Keep dynamic body count tidy so long interactive sessions stay crisp
    while (lab.dynamicIds.length >= 42) {
        const old = lab.dynamicIds.shift();
        lab.world.removeBody(old);
        const n = lab.nodes.get(old);
        if (n) n.destroy();
        lab.nodes.delete(old);
    }
    const made = addBody(lab.world, lab.scene, spec, look);
    lab.nodes.set(made.body, made.node);
    lab.dynamicIds.push(made.body);
    return made.body;
}

export function dropMaterial(material, opts = {}) {
    const m = material || 'steel';
    const look = MATERIAL_LOOKS[m] || MATERIAL_LOOKS.concrete;
    const ped = PEDESTALS.find((p) => p.mat === m) || PEDESTALS[3];
    const jitterX = opts.exact ? 0 : (Math.random() - 0.5) * 0.4;
    const pos = opts.position || [ped.x + jitterX, opts.height || 3.4, ped.z];

    if (m === 'sheet_metal') {
        return spawnDynamic({
            shape: 'box', half: [0.85, 0.035, 0.65], mass: 6.0,
            position: pos, restitution: 0.25, friction: 0.5, material: 'sheet_metal',
        }, look);
    }
    if (m === 'glass') {
        return spawnDynamic({
            shape: 'box', half: [0.55, 0.04, 0.55], mass: 3.2,
            position: pos, restitution: 0.15, friction: 0.4, material: 'glass',
        }, look);
    }
    if (m === 'wood') {
        return spawnDynamic({
            shape: 'box', half: [0.65, 0.14, 0.18], mass: 4.5,
            position: pos, restitution: 0.22, friction: 0.65, material: 'wood',
        }, look);
    }
    if (m === 'steel') {
        return spawnDynamic({
            shape: 'box', half: [0.55, 0.07, 0.45], mass: 12.0,
            position: pos, restitution: 0.28, friction: 0.45, material: 'steel',
        }, look);
    }
    if (m === 'stone') {
        return spawnDynamic({
            shape: 'sphere', radius: 0.34, mass: 14.0,
            position: pos, restitution: 0.14, friction: 0.72, material: 'stone',
        }, look);
    }
    return spawnDynamic({
        shape: 'box', half: [0.36, 0.36, 0.36], mass: 22.0,
        position: pos, restitution: 0.12, friction: 0.75, material: m,
    }, look);
}

export function throwStriker(ray, material = 'steel', speed = 22) {
    if (!ray) return null;
    const mat = material || 'steel';
    const mass = mat === 'plastic' ? 1.4 : (mat === 'wood' ? 3.5 : (mat === 'steel' ? 18 : 12));
    const from = [
        ray.origin[0] + ray.dir[0] * 1.4,
        ray.origin[1] + ray.dir[1] * 1.4,
        ray.origin[2] + ray.dir[2] * 1.4,
    ];
    const vel = [ray.dir[0] * speed, ray.dir[1] * speed, ray.dir[2] * speed];
    return spawnDynamic({
        shape: 'sphere', radius: 0.24, mass, position: from, velocity: vel,
        restitution: mat === 'plastic' ? 0.45 : 0.22, friction: 0.55, material: mat,
    }, MATERIAL_LOOKS[mat] || MATERIAL_LOOKS.steel);
}

function destroyWall() {
    if (lab.wallView) { lab.wallView.destroy(); lab.wallView = null; }
    if (lab.wall && lab.world) {
        try { lab.wall.destroy(); } catch (_) {}
        lab.wall = null;
    }
}

export function buildWall(material = 'concrete') {
    destroyWall();
    lab.wallMaterial = material;
    const members = [], ties = [];
    const cols = 5, rows = 4;
    const bw = 1.25, bh = 0.85, bd = material === 'glass' ? 0.12 : 0.32;
    const baseZ = -10.2;
    const foot = members.push({
        center: [0, 0.12, baseZ], half: [cols * bw * 0.52, 0.12, 0.5], anchored: true, give: 0.4,
    }) - 1;

    const give = material === 'glass' ? 0.04 : 0.18;
    const crush = material === 'glass' ? 2e5 : 2e6;
    const grid = [];
    for (let r = 0; r < rows; r++) {
        grid[r] = [];
        for (let c = 0; c < cols; c++) {
            const x = (c - (cols - 1) * 0.5) * bw;
            const y = 0.24 + (r + 0.5) * bh;
            const id = members.push({
                center: [x, y, baseZ], half: [bw * 0.48, bh * 0.48, bd * 0.5], give, crush,
            }) - 1;
            grid[r][c] = id;
            if (r === 0) ties.push([foot, id]);
            else ties.push([grid[r - 1][c], id]);
            if (c > 0) ties.push([grid[r][c - 1], id]);
        }
    }

    lab.wall = lab.world.addStructure({ members, ties });
    bro.audio.setStructureMaterial(lab.wall, material);

    const isGlass = material === 'glass';
    lab.wallView = structureView(lab.scene, lab.wall, {
        roughness: isGlass ? 0.08 : 0.88,
        metallic: isGlass ? 0.15 : 0.04,
        color(_member, cell) {
            const k = 0.92 + 0.14 * (((cell * 2654435761) >>> 0) / 4294967296);
            return isGlass ? [0.45 * k, 0.80 * k, 0.96 * k] : [0.56 * k, 0.48 * k, 0.42 * k];
        },
    });
    return lab.wall;
}

export function smashWall() {
    if (!lab.wall) buildWall(lab.wallMaterial);
    return spawnDynamic({
        shape: 'sphere', radius: 0.65, mass: 2600,
        position: [0.0, 2.2, -3.0],
        velocity: [0.0, 0.4, -26.0],
        restitution: 0.18, friction: 0.6, material: 'steel',
    }, { color: '#374151', metallic: 0.9, roughness: 0.35 });
}

export function ringBeacon(magnitude = 1.0) {
    if (lab.gongEmitter) lab.gongEmitter.excite('impact', magnitude);
}

export function setEnvironment(mode) {
    return lab.arena ? lab.arena.setEnvironment(mode) : 'open';
}

export function setBarrier(mode) {
    return lab.arena ? lab.arena.setBarrier(mode) : 'off';
}

export function setSpatialMode(mode) {
    bro.audio.setSpatialMode(mode);
    return bro.audio.getSpatialMode();
}

export function triggerAvalanche() {
    return lab.avalanche ? lab.avalanche.trigger() : false;
}

export function resetArena() {
    if (lab.avalanche) lab.avalanche.clear();
    const env = lab.arena ? lab.arena.environment : 'open';
    const bar = lab.arena ? lab.arena.barrier : 'off';
    initWorld();
    setEnvironment(env);
    setBarrier(bar);
}

export function beginCapture(opts = {}, onDone = null) {
    bro.audio.startCapture();
    lab.captureOpts = opts;
    lab.captureCountdown = opts.frames || 0;
    lab.onCaptureDone = onDone;
}

export function finishCaptureAndAnalyze(opts = {}) {
    const duration = opts.duration || 1.2;
    const label = opts.label || 'replay';
    const cap = bro.audio.stopCapture();
    const clip = bro.audio.renderReplay(cap, { duration, sampleRate: 48000 });
    const meas = clip ? bro.ear.measure(clip) : null;
    lab.lastReplay = clip;
    lab.lastEar = meas;

    let specImg = null;
    const specCanvas = document.getElementById('spec');
    if (clip && specCanvas) {
        specImg = bro.ear.spectrogram(clip, {
            width: 240,
            height: 112,
            scale: 'log',
            fontScale: 1,
            labels: [label],
        });
        if (specImg && specImg.data) {
            specCanvas.width = specImg.width;
            specCanvas.height = specImg.height;
            const c2d = specCanvas.getContext('2d');
            if (c2d) {
                c2d.putImageData(new ImageData(specImg.data, specImg.width, specImg.height), 0, 0);
            }
        }
    }
    return { cap, clip, meas, specImg };
}
