// brush.js — what covers the glen's sides above the meadow: heather, in low
// bushes of wiry shoots with its bells at their tips, and bracken gone over,
// its fronds arching out from their stalks. Both are hung with drawn sprigs
// (sprigs.js), fewer and wider farther off, and stand where ground.bk lays
// their tone: the same two scans say where.
import { hook, Rows, Soup, unit, cross } from "/lib/nature/build.js";
import { SPRIGS, heatherSprigs, brackenSprigs } from "/lib/nature/sprigs.js";
import { eachSite } from "/app/around.js";
import { random, noise, pastEdge, smooth } from "/app/land.js";

/** A heather bush: `cards` shoots out of one root, `wide` times life size. */
function heatherMesh(seed, cards, wide) {
    const rnd = random(seed * 57 + 1), out = new Soup();
    for (let i = 0; i < cards; i++) {
        const a = i * 2.4 + 0.6 * rnd(), out1 = Math.sqrt((i + 0.5) / cards), own = rnd(), lean = 0.1 + 0.95 * out1 * (0.7 + 0.5 * rnd());
        const d = unit([Math.cos(a) * lean, 1, Math.sin(a) * lean]), p = [Math.cos(a) * 0.13 * out1, -0.02, Math.sin(a) * 0.13 * out1];
        const turn = rnd() * 6.283, side = unit(cross(d, [Math.cos(turn), 0.2, Math.sin(turn)])), len = 0.31 * (0.7 + 0.5 * rnd()) * (1 + 0.25 * (wide - 1));
        out.card(p, d, side, len, 0.1 * wide * (0.8 + 0.4 * rnd()), 0.08, 0.2, 2, i % SPRIGS, (s) => [Math.min(1, p[1] + d[1] * len * s + 0.1), own, 0, s]);
    }
    return out.mesh();
}

/** A bracken plant: `fronds` on their stalks, `wide` times as broad as they are, in `rows` lengths. */
function brackenMesh(seed, fronds, wide, rows) {
    const rnd = random(seed * 83 + 7), out = new Soup();
    for (let i = 0; i < fronds; i++) {
        const a = i * 2.4 + 0.8 * rnd(), c = Math.cos(a), s = Math.sin(a), own = rnd(), high = 0.2 + 0.2 * rnd(), lean = 0.12 + 0.2 * rnd();
        const foot = [c * 0.03, -0.03, s * 0.03], top = [c * (0.03 + high * lean), high, s * (0.03 + high * lean)], mid = foot.map((x, j) => (x + top[j]) / 2 - (j === 1 ? 0 : 0.25 * high * lean * (j ? s : c)));
        out.tube([foot, mid, top], [0.004, 0.0035, 0.003].map((r) => r * wide), 3, 1, () => [0.3, own, 1, 0]);
        // (Some are held up, and the old ones have broken over.)
        const broken = rnd() < 0.25, d = unit([c, broken ? -0.25 : 0.35 + 0.5 * rnd(), s]), side = unit([-s + 0.3 * (rnd() - 0.5), 0.5 * (rnd() - 0.5), c + 0.3 * (rnd() - 0.5)]), len = 0.5 * (0.75 + 0.5 * rnd());
        out.card(top, d, side, len, len * 0.36 * wide, broken ? 0.25 : 0.35 + 0.3 * rnd(), 0.18, rows, i % SPRIGS, (t) => [0.55 + 0.45 * t, own, 0, t]);
    }
    return out.mesh();
}

/** The brush on the glen's sides; `scans` are the ground's, as { litter, earth }. */
export async function createBrush(scene, scans) {
    const KINDS = 3, rnd = random(4077), nodes = [];
    const rows = { heather: Array.from({ length: KINDS }, () => new Rows()), bracken: Array.from({ length: KINDS }, () => new Rows()) };
    const place = () => { const r = 8 + 230 * rnd() ** 0.8, a = rnd() * 6.283; return [r * Math.cos(a), r * Math.sin(a)]; };
    eachSite(420000, 0.6, place, (i, x, z, y, slope) => {
        if (slope > 0.95 || y < -1 || pastEdge(x, z) < 5) return;
        const drifts = scans.litter.at(x / 67, z / 67) + 0.5 + 0.5 * scans.earth.at(x / 11, z / 11), bracken = smooth(0.43, 0.36, drifts), chance = rnd();
        if (chance > Math.max(bracken, smooth(0.52, 0.66, drifts))) return;
        // (Thinning out down toward the meadow, and opened by glades of grass.)
        const heather = smooth(0.52, 0.66, drifts - 0.12 * smooth(0.1, 0.6, noise(x / 9, 6.1, z / 9)));
        if (chance > Math.max(heather, bracken) * smooth(1.2, 5, y + 2.2 * noise(x / 6, 3.3, z / 6))) return;
        const kind = heather > bracken ? 'heather' : 'bracken';
        rows[kind][i % KINDS].add(0, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2, 1.2 * (0.7 + 0.7 * rnd()), x, y - 0.03, z, x, z, rnd() * 6.283, rnd());
    });
    const KIND = {
        heather: { bells: 1, sprigs: heatherSprigs(), mesh: (k, [n, wide]) => heatherMesh(k, n, wide), levels: [[34, 1], [20, 1.4], [9, 2.2], [4, 3.6]] },
        bracken: { bells: 0, sprigs: brackenSprigs(), mesh: (k, [n, wide, lengths]) => brackenMesh(k, n, wide, lengths), levels: [[7, 1, 5], [6, 1.1, 3], [11, 0.75, 1], [12, 0.8, 1]] },
    };
    const TO = [0, 9, 30, 85, 260];
    for (const [name, { bells, sprigs, mesh, levels }] of Object.entries(KIND)) for (const [k, r] of rows[name].entries()) {
        const lods = levels.map((level, l) => ({ mesh: mesh(k + 1, level), minDistance: TO[l], maxDistance: TO[l + 1], fade: 0.2, castsShadow: l === 1 }));
        const node = scene.createInstancedMesh({ name: `${name} ${k}`, mesh: lods[0].mesh, capacity: r.count, instances: r.data, lods, doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true });
        node.cullMargin = 0.1;
        await hook(node, 'brush', { bells }, sprigs);
        node.yearly = (year) => ({ out: year.bells });
        node.hookStill = true;
        nodes.push(node);
    }
    return nodes;
}
