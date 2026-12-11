// birch.js — where the glen's birches stand (lib/nature/birches.js): in small
// groups on the flat and up the gullies. And the odd spruce long dead among
// the living.
import { growBirches } from "/lib/nature/birches.js";
import { eachSite } from "/app/around.js";
import { noise, random, middle, pastEdge, landAt, slopeAt, smooth } from "/app/land.js";

/**
 * The birches and the snags. Where each stands is added to `stands`: x, y, z
 * and its height; `standing` has the birches' alone.
 */
export async function createBirches(scene, scans, stands) {
    const rnd = random(9091), standing = [], snags = [];
    const plant = (x, z, h) => {
        const at = [x, landAt(x, z), z, h];
        stands.push(at);
        standing.push(at);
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
    for (let i = 0; i < 4000 && snags.length < 46; i++) {
        const near = stands[Math.floor(rnd() * stands.length)], a = rnd() * 6.283, x = near[0] + 6 * Math.cos(a), z = near[2] + 6 * Math.sin(a);
        if (pastEdge(x, z) < 12 || Math.hypot(x, z) > 330 || slopeAt(x, z, 1) > 0.9 || !clear(x, z, 3)) continue;
        const at = [x, landAt(x, z), z, 7 + 8 * rnd()];
        snags.push(at);
        stands.push(at);
    }
    return { nodes: await growBirches(scene, { birches: standing, snags, bark: scans.bark, rnd }), standing };
}
