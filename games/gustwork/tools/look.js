// look.js — the scene as a picture: bro-headless games/gustwork games/gustwork/tools/look.js -- out.png
import { createScene } from "/app/scene.js";
const out = bro.app.argv.at(-1);
document.body.innerHTML = '<canvas id="c" style="background:#000;position:fixed;left:0;top:0;width:1920px;height:1080px"></canvas>';
const canvas = document.querySelector('#c'); canvas.width = 1920; canvas.height = 1080;
const w = await createScene(canvas), used = new Set();
const take = (n, k) => { for (const c of [0, 1]) { const id = c * 36 + k * 9 + n - 1; if (!used.has(id)) { used.add(id); return id; } } };
let y = 0.5;
const run = (k, a, b) => { for (let n = a; n <= b; n++) w.lanterns.put(take(n, k), n - 5, y, 0); y += 1; };
const pillar = (n, kinds) => { for (const k of kinds) { w.lanterns.put(take(n, k), n - 5, y, 0); y += 1; } };
run(0, 2, 8); run(2, 3, 7); pillar(5, [1, 0, 3]); run(3, 4, 6); pillar(4, [2, 0, 1]);
[[1, 1], [9, 0], [2, 3], [8, 2], [3, 1], [7, 1], [9, 3], [1, 2]].forEach(([n, k], i) => w.lanterns.put(take(n, k), -3.9 + i * 1.12, 0.5 - 1.3, 2.5 + 0.12 * Math.sin(i * 5), 0.42, { yaw: 0.22 * Math.sin(i * 7) }));
w.lanterns.show(); w.glow(y, -0.35, 1, 1.5); w.wind(-0.55);
w.scene.setCamera({ eye: [-4.6, 2.2, 17.8], target: [0.35, 4.15, 0], fov: 41, near: 0.1, far: 2000 });
perf.settle({ maxFrames: 400 }); runFrames(160, { stepMs: 1000 / 60 });
console.log('LOOK gpu', w.scene.cullStats().gpuMs.toFixed(2)); screenshot(out);
