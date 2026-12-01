// A starter design spawned on flat ground and driven (sim.js): its position,
// speed, power and height logged each half second, frames shot from beside
// it as it goes to tests/out/shots/lib-tests-walk-<id>-NN.png. Not a test:
// a way to watch the gait, the stance and the budgets at work.
//
//   bro-headless --width 1280 --height 720 lib-tests lib/mech/tests/look_walk.js -- --design warden --seconds 4 [--turn 0.5] [--up 1] [--shots 8]

import { frames, shot } from "/lib/kit/test.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { getDesign } from "/lib/mech/designs.js";
import { compileMech } from "/lib/mech/compile.js";
import { spawnMech, LAYER_ENV } from "/lib/mech/sim.js";

const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;
const id = arg('--design', 'warden');
const seconds = +arg('--seconds', 4), turn = +arg('--turn', 0), upIn = +arg('--up', 0), moveF = +arg('--forward', 1);
const nShots = +arg('--shots', 8);

document.getElementById('out').hidden = true;
const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
document.body.appendChild(canvas);
const scene = canvas.getContext('scene');
skyEnvironment(scene, { hdri: 'kloppenheim_06_puresky', intensity: 0.8, rotation: 2.1 });
scene.setEnvironment({ background: false });
scene.setAmbient([0.07, 0.08, 0.1]);
scene.setToneMap({ mode: 'aces' });
scene.setExposure({ mode: 'fixed', ev: 0.25 });
scene.createLight({ type: 'directional', direction: [-0.48, -0.82, -0.44], color: [1, 0.96, 0.9], intensity: 3.1, castsShadow: true });
scene.createMesh({ mesh: Mesh.plane(600, 600, 60, 60), color: [0.3, 0.31, 0.33], roughness: 0.85, receivesShadow: true, castsShadow: false });

const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
world.addBox({ position: [0, -1, 0], half: [300, 1, 300], mass: 0, friction: 0.9, layers: LAYER_ENV });
const c = compileMech(getDesign(id));
for (const e of c.errors) console.log(`error: ${e}`);
const m = spawnMech(world, scene, c, { position: [0, 0.02, 0] });
const dt = 1 / 60, steps = Math.round(seconds * 60);
const every = Math.max(1, Math.floor(steps / Math.max(1, nShots)));
let yaw = 0;
for (let i = 0; i < steps; i++) {
    yaw += turn * dt;
    m.step({ moveF, moveR: 0, up: upIn, boost: false, aimYaw: yaw }, [0, 3, -60], dt);
    world.step(dt, 4);
    const p = m.pose().pos;
    if (i % 30 === 29) {
        const s = m.state;
        console.log(`t ${((i + 1) * dt).toFixed(1)}: pos ${p.map((x) => x.toFixed(2)).join(',')} speed ${s.speed.toFixed(2)} agl ${s.agl.toFixed(2)} `
            + `energy ${(s.energy * 100).toFixed(0)}% draw ${s.drawMW.toFixed(1)} MW power ${(s.power * 100).toFixed(0)}% gait ${m.gait.freq.toFixed(2)} Hz ${s.flightState}`);
    }
    if (nShots && i % every === every - 1) {
        scene.setCamera({ eye: [p[0] + 16, 5, p[2] + 4], target: [p[0], 4, p[2]], fov: 40 });
        frames(1);
        shot(`walk-${id}-${String(Math.floor(i / every)).padStart(2, '0')}`);
    }
}
