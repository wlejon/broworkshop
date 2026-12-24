// See a model as people will be shown it, before adding it:
//
//   bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/look.js -- <model.glb> <picture.png>
//
// The picture is the model in the studio of the app (views.js), from the side it
// is first seen from, the other three sides, close, and from above.
import { modelView } from "/app/views.js";
const fs = require('fs'), path = require('path');

const [file, out] = bro.app.argv.slice(-2).map((p) => path.resolve(p));
const W = 800, H = 640, across = 3;
document.body.innerHTML = '';
document.body.style.cssText = 'margin:0';
const view = await modelView(file, { views: [], led: null }, () => {});
view.el.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px`;
view.el.firstChild.style.cssText = `width:${W}px;height:${H}px`;
document.body.appendChild(view.el);
flush();
view.shown();
const { cam, center, size } = view.look, sides = [[0.6, -0.3], [2.2, -0.3], [3.75, -0.3], [5.3, -0.3], [0.25, -0.12, 1.15], [0.6, -1.0]];
const scene = view.el.firstChild.getContext('scene'), all = new Uint8Array(W * across * H * 2 * 4);
sides.forEach(([yaw, pitch, away = 1.9], i) => {
    view.turn(yaw, pitch, size * away, center);
    for (let k = 0; k < 16; k++) { advanceTime(16); flush(); }
    const shot = scene.toImageData(), row = shot.width * 4;
    for (let y = 0; y < Math.min(H, shot.height); y++) all.set(new Uint8Array(shot.data.buffer, shot.data.byteOffset + y * row, Math.min(row, W * 4)), ((Math.floor(i / across) * H + y) * across + i % across) * W * 4);
});
// On the middle of the grey it has behind it there (style.css).
for (let i = 0; i < all.length; i += 4) for (let c = 0, a = all[i + 3] / 255; c < 3; c++) all[i + c] = all[i + c] * a + [78, 84, 94][c] * (1 - a);
for (let i = 3; i < all.length; i += 4) all[i] = 255;
fs.writeFileSync(out, Buffer.from(bro.image.encodePng(all, W * across, H * 2, 4)));
console.log('seen ' + out);
