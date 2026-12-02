// demos/scaler/camera.js — a chase camera whose "up" follows the climber's,
// so a wall it walks is the floor on screen too. Its forward is carried
// round with up as up turns (run into a wall looking at it, and you are
// looking up it), the mouse turns it about up and pitches it, and it is
// pulled in front of anything between it and the climber.

import { madd, dot, cross, norm, scale, rotateTowards, rotationBetween, qRot, add } from "./vec.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createChaseCamera(scene, { raycast = null, distance = 7.5, fov = 70 } = {}) {
    const c = {
        up: [0, 1, 0],
        fwd: [0, 0, -1],     // square to up: where W goes
        pitch: -0.25,
        distance,
        fov,
        eye: [0, 3, 8],
        dist: distance,      // pulled in by what is in the way, eased back out
        upRate: 7,           // 1/s
        sensitivity: 0.0024,
    };

    // A heading it swings round to (a jump off a wall: where it is going), until reached or the mouse moves.
    let headTo = null, headRate = 0, headLeft = 0;

    /** Swing forward round to `dir` (made square to up) at `rate` (1/s), for `time` s. */
    function turnTo(dir, rate = 7, time = 0.8) { headTo = dir.slice(); headRate = rate; headLeft = time; }

    /** Mouse motion (pixels). */
    function look(dx, dy) {
        if (Math.abs(dx) > 2) headTo = null;
        const a = -dx * c.sensitivity, h = Math.sin(a / 2);
        const turn = [c.up[0] * h, c.up[1] * h, c.up[2] * h, Math.cos(a / 2)];
        c.fwd = norm(qRot(turn, c.fwd));
        c.pitch = clamp(c.pitch - dy * c.sensitivity, -1.35, 1.25);
    }

    function update(dt, pivot, targetUp) {
        const nu = rotateTowards(c.up, targetUp, 1 - Math.exp(-c.upRate * dt));
        c.fwd = qRot(rotationBetween(c.up, nu), c.fwd);
        c.up = nu;
        c.fwd = norm(madd(c.fwd, c.up, -dot(c.fwd, c.up)));
        if (headTo) {
            // (Held for a while: up is still turning, and what is square to it with it.)
            headLeft -= dt;
            const h = madd(headTo, c.up, -dot(headTo, c.up));
            if (headLeft <= 0) headTo = null;
            else if (Math.hypot(...h) > 0.2) {
                const f = rotateTowards(c.fwd, norm(h), 1 - Math.exp(-headRate * dt));
                c.fwd = norm(madd(f, c.up, -dot(f, c.up)));
            }
        }
        const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
        const dir = norm(add(scale(c.fwd, cp), scale(c.up, sp)));
        let want = c.distance;
        if (raycast) {
            const hit = raycast(pivot, scale(dir, -1), c.distance + 0.4);
            if (hit) want = Math.max(0.8, hit.distance - 0.4);
        }
        // In at once, out gently.
        c.dist = want < c.dist ? want : c.dist + (want - c.dist) * (1 - Math.exp(-3 * dt));
        c.eye = madd(pivot, dir, -c.dist);
        scene.setCamera({ fov: c.fov, near: 0.1, far: 6000, position: c.eye, target: madd(pivot, dir, 4), up: c.up });
    }

    return {
        state: c,
        look,
        turnTo,
        update,
        /** Forward and right on the plane square to up (what the keys move along). */
        basis() { return { fwd: c.fwd, right: cross(c.fwd, c.up), up: c.up }; },
        /** Look along `yaw` about the world's up (0: -z). */
        face(yaw, pitch = c.pitch) { c.up = [0, 1, 0]; c.fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)]; c.pitch = pitch; },
    };
}
