// stones.js — the creek's stones: a bed of pebbles, the cobbles the floods
// leave in drifts, and the boulders, each its own.
import { hook, unit, Rows } from "/lib/nature/build.js";
import { stoneMesh, stoneNode, layStones } from "/lib/nature/stones.js";
import { layAbout } from "/app/around.js";
import { noise, random, middle, landAt, pastEdge, smooth, HEARTH } from "/app/land.js";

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
    const rnd = random(20261209), hearth = [HEARTH.x, HEARTH.z];
    const maps = { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter };
    const bed = (x, z, r) => Math.min(landAt(x - r, z), landAt(x + r, z), landAt(x, z - r), landAt(x, z + r));
    const add = (rows, x, z, size, sunk) => {
        const t = toneOf(rnd()), l = 0.8 + 0.4 * rnd(), yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.6, roll = (rnd() - 0.5) * 0.6;
        if (Math.hypot(x - HEARTH.x, z - HEARTH.z) < HEARTH.clear * smooth(0.005, 0.03, size) + size) return;
        rows.add(yaw, tilt, roll, size, x, bed(x, z, size) + size * sunk, z, t[0] * l, t[1] * l, t[2] * l, size);
    };

    // The stream's own stones, each sort as far out as one of its stones is a
    // pixel or two across: pebbles, thick on the bar and the bed; cobbles in
    // drifts where the water was quick; stones bedded in the cut bank; and
    // now and then a boulder.
    const PEBBLE = { size: 0.3, fine: 0.35, moss_share: 0, bedded: 1 }, COBBLE = { size: 0.45, fine: 0.5, moss_share: 0.25, bedded: 1 };
    const nodes = await layStones(scene, layAbout, [
        { name: 'grit', sort: 0, kinds: 2, thick: 760, least: 0.0075, most: 0.012, worn: 0.8, rings: [9, 5, 3], reach: [0.9, 2.2, 9], cell: 1, down: 0.7, look: PEBBLE },
        { name: 'pebbles', sort: 0, kinds: 2, thick: 290, least: 0.012, most: 0.021, worn: 0.8, rings: [9, 5, 3], reach: [1.6, 4, 18], cell: 2, down: 0.7, look: PEBBLE },
        { name: 'shingle', sort: 0, kinds: 3, thick: 175, least: 0.021, most: 0.06, worn: 0.8, rings: [12, 6, 3], reach: [2.2, 5.5, 36], cell: 4, down: 0.75, look: PEBBLE },
        { name: 'cobbles', sort: 1, kinds: 6, thick: 8, least: 0.035, most: 0.2, worn: 0.8, rings: [44, 20, 8], reach: [4, 14, 110], cell: 8, look: COBBLE },
        { name: 'banked', sort: 2, kinds: 3, thick: 46, least: 0.018, most: 0.1, worn: 0.5, rings: [24, 12, 6], reach: [4, 12, 60], cell: 4, look: { ...COBBLE, moss_share: 0, earthy: 1, bedded: 0 } },
        { name: 'blocks', sort: 3, kinds: 3, thick: 0.16, least: 0.17, most: 0.75, worn: 0.2, rings: [70, 32, 12], reach: [8, 25, 260], cell: 16, look: { size: scans.rock.size, fine: 0.5, moss_share: 0.6 } },
    ], about, { maps, look: { hearth }, settings: { hearth, clear: HEARTH.clear }, band: 13, wants: (x, z, side) => pastEdge(x + side / 2, z + side / 2) < 5 + side });

    // Rocks come down off the crags, and lie where they stopped.
    const fallen = Array.from({ length: 4 }, () => new Rows());
    for (let i = 0; i < 3200; i++) {
        const r = 8 + 300 * rnd() ** 0.7, a = rnd() * 6.283, x = r * Math.cos(a), z = r * Math.sin(a);
        if (pastEdge(x, z) < 4 || rnd() > 0.12 + smooth(0, 0.6, noise(x / 23, 2.8, z / 23))) continue;
        add(fallen[i % 4], x, z, Math.min(2.4, 0.16 * (1 - rnd()) ** (-1 / 1.7)), 0.1);
    }
    for (const [k, rows] of fallen.entries()) {
        nodes.push(await stoneNode(scene, { name: `fallen ${k}`, rows, seed: 20 + k, worn: 0.1, rings: [36, 16, 7], reach: [9, 35, 0], look: { size: 1.4, fine: 0.6, moss_share: 0.45, hearth }, maps }));
    }

    for (const [i, [side, z, size]] of BOULDERS.entries()) {
        const rows = new Rows(), x = middle(z) + side;
        rows.add(i * 1.9, 0.12, 0.08, size, x, bed(x, z, size * 0.6) + size * 0.24, z, 1, 0.98, 0.95, size);
        const lods = [[180, 0, 2.2], [80, 2.2, 7], [32, 7, 22], [12, 22, 0]].map(([rings, from, to]) => ({
            mesh: stoneMesh(40 + i, 0.2, rings, scans.rock, size), minDistance: from, maxDistance: to, fade: 0.1, castsShadow: rings === 80,
        }));
        const node = scene.createInstancedMesh({ name: `boulder ${i}`, mesh: lods[0].mesh, capacity: 1, instances: rows.data, lods });
        await hook(node, 'stone', { size: scans.rock.size, fine: 0.3, moss_share: 0.75, hearth }, maps);
        mossy.push({ mesh: lods[1].mesh, row: rows.data, holds: mossOn(scans, size, 0.75) });
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}
