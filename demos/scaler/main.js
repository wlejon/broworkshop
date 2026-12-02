// demos/scaler — a climbing machine in a few blocks of metropolis at SCALE of
// its size. A capsule moved by controller.js (run, sprint, slide, step onto
// what is about its height, thrust where it looks, and with grip (G) every
// taller surface is ground: up a wall, over a roof's edge and down the
// facade), drawn as a four-legged walker (walker.js) whose feet find
// whatever it stands on. Its weight bears on the roofs through its feet, its
// footfalls dent what it walks on, and what it flies into or comes down on
// hard is struck by the whole machine: a building dents (the buildings are
// bro.dynamics structures), the street craters (ground.js).

import { SKY, daylight } from "/lib/kit/sky.js";
import { createCity, SCALE } from "./city.js";
import { createController } from "./controller.js";
import { createChaseCamera } from "./camera.js";
import { createWalker } from "./walker.js";
import { createGround } from "./ground.js";
import { add, sub, scale, madd, dot, cross, len, norm, lerp, basisQuat, rotationBetween, rotateTowards, qRot } from "./vec.js";

const ENV = 1, CLIMBER = 2;
const STEP = 1 / 120, WORLD_STEP = 1 / 60;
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

const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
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
function raycast(o, d, max) {
    let best = null;
    const h = world.raycast(o, d, max, ENV);
    if (h) best = { point: h.point, normal: h.normal, body: h.body, distance: h.distance, g: -1 };
    if (city) {
        // (A standing building's cells near it are bodies too, where its cells are: the same
        // surface, which the city's hit knows how it is drawn.)
        const s = city.raycast(o, d, best ? best.distance + 0.05 : max);
        // (Where it is drawn is worked out only when asked: the feet ask, the controller and the
        // camera do not.)
        if (s && (!best || s.distance < best.distance + 0.05)) {
            best = { point: s.point, normal: s.normal, body: -1, distance: s.distance, g: s.g, hit: s, get drawn() { return (this._drawn ??= city.drawn(s)); } };
        }
    }
    return best;
}

const ctl = createController(world, { mask: ENV, position: SPAWN, raycast });
const T = ctl.tuning;
const cam = createChaseCamera(scene, { raycast });
cam.face(0, -0.22);

// A kinematic body where the climber is, so the buildings stand solid about it.
const follower = world.addCapsule({ position: SPAWN, radius: T.radius, halfHeight: ctl.halfSeg(), kinematic: true, layers: CLIMBER, mask: ENV });

// --- the body -------------------------------------------------------------------------------
// The machine drawn (walker.js); the capsule the controller moves, shown with V.
const body = scene.createNode({ name: 'climber' });
const hull = scene.createMesh({ mesh: Mesh.capsule(T.radius, T.height / 2 - T.radius, 24, 12), color: [0.85, 0.22, 0.03], roughness: 0.45, metallic: 0.2, castsShadow: false, receivesShadow: true });
body.add(hull);
body.visible = false;
const walker = createWalker(scene, { raycast, onPlant });

const look = {
    p: SPAWN.slice(),     // drawn centre, eased toward the controller's
    up: [0, 1, 0],
    upW: [0, 0, 0],       // its turning rate (rad/s about an axis)
    face: [0, 0, -1],     // where the visor points (square to up)
    faceW: 0,             // its turning rate about up (rad/s)
    squash: 0, squashV: 0,
    lean: [0, 0, 0],      // tilt toward acceleration (a vector square to up)
    lastV: [0, 0, 0],
    crouch: 0,
};

function drawBody(dt) {
    const s = ctl.state;
    look.p = lerp(look.p, s.p, 1 - Math.exp(-35 * dt));
    // Up turns on a critically damped spring: a turn onto a wall or over an edge eases in and
    // out as one deliberate swing, and a flicker of the controller's up is smoothed away.
    {
        const W = 11, d = Math.max(-1, Math.min(1, dot(look.up, s.up)));
        const axis = cross(look.up, s.up), sn = len(axis);
        const err = sn > 1e-6 ? scale(axis, Math.atan2(sn, d) / sn) : [0, 0, 0];
        look.upW = madd(look.upW, add(scale(err, W * W), scale(look.upW, -2 * W)), dt);
        const a = len(look.upW) * dt;
        // (The facing turns with up, so running into a wall it comes to face up the wall.)
        if (a > 1e-7) {
            const k = scale(look.upW, Math.sin(a / 2) / len(look.upW));
            const q = [k[0], k[1], k[2], Math.cos(a / 2)];
            look.up = norm(qRot(q, look.up));
            look.face = qRot(q, look.face);
        }
        // (Never more than a quarter turn behind.)
        if (dot(look.up, s.up) < 0) {
            const q = rotationBetween(look.up, rotateTowards(look.up, s.up, 0.5));
            look.up = norm(qRot(q, look.up));
            look.face = qRot(q, look.face);
        }
    }
    // Face where it goes, or where the camera looks when it stands still (between the two by
    // its speed), turning at no more than a deliberate rate.
    {
        const sq = (v) => madd(v, look.up, -dot(v, look.up));
        const vt = sq(s.v), cf = sq(cam.basis().fwd);
        const cdir = len(cf) > 1e-3 ? norm(cf) : look.face;
        let vdir = len(vt) > 1e-3 ? norm(vt) : look.face;
        // (Going back toward the camera it backs up, facing on, rather than turning about.)
        if (dot(vdir, cdir) < -0.3) vdir = cdir;
        const w = Math.max(0, Math.min(1, (len(vt) - 0.5) / 1.5));
        let want = add(scale(cdir, 1 - w), scale(vdir, w));
        want = len(want) > 1e-3 ? norm(want) : look.face;
        // (A spring on the heading, as on up: a turn starts and ends smoothly, no faster than 7 rad/s.)
        look.face = norm(sq(look.face));
        const err = Math.atan2(dot(cross(look.face, want), look.up), dot(look.face, want));
        const Wf = 12;
        look.faceW += (Wf * Wf * err - 2 * Wf * look.faceW) * dt;
        look.faceW = Math.max(-7, Math.min(7, look.faceW));
        const a = look.faceW * dt;
        look.face = norm(sq(qRot([look.up[0] * Math.sin(a / 2), look.up[1] * Math.sin(a / 2), look.up[2] * Math.sin(a / 2), Math.cos(a / 2)], look.face)));
    }
    // Squash: a spring the landings and jumps kick.
    const k = 260, c = 18;
    look.squashV += (-k * look.squash - c * look.squashV) * dt;
    look.squash += look.squashV * dt;
    // Lean into acceleration.
    const acc = scale(sub(s.v, look.lastV), 1 / Math.max(dt, 1e-4));
    look.lastV = s.v.slice();
    const at = madd(acc, look.up, -dot(acc, look.up));
    look.lean = lerp(look.lean, scale(at, 0.012), 1 - Math.exp(-10 * dt));
    if (len(look.lean) > 0.35) look.lean = scale(norm(look.lean), 0.35);
    look.crouch += ((s.crouch ? 1 : 0) - look.crouch) * (1 - Math.exp(-18 * dt));

    const tilted = norm(add(look.up, look.lean));
    const sq = Math.max(-0.4, Math.min(0.4, look.squash));
    const hs = 1 - look.crouch * (1 - T.crouchHeight / T.height);
    body.position = look.p;
    body.quaternion = basisQuat(tilted, look.face);
    hull.scale = [1 + sq * 0.5, hs * (1 - sq), 1 + sq * 0.5];
    walker.update(dt, {
        p: look.p, up: tilted, face: look.face, feetBelow: ctl.halfSeg() + T.radius + look.crouch * 0.0,
        v: s.v, grounded: !!s.ground || !!s.mantle, airTime: s.airTime, thrust: s.thrust, squash: sq - look.crouch * 0.35,
    });
}

// --- input ----------------------------------------------------------------------------------
const keys = new Set();
let jumpQueued = false;
const input = { forward: 0, right: 0, sprint: false, crouch: false };
window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === ' ' && !keys.has(' ')) jumpQueued = true;
    if (k === 'g' && !keys.has('g')) ctl.state.grip = !ctl.state.grip;
    if (k === 'r' && !keys.has('r')) respawn();
    if (k === 'f' && !keys.has('f')) bash();
    if (k === 'v' && !keys.has('v')) { body.visible = !body.visible; walker.setVisible(!body.visible); }
    if (k === '[') T.mass = Math.max(1000, T.mass / 1.5);
    if (k === ']') T.mass = Math.min(60000, T.mass * 1.5);
    keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousedown', (e) => {
    if (e.button === 2) { bash(); return; }
    if (canvas.requestPointerLock && document.pointerLockElement !== canvas) canvas.requestPointerLock();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas || (e.buttons & 1)) cam.look(e.movementX || 0, e.movementY || 0);
});

function respawn() {
    ctl.teleport(SPAWN);
    look.p = SPAWN.slice();
    cam.face(0, -0.22);
}

function readInput() {
    input.forward = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
    input.right = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    input.sprint = keys.has('shift');
    input.crouch = keys.has('control') || keys.has('c');
    input.jumpHeld = keys.has(' ');
}

// --- weight on the buildings, through its feet ---------------------------------------------
let dents = 0;
const weightN = () => T.mass * T.gravity;

// A foot set down while it goes (speed: the machine's): it strikes what it lands on, harder the
// faster it goes (a building's; the street and the props take it). Feet shuffled standing still
// strike nothing.
function onPlant(foot, speed) {
    if (speed < 1.5 || !foot.hit || !(foot.hit.g >= 0) || !city) return;
    const into = scale(foot.normal, -(1.5 + speed * 0.25));
    if (city.strike(foot.hit.hit, foot.pos, into, T.mass * 0.5, 0.6) > 0) dents++;
}

// A ram: the machine drives into what is in front of it where you look, its thrusters behind it,
// held to its own breadth, so what that cannot dent it tears through (a way out of a building it
// has got into, or a way in). Nothing in reach: a lunge.
const BASH = { reach: 3.5, speed: 60, size: 2.0, widest: 8, lunge: 7, wait: 0.6 };
let bashAt = -1;
function bash() {
    if (time - bashAt < BASH.wait) return;
    bashAt = time;
    const s = ctl.state, dir = norm(cam.aim());
    const hit = city && city.raycast(s.p, dir, BASH.reach);
    s.v = madd(s.v, dir, BASH.lunge);
    look.squashV += 4;
    walker.burst();
    if (!hit) return;
    // (Its weight or the 12 t it was built at, whichever is more: a light machine rams as hard.)
    if (city.strike(hit, hit.point, scale(dir, BASH.speed), Math.max(T.mass, 12000), BASH.size, BASH.widest) > 0) dents++;
    cam.settle();
}

function onEvent(e) {
    if (e.type === 'land') {
        look.squashV -= Math.min(9, 1.2 + e.speed * 0.55);
        cam.settle();
    } else if (e.type === 'impact') {
        // The whole machine at once, where it met it: a building's cells dented, the street cratered.
        const hit = city && city.raycast(madd(e.point, e.normal, 0.6), scale(e.normal, -1), 1.2);
        if (hit) {
            if (city.strike(hit, hit.point, scale(e.normal, -e.speed), T.mass, 1.4) > 0) dents++;
        } else if (e.normal[1] > 0.6 && Math.abs(e.point[1] - ground.heightAt(e.point[0], e.point[2])) < 0.3) {
            if (ground.crater(e.point, e.speed, T.mass) > 0) { dents++; cam.settle(); }
        }
    } else if (e.type === 'jump') {
        look.squashV += e.normal ? 5 : 2;
        walker.burst();
    } else if (e.type === 'climb' || e.type === 'wrap' || e.type === 'mantle' || e.type === 'step') {
        look.squashV -= 1.5;
    }
}

function worldStep() {
    const s = ctl.state;
    world.moveTo(follower, [...s.p, ...rotationBetween([0, 1, 0], s.up)], WORLD_STEP);
    // Held awake standing still too: the structures stand solid only about awake bodies, and a
    // roof that went with its sleep would drop it through.
    world.wake(follower);
    world.step(WORLD_STEP, 4);
    if (!city) return;
    city.afterStep();
    // Its weight shared by the feet standing on buildings (the part of it straight down is what a
    // structure carries: a roof sags, a wall only takes the footfalls).
    const feet = walker.planted().filter((f) => len(sub(f.pos, s.p)) < 4);
    for (const f of feet) {
        if (f.hit && f.hit.g >= 0) city.press(f.hit.hit, f.pos, [0, -weightN() / feet.length, 0], WORLD_STEP);
    }
}

// --- the loop -------------------------------------------------------------------------------
let acc = 0, worldAcc = 0, last = 0, time = 0;
const drive = { forward: null, right: null, sprint: null, crouch: null, jumpHeld: null };   // a test's input, over the keys

function tick(dt) {
    readInput();
    for (const k of Object.keys(drive)) if (drive[k] != null) input[k] = drive[k];
    acc += dt;
    while (acc >= STEP) {
        acc -= STEP;
        time += STEP;
        const b = cam.basis();
        const wish = add(scale(b.fwd, input.forward), scale(b.right, input.right));
        ctl.step(STEP, {
            wish, sprint: input.sprint, crouch: input.crouch, jump: jumpQueued,
            jumpHeld: input.jumpHeld, aim: cam.aim(),
        });
        jumpQueued = false;
        for (const e of ctl.take()) onEvent(e);
        worldAcc += STEP;
        if (worldAcc >= WORLD_STEP - 1e-6) { worldAcc -= WORLD_STEP; worldStep(); }
    }
    drawBody(dt);
    const s = ctl.state;
    cam.update(dt, madd(look.p, look.up, 0.9), s.up, !!s.ground || !!s.mantle);
    if (window.scaler?.viewOverride) window.scaler.viewOverride(scene, look);
    if (city) city.update(dt);
    const hv = len(madd(s.v, s.up, -dot(s.v, s.up)));
    const fuel = '█'.repeat(Math.round(s.fuel * 10)).padEnd(10, '·');
    hud.textContent = `${hv.toFixed(1)} m/s  ${s.sliding ? 'sliding' : s.ground ? (dot(s.ground, [0, 1, 0]) > T.standable ? 'ground' : 'wall') : 'air'}  ` +
        `fuel ${fuel}  grip ${s.grip ? 'on' : 'off'}  ${(T.mass / 1000).toFixed(1)} t  dents ${dents}` + (city ? '' : '  (building the city...)');
}

function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    tick(dt);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// What a test drives and reads.
window.scaler = {
    ctl, cam, world, raycast, drive, look, walker, ground, SCALE,
    viewOverride: null,   // (scene, look) => sets the camera instead of the chase camera: a test's fixed view
    get city() { return city; },
    ready: cityReady,
    jump() { jumpQueued = true; },
    bash() { bash(); },
    respawn,
    get dents() { return dents; },
};
