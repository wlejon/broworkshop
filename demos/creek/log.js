// log.js — a spruce blown over long ago, its roots torn up on the cut bank
// and its top broken off in the stream: the trunk, the stubs of its dead
// boughs, and the plate of roots with the earth still in it.
import { grid, hook, Soup, unit, cross } from "/lib/nature/build.js";
import { noise, random, smooth, middle, landAt } from "/app/land.js";

const R = 0.14, LENGTH = 4.1;

/** Where it lies: its broken tip and its butt, and the way across and down from it. */
function lie() {
    const z0 = -2.6, x0 = middle(z0) + 2.3;
    const tip = [x0 - 2.75, 0, z0 + 1.35], butt = [x0 + 1.15, 0, z0 - 0.55];
    tip[1] = landAt(tip[0], tip[2]) + 0.1;
    butt[1] = landAt(butt[0], butt[2]) + 0.2;
    // It rests on the bank's crest, not through it.
    let under = 0;
    for (let t = 0; t <= 1; t += 0.05) under = Math.max(under, landAt(tip[0] + (butt[0] - tip[0]) * t, tip[2] + (butt[2] - tip[2]) * t) + 0.08 - tip[1] - (butt[1] - tip[1]) * t);
    tip[1] += 0.6 * under;
    butt[1] += under;
    const axis = butt.map((b, i) => b - tip[i]), d = unit(axis), side = unit([-d[2], 0, d[0]]);
    return { tip, d, side, down: cross(d, side), len: Math.hypot(...axis) };
}

const ROOTS = 11;
const rootWay = (i) => (i + 0.6 * noise(i * 3.7, 1.1, 8)) / ROOTS * 6.283;

/** The trunk `s` m up from its tip and at `a` round it: its radius. */
function girth(s, a, bark, v) {
    const ca = Math.cos(a), sa = Math.sin(a), on = s / LENGTH;
    const knot = Math.max(0, 1 - Math.hypot((s - 2.7) / 0.11, (v - 0.2) / 0.07)) + Math.max(0, 1 - Math.hypot((s - 1.3) / 0.09, (v - 0.4) / 0.06));
    // Toward the butt it swells, in ribs that run out into the roots.
    const near = Math.exp(-Math.max(0, LENGTH - s) / 0.2), rib = 0.5 + 0.5 * Math.cos(a * 5 + 1);
    return R * (0.72 + 0.4 * on) * (1 + 0.12 * noise(s * 1.4, ca, sa)) * (1 + near * (0.35 + 0.75 * rib)) + 0.022 * bark.at(v, s / bark.size) + 0.035 * knot;
}

const bowAt = (s) => 0.06 * Math.sin(s / LENGTH * 3.1) + 0.03 * noise(s * 0.9, 1, 5);

function trunkMesh(at, bark, along, round) {
    return grid(along, round, (u, v, o) => {
        // s along it, its first few rows drawn in over the broken end.
        const a = v * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), end = Math.min(1, u / 0.02), on = Math.max(0, (u - 0.02) / 0.98);
        // It snapped: one side long and splintered, the other short.
        const torn = 0.16 * smooth(-0.6, 0.9, Math.cos(a - 0.9)) + 0.05 * noise(ca * 2.6, sa * 2.6, 3.3) + 0.045 * Math.max(0, noise(ca * 9, sa * 9, 1.7));
        const s = on * LENGTH - torn * (1 - on) ** 14, r = end * girth(s, a, bark, v);
        const deep = (1 - end) * (0.05 + 0.1 * noise(ca * end * 5, sa * end * 5, 2.5));
        at(s + deep, r * ca + bowAt(s), r * sa, o.p);
        o.uv[0] = v; o.uv[1] = s / bark.size;
        o.c[0] = Math.max(1 - end, smooth(0.4, 0.62, noise(s * 1.1, ca * 0.9, sa * 0.9) + 0.3 * noise(s * 4, ca * 2.2, sa * 2.2)) * smooth(LENGTH, LENGTH - 0.6, s));
        o.c[1] = end < 1 ? 1 : 0; o.c[2] = end;
        o.c[3] = 0.6 * smooth(LENGTH - 0.35, LENGTH, s);
    });
}

/**
 * Its dead boughs, snapped short, and its roots: tubes of `sides`,
 * the finest left out of the coarse ones. Added to `boughs`, for each long
 * bough, its `line` and three places `along` the trunk from it.
 */
function limbsMesh(at, bark, sides, fine, boughs) {
    const rnd = random(4410), out = new Soup();
    // Out from `p`, at first along `way`, wandering and bending by `bend`.
    const limb = (p, way, len, r0, { wander, bend, taper, earth, bare, steps, forks = 0, keep = true, snapped = false, collar = 0 }) => {
        const line = [p], radii = [r0], own = rnd() * 90;
        let q = p, dir = way;
        for (let k = 1; k <= steps; k++) {
            const t = k / steps;
            dir = unit(dir.map((x, j) => x + (collar && k < 3 ? 0 : wander) * noise(own + 11 * j, t * 2.6, 2.2) + bend[j] / steps));
            q = q.map((x, j) => x + dir[j] * len / steps);
            line.push(q);
            radii.push(r0 * (1 - taper * t) * (1 + 0.16 * noise(own, t * 7, 4.1)));
        }
        if (snapped) {
            // Swollen where it leaves the trunk, and broken off slantwise: a
            // splinter standing on one side.
            radii[0] *= 1.7;
            const side = unit([noise(own, 1, 2) + 0.2, noise(own, 3, 4), noise(own, 5, 6)]), r = radii[steps];
            for (const [on, off, w] of [[0.12, 0.12, 0.9], [0.55, 0.3, 0.62], [0.95, 0.5, 0.3], [1.15, 0.55, 0.08]]) {
                line.push(q.map((x, j) => x + (dir[j] * on + side[j] * off) * r));
                radii.push(r * w);
            }
        }
        if (collar) {
            // The trunk grown out round its foot, rough as the trunk is: `collar` m of it.
            const on = way;
            let past = 1;
            while (past < steps - 1 && Math.hypot(...line[past].map((x, j) => x - p[j])) < 1.9 * collar) past++;
            const grown = [[0, 2.6], [0.75, 2.5], [0.92, 2], [1.05, 1.55], [1.2, 1.25], [1.45, 1.08]];
            line.splice(0, past, ...grown.map(([k]) => p.map((x, j) => x + on[j] * collar * k)));
            radii.splice(0, past, ...grown.map(([, w]) => r0 * w));
        }
        if (keep) out.tube(line, radii, sides, bark.size, (t) => [collar ? bare * smooth(0.12, 0.5, t) : bare, 0, 1, earth * (1 - 0.55 * t)]);
        if (collar) boughs.push({ line });
        for (let f = 0; f < forks; f++) {
            const k = 1 + Math.floor((0.25 + 0.65 * rnd()) * (steps - 1)), on = unit(line[k].map((x, j) => x - line[k - 1][j])), turn = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
            limb(line[k], unit(on.map((x, j) => x + 1.7 * turn[j])), len * (0.3 + 0.35 * rnd()), radii[k] * (0.35 + 0.3 * rnd()), { wander, bend, taper: 0.85, earth, bare, steps: Math.max(3, steps >> 1), forks: forks > 2 ? 1 : 0, keep: fine || radii[k] > 0.012 });
        }
    };
    const dirOf = (c, s, along) => { const a = [0, 0, 0], b = [0, 0, 0]; at(0, 0, 0, a); at(along, c, s, b); return unit(b.map((x, j) => x - a[j])); };

    // Boughs, in the whorls a spruce grows them in, most gone at the collar.
    for (let s = 0.35; s < LENGTH - 0.7; s += 0.2 + 0.12 * rnd()) {
        for (let k = 0; k < 4; k++) {
            const a = k * 1.571 + s * 2.1 + rnd() * 0.8, held = rnd(), long = held < 0.55 ? 0.02 + 0.05 * rnd() : held < 0.84 ? 0.04 + 0.14 * rnd() ** 2 : 0.3 + 0.45 * rnd();
            // (What pointed down it fell on.)
            if (Math.sin(a) > 0.2 && long > 0.07) continue;
            const bough = long > 0.25, around = girth(s, a, bark, (a / 6.283) % 1), r = (bough ? 0.45 : 0.82) * around, p = [0, 0, 0], r0 = bough ? 0.007 + 0.011 * rnd() : 0.004 + 0.006 * rnd();
            at(s, r * Math.cos(a) + bowAt(s), r * Math.sin(a), p);
            limb(p, dirOf(Math.cos(a), Math.sin(a), -0.35), long + 0.18 * r, r0, { wander: bough ? 0.3 : 0.1, bend: [0, bough ? -0.5 : -0.1, 0], taper: bough ? 0.8 : 0.3, earth: 0, bare: long > 0.07 ? 0.8 : 0.4, steps: bough ? 11 : 4, forks: bough ? 7 : 0, keep: fine || !bough || r0 > 0.011, snapped: !bough, collar: bough ? 0.55 * around : 0 });
            if (bough) boughs.at(-1).along = [0.07, 0.17, 0.27].map((on) => { const q = [0, 0, 0], l = girth(s + on, a, bark, (a / 6.283) % 1) + 0.012; at(s + on, l * Math.cos(a) + bowAt(s + on), l * Math.sin(a), q); return q; });
        }
    }
    // Roots, out flat as they lay under the turf: stout ones off the ribs,
    // forking, and thin ones between.
    for (let i = 0; i < ROOTS; i++) {
        const a = rootWay(i), c = Math.cos(a), s = Math.sin(a), p = [0, 0, 0];
        at(LENGTH - 0.04, 0.1 * c + bowAt(LENGTH), 0.1 * s, p);
        limb(p, dirOf(c, s, 0.1 * rnd()), 0.42 + 0.4 * rnd(), 0.032 + 0.022 * rnd(), { wander: 0.22, bend: [0, -0.1, 0], taper: 0.8, earth: 0.75, bare: 0, steps: 14, forks: 6 });
    }
    // And across the earth's face, in and out of it.
    for (let i = 0; i < 26; i++) {
        const a = rnd() * 6.283, r = 0.16 * rnd(), w = a + (rnd() - 0.5) * 1.6, p = [0, 0, 0], r0 = 0.005 + 0.012 * rnd() ** 2;
        at(LENGTH + 0.105 + 0.025 * rnd(), r * Math.cos(a), r * Math.sin(a), p);
        limb(p, dirOf(Math.cos(w), Math.sin(w), 0.12 * (rnd() - 0.5)), 0.28 + 0.4 * rnd(), r0, { wander: 0.3, bend: [0, -0.2, 0], taper: 0.7, earth: 0.6, bare: 0, steps: 12, forks: 3, keep: fine || r0 > 0.011 });
    }
    for (let i = 0; fine && i < 130; i++) {
        const a = rnd() * 6.283, r = 0.12 + 0.36 * Math.sqrt(rnd()), p = [0, 0, 0];
        at(LENGTH + 0.03 + 0.09 * rnd(), r * Math.cos(a), r * Math.sin(a), p);
        limb(p, dirOf(Math.cos(a), Math.sin(a), 0.9 * rnd()), 0.08 + 0.26 * rnd() ** 2, 0.0012 + 0.003 * rnd() ** 2, { wander: 0.5, bend: [0, -1.5, 0], taper: 0.7, earth: 0.5, bare: 0, steps: 8 });
    }
    return out.mesh();
}

/** The earth held between the roots: a ragged cake, hollow where it has been washed out. */
function earthMesh(at, litter, rings, round) {
    return grid(rings * 2, round, (u, v, o) => {
        const a = v * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
        // u: out over its face to the rim, and back in behind to the trunk.
        const out = 1 - Math.abs(2 * u - 1), face = u < 0.5 ? 1 : -1;
        const rim = 0.36 * (1 + 0.5 * noise(ca * 1.7, sa * 1.7, 6.1) + 0.35 * noise(ca * 5, sa * 5, 2.4) + 0.14 * noise(ca * 17, sa * 17, 9.4)), r = rim * Math.sin(out * 1.571);
        // (Clods: creased between, not waved.)
        const clod = (k, at3) => 0.5 - Math.abs(noise(r * ca * k, r * sa * k, at3)) * 1.6;
        const x = r * ca, y = r * sa, lump = 0.04 * noise(x * 5, y * 5, 1.3 + face) + 0.05 * clod(9, 7.7) + 0.028 * clod(23, 3.3) + 0.016 * clod(57, 5.1) + 0.2 * (litter.at(x / 0.6, y / 0.6) * 0.1);
        at(LENGTH + 0.05 + (face * (0.05 + lump) * Math.sqrt(Math.max(0, 1 - out ** 4))), x, y, o.p);
        o.uv[0] = x; o.uv[1] = y;
        o.c[0] = 0; o.c[1] = 0; o.c[2] = 1; o.c[3] = 1;
    });
}

/** Where the wet gathers along its underside: [x, y, z] each. */
export function dripsOf() {
    const rnd = random(61), { tip, d, side, down, len } = lie(), places = [];
    for (let s = 0.25; s < LENGTH - 0.5; s += 0.15 + 0.4 * rnd()) {
        const r = R * (0.72 + 0.4 * s / LENGTH) * 1.04;
        places.push(tip.map((v, i) => v + d[i] * s * len / LENGTH + side[i] * (bowAt(s) + (rnd() - 0.5) * 0.05) + down[i] * r));
    }
    return places;
}

/** The log, with its long dead boughs (`boughs`, limbsMesh); where moss grows on it is added to `mossy` (moss.js). */
export async function createLog(scene, scans, mossy) {
    const { bark, moss, litter } = scans, { tip, d, side, down, len } = lie(), boughs = [];
    /** The place s m along it, x across and y down from its heart. */
    const at = (s, x, y, p) => { for (let i = 0; i < 3; i++) p[i] = tip[i] + d[i] * s * len / LENGTH + side[i] * x + down[i] * y; };
    const shape = (along, round, sides, rings) => Mesh.merge([trunkMesh(at, bark, along, round), limbsMesh(at, bark, sides, sides > 4, sides === 10 ? boughs : []),earthMesh(at, litter, rings, round)]);
    const row = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1]);
    // (As log.bk has it.)
    const over = (uv) => [0.88 * Math.abs(uv[0] - 0.5), uv[1] * bark.size];
    mossy.push({ mesh: trunkMesh(at, bark, 320, 72), row, over, holds: ({ p, n, color, uv }) => {
        const bare = smooth(0.35, 0.65, color[0] - 0.3 * bark.at(uv[0], uv[1])), q = over(uv);
        const hold = n[1] * 0.7 + 1.5 * moss.broad(q[0] / 1.9, q[1] / 1.9) + 2.4 * moss.broad(q[1] / 2.9 + 0.37, q[0] / 2.9) + 0.35 * moss.at(q[0] / 0.4, q[1] / 0.4);
        return smooth(0.45, 0.75, hold) * smooth(0.1, 0.25, p[1]) * (1 - bare) * (1 - smooth(0.1, 0.5, color[3]));
    } });
    const node = scene.createInstancedMesh({
        name: 'log', doubleSided: true, capacity: 1, instances: row,
        lods: [[700, 200, 10, 90, 0, 3], [320, 72, 9, 36, 3, 8], [120, 24, 3, 8, 8, 0]].map(([along, round, sides, rings, from, to]) => ({ mesh: shape(along, round, sides, rings), minDistance: from, maxDistance: to, fade: 0.1, castsShadow: round === 72 })),
    });
    node.hookStill = true;
    await hook(node, 'log', { fine: 0.5, size: bark.size }, { bark: bark.matter, bark_relief: bark.relief, moss: moss.matter, soil: litter.matter });
    return Object.assign(node, { boughs });
}
