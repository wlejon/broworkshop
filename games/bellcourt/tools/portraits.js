// portraits.js — all who stand on the court side by side, from the front and turned:
//   bro-headless --grant files games/bellcourt games/bellcourt/tools/portraits.js -- out.png
import { MAKERS, greatBell, keeper, lantern } from '/app/figures.js';
document.body.innerHTML = '<canvas id="c" style="position:fixed;left:0;top:0;width:1900px;height:1050px"></canvas>';
const canvas = document.querySelector('#c'), scene = (canvas.width = 1900, canvas.height = 1050, canvas.getContext('scene'));
const made = MAKERS.map((f) => { const t = Date.now(), m = f(); return [m, Date.now() - t, f.name]; }), who = keeper([0.8, 0.5, 0.1]), l = lantern();
console.log('RESULT ' + made.map(([m, ms, name]) => `${name} ${ms} ms, ${m.positions.length / 3}`).join('; '));
scene.setAmbient({ color: [0.12, 0.14, 0.2], intensity: 1 });
scene.createLight({ type: 'directional', direction: [-0.5, -0.9, -0.55], color: [1, 0.86, 0.68], intensity: 3.4, castsShadow: true });
scene.createLight({ type: 'point', position: [-5, 2.5, -3], color: [0.35, 0.6, 1], intensity: 26, range: 18 });
scene.createMesh({ mesh: 'box', scale: [40, 0.1, 30], position: [0, -0.05, 0], color: [0.12, 0.115, 0.11], roughness: 0.7 });
scene.setTemporalAA({ sharpness: 0.4 });
scene.setSSAO({ radius: 0.2, intensity: 1.2, bias: 0.002 });
scene.setBloom({ threshold: 1.4, intensity: 0.3, radius: 1.1 });
const glow = await (await fetch('/app/shaders/glow.bk')).text(), put = (mesh, x, z, turn, own = 0) => scene.createMesh({ mesh, roughness: 0.42, position: [x, 0, z], rotation: [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)] }).setShader({ module: glow, file: 'glow.bk', uniforms: { shine: own ? 4 : 1, flicker: 0, own } });
made.forEach(([m], i) => [[0.2, 1.7], [1.35, 0], [3.6, -1.9]].forEach(([turn, z]) => put(m, (i - 5) * 1.75, z, turn)));
[1.7, 0, -1.9].forEach((z, i) => { put(who, 7, z, 0.3 + i * 1.4); put(l.frame, 8.4, z, 0.4); put(l.paper, 8.4, z, 0.4, 1); });
scene.createMesh({ mesh: greatBell(), position: [0, 2.6, -5], roughness: 0.35, metallic: 0.6 });
scene.setCamera({ eye: [0, 9, 13], target: [0, 0.3, -0.5], fov: 34 });
for (let i = 0; i < 40; i++) { advanceTime(16); flush(); }
screenshot(bro.app.argv.at(-1));
