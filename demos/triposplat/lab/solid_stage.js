// solid_stage.js — Zero-copy GPU (N, 16) Gaussian splat buffer binding, solid
// hardware RT + Box3D + WorldAudio stage, procedural no-weights test sculpture,
// and GPU-resident DiffTape perceptual refinement for TripoSplat Lab.

const SH_C0 = 0.28209479177387814;

function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Procedural 3D Gaussian splat sculpture (terraced pedestal + twisted arch) so
 * TripoSplat Lab's zero-copy GPU splat renderer, solid RT/Box3D stage, and
 * DiffTape refinement can be explored even when multi-GB checkpoints are absent.
 */
export function makeProceduralSplatCloud(seed = 42) {
    const rnd = mulberry32(seed);
    const positions = [];
    const scales = [];
    const rotations = [];
    const opacities = [];
    const sh = [];

    const pushSplat = (x, y, z, sx, sy, sz, op, r, g, b) => {
        positions.push(x, y, z);
        scales.push(sx, sy, sz);
        rotations.push(0, 0, 0, 1);
        opacities.push(op);
        sh.push((r - 0.5) / SH_C0, (g - 0.5) / SH_C0, (b - 0.5) / SH_C0);
    };

    // Dense terraced stone base slab spanning x,z in [-0.95, 0.95], y in [-0.28, 0.16]
    for (let ix = -5; ix <= 5; ix++) {
        for (let iz = -5; iz <= 5; iz++) {
            const rx = ix * 0.175 + (rnd() - 0.5) * 0.03;
            const rz = iz * 0.175 + (rnd() - 0.5) * 0.03;
            if (rx * rx + rz * rz > 1.05) continue;
            for (let iy = 0; iy < 3; iy++) {
                const ry = -0.22 + iy * 0.16;
                const shade = 0.28 + 0.08 * iy + 0.05 * rnd();
                pushSplat(rx, ry, rz, 0.135, 0.115, 0.135, 0.92, shade * 1.15, shade * 0.98, shade * 0.82);
            }
        }
    }

    // Sculpted terracotta-to-teal spiral arch rising above the base
    const archSteps = 220;
    for (let i = 0; i < archSteps; i++) {
        const u = i / (archSteps - 1);
        const ang = Math.PI * u;
        const cx = Math.cos(ang) * 0.62;
        const cy = 0.18 + Math.sin(ang) * 0.68;
        const cz = Math.sin(ang * 2) * 0.18;
        for (let k = 0; k < 4; k++) {
            const theta = (k / 4) * Math.PI * 2 + u * 6.0;
            const rad = 0.12 + 0.03 * Math.sin(u * Math.PI);
            const px = cx + Math.cos(theta) * rad * 0.7;
            const py = cy + Math.sin(theta) * rad * 0.7;
            const pz = cz + Math.sin(theta + 1.1) * rad;
            const r = 0.85 * (1 - u) + 0.18 * u;
            const g = 0.36 * (1 - u) + 0.74 * u;
            const b = 0.22 * (1 - u) + 0.78 * u;
            pushSplat(px, py, pz, 0.095, 0.095, 0.095, 0.90, r, g, b);
        }
    }

    const count = opacities.length;
    return {
        count,
        positions: new Float32Array(positions),
        scales: new Float32Array(scales),
        rotations: new Float32Array(rotations),
        opacities: new Float32Array(opacities),
        sh: new Float32Array(sh),
        shDegree: 0,
    };
}

/**
 * Pack a SplatCloud into canonical (N, 16) FP32 zero-copy shared VRAM
 * (`[cx, cy, cz, op, sx, sy, sz, 0, qx, qy, qz, qw, r, g, b, 0]`).
 */
export function packCloudZeroCopy(cloud) {
    if (!cloud || !cloud.count || !bro?.tensor) return null;
    bro.tensor.init?.();
    if (bro.triposplat?.cloudToTensor) {
        const tensor = bro.triposplat.cloudToTensor(cloud);
        return { tensor, shared: null, count: cloud.count, zeroCopy: true };
    }
    if (!bro.tensor.createSharedBuffer) return null;
    const N = cloud.count;
    const shared = bro.tensor.createSharedBuffer(N, 16);
    const rows = new Float32Array(N * 16);
    const shStride = cloud.sh && cloud.sh.length >= N * 3 ? (cloud.sh.length / N) | 0 : 0;
    for (let i = 0; i < N; i++) {
        const o = i * 16;
        rows[o + 0] = cloud.positions[i * 3 + 0];
        rows[o + 1] = cloud.positions[i * 3 + 1];
        rows[o + 2] = cloud.positions[i * 3 + 2];
        rows[o + 3] = cloud.opacities ? cloud.opacities[i] : 0.9;
        rows[o + 4] = cloud.scales ? cloud.scales[i * 3 + 0] : 0.05;
        rows[o + 5] = cloud.scales ? cloud.scales[i * 3 + 1] : 0.05;
        rows[o + 6] = cloud.scales ? cloud.scales[i * 3 + 2] : 0.05;
        rows[o + 7] = 0;
        rows[o + 8] = cloud.rotations ? cloud.rotations[i * 4 + 0] : 0;
        rows[o + 9] = cloud.rotations ? cloud.rotations[i * 4 + 1] : 0;
        rows[o + 10] = cloud.rotations ? cloud.rotations[i * 4 + 2] : 0;
        rows[o + 11] = cloud.rotations ? cloud.rotations[i * 4 + 3] : 1;
        if (shStride >= 3) {
            rows[o + 12] = Math.max(0, SH_C0 * cloud.sh[i * shStride + 0] + 0.5);
            rows[o + 13] = Math.max(0, SH_C0 * cloud.sh[i * shStride + 1] + 0.5);
            rows[o + 14] = Math.max(0, SH_C0 * cloud.sh[i * shStride + 2] + 0.5);
        } else {
            rows[o + 12] = 0.7; rows[o + 13] = 0.7; rows[o + 14] = 0.7;
        }
        rows[o + 15] = 0;
    }
    shared.tensor.upload(rows);
    shared.syncToEngine?.();
    return { tensor: shared.tensor, shared, count: N, zeroCopy: !!shared.zeroCopy };
}

/** Sync modified GPU (N, 16) tensor rows back into an SoA SplatCloud for .ply export. */
export function syncTensorIntoCloud(tensor, cloud) {
    if (!tensor || !cloud) return cloud;
    const rows = tensor.download();
    const N = Math.min(cloud.count, (rows.length / 16) | 0);
    const shStride = cloud.sh && cloud.sh.length >= N * 3 ? (cloud.sh.length / N) | 0 : 0;
    for (let i = 0; i < N; i++) {
        const o = i * 16;
        cloud.positions[i * 3 + 0] = rows[o + 0];
        cloud.positions[i * 3 + 1] = rows[o + 1];
        cloud.positions[i * 3 + 2] = rows[o + 2];
        cloud.opacities[i] = Math.max(0, Math.min(1, rows[o + 3]));
        cloud.scales[i * 3 + 0] = Math.max(1e-4, rows[o + 4]);
        cloud.scales[i * 3 + 1] = Math.max(1e-4, rows[o + 5]);
        cloud.scales[i * 3 + 2] = Math.max(1e-4, rows[o + 6]);
        cloud.rotations[i * 4 + 0] = rows[o + 8];
        cloud.rotations[i * 4 + 1] = rows[o + 9];
        cloud.rotations[i * 4 + 2] = rows[o + 10];
        cloud.rotations[i * 4 + 3] = rows[o + 11];
        if (shStride >= 3) {
            cloud.sh[i * shStride + 0] = (rows[o + 12] - 0.5) / SH_C0;
            cloud.sh[i * shStride + 1] = (rows[o + 13] - 0.5) / SH_C0;
            cloud.sh[i * shStride + 2] = (rows[o + 14] - 0.5) / SH_C0;
        }
    }
    return cloud;
}

/**
 * Manages the optional solid RT/Box3D/WorldAudio stage around the Gaussian splat:
 * extracts a watertight proxy mesh for hardware RT GI/reflections/shadows and
 * Box3D collisions, binds WorldAudio, and lets users drop steel spheres onto it.
 */
export function createSolidStage(scene) {
    let enabled = false;
    let light = null;
    let floorNode = null;
    let physWorld = null;
    let audioCtx = null;
    let spheres = [];
    let syncedInfo = null;
    let activeNode = null;
    let floorY = -0.35;

    function clearSpheres() {
        for (const s of spheres) {
            if (physWorld) physWorld.removeBody(s.body);
            s.node.destroy();
        }
        spheres = [];
    }

    function teardown() {
        clearSpheres();
        if (activeNode?.clearRaytraceProxy) {
            try { activeNode.clearRaytraceProxy(); } catch (_) {}
        }
        if (physWorld) {
            bro.audio?.unbindWorld?.(physWorld);
            physWorld.destroy();
            physWorld = null;
        }
        if (floorNode) { floorNode.destroy(); floorNode = null; }
        if (light) { light.destroy(); light = null; }
        syncedInfo = null;
        enabled = false;
    }

    function setup(splatNode, bounds) {
        teardown();
        activeNode = splatNode;
        if (!splatNode) return null;
        enabled = true;
        floorY = bounds ? bounds.minY - 0.08 : -0.35;

        scene.setAmbient?.({ color: [0.32, 0.36, 0.44], intensity: 0.45 });
        scene.setSSR?.({ enabled: true, maxDistance: 12, steps: 48, thickness: 0.2 });
        light = scene.createLight({
            type: 'directional',
            direction: [-0.4, -0.85, -0.35],
            color: [1.0, 0.96, 0.90],
            intensity: 2.8,
            castsShadow: true,
        });
        floorNode = scene.createMesh({
            mesh: 'box', halfW: 6, halfH: 0.1, halfD: 6,
            position: [0, floorY - 0.1, 0],
            color: '#1e2430', roughness: 0.28, metallic: 0.15, receivesShadow: true,
        });

        if (typeof splatNode.setRaytraceProxy === 'function') {
            splatNode.setRaytraceProxy({ resolution: 44, isoLevel: 0.18, castsShadow: true });
        }

        if (bro.dynamics?.createWorld) {
            physWorld = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
            const floorBody = physWorld.addBox({
                half: [6, 0.1, 6], position: [0, floorY - 0.1, 0], mass: 0, friction: 0.7, material: 'concrete',
            });
            if (typeof AudioContext !== 'undefined' && !audioCtx) {
                try { audioCtx = new AudioContext(); } catch (_) {}
            }
            bro.audio?.bindScene?.(scene);
            scene.bindAudioListenerToCamera?.(true);
            bro.audio?.bindWorld?.(physWorld);
            bro.audio?.setBodyMaterial?.(physWorld, floorBody, 'concrete');
            if (typeof physWorld.syncGaussianSplat === 'function') {
                syncedInfo = physWorld.syncGaussianSplat(splatNode, {
                    resolution: 44, isoLevel: 0.18, material: 'stone', friction: 0.7,
                });
            }
        }
        return syncedInfo;
    }

    function dropProbeSphere(bounds) {
        if (!enabled || !physWorld) return null;
        if (spheres.length >= 16) {
            const old = spheres.shift();
            physWorld.removeBody(old.body);
            old.node.destroy();
        }
        const cx = bounds ? bounds.cx : 0;
        const cz = bounds ? bounds.cz : 0;
        const topY = bounds ? bounds.maxY + 1.05 : 1.8;
        const jitterX = ((spheres.length % 5) - 2) * 0.08;
        const pos = [cx + jitterX, topY, cz];
        const radius = 0.14;
        const body = physWorld.addSphere({
            position: pos, radius, mass: 1.5, restitution: 0.25, friction: 0.5, material: 'steel',
        });
        bro.audio?.setBodyMaterial?.(physWorld, body, 'steel');
        const node = scene.createMesh({
            mesh: 'sphere', radius, segments: 18, rings: 12,
            position: pos, color: '#e2a94b', metallic: 0.85, roughness: 0.22, castsShadow: true,
        });
        const entry = { body, node };
        spheres.push(entry);
        return entry;
    }

    function step(dt) {
        if (!enabled || !physWorld || spheres.length === 0) return;
        physWorld.step(dt, 4);
        for (const s of spheres) {
            const p = physWorld.pose(s.body);
            if (!p) continue;
            s.node.x = p[0]; s.node.y = p[1]; s.node.z = p[2];
            s.node.quaternion = [p[3], p[4], p[5], p[6]];
        }
    }

    return {
        setup,
        teardown,
        dropProbeSphere,
        step,
        isEnabled: () => enabled,
        world: () => physWorld,
        syncInfo: () => syncedInfo,
        sphereCount: () => spheres.length,
    };
}

/**
 * Run a 100% GPU-resident DiffTape perceptual splat refinement loop directly on
 * the zero-copy (N, 16) splat tensor driving the live GaussianSplatNode.
 */
export function refineOnDiffTape(scene, splatTensor, { steps = 16, width = 64, height = 64, lr = 0.004, targetTensor = null } = {}) {
    if (!bro?.tensor?.createTape || !splatTensor) return null;
    let targetImg = targetTensor;
    if (!targetImg) {
        // Construct a warm-graded reference target directly from the current splat render.
        const refTape = bro.tensor.createTape();
        refTape.begin();
        const baseImg = refTape.splatRender(splatTensor, scene, width, height);
        const host = baseImg.download();
        for (let i = 0; i < host.length; i += 4) {
            const a = host[i + 3];
            if (a > 0.01) {
                host[i + 0] = Math.min(1.5, host[i + 0] * 1.45 + 0.12 * a);
                host[i + 1] = Math.max(0.0, host[i + 1] * 0.78);
                host[i + 2] = Math.max(0.0, host[i + 2] * 0.55);
            }
        }
        targetImg = bro.tensor.createTensor(width * height, 4);
        targetImg.upload(host);
    }

    const tape = bro.tensor.createTape();
    tape.param(splatTensor);
    let initialLoss = 0;
    let finalLoss = 0;
    for (let s = 0; s < steps; s++) {
        tape.begin();
        const pred = tape.splatRender(splatTensor, scene, width, height);
        const loss = tape.perceptualLoss(pred, targetImg, {
            width, height, inputSpace: 'linear',
            deltaEWeight: 1.0, ssimWeight: 0.35, exposureWeight: 0.15, edgeWeight: 0.25,
        });
        if (s === 0) initialLoss = loss;
        finalLoss = loss;
        tape.backward();
        tape.adamStep({ lr });
    }
    return { initialLoss, finalLoss, steps };
}
