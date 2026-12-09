// Unified 6-DOF crew walker, Zero-G EVA thruster, Orbital Helm chase, and Free Drone controller.
// Operates in ship-local space when walking inside Arkship (adapting dynamically to any
// GravityZone direction — including inverted dorsal -Y and 0g Hangar EVA!) and emits
// co-moving f64 camera origin + quaternion for scene.setCamera().

function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}
function cross3(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

function quatRotateVec(q, v) {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const tx = 2 * (qy * v[2] - qz * v[1]);
    const ty = 2 * (qz * v[0] - qx * v[2]);
    const tz = 2 * (qx * v[1] - qy * v[0]);
    return [
        v[0] + qw * tx + (qy * tz - qz * ty),
        v[1] + qw * ty + (qz * tx - qx * tz),
        v[2] + qw * tz + (qx * ty - qy * tx),
    ];
}

function quatMul(a, b) {
    return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
}

function quatFromBasis(right, up, back) {
    // Columns: right (X), up (Y), back (+Z = -forward)
    const m00 = right[0], m01 = up[0], m02 = back[0];
    const m10 = right[1], m11 = up[1], m12 = back[1];
    const m20 = right[2], m21 = up[2], m22 = back[2];
    const tr = m00 + m11 + m22;
    let qx, qy, qz, qw;
    if (tr > 0) {
        const s = Math.max(1e-8, Math.sqrt(Math.max(1e-12, tr + 1.0)) * 2);
        qw = 0.25 * s; qx = (m21 - m12) / s; qy = (m02 - m20) / s; qz = (m10 - m01) / s;
    } else if (m00 > m11 && m00 > m22) {
        const s = Math.max(1e-8, Math.sqrt(Math.max(1e-12, 1.0 + m00 - m11 - m22)) * 2);
        qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s;
    } else if (m11 > m22) {
        const s = Math.max(1e-8, Math.sqrt(Math.max(1e-12, 1.0 + m11 - m00 - m22)) * 2);
        qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s;
    } else {
        const s = Math.max(1e-8, Math.sqrt(Math.max(1e-12, 1.0 + m22 - m00 - m11)) * 2);
        qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s;
    }
    const l = Math.hypot(qx, qy, qz, qw) || 1;
    return [qx / l, qy / l, qz / l, qw / l];
}

export function createArkshipController(canvas, ship, physics) {
    const keys = new Set();
    let dragging = false;
    let lastX = 0, lastY = 0;

    let stationId = 'bridge';
    let mode = 'walk'; // 'walk' | 'helm' | 'drone'
    let posLocal = [0, 210.4, -2851.5];
    let velLocal = [0, 0, 0];
    let upLocal = [0, 1, 0];
    let yaw = Math.PI;
    let pitch = -0.07;
    let grounded = false;
    let helmDist = 5600;
    let dronePos = [220, 280, -3350];
    let droneSpeed = 120;

    function setStation(id) {
        const st = ship.stations[id];
        if (!st) return false;
        stationId = id;
        mode = st.mode;
        yaw = st.yaw;
        pitch = st.pitch;
        velLocal = [0, 0, 0];
        if (mode === 'walk') {
            posLocal = [st.pos[0], st.pos[1], st.pos[2]];
            const g = physics.shipWorld.sampleGravity(posLocal);
            const gMag = Math.hypot(g[0], g[1], g[2]);
            upLocal = gMag > 0.5 ? [-g[0] / gMag, -g[1] / gMag, -g[2] / gMag] : [0, 1, 0];
            grounded = false;
        } else if (mode === 'helm') {
            helmDist = st.dist || 5600;
        } else if (mode === 'drone') {
            dronePos = [st.pos[0], st.pos[1], st.pos[2]];
            droneSpeed = 180;
        }
        return true;
    }

    canvas.addEventListener('mousedown', (e) => {
        if (e.button === 0) { dragging = true; lastX = e.clientX; lastY = e.clientY; }
    });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        yaw -= dx * 0.0042;
        pitch = Math.max(-1.42, Math.min(1.42, pitch - dy * 0.0042));
    });
    canvas.addEventListener('wheel', (e) => {
        const dir = e.deltaY > 0 ? 1.15 : 1 / 1.15;
        if (mode === 'helm') helmDist = Math.max(450, Math.min(22000, helmDist * dir));
        else if (mode === 'drone') droneSpeed = Math.max(4, Math.min(25000, droneSpeed * (1 / dir)));
    });
    window.addEventListener('keydown', (e) => keys.add(e.code));
    window.addEventListener('keyup', (e) => keys.delete(e.code));

    function lookBasis(upVec, yawRad, pitchRad) {
        // Choose a stable horizontal reference tangent orthogonal to upVec.
        const ref = Math.abs(upVec[2]) < 0.9 ? [0, 0, -1] : [1, 0, 0];
        const rx0 = norm3(cross3(ref, upVec));
        const rz0 = norm3(cross3(upVec, rx0));
        const cy = Math.cos(yawRad), sy = Math.sin(yawRad);
        const horizFwd = [
            rz0[0] * cy + rx0[0] * sy,
            rz0[1] * cy + rx0[1] * sy,
            rz0[2] * cy + rx0[2] * sy,
        ];
        const right = norm3(cross3(horizFwd, upVec));
        const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
        const fwd = norm3([
            horizFwd[0] * cp + upVec[0] * sp,
            horizFwd[1] * cp + upVec[1] * sp,
            horizFwd[2] * cp + upVec[2] * sp,
        ]);
        const camUp = norm3(cross3(right, fwd));
        return { fwd, right, camUp, horizFwd };
    }

    function step(dt, overrideMove = null) {
        const kFwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const kStrafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        const kVert = (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') || keys.has('ControlLeft') ? 1 : 0);
        const kRoll = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
        const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

        const moveFwd = overrideMove ? overrideMove.fwd : kFwd;
        const moveStrafe = overrideMove ? overrideMove.strafe : kStrafe;
        const moveVert = overrideMove ? overrideMove.vert : kVert;

        let angCmdLocal = null;

        if (mode === 'walk') {
            const g = physics.shipWorld.sampleGravity(posLocal);
            const gMag = Math.hypot(g[0], g[1], g[2]);

            if (gMag >= 0.8) {
                // Smoothly align local up to oppose gravity (handles Inverted Dorsal & Spin Ring!).
                const targetUp = [-g[0] / gMag, -g[1] / gMag, -g[2] / gMag];
                const blend = Math.min(1, dt * 8.0);
                upLocal = norm3([
                    upLocal[0] + (targetUp[0] - upLocal[0]) * blend,
                    upLocal[1] + (targetUp[1] - upLocal[1]) * blend,
                    upLocal[2] + (targetUp[2] - upLocal[2]) * blend,
                ]);
                const { horizFwd, right } = lookBasis(upLocal, yaw, pitch);
                const walkSpeed = sprint ? 11.0 : 5.2;
                const wish = [
                    horizFwd[0] * moveFwd + right[0] * moveStrafe,
                    horizFwd[1] * moveFwd + right[1] * moveStrafe,
                    horizFwd[2] * moveFwd + right[2] * moveStrafe,
                ];
                const wl = Math.hypot(wish[0], wish[1], wish[2]);
                if (wl > 1) { wish[0] /= wl; wish[1] /= wl; wish[2] /= wl; }

                const vUp = dot3(velLocal, upLocal);
                let nextVUp = vUp - gMag * dt;
                if (grounded && moveVert > 0) {
                    nextVUp = 4.9;
                    grounded = false;
                }
                velLocal = [
                    wish[0] * walkSpeed + upLocal[0] * nextVUp,
                    wish[1] * walkSpeed + upLocal[1] * nextVUp,
                    wish[2] * walkSpeed + upLocal[2] * nextVUp,
                ];
            } else {
                // Zero-G Hangar EVA thrusters!
                const { fwd, right, camUp } = lookBasis(upLocal, yaw, pitch);
                const evaAccel = sprint ? 16.0 : 7.5;
                const drag = Math.exp(-2.8 * dt);
                velLocal = [
                    velLocal[0] * drag + (fwd[0] * moveFwd + right[0] * moveStrafe + camUp[0] * moveVert) * evaAccel * dt,
                    velLocal[1] * drag + (fwd[1] * moveFwd + right[1] * moveStrafe + camUp[1] * moveVert) * evaAccel * dt,
                    velLocal[2] * drag + (fwd[2] * moveFwd + right[2] * moveStrafe + camUp[2] * moveVert) * evaAccel * dt,
                ];
                grounded = false;
            }

            const cap = {
                a: [upLocal[0] * 0.36, upLocal[1] * 0.36, upLocal[2] * 0.36],
                b: [upLocal[0] * 1.44, upLocal[1] * 1.44, upLocal[2] * 1.44],
                radius: 0.34,
            };
            const tr = [velLocal[0] * dt, velLocal[1] * dt, velLocal[2] * dt];
            const res = physics.shipWorld.moveCapsule(posLocal, cap, tr, velLocal, 1);
            posLocal = [res.position[0], res.position[1], res.position[2]];
            velLocal = [res.velocity[0], res.velocity[1], res.velocity[2]];
            grounded = gMag >= 0.8 && res.planes.some((pl) => dot3(pl.normal, upLocal) > 0.65);
        } else if (mode === 'helm') {
            // Helm commands 6-DOF ship attitude thrusters (pitch/yaw/roll) on the 8.4 km vessel!
            if (kFwd || kStrafe || kRoll) {
                angCmdLocal = [-kFwd * 0.14, -kStrafe * 0.14, -kRoll * 0.18];
            }
        } else if (mode === 'drone') {
            const { fwd, right, camUp } = lookBasis([0, 1, 0], yaw, pitch);
            const spd = droneSpeed * (sprint ? 5.0 : 1.0);
            dronePos[0] += (fwd[0] * moveFwd + right[0] * moveStrafe + camUp[0] * moveVert) * spd * dt;
            dronePos[1] += (fwd[1] * moveFwd + right[1] * moveStrafe + camUp[1] * moveVert) * spd * dt;
            dronePos[2] += (fwd[2] * moveFwd + right[2] * moveStrafe + camUp[2] * moveVert) * spd * dt;
        }

        return angCmdLocal;
    }

    function cameraPose(shipQuat) {
        if (mode === 'walk') {
            const { fwd, right, camUp } = lookBasis(upLocal, yaw, pitch);
            const eyeLocal = [
                posLocal[0] + upLocal[0] * 1.66,
                posLocal[1] + upLocal[1] * 1.66,
                posLocal[2] + upLocal[2] * 1.66,
            ];
            const camOriginD = quatRotateVec(shipQuat, eyeLocal);
            const qLocal = quatFromBasis(right, camUp, [-fwd[0], -fwd[1], -fwd[2]]);
            const camQuat = quatMul(shipQuat, qLocal);
            const fwdWorld = quatRotateVec(shipQuat, fwd);
            const upWorld = quatRotateVec(shipQuat, camUp);
            return { camOriginD, camQuat, fwdWorld, upWorld, eyeLocal, fwdLocal: fwd };
        }
        if (mode === 'helm') {
            // Exterior orbital chase framing the entire 8.4 km ship + planet horizon.
            const cp = Math.cos(pitch), sp = Math.sin(pitch);
            const cy = Math.cos(yaw), sy = Math.sin(yaw);
            const offset = [
                Math.sin(yaw) * cp * helmDist,
                sp * helmDist,
                Math.cos(yaw) * cp * helmDist,
            ];
            const target = [0, 40, 200];
            const camOriginD = [target[0] + offset[0], target[1] + offset[1], target[2] + offset[2]];
            const fwdWorld = norm3([target[0] - camOriginD[0], target[1] - camOriginD[1], target[2] - camOriginD[2]]);
            const rightWorld = norm3(cross3(fwdWorld, [0, 1, 0]));
            const upWorld = norm3(cross3(rightWorld, fwdWorld));
            const camQuat = quatFromBasis(rightWorld, upWorld, [-fwdWorld[0], -fwdWorld[1], -fwdWorld[2]]);
            return { camOriginD, camQuat, fwdWorld, upWorld, eyeLocal: posLocal, fwdLocal: [0, 0, -1] };
        }
        // Free Drone (co-moving world space)
        const { fwd, right, camUp } = lookBasis([0, 1, 0], yaw, pitch);
        const camQuat = quatFromBasis(right, camUp, [-fwd[0], -fwd[1], -fwd[2]]);
        return {
            camOriginD: [dronePos[0], dronePos[1], dronePos[2]],
            camQuat,
            fwdWorld: fwd,
            upWorld: camUp,
            eyeLocal: posLocal,
            fwdLocal: fwd,
        };
    }

    setStation('bridge');

    return {
        setStation,
        step,
        cameraPose,
        getStation: () => stationId,
        getMode: () => mode,
        getLocalPos: () => posLocal,
        getLocalUp: () => upLocal,
        isGrounded: () => grounded,
        setLook(y, p) { yaw = y; pitch = p; },
    };
}
