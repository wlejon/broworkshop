// lib/climber/camera.js — a chase camera whose "up" follows the climber's,
// so a wall it walks is the floor on screen too. On a surface its forward is
// carried round with up as up turns (run into a wall looking at it, and you
// are looking up it); in the air it keeps looking where it looks while up
// rights itself, so a launch goes on where it was aimed. The mouse turns it
// about up and pitches it, and it is pulled in front of anything between it
// and the climber.

import { madd, dot, cross, norm, scale, rotateTowards, rotationBetween, qRot, add, sub } from "./vec.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const PITCH_MIN = -1.35, PITCH_MAX = 1.25;

export function createChaseCamera(scene, { raycast = null, distance = 7.5, fov = 70 } = {}) {
    const c = {
        up: [0, 1, 0],
        fwd: [0, 0, -1],     // square to up: where W goes
        pitch: -0.25,
        distance,
        fov,
        eye: [0, 3, 8],
        dist: distance,      // pulled in by what is in the way, eased back out
        size: 1,             // the size of what it follows: its distances are this many times theirs
        upRate: 7,           // 1/s
        sensitivity: 0.0024,
    };

    const view = () => norm(add(scale(c.fwd, Math.cos(c.pitch)), scale(c.up, Math.sin(c.pitch))));

    // After landing on a surface, the pitch eases back to look along it (the flight's pitch,
    // held in the air, can be anything over the new surface) unless the mouse takes it.
    let settleLeft = 0;
    const SETTLE_PITCH = -0.2;

    /** Mouse motion (pixels). */
    function look(dx, dy) {
        if (Math.abs(dy) > 1) settleLeft = 0;
        const a = -dx * c.sensitivity, h = Math.sin(a / 2);
        const turn = [c.up[0] * h, c.up[1] * h, c.up[2] * h, Math.cos(a / 2)];
        c.fwd = norm(qRot(turn, c.fwd));
        c.pitch = clamp(c.pitch - dy * c.sensitivity, PITCH_MIN, PITCH_MAX);
    }

    /** `carry`: on a surface (forward turns with up); else in the air (the view held). */
    function update(dt, pivot, targetUp, carry = true) {
        const held = view();
        const nu = rotateTowards(c.up, targetUp, 1 - Math.exp(-c.upRate * dt));
        const carried = qRot(rotationBetween(c.up, nu), c.fwd);
        c.up = nu;
        const f = madd(held, c.up, -dot(held, c.up));
        if (!carry && Math.hypot(...f) > 0.2) {
            c.fwd = norm(f);
            c.pitch = clamp(Math.asin(clamp(dot(held, c.up), -1, 1)), PITCH_MIN, PITCH_MAX);
        } else {
            c.fwd = norm(madd(carried, c.up, -dot(carried, c.up)));
        }
        if (settleLeft > 0) {
            settleLeft -= dt;
            c.pitch += (SETTLE_PITCH - c.pitch) * (1 - Math.exp(-9 * dt));
        }
        const dir = view(), z = c.size;
        let want = c.distance * z;
        if (raycast) {
            const hit = raycast(pivot, scale(dir, -1), want + 0.4 * z);
            if (hit) want = Math.max(0.8 * z, hit.distance - 0.4 * z);
        }
        // In at once, out gently (and at once to a new size's distance).
        c.dist = want < c.dist ? want : c.dist + (want - c.dist) * (1 - Math.exp(-3 * dt));
        // Pulled in close, it rises along up rather than into the machine.
        c.eye = madd(madd(pivot, dir, -c.dist), c.up, Math.max(0, 3 * z - c.dist) * 0.6);
        // Shaken: the view turned by a smooth noise as big as the trauma squared (a jolt kicks
        // it, then it dies away in about a second).
        let target = madd(pivot, dir, 4 * z);
        trauma = Math.max(0, trauma - dt * 1.4);
        if (trauma > 0) {
            shakeT += dt;
            const k = trauma * trauma * 0.06 * Math.hypot(...sub(target, c.eye));
            const right = cross(dir, c.up);
            target = madd(madd(target, right, k * wobble(shakeT * 23, 1)), c.up, k * wobble(shakeT * 21, 7));
        }
        scene.setCamera({ fov: c.fov, near: 0.1 * Math.min(1, z), far: 6000, position: c.eye, target, up: c.up });
    }
    let trauma = 0, shakeT = 0;
    // A smooth noise in [-1, 1]: a few sines at unrelated rates.
    const wobble = (t, s) => (Math.sin(t + s) + 0.6 * Math.sin(1.73 * t + 2.1 * s) + 0.4 * Math.sin(2.97 * t + 0.7 * s)) / 2;

    return {
        state: c,
        look,
        update,
        /** Follow something `size` times the size it was made for. */
        setSize(size) { c.size = size; },
        /** A jolt (0..1): the view shakes as much as the trauma it adds up to, squared. */
        shake(amount) { trauma = Math.min(1, trauma + amount); },
        /** Landed on a surface: ease the pitch back to look along it. */
        settle() { if (c.pitch > SETTLE_PITCH + 0.35 || c.pitch < -1.0) settleLeft = 0.5; },
        /** Where it looks (what a launch goes toward). */
        aim: view,
        /** Forward and right on the plane square to up (what the keys move along). */
        basis() { return { fwd: c.fwd, right: cross(c.fwd, c.up), up: c.up }; },
        /** Look along `yaw` about the world's up (0: -z). */
        face(yaw, pitch = c.pitch) { c.up = [0, 1, 0]; c.fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)]; c.pitch = pitch; },
    };
}
