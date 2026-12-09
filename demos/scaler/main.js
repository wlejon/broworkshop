// demos/scaler — climbing machines in a few blocks of metropolis at SCALE of
// their size: lib/climber's units (a capsule moved by its controller, run,
// sprint, slide, step onto what is about its height, thrust where it looks,
// and grab (G): hold of the wall ahead, and on a wall, up onto its ledge or
// let go; over a roof's edge onto the facade below), drawn over it, its feet
// finding whatever it stands on.
//
// The walker, a 12 t machine on four legs: its weight bears on the roofs
// through its feet, its footfalls dent what it walks on, what it flies into
// or comes down on hard is struck by the whole machine (a building dents: the
// buildings are bro.dynamics structures; the street craters: ground.js), and
// it rams (F) a way through a wall. The scout, a metre tall, is small enough
// for the storeys inside: it walks upright, climbs a wall hand over hand, and
// rams the glass out of a window and goes in. Tab takes the one you drive
// between them, the other standing where it was left.

import { SKY, daylight } from "/lib/kit/sky.js";
import { createChaseCamera } from "/lib/climber/camera.js";
import { createUnits } from "/lib/climber/units.js";
import { createFeel } from "/lib/climber/feel.js";
import { createStepPacer } from "/lib/kit/dynamics3d.js";
import { createCity, SCALE } from "./city.js";
import { createGround } from "./ground.js";

const ENV = 1, CLIMBER = 2;
const SPAWN = [24, 1.4, 4];

const canvas = document.getElementById('stage');
canvas.width = window.innerWidth || 1600;
canvas.height = window.innerHeight || 900;
const scene = canvas.getContext('scene');
const hud = document.getElementById('hud');

const sky = daylight(scene, { presets: { day: { ...SKY.afternoon, exposure: { mode: 'auto', meter: 'incident' } } }, pcf: 3, ground: [0.10, 0.11, 0.09] });
sky.apply('day');
scene.setSSAO({ enabled: true, radius: 0.6, intensity: 1, bias: 0.02 });
scene.setBloom({ threshold: 1.35, intensity: 0.3, radius: 0.5, iterations: 4 });

const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0], workers: 'auto' });
const ground = createGround(scene, world, { layers: ENV });

// Things in the street to vault, jump between and stand on: crates, a barrier, a container.
const PROPS = [
    { at: [24, 0, -8], half: [1.2, 0.6, 1.2], color: [0.32, 0.2, 0.08] },
    { at: [21.5, 0, -14], half: [1.0, 1.0, 1.0], color: [0.32, 0.2, 0.08] },
    { at: [26, 0, -20], half: [2.6, 0.55, 0.3], color: [0.5, 0.5, 0.48] },
    { at: [23.5, 0, -30], half: [1.25, 1.3, 3.0], color: [0.05, 0.16, 0.3] },
    { at: [23.5, 2.6, -30], half: [1.0, 0.5, 1.0], color: [0.32, 0.2, 0.08] },
];
for (const pr of PROPS) {
    const c = [pr.at[0], pr.at[1] + pr.half[1], pr.at[2]];
    world.addBox({ position: c, half: pr.half, mass: 0, friction: 0.9, layers: ENV });
    scene.createMesh({ mesh: Mesh.box(...pr.half), position: c, color: pr.color, roughness: 0.75, castsShadow: true, receivesShadow: true });
}

let city = null;
const cityReady = createCity(scene, world, { layers: ENV }).then((c) => {
    city = c;
    // Each lot's pavement, a kerb's height above the street.
    for (const l of c.lots) {
        const turned = Math.abs(Math.sin(l.yaw)) > 0.5;
        const hx = (turned ? l.d : l.w) * 0.5 + 1.2, hz = (turned ? l.w : l.d) * 0.5 + 1.2;
        scene.createMesh({ mesh: Mesh.box(hx, 0.06, hz), position: [l.x, 0.0, l.z], color: [0.16, 0.16, 0.165], roughness: 0.9, castsShadow: false, receivesShadow: true });
    }
    return c;
}).catch((e) => { console.error('scaler city: ' + e + '\n' + e.stack); });

// The nearest surface along a ray: a body, or a building's standing cell.
// Uses raycastSnapshot while stepAsync is in flight so 360 fps frames never stall.
function raycast(o, d, max) {
    let best = null;
    const h = world.stepping && world.raycastSnapshot
        ? world.raycastSnapshot(o, d, max, ENV)
        : world.raycast(o, d, max, ENV);
    if (h) best = { point: h.point, normal: h.normal, body: h.body, distance: h.distance, g: -1, part: 'body ' + h.body };
    if (city) {
        // (A standing building's cells near it are bodies too, where its cells are: the same
        // surface, which the city's hit knows how it is drawn.)
        const s = city.raycast(o, d, best ? best.distance + 0.05 : max);
        // (Where it is drawn is worked out only when asked: the feet ask, the controller and the
        // camera do not.)
        if (s && (!best || s.distance < best.distance + 0.05)) {
            best = { point: s.point, normal: s.normal, body: -1, distance: s.distance, g: s.g, part: s.part, hit: s, get drawn() { return (this._drawn ??= city.drawn(s)); } };
        }
    }
    return best;
}

const cam = createChaseCamera(scene, { raycast });
cam.face(0, -0.22);
const feel = createFeel(scene, { cam });
const units = createUnits(scene, world, {
    cam, raycast, city: () => city, env: ENV, climber: CLIMBER, spawn: SPAWN,
    // (A hard landing on the street craters it.)
    onImpact: (p, n, speed, mass) => (n[1] > 0.6 && Math.abs(p[1] - ground.heightAt(p[0], p[2])) < 0.3 ? ground.crater(p, speed, mass) : 0),
    on: feel.on,
});

// --- input ----------------------------------------------------------------------------------
const keys = new Set();
let jumpQueued = false, grabQueued = false;
const input = { wish: [0, 0, 0], sprint: false, crouch: false, jumpHeld: false, grab: false };
window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'tab') { e.preventDefault?.(); if (!keys.has('tab')) units.switchTo((units.active + 1) % units.list.length); }
    if (k === ' ' && !keys.has(' ')) jumpQueued = true;
    if (k === 'g' && !keys.has('g')) grabQueued = true;
    if (k === 'r' && !keys.has('r')) units.respawn();
    if (k === 'f' && !keys.has('f')) units.bash();
    if (k === 'v' && !keys.has('v')) units.toggleCapsule();
    if (k === '[') units.weight(1 / 1.5);
    if (k === ']') units.weight(1.5);
    keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
// A click only takes the mouse for looking: every action is on a key.
canvas.addEventListener('mousedown', () => {
    if (canvas.requestPointerLock && document.pointerLockElement !== canvas) canvas.requestPointerLock();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas || (e.buttons & 1)) cam.look(e.movementX || 0, e.movementY || 0);
});

const drive = { forward: null, right: null, sprint: null, crouch: null, jumpHeld: null };   // a test's input, over the keys
function readInput() {
    const k = {
        forward: (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0),
        right: (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0),
        sprint: keys.has('shift'), crouch: keys.has('control') || keys.has('c'), jumpHeld: keys.has(' '),
    };
    for (const n of Object.keys(drive)) if (drive[n] != null) k[n] = drive[n];
    const b = cam.basis();
    input.wish = [b.fwd[0] * k.forward + b.right[0] * k.right, b.fwd[1] * k.forward + b.right[1] * k.right, b.fwd[2] * k.forward + b.right[2] * k.right];
    input.sprint = k.sprint; input.crouch = k.crouch; input.jumpHeld = k.jumpHeld;
}

// Each 60 Hz tick: what the last step did to the city, the units driven, and the next step
// begun on the world's thread, run while frames are drawn; left for a later frame (false)
// when the last is not done and waiting for it would stall this one (createStepPacer).
const pacer = createStepPacer(world);
let lastDt = 1 / 60;
function stepWorld(dt, drive) {
    if (!pacer.ready()) return false;
    city?.afterStep(lastDt);
    drive?.(dt);
    world.stepAsync(dt, 4);
    lastDt = dt;
    return true;
}

// --- the loop -------------------------------------------------------------------------------
let last = 0;
function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    pacer.frame();
    readInput();
    input.grab = grabQueued;
    units.tick(dt, input, jumpQueued, stepWorld);
    jumpQueued = false;
    grabQueued = false;
    if (window.scaler?.viewOverride) window.scaler.viewOverride(scene, units.cur().look);
    feel.update(dt);
    if (city) { city.setEye(cam.state.eye); city.update(dt, units.worldAlpha); }
    hud.textContent = units.status() + (city ? '' : '  (building the city...)');
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// What a test drives and reads (ctl, look, walker: the unit driven).
window.scaler = {
    cam, world, raycast, drive, ground, SCALE, units: units.list,
    get ctl() { return units.cur().ctl; },
    get look() { return units.cur().look; },
    get walker() { return units.cur().drawn; },
    get unit() { return units.cur(); },
    viewOverride: null,   // (scene, look) => sets the camera instead of the chase camera: a test's fixed view
    get city() { return city; },
    ready: cityReady,
    jump() { jumpQueued = true; },
    grab() { grabQueued = true; },
    bash() { units.bash(); },
    switchTo: (i) => units.switchTo(i),
    respawn: () => units.respawn(),
    get dents() { return units.dents; },
    get panes() { return units.panes; },
};
