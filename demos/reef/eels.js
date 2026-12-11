// eels.js — a garden of eels on the open sand: each stands out of its own
// hole with its face to the current, and picks from it what comes by. Near
// one who swims up, and by night, they are in (eel.bk).
import { grid, hook, Rows } from "/lib/nature/build.js";
import { noise, random, smooth } from "/lib/nature/noise.js";

const TAU = 2 * Math.PI, COUNT = 190;
/** Where they live: the middle of it, and how far it goes (m). */
export const GARDEN = { at: [16, -19.5], wide: 5 };

/** An eel, 1 long, up +Y: rings along it, its head the last of them. eel.bk bends it; a vertex's colour: x its way along, y its way round (0 its belly, 1 its back). */
function eel(level) {
    const sides = [10, 6, 4][level], cuts = [30, 16, 8][level];
    return grid(sides, cuts, (u, v, o) => {
        const a = u * TAU, jaw = smooth(0.9, 0.96, v), r = 0.0155 * (1 + 0.28 * smooth(0.86, 0.93, v)) * Math.sqrt(Math.max(0, 1 - smooth(0.955, 1, v) ** 2)) + 0.0002;
        o.p[0] = r * (1 - 0.18 * jaw) * Math.cos(a); o.p[1] = v; o.p[2] = r * Math.sin(a);
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = v; o.c[1] = 0.5 - 0.5 * Math.sin(a); o.c[2] = 0; o.c[3] = 0;
    });
}

export async function createEels(scene, { shape, net }) {
    const rnd = random(4711), rows = new Rows(), holes = [], spheres = [];
    for (let t = 0; t < 6000 && holes.length < COUNT; t++) {
        const a = rnd() * TAU, r = GARDEN.wide * Math.sqrt(rnd()), x = GARDEN.at[0] + r * Math.cos(a), z = GARDEN.at[1] + 0.8 * r * Math.sin(a);
        // (Thick in the middle, thin at its edge, and none under the rock.)
        if (rnd() < smooth(0.45, 1, r / GARDEN.wide) + 0.5 * noise(x / 1.3, 2.5, z / 1.3) || holes.some((h) => Math.hypot(h[0] - x, h[1] - z) < 0.19)) continue;
        holes.push([x, z]);
    }
    const high = shape.sandAt(new Float32Array(holes.flat()));
    holes.forEach(([x, z], i) => {
        if (shape.clear(x, high[i] + 1, z) < 0.8) return;
        const long = 0.3 + 0.24 * rnd();
        rows.add(0.5 * (rnd() - 0.5), 0, 0, long, x, high[i] - 0.02, z, rnd(), rnd(), rnd(), rnd());
        spheres.push(x, high[i] + 0.2, z, 0.45);
    });
    const lods = [0, 1, 2].map((l) => ({ mesh: eel(l), minDistance: [0, 3, 9][l], maxDistance: [3, 9, 40][l], fade: 0.15, castsShadow: l === 1 }));
    const node = scene.createInstancedMesh({ name: 'eels', mesh: lods[0].mesh, lods, instances: rows.data, capacity: rows.count });
    node.cullMargin = 0.5;
    await hook(node, 'eel', { ...net.uniforms, out: 1 }, net.textures);
    let out = 1;
    return {
        node, count: rows.count,
        get out() { return out; },
        update(dt, day) {
            const want = day.elevation > -1 ? 1 : 0;
            if (out === want) return;
            out = want > out ? Math.min(1, out + dt / 9) : Math.max(0, out - dt / 5);
            node.setShaderUniform('out', out);
        },
    };
}
