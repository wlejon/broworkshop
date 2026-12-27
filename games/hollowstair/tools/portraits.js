// portraits.js — the kinds side by side, from the front, the side and behind:
//   bro-headless games/hollowstair games/hollowstair/tools/portraits.js -- out.png
import { LOOKS, makeKinds } from '/app/creatures.js';
document.body.innerHTML = '<canvas id="c" style="position:fixed;left:0;top:0;width:1600px;height:1000px"></canvas>';
const canvas = document.querySelector('#c');
canvas.width = 1600; canvas.height = 1000;
const scene = canvas.getContext('scene'), t0 = perf.now(), kinds = makeKinds();
console.log('made in ' + (perf.now() - t0 | 0) + ' ms: ' + kinds.map((k) => (k.body.positions.length / 3) + ' + ' + (k.glow.positions.length / 3)).join(', '));
scene.setAmbient({ color: [0.1, 0.13, 0.18], intensity: 1 });
scene.createLight({ type: 'directional', direction: [-0.5, -0.9, -0.55], color: [1, 0.86, 0.68], intensity: 3.2, castsShadow: true });
scene.createLight({ type: 'point', position: [-3, 2.5, -3], color: [0.35, 0.6, 1], intensity: 18, range: 14 });
scene.createMesh({ mesh: 'box', scale: [30, 0.1, 30], position: [0, -0.05, 0], color: [0.1, 0.11, 0.12], roughness: 0.6 });
scene.setTemporalAA({ sharpness: 0.4 });
scene.setSSAO({ radius: 0.2, intensity: 1.2, bias: 0.002 });
scene.setBloom({ threshold: 1.4, intensity: 0.35, radius: 1.1 });
kinds.forEach((k, i) => [0.25, 1.5, 3.5].forEach((turn, j) => {
    const at = { position: [-2.4 + i * 1.6, 0, 1.4 - j * 1.5], rotation: [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)] }, L = LOOKS[i];
    scene.createMesh({ mesh: k.body, ...L.body, ...at });
    scene.createMesh({ mesh: k.glow, emissive: L.shine, roughness: 0.4, ...at });
    scene.createMesh({ mesh: k.eyes, roughness: 0.04, ...at });
}));
scene.setCamera({ eye: [0, 3.4, 8.2], target: [0, 0.35, 0], fov: 29 });
for (let i = 0; i < 40; i++) { advanceTime(16); flush(); }
screenshot(bro.app.argv.at(-1));
