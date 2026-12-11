// lip.js — the water the crests throw forward as they break (lip.bk): a
// strip from each column of the water by the shore to the next, for each of
// the crests that are going over there (sea.js's `breakers`).
import { grid, hook, Rows } from "/lib/nature/build.js";

const DOWN = 26;

/** The rolling lips of `sea`; `field` is clouds.js's noise. */
export async function createLip(scene, sea, field) {
    const { buffer, columns, slots, cell, corner } = sea.breakers, rows = new Rows(), [x, z] = sea.shore.uniforms.shore_corner, [w, d] = sea.shore.uniforms.shore_size;
    for (let i = 0; i < columns - 1; i++) for (let k = 0; k < slots; k++) rows.add(0, 0, 0, 1, 0, 0, 0, i, k, 0, 0);
    const node = scene.createInstancedMesh({
        name: 'lip', capacity: (columns - 1) * slots, instances: rows.data, color: [0.5, 0.5, 0.5], alphaCutoff: 0.5, doubleSided: true, castsShadow: false,
        mesh: grid(1, DOWN, (u, v, o) => { o.p[0] = u; o.p[2] = v; }),
    });
    await hook(node, 'lip', { corner, cell, size: [w, d] }, { field, surf: sea.shore.textures.surf });
    node.setShaderBuffer('breakers', buffer());
    node.setCullBounds([x, -5, z], [x + w, 8, z + d]);
    return { node, update() { node.setShaderBuffer('breakers', buffer()); } };
}
