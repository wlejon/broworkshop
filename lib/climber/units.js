// lib/climber/units.js — the climbers a player drives through a city of breakable buildings
// (lib/city/destruction.js in the host's bro.dynamics world): each a capsule moved by
// controller.js, drawn over it (walker.js, biped.js), its weight on the buildings through its
// feet. One is driven at a time; the rest stand where they were left.
//
// The walker, a 12 t machine on four legs: its weight bears on the roofs through its feet, its
// footfalls dent what it walks on, what it flies into or comes down on hard is struck by the
// whole machine, and it rams a way through a wall. The scout, a metre tall on the same
// controller: it walks upright, climbs a wall hand over hand, and breaks the pane of glass it
// rams and goes in through it, the wall about it whole.
//
// createUnits(scene, world, { cam, raycast, city, env, climber, spawn, onImpact, on })
//   cam       the chase camera (camera.js): where the driven unit goes and looks
//   raycast   (o, d, max) -> the nearest surface: { point, normal, distance, g, hit, drawn }
//   city      () -> the city ({ raycast, strike, press, breakPane, drawn }) or null while it builds
//   env       the layers the units stand on; climber, their own followers' layer
//   spawn     where they start ([x, y, z]: the walker there, the scout beside it)
//   onImpact  (point, normal, speed, mass) -> > 0 when the ground took a hard landing (a crater)
//   on        (type, info) -> what happened, for the feel (feel.js): 'pane', 'dent', 'land',
//             'ram', 'impact', 'jump', 'step', 'plant'
// -> { list, cur(), switchTo(i), place(p), respawn(), bash(), toggleCapsule(),
//      weight(k), tick(dt, input, jump, stepWorld), dents, panes }

import { createController } from "./controller.js";
import { createWalker } from "./walker.js";
import { createBiped } from "./biped.js";
import { add, sub, scale, madd, dot, cross, len, norm, lerp, basisQuat, rotationBetween, rotateTowards, qRot } from "./vec.js";

const STEP = 1 / 120, WORLD_STEP = 1 / 60;
const IDLE = { wish: [0, 0, 0], sprint: false, crouch: false, jump: false, jumpHeld: false };

// Each on the same controller, tuned to its size. `size` scales the camera and the lengths the
// controller looks about with; `ram` is its blow (mass: no lighter than this; widest: m across;
// glass: it breaks the pane within that many m of where it hits, and nothing else).
export const UNITS = [
    {
        name: 'walker', offset: [0, 0, 0], size: 1, tuning: {},
        ram: { reach: 3.5, speed: 60, mass: 12000, size: 2.0, widest: 8, lunge: 7 },
        draw: (scene, o) => createWalker(scene, o),
    },
    {
        name: 'scout', offset: [3, -0.8, 2.5], size: 0.4,
        tuning: {
            size: 0.4, radius: 0.2, height: 1.0, crouchHeight: 0.62,
            walk: 4.2, sprint: 7, crouchWalk: 2, climb: 2.2,
            launch: 7.5, airBurst: 6, thrust: 20, stepReach: 0.55, stepUp: 0.4, footprint: 0.35, snap: 0.3,
            slideBoost: 2, slideMin: 4.5, slideStop: 1.8, mass: 160,
        },
        ram: { reach: 1.4, glass: 0.5, lunge: 3.5 },
        draw: (scene, o) => createBiped(scene, { ...o, height: 1.0, name: 'scout' }),
    },
];

export function createUnits(scene, world, opts) {
    const { cam, raycast } = opts;
    const city = () => opts.city?.() ?? null;
    const on = opts.on ?? (() => {});
    const ENV = opts.env ?? 1, CLIMBER = opts.climber ?? 2;
    let spawn = (opts.spawn ?? [0, 1.4, 0]).slice();
    let dents = 0, panes = 0, time = 0, acc = 0, worldAcc = 0, lastStep = WORLD_STEP, active = 0, bashAt = -1;

    function makeUnit(spec) {
        const at = add(spawn, spec.offset);
        const ctl = createController(world, { mask: ENV, position: at, raycast, tuning: spec.tuning });
        const T = ctl.tuning;
        const u = {
            spec, ctl, T,
            // A kinematic body where it is, so the buildings stand solid about it.
            follower: world.addCapsule({ position: at, radius: T.radius, halfHeight: ctl.halfSeg(), kinematic: true, layers: CLIMBER, mask: ENV }),
            // The capsule the controller moves, shown with V.
            body: scene.createNode({ name: spec.name + '_capsule' }),
            hull: scene.createMesh({ mesh: Mesh.capsule(T.radius, T.height / 2 - T.radius, 24, 12), color: [0.85, 0.22, 0.03], roughness: 0.45, metallic: 0.2, castsShadow: false, receivesShadow: true }),
            look: {
                p: at.slice(),             // drawn centre, eased toward the controller's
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
            breach: null,
        };
        u.body.add(u.hull);
        u.body.visible = false;
        u.drawn = spec.draw(scene, { raycast, onPlant: (f, sp) => onPlant(u, f, sp) });
        return u;
    }

    const list = (opts.specs ?? UNITS).map(makeUnit);
    const cur = () => list[active];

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

    // A foot set down while it goes (speed: the machine's): it strikes what it lands on, harder the
    // faster it goes (a building's; the street takes it). Feet shuffled standing still strike nothing.
    function onPlant(u, foot, speed) {
        on('plant', { unit: u, foot, speed });
        const C = city();
        if (speed < 1.5 * u.spec.size || !foot.hit || !(foot.hit.g >= 0) || !C) return;
        const into = scale(foot.normal, -(1.5 + speed * 0.25));
        if (C.strike(foot.hit.hit, foot.pos, into, u.T.mass * 0.5, 0.6 * u.spec.size) > 0) { dents++; on('dent', { unit: u, point: foot.pos, speed }); }
    }

    // A ram: the machine drives into what is in front of it, its thrusters behind it. The walker's is
    // held to its own breadth, so what that cannot dent it tears through (a way out of a building it
    // has got into, or a way in). The scout's breaks the pane of glass it meets and leaves the wall
    // whole. Where you look; nothing there in reach, the wall it is on (climbing, the camera looks
    // anywhere); else straight ahead. Nothing in reach: a lunge.
    function bash() {
        if (time - bashAt < 0.6) return;
        bashAt = time;
        const u = cur(), R = u.spec.ram, s = u.ctl.state, C = city();
        const ways = [norm(cam.aim())];
        if (s.ground && dot(s.ground, [0, 1, 0]) < u.T.standable) ways.push(scale(s.ground, -1));
        ways.push(norm(madd(u.look.face, u.look.up, -dot(u.look.face, u.look.up))));
        let dir = ways[0], hit = null;
        for (const way of C ? ways : []) {
            hit = C.raycast(s.p, way, R.reach);
            if (hit) { dir = way; break; }
        }
        s.v = madd(s.v, dir, R.lunge);
        u.look.squashV += 4;
        u.drawn.burst();
        on('ram', { unit: u, dir, hit });
        if (!hit) return;
        if (R.glass != null) {
            const pane = C.breakPane(hit, R.glass);
            if (pane) {
                panes++;
                on('pane', { unit: u, pane, dir });
                // Through it: across the face to before its middle (high enough over the sill for
                // the body), then in, a metre past it (breachStep).
                const mid = [pane.at[0], Math.max(pane.at[1], pane.sill + 0.6 * u.T.height), pane.at[2]];
                u.breach = { front: madd(mid, pane.inward, -(u.T.radius + 0.3)), inside: madd(mid, pane.inward, 1.0), until: time + 0.35 };
                breachStep(u);
            }
        } else {
            // (Its weight or the mass it rams with, whichever is more: a lightened walker rams as hard.)
            const depth = C.strike(hit, hit.point, scale(dir, R.speed), Math.max(u.T.mass, R.mass), R.size, R.widest);
            if (depth > 0) { dents++; on('dent', { unit: u, point: hit.point, speed: R.speed, depth, ram: true }); }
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
        const { look, T } = u, driven = u === cur(), C = city();
        if (e.type === 'land') {
            look.squashV -= Math.min(9, 1.2 + e.speed * 0.55);
            if (driven) cam.settle();
        } else if (e.type === 'impact') {
            // The whole machine at once, where it met it: a building's cells dented, the ground cratered.
            const hit = C && C.raycast(madd(e.point, e.normal, 0.6 * T.size), scale(e.normal, -1), 1.2 * T.size);
            if (hit) {
                const depth = C.strike(hit, hit.point, scale(e.normal, -e.speed), T.mass, 1.4 * T.size);
                if (depth > 0) { dents++; on('dent', { unit: u, point: hit.point, speed: e.speed, depth }); }
            } else if (opts.onImpact?.(e.point, e.normal, e.speed, T.mass) > 0) {
                dents++;
                if (driven) cam.settle();
            }
        } else if (e.type === 'jump') {
            look.squashV += e.normal ? 5 : 2;
            u.drawn.burst();
        } else if (e.type === 'climb' || e.type === 'wrap' || e.type === 'mantle' || e.type === 'step') {
            look.squashV -= 1.5;
        }
        on(e.type, { unit: u, driven, ...e });
    }

    // Between the world's steps: each unit's body sent where the unit is, and its feet's
    // weight put on what they stand on, for the next step.
    function drive(h = WORLD_STEP) {
        moveFollowers(h);
        pressFeet(h);
    }

    function moveFollowers(h) {
        for (const u of list) {
            const s = u.ctl.state;
            world.moveTo(u.follower, [...s.p, ...rotationBetween([0, 1, 0], s.up)], h);
            // Held awake standing still too: the structures stand solid only about awake bodies, and
            // a roof that went with its sleep would drop it through.
            world.wake(u.follower);
        }
    }

    // Its weight shared by what it stands on of the buildings (the part of it straight down is
    // what a structure carries: a roof sags, a wall only takes the footfalls).
    function pressFeet(h) {
        const C = city();
        if (!C) return;
        for (const u of list) {
            const s = u.ctl.state;
            const feet = u.drawn.planted().filter((f) => len(sub(f.pos, s.p)) < 4 * u.spec.size);
            for (const f of feet) {
                if (f.hit && f.hit.g >= 0) C.press(f.hit.hit, f.pos, [0, -u.T.mass * u.T.gravity / feet.length, 0], h);
            }
        }
    }

    return {
        list,
        cur,
        get active() { return active; },
        get time() { return time; },
        get dents() { return dents; },
        get panes() { return panes; },
        /** Drive another unit: the camera goes to it, looking where it faces. */
        switchTo(i) {
            cur().aim = cam.aim();
            active = i;
            const u = cur();
            cam.setSize(u.spec.size);
            const f = u.look.face;
            cam.face(Math.atan2(-f[0], -f[2]), -0.22);
        },
        /** Every unit to `p` (each at its offset from it), and `p` where respawn goes. */
        place(p) {
            spawn = p.slice();
            for (const u of list) {
                const at = add(spawn, u.spec.offset);
                u.ctl.teleport(at);
                u.look.p = at.slice();
                u.breach = null;
            }
        },
        /** The driven unit back to where it started. */
        respawn() {
            const u = cur(), at = add(spawn, u.spec.offset);
            u.ctl.teleport(at);
            u.look.p = at.slice();
            cam.face(0, -0.22);
        },
        bash,
        toggleCapsule() { const u = cur(); u.body.visible = !u.body.visible; u.drawn.setVisible(!u.body.visible); },
        /** The driven unit `k` times as heavy (no lighter than it was made, no heavier than 60 t). */
        weight(k) { const u = cur(); u.T.mass = Math.min(60000, Math.max(u.spec.tuning.mass ?? 1000, u.T.mass * k)); },
        /**
         * `dt` s on: the units stepped at 120 Hz (the driven one by `input`: { wish, sprint,
         * crouch, jumpHeld, grab }, `jump` and `grab` presses), the world at 60 Hz by
         * `stepWorld(dt, drive)` (the host takes what its last step did, calls drive() to move the
         * units' bodies and load what their feet stand on, then begins the next step), and each
         * drawn.
         */
        tick(dt, input, jump, stepWorld) {
            acc += dt;
            let jumped = jump, grabbed = !!input.grab;
            while (acc >= STEP) {
                acc -= STEP;
                time += STEP;
                for (const u of list) {
                    const driven = u === cur();
                    breachStep(u);
                    u.ctl.step(STEP, driven
                        ? { ...input, jump: jumped, grab: grabbed, aim: cam.aim() }
                        : { ...IDLE, aim: u.aim });
                    for (const e of u.ctl.take()) onEvent(u, e);
                }
                jumped = false;
                grabbed = false;
                // (A step the host leaves for later, stepWorld false, stays owed, two at most, and
                // the next step takes all that is owed: a world slower to step than 60 Hz keeps
                // the units' time in longer steps, not slow motion beside them.)
                worldAcc = Math.min(worldAcc + STEP, 2 * WORLD_STEP);
                if (worldAcc >= WORLD_STEP - 1e-6) {
                    const h = worldAcc;
                    if (stepWorld(h, drive) !== false) { worldAcc = 0; lastStep = h; }
                }
            }
            for (const u of list) drawBody(u, dt, u === cur());
            const u = cur(), s = u.ctl.state;
            cam.update(dt, madd(u.look.p, u.look.up, 0.9 * u.spec.size), s.up, !!s.ground || !!s.mantle);
        },
        /** How far the time drawn is past the world's last step, in steps (0..1): what is drawn between its last two steps is drawn this far. */
        get worldAlpha() { return Math.min(1, (worldAcc + acc) / lastStep); },
        /** A line for the HUD: the driven unit's speed, what it is on, fuel, holding on, weight. */
        status() {
            const u = cur(), s = u.ctl.state, T = u.T;
            const hv = len(madd(s.v, s.up, -dot(s.v, s.up)));
            const fuel = '█'.repeat(Math.round(s.fuel * 10)).padEnd(10, '·');
            const mass = T.mass >= 1000 ? `${(T.mass / 1000).toFixed(1)} t` : `${Math.round(T.mass)} kg`;
            return `${u.spec.name}  ${hv.toFixed(1)} m/s  ${s.sliding ? 'sliding' : s.ground ? (dot(s.ground, [0, 1, 0]) > T.standable ? 'ground' : 'wall') : 'air'}  ` +
                `fuel ${fuel}  ${s.grip ? 'holding  ' : ''}${mass}  dents ${dents}` + (panes ? `  panes ${panes}` : '');
        },
        /** Every unit shown or hidden (a host's other view). */
        setVisible(v) { for (const u of list) { u.drawn.setVisible(v && !u.body.visible); if (!v) u.body.visible = false; } },
    };
}
