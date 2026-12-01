// lib/mech/compile.js — a blueprint of pieces (pieces.js) compiled into a mech.
//
// A blueprint is a tree of parts: { id, type, parentId, pos, rot, mirror,
// matGrade, paintSlot, customHex, params, weaponGroup }. A part's pos/rot are
// in its parent's mount frame: the parent piece's own frame, or, under a
// joint, the joint's output frame (its pivot, at angle 0). A part with
// `mirror` is twinned across the mech's YZ plane with everything mounted on
// it; the pieces are symmetric in their own x, so a twin is the same mesh in
// the reflected pose (qMirrorX) and its joints turn the mirrored way.
//
// The parts fall into segments, rigid groups split at the joints: segment 0
// is the body, each joint's output starts a segment carried by the one the
// joint is mounted in. What the mech is comes from how they are joined:
//   - a leg is the chain of joints from the body to a foot;
//   - a wheel steers when a swivel turning about the vertical carries it,
//     else it skid-steers with the wheels on the other side;
//   - a weapon aims with the joints between it and the body;
//   - thrusters lift, drive or jump by the way they point.
// And what it can do is what its budgets allow: its cost, its reactors'
// power against what its joints, wheels, thrusters and weapons draw, its
// legs' joint torque against its weight, its support and gyros against
// its height.
//
// Axes: +Y up, -Z forward, +X right. The mech frame's origin is on the
// ground under its root part, at rest.

import { buildPiece, getPieceDef, BALANCE } from "./pieces.js";
import { resolvePalette } from "./materials.js";

const G = 9.81;
const RHO_AIR = 1.225;

// ── Quaternion & vector math ([x, y, z, w]) ────────────────────────────────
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

/** The reflection across the YZ plane of a rotation: M R M = R([qx, -qy, -qz, qw]). */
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

export const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vLen = (a) => Math.hypot(a[0], a[1], a[2]);

/** A pose { pos, rot } composed with a child pose in its frame. */
export function poseMul(a, b) {
    return { pos: vAdd(a.pos, qRot(a.rot, b.pos)), rot: qNorm(qMul(a.rot, b.rot)) };
}

export function poseInv(a) {
    const ri = qConj(a.rot);
    return { pos: vScale(qRot(ri, a.pos), -1), rot: ri };
}

export function poseApply(a, p) { return vAdd(a.pos, qRot(a.rot, p)); }

const IDENT = { pos: [0, 0, 0], rot: [0, 0, 0, 1] };

// ── Blueprints ──────────────────────────────────────────────────────────────

function clonePart(p) {
    return {
        id: p.id,
        type: p.type,
        label: p.label || null,
        parentId: p.parentId || null,
        pos: (p.pos || [0, 0, 0]).slice(0, 3),
        rot: qNorm(p.rot || [0, 0, 0, 1]),
        mirror: !!p.mirror,
        matGrade: p.matGrade || null,
        paintSlot: p.paintSlot || null,
        customHex: p.customHex || null,
        weaponGroup: p.weaponGroup ?? 1,
        params: { ...(p.params || {}) },
    };
}

export function cloneBlueprint(bp) {
    return {
        version: 2,
        id: bp.id || 'custom',
        name: bp.name || 'Untitled Mech',
        notes: bp.notes || '',
        livery: { ...(bp.livery || { preset: 'vanguard' }) },
        parts: (bp.parts || []).map(clonePart),
    };
}

/** Cost classes the arena matches opponents by. */
export const COST_CLASSES = [
    { id: 'light', label: 'Light', max: 90000 },
    { id: 'medium', label: 'Medium', max: 180000 },
    { id: 'heavy', label: 'Heavy', max: 320000 },
    { id: 'assault', label: 'Assault', max: Infinity },
];

export function costClass(cost) {
    return COST_CLASSES.find((c) => cost <= c.max);
}

// ── Geometry helpers ────────────────────────────────────────────────────────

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

/** Distance of (x, z) inside a CCW hull's edges (> 0 inside), and its narrowest half-width. */
function supportMargin(hull, x, z) {
    if (hull.length < 3) return -1;
    let minD = Infinity;
    for (let i = 0; i < hull.length; i++) {
        const a = hull[i], b = hull[(i + 1) % hull.length];
        const ex = b[0] - a[0], ez = b[1] - a[1];
        const len = Math.hypot(ex, ez) || 1;
        const d = ((x - a[0]) * (-ez) + (z - a[1]) * ex) / len;
        if (d < minD) minD = d;
    }
    return minD;
}

function boxCorners(b) {
    const out = [];
    for (let k = 0; k < 8; k++) out.push([k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]]);
    return out;
}

/** A joint's rotation at `angles` ([a1, a2]) in its own frame. */
export function jointRot(joint, angles) {
    let q = qFromAxisAngle(joint.axis, angles[0] || 0);
    if (joint.axis2) q = qMul(q, qFromAxisAngle(joint.axis2, angles[1] || 0));
    return q;
}

/**
 * Segment frames in the mech frame for `angles` (Map key -> [a1, a2]; a
 * missing joint at rest). frames[i] is segment i's frame.
 */
export function forwardKinematics(compiled, angles) {
    const frames = new Array(compiled.segments.length);
    frames[0] = IDENT;
    for (const s of compiled.segments) {
        if (s.index === 0) continue;
        const j = s.joint;
        const a = (angles && angles.get(j.key)) || j.restAngles;
        frames[s.index] = poseMul(poseMul(frames[s.parent], s.base), { pos: [0, 0, 0], rot: jointRot(j.joint, a) });
    }
    return frames;
}

/** An instance's piece frame in the mech frame, given segment `frames`. */
export function instancePose(inst, frames) {
    return poseMul(frames[inst.seg], inst.segPose);
}

// ── Compile ─────────────────────────────────────────────────────────────────

export function compileMech(blueprint) {
    const bp = cloneBlueprint(blueprint || { parts: [] });
    const palette = resolvePalette(bp.livery);
    const errors = [], warnings = [];

    const byId = new Map();
    for (const p of bp.parts) {
        if (byId.has(p.id)) { errors.push(`Part id "${p.id}" is used twice.`); continue; }
        try { getPieceDef(p.type); } catch { errors.push(`Unknown piece "${p.type}" (${p.id}).`); continue; }
        byId.set(p.id, p);
    }
    const children = new Map();
    const roots = [];
    for (const p of byId.values()) {
        if (p.parentId && byId.has(p.parentId)) {
            if (!children.has(p.parentId)) children.set(p.parentId, []);
            children.get(p.parentId).push(p);
        } else {
            if (p.parentId) warnings.push(`${p.label || p.type} was mounted on a removed part: now loose.`);
            roots.push(p);
        }
    }
    if (roots.length === 0) {
        if (byId.size) errors.push('Every part is mounted on another: there is no root.');
        else errors.push('The blueprint is empty.');
    }
    if (roots.length > 1) warnings.push(`${roots.length - 1} part group(s) are not attached to the mech and are left out.`);
    const root = roots[0] || null;

    // Expand the tree into instances, twins included, in segments.
    const instances = [], instById = new Map();
    const segments = [{ index: 0, parent: -1, joint: null, base: IDENT, keys: [], depth: 0 }];
    const built = new Map();   // piece cache by type + params + paint
    const buildFor = (p) => {
        const k = `${p.type}|${p.matGrade}|${p.paintSlot}|${p.customHex}|${JSON.stringify(p.params)}`;
        let b = built.get(k);
        if (!b) {
            b = buildPiece(p.type, p.params, { palette, matGrade: p.matGrade || getPieceDef(p.type).defaultMat, paintSlot: p.paintSlot || getPieceDef(p.type).defaultPaint, customHex: p.customHex });
            built.set(k, b);
        }
        return b;
    };
    const visited = new Set();
    // `frame`: the mount frame children are placed in, relative to segment `seg`.
    const walk = (p, parentKey, seg, frame, twin, inMirror) => {
        if (!twin && visited.has(p.id)) { errors.push(`Part ${p.id} is mounted in a loop.`); return; }
        if (!twin) visited.add(p.id);
        const piece = buildFor(p);
        let local = { pos: p.pos, rot: p.rot };
        if (twin) local = { pos: [-p.pos[0], p.pos[1], p.pos[2]], rot: qMirrorX(p.rot) };
        const key = twin ? `${p.id}~m` : p.id;
        const inst = {
            key, partId: p.id, type: p.type, label: p.label || piece.label, cat: piece.cat,
            part: p, piece, twin, parentKey, seg,
            segPose: poseMul(frame, local),
            localPose: local,
            weaponGroup: p.weaponGroup ?? 1,
            massKg: piece.stats.massKg,
        };
        instances.push(inst);
        instById.set(key, inst);
        segments[seg].keys.push(key);
        let childSeg = seg, childFrame = inst.segPose;
        if (piece.joint) {
            const j = piece.joint;
            // A twin's joint turns the mirrored way: about x the same, about y or z the other.
            const sgn = (ax) => (twin && Math.abs(ax[0]) < 0.5 ? -1 : 1);
            const s1 = sgn(j.axis), s2 = j.axis2 ? sgn(j.axis2) : 1;
            const lim = (lo, hi, s) => (s > 0 ? [lo, hi] : [-hi, -lo]);
            const [min, max] = lim(j.min, j.max, s1);
            inst.joint = { ...j, min, max, rest: j.rest * s1, rest2: (j.rest2 || 0) * s2, cone: j.cone };
            inst.restAngles = [inst.joint.rest, inst.joint.rest2];
            const sIdx = segments.length;
            segments.push({
                index: sIdx, parent: seg, joint: inst,
                base: poseMul(inst.segPose, { pos: j.pivot, rot: [0, 0, 0, 1] }),
                keys: [], depth: segments[seg].depth + 1,
            });
            inst.outSeg = sIdx;
            childSeg = sIdx;
            childFrame = IDENT;
        }
        for (const c of children.get(p.id) || []) {
            walk(c, key, childSeg, childFrame, twin, inMirror || p.mirror);
            if (!twin && !inMirror && !p.mirror && c.mirror) walk(c, key, childSeg, childFrame, true, true);
        }
    };
    if (root) {
        walk(root, null, 0, { pos: [0, 0, 0], rot: [0, 0, 0, 1] }, false, false);
        if (root.mirror) warnings.push('The root part cannot be mirrored.');
    }

    const compiled = { blueprint: bp, palette, errors, warnings, instances, instById, segments };

    // Ground it: its lowest point at rest on y = 0.
    let frames = forwardKinematics(compiled, null);
    const corners = (inst, fr) => {
        const pose = instancePose(inst, fr);
        const pts = boxCorners(inst.piece.bounds).map((c) => poseApply(pose, c));
        if (inst.piece.geoOut) {
            const out = fr[inst.outSeg];
            for (const c of boxCorners(inst.piece.boundsOut)) pts.push(poseApply(out, c));
        }
        return pts;
    };
    let minY = Infinity;
    for (const inst of instances) for (const c of corners(inst, frames)) minY = Math.min(minY, c[1]);
    const ground = Number.isFinite(minY) ? -minY : 0;
    for (const key of segments[0].keys) {
        const inst = instById.get(key);
        inst.segPose = { pos: vAdd(inst.segPose.pos, [0, ground, 0]), rot: inst.segPose.rot };
    }
    for (const s of segments) if (s.parent === 0) s.base = { pos: vAdd(s.base.pos, [0, ground, 0]), rot: s.base.rot };
    compiled.groundOffset = ground;
    frames = forwardKinematics(compiled, null);
    compiled.restFrames = frames;

    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const inst of instances) {
        inst.restPose = instancePose(inst, frames);
        if (inst.joint) inst.restOut = frames[inst.outSeg];
        for (const c of corners(inst, frames)) {
            for (let a = 0; a < 3; a++) { bounds.min[a] = Math.min(bounds.min[a], c[a]); bounds.max[a] = Math.max(bounds.max[a], c[a]); }
        }
    }
    if (!instances.length) { bounds.min = [-1, 0, -1]; bounds.max = [1, 2, 1]; }
    compiled.bounds = bounds;
    compiled.size = [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]];
    compiled.extent = Math.max(...compiled.size);

    // ── What it is made of ──────────────────────────────────────────────────
    const groups = { joints: [], legs: [], wheels: [], weapons: [], thrusters: [], reactors: [], batteries: [], gyros: [], cockpits: [] };
    let massKg = 0, cost = 0, armorHp = 0, comSum = [0, 0, 0], wingAreaM2 = 0;
    const segMass = segments.map(() => ({ massKg: 0, com: [0, 0, 0] }));
    for (const inst of instances) {
        const st = inst.piece.stats;
        massKg += st.massKg; cost += st.cost; armorHp += st.armor;
        wingAreaM2 += st.wingAreaM2 || 0;
        const b = inst.piece.bounds;
        const c = poseApply(inst.restPose, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]);
        comSum = vAdd(comSum, vScale(c, st.massKg));
        const sm = segMass[inst.seg];
        sm.massKg += st.massKg; sm.com = vAdd(sm.com, vScale(c, st.massKg));
        const role = inst.piece.role;
        if (inst.joint && inst.joint.kind !== 'spin') groups.joints.push(inst);
        if (role === 'wheel') groups.wheels.push(inst);
        if (role === 'weapon') groups.weapons.push(inst);
        if (role === 'thruster') groups.thrusters.push(inst);
        if (role === 'reactor') groups.reactors.push(inst);
        if (role === 'battery') groups.batteries.push(inst);
        if (role === 'gyro') groups.gyros.push(inst);
        if (role === 'cockpit') groups.cockpits.push(inst);
    }
    for (const sm of segMass) if (sm.massKg > 0) sm.com = vScale(sm.com, 1 / sm.massKg);
    segments.forEach((s, i) => { s.massKg = segMass[i].massKg; s.com = segMass[i].com; });
    const com = massKg > 0 ? vScale(comSum, 1 / massKg) : [0, 1, 0];
    const weightN = massKg * G;

    // The joints from the body down to a segment.
    const chainTo = (seg) => {
        const out = [];
        for (let s = seg; s > 0; s = segments[s].parent) out.unshift(segments[s].joint);
        return out;
    };
    const roleOf = new Map();

    // Legs: the chain of joints from the body to each foot.
    for (const inst of instances) {
        if (inst.piece.role !== 'foot') continue;
        const chain = chainTo(inst.seg).filter((j) => j.joint.kind !== 'spin');
        const contact = poseApply(inst.restPose, inst.piece.contact);
        const leg = {
            foot: inst, chain, contact,
            hip: chain.length ? poseApply(frames[chain[0].outSeg], [0, 0, 0]) : contact,
            side: Math.sign(contact[0]) || 0,
            footLen: inst.piece.params.length, footWidth: inst.piece.params.width,
        };
        leg.length = vLen(vSub(leg.hip, contact));
        if (!chain.length) leg.fixed = true;
        // The last joint is an ankle (it keeps the sole flat) when the foot is
        // mounted on it and near it, a short way down the leg.
        const last = chain[chain.length - 1];
        if (chain.length >= 3 && last.outSeg === inst.seg
            && vLen(vSub(poseApply(frames[last.outSeg], [0, 0, 0]), contact)) < 0.3 * leg.length) leg.ankle = last;
        for (const j of chain) roleOf.set(j.key, 'leg');
        groups.legs.push(leg);
    }
    const walkLegs = groups.legs.filter((l) => !l.fixed && l.chain.length >= 2);
    for (const l of groups.legs) if (!l.fixed && l.chain.length < 2) {
        warnings.push(`A ${l.foot.label} hangs on one joint: a leg needs two or more to step.`);
    }

    // Wheels: steered by a swivel above them turning about the vertical.
    for (const w of groups.wheels) {
        const chain = chainTo(w.seg);
        let steer = null;
        for (const j of chain) {
            if (j.joint.kind !== 'swivel') continue;
            const axisW = qRot(frames[j.outSeg].rot, j.joint.axis);
            if (Math.abs(axisW[1]) > 0.8) steer = j;
        }
        if (steer) roleOf.set(steer.key, 'steer');
        const out = frames[w.outSeg];
        w.wheelInfo = {
            hub: poseApply(out, [0, 0, 0]),
            axle: qRot(out.rot, [0, 1, 0]),
            radius: w.piece.wheel.radius, width: w.piece.wheel.width, motorKW: w.piece.wheel.motorKW,
            steer: steer ? steer.key : null,
            steerSign: steer ? Math.sign(qRot(frames[steer.outSeg].rot, steer.joint.axis)[1]) : 1,
        };
        w.wheelInfo.side = Math.sign(w.wheelInfo.hub[0]) || 1;
    }
    const steerable = groups.wheels.some((w) => w.wheelInfo.steer);

    // Weapons aim with the joints above them that nothing else drives.
    for (const w of groups.weapons) {
        w.aimChain = chainTo(w.seg).filter((j) => !roleOf.has(j.key) && j.joint.kind !== 'spin');
        for (const j of w.aimChain) if (!roleOf.has(j.key)) roleOf.set(j.key, 'aim');
        const muzzle = w.piece.muzzle || [0, 0, -1];
        w.muzzleRest = poseApply(w.restPose, muzzle);
    }
    for (const j of groups.joints) j.role = roleOf.get(j.key) || 'idle';

    // Thrusters: the way each pushes at rest.
    let liftN = 0, fwdN = 0, sideN = 0;
    for (const t of groups.thrusters) {
        const f = qRot(t.restPose.rot, t.piece.thruster.dir);
        t.thrustDir = f;
        const n = t.piece.thruster.thrustKN * 1000;
        liftN += n * Math.max(0, f[1]);
        fwdN += n * Math.max(0, -f[2]);
        sideN += n * Math.abs(f[0]) * 0.5;
    }

    // ── Budgets ─────────────────────────────────────────────────────────────
    const sumStat = (list, k) => list.reduce((s, i) => s + (i.piece.stats[k] || 0), 0);
    const supplyMW = sumStat(groups.reactors, 'powerMW');
    const storeMJ = sumStat(groups.batteries, 'storeMJ') + groups.reactors.length * 4;
    const idleMW = instances.reduce((s, i) => s + (i.piece.stats.idleMW || 0), 0);
    const legDrawMW = walkLegs.reduce((s, l) => s + l.chain.reduce((t, j) => t + j.piece.stats.drawMW * 0.45, 0), 0);
    const wheelDrawMW = sumStat(groups.wheels, 'drawMW');
    const aimDrawMW = groups.joints.filter((j) => j.role === 'aim' || j.role === 'steer').reduce((s, j) => s + j.piece.stats.drawMW * 0.3, 0);
    const weaponDrawMW = sumStat(groups.weapons, 'drawMW');
    const thrustDrawMW = sumStat(groups.thrusters, 'drawMW');
    const gyroDrawMW = sumStat(groups.gyros, 'drawMW');
    const moveMW = idleMW + legDrawMW + wheelDrawMW + aimDrawMW + gyroDrawMW * 0.5;
    const combatMW = moveMW + weaponDrawMW;
    const peakMW = combatMW + thrustDrawMW;

    // Legs: each joint's torque holding the walking load at the foot.
    const legLoadN = walkLegs.length ? weightN / Math.max(1, Math.ceil(walkLegs.length / 2)) : 0;
    let legLoad = 0, weakest = null;
    for (const leg of walkLegs) {
        for (const j of leg.chain) {
            const p = poseApply(frames[j.outSeg], [0, 0, 0]);
            const axes = [qRot(frames[j.outSeg].rot, j.joint.axis)];
            if (j.joint.axis2) axes.push(qRot(frames[j.outSeg].rot, j.joint.axis2));
            const r = vSub(leg.contact, p);
            // A step swings the foot about a fifth of the leg out from under the joint.
            const swing = 0.2 * leg.length;
            let need = 0;
            for (const a of axes) {
                const tq = Math.abs(vDot(vCross(r, [0, legLoadN, 0]), a));
                const reach = Math.hypot(vCross(a, [0, 1, 0])[0], vCross(a, [0, 1, 0])[2]);
                need = Math.max(need, tq + legLoadN * swing * reach);
            }
            const ratio = need / Math.max(1, j.piece.stats.torqueKNm * 1000);
            j.loadRatio = Math.max(j.loadRatio || 0, ratio);
            if (ratio > legLoad) { legLoad = ratio; weakest = j; }
        }
    }

    // Support: the hull of the feet and wheels on the ground.
    const supportPts = [];
    for (const leg of groups.legs) {
        const f = leg.foot.restPose, hl = leg.footLen / 2, hw = leg.footWidth / 2;
        for (const [x, z] of [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]]) {
            const p = poseApply(f, [x, leg.foot.piece.contact[1], z]);
            supportPts.push([p[0], p[2]]);
        }
    }
    for (const w of groups.wheels) {
        const h = w.wheelInfo.hub;
        supportPts.push([h[0], h[2] - w.wheelInfo.radius * 0.3], [h[0], h[2] + w.wheelInfo.radius * 0.3]);
    }
    const support = hull2D(supportPts);
    const supportMarginM = support.length >= 3 ? supportMargin(support, com[0], com[2]) : -1;
    let halfX = 0, halfZ = 0;
    for (const [x, z] of support) { halfX = Math.max(halfX, Math.abs(x - com[0])); halfZ = Math.max(halfZ, Math.abs(z - com[2])); }
    const gyroNm = sumStat(groups.gyros, 'gyroKNm') * 1000;
    // Righting torque: the weight over the support's narrower half, and gyros.
    const rightingNm = weightN * Math.max(0, Math.min(halfX, halfZ)) + gyroNm;
    const tippingNm = weightN * Math.max(0.15, com[1]) * 0.25;   // a quarter-g shove at the CoM

    // Locomotion and speeds.
    const motorKW = groups.wheels.reduce((s, w) => s + w.wheelInfo.motorKW, 0);
    const frontalM2 = Math.max(0.5, (bounds.max[0] - bounds.min[0]) * (bounds.max[1] - bounds.min[1]) * 0.7);
    let wheelSpeedMs = 0;
    if (groups.wheels.length >= 2 && motorKW > 0) {
        const P = motorKW * 1000 * 0.85;
        for (let v = 1; v < 120; v += 0.25) {
            if ((0.03 * weightN + 0.5 * RHO_AIR * 0.9 * frontalM2 * v * v) * v > P) { wheelSpeedMs = v; break; }
            wheelSpeedMs = v;
        }
    }
    const legLenM = walkLegs.length ? walkLegs.reduce((s, l) => s + l.length, 0) / walkLegs.length : 0;
    const legPenalty = Math.max(0.25, Math.min(1, 1.5 - 0.5 * legLoad));
    const walkSpeedMs = walkLegs.length >= 2 ? 1.2 * Math.sqrt(G * legLenM) * legPenalty * (walkLegs.length >= 4 ? 0.9 : 1) : 0;
    const twr = weightN > 0 ? liftN / weightN : 0;

    // Capabilities and a name for what it is.
    const caps = [];
    if (walkLegs.length >= 2) caps.push('walk');
    if (groups.wheels.length >= 2) caps.push(steerable ? 'drive' : 'skid');
    if (twr > 1.05) caps.push('hover'); else if (twr > 0.35) caps.push('jump');
    if (fwdN > weightN * 0.2) caps.push('boost');
    if (groups.weapons.some((w) => w.aimChain.length)) caps.push('aim');
    let archetype = 'Static emplacement';
    if (caps.includes('hover') && !walkLegs.length && !groups.wheels.length) archetype = 'VTOL gunship';
    else if (walkLegs.length) {
        const n = walkLegs.length;
        archetype = n === 2 ? 'Biped walker' : n === 3 ? 'Tripod walker' : n === 4 ? 'Quad walker' : n === 6 ? 'Hexapod' : `${n}-legged walker`;
        if (caps.includes('hover')) archetype += ' (flight-capable)';
        else if (caps.includes('jump')) archetype += ' (jump jets)';
    } else if (groups.wheels.length) {
        archetype = steerable ? `Wheeled ${groups.wheels.length}×${groups.wheels.filter((w) => w.wheelInfo.motorKW > 0).length}` : 'Skid-steer crawler';
        if (caps.includes('hover')) archetype += ' (flight-capable)';
    } else if (caps.includes('jump')) archetype = 'Hopper';

    // ── Validation ──────────────────────────────────────────────────────────
    if (instances.length && !groups.cockpits.length) errors.push('No cockpit: every mech needs one to be piloted.');
    if (instances.length && !groups.reactors.length) errors.push('No reactor: nothing powers the joints, wheels or weapons.');
    if (instances.length && !walkLegs.length && groups.wheels.length < 2 && twr < 1.05) {
        warnings.push('It cannot move: give it legs (joints down to feet), two or more wheels, or thrusters lifting more than its weight.');
    }
    if (supplyMW > 0 && moveMW > supplyMW) {
        warnings.push(`Moving draws ${moveMW.toFixed(1)} MW of ${supplyMW.toFixed(1)} MW: it moves at ${Math.round(100 * supplyMW / moveMW)}% once the batteries run down.`);
    }
    if (supplyMW > 0 && combatMW > supplyMW && moveMW <= supplyMW) {
        warnings.push(`Moving and firing draws ${combatMW.toFixed(1)} MW of ${supplyMW.toFixed(1)} MW: weapons reload slower on a flat battery.`);
    }
    if (legLoad > 1 && weakest) {
        warnings.push(`The legs' ${weakest.label} carries ${Math.round(legLoad * 100)}% of its torque walking: the mech sags and slows${legLoad > 2 ? ', and cannot stand' : ''}.`);
    }
    if (walkLegs.length && supportMarginM < 0 && gyroNm < tippingNm) {
        warnings.push('It stands outside its feet and has too little gyro to hold it: it will topple. Widen the feet or add a gyro.');
    }
    for (const w of groups.wheels) {
        if (w.piece.joint && Math.abs(w.wheelInfo.axle[1]) > 0.6) warnings.push(`${w.label}'s axle points up or down: it will not roll.`);
    }
    if (groups.weapons.length && !caps.includes('aim')) warnings.push('No weapon has a joint to aim with: they fire where the body faces.');
    // A weapon fires along its own -Z: one turned up, down or back fires there (its shots come down on the mech, or strike at its feet).
    const misaimed = new Set();
    for (const w of groups.weapons) {
        const f = qRot(w.restPose.rot, [0, 0, -1]);
        const way = f[1] > 0.6 ? 'straight up: its shots come back down on the mech' : f[1] < -0.6 ? 'into the ground at its feet' : f[2] > 0.2 ? 'backward' : null;
        if (way && !misaimed.has(w.partId)) {
            misaimed.add(w.partId);
            warnings.push(`${w.label} fires ${way}. Turn it to face forward (its -Z).`);
        }
    }
    // A shot is drawn from the store at once, so a weapon whose shot is more than the store holds never fires.
    const starved = new Set();
    for (const w of groups.weapons) {
        const ws = w.piece.weapon, need = ws.shotMJ * (ws.salvo || 1);
        if (need > storeMJ && !starved.has(w.partId)) {
            starved.add(w.partId);
            warnings.push(`${w.label} takes ${need.toFixed(1)} MJ a shot and the store holds ${storeMJ.toFixed(0)} MJ: it cannot fire. Add a battery.`);
        }
    }

    const ccls = costClass(cost);
    compiled.groups = groups;
    compiled.legs = groups.legs;
    compiled.walkLegs = walkLegs;
    compiled.support = support;
    compiled.telemetry = {
        totalMassKg: massKg, massTons: massKg / 1000, cost, costClass: ccls.id, costClassLabel: ccls.label,
        armorHp, com, instanceCount: instances.length, partCount: byId.size,
        supplyMW, storeMJ, idleMW, moveMW, combatMW, peakMW, weaponDrawMW, thrustDrawMW,
        powerMargin: supplyMW - combatMW,
        legLoad, weakestJoint: weakest ? weakest.key : null, legLenM, legCount: walkLegs.length,
        wheelCount: groups.wheels.length, steerable, motorKW,
        walkSpeedMs, wheelSpeedMs, topSpeedMs: Math.max(walkSpeedMs, wheelSpeedMs),
        liftN, fwdN, sideN, twr, twrHover: twr, wingAreaM2,
        frontalM2, dragArea: frontalM2 * 0.9,
        supportMarginM, rightingNm, tippingNm, gyroNm,
        weaponCount: groups.weapons.length,
        capabilities: caps, archetype,
        height: bounds.max[1] - bounds.min[1],
    };
    compiled.readiness = {
        ok: errors.length === 0,
        mobile: caps.includes('walk') || caps.includes('drive') || caps.includes('skid') || caps.includes('hover'),
        powered: supplyMW > 0 && moveMW <= supplyMW,
        armed: groups.weapons.length > 0,
        stable: !(walkLegs.length && supportMarginM < 0 && gyroNm < tippingNm),
    };
    return compiled;
}

export { BALANCE };
