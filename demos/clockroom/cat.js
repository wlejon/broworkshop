// cat.js — the room's cat, asleep in a ring on the blankets: its shape is
// limbs run into one another and meshed, and its coat (cat.bk) is hair stood
// on that in shells. It breathes, now and then an ear goes, and now and then
// (or when a clock strikes) it lifts its head and looks about, and settles again.
import { hook } from "/lib/nature/build.js";

const CELL = 0.0032, LOW = [-0.200, -0.010, -0.190], DIMS = [126, 60, 120];
/** Shells of hair, and how long it is at its longest (m). */
const SHELLS = 16, HAIR = 0.011;

/** Its head: where it is, which way it looks, what is its left and its top (cat.bk has its face by them). */
const HEAD = (() => {
    const on = [0.36, -0.20, 0.91], l = Math.hypot(...on), f = on.map((v) => v / l), w = Math.hypot(f[2], f[0]), side = [f[2] / w, 0, -f[0] / w];
    return { at: [-0.050, 0.077, 0.083], on: f, side, up: [f[1] * side[2] - f[2] * side[1], f[2] * side[0] - f[0] * side[2], f[0] * side[1] - f[1] * side[0]] };
})();
const face = (a, b, c) => HEAD.at.map((v, i) => v + a * HEAD.side[i] + b * HEAD.up[i] + c * HEAD.on[i]);

const R = 0.102, spine = (a, y, r = R) => [r * Math.cos(a), y, r * Math.sin(a)];
/** Its limbs: [from, to, radius at each, what of it is: 0 its body, 1 head, 2 ears, 3 paws, 4 tail]. */
function limbs() {
    const out = [], run = (points, what) => { for (let i = 1; i < points.length; i++) out.push([points[i - 1][0], points[i][0], points[i - 1][1], points[i][1], what]); };
    // Its back goes round from the haunch, at the right, behind, to the neck at the left.
    const back = [];
    // (Highest and broadest at the haunch, lower over the ribs, rising a
    // little to the shoulder before the neck: not a ring of even thickness.)
    const girth = (t) => 0.071 - 0.013 * Math.sin(Math.PI * Math.min(t / 0.8, 1)) + 0.006 * Math.exp(-(((t - 0.8) / 0.08) ** 2)) - 0.018 * t ** 4;
    for (let k = 0; k <= 16; k++) { const t = k / 16, a = 0.35 - t * 3.75; back.push([spine(a, 0.062 + 0.004 * Math.sin(Math.PI * t), R - 0.004 * t), girth(t)]); }
    run(back, 0);
    // Its belly and chest, curled in under the back: a sleeping cat's ring
    // has no hole in it.
    run([[[0.034, 0.040, 0.006], 0.056], [[-0.034, 0.046, 0.030], 0.044]], 0);
    // The thigh, folded, over the near side; its foot under its chin.
    run([[[0.094, 0.066, 0.016], 0.056], [[0.066, 0.056, 0.076], 0.052]], 0);
    run([[[0.050, 0.030, 0.104], 0.026], [[0.004, 0.018, 0.122], 0.0165], [[-0.026, 0.014, 0.124], 0.0150]], 3);
    run([[[-0.088, 0.034, 0.072], 0.028], [[-0.066, 0.020, 0.112], 0.0175], [[-0.030, 0.016, 0.104], 0.0155]], 3);
    // Its head laid on them, looking out.
    run([[[-0.094, 0.066, 0.030], 0.045], [HEAD.at.map((v, i) => v - 0.020 * HEAD.on[i]), 0.037]], 0);
    run([[face(0, 0.004, -0.008), 0.0405], [face(0, -0.002, 0.012), 0.0345]], 1);
    for (const s of [-1, 1]) {
        run([[face(0.017 * s, -0.010, 0.010), 0.0215], [face(0.0085 * s, -0.0145, 0.0320), 0.0125]], 1);
        // (An ear is a thin cone of skin, wide at its root and come to a point: a fan of thin limbs from along its root to its tip.)
        for (const q of [0, 1, 2, 3, 4]) run([[face((0.012 + 0.0045 * q) * s, 0.029 - 0.002 * q, 0.003 - 0.0028 * Math.abs(q - 2)), 0.0042], [face(0.0262 * s, 0.0605, 0.004), 0.0012]], 2);
    }
    run([[face(0, 0.004, 0.026), 0.0130], [face(0, -0.0065, 0.0425), 0.0062]], 1);
    // Its tail, round the front of it all.
    const tail = [];
    for (let k = 0; k <= 9; k++) { const t = k / 9, a = 0.05 + 1.92 * t; tail.push([[(0.145 + 0.012 * Math.sin(Math.PI * t)) * Math.cos(a), 0.022 - 0.004 * t, (0.145 + 0.012 * Math.sin(Math.PI * t)) * Math.sin(a)], 0.0205 - 0.0065 * t]); }
    run(tail, 4);
    return out;
}

const soft = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };

function shape() {
    const parts = limbs().map(([a, b, ra, rb, what]) => { const d = b.map((v, i) => v - a[i]); return { a, d, ll: 1 / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), ra, dr: rb - ra, what, k: what === 2 ? 0.007 : what === 1 ? 0.014 : what === 3 || what === 4 ? 0.012 : 0.030 }; });
    const off = (p, x, y, z) => { const u = x - p.a[0], v = y - p.a[1], w = z - p.a[2], t = Math.min(1, Math.max(0, (u * p.d[0] + v * p.d[1] + w * p.d[2]) * p.ll)); return Math.hypot(u - t * p.d[0], v - t * p.d[1], w - t * p.d[2]) - p.ra - t * p.dr; };
    const at = (x, y, z) => { let d = 1; for (const p of parts) d = soft(d, off(p, x, y, z), p.k); return -soft(y, -d, 0.004); };
    const [nx, ny, nz] = DIMS, values = new Float32Array(nx * ny * nz);
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) values[q] = at(LOW[0] + i * CELL, LOW[1] + j * CELL, LOW[2] + k * CELL);
    const mesh = Mesh.surfaceNets(values, nx, ny, nz, 0), p = new Float32Array(mesh.positions), n = new Float32Array(p.length), what = new Float32Array(p.length / 3);
    for (let i = 0; i < p.length; i += 3) {
        const [x, y, z] = [0, 1, 2].map((a) => (p[i + a] = LOW[a] + CELL * p[i + a])), e = 0.0025;
        const g = [at(x + e, y, z) - at(x - e, y, z), at(x, y + e, z) - at(x, y - e, z), at(x, y, z + e) - at(x, y, z - e)], l = Math.hypot(...g) || 1;
        n.set(g.map((v) => v / l), i);
        let best = 1;
        for (const part of parts) { const d = off(part, x, y, z); if (d < best) { best = d; what[i / 3] = part.what; } }
    }
    return { p, n, what, indices: new Uint32Array(mesh.indices) };
}

/** `here` is the place it lies (stuff.js), it facing +z. */
export async function createCat(scene, here, { field }) {
    const { p, n, what, indices } = shape(), count = p.length / 3;
    // (Wound so that its outside is its front.)
    const a = [...indices.subarray(0, 3)].map((i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]]), u = a[1].map((v, i) => v - a[0][i]), w = a[2].map((v, i) => v - a[0][i]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (f[0] * n[3 * indices[0]] + f[1] * n[3 * indices[0] + 1] + f[2] * n[3 * indices[0] + 2] < 0) for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i + 1]] = [indices[i + 1], indices[i]];
    const layer = (from, to) => {
        const m = to - from, positions = new Float32Array(3 * count * m), normals = new Float32Array(3 * count * m), colors = new Float32Array(4 * count * m), index = new Uint32Array(indices.length * m);
        for (let s = 0; s < m; s++) {
            positions.set(p, 3 * count * s);
            normals.set(n, 3 * count * s);
            for (let i = 0; i < count; i++) colors.set([what[i] / 8, (from + s) / (SHELLS - 1), 0, 1], 4 * (count * s + i));
            for (let i = 0; i < indices.length; i++) index[indices.length * s + i] = indices[i] + count * s;
        }
        return new Mesh({ positions, normals, uvs: new Float32Array(2 * count * m), colors, indices: index });
    };
    const nodes = [scene.createMesh({ name: 'cat', data: layer(0, 1), castsShadow: true }), scene.createMesh({ name: 'coat', data: layer(1, SHELLS), castsShadow: false, alphaCutoff: 0.5, alphaToCoverage: true })];
    for (const node of nodes) { here.group.add(node); await hook(node, 'cat', { hair: HAIR, breath: 0, ear: 0, head: HEAD.at, on: HEAD.on, side: HEAD.side, up: HEAD.up, lift: 0, look: 0, open: 0 }, { field }); }
    let t = 0, next = 9, ear = 1, woke = 0, wake = 70, lift = 0, look = 0, toward = 0, glance = 0;
    const cat = {
        nodes, at: here.world([0, 0.06, 0]),
        /** How far its breath is in, 0 to 1; how far its head is up, radians. */
        breath: 0, lift: 0,
        /** Let an ear go now. */
        twitch() { ear = 0; },
        /** It lifts its head, looks about a while, and lays it down again. */
        stir(seconds = 5 + 6 * Math.abs(Math.sin(t * 7.3))) { if (woke <= 0) { woke = seconds; glance = 0; } },
        update(dt) {
            t += dt;
            next -= dt;
            if (next < 0) { ear = 0; next = 8 + 22 * Math.abs(Math.sin(t * 12.7)); }
            ear = Math.min(1, ear + dt / 0.42);
            // (Now and then of itself; it is slow to rise, and settles slower.)
            if ((wake -= dt) < 0) { cat.stir(); wake = 80 + 140 * Math.abs(Math.sin(t * 3.1)); }
            woke -= dt;
            if (woke > 0 && (glance -= dt) < 0) { toward = 0.32 * Math.sin(t * 5.7); glance = 1.4 + 2.2 * Math.abs(Math.sin(t * 9.1)); }
            const up = woke > 0 ? 0.34 : 0;
            lift += (up - lift) * (1 - Math.exp(-dt / (up > lift ? 0.45 : 0.9)));
            look += ((woke > 0 ? toward : 0) - look) * (1 - Math.exp(-dt / 0.35));
            cat.lift = lift;
            // (Its eyes open as its head comes up, half of them sleepily, and close before it is down.)
            const open = Math.min(1, Math.max(0, lift / 0.34 * 1.4 - 0.4)) * (0.75 + 0.25 * Math.min(1, woke / 2));
            for (const node of nodes) { node.setShaderUniform('lift', lift); node.setShaderUniform('look', look); node.setShaderUniform('open', open); }
            // (In, and slower out, and a rest before the next.)
            const k = (t / 3.7) % 1, breath = k < 0.36 ? 0.5 - 0.5 * Math.cos(Math.PI * k / 0.36) : k < 0.86 ? 0.5 + 0.5 * Math.cos(Math.PI * (k - 0.36) / 0.5) : 0;
            cat.breath = breath;
            for (const node of nodes) { node.setShaderUniform('breath', breath); node.setShaderUniform('ear', Math.sin(Math.PI * ear * 3) * (1 - ear)); }
        },
    };
    return cat;
}
