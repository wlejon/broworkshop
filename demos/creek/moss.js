// moss.js — moss with a thickness: cushions of sprigs grown over what the
// hooks colour as mossy (log.bk, stone.bk), so it has a pile and a soft edge.
import { hook, Soup, unit, cross } from "/lib/nature/build.js";
import { random } from "/app/land.js";

const PER = 1500;       // cushions a square metre
const WIDE = 0.021;     // a cushion's radius, m

/** A cushion: sprigs of `rows` lengths, `stout` times life size, tallest at its heart and leaning out from it. */
function cushionMesh(seed, sprigs, rows, stout) {
    const rnd = random(seed), out = new Soup();
    for (let i = 0; i < sprigs; i++) {
        const a = i * 2.39996 + 0.5 * rnd(), off = Math.sqrt((i + rnd()) / sprigs), r = WIDE * off, own = rnd();
        const tall = (0.0105 - 0.006 * off * off) * (0.65 + 0.7 * rnd()), lean = 0.25 + 0.95 * off + 0.5 * (rnd() - 0.5), half = 0.00062 * stout * (0.8 + 0.5 * rnd());
        const way = [Math.cos(a + rnd() - 0.5), Math.sin(a + rnd() - 0.5)], turn = rnd() * 6.283, s = [Math.cos(turn), 0, Math.sin(turn)];
        let last = -1;
        for (let k = 0; k <= rows; k++) {
            // It droops over toward its tip.
            const t = k / rows, o = tall * lean * t * (0.5 + 0.7 * t), y = tall * (t - 0.3 * t * t * Math.min(1, lean)) - 0.003;
            const p = [r * Math.cos(a) + way[0] * o, y, r * Math.sin(a) + way[1] * o], n = unit([way[0] * (0.3 + 0.9 * off), 1, way[1] * (0.3 + 0.9 * off)]), c = [t, own, off, 1], w = half * (1 - 0.35 * t);
            if (k === rows) { const tip = out.vertex(p, n, c); out.i.push(last, last + 1, tip); break; }
            const l = out.vertex(p.map((x, j) => x - s[j] * w), n, c);
            out.vertex(p.map((x, j) => x + s[j] * w), n, c);
            if (k) out.i.push(last, last + 1, l, l, last + 1, l + 1);
            last = l;
        }
    }
    return out.mesh();
}

/**
 * Cushions on a mesh, strewn evenly over its faces: `row` is its instance
 * (16 floats), holds({ p, n, at, color, uv }) how surely moss is at a place
 * (0..1), p and n in the world, `at` in the mesh; over(uv), where the hook
 * reads its moss there (m; else by x and z in the world).
 */
function strewn(into, { mesh, row, holds, over }, rnd) {
    const { positions: P, normals: N, colors: C, uvs: U, indices: I } = mesh;
    const turned = (v, w) => [0, 4, 8].map((r) => row[r] * v[0] + row[r + 1] * v[1] + row[r + 2] * v[2] + w * row[r + 3]);
    const mixed = (from, width, t, b) => Array.from({ length: width }, (_, k) => from[t[0] * width + k] * b[0] + from[t[1] * width + k] * b[1] + from[t[2] * width + k] * b[2]);
    const big = Math.cbrt(Math.abs(row[0] * (row[5] * row[10] - row[6] * row[9]) - row[1] * (row[4] * row[10] - row[6] * row[8]) + row[2] * (row[4] * row[9] - row[5] * row[8])));
    for (let f = 0; f < I.length; f += 3) {
        // (Number by number: most of the faces are too small to have one.)
        const i = 3 * I[f], j = 3 * I[f + 1], k = 3 * I[f + 2], ax = P[i], ay = P[i + 1], az = P[i + 2];
        const ux = P[j] - ax, uy = P[j + 1] - ay, uz = P[j + 2] - az, vx = P[k] - ax, vy = P[k + 1] - ay, vz = P[k + 2] - az;
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, due = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz) * big * big * PER;
        let left = Math.floor(due + rnd());
        if (left <= 0) continue;
        const t = [I[f], I[f + 1], I[f + 2]];
        for (; left > 0; left--) {
            const s = Math.sqrt(rnd()), e = rnd(), bary = [1 - s, s * (1 - e), s * e], n = unit(turned(mixed(N, 3, t, bary), 0));
            if (n[1] < -0.1) continue;
            const at = mixed(P, 3, t, bary), p = turned(at, 1);
            const held = holds({ p, n, at, color: C && mixed(C, 4, t, bary), uv: U && mixed(U, 2, t, bary) });
            if (held < 0.25 + 0.4 * rnd()) continue;
            // Upright on the face, but turned half back to the light.
            const up = unit([n[0], n[1] + 0.35, n[2]]), yaw = rnd() * 6.283, x = unit(cross(up, [Math.cos(yaw), 0.02, Math.sin(yaw)])), z = cross(x, up), g = (0.7 + 0.6 * rnd()) * (0.6 + 0.4 * held);
            into.push(x[0] * g, up[0] * g, z[0] * g, p[0], x[1] * g, up[1] * g, z[1] * g, p[1], x[2] * g, up[2] * g, z[2] * g, p[2], ...(over ? over(mixed(U, 2, t, bary)) : [p[0], p[2]]), rnd(), held);
        }
    }
}

/** Moss on all of `beds`, each as strewn() takes it. */
export async function createMoss(scene, scans, beds) {
    const rows = [], rnd = random(90210);
    for (const bed of beds) strewn(rows, bed, rnd);
    const lods = [[0, 64, 2, 1, 0.9], [0.9, 30, 1, 1.7, 2.2], [2.2, 12, 1, 3.6, 6], [6, 5, 1, 8, 16]]
        .map(([from, sprigs, steps, stout, to]) => ({ mesh: cushionMesh(611, sprigs, steps, stout), minDistance: from, maxDistance: to, fade: 0.25, castsShadow: false }));
    const node = scene.createInstancedMesh({ name: 'moss', mesh: lods[0].mesh, capacity: rows.length / 16, instances: new Float32Array(rows), lods, doubleSided: true, castsShadow: false });
    node.hookStill = true;
    await hook(node, 'moss', {}, { moss: scans.moss.matter });
    return node;
}
