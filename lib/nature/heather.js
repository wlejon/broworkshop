// heather.js — heather: low bushes of wiry shoots with their bells at the
// tips, each shoot a drawn sprig (sprigs.js), fewer and wider farther off.
import { hook, Rows, Soup, unit, cross } from "/lib/nature/build.js";
import { SPRIGS, heatherSprigs } from "/lib/nature/sprigs.js";
import { random } from "/lib/nature/noise.js";

/** A bush: `cards` shoots out of one root, `wide` times life size. */
export function heatherMesh(seed, cards, wide) {
    const rnd = random(seed * 57 + 1), out = new Soup();
    for (let i = 0; i < cards; i++) {
        const a = i * 2.4 + 0.6 * rnd(), out1 = Math.sqrt((i + 0.5) / cards), own = rnd(), lean = 0.1 + 0.95 * out1 * (0.7 + 0.5 * rnd());
        const d = unit([Math.cos(a) * lean, 1, Math.sin(a) * lean]), p = [Math.cos(a) * 0.13 * out1, -0.02, Math.sin(a) * 0.13 * out1];
        const turn = rnd() * 6.283, side = unit(cross(d, [Math.cos(turn), 0.2, Math.sin(turn)])), len = 0.31 * (0.7 + 0.5 * rnd()) * (1 + 0.25 * (wide - 1));
        out.card(p, d, side, len, 0.1 * wide * (0.8 + 0.4 * rnd()), 0.08, 0.2, 2, i % SPRIGS, (s) => [Math.min(1, p[1] + d[1] * len * s + 0.1), own, 0, s]);
    }
    return out.mesh();
}

/** Some set by hand, each [x, y, z, size], to be seen from near by: their node, for the year. */
export async function setHeather(scene, places, rnd) {
    const rows = new Rows();
    for (const [x, y, z, size] of places) rows.add(0, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, size, x, y, z, x, z, rnd() * 6.283, rnd());
    const lods = [[34, 1, 0, 9, false], [20, 1.4, 9, 60, true]].map(([cards, wide, minDistance, maxDistance, castsShadow], l) => ({ mesh: heatherMesh(l + 1, cards, wide), minDistance, maxDistance, fade: 0.2, castsShadow }));
    const node = scene.createInstancedMesh({ name: 'heather', mesh: lods[0].mesh, capacity: rows.count, instances: rows.data, lods, doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true });
    node.cullMargin = 0.1;
    await hook(node, 'brush', { bells: 1 }, heatherSprigs());
    node.yearly = (year) => ({ out: year.bells });
    node.hookStill = true;
    return node;
}
