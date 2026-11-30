// stage.js — the one scene every mode draws into: the orbit viewport, the
// kit's time-of-day rig (HDR sky + sun, and at night the meadow's fireflies
// via onSky), the ground, a 1.8 m post for scale, and the wind bro.scene
// sways the plants' vegetation records in. Each mode sets the wind and the
// shadow scale it wants when it is entered (main.js).

import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { daylight } from "/lib/kit/sky.js";

export const vp = sceneViewport('#stage', {
    orbit: { target: [0, 2, 0], dist: 18, fov: 50, near: 0.1, far: 4000, rot: orbitRotation(Math.PI * 0.3, -0.18) },
    // Nothing to pick, so the left button orbits and the right one pans.
    controls: { orbitButton: 0, panButton: 2, minDist: 1, maxDist: 2000 },
});
export const { scene } = vp;
scene.setMSAA(4);

const skyHooks = [];
/** `fn(preset)` runs whenever the time of day changes. */
export function onSky(fn) { skyHooks.push(fn); }

export const sky = daylight(scene, {
    order: ['dawn', 'noon', 'golden', 'night'], pcf: 3, ground: [0.11, 0.15, 0.06],
    onChange: (p) => { for (const fn of skyHooks) fn(p); },
});
vp.onFrame((dt) => sky.update(dt));

export const ground = scene.createMesh({
    mesh: 'plane', halfW: 600, halfD: 600, y: 0,
    // Linear albedo of a grass meadow (~0.07): lighter reads as a pale felt
    // under the noon sun.
    color: [0.065, 0.09, 0.035], metallic: 0, roughness: 1.0, receivesShadow: true,
});

// A person for scale: a 1.8 m post, 0.45 m wide.
export const person = scene.createMesh({
    mesh: 'box', halfW: 0.225, halfH: 0.9, halfD: 0.15, y: 0.9,
    color: [0.6, 0.3, 0.2], metallic: 0, roughness: 0.8, castsShadow: true, receivesShadow: true,
});

/** Look at `target` from `dist` metres off, the eye at height `eyeY`, from compass angle `yaw`. */
export function lookFrom(target, dist, eyeY, yaw = 0.9) {
    const pitch = Math.asin(Math.max(-0.99, Math.min(0.99, (target[1] - eyeY) / dist)));
    vp.reframe(target, dist, { yaw, pitch });
}
