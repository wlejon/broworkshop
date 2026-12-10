// plants.js — what grows in the glen: the sward, in tufts of blades, and the
// conifers on its sides, in whorls of needled boughs. Both are geometry, so
// the scene's MSAA smooths them.
import { hook, Rows } from "/app/build.js";
import { noise, random, middle, halfWidth, pastEdge, landAt, soilAt, grassAt, slopeAt, smooth } from "/app/land.js";

/** Triangles gathered one vertex at a time. */
class Soup {
    constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
    vertex(p, n, c) { this.p.push(...p); this.n.push(...n); this.c.push(...c); return this.p.length / 3 - 1; }
    mesh() {
        return new Mesh({
            positions: new Float32Array(this.p), normals: new Float32Array(this.n), colors: new Float32Array(this.c),
            uvs: new Float32Array(this.p.length / 3 * 2), indices: new Uint32Array(this.i),
        });
    }
}

const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** A tuft: `blades` of them, each `segs` long, spread over `reach` m and widened by `wide`. */
function tuftMesh(seed, blades, segs, reach, wide, tall) {
    const rnd = random(seed), out = new Soup();
    for (let b = 0; b < blades; b++) {
        const a = rnd() * 6.283, r = reach * Math.sqrt(rnd()), x = r * Math.cos(a), z = r * Math.sin(a);
        const lean = a + (rnd() - 0.5) * 2.4, h = tall * (0.45 + 0.75 * rnd() ** 1.5), bend = h * (0.2 + 0.75 * rnd()), w = wide * (0.0014 + 0.0012 * rnd()), own = rnd();
        const dx = Math.cos(lean), dz = Math.sin(lean), twist = rnd() * 1.2 - 0.6;
        const sx = -Math.sin(lean + twist), sz = Math.cos(lean + twist);
        let prev = -1;
        for (let k = 0; k <= segs; k++) {
            const t = k / segs, o = bend * t * t, y = h * (t - 0.28 * t * t * (bend / h)), half = w * (1 - t ** 2.2) * (0.7 + 0.5 * Math.min(1, t * 4));
            const n = unit([-dx * (h - 0.4 * bend), 2 * bend * t + 0.02, -dz * (h - 0.4 * bend)]), px = x + dx * o, pz = z + dz * o, c = [t, own, 0, 1];
            if (k === segs) {
                const tip = out.vertex([px, y, pz], n, c);
                out.i.push(prev, prev + 1, tip);
            } else {
                const l = out.vertex([px - sx * half, y, pz - sz * half], n, c);
                out.vertex([px + sx * half, y, pz + sz * half], n, c);
                if (prev >= 0) out.i.push(prev, prev + 1, l, l, prev + 1, l + 1);
                prev = l;
            }
        }
    }
    return out.mesh();
}

/** Roots hanging out of the cut bank from under its turf: thin tubes, each feeling its way down. */
function createRoots(scene) {
    const rnd = random(515), out = new Soup(), SIDES = 5;
    for (let i = 0; i < 520; i++) {
        const z = (rnd() - 0.5) * 40, x = middle(z) + halfWidth(z) + 0.7 + 0.25 * rnd();
        if (noise(z * 0.9, 2.1, 7) < -0.1) continue;
        const len = 0.12 + 0.4 * rnd() ** 2, r0 = 0.0012 + 0.005 * rnd() ** 4, turn = (rnd() - 0.5) * 1.6, steps = 9, own = rnd() * 50;
        let last = -1;
        for (let k = 0; k <= steps; k++) {
            const t = k / steps, s = len * t, px = x - s * (0.75 + 0.2 * noise(own, t * 3, 1)) + 0.03 * noise(own, t * 5, 4), pz = z + s * turn * 0.5 + 0.06 * noise(own, t * 4, 9) * t;
            const py = landAt(px, pz) + 0.012 + 0.03 * Math.sin(t * 3.1) * rnd(), r = r0 * (1 - 0.8 * t);
            let first = -1;
            for (let a = 0; a < SIDES; a++) {
                const c = Math.cos(a / SIDES * 6.283), d = Math.sin(a / SIDES * 6.283), n = unit([0.5 * c, 0.85 * c, d]);
                const v = out.vertex([px + n[0] * r, py + n[1] * r, pz + n[2] * r], n, [1, 1, 1, 1]);
                if (first < 0) first = v;
            }
            if (last >= 0) for (let a = 0; a < SIDES; a++) { const b = (a + 1) % SIDES; out.i.push(last + a, first + a, last + b, last + b, first + a, first + b); }
            last = first;
        }
    }
    return scene.createMesh({ name: 'roots', data: out.mesh(), color: [0.075, 0.05, 0.034, 1], roughness: 0.9, doubleSided: true });
}

export async function createGrass(scene, scans) {
    const rnd = random(77), KINDS = 4, nodes = [];
    const sow = async (name, n, zr, xr, least, size, levels) => {
        const rows = Array.from({ length: KINDS }, () => new Rows());
        for (let i = 0; i < n; i++) {
            const z = (rnd() - 0.5) * 2 * zr, side = (rnd() - 0.5) * 2 * xr, x = middle(z) + side;
            const past = Math.max(Math.abs(z) - least, pastEdge(x, z) - least);
            // Past `least` in either way out: the ground the finer sowing leaves.
            if (least > 0 && past < rnd() * 2) continue;
            const g = grassAt(x, z);
            if (rnd() > g) continue;
            const s = size * (0.6 + 0.55 * g + 0.25 * noise(x * 0.8, 1.1, z * 0.8)) * (0.8 + 0.4 * rnd());
            const dry = Math.min(1, Math.max(0, 0.42 + 0.5 * noise(x * 0.16, 4.2, z * 0.16) + 0.25 * noise(x * 0.9, 5.2, z * 0.9)));
            rows[i % KINDS].add(0, 0, 0, s, x, landAt(x, z) - 0.012, z, x, z, rnd() * 6.283, dry);
        }
        for (const [k, r] of rows.entries()) {
            const lods = levels.map(({ blades, segs, wide, from, to }) => ({
                mesh: tuftMesh(900 + k, blades, segs, 0.085, wide, 0.19), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: from === 0,
            }));
            const node = scene.createInstancedMesh({ name: `${name} ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true });
            node.cullMargin = 0.1;
            await hook(node, 'grass');
            node.hookStill = true;
            nodes.push(node);
        }
    };
    await sow('sward', 90000, 16, 14, 0, 1, [
        { blades: 42, segs: 4, wide: 1, from: 0, to: 4 },
        { blades: 26, segs: 2, wide: 1.6, from: 4, to: 10 },
        { blades: 11, segs: 2, wide: 3.6, from: 10, to: 30 },
        { blades: 4, segs: 1, wide: 11, from: 30, to: 260 },
    ]);
    // The turf's lip along the cut bank, hanging over it, and the roots bared
    // under it.
    const lip = Array.from({ length: KINDS }, () => new Rows());
    for (let i = 0; i < 9000; i++) {
        const z = (rnd() - 0.5) * 44, back = rnd() ** 1.6, x = middle(z) + halfWidth(z) + 0.8 + 0.2 * noise(z * 1.9, 3, 1) + 0.6 * back;
        if (noise(z * 1.3, 7.1, 2) < -0.35) continue;
        lip[i % KINDS].add(0, 0, (1 - back) * (0.5 + 0.7 * rnd()), 0.65 + 0.6 * rnd(), x, landAt(x, z) - 0.015, z, x, z, (rnd() - 0.5) * 2.2, Math.min(1, 0.4 + 0.4 * rnd()));
    }
    for (const [k, r] of lip.entries()) {
        const lods = [[30, 3, 1.1, 0, 7], [10, 2, 3, 7, 60]].map(([blades, segs, wide, from, to]) => ({ mesh: tuftMesh(950 + k, blades, segs, 0.07, wide, 0.2), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: from === 0 }));
        const node = scene.createInstancedMesh({ name: `lip ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true });
        node.cullMargin = 0.1;
        await hook(node, 'grass');
        node.hookStill = true;
        nodes.push(node);
    }
    nodes.push(createRoots(scene));
    await sow('mid sward', 170000, 42, 38, 13, 1.35, [
        { blades: 24, segs: 2, wide: 1.8, from: 0, to: 12 },
        { blades: 9, segs: 1, wide: 4.5, from: 12, to: 40 },
        { blades: 4, segs: 1, wide: 11, from: 40, to: 260 },
    ]);
    await sow('far sward', 260000, 130, 100, 34, 2, [
        { blades: 18, segs: 2, wide: 2.4, from: 0, to: 18 },
        { blades: 5, segs: 1, wide: 8, from: 18, to: 260 },
    ]);
    // Under and between the tufts by the stream: last year's blades lying
    // flat, and cushions of moss (a dryness of 6: grass.bk).
    const floor = Array.from({ length: KINDS }, () => new Rows());
    for (let i = 0; i < 210000; i++) {
        const z = (rnd() - 0.5) * 26, x = middle(z) + (rnd() - 0.42) * 20, soil = soilAt(x, z);
        if (rnd() > smooth(0.35, 0.8, soil) || slopeAt(x, z) > 0.9) continue;
        const y = landAt(x, z), moss = smooth(0.05, 0.4, noise(x * 1.1, 14.2, z * 1.1) + 0.4 * noise(x * 4.7, 3.2, z * 4.7));
        if (rnd() < moss) floor[i % KINDS].add(0, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 0.13 + 0.1 * rnd(), x, y - 0.004, z, x, z, rnd() * 6.283, 6 + rnd() * 0.99);
        else if (rnd() < 0.6) floor[i % KINDS].add(0, (rnd() < 0.5 ? -1 : 1) * (0.9 + 0.5 * rnd()), (rnd() - 0.5) * 0.8, 0.35 + 0.4 * rnd(), x, y + 0.004, z, x, z, rnd() * 6.283, 0.75 + 0.24 * rnd());
    }
    for (const [k, r] of floor.entries()) {
        const lods = [[34, 2, 1.1, 0, 3.5], [12, 1, 2.6, 3.5, 11]].map(([blades, segs, wide, from, to]) => ({ mesh: tuftMesh(970 + k, blades, segs, 0.11, wide, 0.17), minDistance: from, maxDistance: to, fade: 0.3, castsShadow: false }));
        const node = scene.createInstancedMesh({ name: `floor ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true });
        node.cullMargin = 0.1;
        await hook(node, 'grass');
        node.hookStill = true;
        nodes.push(node);
    }

    // Heather and bracken on the glen's sides, where ground.bk lays their
    // tone: the same two scans say where.
    const brush = Array.from({ length: KINDS }, () => new Rows());
    for (let i = 0; i < 420000; i++) {
        const r = 8 + 230 * rnd() ** 0.8, a = rnd() * 6.283, x = r * Math.cos(a), z = r * Math.sin(a);
        if (pastEdge(x, z) < 5) continue;
        const y = landAt(x, z), drifts = scans.litter.at(x / 67, z / 67) + 0.5 + 0.5 * scans.earth.at(x / 11, z / 11);
        const heather = smooth(0.5, 0.6, drifts), bracken = smooth(0.43, 0.36, drifts);
        if (y < 1.5 || rnd() > Math.max(heather, bracken) || slopeAt(x, z, 0.6) > 0.95) continue;
        // (A dryness of 2 is heather, of 4 bracken: grass.bk.)
        brush[i % KINDS].add(0, 0, 0, (heather > bracken ? 1.1 : 1.5) * (0.7 + 0.7 * rnd()), x, y - 0.03, z, x, z, rnd() * 6.283, (heather > bracken ? 2 : 4) + rnd() * 0.99);
    }
    for (const [k, r] of brush.entries()) {
        const lods = [[90, 2, 2.4, 0, 14], [30, 2, 5, 14, 45], [9, 1, 14, 45, 260]].map(([blades, segs, wide, from, to]) => ({ mesh: tuftMesh(990 + k, blades, segs, 0.24, wide, 0.3), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: from === 14 }));
        const node = scene.createInstancedMesh({ name: `brush ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true });
        node.cullMargin = 0.1;
        await hook(node, 'grass');
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}

/**
 * A spruce of unit height: a tapered trunk, whorls of boughs drooping and
 * lifting at their tips, each a spray of twigs. `detail` 2 near, 1 mid, 0 far.
 */
function spruceMesh(seed, detail) {
    const rnd = random(seed * 331 + 5), out = new Soup();
    const spread = 0.15 + 0.07 * rnd(), bare = 0.03 + 0.07 * rnd(), sides = detail ? 6 : 3;
    for (let k = 0; k <= 1; k++) {
        for (let i = 0; i <= sides; i++) {
            const a = i / sides * 6.283, n = [Math.cos(a), 0, Math.sin(a)], r = k ? 0.001 : 0.0125;
            const q = out.vertex([n[0] * r, k ? 0.99 : -0.03, n[2] * r], n, [0, 0.5, k, 0.5]);
            if (k && i < sides) out.i.push(q - sides - 1, q, q - sides, q - sides, q, q + 1);
        }
    }
    const whorls = [16, 30, 46][detail], around = [5, 6, 7][detail], twigs = [0, 6, 15][detail];
    for (let w = 0; w < whorls; w++) {
        const turn = rnd() * 6.283;
        for (let b = 0; b < around; b++) {
            if (rnd() < 0.06) continue;
            // Boughs fill the stem between its whorls too.
            const t = Math.min(1, (w + (b % 2 ? 1.1 : 0.3) * rnd()) / whorls), y = bare + (0.985 - bare) * t;
            const a = turn + (b + (rnd() - 0.5) * 0.5) / around * 6.283;
            const len = (spread * (1 - t) ** 0.82 + 0.006) * (0.65 + 0.55 * rnd()) * (t < 0.1 ? 0.6 + 4 * t : 1);
            const dx = Math.cos(a), dz = Math.sin(a), droop = 0.55 - 1.0 * t + 0.2 * rnd(), own = rnd();
            // A bough's line: out and down, its tip lifting.
            const at = (s) => [dx * len * s, y - len * (droop * s - 0.28 * s * s * s), dz * len * s];
            const up = (s) => unit([dx * 0.45, 0.85, dz * 0.45]);
            if (!twigs) {
                const p = at(0), m = at(0.6), q = at(1), half = len * 0.36;
                const i0 = out.vertex(p, up(0), [1, 0.1, y, own]), i1 = out.vertex([m[0] - dz * half, m[1] - half * 0.35, m[2] + dx * half], up(0), [1, 0.7, y, own]);
                const i2 = out.vertex([m[0] + dz * half, m[1] - half * 0.35, m[2] - dx * half], up(0), [1, 0.7, y, own]), i3 = out.vertex(q, up(1), [1, 1, y, own]);
                out.i.push(i0, i1, i3, i0, i3, i2);
                continue;
            }
            for (let k = 0; k <= twigs; k++) {
                // Twigs off both sides, shorter toward the tip; the last is the tip.
                const s = k === twigs ? 0.72 : 0.14 + 0.8 * (k + rnd() * 0.6) / twigs, side = k === twigs ? 0 : k % 2 ? 1 : -1;
                const reach = k === twigs ? len * 0.34 : len * (0.5 * (1 - s) + 0.13) * (0.8 + 0.4 * rnd()), fwd = side ? 0.72 : 1, out2 = side * 0.7;
                const p = at(s), ux = dx * fwd - dz * out2, uz = dz * fwd + dx * out2, fall = side ? -0.3 - 0.55 * rnd() : 0.05;
                const wide = reach * (detail === 2 ? 0.17 : 0.36) + 0.0014, shade = 0.15 + 0.6 * s;
                const n = unit([dx * 0.35 + side * -dz * 0.3, 0.85, dz * 0.35 + side * dx * 0.3]);
                const i0 = out.vertex(p, n, [1, shade, y, own]);
                const m = [p[0] + ux * reach * 0.45, p[1] + fall * reach * 0.4, p[2] + uz * reach * 0.45];
                const i1 = out.vertex([m[0] - uz * wide, m[1] - wide * 0.4, m[2] + ux * wide], n, [1, shade + 0.12, y, own]);
                const i2 = out.vertex([m[0] + uz * wide, m[1] - wide * 0.4, m[2] - ux * wide], n, [1, shade + 0.12, y, own]);
                const i3 = out.vertex([p[0] + ux * reach, p[1] + fall * reach, p[2] + uz * reach], n, [1, shade + 0.25, y, own]);
                out.i.push(i0, i1, i3, i0, i3, i2);
            }
        }
    }
    return out.mesh();
}

export async function createTrees(scene) {
    const rnd = random(4242), KINDS = 5, rows = Array.from({ length: KINDS }, () => new Rows());
    for (let i = 0; i < 60000; i++) {
        // As many at each distance out as there is ground there.
        const r = 14 + 620 * rnd() ** 0.75, a = rnd() * 6.283, x = r * Math.cos(a), z = r * Math.sin(a);
        const e = pastEdge(x, z);
        // None by the water, nor up the glen where its shadow would reach it.
        if (e < 9 || (z < 0 && r < 90 && Math.abs(x + 0.29 * -z) < 12)) continue;
        // Stands and clearings, climbing the glen until it is too high or steep.
        const y = landAt(x, z), stand = 0.5 * noise(x / 60, 12.5, z / 60) + 0.35 * noise(x / 19, 3.5, z / 19);
        const wood = smooth(-0.1, 0.4, stand + 0.3 * smooth(10, 60, e) - 0.15) * (1 - smooth(75, 150, y + 40 * noise(x / 80, 1, z / 80))) * (1 - smooth(0.75, 1.1, slopeAt(x, z, 2)));
        if (rnd() > wood * 0.5) continue;
        const h = (5 + 13 * rnd() ** 0.8) * (0.55 + 0.45 * smooth(0, 0.6, wood));
        rows[i % KINDS].add(rnd() * 6.283, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05, h, x, y - 0.1, z, x, z, rnd(), h);
    }
    const nodes = [];
    for (const [k, r] of rows.entries()) {
        const lods = [[2, 0, 45], [1, 45, 140], [0, 140, 0]].map(([detail, from, to]) => ({ mesh: spruceMesh(k + 1, detail), minDistance: from, maxDistance: to, fade: 0.15, castsShadow: detail === 1 }));
        const node = scene.createInstancedMesh({ name: `spruce ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true });
        node.cullMargin = 0.5;
        await hook(node, 'conifer');
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}
