// drips.js — what the log lets go after a shower: from the low places along
// it a drop gathers, hangs, and falls in the stream, the less often the
// drier it gets.
import { hook, Rows } from "/app/build.js";
import { random, landAt } from "/app/land.js";

const SHUTTER = 1 / 90;

/** `places`: [x, y, z] they hang from. onDrop(at) as one comes down in the water. */
export async function createDrips(scene, places) {
    const rnd = random(808), each = places.filter((p) => p[1] > 0.08 && landAt(p[0], p[2]) < -0.02).map((at) => ({ at, wait: 3 * rnd(), slow: 0.8 + 2.4 * rnd(), y: at[1], v: 0, falls: false }));
    const card = new Mesh({
        positions: new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'drips', mesh: card, capacity: each.length, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    node.cullMargin = 0.2;
    node.visible = false;
    await hook(node, 'drip');
    const drips = {
        node, each, onDrop: null,
        update(dt, eye, wet) {
            node.visible = wet > 0.1 || each.some((d) => d.falls);
            if (!node.visible) return;
            const rows = new Rows();
            for (const d of each) {
                if (d.falls) {
                    d.v += 9.8 * dt;
                    d.y -= d.v * dt;
                    if (d.y < 0) { drips.onDrop?.([d.at[0], 0, d.at[2]]); Object.assign(d, { falls: false, v: 0, y: d.at[1], wait: d.slow * (0.6 + 0.8 * rnd()) / Math.max(0.1, wet) }); }
                } else if ((d.wait -= dt) < 0 && wet > 0.1) d.falls = true;
                // (Gathering, for its last second.)
                const size = d.falls ? 1 : Math.max(0, 1 - Math.max(0, d.wait));
                if (size > 0.05) rows.add(Math.atan2(eye[0] - d.at[0], eye[2] - d.at[2]), 0, 0, 1, d.at[0], d.y, d.at[2], 0.0028 * size, 0.006 * size + d.v * SHUTTER, 0, 0);
            }
            node.setInstances(rows.data);
        },
    };
    return drips;
}
