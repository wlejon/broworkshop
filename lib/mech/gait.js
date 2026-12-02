// lib/mech/gait.js — where a walking mech's feet go.
//
// Any number of legs (compile.js walkLegs) step in two alternating groups:
// legs alternate front to back down each side and the two sides are half a
// cycle apart, so a biped walks left-right, a quad steps diagonal pairs and
// a hexapod in tripods. A foot in stance stays planted where it landed; in
// swing it arcs to where its home under the body will be halfway through
// its next stance. The cycle runs as fast as the feet must move relative to
// the body for their stride, and stops once every foot is home.

import { qRot, qConj, vAdd, vSub, vScale, poseApply } from "./compile.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t) => t * t * (3 - 2 * t);

export class Gait {
    constructor(compiled) {
        const legs = compiled.walkLegs;
        // Each side front to back; the two sides half a cycle apart.
        const order = (side) => legs.filter((l) => (l.side >= 0 ? 1 : -1) === side).sort((a, b) => a.contact[2] - b.contact[2]);
        this.feet = [];
        for (const side of [-1, 1]) {
            order(side).forEach((leg, k) => {
                const offset = ((k + (side > 0 ? 1 : 0)) % 2) * 0.5;
                this.feet.push({
                    leg, offset, home: leg.contact.slice(), length: leg.length,
                    planted: null, swinging: false, from: null, to: null, pos: null,
                });
            });
        }
        this.phase = 0;
        this.freq = 0;
        this.duty = this.feet.length >= 4 ? 0.65 : 0.6;
        this.legLen = this.feet.length ? this.feet.reduce((s, f) => s + f.length, 0) / this.feet.length : 1;
        this.grounded = true;
    }

    /** Plant every foot at home under `body` ({ pos, rot } world). */
    reset(body, groundAt) {
        for (const f of this.feet) {
            const w = poseApply(body, f.home);
            const gy = groundAt(w[0], w[2]);
            f.planted = [w[0], gy ?? w[1], w[2]];
            f.pos = f.planted.slice();
            f.swinging = false;
        }
        this.phase = 0;
    }

    /**
     * Advance by dt. `body` is the mech frame's world pose, `vel`/`angVel`
     * its velocities, `groundAt(x, z)` the ground's height or null, `airborne`
     * whether no foot can reach the ground; `wall` ({ point, normal }, world) a face it is
     * climbing: the feet step up it as the body rises, each planted on the face in line
     * with its home. Returns each foot's world target.
     */
    step(dt, { body, vel, angVel, groundAt, airborne, wall = null }) {
        const L = this.legLen;
        if (airborne) {
            // Reaching down to land: the feet drawn in under the hull and hung below home.
            for (const f of this.feet) {
                f.pos = poseApply(body, [f.home[0] * 0.7, f.home[1] - 0.15 * L, f.home[2] * 0.7]);
                f.planted = null; f.swinging = false;
            }
            this.grounded = false;
            return this.feet.map((f) => f.pos);
        }
        if (!this.grounded || this.feet.some((f) => !f.planted)) {
            this.reset(body, groundAt);
            this.grounded = true;
        }
        // How fast each foot's home moves over the ground (up a wall: as the body climbs).
        const homeVel = (f) => {
            if (wall) return [0, Math.max(0, vel[1]), 0];
            const r = qRot(body.rot, f.home);
            const w = [angVel[1] * r[2] - angVel[2] * r[1], angVel[2] * r[0] - angVel[0] * r[2], angVel[0] * r[1] - angVel[1] * r[0]];
            return [vel[0] + w[0], 0, vel[2] + w[2]];
        };
        const speedOf = (u) => Math.hypot(u[0], u[1], u[2]);
        let uMax = 0, off = 0;
        for (const f of this.feet) {
            const u = homeVel(f);
            uMax = Math.max(uMax, speedOf(u));
            const h = poseApply(body, f.home);
            off = Math.max(off, wall ? Math.abs(h[1] - f.planted[1]) : Math.hypot(h[0] - f.planted[0], h[2] - f.planted[2]));
        }
        const strideMax = 0.85 * L;
        const fMin = 0.9, fMax = 2.6;
        let freq = uMax * this.duty / strideMax;
        if (freq < fMin) freq = uMax > 0.15 || off > 0.08 * L || this.feet.some((f) => f.swinging) ? fMin : 0;
        this.freq = clamp(freq, 0, fMax);
        const prev = this.phase;
        this.phase = (this.phase + this.freq * dt) % 1;
        const swingFrac = 1 - this.duty;
        const swingT = swingFrac / Math.max(0.1, this.freq || fMin);
        const stanceT = this.duty / Math.max(0.1, this.freq || fMin);

        for (const f of this.feet) {
            const local = (this.phase - f.offset + 1) % 1;
            const was = f.swinging;
            const swinging = this.freq > 0 && local < swingFrac;
            if (swinging && !was) {
                f.from = f.planted.slice();
                f.swinging = true;
            }
            if (f.swinging) {
                const s = clamp(local / swingFrac, 0, 1);
                f.s = s;
                // Where home will be halfway through the next stance.
                const lead = swingT * (1 - s) + stanceT * 0.5;
                const u = homeVel(f);
                const h = poseApply(body, f.home);
                let to, liftDir;
                // (Only a foot whose home is within a leg of the face climbs it; one further
                // back steps on the ground as it would.)
                const n = wall?.normal;
                const d = wall ? (h[0] - wall.point[0]) * n[0] + (h[2] - wall.point[2]) * n[2] : 0;
                if (wall && d < 0.9 * L) {
                    // A foothold on the face, level with where home will be, a hand's width in.
                    const y = h[1] + u[1] * lead + 0.35 * L;
                    to = [h[0] - n[0] * (d + 0.15), y, h[2] - n[2] * (d + 0.15)];
                    // A top under it (the ledge's own roof) is stood on rather than gone into.
                    const gy = groundAt(to[0], to[2]);
                    if (gy != null && gy > to[1] - 0.5 && gy < to[1] + 0.5 * L) to[1] = gy;
                    liftDir = [n[0], 0, n[2]];
                } else if (wall) {
                    to = [h[0], groundAt(h[0], h[2]) ?? f.from[1], h[2]];
                    liftDir = [0, 1, 0];
                } else {
                    to = [h[0] + u[0] * lead, 0, h[2] + u[2] * lead];
                    const gy = groundAt(to[0], to[2]);
                    to[1] = gy ?? f.from[1];
                    liftDir = [0, 1, 0];
                }
                f.to = to;
                const t = smooth(s);
                const lift = Math.min(0.28 * L, 0.1 * L + 0.04 * speedOf(u));
                f.pos = vAdd(vAdd(vScale(f.from, 1 - t), vScale(to, t)), vScale(liftDir, lift * Math.sin(Math.PI * s)));
                if (!swinging || (prev > this.phase && local >= swingFrac)) {
                    f.swinging = false;
                    f.planted = to.slice();
                    f.pos = to.slice();
                }
            } else {
                f.pos = f.planted.slice();
            }
        }
        return this.feet.map((f) => f.pos);
    }

    /** The share of feet on the ground now. */
    support() {
        if (!this.grounded || !this.feet.length) return 0;
        return this.feet.filter((f) => !f.swinging).length / this.feet.length;
    }

    /** Mean height of the planted feet (world), or null. */
    groundHeight() {
        const p = this.feet.filter((f) => f.planted && !f.swinging);
        if (!p.length) return null;
        return p.reduce((s, f) => s + f.planted[1], 0) / p.length;
    }
}

/** A world point into the mech frame of `body`. */
export function toBody(body, p) {
    return qRot(qConj(body.rot), vSub(p, body.pos));
}
