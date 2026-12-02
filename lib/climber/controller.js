// lib/climber/controller.js — a climber's movement: a capsule that runs,
// slides, jumps and climbs, made to feel quick and sure rather than to be
// simulated. Its "up" is whatever it stands on: grab a wall (the grab press)
// and the wall is the floor until it lets go; leave a surface and the
// world's gravity takes it again, and it rights itself as it falls. It
// stands upright to the plane its footprint samples (a dent or a rounded
// edge under it does not tip it), on whatever is not too steep. Anything
// about its own height or lower that it walks into (a kerb, a crate, a
// rooftop unit, a sill on a facade) it steps onto; a low step (a stair, the
// steps a pitched roof's slope is made of) it walks up without breaking
// stride.
//
// It goes from one surface to another only when asked: grab, off a floor or
// in the air, takes hold of the nearest wall (the way it pushes first; in the
// air, one it falls past), or hauls onto its ledge, or goes over a roof's edge
// onto the face below it; on a wall, it climbs onto the ledge above it, or
// takes what is beyond the nearest of the wall's edges (the way it pushes
// first): the face round a corner, or the other part of what it is on (where
// the raycast's `part` changes: a building's walls to its roof), or else it
// lets go. A wall held is climbed to its edges, its own part's, and no
// further; a wall flown into is not taken hold of, and a floor's edge is
// walked off.
//
// Jump is thrust: a launch toward where it looks (off a floor mostly up, off
// a wall or a ceiling where it looks, always clear of the surface), a burst
// when pressed in the air, and held, a push where it looks while the fuel
// lasts (refilled on a surface). A press just before landing goes off on
// landing (buffer), one just after leaving an edge still launches off it
// (coyote time).
//
// Each step: the velocity is shaped by the input (ground: it closes on the
// wanted speed fast, so it starts and stops crisply; a slide keeps its speed
// and gathers what the slope gives; air: a little steering, and strafe
// gains), then the capsule is moved through the world by
// bro.dynamics World.moveCapsule (it slides along what it meets), and what it
// ends touching decides what it stands on. It holds no physics body of its
// own: its weight reaches the buildings through its feet (units.js),
// and a kinematic body follows it so the structures stand solid about it.

import { add, sub, scale, dot, cross, len, norm, madd, rotateTowards, rotationBetween, qRot } from "./vec.js";

export const TUNING = {
    radius: 0.5,          // m
    height: 2.6,          // m, standing (crouched: crouchHeight)
    crouchHeight: 1.5,
    walk: 8,              // m/s
    sprint: 13,
    crouchWalk: 4,
    climb: null,          // m/s on a wall or a ceiling (sprinting 1.6 times it); null: as on a floor
    accel: 14,            // 1/s: how fast ground speed closes on the wanted speed
    brake: 11,            // 1/s: and on standing still
    gravity: 24,          // m/s²
    launch: 11,           // m/s: a jump is a thruster launch toward where it looks ...
    floorLift: 1.3,       // ... lifted this much along a floor's normal (mostly up, toward the look) ...
    wallLift: 0.35,       // ... a wall's or ceiling's (mostly where it looks) ...
    minOff: 0.3,          // ... and always at least this much off the surface
    keepOnLaunch: 0.85,   // the share of its speed along the surface a launch keeps
    airBurst: 10,         // m/s: a jump pressed in the air
    burstCost: 0.35,      // of the fuel
    thrust: 30,           // m/s²: jump held in the air pushes where it looks ...
    burn: 1.4,            // ... for this many seconds of a full tank
    fuelRegen: 1.2,       // /s on a surface
    fuelRegenAir: 0.08,   // /s in the air
    stepReach: 2.4,       // m: what is this high or lower is stepped onto rather than climbed
    stepUp: 0.45,         // m: what is this high or lower is walked up without breaking stride
    footprint: 1.1,       // m: how far about its feet the plane it stands on is sampled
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
    impactMin: 3,         // m/s: met faster than this, what it meets is struck (an 'impact' event)
    standable: 0.62,      // cos of the steepest slope stood on without grip
    mass: 12000,          // kg: what its weight presses into what it stands on
    size: 1,              // the scale of the lengths it looks about with (ledges, walls, edges): 1 at this build
};

const WORLD_UP = [0, 1, 0];

export function createController(world, { mask, position = [0, 2, 0], raycast = null, tuning = {} } = {}) {
    const T = { ...TUNING, ...tuning };
    const s = {
        p: position.slice(),      // capsule centre
        v: [0, 0, 0],
        up: [0, 1, 0],            // the capsule's axis (turns toward `ground`)
        ground: null,             // the normal stood on, or null in the air
        // The surface it stands on as a whole, what it is upright to: set where it takes a new
        // one (lands, climbs, wraps, steps) and tilted only as the area under its footprint tilts
        // (supportPlane, sampled in its own frame), never by what its rounded feet roll over.
        support: null,
        groundBody: -1,
        fuel: 1,                  // the thrusters' (0..1)
        thrust: 0,                // 1 while they burn
        grip: false,              // holding a wall (grabbed): it is ground (else only what is not too steep)
        grabBuf: 0,               // s left of a grab press, kept to take hold of what comes in reach
        part: null,               // what the wall held is part of (the raycast's `part`): it is held to it
        face: null,               // the normal of the face of the wall it took hold of
        stepDebt: 0,              // m carried on by step-ups further than it went, taken off its next moves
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

    /**
     * The plane under it that it can stand on: of those near `surface` (within acos(min) of the
     * surface it was on), the one most upright to its own up. So on rough ground (a crater's
     * facets, a rim, debris) it stands on the floor-most of what it touches, not on an edge.
     */
    // (A plane far off its up becomes its ground only as a real face: not when there is a floor a
    // step below it and the plane does not stand above a step's height, which makes it the side
    // of a dent, a lump or a low step, gone down onto.)
    let floorNearAt = null, floorNear = false;
    function floorNearUp() {
        if (floorNearAt !== s.p) {
            floorNearAt = s.p;
            const probe = world.moveCapsule(s.p, capsule(), scale(s.up, -(T.stepReach + 0.3 * T.size)), null, mask);
            floorNear = probe.planes.some((pl) => dot(pl.normal, s.up) > 0.75);
        }
        return floorNear;
    }

    function groundOf(planes, surface, min, at = s.p) {
        let best = null, bd = -2, wallUnder = null;
        for (let pl of planes) {
            if (dot(pl.normal, surface) <= min || !canStand(pl.normal)) continue;
            // (A wall held is ground only on its own face. What the rounded feet touch at a slant
            // is the face where the wall is still under it (the edges of a dent's cells, pushed in
            // by different depths), and is not past the wall's edge (round the corner, which it
            // is not rolled onto).)
            if (s.grip && s.face) {
                if (dot(pl.normal, s.face) < 0.5) continue;
                if (wallUnder === null) {
                    const h = raycast ? raycast(at, scale(s.face, -1), halfSeg() + T.radius + T.stepReach) : { normal: s.face };
                    wallUnder = !!h && dot(h.normal, s.face) > 0.95 && (s.part == null || h.part == null || h.part === s.part);
                }
                if (!wallUnder) continue;
                if (dot(pl.normal, s.face) < 0.985) pl = { ...pl, normal: s.face };
            }
            const d = dot(pl.normal, s.up);
            if (d < 0.7 && floorNearUp() && !tallWall(pl)) continue;
            if (d > bd) { bd = d; best = pl; }
        }
        return best;
    }

    function land(pl, impact) {
        s.ground = norm(pl.normal.slice());
        s.support = s.ground.slice();
        s.groundBody = pl.body;
        s.airTime = 0;
        s.events.push({ type: 'land', normal: s.ground.slice(), point: pl.point.slice(), speed: impact, velocity: s.v.slice() });
    }

    // Leave a surface of normal n (or the air, n null) on its thrusters, toward `aim`: off a floor
    // mostly up and toward where it looks, off a wall or a ceiling where it looks, always clear of
    // the surface. The speed along the surface it had is kept.
    function launch(n, aim) {
        let dir = norm(aim);
        if (n) {
            const floor = dot(n, WORLD_UP) >= T.standable;
            dir = norm(madd(dir, n, floor ? T.floorLift : T.wallLift));
            const off = dot(dir, n);
            if (off < T.minOff) dir = norm(madd(dir, n, T.minOff - off));
            const vn = dot(s.v, n);
            if (vn < 0) s.v = madd(s.v, n, -vn);
            s.v = add(scale(s.v, T.keepOnLaunch), scale(dir, T.launch));
        } else {
            // In the air: a burst, most of what it had turned where it looks.
            s.v = add(scale(s.v, 0.45), scale(dir, T.airBurst));
            s.fuel -= T.burstCost;
        }
        s.events.push({ type: 'jump', normal: n ? n.slice() : null, dir, point: feet() });
        s.ground = null;
        s.grip = false; s.part = null; s.face = null;
        s.support = null;
        s.sliding = false;
        s.coyote = 0;
        s.buffer = 0;
        s.jumpLock = 0.15;
    }

    // A ledge to step or haul onto, in the frame of `up`: pushing into wall `n`, whose top is
    // within `reach` above its feet, with room to stand there. { to, rise, n, up } or null.
    function ledge(n, up, reach, at) {
        if (!raycast) return null;
        const h = halfSeg(), foot = madd(s.p, up, -(h + T.radius));
        const t = madd(n, up, -dot(n, up));
        if (len(t) < 0.3) return null;
        const into = scale(norm(t), -1);
        const z = T.size, above = madd(foot, up, reach + 0.3 * z);
        // Nothing in the way above the ledge's near side ...
        const toFace = Math.max(0, dot(sub(at, foot), into));
        if (raycast(above, into, toFace + 0.35 * z)) return null;
        // ... and its top just past the face it touched (a thin wall's too).
        const hit = raycast(madd(above, into, toFace + 0.3 * z), scale(up, -1), reach + 0.15 * z);
        if (!hit || dot(hit.normal, up) < T.standable) return null;
        const rise = dot(sub(hit.point, foot), up);
        if (rise < 0.1) return null;
        let to = madd(hit.point, up, h + T.radius + 0.03);
        // ... and room to stand on it (set down on it from a little above, so what it only
        // touches, the next stair's riser behind a narrow tread, leaves room).
        if (world.collideCapsule(to, capsule(up), mask).length) {
            const from = madd(to, up, 0.4 * z);
            if (world.collideCapsule(from, capsule(up), mask).length) return null;
            const drop = world.moveCapsule(from, capsule(up), scale(up, -0.6 * z), null, mask);
            if (!drop.planes.some((pl) => dot(pl.normal, up) > 0.7)) return null;
            to = drop.position;
        }
        return { to, rise, n: hit.normal, up: up.slice(), part: hit.part ?? null };
    }

    // Onto a ledge: a step (quick, at speed) or a haul (slower, from the air or a standstill).
    function startMantle(l, dir, haul) {
        const speed = len(madd(s.v, l.up, -dot(s.v, l.up)));
        s.mantle = {
            from: s.p.slice(), to: l.to, up: l.up, t: 0,
            // (A step on the wall it holds keeps the face it holds: a dent's slant is not a new one.)
            face: s.grip && s.face && dot(l.up, s.face) > 0.9 ? s.face.slice() : null,
            dur: haul ? 0.16 + 0.07 * l.rise : 0.07 + 0.05 * l.rise,
            dir, speed: Math.max(haul ? T.walk * 0.8 : T.walk * 0.6, speed),
        };
        s.up = l.up.slice();
        s.v = [0, 0, 0];
        s.ground = null;
        s.sliding = false;
        s.events.push({ type: haul ? 'mantle' : 'step', point: l.to.slice(), rise: l.rise, normal: l.n.slice() });
    }

    // Over rough ground that holds it in a crease no one face of which is a ledge (a crumpled
    // facade's or roof's cells' boxes pushed in by different depths): the capsule itself lifted
    // a step along the surface `up`, carried on along `wd`, and set down where it stands.
    // (Set down a little further on each time, until where it comes down is something to stand on
    // rather than another edge.)
    function stepOver(wd, up) {
        const cap = capsule(up);
        const lift = world.moveCapsule(s.p, cap, scale(up, T.stepReach), null, mask);
        const z = T.size;
        for (const on of [T.radius + 0.4 * z, T.radius + 1.1 * z, T.radius + 1.9 * z]) {
            const fwd = world.moveCapsule(lift.position, cap, scale(wd, on), null, mask);
            if (dot(sub(fwd.position, lift.position), wd) < 0.25 * z) return null;
            const down = world.moveCapsule(fwd.position, cap, scale(up, -(T.stepReach + 0.4 * z)), null, mask);
            let best = null;
            for (const pl of down.planes) if (dot(pl.normal, up) > 0.5 && (!best || dot(pl.normal, up) > dot(best.normal, up))) best = pl;
            if (best && dot(sub(down.position, s.p), wd) > 0.2 * z) return { to: down.position, rise: Math.max(0, dot(sub(down.position, s.p), up)), n: best.normal, up: up.slice() };
            if (dot(sub(fwd.position, lift.position), wd) < on - 0.05) return null;
        }
        return null;
    }

    // Up a step no higher than T.stepUp, the way it went (`v` over `dt`, from `start`, which the
    // move `r` stopped short): lifted along `up`, moved on, set down on what it can stand on there.
    // The move it makes ({ position, planes, velocity }), or null where that is no further on, or
    // is onto another part than the wall it holds.
    // (Its rounded feet come down on the step's edge and slide off it again unless set down past
    // it: it is carried on as far as that takes, up to its radius, and owes the way it was carried
    // further than it went (`stepDebt`), taken off its next moves, so a stair is no quicker.)
    function stepUp(v, up, dt, start, r) {
        const cap = capsule(), vt = madd(v, up, -dot(v, up)), sp = len(vt);
        if (sp < 1e-3) return null;
        const wd = scale(vt, 1 / sp);
        const lift = world.moveCapsule(start, cap, scale(up, T.stepUp), null, mask);
        const raised = dot(sub(lift.position, start), up);
        if (raised < 0.05 * T.size) return null;
        for (const extra of [0, 0.3, 0.6, 0.9, 1.15].map((k) => k * T.radius)) {
            const fwd = world.moveCapsule(lift.position, cap, scale(wd, sp * dt + extra), null, mask);
            const down = world.moveCapsule(fwd.position, cap, scale(up, -(raised + 0.05 * T.size)), null, mask);
            if (!down.planes.some((pl) => dot(pl.normal, up) > 0.5)) continue;
            const made = sub(down.position, start);
            if (dot(made, up) < 0.02 * T.size) continue;
            if (dot(made, wd) <= dot(sub(r.position, start), wd) + 1e-4) return null;
            if (s.grip && s.part != null && (partUnder(down.position, up) ?? s.part) !== s.part) return null;
            s.stepDebt += Math.max(0, dot(made, wd) - sp * dt);
            return { position: down.position, planes: down.planes, velocity: vt };
        }
        return null;
    }

    // Up first (most of the way), then over: an ease that looks like stepping or hauling.
    function mantleStep(dt) {
        const m = s.mantle;
        m.t = Math.min(1, m.t + dt / m.dur);
        const upE = 1 - Math.pow(1 - Math.min(1, m.t / 0.7), 2);
        const over = m.t < 0.3 ? 0 : 1 - Math.pow(1 - (m.t - 0.3) / 0.7, 2);
        const d = sub(m.to, m.from), rise = dot(d, m.up), across = madd(d, m.up, -rise);
        s.p = add(m.from, add(scale(m.up, rise * upE), scale(across, over)));
        if (m.t >= 1) {
            s.mantle = null;
            s.ground = (m.face ?? m.up).slice();
            s.support = (m.face ?? m.up).slice();
            // (Still holding on where it ends on a wall: a step over a sill, round a corner.)
            s.grip = dot(m.up, WORLD_UP) < T.standable;
            s.part = s.grip ? partUnder(s.p, m.up) : null;
            s.face = s.grip ? (m.face ?? m.up.slice()) : null;
            const t = madd(m.dir, m.up, -dot(m.dir, m.up));
            s.v = len(t) > 0.1 ? scale(norm(t), m.speed) : [0, 0, 0];
        }
    }

    // The plane its feet stand on, sampled about it: the points under its feet ahead, behind and
    // to either side fitted, so a dent, a rounded edge or a sill under one side does not tip it.
    // Sampled in the frame of the surface it stands on (`frame`, not its own up, which may still be
    // turning to it); the frame itself where the sample says nothing sure.
    function supportPlane(frame) {
        if (!raycast) return frame;
        const contact = frame, up = frame, reach = halfSeg() + T.radius + 1.2 * T.size;
        const ref = Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const a = norm(madd(ref, up, -dot(ref, up)));
        const b = cross(up, a);
        const mid = raycast(s.p, scale(up, -1), reach);
        if (!mid) return contact;
        const pts = [];
        for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const hit = raycast(madd(madd(s.p, a, u * T.footprint), b, v * T.footprint), scale(up, -1), reach);
            let p = hit && dot(hit.normal, up) > 0.5 ? hit.point : null;
            // A drop or a step beyond its edge is not the ground it stands on: counted as level there.
            if (p) {
                const off = dot(sub(p, mid.point), up);
                if (Math.abs(off) > 0.5 * T.size) p = madd(p, up, -off);
            } else {
                p = madd(madd(mid.point, a, u * T.footprint), b, v * T.footprint);
            }
            pts.push(p);
        }
        let n = norm(cross(sub(pts[0], pts[1]), sub(pts[2], pts[3])));
        if (dot(n, up) < 0) n = scale(n, -1);
        // A fitted plane far from the surface (straddling a gap, a corner) is not its floor.
        return dot(n, contact) > 0.85 ? n : contact;
    }

    // A wall worth climbing: still there above what it would step onto (a crater's side, a kerb,
    // a lump of debris is not; it steps onto them or rides over them).
    // (Measured along the wall, away from the surface it stands on: up the wall a step's height
    // from where it touches, is the wall still there?)
    function tallWall(pl) {
        if (!raycast) return true;
        const n = pl.normal, t = madd(s.up, n, -dot(s.up, n));
        if (len(t) < 0.3) return true;
        const o = madd(madd(pl.point, norm(t), T.stepReach), n, 0.6 * T.size);
        return !!raycast(o, scale(n, -1), 1.2 * T.size);
    }

    // The up it would wrap to over a convex edge it has just run off: the face below and behind it.
    function wrapFace(dir, ahead = 0) {
        if (!raycast) return null;
        const h = halfSeg(), f = madd(madd(s.p, s.up, -(h + T.radius)), dir, ahead);
        // From just beyond the edge and below the old surface, back toward where it came from.
        const o = madd(madd(f, s.up, -0.7 * T.size), dir, 0.6 * T.size);
        const hit = raycast(o, scale(dir, -1), 2.5 * T.size);
        if (!hit) return null;
        if (dot(hit.normal, s.up) > 0.75 || dot(hit.normal, dir) < 0.3) return null;
        return hit;
    }

    // A face across the way `d` within `reach` (touched, or ahead): { normal, point, body,
    // position: where the capsule touches it, dist }, or null. Not the surface it stands on, nor
    // one it could stand on from where it is (a floor below it in the air).
    function faceToward(d, up, reach) {
        const probe = world.moveCapsule(s.p, capsule(), scale(d, reach), null, mask);
        let best = null, bd = 0.35;
        for (const pl of [...s.planes.map((p) => ({ ...p, at: s.p })), ...probe.planes.map((p) => ({ ...p, at: probe.position }))]) {
            const into = -dot(d, pl.normal);
            if (into <= bd || dot(pl.normal, up) > 0.5) continue;
            if (s.ground && dot(pl.normal, s.ground) > 0.5) continue;
            bd = into;
            best = { normal: norm(pl.normal.slice()), point: pl.point, body: pl.body, position: pl.at.slice(), dist: Math.max(0, dot(sub(pl.at, s.p), d)) };
        }
        return best;
    }

    // What a surface is part of (the host's raycast says: a building's walls, its roof), under a
    // point along -n; null where it does not say.
    function partUnder(p, n) {
        return (raycast && raycast(p, scale(n, -1), halfSeg() + T.radius + 0.6 * T.size)?.part) ?? null;
    }

    // The nearest way off the surface it is on (or, in the air, onto one) going `d` within
    // `reach`: a face across the way ({ kind: 'face', f }), the edge it would go over onto the face
    // below ({ kind: 'wrap', hit, ahead }), or, holding a wall, where the wall ends in another part
    // of what it is on (a wall's top in its roof: { kind: 'part', hit }); with how far, `dist`.
    function across(d, up, reach) {
        const z = T.size;
        const f = faceToward(d, up, reach);
        let best = f ? { kind: 'face', f, dist: f.dist } : null;
        if (s.ground && raycast) {
            const foot = feet(), far = Math.min(reach, best ? best.dist : reach);
            for (let a = 0; a <= far + 1e-6; a += 0.25 * z) {
                // (Holding a wall, a dent in it, as deep as a step, is more of it: not an edge.)
                const under = raycast(madd(madd(foot, d, a), up, 0.8 * z), scale(up, -1), 1.4 * z + (s.grip ? T.stepReach : 0));
                if (!under || dot(under.normal, up) < 0.75) {
                    const hit = wrapFace(d, a);
                    if (hit) best = { kind: 'wrap', hit, ahead: a, dist: a };
                    break;
                }
                if (s.grip && s.part != null && under.part != null && under.part !== s.part) {
                    best = { kind: 'part', hit: under, dist: a };
                    break;
                }
            }
        }
        return best;
    }

    // Onto what `across` found.
    function take(c) {
        const h = halfSeg();
        if (c.kind === 'face') { takeFace(c.f); return true; }
        const n = c.hit.normal, up = uprightOn(n);
        const to = madd(c.hit.point, n, h + T.radius + 0.03);
        if (world.collideCapsule(to, capsule(up), mask).length) return false;
        startMantle({ to, rise: Math.max(0, dot(sub(to, s.p), up)), n, up }, [0, 0, 0], true);
        s.events.pop();
        s.events.push({ type: c.kind === 'wrap' ? 'wrap' : 'climb', normal: n.slice(), point: c.hit.point.slice() });
        return true;
    }

    // Hold of face f taken: it is the ground, the way it was going turned onto it.
    function takeFace(f) {
        const vt = s.ground ? qRot(rotationBetween(s.ground, f.normal), madd(s.v, s.ground, -dot(s.v, s.ground)))
            : scale(madd(s.v, f.normal, -dot(s.v, f.normal)), 0.3);
        s.p = f.position;
        s.v = vt;
        s.ground = f.normal.slice();
        s.support = f.normal.slice();
        s.groundBody = f.body;
        s.grip = true;
        s.part = partUnder(s.p, f.normal);
        s.face = f.normal.slice();
        s.sliding = false;
        s.airTime = 0;
        s.events.push({ type: 'climb', normal: f.normal.slice(), point: f.point.slice() });
    }

    // The grab press: from a floor or the air, hold of the wall nearest (the way it pushes first,
    // else any way about it; in the air, a wall it falls past), or a haul onto its ledge, or over
    // a floor's edge onto the face below it; on a wall, onto the ledge above it, else whatever is
    // beyond the nearest of its edges (the way it pushes first): the face round an inside or an
    // outside corner, the other part of what it is on (a wall's top in its roof), else it lets go.
    // True when it did something (a let go always does; the rest may find nothing in reach yet,
    // and the press is kept a moment for them).
    function grab(wish, aim, pressed) {
        const z = T.size, h = halfSeg();
        const along = (v, up) => { const t = madd(v, up, -dot(v, up)); return len(t) > 0.1 ? norm(t) : null; };
        // The ways about it in the plane of `up`: `first` alone if it finds something, else the
        // nearest of eight.
        const nearest = (first, up, reach) => {
            if (first) { const c = across(first, up, reach); if (c) return { ...c, d: first }; }
            const ref = Math.abs(up[1]) < 0.9 ? WORLD_UP : [1, 0, 0];
            const a = norm(madd(ref, up, -dot(ref, up))), b = cross(up, a);
            let best = null;
            for (let i = 0; i < 8; i++) {
                const t = i * Math.PI / 4, d = add(scale(a, Math.cos(t)), scale(b, Math.sin(t)));
                const c = across(d, up, reach);
                if (c && (!best || c.dist < best.dist)) best = { ...c, d };
            }
            return best;
        };
        if (s.grip && s.ground) {
            if (!pressed) return false;
            const n = s.support ?? s.ground;
            const d = len(wish) > 0 ? along(wish, n) : null;
            // The wall's top within reach above it, with room to stand there: climbed onto (unless
            // it pushes some other way than up).
            const upWall = along(WORLD_UP, n);
            if (!d || !upWall || dot(d, upWall) > 0.5) {
                // (The nearest top first: a low one's clear air above is found under what rises
                // behind it, a roof's slope over its eaves.)
                let l = null;
                for (const k of [0.4, 1, 1.7]) if (!l && k < T.stepReach) l = ledge(n, WORLD_UP, h + T.radius + k * T.size, feet());
                l ??= ledge(n, WORLD_UP, T.stepReach + h + T.radius, feet());
                if (l) {
                    startMantle(l, upWall ? scale(along(scale(n, -1), WORLD_UP) ?? [0, 0, 0], 1) : [0, 0, 0], true);
                    return true;
                }
            }
            const c = nearest(d, n, T.radius + 1.0 * z);
            if (c && take(c)) return true;
            // Let go: off the wall a little, and the world's gravity takes it.
            s.v = madd(madd(s.v, n, -dot(s.v, n)), n, 1.5 * z);
            s.ground = null;
            s.support = null;
            s.grip = false; s.part = null; s.face = null;
            s.coyote = 0;
            s.lastGround = null;
            s.jumpLock = 0.2;
            s.events.push({ type: 'release', normal: n.slice(), point: feet() });
            return true;
        }
        const up = s.ground ? s.up : WORLD_UP;
        const c = nearest(len(wish) > 0 ? along(wish, up) : null, up, T.radius + (s.ground ? 1.0 : 1.6) * z);
        if (!c) return false;
        if (c.kind === 'face') {
            // A ledge (the face's top within reach, room on it): hauled onto; else the wall held.
            const l = ledge(c.f.normal, up, T.stepReach + (s.ground ? 0 : h), c.f.point);
            if (l) { startMantle(l, c.d, true); return true; }
        }
        return take(c);
    }

    function step(dt, input) {
        const { wish = [0, 0, 0], sprint = false, crouch = false, jump: jumpPressed = false, jumpHeld = false } = input;
        const aim = input.aim ?? [0, 0.5, -1];
        s.jumpLock = Math.max(0, s.jumpLock - dt);
        s.coyote = Math.max(0, s.coyote - dt);
        s.buffer = jumpPressed ? T.buffer : Math.max(0, s.buffer - dt);
        s.fuel = Math.min(1, s.fuel + dt * (s.ground ? T.fuelRegen : T.fuelRegenAir));
        s.thrust = 0;
        s.grabBuf = input.grab ? 2 * T.buffer : Math.max(0, s.grabBuf - dt);
        if (s.mantle) { mantleStep(dt); return s; }
        // Grab: pressed on a wall it acts at once; off one, kept a moment for a wall to come in reach.
        if (s.grabBuf > 0 && (input.grab || !s.grip) && grab(wish, aim, !!input.grab)) {
            s.grabBuf = 0;
            if (s.mantle) return s;
        }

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
            // Up turns to the plane it stands on (the capsule is turned about its centre; the mover
            // pushes it clear), upright on anything not too steep: a slope, a kerb's or a crate's edge.
            s.up = rotateTowards(s.up, uprightOn(s.support ?? n), 1 - Math.exp(-T.turnRate * dt));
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
                // (On what is too steep to stand on, held by grip: a climb, at its own pace.)
                const climbing = dot(n, WORLD_UP) < T.standable;
                const top = climbing && T.climb != null ? (sprint ? T.climb * 1.6 : T.climb)
                    : s.crouch ? T.crouchWalk : sprint ? T.sprint : T.walk;
                const w = len(wish) > 0 ? norm(madd(wish, n, -dot(wish, n))) : null;
                const want = w ? scale(w, top) : [0, 0, 0];
                const k = w ? T.accel : T.brake;
                vt = add(vt, scale(sub(want, vt), 1 - Math.exp(-k * dt)));
                // Without grip, a slope too steep to stand on slides it down.
                if (!s.grip && dot(n, WORLD_UP) < T.standable) vt = madd(vt, gt, dt);
            }
            // Held to the surface (into it a little), so it follows it over bumps.
            s.v = madd(vt, n, -1.5);
            if (s.buffer > 0) launch(n, aim);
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
            if (s.buffer > 0) {
                if (s.coyote > 0 && s.lastGround) launch(s.lastGround, aim);
                else if (s.fuel >= T.burstCost && s.jumpLock <= 0) launch(null, aim);
            }
            // Held, the thrusters push where it looks while they have fuel.
            if (jumpHeld && s.airTime > 0.12 && s.fuel > 0) {
                s.v = madd(s.v, norm(aim), T.thrust * dt);
                s.fuel = Math.max(0, s.fuel - dt / T.burn);
                s.thrust = 1;
            }
        }

        // Move.
        const before = s.v.slice(), start = s.p.slice();
        let tr = scale(s.v, dt);
        if (s.stepDebt > 0) {
            // (Paid back over the moves after a step-up: no more than half of each.)
            const l = len(tr), pay = Math.min(s.stepDebt, 0.5 * l);
            if (l > 1e-6) tr = scale(tr, (l - pay) / l);
            s.stepDebt = s.ground ? s.stepDebt - pay : 0;
        }
        let r = world.moveCapsule(s.p, capsule(), tr, s.v, mask);
        s.p = r.position;
        s.planes = r.planes;
        s.v = r.velocity;
        // What it meets hard from the air (a wall flown into, the ground fallen onto; with grip or
        // without, landed on or not): an impact, at the speed it went into it. (What it brushes
        // walking, held to the ground, is not.)
        let hard = null;
        if (!s.ground) for (const pl of r.planes) {
            const into = -dot(before, pl.normal);
            if (into > T.impactMin && (!hard || into > hard.speed)) hard = { type: 'impact', point: pl.point.slice(), normal: pl.normal.slice(), speed: into, body: pl.body };
        }
        // (Met on an edge, its rounded side touches the corner with a normal between the faces,
        // which takes little of a fall: the face it comes down on there takes it.)
        if (hard && raycast) {
            const sp = len(before), dir = scale(before, 1 / Math.max(sp, 1e-6));
            // (From just inside the corner: back across the way it went, against the normal's part
            // across it.)
            const across = madd(hard.normal, dir, -dot(hard.normal, dir));
            const o = madd(madd(hard.point, dir, -0.3 * T.size), across, -0.15 * T.size);
            const face = raycast(o, dir, 0.6 * T.size);
            if (face) {
                const into = -dot(before, face.normal);
                if (into > hard.speed) Object.assign(hard, { point: face.point.slice(), normal: face.normal.slice(), speed: into });
            }
        }
        if (hard) s.events.push(hard);
        // On the ground, what it touches that is part of the surface it stands on (a bump, a
        // rim, a facet of a dent, a lump of debris it rides over) takes none of its speed along
        // it: only what stands across its way (a wall) does.
        if (s.ground) {
            const g = s.ground;
            const blocked = r.planes.some((pl) => dot(pl.normal, g) < 0.5);
            if (!blocked) s.v = madd(before, g, -dot(before, g));
        }

        // Something walked into whose top is about its own height or less (a kerb, a crate, a
        // rooftop unit, a sill on a facade held) is stepped onto. (From the air, only when asked:
        // grab hauls onto a ledge.)
        if (s.ground && len(wish) > 0 && s.jumpLock <= 0) {
            const up = s.up;
            const w = madd(wish, up, -dot(wish, up));
            if (len(w) > 0.1) {
                const wd = norm(w);
                // A low step (a kerb, a stair, the steps a pitched roof's slope is made of) it goes
                // up without breaking stride: lifted, moved on, set down on it.
                // (Held short of the way it went by something facing it, a riser or a riser's edge.)
                // (The speed it goes on at: what it had that way, or, stopped by the riser the step
                // before, half its walk.)
                const go = Math.max(dot(before, wd), 0.5 * T.walk);
                const short = dot(sub(r.position, start), wd) < 0.7 * go * dt &&
                    r.planes.some((pl) => dot(pl.normal, up) < 0.9 && -dot(wd, pl.normal) > 0.3);
                const su = short ? stepUp(scale(wd, go), up, dt, start, r) : null;
                if (su) {
                    s.p = su.position;
                    s.planes = su.planes;
                    s.v = su.velocity;
                    r = su;
                }
                if (!su) for (const pl of r.planes) {
                    // (Whatever stands across its way, the same as takes its speed: an edge it
                    // meets too steep to ride over, a dented building's cell's box, is a step.)
                    if (dot(pl.normal, up) >= 0.5 || -dot(wd, pl.normal) < 0.5) continue;
                    const l = ledge(pl.normal, up, T.stepReach, pl.point);
                    // (On a wall held, only a step of the wall itself, a sill: not up onto its roof.)
                    if (l && !(s.grip && s.part != null && l.part != null && l.part !== s.part)) { startMantle(l, wd, false); return s; }
                }
            }
        }

        const wasGround = s.ground;
        if (s.ground) {
            const wishDir = len(wish) > 0 ? norm(wish) : null;
            {
                // Under it after a move from `start` by `m`: the ground it stands on, followed down as
                // far as a step (on a wall held, down into a dent in it), or null.
                // (A wall held ends where what is under it is of another part: its roof is not more of it.)
                const onWall = s.grip;
                const held = (p) => !onWall || s.part == null || (partUnder(p, s.ground) ?? s.part) === s.part;
                const under = (m) => {
                    const g = groundOf(m.planes, s.ground, 0.5, m.position);
                    if (g) return held(m.position) ? { g, p: m.position } : null;
                    const probe = world.moveCapsule(m.position, capsule(), scale(onWall ? s.ground : uprightOn(s.ground), -(onWall ? T.stepReach : T.snap)), null, mask);
                    const g2 = groundOf(probe.planes, s.ground, 0.5, probe.position);
                    if (g2 && held(probe.position)) return { g: g2, p: probe.position };
                    // (Holding: the wall's face still under it within a step, out of reach of its
                    // feet (in a dent deeper than it reaches, caught on its rim): still held, and
                    // pulled back onto it.)
                    if (onWall && s.face && raycast) {
                        const h = raycast(m.position, scale(s.face, -1), halfSeg() + T.radius + T.stepReach);
                        if (h && dot(h.normal, s.face) > 0.95 && (s.part == null || h.part == null || h.part === s.part)) {
                            return { g: { normal: s.face, body: s.groundBody }, p: m.position };
                        }
                    }
                    return null;
                };
                const g0 = groundOf(r.planes, s.ground, 0.5);
                let at = g0 && held(s.p) ? { g: g0, p: s.p } : null;
                if (!at && s.jumpLock <= 0) at = under(r);
                if (!at && onWall && s.jumpLock <= 0) {
                    // A wall held is climbed to its edges and no further: of the way it went, what
                    // stays on the wall (along the edge it met), else it stops there.
                    const n = s.ground, vt = madd(before, n, -dot(before, n));
                    const ref = Math.abs(dot(n, WORLD_UP)) < 0.9 ? WORLD_UP : [1, 0, 0];
                    const a = norm(madd(ref, n, -dot(ref, n))), b = cross(n, a);
                    const parts = [scale(a, dot(vt, a)), scale(b, dot(vt, b))].sort((x, y) => len(y) - len(x));
                    for (const v of parts) {
                        if (len(v) < 0.05) continue;
                        const m = world.moveCapsule(start, capsule(), scale(v, dt), v, mask);
                        const u = under(m);
                        if (u) { at = u; s.v = v; s.planes = m.planes; break; }
                    }
                    // (Stopped where it was, so long as anything there holds it: with nothing under it
                    // or touching it (what it held torn away), it falls.)
                    const holds = world.collideCapsule(start, capsule(), mask).length > 0 ||
                        !!raycast?.(start, scale(n, -1), halfSeg() + T.radius + T.stepReach);
                    if (!at && holds) { at = { g: { normal: n, body: s.groundBody }, p: start }; s.v = [0, 0, 0]; }
                    if (!at) { s.grip = false; s.part = null; s.face = null; }
                }
                if (at) {
                    s.p = at.p;
                    s.ground = norm(at.g.normal.slice());
                    s.groundBody = at.g.body;
                } else if (s.jumpLock <= 0) {
                    // Off a floor's edge: into the air.
                    s.lastGround = s.ground;
                    s.ground = null;
                    s.coyote = T.coyote;
                }
                // Held where it pushes on along the ground (a crease of a crumpled surface): stepped over.
                if (s.ground && wishDir && s.jumpLock <= 0) {
                    const up = uprightOn(s.support ?? s.ground);
                    // (Held: something not of the ground stands across the way it wishes to go, and
                    // it makes little way that way.)
                    const w = madd(wishDir, up, -dot(wishDir, up));
                    if (len(w) > 0.3) {
                        const wd = norm(w);
                        const blocked = r.planes.some((pl) => dot(pl.normal, s.ground) < 0.5 && -dot(wd, pl.normal) > 0.3);
                        if (blocked && dot(sub(r.position, start), wd) < 0.15 * T.walk * dt) {
                            const l = stepOver(wd, up);
                            if (l && (!onWall || s.part == null || (partUnder(l.to, up) ?? s.part) === s.part)) { startMantle(l, wd, false); return s; }
                        }
                    }
                }
            }
        } else if (s.jumpLock <= 0) {
            // In the air: land on what it meets that it can stand on, facing it.
            let best = null, bd = -2;
            for (const pl of r.planes) {
                if (!canStand(pl.normal)) continue;
                // (The side of a dent or a lump with a floor a step below is not landed on as a wall.)
                if (dot(pl.normal, s.up) < 0.7 && floorNearUp() && !tallWall(pl)) continue;
                const facing = -dot(before, pl.normal) + dot(pl.normal, s.up) * 2;
                if (facing > bd) { bd = facing; best = pl; }
            }
            if (best) land(best, Math.max(0, -dot(before, best.normal)));
        }
        if (wasGround && !s.ground && !s.coyote) s.lastGround = wasGround;
        // Over an edge onto another surface on its own way (a wall's top onto the roof): the
        // ground it touches is a new surface when a face of it is under its feet (a rounded foot
        // rolling over an edge touches normals in between that no face has).
        if (s.ground && s.support && dot(s.ground, s.support) < 0.9 && raycast) {
            const at = s.planes.find((pl) => dot(pl.normal, s.ground) > 0.999);
            const h = at && raycast(madd(at.point, s.ground, 0.4 * T.size), scale(s.ground, -1), 0.8 * T.size);
            if (h && dot(h.normal, s.ground) > 0.95) s.support = norm(h.normal.slice());
        }
        s.support = s.ground ? supportPlane(s.support ?? s.ground) : null;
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
        /** Thrown off what it is on at `v`, taking hold of nothing for `lock` s (through a window it broke). */
        fling(v, lock = 0.3) {
            s.v = v.slice(); s.ground = null; s.support = null; s.sliding = false; s.coyote = 0; s.mantle = null; s.grip = false; s.part = null; s.face = null;
            s.jumpLock = Math.max(s.jumpLock, lock);
        },
        teleport(p) { s.p = p.slice(); s.v = [0, 0, 0]; s.ground = null; s.support = null; s.up = [0, 1, 0]; s.mantle = null; s.grip = false; s.part = null; s.face = null; s.stepDebt = 0; },
    };
}
