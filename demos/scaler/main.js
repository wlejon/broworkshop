// demos/scaler — climbing machines in a few blocks of metropolis at SCALE of
// their size. Each is a capsule moved by controller.js (run, sprint, slide,
// step onto what is about its height, thrust where it looks, and with grip (G)
// every taller surface is ground: up a wall, over a roof's edge and down the
// facade), drawn over it, its feet finding whatever it stands on.
//
// The walker, a 12 t machine on four legs (walker.js): its weight bears on
// the roofs through its feet, its footfalls dent what it walks on, what it
// flies into or comes down on hard is struck by the whole machine (a
// building dents: the buildings are bro.dynamics structures; the street
// craters: ground.js), and it rams (F) a way through a wall. The scout, a
// metre tall on the same controller (biped.js), is small enough for the
// storeys inside: it walks upright and climbs a wall hand over hand. Tab
// takes the one you drive between them, the other standing where it was left.

import { SKY, daylight } from "/lib/kit/sky.js";
import { createCity, SCALE } from "./city.js";
import { createController } from "./controller.js";
import { createChaseCamera } from "./camera.js";
import { createWalker } from "./walker.js";
import { createBiped } from "./biped.js";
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

// --- the units ------------------------------------------------------------------------------
// Each on the same controller, tuned to its size. `size` scales the camera and the lengths the
// controller looks about with; `ram` is F's blow (mass: no lighter than this; widest: m across).
const UNITS = [
    {
        name: 'walker', spawn: SPAWN, size: 1, tuning: {},
        ram: { reach: 3.5, speed: 60, mass: 12000, size: 2.0, widest: 8, lunge: 7 },
        draw: (u) => createWalker(scene, { raycast, onPlant: (f, sp) => onPlant(u, f, sp) }),
    },
    {
        name: 'scout', spawn: [27, 0.6, 6.5], size: 0.4,
        tuning: {
            size: 0.4, radius: 0.2, height: 1.0, crouchHeight: 0.62,
            walk: 4.2, sprint: 7, crouchWalk: 2, climb: 2.2,
            launch: 7.5, airBurst: 6, thrust: 20, stepReach: 0.55, footprint: 0.35, snap: 0.3,
            slideBoost: 2, slideMin: 4.5, slideStop: 1.8, mass: 160,
        },
        // (It breaks glass: the pane it hits, or one within half a metre, and nothing else.)
        ram: { reach: 1.4, glass: 0.5, lunge: 3.5 },
        draw: (u) => createBiped(scene, { raycast, onPlant: (f, sp) => onPlant(u, f, sp), height: 1.0, name: 'scout' }),
    },
];

function makeUnit(spec) {
    const ctl = createController(world, { mask: ENV, position: spec.spawn, raycast, tuning: spec.tuning });
    const T = ctl.tuning;
    const u = {
        spec, ctl, T,
        // A kinematic body where it is, so the buildings stand solid about it.
        follower: world.addCapsule({ position: spec.spawn, radius: T.radius, halfHeight: ctl.halfSeg(), kinematic: true, layers: CLIMBER, mask: ENV }),
        // The capsule the controller moves, shown with V.
        body: scene.createNode({ name: spec.name + '_capsule' }),
        hull: scene.createMesh({ mesh: Mesh.capsule(T.radius, T.height / 2 - T.radius, 24, 12), color: [0.85, 0.22, 0.03], roughness: 0.45, metallic: 0.2, castsShadow: false, receivesShadow: true }),
        look: {
            p: spec.spawn.slice(),     // drawn centre, eased toward the controller's
            up: [0, 1, 0],
            upW: [0, 0, 0],            // its turning rate (rad/s about an axis)
            face: [0, 0, -1],          // where the visor points (square to up)
            faceW: 0,                  // its turning rate about up (rad/s)
            squash: 0, squashV: 0,
            lean: [0, 0, 0],           // tilt toward acceleration (a vector square to up)
            lastV: [0, 0, 0],
            crouch: 0,
        },
        aim: [0, 0, -1],               // where it last looked (an idle unit's)
        drawn: null,
    };
    u.body.add(u.hull);
    u.body.visible = false;
    u.drawn = spec.draw(u);
    return u;
}

const units = UNITS.map(makeUnit);
let active = 0;
const cur = () => units[active];

const cam = createChaseCamera(scene, { raycast });
cam.face(0, -0.22);

function drawBody(u, dt, driven) {
    const { ctl, T, look } = u;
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
    // its speed), turning at no more than a deliberate rate. (One not driven keeps its facing.)
    {
        const sq = (v) => madd(v, look.up, -dot(v, look.up));
        const vt = sq(s.v), cf = driven ? sq(cam.basis().fwd) : look.face;
        const cdir = len(cf) > 1e-3 ? norm(cf) : look.face;
        let vdir = len(vt) > 1e-3 ? norm(vt) : look.face;
        // (Going back toward the camera it backs up, facing on, rather than turning about.)
        if (dot(vdir, cdir) < -0.3) vdir = cdir;
        const w = Math.max(0, Math.min(1, (len(vt) - 0.5 * T.size) / (1.5 * T.size)));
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
    u.body.position = look.p;
    u.body.quaternion = basisQuat(tilted, look.face);
    u.hull.scale = [1 + sq * 0.5, hs * (1 - sq), 1 + sq * 0.5];
    u.drawn.update(dt, {
        p: look.p, up: tilted, face: look.face, feetBelow: ctl.halfSeg() + T.radius,
        v: s.v, grounded: !!s.ground || !!s.mantle, airTime: s.airTime, thrust: s.thrust, squash: sq - look.crouch * 0.35,
        crouch: look.crouch, mantle: s.mantle ? s.mantle.to : null,
    });
}

// --- input ----------------------------------------------------------------------------------
const keys = new Set();
let jumpQueued = false;
const input = { forward: 0, right: 0, sprint: false, crouch: false };
window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const u = cur();
    if (k === 'tab') { e.preventDefault?.(); if (!keys.has('tab')) switchTo((active + 1) % units.length); }
    if (k === ' ' && !keys.has(' ')) jumpQueued = true;
    if (k === 'g' && !keys.has('g')) u.ctl.state.grip = !u.ctl.state.grip;
    if (k === 'r' && !keys.has('r')) respawn();
    if (k === 'f' && !keys.has('f')) bash();
    if (k === 'v' && !keys.has('v')) { u.body.visible = !u.body.visible; u.drawn.setVisible(!u.body.visible); }
    if (k === '[') u.T.mass = Math.max(u.spec.tuning.mass ?? 1000, u.T.mass / 1.5);
    if (k === ']') u.T.mass = Math.min(60000, u.T.mass * 1.5);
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

// Drive another unit: the camera goes to it, looking where it faces.
function switchTo(i) {
    cur().aim = cam.aim();
    active = i;
    const u = cur();
    cam.setSize(u.spec.size);
    const f = u.look.face;
    cam.face(Math.atan2(-f[0], -f[2]), -0.22);
}

function respawn() {
    const u = cur();
    u.ctl.teleport(u.spec.spawn);
    u.look.p = u.spec.spawn.slice();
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
let dents = 0, panes = 0;

// A foot set down while it goes (speed: the machine's): it strikes what it lands on, harder the
// faster it goes (a building's; the street and the props take it). Feet shuffled standing still
// strike nothing.
function onPlant(u, foot, speed) {
    if (speed < 1.5 * u.spec.size || !foot.hit || !(foot.hit.g >= 0) || !city) return;
    const into = scale(foot.normal, -(1.5 + speed * 0.25));
    if (city.strike(foot.hit.hit, foot.pos, into, u.T.mass * 0.5, 0.6 * u.spec.size) > 0) dents++;
}

// A ram: the machine drives into what is in front of it, its thrusters behind it. The walker's is
// held to its own breadth, so what that cannot dent it tears through (a way out of a building it
// has got into, or a way in). The scout's breaks the pane of glass it meets and leaves the wall
// whole. Where you look; nothing there in reach, the wall it is on (climbing, the camera looks
// anywhere); else straight ahead. Nothing in reach: a lunge.
let bashAt = -1;
function bash() {
    if (time - bashAt < 0.6) return;
    bashAt = time;
    const u = cur(), R = u.spec.ram, s = u.ctl.state;
    const ways = [norm(cam.aim())];
    if (s.ground && dot(s.ground, [0, 1, 0]) < u.T.standable) ways.push(scale(s.ground, -1));
    ways.push(norm(madd(u.look.face, u.look.up, -dot(u.look.face, u.look.up))));
    let dir = ways[0], hit = null;
    for (const way of city ? ways : []) {
        hit = city.raycast(s.p, way, R.reach);
        if (hit) { dir = way; break; }
    }
    s.v = madd(s.v, dir, R.lunge);
    u.look.squashV += 4;
    u.drawn.burst();
    if (!hit) return;
    if (R.glass != null) {
        const pane = city.breakPane(hit, R.glass);
        if (pane) {
            panes++;
            // Through it: across the face to before its middle (high enough over the sill for
            // the body), then in, a metre past it (breachStep).
            const mid = [pane.at[0], Math.max(pane.at[1], pane.sill + 0.6 * u.T.height), pane.at[2]];
            u.breach = { front: madd(mid, pane.inward, -(u.T.radius + 0.3)), inside: madd(mid, pane.inward, 1.0), until: time + 0.35 };
            breachStep(u);
        }
    } else if (city.strike(hit, hit.point, scale(dir, R.speed), Math.max(u.T.mass, R.mass), R.size, R.widest) > 0) {
        // (Its weight or the mass it rams with, whichever is more: a lightened walker rams as hard.)
        dents++;
    }
    cam.settle();
}

// Thrown to `to` in `t` s (up against the fall on the way), no faster than 10 m/s.
function flingTo(u, to, t) {
    const s = u.ctl.state, v = scale(sub(to, s.p), 1 / t);
    v[1] += 0.5 * 9.81 * t;
    u.ctl.fling(len(v) > 10 ? scale(v, 10 / len(v)) : v, t + 0.1);
}

// A scout going in through the pane it broke: steered across the face to before the pane, and
// once there (or out of time) thrown in through it.
function breachStep(u) {
    const B = u.breach, s = u.ctl.state;
    if (!B) return;
    const off = sub(B.front, s.p);
    if (len(off) > 0.12 && time < B.until) {
        flingTo(u, B.front, Math.max(0.08, Math.min(0.2, B.until - time)));
        return;
    }
    flingTo(u, B.inside, 0.3);
    u.breach = null;
}

function onEvent(u, e) {
    const { look, T } = u, driven = u === cur();
    if (e.type === 'land') {
        look.squashV -= Math.min(9, 1.2 + e.speed * 0.55);
        if (driven) cam.settle();
    } else if (e.type === 'impact') {
        // The whole machine at once, where it met it: a building's cells dented, the street cratered.
        const hit = city && city.raycast(madd(e.point, e.normal, 0.6 * T.size), scale(e.normal, -1), 1.2 * T.size);
        if (hit) {
            if (city.strike(hit, hit.point, scale(e.normal, -e.speed), T.mass, 1.4 * T.size) > 0) dents++;
        } else if (e.normal[1] > 0.6 && Math.abs(e.point[1] - ground.heightAt(e.point[0], e.point[2])) < 0.3) {
            if (ground.crater(e.point, e.speed, T.mass) > 0) { dents++; if (driven) cam.settle(); }
        }
    } else if (e.type === 'jump') {
        look.squashV += e.normal ? 5 : 2;
        u.drawn.burst();
    } else if (e.type === 'climb' || e.type === 'wrap' || e.type === 'mantle' || e.type === 'step') {
        look.squashV -= 1.5;
    }
}

function worldStep() {
    for (const u of units) {
        const s = u.ctl.state;
        world.moveTo(u.follower, [...s.p, ...rotationBetween([0, 1, 0], s.up)], WORLD_STEP);
        // Held awake standing still too: the structures stand solid only about awake bodies, and
        // a roof that went with its sleep would drop it through.
        world.wake(u.follower);
    }
    world.step(WORLD_STEP, 4);
    if (!city) return;
    city.afterStep();
    // Its weight shared by what it stands on of the buildings (the part of it straight down is
    // what a structure carries: a roof sags, a wall only takes the footfalls).
    for (const u of units) {
        const s = u.ctl.state;
        const feet = u.drawn.planted().filter((f) => len(sub(f.pos, s.p)) < 4 * u.spec.size);
        for (const f of feet) {
            if (f.hit && f.hit.g >= 0) city.press(f.hit.hit, f.pos, [0, -u.T.mass * u.T.gravity / feet.length, 0], WORLD_STEP);
        }
    }
}

// --- the loop -------------------------------------------------------------------------------
let acc = 0, worldAcc = 0, last = 0, time = 0;
const drive = { forward: null, right: null, sprint: null, crouch: null, jumpHeld: null };   // a test's input, over the keys
const IDLE = { wish: [0, 0, 0], sprint: false, crouch: false, jump: false, jumpHeld: false };

function tick(dt) {
    readInput();
    for (const k of Object.keys(drive)) if (drive[k] != null) input[k] = drive[k];
    acc += dt;
    while (acc >= STEP) {
        acc -= STEP;
        time += STEP;
        const b = cam.basis();
        const wish = add(scale(b.fwd, input.forward), scale(b.right, input.right));
        for (const u of units) {
            const driven = u === cur();
            breachStep(u);
            u.ctl.step(STEP, driven
                ? { wish, sprint: input.sprint, crouch: input.crouch, jump: jumpQueued, jumpHeld: input.jumpHeld, aim: cam.aim() }
                : { ...IDLE, aim: u.aim });
            for (const e of u.ctl.take()) onEvent(u, e);
        }
        jumpQueued = false;
        worldAcc += STEP;
        if (worldAcc >= WORLD_STEP - 1e-6) { worldAcc -= WORLD_STEP; worldStep(); }
    }
    for (const u of units) drawBody(u, dt, u === cur());
    const u = cur(), s = u.ctl.state, T = u.T;
    cam.update(dt, madd(u.look.p, u.look.up, 0.9 * u.spec.size), s.up, !!s.ground || !!s.mantle);
    if (window.scaler?.viewOverride) window.scaler.viewOverride(scene, u.look);
    if (city) { city.setEye(cam.state.eye); city.update(dt); }
    const hv = len(madd(s.v, s.up, -dot(s.v, s.up)));
    const fuel = '█'.repeat(Math.round(s.fuel * 10)).padEnd(10, '·');
    const mass = T.mass >= 1000 ? `${(T.mass / 1000).toFixed(1)} t` : `${Math.round(T.mass)} kg`;
    hud.textContent = `${u.spec.name}  ${hv.toFixed(1)} m/s  ${s.sliding ? 'sliding' : s.ground ? (dot(s.ground, [0, 1, 0]) > T.standable ? 'ground' : 'wall') : 'air'}  ` +
        `fuel ${fuel}  grip ${s.grip ? 'on' : 'off'}  ${mass}  dents ${dents}` + (panes ? `  panes ${panes}` : '') + (city ? '' : '  (building the city...)');
}

function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    tick(dt);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// What a test drives and reads (ctl, look, walker: the unit driven).
window.scaler = {
    cam, world, raycast, drive, ground, SCALE, units,
    get ctl() { return cur().ctl; },
    get look() { return cur().look; },
    get walker() { return cur().drawn; },
    get unit() { return cur(); },
    viewOverride: null,   // (scene, look) => sets the camera instead of the chase camera: a test's fixed view
    get city() { return city; },
    ready: cityReady,
    jump() { jumpQueued = true; },
    bash() { bash(); },
    switchTo,
    respawn,
    get dents() { return dents; },
    get panes() { return panes; },
};
