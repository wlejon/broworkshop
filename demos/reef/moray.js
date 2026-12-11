// moray.js — giant morays, each with its head out of a hole in a steep side
// of the reef: it sways, works its jaw as it breathes, and draws back in as
// one swims near (moray.bk).
import { grid, hook, Rows } from "/lib/nature/build.js";
import { random, smooth } from "/lib/nature/noise.js";

const TAU = 2 * Math.PI, COUNT = 4;

/**
 * A moray's neck and head, 1 long, out along +Y, its back toward +X: rings
 * along it, taller than broad. A vertex's colour: x its way along, y its way
 * round (0 the belly, 1 the back), z how far it is the lower jaw.
 */
function moray(level) {
    const sides = [16, 10, 6][level], cuts = [26, 14, 7][level];
    return grid(sides, cuts, (u, v, o) => {
        const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
        // (Thick, and thinning to its snout from the gills on.)
        // (Its head tapers a long way to a pointed snout, the last of it rounded.)
        const r = 0.11 * (1 - 0.08 * v) * (1 - 0.72 * smooth(0.62, 0.985, v)) * Math.sqrt(Math.max(0, 1 - smooth(0.93, 1, v) ** 2)) + 0.002;
        const tall = 1.3 - 0.2 * smooth(0.8, 1, v);
        o.p[0] = r * tall * c; o.p[1] = v; o.p[2] = r * 0.78 * s;
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = v; o.c[1] = 0.5 + 0.5 * c; o.c[2] = smooth(0.74, 0.82, v) * smooth(0.1, -0.35, c); o.c[3] = r / 0.11;
    });
}

/** Places on the reef's steep sides, `count` of them, with open water before them and no other near. */
function holes(shape, colonies, count, rnd) {
    const found = [];
    for (const c of [...colonies].sort(() => rnd() - 0.5)) {
        if (found.length >= count) break;
        if (Math.abs(c.n[1]) > 0.35 || c.p[1] > -3 || c.p[1] < -8) continue;
        // (Not out of the coral but the bare rock beside it: along the rock from it, and in to where the rock is.)
        const side = [c.n[2], 0, -c.n[0]], l = Math.hypot(...side), away = 0.35 + 0.6 * c.size;
        let q = c.p.map((v, i) => v + away * side[i] / l + 0.4 * c.n[i]);
        for (let k = 0; k < 30 && shape.clear(...q) > 0.01; k++) q = q.map((v, i) => v - Math.min(0.05, shape.clear(...q)) * c.n[i]);
        const e = 0.08, g = [0, 1, 2].map((a) => { const u = [...q], w = [...q]; u[a] += e; w[a] -= e; return shape.clear(...u) - shape.clear(...w); }), gl = Math.hypot(...g) || 1, n = g.map((v) => v / gl);
        const out = n.map((v, i) => q[i] + 0.9 * v);
        if (Math.abs(shape.clear(...q)) > 0.03 || Math.abs(n[1]) > 0.4 || shape.clear(...out) < 0.6 || found.some((h) => Math.hypot(...h.p.map((v, i) => v - q[i])) < 6)) continue;
        found.push({ p: q, n });
    }
    return found;
}

export async function createMorays(scene, { shape, garden, net }) {
    const rnd = random(9090), rows = new Rows(), at = holes(shape, garden.colonies.filter((c) => c.kind === 'boulder' || c.kind === 'lumps'), COUNT, rnd);
    for (const { p, n } of at) {
        // (Out along the rock's normal, its back as near up as that lets it.)
        const y = n, up = [0, 1, 0].map((v, i) => v - n[1] * n[i]), l = Math.hypot(...up), x = up.map((v) => v / l), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
        const s = 0.85 + 0.2 * rnd(), sunk = 0.12, o = p.map((v, i) => v - sunk * n[i]);
        rows.at.push(s * x[0], s * y[0], s * z[0], o[0], s * x[1], s * y[1], s * z[1], o[1], s * x[2], s * y[2], s * z[2], o[2], rnd(), rnd(), rnd(), rnd());
    }
    const lods = [0, 1, 2].map((l) => ({ mesh: moray(l), minDistance: [0, 4, 11][l], maxDistance: [4, 11, 40][l], fade: 0.15, castsShadow: l === 1 }));
    const node = scene.createInstancedMesh({ name: 'morays', mesh: lods[0].mesh, lods, instances: rows.data, capacity: Math.max(1, rows.count) });
    node.cullMargin = 0.6;
    await hook(node, 'moray', { ...net.uniforms }, net.textures);
    return { node, at, count: rows.count };
}
