// Herd bench: N cows (lib/nature/cow.js, halt's) walking circles on flat ground.
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { Beast, bodyOf, skinned } from "/lib/nature/beast.js";
import { COW as FRAME, cowOpts, cowParts } from "/lib/nature/cow.js";
import { footing } from "/lib/nature/footing.js";

const build = () => cowParts(false);

const vp = sceneViewport('#stage', { orbit: { target: [0, 1, 0], rot: orbitRotation(-0.6, -0.35), dist: 40, fov: 50, near: 0.1, far: 800 } });
const { scene } = vp;
scene.setAmbient([0.3, 0.32, 0.36]);
scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.3], color: [1, 0.97, 0.9], intensity: 3, castsShadow: true, name: 'sun' });
scene.createMesh({ mesh: 'plane', width: 400, height: 400, color: '#4a5a32', roughness: 0.9 });

// (Her body as halt has it, one colour: no hook here to read her coat's patches.)
const bodyOpts = { ...cowOpts(false), coat: () => [0.3, 0.2, 0.12, 1] };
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
