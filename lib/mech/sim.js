// lib/mech/sim.js — a compiled mech alive in a bro.dynamics world.
//
// The body is one compound of every piece's box at rest, the legs' pieces
// folded in at the hips (the legs themselves do not collide: they are
// placed by the gait and IK on the ground the body is held over). Wheels are
// bodies on wheel joints, steered by the swivels above them or skid-steered.
// Thrusters push by the way they point. Weapons aim with the joints above
// them and fire from their muzzles.
//
// Everything is paid for from one store of energy: the reactors fill it,
// joints, wheels, thrusters and gyros draw from it as they work, and every
// shot takes its energy at once. When the store is empty, what is drawn
// past the reactors' output is scaled down: the mech slows, sinks into its
// legs, its thrusters weaken and its guns wait to charge. Legs carry what
// their joints' torque holds: an overloaded leg sags and gives way.

import { qMul, qConj, qRot, qNorm, qFromAxisAngle, poseMul, poseApply, vAdd, vSub, vScale, vDot, vCross } from "./compile.js";
import { createMechVisual } from "./render.js";
import { Articulation, reach, aim, level } from "./ik.js";
import { Gait, toBody } from "./gait.js";
import { LegRig } from "./legs.js";

export const LAYER_ENV = 1;
export const LAYER_MECH_PLAYER = 2;
export const LAYER_MECH_AI = 4;
export const LAYER_PROJ_PLAYER = 8;
export const LAYER_PROJ_AI = 16;

const G = 9.81;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** A weapon's shot, from its piece's numbers. */
function shotSpec(w) {
    const k = w.kind;
    if (k === 'cannon') {
        const c = w.caliber;
        return { speed: 380 + c, mass: Math.max(4, c * c / 400), radius: 0.05 + c / 800, gravityScale: 0.6, blastRadius: 1 + c / 45, impactScale: c / 12 };
    }
    if (k === 'gatling') return { speed: 520, mass: Math.max(1, w.caliber / 8), radius: 0.06, gravityScale: 0.3, blastRadius: 0.6, impactScale: w.caliber / 18 };
    if (k === 'missiles') return { speed: 110, mass: 15, radius: 0.14, gravityScale: 0.25, blastRadius: 4, impactScale: 9, arced: true };
    return { speed: 0, mass: 0, radius: 0, gravityScale: 0, blastRadius: 0, impactScale: w.damage / 22, hitscan: true };
}

/**
 * Spawn `compiled` into `world` and `scene` at opts.position (its ground
 * point), facing opts.yaw. Returns a handle: step(input, aimWorld, dt),
 * fireGroup(group, aimWorld), pose(), velocity(), weaponConvergence(group, aimWorld)
 * ({point, pos, dir, ready, onTarget}: a gun bearing on aimWorld fires onto it, its
 * drop led; one that cannot fires along its barrel), thrusterNozzlesWorld(),
 * predictArtilleryArc(), destroy().
 * `input`: { moveF, moveR (-1..1), up (-1..1), boost, aimYaw }.
 */
export function spawnMech(world, scene, compiled, opts = {}) {
    const pos = opts.position || [0, 0.05, 0];
    const yaw = opts.yaw || 0;
    const rot = [0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5)];
    const isPlayer = opts.team !== 'ai';
    const myLayer = isPlayer ? LAYER_MECH_PLAYER : LAYER_MECH_AI;
    const otherMech = isPlayer ? LAYER_MECH_AI : LAYER_MECH_PLAYER;
    const myMask = LAYER_ENV | otherMech | (isPlayer ? LAYER_PROJ_AI : LAYER_PROJ_PLAYER);
    const projLayer = isPlayer ? LAYER_PROJ_PLAYER : LAYER_PROJ_AI;
    const projMask = LAYER_ENV | otherMech;
    const T = compiled.telemetry;
    const mass = Math.max(100, T.totalMassKg);
    const weight = mass * G;

    const visual = createMechVisual(scene, compiled, { ao: opts.ao ?? 18 });
    visual.setPose(pos, rot);
    const art = new Articulation(compiled);
    const gait = new Gait(compiled);

    // What it stands on and climbs: the world's bodies, and opts.env's structures, which no
    // body stands for (a city's standing buildings): { raycast(o, d, max) -> {point, normal,
    // distance} | null, press(hit, point, force, dt), strike(hit, point, velocity, mass, size) }.
    // A foot planted on one presses its share of the weight into it; one landing or digging
    // in strikes it.
    const env = opts.env || null;
    const envRay = (o, d, max) => {
        const h = world.raycast(o, d, max, LAYER_ENV);
        let best = h ? { point: h.point, normal: h.normal, distance: Math.hypot(h.point[0] - o[0], h.point[1] - o[1], h.point[2] - o[2]), env: false } : null;
        if (env) {
            const s = env.raycast(o, d, best ? best.distance : max);
            if (s && (!best || s.distance < best.distance)) best = { ...s, env: true };
        }
        return best;
    };
    // How high a ledge its legs climb onto: a small building's roof (12 m), or half again its height.
    const climbMax = () => Math.max(12, T.height * 1.5, 2.2 * gait.legLen);
    const footSize = Math.max(0.5, gait.legLen * 0.3);

    // The segments each leg and wheel owns.
    const segOwner = new Map();
    const descend = (seg, owner) => {
        segOwner.set(seg, owner);
        for (const s of compiled.segments) if (s.parent === seg) descend(s.index, owner);
    };
    for (const leg of compiled.walkLegs) descend(leg.chain[0].outSeg, leg);
    for (const w of compiled.groups.wheels) descend(w.outSeg, w);

    // The compound: every piece's box at rest; a leg's pieces as one weight at its hip.
    const parts = [];
    const boxOf = (b, pose, m) => {
        const c = poseApply(pose, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]);
        parts.push({
            center: c, rotation: pose.rot, mass: Math.max(1, m),
            half: [Math.max(0.05, (b.max[0] - b.min[0]) / 2), Math.max(0.05, (b.max[1] - b.min[1]) / 2), Math.max(0.05, (b.max[2] - b.min[2]) / 2)],
        });
    };
    const legMass = new Map();
    const walkLegSet = new Set(compiled.walkLegs);
    // The share of a walker's leg weight its leg bodies carry: light limbs on a heavy body, so a
    // leg swung hard does not throw the hull about (its weight rides on its gravity drive anyway).
    const LEG_SHARE = 0.1;
    for (const inst of compiled.instances) {
        const m = inst.piece.stats.massKg;
        const ownBase = segOwner.get(inst.seg);
        const ownOut = inst.outSeg != null ? segOwner.get(inst.outSeg) : null;
        const split = inst.piece.geoOut ? 0.5 : 1;
        // (A walk leg's pieces are bodies of their own, lib/mech/legs.js, carrying LEG_SHARE of
        // their weight; the rest rides in the hull at the hip.)
        const atHip = (leg) => walkLegSet.has(leg) ? 1 - LEG_SHARE : 1;
        if (ownBase && ownBase.foot) legMass.set(ownBase, (legMass.get(ownBase) || 0) + m * split * atHip(ownBase));
        else if (!(ownBase && ownBase.wheelInfo)) boxOf(inst.piece.bounds, inst.restPose, m * split);
        if (inst.piece.geoOut) {
            if (ownOut && ownOut.foot) legMass.set(ownOut, (legMass.get(ownOut) || 0) + m * 0.5 * atHip(ownOut));
            else if (!ownOut) boxOf(inst.piece.boundsOut, inst.restOut, m * 0.5);
        }
    }
    for (const [leg, m] of legMass) {
        parts.push({ center: leg.hip, rotation: [0, 0, 0, 1], half: [0.08, 0.08, 0.08], mass: m });
    }
    if (!parts.length) parts.push({ center: [0, 1, 0], rotation: [0, 0, 0, 1], half: [0.5, 0.5, 0.5], mass: 1000 });
    // The compound's centre of mass (the legs' weight at the hips): where the
    // controller pushes, so a push does not turn it.
    const comLocal = vScale(parts.reduce((s, q) => vAdd(s, vScale(q.center, q.mass)), [0, 0, 0]), 1 / parts.reduce((s, q) => s + q.mass, 0));
    // The hull body's own moments about its centre of mass (its boxes taken unturned): tilting
    // (about a level axis) and turning (about the vertical). A walker's legs are bodies of their
    // own, so what turns its hull is the hull's alone.
    let hullTiltI = 0, hullYawI = 0;
    for (const q of parts) {
        const d = vSub(q.center, comLocal), h = q.half;
        const ix = q.mass * ((h[1] ** 2 + h[2] ** 2) / 3 + d[1] ** 2 + d[2] ** 2);
        const iz = q.mass * ((h[0] ** 2 + h[1] ** 2) / 3 + d[0] ** 2 + d[1] ** 2);
        hullTiltI += Math.min(ix, iz);
        hullYawI += q.mass * ((h[0] ** 2 + h[2] ** 2) / 3 + d[0] ** 2 + d[2] ** 2);
    }

    // How far its collision reaches from its origin along a body-frame direction (horizontal):
    // what touches a face it walks or climbs at.
    const reachAlong = (dl) => {
        let best = 0;
        for (const q of parts) {
            const ax = [qRot(q.rotation, [1, 0, 0]), qRot(q.rotation, [0, 1, 0]), qRot(q.rotation, [0, 0, 1])];
            const r = vDot(q.center, dl) + ax.reduce((s, a, k) => s + Math.abs(vDot(a, dl)) * q.half[k], 0);
            if (r > best) best = r;
        }
        return best;
    };
    // Its hull's top and bottom (body frame, at rest).
    let hullTop = -Infinity, hullBottom = Infinity, hullRadius = 0;
    for (const q of parts) {
        const ax = [qRot(q.rotation, [1, 0, 0]), qRot(q.rotation, [0, 1, 0]), qRot(q.rotation, [0, 0, 1])];
        const e = ax.reduce((s, a, k) => s + Math.abs(a[1]) * q.half[k], 0);
        hullTop = Math.max(hullTop, q.center[1] + e);
        hullBottom = Math.min(hullBottom, q.center[1] - e);
        hullRadius = Math.max(hullRadius, Math.hypot(q.center[0], q.center[2]) + Math.hypot(q.half[0], q.half[2]));
    }

    // Whether its hull at (pos, quat) is clear of what it stands among: nothing within its reach
    // around it at its middle and near its top, nor between its middle and its top or bottom.
    const hullClear = (pos, quat) => {
        const mid = (hullTop + hullBottom) * 0.5;
        for (const hy of [mid, hullBottom + (hullTop - hullBottom) * 0.85]) {
            const o = vAdd(pos, qRot(quat, [0, hy, 0]));
            for (let k = 0; k < 8; k++) {
                const a = k * Math.PI / 4, d = [Math.cos(a), 0, Math.sin(a)];
                if (envRay(o, d, reachAlong(qRot(qConj(quat), d)) + 0.05)) return false;
            }
        }
        const o = vAdd(pos, qRot(quat, [0, mid, 0]));
        return !envRay(o, [0, 1, 0], hullTop - mid + 0.05) && !envRay(o, [0, -1, 0], mid - hullBottom - 0.02);
    };

    const wheeled = compiled.groups.wheels.length >= 2;
    const chassis = world.addCompound({
        position: pos, rotation: rot, parts,
        friction: wheeled ? 0.35 : 0.6, restitution: 0.05,
        linearDamping: 0.06, angularDamping: 0.3,
        layers: myLayer, mask: myMask,
    });

    // A walker's legs: bodies on servoed joints, their feet clamping to what they are set on.
    // Its weight rides on its gravity drive, not on its legs, so they pass through the city (a
    // stiff leg's toe stubbed or shin jammed on a face would trip or fling the whole machine);
    // projectiles strike them, and they kick the mechs they walk into.
    const rig = compiled.walkLegs.length ? new LegRig(world, compiled, {
        body: { pos, rot }, chassis, layers: myLayer, mask: otherMech | (isPlayer ? LAYER_PROJ_AI : LAYER_PROJ_PLAYER),
        massShare: LEG_SHARE,
    }) : null;
    // What a foot's clamp holds before it tears loose: its share of the weight many times over
    // (a gravitic clamp, paid for while it holds).
    const clampN = weight * 3;
    // What the legs' actuators give over their rating: driven hard off the reactor, so a leg
    // snaps to where it is sent and holds there.
    const LEG_OVERDRIVE = 12;
    // The gait's feet as the rig's.
    const rigFoot = rig ? gait.feet.map((f) => rig.feet.findIndex((rf) => rf.leg === f.leg)) : [];
    // Whether there is something to clamp to at p: under it, or a face beside it, within a hand.
    // (`walls`: a face beside it is footing too, as on a climb.)
    const footingAt = (p, walls) => {
        const down = envRay([p[0], p[1] + 0.3, p[2]], [0, -1, 0], 0.9);
        if (down && down.normal[1] > 0.5) return true;
        if (!walls) return false;
        if (down) return true;
        for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) if (envRay([p[0] - d[0] * 0.3, p[1] + 0.1, p[2] - d[2] * 0.3], d, 0.9)) return true;
        return false;
    };

    // Wheels: a cylinder each on a wheel joint (suspension along the body's up).
    const wheels = [];
    for (const w of compiled.groups.wheels) {
        const wi = w.wheelInfo;
        const hubW = vAdd(pos, qRot(rot, wi.hub));
        const body = world.addCylinder({
            position: hubW, rotation: qNorm(qMul(rot, w.restOut.rot)),
            radius: wi.radius, halfHeight: wi.width * 0.5, segments: 20,
            mass: Math.max(40, w.piece.stats.massKg * 0.7),
            // (Grip of about 2 g: snappier than road tyres, as a mech's should be.)
            friction: 2.4, restitution: 0.04,
            layers: myLayer, mask: LAYER_ENV | otherMech,
        });
        const joint = world.addJoint({
            kind: 'wheel', a: chassis, b: body, anchor: hubW,
            axis: qRot(rot, [0, 1, 0]), axisB: qRot(rot, wi.axle),
            lower: -wi.radius * 0.35, upper: wi.radius * 0.35,
            hertz: 4.5, damping: 0.75, motorSpeed: 0, maxMotor: 1000,
        });
        world.setJointTarget(joint, 0, 12, 1.0, Math.max(60000, mass * 16), true);
        wheels.push({ inst: w, wi, body, joint, spin: 0, front: wi.hub[2] < T.com[2] });
    }
    // The wheelbase a steered turn is about: steered wheels' mean z to the fixed ones'.
    const meanZ = (ws) => ws.reduce((s, x) => s + x.wi.hub[2], 0) / Math.max(1, ws.length);
    const steered = wheels.filter((x) => x.wi.steer), fixedW = wheels.filter((x) => !x.wi.steer);
    const steerBase = steered.length && fixedW.length ? Math.max(0.5, Math.abs(meanZ(steered) - meanZ(fixedW))) : Math.max(1, compiled.size[2] * 0.6);

    // Each weapon's muzzle and forward in its segment's frame.
    const weapons = compiled.groups.weapons.map((inst) => {
        const muzzle = poseApply(inst.segPose, inst.piece.muzzle || [0, 0, -1]);
        const dir = qRot(inst.segPose.rot, [0, 0, -1]);
        const spec = shotSpec(inst.piece.weapon);
        return { inst, w: inst.piece.weapon, spec, muzzle, dir, cooldown: 0, recoil: 0, salvoLeft: 0 };
    });

    // Whether weapon wp's barrel (muzzle m) bears on point p: within 25° (a gun's
    // breech and mount take up the rest); missiles, which guide, within 60°.
    const bears = (wp, m, p) => {
        const to = vSub(p, m.pos), l = Math.hypot(...to);
        return l > 1 && vDot(to, m.dir) / l > (wp.spec.arced ? 0.5 : 0.9);
    };
    // The way to fire a shot of `spec` from `from` so it arrives at `to`: straight at it,
    // raised by the drop over its time of flight.
    const lead = (from, to, spec) => {
        const d = vSub(to, from), l = Math.hypot(...d) || 1;
        if (!spec.speed || spec.arced) return vScale(d, 1 / l);
        const t = l / spec.speed;
        const v = [d[0] / t, d[1] / t + 0.5 * G * spec.gravityScale * t, d[2] / t];
        return vScale(v, 1 / Math.hypot(...v));
    };
    const fixedGuns = weapons.length > 0 && weapons.every((wp) => !wp.inst.aimChain.length);
    const aimDrawMW = compiled.groups.joints.filter((j) => j.role === 'aim').reduce((s, j) => s + j.piece.stats.drawMW * 0.3, 0);
    const storeMax = Math.max(1, T.storeMJ);
    const supply = T.supplyMW;
    let frames = compiled.restFrames;

    const mech = {
        id: opts.id || (isPlayer ? 'player' : `ai_${Math.random().toString(36).slice(2, 7)}`),
        team: isPlayer ? 'player' : 'ai',
        world, scene, compiled, visual, chassis, wheels, art, gait, rig,
        myLayer, projLayer, projMask, envLayerMask: LAYER_ENV,
        onFire: opts.onFire || null,
        state: {
            hp: T.armorHp, maxHp: T.armorHp,
            energy: 1, storeMJ: storeMax, power: 1, drawMW: 0,
            heat: 0, fuel: 1, agl: 0, speed: 0, fwdSpeed: 0,
            thrustFrac: 0, boostActive: false, grounded: true,
            slamEvent: null, peakFallSpeed: 0, jumpEvent: null, jumpT: 0, climbHeld: false, stall: 0, climbY: null, climbHold: 0, climbTop: 0, climbDir: null, climbT: 0, climbBest: 0, phased: false, phaseT: 0, shoveT: 0, clampCheck: 0,
            flightState: 'GROUND', time: 0,
        },

        /** Whether `body` is one of this mech's (its hull, a leg, a wheel). */
        owns(body) {
            return body === chassis || wheels.some((w) => w.body === body) || (rig ? rig.allBodies().includes(body) : false);
        },
        pose() {
            const p = world.pose(chassis);
            return { pos: [p[0], p[1], p[2]], quat: [p[3], p[4], p[5], p[6]] };
        },
        velocity() {
            const v = world.velocity(chassis);
            return { lin: [v[0], v[1], v[2]], ang: [v[3], v[4], v[5]] };
        },
        /** A weapon's muzzle and its forward in the world now. */
        muzzleWorld(wp) {
            const p = mech.pose();
            const body = { pos: p.pos, rot: p.quat };
            const f = poseMul(body, frames[wp.inst.seg]);
            return { pos: poseApply(f, wp.muzzle), dir: qRot(f.rot, wp.dir) };
        },
        thrusterNozzlesWorld() {
            const p = mech.pose();
            const body = { pos: p.pos, rot: p.quat };
            return compiled.groups.thrusters.map((t) => {
                const f = poseMul(body, poseMul(frames[t.seg], t.segPose));
                return {
                    pos: poseApply(f, t.piece.thruster.at), exhaustDir: qRot(f.rot, [0, 1, 0]),
                    radius: t.piece.thruster.radius, kind: 'main', active: mech.state.thrustFrac,
                };
            });
        },

        step(input, aimWorld, dt) {
            const st = mech.state;
            st.time += dt;
            st.slamEvent = null;
            st.jumpEvent = null;
            const p = world.pose(chassis), v = world.velocity(chassis);
            const bpos = [p[0], p[1], p[2]], quat = [p[3], p[4], p[5], p[6]];
            const body = { pos: bpos, rot: quat };
            const lin = [v[0], v[1], v[2]], ang = [v[3], v[4], v[5]];
            const up = qRot(quat, [0, 1, 0]), fwd = qRot(quat, [0, 0, -1]);
            const fl = Math.hypot(fwd[0], fwd[2]) || 1;
            const fwdFlat = [fwd[0] / fl, 0, fwd[2] / fl], rightFlat = [-fwdFlat[2], 0, fwdFlat[0]];
            // The way the stick moves it: where the pilot looks, for what walks or flies (its
            // hull turns there after), where its hull points for what drives.
            const byLook = Number.isFinite(input.aimYaw) && !wheeled;
            const moveFwd = byLook ? [-Math.sin(input.aimYaw), 0, -Math.cos(input.aimYaw)] : fwdFlat;
            const moveRight = [-moveFwd[2], 0, moveFwd[0]];
            let faceAhead = null;
            const comW = poseApply(body, comLocal);
            const pf = st.power;   // last step's share of the power asked for
            let draw = T.idleMW;

            // The ground the feet find: the world's bodies and the host's standing buildings
            // (opts.env), so a roof is ground. (No higher than it could climb: a ray that
            // starts inside a building finds where it starts.)
            const reachUp = climbMax();
            const groundAt = (x, z) => {
                const h = envRay([x, bpos[1] + reachUp + 1, z], [0, -1, 0], reachUp + T.height + 40);
                return h ? h.point[1] : null;
            };
            const g0 = envRay([comW[0], comW[1] + 1, comW[2]], [0, -1, 0], 400);
            const groundY = g0 ? g0.point[1] : -1e9;
            const agl = bpos[1] - groundY;
            if (agl > 1.5) st.peakFallSpeed = Math.max(st.peakFallSpeed, -lin[1]);
            st.agl = Math.max(0, agl);
            st.speed = Math.hypot(lin[0], lin[1], lin[2]);
            st.fwdSpeed = vDot(lin, fwd);

            const moveF = clamp(input.moveF || 0, -1, 1), moveR = clamp(input.moveR || 0, -1, 1);
            const climb = clamp(input.up || 0, -1, 1);
            // The way it is asked to go (world, flat; as long as the stick is pushed).
            const mv = [moveFwd[0] * moveF + moveRight[0] * moveR, 0, moveFwd[2] * moveF + moveRight[2] * moveR];
            let grounded = false, thrustFrac = 0, boostActive = false;

            // ── Legs ────────────────────────────────────────────────────
            const legs = compiled.walkLegs;
            const hoverer = T.twr > 1.05;
            const pressed = climb > 0.05 && !st.climbHeld;
            st.climbHeld = climb > 0.05;
            st.jumpT = Math.max(0, st.jumpT - dt);
            if (legs.length) {
                const L = gait.legLen;
                // A jump (Climb pressed while it stands, and no thrust to fly on): the legs
                // push off once, higher the more leg it has for its weight (a light walker
                // clears a house, a heavy one a car), the push's energy from the store; jump
                // jets add their lift while Climb is held.
                if (pressed && st.grounded && !hoverer) {
                    const v0 = clamp(6.5 / Math.max(0.2, T.legLoad) * Math.pow(15 / Math.max(1, T.massTons), 0.3), 5, 14) * pf;
                    // Walked as it jumps, it leaps: thrown along the way it goes at half again
                    // its walking pace (a roof's gap is cleared from a stride, not a standstill).
                    const lunge = Math.min(1, Math.hypot(mv[0], mv[2])) * T.walkSpeedMs * 1.5 * pf;
                    const ml = Math.hypot(mv[0], mv[2]) || 1;
                    const along = lin[0] * mv[0] / ml + lin[2] * mv[2] / ml;
                    const dh = Math.max(0, lunge - along);
                    const mj = 0.5 * mass * (v0 * v0 + dh * dh) / 1e6;
                    if (st.storeMJ >= mj) {
                        st.storeMJ -= mj;
                        if (rig) rig.releaseAll();
                        world.applyImpulse(chassis, [mass * dh * mv[0] / ml, mass * Math.max(0, v0 - lin[1]), mass * dh * mv[2] / ml], comW);
                        st.jumpT = 0.3;
                        st.climbY = null;
                        st.jumpEvent = { pos: bpos.slice(), v0 };
                    }
                }

                // Walked into a face: open above, it climbs it (any height: the feet dig footholds
                // up it and it walks out onto the top); with something over it (inside a hole a
                // shot made, under a floor or a lip), it shoves through it, its weight denting
                // and breaking what it leans on. A face is never rammed: it stops at it.
                const cmd = Math.min(1, Math.hypot(moveF, moveR));
                const md = cmd > 0.05 ? vScale(vAdd(vScale(moveFwd, moveF), vScale(moveRight, moveR)), 1 / Math.hypot(moveF, moveR)) : fwdFlat;
                const reachOf = (d) => reachAlong(qRot(qConj(quat), d));
                const climbSpeed = 3.5 * pf;
                faceAhead = null;
                if (st.climbY == null && st.grounded && cmd > 0.1 && st.jumpT <= 0) {
                    const h = envRay([bpos[0], groundY + 0.5 * L, bpos[2]], md, reachOf(md) + 0.6 * L);
                    if (h && Math.abs(h.normal[1]) < 0.5 && -(md[0] * h.normal[0] + md[2] * h.normal[2]) > 0.35) faceAhead = h;
                }
                if (faceAhead) {
                    const n = faceAhead.normal, nl = Math.hypot(n[0], n[2]) || 1;
                    // Something over it: a ceiling over the hull, or a lip over the face lower than
                    // its hull's top (a floor over a hole; an eave higher up is climbed past).
                    const roof = envRay([bpos[0], bpos[1] + hullTop * 0.5, bpos[2]], [0, 1, 0], hullTop * 0.5 + 1.2);
                    const lipAt = [faceAhead.point[0] + n[0] / nl * 0.4, groundY + 0.5 * L, faceAhead.point[2] + n[2] / nl * 0.4];
                    const lip = envRay(lipAt, [0, 1, 0], Math.max(0.1, bpos[1] + hullTop - lipAt[1]));
                    const near = ((bpos[0] - faceAhead.point[0]) * n[0] + (bpos[2] - faceAhead.point[2]) * n[2]) / nl < hullRadius + 0.5;
                    if (!roof && !lip) {
                        st.climbY = groundY; st.climbTop = groundY + 0.6 * L;
                        st.climbDir = [-n[0] / nl, 0, -n[2] / nl];
                        st.climbHold = 0.4; st.climbT = 0; st.climbBest = groundY;
                    } else if (near && env && faceAhead.env) {
                        // A shove: its weight behind its front, every third of a second.
                        st.shoveT -= dt;
                        if (st.shoveT <= 0) {
                            const push = Math.max(2.5, T.walkSpeedMs * 0.6 * pf);
                            const at = [faceAhead.point[0], Math.max(faceAhead.point[1], bpos[1] + (hullTop + Math.max(0, hullBottom)) * 0.5), faceAhead.point[2]];
                            const hit = envRay([at[0] + n[0] / nl, at[1], at[2] + n[2] / nl], [-n[0] / nl, 0, -n[2] / nl], 2) || faceAhead;
                            env.strike(hit, hit.point, vScale(md, push), mass, Math.max(compiled.size[0], compiled.size[1]));
                            if (roof && roof.env) env.strike(roof, roof.point, [0, push * 0.6, 0], mass * 0.5, compiled.size[0]);
                            st.shoveT = 0.33;
                        }
                    }
                }
                if (st.climbY != null) {
                    // Up the face at 3.5 m/s while it is walked at; let go of, it hangs there.
                    // The top is wherever the face stops before its feet; over it, steered away
                    // from the face, or no higher in two seconds of climbing, the ground under it
                    // carries it again.
                    const toFace = vDot(md, st.climbDir);
                    const climbingOn = cmd > 0.1 && toFace > 0.3;
                    st.climbHold = cmd > 0.1 && toFace < -0.3 ? st.climbHold - dt : 0.4;
                    if (climbingOn) {
                        // The face still before its feet: the top is higher yet.
                        // (At its feet, knees or hips: a window it passes is not the top.)
                        const far = reachOf(st.climbDir) + 0.8 * L;
                        const still = [0.3, 0.5 * L, L].some((dy) => {
                            const h = envRay([bpos[0], st.climbY + dy, bpos[2]], st.climbDir, far);
                            return h && Math.abs(h.normal[1]) < 0.5;
                        });
                        if (still) st.climbTop = Math.max(st.climbTop, st.climbY + 0.55 + 0.25 * L);
                        // (No more than a metre ahead of where it is, so let go of, it stops.)
                        st.climbY = Math.min(st.climbTop, st.climbY + climbSpeed * dt, bpos[1] + 1);
                        // (Progress: 5 cm higher than its best since it last made any.)
                        if (st.climbY > st.climbBest + 0.05) { st.climbT = 0; st.climbBest = st.climbY; } else st.climbT += dt;
                    } else {
                        st.climbY = Math.min(st.climbY, Math.max(bpos[1], groundY));
                    }
                    // (Over the top: its weight and its feet's middle both over it.)
                    const onTop = st.climbTop - 0.25 * L - 0.6;
                    const over = groundY >= onTop && (groundAt(bpos[0], bpos[2]) ?? -1e9) >= onTop;
                    if (st.climbHold <= 0 || over || st.climbT > 2) st.climbY = null;
                }
                const climbing = st.climbY != null;
                // Up a face it holds itself off it and at its height: its hull goes through what
                // it climbs rather than catching on a cornice or dragging on the wall. It is solid
                // again once climbing is done and it is clear of every wall (or a second on, when
                // it is not: Box3D then pushes it out).
                if (world.setFilter) {
                    if (climbing) st.phaseT = 1.5;
                    else if (st.phased) st.phaseT = hullClear(bpos, quat) ? 0 : st.phaseT - dt;
                    const want = climbing || (st.phased && st.phaseT > 0);
                    if (want !== st.phased) {
                        world.setFilter(chassis, myLayer, want ? myMask & ~LAYER_ENV : myMask);
                        st.phased = want;
                    }
                }

                // The legs carry it unless it has just jumped, is rising off them, or is flying up.
                const reachGround = climbing || (agl < L * 1.35 && st.jumpT <= 0 && lin[1] < 1.5 && !(hoverer && climb > 0.05));
                // (A foot reaches no higher up a face than its knee: a foothold.)
                const footAt = (x, z) => { const y = groundAt(x, z); return y == null ? null : Math.min(y, bpos[1] + 0.6 * L); };
                // The face it climbs, level with its hips (none once its hips are over the top).
                let wall = null;
                if (climbing) {
                    const h = envRay([bpos[0], bpos[1] + 0.5 * L, bpos[2]], st.climbDir, reachOf(st.climbDir) + 0.5 * L + 2);
                    if (h && Math.abs(h.normal[1]) < 0.5) wall = { point: h.point, normal: h.normal, distance: h.distance };
                }
                const targets = gait.step(dt, { body, vel: lin, angVel: ang, groundAt: footAt, airborne: !reachGround, wall });

                // What each foot planted on: a building's is struck as it lands (falling, or
                // dug into a face as it climbs) and pressed by its share of the weight after.
                if (env) {
                    for (const f of gait.feet) {
                        if (!f.planted || f.planted === f.plantedSeen) continue;
                        f.plantedSeen = f.planted;
                        f.on = null;
                        const p = f.planted;
                        let h = envRay([p[0], p[1] + 0.6, p[2]], [0, -1, 0], 1.2), vin = [0, Math.min(0, lin[1]), 0];
                        // (Below the top it climbs to, a foot is on the face: a ray down from a
                        // foothold dug into it starts inside the wall.)
                        if (wall && p[1] < st.climbTop - 0.25 * gait.legLen - 0.1) {
                            // A foothold: kicked into the face as hard as a foot dropped its leg's
                            // length lands, so the heavier the walker the deeper it digs.
                            const n = wall.normal, kick = Math.sqrt(2 * 9.81 * gait.legLen);
                            h = envRay([p[0] + n[0] * 1.5, p[1], p[2] + n[2] * 1.5], [-n[0], 0, -n[2]], 2.5);
                            vin = [-n[0] * kick, 0, -n[2] * kick];
                        }
                        if (!h || !h.env) continue;
                        f.on = h;
                        if (Math.hypot(...vin) >= 1) env.strike(h, h.point, vin, mass / gait.feet.length, footSize);
                    }
                }
                gait.feet.forEach((f, i) => {
                    const leg = f.leg, foot = leg.foot;
                    const tgt = toBody(body, targets[i]);
                    const contactLocal = poseApply(foot.segPose, foot.piece.contact);
                    const downLocal = qRot(foot.segPose.rot, [0, 1, 0]);
                    const down = qRot(qConj(quat), [0, -1, 0]);
                    if (leg.ankle) {
                        // An ankle keeps the sole flat; the joints above it place the foot.
                        const skip = new Set([leg.ankle.key]);
                        for (let r = 0; r < 2; r++) {
                            level(art, leg.ankle, foot.seg, downLocal, down);
                            reach(art, leg.chain, foot.seg, contactLocal, tgt, { iterations: 6, skip });
                        }
                        level(art, leg.ankle, foot.seg, downLocal, down);
                    } else {
                        reach(art, leg.chain, foot.seg, contactLocal, tgt, { iterations: 8 });
                    }
                });
                if (rig) {
                    // The legs' servos sent to the IK's angles. Let be (no stick, no turn), a foot
                    // in stance clamps where it came down (near where it was sent): a walker holds
                    // where it stands, on a street or a roof's edge, or let go of halfway up a
                    // face, on the face. Moving, its gravity drive carries it and its feet only
                    // step (a clamp would pole-vault it over its own foot). A lifted or airborne
                    // foot lets go; so does one left behind past its leg's reach, one on a face
                    // once the climb is done, and one whose footing has gone (shot out, crushed).
                    rig.drive(art, pf * LEG_OVERDRIVE);
                    // (Turning to where the pilot looks, it steps round: no clamp holds it.)
                    let turn = Number.isFinite(input.aimYaw) ? input.aimYaw - Math.atan2(-fwdFlat[0], -fwdFlat[2]) : 0;
                    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
                    const hold = cmd < 0.1 && Math.abs(turn) < 0.25;
                    st.clampCheck = (st.clampCheck + 1) % 12;
                    gait.feet.forEach((f, i) => {
                        const ri = rigFoot[i];
                        if (!(hold && reachGround && f.planted && !f.swinging)) { rig.release(ri); return; }
                        if (rig.gripping(ri)) {
                            // (Left behind past its leg's reach, a clamp lets go: held, the
                            // stretched leg would lever the hull over.)
                            const hip = poseApply(body, f.leg.hip), g = rig.feet[ri].gripAt;
                            if (Math.hypot(g[0] - hip[0], g[1] - hip[1], g[2] - hip[2]) > 0.95 * f.leg.length) rig.release(ri);
                            else if (st.clampCheck === i % 12 && !footingAt(g, climbing)) rig.release(ri);
                            return;
                        }
                        const at = rig.footAt(ri);
                        if (Math.hypot(at[0] - f.planted[0], at[1] - f.planted[1], at[2] - f.planted[2]) < 0.35 * L && footingAt(at, climbing)) rig.grip(ri, clampN);
                    });
                }
                if (reachGround) {
                    grounded = true;
                    // Held at its ride height over the planted feet, as the legs can carry it.
                    // Over the planted feet, and never lower than the ground under its weight (its
                    // back feet still down a face it has just come over the top of).
                    // (Up a face, the climb alone says how high: its footholds are above it.)
                    const gy = climbing ? Math.max(st.climbY, groundY) : Math.max(gait.groundHeight() ?? groundY, groundY);
                    const sag = Math.max(0, T.legLoad / Math.max(0.3, pf) - 1) * 0.22 * L;
                    const crouch = climb < -0.05 ? -0.2 * L : 0;
                    const yErr = (gy - sag + crouch) - bpos[1];
                    // (Up to 3.5 g, firmly damped: a landing is caught in a stride, not a squat;
                    // from a jump's height, up to 6 g.)
                    const cap = weight * (lin[1] < -4 ? 6 : 3.5) * pf / Math.max(1, T.legLoad);
                    const fy = clamp(weight + yErr * mass * 26 - lin[1] * mass * 12, 0, cap);
                    // Each planted foot on a building presses its share into it.
                    if (env) {
                        const down = gait.feet.filter((f) => f.on && f.planted && !f.swinging);
                        for (const f of down) env.press(f.on, f.planted, [0, -fy / down.length, 0], dt);
                    }
                    const walk = T.walkSpeedMs * pf * (input.boost ? 1.3 : 1);
                    let want = [mv[0] * walk, 0, mv[2] * walk];
                    // At a face it does not climb, it goes along it and not into it (it shoves
                    // with strikes, never by ramming, which only tips it over), once its hull is
                    // up against it.
                    const nearFace = faceAhead && ((bpos[0] - faceAhead.point[0]) * faceAhead.normal[0] + (bpos[2] - faceAhead.point[2]) * faceAhead.normal[2]) / (Math.hypot(faceAhead.normal[0], faceAhead.normal[2]) || 1) < hullRadius + 0.5;
                    if (nearFace) {
                        const n = faceAhead.normal, nl = Math.hypot(n[0], n[2]) || 1;
                        const into = -(want[0] * n[0] + want[2] * n[2]) / nl;
                        if (into > 0) want = [want[0] + n[0] / nl * into, 0, want[2] + n[2] / nl * into];
                    }
                    const dv = [want[0] - lin[0], 0, want[2] - lin[2]];
                    // Snappy: to walking speed (and to a stop) in under a fifth of a second, the
                    // planted feet pushing as hard as that takes (2.2 g at least).
                    const cmd = Math.min(1, Math.hypot(moveF, moveR));
                    const stuck = cmd > 0.1 && Math.hypot(lin[0], lin[2]) < 0.3 * walk * cmd;
                    st.stall = stuck ? st.stall + dt : Math.max(0, st.stall - 2 * dt);
                    // Over the top of a face it climbed, it pulls itself on.
                    const fmax = climbing ? 0.8 * weight : mass * Math.max(2.2 * G, walk / 0.18);
                    let fx = clamp(dv[0] * mass * 12, -fmax, fmax), fz = clamp(dv[2] * mass * 12, -fmax, fmax);
                    if (wall) {
                        // Up a face: held with its front against it (a spring to where its front
                        // touches, damped), and still along it.
                        const n = wall.normal, gap = wall.distance - reachAlong(qRot(qConj(quat), [-n[0], 0, -n[2]])) - 0.1;
                        const vn = lin[0] * n[0] + lin[2] * n[2];
                        const push = clamp(gap * mass * 10 + vn * mass * 6, -0.8 * weight, 0.8 * weight);
                        fx = -n[0] * push - (lin[0] - n[0] * vn) * mass * 6;
                        fz = -n[2] * push - (lin[2] - n[2] * vn) * mass * 6;
                    }
                    world.applyForce(chassis, [fx, fy, fz], comW);
                    draw += compiled.walkLegs.reduce((s, l) => s + l.chain.reduce((t, j) => t + j.piece.stats.drawMW, 0), 0)
                        * (0.08 + 0.37 * clamp(Math.hypot(lin[0], lin[2]) / Math.max(1, T.walkSpeedMs), 0, 1.3));
                    if (agl < 0.6 * L && st.peakFallSpeed > 9) {
                        st.slamEvent = { pos: [bpos[0], gy + 0.3, bpos[2]], impulse: mass * st.peakFallSpeed * 1.4, radius: Math.min(18, 6 + T.massTons * 0.15) };
                    }
                    if (agl < 0.6 * L) st.peakFallSpeed = 0;
                } else if (!hoverer) {
                    // In a jump: a little steering (0.35 g), so it lands where it was meant to.
                    const walk = T.walkSpeedMs * 1.2;
                    const amax = 0.35 * weight;
                    const ax = clamp((mv[0] * walk - lin[0]) * mass * 3, -amax, amax);
                    const az = clamp((mv[2] * walk - lin[2]) * mass * 3, -amax, amax);
                    if (cmd > 0.05) world.applyForce(chassis, [ax, 0, az], comW);
                }
            }

            // ── Wheels ──────────────────────────────────────────────────
            if (wheels.length) {
                const steerIn = input.steer !== undefined ? input.steer : moveR;
                const vmax = Math.max(4, T.wheelSpeedMs) * (input.boost ? 1.15 : 1);
                // Steered: the front wheels turn by `frontSteer` (left +), and every
                // wheel is driven at the speed its place in the turn rolls at
                // (v (1 + κ x), κ = tan δ / wheelbase): a differential, so the fixed
                // wheels follow the turn rather than holding it straight.
                const frontSteer = -steerIn * 0.55 / (1 + Math.abs(st.fwdSpeed) * 0.03);
                const kappa = T.steerable ? Math.tan(frontSteer) / steerBase : 0;
                let onGround = 0;
                for (const wh of wheels) {
                    const wp = world.pose(wh.body);
                    if (wp[1] - wh.wi.radius < (groundAt(wp[0], wp[2]) ?? -1e9) + 0.4) onGround++;
                    const axleW = qRot(quat, wh.wi.axle);
                    // Traction control: the wheel is driven at most 2 m/s past what
                    // its place rolls over the ground at, so it grips sideways too.
                    const turn = 1 + kappa * wh.wi.hub[0];
                    const ground = st.fwdSpeed * turn;
                    let vDes = clamp(moveF * vmax * turn, ground - 2, ground + 2);
                    let steer = 0;
                    if (wh.wi.steer) {
                        steer = frontSteer * (wh.front ? 1 : -0.5);
                    } else if (!T.steerable) {
                        // Skid: the sides turn against each other.
                        vDes += steerIn * vmax * 0.6 * (wh.wi.side > 0 ? -1 : 1);
                    }
                    world.setJointTarget(wh.joint, steer, 12, 1.0, Math.max(60000, mass * 16), true);
                    // Rolling toward -Z spins a wheel about the body's +X; the
                    // joint's motor turns it the other way about its axle.
                    const omega = -(vDes / wh.wi.radius) * vDot(axleW, qRot(quat, [1, 0, 0]));
                    const braking = Math.abs(moveF) < 0.04 && Math.abs(steerIn) < 0.04;
                    const wv = world.velocity(wh.body);
                    const wspin = vDot([wv[3], wv[4], wv[5]], axleW);
                    // (Braking: about 1.1 g over all the wheels, what their grip holds.)
                    const tq = braking ? mass * 11 * wh.wi.radius / wheels.length : wh.wi.motorKW * 1000 / Math.max(3, Math.abs(wspin)) * pf;
                    world.setJointMotor(wh.joint, braking ? 0 : omega, Math.max(500, tq), true);
                    draw += wh.wi.motorKW / 1000 * clamp(Math.abs(moveF) + Math.abs(steerIn) * 0.5, 0, 1);
                    wh.spin += wspin * dt;
                    art.angles.set(wh.inst.key, [wh.spin, 0]);
                    if (wh.wi.steer) art.angles.set(wh.wi.steer, [steer * wh.wi.steerSign, 0]);
                }
                if (onGround >= 2) {
                    grounded = true;
                    // Snappy: the tyres' grip (1.3 g over the wheels down) takes it to the speed
                    // asked for, and to a stop, in about a third of a second; the motors spin the
                    // wheels to match (a squatting hull unloads its front pair, which then push nothing).
                    const want = Math.abs(moveF) < 0.04 ? 0 : moveF * vmax;
                    // Speeding up is what the motors' power gives too (P / v); slowing is grip alone.
                    const grip = mass * G * 1.3 * pf * onGround / wheels.length;
                    const dv = want - st.fwdSpeed;
                    const speeding = dv * st.fwdSpeed > 0 || Math.abs(st.fwdSpeed) < 0.5;
                    const powerN = wheels.reduce((s, x) => s + x.wi.motorKW, 0) * 1000 * pf / Math.max(2, Math.abs(st.fwdSpeed));
                    const lim = speeding ? Math.min(grip, powerN) : grip;
                    const push = clamp(dv * mass * (speeding ? 5 : 14), -lim, lim);
                    world.applyForce(chassis, [fwdFlat[0] * push, 0, fwdFlat[2] * push], comW);
                    const upErr = vCross(up, [0, 1, 0]);
                    world.applyTorque(chassis, [upErr[0] * mass * 18 - ang[0] * mass * 3, 0, upErr[2] * mass * 18 - ang[2] * mass * 3]);
                    if (!T.steerable && Math.abs(steerIn) > 0.05) {
                        world.applyTorque(chassis, [0, -steerIn * mass * 10 - ang[1] * mass * 3, 0]);
                    }
                }
            }

            // ── Thrusters ───────────────────────────────────────────────
            if (T.liftN > 0 || T.fwdN > 0) {
                const hover = T.twr > 1.05;
                const airborne = !grounded;
                const wantLift = climb > 0.05 || (hover && airborne && climb > -0.5);
                let fy = 0, fx = 0, fz = 0;
                if (wantLift && T.liftN > 0) {
                    let targetVy = climb * (input.boost ? 18 : 10);
                    // A hovering craft with nothing to stand on keeps off the ground (lifting
                    // to its floor on launch) unless Descend is held to set it down.
                    if (hover && !legs.length && !wheels.length && climb > -0.5) {
                        const floor = Math.max(3, T.height * 1.2);
                        if (agl < floor) targetVy = Math.max(targetVy, Math.min(6, (floor - agl) * 1.5));
                    }
                    const need = weight + (targetVy - lin[1]) * mass * 8;
                    fy = clamp(need, 0, T.liftN * pf);
                    if (!hover) fy = T.liftN * pf * clamp(climb, 0, 1);
                }
                if (airborne && hover) {
                    const vAir = Math.max(12, T.walkSpeedMs, T.wheelSpeedMs) * 1.4;
                    const hmax = T.liftN * 1.8 * pf + T.fwdN * pf;
                    fx = clamp((mv[0] * vAir - lin[0]) * mass * 6, -hmax, hmax);
                    fz = clamp((mv[2] * vAir - lin[2]) * mass * 6, -hmax, hmax);
                }
                if (input.boost && T.fwdN > 0 && (Math.abs(moveF) > 0.1 || Math.abs(moveR) > 0.1)) {
                    const bl = Math.hypot(moveF, moveR) || 1;
                    fx += mv[0] / bl * T.fwdN * pf;
                    fz += mv[2] / bl * T.fwdN * pf;
                    boostActive = true;
                }
                if (fy || fx || fz) {
                    world.applyForce(chassis, [fx, fy, fz], comW);
                    const used = Math.hypot(fx, fy, fz) / Math.max(1, T.liftN + T.fwdN);
                    thrustFrac = clamp(used * 1.6, 0, 1.4);
                    draw += T.thrustDrawMW * clamp(used, 0, 1);
                }
            }

            // ── Attitude: upright and facing aimYaw ─────────────────────
            if (!(wheels.length && grounded)) {
                const lean = grounded ? 0.05 : 0.2;
                // A hovering craft whose guns have no joints to aim with points its nose at the aim.
                let nose = 0;
                if (!grounded && T.twr > 1.05 && aimWorld && fixedGuns) {
                    const d = vSub(aimWorld, bpos);
                    nose = clamp(-Math.atan2(d[1], Math.hypot(d[0], d[2])), -0.3, 0.45);
                }
                // (Leaning into the way it goes.)
                const desUp = [fwdFlat[0] * Math.sin(nose) - mv[0] * lean, 1, fwdFlat[2] * Math.sin(nose) - mv[2] * lean];
                const dl = Math.hypot(...desUp);
                const upErr = vCross(up, [desUp[0] / dl, desUp[1] / dl, desUp[2] / dl]);
                // In the air: the gyros, and the lift thrust worked differentially across the craft's span.
                const span = Math.max(1, Math.max(compiled.size[0], compiled.size[2]) * 0.5);
                // (Up a face, its feet grip the wall over its height: they hold it upright.)
                let authority = (st.climbY != null ? T.rightingNm + weight * Math.max(span, T.height * 0.5) : grounded ? T.rightingNm : T.gyroNm + T.liftN * span * 0.3) * pf + mass * 2;
                const inertia = mass * Math.max(1, T.height * T.height / 12);
                // (A walker's gravity drive holds it level at 7 rad/s, its legs swung under it:
                // snappy, and it lands from a leap on its feet.)
                // (Its damping no more than the hull body alone takes in a step: a walker's legs
                // follow it through their servos, which give at a step's pace, and damped harder
                // the hull alone would swing back past level each step.)
                const kTilt = inertia * (rig ? 49 : 16), kDamp = rig ? Math.min(inertia * 12, hullTiltI * 40) : inertia * 7;
                // A walker's gravity drive holds its hull level against its own legs' kick and a
                // stubbed stride: as much torque as two radians of tilt ask for, on the ground or
                // off it (a hop as it stops, a leap between roofs).
                if (rig) authority = Math.max(authority, kTilt * 2 * pf);
                const curYaw = Math.atan2(-fwd[0], -fwd[2]);
                let yawErr = Number.isFinite(input.aimYaw) ? input.aimYaw - curYaw : 0;
                while (yawErr > Math.PI) yawErr -= Math.PI * 2;
                while (yawErr < -Math.PI) yawErr += Math.PI * 2;
                // Tilt stiff enough to hold a body as tall as it is (inertia ~ m h² / 12);
                // yaw about the vertical at 11 rad/s, damped 0.85 (inertia ~ m (w² + d²) / 12): it
                // snaps round to where the pilot looks in about half a second, as far as its torque allows.
                const yawI = mass * Math.max(0.5, (compiled.size[0] ** 2 + compiled.size[2] ** 2) / 12);
                // Yaw has more to work with than tilt: planted feet twist against the ground
                // across the stance, and lift is worked differentially across the span.
                const yawAuth = (grounded ? T.rightingNm + weight * span * 1.2 : T.gyroNm + T.liftN * span * 0.8) * pf + mass * 2;
                const yawDamp = rig ? Math.min(yawI * 19, hullYawI * 40) : yawI * 19;
                const yawTq = clamp(yawErr * yawI * 121 - ang[1] * yawDamp, -yawAuth, yawAuth);
                const tq = [upErr[0] * kTilt - ang[0] * kDamp, yawTq, upErr[2] * kTilt - ang[2] * kDamp];
                const tl = Math.hypot(tq[0], tq[2]);
                if (tl > authority) { tq[0] *= authority / tl; tq[2] *= authority / tl; }
                world.applyTorque(chassis, tq);
                draw += T.gyroNm > 0 ? compiled.groups.gyros.reduce((s, g) => s + g.piece.stats.drawMW, 0) * clamp(tl / Math.max(1, authority), 0.1, 1) : 0;
            }

            // Drag.
            if (st.speed > 2) {
                const k = 0.5 * 1.225 * T.dragArea * st.speed * 0.5;
                world.applyForce(chassis, [-lin[0] * k, -lin[1] * k * 0.5, -lin[2] * k], comW);
            }

            // ── Aim ─────────────────────────────────────────────────────
            if (aimWorld) {
                // The guns follow a smoothed mark (the crosshair's point leaps near and far as it
                // crosses an edge; the arms swing after it, not with each leap), eased onto it and
                // left be within half a degree: an arm settles on its aim, it does not hunt it.
                const k = 1 - Math.exp(-dt / 0.08);
                st.aimAt = st.aimAt && Math.hypot(...vSub(st.aimAt, aimWorld)) < 400 ? vAdd(st.aimAt, vScale(vSub(aimWorld, st.aimAt), k)) : aimWorld.slice();
                const tgt = toBody(body, st.aimAt);
                const ease = 1 - Math.exp(-dt * 14);
                for (const wp of weapons) {
                    if (!wp.inst.aimChain.length) continue;
                    aim(art, wp.inst.aimChain, wp.inst.seg, wp.muzzle, wp.dir, tgt, { iterations: 3, rate: 5 * pf * dt, ease, deadband: 0.009 });
                }
                draw += aimDrawMW;
            }
            // (The legs as their bodies stand, the rest as aimed.)
            frames = art.frames();
            if (rig) rig.framesIn(body, frames);

            // ── Weapons ─────────────────────────────────────────────────
            for (const wp of weapons) {
                wp.cooldown = Math.max(0, wp.cooldown - dt);
                wp.recoil = Math.max(0, wp.recoil - dt * 2.4);
            }

            // ── Power ───────────────────────────────────────────────────
            const surplus = (supply - draw) * dt;
            if (surplus >= 0) { st.storeMJ = Math.min(storeMax, st.storeMJ + surplus); st.power = 1; }
            else if (st.storeMJ >= -surplus) { st.storeMJ += surplus; st.power = 1; }
            else { st.power = clamp((supply + st.storeMJ / dt) / Math.max(1e-3, draw), 0.15, 1); st.storeMJ = 0; }
            st.energy = st.storeMJ / storeMax;
            st.drawMW = draw;
            st.heat = Math.max(0, st.heat - dt * 0.18);
            st.fuel = st.energy;
            st.thrustFrac = thrustFrac;
            st.boostActive = boostActive;
            st.grounded = grounded;
            st.flightState = !grounded ? (T.twr > 1.05 ? 'HOVER' : 'AIRBORNE') : wheels.length ? 'DRIVE' : legs.length ? 'STRIDE' : 'GROUND';

            visual.setPose(bpos, quat);
            visual.setFrames(frames);
            visual.setTime(st.time);
            visual.setHeat(Math.min(1, st.heat));
        },

        /**
         * Where weapon group `groupId` would strike now: on `aimWorld` when its gun bears on it
         * (onTarget), else where its barrel points. { point, pos, dir, ready, onTarget }.
         */
        weaponConvergence(groupId, aimWorld = null) {
            const wp = weapons.find((x) => (x.inst.weaponGroup ?? 1) === groupId);
            if (!wp) return null;
            const m = mech.muzzleWorld(wp);
            const ready = wp.cooldown <= 0.02 && mech.state.storeMJ >= wp.w.shotMJ * (wp.w.salvo || 1);
            if (aimWorld && bears(wp, m, aimWorld)) return { point: aimWorld.slice(), pos: m.pos, dir: m.dir, ready, onTarget: true };
            const hit = world.raycast(m.pos, m.dir, 260, LAYER_ENV | otherMech);
            const pt = hit ? hit.point.slice() : vAdd(m.pos, vScale(m.dir, 140));
            return { point: pt, pos: m.pos, dir: m.dir, ready, onTarget: false };
        },

        /** Fire weapon group `groupId`; returns the shots. A shot takes its energy from the store. */
        fireGroup(groupId, aimWorld) {
            const fired = [];
            const st = mech.state;
            if (st.heat > 1.05) return fired;
            for (const wp of weapons) {
                if ((wp.inst.weaponGroup ?? 1) !== groupId || wp.cooldown > 0) continue;
                const salvo = wp.w.salvo || 1;
                const cost = wp.w.shotMJ * salvo;
                if (st.storeMJ < cost) continue;
                st.storeMJ -= cost;
                wp.cooldown = wp.w.reload * (wp.w.salvo ? 6 : 1);
                wp.recoil = 1;
                const m0 = mech.muzzleWorld(wp);
                const onTarget = aimWorld && bears(wp, m0, aimWorld);
                for (let s = 0; s < salvo; s++) {
                    const m = mech.muzzleWorld(wp);
                    // A gun that bears on the aim fires to arrive there (lobbed over its drop);
                    // missiles leave lofted and fan out, and guide onto it.
                    let dir = onTarget ? lead(m.pos, aimWorld, wp.spec) : m.dir;
                    if (wp.spec.arced) {
                        const d = vAdd(dir, [(Math.random() - 0.5) * 0.1, 0.12 + 0.05 * s / salvo, (Math.random() - 0.5) * 0.1]);
                        dir = vScale(d, 1 / Math.hypot(...d));
                    }
                    const shot = {
                        mech, inst: wp.inst, kind: wp.w.kind, pos: m.pos, dir,
                        velocity: vScale(dir, wp.spec.speed),
                        mass: wp.spec.mass, radius: wp.spec.radius, gravityScale: wp.spec.arced ? 0 : wp.spec.gravityScale,
                        blastRadius: wp.spec.blastRadius, impactScale: wp.spec.impactScale, hitscan: !!wp.spec.hitscan,
                        target: wp.spec.arced ? (onTarget ? aimWorld.slice() : vAdd(m.pos, vScale(m.dir, 120))) : null,
                        projLayer, projMask, delay: salvo > 1 ? s * 0.06 : 0,
                    };
                    fired.push(shot);
                }
                if (wp.spec.mass > 0) {
                    const m = mech.muzzleWorld(wp);
                    const J = wp.spec.mass * wp.spec.speed * salvo;
                    world.applyImpulse(chassis, vScale(m.dir, -J), m.pos);
                }
                st.heat = Math.min(1.2, st.heat + cost * 0.02);
                if (mech.onFire) mech.onFire(fired[fired.length - 1]);
            }
            return fired;
        },

        /** The arc of the first gravity-dropping weapon's shot. */
        predictArtilleryArc() {
            const wp = weapons.find((x) => x.spec.gravityScale > 0 && x.spec.speed > 0);
            if (!wp) return null;
            const m = mech.muzzleWorld(wp);
            const g = G * wp.spec.gravityScale;
            const pts = [m.pos.slice()];
            let pp = m.pos.slice(), vv = vScale(m.dir, wp.spec.speed);
            let impact = null, flightTime = 0;
            const dtp = 0.08;
            for (let k = 0; k < 80; k++) {
                const np = [pp[0] + vv[0] * dtp, pp[1] + vv[1] * dtp - 0.5 * g * dtp * dtp, pp[2] + vv[2] * dtp];
                vv = [vv[0], vv[1] - g * dtp, vv[2]];
                const seg = vSub(np, pp), sl = Math.hypot(...seg) || 0.01;
                const hit = world.raycast(pp, vScale(seg, 1 / sl), sl, LAYER_ENV | otherMech);
                flightTime += dtp;
                if (hit) { impact = hit.point; pts.push(hit.point.slice()); break; }
                pp = np; pts.push(pp);
            }
            return { points: pts, impact, flightTime, blastRadius: wp.spec.blastRadius };
        },

        destroy() {
            for (const w of wheels) {
                if (world.hasJoint(w.joint)) world.removeJoint(w.joint);
                if (world.hasBody(w.body)) world.removeBody(w.body);
            }
            if (rig) rig.destroy();
            if (world.hasBody(chassis)) world.removeBody(chassis);
            visual.destroy();
        },
    };

    // Feet planted where they stand.
    gait.reset({ pos, rot }, (x, z) => {
        const h = world.raycast([x, pos[1] + T.height + 2, z], [0, -1, 0], T.height * 2 + 40, LAYER_ENV);
        return h ? h.point[1] : null;
    });
    return mech;
}
