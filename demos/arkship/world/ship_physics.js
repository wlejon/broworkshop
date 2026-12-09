// Multi-frame 6-DOF physics for Arkship Hyperion:
// - spaceFrame (co-moving inertial orbital origin) & shipFrame (6-DOF ship attitude + burn accel)
// - shipWorld bound to shipFrame with clamped non-inertial coupling (0.000 ms sleeping in orbit)
// - 4 spatial GravityZones: Ventral 1g, Inverted Dorsal -1g, Centrifuge Spin Ring, Zero-G Hangar
// - spaceWorld receiving pods transferred out the open hangar bay via shipWorld.transferBody()

function quatRotateVec(q, v) {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    return [
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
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

function quatNorm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function createShipPhysics(scene, ship) {
    const spaceFrame = bro.dynamics.createFrame({ position: [0, 0, 0], rotation: [0, 0, 0, 1] });
    const shipFrame = bro.dynamics.createFrame({ parent: spaceFrame, position: [0, 0, 0], rotation: [0, 0, 0, 1] });

    const shipWorld = bro.dynamics.createWorld({ gravity: [0, 0, 0] });
    shipWorld.setFrame(shipFrame, {
        linearScale: 1.0,
        angularScale: 1.0,
        coriolisScale: 1.0,
        maxLinearAcc: 30.0,
        maxAngularAcc: 2.5,
        wakeAccThreshold: 0.25,
    });

    const spaceWorld = bro.dynamics.createWorld({ gravity: [0, 0, 0] });
    spaceWorld.setFrame(spaceFrame);

    // 4 spatial GravityZones inside the 8.4 km hull:
    const zones = {
        deck: shipWorld.addGravityZone({
            kind: 'directional', bounds: 'box',
            center: [0, 40, -100], half: [780, 240, 3200],
            gravity: [0, -9.81, 0], priority: 1,
        }),
        inverted: shipWorld.addGravityZone({
            kind: 'directional', bounds: 'box',
            center: [0, 310, -1000], half: [320, 55, 900],
            gravity: [0, 9.81, 0], priority: 2,
        }),
        spin: shipWorld.addGravityZone({
            kind: 'spin', bounds: 'cylinder',
            center: [0, 0, 1900], radius: 920, halfHeight: 165,
            axis: [0, 0, 1], omega: 0.107, priority: 2,
        }),
        hangarZeroG: shipWorld.addGravityZone({
            kind: 'zero', bounds: 'box',
            center: [30, 25, 2550], half: [102, 55, 165],
            priority: 3,
        }),
    };

    // Register all static ship decks, consoles, railings, and city towers in O(log N) BVH.
    const staticTable = shipWorld.addInstanceTable({
        shape: 'box',
        data: ship.colliders,
        friction: 0.72,
        restitution: 0.05,
        layers: 1,
    });

    // Dynamic human-scale props inside shipWorld:
    //   - Bridge crates & console canisters (y = 210.0)
    //   - Promenade plaza crates (y = 0.0)
    //   - Inverted Dorsal ceiling crates (resting upside-down at y = 320.0!)
    //   - Zero-G Hangar floating cargo pods (ready for transferBody ejection!)
    const shipBodies = [];
    const deckBodies = [];
    const hangarPods = [];
    const bodyScales = [];
    const bodyColors = [];

    const addDynBox = (pos, half, mass, col, isHangarPod = false) => {
        const id = shipWorld.addBox({
            position: pos,
            half,
            mass,
            friction: isHangarPod ? 0.3 : 0.48,
            restitution: 0.08,
            linearDamping: isHangarPod ? 0.02 : 0.04,
            angularDamping: 0.08,
            layers: 2,
        });
        shipBodies.push(id);
        if (isHangarPod) hangarPods.push(id);
        else deckBodies.push(id);
        bodyScales.push(half[0] * 2, half[1] * 2, half[2] * 2);
        bodyColors.push(col[0], col[1], col[2], 1.0);
        return id;
    };

    // Bridge console canisters & deck cargo crates (right in view from Bridge spawn!)
    addDynBox([-4.2, 210.35, -2844.8], [0.35, 0.35, 0.35], 12, [0.92, 0.56, 0.16]);
    addDynBox([-3.2, 210.28, -2845.4], [0.28, 0.28, 0.28], 8,  [0.24, 0.68, 0.92]);
    addDynBox([4.4,  210.35, -2844.5], [0.35, 0.35, 0.35], 12, [0.88, 0.32, 0.24]);
    addDynBox([5.4,  210.25, -2845.2], [0.25, 0.25, 0.25], 6,  [0.78, 0.80, 0.84]);
    addDynBox([-1.4, 211.52, -2847.0], [0.16, 0.18, 0.16], 2.5,[0.96, 0.72, 0.24]); // holo-table canister
    addDynBox([1.2,  211.52, -2846.8], [0.14, 0.16, 0.14], 2.0,[0.32, 0.82, 0.96]); // holo-table canister
    addDynBox([0.0,  210.38, -2849.2], [0.38, 0.38, 0.38], 14, [0.85, 0.45, 0.18]);

    // Promenade Plaza crates (y = 0.0)
    for (let i = 0; i < 8; i++) {
        const px = -7.0 + i * 2.0;
        const pz = -1012.0 + (i % 2) * 3.2;
        addDynBox([px, 0.45, pz], [0.42, 0.42, 0.42], 22, i % 2 === 0 ? [0.90, 0.55, 0.18] : [0.28, 0.64, 0.88]);
    }

    // Inverted Dorsal Skywalk crates resting upside-down against the y = +320.0 m ceiling!
    const invertedBodies = [];
    for (let i = 0; i < 5; i++) {
        const id = addDynBox([-4.0 + i * 2.0, 319.55, -1008.0], [0.42, 0.42, 0.42], 18, [0.32, 0.82, 0.96]);
        invertedBodies.push(id);
    }

    // Zero-G Hangar Bay floating cargo pods (inside x > -72 zero-G zone)
    for (let i = 0; i < 6; i++) {
        const hx = -28 + i * 16;
        const hy = -6 + (i % 3) * 5.5;
        const hz = 2530 + (i % 2) * 34;
        addDynBox([hx, hy, hz], [1.4, 1.1, 2.2], 180, i % 2 === 0 ? [0.95, 0.62, 0.16] : [0.32, 0.72, 0.95], true);
    }

    // Settle resting deck & inverted props completely asleep before frame 1!
    for (let s = 0; s < 120; s++) shipWorld.step(1 / 60, 4);

    const dynPropsNode = scene.createInstancedMesh({
        name: 'arkship_dyn_props',
        mesh: bro.mesh.Mesh.box(0.5, 0.5, 0.5),
        capacity: 64,
        instances: new Float32Array(0),
        castsShadow: true,
        receivesShadow: true,
        roughness: 0.42,
        metallic: 0.35,
    });
    ship.shipRoot.addChild(dynPropsNode);

    let scalesF32 = new Float32Array(bodyScales);
    let colorsF32 = new Float32Array(bodyColors);
    let dynDirty = true;

    const syncDynNode = () => {
        if (!shipBodies.length) {
            dynPropsNode.setInstanceCount(0);
            return;
        }
        shipWorld.syncInstances(shipBodies, dynPropsNode, { scales: scalesF32, colors: colorsF32 });
        dynDirty = false;
    };
    syncDynNode();

    // Ejected pods living in spaceWorld (transferred out the open Hangar Bay via transferBody!)
    const spacePods = []; // { body, node }
    let shipQuat = [0, 0, 0, 1];
    let shipAngVel = [0, 0, 0];
    let burnRemaining = 0;
    let burnAccel = 0;
    let lastMovedDeck = 0;
    let totalEjected = 0;

    function triggerBurn(accelMps2 = 17.6, durationSec = 2.6) {
        burnAccel = accelMps2;
        burnRemaining = durationSec;
    }

    function ejectHangarPod() {
        let body = hangarPods.shift();
        let half = [1.4, 1.1, 2.2];
        let col = [1.0, 0.66, 0.18];
        if (body !== undefined) {
            const idx = shipBodies.indexOf(body);
            if (idx >= 0) {
                half = [bodyScales[idx * 3] * 0.5, bodyScales[idx * 3 + 1] * 0.5, bodyScales[idx * 3 + 2] * 0.5];
                col = [bodyColors[idx * 4], bodyColors[idx * 4 + 1], bodyColors[idx * 4 + 2]];
                shipBodies.splice(idx, 1);
                bodyScales.splice(idx * 3, 3);
                bodyColors.splice(idx * 4, 4);
                scalesF32 = new Float32Array(bodyScales);
                colorsF32 = new Float32Array(bodyColors);
                dynDirty = true;
            }
        } else {
            // Spawn a fresh cargo pod near the open starboard bay mouth and eject it!
            body = shipWorld.addBox({
                position: [110, 4, 2550],
                half,
                mass: 180,
                friction: 0.3,
                layers: 2,
            });
        }
        // Launch out the open starboard (+X) bay door at 36 m/s + slight spin.
        shipWorld.setVelocity(body, [36.0, 1.2, 0.0], [0.25, 0.4, -0.15]);
        const newBody = shipWorld.transferBody(body, spaceWorld, { fromFrame: shipFrame, toFrame: spaceFrame });
        if (newBody >= 0) {
            const p = spaceWorld.poseD(newBody);
            const node = scene.createMesh({
                name: 'ejected_pod_' + totalEjected,
                mesh: 'box',
                halfW: half[0], halfH: half[1], halfD: half[2],
                origin: [p[0], p[1], p[2]],
                rotation: [p[3], p[4], p[5], p[6]],
                color: col,
                emissive: 45,
                emissiveColor: col,
                roughness: 0.38,
                metallic: 0.45,
                castsShadow: false,
            });
            spacePods.push({ body: newBody, node });
            totalEjected++;
            return newBody;
        }
        return -1;
    }

    function fireImpulse(originLocal, dirLocal) {
        const hit = shipWorld.raycast(originLocal, dirLocal, 45, 2);
        if (hit && hit.body >= 0 && shipWorld.mass(hit.body) > 0) {
            const imp = [dirLocal[0] * 140, dirLocal[1] * 140, dirLocal[2] * 140];
            shipWorld.applyImpulse(hit.body, imp, hit.point);
            dynDirty = true;
            return { hit: true, body: hit.body };
        }
        // If aiming at open space, wake nearest deck crate with an upward/forward nudge.
        let best = -1, bestD = 25;
        for (const b of shipBodies) {
            const p = shipWorld.pose(b);
            const d = Math.hypot(p[0] - originLocal[0], p[1] - originLocal[1], p[2] - originLocal[2]);
            if (d < bestD) { bestD = d; best = b; }
        }
        if (best >= 0) {
            const m = Math.max(shipWorld.mass(best), 1);
            shipWorld.applyImpulse(best, [dirLocal[0] * m * 4.5, dirLocal[1] * m * 4.5 + m * 1.5, dirLocal[2] * m * 4.5]);
            dynDirty = true;
            return { hit: true, body: best };
        }
        return { hit: false, body: -1 };
    }

    function step(dt, angCmdLocal) {
        // Integrate 6-DOF ship attitude smoothly from helm torque commands.
        const damp = Math.exp(-3.2 * dt);
        if (angCmdLocal) {
            shipAngVel[0] = shipAngVel[0] * damp + angCmdLocal[0] * dt * 1.8;
            shipAngVel[1] = shipAngVel[1] * damp + angCmdLocal[1] * dt * 1.8;
            shipAngVel[2] = shipAngVel[2] * damp + angCmdLocal[2] * dt * 1.8;
        } else {
            shipAngVel[0] *= damp;
            shipAngVel[1] *= damp;
            shipAngVel[2] *= damp;
        }
        const angSpeed = Math.hypot(shipAngVel[0], shipAngVel[1], shipAngVel[2]);
        if (angSpeed > 1e-5) {
            const wWorld = quatRotateVec(shipQuat, shipAngVel);
            const half = 0.5 * dt;
            const dq = [wWorld[0] * half, wWorld[1] * half, wWorld[2] * half, 1.0];
            shipQuat = quatNorm(quatMul(dq, shipQuat));
        } else {
            shipAngVel[0] = shipAngVel[1] = shipAngVel[2] = 0;
        }

        // Main fusion drive burn along ship-local -Z (forward nose).
        let activeBurn = 0;
        if (burnRemaining > 0) {
            activeBurn = burnAccel;
            burnRemaining = Math.max(0, burnRemaining - dt);
        }
        const fwdWorld = quatRotateVec(shipQuat, [0, 0, -1]);
        const burnWorldAccel = [fwdWorld[0] * activeBurn, fwdWorld[1] * activeBurn, fwdWorld[2] * activeBurn];

        // Update shipFrame with exact attitude & linear burn acceleration (feeds non-inertial coupling!).
        const wWorld = angSpeed > 1e-5 ? quatRotateVec(shipQuat, shipAngVel) : [0, 0, 0];
        shipFrame.setMotion({
            position: [0, 0, 0],
            rotation: shipQuat,
            velocity: [0, 0, 0],
            angular: wWorld,
            linearAcc: burnWorldAccel,
            angularAcc: [0, 0, 0],
        });
        shipFrame.syncSceneNode(ship.shipRoot);

        // Step ship-local world & exterior orbital space world.
        shipWorld.step(dt, 4);
        spaceWorld.step(dt, 2);

        const moved = shipWorld.moved();
        const movedIds = new Set();
        for (let i = 0; i < moved.length; i += 9) movedIds.add(Math.round(moved[i]));
        let awakeDeck = 0;
        for (const b of deckBodies) if (movedIds.has(b)) awakeDeck++;
        lastMovedDeck = awakeDeck;

        // Only re-upload dynamic instance rows when at least one body moved (keeps shadows warm!).
        if (dynDirty || moved.length > 0) syncDynNode();

        // Sync ejected pods in spaceWorld onto their f64-origin scene nodes.
        for (const sp of spacePods) {
            const p = spaceWorld.poseD(sp.body);
            sp.node.origin = [p[0], p[1], p[2]];
            sp.node.rotation = [p[3], p[4], p[5], p[6]];
        }

        return {
            shipQuat,
            burnPower: activeBurn / 17.6,
            burnWorldAccel,
            awakeDeck,
            totalDeck: deckBodies.length,
            ejectedCount: spacePods.length,
        };
    }

    function zoneNameAt(posLocal) {
        const g = shipWorld.sampleGravity(posLocal);
        const mag = Math.hypot(g[0], g[1], g[2]);
        if (mag < 0.25) return { name: 'Hangar 0.00g', g, mag };
        if (g[1] > 4.0) return { name: `Inverted ${(mag / 9.81).toFixed(2)}g`, g, mag };
        if (posLocal[2] > 1650 && posLocal[2] < 2150) return { name: `Spin Ring ${(mag / 9.81).toFixed(2)}g`, g, mag };
        return { name: `Deck ${(mag / 9.81).toFixed(2)}g`, g, mag };
    }

    return {
        spaceFrame,
        shipFrame,
        shipWorld,
        spaceWorld,
        zones,
        staticTable,
        deckBodies,
        invertedBodies,
        hangarPods,
        spacePods,
        dynPropsNode,
        triggerBurn,
        ejectHangarPod,
        fireImpulse,
        step,
        zoneNameAt,
        getShipQuat: () => shipQuat,
        getAwakeDeck: () => lastMovedDeck,
        getTotalDeck: () => deckBodies.length,
        getEjectedCount: () => spacePods.length,
        isBurning: () => burnRemaining > 0,
    };
}
