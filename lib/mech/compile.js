// lib/mech/compile.js — Assembly compiler, exact YZ-plane mirror symmetry expansion,
// kinematic chain resolution, mass/inertia/CoM/CoT/CoL/TWR engineering telemetry & validation.

import { buildPart, getPartDef } from "./catalog.js";
import { resolvePalette } from "./materials.js";

const G = 9.81;

// ── Quaternion & Vector Math ([x, y, z, w]) ───────────────────────────────────
export function qNorm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function qMul(a, b) {
    return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
}

export function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }

export function qRot(q, v) {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    return [
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
    ];
}

export function qFromEuler(rx, ry, rz) {
    const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
    const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
    const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
    return qNorm([
        sx * cy * cz - cx * sy * sz,
        cx * sy * cz + sx * cy * sz,
        cx * cy * sz - sx * sy * cz,
        cx * cy * cz + sx * sy * sz,
    ]);
}

export function qFromAxisAngle(axis, rad) {
    const l = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    const s = Math.sin(rad * 0.5) / l;
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(rad * 0.5)];
}

/**
 * Exact proper rotation reflection across the YZ plane (X -> -X):
 * M_x R(q) M_x = R([qx, -qy, -qz, qw]). Preserves handedness and triangle winding.
 */
export function qMirrorX(q) {
    return [q[0], -q[1], -q[2], q[3]];
}

export function qFromTo(a, b) {
    const la = Math.hypot(a[0], a[1], a[2]) || 1;
    const lb = Math.hypot(b[0], b[1], b[2]) || 1;
    const ax = a[0] / la, ay = a[1] / la, az = a[2] / la;
    const bx = b[0] / lb, by = b[1] / lb, bz = b[2] / lb;
    const d = ax * bx + ay * by + az * bz;
    if (d < -0.9999) {
        const px = Math.abs(ax) < 0.9 ? 1 : 0, py = Math.abs(ax) < 0.9 ? 0 : 1, pz = 0;
        const cx = ay * pz - az * py, cy = az * px - ax * pz, cz = ax * py - ay * px;
        return qFromAxisAngle([cx, cy, cz], Math.PI);
    }
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    return qNorm([cx, cy, cz, 1 + d]);
}

const CHIRAL_TYPES = new Set([
    'aero_wing', 'wheel_assembly', 'track_pod', 'biped_leg', 'arachnid_leg',
    'landing_skid', 'vtol_lift_fan', 'manipulator_arm', 'hydraulic_stabilizer',
]);

function clonePart(p) {
    return {
        id: p.id,
        type: p.type,
        label: p.label || null,
        parentId: p.parentId || null,
        socketId: p.socketId || null,
        pos: (p.pos || [0, 0, 0]).slice(0, 3),
        rot: qNorm(p.rot || [0, 0, 0, 1]),
        scale: (p.scale || [1, 1, 1]).slice(0, 3),
        mirror: !!p.mirror,
        side: p.side === -1 ? -1 : 1,
        matGrade: p.matGrade || null,
        paintSlot: p.paintSlot || null,
        customHex: p.customHex || null,
        weaponGroup: p.weaponGroup ?? 1,
        params: { ...(p.params || {}) },
    };
}

export function cloneBlueprint(bp) {
    return {
        version: bp.version || 1,
        id: bp.id || 'custom',
        name: bp.name || 'Untitled Mech',
        notes: bp.notes || '',
        livery: { ...(bp.livery || { preset: 'vanguard' }) },
        parts: (bp.parts || []).map(clonePart),
    };
}

// 2D convex hull (Monotone Chain) over [x, z] points for ground support polygon.
function hull2D(pts) {
    if (pts.length <= 2) return pts.slice();
    const sorted = pts.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of sorted) {
        while (lower.length >= 2 && cross2(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
        const p = sorted[i];
        while (upper.length >= 2 && cross2(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
}

// Signed distance from [x, z] inside CCW 2D convex polygon (>0 inside, <0 outside).
function supportMargin(hull, x, z) {
    if (hull.length < 3) return -1;
    let minD = Infinity;
    for (let i = 0; i < hull.length; i++) {
        const a = hull[i], b = hull[(i + 1) % hull.length];
        const ex = b[0] - a[0], ez = b[1] - a[1];
        const len = Math.hypot(ex, ez) || 1;
        // Inward normal for CCW polygon in (x, z) is (-ez/len, ex/len)
        const d = ((x - a[0]) * (-ez) + (z - a[1]) * ex) / len;
        if (d < minD) minD = d;
    }
    return minD;
}

/**
 * Compile a mech blueprint into fully expanded instances (with exact X-mirror twins),
 * grounded world poses, kinematic chains, and SI physical/engineering telemetry.
 */
export function compileMech(blueprint) {
    const bp = blueprint || { name: 'Empty', livery: { preset: 'vanguard' }, parts: [] };
    const palette = resolvePalette(bp.livery);
    const errors = [], warnings = [];

    const byId = new Map();
    for (const raw of bp.parts || []) {
        if (!raw || !raw.id || !raw.type) continue;
        byId.set(raw.id, raw);
    }

    // Topological ordering: parents before children (protecting against accidental cycles).
    const ordered = [];
    const visited = new Set();
    const visit = (id, stack) => {
        if (visited.has(id)) return;
        const p = byId.get(id);
        if (!p) return;
        if (stack.has(id)) { errors.push(`Cycle detected at part ${id}`); return; }
        stack.add(id);
        if (p.parentId && byId.has(p.parentId)) visit(p.parentId, stack);
        stack.delete(id);
        visited.add(id);
        ordered.push(p);
    };
    for (const p of bp.parts || []) visit(p.id, new Set());

    // Expand parts + mirror twins into flat list of placed instances.
    const instances = [];
    const instByPartId = new Map(); // partId -> [instance, ...]
    const instById = new Map();

    const makeInstance = (part, parentInst, isMirrorTwin, localPos, localRot, side) => {
        const sc = [
            Math.max(0.25, Math.min(3.5, Number(part.scale?.[0] ?? 1) || 1)),
            Math.max(0.25, Math.min(3.5, Number(part.scale?.[1] ?? 1) || 1)),
            Math.max(0.25, Math.min(3.5, Number(part.scale?.[2] ?? 1) || 1)),
        ];
        const pPos = parentInst ? parentInst.worldPos : [0, 0, 0];
        const pRot = parentInst ? parentInst.worldRot : [0, 0, 0, 1];
        const pScale = parentInst ? parentInst.scale : [1, 1, 1];
        const scaledLocal = [localPos[0] * pScale[0], localPos[1] * pScale[1], localPos[2] * pScale[2]];
        const rOff = qRot(pRot, scaledLocal);
        const worldPos = [pPos[0] + rOff[0], pPos[1] + rOff[1], pPos[2] + rOff[2]];
        const worldRot = qNorm(qMul(pRot, localRot));
        const worldScale = [pScale[0] * sc[0], pScale[1] * sc[1], pScale[2] * sc[2]];

        let spec;
        try {
            spec = buildPart(part.type, part.params, part.matGrade, part.paintSlot, part.customHex, palette, side);
        } catch (e) {
            errors.push(`${part.id}: ${e.message}`);
            return null;
        }

        const scaleVol = worldScale[0] * worldScale[1] * worldScale[2];
        const massKg = spec.massKg * scaleVol;
        const armorHp = spec.armorHp * Math.pow(scaleVol, 2 / 3);

        // Determine kinematic ancestor tags so articulated turrets/arms/stabilizers carry their children.
        let yawAncestor = parentInst ? parentInst.yawAncestor : null;
        let pitchAncestor = parentInst ? parentInst.pitchAncestor : null;
        let stabilizerAncestor = parentInst ? parentInst.stabilizerAncestor : null;
        const jKind = spec.stats && spec.stats.jointKind;
        const instanceId = isMirrorTwin ? `${part.id}:mir` : part.id;
        if (jKind === 'yaw_turret') yawAncestor = instanceId;
        if (jKind === 'pitch_cradle') pitchAncestor = instanceId;
        if (jKind === 'stabilizer') stabilizerAncestor = instanceId;

        const inst = {
            instanceId,
            partId: part.id,
            type: part.type,
            label: part.label || spec.label,
            cat: spec.cat,
            isMirror: isMirrorTwin,
            side,
            parentInstanceId: parentInst ? parentInst.instanceId : null,
            localPos: localPos.slice(),
            localRot: localRot.slice(),
            scale: worldScale,
            ownScale: sc,
            worldPos,
            worldRot,
            placedPos: worldPos.slice(), // shifted after groundOffset
            weaponGroup: part.weaponGroup ?? 1,
            spec,
            massKg,
            armorHp,
            yawAncestor,
            pitchAncestor,
            stabilizerAncestor,
        };
        instances.push(inst);
        instById.set(instanceId, inst);
        if (!instByPartId.has(part.id)) instByPartId.set(part.id, []);
        instByPartId.get(part.id).push(inst);
        return inst;
    };

    for (const part of ordered) {
        const lPos = (part.pos || [0, 0, 0]).slice(0, 3);
        const lRot = qNorm(part.rot || [0, 0, 0, 1]);
        const parentInsts = part.parentId ? (instByPartId.get(part.parentId) || [null]) : [null];
        const baseSide = part.side === -1 ? -1 : (lPos[0] < -0.01 ? -1 : 1);

        if (parentInsts.length === 2 && parentInsts[0] && parentInsts[1]) {
            // Parent was already mirrored: spawn onto both parent branches with reflected local offset on mirror branch.
            makeInstance(part, parentInsts[0], false, lPos, lRot, baseSide);
            makeInstance(part, parentInsts[1], true, [-lPos[0], lPos[1], lPos[2]], qMirrorX(lRot), -baseSide);
        } else {
            const pInst = parentInsts[0] || null;
            const primary = makeInstance(part, pInst, false, lPos, lRot, baseSide);
            if (primary && part.mirror) {
                const offCenter = Math.abs(primary.worldPos[0]) > 0.02 || CHIRAL_TYPES.has(part.type);
                if (offCenter) {
                    makeInstance(part, pInst, true, [-lPos[0], lPos[1], lPos[2]], qMirrorX(lRot), -baseSide);
                }
            }
        }
    }

    // Compute overall AABB & ground flush shift so lowest point stands at y = 0.
    const bMin = [Infinity, Infinity, Infinity];
    const bMax = [-Infinity, -Infinity, -Infinity];
    for (const inst of instances) {
        const lo = inst.spec.bounds.min, hi = inst.spec.bounds.max;
        const sc = inst.scale;
        const corners = [
            [lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [lo[0], hi[1], lo[2]], [hi[0], hi[1], lo[2]],
            [lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [lo[0], hi[1], hi[2]], [hi[0], hi[1], hi[2]],
        ];
        const iMin = [Infinity, Infinity, Infinity], iMax = [-Infinity, -Infinity, -Infinity];
        for (const c of corners) {
            const r = qRot(inst.worldRot, [c[0] * sc[0], c[1] * sc[1], c[2] * sc[2]]);
            const wx = inst.worldPos[0] + r[0];
            const wy = inst.worldPos[1] + r[1];
            const wz = inst.worldPos[2] + r[2];
            if (wx < bMin[0]) bMin[0] = wx; if (wx > bMax[0]) bMax[0] = wx;
            if (wy < bMin[1]) bMin[1] = wy; if (wy > bMax[1]) bMax[1] = wy;
            if (wz < bMin[2]) bMin[2] = wz; if (wz > bMax[2]) bMax[2] = wz;
            if (wx < iMin[0]) iMin[0] = wx; if (wx > iMax[0]) iMax[0] = wx;
            if (wy < iMin[1]) iMin[1] = wy; if (wy > iMax[1]) iMax[1] = wy;
            if (wz < iMin[2]) iMin[2] = wz; if (wz > iMax[2]) iMax[2] = wz;
        }
        inst.worldAABB = { min: iMin, max: iMax };
    }
    const groundOffset = Number.isFinite(bMin[1]) ? -bMin[1] : 0;
    if (!Number.isFinite(bMin[0])) {
        bMin[0] = bMin[1] = bMin[2] = 0; bMax[0] = bMax[1] = bMax[2] = 0;
    } else {
        bMin[1] += groundOffset; bMax[1] += groundOffset;
    }

    // Shift placedPos, aggregate SI telemetry, CoM, CoT, CoL, ground support polygon, and weapon groups.
    let totalMassKg = 0;
    const comSum = [0, 0, 0];
    let hoverThrustN = 0, hoverSkimThrustN = 0, maxLiftThrustN = 0, forwardThrustN = 0;
    const cotSum = [0, 0, 0];
    let cotW = 0;
    let wingAreaM2 = 0;
    const colSum = [0, 0, 0];
    let dragArea = 0;
    let powerGenMW = 0, powerDrawMW = 0, coolingMW = 0, weaponHeatRateMW = 0;
    let armorHp = 0, gyroTorqueNm = 0, fuelKg = 350;
    let groundDriveKW = 0;
    let coreCount = 0;

    const wheels = [], tracks = [], legs = [], skids = [], hovers = [];
    const thrusters = [], turrets = [], cradles = [], stabilizers = [], weapons = [];
    const weaponGroups = { 1: { count: 0, dps: 0, burstMJ: 0 }, 2: { count: 0, dps: 0, burstMJ: 0 }, 3: { count: 0, dps: 0, burstMJ: 0 } };
    const groundPoints = [];

    for (const inst of instances) {
        inst.placedPos = [inst.worldPos[0], inst.worldPos[1] + groundOffset, inst.worldPos[2]];
        inst.worldAABB.min[1] += groundOffset;
        inst.worldAABB.max[1] += groundOffset;

        // Center of the part's AABB gives accurate weighted CoM even for offset limbs/barrels.
        const cx = (inst.worldAABB.min[0] + inst.worldAABB.max[0]) * 0.5;
        const cy = (inst.worldAABB.min[1] + inst.worldAABB.max[1]) * 0.5;
        const cz = (inst.worldAABB.min[2] + inst.worldAABB.max[2]) * 0.5;
        totalMassKg += inst.massKg;
        comSum[0] += cx * inst.massKg;
        comSum[1] += cy * inst.massKg;
        comSum[2] += cz * inst.massKg;
        armorHp += inst.armorHp;
        dragArea += (inst.spec.dragArea || 0.2) * inst.scale[0] * inst.scale[1];

        const st = inst.spec.stats || {};
        if (st.isCore) coreCount++;
        powerGenMW += st.powerGenMW || 0;
        powerDrawMW += st.powerDrawMW || 0;
        coolingMW += st.coolingMW || 0;
        gyroTorqueNm += st.gyroTorqueNm || 0;
        fuelKg += st.fuelKg || 0;

        if (st.wingAreaM2) {
            const area = st.wingAreaM2 * inst.scale[0] * inst.scale[2];
            wingAreaM2 += area;
            colSum[0] += cx * area; colSum[1] += cy * area; colSum[2] += cz * area;
        }
        if (st.wheelSpec) {
            wheels.push(inst);
            groundDriveKW += st.wheelSpec.powerKW || 0;
            const hubW = qRot(inst.worldRot, [
                st.wheelSpec.hubLocal[0] * inst.scale[0],
                st.wheelSpec.hubLocal[1] * inst.scale[1],
                st.wheelSpec.hubLocal[2] * inst.scale[2],
            ]);
            groundPoints.push([inst.placedPos[0] + hubW[0], inst.placedPos[2] + hubW[2]]);
        }
        if (st.trackSpec) {
            tracks.push(inst);
            groundDriveKW += st.trackSpec.powerKW || 0;
            const hl = st.trackSpec.length * 0.44 * inst.scale[2];
            groundPoints.push([inst.placedPos[0], inst.placedPos[2] - hl], [inst.placedPos[0], inst.placedPos[2] + hl]);
        }
        if (st.legSpec) {
            legs.push(inst);
            groundDriveKW += st.legSpec.powerKW || 0;
            const rOut = (st.legSpec.reachOut || 0) * st.legSpec.side;
            const off = qRot(inst.worldRot, [rOut, 0, 0]);
            groundPoints.push([inst.placedPos[0] + off[0], inst.placedPos[2] + off[2]]);
        }
        if (st.skidSpec) {
            skids.push(inst);
            const hl = st.skidSpec.length * 0.45 * inst.scale[2];
            groundPoints.push([inst.placedPos[0], inst.placedPos[2] - hl], [inst.placedPos[0], inst.placedPos[2] + hl]);
        }
        if (st.thruster) {
            thrusters.push(inst);
            const t = st.thruster;
            const wDir = qRot(inst.worldRot, t.dir);
            const tScale = Math.pow(inst.scale[0] * inst.scale[1] * inst.scale[2], 2 / 3);
            const fN = t.thrustN * tScale;
            if (t.kind === 'vtol') {
                hoverThrustN += fN;
                maxLiftThrustN += fN;
                forwardThrustN += fN * Math.sin(t.tiltRad || 0.7);
            } else if (t.kind === 'hover') {
                hovers.push(inst);
                hoverSkimThrustN += fN;
                // Ground-effect repulsors provide low-altitude cushion lift only (never unbounded VTOL/jump lift)
            } else if (t.kind === 'jump') {
                maxLiftThrustN += fN * Math.max(0.5, wDir[1]);
                forwardThrustN += fN * Math.max(0.2, -wDir[2]);
            } else if (t.kind === 'main') {
                forwardThrustN += fN * Math.max(0.25, -wDir[2]);
                maxLiftThrustN += fN * Math.max(0, wDir[1]);
                if (wDir[1] > 0.5) hoverThrustN += fN * wDir[1];
            }
            if (t.kind !== 'rcs') {
                cotSum[0] += cx * fN; cotSum[1] += cy * fN; cotSum[2] += cz * fN;
                cotW += fN;
            }
        }
        if (st.jointKind === 'yaw_turret') turrets.push(inst);
        if (st.jointKind === 'pitch_cradle') cradles.push(inst);
        if (st.jointKind === 'stabilizer') stabilizers.push(inst);
        if (st.weapon) {
            weapons.push(inst);
            const w = st.weapon;
            const gId = [1, 2, 3].includes(inst.weaponGroup) ? inst.weaponGroup : 1;
            const shotsPerBurst = w.salvoCount || 1;
            const keMJ = w.kind === 'pulse_laser'
                ? (w.beamMW || 15) * 0.5
                : (0.5 * (w.shellMassKg || 1) * (w.muzzleVel || 100) ** 2 * shotsPerBurst) / 1e6;
            const dps = (w.impactScale || 10) * (w.rof || 1) * shotsPerBurst;
            weaponGroups[gId].count++;
            weaponGroups[gId].dps += dps;
            weaponGroups[gId].burstMJ += keMJ;
            weaponHeatRateMW += (w.heatPerShot || 1) * (w.rof || 1) * 0.5;
        }
    }

    const safeMass = Math.max(100, totalMassKg);
    const com = totalMassKg > 0 ? [comSum[0] / totalMassKg, comSum[1] / totalMassKg, comSum[2] / totalMassKg] : [0, 1, 0];
    const cot = cotW > 0 ? [cotSum[0] / cotW, cotSum[1] / cotW, cotSum[2] / cotW] : com.slice();
    const col = wingAreaM2 > 0 ? [colSum[0] / wingAreaM2, colSum[1] / wingAreaM2, colSum[2] / wingAreaM2] : com.slice();

    // Exact 3-axis Moment of Inertia [Ixx, Iyy, Izz] via parallel-axis theorem from part masses & offsets
    let Ixx = 0, Iyy = 0, Izz = 0;
    for (const inst of instances) {
        const b = inst.worldAABB;
        const dx = (b.min[0] + b.max[0]) * 0.5 - com[0];
        const dy = (b.min[1] + b.max[1]) * 0.5 - com[1];
        const dz = (b.min[2] + b.max[2]) * 0.5 - com[2];
        const sx = Math.max(0.2, b.max[0] - b.min[0]);
        const sy = Math.max(0.2, b.max[1] - b.min[1]);
        const sz = Math.max(0.2, b.max[2] - b.min[2]);
        const m = inst.massKg;
        Ixx += m * ((sy * sy + sz * sz) / 12 + dy * dy + dz * dz);
        Iyy += m * ((sx * sx + sz * sz) / 12 + dx * dx + dz * dz);
        Izz += m * ((sx * sx + sy * sy) / 12 + dx * dx + dy * dy);
    }
    const inertia = [Math.max(120, Ixx), Math.max(120, Iyy), Math.max(120, Izz)];
    const effectiveGyroNm = Math.max(gyroTorqueNm, safeMass * 12);
    // Construction-derived angular agility (rad/s² scale): Mosquito ~3.5, Bulwark ~0.7
    const agility = Math.max(0.45, Math.min(4.2, (effectiveGyroNm / inertia[1]) * 0.42 + (thrusters.filter((t) => t.type === 'rcs_vernier').length * 0.35)));
    const energyMJ = Math.max(18, powerGenMW * 1.4 + instances.filter((i) => i.type === 'capacitor_bank').length * 36);
    const netPowerMW = Math.max(3, powerGenMW - powerDrawMW * 0.35);

    const weightN = safeMass * G;
    const twrHover = hoverThrustN / weightN;
    const twrSkim = hoverSkimThrustN / weightN;
    const twrMax = maxLiftThrustN / weightN;
    const fwdTwr = forwardThrustN / weightN;
    const estMaxAirspeedMs = forwardThrustN > 0
        ? Math.min(155, Math.sqrt((2 * forwardThrustN) / (1.225 * Math.max(1.0, dragArea * 0.38))))
        : 0;
    const estMaxGroundSpeedMs = groundDriveKW > 0
        ? Math.min(52, Math.pow((groundDriveKW * 1000) / Math.max(400, safeMass * 0.12), 0.36) * 2.95)
        : (hovers.length ? Math.min(58, 28 + fwdTwr * 28) : 0);

    const supportPoly = hull2D(groundPoints);
    const stabilityMarginM = supportPoly.length >= 3 ? supportMargin(supportPoly, com[0], com[2]) : (groundPoints.length >= 2 ? 0.35 : -1);

    // Construction-derived capability tags driving FCS feel and tailored Pilot Controls HUD!
    const capabilities = [];
    if (twrHover >= 0.92) capabilities.push('vtol');
    if (twrHover >= 0.92 && wingAreaM2 >= 2.0 && fwdTwr >= 0.85) capabilities.push('interceptor');
    if (wheels.length >= 2) capabilities.push('wheeled');
    if (tracks.length >= 2) capabilities.push('tracked');
    if (legs.length >= 2 && legs.length < 4) capabilities.push('biped');
    if (legs.length >= 4) capabilities.push('quad_omni');
    if (hovers.length >= 1) capabilities.push('hover_skim');
    if (twrMax >= 0.65 && twrHover < 0.92 && hovers.length === 0) capabilities.push('jump_jets');
    if (safeMass >= 45000 && twrMax >= 0.65 && hovers.length === 0) capabilities.push('ground_slam');
    if (legs.length >= 2 && fwdTwr >= 0.42) capabilities.push('jet_skate');
    if (stabilizers.length > 0 || weapons.some((w) => w.spec.stats.weapon?.isArtillery)) capabilities.push('siege_artillery');
    if (turrets.length > 0) capabilities.push('turret_decoupled');
    if (thrusters.length > 0) capabilities.push('quick_dash');

    // Readiness & engineering diagnostics
    if (instances.length === 0) errors.push('Blueprint has no parts.');
    if (coreCount === 0) errors.push('Add a Core (Reactor, Torso Hull, Vehicle Chassis, or Cockpit).');
    if (wheels.length === 0 && tracks.length === 0 && legs.length === 0 && hovers.length === 0 && twrMax < 0.7) {
        warnings.push('No ground locomotion or lift thrusters — vehicle cannot move.');
    }
    if (powerDrawMW > powerGenMW * 1.15) {
        warnings.push(`Power deficit: draws ${powerDrawMW.toFixed(1)} MW vs ${powerGenMW.toFixed(1)} MW generated.`);
    }
    if (weapons.length === 0) warnings.push('Unarmed vehicle — add weapons to battle in the Proving Ground.');
    if (Math.abs(com[0]) > 0.65 && instances.length > 2) {
        warnings.push(`Lateral CoM offset (${com[0].toFixed(2)} m) — consider Mirror Symmetry [X].`);
    }

    let archetype = 'Custom Vehicle';
    if (twrHover >= 1.15 && safeMass < 12000) archetype = 'Agile VTOL Interceptor';
    else if (twrHover >= 1.05 && legs.length > 0) archetype = 'Flight-Capable Hybrid Mech';
    else if (twrHover >= 1.05) archetype = 'Heavy VTOL Gunship';
    else if (wheels.length >= 4 && weapons.some((w) => w.type === 'howitzer_artillery' || w.type === 'missile_pod')) archetype = 'Wheeled Mobile Artillery';
    else if (wheels.length >= 4) archetype = 'Armored Wheeled Mech';
    else if (tracks.length >= 2) archetype = 'Tracked Siege Platform';
    else if (legs.length >= 4) archetype = 'Multi-Legged Siege Walker';
    else if (legs.length >= 2 && twrMax >= 0.8) archetype = 'Jump-Capable Battle Mech';
    else if (legs.length >= 2) archetype = 'Heavy Bipedal Walker';
    else if (hovers.length > 0) archetype = 'Repulsor Hover Skimmer';

    const size = [bMax[0] - bMin[0], bMax[1] - bMin[1], bMax[2] - bMin[2]];
    const readiness = errors.length > 0 ? 'error' : warnings.length > 0 ? 'warn' : 'ready';

    return {
        blueprint: bp,
        palette,
        instances,
        instById,
        bounds: { min: bMin, max: bMax },
        size,
        groundOffset,
        telemetry: {
            partCount: (bp.parts || []).length,
            instanceCount: instances.length,
            totalMassKg: safeMass,
            massTons: safeMass / 1000,
            com,
            cot,
            col,
            armorHp,
            dragArea,
            wingAreaM2,
            hoverThrustN,
            hoverSkimThrustN,
            maxLiftThrustN,
            forwardThrustN,
            twrHover,
            twrSkim,
            twrMax,
            estMaxAirspeedMs,
            estMaxGroundSpeedMs,
            powerGenMW,
            powerDrawMW,
            netPowerMW,
            energyMJ,
            coolingMW,
            weaponHeatRateMW,
            gyroTorqueNm: effectiveGyroNm,
            inertia,
            agility,
            capabilities,
            fuelKg,
            groundDriveKW,
            wheelCount: wheels.length,
            trackCount: tracks.length,
            legCount: legs.length,
            skidCount: skids.length,
            hoverCount: hovers.length,
            thrusterCount: thrusters.length,
            turretCount: turrets.length,
            weaponCount: weapons.length,
            weaponGroups,
            supportPoly,
            stabilityMarginM,
            archetype,
        },
        groups: { wheels, tracks, legs, skids, hovers, thrusters, turrets, cradles, stabilizers, weapons },
        errors,
        warnings,
        readiness,
    };
}
