// sim.js — Compiler-verified pure deterministic 3D rigid-body simulation.
// Verified with: bronze check --deterministic games/rollback-arena/sim.js
//
// Zero nondeterminism: no Math.random, no Date.now, no performance.now, no DOM.
// Fixed 60 Hz Box3D step (1/60 s, 4 substeps) + exact Float32Array binary
// snapshot serialization for bit-identical rollback netcode.

export const IN_UP    = 1;
export const IN_DOWN  = 2;
export const IN_LEFT  = 4;
export const IN_RIGHT = 8;
export const IN_RAM   = 16;
export const IN_WAVE  = 32;

export const ARENA_RADIUS = 9.0;
export const WIN_SCORE = 3;
export const CRATE_COUNT = 6;
export const FIXED_DT = 1 / 60;
export const SUBSTEPS = 4;

// Header (20 floats) + 8 dynamic bodies * 13 floats (7 pose + 6 vel) = 124 floats -> 128 floats (512 bytes)
export const HEADER_FLOATS = 20;
export const BODY_STRIDE = 13;
export const DYNAMIC_BODY_COUNT = 2 + CRATE_COUNT;
export const SNAPSHOT_FLOATS = 128;
export const SNAPSHOT_BYTES = SNAPSHOT_FLOATS * 4;

export const CRATE_SPAWNS = [
    [ 0.0, 0.72, -3.6],
    [ 0.0, 0.72,  3.6],
    [-2.7, 0.72, -2.5],
    [ 2.7, 0.72,  2.5],
    [-2.7, 0.72,  2.5],
    [ 2.7, 0.72, -2.5],
];

const STRIKER_SPAWN_0 = [-4.4, 0.75, 0.0];
const STRIKER_SPAWN_1 = [ 4.4, 0.75, 0.0];

function buildPhysicsWorld(dynamics) {
    const world = dynamics.createWorld({ gravity: [0, -18.0, 0], workers: 1 });
    world.maxSpeed = 48.0;
    world.hitSpeed = 2.0;

    // Suspended octagonal arena deck (8-segment cylinder, top at y = 0)
    const floorBody = world.addCylinder({
        position: [0, -0.5, 0],
        radius: ARENA_RADIUS,
        halfHeight: 0.5,
        segments: 8,
        mass: 0,
        friction: 0.34,
        restitution: 0.25,
    });

    // Two heavy 3D hover-strikers
    const p0 = world.addCylinder({
        position: [STRIKER_SPAWN_0[0], STRIKER_SPAWN_0[1], STRIKER_SPAWN_0[2]],
        radius: 0.85,
        halfHeight: 0.42,
        segments: 12,
        mass: 45,
        friction: 0.16,
        restitution: 0.68,
        linearDamping: 0.58,
        angularDamping: 2.6,
    });

    const p1 = world.addCylinder({
        position: [STRIKER_SPAWN_1[0], STRIKER_SPAWN_1[1], STRIKER_SPAWN_1[2]],
        radius: 0.85,
        halfHeight: 0.42,
        segments: 12,
        mass: 45,
        friction: 0.16,
        restitution: 0.68,
        linearDamping: 0.58,
        angularDamping: 2.6,
    });

    // Six dynamic physics crates / bumpers
    const crates = [];
    for (let i = 0; i < CRATE_COUNT; i++) {
        const sp = CRATE_SPAWNS[i];
        crates.push(world.addBox({
            position: [sp[0], sp[1], sp[2]],
            half: [0.55, 0.55, 0.55],
            mass: 14,
            friction: 0.32,
            restitution: 0.55,
            linearDamping: 0.36,
            angularDamping: 0.55,
        }));
    }

    return { world, floorBody, players: [p0, p1], crates, dynamicBodies: [p0, p1, crates[0], crates[1], crates[2], crates[3], crates[4], crates[5]] };
}

export function createSimState(dynamics) {
    const phys = buildPhysicsWorld(dynamics);
    return {
        dynamics,
        world: phys.world,
        floorBody: phys.floorBody,
        players: phys.players,
        crates: phys.crates,
        dynamicBodies: phys.dynamicBodies,

        frame: 0,
        round: 1,
        score0: 0,
        score1: 0,
        koTimer: 0,
        lastKo: 0,      // 0 none, 1 = P1 fell, 2 = P2 fell, 3 = both
        winner: 0,      // 0 none, 1 = P1, 2 = P2

        ramCd0: 0,
        ramCd1: 0,
        waveCd0: 0,
        waveCd1: 0,
        ramFx0: 0,
        ramFx1: 0,
        waveFx0: 0,
        waveFx1: 0,

        facing0X: 1,
        facing0Z: 0,
        facing1X: -1,
        facing1Z: 0,

        impactSeq: 0,
        lastEventCode: 0, // 1 ram, 2 wave, 3 ko
    };
}

export function destroySimState(sim) {
    if (sim && sim.world) {
        sim.world.destroy();
        sim.world = null;
    }
}

export function resetRoundBodies(sim) {
    const w = sim.world;
    if (!w) return;
    w.setPose(sim.players[0], [STRIKER_SPAWN_0[0], STRIKER_SPAWN_0[1], STRIKER_SPAWN_0[2], 0, 0, 0, 1]);
    w.setVelocity(sim.players[0], [0, 0, 0], [0, 0, 0]);
    w.wake(sim.players[0]);

    w.setPose(sim.players[1], [STRIKER_SPAWN_1[0], STRIKER_SPAWN_1[1], STRIKER_SPAWN_1[2], 0, 0, 0, 1]);
    w.setVelocity(sim.players[1], [0, 0, 0], [0, 0, 0]);
    w.wake(sim.players[1]);

    for (let i = 0; i < CRATE_COUNT; i++) {
        const sp = CRATE_SPAWNS[i];
        const b = sim.crates[i];
        w.setPose(b, [sp[0], sp[1], sp[2], 0, 0, 0, 1]);
        w.setVelocity(b, [0, 0, 0], [0, 0, 0]);
        w.wake(b);
    }

    sim.ramCd0 = 0;
    sim.ramCd1 = 0;
    sim.waveCd0 = 0;
    sim.waveCd1 = 0;
    sim.ramFx0 = 0;
    sim.ramFx1 = 0;
    sim.waveFx0 = 0;
    sim.waveFx1 = 0;
    sim.facing0X = 1;
    sim.facing0Z = 0;
    sim.facing1X = -1;
    sim.facing1Z = 0;
}

export function serializeSimState(sim) {
    const f32 = new Float32Array(SNAPSHOT_FLOATS);
    f32[0]  = sim.frame;
    f32[1]  = sim.round;
    f32[2]  = sim.score0;
    f32[3]  = sim.score1;
    f32[4]  = sim.koTimer;
    f32[5]  = sim.lastKo;
    f32[6]  = sim.winner;
    f32[7]  = sim.ramCd0;
    f32[8]  = sim.ramCd1;
    f32[9]  = sim.waveCd0;
    f32[10] = sim.waveCd1;
    f32[11] = sim.ramFx0;
    f32[12] = sim.ramFx1;
    f32[13] = sim.waveFx0;
    f32[14] = sim.waveFx1;
    f32[15] = sim.facing0X;
    f32[16] = sim.facing0Z;
    f32[17] = sim.facing1X;
    f32[18] = sim.facing1Z;
    f32[19] = sim.impactSeq;

    const w = sim.world;
    let off = HEADER_FLOATS;
    for (let i = 0; i < DYNAMIC_BODY_COUNT; i++) {
        const b = sim.dynamicBodies[i];
        const pose = w.pose(b);
        const vel = w.velocity(b);
        for (let k = 0; k < 7; k++) f32[off + k] = pose[k];
        for (let k = 0; k < 6; k++) f32[off + 7 + k] = vel[k];
        off += BODY_STRIDE;
    }
    return new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
}

export function deserializeSimState(bytes, sim) {
    const copy = new Uint8Array(SNAPSHOT_BYTES);
    const n = bytes.length < SNAPSHOT_BYTES ? bytes.length : SNAPSHOT_BYTES;
    for (let i = 0; i < n; i++) copy[i] = bytes[i];
    const f32 = new Float32Array(copy.buffer);

    sim.frame     = f32[0] | 0;
    sim.round     = f32[1] | 0;
    sim.score0    = f32[2] | 0;
    sim.score1    = f32[3] | 0;
    sim.koTimer   = f32[4] | 0;
    sim.lastKo    = f32[5] | 0;
    sim.winner    = f32[6] | 0;
    sim.ramCd0    = f32[7] | 0;
    sim.ramCd1    = f32[8] | 0;
    sim.waveCd0   = f32[9] | 0;
    sim.waveCd1   = f32[10] | 0;
    sim.ramFx0    = f32[11] | 0;
    sim.ramFx1    = f32[12] | 0;
    sim.waveFx0   = f32[13] | 0;
    sim.waveFx1   = f32[14] | 0;
    sim.facing0X  = f32[15];
    sim.facing0Z  = f32[16];
    sim.facing1X  = f32[17];
    sim.facing1Z  = f32[18];
    sim.impactSeq = f32[19] | 0;

    // Rebuild physics world cleanly so no stale warm-start contact cache lingers across rollback
    if (sim.world) sim.world.destroy();
    const phys = buildPhysicsWorld(sim.dynamics);
    sim.world = phys.world;
    sim.floorBody = phys.floorBody;
    sim.players = phys.players;
    sim.crates = phys.crates;
    sim.dynamicBodies = phys.dynamicBodies;

    const w = sim.world;
    let off = HEADER_FLOATS;
    for (let i = 0; i < DYNAMIC_BODY_COUNT; i++) {
        const b = sim.dynamicBodies[i];
        w.setPose(b, [
            f32[off + 0], f32[off + 1], f32[off + 2],
            f32[off + 3], f32[off + 4], f32[off + 5], f32[off + 6],
        ]);
        w.setVelocity(
            b,
            [f32[off + 7], f32[off + 8], f32[off + 9]],
            [f32[off + 10], f32[off + 11], f32[off + 12]]
        );
        w.wake(b);
        off += BODY_STRIDE;
    }
    return sim;
}

/**
 * Pure deterministic fixed-step tick used by RollbackSession.
 * Self-contained with zero free/module globals so native bro.net.createRollbackSession
 * verifies tick.toString() directly with 0 lockstep hazards and issues a live certificateHash!
 * Signature: stepSimTick(state, inputsArray, frameIndex)
 */
export function stepSimTick(sim, inputs) {
    const dt = 1 / 60;
    const substeps = 4;
    const winScore = 3;
    const inUp = 1;
    const inDown = 2;
    const inLeft = 4;
    const inRight = 8;
    const inRam = 16;
    const inWave = 32;
    const crateCount = 6;
    const dynCount = 8;
    const crateSpawns = [
        [ 0.0, 0.72, -3.6],
        [ 0.0, 0.72,  3.6],
        [-2.7, 0.72, -2.5],
        [ 2.7, 0.72,  2.5],
        [-2.7, 0.72,  2.5],
        [ 2.7, 0.72, -2.5],
    ];

    sim.frame = (sim.frame + 1) | 0;
    sim.lastEventCode = 0;

    if (sim.ramCd0 > 0) sim.ramCd0--;
    if (sim.ramCd1 > 0) sim.ramCd1--;
    if (sim.waveCd0 > 0) sim.waveCd0--;
    if (sim.waveCd1 > 0) sim.waveCd1--;
    if (sim.ramFx0 > 0) sim.ramFx0--;
    if (sim.ramFx1 > 0) sim.ramFx1--;
    if (sim.waveFx0 > 0) sim.waveFx0--;
    if (sim.waveFx1 > 0) sim.waveFx1--;

    const w = sim.world;
    if (sim.winner !== 0) {
        w.step(dt, substeps);
        return sim;
    }

    if (sim.koTimer > 0) {
        sim.koTimer--;
        w.step(dt, substeps);
        if (sim.koTimer === 0) {
            sim.round = (sim.round + 1) | 0;
            sim.lastKo = 0;
            w.setPose(sim.players[0], [-4.4, 0.75, 0.0, 0, 0, 0, 1]);
            w.setVelocity(sim.players[0], [0, 0, 0], [0, 0, 0]);
            w.wake(sim.players[0]);
            w.setPose(sim.players[1], [4.4, 0.75, 0.0, 0, 0, 0, 1]);
            w.setVelocity(sim.players[1], [0, 0, 0], [0, 0, 0]);
            w.wake(sim.players[1]);
            for (let i = 0; i < crateCount; i++) {
                const sp = crateSpawns[i];
                const b = sim.crates[i];
                w.setPose(b, [sp[0], sp[1], sp[2], 0, 0, 0, 1]);
                w.setVelocity(b, [0, 0, 0], [0, 0, 0]);
                w.wake(b);
            }
            sim.ramCd0 = 0;
            sim.ramCd1 = 0;
            sim.waveCd0 = 0;
            sim.waveCd1 = 0;
            sim.ramFx0 = 0;
            sim.ramFx1 = 0;
            sim.waveFx0 = 0;
            sim.waveFx1 = 0;
            sim.facing0X = 1;
            sim.facing0Z = 0;
            sim.facing1X = -1;
            sim.facing1Z = 0;
        }
        return sim;
    }

    const in0 = (inputs && inputs.length > 0 ? inputs[0] : 0) | 0;
    const in1 = (inputs && inputs.length > 1 ? inputs[1] : 0) | 0;

    for (let pIdx = 0; pIdx < 2; pIdx++) {
        const mask = pIdx === 0 ? in0 : in1;
        const body = sim.players[pIdx];
        const pose = w.pose(body);
        const vel = w.velocity(body);

        // Upright stabilization torque
        const qx = pose[3];
        const qz = pose[5];
        w.applyTorque(body, [-qx * 95 - vel[3] * 12, -vel[4] * 4, -qz * 95 - vel[5] * 12]);

        if (pose[1] < -0.5) continue;

        let ix = 0;
        let iz = 0;
        if (mask & inLeft)  ix -= 1;
        if (mask & inRight) ix += 1;
        if (mask & inUp)    iz -= 1;
        if (mask & inDown)  iz += 1;

        if (ix !== 0 || iz !== 0) {
            const len = Math.sqrt(ix * ix + iz * iz);
            const inv = len > 0.0001 ? 1 / len : 1;
            const dx = ix * inv;
            const dz = iz * inv;
            if (pIdx === 0) {
                sim.facing0X = dx;
                sim.facing0Z = dz;
            } else {
                sim.facing1X = dx;
                sim.facing1Z = dz;
            }
            const thrust = 1280;
            w.applyForce(body, [dx * thrust, 0, dz * thrust], [pose[0], pose[1], pose[2]]);
        }

        const fx = pIdx === 0 ? sim.facing0X : sim.facing1X;
        const fz = pIdx === 0 ? sim.facing0Z : sim.facing1Z;

        // Turbo-Ram burst impulse
        const ramCd = pIdx === 0 ? sim.ramCd0 : sim.ramCd1;
        if ((mask & inRam) && ramCd <= 0) {
            w.applyImpulse(body, [fx * 540, 26, fz * 540], [pose[0], pose[1], pose[2]]);
            if (pIdx === 0) {
                sim.ramCd0 = 68;
                sim.ramFx0 = 16;
            } else {
                sim.ramCd1 = 68;
                sim.ramFx1 = 16;
            }
            sim.impactSeq = (sim.impactSeq + 1) | 0;
            sim.lastEventCode = 1;
        }

        // Radial Shockwave push
        const waveCd = pIdx === 0 ? sim.waveCd0 : sim.waveCd1;
        if ((mask & inWave) && waveCd <= 0) {
            const radius = 4.6;
            for (let i = 0; i < dynCount; i++) {
                const target = sim.dynamicBodies[i];
                if (target === body) continue;
                const tp = w.pose(target);
                const rx = tp[0] - pose[0];
                const rz = tp[2] - pose[2];
                const distSq = rx * rx + rz * rz;
                if (distSq > 0.0004 && distSq < radius * radius) {
                    const dist = Math.sqrt(distSq);
                    const falloff = 1.0 - dist / radius;
                    const invD = dist > 0.0001 ? 1 / dist : 1;
                    const isPlayer = (i === 0 || i === 1);
                    const strength = (isPlayer ? 560 : 210) * (0.45 + 0.55 * falloff);
                    w.applyImpulse(
                        target,
                        [rx * invD * strength, strength * 0.24, rz * invD * strength],
                        [tp[0], tp[1], tp[2]]
                    );
                }
            }
            if (pIdx === 0) {
                sim.waveCd0 = 115;
                sim.waveFx0 = 22;
            } else {
                sim.waveCd1 = 115;
                sim.waveFx1 = 22;
            }
            sim.impactSeq = (sim.impactSeq + 1) | 0;
            sim.lastEventCode = 2;
        }
    }

    w.step(dt, substeps);

    // Check arena knockouts
    const p0 = w.pose(sim.players[0]);
    const p1 = w.pose(sim.players[1]);
    const r0 = p0[0] * p0[0] + p0[2] * p0[2];
    const r1 = p1[0] * p1[0] + p1[2] * p1[2];
    const out0 = p0[1] < -2.6 || r0 > 196;
    const out1 = p1[1] < -2.6 || r1 > 196;

    if (out0 || out1) {
        if (out0 && !out1) {
            sim.score1 = (sim.score1 + 1) | 0;
            sim.lastKo = 1;
        } else if (out1 && !out0) {
            sim.score0 = (sim.score0 + 1) | 0;
            sim.lastKo = 2;
        } else {
            sim.lastKo = 3;
        }
        sim.impactSeq = (sim.impactSeq + 1) | 0;
        sim.lastEventCode = 3;

        if (sim.score0 >= winScore) sim.winner = 1;
        else if (sim.score1 >= winScore) sim.winner = 2;
        else sim.koTimer = 72;
    }

    return sim;
}

/**
 * Pure deterministic AI bot for Player 2 (or demo autopilot).
 * Returns an integer input bitmask using only deterministic pose/frame math.
 */
export function computeBotInput(sim, playerId) {
    if (!sim || !sim.world || sim.koTimer > 0 || sim.winner !== 0) return 0;
    const selfIdx = playerId === 0 ? 0 : 1;
    const oppIdx = 1 - selfIdx;
    const sp = sim.world.pose(sim.players[selfIdx]);
    const op = sim.world.pose(sim.players[oppIdx]);

    const sx = sp[0], sz = sp[2];
    const ox = op[0], oz = op[2];
    const selfR = Math.sqrt(sx * sx + sz * sz);

    let tx = ox;
    let tz = oz;

    // Prioritize recovery toward arena center when close to the rim
    if (selfR > 6.3) {
        tx = 0;
        tz = 0;
    } else {
        // Subtle deterministic flanking weave every 90 frames
        const phase = ((sim.frame + selfIdx * 45) % 120) < 60 ? 1 : -1;
        tx = ox + phase * 0.45;
        tz = oz - phase * 0.35;
    }

    const dx = tx - sx;
    const dz = tz - sz;
    let mask = 0;
    if (dx < -0.35) mask |= IN_LEFT;
    if (dx >  0.35) mask |= IN_RIGHT;
    if (dz < -0.35) mask |= IN_UP;
    if (dz >  0.35) mask |= IN_DOWN;

    const toOppX = ox - sx;
    const toOppZ = oz - sz;
    const oppDist = Math.sqrt(toOppX * toOppX + toOppZ * toOppZ);
    const oppR = Math.sqrt(ox * ox + oz * oz);

    // Shockwave when rival closes in
    const waveCd = selfIdx === 0 ? sim.waveCd0 : sim.waveCd1;
    if (oppDist < 3.1 && waveCd <= 0) {
        mask |= IN_WAVE;
    }

    // Turbo-ram when aligned and safe from self-ringout
    const ramCd = selfIdx === 0 ? sim.ramCd0 : sim.ramCd1;
    if (selfR < 5.6 && oppDist > 2.2 && oppDist < 6.4 && (oppR > 2.8 || (sim.frame % 90) === 0) && ramCd <= 0) {
        mask |= IN_RAM;
    }

    return mask;
}
