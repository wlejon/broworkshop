// portraits.js — everything that stands in the room side by side, seen as in the game but larger:
//   bro-headless --grant files games/vault games/vault/tools/portraits.js -- out.png
import { PARTS, warden, hammer, thief, sack, coin, marble, bench, hatch, door, wheel } from '/app/figures.js';
document.body.innerHTML = '<canvas id="c" style="position:fixed;left:0;top:0;width:1900px;height:1050px"></canvas>';
const canvas = document.querySelector('#c'), scene = (canvas.width = 1900, canvas.height = 1050, canvas.getContext('scene'));
const said = [], make = (name, f) => { const t = Date.now(), m = f(); said.push(`${name} ${Date.now() - t} ms, ${m.positions.length / 3}`); return m; };
scene.setAmbient({ color: [0.07, 0.08, 0.11], intensity: 1 });
scene.createLight({ type: 'directional', direction: [-0.5, -0.9, -0.45], color: [1, 0.84, 0.62], intensity: 3, castsShadow: true });
scene.createLight({ type: 'point', position: [-5, 3, -2], color: [0.35, 0.6, 1], intensity: 26, range: 18 });
scene.setTemporalAA({ sharpness: 0.4 });
scene.setSSAO({ radius: 0.2, intensity: 1.2, bias: 0.002 });
scene.setBloom({ threshold: 1.3, intensity: 0.3, radius: 1.1 });
const part = await (await fetch('/app/shaders/part.bk')).text(), turned = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const put = (mesh, x, y, z, { rotation = [0, 0, 0, 1], scale = 1, metallic = 0.35 } = {}) => scene.createMesh({ mesh, roughness: 0.4, metallic, position: [x, y, z], rotation, scale: [scale, scale, scale] }).setShader({ module: part, file: 'part.bk', uniforms: { shine: 1, own: 0, one: 1 } });
const tiles = [3, 8, 14, 21, 37, 52].map((s, i) => make('marble', () => marble(s, i % 2 === 0)));
for (let x = -7; x < 7; x++) for (let z = -4; z < 5; z++) put(tiles[(((x * 7 + z * 13) % 3 + 3) % 3) * 2 + ((x + z) & 1)], x + 0.5, 0, z, { metallic: 0, rotation: turned(((x * 5 + z * 3) & 3) * Math.PI / 2) });
put(make('bench', () => bench(3.42, 1.4)), -3.6, 0.02, 2.4, { metallic: 0 });
PARTS.forEach((f, i) => { const m = make(f.name, f); put(m, -4.7 + i * 0.75, 0.1, 2.4); put(m, -5.6 + i * 1.6, 0, 0.2, { scale: 2, rotation: turned(0.4) }); });
const w = make('warden', warden), h = make('hammer', hammer);
[[1.6, 0.2], [3.4, 1.3]].forEach(([x, a]) => { put(w, x, 0, 0.4, { rotation: turned(a) }); put(h, x + 0.42 * Math.cos(a), 0.98, 0.4 - 0.42 * Math.sin(a), { rotation: turned(a) }); });
const s = make('sack', sack);
[[0.86, 0.5, 0.08], [0.09, 0.5, 0.68], [0.8, 0.2, 0.32], [0.3, 0.55, 0.1]].forEach((c, i) => { const a = [0.2, 1.2, 2.6, 4.4][i]; put(make('thief', () => thief(c)), 0.6 + i * 1.1, 0, 2.6, { rotation: turned(a) }); put(s, 0.6 + i * 1.1 - 0.17 * Math.sin(a), 0.5, 2.6 - 0.17 * Math.cos(a), { rotation: turned(a), scale: 0.6 + i * 0.25 }); });
const gold = make('coin', coin); for (let i = 0; i < 9; i++) put(gold, 4.9 + (i % 3) * 0.3, 0.05 + i * 0.03, 2.1 + Math.floor(i / 3) * 0.3, { scale: 0.28, metallic: 0.8 });
put(make('hatch', hatch), 5.4, 0.02, 0.2);
put(make('door', door), -3, 1.05, -2.6); const v = make('wheel', wheel); put(v, -3, 1.05, -2.6);
console.log('RESULT ' + said.join('; '));
scene.setCamera({ mode: 'orthographic', size: 7.7, eye: [0, 15.3, 13.2], target: [0, 0, 0.35], near: 1, far: 60 });
for (let i = 0; i < 40; i++) { advanceTime(16); flush(); }
screenshot(bro.app.argv.at(-1));
