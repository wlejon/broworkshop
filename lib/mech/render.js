// lib/mech/render.js — SceneGraph renderer, geometry/BVH cache, articulation handles,
// raycast surface/socket picking, and translucent ghost preview for compiled mechs.

import { qMul, qConj, qRot, qFromAxisAngle, qNorm } from "./compile.js";
import { buildPart } from "./catalog.js";

const fs = require('fs');
let MECH_BK_SRC = null;
function getMechShader() {
    if (!MECH_BK_SRC) MECH_BK_SRC = fs.readFileSync(bro.resolvePath('/lib/mech/shaders/mech.bk'), 'utf8');
    return MECH_BK_SRC;
}

// Per-scene geometry + BVH cache so identical parts share one GPU upload & BVH.
const sceneCaches = new WeakMap();
function cacheFor(scene) {
    let map = sceneCaches.get(scene);
    if (!map) { map = new Map(); sceneCaches.set(scene, map); }
    return map;
}

function geoKey(spec, paletteHex) {
    return `${spec.type}|${spec.side}|${spec.matGrade}|${spec.paintSlot}|${spec.customHex || ''}|${paletteHex.primary}|${paletteHex.secondary}|${paletteHex.frame}|${paletteHex.accent}|${paletteHex.glow}|${JSON.stringify(spec.params)}`;
}

function getOrBuildGeo(scene, spec, paletteHex, ao = 24) {
    const cache = cacheFor(scene);
    const key = geoKey(spec, paletteHex);
    let rec = cache.get(key);
    if (rec) return rec;
    const built = spec.buildGeo();
    const bodyMesh = built.bodyGeo.finish({ ao });
    const b = spec.bounds;
    const charSize = Math.max(0.25, b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    const bodyGeom = scene.createGeometry(bodyMesh);
    const bodyBvh = bodyMesh.buildBVH ? bodyMesh.buildBVH(8) : null;
    const subGeoms = {};
    if (built.subGeos) {
        for (const [k, s] of Object.entries(built.subGeos)) {
            const sm = s.geo.finish({ ao: Math.min(18, ao) });
            subGeoms[k] = {
                geom: scene.createGeometry(sm),
                bvh: sm.buildBVH ? sm.buildBVH(8) : null,
                pivot: (s.pivot || [0, 0, 0]).slice(),
            };
        }
    }
    rec = { bodyGeom, bodyBvh, subGeoms, detail: 1 / charSize };
    cache.set(key, rec);
    return rec;
}

function makeShadedMesh(scene, geom, detail, name, opts = {}) {
    const node = scene.createMesh({
        geometry: geom,
        color: [1, 1, 1],
        vertexColorTint: true,
        castsShadow: opts.ghost ? false : true,
        receivesShadow: opts.ghost ? false : true,
        name: name || 'mech_part',
    });
    node.setShader({
        module: getMechShader(),
        file: 'lib/mech/shaders/mech.bk',
        uniforms: {
            detail,
            selected: 0,
            ghost: opts.ghost ? 1 : 0,
            clash: 0,
            heat: 0,
            time: 0,
        },
    });
    return node;
}

/**
 * Create a live hierarchical bro.scene representation of a compiled mech.
 * Returns { root, entries, setPose, setSelected, setHeat, setTime, updateTurret,
 *           updateCradle, updateWheel, updateLegIK, updateWeaponRecoil, updateVtol,
 *           updateStabilizer, raycastParts, destroy }.
 */
export function createMechVisual(scene, compiled, opts = {}) {
    const root = scene.createNode({ name: `mech:${compiled.blueprint.id || 'custom'}` });
    const entries = new Map(); // instanceId -> visual record
    const allMeshes = [];
    const paletteHex = compiled.palette.hex;

    // First pass: create each instance's root node + articulated sub-nodes & child attachment anchors.
    for (const inst of compiled.instances) {
        const rec = getOrBuildGeo(scene, inst.spec, paletteHex, opts.ao ?? 22);
        const node = scene.createNode({ name: `inst:${inst.instanceId}` });
        const meshes = [];
        const bodyMesh = makeShadedMesh(scene, rec.bodyGeom, rec.detail, `${inst.instanceId}:body`, opts);
        node.add(bodyMesh);
        meshes.push(bodyMesh);

        const subNodes = {};
        let childAttach = node;

        for (const [subName, sg] of Object.entries(rec.subGeoms)) {
            const pivotNode = scene.createNode({ name: `${inst.instanceId}:${subName}` });
            pivotNode.position = sg.pivot.slice();
            const mNode = makeShadedMesh(scene, sg.geom, rec.detail, `${inst.instanceId}:${subName}:mesh`, opts);
            // Sub-part meshes are authored in their own local frame centered at pivot (except turret/cradle/barrel authored in part frame).
            const authoredAtPivot = subName === 'wheel' || subName === 'thigh' || subName === 'shin' || subName === 'foot' || subName === 'rotor';
            if (!authoredAtPivot) {
                mNode.position = [-sg.pivot[0], -sg.pivot[1], -sg.pivot[2]];
            }
            pivotNode.add(mNode);
            node.add(pivotNode);
            meshes.push(mNode);

            // Create an unshifted anchor inside articulating pivots so child parts rotate cleanly around `pivot`!
            const anchor = scene.createNode({ name: `${inst.instanceId}:${subName}:anchor` });
            anchor.position = [-sg.pivot[0], -sg.pivot[1], -sg.pivot[2]];
            pivotNode.add(anchor);
            subNodes[subName] = { pivotNode, meshNode: mNode, anchor, basePivot: sg.pivot.slice(), bvh: sg.bvh };

            if (subName === 'yaw' || subName === 'pitch' || subName === 'deploy') {
                childAttach = anchor;
            }
        }

        // For biped/arachnid legs, parent shin under thigh and foot under shin so IK cascades cleanly.
        if (subNodes.thigh && subNodes.shin) {
            const legSpec = inst.spec.stats && inst.spec.stats.legSpec;
            if (legSpec && legSpec.kind === 'biped') {
                node.remove(subNodes.shin.pivotNode);
                subNodes.shin.pivotNode.position = [0, -legSpec.thighLen, 0];
                subNodes.thigh.pivotNode.add(subNodes.shin.pivotNode);
                if (subNodes.foot) {
                    node.remove(subNodes.foot.pivotNode);
                    subNodes.foot.pivotNode.position = [0, -legSpec.shinLen, 0];
                    subNodes.shin.pivotNode.add(subNodes.foot.pivotNode);
                }
            } else if (legSpec && legSpec.kind === 'arachnid') {
                node.remove(subNodes.shin.pivotNode);
                subNodes.shin.pivotNode.position = [legSpec.side * legSpec.thighLen, 0, 0];
                subNodes.thigh.pivotNode.add(subNodes.shin.pivotNode);
            }
        }

        for (const m of meshes) allMeshes.push(m);
        entries.set(inst.instanceId, {
            inst,
            node,
            meshes,
            subNodes,
            childAttach,
            bvh: rec.bodyBvh,
            detail: rec.detail,
        });
    }

    // Second pass: parent instances hierarchically onto their parent's `childAttach` (or `root`).
    for (const inst of compiled.instances) {
        const entry = entries.get(inst.instanceId);
        const parentEntry = inst.parentInstanceId ? entries.get(inst.parentInstanceId) : null;
        if (parentEntry) {
            parentEntry.childAttach.add(entry.node);
            entry.node.position = inst.localPos.slice();
            entry.node.quaternion = inst.localRot.slice();
            entry.node.scale = inst.ownScale.slice();
        } else {
            root.add(entry.node);
            entry.node.position = inst.placedPos.slice();
            entry.node.quaternion = inst.worldRot.slice();
            entry.node.scale = inst.ownScale.slice();
        }
    }

    let selectedPartId = null;

    const api = {
        root,
        compiled,
        entries,

        /** Apply athletic coiled combat stance to legs, turrets & arms so Hangar display looks alive. */
        applyRestPose() {
            for (const inst of compiled.instances) {
                const st = inst.spec.stats || {};
                if (st.legSpec) {
                    const ls = st.legSpec;
                    if (ls.kind === 'biped') {
                        if (ls.reverseJoint) {
                            api.updateLegIK(inst.instanceId, -0.44, 0.88, -0.44, 0);
                        } else {
                            api.updateLegIK(inst.instanceId, 0.24, -0.46, 0.22, 0);
                        }
                    } else if (ls.kind === 'arachnid') {
                        api.updateLegIK(inst.instanceId, 0.28, -0.42, 0, 0);
                    }
                } else if (st.jointKind === 'pitch_cradle' && inst.type === 'pitch_elevation') {
                    // Ready upward elevation on siege howitzers!
                    api.updateCradle(inst.instanceId, 0.24);
                }
            }
        },

        setPose(pos, quat) {
            root.position = [pos[0], pos[1], pos[2]];
            root.quaternion = [quat[0], quat[1], quat[2], quat[3]];
        },

        setSelected(partId) {
            selectedPartId = partId || null;
            for (const e of entries.values()) {
                const v = selectedPartId && e.inst.partId === selectedPartId ? 1 : 0;
                for (const m of e.meshes) m.setShaderUniform('selected', v);
            }
        },

        setHeat(heat01) {
            const h = Math.max(0, Math.min(1, heat01));
            for (const e of entries.values()) {
                if (e.inst.type === 'heatsink_array' || e.inst.cat === 'weapon' || e.inst.cat === 'propulsion') {
                    for (const m of e.meshes) m.setShaderUniform('heat', h);
                }
            }
        },

        setTime(t) {
            for (const m of allMeshes) m.setShaderUniform('time', t);
        },

        /** Rotate a turret_ring or yaw_slew around local Y. */
        updateTurret(instanceId, yawRad) {
            const e = entries.get(instanceId);
            if (!e || !e.subNodes.yaw) return;
            e.subNodes.yaw.pivotNode.quaternion = qFromAxisAngle([0, 1, 0], yawRad);
        },

        /** Pitch a pitch_elevation cradle or manipulator_arm around local X. */
        updateCradle(instanceId, pitchRad) {
            const e = entries.get(instanceId);
            if (!e || !e.subNodes.pitch) return;
            e.subNodes.pitch.pivotNode.quaternion = qFromAxisAngle([1, 0, 0], pitchRad);
        },

        /** Animate hydraulic_stabilizer deployment (0 stowed .. 1 planted). */
        updateStabilizer(instanceId, deploy01) {
            const e = entries.get(instanceId);
            if (!e || !e.subNodes.deploy) return;
            const s = e.inst.side >= 0 ? 1 : -1;
            const ang = -s * deploy01 * 0.72;
            e.subNodes.deploy.pivotNode.quaternion = qFromAxisAngle([0, 0, 1], ang);
        },

        /** Position and spin a wheel sub-node in its part-local frame. */
        updateWheel(instanceId, localPos, localQuat) {
            const e = entries.get(instanceId);
            if (!e || !e.subNodes.wheel) return;
            e.subNodes.wheel.pivotNode.position = localPos;
            e.subNodes.wheel.pivotNode.quaternion = localQuat;
        },

        /** Spin VTOL rotor blades and tilt the whole VTOL nacelle forward. */
        updateVtol(instanceId, spinRad, tiltRad) {
            const e = entries.get(instanceId);
            if (!e) return;
            if (e.subNodes.rotor) {
                e.subNodes.rotor.pivotNode.quaternion = qFromAxisAngle([0, 1, 0], spinRad);
            }
            const baseRot = e.inst.parentInstanceId ? e.inst.localRot : e.inst.worldRot;
            e.node.quaternion = qNorm(qMul(baseRot, qFromAxisAngle([1, 0, 0], -tiltRad)));
        },

        /** Recoil a weapon barrel back along +Z (and spin rotary gatling barrels). */
        updateWeaponRecoil(instanceId, strokeM, spinRad = 0) {
            const e = entries.get(instanceId);
            if (!e || !e.subNodes.barrel) return;
            e.subNodes.barrel.pivotNode.position = [0, 0, strokeM];
            if (spinRad) e.subNodes.barrel.pivotNode.quaternion = qFromAxisAngle([0, 0, 1], spinRad);
        },

        /** Set analytical IK joint angles on a biped or arachnid leg. */
        updateLegIK(instanceId, hipAng, kneeAng, ankleAng = 0, yawAng = 0) {
            const e = entries.get(instanceId);
            if (!e || !e.subNodes.thigh || !e.subNodes.shin) return;
            const legSpec = e.inst.spec.stats && e.inst.spec.stats.legSpec;
            if (legSpec && legSpec.kind === 'arachnid') {
                const s = legSpec.side;
                const qYaw = qFromAxisAngle([0, 1, 0], yawAng);
                const qFemur = qFromAxisAngle([0, 0, 1], s * hipAng);
                e.subNodes.thigh.pivotNode.quaternion = qNorm(qMul(qYaw, qFemur));
                e.subNodes.shin.pivotNode.quaternion = qFromAxisAngle([0, 0, 1], s * kneeAng);
            } else {
                e.subNodes.thigh.pivotNode.quaternion = qFromAxisAngle([1, 0, 0], hipAng);
                e.subNodes.shin.pivotNode.quaternion = qFromAxisAngle([1, 0, 0], kneeAng);
                if (e.subNodes.foot) {
                    e.subNodes.foot.pivotNode.quaternion = qFromAxisAngle([1, 0, 0], ankleAng);
                }
            }
        },

        /**
         * Exact triangle raycast against every part in Hangar rest pose (using cached MeshBVH).
         * Returns nearest { instanceId, partId, isMirror, distance, point, normal, inst } or null.
         */
        raycastParts(origin, dir, maxDist = 200) {
            let best = null;
            for (const e of entries.values()) {
                const inst = e.inst;
                const invQ = qConj(inst.worldRot);
                const sc = inst.scale;
                const testBvh = (bvh, subOffset) => {
                    if (!bvh) return;
                    const p0 = subOffset
                        ? [
                            inst.placedPos[0] + qRot(inst.worldRot, [subOffset[0] * sc[0], subOffset[1] * sc[1], subOffset[2] * sc[2]])[0],
                            inst.placedPos[1] + qRot(inst.worldRot, [subOffset[0] * sc[0], subOffset[1] * sc[1], subOffset[2] * sc[2]])[1],
                            inst.placedPos[2] + qRot(inst.worldRot, [subOffset[0] * sc[0], subOffset[1] * sc[1], subOffset[2] * sc[2]])[2],
                        ]
                        : inst.placedPos;
                    const roW = [origin[0] - p0[0], origin[1] - p0[1], origin[2] - p0[2]];
                    const roL = qRot(invQ, roW);
                    const rdL = qRot(invQ, dir);
                    const ro = [roL[0] / sc[0], roL[1] / sc[1], roL[2] / sc[2]];
                    const rdRaw = [rdL[0] / sc[0], rdL[1] / sc[1], rdL[2] / sc[2]];
                    const rdLen = Math.hypot(rdRaw[0], rdRaw[1], rdRaw[2]) || 1;
                    const rd = [rdRaw[0] / rdLen, rdRaw[1] / rdLen, rdRaw[2] / rdLen];
                    const hit = bvh.raycast(ro, rd, maxDist * rdLen);
                    if (!hit) return;
                    const worldDist = hit.distance / rdLen;
                    if (best && worldDist >= best.distance) return;
                    const pt = [origin[0] + dir[0] * worldDist, origin[1] + dir[1] * worldDist, origin[2] + dir[2] * worldDist];
                    const nL = hit.normal || [0, 1, 0];
                    const nScaled = [nL[0] / sc[0], nL[1] / sc[1], nL[2] / sc[2]];
                    const nW = qRot(inst.worldRot, nScaled);
                    const nl = Math.hypot(nW[0], nW[1], nW[2]) || 1;
                    best = {
                        instanceId: inst.instanceId,
                        partId: inst.partId,
                        isMirror: inst.isMirror,
                        distance: worldDist,
                        point: pt,
                        normal: [nW[0] / nl, nW[1] / nl, nW[2] / nl],
                        inst,
                    };
                };
                testBvh(e.bvh, null);
                for (const [sn, snRec] of Object.entries(e.subNodes)) {
                    const authoredAtPivot = sn === 'wheel' || sn === 'thigh' || sn === 'shin' || sn === 'foot' || sn === 'rotor';
                    testBvh(snRec.bvh, authoredAtPivot ? snRec.basePivot : null);
                }
            }
            return best;
        },

        destroy() {
            root.destroy();
        },
    };

    if (opts.restPose !== false) api.applyRestPose();
    return api;
}

/**
 * Translucent cyan hologram ghost for interactive Hangar placement (supports live X-mirror twin).
 */
export function createPlacementGhost(scene) {
    let type = null, primaryNode = null, mirrorNode = null, meshes = [];

    function clear() {
        if (primaryNode) { primaryNode.destroy(); primaryNode = null; }
        if (mirrorNode) { mirrorNode.destroy(); mirrorNode = null; }
        meshes = [];
        type = null;
    }

    function buildNode(partType, side, palette) {
        const spec = buildPart(partType, {}, null, 'primary', null, palette, side);
        const rec = getOrBuildGeo(scene, spec, palette.hex, 0);
        const g = scene.createNode({ name: `ghost:${partType}:${side}` });
        const bm = makeShadedMesh(scene, rec.bodyGeom, rec.detail, 'ghost_body', { ghost: true });
        g.add(bm);
        meshes.push(bm);
        for (const [sn, sg] of Object.entries(rec.subGeoms)) {
            const pn = scene.createNode({ name: 'ghost_sub' });
            const authoredAtPivot = sn === 'wheel' || sn === 'thigh' || sn === 'shin' || sn === 'foot' || sn === 'rotor';
            pn.position = authoredAtPivot ? sg.pivot.slice() : [0, 0, 0];
            const sm = makeShadedMesh(scene, sg.geom, rec.detail, 'ghost_sub_m', { ghost: true });
            pn.add(sm);
            g.add(pn);
            meshes.push(sm);
        }
        return g;
    }

    return {
        setType(partType, palette) {
            if (partType === type) return;
            clear();
            if (!partType) return;
            type = partType;
            primaryNode = buildNode(partType, 1, palette);
            mirrorNode = buildNode(partType, -1, palette);
            primaryNode.visible = false;
            mirrorNode.visible = false;
        },
        update(pos, rot, mirror, visible, time = 0) {
            if (!primaryNode) return;
            primaryNode.visible = !!visible;
            if (visible) {
                primaryNode.position = pos;
                primaryNode.quaternion = rot;
            }
            const showMirror = !!(visible && mirror && Math.abs(pos[0]) > 0.05);
            if (mirrorNode) {
                mirrorNode.visible = showMirror;
                if (showMirror) {
                    mirrorNode.position = [-pos[0], pos[1], pos[2]];
                    mirrorNode.quaternion = [rot[0], -rot[1], -rot[2], rot[3]];
                }
            }
            for (const m of meshes) m.setShaderUniform('time', time);
        },
        hide() {
            if (primaryNode) primaryNode.visible = false;
            if (mirrorNode) mirrorNode.visible = false;
        },
        destroy: clear,
    };
}
