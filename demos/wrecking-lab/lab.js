// lab.js — the wrecking lab: one bro.dynamics world, one structure standing in
// it, whatever gets thrown at it, a calibrated 4-hop Vulkan neural structural
// fracture X-Ray preview, and a 48-ray GPU counterfactual Weak-Point Solver.

import { sceneViewport, orbitRotation, localPoint } from "/lib/kit/viewport3d.js";
import { fixedStep } from "/lib/kit/ui.js";
import { addStatic, addBody, applyMoved, pickRay, rod } from "/lib/kit/dynamics3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { BUILDS } from "/app/buildings.js";
import { StructuralFracturePredictor } from "/app/fracture_net.js";
import { NeuralMeshSkin, createMeshSkinModel, defaultMeshSkinModelPath } from "/app/mesh_skin.js";

export const lab = {
    vp: null, scene: null, world: null, structure: null, view: null, skin: null, build: 'tower',
    nodes: new Map(), thrown: [], frames: 0, slow: false, stepMs: 0,
    predictor: null, skinModel: null, skinModelLoaded: false, meshSkinEnabled: true,
    previewEnabled: true, lastPred: null, aimRod: null, aimDot: null,
    weakpointsVisible: false, weakpoints: [], lastSolverMs: 0, weakMarkers: [],
};

/** What can be thrown: a body spec without its place and speed, and its look. */
export const SHOTS = {
    ball: { spec: { shape: 'sphere', radius: 0.5, mass: 400 }, look: { color: '#d8dde2', metallic: 0.9, roughness: 0.3 } },
    wrecker: { spec: { shape: 'sphere', radius: 1.1, mass: 5000 }, look: { color: '#3b3f45', metallic: 0.8, roughness: 0.45 } },
    mech: { spec: { shape: 'box', half: [1.6, 2.4, 1.6], mass: 20000 }, look: { color: '#c7772c', metallic: 0.5, roughness: 0.5 } },
    truck: { spec: { shape: 'box', half: [3, 1.5, 3], mass: 60000 }, look: { color: '#8a2f2a', metallic: 0.4, roughness: 0.6 } },
};

const TINT = {
    footing: [0.22, 0.22, 0.23], column: [0.42, 0.41, 0.38], slab: [0.34, 0.34, 0.35],
    wall: [0.46, 0.34, 0.25], core: [0.3, 0.3, 0.32],
};

function createStressStructureView(scene, structure, colorFn) {
    const cells = structure.cells, n = (cells.length / 12) | 0;
    const rows = new Float32Array(n * 16);
    const baseRgb = new Float32Array(n * 3);
    const half = new Float32Array(n * 3);
    let tinted = false;

    const place = (i, x, y, z, qx, qy, qz, qw) => {
        const r = i * 16, sx = 2 * half[i * 3], sy = 2 * half[i * 3 + 1], sz = 2 * half[i * 3 + 2];
        const xx = qx * qx, yy = qy * qy, zz = qz * qz, xy = qx * qy, xz = qx * qz, yz = qy * qz;
        const wx = qw * qx, wy = qw * qy, wz = qw * qz;
        rows[r] = (1 - 2 * (yy + zz)) * sx; rows[r + 1] = 2 * (xy - wz) * sy; rows[r + 2] = 2 * (xz + wy) * sz; rows[r + 3] = x;
        rows[r + 4] = 2 * (xy + wz) * sx; rows[r + 5] = (1 - 2 * (xx + zz)) * sy; rows[r + 6] = 2 * (yz - wx) * sz; rows[r + 7] = y;
        rows[r + 8] = 2 * (xz - wy) * sx; rows[r + 9] = 2 * (yz + wx) * sy; rows[r + 10] = (1 - 2 * (xx + yy)) * sz; rows[r + 11] = z;
    };
    for (let i = 0; i < n; i++) {
        const c = i * 12;
        half[i * 3] = cells[c + 8]; half[i * 3 + 1] = cells[c + 9]; half[i * 3 + 2] = cells[c + 10];
        place(i, cells[c + 1], cells[c + 2], cells[c + 3], cells[c + 4], cells[c + 5], cells[c + 6], cells[c + 7]);
        const tint = colorFn(cells[c], i);
        baseRgb[i * 3] = tint[0]; baseRgb[i * 3 + 1] = tint[1]; baseRgb[i * 3 + 2] = tint[2];
        rows[i * 16 + 12] = tint[0]; rows[i * 16 + 13] = tint[1]; rows[i * 16 + 14] = tint[2]; rows[i * 16 + 15] = 1;
    }
    const node = scene.createInstancedMesh({
        mesh: bro.mesh.Mesh.box(0.5, 0.5, 0.5), roughness: 0.85, metallic: 0, castsShadow: true,
    });
    node.setInstances(rows);
    return {
        node,
        update(movedArr = null, goneArr = null) {
            const m = movedArr || structure.moved(), gone = goneArr || structure.crushed();
            if (!m.length && !gone.length) return 0;
            for (let i = 0; i < m.length; i += 8) place(m[i], m[i + 1], m[i + 2], m[i + 3], m[i + 4], m[i + 5], m[i + 6], m[i + 7]);
            for (let i = 0; i < gone.length; i++) {
                const r = gone[i] * 16;
                rows[r] = rows[r + 1] = rows[r + 2] = rows[r + 4] = rows[r + 5] = rows[r + 6] = rows[r + 8] = rows[r + 9] = rows[r + 10] = 0;
            }
            node.setInstances(rows);
            return m.length / 8;
        },
        preview(probs, disps) {
            for (let i = 0; i < n; i++) {
                const p = probs[i];
                const d = disps ? disps[i] : 0;
                const intensity = Math.max(p, Math.min(1, d * 0.45));
                const b = i * 3, r = i * 16 + 12;
                if (intensity < 0.08) {
                    rows[r] = baseRgb[b]; rows[r + 1] = baseRgb[b + 1]; rows[r + 2] = baseRgb[b + 2];
                } else {
                    const t = Math.min(1, (intensity - 0.08) / 0.82);
                    const lum = 0.72 + 0.55 * (baseRgb[b] + baseRgb[b + 1] + baseRgb[b + 2]) / 3;
                    let tr, tg, tb;
                    if (t < 0.45) {
                        const u = t / 0.45;
                        tr = 0.88 + 0.08 * u; tg = 0.72 - 0.22 * u; tb = 0.16 - 0.10 * u;
                    } else {
                        const u = (t - 0.45) / 0.55;
                        tr = 0.96 - 0.10 * u; tg = 0.50 * (1 - u) + 0.07 * u; tb = 0.06;
                    }
                    const mix = 0.20 + 0.58 * t;
                    rows[r] = baseRgb[b] * (1 - mix) + tr * lum * mix;
                    rows[r + 1] = baseRgb[b + 1] * (1 - mix) + tg * lum * mix;
                    rows[r + 2] = baseRgb[b + 2] * (1 - mix) + tb * lum * mix;
                }
            }
            tinted = true;
            node.setInstances(rows);
        },
        clearPreview() {
            if (!tinted) return;
            for (let i = 0; i < n; i++) {
                const b = i * 3, r = i * 16 + 12;
                rows[r] = baseRgb[b]; rows[r + 1] = baseRgb[b + 1]; rows[r + 2] = baseRgb[b + 2];
            }
            tinted = false;
            node.setInstances(rows);
        },
        destroy() { node.destroy(); },
    };
}

const listeners = [];
export function onTick(fn) { listeners.push(fn); }
function notifyHud() { for (const fn of listeners) fn(); }

function selectedShot() { const el = document.getElementById('shot'); return (el && el.value) || 'wrecker'; }
function selectedSpeed() { const el = document.getElementById('speed'); return +(el ? el.value : 30); }

function hideAimOverlay() {
    if (lab.aimRod) lab.aimRod.visible = false;
    if (lab.aimDot) lab.aimDot.visible = false;
}

export function setMeshSkinEnabled(on) {
    lab.meshSkinEnabled = !!on;
    if (lab.skin) {
        if (lab.meshSkinEnabled) lab.skin.refresh();
        lab.skin.node.visible = lab.meshSkinEnabled;
    }
    if (lab.view) lab.view.node.visible = !lab.meshSkinEnabled;
}

export function hideWeakpoints() {
    for (const m of lab.weakMarkers) {
        m.core.visible = false;
        m.halo.visible = false;
        m.rayRod.visible = false;
    }
}

export function scanWeakpoints(kind = selectedShot(), speed = selectedSpeed()) {
    if (!lab.predictor || !lab.predictor.loaded || !lab.structure) return null;
    const shot = SHOTS[kind] || SHOTS.wrecker;
    const res = lab.predictor.findOptimalWeakpoints(lab.structure, shot.spec, speed, 3);
    lab.weakpoints = res.weakpoints;
    lab.lastSolverMs = res.solverMs;
    hideWeakpoints();

    if (lab.weakpointsVisible && res.weakpoints.length > 0) {
        for (let k = 0; k < Math.min(3, res.weakpoints.length); k++) {
            const w = res.weakpoints[k];
            const m = lab.weakMarkers[k];
            if (!m) continue;
            const p = w.point;
            m.core.x = p[0]; m.core.y = p[1]; m.core.z = p[2];
            m.core.visible = true;
            m.halo.x = p[0]; m.halo.y = p[1]; m.halo.z = p[2];
            m.halo.visible = true;
            const len = k === 0 ? 15 : 10;
            const start = { x: p[0] - w.dir[0] * len, y: p[1] - w.dir[1] * len, z: p[2] - w.dir[2] * len };
            m.rayRod.set(start, { x: p[0], y: p[1], z: p[2] });
        }
        // Preview #1 weakpoint collapse heatmap + live neural mesh denting on the structure
        const top = res.weakpoints[0];
        const pred = lab.predictor.predictImpact(top.point, top.dir, shot.spec, speed);
        lab.lastPred = pred;
        if (pred && lab.view) lab.view.preview(pred.probs, pred.disps);
        if (pred && lab.skin) lab.skin.applyNeuralPreview(top.point, top.dir, pred.probs, pred.disps, lab.structure);
    }
    notifyHud();
    return res;
}

export function strikeWeakpoint(rank = 0, kind = selectedShot(), speed = selectedSpeed()) {
    if (!lab.weakpoints.length) scanWeakpoints(kind, speed);
    const w = lab.weakpoints[rank];
    if (!w) return null;
    if (lab.view) lab.view.clearPreview();
    if (lab.skin) lab.skin.clearPreview();
    hideAimOverlay();
    hideWeakpoints();
    return throwAt({ origin: w.origin, dir: w.dir }, kind, speed);
}

export function previewAtRay(ray, kind = selectedShot(), speed = selectedSpeed()) {
    if (!lab.previewEnabled || !lab.predictor || !lab.predictor.loaded || !ray) {
        if (lab.view) lab.view.clearPreview();
        if (lab.skin) lab.skin.clearPreview();
        hideAimOverlay();
        lab.lastPred = null;
        notifyHud();
        return null;
    }
    const hit = lab.structure.raycast(ray.origin, ray.dir, 2000);
    if (!hit) {
        lab.view.clearPreview();
        if (lab.skin) lab.skin.clearPreview();
        hideAimOverlay();
        lab.lastPred = null;
        notifyHud();
        return null;
    }
    const shot = SHOTS[kind] || SHOTS.wrecker;
    const res = lab.predictor.predictImpact(hit.point, ray.dir, shot.spec, speed);
    lab.lastPred = res;
    if (res) {
        lab.view.preview(res.probs, res.disps);
        if (lab.skin) lab.skin.applyNeuralPreview(hit.point, ray.dir, res.probs, res.disps, lab.structure);
        const p = hit.point;
        if (lab.aimDot) {
            lab.aimDot.x = p[0]; lab.aimDot.y = p[1]; lab.aimDot.z = p[2];
            lab.aimDot.visible = true;
        }
        if (lab.aimRod) {
            const start = { x: p[0] - ray.dir[0] * 14, y: p[1] - ray.dir[1] * 14, z: p[2] - ray.dir[2] * 14 };
            lab.aimRod.set(start, { x: p[0], y: p[1], z: p[2] });
        }
    }
    notifyHud();
    return res;
}

export function startLab(canvas) {
    const vp = sceneViewport(canvas, {
        orbit: { target: [0, 20, 0], dist: 80, fov: 50, near: 0.5, far: 1500, rot: orbitRotation(0.6, -0.22) },
        controls: { minDist: 6 },
    });
    Object.assign(lab, { vp, scene: vp.scene });
    const scene = vp.scene;
    scene.setToneMap({ mode: 'aces', gamma: 2.2 });
    scene.setExposure({ compensation: -1.0 });
    skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.55, rotation: 1.2 });
    scene.setFog({ color: [0.2, 0.23, 0.29], density: 0.008, start: 90, heightFalloff: 0.02 });
    const sun = scene.createLight({ type: 'directional', direction: [-0.3, -0.55, -0.78], color: [1.0, 0.94, 0.84], intensity: 3.2 });
    sun.castsShadow = true;

    // Pure bro.scene aim & weakpoint reticle indicators (ZERO physics bodies -> bodies === 1).
    lab.aimRod = rod(scene, '#fbbf24', { radius: 0.14, emissive: 1.2 });
    lab.aimRod.visible = false;
    lab.aimDot = scene.createMesh({
        mesh: 'sphere', radius: 0.65, segments: 14, rings: 10,
        color: '#f97316', emissive: 1.6, emissiveColor: '#fb923c', unlit: true,
    });
    lab.aimDot.visible = false;

    lab.weakMarkers = [];
    for (let k = 0; k < 3; k++) {
        const scale = k === 0 ? 1.0 : 0.78;
        const core = scene.createMesh({
            mesh: 'sphere', radius: 0.72 * scale, segments: 14, rings: 10,
            color: '#22d3ee', emissive: 2.2, emissiveColor: '#67e8f9', unlit: true,
        });
        const halo = scene.createMesh({
            mesh: 'cylinder', radius: 1.55 * scale, height: 0.22, segments: 24,
            color: '#06b6d4', emissive: 1.8, emissiveColor: '#22d3ee', unlit: true,
        });
        const rayRod = rod(scene, k === 0 ? '#22d3ee' : '#0891b2', { radius: k === 0 ? 0.18 : 0.12, emissive: 1.6 });
        core.visible = false;
        halo.visible = false;
        rayRod.visible = false;
        lab.weakMarkers.push({ core, halo, rayRod });
    }

    lab.predictor = new StructuralFracturePredictor();
    try {
        lab.predictor.load(`${bro.resolvePath('models').replace(/\\/g, '/')}/fracture_organ.safetensors`);
    } catch (e) {
        console.warn(`[wrecking-lab] fracture model not loaded yet: ${e.message}`);
    }
    lab.skinModel = createMeshSkinModel();
    try {
        lab.skinModel.load(defaultMeshSkinModelPath(), 'mesh_skin');
        lab.skinModelLoaded = true;
    } catch (e) {
        console.warn(`[wrecking-lab] mesh_skin model not loaded yet: ${e.message}`);
    }

    rebuild('tower');
    canvas.addEventListener('mousemove', (e) => {
        if (e.buttons !== 0) return;
        const [lx, ly] = localPoint(canvas, e);
        previewAtRay(pickRay(vp, lx, ly));
    });
    canvas.addEventListener('mouseleave', () => {
        if (!lab.weakpointsVisible) {
            if (lab.view) lab.view.clearPreview();
            if (lab.skin) lab.skin.clearPreview();
        }
        hideAimOverlay();
        lab.lastPred = null;
        notifyHud();
    });
    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        if (lab.view) lab.view.clearPreview();
        if (lab.skin) lab.skin.clearPreview();
        hideAimOverlay();
        hideWeakpoints();
        const [lx, ly] = localPoint(canvas, e);
        throwAt(pickRay(vp, lx, ly), selectedShot(), selectedSpeed());
    });
    const step = fixedStep(1 / 60, 4);
    vp.onFrame((dt) => {
        step(lab.slow ? dt / 4 : dt, tick);
        if (++lab.frames % 10 === 0) notifyHud();
    });
    return lab;
}

export function tick(h) {
    lab.world.step(h, 4);
    lab.stepMs = lab.world.counts.stepMs;
    applyMoved(lab.world, lab.nodes);
    const m = lab.structure.moved();
    const gone = lab.structure.crushed();
    lab.view.update(m, gone);
    if (lab.skin) lab.skin.syncFromDynamics(lab.structure, false, m, gone);
}

export function rebuild(name) {
    const scene = lab.scene;
    if (lab.world) {
        for (const node of lab.nodes.values()) node.destroy();
        lab.nodes.clear();
        if (lab.skin) { lab.skin.destroy(); lab.skin = null; }
        lab.view.destroy();
        lab.ground.destroy();
        lab.world.destroy();
    }
    hideAimOverlay();
    hideWeakpoints();
    lab.build = name || lab.build;
    lab.thrown = [];
    lab.lastPred = null;
    lab.weakpoints = [];
    const world = lab.world = bro.dynamics.createWorld();
    lab.ground = addStatic(world, scene, { shape: 'box', half: [700, 1, 700], position: [0, -1.8, 0] }, { color: '#3a3630', roughness: 0.95 }).mesh;
    const b = BUILDS[lab.build]();
    lab.kinds = b.kinds;
    lab.structure = world.addStructure({ members: b.members, ties: b.ties });
    if (lab.predictor) lab.predictor.analyzeStructure(lab.structure, b);
    lab.view = createStressStructureView(scene, lab.structure, (member, cell) => {
        const t = TINT[b.kinds[member]] || TINT.wall;
        const k = 0.94 + 0.12 * (((cell * 2654435761) >>> 0) / 4294967296);
        return [t[0] * k, t[1] * k, t[2] * k];
    });
    lab.skin = new NeuralMeshSkin(scene, lab.structure, b, lab.skinModel);
    lab.skin.loaded = lab.skinModelLoaded;
    setMeshSkinEnabled(lab.meshSkinEnabled);
    lab.vp.reframe(b.focus, b.dist);
    if (lab.weakpointsVisible) scanWeakpoints();
    notifyHud();
    return lab.structure;
}

export function throwAt(ray, kind, speed) {
    if (!ray) return null;
    const standing = lab.structure.raycast(ray.origin, ray.dir, 2000);
    const body = lab.world.raycast(ray.origin, ray.dir, 2000);
    let standDist = standing ? standing.distance : Infinity;
    if (standing && lab.predictor) {
        const entry = lab.predictor.resolveImpactPoint(standing.point, ray.dir, (SHOTS[kind] || SHOTS.wrecker).spec);
        standDist = Math.hypot(entry[0] - ray.origin[0], entry[1] - ray.origin[1], entry[2] - ray.origin[2]);
    }
    const near = Math.min(standDist, body ? body.distance : Infinity);
    const reach = Math.max(0, (near < Infinity ? near : 60) - 14);
    const from = [ray.origin[0] + ray.dir[0] * reach, ray.origin[1] + ray.dir[1] * reach, ray.origin[2] + ray.dir[2] * reach];
    return launch(kind, from, [ray.dir[0] * speed, ray.dir[1] * speed, ray.dir[2] * speed]);
}

export function launch(kind, position, velocity) {
    const shot = SHOTS[kind] || SHOTS.wrecker;
    const made = addBody(lab.world, lab.scene, { ...shot.spec, position, velocity, friction: 0.6 }, shot.look);
    lab.nodes.set(made.body, made.node);
    lab.thrown.push(made.body);
    return made.body;
}
