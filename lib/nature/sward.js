// sward.js — grass: tufts of blades (grass.bk), sown about the eye by a
// place's own rules (its lay.bk's k_tufts) in sowings each thinner than the
// last and reaching farther.
import { hook, Soup, unit } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";

/** A tuft: `blades` of them, each `segs` long, spread over `reach` m and widened by `wide`. */
export function tuftMesh(seed, blades, segs, reach, wide, tall) {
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
 * Sow `sown` about the eye with `layAbout` (around.js). Each is { name, sort
 * (k_tufts' own), kinds, thick (how many tufts a square metre, or a metre with
 * `along`, an x for each z), cell, tall, levels: [blades, lengths, breadth,
 * how far out they stand (m), to what distance], tint (its blades' colour,
 * over a meadow's), sways (how far a gust takes its tips, m) }. What follows
 * the eye is added to `about`.
 */
export async function sow(scene, layAbout, sown, about, wants) {
    const nodes = [];
    for (const [s, { name, sort, kinds, thick, cell, tall, along = null, tint = [1, 1, 1], sways = 0.045, levels }] of sown.entries()) {
        for (let k = 0; k < kinds; k++) {
            const seed = 100 + 10 * s + k, reach = levels.at(-1)[4];
            // (Of the nearest two, the plainer casts the shadows of both.)
            const caster = levels.findIndex((l) => l[4] > 2);
            const lods = levels.map(([blades, segs, wide, out, to], i) => ({
                mesh: tuftMesh(800 + seed, blades, segs, out, wide, tall), minDistance: i ? levels[i - 1][4] : 0, maxDistance: to, fade: 0.25, castsShadow: i === caster,
            }));
            const node = scene.createInstancedMesh({ name: `${name} ${k}`, mesh: lods[0].mesh, capacity: 1, lods, doubleSided: true, castsShadow: true });
            node.cullMargin = Math.max(0.1, 2 * sways);
            await hook(node, 'grass', { dew: 0, tint, sways });
            node.hookStill = true;
            nodes.push(node);
            about.push(layAbout(node, {
                kernel: 'k_tufts', cell, per: Math.round(thick * cell * (along ? 1 : cell) / kinds), reach, along,
                settings: { seed, sort, reach: levels.at(-1)[3], tall }, wants: along ? () => true : wants,
            }));
        }
    }
    return nodes;
}
