// creek.js — builds the creek in a scene: its ground, stones, plants, fallen
// log, water and mist, under the hour's light and the sky's clouds.
import { createDay } from "/app/day.js";
import { createClouds } from "/app/clouds.js";
import { createBreeze } from "/app/wind.js";
import { createFire } from "/app/fire.js";
import { grid, hook, program } from "/app/build.js";
import { loadScan, layered } from "/app/scans.js";
import { REACH, told, noise, smooth, middle, halfWidth, landAt, soilAt, slopeAt, grassAt } from "/app/land.js";
import { createStones, BOULDERS } from "/app/stones.js";
import { createGrass, createTrees } from "/app/plants.js";

// The ground is one grid, its cells 1.6 cm at the middle and wider in
// proportion to how far out they lie.
const GROUND = { cells: 1100, reach: REACH, k: 6.6 };

async function createGround(scene, scans) {
    const { cells, reach, k } = GROUND, out = (t) => reach * Math.sinh(k * t) / Math.sinh(k);
    const reliefAt = (x, z, soil) => (1 - soil) * 0.02 * scans.gravel.at(x / scans.gravel.size, z / scans.gravel.size) + soil * 0.035 * scans.litter.at(x / scans.litter.size, z / scans.litter.size);
    const groundAt = (x, z) => landAt(x, z) + reliefAt(x, z, soilAt(x, z));
    const node = scene.createMesh({
        name: 'ground',
        data: grid(cells, cells, (u, v, o) => {
            const x = out(u * 2 - 1), z = out(v * 2 - 1), far = Math.hypot(x, z), soil = soilAt(x, z), slope = slopeAt(x, z, Math.max(0.12, far * 0.012));
            o.p[0] = x; o.p[1] = landAt(x, z) + (far < 25 ? reliefAt(x, z, soil) : 0); o.p[2] = z;
            o.uv[0] = x; o.uv[1] = z;
            o.c[0] = soil; o.c[1] = grassAt(x, z, soil, slope); o.c[2] = Math.min(1, slope / 2);
        }),
    });
    const maps = layered([scans.gravel, scans.litter, scans.earth, scans.grass, scans.cliff]);
    await hook(node, 'ground', { sizes: [scans.gravel.size, scans.litter.size, scans.earth.size, scans.grass.size], rock_size: scans.cliff.size, fine: 0.5, reach: REACH }, { scans: maps.matter, reliefs: maps.relief, told });
    return { node, groundAt };
}

// A log fallen across the cut bank, its butt up on it and its tip in the stream.
async function createLog(scene, scans) {
    const { bark, moss } = scans, z0 = -2.6, x0 = middle(z0) + 2.3, R = 0.14, L = 4.1;
    const tip = [x0 - 2.75, 0, z0 + 1.35], butt = [x0 + 1.15, 0, z0 - 0.55];
    for (const p of [tip, butt]) p[1] = landAt(p[0], p[2]) + 0.1;
    // It rests on the bank's crest, not through it.
    let under = 0;
    for (let t = 0; t <= 1; t += 0.05) under = Math.max(under, landAt(tip[0] + (butt[0] - tip[0]) * t, tip[2] + (butt[2] - tip[2]) * t) + 0.08 - tip[1] - (butt[1] - tip[1]) * t);
    tip[1] += 0.6 * under;
    butt[1] += under;
    const axis = butt.map((b, i) => b - tip[i]), len = Math.hypot(...axis), d = axis.map((a) => a / len);
    const flat = Math.hypot(d[0], d[2]), side = [-d[2] / flat, 0, d[0] / flat];
    const up = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]].map((v) => -v);
    const shape = (along, round) => grid(along, round, (u, v, o) => {
            // s along it, its last few rows drawn in over the broken end.
            const a = v * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
            // Broken across long ago, and weathered since: a slant, its splinters gone.
            const torn = 0.05 * ca + 0.02 * noise(ca * 1.3, sa * 1.3, 3.3);
            const end = Math.min(1, Math.min(u, 1 - u) / 0.012), along = Math.min(1, Math.max(0, (u - 0.012) / 0.976));
            const s = along * L + (u < 0.5 ? -1 : 1) * torn * (Math.abs(along - 0.5) * 2) ** 12;
            const knot = Math.max(0, 1 - Math.hypot((s - 2.7) / 0.11, (v - 0.2) / 0.07)) + Math.max(0, 1 - Math.hypot((s - 1.3) / 0.09, (v - 0.4) / 0.06));
            const r = end * (R * (0.72 + 0.4 * along) * (1 + 0.12 * noise(s * 1.4, ca, sa)) + 0.022 * bark.at(v, s / bark.size) + 0.035 * knot);
            const bow = 0.06 * Math.sin(s / L * 3.1) + 0.03 * noise(s * 0.9, 1, 5), t = s * len / L, deep = (1 - end) * (0.015 + 0.015 * noise(ca * end * 4, sa * end * 4, 2.5));
            const q = t + (u < 0.5 ? deep : -deep);
            for (let i = 0; i < 3; i++) o.p[i] = tip[i] + d[i] * q + side[i] * (r * ca + bow) + up[i] * r * sa;
            o.uv[0] = v; o.uv[1] = s / bark.size;
            o.c[0] = Math.max(1 - end, smooth(0.35, 0.6, noise(s * 1.1, ca * 0.9, sa * 0.9)));
            o.c[1] = end < 1 ? 1 : 0; o.c[2] = end;
    });
    const node = scene.createInstancedMesh({
        name: 'log', doubleSided: true, capacity: 1, instances: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1]),
        lods: [[700, 200, 0, 3], [320, 72, 3, 8], [120, 24, 8, 0]].map(([along, round, from, to]) => ({ mesh: shape(along, round), minDistance: from, maxDistance: to, fade: 0.1, castsShadow: round === 72 })),
    });
    node.hookStill = true;
    await hook(node, 'log', { fine: 0.5 }, { bark: bark.matter, bark_relief: bark.relief, moss: moss.matter });
    return node;
}

// The boulders the stream parts round, as circles at the waterline.
const PARTING = BOULDERS.map(([side, z, size]) => ({ x: middle(z) + side, z, a: size * 1.15 })).filter((b) => landAt(b.x, b.z) < 0);

/** The current at (x, z), `across` from the middle: out = [vx, vz, how broken the water is]. */
function currentAt(x, z, across, depth, out) {
    const bend = (middle(z + 0.1) - middle(z - 0.1)) / 0.2, l = Math.hypot(bend, 1), t = across / (halfWidth(z) + 0.05);
    const speed = 0.12 + 0.7 * Math.max(0, 1 - t * t);
    let vx = speed * bend / l, vz = speed / l, broken = 0.25 * smooth(0.2, 0.05, depth);
    for (const b of PARTING) {
        const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
        if (d > 5 * b.a) continue;
        // Parted as ideal water round a post, slack and churned in its lee.
        const nx = dx / (d || 1), nz = dz / (d || 1), k = Math.min(1, (b.a / d) ** 2), along = vx * nx + vz * nz;
        vx -= k * (2 * along * nx - vx); vz -= k * (2 * along * nz - vz);
        const lee = dz > 0 ? Math.exp(-(((dx - dz * bend) / (b.a * 0.9)) ** 2)) * Math.exp(-dz / (2.2 * b.a)) : 0;
        vx *= 1 - 0.7 * lee; vz *= 1 - 0.7 * lee;
        broken += 0.8 * lee + 0.7 * Math.exp(-(((d - b.a) / (0.3 * b.a)) ** 2));
    }
    out[0] = vx; out[1] = vz; out[2] = Math.min(1, broken + 0.25 + 0.35 * noise(x * 0.8, 2.2, z * 0.5));
}

async function createWater(scene) {
    const flow = [0, 0, 0];
    const node = scene.createMesh({
        name: 'water', color: [0.04, 0.05, 0.03, 0.5], roughness: 0.04, castsShadow: false,
        data: grid(60, 1400, (u, v, o) => {
            const t = v * 2 - 1, z = 620 * Math.sinh(4 * t) / Math.sinh(4), across = (u - 0.5) * 2 * (halfWidth(z) + 0.35), x = middle(z) + across, depth = -landAt(x, z);
            currentAt(x, z, across, depth, flow);
            o.p[0] = x; o.p[1] = 0; o.p[2] = z;
            o.uv[0] = across; o.uv[1] = z;
            o.c[0] = Math.max(0, depth); o.c[1] = Math.max(0, flow[2]); o.c[2] = flow[0]; o.c[3] = flow[1];
        }),
    });
    await hook(node, 'water');
    return node;
}

export async function createCreek(scene) {
    const scans = Object.fromEntries(['gravel', 'litter', 'earth', 'grass', 'rock', 'cliff', 'moss', 'bark'].map((n) => [n, loadScan(n)]));
    const { node: ground, groundAt } = await createGround(scene, scans);
    const stones = await createStones(scene, scans);
    const grass = await createGrass(scene, scans);
    const trees = await createTrees(scene, scans);
    const log = await createLog(scene, scans);
    const water = await createWater(scene);

    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    scene.setMSAA(4);
    scene.setShadowQuality({ pcfTaps: 5 });
    scene.setSSAO({ radius: 0.15, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    // Drawn in this order: the clouds, and the mist before them.
    const clouds = await createClouds(scene, water), breeze = createBreeze(scene);
    const mist = scene.createVolume({ name: 'mist', ...await program('mist', { density: 0.0045, height: 3.6, g: 0.66 }) });
    const fire = await createFire(scene, scans, clouds.field, water);
    const day = await createDay(scene, { sun, mist, clouds, fire });
    const update = (dt) => {
        day.update(dt);
        breeze.update(dt);
        clouds.update(dt, breeze.way);
        fire.update(dt, breeze);
    };

    return { scene, day, sun, mist, clouds, breeze, fire, water, log, ground, stones, grass, trees, groundAt, update };
}

/** Where the creek is looked at from: an eye and what it looks at, heights over the ground or the water. */
export const VIEWS = {
    bank: { eye: [-2.6, 1.55, 5.2], at: [0.9, 0.1, -2.2], fov: 46 },
    waterline: { eye: [-0.35, 0.32, 3.1], at: [0.55, 0.12, -2.5], fov: 40 },
    stones: { eye: [-1.75, 0.62, 2.1], at: [-1.35, 0.0, 0.75], fov: 36 },
    log: { eye: [0.9, 0.75, -0.5], at: [2.5, 0.3, -2.7], fov: 42 },
    downstream: { eye: [-1.2, 1.5, -5.5], at: [0.6, 0.4, 6], fov: 50 },
    close: { eye: [-2.15, 0.2, 1.5], at: [-1.75, 0.0, 1.1], fov: 34 },
    turf: { eye: [3.4, 0.35, 2.2], at: [4.6, 0.15, 0.2], fov: 40 },
    glen: { eye: [34, 5, 46], at: [0, 0, -20], fov: 46 },
    above: { eye: [-10, 60, 95], at: [8, 0, -30], fov: 44 },
};
