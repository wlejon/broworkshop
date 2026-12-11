// birch.js — silver birches, turned for the autumn, in small groups on the
// flat and up the gullies: white stems, boughs that rise and arch over, and
// from them twigs hanging, each a card with a drawn one on it (sprigs.js).
// And the odd spruce long dead, bare and grey, among the living.
import { hook, Rows, Soup, unit, cross } from "/lib/nature/build.js";
import { SPRIGS, birchSprigs } from "/app/sprigs.js";
import { eachSite } from "/app/around.js";
import { noise, random, middle, pastEdge, landAt, slopeAt, smooth } from "/app/land.js";

/** Along a line of places at s of its way (0..1): [the place, the way on]. */
function along(line, s) {
    const at = Math.min(line.length - 1.001, s * (line.length - 1)), k = Math.floor(at), f = at - k;
    return [line[k].map((x, j) => x + (line[k + 1][j] - x) * f), unit(line[k + 1].map((x, j) => x - line[k][j]))];
}

/**
 * A birch of unit height: `twigs` cards on it, `wide` times life size, its
 * wood with `sides` sides and, if `fine`, every bough's own branches. Wood's
 * colour: 0, how white its bark is, how high, its own number; a twig's: 1,
 * how far out in the crown, how high, its own number.
 */
function birchMesh(seed, { twigs, wide, sides, fine, rows }) {
    const rnd = random(seed * 613 + 9), out = new Soup(), boughs = [];
    const stems = seed % 3 === 0 ? 2 : 1;
    for (let m = 0; m < stems; m++) {
        const way = rnd() * 6.283, lean = stems > 1 ? 0.2 + 0.06 * rnd() : 0.06 * rnd(), high = m ? 0.8 + 0.12 * rnd() : 1, own = rnd(), stem = [], thick = [];
        for (let k = 0; k <= 12; k++) {
            const t = k / 12, off = high * lean * Math.sin(t * 1.6) + 0.004;
            stem.push([Math.cos(way) * off * (m ? -1 : 1) + 0.016 * noise(t * 4, own * 50, 1) * t, high * t - 0.02, Math.sin(way) * off * (m ? -1 : 1) + 0.016 * noise(t * 4, own * 50, 7) * t]);
            thick.push((0.0115 * (1 - 0.93 * t ** 0.9) + 0.006 * Math.exp(-t * 30)) * (m ? 0.8 : 1));
        }
        out.tube(stem, thick, sides, 0.1, (t) => [0, t < 0.8 ? 1 : 1 - 4 * (t - 0.8), t * high, own]);
        boughs.push({ line: stem.slice(-3), len: 0.16 * high, own });
        const count = Math.round(44 * high);
        for (let b = 0; b < count; b++) {
            const s = 0.2 + 0.76 * ((b + 0.6 * rnd()) / count), [p] = along(stem, s), a = b * 2.4 + 0.9 * rnd(), mine = rnd();
            // Longest a third of the way up the crown; steep near the top.
            const len = 0.27 * Math.sin(Math.PI * (0.16 + 0.84 * (s - 0.2) / 0.8) ** 0.75) * (0.5 + 0.7 * rnd()) + 0.03, line = [p], radii = [], r0 = 0.0007 + 0.0125 * len;
            let d = unit([Math.cos(a), 0.95 + 0.8 * s, Math.sin(a)]), q = p;
            for (let k = 1; k <= 7; k++) {
                d = unit([d[0] + 0.1 * (rnd() - 0.5), d[1] - (0.13 + 0.13 * mine) * (k / 7) ** 1.2, d[2] + 0.1 * (rnd() - 0.5)]);
                q = q.map((x, j) => x + d[j] * len / 7);
                line.push(q);
            }
            for (let k = 0; k <= 7; k++) radii.push(r0 * (1 - 0.85 * k / 7));
            out.tube(line, radii, Math.max(3, sides >> 1), 0.1, (t) => [0, 0.55 * (1 - 2.5 * t), p[1] + (q[1] - p[1]) * t, mine]);
            boughs.push({ line, len, own: mine });
            for (let k = 0; k < 6; k++) {
                const [f, on] = along(line, 0.2 + 0.12 * k + 0.1 * rnd()), side = k % 2 ? 1 : -1, l = len * (0.58 - 0.065 * k) * (0.7 + 0.5 * rnd()), sub = [f];
                let e = unit([on[0] + side * -on[2] * 0.9, on[1] + 0.1, on[2] + side * on[0] * 0.9]), g = f;
                for (let i = 1; i <= 4; i++) { e = unit([e[0], e[1] - 0.22 * i / 2, e[2]]); g = g.map((x, j) => x + e[j] * l / 4); sub.push(g); }
                if (fine) out.tube(sub, [0.45, 0.36, 0.28, 0.2, 0.1].map((x) => x * r0), 3, 0.1, () => [0, 0, f[1], mine]);
                boughs.push({ line: sub, len: l, own: rnd() });
            }
        }
    }
    const reach = boughs.reduce((a, b) => a + b.len, 0);
    for (const { line, len, own } of boughs) {
        const n = twigs * len / reach, count = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
        for (let i = 0; i < count; i++) {
            // Off its bough to one side or the other, and down: the more so the farther out.
            const s = i === 0 ? 0.97 : 0.2 + 0.8 * rnd() ** 0.8, [p, on] = along(line, s), a = rnd() * 6.283, mine = (own + 0.61 * i) % 1;
            const d = unit([on[0] * 0.5 + 0.6 * Math.cos(a), on[1] * 0.3 - 0.45 - 0.9 * rnd(), on[2] * 0.5 + 0.6 * Math.sin(a)]), size = 0.052 * wide * (0.7 + 0.6 * rnd());
            const open = Math.min(1, 0.15 + 0.5 * s + 3 * Math.hypot(p[0], p[2]));
            out.card(p, d, unit(cross(d, [Math.cos(a + 1), 0.8, Math.sin(a + 1)])), size, size * 0.36, 0.25, 0.25, rows, Math.floor(rnd() * SPRIGS), () => [1, open, p[1], mine]);
        }
    }
    return out.mesh();
}

/** A spruce dead these twenty years, of unit height: its top gone, its boughs snapped and drooping. */
function snagMesh(seed, sides, fine) {
    const rnd = random(seed * 229 + 3), out = new Soup(), top = 0.78 + 0.2 * rnd(), lean = [0.05 * (rnd() - 0.5), 0.05 * (rnd() - 0.5)], at = (t) => [lean[0] * t + 0.004 * Math.sin(t * 5), t - 0.02, lean[1] * t];
    out.tube(Array.from({ length: 11 }, (_, k) => at(top * k / 10)), Array.from({ length: 11 }, (_, k) => 0.0125 * (1 - 0.9 * top * k / 10)), sides, 0.1, (t) => [0, 2, t, 0.5]);
    for (let b = 0; b < (fine ? 170 : 110); b++) {
        const t = 0.1 + 0.88 * rnd(), p = at(top * t), a = rnd() * 6.283, len = (rnd() < 0.5 ? 0.05 : 0.16) * (0.4 + rnd()) * (1.15 - t), line = [p];
        let d = unit([Math.cos(a), -0.15 - 0.4 * rnd(), Math.sin(a)]), q = p;
        for (let k = 0; k < 4; k++) { d = unit([d[0] + 0.2 * (rnd() - 0.5), d[1] + 0.1 * k * (rnd() - 0.2), d[2] + 0.2 * (rnd() - 0.5)]); q = q.map((x, j) => x + d[j] * len / 4); line.push(q); }
        const r = 0.0006 + 0.012 * len;
        out.tube(line, [1, 0.8, 0.6, 0.4, 0.15].map((k) => k * r * (fine ? 1 : 1.6)), 3, 0.1, () => [0, 2, t, rnd()]);
    }
    return out.mesh();
}

/**
 * The birches and the snags. Where each stands is added to `stands`: x, y, z
 * and its height; `standing` has the birches' alone.
 */
export async function createBirches(scene, scans, stands) {
    const rnd = random(9091), KINDS = 3, rows = Array.from({ length: KINDS }, () => new Rows()), dead = [new Rows(), new Rows()], standing = [];
    let count = 0;
    const plant = (x, z, h) => {
        const y = landAt(x, z);
        rows[count++ % KINDS].add(rnd() * 6.283, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08, h, x, y - 0.05, z, x, z, rnd(), h);
        stands.push([x, y, z, h]);
        standing.push([x, y, z, h]);
    };
    const clear = (x, z, r) => stands.every((s) => Math.hypot(s[0] - x, s[2] - z) > r);
    // By the creek a few where they are wanted, and the rest as the ground has it.
    for (const [z, off, h] of [[-15.5, 7.2, 8.2], [-17.2, 8.6, 6.1], [-27, -8.5, 9.2], [-29.5, -7, 6.8], [-28.2, -11, 7.6], [19, 8, 8.6], [21.5, 9.6, 6.4]]) plant(middle(z) + off, z, h);
    const beside = () => { const z = (rnd() - 0.5) * 900; return [middle(z) + (rnd() < 0.5 ? -1 : 1) * (6 + 110 * rnd() ** 1.4), z]; };
    eachSite(26000, 1, beside, (i, x, z, y, slope, soil) => {
        const e = Math.abs(x - middle(z));
        if (soil < 0.9 || slope > 0.7 || (z < 14 && z > -60 && e < 20) || pastEdge(x, z) < 5) return;
        const grove = noise(x / 26, 4.4, z / 26) + 0.4 * noise(x / 8, 2.2, z / 8) - 0.004 * e;
        if (rnd() > 0.35 * smooth(0.25, 0.7, grove) || !clear(x, z, 2.2)) return;
        plant(x, z, 5 + 6.5 * rnd());
    });
    for (let i = 0, n = 0; i < 4000 && n < 46; i++) {
        const near = stands[Math.floor(rnd() * stands.length)], a = rnd() * 6.283, x = near[0] + 6 * Math.cos(a), z = near[2] + 6 * Math.sin(a);
        if (pastEdge(x, z) < 12 || Math.hypot(x, z) > 330 || slopeAt(x, z, 1) > 0.9 || !clear(x, z, 3)) continue;
        const h = 7 + 8 * rnd(), y = landAt(x, z);
        dead[n++ % 2].add(rnd() * 6.283, (rnd() - 0.5) * 0.16, (rnd() - 0.5) * 0.16, h, x, y - 0.1, z, x, z, rnd(), h);
        stands.push([x, y, z, h]);
    }
    const nodes = [], sprigs = birchSprigs();
    const grow = async (name, r, lods) => {
        const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true });
        node.cullMargin = 0.5;
        await hook(node, 'birch', { through: 1 }, { ...sprigs, bark: scans.bark.matter });
        node.hookStill = true;
        nodes.push(node);
    };
    const LEVELS = [
        [0, { twigs: 2300, wide: 0.85, sides: 10, fine: true, rows: 2 }, 24],
        [24, { twigs: 1900, wide: 0.95, sides: 6, fine: false, rows: 1 }, 60],
        [60, { twigs: 900, wide: 1.35, sides: 4, fine: false, rows: 1 }, 150],
        [150, { twigs: 320, wide: 2.2, sides: 3, fine: false, rows: 1 }, 0],
    ];
    for (const [k, r] of rows.entries()) await grow(`birch ${k}`, r, LEVELS.map(([from, parts, to], l) => ({ mesh: birchMesh(k + 1, parts), minDistance: from, maxDistance: to, fade: 0.15, castsShadow: l === 1 })));
    for (const [k, r] of dead.entries()) await grow(`snag ${k}`, r, [[0, 9, true, 60], [60, 4, false, 400]].map(([from, sides, fine, to]) => ({ mesh: snagMesh(k + 1, sides, fine), minDistance: from, maxDistance: to, fade: 0.15, castsShadow: !fine })));
    return { nodes, standing };
}
