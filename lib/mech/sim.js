// lib/mech/sim.js — Physics instantiation, turret/cradle aim convergence, weapon firing,
// ballistic trajectory prediction & projectile impact lifecycle for compiled mechs.

import { qMul, qConj, qRot, qFromTo, qNorm } from "./compile.js";
import { createMechVisual } from "./render.js";
import { stepFCS } from "./fcs.js";

export const LAYER_ENV = 1;
export const LAYER_MECH_PLAYER = 2;
export const LAYER_MECH_AI = 4;
export const LAYER_PROJ_PLAYER = 8;
export const LAYER_PROJ_AI = 16;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function angleDiff(target, cur) {
    let d = target - cur;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
}

/**
 * Spawn a compiled mech into `world` (bro.dynamics) and `scene` (bro.scene).
 * Returns a live mech handle with `.step(input, aimWorld, dt)`, `.fireGroup(group, aimWorld)`,
 * `.predictArtilleryArc()`, `.pose()`, `.destroy()`.
 */
export function spawnMech(world, scene, compiled, opts = {}) {
    const pos = opts.position || [0, 0.25, 0];
    const yaw = opts.yaw || 0;
    const rot = [0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5)];
    const isPlayer = opts.team !== 'ai';
    const myLayer = isPlayer ? LAYER_MECH_PLAYER : LAYER_MECH_AI;
    const myMask = LAYER_ENV | (isPlayer ? (LAYER_MECH_AI | LAYER_PROJ_AI) : (LAYER_MECH_PLAYER | LAYER_PROJ_PLAYER));
    const projLayer = isPlayer ? LAYER_PROJ_PLAYER : LAYER_PROJ_AI;
    const projMask = LAYER_ENV | (isPlayer ? LAYER_MECH_AI : LAYER_MECH_PLAYER);

    const visual = createMechVisual(scene, compiled, { ao: opts.ao ?? 18 });
    visual.setPose(pos, rot);

    // Build compound rigid body from all non-wheel part colliders (masses preserved for exact CoM & inertia).
    const compoundParts = [];
    for (const inst of compiled.instances) {
        const isWheel = inst.type === 'wheel_assembly';
        const isLeg = inst.type === 'biped_leg' || inst.type === 'arachnid_leg';
        // Legs use raycast spring-damper stance so keep leg colliders compact near hip to avoid snagging steps.
        const cols = inst.spec.colliders || [{ center: [0, 0, 0], half: [0.4, 0.4, 0.4], rotation: [0, 0, 0, 1] }];
        const partMass = Math.max(5, isWheel ? inst.massKg * 0.35 : inst.massKg) / cols.length;
        for (const c of cols) {
            const sc = inst.scale;
            const half = [
                Math.max(0.08, c.half[0] * sc[0]),
                Math.max(0.08, (isLeg ? c.half[1] * 0.45 : c.half[1]) * sc[1]),
                Math.max(0.08, c.half[2] * sc[2]),
            ];
            const cOff = qRot(inst.worldRot, [
                c.center[0] * sc[0],
                (isLeg ? -half[1] * 0.6 : c.center[1]) * sc[1],
                c.center[2] * sc[2],
            ]);
            compoundParts.push({
                center: [inst.placedPos[0] + cOff[0], inst.placedPos[1] + cOff[1], inst.placedPos[2] + cOff[2]],
                rotation: qNorm(qMul(inst.worldRot, c.rotation || [0, 0, 0, 1])),
                half,
                mass: partMass,
            });
        }
    }
    if (compoundParts.length === 0) {
        compoundParts.push({ center: [0, 1, 0], rotation: [0, 0, 0, 1], half: [0.8, 0.8, 0.8], mass: 1000 });
    }

    const chassis = world.addCompound({
        position: pos,
        rotation: rot,
        parts: compoundParts,
        friction: compiled.groups.wheels.length > 0 ? 0.35 : 0.65,
        restitution: 0.08,
        linearDamping: 0.08,
        angularDamping: 0.25,
        layers: myLayer,
        mask: myMask,
    });

    // Spawn suspended, steerable & driven cylinder bodies + Box3D wheel joints.
    const cylAlignQ = qFromTo([0, 1, 0], [1, 0, 0]);
    const wheels = [];
    for (const inst of compiled.groups.wheels) {
        const ws = inst.spec.stats.wheelSpec;
        const sc = inst.scale;
        const hubLocalPart = [ws.hubLocal[0] * sc[0], ws.hubLocal[1] * sc[1], ws.hubLocal[2] * sc[2]];
        const hubInMech = [
            inst.placedPos[0] + qRot(inst.worldRot, hubLocalPart)[0],
            inst.placedPos[1] + qRot(inst.worldRot, hubLocalPart)[1],
            inst.placedPos[2] + qRot(inst.worldRot, hubLocalPart)[2],
        ];
        const hubWorldOff = qRot(rot, hubInMech);
        const hubW = [pos[0] + hubWorldOff[0], pos[1] + hubWorldOff[1], pos[2] + hubWorldOff[2]];
        const radius = ws.radius * Math.max(sc[1], sc[2]);
        const width = ws.width * sc[0];
        const wheelQ = qNorm(qMul(rot, cylAlignQ));
        const wheelBody = world.addCylinder({
            position: hubW,
            rotation: wheelQ,
            radius,
            halfHeight: width * 0.5,
            segments: 20,
            mass: Math.max(45, inst.massKg * 0.65),
            friction: 1.45,
            restitution: 0.04,
            layers: myLayer,
            mask: LAYER_ENV | (isPlayer ? LAYER_MECH_AI : LAYER_MECH_PLAYER),
        });
        const upW = qRot(rot, [0, 1, 0]);
        const rightW = qRot(rot, [1, 0, 0]);
        const joint = world.addJoint({
            kind: 'wheel',
            a: chassis,
            b: wheelBody,
            anchor: hubW,
            axis: upW,
            axisB: rightW,
            lower: -ws.travel,
            upper: ws.travel,
            hertz: ws.springHz,
            damping: 0.78,
            motorSpeed: 0,
            maxMotor: Math.max(8000, ws.powerKW * 65),
        });
        // Lock steering servo immediately so non-steerable wheels never free-caster!
        world.setJointTarget(joint, 0, 12, 1.0, Math.max(60000, compiled.telemetry.totalMassKg * 16), true);
        wheels.push({ inst, spec: { ...ws, radius, width }, body: wheelBody, joint, cylAlignQ });
    }

    // Track articulation state per turret, cradle/arm, and weapon
    const turretYaw = new Map();
    for (const t of compiled.groups.turrets) turretYaw.set(t.instanceId, 0);
    const cradlePitch = new Map();
    for (const c of compiled.groups.cradles) cradlePitch.set(c.instanceId, 0);
    const weaponState = new Map();
    for (const w of compiled.groups.weapons) {
        weaponState.set(w.instanceId, { cooldown: 0, recoil: 0, spin: 0, muzzleIdx: 0 });
    }

    const mech = {
        id: opts.id || (isPlayer ? 'player' : `ai_${Math.random().toString(36).slice(2, 7)}`),
        team: isPlayer ? 'player' : 'ai',
        world,
        scene,
        compiled,
        visual,
        chassis,
        wheels,
        myLayer,
        projLayer,
        projMask,
        envLayerMask: LAYER_ENV,
        turretYaw,
        cradlePitch,
        weaponState,
        onFire: opts.onFire || null,
        state: {
            hp: compiled.telemetry.armorHp,
            maxHp: compiled.telemetry.armorHp,
            heat: 0,
            fuel: 1,
            energy: 1,
            agl: 0,
            speed: 0,
            fwdSpeed: 0,
            gaitPhase: 0,
            rotorSpin: 0,
            thrustFrac: 0,
            boostActive: false,
            jetSkating: false,
            grounded: true,
            siege: false,
            stabilizerDeploy: 0,
            dashCooldown: 0,
            peakFallSpeed: 0,
            slamEvent: null,
            flightState: 'GROUND',
            time: 0,
        },

        pose() {
            const p = world.pose(chassis);
            return { pos: [p[0], p[1], p[2]], quat: [p[3], p[4], p[5], p[6]] };
        },

        velocity() {
            const v = world.velocity(chassis);
            return { lin: [v[0], v[1], v[2]], ang: [v[3], v[4], v[5]] };
        },

        /** Compute world position & forward direction of an articulated weapon's muzzle. */
        weaponMuzzleWorld(inst, muzzleLocal = [0, 0, -1]) {
            const p = world.pose(chassis);
            const cPos = [p[0], p[1], p[2]];
            const cQuat = [p[3], p[4], p[5], p[6]];

            // Walk ancestor chain applying yaw & pitch rotations around their exact pivots
            const chain = [];
            let cur = inst;
            while (cur) { chain.push(cur); cur = cur.parentInstanceId ? compiled.instById.get(cur.parentInstanceId) : null; }
            chain.reverse();

            let pt = muzzleLocal.slice();
            let dir = [0, 0, -1];
            // Compose from leaf upward into mech-root frame
            for (let k = chain.length - 1; k >= 0; k--) {
                const node = chain[k];
                const sc = node.ownScale;
                pt = [pt[0] * sc[0], pt[1] * sc[1], pt[2] * sc[2]];

                // Apply node's own yaw / pitch articulation if it is an ancestor of the weapon
                if (k < chain.length - 1) {
                    const e = visual.entries.get(node.instanceId);
                    if (turretYaw.has(node.instanceId) && e && e.subNodes.yaw) {
                        const piv = e.subNodes.yaw.basePivot;
                        const qY = [0, Math.sin(turretYaw.get(node.instanceId) * 0.5), 0, Math.cos(turretYaw.get(node.instanceId) * 0.5)];
                        const rel = qRot(qY, [pt[0] - piv[0], pt[1] - piv[1], pt[2] - piv[2]]);
                        pt = [piv[0] + rel[0], piv[1] + rel[1], piv[2] + rel[2]];
                        dir = qRot(qY, dir);
                    }
                    if (cradlePitch.has(node.instanceId) && e && e.subNodes.pitch) {
                        const piv = e.subNodes.pitch.basePivot;
                        const qP = [Math.sin(cradlePitch.get(node.instanceId) * 0.5), 0, 0, Math.cos(cradlePitch.get(node.instanceId) * 0.5)];
                        const rel = qRot(qP, [pt[0] - piv[0], pt[1] - piv[1], pt[2] - piv[2]]);
                        pt = [piv[0] + rel[0], piv[1] + rel[1], piv[2] + rel[2]];
                        dir = qRot(qP, dir);
                    }
                }

                const lRot = node.parentInstanceId ? node.localRot : node.worldRot;
                const lPos = node.parentInstanceId ? node.localPos : node.placedPos;
                const rp = qRot(lRot, pt);
                pt = [lPos[0] + rp[0], lPos[1] + rp[1], lPos[2] + rp[2]];
                dir = qRot(lRot, dir);
            }

            const wPt = qRot(cQuat, pt);
            const wDir = qRot(cQuat, dir);
            const dl = Math.hypot(wDir[0], wDir[1], wDir[2]) || 1;
            return {
                pos: [cPos[0] + wPt[0], cPos[1] + wPt[1], cPos[2] + wPt[2]],
                dir: [wDir[0] / dl, wDir[1] / dl, wDir[2] / dl],
            };
        },

        /** World nozzle points & exhaust directions for thruster VFX plumes. */
        thrusterNozzlesWorld() {
            const p = world.pose(chassis);
            const cPos = [p[0], p[1], p[2]], cQuat = [p[3], p[4], p[5], p[6]];
            const out = [];
            for (const th of compiled.groups.thrusters) {
                const ts = th.spec.stats.thruster;
                if (ts.kind === 'rcs') continue;
                const np = ts.nozzlePos || [0, 0, 0];
                const inMech = qRot(th.worldRot, [np[0] * th.scale[0], np[1] * th.scale[1], np[2] * th.scale[2]]);
                const mPos = [th.placedPos[0] + inMech[0], th.placedPos[1] + inMech[1], th.placedPos[2] + inMech[2]];
                const wOff = qRot(cQuat, mPos);
                const wExhaust = qRot(cQuat, qRot(th.worldRot, [-ts.dir[0], -ts.dir[1], -ts.dir[2]]));
                out.push({
                    pos: [cPos[0] + wOff[0], cPos[1] + wOff[1], cPos[2] + wOff[2]],
                    exhaustDir: wExhaust,
                    radius: ts.radius || 0.4,
                    kind: ts.kind,
                });
            }
            return out;
        },

        /** Step physics FCS, aim turrets/cradles toward `aimWorld`, recover weapon recoil & sync visuals. */
        step(input, aimWorld, dt) {
            mech.state.time += dt;
            stepFCS(mech, input, dt);

            const p = world.pose(chassis);
            const cPos = [p[0], p[1], p[2]];
            const cQuat = [p[3], p[4], p[5], p[6]];
            visual.setPose(cPos, cQuat);
            visual.setTime(mech.state.time);

            // Slew turrets & elevation cradles toward `aimWorld` in chassis-local space
            if (aimWorld) {
                const invC = qConj(cQuat);
                const aimLocal = qRot(invC, [aimWorld[0] - cPos[0], aimWorld[1] - cPos[1], aimWorld[2] - cPos[2]]);
                const hasArtillery = compiled.groups.weapons.some((w) => w.spec.stats.weapon.isArtillery);

                for (const t of compiled.groups.turrets) {
                    const dx = aimLocal[0] - t.placedPos[0];
                    const dz = aimLocal[2] - t.placedPos[2];
                    const desiredYaw = Math.atan2(-dx, -dz);
                    const cur = turretYaw.get(t.instanceId) || 0;
                    const rate = t.spec.stats.slewRateRad || 1.2;
                    const delta = angleDiff(desiredYaw, cur);
                    const lim = t.spec.stats.limitRad || Math.PI * 2;
                    let next = cur + clamp(delta, -rate * dt, rate * dt);
                    if (lim < Math.PI * 1.9) next = clamp(next, -lim * 0.5, lim * 0.5);
                    turretYaw.set(t.instanceId, next);
                    visual.updateTurret(t.instanceId, next);
                }

                for (const c of compiled.groups.cradles) {
                    const dx = aimLocal[0] - c.placedPos[0];
                    const dy = aimLocal[1] - c.placedPos[1];
                    const dz = aimLocal[2] - c.placedPos[2];
                    const horiz = Math.max(0.5, Math.hypot(dx, dz));
                    let desiredPitch = Math.atan2(dy, horiz);
                    // Ballistic gravity-drop lead elevation for artillery cradles!
                    if (hasArtillery && horiz > 18) {
                        const v = 112;
                        const arg = clamp((9.81 * horiz) / (v * v), 0, 0.92);
                        desiredPitch += 0.5 * Math.asin(arg);
                    }
                    const minP = c.spec.stats.minRad ?? -0.5;
                    const maxP = c.spec.stats.maxRad ?? 1.2;
                    const clamped = clamp(desiredPitch, minP, maxP);
                    const cur = cradlePitch.get(c.instanceId) || 0;
                    const rate = c.spec.stats.slewRateRad || 1.4;
                    const next = cur + clamp(clamped - cur, -rate * dt, rate * dt);
                    cradlePitch.set(c.instanceId, next);
                    visual.updateCradle(c.instanceId, next);
                }
            }

            // Decay weapon cooldowns & recoil stroke (Siege Lock routes drive power for +35% faster reload!)
            const reloadMult = mech.state.siege ? 1.35 : 1.0;
            for (const w of compiled.groups.weapons) {
                const ws = weaponState.get(w.instanceId);
                if (ws.cooldown > 0) ws.cooldown = Math.max(0, ws.cooldown - dt * reloadMult);
                if (ws.recoil > 0) {
                    ws.recoil = Math.max(0, ws.recoil - dt * 2.4);
                    const stroke = (w.spec.stats.weapon.recoilStroke || 0.2) * ws.recoil;
                    visual.updateWeaponRecoil(w.instanceId, stroke, ws.spin);
                }
            }
        },

        /** Live 3D convergence target point for weapon group `groupId` (for real-time HUD pippers!). */
        weaponConvergence(groupId) {
            const w = compiled.groups.weapons.find((x) => (x.weaponGroup ?? 1) === groupId);
            if (!w) return null;
            const spec = w.spec.stats.weapon;
            const muz = mech.weaponMuzzleWorld(w, spec.muzzles[0]);
            const hit = world.raycast(muz.pos, muz.dir, 260, LAYER_ENV | LAYER_MECH_AI);
            const pt = hit
                ? hit.point.slice()
                : [muz.pos[0] + muz.dir[0] * 140, muz.pos[1] + muz.dir[1] * 140, muz.pos[2] + muz.dir[2] * 140];
            return { point: pt, pos: muz.pos, dir: muz.dir, ready: (weaponState.get(w.instanceId)?.cooldown || 0) <= 0.02 };
        },

        /** Fire all weapons assigned to `groupId` (1, 2, or 3). Returns array of emitted shot descriptors. */
        fireGroup(groupId, aimWorld) {
            const fired = [];
            if (mech.state.heat > 1.08) return fired; // thermal safety lock until cooled
            const vChassis = world.velocity(chassis);

            for (const inst of compiled.groups.weapons) {
                if ((inst.weaponGroup ?? 1) !== groupId) continue;
                const ws = weaponState.get(inst.instanceId);
                if (ws.cooldown > 0) continue;
                const spec = inst.spec.stats.weapon;
                ws.cooldown = 1 / Math.max(0.15, spec.rof || 1);
                ws.recoil = 1.0;
                if (spec.rotary) ws.spin += 0.72;
                visual.updateWeaponRecoil(inst.instanceId, spec.recoilStroke || 0.2, ws.spin);

                const salvo = spec.salvoCount || 1;
                const muzzles = spec.muzzles || [[0, 0, -1]];

                for (let s = 0; s < salvo; s++) {
                    const mLocal = muzzles[(ws.muzzleIdx++) % muzzles.length];
                    const muz = mech.weaponMuzzleWorld(inst, mLocal);
                    let dir = muz.dir;

                    // Fine gimbal assist for fixed/arm weapons toward aimWorld within 14° cone
                    if (aimWorld && !spec.isArtillery) {
                        const toA = [aimWorld[0] - muz.pos[0], aimWorld[1] - muz.pos[1], aimWorld[2] - muz.pos[2]];
                        const al = Math.hypot(toA[0], toA[1], toA[2]) || 1;
                        const aimD = [toA[0] / al, toA[1] / al, toA[2] / al];
                        if (aimD[0] * dir[0] + aimD[1] * dir[1] + aimD[2] * dir[2] > 0.92) dir = aimD;
                    }
                    if (spec.arced) {
                        const spreadX = (Math.random() - 0.5) * 0.14;
                        const upBias = 0.34 + (s / Math.max(1, salvo)) * 0.12;
                        const d = [dir[0] + spreadX, dir[1] + upBias, dir[2] + (Math.random() - 0.5) * 0.14];
                        const dl = Math.hypot(d[0], d[1], d[2]) || 1;
                        dir = [d[0] / dl, d[1] / dl, d[2] / dl];
                    }

                    const shot = {
                        mech,
                        inst,
                        kind: spec.kind,
                        pos: muz.pos,
                        dir,
                        velocity: [
                            dir[0] * spec.muzzleVel + vChassis[0] * 0.4,
                            dir[1] * spec.muzzleVel + vChassis[1] * 0.4,
                            dir[2] * spec.muzzleVel + vChassis[2] * 0.4,
                        ],
                        mass: spec.shellMassKg,
                        radius: spec.shellRadius || 0.15,
                        gravityScale: spec.gravityScale ?? 0.8,
                        blastRadius: spec.blastRadius || 2.5,
                        impactScale: spec.impactScale || 10,
                        projLayer,
                        projMask,
                        delay: salvo > 1 ? s * 0.055 : 0,
                    };
                    fired.push(shot);
                }

                // Newton 3rd-law physical recoil impulse applied at the weapon mount!
                if (spec.recoilNs > 0) {
                    const muz = mech.weaponMuzzleWorld(inst, muzzles[0]);
                    const recScale = mech.state.siege ? 0.35 : 1.0;
                    world.applyImpulse(
                        chassis,
                        [-muz.dir[0] * spec.recoilNs * recScale, -muz.dir[1] * spec.recoilNs * recScale, -muz.dir[2] * spec.recoilNs * recScale],
                        muz.pos,
                    );
                }
                mech.state.heat = Math.min(1.2, mech.state.heat + (spec.heatPerShot || 2) * 0.012);
                if (mech.onFire) mech.onFire(fired[fired.length - 1]);
            }
            return fired;
        },

        /** Predict 3D parabolic ballistic trajectory for the primary artillery / heavy cannon weapon. */
        predictArtilleryArc() {
            const art = compiled.groups.weapons.find((w) => w.spec.stats.weapon.isArtillery)
                || compiled.groups.weapons.find((w) => w.type === 'heavy_cannon');
            if (!art) return null;
            const spec = art.spec.stats.weapon;
            const muz = mech.weaponMuzzleWorld(art, spec.muzzles[0]);
            const gAcc = 9.81 * (spec.gravityScale ?? 1.0);
            const pts = [muz.pos.slice()];
            let px = muz.pos[0], py = muz.pos[1], pz = muz.pos[2];
            let vx = muz.dir[0] * spec.muzzleVel, vy = muz.dir[1] * spec.muzzleVel, vz = muz.dir[2] * spec.muzzleVel;
            const stepT = 0.12;
            let impact = null, flightTime = 0;
            for (let k = 0; k < 48; k++) {
                const nx = px + vx * stepT;
                const ny = py + vy * stepT - 0.5 * gAcc * stepT * stepT;
                const nz = pz + vz * stepT;
                vy -= gAcc * stepT;
                const seg = [nx - px, ny - py, nz - pz];
                const segLen = Math.hypot(seg[0], seg[1], seg[2]) || 0.01;
                const hit = world.raycast([px, py, pz], seg, segLen, LAYER_ENV | LAYER_MECH_AI);
                flightTime += stepT;
                if (hit) {
                    impact = hit.point;
                    pts.push(hit.point.slice());
                    break;
                }
                if (ny <= 0) {
                    const tGround = (0 - py) / Math.min(-1e-4, ny - py);
                    impact = [px + seg[0] * tGround, 0.05, pz + seg[2] * tGround];
                    pts.push(impact.slice());
                    break;
                }
                px = nx; py = ny; pz = nz;
                pts.push([px, py, pz]);
            }
            return { points: pts, impact, flightTime, blastRadius: spec.blastRadius || 6 };
        },

        destroy() {
            for (const w of wheels) {
                if (world.hasJoint(w.joint)) world.removeJoint(w.joint);
                if (world.hasBody(w.body)) world.removeBody(w.body);
            }
            if (world.hasBody(chassis)) world.removeBody(chassis);
            visual.destroy();
        },
    };

    return mech;
}
