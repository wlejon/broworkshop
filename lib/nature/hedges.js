// hedges.js — a field's edges: hedges of thorn, laid in lengths along a line,
// and the broad round-headed trees left to grow up in them. Their leaves are
// cards with a drawn twig on each (sprigs.js), green, brown or bare as the
// year has it, and the thorn is white in spring.
import { hook, Rows, Soup, unit, cross } from "/lib/nature/build.js";
import { SPRIGS, thornSprigs } from "/lib/nature/sprigs.js";
import { noise, random } from "/lib/nature/noise.js";

/** How long a length of hedge is, in its heights. */
const LONG = 1.5;

function along(line, s) {
    const at = Math.min(line.length - 1.001, s * (line.length - 1)), k = Math.floor(at), f = at - k;
    return [line[k].map((x, j) => x + (line[k + 1][j] - x) * f), unit(line[k + 1].map((x, j) => x - line[k][j]))];
}

/** A length of hedge one high, lying along x: `twigs` cards on it, `wide` times life size, and `stems` up through it. Its colours are birches.js's. */
function hedgeMesh(seed, { twigs, wide, stems, rows }) {
    const rnd = random(seed * 431 + 5), out = new Soup();
    for (let k = 0; k < stems; k++) {
        const x = LONG * ((k + rnd()) / stems - 0.5), own = rnd(), line = [[x, -0.06, 0.1 * (rnd() - 0.5)]];
        let d = unit([0.9 * (rnd() - 0.5), 1, 0.7 * (rnd() - 0.5)]), q = line[0];
        for (let i = 0; i < 5; i++) { d = unit([d[0] + 0.5 * (rnd() - 0.5), d[1], d[2] + 0.5 * (rnd() - 0.5)]); q = q.map((v, j) => v + d[j] * (j === 1 ? 0.155 : 0.09)); line.push(q); }
        out.tube(line, [0.022, 0.017, 0.013, 0.010, 0.007, 0.003], 4, 0.1, (t) => [0, 0, t, own]);
        for (let i = 0; i < 5; i++) {
            const [p] = along(line, 0.15 + 0.16 * i), a = rnd() * 6.283, l = 0.2 + 0.2 * rnd(), e = [Math.cos(a) * l, l * 0.5, Math.sin(a) * l * 0.8];
            out.tube([p, p.map((v, j) => v + e[j] * 0.5), p.map((v, j) => v + e[j] * (j === 1 ? 1.3 : 1))], [0.009, 0.006, 0.002], 3, 0.1, (t) => [0, 0, p[1], own]);
        }
    }
    for (let i = 0; i < twigs; i++) {
        // Round its section, from the foot on one side over the top to the other;
        // and some of them within it, that it is not seen through.
        const x = LONG * ((i * 0.618034 + 0.2 * rnd()) % 1 - 0.5), a = (rnd() - 0.5) * 2, deep = rnd() < 0.3 ? 0.35 + 0.4 * rnd() : 0.8 + 0.2 * rnd(), own = rnd();
        const lump = 1 + 0.22 * noise(x * 2.6 + seed * 9.1, a * 1.7, 3.1) + 0.1 * noise(x * 7 + seed * 3.3, a * 4, 8.1);
        const up = Math.cos(a * 2.5), side = Math.sin(a * 2.5), flat = (v, p) => Math.sign(v) * Math.abs(v) ** p;
        const p = [x, Math.max(0.05, 0.46 + 0.42 * flat(up, 0.7) * lump * deep), 0.33 * flat(side, 0.6) * lump * deep * (1.08 - 0.16 * up)];
        const turn = rnd() * 6.283, d = unit([0.75 * Math.cos(turn), 0.5 + 0.45 * up + 0.6 * (rnd() - 0.5), 0.95 * side + 0.75 * Math.sin(turn)]), size = 0.17 * wide * (0.65 + 0.7 * rnd());
        const open = Math.min(1, Math.max(0.05, deep - 0.15 + 0.2 * up) * (0.35 + 0.65 * Math.min(1, p[1] * 2.2)));
        out.card(p.map((v, j) => v - d[j] * size * 0.35), d, unit(cross(d, [Math.cos(turn + 1.2), 0.7, Math.sin(turn + 1.2)])), size, size * 0.4, 0.15, 0.3, rows, Math.floor(rnd() * SPRIGS), () => [1, open, p[1], own]);
    }
    return out.mesh();
}

/** A broad tree one high, its crown as wide as it is tall: limbs out of a short bole, forking twice. */
function treeMesh(seed, { twigs, wide, sides, fine, rows }) {
    const rnd = random(seed * 797 + 11), out = new Soup(), boughs = [], lean = 0.05 * rnd(), way = rnd() * 6.283;
    const limb = (from, d0, len, r, depth, own) => {
        const line = [from], n = depth ? 4 : 6;
        let d = d0, q = from;
        for (let k = 1; k <= n; k++) {
            // (Each turns here and there, and toward the light.)
            d = unit([d[0] + 0.34 * (rnd() - 0.5), d[1] + 0.07 + 0.22 * (rnd() - 0.5), d[2] + 0.34 * (rnd() - 0.5)]);
            q = q.map((x, j) => x + d[j] * len / n);
            line.push(q);
        }
        if (depth < 2 || fine) out.tube(line, line.map((_, k) => r * (1 - 0.72 * k / n)), Math.max(3, sides - 3 * depth), 0.1, (t) => [0, 0, from[1] + (q[1] - from[1]) * t, own]);
        if (depth) boughs.push({ line, len, own: rnd() });
        if (depth === 2) return;
        const forks = depth ? 5 : 7;
        for (let k = 0; k < forks; k++) {
            const [p, on] = along(line, 0.3 + 0.7 * (k + 0.5 * rnd()) / forks), a = k * 2.4 + rnd(), s = unit(cross(on, [0.2, 1, 0.1])), u = cross(s, on);
            limb(p, unit(on.map((x, j) => 0.6 * x + s[j] * Math.cos(a) + u[j] * Math.sin(a) + (j === 1 ? 0.2 : 0))), len * (0.62 - 0.22 * k / forks) * (0.75 + 0.5 * rnd()), r * 0.42, depth + 1, own);
        }
    };
    const bole = Array.from({ length: 8 }, (_, k) => { const t = k / 7 * 0.58; return [Math.cos(way) * lean * t + 0.012 * noise(t * 5, seed * 7.7, 1), t - 0.02, Math.sin(way) * lean * t + 0.012 * noise(t * 5, seed * 7.7, 5)]; });
    out.tube(bole, bole.map((_, k) => 0.030 * (1 - 0.75 * k / 7) + 0.016 * Math.exp(-k * 1.4)), sides, 0.1, (t) => [0, 0, t * 0.58, 0.5]);
    const limbs = 10;
    for (let k = 0; k < limbs; k++) {
        const s = 0.34 + 0.64 * (k + 0.5 * rnd()) / limbs, [p] = along(bole, s), a = k * 2.4 + 0.8 * rnd(), rise = 0.2 + 1.5 * s ** 2;
        limb(p, unit([Math.cos(a), rise, Math.sin(a)]), 0.33 * (1.1 - 0.35 * s) * (0.8 + 0.4 * rnd()), 0.016 * (1.2 - 0.6 * s), 0, rnd());
    }
    const reach = boughs.reduce((a, b) => a + b.len, 0);
    for (const { line, len, own } of boughs) {
        const n = twigs * len / reach, count = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
        for (let i = 0; i < count; i++) {
            const [p, on] = along(line, i === 0 ? 0.96 : 0.1 + 0.9 * rnd() ** 0.8), a = rnd() * 6.283, mine = (own + 0.61 * i) % 1;
            // (As many up and down as out: a crown is heaped, not laid in shelves.)
            const d = unit([on[0] * 0.5 + 0.7 * Math.cos(a), on[1] * 0.4 + 1.5 * (rnd() - 0.42), on[2] * 0.5 + 0.7 * Math.sin(a)]), size = 0.066 * wide * (0.7 + 0.6 * rnd());
            // (How far out of the crown's middle it is.)
            const open = Math.min(1, Math.max(0.05, 2.1 * Math.hypot(p[0], 0.9 * (p[1] - 0.52), p[2]) - 0.1 + 0.25 * (p[1] - 0.5)));
            out.card(p, d, unit(cross(d, [Math.cos(a + 1), 1.4, Math.sin(a + 1)])), size, size * 0.4, 0.2, 0.25, rows, Math.floor(rnd() * SPRIGS), () => [1, open, p[1], mine]);
        }
    }
    return out.mesh();
}

/**
 * The lengths a hedge is laid in along `line` ([x, z] points), `high` (m, or
 * high(x, z)) standing on heightAt(x, z), with gaps where `open(x, z)`: rows for growHedges.
 */
export function hedgeAlong(line, high, heightAt, open = () => false) {
    const out = [], tall = typeof high === 'function' ? high : () => high;
    let k = 0, [x, z] = line[0];
    const step = (from, d) => {
        // On along the line to where it is d m from there.
        let [px, pz] = from;
        while (k < line.length - 1) {
            const [tx, tz] = line[k + 1], l = Math.hypot(tx - px, tz - pz);
            if (l >= d) return [px + (tx - px) * d / l, pz + (tz - pz) * d / l];
            d -= l; px = tx; pz = tz; k++;
        }
        return null;
    };
    for (;;) {
        const h = tall(x, z), next = step([x, z], h * LONG * 0.94);
        if (!next) return out;
        const mx = (x + next[0]) / 2, mz = (z + next[1]) / 2, y0 = heightAt(x, z), y1 = heightAt(...next), run = Math.hypot(next[0] - x, next[1] - z);
        if (!open(mx, mz)) out.push([mx, (y0 + y1) / 2, mz, Math.atan2(-(next[1] - z), next[0] - x), h, Math.atan2(y1 - y0, run)]);
        [x, z] = next;
    }
}

/**
 * Grown where they stand: `hedges` as hedgeAlong gives them, `trees` each [x,
 * y, z, height] (m), `bark` the bark's scan (scans.js). Gives their nodes,
 * whose hook has a `year`, and `through` as birches.js's.
 */
export async function growHedges(scene, { hedges, trees = [], bark, rnd }) {
    const KINDS = 3, thorn = Array.from({ length: KINDS }, () => new Rows()), broad = Array.from({ length: KINDS }, () => new Rows()), nodes = [], sprigs = thornSprigs();
    for (const [i, [x, y, z, yaw, h, pitch]] of hedges.entries()) thorn[i % KINDS].add(yaw + (rnd() < 0.5 ? Math.PI : 0), 0, 0, h * (0.92 + 0.16 * rnd()), x, y + 0.02 - 0.4 * Math.abs(Math.sin(pitch)), z, x, z, rnd(), h);
    for (const [i, [x, y, z, h]] of trees.entries()) broad[i % KINDS].add(rnd() * 6.283, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06, h, x, y - 0.05, z, x, z, rnd(), h);
    const grow = async (name, r, lods, more) => {
        if (!r.count) return;
        const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true });
        node.cullMargin = 0.4;
        await hook(node, 'broadleaf', { through: 1, white: 0, ...more }, { ...sprigs, bark: bark.matter });
        node.hookStill = true;
        nodes.push(node);
    };
    const lods = (mesh, k, levels) => levels.map(([from, parts, to], l) => ({ mesh: mesh(k + 1, parts), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: l === 1 }));
    for (const [k, r] of thorn.entries()) await grow(`hedge ${k}`, r, lods(hedgeMesh, k, [
        [0, { twigs: 1050, wide: 1, stems: 14, rows: 2 }, 11],
        [11, { twigs: 560, wide: 1.35, stems: 8, rows: 1 }, 38],
        [38, { twigs: 210, wide: 2.1, stems: 3, rows: 1 }, 120],
        [120, { twigs: 62, wide: 3.6, stems: 0, rows: 1 }, 0],
    ]), { limber: 0.3, blossom: 1 });
    for (const [k, r] of broad.entries()) await grow(`tree ${k}`, r, lods(treeMesh, k, [
        [0, { twigs: 3600, wide: 1, sides: 12, fine: true, rows: 2 }, 24],
        [24, { twigs: 2600, wide: 1.15, sides: 9, fine: false, rows: 1 }, 65],
        [65, { twigs: 1100, wide: 1.75, sides: 6, fine: false, rows: 1 }, 170],
        [170, { twigs: 360, wide: 2.9, sides: 5, fine: false, rows: 1 }, 0],
    ]), { limber: 0.6, blossom: 0 });
    return nodes;
}
