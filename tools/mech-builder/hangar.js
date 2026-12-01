// tools/mech-builder/hangar.js — 3D Hangar Studio viewport, bro.gizmo manipulation,
// surface-normal + magnetic-socket placement ghost, human scale reference, and CoM/CoT/socket overlays.

import { skyEnvironment } from "/lib/kit/sky.js";
import { localPoint, orbitRotation } from "/lib/kit/viewport3d.js";
import { createMechVisual, createPlacementGhost } from "/lib/mech/render.js";
import { qMul, qConj, qRot, qFromAxisAngle, qFromTo, qNorm } from "/lib/mech/compile.js";
import { getPartDef } from "/lib/mech/catalog.js";

const fs = require('fs');
const FLOOR_BK = fs.readFileSync(bro.resolvePath('/app/shaders/hangar_floor.bk'), 'utf8');

const SOCKET_COLORS = {
    struct: '#6ec8ff',
    loco: '#46e088',
    turret: '#ffb03a',
    weapon: '#ff5247',
    prop: '#a878ff',
    joint: '#ffd84d',
};

export function createHangar(vp, callbacks) {
    const scene = vp.scene;
    const hangarRoot = scene.createNode({ name: 'hangar_studio' });

    // Lights belonging to the studio (toggled off when entering Proving Ground)
    const keyLight = scene.createLight({
        type: 'directional', direction: [-0.48, -0.82, -0.44],
        color: [1.0, 0.96, 0.90], intensity: 3.1, castsShadow: true,
    });
    const fillLight = scene.createLight({
        type: 'directional', direction: [0.72, -0.35, 0.56],
        color: [0.52, 0.72, 1.0], intensity: 1.25, castsShadow: false,
    });
    const rimLight = scene.createLight({
        type: 'directional', direction: [0.15, -0.25, 0.95],
        color: [1.0, 0.72, 0.48], intensity: 0.95, castsShadow: false,
    });

    // Precision engineering hangar deck floor
    const floorNode = scene.createMesh({
        mesh: Mesh.plane(65, 65, 2, 2),
        color: [1, 1, 1],
        castsShadow: false,
        receivesShadow: true,
        name: 'hangar_floor',
    });
    floorNode.setShader({
        module: FLOOR_BK,
        file: 'shaders/hangar_floor.bk',
        uniforms: { step: 1.0, bayRadius: 9.0, fadeStart: 16.0, fadeEnd: 52.0 },
    });
    hangarRoot.add(floorNode);

    // 1.8 m human silhouette scale reference standing at the bay edge
    const humanNode = scene.createNode({ name: 'scale_human' });
    const hMat = { color: '#7a8a9c', roughness: 0.55, metallic: 0.2, castsShadow: true };
    const hTorso = scene.createMesh({ mesh: Mesh.capsule(0.18, 0.32, 12, 6), ...hMat, position: [0, 1.15, 0] });
    const hHead = scene.createMesh({ mesh: Mesh.sphere(0.115, 12, 8), ...hMat, position: [0, 1.69, 0] });
    const hLegL = scene.createMesh({ mesh: Mesh.capsule(0.08, 0.36, 10, 6), ...hMat, position: [-0.11, 0.44, 0] });
    const hLegR = scene.createMesh({ mesh: Mesh.capsule(0.08, 0.36, 10, 6), ...hMat, position: [0.11, 0.44, 0] });
    humanNode.add(hTorso); humanNode.add(hHead); humanNode.add(hLegL); humanNode.add(hLegR);
    humanNode.position = [4.5, 0, -2.5];
    hangarRoot.add(humanNode);

    // Engineering overlay group (CoM sphere + plumb line + support poly + CoT arrow + sockets)
    const overlayRoot = scene.createNode({ name: 'hangar_overlays' });
    hangarRoot.add(overlayRoot);
    const socketRoot = scene.createNode({ name: 'hangar_sockets' });
    hangarRoot.add(socketRoot);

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
    let showSockets = false;
    let showHuman = true;
    let turntable = false;
    let placeType = null;
    let placeSpin = 0;
    let placeFlip = false;
    let lastPlaceTarget = null;
    let elapsed = 0;

    // Coalesced gizmo drag accumulator
    let dragStartPart = null;
    let dragAccumPos = null;
    let dragAccumRot = null;
    let dragAccumScale = null;

    function applyStudioLighting() {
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

    function rebuildOverlays() {
        clearChildren(overlayRoot);
        clearChildren(socketRoot);
        if (!compiled) return;
        const tel = compiled.telemetry;

        // Place scale human cleanly beside the mech's right side with safe wing/leg clearance
        const maxR = Math.max(2.6, Math.hypot(compiled.size[0], compiled.size[2]) * 0.62);
        humanNode.position = [Math.max(3.2, compiled.bounds.max[0] + 1.85), 0, -Math.max(1.0, compiled.bounds.max[2] * 0.28)];
        floorNode.setShaderUniform('bayRadius', Math.max(5.5, maxR + 1.5));

        // 1. Center of Mass sphere + vertical plumb line + ground footprint support polygon
        const com = tel.com;
        const comSphere = scene.createMesh({
            mesh: Mesh.sphere(0.24, 14, 10),
            color: '#ffaa22', emissive: 1.8, emissiveColor: '#ff9514',
            unlit: true, castsShadow: false, position: com,
        });
        overlayRoot.add(comSphere);

        if (com[1] > 0.1) {
            const plumb = scene.createMesh({
                mesh: Mesh.cylinder(0.028, com[1] * 0.5, 8),
                color: tel.stabilityMarginM >= 0 ? '#3ee08a' : '#ff5544',
                emissive: 1.4, unlit: true, castsShadow: false,
                position: [com[0], com[1] * 0.5, com[2]],
            });
            overlayRoot.add(plumb);
            const dropDot = scene.createMesh({
                mesh: Mesh.torus(0.32, 0.035, 20, 6),
                color: tel.stabilityMarginM >= 0 ? '#3ee08a' : '#ff5544',
                emissive: 1.6, unlit: true, castsShadow: false,
                position: [com[0], 0.04, com[2]],
            });
            overlayRoot.add(dropDot);
        }

        // Ground support polygon edges
        const poly = tel.supportPoly || [];
        if (poly.length >= 2) {
            const pCol = tel.stabilityMarginM >= 0 ? '#32cc78' : '#ff4d40';
            for (let i = 0; i < poly.length; i++) {
                const a = poly[i], b = poly[(i + 1) % poly.length];
                const dx = b[0] - a[0], dz = b[1] - a[1];
                const len = Math.hypot(dx, dz);
                if (len < 0.05) continue;
                const bar = scene.createMesh({
                    mesh: Mesh.cylinder(0.03, len * 0.5, 6),
                    color: pCol, emissive: 1.2, unlit: true, castsShadow: false,
                    position: [(a[0] + b[0]) * 0.5, 0.05, (a[1] + b[1]) * 0.5],
                });
                bar.quaternion = qFromTo([0, 1, 0], [dx / len, 0, dz / len]);
                overlayRoot.add(bar);
            }
        }

        // Center of Thrust indicator (cyan arrow) if mech has thrusters
        if (tel.thrusterCount > 0) {
            const cot = tel.cot;
            const cotNode = scene.createMesh({
                mesh: Mesh.cone(0.18, 0.72, 10),
                color: '#34d8ff', emissive: 1.9, emissiveColor: '#22ccff',
                unlit: true, castsShadow: false,
                position: [cot[0], cot[1] + 0.15, cot[2]],
            });
            overlayRoot.add(cotNode);
        }

        // 2. Magnetic socket rings on every compiled instance
        const ringGeom = scene.createGeometry(Mesh.torus(0.16, 0.024, 16, 6));
        for (const inst of compiled.instances) {
            for (const s of inst.spec.sockets || []) {
                const sOff = qRot(inst.worldRot, [s.pos[0] * inst.scale[0], s.pos[1] * inst.scale[1], s.pos[2] * inst.scale[2]]);
                const wPos = [inst.placedPos[0] + sOff[0], inst.placedPos[1] + sOff[1], inst.placedPos[2] + sOff[2]];
                const wNrm = qRot(inst.worldRot, s.normal);
                const col = SOCKET_COLORS[s.kind] || '#6ec8ff';
                const rNode = scene.createMesh({
                    geometry: ringGeom, color: col, emissive: 1.6, emissiveColor: col,
                    unlit: true, castsShadow: false,
                    position: wPos,
                });
                rNode.quaternion = qFromTo([0, 1, 0], wNrm);
                socketRoot.add(rNode);
            }
        }
        syncVisibility();
    }

    function syncVisibility() {
        hangarRoot.visible = active;
        if (visual) visual.root.visible = active;
        overlayRoot.visible = active && showOverlays;
        socketRoot.visible = active && (showSockets || !!placeType);
        humanNode.visible = active && showHuman;
        if (!active) ghost.hide();
    }

    function selectedInst() {
        if (!compiled || !selectedPartId) return null;
        return compiled.instById.get(selectedPartId) || compiled.instances.find((i) => i.partId === selectedPartId) || null;
    }

    function syncGizmo() {
        if (!globalThis.bro || !bro.gizmo) return;
        const inst = selectedInst();
        if (!active || !inst || placeType) {
            bro.gizmo.hide();
            return;
        }
        bro.gizmo.setMode(gizmoMode);
        bro.gizmo.setSpace(gizmoSpace);
        bro.gizmo.show();
    }

    // Attach bro.gizmo callbacks once
    if (globalThis.bro && bro.gizmo) {
        bro.gizmo.configure({ size: 88, alwaysOnTop: true });
        bro.gizmo.attach({
            position: () => {
                const inst = selectedInst();
                return inst ? inst.placedPos.slice() : [0, 0, 0];
            },
            orientation: () => {
                const inst = selectedInst();
                return inst ? inst.worldRot.slice() : [0, 0, 0, 1];
            },
            beginDrag: () => {
                const inst = selectedInst();
                if (!inst || !callbacks.getPart) return;
                const p = callbacks.getPart(inst.partId);
                if (!p) return;
                dragStartPart = {
                    partId: p.id,
                    parentInst: inst.parentInstanceId ? compiled.instById.get(inst.parentInstanceId) : null,
                    pos: p.pos.slice(),
                    rot: p.rot.slice(),
                    scale: (p.scale || [1, 1, 1]).slice(),
                };
                dragAccumPos = p.pos.slice();
                dragAccumRot = p.rot.slice();
                dragAccumScale = (p.scale || [1, 1, 1]).slice();
                if (callbacks.onBeginTransform) callbacks.onBeginTransform();
            },
            translate: (dx, dy, dz) => {
                if (!dragStartPart) return;
                const pInst = dragStartPart.parentInst;
                const dLocal = pInst ? qRot(qConj(pInst.worldRot), [dx, dy, dz]) : [dx, dy, dz];
                const pSc = pInst ? pInst.scale : [1, 1, 1];
                dragAccumPos = [
                    dragAccumPos[0] + dLocal[0] / pSc[0],
                    dragAccumPos[1] + dLocal[1] / pSc[1],
                    dragAccumPos[2] + dLocal[2] / pSc[2],
                ];
                const snapped = snapEnabled
                    ? dragAccumPos.map((v) => Math.round(v / 0.15) * 0.15)
                    : dragAccumPos.slice();
                callbacks.onTransformPart(dragStartPart.partId, { pos: snapped });
            },
            rotate: (qx, qy, qz, qw) => {
                if (!dragStartPart) return;
                const pInst = dragStartPart.parentInst;
                let dq = [qx, qy, qz, qw];
                if (pInst) dq = qMul(qConj(pInst.worldRot), qMul(dq, pInst.worldRot));
                dragAccumRot = qNorm(qMul(dq, dragAccumRot));
                if (snapEnabled) {
                    // Quantize rotation angle around current axis to 15-degree engineering steps
                    const ang = 2 * Math.acos(Math.max(-1, Math.min(1, dragAccumRot[3])));
                    const s = Math.hypot(dragAccumRot[0], dragAccumRot[1], dragAccumRot[2]);
                    const step = Math.PI / 12;
                    const qAng = Math.round(ang / step) * step;
                    const snappedQ = s > 1e-4
                        ? qFromAxisAngle([dragAccumRot[0] / s, dragAccumRot[1] / s, dragAccumRot[2] / s], qAng)
                        : [0, 0, 0, 1];
                    callbacks.onTransformPart(dragStartPart.partId, { rot: snappedQ });
                } else {
                    callbacks.onTransformPart(dragStartPart.partId, { rot: dragAccumRot.slice() });
                }
            },
            scale: (sx, sy, sz) => {
                if (!dragStartPart) return;
                dragAccumScale = [
                    Math.max(0.3, Math.min(3.0, dragAccumScale[0] * sx)),
                    Math.max(0.3, Math.min(3.0, dragAccumScale[1] * sy)),
                    Math.max(0.3, Math.min(3.0, dragAccumScale[2] * sz)),
                ];
                callbacks.onTransformPart(dragStartPart.partId, { scale: dragAccumScale.slice() });
            },
            endDrag: () => {
                if (dragStartPart && callbacks.onEndTransform) callbacks.onEndTransform();
                dragStartPart = null;
            },
        });
    }

    /** Compute world placement pose (snapping to nearest magnetic socket OR surface triangle normal). */
    function computePlacement(px, py) {
        if (!compiled || !visual || !placeType) return null;
        const ray = vp.ray(px, py);
        if (!ray) return null;
        const hit = visual.raycastParts(ray.origin, ray.dir, 200);
        if (!hit) {
            // Fallback: intersect horizontal y=1.5 plane if hovering empty space
            if (Math.abs(ray.dir[1]) < 1e-4) return null;
            const t = (1.5 - ray.origin[1]) / ray.dir[1];
            if (t <= 0 || t > 120) return null;
            const pt = [ray.origin[0] + ray.dir[0] * t, 1.5, ray.origin[2] + ray.dir[2] * t];
            const r = qFromAxisAngle([0, 1, 0], placeSpin);
            return { parentInst: compiled.instances[0] || null, worldPos: pt, worldRot: r, snappedSocket: null };
        }

        const inst = hit.inst;
        let worldPos = hit.point.slice();
        let normal = hit.normal.slice();
        let snappedSocket = null;

        // Check magnetic sockets on the hit instance within 0.65 m
        let bestD = 0.65;
        for (const s of inst.spec.sockets || []) {
            const sOff = qRot(inst.worldRot, [s.pos[0] * inst.scale[0], s.pos[1] * inst.scale[1], s.pos[2] * inst.scale[2]]);
            const sp = [inst.placedPos[0] + sOff[0], inst.placedPos[1] + sOff[1], inst.placedPos[2] + sOff[2]];
            const d = Math.hypot(sp[0] - hit.point[0], sp[1] - hit.point[1], sp[2] - hit.point[2]);
            if (d < bestD) {
                bestD = d;
                worldPos = sp;
                normal = qRot(inst.worldRot, s.normal);
                snappedSocket = s.id;
            }
        }

        // Choose natural orientation per part category (weapons/wheels/wings stay upright/forward by default;
        // armor/thrusters align smoothly to surface normal!)
        const def = getPartDef(placeType);
        let baseRot = [0, 0, 0, 1];
        if (def.cat === 'armor' && placeType !== 'aero_wing') {
            baseRot = qFromTo([0, 1, 0], placeFlip ? [-normal[0], -normal[1], -normal[2]] : normal);
        } else if (placeType === 'main_thruster' || placeType === 'rcs_vernier') {
            baseRot = qFromTo([0, 0, 1], normal);
        } else if (placeFlip) {
            baseRot = qFromAxisAngle([0, 1, 0], Math.PI);
        }
        const spinQ = qFromAxisAngle(def.cat === 'armor' && placeType !== 'aero_wing' ? normal : [0, 1, 0], placeSpin);
        const worldRot = qNorm(qMul(spinQ, baseRot));

        if (snapEnabled && !snappedSocket) {
            worldPos = worldPos.map((v) => Math.round(v / 0.15) * 0.15);
        }
        return { parentInst: inst, worldPos, worldRot, snappedSocket };
    }

    // Mouse interaction on canvas while in Hangar mode
    const canvas = vp.canvas;
    const onMove = (e) => {
        if (!active || !placeType) return;
        const lp = localPoint(canvas, e);
        lastPlaceTarget = computePlacement(lp.x, lp.y);
        if (lastPlaceTarget) {
            ghost.update(lastPlaceTarget.worldPos, lastPlaceTarget.worldRot, mirrorEnabled, true, elapsed);
        } else {
            ghost.hide();
        }
    };
    const onDown = (e) => {
        if (!active || e.button !== 0) return;
        if (globalThis.bro && bro.gizmo && (bro.gizmo.dragging || bro.gizmo.hovered)) return;
        const lp = localPoint(canvas, e);
        if (placeType) {
            const target = computePlacement(lp.x, lp.y);
            if (target && callbacks.onPlacePart) {
                const pInst = target.parentInst;
                // Convert desired worldPos/worldRot into parent part's local frame (accounting for mirror branch)
                const refInst = pInst && pInst.isMirror ? (compiled.instById.get(pInst.partId) || pInst) : pInst;
                let wPos = target.worldPos.slice();
                let wRot = target.worldRot.slice();
                if (pInst && pInst.isMirror) {
                    wPos[0] = -wPos[0];
                    wRot = [wRot[0], -wRot[1], -wRot[2], wRot[3]];
                }
                let localPos = [wPos[0], wPos[1] - (compiled ? compiled.groundOffset : 0), wPos[2]];
                let localRot = wRot;
                if (refInst) {
                    const invP = qConj(refInst.worldRot);
                    const diff = [wPos[0] - refInst.placedPos[0], wPos[1] - refInst.placedPos[1], wPos[2] - refInst.placedPos[2]];
                    const rDiff = qRot(invP, diff);
                    localPos = [rDiff[0] / refInst.scale[0], rDiff[1] / refInst.scale[1], rDiff[2] / refInst.scale[2]];
                    localRot = qNorm(qMul(invP, wRot));
                }
                callbacks.onPlacePart({
                    type: placeType,
                    parentId: refInst ? refInst.partId : null,
                    socketId: target.snappedSocket,
                    pos: localPos,
                    rot: localRot,
                    mirror: mirrorEnabled && Math.abs(target.worldPos[0]) > 0.08,
                });
            }
            return;
        }
        // Pick part under cursor
        if (!visual) return;
        const ray = vp.ray(lp.x, lp.y);
        if (!ray) return;
        const hit = visual.raycastParts(ray.origin, ray.dir, 200);
        if (callbacks.onSelectPart) callbacks.onSelectPart(hit ? hit.partId : null);
    };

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
            const center = [
                (b.min[0] + b.max[0]) * 0.5,
                Math.max(0.8, (b.min[1] + b.max[1]) * 0.48),
                (b.min[2] + b.max[2]) * 0.5,
            ];
            const radius = Math.max(2.4, Math.hypot(compiled.size[0], compiled.size[1], compiled.size[2]) * 0.55);
            const dist = radius * 2.15;
            if (resetAngle) {
                // -Z is forward: yaw = PI looks straight at nose; yaw = 2.52 is heroic front-right 3/4 view!
                const angles = {
                    hero:  { yaw: 2.52, pitch: -0.22 },
                    front: { yaw: Math.PI, pitch: -0.10 },
                    side:  { yaw: Math.PI * 0.5, pitch: -0.08 },
                    top:   { yaw: Math.PI, pitch: -1.38 },
                    rear:  { yaw: 0.48, pitch: -0.24 },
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
        setSockets(v) { showSockets = !!v; syncVisibility(); },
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
                const rot = qNorm(qMul(qFromAxisAngle([0, 1, 0], deltaRad), lastPlaceTarget.worldRot));
                lastPlaceTarget.worldRot = rot;
                ghost.update(lastPlaceTarget.worldPos, rot, mirrorEnabled, true, elapsed);
            }
        },

        flipPlacement() {
            placeFlip = !placeFlip;
        },

        get placeType() { return placeType; },
        get visual() { return visual; },

        tick(dt) {
            if (!active) return;
            elapsed += dt;
            if (visual) visual.setTime(elapsed);
            if (turntable && vp.cam && !vp.controls?.dragging) {
                vp.cam.rot = qNorm(qMul(qFromAxisAngle([0, 1, 0], dt * 0.24), vp.cam.rot));
            }
            if (placeType && lastPlaceTarget) {
                ghost.update(lastPlaceTarget.worldPos, lastPlaceTarget.worldRot, mirrorEnabled, true, elapsed);
            }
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
