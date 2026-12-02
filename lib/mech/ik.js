// lib/mech/ik.js — inverse kinematics over any chain of a mech's joints.
//
// A chain is the joints (compile.js instances with .joint) from the body down
// to what they carry. Cyclic coordinate descent turns each joint, from the
// end inward, the way that brings the end nearest its goal, within the
// joint's limits: a foot to a point (reach), a gun's muzzle along a line
// (aim), a foot's sole flat to the ground (level). Hinges and swivels turn
// about one axis, a ball joint about two within its cone.

import { qRot, qMul, qFromAxisAngle, poseMul, poseApply, jointRot, vSub, vDot, vCross } from "./compile.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Joint angles of a mech, at rest until set. */
export class Articulation {
    constructor(compiled) {
        this.c = compiled;
        this.angles = new Map();
        for (const j of compiled.groups.joints) this.angles.set(j.key, j.restAngles.slice());
        for (const w of compiled.groups.wheels) this.angles.set(w.key, [0, 0]);
    }

    get(key) { return this.angles.get(key); }

    /** A segment's frame in the mech frame. */
    segFrame(seg) {
        if (seg === 0) return { pos: [0, 0, 0], rot: [0, 0, 0, 1] };
        const s = this.c.segments[seg];
        const a = this.angles.get(s.joint.key) || s.joint.restAngles;
        return poseMul(poseMul(this.segFrame(s.parent), s.base), { pos: [0, 0, 0], rot: jointRot(s.joint.joint, a) });
    }

    /** Every segment's frame. */
    frames() {
        const out = new Array(this.c.segments.length);
        out[0] = { pos: [0, 0, 0], rot: [0, 0, 0, 1] };
        for (const s of this.c.segments) {
            if (s.index === 0) continue;
            const a = this.angles.get(s.joint.key) || s.joint.restAngles;
            out[s.index] = poseMul(poseMul(out[s.parent], s.base), { pos: [0, 0, 0], rot: jointRot(s.joint.joint, a) });
        }
        return out;
    }

    /** A joint's pivot and its world axes (the second after the first turns) now. */
    jointAxes(j) {
        const s = this.c.segments[j.outSeg];
        const pre = poseMul(this.segFrame(s.parent), s.base);
        const a = this.angles.get(j.key);
        const ax1 = qRot(pre.rot, j.joint.axis);
        const ax2 = j.joint.axis2 ? qRot(qMul(pre.rot, qFromAxisAngle(j.joint.axis, a[0])), j.joint.axis2) : null;
        return { pivot: pre.pos, ax1, ax2 };
    }

    /** Turn joint j's DOF `d` by `delta`, within its limits; returns the turn taken. */
    turn(j, d, delta) {
        const a = this.angles.get(j.key);
        const J = j.joint;
        const lo = d === 0 ? J.min : -(J.cone ?? Math.PI);
        const hi = d === 0 ? J.max : (J.cone ?? Math.PI);
        const before = a[d];
        a[d] = Number.isFinite(lo) ? clamp(a[d] + delta, lo, hi) : a[d] + delta;
        return a[d] - before;
    }
}

/** The signed angle about unit axis `ax` from u to v, both projected off it. */
function angleAbout(ax, u, v) {
    const pu = vSub(u, [ax[0] * vDot(ax, u), ax[1] * vDot(ax, u), ax[2] * vDot(ax, u)]);
    const pv = vSub(v, [ax[0] * vDot(ax, v), ax[1] * vDot(ax, v), ax[2] * vDot(ax, v)]);
    if (vDot(pu, pu) < 1e-10 || vDot(pv, pv) < 1e-10) return 0;
    return Math.atan2(vDot(ax, vCross(pu, pv)), vDot(pu, pv));
}

/**
 * Turn `chain`'s joints so the point `local` of segment `seg` reaches
 * `target` (mech frame). `rate` caps each joint's turn (rad) this call;
 * `skip` names joints left as they are.
 */
export function reach(art, chain, seg, local, target, { iterations = 8, rate = Infinity, skip = null } = {}) {
    const start = new Map(chain.map((j) => [j.key, art.get(j.key).slice()]));
    for (let it = 0; it < iterations; it++) {
        for (let k = chain.length - 1; k >= 0; k--) {
            const j = chain[k];
            if (skip && skip.has(j.key)) continue;
            for (let d = 0; d < (j.joint.axis2 ? 2 : 1); d++) {
                const { pivot, ax1, ax2 } = art.jointAxes(j);
                const e = poseApply(art.segFrame(seg), local);
                const ax = d === 0 ? ax1 : ax2;
                art.turn(j, d, angleAbout(ax, vSub(e, pivot), vSub(target, pivot)));
            }
        }
    }
    limitRate(art, chain, start, rate);
    return vSub(poseApply(art.segFrame(seg), local), target);
}

/**
 * Turn `chain`'s joints so the direction `localDir` of segment `seg` points
 * from its point `local` at `target`.
 */
export function aim(art, chain, seg, local, localDir, target, { iterations = 4, rate = Infinity, ease = 1, deadband = 0 } = {}) {
    const start = new Map(chain.map((j) => [j.key, art.get(j.key).slice()]));
    // Already pointing within the deadband: it holds still (no hunting about the mark).
    const now = pointing(art, seg, local, localDir, target);
    if (deadband > 0 && now >= Math.cos(deadband)) return now;
    // Turned from the base out: the joints nearest the body take the swing, the ones out by
    // the gun only what is left, as an arm points.
    const solve = () => {
        for (let it = 0; it < iterations; it++) {
            for (let k = 0; k < chain.length; k++) {
                const j = chain[k];
                for (let d = 0; d < (j.joint.axis2 ? 2 : 1); d++) {
                    const { ax1, ax2 } = art.jointAxes(j);
                    const f = art.segFrame(seg);
                    const from = poseApply(f, local);
                    const dir = qRot(f.rot, localDir);
                    art.turn(j, d, angleAbout(d === 0 ? ax1 : ax2, dir, vSub(target, from)));
                }
            }
        }
        return pointing(art, seg, local, localDir, target);
    };
    // Turned a joint at a time, an arm can settle in a fold that no one joint's turn
    // undoes (each makes it worse): short of the aim, it is solved again from its rest
    // pose too, and goes that way only if it points clearly truer (not flipping between
    // two near-equal solutions frame to frame).
    const cos = solve();
    if (cos < 0.995) {
        const folded = new Map(chain.map((j) => [j.key, art.get(j.key).slice()]));
        for (const j of chain) { const a = art.get(j.key); for (let d = 0; d < a.length; d++) a[d] = j.restAngles[d]; }
        if (solve() <= cos + 0.02) for (const j of chain) { const a = art.get(j.key), b = folded.get(j.key); for (let d = 0; d < a.length; d++) a[d] = b[d]; }
    }
    // Followed, not snapped: a share of the way each frame (no faster than its rate), so it
    // swings onto the mark and settles rather than chattering about it.
    if (ease < 1) for (const j of chain) { const a = art.get(j.key), s = start.get(j.key); for (let d = 0; d < a.length; d++) a[d] = s[d] + (a[d] - s[d]) * ease; }
    limitRate(art, chain, start, rate);
    return pointing(art, seg, local, localDir, target);
}

/** The cosine of what is left to turn for `localDir` of `seg` (from `local`) to point at `target`. */
function pointing(art, seg, local, localDir, target) {
    const f = art.segFrame(seg);
    const dir = qRot(f.rot, localDir), to = vSub(target, poseApply(f, local));
    const l = Math.hypot(to[0], to[1], to[2]) || 1;
    return vDot(dir, to) / l;
}

/** Turn joint j (its first DOF, then its second) so `localDir` of segment `seg` points along `dir`. */
export function level(art, j, seg, localDir, dir, rate = Infinity) {
    const before = art.get(j.key).slice();
    for (let d = 0; d < (j.joint.axis2 ? 2 : 1); d++) {
        const { ax1, ax2 } = art.jointAxes(j);
        const cur = qRot(art.segFrame(seg).rot, localDir);
        art.turn(j, d, angleAbout(d === 0 ? ax1 : ax2, cur, dir));
    }
    limitRate(art, [j], new Map([[j.key, before]]), rate);
}

function limitRate(art, chain, start, rate) {
    if (!Number.isFinite(rate)) return;
    for (const j of chain) {
        const a = art.get(j.key), s = start.get(j.key);
        for (let d = 0; d < a.length; d++) a[d] = s[d] + clamp(a[d] - s[d], -rate, rate);
    }
}
