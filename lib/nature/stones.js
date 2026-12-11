// stones.js — stones (stone.bk): their meshes, and sorts of them laid about
// the eye by a place's own rules (its lay.bk's k_stones).
import { grid, hook } from "/lib/nature/build.js";
import { noise, random } from "/lib/nature/noise.js";

/** A stone of unit size: a ball knocked about, worn smooth where `worn` is 1, as far down it as `down` (0..1). */
export function stoneMesh(seed, worn, rings, rock, size, down = 1) {
    const s = seed * 13.7, rnd = random(seed * 7919 + 3);
    const flat = 0.5 + 0.3 * rnd(), long = 1.05 + 0.45 * rnd();
    const cuts = Array.from({ length: worn > 0.5 ? 3 : 9 }, () => {
        const a = rnd() * 6.283, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y);
        return [r * Math.cos(a), y, r * Math.sin(a), 0.6 + 0.25 * rnd()];
    });
    return grid(rings * 2, rings, (u, v, out) => {
        const a = u * 2 * Math.PI, b = v * down * Math.PI;
        const x = Math.sin(b) * Math.cos(a), y = Math.cos(b), z = -Math.sin(b) * Math.sin(a);
        let r = 1 + 0.2 * noise(x * 1.3 + s, y * 1.3, z * 1.3);
        // Broken faces: each cut takes off what stands past its plane, softly.
        for (const c of cuts) {
            const h = (x * c[0] + y * c[1] + z * c[2]) * r - c[3];
            if (h > 0) r -= h * (worn > 0.5 ? 0.45 : 0.88);
        }
        r += (1 - 0.7 * worn) * (0.07 * noise(x * 3.1 + s, y * 3.1, z * 3.1) + 0.03 * noise(x * 7.7, y * 7.7 + s, z * 7.7));
        // The scan's relief, laid from three sides as stone.bk lays its colour.
        if (rock) {
            const wx = Math.abs(x) ** 6, wy = Math.abs(y) ** 6, wz = Math.abs(z) ** 6, q = r * size / rock.size;
            r += 0.05 / size * (wx * rock.at(z * q, y * q) + wy * rock.at(x * q, z * q) + wz * rock.at(x * q, y * q)) / (wx + wy + wz);
        }
        out.p[0] = x * r * long; out.p[1] = y * r * flat; out.p[2] = z * r;
        out.uv[0] = u; out.uv[1] = v;
    });
}

/**
 * Stones of one shape: `seed`, how `worn`, and their levels, as many `rings`
 * as each has to a distance of `reach`. look: stone.bk's uniforms and `maps`.
 */
export async function stoneNode(scene, { name, seed, worn, rings, reach, down = 1, rows = null, look, maps }) {
    const lods = rings.map((n, i) => ({ mesh: stoneMesh(seed, worn, n, null, 0, down), minDistance: i ? reach[i - 1] : 0, maxDistance: reach[i], fade: 0.12, castsShadow: i === Math.min(1, rings.length - 1) }));
    const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, lods, ...(rows ? { capacity: rows.count, instances: rows.data } : { capacity: 1 }) });
    await hook(node, 'stone', look, maps);
    node.hookStill = true;
    return node;
}

/**
 * Lay `sorts` of stones about the eye with `layAbout` (around.js). Each is
 * { name, sort (k_stones' own), kinds (shapes), thick (how many a square
 * metre), least, most (their sizes, m), worn, rings, reach, cell, down, look }.
 * `lie` is layAbout's { wants, band } and what more `settings` k_stones has;
 * what follows the eye is added to `about`.
 */
export async function layStones(scene, layAbout, sorts, about, { maps, look: common = {}, settings = {}, ...lie }) {
    const nodes = [];
    for (const [s, { name, sort, kinds, thick, least, most, worn, rings, reach, cell, down, look }] of sorts.entries()) {
        for (let k = 0; k < kinds; k++) {
            const seed = 10 * s + k + 1;
            const node = await stoneNode(scene, { name: `${name} ${k}`, seed: 60 + seed, worn, rings, reach, down, look: { ...look, ...common }, maps });
            node.castsShadow = most > 0.02;
            nodes.push(node);
            about.push(layAbout(node, {
                kernel: 'k_stones', cell, per: Math.max(1, Math.round(thick * cell * cell / kinds)), reach: reach.at(-1) * 1.05,
                settings: { seed, sort, least, most, ...settings }, ...lie,
            }));
        }
    }
    return nodes;
}
