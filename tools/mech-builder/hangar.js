// tools/mech-builder/hangar.js — the hangar: the mech at rest on a studio
// floor, a piece placed by clicking a surface (it stands on it, +Y along the
// surface's normal, and mounts on the piece clicked, or on a joint's turning
// half when that is what was clicked), bro.gizmo moving and turning the
// selected piece in what it is mounted on, a person for scale, and overlays:
// the centre of mass over the support polygon, thrust directions, and each
// joint's axis coloured by what drives it.

import { skyEnvironment } from "/lib/kit/sky.js";
import { localPoint } from "/lib/kit/viewport3d.js";
import { createMechVisual, createPlacementGhost } from "/lib/mech/render.js";
import { qMul, qConj, qRot, qFromAxisAngle, qFromTo, qNorm, qMirrorX, poseMul, poseInv } from "/lib/mech/compile.js";
import { hexToLin } from "/lib/mech/materials.js";

const fs = require('fs');
const FLOOR_BK = fs.readFileSync(bro.resolvePath('/app/shaders/hangar_floor.bk'), 'utf8');

const JOINT_COLORS = { leg: '#46e088', steer: '#ffd84d', aim: '#ff5247', idle: '#8a96a8' };
const SNAP_POS = 0.05;
const SNAP_ANG = Math.PI / 12;

/** The frame an instance's children are placed in, in the mech frame at rest. */
function mountFrame(inst) {
    return inst.joint ? inst.restOut : inst.restPose;
}

/** A pose in a twin's mount frame, as its original part stores it. */
const unmirror = (pose) => ({ pos: [-pose.pos[0], pose.pos[1], pose.pos[2]], rot: qMirrorX(pose.rot) });

export function createHangar(vp, callbacks) {
    const scene = vp.scene;
    const hangarRoot = scene.createNode({ name: 'hangar_studio' });

    const keyLight = scene.createLight({ type: 'directional', direction: [-0.48, -0.82, -0.44], color: [1.0, 0.96, 0.90], intensity: 3.1, castsShadow: true });
    const fillLight = scene.createLight({ type: 'directional', direction: [0.72, -0.35, 0.56], color: [0.52, 0.72, 1.0], intensity: 1.25, castsShadow: false });
    const rimLight = scene.createLight({ type: 'directional', direction: [0.15, -0.25, 0.95], color: [1.0, 0.72, 0.48], intensity: 0.95, castsShadow: false });

    const floorNode = scene.createMesh({ mesh: Mesh.plane(65, 65, 2, 2), color: [1, 1, 1], castsShadow: false, receivesShadow: true, name: 'hangar_floor' });
    floorNode.setShader({ module: FLOOR_BK, file: 'shaders/hangar_floor.bk', uniforms: { step: 1.0, bayRadius: 9.0, fadeStart: 16.0, fadeEnd: 52.0 } });
    hangarRoot.add(floorNode);

    // A 1.8 m person for scale.
    const humanNode = scene.createNode({ name: 'scale_human' });
    const hMat = { color: hexToLin('#7a8a9c'), roughness: 0.55, metallic: 0.2, castsShadow: true };
    humanNode.add(scene.createMesh({ mesh: Mesh.capsule(0.18, 0.32, 12, 6), ...hMat, position: [0, 1.15, 0] }));
    humanNode.add(scene.createMesh({ mesh: Mesh.sphere(0.115, 12, 8), ...hMat, position: [0, 1.69, 0] }));
    humanNode.add(scene.createMesh({ mesh: Mesh.capsule(0.08, 0.36, 10, 6), ...hMat, position: [-0.11, 0.44, 0] }));
    humanNode.add(scene.createMesh({ mesh: Mesh.capsule(0.08, 0.36, 10, 6), ...hMat, position: [0.11, 0.44, 0] }));
    humanNode.position = [4.5, 0, -2.5];
    hangarRoot.add(humanNode);

    const overlayRoot = scene.createNode({ name: 'hangar_overlays' });
    hangarRoot.add(overlayRoot);
    const jointRoot = scene.createNode({ name: 'hangar_joints' });
    hangarRoot.add(jointRoot);

    const ghost = createPlacementGhost(scene);

    let active = true;
    let visual = null;
    let compiled = null;
    let selectedPartId = null;
    let gizmoMode = 'translate';
    let gizmoSpace = 'local';
    let snapEnabled = false;
    let mirrorEnabled = true;
    let showOverlays = false;
    let showJoints = false;
    let showHuman = true;
    let turntable = false;
    let placeType = null;
    let placeSpin = 0;
    let placeFlip = false;
    let lastPlaceTarget = null;
    let elapsed = 0;
    let drag = null;   // { partId, frame (world mount frame), twin, pos, rot }

    function applyStudioLighting() {
        scene.setAtmosphere(null);
        skyEnvironment(scene, { hdri: 'kloppenheim_06_puresky', intensity: 0.78, rotation: 2.1 });
        scene.setEnvironment({ background: false });
        scene.setAmbient([0.07, 0.08, 0.10]);
        scene.setToneMap({ mode: 'aces' });
        scene.setExposure({ mode: 'fixed', ev: 0.25 });
        if (scene.setMSAA) scene.setMSAA(4);
        if (scene.setSSAO) scene.setSSAO({ enabled: true, radius: 0.55, intensity: 0.9, bias: 0.02 });
        scene.setBloom({ threshold: 1.5, intensity: 0.26, radius: 0.5, iterations: 4 });
        scene.setFog({ enabled: false });
        keyLight.visible = true;
        fillLight.visible = true;
        rimLight.visible = true;
    }

    function clearChildren(node) {
        for (const ch of (node.children || []).slice()) ch.destroy();
    }

    function glow(mesh, color, emissive, position) {
        return scene.createMesh({ mesh, color, emissive, emissiveColor: color, unlit: true, castsShadow: false, position });
    }

    function rebuildOverlays() {
        clearChildren(overlayRoot);
        clearChildren(jointRoot);
        if (!compiled) return;
        const tel = compiled.telemetry;

        const maxR = Math.max(2.6, Math.hypot(compiled.size[0], compiled.size[2]) * 0.62);
        humanNode.position = [Math.max(3.2, compiled.bounds.max[0] + 1.85), 0, -Math.max(1.0, compiled.bounds.max[2] * 0.28)];
        floorNode.setShaderUniform('bayRadius', Math.max(5.5, maxR + 1.5));

        // Centre of mass, its plumb line, and the support polygon it must stand over.
        const com = tel.com;
        const steady = tel.supportMarginM >= 0;
        const col = steady ? '#3ee08a' : '#ff5544';
        overlayRoot.add(glow(Mesh.sphere(0.24, 14, 10), '#ffaa22', 1.8, com));
        if (com[1] > 0.1) {
            overlayRoot.add(glow(Mesh.cylinder(0.028, com[1] * 0.5, 8), col, 1.4, [com[0], com[1] * 0.5, com[2]]));
            overlayRoot.add(glow(Mesh.torus(0.32, 0.035, 20, 6), col, 1.6, [com[0], 0.04, com[2]]));
        }
        const poly = compiled.support || [];
        for (let i = 0; poly.length >= 2 && i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            const dx = b[0] - a[0], dz = b[1] - a[1];
            const len = Math.hypot(dx, dz);
            if (len < 0.05) continue;
            const bar = glow(Mesh.cylinder(0.03, len * 0.5, 6), col, 1.2, [(a[0] + b[0]) * 0.5, 0.05, (a[1] + b[1]) * 0.5]);
            bar.quaternion = qFromTo([0, 1, 0], [dx / len, 0, dz / len]);
            overlayRoot.add(bar);
        }

        // Thrust: a cone at each thruster along the way it pushes.
        for (const t of compiled.groups.thrusters) {
            const cone = glow(Mesh.cone(0.16, 0.6, 10), '#34d8ff', 1.9, t.restPose.pos);
            cone.quaternion = qFromTo([0, 1, 0], t.thrustDir);
            overlayRoot.add(cone);
        }

        // A ring about each joint's axis at its pivot, coloured by what drives it.
        for (const j of compiled.groups.joints) {
            const f = j.restOut;
            const r = Math.max(0.18, (j.piece.params.r || 0.2) * 1.6);
            const c = JOINT_COLORS[j.role] || JOINT_COLORS.idle;
            const ring = glow(Mesh.torus(r, 0.022, 24, 6), c, 1.6, f.pos);
            ring.quaternion = qFromTo([0, 1, 0], qRot(f.rot, j.joint.axis));
            jointRoot.add(ring);
        }
        syncVisibility();
    }

    function syncVisibility() {
        hangarRoot.visible = active;
        if (visual) visual.root.visible = active;
        overlayRoot.visible = active && showOverlays;
        jointRoot.visible = active && showJoints;
        humanNode.visible = active && showHuman;
        if (!active) ghost.hide();
    }

    function selectedInst() {
        if (!compiled || !selectedPartId) return null;
        return compiled.instById.get(selectedPartId) || null;
    }

    function syncGizmo() {
        if (!globalThis.bro || !bro.gizmo) return;
        const inst = selectedInst();
        if (!active || !inst || !inst.parentKey || placeType) { bro.gizmo.hide(); return; }
        bro.gizmo.setMode(gizmoMode);
        bro.gizmo.setSpace(gizmoSpace);
        bro.gizmo.show();
    }

    /** A world pose in a parent instance's mount frame, as the part stores it. */
    function toPartLocal(parentInst, worldPose) {
        const local = poseMul(poseInv(mountFrame(parentInst)), worldPose);
        return parentInst.twin ? unmirror(local) : local;
    }

    if (globalThis.bro && bro.gizmo) {
        bro.gizmo.configure({ size: 88, alwaysOnTop: true });
        bro.gizmo.attach({
            position: () => selectedInst()?.restPose.pos.slice() ?? [0, 0, 0],
            orientation: () => selectedInst()?.restPose.rot.slice() ?? [0, 0, 0, 1],
            beginDrag: () => {
                const inst = selectedInst();
                const p = inst && callbacks.getPart(inst.partId);
                if (!p || !inst.parentKey) return;
                const parent = compiled.instById.get(inst.parentKey);
                drag = { partId: p.id, frame: mountFrame(parent), twin: parent.twin, pos: p.pos.slice(), rot: p.rot.slice() };
                callbacks.onBeginTransform?.();
            },
            translate: (dx, dy, dz) => {
                if (!drag) return;
                const d = qRot(qConj(drag.frame.rot), [dx, dy, dz]);
                if (drag.twin) d[0] = -d[0];
                drag.pos = [drag.pos[0] + d[0], drag.pos[1] + d[1], drag.pos[2] + d[2]];
                const pos = snapEnabled ? drag.pos.map((v) => Math.round(v / SNAP_POS) * SNAP_POS) : drag.pos.slice();
                callbacks.onTransformPart(drag.partId, { pos });
            },
            rotate: (qx, qy, qz, qw) => {
                if (!drag) return;
                const F = drag.frame.rot;
                let dq = qMul(qConj(F), qMul([qx, qy, qz, qw], F));
                if (drag.twin) dq = qMirrorX(dq);
                drag.rot = qNorm(qMul(dq, drag.rot));
                let rot = drag.rot.slice();
                if (snapEnabled) {
                    const ang = 2 * Math.acos(Math.max(-1, Math.min(1, rot[3])));
                    const s = Math.hypot(rot[0], rot[1], rot[2]);
                    rot = s > 1e-4 ? qFromAxisAngle([rot[0] / s, rot[1] / s, rot[2] / s], Math.round(ang / SNAP_ANG) * SNAP_ANG) : [0, 0, 0, 1];
                }
                callbacks.onTransformPart(drag.partId, { rot });
            },
            scale: () => {},
            endDrag: () => {
                if (drag) callbacks.onEndTransform?.();
                drag = null;
            },
        });
    }

    /**
     * Where a click at (px, py) would place the piece: { parentInst, world
     * {pos, rot} } or null. It stands on the surface hit, +Y along its normal,
     * turned about it by the spin; a joint's base half mounts it on what the
     * joint is mounted on, its turning half on the joint.
     */
    function computePlacement(px, py) {
        if (!compiled || !visual || !placeType) return null;
        const ray = vp.ray(px, py);
        if (!ray) return null;
        const hit = visual.raycastParts(ray.origin, ray.dir, 200);
        if (!hit) return null;
        let parentInst = hit.inst;
        if (parentInst.joint && hit.half === 'base') parentInst = parentInst.parentKey ? compiled.instById.get(parentInst.parentKey) : null;
        if (!parentInst) return null;
        const n = placeFlip ? hit.normal.map((v) => -v) : hit.normal;
        let rot = qFromTo([0, 1, 0], n);
        // Keep the piece's forward (−Z) as near the mech's forward as the surface allows.
        // (−Z projected onto the surface's plane; a surface facing fore or aft keeps qFromTo's turn.)
        const fwd = qRot(rot, [0, 0, -1]);
        const wp = [n[0] * n[2], n[1] * n[2], -1 + n[2] * n[2]];
        const wl = Math.hypot(...wp);
        if (wl > 0.2) {
            const a = [wp[0] / wl, wp[1] / wl, wp[2] / wl];
            const cross = [fwd[1] * a[2] - fwd[2] * a[1], fwd[2] * a[0] - fwd[0] * a[2], fwd[0] * a[1] - fwd[1] * a[0]];
            const ang = Math.atan2(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2], fwd[0] * a[0] + fwd[1] * a[1] + fwd[2] * a[2]);
            rot = qMul(qFromAxisAngle(n, ang), rot);
        }
        rot = qNorm(qMul(rot, qFromAxisAngle([0, 1, 0], placeSpin)));
        let world = { pos: hit.point.slice(), rot };
        if (snapEnabled) {
            const local = poseMul(poseInv(mountFrame(parentInst)), world);
            local.pos = local.pos.map((v) => Math.round(v / SNAP_POS) * SNAP_POS);
            world = poseMul(mountFrame(parentInst), local);
        }
        return { parentInst, world };
    }

    const canvas = vp.canvas;
    const onMove = (e) => {
        if (!active || !placeType) return;
        const [x, y] = localPoint(canvas, e);
        lastPlaceTarget = computePlacement(x, y);
        if (lastPlaceTarget) ghost.update(lastPlaceTarget.world.pos, lastPlaceTarget.world.rot, mirrorEnabled, true, elapsed);
        else ghost.hide();
    };
    const onDown = (e) => {
        if (!active || e.button !== 0) return;
        if (globalThis.bro && bro.gizmo && (bro.gizmo.dragging || bro.gizmo.hovered)) return;
        const [x, y] = localPoint(canvas, e);
        if (placeType) {
            const target = computePlacement(x, y);
            if (target && callbacks.onPlacePart) {
                const local = toPartLocal(target.parentInst, target.world);
                const inMirror = target.parentInst.twin || isInMirroredBranch(target.parentInst);
                callbacks.onPlacePart({
                    type: placeType,
                    parentId: target.parentInst.partId,
                    pos: local.pos,
                    rot: local.rot,
                    mirror: mirrorEnabled && !inMirror && Math.abs(target.world.pos[0]) > 0.08,
                });
            }
            return;
        }
        if (!visual) return;
        const ray = vp.ray(x, y);
        if (!ray) return;
        const hit = visual.raycastParts(ray.origin, ray.dir, 200);
        callbacks.onSelectPart?.(hit ? hit.partId : null);
    };

    /** Whether an instance is inside a mirrored subtree (its own twin made for it). */
    function isInMirroredBranch(inst) {
        for (let k = inst.key; k; ) {
            const i = compiled.instById.get(k);
            if (!i) break;
            if (i.part.mirror) return true;
            k = i.parentKey;
        }
        return false;
    }

    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mousedown', onDown);

    applyStudioLighting();

    return {
        setActive(on) {
            active = !!on;
            if (active) {
                applyStudioLighting();
                if (compiled) this.frameMech(false);
            } else {
                keyLight.visible = false;
                fillLight.visible = false;
                rimLight.visible = false;
                if (globalThis.bro && bro.gizmo) bro.gizmo.hide();
            }
            syncVisibility();
            syncGizmo();
        },

        show(newCompiled, opts = {}) {
            if (visual) { visual.destroy(); visual = null; }
            compiled = newCompiled;
            visual = createMechVisual(scene, compiled, { ao: 22 });
            hangarRoot.add(visual.root);
            visual.setSelected(selectedPartId);
            if (placeType) ghost.setType(placeType, compiled.palette);
            rebuildOverlays();
            if (opts.frame) this.frameMech(true);
            syncVisibility();
            syncGizmo();
        },

        frameMech(resetAngle = true, viewPreset = 'hero') {
            if (!compiled) return;
            const b = compiled.bounds;
            const center = [(b.min[0] + b.max[0]) * 0.5, Math.max(0.8, (b.min[1] + b.max[1]) * 0.48), (b.min[2] + b.max[2]) * 0.5];
            const radius = Math.max(2.4, Math.hypot(compiled.size[0], compiled.size[1], compiled.size[2]) * 0.55);
            const dist = radius * 2.15;
            if (resetAngle) {
                // −Z is forward: yaw π looks at its front.
                const angles = {
                    hero: { yaw: 2.52, pitch: -0.22 },
                    front: { yaw: Math.PI, pitch: -0.10 },
                    side: { yaw: Math.PI * 0.5, pitch: -0.08 },
                    top: { yaw: Math.PI, pitch: -1.38 },
                    rear: { yaw: 0.48, pitch: -0.24 },
                }[viewPreset] || { yaw: 2.52, pitch: -0.22 };
                vp.reframe(center, dist, angles);
            } else {
                vp.reframe(center, Math.max(vp.cam.dist * 0.5, Math.min(dist * 1.4, dist)));
            }
        },

        setSelected(partId) {
            selectedPartId = partId || null;
            if (visual) visual.setSelected(selectedPartId);
            syncGizmo();
        },

        setGizmoMode(m) { gizmoMode = m; syncGizmo(); },
        setGizmoSpace(s) { gizmoSpace = s; syncGizmo(); },
        setSnap(v) { snapEnabled = !!v; },
        setMirror(v) { mirrorEnabled = !!v; },
        setOverlays(v) { showOverlays = !!v; syncVisibility(); },
        setJoints(v) { showJoints = !!v; syncVisibility(); },
        setHuman(v) { showHuman = !!v; syncVisibility(); },
        setTurntable(v) { turntable = !!v; },

        setPlaceType(type) {
            placeType = type || null;
            placeSpin = 0;
            placeFlip = false;
            lastPlaceTarget = null;
            if (placeType && compiled) ghost.setType(placeType, compiled.palette);
            else ghost.hide();
            syncVisibility();
            syncGizmo();
        },

        spinPlacement(deltaRad) {
            placeSpin += deltaRad;
            if (lastPlaceTarget) {
                lastPlaceTarget.world.rot = qNorm(qMul(lastPlaceTarget.world.rot, qFromAxisAngle([0, 1, 0], deltaRad)));
                ghost.update(lastPlaceTarget.world.pos, lastPlaceTarget.world.rot, mirrorEnabled, true, elapsed);
            }
        },

        flipPlacement() { placeFlip = !placeFlip; },

        /** The placement a click at canvas point (x, y) would make (for automation). */
        placementAt(x, y) { return computePlacement(x, y); },

        get placeType() { return placeType; },
        get visual() { return visual; },

        tick(dt) {
            if (!active) return;
            elapsed += dt;
            if (visual) visual.setTime(elapsed);
            if (turntable && vp.cam && !vp.controls?.dragging) {
                vp.cam.rot = qNorm(qMul(qFromAxisAngle([0, 1, 0], dt * 0.24), vp.cam.rot));
            }
            if (placeType && lastPlaceTarget) ghost.update(lastPlaceTarget.world.pos, lastPlaceTarget.world.rot, mirrorEnabled, true, elapsed);
        },

        destroy() {
            canvas.removeEventListener('mousemove', onMove);
            canvas.removeEventListener('mousedown', onDown);
            if (visual) visual.destroy();
            ghost.destroy();
            hangarRoot.destroy();
            keyLight.destroy(); fillLight.destroy(); rimLight.destroy();
        },
    };
}
