// drips.js — what is let go of after a shower: from the low places along the
// log a drop gathers, hangs, and falls in the stream, and out of the trees by
// the eye they come down here and there, the less often the drier it gets.
import { hook, Rows } from "/lib/nature/build.js";
import { random, landAt } from "/app/land.js";

const SHUTTER = 1 / 90;
/** How many at once fall from the trees, from how far off the eye (m), and the fastest a drop falls (m/s). */
const FROM_TREES = 90, NEAR = 17, FASTEST = 7.5;

/** `places`: [x, y, z] they hang from on the log; `trees`: [x, y, z, height] of each. onDrop(at) as one comes down in the water. */
export async function createDrips(scene, places, trees) {
    const rnd = random(808), each = places.filter((p) => p[1] > 0.08 && landAt(p[0], p[2]) < -0.02).map((at) => ({ at, wait: 3 * rnd(), slow: 0.8 + 2.4 * rnd(), y: at[1], v: 0, falls: false }));
    const loose = Array.from({ length: FROM_TREES }, () => ({ at: [0, 0, 0], wait: 4 * rnd(), y: 0, v: 0, falls: false }));
    const card = new Mesh({
        positions: new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'drips', mesh: card, capacity: each.length + FROM_TREES, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    node.cullMargin = 0.2;
    node.visible = false;
    await hook(node, 'drip');

    // The trees about the eye, found again as it goes.
    let by = [], from = [1e9, 0];
    const look = (eye) => {
        if (Math.hypot(eye[0] - from[0], eye[2] - from[1]) < 2) return;
        from = [eye[0], eye[2]];
        by = trees.filter((t) => Math.hypot(t[0] - eye[0], t[2] - eye[2]) < NEAR);
    };
    /** Let go of one under the crown of one of them. */
    const shed = (d) => {
        const [x, y, z, h] = by[Math.floor(rnd() * by.length)], a = rnd() * 6.283, r = 0.2 * h * Math.sqrt(0.03 + 0.97 * rnd());
        const at = [x + r * Math.cos(a), y + h * (0.16 + 0.3 * rnd()), z + r * Math.sin(a)];
        Object.assign(d, { at, y: at[1], v: 0, falls: true, down: Math.max(0, landAt(at[0], at[2])) });
    };
    const fall = (d, dt) => { d.v = Math.min(FASTEST, d.v + 9.8 * dt); d.y -= d.v * dt; };
    const drips = {
        node, each, loose, onDrop: null,
        update(dt, eye, wet) {
            look(eye);
            node.visible = wet > 0.1 || [...each, ...loose].some((d) => d.falls);
            if (!node.visible) return;
            const rows = new Rows(), show = (d, size) => rows.add(Math.atan2(eye[0] - d.at[0], eye[2] - d.at[2]), 0, 0, 1, d.at[0], d.y, d.at[2], 0.0028 * size, 0.006 * size + d.v * SHUTTER, 0, 0);
            for (const d of each) {
                if (d.falls) {
                    fall(d, dt);
                    if (d.y < 0) { drips.onDrop?.([d.at[0], 0, d.at[2]]); Object.assign(d, { falls: false, v: 0, y: d.at[1], wait: d.slow * (0.6 + 0.8 * rnd()) / Math.max(0.1, wet) }); }
                } else if ((d.wait -= dt) < 0 && wet > 0.1) d.falls = true;
                // (Gathering, for its last second.)
                const size = d.falls ? 1 : Math.max(0, 1 - Math.max(0, d.wait));
                if (size > 0.05) show(d, size);
            }
            for (const d of loose) {
                if (d.falls) {
                    fall(d, dt);
                    if (d.y > d.down) { show(d, 1); continue; }
                    if (d.down === 0) drips.onDrop?.([d.at[0], 0, d.at[2]]);
                    Object.assign(d, { falls: false, wait: -Math.log(1 - rnd()) * 1.2 / Math.max(0.1, wet * wet) });
                } else if ((d.wait -= dt) < 0 && wet > 0.1 && by.length) shed(d);
            }
            node.setInstances(rows.data);
        },
    };
    return drips;
}
