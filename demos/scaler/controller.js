// demos/scaler/controller.js — a climber's movement: a capsule that runs,
// slides, jumps and climbs, made to feel quick and sure rather than to be
// simulated. Its "up" is whatever it stands on: run into a wall holding grip
// and the wall is the floor, run over a roof's edge and the facade is; jump
// and the world's gravity takes it again, and it rights itself as it falls.
//
// Each step: the velocity is shaped by the input (ground: it closes on the
// wanted speed fast, so it starts and stops crisply; a slide keeps its speed
// and gathers what the slope gives; air: a little steering, and strafe
// gains), then the capsule is moved through the world by
// bro.dynamics World.moveCapsule (it slides along what it meets), and what it
// ends touching decides what it stands on. Jumps forgive: one pressed just
// before landing goes off on landing (buffer), one pressed just after leaving
// an edge still goes (coyote time). Without grip only what is not too steep is
// ground, and a wall whose top is within reach is hauled over (mantle). It holds no physics body of its own: its
// weight reaches the buildings as presses and strikes (the host's onPress /
// onLand), and a kinematic body follows it so the structures stand solid
// about it.

import { v3, add, sub, scale, dot, cross, len, norm, madd, rotateTowards, rotationBetween, qRot, qMul } from "./vec.js";

export const TUNING = {
    radius: 0.5,          // m
    height: 2.6,          // m, standing (crouched: crouchHeight)
    crouchHeight: 1.5,
    walk: 8,              // m/s
    sprint: 13,
    crouchWalk: 4,
    accel: 14,            // 1/s: how fast ground speed closes on the wanted speed
    brake: 11,            // 1/s: and on standing still
    gravity: 24,          // m/s²
    jumpHeight: 1.8,      // m, from flat ground
    wallJumpOut: 0.85,    // a jump off a wall: share of the jump straight off it ...
    wallJumpUp: 0.75,     // ... and up the world
    coyote: 0.14,         // s after leaving a surface a jump still goes
    buffer: 0.16,         // s before landing a jump press is kept
    airAccel: 40,         // Quake-style air acceleration, so strafing adds speed
    airWish: 1.6,         // m/s: the wanted speed air acceleration works toward
    airSteer: 2.2,        // 1/s: plain steering in the air below walking speed
    slideBoost: 3.5,      // m/s added entering a slide
    slideFriction: 0.45,  // 1/s
    slideMin: 6,          // m/s to start a slide
    slideStop: 3,         // m/s a slide ends below
    turnRate: 14,         // 1/s: how fast up turns to a new surface
    rightRate: 3.5,       // 1/s: how fast it rights itself in the air
    snap: 0.6,            // m: how far down it follows the ground (steps, slopes)
    standable: 0.62,      // cos of the steepest slope stood on without grip
    mantleReach: 2.4,     // m above its feet a ledge is hauled onto (grip off)
    mass: 12000,          // kg: what its weight presses into what it stands on
};

const WORLD_UP = [0, 1, 0];

export function createController(world, { mask, position = [0, 2, 0], raycast = null, tuning = {} } = {}) {
    const T = { ...TUNING, ...tuning };
    const s = {
        p: position.slice(),      // capsule centre
        v: [0, 0, 0],
        up: [0, 1, 0],            // the capsule's axis (turns toward `ground`)
        ground: null,             // the normal stood on, or null in the air
        groundBody: -1,
        grip: true,               // every surface is ground (else only what is not too steep)
        crouch: false,
        sliding: false,
        coyote: 0,                // s left to jump since leaving a surface
        buffer: 0,                // s left of a buffered jump
        jumpLock: 0,              // s after a jump it does not take the surface it left
        airTime: 0,
        events: [],               // { type: 'jump'|'land'|'slide'|'wrap'|'climb', ... } since the last take
        planes: [],
        h: 0,                     // half segment
    };

    const halfSeg = () => (s.crouch ? T.crouchHeight : T.height) / 2 - T.radius;
    const capsule = (up = s.up, h = halfSeg()) => ({ a: scale(up, -h), b: scale(up, h), radius: T.radius });

    /** The point under its feet. */
    const feet = () => madd(s.p, s.up, -(halfSeg() + T.radius));

    function canStand(n) { return s.grip || dot(n, WORLD_UP) >= T.standable; }

    /** The up it stands with on a surface of normal n: the world's on what is not too steep. */
    function uprightOn(n) { return dot(n, WORLD_UP) >= T.standable ? WORLD_UP : n; }

    /** The plane under it, best facing `up`, that it can stand on. */
    function groundOf(planes, up, min) {
        let best = null, bd = min;
        for (const pl of planes) {
            const d = dot(pl.normal, up);
            if (d > bd && canStand(pl.normal)) { bd = d; best = pl; }
        }
        return best;
    }

    function land(pl, impact) {
        s.ground = norm(pl.normal.slice());
        s.groundBody = pl.body;
        s.airTime = 0;
        s.events.push({ type: 'land', normal: s.ground.slice(), point: pl.point.slice(), speed: impact, velocity: s.v.slice() });
    }

    // Start a jump off the ground (or within coyote time of it).
    function jump(n) {
        const jv = Math.sqrt(2 * T.gravity * T.jumpHeight);
        const flat = dot(n, WORLD_UP);
        // Off the floor straight up its normal; off a wall, out and up; off a ceiling, down out of it.
        const out = flat > T.standable ? 1 : T.wallJumpOut;
        const vn = dot(s.v, n);
        if (vn < 0) s.v = madd(s.v, n, -vn);
        s.v = madd(s.v, n, jv * out);
        if (flat <= T.standable) s.v = madd(s.v, WORLD_UP, jv * T.wallJumpUp * Math.max(0, 1 - Math.max(0, flat)));
        s.events.push({ type: 'jump', normal: n.slice(), point: feet() });
        s.ground = null;
        s.sliding = false;
        s.coyote = 0;
        s.buffer = 0;
        s.jumpLock = 0.12;
    }

    // A ledge it can haul itself onto: pushing into wall `n` whose top is within reach above its
    // feet, with room to stand there. { to, top, n } or null.
    function ledge(n) {
        if (!raycast) return null;
        const h = halfSeg(), footY = s.p[1] - (h + T.radius);
        const into = scale(norm([n[0], 0, n[2]]), -1);
        const o = madd([s.p[0], footY + T.mantleReach + 0.3, s.p[2]], into, T.radius + 0.5);
        // Nothing in the way above the ledge's near side ...
        if (raycast([s.p[0], footY + T.mantleReach + 0.3, s.p[2]], into, T.radius + 0.5)) return null;
        const hit = raycast(o, [0, -1, 0], T.mantleReach + 0.3 - 0.25);
        if (!hit || hit.normal[1] < T.standable) return null;
        const rise = hit.point[1] - footY;
        if (rise < 0.4) return null;
        const to = [hit.point[0], hit.point[1] + h + T.radius + 0.03, hit.point[2]];
        // ... and room to stand on it.
        if (world.collideCapsule(to, capsule(WORLD_UP), mask).length) return null;
        return { to, rise, n: hit.normal };
    }

    function startMantle(l, dir) {
        s.mantle = { from: s.p.slice(), to: l.to, t: 0, dur: 0.16 + 0.07 * l.rise, dir, speed: Math.max(T.walk * 0.8, len(s.v)) };
        s.up = [0, 1, 0];
        s.v = [0, 0, 0];
        s.ground = null;
        s.sliding = false;
        s.events.push({ type: 'mantle', point: l.to.slice(), rise: l.rise });
    }

    // Up first (most of the way), then over: an ease that looks like hauling.
    function mantleStep(dt) {
        const m = s.mantle;
        m.t = Math.min(1, m.t + dt / m.dur);
        const up = 1 - Math.pow(1 - Math.min(1, m.t / 0.7), 2);
        const over = m.t < 0.35 ? 0 : 1 - Math.pow(1 - (m.t - 0.35) / 0.65, 2);
        s.p = [
            m.from[0] + (m.to[0] - m.from[0]) * over,
            m.from[1] + (m.to[1] - m.from[1]) * up,
            m.from[2] + (m.to[2] - m.from[2]) * over,
        ];
        if (m.t >= 1) {
            s.mantle = null;
            s.ground = [0, 1, 0];
            s.v = scale(m.dir, m.speed);
        }
    }

    // The up it would wrap to over a convex edge it has just run off: the face below and behind it.
    function wrapFace(dir) {
        if (!raycast) return null;
        const h = halfSeg(), f = madd(s.p, s.up, -(h + T.radius));
        // From just beyond the edge and below the old surface, back toward where it came from.
        const o = madd(madd(f, s.up, -0.7), dir, 0.6);
        const hit = raycast(o, scale(dir, -1), 2.5);
        if (!hit) return null;
        if (dot(hit.normal, s.up) > 0.75 || dot(hit.normal, dir) < 0.3) return null;
        return hit;
    }

    function step(dt, input) {
        const { wish = [0, 0, 0], sprint = false, crouch = false, jump: jumpPressed = false } = input;
        s.jumpLock = Math.max(0, s.jumpLock - dt);
        s.coyote = Math.max(0, s.coyote - dt);
        s.buffer = jumpPressed ? T.buffer : Math.max(0, s.buffer - dt);
        if (s.mantle) { mantleStep(dt); return s; }

        // Crouch shrinks it toward its feet; it stands up again only where there is room.
        if (crouch !== s.crouch) {
            const d = s.ground ? (T.height - T.crouchHeight) / 2 : 0;
            if (crouch) {
                s.crouch = true;
                s.p = madd(s.p, s.up, -d);
            } else {
                const at = madd(s.p, s.up, d);
                const hits = world.collideCapsule(at, capsule(s.up, T.height / 2 - T.radius), mask);
                if (!hits.some((pl) => dot(pl.normal, s.up) < -0.3)) {
                    s.p = at;
                    s.crouch = false;
                }
            }
        }

        if (s.ground) {
            const n = s.ground;
            // Up turns to the ground (the capsule is turned about its centre; the mover pushes it clear),
            // standing upright on anything not too steep: a slope, a kerb's or a crate's edge.
            s.up = rotateTowards(s.up, uprightOn(n), 1 - Math.exp(-T.turnRate * dt));
            const vn = dot(s.v, n);
            let vt = madd(s.v, n, -vn);
            const speed = len(vt);
            // Gravity along the surface: what a slide gathers down a slope or a wall.
            const gt = madd(scale(WORLD_UP, -T.gravity), n, T.gravity * dot(WORLD_UP, n));
            if (!s.sliding && s.crouch && speed > T.slideMin) {
                s.sliding = true;
                vt = scale(vt, (speed + T.slideBoost) / speed);
                s.events.push({ type: 'slide', point: feet() });
            }
            if (s.sliding) {
                vt = scale(vt, Math.exp(-T.slideFriction * dt));
                vt = madd(vt, gt, dt);
                // A little steering in a slide.
                const w = len(wish) > 0 ? norm(madd(wish, n, -dot(wish, n))) : null;
                if (w) vt = madd(vt, w, 4 * dt);
                if (len(vt) < T.slideStop || !s.crouch) s.sliding = false;
            } else {
                const top = s.crouch ? T.crouchWalk : sprint ? T.sprint : T.walk;
                const w = len(wish) > 0 ? norm(madd(wish, n, -dot(wish, n))) : null;
                const want = w ? scale(w, top) : [0, 0, 0];
                const k = w ? T.accel : T.brake;
                vt = add(vt, scale(sub(want, vt), 1 - Math.exp(-k * dt)));
                // Without grip, a slope too steep to stand on slides it down.
                if (!s.grip && dot(n, WORLD_UP) < T.standable) vt = madd(vt, gt, dt);
            }
            // Held to the surface (into it a little), so it follows it over bumps.
            s.v = madd(vt, n, -1.5);
            if (s.buffer > 0) jump(n);
        } else {
            s.airTime += dt;
            s.v = madd(s.v, WORLD_UP, -T.gravity * dt);
            const w = len(wish) > 0 ? norm(madd(wish, WORLD_UP, -dot(wish, WORLD_UP))) : null;
            if (w) {
                // Quake air acceleration: toward the wish with a small cap, so turning while strafing adds speed.
                const cur = dot(s.v, w), add_ = Math.min(T.airWish - cur, T.airAccel * T.airWish * dt);
                if (add_ > 0) s.v = madd(s.v, w, add_);
                const hv = madd(s.v, WORLD_UP, -dot(s.v, WORLD_UP));
                if (len(hv) < T.walk) s.v = add(s.v, scale(sub(scale(w, T.walk), hv), (1 - Math.exp(-T.airSteer * dt)) * 0.5));
            }
            // It rights itself as it falls.
            s.up = rotateTowards(s.up, WORLD_UP, 1 - Math.exp(-T.rightRate * dt));
            if (s.coyote > 0 && s.buffer > 0 && s.lastGround) jump(s.lastGround);
        }

        // Move.
        const before = s.v.slice();
        const r = world.moveCapsule(s.p, capsule(), scale(s.v, dt), s.v, mask);
        s.p = r.position;
        s.planes = r.planes;
        // On the ground the clipped velocity would lose the push into the surface each step: keep the surface's
        // tangent of what was asked, clipped against everything but the ground.
        s.v = r.velocity;

        // Without grip, a wall pushed into whose top is in reach is hauled over.
        if (!s.grip && len(wish) > 0 && s.jumpLock <= 0) {
            const flat = norm([wish[0], 0, wish[2]]);
            for (const pl of r.planes) {
                if (Math.abs(pl.normal[1]) > 0.35 || -dot(flat, pl.normal) < 0.5) continue;
                const l = ledge(pl.normal);
                if (l) { startMantle(l, flat); return s; }
            }
        }

        const wasGround = s.ground;
        if (s.ground) {
            const wishDir = len(wish) > 0 ? norm(wish) : null;
            // A wall ahead, pushed into with grip: it becomes the floor (velocity turned up it).
            let climbed = false;
            if (s.grip && wishDir) {
                for (const pl of r.planes) {
                    const into = -dot(wishDir, pl.normal);
                    if (dot(pl.normal, s.ground) < 0.5 && into > 0.35) {
                        const q = rotationBetween(s.ground, pl.normal);
                        const vt = madd(before, s.ground, -dot(before, s.ground));
                        s.v = qRot(q, vt);
                        s.ground = norm(pl.normal.slice());
                        s.groundBody = pl.body;
                        s.events.push({ type: 'climb', normal: s.ground.slice(), point: pl.point.slice() });
                        climbed = true;
                        break;
                    }
                }
            }
            if (!climbed) {
                const g = groundOf(r.planes, s.ground, 0.5);
                if (g) { s.ground = norm(g.normal.slice()); s.groundBody = g.body; }
                else if (s.jumpLock <= 0) {
                    // Nothing under it: follow the ground down (a step, a slope) ...
                    const probe = world.moveCapsule(s.p, capsule(), scale(s.ground, -T.snap), null, mask);
                    const g2 = groundOf(probe.planes, s.ground, 0.5);
                    if (g2) {
                        s.p = probe.position;
                        s.ground = norm(g2.normal.slice());
                        s.groundBody = g2.body;
                    } else {
                        // ... or over the edge onto the face below it, holding on, unless it ran off fast ...
                        const vt = madd(s.v, s.ground, -dot(s.v, s.ground));
                        const sp = len(vt);
                        const dir = sp > 0.3 ? scale(vt, 1 / sp) : wishDir;
                        const hit = s.grip && dir && !(sprint && sp > T.walk + 1) ? wrapFace(dir) : null;
                        if (hit) {
                            const q = rotationBetween(s.ground, hit.normal);
                            s.v = qRot(q, vt);
                            s.ground = norm(hit.normal.slice());
                            s.groundBody = -1;
                            // Round the edge: stood on the face just below it.
                            const target = madd(hit.point, s.ground, halfSeg() + T.radius + 0.02);
                            const mv = world.moveCapsule(s.p, capsule(), sub(target, s.p), null, mask);
                            s.p = mv.position;
                            s.events.push({ type: 'wrap', normal: s.ground.slice(), point: hit.point.slice() });
                        } else {
                            // ... or off into the air.
                            s.lastGround = s.ground;
                            s.ground = null;
                            s.coyote = T.coyote;
                        }
                    }
                }
            }
        } else if (s.jumpLock <= 0) {
            // In the air: land on what it meets that it can stand on, facing it.
            let best = null, bd = -2;
            for (const pl of r.planes) {
                if (!canStand(pl.normal)) continue;
                const facing = -dot(before, pl.normal) + dot(pl.normal, s.up) * 2;
                if (facing > bd) { bd = facing; best = pl; }
            }
            if (best) land(best, Math.max(0, -dot(before, best.normal)));
        }
        if (wasGround && !s.ground && !s.coyote) s.lastGround = wasGround;
        return s;
    }

    return {
        state: s,
        tuning: T,
        step,
        capsule,
        halfSeg,
        uprightOn,
        feet,
        /** The events since the last take. */
        take() { const e = s.events; s.events = []; return e; },
        teleport(p) { s.p = p.slice(); s.v = [0, 0, 0]; s.ground = null; s.up = [0, 1, 0]; },
    };
}
