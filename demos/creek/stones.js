// stones.js — the creek's stones: a bed of pebbles, the cobbles the floods
// leave in drifts, and the boulders, each its own.
import { grid, hook, Rows } from "/app/build.js";
import { noise, random, middle, landAt, soilAt, pastEdge, smooth } from "/app/land.js";

/** A stone of unit size: a ball knocked about, worn smooth where `worn` is 1. */
export function stoneMesh(seed, worn, rings, rock, size) {
    const s = seed * 13.7, rnd = random(seed * 7919 + 3);
    const flat = 0.5 + 0.3 * rnd(), long = 1.05 + 0.45 * rnd();
    const cuts = Array.from({ length: worn > 0.5 ? 3 : 9 }, () => {
        const a = rnd() * 6.283, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y);
        return [r * Math.cos(a), y, r * Math.sin(a), 0.6 + 0.25 * rnd()];
    });
    return grid(rings * 2, rings, (u, v, out) => {
        const a = u * 2 * Math.PI, b = v * Math.PI;
        const x = Math.sin(b) * Math.cos(a), y = Math.cos(b), z = -Math.sin(b) * Math.sin(a);
        let r = 1 + 0.2 * noise(x * 1.3 + s, y * 1.3, z * 1.3);
        // Broken faces: each cut takes off what stands past its plane, softly.
        for (const c of cuts) {
            const h = (x * c[0] + y * c[1] + z * c[2]) * r - c[3];
            if (h > 0) r -= h * (worn > 0.5 ? 0.45 : 0.88);
        }
        r += (1 - 0.7 * worn) * (0.07 * noise(x * 3.1 + s, y * 3.1, z * 3.1) + 0.03 * noise(x * 7.7, y * 7.7 + s, z * 7.7));
        // The scan's relief, laid from three sides as stone.bk lays its colour.
        if (rock) {
            const wx = Math.abs(x) ** 6, wy = Math.abs(y) ** 6, wz = Math.abs(z) ** 6, q = r * size / rock.size;
            r += 0.05 / size * (wx * rock.at(z * q, y * q) + wy * rock.at(x * q, z * q) + wz * rock.at(x * q, y * q)) / (wx + wy + wz);
        }
        out.p[0] = x * r * long; out.p[1] = y * r * flat; out.p[2] = z * r;
        out.uv[0] = u; out.uv[1] = v;
    });
}

/** The boulders: how far each lies from the channel's middle, its z, its size (m). */
export const BOULDERS = [[-1.1, 0.4, 0.42], [1.35, -1.6, 0.5], [0.75, -4.2, 0.36], [-1.9, -3.2, 0.3], [2.1, 1.3, 0.28], [-0.5, -6.5, 0.45], [-3.2, -7.5, 0.6], [3.4, -5.5, 0.7], [-5.6, 2.5, 0.5], [4.2, 4.4, 0.45], [1.8, 8.5, 0.5]];

// What the glen's rock breaks into: schist greys, rust, slate, pale quartz.
const TONES = [[1.3, 1.28, 1.24], [0.7, 0.7, 0.72], [1.75, 1.4, 1.1], [0.8, 0.9, 1.02], [2.1, 2.04, 1.92], [1.45, 1.05, 0.82], [3.1, 3.0, 2.85]];
const TONE_SHARES = [0.3, 0.5, 0.65, 0.78, 0.9, 0.96, 1];
const toneOf = (r) => TONES[TONE_SHARES.findIndex((s) => r <= s)];

export async function createStones(scene, scans) {
    const rnd = random(20261209);
    const maps = { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter };
    const nodes = [];
    const strew = async (name, rows, seed, worn, rings, reach, uniforms) => {
        const lods = rings.map((n, i) => ({ mesh: stoneMesh(seed, worn, n), minDistance: i ? reach[i - 1] : 0, maxDistance: reach[i], fade: 0.12, castsShadow: i === Math.min(1, rings.length - 1) }));
        const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, capacity: rows.count, instances: rows.data, lods });
        await hook(node, 'stone', uniforms, maps);
        node.hookStill = true;
        nodes.push(node);
    };

    const bed = (x, z, r) => Math.min(landAt(x - r, z), landAt(x + r, z), landAt(x, z - r), landAt(x, z + r));
    const add = (rows, x, z, size, sunk) => {
        const t = toneOf(rnd()), l = 0.8 + 0.4 * rnd();
        rows.add(rnd() * 6.283, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, size, x, bed(x, z, size) + size * sunk, z, t[0] * l, t[1] * l, t[2] * l, size);
    };

    // Pebbles: many small and few large (a power law), thick on the bar and
    // the bed, thinning into the soil.
    const pebbles = Array.from({ length: 5 }, () => new Rows());
    const lay = (n, reach, least, most) => {
        for (let i = 0; i < n; i++) {
            const z = (rnd() - 0.5) * 2 * reach, x = middle(z) - 1.6 + (rnd() - 0.5) * 8.5;
            if (rnd() < soilAt(x, z) * 1.02) continue;
            const size = Math.min(most, least * (1 - rnd()) ** (-1 / 2.3));
            add(pebbles[i % 5], x, z, size, 0.28);
        }
    };
    lay(150000, 8, 0.0075, 0.05);
    lay(60000, 30, 0.016, 0.06);
    for (const [k, rows] of pebbles.entries()) await strew(`pebbles ${k}`, rows, 60 + k, 0.8, [12, 6, 4], [2.5, 7, 45], { size: 0.3, fine: 0.35, moss_share: 0 });

    // Cobbles lie in drifts where the water was quick.
    const cobbles = Array.from({ length: 8 }, () => new Rows());
    for (let i = 0; i < 5200; i++) {
        const z = (rnd() - 0.5) * 90, x = middle(z) + (rnd() - 0.5) * 10;
        const drift = smooth(-0.1, 0.65, noise(x * 0.55, 8.8, z * 0.3));
        if (rnd() > drift * (1 - 0.96 * soilAt(x, z)) * (pastEdge(x, z) < -0.6 ? 0.5 : 1)) continue;
        add(cobbles[i % 8], x, z, 0.035 + 0.16 * rnd() ** 4, 0.15);
    }
    for (const [k, rows] of cobbles.entries()) await strew(`cobbles ${k}`, rows, k + 1, k < 6 ? 0.8 : 0.15, [44, 20, 8], [4, 14, 0], { size: 0.45, fine: 0.5, moss_share: 0.25 });

    for (const [i, [side, z, size]] of BOULDERS.entries()) {
        const rows = new Rows(), x = middle(z) + side;
        rows.add(i * 1.9, 0.12, 0.08, size, x, bed(x, z, size * 0.6) + size * 0.24, z, 1, 0.98, 0.95, size);
        const node = scene.createInstancedMesh({ name: `boulder ${i}`, mesh: stoneMesh(40 + i, 0.2, 220, scans.rock, size), capacity: 1, instances: rows.data });
        await hook(node, 'stone', { size: scans.rock.size, fine: 0.3, moss_share: 0.75 }, maps);
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}
