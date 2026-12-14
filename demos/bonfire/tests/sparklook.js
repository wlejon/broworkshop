// sparklook.js — sparks (sparks.js) seen on their own: `n` flung up at once
// in still night air from a point, shot at a few moments, with how many
// glow, how high and how hot they are then.
//   bro-headless demos/bonfire demos/bonfire/tests/sparklook.js -- [n=40] [heat=1250] [at=0.3,0.8,1.5] [ev=4] [out=demos/bonfire/tests/out/sparks]
import { createGas } from "/lib/fire/gas.js";
import { createSparks } from "/lib/fire/sparks.js";

const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const n = Number(args.n ?? 40), heat = Number(args.heat ?? 1250), ev = Number(args.ev ?? 4), out = args.out ?? 'demos/bonfire/tests/out/sparks';
const times = (args.at ?? '0.3,0.8,1.5').split(',').map(Number);
const gas = await createGas({});

const stage = document.createElement('canvas');
stage.id = 'look';
stage.setAttribute('width', '480');
stage.setAttribute('height', '720');
stage.style.cssText = 'position:fixed;left:0;top:0;display:block';
document.body.appendChild(stage);
flush();
const scene = stage.getContext('scene');
scene.setCamera({ eye: [0, 0.8, 2.4], target: [0, 0.7, 0], fov: 50 });
scene.setExposure({ mode: 'fixed', ev });
scene.setAmbient({ color: [0.02, 0.025, 0.04], intensity: 1 });
scene.createMesh({ name: 'ground', mesh: 'plane', color: [0.18, 0.15, 0.12, 1], scale: [20, 1, 20], roughness: 0.95 });
const sparks = await createSparks(scene, gas, [0, 0, 0]);
for (let k = 0; k < n; k++) {
    const a = 2 * Math.PI * Math.random(), out = 0.6 * Math.random();
    sparks.spark({ at: [0, 0.1, 0], v: [out * Math.cos(a), 2 + 2 * Math.random(), out * Math.sin(a)], heat: heat + 100 * Math.random(), r: 0.00012 * Math.exp(1.6 * Math.random()) });
}
console.log(`eye ${JSON.stringify(Array.from(scene.cameraEye ?? []))}`);
let t = 0;
for (const [i, when] of times.entries()) {
    while (t < when - 1e-6) { sparks.step(1 / 60, scene.cameraEye); advanceTime(1000 / 60); t += 1 / 60; }
    flush();
    screenshot(`${out}_${i}.png`, '#look');
    const all = sparks.read(), live = [];
    for (let j = 0; j < all.length; j += 8) if (all[j + 7] > 0 && all[j + 3] > 650) live.push(all.subarray(j, j + 8));
    const ys = live.map((s) => s[1]).sort((a, b) => a - b), Ts = live.map((s) => s[3]).sort((a, b) => a - b);
    console.log(`${when} s: ${live.length} of ${n} glowing, heights ${(ys[ys.length >> 1] ?? 0).toFixed(2)} / ${(ys.at(-1) ?? 0).toFixed(2)} m, heat ${(Ts[Ts.length >> 1] ?? 0).toFixed(0)} K; wrote ${out}_${i}.png`);
}
