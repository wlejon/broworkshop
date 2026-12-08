// gpu_avalanche.js — 1,500-boulder GPU physics avalanche written in brokernel
// (`import std::audio;`), driving bro.audio.createGpuStream (top-K discrete +
// 128-bucket cluster compaction), bro.audio.createGpuOccupancyScanner (direct
// GPU-to-WorldAcoustics voxel sync), and instanced 3D Vulkan rendering.

const COUNT = 1500;
const SIM_LEAD = 0.05; // 50 ms lead absorbs async readback with 0 late events

const AVALANCHE_BK = `
import std::audio;

fn hash_f(idx: i32, salt: i32) -> f32 {
    var x: i32 = (idx * 747796405) ^ (salt * 2891336453);
    x = ((x >> 16) ^ x) * 73244475;
    x = (x >> 16) ^ x;
    return f32(x & 65535) / 65535.0;
}

@kernel @grid(1)
fn k_avalanche_init(
    g: grid<1>,
    POS_RAD: rw_store<f32, 1>,
    VEL_META: rw_store<f32, 1>,
    count: i32,
    seed: i32
) {
    let i: i32 = g.x();
    if i >= count { return; }
    let r0: f32 = hash_f(i, seed + 1);
    let r1: f32 = hash_f(i, seed + 2);
    let r2: f32 = hash_f(i, seed + 3);
    let r3: f32 = hash_f(i, seed + 4);

    let px: f32 = (r0 - 0.5) * 15.0;
    let pz: f32 = -24.5 + r1 * 11.0;
    let ramp_y: f32 = (-11.0 - pz) * 0.55;
    let py: f32 = ((ramp_y > 0.0) ? ramp_y : 0.0) + 1.4 + r2 * 9.5;
    let rad: f32 = 0.16 + r3 * 0.36;

    let b: i32 = i * 4;
    POS_RAD[b + 0] = px;
    POS_RAD[b + 1] = py;
    POS_RAD[b + 2] = pz;
    POS_RAD[b + 3] = rad;

    VEL_META[b + 0] = (r1 - 0.5) * 3.0;
    VEL_META[b + 1] = -2.5 - r2 * 4.0;
    VEL_META[b + 2] = 3.2 + r0 * 4.5;
    // Material IDs: 0=concrete, 1=stone, 2=steel, 4=glass
    let m: i32 = (i % 17 == 0) ? 4 : ((i % 11 == 0) ? 2 : (i % 2));
    VEL_META[b + 3] = f32(m);
}

@kernel @grid(1)
fn k_avalanche_step(
    g: grid<1>,
    POS_RAD: rw_store<f32, 1>,
    VEL_META: rw_store<f32, 1>,
    EX: rw_store<f32, 1>,
    EXC: rw_store<i32, 1>,
    count: i32,
    dt: f32,
    sim_t: f32
) {
    let i: i32 = g.x();
    if i >= count { return; }
    let b: i32 = i * 4;
    var px: f32 = POS_RAD[b + 0];
    var py: f32 = POS_RAD[b + 1];
    var pz: f32 = POS_RAD[b + 2];
    let rad: f32 = POS_RAD[b + 3];

    var vx: f32 = VEL_META[b + 0];
    var vy: f32 = VEL_META[b + 1];
    var vz: f32 = VEL_META[b + 2];
    let mat: i32 = i32(VEL_META[b + 3]);

    // Gravity + gentle air drag
    vy = vy - 9.81 * dt;
    px = px + vx * dt;
    py = py + vy * dt;
    pz = pz + vz * dt;

    // Collide against sloped chute ramp (z < -11) and main concrete floor (y = 0)
    let on_ramp: bool = pz < -11.0;
    let surf_y: f32 = on_ramp ? ((-11.0 - pz) * 0.55) : 0.0;
    var hit_imp: f32 = 0.0;

    if py - rad < surf_y {
        py = surf_y + rad;
        if on_ramp {
            // Ramp normal ~(0, 0.876, 0.482)
            let vn: f32 = vy * 0.876 + vz * 0.482;
            if vn < -0.25 {
                let imp: f32 = -vn * 1.38;
                vy = vy + imp * 0.876;
                vz = vz + imp * 0.482;
                vx = vx * 0.94;
                hit_imp = imp;
            } else {
                vz = vz + 3.6 * dt;
                vy = max(vy, 0.0);
            }
        } else {
            if vy < -0.30 {
                hit_imp = -vy * 1.35;
                vy = -vy * 0.36;
                vx = vx * 0.88;
                vz = vz * 0.88;
            } else {
                vy = 0.0;
                vx = vx * 0.96;
                vz = vz * 0.96;
            }
        }
    }

    // Contain boulders inside canyon width and stop before listener
    if px < -8.2 + rad {
        px = -8.2 + rad;
        if vx < -0.4 { hit_imp = max(hit_imp, -vx); vx = -vx * 0.45; }
    } else if px > 8.2 - rad {
        px = 8.2 - rad;
        if vx > 0.4 { hit_imp = max(hit_imp, vx); vx = -vx * 0.45; }
    }
    if pz > 1.5 {
        pz = 1.5;
        if vz > 0.4 { hit_imp = max(hit_imp, vz * 0.7); vz = -vz * 0.3; }
    }

    POS_RAD[b + 0] = px;
    POS_RAD[b + 1] = py;
    POS_RAD[b + 2] = pz;
    VEL_META[b + 0] = vx;
    VEL_META[b + 1] = vy;
    VEL_META[b + 2] = vz;

    // Report physical impact / fracture directly into the engine's GPU excitation ring!
    if hit_imp > 0.35 {
        let mag: f32 = min(1.35, hit_imp * 0.14 * (0.55 + rad * 1.8));
        let kind: i32 = (hit_imp > 5.5 && (i % 5 == 0)) ? audio::FRACTURE : audio::IMPACT;
        audio::excite(EX, EXC, 5000 + i, sim_t, kind, mag, vec3<f32>(px, py, pz), rad * 2.0, mat);
    }
}
`;

export function createGpuAvalanche(scene) {
    if (!bro.kernel || !bro.kernel.gpu) {
        return {
            available: false, active: false, count: 0,
            trigger() { return false; },
            step() {},
            clear() {},
            stats() { return { stream: null, occ: null }; },
            destroy() {},
        };
    }

    const mod = bro.kernel.compile(AVALANCHE_BK, { file: 'physical_audio_avalanche.bk' });
    const kInit = mod.kernel('k_avalanche_init');
    const kStep = mod.kernel('k_avalanche_step');

    const clockId = bro.audio.registerClock('avalanche', { simLead: SIM_LEAD });
    bro.audio.setClockTime(clockId, 0);

    const stream = bro.audio.createGpuStream({
        clock: clockId,
        maxDiscrete: 1024,
        topK: 96,
        clusterCellSize: 8.0,
        minAudible: 0.0004,
        smallClusterThreshold: 0.012,
    });

    const scanner = bro.audio.createGpuOccupancyScanner({
        origin: [-12, 0, -26],
        cellSize: 1.5,
        dims: [16, 10, 16],
    });

    const posRadBuf = bro.kernel.createBuffer(COUNT * 4 * 4);
    const velMetaBuf = bro.kernel.createBuffer(COUNT * 4 * 4);
    const hostPosRad = new Float32Array(COUNT * 4);
    const rows = new Float32Array(COUNT * 16);

    // Pre-tint boulders by material: concrete, stone, steel, glass
    for (let i = 0; i < COUNT; i++) {
        const m = (i % 17 === 0) ? 4 : ((i % 11 === 0) ? 2 : (i % 2));
        const r = i * 16;
        if (m === 4) { rows[r + 12] = 0.50; rows[r + 13] = 0.85; rows[r + 14] = 0.98; }
        else if (m === 2) { rows[r + 12] = 0.78; rows[r + 13] = 0.82; rows[r + 14] = 0.88; }
        else if (m === 1) { rows[r + 12] = 0.42; rows[r + 13] = 0.39; rows[r + 14] = 0.36; }
        else { rows[r + 12] = 0.52; rows[r + 13] = 0.54; rows[r + 14] = 0.57; }
        rows[r + 15] = 1.0;
    }

    const instNode = scene.createInstancedMesh({
        mesh: bro.mesh.Mesh.sphere(1.0, 10, 7),
        roughness: 0.82,
        metallic: 0.14,
        castsShadow: false,
    });
    instNode.visible = false;

    let active = false;
    let simTime = 0.0;
    let seed = 1;
    let stepTick = 0;
    let lastDrawnSimTime = 0.0;
    // In-flight GPU readbacks and completed CPU pose ring so the screen draws
    // poses lagging `simTime` by SIM_LEAD — matching the async GPU audio readback
    // depth so visual boulder bounces and sound land on the exact same frame.
    const pendingRbs = [];
    const poseQueue = [];
    const freeRowPool = [];

    function allocRowBuf() {
        if (freeRowPool.length > 0) return freeRowPool.pop();
        const buf = new Float32Array(COUNT * 16);
        for (let i = 0; i < COUNT; i++) buf[i * 16 + 15] = 1;
        return buf;
    }

    function drainReadbacksAndDraw() {
        while (pendingRbs.length > 0 && pendingRbs[0].rb.ready) {
            const item = pendingRbs.shift();
            item.rb.read(hostPosRad);
            item.rb.release();
            const snapRows = allocRowBuf();
            for (let i = 0; i < COUNT; i++) {
                const b = i * 4, r = i * 16;
                const rad = hostPosRad[b + 3];
                snapRows[r] = rad; snapRows[r + 1] = 0; snapRows[r + 2] = 0; snapRows[r + 3] = hostPosRad[b];
                snapRows[r + 4] = 0; snapRows[r + 5] = rad; snapRows[r + 6] = 0; snapRows[r + 7] = hostPosRad[b + 1];
                snapRows[r + 8] = 0; snapRows[r + 9] = 0; snapRows[r + 10] = rad; snapRows[r + 11] = hostPosRad[b + 2];
            }
            poseQueue.push({ simTime: item.simTime, rows: snapRows });
            while (poseQueue.length > 10) freeRowPool.push(poseQueue.shift().rows);
        }

        if (poseQueue.length > 0) {
            const targetDrawTime = Math.max(0.0, simTime - SIM_LEAD);
            while (poseQueue.length > 1 && poseQueue[1].simTime <= targetDrawTime) {
                freeRowPool.push(poseQueue.shift().rows);
            }
            const drawn = poseQueue[0];
            instNode.setInstances(drawn.rows);
            instNode.visible = true;
            lastDrawnSimTime = drawn.simTime;
            bro.audio.setClockTime(clockId, drawn.simTime);
        } else {
            bro.audio.setClockTime(clockId, lastDrawnSimTime);
        }
    }

    function releasePending() {
        while (pendingRbs.length > 0) pendingRbs.pop().rb.release();
        while (poseQueue.length > 0) freeRowPool.push(poseQueue.pop().rows);
    }

    function trigger() {
        seed = (seed + 7919) | 0;
        releasePending();
        simTime = 0.0;
        lastDrawnSimTime = 0.0;
        bro.audio.setClockTime(clockId, 0.0);
        kInit.dispatch(COUNT, posRadBuf, velMetaBuf, COUNT, seed);
        active = true;
        stepTick = 0;
        pendingRbs.push({ simTime: 0.0, rb: posRadBuf.readLater() });
        return true;
    }

    function step(dt) {
        if (!active) return;
        const h = Math.min(Math.max(dt, 1 / 120), 1 / 30);
        simTime += h;
        stepTick++;

        const slot = stream ? stream.beginSlot() : null;
        if (slot) {
            slot.reset();
            kStep.dispatch(COUNT, posRadBuf, velMetaBuf, slot.ex, slot.exc, COUNT, h, simTime);
            stream.submitSlot(slot.index);
        }

        // Sync GPU boulder positions directly into WorldAcoustics occupancy voxels every 3 steps
        if (scanner && (stepTick === 1 || stepTick % 3 === 0)) {
            scanner.scanSpheres(posRadBuf, COUNT);
        }

        if (pendingRbs.length < 4) {
            pendingRbs.push({ simTime, rb: posRadBuf.readLater() });
        }
        drainReadbacksAndDraw();
    }

    function clear() {
        active = false;
        instNode.visible = false;
        releasePending();
    }

    return {
        available: true,
        get active() { return active; },
        count: COUNT,
        clockId,
        trigger,
        step,
        clear,
        stats() {
            return {
                stream: stream ? stream.stats() : null,
                occ: scanner ? scanner.stats() : null,
            };
        },
        destroy() {
            clear();
            instNode.destroy();
            if (scanner) scanner.destroy();
            if (stream) stream.destroy();
            bro.audio.unregisterClock(clockId);
            posRadBuf.destroy();
            velMetaBuf.destroy();
        },
    };
}
