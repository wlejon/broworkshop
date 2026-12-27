// look.js — the tower with somebody in it, as a picture:
//   bro-headless games/hollowstair games/hollowstair/tools/look.js -- <floor> out.png
import { createStage, cellAt, HAND_Z } from '/app/stage.js';
import { habitsOf } from '/app/rules.js';
document.body.innerHTML = '<canvas id="c" style="position:fixed;left:0;top:0"></canvas>';
const [floor, out] = bro.app.argv.slice(-2), t0 = perf.now(), stage = await createStage(document.querySelector('#c'));
stage.resize(1920, 1080);
const t1 = perf.now();
stage.meet(+floor, habitsOf(+floor), +floor % 10 === 0);
console.log('tower ' + (t1 - t0 | 0) + ' ms');
const at = new Map(), put = (n, k, copy, row, dx = 0) => { const [x, y, z] = cellAt({ col: n + dx, row }); at.set(copy * 36 + k * 9 + n - 1, { x, y, z }); };
for (let n = 2; n <= 7; n++) put(n, 0, 0, 1);
for (let n = 3; n <= 5; n++) put(n, 1, 0, 2.2);
[0, 1, 2, 3].forEach((k) => put(8, k, 1, 2.5 + (k >> 1) * 0.9, k % 2 ? 0.3 : -0.3));
for (let n = 1; n <= 4; n++) put(n, 2, 0, 4);
[0, 2, 3].forEach((k) => put(6, k, 1, 4 + (k >> 1) * 0.9, k % 2 ? 0.3 : -0.3));
[[1, 1], [2, 3], [5, 1], [6, 3], [7, 2], [9, 0], [9, 3]].forEach(([n, k], i) => at.set(36 + k * 9 + n - 1, { x: (i - 3) * 1.2, y: -0.3, z: HAND_Z }));
stage.place(at);
for (let i = 0; i < 400 && (stage.floor !== +floor || stage.story !== Math.floor((floor - 1) / 10)); i++) { wallSleep(20); advanceTime(16); flush(); stage.draw(1 / 60, 0.85); }
console.log('all there after ' + (perf.now() - t1 | 0) + ' ms');
for (let i = 0; i < 130; i++) { stage.draw(1 / 30, 0.85); advanceTime(16); flush(); }
screenshot(out);
