// lib/mech/fcs.js — Construction-driven Ground, Walker-IK, Repulsor & VTOL/Interceptor Flight Control System.
//
// Vehicle capabilities emerge directly from installed parts & inertia tensor:
//   - Wheeled (8x8/6x6/4x4): decoupled hull Ackermann steering + suspension + Siege recoil lock
//   - Tracked: armored high-torque differential skid-steer
//   - Biped & Reverse-Joint: spring-damper stride, 2-bone IK, high-speed Jet-Skate (with forward jets),
//     burst Jump-Jets, and Seismic Ground-Slam shockwave on heavy landings
//   - Quad / Arachnid (4+ legs): zero-sway gyro-stabilized omnidirectional crab-strafe
//   - Hover Repulsor: frictionless street skimming with banked high-speed turns
//   - VTOL / Interceptor: velocity-damped 3D Hover vs high-speed aero-winged banked Cruise + Quick-Dash

import { qRot, qConj, qMul, qNorm } from "./compile.js";

const G = 9.81;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function solveBipedIK(L1, L2, targetY, targetZ, reverseJoint) {
    const d = clamp(Math.hypot(targetY, targetZ), Math.abs(L1 - L2) + 0.05, L1 + L2 - 0.02);
    const cosKnee = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
    const bend = Math.PI - Math.acos(cosKnee);
    const baseAng = Math.atan2(-targetZ, -targetY);
    const hipOff = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    if (reverseJoint) {
        const hip = baseAng - hipOff;
        return { hip, knee: bend, ankle: -(hip + bend) };
    }
    const hip = baseAng + hipOff;
    return { hip, knee: -bend, ankle: -(hip - bend) };
}

/**
 * Step the FCS over fixed step `dt`.
 * `input`: { moveF (-1..1), moveR (-1..1), up (-1..1), steer (-1..1), aimYaw, aimPitch,
 *            boost (bool), dash (bool), flightMode ('hover'|'cruise'), siege (bool) }
 */
export function stepFCS(mech, input, dt) {
    const { world, chassis, compiled, visual } = mech;
    const tel = compiled.telemetry;
    const caps = new Set(tel.capabilities || []);
    const pose = world.pose(chassis);
    const vel = world.velocity(chassis);
    const pos = [pose[0], pose[1], pose[2]];
    const quat = [pose[3], pose[4], pose[5], pose[6]];
    const linVel = [vel[0], vel[1], vel[2]];
    const angVel = [vel[3], vel[4], vel[5]];
    const rCom = qRot(quat, tel.com);
    const comW = [pos[0] + rCom[0], pos[1] + rCom[1], pos[2] + rCom[2]];

    const right = qRot(quat, [1, 0, 0]);
    const up = qRot(quat, [0, 1, 0]);
    const fwd = qRot(quat, [0, 0, -1]);
    const fwdFlatLen = Math.hypot(fwd[0], fwd[2]) || 1;
    const fwdFlat = [fwd[0] / fwdFlatLen, 0, fwd[2] / fwdFlatLen];
    const rightFlat = [-fwdFlat[2], 0, fwdFlat[0]];

    const speed = Math.hypot(linVel[0], linVel[1], linVel[2]);
    const fwdSpeed = dot(linVel, fwd);
    const flatSpeed = Math.hypot(linVel[0], linVel[2]);

    const groundHit = world.raycast([pos[0], pos[1] + 2.2, pos[2]], [0, -1, 0], 220, mech.envLayerMask);
    const groundY = groundHit ? groundHit.point[1] : 0;
    const agl = Math.max(0, pos[1] - groundY);
    const wasAirborne = !mech.state.grounded && mech.state.agl > 1.8;

    mech.state.agl = agl;
    mech.state.speed = speed;
    mech.state.fwdSpeed = fwdSpeed;
    mech.state.slamEvent = null;

    const mass = tel.totalMassKg;
    const weight = mass * G;
    const agility = tel.agility || 1.2;
    const siege = !!input.siege && caps.has('siege_artillery') && agl < 2.2;
    mech.state.siege = siege;

    // Track peak vertical descent speed for Heavy Seismic Ground-Slam
    if (agl > 1.5) {
        mech.state.peakFallSpeed = Math.max(mech.state.peakFallSpeed || 0, -linVel[1]);
    } else {
        if (wasAirborne && caps.has('ground_slam') && (mech.state.peakFallSpeed || 0) > 9.5) {
            mech.state.slamEvent = {
                pos: [pos[0], groundY + 0.3, pos[2]],
                impulse: mass * mech.state.peakFallSpeed * 1.4,
                radius: Math.min(18, 7 + tel.massTons * 0.06),
            };
        }
        mech.state.peakFallSpeed = 0;
    }

    // ── 1. HYDRAULIC SIEGE STABILIZERS ────────────────────────────────────────
    const targetDeploy = siege ? 1 : 0;
    mech.state.stabilizerDeploy += (targetDeploy - mech.state.stabilizerDeploy) * Math.min(1, dt * 6);
    for (const st of compiled.groups.stabilizers) {
        visual.updateStabilizer(st.instanceId, mech.state.stabilizerDeploy);
    }
    if (siege && mech.state.stabilizerDeploy > 0.3) {
        // Locks artillery hull firmly to the ground against massive cannon recoil
        world.applyForce(chassis, [-linVel[0] * mass * 10, -Math.max(0, linVel[1]) * mass * 5, -linVel[2] * mass * 10], comW);
        world.applyTorque(chassis, [-angVel[0] * mass * 28, -angVel[1] * mass * 32, -angVel[2] * mass * 28]);
    }

    // ── 2. WHEELS (Decoupled Ackermann Steering + Box3D Wheel Joints) ─────────
    let wheelsOnGround = 0;
    if (mech.wheels.length > 0) {
        const steerIn = input.steer !== undefined ? input.steer : input.moveR;
        const speedDamp = 1 / (1 + Math.abs(fwdSpeed) * 0.036);
        const steerCmd = siege ? 0 : -steerIn * speedDamp;
        const maxSpeed = Math.max(18, tel.estMaxGroundSpeedMs * 1.25);
        const driveCmd = siege ? 0 : input.moveF * (input.boost ? 1.38 : 1.0);
        const braking = siege || (Math.abs(driveCmd) < 0.04 && Math.abs(fwdSpeed) > 0.35);

        for (const w of mech.wheels) {
            const ws = w.spec;
            // Lock rear counter-steer smoothly at high speed for rock-solid highway stability
            const rearScale = ws.steerRad < 0 ? Math.max(0, 1 - Math.abs(fwdSpeed) / 14) : 1;
            const targetSteer = clamp(steerCmd * ws.steerRad * rearScale, -0.72, 0.72);
            const steerTorque = Math.max(80000, mass * 18);
            // ALWAYS enable Box3D steering servo on EVERY wheel (0 rad on fixed axles prevents castering!)
            world.setJointTarget(w.joint, targetSteer, 13, 0.96, steerTorque, true);

            const targetOmega = braking ? 0 : -(driveCmd * maxSpeed) / Math.max(0.25, ws.radius);
            const driveTorque = ws.driven
                ? Math.max(6000, (ws.powerKW * 1000) / Math.max(3, Math.abs(targetOmega) + 5)) * (braking ? 1.8 : 3.4)
                : (braking ? mass * 0.5 : 0);
            world.setJointMotor(w.joint, targetOmega, driveTorque, ws.driven || braking);

            const wp = world.pose(w.body);
            if (wp[1] - ws.radius < groundY + 0.65) wheelsOnGround++;
            const invC = qConj(quat);
            const localInChassis = qRot(invC, [wp[0] - pos[0], wp[1] - pos[1], wp[2] - pos[2]]);
            const relToPart = [
                localInChassis[0] - w.inst.placedPos[0],
                localInChassis[1] - w.inst.placedPos[1],
                localInChassis[2] - w.inst.placedPos[2],
            ];
            const localWheelQ = qNorm(qMul(qMul(invC, [wp[3], wp[4], wp[5], wp[6]]), qConj(w.cylAlignQ)));
            visual.updateWheel(w.inst.instanceId, relToPart, localWheelQ);
        }

        if (wheelsOnGround >= 2) {
            // Active anti-roll stabilizer bar + hill-climb assist torque
            const uprightAxis = cross(up, [0, 1, 0]);
            const kRoll = mass * 18;
            world.applyTorque(chassis, [
                uprightAxis[0] * kRoll - angVel[0] * mass * 3.2,
                0,
                uprightAxis[2] * kRoll - angVel[2] * mass * 3.2,
            ]);
            if (!siege && Math.abs(driveCmd) > 0.05) {
                const assist = driveCmd * Math.min(weight * 0.65, tel.groundDriveKW * 210);
                world.applyForce(chassis, [fwdFlat[0] * assist, 0, fwdFlat[2] * assist], comW);
            }
        }
    }

    // ── 3. TRACKED BOGIES (Armored differential skid-steer) ───────────────────
    if (compiled.groups.tracks.length > 0 && agl < 1.6 && !siege) {
        const steerIn = input.steer !== undefined ? input.steer : input.moveR;
        const driveF = input.moveF * Math.min(weight * 0.92, tel.groundDriveKW * 280);
        const turnT = -steerIn * mass * 28;
        world.applyForce(chassis, [fwdFlat[0] * driveF - linVel[0] * mass * 1.5, 0, fwdFlat[2] * driveF - linVel[2] * mass * 1.5], comW);
        world.applyTorque(chassis, [0, turnT - angVel[1] * mass * 5.5, 0]);
    }

    // ── 4. LEGGED WALKERS (Biped, Reverse-Joint Jet-Skate & Quad Omni-Strafe) ─
    let legsGrounded = 0;
    let jetSkating = false;
    const wantsAir = input.up > 0.1 || (input.flightMode === 'cruise' && caps.has('vtol')) || agl > 2.6;
    if (compiled.groups.legs.length > 0) {
        const legCount = compiled.groups.legs.length;
        const isQuad = legCount >= 4;
        const stanceH = compiled.groups.legs.reduce((s, l) => s + l.spec.stats.legSpec.standHeight, 0) / legCount;
        const crouchOff = input.up < -0.1 ? -stanceH * 0.24 : 0;

        // Jet-Skate mode: walkers with forward thrusters glide at high speed on streets when holding Shift!
        jetSkating = !wantsAir && !siege && !!input.boost && caps.has('jet_skate') && mech.state.energy > 0.06 && (Math.abs(input.moveF) > 0.1 || Math.abs(input.moveR) > 0.1);
        const walkSpeed = jetSkating
            ? Math.max(36, tel.estMaxGroundSpeedMs * 2.15)
            : Math.max(9, Math.min(28, tel.estMaxGroundSpeedMs * (input.boost ? 1.38 : 1.0)));

        const strideFreq = jetSkating ? 0.25 : clamp(flatSpeed * 0.34, 0, 3.0);
        mech.state.gaitPhase += dt * strideFreq * Math.PI * 2;

        let avgFootGround = 0, hitCount = 0;
        for (let i = 0; i < legCount; i++) {
            const leg = compiled.groups.legs[i];
            const ls = leg.spec.stats.legSpec;
            const hipW = qRot(quat, leg.placedPos);
            const hit = world.raycast([pos[0] + hipW[0], pos[1] + hipW[1] + 0.6, pos[2] + hipW[2]], [0, -1, 0], ls.standHeight + 1.8, mech.envLayerMask);
            if (hit && !wantsAir) {
                legsGrounded++;
                avgFootGround += hit.point[1];
                hitCount++;
            }

            const phase = mech.state.gaitPhase + (i % 2 === 1 ? Math.PI : 0) + (Math.floor(i / 2) * Math.PI * 0.5);
            const swingAmp = jetSkating ? 0.12 : clamp(flatSpeed / 12, 0, 1);
            const airTuck = clamp((agl - 1.2) / 3.0, 0, 1);

            if (ls.kind === 'biped') {
                const strideZ = jetSkating
                    ? (i % 2 === 0 ? -0.45 : 0.45) * ls.thighLen
                    : Math.sin(phase) * (ls.thighLen * 0.44) * swingAmp * (1 - airTuck);
                const liftY = Math.max(0, Math.cos(phase)) * (ls.shinLen * 0.25) * swingAmp * (1 - airTuck);
                const nomY = -(ls.thighLen + ls.shinLen) * (jetSkating ? 0.78 : (0.87 - airTuck * 0.16)) + liftY - crouchOff * 0.6;
                const nomZ = strideZ + airTuck * 0.45;
                const ik = solveBipedIK(ls.thighLen, ls.shinLen, nomY, nomZ, ls.reverseJoint);
                visual.updateLegIK(leg.instanceId, ik.hip, ik.knee, ik.ankle, 0);
            } else {
                const yawSwing = Math.sin(phase) * 0.34 * swingAmp * (1 - airTuck);
                const lift = Math.max(0, Math.cos(phase)) * 0.42 * swingAmp * (1 - airTuck);
                visual.updateLegIK(leg.instanceId, 0.28 + lift - airTuck * 0.65, -0.38 - lift * 0.8 + airTuck * 0.5, 0, yawSwing);
            }
        }

        if (hitCount > 0 && !wantsAir) {
            avgFootGround /= hitCount;
            // Subtle heavyweight stride bob on bipeds; zero bob on quad/omni platforms
            const stepBob = (!isQuad && !jetSkating && flatSpeed > 1.5) ? Math.abs(Math.sin(mech.state.gaitPhase)) * 0.16 : 0;
            const yErr = (avgFootGround + crouchOff + stepBob) - pos[1];
            const fy = clamp(weight + yErr * mass * 28 - linVel[1] * mass * 9.0, 0, weight * 3.6);
            const desiredVx = (fwdFlat[0] * input.moveF + rightFlat[0] * input.moveR) * walkSpeed;
            const desiredVz = (fwdFlat[2] * input.moveF + rightFlat[2] * input.moveR) * walkSpeed;
            const resp = jetSkating ? 3.2 : (isQuad ? 5.2 : 4.4);
            const fx = siege ? -linVel[0] * mass * 8 : (desiredVx - linVel[0]) * mass * resp;
            const fz = siege ? -linVel[2] * mass * 8 : (desiredVz - linVel[2]) * mass * resp;
            world.applyForce(chassis, [fx, fy, fz], comW);
            if (jetSkating) {
                mech.state.energy = Math.max(0, mech.state.energy - dt * 0.16);
                mech.state.heat = Math.min(1.2, mech.state.heat + dt * 0.08);
            }
        }
    }

    // ── 5. GROUND-EFFECT REPULSOR HOVER SKIRTS (Wraith Repulsor Tank) ─────────
    let hoverGrounded = false;
    if (compiled.groups.hovers.length > 0 && !siege) {
        const avgHoverH = compiled.groups.hovers.reduce((s, h) => s + (h.spec.stats.thruster.hoverHeight || 1.6), 0) / compiled.groups.hovers.length;
        const totalHoverN = compiled.groups.hovers.reduce((s, h) => s + h.spec.stats.thruster.thrustN, 0);
        if (agl < avgHoverH * 3.2) {
            hoverGrounded = true;
            const targetAlt = avgHoverH + (input.up > 0 ? 1.1 : input.up < 0 ? -0.65 : 0);
            const err = targetAlt - agl;
            const lift = clamp(weight + err * mass * 22 - linVel[1] * mass * 8.5, 0, totalHoverN * 1.8);
            const maxHoverSpd = Math.max(36, tel.estMaxGroundSpeedMs * (input.boost ? 1.42 : 1.0));
            const desVx = (fwdFlat[0] * input.moveF + rightFlat[0] * input.moveR) * maxHoverSpd;
            const desVz = (fwdFlat[2] * input.moveF + rightFlat[2] * input.moveR) * maxHoverSpd;
            world.applyForce(chassis, [(desVx - linVel[0]) * mass * 2.8, lift, (desVz - linVel[2]) * mass * 2.8], comW);
            if (input.boost) {
                mech.state.energy = Math.max(0, mech.state.energy - dt * 0.12);
                mech.state.heat = Math.min(1.2, mech.state.heat + dt * 0.06);
            }
        }
    }

    // ── 6. FLIGHT PROPULSION (VTOL Hover, Interceptor Cruise, Jump-Jets & Dash) ─
    const isAirborne = agl > 0.85 && wheelsOnGround === 0 && legsGrounded === 0 && !hoverGrounded;
    const canHover = caps.has('vtol');
    const hasJets = compiled.groups.thrusters.length > 0;
    let thrustFrac = jetSkating ? 0.85 : (hoverGrounded ? 0.35 + clamp(flatSpeed / 40, 0, 0.5) : 0);
    let boostActive = jetSkating;

    const airFwd = (isAirborne && Number.isFinite(input.aimYaw))
        ? [-Math.sin(input.aimYaw), 0, -Math.cos(input.aimYaw)]
        : fwdFlat;
    const airRight = (isAirborne && Number.isFinite(input.aimYaw))
        ? [Math.cos(input.aimYaw), 0, -Math.sin(input.aimYaw)]
        : rightFlat;

    // Quick-Boost Lateral/Forward Air-Dash ([Q])
    if (mech.state.dashCooldown > 0) mech.state.dashCooldown = Math.max(0, mech.state.dashCooldown - dt);
    if (input.dash && hasJets && !siege && mech.state.dashCooldown <= 0 && mech.state.energy >= 0.18) {
        const dF = Math.abs(input.moveF) + Math.abs(input.moveR) > 0.1 ? input.moveF : 1.0;
        const dR = input.moveR || 0;
        const dl = Math.hypot(dF, dR) || 1;
        const dashDir = [(airFwd[0] * dF + airRight[0] * dR) / dl, isAirborne ? 0.08 : 0.18, (airFwd[2] * dF + airRight[2] * dR) / dl];
        const dashDv = clamp(16 + (tel.forwardThrustN / mass) * 0.45, 14, 42);
        world.applyImpulse(chassis, [dashDir[0] * mass * dashDv, dashDir[1] * mass * dashDv, dashDir[2] * mass * dashDv], comW);
        mech.state.energy = Math.max(0, mech.state.energy - 0.22);
        mech.state.heat = Math.min(1.2, mech.state.heat + 0.14);
        mech.state.dashCooldown = 0.85;
        thrustFrac = 1.4;
        boostActive = true;
    }

    if (hasJets && !siege) {
        const cruiseMode = input.flightMode === 'cruise' && canHover;
        const climbInput = input.up;
        const wantLift = climbInput > 0.05 || (canHover && (isAirborne || cruiseMode));
        const wantBoost = !!input.boost && mech.state.fuel > 0.02 && mech.state.energy > 0.04;

        if (wantLift || (wantBoost && !jetSkating && !hoverGrounded)) {
            const boostMult = wantBoost ? 1.55 : 1.0;
            boostActive = boostActive || wantBoost;

            let liftForce = 0;
            if (canHover) {
                const targetVy = climbInput > 0.05
                    ? climbInput * (wantBoost ? 36 : 22)
                    : climbInput < -0.05
                        ? climbInput * 18
                        : (cruiseMode ? Math.sin(input.aimPitch || 0) * Math.max(12, fwdSpeed) * 0.95 : 0);
                const neededY = weight + (targetVy - linVel[1]) * mass * 4.2;
                const availY = Math.max(tel.hoverThrustN, tel.maxLiftThrustN) * boostMult;
                liftForce = clamp(neededY, 0, availY);
            } else if (climbInput > 0.05 || (wantBoost && isAirborne)) {
                liftForce = tel.maxLiftThrustN * boostMult * (climbInput > 0.05 ? 1.05 : 0.7);
            }

            const availHoriz = Math.max(tel.forwardThrustN, tel.hoverThrustN * 0.85) * boostMult;
            const maxAirSpd = Math.max(32, tel.estMaxAirspeedMs * (cruiseMode ? 1.25 : 0.95) * (wantBoost ? 1.28 : 1.0));
            let fx = 0, fz = 0;
            if (isAirborne || canHover) {
                const desF = cruiseMode
                    ? Math.max(0.45, input.moveF + 0.55) * maxAirSpd
                    : input.moveF * maxAirSpd * 0.88;
                const desR = input.moveR * maxAirSpd * (cruiseMode ? 0.42 : 0.72);
                const desVx = airFwd[0] * desF + airRight[0] * desR;
                const desVz = airFwd[2] * desF + airRight[2] * desR;
                fx = clamp((desVx - linVel[0]) * mass * 4.2, -availHoriz, availHoriz);
                fz = clamp((desVz - linVel[2]) * mass * 4.2, -availHoriz, availHoriz);
            } else if (wantBoost && input.moveF !== 0) {
                const dash = input.moveF * availHoriz * 0.85;
                fx = fwdFlat[0] * dash; fz = fwdFlat[2] * dash;
            }

            world.applyForce(chassis, [fx, liftForce, fz], comW);
            const totalApplied = Math.hypot(fx, liftForce, fz);
            thrustFrac = Math.max(thrustFrac, clamp(totalApplied / Math.max(1, tel.maxLiftThrustN + tel.forwardThrustN * 0.5), 0, 1.4));

            if (wantBoost || (!canHover && liftForce > 0)) {
                mech.state.fuel = Math.max(0, mech.state.fuel - dt * (wantBoost ? 0.12 : 0.08));
                mech.state.energy = Math.max(0, mech.state.energy - dt * (wantBoost ? 0.10 : 0.04));
                mech.state.heat = Math.min(1.2, mech.state.heat + dt * (wantBoost ? 0.12 : 0.06));
            }
        }
    }

    // Regenerate propellant & reactor capacitor reserve
    if (!boostActive && (agl < 1.5 || thrustFrac < 0.35)) {
        mech.state.fuel = Math.min(1, mech.state.fuel + dt * 0.22);
    }
    const rechargeRate = (tel.netPowerMW || 12) / Math.max(20, tel.energyMJ || 40) * (siege ? 1.35 : 1.0);
    if (!boostActive) mech.state.energy = Math.min(1, mech.state.energy + dt * rechargeRate);

    // ── 7. AERODYNAMIC WING LIFT & DRAG ───────────────────────────────────────
    if (tel.wingAreaM2 > 0.2 && speed > 4 && !hoverGrounded) {
        const qDyn = 0.5 * 1.225 * speed * speed;
        const speedDir = [linVel[0] / speed, linVel[1] / speed, linVel[2] / speed];
        const aoa = clamp(-dot(speedDir, up), -0.45, 0.45);
        const liftMag = clamp(qDyn * tel.wingAreaM2 * (0.30 + aoa * 3.2), -weight * 1.6, weight * 2.5);
        const dragMag = qDyn * tel.dragArea * 0.22;
        world.applyForce(chassis, [
            up[0] * liftMag - speedDir[0] * dragMag,
            up[1] * liftMag - speedDir[1] * dragMag,
            up[2] * liftMag - speedDir[2] * dragMag,
        ], comW);
    } else if (speed > 2) {
        const drag = 0.5 * 1.225 * speed * Math.max(1.0, tel.dragArea) * 0.28;
        // Ground-effect hover strakes add subtle aero stability downforce at high speed
        const downforce = hoverGrounded && tel.wingAreaM2 > 0.2 ? -Math.min(weight * 0.25, 0.5 * 1.225 * speed * speed * tel.wingAreaM2 * 0.14) : 0;
        world.applyForce(chassis, [-linVel[0] * drag, -linVel[1] * drag * 0.5 + downforce, -linVel[2] * drag], comW);
    }

    // ── 8. GYRO ATTITUDE & HEADING CONTROL (Inertia-Aware!) ───────────────────
    const isWheeled = mech.wheels.length >= 2 && agl < 1.5 && wheelsOnGround >= 2;
    const isTracked = compiled.groups.tracks.length >= 2 && agl < 1.6;
    if (!isWheeled && !isTracked && !siege) {
        const isQuad = caps.has('quad_omni') && legsGrounded >= 2;
        const bankMax = isAirborne ? (input.flightMode === 'cruise' ? 0.62 : 0.28) : (hoverGrounded ? 0.16 : isQuad ? 0.025 : 0.07);
        const pitchMax = isAirborne ? (input.flightMode === 'cruise' ? 0.42 : 0.22) : (hoverGrounded ? 0.10 : isQuad ? 0.02 : 0.06);
        const desiredPitch = isAirborne && input.flightMode === 'cruise'
            ? clamp(input.aimPitch || 0, -0.58, 0.58)
            : clamp(-input.moveF * pitchMax, -pitchMax, pitchMax);
        const desiredRoll = clamp(-input.moveR * bankMax, -bankMax, bankMax);

        const curYaw = Math.atan2(-fwd[0], -fwd[2]);
        let yawErr = 0;
        if (Number.isFinite(input.aimYaw)) {
            yawErr = input.aimYaw - curYaw;
            while (yawErr > Math.PI) yawErr -= Math.PI * 2;
            while (yawErr < -Math.PI) yawErr += Math.PI * 2;
        }
        const desUp = [
            fwdFlat[0] * Math.sin(-desiredPitch) + rightFlat[0] * Math.sin(-desiredRoll),
            Math.cos(desiredPitch) * Math.cos(desiredRoll),
            fwdFlat[2] * Math.sin(-desiredPitch) + rightFlat[2] * Math.sin(-desiredRoll),
        ];
        const upErr = cross(up, desUp);
        const authority = Math.max(mass * 24, tel.gyroTorqueNm * 0.55) * clamp(agility * 0.75, 0.7, 2.4);
        const yawKp = Math.min(authority, mass * (isAirborne ? 18 : 22) * clamp(agility * 0.8, 0.7, 2.0));
        const tiltKp = Math.min(authority * 1.5, mass * 34);
        const damp = Math.min(authority * 0.35, mass * 9.0);
        world.applyTorque(chassis, [
            upErr[0] * tiltKp - angVel[0] * damp,
            clamp(yawErr * yawKp, -authority, authority) - angVel[1] * damp,
            upErr[2] * tiltKp - angVel[2] * damp,
        ]);
    }

    // ── 9. ANIMATE VTOL ROTORS & TELEMETRY STATE ──────────────────────────────
    mech.state.rotorSpin += dt * (14 + thrustFrac * 38);
    const vtolTilt = input.flightMode === 'cruise'
        ? clamp(0.65 + input.moveF * 0.45, 0.25, 1.15)
        : clamp(input.moveF * 0.72, -0.4, 0.95);
    for (const th of compiled.groups.thrusters) {
        if (th.type === 'vtol_lift_fan') {
            const maxT = th.spec.stats.thruster.tiltRad || 1.05;
            visual.updateVtol(th.instanceId, mech.state.rotorSpin, clamp(vtolTilt, -maxT * 0.5, maxT));
        }
    }

    mech.state.thrustFrac = thrustFrac;
    mech.state.boostActive = boostActive;
    mech.state.jetSkating = jetSkating;
    mech.state.grounded = wheelsOnGround > 0 || legsGrounded > 0 || hoverGrounded || agl < 0.7;
    mech.state.flightState = siege
        ? 'SIEGE LOCK (+35% ROF)'
        : jetSkating
            ? 'JET-SKATE'
            : isAirborne
                ? (input.flightMode === 'cruise' ? 'INTERCEPTOR CRUISE' : 'VTOL HOVER')
                : hoverGrounded
                    ? 'REPULSOR SKIM'
                    : (mech.wheels.length >= 2 ? 'WHEELED DRIVE' : compiled.groups.legs.length >= 4 ? 'OMNI-STRIDE' : compiled.groups.legs.length >= 2 ? 'STRIDE' : 'GROUND');

    const coolRate = Math.max(0.08, (tel.coolingMW / Math.max(10, tel.massTons + 18)) * 0.14) * (siege ? 1.35 : 1.0);
    mech.state.heat = Math.max(0, mech.state.heat - dt * coolRate);
    visual.setHeat(mech.state.heat);
}
