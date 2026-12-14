// VRM 1.0 (`VRMC_springBone`) & VRM 0.x (`secondaryAnimation`) Verlet physics
// solver for hair, ribbons, skirts, and dangling accessories with sphere &
// capsule bone-attached colliders.

function v3Sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function v3Add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function v3Scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function v3Dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function v3Len(a) { return Math.hypot(a[0], a[1], a[2]); }
function v3Norm(a) {
    const l = v3Len(a);
    return l > 1e-7 ? [a[0] / l, a[1] / l, a[2] / l] : [0, -1, 0];
}

function qMul(a, b) {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ];
}

function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }

function qRotate(q, v) {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const ux = 2 * (qy * v[2] - qz * v[1]);
    const uy = 2 * (qz * v[0] - qx * v[2]);
    const uz = 2 * (qx * v[1] - qy * v[0]);
    return [
        v[0] + qw * ux + (qy * uz - qz * uy),
        v[1] + qw * uy + (qz * ux - qx * uz),
        v[2] + qw * uz + (qx * uy - qy * ux),
    ];
}

function qFromTo(from, to) {
    const f = v3Norm(from);
    const t = v3Norm(to);
    const d = Math.max(-1, Math.min(1, v3Dot(f, t)));
    if (d > 0.999999) return [0, 0, 0, 1];
    if (d < -0.999999) {
        let ax = Math.abs(f[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        const c = [
            f[1] * ax[2] - f[2] * ax[1],
            f[2] * ax[0] - f[0] * ax[2],
            f[0] * ax[1] - f[1] * ax[0],
        ];
        const n = v3Norm(c);
        return [n[0], n[1], n[2], 0];
    }
    const cx = f[1] * t[2] - f[2] * t[1];
    const cy = f[2] * t[0] - f[0] * t[2];
    const cz = f[0] * t[1] - f[1] * t[0];
    const w = 1 + d;
    const len = Math.hypot(cx, cy, cz, w);
    return [cx / len, cy / len, cz / len, w / len];
}

function matTransformPoint(m, p) {
    return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
}

function matToQuat(m) {
    const sx = Math.hypot(m[0], m[1], m[2]) || 1;
    const sy = Math.hypot(m[4], m[5], m[6]) || 1;
    const sz = Math.hypot(m[8], m[9], m[10]) || 1;
    const m00 = m[0] / sx, m10 = m[1] / sx, m20 = m[2] / sx;
    const m01 = m[4] / sy, m11 = m[5] / sy, m21 = m[6] / sy;
    const m02 = m[8] / sz, m12 = m[9] / sz, m22 = m[10] / sz;
    const tr = m00 + m11 + m22;
    let x, y, z, w;
    if (tr > 0) {
        const s = Math.sqrt(tr + 1) * 2;
        w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
    } else if (m00 > m11 && m00 > m22) {
        const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
        w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
    } else if (m11 > m22) {
        const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
        w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
    } else {
        const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
        w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
    }
    const len = Math.hypot(x, y, z, w) || 1;
    return [x / len, y / len, z / len, w / len];
}

export class SpringBoneWorld {
    constructor(vrmJson, nodes, worldMats) {
        this.joints = [];
        this.colliders = [];
        this.colliderGroups = [];
        this.wind = [0, 0, 0];
        this.stiffnessScale = 1.0;
        this.breezeStrength = 0.0;

        const sb1 = vrmJson?.extensions?.VRMC_springBone;
        if (sb1) {
            this._initVrm1(sb1, nodes, worldMats);
        } else if (vrmJson?.extensions?.VRM?.secondaryAnimation) {
            this._initVrm0(vrmJson.extensions.VRM.secondaryAnimation, nodes, worldMats);
        }
    }

    _initVrm1(sb, nodes, worldMats) {
        for (const c of sb.colliders || []) {
            const shape = c.shape || {};
            if (shape.sphere) {
                this.colliders.push({
                    node: c.node,
                    kind: 'sphere',
                    offset: shape.sphere.offset || [0, 0, 0],
                    radius: shape.sphere.radius || 0.05,
                });
            } else if (shape.capsule) {
                this.colliders.push({
                    node: c.node,
                    kind: 'capsule',
                    offset: shape.capsule.offset || [0, 0, 0],
                    tail: shape.capsule.tail || [0, 0.1, 0],
                    radius: shape.capsule.radius || 0.05,
                });
            }
        }
        for (const cg of sb.colliderGroups || []) {
            this.colliderGroups.push(cg.colliders || []);
        }
        for (const sp of sb.springs || []) {
            const cIds = [];
            for (const gIdx of sp.colliderGroups || []) {
                for (const ci of this.colliderGroups[gIdx] || []) cIds.push(ci);
            }
            const js = sp.joints || [];
            for (let i = 0; i < js.length; i++) {
                const j = js[i];
                const nodeIdx = j.node;
                if (nodeIdx == null || !nodes[nodeIdx]) continue;
                const childIdx = (i + 1 < js.length) ? js[i + 1].node : (nodes[nodeIdx].children[0] ?? -1);
                this._addJoint(nodeIdx, childIdx, {
                    hitRadius: j.hitRadius ?? 0.02,
                    stiffness: j.stiffness ?? 1.0,
                    gravityPower: j.gravityPower ?? 0.0,
                    gravityDir: j.gravityDir || [0, -1, 0],
                    dragForce: j.dragForce ?? 0.4,
                    colliders: cIds,
                }, nodes, worldMats);
            }
        }
    }

    _initVrm0(sa, nodes, worldMats) {
        const groupMap = [];
        for (const cg of sa.colliderGroups || []) {
            const ids = [];
            for (const c of cg.colliders || []) {
                ids.push(this.colliders.length);
                const off = c.offset || { x: 0, y: 0, z: 0 };
                this.colliders.push({
                    node: cg.node,
                    kind: 'sphere',
                    offset: [off.x || 0, off.y || 0, off.z || 0],
                    radius: c.radius || 0.05,
                });
            }
            groupMap.push(ids);
        }
        for (const bg of sa.boneGroups || []) {
            const cIds = [];
            for (const gIdx of bg.colliderGroups || []) {
                for (const ci of groupMap[gIdx] || []) cIds.push(ci);
            }
            const gDir = bg.gravityDir ? [bg.gravityDir.x || 0, bg.gravityDir.y || -1, bg.gravityDir.z || 0] : [0, -1, 0];
            for (const rootIdx of bg.bones || []) {
                const stack = [rootIdx];
                while (stack.length) {
                    const ni = stack.pop();
                    if (!nodes[ni]) continue;
                    const ch = nodes[ni].children;
                    const childIdx = ch.length ? ch[0] : -1;
                    this._addJoint(ni, childIdx, {
                        hitRadius: bg.hitRadius ?? 0.02,
                        stiffness: bg.stiffiness ?? bg.stiffness ?? 1.0,
                        gravityPower: bg.gravityPower ?? 0.0,
                        gravityDir: gDir,
                        dragForce: bg.dragForce ?? 0.4,
                        colliders: cIds,
                    }, nodes, worldMats);
                    for (const c of ch) stack.push(c);
                }
            }
        }
    }

    _addJoint(nodeIdx, childIdx, cfg, nodes, worldMats) {
        const wm = worldMats[nodeIdx];
        const head = [wm[12], wm[13], wm[14]];
        let tail;
        if (childIdx >= 0 && worldMats[childIdx]) {
            const cm = worldMats[childIdx];
            tail = [cm[12], cm[13], cm[14]];
        } else {
            tail = v3Add(head, [0, -0.07, 0]);
        }
        const boneLen = Math.max(v3Len(v3Sub(tail, head)), 0.02);
        const qWorld = matToQuat(wm);
        const boneAxis = v3Norm(qRotate(qConj(qWorld), v3Sub(tail, head)));
        const restLocalR = Array.from(nodes[nodeIdx].rotation);

        this.joints.push({
            nodeIdx,
            parentIdx: nodes[nodeIdx].parent,
            boneLen,
            boneAxis,
            restLocalR,
            prevTail: tail.slice(),
            currTail: tail.slice(),
            hitRadius: cfg.hitRadius,
            stiffness: cfg.stiffness,
            gravityPower: cfg.gravityPower,
            gravityDir: v3Norm(cfg.gravityDir),
            dragForce: Math.max(0.05, Math.min(0.99, cfg.dragForce)),
            colliders: cfg.colliders,
        });
    }

    reset(worldMats) {
        for (const j of this.joints) {
            const wm = worldMats[j.nodeIdx];
            const head = [wm[12], wm[13], wm[14]];
            const qWorld = matToQuat(wm);
            const tail = v3Add(head, v3Scale(qRotate(qWorld, j.boneAxis), j.boneLen));
            j.prevTail = tail.slice();
            j.currTail = tail.slice();
        }
    }

    step(dt, nodes, localR, worldMats, updateWorldMats) {
        if (!this.joints.length) return;
        const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);

        // Precompute world collider shapes
        const worldCols = this.colliders.map((c) => {
            const wm = worldMats[c.node];
            if (!wm) return null;
            const head = matTransformPoint(wm, c.offset);
            if (c.kind === 'capsule') {
                return { kind: 'capsule', head, tail: matTransformPoint(wm, c.tail), radius: c.radius };
            }
            return { kind: 'sphere', head, radius: c.radius };
        });

        for (const j of this.joints) {
            const wm = worldMats[j.nodeIdx];
            const pm = j.parentIdx >= 0 ? worldMats[j.parentIdx] : null;
            const head = [wm[12], wm[13], wm[14]];
            const parentQ = pm ? matToQuat(pm) : [0, 0, 0, 1];
            const restWorldQ = qMul(parentQ, j.restLocalR);
            const restDir = qRotate(restWorldQ, j.boneAxis);

            // Verlet integration (with optional gentle studio breeze & live stiffness scale)
            const tNow = performance.now() * 0.001;
            const breeze = this.breezeStrength > 0.001
                ? [Math.sin(tNow * 1.7 + j.nodeIdx * 0.5) * this.breezeStrength, 0,
                   Math.cos(tNow * 1.1 + j.nodeIdx * 0.3) * this.breezeStrength * 0.5]
                : [0, 0, 0];
            const vel = v3Scale(v3Sub(j.currTail, j.prevTail), 1.0 - j.dragForce);
            const stiffForce = v3Scale(restDir, j.stiffness * this.stiffnessScale * h);
            const gravForce = v3Scale(v3Add(v3Scale(j.gravityDir, j.gravityPower), v3Add(this.wind, breeze)), h);
            let nextTail = v3Add(v3Add(j.currTail, vel), v3Add(stiffForce, gravForce));

            // Length constraint
            nextTail = v3Add(head, v3Scale(v3Norm(v3Sub(nextTail, head)), j.boneLen));

            // Collider resolution
            for (const ci of j.colliders) {
                const col = worldCols[ci];
                if (!col) continue;
                const minDist = col.radius + j.hitRadius;
                let closest = col.head;
                if (col.kind === 'capsule') {
                    const ab = v3Sub(col.tail, col.head);
                    const ab2 = v3Dot(ab, ab);
                    const t = ab2 > 1e-8 ? Math.max(0, Math.min(1, v3Dot(v3Sub(nextTail, col.head), ab) / ab2)) : 0;
                    closest = v3Add(col.head, v3Scale(ab, t));
                }
                const diff = v3Sub(nextTail, closest);
                const dist = v3Len(diff);
                if (dist < minDist) {
                    const pushed = v3Add(closest, v3Scale(v3Norm(diff), minDist));
                    nextTail = v3Add(head, v3Scale(v3Norm(v3Sub(pushed, head)), j.boneLen));
                }
            }

            j.prevTail = j.currTail;
            j.currTail = nextTail;

            // Compute new local rotation aligning restDir -> (nextTail - head)
            const curDir = v3Norm(v3Sub(nextTail, head));
            const deltaWorldQ = qFromTo(restDir, curDir);
            const newWorldQ = qMul(deltaWorldQ, restWorldQ);
            localR[j.nodeIdx] = qMul(qConj(parentQ), newWorldQ);
        }
        updateWorldMats();
    }
}
