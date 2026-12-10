// creek.js — builds the creek in a scene: its ground, stones, fallen log,
// water, mist and morning light.
import { SUN_LUX, sunDirection } from "/lib/kit/sky.js";
import { loadScan } from "/app/scans.js";
import { noise, random, smooth, middle, halfWidth, pastEdge, landAt, soilAt } from "/app/land.js";

const source = async (name) => (await fetch(`/app/shaders/${name}.bk`)).text();

/** A (nu x nv)-cell grid of vertices fn(u, v) -> { p: [x, y, z], uv, c }. */
function grid(nu, nv, fn) {
    const n = (nu + 1) * (nv + 1);
    const positions = new Float32Array(n * 3), uvs = new Float32Array(n * 2), colors = new Float32Array(n * 4), indices = new Uint32Array(nu * nv * 6);
    for (let j = 0, q = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++, q++) {
            const { p, uv, c } = fn(i / nu, j / nv);
            positions.set(p, 3 * q);
            uvs.set(uv, 2 * q);
            colors.set(c ?? [1, 1, 1, 1], 4 * q);
        }
    }
    for (let j = 0, o = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
            const a = j * (nu + 1) + i, c = a + nu + 1;
            indices[o++] = a; indices[o++] = c; indices[o++] = a + 1;
            indices[o++] = a + 1; indices[o++] = c; indices[o++] = c + 1;
        }
    }
    const mesh = new Mesh({ positions, uvs, colors, indices });
    mesh.computeNormals();
    return mesh;
}

/** A stone of unit size: a ball knocked about, worn smooth where `worn` is 1. */
function stoneMesh(seed, worn, rings, rock, size) {
    const s = seed * 13.7, rnd = random(seed * 7919 + 3);
    const flat = 0.45 + 0.3 * rnd(), long = 1.1 + 0.45 * rnd();
    const cuts = Array.from({ length: worn > 0.5 ? 3 : 8 }, () => {
        const a = rnd() * 6.283, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y);
        return [r * Math.cos(a), y, r * Math.sin(a), 0.62 + 0.25 * rnd()];
    });
    return grid(rings * 2, rings, (u, v) => {
        const a = u * 2 * Math.PI, b = v * Math.PI;
        const d = [Math.sin(b) * Math.cos(a), Math.cos(b), -Math.sin(b) * Math.sin(a)];
        let r = 1 + 0.2 * noise(d[0] * 1.3 + s, d[1] * 1.3, d[2] * 1.3);
        // Broken faces: each cut takes off what stands past its plane, softly.
        for (const c of cuts) {
            const h = (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) * r - c[3];
            if (h > 0) r -= h * (worn > 0.5 ? 0.45 : 0.85);
        }
        r += (1 - 0.7 * worn) * (0.07 * noise(d[0] * 3.1 + s, d[1] * 3.1, d[2] * 3.1) + 0.03 * noise(d[0] * 7.7, d[1] * 7.7 + s, d[2] * 7.7));
        // The scan's relief, laid from three sides as stone.bk lays its colour.
        if (rock) {
            const w = d.map((x) => Math.abs(x) ** 6), k = w[0] + w[1] + w[2], q = d.map((x) => x * r * size / rock.size);
            r += 0.05 / size * (w[0] * rock.at(q[2], q[1]) + w[1] * rock.at(q[0], q[2]) + w[2] * rock.at(q[0], q[1])) / k;
        }
        return { p: [d[0] * r * long, d[1] * r * flat, d[2] * r], uv: [u, v] };
    });
}

/** One instance's 16 floats: a turn (yaw, tilt, roll), a scale, a place, a tint. */
function instance(out, o, yaw, tilt, roll, s, x, y, z, tint) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    out.set([s * (cy * cz + sy * sx * sz), s * (sy * sx * cz - cy * sz), s * sy * cx, x,
        s * cx * sz, s * cx * cz, -s * sx, y,
        s * (cy * sx * sz - sy * cz), s * (sy * sz + cy * sx * cz), s * cy * cx, z, ...tint], o);
}

export async function createCreek(scene) {
    const gravel = loadScan('gravel'), forest = loadScan('forest'), rock = loadScan('rock'), bark = loadScan('bark');
    const matter = await source('matter');
    const hook = async (node, name, uniforms, textures = {}) => {
        const { module, modules } = { module: await source(name), modules: name === 'water' || name === 'mist' ? {} : { matter } };
        node.setShader({ module, file: `${name}.bk`, modules, uniforms });
        for (const [k, t] of Object.entries(textures)) node.setShaderTexture(k, { ...t, format: 'unorm8' });
        return node;
    };

    // ── the ground ──
    const reliefAt = (x, z, soil) => (1 - soil) * 0.035 * gravel.at(x / gravel.size, z / gravel.size) + soil * 0.06 * forest.at(x / forest.size, z / forest.size);
    const groundAt = (x, z) => landAt(x, z) + reliefAt(x, z, soilAt(x, z));
    const patch = (size, n, sink, name) => {
        const mesh = grid(n, n, (u, v) => {
            const x = (u - 0.5) * size, z = (v - 0.5) * size, soil = soilAt(x, z);
            const e = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
            return { p: [x, landAt(x, z) + reliefAt(x, z, soil) - sink, z], uv: [x, z], c: [soil, e, 0, 1] };
        });
        return scene.createMesh({ name, data: mesh });
    };
    const grounds = [patch(14, 1500, 0, 'ground near'), patch(64, 1100, 0.03, 'ground mid'), patch(520, 700, 0.5, 'ground far')];
    for (const g of grounds) {
        await hook(g, 'ground', { gravel_size: gravel.size, forest_size: forest.size, fine: 0.35 },
            { gravel: gravel.matter, gravel_relief: gravel.relief, forest: forest.matter, forest_relief: forest.relief });
    }

    // ── the stones ──
    const rnd = random(20261209);
    const shapes = [];
    for (let k = 0; k < 8; k++) shapes.push({ worn: k < 5 ? 1 : 0, mesh: stoneMesh(k + 1, k < 5 ? 0.85 : 0.1, 56, null, 1), at: [] });
    for (let i = 0; i < 5200; i++) {
        const z = (rnd() - 0.5) * 30, x = middle(z) + (rnd() - 0.5) * 11;
        const e = pastEdge(x, z), soil = soilAt(x, z);
        if (rnd() < soil * 0.93 || (e < -0.5 && rnd() < 0.35)) continue;
        const size = 0.016 + 0.15 * rnd() ** 7 + 0.03 * rnd() ** 2;
        const shape = shapes[e < 1.5 ? Math.floor(rnd() * 5) : Math.floor(rnd() * 8)];
        const grey = 0.75 + 0.6 * rnd(), warm = 0.12 * (rnd() - 0.4);
        // Bedded to the lowest ground about it, so none stands proud of a slope.
        const low = Math.min(landAt(x - size, z), landAt(x + size, z), landAt(x, z - size), landAt(x, z + size));
        shape.at.push([rnd() * 6.283, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, size, x, low + size * 0.2, z,[grey * (1 + warm), grey, grey * (1 - warm), size]]);
    }
    for (const [k, s] of shapes.entries()) {
        const instances = new Float32Array(16 * s.at.length);
        s.at.forEach((a, i) => instance(instances, 16 * i, ...a));
        const node = scene.createInstancedMesh({ name: `stones ${k}`, mesh: s.mesh, capacity: s.at.length, instances });
        await hook(node, 'stone', { size: 0.45, fine: 0.5 }, { rock: rock.matter, rock_relief: rock.relief });
        node.hookStill = true;
    }
    // The boulders, each its own.
    const boulders = [[-1.1, 0.4, 0.42], [1.35, -1.6, 0.5], [0.75, -4.2, 0.36], [-1.9, -3.2, 0.3], [2.1, 1.3, 0.28], [-0.5, -6.5, 0.45], [-3.2, -7.5, 0.6]];
    for (const [i, [side, z, size]] of boulders.entries()) {
        const x = middle(z) + side, mesh = stoneMesh(40 + i, 0.2, 260, rock, size);
        const instances = new Float32Array(16);
        instance(instances, 0, i * 1.9, 0.12, 0.08, size, x, landAt(x, z) + size * 0.16, z, [1, 0.98, 0.95, size]);
        const node = scene.createInstancedMesh({ name: `boulder ${i}`, mesh, capacity: 1, instances });
        await hook(node, 'stone', { size: rock.size, fine: 0.3 }, { rock: rock.matter, rock_relief: rock.relief });
        node.hookStill = true;
    }

    // ── a log fallen across the bank ──
    const logAt = { z: -2.6, x: middle(-2.6) + 2.5 }, R = 0.15, L = 4.2;
    const rgba = new Uint8Array(bark.matter.data);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
    const log = scene.createMesh({
        name: 'log', texture: { width: bark.matter.width, height: bark.matter.height, data: rgba }, roughness: 0.88,
        data: grid(1100, 420, (u, v) => {
            // The ends close in over the last of it.
            const s = (u - 0.5) * L, a = v * 2 * Math.PI, end = Math.min(1, (0.5 - Math.abs(u - 0.5)) * L / 0.05);
            const r = Math.sqrt(Math.max(0, end)) * (R * (1 - 0.25 * u) * (1 + 0.1 * noise(s * 1.4, Math.cos(a), Math.sin(a))) + 0.028 * bark.at(v, s / bark.size));
            return { p: [s, r * Math.cos(a), r * Math.sin(a) + 0.07 * noise(s * 0.7, 1, 5)], uv: [v, s / bark.size] };
        }),
    });
    // It lies on the ground under its two ends: the butt up the bank, the tip
    // in the stream.
    const tip = [logAt.x - 1.95, 0, logAt.z + 0.75], butt = [logAt.x + 1.95, 0, logAt.z - 0.75];
    for (const p of [tip, butt]) p[1] = landAt(p[0], p[2]) + 0.07;
    const mid = tip.map((a, i) => (a + butt[i]) / 2), run = butt.map((b, i) => b - tip[i]), flat = Math.hypot(run[0], run[2]);
    const yaw = Math.atan2(-run[2], run[0]) / 2, rise = Math.atan2(run[1], flat) / 2;
    // u runs along +X, the butt at u = 0: turned half round to point it up the bank.
    const qy = [Math.sin(yaw + Math.PI / 2), Math.cos(yaw + Math.PI / 2)], qz = [Math.sin(-rise), Math.cos(-rise)];
    log.position = mid;
    log.quaternion = [qy[0] * qz[0], qy[0] * qz[1], qy[1] * qz[0], qy[1] * qz[1]];

    // ── the water ──
    const water = scene.createMesh({
        name: 'water', color: [0.04, 0.05, 0.03, 0.5], roughness: 0.04, castsShadow: false,
        data: grid(60, 900, (u, v) => {
            const z = (v - 0.5) * 120, across = (u - 0.5) * 2 * (halfWidth(z) + 0.35), x = middle(z) + across;
            const depth = -landAt(x, z);
            return { p: [x, 0, z], uv: [across, z], c: [Math.max(0, depth), smooth(0, 0.24, depth), 0, 1] };
        }),
    });
    await hook(water, 'water', {});

    // ── the morning ──
    const sun = scene.createLight({ type: 'directional', color: [1, 1, 1], intensity: SUN_LUX, castsShadow: true });
    sun.direction = sunDirection(17, 32);
    scene.setAtmosphere({ turbidity: 8, groundAlbedo: [0.09, 0.1, 0.06] });
    scene.setExposure({ mode: 'auto' });
    scene.setToneMap({ mode: 'aces' });
    scene.setMSAA(4);
    scene.setShadowQuality({ pcfTaps: 5 });
    scene.setSSAO({ radius: 0.15, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    const mist = scene.createVolume({ module: await source('mist'), file: 'mist.bk', uniforms: { density: 0.011, height: 2.6, g: 0.72 } });

    return { scene, sun, mist, water, log, groundAt };
}

/** Where the creek is looked at from: an eye and what it looks at, heights over the ground or the water. */
export const VIEWS = {
    bank: { eye: [-2.6, 1.55, 5.2], at: [0.9, 0.1, -2.2], fov: 46 },
    waterline: { eye: [-0.35, 0.32, 3.1], at: [0.55, 0.12, -2.5], fov: 40 },
    stones: { eye: [-1.75, 0.62, 2.1], at: [-1.35, 0.0, 0.75], fov: 36 },
    log: { eye: [0.9, 0.75, -0.5], at: [2.5, 0.3, -2.7], fov: 42 },
    downstream: { eye: [-1.2, 1.5, -5.5], at: [0.6, 0.4, 6], fov: 50 },
};
