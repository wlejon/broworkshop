// tools/mech-builder/pictures.js — a picture of each piece for the shelf: a
// mech of that one piece, photographed in a small scene of its own that is
// never on the page.

import { Camera, orbitRotation } from "/lib/kit/viewport3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { compileMech } from "/lib/mech/compile.js";
import { createMechVisual } from "/lib/mech/render.js";

const W = 168, H = 120;
const taken = new Map();   // type -> canvas
let studio = null;

function openStudio() {
    const canvas = document.createElement('canvas');
    canvas.style.display = 'none';
    document.body.append(canvas);
    const scene = canvas.getContext('scene');
    scene.keepAlive = true;
    skyEnvironment(scene, { hdri: 'kloppenheim_06_puresky', intensity: 0.9, rotation: 2.1 });
    scene.setEnvironment({ background: false });
    scene.setToneMap({ mode: 'aces' });
    scene.setExposure({ mode: 'fixed', ev: 0.6 });
    scene.createLight({ type: 'directional', direction: [-0.48, -0.82, 0.44], color: [1, 0.96, 0.9], intensity: 3.2 });
    return { canvas, scene };
}

function photograph(type) {
    studio ??= openStudio();
    const { canvas, scene } = studio;
    const compiled = compileMech({ name: type, livery: { preset: 'arctic' }, parts: [{ id: 'one', type, parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1], params: {} }] });
    const visual = createMechVisual(scene, compiled, { ao: 12 });
    const b = compiled.bounds, target = b.min.map((v, k) => (v + b.max[k]) / 2);
    const radius = Math.hypot(...b.min.map((v, k) => b.max[k] - v)) / 2;
    canvas.width = W; canvas.height = H;
    if (!scene.attached) scene.attachTo(canvas);
    const cam = Camera.createOrbit({ target, dist: radius * 3.3, fov: 32, near: radius * 0.05, far: radius * 12, rot: orbitRotation(2.45, -0.38) });
    scene.setCamera({ ...Camera.orbitViewOpts(cam, canvas), aspect: W / H });
    try {
        scene.captureFrame(W, H);
        const picture = document.createElement('canvas');
        picture.width = W; picture.height = H;
        picture.getContext('2d').putImageData(scene.captureFrame(W, H), 0, 0);
        return picture;
    } finally {
        scene.detach();
        visual.destroy();
    }
}

/** The piece's picture, a canvas; taken the first time it is asked for. */
export function pictureOf(type) {
    if (!taken.has(type)) taken.set(type, photograph(type));
    return taken.get(type);
}
