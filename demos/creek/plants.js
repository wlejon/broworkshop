// plants.js — what grows in the glen: the sward, in tufts of blades, and the
// conifers on its sides, in whorls of needled boughs, and the willow scrub.
// Near by, the twigs of the last two are cards with a drawn twig on each.
import { hook, Rows } from "/app/build.js";
import { SPRIGS, spruceSprigs, willowSprigs } from "/app/sprigs.js";
import { noise, random, middle, halfWidth, pastEdge, landAt, soilAt, grassAt, slopeAt, smooth } from "/app/land.js";

/** Triangles gathered one vertex at a time. */
class Soup {
    constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this.i = []; }
    vertex(p, n, c, u = 0, v = 0) { this.p.push(...p); this.n.push(...n); this.c.push(...c); this.t.push(u, v); return this.p.length / 3 - 1; }
    mesh() {
        return new Mesh({
            positions: new Float32Array(this.p), normals: new Float32Array(this.n), colors: new Float32Array(this.c),
            uvs: new Float32Array(this.t), indices: new Uint32Array(this.i),
        });
    }
    /**
     * A twig's card (sprigs.js): from its foot at p, `len` along d, `half` to
     * each side of it, sagging by `sag` of its length and folded down by
     * `fold` along its middle, in `rows` lengths. color(s) is its record s of the way out.
     */
    card(p, d, side, len, half, sag, fold, rows, layer, color) {
        const n0 = cross(side, d), up = n0[1] < 0 ? n0.map((x) => -x) : n0;
        for (let k = 0; k <= rows; k++) {
            const s = k / rows, mid = p.map((x, j) => x + d[j] * len * s - (j === 1 ? sag * len * s * s : 0)), c = color(s), v = 0.995 - 0.99 * s;
            const n = unit([up[0] + d[0] * 2 * sag * s, up[1], up[2] + d[2] * 2 * sag * s]);
            const low = mid.map((x, j) => x - up[j] * fold * half);
            const q = this.vertex(low.map((x, j) => x - side[j] * half), unit(n.map((x, j) => x - side[j] * fold)), c, 2 * layer + 0.005, v);
            this.vertex(mid, n, c, 2 * layer + 0.5, v);
            this.vertex(low.map((x, j) => x + side[j] * half), unit(n.map((x, j) => x + side[j] * fold)), c, 2 * layer + 0.995, v);
            if (k) this.i.push(q - 3, q - 2, q, q, q - 2, q + 1, q - 2, q - 1, q + 1, q + 1, q - 1, q + 2);
        }
    }
}

const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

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
                const tip = out.vertex([px, y, pz], n, c, 0, h);
                out.i.push(prev, prev + 1, tip);
            } else {
                // (uv: across the blade, -1..1, and how far up it, m.)
                const l = out.vertex([px - sx * half, y, pz - sz * half], n, c, -1, h * t);
                out.vertex([px + sx * half, y, pz + sz * half], n, c, 1, h * t);
                if (prev >= 0) out.i.push(prev, prev + 1, l, l, prev + 1, l + 1);
                prev = l;
            }
        }
    }
    return out.mesh();
}

/**
 * A bush of unit height: stems splaying from one root, each forked, with
 * leafy twigs (`cards` of them, `wide` times life size) up the forks; or for
 * far off `leaves`, single and drawn larger still, on stems `stout` times as thick.
 */
function bushMesh(seed, { cards = 0, leaves = 0, wide, sides, stout = 1 }) {
    const rnd = random(seed * 91 + 3), out = new Soup(), twigs = [];
    const limb = (p, d, len, r, bend, steps) => {
        const line = [p];
        let last = -1, q = p, dir = d;
        for (let k = 0; k <= steps; k++) {
            const t = k / steps, rr = r * stout * (1 - 0.75 * t), e1 = unit([dir[1], -dir[0], 0.01]), e2 = [dir[1] * e1[2] - dir[2] * e1[1], dir[2] * e1[0] - dir[0] * e1[2], dir[0] * e1[1] - dir[1] * e1[0]];
            let first = -1;
            for (let a = 0; a < sides; a++) {
                const c = Math.cos(a / sides * 6.283), s = Math.sin(a / sides * 6.283), n = [e1[0] * c + e2[0] * s, e1[1] * c + e2[1] * s, e1[2] * c + e2[2] * s];
                const v = out.vertex([q[0] + n[0] * rr, q[1] + n[1] * rr, q[2] + n[2] * rr], n, [Math.max(0, q[1]), 0.5, 1, 1]);
                if (first < 0) first = v;
            }
            if (last >= 0) for (let a = 0; a < sides; a++) { const b = (a + 1) % sides; out.i.push(last + a, first + a, last + b, last + b, first + a, first + b); }
            last = first;
            if (k === steps) break;
            q = [q[0] + dir[0] * len / steps, q[1] + dir[1] * len / steps, q[2] + dir[2] * len / steps];
            dir = unit([dir[0] + bend[0] / steps, dir[1] + bend[1] / steps, dir[2] + bend[2] / steps]);
            line.push(q);
        }
        return line;
    };
    for (let i = 0; i < 9; i++) {
        const a = i / 9 * 6.283 + rnd(), out1 = 0.25 + 0.75 * rnd(), d = unit([Math.cos(a) * out1, 1, Math.sin(a) * out1]);
        const stem = limb([Math.cos(a) * 0.03, -0.03, Math.sin(a) * 0.03], d, 0.6 + 0.38 * rnd(), 0.011, [0, 0.4, 0], 4);
        twigs.push(stem);
        for (let b = 0; b < 5; b++) {
            const at = stem[1 + b % 4], turn = rnd() * 6.283;
            twigs.push(limb(at, unit([d[0] + Math.cos(turn) * 0.8, 0.75, d[2] + Math.sin(turn) * 0.8]), 0.2 + 0.2 * rnd(), 0.005, [0, 0.5, 0], 3));
        }
    }
    for (let i = 0; i < cards; i++) {
        // One at each stem's tip, and the rest up it, by turns about it.
        const line = twigs[i % twigs.length], last = line.length - 1, tip = i < twigs.length, s = tip ? last : (0.2 + 0.75 * rnd()) * last, k = Math.min(last - 1, Math.floor(s)), f = s - k;
        const p = line[k].map((x, j) => x + (line[k + 1][j] - x) * f), on = unit(line[k + 1].map((x, j) => x - line[k][j])), a = i * 2.4 + rnd(), own = rnd();
        const d = unit([on[0] + (tip ? 0.15 : 0.95) * Math.cos(a), on[1] * 0.8 + (tip ? 0.1 : 0.25 * rnd()), on[2] + (tip ? 0.15 : 0.95) * Math.sin(a)]);
        const side = unit(cross(d, unit([Math.cos(a + 2) * 0.5, 1, Math.sin(a + 2) * 0.5]))), len = 0.22 * wide * (0.7 + 0.6 * rnd());
        out.card(p, d, side, len, len * 0.36, 0.12 + 0.2 * rnd(), 0.35, 2, i % SPRIGS, (u) => [Math.max(0, p[1] + d[1] * len * u), own, 0, u]);
    }
    for (let i = 0; i < leaves; i++) {
        const line =twigs[Math.floor(rnd() * twigs.length)], s = (0.25 + 0.75 * rnd()) * (line.length - 1), k = Math.min(line.length - 2, Math.floor(s)), f = s - k;
        const p = line[k].map((x, j) => x + (line[k + 1][j] - x) * f), a = rnd() * 6.283, rise = rnd() * 1.3 - 0.45, own = rnd();
        const d = unit([Math.cos(a), rise, Math.sin(a)]), side = unit([-d[2], (rnd() - 0.5) * 0.9, d[0]]), len = 0.038 * wide * (0.6 + 0.7 * rnd()), w = len * 0.2;
        const n = unit([side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]]), c = [Math.max(0, p[1]), own, 0, 1];
        if (n[1] < 0) { n[0] *= -1; n[1] *= -1; n[2] *= -1; }
        const mid = p.map((x, j) => x + d[j] * len * 0.45);
        const i0 = out.vertex(p, n, c), i1 = out.vertex(mid.map((x, j) => x + side[j] * w), n, c), i2 = out.vertex(mid.map((x, j) => x - side[j] * w), n, c), i3 = out.vertex(p.map((x, j) => x + d[j] * len), n, c);
        out.i.push(i0, i1, i2, i2, i1, i3);
    }
    return out.mesh();
}

/** Roots hanging out of the cut bank from under its turf: thin tubes, each feeling its way down. */
function createRoots(scene) {
    const rnd = random(515), out = new Soup(), SIDES = 5;
    for (let i = 0; i < 520; i++) {
        const z = (rnd() - 0.5) * 40, x = middle(z) + halfWidth(z) + 0.7 + 0.25 * rnd();
        if (noise(z * 0.9, 2.1, 7) < -0.1) continue;
        const len = 0.12 + 0.4 * rnd() ** 2, r0 = 0.0012 + 0.005 * rnd() ** 4, turn = (rnd() - 0.5) * 1.6, steps = 18, own = rnd() * 50, off = 0.006 + 0.03 * rnd();
        // (A mesh with colours of its own takes none from its node.)
        const old = rnd(), tone = [0.05 + 0.06 * old, 0.032 + 0.042 * old, 0.02 + 0.028 * old, 1];
        let last = -1;
        for (let k = 0; k <= steps; k++) {
            const t = k / steps, s = len * t, px = x - s * (0.75 + 0.2 * noise(own, t * 2, 1)) + 0.02 * noise(own, t * 3, 4), pz = z + s * turn * 0.5 + 0.06 * noise(own, t * 3, 9) * t;
            const py = landAt(px, pz) + r0 + off * Math.sin(t * 3.1), r = r0 * (1 - 0.8 * t);
            let first = -1;
            for (let a = 0; a < SIDES; a++) {
                const c = Math.cos(a / SIDES * 6.283), d = Math.sin(a / SIDES * 6.283), n = unit([0.5 * c, 0.85 * c, d]);
                const v = out.vertex([px + n[0] * r, py + n[1] * r, pz + n[2] * r], n, tone);
                if (first < 0) first = v;
            }
            if (last >= 0) for (let a = 0; a < SIDES; a++) { const b = (a + 1) % SIDES; out.i.push(last + a, first + a, last + b, last + b, first + a, first + b); }
            last = first;
        }
    }
    return scene.createMesh({ name: 'roots', data: out.mesh(), roughness: 0.9, doubleSided: true });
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

    // Willow scrub in thickets on the flat and up the gullies, clear of the
    // reach by the log.
    const willow = willowSprigs(), scrub = Array.from({ length: 3 }, () => new Rows());
    for (let i = 0; i < 60000; i++) {
        const z = (rnd() - 0.5) * 460, side = (rnd() < 0.5 ? -1 : 1) * 75 * rnd() ** 1.5, x = middle(z) + side, e = pastEdge(x, z);
        if (e < 1.2 || (Math.abs(z) < 11 && e < 9) || soilAt(x, z) < 0.9 || slopeAt(x, z, 0.6) > 0.7) continue;
        const thicket = noise(x / 13, 8.4, z / 13) + 0.5 * noise(x / 4.5, 1.9, z / 4.5) - 0.012 * e;
        if (rnd() > 0.5 * smooth(0.0, 0.55, thicket) + 0.006) continue;
        scrub[i % 3].add((rnd() - 0.5) * 0.2, 0, (rnd() - 0.5) * 0.2, (0.6 + 1.1 * rnd()) * (0.75 + 0.5 * smooth(0.2, 0.8, thicket)), x, landAt(x, z) - 0.03, z, x, z, rnd() * 6.283, rnd());
    }
    for (const [k, r] of scrub.entries()) {
        const lods = [[0, { cards: 330, wide: 1, sides: 6 }, 10], [10, { cards: 180, wide: 1.3, sides: 3 }, 34], [34, { leaves: 330, wide: 4, sides: 3, stout: 1.8 }, 95], [95, { leaves: 110, wide: 7, sides: 3, stout: 3 }, 420]]
            .map(([from, parts, to]) => ({ mesh: bushMesh(k + 1, parts), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: from === 34 }));
        const node = scene.createInstancedMesh({ name: `scrub ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true });
        node.cullMargin = 0.15;
        await hook(node, 'willow', {}, willow);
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
        const lods = [[90, 2, 2.4, 0, 14], [30, 2, 5, 14, 45], [9, 1, 14, 45, 110], [4, 1, 28, 110, 260]].map(([blades, segs, wide, from, to]) => ({ mesh: tuftMesh(990 + k, blades, segs, 0.24, wide, 0.3), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: from === 14 }));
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
 * lifting at their tips, each a spray of twigs. `detail` 3 near, its twigs
 * cards (sprigs.js), to 0 far.
 */
function spruceMesh(seed, detail) {
    const rnd = random(seed * 331 + 5), out = new Soup();
    const spread = 0.15 + 0.07 * rnd(), bare = 0.03 + 0.07 * rnd(), sides = [3, 5, 6, 12][detail];
    for (let k = 0; k <= 1; k++) {
        for (let i = 0; i <= sides; i++) {
            const a = i / sides * 6.283, n = [Math.cos(a), 0, Math.sin(a)], r = k ? 0.001 : 0.0125;
            const q = out.vertex([n[0] * r, k ? 0.99 : -0.03, n[2] * r], n, [0, 0.5, k, 0.5], i / sides, k);
            if (k && i < sides) out.i.push(q - sides - 1, q, q - sides, q - sides, q, q + 1);
        }
    }
    const whorls = [16, 30, 46, 46][detail], around = [5, 6, 7, 7][detail], twigs = [0, 6, 15, 15][detail];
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
            if (detail === 3) {
                // The bough's own wood, three-sided, which its twigs stand on.
                for (let k = 0; k <= 3; k++) {
                    const p = at(k / 3 * 0.72), r = (0.0005 + 0.009 * len) * (1 - 0.3 * k);
                    for (let c = 0; c < 3; c++) {
                        const g = c / 3 * 6.283, m = [-dz * Math.cos(g), Math.sin(g), dx * Math.cos(g)];
                        const q = out.vertex(p.map((x, j) => x + m[j] * r), m, [0, 0.15 + 0.2 * k, y, own], c * 0.05, k * 0.02), e = c === 2 ? q - 2 : q + 1;
                        if (k) out.i.push(q - 3, q, e - 3, e - 3, q, e);
                    }
                }
            }
            for (let k = 0; k <= twigs; k++) {
                // Twigs off both sides, shorter toward the tip; the last is the tip.
                const s = k === twigs ? 0.72 : 0.14 + 0.8 * (k + rnd() * 0.6) / twigs, side = k === twigs ? 0 : k % 2 ? 1 : -1;
                const reach = k === twigs ? len * 0.34 : len * (0.5 * (1 - s) + 0.13) * (0.8 + 0.4 * rnd()), fwd = side ? 0.72 : 1, out2 = side * 0.7;
                const p = at(s), ux = dx * fwd - dz * out2, uz = dz * fwd + dx * out2, fall = side ? -0.3 - 0.55 * rnd() : 0.05;
                const wide = reach * (detail === 2 ? 0.17 : 0.36) + 0.0014, shade = 0.15 + 0.6 * s;
                const n = unit([dx * 0.35 + side * -dz * 0.3, 0.85, dz * 0.35 + side * dx * 0.3]);
                if (detail === 3) {
                    // Near by, a twig is its card, rolled a little its own way.
                    const d = unit([ux, side ? fall + 0.35 * rnd() : -0.1, uz]), long = reach * 1.15 + 0.004, level = unit([-uz, (rnd() - 0.5) * 1.8, ux]), mine = (own + 0.61 * k) % 1;
                    out.card(p, d, unit(cross(cross(d, level), d)), long, long * 0.36, 0.1 + 0.2 * rnd(), 0.3, 2, (k + b) % SPRIGS, (f) => [1, Math.min(1, 0.1 + 0.5 * s + 0.45 * f), y, mine]);
                    // (And one across the bough's tip, so that it is never seen edge on.)
                    if (!side) out.card(at(0.6), d, unit(cross(d, [-uz, 0, ux])), long, long * 0.3, 0.15, 0.2, 2, b % SPRIGS, (f) => [1, 0.45 + 0.5 * f, y, own]);
                    continue;
                }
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

export async function createTrees(scene, scans) {
    const sprigs = spruceSprigs(), rnd = random(4242), KINDS = 5, rows = Array.from({ length: KINDS }, () => new Rows());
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
        const lods = [[3, 0, 34], [2, 34, 80], [1, 80, 190], [0, 190, 0]].map(([detail, from, to]) => ({ mesh: spruceMesh(k + 1, detail), minDistance: from, maxDistance: to, fade: 0.15, castsShadow: detail === 1 }));
        const node = scene.createInstancedMesh({ name: `spruce ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true });
        node.cullMargin = 0.5;
        await hook(node, 'conifer', {}, { ...sprigs, bark: scans.bark.matter });
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}
