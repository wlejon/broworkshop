// Herd bench: N cows (halt's body) walking circles on flat ground.
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { Beast, bodyOf, frameOf, skinned } from "/lib/nature/beast.js";
import { footing } from "/lib/nature/footing.js";

const FRAME = frameOf({
    spine: [
        ['pelvis', [0, 1.20, -0.62], -1], ['loin', [0, 1.20, -0.12], 0], ['chest', [0, 1.10, 0.42], 1],
        ['neck0', [0, 1.14, 0.66], 2], ['neck1', [0, 1.23, 0.90], 3], ['neck2', [0, 1.33, 1.11], 4], ['head', [0, 1.43, 1.29], 5],
        ['ear+', [0.095, 1.455, 1.275], 6], ['ear-', [-0.095, 1.455, 1.275], 6], ['tail', [0, 1.33, -0.96], 0],
    ],
    fore: [[0.17, 1.02, 0.44], [0.185, 0.76, 0.37], [0.165, 0.43, 0.43], [0.165, 0.115, 0.42], [0.165, 0.014, 0.475]],
    hind: [[0.17, 1.08, -0.66], [0.21, 0.78, -0.50], [0.17, 0.52, -0.84], [0.17, 0.125, -0.80], [0.17, 0.014, -0.74]],
    neck: { up: [0.02, 0.04, 0.02, -0.05], down: [0.78, 0.42, 0.26, -0.62] },
    stride: 1.05,
});

function build() {
    const parts = [], add = (bone, a, b, ra, rb, flat = 1) => parts.push({ bone: FRAME.of[bone] ?? bone, a, b, ra, rb, flat });
    add('pelvis', [0, 1.13, -0.86], [0, 1.11, -0.58], 0.20, 0.265, 0.98);
    add('pelvis', [0, 1.08, -0.58], [0, 1.015, -0.22], 0.275, 0.345, 0.94);
    add('loin', [0, 1.015, -0.22], [0, 0.985, 0.16], 0.345, 0.365, 0.94);
    add('chest', [0, 0.985, 0.16], [0, 0.99, 0.46], 0.365, 0.305, 0.80);
    add('chest', [0, 0.97, 0.46], [0, 0.97, 0.66], 0.285, 0.19, 0.74);
    add('neck0', [0, 1.12, 0.58], [0, 1.20, 0.88], 0.205, 0.160, 0.60);
    add('neck1', [0, 1.20, 0.88], [0, 1.31, 1.10], 0.160, 0.130, 0.62);
    add('neck2', [0, 1.31, 1.10], [0, 1.39, 1.26], 0.130, 0.105, 0.72);
    add('head', [0, 1.435, 1.29], [0, 1.385, 1.45], 0.105, 0.090, 0.90);
    add('head', [0, 1.385, 1.45], [0, 1.265, 1.70], 0.085, 0.062, 0.86);
    add('tail', [0, 1.33, -0.95], [0, 0.72, -1.055], 0.03, 0.015);
    for (const { at: [a, b, c, d, e], bone, fore } of FRAME.legs) {
        add(bone, a, b, fore ? 0.15 : 0.2, 0.1, 0.62);
        add(bone + 1, b, c, 0.086, 0.050, 0.88);
        add(bone + 2, c, d, 0.043, 0.034, 0.9);
        add(bone + 3, d, [e[0], e[1] + 0.045, e[2] - 0.03], 0.038, 0.044);
    }
    return parts;
}

const vp = sceneViewport('#stage', { orbit: { target: [0, 1, 0], rot: orbitRotation(-0.6, -0.35), dist: 40, fov: 50, near: 0.1, far: 800 } });
const { scene } = vp;
scene.setAmbient([0.3, 0.32, 0.36]);
scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.3], color: [1, 0.97, 0.9], intensity: 3, castsShadow: true, name: 'sun' });
scene.createMesh({ mesh: 'plane', width: 400, height: 400, color: '#4a5a32', roughness: 0.9 });

const bodyOpts = { cell: 0.021, melt: 0.017, share: 0.04, coat: (at) => [0.3, 0.2, 0.12, 1] };
const body = globalThis.HERD_FLAT ? skinned(FRAME, build(), bodyOpts) : bodyOf(scene, FRAME, build(), bodyOpts);
console.log('LEVELS', JSON.stringify(body.lods?.map((l) => l.vertices)));
const land = footing(() => 0);
const each = [];
const add = (n) => {
    for (const b of each.splice(0)) b.node.destroy();
    const side = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
        const x = (i % side - side / 2) * 4, z = (Math.floor(i / side) - side / 2) * 4;
        const b = new Beast(scene, { name: `cow ${i}`, ...body }, FRAME, land, x, z, { yaw: i * 1.7 });
        Object.assign(b, { going: 0.6 + 0.4 * ((i * 7) % 5) / 5, turn: 0.25, down: 0 });
        each.push(b);
    }
};
add(64);
globalThis.herd = { scene, vp, each, body, add, Beast, FRAME, land, step(dt) { for (const b of each) b.step(dt); land.tidy(); } };
vp.onFrame?.((dt) => { if (!globalThis.herdHeld) globalThis.herd.step(Math.min(dt, 0.05)); });
