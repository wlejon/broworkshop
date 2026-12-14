// look.js — the burner's flames as the eye finds them (flame.bk), at night
// on bare ground, shot at a few moments into one strip:
//   bro-headless demos/bonfire demos/bonfire/tests/look.js -- [out=path.png] [at=3,3.1,3.2,3.3] [ev=8] [meter.js's arguments]
import { createGas } from "/lib/fire/gas.js";
import { createFlames } from "/lib/fire/look.js";
import { parseArgs, burnerSources } from "/lib/fire/burner.js";

const { opts, knobs } = parseArgs(globalThis.scriptArgs, { out: 'demos/bonfire/tests/out/look.png', at: '3,3.1,3.2,3.3', ev: 8, eye: '0,0.9,3.4', target: '0,0.8,0' });
const gas = await createGas({ cell: opts.cell, knobs });
const sources = burnerSources(gas, opts);

// (Its own canvas, over the app's.)
const stage = document.createElement('canvas');
stage.id = 'look';
stage.setAttribute('width', '480');
stage.setAttribute('height', '720');
stage.style.cssText = 'position:fixed;left:0;top:0;display:block';
document.body.appendChild(stage);
flush();
const scene = stage.getContext('scene');
scene.setCamera({ eye: String(opts.eye).split(',').map(Number), target: String(opts.target).split(',').map(Number), fov: 50 });
scene.setExposure({ mode: 'fixed', ev: Number(opts.ev) });
scene.setAmbient({ color: [0.02, 0.025, 0.04], intensity: 1 });
scene.createMesh({ name: 'ground', mesh: 'plane', color: [0.18, 0.15, 0.12, 1], scale: [20, 1, 20], roughness: 0.95 });
const flames = await createFlames(scene, gas, [0, 0, 0]);
const light = scene.createLight({ type: 'point', color: [1, 0.5, 0.18], intensity: 0, range: 20, radius: 0.15, castsShadow: true, position: [0, 0.4, 0] });

// A frame at each moment, <out>_<i>.png.
const times = String(opts.at).split(',').map(Number);
let t = 0;
for (const [i, until] of times.entries()) {
    while (t < until - 1e-6) { gas.step(1 / 60, sources); t += 1 / 60; }
    light.intensity = Number(opts.lamp ?? 600);
    flames.update(t);
    advanceTime(16);
    flush();
    const path = `${String(opts.out).replace(/\.png$/, '')}_${i}.png`;
    screenshot(path, '#look');
    console.log(`wrote ${path}`);
}
