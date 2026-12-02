// lib/mech/legs.js — a walker's legs as bodies in its bro.dynamics world.
//
// Every segment a leg owns is a body of its pieces' boxes (carrying `massShare`
// of their weight), joined to the one above it at its joint: a hinge or swivel
// is a hinge servo toward the angle the gait and IK ask for, a ball joint a
// ball servo toward the turn they ask for (World.setJointRotation), each stiff
// and fast with no more torque than its piece is rated for times the drive's
// strength: legs strong for their load snap to where they are sent and hold
// there; overloaded ones sag and buckle. A foot set down can grip what it
// stands on (pinned to the world at its sole, tearing loose past its grip), so
// it holds on a street, a roof's edge or a wall's face until it is lifted,
// struck off, or what is under it goes.

import { qMul, qRot, qConj, poseMul, poseApply, jointRot, vSub } from "./compile.js";

// A servo's stiffness (Hz) and damping (1: critical).
const HERTZ = 30, DAMPING = 1;

export class LegRig {
    /**
     * `body` is the mech's world pose at its rest frames; `chassis` the hull body the legs
     * hang from; `layers` / `mask` what the legs are and touch.
     */
    constructor(world, compiled, { body, chassis, layers, mask, friction = 1.4, massShare = 1 }) {
        this.world = world;
        this.c = compiled;
        this.chassis = chassis;
        const segs = compiled.segments, rest = compiled.restFrames;
        // The segments the legs own: each walk leg's, from its first joint down.
        this.legOf = new Map();
        const own = (s, leg) => {
            this.legOf.set(s, leg);
            for (const t of segs) if (t.parent === s) own(t.index, leg);
        };
        for (const leg of compiled.walkLegs) own(leg.chain[0].outSeg, leg);

        // Each owned segment's boxes, in its own frame.
        const parts = new Map();
        const add = (s, b, pose, m) => {
            if (!parts.has(s)) parts.set(s, []);
            parts.get(s).push({
                center: poseApply(pose, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]),
                rotation: pose.rot, mass: Math.max(1, m * massShare),
                half: [Math.max(0.05, (b.max[0] - b.min[0]) / 2), Math.max(0.05, (b.max[1] - b.min[1]) / 2), Math.max(0.05, (b.max[2] - b.min[2]) / 2)],
            });
        };
        const IDENT = { pos: [0, 0, 0], rot: [0, 0, 0, 1] };
        for (const inst of compiled.instances) {
            const m = inst.piece.stats.massKg, split = inst.piece.geoOut ? 0.5 : 1;
            if (this.legOf.has(inst.seg)) add(inst.seg, inst.piece.bounds, inst.segPose, m * split);
            if (inst.piece.geoOut && this.legOf.has(inst.outSeg)) add(inst.outSeg, inst.piece.boundsOut, IDENT, m * 0.5);
        }

        const world_ = (p) => poseMul(body, p);
        this.bodies = new Map();
        for (const s of this.legOf.keys()) {
            const f = world_(rest[s]);
            const ps = parts.get(s) || [{ center: [0, 0, 0], rotation: [0, 0, 0, 1], half: [0.06, 0.06, 0.06], mass: 5 }];
            this.bodies.set(s, world.addCompound({
                position: f.pos, rotation: f.rot, parts: ps, friction, restitution: 0.02,
                linearDamping: 0.05, angularDamping: 0.4, layers, mask,
            }));
        }

        // The joints: a servo per degree of freedom of a leg's chain; anything else in a leg
        // (a spun piece) welded where it is.
        this.servos = new Map();   // joint key -> { kind: 'hinge' | 'ball', id, ... }
        this.welds = [];
        const chainKeys = new Set(compiled.walkLegs.flatMap((l) => l.chain.map((j) => j.key)));
        for (const s of this.legOf.keys()) {
            const seg = segs[s], inst = seg.joint;
            const a = this.bodies.get(seg.parent) ?? chassis, b = this.bodies.get(s);
            const pre = world_(poseMul(rest[seg.parent], seg.base));
            if (!chainKeys.has(inst.key)) {
                this.welds.push(world.addJoint({ kind: 'weld', a, b, anchor: pre.pos }));
                continue;
            }
            const J = inst.joint, r = inst.restAngles;
            const torque = Math.max(1000, inst.piece.stats.torqueKNm * 1000);
            const limits = (d) => {
                const lo = d === 0 ? J.min : -(J.cone ?? Math.PI), hi = d === 0 ? J.max : (J.cone ?? Math.PI);
                return Number.isFinite(lo) && Number.isFinite(hi) ? { lower: lo - r[d], upper: hi - r[d] } : {};
            };
            const hinge = (ja, jb, axis, d) => world.addJoint({
                kind: 'hinge', a: ja, b: jb, anchor: pre.pos, axis, ...limits(d),
                target: 0, hertz: HERTZ, damping: DAMPING, maxSpring: torque,
            });
            if (!J.axis2) {
                this.servos.set(inst.key, { kind: 'hinge', id: hinge(a, b, qRot(pre.rot, J.axis), 0), rest: r[0], torque });
            } else {
                // A ball joint, sprung toward its turn from rest in the parent's frame: the joint's
                // base turned by jointRot(angles) jointRot(rest)⁻¹.
                this.servos.set(inst.key, {
                    kind: 'ball', id: world.addJoint({ kind: 'ball', a, b, anchor: pre.pos }),
                    joint: J, rest: r.slice(), restQ: jointRot(J, r), base: seg.base.rot, torque,
                });
            }
        }

        // Each foot: its body, and where it touches in that body's frame.
        this.feet = compiled.walkLegs.map((leg) => ({
            leg, body: this.bodies.get(leg.foot.seg),
            contact: poseApply(leg.foot.segPose, leg.foot.piece.contact),
            grip: null, gripAt: null,
        }));
    }

    /** Send every servo toward `art`'s angles with `strength` times its rated torque. */
    drive(art, strength = 1, hertz = HERTZ) {
        for (const [key, s] of this.servos) {
            const a = art.get(key);
            if (s.kind === 'hinge') {
                this.world.setJointTarget(s.id, a[0] - s.rest, hertz, DAMPING, s.torque * strength, true);
            } else {
                const turn = qMul(jointRot(s.joint, a), qConj(s.restQ));
                this.world.setJointRotation(s.id, qMul(qMul(s.base, turn), qConj(s.base)), hertz, DAMPING, s.torque * strength, true);
            }
        }
    }

    /**
     * Each leg segment's frame in the frame of `hull` ({pos, rot}, the hull body's pose): the
     * legs as they stand, for the picture.
     */
    framesIn(hull, frames) {
        const inv = qConj(hull.rot);
        for (const [s, b] of this.bodies) {
            const p = this.world.pose(b);
            frames[s] = { pos: qRot(inv, vSub([p[0], p[1], p[2]], hull.pos)), rot: qMul(inv, [p[3], p[4], p[5], p[6]]) };
        }
        return frames;
    }

    /** Foot i's contact point in the world. */
    footAt(i) {
        const f = this.feet[i], p = this.world.pose(f.body);
        return poseApply({ pos: [p[0], p[1], p[2]], rot: [p[3], p[4], p[5], p[6]] }, f.contact);
    }

    /** Foot i grips where it is, up to `force` (N) before it tears loose. */
    grip(i, force) {
        const f = this.feet[i];
        if (f.grip != null && this.world.hasJoint(f.grip)) return;
        f.gripAt = this.footAt(i);
        // (Pinned at its sole, free to turn: the leg's own servos set how it stands on it, and a
        // weld there would fight them, ringing the whole machine.)
        f.grip = this.world.addJoint({ kind: 'ball', a: f.body, anchor: f.gripAt, breakForce: force });
    }

    /** Whether foot i still grips (a grip torn loose is gone). */
    gripping(i) {
        const f = this.feet[i];
        if (f.grip != null && !this.world.hasJoint(f.grip)) { f.grip = null; f.gripAt = null; }
        return f.grip != null;
    }

    release(i) {
        const f = this.feet[i];
        if (f.grip != null && this.world.hasJoint(f.grip)) this.world.removeJoint(f.grip);
        f.grip = null; f.gripAt = null;
    }

    releaseAll() { for (let i = 0; i < this.feet.length; i++) this.release(i); }

    /** Every body of the legs (to tell a hit on them). */
    allBodies() { return [...this.bodies.values()]; }

    destroy() {
        this.releaseAll();
        for (const b of this.bodies.values()) if (this.world.hasBody(b)) this.world.removeBody(b);
    }
}
