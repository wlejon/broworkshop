// spray.js — what the waves splash up as they break, near the eye: thrown and
// let fall on the GPU (spray.bk) and drawn by thrown.bk.
import { hook, kernels, Rows } from "/lib/nature/build.js";

const COUNT = 16000, REACH = 48;

/** The spray of `sea` (sea.js): update(dt, eye, breeze). */
export async function createSpray(scene, sea) {
    const { surf } = sea.shore.textures, { shore_corner: corner, shore_size: size } = sea.shore.uniforms;
    const m = await kernels('spray'), drops = bro.kernel.createBuffer(32 * COUNT), throw_ = m.kernel('k_spray');
    m.kernel('k_none').dispatch(2 * COUNT, drops);
    const rows = new Rows();
    for (let i = 0; i < COUNT; i++) rows.add(0, 0, 0, 1, 0, 0, 0, i, 0, 0, 0);
    const node = scene.createInstancedMesh({
        name: 'spray', capacity: COUNT, instances: rows.data, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true,
        mesh: new Mesh({
            positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
            uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
        }),
    });
    await hook(node, 'thrown');
    node.setShaderBuffer('drops', drops);
    node.setCullBounds([corner[0], -5, corner[1]], [corner[0] + size[0], 12, corner[1] + size[1]]);
    let turn = 0;
    return {
        node,
        update(dt, eye, breeze) {
            if (dt <= 0) return;
            // (None is thrown up where the eye is too far from the surf to see it.)
            const off = Math.hypot(...[0, 2].map((i, k) => Math.max(corner[k] - eye[i], eye[i] - corner[k] - size[k], 0)));
            node.visible = off < REACH && eye[1] < REACH;
            if (!node.visible) return;
            const wind = breeze.way.map((v) => 2.5 * v * breeze.strength);
            throw_.dispatch(COUNT, surf.buffer, sea.breakers.buffer(), drops, { nx: surf.width, nz: surf.height, cell: size[0] / surf.width, corner, eye, reach: REACH, wind, dt, turn: turn = (turn + 1) % 1e6 });
        },
    };
}
