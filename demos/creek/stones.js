// stones.js — the creek's stones: a bed of pebbles, the cobbles the floods
// leave in drifts, and the boulders, each its own.
import { grid, hook, unit, Rows } from "/lib/nature/build.js";
import { layAbout } from "/app/around.js";
import { noise, random, middle, landAt, pastEdge, smooth, HEARTH } from "/app/land.js";

/** A stone of unit size: a ball knocked about, worn smooth where `worn` is 1, as far down it as `down` (0..1). */
export function stoneMesh(seed, worn, rings, rock, size, down = 1) {
    const s = seed * 13.7, rnd = random(seed * 7919 + 3);
    const flat = 0.5 + 0.3 * rnd(), long = 1.05 + 0.45 * rnd();
    const cuts = Array.from({ length: worn > 0.5 ? 3 : 9 }, () => {
        const a = rnd() * 6.283, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y);
        return [r * Math.cos(a), y, r * Math.sin(a), 0.6 + 0.25 * rnd()];
    });
    return grid(rings * 2, rings, (u, v, out) => {
        const a = u * 2 * Math.PI, b = v * down * Math.PI;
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

/** How surely moss is at a place on a stone `size` m big and of tone 1, as stone.bk has it. */
const mossOn = ({ rock, moss }, size, share) => ({ p, n, at }) => {
    const own = 37 + 91 * size, [x, y, z] = at.map((a, i) => a * size / rock.size + own * [1, 0.37, 0.71][i]);
    const w = unit(at).map((a) => Math.abs(a) ** 6), high = (w[0] * rock.at(z, y) + w[1] * rock.at(x, z) + w[2] * rock.at(x, y)) / (w[0] + w[1] + w[2]);
    const u = x * rock.size, v = z * rock.size, hold = n[1] * 0.9 + 1.4 * moss.broad(u / 2.3, v / 2.3) - 0.5 * high + share - 1;
    return smooth(0.3, 0.6, hold + 0.35 * moss.at(u / 0.5, v / 0.5)) * smooth(0.1, 0.26, p[1]);
};

/**
 * The stones; what follows the eye is added to `about`, functions of where it
 * is, and where moss grows on the boulders to `mossy` (moss.js).
 */
export async function createStones(scene, scans, about, mossy) {
    const rnd = random(20261209);
    const maps = { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter };
    const nodes = [];
    const strew = async (name, rows, seed, worn, rings, reach, uniforms, down = 1) => {
        const lods = rings.map((n, i) => ({ mesh: stoneMesh(seed, worn, n, null, 0, down), minDistance: i ? reach[i - 1] : 0, maxDistance: reach[i], fade: 0.12, castsShadow: i === Math.min(1, rings.length - 1) }));
        const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, lods, ...(rows ? { capacity: rows.count, instances: rows.data } : { capacity: 1 }) });
        await hook(node, 'stone', { ...uniforms, hearth: [HEARTH.x, HEARTH.z] }, maps);
        node.hookStill = true;
        nodes.push(node);
        return node;
    };

    const bed = (x, z, r) => Math.min(landAt(x - r, z), landAt(x + r, z), landAt(x, z - r), landAt(x, z + r));
    const add = (rows, x, z, size, sunk) => {
        const t = toneOf(rnd()), l = 0.8 + 0.4 * rnd(), yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.6, roll = (rnd() - 0.5) * 0.6;
        if (Math.hypot(x - HEARTH.x, z - HEARTH.z) < HEARTH.clear * smooth(0.005, 0.03, size) + size) return;
        rows.add(yaw, tilt, roll, size, x, bed(x, z, size) + size * sunk, z, t[0] * l, t[1] * l, t[2] * l, size);
    };

    // The stream's own stones, laid about the eye (lay.bk's k_stones), each
    // sort as far out as one of its stones is a pixel or two across:
    // pebbles, thick on the bar and the bed; cobbles in drifts where the
    // water was quick; stones bedded in the cut bank; and now and then a
    // boulder. `thick` is how many a square metre, of `kinds` shapes.
    const PEBBLE = { size: 0.3, fine: 0.35, moss_share: 0, bedded: 1 }, COBBLE = { size: 0.45, fine: 0.5, moss_share: 0.25, bedded: 1 };
    const SORTS = [
        { name: 'grit', sort: 0, kinds: 2, thick: 760, least: 0.0075, most: 0.012, worn: 0.8, rings: [9, 5, 3], reach: [0.9, 2.2, 9], cell: 1, down: 0.7, look: PEBBLE },
        { name: 'pebbles', sort: 0, kinds: 2, thick: 290, least: 0.012, most: 0.021, worn: 0.8, rings: [9, 5, 3], reach: [1.6, 4, 18], cell: 2, down: 0.7, look: PEBBLE },
        { name: 'shingle', sort: 0, kinds: 3, thick: 175, least: 0.021, most: 0.06, worn: 0.8, rings: [12, 6, 3], reach: [2.2, 5.5, 36], cell: 4, down: 0.75, look: PEBBLE },
        { name: 'cobbles', sort: 1, kinds: 6, thick: 8, least: 0.035, most: 0.2, worn: 0.8, rings: [44, 20, 8], reach: [4, 14, 110], cell: 8, look: COBBLE },
        { name: 'banked', sort: 2, kinds: 3, thick: 46, least: 0.018, most: 0.1, worn: 0.5, rings: [24, 12, 6], reach: [4, 12, 60], cell: 4, look: { ...COBBLE, moss_share: 0, earthy: 1, bedded: 0 } },
        { name: 'blocks', sort: 3, kinds: 3, thick: 0.16, least: 0.17, most: 0.75, worn: 0.2, rings: [70, 32, 12], reach: [8, 25, 260], cell: 16, look: { size: scans.rock.size, fine: 0.5, moss_share: 0.6 } },
    ];
    for (const [s, { name, sort, kinds, thick, least, most, worn, rings, reach, cell, down, look }] of SORTS.entries()) {
        for (let k = 0; k < kinds; k++) {
            const seed = 10 * s + k + 1, node = await strew(`${name} ${k}`, null, 60 + seed, worn, rings, reach, look, down);
            node.castsShadow = most > 0.02;
            about.push(layAbout(node, {
                kernel: 'k_stones', cell, per: Math.max(1, Math.round(thick * cell * cell / kinds)), reach: reach.at(-1) * 1.05, band: 13,
                settings: { seed, sort, least, most, hearth: [HEARTH.x, HEARTH.z], clear: HEARTH.clear },
                wants: (x, z, side) => pastEdge(x + side / 2, z + side / 2) < 5 + side,
            }));
        }
    }

    // Rocks come down off the crags, and lie where they stopped.
    const fallen = Array.from({ length: 4 }, () => new Rows());
    for (let i = 0; i < 3200; i++) {
        const r = 8 + 300 * rnd() ** 0.7, a = rnd() * 6.283, x = r * Math.cos(a), z = r * Math.sin(a);
        if (pastEdge(x, z) < 4 || rnd() > 0.12 + smooth(0, 0.6, noise(x / 23, 2.8, z / 23))) continue;
        add(fallen[i % 4], x, z, Math.min(2.4, 0.16 * (1 - rnd()) ** (-1 / 1.7)), 0.1);
    }
    for (const [k, rows] of fallen.entries()) await strew(`fallen ${k}`, rows, 20 + k, 0.1, [36, 16, 7], [9, 35, 0], { size: 1.4, fine: 0.6, moss_share: 0.45 });

    for (const [i, [side, z, size]] of BOULDERS.entries()) {
        const rows = new Rows(), x = middle(z) + side;
        rows.add(i * 1.9, 0.12, 0.08, size, x, bed(x, z, size * 0.6) + size * 0.24, z, 1, 0.98, 0.95, size);
        const lods = [[180, 0, 2.2], [80, 2.2, 7], [32, 7, 22], [12, 22, 0]].map(([rings, from, to]) => ({
            mesh: stoneMesh(40 + i, 0.2, rings, scans.rock, size), minDistance: from, maxDistance: to, fade: 0.1, castsShadow: rings === 80,
        }));
        const node = scene.createInstancedMesh({ name: `boulder ${i}`, mesh: lods[0].mesh, capacity: 1, instances: rows.data, lods });
        await hook(node, 'stone', { size: scans.rock.size, fine: 0.3, moss_share: 0.75, hearth: [HEARTH.x, HEARTH.z] }, maps);
        mossy.push({ mesh: lods[1].mesh, row: rows.data, holds: mossOn(scans, size, 0.75) });
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}
