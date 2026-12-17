// heron.js — the creek's heron (lib/nature/heron.js): it fishes the stream's
// shallows, goes up and rows off along the stream, and fishes on where it comes
// down; one gone far from the eye is put down afresh up or down the stream.
import { createHeron as heronIn } from "/lib/nature/heron.js";
import { middle, halfWidth, pastEdge, landAt } from "/app/land.js";

/** Somewhere to fish near z: a shallow by the edge of the stream. */
function shallow(near, rnd, within = 16) {
    const z0 = Array.isArray(near) ? near[1] : near;
    let best = null, good = -1e9;
    for (let i = 0; i < 300; i++) {
        const z = z0 + (rnd() - 0.5) * within, x = middle(z) + (rnd() < 0.5 ? -1 : 1) * halfWidth(z) * (0.55 + 0.4 * rnd()), y = landAt(x, z);
        const worth = -Math.abs(y + 0.1) * 12 - 0.05 * Math.abs(z - z0);
        if (worth > good) { good = worth; best = [x, y, z]; }
    }
    return best;
}

/** The heron: update(dt, eye, day), and onFlush, called as it goes up. */
export function createHeron(scene) {
    return heronIn(scene, {
        // (To begin with, in sight from the bank.)
        ground: landAt, first: (rnd) => shallow(-15, rnd, 5), yaw: Math.PI * 0.85,
        near: 11, wary: 17, stays: [80, 210],
        spot: shallow,
        // In the shallows, not past the water's edge.
        step: (x, z) => { const y = landAt(x, z); return y < -0.03 && y > -0.2 && pastEdge(x, z) < -0.1; },
        // Put up, along the stream the way it is from the eye already.
        away: (at, eye, rnd) => at[2] + (at[2] < eye[2] ? -1 : 1) * (48 + 22 * rnd()),
        // Tired of a place, past the eye as often as not, along the stream; not a short way.
        tired: (at, eye, off, rnd) => { const z = eye[2] + (at[2] < eye[2] ? 1 : -1) * (24 + 20 * rnd()) * (rnd() < 0.6 || off > 60 ? 1 : -1.8); return Math.abs(z - at[2]) > 26 ? z : null; },
        // Far behind, another, up or down the stream.
        anew: (at, eye, off, rnd) => (off > 130 ? shallow(eye[2] + (at[2] < eye[2] ? -1 : 1) * (60 + 30 * rnd()), rnd) : null),
        // It follows the stream's bends, flying.
        route: (x, z, mid) => x + (middle(z) + 1.2 * Math.sin(z * 0.13) - x) * mid,
    });
}
