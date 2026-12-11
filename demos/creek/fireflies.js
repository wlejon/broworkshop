// fireflies.js — fireflies over the damp grass by the stream on warm nights,
// each with its own beat.
import { hook, Rows } from "/lib/nature/build.js";
import { noise, random, smooth, middle, pastEdge, landAt, soilAt, insectsAt } from "/app/land.js";

export async function createFireflies(scene) {
    const rnd = random(909), rows = new Rows();
    for (let i = 0; i < 9000 && rows.count < 260; i++) {
        const z = (rnd() - 0.5) * 80, x = middle(z) + (rnd() - 0.5) * 34, e = pastEdge(x, z);
        if (!insectsAt(x, z) || e < 0.4 || soilAt(x, z) < 0.5 || rnd() > 0.15 + smooth(-0.1, 0.6, noise(x / 5, 3.7, z / 5))) continue;
        const y = landAt(x, z) + 0.25 + 1.3 * rnd() ** 2;
        rows.add(0, 0, 0, 1, x, y, z, x, z, y, rnd() * 100);
    }
    const p = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const mesh = new Mesh({
        positions: new Float32Array(p.flat()), normals: new Float32Array(p.flat()), uvs: new Float32Array(12),
        indices: new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]),
    });
    const node = scene.createInstancedMesh({ name: 'fireflies', mesh, capacity: rows.count, instances: rows.data, castsShadow: false });
    node.cullMargin = 1.5;
    await hook(node, 'firefly', { glow: 0 });
    node.visible = false;
    let shown = -1;
    return {
        node,
        /** (None fly in the rain, nor in the cold.) */
        update({ dark, grey, warm }) {
            node.visible = dark > 0.3 && grey < 0.5 && warm > 0.05;
            const glow = Math.round(170 * smooth(0.3, 0.9, dark) * smooth(0.5, 0.2, grey) * smooth(0.05, 0.5, warm));
            if (glow !== shown) node.setShaderUniform('glow', shown = glow);
        },
    };
}
