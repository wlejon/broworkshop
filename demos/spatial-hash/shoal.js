// shoal.js — thousands of small fish that each keep an eye on their
// neighbours, found with bro.math.SpatialHash3D. The index is rebuilt from
// scratch EVERY frame; a brute-force sample says what the same questions would
// cost without it.
//
// World axes → screen: X → right, Z → down (seen from above). Y is a thin slab
// [-SLAB, +SLAB], so the queries are genuinely 3D while the picture stays flat.
// The world is WIDTH wide and as deep as the window's shape makes it.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (lo, hi) => lo + Math.random() * (hi - lo);

export const WIDTH = 1600, SLAB = 70;
const SPEED = 90;          // world units a second
const SEE = 38;            // how far a fish looks: one radiusQuery each, every frame
const TOO_CLOSE = 20;
// nearest() scans the whole footprint of its cap (no early-out), so its cost
// grows with the cap squared. Fish are far closer together than this.
const NEAR_CAP = 250;

/** Live world: the fish in flat arrays (id == index), the jellyfish, what was found. */
export const world = {
    depth: 1000, count: 0, cell: 40, reach: 90,
    px: new Float32Array(0), py: new Float32Array(0), pz: new Float32Array(0),
    vx: new Float32Array(0), vy: new Float32Array(0), vz: new Float32Array(0),
    jellies: [],
    pointer: null,          // { x, z } or null
    box: null,              // { x0, z0, x1, z1 } or null
    near: [], nearJellies: [], inBox: [], nearest: -1,
    findMs: 0, bruteMs: 0,  // finding everyone's neighbours: with the index, and one against all
};

// The jellyfish have an index of their own: a hash widens EVERY query by the
// largest radius it holds, so big spheres among the fish would make each small
// query scan a region a hundred units wider.
export const fishHash = new bro.math.SpatialHash3D(world.cell);
const JELLY_CELL = 128;
export const jellyHash = new bro.math.SpatialHash3D(JELLY_CELL);

export function setCount(n) {
    const w = world, had = w.count, keep = Math.min(had, n);
    for (const k of ['px', 'py', 'pz', 'vx', 'vy', 'vz']) {
        const a = new Float32Array(n);
        a.set(w[k].subarray(0, keep));
        w[k] = a;
    }
    for (let i = had; i < n; i++) {
        const a = rand(0, TAU);
        w.px[i] = rand(0, WIDTH); w.py[i] = rand(-SLAB, SLAB); w.pz[i] = rand(0, w.depth);
        w.vx[i] = Math.cos(a) * SPEED; w.vz[i] = Math.sin(a) * SPEED; w.vy[i] = rand(-12, 12);
    }
    for (let i = n; i < had; i++) fishHash.remove(i);
    w.count = n;
}

/** The size of the index's squares. */
export function setCell(size) { world.cell = size; fishHash.reset(size); }

/** The world is as deep as the picture is tall; fish outside come in at the other side. */
export function setDepth(depth) {
    world.depth = depth;
    if (world.jellies.length) return;
    for (let i = 0; i < 6; i++) {
        world.jellies.push({ x: rand(120, WIDTH - 120), y: rand(-SLAB, SLAB), z: rand(120, depth - 120), r: rand(40, 85), vx: rand(-24, 24), vz: rand(-24, 24) });
    }
}

export function rebuild() {
    const { px, py, pz, count, jellies } = world;
    fishHash.clear();
    for (let i = 0; i < count; i++) fishHash.insert(px[i], py[i], pz[i], i);
    jellyHash.clear();
    jellies.forEach((j, i) => jellyHash.insertSphere(j.x, j.y, j.z, j.r, i));
}

/** The same answer as fishHash.radiusQuery, by asking every fish. */
export function bruteRadius(x, y, z, r) {
    const { px, py, pz, count } = world, out = [], r2 = r * r;
    for (let i = 0; i < count; i++) {
        const dx = px[i] - x, dy = py[i] - y, dz = pz[i] - z;
        if (dx * dx + dy * dy + dz * dz <= r2) out.push(i);
    }
    return out;
}

// Each fish keeps off the ones that crowd it and turns the way the others go.
function steer(dt) {
    const { px, py, pz, vx, vy, vz, count } = world, close2 = TOO_CLOSE * TOO_CLOSE;
    for (let i = 0; i < count; i++) {
        const x = px[i], y = py[i], z = pz[i];
        const ids = fishHash.radiusQuery(x, y, z, SEE);
        let ax = 0, ay = 0, az = 0, wx = 0, wz = 0;
        const n = ids.length;
        for (let k = 0; k < n; k++) {
            const j = ids[k];
            if (j === i) continue;
            wx += vx[j]; wz += vz[j];
            const dx = x - px[j], dy = y - py[j], dz = z - pz[j], d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < close2 && d2 > 1e-4) { ax += dx / d2; ay += dy / d2; az += dz / d2; }
        }
        vx[i] += ax * 700 * dt; vy[i] += ay * 500 * dt; vz[i] += az * 700 * dt;
        if (n > 1) {
            vx[i] += (wx / (n - 1) - vx[i]) * 1.6 * dt;
            vz[i] += (wz / (n - 1) - vz[i]) * 1.6 * dt;
        }
    }
}

function move(dt) {
    const { px, py, pz, vx, vy, vz, count, jellies, depth } = world;
    for (let i = 0; i < count; i++) {
        const speed = Math.hypot(vx[i], vz[i]) || 1, f = (speed + (SPEED - speed) * 0.1) / speed;
        vx[i] *= f; vz[i] *= f;
        vy[i] = clamp(vy[i] - py[i] * 0.4 * dt, -25, 25);
        px[i] = (px[i] + vx[i] * dt + WIDTH) % WIDTH;
        pz[i] = (pz[i] + vz[i] * dt + depth) % depth;
        py[i] = clamp(py[i] + vy[i] * dt, -SLAB, SLAB);
    }
    for (const j of jellies) {
        j.x += j.vx * dt; j.z += j.vz * dt;
        if (j.x < j.r || j.x > WIDTH - j.r) j.vx *= -1;
        if (j.z < j.r || j.z > depth - j.r) j.vz *= -1;
        j.x = clamp(j.x, j.r, WIDTH - j.r); j.z = clamp(j.z, j.r, Math.max(j.r, depth - j.r));
    }
}

/** What is near the pointer, which fish is nearest it, and who is in the box. */
export function look() {
    const w = world, p = w.pointer, b = w.box;
    w.near = p ? fishHash.radiusQuery(p.x, 0, p.z, w.reach) : [];
    w.nearJellies = p ? jellyHash.radiusQuery(p.x, 0, p.z, w.reach) : [];
    w.nearest = p ? fishHash.nearest(p.x, 0, p.z, NEAR_CAP) : -1;
    w.inBox = b ? fishHash.queryAABB(Math.min(b.x0, b.x1), -SLAB, Math.min(b.z0, b.z1), Math.max(b.x0, b.x1), SLAB, Math.max(b.z0, b.z1)) : [];
}

const smooth = (was, now) => (was ? was + (now - was) * 0.05 : now);

/** One frame: index everyone, steer by neighbours, move. dt 0 only looks. */
export function step(dt) {
    const w = world;
    const t0 = performance.now();
    rebuild();
    if (dt > 0) {
        steer(dt);
        const t1 = performance.now();
        w.findMs = smooth(w.findMs, t1 - t0);
        // A full brute pass is the O(n²) cost being avoided: a few questions
        // are timed and counted for everyone.
        const asked = clamp(Math.round(24000 / w.count), 1, w.count);
        for (let i = 0; i < asked; i++) bruteRadius(w.px[i], w.py[i], w.pz[i], SEE);
        w.bruteMs = smooth(w.bruteMs, (performance.now() - t1) / asked * w.count);
        move(dt);
    }
    look();
}
